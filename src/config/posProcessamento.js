// Números só de imagem do pós-processamento (F5-01). Nada aqui muda o jogo (física, dano, regras).
// O limiar do brilho neon (BLOOM_LIMIAR) e a força escolhida pelo jogador (artSettings.bloomStrength,
// 0 a 1) vêm do contrato de arte do Artista (src/config/artPalette.js); aqui fica só como o brilho
// espalha e os efeitos de lente.
// Código puro (sem Three.js): os testes em Node leem estes números.

export const POS = Object.freeze({
  /**
   * Força do brilho neon = artSettings.bloomStrength (padrão 0,36 do Artista) x esta escala.
   * Com o padrão, a força final fica em 0,36 x 1,8 = 0,65: os tubos, letreiros, a Tinta UV acesa e o
   * neon da arma ganham halo, e as paredes (abaixo do limiar) continuam com a cor delas.
   */
  BLOOM_FORCA_ESCALA: 1.8,
  /**
   * Quanto o halo se espalha (0 = curto e duro, 1 = largo e nebuloso). Acima de 0,4 as paredes
   * iluminadas pelo neon ficam com névoa (testado com 0,5: a tela inteira perde nitidez).
   */
  BLOOM_RAIO: 0.3,
  /**
   * Aberração cromática: separação do vermelho e do azul só perto das bordas (no meio da tela é zero,
   * a mira fica nítida). Valor = deslocamento no canto, em fração da tela.
   */
  ABERRACAO: 0.0045,
  /** Granulação de filme: ruído que muda a cada quadro, em fração do brilho (sutil). */
  GRAO: 0.045,
  /** Granulação some nas partes claras (0 = igual em tudo, 1 = só nas sombras). */
  GRAO_SOMBRAS: 0.6,
  /** Vinheta: quanto escurece no canto (0 a 1) e onde começa (0 = meio da tela, 1 = canto). */
  VINHETA: 0.22,
  VINHETA_INICIO: 0.45,
});
