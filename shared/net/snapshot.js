// Estado de cada jogador pela rede (F3-02). Código puro: roda no servidor, no cliente e nos testes.
//
// Nesta fase cada cliente calcula o próprio movimento e manda o resultado. O servidor só confere
// o básico (números finitos, dentro do mapa, velocidade possível) e repassa a todos da sala.
// A física no servidor é a F8-01; limites de trapaça mais fortes, a F8-06.
//
// Formato curto (JSON, chaves de uma letra; binário só na F8-05):
//   cliente -> servidor  state     { t, s, p, v, a, w, f }
//   servidor -> cliente  snapshot  { t, st, ps: [{ i, p, v, a, w, f }, ...], hp?, rj? }   só os OUTROS da sala
//     (F3-05: hp vida do próprio jogador no servidor, rj pedidos dele recusados; a marca DEAD de cada
//     linha passa a ser a do servidor)
//     s  número de sequência do envio (inteiro, cresce a cada envio)
//     p  posição dos pés [x, y, z] em inteiros (NET.POS_SCALE partes por metro: centímetros)
//     v  velocidade [x, y, z] em inteiros (NET.VEL_SCALE partes por m/s)
//     a  mira [giro horizontal, giro vertical] em inteiros (NET.ANGLE_SCALE partes por radiano)
//     w  arma na mão: posição em WEAPON_SLOTS (0 Rifle, 1 Spray, 2 Lata, 3 Sniper)
//     f  marcas de estado somadas (FLAGS)
//     i  id do jogador; st hora do servidor (ms)
import { NET, MOVE, PLAYER } from '../constants.js';
import { WEAPON_SLOTS } from '../combat/weapons.js';

/** Marcas de estado que mudam o desenho do jogador (somadas no campo f). */
export const FLAGS = Object.freeze({
  GROUND: 1,
  /** Agachado ou deslizando (corpo baixo). */
  LOW: 2,
  WALLRUN: 4,
  DEAD: 8,
});
const ALL_FLAGS = FLAGS.GROUND | FLAGS.LOW | FLAGS.WALLRUN | FLAGS.DEAD;

const TWO_PI = Math.PI * 2;
/** Giro horizontal entre -PI e PI (o jogo soma o mouse sem dar a volta). */
export function wrapAngle(a) {
  const r = ((((a + Math.PI) % TWO_PI) + TWO_PI) % TWO_PI) - Math.PI;
  return r;
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => Number.isSafeInteger(v);
const intVec = (v, n) => Array.isArray(v) && v.length === n && v.every(isInt);

/**
 * Estado do jogador local, no formato do jogo (metros, m/s, radianos).
 * @param {object} player jogador de shared/physics/player.js
 * @param {{ yaw: number, pitch: number, weaponId?: string, dead?: boolean }} view
 */
export function playerState(player, { yaw, pitch, weaponId = 'rifle', dead = false }) {
  return {
    pos: { x: player.pos.x, y: player.pos.y, z: player.pos.z },
    vel: { x: player.vel.x, y: player.vel.y, z: player.vel.z },
    yaw,
    pitch,
    weapon: weaponId,
    onGround: !!player.onGround,
    low: !!(player.crouching || player.sliding),
    wallrun: !!player.wallrun,
    dead: !!dead,
  };
}

/** Partes do estado em comum entre state e snapshot (sem t, s, i). */
function encodeBody(state, net) {
  const P = net.POS_SCALE;
  const V = net.VEL_SCALE;
  const A = net.ANGLE_SCALE;
  const w = WEAPON_SLOTS.indexOf(state.weapon);
  return {
    p: [Math.round(state.pos.x * P), Math.round(state.pos.y * P), Math.round(state.pos.z * P)],
    v: [Math.round(state.vel.x * V), Math.round(state.vel.y * V), Math.round(state.vel.z * V)],
    a: [Math.round(wrapAngle(state.yaw) * A), Math.round(state.pitch * A)],
    w: w < 0 ? 0 : w,
    f:
      (state.onGround ? FLAGS.GROUND : 0) |
      (state.low ? FLAGS.LOW : 0) |
      (state.wallrun ? FLAGS.WALLRUN : 0) |
      (state.dead ? FLAGS.DEAD : 0),
  };
}

/** Lê as partes em comum; null se algum campo vier errado. */
function decodeBody(m, net) {
  if (!intVec(m.p, 3) || !intVec(m.v, 3) || !intVec(m.a, 2)) return null;
  if (!isInt(m.w) || m.w < 0 || m.w >= WEAPON_SLOTS.length) return null;
  if (!isInt(m.f) || m.f < 0 || (m.f & ~ALL_FLAGS) !== 0) return null;
  const P = net.POS_SCALE;
  const V = net.VEL_SCALE;
  const A = net.ANGLE_SCALE;
  return {
    pos: { x: m.p[0] / P, y: m.p[1] / P, z: m.p[2] / P },
    vel: { x: m.v[0] / V, y: m.v[1] / V, z: m.v[2] / V },
    yaw: m.a[0] / A,
    pitch: m.a[1] / A,
    weapon: WEAPON_SLOTS[m.w],
    onGround: (m.f & FLAGS.GROUND) !== 0,
    low: (m.f & FLAGS.LOW) !== 0,
    wallrun: (m.f & FLAGS.WALLRUN) !== 0,
    dead: (m.f & FLAGS.DEAD) !== 0,
  };
}

/** Monta a mensagem state (cliente -> servidor) com o número de sequência seq. */
export function encodeState(state, seq, net = NET) {
  return { t: 'state', s: seq, ...encodeBody(state, net) };
}

/**
 * Lê uma mensagem state que chegou. Devolve { seq, ...estado } ou null se o formato estiver
 * errado (campo faltando, número quebrado, arma ou marca desconhecida).
 */
export function decodeState(m, net = NET) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return null;
  if (!isInt(m.s) || m.s < 0) return null;
  const body = decodeBody(m, net);
  return body && { seq: m.s, ...body };
}

/** Estado mais novo que o último recebido? (estado velho ou repetido é descartado) */
export function isNewer(seq, lastSeq) {
  return lastSeq === null || lastSeq === undefined || seq > lastSeq;
}

/**
 * Limites do mapa para conferir posições: as caixas e os pontos de nascimento, mais
 * NET.MAP_HEADROOM para cima e a queda até renascer (PLAYER.RESPAWN_FALL_DEPTH) para baixo.
 * Ainda sem a folga NET.POS_TOLERANCE (somada em validateState).
 */
export function mapBounds(map, net = NET, player = PLAYER) {
  const min = { x: Infinity, y: Infinity, z: Infinity };
  const max = { x: -Infinity, y: -Infinity, z: -Infinity };
  const grow = (p) => {
    for (const k of ['x', 'y', 'z']) {
      if (p[k] < min[k]) min[k] = p[k];
      if (p[k] > max[k]) max[k] = p[k];
    }
  };
  for (const b of map.boxes) {
    grow(b.min);
    grow(b.max);
  }
  for (const s of map.spawns) grow(s);
  min.y = Math.min(min.y, -player.RESPAWN_FALL_DEPTH);
  max.y += net.MAP_HEADROOM;
  return { min, max };
}

/**
 * Conferência mínima do servidor (sem física): números finitos, posição dentro do mapa com
 * folga, velocidade possível com folga, mira dentro do giro possível. Estado reprovado é ignorado.
 */
export function validateState(state, bounds, net = NET, move = MOVE) {
  if (!state) return false;
  const nums = [state.pos.x, state.pos.y, state.pos.z, state.vel.x, state.vel.y, state.vel.z, state.yaw, state.pitch];
  if (!nums.every(isNum)) return false;
  const tol = net.POS_TOLERANCE;
  for (const k of ['x', 'y', 'z']) {
    if (state.pos[k] < bounds.min[k] - tol || state.pos[k] > bounds.max[k] + tol) return false;
  }
  if (Math.hypot(state.vel.x, state.vel.z) > move.MAX_SPEED * net.SPEED_TOLERANCE) return false;
  if (Math.abs(state.vel.y) > Math.max(move.MAX_FALL_SPEED, move.MAX_SPEED) * net.SPEED_TOLERANCE) return false;
  const angleTol = 2 / net.ANGLE_SCALE; // arredondamento
  if (Math.abs(state.yaw) > Math.PI + angleTol || Math.abs(state.pitch) > Math.PI / 2 + angleTol) return false;
  return true;
}

/** Uma linha do snapshot: id e estado (já arredondado, pronto para repassar). */
export function encodeEntry(id, state, net = NET) {
  return { i: id, ...encodeBody(state, net) };
}

/**
 * Monta a mensagem snapshot (servidor -> cliente). entries vem de encodeEntry.
 * F3-05: `self` (opcional) leva a vida do próprio jogador no servidor (hp, em NET.HEALTH_SCALE
 * partes por ponto) e quantos pedidos dele o servidor recusou (rj), para o HUD e o painel F3.
 */
export function encodeSnapshot(serverTime, entries, self = null, net = NET) {
  const msg = { t: 'snapshot', st: Math.round(serverTime), ps: entries };
  if (self) {
    msg.hp = Math.max(0, Math.round(self.health * net.HEALTH_SCALE));
    msg.rj = Math.max(0, Math.round(self.rejected ?? 0));
  }
  return msg;
}

/**
 * Lê um snapshot que chegou do servidor: { time, players: [{ id, ...estado }] }.
 * Linhas com defeito são puladas; snapshot sem a lista ou sem a hora devolve null.
 */
export function decodeSnapshot(m, net = NET) {
  if (!m || typeof m !== 'object' || !isNum(m.st) || !Array.isArray(m.ps)) return null;
  const players = [];
  for (const e of m.ps) {
    if (!e || typeof e !== 'object' || typeof e.i !== 'string') continue;
    const body = decodeBody(e, net);
    if (body) players.push({ id: e.i, ...body });
  }
  const out = { time: m.st, players };
  if (isInt(m.hp) && m.hp >= 0) out.health = m.hp / net.HEALTH_SCALE; // F3-05
  if (isInt(m.rj) && m.rj >= 0) out.rejected = m.rj;
  return out;
}

/**
 * Relógio de envio no laço de passo fixo: a cada passo (dt fixo) diz se é hora de mandar o
 * estado. Sai `rate` vezes por segundo de jogo, não importa quantos quadros a tela desenha.
 */
export function createSendClock(rate = NET.CLIENT_SEND_RATE) {
  const period = 1 / rate;
  let acc = 0;
  return {
    /** Soma um passo; devolve true quando chegou a hora de enviar. */
    tick(dt) {
      acc += dt;
      // Tolerância minúscula para o arredondamento (ex.: 6 passos de 1/120 = 1/20).
      if (acc + 1e-9 < period) return false;
      acc = Math.max(0, acc - period);
      return true;
    },
    reset() {
      acc = 0;
    },
  };
}
