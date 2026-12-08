// Pichacao ilustrada limpa (24 pecas WebP recortadas) aplicada como destaques por cima da
// pichacao densa e nitida das paredes, alem de grandes letreiros de grafite em pontos focais.
// Sem borrao nem murais fotograficos descolados: contorno limpo, variacao de tamanho e rotacao
// leve, e zero repeticao da mesma peca lado a lado. So visual: nao altera colisao nem shared/maps.
import * as THREE from 'three';
import { createSeededRng } from './graffiti.js';
import { carregarArteKtx2 } from './ktx2.js';

/** Catalogo das 24 pecas ilustradas aprovadas em public/art/pecas/ (fontes WebP 512 e 1024 transparentes). */
export const ILLUSTRATED_PIECES = Object.freeze([
  { id: '01-luz-negra-wildstyle', url: '/art/pecas/01-luz-negra-wildstyle.webp', kind: 'word', scaleBias: 1.18 },
  { id: '02-subsolo-throwup', url: '/art/pecas/02-subsolo-throwup.webp', kind: 'word', scaleBias: 1.12 },
  { id: '03-corre-wildstyle', url: '/art/pecas/03-corre-wildstyle.webp', kind: 'word', scaleBias: 1.14 },
  { id: '04-rush-subway', url: '/art/pecas/04-rush-subway.webp', kind: 'word', scaleBias: 1.12 },
  { id: '05-tag-v1b3', url: '/art/pecas/05-tag-v1b3.webp', kind: 'word', scaleBias: 0.98 },
  { id: '06-frase-nao-para', url: '/art/pecas/06-frase-nao-para.webp', kind: 'word', scaleBias: 1.08 },
  { id: '07-frase-sem-freio', url: '/art/pecas/07-frase-sem-freio.webp', kind: 'word', scaleBias: 1.10 },
  { id: '08-tag-zero-99', url: '/art/pecas/08-tag-zero-99.webp', kind: 'word', scaleBias: 0.98 },
  { id: '09-caveira-coroa', url: '/art/pecas/09-caveira-coroa.webp', kind: 'char', scaleBias: 1.06 },
  { id: '10-olho-escorrendo', url: '/art/pecas/10-olho-escorrendo.webp', kind: 'symbol', scaleBias: 1.02 },
  { id: '11-fantasma-neon', url: '/art/pecas/11-fantasma-neon.webp', kind: 'char', scaleBias: 1.00 },
  { id: '12-lata-spray', url: '/art/pecas/12-lata-spray.webp', kind: 'char', scaleBias: 1.06 },
  { id: '13-coroa-neon', url: '/art/pecas/13-coroa-neon.webp', kind: 'symbol', scaleBias: 0.96 },
  { id: '14-boca-presas', url: '/art/pecas/14-boca-presas.webp', kind: 'symbol', scaleBias: 0.98 },
  { id: '15-setas-raios', url: '/art/pecas/15-setas-raios.webp', kind: 'symbol', scaleBias: 1.02 },
  { id: '16-mascara-estrela', url: '/art/pecas/16-mascara-estrela.webp', kind: 'symbol', scaleBias: 1.04 },
  { id: '17-velocidade-wildstyle', url: '/art/pecas/17-velocidade-wildstyle.webp', kind: 'word', scaleBias: 1.22 },
  { id: '18-caos-throwup', url: '/art/pecas/18-caos-throwup.webp', kind: 'word', scaleBias: 1.14 },
  { id: '19-pulso-tag', url: '/art/pecas/19-pulso-tag.webp', kind: 'word', scaleBias: 1.10 },
  { id: '20-fuga-subway', url: '/art/pecas/20-fuga-subway.webp', kind: 'word', scaleBias: 1.10 },
  { id: '21-pantera-neon', url: '/art/pecas/21-pantera-neon.webp', kind: 'char', scaleBias: 1.08 },
  { id: '22-tenis-parkour', url: '/art/pecas/22-tenis-parkour.webp', kind: 'char', scaleBias: 1.06 },
  { id: '23-boombox-raios', url: '/art/pecas/23-boombox-raios.webp', kind: 'symbol', scaleBias: 1.06 },
  { id: '24-sorriso-toxico', url: '/art/pecas/24-sorriso-toxico.webp', kind: 'char', scaleBias: 1.00 },
]);

const PIECE_BY_ID = new Map(ILLUSTRATED_PIECES.map((p) => [p.id, p]));

/** Memoria de GPU estimada (RGBA + mipmaps) para as 24 pecas ilustradas (512x512). */
export const ILLUSTRATED_ART_BYTES = Math.round(
  ILLUSTRATED_PIECES.length * 512 * 512 * 4 * 1.34,
);

/** Grandes grafites de letras em pontos focais no lugar dos antigos murais (100% integrados ao estilo de rua). */
export function getFocalLettering(mapId) {
  if (mapId === 'treino') {
    return [
      { piece: PIECE_BY_ID.get('01-luz-negra-wildstyle'), x: 55.04, y: 7.4, z: 26, rotY: Math.PI / 2, size: 8.6, rotZ: -0.03 },
      { piece: PIECE_BY_ID.get('17-velocidade-wildstyle'), x: 99.96, y: 7.6, z: 6, rotY: -Math.PI / 2, size: 8.8, rotZ: 0.03 },
      { piece: PIECE_BY_ID.get('18-caos-throwup'), x: -99.96, y: 7.4, z: -42, rotY: Math.PI / 2, size: 8.2, rotZ: -0.03 },
      { piece: PIECE_BY_ID.get('03-corre-wildstyle'), x: -55.04, y: 7.5, z: -38, rotY: -Math.PI / 2, size: 8.4, rotZ: 0.03 },
      { piece: PIECE_BY_ID.get('07-frase-sem-freio'), x: -24, y: 7.4, z: 99.96, rotY: Math.PI, size: 8.2, rotZ: -0.02 },
      { piece: PIECE_BY_ID.get('02-subsolo-throwup'), x: 18, y: 7.4, z: -99.96, rotY: 0, size: 8.4, rotZ: 0.02 },
    ];
  }
  // Sandbox: grande wildstyle "LUZ NEGRA" na parede norte e "VELOCIDADE" na parede leste
  return [
    { piece: PIECE_BY_ID.get('01-luz-negra-wildstyle'), x: 0, y: 7.2, z: -28.96, rotY: 0, size: 8.8, rotZ: -0.02 },
    { piece: PIECE_BY_ID.get('17-velocidade-wildstyle'), x: 28.96, y: 7.4, z: -13, rotY: -Math.PI / 2, size: 8.6, rotZ: 0.03 },
  ];
}

/** Posicoes dos letreiros de neon de subsoloProps.js para evitar sobreposicao com pecas. */
function getNeonSignSpots(mapId) {
  if (mapId === 'treino') {
    return [
      { x: 0, y: 8.2, z: 99 },
      { x: 99, y: 8.2, z: 25 },
      { x: -99, y: 8.2, z: -25 },
      { x: 0, y: 8.2, z: -99 },
    ];
  }
  return [
    { x: 0, y: 12.7, z: -29 },
    { x: 29, y: 9.8, z: -4 },
    { x: -29, y: 9.8, z: 6 },
  ];
}

function hashStr(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/** Converte deslocamento local (u horizontal, v vertical) num painel para coordenadas 3D com leve afastamento da parede. */
function panelToWorld(panel, u, v, normalOffset = 0.032) {
  const cos = Math.cos(panel.rotY);
  const sin = Math.sin(panel.rotY);
  return {
    x: panel.x + u * cos + normalOffset * sin,
    y: panel.y + v,
    z: panel.z - u * sin + normalOffset * cos,
  };
}

function overlapsAnyFocalOrSign(pos, halfSize, focals, signs) {
  for (const m of focals) {
    const dx = Math.abs(pos.x - m.x);
    const dz = Math.abs(pos.z - m.z);
    const dy = Math.abs(pos.y - m.y);
    const horiz = Math.max(dx, dz);
    if (horiz < m.size * 0.45 + halfSize + 1.0 && dy < m.size * 0.36 + halfSize + 0.9 && Math.min(dx, dz) < 2.2) {
      return true;
    }
  }
  for (const s of signs) {
    const dx = Math.abs(pos.x - s.x);
    const dz = Math.abs(pos.z - s.z);
    const dy = Math.abs(pos.y - s.y);
    if (Math.max(dx, dz) < 2.8 + halfSize && dy < 1.3 + halfSize && Math.min(dx, dz) < 2.2) {
      return true;
    }
  }
  return false;
}

/**
 * Planeja o posicionamento deterministico das 24 pecas ilustradas nas paredes do mapa.
 * Tamanho e rotacao leve variados, zero repeticao lado a lado e zero sobreposicao com letreiros focais.
 * Funcao pura (testavel em Node).
 */
export function planIllustratedPlacements(panels, mapId = 'sandbox') {
  const focals = getFocalLettering(mapId);
  const signs = getNeonSignSpots(mapId);
  const placements = [];
  const prevIdsByWall = new Map();
  const usageCount = new Map(ILLUSTRATED_PIECES.map((p) => [p.id, 0]));

  for (const panel of panels) {
    if (panel.widthM < 2.2 || panel.heightM < 1.3) continue;

    const rng = createSeededRng(hashStr(`${mapId}|${panel.key}`));
    const isLargePerimeter = panel.materialKind === 'brick' && panel.heightM >= 10 && panel.widthM >= 12;
    const isMediumWall = panel.widthM >= 5.5 && panel.heightM >= 3.2;

    let slotCount = 0;
    if (isLargePerimeter) {
      slotCount = panel.widthM >= 16 ? 4 : 3;
    } else if (isMediumWall) {
      slotCount = panel.widthM >= 11 ? 3 : 2;
    } else {
      slotCount = rng() < 0.75 ? 1 : 0;
    }

    if (slotCount === 0) {
      prevIdsByWall.set(panel.wallGroupKey, []);
      continue;
    }

    const excluded = new Set(prevIdsByWall.get(panel.wallGroupKey) ?? []);
    const chosenOnPanel = [];
    const usableW = panel.widthM - 1.2;
    const slotW = usableW / slotCount;

    const panelBottom = panel.y - panel.heightM * 0.5;
    const panelTop = panel.y + panel.heightM * 0.5;
    const minY = Math.max(panelBottom + 0.55, isLargePerimeter ? 2.4 : 0.7);
    const maxY = Math.min(panelTop - 0.55, isLargePerimeter ? 11.2 : panelTop - 0.45);
    const usableH = maxY - minY;
    if (usableH < 0.85) continue;

    for (let s = 0; s < slotCount; s++) {
      const candidates = ILLUSTRATED_PIECES.filter((p) => !excluded.has(p.id));
      if (!candidates.length) break;
      candidates.sort((a, b) => (usageCount.get(a.id) ?? 0) - (usageCount.get(b.id) ?? 0));
      const poolSize = Math.min(candidates.length, 6);
      const piece = candidates[Math.floor(rng() * poolSize)];

      const targetSize = isLargePerimeter
        ? (3.6 + rng() * 1.9) * piece.scaleBias
        : isMediumWall
          ? (2.1 + rng() * 1.2) * piece.scaleBias
          : (1.2 + rng() * 0.65) * piece.scaleBias;
      const maxFit = Math.min(slotW * 0.84, usableH * 0.84, isLargePerimeter ? 5.6 : 3.5);
      const size = Math.max(0.95, Math.min(targetSize, maxFit));

      const slotCenterU = -usableW * 0.5 + (s + 0.5) * slotW;
      const maxJitterU = Math.max(0, (slotW - size) * 0.32);
      const u = slotCenterU + (rng() - 0.5) * 2 * maxJitterU;

      const safeMinY = minY + size * 0.5;
      const safeMaxY = maxY - size * 0.5;
      const worldY = safeMaxY > safeMinY
        ? safeMinY + (0.25 + rng() * 0.55) * (safeMaxY - safeMinY)
        : (minY + maxY) * 0.5;
      const v = worldY - panel.y;

      const worldPos = panelToWorld(panel, u, v, 0.032 + (s % 2) * 0.004);
      if (overlapsAnyFocalOrSign(worldPos, size * 0.5, focals, signs)) continue;

      const rotZ = (rng() - 0.5) * 0.16;

      excluded.add(piece.id);
      chosenOnPanel.push(piece.id);
      usageCount.set(piece.id, (usageCount.get(piece.id) ?? 0) + 1);

      placements.push({
        pieceId: piece.id,
        url: piece.url,
        wallGroupKey: panel.wallGroupKey,
        panelKey: panel.key,
        x: worldPos.x,
        y: worldPos.y,
        z: worldPos.z,
        rotY: panel.rotY,
        rotZ,
        size,
      });
    }

    prevIdsByWall.set(panel.wallGroupKey, chosenOnPanel);
  }

  return placements;
}

// Cache compartilhado dos 24 materiais de pecas: zero vazamento e contagem fixa na GPU
const pieceMatCache = new Map();
const pieceTexCache = new Map();
let sharedTextureLoader = null;

function trackPendingArt(delta) {
  if (typeof window !== 'undefined') {
    window.__artPending = Math.max(0, (window.__artPending ?? 0) + delta);
  }
}

function loadStableTexture(url) {
  if (pieceTexCache.has(url)) return pieceTexCache.get(url);
  if (!sharedTextureLoader) sharedTextureLoader = new THREE.TextureLoader();
  trackPendingArt(1);
  const done = () => trackPendingArt(-1);
  // Cópia comprimida na placa (KTX2) quando disponível; senão o webp de sempre.
  const tex = carregarArteKtx2(url, done) ?? sharedTextureLoader.load(url, done, undefined, done);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.generateMipmaps = !tex.isCompressedTexture; // a cópia KTX2 já traz os mipmaps
  pieceTexCache.set(url, tex);
  return tex;
}

function getPieceMaterial(pieceId, url, quality = 'media') {
  const isLow = quality === 'baixa';
  const cacheKey = `${pieceId}|${isLow ? 'baixa' : 'padrao'}`;
  if (pieceMatCache.has(cacheKey)) return pieceMatCache.get(cacheKey);
  if (typeof document === 'undefined') {
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: !isLow, alphaTest: isLow ? 0.14 : 0.08 });
    pieceMatCache.set(cacheKey, m);
    return m;
  }
  const tex = loadStableTexture(url);
  // Pecas de tinta spray sao foscas com brilho emissivo seletivo: MeshLambertMaterial evita GGX redundante sobre o tijolo PBR.
  const mat = new THREE.MeshLambertMaterial({
    map: tex,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: tex,
    emissiveIntensity: isLow ? 0.44 : 0.48, // destaque fluorescente no escuro, abaixo de BLOOM_LIMIAR (0.80) e dos jogadores
    transparent: !isLow,
    alphaTest: isLow ? 0.14 : 0.08,
    depthWrite: isLow,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  pieceMatCache.set(cacheKey, mat);
  return mat;
}

const INST_DUMMY = new THREE.Object3D();

/**
 * Monta a camada 3D das 24 pecas ilustradas limpas + grandes letreiros de grafite em pontos focais.
 * Agrupa todas as instancias de cada peca em um unico InstancedMesh (maximo 24 objetos no mapa,
 * reduzindo ~355 malhas individuais para <= 24 chamadas de desenho na GPU).
 */
export function createIllustratedGraffitiLayer(mapId, panels, quality = 'media') {
  const group = new THREE.Group();
  group.name = `arteIlustrada:${mapId}`;

  const unitPlane = new THREE.PlaneGeometry(1, 1);
  const byPiece = new Map();
  const pushInstance = (pieceId, url, x, y, z, rotY, rotZ, size) => {
    let bucket = byPiece.get(pieceId);
    if (!bucket) {
      bucket = { url, list: [] };
      byPiece.set(pieceId, bucket);
    }
    bucket.list.push({ x, y, z, rotY, rotZ, size });
  };

  // 1. As 24 pecas ilustradas limpas nas paredes do mapa
  const placements = planIllustratedPlacements(panels, mapId);
  for (const pl of placements) {
    pushInstance(pl.pieceId, pl.url, pl.x, pl.y, pl.z, pl.rotY, pl.rotZ, pl.size);
  }

  // 2. Grandes grafites de letras em pontos focais (substituindo os murais fotograficos)
  const focals = getFocalLettering(mapId);
  for (const f of focals) {
    if (!f.piece) continue;
    pushInstance(f.piece.id, f.piece.url, f.x, f.y, f.z, f.rotY, f.rotZ ?? 0, f.size);
  }

  for (const [pieceId, bucket] of byPiece) {
    const mat = getPieceMaterial(pieceId, bucket.url, quality);
    const mesh = new THREE.InstancedMesh(unitPlane, mat, bucket.list.length);
    for (let i = 0; i < bucket.list.length; i++) {
      const it = bucket.list[i];
      INST_DUMMY.position.set(it.x, it.y, it.z);
      INST_DUMMY.rotation.order = 'YXZ';
      INST_DUMMY.rotation.set(0, it.rotY, it.rotZ);
      INST_DUMMY.scale.set(it.size, it.size, 1);
      INST_DUMMY.updateMatrix();
      mesh.setMatrixAt(i, INST_DUMMY.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    group.add(mesh);
  }

  group.userData.illustratedCount = placements.length;
  group.userData.focalCount = focals.length;
  return group;
}
