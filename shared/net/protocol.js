// Protocolo de rede das salas (F3-01). Código puro: roda no servidor, no cliente e nos testes.
//
// Mensagens (JSON curto, o campo "t" é o tipo):
//   servidor -> cliente  hello         { t, v, id }                  ao conectar
//   cliente -> servidor  join          { t, room?, name? }           entrar numa sala
//   servidor -> cliente  welcome       { t, id, room, players }      entrou; lista completa
//   servidor -> outros   playerJoined  { t, player: { id, name } }   alguém entrou
//   cliente -> servidor  leave         { t }                         sair da sala
//   servidor -> cliente  left          { t, room }                   saiu
//   servidor -> outros   playerLeft    { t, id }                     alguém saiu, caiu ou sumiu
//   servidor -> cliente  error         { t, code, room? }            pedido recusado (ex.: sala cheia)
//   cliente -> servidor  ping / servidor -> cliente  pong            "continuo aqui" (desde a F0-02)
import { NET } from '../constants.js';
import { validateRoomCode } from './roomCode.js';

export const PROTOCOL_VERSION = 1;

export const MSG = Object.freeze({
  HELLO: 'hello',
  PING: 'ping',
  PONG: 'pong',
  JOIN: 'join',
  LEAVE: 'leave',
  WELCOME: 'welcome',
  LEFT: 'left',
  PLAYER_JOINED: 'playerJoined',
  PLAYER_LEFT: 'playerLeft',
  ERROR: 'error',
});

/** Códigos de erro enviados em { t: 'error', code }. */
export const ERR = Object.freeze({
  ROOM_FULL: 'roomFull',
  NOT_IN_ROOM: 'notInRoom',
});

/** Maior texto aceito num campo antes de limpar (evita trabalhar com textos gigantes). */
const RAW_TEXT_LIMIT = (net) => Math.max(net.ROOM_CODE_MAX_LEN, net.PLAYER_NAME_MAX_LEN) * 4;

/**
 * Limpa o código da sala: minúsculas, só a-z, 0-9 e hífen, cortado no tamanho máximo.
 * Devolve '' quando não sobra nada.
 */
export function sanitizeRoomCode(raw, net = NET) {
  if (typeof raw !== 'string') return '';
  return raw.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, net.ROOM_CODE_MAX_LEN);
}

/**
 * Limpa o nome: tira caracteres de controle e espaços repetidos, corta no máximo.
 * Devolve '' quando não sobra nada (o servidor escolhe "Jogador N").
 */
export function sanitizeName(raw, net = NET) {
  if (typeof raw !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  const clean = raw.replace(/[\u0000-\u001f\u007f-\u009f]/g, '').replace(/\s+/g, ' ').trim();
  return Array.from(clean).slice(0, net.PLAYER_NAME_MAX_LEN).join('').trim();
}

/**
 * Confere uma mensagem que chegou de um cliente (já decodificada do JSON).
 * Devolve a mensagem limpa ({ t, ... } só com os campos conhecidos) ou null se for inválida:
 * tipo desconhecido, campo do tipo errado ou texto grande demais.
 */
export function parseClientMessage(msg, net = NET) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return null;
  switch (msg.t) {
    case MSG.PING:
      return { t: MSG.PING };
    case MSG.LEAVE:
      return { t: MSG.LEAVE };
    case MSG.JOIN: {
      const limit = RAW_TEXT_LIMIT(net);
      for (const key of ['room', 'name']) {
        const v = msg[key];
        if (v === undefined || v === null) continue;
        if (typeof v !== 'string' || v.length > limit) return null;
      }
      // Código da sala: a mesma conferência do endereço (F3-08). Sem código vai para a sala
      // padrão; código com caractere proibido ou grande demais recusa a mensagem.
      let room = net.DEFAULT_ROOM;
      if (typeof msg.room === 'string' && msg.room.trim() !== '') {
        room = validateRoomCode(msg.room, net);
        if (!room) return null;
      }
      return {
        t: MSG.JOIN,
        room,
        name: sanitizeName(msg.name, net),
      };
    }
    default:
      return null;
  }
}

/** Estado da sala visto pelo cliente. */
export function createRoomView() {
  return { room: null, selfId: null, players: [] };
}

/**
 * Aplica uma mensagem do servidor ao estado da sala do cliente. Devolve um estado novo
 * (não altera o anterior). Mensagens que não mexem na sala devolvem o mesmo objeto.
 */
export function applyServerMessage(view, msg) {
  if (!msg || typeof msg !== 'object') return view;
  switch (msg.t) {
    case MSG.WELCOME:
      if (!Array.isArray(msg.players)) return view;
      return { room: msg.room, selfId: msg.id, players: msg.players.map((p) => ({ id: p.id, name: p.name })) };
    case MSG.PLAYER_JOINED:
      if (!view.room || !msg.player || view.players.some((p) => p.id === msg.player.id)) return view;
      return { ...view, players: [...view.players, { id: msg.player.id, name: msg.player.name }] };
    case MSG.PLAYER_LEFT:
      if (!view.room) return view;
      return { ...view, players: view.players.filter((p) => p.id !== msg.id) };
    case MSG.LEFT:
      return createRoomView();
    default:
      return view;
  }
}
