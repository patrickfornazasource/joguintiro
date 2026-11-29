// F3-06: empurrão ao levar dano (shared/combat/knockback.js), desligado por padrão (GDD, decisão de
// 28/11). Ligado: no jogo sozinho empurra os alvos de treino; na sala online o servidor manda o
// empurrão junto do dano, quando quem criou a sala pediu (?empurrao=1). A Lata não soma empurrão.
// Cada teste diz no nome a regra; desfazer a regra faz o teste falhar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, MOVE, PHYSICS, PLAYER } from '../shared/constants.js';
import { box } from '../shared/maps/format.js';
import { createPlayer } from '../shared/physics/player.js';
import { createCharge } from '../shared/combat/charge.js';
import { createWeapon, fireRifle, fireSpray, fireSniper, fireDischarge, fireCan, stepCans, rifleDamage, applyWeaponImpulse } from '../shared/combat/weapons.js';
import { damageKnockback, createKnockbackBudget, knockbackEnabled } from '../shared/combat/knockback.js';
import { tuningItem, tuningRange, sanitizeMove, onOffProxy, BOOL, WEAPON_TUNING_GROUPS } from '../shared/tuning.js';
import { MSG, parseClientMessage, decodeCombatMessage, createRoomView, applyServerMessage } from '../shared/net/protocol.js';
import { createMatch } from '../server/match.js';
import { createRoomManager } from '../server/rooms.js';
import { resolveKnockback, joinMessage, knockbackLabel, applyServerCombat } from '../src/net/client.js';
import WebSocket from 'ws';
import { startServer } from '../server/app.js';
import { encodeState } from '../shared/net/snapshot.js';
import { encodeHit } from '../shared/net/protocol.js';
import { createLocalPlayer } from '../src/player/localPlayer.js';
import { endWallrun } from '../shared/physics/wallrun.js';
import { endRail } from '../shared/physics/rail.js';
import { getMap } from '../shared/maps/index.js';
import { searchClimb, climbShapes } from './helpers/climb-search.js';

const DT = PHYSICS.FIXED_DT;
const FWD = { x: 0, y: 0, z: -1 };
const UP = { x: 0, y: 1, z: 0 };
const floor = box(0, -0.5, 0, 400, 1, 400);
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;
const len = (v) => Math.hypot(v.x, v.y, v.z);
const ON = Object.freeze({ ...WEAPONS, DAMAGE_KNOCKBACK_ENABLED: 1 });

/** Alvo de treino com física (velocidade) e vida, parado no chão em (x, y, z). */
function target(x, z, y = 0) {
  const t = createPlayer({ x, y, z });
  return Object.assign(t, { id: 'alvo', height: PLAYER.HEIGHT, radius: PLAYER.RADIUS, health: 1000 });
}
function shooter(id = 'rifle', charge = 100) {
  const c = createCharge();
  c.value = charge;
  return { player: createPlayer({ x: 0, y: 0, z: 0 }), charge: c, weapon: createWeapon(id), projectiles: [] };
}
const aim = (dir = FWD) => ({ origin: { x: 0, y: 1, z: 0 }, dir });
const world = (targets) => ({ map: { boxes: [floor] }, targets });

test('regra pura: desligado devolve zero; ligado empurra na direção do tiro, proporcional ao dano, até o máximo', () => {
  assert.equal(WEAPONS.DAMAGE_KNOCKBACK_ENABLED, 0, 'padrão desligado (GDD, decisão de 28/11)');
  assert.equal(knockbackEnabled(WEAPONS), false);
  assert.deepEqual(damageKnockback(FWD, 50, WEAPONS), { x: 0, y: 0, z: 0 });
  const a = damageKnockback(FWD, 10, ON);
  assert.ok(near(a.z, -10 * ON.DAMAGE_KNOCKBACK_PER_POINT) && near(a.x, 0) && near(a.y, 0), 'na direção do tiro');
  const b = damageKnockback({ x: 0, y: 0, z: -5 }, 20, ON); // direção sem comprimento 1
  assert.ok(near(len(b), 2 * len(a)), 'dobro do dano, dobro do empurrão');
  assert.ok(near(len(damageKnockback(FWD, 1e6, ON)), ON.DAMAGE_KNOCKBACK_MAX), 'para no máximo');
  assert.deepEqual(damageKnockback(FWD, 0, ON), { x: 0, y: 0, z: 0 }, 'sem dano, sem empurrão');
  assert.deepEqual(damageKnockback({ x: 0, y: 0, z: 0 }, 10, ON), { x: 0, y: 0, z: 0 }, 'sem direção, sem empurrão');
  // Vários acertos do mesmo tiro (bagos do Spray) somam até o máximo, por alvo.
  const budget = createKnockbackBudget(ON);
  const body = {};
  let total = 0;
  for (let i = 0; i < 20; i++) total += len(budget(body, FWD, 15));
  assert.ok(near(total, ON.DAMAGE_KNOCKBACK_MAX), `soma dos acertos de um tiro: ${total}`);
  assert.ok(len(budget({}, FWD, 15)) > 0, 'outro alvo tem a sua própria conta');
});

test('jogo sozinho, padrão desligado: levar tiro não empurra (como antes)', () => {
  for (const fire of [fireRifle, fireSniper]) {
    const t = target(0, -10);
    const s = shooter(fire === fireRifle ? 'rifle' : 'sniper');
    const r = fire(s, aim(), world([t]));
    assert.ok(r.damage > 0, 'acertou');
    assert.deepEqual(t.vel, { x: 0, y: 0, z: 0 });
  }
});

test('jogo sozinho, ligado: o tiro empurra o alvo na direção do tiro, mais forte com mais dano', () => {
  const t = target(0, -10);
  fireRifle(shooter(), aim(), world([t]), ON);
  const dmg = rifleDamage(0, ON);
  assert.ok(near(t.vel.z, -dmg * ON.DAMAGE_KNOCKBACK_PER_POINT, 1e-9), `empurrão do Rifle: ${t.vel.z}`);
  assert.ok(near(t.vel.x, 0) && near(t.vel.y, 0));
  // Sniper parado: dano fixo menor que o do Rifle? Compara pela conta, não pela arma.
  const t2 = target(0, -10);
  fireSniper(shooter('sniper'), aim(), world([t2]), ON);
  const ratio = t2.vel.z / t.vel.z;
  assert.ok(near(ratio, ON.SNIPER_DAMAGE / dmg, 1e-9), `proporcional ao dano: ${ratio}`);
  // Quem atirou não leva empurrão por dano (só o coice de sempre).
  const s = shooter();
  const before = { ...s.player.vel };
  fireRifle(s, aim(), world([target(0, -10)]), WEAPONS);
  const recoilOff = { ...s.player.vel };
  const s2 = shooter();
  fireRifle(s2, aim(), world([target(0, -10)]), ON);
  assert.deepEqual(s2.player.vel, recoilOff, `mesmo coice ligado ou desligado (antes ${JSON.stringify(before)})`);
});

test('jogo sozinho, ligado: o Spray soma os bagos até o máximo de um tiro; a Descarga empurra para longe de quem disparou', () => {
  const strong = { ...ON, DAMAGE_KNOCKBACK_PER_POINT: 5 };
  const t = target(0, -2);
  const r = fireSpray(shooter('spray'), aim(), world([t]), strong);
  assert.ok(r.hits > 1, `vários bagos: ${r.hits}`);
  assert.ok(Math.hypot(t.vel.x, t.vel.y, t.vel.z) <= strong.DAMAGE_KNOCKBACK_MAX + 1e-9, `Spray: ${len(t.vel)}`);
  assert.ok(len(t.vel) > strong.DAMAGE_KNOCKBACK_MAX - 1e-6, 'chega no máximo');
  const d = target(0, -3);
  fireDischarge(shooter('rifle', 100), aim(), world([d]), ON);
  assert.ok(d.vel.z < -1e-6, `Descarga empurra para -z: ${d.vel.z}`);
});

test('jogo sozinho, ligado: o empurrão não passa da velocidade máxima nem do teto para cima', () => {
  const strong = { ...ON, DAMAGE_KNOCKBACK_PER_POINT: 5 };
  const t = target(0, -10);
  t.vel.z = -MOVE.MAX_SPEED;
  fireRifle(shooter(), aim(), world([t]), strong);
  assert.ok(Math.hypot(t.vel.x, t.vel.z) <= MOVE.MAX_SPEED + 1e-9, `horizontal: ${Math.hypot(t.vel.x, t.vel.z)}`);
  const up = target(0, 0, 10);
  up.vel.y = strong.WEAPON_UP_SPEED_MAX - 0.5;
  const r = fireRifle(shooter(), aim(UP), world([up]), strong);
  assert.equal(r.hit, 'target');
  assert.ok(up.vel.y <= strong.WEAPON_UP_SPEED_MAX + 1e-9, `para cima: ${up.vel.y}`);
  assert.ok(up.vel.y > strong.WEAPON_UP_SPEED_MAX - 0.5 + 1e-6, 'empurrou para cima até o teto');
});

/** Lança uma Lata reta e roda até explodir; devolve a velocidade do alvo e de quem atirou. */
function canRun(cfg, { targetZ = -6 } = {}) {
  const t = target(0, targetZ);
  const s = shooter('can');
  const w = world([t]);
  fireCan(s, aim(), w, cfg);
  for (let i = 0; i < 2 / DT && s.projectiles.length; i++) stepCans(s, w, DT, cfg);
  return { target: { ...t.vel }, self: { ...s.player.vel } };
}

test('Lata: o empurrão ao levar dano não soma ao da explosão (nem no alvo, nem em quem atirou)', () => {
  const off = canRun(WEAPONS);
  const on = canRun(ON);
  assert.ok(len(off.target) > 1, 'a explosão empurra o alvo');
  assert.deepEqual(on.target, off.target, 'mesmo empurrão ligado ou desligado');
  const offSelf = canRun(WEAPONS, { targetZ: -1.5 });
  const onSelf = canRun(ON, { targetZ: -1.5 });
  assert.deepEqual(onSelf.self, offSelf.self, 'a Lata em si mesmo não empurra em dobro');
});

// Sala online: o servidor decide. Mesmo cenário dos testes da F3-05 (p1 em 0, p2 10 m à frente).
const MAP2 = { id: 'teste2', boxes: [floor], spawns: [{ x: 0, y: 0, z: 5, yaw: 0 }, { x: 0, y: 0, z: 60, yaw: 1 }] };
const st = (x, z) => ({ pos: { x, y: 0, z }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, low: false, dead: false });
const EYE = { x: 0, y: PLAYER.EYE_HEIGHT, z: 0 };
function setup(opts = {}, p2z = -10) {
  const m = createMatch({ map: MAP2, ...opts });
  m.add('p1');
  m.add('p2');
  m.setState('p1', st(0, 0));
  m.setState('p2', st(0, p2z));
  return m;
}
const send = (m, id, msg) => m.handle(id, msg, 90 + (msg.ct ?? 0)).map((o) => ({ ...decodeCombatMessage(o.msg), dest: o.to }));
const hitMsg = (weapon = 'rifle', ct = 10) => ({ t: MSG.HIT, weapon, ct, origin: EYE, yaw: 0, pitch: 0, speed: 0, burst: 1, hits: [{ targetId: 'p2', part: 'body', dist: 10 - PLAYER.RADIUS }] });
const victimOf = (out) => out.find((o) => o.dest === 'p2' && o.role === 'victim');
function runMatch(m, seconds) {
  const out = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) out.push(...m.step(DT));
  return out.map((o) => ({ ...decodeCombatMessage(o.msg), dest: o.to }));
}

test('sala online: sem a chave da sala, tiro não empurra; com a chave, o dano leva o empurrão na direção do tiro', () => {
  assert.equal(victimOf(send(setup(), 'p1', hitMsg())).impulse, undefined, 'padrão desligado');
  assert.equal(victimOf(send(setup({ knockback: false }), 'p1', hitMsg())).impulse, undefined);
  const m = setup({ knockback: true });
  assert.equal(m.knockback, true);
  const v = victimOf(send(m, 'p1', hitMsg()));
  const want = rifleDamage(0) * WEAPONS.DAMAGE_KNOCKBACK_PER_POINT;
  assert.ok(v.impulse, 'o dano levou o empurrão');
  assert.ok(near(v.impulse.z, -want, 0.06) && near(v.impulse.x, 0, 0.06), `para -z: ${JSON.stringify(v.impulse)} (queria ${want})`);
});

test('sala online, ligado: a Lata manda só o empurrão da explosão; queda e tiro que mata não empurram', () => {
  const canMsg = { t: MSG.CAN, ct: 10, origin: EYE, yaw: 0, pitch: 0 };
  const off = setup({}, -6);
  send(off, 'p1', canMsg);
  const on = setup({ knockback: true }, -6);
  send(on, 'p1', canMsg);
  const a = victimOf(runMatch(off, 1));
  const b = victimOf(runMatch(on, 1));
  assert.ok(a.impulse && b.impulse, 'D4: a explosão empurra o outro jogador');
  assert.deepEqual(b.impulse, a.impulse, 'mesmo empurrão da Lata com a chave ligada');
  // Queda: morte sem quem matou e sem empurrão.
  const fell = setup({ knockback: true });
  const f = send(fell, 'p2', { t: MSG.FELL, ct: 1 }).find((o) => o.dest === 'p2' && o.role === 'victim');
  assert.equal(f.impulse, undefined);
  // Sniper a 21 m/s mata na hora: morto não é empurrado.
  const kill = setup({ knockback: true });
  const fast = WEAPONS.SNIPER_HITKILL_SPEED + 1;
  kill.setState('p1', { ...st(0, 0), vel: { x: 0, y: 0, z: -fast } });
  const k = victimOf(send(kill, 'p1', { ...hitMsg('sniper'), speed: fast }));
  assert.equal(k.killed, true);
  assert.equal(k.impulse, undefined);
});

function fakeClient(rooms) {
  const inbox = [];
  const id = rooms.connect((msg) => inbox.push(msg));
  return { id, inbox, lastOf: (t) => inbox.filter((m) => m.t === t).pop() };
}

test('sala online: quem cria a sala decide a chave (?empurrao=1); quem entra depois não muda; a boas-vindas avisa', () => {
  const rooms = createRoomManager();
  const a = fakeClient(rooms);
  const b = fakeClient(rooms);
  rooms.handle(a.id, { t: MSG.JOIN, room: 'kb', empurrao: true }, 0);
  rooms.handle(b.id, { t: MSG.JOIN, room: 'kb', empurrao: false }, 0);
  assert.equal(a.lastOf(MSG.WELCOME).empurrao, true);
  assert.equal(b.lastOf(MSG.WELCOME).empurrao, true, 'quem entrou depois vê a chave da sala');
  assert.equal(rooms.combat().find((r) => r.room === 'kb').empurrao, true, 'GET /salas mostra');
  const c = fakeClient(rooms);
  rooms.handle(c.id, { t: MSG.JOIN, room: 'outra' }, 0);
  assert.equal(c.lastOf(MSG.WELCOME).empurrao, false, 'sem pedido: padrão desligado');
  // Formato: só verdadeiro ou falso vale; outro tipo é ignorado (sem recusar a entrada).
  assert.equal(parseClientMessage({ t: MSG.JOIN, room: 'x', empurrao: true }).empurrao, true);
  const odd = parseClientMessage({ t: MSG.JOIN, room: 'x', empurrao: 'sim' });
  assert.ok(odd && !('empurrao' in odd));
  // O cliente guarda a chave da sala.
  const view = applyServerMessage(createRoomView(), a.lastOf(MSG.WELCOME));
  assert.equal(view.empurrao, true);
  assert.equal(knockbackLabel(view.empurrao), 'ligado nesta sala');
  assert.equal(knockbackLabel(false), 'desligado nesta sala');
});

test('endereço: ?empurrao=1 liga, ?empurrao=0 desliga, sem o parâmetro fica o padrão do servidor', () => {
  assert.equal(resolveKnockback('?sala=abc&empurrao=1'), true);
  assert.equal(resolveKnockback('?empurrao=sim'), true);
  assert.equal(resolveKnockback('?empurrao=0'), false);
  assert.equal(resolveKnockback('?sala=abc'), undefined);
  assert.equal(resolveKnockback('?empurrao=talvez'), undefined);
  assert.deepEqual(joinMessage({ room: 'r', name: 'Ana', map: 'treino', empurrao: true }), { t: MSG.JOIN, room: 'r', name: 'Ana', map: 'treino', empurrao: true });
  assert.ok(!('empurrao' in joinMessage({ room: 'r', name: 'Ana' })), 'sem pedido, nada vai junto');
});

test('painel F4: chave de ligar e desligar e os dois números do empurrão, com nome em português', () => {
  const group = WEAPON_TUNING_GROUPS.find((g) => g.name === 'Empurrão ao levar dano');
  assert.ok(group, 'grupo no painel');
  assert.deepEqual(group.items.map((i) => i[0]), ['DAMAGE_KNOCKBACK_ENABLED', 'DAMAGE_KNOCKBACK_PER_POINT', 'DAMAGE_KNOCKBACK_MAX']);
  assert.equal(tuningItem('DAMAGE_KNOCKBACK_ENABLED').kind, BOOL);
  assert.deepEqual(tuningRange('DAMAGE_KNOCKBACK_ENABLED', WEAPONS), { min: 0, max: 1, step: 1, base: 0 });
  const r = tuningRange('DAMAGE_KNOCKBACK_MAX', WEAPONS);
  assert.ok(r.min < WEAPONS.DAMAGE_KNOCKBACK_MAX && r.max > WEAPONS.DAMAGE_KNOCKBACK_MAX && r.step > 0);
  // Valor salvo no navegador: 1 liga, lixo volta ao padrão (desligado).
  assert.equal(sanitizeMove({ DAMAGE_KNOCKBACK_ENABLED: 1 }, WEAPONS).DAMAGE_KNOCKBACK_ENABLED, 1);
  assert.equal(sanitizeMove({ DAMAGE_KNOCKBACK_ENABLED: 0.7 }, WEAPONS).DAMAGE_KNOCKBACK_ENABLED, 1);
  assert.equal(sanitizeMove({ DAMAGE_KNOCKBACK_ENABLED: 'x' }, WEAPONS).DAMAGE_KNOCKBACK_ENABLED, 0);
  // A caixa de marcar grava 1 ou 0 no número que o jogo lê.
  const cfg = sanitizeMove(WEAPONS, WEAPONS);
  const box = onOffProxy(cfg, 'DAMAGE_KNOCKBACK_ENABLED');
  assert.equal(box.DAMAGE_KNOCKBACK_ENABLED, false);
  box.DAMAGE_KNOCKBACK_ENABLED = true;
  assert.equal(cfg.DAMAGE_KNOCKBACK_ENABLED, 1);
  assert.equal(knockbackEnabled(cfg), true);
  // Ligado pelo painel, o tiro empurra (a cópia do painel é a que o jogo usa).
  const t = target(0, -10);
  fireRifle(shooter(), aim(), world([t]), cfg);
  assert.ok(t.vel.z < -1e-6);
  box.DAMAGE_KNOCKBACK_ENABLED = false;
  assert.equal(cfg.DAMAGE_KNOCKBACK_ENABLED, 0);
});

/**
 * Levando tiro com o empurrão ligado, no máximo de um tiro, em direções sorteadas (inclusive para
 * cima): como o jogador local aplica o empurrão do servidor (applyServerImpulse). `total`: soma de
 * empurrão que a vida aguenta (a vida cheia vezes a força por ponto: quem leva mais que isso morre);
 * Infinity = tiro sem parar, mais do que a vida aguenta (caso extremo, só para o relatório).
 */
function shotOnStep(seed, { every = 12, total = Infinity } = {}) {
  let s = seed >>> 0;
  const rand = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  let n = 0;
  let lastTry = -1;
  let left = total;
  return (p, k) => {
    if (k !== lastTry) {
      lastTry = k;
      left = total; // tentativa nova: vida cheia
      n = 0;
    }
    if (++n % every || left <= 1e-9) return;
    const yaw = rand() * Math.PI * 2;
    const up = rand() * 0.9; // de horizontal até quase reto para cima
    const dir = { x: Math.cos(yaw) * (1 - up), y: up, z: Math.sin(yaw) * (1 - up) };
    const v = damageKnockback(dir, 1e6, ON, left);
    left -= len(v);
    if (p.wallrun) endWallrun(p);
    if (p.rail) endRail(p, 'explosion');
    applyWeaponImpulse(p, v, ON, MOVE);
  };
}

test('varredura de saída do mapa com o empurrão ligado, levando todo o empurrão que a vida aguenta: ninguém sai do mapa', () => {
  const sandbox = getMap('sandbox');
  const treino = getMap('treino');
  const cases = [
    [sandbox, 29, [...sandbox.spawns, { x: 26, y: 0, z: 26 }, { x: -26, y: 0, z: -26 }]],
    [treino, 100, [...treino.spawns, { x: 96, y: 0, z: 96 }, { x: -96, y: 0, z: -96 }]],
  ];
  // Vida cheia vezes a força por ponto (com as sugestões: 100 x 0,08 = 8 m/s somando a vida inteira).
  const life = PLAYER.MAX_HEALTH * ON.DAMAGE_KNOCKBACK_PER_POINT;
  const report = {};
  const extreme = {};
  for (const [map, limit, starts] of cases) {
    let best = 0;
    let wild = 0;
    for (const [i, s] of starts.entries()) {
      const shape = { map, area: { x0: s.x - 2, x1: s.x + 2, z0: s.z - 2, z1: s.z + 2 } };
      const r = searchClimb(shape, { tries: 20, seed: i + 1, startY: s.y ?? 0, limit, onStep: shotOnStep(i + 7, { every: 2, total: life }) });
      assert.equal(r.escapes, 0, `${map.id}: saiu do mapa a partir de ${JSON.stringify(s)}: ${JSON.stringify(shape.escapeLog)}`);
      best = Math.max(best, r.height);
      // Caso extremo (só relatório): 8 m/s a cada 0,1 s sem morrer nunca (mais do que a vida aguenta).
      wild += searchClimb({ ...shape }, { tries: 20, seed: i + 1, startY: s.y ?? 0, limit, onStep: shotOnStep(i + 7, { every: 12 }) }).escapes;
    }
    report[map.id] = +best.toFixed(2);
    extreme[map.id] = wild;
    assert.ok(best < 20, `${map.id}: altura máxima ${best.toFixed(2)} m (paredes externas: 20 m)`);
  }
  for (const [name, shape] of Object.entries(climbShapes())) {
    report[name] = +searchClimb(shape, { tries: 20, seed: 3, onStep: shotOnStep(11, { every: 2, total: life }) }).height.toFixed(2);
  }
  console.log('Empurrão ao levar dano ligado, varredura (altura máxima dos pés, m):', JSON.stringify(report));
  console.log('Caso extremo sem morrer (saídas do mapa em 20 tentativas por ponto):', JSON.stringify(extreme));
});

test('integração: servidor de verdade, sala criada com ?empurrao=1, o tiro chega com o empurrão e mexe o jogador de quem levou', async () => {
  const SKY = Math.max(...getMap().boxes.map((b) => b.max.y)) + 5;
  const state = (x, z) => ({ pos: { x, y: SKY, z }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, weapon: 'rifle', onGround: false, low: false, wallrun: false, dead: false });
  const srv = await startServer({ port: 0, host: '127.0.0.1' });
  const open = (name) => {
    const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/ws`);
    const msgs = [];
    ws.on('message', (d) => msgs.push(JSON.parse(d.toString())));
    const ready = new Promise((r) => (ws.readyState === WebSocket.OPEN ? r() : ws.once('open', r)));
    return { ws, msgs, name, ready, send: (m) => ws.send(JSON.stringify(m)) };
  };
  const waitFor = (c, pred, ms = 5000) =>
    new Promise((resolve, reject) => {
      const t0 = Date.now();
      const iv = setInterval(() => {
        const m = c.msgs.find(pred);
        if (m) {
          clearInterval(iv);
          resolve(m);
        } else if (Date.now() - t0 > ms) {
          clearInterval(iv);
          reject(new Error(`${c.name}: não chegou`));
        }
      }, 10);
    });
  const a = open('A');
  const b = open('B');
  try {
    await Promise.all([a.ready, b.ready]);
    a.send(joinMessage({ room: 'empurrao', name: 'A', empurrao: resolveKnockback('?sala=empurrao&empurrao=1') }));
    const wa = await waitFor(a, (m) => m.t === MSG.WELCOME);
    assert.equal(wa.empurrao, true);
    b.send(joinMessage({ room: 'empurrao', name: 'B' }));
    const wb = await waitFor(b, (m) => m.t === MSG.WELCOME);
    assert.equal(wb.empurrao, true, 'quem entra depois recebe a chave da sala');
    a.send(encodeState(state(0, 0), 1));
    b.send(encodeState(state(0, -10), 1));
    await waitFor(a, (m) => m.t === MSG.SNAPSHOT && m.ps.some((p) => p.i === wb.id));
    await waitFor(b, (m) => m.t === MSG.SNAPSHOT && m.ps.some((p) => p.i === wa.id));
    a.send(encodeHit({ weapon: 'rifle', ct: 0, origin: { x: 0, y: SKY + PLAYER.EYE_HEIGHT, z: 0 }, yaw: 0, pitch: 0, speed: 0, burst: 1, hits: [{ targetId: wb.id, part: 'body', dist: 10 - PLAYER.RADIUS }] }));
    const hurt = decodeCombatMessage(await waitFor(b, (m) => m.t === MSG.DAMAGE));
    assert.ok(hurt.impulse && hurt.impulse.z < -0.5, `empurrão para -z: ${JSON.stringify(hurt.impulse)}`);
    // O jogo de quem levou aplica o empurrão (mesmo caminho da Lata, F3-05).
    const me = createLocalPlayer({ map: getMap() });
    me.setOnline(true);
    const before = me.player.vel.z;
    applyServerCombat([hurt], me, wb.id);
    assert.ok(me.player.vel.z < before - 0.5, `o jogador foi empurrado: ${me.player.vel.z}`);
    const salas = await (await fetch(`http://127.0.0.1:${srv.port}/salas`)).json();
    assert.ok(JSON.stringify(salas).includes('"empurrao":true'), 'GET /salas mostra a chave');
  } finally {
    a.ws.terminate();
    b.ws.terminate();
    await srv.close();
  }
});

test('o impulso passa pela mesma regra dos empurrões de arma (applyWeaponImpulse)', () => {
  // O cliente aplica o empurrão do servidor com applyServerImpulse -> applyWeaponImpulse (F3-05).
  const p = createPlayer({ x: 0, y: 0, z: 0 });
  applyWeaponImpulse(p, damageKnockback(UP, 1e6, ON), ON, MOVE);
  assert.ok(p.vel.y <= ON.WEAPON_UP_SPEED_MAX + 1e-9 && p.vel.y > 0);
});
