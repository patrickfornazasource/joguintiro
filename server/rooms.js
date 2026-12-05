// Salas do servidor (F3-01): entrar, sair e lista de jogadores.
// Estado dos jogadores (F3-02): guarda o último estado de cada um e, a cada tick(), manda a
// cada jogador um snapshot com os OUTROS da sala.
// Tiros e dano (F3-05): cada sala tem uma partida (server/match.js) que confere os pedidos de
// combate e decide vida, mortes e renascimento. rooms.js só repassa as mensagens e anda o relógio
// dela no tick(). A marca de morto no snapshot é a do servidor, não a que o cliente mandou.
// Placar (F3-07): cada sala tem um placar (shared/net/scoreboard.js) que conta as mortes que a
// partida decidiu. O placar inteiro vai no welcome e para a sala quando um abate ou morte muda; o
// atraso de rede (que cada cliente manda no ping) vai junto, no máximo uma vez a cada NET.PING_INTERVAL.
//
// Tinta UV (F4-03): cada sala tem o estado da Tinta UV (shared/uv/paint.js). A cada tick() o
// servidor acende e apaga os blocos com as auras de todos (playerAura, do último estado de cada um) e
// manda à sala só o que mudou (shared/uv/sync.js); quem entra recebe tudo no welcome. F4-06: quem
// acendeu um bloco apagado recebe uvLit (o bônus de Carga ainda é somado no jogo de cada um, até a F8).
//
// Código puro, sem rede: cada cliente é registrado com uma função send(msg) que recebe
// objetos já prontos. O server/app.js liga isso ao WebSocket; os testes ligam a listas.
// O tempo (now, em ms) vem de fora, para os testes controlarem o relógio.
import { NET, MOVE, UV } from '../shared/constants.js';
import { MSG, ERR, parseClientMessage } from '../shared/net/protocol.js';
import { isNewer, mapBounds, validateState, encodeEntry, encodeSnapshot } from '../shared/net/snapshot.js';
import { getMap } from '../shared/maps/index.js';
import { createUvPaint, stepUvPaint } from '../shared/uv/paint.js';
import { playerAura } from '../shared/uv/aura.js';
import { createUvSync, uvChanges, uvFullState, encodeUv, encodeUvLit } from '../shared/uv/sync.js';
import { pickColorIndex } from '../shared/net/colors.js';
import { createMatch } from './match.js';
import { createScoreboard, encodeScoreRows, encodeScores } from '../shared/net/scoreboard.js';

/** Pedidos de combate que vão para a partida da sala (F3-05). */
const COMBAT = new Set([MSG.HIT, MSG.CAN, MSG.DISCHARGE, MSG.FELL]);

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
   * código -> { map, bounds, match, scores, pingDirty, pingSentAt }: o mapa da sala é o do primeiro
   * jogador que entra (decisão provisória da F3-02; a escolha de mapa de verdade é a F7-05). match: a
   * partida (F3-05). scores: o placar (F3-07); pingDirty: algum atraso de rede mudou desde o último envio.
   * uv: estado da Tinta UV (F4-03), dono da colisão da Tinta UV no mapa da partida; uvSync: o que a
   * sala já sabe dele; uvAt: hora do último passo da Tinta UV (ms).
   */
  const roomInfo = new Map();
  let nextId = 1;

  const publicPlayer = (c) => ({ id: c.id, name: c.name, color: c.color });

  function broadcast(room, msg, exceptId) {
    const members = rooms.get(room);
    if (!members) return;
    for (const c of members.values()) if (c.id !== exceptId) c.send(msg);
  }

  /** Entrega as mensagens da partida (F3-05): { to: id } para um jogador, { to: null } para a sala. */
  function deliver(room, out) {
    const info = roomInfo.get(room);
    let scored = false;
    for (const { to, msg } of out) {
      if (to === null) broadcast(room, msg);
      else rooms.get(room)?.get(to)?.send(msg);
      // F3-07: o placar conta as mortes que a partida decidiu (D7: queda e própria Lata sem abate).
      if (msg.t === MSG.DEATH && info?.scores.onDeath(msg)) scored = true;
    }
    if (scored) sendScores(room, info);
  }

  /** Placar inteiro para a sala (F3-07). */
  function sendScores(room, info) {
    info.pingDirty = false;
    broadcast(room, encodeScores(info.scores.rows()));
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
    roomInfo.get(room)?.match.remove(client.id);
    roomInfo.get(room)?.scores.remove(client.id); // F3-07: some do placar (os outros tiram pelo playerLeft)
    client.room = null;
    client.lastSeq = null;
    client.entry = null;
    client.state = null;
    client.stateAt = null;
    if (!members || members.size === 0) {
      rooms.delete(room);
      roomInfo.delete(room);
    }
    else broadcast(room, { t: MSG.PLAYER_LEFT, id: client.id });
    return room;
  }

  /**
   * Boas-vindas: lista completa, mapa e empurrão ao levar dano da sala (F3-06). Ao entrar, também o
   * ponto onde o jogador começa (spawn), escolhido longe dos outros.
   */
  function welcome(client, room, spawn = null, now = Date.now()) {
    const info = roomInfo.get(room);
    // F4-03: estado inteiro da Tinta UV (blocos acesos e quanto falta), na hora do servidor.
    const msg = { t: MSG.WELCOME, id: client.id, room, players: [...rooms.get(room).values()].map(publicPlayer), map: info.map, empurrao: info.match.knockback, scores: encodeScoreRows(info.scores.rows()), uv: { st: Math.round(now), b: uvFullState(info.uv) } };
    if (spawn) msg.spawn = spawn;
    return msg;
  }

  /**
   * Um passo da Tinta UV da sala (F4-03): auras de todos a partir do último estado (morto não tem
   * aura), acende e apaga, manda à sala o que mudou e avisa quem acendeu (F4-06).
   */
  function stepRoomUv(room, members, info, now) {
    const dt = info.uvAt === null ? 0 : Math.max(0, (now - info.uvAt) / 1000);
    info.uvAt = now;
    const ids = [];
    const auras = [];
    for (const c of members.values()) {
      const st = info.match.stateOf(c.id) ?? c.state;
      if (!st) continue;
      // Estado velho (aba escondida, trava, sinal perdido): sem aura, senão o bloco nunca apaga.
      if (c.stateAt === null || now - c.stateAt > UV.UV_AURA_STATE_MAX_AGE * 1000) continue;
      ids.push(c.id);
      auras.push(playerAura({ ...st, dead: info.match.isDead(c.id) }));
    }
    const r = stepUvPaint(info.uv, auras, dt);
    const changes = uvChanges(info.uv, info.uvSync, now, net);
    if (changes.length) broadcast(room, encodeUv(changes, now));
    // F4-06: cada um que acendeu recebe os blocos dele (dois juntos: os dois recebem).
    const gains = new Map();
    r.lit.forEach((block, k) => {
      for (const a of r.litBy[k]) {
        const id = ids[a];
        if (!gains.has(id)) gains.set(id, []);
        gains.get(id).push(block);
      }
    });
    for (const [id, blocks] of gains) members.get(id)?.send(encodeUvLit(blocks));
  }

  function join(client, msg, now) {
    const room = msg.room;
    if (client.room === room) {
      // Já está nesta sala: só reenvia a lista.
      client.send(welcome(client, room, null, now));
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
      // Tinta UV começa apagada (sem colisão); o servidor acende e apaga no tick() (F4-03). A partida
      // usa a mesma cópia do mapa: Lata e Descarga batem na Tinta UV acesa, como no jogo.
      const uv = createUvPaint(getMap(msg.map)); // id desconhecido vira o mapa padrão
      const map = uv.map;
      // F3-06: quem cria a sala decide o empurrão ao levar dano (?empurrao=1 no endereço). Sem pedido,
      // vale o padrão de shared/constants.js (desligado). Quem entra depois não muda.
      const knockback = typeof msg.empurrao === 'boolean' ? msg.empurrao : undefined;
      roomInfo.set(room, { map: map.id, bounds: mapBounds(map, net), match: createMatch({ map, net, move, knockback }), scores: createScoreboard(net), pingDirty: false, pingSentAt: -Infinity, uv, uvSync: createUvSync(uv), uvAt: null });
    }
    const spawn = roomInfo.get(room).match.add(client.id);
    roomInfo.get(room).scores.add(client.id); // F3-07: começa com zero (os outros põem pelo playerJoined)
    client.send(welcome(client, room, spawn, now));
    broadcast(room, { t: MSG.PLAYER_JOINED, player: publicPlayer(client) }, client.id);
  }

  return {
    /** Registra uma conexão nova. Devolve o id do jogador. */
    connect(send, now = Date.now()) {
      const id = `p${nextId++}`;
      clients.set(id, { id, send, name: '', color: null, room: null, lastSeen: now, lastSeq: null, entry: null, state: null, stateAt: null });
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
        // F3-07: atraso de rede medido pelo cliente, para o placar (vai para a sala no tick()).
        if (client.room && msg.ms !== undefined) {
          const info = roomInfo.get(client.room);
          if (info.scores.setPing(client.id, msg.ms)) info.pingDirty = true;
        }
        return true;
      }
      if (msg.t === MSG.JOIN) {
        join(client, msg, now);
        return true;
      }
      if (msg.t === MSG.STATE) {
        // Fora de sala, velho/repetido ou fora do mapa: ignorado (sem resposta).
        if (!client.room || !isNewer(msg.seq, client.lastSeq)) return false;
        const info = roomInfo.get(client.room);
        if (!validateState(msg, info.bounds, net, move)) return false;
        client.lastSeq = msg.seq;
        // F3-05: ainda marcado como morto depois do renascimento decidido pelo servidor: ignorado.
        if (!info.match.setState(client.id, msg)) return false;
        client.state = msg;
        client.stateAt = now; // F4-03: hora do último estado aceito (validade da aura)
        client.entry = encodeEntry(client.id, { ...msg, dead: info.match.isDead(client.id) }, net);
        return true;
      }
      if (COMBAT.has(msg.t)) {
        // F3-05: pedido de combate. Fora de sala é ignorado; recusas só contam (sem expulsar).
        if (!client.room) return false;
        deliver(client.room, roomInfo.get(client.room).match.handle(client.id, msg, now / 1000));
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
      for (const [room, members] of rooms) {
        // F3-05: o relógio da partida (latas em voo, regeneração, renascimento) anda junto.
        const info = roomInfo.get(room);
        const match = info.match;
        deliver(room, match.advance(now / 1000));
        stepRoomUv(room, members, info, now); // F4-03: Tinta UV da sala
        // F3-07: atraso de rede novo no placar, no máximo uma vez a cada NET.PING_INTERVAL.
        if (info.pingDirty && now - info.pingSentAt >= net.PING_INTERVAL * 1000) {
          info.pingSentAt = now;
          sendScores(room, info);
        }
        if (members.size < 2) continue;
        const entries = [...members.values()].filter((c) => c.state);
        // Marca de morto do servidor em cada linha (o cliente não decide quem está morto).
        // O estado vem da partida: depois do renascimento, o ponto escolhido pelo servidor.
        for (const c of entries) c.entry = encodeEntry(c.id, { ...(match.stateOf(c.id) ?? c.state), dead: match.isDead(c.id) }, net);
        for (const c of members.values()) {
          const others = entries.filter((o) => o.id !== c.id).map((o) => o.entry);
          if (others.length === 0) continue;
          c.send(encodeSnapshot(now, others, { health: match.healthOf(c.id) ?? 0, rejected: match.rejectedTotal(c.id) }, net));
          sent++;
        }
      }
      return sent;
    },

    /**
     * Situação do combate de cada sala (F3-05), para conferir em GET /salas: vida no servidor,
     * morto ou não e os pedidos recusados por motivo de cada jogador.
     */
    combat() {
      return [...rooms.entries()].map(([room, members]) => {
        const match = roomInfo.get(room).match;
        return {
          room,
          empurrao: match.knockback,
          players: [...members.values()].map((c) => ({ id: c.id, health: Math.round(match.healthOf(c.id) ?? 0), dead: match.isDead(c.id), rejected: match.rejectedOf(c.id) })),
        };
      });
    },

    /** Placar da sala (F3-07): linhas na ordem, ou [] sem sala. */
    scores(room) {
      return roomInfo.get(room)?.scores.rows() ?? [];
    },

    /** Estado da Tinta UV da sala (F4-03): tempo que falta de cada bloco (s), ou null sem sala. */
    uvOf(room) {
      return roomInfo.get(room)?.uv.timers.slice() ?? null;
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
