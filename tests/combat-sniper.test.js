// F2-13: Sniper de Carga (GDD Pilar 1: velocidade é munição). O tiro sai na hora ao clicar (sem
// tempo de carga, decisão do dono depois do teste da F2), hitkill só em alta velocidade, dano baixo
// abaixo dela, custo e tempo entre tiros.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, PHYSICS, PLAYER, TARGETS } from '../shared/constants.js';
import { createTarget } from '../shared/combat/targets.js';
import { box } from '../shared/maps/format.js';
import { createPlayer } from '../shared/physics/player.js';
import { createCharge } from '../shared/combat/charge.js';
import { createWeapon, stepWeapon, fireWeapon, fireSniper, sniperDamage, weaponCost } from '../shared/combat/weapons.js';
import { WEAPON_TUNING_GROUPS } from '../shared/tuning.js';
import { damageReadout } from '../src/ui/combatHud.js';
import { createLocalPlayer } from '../src/player/localPlayer.js';
import { getMap } from '../shared/maps/index.js';

const DT = PHYSICS.FIXED_DT;
const FWD = { x: 0, y: 0, z: -1 };
const LIMIT = WEAPONS.SNIPER_HITKILL_SPEED;
const BODY_Y = PLAYER.HEIGHT * 0.5; // altura do peito (raio no corpo)
const HEAD_Y = PLAYER.HEIGHT - TARGETS.TARGET_HEAD_HEIGHT / 2; // altura do meio da cabeça

/** Alvo de treino parado em (0, z), vida cheia. */
const dummy = (z = -30) => createTarget({ area: { minX: 0, maxX: 0, minZ: z, maxZ: z, y: 0 }, seed: 1 });

/** Quem atira, na Sniper, indo para -z a `speed` m/s (ou com a velocidade `vel`). */
function shooter({ speed = 0, vel, charge = 100 } = {}) {
  const player = createPlayer({ x: 0, y: 0, z: 0 });
  player.vel = vel ? { ...vel } : { x: 0, y: 0, z: -speed };
  const c = createCharge();
  c.value = charge;
  return { player, charge: c, weapon: createWeapon('sniper') };
}
const aim = (y = BODY_Y, dir = FWD) => ({ origin: { x: 0, y, z: 0 }, dir });
const shots = (s) => s.player.events.filter((e) => e.type === 'shot');

test('acima da velocidade-limite: mata com um tiro, no corpo e na cabeça', () => {
  for (const y of [BODY_Y, HEAD_Y]) {
    const s = shooter({ speed: LIMIT });
    const t = dummy();
    assert.equal(t.health, TARGETS.TARGET_HEALTH);
    const r = fireSniper(s, aim(y), { targets: [t] });
    assert.equal(r.fired, true);
    assert.equal(r.hit, 'target');
    assert.equal(r.part, y === HEAD_Y ? 'head' : 'body');
    assert.equal(r.hitkill, true);
    assert.equal(r.killed, true);
    assert.equal(t.health, 0);
    assert.equal(shots(s)[0].hitkill, true, 'evento shot marca o hitkill');
  }
});

test('logo abaixo da velocidade-limite: dano baixo, não mata vida cheia nem na cabeça', () => {
  const below = LIMIT - 0.1;
  const body = dummy();
  const r1 = fireSniper(shooter({ speed: below }), aim(BODY_Y), { targets: [body] });
  assert.equal(r1.part, 'body');
  assert.equal(r1.hitkill, false);
  assert.equal(r1.killed, false);
  assert.equal(r1.damage, WEAPONS.SNIPER_DAMAGE);
  assert.equal(body.health, TARGETS.TARGET_HEALTH - WEAPONS.SNIPER_DAMAGE);

  const head = dummy();
  const s = shooter({ speed: below });
  const r2 = fireSniper(s, aim(HEAD_Y), { targets: [head] });
  assert.equal(r2.part, 'head');
  assert.equal(r2.killed, false, 'nem a cabeça mata vida cheia');
  assert.equal(r2.damage, WEAPONS.SNIPER_DAMAGE * WEAPONS.SNIPER_HEADSHOT_MULT);
  assert.equal(r2.damage, 20, 'cabeça: 10 x 2 (decisão do dono)');
  assert.ok(head.health > 0);
  assert.equal(shots(s)[0].hitkill, false);
});

test('abaixo da velocidade-limite: o dano não cresce com a velocidade', () => {
  for (const speed of [0, 8, 15, LIMIT - 0.5]) assert.equal(sniperDamage(speed, 'body', 100).damage, WEAPONS.SNIPER_DAMAGE);
  assert.equal(sniperDamage(LIMIT, 'body', 100).damage, 100);
  assert.equal(sniperDamage(LIMIT + 5, 'body', 37).damage, 37, 'hitkill: dano igual à vida do alvo');
});

test('dano baixo termina um alvo ferido', () => {
  const t = dummy();
  t.health = WEAPONS.SNIPER_DAMAGE;
  const r = fireSniper(shooter({ speed: 0 }), aim(BODY_Y), { targets: [t] });
  assert.equal(r.killed, true);
  assert.equal(r.hitkill, false);
  assert.equal(t.health, 0);
});

test('sem tempo de carga: o tiro sai na hora, no primeiro passo, e gasta a Carga', () => {
  assert.equal(WEAPONS.SNIPER_CHARGE_TIME, undefined, 'não existe mais tempo de carga');
  const s = shooter({ speed: LIMIT });
  const t = dummy();
  const r = fireSniper(s, aim(), { targets: [t] });
  assert.equal(r.fired, true, 'arma recém-criada atira sem segurar nada');
  assert.equal(r.killed, true);
  assert.equal(shots(s).length, 1);
  assert.equal(s.charge.value, 100 - WEAPONS.SNIPER_COST);
  assert.equal(s.player.events.filter((e) => e.type === 'sniperCancel').length, 0, 'não há mais tiro cancelado');
});

test('custo de 50 de Carga, cobrado só quando o tiro sai; sem Carga não atira', () => {
  assert.equal(WEAPONS.SNIPER_COST, 50);
  assert.equal(weaponCost('sniper'), WEAPONS.SNIPER_COST);
  const s = shooter({ charge: 100 });
  assert.equal(fireSniper(s, aim(), {}).fired, true);
  assert.equal(s.charge.value, 50);
  const poor = shooter({ charge: WEAPONS.SNIPER_COST - 1 });
  const r = fireSniper(poor, aim(), {});
  assert.equal(r.fired, false);
  assert.equal(r.reason, 'noCharge');
  assert.equal(poor.charge.value, WEAPONS.SNIPER_COST - 1);
  assert.equal(poor.player.events.filter((e) => e.type === 'dryFire' && e.weapon === 'sniper').length, 1);
});

test('tempo entre tiros: 1,2 s', () => {
  assert.equal(WEAPONS.SNIPER_FIRE_INTERVAL, 1.2);
  const s = shooter({ charge: 100 });
  assert.equal(fireSniper(s, aim(), {}).fired, true);
  for (let t = 0; t < WEAPONS.SNIPER_FIRE_INTERVAL - 2 * DT; t += DT) stepWeapon(s.weapon, DT);
  const r = fireSniper(s, aim(), {});
  assert.equal(r.fired, false);
  assert.equal(r.reason, 'cooldown');
  assert.equal(s.charge.value, 50, 'não gastou');
  for (let i = 0; i < 3; i++) stepWeapon(s.weapon, DT);
  assert.equal(fireSniper(s, aim(), {}).fired, true);
  assert.equal(s.charge.value, 0);
});

test('parede na frente bloqueia o tiro, mesmo com hitkill', () => {
  const s = shooter({ speed: LIMIT + 5 });
  const t = dummy(-30);
  const wall = box(0, 2, -15, 6, 4, 0.5);
  const r = fireSniper(s, aim(), { map: { boxes: [wall] }, targets: [t] });
  assert.equal(r.fired, true);
  assert.equal(r.hit, 'box');
  assert.equal(t.health, TARGETS.TARGET_HEALTH);
  assert.equal(r.hitkill, false);
});

test('alcance longo: acerta a 280 m (além do Rifle), não passa de SNIPER_RANGE', () => {
  assert.ok(WEAPONS.SNIPER_RANGE > WEAPONS.RIFLE_RANGE);
  const far = dummy(-280);
  const r = fireSniper(shooter({ speed: LIMIT }), aim(), { targets: [far] });
  assert.equal(r.hit, 'target');
  assert.equal(r.killed, true);
  const tooFar = dummy(-(WEAPONS.SNIPER_RANGE + 10));
  const r2 = fireSniper(shooter({ speed: LIMIT }), aim(), { targets: [tooFar] });
  assert.equal(r2.hit, 'none');
  assert.equal(tooFar.health, TARGETS.TARGET_HEALTH);
});

test('a velocidade do hitkill conta só a horizontal', () => {
  const fall = dummy();
  const r1 = fireSniper(shooter({ vel: { x: 0, y: -40, z: -(LIMIT - 1) } }), aim(), { targets: [fall] });
  assert.equal(r1.hitkill, false, 'cair rápido não conta');
  assert.equal(r1.killed, false);
  const diag = dummy();
  const h = LIMIT / Math.SQRT2 + 0.01; // na diagonal: hypot(h, h) passa do limite
  const r2 = fireSniper(shooter({ vel: { x: h, y: 0, z: -h } }), aim(), { targets: [diag] });
  assert.equal(r2.hitkill, true);
  assert.equal(r2.killed, true);
});

test('coice pequeno só na horizontal', () => {
  const s = shooter({ speed: 0 });
  const down = { x: 0, y: -Math.SQRT1_2, z: -Math.SQRT1_2 };
  fireSniper(s, aim(BODY_Y, down), {});
  assert.equal(s.player.vel.y, 0, 'sem parte vertical');
  assert.ok(Math.abs(s.player.vel.z - WEAPONS.SNIPER_RECOIL * Math.SQRT1_2) < 1e-9, 'para trás da mira');
});

test('fireWeapon com a Sniper atira na hora, sem segurar', () => {
  const s = shooter();
  const r = fireWeapon(s, aim(), {});
  assert.equal(r.fired, true);
  assert.equal(shots(s)[0].weapon, 'sniper');
});

test('HUD: com a Sniper, "MATA" na velocidade do hitkill e o dano baixo abaixo dela', () => {
  assert.equal(damageReadout(LIMIT, 'sniper').text, 'MATA');
  assert.equal(damageReadout(LIMIT, 'sniper').hitkill, true);
  assert.equal(damageReadout(0, 'sniper').text, String(WEAPONS.SNIPER_DAMAGE));
  assert.equal(damageReadout(LIMIT - 0.1, 'sniper').hitkill, false);
});

test('painel F4: grupo da Sniper com os números novos e as unidades', () => {
  const g = WEAPON_TUNING_GROUPS.find((x) => x.name === 'Sniper de Carga');
  assert.ok(g);
  const units = Object.fromEntries(g.items.map((i) => [i[0], i[2]]));
  assert.equal(units.SNIPER_HITKILL_SPEED, 'm/s');
  assert.equal(units.SNIPER_DAMAGE, 'pontos de vida');
  assert.equal(units.SNIPER_HEADSHOT_MULT, 'x');
  assert.equal(units.SNIPER_COST, 'pontos de Carga');
  assert.equal(units.SNIPER_FIRE_INTERVAL, 's');
  assert.equal(units.SNIPER_RANGE, 'm');
  assert.equal(units.SNIPER_RECOIL, 'm/s');
  assert.equal('SNIPER_CHARGE_TIME' in units, false, 'sem tempo de carga no painel');
});

test('jogador local: tecla 4 e um clique atira na hora; outro clique na espera não atira', () => {
  const me = createLocalPlayer({ map: getMap('sandbox') });
  const k = ({ pressed = [], held = [] } = {}) => ({ isDown: (a) => held.includes(a), pressed: (a) => pressed.includes(a), wheelDir: () => 0 });
  me.step(k({ pressed: ['weapon4'] }), DT);
  assert.equal(me.weapon.id, 'sniper');
  for (let t = 0; t < WEAPONS.WEAPON_SWITCH_TIME + DT; t += DT) me.step(k(), DT);
  me.charge.value = 100;
  let shotsSeen = 0; // os eventos são limpos a cada passo: conta passo a passo
  const step = (keys) => {
    me.player.events.length = 0;
    me.step(keys, DT);
    shotsSeen += me.player.events.filter((e) => e.type === 'shot' && e.weapon === 'sniper').length;
  };
  step(k({ held: ['fire'], pressed: ['fire'] }));
  assert.equal(shotsSeen, 1, 'o tiro saiu no mesmo passo do clique');
  assert.equal(me.lastShot?.fired, true);
  assert.ok(me.charge.value <= 100 - WEAPONS.SNIPER_COST + 1, 'gastou o custo');
  step(k());
  const after = me.charge.value;
  step(k({ held: ['fire'], pressed: ['fire'] }));
  assert.equal(shotsSeen, 1, 'dentro de 1,2 s não sai outro tiro');
  assert.ok(me.charge.value >= after - 1e-9, 'não gastou na espera');
  assert.equal('sniperCharge' in me, false, 'sem progresso de carga para o HUD');
});
