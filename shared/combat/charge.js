// Carga Cinética (F2-01). Código puro (sem Three.js, sem DOM): o servidor da F3 e da F8 roda
// o mesmo código.
//
// GDD seção 3, Pilar 1: cada jogador tem uma barra de Carga (0 a 100). Ela enche com a
// velocidade horizontal acima da velocidade de andar (quanto mais rápido, mais rápido enche) e,
// parado, enche muito devagar. A corrida na parede gera Carga. Bônus: pulo na parede e deslize
// longo (o painel de Tinta UV, na Fase 4, usa addChargeBonus). Atirar gasta Carga (F2-02).
// Ao renascer, a Carga começa cheia (seção 11).
//
// Limite da "fazenda" de Carga (decisão do dono em 28/11, item 18): no máximo
// CHARGE_WALLJUMP_BONUS_MAX bônus de pulo na parede por voo (zera ao tocar o chão) e um intervalo
// mínimo (CHARGE_LONG_SLIDE_INTERVAL) entre dois bônus de deslize longo.
//
// F4-06: acender um bloco de Tinta UV apagado dá UV.CHARGE_UV_BONUS (addUvChargeBonus), no máximo
// UV.CHARGE_UV_BONUS_MAX por voo (zera ao tocar o chão) e o mesmo bloco só dá de novo ao mesmo
// jogador depois de UV.CHARGE_UV_BLOCK_INTERVAL segundos.
//
// A Carga não mexe na física: lê o estado e os eventos do passo do jogador (player.events).
import { CHARGE, MOVE, UV } from '../constants.js';

/**
 * Estado da Carga de um jogador. Começa cheia (como ao renascer).
 * @param {typeof CHARGE} [cfg]
 */
export function createCharge(cfg = CHARGE) {
  return {
    /** Carga atual (pontos, 0 a CHARGE_MAX). */
    value: cfg.CHARGE_MAX,
    /** Ganho contínuo no último passo (pontos/s), para o painel F3. Bônus não entram aqui. */
    rate: 0,
    /** Bônus de pulo na parede já dados neste voo (zera ao tocar o chão). */
    wallJumpBonuses: 0,
    /** Tempo desde o último bônus de deslize longo (s). Começa liberado. */
    sinceSlideBonus: Infinity,
    /** Bônus de Tinta UV já dados neste voo (F4-06, zera ao tocar o chão). */
    uvBonuses: 0,
    /** Relógio da Carga (s), para o intervalo de cada bloco de Tinta UV (F4-06). */
    clock: 0,
    /** Bloco de Tinta UV -> hora do relógio do último bônus dele (F4-06). */
    uvBlockAt: new Map(),
  };
}

const clamp = (state, cfg) => {
  state.value = Math.max(0, Math.min(cfg.CHARGE_MAX, state.value));
};

/**
 * Avança a Carga um passo, depois da física do jogador.
 * @param {ReturnType<typeof createCharge>} state alterado no lugar
 * @param {object} player jogador da física (vel, wallrun, events)
 * @param {number} dt (s)
 * @param {typeof CHARGE} [cfg] números da Carga (o painel F4 passa uma cópia editável)
 * @param {typeof MOVE} [move] números do movimento (velocidade de andar)
 * @returns {number} quanto a Carga mudou neste passo (pontos)
 */
export function updateCharge(state, player, dt, cfg = CHARGE, move = MOVE) {
  const before = state.value;
  const speed = Math.hypot(player.vel.x, player.vel.z);
  let rate = cfg.CHARGE_IDLE_RATE + Math.max(0, speed - move.WALK_SPEED) * cfg.CHARGE_PER_SPEED;
  if (player.wallrun) rate += cfg.CHARGE_WALLRUN_RATE;
  state.rate = rate;
  state.value += rate * dt;
  if (player.onGround) {
    state.wallJumpBonuses = 0; // tocou o chão: novo voo
    state.uvBonuses = 0;
  }
  state.clock += dt;
  state.sinceSlideBonus += dt;
  for (const e of player.events ?? []) {
    if (e.type === 'wallJump') {
      if (state.wallJumpBonuses < cfg.CHARGE_WALLJUMP_BONUS_MAX) {
        state.value += cfg.CHARGE_WALLJUMP_BONUS;
        state.wallJumpBonuses += 1;
      }
    } else if (e.type === 'slideEnd' && (e.duration ?? 0) >= cfg.CHARGE_LONG_SLIDE_TIME
      && state.sinceSlideBonus >= cfg.CHARGE_LONG_SLIDE_INTERVAL) {
      state.value += cfg.CHARGE_LONG_SLIDE_BONUS;
      state.sinceSlideBonus = 0;
    }
  }
  clamp(state, cfg);
  return state.value - before;
}

/**
 * Bônus avulso de Carga (ex.: painel de Tinta UV, Fase 4). Respeita o máximo.
 * @returns {number} quanto entrou de fato
 */
export function addChargeBonus(state, amount, cfg = CHARGE) {
  const before = state.value;
  state.value += Math.max(0, amount);
  clamp(state, cfg);
  return state.value - before;
}

/**
 * Bônus de Carga por acender um bloco de Tinta UV que estava apagado (F4-06). Quem chama só avisa
 * quando o bloco acendeu (bloco que já estava aceso e só recomeçou o tempo não chega aqui).
 * Respeita o limite por voo, o intervalo do mesmo bloco e o máximo da Carga.
 * @param {ReturnType<typeof createCharge>} state
 * @param {number} block índice do bloco de Tinta UV no mapa
 * @param {typeof UV} [uv] números do bônus
 * @returns {number} quanto entrou de fato (0 se o limite ou o intervalo barrou)
 */
export function addUvChargeBonus(state, block, uv = UV, cfg = CHARGE) {
  if (state.uvBonuses >= uv.CHARGE_UV_BONUS_MAX) return 0;
  const last = state.uvBlockAt.get(block);
  if (last !== undefined && state.clock - last < uv.CHARGE_UV_BLOCK_INTERVAL - 1e-9) return 0;
  state.uvBonuses += 1;
  state.uvBlockAt.set(block, state.clock);
  return addChargeBonus(state, uv.CHARGE_UV_BONUS, cfg);
}

/**
 * Gasta Carga (tiro, F2-02 em diante). Sem Carga suficiente, não gasta nada.
 * @returns {boolean} se deu para gastar
 */
export function spendCharge(state, amount) {
  if (!(amount >= 0) || state.value + 1e-9 < amount) return false;
  state.value = Math.max(0, state.value - amount);
  return true;
}

/** Enche a Carga (ao renascer). */
export function refillCharge(state, cfg = CHARGE) {
  state.value = cfg.CHARGE_MAX;
  state.wallJumpBonuses = 0;
  state.sinceSlideBonus = Infinity;
  state.uvBonuses = 0;
}

/**
 * Menor tempo possível para juntar `amount` pontos de Carga partindo de zero (s), F3-05. O servidor
 * não acompanha a Carga de ninguém até a F8; com isto ele recusa uma Descarga que chegou cedo
 * demais depois da anterior. Conta com o maior ganho possível: parado + velocidade máxima
 * (MOVE.MAX_SPEED) + corrida na parede, e desconta os bônus de um voo (pulos na parede no máximo e
 * um deslize longo). Só lê os números de CHARGE e MOVE: nenhum número novo.
 * @param {number} amount Carga a juntar (pontos)
 */
export function minRechargeTime(amount, cfg = CHARGE, move = MOVE) {
  const rate = cfg.CHARGE_IDLE_RATE + Math.max(0, move.MAX_SPEED - move.WALK_SPEED) * cfg.CHARGE_PER_SPEED + cfg.CHARGE_WALLRUN_RATE;
  const bonus = cfg.CHARGE_WALLJUMP_BONUS * cfg.CHARGE_WALLJUMP_BONUS_MAX + cfg.CHARGE_LONG_SLIDE_BONUS;
  const need = Math.max(0, amount - bonus);
  if (!(rate > 0)) return need > 0 ? Infinity : 0;
  return need / rate;
}
