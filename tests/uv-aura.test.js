// Aura de luz negra (F4-01): regra em shared/uv/aura.js e desenho em src/world/aura.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { UV, PLAYER } from '../shared/constants.js';
import { auraRadius, playerAura } from '../shared/uv/aura.js';
import { createAuraLayer } from '../src/world/aura.js';
import { createPlayer } from '../shared/physics/player.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);
const at = (vx, vz = 0, vy = 0, extra = {}) => ({ pos: { x: 1, y: 2, z: 3 }, vel: { x: vx, y: vy, z: vz }, ...extra });

test('aura: números do grupo UV fazem sentido', () => {
  assert.ok(Object.isFrozen(UV));
  for (const k of ['UV_AURA_MIN_SPEED', 'UV_AURA_RADIUS_MIN', 'UV_AURA_FULL_SPEED', 'UV_AURA_RADIUS_MAX']) {
    assert.ok(Number.isFinite(UV[k]) && UV[k] > 0, `${k} positivo`);
  }
  assert.ok(UV.UV_AURA_FULL_SPEED > UV.UV_AURA_MIN_SPEED, 'raio cheio acima do limite');
  assert.ok(UV.UV_AURA_RADIUS_MAX > UV.UV_AURA_RADIUS_MIN, 'teto maior que o raio do limite');
});

test('aura: parado, andando e logo abaixo do limite não há aura', () => {
  assert.equal(auraRadius(0), 0);
  assert.equal(auraRadius(8), 0); // velocidade de andar
  assert.equal(auraRadius(UV.UV_AURA_MIN_SPEED - 0.01), 0);
  assert.equal(auraRadius(NaN), 0);
  assert.equal(auraRadius(-20), 0);
});

test('aura: no limite aparece com o raio mínimo', () => {
  near(auraRadius(UV.UV_AURA_MIN_SPEED), UV.UV_AURA_RADIUS_MIN);
});

test('aura: o raio cresce com a velocidade acima do limite', () => {
  const mid = (UV.UV_AURA_MIN_SPEED + UV.UV_AURA_FULL_SPEED) / 2;
  near(auraRadius(mid), (UV.UV_AURA_RADIUS_MIN + UV.UV_AURA_RADIUS_MAX) / 2);
  let last = 0;
  for (let v = UV.UV_AURA_MIN_SPEED; v <= UV.UV_AURA_FULL_SPEED; v += 1) {
    const r = auraRadius(v);
    assert.ok(r > last, `a ${v} m/s o raio (${r}) passa o de 1 m/s antes (${last})`);
    last = r;
  }
});

test('aura: teto na velocidade cheia e acima', () => {
  near(auraRadius(UV.UV_AURA_FULL_SPEED), UV.UV_AURA_RADIUS_MAX);
  near(auraRadius(UV.UV_AURA_FULL_SPEED + 15), UV.UV_AURA_RADIUS_MAX);
  near(auraRadius(1e6), UV.UV_AURA_RADIUS_MAX);
});

test('aura: os números vêm da configuração passada (painel ou servidor), não fixos no código', () => {
  const cfg = { UV_AURA_MIN_SPEED: 10, UV_AURA_RADIUS_MIN: 1, UV_AURA_FULL_SPEED: 20, UV_AURA_RADIUS_MAX: 3 };
  assert.equal(auraRadius(9.9, cfg), 0);
  near(auraRadius(10, cfg), 1);
  near(auraRadius(15, cfg), 2);
  near(auraRadius(40, cfg), 3);
});

test('aura: só a velocidade horizontal conta (cair rápido não dá aura)', () => {
  assert.equal(playerAura(at(0, 0, -45)).radius, 0);
  assert.equal(playerAura(at(0, 0, 40)).radius, 0);
  const v = UV.UV_AURA_FULL_SPEED;
  // Na diagonal: a velocidade é a soma de x e z.
  near(playerAura(at(v / Math.SQRT2, v / Math.SQRT2)).radius, UV.UV_AURA_RADIUS_MAX, 1e-6);
  near(playerAura(at(0, -UV.UV_AURA_MIN_SPEED)).radius, UV.UV_AURA_RADIUS_MIN);
});

test('aura: centro no meio do corpo, em pé e agachado', () => {
  const fast = UV.UV_AURA_FULL_SPEED;
  const standing = playerAura(at(fast));
  assert.deepEqual({ x: standing.center.x, z: standing.center.z }, { x: 1, z: 3 });
  near(standing.center.y, 2 + PLAYER.HEIGHT / 2);
  near(playerAura(at(fast, 0, 0, { low: true })).center.y, 2 + PLAYER.CROUCH_HEIGHT / 2);
  near(playerAura(at(fast, 0, 0, { height: 1.1 })).center.y, 2 + 0.55);
});

test('aura: jogador da física e jogador morto', () => {
  const p = createPlayer({ x: 0, y: 0, z: 0 });
  assert.equal(playerAura(p).radius, 0, 'parado ao nascer');
  p.vel.x = UV.UV_AURA_FULL_SPEED;
  near(playerAura(p).radius, UV.UV_AURA_RADIUS_MAX);
  near(playerAura(p).center.y, p.height / 2);
  assert.equal(playerAura({ ...p, dead: true }).radius, 0, 'morto não tem aura');
});

test('desenho: a aura do jogador aparece só acima do limite, do tamanho do raio, com a luz roxa', () => {
  const scene = new THREE.Scene();
  const layer = createAuraLayer(scene);
  layer.updateSelf(at(0));
  assert.equal(layer.selfRadius, 0);
  assert.equal(layer.visibleCount, 0);
  assert.equal(layer.light.intensity, 0, 'luz apagada sem aura');
  const aura = layer.updateSelf(at(UV.UV_AURA_FULL_SPEED));
  near(aura.radius, UV.UV_AURA_RADIUS_MAX);
  near(layer.selfRadius, UV.UV_AURA_RADIUS_MAX, 1e-3);
  assert.equal(layer.visibleCount, 1);
  assert.ok(layer.light.intensity > 0, 'luz acesa com aura');
  assert.ok(layer.light.distance >= UV.UV_AURA_RADIUS_MAX, 'a luz alcança o raio');
  layer.updateSelf(at(UV.UV_AURA_MIN_SPEED - 1));
  assert.equal(layer.visibleCount, 0, 'some ao ficar abaixo do limite');
});

test('desenho: aura dos outros jogadores pela velocidade que chega da rede, sem criar nada novo', () => {
  const scene = new THREE.Scene();
  const layer = createAuraLayer(scene);
  let objects = 0;
  scene.traverse(() => objects++);
  layer.syncOthers([at(UV.UV_AURA_MIN_SPEED), at(2), at(UV.UV_AURA_FULL_SPEED, 0, 0, { dead: true }), at(UV.UV_AURA_FULL_SPEED + 5)]);
  assert.equal(layer.visibleCount, 2, 'só os dois rápidos e vivos');
  const radii = layer.otherRadii.sort((a, b) => a - b);
  near(radii[0], UV.UV_AURA_RADIUS_MIN, 1e-3);
  near(radii[1], UV.UV_AURA_RADIUS_MAX, 1e-3);
  layer.syncOthers([]);
  assert.equal(layer.visibleCount, 0, 'quem saiu fica sem aura');
  let after = 0;
  scene.traverse(() => after++);
  assert.equal(after, objects, 'nenhum objeto novo na cena');
});

test('desenho: o anel tem a borda de fora no raio da aura', () => {
  const scene = new THREE.Scene();
  const layer = createAuraLayer(scene);
  layer.updateSelf(at(UV.UV_AURA_FULL_SPEED));
  const ring = layer.group.children[0].children[1];
  ring.geometry.computeBoundingSphere();
  near(ring.geometry.boundingSphere.radius, UV.UV_AURA_RADIUS_MAX, 1e-3);
});
