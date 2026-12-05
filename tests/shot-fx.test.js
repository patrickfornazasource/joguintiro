// F5-07: efeitos de tiro (rastro de tinta, faíscas, marcas de impacto como decalque).
// Regras puras em shared/combat/impact.js; desenho em src/world/tracers.js com conjuntos fixos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PLAYER, PLAYER_COLORS } from '../shared/constants.js';
import { box } from '../shared/maps/format.js';
import { castRay } from '../shared/combat/hitscan.js';
import { createPlayer } from '../shared/physics/player.js';
import { createCharge } from '../shared/combat/charge.js';
import { createWeapon, fireRifle } from '../shared/combat/weapons.js';
import { boxHitNormal, impactMark, sparkVelocities, sparkPosition, fadeAt, createRing, ringTake, ringSetLimit, sparkCountFor, hash01, incomingShots, shooterEye } from '../shared/combat/impact.js';
import { createTracers } from '../src/world/tracers.js';
import { iniciarEfeitosVisuais } from '../src/world/visualFx.js';
import { SHOT_FX } from '../src/config/shotFx.js';
import { SHOT_COLORS, BLOOM_LIMIAR, BLOOM_SCALE, HIERARCHY, setArtQuality } from '../src/config/artPalette.js';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const wall = () => box(0, 2, -10, 4, 4, 1); // face da frente em z = -9,5; x de -2 a 2; y de 0 a 4

// ---- Regras puras ----

test('lado da parede: a face onde o tiro entrou, virada contra o tiro', () => {
  const b = wall();
  assert.deepEqual(boxHitNormal({ x: 0, y: 1, z: -9.5 }, { x: 0, y: 0, z: -1 }, b), { x: 0, y: 0, z: 1 });
  assert.deepEqual(boxHitNormal({ x: 2, y: 1, z: -10 }, { x: -1, y: 0, z: 0 }, b), { x: 1, y: 0, z: 0 });
  assert.deepEqual(boxHitNormal({ x: 0, y: 4, z: -10 }, { x: 0.3, y: -0.9, z: 0.1 }, b), { x: 0, y: 1, z: 0 }, 'de cima, no topo');
  // Tiro inclinado que entra pela frente: a face da frente, não a de cima.
  assert.deepEqual(boxHitNormal({ x: 0.5, y: 3.9, z: -9.5 }, { x: 0.1, y: -0.2, z: -0.97 }, b), { x: 0, y: 0, z: 1 });
  // Começando dentro: contra a maior parte da direção.
  assert.deepEqual(boxHitNormal({ x: 0, y: 1, z: -10 }, { x: 0, y: 0, z: -1 }, b), { x: 0, y: 0, z: 1 });
});

test('o raio do tiro devolve o lado da caixa, e o evento do tiro leva o lado e a caixa', () => {
  const b = wall();
  const r = castRay({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 0, z: -1 }, 100, { map: { boxes: [b] } });
  assert.equal(r.kind, 'box');
  assert.deepEqual(r.normal, { x: 0, y: 0, z: 1 });
  assert.equal(castRay({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 0, z: 1 }, 100, { map: { boxes: [b] } }).normal, undefined, 'sem acerto, sem lado');
  const player = createPlayer({ x: 0, y: 0, z: 0 });
  const charge = createCharge();
  charge.value = 100;
  fireRifle({ player, charge, weapon: createWeapon('rifle') }, { origin: { x: 0, y: PLAYER.EYE_HEIGHT, z: 0 }, dir: { x: 0, y: 0, z: -1 } }, { map: { boxes: [b] } });
  const shot = player.events.find((e) => e.type === 'shot');
  assert.equal(shot.hit, 'box');
  assert.deepEqual(shot.normal, { x: 0, y: 0, z: 1 });
  assert.equal(shot.box, b);
});

test('marca de impacto: um pouco fora da parede, sem passar da borda', () => {
  const b = wall();
  const cfg = { radius: 0.1, offset: 0.01 };
  const n = { x: 0, y: 0, z: 1 };
  const m = impactMark({ x: 0.5, y: 1, z: -9.5 }, n, b, cfg);
  assert.ok(near(m.pos.z, -9.49) && m.pos.x === 0.5 && m.pos.y === 1);
  assert.deepEqual(m.normal, n);
  // Perto da quina: puxada para dentro da face (não fica pendurada no ar).
  const edge = impactMark({ x: 1.98, y: 3.99, z: -9.5 }, n, b, cfg);
  assert.ok(near(edge.pos.x, 1.9) && near(edge.pos.y, 3.9));
  // Face mais estreita que a marca: centro da face naquele eixo.
  const thin = box(0, 2, 0, 0.1, 4, 4);
  const t = impactMark({ x: 0.05, y: 1, z: 0.3 }, { x: 1, y: 0, z: 0 }, thin, { radius: 0.2, offset: 0 });
  assert.ok(near(t.pos.y, 1) && near(t.pos.z, 0.3));
  const narrow = box(0, 0.05, 0, 4, 0.1, 4); // tampa fina: face de cima grande, lados finos
  const side = impactMark({ x: 2, y: 0.08, z: 1 }, { x: 1, y: 0, z: 0 }, narrow, { radius: 0.2, offset: 0 });
  assert.ok(near(side.pos.y, 0.05), 'lado fino: centro da altura');
  // Sem caixa: só o afastamento.
  assert.deepEqual(impactMark({ x: 1, y: 2, z: 3 }, { x: 0, y: 1, z: 0 }, null, { radius: 1, offset: 0.5 }).pos, { x: 1, y: 2.5, z: 3 });
});

test('faíscas: sempre para fora da superfície, mesmas no mesmo tiro, velocidade limitada', () => {
  const n = { x: 0, y: 0, z: 1 };
  const cfg = { speed: 7, speedJitter: 0.6, spread: 0.65 };
  const out = Array.from({ length: 12 }, () => ({ x: 0, y: 0, z: 0 }));
  for (const dir of [{ x: 0, y: 0, z: -1 }, { x: 0.99, y: 0, z: -0.141 }, { x: 0, y: -0.7, z: -0.714 }]) {
    for (let seed = 1; seed < 40; seed++) {
      const made = sparkVelocities(dir, n, 10, cfg, seed, out);
      assert.equal(made, 10);
      for (let i = 0; i < made; i++) {
        const v = out[i];
        assert.ok(dot(v, n) > 0, `faísca ${i} entrou na parede (semente ${seed})`);
        const sp = Math.hypot(v.x, v.y, v.z);
        assert.ok(sp <= cfg.speed + 1e-9 && sp >= cfg.speed * (1 - cfg.speedJitter) - 1e-9);
      }
    }
  }
  const a = out.map((v) => ({ ...v }));
  sparkVelocities({ x: 0, y: 0, z: -1 }, n, 12, cfg, 7, out);
  const first = out.map((v) => ({ ...v }));
  sparkVelocities({ x: 0, y: 0, z: -1 }, n, 12, cfg, 7, out);
  assert.deepEqual(out, first, 'mesma semente, mesmas faíscas');
  assert.notDeepEqual(first, a);
  // Nunca escreve além da lista que recebeu (sem criar objetos).
  assert.equal(sparkVelocities({ x: 0, y: 0, z: -1 }, n, 50, cfg, 1, out), out.length);
  // Ricochete puro (sem espalhar): o tiro refletido.
  const one = [{ x: 0, y: 0, z: 0 }];
  sparkVelocities({ x: 0.6, y: 0, z: -0.8 }, n, 1, { speed: 5, speedJitter: 0, spread: 0 }, 3, one);
  assert.ok(near(one[0].x, 3, 1e-9) && near(one[0].z, 4, 1e-9));
  for (let i = 0; i < 100; i++) assert.ok(hash01(9, i) >= 0 && hash01(9, i) < 1);
});

test('faíscas caem com a gravidade', () => {
  const p = sparkPosition({ x: 0, y: 2, z: 0 }, { x: 1, y: 0, z: 0 }, 0.5, 10, { x: 0, y: 0, z: 0 });
  assert.ok(near(p.x, 0.5) && near(p.y, 2 - 1.25) && p.z === 0);
});

test('some aos poucos; com a captura parada, fica na mesma parte da vida', () => {
  assert.equal(fadeAt(0, 1), 1);
  assert.equal(fadeAt(0.25, 1), 0.75);
  assert.equal(fadeAt(2, 1), 0);
  assert.equal(fadeAt(5, 1, 0.3), 0.7, 'parado em 30%');
  assert.equal(fadeAt(0.1, 1, 0.3), 0.9);
  assert.equal(fadeAt(1, 0), 0);
});

test('anel de lugares: dá a volta, toma o lugar do mais velho e encolhe na qualidade baixa', () => {
  const r = createRing(4);
  assert.deepEqual([ringTake(r), ringTake(r), ringTake(r), ringTake(r), ringTake(r)], [0, 1, 2, 3, 0]);
  assert.deepEqual(ringSetLimit(r, 2), [2, 3], 'lugares que saem de uso');
  assert.deepEqual([ringTake(r), ringTake(r), ringTake(r)], [1, 0, 1]);
  assert.deepEqual(ringSetLimit(r, 99), [], 'nunca passa do tamanho criado');
  assert.equal(r.limit, 4);
  assert.throws(() => createRing(0));
  assert.equal(sparkCountFor(6, 1), 6);
  assert.equal(sparkCountFor(6, 0.4), 2);
  assert.equal(sparkCountFor(2, 0.1), 1, 'pelo menos 1');
  assert.equal(sparkCountFor(0, 1), 0);
});

test('tiro de outro jogador que me acertou: sai da mensagem de dano que já chega (sem mensagem nova)', () => {
  const msgs = [
    { type: 'health', health: 80 },
    { type: 'damage', role: 'victim', by: 'b', dir: { x: 1, y: 0, z: 0 }, weapon: 'rifle' },
    { type: 'damage', role: 'victim', by: 'c', dir: { x: 0, y: 0, z: 1 }, weapon: 'spray' },
    { type: 'damage', role: 'victim', by: 'c', dir: { x: 0, y: 0, z: 1 }, weapon: 'spray' },
    { type: 'damage', role: 'victim', by: 'd', dir: { x: 0, y: 1, z: 0 }, weapon: 'can' },
    { type: 'damage', role: 'victim', by: null, dir: { x: 0, y: -1, z: 0 }, weapon: null },
    { type: 'damage', role: 'attacker', to: 'b', point: { x: 0, y: 0, z: 0 }, weapon: 'rifle' },
  ];
  assert.deepEqual(incomingShots(msgs), [
    { by: 'b', dir: { x: 1, y: 0, z: 0 }, weapon: 'rifle' },
    { by: 'c', dir: { x: 0, y: 0, z: 1 }, weapon: 'spray' },
  ]);
  assert.deepEqual(shooterEye('b', [{ id: 'a', pos: { x: 9, y: 9, z: 9 } }, { id: 'b', pos: { x: 1, y: 2, z: 3 } }], 1.6), { x: 1, y: 3.6, z: 3 });
  assert.equal(shooterEye('z', [{ id: 'b', pos: { x: 1, y: 2, z: 3 } }], 1.6), null);
});

// ---- Contrato de arte ----

test('cores e brilho do contrato de arte: tiros acima do limiar, resto da marca abaixo, nenhuma cor de jogador', () => {
  assert.equal(SHOT_FX.TRACER.COLOR, SHOT_COLORS.TRACER);
  assert.equal(SHOT_FX.SPARK.COLOR, SHOT_COLORS.SPARK);
  assert.equal(SHOT_FX.DECAL.CORE_COLOR, SHOT_COLORS.IMPACT_CORE);
  assert.equal(SHOT_FX.DECAL.RING_COLOR, SHOT_COLORS.IMPACT_RING);
  assert.equal(SHOT_FX.TRACER.BRIGHTNESS, BLOOM_SCALE.SHOT_TRACER);
  assert.equal(SHOT_FX.SPARK.BRIGHTNESS, BLOOM_SCALE.SHOT_SPARK);
  assert.ok(SHOT_FX.TRACER.BRIGHTNESS > BLOOM_LIMIAR && SHOT_FX.SPARK.BRIGHTNESS > BLOOM_LIMIAR && SHOT_FX.DECAL.RING_HOT > BLOOM_LIMIAR);
  assert.ok(SHOT_FX.DECAL.RING_REST < BLOOM_LIMIAR, 'a marca que fica não brilha como tiro');
  assert.ok(SHOT_FX.DECAL.RING_REST < BLOOM_SCALE.GRAFFITI_MAX, 'a marca que fica fica abaixo da pichação');
  assert.ok(HIERARCHY.SHOTS_AND_HAZARDS < HIERARCHY.PLAYERS);
  const players = PLAYER_COLORS.map((c) => c.toLowerCase());
  for (const c of [SHOT_FX.TRACER.COLOR, SHOT_FX.SPARK.COLOR, SHOT_FX.DECAL.CORE_COLOR, SHOT_FX.DECAL.RING_COLOR]) assert.ok(!players.includes(c.toLowerCase()), `${c} é cor de jogador`);
  // O rastro antigo usava o ciano e o rosa das armas, que são cores de jogador: agora não.
  assert.ok(SHOT_FX.LOW.SPARK_SCALE < 1 && SHOT_FX.LOW.DECAL_MAX < SHOT_FX.DECAL.MAX);
});

// ---- Desenho com conjuntos fixos ----

const shotAt = (fx, n, weapon = 'rifle') => {
  const b = wall();
  for (let i = 0; i < n; i++) {
    const point = { x: -1.5 + (i % 30) * 0.1, y: 1 + (i % 7) * 0.3, z: -9.5 };
    fx.add({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 0, z: -1 }, point, weapon, { hit: 'box', normal: { x: 0, y: 0, z: 1 }, box: b });
  }
};
const countAll = (scene) => {
  let n = 0;
  scene.traverse(() => n++);
  return n;
};

test('desenho: rastro, faíscas e marca num tiro na parede, com cópias fixas criadas ao abrir', () => {
  const scene = new THREE.Scene();
  const fx = createTracers(scene);
  const objects = countAll(scene);
  const meshes = fx.group.children;
  assert.equal(meshes.length, 4);
  assert.ok(meshes.every((m) => m.isInstancedMesh), 'conjuntos de cópias (InstancedMesh)');
  const geoms = meshes.map((m) => m.geometry.uuid);
  const mats = meshes.map((m) => m.material.uuid);
  assert.equal(fx.count, 0);
  // Ligados ao abrir (cópias de tamanho zero) para o desenho de preparo mandar as formas à placa de vídeo.
  const zeroScale = new THREE.Matrix4();
  meshes[0].getMatrixAt(0, zeroScale);
  assert.equal(new THREE.Vector3().setFromMatrixScale(zeroScale).length(), 0);
  fx.update(0);
  assert.ok(meshes.every((m) => !m.visible), 'nada aparece antes do primeiro tiro');
  shotAt(fx, 1);
  fx.update(0.01);
  assert.equal(fx.tracerCount, 1);
  assert.equal(fx.sparkCount, SHOT_FX.SPARK.PER_HIT.rifle);
  assert.equal(fx.decalCount, 1);
  assert.ok(meshes.every((m) => m.visible), 'os três efeitos aparecem');
  // Tiro no nada: só o rastro. Tiro em alvo: rastro e faíscas, sem marca.
  fx.add({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 1, z: 0 }, { x: 0, y: 200, z: 0 }, 'rifle', { hit: 'none' });
  fx.add({ x: 0, y: 1.6, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 3, y: 1.6, z: 0 }, 'rifle', { hit: 'target' });
  assert.equal(fx.tracerCount, 3);
  assert.equal(fx.sparkCount, SHOT_FX.SPARK.PER_HIT.rifle * 2);
  assert.equal(fx.decalCount, 1);
  // Muitos tiros: nada passa do limite, nada novo é criado.
  shotAt(fx, 500, 'spray');
  fx.update(0.01);
  assert.equal(fx.tracerCount, SHOT_FX.TRACER.MAX);
  assert.equal(fx.sparkCount, SHOT_FX.SPARK.MAX);
  assert.equal(fx.decalCount, SHOT_FX.DECAL.MAX);
  assert.equal(countAll(scene), objects);
  assert.deepEqual(fx.group.children.map((m) => m.geometry.uuid), geoms);
  assert.deepEqual(fx.group.children.map((m) => m.material.uuid), mats);
  // Rastros e faíscas somem; as marcas ficam (o anel esfria até o resto fraco).
  for (let k = 0; k < 60; k++) fx.update(1 / 60);
  assert.equal(fx.count, 0);
  assert.equal(fx.decalCount, SHOT_FX.DECAL.MAX);
  const ring = fx.group.children.find((m) => m.name === 'anéis das marcas');
  const c = new THREE.Color();
  ring.getColorAt(0, c);
  const rest = new THREE.Color(SHOT_FX.DECAL.RING_COLOR).multiplyScalar(SHOT_FX.DECAL.RING_REST);
  assert.ok(near(c.r, rest.r, 1e-6) && near(c.g, rest.g, 1e-6));
  assert.ok(!fx.group.children.find((m) => m.name === 'rastros de tinta').visible, 'sem rastro vivo, o conjunto não é desenhado');
});

test('desenho: a marca fica virada para fora da parede, encostada nela', () => {
  const scene = new THREE.Scene();
  const fx = createTracers(scene);
  const b = wall();
  fx.add({ x: 5, y: 1.6, z: -10 }, { x: -1, y: 0, z: 0 }, { x: 2, y: 1.6, z: -10 }, 'rifle', { hit: 'box', box: b }); // sem lado: calcula pela caixa
  const core = fx.group.children.find((m) => m.name === 'marcas de impacto');
  const mat = new THREE.Matrix4();
  core.getMatrixAt(0, mat);
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  mat.decompose(p, q, s);
  assert.ok(near(p.x, 2 + SHOT_FX.DECAL.OFFSET, 1e-6) && near(p.y, 1.6, 1e-6) && near(p.z, -10, 1e-6));
  const facing = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
  assert.ok(near(facing.x, 1, 1e-6), 'virada para +x (para fora da parede)');
  assert.ok(near(s.x, SHOT_FX.DECAL.RADIUS.rifle, 1e-6));
});

test('qualidade baixa e efeitos reduzidos: menos faíscas por acerto e menos marcas, sem criar nada', () => {
  const scene = new THREE.Scene();
  const fx = createTracers(scene);
  const objects = countAll(scene);
  fx.setQuality('baixa');
  assert.equal(fx.limits.decals, SHOT_FX.LOW.DECAL_MAX);
  shotAt(fx, 1, 'sniper');
  assert.equal(fx.sparkCount, sparkCountFor(SHOT_FX.SPARK.PER_HIT.sniper, SHOT_FX.LOW.SPARK_SCALE));
  shotAt(fx, 100);
  assert.equal(fx.decalCount, SHOT_FX.LOW.DECAL_MAX);
  fx.setQuality('alta');
  assert.equal(fx.limits.decals, SHOT_FX.DECAL.MAX);
  fx.setReduced(true);
  assert.equal(fx.limits.decals, SHOT_FX.LOW.DECAL_MAX, '?reduzir-efeitos=1 vale como a baixa');
  assert.equal(fx.limits.sparkScale, SHOT_FX.LOW.SPARK_SCALE);
  fx.setReduced(false);
  // Com mais marcas que o limite novo, as de fora somem (não ficam paradas na parede para sempre).
  shotAt(fx, 100);
  fx.setQuality('baixa');
  assert.equal(fx.decalCount, SHOT_FX.LOW.DECAL_MAX);
  assert.equal(countAll(scene), objects);
});

test('captura parada: rastro e faíscas não somem enquanto a captura segura', () => {
  const fx = createTracers(new THREE.Scene());
  fx.holdFx(0.3);
  shotAt(fx, 1);
  for (let k = 0; k < 120; k++) fx.update(1 / 60);
  assert.equal(fx.tracerCount, 1);
  assert.equal(fx.sparkCount, SHOT_FX.SPARK.PER_HIT.rifle);
  fx.holdFx(null);
  for (let k = 0; k < 60; k++) fx.update(1 / 60);
  assert.equal(fx.count, 0);
});

test('preparo: monta o desenho dos efeitos ao abrir e não deixa nada aparecendo', () => {
  const scene = new THREE.Scene();
  const fx = createTracers(scene);
  let seen = null;
  fx.update(0);
  const uploaded = [];
  fx.warmup({ compile: () => (seen = fx.group.children.map((m) => m.visible)), initTexture: (t) => uploaded.push(t) }, null);
  assert.deepEqual(seen, [true, true, true, true]);
  assert.equal(uploaded.length, 2, 'imagens das marcas vão para a placa de vídeo ao abrir');
  assert.ok(fx.group.children.every((m) => !m.visible));
});

test('ligação ao jogo: qualidade, efeitos reduzidos e tiro de outro jogador pela fila de combate', () => {
  const scene = new THREE.Scene();
  const fx = createTracers(scene);
  const me = { reduceFx: false, look() {}, yaw: 0, pitch: 0, sensitivity: 0.002 };
  const msgs = [{ type: 'damage', role: 'victim', by: 'b', dir: { x: 0, y: 0, z: -1 }, weapon: 'sniper', health: 50 }];
  const netClient = { drainCombat: () => msgs.splice(0), others: () => [{ id: 'b', pos: { x: 0, y: 0, z: 30 } }] };
  const win = { __teste: {} };
  iniciarEfeitosVisuais({
    renderer: { compile() {} }, camera: { aspect: 1, position: { x: 0, y: 1.6, z: 0 } }, me,
    uvLayer: { setAuraSource() {}, holdReveal() {}, revealingCount: 0 }, uvAuras: () => [], viewmodel: { render() {} },
    search: '?reduzir-efeitos=1', win, tracers: fx, netClient,
  });
  assert.equal(fx.limits.decals, SHOT_FX.LOW.DECAL_MAX, '?reduzir-efeitos=1 chega aos efeitos de tiro');
  const got = netClient.drainCombat();
  assert.equal(got.length, 1, 'o jogo recebe as mesmas mensagens');
  assert.equal(fx.tracerCount, 1, 'rastro do tiro que me acertou');
  assert.equal(fx.sparkCount, 0);
  assert.equal(netClient.drainCombat().length, 0);
  assert.equal(fx.tracerCount, 1);
  setArtQuality('baixa');
  assert.equal(fx.limits.sparkScale, SHOT_FX.LOW.SPARK_SCALE);
  setArtQuality('alta');
  assert.deepEqual(win.__teste.shotFx().tracers, 1);
});

test('main.js: os tiros passam o evento inteiro (lado e caixa) e os efeitos entram pela mesma linha', async () => {
  const fs = await import('node:fs');
  const code = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(code, /tracers\.add\(e\.origin, e\.dir, e\.point, e\.weapon, e\)/);
  assert.equal(code.split('\n').filter((l) => /iniciarEfeitosVisuais\(/.test(l)).length, 1);
  // F5-11 acrescentou os jogadores falsos (ghosts) na mesma linha.
  assert.match(code, /iniciarEfeitosVisuais\(\{[^}]*tracers, netClient(, [^}]*)? \}\)/);
});

// ---- Captura automática (backlog do #90) ----

test('captura: --conferir-uv e --conferir-acender-uv vão para a estação 11 do treino sozinhas', async () => {
  const { withDefaultParams, UV_DEFAULT_PARAMS } = await import('../scripts/shotDefaults.js');
  assert.equal(UV_DEFAULT_PARAMS, 'mapa=treino&spawn=11');
  assert.equal(withDefaultParams('', { uvReveal: true }), '?mapa=treino&spawn=11');
  assert.equal(withDefaultParams('?fantasma=1', { uv: true }), '?fantasma=1&mapa=treino&spawn=11');
  assert.equal(withDefaultParams('?mapa=sandbox', { uv: true }), '?mapa=sandbox', 'mapa escolhido fica');
  assert.equal(withDefaultParams('?fantasma=1', {}), '?fantasma=1', 'outras conferências não mudam');
  // O CI continua conferindo a mesma coisa: as duas capturas caem no treino, estação 11.
  const fs = await import('node:fs');
  const ci = fs.readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
  for (const flag of ['--conferir-uv ', '--conferir-acender-uv ']) {
    const line = ci.split('\n').find((l) => l.includes(flag));
    assert.ok(line, `${flag} no CI`);
    const params = /--url-params "([^"]*)"/.exec(line)?.[1] ?? '';
    const final = withDefaultParams(params, { uv: true });
    assert.match(final, /[?&]mapa=treino(&|$)/);
    assert.match(final, /[?&]spawn=11(&|$)/);
  }
  assert.match(ci, /--conferir-tiro --out tiro\.png/, 'captura dos efeitos de tiro no CI');
});

test('contrato de arte do Artista (artPalette.js): padrões (qualidade média, brilho 1, bloom 0,36) e efeitos inteiros na média', async () => {
  const { artSettings } = await import('../src/config/artPalette.js');
  assert.equal(artSettings.brightness, 1);
  assert.equal(artSettings.bloomStrength, 0.36);
  const fx = createTracers(new THREE.Scene());
  fx.setQuality('media');
  assert.equal(fx.limits.decals, SHOT_FX.DECAL.MAX, 'na média, todas as marcas');
  assert.equal(fx.limits.sparkScale, 1, 'na média, todas as faíscas');
});
