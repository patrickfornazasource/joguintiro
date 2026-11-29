// Aura de luz negra (F4-01). Código puro (sem Three.js, sem DOM): o servidor usa o mesmo código
// na F4-03 para decidir a Tinta UV da sala.
//
// GDD seção 3, Pilar 3: quem passa acima de uma velocidade limite emite uma aura de luz negra.
// Superfícies de Tinta UV dentro da aura acendem (isso é a F4-02; aqui só o tamanho da aura).
//
// Regra (números no grupo UV de shared/constants.js, provisórios):
// - abaixo de UV_AURA_MIN_SPEED: sem aura (raio 0);
// - no limite: raio UV_AURA_RADIUS_MIN (a aura aparece de uma vez, para o jogador perceber);
// - entre o limite e UV_AURA_FULL_SPEED: o raio cresce em linha reta até UV_AURA_RADIUS_MAX;
// - acima: fica no teto.
// A velocidade é a horizontal, como na Carga, no dano e no velocímetro: cair rápido não dá aura.
import { UV, PLAYER } from '../constants.js';

/**
 * Raio da aura para uma velocidade horizontal (m).
 * @param {number} speed velocidade horizontal (m/s)
 * @param {typeof UV} [cfg]
 */
export function auraRadius(speed, cfg = UV) {
  if (!(speed >= cfg.UV_AURA_MIN_SPEED)) return 0; // também cobre NaN
  const span = cfg.UV_AURA_FULL_SPEED - cfg.UV_AURA_MIN_SPEED;
  const k = span > 0 ? Math.min(1, (speed - cfg.UV_AURA_MIN_SPEED) / span) : 1;
  return cfg.UV_AURA_RADIUS_MIN + (cfg.UV_AURA_RADIUS_MAX - cfg.UV_AURA_RADIUS_MIN) * k;
}

/**
 * Altura do corpo de um jogador (m): a da física (height) se houver; senão a do estado da rede
 * (low = agachado ou deslizando).
 */
function bodyHeight(p, player) {
  if (Number.isFinite(p.height) && p.height > 0) return p.height;
  return p.low ? player.CROUCH_HEIGHT : player.HEIGHT;
}

/**
 * Aura de um jogador: centro no meio do corpo e raio pela velocidade horizontal.
 * Serve para o jogador da física (pos, vel, height) e para o estado da rede (pos, vel, low).
 * @param {{ pos: {x:number,y:number,z:number}, vel: {x:number,y:number,z:number}, height?: number, low?: boolean, dead?: boolean }} p
 * @param {typeof UV} [cfg]
 * @returns {{ center: {x:number,y:number,z:number}, radius: number, speed: number }}
 */
export function playerAura(p, cfg = UV, player = PLAYER) {
  const speed = Math.hypot(p.vel?.x ?? 0, p.vel?.z ?? 0);
  const radius = p.dead ? 0 : auraRadius(speed, cfg);
  const h = bodyHeight(p, player);
  return { center: { x: p.pos.x, y: p.pos.y + h / 2, z: p.pos.z }, radius, speed };
}
