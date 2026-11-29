// Desenho da Tinta UV acesa (F4-02). Só imagem: o tempo aceso (regra) fica no grupo UV de
// shared/constants.js.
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
