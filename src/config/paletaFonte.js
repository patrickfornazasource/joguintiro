// Ponto único de onde os efeitos do Executor (Tinta UV, câmera, velocidade) leem cores, limiar do
// bloom, escala de brilho e qualidade gráfica (docs: COORDENACAO-F5, contratos 1 a 3).
//
// PROVISÓRIO ATÉ artPalette.js: o Artista cria src/config/artPalette.js (branch art/neon-1) com a
// paleta, BLOOM_LIMIAR, a escala de brilho e a opção de qualidade. Quando ele estiver no main, este
// arquivo vira uma linha só: um "export { PALETA, BLOOM_LIMIAR, ESCALA_BRILHO, qualidadeAtual }"
// vindo de artPalette.js (ajustando os nomes que o Artista publicar).
// Até lá: cores do docs/ESTETICA.md (tabela "Paleta"), sem cor inventada.

/** Paleta do docs/ESTETICA.md (provisório até artPalette.js). */
export const PALETA = Object.freeze({
  SOMBRA: 0x2a2638,
  SUPERFICIE: 0x6b6478,
  UV: 0x5b1cff, // luz ambiente UV: roxo ultravioleta
  AZUL_ELETRICO: 0x2a4bff, // luz secundária
  ROSA: 0xff2bd6,
  VERDE_LIMAO: 0x7dff3a,
  LARANJA: 0xff8a1f,
  CIANO: 0x22f2ff,
  AMBAR: 0xffcf7a,
});

/**
 * Limiar do bloom (brilho, em luminância linear, acima do qual a cor brilha). Ainda não há bloom no
 * main (F5-01 do Artista): null = sem bloom, e a Tinta UV fica no brilho de base. Provisório até
 * artPalette.js.
 */
export const BLOOM_LIMIAR = null;

/** Escala de brilho geral (multiplica o brilho próprio dos efeitos). Provisório até artPalette.js. */
export const ESCALA_BRILHO = 1;

/** Qualidades gráficas aceitas. */
export const QUALIDADES = Object.freeze(['baixa', 'media', 'alta']);

/** Qualidade gráfica escolhida. Provisório até artPalette.js: sem opção ainda, vale 'alta'. */
export function qualidadeAtual() {
  return 'alta';
}
