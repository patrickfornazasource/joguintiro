// Pichacao ilustrada limpa (16 pecas WebP recortadas) e murais de destaque aprovados (Etapa D:
// 03a rosto e 03b encapuzado). Sem borrao, rabisco forcado ou sujeira por cima: contorno limpo,
// variacao de tamanho e rotacao leve, poucas pecas por parede e zero repeticao lado a lado.
// So visual: nao altera colisao nem shared/maps.
import * as THREE from 'three';
import { createSeededRng } from './graffiti.js';

/** Catalogo das 24 pecas ilustradas aprovadas em public/art/pecas/ (512x512 WebP transparente). */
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
  { id: '17-velocidade-wildstyle', url: '/art/pecas/17-velocidade-wildstyle.webp', kind: 'word', scaleBias: 1.20 },
  { id: '18-caos-throwup', url: '/art/pecas/18-caos-throwup.webp', kind: 'word', scaleBias: 1.12 },
  { id: '19-pulso-tag', url: '/art/pecas/19-pulso-tag.webp', kind: 'word', scaleBias: 1.10 },
  { id: '20-fuga-subway', url: '/art/pecas/20-fuga-subway.webp', kind: 'word', scaleBias: 1.10 },
  { id: '21-pantera-neon', url: '/art/pecas/21-pantera-neon.webp', kind: 'char', scaleBias: 1.08 },
  { id: '22-tenis-parkour', url: '/art/pecas/22-tenis-parkour.webp', kind: 'char', scaleBias: 1.06 },
  { id: '23-boombox-raios', url: '/art/pecas/23-boombox-raios.webp', kind: 'symbol', scaleBias: 1.06 },
  { id: '24-sorriso-toxico', url: '/art/pecas/24-sorriso-toxico.webp', kind: 'char', scaleBias: 1.00 },
]);

/** Os 2 murais grandes aprovados (Etapa D, 1024x1024 WebP). */
export const HERO_MURALS = Object.freeze({
  rosto: Object.freeze({ id: 'mural-rosto', url: '/art/murais/mural-rosto.webp' }),
  corredor: Object.freeze({ id: 'mural-corredor', url: '/art/murais/mural-corredor.webp' }),
});

/** Memoria de GPU estimada (RGBA + mipmaps) para as 16 pecas (512x512) + 2 murais (1024x1024). */
export const ILLUSTRATED_ART_BYTES = Math.round(
  (ILLUSTRATED_PIECES.length * 512 * 512 + 2 * 1024 * 1024) * 4 * 1.34,
);

/** Pontos curados dos murais aprovados em cada mapa (sempre abaixo das janelas e sem disputar com jogadores). */
export function getCuratedMurals(mapId) {
  if (mapId === 'treino') {
    return [
      // Corredor leste (Estacao 4 - corrida na parede): mural 03a na esquerda e 03b na direita
      { mural: HERO_MURALS.rosto, x: 55.04, y: 7.4, z: 26, rotY: Math.PI / 2, size: 9.4 },
      { mural: HERO_MURALS.corredor, x: 99.96, y: 7.4, z: 6, rotY: -Math.PI / 2, size: 9.4 },
      // Corredor oeste (Estacao 9 - escada com corrimao): mural 03a na esquerda e 03b na direita
      { mural: HERO_MURALS.rosto, x: -99.96, y: 7.4, z: -42, rotY: Math.PI / 2, size: 9.4 },
      { mural: HERO_MURALS.corredor, x: -55.04, y: 7.4, z: -38, rotY: -Math.PI / 2, size: 9.4 },
      // Corredores norte e sul
      { mural: HERO_MURALS.corredor, x: -24, y: 7.4, z: 99.96, rotY: Math.PI, size: 9.4 },
      { mural: HERO_MURALS.rosto, x: 18, y: 7.4, z: -99.96, rotY: 0, size: 9.4 },
    ];
  }
  // Sandbox: mural 03b (encapuzado PARKOUR/RUN) centralizado na parede norte e 03a (rosto) na parede leste (zero duplicata no mesmo quadro)
  return [
    { mural: HERO_MURALS.corredor, x: 0, y: 6.8, z: -28.96, rotY: 0, size: 9.0 },
    { mural: HERO_MURALS.rosto, x: 28.96, y: 7.4, z: -13, rotY: -Math.PI / 2, size: 9.2 },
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
    { x: 0, y: 12.6, z: -29 },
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
  // Em PlaneGeometry girado em Y por rotY: eixo local +X = (cos, 0, -sin), normal +Z = (sin, 0, cos)
  return {
    x: panel.x + u * cos + normalOffset * sin,
    y: panel.y + v,
    z: panel.z - u * sin + normalOffset * cos,
  };
}

function overlapsAnyMuralOrSign(pos, halfSize, murals, signs) {
  for (const m of murals) {
    const dx = Math.abs(pos.x - m.x);
    const dz = Math.abs(pos.z - m.z);
    const dy = Math.abs(pos.y - m.y);
    const horiz = Math.max(dx, dz);
    if (horiz < m.size * 0.5 + halfSize + 1.4 && dy < m.size * 0.5 + halfSize + 1.2 && Math.min(dx, dz) < 2.2) {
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
 * Planeja o posicionamento deterministico das 16 pecas ilustradas nas paredes do mapa.
 * Poucas pecas por parede, tamanho e rotacao leve variados, zero repeticao lado a lado e
 * zero sobreposicao com os murais aprovados. Funcao pura (testavel em Node).
 */
export function planIllustratedPlacements(panels, mapId = 'sandbox') {
  const murals = getCuratedMurals(mapId);
  const signs = getNeonSignSpots(mapId);
  const placements = [];
  const prevIdsByWall = new Map();
  const usageCount = new Map(ILLUSTRATED_PIECES.map((p) => [p.id, 0]));

  for (const panel of panels) {
    // Pula faces muito estreitas ou muito baixas para nunca cortar uma peca na borda
    if (panel.widthM < 2.2 || panel.heightM < 1.3) continue;

    const rng = createSeededRng(hashStr(`${mapId}|${panel.key}`));
    const isLargePerimeter = panel.materialKind === 'brick' && panel.heightM >= 10 && panel.widthM >= 12;
    const isMediumWall = panel.widthM >= 5.5 && panel.heightM >= 3.2;

    let slotCount = 0;
    if (isLargePerimeter) {
      // Paredes externas grandes: 3 a 4 destaques ilustrados por cima da pichacao densa de fundo
      slotCount = panel.widthM >= 16 ? 4 : 3;
    } else if (isMediumWall) {
      // Paredes de corrida ou blocos largos: 2 a 3 pecas limpas
      slotCount = panel.widthM >= 11 ? 3 : 2;
    } else {
      // Blocos menores de cobertura: ~75% ganham 1 peca limpa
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

    // Faixa vertical segura: acima do rodape/chao e bem abaixo das janelas altas (y <= 12 m)
    const panelBottom = panel.y - panel.heightM * 0.5;
    const panelTop = panel.y + panel.heightM * 0.5;
    const minY = Math.max(panelBottom + 0.55, isLargePerimeter ? 2.4 : 0.7);
    const maxY = Math.min(panelTop - 0.55, isLargePerimeter ? 11.2 : panelTop - 0.45);
    const usableH = maxY - minY;
    if (usableH < 0.85) continue;

    for (let s = 0; s < slotCount; s++) {
      // Escolhe entre as pecas menos usadas que nao apareceram na secao vizinha nem neste painel
      const candidates = ILLUSTRATED_PIECES.filter((p) => !excluded.has(p.id));
      if (!candidates.length) break;
      candidates.sort((a, b) => (usageCount.get(a.id) ?? 0) - (usageCount.get(b.id) ?? 0));
      const poolSize = Math.min(candidates.length, 6);
      const piece = candidates[Math.floor(rng() * poolSize)];

      // Tamanho proporcional a parede com variacao natural, sempre cabendo com folga na face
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
      if (overlapsAnyMuralOrSign(worldPos, size * 0.5, murals, signs)) continue;

      const rotZ = (rng() - 0.5) * 0.16; // rotacao leve (~ -4.6 a +4.6 graus)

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

// Cache compartilhado de materiais (24 pecas + 2 murais): zero vazamento e contagem fixa de texturas na GPU
const pieceMatCache = new Map();
const muralMatCache = new Map();
let sharedTextureLoader = null;
let sharedMuralAlphaMap = null;

/** Mascara alfa suave nas bordas dos murais para fundir a arte direto na parede sem cara de adesivo quadrado. */
function getMuralEdgeAlphaMap() {
  if (sharedMuralAlphaMap || typeof document === 'undefined') return sharedMuralAlphaMap;
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);

  // Degrade macio so nos 9% finais de cada lado
  const border = Math.round(size * 0.09);
  const fadeSide = (x0, y0, x1, y1, rx, ry, rw, rh) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(rx, ry, rw, rh);
  };
  fadeSide(0, 0, 0, border, 0, 0, size, border);
  fadeSide(0, size, 0, size - border, 0, size - border, size, border);
  fadeSide(0, 0, border, 0, 0, 0, border, size);
  fadeSide(size, 0, size - border, 0, size - border, 0, border, size);

  sharedMuralAlphaMap = new THREE.CanvasTexture(c);
  sharedMuralAlphaMap.wrapS = THREE.ClampToEdgeWrapping;
  sharedMuralAlphaMap.wrapT = THREE.ClampToEdgeWrapping;
  return sharedMuralAlphaMap;
}

/** Carrega textura WebP em resolucao nativa (evita texStorage2D imutavel de placeholder menor). */
function loadStableTexture(url) {
  if (!sharedTextureLoader) sharedTextureLoader = new THREE.TextureLoader();
  const tex = sharedTextureLoader.load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.generateMipmaps = true;
  return tex;
}

function getPieceMaterial(pieceId, url) {
  if (pieceMatCache.has(pieceId)) return pieceMatCache.get(pieceId);
  if (typeof document === 'undefined') {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true });
    pieceMatCache.set(pieceId, m);
    return m;
  }
  const tex = loadStableTexture(url);
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: tex,
    emissiveIntensity: 0.44, // abaixo de BLOOM_LIMIAR (0.80): vivo no escuro, mas jogadores seguem em #1
    transparent: true,
    alphaTest: 0.08,
    depthWrite: false,
    roughness: 0.72,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  pieceMatCache.set(pieceId, mat);
  return mat;
}

function getMuralMaterial(mural) {
  if (muralMatCache.has(mural.id)) return muralMatCache.get(mural.id);
  if (typeof document === 'undefined') {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff });
    muralMatCache.set(mural.id, m);
    return m;
  }
  const tex = loadStableTexture(mural.url);
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: tex,
    emissiveIntensity: 0.34, // destaque limpo e elegante sem roubar foco dos jogadores
    alphaMap: getMuralEdgeAlphaMap(),
    transparent: true,
    depthWrite: false,
    roughness: 0.76,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  muralMatCache.set(mural.id, mat);
  return mat;
}

/**
 * Monta a camada 3D das 16 pecas ilustradas limpas + os 2 murais aprovados (Etapa D).
 * Usa uma unica PlaneGeometry(1, 1) compartilhada e 18 materiais em cache (60 FPS).
 */
export function createIllustratedGraffitiLayer(mapId, panels) {
  const group = new THREE.Group();
  group.name = `arteIlustrada:${mapId}`;

  const unitPlane = new THREE.PlaneGeometry(1, 1);
  const warmedMats = new Set();

  // 1. As 16 pecas ilustradas limpas nas paredes do mapa
  const placements = planIllustratedPlacements(panels, mapId);
  for (const pl of placements) {
    const mat = getPieceMaterial(pl.pieceId, pl.url);
    const mesh = new THREE.Mesh(unitPlane, mat);
    mesh.position.set(pl.x, pl.y, pl.z);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.y = pl.rotY;
    mesh.rotation.z = pl.rotZ;
    mesh.scale.set(pl.size, pl.size, 1);
    // Garante upload do slot de textura na GPU ja no 1o quadro (mesmo para paredes atras da camera)
    if (!warmedMats.has(mat)) {
      mesh.frustumCulled = false;
      warmedMats.add(mat);
    }
    group.add(mesh);
  }

  // 2. Os 2 murais grandes aprovados (Etapa D: 03a rosto e 03b encapuzado)
  const murals = getCuratedMurals(mapId);
  for (const m of murals) {
    const mat = getMuralMaterial(m.mural);
    const mesh = new THREE.Mesh(unitPlane, mat);
    mesh.position.set(m.x, m.y, m.z);
    mesh.rotation.y = m.rotY;
    mesh.scale.set(m.size, m.size, 1);
    if (!warmedMats.has(mat)) {
      mesh.frustumCulled = false;
      warmedMats.add(mat);
    }
    group.add(mesh);
  }

  group.userData.illustratedCount = placements.length;
  group.userData.muralCount = murals.length;
  return group;
}
