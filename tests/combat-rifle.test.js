// F2-02: Rifle Cinético (GDD seções 3 e 6).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, MOVE, PHYSICS, PLAYER, TARGETS } from '../shared/constants.js';
import { createTarget } from '../shared/combat/targets.js';
import { box } from '../shared/maps/format.js';
import { createPlayer, stepPlayer, emptyInput } from '../shared/physics/player.js';
import { createCharge } from '../shared/combat/charge.js';
import { castRay, rayBox } from '../shared/combat/hitscan.js';
import { createWeapon, stepWeapon, fireWeapon, fireRifle, stepBurst, burstActive, cancelBurst, speedDamageMultiplier, rifleDamage, aimDir } from '../shared/combat/weapons.js';
import { createLocalPlayer } from '../src/player/localPlayer.js';
import { getMap } from '../shared/maps/index.js';

const DT = PHYSICS.FIXED_DT;
const floor = box(0, -0.5, 0, 400, 1, 400);
const FWD = { x: 0, y: 0, z: -1 }; // mira para -z
/** Alvo simples (corpo do tamanho do jogador), com vida. */
const target = (x, z, health = 100) => ({ pos: { x, y: 0, z }, height: PLAYER.HEIGHT, radius: PLAYER.RADIUS, health });

function shooter({ speed = 0, charge = 100 } = {}) {
  const player = createPlayer({ x: 0, y: 0, z: 0 });
  player.vel = { x: 0, y: 0, z: -speed };
  const c = createCharge();
  c.value = charge;
  return { player, charge: c, weapon: createWeapon('rifle') };
}
const aim = (dir = FWD) => ({ origin: { x: 0, y: PLAYER.EYE_HEIGHT, z: 0 }, dir });

test('raio: acerta a caixa certa e devolve a distância', () => {
  const b = box(0, 1, -10, 2, 2, 2); // face em z = -9
  assert.ok(Math.abs(rayBox({ x: 0, y: 1, z: 0 }, FWD, b, 100) - 9) < 1e-9);
  assert.equal(rayBox({ x: 5, y: 1, z: 0 }, FWD, b, 100), null, 'passa ao lado');
  assert.equal(rayBox({ x: 0, y: 1, z: 0 }, FWD, b, 5), null, 'fora do alcance');
});

test('acerta a primeira coisa no caminho: parede na frente do alvo bloqueia o tiro', () => {
  const s = shooter();
  const t = target(0, -20);
  const wall = box(0, 2, -10, 6, 4, 0.5);
  const r1 = fireRifle(s, aim(), { map: { boxes: [floor, wall] }, targets: [t] });
  assert.equal(r1.hit, 'box');
  assert.equal(t.health, 100, 'o alvo atrás da parede não leva dano');
  assert.ok(Math.abs(r1.point.z - -9.75) < 1e-9, `parou na parede: ${r1.point.z}`);
  const s2 = shooter();
  const r2 = fireRifle(s2, aim(), { map: { boxes: [floor] }, targets: [t] });
  assert.equal(r2.hit, 'target');
  assert.equal(t.health, 100 - WEAPONS.RIFLE_DAMAGE, 'sem parede, acerta o alvo');
  // O alvo mais perto leva o tiro; o de trás não.
  const near = target(0, -8);
  const far = target(0, -16);
  fireRifle(shooter(), aim(), { map: { boxes: [floor] }, targets: [far, near] });
  assert.equal(near.health, 100 - WEAPONS.RIFLE_DAMAGE);
  assert.equal(far.health, 100);
});

/**
 * Roda `seconds` de simulação da arma (sem física): a cada passo, os tiros da rajada que chegaram
 * na hora e, se `hold(i)`, tenta começar outra rajada. Devolve os passos em que cada tiro saiu.
 * `aimAt(i)` e `before(i)` deixam mudar a mira e a velocidade a cada passo.
 */
function run(s, seconds, { hold = () => false, aimAt = () => aim(), world = {}, before = () => {} } = {}) {
  const shotsAt = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    before(i);
    stepWeapon(s.weapon, DT);
    for (const r of stepBurst(s, aimAt(i), world)) if (r.fired) shotsAt.push(i);
    if (hold(i) && fireWeapon(s, aimAt(i), world).fired) shotsAt.push(i);
  }
  return shotsAt;
}

test('rajada: um clique dá RIFLE_BURST_SHOTS (3) tiros, espaçados RIFLE_BURST_SPACING', () => {
  assert.equal(WEAPONS.RIFLE_BURST_SHOTS, 3);
  const s = shooter();
  const t = target(0, -20, 1000);
  const shotsAt = run(s, 1, { hold: (i) => i === 0, world: { targets: [t] } });
  assert.equal(shotsAt.length, 3, `tiros: ${shotsAt}`);
  for (let k = 1; k < shotsAt.length; k++) {
    const gap = (shotsAt[k] - shotsAt[k - 1]) * DT;
    assert.ok(Math.abs(gap - WEAPONS.RIFLE_BURST_SPACING) <= DT + 1e-9, `intervalo ${gap.toFixed(3)} s`);
  }
  assert.ok(Math.abs(1000 - t.health - 3 * WEAPONS.RIFLE_DAMAGE) < 1e-9, 'os 3 tiros acertam');
  const shots = s.player.events.filter((e) => e.type === 'shot');
  assert.deepEqual(shots.map((e) => e.burstIndex), [1, 2, 3]);
});

test('rajada: a Carga da rajada inteira (RIFLE_BURST_COST) sai uma vez, no primeiro tiro', () => {
  const s = shooter({ charge: 25 });
  assert.equal(fireRifle(s, aim()).fired, true);
  assert.equal(s.charge.value, 25 - WEAPONS.RIFLE_BURST_COST, 'pagou a rajada no primeiro tiro');
  run(s, 0.3);
  assert.equal(s.player.events.filter((e) => e.type === 'shot').length, 3);
  assert.equal(s.charge.value, 25 - WEAPONS.RIFLE_BURST_COST, 'os outros 2 tiros não gastam');
});

test('rajada: sem Carga para a rajada inteira não atira nada (evento dryFire)', () => {
  const poor = shooter({ charge: WEAPONS.RIFLE_BURST_COST - 1 });
  const r = fireRifle(poor, aim());
  assert.equal(r.fired, false);
  assert.equal(r.reason, 'noCharge');
  run(poor, 0.5);
  assert.equal(poor.charge.value, WEAPONS.RIFLE_BURST_COST - 1, 'não gastou nada');
  assert.ok(poor.player.events.some((e) => e.type === 'dryFire'));
  assert.ok(!poor.player.events.some((e) => e.type === 'shot'), 'nem meia rajada');
  const exact = shooter({ charge: WEAPONS.RIFLE_BURST_COST });
  assert.equal(fireRifle(exact, aim()).fired, true, 'com a Carga exata, atira');
});

test('espera entre rajadas: RIFLE_BURST_INTERVAL contada do primeiro tiro; segurar repete', () => {
  const s = shooter();
  assert.equal(fireRifle(s, aim()).fired, true);
  assert.equal(fireRifle(s, aim()).reason, 'cooldown', 'logo em seguida, espera');
  const s2 = shooter();
  // Segurando 1,2 s: rajadas em 0, 0,45 e 0,90 s (a próxima seria em 1,35 s) = 9 tiros.
  const shotsAt = run(s2, 1.2, { hold: () => true });
  assert.equal(shotsAt.length, 9, `tiros: ${shotsAt}`);
  const starts = shotsAt.filter((_, k) => k % 3 === 0);
  for (let k = 1; k < starts.length; k++) {
    const gap = (starts[k] - starts[k - 1]) * DT;
    assert.ok(gap >= WEAPONS.RIFLE_BURST_INTERVAL - 1e-9 && gap <= WEAPONS.RIFLE_BURST_INTERVAL + DT + 1e-9, `entre rajadas: ${gap.toFixed(3)} s`);
  }
  assert.ok(Math.abs(s2.charge.value - (100 - 3 * WEAPONS.RIFLE_BURST_COST)) < 1e-9, `Carga: ${s2.charge.value}`);
});

test('cada tiro da rajada usa a velocidade e a mira do momento dele', () => {
  const s = shooter({ speed: 0 });
  const t = target(0, -20, 1000);
  const side = target(20, 0, 1000);
  const damages = [];
  run(s, 0.3, {
    hold: (i) => i === 0,
    // Acelera depois do primeiro tiro: o 2º e o 3º saem a 30 m/s (3 vezes).
    before: (i) => { if (i === 1) s.player.vel = { x: 0, y: 0, z: -30 }; },
    // O 3º tiro mira para o lado (+x).
    aimAt: (i) => (i >= 9 ? aim({ x: 1, y: 0, z: 0 }) : aim()),
    world: { targets: [t, side] },
  });
  for (const e of s.player.events) if (e.type === 'shot') damages.push(e.damage);
  assert.equal(damages.length, 3);
  assert.equal(damages[0], WEAPONS.RIFLE_DAMAGE, '1º parado');
  assert.ok(Math.abs(damages[1] - 3 * WEAPONS.RIFLE_DAMAGE) < 1e-9, `2º a 30 m/s: ${damages[1]}`);
  assert.ok(1000 - side.health > 0, 'o 3º foi para onde a mira estava naquele momento');
  // A 45 m/s (teto de velocidade) cada tiro continua 3 vezes.
  const fast = shooter({ speed: 45 });
  const t2 = target(0, -20, 1000);
  run(fast, 0.3, { hold: (i) => i === 0, world: { targets: [t2] }, before: () => { fast.player.vel = { x: 0, y: 0, z: -45 }; } });
  assert.ok(Math.abs(1000 - t2.health - 3 * 3 * WEAPONS.RIFLE_DAMAGE) < 1e-9, `a 45 m/s: ${1000 - t2.health}`);
});

test('acerto na cabeça: cada tiro da rajada dá HEADSHOT_MULT (1,5) vezes', () => {
  assert.equal(WEAPONS.HEADSHOT_MULT, 1.5);
  const head = createTarget({ area: { minX: 0, maxX: 0, minZ: -20, maxZ: -20, y: 0 }, seed: 1 });
  const s = shooter();
  const headAim = { origin: { x: 0, y: PLAYER.HEIGHT - TARGETS.TARGET_HEAD_HEIGHT / 2, z: 0 }, dir: FWD };
  run(s, 0.3, { hold: (i) => i === 0, aimAt: () => headAim, world: { targets: [head] } });
  const shots = s.player.events.filter((e) => e.type === 'shot');
  assert.equal(shots.length, 3);
  for (const e of shots) {
    assert.equal(e.part, 'head');
    assert.ok(Math.abs(e.damage - 1.5 * WEAPONS.RIFLE_DAMAGE) < 1e-9, `dano: ${e.damage}`);
  }
});

test('trocar de arma (ou cancelar) no meio da rajada corta os tiros que faltam; a Carga não volta', () => {
  const s = shooter();
  assert.equal(fireRifle(s, aim()).fired, true);
  s.weapon.id = 'spray'; // como a troca de arma (F2-08) faria
  run(s, 0.3);
  assert.equal(s.player.events.filter((e) => e.type === 'shot').length, 1, 'só o primeiro tiro');
  assert.equal(burstActive(s.weapon), false);
  assert.equal(s.charge.value, 100 - WEAPONS.RIFLE_BURST_COST, 'a Carga gasta não volta');
  const s2 = shooter();
  fireRifle(s2, aim());
  cancelBurst(s2.weapon); // morrer ou renascer (F2-09)
  run(s2, 0.3);
  assert.equal(s2.player.events.filter((e) => e.type === 'shot').length, 1);
});

test('rajada: coice em cada tiro, só na horizontal', () => {
  const s = shooter();
  s.player.vel = { x: 0, y: -3, z: 0 };
  run(s, 0.3, { hold: (i) => i === 0, aimAt: () => aim(aimDir(0, -0.5)) });
  const d = aimDir(0, -0.5);
  assert.ok(Math.abs(s.player.vel.z - -d.z * 3 * WEAPONS.RIFLE_RECOIL) < 1e-9, `3 empurrões para trás: ${s.player.vel.z}`);
  assert.equal(s.player.vel.y, -3, 'não mudou a vertical');
});

test('dano pela velocidade: 1x até andar, sobe em linha reta, 3x em 30 m/s e TRAVA acima (45 m/s = 3x)', () => {
  const m = (v) => speedDamageMultiplier(v, WEAPONS.RIFLE_SPEED_MULT_MAX);
  assert.equal(m(0), 1);
  assert.equal(m(MOVE.WALK_SPEED), 1, 'na velocidade de andar');
  const at20 = 1 + (WEAPONS.RIFLE_SPEED_MULT_MAX - 1) * ((20 - MOVE.WALK_SPEED) / (WEAPONS.DAMAGE_SPEED_FULL - MOVE.WALK_SPEED));
  assert.ok(Math.abs(m(20) - at20) < 1e-9, `a 20 m/s: ${m(20)}`);
  assert.equal(m(30), 3, 'a 30 m/s');
  assert.equal(m(45), 3, 'a 45 m/s (teto de velocidade): continua 3x');
  assert.equal(m(MOVE.MAX_SPEED), 3);
  assert.equal(rifleDamage(0), WEAPONS.RIFLE_DAMAGE);
  assert.equal(rifleDamage(45), 3 * WEAPONS.RIFLE_DAMAGE);
});

test('o dano é o da velocidade no momento do disparo: parado menor que a 25 m/s', () => {
  const slow = target(0, -20);
  const fast = target(0, -20);
  fireRifle(shooter({ speed: 0 }), aim(), { targets: [slow] });
  fireRifle(shooter({ speed: 25 }), aim(), { targets: [fast] });
  const dSlow = 100 - slow.health;
  const dFast = 100 - fast.health;
  assert.equal(dSlow, WEAPONS.RIFLE_DAMAGE);
  assert.ok(dFast > 2 * dSlow, `a 25 m/s: ${dFast}`);
  // Só a horizontal conta: cair rápido não aumenta o dano.
  const falling = shooter();
  falling.player.vel = { x: 0, y: -40, z: 0 };
  const t = target(0, -20);
  fireRifle(falling, aim(), { targets: [t] });
  assert.equal(100 - t.health, WEAPONS.RIFLE_DAMAGE);
});

test('coice: empurra na direção oposta à mira (pequeno), sem passar do limite de velocidade', () => {
  const s = shooter();
  fireRifle(s, aim(FWD));
  assert.ok(Math.abs(s.player.vel.z - WEAPONS.RIFLE_RECOIL) < 1e-9, `para trás (+z): ${s.player.vel.z}`);
  const side = shooter();
  fireRifle(side, aim({ x: 1, y: 0, z: 0 }));
  assert.ok(Math.abs(side.player.vel.x + WEAPONS.RIFLE_RECOIL) < 1e-9, 'mirando para +x, vai para -x');
  const fast = shooter();
  fast.player.vel = { x: 0, y: 0, z: MOVE.MAX_SPEED }; // já no teto, indo para +z (para trás)
  fireRifle(fast, aim(FWD));
  assert.ok(Math.hypot(fast.player.vel.x, fast.player.vel.z) <= MOVE.MAX_SPEED + 1e-9);
});

test('coice para cima: NEUTRO até a decisão do dono (limite vertical de impulsos de arma)', () => {
  // A ficha pede "atirar para baixo no ar sobe". Isso depende da dúvida 14 (limite vertical),
  // ainda sem resposta: por enquanto o coice só empurra na horizontal (RECOIL_VERTICAL_SCALE = 0).
  assert.equal(WEAPONS.RECOIL_VERTICAL_SCALE, 0);
  const s = shooter();
  s.player.vel = { x: 0, y: -3, z: 0 };
  fireRifle(s, aim(aimDir(0, -Math.PI / 2 + 0.01))); // quase reto para baixo
  assert.equal(s.player.vel.y, -3, 'não mudou a vertical');
  // Com a parte vertical ligada (como seria com a decisão), mirar para baixo empurra para cima.
  const on = shooter();
  fireRifle(on, aim({ x: 0, y: -1, z: 0 }), {}, { ...WEAPONS, RECOIL_VERTICAL_SCALE: 1 });
  assert.ok(Math.abs(on.player.vel.y - WEAPONS.RIFLE_RECOIL) < 1e-9);
});

test('direção da mira: yaw 0 olha para -z; pitch para cima sobe; comprimento 1', () => {
  const d = aimDir(0, 0);
  assert.ok(Math.abs(d.z + 1) < 1e-12 && Math.abs(d.x) < 1e-12);
  const up = aimDir(0.7, 0.4);
  assert.ok(Math.abs(Math.hypot(up.x, up.y, up.z) - 1) < 1e-12);
  assert.ok(up.y > 0);
});

test('não acerta em si mesmo; o raio vai até o alcance e para', () => {
  const s = shooter();
  const r = fireRifle(s, aim(), { targets: [s.player] });
  assert.equal(r.hit, 'none');
  assert.ok(Math.abs(Math.hypot(r.point.x, r.point.y - PLAYER.EYE_HEIGHT, r.point.z) - WEAPONS.RIFLE_RANGE) < 1e-9);
});

test('jogador local: segurar o botão repete a rajada, gasta Carga e o painel F4 muda o dano ao vivo', () => {
  const weaponsCfg = { ...WEAPONS };
  const t = target(0, 0, 1000); // posto 6 m à frente de quem nasce (logo abaixo)
  const me = createLocalPlayer({ map: getMap('sandbox'), weaponsCfg, targets: [t] });
  t.pos = { x: me.player.pos.x, y: 0, z: me.player.pos.z - 6 };
  const keys = (pressed, down = true) => ({ isDown: (a) => a === 'fire' && down, pressed: (a) => a === 'fire' && pressed });
  let shots = 0;
  for (let i = 0; i < Math.round(1.2 / DT); i++) {
    me.step(keys(i === 0), DT);
    shots += me.player.events.filter((e) => e.type === 'shot').length;
  }
  assert.equal(shots, 9, 'segurando 1,2 s: 3 rajadas de 3 tiros');
  assert.ok(Math.abs(1000 - t.health - 9 * WEAPONS.RIFLE_DAMAGE) < 1e-9, `dano: ${1000 - t.health}`);
  assert.ok(me.charge.value < 100 - 2 * WEAPONS.RIFLE_BURST_COST, `Carga gasta: ${me.charge.value}`);
  weaponsCfg.RIFLE_DAMAGE = 50; // como o painel F4 faria
  const before = t.health;
  // Segura até a próxima rajada começar e solta: ela termina sozinha (já foi paga).
  for (let i = 0; i < 1 / DT; i++) {
    me.step(keys(false, true), DT);
    if (me.player.events.some((e) => e.type === 'shot')) break;
  }
  for (let i = 0; i < 0.5 / DT; i++) me.step(keys(false, false), DT);
  assert.equal(before - t.health, 3 * 50, 'rajada inteira com o dano novo, mesmo soltando o botão');
});

test('jogador local: um clique rápido (aperta e solta) dá a rajada inteira de 3 tiros', () => {
  const me = createLocalPlayer({ map: getMap('sandbox') });
  let shots = 0;
  for (let i = 0; i < 0.6 / DT; i++) {
    me.step({ isDown: (a) => a === 'fire' && i === 0, pressed: (a) => a === 'fire' && i === 0 }, DT);
    shots += me.player.events.filter((e) => e.type === 'shot').length;
  }
  assert.equal(shots, 3);
  // Pagou uma rajada só (a Carga enche um pouco parado nesse tempo).
  const spent = 100 - me.charge.value;
  assert.ok(spent > WEAPONS.RIFLE_BURST_COST - 3 && spent < 2 * WEAPONS.RIFLE_BURST_COST, `Carga gasta: ${spent}`);
});

test('jogador local: sem Carga, segurar o botão não atira e o aviso (dryFire) sai só no aperto', () => {
  const me = createLocalPlayer({ map: getMap('sandbox') });
  me.charge.value = 0;
  let dry = 0;
  let shots = 0;
  for (let i = 0; i < 0.5 / DT; i++) {
    me.step({ isDown: (a) => a === 'fire', pressed: (a) => a === 'fire' && i === 0 }, DT);
    dry += me.player.events.filter((e) => e.type === 'dryFire').length;
    shots += me.player.events.filter((e) => e.type === 'shot').length;
  }
  assert.equal(shots, 0);
  assert.equal(dry, 1);
});

test('coice horizontal não deixa sair do mapa: atirar para trás e para os lados no ar, nos dois mapas', () => {
  // Varredura de brechas: pular, pulo duplo e atirar sem parar em várias direções (o coice soma
  // velocidade horizontal). Com o coice só horizontal, a altura não muda e ninguém sai do mapa.
  for (const [map, limit] of [[getMap('sandbox'), 29], [getMap('treino'), 100]]) {
    let maxY = 0;
    for (const s of map.spawns) {
      for (let k = 0; k < 8; k++) {
        const yaw = (k * Math.PI) / 4;
        const p = createPlayer(s);
        const sh = { player: p, charge: createCharge(), weapon: createWeapon('rifle') };
        sh.charge.value = 1e9; // munição sem fim para procurar a brecha
        for (let i = 0; i < 4 / DT; i++) {
          const jump = i === 1 || i === 40;
          stepPlayer(p, { ...emptyInput(), moveZ: 1, yaw, jump, jumpPressed: jump }, map, DT);
          stepWeapon(sh.weapon, DT);
          fireRifle(sh, { origin: { x: p.pos.x, y: p.pos.y + 1.6, z: p.pos.z }, dir: aimDir(yaw + Math.PI, -0.6) }, { map });
          maxY = Math.max(maxY, p.pos.y);
          assert.ok(Math.abs(p.pos.x) <= limit && Math.abs(p.pos.z) <= limit, `${map.id}: saiu em ${p.pos.x}, ${p.pos.z}`);
        }
      }
    }
    assert.ok(maxY < 12, `${map.id}: altura máxima ${maxY.toFixed(2)} m`);
  }
});

// Decisão do dono antes do Teste humano #4: RIFLE_DAMAGE de 12 para 18 (matar mais rápido).
// Tiros para matar quem está com a vida cheia (PLAYER.MAX_HEALTH), pela regra de verdade
// (rifleDamage: dano base vezes o multiplicador da velocidade; cabeça vezes HEADSHOT_MULT).
test('tiros do Rifle para matar com a vida cheia: parado 6 (2 rajadas), cabeça parado 4, a 30 m/s 2', () => {
  assert.equal(WEAPONS.RIFLE_DAMAGE, 18);
  assert.equal(PLAYER.MAX_HEALTH, 100);
  const toKill = (damage) => Math.ceil(PLAYER.MAX_HEALTH / damage - 1e-9);
  assert.equal(rifleDamage(0), 18, 'parado: 18 por tiro');
  assert.equal(toKill(rifleDamage(0)), 6, 'parado');
  assert.equal(toKill(rifleDamage(0)) / WEAPONS.RIFLE_BURST_SHOTS, 2, 'parado: 2 rajadas');
  assert.equal(toKill(rifleDamage(MOVE.WALK_SPEED)), 6, 'andando (sem bônus de velocidade)');
  assert.ok(Math.abs(rifleDamage(0) * WEAPONS.HEADSHOT_MULT - 27) < 1e-9, 'cabeça parado: 27 por tiro');
  assert.equal(toKill(rifleDamage(0) * WEAPONS.HEADSHOT_MULT), 4, 'cabeça parado');
  assert.ok(Math.abs(rifleDamage(30) - 54) < 1e-9, 'a 30 m/s: 54 por tiro (x3)');
  assert.equal(toKill(rifleDamage(30)), 2, 'a 30 m/s');
});
