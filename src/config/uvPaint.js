// Desenho da Tinta UV acesa (F4-02, F5-06). Só imagem: o tempo aceso e o aviso antes de apagar
// (regra) ficam no grupo UV de shared/constants.js. Estes números não mudam o jogo: o bloco já fica
// sólido no primeiro instante, enquanto o desenho ainda está acendendo.
import { UV_PAINT_COLORS, BLOOM_SCALE } from './paletaFonte.js';
/**
 * Cores e brilho da Tinta UV acesa (só visual), do contrato de arte do Artista (artPalette.js, lido
 * por src/config/paletaFonte.js): aceso acima do limiar do bloom, a parte fraca do piscar abaixo.
 */
export const UV_LIT_VIEW = Object.freeze({
  /** Cor do bloco e do brilho próprio. */
  COLOR: UV_PAINT_COLORS.ACTIVE,
  EMISSIVE: UV_PAINT_COLORS.ACTIVE,
  /** Cor da faixa na frente do acender. */
  CORE: UV_PAINT_COLORS.CORE_GLOW,
  /** Contorno nas arestas. */
  EDGE: UV_PAINT_COLORS.EDGE,
  /** Cor da parte fraca do piscar antes de apagar (F4-04). */
  WARN_DIM: UV_PAINT_COLORS.WARN_DIM,
  /** Brilho próprio aceso e na parte fraca do piscar (BLOOM_SCALE do Artista). */
  EMISSIVE_INTENSITY: BLOOM_SCALE.UV_PAINT_ACTIVE,
  WARN_INTENSITY: BLOOM_SCALE.UV_PAINT_WARN_DIM,
});

/**
 * Efeito do acender e da cintilação (F5-06, ESTETICA.md "Tinta UV"). Provisórios, a confirmar com o
 * dono. A cintilação só tira brilho; a frente do acender usa a cor CORE por um instante.
 */
export const UV_LIT_FX = Object.freeze({
  /** Tempo para o acender ir do ponto de contato da aura até o canto mais longe do bloco (s). */
  REVEAL_TIME: 0.3,
  /** Raio já aceso no primeiro instante (m): algo aparece na hora em que o bloco fica sólido. */
  REVEAL_START_RADIUS: 0.35,
  /** Largura da faixa clara na frente do acender (m). */
  FRONT_WIDTH: 0.6,
  /** Quanto a frente do acender puxa para a cor CORE (0 a 1). */
  FRONT_MIX: 0.45,
  /** Cintilação do bloco inteiro: quanto o brilho cai no fundo da oscilação (0 a 1) e o ritmo (Hz). */
  FLICKER_DEPTH: 0.12,
  FLICKER_RATE_A: 2.3,
  FLICKER_RATE_B: 5.7,
  /** Cintilação em pontinhos: tamanho do pontinho (m), quanto cada um apaga (0 a 1) e ritmo (Hz). */
  SPARKLE_CELL: 0.25,
  SPARKLE_DEPTH: 0.2,
  SPARKLE_RATE: 1.6,
  /** Qualidade baixa: sem a cintilação em pontinhos (a do bloco inteiro continua). */
  LOW_QUALITY_SPARKLE: false,
});
