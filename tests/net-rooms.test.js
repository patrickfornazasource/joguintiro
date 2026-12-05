// F3-01: regras das salas, sem rede (server/rooms.js e shared/net/protocol.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRoomManager } from '../server/rooms.js';
import { NET } from '../shared/constants.js';
import { MSG, ERR, sanitizeRoomCode, sanitizeName, parseClientMessage, createRoomView, applyServerMessage } from '../shared/net/protocol.js';
import { resolveOnline, NAME_STORAGE_KEY } from '../src/net/client.js';
import { DEFAULT_MAP_ID, getMap } from '../shared/maps/index.js';
import { joinSpawnMessage, applyServerCombat } from '../src/net/client.js';

/** Cliente falso: guarda tudo o que o servidor mandou. */
function fakeClient(rooms) {
  const inbox = [];
  const id = rooms.connect((msg) => inbox.push(msg));
  return { id, inbox, last: () => inbox[inbox.length - 1], of: (t) => inbox.filter((m) => m.t === t) };
}

test('a sala aceita até 8 jogadores (GDD: 2 a 8 por sala)', () => {
  assert.equal(NET.MAX_PLAYERS_PER_ROOM, 8);
});

test('entrar: recebe welcome com o próprio id e a lista; os outros recebem player_joined', () => {
  const rooms = createRoomManager();
  const a = fakeClient(rooms);
  const b = fakeClient(rooms);
  rooms.handle(a.id, { t: MSG.JOIN, name: 'Ana' });
  // O ponto de entrada (spawn) é conferido no teste próprio, mais abaixo.
  // F4-03: a Tinta UV da sala (campo uv) é conferida em tests/net-uv.test.js; aqui, tudo apagado.
  const { spawn, uv, ...welcome } = a.last();
  assert.deepEqual(uv.b, []);
  assert.deepEqual(welcome, { t: MSG.WELCOME, id: a.id, room: NET.DEFAULT_ROOM, players: [{ id: a.id, name: 'Ana', color: 0 }], map: DEFAULT_MAP_ID, empurrao: false, scores: [[a.id, 0, 0, null]] });
  assert.ok(getMap(DEFAULT_MAP_ID).spawns.some((s) => s.x === spawn.x && s.y === spawn.y && s.z === spawn.z), 'começa num ponto de nascimento do mapa');

  rooms.handle(b.id, { t: MSG.JOIN, name: 'Beto' });
  assert.deepEqual(b.last().players.map((p) => p.name), ['Ana', 'Beto']);
  assert.equal(b.last().id, b.id);
  assert.deepEqual(a.last(), { t: MSG.PLAYER_JOINED, player: { id: b.id, name: 'Beto', color: 1 } });
  // Quem entrou não recebe o próprio aviso de entrada.
  assert.equal(b.of(MSG.PLAYER_JOINED).length, 0);
  assert.deepEqual(rooms.list(), [{ room: NET.DEFAULT_ROOM, players: [{ id: a.id, name: 'Ana', color: 0 }, { id: b.id, name: 'Beto', color: 1 }] }]);
});

test('sair: os outros recebem player_left, quem saiu recebe left e some da lista', () => {
  const rooms = createRoomManager();
  const a = fakeClient(rooms);
  const b = fakeClient(rooms);
  rooms.handle(a.id, { t: MSG.JOIN });
  rooms.handle(b.id, { t: MSG.JOIN });
  rooms.handle(a.id, { t: MSG.LEAVE });
  assert.deepEqual(a.last(), { t: MSG.LEFT, room: NET.DEFAULT_ROOM });
  assert.deepEqual(b.last(), { t: MSG.PLAYER_LEFT, id: a.id });
  assert.equal(rooms.roomOf(a.id), null);
  assert.deepEqual(rooms.list()[0].players.map((p) => p.id), [b.id]);
});

test('sair sem estar numa sala dá erro not_in_room', () => {
  const rooms = createRoomManager();
  const a = fakeClient(rooms);
  rooms.handle(a.id, { t: MSG.LEAVE });
  assert.deepEqual(a.last(), { t: MSG.ERROR, code: ERR.NOT_IN_ROOM });
});

test('a conexão cair conta como sair; sala vazia é apagada', () => {
  const rooms = createRoomManager();
  const a = fakeClient(rooms);
  const b = fakeClient(rooms);
  rooms.handle(a.id, { t: MSG.JOIN });
  rooms.handle(b.id, { t: MSG.JOIN });
  rooms.disconnect(b.id);
  assert.deepEqual(a.last(), { t: MSG.PLAYER_LEFT, id: b.id });
  assert.equal(rooms.connections, 1);
  rooms.disconnect(a.id);
  assert.deepEqual(rooms.list(), []);
  assert.equal(rooms.connections, 0);
});

test('o nono jogador recebe sala cheia e não entra', () => {
  const rooms = createRoomManager();
  const players = Array.from({ length: NET.MAX_PLAYERS_PER_ROOM }, () => fakeClient(rooms));
  for (const p of players) rooms.handle(p.id, { t: MSG.JOIN });
  const extra = fakeClient(rooms);
  rooms.handle(extra.id, { t: MSG.JOIN });
  assert.deepEqual(extra.last(), { t: MSG.ERROR, code: ERR.ROOM_FULL, room: NET.DEFAULT_ROOM });
  assert.equal(rooms.roomOf(extra.id), null);
  assert.equal(rooms.list()[0].players.length, NET.MAX_PLAYERS_PER_ROOM);
  // Ninguém de dentro foi avisado de uma entrada que não aconteceu.
  assert.equal(players[0].of(MSG.PLAYER_JOINED).length, NET.MAX_PLAYERS_PER_ROOM - 1);
  // Abriu uma vaga: agora entra.
  rooms.disconnect(players[3].id);
  rooms.handle(extra.id, { t: MSG.JOIN });
  assert.equal(extra.last().t, MSG.WELCOME);
});

test('o limite vem da configuração (sala de 2 recusa o terceiro)', () => {
  const rooms = createRoomManager({ net: { ...NET, MAX_PLAYERS_PER_ROOM: 2 } });
  const [a, b, c] = [fakeClient(rooms), fakeClient(rooms), fakeClient(rooms)];
  for (const p of [a, b, c]) rooms.handle(p.id, { t: MSG.JOIN });
  assert.equal(c.last().code, ERR.ROOM_FULL);
});

test('salas diferentes não se misturam', () => {
  const rooms = createRoomManager();
  const a = fakeClient(rooms);
  const b = fakeClient(rooms);
  rooms.handle(a.id, { t: MSG.JOIN, room: 'abc123' });
  rooms.handle(b.id, { t: MSG.JOIN, room: 'xyz' });
  assert.equal(a.of(MSG.PLAYER_JOINED).length, 0);
  assert.deepEqual(b.last().players.map((p) => p.id), [b.id]);
  assert.equal(rooms.list().length, 2);
});

test('trocar de sala sai da antiga (avisando quem ficou) e entra na nova', () => {
  const rooms = createRoomManager();
  const a = fakeClient(rooms);
  const b = fakeClient(rooms);
  rooms.handle(a.id, { t: MSG.JOIN, room: 'um' });
  rooms.handle(b.id, { t: MSG.JOIN, room: 'um' });
  rooms.handle(a.id, { t: MSG.JOIN, room: 'dois' });
  assert.deepEqual(b.last(), { t: MSG.PLAYER_LEFT, id: a.id });
  assert.equal(rooms.roomOf(a.id), 'dois');
  assert.deepEqual(rooms.list().map((r) => [r.room, r.players.length]), [['um', 1], ['dois', 1]]);
});

test('entrar de novo na mesma sala só reenvia a lista, sem duplicar', () => {
  const rooms = createRoomManager();
  const a = fakeClient(rooms);
  const b = fakeClient(rooms);
  rooms.handle(a.id, { t: MSG.JOIN });
  rooms.handle(b.id, { t: MSG.JOIN });
  rooms.handle(a.id, { t: MSG.JOIN });
  assert.equal(a.last().t, MSG.WELCOME);
  assert.equal(a.last().players.length, 2);
  assert.equal(b.of(MSG.PLAYER_JOINED).length, 0);
  assert.equal(b.of(MSG.PLAYER_LEFT).length, 0);
});

test('nomes: sem nome vira "Jogador N"; nome repetido ganha número', () => {
  const rooms = createRoomManager();
  const [a, b, c, d] = [fakeClient(rooms), fakeClient(rooms), fakeClient(rooms), fakeClient(rooms)];
  rooms.handle(a.id, { t: MSG.JOIN });
  rooms.handle(b.id, { t: MSG.JOIN, name: '   ' });
  rooms.handle(c.id, { t: MSG.JOIN, name: 'Ana' });
  rooms.handle(d.id, { t: MSG.JOIN, name: 'ana' });
  assert.deepEqual(rooms.list()[0].players.map((p) => p.name), ['Jogador 1', 'Jogador 2', 'Ana', 'ana (2)']);
});

test('ids são únicos por conexão', () => {
  const rooms = createRoomManager();
  const ids = new Set(Array.from({ length: 20 }, () => rooms.connect(() => {})));
  assert.equal(ids.size, 20);
});

test('mensagem inválida é ignorada sem derrubar a sala', () => {
  const rooms = createRoomManager();
  const a = fakeClient(rooms);
  const b = fakeClient(rooms);
  rooms.handle(a.id, { t: MSG.JOIN, name: 'Ana' });
  const before = JSON.stringify(rooms.list());
  const inboxBefore = a.inbox.length;
  const bads = [null, 42, 'join', [], { t: 'qualquer' }, { t: MSG.JOIN, name: 'x'.repeat(10000) }, { t: MSG.JOIN, room: { a: 1 } }, { t: MSG.JOIN, name: 7 }];
  for (const bad of bads) assert.equal(rooms.handle(b.id, bad), false, String(JSON.stringify(bad)).slice(0, 40));
  assert.equal(rooms.handle('p999', { t: MSG.JOIN }), false, 'id desconhecido');
  assert.equal(JSON.stringify(rooms.list()), before);
  assert.equal(a.inbox.length, inboxBefore);
  assert.equal(b.inbox.length, 0);
  // A sala continua funcionando depois do lixo.
  rooms.handle(b.id, { t: MSG.JOIN, name: 'Beto' });
  assert.equal(a.last().t, MSG.PLAYER_JOINED);
});

test('conferência das mensagens: só tipos conhecidos e campos limpos', () => {
  assert.equal(parseClientMessage({ t: 'qualquer' }), null);
  assert.equal(parseClientMessage({ t: MSG.WELCOME }), null, 'cliente não manda mensagem de servidor');
  assert.deepEqual(parseClientMessage({ t: MSG.PING, lixo: 1 }), { t: MSG.PING });
  assert.deepEqual(parseClientMessage({ t: MSG.LEAVE }), { t: MSG.LEAVE });
  assert.deepEqual(parseClientMessage({ t: MSG.JOIN, room: ' Abc ', name: ' Ana ', extra: 1 }), { t: MSG.JOIN, room: 'abc', name: 'Ana' });
  // F3-08: código com caractere proibido agora é recusado (antes era limpo para 'abc').
  assert.equal(parseClientMessage({ t: MSG.JOIN, room: 'Abc!', name: 'Ana' }), null);
  assert.deepEqual(parseClientMessage({ t: MSG.JOIN }), { t: MSG.JOIN, room: NET.DEFAULT_ROOM, name: '' });
  assert.equal(parseClientMessage({ t: MSG.JOIN, room: 'a'.repeat(10000) }), null);
});

test('ping responde pong', () => {
  const rooms = createRoomManager();
  const a = fakeClient(rooms);
  rooms.handle(a.id, { t: MSG.PING });
  assert.deepEqual(a.last(), { t: MSG.PONG });
});

test(`jogador sem notícia por mais de ${NET.TIMEOUT} s sai da sala`, () => {
  const rooms = createRoomManager();
  const t0 = 1_000_000;
  const inbox = [];
  const a = rooms.connect((m) => inbox.push(m), t0);
  const b = rooms.connect(() => {}, t0);
  rooms.handle(a, { t: MSG.JOIN }, t0);
  rooms.handle(b, { t: MSG.JOIN }, t0);
  // a manda ping a cada NET.PING_INTERVAL; b fica mudo.
  let now = t0;
  while (now < t0 + NET.TIMEOUT * 1000) {
    now += NET.PING_INTERVAL * 1000;
    rooms.handle(a, { t: MSG.PING }, now);
  }
  now = t0 + NET.TIMEOUT * 1000;
  assert.deepEqual(rooms.sweep(now), [], 'no limite exato ainda não sai');
  now += 1;
  assert.deepEqual(rooms.sweep(now), [b]);
  assert.equal(rooms.roomOf(b), null);
  assert.deepEqual(inbox[inbox.length - 1], { t: MSG.PLAYER_LEFT, id: b });
  assert.deepEqual(rooms.list()[0].players.map((p) => p.id), [a]);
  assert.equal(rooms.connections, 1);
});

test('mensagem inválida também conta como notícia (o cliente está lá)', () => {
  const rooms = createRoomManager();
  const a = rooms.connect(() => {}, 0);
  rooms.handle(a, { t: 'qualquer' }, NET.TIMEOUT * 1000);
  assert.deepEqual(rooms.sweep(NET.TIMEOUT * 1000 + 1), []);
});

test('código da sala: minúsculas, só letras, números e hífen, com limite de tamanho', () => {
  assert.equal(sanitizeRoomCode(undefined), '');
  assert.equal(sanitizeRoomCode('!!!'), '');
  assert.equal(sanitizeRoomCode(' Abc-123_x '), 'abc-123x');
  assert.equal(sanitizeRoomCode('a/../b c'), 'abc');
  assert.equal(sanitizeRoomCode('x'.repeat(100)).length, NET.ROOM_CODE_MAX_LEN);
});

test('nome: tira caracteres de controle e espaços extras, com limite de tamanho', () => {
  assert.equal(sanitizeName(42), '');
  assert.equal(sanitizeName('  Ana \n  Maria\u0007 '), 'Ana Maria');
  assert.equal(sanitizeName('y'.repeat(100)).length, NET.PLAYER_NAME_MAX_LEN);
});

/** Armazenamento falso do navegador. */
function fakeStorage() {
  const data = new Map();
  return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)) };
}

test('modo online só liga com ?sala= no endereço', () => {
  assert.equal(resolveOnline('', fakeStorage()), null);
  assert.equal(resolveOnline('?mapa=treino&nome=Ana', fakeStorage()), null);
  assert.deepEqual(resolveOnline('?sala=Teste-1', fakeStorage()), { room: 'teste-1', name: '' });
  // F3-08: código com caractere proibido é tratado como sem sala (antes era limpo para 'teste1').
  assert.equal(resolveOnline('?sala=Teste_1', fakeStorage()), null);
  assert.deepEqual(resolveOnline('?sala=', fakeStorage()), { room: NET.DEFAULT_ROOM, name: '' });
});

test('o nome vem de ?nome= e fica guardado para a próxima vez', () => {
  const storage = fakeStorage();
  assert.deepEqual(resolveOnline('?sala=abc&nome=Ana', storage), { room: 'abc', name: 'Ana' });
  assert.equal(storage.getItem(NAME_STORAGE_KEY), 'Ana');
  assert.deepEqual(resolveOnline('?sala=abc', storage), { room: 'abc', name: 'Ana' });
});

test('cliente: a lista acompanha welcome, player_joined, player_left e left', () => {
  let v = createRoomView();
  v = applyServerMessage(v, { t: MSG.PLAYER_JOINED, player: { id: 'p9', name: 'X' } });
  assert.deepEqual(v.players, [], 'fora de sala ignora avisos');
  v = applyServerMessage(v, { t: MSG.WELCOME, id: 'p1', room: 'r', players: [{ id: 'p1', name: 'A' }] });
  v = applyServerMessage(v, { t: MSG.PLAYER_JOINED, player: { id: 'p2', name: 'B' } });
  v = applyServerMessage(v, { t: MSG.PLAYER_JOINED, player: { id: 'p2', name: 'B' } });
  assert.deepEqual(v.players.map((p) => p.id), ['p1', 'p2']);
  const before = v;
  v = applyServerMessage(v, { t: MSG.PLAYER_LEFT, id: 'p2' });
  assert.deepEqual(v.players.map((p) => p.id), ['p1']);
  assert.equal(before.players.length, 2, 'não altera o estado anterior');
  assert.equal(v.selfId, 'p1');
  v = applyServerMessage(v, { t: MSG.LEFT, room: 'r' });
  assert.deepEqual(v, createRoomView());
});

test('entrar na sala: cada jogador começa num ponto de nascimento diferente, longe dos outros', () => {
  const rooms = createRoomManager();
  const spawns = getMap(DEFAULT_MAP_ID).spawns;
  const players = Array.from({ length: Math.min(spawns.length, 4) }, () => fakeClient(rooms));
  const key = (s) => `${s.x},${s.y},${s.z}`;
  const got = players.map((p) => {
    rooms.handle(p.id, { t: MSG.JOIN, name: 'X' });
    const w = p.of(MSG.WELCOME).at(-1);
    assert.ok(w.spawn, 'o welcome traz o ponto de entrada');
    assert.ok(spawns.some((s) => key(s) === key(w.spawn)), 'é um ponto de nascimento do mapa');
    return key(w.spawn);
  });
  // Antes todos entravam no mesmo lugar, um dentro do outro (achado do Testador de Fase na F3).
  assert.equal(new Set(got).size, got.length, `pontos repetidos: ${got.join(' | ')}`);
});

test('entrar na sala: o ponto escolhido é o mais longe de quem já está jogando', () => {
  const rooms = createRoomManager();
  const spawns = getMap(DEFAULT_MAP_ID).spawns;
  const a = fakeClient(rooms);
  const b = fakeClient(rooms);
  rooms.handle(a.id, { t: MSG.JOIN });
  const sa = a.of(MSG.WELCOME).at(-1).spawn;
  rooms.handle(b.id, { t: MSG.JOIN });
  const sb = b.of(MSG.WELCOME).at(-1).spawn;
  const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
  const farthest = Math.max(...spawns.map((s) => dist(s, sa)));
  assert.ok(Math.abs(dist(sb, sa) - farthest) < 1e-9, 'o segundo nasce no ponto mais longe do primeiro');
});

test('repetir o pedido de entrar na mesma sala não muda o ponto (sem spawn no reenvio)', () => {
  const rooms = createRoomManager();
  const a = fakeClient(rooms);
  rooms.handle(a.id, { t: MSG.JOIN });
  rooms.handle(a.id, { t: MSG.JOIN });
  assert.equal(a.of(MSG.WELCOME).at(-1).spawn, undefined);
});

test('cliente: o ponto do welcome coloca o jogador lá (como um renascimento do servidor)', () => {
  const msg = { t: MSG.WELCOME, id: 'p7', spawn: { x: 3, y: 1, z: -4, yaw: 1.5 } };
  const c = joinSpawnMessage(msg);
  assert.deepEqual(c, { type: 'respawn', id: 'p7', pos: { x: 3, y: 1, z: -4 }, yaw: 1.5 });
  const calls = [];
  applyServerCombat([c], { serverRespawn: (pos, yaw) => calls.push({ pos, yaw }) }, 'p7');
  assert.deepEqual(calls, [{ pos: { x: 3, y: 1, z: -4 }, yaw: 1.5 }]);
  assert.equal(joinSpawnMessage({ t: MSG.WELCOME, id: 'p7' }), null, 'sem spawn (reenvio): nada muda');
  assert.equal(joinSpawnMessage({ t: MSG.WELCOME, id: 'p7', spawn: { x: NaN, y: 0, z: 0 } }), null);
});
