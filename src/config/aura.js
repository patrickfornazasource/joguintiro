// Desenho da aura de luz negra (F4-01). Só imagem: o tamanho da aura (regra) vem de shared/uv/aura.js
// e dos números do grupo UV em shared/constants.js.
export const AURA_VIEW = Object.freeze({
  /** Cor da aura: luz ambiente UV da ESTETICA.md (roxo ultravioleta). */
  COLOR: 0x5b1cff,
  /** Cor do anel por cima (roxo mais claro, para ler sobre o chão cinza). */
  RING_COLOR: 0x9b6bff,
  /** Largura do anel na borda da aura (m). */
  RING_WIDTH: 0.18,
  /** Transparência do anel (0 a 1). */
  RING_OPACITY: 0.9,
  /** Transparência do disco que preenche a área da aura (0 a 1): fraco, para não esconder ninguém. */
  FILL_OPACITY: 0.16,
  /** Altura do anel acima dos pés (m), para não piscar com o chão. */
  FLOOR_OFFSET: 0.04,
  /** Segmentos do círculo (quanto mais, mais redondo). */
  SEGMENTS: 64,
  /** Luz roxa do próprio jogador: intensidade (candela) e quanto ela passa do raio da aura (vezes o raio). */
  LIGHT_INTENSITY: 6,
  LIGHT_REACH: 1.5,
});
