// Materiais de subsolo para os mapas (F5-04): tijolo, concreto e metal escuro com pichação
// emissiva controlada por cima, além do atlas único de frases nos degraus (F5-03).
// Em ambiente sem DOM (testes em Node), devolve materiais lisos da paleta sem falhar.
import * as THREE from 'three';
import {
  ESTETICA_PALETTE,
  STAIR_PHRASES,
  generateBrickGraffitiTextures,
  generateConcreteGraffitiTextures,
  generateFloorConcreteTextures,
  generateDarkMetalTextures,
  generateStairPhraseAtlas,
} from './graffiti.js';

function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

function makeCanvasTexture(canvas, isColor = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStandardFromSet(set, { fallbackColor, roughness = 0.85, metalness = 0.05, bumpScale = 0.05, emissiveIntensity = 0.42 }) {
  if (!set) {
    return new THREE.MeshStandardMaterial({ color: fallbackColor, roughness, metalness });
  }
  const params = {
    map: makeCanvasTexture(set.colorCanvas, true),
    roughness,
    metalness,
  };
  if (set.bumpCanvas) {
    params.bumpMap = makeCanvasTexture(set.bumpCanvas, false);
    params.bumpScale = bumpScale;
  }
  if (set.emissiveCanvas) {
    params.emissive = new THREE.Color(0xffffff);
    params.emissiveMap = makeCanvasTexture(set.emissiveCanvas, true);
    params.emissiveIntensity = emissiveIntensity;
  }
  return new THREE.MeshStandardMaterial(params);
}

/**
 * Cria o conjunto compartilhado de materiais de subsolo para um mapa (criado uma vez ao abrir o mapa).
 * Poucas texturas compartilhadas garantem 60 FPS em vídeo integrado e zero recompilação de shaders.
 * @param {string} mapId
 */
export function createSubsoloMaterials(mapId = 'sandbox') {
  const baseSeed = hashString(String(mapId));
  const hasDom = typeof document !== 'undefined';

  const brickWalls = [0, 1].map((i) =>
    makeStandardFromSet(
      hasDom ? generateBrickGraffitiTextures(baseSeed + 101 + i * 37, { size: 1024, rows: 28, cols: 12, mute: 0.22, emissiveScale: 0.44 }) : null,
      { fallbackColor: ESTETICA_PALETTE.baseMid, roughness: 0.86, bumpScale: 0.055, emissiveIntensity: 0.42 },
    ),
  );

  const concreteWalls = [0, 1].map((i) =>
    makeStandardFromSet(
      hasDom ? generateConcreteGraffitiTextures(baseSeed + 211 + i * 43, { size: 768, mute: 0.24, emissiveScale: 0.42 }) : null,
      { fallbackColor: ESTETICA_PALETTE.baseMid, roughness: 0.84, bumpScale: 0.04, emissiveIntensity: 0.38 },
    ),
  );

  const floorConcrete = makeStandardFromSet(
    hasDom ? generateFloorConcreteTextures(baseSeed + 307, { size: 512 }) : null,
    { fallbackColor: '#655f73', roughness: 0.88, bumpScale: 0.03, emissiveIntensity: 0 },
  );

  const darkMetal = makeStandardFromSet(
    hasDom ? generateDarkMetalTextures(baseSeed + 409, { size: 256 }) : null,
    { fallbackColor: '#332e42', roughness: 0.36, metalness: 0.78, bumpScale: 0.025, emissiveIntensity: 0 },
  );

  // Materiais compostos por face (BoxGeometry: +x, -x, +y, -y, +z, -z):
  // laterais pichadas, topo em concreto limpo para leitura clara de pousos e inimigos.
  const brickBoxMats = brickWalls.map((side) => [side, side, floorConcrete, floorConcrete, side, side]);
  const concreteBoxMats = concreteWalls.map((side) => [side, side, floorConcrete, floorConcrete, side, side]);

  // Atlas único de frases pintadas à mão nos degraus (F5-03)
  let stairRiserMaterial;
  let stairPhraseCount = STAIR_PHRASES.length;
  if (hasDom) {
    const atlas = generateStairPhraseAtlas(STAIR_PHRASES, baseSeed + 509);
    stairPhraseCount = atlas.count;
    const map = makeCanvasTexture(atlas.colorCanvas, true);
    map.wrapS = THREE.ClampToEdgeWrapping;
    map.wrapT = THREE.ClampToEdgeWrapping;
    const emissiveMap = makeCanvasTexture(atlas.emissiveCanvas, true);
    emissiveMap.wrapS = THREE.ClampToEdgeWrapping;
    emissiveMap.wrapT = THREE.ClampToEdgeWrapping;
    stairRiserMaterial = new THREE.MeshStandardMaterial({
      map,
      emissive: new THREE.Color(0xffffff),
      emissiveMap,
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

  // Marcações consistentes de superfícies de movimento (ESTETICA.md princípio 4)
  const wallrunTape = new THREE.MeshBasicMaterial({ color: ESTETICA_PALETTE.cyan });
  const padAccent = new THREE.MeshBasicMaterial({ color: ESTETICA_PALETTE.lime });
  const railTape = new THREE.MeshBasicMaterial({ color: ESTETICA_PALETTE.orange });

  // Contornos de aresta leves para manter leitura arquitetônica sem poluir
  const edgeSolid = new THREE.LineBasicMaterial({ color: ESTETICA_PALETTE.shadowFloor });
  const edgeWallrun = new THREE.LineBasicMaterial({ color: ESTETICA_PALETTE.cyan });
  const edgePad = new THREE.LineBasicMaterial({ color: ESTETICA_PALETTE.lime });
  const edgeRail = new THREE.LineBasicMaterial({ color: ESTETICA_PALETTE.orange });

  return {
    brickBoxMats,
    concreteBoxMats,
    floorConcrete,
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
  };
}
