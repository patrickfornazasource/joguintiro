// Conexão do navegador com o servidor de salas (F3-01).
// Só é criada no modo online (?sala=<código> no endereço). Conecta em /ws no mesmo endereço
// da página (wss:// quando a página é https://), entra na sala e guarda a lista de jogadores.
// Manda ping a cada NET.PING_INTERVAL para o servidor saber que continua aqui. Se o servidor
// cair, o jogo segue sozinho e tenta de novo a cada NET.RECONNECT_DELAY.
// Movimento e tiros pela rede chegam nas próximas tarefas (F3-02 em diante).
import { NET } from '../../shared/constants.js';
import { MSG, createRoomView, applyServerMessage, sanitizeRoomCode, sanitizeName } from '../../shared/net/protocol.js';

export const NAME_STORAGE_KEY = 'luzNegra.nome';

/**
 * Lê ?sala= e ?nome= do endereço. Devolve null quando não há sala (modo sozinho).
 * O nome do endereço fica guardado no navegador para as próximas vezes.
 */
export function resolveOnline(search, storage) {
  const params = new URLSearchParams(search);
  if (!params.has('sala')) return null;
  const room = sanitizeRoomCode(params.get('sala')) || NET.DEFAULT_ROOM;
  let name = sanitizeName(params.get('nome') ?? '');
  try {
    if (name) storage?.setItem(NAME_STORAGE_KEY, name);
    else name = sanitizeName(storage?.getItem(NAME_STORAGE_KEY) ?? '');
  } catch {
    // navegador sem armazenamento: segue sem guardar
  }
  return { room, name };
}

export function createNetClient({ room, name, url } = {}) {
  const state = { status: 'conectando', view: createRoomView(), lastError: null };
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
      state.lastError = null;
      send({ t: MSG.JOIN, room, name });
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
      state.view = applyServerMessage(state.view, msg);
    });
    ws.addEventListener('close', () => {
      clearInterval(pingTimer);
      state.status = 'sem servidor';
      state.view = createRoomView();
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
    /** Textos curtos para o painel de depuração. */
    describe() {
      const v = state.view;
      if (!v.room) {
        const why = state.lastError === 'roomFull' ? 'sala cheia' : state.lastError;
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
