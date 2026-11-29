// F3-07: placar (Tab) e feed de abates. Contagem do placar (shared/net/scoreboard.js), o servidor
// como dono do placar (server/rooms.js), a leitura no cliente, o feed com limite e tempo
// (src/ui/killFeed.js) e a integração com o servidor de verdade e dois clientes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { NET, PLAYER, HEALTH, WEAPONS, SCOREBOARD } from '../shared/constants.js';
import { MSG, encodeHit, encodeFell, parseClientMessage } from '../shared/net/protocol.js';
import { encodeState } from '../shared/net/snapshot.js';
import {
  createScoreboard, sortScoreRows, killCredit, encodeScores, decodeScoreRows, scoreboardView, cleanPing,
} from '../shared/net/scoreboard.js';
import { createRoomManager } from '../server/rooms.js';
import { startServer } from '../server/app.js';
import { getMap } from '../shared/maps/index.js';
import { pingMessage, nextScores } from '../src/net/client.js';
import { killFeedLine, createKillFeedList } from '../src/ui/killFeed.js';
import { scoreboardCells, exampleScoreboard } from '../src/ui/scoreboard.js';

const wire = (m) => JSON.parse(JSON.stringify(m));
const SKY = Math.max(...getMap().boxes.map((b) => b.max.y)) + 5;
const state = (x, z, { vz = 0 } = {}) => ({ pos: { x, y: SKY, z }, vel: { x: 0, y: 0, z: vz }, yaw: 0, pitch: 0, weapon: 'rifle', onGround: false, low: false, wallrun: false, dead: false });
const eye = (x, z) => ({ x, y: SKY + PLAYER.EYE_HEIGHT, z });
const brief = (rows) => rows.map((r) => [r.id, r.kills, r.deaths]);

function fakeClient(rooms) {
  const inbox = [];
  const id = rooms.connect((msg) => inbox.push(msg));
  return { id, inbox, of: (t) => inbox.filter((m) => m.t === t), lastOf: (t) => inbox.filter((m) => m.t === t).pop() };
}

// ---------------------------------------------------------------------------------------------
// Contagem (código puro)

test('abate soma para quem matou e morte para quem morreu', () => {
  const sb = createScoreboard();
  sb.add('p1');
  sb.add('p2');
  assert.equal(sb.onDeath({ id: 'p2', by: 'p1' }), true);
  assert.deepEqual(sb.of('p1'), { id: 'p1', kills: 1, deaths: 0, ping: null });
  assert.deepEqual(sb.of('p2'), { id: 'p2', kills: 0, deaths: 1, ping: null });
  sb.onDeath({ id: 'p1', by: 'p2' });
  sb.onDeath({ id: 'p1', by: 'p2' });
  assert.deepEqual(brief(sb.rows()), [['p2', 2, 1], ['p1', 1, 2]]);
});

test('morte sem quem matou (queda) e pela própria Lata contam só como morte, sem abate para ninguém', () => {
  const sb = createScoreboard();
  sb.add('p1');
  sb.add('p2');
  sb.onDeath({ id: 'p1', by: null }); // caiu do mapa
  sb.onDeath({ id: 'p1', by: 'p1' }); // a própria Lata
  assert.deepEqual(sb.of('p1'), { id: 'p1', kills: 0, deaths: 2, ping: null }, 'nada de abate (nem negativo)');
  assert.deepEqual(sb.of('p2'), { id: 'p2', kills: 0, deaths: 0, ping: null });
  assert.equal(killCredit({ id: 'p1', by: null }), null);
  assert.equal(killCredit({ id: 'p1', by: 'p1' }), null);
  assert.equal(killCredit({ id: 'p1', by: 'p2' }), 'p2');
});

test('ordem do placar: mais abates primeiro; empate, menos mortes; empate de novo, quem entrou antes', () => {
  const rows = [
    { id: 'p1', kills: 2, deaths: 5 },
    { id: 'p2', kills: 4, deaths: 3 },
    { id: 'p3', kills: 2, deaths: 1 },
    { id: 'p4', kills: 2, deaths: 1 },
    { id: 'p5', kills: 0, deaths: 0 },
  ];
  assert.deepEqual(sortScoreRows(rows).map((r) => r.id), ['p2', 'p3', 'p4', 'p1', 'p5']);
  const sb = createScoreboard();
  for (const id of ['p1', 'p2', 'p3']) sb.add(id);
  sb.onDeath({ id: 'p1', by: 'p3' });
  assert.deepEqual(sb.rows().map((r) => r.id), ['p3', 'p2', 'p1']);
});

test('quem sai some do placar; quem entra (ou volta) começa com zero', () => {
  const sb = createScoreboard();
  sb.add('p1');
  sb.add('p2');
  sb.onDeath({ id: 'p2', by: 'p1' });
  sb.remove('p2');
  assert.deepEqual(sb.rows().map((r) => r.id), ['p1']);
  assert.equal(sb.onDeath({ id: 'p2', by: 'p1' }), false, 'morte de quem já saiu não conta');
  assert.equal(sb.of('p1').kills, 1);
  sb.add('p3');
  assert.deepEqual(sb.of('p3'), { id: 'p3', kills: 0, deaths: 0, ping: null });
  sb.add('p1');
  assert.deepEqual(sb.of('p1'), { id: 'p1', kills: 0, deaths: 0, ping: null }, 'voltar zera');
  sb.remove('p3');
  assert.equal(sb.onDeath({ id: 'p1', by: 'p3' }), true);
  assert.deepEqual(brief(sb.rows()), [['p1', 0, 1]], 'quem matou e já saiu não ganha nada');
});

test('atraso de rede no placar: só número válido, arredondado e com teto', () => {
  const sb = createScoreboard();
  sb.add('p1');
  assert.equal(sb.setPing('p1', 31.6), true);
  assert.equal(sb.of('p1').ping, 32);
  assert.equal(sb.setPing('p1', 32), false, 'igual: não mudou');
  assert.equal(sb.setPing('p1', -1), false);
  assert.equal(sb.setPing('p1', NaN), false);
  assert.equal(sb.setPing('p9', 10), false, 'fora do placar');
  assert.equal(cleanPing(1e9), NET.PING_REPORT_MAX);
});

// ---------------------------------------------------------------------------------------------
// Rede: formato, ping e leitura no cliente

test('placar na rede: ida e volta, e linhas com defeito são recusadas', () => {
  const rows = [{ id: 'p2', kills: 3, deaths: 1, ping: 40 }, { id: 'p1', kills: 0, deaths: 2, ping: null }];
  const msg = wire(encodeScores(rows));
  assert.equal(msg.t, MSG.SCORES);
  assert.deepEqual(decodeScoreRows(msg.s), rows);
  for (const bad of [
    'x',
    [['p1', 1, 1]],
    [['zz', 1, 1, null]],
    [['p1', -1, 1, null]],
    [['p1', 1.5, 1, null]],
    [['p1', 1, 1, 'x']],
    [['p1', 1, 1, NET.PING_REPORT_MAX + 1]],
    Array(NET.MAX_PLAYERS_PER_ROOM + 1).fill(['p1', 0, 0, null]),
  ]) assert.equal(decodeScoreRows(bad), null, JSON.stringify(bad).slice(0, 40));
});

test('ping leva o atraso medido (ms) só depois da primeira resposta; o servidor lê e limita', () => {
  assert.deepEqual(pingMessage(0), { t: MSG.PING });
  assert.deepEqual(pingMessage(0.0234), { t: MSG.PING, ms: 23 });
  assert.deepEqual(parseClientMessage({ t: MSG.PING, ms: 23 }), { t: MSG.PING, ms: 23 });
  assert.deepEqual(parseClientMessage({ t: MSG.PING, ms: 1e7 }), { t: MSG.PING, ms: NET.PING_REPORT_MAX });
  assert.deepEqual(parseClientMessage({ t: MSG.PING, ms: 'x' }), { t: MSG.PING }, 'valor estranho: só o ping');
  assert.deepEqual(parseClientMessage({ t: MSG.PING, ms: -3 }), { t: MSG.PING });
});

test('cliente: guarda o placar do welcome e do scores; com defeito, mantém o anterior', () => {
  let s = nextScores(null, { t: MSG.WELCOME, scores: [['p1', 0, 0, null]] });
  assert.deepEqual(s, [{ id: 'p1', kills: 0, deaths: 0, ping: null }]);
  s = nextScores(s, { t: MSG.SCORES, s: [['p1', 2, 0, 15], ['p2', 0, 2, null]] });
  assert.deepEqual(brief(s), [['p1', 2, 0], ['p2', 0, 2]]);
  assert.equal(nextScores(s, { t: MSG.SCORES, s: 'lixo' }), s);
  assert.equal(nextScores(s, { t: MSG.PONG }), s);
});

test('placar na tela: junta a lista da sala; quem entrou aparece com zero, quem saiu some, você destacado', () => {
  const roster = [{ id: 'p1', name: 'Ana', color: 0 }, { id: 'p3', name: 'Caio', color: 2 }, { id: 'p2', name: 'Beto', color: 1 }];
  const scores = [{ id: 'p2', kills: 3, deaths: 0, ping: 20 }, { id: 'p1', kills: 1, deaths: 2, ping: 35 }, { id: 'p9', kills: 9, deaths: 0, ping: 1 }];
  const rows = scoreboardView(roster, scores, 'p1');
  assert.deepEqual(rows.map((r) => [r.name, r.kills, r.deaths, r.ping, r.self]), [
    ['Beto', 3, 0, 20, false],
    ['Ana', 1, 2, 35, true],
    ['Caio', 0, 0, null, false],
  ]);
  assert.deepEqual(scoreboardCells(rows[1]), { name: 'Ana (você)', kills: '1', deaths: '2', ping: '35 ms' });
  assert.equal(scoreboardCells(rows[2]).ping, '-', 'atraso ainda não medido');
  const ex = exampleScoreboard([{ id: 'fantasma-1', name: 'Fantasma', color: 0 }, { id: 'fantasma-2', name: 'Agachado', color: 1 }]);
  assert.equal(scoreboardView(ex.roster, ex.scores, ex.selfId).length, 3, 'exemplo da captura com três jogadores');
});

// ---------------------------------------------------------------------------------------------
// Servidor (salas sem rede)

test('servidor: queda conta morte sem abate e o placar vai para a sala; quem entra recebe o placar no welcome', () => {
  const rooms = createRoomManager();
  const a = fakeClient(rooms);
  const b = fakeClient(rooms);
  rooms.handle(a.id, { t: MSG.JOIN, room: 'r', name: 'Ana' }, 0);
  rooms.handle(b.id, { t: MSG.JOIN, room: 'r', name: 'Beto' }, 0);
  assert.deepEqual(b.lastOf(MSG.WELCOME).scores, [[a.id, 0, 0, null], [b.id, 0, 0, null]]);
  rooms.handle(b.id, wire(encodeState(state(0, -10), 1)), 0);
  rooms.handle(b.id, wire(encodeFell(1)), 50);
  for (const c of [a, b]) {
    const s = decodeScoreRows(c.lastOf(MSG.SCORES).s);
    assert.deepEqual(brief(s), [[a.id, 0, 0], [b.id, 0, 1]], 'queda: só a morte');
  }
  // Quem entra depois recebe o placar atual e começa com zero.
  const c = fakeClient(rooms);
  rooms.handle(c.id, { t: MSG.JOIN, room: 'r', name: 'Caio' }, 100);
  assert.deepEqual(brief(decodeScoreRows(c.lastOf(MSG.WELCOME).scores)), [[a.id, 0, 0], [c.id, 0, 0], [b.id, 0, 1]]);
  // Quem sai some do placar do servidor.
  rooms.handle(b.id, { t: MSG.LEAVE }, 200);
  assert.deepEqual(rooms.scores('r').map((r) => r.id), [a.id, c.id]);
});

test('servidor: o atraso de rede do ping vai para a sala, no máximo uma vez a cada NET.PING_INTERVAL', () => {
  const rooms = createRoomManager();
  const a = fakeClient(rooms);
  const b = fakeClient(rooms);
  rooms.handle(a.id, { t: MSG.JOIN, room: 'r' }, 0);
  rooms.handle(b.id, { t: MSG.JOIN, room: 'r' }, 0);
  rooms.handle(a.id, { t: MSG.PING, ms: 42 }, 10);
  assert.equal(a.lastOf(MSG.SCORES), undefined, 'só no tick');
  rooms.tick(20);
  for (const c of [a, b]) assert.equal(decodeScoreRows(c.lastOf(MSG.SCORES).s).find((r) => r.id === a.id).ping, 42);
  const sent = b.of(MSG.SCORES).length;
  rooms.handle(b.id, { t: MSG.PING, ms: 17 }, 30);
  rooms.tick(40);
  assert.equal(b.of(MSG.SCORES).length, sent, 'antes de NET.PING_INTERVAL: espera');
  rooms.tick(20 + NET.PING_INTERVAL * 1000);
  assert.equal(b.of(MSG.SCORES).length, sent + 1);
  assert.equal(decodeScoreRows(b.lastOf(MSG.SCORES).s).find((r) => r.id === b.id).ping, 17);
  rooms.tick(20 + 3 * NET.PING_INTERVAL * 1000);
  assert.equal(b.of(MSG.SCORES).length, sent + 1, 'sem mudança: nada novo');
});

// ---------------------------------------------------------------------------------------------
// Feed de abates

test('feed: "Ana [Rifle] Beto", marca de cabeça, e queda ou própria Lata como "Ana caiu"', () => {
  const roster = [{ id: 'p1', name: 'Ana', color: 0 }, { id: 'p2', name: 'Beto', color: 1 }];
  assert.equal(killFeedLine({ id: 'p2', by: 'p1', weapon: 'rifle', headshot: false }, roster).text, 'Ana [Rifle] Beto');
  const head = killFeedLine({ id: 'p2', by: 'p1', weapon: 'sniper', headshot: true }, roster);
  assert.equal(head.headshot, true);
  assert.equal(head.text, 'Ana [Sniper de Carga, cabeça] Beto');
  assert.equal(killFeedLine({ id: 'p1', by: 'p2', weapon: 'discharge', headshot: false }, roster).text, 'Beto [Descarga] Ana');
  assert.equal(killFeedLine({ id: 'p1', by: null, weapon: null, headshot: false }, roster).text, 'Ana caiu');
  const own = killFeedLine({ id: 'p1', by: 'p1', weapon: 'can', headshot: false }, roster);
  assert.equal(own.text, 'Ana caiu');
  assert.equal(own.killer, null);
  const line = killFeedLine({ id: 'p2', by: 'p1', weapon: 'can', headshot: false }, roster);
  assert.notEqual(line.killer.color, line.victim.color, 'cada um com a sua cor');
});

test('feed: no máximo KILL_FEED_MAX linhas (as velhas saem) e cada uma some depois de KILL_FEED_TIME', () => {
  assert.equal(SCOREBOARD.KILL_FEED_MAX, 5);
  assert.equal(SCOREBOARD.KILL_FEED_TIME, 5);
  const feed = createKillFeedList();
  const n = SCOREBOARD.KILL_FEED_MAX + 2;
  for (let i = 0; i < n; i++) {
    feed.add({ text: `linha ${i}` });
    feed.step(0.1);
  }
  assert.equal(feed.lines.length, SCOREBOARD.KILL_FEED_MAX);
  assert.equal(feed.lines[0].text, 'linha 2', 'as mais velhas saíram');
  assert.equal(feed.lines.at(-1).text, `linha ${n - 1}`);
  feed.step(SCOREBOARD.KILL_FEED_TIME - 0.1 * SCOREBOARD.KILL_FEED_MAX - 0.05);
  assert.equal(feed.lines.length, SCOREBOARD.KILL_FEED_MAX, 'ainda no tempo');
  feed.step(0.1);
  assert.equal(feed.lines.length, SCOREBOARD.KILL_FEED_MAX - 1, 'a mais velha passou do tempo');
  feed.step(SCOREBOARD.KILL_FEED_TIME);
  assert.equal(feed.lines.length, 0, 'todas somem');
});

// ---------------------------------------------------------------------------------------------
// Integração: servidor de verdade e dois clientes

test('integração: A mata B pela rede; o placar e a morte chegam iguais aos dois, com o atraso de cada um', async () => {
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
    a.send({ t: MSG.JOIN, room: 'placar', name: 'Ana' });
    const wa = await waitFor(a, (m) => m.t === MSG.WELCOME);
    b.send({ t: MSG.JOIN, room: 'placar', name: 'Beto' });
    const wb = await waitFor(b, (m) => m.t === MSG.WELCOME);
    assert.deepEqual(wb.scores, [[wa.id, 0, 0, null], [wb.id, 0, 0, null]], 'quem entra recebe o placar');
    const speed = WEAPONS.SNIPER_HITKILL_SPEED;
    a.send(encodeState(state(0, 0, { vz: -speed }), 1));
    b.send(encodeState(state(0, -10), 1));
    await waitFor(a, (m) => m.t === MSG.SNAPSHOT && m.ps.some((p) => p.i === wb.id));
    await waitFor(b, (m) => m.t === MSG.SNAPSHOT && m.ps.some((p) => p.i === wa.id));
    // Sniper a toda velocidade: mata na hora.
    a.send(encodeHit({ weapon: 'sniper', ct: 0, origin: eye(0, 0), yaw: 0, pitch: 0, speed, burst: 1, hits: [{ targetId: wb.id, part: 'head', dist: 10 - PLAYER.RADIUS }] }));
    const death = await waitFor(b, (m) => m.t === MSG.DEATH);
    assert.deepEqual([death.id, death.by], [wb.id, wa.id]);
    const sa = await waitFor(a, (m) => m.t === MSG.SCORES);
    const sb = await waitFor(b, (m) => m.t === MSG.SCORES);
    assert.deepEqual(sa.s, sb.s, 'o mesmo placar nas duas abas');
    assert.deepEqual(brief(decodeScoreRows(sa.s)), [[wa.id, 1, 0], [wb.id, 0, 1]]);
    // Cada um manda o atraso que mediu; o placar com os dois chega igual aos dois.
    a.send({ t: MSG.PING, ms: 12 });
    b.send({ t: MSG.PING, ms: 34 });
    const pinged = (m) => m.t === MSG.SCORES && m.s.some((r) => r[0] === wa.id && r[3] === 12) && m.s.some((r) => r[0] === wb.id && r[3] === 34);
    const pa = await waitFor(a, pinged, NET.PING_INTERVAL * 1000 + 3000);
    const pb = await waitFor(b, pinged, NET.PING_INTERVAL * 1000 + 3000);
    assert.deepEqual(pa.s, pb.s);
    // B renasce e cai do mapa: só morte, sem abate para ninguém.
    await waitFor(b, (m) => m.t === MSG.RESPAWN, HEALTH.RESPAWN_DELAY * 1000 + 2000);
    b.send(encodeState(state(0, -10), 2));
    b.send(encodeFell(1));
    const fall = (m) => m.t === MSG.SCORES && m.s.some((r) => r[0] === wb.id && r[2] === 2);
    const fa = await waitFor(a, fall);
    assert.deepEqual(brief(decodeScoreRows(fa.s)), [[wa.id, 1, 0], [wb.id, 0, 2]]);
  } finally {
    a.ws.terminate();
    b.ws.terminate();
    await srv.close();
  }
});
