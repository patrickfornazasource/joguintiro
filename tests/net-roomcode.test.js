// F3-08: código da sala, conferência do endereço e link de convite.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NET } from '../shared/constants.js';
import { generateRoomCode, validateRoomCode, roomUrl, inviteUrl } from '../shared/net/roomCode.js';
import { MSG, ERR, parseClientMessage, createRoomView } from '../shared/net/protocol.js';
import { resolveOnline, roomStatus } from '../src/net/client.js';

/** Gerador com semente fixa (mulberry32): o teste dá sempre o mesmo resultado. */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('código gerado tem o tamanho certo e só caracteres permitidos', () => {
  const rand = seeded(42);
  for (let i = 0; i < 500; i++) {
    const code = generateRoomCode(rand);
    assert.equal(code.length, NET.ROOM_CODE_LEN);
    for (const ch of code) assert.ok(NET.ROOM_CODE_ALPHABET.includes(ch), `"${ch}" fora do alfabeto em ${code}`);
    assert.equal(validateRoomCode(code), code, 'o código gerado passa na conferência');
  }
});

test('o alfabeto não tem letras e números que confundem', () => {
  for (const ch of ['0', 'o', '1', 'l', 'i']) assert.ok(!NET.ROOM_CODE_ALPHABET.includes(ch), `"${ch}" não deveria estar no alfabeto`);
  // Os extremos do gerador (0 e quase 1) continuam dentro do alfabeto.
  assert.equal(generateRoomCode(() => 0), NET.ROOM_CODE_ALPHABET[0].repeat(NET.ROOM_CODE_LEN));
  assert.equal(generateRoomCode(() => 0.9999999), NET.ROOM_CODE_ALPHABET.at(-1).repeat(NET.ROOM_CODE_LEN));
});

test('dois códigos seguidos são diferentes', () => {
  const rand = seeded(7);
  const a = generateRoomCode(rand);
  const b = generateRoomCode(rand);
  assert.notEqual(a, b);
  const seen = new Set();
  for (let i = 0; i < 1000; i++) seen.add(generateRoomCode(rand));
  assert.equal(seen.size, 1000, 'mil códigos sem repetir');
});

test('conferência: aceita minúsculas, números e hífen até o tamanho máximo', () => {
  assert.equal(validateRoomCode('abc123'), 'abc123');
  assert.equal(validateRoomCode(' ABC-123 '), 'abc-123', 'maiúsculas e espaços nas pontas são aceitos');
  assert.equal(validateRoomCode('a'.repeat(NET.ROOM_CODE_MAX_LEN)), 'a'.repeat(NET.ROOM_CODE_MAX_LEN));
});

test('conferência: caractere proibido, vazio ou grande demais é recusado', () => {
  for (const bad of ['abc_1', 'a b', 'sala!', 'çã', '../x', '<b>', '', '   ', null, undefined, 42]) {
    assert.equal(validateRoomCode(bad), null, `${JSON.stringify(bad)} deveria ser recusado`);
  }
  assert.equal(validateRoomCode('a'.repeat(NET.ROOM_CODE_MAX_LEN + 1)), null);
});

test('código inválido no endereço é tratado como sem sala (jogo sozinho)', () => {
  assert.equal(resolveOnline('?sala=abc_1', null), null);
  assert.equal(resolveOnline(`?sala=${'a'.repeat(NET.ROOM_CODE_MAX_LEN + 1)}`, null), null);
  assert.deepEqual(resolveOnline('?sala=ABC123&mapa=treino', null), { room: 'abc123', name: '' });
});

test('o servidor usa a mesma conferência do código', () => {
  assert.equal(parseClientMessage({ t: MSG.JOIN, room: 'abc_1' }), null);
  assert.equal(parseClientMessage({ t: MSG.JOIN, room: 'a'.repeat(NET.ROOM_CODE_MAX_LEN + 1) }), null);
  assert.equal(parseClientMessage({ t: MSG.JOIN, room: 'Abc123' }).room, 'abc123');
});

test('o link montado mantém ?mapa= e troca só ?sala=', () => {
  const url = new URL(roomUrl('http://192.168.0.5:5173/?mapa=treino&sala=velha&spawn=2', 'nova12'));
  assert.equal(url.searchParams.get('sala'), 'nova12');
  assert.equal(url.searchParams.get('mapa'), 'treino');
  assert.equal(url.searchParams.get('spawn'), '2');
  assert.equal(url.host, '192.168.0.5:5173', 'usa o endereço da página, nunca localhost fixo');
  assert.equal(new URL(roomUrl('https://jogo.exemplo/', 'abc234')).search, '?sala=abc234');
});

test('o convite tira ?nome= (cada amigo usa o próprio nome) e mantém o resto', () => {
  const url = new URL(inviteUrl('https://jogo.exemplo/?mapa=treino&nome=Ana', 'abc234'));
  assert.equal(url.origin, 'https://jogo.exemplo');
  assert.equal(url.searchParams.get('sala'), 'abc234');
  assert.equal(url.searchParams.get('mapa'), 'treino');
  assert.equal(url.searchParams.has('nome'), false);
});

test('situação da sala na tela: conectando, na sala, sala cheia e sem servidor', () => {
  const base = { status: 'conectando', view: createRoomView(), lastError: null, everConnected: false };
  assert.equal(roomStatus(base).text, 'conectando...');
  const inRoom = roomStatus({ ...base, status: 'conectado', view: { room: 'abc', selfId: 'p1', players: [{}, {}] } });
  assert.equal(inRoom.inRoom, true);
  assert.match(inRoom.text, /2 de 8/);
  const full = roomStatus({ ...base, status: 'conectado', lastError: ERR.ROOM_FULL });
  assert.deepEqual([full.text, full.full], ['sala cheia', true]);
  assert.match(roomStatus({ ...base, status: 'sem servidor' }).text, /não foi possível conectar/);
  assert.match(roomStatus({ ...base, status: 'sem servidor', everConnected: true }).text, /tentando de novo/);
});
