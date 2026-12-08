// F5 polimento: texturas comprimidas (KTX2). Cada imagem grande tem sua cópia comprimida, os endereços
// batem e o decodificador servido é o mesmo do three instalado.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { temFormatoComprimido, urlKtx2DaArte, urlKtx2DoModelo, ktx2Ativo, iniciarKtx2, carregarModelo } from '../src/world/ktx2.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUB = path.join(RAIZ, 'public');
const KTX2_ASSINATURA = Buffer.from([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a]);

test('endereços das cópias comprimidas', () => {
  assert.equal(urlKtx2DaArte('/art/superficies/tijolo-cor-2048.webp'), '/art/ktx2/superficies/tijolo-cor-2048.ktx2');
  assert.equal(urlKtx2DaArte('/art/pecas/01-luz-negra-wildstyle.webp'), '/art/ktx2/pecas/01-luz-negra-wildstyle.ktx2');
  assert.equal(urlKtx2DaArte('/art/piso/poca-neon.webp'), '/art/ktx2/piso/poca-neon.ktx2');
  assert.equal(urlKtx2DaArte('/outra/coisa.webp'), '/outra/coisa.webp'); // fora da lista: fica igual
  assert.equal(urlKtx2DoModelo('/models/rifle.glb'), '/models/ktx2/rifle.glb');
});

test('sem formato comprimido na placa, fica a reserva (webp e glb originais)', () => {
  assert.equal(temFormatoComprimido(null), false);
  assert.equal(temFormatoComprimido({ astcSupported: false, bptcSupported: false, dxtSupported: false, etc2Supported: false, etc1Supported: false, pvrtcSupported: true }), false);
  assert.equal(temFormatoComprimido({ bptcSupported: true }), true);
  assert.equal(temFormatoComprimido({ etc2Supported: true }), true);
  // Fora do navegador (e na qualidade baixa) nunca liga.
  assert.equal(iniciarKtx2({}, 'alta'), false);
  assert.equal(ktx2Ativo(), false);
});

test('sem KTX2 ligado, o modelo vem do .glb original (reserva)', async () => {
  const pedidos = [];
  const falso = { setKTX2Loader: () => assert.fail('não devia ligar o KTX2'), loadAsync: async (u) => (pedidos.push(u), { scene: u }) };
  const g = await carregarModelo(falso, '/models/bracos.glb');
  assert.deepEqual(pedidos, ['/models/bracos.glb']);
  assert.equal(g.scene, '/models/bracos.glb');
});

test('os modelos usam carregarModelo (com a reserva), não o endereço KTX2 direto', () => {
  for (const arq of ['viewmodel.js', 'remotePlayers.js', 'remoteWeapons.js']) {
    const src = fs.readFileSync(path.join(RAIZ, 'src/world', arq), 'utf8');
    assert.ok(src.includes('carregarModelo(loader'), `${arq} sem carregarModelo`);
    assert.ok(!/loadAsync\([^)]*glb/.test(src), `${arq} carrega .glb sem a reserva`);
  }
});

for (const pasta of ['superficies', 'pecas', 'piso']) {
  test(`toda imagem de ${pasta} tem cópia KTX2 válida`, () => {
    const de = path.join(PUB, 'art', pasta);
    const nomes = fs.readdirSync(de).filter((f) => f.endsWith('.webp'));
    assert.ok(nomes.length > 0);
    for (const nome of nomes) {
      const k = path.join(PUB, urlKtx2DaArte(`/art/${pasta}/${nome}`));
      assert.ok(fs.existsSync(k), `falta ${k}`);
      assert.deepEqual(fs.readFileSync(k).subarray(0, 12), KTX2_ASSINATURA, `${k} não é KTX2`);
    }
  });
}

test('todo modelo glb tem versão com texturas KTX2 (KHR_texture_basisu, sem webp)', () => {
  const de = path.join(PUB, 'models');
  for (const nome of fs.readdirSync(de).filter((f) => f.endsWith('.glb'))) {
    const k = path.join(PUB, urlKtx2DoModelo(`/models/${nome}`));
    assert.ok(fs.existsSync(k), `falta ${k}`);
    const buf = fs.readFileSync(k);
    const jsonLen = buf.readUInt32LE(12);
    const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
    assert.ok(json.extensionsRequired?.includes('KHR_texture_basisu'), `${nome}: sem KHR_texture_basisu`);
    assert.ok(!(json.extensionsUsed ?? []).includes('EXT_texture_webp'), `${nome}: ainda usa webp`);
    assert.ok((json.images ?? []).every((im) => im.mimeType === 'image/ktx2'), `${nome}: imagem não KTX2`);
    // Mesma malha: mesmo número de malhas, nós e animações do original.
    const o = fs.readFileSync(path.join(de, nome));
    const oj = JSON.parse(o.subarray(20, 20 + o.readUInt32LE(12)).toString('utf8'));
    for (const campo of ['meshes', 'nodes', 'animations', 'skins', 'materials']) {
      assert.equal((json[campo] ?? []).length, (oj[campo] ?? []).length, `${nome}: ${campo} mudou`);
    }
  }
});

test('o decodificador Basis servido é o mesmo do three instalado', () => {
  for (const arq of ['basis_transcoder.js', 'basis_transcoder.wasm']) {
    // No .js o Git do Windows pode trocar o fim de linha: compara sem o CR.
    const ler = (f) => (arq.endsWith('.js') ? Buffer.from(fs.readFileSync(f, 'latin1').replace(/\r/g, ''), 'latin1') : fs.readFileSync(f));
    const servido = ler(path.join(PUB, 'basis', arq));
    const doThree = ler(path.join(RAIZ, 'node_modules/three/examples/jsm/libs/basis', arq));
    assert.ok(servido.equals(doThree), `public/basis/${arq} difere do three: copie de novo`);
  }
});
