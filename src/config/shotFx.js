// Efeitos de tiro (F5-07): rastro de tinta, faíscas e marcas de impacto. Só imagem: não mudam o
// tiro, o dano nem o alcance (esses ficam em shared/constants.js). Provisórios, a confirmar com o dono.
// Cores e brilho vêm do contrato de arte do Artista (src/config/artPalette.js):
// tiros ficam acima do limiar do bloom (BLOOM_LIMIAR) e nenhuma cor é igual à de um jogador.
import { SHOT_COLORS, BLOOM_SCALE } from './artPalette.js';

export const SHOT_FX = Object.freeze({
  /** Rastro de tinta: fino e elegante, do cano até onde o tiro bateu, some rápido. */
  TRACER: Object.freeze({
    COLOR: SHOT_COLORS.TRACER,
    /** Brilho do rastro novo (BLOOM_SCALE.SHOT_TRACER, acima do limiar do bloom). */
    BRIGHTNESS: BLOOM_SCALE.SHOT_TRACER,
    /** Tempo na tela (s). */
    LIFE: 0.11,
    /** Grossura do rastro por arma (m); fino e elegante, afina enquanto some. */
    WIDTH: Object.freeze({ rifle: 0.009, spray: 0.006, sniper: 0.018 }),
    /** Grossura da ponta de trás (perto do cano) em relação à da frente (0 a 1). Vale também para a cauda da faísca. */
    TAIL_WIDTH: 0.15,
    /** Fração do caminho que a cauda percorre em direção ao impacto enquanto o rastro some (sensação de velocidade). */
    ZIP_FRACTION: 0.45,
    /** O rastro começa esta distância à frente do cano (m), para não cobrir a tela perto do olho. */
    START_GAP: 0.75,
    /** Máximo de rastros ao mesmo tempo (o mais velho dá lugar ao novo). */
    MAX: 48,
    /** Início do rastro em relação ao olho (m): um pouco abaixo e à direita, como um cano. */
    MUZZLE_DOWN: 0.18,
    MUZZLE_RIGHT: 0.22,
    /** Tiro de outro jogador que me acertou (sala online): o rastro para a esta distância do meu olho (m). */
    INCOMING_STOP: 0.6,
    /** Sem saber onde está quem atirou: o rastro começa a esta distância, na direção de onde veio (m). */
    INCOMING_FALLBACK_DIST: 20,
  }),
  /** Faíscas no ponto do acerto (parede ou alvo), em ricochete, caindo com a gravidade. */
  SPARK: Object.freeze({
    COLOR: SHOT_COLORS.SPARK,
    /** Brilho da faísca nova (BLOOM_SCALE.SHOT_SPARK, acima do limiar do bloom). */
    BRIGHTNESS: BLOOM_SCALE.SHOT_SPARK,
    /** Tempo de vida (s). */
    LIFE: 0.25,
    /** Faíscas por acerto, por arma (o Spray solta poucas por bago, porque são 8 bagos). */
    PER_HIT: Object.freeze({ rifle: 6, spray: 2, sniper: 12 }),
    /** Velocidade (m/s), quanto ela varia entre as faíscas (0 a 1) e quanto é aleatório e não ricochete (0 a 1). */
    SPEED: 8.5,
    SPEED_JITTER: 0.58,
    SPREAD: 0.62,
    /** Queda (m/s²). */
    GRAVITY: 15,
    /** Comprimento do risco de cada faísca: tempo de caminho que ele mostra (s) e grossura (m). */
    STREAK_TIME: 0.016,
    WIDTH: 0.007,
    /** Máximo de faíscas ao mesmo tempo. */
    MAX: 192,
  }),
  /** Marca de impacto na parede (decalque): miolo escuro e anel âmbar que acende e apaga até um resto fraco. */
  DECAL: Object.freeze({
    CORE_COLOR: SHOT_COLORS.IMPACT_CORE,
    RING_COLOR: SHOT_COLORS.IMPACT_RING,
    /** Raio da marca por arma (m). */
    RADIUS: Object.freeze({ rifle: 0.11, spray: 0.06, sniper: 0.18 }),
    /** Afastamento da parede (m), para a marca não piscar junto com ela. */
    OFFSET: 0.006,
    /** Brilho do anel logo depois do tiro (como o rastro, acima do limiar) e o resto que fica (abaixo do limiar). */
    RING_HOT: BLOOM_SCALE.SHOT_TRACER,
    RING_REST: 0.25,
    /** Tempo para o anel ir do quente ao resto (s). */
    RING_COOL_TIME: 0.6,
    /** Máximo de marcas no mapa (a mais velha some quando chega uma nova). */
    MAX: 64,
  }),
  /**
   * Qualidade gráfica baixa (getArtQuality do contrato de arte) e opção ?reduzir-efeitos=1: menos
   * faíscas por acerto (parte que sobra, 0 a 1) e menos marcas no mapa.
   */
  LOW: Object.freeze({ SPARK_SCALE: 0.4, DECAL_MAX: 24 }),
});
