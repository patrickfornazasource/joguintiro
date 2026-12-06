// Efeitos visuais de combate (clarão do cano, faíscas e marca na cor do dono, rastro fino e explosão ao morrer).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCombatFx } from '../src/world/combatFx.js';
import { createTracers } from '../src/world/tracers.js';
import { createViewmodel } from '../src/world/viewmodel.js';
import { iniciarEfeitosVisuais } from '../src/world/visualFx.js';
import { resolveReduceFx } from '../src/player/localPlayer.js';
import { COMBAT_FX } from '../src/config/combatFx.js';
import { SHOT_FX } from '../src/config/shotFx.js';
import { VIEWMODEL } from '../src/config/camera.js';
import { box } from '../shared/maps/format.js';

const countAll = (scene) => {
  let n = 0;
  scene.traverse(() => n++);
  return n;
};

test('?reduzir=1 funciona como atalho de ?reduzir-efeitos=1', () => {
  const data = new Map();
  const storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
  assert.equal(resolveReduceFx('?reduzir=1', storage), true);
  assert.equal(resolveReduceFx('', storage), true);
  assert.equal(resolveReduceFx('?reduzir=0', storage), false);
  assert.equal(resolveReduceFx('', storage), false);
});

test('clarão do cano: curto, na cor da arma, sem luz real nova e some sozinho', () => {
  const vm = createViewmodel();
  const lightsBefore = [];
  vm.scene.traverse((o) => { if (o.isLight) lightsBefore.push(o); });
  vm.update({ weaponId: 'rifle', dt: 1 / 60 });
  assert.equal(vm.muzzleFlashActive, false);

  vm.onEvent({ type: 'shot', weapon: 'rifle' });
  vm.update({ weaponId: 'rifle', dt: 0.01 });
  assert.equal(vm.muzzleFlashActive, true, 'clarão acende ao atirar');

  // Nenhuma luz real nova criada
  const lightsAfter = [];
  vm.scene.traverse((o) => { if (o.isLight) lightsAfter.push(o); });
  assert.equal(lightsAfter.length, lightsBefore.length, 'sem luzes reais novas');

  // Some rapidamente (curto)
  vm.update({ weaponId: 'rifle', dt: COMBAT_FX.MUZZLE_FLASH.WEAPON.rifle.life + 0.02 });
  assert.equal(vm.muzzleFlashActive, false, 'clarão apaga rápido');

  // Cada arma tem sua cor e configuração própria
  for (const w of ['rifle', 'spray', 'can', 'sniper']) {
    assert.ok(COMBAT_FX.MUZZLE_FLASH.WEAPON[w].life <= 0.08, `${w} clarão curto`);
    assert.ok(VIEWMODEL.COLORS[w], `${w} tem cor própria`);
  }
});

test('rastro fino e faíscas + marca na parede na cor do dono do tiro (com pooling)', () => {
  const scene = new THREE.Scene();
  const fx = createTracers(scene);
  const objects = countAll(scene);
  const b = box(0, 2, -10, 4, 4, 1);

  // Rastro fino e elegante
  assert.ok(SHOT_FX.TRACER.WIDTH.rifle <= 0.012, 'rastro do Rifle fino');
  assert.ok(SHOT_FX.TRACER.WIDTH.sniper <= 0.022, 'rastro da Sniper fino');

  // Cor do dono do tiro (ciano #22f2ff)
  fx.setSelfColor('#22f2ff');
  fx.add({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 0, z: -1 }, { x: 0, y: 1.6, z: -9.5 }, 'rifle', { hit: 'box', normal: { x: 0, y: 0, z: 1 }, box: b });
  fx.update(0.01);

  const ringMesh = fx.group.children.find((m) => m.name === 'anéis das marcas');
  const c = new THREE.Color();
  ringMesh.getColorAt(0, c);
  assert.ok(c.b > c.r * 1.5, 'anel da marca na parede puxa para o ciano do dono do tiro');
  assert.equal(countAll(scene), objects, 'zero objetos novos na cena');
});

test('combatFx: marca de impacto no jogador e explosão curta ao morrer, tudo em pool e sem vazamento', () => {
  const scene = new THREE.Scene();
  const cfx = createCombatFx(scene);
  const baseObjects = countAll(scene);

  // Zero luzes reais no grupo de combatFx
  let lights = 0;
  cfx.group.traverse((o) => { if (o.isLight) lights++; });
  assert.equal(lights, 0, 'sem luzes reais novas');
  assert.ok(cfx.group.children.every((m) => m.isInstancedMesh), 'tudo em InstancedMesh fixo');

  // Marca de impacto no jogador
  cfx.addHitMark({ x: 0, y: 1.2, z: -5 }, { x: 0, y: 0, z: 1 }, '#ff2bd6', false);
  cfx.update(0.01, { x: 0, y: 1.6, z: 0 });
  assert.equal(cfx.hitMarkCount, 1);

  // Explosão ao morrer na cor do jogador
  cfx.addDeathExplosion({ x: 2, y: 0, z: -6 }, '#7dff3a');
  cfx.update(0.01, { x: 0, y: 1.6, z: 0 });
  assert.equal(cfx.deathCount, 2 + COMBAT_FX.DEATH.SHARD_COUNT, 'anel + núcleo + estilhaços');

  // Modo reduzido (?reduzir=1): menos estilhaços
  cfx.setReduced(true);
  assert.equal(cfx.limits.deathShardsPerBurst, COMBAT_FX.DEATH.SHARD_COUNT_LOW);

  // Muitas explosões e acertos: nunca cria objeto novo na cena
  for (let i = 0; i < 40; i++) {
    cfx.addHitMark({ x: i, y: 1, z: -5 }, { x: 0, y: 0, z: 1 }, '#22f2ff', i % 2 === 0);
    cfx.addDeathExplosion({ x: i, y: 0, z: -5 }, '#ff2bd6');
  }
  cfx.update(0.01, { x: 0, y: 1.6, z: 0 });
  assert.equal(countAll(scene), baseObjects, 'zero alocação de objetos na cena');

  // Tudo expira completamente em menos de 0.6 s (sem vazamento)
  for (let k = 0; k < 40; k++) cfx.update(1 / 60, { x: 0, y: 1.6, z: 0 });
  assert.equal(cfx.count, 0, 'todos os efeitos expiram sem sobrar nada');
  assert.ok(cfx.group.children.every((m) => !m.visible), 'grupos vazios desligados');
});

test('combatFx: detecta morte de alvo de treino e jogador remoto automaticamente', () => {
  const scene = new THREE.Scene();
  const cfx = createCombatFx(scene);
  const targets = [{ pos: { x: 0, y: 0, z: -8 }, dead: false }];
  cfx.observeTargets(targets);
  assert.equal(cfx.deathCount, 0);
  targets[0].dead = true;
  cfx.observeTargets(targets);
  assert.ok(cfx.deathCount > 0, 'morte do alvo dispara explosão neon');

  const players = [{ id: 'p2', pos: { x: 4, y: 0, z: -8 }, dead: false }];
  const roster = [{ id: 'p2', name: 'Neo', color: 1 }];
  cfx.observeRemote(players, roster);
  const before = cfx.deathCount;
  players[0].dead = true;
  cfx.observeRemote(players, roster);
  assert.ok(cfx.deathCount > before, 'morte de jogador remoto dispara explosão neon');
});

test('visualFx liga combatFx, marca no alvo e ?reduzir=1 ao jogo sem quebrar contrato', () => {
  const scene = new THREE.Scene();
  const fx = createTracers(scene);
  const vm = createViewmodel();
  const me = { reduceFx: false, look() {}, yaw: 0, pitch: 0, sensitivity: 0.002, speedLines: 0 };
  const win = { __teste: {} };
  const { combatFx } = iniciarEfeitosVisuais({
    renderer: { compile() {} },
    camera: { aspect: 16 / 9, position: { x: 0, y: 1.6, z: 0 } },
    me,
    uvLayer: { setAuraSource() {}, holdReveal() {}, revealingCount: 0 },
    uvAuras: () => [],
    viewmodel: vm,
    search: '?reduzir=1',
    win,
    tracers: fx,
    scene,
    targets: [],
  });
  assert.equal(me.reduceFx, true);
  assert.equal(combatFx.limits.reduced, true);
  fx.add({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 0, z: -1 }, { x: 0, y: 1.6, z: -5 }, 'rifle', { hit: 'target', part: 'head' });
  assert.equal(combatFx.hitMarkCount, 1, 'acerto em alvo cria marca de impacto no jogador');
  assert.equal(fx.decalCount, 0, 'acerto em alvo não entra na contagem de marcas de parede');
});
