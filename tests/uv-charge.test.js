// F4-06: bônus de Carga ao acender Tinta UV (shared/combat/charge.js, addUvChargeBonus), quem
// acendeu (shared/uv/paint.js, litBy) e o aviso "+N Carga" (src/ui/combatHud.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHARGE, MOVE, PHYSICS, PLAYER, UV } from '../shared/constants.js';
import { createCharge, updateCharge, addUvChargeBonus, refillCharge } from '../shared/combat/charge.js';
import { box, BOX_TYPES as T } from '../shared/maps/format.js';
import { playerAura } from '../shared/uv/aura.js';
import { createUvPaint, stepUvPaint } from '../shared/uv/paint.js';
import { createChargeNote } from '../src/ui/combatHud.js';

const DT = PHYSICS.FIXED_DT;
const BONUS = UV.CHARGE_UV_BONUS;
/** Carga pela metade, para o bônus caber. */
const half = () => {
  const c = createCharge();
  c.value = CHARGE.CHARGE_MAX / 2;
  return c;
};
/** Um passo da Carga parado, no ar ou no chão (o ganho contínuo é o mínimo, parado). */
const tick = (c, onGround, dt = DT) => updateCharge(c, { vel: { x: 0, y: 0, z: 0 }, onGround, wallrun: false, events: [] }, dt);

test('números provisórios da ficha: 5 por bloco, no máximo 3 por voo, 10 s para o mesmo bloco', () => {
  assert.equal(UV.CHARGE_UV_BONUS, 5);
  assert.equal(UV.CHARGE_UV_BONUS_MAX, 3);
  assert.equal(UV.CHARGE_UV_BLOCK_INTERVAL, 10);
});

test('acender um bloco dá o bônus de Carga', () => {
  const c = half();
  assert.equal(addUvChargeBonus(c, 0), BONUS);
  assert.equal(c.value, CHARGE.CHARGE_MAX / 2 + BONUS);
});

test('limite por voo: no máximo CHARGE_UV_BONUS_MAX; tocar o chão zera', () => {
  const c = half();
  tick(c, false);
  let got = 0;
  for (let b = 0; b < UV.CHARGE_UV_BONUS_MAX + 2; b++) got += addUvChargeBonus(c, b);
  assert.equal(got, BONUS * UV.CHARGE_UV_BONUS_MAX, 'só os primeiros contam');
  assert.equal(addUvChargeBonus(c, 99), 0);
  tick(c, false);
  assert.equal(addUvChargeBonus(c, 98), 0, 'ainda no mesmo voo');
  tick(c, true); // pousou: voo novo
  assert.equal(addUvChargeBonus(c, 97), BONUS);
});

test('o mesmo bloco só dá de novo ao mesmo jogador depois de CHARGE_UV_BLOCK_INTERVAL', () => {
  const c = half();
  c.value = 0;
  assert.equal(addUvChargeBonus(c, 4), BONUS);
  tick(c, true, UV.CHARGE_UV_BLOCK_INTERVAL - 0.5);
  assert.equal(addUvChargeBonus(c, 4), 0, 'cedo demais');
  assert.equal(addUvChargeBonus(c, 5), BONUS, 'outro bloco pode');
  tick(c, true, 0.5);
  assert.equal(addUvChargeBonus(c, 4), BONUS, 'passou o intervalo');
});

test('a Carga não passa do máximo', () => {
  const c = createCharge();
  assert.equal(c.value, CHARGE.CHARGE_MAX);
  assert.equal(addUvChargeBonus(c, 0), 0);
  assert.equal(c.value, CHARGE.CHARGE_MAX);
  c.value = CHARGE.CHARGE_MAX - 2;
  assert.equal(addUvChargeBonus(c, 1), 2, 'só o que cabe');
  assert.equal(c.value, CHARGE.CHARGE_MAX);
});

test('renascer zera a conta do voo', () => {
  const c = half();
  for (let b = 0; b < UV.CHARGE_UV_BONUS_MAX; b++) addUvChargeBonus(c, b);
  refillCharge(c);
  c.value = 0;
  assert.equal(addUvChargeBonus(c, 50), BONUS);
});

// Quem acendeu: stepUvPaint diz quais auras acenderam cada bloco (o jogo e o servidor dão o bônus só a elas).
const floor = box(0, -0.5, 0, 60, 1, 60);
const mapOf = (...boxes) => ({ id: 't', name: 'teste', boxes: [floor, ...boxes], spawns: [{ x: 0, y: 0, z: 20, yaw: 0 }] });
const auraAt = (x, z, speed) => playerAura({ pos: { x, y: 0, z }, vel: { x: speed, y: 0, z: 0 }, height: PLAYER.HEIGHT });

test('bloco apagado que acende: diz quem acendeu; bloco já aceso que só recomeça o tempo: ninguém', () => {
  const s = createUvPaint(mapOf(box(5, 2, 0, 0.5, 4, 10, T.UV)));
  const fast = auraAt(4, 0, 25);
  const still = auraAt(-20, 0, 0);
  let r = stepUvPaint(s, [still, fast], DT);
  assert.deepEqual(r.lit, [0]);
  assert.deepEqual(r.litBy, [[1]], 'a aura da posição 1 (a rápida) acendeu');
  r = stepUvPaint(s, [still, fast], DT);
  assert.deepEqual(r.lit, [], 'já aceso: o tempo só recomeça, sem bônus');
  assert.deepEqual(r.litBy, []);
});

test('dois acendendo o mesmo bloco juntos: os dois ganham', () => {
  const s = createUvPaint(mapOf(box(5, 2, 0, 0.5, 4, 10, T.UV)));
  const r = stepUvPaint(s, [auraAt(4, 0, 25), auraAt(6, 2, 25)], DT);
  assert.deepEqual(r.litBy, [[0, 1]]);
  const a = half();
  const b = half();
  for (const k of r.litBy[0]) addUvChargeBonus([a, b][k], r.lit[0]);
  assert.equal(a.value, CHARGE.CHARGE_MAX / 2 + BONUS);
  assert.equal(b.value, CHARGE.CHARGE_MAX / 2 + BONUS);
});

test('correndo pela Tinta UV sem parar (no ar), a Carga extra para no limite do voo', () => {
  // Cinco blocos em fila; o jogador passa por todos no mesmo voo.
  const blocks = [0, 1, 2, 3, 4].map((i) => box(10 + i * 6, 2, 0, 1, 1, 1, T.UV));
  const s = createUvPaint(mapOf(...blocks));
  const c = half();
  c.value = 0;
  let bonus = 0;
  for (let x = 0; x < 45; x += 0.3) {
    const r = stepUvPaint(s, [auraAt(x, 0, 25)], DT);
    r.lit.forEach((b, k) => {
      if (r.litBy[k].includes(0)) bonus += addUvChargeBonus(c, b);
    });
    tick(c, false);
  }
  assert.equal(bonus, BONUS * UV.CHARGE_UV_BONUS_MAX);
});

test('aviso "+N Carga": aparece, soma bônus seguidos e some', () => {
  const n = createChargeNote(1);
  assert.equal(n.text, '');
  n.add(0);
  assert.equal(n.text, '', 'Carga cheia (nada entrou): sem aviso');
  n.add(5);
  assert.equal(n.text, '+5 Carga');
  assert.equal(n.opacity, 1);
  n.step(0.3);
  n.add(5);
  assert.equal(n.text, '+10 Carga', 'bônus seguidos somam');
  n.step(0.75);
  assert.ok(n.opacity > 0 && n.opacity < 1, 'sumindo');
  n.step(0.3);
  assert.equal(n.text, '');
  n.add(5);
  assert.equal(n.text, '+5 Carga', 'depois de sumir recomeça do zero');
});

test('o ganho contínuo da Carga não mudou (o bônus é à parte)', () => {
  const c = half();
  const before = c.value;
  updateCharge(c, { vel: { x: MOVE.WALK_SPEED + 10, y: 0, z: 0 }, onGround: true, wallrun: false, events: [] }, 1);
  assert.ok(Math.abs(c.value - before - (CHARGE.CHARGE_IDLE_RATE + 10 * CHARGE.CHARGE_PER_SPEED)) < 1e-9);
});
