// F3-04: cor de cada jogador da sala (shared/net/colors.js, server/rooms.js e shared/net/protocol.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRoomManager } from '../server/rooms.js';
import { NET, PLAYER_COLORS } from '../shared/constants.js';
import { MSG, createRoomView, applyServerMessage } from '../shared/net/protocol.js';
import { pickColorIndex, colorOf } from '../shared/net/colors.js';

function fakeClient(rooms) {
  const inbox = [];
  const id = rooms.connect((msg) => inbox.push(msg));
  return { id, inbox, last: () => inbox[inbox.length - 1], of: (t) => inbox.filter((m) => m.t === t) };
}

const colorsIn = (rooms, room) => rooms.list().find((r) => r.room === room).players.map((p) => p.color);

test('a lista tem 8 cores diferentes, começando pelas 4 fluorescentes da ESTETICA.md', () => {
  assert.equal(PLAYER_COLORS.length, NET.MAX_PLAYERS_PER_ROOM, 'uma cor para cada lugar da sala');
  assert.deepEqual(PLAYER_COLORS.slice(0, 4), ['#ff2bd6', '#7dff3a', '#ff8a1f', '#22f2ff']);
  assert.equal(new Set(PLAYER_COLORS.map((c) => c.toLowerCase())).size, PLAYER_COLORS.length, 'nenhuma cor repetida');
  for (const c of PLAYER_COLORS) assert.match(c, /^#[0-9a-f]{6}$/i);
  assert.ok(Object.isFrozen(PLAYER_COLORS));
});

test('pickColorIndex: a primeira cor livre; com todas em uso, a menos usada', () => {
  assert.equal(pickColorIndex([]), 0);
  assert.equal(pickColorIndex([0, 1]), 2);
  assert.equal(pickColorIndex([1, 0, 3]), 2, 'buraco no meio é preenchido');
  assert.equal(pickColorIndex([0, 2], ['a', 'b', 'c']), 1);
  assert.equal(pickColorIndex([0, 1, 2], ['a', 'b', 'c']), 0, 'todas em uso: volta para a primeira');
  assert.equal(pickColorIndex([0, 1, 2, 0], ['a', 'b', 'c']), 1, 'todas em uso: a menos usada');
  assert.equal(pickColorIndex([null, -1, 99, 0]), 1, 'valores estranhos não contam');
});

test('colorOf: posição válida dá a cor; inválida dá a primeira', () => {
  assert.equal(colorOf(3), PLAYER_COLORS[3]);
  assert.equal(colorOf(null), PLAYER_COLORS[0]);
  assert.equal(colorOf(99), PLAYER_COLORS[0]);
  assert.equal(colorOf(1.5), PLAYER_COLORS[0]);
});

test('sala cheia: as 8 cores saem sem repetir, e vão no welcome e no playerJoined', () => {
  const rooms = createRoomManager();
  const players = Array.from({ length: NET.MAX_PLAYERS_PER_ROOM }, () => fakeClient(rooms));
  for (const p of players) rooms.handle(p.id, { t: MSG.JOIN, room: 'cores' });
  const colors = colorsIn(rooms, 'cores');
  assert.equal(new Set(colors).size, NET.MAX_PLAYERS_PER_ROOM, 'nenhuma cor repetida');
  assert.deepEqual(colors, [0, 1, 2, 3, 4, 5, 6, 7]);
  // O último a entrar recebe a lista com as cores de todos.
  assert.deepEqual(players[7].of(MSG.WELCOME)[0].players.map((p) => p.color), colors);
  // O primeiro recebeu um playerJoined com a cor de cada um que entrou depois.
  assert.deepEqual(players[0].of(MSG.PLAYER_JOINED).map((m) => m.player.color), colors.slice(1));
});

test('quem sai libera a cor para o próximo que entrar', () => {
  const rooms = createRoomManager();
  const [a, b, c] = [fakeClient(rooms), fakeClient(rooms), fakeClient(rooms)];
  for (const p of [a, b, c]) rooms.handle(p.id, { t: MSG.JOIN, room: 'cores' });
  assert.deepEqual(colorsIn(rooms, 'cores'), [0, 1, 2]);
  rooms.handle(b.id, { t: MSG.LEAVE });
  const d = fakeClient(rooms);
  rooms.handle(d.id, { t: MSG.JOIN, room: 'cores' });
  assert.equal(d.last().players.find((p) => p.id === d.id).color, 1, 'pega a cor que o Beto liberou');
  // Caiu (desconectou) também libera.
  rooms.disconnect(c.id);
  const e = fakeClient(rooms);
  rooms.handle(e.id, { t: MSG.JOIN, room: 'cores' });
  assert.equal(e.last().players.find((p) => p.id === e.id).color, 2);
  assert.equal(new Set(colorsIn(rooms, 'cores')).size, 3);
});

test('cada sala tem as próprias cores; pedir a mesma sala de novo mantém a cor', () => {
  const rooms = createRoomManager();
  const [a, b] = [fakeClient(rooms), fakeClient(rooms)];
  rooms.handle(a.id, { t: MSG.JOIN, room: 'um' });
  rooms.handle(b.id, { t: MSG.JOIN, room: 'dois' });
  assert.deepEqual(colorsIn(rooms, 'um'), [0]);
  assert.deepEqual(colorsIn(rooms, 'dois'), [0], 'sala diferente começa da primeira cor');
  const c = fakeClient(rooms);
  rooms.handle(c.id, { t: MSG.JOIN, room: 'um' });
  rooms.handle(c.id, { t: MSG.JOIN, room: 'um' });
  assert.deepEqual(colorsIn(rooms, 'um'), [0, 1]);
});

test('cliente: a lista da sala guarda a cor de cada jogador', () => {
  let v = createRoomView();
  v = applyServerMessage(v, { t: MSG.WELCOME, id: 'p1', room: 'r', players: [{ id: 'p1', name: 'A', color: 0 }] });
  v = applyServerMessage(v, { t: MSG.PLAYER_JOINED, player: { id: 'p2', name: 'B', color: 1 } });
  v = applyServerMessage(v, { t: MSG.PLAYER_JOINED, player: { id: 'p3', name: 'C' } });
  assert.deepEqual(v.players, [
    { id: 'p1', name: 'A', color: 0 },
    { id: 'p2', name: 'B', color: 1 },
    { id: 'p3', name: 'C', color: null },
  ]);
});
