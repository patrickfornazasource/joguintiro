// Configuracao e geracao pura de fontes de feixe para a poeira no ar (art/poeira-1).
// Sem Three.js e sem DOM: testavel em Node. Zero impacto em fisica, dano ou regras.
import { ART_PALETTE } from './artPalette.js';

export const POEIRA_AR = Object.freeze({
  /** Limite maximo absoluto de particulas numa unica chamada de desenho. */
  MAX_PARTICLES: 2000,
  /** Contagem ativa por nivel de qualidade (baixa = menos particulas; ?reduzir=1 = some). */
  COUNT: Object.freeze({
    baixa: Object.freeze({ sandbox: 450, treino: 550 }),
    media: Object.freeze({ sandbox: 1350, treino: 1600 }),
    alta: Object.freeze({ sandbox: 1800, treino: 2000 }),
  }),
  /** Tamanho dos graos de poeira (m): pequenos e discretos ("menos e mais"). */
  SIZE_MIN: 0.042,
  SIZE_MAX: 0.096,
  /** Movimento quase parado (m/s) e balanco horizontal suave (m). */
  DRIFT_SPEED_Y_MIN: 0.025,
  DRIFT_SPEED_Y_MAX: 0.075,
  DRIFT_AMP_MIN: 0.16,
  DRIFT_AMP_MAX: 0.44,
  /** Opacidade maxima dentro do feixe (baixa para nunca tampar jogadores nem lavar pichacao). */
  BEAM_OPACITY: 0.58,
  /** Brilho emissivo suave (abaixo do limiar do bloom 0.80 para nao estourar). */
  GLOW_SCALE: 0.78,
  /** Faixa de distancia da camera onde a poeira some perto do olho e some longe na nevoa (m). */
  NEAR_FADE_START: 0.8,
  NEAR_FADE_END: 2.6,
  FAR_FADE_START: 28.0,
  FAR_FADE_END: 56.0,
});

/**
 * Fontes de feixe de luz provisorias a partir das luminarias de teto, neons e janelas do mapa
 * (ate a lista definitiva de feixes do Executor Visual entrar). Cada feixe descreve um volume
 * conico/cilindrico descendo da origem (x, topY, z) ate bottomY com raio rTop -> rBottom e cor.
 * @param {{ id?: string } | string | null} mapOrId
 * @returns {Array<{ x: number, topY: number, bottomY: number, z: number, rTop: number, rBottom: number, slantX: number, slantZ: number, color: string, weight: number }>}
 */
export function beamsForMap(mapOrId) {
  const mapId = typeof mapOrId === 'string' ? mapOrId : (mapOrId?.id ?? 'sandbox');
  if (mapId === 'treino') {
    const beams = [];
    // Luminarias do teto nos 4 corredores ao redor do bloco central (-55..55)
    for (const zBand of [77.5, -77.5]) {
      const zoneColor = zBand > 0 ? ART_PALETTE.CYAN : ART_PALETTE.PINK;
      const altColor = zBand > 0 ? ART_PALETTE.LIME : ART_PALETTE.UV_PURPLE;
      for (let x = -72; x <= 72; x += 24) {
        beams.push({
          x, topY: 16.5, bottomY: 1.4, z: zBand,
          rTop: 3.4, rBottom: 6.2, slantX: 0, slantZ: 0,
          color: Math.abs(x) % 48 === 0 ? zoneColor : altColor,
          weight: 1.0,
        });
      }
    }
    for (const xBand of [77.5, -77.5]) {
      const zoneColor = xBand > 0 ? ART_PALETTE.CYAN : ART_PALETTE.AMBER;
      const altColor = xBand > 0 ? ART_PALETTE.PINK : ART_PALETTE.CYAN;
      for (let z = -60; z <= 60; z += 24) {
        beams.push({
          x: xBand, topY: 16.5, bottomY: 1.4, z,
          rTop: 3.4, rBottom: 6.2, slantX: 0, slantZ: 0,
          color: Math.abs(z) % 48 === 0 ? zoneColor : altColor,
          weight: 1.0,
        });
      }
    }
    // Feixes diagonais das janelas altas (subsoloLighting.js)
    beams.push(
      { x: 93, topY: 15.8, bottomY: 1.4, z: 32, rTop: 2.8, rBottom: 5.4, slantX: -4.2, slantZ: 0, color: '#4af0ff', weight: 1.3 },
      { x: 93, topY: 15.8, bottomY: 1.4, z: -12, rTop: 2.8, rBottom: 5.4, slantX: -4.2, slantZ: 0, color: '#ff5ce0', weight: 1.3 },
      { x: -93, topY: 15.8, bottomY: 1.4, z: -44, rTop: 2.8, rBottom: 5.4, slantX: 4.2, slantZ: 0, color: '#ffd588', weight: 1.3 },
    );
    return beams;
  }

  // Sandbox: luminarias de teto + feixes diagonais das janelas + zonas neon de parede
  const beams = [];
  const zRows = [-22, -10, 2, 14, 24];
  for (let i = 0; i < zRows.length; i++) {
    const z = zRows[i];
    const leftCol = z < 4 ? ART_PALETTE.CYAN : ART_PALETTE.AMBER;
    const rightCol = z < 8 ? ART_PALETTE.PINK : ART_PALETTE.LIME;
    const midCol = z < 0 ? ART_PALETTE.PINK : ART_PALETTE.CYAN;
    beams.push(
      { x: -13.5, topY: 16.6, bottomY: 1.2, z: z + 0.6, rTop: 2.6, rBottom: 5.2, slantX: 0, slantZ: 0, color: leftCol, weight: 1.0 },
      { x: 13.5, topY: 16.6, bottomY: 1.2, z: z - 0.6, rTop: 2.6, rBottom: 5.2, slantX: 0, slantZ: 0, color: rightCol, weight: 1.0 },
      { x: 0, topY: 16.4, bottomY: 1.4, z, rTop: 2.4, rBottom: 4.8, slantX: 0, slantZ: 0, color: midCol, weight: 0.9 },
    );
  }
  // Feixes inclinados das janelas altas (subsoloLighting.js)
  beams.push(
    { x: -23.5, topY: 16.0, bottomY: 1.2, z: -10, rTop: 2.4, rBottom: 4.8, slantX: 4.4, slantZ: 0, color: '#4af0ff', weight: 1.35 },
    { x: -23.5, topY: 16.0, bottomY: 1.2, z: 10, rTop: 2.4, rBottom: 4.6, slantX: 4.4, slantZ: 0, color: '#ffd588', weight: 1.25 },
    { x: 23.5, topY: 16.0, bottomY: 1.2, z: -8, rTop: 2.4, rBottom: 4.8, slantX: -4.4, slantZ: 0, color: '#ff5ce0', weight: 1.35 },
    { x: 0, topY: 16.0, bottomY: 1.2, z: -23.5, rTop: 2.6, rBottom: 5.2, slantX: 0, slantZ: 4.4, color: '#9c70ff', weight: 1.35 },
  );
  return beams;
}

/** Contagem ativa de poeira para um mapa e qualidade, sempre <= MAX_PARTICLES. */
export function dustCountFor(mapId, quality, reduced = false) {
  if (reduced) return 0;
  const key = mapId === 'treino' ? 'treino' : 'sandbox';
  const raw = POEIRA_AR.COUNT[quality]?.[key] ?? POEIRA_AR.COUNT.media[key];
  return Math.max(0, Math.min(POEIRA_AR.MAX_PARTICLES, raw));
}
