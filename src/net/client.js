// Conexão do navegador com o servidor de salas (F3-01).
// Só é criada no modo online (?sala=<código> no endereço). Conecta em /ws no mesmo endereço
// da página (wss:// quando a página é https://), entra na sala e guarda a lista de jogadores.
// Manda ping a cada NET.PING_INTERVAL para o servidor saber que continua aqui. Se o servidor
// cair, o jogo segue sozinho e tenta de novo a cada NET.RECONNECT_DELAY.
// F3-02: manda o estado do próprio jogador NET.CLIENT_SEND_RATE vezes por segundo (chamado no
// laço de passo fixo, ver step()) e guarda os snapshots com os outros jogadores (para a F3-03).
// Tiros pela rede chegam nas próximas tarefas.
import { NET } from '../../shared/constants.js';
import { MSG, ERR, createRoomView, applyServerMessage, sanitizeName } from '../../shared/net/protocol.js';
import { validateRoomCode } from '../../shared/net/roomCode.js';
import { encodeState, decodeSnapshot, createSendClock } from '../../shared/net/snapshot.js';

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
 * @param {{ room: string, name: string, map?: string, url?: string, onMap?: (mapId: string) => void }} opts
 *   map: mapa desta aba (o primeiro a entrar escolhe o da sala). onMap: chamado quando a sala usa
 *   outro mapa (o jogo recarrega com o mapa certo).
 */
export function createNetClient({ room, name, map, url, onMap } = {}) {
  const state = { status: 'conectando', view: createRoomView(), lastError: null, everConnected: false, sent: 0, received: 0 };
  const snapshots = createSnapshotBuffer();
  const sendClock = createSendClock(NET.CLIENT_SEND_RATE);
  let seq = 0;
  let ws = null;
  let stopped = false;
  let retryTimer = null;
  let pingTimer = null;

  const wsUrl = url ?? `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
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
      send(map ? { t: MSG.JOIN, room, name, map } : { t: MSG.JOIN, room, name });
      pingTimer = setInterval(() => send({ t: MSG.PING }), NET.PING_INTERVAL * 1000);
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
        if (snapshots.push(decodeSnapshot(msg), performance.now())) state.received++;
        return;
      }
      state.view = applyServerMessage(state.view, msg);
      if (msg && msg.t === MSG.WELCOME && map && state.view.map && state.view.map !== map) onMap?.(state.view.map);
    });
    ws.addEventListener('close', () => {
      clearInterval(pingTimer);
      state.status = 'sem servidor';
      state.lastError = null;
      state.view = createRoomView();
      snapshots.clear();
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
      if (!sendClock.tick(dt)) return false;
      if (!state.view.room || !ws || ws.readyState !== WebSocket.OPEN) return false;
      seq += 1;
      send(encodeState(getState(), seq));
      state.sent++;
      return true;
    },
    /** Outros jogadores no último snapshot (lista vazia sem snapshot). */
    others() {
      return snapshots.latest?.players ?? [];
    },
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
