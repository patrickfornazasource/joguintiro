// Desenho do rastro de pichação (F4-05). Só imagem: quando e onde sai cada marca (regra) vem de
// shared/uv/trail.js e dos números do grupo UV em shared/constants.js.
export const TRAIL_VIEW = Object.freeze({
  /**
   * Brilho da tinta em fração da cor do jogador (0 a 1). Menor que 1: a pichação nunca tem a mesma
   * intensidade do jogador (ESTETICA.md, hierarquia: a pichação é a mais apagada das quatro camadas).
   */
  BRIGHTNESS: 0.6,
  /** Transparência de uma marca recém-saída (0 a 1); depois ela vai esmaecendo até sumir. */
  OPACITY: 0.65,
  /** Comprimento da marca na direção da corrida (m). Maior que UV.TRAIL_SPACING: o respingo não ocupa a imagem toda, e as marcas precisam emendar. */
  LENGTH: 1.8,
  /** Largura da marca (m). */
  WIDTH: 1,
  /** Variação do tamanho de uma marca para outra (fração), para parecer spray e não carimbo. */
  SIZE_JITTER: 0.25,
  /** Distância da marca para a superfície (m), para não piscar com o chão ou a parede. */
  SURFACE_OFFSET: 0.03,
  /** Tamanho da imagem do respingo de tinta (pixels de cada lado). */
  TEXTURE_SIZE: 64,
});
