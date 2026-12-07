// F5-01 (pós-processamento) e F5-10 (WebGPU com reserva WebGL2). Só imagem: nada aqui muda o jogo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { POS } from '../src/config/posProcessamento.js';
import { BLOOM_LIMIAR, artSettings } from '../src/config/artPalette.js';
import { requestedBackend, backendName } from '../src/world/posProcessamento.js';
import { acesCurve, acesInverse, comoNoWebGL, semTonsDeFilme, comoNoWebGLEmTudo } from '../src/world/semTonsDeFilme.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const listJs = (dir) =>
  fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? listJs(path.join(dir, d.name)) : d.name.endsWith('.js') ? [path.join(dir, d.name)] : [],
  );

test('desenhista: automático (WebGPU e, sem ele, WebGL2); ?renderizador=webgl2 força a reserva', () => {
  assert.equal(requestedBackend(''), 'auto');
  assert.equal(requestedBackend('?mapa=treino'), 'auto');
  assert.equal(requestedBackend('?renderizador=webgl2'), 'webgl2');
  assert.equal(requestedBackend('?renderizador=outro'), 'auto');
  assert.equal(backendName({ backend: { isWebGPUBackend: true } }), 'WebGPU');
  assert.equal(backendName({ backend: { isWebGLBackend: true } }), 'WebGL2');
});

test('main.js desenha com o WebGPURenderer e o quadro sai do pós-processamento', () => {
  const main = read('src/main.js');
  assert.ok(!/WebGLRenderer/.test(main), 'sem o WebGLRenderer antigo');
  assert.match(main, /await createGameRenderer\(canvas\)/);
  assert.match(main, /post\.render\(\)/);
  assert.ok(!/renderer\.render\(scene, camera\)/.test(main), 'a cena não é desenhada direto (só pelo pós-processamento)');
});

test('nada de shader de WebGL sobrando: tudo em nós (TSL), que rodam no WebGPU e no WebGL2', () => {
  for (const file of listJs('src')) {
    const code = read(file).split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n'); // sem comentários
    assert.ok(!/\bShaderMaterial\b|RawShaderMaterial|onBeforeCompile|gl_FragColor/.test(code), `${file} ainda tem shader de WebGL`);
    assert.ok(!/paletaFonte/.test(code), `${file} ainda lê o espelho provisório (paletaFonte.js)`);
  }
  assert.ok(!fs.existsSync(path.join(ROOT, 'src/config/paletaFonte.js')), 'espelho provisório removido');
});

test('números do pós-processamento: brilho neon moderado, lente e granulação sutis', () => {
  assert.equal(BLOOM_LIMIAR, 0.8, 'limiar do contrato do Artista');
  assert.equal(artSettings.bloomStrength, 0.36, 'força padrão do Artista (sem nada salvo)');
  assert.equal(artSettings.brightness, 1, 'brilho padrão do Artista (sem nada salvo)');
  const strength = artSettings.bloomStrength * POS.BLOOM_FORCA_ESCALA;
  assert.ok(strength > 0.3 && strength <= 1, `força final moderada: ${strength}`);
  assert.ok(POS.BLOOM_FORCA_ESCALA * 1 <= 2.5, 'mesmo no máximo do jogador (1,0) não lava a tela');
  assert.ok(POS.SANGRIA_FORCA > 0 && POS.SANGRIA_FORCA <= 1.2, 'sangria de cor no máximo um pouco mais que o halo do tubo');
  assert.ok(POS.SANGRIA_RAIO > POS.BLOOM_RAIO && POS.SANGRIA_RAIO <= 1, 'sangria mais larga que o halo do tubo');
  assert.ok(POS.BLOOM_RAIO > 0 && POS.BLOOM_RAIO <= 0.4, 'halo curto (raio alto deixa névoa nas paredes)');
  assert.ok(POS.ABERRACAO > 0 && POS.ABERRACAO <= 0.01, 'aberração leve');
  assert.ok(POS.GRAO > 0 && POS.GRAO <= 0.06, 'granulação sutil');
  assert.ok(POS.VINHETA > 0 && POS.VINHETA <= 0.3 && POS.VINHETA_INICIO >= 0.4, 'vinheta leve, só nas bordas');
});

test('ACES ao contrário: depois da curva do quadro a cor volta a ser a de antes (cores que a curva alcança)', () => {
  for (const c of [[0.5, 0.5, 0.5], [0.9, 0.6, 0.2], [0.05, 0.02, 0.1], [0.3, 0.15, 1], [0.25, 0.6, 0.4]]) {
    const back = acesCurve(acesInverse(c, 1.02), 1.02);
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(back[k] - c[k]) < 0.01, `${c} voltou ${back}`);
  }
});

test('mistura como no WebGL: só materiais transparentes ou sem tons de filme ganham a correção, uma vez', () => {
  const opaque = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const veil = new THREE.MeshBasicMaterial({ color: 0x5b1cff, transparent: true, opacity: 0.16 });
  const glow = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending });
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(), opaque), new THREE.Mesh(new THREE.PlaneGeometry(), veil), new THREE.Mesh(new THREE.PlaneGeometry(), glow));
  comoNoWebGLEmTudo(scene);
  assert.equal(opaque.outputNode, undefined, 'opaco normal fica como está');
  assert.ok(veil.outputNode?.isNode && glow.outputNode?.isNode);
  const node = veil.outputNode;
  comoNoWebGL(veil);
  assert.equal(veil.outputNode, node, 'não refaz');
  const aura = semTonsDeFilme(new MeshBasicNodeMaterial({ color: 0x9b6bff }));
  assert.equal(aura.toneMapped, false);
  assert.ok(aura.outputNode?.isNode, 'opaco sem tons de filme também ganha');
});

test('captura e medida de desempenho: WebGPU sob pedido, sem reprovar no desempenho', () => {
  const shot = read('scripts/shot.js');
  assert.match(shot, /--webgpu/);
  assert.match(shot, /window\.__RENDERIZADOR/);
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.scripts.desempenho, 'node scripts/desempenho.js');
  const bench = read('scripts/desempenho.js');
  assert.match(bench, /renderizador=webgl2/);
  assert.ok(!/process\.exit\(1\)/.test(bench), 'a medida de desempenho nunca reprova');
});

test('desenho por software (CI) é reconhecido pelo nome da placa e usa a reserva rápida sem pós', async () => {
  const { isSoftwareGpuName } = await import('../src/world/posProcessamento.js');
  for (const n of ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)', 'llvmpipe (LLVM 15.0.7, 256 bits)', 'Microsoft Basic Render Driver']) {
    assert.ok(isSoftwareGpuName(n), n);
  }
  for (const n of ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)', 'Intel(R) Iris(R) Xe Graphics', 'Apple M2']) {
    assert.ok(!isSoftwareGpuName(n), n);
  }
  const main = fs.readFileSync(path.join(ROOT, 'src/main.js'), 'utf8');
  assert.match(main, /isSoftwareRenderer\(renderer\)/, 'main.js confere se o desenho é por software');
  assert.match(main, /createPosProcessamento\(\{[^}]*semPos/, 'e passa semPos para o pós-processamento');
});
