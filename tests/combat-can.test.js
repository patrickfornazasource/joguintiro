// F2-07: Lata (projétil explosivo): voo com gravidade, explosão com dano em área, parede que
// bloqueia, empurrão para longe do centro, teto de 20 m/s para cima e metade do dano em quem atira.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, PHYSICS, PLAYER, MOVE } from '../shared/constants.js';
import { box } from '../shared/maps/format.js';
import { createPlayer, stepPlayer, emptyInput } from '../shared/physics/player.js';
import { createCharge, updateCharge } from '../shared/combat/charge.js';
import { createWeapon, stepWeapon, fireCan, fireWeapon, stepCans, weaponCost, aimDir } from '../shared/combat/weapons.js';
import { createCan, stepProjectile, canExplosionHits } from '../shared/combat/projectiles.js';
import { weaponCost as hudWeaponCost, nextShotDamage, shotsText, chargeReadout } from '../src/ui/combatHud.js';
import { CHARGE } from '../shared/constants.js';
import { WEAPON_TUNING_GROUPS } from '../shared/tuning.js';
import { createLocalPlayer } from '../src/player/localPlayer.js';
import { getMap } from '../shared/maps/index.js';
import { searchClimb, climbShapes } from './helpers/climb-search.js';

const DT = PHYSICS.FIXED_DT;
const FWD = { x: 0, y: 0, z: -1 };
const DOWN = { x: 0, y: -1, z: 0 };
const floor = box(0, -0.5, 0, 400, 1, 400);
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;
const body = (x, z, health = 1000, y = 0) => ({ pos: { x, y, z }, vel: { x: 0, y: 0, z: 0 }, height: PLAYER.HEIGHT, radius: PLAYER.RADIUS, health, events: [] });
/** Dano esperado a `d` m do centro (linha reta de CAN_DAMAGE até CAN_DAMAGE_EDGE). */
const expectedDamage = (d) => WEAPONS.CAN_DAMAGE + (WEAPONS.CAN_DAMAGE_EDGE - WEAPONS.CAN_DAMAGE) * (d / WEAPONS.CAN_RADIUS);

function shooter(charge = 100, at = { x: 0, y: 0, z: 0 }) {
  const player = createPlayer(at);
  player.health = PLAYER.MAX_HEALTH;
  const c = createCharge();
  c.value = charge;
  return { player, charge: c, weapon: createWeapon('can'), projectiles: [] };
}
/** Mira saindo do olho de quem está em `at`. */
const aim = (dir = FWD, at = { x: 0, y: 0, z: 0 }) => ({ origin: { x: at.x, y: at.y + PLAYER.EYE_HEIGHT, z: at.z }, dir });

/** Roda as latas até a primeira explosão (ou `max` s). */
function untilBoom(s, world, max = 5, cfg = WEAPONS) {
  for (let i = 0; i < max / DT; i++) {
    const out = stepCans(s, world, DT, cfg);
    if (out.length) return out[0];
  }
  return null;
}

test('a lata voa em arco (gravidade da lata) e explode ao bater na parede', () => {
  const wall = box(0, 5, -10.25, 40, 10, 0.5); // face em z = -10
  const owner = body(0, 0);
  const p = createCan(aim(FWD), owner);
  const ys = [];
  let boom = null;
  for (let i = 0; i < 3 / DT && !boom; i++) {
    boom = stepProjectile(p, { map: { boxes: [floor, wall] } }, DT);
    if (!boom) ys.push(p.pos.y);
  }
  assert.ok(boom, 'explodiu');
  assert.equal(boom.hit, 'box');
  assert.ok(near(boom.point.z, -10 + 0.05, 1e-3), `na face da parede: z = ${boom.point.z}`);
  // Arco: desce cada vez mais rápido, perto da conta da gravidade da lata (meio g t²).
  const t = 10 / WEAPONS.CAN_SPEED;
  const drop = PLAYER.EYE_HEIGHT - boom.point.y;
  assert.ok(near(drop, 0.5 * WEAPONS.CAN_GRAVITY * t * t, 0.05), `caiu ${drop.toFixed(3)} m em ${t.toFixed(2)} s`);
  assert.ok(ys[ys.length - 2] - ys[ys.length - 1] > ys[0] - ys[1], 'cai cada vez mais rápido');
  assert.equal(p.alive, false);
});

test('a lata não atravessa parede fina, nem bem rápida', () => {
  const thin = box(0, 5, -10, 40, 10, 0.02);
  const p = createCan(aim(FWD), body(0, 0), { ...WEAPONS, CAN_SPEED: 300 });
  let boom = null;
  for (let i = 0; i < 1 / DT && !boom; i++) boom = stepProjectile(p, { map: { boxes: [floor, thin] } }, DT);
  assert.ok(boom && boom.point.z > -10, `parou na parede: z = ${boom?.point.z}`);
});

test('a lata bate num alvo e explode nele; não bate em quem atirou', () => {
  const t = body(0, -8);
  const s = shooter();
  fireCan(s, aim(FWD), {});
  // Quem atirou está na lista de corpos, mas a lata sai de dentro dele e não explode ali.
  const boom = untilBoom(s, { map: { boxes: [floor] }, targets: [s.player, t] });
  assert.ok(boom, 'explodiu');
  assert.ok(near(boom.point.z, -8 + PLAYER.RADIUS + 0.05, 1e-3), `explodiu no alvo: z = ${boom.point.z}`);
  const hit = boom.hits.find((h) => h.body === t);
  assert.ok(hit && hit.dist < 0.1 && near(hit.damage, expectedDamage(hit.dist)), 'dano de centro no alvo');
  assert.ok(!boom.hits.some((h) => h.self), 'quem atirou está longe: fora do raio');
});

test('dano maior no centro, CAN_DAMAGE_EDGE na borda e nada fora do raio', () => {
  const c = { x: 0, y: 1, z: 0 };
  const R = PLAYER.RADIUS;
  const close = body(R + 0.5, 0); // ponto mais perto do corpo a 0,5 m
  const mid = body(R + 2, 0);
  const edge = body(R + WEAPONS.CAN_RADIUS, 0);
  const out = body(R + WEAPONS.CAN_RADIUS + 0.1, 0);
  const hits = canExplosionHits(c, [close, mid, edge, out], {});
  const dmg = (b) => hits.find((h) => h.body === b)?.damage;
  assert.ok(near(dmg(close), expectedDamage(0.5)));
  assert.ok(near(dmg(mid), expectedDamage(2)));
  assert.ok(near(dmg(edge), WEAPONS.CAN_DAMAGE_EDGE));
  assert.equal(dmg(out), undefined, 'fora do raio não leva nada');
  assert.ok(dmg(close) > dmg(mid) && dmg(mid) > dmg(edge));
});

test('parede entre a explosão e o alvo bloqueia o dano (e o empurrão)', () => {
  const c = { x: 0, y: 1, z: 0 };
  const wall = box(1, 2, 0, 0.3, 4, 10); // entre x = 0,85 e 1,15
  const hidden = body(2, 0);
  const open = body(-2, 0);
  const hits = canExplosionHits(c, [hidden, open], { map: { boxes: [floor, wall] } });
  assert.ok(!hits.some((h) => h.body === hidden), 'atrás da parede: sem dano');
  assert.ok(hits.some((h) => h.body === open), 'do outro lado, sem parede: leva dano');
  // Parede baixa (até 0,5 m): a cabeça aparece por cima e leva o dano.
  const low = box(1, 0.25, 0, 0.3, 0.5, 10);
  assert.ok(canExplosionHits(c, [hidden], { map: { boxes: [floor, low] } }).length === 1);
});

test('empurrão para longe do centro, mais forte perto e zero na borda', () => {
  const c = { x: 0, y: 0.9, z: 0 };
  const R = PLAYER.RADIUS;
  const right = body(R + 0.2, 0);
  const left = body(-(R + 1.5), 0);
  const hits = canExplosionHits(c, [right, left], {});
  const imp = (b) => hits.find((h) => h.body === b).impulse;
  assert.ok(imp(right).x > 0 && imp(left).x < 0, 'para longe do centro');
  assert.ok(Math.hypot(imp(right).x, imp(right).y, imp(right).z) > Math.hypot(imp(left).x, imp(left).y, imp(left).z));
  assert.ok(near(Math.hypot(imp(right).x, imp(right).y, imp(right).z), WEAPONS.CAN_KNOCKBACK * (1 - 0.2 / WEAPONS.CAN_RADIUS)));
  // Aplicado: o alvo sai voando para fora, e a parte horizontal respeita MOVE.MAX_SPEED.
  const t = createPlayer({ x: R + 0.2, y: 0, z: 0 });
  t.health = 1000;
  t.vel = { x: MOVE.MAX_SPEED, y: 0, z: 0 };
  const s = shooter(100, { x: -50, y: 0, z: 0 });
  s.projectiles.push({ kind: 'can', owner: s.player, pos: { x: 0, y: 0.95, z: 0 }, vel: { x: 0, y: -1, z: 0 }, age: 0, alive: true });
  const boom = untilBoom(s, { map: { boxes: [floor] }, targets: [t] });
  assert.ok(boom);
  assert.ok(Math.hypot(t.vel.x, t.vel.z) <= MOVE.MAX_SPEED + 1e-9, 'horizontal no limite');
  assert.ok(t.vel.y > 0, 'e para cima (explosão abaixo do meio do corpo)');
});

test('lata aos pés levanta quem atirou (lançamento vertical), sem passar de 20 m/s para cima', () => {
  const s = shooter();
  const world = { map: { boxes: [floor] }, targets: [] };
  assert.equal(fireCan(s, aim(DOWN), world).fired, true);
  const boom = untilBoom(s, world);
  assert.ok(boom.hits.some((h) => h.self), 'pegou quem atirou');
  const vy = s.player.vel.y;
  assert.ok(vy > WEAPONS.CAN_KNOCKBACK * 0.9 && vy <= WEAPONS.WEAPON_UP_SPEED_MAX, `subiu a ${vy.toFixed(2)} m/s`);
  assert.equal(s.player.onGround, false, 'saiu do chão');
});

test('duas latas seguidas aos pés não passam de 20 m/s para cima (teto WEAPON_UP_SPEED_MAX)', () => {
  const s = shooter();
  const world = { map: { boxes: [floor] }, targets: [] };
  // Duas latas explodindo juntas embaixo de quem atirou (como lançar a segunda logo depois).
  for (let k = 0; k < 2; k++) s.projectiles.push({ kind: 'can', owner: s.player, pos: { x: 0, y: 0.01, z: 0 }, vel: { x: 0, y: -2, z: 0 }, age: 0, alive: true });
  stepCans(s, world, DT);
  assert.ok(2 * WEAPONS.CAN_KNOCKBACK > WEAPONS.WEAPON_UP_SPEED_MAX, 'sem teto, passaria');
  assert.ok(near(s.player.vel.y, WEAPONS.WEAPON_UP_SPEED_MAX), `parou no teto: ${s.player.vel.y}`);
  // Já subindo rápido (plataforma de salto): a lata não soma mais para cima.
  const fast = shooter();
  fast.player.vel.y = 25;
  fast.projectiles.push({ kind: 'can', owner: fast.player, pos: { x: 0, y: 0.01, z: 0 }, vel: { x: 0, y: -2, z: 0 }, age: 0, alive: true });
  stepCans(fast, world, DT);
  assert.equal(fast.player.vel.y, 25);
  // O teto vem da configuração (painel F4).
  const low = shooter();
  low.projectiles.push({ kind: 'can', owner: low.player, pos: { x: 0, y: 0.01, z: 0 }, vel: { x: 0, y: -2, z: 0 }, age: 0, alive: true });
  stepCans(low, world, DT, { ...WEAPONS, WEAPON_UP_SPEED_MAX: 8 });
  assert.ok(near(low.player.vel.y, 8));
});

test('quem atira leva metade do dano da própria lata (CAN_SELF_DAMAGE_FRACTION)', () => {
  const s = shooter();
  const other = body(0.3 + 2 * PLAYER.RADIUS, 0); // colado ao lado
  const world = { map: { boxes: [floor] }, targets: [other] };
  fireCan(s, aim(DOWN), world);
  const boom = untilBoom(s, world);
  const self = boom.hits.find((h) => h.self);
  const them = boom.hits.find((h) => h.body === other);
  assert.ok(near(self.damage, expectedDamage(self.dist) * WEAPONS.CAN_SELF_DAMAGE_FRACTION));
  assert.ok(near(s.player.health, PLAYER.MAX_HEALTH - self.damage), `vida: ${s.player.health}`);
  assert.ok(near(them.damage, expectedDamage(them.dist)), 'o outro leva o dano inteiro');
  assert.ok(near(boom.damage, 1000 - other.health), 'o dano causado conta só os outros');
  const ev = s.player.events.find((e) => e.type === 'explosion');
  assert.ok(ev && ev.self && ev.hits === 1);
});

test('custo CAN_COST por lata, uma a cada CAN_FIRE_INTERVAL, e sem Carga só avisa', () => {
  const s = shooter(100);
  assert.equal(fireWeapon(s, aim(FWD)).fired, true);
  assert.ok(near(s.charge.value, 100 - WEAPONS.CAN_COST));
  assert.equal(s.projectiles.length, 1);
  assert.ok(s.player.events.some((e) => e.type === 'canThrow'));
  // Antes da espera: não lança.
  for (let i = 0; i < Math.round(WEAPONS.CAN_FIRE_INTERVAL / DT) - 2; i++) stepWeapon(s.weapon, DT);
  assert.equal(fireCan(s, aim(FWD)).reason, 'cooldown');
  for (let i = 0; i < 3; i++) stepWeapon(s.weapon, DT);
  assert.equal(fireCan(s, aim(FWD)).fired, true);
  // Sem Carga para uma lata: não lança e avisa.
  const poor = shooter(WEAPONS.CAN_COST - 1);
  const r = fireCan(poor, aim(FWD));
  assert.equal(r.reason, 'noCharge');
  assert.equal(poor.projectiles.length, 0);
  assert.ok(poor.player.events.some((e) => e.type === 'dryFire' && e.weapon === 'can'));
  // HUD: custo, texto da barra e dano do próximo disparo.
  assert.equal(weaponCost('can'), WEAPONS.CAN_COST);
  assert.equal(hudWeaponCost('can'), WEAPONS.CAN_COST);
  assert.equal(shotsText(2, 'can'), '2 latas');
  assert.equal(nextShotDamage(25, 'can'), WEAPONS.CAN_DAMAGE);
});

test('barra de Carga cheia rende 4 latas (decisão do dono depois do teste da F2; era 2 com custo 35)', () => {
  assert.equal(WEAPONS.CAN_COST, 25, 'custo da Lata combinado com o dono: 25 de Carga');
  assert.equal(CHARGE.CHARGE_MAX, 100);
  // O HUD mostra "4 latas" com a barra cheia.
  const full = chargeReadout(CHARGE.CHARGE_MAX, 'can');
  assert.equal(full.shots, 4);
  assert.equal(full.text, '4 latas');
  // E de fato lança 4 latas seguidas (esperando a cadência) e a quinta avisa sem Carga.
  const s = shooter(CHARGE.CHARGE_MAX);
  for (let i = 0; i < 4; i++) {
    s.weapon.cooldown = 0;
    assert.equal(fireCan(s, aim(FWD)).fired, true, `lata ${i + 1}`);
  }
  s.weapon.cooldown = 0;
  assert.equal(fireCan(s, aim(FWD)).reason, 'noCharge');
  assert.equal(s.projectiles.length, 4);
});

test('pode lançar na corrida na parede (não solta); a explosão perto solta da parede', () => {
  const R = PLAYER.RADIUS;
  const map = { id: 't', name: 't', spawns: [], boxes: [box(0, -60.5, 0, 400, 1, 400), box(2.25, 0, 0, 0.5, 60, 400)] };
  const p = createPlayer({ x: 2 - R - 0.3, y: 10, z: 0, yaw: 0 });
  p.vel = { x: 2, y: 0, z: -10 };
  for (let i = 0; i < 30 && !p.wallrun; i++) stepPlayer(p, { ...emptyInput(), moveZ: 1 }, map, DT);
  assert.ok(p.wallrun, 'correndo na parede');
  const s = { player: p, charge: { value: 100 }, weapon: createWeapon('can'), projectiles: [] };
  assert.equal(fireCan(s, aim(FWD, p.pos), { map }).fired, true);
  assert.ok(p.wallrun, 'lançar não solta da parede');
  // Lata batendo na parede ao lado, na altura do peito: a explosão empurra para fora e solta da parede.
  s.projectiles = [{ kind: 'can', owner: p, pos: { x: 1.9, y: p.pos.y + 1, z: p.pos.z }, vel: { x: 30, y: 0, z: 0 }, age: 0, alive: true }];
  const vx = p.vel.x;
  assert.equal(stepCans(s, { map, targets: [] }, DT).length, 1, 'explodiu na parede');
  assert.ok(p.vel.x < vx, 'empurrado para longe da parede');
  assert.equal(p.wallrun, null, 'a explosão soltou da parede');
});

test('jogador local: tecla 3 escolhe a Lata e o tiro lança; tecla 1 volta ao Rifle (com o tempo da troca, F2-08)', () => {
  const me = createLocalPlayer({ map: getMap('sandbox') });
  const press = (a) => ({ isDown: (x) => x === a, pressed: (x) => x === a });
  me.step(press('weapon3'), DT);
  assert.equal(me.weapon.id, 'can');
  assert.equal(me.player.health, PLAYER.MAX_HEALTH);
  // F2-08: espera o tempo da troca (WEAPON_SWITCH_TIME) antes de lançar.
  for (let i = 0; i < 200 && me.weapon.switchTimer > 1e-9; i++) me.step(press('none'), DT);
  const before = me.charge.value;
  me.step(press('fire'), DT);
  assert.equal(me.projectiles.length, 1, 'lata em voo');
  assert.ok(me.charge.value < before - WEAPONS.CAN_COST + 1);
  me.step(press('weapon1'), DT);
  assert.equal(me.weapon.id, 'rifle');
});

test('painel F4: grupo "Lata" com os números da Lata', () => {
  const g = WEAPON_TUNING_GROUPS.find((x) => x.name === 'Lata');
  assert.ok(g, 'grupo Lata');
  const keys = g.items.map((i) => i[0]);
  for (const k of Object.keys(WEAPONS).filter((k) => k.startsWith('CAN_'))) assert.ok(keys.includes(k), k);
});

/** Gerador repetível para as varreduras. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * onStep para searchClimb: Carga de verdade e latas sorteadas, quase sempre mirando para baixo
 * (aos pés, o que mais sobe). Uma Carga nova (cheia) por tentativa.
 */
function canOnStep(map, seed) {
  const rand = rng(seed);
  let k0 = -1;
  let s = null;
  return (p, k) => {
    if (k !== k0 || s.player !== p) {
      k0 = k;
      s = { player: p, charge: createCharge(), weapon: createWeapon('can'), projectiles: [] };
    }
    updateCharge(s.charge, p, DT);
    stepWeapon(s.weapon, DT);
    if (rand() < 0.05) {
      const pitch = -Math.PI / 2 + rand() * (Math.PI / 3); // de reto para baixo até 30° abaixo da horizontal
      fireCan(s, aim(aimDir(rand() * Math.PI * 2, pitch), p.pos), { map });
    }
    stepCans(s, { map, targets: [] }, DT);
  };
}

test('varredura: Lata aos pés e perto de paredes + pulo e pulo duplo não sai do mapa (treino e Sandbox)', () => {
  const report = {};
  for (const [map, limit] of [[getMap('sandbox'), 29], [getMap('treino'), 100]]) {
    let maxY = 0;
    for (const st of map.spawns) {
      for (let k = 0; k < 8; k++) {
        const yaw = (k * Math.PI) / 4;
        for (const pitch of [-Math.PI / 2, -Math.PI / 3, -Math.PI / 6]) {
          const s = shooter(100, st);
          const p = s.player;
          for (let i = 0; i < 4 / DT; i++) {
            const jump = i === 1 || i === 50; // pulo e, no alto, pulo duplo
            stepPlayer(p, { ...emptyInput(), moveZ: 1, yaw, jump, jumpPressed: jump }, map, DT);
            stepWeapon(s.weapon, DT);
            if (i === 0 || i === 40 || i === 70 || i === 100) {
              s.charge.value = 100;
              s.weapon.cooldown = 0; // latas seguidas (pior caso)
              fireCan(s, aim(aimDir(yaw, pitch), p.pos), { map });
            }
            stepCans(s, { map, targets: [] }, DT);
            maxY = Math.max(maxY, p.pos.y);
            if (p.pos.y < -PLAYER.RESPAWN_FALL_DEPTH) break;
            assert.ok(Math.abs(p.pos.x) <= limit && Math.abs(p.pos.z) <= limit, `${map.id}: saiu em ${p.pos.x.toFixed(1)}, ${p.pos.z.toFixed(1)}`);
            assert.ok(p.vel.y <= Math.max(WEAPONS.WEAPON_UP_SPEED_MAX, MOVE.JUMP_SPEED, MOVE.DOUBLE_JUMP_SPEED) + 15, 'subida absurda');
          }
        }
      }
    }
    report[map.id] = +maxY.toFixed(2);
    assert.ok(maxY < 20, `${map.id}: altura máxima ${maxY.toFixed(2)} m`);
  }
  console.log('Lata, varredura de saída (altura máxima dos pés, m):', JSON.stringify(report));
});

test('varredura de escalada com Lata nos mapas de verdade: ninguém sai do mapa', () => {
  const sandbox = getMap('sandbox');
  const treino = getMap('treino');
  const cases = [
    [sandbox, 29, [...sandbox.spawns, { x: 26, y: 0, z: 26 }, { x: -26, y: 0, z: -26 }]],
    [treino, 100, [...treino.spawns, { x: 96, y: 0, z: 96 }, { x: -96, y: 0, z: -96 }]],
  ];
  const report = {};
  for (const [map, limit, starts] of cases) {
    let best = 0;
    for (const [i, st] of starts.entries()) {
      const shape = { map, area: { x0: st.x - 2, x1: st.x + 2, z0: st.z - 2, z1: st.z + 2 } };
      const r = searchClimb(shape, { tries: 12, seed: i + 1, startY: st.y ?? 0, limit, onStep: canOnStep(map, i + 7) });
      assert.equal(r.escapes, 0, `${map.id}: saiu do mapa a partir de ${JSON.stringify(st)}: ${JSON.stringify(shape.escapeLog)}`);
      best = Math.max(best, r.height);
    }
    report[map.id] = +best.toFixed(2);
  }
  // Paredes isoladas e poços bem altos (80 m): quanto a Lata soma à escalada (só para o relatório).
  for (const [name, shape] of Object.entries(climbShapes())) {
    report[name] = +searchClimb(shape, { tries: 12, seed: 3, onStep: canOnStep(shape.map, 11) }).height.toFixed(2);
  }
  console.log('Lata, varredura de escalada (altura máxima dos pés, m):', JSON.stringify(report));
});
