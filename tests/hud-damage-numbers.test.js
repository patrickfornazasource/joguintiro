// HUD: número de dano flutuante perto do alvo e multiplicador do dano pela velocidade perto da mira.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, MOVE, CHARGE } from '../shared/constants.js';
import { createPlayer } from '../shared/physics/player.js';
import { createCharge } from '../shared/combat/charge.js';
import {
  createWeapon, fireRifle, fireSpray, fireSniper, fireDischarge, fireCan, stepCans, speedDamageMultiplier,
} from '../shared/combat/weapons.js';
import { DAMAGE_NUMBERS } from '../src/config/camera.js';
import {
  floatingNumberState, damageHitsFromEvents, createDamageNumbers, damageNumberText, mergeHits,
} from '../src/ui/damageNumbers.js';
import { speedMultReadout, nextShotDamage } from '../src/ui/combatHud.js';

const AIM = { origin: { x: 0, y: 1.6, z: 0 }, dir: { x: 0, y: 0, z: -1 } };

/** Alvo parado a `dist` m à frente (mesmo formato dos alvos de treino). */
function target(dist = 5, health = 1000) {
  const t = createPlayer({ x: 0, y: 0, z: -dist });
  Object.assign(t, { isTarget: true, health, dead: false });
  return t;
}

function shooter(speed = 0, weaponId = 'rifle') {
  const player = createPlayer({ x: 0, y: 0, z: 0 });
  player.vel.x = speed;
  const charge = createCharge();
  charge.value = CHARGE.CHARGE_MAX;
  return { player, charge, weapon: createWeapon(weaponId) };
}

test('o número sobe e some em DAMAGE_NUMBERS.TIME (cerca de 1 s)', () => {
  assert.ok(DAMAGE_NUMBERS.TIME >= 0.8 && DAMAGE_NUMBERS.TIME <= 1.2);
  const start = floatingNumberState(0);
  assert.equal(start.rise, 0);
  assert.equal(start.opacity, 1);
  assert.equal(start.alive, true);
  const mid = floatingNumberState(DAMAGE_NUMBERS.TIME * 0.75);
  assert.ok(mid.rise > 0 && mid.rise < DAMAGE_NUMBERS.RISE_PX, 'no meio já subiu, mas não tudo');
  assert.ok(mid.opacity > 0 && mid.opacity < 1, 'no fim do tempo está sumindo');
  const late = floatingNumberState(DAMAGE_NUMBERS.TIME * 0.95);
  assert.ok(late.rise > mid.rise, 'continua subindo');
  assert.ok(late.opacity < mid.opacity, 'continua sumindo');
  assert.equal(floatingNumberState(DAMAGE_NUMBERS.TIME).alive, false, 'acabou o tempo, some');
  assert.equal(floatingNumberState(DAMAGE_NUMBERS.TIME + 5).opacity, 0);
});

test('Rifle: um número por tiro que acerta, com o dano real; cabeça marcada', () => {
  const t = target();
  const s = shooter(20);
  fireRifle(s, AIM, { targets: [t] });
  const shot = s.player.events.find((e) => e.type === 'shot');
  const hits = damageHitsFromEvents(s.player.events);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].damage, shot.damage);
  assert.deepEqual(hits[0].point, shot.point);
  assert.equal(hits[0].head, shot.part === 'head');
  const head = damageHitsFromEvents([{ ...shot, part: 'head' }]);
  assert.equal(head[0].head, true, 'acerto na cabeça vira número de cabeça (maior e amarelo)');
  assert.equal(damageHitsFromEvents([{ ...shot, hit: 'box' }]).length, 0, 'tiro na parede não mostra número');
  assert.equal(damageHitsFromEvents([{ type: 'dryFire' }]).length, 0);
});

test('Spray: os bagos no mesmo alvo viram um número só, com a soma do dano', () => {
  const t = target(3);
  const s = shooter(0, 'spray');
  const r = fireSpray(s, AIM, { targets: [t] });
  assert.ok(r.hits > 1, 'vários bagos acertaram');
  const hits = damageHitsFromEvents(s.player.events);
  assert.equal(hits.length, 1);
  assert.ok(Math.abs(hits[0].damage - r.damage) < 1e-9);
  const far = mergeHits([{ point: { x: 0, y: 0, z: 0 }, damage: 1 }, { point: { x: 10, y: 0, z: 0 }, damage: 2 }], DAMAGE_NUMBERS.MERGE_RADIUS);
  assert.equal(far.length, 2, 'alvos longe um do outro ficam com números separados');
});

test('Sniper: o tiro que acerta mostra o número', () => {
  const t = target(10);
  const s = shooter(0, 'sniper');
  const r = fireSniper(s, AIM, { targets: [t] });
  assert.ok(r.fired && r.hit === 'target');
  const hits = damageHitsFromEvents(s.player.events);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].damage, r.damage);
});

test('Descarga: um número por alvo pego, com o dano de cada um', () => {
  const t = target(2);
  const s = shooter();
  const r = fireDischarge(s, AIM, { targets: [t] });
  assert.equal(r.hits.length, 1);
  const hits = damageHitsFromEvents(s.player.events);
  assert.equal(hits.length, 1);
  assert.ok(Math.abs(hits[0].damage - r.hits[0].damage) < 1e-9);
  assert.ok(Math.abs(hits[0].point.z - t.pos.z) < 1e-9, 'no alvo');
});

test('Lata: a explosão mostra o número em cada alvo pego, não em quem atirou', () => {
  const t = target(3);
  const s = shooter(0, 'can');
  s.projectiles = [];
  // Lata lançada para baixo, entre quem atira e o alvo: explode no chão perto dos dois.
  fireCan(s, { origin: { x: 0, y: 1.2, z: -1.5 }, dir: { x: 0, y: -1, z: 0 } }, {});
  const map = { boxes: [{ min: { x: -50, y: -1, z: -50 }, max: { x: 50, y: 0, z: 50 }, type: 'solid' }] };
  for (let i = 0; i < 120 && s.projectiles.length; i++) stepCans(s, { map, targets: [t] }, 1 / 60);
  const boom = s.player.events.find((e) => e.type === 'explosion');
  assert.ok(boom && boom.hits === 1, 'a explosão pegou o alvo');
  const hits = damageHitsFromEvents(s.player.events);
  assert.equal(hits.length, 1, 'só o alvo, sem número em quem atirou');
  assert.ok(hits[0].damage > 0);
  assert.ok(Math.abs(hits[0].point.z - t.pos.z) < 1e-9);
});

test('a fila nunca passa de MAX números e solta os que sumiram', () => {
  const n = createDamageNumbers();
  for (let i = 0; i < DAMAGE_NUMBERS.MAX * 3; i++) n.spawn({ point: { x: i, y: 0, z: 0 }, damage: 10 + i });
  assert.equal(n.items.length, DAMAGE_NUMBERS.MAX, 'nada se acumula além do máximo');
  assert.equal(n.items.at(-1).text, String(10 + DAMAGE_NUMBERS.MAX * 3 - 1), 'o mais novo fica');
  n.step(DAMAGE_NUMBERS.TIME / 2);
  assert.equal(n.items.length, DAMAGE_NUMBERS.MAX);
  n.step(DAMAGE_NUMBERS.TIME);
  assert.equal(n.items.length, 0, 'depois do tempo, a fila esvazia');
  assert.equal(damageNumberText(0.2), '1', 'acerto nunca mostra 0');
  assert.equal(damageNumberText(35.6), '36');
});

test('multiplicador perto da mira: x1,0 parado, máximo na velocidade cheia, igual à regra do dano', () => {
  const r0 = speedMultReadout(0, 'rifle');
  assert.equal(r0.text, 'x1,0');
  assert.equal(r0.level, 0);
  const full = speedMultReadout(WEAPONS.DAMAGE_SPEED_FULL, 'rifle');
  assert.equal(full.mult, WEAPONS.RIFLE_SPEED_MULT_MAX);
  assert.equal(full.level, 1);
  assert.equal(speedMultReadout(WEAPONS.DAMAGE_SPEED_FULL, 'spray').mult, WEAPONS.SPRAY_SPEED_MULT_MAX);
  for (const speed of [0, MOVE.WALK_SPEED, 12, 18, 25, WEAPONS.DAMAGE_SPEED_FULL, 40]) {
    for (const id of ['rifle', 'spray']) {
      const m = speedMultReadout(speed, id);
      // O multiplicador mostrado é exatamente a razão entre o dano real correndo e parado.
      assert.ok(Math.abs(m.mult - nextShotDamage(speed, id) / nextShotDamage(0, id)) < 1e-9, `${id} a ${speed} m/s`);
      assert.equal(m.text, `x${m.mult.toFixed(1).replace('.', ',')}`);
    }
    // E bate com o dano de um tiro de verdade.
    const s = shooter(speed);
    const shot = fireRifle(s, AIM, {});
    assert.ok(Math.abs(speedMultReadout(speed, 'rifle').mult * WEAPONS.RIFLE_DAMAGE - shot.damage) < 1e-9);
  }
  const mid = speedMultReadout(18, 'rifle');
  assert.ok(Math.abs(mid.mult - speedDamageMultiplier(18, WEAPONS.RIFLE_SPEED_MULT_MAX)) < 1e-12);
  assert.ok(mid.mult > 1 && mid.mult < WEAPONS.RIFLE_SPEED_MULT_MAX);
});

test('Lata e Sniper não mostram multiplicador (o dano delas não escala com a velocidade)', () => {
  for (const speed of [0, 15, 40]) {
    const can = speedMultReadout(speed, 'can');
    assert.equal(can.scales, false);
    assert.equal(can.text, '');
    assert.ok(!speedMultReadout(speed, 'sniper').text.startsWith('x'));
  }
  const slow = speedMultReadout(WEAPONS.SNIPER_HITKILL_SPEED - 1, 'sniper');
  assert.equal(slow.text, `mata a ${Math.round(WEAPONS.SNIPER_HITKILL_SPEED)} m/s`, 'abaixo do hitkill, diz a velocidade que mata');
  assert.ok(slow.level > 0 && slow.level < 1);
  const fast = speedMultReadout(WEAPONS.SNIPER_HITKILL_SPEED, 'sniper');
  assert.equal(fast.text, '', 'na velocidade do hitkill, o dano já mostra MATA');
  assert.equal(fast.level, 1);
});
