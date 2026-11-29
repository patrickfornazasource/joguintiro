// Salas do servidor (F3-01): entrar, sair e lista de jogadores.
// Estado dos jogadores (F3-02): guarda o último estado de cada um e, a cada tick(), manda a
// cada jogador um snapshot com os OUTROS da sala.
//
// Código puro, sem rede: cada cliente é registrado com uma função send(msg) que recebe
// objetos já prontos. O server/app.js liga isso ao WebSocket; os testes ligam a listas.
// O tempo (now, em ms) vem de fora, para os testes controlarem o relógio.
import { NET, MOVE } from '../shared/constants.js';
import { MSG, ERR, parseClientMessage } from '../shared/net/protocol.js';
import { isNewer, mapBounds, validateState, encodeEntry, encodeSnapshot } from '../shared/net/snapshot.js';
import { getMap } from '../shared/maps/index.js';
import { pickColorIndex } from '../shared/net/colors.js';

/**
 * Cria o gerenciador de salas.
 * @param {{ net?: typeof NET }} [opts] net permite testar com outros limites.
 */
export function createRoomManager({ net = NET, move = MOVE } = {}) {
  /**
   * id -> { id, send, name, color, room, lastSeen, lastSeq, entry } (entry: último estado aceito, pronto
   * para repassar; color: posição em PLAYER_COLORS, F3-04)
   */
  const clients = new Map();
  /** código -> Map(id -> cliente), na ordem de entrada */
  const rooms = new Map();
  /**
   * código -> { map, bounds }: o mapa da sala é o do primeiro jogador que entra (decisão
   * provisória da F3-02; a escolha de mapa de verdade é a F7-05).
   */
  const roomInfo = new Map();
  let nextId = 1;

  const publicPlayer = (c) => ({ id: c.id, name: c.name, color: c.color });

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
    client.lastSeq = null;
    client.entry = null;
    if (!members || members.size === 0) {
      rooms.delete(room);
      roomInfo.delete(room);
    }
    else broadcast(room, { t: MSG.PLAYER_LEFT, id: client.id });
    return room;
  }

  function join(client, msg) {
    const room = msg.room;
    if (client.room === room) {
      // Já está nesta sala: só reenvia a lista.
      client.send({ t: MSG.WELCOME, id: client.id, room, players: [...rooms.get(room).values()].map(publicPlayer), map: roomInfo.get(room).map });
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
    // F3-04: cor que ninguém da sala usa (quem saiu já liberou a sua ao sair de members).
    client.color = pickColorIndex([...members.values()].map((c) => c.color));
    client.room = room;
    members.set(client.id, client);
    rooms.set(room, members);
    if (!roomInfo.has(room)) {
      const map = getMap(msg.map); // id desconhecido vira o mapa padrão
      roomInfo.set(room, { map: map.id, bounds: mapBounds(map, net) });
    }
    client.send({ t: MSG.WELCOME, id: client.id, room, players: [...members.values()].map(publicPlayer), map: roomInfo.get(room).map });
    broadcast(room, { t: MSG.PLAYER_JOINED, player: publicPlayer(client) }, client.id);
  }

  return {
    /** Registra uma conexão nova. Devolve o id do jogador. */
    connect(send, now = Date.now()) {
      const id = `p${nextId++}`;
      clients.set(id, { id, send, name: '', color: null, room: null, lastSeen: now, lastSeq: null, entry: null });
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
      if (msg.t === MSG.STATE) {
        // Fora de sala, velho/repetido ou fora do mapa: ignorado (sem resposta).
        if (!client.room || !isNewer(msg.seq, client.lastSeq)) return false;
        if (!validateState(msg, roomInfo.get(client.room).bounds, net, move)) return false;
        client.lastSeq = msg.seq;
        client.entry = encodeEntry(client.id, msg, net);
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

    /**
     * Um envio do servidor (NET.TICK_RATE vezes por segundo): cada jogador recebe um snapshot
     * com o último estado dos outros da sala e a hora do servidor. Quem não tem nenhum outro
     * com estado não recebe nada. Devolve quantos snapshots saíram.
     */
    tick(now = Date.now()) {
      let sent = 0;
      for (const members of rooms.values()) {
        if (members.size < 2) continue;
        const entries = [...members.values()].filter((c) => c.entry);
        for (const c of members.values()) {
          const others = entries.filter((o) => o.id !== c.id).map((o) => o.entry);
          if (others.length === 0) continue;
          c.send(encodeSnapshot(now, others));
          sent++;
        }
      }
      return sent;
    },

    /** Mapa da sala (id) ou null. */
    mapOf(room) {
      return roomInfo.get(room)?.map ?? null;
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

    /** Foto das salas: [{ room, players: [{ id, name, color }] }]. */
    list() {
      return [...rooms.entries()].map(([room, members]) => ({ room, players: [...members.values()].map(publicPlayer) }));
    },

    /** Quantas conexões abertas (dentro ou fora de sala). */
    get connections() {
      return clients.size;
    },
  };
}
