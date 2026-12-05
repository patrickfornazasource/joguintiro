// Gerenciador de materiais de subsolo, qualidade (baixa/média/alta), cache e orçamento de memória
// de texturas (ETAPA A / F5-04). Garante textura ÚNICA por parede/trecho (sem RepeatWrapping nas
// paredes) dentro de um teto rígido abaixo de 80 MB de VRAM.
import * as THREE from 'three';
import { getArtQuality } from '../config/artPalette.js';
import {
  ESTETICA_PALETTE,
  STAIR_PHRASES,
  generateUniqueWallTextures,
  generateFloorConcreteTextures,
  generateDarkMetalTextures,
  generateStairPhraseAtlas,
} from './graffiti.js';
import { ILLUSTRATED_ART_BYTES } from './illustratedGraffiti.js';
import { FLOOR_DETAILS_BYTES } from './subsoloFloorDetails.js';

/** Memoria fixa das texturas de piso (1024 cor + 512 bump + 512 roughness + decalques de piso) e 24 pecas. */
const SHARED_ART_BYTES = ILLUSTRATED_ART_BYTES
  + FLOOR_DETAILS_BYTES
  + Math.round((1024 * 1024 + 2 * 512 * 512) * 4 * 1.34);

/** Perfis de qualidade para resolucao das texturas de parede + piso + 24 pecas (sempre abaixo de 80 MB). */
export const QUALITY_PRESETS = Object.freeze({
  baixa: Object.freeze({ pxPerMeter: 34, maxSide: 512, minSide: 96, budgetBytes: 58 * 1024 * 1024 }),
  media: Object.freeze({ pxPerMeter: 54, maxSide: 1024, minSide: 160, budgetBytes: 68 * 1024 * 1024 }),
  alta: Object.freeze({ pxPerMeter: 80, maxSide: 1536, minSide: 192, budgetBytes: 76 * 1024 * 1024 }),
});

/** Teto maximo absoluto permitido de memoria de texturas (80 MB). */
export const MAX_TEXTURE_BUDGET_BYTES = 80 * 1024 * 1024;

/** Fator de memoria RGBA + emissivo fluorescente seletivo (0.5x = 1.25x) + mipmaps (~1.34x). */
const BYTES_PER_WALL_PX = 4 * 1.25 * 1.34;

/** Lê a qualidade atual a partir do contrato único src/config/artPalette.js. */
export function resolveQuality(explicit = null) {
  if (explicit && QUALITY_PRESETS[explicit]) return explicit;
  const current = getArtQuality();
  return QUALITY_PRESETS[current] ? current : 'media';
}

export function hashKey(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

function roundDim(v, minSide, maxSide) {
  const clamped = Math.max(minSide, Math.min(maxSide, v));
  return Math.max(64, Math.round(clamped / 32) * 32);
}

/**
 * Calcula resoluções (widthPx, heightPx) para cada painel único de parede respeitando o orçamento
 * de memória do perfil de qualidade (sempre abaixo de 80 MB). Função pura (testável em Node).
 * @param {Array<{ key: string, widthM: number, heightM: number }>} specs
 * @param {'baixa'|'media'|'alta'} [quality='media']
 */
export function planWallResolutions(specs, quality = 'media') {
  const preset = QUALITY_PRESETS[quality] ?? QUALITY_PRESETS.media;
  const budgetBytes = Math.min(preset.budgetBytes, MAX_TEXTURE_BUDGET_BYTES - 4 * 1024 * 1024);
  const wallBudgetBytes = Math.max(8 * 1024 * 1024, budgetBytes - SHARED_ART_BYTES);

  const densityWeight = (s) => {
    const area = s.widthM * s.heightM;
    if (area <= 24) return 1.8;
    if (area <= 90) return 1.4;
    if (area <= 160) return 1.0;
    return 0.78;
  };

  const measure = (pxPerM, floorSide = preset.minSide, allowMinBoost = true) => {
    let wallBytes = 0;
    const items = specs.map((s) => {
      const wFactor = densityWeight(s);
      const localMin = allowMinBoost && s.widthM * s.heightM <= 90 ? Math.max(floorSide, 128) : floorSide;
      const widthPx = roundDim(s.widthM * pxPerM * wFactor, localMin, preset.maxSide);
      const heightPx = roundDim(s.heightM * pxPerM * wFactor, localMin, preset.maxSide);
      const bytes = Math.round(widthPx * heightPx * BYTES_PER_WALL_PX);
      wallBytes += bytes;
      return { key: s.key, widthPx, heightPx, bytes };
    });
    return { items, wallBytes, totalBytes: wallBytes + SHARED_ART_BYTES, pxPerMeter: pxPerM };
  };

  let plan = measure(preset.pxPerMeter);
  for (let pass = 0; pass < 6 && plan.wallBytes > wallBudgetBytes && specs.length > 0; pass++) {
    const ratio = Math.sqrt(wallBudgetBytes / plan.wallBytes) * 0.94;
    const adjustedPx = Math.max(8, plan.pxPerMeter * ratio);
    const floorSide = pass >= 2 ? 64 : pass === 1 ? 96 : 128;
    const next = measure(adjustedPx, floorSide, pass === 0);
    plan = { items: next.items, wallBytes: next.wallBytes, totalBytes: next.totalBytes, pxPerMeter: +adjustedPx.toFixed(1) };
  }

  return {
    quality,
    panelCount: specs.length,
    totalBytes: plan.totalBytes,
    totalMB: +(plan.totalBytes / (1024 * 1024)).toFixed(2),
    budgetMB: +(budgetBytes / (1024 * 1024)).toFixed(2),
    pxPerMeter: plan.pxPerMeter,
    byKey: new Map(plan.items.map((it) => [it.key, it])),
  };
}

function makeUniqueTexture(canvas, isColor = true) {
  const tex = new THREE.CanvasTexture(canvas);
  // SEM repetição nas paredes (ETAPA A): ClampToEdgeWrapping garante painel único.
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeTiledTexture(canvas, isColor = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Cache de materiais únicos de parede por `${mapId}|${quality}|${wallKey}` (evita regerar no mesmo cliente)
const wallMaterialCache = new Map();

/**
 * Cria os materiais compartilhados (chão, metal, faixas de movimento, frases de degrau)
 * e a fábrica de materiais ÚNICOS por parede/trecho dentro do orçamento de memória.
 */
export function createSubsoloMaterials(mapId = 'sandbox', { quality = null } = {}) {
  const resolvedQuality = resolveQuality(quality);
  const baseSeed = hashKey(String(mapId));
  const hasDom = typeof document !== 'undefined';

  // Piso de concreto industrial (1024x1024 placas/juntas/agregado + bump + roughness umida sutil)
  const floorSet = hasDom ? generateFloorConcreteTextures(baseSeed + 307, { size: 1024, auxSize: 512 }) : null;
  const floorConcrete = floorSet
    ? new THREE.MeshStandardMaterial({
        map: makeTiledTexture(floorSet.colorCanvas, true),
        bumpMap: makeTiledTexture(floorSet.bumpCanvas, false),
        bumpScale: 0.048,
        roughnessMap: makeTiledTexture(floorSet.roughnessCanvas, false),
        roughness: 1.0,
        metalness: 0.16,
        envMapIntensity: 1.4,
      })
    : new THREE.MeshStandardMaterial({ color: '#767880', roughness: 0.85 });
  floorConcrete.userData.artRole = 'floor';

  // Concreto base escuro para a caixa estrutural atrás dos painéis e partes não visíveis (ex.: fosso)
  const baseConcrete = new THREE.MeshStandardMaterial({
    color: '#565066',
    roughness: 0.9,
    metalness: 0.04,
  });

  // Metal escuro escovado para corrimãos e bases de plataforma de salto
  const metalSet = hasDom ? generateDarkMetalTextures(baseSeed + 409, { size: 256 }) : null;
  const darkMetal = metalSet
    ? new THREE.MeshStandardMaterial({
        map: makeTiledTexture(metalSet.colorCanvas, true),
        bumpMap: makeTiledTexture(metalSet.bumpCanvas, false),
        bumpScale: 0.025,
        roughness: 0.36,
        metalness: 0.78,
      })
    : new THREE.MeshStandardMaterial({ color: '#332e42', roughness: 0.36, metalness: 0.78 });

  // Atlas único de frases pintadas à mão nos degraus (F5-03)
  let stairRiserMaterial;
  let stairPhraseCount = STAIR_PHRASES.length;
  if (hasDom) {
    const atlas = generateStairPhraseAtlas(STAIR_PHRASES, baseSeed + 509);
    stairPhraseCount = atlas.count;
    stairRiserMaterial = new THREE.MeshStandardMaterial({
      map: makeUniqueTexture(atlas.colorCanvas, true),
      emissive: new THREE.Color(0xffffff),
      emissiveMap: makeUniqueTexture(atlas.emissiveCanvas, true),
      emissiveIntensity: 0.68,
      roughness: 0.8,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
  } else {
    stairRiserMaterial = new THREE.MeshStandardMaterial({ color: ESTETICA_PALETTE.pink, roughness: 0.8 });
  }

  // Marcações fluorescentes consistentes de superfícies de movimento (ESTETICA.md princípio 4)
  const wallrunTape = new THREE.MeshBasicMaterial({ color: ESTETICA_PALETTE.cyan });
  const padAccent = new THREE.MeshBasicMaterial({ color: ESTETICA_PALETTE.lime });
  const railTape = new THREE.MeshBasicMaterial({ color: ESTETICA_PALETTE.orange });

  // Contornos leves nas arestas
  const edgeSolid = new THREE.LineBasicMaterial({ color: ESTETICA_PALETTE.shadowFloor });
  const edgeWallrun = new THREE.LineBasicMaterial({ color: ESTETICA_PALETTE.cyan });
  const edgePad = new THREE.LineBasicMaterial({ color: ESTETICA_PALETTE.lime });
  const edgeRail = new THREE.LineBasicMaterial({ color: ESTETICA_PALETTE.orange });

  /**
   * Cria ou recupera do cache o material ÚNICO (sem repetição) para um painel de parede.
   * Semente derivada do id do mapa e da posição/face do painel: mesmo painel, mesmo visual sempre.
   */
  const getUniqueWallMaterial = ({ key, widthM, heightM, widthPx, heightPx, materialKind, excludePieceIds }) => {
    const cacheId = `${mapId}|${resolvedQuality}|${key}`;
    if (wallMaterialCache.has(cacheId)) return wallMaterialCache.get(cacheId);

    const seed = hashKey(`${mapId}:${key}`);
    const generated = generateUniqueWallTextures({
      widthPx,
      heightPx,
      widthM,
      heightM,
      materialKind,
      seed,
      excludePieceIds,
      cleanBase: false,
    });

    let material;
    if (generated.colorCanvas) {
      const matCfg = {
        map: makeUniqueTexture(generated.colorCanvas, true),
        roughness: materialKind === 'brick' ? 0.86 : 0.84,
        metalness: 0.04,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      };
      if (generated.emissiveCanvas) {
        matCfg.emissive = new THREE.Color(0xffffff);
        matCfg.emissiveMap = makeUniqueTexture(generated.emissiveCanvas, true);
        // Brilho seletivo de tinta fluorescente no escuro (sempre abaixo de BLOOM_LIMIAR 0.80 e dos jogadores)
        matCfg.emissiveIntensity = materialKind === 'brick' ? 0.44 : 0.40;
      }
      material = new THREE.MeshStandardMaterial(matCfg);
    } else {
      material = new THREE.MeshStandardMaterial({ color: ESTETICA_PALETTE.baseMid, roughness: 0.85 });
    }

    const entry = { material, plan: generated.plan };
    if (hasDom) wallMaterialCache.set(cacheId, entry);
    return entry;
  };

  return {
    quality: resolvedQuality,
    floorConcrete,
    baseConcrete,
    darkMetal,
    stairRiserMaterial,
    stairPhraseCount,
    wallrunTape,
    padAccent,
    railTape,
    edgeSolid,
    edgeWallrun,
    edgePad,
    edgeRail,
    getUniqueWallMaterial,
  };
}
