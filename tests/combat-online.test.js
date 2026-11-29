// F3-05: ajustes do combate para a sala online. Com world.dealDamage = false o cliente calcula o
// tiro mas não tira vida (quem decide é o servidor); o empurrão continua igual. O evento 'shot'
// traz o id do alvo, a distância e a mira (para montar o pedido). weaponInterval e minRechargeTime
// são as contas que o servidor usa na cadência e na Descarga.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, PHYSICS, PLAYER, CHARGE, MOVE } from '../shared/constants.js';
import { box } from '../shared/maps/format.js';
import { createPlayer } from '../shared/physics/player.js';
import { createCharge } from '../shared/combat/charge.js';
import { minRechargeTime } from '../shared/combat/charge.js';
import { createWeapon, fireRifle, fireSpray, fireSniper, fireDischarge, fireCan, stepCans, weaponInterval } from '../shared/combat/weapons.js';

const DT = PHYSICS.FIXED_DT;
const FWD = { x: 0, y: 0, z: -1 };
const floor = box(0, -0.5, 0, 400, 1, 400);
const target = (z, id = 'p2') => ({ id, pos: { x: 0, y: 0, z }, height: PLAYER.HEIGHT, radius: PLAYER.RADIUS, health: 100 });

function shooter(weaponId, charge = 100) {
  const player = createPlayer({ x: 0, y: 0, z: 0 });
  player.health = PLAYER.MAX_HEALTH;
  const c = createCharge();
  c.value = charge;
  return { player, charge: c, weapon: createWeapon(weaponId), projectiles: [] };
}
const aim = (dir = FWD) => ({ origin: { x: 0, y: PLAYER.EYE_HEIGHT, z: 0 }, dir });

test('dealDamage = false: Rifle, Spray, Sniper e Descarga calculam o dano mas não tiram vida', () => {
  for (const [fire, id, z] of [[fireRifle, 'rifle', -10], [fireSpray, 'spray', -3], [fireSniper, 'sniper', -10]]) {
    const s = shooter(id);
    const t = target(z);
    const r = fire(s, aim(), { map: { boxes: [floor] }, targets: [t], dealDamage: false });
    assert.ok(r.fired && r.damage > 0, `${id}: calculou dano`);
    assert.equal(t.health, 100, `${id}: não tirou vida`);
    // Sem a opção (jogo sozinho), tira vida como sempre.
    const s2 = shooter(id);
    const t2 = target(z);
    fire(s2, aim(), { map: { boxes: [floor] }, targets: [t2] });
    assert.ok(t2.health < 100, `${id}: no jogo sozinho tira vida`);
  }
  const s = shooter('rifle');
  const t = target(-2);
  const d = fireDischarge(s, aim(), { map: { boxes: [floor] }, targets: [t], dealDamage: false });
  assert.ok(d.fired && d.damage > 0);
  assert.equal(t.health, 100, 'Descarga: não tirou vida');
});

test('dealDamage = false: a própria Lata não tira vida de quem atirou, mas o empurrão continua igual', () => {
  const run = (dealDamage) => {
    const s = shooter('can');
    const down = { x: 0, y: -1, z: 0 };
    fireCan(s, aim(down));
    const world = { map: { boxes: [floor] }, targets: [], dealDamage };
    for (let i = 0; i < 2 / DT; i++) if (stepCans(s, world, DT).length) break;
    return s.player;
  };
  const online = run(false);
  const solo = run(undefined);
  assert.equal(online.health, PLAYER.MAX_HEALTH, 'online: vida intacta');
  assert.ok(solo.health < PLAYER.MAX_HEALTH, 'sozinho: a Lata tira metade do dano de quem atirou');
  assert.ok(online.vel.y > 1, 'online: a explosão aos pés empurra para cima');
  assert.ok(Math.abs(online.vel.y - solo.vel.y) < 1e-9, 'o empurrão é o mesmo nos dois modos');
});

test('o evento shot traz o id do alvo, a distância e (no Spray) a mira', () => {
  const s = shooter('rifle');
  fireRifle(s, aim(), { map: { boxes: [floor] }, targets: [target(-10, 'p7')] });
  const e = s.player.events.find((x) => x.type === 'shot');
  assert.equal(e.targetId, 'p7');
  assert.ok(Math.abs(e.dist - (10 - PLAYER.RADIUS)) < 1e-6, `distância ${e.dist}`);
  const miss = shooter('rifle');
  fireRifle(miss, aim({ x: 1, y: 0, z: 0 }), { map: { boxes: [floor] }, targets: [target(-10)] });
  assert.equal(miss.player.events.find((x) => x.type === 'shot').targetId, null, 'errou: sem alvo');
  const sp = shooter('spray');
  fireSpray(sp, aim(), { map: { boxes: [floor] }, targets: [target(-3)] });
  const pellets = sp.player.events.filter((x) => x.type === 'shot');
  assert.equal(pellets.length, Math.round(WEAPONS.SPRAY_PELLETS));
  for (const p of pellets) assert.deepEqual(p.aim, FWD);
});

test('weaponInterval lê a espera de cada arma em WEAPONS', () => {
  assert.equal(weaponInterval('rifle'), WEAPONS.RIFLE_BURST_INTERVAL);
  assert.equal(weaponInterval('spray'), WEAPONS.SPRAY_FIRE_INTERVAL);
  assert.equal(weaponInterval('can'), WEAPONS.CAN_FIRE_INTERVAL);
  assert.equal(weaponInterval('sniper'), WEAPONS.SNIPER_FIRE_INTERVAL);
  assert.equal(weaponInterval('rifle', { ...WEAPONS, RIFLE_BURST_INTERVAL: 2 }), 2, 'segue o cfg passado');
  assert.throws(() => weaponInterval('bazuca'));
});

test('minRechargeTime: tempo mínimo para juntar Carga no ganho máximo, descontando os bônus de um voo', () => {
  const rate = CHARGE.CHARGE_IDLE_RATE + (MOVE.MAX_SPEED - MOVE.WALK_SPEED) * CHARGE.CHARGE_PER_SPEED + CHARGE.CHARGE_WALLRUN_RATE;
  const bonus = CHARGE.CHARGE_WALLJUMP_BONUS * CHARGE.CHARGE_WALLJUMP_BONUS_MAX + CHARGE.CHARGE_LONG_SLIDE_BONUS;
  assert.ok(Math.abs(minRechargeTime(100) - (100 - bonus) / rate) < 1e-9);
  assert.equal(minRechargeTime(bonus), 0, 'só com bônus dá na hora');
  assert.ok(minRechargeTime(100) > minRechargeTime(60), 'mais Carga, mais tempo');
  assert.ok(minRechargeTime(100) > 1, `100 de Carga leva mais de 1 s (${minRechargeTime(100).toFixed(2)} s)`);
});
