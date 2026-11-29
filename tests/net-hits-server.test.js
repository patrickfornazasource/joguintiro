// F3-05: tiros e dano nas salas do servidor (server/rooms.js) e com o servidor de verdade.
// Teste 22 do plano (marca de morto e vida do servidor no snapshot) e a integração com dois
// clientes de verdade numa porta livre: um acerta o outro, a morte chega aos dois e ele renasce.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { NET, PLAYER, HEALTH, WEAPONS } from '../shared/constants.js';
import { MSG, encodeHit, encodeFell, decodeCombatMessage } from '../shared/net/protocol.js';
import { encodeState, decodeSnapshot, FLAGS } from '../shared/net/snapshot.js';
import { rifleDamage } from '../shared/combat/weapons.js';
import { createRoomManager } from '../server/rooms.js';
import { startServer } from '../server/app.js';
import { getMap } from '../shared/maps/index.js';

const wire = (m) => JSON.parse(JSON.stringify(m));
/** Altura acima de todas as caixas do mapa padrão: nada no caminho do tiro (o servidor não roda a física). */
const SKY = Math.max(...getMap().boxes.map((b) => b.max.y)) + 5;
const state = (x, z, { vz = 0, dead = false } = {}) => ({ pos: { x, y: SKY, z }, vel: { x: 0, y: 0, z: vz }, yaw: 0, pitch: 0, weapon: 'rifle', onGround: false, low: false, wallrun: false, dead });
const eye = (x, z) => ({ x, y: SKY + PLAYER.EYE_HEIGHT, z });

function fakeClient(rooms) {
  const inbox = [];
  const id = rooms.connect((msg) => inbox.push(msg));
  return { id, inbox, of: (t) => inbox.filter((m) => m.t === t), lastOf: (t) => inbox.filter((m) => m.t === t).pop() };
}

test('22. snapshot: a marca de morto é a do servidor (mesmo com o cliente dizendo vivo) e leva a vida do próprio jogador', () => {
  const rooms = createRoomManager();
  const a = fakeClient(rooms);
  const b = fakeClient(rooms);
  rooms.handle(a.id, { t: MSG.JOIN, room: 'r' }, 0);
  rooms.handle(b.id, { t: MSG.JOIN, room: 'r' }, 0);
  rooms.handle(a.id, wire(encodeState(state(0, 0), 1)), 0);
  rooms.handle(b.id, wire(encodeState(state(0, -10), 1)), 0);
  rooms.tick(0);
  assert.equal(decodeSnapshot(a.lastOf(MSG.SNAPSHOT)).players[0].dead, false);
  assert.equal(decodeSnapshot(b.lastOf(MSG.SNAPSHOT)).health, PLAYER.MAX_HEALTH, 'vida do próprio jogador no snapshot');

  // B cai do mapa: o servidor mata e avisa a sala.
  assert.equal(rooms.handle(b.id, wire(encodeFell(1)), 50), true);
  assert.equal(a.lastOf(MSG.DEATH).id, b.id);
  assert.equal(b.lastOf(MSG.DEATH).by, null);
  // B continua mandando "vivo" (cliente desatualizado ou trapaceiro): o snapshot mostra morto.
  rooms.handle(b.id, wire(encodeState(state(0, -10), 2)), 60);
  rooms.tick(100);
  const seen = decodeSnapshot(a.lastOf(MSG.SNAPSHOT)).players[0];
  assert.equal(seen.dead, true);
  assert.ok((a.lastOf(MSG.SNAPSHOT).ps[0].f & FLAGS.DEAD) !== 0);
  assert.equal(decodeSnapshot(b.lastOf(MSG.SNAPSHOT)).health, 0);

  // Depois do tempo de renascer, a sala recebe o respawn e B aparece vivo, no ponto escolhido.
  // (o tick roda NET.TICK_RATE vezes por segundo, como no servidor)
  const period = 1000 / NET.TICK_RATE;
  let now = 100;
  for (; now <= 50 + HEALTH.RESPAWN_DELAY * 1000 - 2 * period; now += period) rooms.tick(now); // morreu em 50 ms
  assert.equal(a.lastOf(MSG.RESPAWN), undefined, 'ainda não renasceu');
  for (; now <= 100 + HEALTH.RESPAWN_DELAY * 1000 + 2 * period; now += period) rooms.tick(now);
  const r = decodeCombatMessage(a.lastOf(MSG.RESPAWN));
  assert.equal(r.id, b.id);
  assert.ok(b.lastOf(MSG.RESPAWN), 'quem renasceu também recebe');
  rooms.tick(now);
  const alive = decodeSnapshot(a.lastOf(MSG.SNAPSHOT)).players[0];
  assert.equal(alive.dead, false);
  assert.deepEqual(alive.pos, r.pos, 'no ponto do renascimento até chegar o estado novo');
  assert.equal(decodeSnapshot(b.lastOf(MSG.SNAPSHOT)).health, PLAYER.MAX_HEALTH);
  // GET /salas mostra a situação do combate.
  const combat = rooms.combat().find((x) => x.room === 'r');
  assert.equal(combat.players.length, 2);
});

test('pedido de combate fora de sala ou malformado é ignorado sem derrubar a sala', () => {
  const rooms = createRoomManager();
  const a = fakeClient(rooms);
  assert.equal(rooms.handle(a.id, wire(encodeFell(1)), 0), false, 'fora de sala');
  rooms.handle(a.id, { t: MSG.JOIN, room: 'r' }, 0);
  assert.equal(rooms.handle(a.id, { t: MSG.HIT, w: 0, ct: 'x' }, 0), false);
  assert.equal(rooms.handle(a.id, { t: MSG.HIT, w: 0, ct: 1, o: [0, 0, 0], a: [0, 0], v: 0, b: 1, h: Array(50).fill(['p2', 0, 1]) }, 0), false);
  rooms.handle(a.id, { t: MSG.PING }, 0);
  assert.equal(a.lastOf(MSG.PONG).t, MSG.PONG, 'a sala segue respondendo');
});

test('integração: dois clientes de verdade, um acerta o outro, a morte chega aos dois e ele renasce', async () => {
  const srv = await startServer({ port: 0, host: '127.0.0.1' });
  const open = (name) => {
    const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/ws`);
    const msgs = [];
    ws.on('message', (d) => msgs.push(JSON.parse(d.toString())));
    // Confere readyState antes: o 'open' pode já ter acontecido.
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
    a.send({ t: MSG.JOIN, room: 'tiros', name: 'A' });
    const wa = await waitFor(a, (m) => m.t === MSG.WELCOME);
    b.send({ t: MSG.JOIN, room: 'tiros', name: 'B' });
    const wb = await waitFor(b, (m) => m.t === MSG.WELCOME);
    const speed = WEAPONS.SNIPER_HITKILL_SPEED;
    a.send(encodeState(state(0, 0, { vz: -speed }), 1));
    b.send(encodeState(state(0, -10), 1));
    // Os dois estados chegaram ao servidor quando cada um vê o outro no snapshot.
    await waitFor(a, (m) => m.t === MSG.SNAPSHOT && m.ps.some((p) => p.i === wb.id));
    await waitFor(b, (m) => m.t === MSG.SNAPSHOT && m.ps.some((p) => p.i === wa.id));

    const shot = (weapon, ct) => ({ weapon, ct, origin: eye(0, 0), yaw: 0, pitch: 0, speed, burst: 1, hits: [{ targetId: wb.id, part: 'body', dist: 10 - PLAYER.RADIUS }] });
    const t0 = Date.now();
    a.send(encodeHit(shot('rifle', 0)));
    const hurt = decodeCombatMessage(await waitFor(b, (m) => m.t === MSG.DAMAGE));
    assert.equal(hurt.role, 'victim');
    assert.equal(hurt.by, wa.id);
    assert.ok(Math.abs(hurt.health - (PLAYER.MAX_HEALTH - rifleDamage(speed))) < 0.11, `vida ${hurt.health}`);
    const confirm = decodeCombatMessage(await waitFor(a, (m) => m.t === MSG.DAMAGE));
    assert.equal(confirm.role, 'attacker');
    assert.equal(confirm.to, wb.id);

    // Sniper a 21 m/s depois da espera do Rifle (hora do cliente igual à real): mata na hora.
    const wait = WEAPONS.RIFLE_BURST_INTERVAL * 1000 + 50;
    await new Promise((r) => setTimeout(r, Math.max(0, wait - (Date.now() - t0))));
    a.send(encodeHit(shot('sniper', (Date.now() - t0) / 1000)));
    const kill = decodeCombatMessage(await waitFor(b, (m) => m.t === MSG.DAMAGE && m.k === 1));
    assert.equal(kill.health, 0);
    const deathA = await waitFor(a, (m) => m.t === MSG.DEATH);
    const deathB = await waitFor(b, (m) => m.t === MSG.DEATH);
    for (const d of [deathA, deathB]) assert.deepEqual([d.id, d.by], [wb.id, wa.id]);
    assert.ok(a.msgs.some((m) => m.t === MSG.DAMAGE && m.r === 'a' && m.k === 1), 'quem matou recebe a confirmação com a morte');

    // Renasce depois de RESPAWN_DELAY, avisado aos dois.
    const ra = decodeCombatMessage(await waitFor(a, (m) => m.t === MSG.RESPAWN, HEALTH.RESPAWN_DELAY * 1000 + 2000));
    const rb = decodeCombatMessage(await waitFor(b, (m) => m.t === MSG.RESPAWN));
    assert.equal(ra.id, wb.id);
    assert.deepEqual(rb.pos, ra.pos);
    // O snapshot de B volta a mostrar a vida cheia.
    const before = b.msgs.length;
    const snap = await waitFor(b, (m) => m.t === MSG.SNAPSHOT && b.msgs.indexOf(m) >= before);
    assert.equal(decodeSnapshot(snap).health, PLAYER.MAX_HEALTH);
    const salas = await (await fetch(`http://127.0.0.1:${srv.port}/salas`)).json();
    assert.ok(salas.combate.some((r) => r.room === 'tiros'));
  } finally {
    a.ws.terminate();
    b.ws.terminate();
    await srv.close();
  }
});
