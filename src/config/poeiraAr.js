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
  SIZE_MIN: 0.048,
  SIZE_MAX: 0.112,
  /** Ganho suave de tamanho e brilho quando o grao esta perto da camera (3 a 14 m). */
  NEAR_BOOST_START: 2.8,
  NEAR_BOOST_END: 15.0,
  NEAR_SIZE_BOOST: 1.38,
  NEAR_GLOW_BOOST: 1.28,
  /** Movimento quase parado (m/s) e balanco horizontal suave (m). */
  DRIFT_SPEED_Y_MIN: 0.025,
  DRIFT_SPEED_Y_MAX: 0.075,
  DRIFT_AMP_MIN: 0.16,
  DRIFT_AMP_MAX: 0.44,
  /** Opacidade maxima dentro do feixe (visivel nos feixes sem tampar jogadores nem lavar pichacao). */
  BEAM_OPACITY: 0.78,
  /** Brilho emissivo suave (abaixo do limiar do bloom 0.80 para nao estourar). */
  GLOW_SCALE: 0.79,
  /** Faixa de distancia da camera onde a poeira some perto do olho e some longe na nevoa (m). */
  NEAR_FADE_START: 1.0,
  NEAR_FADE_END: 2.6,
  FAR_FADE_START: 28.0,
  FAR_FADE_END: 56.0,
});

/**
 * Converte a lista de feixes do Executor Visual (feixesLuz() / scene.userData.feixesLuz:
 * { tipo, topo, base, altura, raioTopo, raioBase, giroY, cor }) ou feixes internos para o
 * formato unificado da poeira. Devolve lista vazia se a entrada nao for valida.
 */
export function adaptBeams(list) {
  if (!Array.isArray(list) || list.length === 0) return [];
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const f = list[i];
    if (!f) continue;
    // Formato do Executor Visual (src/world/nevoaFeixes.js)
    if (f.topo && typeof f.topo.x === 'number') {
      const topY = f.topo.y;
      const bottomY = f.base && typeof f.base.y === 'number'
        ? f.base.y
        : topY - Math.max(1, f.altura ?? 10);
      const slantX = (f.base?.x ?? f.topo.x) - f.topo.x;
      const slantZ = (f.base?.z ?? f.topo.z) - f.topo.z;
      const isStrip = Array.isArray(f.raioTopo) || Array.isArray(f.raioBase);
      const rTopX = Array.isArray(f.raioTopo) ? f.raioTopo[0] : (f.raioTopo ?? 1.8);
      const rTopZ = Array.isArray(f.raioTopo) ? f.raioTopo[1] : rTopX;
      const rBotX = Array.isArray(f.raioBase) ? f.raioBase[0] : (f.raioBase ?? rTopX * 1.8);
      const rBotZ = Array.isArray(f.raioBase) ? f.raioBase[1] : rBotX;
      out.push({
        kind: isStrip ? 'strip' : 'cone',
        x: f.topo.x,
        topY,
        bottomY,
        z: f.topo.z,
        rTop: rTopZ,
        rBottom: rBotZ,
        rTopLen: rTopX,
        rBottomLen: rBotX,
        rotY: f.giroY ?? 0,
        slantX,
        slantZ,
        color: f.cor ?? ART_PALETTE.CYAN,
        weight: f.tipo === 'neon' ? 1.25 : 1.0,
      });
      continue;
    }
    // Formato interno de beamsForMap()
    if (typeof f.x === 'number' && typeof f.topY === 'number') {
      out.push({
        kind: f.kind ?? 'cone',
        x: f.x,
        topY: f.topY,
        bottomY: f.bottomY ?? 1.2,
        z: f.z ?? 0,
        rTop: f.rTop ?? 2.4,
        rBottom: f.rBottom ?? 4.8,
        rTopLen: f.rTopLen ?? f.rTop ?? 2.4,
        rBottomLen: f.rBottomLen ?? f.rBottom ?? 4.8,
        rotY: f.rotY ?? 0,
        slantX: f.slantX ?? 0,
        slantZ: f.slantZ ?? 0,
        color: f.color ?? ART_PALETTE.CYAN,
        weight: f.weight ?? 1.0,
      });
    }
  }
  return out;
}

/**
 * Fontes de feixe de luz provisorias a partir das luminarias de teto, neons e janelas do mapa
 * (usadas como reserva quando scene.userData.feixesLuz nao esta presente).
 * @param {{ id?: string } | string | null} mapOrId
 */
export function beamsForMap(mapOrId) {
  const mapId = typeof mapOrId === 'string' ? mapOrId : (mapOrId?.id ?? 'sandbox');
  if (mapId === 'treino') {
    const beams = [];
    for (const zBand of [77.5, -77.5]) {
      const zoneColor = zBand > 0 ? ART_PALETTE.CYAN : ART_PALETTE.PINK;
      const altColor = zBand > 0 ? ART_PALETTE.LIME : ART_PALETTE.UV_PURPLE;
      for (let x = -72; x <= 72; x += 24) {
        beams.push({
          kind: 'cone',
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
          kind: 'cone',
          x: xBand, topY: 16.5, bottomY: 1.4, z,
          rTop: 3.4, rBottom: 6.2, slantX: 0, slantZ: 0,
          color: Math.abs(z) % 48 === 0 ? zoneColor : altColor,
          weight: 1.0,
        });
      }
    }
    beams.push(
      { kind: 'cone', x: 93, topY: 15.8, bottomY: 1.4, z: 32, rTop: 2.8, rBottom: 5.4, slantX: -4.2, slantZ: 0, color: '#4af0ff', weight: 1.3 },
      { kind: 'cone', x: 93, topY: 15.8, bottomY: 1.4, z: -12, rTop: 2.8, rBottom: 5.4, slantX: -4.2, slantZ: 0, color: '#ff5ce0', weight: 1.3 },
      { kind: 'cone', x: -93, topY: 15.8, bottomY: 1.4, z: -44, rTop: 2.8, rBottom: 5.4, slantX: 4.2, slantZ: 0, color: '#ffd588', weight: 1.3 },
    );
    return beams;
  }

  const beams = [];
  const zRows = [-22, -10, 2, 14, 24];
  for (let i = 0; i < zRows.length; i++) {
    const z = zRows[i];
    const leftCol = z < 4 ? ART_PALETTE.CYAN : ART_PALETTE.AMBER;
    const rightCol = z < 8 ? ART_PALETTE.PINK : ART_PALETTE.LIME;
    const midCol = z < 0 ? ART_PALETTE.PINK : ART_PALETTE.CYAN;
    beams.push(
      { kind: 'cone', x: -13.5, topY: 16.6, bottomY: 1.2, z: z + 0.6, rTop: 2.6, rBottom: 5.2, slantX: 0, slantZ: 0, color: leftCol, weight: 1.0 },
      { kind: 'cone', x: 13.5, topY: 16.6, bottomY: 1.2, z: z - 0.6, rTop: 2.6, rBottom: 5.2, slantX: 0, slantZ: 0, color: rightCol, weight: 1.0 },
      { kind: 'cone', x: 0, topY: 16.4, bottomY: 1.4, z, rTop: 2.4, rBottom: 4.8, slantX: 0, slantZ: 0, color: midCol, weight: 0.9 },
    );
  }
  beams.push(
    { kind: 'cone', x: -23.5, topY: 16.0, bottomY: 1.2, z: -10, rTop: 2.4, rBottom: 4.8, slantX: 4.4, slantZ: 0, color: '#4af0ff', weight: 1.35 },
    { kind: 'cone', x: -23.5, topY: 16.0, bottomY: 1.2, z: 10, rTop: 2.4, rBottom: 4.6, slantX: 4.4, slantZ: 0, color: '#ffd588', weight: 1.25 },
    { kind: 'cone', x: 23.5, topY: 16.0, bottomY: 1.2, z: -8, rTop: 2.4, rBottom: 4.8, slantX: -4.4, slantZ: 0, color: '#ff5ce0', weight: 1.35 },
    { kind: 'cone', x: 0, topY: 16.0, bottomY: 1.2, z: -23.5, rTop: 2.6, rBottom: 5.2, slantX: 0, slantZ: 4.4, color: '#9c70ff', weight: 1.35 },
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
