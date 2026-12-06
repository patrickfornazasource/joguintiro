// Parametros e funcoes puras das animacoes sutis do cenario neon (sem Three.js, sem DOM).
// Menos e mais: pisca/falha rara e suave (<= 3 Hz, sem estroboscopio), poeira leve, vapor em
// ventilacoes e pingos d'agua sob canos. Respeita ?reduzir=1 e ?reduzir-efeitos=1.

export const SCENARIO_ANIM = Object.freeze({
  /** Limite maximo de oscilacoes por segundo em tubos e letreiros (acessibilidade, sem estroboscopio). */
  MAX_FLICKER_HZ: 3,
  /** Brilho minimo durante uma falha de tubo/letreiro (nunca apaga para preto absoluto). */
  FLICKER_MIN_FACTOR: 0.34,
  /** Contagem de particulas de poeira iluminadas pelos tubos (1 unico Points por mapa). */
  DUST_COUNT: Object.freeze({
    baixa: { sandbox: 0, treino: 0 },
    media: { sandbox: 120, treino: 180 },
    alta: { sandbox: 160, treino: 240 },
  }),
  /** Puffs de vapor por ponto de ventilacao (1 unico InstancedMesh por mapa). */
  VAPOR_PUFFS_PER_VENT: Object.freeze({
    baixa: 0,
    media: 6,
    alta: 8,
  }),
  /** Gravidade visual dos pingos caindo dos canos (m/s^2) e duracao da ondinha no piso (s). */
  DRIP_GRAVITY: 14.0,
  RIPPLE_DURATION: 0.80,
  RIPPLE_MIN_RADIUS: 0.08,
  RIPPLE_MAX_RADIUS: 0.72,
});

const REDUCE_FX_STORAGE_KEY = 'luzNegra.reduzirEfeitos';

/**
 * Confere se a animacao do cenario deve ser reduzida (sem piscar tubos/letreiros, sem movimento
 * continuo de particulas). Aceita ?reduzir=1 (prioritario), ?reduzir-efeitos=1 ou preferencia salva.
 */
export function isScenarioReduced(search = '', storage = null) {
  const params = new URLSearchParams(search || '');
  const shortParam = params.get('reduzir');
  if (shortParam === '1') return true;
  if (shortParam === '0') return false;
  const fullParam = params.get('reduzir-efeitos');
  if (fullParam === '1') return true;
  if (fullParam === '0') return false;
  try {
    return storage?.getItem(REDUCE_FX_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

/** Hash deterministico inteiro simples para variar fases e periodos sem Math.random(). */
export function hashSeed(seed) {
  let h = (Math.imul(seed | 0, 2654435761) ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/** Pulso suave em sino (0 fora de [center - halfW, center + halfW], 1 no centro). */
function smoothDip(u, center, halfW) {
  const d = Math.abs(u - center);
  if (d >= halfW) return 0;
  const t = d / halfW;
  const c = 0.5 * (1 + Math.cos(Math.PI * t));
  return c * c;
}

/**
 * Calcula o fator de brilho [FLICKER_MIN_FACTOR..1] de um tubo ou letreiro com falha sutil e rara.
 * - Ciclo longo (8 a 13 s): ~88% do tempo fica estavel, com respiracao eletrica quase imperceptivel.
 * - Janela curta de falha (~0,95 a 1,15 s): 1 ou 2 quedas suaves espacadas em >= 0,42 s (<= 2,4 Hz,
 *   estritamente abaixo do limite de 3 Hz, sem estroboscopio).
 * - Com reduced=true (?reduzir=1), devolve sempre 1 (estavel).
 */
export function sampleNeonFlicker(timeSec, seed = 1, { reduced = false } = {}) {
  if (reduced || !Number.isFinite(timeSec)) {
    return { factor: 1, active: false };
  }
  const h1 = hashSeed(seed);
  const h2 = hashSeed(seed + 101);
  const h3 = hashSeed(seed + 211);

  const period = 8.0 + (h1 % 50) * 0.1; // 8.0s .. 12.9s
  const offset = (h2 % 1000) * 0.013; // espalha inicio entre tubos
  const glitchDur = 0.96 + (h3 % 20) * 0.01; // 0.96s .. 1.15s

  const t = ((timeSec + offset) % period + period) % period;
  if (t >= glitchDur) {
    // Operacao normal: zumbido eletrico ultra sutil (~0.25 Hz), nunca parece piscar
    const hum = 0.975 + 0.025 * Math.sin(timeSec * 1.55 + offset);
    return { factor: hum, active: false };
  }

  const u = t / glitchDur;
  // Duas quedas suaves e bem separadas (~0.45s entre centros -> ~2.2 Hz < 3 Hz)
  const dip1 = smoothDip(u, 0.24, 0.18) * 0.62;
  const hasSecond = (h1 & 3) !== 0; // 75% fazem falha dupla suave, 25% falha unica
  const dip2 = hasSecond ? smoothDip(u, 0.70, 0.19) * 0.44 : 0;
  const raw = 1 - dip1 - dip2;
  const factor = Math.max(SCENARIO_ANIM.FLICKER_MIN_FACTOR, Math.min(1, raw));
  return { factor, active: true };
}

/**
 * Calcula o estado de um pingo d'agua caindo de um cano em `pipeY` ate `floorY` e a ondinha
 * resultante no piso molhado. Pure function, sem alocacoes.
 */
export function sampleWaterDrip(timeSec, seed, pipeY, floorY = 0.025) {
  const h1 = hashSeed(seed);
  const h2 = hashSeed(seed + 53);
  const period = 3.2 + (h1 % 26) * 0.1; // 3.2s .. 5.7s
  const offset = (h2 % 1000) * 0.009;
  const height = Math.max(1.0, pipeY - floorY);
  const fallDur = Math.sqrt((2 * height) / SCENARIO_ANIM.DRIP_GRAVITY);
  const rippleDur = SCENARIO_ANIM.RIPPLE_DURATION;

  const t = ((timeSec + offset) % period + period) % period;

  let dropVisible = false;
  let dropY = pipeY;
  let dropStretch = 1;
  if (t < fallDur) {
    dropVisible = true;
    const fallen = 0.5 * SCENARIO_ANIM.DRIP_GRAVITY * t * t;
    dropY = Math.max(floorY + 0.05, pipeY - fallen);
    const speed = SCENARIO_ANIM.DRIP_GRAVITY * t;
    dropStretch = 0.7 + Math.min(1.6, speed * 0.11);
  }

  let rippleVisible = false;
  let rippleRadius = SCENARIO_ANIM.RIPPLE_MIN_RADIUS;
  let rippleAlpha = 0;
  const sinceHit = t - fallDur;
  if (sinceHit >= 0 && sinceHit < rippleDur) {
    rippleVisible = true;
    const p = sinceHit / rippleDur;
    const easeOut = 1 - (1 - p) * (1 - p);
    rippleRadius = SCENARIO_ANIM.RIPPLE_MIN_RADIUS
      + (SCENARIO_ANIM.RIPPLE_MAX_RADIUS - SCENARIO_ANIM.RIPPLE_MIN_RADIUS) * easeOut;
    rippleAlpha = (1 - p) * (1 - p);
  }

  return { dropVisible, dropY, dropStretch, rippleVisible, rippleRadius, rippleAlpha };
}
