// F2-03: Descarga (disparo alternativo) e o teto de 20 m/s para cima dos impulsos de arma.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, MOVE, PHYSICS, PLAYER } from '../shared/constants.js';
import { box, rail } from '../shared/maps/format.js';
import { createPlayer, stepPlayer, emptyInput } from '../shared/physics/player.js';
import { createCharge, updateCharge } from '../shared/combat/charge.js';
import { createWeapon, fireDischarge, fireRifle, applyWeaponImpulse, aimDir } from '../shared/combat/weapons.js';
import { createLocalPlayer } from '../src/player/localPlayer.js';
import { getMap } from '../shared/maps/index.js';
import { searchClimb, climbShapes } from './helpers/climb-search.js';

const DT = PHYSICS.FIXED_DT;
const FWD = { x: 0, y: 0, z: -1 };
const DOWN = { x: 0, y: -1, z: 0 };
const floor = box(0, -0.5, 0, 400, 1, 400);
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;
const target = (x, z, health = 1000) => ({ pos: { x, y: 0, z }, height: PLAYER.HEIGHT, radius: PLAYER.RADIUS, health });

function shooter(charge = 100) {
  const player = createPlayer({ x: 0, y: 0, z: 0 });
  const c = createCharge();
  c.value = charge;
  return { player, charge: c, weapon: createWeapon('rifle') };
}
/** Mira saindo do olho (1,6 m) de quem está em (0, 0, 0). */
const aim = (dir = FWD, at = { x: 0, y: 0, z: 0 }) => ({ origin: { x: at.x, y: at.y + PLAYER.EYE_HEIGHT, z: at.z }, dir });

test('abaixo de DISCHARGE_MIN_CHARGE não dispara (evento dryFire) e não gasta nada', () => {
  const s = shooter(WEAPONS.DISCHARGE_MIN_CHARGE - 0.5);
  const t = target(0, -3);
  const r = fireDischarge(s, aim(), { targets: [t] });
  assert.equal(r.fired, false);
  assert.equal(r.reason, 'noCharge');
  assert.equal(s.charge.value, WEAPONS.DISCHARGE_MIN_CHARGE - 0.5);
  assert.deepEqual(s.player.vel, { x: 0, y: 0, z: 0 }, 'não empurrou');
  assert.equal(t.health, 1000, 'não deu dano');
  assert.ok(s.player.events.some((e) => e.type === 'dryFire' && e.weapon === 'discharge'));
  assert.ok(!s.player.events.some((e) => e.type === 'discharge'));
  // Exatamente no mínimo, dispara.
  assert.equal(fireDischarge(shooter(WEAPONS.DISCHARGE_MIN_CHARGE), aim()).fired, true);
});

test('gasta TODA a Carga e avisa com o evento discharge', () => {
  const s = shooter(73);
  const r = fireDischarge(s, aim());
  assert.equal(r.fired, true);
  assert.equal(r.spent, 73);
  assert.equal(s.charge.value, 0);
  const e = s.player.events.find((x) => x.type === 'discharge');
  assert.ok(e, 'evento discharge');
  assert.equal(e.spent, 73);
});

test('impulso na direção oposta à mira, proporcional à Carga gasta (mais Carga, mais impulso)', () => {
  const a = shooter(40);
  fireDischarge(a, aim(FWD));
  const b = shooter(80);
  fireDischarge(b, aim(FWD));
  assert.ok(near(a.player.vel.z, 40 * WEAPONS.DISCHARGE_IMPULSE_PER_CHARGE), `40 de Carga: ${a.player.vel.z}`);
  assert.ok(near(b.player.vel.z, 80 * WEAPONS.DISCHARGE_IMPULSE_PER_CHARGE), `80 de Carga: ${b.player.vel.z}`);
  assert.ok(b.player.vel.z > a.player.vel.z);
  const side = shooter(50);
  fireDischarge(side, aim({ x: 1, y: 0, z: 0 }));
  assert.ok(near(side.player.vel.x, -50 * WEAPONS.DISCHARGE_IMPULSE_PER_CHARGE), 'mirando para +x, vai para -x');
});

test('a parte horizontal respeita MOVE.MAX_SPEED', () => {
  const s = shooter(100);
  s.player.vel = { x: 0, y: 0, z: 30 }; // já indo para trás
  fireDischarge(s, aim(FWD)); // +40 para trás daria 70
  assert.ok(near(Math.hypot(s.player.vel.x, s.player.vel.z), MOVE.MAX_SPEED), `horizontal: ${s.player.vel.z}`);
});

test('mirar para baixo levanta e tira do chão', () => {
  const s = shooter(40);
  s.player.onGround = true;
  fireDischarge(s, aim(DOWN));
  assert.ok(near(s.player.vel.y, 40 * WEAPONS.DISCHARGE_IMPULSE_PER_CHARGE), `para cima: ${s.player.vel.y}`);
  assert.equal(s.player.onGround, false);
  // Num passo de física de verdade, sobe (o atrito do chão não come o impulso).
  const p = createPlayer({ x: 0, y: 0, z: 0 });
  const map = { id: 't', name: 't', spawns: [], boxes: [floor] };
  stepPlayer(p, emptyInput(), map, DT);
  assert.equal(p.onGround, true);
  fireDischarge({ player: p, charge: { value: 60 } }, aim(DOWN));
  for (let i = 0; i < 0.3 / DT; i++) stepPlayer(p, emptyInput(), map, DT);
  assert.ok(p.pos.y > 3, `subiu: ${p.pos.y.toFixed(2)} m`);
});

test('teto vertical: com 100 de Carga mirando para baixo, a velocidade para cima fica em 20 m/s', () => {
  assert.equal(WEAPONS.WEAPON_UP_SPEED_MAX, 20);
  const s = shooter(100); // sem o teto: 40 m/s para cima
  fireDischarge(s, aim(DOWN));
  assert.ok(near(s.player.vel.y, WEAPONS.WEAPON_UP_SPEED_MAX), `para cima: ${s.player.vel.y}`);
  // Caindo, o impulso primeiro anula a queda: -15 + 40 = 25, cortado em 20.
  const f = shooter(100);
  f.player.vel.y = -15;
  fireDischarge(f, aim(DOWN));
  assert.ok(near(f.player.vel.y, 20));
  // Caindo rápido, cabe sem cortar: -30 + 40 = 10.
  const g = shooter(100);
  g.player.vel.y = -30;
  fireDischarge(g, aim(DOWN));
  assert.ok(near(g.player.vel.y, 10));
  // Já acima do teto (ex.: plataforma de salto): não soma mais para cima, mas também não freia.
  const pad = shooter(100);
  pad.player.vel.y = 25;
  fireDischarge(pad, aim(DOWN));
  assert.equal(pad.player.vel.y, 25);
  // Para baixo (mirando para cima) soma livre.
  const up = shooter(50);
  up.player.vel.y = 5;
  fireDischarge(up, aim({ x: 0, y: 1, z: 0 }));
  assert.ok(near(up.player.vel.y, 5 - 50 * WEAPONS.DISCHARGE_IMPULSE_PER_CHARGE));
  // O teto vale para o painel F4 (número editável).
  const cfgd = shooter(100);
  fireDischarge(cfgd, aim(DOWN), {}, { ...WEAPONS, WEAPON_UP_SPEED_MAX: 12 });
  assert.ok(near(cfgd.player.vel.y, 12));
});

test('o teto vale para todo impulso de arma (applyWeaponImpulse e o coice com parte vertical)', () => {
  const p = createPlayer({ x: 0, y: 0, z: 0 });
  p.vel.y = 19;
  applyWeaponImpulse(p, { x: 0, y: 5, z: 0 });
  assert.equal(p.vel.y, 20);
  // Rifle com a parte vertical ligada (o Rifle continua com 0; aqui só para provar o teto).
  const s = shooter(100);
  s.player.vel.y = 19.5;
  fireRifle(s, aim(DOWN), {}, { ...WEAPONS, RECOIL_VERTICAL_SCALE: 1 });
  assert.equal(s.player.vel.y, 20);
});

test('cone: acerta na frente, não atrás, nem do lado, nem longe', () => {
  const front = target(0, -3);
  const behind = target(0, 3);
  const left = target(-3, 0);
  const off = target(-1.8, -3); // ~31 graus da mira: fora dos 22,5 de cada lado
  const far = target(0, -(WEAPONS.DISCHARGE_RANGE + 1));
  const s = shooter(100);
  const r = fireDischarge(s, aim(FWD), { targets: [front, behind, left, off, far] });
  assert.ok(front.health < 1000, 'frente leva dano');
  assert.equal(behind.health, 1000, 'atrás não');
  assert.equal(left.health, 1000, 'do lado não');
  assert.equal(off.health, 1000, 'fora do cone não');
  assert.equal(far.health, 1000, 'além do alcance não');
  assert.equal(r.hits.length, 1);
  assert.ok(near(1000 - front.health, r.damage));
});

test('dano: DISCHARGE_DAMAGE_PER_CHARGE x Carga gasta, caindo com a distância', () => {
  const close = target(0, -0.5);
  const mid = target(0, -4);
  fireDischarge(shooter(100), aim(FWD), { targets: [close] });
  fireDischarge(shooter(100), aim(FWD), { targets: [mid] });
  const dClose = 1000 - close.health;
  const dMid = 1000 - mid.health;
  assert.ok(dClose > dMid, `perto ${dClose.toFixed(1)} > longe ${dMid.toFixed(1)}`);
  assert.ok(dClose <= 100 * WEAPONS.DISCHARGE_DAMAGE_PER_CHARGE + 1e-9 && dClose > 70, `colado: ${dClose}`);
  assert.ok(dMid >= 100 * WEAPONS.DISCHARGE_DAMAGE_PER_CHARGE * WEAPONS.DISCHARGE_FALLOFF_MIN - 1e-9);
  // Menos Carga, menos dano.
  const t40 = target(0, -0.5);
  fireDischarge(shooter(40), aim(FWD), { targets: [t40] });
  assert.ok(near((1000 - t40.health) / dClose, 0.4, 1e-6), 'proporcional à Carga');
});

test('parede no meio bloqueia o dano', () => {
  const t = target(0, -4);
  const wall = box(0, 2, -2, 6, 4, 0.3);
  fireDischarge(shooter(100), aim(FWD), { map: { boxes: [floor, wall] }, targets: [t] });
  assert.equal(t.health, 1000);
  const t2 = target(0, -4);
  fireDischarge(shooter(100), aim(FWD), { map: { boxes: [floor] }, targets: [t2] });
  assert.ok(t2.health < 1000, 'sem a parede, acerta');
});

test('quem dispara não perde vida (nem estando na lista de alvos)', () => {
  const s = shooter(100);
  s.player.health = 100;
  const r = fireDischarge(s, aim(DOWN), { targets: [s.player] });
  assert.equal(s.player.health, 100);
  assert.equal(r.hits.length, 0);
});

test('na corrida na parede, a Descarga sai e solta o jogador da parede', () => {
  const R = PLAYER.RADIUS;
  const map = { id: 't', name: 't', spawns: [], boxes: [box(0, -60.5, 0, 400, 1, 400), box(2.25, 0, 0, 0.5, 60, 400)] };
  const p = createPlayer({ x: 2 - R - 0.3, y: 10, z: 0, yaw: 0 });
  p.vel = { x: 2, y: 0, z: -10 };
  for (let i = 0; i < 30 && !p.wallrun; i++) stepPlayer(p, { ...emptyInput(), moveZ: 1 }, map, DT);
  assert.ok(p.wallrun, 'correndo na parede');
  const r = fireDischarge({ player: p, charge: { value: 60 } }, aim(aimDir(-Math.PI / 2, -0.5), p.pos), { map });
  assert.equal(r.fired, true);
  assert.equal(p.wallrun, null, 'soltou da parede');
  assert.ok(p.events.some((e) => e.type === 'wallrunEnd'));
  for (let i = 0; i < 0.2 / DT; i++) {
    stepPlayer(p, { ...emptyInput(), moveZ: 1 }, map, DT);
    assert.equal(p.wallrun, null, 'não volta para a parede na hora');
  }
  assert.ok(p.pos.x < 2 - R - 1, `voou para longe da parede: x = ${p.pos.x.toFixed(2)}`);
});

test('no corrimão, a Descarga sai e solta o jogador do corrimão', () => {
  const slope = rail({ x: 0, y: 6, z: 10 }, { x: 0, y: 1, z: -10 });
  const map = { id: 't', name: 't', spawns: [], boxes: [floor, slope] };
  const p = createPlayer({ x: 0, y: 6.3, z: 9 });
  p.vel = { x: 0, y: 0, z: -6 };
  for (let i = 0; i < 30 && !p.rail; i++) stepPlayer(p, emptyInput(), map, DT);
  assert.ok(p.rail, 'no corrimão');
  const y0 = p.pos.y;
  fireDischarge({ player: p, charge: { value: 50 } }, aim(DOWN, p.pos), { map });
  assert.equal(p.rail, null, 'soltou do corrimão');
  assert.ok(p.events.some((e) => e.type === 'railEnd' && e.reason === 'discharge'));
  for (let i = 0; i < 0.2 / DT; i++) {
    stepPlayer(p, emptyInput(), map, DT);
    assert.equal(p.rail, null, 'não volta para o corrimão na hora');
  }
  assert.ok(p.pos.y > y0 + 2, `voou para cima: ${(p.pos.y - y0).toFixed(2)} m`);
});

test('jogador local: um clique do botão direito = uma Descarga; segurar não repete', () => {
  const me = createLocalPlayer({ map: getMap('sandbox') });
  me.charge.value = 100;
  let discharges = 0;
  for (let i = 0; i < 0.5 / DT; i++) {
    me.step({ isDown: (a) => a === 'altFire', pressed: (a) => a === 'altFire' && i === 0 }, DT);
    discharges += me.player.events.filter((e) => e.type === 'discharge').length;
  }
  assert.equal(discharges, 1);
  assert.ok(me.lastDischarge && me.lastDischarge.spent >= 100 - 1e-9);
  assert.ok(me.charge.value < WEAPONS.DISCHARGE_MIN_CHARGE);
  // Sem Carga, o clique só avisa.
  let dry = 0;
  me.step({ isDown: (a) => a === 'altFire', pressed: (a) => a === 'altFire' }, DT);
  dry += me.player.events.filter((e) => e.type === 'dryFire' && e.weapon === 'discharge').length;
  assert.equal(dry, 1);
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
 * onStep para searchClimb: Carga de verdade (updateCharge) e Descargas sorteadas, quase sempre
 * mirando para baixo (o que mais sobe). Uma Carga nova (cheia) por tentativa.
 */
function dischargeOnStep(map, seed) {
  const rand = rng(seed);
  let k0 = -1;
  let charge = null;
  return (p, k) => {
    if (k !== k0) {
      k0 = k;
      charge = createCharge();
    }
    updateCharge(charge, p, DT);
    if (charge.value >= WEAPONS.DISCHARGE_MIN_CHARGE && rand() < 0.02) {
      const pitch = -Math.PI / 2 + rand() * (Math.PI / 2); // de reto para baixo até a horizontal
      const yaw = rand() * Math.PI * 2;
      fireDischarge({ player: p, charge }, aim(aimDir(yaw, pitch), p.pos), { map });
    }
  };
}

test('varredura: Descarga (várias Cargas e direções) + pulo e pulo duplo não sai do mapa (treino e Sandbox)', () => {
  const report = {};
  for (const [map, limit] of [[getMap('sandbox'), 29], [getMap('treino'), 100]]) {
    let maxY = 0;
    for (const s of map.spawns) {
      for (let k = 0; k < 8; k++) {
        const yaw = (k * Math.PI) / 4;
        for (const charge of [40, 70, 100]) {
          for (const pitch of [-Math.PI / 2, -Math.PI / 4, 0]) {
            const p = createPlayer(s);
            const c = createCharge();
            for (let i = 0; i < 4 / DT; i++) {
              const jump = i === 1 || i === 50; // pulo e, no alto, pulo duplo
              stepPlayer(p, { ...emptyInput(), moveZ: 1, yaw, jump, jumpPressed: jump }, map, DT);
              if (i === 45 || i === 60) {
                c.value = charge; // Descarga logo antes e logo depois do pulo duplo
                fireDischarge({ player: p, charge: c }, aim(aimDir(yaw, pitch), p.pos), { map });
              }
              maxY = Math.max(maxY, p.pos.y);
              if (p.pos.y < -PLAYER.RESPAWN_FALL_DEPTH) break; // caiu num fosso: no jogo, renasce na estação
              assert.ok(Math.abs(p.pos.x) <= limit && Math.abs(p.pos.z) <= limit, `${map.id}: saiu em ${p.pos.x.toFixed(1)}, ${p.pos.z.toFixed(1)}`);
            }
          }
        }
      }
    }
    report[map.id] = maxY;
    assert.ok(maxY < 20, `${map.id}: altura máxima ${maxY.toFixed(2)} m`);
  }
  console.log('Descarga, varredura de saída (altura máxima dos pés, m):', JSON.stringify(Object.fromEntries(Object.entries(report).map(([k, v]) => [k, +v.toFixed(2)]))));
});

test('varredura de escalada com Descarga nos mapas de verdade: ninguém sai do mapa', () => {
  const sandbox = getMap('sandbox');
  const treino = getMap('treino');
  const cases = [
    [sandbox, 29, [...sandbox.spawns, { x: 26, y: 0, z: 26 }, { x: -26, y: 0, z: -26 }]],
    [treino, 100, [...treino.spawns, { x: 96, y: 0, z: 96 }, { x: -96, y: 0, z: -96 }]],
  ];
  const report = {};
  for (const [map, limit, starts] of cases) {
    let best = 0;
    for (const [i, s] of starts.entries()) {
      const shape = { map, area: { x0: s.x - 2, x1: s.x + 2, z0: s.z - 2, z1: s.z + 2 } };
      const r = searchClimb(shape, { tries: 20, seed: i + 1, startY: s.y ?? 0, limit, onStep: dischargeOnStep(map, i + 7) });
      assert.equal(r.escapes, 0, `${map.id}: saiu do mapa a partir de ${JSON.stringify(s)}: ${JSON.stringify(shape.escapeLog)}`);
      best = Math.max(best, r.height);
    }
    report[map.id] = +best.toFixed(2);
  }
  // Paredes isoladas e poços bem altos (80 m): quanto a Descarga soma à escalada (só para o relatório).
  for (const [name, shape] of Object.entries(climbShapes())) {
    report[name] = +searchClimb(shape, { tries: 20, seed: 3, onStep: dischargeOnStep(shape.map, 11) }).height.toFixed(2);
  }
  console.log('Descarga, varredura de escalada (altura máxima dos pés, m):', JSON.stringify(report));
});
