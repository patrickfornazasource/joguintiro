// Constantes visuais da câmera e do HUD (F1-18). Só imagem: não mudam a física.
// Os números de balanceamento do jogo continuam em shared/constants.js.
import { VIEW } from '../../shared/constants.js';
import { SHOT_COLORS, BLOOM_SCALE } from './artPalette.js';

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
  FOV: 70,
  /** Posição da arma: direita, baixo e frente do olho (m). Longe da mira e do texto de Carga. */
  POS_X: 0.25,
  POS_Y: -0.29,
  POS_Z: -0.8,
  /** Giro leve para a arma apontar um pouco para o centro (rad). */
  YAW: 0.05,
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
  /** Quanto do afundamento ao pousar (F1-18) também desce a arma (0 a 1). */
  LAND_FACTOR: 0.6,
  /** Movimento da arma ao deslizar, pular e cair (só visual; zerado em ?reduzir=1 / ?reduzir-efeitos=1). */
  MOVE_ANIM: Object.freeze({
    SLIDE_X: -0.022,
    SLIDE_Y: -0.028,
    SLIDE_ROLL: 0.15,
    AIR_Y_SCALE: 0.0016,
    AIR_Y_MAX: 0.022,
    AIR_PITCH_SCALE: 0.0024,
    AIR_PITCH_MAX: 0.034,
    SMOOTH_RATE: 11,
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
  /** Troca de arma (tirar a antiga e pôr a nova) em ~0,25 s. Só visual: não muda WEAPON_SWITCH_TIME. */
  SWITCH: Object.freeze({
    TIME: 0.25,
    STOW_RATIO: 0.4,
    DROP_Y: 0.24,
    BACK_Z: 0.04,
    STOW_PITCH: -0.35,
    STOW_ROLL: -0.18,
    DRAW_PITCH: -0.28,
    DRAW_ROLL: 0.14,
  }),
  /** Pulso de brilho da mão neon ao atirar (sem criar luzes reais: só emissivo + halo aditivo). */
  HAND_PULSE: Object.freeze({
    PEAK: 0.14,
    LED_BOOST: 2.4,
    GLOW_BOOST: 0.42,
    GLOW_MAX_OPACITY: 0.94,
    WEAPON_TINT: 0.35,
    HOT_WHITE: 0.2,
    BY_KIND: Object.freeze({
      rifle: Object.freeze({ STRENGTH: 0.78, TIME: 0.18 }),
      spray: Object.freeze({ STRENGTH: 1.05, TIME: 0.26 }),
      can: Object.freeze({ STRENGTH: 0.98, TIME: 0.28 }),
      sniper: Object.freeze({ STRENGTH: 1.25, TIME: 0.34 }),
      discharge: Object.freeze({ STRENGTH: 1.35, TIME: 0.36 }),
    }),
  }),
  /** Cor neon de cada arma. */
  COLORS: Object.freeze({ rifle: 0x00e5ff, spray: 0xff2bd6, can: 0xb6ff00, sniper: 0xa06bff }),
});

export const HUD = Object.freeze({
  /** Velocímetro: acima destas velocidades (m/s) a cor muda. */
  SPEED_TIER_1: 15,
  SPEED_TIER_2: 25,
  /** Cores do velocímetro: normal, acima de 15, acima de 25. */
  SPEED_COLORS: Object.freeze(['#f0f0f0', '#00e5ff', '#ff3df0']),
  /** Aviso "+N Carga" ao lado da barra de Carga ao acender Tinta UV (F4-06): tempo na tela (s). */
  CHARGE_NOTE_TIME: 1.2,
  /** Cor do aviso "+N Carga" (o roxo da Tinta UV). */
  CHARGE_NOTE_COLOR: '#b98aff',
  /** Marcador de acerto (F2-04): tempo na tela (s). */
  HIT_MARKER_TIME: 0.25,
  /** Cores do marcador: acerto no corpo, na cabeça, acerto que mata. */
  HIT_MARKER_COLORS: Object.freeze({ body: '#ffffff', head: '#ffd400', kill: '#ff2a2a' }),
  /** Tamanho do "x" do marcador (px): normal e no acerto que mata. */
  HIT_MARKER_SIZE: 18,
  HIT_MARKER_KILL_SIZE: 30,
  /** Carga perto da mira: texto "N rajadas/tiros" e barrinha, abaixo do dano (px a partir do centro). */
  CROSSHAIR_CHARGE_OFFSET_X: 16,
  CROSSHAIR_CHARGE_OFFSET_Y: 32,
  CROSSHAIR_CHARGE_FONT_SIZE: 12,
  CROSSHAIR_CHARGE_BAR_WIDTH: 48,
  CROSSHAIR_CHARGE_BAR_HEIGHT: 3,
  /** Transparência do bloco perto da mira (0 a 1), para não poluir. */
  CROSSHAIR_CHARGE_OPACITY: 0.8,
  /** Multiplicador do dano pela velocidade ("x1,8"), à direita do dano do próximo tiro: tamanho da letra (px). */
  DAMAGE_MULT_FONT_SIZE: 12,
  /** Transparência do multiplicador parado (x1,0) e no máximo (0 a 1): acende conforme a velocidade. */
  DAMAGE_MULT_OPACITY_MIN: 0.45,
  DAMAGE_MULT_OPACITY_MAX: 1,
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
  FONT_SIZE: 18,
  HEAD_FONT_SIZE: 26,
  /** Cores: corpo, cabeça. */
  COLORS: Object.freeze({ body: '#ffffff', head: '#ffd400' }),
  /** Máximo de números ao mesmo tempo (os mais velhos dão lugar aos novos; nada se acumula). */
  MAX: 24,
  /** Bagos do Spray no mesmo passo a até esta distância (m) viram um número só (a soma). */
  MERGE_RADIUS: 1.5,
  /** Desvio para os lados (px) dos números seguidos, para a rajada não ficar empilhada. */
  JITTER_PX: Object.freeze([0, 36, -36, 18, -18]),
});
