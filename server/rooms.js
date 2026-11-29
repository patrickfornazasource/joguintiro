// Salas do servidor (F3-01): entrar, sair e lista de jogadores.
//
// Código puro, sem rede: cada cliente é registrado com uma função send(msg) que recebe
// objetos já prontos. O server/app.js liga isso ao WebSocket; os testes ligam a listas.
// O tempo (now, em ms) vem de fora, para os testes controlarem o relógio.
import { NET } from '../shared/constants.js';
import { MSG, ERR, parseClientMessage } from '../shared/net/protocol.js';

/**
 * Cria o gerenciador de salas.
 * @param {{ net?: typeof NET }} [opts] net permite testar com outros limites.
 */
export function createRoomManager({ net = NET } = {}) {
  /** id -> { id, send, name, room, lastSeen } */
  const clients = new Map();
  /** código -> Map(id -> cliente), na ordem de entrada */
  const rooms = new Map();
  let nextId = 1;

  const publicPlayer = (c) => ({ id: c.id, name: c.name });

  function broadcast(room, msg, exceptId) {
    const members = rooms.get(room);
    if (!members) return;
    for (const c of members.values()) if (c.id !== exceptId) c.send(msg);
  }

  /** Nome único dentro da sala: "Ana", "Ana (2)"... Sem nome: "Jogador N". */
  function uniqueName(members, wanted) {
    const taken = new Set([...members.values()].map((c) => c.name.toLowerCase()));
    if (!wanted) {
      for (let n = 1; ; n++) if (!taken.has(`jogador ${n}`)) return `Jogador ${n}`;
    }
    if (!taken.has(wanted.toLowerCase())) return wanted;
    for (let n = 2; ; n++) {
      const suffix = ` (${n})`;
      const base = Array.from(wanted).slice(0, Math.max(1, net.PLAYER_NAME_MAX_LEN - suffix.length)).join('');
      const name = base + suffix;
      if (!taken.has(name.toLowerCase())) return name;
    }
  }

  function removeFromRoom(client) {
    const room = client.room;
    if (!room) return null;
    const members = rooms.get(room);
    members?.delete(client.id);
    client.room = null;
    if (!members || members.size === 0) rooms.delete(room);
    else broadcast(room, { t: MSG.PLAYER_LEFT, id: client.id });
    return room;
  }

  function join(client, msg) {
    const room = msg.room;
    if (client.room === room) {
      // Já está nesta sala: só reenvia a lista.
      client.send({ t: MSG.WELCOME, id: client.id, room, players: [...rooms.get(room).values()].map(publicPlayer) });
      return;
    }
    const members = rooms.get(room) ?? new Map();
    if (members.size >= net.MAX_PLAYERS_PER_ROOM) {
      client.send({ t: MSG.ERROR, code: ERR.ROOM_FULL, room });
      return;
    }
    // Trocar de sala: sai da antiga primeiro (os outros de lá são avisados).
    removeFromRoom(client);
    client.name = uniqueName(members, msg.name);
    client.room = room;
    members.set(client.id, client);
    rooms.set(room, members);
    client.send({ t: MSG.WELCOME, id: client.id, room, players: [...members.values()].map(publicPlayer) });
    broadcast(room, { t: MSG.PLAYER_JOINED, player: publicPlayer(client) }, client.id);
  }

  return {
    /** Registra uma conexão nova. Devolve o id do jogador. */
    connect(send, now = Date.now()) {
      const id = `p${nextId++}`;
      clients.set(id, { id, send, name: '', room: null, lastSeen: now });
      return id;
    },

    /**
     * Trata uma mensagem já decodificada do JSON. Qualquer mensagem conta como "notícia"
     * do cliente. Mensagem inválida é ignorada (devolve false) e não mexe em nada.
     */
    handle(id, raw, now = Date.now()) {
      const client = clients.get(id);
      if (!client) return false;
      client.lastSeen = now;
      const msg = parseClientMessage(raw, net);
      if (!msg) return false;
      if (msg.t === MSG.PING) {
        client.send({ t: MSG.PONG });
        return true;
      }
      if (msg.t === MSG.JOIN) {
        join(client, msg);
        return true;
      }
      if (msg.t === MSG.LEAVE) {
        const room = removeFromRoom(client);
        client.send(room ? { t: MSG.LEFT, room } : { t: MSG.ERROR, code: ERR.NOT_IN_ROOM });
        return true;
      }
      return false;
    },

    /**
     * Tira quem está sem notícia há mais de NET.TIMEOUT segundos (sai da sala e é esquecido).
     * Devolve os ids removidos, para o servidor fechar essas conexões.
     */
    sweep(now = Date.now()) {
      const gone = [];
      for (const client of clients.values()) {
        if (now - client.lastSeen > net.TIMEOUT * 1000) gone.push(client.id);
      }
      for (const id of gone) this.disconnect(id);
      return gone;
    },

    /** Conexão caiu ou fechou: sai da sala e esquece o cliente. */
    disconnect(id) {
      const client = clients.get(id);
      if (!client) return;
      removeFromRoom(client);
      clients.delete(id);
    },

    /** Sala atual do jogador (ou null). */
    roomOf(id) {
      return clients.get(id)?.room ?? null;
    },

    /** Foto das salas: [{ room, players: [{ id, name }] }]. */
    list() {
      return [...rooms.entries()].map(([room, members]) => ({ room, players: [...members.values()].map(publicPlayer) }));
    },

    /** Quantas conexões abertas (dentro ou fora de sala). */
    get connections() {
      return clients.size;
    },
  };
}
