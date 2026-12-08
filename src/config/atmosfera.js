// Ar do galpão (névoa de altura e feixes de luz): só imagem, sem efeito no jogo.
// Os números ficam aqui para ajustar sem mexer no código (src/world/nevoaFeixes.js).

export const ATMOSFERA = Object.freeze({
  /**
   * Névoa de altura por mapa. COR: cor da névoa (um pouco mais clara que o fundo: dá profundidade sem
   * clarear a cena). DENSIDADE: névoa comum (a mesma conta da FogExp2). ALTURA_DENSIDADE (1/m): névoa
   * extra perto do chão, que some acima de ALTURA_BASE m com queda ALTURA_QUEDA (1/m). MAX: teto da névoa.
   */
  NEVOA: Object.freeze({
    sandbox: Object.freeze({ COR: 0x0d1022, DENSIDADE: 0.0068, ALTURA_DENSIDADE: 0.02, ALTURA_BASE: 1.5, ALTURA_QUEDA: 0.3, MAX: 0.62 }),
    treino: Object.freeze({ COR: 0x120f2c, DENSIDADE: 0.0052, ALTURA_DENSIDADE: 0.028, ALTURA_BASE: 2.0, ALTURA_QUEDA: 0.25, MAX: 0.6 }),
  }),
  /**
   * Feixes de luz suaves (cones aditivos). TETO: das luminárias do teto. NEON: dos focos neon principais
   * (as luzes de zona). FORCA: brilho do feixe; COMPRIMENTO: parte da altura até o chão (0 a 1);
   * LARGURA_BASE (m): meia largura embaixo; SUMIR_PERTO (m): o feixe some quando a câmera chega perto.
   * MAX_*: quantos feixes na qualidade alta (média usa metade; baixa e ?reduzir=1 desligam).
   */
  FEIXES: Object.freeze({
    TETO: Object.freeze({ FORCA: 0.22, COMPRIMENTO: 0.8, LARGURA_TOPO: 0.03, LARGURA_BASE: 0.28, ABRE: 0.12 }),
    NEON: Object.freeze({ FORCA: 0.12, COMPRIMENTO: 0.85, RAIO_TOPO: 0.25, RAIO_BASE: 3.2 }),
    SUMIR_PERTO: Object.freeze([0.8, 5]),
    MAX_TETO: 64,
    /** Força dos feixes por mapa (multiplica TETO e NEON); NEON_QUENTE reforça os focos rosa e roxos. */
    MAPA: Object.freeze({ sandbox: Object.freeze({ TETO: 1, NEON: 1 }), treino: Object.freeze({ TETO: 1.7, NEON: 2.2 }) }),
    NEON_QUENTE: 1.5,
    MAX_NEON: 6,
  }),
});
