// F3-05: tiros e dano pela rede. O servidor confere cada pedido (shared/net/hitValidation.js) e
// decide a vida, as mortes e o renascimento (server/match.js). Sem rede: tudo com relógio de teste.
// Cada teste diz no nome a regra; desfazer a regra faz o teste falhar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NET, WEAPONS, MOVE, PLAYER, TARGETS, HEALTH, PHYSICS } from '../shared/constants.js';
import { box } from '../shared/maps/format.js';
import { rifleDamage, sprayPelletDamage, aimDir, dischargeHits } from '../shared/combat/weapons.js';
import { createCan, stepProjectile, canExplosionHits } from '../shared/combat/projectiles.js';
import { MSG, decodeCombatMessage } from '../shared/net/protocol.js';
import { createMatch } from '../server/match.js';
import { validateHit, validateCan, validateDischarge, checkClock, REJECT } from '../shared/net/hitValidation.js';

const floor = box(0, -0.5, 0, 400, 1, 400);
const MAP = { id: 'teste', boxes: [floor], spawns: [{ x: 0, y: 0, z: 0, yaw: 0 }] };
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

/** Estado de jogador como o servidor guarda (pés, velocidade). */
const st = (x, z, { vx = 0, vz = 0, vy = 0, low = false, y = 0 } = {}) => ({ pos: { x, y, z }, vel: { x: vx, y: vy, z: vz }, yaw: 0, pitch: 0, low, dead: false });

/** Contexto do servidor: atirador p1 em (0, 0) e alvo p2 em (0, -z). */
function ctx({ shooter = st(0, 0), target = st(0, -10), health = 100, alive = true, fire = null, clock = null, map = MAP, now = 100, lastDischarge = null } = {}) {
  return {
    shooter: { id: 'p1', state: shooter, alive: true, fire, clock, lastDischarge },
    targets: new Map([['p2', { state: target, alive, health }]]),
    map,
    now,
  };
}
const EYE = { x: 0, y: PLAYER.EYE_HEIGHT, z: 0 };
/** Distância do olho até a frente da caixa de um alvo em (0, -z). */
const face = (z) => z - PLAYER.RADIUS;

/** Pedido de Rifle (ou outra arma) mirando reto para -z e acertando o corpo de p2. */
function req({ weapon = 'rifle', ct = 10, speed = 0, burst = 1, z = 10, part = 'body', dist = face(z), origin = EYE, hits, extra = {} } = {}) {
  return { weapon, ct, origin, yaw: 0, pitch: 0, speed, burst, hits: hits ?? [{ targetId: 'p2', part, dist }], ...extra };
}

/**
 * Atira e guarda o estado novo de cadência e relógio no contexto (como o servidor faz). Com
 * `sync`, o relógio do servidor anda junto com o do cliente (rede sem atraso).
 */
function fire(c, r, sync = true) {
  if (sync) c.now = 90 + r.ct;
  const out = validateHit(r, c);
  if (out.ok) {
    c.shooter.fire = out.fire;
    c.shooter.clock = out.clock;
  }
  return out;
}

test('1. acerto válido do Rifle: o dano é o do servidor (rifleDamage), nunca um número do cliente', () => {
  const out = validateHit(req({ speed: 8, extra: { damage: 999, dano: 999 } }), ctx({ shooter: st(0, 0, { vz: -8 }) }));
  assert.ok(out.ok);
  assert.equal(out.hits.length, 1);
  assert.ok(near(out.hits[0].damage, rifleDamage(8)), `dano ${out.hits[0].damage}`);
  assert.equal(out.hits[0].part, 'body');
});

test('2. cadência: dois disparos de Rifle a 0,3 s, o segundo é recusado; a 0,41 s passa (folga 0,05)', () => {
  const c = ctx();
  assert.ok(fire(c, req({ ct: 10 })).ok);
  const fast = fire(c, req({ ct: 10.3 }));
  assert.equal(fast.ok, false);
  assert.equal(fast.reason, REJECT.CADENCE);
  assert.ok(fire(c, req({ ct: 10 + WEAPONS.RIFLE_BURST_INTERVAL - NET.FIRE_INTERVAL_SLACK + 0.01 })).ok);
  // Sem folga: 0,41 s ainda seria cedo demais.
  const c2 = ctx();
  const strict = { net: { ...NET, FIRE_INTERVAL_SLACK: 0 } };
  c2.shooter.fire = validateHit(req({ ct: 10 }), c2, strict).fire;
  assert.equal(validateHit(req({ ct: 10.41 }), c2, strict).reason, REJECT.CADENCE);
});

test('3. rajada: tiros 2 e 3 a 0,08 s passam; um quarto tiro é recusado; tiro 2 sem o 1 é recusado', () => {
  const c = ctx();
  const sp = WEAPONS.RIFLE_BURST_SPACING;
  assert.ok(fire(c, req({ ct: 10, burst: 1 })).ok);
  assert.ok(fire(c, req({ ct: 10 + sp, burst: 2 })).ok);
  assert.ok(fire(c, req({ ct: 10 + 2 * sp, burst: 3 })).ok);
  assert.equal(fire(c, req({ ct: 10 + 3 * sp, burst: 4 })).reason, REJECT.CADENCE, 'quarto tiro');
  const c2 = ctx();
  assert.equal(fire(c2, req({ ct: 10, burst: 2 })).reason, REJECT.CADENCE, 'tiro 2 sem tiro 1');
  const c3 = ctx();
  fire(c3, req({ ct: 10, burst: 1 }));
  assert.equal(fire(c3, req({ ct: 10.01, burst: 2 })).reason, REJECT.CADENCE, 'tiro 2 cedo demais');
  assert.equal(fire(c3, req({ ct: 10 + sp, burst: 3 })).reason, REJECT.CADENCE, 'pulou o tiro 2');
});

test('4. cooldown único: Sniper, troca para o Rifle e tiro 0,3 s depois é recusado; depois de 1,2 s passa', () => {
  const c = ctx();
  assert.ok(fire(c, req({ weapon: 'sniper', ct: 10 })).ok);
  assert.equal(fire(c, req({ weapon: 'rifle', ct: 10.3 })).reason, REJECT.CADENCE);
  assert.ok(fire(c, req({ weapon: 'rifle', ct: 10 + WEAPONS.SNIPER_FIRE_INTERVAL })).ok);
  // Troca de arma: depois do intervalo do Spray, trocar para o Rifle ainda exige a troca desde o último tiro.
  const c2 = ctx();
  fire(c2, req({ weapon: 'spray', ct: 10, z: 3 }));
  const ok = fire(c2, req({ weapon: 'spray', ct: 10 + WEAPONS.SPRAY_FIRE_INTERVAL, z: 3 }));
  assert.ok(ok.ok, 'mesma arma, depois do intervalo');
  const tooSoon = fire(c2, req({ weapon: 'rifle', ct: 10 + WEAPONS.SPRAY_FIRE_INTERVAL + 0.05 }));
  assert.equal(tooSoon.reason, REJECT.CADENCE, 'Spray -> Rifle sem o tempo da troca');
});

test('5. relógio do cliente adiantado mais que CLIENT_CLOCK_SLACK é recusado', () => {
  const c = ctx({ now: 100 });
  assert.ok(fire(c, req({ ct: 10 }), false).ok);
  c.now = 101; // 1 s depois no servidor
  assert.equal(fire(c, req({ ct: 11 + NET.CLIENT_CLOCK_SLACK + 0.05 }), false).reason, REJECT.CLOCK);
  assert.ok(fire(c, req({ ct: 11 + NET.CLIENT_CLOCK_SLACK - 0.05 }), false).ok);
  // Cliente que ficou para trás não junta "tempo guardado": a base anda com ele.
  const k = checkClock({ ct0: 0, t0: 0 }, 1, 10);
  assert.ok(k.ok);
  assert.equal(checkClock(k.clock, 1 + 5, 10.1).ok, false, 'não pode gastar os 9 s parados de uma vez');
});

test('6. distância: Spray a 16 m (alcance 15) é recusado; ponto do acerto longe do alvo do servidor é recusado', () => {
  const far = validateHit(req({ weapon: 'spray', z: 17, dist: 16, hits: [{ targetId: 'p2', part: 'body', dist: 16, yaw: 0, pitch: 0 }] }), ctx({ target: st(0, -17) }));
  assert.ok(far.ok);
  assert.deepEqual(far.discarded, [REJECT.RANGE]);
  assert.equal(far.hits.length, 0);
  // Cliente diz que acertou a 10 m, mas no servidor o alvo está 5 m para o lado.
  const off = validateHit(req({ z: 10 }), ctx({ target: st(5 + 3 + PLAYER.RADIUS + 0.5, -10) }));
  assert.deepEqual(off.discarded, [REJECT.RANGE]);
  // A folga cresce com a velocidade do alvo (D3): o mesmo desvio com o alvo correndo passa.
  const fast = validateHit(req({ z: 10 }), ctx({ target: st(5 + 3 + PLAYER.RADIUS + 0.5, -10, { vx: 40 }) }));
  assert.equal(fast.hits.length, 1);
});

test('7. origem do tiro a 10 m do último estado de quem atira é recusada', () => {
  const out = validateHit(req({ origin: { x: 10, y: PLAYER.EYE_HEIGHT, z: 0 } }), ctx());
  assert.equal(out.ok, false);
  assert.equal(out.reason, REJECT.ORIGIN);
  assert.ok(validateHit(req({ origin: { x: 1, y: PLAYER.EYE_HEIGHT, z: 0 } }), ctx()).ok, 'dentro da folga');
});

test('8. velocidade exagerada é limitada: 45 informado com estado a 10 m/s dá rifleDamage(12); acima de MAX_SPEED também', () => {
  const out = validateHit(req({ speed: 45 }), ctx({ shooter: st(0, 0, { vz: -10 }) }));
  assert.ok(near(out.hits[0].damage, rifleDamage(10 + NET.SPEED_SLACK)), `dano ${out.hits[0].damage}`);
  assert.ok(out.limited > 0);
  const over = validateHit(req({ speed: 999 }), ctx({ shooter: st(0, 0, { vz: -MOVE.MAX_SPEED }) }));
  assert.ok(near(over.hits[0].damage, rifleDamage(MOVE.MAX_SPEED)));
});

test('9. Spray dizendo "de perto" com o alvo a 10 m no servidor não leva o dano cheio (recusado)', () => {
  const r = req({ weapon: 'spray', hits: [{ targetId: 'p2', part: 'body', dist: 0.5, yaw: 0, pitch: 0 }] });
  const out = validateHit(r, ctx({ target: st(0, -10) }));
  assert.equal(out.hits.length, 0);
  assert.deepEqual(out.discarded, [REJECT.RANGE]);
  // De verdade a 10 m: dano pela distância.
  const real = validateHit(req({ weapon: 'spray', hits: [{ targetId: 'p2', part: 'body', dist: face(10), yaw: 0, pitch: 0 }] }), ctx());
  assert.ok(near(real.hits[0].damage, sprayPelletDamage(face(10), 0)));
  // Bago fora do cone do Spray é descartado.
  const wide = validateHit(req({ weapon: 'spray', z: 3, hits: [{ targetId: 'p2', part: 'body', dist: face(3), yaw: 0.3, pitch: 0 }] }), ctx({ target: st(0, -3) }));
  assert.deepEqual(wide.discarded, [REJECT.SPREAD]);
});

test('10. cabeça informada com o raio passando na altura do peito vira corpo', () => {
  // Alvo em pé: cabeça de HEIGHT - TARGET_HEAD_HEIGHT até HEIGHT. Raio reto a 1,6 m acerta a cabeça.
  const head = validateHit(req({ part: 'head' }), ctx());
  assert.equal(head.hits[0].part, 'head');
  assert.ok(near(head.hits[0].damage, rifleDamage(0) * WEAPONS.HEADSHOT_MULT));
  // Mesmo pedido com quem atira agachado (olho a 0,95 m): o raio passa no peito.
  const low = { x: 0, y: PLAYER.CROUCH_EYE_HEIGHT, z: 0 };
  assert.ok(PLAYER.CROUCH_EYE_HEIGHT < PLAYER.HEIGHT - TARGETS.TARGET_HEAD_HEIGHT - NET.HEAD_HEIGHT_SLACK);
  const chest = validateHit(req({ part: 'head', origin: low }), ctx());
  assert.equal(chest.hits[0].part, 'body');
  assert.ok(near(chest.hits[0].damage, rifleDamage(0)));
  // Alvo agachado (marca LOW): a cabeça desce junto.
  const crouched = validateHit(req({ part: 'head', origin: low }), ctx({ target: st(0, -10, { low: true }) }));
  assert.equal(crouched.hits[0].part, 'head');
});

test('11. parede no caminho recusa o acerto; sem a parede, passa', () => {
  const wall = box(0, 2, -5, 6, 4, 0.5);
  const blocked = validateHit(req(), ctx({ map: { ...MAP, boxes: [floor, wall] } }));
  assert.deepEqual(blocked.discarded, [REJECT.WALL]);
  assert.equal(blocked.hits.length, 0);
  assert.equal(validateHit(req(), ctx()).hits.length, 1);
});

test('12. Sniper: a 21 m/s mata alvo de vida cheia; a 20 m/s dá SNIPER_DAMAGE; informar 25 com estado a 15 não dá hitkill', () => {
  const kill = validateHit(req({ weapon: 'sniper', speed: 21 }), ctx({ shooter: st(0, 0, { vz: -21 }) }));
  assert.equal(kill.hits[0].hitkill, true);
  assert.equal(kill.hits[0].damage, 100);
  const slow = validateHit(req({ weapon: 'sniper', speed: 20 }), ctx({ shooter: st(0, 0, { vz: -20 }) }));
  assert.equal(slow.hits[0].hitkill, false);
  assert.equal(slow.hits[0].damage, WEAPONS.SNIPER_DAMAGE);
  const cheat = validateHit(req({ weapon: 'sniper', speed: 25 }), ctx({ shooter: st(0, 0, { vz: -15 }) }));
  assert.equal(cheat.hits[0].hitkill, false, '15 + folga 2 = 17 < 21');
});

test('alvo morto, desconhecido ou o próprio atirador: o acerto sai da lista, o disparo conta', () => {
  const dead = validateHit(req(), ctx({ alive: false }));
  assert.ok(dead.ok);
  assert.deepEqual(dead.discarded, [REJECT.DEAD_TARGET]);
  const unknown = validateHit(req({ hits: [{ targetId: 'p9', part: 'body', dist: 5 }] }), ctx());
  assert.deepEqual(unknown.discarded, [REJECT.UNKNOWN_TARGET]);
  const self = validateHit(req({ hits: [{ targetId: 'p1', part: 'body', dist: 1 }] }), ctx());
  assert.deepEqual(self.discarded, [REJECT.SELF]);
  const c = ctx();
  c.shooter.alive = false;
  assert.equal(validateHit(req(), c).reason, REJECT.DEAD_SHOOTER);
});

test('Lata: cadência no mesmo cooldown das armas e origem conferida', () => {
  const c = ctx();
  const can = { ct: 10, origin: EYE, yaw: 0, pitch: 0 };
  const ok = validateCan(can, c);
  assert.ok(ok.ok);
  near(ok.dir.z, aimDir(0, 0).z);
  c.shooter.fire = ok.fire;
  assert.equal(validateCan({ ...can, ct: 10.5 }, c).reason, REJECT.CADENCE);
  assert.equal(validateHit(req({ ct: 10.5 }), c).reason, REJECT.CADENCE, 'Rifle logo depois da Lata');
  assert.ok(validateCan({ ...can, ct: 10 + WEAPONS.CAN_FIRE_INTERVAL }, c).ok);
  assert.equal(validateCan({ ...can, origin: { x: 20, y: 1, z: 0 } }, ctx()).reason, REJECT.ORIGIN);
});

test('Descarga: abaixo de 40 de Carga, acima de 100 ou cedo demais depois da anterior é recusada', () => {
  const d = (charge, ct = 10) => ({ ct, origin: EYE, yaw: 0, pitch: 0, charge });
  assert.equal(validateDischarge(d(30), ctx()).reason, REJECT.CHARGE);
  assert.equal(validateDischarge(d(150), ctx()).reason, REJECT.CHARGE);
  const ok = validateDischarge(d(60), ctx());
  assert.ok(ok.ok);
  assert.equal(ok.spent, 60);
  assert.equal(validateDischarge(d(100, 10.2), ctx({ lastDischarge: 10 })).reason, REJECT.CHARGE, 'duas de 100 em 0,2 s');
  assert.ok(validateDischarge(d(100, 13), ctx({ lastDischarge: 10 })).ok, 'depois de juntar de novo');
});

// ---------------------------------------------------------------------------------------------
// Partida no servidor (server/match.js): vida, mortes, regeneração, renascimento, Lata e Descarga.

const MAP2 = { id: 'teste2', boxes: [floor], spawns: [{ x: 0, y: 0, z: 5, yaw: 0 }, { x: 0, y: 0, z: 60, yaw: 1 }] };

function setup({ p1 = st(0, 0), p2 = st(0, -10), map = MAP2 } = {}) {
  const m = createMatch({ map });
  m.add('p1');
  m.add('p2');
  m.setState('p1', p1);
  m.setState('p2', p2);
  return m;
}
/** Manda um pedido como o servidor recebe (relógio do servidor junto com o do cliente) e lê as respostas. */
function send(m, id, msg) {
  return m.handle(id, msg, 90 + (msg.ct ?? 0)).map((o) => ({ ...decodeCombatMessage(o.msg), dest: o.to }));
}
const hitMsg = (over) => ({ t: MSG.HIT, ...req(over) });
/** Roda a partida `seconds` s em passos fixos, juntando as mensagens. */
function run(m, seconds) {
  const out = [];
  for (let i = 0; i < Math.round(seconds / PHYSICS.FIXED_DT); i++) out.push(...m.step(PHYSICS.FIXED_DT));
  return out.map((o) => ({ ...decodeCombatMessage(o.msg), dest: o.to }));
}

test('partida: acerto válido manda damage para quem levou (vida do servidor) e para quem acertou (marcador)', () => {
  const m = setup();
  const out = send(m, 'p1', hitMsg({ ct: 10 }));
  const victim = out.find((o) => o.dest === 'p2');
  const attacker = out.find((o) => o.dest === 'p1');
  const dmg = rifleDamage(0);
  assert.equal(victim.role, 'victim');
  assert.equal(victim.by, 'p1');
  assert.ok(near(victim.health, 100 - dmg, 0.1));
  assert.ok(near(m.healthOf('p2'), 100 - dmg));
  assert.equal(attacker.role, 'attacker');
  assert.equal(attacker.to, 'p2');
  assert.ok(near(attacker.amount, dmg, 0.1));
  assert.equal(victim.impulse, undefined, 'tiro de raio não empurra (o empurrão por dano é da F3-06)');
});

test('13. Lata no servidor: dano fixo (não depende da velocidade), metade em quem atirou, parede bloqueia, empurra os outros (D4)', () => {
  const canMsg = (ct) => ({ t: MSG.CAN, ct, origin: EYE, yaw: 0, pitch: 0 });
  // Lata reta no corpo do p2 a 6 m.
  const results = [];
  for (const speed of [0, 20]) {
    const m = setup({ p1: st(0, 0, { vz: -speed }), p2: st(0, -6) });
    assert.equal(send(m, 'p1', canMsg(10)).length, 0, 'lançar não dá dano na hora');
    const out = run(m, 1);
    const v = out.find((o) => o.dest === 'p2' && o.role === 'victim');
    assert.ok(v, 'a explosão pegou o p2');
    assert.equal(v.weapon, 'can');
    assert.ok(v.amount > WEAPONS.CAN_DAMAGE - 2 && v.amount <= WEAPONS.CAN_DAMAGE, `perto do centro: ${v.amount}`);
    assert.ok(v.impulse && Math.hypot(v.impulse.x, v.impulse.y, v.impulse.z) > 1, 'D4: a explosão empurra o outro jogador');
    assert.ok(out.some((o) => o.dest === 'p1' && o.role === 'attacker'), 'quem atirou recebe a confirmação');
    assert.equal(m.healthOf('p1'), 100, 'quem atirou estava longe');
    results.push(v.amount);
  }
  assert.ok(near(results[0], results[1], 0.11), 'mesmo dano parado ou a 20 m/s');

  // Quem atira perto da explosão leva a metade do dano daquela distância.
  const wall = box(0, 2, -2.25, 10, 4, 0.5); // face em z = -2
  const map = { ...MAP2, boxes: [floor, wall] };
  const m = setup({ map, p2: st(0, -4) }); // p2 atrás da parede
  send(m, 'p1', canMsg(10));
  const out = run(m, 1);
  const self = out.find((o) => o.dest === 'p1' && o.role === 'victim');
  assert.ok(self, 'a própria Lata pegou quem atirou');
  assert.equal(self.by, 'p1');
  assert.equal(self.impulse, undefined, 'o empurrão de quem atirou continua no cliente dele');
  // Onde a lata explodiu (mesma simulação) e o dano cheio daquela distância.
  const can = createCan({ origin: EYE, dir: aimDir(0, 0) }, { pos: { x: 0, y: 0, z: 0 } });
  let boom = null;
  for (let i = 0; i < 120 && !boom; i++) boom = stepProjectile(can, { map }, PHYSICS.FIXED_DT);
  const full = canExplosionHits(boom.point, [{ pos: { x: 0, y: 0, z: 0 }, height: PLAYER.HEIGHT, radius: PLAYER.RADIUS }], { map })[0].damage;
  assert.ok(near(self.amount, full * WEAPONS.CAN_SELF_DAMAGE_FRACTION, 0.11), `metade: ${self.amount} de ${full}`);
  assert.ok(!out.some((o) => o.dest === 'p2'), 'a parede protegeu o p2');
  assert.equal(m.healthOf('p2'), 100);
});

test('14. Descarga: Carga 30 recusada; 60 com o alvo no cone dá o dano de dischargeHits; duas de 100 em 0,2 s, a segunda recusada', () => {
  const d = (ct, c) => ({ t: MSG.DISCHARGE, ct, origin: EYE, yaw: 0, pitch: 0, charge: c });
  const m = setup({ p2: st(0, -2) });
  assert.equal(send(m, 'p1', d(10, 30)).length, 0);
  assert.equal(m.rejectedOf('p1').charge, 1);
  const out = send(m, 'p1', d(10.1, 60));
  const expected = dischargeHits({ origin: EYE, dir: aimDir(0, 0) }, 60, { map: MAP2, targets: [{ pos: { x: 0, y: 0, z: -2 }, height: PLAYER.HEIGHT }] })[0].damage;
  const v = out.find((o) => o.dest === 'p2');
  assert.equal(v.weapon, 'discharge');
  assert.ok(near(m.healthOf('p2'), 100 - expected), `vida ${m.healthOf('p2')}`);
  assert.equal(m.healthOf('p1'), 100, 'a Descarga não machuca quem atira');
  const m2 = setup({ p2: st(0, -2) });
  send(m2, 'p1', d(10, 100));
  assert.equal(send(m2, 'p1', d(10.2, 100)).length, 0);
  assert.equal(m2.rejectedOf('p1').charge, 1);
});

test('15. vida zerada por vários bagos no mesmo disparo gera UMA morte só', () => {
  const m = setup({ p2: st(0, -2) });
  const pellets = Array.from({ length: Math.round(WEAPONS.SPRAY_PELLETS) }, () => ({ targetId: 'p2', part: 'body', dist: face(2), yaw: 0, pitch: 0 }));
  send(m, 'p1', hitMsg({ weapon: 'spray', ct: 10, hits: pellets }));
  assert.ok(m.healthOf('p2') > 0, 'primeiro disparo não mata');
  const out = send(m, 'p1', hitMsg({ weapon: 'spray', ct: 10 + WEAPONS.SPRAY_FIRE_INTERVAL, hits: pellets }));
  assert.equal(out.filter((o) => o.type === 'death').length, 1);
  assert.equal(out.filter((o) => o.dest === 'p2' && o.killed).length, 1, 'só um damage com k');
  assert.equal(m.deathsOf('p2'), 1);
  assert.ok(m.isDead('p2'));
  const death = out.find((o) => o.type === 'death');
  assert.deepEqual([death.id, death.by, death.weapon, death.headshot], ['p2', 'p1', 'spray', false]);
});

test('16. alvo morto não leva dano: o pedido contra ele é descartado (deadTarget)', () => {
  const m = setup();
  send(m, 'p2', { t: MSG.FELL, ct: 1 });
  assert.ok(m.isDead('p2'));
  const out = send(m, 'p1', hitMsg({ ct: 10 }));
  assert.equal(out.length, 0);
  assert.equal(m.rejectedOf('p1').deadTarget, 1);
  assert.equal(m.healthOf('p2'), 0);
});

test('17. renascimento: depois de RESPAWN_DELAY, no ponto mais longe do inimigo vivo; antes disso, não', () => {
  const m = setup({ p1: st(0, 0), p2: st(0, -10) });
  send(m, 'p2', { t: MSG.FELL, ct: 1 });
  assert.equal(run(m, HEALTH.RESPAWN_DELAY - 0.1).filter((o) => o.type === 'respawn').length, 0, 'cedo demais');
  const out = run(m, 0.2);
  const r = out.find((o) => o.type === 'respawn');
  assert.ok(r);
  assert.equal(r.dest, null, 'para a sala toda');
  assert.equal(r.id, 'p2');
  assert.deepEqual(r.pos, { x: 0, y: 0, z: 60 }, 'o ponto mais longe do p1 em (0, 0)');
  assert.ok(near(r.yaw, 1, 0.001));
  assert.equal(m.healthOf('p2'), 100);
  assert.equal(m.isDead('p2'), false);
  // Estado ainda marcado como morto (enviado antes de saber que renasceu) é ignorado.
  assert.equal(m.setState('p2', { ...st(0, -10), dead: true }), false);
  assert.equal(m.setState('p2', st(0, 60)), true);
});

test('18. regeneração no servidor: nada antes de 10 s sem dano, depois +10 por segundo; dano no meio zera a espera', () => {
  const m = setup();
  send(m, 'p1', hitMsg({ ct: 10 }));
  const after = m.healthOf('p2');
  run(m, HEALTH.HEALTH_REGEN_DELAY - 0.5);
  assert.ok(near(m.healthOf('p2'), after), 'ainda na espera');
  send(m, 'p1', hitMsg({ ct: 20 })); // dano no meio
  const again = m.healthOf('p2');
  run(m, 1);
  assert.ok(near(m.healthOf('p2'), again), 'a espera recomeçou');
  run(m, HEALTH.HEALTH_REGEN_DELAY);
  assert.ok(near(m.healthOf('p2'), again + HEALTH.HEALTH_REGEN_RATE * 1, 0.05), `vida ${m.healthOf('p2')}`);
});

test('19. cair do mapa (fell): morte sem quem matou e renasce', () => {
  const m = setup();
  const out = send(m, 'p1', { t: MSG.FELL, ct: 3 });
  const death = out.find((o) => o.type === 'death');
  assert.deepEqual([death.id, death.by, death.weapon], ['p1', null, null]);
  assert.ok(m.isDead('p1'));
  assert.equal(send(m, 'p1', { t: MSG.FELL, ct: 3.1 }).length, 0, 'morto não morre de novo');
  assert.ok(run(m, HEALTH.RESPAWN_DELAY + 0.1).some((o) => o.type === 'respawn' && o.id === 'p1'));
});

test('21. recusa só soma no contador por motivo e não tira ninguém da partida', () => {
  const m = setup();
  send(m, 'p1', hitMsg({ ct: 10 }));
  send(m, 'p1', hitMsg({ ct: 10.1 })); // cadência
  send(m, 'p1', hitMsg({ ct: 11, origin: { x: 30, y: 1.6, z: 0 } })); // origem
  send(m, 'p1', hitMsg({ ct: 12, hits: [{ targetId: 'p1', part: 'body', dist: 1 }] })); // em si mesmo
  assert.deepEqual(m.rejectedOf('p1'), { cadence: 1, origin: 1, self: 1 });
  assert.equal(m.rejectedTotal('p1'), 3);
  const ok = send(m, 'p1', hitMsg({ ct: 13 }));
  assert.ok(ok.some((o) => o.dest === 'p2'), 'continua podendo acertar');
});
