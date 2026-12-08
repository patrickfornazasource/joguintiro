// Relógio tático no pulso esquerdo (velocímetro no braço). Só imagem: lê a mesma velocidade do HUD.
// Medidas em metros, no espaço do braço do scripts/art/build_bracos.py (Y ao longo do braço, Z para
// cima no dorso, X para o lado do polegar). O relógio fica por cima do punho da manga.

export const RELOGIO = Object.freeze({
  /** Lado do braço: 'left' (mão que segura a frente da arma, a que mais aparece). */
  LADO: 'left',
  /** Centro da pulseira ao longo do braço (m). O punho da manga vai de 0,462 a 0,4945. */
  Y: 0.479,
  /**
   * Ângulo em volta do antebraço onde fica o mostrador (graus): 90 = dorso, 0 = lado do polegar,
   * -90 = lado da palma, 180 = lado do dedo mínimo. Medido nas pegadas das 4 armas: o lado do mínimo
   * é o que fica de frente para a câmera (186 desvia da aba de velcro do punho).
   */
  ANGULO: 186,
  /** Punho da manga embaixo da pulseira (raios da elipse, m), com folga. */
  PUNHO_RAIO: Object.freeze([0.0447, 0.0387]),
  /** Aba de velcro do punho (graus): a pulseira levanta por cima dela. */
  ABA: Object.freeze({ DE: 92, ATE: 168, ALTURA: 0.0026 }),
  PULSEIRA: Object.freeze({ LARGURA: 0.021, ESPESSURA: 0.0024 }),
  /** Caixa: meia largura em volta do braço (X), meia largura ao longo do braço (Y), altura. */
  CAIXA: Object.freeze({ MEIO_X: 0.0186, MEIO_Y: 0.0196, CHANFRO: 0.0062, ALTURA: 0.0078, CURVA: 0.06 }),
  /** Tela (meias medidas, m) e resolução da imagem dela (px). */
  TELA: Object.freeze({ MEIO_X: 0.0136, MEIO_Y: 0.0142, PX: 256 }),
  /** Giro do desenho da tela (graus, múltiplo de 90) para o número ficar em pé visto da câmera. */
  TELA_GIRO: 0,
  /** Velocidade que enche o arco (m/s). */
  ARCO_MAX: 40,
  /** Cores do número e do arco por faixa (mesmas faixas do HUD: até 15, até 25, acima). */
  CORES: Object.freeze(['#46e6ff', '#3dff8a', '#ff3df0']),
  /**
   * Brilho da tela: NORMAL com o arco brilhando de leve (passa um pouco do limiar do brilho neon);
   * SIMPLES (?reduzir=1 e qualidade baixa) sem halo no desenho e abaixo do limiar.
   */
  BRILHO: Object.freeze({ NORMAL: 1.0, SIMPLES: 0.72 }),
});
