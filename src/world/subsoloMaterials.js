// Gerenciador de materiais de subsolo, qualidade (baixa/media/alta), cache e orcamento de memoria
// de texturas (ETAPA A / F5-04 + PBR CC0 2048/1024 100% WebGPU-safe).
// - Usa somente MeshStandardMaterial e MeshPhysicalMaterial padrao do Three.js (sem onBeforeCompile).
// - baixa e media: bases PBR 1024 WebP + normal/rugosidade 512 (total rigorosamente < 80 MB).
// - alta: bases PBR 2048 WebP (tijolo, concreto, teto) + normal 2048 + rugosidade 1024 (< 250 MB).
// - paredes combinam base PBR compartilhada nitida + camada unica de pichacao sem repeticao por cima.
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
import {
  PBR_PROFILES,
  getPbrBaseBytes,
  getPbrTextureSet,
} from './subsoloPbr.js';

/** Teto maximo de memoria de texturas para baixa e media (80 MB). */
export const MAX_TEXTURE_BUDGET_BYTES = 80 * 1024 * 1024;

/** Teto maximo de memoria de texturas para a qualidade alta (250 MB, com bases PBR 2048). */
export const MAX_HIGH_TEXTURE_BUDGET_BYTES = 250 * 1024 * 1024;

/** Memoria fixa das 24 pecas ilustradas + 6 decalques de piso (independente do perfil PBR). */
const FIXED_DECAL_AND_PIECE_BYTES = ILLUSTRATED_ART_BYTES + FLOOR_DETAILS_BYTES;

/**
 * Perfis de qualidade:
 * - baixa / media: bases PBR 1024, orcamento total rigorosamente < 80 MB
 * - alta: bases PBR 2048 (tijolo, concreto, teto) + normal 2048 + pichacao nitida (< 250 MB)
 */
export const QUALITY_PRESETS = Object.freeze({
  baixa: Object.freeze({
    basePbrSize: PBR_PROFILES.baixa.baseSize,
    pxPerMeter: 26,
    maxSide: 512,
    minSide: 96,
    budgetBytes: 74 * 1024 * 1024,
  }),
  media: Object.freeze({
    basePbrSize: PBR_PROFILES.media.baseSize,
    pxPerMeter: 44,
    maxSide: 768,
    minSide: 128,
    budgetBytes: 78.5 * 1024 * 1024,
  }),
  alta: Object.freeze({
    basePbrSize: PBR_PROFILES.alta.baseSize,
    pxPerMeter: 80,
    maxSide: 1536,
    minSide: 192,
    budgetBytes: 242 * 1024 * 1024,
  }),
});

/** Fator de memoria RGBA + emissivo fluorescente seletivo (0.5x = 1.25x) + mipmaps (~1.34x). */
const BYTES_PER_WALL_PX = 4 * 1.25 * 1.34;

/** Le a qualidade atual a partir do contrato unico src/config/artPalette.js. */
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
 * Calcula resolucoes (widthPx, heightPx) para cada painel unico de pichacao de parede respeitando
 * o orcamento do perfil (baixa e media < 80 MB com bases PBR 1024; alta < 250 MB com bases 2048).
 * Funcao pura (testavel em Node).
 * @param {Array<{ key: string, widthM: number, heightM: number }>} specs
 * @param {'baixa'|'media'|'alta'} [quality='media']
 */
export function planWallResolutions(specs, quality = 'media') {
  const resolvedQ = QUALITY_PRESETS[quality] ? quality : 'media';
  const preset = QUALITY_PRESETS[resolvedQ];
  const pbrBaseBytes = getPbrBaseBytes(resolvedQ);
  const sharedBytes = FIXED_DECAL_AND_PIECE_BYTES + pbrBaseBytes;
  const budgetBytes = resolvedQ === 'alta'
    ? Math.min(preset.budgetBytes, MAX_HIGH_TEXTURE_BUDGET_BYTES - 4 * 1024 * 1024)
    : Math.min(preset.budgetBytes, MAX_TEXTURE_BUDGET_BYTES - 1.2 * 1024 * 1024);
  const wallBudgetBytes = Math.max(6 * 1024 * 1024, budgetBytes - sharedBytes);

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
    return { items, wallBytes, totalBytes: wallBytes + sharedBytes, pxPerMeter: pxPerM };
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
    quality: resolvedQ,
    basePbrSize: preset.basePbrSize,
    panelCount: specs.length,
    pbrBaseMB: +(pbrBaseBytes / (1024 * 1024)).toFixed(2),
    wallGraffitiMB: +(plan.wallBytes / (1024 * 1024)).toFixed(2),
    totalBytes: plan.totalBytes,
    totalMB: +(plan.totalBytes / (1024 * 1024)).toFixed(2),
    budgetMB: +(budgetBytes / (1024 * 1024)).toFixed(2),
    pxPerMeter: plan.pxPerMeter,
    byKey: new Map(plan.items.map((it) => [it.key, it])),
  };
}

function makeUniqueTexture(canvas, isColor = true) {
  const tex = new THREE.CanvasTexture(canvas);
  // SEM repeticao na pichacao das paredes (ETAPA A): ClampToEdgeWrapping garante painel unico.
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 16;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeTiledTexture(canvas, isColor = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 16;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Cache de materiais unicos de pichacao por `${mapId}|${quality}|${wallKey}` (evita regerar no mesmo cliente)
const wallMaterialCache = new Map();

/**
 * Cria os materiais compartilhados PBR (chao, teto, base de tijolo, base de concreto, metal,
 * faixas de movimento, frases de degrau) e a fabrica de camadas UNICAS de pichacao por parede.
 * 100% MeshStandardMaterial / MeshPhysicalMaterial (sem shader customizado, compativel com WebGPU).
 */
export function createSubsoloMaterials(mapId = 'sandbox', { quality = null } = {}) {
  const resolvedQuality = resolveQuality(quality);
  const baseSeed = hashKey(String(mapId));
  const hasDom = typeof document !== 'undefined';
  const pbr = hasDom ? getPbrTextureSet(resolvedQuality) : null;

  // 1. Piso de concreto industrial PBR (MeshPhysicalMaterial com clearcoat na alta; MeshStandardMaterial PBR na baixa/media)
  let floorConcrete;
  if (pbr && resolvedQuality === 'alta') {
    floorConcrete = new THREE.MeshPhysicalMaterial({
      map: pbr.concreto.cor,
      normalMap: pbr.concreto.normal,
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughnessMap: pbr.concreto.rugosidade,
      roughness: 1.0,
      metalness: 0.22,
      clearcoat: 0.36,
      clearcoatRoughness: 0.80,
      clearcoatRoughnessMap: pbr.concreto.rugosidade,
      clearcoatNormalMap: pbr.concreto.normal,
      clearcoatNormalScale: new THREE.Vector2(0.55, 0.55),
      envMapIntensity: 2.1,
      vertexColors: true,
    });
  } else if (pbr) {
    floorConcrete = new THREE.MeshStandardMaterial({
      map: pbr.concreto.cor,
      normalMap: pbr.concreto.normal,
      normalScale: new THREE.Vector2(1.35, 1.35),
      roughnessMap: pbr.concreto.rugosidade,
      roughness: 1.0,
      metalness: 0.26,
      envMapIntensity: 2.35,
      vertexColors: true,
    });
  } else {
    const floorSet = hasDom ? generateFloorConcreteTextures(baseSeed + 307, { size: 1024, auxSize: 512 }) : null;
    floorConcrete = floorSet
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
  }
  floorConcrete.userData.artRole = 'floor';

  // 2. Teto industrial de laje e placas PBR (uv1 metrica para nitidez igual no Sandbox e Treino)
  const ceilingConcrete = pbr
    ? new THREE.MeshStandardMaterial({
        map: pbr.teto.cor,
        normalMap: pbr.teto.normal,
        normalScale: new THREE.Vector2(1.45, 1.45),
        roughnessMap: pbr.teto.rugosidade,
        roughness: 1.0,
        metalness: 0.08,
        emissive: new THREE.Color(0x0c0e18),
        emissiveIntensity: 0.08,
        envMapIntensity: 1.65,
        vertexColors: true,
      })
    : new THREE.MeshStandardMaterial({ color: '#7a7c82', roughness: 0.88 });
  ceilingConcrete.userData.artRole = 'ceiling';

  // 3. Bases PBR compartilhadas de parede (tijolo 2048/1024 e concreto moldado 2048/1024, uv1 metrica + vertexColors)
  const wallBrickBase = pbr
    ? new THREE.MeshStandardMaterial({
        map: pbr.tijolo.cor,
        normalMap: pbr.tijolo.normal,
        normalScale: new THREE.Vector2(1.5, 1.5),
        roughnessMap: pbr.tijolo.rugosidade,
        roughness: 1.0,
        metalness: 0.06,
        envMapIntensity: 1.55,
        vertexColors: true,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    : new THREE.MeshStandardMaterial({ color: '#4c4658', roughness: 0.86 });

  const wallConcreteBase = pbr
    ? new THREE.MeshStandardMaterial({
        map: pbr.teto.cor,
        normalMap: pbr.teto.normal,
        normalScale: new THREE.Vector2(1.4, 1.4),
        roughnessMap: pbr.teto.rugosidade,
        roughness: 1.0,
        metalness: 0.10,
        envMapIntensity: 1.65,
        vertexColors: true,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    : new THREE.MeshStandardMaterial({ color: '#5c5868', roughness: 0.84 });

  // 4. Concreto base escuro para a caixa estrutural atras dos paineis e partes nao visiveis (ex.: fosso)
  const baseConcrete = new THREE.MeshStandardMaterial({
    color: '#464354',
    roughness: 0.9,
    metalness: 0.05,
  });

  // 5. Metal industrial escuro PBR (vigas, canos, carcacas de luminarias, batentes, corrimoes e pads)
  let darkMetal;
  if (pbr) {
    darkMetal = new THREE.MeshStandardMaterial({
      map: pbr.metal.cor,
      normalMap: pbr.metal.normal,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: pbr.metal.rugosidade,
      roughness: 0.86,
      metalness: 0.78,
      envMapIntensity: 2.1,
    });
  } else {
    const metalSet = hasDom ? generateDarkMetalTextures(baseSeed + 409, { size: 256 }) : null;
    darkMetal = metalSet
      ? new THREE.MeshStandardMaterial({
          map: makeTiledTexture(metalSet.colorCanvas, true),
          bumpMap: makeTiledTexture(metalSet.bumpCanvas, false),
          bumpScale: 0.025,
          roughness: 0.36,
          metalness: 0.78,
        })
      : new THREE.MeshStandardMaterial({ color: '#332e42', roughness: 0.36, metalness: 0.78 });
  }

  // Atlas unico de frases pintadas a mao nos degraus (F5-03)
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

  // Marcacoes fluorescentes consistentes de superficies de movimento (ESTETICA.md principio 4)
  const wallrunTape = new THREE.MeshBasicMaterial({ color: ESTETICA_PALETTE.cyan });
  const padAccent = new THREE.MeshBasicMaterial({ color: ESTETICA_PALETTE.lime });
  const railTape = new THREE.MeshBasicMaterial({ color: ESTETICA_PALETTE.orange });

  // Contornos leves nas arestas
  const edgeSolid = new THREE.LineBasicMaterial({ color: ESTETICA_PALETTE.shadowFloor });
  const edgeWallrun = new THREE.LineBasicMaterial({ color: ESTETICA_PALETTE.cyan });
  const edgePad = new THREE.LineBasicMaterial({ color: ESTETICA_PALETTE.lime });
  const edgeRail = new THREE.LineBasicMaterial({ color: ESTETICA_PALETTE.orange });

  /**
   * Cria ou recupera do cache o material UNICO de pichacao (overlay transparente com o mesmo
   * normalMap e roughnessMap PBR da parede em uv1 para o relevo do tijolo aparecer atraves da tinta).
   */
  const getUniqueWallMaterial = ({ key, widthM, heightM, widthPx, heightPx, materialKind, excludePieceIds }) => {
    const cacheId = `${mapId}|${resolvedQuality}|${key}`;
    if (wallMaterialCache.has(cacheId)) return wallMaterialCache.get(cacheId);

    const seed = hashKey(`${mapId}:${key}`);
    const usePbrBase = Boolean(pbr);
    const generated = generateUniqueWallTextures({
      widthPx,
      heightPx,
      widthM,
      heightM,
      materialKind,
      seed,
      excludePieceIds,
      cleanBase: false,
      transparentBase: usePbrBase,
    });

    let material;
    if (generated.colorCanvas) {
      const isBrick = materialKind === 'brick';
      const baseSet = pbr ? (isBrick ? pbr.tijolo : pbr.teto) : null;
      const matCfg = {
        map: makeUniqueTexture(generated.colorCanvas, true),
        roughness: baseSet ? 0.86 : (isBrick ? 0.86 : 0.84),
        metalness: 0.06,
        envMapIntensity: 1.45,
        transparent: usePbrBase,
        alphaTest: usePbrBase ? 0.04 : 0,
        depthWrite: !usePbrBase,
        polygonOffset: true,
        polygonOffsetFactor: usePbrBase ? -2 : -1,
        polygonOffsetUnits: usePbrBase ? -2 : -1,
      };
      if (baseSet && resolvedQuality === 'alta') {
        // Na qualidade alta, o relevo real do tijolo/concreto atravessa tambem a tinta spray
        matCfg.normalMap = baseSet.normal;
        matCfg.normalScale = new THREE.Vector2(isBrick ? 1.25 : 1.15, isBrick ? 1.25 : 1.15);
        matCfg.roughnessMap = baseSet.rugosidade;
      }
      if (generated.emissiveCanvas) {
        matCfg.emissive = new THREE.Color(0xffffff);
        matCfg.emissiveMap = makeUniqueTexture(generated.emissiveCanvas, true);
        // Brilho seletivo de tinta fluorescente no escuro (sempre abaixo de BLOOM_LIMIAR 0.80 e dos jogadores)
        matCfg.emissiveIntensity = isBrick ? 0.44 : 0.40;
      }
      material = new THREE.MeshStandardMaterial(matCfg);
    } else {
      material = new THREE.MeshStandardMaterial({ color: ESTETICA_PALETTE.baseMid, roughness: 0.85 });
    }

    const entry = { material, plan: generated.plan, isOverlay: usePbrBase };
    if (hasDom) wallMaterialCache.set(cacheId, entry);
    return entry;
  };

  return {
    quality: resolvedQuality,
    pbr,
    floorConcrete,
    ceilingConcrete,
    wallBrickBase,
    wallConcreteBase,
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
