// Ponto único de onde os efeitos do Executor (Tinta UV, câmera, velocidade) leem cores, limiar do
// bloom, escala de brilho e qualidade gráfica (COORDENACAO-F5, contratos 1 a 3).
//
// ESPELHO PROVISÓRIO de src/config/artPalette.js do Artista (branch art/neon-1, commit 0c30336),
// com os mesmos nomes e valores. Trocar pelo import quando ele entrar no main: este arquivo inteiro
// vira um "export *" vindo de artPalette.js (uma linha). Não criar artPalette.js aqui (é do Artista).

/** Paleta da ESTETICA.md. */
export const ART_PALETTE = Object.freeze({
  SHADOW_FLOOR: '#2a2638',
  BASE_MID: '#6b6478',
  UV_PURPLE: '#5b1cff',
  ELECTRIC_BLUE: '#2a4bff',
  PINK: '#ff2bd6',
  LIME: '#7dff3a',
  ORANGE: '#ff8a1f',
  CYAN: '#22f2ff',
  AMBER: '#ffcf7a',
});

/** Cores da Tinta UV. */
export const UV_PAINT_COLORS = Object.freeze({
  ACTIVE: '#6d32ff',
  CORE_GLOW: '#a682ff',
  EDGE: '#35108c',
  WARN_DIM: '#2c116b',
});

/** Cores de tiro e de velocidade. */
export const SHOT_COLORS = Object.freeze({
  TRACER: '#ffcf7a',
  SPARK: '#fff0c2',
  IMPACT_CORE: '#241c33',
  IMPACT_RING: '#ffcf7a',
  SPEED_LINES: '#d6e6ff',
});

/** Limiar do bloom: acima dele brilha. */
export const BLOOM_LIMIAR = 0.8;

/** Brilho de cada tipo de coisa (acima de BLOOM_LIMIAR brilha; pichação sempre abaixo). */
export const BLOOM_SCALE = Object.freeze({
  GRAFFITI_MAX: 0.58,
  MOVEMENT_CUES: 0.95,
  UV_PAINT_ACTIVE: 1.35,
  UV_PAINT_WARN_DIM: 0.45,
  SHOT_TRACER: 1.55,
  SHOT_SPARK: 1.75,
  LED_TUBE: 1.65,
  PLAYER_ACCENT: 1.1,
});

/** Ordem de destaque (maior = mais visível). */
export const HIERARCHY = Object.freeze({
  PLAYERS: 4,
  SHOTS_AND_HAZARDS: 3,
  UV_AND_MOVEMENT: 2,
  GRAFFITI_AND_DECOR: 1,
});

/** Qualidades gráficas. */
export const QUALITY_LEVELS = Object.freeze(['baixa', 'media', 'alta']);

// Estado das opções de arte. Valores iniciais iguais aos do arquivo real do Artista: qualidade média,
// brilho 1,0 (faixa 0,7 a 1,4) e força do bloom 0,36 (faixa 0 a 1). O arquivo real também lê
// ?qualidade= e o valor salvo no navegador; este espelho não lê (isso é do Artista). O brilho é
// aplicado pelo Artista no jogo inteiro: os efeitos do Executor não multiplicam por ele.
export const artSettings = { quality: 'media', brightness: 1, bloomStrength: 0.36 };
const listeners = new Set();
const notify = () => {
  for (const fn of listeners) fn(artSettings);
};

/** Qualidade gráfica escolhida. */
export function getArtQuality() {
  return artSettings.quality;
}

/** Troca a qualidade gráfica (valor fora de QUALITY_LEVELS é ignorado) e avisa quem escuta. */
export function setArtQuality(level) {
  if (!QUALITY_LEVELS.includes(level) || level === artSettings.quality) return;
  artSettings.quality = level;
  notify();
}

/** Opções de acessibilidade de arte (brilho, força do bloom). */
export function setArtAccessibility({ brightness, bloomStrength } = {}) {
  if (Number.isFinite(brightness)) artSettings.brightness = brightness;
  if (Number.isFinite(bloomStrength)) artSettings.bloomStrength = bloomStrength;
  notify();
}

/** Avisa `fn(artSettings)` a cada mudança. Devolve a função que para de avisar. */
export function onArtSettingsChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
