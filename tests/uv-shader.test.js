// F5-06: desenho da Tinta UV. Acende a partir do ponto de contato da aura, cintila e pisca antes de
// apagar (o piscar é a regra da F4-04, uvWarnState). Tudo criado ao abrir o jogo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PHYSICS, PLAYER, UV, PLAYER_COLORS } from '../shared/constants.js';
import { box, BOX_TYPES as T } from '../shared/maps/format.js';
import { treino } from '../shared/maps/treino.js';
import { playerAura } from '../shared/uv/aura.js';
import { createUvPaint, stepUvPaint, uvWarnState, uvContactPoint, farthestCornerDistance, closestPointOnBox } from '../shared/uv/paint.js';
import { applyUvState } from '../shared/uv/sync.js';
import { createUvPaintLayer, uvRevealRadius, uvFlicker, uvGlowIntensity, linearLuminance } from '../src/world/uvPaint.js';
import { PALETA, BLOOM_LIMIAR, qualidadeAtual } from '../src/config/paletaFonte.js';
import { UV_LIT_FX, UV_LIT_VIEW } from '../src/config/uvPaint.js';

const DT = PHYSICS.FIXED_DT;
const FRAME = 1 / 60;
const floor = box(0, -0.5, 0, 60, 1, 60);
const mapOf = (...boxes) => ({ id: 't', name: 'teste', boxes: [floor, ...boxes], spawns: [{ x: 0, y: 0, z: 20, yaw: 0 }] });
// Parede de Tinta UV: x de 4,75 a 5,25, y de 0 a 4, z de -5 a 5.
const uvWall = () => box(5, 2, 0, 0.5, 4, 10, T.UV);
const auraAt = (x, y, z, speed) => playerAura({ pos: { x, y, z }, vel: { x: speed, y: 0, z: 0 }, height: PLAYER.HEIGHT });
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

// ---- Regras puras ----

test('ponto de contato: o ponto do bloco mais perto do centro da aura que encosta', () => {
  const b = uvWall();
  const a = auraAt(3, 0, 2, 25); // centro em y = 0,9, a 1,75 m da face x = 4,75
  assert.ok(a.radius > 1.75);
  assert.deepEqual(uvContactPoint(b, [a]), { x: 4.75, y: a.center.y, z: 2 });
  // Centro acima do bloco: o contato fica na aresta de cima.
  const high = { center: { x: 3, y: 6, z: -8 }, radius: 6 };
  assert.deepEqual(uvContactPoint(b, [high]), { x: 4.75, y: 4, z: -5 });
});

test('ponto de contato: com várias auras, a que encosta e mais perto; sem aura encostando, a mais perto; sem aura, o meio', () => {
  const b = uvWall();
  const far = { center: { x: 0, y: 1, z: 0 }, radius: 6 }; // encosta, a 4,75 m
  const close = { center: { x: 4, y: 1, z: 3 }, radius: 2 }; // encosta, a 0,75 m
  const notTouching = { center: { x: 4.5, y: 1, z: 12 }, radius: 2 }; // a 7 m, não encosta
  assert.deepEqual(uvContactPoint(b, [far, notTouching, close]), { x: 4.75, y: 1, z: 3 });
  assert.deepEqual(uvContactPoint(b, [notTouching, far]), { x: 4.75, y: 1, z: 0 }, 'quem encosta ganha de quem está mais perto sem encostar');
  assert.deepEqual(uvContactPoint(b, [notTouching]), { x: 4.75, y: 1, z: 5 }, 'sem ninguém encostando (sala: o estado chega depois), a aura mais perto');
  assert.deepEqual(uvContactPoint(b, [{ center: { x: 4, y: 1, z: 0 }, radius: 0 }]), { x: 5, y: 2, z: 0 }, 'raio 0 não é aura: o meio do bloco');
  assert.deepEqual(uvContactPoint(b, []), { x: 5, y: 2, z: 0 });
  assert.deepEqual(uvContactPoint(b, null), { x: 5, y: 2, z: 0 });
  // Escreve no objeto dado (para não criar objeto).
  const out = { x: 0, y: 0, z: 0 };
  assert.equal(uvContactPoint(b, [close], out), out);
});

test('canto mais longe e ponto mais perto da caixa', () => {
  const b = uvWall();
  assert.ok(near(farthestCornerDistance({ x: 4.75, y: 0, z: -5 }, b), Math.hypot(0.5, 4, 10)));
  assert.ok(near(farthestCornerDistance({ x: 5, y: 2, z: 0 }, b), Math.hypot(0.25, 2, 5)));
  assert.deepEqual(closestPointOnBox({ x: 5, y: 1, z: 0 }, b), { x: 5, y: 1, z: 0 }, 'dentro: o próprio ponto');
});

test('acender: começa pequeno no contato, cresce até o canto mais longe em REVEAL_TIME e depois cobre tudo', () => {
  const max = 8;
  assert.equal(uvRevealRadius(0, max), UV_LIT_FX.REVEAL_START_RADIUS);
  let last = 0;
  for (let t = 0; t < UV_LIT_FX.REVEAL_TIME; t += 0.01) {
    const r = uvRevealRadius(t, max);
    assert.ok(r >= last - 1e-12 && r <= max, `t = ${t}: ${r}`);
    last = r;
  }
  assert.ok(uvRevealRadius(UV_LIT_FX.REVEAL_TIME * 0.5, max) > max / 2, 'rápido no começo, devagar no fim');
  assert.ok(uvRevealRadius(UV_LIT_FX.REVEAL_TIME, max) > max, 'inteiro no fim');
  assert.ok(uvRevealRadius(99, max) > max);
  assert.equal(uvRevealRadius(0, 0.1), 0.1, 'bloco menor que o começo: já aparece inteiro');
  assert.ok(UV_LIT_FX.REVEAL_TIME > 0 && UV_LIT_FX.REVEAL_TIME <= 0.5, 'curto: o bloco já é sólido desde o começo');
});

test('cintilar: o brilho oscila sem passar do aceso normal nem cair abaixo de 1 - FLICKER_DEPTH', () => {
  const seen = new Set();
  for (let t = 0; t < 5; t += 0.013) {
    const f = uvFlicker(t, 3);
    assert.ok(f <= 1 + 1e-12 && f >= 1 - UV_LIT_FX.FLICKER_DEPTH - 1e-12, `t = ${t}: ${f}`);
    seen.add(f.toFixed(3));
  }
  assert.ok(seen.size > 20, 'muda com o tempo');
  assert.notEqual(uvFlicker(1, 0), uvFlicker(1, 5), 'cada bloco fora de compasso');
  assert.ok(UV_LIT_FX.FLICKER_DEPTH > 0 && UV_LIT_FX.FLICKER_DEPTH <= 0.2, 'leve');
  assert.ok(UV_LIT_FX.SPARKLE_DEPTH > 0 && UV_LIT_FX.SPARKLE_DEPTH < 0.5);
});

// ---- Desenho ----

test('desenho: o bloco acende a partir do ponto de contato da aura e cresce quadro a quadro', () => {
  const s = createUvPaint(mapOf(uvWall()));
  const scene = new THREE.Scene();
  const layer = createUvPaintLayer(scene, s);
  const aura = auraAt(3, 0, 2, 25);
  const auras = () => [aura];
  layer.sync({ auras, dt: FRAME });
  assert.equal(layer.visibleCount, 0);
  stepUvPaint(s, [aura], DT);
  layer.sync({ auras, dt: FRAME });
  const fx0 = layer.effectOf(0);
  assert.equal(layer.visibleCount, 1);
  assert.deepEqual({ x: fx0.contact.x, y: fx0.contact.y, z: fx0.contact.z }, uvContactPoint(s.boxes[0], [aura]));
  assert.equal(fx0.reveal, UV_LIT_FX.REVEAL_START_RADIUS, 'começa pequeno no contato');
  assert.equal(fx0.front, 1, 'faixa clara na frente do acender');
  assert.equal(layer.revealingCount, 1);
  layer.sync({ auras, dt: UV_LIT_FX.REVEAL_TIME / 2 });
  const fx1 = layer.effectOf(0);
  assert.ok(fx1.reveal > fx0.reveal, 'cresce');
  layer.sync({ auras, dt: UV_LIT_FX.REVEAL_TIME });
  const fx2 = layer.effectOf(0);
  assert.ok(fx2.reveal > farthestCornerDistance(fx0.contact, s.boxes[0]), 'cobre o bloco inteiro');
  assert.equal(fx2.front, 0, 'sem faixa depois de acender');
  assert.equal(layer.revealingCount, 0);
});

test('desenho: a aura encostando de novo num bloco aceso não recomeça o acender; apagar e acender de novo recomeça', () => {
  const s = createUvPaint(mapOf(uvWall()));
  const layer = createUvPaintLayer(new THREE.Scene(), s);
  const a1 = auraAt(3, 0, 2, 25);
  stepUvPaint(s, [a1], DT);
  layer.sync({ auras: () => [a1], dt: FRAME }); // quadro em que acende
  layer.sync({ auras: () => [a1], dt: 1 }); // já acendeu inteiro
  const c1 = layer.effectOf(0).contact;
  const a2 = auraAt(3, 0, -4, 25);
  stepUvPaint(s, [a2], DT);
  layer.sync({ auras: () => [a2], dt: FRAME });
  assert.ok(layer.effectOf(0).contact.equals(c1), 'mesmo contato');
  assert.equal(layer.revealingCount, 0, 'continua inteiro');
  for (let i = 0; i < Math.ceil(UV.UV_ACTIVE_TIME / DT) + 2; i++) stepUvPaint(s, [], DT);
  layer.sync({ auras: () => [], dt: FRAME });
  assert.equal(layer.visibleCount, 0, 'apagou');
  stepUvPaint(s, [a2], DT);
  layer.sync({ auras: () => [a2], dt: FRAME });
  assert.equal(layer.effectOf(0).contact.z, -4, 'novo contato');
  assert.equal(layer.revealingCount, 1, 'acende de novo do começo');
});

test('desenho na sala: o estado vem do servidor e o contato sai das auras já desenhadas (sem mensagem nova)', () => {
  const s = createUvPaint(mapOf(uvWall()));
  const layer = createUvPaintLayer(new THREE.Scene(), s);
  const other = auraAt(3.5, 0, -3, 22); // outro jogador, como desenhado
  let asked = 0;
  const auras = () => {
    asked++;
    return [other];
  };
  layer.sync({ auras, dt: FRAME });
  assert.equal(asked, 0, 'nenhum bloco acendeu: as auras nem são lidas');
  applyUvState(s, [[0, UV.UV_ACTIVE_TIME]], 0, { full: true });
  assert.equal(s.boxes[0].active, true);
  layer.sync({ auras, dt: FRAME });
  layer.sync({ auras, dt: FRAME });
  assert.equal(asked, 1, 'as auras são lidas só no quadro em que o bloco acende');
  assert.deepEqual(layer.effectOf(0).contact.toArray(), [4.75, other.center.y, -3]);
});

test('desenho: pisca antes de apagar pela regra da F4-04 e cintila sem passar do aceso normal', () => {
  const s = createUvPaint(mapOf(uvWall()));
  const layer = createUvPaintLayer(new THREE.Scene(), s);
  stepUvPaint(s, [auraAt(3, 0, 0, 25)], DT);
  layer.sync({ dt: 1 });
  for (let t = 0; t < 2; t += 0.05) {
    layer.sync({ dt: 0.05 });
    const fx = layer.effectOf(0);
    assert.equal(fx.level, 1);
    assert.ok(fx.flicker <= 1 && fx.flicker >= 1 - UV_LIT_FX.FLICKER_DEPTH, `cintila: ${fx.flicker}`);
    assert.ok(fx.level * fx.flicker <= 1, 'nunca mais forte que o aceso normal');
  }
  for (const left of [0.95, 0.9, 0.8, 0.5, 0.2, 0.05]) {
    s.timers[0] = left;
    layer.sync({ dt: FRAME });
    assert.equal(layer.effectOf(0).level, uvWarnState(left).level, `${left} s para apagar`);
    assert.equal(layer.dimCount, uvWarnState(left).dim ? 1 : 0);
  }
  assert.ok(UV.UV_WARN_MIN_LEVEL < 1);
});

test('desenho: um programa de desenho para todos os blocos, nada novo ao acender, e o efeito entra no material', () => {
  const s = createUvPaint(treino);
  const scene = new THREE.Scene();
  const layer = createUvPaintLayer(scene, s);
  layer.prepare(true);
  const materials = new Set();
  scene.traverse((o) => o.material && materials.add(o.material));
  const keys = new Set([...materials].map((m) => `${m.type}:${m.customProgramCacheKey()}`));
  assert.deepEqual([...keys].sort(), ['LineBasicMaterial:tinta-uv-f5-06', 'MeshStandardMaterial:tinta-uv-f5-06'], 'só dois programas (bloco e contorno), prontos no preparo');
  layer.prepare(false);
  let objects = 0;
  scene.traverse(() => objects++);
  s.timers.fill(UV.UV_ACTIVE_TIME);
  s.boxes.forEach((b) => (b.active = true));
  for (let i = 0; i < 30; i++) layer.sync({ auras: () => [auraAt(90, 0, -60, 25)], dt: FRAME });
  let after = 0;
  const now = new Set();
  scene.traverse((o) => {
    after++;
    if (o.material) now.add(o.material);
  });
  assert.equal(after, objects, 'sem objeto novo');
  for (const m of now) assert.ok(materials.has(m), 'sem material novo');
  // O efeito entra de verdade nos trechos de shader do Three.js (se um trecho mudar de nome, falha aqui).
  for (const [mat, lib] of [[layer.group.children[0].children[0].material, THREE.ShaderLib.standard], [layer.group.children[0].children[1].material, THREE.ShaderLib.basic]]) {
    const shader = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
    mat.onBeforeCompile(shader);
    assert.match(shader.vertexShader, /vUvWorld = \(modelMatrix/);
    assert.match(shader.fragmentShader, /if \(uvDist > uUvReveal\) discard;/);
    assert.match(shader.fragmentShader, /diffuseColor\.rgb = uvWhiten/);
    assert.ok(shader.uniforms.uUvContact && shader.uniforms.uUvLevel && shader.uniforms.uUvTime);
  }
  const std = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  layer.group.children[0].children[0].material.onBeforeCompile(std);
  assert.match(std.fragmentShader, /totalEmissiveRadiance = uvWhiten/, 'brilho próprio também segue o efeito');
  const mesh = layer.group.children[0].children[0];
  assert.equal(mesh.material.emissive.getHex(), UV_LIT_VIEW.EMISSIVE);
});

// ---- Paleta, bloom e qualidade (COORDENACAO-F5) ----

test('cores da Tinta UV vêm da paleta (roxo UV da ESTETICA.md) e ficam longe das cores de jogador', () => {
  assert.equal(UV_LIT_VIEW.COLOR, PALETA.UV);
  assert.equal(UV_LIT_VIEW.EMISSIVE, PALETA.UV);
  const rgb = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
  const dist = (a, b) => Math.hypot(...rgb(a).map((v, k) => v - rgb(b)[k]));
  for (const c of PLAYER_COLORS) {
    const hex = parseInt(c.slice(1), 16);
    assert.ok(dist(PALETA.UV, hex) > 80, `Tinta UV longe da cor de jogador ${c}`);
  }
});

test('bloom: com limiar, o brilho próprio da Tinta UV acesa fica acima dele; sem bloom, o de base', () => {
  assert.equal(uvGlowIntensity(null, 1), UV_LIT_VIEW.EMISSIVE_INTENSITY);
  assert.equal(uvGlowIntensity(null, 2), UV_LIT_VIEW.EMISSIVE_INTENSITY * 2, 'escala de brilho');
  const lum = linearLuminance(UV_LIT_VIEW.EMISSIVE);
  assert.ok(near(linearLuminance(0xffffff), 1, 1e-9) && near(linearLuminance(0x000000), 0));
  for (const limiar of [0.05, 0.2, 0.5, 0.85, 1]) {
    const g = uvGlowIntensity(limiar, 1);
    assert.ok(lum * g > limiar, `limiar ${limiar}: luminância ${(lum * g).toFixed(3)}`);
    assert.ok(g >= UV_LIT_VIEW.EMISSIVE_INTENSITY);
  }
  const layer = createUvPaintLayer(new THREE.Scene(), createUvPaint(mapOf(uvWall())), { glow: uvGlowIntensity(0.85, 1) });
  assert.ok(layer.group.children[0].children[0].material.emissiveIntensity * lum > 0.85, 'o material usa esse brilho');
  assert.equal(BLOOM_LIMIAR, null, 'provisório: sem bloom no main até a F5-01');
});

test('qualidade baixa: sem a cintilação em pontinhos (a do bloco inteiro continua)', () => {
  const s = createUvPaint(mapOf(uvWall()));
  const low = createUvPaintLayer(new THREE.Scene(), s, { quality: 'baixa' });
  const high = createUvPaintLayer(new THREE.Scene(), s, { quality: 'alta' });
  assert.equal(low.sparkle, false);
  assert.equal(high.sparkle, true);
  assert.equal(low.group.children[0].children[0].material.userData.uv.uUvSparkleDepth.value, 0);
  assert.equal(high.group.children[0].children[0].material.userData.uv.uUvSparkleDepth.value, UV_LIT_FX.SPARKLE_DEPTH);
  assert.equal(qualidadeAtual(), 'alta', 'provisório até artPalette.js');
});

test('sync() sem argumentos usa as auras ligadas uma vez (setAuraSource) e o relógio próprio', () => {
  const s = createUvPaint(mapOf(uvWall()));
  const layer = createUvPaintLayer(new THREE.Scene(), s);
  const aura = auraAt(3, 0, 2, 25);
  layer.setAuraSource(() => [aura]);
  stepUvPaint(s, [aura], DT);
  layer.sync();
  assert.deepEqual(layer.effectOf(0).contact.toArray(), [4.75, aura.center.y, 2]);
});
