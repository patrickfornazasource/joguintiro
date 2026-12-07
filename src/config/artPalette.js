// Contrato visual compartilhado da F5 (COORDENACAO-F5.md, item 3).
// Dono: Artista LUZ NEGRA. O Executor importa cores, limiar de bloom, hierarquia e qualidade daqui.
// Código puro (sem Three.js, sem exigir DOM): roda no navegador e nos testes em Node.

/** Paleta oficial de docs/ESTETICA.md. */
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

/**
 * Cores da Tinta UV (F5-06): distintas de todas as 8 PLAYER_COLORS em shared/constants.js.
 * Brilho aceso fica acima de BLOOM_LIMIAR; piscar fraco fica abaixo.
 */
export const UV_PAINT_COLORS = Object.freeze({
  ACTIVE: '#6d32ff',
  CORE_GLOW: '#a682ff',
  EDGE: '#35108c',
  WARN_DIM: '#2c116b',
});

/**
 * Cores base dos efeitos de tiro (F5-07) e linhas de velocidade (F5-09).
 * Nenhuma coincide com as 8 PLAYER_COLORS (rosa, verde, laranja, ciano, amarelo, lilás, vermelho, branco-azulado).
 */
export const SHOT_COLORS = Object.freeze({
  TRACER: '#ffcf7a',
  SPARK: '#fff0c2',
  IMPACT_CORE: '#241c33',
  IMPACT_RING: '#ffcf7a',
  SPEED_LINES: '#d6e6ff',
});

/** Limiar do UnrealBloomPass (F5-01): só valores acima disso ganham brilho suave. */
export const BLOOM_LIMIAR = 0.80;

/**
 * Escala de brilho emissivo/HDR por camada (em relação a BLOOM_LIMIAR = 0.80).
 * Pichação fica SEMPRE abaixo do limiar; Tinta UV acesa e tiros ficam acima.
 */
export const BLOOM_SCALE = Object.freeze({
  GRAFFITI_MAX: 0.58,
  MOVEMENT_CUES: 0.95,
  UV_PAINT_ACTIVE: 1.35,
  UV_PAINT_WARN_DIM: 0.45,
  SHOT_TRACER: 1.55,
  SHOT_SPARK: 1.75,
  LED_TUBE: 1.65,
  PLAYER_ACCENT: 1.10,
});

/**
 * Ordem de destaque visual fixa de docs/ESTETICA.md (quanto maior o número, mais visível).
 * Jogadores > Tiros e perigos > Tinta UV ativa e movimento > Pichação e decoração.
 */
export const HIERARCHY = Object.freeze({
  PLAYERS: 4,
  SHOTS_AND_HAZARDS: 3,
  UV_AND_MOVEMENT: 2,
  GRAFFITI_AND_DECOR: 1,
});

/** Níveis de qualidade gráfica (F5-01 / F5-10). */
export const QUALITY_LEVELS = Object.freeze(['baixa', 'media', 'alta']);

const STORAGE_KEY_QUALITY = 'luznegra:qualidade';
const STORAGE_KEY_BRIGHTNESS = 'luznegra:brilho';
const STORAGE_KEY_BLOOM = 'luznegra:bloom';

function safeStorageGet(key) {
  try {
    return typeof window !== 'undefined' ? window.localStorage?.getItem(key) ?? null : null;
  } catch {
    return null;
  }
}

function safeStorageSet(key, val) {
  try {
    if (typeof window !== 'undefined') window.localStorage?.setItem(key, String(val));
  } catch {
    // ignora navegador sem storage
  }
}

/** Qualidade escolhida pela pessoa (?qualidade= no endereço ou salva antes), ou null se nenhuma. */
function chosenQuality() {
  if (typeof window !== 'undefined' && window.location?.search) {
    const q = new URLSearchParams(window.location.search).get('qualidade');
    if (QUALITY_LEVELS.includes(q)) return q;
  }
  const saved = safeStorageGet(STORAGE_KEY_QUALITY);
  if (QUALITY_LEVELS.includes(saved)) return saved;
  return null;
}

function readInitialQuality() {
  return chosenQuality() ?? 'media';
}

function clampNumber(v, min, max, fallback) {
  // Nada salvo (null) vale o padrão: Number(null) é 0 e virava brilho 0,7 e bloom 0 (F5-01).
  if (v === null || v === undefined || v === '') return fallback;
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

/** Estado único de opções visuais (qualidade, brilho e força do bloom). */
export const artSettings = {
  quality: readInitialQuality(),
  brightness: clampNumber(safeStorageGet(STORAGE_KEY_BRIGHTNESS), 0.7, 1.4, 1.0),
  bloomStrength: clampNumber(safeStorageGet(STORAGE_KEY_BLOOM), 0.0, 1.0, 0.36),
};

const listeners = new Set();

/** Lê o nível de qualidade atual ('baixa' | 'media' | 'alta'). */
export function getArtQuality() {
  return artSettings.quality;
}

/**
 * Desenho por software (máquina sem placa de vídeo, CI): começa na qualidade baixa se a pessoa não
 * escolheu outra. Não salva nada (numa placa de verdade volta ao padrão). Chame antes de montar o mapa.
 */
export function useLowQualityIfNotChosen() {
  if (chosenQuality() !== null) return artSettings.quality;
  artSettings.quality = 'baixa';
  for (const fn of listeners) fn(artSettings);
  return artSettings.quality;
}

/** Atualiza o nível de qualidade gráfica e avisa módulos inscritos (pós-processamento, partículas, etc.). */
export function setArtQuality(level) {
  if (!QUALITY_LEVELS.includes(level)) return artSettings.quality;
  artSettings.quality = level;
  safeStorageSet(STORAGE_KEY_QUALITY, level);
  for (const fn of listeners) fn(artSettings);
  return level;
}

/** Atualiza brilho (0.7 a 1.4) ou intensidade do bloom (0 a 1) para acessibilidade (ESTETICA.md). */
export function setArtAccessibility({ brightness, bloomStrength } = {}) {
  if (brightness !== undefined) {
    artSettings.brightness = clampNumber(brightness, 0.7, 1.4, artSettings.brightness);
    safeStorageSet(STORAGE_KEY_BRIGHTNESS, artSettings.brightness);
  }
  if (bloomStrength !== undefined) {
    artSettings.bloomStrength = clampNumber(bloomStrength, 0.0, 1.0, artSettings.bloomStrength);
    safeStorageSet(STORAGE_KEY_BLOOM, artSettings.bloomStrength);
  }
  for (const fn of listeners) fn(artSettings);
  return artSettings;
}

/** Inscreve um ouvinte para mudanças em qualidade/brilho/bloom; devolve função para cancelar. */
export function onArtSettingsChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
