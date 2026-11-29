// F3-02: estado dos jogadores pela rede (shared/net/snapshot.js, server/rooms.js e o servidor real).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { NET, MOVE, PHYSICS, PLAYER } from '../shared/constants.js';
import {
  FLAGS,
  wrapAngle,
  playerState,
  encodeState,
  decodeState,
  isNewer,
  mapBounds,
  validateState,
  encodeEntry,
  encodeSnapshot,
  decodeSnapshot,
  createSendClock,
} from '../shared/net/snapshot.js';
import { MSG, parseClientMessage } from '../shared/net/protocol.js';
import { createRoomManager } from '../server/rooms.js';
import { startServer } from '../server/app.js';
import { advance } from '../shared/loop.js';
import { getMap, DEFAULT_MAP_ID, MAPS } from '../shared/maps/index.js';
import { createSnapshotBuffer } from '../src/net/client.js';

/** Estado de exemplo (metros, m/s, radianos), dentro do mapa padrão. */
function sample(over = {}) {
  return {
    pos: { x: 1.234, y: 0.5, z: -2.345 },
    vel: { x: 10.04, y: -3.26, z: 0.01 },
    yaw: 1.2345,
    pitch: -0.4321,
    weapon: 'can',
    onGround: true,
    low: false,
    wallrun: true,
    dead: false,
    ...over,
  };
}

/** Cliente falso das salas: guarda tudo o que o servidor mandou. */
function fakeClient(rooms) {
  const inbox = [];
  const id = rooms.connect((msg) => inbox.push(msg));
  return { id, inbox, of: (t) => inbox.filter((m) => m.t === t), lastOf: (t) => inbox.filter((m) => m.t === t).pop() };
}

const sendState = (rooms, c, state, seq) => rooms.handle(c.id, JSON.parse(JSON.stringify(encodeState(state, seq))));

// ---------- formato ----------

test('montar e ler o estado devolve os mesmos valores, com o arredondamento (cm, 0,1 m/s, milirradiano)', () => {
  const msg = encodeState(sample(), 7);
  assert.equal(msg.t, MSG.STATE);
  assert.deepEqual(msg.p, [123, 50, -235], 'posição em centímetros inteiros');
  assert.deepEqual(msg.v, [100, -33, 0], 'velocidade em décimos de m/s');
  assert.deepEqual(msg.a, [1235, -432], 'mira em milésimos de radiano');
  assert.equal(msg.w, 2, 'Lata é a vaga 3 (índice 2)');
  assert.equal(msg.f, FLAGS.GROUND | FLAGS.WALLRUN);

  const back = decodeState(JSON.parse(JSON.stringify(msg)));
  assert.equal(back.seq, 7);
  assert.deepEqual(back.pos, { x: 1.23, y: 0.5, z: -2.35 });
  assert.deepEqual(back.vel, { x: 10, y: -3.3, z: 0 });
  assert.equal(back.yaw, 1.235);
  assert.equal(back.pitch, -0.432);
  assert.equal(back.weapon, 'can');
  assert.deepEqual([back.onGround, back.low, back.wallrun, back.dead], [true, false, true, false]);
  // O erro do arredondamento fica dentro de meia unidade.
  for (const k of ['x', 'y', 'z']) assert.ok(Math.abs(back.pos[k] - sample().pos[k]) <= 0.5 / NET.POS_SCALE + 1e-12);
});

test('cada marca de estado vai e volta sozinha', () => {
  for (const key of ['onGround', 'low', 'wallrun', 'dead']) {
    const s = sample({ onGround: false, low: false, wallrun: false, dead: false, [key]: true });
    const back = decodeState(encodeState(s, 1));
    for (const other of ['onGround', 'low', 'wallrun', 'dead']) assert.equal(back[other], other === key, `${key} -> ${other}`);
  }
});

test('o giro horizontal vai entre -PI e PI (o jogo soma o mouse sem dar a volta)', () => {
  assert.ok(Math.abs(wrapAngle(Math.PI * 6 + 0.5) - 0.5) < 1e-9);
  assert.ok(Math.abs(wrapAngle(-Math.PI * 4 - 0.5) + 0.5) < 1e-9);
  const back = decodeState(encodeState(sample({ yaw: 0.3 + Math.PI * 10 }), 1));
  assert.ok(Math.abs(back.yaw - 0.3) < 1e-3);
});

test('playerState lê o jogador do jogo: agachado ou deslizando viram "corpo baixo"', () => {
  const player = { pos: { x: 1, y: 2, z: 3 }, vel: { x: 4, y: 5, z: 6 }, onGround: true, crouching: false, sliding: true, wallrun: null };
  const s = playerState(player, { yaw: 1, pitch: 0.2, weaponId: 'sniper', dead: true });
  assert.deepEqual(s, { pos: { x: 1, y: 2, z: 3 }, vel: { x: 4, y: 5, z: 6 }, yaw: 1, pitch: 0.2, weapon: 'sniper', onGround: true, low: true, wallrun: false, dead: true });
  assert.notEqual(s.pos, player.pos, 'cópia, não o mesmo objeto');
});

test('estado com formato errado é recusado na leitura', () => {
  const ok = encodeState(sample(), 3);
  assert.ok(decodeState(ok));
  const broken = [
    null,
    [],
    { ...ok, s: -1 },
    { ...ok, s: 1.5 },
    { ...ok, s: '3' },
    { ...ok, p: [1, 2] },
    { ...ok, p: [1, 2, 'x'] },
    { ...ok, p: [1, 2, 0.5] },
    { ...ok, p: [1, 2, 1e300] },
    { ...ok, v: null },
    { ...ok, a: [1, 2, 3] },
    { ...ok, w: 4 },
    { ...ok, w: -1 },
    { ...ok, f: 16 },
    { ...ok, f: -1 },
  ];
  for (const m of broken) assert.equal(decodeState(m), null, JSON.stringify(m));
  // Pelo protocolo, state inválido também vira null; o válido sai com o tipo.
  assert.equal(parseClientMessage({ ...ok, w: 99 }), null);
  assert.equal(parseClientMessage(ok).t, MSG.STATE);
});

test('snapshot vai e volta; linha com defeito é pulada', () => {
  const snap = encodeSnapshot(1234.6, [encodeEntry('p1', sample()), { i: 'p2', p: 'lixo' }, encodeEntry('p3', sample({ dead: true }))]);
  assert.equal(snap.t, MSG.SNAPSHOT);
  assert.equal(snap.st, 1235);
  const back = decodeSnapshot(JSON.parse(JSON.stringify(snap)));
  assert.equal(back.time, 1235);
  assert.deepEqual(back.players.map((p) => p.id), ['p1', 'p3']);
  assert.equal(back.players[1].dead, true);
  assert.equal(decodeSnapshot({ t: MSG.SNAPSHOT, ps: [] }), null, 'sem hora');
});

// ---------- servidor: estado velho e inválido ----------

test('estado velho ou repetido é descartado (o servidor fica com o mais novo)', () => {
  const rooms = createRoomManager();
  const a = fakeClient(rooms);
  const b = fakeClient(rooms);
  rooms.handle(a.id, { t: MSG.JOIN, room: 'r' });
  rooms.handle(b.id, { t: MSG.JOIN, room: 'r' });
  assert.equal(isNewer(5, null), true);
  assert.equal(isNewer(5, 5), false);
  assert.equal(isNewer(4, 5), false);

  assert.equal(sendState(rooms, a, sample({ pos: { x: 5, y: 0, z: 0 } }), 5), true);
  assert.equal(sendState(rooms, a, sample({ pos: { x: 4, y: 0, z: 0 } }), 4), false, 'mais velho');
  assert.equal(sendState(rooms, a, sample({ pos: { x: 6, y: 0, z: 0 } }), 5), false, 'repetido');
  rooms.tick(1000);
  assert.equal(decodeSnapshot(b.lastOf(MSG.SNAPSHOT)).players[0].pos.x, 5);
  assert.equal(sendState(rooms, a, sample({ pos: { x: 7, y: 0, z: 0 } }), 9), true, 'pular números vale');
  rooms.tick(1050);
  assert.equal(decodeSnapshot(b.lastOf(MSG.SNAPSHOT)).players[0].pos.x, 7);
});

test('estado fora do mapa (com folga), rápido demais ou fora de sala é ignorado', () => {
  const rooms = createRoomManager();
  const a = fakeClient(rooms);
  const b = fakeClient(rooms);
  assert.equal(sendState(rooms, a, sample(), 1), false, 'fora de sala');
  rooms.handle(a.id, { t: MSG.JOIN, room: 'r' });
  rooms.handle(b.id, { t: MSG.JOIN, room: 'r' });

  const bounds = mapBounds(getMap(DEFAULT_MAP_ID));
  const tol = NET.POS_TOLERANCE;
  const inside = { x: bounds.max.x + tol - 0.5, y: 0, z: 0 };
  const outside = { x: bounds.max.x + tol + 0.5, y: 0, z: 0 };
  assert.equal(sendState(rooms, a, sample({ pos: inside }), 1), true, 'dentro da folga');
  assert.equal(sendState(rooms, a, sample({ pos: outside }), 2), false, 'além da folga em x');
  assert.equal(sendState(rooms, a, sample({ pos: { x: 0, y: -PLAYER.RESPAWN_FALL_DEPTH - tol - 1, z: 0 } }), 3), false, 'caiu fundo demais');
  assert.equal(sendState(rooms, a, sample({ pos: { x: 0, y: -PLAYER.RESPAWN_FALL_DEPTH + 1, z: 0 } }), 4), true, 'caindo antes de renascer');
  assert.equal(sendState(rooms, a, sample({ pos: { x: 0, y: bounds.max.y + tol + 1, z: 0 } }), 5), false, 'alto demais');

  const fast = MOVE.MAX_SPEED * NET.SPEED_TOLERANCE;
  assert.equal(sendState(rooms, a, sample({ vel: { x: fast - 1, y: 0, z: 0 } }), 6), true, 'rápido, mas possível');
  assert.equal(sendState(rooms, a, sample({ vel: { x: fast * 0.8, y: 0, z: fast * 0.8 } }), 7), false, 'rápido demais na horizontal');
  assert.equal(sendState(rooms, a, sample({ vel: { x: 0, y: -(MOVE.MAX_FALL_SPEED * NET.SPEED_TOLERANCE + 2), z: 0 } }), 8), false, 'queda rápida demais');

  // Números quebrados nem passam da leitura; o servidor segue normal depois do lixo.
  assert.equal(rooms.handle(a.id, { ...encodeState(sample(), 9), p: [null, 0, 0] }), false);
  assert.equal(rooms.handle(a.id, { ...encodeState(sample(), 10), a: [99999, 0] }), false, 'mira impossível');
  rooms.tick(1000);
  const seen = decodeSnapshot(b.lastOf(MSG.SNAPSHOT)).players[0];
  assert.equal(seen.vel.x, Math.round((fast - 1) * NET.VEL_SCALE) / NET.VEL_SCALE, 'ficou o último estado aceito');
  assert.equal(validateState(null, bounds), false);
  assert.equal(validateState(sample({ pos: { x: NaN, y: 0, z: 0 } }), bounds), false);
});

test('o mapa da sala é o do primeiro a entrar; mapa desconhecido vira o padrão', () => {
  const ids = Object.keys(MAPS);
  const other = ids.find((id) => id !== DEFAULT_MAP_ID);
  const rooms = createRoomManager();
  const a = fakeClient(rooms);
  const b = fakeClient(rooms);
  rooms.handle(a.id, { t: MSG.JOIN, room: 'r', map: other });
  rooms.handle(b.id, { t: MSG.JOIN, room: 'r', map: DEFAULT_MAP_ID });
  assert.equal(a.lastOf(MSG.WELCOME).map, other);
  assert.equal(b.lastOf(MSG.WELCOME).map, other, 'quem chega depois recebe o mapa da sala');
  assert.equal(rooms.mapOf('r'), other);

  const c = fakeClient(rooms);
  rooms.handle(c.id, { t: MSG.JOIN, room: 'nova', map: 'nao-existe' });
  assert.equal(c.lastOf(MSG.WELCOME).map, DEFAULT_MAP_ID);

  // Sala esvaziou: a próxima pessoa escolhe de novo.
  rooms.disconnect(a.id);
  rooms.disconnect(b.id);
  const d = fakeClient(rooms);
  rooms.handle(d.id, { t: MSG.JOIN, room: 'r', map: DEFAULT_MAP_ID });
  assert.equal(d.lastOf(MSG.WELCOME).map, DEFAULT_MAP_ID);
});

// ---------- servidor: repasse ----------

test('o servidor manda a cada um só os outros jogadores, com a hora do servidor', () => {
  const rooms = createRoomManager();
  const [a, b, c] = [fakeClient(rooms), fakeClient(rooms), fakeClient(rooms)];
  const lone = fakeClient(rooms);
  for (const x of [a, b, c]) rooms.handle(x.id, { t: MSG.JOIN, room: 'r' });
  rooms.handle(lone.id, { t: MSG.JOIN, room: 'sozinho' });
  sendState(rooms, a, sample({ pos: { x: 1, y: 0, z: 0 } }), 1);
  sendState(rooms, b, sample({ pos: { x: 2, y: 0, z: 0 } }), 1);
  sendState(rooms, lone, sample(), 1);
  // c ainda não mandou estado: recebe os outros, mas ninguém recebe c.
  assert.equal(rooms.tick(5000), 3);
  const ids = (x) => decodeSnapshot(x.lastOf(MSG.SNAPSHOT)).players.map((p) => p.id).sort();
  assert.deepEqual(ids(a), [b.id]);
  assert.deepEqual(ids(b), [a.id]);
  assert.deepEqual(ids(c), [a.id, b.id].sort());
  assert.equal(a.lastOf(MSG.SNAPSHOT).st, 5000);
  assert.equal(lone.of(MSG.SNAPSHOT).length, 0, 'sozinho na sala não recebe nada');
  // Quem sai não aparece mais.
  rooms.disconnect(a.id);
  rooms.tick(5050);
  assert.deepEqual(ids(c), [b.id]);
});

// ---------- cliente ----------

test('o envio do cliente sai a 20 por segundo no laço de passo fixo, em qualquer FPS', () => {
  assert.equal(NET.CLIENT_SEND_RATE, 20);
  assert.equal(NET.TICK_RATE, 20);
  // Passo a passo (cada passo é PHYSICS.FIXED_DT), 10 s de jogo.
  const clock = createSendClock(NET.CLIENT_SEND_RATE);
  const steps = Math.round(10 / PHYSICS.FIXED_DT);
  let sent = 0;
  const gaps = new Set();
  let since = 0;
  for (let i = 0; i < steps; i++) {
    since++;
    if (clock.tick(PHYSICS.FIXED_DT)) {
      sent++;
      gaps.add(since);
      since = 0;
    }
  }
  assert.equal(sent, 200);
  assert.deepEqual([...gaps], [Math.round(1 / NET.CLIENT_SEND_RATE / PHYSICS.FIXED_DT)], 'sempre o mesmo número de passos entre envios');

  // Passo que não divide o período (1/50 s: 2,5 passos por envio): a sobra fica para o próximo.
  const odd = createSendClock(NET.CLIENT_SEND_RATE);
  let oddSent = 0;
  for (let i = 0; i < 500; i++) if (odd.tick(1 / 50)) oddSent++;
  assert.equal(oddSent, 200, 'passo de 1/50 s: 200 envios em 10 s');

  // Pelo laço de verdade (advance) com telas de 30, 60, 144 e 240 quadros por segundo.
  for (const fps of [30, 60, 144, 240]) {
    const c = createSendClock(NET.CLIENT_SEND_RATE);
    let acc = 0;
    let n = 0;
    for (let f = 0; f < fps * 10; f++) {
      const r = advance(acc, 1 / fps, PHYSICS.FIXED_DT);
      acc = r.acc;
      for (let s = 0; s < r.steps; s++) if (c.tick(PHYSICS.FIXED_DT)) n++;
    }
    assert.ok(Math.abs(n - 200) <= 1, `${fps} FPS: ${n} envios em 10 s`);
  }
});

test('o cliente guarda os snapshots em ordem, até NET.SNAPSHOT_BUFFER', () => {
  const buf = createSnapshotBuffer(3);
  assert.equal(buf.latest, null);
  for (const t of [100, 150, 200, 250]) assert.equal(buf.push({ time: t, players: [] }, t), true);
  assert.equal(buf.push({ time: 240, players: [] }, 0), false, 'fora de ordem');
  assert.equal(buf.push(null, 0), false);
  assert.deepEqual(buf.list.map((s) => s.time), [150, 200, 250]);
  assert.equal(buf.latest.time, 250);
  assert.ok(NET.SNAPSHOT_BUFFER >= NET.TICK_RATE, 'pelo menos 1 s de snapshots');
});

// ---------- banda ----------

/** Pior caso de números (posição longe, velocidade no limite, ids longos). */
function worstState(i) {
  return sample({
    pos: { x: -9999.99 + i, y: -999.99, z: -9999.99 },
    vel: { x: -MOVE.MAX_SPEED, y: -MOVE.MAX_FALL_SPEED, z: -MOVE.MAX_SPEED },
    yaw: -3.14159,
    pitch: -1.5707,
    weapon: 'sniper',
    onGround: true,
    low: true,
    wallrun: true,
    dead: true,
  });
}
/** Bytes por mensagem na rede além do texto (cabeçalho do WebSocket com máscara, folga). */
const FRAME_OVERHEAD = 14;

test('8 jogadores a 20 por segundo ficam abaixo de NET.BANDWIDTH_BUDGET por jogador', () => {
  const n = NET.MAX_PLAYERS_PER_ROOM;
  const others = [];
  for (let i = 1; i < n; i++) others.push(encodeEntry(`p${999990 + i}`, worstState(i)));
  const snapBytes = Buffer.byteLength(JSON.stringify(encodeSnapshot(9999999999999, others))) + FRAME_OVERHEAD;
  const stateBytes = Buffer.byteLength(JSON.stringify(encodeState(worstState(0), 2 ** 31))) + FRAME_OVERHEAD;
  const perPlayer = snapBytes * NET.TICK_RATE + stateBytes * NET.CLIENT_SEND_RATE; // bytes/s: recebe + envia
  const budget = NET.BANDWIDTH_BUDGET * 1024;
  console.log(`  banda F3-02: snapshot ${snapBytes} B, state ${stateBytes} B, ${(perPlayer / 1024).toFixed(1)} KB/s por jogador (teto ${NET.BANDWIDTH_BUDGET})`);
  assert.ok(perPlayer < budget, `${perPlayer} B/s passa do teto de ${budget} B/s`);
  // O servidor real sai com o mesmo tamanho: 8 na sala, o snapshot de um tem 7 linhas.
  const rooms = createRoomManager();
  const clients = Array.from({ length: n }, () => fakeClient(rooms));
  clients.forEach((c, i) => {
    rooms.handle(c.id, { t: MSG.JOIN, room: 'r' });
    sendState(rooms, c, sample({ pos: { x: i, y: 0, z: 0 } }), 1);
  });
  rooms.tick(1);
  assert.equal(clients[0].lastOf(MSG.SNAPSHOT).ps.length, n - 1);
  assert.ok(Buffer.byteLength(JSON.stringify(clients[0].lastOf(MSG.SNAPSHOT))) <= snapBytes);
});

// ---------- integração ----------

test('integração: dois clientes de verdade na mesma sala veem só o outro se mexendo', async () => {
  const srv = await startServer({ port: 0, host: '127.0.0.1' });
  const open = (name) => {
    const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/ws`);
    const msgs = [];
    ws.on('message', (d) => msgs.push(JSON.parse(d.toString())));
    return { ws, msgs, name, ready: new Promise((r) => ws.once('open', r)) };
  };
  const waitFor = (c, pred, ms = 3000) =>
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
    a.ws.send(JSON.stringify({ t: MSG.JOIN, room: 'teste', name: 'A' }));
    await waitFor(a, (m) => m.t === MSG.WELCOME);
    b.ws.send(JSON.stringify({ t: MSG.JOIN, room: 'teste', name: 'B' }));
    const welcome = await waitFor(b, (m) => m.t === MSG.WELCOME);
    assert.equal(welcome.map, DEFAULT_MAP_ID);
    a.ws.send(JSON.stringify(encodeState(sample({ pos: { x: 3, y: 1, z: -4 } }), 1)));
    b.ws.send(JSON.stringify(encodeState(sample({ pos: { x: -1, y: 0, z: 2 } }), 1)));
    const sb = await waitFor(b, (m) => m.t === MSG.SNAPSHOT && m.ps.some((p) => p.i === welcome.players[0].id));
    const sa = await waitFor(a, (m) => m.t === MSG.SNAPSHOT && m.ps.length > 0);
    const seenByB = decodeSnapshot(sb).players;
    assert.equal(seenByB.length, 1);
    assert.deepEqual(seenByB[0].pos, { x: 3, y: 1, z: -4 });
    assert.equal(decodeSnapshot(sa).players[0].id, welcome.id, 'A vê o B');
    assert.ok(a.msgs.filter((m) => m.t === MSG.SNAPSHOT).every((m) => m.ps.every((p) => p.i !== welcome.players[0].id)), 'A nunca recebe a si mesmo');
    // Lixo de um cliente não derruba a sala: B continua recebendo.
    a.ws.send(JSON.stringify({ t: MSG.STATE, s: 2, p: 'lixo' }));
    const before = b.msgs.length;
    await waitFor(b, (m) => m.t === MSG.SNAPSHOT && b.msgs.indexOf(m) >= before);
  } finally {
    a.ws.terminate();
    b.ws.terminate();
    await srv.close();
  }
});
