// Gerenciador de materiais de subsolo, qualidade (baixa/media/alta), cache e orcamento de memoria
// de texturas (ETAPA A / F5-04 + PBR CC0 2048/1024 + Atlas de Pichacao, 100% WebGPU-safe).
// - Usa somente MeshStandardMaterial e MeshPhysicalMaterial padrao do Three.js (sem onBeforeCompile).
// - baixa: bases PBR 1024 (so cor, sem normal/roughness para velocidade em placas fracas e CI) + 4 atlas 512 (< 80 MB).
// - media: bases PBR 1024 completas (cor + normal + roughness) + 6 atlas 512 (< 80 MB).
// - alta: bases PBR 2048 completas + 6 atlas 1024 (< 250 MB).
// - Usa atlas compartilhados de pichacao (4 a 6 folhas com recortes/espelhamentos unicos por painel)
//   em vez de um par de CanvasTextures por parede, reduzindo ~272 texturas para 8-12 texturas.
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

/** Fator de memoria RGBA + emissivo fluorescente seletivo (0.5x = 1.25x) + mipmaps (~1.34x). */
const BYTES_PER_WALL_PX = 4 * 1.25 * 1.34;

/**
 * Perfis de qualidade:
 * - baixa: bases PBR 1024 (cor), 2 atlas de pichacao 512 -> ~53 MB (< 80 MB)
 * - media: bases PBR 1024 (cor + normal + roughness), 2 atlas de pichacao 1024 + decalques piso -> ~77 MB (< 80 MB)
 * - alta: bases PBR 2048 (cor + normal + roughness), 6 atlas de pichacao 1024 -> ~229 MB (< 250 MB)
 */
export const QUALITY_PRESETS = Object.freeze({
  baixa: Object.freeze({
    basePbrSize: PBR_PROFILES.baixa.baseSize,
    atlasCount: 2,
    atlasSize: 512,
    pxPerMeter: 36,
    maxSide: 512,
    minSide: 128,
    budgetBytes: 74 * 1024 * 1024,
  }),
  media: Object.freeze({
    basePbrSize: PBR_PROFILES.media.baseSize,
    atlasCount: 2,
    atlasSize: 768,
    pxPerMeter: 56,
    maxSide: 768,
    minSide: 128,
    budgetBytes: 78.8 * 1024 * 1024,
  }),
  alta: Object.freeze({
    basePbrSize: PBR_PROFILES.alta.baseSize,
    atlasCount: 6,
    atlasSize: 1024,
    pxPerMeter: 80,
    maxSide: 1536,
    minSide: 192,
    budgetBytes: 242 * 1024 * 1024,
  }),
});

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

/**
 * Calcula o orcamento total de memoria de texturas (PBR base + 24 pecas + decalques de piso +
 * atlas compartilhados de pichacao de parede com emissivo seletivo e mipmaps).
 * Funcao pura (testavel em Node).
 * @param {Array<{ key: string, widthM: number, heightM: number }>} specs
 * @param {'baixa'|'media'|'alta'} [quality='media']
 */
export function planWallResolutions(specs, quality = 'media') {
  const resolvedQ = QUALITY_PRESETS[quality] ? quality : 'media';
  const preset = QUALITY_PRESETS[resolvedQ];
  const pbrBaseBytes = getPbrBaseBytes(resolvedQ);
  const fixedBytes = resolvedQ === 'baixa' ? ILLUSTRATED_ART_BYTES : FIXED_DECAL_AND_PIECE_BYTES;
  const atlasBytes = specs.length > 0
    ? Math.round(preset.atlasCount * preset.atlasSize * preset.atlasSize * BYTES_PER_WALL_PX)
    : 0;
  const totalBytes = fixedBytes + pbrBaseBytes + atlasBytes;
  const budgetBytes = resolvedQ === 'alta'
    ? Math.min(preset.budgetBytes, MAX_HIGH_TEXTURE_BUDGET_BYTES - 4 * 1024 * 1024)
    : Math.min(preset.budgetBytes, MAX_TEXTURE_BUDGET_BYTES - 1.2 * 1024 * 1024);

  const byKey = new Map();
  for (const s of specs) {
    byKey.set(s.key, {
      key: s.key,
      widthPx: preset.atlasSize,
      heightPx: preset.atlasSize,
      bytes: Math.round((preset.atlasSize * preset.atlasSize * BYTES_PER_WALL_PX) / Math.max(1, specs.length)),
    });
  }

  return {
    quality: resolvedQ,
    basePbrSize: preset.basePbrSize,
    atlasCount: preset.atlasCount,
    atlasSize: preset.atlasSize,
    panelCount: specs.length,
    pbrBaseMB: +(pbrBaseBytes / (1024 * 1024)).toFixed(2),
    illustratedAndFloorMB: +(fixedBytes / (1024 * 1024)).toFixed(2),
    wallGraffitiMB: +(atlasBytes / (1024 * 1024)).toFixed(2),
    totalBytes,
    totalMB: +(totalBytes / (1024 * 1024)).toFixed(2),
    budgetMB: +(budgetBytes / (1024 * 1024)).toFixed(2),
    pxPerMeter: +(preset.atlasSize / 14).toFixed(1),
    byKey,
  };
}

function makeUniqueTexture(canvas, isColor = true) {
  const tex = new THREE.CanvasTexture(canvas);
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

// Cache de atlas compartilhados de pichacao por `${mapId}|${quality}` (evita regerar no mesmo cliente)
const graffitiAtlasCache = new Map();

function buildGraffitiAtlases(mapId, resolvedQuality, pbr, baseSeed) {
  const cacheId = `${mapId}|${resolvedQuality}`;
  if (graffitiAtlasCache.has(cacheId)) return graffitiAtlasCache.get(cacheId);

  const preset = QUALITY_PRESETS[resolvedQuality] ?? QUALITY_PRESETS.media;
  const hasDom = typeof document !== 'undefined';
  const atlases = [];
  let prevPieceIds = [];

  for (let i = 0; i < preset.atlasCount; i++) {
    const isBrick = i % 2 === 0;
    const seed = baseSeed + 7001 + i * 193;
    const generated = generateUniqueWallTextures({
      widthPx: preset.atlasSize,
      heightPx: preset.atlasSize,
      widthM: 18,
      heightM: 12,
      materialKind: isBrick ? 'brick' : 'concrete',
      seed,
      excludePieceIds: prevPieceIds,
      cleanBase: false,
      transparentBase: Boolean(pbr),
    });
    prevPieceIds = generated.plan.pieceIds;

    let material;
    if (generated.colorCanvas) {
      const baseSet = pbr ? (isBrick ? pbr.tijolo : pbr.teto) : null;
      if (resolvedQuality === 'alta' && baseSet?.normal) {
        const matCfg = {
          map: makeUniqueTexture(generated.colorCanvas, true),
          normalMap: baseSet.normal,
          normalScale: new THREE.Vector2(isBrick ? 1.25 : 1.15, isBrick ? 1.25 : 1.15),
          ...(baseSet.rugosidade ? { roughnessMap: baseSet.rugosidade } : {}),
          roughness: 0.86,
          metalness: 0.06,
          envMapIntensity: 1.45,
          transparent: Boolean(pbr),
          alphaTest: pbr ? 0.04 : 0,
          depthWrite: !pbr,
          polygonOffset: true,
          polygonOffsetFactor: pbr ? -2 : -1,
          polygonOffsetUnits: pbr ? -2 : -1,
        };
        if (generated.emissiveCanvas) {
          matCfg.emissive = new THREE.Color(0xffffff);
          matCfg.emissiveMap = makeUniqueTexture(generated.emissiveCanvas, true);
          matCfg.emissiveIntensity = isBrick ? 0.44 : 0.40;
        }
        material = new THREE.MeshStandardMaterial(matCfg);
      } else {
        // Spray de pichacao e fosco com brilho fluorescente seletivo: MeshLambertMaterial entrega o mesmo visual
        // sem recalcular GGX/envMap por pixel sobre a parede PBR de tijolo/concreto.
        const paintCfg = {
          map: makeUniqueTexture(generated.colorCanvas, true),
          transparent: resolvedQuality === 'baixa' ? false : Boolean(pbr),
          alphaTest: pbr ? (resolvedQuality === 'baixa' ? 0.14 : 0.06) : 0,
          depthWrite: resolvedQuality === 'baixa' ? true : !pbr,
          polygonOffset: true,
          polygonOffsetFactor: pbr ? -2 : -1,
          polygonOffsetUnits: pbr ? -2 : -1,
        };
        if (generated.emissiveCanvas) {
          paintCfg.emissive = new THREE.Color(0xffffff);
          paintCfg.emissiveMap = makeUniqueTexture(generated.emissiveCanvas, true);
          paintCfg.emissiveIntensity = isBrick ? 0.44 : 0.40;
        }
        material = new THREE.MeshLambertMaterial(paintCfg);
      }
    } else {
      material = new THREE.MeshLambertMaterial({ color: ESTETICA_PALETTE.baseMid });
    }
    atlases.push({ index: i, material, plan: generated.plan, isOverlay: Boolean(pbr) });
  }

  if (hasDom) graffitiAtlasCache.set(cacheId, atlases);
  return atlases;
}

/**
 * Cria os materiais compartilhados PBR (chao, teto, base de tijolo, base de concreto, metal,
 * faixas de movimento, frases de degrau) e os atlas compartilhados de pichacao de parede.
 * 100% MeshStandardMaterial / MeshPhysicalMaterial (sem shader customizado, compativel com WebGPU).
 */
export function createSubsoloMaterials(mapId = 'sandbox', { quality = null } = {}) {
  const resolvedQuality = resolveQuality(quality);
  const baseSeed = hashKey(String(mapId));
  const hasDom = typeof document !== 'undefined';
  const pbr = hasDom ? getPbrTextureSet(resolvedQuality) : null;
  const isLow = resolvedQuality === 'baixa';

  // 1. Piso de concreto industrial PBR (MeshPhysicalMaterial com clearcoat na alta; MeshStandardMaterial na baixa/media)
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
  } else if (pbr && isLow) {
    floorConcrete = new THREE.MeshLambertMaterial({
      map: pbr.concreto.cor,
      vertexColors: true,
    });
  } else if (pbr) {
    floorConcrete = new THREE.MeshStandardMaterial({
      map: pbr.concreto.cor,
      ...(pbr.concreto.normal ? { normalMap: pbr.concreto.normal, normalScale: new THREE.Vector2(1.35, 1.35) } : {}),
      ...(pbr.concreto.rugosidade ? { roughnessMap: pbr.concreto.rugosidade } : {}),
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
    ? isLow
      ? new THREE.MeshLambertMaterial({
          map: pbr.teto.cor,
          emissive: new THREE.Color(0x0c0e18),
          emissiveIntensity: 0.08,
          vertexColors: true,
        })
      : new THREE.MeshStandardMaterial({
          map: pbr.teto.cor,
          ...(pbr.teto.normal ? { normalMap: pbr.teto.normal, normalScale: new THREE.Vector2(1.45, 1.45) } : {}),
          ...(pbr.teto.rugosidade ? { roughnessMap: pbr.teto.rugosidade } : {}),
          roughness: 1.0,
          metalness: 0.08,
          emissive: new THREE.Color(0x0c0e18),
          emissiveIntensity: 0.08,
          envMapIntensity: 1.65,
          vertexColors: true,
        })
    : new THREE.MeshStandardMaterial({ color: '#7a7c82', roughness: 0.88 });
  ceilingConcrete.userData.artRole = 'ceiling';

  // 3. Bases PBR compartilhadas de parede (tijolo e concreto moldado, uv1 metrica + vertexColors)
  const wallBrickBase = pbr
    ? isLow
      ? new THREE.MeshLambertMaterial({
          map: pbr.tijolo.cor,
          vertexColors: true,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      : new THREE.MeshStandardMaterial({
          map: pbr.tijolo.cor,
          ...(pbr.tijolo.normal ? { normalMap: pbr.tijolo.normal, normalScale: new THREE.Vector2(1.5, 1.5) } : {}),
          ...(pbr.tijolo.rugosidade ? { roughnessMap: pbr.tijolo.rugosidade } : {}),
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
    ? isLow
      ? new THREE.MeshLambertMaterial({
          map: pbr.teto.cor,
          vertexColors: true,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      : new THREE.MeshStandardMaterial({
          map: pbr.teto.cor,
          ...(pbr.teto.normal ? { normalMap: pbr.teto.normal, normalScale: new THREE.Vector2(1.4, 1.4) } : {}),
          ...(pbr.teto.rugosidade ? { roughnessMap: pbr.teto.rugosidade } : {}),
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
  const baseConcrete = new THREE.MeshLambertMaterial({ color: '#464354' });

  // 5. Metal industrial escuro PBR (vigas, canos, carcacas de luminarias, batentes, corrimoes e pads)
  let darkMetal;
  if (pbr && isLow) {
    darkMetal = new THREE.MeshLambertMaterial({ map: pbr.metal.cor });
  } else if (pbr) {
    darkMetal = new THREE.MeshStandardMaterial({
      map: pbr.metal.cor,
      ...(pbr.metal.normal ? { normalMap: pbr.metal.normal, normalScale: new THREE.Vector2(1.1, 1.1) } : {}),
      ...(pbr.metal.rugosidade ? { roughnessMap: pbr.metal.rugosidade } : {}),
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
    stairRiserMaterial = new THREE.MeshLambertMaterial({
      map: makeUniqueTexture(atlas.colorCanvas, true),
      emissive: new THREE.Color(0xffffff),
      emissiveMap: makeUniqueTexture(atlas.emissiveCanvas, true),
      emissiveIntensity: 0.68,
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

  // Atlas compartilhados de pichacao (4 em baixa, 6 em media/alta: substitui 136 pares de canvases por 4-6 pares)
  const graffitiAtlases = buildGraffitiAtlases(mapId, resolvedQuality, pbr, baseSeed);

  /** Compatibilidade: devolve um atlas deterministico para um painel sem repetir o vizinho. */
  const getUniqueWallMaterial = ({ key, prevAtlasIndex = -1 }) => {
    const count = graffitiAtlases.length;
    let idx = hashKey(`${mapId}:${key}`) % count;
    if (idx === prevAtlasIndex && count > 1) idx = (idx + 1) % count;
    return graffitiAtlases[idx];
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
    graffitiAtlases,
    getUniqueWallMaterial,
  };
}
