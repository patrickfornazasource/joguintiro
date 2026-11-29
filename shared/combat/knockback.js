// Empurrão ao levar dano (F3-06, GDD seção 11: "dano recebido também empurra"). Código puro: roda
// no jogo sozinho (alvos de treino) e no servidor (sala online), com a configuração como parâmetro.
//
// Desligado por padrão (DAMAGE_KNOCKBACK_ENABLED = 0, decisão do dono de 28/11). Ligado, um tiro
// empurra quem levou na direção do tiro: DAMAGE_KNOCKBACK_PER_POINT vezes o dano, até
// DAMAGE_KNOCKBACK_MAX por tiro. A Lata fica de fora: a explosão já empurra (impulso da arma), e o
// dano em si mesmo nunca empurra de novo. O impulso é aplicado por applyWeaponImpulse
// (shared/combat/weapons.js): limite horizontal MOVE.MAX_SPEED e teto para cima WEAPON_UP_SPEED_MAX.
import { WEAPONS } from '../constants.js';

const ZERO = Object.freeze({ x: 0, y: 0, z: 0 });

/** O empurrão ao levar dano está ligado nesta configuração? */
export function knockbackEnabled(cfg = WEAPONS) {
  return cfg.DAMAGE_KNOCKBACK_ENABLED >= 0.5;
}

/**
 * Impulso do empurrão (m/s) de um dano. Zero quando desligado, sem dano ou sem direção.
 * @param {{x,y,z}} dir direção do tiro (de quem atirou para quem levou); não precisa ter comprimento 1
 * @param {number} damage dano que valeu (pontos de vida)
 * @param {object} [cfg] WEAPONS (ou a cópia do painel de ajuste)
 * @param {number} [limit] quanto ainda cabe neste tiro (m/s); padrão DAMAGE_KNOCKBACK_MAX. Serve para
 *   somar os bagos do Spray sem passar do máximo de um tiro.
 * @returns {{x: number, y: number, z: number}}
 */
export function damageKnockback(dir, damage, cfg = WEAPONS, limit = cfg.DAMAGE_KNOCKBACK_MAX) {
  if (!knockbackEnabled(cfg) || !(damage > 0) || !dir) return { ...ZERO };
  const len = Math.hypot(dir.x, dir.y, dir.z);
  if (!(len > 1e-9)) return { ...ZERO };
  const cap = Math.max(0, Math.min(cfg.DAMAGE_KNOCKBACK_MAX, limit));
  const amount = Math.min(cfg.DAMAGE_KNOCKBACK_PER_POINT * damage, cap);
  if (!(amount > 0)) return { ...ZERO };
  const k = amount / len;
  return { x: dir.x * k, y: dir.y * k, z: dir.z * k };
}

/**
 * Conta do empurrão de um tiro com vários acertos (os bagos do Spray): cada alvo tem no máximo
 * DAMAGE_KNOCKBACK_MAX somando todos os acertos do mesmo tiro. Um contador por tiro.
 * @returns {(body: object, dir: {x,y,z}, damage: number) => {x,y,z}} impulso deste acerto
 */
export function createKnockbackBudget(cfg = WEAPONS) {
  const used = new Map();
  return (body, dir, damage) => {
    const before = used.get(body) ?? 0;
    const v = damageKnockback(dir, damage, cfg, cfg.DAMAGE_KNOCKBACK_MAX - before);
    used.set(body, before + Math.hypot(v.x, v.y, v.z));
    return v;
  };
}

/** O impulso é maior que zero? */
export function hasImpulse(v) {
  return !!v && Math.hypot(v.x, v.y, v.z) > 1e-9;
}
