// Desenho da Tinta UV acesa (F4-02, F5-06). Só imagem: o tempo aceso e o aviso antes de apagar
// (regra) ficam no grupo UV de shared/constants.js. Estes números não mudam o jogo: o bloco já fica
// sólido no primeiro instante, enquanto o desenho ainda está acendendo.
/** Cores da Tinta UV acesa (só visual). */
export const UV_LIT_VIEW = Object.freeze({
  /** Cor do bloco: roxo claro. */
  COLOR: 0x9b59ff,
  /** Brilho próprio (não depende da luz da cena): roxo ultravioleta mais forte. */
  EMISSIVE: 0x7a2bff,
  EMISSIVE_INTENSITY: 1.2,
  /** Contorno claro nas arestas, para ler as formas (degraus da escada). */
  EDGE: 0xe2c8ff,
});

/**
 * Efeito do acender e da cintilação (F5-06, ESTETICA.md "Tinta UV"). Provisórios, a confirmar com o
 * dono. O brilho nunca passa do aceso normal de UV_LIT_VIEW (a frente do acender só clareia a cor
 * por um instante), para a Tinta UV continuar abaixo de jogadores e tiros na ordem de destaque.
 */
export const UV_LIT_FX = Object.freeze({
  /** Tempo para o acender ir do ponto de contato da aura até o canto mais longe do bloco (s). */
  REVEAL_TIME: 0.3,
  /** Raio já aceso no primeiro instante (m): algo aparece na hora em que o bloco fica sólido. */
  REVEAL_START_RADIUS: 0.35,
  /** Largura da faixa clara na frente do acender (m). */
  FRONT_WIDTH: 0.6,
  /** Quanto a frente do acender clareia a cor (0 a 1, mistura com branco). */
  FRONT_MIX: 0.45,
  /** Cintilação do bloco inteiro: quanto o brilho cai no fundo da oscilação (0 a 1) e o ritmo (Hz). */
  FLICKER_DEPTH: 0.12,
  FLICKER_RATE_A: 2.3,
  FLICKER_RATE_B: 5.7,
  /** Cintilação em pontinhos: tamanho do pontinho (m), quanto cada um apaga (0 a 1) e ritmo (Hz). */
  SPARKLE_CELL: 0.25,
  SPARKLE_DEPTH: 0.2,
  SPARKLE_RATE: 1.6,
});
