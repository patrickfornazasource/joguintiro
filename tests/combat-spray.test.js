// F2-06: Spray (escopeta de tinta). GDD seção 6: curto alcance, custo médio, dano alto de perto,
// coice grande ("shotgun jump").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, MOVE, PHYSICS, PLAYER } from '../shared/constants.js';
import { box } from '../shared/maps/format.js';
import { createPlayer, stepPlayer, emptyInput } from '../shared/physics/player.js';
import { createCharge, updateCharge } from '../shared/combat/charge.js';
import { createWeapon, stepWeapon, stepBurst, fireWeapon, fireSpray, fireRifle, sprayPelletDamage, sprayCloseDamage, pelletDirs, weaponCost, aimDir } from '../shared/combat/weapons.js';
import { weaponCost as hudWeaponCost, nextShotDamage } from '../src/ui/combatHud.js';
import { createLocalPlayer } from '../src/player/localPlayer.js';
import { getMap } from '../shared/maps/index.js';
import { WEAPON_TUNING_GROUPS } from '../shared/tuning.js';
import { searchClimb } from './helpers/climb-search.js';

const DT = PHYSICS.FIXED_DT;
const FWD = { x: 0, y: 0, z: -1 };
const DOWN = { x: 0, y: -1, z: 0 };
const floor = box(0, -0.5, 0, 400, 1, 400);
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;
/** Alvo do tamanho do jogador, sem cabeça (todo acerto é no corpo). */
const target = (x, z, health = 1000) => ({ pos: { x, y: 0, z }, height: PLAYER.HEIGHT, radius: PLAYER.RADIUS, health });

function shooter({ id = 'spray', speed = 0, charge = 100 } = {}) {
  const player = createPlayer({ x: 0, y: 0, z: 0 });
  player.vel = { x: 0, y: 0, z: -speed };
  const c = createCharge();
  c.value = charge;
  return { player, charge: c, weapon: createWeapon(id) };
}
/** Mira na altura do peito (1 m), para os bagos pegarem no corpo. */
const aim = (dir = FWD, pos = { x: 0, y: 0, z: 0 }, y = 1) => ({ origin: { x: pos.x, y: pos.y + y, z: pos.z }, dir });
const world = (targets) => ({ map: { boxes: [floor] }, targets });
/** Rajada inteira do Rifle, parado (F2-02b): dano somado e quem atirou. */
function rifleBurst(w, dir = FWD, prep = () => {}) {
  const s = shooter({ id: 'rifle' });
  prep(s);
  let damage = fireRifle(s, aim(dir), w).damage;
  for (let i = 0; i < 1 / DT; i++) {
    stepWeapon(s.weapon, DT);
    for (const shot of stepBurst(s, aim(dir), w)) damage += shot.damage;
  }
  return { damage, s };
}

test('de perto: todos os bagos acertam e o Spray dá mais dano que o Rifle', () => {
  const t1 = target(0, -3);
  const r = fireSpray(shooter(), aim(), world([t1]));
  assert.equal(r.fired, true);
  assert.equal(r.hits, WEAPONS.SPRAY_PELLETS, 'a 3 m, os 8 bagos pegam no corpo');
  assert.ok(near(r.damage, WEAPONS.SPRAY_PELLETS * WEAPONS.SPRAY_PELLET_DAMAGE), `dano ${r.damage}`);
  assert.ok(near(t1.health, 1000 - r.damage));
  // Rifle: a rajada inteira (F2-02b) no mesmo alvo, parado.
  const t2 = target(0, -3);
  const rifle = rifleBurst(world([t2]));
  assert.ok(rifle.damage > 0);
  assert.ok(r.damage > rifle.damage, `Spray ${r.damage} x rajada do Rifle ${rifle.damage}`);
});

test('de longe: quase nada; fora do alcance, nada', () => {
  const far = target(0, -14);
  const r = fireSpray(shooter(), aim(), world([far]));
  assert.ok(r.damage < 10, `a 14 m: ${r.damage}`);
  assert.ok(r.damage < WEAPONS.RIFLE_DAMAGE, 'menos que um tiro de Rifle');
  const out = target(0, -WEAPONS.SPRAY_RANGE - 3);
  const r2 = fireSpray(shooter(), aim(), world([out]));
  assert.equal(r2.damage, 0);
  assert.equal(out.health, 1000);
});

test('dano do bago pela distância: cheio até SPRAY_FALLOFF_START, zero em SPRAY_RANGE', () => {
  const { SPRAY_PELLET_DAMAGE: D, SPRAY_FALLOFF_START: S, SPRAY_RANGE: R } = WEAPONS;
  assert.equal(sprayPelletDamage(0, 0), D);
  assert.equal(sprayPelletDamage(S, 0), D);
  assert.ok(near(sprayPelletDamage((S + R) / 2, 0), D / 2));
  assert.equal(sprayPelletDamage(R, 0), 0);
  assert.equal(sprayPelletDamage(R + 5, 0), 0);
});

test('multiplicador da velocidade: sobe com a velocidade e trava em DAMAGE_SPEED_FULL (teste a 45 m/s)', () => {
  const still = sprayPelletDamage(0, 0);
  const full = sprayPelletDamage(0, WEAPONS.DAMAGE_SPEED_FULL);
  assert.ok(near(full, still * WEAPONS.SPRAY_SPEED_MULT_MAX));
  assert.ok(near(sprayPelletDamage(0, 45), full), 'acima do máximo não sobe mais');
  assert.ok(sprayPelletDamage(0, 20) > still && sprayPelletDamage(0, 20) < full);
  // No disparo de verdade, vale a velocidade de quem atira.
  const t = target(0, -3);
  const r = fireSpray(shooter({ speed: 45 }), aim(), world([t]));
  assert.ok(near(r.damage, WEAPONS.SPRAY_PELLETS * full), `${r.damage}`);
});

test('custo e cadência: gasta SPRAY_COST, espera SPRAY_FIRE_INTERVAL; sem Carga, dryFire', () => {
  const s = shooter({ charge: 50 });
  assert.equal(fireSpray(s, aim()).fired, true);
  assert.equal(s.charge.value, 50 - WEAPONS.SPRAY_COST);
  const again = fireSpray(s, aim());
  assert.deepEqual(again, { fired: false, reason: 'cooldown' });
  assert.equal(s.charge.value, 50 - WEAPONS.SPRAY_COST, 'na espera não gasta');
  stepWeapon(s.weapon, WEAPONS.SPRAY_FIRE_INTERVAL - 0.05);
  assert.equal(fireSpray(s, aim()).reason, 'cooldown', 'antes do intervalo ainda espera');
  stepWeapon(s.weapon, 0.05);
  assert.equal(fireSpray(s, aim()).fired, true);
  assert.ok(WEAPONS.SPRAY_FIRE_INTERVAL > WEAPONS.RIFLE_BURST_INTERVAL);
  const poor = shooter({ charge: WEAPONS.SPRAY_COST - 1 });
  assert.deepEqual(fireSpray(poor, aim()), { fired: false, reason: 'noCharge' });
  assert.equal(poor.charge.value, WEAPONS.SPRAY_COST - 1);
  assert.ok(poor.player.events.some((e) => e.type === 'dryFire' && e.weapon === 'spray'));
  // Custo usado pelo HUD e pelo jogador local.
  assert.equal(weaponCost('spray'), WEAPONS.SPRAY_COST);
  assert.equal(hudWeaponCost('spray'), WEAPONS.SPRAY_COST);
  assert.ok(near(nextShotDamage(0, 'spray'), sprayCloseDamage(0)));
});

test('coice: maior que o do Rifle, na direção oposta à mira', () => {
  const sp = shooter();
  fireSpray(sp, aim());
  const rf = rifleBurst({}).s; // a rajada inteira
  assert.ok(near(sp.player.vel.z, WEAPONS.SPRAY_RECOIL), `empurra para trás (+z): ${sp.player.vel.z}`);
  assert.ok(rf.player.vel.z > 0);
  assert.ok(sp.player.vel.z > rf.player.vel.z * 2, `Spray ${sp.player.vel.z} x rajada do Rifle ${rf.player.vel.z}`);
});

test('mirar para baixo no ar: o Spray levanta mais que o Rifle, com o teto de 20 m/s para cima', () => {
  const sp = shooter();
  sp.player.onGround = false;
  fireSpray(sp, aim(DOWN));
  const rf = shooter({ id: 'rifle' });
  rf.player.onGround = false;
  fireRifle(rf, aim(DOWN)); // só o primeiro tiro: o resto da rajada sairia com a gravidade já agindo
  assert.ok(near(sp.player.vel.y, WEAPONS.SPRAY_RECOIL * WEAPONS.SPRAY_RECOIL_VERTICAL_SCALE));
  assert.ok(sp.player.vel.y > rf.player.vel.y + 1, `Spray ${sp.player.vel.y} x Rifle ${rf.player.vel.y}`);
  // Teto: subindo a 18 m/s, o coice não passa de WEAPON_UP_SPEED_MAX.
  const hi = shooter();
  hi.player.onGround = false;
  hi.player.vel.y = 18;
  fireSpray(hi, aim(DOWN));
  assert.ok(near(hi.player.vel.y, WEAPONS.WEAPON_UP_SPEED_MAX), `${hi.player.vel.y}`);
  // Do chão, mirando para baixo, tira do chão (como a plataforma de salto).
  const g = shooter();
  fireSpray(g, aim(DOWN));
  assert.equal(g.player.onGround, false);
});

test('bagos: dentro do cone, sorteio repetível pela semente', () => {
  const dir = aimDir(0.7, -0.3);
  const a = pelletDirs(dir, 50, WEAPONS.SPRAY_SPREAD_DEG, { seed: 42 });
  const b = pelletDirs(dir, 50, WEAPONS.SPRAY_SPREAD_DEG, { seed: 42 });
  const c = pelletDirs(dir, 50, WEAPONS.SPRAY_SPREAD_DEG, { seed: 43 });
  assert.deepEqual(a, b, 'mesma semente, mesmos bagos');
  assert.notDeepEqual(a, c);
  const cosHalf = Math.cos(((WEAPONS.SPRAY_SPREAD_DEG / 2) * Math.PI) / 180);
  let spread = 0;
  for (const p of a) {
    assert.ok(near(Math.hypot(p.x, p.y, p.z), 1, 1e-9));
    const cos = p.x * dir.x + p.y * dir.y + p.z * dir.z;
    assert.ok(cos >= cosHalf - 1e-12, 'dentro do cone');
    spread = Math.max(spread, Math.acos(Math.min(1, cos)));
  }
  assert.ok(spread > ((WEAPONS.SPRAY_SPREAD_DEG / 4) * Math.PI) / 180, 'os bagos se abrem (não saem todos no centro)');
  // Dois disparos seguidos da mesma arma: bagos diferentes (a semente avança); armas iguais repetem.
  const s1 = shooter();
  const s2 = shooter();
  const d1 = fireSpray(s1, aim()).pellets.map((p) => p.dir);
  assert.deepEqual(fireSpray(s2, aim()).pellets.map((p) => p.dir), d1);
  stepWeapon(s1.weapon, 1);
  assert.notDeepEqual(fireSpray(s1, aim()).pellets.map((p) => p.dir), d1);
});

test('cabeça: SPRAY_HEADSHOT_MULT (1,2) vezes o dano, contado por bago (não o HEADSHOT_MULT do Rifle)', () => {
  assert.equal(WEAPONS.SPRAY_HEADSHOT_MULT, 1.2);
  assert.equal(WEAPONS.HEADSHOT_MULT, 1.5, 'o Rifle continua com 1,5');
  const cfg = { ...WEAPONS, SPRAY_SPREAD_DEG: 1 }; // cone fino: todos os bagos na cabeça
  const t = { ...target(0, -3), headHeight: 0.35 };
  const r = fireSpray(shooter(), aim(FWD, undefined, 1.65), world([t]), cfg);
  assert.ok(r.pellets.every((p) => p.part === 'head'));
  assert.ok(near(r.damage, WEAPONS.SPRAY_PELLETS * WEAPONS.SPRAY_PELLET_DAMAGE * 1.2), `${r.damage}`);
  for (const p of r.pellets) assert.ok(near(p.damage, WEAPONS.SPRAY_PELLET_DAMAGE * 1.2), `bago: ${p.damage}`);
  assert.equal(r.pellets.filter((p) => p.part === 'head').length, WEAPONS.SPRAY_PELLETS);
  // Mudar o HEADSHOT_MULT (Rifle) não muda o Spray; mudar o SPRAY_HEADSHOT_MULT muda.
  const t2 = { ...target(0, -3), headHeight: 0.35 };
  const r2 = fireSpray(shooter(), aim(FWD, undefined, 1.65), world([t2]), { ...cfg, HEADSHOT_MULT: 3 });
  assert.ok(near(r2.damage, r.damage), `HEADSHOT_MULT mexeu no Spray: ${r2.damage}`);
  const t3 = { ...target(0, -3), headHeight: 0.35 };
  const r3 = fireSpray(shooter(), aim(FWD, undefined, 1.65), world([t3]), { ...cfg, SPRAY_HEADSHOT_MULT: 2 });
  assert.ok(near(r3.damage, WEAPONS.SPRAY_PELLETS * WEAPONS.SPRAY_PELLET_DAMAGE * 2), `${r3.damage}`);
});

test('painel F4: SPRAY_HEADSHOT_MULT fica no grupo Spray, com unidade "x"', () => {
  const spray = WEAPON_TUNING_GROUPS.find((g) => g.name === 'Spray');
  const item = spray.items.find(([k]) => k === 'SPRAY_HEADSHOT_MULT');
  assert.ok(item, 'falta no grupo Spray');
  assert.equal(item[2], 'x');
});

test('não machuca quem atira; parede na frente bloqueia; um evento de tiro por bago', () => {
  const s = shooter();
  s.player.health = 100;
  const wall = box(0, 2, -2, 6, 4, 0.5);
  const behind = target(0, -4);
  const r = fireSpray(s, aim(), { map: { boxes: [floor, wall] }, targets: [s.player, behind] });
  assert.equal(s.player.health, 100);
  assert.equal(behind.health, 1000, 'o alvo atrás da parede não leva dano');
  assert.ok(r.pellets.every((p) => p.hit === 'box'));
  assert.equal(s.player.events.filter((e) => e.type === 'shot' && e.weapon === 'spray').length, WEAPONS.SPRAY_PELLETS);
});

test('fireWeapon com o Spray e matar um alvo marca killed', () => {
  const t = target(0, -3, 30);
  const r = fireWeapon(shooter(), aim(), world([t]));
  assert.equal(r.fired, true);
  assert.equal(r.killed, true);
  assert.ok(t.health <= 0);
});

test('jogador local: tecla 2 escolhe o Spray, tecla 1 volta ao Rifle (com o tempo da troca, F2-08)', () => {
  const map = getMap('sandbox');
  const me = createLocalPlayer({ map });
  const k = (pressed, held = []) => ({ isDown: (a) => held.includes(a), pressed: (a) => pressed.includes(a) });
  me.step(k(['weapon2']), DT);
  assert.equal(me.weapon.id, 'spray');
  // F2-08: espera o tempo da troca (WEAPON_SWITCH_TIME) antes de atirar.
  for (let i = 0; i < 200 && me.weapon.switchTimer > 1e-9; i++) me.step(k([]), DT);
  const before = me.charge.value;
  me.step(k(['fire'], ['fire']), DT);
  assert.ok(near(me.charge.value, before - WEAPONS.SPRAY_COST, 1), `gastou o custo do Spray: ${before} -> ${me.charge.value}`);
  me.step(k(['weapon1']), DT);
  assert.equal(me.weapon.id, 'rifle');
});

/** Gerador sorteado com semente (para a varredura). */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('varredura: Spray para baixo (shotgun jump) + pulo e pulo duplo não sai do mapa (treino e Sandbox)', () => {
  const report = {};
  for (const [map, limit] of [[getMap('sandbox'), 29], [getMap('treino'), 100]]) {
    let maxY = 0;
    for (const s of map.spawns) {
      for (let k = 0; k < 8; k++) {
        const yaw = (k * Math.PI) / 4;
        for (const pitch of [-Math.PI / 2, -Math.PI / 3, -Math.PI / 4, 0]) {
          const p = createPlayer(s);
          const sh = { player: p, charge: createCharge(), weapon: createWeapon('spray') };
          for (let i = 0; i < 5 / DT; i++) {
            const jump = i === 1 || i === 50;
            stepPlayer(p, { ...emptyInput(), moveZ: 1, yaw, jump, jumpPressed: jump }, map, DT);
            stepWeapon(sh.weapon, DT);
            sh.charge.value = 100; // Carga sempre cheia: o pior caso (um disparo a cada intervalo)
            fireSpray(sh, aim(aimDir(yaw, pitch), p.pos, PLAYER.EYE_HEIGHT), { map });
            maxY = Math.max(maxY, p.pos.y);
            if (p.pos.y < -PLAYER.RESPAWN_FALL_DEPTH) break;
            assert.ok(Math.abs(p.pos.x) <= limit && Math.abs(p.pos.z) <= limit, `${map.id}: saiu em ${p.pos.x.toFixed(1)}, ${p.pos.z.toFixed(1)}`);
          }
        }
      }
    }
    report[map.id] = +maxY.toFixed(2);
    assert.ok(maxY < 20, `${map.id}: altura máxima ${maxY.toFixed(2)} m`);
  }
  console.log('Spray, varredura de saída (altura máxima dos pés, m):', JSON.stringify(report));
});

test('varredura de escalada com Spray nos mapas de verdade: ninguém sai do mapa', () => {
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
      const rand = rng(i + 7);
      let k0 = -1;
      let sh = null;
      const onStep = (p, k) => {
        if (k !== k0) {
          k0 = k;
          sh = { player: p, charge: createCharge(), weapon: createWeapon('spray', k + 1) };
        }
        updateCharge(sh.charge, p, DT);
        stepWeapon(sh.weapon, DT);
        if (rand() < 0.1) {
          const pitch = -Math.PI / 2 + rand() * (Math.PI / 2); // de reto para baixo até a horizontal
          fireSpray(sh, aim(aimDir(rand() * Math.PI * 2, pitch), p.pos, PLAYER.EYE_HEIGHT), { map });
        }
      };
      const shape = { map, area: { x0: s.x - 2, x1: s.x + 2, z0: s.z - 2, z1: s.z + 2 } };
      const r = searchClimb(shape, { tries: 20, seed: i + 1, startY: s.y ?? 0, limit, onStep });
      assert.equal(r.escapes, 0, `${map.id}: saiu do mapa a partir de ${JSON.stringify(s)}: ${JSON.stringify(shape.escapeLog)}`);
      best = Math.max(best, r.height);
    }
    report[map.id] = +best.toFixed(2);
  }
  console.log('Spray, varredura de escalada (altura máxima dos pés, m):', JSON.stringify(report));
});

test('números do Spray só em constants (congelados) e valores da ficha', () => {
  assert.ok(Object.isFrozen(WEAPONS));
  assert.equal(WEAPONS.SPRAY_COST, 20);
  assert.equal(WEAPONS.SPRAY_PELLETS, 8);
  assert.equal(WEAPONS.SPRAY_RANGE, 15);
  assert.ok(MOVE.WALK_SPEED < WEAPONS.DAMAGE_SPEED_FULL);
});
