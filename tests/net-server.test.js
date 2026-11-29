// F3-01: integração com o servidor de verdade (porta livre escolhida pelo sistema).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { startServer, DIST_MISSING_MESSAGE } from '../server/app.js';
import { NET } from '../shared/constants.js';
import { MSG, ERR } from '../shared/net/protocol.js';

let srv;
before(async () => {
  srv = await startServer({ port: 0, host: '127.0.0.1' });
});
after(async () => {
  await srv.close();
});

/** Abre um cliente e devolve funções para esperar a próxima mensagem de um tipo. */
function connect() {
  const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/ws`);
  const queue = [];
  const waiters = [];
  ws.on('message', (data) => {
    const msg = JSON.parse(data.toString());
    const i = waiters.findIndex((w) => w.t === msg.t);
    if (i >= 0) waiters.splice(i, 1)[0].resolve(msg);
    else queue.push(msg);
  });
  const next = (t, ms = 2000) => {
    const i = queue.findIndex((m) => m.t === t);
    if (i >= 0) return Promise.resolve(queue.splice(i, 1)[0]);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`esperava "${t}"`)), ms);
      waiters.push({ t, resolve: (m) => (clearTimeout(timer), resolve(m)) });
    });
  };
  const send = (msg) => ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg));
  const opened = new Promise((r) => ws.once('open', r));
  return { ws, next, send, opened, close: () => new Promise((r) => (ws.once('close', r), ws.close())) };
}

async function getJson(path) {
  const res = await fetch(`http://127.0.0.1:${srv.port}${path}`);
  return res.json();
}

test('hello traz o id; ping responde pong; lixo e texto gigante não derrubam nada', async () => {
  const c = connect();
  const hello = await c.next(MSG.HELLO);
  assert.equal(hello.v, 1);
  assert.match(hello.id, /^p\d+$/);
  c.send({ t: MSG.PING });
  await c.next(MSG.PONG);
  c.send('isto não é json');
  c.send({ t: 'qualquer' });
  c.send({ t: MSG.JOIN, room: 'lixo', name: 'x'.repeat(2000) });
  c.send({ t: MSG.PING });
  await c.next(MSG.PONG); // continua respondendo depois do lixo
  assert.ok(!(await getJson('/salas')).rooms.some((r) => r.room === 'lixo'));

  // Mensagem acima de NET.MAX_MESSAGE_BYTES fecha só aquela conexão; o servidor segue de pé.
  const big = connect();
  await big.opened;
  const closed = new Promise((r) => big.ws.once('close', r));
  big.send('x'.repeat(NET.MAX_MESSAGE_BYTES + 1));
  await closed;
  c.send({ t: MSG.PING });
  await c.next(MSG.PONG);
  await c.close();
});

test('dois jogadores entram, um sai, outro cai: todos veem a lista certa', async () => {
  const a = connect();
  const b = connect();
  const c = connect();
  await Promise.all([a.opened, b.opened, c.opened]);

  a.send({ t: MSG.JOIN, room: 'teste1', name: 'Ana' });
  const wa = await a.next(MSG.WELCOME);
  assert.deepEqual(wa.players.map((p) => p.name), ['Ana']);

  b.send({ t: MSG.JOIN, room: 'teste1', name: 'Beto' });
  const wb = await b.next(MSG.WELCOME);
  assert.deepEqual(wb.players.map((p) => p.name), ['Ana', 'Beto']);
  assert.equal((await a.next(MSG.PLAYER_JOINED)).player.name, 'Beto');

  c.send({ t: MSG.JOIN, room: 'teste1', name: 'Caio' });
  await c.next(MSG.WELCOME);
  await a.next(MSG.PLAYER_JOINED);
  await b.next(MSG.PLAYER_JOINED);

  let salas = await getJson('/salas');
  assert.deepEqual(salas.rooms.find((r) => r.room === 'teste1').players.map((p) => p.name), ['Ana', 'Beto', 'Caio']);

  // Beto sai pelo pedido "leave".
  b.send({ t: MSG.LEAVE });
  assert.equal((await b.next(MSG.LEFT)).room, 'teste1');
  assert.equal((await a.next(MSG.PLAYER_LEFT)).id, wb.id);
  assert.equal((await c.next(MSG.PLAYER_LEFT)).id, wb.id);

  // Caio fecha a aba (conexão cai).
  const cId = (await getJson('/salas')).rooms.find((r) => r.room === 'teste1').players.find((p) => p.name === 'Caio').id;
  c.ws.terminate();
  assert.equal((await a.next(MSG.PLAYER_LEFT)).id, cId);

  salas = await getJson('/salas');
  assert.deepEqual(salas.rooms.find((r) => r.room === 'teste1').players.map((p) => p.name), ['Ana']);

  await a.close();
  await b.close();
  // Sala vazia some da lista.
  for (let i = 0; i < 50 && (await getJson('/salas')).rooms.some((r) => r.room === 'teste1'); i++) {
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.ok(!(await getJson('/salas')).rooms.some((r) => r.room === 'teste1'));
});

test(`sala cheia: o jogador ${NET.MAX_PLAYERS_PER_ROOM + 1} recebe "sala cheia"`, async () => {
  const clients = Array.from({ length: NET.MAX_PLAYERS_PER_ROOM + 1 }, () => connect());
  await Promise.all(clients.map((c) => c.opened));
  for (const c of clients.slice(0, -1)) {
    c.send({ t: MSG.JOIN, room: 'cheia' });
    await c.next(MSG.WELCOME);
  }
  const extra = clients[clients.length - 1];
  extra.send({ t: MSG.JOIN, room: 'cheia' });
  const err = await extra.next(MSG.ERROR);
  assert.equal(err.code, ERR.ROOM_FULL);
  const sala = (await getJson('/salas')).rooms.find((r) => r.room === 'cheia');
  assert.equal(sala.players.length, NET.MAX_PLAYERS_PER_ROOM);
  await Promise.all(clients.map((c) => c.close()));
});

test('servidor de verdade tira da sala quem fica sem notícia (tempo encurtado no teste)', { timeout: 5000 }, async (t) => {
  // Servidor separado com TIMEOUT de 0,3 s para o teste não demorar.
  const quick = await startServer({ port: 0, host: '127.0.0.1', net: { ...NET, TIMEOUT: 0.3 } });
  const url = `ws://127.0.0.1:${quick.port}/ws`;
  const open = (ws) => new Promise((r) => ws.once('open', r));
  const nextOf = (ws, type) => new Promise((r) => ws.on('message', (d) => { const m = JSON.parse(d.toString()); if (m.t === type) r(m); }));
  const alive = new WebSocket(url);
  const mute = new WebSocket(url);
  let pinger = null;
  // Limpeza garantida mesmo se o teste estourar o tempo (senão o processo não termina).
  t.after(async () => {
    clearInterval(pinger);
    alive.terminate();
    mute.terminate();
    await quick.close();
  });
  await Promise.all([open(alive), open(mute)]);
  const aliveWelcome = nextOf(alive, MSG.WELCOME);
  alive.send(JSON.stringify({ t: MSG.JOIN, room: 'sumiu' }));
  await aliveWelcome;
  const muteWelcome = nextOf(mute, MSG.WELCOME);
  mute.send(JSON.stringify({ t: MSG.JOIN, room: 'sumiu' }));
  const muteId = (await muteWelcome).id;

  const left = nextOf(alive, MSG.PLAYER_LEFT);
  const muteClosed = new Promise((r) => mute.once('close', r));
  pinger = setInterval(() => alive.send(JSON.stringify({ t: MSG.PING })), 50);
  assert.equal((await left).id, muteId);
  await muteClosed; // a conexão muda foi fechada pelo servidor
  const players = quick.rooms.list().find((r) => r.room === 'sumiu').players;
  assert.equal(players.length, 1);
  assert.notEqual(players[0].id, muteId);
});

test('/health continua respondendo ok', async () => {
  assert.deepEqual(await getJson('/health'), { ok: true });
});

test('sem o jogo montado, o servidor de salas manda abrir o Vite na porta 5173 (modo dev)', () => {
  assert.match(DIST_MISSING_MESSAGE, /http:\/\/localhost:5173/);
  assert.match(DIST_MISSING_MESSAGE, /npm run dev/);
  assert.match(DIST_MISSING_MESSAGE, /npm run build/);
});
