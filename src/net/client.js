// Conexão do navegador com o servidor de salas (F3-01).
// Só é criada no modo online (?sala=<código> no endereço). Conecta em /ws no mesmo endereço
// da página (wss:// quando a página é https://), entra na sala e guarda a lista de jogadores.
// Manda ping a cada NET.PING_INTERVAL para o servidor saber que continua aqui. Se o servidor
// cair, o jogo segue sozinho e tenta de novo a cada NET.RECONNECT_DELAY.
// F3-02: manda o estado do próprio jogador NET.CLIENT_SEND_RATE vezes por segundo (chamado no
// laço de passo fixo, ver step()) e guarda os snapshots com os outros jogadores.
// F3-03: cada snapshot vai para a fila de cada outro jogador (shared/net/interpolation.js) e
// acerta o relógio do servidor; others() devolve os outros NET.INTERP_DELAY no passado, lisos.
// F3-05: manda um pedido por disparo (hit, can, discharge) e quando cai do mapa (fell), com a hora
// de jogo desde que entrou na sala (soma dos passos fixos); recebe damage, death e respawn numa fila
// que o main.js lê a cada passo, e a vida do servidor no snapshot.
// F3-07: guarda o placar do servidor (welcome e scores) em state.scores e manda no ping o atraso de
// rede medido aqui, para o placar mostrar o mesmo atraso em todas as abas.
// F4-03: guarda numa fila o estado da Tinta UV que o servidor manda (welcome e uv) e, F4-06, os
// blocos que este jogador acendeu (uvLit); o main.js lê a cada passo (drainUv).
import { NET } from '../../shared/constants.js';
import { MSG, ERR, createRoomView, applyServerMessage, sanitizeName, encodeHit, encodeCan, encodeDischarge, encodeFell, decodeCombatMessage } from '../../shared/net/protocol.js';
import { playerBox } from '../../shared/combat/playerBox.js';
import { validateRoomCode } from '../../shared/net/roomCode.js';
import { encodeState, decodeSnapshot, createSendClock } from '../../shared/net/snapshot.js';
import { createStateBuffer, pushState, sampleState, createServerClock } from '../../shared/net/interpolation.js';
import { decodeScoreRows, cleanPing } from '../../shared/net/scoreboard.js';
import { decodeUv, decodeUvLit } from '../../shared/uv/sync.js';

export const NAME_STORAGE_KEY = 'luzNegra.nome';

/**
 * Lê ?sala= e ?nome= do endereço. Devolve null quando não há sala (modo sozinho).
 * ?sala= vazio usa a sala padrão (F3-01); código com caractere proibido ou grande demais
 * é tratado como sem sala (F3-08). O nome do endereço fica guardado para as próximas vezes.
 */
export function resolveOnline(search, storage) {
  const params = new URLSearchParams(search);
  if (!params.has('sala')) return null;
  const raw = params.get('sala').trim();
  const room = raw === '' ? NET.DEFAULT_ROOM : validateRoomCode(raw);
  if (!room) return null;
  return { room, name: resolveName(search, storage) };
}

/**
 * Empurrão ao levar dano pedido no endereço (F3-06): ?empurrao=1 liga, ?empurrao=0 desliga; sem o
 * parâmetro (ou outro valor), undefined: a sala usa o padrão do servidor (desligado). Só vale para
 * quem cria a sala.
 */
export function resolveKnockback(search) {
  const v = new URLSearchParams(search).get('empurrao');
  if (v === null) return undefined;
  const s = v.trim().toLowerCase();
  if (['1', 'sim', 'ligado', 'true'].includes(s)) return true;
  if (['0', 'nao', 'não', 'desligado', 'false'].includes(s)) return false;
  return undefined;
}

/** Texto curto do empurrão da sala para o painel de depuração (F3-06). */
export function knockbackLabel(empurrao) {
  if (empurrao === true) return 'ligado nesta sala';
  if (empurrao === false) return 'desligado nesta sala';
  return '-';
}

/** Mensagem de entrada na sala (join): mapa (F3-02) e empurrão ao levar dano (F3-06) só quando pedidos. */
export function joinMessage({ room, name, map, empurrao }) {
  const msg = { t: MSG.JOIN, room, name };
  if (map) msg.map = map;
  if (typeof empurrao === 'boolean') msg.empurrao = empurrao;
  return msg;
}

/**
 * Mensagem de ping (F3-07): leva o atraso de rede medido (ms) quando já houve uma resposta.
 * @param {number} rtt tempo de ida e volta medido (s); 0 = ainda não medido
 */
export function pingMessage(rtt) {
  const ms = rtt > 0 ? cleanPing(rtt * 1000) : null;
  return ms === null ? { t: MSG.PING } : { t: MSG.PING, ms };
}

/**
 * Placar guardado pelo cliente depois de uma mensagem do servidor (F3-07): o do welcome ou o de
 * scores. Mensagem com placar com defeito ou sem placar: o anterior continua.
 */
export function nextScores(scores, msg) {
  if (!msg || (msg.t !== MSG.WELCOME && msg.t !== MSG.SCORES)) return scores;
  const rows = decodeScoreRows(msg.t === MSG.WELCOME ? msg.scores : msg.s);
  return rows ?? (msg.t === MSG.WELCOME ? null : scores);
}

/** Nome do jogador: ?nome= do endereço (e guarda) ou o último guardado no navegador. */
export function resolveName(search, storage) {
  let name = sanitizeName(new URLSearchParams(search).get('nome') ?? '');
  try {
    if (name) storage?.setItem(NAME_STORAGE_KEY, name);
    else name = sanitizeName(storage?.getItem(NAME_STORAGE_KEY) ?? '');
  } catch {
    // navegador sem armazenamento: segue sem guardar
  }
  return name;
}

/**
 * Frase curta da situação da sala para a tela inicial (F3-08).
 * @param {{ status: string, view: { room: string|null, players: Array }, lastError: string|null, everConnected: boolean }} state
 * @returns {{ text: string, full: boolean, inRoom: boolean }}
 */
export function roomStatus(state) {
  if (state.view.room) {
    return { text: `na sala, ${state.view.players.length} de ${NET.MAX_PLAYERS_PER_ROOM} jogadores`, full: false, inRoom: true };
  }
  if (state.lastError === ERR.ROOM_FULL) return { text: 'sala cheia', full: true, inRoom: false };
  if (state.status === 'sem servidor') {
    const text = state.everConnected
      ? 'conexão perdida, tentando de novo (o jogo continua sozinho)'
      : 'não foi possível conectar (o jogo continua sozinho)';
    return { text, full: false, inRoom: false };
  }
  return { text: 'conectando...', full: false, inRoom: false };
}

/** Giro e inclinação (rad) de uma direção de comprimento 1 (yaw 0 = -z, como aimDir). */
export function dirAngles(d) {
  return { yaw: Math.atan2(-d.x, -d.z), pitch: Math.asin(Math.max(-1, Math.min(1, d.y))) };
}

/**
 * Pedidos de combate (F3-05) a partir dos eventos de um passo do jogador local, já no formato da
 * rede. Um pedido hit por disparo de raio, mesmo sem acerto (os bagos do Spray do mesmo passo viram
 * um só); um can por lata, um discharge por Descarga e um fell ao cair do mapa.
 * @param {Array} events eventos do passo (player.events)
 * @param {number} ct hora de jogo do cliente (s)
 */
export function combatRequests(events, ct) {
  const out = [];
  let spray = null;
  for (const e of events ?? []) {
    if (!e) continue;
    if (e.type === 'shot') {
      const target = e.hit === 'target' && typeof e.targetId === 'string';
      if (e.weapon === 'spray') {
        if (!spray) {
          spray = { weapon: 'spray', ct, origin: e.origin, ...dirAngles(e.aim ?? e.dir), speed: e.speed ?? 0, burst: 1, hits: [] };
          out.push(spray);
        }
        if (target) spray.hits.push({ targetId: e.targetId, part: e.part, dist: e.dist, ...dirAngles(e.dir) });
        continue;
      }
      out.push({ weapon: e.weapon, ct, origin: e.origin, ...dirAngles(e.dir), speed: e.speed ?? 0, burst: e.burstIndex ?? 1, hits: target ? [{ targetId: e.targetId, part: e.part, dist: e.dist }] : [] });
    } else if (e.type === 'canThrow') {
      out.push({ kind: 'can', ct, origin: e.origin, ...dirAngles(e.dir) });
    } else if (e.type === 'discharge') {
      out.push({ kind: 'discharge', ct, origin: e.origin, ...dirAngles(e.dir), charge: e.spent });
    } else if (e.type === 'fell') {
      out.push({ kind: 'fell', ct });
    }
  }
  return out.map((r) => {
    if (r.kind === 'can') return encodeCan(r);
    if (r.kind === 'discharge') return encodeDischarge(r);
    if (r.kind === 'fell') return encodeFell(r.ct);
    return encodeHit(r);
  });
}

/**
 * Sala online (F3-05): os acertos em outros jogadores calculados aqui ainda não valem (o servidor
 * pode recusar). Tira dos eventos o que acenderia o marcador, o número de dano e o som de acerto;
 * o traço do tiro continua. O que vale chega do servidor (serverHitEvent).
 */
export function scrubRemoteHits(events) {
  return (events ?? []).map((e) => {
    if (!e) return e;
    if (e.type === 'shot' && e.hit === 'target') return { ...e, hit: 'none', part: undefined, damage: 0, killed: false };
    if (e.type === 'explosion') return { ...e, hits: 0, kills: 0, damage: 0, targets: [] };
    if (e.type === 'discharge') return { ...e, hits: 0, damage: 0, targets: [] };
    return e;
  });
}

/**
 * Confirmação de acerto do servidor (damage para quem atirou, já lida) no formato do evento 'shot'
 * que o marcador de acerto e os números de dano já entendem.
 */
export function serverHitEvent(d) {
  return { type: 'shot', weapon: d.weapon ?? 'rifle', hit: 'target', part: d.part, damage: d.amount, killed: d.killed, point: { ...d.point } };
}

/**
 * Aplica no jogador local as mensagens de combate do servidor, na ordem (F3-05): vida (dano e
 * regeneração), empurrão da Lata de outro jogador, morte e renascimento do próprio jogador.
 * @param {Array} messages fila de drainCombat()
 * @param {object} me jogador local (setHealth, applyServerImpulse, serverDeath, serverRespawn)
 * @param {string|null} selfId
 * @returns {{ hits: Array, lastDamage: object|null }} hits: confirmações dos meus acertos já no
 *   formato do evento 'shot' (marcador e números de dano); lastDamage: o último dano que levei
 */
export function applyServerCombat(messages, me, selfId) {
  const hits = [];
  let lastDamage = null;
  for (const c of messages ?? []) {
    if (c.type === 'health') me.setHealth(c.health);
    else if (c.type === 'damage' && c.role === 'attacker') hits.push(serverHitEvent(c));
    else if (c.type === 'damage' && c.role === 'victim') {
      me.setHealth(c.health);
      if (c.impulse) me.applyServerImpulse(c.impulse);
      lastDamage = c;
    } else if (c.type === 'death' && c.id === selfId) me.serverDeath();
    else if (c.type === 'respawn' && c.id === selfId) me.serverRespawn(c.pos, c.yaw);
  }
  return { hits, lastDamage };
}

/**
 * Ponto de entrada mandado pelo servidor no welcome, no formato de renascimento do próprio jogador
 * (applyServerCombat coloca o jogador lá). Sem ponto válido (servidor antigo ou reenvio): null.
 */
export function joinSpawnMessage(msg) {
  const s = msg?.spawn;
  if (!s || typeof msg.id !== 'string' || ![s.x, s.y, s.z].every(Number.isFinite)) return null;
  return { type: 'respawn', id: msg.id, pos: { x: s.x, y: s.y, z: s.z }, yaw: Number.isFinite(s.yaw) ? s.yaw : 0 };
}

/**
 * Mensagem do servidor com Tinta UV (F4-03 e F4-06) no formato da fila do jogo, ou null:
 * { type: 'uv', st, blocks, full } (full: estado inteiro do welcome) ou { type: 'uvLit', blocks }.
 */
export function uvInboxEntry(msg) {
  if (!msg || typeof msg !== 'object') return null;
  if (msg.t === MSG.WELCOME) {
    const u = decodeUv(msg.uv);
    return u && { type: 'uv', ...u, full: true };
  }
  if (msg.t === MSG.UV) {
    const u = decodeUv(msg);
    return u && { type: 'uv', ...u, full: false };
  }
  if (msg.t === MSG.UV_LIT) {
    const blocks = decodeUvLit(msg);
    return blocks && { type: 'uvLit', blocks };
  }
  return null;
}

/** Outros jogadores vivos como alvos do tiro: a caixa da F3-04 (mesma do desenho e do servidor) e o id. */
export function remoteTargets(others) {
  return (others ?? []).filter((o) => o && !o.dead && o.pos).map((o) => ({ ...playerBox(o), id: o.id }));
}

/**
 * Guarda de snapshots recebidos: os mais novos no fim, no máximo `size`. Descarta snapshot com
 * hora do servidor mais velha ou igual à do último guardado (chegou fora de ordem).
 */
export function createSnapshotBuffer(size = NET.SNAPSHOT_BUFFER) {
  const list = [];
  return {
    list,
    push(snap, receivedAt) {
      if (!snap) return false;
      const last = list[list.length - 1];
      if (last && snap.time <= last.time) return false;
      list.push({ ...snap, receivedAt });
      if (list.length > size) list.splice(0, list.length - size);
      return true;
    },
    get latest() {
      return list[list.length - 1] ?? null;
    },
    clear() {
      list.length = 0;
    },
  };
}

/**
 * Movimento suave dos outros jogadores (F3-03): uma fila de estados por jogador e o relógio do
 * servidor. Sem navegador: as horas locais (s) vêm de fora, para os testes controlarem.
 */
export function createRemoteInterpolation(net = NET) {
  const clock = createServerClock(net);
  /** id -> fila de estados */
  const buffers = new Map();
  /** ids do último snapshot (quem não veio saiu da sala ou ainda não mandou estado) */
  let present = [];
  return {
    clock,
    /** Snapshot já lido (decodeSnapshot) chegou na hora local `local` (s). */
    onSnapshot(snap, local) {
      if (!snap) return;
      const time = snap.time / 1000; // ms -> s
      clock.onSnapshot(time, local);
      present = snap.players.map((p) => p.id);
      for (const p of snap.players) {
        let buffer = buffers.get(p.id);
        if (!buffer) buffers.set(p.id, (buffer = createStateBuffer()));
        const { id, ...state } = p;
        pushState(buffer, time, state, net);
      }
      for (const id of buffers.keys()) if (!present.includes(id)) buffers.delete(id);
    },
    /** Outros jogadores na hora de desenho (servidor agora menos NET.INTERP_DELAY). */
    sample(local) {
      const time = clock.renderTime(local);
      if (time === null) return [];
      const out = [];
      for (const id of present) {
        const s = sampleState(buffers.get(id), time, net);
        if (s) out.push({ id, ...s });
      }
      return out;
    },
    /**
     * Alguém saiu da sala (playerLeft). Apaga já o boneco: quando sobra só um jogador o servidor
     * para de mandar snapshot, então não dá para esperar o próximo para notar a saída.
     */
    remove(id) {
      buffers.delete(id);
      present = present.filter((p) => p !== id);
    },
    clear() {
      buffers.clear();
      present = [];
      clock.reset();
    },
  };
}

/**
 * F3-10: endereço do servidor de salas a partir do endereço da página. Mesmo servidor e porta da
 * página, caminho /ws, e conexão segura (wss) quando a página é segura (https), como na nuvem.
 * @param {{ protocol: string, host: string }} loc normalmente window.location
 */
export function serverSocketUrl(loc) {
  return `${loc.protocol === 'https:' ? 'wss' : 'ws'}://${loc.host}/ws`;
}

/**
 * @param {{ room: string, name: string, map?: string, url?: string, onMap?: (mapId: string) => void, empurrao?: boolean }} opts
 *   map: mapa desta aba (o primeiro a entrar escolhe o da sala). onMap: chamado quando a sala usa
 *   outro mapa (o jogo recarrega com o mapa certo). empurrao: empurrão ao levar dano pedido (F3-06;
 *   só vale se esta aba criar a sala).
 */
export function createNetClient({ room, name, map, url, onMap, empurrao } = {}) {
  // F3-05: serverHealth e rejected vêm do snapshot (vida no servidor e pedidos recusados).
  const state = { status: 'conectando', view: createRoomView(), lastError: null, everConnected: false, sent: 0, received: 0, serverHealth: null, rejected: 0, combatSent: 0, scores: null };
  /** Mensagens de combate recebidas (damage, death, respawn), lidas pelo main.js a cada passo. */
  let combatInbox = [];
  /** Tinta UV do servidor (F4-03) e blocos que acendi (F4-06), lidos pelo main.js a cada passo. */
  let uvInbox = [];
  /** Hora de jogo desde que entrou na sala (s): soma dos passos fixos (ct dos pedidos). */
  let gameTime = 0;
  const snapshots = createSnapshotBuffer();
  const sendClock = createSendClock(NET.CLIENT_SEND_RATE);
  const remote = createRemoteInterpolation(NET);
  const localSeconds = () => performance.now() / 1000;
  let pingSentAt = null; // hora local do último ping sem resposta (s)
  let seq = 0;
  let ws = null;
  let stopped = false;
  let retryTimer = null;
  let pingTimer = null;

  const wsUrl = url ?? serverSocketUrl(location);
  const send = (msg) => {
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  };

  function open() {
    if (stopped) return;
    try {
      ws = new WebSocket(wsUrl);
    } catch {
      retry();
      return;
    }
    ws.addEventListener('open', () => {
      state.status = 'conectado';
      state.everConnected = true;
      state.lastError = null;
      send(joinMessage({ room, name, map, empurrao }));
      pingTimer = setInterval(() => {
        pingSentAt = localSeconds();
        send(pingMessage(remote.clock.rtt));
      }, NET.PING_INTERVAL * 1000);
    });
    ws.addEventListener('message', (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (msg && msg.t === MSG.ERROR) state.lastError = msg.code;
      if (msg && msg.t === MSG.SNAPSHOT) {
        const snap = decodeSnapshot(msg);
        if (snapshots.push(snap, performance.now())) {
          state.received++;
          remote.onSnapshot(snap, localSeconds());
          if (snap.health !== undefined) {
            state.serverHealth = snap.health;
            // Na mesma fila do dano, na ordem em que chegou (um snapshot velho não desfaz um dano novo).
            combatInbox.push({ type: 'health', health: snap.health });
          }
          if (snap.rejected !== undefined) state.rejected = snap.rejected;
        }
        return;
      }
      const uv = uvInboxEntry(msg);
      if (uv) uvInbox.push(uv);
      if (msg && (msg.t === MSG.UV || msg.t === MSG.UV_LIT)) return;
      if (msg && (msg.t === MSG.DAMAGE || msg.t === MSG.DEATH || msg.t === MSG.RESPAWN)) {
        const c = decodeCombatMessage(msg);
        if (c) combatInbox.push(c);
        return;
      }
      if (msg && msg.t === MSG.WELCOME) {
        gameTime = 0;
        // Ponto de entrada escolhido pelo servidor (longe dos outros): vai para a fila como um renascimento.
        const spawn = joinSpawnMessage(msg);
        if (spawn) combatInbox.push(spawn);
      }
      state.scores = nextScores(state.scores, msg); // F3-07
      if (msg && msg.t === MSG.SCORES) return;
      if (msg && msg.t === MSG.PONG && pingSentAt !== null) {
        remote.clock.onPong(pingSentAt, localSeconds());
        pingSentAt = null;
      }
      if (msg && msg.t === MSG.PLAYER_LEFT) remote.remove(msg.id);
      state.view = applyServerMessage(state.view, msg);
      if (msg && msg.t === MSG.WELCOME && map && state.view.map && state.view.map !== map) onMap?.(state.view.map);
    });
    ws.addEventListener('close', () => {
      clearInterval(pingTimer);
      state.status = 'sem servidor';
      state.lastError = null;
      state.view = createRoomView();
      snapshots.clear();
      remote.clear();
      pingSentAt = null;
      combatInbox = [];
      uvInbox = [];
      state.serverHealth = null;
      state.scores = null;
      retry();
    });
    ws.addEventListener('error', () => {}); // o 'close' trata
  }

  function retry() {
    if (stopped || retryTimer) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      open();
    }, NET.RECONNECT_DELAY * 1000);
  }

  open();

  return {
    state,
    room,
    snapshots,
    /**
     * Um passo do laço fixo (dt em s). Quando chega a hora (NET.CLIENT_SEND_RATE por segundo),
     * pede o estado do jogador a getState() e manda com o próximo número de sequência.
     * Devolve true quando enviou.
     */
    step(dt, getState) {
      if (state.view.room) gameTime += dt; // F3-05: relógio de jogo dos pedidos de combate
      if (!sendClock.tick(dt)) return false;
      if (!state.view.room || !ws || ws.readyState !== WebSocket.OPEN) return false;
      seq += 1;
      send(encodeState(getState(), seq));
      state.sent++;
      return true;
    },
    /**
     * Outros jogadores para desenhar agora (F3-03): NET.INTERP_DELAY no passado, misturando os
     * estados recebidos (lista vazia sem snapshot).
     */
    others() {
      return remote.sample(localSeconds());
    },
    /** Na sala e conectado (F3-05: regras online valem). */
    get inRoom() {
      return !!state.view.room && !!ws && ws.readyState === WebSocket.OPEN;
    },
    /** Meu id na sala (ou null). */
    get selfId() {
      return state.view.selfId;
    },
    /**
     * Manda os pedidos de combate dos eventos deste passo (F3-05). Chamar depois de step(). Fora
     * da sala não manda nada. Devolve quantos saíram.
     */
    sendCombat(events) {
      if (!this.inRoom) return 0;
      const msgs = combatRequests(events, gameTime);
      for (const m of msgs) send(m);
      state.combatSent += msgs.length;
      return msgs.length;
    },
    /**
     * Mensagens de combate que chegaram desde a última leitura, na ordem (e esvazia a fila):
     * damage, death, respawn (decodeCombatMessage) e { type: 'health' } da vida no snapshot.
     */
    drainCombat() {
      const out = combatInbox;
      combatInbox = [];
      return out;
    },
    /**
     * Tinta UV que chegou desde a última leitura, na ordem (e esvazia a fila): estado do servidor
     * (F4-03) e blocos que este jogador acendeu (F4-06). Ver uvInboxEntry.
     */
    drainUv() {
      const out = uvInbox;
      uvInbox = [];
      return out;
    },
    /** Hora do servidor estimada agora (s), ou null antes do primeiro snapshot (F3-03). */
    serverNow() {
      return remote.clock.serverNow(localSeconds());
    },
    /** Relógio do servidor (F3-03), para o painel de depuração. */
    clock: remote.clock,
    /** Textos curtos para o painel de depuração. */
    describe() {
      const v = state.view;
      if (!v.room) {
        const why = state.lastError === ERR.ROOM_FULL ? 'sala cheia' : state.lastError;
        return { sala: `${room}: ${why ?? state.status}`, jogadores: '-' };
      }
      const names = v.players.map((p) => (p.id === v.selfId ? `${p.name} (você)` : p.name));
      return { sala: v.room, jogadores: `${v.players.length} de ${NET.MAX_PLAYERS_PER_ROOM}: ${names.join(', ')}` };
    },
    close() {
      stopped = true;
      clearTimeout(retryTimer);
      clearInterval(pingTimer);
      ws?.close();
    },
  };
}
