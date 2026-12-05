// F4-03: Tinta UV decidida pelo servidor (server/rooms.js e shared/uv/sync.js).
// Regras sem rede com jogadores falsos, e no fim um servidor de verdade com dois clientes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { NET, UV } from '../shared/constants.js';
import { MSG } from '../shared/net/protocol.js';
import { encodeState } from '../shared/net/snapshot.js';
import { createRoomManager } from '../server/rooms.js';
import { startServer } from '../server/app.js';
import { treino, TREINO_UV as U } from '../shared/maps/treino.js';
import { createUvPaint, stepUvPaint, uvWarnState } from '../shared/uv/paint.js';
import { createUvSync, uvChanges, uvFullState, decodeUv, applyUvState, stepUvMirror } from '../shared/uv/sync.js';
import { uvInboxEntry } from '../src/net/client.js';
import { isSolid } from '../shared/physics/collide.js';

const TICK = 1000 / NET.TICK_RATE; // ms entre dois envios do servidor
const state = (pos, vz) => ({ pos, vel: { x: 0, y: 0, z: vz }, yaw: 0, pitch: 0, weapon: 'rifle', onGround: true, low: false, wallrun: false, dead: false });
// A corre a 22 m/s na frente da escada de Tinta UV do treino; parado longe dela (estação 1).
const FAST = state({ x: U.x, y: 0, z: U.stairs.z0 + 1 }, -22);
const STILL = state({ x: treino.spawns[0].x, y: 0, z: treino.spawns[0].z }, 0);

function fakeClient(rooms, now) {
  const inbox = [];
  const id = rooms.connect((msg) => inbox.push(msg), now);
  return { id, inbox, of: (t) => inbox.filter((m) => m.t === t), clear: () => (inbox.length = 0) };
}

/** Sala com dois jogadores falsos no treino. */
function room() {
  let now = 1_000_000;
  const rooms = createRoomManager();
  const a = fakeClient(rooms, now);
  const b = fakeClient(rooms, now);
  rooms.handle(a.id, { t: MSG.JOIN, room: 'tinta', name: 'A', map: 'treino' }, now);
  rooms.handle(b.id, { t: MSG.JOIN, room: 'tinta', name: 'B', map: 'treino' }, now);
  let seq = 0;
  const send = (c, st) => rooms.handle(c.id, encodeState(st, ++seq), now);
  const tick = (n = 1) => {
    for (let i = 0; i < n; i++) {
      now += TICK;
      rooms.tick(now);
    }
  };
  return { rooms, a, b, send, tick, now: () => now };
}

/** Estado da Tinta UV como um jogo veria depois de aplicar todas as mensagens uv (e o welcome). */
function mirror(client) {
  const s = createUvPaint(treino);
  for (const m of client.inbox) {
    const e = uvInboxEntry(m);
    if (e?.type === 'uv') applyUvState(s, e.blocks, 0, { full: e.full });
  }
  return s;
}

test('jogador rápido perto de um bloco: o servidor acende e os dois jogadores recebem o mesmo bloco aceso', () => {
  const r = room();
  r.send(r.a, FAST);
  r.send(r.b, STILL);
  r.a.clear();
  r.b.clear();
  r.tick();
  const ua = r.a.of(MSG.UV);
  const ub = r.b.of(MSG.UV);
  assert.equal(ua.length, 1, 'A recebeu o estado novo');
  assert.deepEqual(ub, ua, 'B recebeu a mesma mensagem');
  assert.ok(ua[0].b.length > 0 && ua[0].b.every(([, ms]) => ms === UV.UV_ACTIVE_TIME * 1000), 'blocos acesos com o tempo cheio');
  assert.equal(ua[0].st, r.now(), 'hora do servidor na mensagem');
  const timers = r.rooms.uvOf('tinta');
  assert.deepEqual(ua[0].b.map(([i]) => i), timers.map((t, i) => (t > 0 ? i : -1)).filter((i) => i >= 0), 'o servidor manda exatamente os acesos');
  assert.deepEqual(mirror(r.b).boxes.map((x) => x.active), mirror(r.a).boxes.map((x) => x.active));
  assert.ok(mirror(r.b).boxes.some((x) => x.active && isSolid(x)), 'no jogo de B o bloco aceso é sólido (dá para pisar)');
});

test('sem ninguém rápido o servidor não acende nada e não manda nada', () => {
  const r = room();
  r.send(r.a, STILL);
  r.send(r.b, STILL);
  r.a.clear();
  r.tick(10);
  assert.equal(r.a.of(MSG.UV).length, 0);
  assert.ok(r.rooms.uvOf('tinta').every((t) => t === 0));
});

test('quem entra depois recebe no welcome o estado atual, com o tempo que falta', () => {
  const r = room();
  r.send(r.a, FAST);
  r.tick();
  r.send(r.a, STILL); // A para: o tempo começa a descer
  r.tick(10);
  const c = fakeClient(r.rooms, r.now());
  r.rooms.handle(c.id, { t: MSG.JOIN, room: 'tinta', name: 'C', map: 'treino' }, r.now());
  const w = c.of(MSG.WELCOME)[0];
  assert.equal(w.uv.st, r.now());
  const timers = r.rooms.uvOf('tinta');
  assert.ok(w.uv.b.length > 0);
  for (const [i, ms] of w.uv.b) assert.equal(ms, Math.round(timers[i] * 1000), `bloco ${i}`);
  assert.ok(w.uv.b.every(([, ms]) => ms < UV.UV_ACTIVE_TIME * 1000), 'menos que o tempo cheio: o relógio já andou');
  // O jogo de C, só com o welcome, tem os mesmos blocos acesos que o servidor.
  assert.deepEqual(mirror(c).boxes.map((x) => x.active), timers.map((t) => t > 0));
});

test('o bloco apaga para os dois na mesma mensagem, na hora certa do servidor', () => {
  const r = room();
  r.send(r.a, FAST);
  r.send(r.b, STILL);
  r.tick();
  const lit = r.a.of(MSG.UV)[0].b.map(([i]) => i);
  r.send(r.a, STILL);
  r.tick(); // a aura saiu: vai o tempo exato que falta
  const release = r.a.of(MSG.UV).at(-1);
  const offAt = release.st + Math.max(...release.b.map(([, ms]) => ms));
  r.a.clear();
  r.b.clear();
  let offMsg = null;
  for (let i = 0; i < (UV.UV_ACTIVE_TIME * 1000) / TICK + 5 && !offMsg; i++) {
    r.tick();
    offMsg = r.a.of(MSG.UV).find((m) => m.b.some(([, ms]) => ms === 0)) ?? null;
  }
  assert.ok(offMsg, 'o servidor mandou apagar');
  assert.deepEqual(r.b.of(MSG.UV), r.a.of(MSG.UV), 'B recebeu a mesma mensagem, ao mesmo tempo');
  assert.deepEqual(offMsg.b.filter(([, ms]) => ms === 0).map(([i]) => i).sort((x, y) => x - y), lit.sort((x, y) => x - y));
  assert.ok(Math.abs(offMsg.st - offAt) <= TICK, 'apagou quando o tempo enviado acabou');
  assert.equal(r.a.of(MSG.UV).length, 1, 'entre soltar e apagar, nenhuma mensagem a mais');
});

test('enquanto a aura segura o bloco o servidor reenvia pouco (NET.UV_HOLD_RESEND), e o bloco não pisca nos jogos', () => {
  const r = room();
  r.send(r.a, FAST);
  r.a.clear();
  const seconds = 5;
  r.tick((seconds * 1000) / TICK);
  const msgs = r.a.of(MSG.UV);
  assert.ok(msgs.length >= 2, 'reenviou');
  assert.ok(msgs.length <= Math.ceil(seconds / NET.UV_HOLD_RESEND) + 1, `${msgs.length} mensagens em ${seconds} s, não 20 por segundo`);
  assert.ok(NET.UV_HOLD_RESEND < UV.UV_ACTIVE_TIME - UV.UV_WARN_TIME, 'o tempo conhecido nunca chega ao aviso enquanto seguram');
});

test('quem para de mandar estado (só ping) perde a aura: os blocos apagam e o servidor para de reenviar', () => {
  const r = room();
  r.send(r.a, FAST); // um estado rápido perto da escada e depois silêncio (aba escondida, trava)
  r.send(r.b, STILL);
  r.tick();
  assert.ok(r.rooms.uvOf('tinta').some((t) => t > 0), 'acendeu com o estado novo');
  const total = UV.UV_AURA_STATE_MAX_AGE + UV.UV_ACTIVE_TIME + 1; // validade + tempo aceso + folga
  for (let i = 0; i < (total * 1000) / TICK; i++) {
    r.rooms.handle(r.a.id, { t: MSG.PING }, r.now()); // A continua conectado, mas sem estado
    r.tick();
  }
  assert.ok(r.rooms.uvOf('tinta').every((t) => t === 0), 'todos os blocos apagaram');
  r.a.clear();
  r.tick((3 * NET.UV_HOLD_RESEND * 1000) / TICK);
  assert.equal(r.a.of(MSG.UV).length, 0, 'nada de reenviar "aceso" 1 vez por segundo');
});

test('estado chegando sempre (dentro da validade) mantém a aura e o bloco aceso', () => {
  const r = room();
  for (let i = 0; i < ((UV.UV_ACTIVE_TIME + 2) * 1000) / TICK; i++) {
    r.send(r.a, FAST);
    r.tick();
  }
  assert.ok(r.rooms.uvOf('tinta').some((t) => t === UV.UV_ACTIVE_TIME), 'segue aceso com o tempo cheio');
  assert.ok(UV.UV_AURA_STATE_MAX_AGE * NET.CLIENT_SEND_RATE >= 5, 'a validade cobre vários envios do jogo');
});

test('o jogo na sala não acende bloco por conta própria e só apaga quando o servidor manda', () => {
  const s = createUvPaint(treino);
  for (let i = 0; i < 100; i++) stepUvMirror(s, 1 / 60);
  assert.ok(s.boxes.every((b) => !b.active), 'sem mensagem do servidor, nada acende (mesmo com alguém rápido do lado)');
  applyUvState(s, [[0, 0.5]], 0);
  assert.ok(s.boxes[0].active);
  for (let i = 0; i < 120; i++) stepUvMirror(s, 1 / 60); // 2 s, mais que o tempo que veio
  assert.ok(s.boxes[0].active && isSolid(s.boxes[0]), 'continua aceso até o servidor mandar apagar');
  assert.ok(uvWarnState(s.timers[0]).warning, 'parado no fim do aviso (F4-04)');
  applyUvState(s, [[0, 0]], 0);
  assert.equal(s.boxes[0].active, false);
});

test('o jogo desconta o atraso da mensagem (relógio do servidor) e o welcome apaga o que não veio', () => {
  const s = createUvPaint(treino);
  applyUvState(s, [[0, 3], [1, 3]], 0.2);
  assert.ok(Math.abs(s.timers[0] - 2.8) < 1e-9, 'chegou 0,2 s depois: faltam 2,8 s');
  applyUvState(s, [[1, 2]], 0, { full: true });
  assert.equal(s.boxes[0].active, false, 'o estado inteiro não tinha o bloco 0');
  assert.equal(s.timers[1], 2);
  applyUvState(s, [[999, 2]], 0);
  assert.equal(s.timers.length, createUvPaint(treino).timers.length, 'bloco fora do mapa: ignorado');
});

test('mensagens com defeito são ignoradas pelo jogo', () => {
  assert.equal(decodeUv(null), null);
  assert.equal(decodeUv({ st: 1, b: [[0, -1]] }), null);
  assert.equal(decodeUv({ st: 1, b: [['x', 1]] }), null);
  assert.equal(decodeUv({ st: 1, b: [[0, 1e9]] }), null, 'tempo absurdo');
  assert.equal(decodeUv({ st: -1, b: [] }), null);
  assert.deepEqual(decodeUv({ st: 2000, b: [[3, 1500]] }), { st: 2, blocks: [[3, 1.5]] });
  assert.equal(uvInboxEntry({ t: MSG.UV, st: 1, b: 'x' }), null);
});

test('envio do servidor: acender, soltar e apagar mandam; tempo correndo sozinho não manda', () => {
  const s = createUvPaint(treino);
  const sync = createUvSync(s);
  const near = { center: { x: U.x, y: 1, z: U.stairs.z0 }, radius: 3 };
  let now = 0;
  const step = (auras) => {
    now += TICK;
    stepUvPaint(s, auras, TICK / 1000);
    return uvChanges(s, sync, now);
  };
  const on = step([near]);
  assert.ok(on.length > 0 && on.every(([, ms]) => ms === UV.UV_ACTIVE_TIME * 1000));
  assert.deepEqual(step([near]), [], 'segurando: nada novo logo em seguida');
  const off = step([]);
  assert.ok(off.length > 0, 'soltou: manda o tempo exato');
  for (let i = 0; i < 10; i++) assert.deepEqual(step([]), [], 'o tempo descendo não precisa de mensagem');
  assert.deepEqual(uvFullState(s).map(([i]) => i), on.map(([i]) => i));
});

// O teste de carga com a Tinta UV ligada fica em tests/net-loadtest.test.js (um teste de carga só).

test('servidor de verdade, dois clientes: A corre, B parado longe recebe o bloco aceso do servidor e os dois o veem apagar', { timeout: 20000 }, async () => {
  const srv = await startServer({ port: 0, host: '127.0.0.1' });
  const open = (name) => {
    const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/ws`);
    const msgs = [];
    ws.on('message', (d) => msgs.push(JSON.parse(d.toString())));
    return { ws, msgs, name, ready: new Promise((r) => ws.once('open', r)) };
  };
  const waitFor = (c, pred, ms = 8000) => new Promise((resolve, reject) => {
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
    a.ws.send(JSON.stringify({ t: MSG.JOIN, room: 'tinta-real', name: 'A', map: 'treino' }));
    await waitFor(a, (m) => m.t === MSG.WELCOME);
    b.ws.send(JSON.stringify({ t: MSG.JOIN, room: 'tinta-real', name: 'B', map: 'treino' }));
    await waitFor(b, (m) => m.t === MSG.WELCOME);
    a.ws.send(JSON.stringify(encodeState(FAST, 1)));
    b.ws.send(JSON.stringify(encodeState(STILL, 1)));
    const litA = await waitFor(a, (m) => m.t === MSG.UV && m.b.some(([, ms]) => ms > 0));
    const litB = await waitFor(b, (m) => m.t === MSG.UV && m.b.some(([, ms]) => ms > 0));
    assert.deepEqual(litB, litA, 'B recebeu do servidor o mesmo estado que A (B não acenderia nada sozinho, está parado longe)');
    const lit = await waitFor(a, (m) => m.t === MSG.UV_LIT);
    assert.ok(lit.b.length > 0, 'F4-06: A, quem acendeu, recebeu uvLit');
    assert.equal(b.msgs.some((m) => m.t === MSG.UV_LIT), false, 'B não acendeu nada: sem uvLit');
    // A para: depois do tempo aceso, o servidor manda apagar para os dois.
    a.ws.send(JSON.stringify(encodeState(STILL, 2)));
    const offA = await waitFor(a, (m) => m.t === MSG.UV && m.b.some(([, ms]) => ms === 0));
    const offB = await waitFor(b, (m) => m.t === MSG.UV && m.b.some(([, ms]) => ms === 0));
    assert.deepEqual(offB, offA, 'apagou para os dois na mesma mensagem');
  } finally {
    a.ws.terminate();
    b.ws.terminate();
    await srv.close();
  }
});
