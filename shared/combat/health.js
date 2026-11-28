// Vida, morte e renascimento (F2-09, GDD seção 11). Código puro (sem Three.js, sem DOM): o
// servidor da F3 roda o mesmo código.
//
// Vale para o jogador e para os alvos de treino (F2-05): quem tem `health` e chega a 0 morre uma
// vez só (evento 'death' com quem matou). A vida volta sozinha depois de HEALTH_REGEN_DELAY s sem
// levar dano, a HEALTH_REGEN_RATE pontos por segundo. Ao morrer, o jogador renasce no ponto de
// nascimento mais longe dos inimigos vivos (chooseSpawn), com vida e Carga cheias.
import { HEALTH, PLAYER } from '../constants.js';

/** Põe a vida cheia num corpo (vivo, sem dano recente). Devolve o próprio corpo. */
export function initHealth(body, max = PLAYER.MAX_HEALTH) {
  body.health = max;
  body.maxHealth = max;
  body.dead = false;
  body.sinceDamage = Infinity; // s desde o último dano (Infinity = nunca levou)
  return body;
}

/**
 * Dano em quem tem vida (`health`): a vida cai e nunca fica abaixo de 0. Qualquer dano zera a
 * espera da regeneração. Em 0, morre (uma vez só: morto não leva mais dano), conta a morte em
 * `deaths`, guarda quem matou em `killedBy` e põe o evento { type: 'death', killer } em
 * `body.events` (se houver). Devolve o dano que valeu.
 * @param {object} body
 * @param {number} amount pontos de vida
 * @param {object|null} [source] quem causou o dano (o próprio corpo, no dano em si mesmo)
 */
export function applyDamage(body, amount, source = null) {
  if (typeof body.health !== 'number' || !(amount > 0) || body.dead) return 0;
  const before = body.health;
  body.health = Math.max(0, before - amount);
  body.sinceDamage = 0;
  if (body.health <= 0) {
    body.dead = true;
    body.deaths = (body.deaths ?? 0) + 1;
    body.killedBy = source;
    body.events?.push({ type: 'death', killer: source });
  }
  return before - body.health;
}

/**
 * Um passo da regeneração: conta o tempo sem dano; passado HEALTH_REGEN_DELAY, a vida sobe
 * HEALTH_REGEN_RATE por segundo até `maxHealth` (padrão PLAYER.MAX_HEALTH). Morto não regenera.
 */
export function stepHealth(body, dt, cfg = HEALTH) {
  if (body.dead || typeof body.health !== 'number') return;
  const before = Number.isFinite(body.sinceDamage) ? body.sinceDamage : Infinity;
  body.sinceDamage = before + dt;
  const max = body.maxHealth ?? PLAYER.MAX_HEALTH;
  if (body.health >= max) return;
  // Só o pedaço do passo depois da espera conta (a espera pode acabar no meio do passo).
  const regenTime = Math.min(dt, Math.max(0, body.sinceDamage - cfg.HEALTH_REGEN_DELAY));
  if (regenTime > 0) body.health = Math.min(max, body.health + cfg.HEALTH_REGEN_RATE * regenTime);
}

/**
 * Ponto de nascimento mais longe dos inimigos vivos: o que tem a maior distância até o inimigo
 * vivo mais perto. Empate (ou nenhum inimigo vivo): sorteio entre os empatados com `rng` (função
 * de 0 a 1, ex.: createRng(semente)); sem `rng`, o primeiro deles.
 * @param {Array<{ x: number, y: number, z: number }>} spawns
 * @param {Array<{ pos: { x, y, z }, dead?: boolean }>} enemies
 * @param {() => number} [rng]
 */
export function chooseSpawn(spawns, enemies = [], rng = null) {
  const alive = enemies.filter((e) => e && !e.dead && e.pos);
  const score = (s) => {
    let best = Infinity;
    for (const e of alive) best = Math.min(best, Math.hypot(e.pos.x - s.x, e.pos.y - s.y, e.pos.z - s.z));
    return best;
  };
  const scores = spawns.map(score);
  const top = Math.max(...scores);
  const ties = spawns.filter((_, i) => scores[i] === top || Math.abs(scores[i] - top) < 1e-9);
  if (ties.length > 1 && rng) return ties[Math.min(ties.length - 1, Math.floor(rng() * ties.length))];
  return ties[0];
}
