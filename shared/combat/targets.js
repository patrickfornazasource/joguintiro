// Alvos de treino (F2-05): bonecos offline que andam e pulam, para treinar a mira e a regra
// "correr = mais dano" sem servidor. Código puro (sem Three.js, sem DOM).
//
// Um alvo é um jogador da física (createPlayer, mesma física de quem joga) com vida, uma parte de
// cabeça (headHeight, usada pelo tiro) e um "cérebro" simples: anda até um ponto sorteado da área
// de alvos do mapa, escolhe outro ao chegar ou ao ficar parado numa parede, pula às vezes e às
// vezes faz uma sequência de bunny hop (segura o pulo). O sorteio usa uma semente: a mesma
// semente dá o mesmo caminho. Os alvos ainda não atiram (decisão do dono em 28/11).
import { TARGETS, MOVE, PLAYER } from '../constants.js';
import { createPlayer, stepPlayer, emptyInput } from '../physics/player.js';

/** Sorteio repetível (mulberry32): mesma semente, mesma sequência de números entre 0 e 1. */
export function createRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Ponto sorteado dentro da área { minX, maxX, minZ, maxZ, y? } (y = altura do chão, padrão 0). */
export function randomPoint(area, rng) {
  return {
    x: area.minX + (area.maxX - area.minX) * rng(),
    y: area.y ?? 0,
    z: area.minZ + (area.maxZ - area.minZ) * rng(),
  };
}

/**
 * Quantos alvos criar: ?alvos=N no endereço (de 0 a TARGET_MAX_COUNT); sem ele, TARGET_TRAINING_COUNT
 * nos mapas cuja área de alvos tem `byDefault` (o treino) e nenhum nos outros (o Sandbox).
 * Mapa sem área de alvos: nenhum.
 */
export function resolveTargetCount(search, map, cfg = TARGETS) {
  if (!map.targetArea) return 0;
  const raw = new URLSearchParams(search).get('alvos');
  const n = raw === null || raw.trim() === '' ? NaN : Number(raw);
  if (Number.isFinite(n)) return Math.max(0, Math.min(cfg.TARGET_MAX_COUNT, Math.floor(n)));
  return map.targetArea.byDefault ? cfg.TARGET_TRAINING_COUNT : 0;
}

/**
 * Cria um alvo num ponto sorteado da área.
 * @param {{ area: { minX, maxX, minZ, maxZ, y? }, seed?: number, cfg?: object, move?: object }} opts
 */
export function createTarget({ area, seed = 1, cfg = TARGETS, move = MOVE }) {
  const rng = createRng(seed);
  const t = createPlayer(randomPoint(area, rng), move);
  Object.assign(t, {
    isTarget: true,
    health: cfg.TARGET_HEALTH,
    dead: false,
    /** Tempo até voltar (s); null = acabou de morrer (o próximo passo começa a contar). */
    respawnIn: 0,
    deaths: 0,
    headHeight: cfg.TARGET_HEAD_HEIGHT,
    brain: { rng, area, goal: null, stuck: 0, bhop: 0 },
  });
  t.brain.goal = randomPoint(area, rng);
  return t;
}

/** Os alvos de um mapa (semente `seed`, `seed + 1`, ...). Sem área de alvos: nenhum. */
export function createTargets(map, count, { seed = 1, cfg = TARGETS, move = MOVE } = {}) {
  if (!map.targetArea) return [];
  return Array.from({ length: count }, (_, i) => createTarget({ area: map.targetArea, seed: seed + i, cfg, move }));
}

/**
 * Dano num alvo (ou em qualquer coisa com `health`): a vida cai e nunca fica abaixo de 0. Em 0, um
 * alvo de treino "morre" (some e volta depois de TARGET_RESPAWN_TIME). Devolve o dano que valeu.
 */
export function applyDamage(target, amount) {
  if (typeof target.health !== 'number' || !(amount > 0) || target.dead) return 0;
  const before = target.health;
  target.health = Math.max(0, before - amount);
  if (target.health <= 0 && target.isTarget) {
    target.dead = true;
    target.respawnIn = null;
    target.deaths++;
  }
  return before - target.health;
}

/** Volta o alvo: física zerada (parado), vida cheia, num ponto sorteado da área. */
export function respawnTarget(t, cfg = TARGETS, move = MOVE) {
  const b = t.brain;
  Object.assign(t, createPlayer(randomPoint(b.area, b.rng), move));
  t.health = cfg.TARGET_HEALTH;
  t.dead = false;
  t.respawnIn = 0;
  b.goal = randomPoint(b.area, b.rng);
  b.stuck = 0;
  b.bhop = 0;
}

/** Um passo do alvo: conta o tempo para voltar (morto) ou decide o movimento e roda a física. */
export function stepTarget(t, map, dt, cfg = TARGETS, move = MOVE) {
  t.headHeight = cfg.TARGET_HEAD_HEIGHT;
  if (t.dead) {
    if (t.respawnIn === null) t.respawnIn = cfg.TARGET_RESPAWN_TIME;
    t.respawnIn -= dt;
    if (t.respawnIn <= 1e-9) respawnTarget(t, cfg, move);
    return;
  }
  const b = t.brain;
  // Chegou ao ponto, ou ficou quase parado (bateu numa parede): escolhe outro.
  if (Math.hypot(b.goal.x - t.pos.x, b.goal.z - t.pos.z) < cfg.TARGET_WAYPOINT_RADIUS) {
    b.goal = randomPoint(b.area, b.rng);
    b.stuck = 0;
  }
  b.stuck = Math.hypot(t.vel.x, t.vel.z) < cfg.TARGET_STUCK_SPEED ? b.stuck + dt : 0;
  if (b.stuck > cfg.TARGET_STUCK_TIME) {
    b.goal = randomPoint(b.area, b.rng);
    b.stuck = 0;
  }
  // Pulo: às vezes um pulo solto; às vezes uma sequência de bunny hop (segura o pulo).
  let jump = false;
  let jumpPressed = false;
  if (b.bhop > 0) {
    b.bhop = Math.max(0, b.bhop - dt);
    jump = true;
  } else if (t.onGround) {
    if (b.rng() < cfg.TARGET_BHOP_CHANCE * dt) {
      b.bhop = cfg.TARGET_BHOP_TIME;
      jump = true;
      jumpPressed = true;
    } else if (b.rng() < cfg.TARGET_JUMP_CHANCE * dt) {
      jump = true;
      jumpPressed = true;
    }
  }
  // yaw 0 olha para -z: para andar na direção (dx, dz), yaw = atan2(-dx, -dz).
  const yaw = Math.atan2(-(b.goal.x - t.pos.x), -(b.goal.z - t.pos.z));
  stepPlayer(t, { ...emptyInput(), moveZ: 1, yaw, jump, jumpPressed }, map, dt, move);
  t.yaw = yaw;
  // Caiu do mapa (fosso): volta na área, sem contar como morte.
  if (t.pos.y < (b.area.y ?? 0) - PLAYER.RESPAWN_FALL_DEPTH) respawnTarget(t, cfg, move);
}
