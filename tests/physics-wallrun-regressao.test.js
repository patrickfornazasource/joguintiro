// Regressão da corrida na parede (teste do dono na F2, 28/11): "menos responsiva, difícil grudar".
// Duas causas, as duas cobertas aqui (cada teste falha no main de antes da correção):
// 1. O #39 baixou WALK_SPEED de 9 para 8 m/s, mas a velocidade mínima para correr na parede ficou
//    fixa em 6 m/s (escolhida na F1-12 para 9 m/s). Andando e chegando de lado na parede, a
//    velocidade ao longo dela ficava abaixo de 6 e não grudava. Agora é uma fração do andar.
// 2. O coice dos tiros (Rifle em rajada, Spray, Sniper, F2) freava a corrida abaixo do mínimo:
//    a regra de "velocidade baixa" derrubava da parede (e bloqueava a parede até tocar o chão),
//    mas o GDD (seção 3) diz que dá para atirar correndo na parede; só a Descarga cancela.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PHYSICS, PLAYER, MOVE, WEAPONS } from '../shared/constants.js';
import { box, BOX_TYPES as T } from '../shared/maps/format.js';
import { createPlayer, stepPlayer, emptyInput } from '../shared/physics/player.js';
import { wallrunMinSpeed } from '../shared/physics/wallrun.js';
import { createCharge } from '../shared/combat/charge.js';
import { createWeapon, stepWeapon, fireWeapon, fireDischarge, stepBurst, stepSniper, aimDir } from '../shared/combat/weapons.js';

const DT = PHYSICS.FIXED_DT;
const R = PLAYER.RADIUS;
const input = (over = {}) => ({ ...emptyInput(), ...over });
const has = (p, type) => p.events.some((e) => e.type === type);

// Chão em y = 0 e parede cinza alta com face em x = 0 (a parede fica em x > 0), longa em z.
const map = { id: 't', name: 't', spawns: [], boxes: [box(0, -0.5, 0, 400, 1, 400), box(0.5, 0, 0, 1, 40, 400, T.SOLID)] };
const deg = (d) => (d * Math.PI) / 180;

/**
 * Do chão, a `gap` m da parede, anda só com W olhando `angle` graus na direção da parede e pula
 * quando o corpo chega a `jumpAt` m dela. Devolve se grudou na parede e quanto tempo depois de
 * encostar nela (delay, s).
 */
function walkJumpAtAngle(angle, cfg = MOVE, { gap = 4, jumpAt = 0.5 } = {}) {
  const yaw = -deg(angle); // yaw 0 olha para -z; negativo gira para +x (a parede)
  const p = createPlayer({ x: -R - gap, y: 0, z: 150, yaw }, cfg);
  stepPlayer(p, input({ yaw }), map, DT, cfg);
  let jumped = false;
  let contact = null; // passo em que encostou na parede depois do pulo
  for (let i = 0; i < 4 / DT; i++) {
    const jump = !jumped && p.onGround && -(p.pos.x + R) <= jumpAt;
    if (jump) jumped = true;
    stepPlayer(p, input({ moveZ: 1, yaw, jump, jumpPressed: jump }), map, DT, cfg);
    if (jumped && contact === null && p.wall?.age === 0) contact = i;
    if (has(p, 'wallrunStart')) return { started: true, delay: (i - contact) * DT };
    if (jumped && !jump && p.onGround) break;
  }
  return { started: false };
}

test('velocidade mínima da corrida na parede acompanha a velocidade de andar (2/3 dela)', () => {
  assert.ok(Math.abs(wallrunMinSpeed() - (MOVE.WALK_SPEED * 2) / 3) < 1e-9, `${wallrunMinSpeed()}`);
  // Com o andar antigo (9 m/s), volta a ser os 6 m/s da F1-12.
  assert.ok(Math.abs(wallrunMinSpeed({ ...MOVE, WALK_SPEED: 9 }) - 6) < 1e-9);
});

test('andando só com W, chegando de lado na parede (até 45 graus), pular gruda assim que encosta', () => {
  // No main (mínimo fixo de 6 m/s), de 42 a 45 graus a velocidade ao longo da parede (8 x cos 45 =
  // 5,7 m/s) ficava abaixo do mínimo: o jogador escorregava encostado na parede por ~0,05 s, mais
  // baixo, até o controle no ar juntar velocidade. Agora gruda no passo seguinte ao toque.
  for (const angle of [10, 20, 30, 40, 42, 45]) {
    const r = walkJumpAtAngle(angle);
    assert.ok(r.started, `${angle} graus: não grudou`);
    assert.ok(r.delay <= DT + 1e-9, `${angle} graus: grudou ${r.delay.toFixed(3)} s depois de encostar`);
  }
  // De frente continua sem grudar.
  assert.equal(walkJumpAtAngle(90).started, false, '90 graus: de frente, não gruda');
});

test('mudar a velocidade de andar no painel F4 não quebra a entrada na parede', () => {
  // Andar mais devagar (6 m/s): chegando a 30 graus, a velocidade ao longo da parede é 5,2 m/s.
  // Com o mínimo fixo de 6 m/s, nunca grudava; com a fração, o mínimo vira 4 m/s.
  const slow = { ...MOVE, WALK_SPEED: 6 };
  assert.ok(walkJumpAtAngle(30, slow).started, 'andar a 6 m/s, 30 graus');
  // E com o andar antigo (9 m/s), igual a antes do #39.
  const old = { ...MOVE, WALK_SPEED: 9 };
  assert.ok(walkJumpAtAngle(45, old).started, 'andar a 9 m/s, 45 graus');
  assert.equal(walkJumpAtAngle(90, old).started, false, 'andar a 9 m/s, de frente');
});

/** No ar, já correndo na parede (face em x = 0) a `speed` m/s em -z, olhando para a frente. */
function running(speed) {
  const p = createPlayer({ x: -R - 0.05, y: 10, z: 150, yaw: 0 });
  p.vel = { x: 1, y: 0, z: -speed };
  for (let i = 0; i < 30 && !p.wallrun; i++) stepPlayer(p, input({ moveZ: 1 }), map, DT);
  assert.ok(p.wallrun, 'começou a correr na parede');
  return p;
}

/**
 * Corre na parede e atira com a arma `id` mirando `aimYaw` (0 = para a frente, na direção da
 * corrida), na mesma ordem do jogador local (física, depois a arma). Segura o botão `holdSeconds`.
 * Devolve se ainda corre na parede no fim, quantos tiros saíram e a menor velocidade ao longo dela.
 */
function shootWhileRunning(id, { speed = MOVE.WALK_SPEED, aimYaw = 0, holdSeconds = 0.6, total = 0.8 } = {}) {
  const p = running(speed);
  const shooter = { player: p, charge: createCharge(), weapon: createWeapon(id), projectiles: [] };
  const world = { map, targets: [] };
  let shots = 0;
  let minAlong = Infinity;
  let endedAt = null;
  for (let i = 0; i < total / DT; i++) {
    stepPlayer(p, input({ moveZ: 1, yaw: 0 }), map, DT);
    if (!p.wallrun && endedAt === null) endedAt = i * DT;
    stepWeapon(shooter.weapon, DT);
    const aim = { origin: { x: p.pos.x, y: p.pos.y + PLAYER.EYE_HEIGHT, z: p.pos.z }, dir: aimDir(aimYaw, 0) };
    for (const s of stepBurst(shooter, aim, world)) if (s.fired) shots++;
    if (id === 'sniper') {
      // Sniper: segura o botão o tempo de carga e solta (o tiro sai ao soltar).
      const s = stepSniper(shooter, i * DT < holdSeconds, aim, world, DT);
      if (s?.fired) shots++;
    } else if (i * DT < holdSeconds && shooter.weapon.cooldown <= 1e-9 && !(shooter.weapon.burst?.left > 0)) {
      const r = fireWeapon(shooter, aim, world);
      if (r.fired) shots++;
    }
    if (p.wallrun) minAlong = Math.min(minAlong, Math.abs(p.vel.z));
  }
  return { p, shots, minAlong, endedAt };
}

test('atirar com o Rifle (rajadas) correndo na parede na velocidade de andar não derruba', () => {
  // No main: a rajada tirava 3 m/s (8 -> 5, abaixo dos 6 m/s) e soltava da parede no 3º tiro.
  const r = shootWhileRunning('rifle', { holdSeconds: 0.6, total: 0.8 });
  assert.ok(r.shots >= WEAPONS.RIFLE_BURST_SHOTS + 1, `tiros: ${r.shots}`);
  assert.equal(r.endedAt, null, `soltou da parede em ${r.endedAt} s`);
  assert.ok(r.minAlong >= wallrunMinSpeed() - 1e-6, `velocidade ao longo da parede: ${r.minAlong.toFixed(2)}`);
});

test('Spray e Sniper (coice grande) correndo na parede: freiam, mas não derrubam', () => {
  for (const id of ['spray', 'sniper']) {
    const before = running(12);
    const v0 = Math.abs(before.vel.z);
    // A Sniper só atira ao soltar o botão depois do tempo de carga (o tiro sai no meio da corrida).
    const opts = id === 'sniper' ? { holdSeconds: WEAPONS.SNIPER_CHARGE_TIME + 0.02, total: WEAPONS.SNIPER_CHARGE_TIME + 0.3 } : { holdSeconds: 0.05, total: 0.4 };
    const r = shootWhileRunning(id, { speed: 12, ...opts });
    assert.ok(r.shots >= 1, `${id}: tiros ${r.shots}`);
    assert.equal(r.endedAt, null, `${id}: soltou da parede em ${r.endedAt} s`);
    if (id === 'spray') assert.ok(r.minAlong < v0 - 1, `${id}: o coice ainda freia (${r.minAlong.toFixed(2)} de ${v0.toFixed(2)})`);
  }
});

test('o coice continua sendo motor na parede: atirar para trás acelera', () => {
  const r = shootWhileRunning('spray', { speed: 9, aimYaw: Math.PI, holdSeconds: 0.05, total: 0.1 });
  assert.equal(r.endedAt, null);
  assert.ok(Math.abs(r.p.vel.z) > 9 + WEAPONS.SPRAY_RECOIL * 0.5, `velocidade: ${Math.abs(r.p.vel.z).toFixed(2)}`);
});

test('a Descarga continua cancelando a corrida na parede', () => {
  const p = running(10);
  const shooter = { player: p, charge: createCharge(), weapon: createWeapon('rifle') };
  const aim = { origin: { x: p.pos.x, y: p.pos.y + PLAYER.EYE_HEIGHT, z: p.pos.z }, dir: aimDir(0, 0) };
  const d = fireDischarge(shooter, aim, { map, targets: [] });
  assert.ok(d.fired);
  assert.equal(p.wallrun, null);
});
