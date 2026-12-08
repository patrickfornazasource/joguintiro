// Tema do HUD: cores, fontes, tamanhos e posições do HUD em um lugar só.
// Só imagem: não muda regra, dano, tempo nem física (isso fica em shared/constants.js).
// src/ui/hudStyle.js transforma este tema em variáveis CSS e classes; os create* de src/ui/ só
// põem classes. Para trocar o visual do HUD, mude aqui (e os enfeites em src/ui/hudDecor.js).
// Visual atual: Proposta B2 "Adesivo e Pichação" do Designer de HUD (Shared/luz-negra-hud/LEIA-ME.md,
// seção 5). Medidas em px na tela de referência de 720 px de altura; o HUD cresce com a altura
// da janela (hudScale em src/ui/hudStyle.js). O canto de baixo à direita fica livre para a arma.

/**
 * Fontes livres servidas pelo próprio jogo, em public/fonts/ (créditos em docs/CREDITOS-ARTE.md).
 * Bungee, Space Grotesk e JetBrains Mono: SIL Open Font License 1.1. Permanent Marker: Apache 2.0.
 */
export const HUD_FONT_FACES = Object.freeze([
  Object.freeze({ family: 'Bungee', weight: 400, file: 'bungee-latin-400-normal.woff2' }),
  Object.freeze({ family: 'Permanent Marker', weight: 400, file: 'permanent-marker-latin-400-normal.woff2' }),
  Object.freeze({ family: 'Space Grotesk', weight: 400, file: 'space-grotesk-latin-400-normal.woff2' }),
  Object.freeze({ family: 'Space Grotesk', weight: 500, file: 'space-grotesk-latin-500-normal.woff2' }),
  Object.freeze({ family: 'Space Grotesk', weight: 700, file: 'space-grotesk-latin-700-normal.woff2' }),
  Object.freeze({ family: 'JetBrains Mono', weight: 400, file: 'jetbrains-mono-latin-400-normal.woff2' }),
  Object.freeze({ family: 'JetBrains Mono', weight: 700, file: 'jetbrains-mono-latin-700-normal.woff2' }),
]);

/** Pasta das fontes no endereço do jogo (public/fonts/). */
export const HUD_FONT_PATH = '/fonts/';

export const HUD_THEME = Object.freeze({
  /** Nome do tema (aparece no painel F3). */
  NAME: 'B2 adesivo',

  COLORS: Object.freeze({
    /** Base opaca dos adesivos e contorno/sombra dura. */
    STICKER: '#120E1E',
    INK: '#090711',
    /** Fundo do cartão de vida com a vida baixa. */
    STICKER_LOW: '#1B0D18',
    /** Texto normal do HUD. */
    TEXT: '#ffffff',
    /** Texto do placar e do feed. */
    TEXT_SOFT: '#f4f4ff',
    WHITE: '#ffffff',
    /** Ciano neon: Carga, borda da arma, multiplicador, pingos. */
    CYAN: '#22f2ff',
    /** Verde-limão UV: adesivo de velocidade, ponto da mira, 1º lugar, "CABEÇA!". */
    LIME: '#7dff3a',
    /** Magenta neon: marcador de acerto, Descarga, fita da arma. */
    MAGENTA: '#ff2bd6',
    /** Laranja de alerta: fita da vida, "SEM CARGA", "CRÍTICO!". */
    ORANGE: '#ff8a1f',
    /** Vermelho neon: vida baixa, "VOCÊ CAIU", acerto que mata. */
    DANGER: '#ff3b5c',
    /** Cinza desligado: borda da Carga vazia, armas não escolhidas, trilho vazio. */
    OFF: '#6e6588',
    OFF_DARK: '#231d36',
    /** Texto da Carga sem Carga para um disparo (canto e perto da mira). */
    CHARGE_EMPTY: '#ff8a1f',
    /** Aviso "+N Carga" (bônus da Tinta UV). */
    UV: '#7dff3a',
    /** Números de dano: acerto na cabeça. */
    HEAD: '#7dff3a',
    /** Marca de cabeça no feed de abates. */
    FEED_HEAD: '#7dff3a',
    /** Marcador de acerto: acerto que mata. */
    KILL: '#ff3b5c',
    /** Marcador de acerto: acerto na cabeça. */
    HIT_HEAD: '#ff2bd6',
    /** Cores do dano do próximo tiro (e faixas do velocímetro): normal, acima de 15 m/s, acima de 25 m/s. */
    SPEED: Object.freeze(['#ffffff', '#7dff3a', '#ff2bd6']),
    /** Fundo escuro translúcido (cronômetro). */
    BACKDROP: 'rgba(9, 7, 17, 0.72)',
    /** Destaque da sua linha no placar. */
    PANEL_SELF: 'rgba(125, 255, 58, 0.16)',
    /** Véu da tela "Você caiu". */
    DEATH_VEIL: 'rgba(9, 7, 17, 0.55)',
    /** Véu da tela inicial. */
    START_VEIL: 'rgba(9, 7, 17, 0.45)',
    /** Vinheta da vida baixa. */
    LOW_VIGNETTE: 'rgba(255, 59, 92, 0.45)',
  }),

  FONTS: Object.freeze({
    /** Números de leitura instantânea (vida, velocidade, dano, "+46"). */
    NUMBER: "'Bungee', 'Arial Black', Impact, sans-serif",
    /** Estilo rua (arma, VIDA, CABEÇA!, VOCÊ CAIU). */
    MARKER: "'Permanent Marker', 'Comic Sans MS', cursive",
    /** Telemetria fina (m/s, rajadas, multiplicador, placar). */
    MONO: "'JetBrains Mono', ui-monospace, Consolas, monospace",
    /** Textos de apoio (tela inicial, feed, placar). */
    TEXT: "'Space Grotesk', system-ui, sans-serif",
  }),

  /** Sombras de leitura (todas as qualidades). */
  SHADOW: Object.freeze({
    /** Contorno duro em volta do texto sobre o jogo. */
    OUTLINE: '1px 1px 0 #090711, -1px -1px 0 #090711, 1px -1px 0 #090711, -1px 1px 0 #090711',
    /** Sombra dura deslocada dos adesivos (sem borrão). */
    STICKER: '4px 4px 0 #090711',
    STICKER_SMALL: '3px 3px 0 #090711',
    /** Números de dano flutuantes. */
    DAMAGE_NUMBER: '2px 2px 0 #090711, -1px -1px 0 #090711, 1px -1px 0 #090711, -1px 1px 0 #090711',
  }),

  /**
   * Brilho neon (glow) por qualidade gráfica. Some na qualidade baixa e com ?reduzir=1 (fica só a
   * sombra dura de leitura).
   */
  GLOW: Object.freeze({
    alta: '0 0 10px',
    media: '0 0 6px',
    baixa: '0 0 0',
  }),

  /** Enfeites (respingo, pingos, fitas, rabiscos): transparência normal, com ?reduzir=1 e na qualidade baixa. */
  DECOR: Object.freeze({ NORMAL: 1, REDUCED: 0.45, LOW: 0 }),

  /** ?reduzir=1 (acessibilidade): o HUD não pisca nem treme; números de dano sobem menos e não espalham. */
  REDUCED: Object.freeze({
    DAMAGE_RISE_SCALE: 0.5,
    DAMAGE_JITTER: false,
  }),

  /** Vida igual ou abaixo deste valor deixa o cartão de vida em alerta (só imagem). */
  HEALTH_LOW: 25,

  /** Tamanho do HUD pela altura da janela: altura de referência (px) e limites da escala. */
  SCALE: Object.freeze({ REF_HEIGHT: 720, MIN: 0.9, MAX: 1.6 }),

  /** Tamanhos (px, na referência de 720 px de altura). */
  SIZES: Object.freeze({
    /** Doca de baixo à esquerda: cartão de vida, adesivo de velocidade, cartão de arma e Carga. */
    HEALTH_CARD_W: 146,
    HEALTH_CARD_H: 68,
    HEALTH_FONT: 28,
    HEALTH_BAR_H: 7,
    SPEED_CARD_W: 102,
    SPEED_CARD_H: 28,
    SPEED_FONT: 16,
    WEAPON_CARD_W: 252,
    WEAPON_CARD_H: 74,
    WEAPON_FONT: 16,
    CHARGE_BAR_H: 11,
    SLOT: 15,
    NOTE_FONT: 14,
    /** Mira stencil (4 cantos) e o ponto do meio. */
    CROSSHAIR: 30,
    /** Dano do próximo tiro (pílula abaixo da mira). */
    DAMAGE_FONT: 12,
    DAMAGE_MULT_FONT: 11,
    /** Marcador de acerto ("x"): normal e no acerto que mata. */
    HIT_MARKER: 20,
    HIT_MARKER_KILL: 30,
    HIT_STICKER_FONT: 15,
    /** Carga perto da mira: texto e barrinha, a partir do centro. */
    NEAR_CHARGE_OFFSET_X: -24,
    NEAR_CHARGE_OFFSET_Y: 40,
    NEAR_CHARGE_FONT: 10,
    NEAR_CHARGE_BAR_WIDTH: 48,
    NEAR_CHARGE_BAR_HEIGHT: 3,
    /** Faixa "Você caiu". */
    DEATH_W: 380,
    DEATH_H: 126,
    DEATH_TITLE_FONT: 32,
    DEATH_TEXT_FONT: 13,
    /** Placar curto no topo. */
    STRIP_H: 36,
    FEED_FONT: 13,
    SCOREBOARD_FONT: 14,
    SCOREBOARD_TITLE_FONT: 22,
    SCOREBOARD_MIN_WIDTH: 440,
    TIMER_FONT: 14,
    /** Números de dano flutuantes: corpo e cabeça. */
    DAMAGE_NUMBER_FONT: 18,
    DAMAGE_NUMBER_HEAD_FONT: 24,
    BORDER: 2.5,
  }),

  /** Transparências (0 a 1). */
  OPACITY: Object.freeze({
    NEAR_CHARGE: 0.8,
    DAMAGE_MULT_MIN: 0.45,
    DAMAGE_MULT_MAX: 1,
    WEAPON_SWITCHING: 0.5,
    DISCHARGE_OFF: 0.25,
  }),

  /** Inclinações dos adesivos (graus). */
  TILT: Object.freeze({
    HEALTH: -4.2,
    HEALTH_LOW: -5.2,
    SPEED: 5.5,
    WEAPON: 2.6,
    STRIP: -2.2,
    DAMAGE: -2,
    HIT_STICKER: -7,
    DEATH: -2.5,
    SPRAY: -2.5,
  }),

  /** Posições (px na referência): doca a partir do canto de baixo à esquerda, o resto pelas bordas. */
  LAYOUT: Object.freeze({
    HEALTH: Object.freeze({ left: 26, bottom: 24 }),
    SPEED: Object.freeze({ left: 114, bottom: 104 }),
    WEAPON: Object.freeze({ left: 164, bottom: 26 }),
    SPRAY: Object.freeze({ left: 8, bottom: 10, w: 390, h: 112 }),
    DRIPS: Object.freeze({ left: 4, bottom: 1, w: 455, h: 155 }),
    NOTE: Object.freeze({ left: 236, bottom: 108 }),
    STRIP: Object.freeze({ left: 22, top: 16 }),
    FEED: Object.freeze({ right: 20, top: 16 }),
    TIMER_TOP: 18,
    SCOREBOARD_TOP: '16%',
    /** Pílula do dano: centro a +23 px abaixo do centro da mira. */
    DAMAGE_OFFSET_Y: 23,
    /** Adesivo "+46 CABEÇA!" a partir do centro. */
    HIT_STICKER: Object.freeze({ x: 20, y: -32 }),
  }),

  /** Tempo do adesivo "+N CABEÇA!" na tela (s). */
  HIT_STICKER_TIME: 0.35,

  /** Camadas (z-index): HUD, adesivo de velocidade (por cima do cartão de vida), placar do Tab, tela inicial. */
  LAYERS: Object.freeze({ HUD: 4, HUD_TOP: 5, SCOREBOARD: 6, START: 7 }),
});
