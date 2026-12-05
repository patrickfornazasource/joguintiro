// Tinta UV na sala (F4-03). Código puro (sem Three.js, sem DOM): o servidor e o jogo usam o mesmo
// arquivo, e os testes também.
//
// GDD seção 3, Pilar 3: a Tinta UV acesa fica sólida para todos. Na sala quem decide é o servidor:
// ele roda stepUvPaint (shared/uv/paint.js) com as auras de todos os jogadores (playerAura, a partir
// do último estado de cada um) e manda aos jogos só o que muda. O jogo na sala não acende nem apaga
// bloco por conta própria: usa o que chegou do servidor para desenhar e para a colisão do próprio
// jogador. Sem conexão, volta à regra do jogo sozinho (stepUvPaint).
//
// Mensagem (servidor -> sala):  uv { t, st, b: [[bloco, ms que faltam], ...] }
//   st: hora do servidor (ms) em que a mensagem saiu; ms 0 = apagou. O welcome traz o estado
//   inteiro no campo uv: { st, b } (só os blocos acesos; os outros estão apagados).
// Mensagem (servidor -> quem acendeu, F4-06):  uvLit { t, b: [bloco, ...] }
//
// Quando sai uma mensagem uv (sem mandar o mesmo tempo 20 vezes por segundo):
// - um bloco acendeu ou apagou;
// - uma aura saiu do bloco: o tempo que falta para apagar fica fixo e vai na hora, exato;
// - enquanto uma aura segura o bloco, o fim dele anda para a frente sem parar; o servidor só reenvia
//   quando o fim que os jogos conhecem ficou NET.UV_HOLD_RESEND segundos para trás.
// O tempo que falta é contado no relógio do servidor (F3-03): o jogo desconta o tempo que a
// mensagem levou para chegar (hora do servidor estimada agora menos st). Assim todos piscam (F4-04)
// e apagam juntos. Mesmo que o relógio do jogo chegue a zero antes, o bloco só apaga quando o
// servidor manda (fica no fim do piscar até lá).
import { NET, UV } from '../constants.js';
import { MSG } from '../net/protocol.js';

/** Menor tempo que um bloco aceso pelo servidor fica no jogo antes de o servidor mandar apagar (s). Não é balanceamento. */
const HOLD_FLOOR = 1e-3;

const isInt = (v) => Number.isSafeInteger(v);

/** Escreve aceso/apagado de cada bloco no campo `active` (o que a colisão e o desenho leem). */
function writeActive(state) {
  state.boxes.forEach((b, i) => {
    b.active = state.timers[i] > 0;
  });
}

// ---------------------------------------------------------------------------------------------
// Servidor.

/**
 * O que os jogos da sala já sabem de cada bloco: a hora do servidor (ms) em que ele apaga, 0 =
 * apagado. Começa tudo apagado, como o estado da Tinta UV.
 * @param {{ boxes: Array }} state estado da Tinta UV (createUvPaint)
 */
export function createUvSync(state) {
  return { known: state.boxes.map(() => 0) };
}

/**
 * Blocos que mudaram desde o último envio (e marca como enviados). Chamar depois de stepUvPaint.
 * @param {{ timers: number[] }} state estado da Tinta UV do servidor
 * @param {ReturnType<typeof createUvSync>} sync
 * @param {number} nowMs hora do servidor (ms)
 * @returns {Array<[number, number]>} [bloco, ms que faltam]; 0 = apagou
 */
export function uvChanges(state, sync, nowMs, net = NET, cfg = UV) {
  const out = [];
  // Folga de arredondamento: metade de um envio do servidor (ms).
  const slack = 1000 / net.TICK_RATE / 2;
  state.timers.forEach((t, i) => {
    const known = sync.known[i];
    if (!(t > 0)) {
      if (known !== 0) {
        sync.known[i] = 0;
        out.push([i, 0]);
      }
      return;
    }
    const ms = Math.max(1, Math.round(t * 1000));
    const end = nowMs + ms;
    const held = t >= cfg.UV_ACTIVE_TIME - 1e-9; // alguma aura encostou neste passo (stepUvPaint)
    const resend = known === 0 || (held ? end - known >= net.UV_HOLD_RESEND * 1000 : Math.abs(end - known) > slack);
    if (resend) {
      sync.known[i] = end;
      out.push([i, ms]);
    }
  });
  return out;
}

/** Estado inteiro (só os blocos acesos), para o welcome de quem entra. */
export function uvFullState(state) {
  const out = [];
  state.timers.forEach((t, i) => {
    if (t > 0) out.push([i, Math.max(1, Math.round(t * 1000))]);
  });
  return out;
}

/** Mensagem uv (servidor -> sala). */
export function encodeUv(blocks, nowMs) {
  return { t: MSG.UV, st: Math.round(nowMs), b: blocks };
}

/** Mensagem uvLit (servidor -> quem acendeu, F4-06). */
export function encodeUvLit(blocks) {
  return { t: MSG.UV_LIT, b: blocks };
}

// ---------------------------------------------------------------------------------------------
// Jogo (cliente).

/** Lista [[bloco, ms], ...] válida? O jogo desconfia do que recebe. */
function blocksOk(b, cfg) {
  const maxMs = cfg.UV_ACTIVE_TIME * 1000 * 2; // só contra números absurdos
  return Array.isArray(b) && b.every((row) => Array.isArray(row) && row.length === 2 && isInt(row[0]) && row[0] >= 0 && isInt(row[1]) && row[1] >= 0 && row[1] <= maxMs);
}

/**
 * Lê o estado da Tinta UV do servidor: a mensagem uv ou o campo uv do welcome.
 * @returns {{ st: number, blocks: Array<[number, number]> } | null} st em s; blocks: [bloco, s que faltam]
 */
export function decodeUv(m, cfg = UV) {
  if (!m || typeof m !== 'object' || !isInt(m.st) || m.st < 0 || !blocksOk(m.b, cfg)) return null;
  return { st: m.st / 1000, blocks: m.b.map(([i, ms]) => [i, ms / 1000]) };
}

/** Lê a mensagem uvLit: blocos que o jogador acendeu (F4-06), ou null. */
export function decodeUvLit(m) {
  if (!m || !Array.isArray(m.b) || !m.b.every((i) => isInt(i) && i >= 0)) return null;
  return m.b.slice();
}

/**
 * Aplica no jogo o estado que veio do servidor.
 * @param {{ boxes: Array, timers: number[] }} state estado da Tinta UV do jogo
 * @param {Array<[number, number]>} blocks [bloco, s que faltam] (decodeUv); bloco fora do mapa: ignorado
 * @param {number} age quanto tempo a mensagem levou (s): hora do servidor agora menos st
 * @param {{ full?: boolean }} [opts] full: estado inteiro (welcome), apaga antes os que não vieram
 */
export function applyUvState(state, blocks, age = 0, { full = false } = {}) {
  if (full) state.timers.fill(0);
  const late = Number.isFinite(age) && age > 0 ? age : 0;
  for (const [i, left] of blocks) {
    if (i >= state.timers.length) continue;
    state.timers[i] = left > 0 ? Math.max(HOLD_FLOOR, left - late) : 0;
  }
  writeActive(state);
}

/**
 * Um passo do jogo na sala: o tempo dos blocos acesos desce (para o piscar do aviso, F4-04), mas
 * nenhum bloco acende nem apaga aqui: só o servidor decide.
 */
export function stepUvMirror(state, dt) {
  state.timers.forEach((t, i) => {
    if (t > 0) state.timers[i] = Math.max(HOLD_FLOOR, t - dt);
  });
  writeActive(state);
}
