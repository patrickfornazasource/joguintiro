// F5-11: testes de visibilidade automáticos (npm run visibilidade, scripts/visibilidade.js).
// Mínimos e jeito de medir num lugar só. Não são números de jogo (esses ficam em shared/constants.js):
// só servem para a conferência automática das capturas. Brilho em tons de cinza de 0 (preto) a 255 (branco),
// cinza com os pesos de luminância Rec. 709 (0,2126 R + 0,7152 G + 0,0722 B), o mesmo do teste em cinza do Artista.
//
// Calibração (dezembro de 2026, Chromium sem tela, 1280x720) no cenário neon escuro do Artista
// (commit 8b787c2): pior ponto com brilho 14,7 a 15,7, contraste 38,0 e 17,4% do cenário mais claro que o
// jogador, todos passam. O main antes da arte neon (cenário claro e cinza) não passa: o boneco some no
// cinza. No cenário final do Artista (art/neon-1 em 6b0db79) os mínimos ficaram iguais: 12 pontos passam,
// e treino 1 e treino 10 falham com 41,1% e 39,4% do cenário mais claro que o jogador (chão claro da faixa
// de largada). No main com o PR #92 mesclado (de70a4a) os 14 pontos passam (pior contraste 47,5, pior
// brilho 14,0, pior mais claro 7,9%). No main com o #93 (506ca92, WebGPU com pós, corredor novo) 11 passam e
// sandbox 3, treino 3 e treino 9 falham por contraste (22, 29 e 28): visual do corredor, não da medição. Não afrouxar além de contraste 25 ou 35% mais claro: aí o problema é do cenário.
// Os números de cada ponto e a margem de cada mínimo estão em docs/tarefas/F5-11.md.

export const VISIBILIDADE = Object.freeze({
  /** Mínimos: abaixo disto o ponto falha. */
  MIN: Object.freeze({
    /** Brilho médio da imagem inteira, sem o boneco (0 a 255). Baixo de propósito: o cenário neon é escuro. */
    BRILHO_MEDIO: 10,
    /** Critério principal: diferença entre o brilho do boneco e o do fundo logo em volta dele (0 a 255). */
    CONTRASTE_JOGADOR: 30,
    /** Pedaço do boneco que aparece na tela (pixels), para pegar boneco escondido atrás de parede. */
    AREA_JOGADOR: 1500,
  }),
  /** Máximo: parte do cenário (sem o boneco) mais clara que o boneco, em %. O jogador é o mais visível. */
  MAX_CENARIO_MAIS_CLARO_PCT: 25,

  /**
   * Onde fica o boneco de teste: à frente da câmera (m), no chão do jogador, um pouco à esquerda da mira
   * (lado negativo), longe dos números do lado da mira. Se ele não aparecer (escada ou parede na frente),
   * tenta a próxima distância, mais perto.
   */
  BONECO_DISTANCIAS: Object.freeze([6, 4, 2.5]),
  BONECO_LADO: -1.5,

  /** Pixel conta como boneco se mudar mais que isto (0 a 255) entre a foto com e sem ele. */
  LIMIAR_DIFERENCA: 10,
  /** Manchas soltas menores que isto (pixels) não contam como boneco (algo que piscou entre as fotos). */
  MANCHA_MINIMA: 60,
  /**
   * Folga (pixels) em volta do retângulo onde o boneco aparece na tela: só o que muda ali dentro conta
   * como boneco (o cenário animado pisca e solta vapor longe dele). A folga cobre o brilho em volta.
   */
  REGIAO_FOLGA_PX: 30,
  /** Largura do anel de fundo em volta do boneco (pixels). */
  ANEL_PX: 14,
  /** Pixel abaixo disto conta como escuro (só para a tabela, como no teste do Artista). */
  ESCURO: 32,
});
