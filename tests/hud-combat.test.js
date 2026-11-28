// HUD de combate (F2-04): tiros disponíveis, dano mostrado igual ao dano real, marcador de acerto.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, MOVE, CHARGE, PLAYER } from '../shared/constants.js';
import { createPlayer } from '../shared/physics/player.js';
import { createCharge } from '../shared/combat/charge.js';
import { createWeapon, fireRifle, cancelBurst } from '../shared/combat/weapons.js';
import { HUD } from '../src/config/camera.js';
import {
  shotsAvailable, shotsText, weaponCost, chargeDivisions, dischargeReady,
  damageReadout, nextShotDamage, healthReadout, createHitMarker,
} from '../src/ui/combatHud.js';

test('rajadas disponíveis com Carga 0, 14, 15, 35 e 100 (rajada do Rifle custa 15)', () => {
  const cost = weaponCost('rifle');
  assert.equal(cost, WEAPONS.RIFLE_BURST_COST);
  assert.equal(cost, 15);
  const got = [0, 14, 15, 35, 100].map((c) => shotsAvailable(c, cost));
  assert.deepEqual(got, [0, 0, 1, 2, 6]);
  assert.equal(shotsText(1), '1 rajada');
  assert.equal(shotsText(6), '6 rajadas');
  assert.equal(shotsText(1, 'spray'), '1 tiro', 'as outras armas contam tiros');
  assert.equal(shotsText(3, 'spray'), '3 tiros');
});

test('rajadas disponíveis batem com quantas rajadas a Carga paga de verdade', () => {
  for (const start of [0, 14, 15, 35, 100]) {
    const shooter = { player: createPlayer({ x: 0, y: 0, z: 0 }), charge: createCharge(), weapon: createWeapon() };
    shooter.charge.value = start;
    let fired = 0;
    while (fireRifle(shooter, { origin: { x: 0, y: 1, z: 0 }, dir: { x: 0, y: 0, z: -1 } }).fired) {
      fired++;
      cancelBurst(shooter.weapon); // só conta rajadas pagas
      shooter.weapon.cooldown = 0;
    }
    assert.equal(shotsAvailable(start, WEAPONS.RIFLE_BURST_COST), fired, `Carga ${start}`);
  }
});

test('divisões da barra a cada custo da rajada; marca da Descarga apagada abaixo de 40', () => {
  const div = chargeDivisions(WEAPONS.RIFLE_BURST_COST, CHARGE.CHARGE_MAX);
  assert.equal(div.length, 6, 'divisões em 15, 30, 45, 60, 75 e 90');
  assert.ok(Math.abs(div[0] - 0.15) < 1e-9 && Math.abs(div[5] - 0.9) < 1e-9);
  assert.equal(WEAPONS.DISCHARGE_MIN_CHARGE, 40);
  assert.equal(dischargeReady(39.9), false);
  assert.equal(dischargeReady(40), true);
});

test('o dano mostrado é igual ao dano real do tiro na mesma velocidade', () => {
  for (const speed of [0, MOVE.WALK_SPEED, 15, 20, 26, WEAPONS.DAMAGE_SPEED_FULL, 40]) {
    const player = createPlayer({ x: 0, y: 0, z: 0 });
    player.vel.x = speed;
    const shooter = { player, charge: createCharge(), weapon: createWeapon() };
    const shot = fireRifle(shooter, { origin: { x: 0, y: 1, z: 0 }, dir: { x: 0, y: 0, z: -1 } });
    assert.ok(shot.fired);
    assert.equal(nextShotDamage(speed), shot.damage, `velocidade ${speed}`);
    assert.equal(damageReadout(speed).text, String(Math.round(shot.damage)));
  }
  // Correr dá mais dano que ficar parado.
  assert.ok(nextShotDamage(30) > nextShotDamage(0));
});

test('cor do dano segue as faixas do velocímetro', () => {
  assert.equal(damageReadout(HUD.SPEED_TIER_1 - 1).tier, 0);
  assert.equal(damageReadout(HUD.SPEED_TIER_1 + 1).tier, 1);
  assert.equal(damageReadout(HUD.SPEED_TIER_2 + 1).tier, 2);
});

test('vida: número e barra entre 0 e o máximo; sem vida no jogador, mostra cheia', () => {
  assert.deepEqual(healthReadout(undefined), { value: PLAYER.MAX_HEALTH, text: String(PLAYER.MAX_HEALTH), fraction: 1 });
  assert.equal(healthReadout(-5).fraction, 0);
  assert.equal(healthReadout(50).fraction, 0.5);
});

test('marcador de acerto aparece no acerto e some no tempo certo', () => {
  const m = createHitMarker(HUD.HIT_MARKER_TIME);
  m.onEvent({ type: 'shot', hit: 'box' });
  assert.equal(m.visible, false, 'tiro na parede não marca');
  m.onEvent({ type: 'dryFire' });
  assert.equal(m.visible, false);
  m.onEvent({ type: 'shot', hit: 'target', part: 'body', killed: false });
  assert.equal(m.kind, 'body');
  m.step(HUD.HIT_MARKER_TIME - 0.01);
  assert.equal(m.visible, true, 'ainda na tela antes do tempo');
  m.step(0.02);
  assert.equal(m.visible, false, 'sumiu depois do tempo');
  assert.equal(m.kind, null);
  m.onEvent({ type: 'shot', hit: 'target', part: 'head', killed: false });
  assert.equal(m.kind, 'head');
  m.onEvent({ type: 'shot', hit: 'target', part: 'head', killed: true });
  assert.equal(m.kind, 'kill', 'acerto que mata ganha da cabeça');
  assert.ok(Math.abs(m.timeLeft - HUD.HIT_MARKER_TIME) < 1e-9, 'novo acerto reinicia o tempo');
});

test('o evento shot diz quando o tiro matou o alvo', () => {
  const target = { health: WEAPONS.RIFLE_DAMAGE - 2, isTarget: true, dead: false, deaths: 0, pos: { x: 0, y: 0, z: -5 }, vel: { x: 0, y: 0, z: 0 } };
  const player = createPlayer({ x: 0, y: 0, z: 0 });
  const shooter = { player, charge: createCharge(), weapon: createWeapon() };
  const aim = { origin: { x: 0, y: 1, z: 0 }, dir: { x: 0, y: 0, z: -1 } };
  const shot = fireRifle(shooter, aim, { targets: [target] });
  assert.equal(shot.hit, 'target', 'acertou o alvo');
  assert.equal(shot.killed, true);
  assert.equal(player.events.find((e) => e.type === 'shot').killed, true);
});
