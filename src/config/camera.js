// Constantes visuais da câmera e do HUD (F1-18). Só imagem: não mudam a física.
// Os números de balanceamento do jogo continuam em shared/constants.js.
import { VIEW } from '../../shared/constants.js';
import { SHOT_COLORS, BLOOM_SCALE } from './artPalette.js';
import { HUD_THEME } from './hudTheme.js';

const DEG = Math.PI / 180;

export const CAMERA = Object.freeze({
  /** Campo de visão vertical parado (graus). Ajustável por ?fov= no endereço. */
  FOV_BASE: VIEW.FOV,
  /** Campo de visão na velocidade alta (graus), com o FOV base padrão. Com ?fov=, soma o mesmo tanto. */
  FOV_MAX: 112,
  /** Velocidade horizontal em que o campo de visão chega ao máximo (m/s). */
  FOV_MAX_AT_SPEED: 30,
  /** Rapidez com que o campo de visão acompanha a velocidade (1/s). */
  FOV_SMOOTH_RATE: 6,
  /** Menor e maior FOV base aceitos por ?fov= (graus). */
  FOV_MIN_ALLOWED: 60,
  FOV_MAX_ALLOWED: 120,
  /** Inclinação da câmera ao andar de lado no chão (rad): ±1,5 graus. */
  STRAFE_TILT: 1.5 * DEG,
  /** Afundamento da câmera ao pousar: só de quedas acima desta altura (m). */
  LAND_DIP_MIN_HEIGHT: 3,
  /** Afundamento máximo (m), em quedas de LAND_DIP_FULL_HEIGHT ou mais. */
  LAND_DIP_DEPTH: 0.18,
  LAND_DIP_FULL_HEIGHT: 10,
  /** Duração do afundamento (s). */
  LAND_DIP_TIME: 0.3,
  /** Mola do afundamento ao pousar (1/s): o fundo chega em 1/LAND_DIP_SPRING s (~0,09 s) e volta em ~0,35 s. */
  LAND_DIP_SPRING: 10,
  /** O afundamento entra na mola em ~este tempo (s): começa na hora, sem tranco no primeiro quadro. */
  LAND_DIP_IN: 0.03,
  /** Mola da inclinação da câmera (andar de lado, parede, curva), 1/s: ~0,3 s até o alvo, sem tranco. */
  TILT_SPRING: 15,
  /** Mola do campo de visão (1/s): abre e fecha com a velocidade sem tranco. */
  FOV_SPRING: 7,
  // F5-09 (ESTETICA.md, "Sensação de velocidade"): a câmera inclina levemente nas curvas e no pulo
  // de parede. Provisórios, a confirmar com o dono.
  /** Inclinação máxima nas curvas (rad): 2 graus, para o lado da curva. */
  TURN_TILT_MAX: 2 * DEG,
  /** Giro da visão (rad/s) que dá a inclinação máxima nas curvas. */
  TURN_TILT_FULL_RATE: 4,
  /** Velocidade horizontal (m/s) em que a inclinação nas curvas começa e em que fica inteira. */
  TURN_TILT_MIN_SPEED: 10,
  TURN_TILT_FULL_SPEED: 20,
  /** Rapidez com que o giro medido da visão acompanha o mouse (1/s): tira o tremido do mouse. */
  TURN_RATE_SMOOTH_RATE: 8,
  /** Pulo de parede: inclinação para o lado do pulo (rad, 4 graus), que vai e volta em WALL_JUMP_TILT_TIME s. */
  WALL_JUMP_TILT: 4 * DEG,
  WALL_JUMP_TILT_TIME: 0.35,
  /** Inclinação total máxima fora da corrida na parede (rad): andar de lado + curva. */
  TILT_LIMIT: 3 * DEG,
  /**
   * Opção "reduzir efeitos de câmera" (acessibilidade, ?reduzir-efeitos=1): quanto sobra de cada
   * efeito (0 = desligado, 1 = inteiro). Campo de visão que abre com a velocidade, inclinações
   * (curva, andar de lado, pulo e corrida na parede), afundamento ao pousar e linhas de velocidade.
   */
  REDUCED: Object.freeze({ FOV: 0, TILT: 0, LAND_DIP: 0, SPEED_LINES: 0 }),
  /**
   * Qualidade gráfica baixa (getArtQuality do contrato de arte, COORDENACAO-F5 contrato 3): quanto sobra de
   * cada efeito. Sem linhas (uma camada a menos para desenhar) e inclinações pela metade.
   */
  LOW_QUALITY: Object.freeze({ FOV: 1, TILT: 0.5, LAND_DIP: 1, SPEED_LINES: 0 }),
});

// Linhas de velocidade (F5-09, ESTETICA.md: "linhas de velocidade e leve borrão nas bordas acima de
// 15 m/s"). Só imagem. Ficam só nas bordas: o meio da tela (mira e inimigos à frente) fica limpo.
export const SPEED_LINES = Object.freeze({
  /** Velocidade horizontal (m/s) em que as linhas começam a aparecer e em que ficam inteiras. */
  MIN_SPEED: 15,
  FULL_SPEED: 30,
  /** Quantas faixas em volta da tela (cada uma pode ter uma linha). */
  COUNT: 90,
  /** Onde as linhas começam e onde ficam inteiras (0 = meio da tela, 1 = canto). */
  INNER: 0.5,
  OUTER: 0.95,
  /** Transparência máxima das linhas (0 a 1), na velocidade cheia. */
  OPACITY: 0.35,
  /** Sombra leve nas bordas no lugar do borrão (0 a 1), na velocidade cheia. */
  EDGE_SHADE: 0.22,
  /** Rapidez com que as linhas correm para fora (vezes por segundo). */
  RUN_RATE: 1.6,
  /** Cor e brilho das linhas, do contrato de arte (SHOT_COLORS.SPEED_LINES, BLOOM_SCALE.MOVEMENT_CUES). */
  COLOR: SHOT_COLORS.SPEED_LINES,
  BRIGHTNESS: BLOOM_SCALE.MOVEMENT_CUES,
});

// Arma na tela (F2-10). Só imagem: não muda o tiro. Distâncias em metros na frente do olho.
export const VIEWMODEL = Object.freeze({
  /** Campo de visão fixo da arma (graus): ela não estica quando o FOV abre com a velocidade. */
  FOV: 54,
  /** Posição da arma: direita, baixo e frente do olho (m). Longe da mira e do texto de Carga. */
  POS_X: 0.24,
  POS_Y: -0.16,
  POS_Z: -0.45,
  /** Giro leve para a arma apontar um pouco para o centro (rad). */
  YAW: 0.06,
  /**
   * Enquadramento por arma, como num FPS moderno: grande no canto inferior direito, cortada pelas
   * bordas de baixo e da direita, quase paralela ao olhar e com o cano perto da mira.
   * POS (m: direita, baixo, frente), ROT (rad: x, y, z) e ESCALA. Sem entrada, vale POS_* e YAW.
   */
  ENQUADRAMENTO: Object.freeze({
    rifle: Object.freeze({ POS: Object.freeze([0.24, -0.16, -0.45]), ROT: Object.freeze([0, 0.06, 0]), ESCALA: 1 }),
    spray: Object.freeze({ POS: Object.freeze([0.25, -0.175, -0.55]), ROT: Object.freeze([0, 0.06, 0]), ESCALA: 1 }),
    can: Object.freeze({ POS: Object.freeze([0.25, -0.19, -0.58]), ROT: Object.freeze([0, 0.07, 0]), ESCALA: 1 }),
    sniper: Object.freeze({ POS: Object.freeze([0.24, -0.175, -0.5]), ROT: Object.freeze([0, 0.05, 0]), ESCALA: 1 }),
  }),
  /** Coice por arma: recuo (m), subida da ponta (rad), leve giro lateral (rad), queda (m) e duração (s). */
  RECOIL: Object.freeze({
    rifle: Object.freeze({ BACK: 0.04, LIFT: 0.055, ROLL: -0.022, DROP: 0.004, TIME: 0.13 }),
    spray: Object.freeze({ BACK: 0.075, LIFT: 0.125, ROLL: -0.055, DROP: 0.012, TIME: 0.22 }),
    can: Object.freeze({ BACK: 0.09, LIFT: 0.16, ROLL: -0.045, DROP: 0.016, TIME: 0.28 }),
    sniper: Object.freeze({ BACK: 0.082, LIFT: 0.135, ROLL: -0.035, DROP: 0.01, TIME: 0.3 }),
    discharge: Object.freeze({ BACK: 0.065, LIFT: 0.1, ROLL: -0.04, DROP: 0.014, TIME: 0.22 }),
  }),
  /** Parte do coice gasta subindo (0 a 1); o resto é a volta suave. */
  RECOIL_PEAK: 0.2,
  /** Brilho neon pela Carga: intensidade com Carga 0 e com Carga cheia. */
  GLOW_MIN: 0,
  GLOW_MAX: 2.5,
  /**
   * Luz da arma (viewmodel): a cor do ambiente aparece como reflexo e contorno, sem tingir a arma
   * inteira. *_BRANCO = quanto a cor da luz é puxada para o branco (0 a 1). PONTO multiplica as luzes
   * pontuais da cena; luz a menos de DIST_MIN m da câmera é afastada até lá. CHAVE_MIN é o piso da luz
   * principal (pintura legível em área escura). AMBIENTE_TINGE: quanto a luz ambiente pega a cor da zona.
   */
  ARMA_LUZ: Object.freeze({ PONTO: 1.25, PONTO_BRANCO: 0.82, DIST_MIN: 2.5, CHAVE_BRANCO: 0.6, CHAVE_MIN: 0.75, REBOTE_BRANCO: 0.85, AMBIENTE_TINGE: 0 }),
  /** Balanço ao andar no chão: altura e largura (m), passos por metro andado, velocidade do balanço cheio (m/s). */
  BOB_Y: 0.012,
  BOB_X: 0.008,
  BOB_ROLL: 0.014,
  BOB_FREQ: 0.35,
  BOB_FULL_SPEED: 12,
  /** Limite de velocidade efetiva na cadência do balanço (m/s), para não ficar frenético em alta velocidade. */
  BOB_MAX_FREQ_SPEED: 20,
  /** Rapidez com que o balanço começa e some (1/s). */
  BOB_SMOOTH_RATE: 8,
  /** Mola do balanço (1/s, criticamente amortecida): começa e some sem tranco ao andar, pular e pousar. */
  BOB_SPRING: 10,
  /** Arma no ar (sobe/desce com a velocidade vertical; só visual, zerado em ?reduzir=1). */
  MOVE_ANIM: Object.freeze({
    AIR_Y_SCALE: 0.0016,
    AIR_Y_MAX: 0.022,
    AIR_PITCH_SCALE: 0.0024,
    AIR_PITCH_MAX: 0.034,
    SMOOTH_RATE: 11,
    /** Mola da pose no ar (1/s): sobe no pulo e volta no pouso continuando de onde estava. */
    SPRING: 14,
  }),
  /** Inércia leve ao mirar com o mouse (atraso suave e limitado, sem enjoar). */
  SWAY: Object.freeze({
    POS_X: 0.045,
    POS_Y: 0.035,
    YAW: 0.065,
    PITCH: 0.05,
    ROLL: 0.055,
    MAX_X: 0.024,
    MAX_Y: 0.018,
    MAX_YAW: 0.035,
    MAX_PITCH: 0.025,
    MAX_ROLL: 0.03,
    SMOOTH_RATE: 13,
  }),
  /** Troca de arma (sacar/guardar com as mãos pegando a arma) em ~0,30 s. Só visual: não muda WEAPON_SWITCH_TIME. */
  SWITCH: Object.freeze({
    TIME: 0.3,
    STOW_RATIO: 0.38,
    DROP_Y: 0.22,
    BACK_Z: 0.045,
    STOW_PITCH: -0.34,
    STOW_ROLL: -0.16,
    DRAW_PITCH: -0.26,
    DRAW_ROLL: 0.14,
  }),
  /** Articulação independente das mãos (LeftArmPivot / RightArmPivot): sacar, apoio no guarda-mão, ajuste de pegada e corrimão. */
  HANDS: Object.freeze({
    /** Movimento da mão direita entrando para agarrar a empunhadura ao sacar e soltar ao guardar. */
    DRAW_RIGHT_X: 0.075,
    DRAW_RIGHT_Y: -0.11,
    DRAW_RIGHT_Z: 0.095,
    DRAW_RIGHT_PITCH: -0.24,
    DRAW_RIGHT_ROLL: -0.2,
    /** Movimento da mão esquerda (apoio) entrando para segurar o guarda-mão ao sacar e soltando primeiro ao guardar. */
    DRAW_LEFT_X: -0.14,
    DRAW_LEFT_Y: -0.17,
    DRAW_LEFT_Z: 0.1,
    DRAW_LEFT_PITCH: -0.42,
    DRAW_LEFT_YAW: 0.24,
    DRAW_LEFT_ROLL: 0.32,
    /** Absorção do recuo pela mão de apoio no guarda-mão (mais forte no Rifle e Sniper). */
    SUPPORT_RECOIL: Object.freeze({
      rifle: Object.freeze({ Y: -0.008, Z: 0.014, PITCH: 0.045, ROLL: 0.032 }),
      sniper: Object.freeze({ Y: -0.014, Z: 0.022, PITCH: 0.075, ROLL: 0.052 }),
      spray: Object.freeze({ Y: -0.006, Z: 0.01, PITCH: 0.03, ROLL: 0.024 }),
      can: Object.freeze({ Y: -0.006, Z: 0.01, PITCH: 0.028, ROLL: 0.02 }),
      discharge: Object.freeze({ Y: -0.01, Z: 0.016, PITCH: 0.05, ROLL: 0.036 }),
    }),
    /** Pequeno ajuste raro de pegada depois de uma rajada ou disparo pesado. */
    REGRIP: Object.freeze({
      TIME: 0.36,
      DELAY_AFTER_SHOT: 0.22,
      MIN_COOLDOWN: 4.5,
      EVERY_N_SHOTS: 3,
      LIFT_Y: 0.011,
      SHIFT_Z: -0.009,
      ROLL: 0.11,
      WEAPON_ROLL: -0.014,
    }),
    // Parede, deslize, pouso, pulo e dash: MOVIMENTO_FP (molas em src/world/movimentoFp.js).
    /** Corrimão: mão livre desliza sobre o trilho com leve vibração e arma equilibra do outro lado. */
    RAIL: Object.freeze({
      SMOOTH_RATE: 11,
      WEAPON_X: 0.032,
      WEAPON_Y: 0.014,
      WEAPON_ROLL: -0.07,
      LEFT_X: -0.135,
      LEFT_Y: -0.125,
      LEFT_Z: -0.04,
      LEFT_PITCH: -0.34,
      LEFT_YAW: 0.26,
      LEFT_ROLL: 0.4,
      GRIND_AMP: 0.0022,
      GRIND_FREQ: 52,
    }),
  }),
  /**
   * Braços com esqueleto (public/models/bracos.glb): ombros fora da tela, cotovelo por IK de 2 ossos,
   * palma encaixada no ponto de pegada de cada arma (LeftArmPivot/RightArmPivot). Posições no espaço
   * da câmera da arma (m); na pegada, POS (m), DEDOS (para onde apontam os dedos) e DORSO (para onde
   * olha o dorso da mão) no espaço do ponto de pegada (frente da arma = -Z, cima = +Y).
   * CURL: quanto cada falange fecha (rad); no polegar o 4º valor é a oposição (para baixo da palma);
   * nos outros dedos o 4º valor (opcional) afasta o dedo para o lado (mão aberta).
   */
  BRACOS: Object.freeze({
    URL: '/models/bracos.glb',
    SHOULDER_L: Object.freeze([0.05, -0.53, -0.2]),
    SHOULDER_R: Object.freeze([0.3, -0.42, 0.1]),
    /** Para onde o cotovelo aponta: para fora e para baixo. */
    POLE_L: Object.freeze([-1, -0.45, 0.2]),
    POLE_R: Object.freeze([1, -0.3, 0.3]),
    /** Quanto o ombro acompanha o balanço/coice da arma (0 a 1). */
    SHOULDER_FOLLOW: 0.7,
    /** Parte da torção do antebraço que segue a mão (o resto segue o braço). */
    TWIST_HAND: 0.65,
    /** Reflexo do ambiente no braço (baixo: a manga e a luva reagem à luz da cena, sem brilho de plástico). */
    ENV_INTENSITY: 0.3,
    /**
     * Luva: multiplicador da cor da textura (média ~0,025 linear, vezes 2,2 = albedo ~0,055, couro preto
     * carvão) e da rugosidade (o mapa vai de 0,24 a 0,62, vezes 0,8: couro liso, com reflexo suave do neon).
     */
    LUVA_COR: 2.2,
    LUVA_ROUGHNESS: 0.8,
    /**
     * Brilho de borda (rim) do braço: COR fria, puxada só TINGE para a cor do céu da zona; FORCA no
     * contorno e POTENCIA (maior = mais fino). Fraco de propósito: separa a luva preta do fundo escuro,
     * sem cara de desenho nem azul chapado.
     */
    BORDA: Object.freeze({ COR: Object.freeze([0.42, 0.5, 0.64]), TINGE: 0.15, FORCA: 0.2, POTENCIA: 2.4 }),
    /**
     * Por material do .glb: reflexo do ambiente (ENV) e fator do brilho de borda (BORDA). O couro reflete
     * mais o neon; borracha e camurça, foscas, quase nada; a linha da costura pega um pouco de luz.
     */
    MATERIAIS: Object.freeze({
      BracoLuva: Object.freeze({ ENV: 1.15, BORDA: 1.5 }),
      BracoBorracha: Object.freeze({ ENV: 0.2, BORDA: 0.8 }),
      BracoPalma: Object.freeze({ ENV: 0.12, BORDA: 0.9 }),
      BracoSola: Object.freeze({ ENV: 0.3, BORDA: 1.0 }),
      BracoManga: Object.freeze({ ENV: 0.5, BORDA: 1.3 }),
      BracoPlaca: Object.freeze({ ENV: 0.9 }),
      BracoMetal: Object.freeze({ ENV: 1.1 }),
      BracoPele: Object.freeze({ ENV: 0.3, BORDA: 0.45 }),
      BracoUnha: Object.freeze({ ENV: 0.5, BORDA: 0.45 }),
      BracoCostura: Object.freeze({ ENV: 0.5, BORDA: 1.75 }),
    }),
    /**
     * Luzes do braço: as pontuais da cena vezes PONTO (a arma usa 1,55) e com a cor puxada para o
     * branco em DESSATURA; a ambiente sem o tingimento da zona. Luz a menos de DIST_MIN (m) da câmera
     * é afastada até DIST_MIN. Luva sólida, neon só nas bordas.
     */
    LUZ: Object.freeze({ PONTO: 0.8, DESSATURA: 0.35, DIST_MIN: 2.5 }),
    /**
     * Pegada por arma. POS/DEDOS/DORSO ajustados com a palma encostada na arma; CURL medido com
     * raios contra a malha da arma (cada falange fecha até encostar), depois revisto à mão.
     */
    GRIP: Object.freeze({
      // Rifle: mão esquerda por baixo do guarda-mão, polegar ao longo da lateral; direita fechada na empunhadura e indicador no gatilho.
      rifle: Object.freeze({
        right: Object.freeze({
          POS: Object.freeze([0.0046, -0.007, 0.0279]),
          DEDOS: Object.freeze([-0.2, -0.22, -0.95]),
          DORSO: Object.freeze([1.0, 0.05, 0.1]),
          CURL: Object.freeze({ Indicador: [0.35, 0.95, 0.55], Medio: [1.32, 1.44, 0.28], Anelar: [1.24, 1.28, 0.56], Minimo: [0.32, 1.64, 0.2], Polegar: [0.35, 0.5, 0.35, 0.9] }),
        }),
        left: Object.freeze({
          POS: Object.freeze([-0.0157, 0.0026, 0.0258]),
          DEDOS: Object.freeze([0.25, -0.55, -0.8]),
          DORSO: Object.freeze([-0.85, -0.45, 0.25]),
          CURL: Object.freeze({ Indicador: [0.4, 0.3, 0.4], Medio: [1.16, 0.3, 1.35], Anelar: [1.6, 0.3, 1.35], Minimo: [1.7, 0.4, 0.2], Polegar: [0.15, 0.2, 0.15, -0.2] }),
        }),
      }),
      // Spray: mão esquerda aberta por baixo do tanque de tinta (dedos abraçando o cilindro), indicador direito apertando o gatilho.
      spray: Object.freeze({
        right: Object.freeze({
          POS: Object.freeze([0.0053, -0.007, 0.0279]),
          DEDOS: Object.freeze([-0.2, -0.22, -0.95]),
          DORSO: Object.freeze([1.0, 0.05, 0.1]),
          CURL: Object.freeze({ Indicador: [0.45, 1.1, 0.6], Medio: [1.32, 1.44, 0.28], Anelar: [1.24, 1.24, 0.64], Minimo: [0.32, 1.6, 0.2], Polegar: [0.35, 0.5, 0.35, 0.9] }),
        }),
        left: Object.freeze({
          POS: Object.freeze([0.002, -0.0387, -0.0003]),
          DEDOS: Object.freeze([0.6, 0.1, -0.8]),
          DORSO: Object.freeze([-0.3, -0.95, 0.05]),
          CURL: Object.freeze({ Indicador: [0.48, 1.0, 0.2], Medio: [0.4, 1.28, 0.2], Anelar: [0.96, 0.44, 0.84], Minimo: [1.32, 0.3, 0.32], Polegar: [0.25, 0.35, 0.25, 0.35] }),
        }),
      }),
      // Lata: mão esquerda fechada no punho vertical da frente, polegar por cima.
      can: Object.freeze({
        right: Object.freeze({
          POS: Object.freeze([0.0053, -0.007, 0.0279]),
          DEDOS: Object.freeze([-0.2, -0.22, -0.95]),
          DORSO: Object.freeze([1.0, 0.05, 0.1]),
          CURL: Object.freeze({ Indicador: [0.35, 0.95, 0.55], Medio: [1.32, 1.48, 0.2], Anelar: [1.2, 1.32, 0.6], Minimo: [0.36, 1.56, 0.2], Polegar: [0.35, 0.5, 0.35, 0.9] }),
        }),
        left: Object.freeze({
          POS: Object.freeze([-0.0058, -0.02, 0.012]),
          DEDOS: Object.freeze([0.2, -0.2, -0.96]),
          DORSO: Object.freeze([-1.0, 0.05, 0.0]),
          CURL: Object.freeze({ Indicador: [1.6, 0.72, 1.2], Medio: [1.56, 1.12, 0.92], Anelar: [1.32, 1.24, 0.52], Minimo: [0.64, 1.36, 0.2], Polegar: [0.35, 0.6, 0.45, 0.6] }),
        }),
      }),
      // Sniper: mão esquerda espalmada apoiando por baixo, dedos soltos; direita com o polegar ao lado (sem abraçar) e indicador leve.
      sniper: Object.freeze({
        right: Object.freeze({
          POS: Object.freeze([0.0052, -0.007, 0.0279]),
          DEDOS: Object.freeze([-0.2, -0.22, -0.95]),
          DORSO: Object.freeze([1.0, 0.05, 0.1]),
          CURL: Object.freeze({ Indicador: [0.3, 0.8, 0.45], Medio: [1.32, 1.44, 0.28], Anelar: [1.2, 1.36, 0.52], Minimo: [0.36, 1.6, 0.2], Polegar: [0.15, 0.2, 0.1, 0.2] }),
        }),
        left: Object.freeze({
          POS: Object.freeze([0.0074, -0.0002, 0.0088]),
          DEDOS: Object.freeze([0.35, 0.0, -0.94]),
          DORSO: Object.freeze([-0.2, -0.97, 0.1]),
          CURL: Object.freeze({ Indicador: [0.12, 0.3, 0.2], Medio: [0.28, 0.55, 0.35], Anelar: [0.55, 0.55, 0.35], Minimo: [0.6, 0.6, 0.4], Polegar: [0.3, 0.35, 0.2, 0.2] }),
        }),
      }),
    }),
  }),
  /**
   * Movimento em primeira pessoa (src/world/movimentoFp.js): só imagem, lê o estado do cliente.
   * Molas: FREQ em Hz, ZETA (1 = sem passar do ponto). KICK_* são impulsos (velocidade da mola, m/s ou
   * rad/s); o pico fica perto de KICK / (2π·FREQ). Posições no espaço da câmera da arma (m).
   */
  MOVIMENTO_FP: Object.freeze({
    WEAPON_FREQ: 4.2,
    WEAPON_ZETA: 0.62,
    /** Os impulsos (pulo, pouso, dash, pulo da parede) entram na mola em ~este tempo (s), sem tranco. */
    IMPULSE_TIME: 0.015,
    /** Compensa a parte do impulso que a mola amortece enquanto ele entra (mesmo pico de antes). */
    IMPULSE_GAIN: 1.08,
    /** Mão saindo da arma e voltando (~0,16 s para chegar). */
    HAND_FREQ: 3.2,
    HAND_ARC: 0.035,
    JUMP_KICK_Y: 0.62,
    JUMP_KICK_Z: 0.22,
    JUMP_KICK_PITCH: 1.1,
    DASH_KICK_X: 0.55,
    DASH_KICK_Z: 0.5,
    DASH_KICK_ROLL: 1.4,
    /** Pouso: mergulho só acima de LAND_MIN_HEIGHT (m de queda), cheio em LAND_FULL_HEIGHT. */
    LAND_MIN_HEIGHT: 0.8,
    LAND_FULL_HEIGHT: 8,
    LAND_KICK_Y: 2.4,
    LAND_KICK_PITCH: 3.4,
    LAND_KICK_Z: 0.5,
    /** Atirar com a mão da parede devolve a mão à arma por este tempo (s). */
    FIRE_REGRIP_TIME: 0.4,
    /**
     * Raio da palma até a parede: [altura em relação ao olho, distância à frente] (m). À direita a
     * palma fica mais alta e mais perto da borda, para não sumir atrás da arma.
     */
    WALL_RAY_L: Object.freeze([-0.05, 0.2]),
    WALL_RAY_R: Object.freeze([0.08, 0.2]),
    /**
     * A palma fica no mesmo ponto da tela que a parede, mas este tanto mais longe da câmera da arma:
     * a mão aparece menor (tamanho de mão perto da arma), cortada pela borda.
     */
    WALL_DEPTH_SCALE: 1.8,
    WALL_RAY_MAX: 2.0,
    /** Folga entre a palma e a parede (m). */
    PALM_GAP: 0.015,
    WALL_WEAPON_SHIFT: 0.035,
    WALL_WEAPON_ROLL: 0.07,
    /** Parede do lado da arma (direita): sem mão na parede, arma um pouco para dentro e inclinada. */
    WALL_R_WEAPON_SHIFT: 0.02,
    WALL_R_WEAPON_ROLL: 0.09,
    WALL_FINGERS_UP: -0.12,
    /** Mão empurrando a parede: dorso puxado para a câmera (diagonal leve) e ombro perto do corpo. */
    WALL_BACK_TO_CAM: 0.2,
    WALL_SHOULDER_PUSH: Object.freeze([0.1, -0.5, 0.12]),
    WALL_SHOULDER: Object.freeze([0.34, -0.36, 0.14]),
    GLIDE_FREQ: 1.6,
    GLIDE_AMP: 0.012,
    PUSH_TIME: 0.3,
    PUSH_PRESS: 0.06,
    /** Pulo da parede: a arma é jogada para o lado de fora (impulso, m/s e rad/s). */
    WALLJUMP_KICK_X: 0.7,
    WALLJUMP_KICK_ROLL: 1.6,
    SLIDE_WEAPON_X: -0.012,
    SLIDE_WEAPON_Y: -0.03,
    SLIDE_WEAPON_ROLL: 0.22,
    SLIDE_WEAPON_PITCH: -0.03,
    /**
     * Mão esquerda no deslize: 'arma' = continua na arma (a arma só inclina); 'fora' = sai de cena por
     * baixo da borda inferior esquerda, até SLIDE_HAND_POS (fora da tela).
     */
    SLIDE_MAO: 'arma',
    SLIDE_HAND_POS: Object.freeze([-0.3, -0.42, -0.32]),
    SLIDE_SHOULDER: Object.freeze([-0.3, -0.5, 0.05]),
    VIB_AMP: 0.0018,
    VIB_FREQ: 38,
    /** Palma aberta na parede: dedos estendidos e afastados, polegar aberto. */
    CURL_WALL: Object.freeze({ Indicador: [-0.12, 0.04, 0.02, 0.2], Medio: [-0.12, 0.04, 0.02, 0.05], Anelar: [-0.1, 0.05, 0.03, -0.1], Minimo: [-0.08, 0.06, 0.04, -0.26], Polegar: [-0.15, 0.05, 0.03, -0.5] }),
    CURL_PUSH: Object.freeze({ Indicador: [-0.1, 0, 0], Medio: [-0.1, 0, 0], Anelar: [-0.08, 0, 0], Minimo: [-0.05, 0, 0], Polegar: [0, 0, 0, 0.4] }),
    CURL_SLIDE: Object.freeze({ Indicador: [0.55, 0.7, 0.45], Medio: [0.65, 0.8, 0.5], Anelar: [0.75, 0.85, 0.55], Minimo: [0.85, 0.9, 0.6], Polegar: [0.35, 0.4, 0.25, 0.6] }),
  }),
  /** Inspecionar a arma (tecla F): gira e mostra o grafite por ~2 s; só visual, cancela ao atirar ou mover forte. */
  INSPECT: Object.freeze({
    TIME: 2.0,
    CANCEL_SPEED: 9.5,
    CANCEL_VEL_Y: 2.5,
    BLEND_OUT_RATE: 15,
    /** Saída da inspeção com mola (1/s): ~0,25 s, sem tranco. */
    BLEND_OUT_SPRING: 18,
    LEFT_VIEW_X: -0.085,
    LEFT_VIEW_Y: 0.052,
    LEFT_VIEW_Z: 0.085,
    LEFT_VIEW_PITCH: 0.12,
    LEFT_VIEW_YAW: 0.72,
    LEFT_VIEW_ROLL: -0.22,
    TOP_VIEW_X: -0.04,
    TOP_VIEW_Y: 0.038,
    TOP_VIEW_Z: 0.06,
    TOP_VIEW_PITCH: 0.26,
    TOP_VIEW_YAW: -0.5,
    TOP_VIEW_ROLL: 0.32,
  }),
  /** Pulso de brilho da mão neon ao atirar (curto, suave, no máximo +30% sobre o repouso, sem estourar em branco). */
  HAND_PULSE: Object.freeze({
    PEAK: 0.14,
    MAX_LED_RATIO: 0.28,
    GLOW_BOOST: 0.07,
    GLOW_MAX_OPACITY: 0.3,
    WEAPON_TINT: 0.22,
    HOT_WHITE: 0,
    BY_KIND: Object.freeze({
      rifle: Object.freeze({ STRENGTH: 0.72, TIME: 0.11 }),
      spray: Object.freeze({ STRENGTH: 0.92, TIME: 0.15 }),
      can: Object.freeze({ STRENGTH: 0.88, TIME: 0.16 }),
      sniper: Object.freeze({ STRENGTH: 1.0, TIME: 0.18 }),
      discharge: Object.freeze({ STRENGTH: 1.0, TIME: 0.2 }),
    }),
  }),
  /** Cor neon de cada arma. */
  COLORS: Object.freeze({ rifle: 0x00e5ff, spray: 0xff2bd6, can: 0xb6ff00, sniper: 0xa06bff }),
});

// Cores e tamanhos do HUD vêm do tema (src/config/hudTheme.js); aqui ficam tempos e faixas.
export const HUD = Object.freeze({
  /** Fundo escuro translúcido atrás dos números do canto inferior direito (Carga, arma, velocidade). */
  BACKDROP: HUD_THEME.COLORS.BACKDROP,
  /** Velocímetro: acima destas velocidades (m/s) a cor muda. */
  SPEED_TIER_1: 15,
  SPEED_TIER_2: 25,
  /** Cores do velocímetro: normal, acima de 15, acima de 25. */
  SPEED_COLORS: HUD_THEME.COLORS.SPEED,
  /** Aviso "+N Carga" ao lado da barra de Carga ao acender Tinta UV (F4-06): tempo na tela (s). */
  CHARGE_NOTE_TIME: 1.2,
  /** Cor do aviso "+N Carga" (o roxo da Tinta UV). */
  CHARGE_NOTE_COLOR: HUD_THEME.COLORS.UV,
  /** Marcador de acerto (F2-04): tempo na tela (s). */
  HIT_MARKER_TIME: 0.25,
  /** Cores do marcador: acerto no corpo, na cabeça, acerto que mata. */
  HIT_MARKER_COLORS: Object.freeze({ body: HUD_THEME.COLORS.WHITE, head: HUD_THEME.COLORS.HIT_HEAD, kill: HUD_THEME.COLORS.KILL }),
  /** Tamanho do "x" do marcador (px): normal e no acerto que mata. */
  HIT_MARKER_SIZE: HUD_THEME.SIZES.HIT_MARKER,
  HIT_MARKER_KILL_SIZE: HUD_THEME.SIZES.HIT_MARKER_KILL,
  /** Carga perto da mira: texto "N rajadas/tiros" e barrinha, abaixo do dano (px a partir do centro). */
  CROSSHAIR_CHARGE_OFFSET_X: HUD_THEME.SIZES.NEAR_CHARGE_OFFSET_X,
  CROSSHAIR_CHARGE_OFFSET_Y: HUD_THEME.SIZES.NEAR_CHARGE_OFFSET_Y,
  CROSSHAIR_CHARGE_FONT_SIZE: HUD_THEME.SIZES.NEAR_CHARGE_FONT,
  CROSSHAIR_CHARGE_BAR_WIDTH: HUD_THEME.SIZES.NEAR_CHARGE_BAR_WIDTH,
  CROSSHAIR_CHARGE_BAR_HEIGHT: HUD_THEME.SIZES.NEAR_CHARGE_BAR_HEIGHT,
  /** Transparência do bloco perto da mira (0 a 1), para não poluir. */
  CROSSHAIR_CHARGE_OPACITY: HUD_THEME.OPACITY.NEAR_CHARGE,
  /** Multiplicador do dano pela velocidade ("x1,8"), à direita do dano do próximo tiro: tamanho da letra (px). */
  DAMAGE_MULT_FONT_SIZE: HUD_THEME.SIZES.DAMAGE_MULT_FONT,
  /** Transparência do multiplicador parado (x1,0) e no máximo (0 a 1): acende conforme a velocidade. */
  DAMAGE_MULT_OPACITY_MIN: HUD_THEME.OPACITY.DAMAGE_MULT_MIN,
  DAMAGE_MULT_OPACITY_MAX: HUD_THEME.OPACITY.DAMAGE_MULT_MAX,
});

// Número de dano flutuante perto do alvo atingido. Só imagem: não muda o dano.
export const DAMAGE_NUMBERS = Object.freeze({
  /** Tempo na tela (s). */
  TIME: 1,
  /** Quanto o número sobe na tela até sumir (px). */
  RISE_PX: 48,
  /** Parte do tempo (0 a 1) em que o número fica inteiro antes de começar a sumir. */
  FADE_START: 0.5,
  /** Tamanho da letra (px): acerto no corpo e na cabeça. */
  FONT_SIZE: HUD_THEME.SIZES.DAMAGE_NUMBER_FONT,
  HEAD_FONT_SIZE: HUD_THEME.SIZES.DAMAGE_NUMBER_HEAD_FONT,
  /** Cores: corpo, cabeça. */
  COLORS: Object.freeze({ body: HUD_THEME.COLORS.WHITE, head: HUD_THEME.COLORS.HEAD }),
  /** Máximo de números ao mesmo tempo (os mais velhos dão lugar aos novos; nada se acumula). */
  MAX: 24,
  /** Bagos do Spray no mesmo passo a até esta distância (m) viram um número só (a soma). */
  MERGE_RADIUS: 1.5,
  /** Desvio para os lados (px) dos números seguidos, para a rajada não ficar empilhada. */
  JITTER_PX: Object.freeze([0, 36, -36, 18, -18]),
});
