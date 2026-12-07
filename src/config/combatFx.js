// Efeitos visuais de combate (clarão do cano, marca de impacto no jogador e explosão ao morrer).
// Só imagem: zero alteração em dano, cadência, física ou balanceamento (shared/ intocado).
// Tudo pré-alocado em pools fixos, sem luzes reais novas (só emissivo + bloom existente).
import { BLOOM_SCALE } from './artPalette.js';

export const COMBAT_FX = Object.freeze({
  /** Clarão do cano na arma em primeira pessoa: curto, na cor da arma, sem luz real. */
  MUZZLE_FLASH: Object.freeze({
    /** Posição base da ponta do cano no referencial do holder (m); o Z é ajustado pelo .glb quando carrega. */
    TIP_OFFSET: Object.freeze({
      rifle: Object.freeze([-0.016, 0.042, -0.34]),
      spray: Object.freeze([-0.016, 0.046, -0.28]),
      can: Object.freeze([-0.014, 0.032, -0.22]),
      sniper: Object.freeze([-0.016, 0.038, -0.44]),
      discharge: Object.freeze([-0.016, 0.040, -0.30]),
    }),
    /** Duração (s), tamanho das pétalas (m), comprimento (m) e disco central (m) por arma. */
    WEAPON: Object.freeze({
      rifle: Object.freeze({ life: 0.048, radius: 0.072, length: 0.145, core: 0.062, brightness: 1.60 }),
      spray: Object.freeze({ life: 0.062, radius: 0.105, length: 0.140, core: 0.082, brightness: 1.70 }),
      can: Object.freeze({ life: 0.055, radius: 0.076, length: 0.100, core: 0.064, brightness: 1.40 }),
      sniper: Object.freeze({ life: 0.072, radius: 0.086, length: 0.220, core: 0.074, brightness: 1.75 }),
      discharge: Object.freeze({ life: 0.075, radius: 0.125, length: 0.165, core: 0.088, brightness: 1.65 }),
    }),
    /** Cor da Descarga (sem cor fixa em VIEWMODEL.COLORS). */
    DISCHARGE_COLOR: 0x7af0ff,
    /** Modo ?reduzir=1: sem flash forte (fica abaixo do limiar do bloom e menor). */
    REDUCED_BRIGHTNESS_SCALE: 0.35,
    REDUCED_SIZE_SCALE: 0.55,
  }),

  /** Marca/respingo neon curto no ponto de impacto em jogador ou alvo (na cor do dono do tiro). */
  HIT_MARK: Object.freeze({
    MAX: 24,
    LIFE: 0.22,
    RADIUS_START: 0.09,
    RADIUS_END: 0.26,
    HEAD_SCALE: 1.35,
    OFFSET: 0.04,
    BRIGHTNESS: 1.40,
    REDUCED_BRIGHTNESS: 0.55,
    REDUCED_SCALE: 0.65,
  }),

  /** Explosão curta ao morrer, em neon na cor do jogador (anel + estilhaços + núcleo breve). */
  DEATH: Object.freeze({
    RING_MAX: 12,
    CORE_MAX: 12,
    SHARD_MAX: 160,
    /** Altura do centro da explosão acima dos pés (m). */
    TORSO_Y: 0.95,
    /** Anel de choque neon. */
    RING_LIFE: 0.28,
    RING_RADIUS_START: 0.18,
    RING_RADIUS_END: 1.45,
    RING_BRIGHTNESS: BLOOM_SCALE.SHOT_TRACER,
    /** Núcleo breve (sem lavar a tela; reduzido em ?reduzir=1). */
    CORE_LIFE: 0.14,
    CORE_RADIUS_START: 0.32,
    CORE_RADIUS_END: 0.72,
    CORE_BRIGHTNESS: 1.45,
    REDUCED_CORE_BRIGHTNESS: 0.32,
    /** Estilhaços neon radiais. */
    SHARD_LIFE: 0.38,
    SHARD_COUNT: 18,
    SHARD_COUNT_LOW: 6,
    SHARD_SPEED: 6.5,
    SHARD_SPEED_JITTER: 0.45,
    SHARD_GRAVITY: 9.5,
    SHARD_STREAK_TIME: 0.028,
    SHARD_WIDTH: 0.016,
    SHARD_BRIGHTNESS: BLOOM_SCALE.SHOT_SPARK,
    REDUCED_BRIGHTNESS_SCALE: 0.55,
    /** Cor padrão dos alvos de treino (mesma de targets.js). */
    TARGET_COLOR: '#ff2d6f',
  }),
});
