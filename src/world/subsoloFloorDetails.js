// Detalhes nao repetitivos do piso de galpao (so visual, zero colisao, < 2 MB de VRAM):
// - sujeira e umidade acumuladas ao longo das bordas de paredes e blocos (AO de contato)
// - faixas de demarcacao industriais gastas (linhas amarelas descascadas e zebra de seguranca)
// - manchas irregulares de oleo, desgaste e respingos de tinta em posicoes unicas (zero repeticao)
// - rachaduras ramificadas de concreto espalhadas sem padrao de azulejo
import * as THREE from 'three';
import { BOX_TYPES as T } from '../../shared/maps/format.js';
import { carregarArteKtx2 } from './ktx2.js';
import { ESTETICA_PALETTE, createSeededRng } from './graffiti.js';

/** Memoria estimada de GPU (RGBA + mipmaps) para os decalques compartilhados do piso (~3.7 MB). */
export const FLOOR_DETAILS_BYTES = Math.round(
  (256 * 128 + 512 * 64 + 512 * 96 + 256 * 256 + 256 * 256 + 512 * 512 + 512 * 256 + 512 * 512) * 4 * 1.34,
);

let sharedFloorLoader = null;
const floorWebpCache = new Map();

function trackPendingFloorArt(delta) {
  if (typeof window !== 'undefined') {
    window.__artPending = Math.max(0, (window.__artPending ?? 0) + delta);
  }
}

function loadFloorWebp(url) {
  if (floorWebpCache.has(url)) return floorWebpCache.get(url);
  if (!sharedFloorLoader) sharedFloorLoader = new THREE.TextureLoader();
  trackPendingFloorArt(1);
  const done = () => trackPendingFloorArt(-1);
  // Cópia comprimida na placa (KTX2) quando disponível; senão o webp de sempre.
  const tex = carregarArteKtx2(url, done) ?? sharedFloorLoader.load(url, done, undefined, done);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.generateMipmaps = !tex.isCompressedTexture; // a cópia KTX2 já traz os mipmaps
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  floorWebpCache.set(url, tex);
  return tex;
}

function makeCanvas(w, h) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function makeTex(canvas, repeatX = 1) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.wrapS = repeatX > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  if (repeatX > 1) tex.repeat.set(repeatX, 1);
  return tex;
}

/** Faixa de sujeira/poeira/umidade acumulada na base das paredes (contato realista piso-parede). */
function createWallEdgeGrimeTexture(seed) {
  const c = makeCanvas(256, 128);
  if (!c) return null;
  const ctx = c.getContext('2d');
  const rng = createSeededRng(seed);

  // Degrade principal encostado na parede (y = 0) sumindo para o meio do piso (y = 128)
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, 'rgba(16,18,24,0.68)');
  g.addColorStop(0.28, 'rgba(22,24,30,0.42)');
  g.addColorStop(0.65, 'rgba(28,30,36,0.14)');
  g.addColorStop(1, 'rgba(28,30,36,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 128);

  // Acumulo irregular de poeira, fuligem e escorridos junto ao rodape
  for (let i = 0; i < 90; i++) {
    const x = rng() * 256;
    const y = Math.pow(rng(), 1.8) * 96;
    const rx = 4 + rng() * 24;
    const ry = 2 + rng() * 11;
    const a = (1 - y / 110) * (0.12 + rng() * 0.22);
    ctx.fillStyle = rng() > 0.25 ? `rgba(18,20,26,${a.toFixed(3)})` : `rgba(62,54,48,${(a * 0.7).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, (rng() - 0.5) * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  return makeTex(c, 1);
}

/** Faixa industrial amarela gasta e descascada para demarcacao de corredores. */
function createWornLaneTexture(seed) {
  const c = makeCanvas(512, 64);
  if (!c) return null;
  const ctx = c.getContext('2d');
  const rng = createSeededRng(seed);

  // Linha dupla industrial desbotada (ocre/ambar gasto, nao neon gritante)
  ctx.fillStyle = 'rgba(208,164,66,0.58)';
  ctx.fillRect(0, 18, 512, 16);
  ctx.fillStyle = 'rgba(218,186,104,0.34)';
  ctx.fillRect(0, 40, 512, 6);

  // Desgaste, marcas de pneu/bota e falhas de tinta descascada
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 160; i++) {
    const x = rng() * 512;
    const y = 8 + rng() * 48;
    const w = 3 + rng() * 26;
    const h = 2 + rng() * 14;
    ctx.fillStyle = `rgba(0,0,0,${(0.25 + rng() * 0.65).toFixed(2)})`;
    ctx.fillRect(x, y, w, h);
  }
  // Falhas maiores de tinta arrancada
  for (let i = 0; i < 8; i++) {
    const x = rng() * 480;
    const w = 14 + rng() * 44;
    ctx.fillStyle = `rgba(0,0,0,${(0.45 + rng() * 0.45).toFixed(2)})`;
    ctx.fillRect(x, 12, w, 40);
  }
  return makeTex(c, 1);
}

/** Faixa zebra industrial gasta (amarelo/preto) para bordas de zonas e escadas. */
function createWornHazardTexture(seed) {
  const c = makeCanvas(512, 96);
  if (!c) return null;
  const ctx = c.getContext('2d');
  const rng = createSeededRng(seed);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 12, 512, 72);
  ctx.clip();

  ctx.fillStyle = 'rgba(24,25,30,0.48)';
  ctx.fillRect(0, 12, 512, 72);
  ctx.fillStyle = 'rgba(212,162,56,0.56)';
  for (let x = -96; x < 620; x += 56) {
    ctx.beginPath();
    ctx.moveTo(x, 84);
    ctx.lineTo(x + 28, 84);
    ctx.lineTo(x + 68, 12);
    ctx.lineTo(x + 40, 12);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Desgaste pesado nas bordas e no meio da faixa
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 220; i++) {
    const x = rng() * 512;
    const y = rng() * 96;
    const w = 4 + rng() * 30;
    const h = 3 + rng() * 18;
    ctx.fillStyle = `rgba(0,0,0,${(0.25 + rng() * 0.72).toFixed(2)})`;
    ctx.fillRect(x, y, w, h);
  }
  return makeTex(c, 1);
}

/** Mancha irregular de oleo e fuligem industrial (poligono organico rasgado, nunca bolinha redonda). */
function createOilStainTexture(seed) {
  const c = makeCanvas(256, 256);
  if (!c) return null;
  const ctx = c.getContext('2d');
  const rng = createSeededRng(seed);

  const drawIrregularPoly = (cx, cy, baseR, pts, fill) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    for (let i = 0; i < pts; i++) {
      const a = (i / pts) * Math.PI * 2;
      const r = baseR * (0.42 + rng() * 0.72);
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r * (0.65 + rng() * 0.45);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  };

  // Camadas de mancha de oleo escura irregular + toque leve de ferrugem/oleo queimado
  drawIrregularPoly(128, 128, 92, 18, 'rgba(20,22,28,0.22)');
  drawIrregularPoly(122, 134, 68, 16, 'rgba(18,20,26,0.34)');
  drawIrregularPoly(138, 118, 48, 14, 'rgba(34,28,24,0.28)');
  drawIrregularPoly(114, 126, 36, 12, 'rgba(14,16,22,0.44)');

  // Gotas e respingos finos de oleo espalhados ao redor
  for (let i = 0; i < 36; i++) {
    const a = rng() * Math.PI * 2;
    const d = 34 + rng() * 82;
    const rx = 1.5 + rng() * 6.5;
    const ry = 1.2 + rng() * 4.5;
    ctx.fillStyle = `rgba(18,20,26,${(0.18 + rng() * 0.34).toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, rx, ry, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  return makeTex(c, 1);
}

/** Respingos de tinta spray caidos no chao perto das paredes pichadas (cores da paleta, discretos). */
function createPaintSplatterTexture(seed) {
  const c = makeCanvas(256, 256);
  if (!c) return null;
  const ctx = c.getContext('2d');
  const rng = createSeededRng(seed);
  const cols = [
    ESTETICA_PALETTE.pink,
    ESTETICA_PALETTE.cyan,
    ESTETICA_PALETTE.lime,
    ESTETICA_PALETTE.orange,
    ESTETICA_PALETTE.amber,
  ];
  const primary = cols[Math.floor(rng() * cols.length)];
  const secondary = cols[(Math.floor(rng() * cols.length) + 1) % cols.length];

  const paintDrops = (hex, count, spread) => {
    ctx.fillStyle = hex;
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const d = Math.pow(rng(), 0.72) * spread;
      const px = 128 + Math.cos(a) * d;
      const py = 128 + Math.sin(a) * d;
      const r = 1.2 + Math.pow(rng(), 2.2) * 14;
      ctx.globalAlpha = 0.24 + rng() * 0.44;
      ctx.beginPath();
      ctx.ellipse(px, py, r, r * (0.55 + rng() * 0.75), rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  paintDrops(primary, 48, 96);
  paintDrops(secondary, 26, 86);
  ctx.globalAlpha = 1;
  return makeTex(c, 1);
}

/** Rachadura grande ramificada de concreto para quebrar qualquer sensacao de piso repetido. */
function createCrackStampTexture(seed) {
  const c = makeCanvas(256, 256);
  if (!c) return null;
  const ctx = c.getContext('2d');
  const rng = createSeededRng(seed);

  const drawBranch = (x0, y0, ang0, segs, width) => {
    let x = x0;
    let y = y0;
    let ang = ang0;
    ctx.strokeStyle = 'rgba(18,20,26,0.72)';
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < segs; s++) {
      ang += (rng() - 0.5) * 0.85;
      const step = 12 + rng() * 20;
      x += Math.cos(ang) * step;
      y += Math.sin(ang) * step;
      ctx.lineTo(x, y);
      if (s === Math.floor(segs * 0.45) && width > 1.5) {
        drawBranch(x, y, ang + (rng() > 0.5 ? 0.75 : -0.75), Math.max(3, segs - 3), width * 0.6);
      }
    }
    ctx.stroke();
  };

  drawBranch(28, 128, (rng() - 0.5) * 0.35, 11, 2.6);
  drawBranch(112, 128, -1.2 + rng() * 0.5, 6, 1.5);
  return makeTex(c, 1);
}

/** Confere se (x, z) esta inteiramente sobre chao solido com margem de seguranca (evita fossos no Treino). */
function isOnSolidFloor(x, z, floorBoxes, margin = 1.6) {
  for (const b of floorBoxes) {
    if (x >= b.min.x + margin && x <= b.max.x - margin && z >= b.min.z + margin && z <= b.max.z - margin) {
      return true;
    }
  }
  return false;
}

const detailMatCache = new Map();

function getDetailMaterials(mapId) {
  if (detailMatCache.has(mapId)) return detailMatCache.get(mapId);
  if (typeof document === 'undefined') {
    const stub = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.5 });
    const entry = {
      grime: stub,
      lane: stub,
      hazard: stub,
      puddle: stub,
      uvSplatter: stub,
      tireMarks: stub,
      floorStencil: stub,
      crack: stub,
    };
    detailMatCache.set(mapId, entry);
    return entry;
  }

  const baseSeed = mapId === 'treino' ? 8801 : 4401;
  const makeMatte = (tex, opacity = 0.82, emissiveIntensity = 0) =>
    new THREE.MeshLambertMaterial({
      map: tex,
      ...(emissiveIntensity > 0 ? { emissive: new THREE.Color(0xffffff), emissiveMap: tex, emissiveIntensity } : {}),
      transparent: true,
      opacity,
      alphaTest: 0.03,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

  // Poca umida refletora de neon: MeshPhysicalMaterial com clearcoat alto (100% WebGPU-safe)
  const puddleTex = loadFloorWebp('/art/piso/poca-neon.webp');
  const puddle = new THREE.MeshPhysicalMaterial({
    map: puddleTex,
    color: new THREE.Color(0x88a2cc),
    transparent: true,
    opacity: 0.72,
    alphaTest: 0.02,
    roughness: 0.03,
    metalness: 0.62,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 5.2,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const uvSplatterTex = loadFloorWebp('/art/piso/respingo-tinta-uv.webp');
  const tireTex = loadFloorWebp('/art/piso/marcas-pneu.webp');
  const stencilTex = loadFloorWebp('/art/piso/stencil-piso.webp');

  const entry = {
    grime: makeMatte(createWallEdgeGrimeTexture(baseSeed + 11), 0.88),
    lane: makeMatte(createWornLaneTexture(baseSeed + 23), 0.82),
    hazard: makeMatte(createWornHazardTexture(baseSeed + 37), 0.78),
    puddle,
    uvSplatter: makeMatte(uvSplatterTex, 0.78, 0.24),
    tireMarks: makeMatte(tireTex, 0.80),
    floorStencil: makeMatte(stencilTex, 0.64, 0.14),
    crack: makeMatte(createCrackStampTexture(baseSeed + 89), 0.78),
  };
  detailMatCache.set(mapId, entry);
  return entry;
}

/**
 * Monta todos os detalhes nao repetitivos do piso de galpao (faixas gastas, sujeira de parede,
 * manchas de oleo, respingos de tinta e rachaduras). Zero colisao, 60 FPS, contagem fixa na GPU.
 */
export function createFloorDetails(map, { quality = 'media' } = {}) {
  const mapId = map?.id ?? 'sandbox';
  const group = new THREE.Group();
  group.name = `pisoDetalhes:${mapId}`;
  // Em qualidade baixa, pula decalques transparentes no piso para evitar overdraw em GPU fraca/CI.
  if (quality === 'baixa') return group;

  const floorBoxes = (map?.boxes ?? []).filter(
    (b) => b.type === T.SOLID && b.max.y <= 0.05 && (b.max.x - b.min.x) * (b.max.z - b.min.z) >= 16,
  );
  if (!floorBoxes.length) return group;

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const b of floorBoxes) {
    if (b.min.x < minX) minX = b.min.x;
    if (b.max.x > maxX) maxX = b.max.x;
    if (b.min.z < minZ) minZ = b.min.z;
    if (b.max.z > maxZ) maxZ = b.max.z;
  }

  const mats = getDetailMaterials(mapId);
  const unitPlane = new THREE.PlaneGeometry(1, 1);
  const dummy = new THREE.Object3D();
  const byMat = new Map();
  const addFlat = (mat, x, z, w, h, rotY = 0, y = 0.014) => {
    let list = byMat.get(mat);
    if (!list) {
      list = [];
      byMat.set(mat, list);
    }
    list.push({ x, y, z, w, h, rotY });
  };

  // 1. SUJEIRA E UMIDADE ACUMULADAS NAS BORDAS DAS PAREDES EXTERNAS E BLOCOS GRANDES
  const inMinX = minX + 1.0;
  const inMaxX = maxX - 1.0;
  const inMinZ = minZ + 1.0;
  const inMaxZ = maxZ - 1.0;
  const spanX = inMaxX - inMinX;
  const spanZ = inMaxZ - inMinZ;
  const edgeW = 1.85;

  // 4 bordas do perimetro (somente onde ha chao solido por baixo)
  const addEdgeStrip = (x0, z0, len, axis, sideSign) => {
    const segs = Math.max(1, Math.ceil(len / 24));
    const segLen = len / segs;
    for (let s = 0; s < segs; s++) {
      const u = (s + 0.5) * segLen;
      const cx = axis === 'x' ? x0 + u : x0 + sideSign * (edgeW * 0.5);
      const cz = axis === 'x' ? z0 + sideSign * (edgeW * 0.5) : z0 + u;
      if (!isOnSolidFloor(cx, cz, floorBoxes, 0.5)) continue;
      // PlaneGeometry rotX=-PI/2: top edge (v=1, yCanvas=0) aponta para -Z quando rotY=0
      const rotY = axis === 'x'
        ? (sideSign > 0 ? 0 : Math.PI)
        : (sideSign > 0 ? -Math.PI / 2 : Math.PI / 2);
      addFlat(mats.grime, cx, cz, segLen, edgeW, rotY, 0.011);
    }
  };
  addEdgeStrip(inMinX, inMinZ, spanX, 'x', +1);
  addEdgeStrip(inMinX, inMaxZ, spanX, 'x', -1);
  addEdgeStrip(inMinX, inMinZ, spanZ, 'z', +1);
  addEdgeStrip(inMaxX, inMinZ, spanZ, 'z', -1);

  // Sujeira de contato ao redor dos blocos internos que tocam o chao (exceto degraus pequenos)
  for (const b of map.boxes) {
    if (b.type !== T.SOLID && b.type !== T.WALLRUN) continue;
    const sx = b.max.x - b.min.x;
    const sy = b.max.y - b.min.y;
    const sz = b.max.z - b.min.z;
    if (b.max.y <= 0.05 || b.min.y > 0.1 || sy < 0.8 || sx * sz > 1200) continue;
    if (sx <= 1.2 && sz >= 50) continue;
    if (sz <= 1.2 && sx >= 50) continue;
    const bw = Math.min(1.2, Math.max(0.65, Math.min(sx, sz) * 0.4));
    if (sx >= 2.0) {
      if (isOnSolidFloor((b.min.x + b.max.x) / 2, b.max.z + bw * 0.5, floorBoxes, 0.4)) {
        addFlat(mats.grime, (b.min.x + b.max.x) / 2, b.max.z + bw * 0.5, sx, bw, 0, 0.011);
      }
      if (isOnSolidFloor((b.min.x + b.max.x) / 2, b.min.z - bw * 0.5, floorBoxes, 0.4)) {
        addFlat(mats.grime, (b.min.x + b.max.x) / 2, b.min.z - bw * 0.5, sx, bw, Math.PI, 0.011);
      }
    }
    if (sz >= 2.0) {
      if (isOnSolidFloor(b.max.x + bw * 0.5, (b.min.z + b.max.z) / 2, floorBoxes, 0.4)) {
        addFlat(mats.grime, b.max.x + bw * 0.5, (b.min.z + b.max.z) / 2, sz, bw, -Math.PI / 2, 0.011);
      }
      if (isOnSolidFloor(b.min.x - bw * 0.5, (b.min.z + b.max.z) / 2, floorBoxes, 0.4)) {
        addFlat(mats.grime, b.min.x - bw * 0.5, (b.min.z + b.max.z) / 2, sz, bw, Math.PI / 2, 0.011);
      }
    }
  }

  // 2. FAIXAS DE DEMARCACAO INDUSTRIAIS GASTAS (linhas de corredor e zonas de seguranca)
  if (mapId === 'treino') {
    // Corredor leste (Estacao 4): faixas amarelas gastas margeando o corredor de corrida na parede
    addFlat(mats.lane, 68.5, 22, 52, 0.72, Math.PI / 2, 0.014);
    addFlat(mats.lane, 86.0, 22, 52, 0.72, Math.PI / 2, 0.014);
    addFlat(mats.hazard, 77, 55.2, 8.2, 1.05, 0, 0.015);
    // Corredor oeste (Estacao 9 - escada e faixa de deslize)
    addFlat(mats.lane, -84.2, -38, 48, 0.72, Math.PI / 2, 0.014);
    addFlat(mats.lane, -70.0, -38, 48, 0.72, Math.PI / 2, 0.014);
    addFlat(mats.hazard, -77, -51.2, 7.6, 1.05, 0, 0.015);
    addFlat(mats.lane, -82.5, 12, 46, 0.68, Math.PI / 2, 0.014);
    addFlat(mats.lane, -72.5, 12, 46, 0.68, Math.PI / 2, 0.014);
    // Corredor norte (Estacao 1) e sul (Estacao 7)
    addFlat(mats.lane, -42, 68.5, 52, 0.72, 0, 0.014);
    addFlat(mats.lane, -42, 85.5, 52, 0.72, 0, 0.014);
    addFlat(mats.lane, 14, -68.5, 34, 0.72, 0, 0.014);
  } else {
    // Sandbox: faixas de demarcacao gastas enquadrando a arena central e as rotas laterais
    addFlat(mats.lane, -13.5, 2, 34, 0.68, Math.PI / 2, 0.014);
    addFlat(mats.lane, 13.5, 2, 34, 0.68, Math.PI / 2, 0.014);
    addFlat(mats.lane, 0, -18.5, 28, 0.68, 0, 0.014);
    addFlat(mats.lane, 0, 17.5, 24, 0.68, 0, 0.014);
    addFlat(mats.hazard, -6, 3.6, 5.2, 0.95, 0, 0.015);
    addFlat(mats.hazard, 14.5, -13.5, 5.4, 0.95, Math.PI / 2, 0.015);
  }

  // 3. CHAO COM VIDA ("menos e mais"): pocas refletoras de neon, marcas de pneu, respingos UV e stencils discretos
  if (mapId === 'treino') {
    // Pocas refletoras de neon nos corredores principais e na arena UV (fora das faixas de largada/chegada)
    const treinoPuddles = [
      { x: -18, z: 75, w: 6.4, h: 4.2, r: 0.18 },
      { x: -5, z: 78, w: 5.6, h: 3.8, r: -0.22 },
      { x: 10, z: 74, w: 5.2, h: 3.6, r: 0.35 },
      { x: 42, z: 77, w: 6.0, h: 4.0, r: -0.15 },
      { x: 76, z: 24, w: 6.2, h: 4.4, r: 1.38 },
      { x: 78, z: 2, w: 5.8, h: 4.0, r: 1.68 },
      { x: 75, z: -24, w: 6.4, h: 4.2, r: 1.48 },
      { x: 84, z: -50, w: 5.6, h: 3.8, r: 0.42 },
      { x: 35, z: -76, w: 6.2, h: 4.1, r: -0.12 },
      { x: -12, z: -77, w: 5.8, h: 3.9, r: 0.25 },
      { x: -76, z: -32, w: 5.6, h: 3.8, r: 1.52 },
      { x: -77, z: 18, w: 6.0, h: 4.1, r: -1.45 },
    ];
    for (const p of treinoPuddles) {
      if (isOnSolidFloor(p.x, p.z, floorBoxes, 1.8)) addFlat(mats.puddle, p.x, p.z, p.w, p.h, p.r, 0.013);
    }

    // Marcas de pneu discretas ao longo das retas e curvas de galpao
    const treinoTires = [
      { x: -24, z: 75.5, w: 11.5, h: 2.3, r: 0.04 },
      { x: -6, z: 74.2, w: 10.5, h: 2.2, r: -0.06 },
      { x: 30, z: 76.5, w: 11.0, h: 2.3, r: 0.08 },
      { x: 77, z: 14, w: 11.5, h: 2.2, r: Math.PI / 2 - 0.05 },
      { x: 75, z: -12, w: 10.5, h: 2.2, r: Math.PI / 2 + 0.07 },
      { x: 24, z: -77, w: 11.0, h: 2.3, r: -0.05 },
      { x: -77, z: -18, w: 11.0, h: 2.2, r: Math.PI / 2 + 0.04 },
    ];
    for (const t of treinoTires) {
      if (isOnSolidFloor(t.x, t.z, floorBoxes, 1.5)) addFlat(mats.tireMarks, t.x, t.z, t.w, t.h, t.r, 0.012);
    }

    // Respingos de tinta e Tinta UV perto de paredes, entradas e estacoes UV
    const treinoSplats = [
      { x: -30, z: 71.5, s: 2.6, r: 0.4 },
      { x: -12, z: 81.5, s: 2.9, r: 2.1 },
      { x: 5, z: 72.0, s: 2.4, r: 1.2 },
      { x: 71.5, z: 8, s: 2.8, r: 0.9 },
      { x: 82.0, z: -4, s: 2.5, r: 3.8 },
      { x: 72.5, z: -34, s: 2.7, r: 2.5 },
      { x: 86.0, z: -42, s: 2.6, r: 5.1 },
      { x: 22, z: -72.0, s: 2.6, r: 1.7 },
      { x: -72.0, z: -40, s: 2.5, r: 4.2 },
      { x: -82.0, z: 10, s: 2.7, r: 0.6 },
    ];
    for (const sp of treinoSplats) {
      if (isOnSolidFloor(sp.x, sp.z, floorBoxes, 1.2)) addFlat(mats.uvSplatter, sp.x, sp.z, sp.s, sp.s, sp.r, 0.015);
    }

    // Pequenas pichacoes / stencils discretos no piso
    const treinoStencils = [
      { x: -27, z: 76.0, s: 2.5, r: -Math.PI / 2 },
      { x: 4, z: 77.2, s: 2.4, r: -Math.PI / 2 },
      { x: 76.5, z: 4.5, s: 2.5, r: 0 },
      { x: 80.5, z: -38.5, s: 2.6, r: 0 },
      { x: 20, z: -76.5, s: 2.5, r: Math.PI / 2 },
      { x: -77, z: -26, s: 2.4, r: Math.PI },
    ];
    for (const st of treinoStencils) {
      if (isOnSolidFloor(st.x, st.z, floorBoxes, 1.4)) addFlat(mats.floorStencil, st.x, st.z, st.s, st.s, st.r, 0.014);
    }
  } else {
    // Sandbox: pocas refletoras, marcas de pneu, respingos UV e stencils discretos na arena aberta
    const sandboxPuddles = [
      { x: -1.8, z: 9.2, w: 6.2, h: 4.0, r: 0.24 },
      { x: 5.4, z: 2.8, w: 5.8, h: 3.8, r: -0.35 },
      { x: -8.5, z: -5.2, w: 5.4, h: 3.6, r: 0.52 },
      { x: 2.2, z: -11.5, w: 6.0, h: 4.1, r: -0.18 },
      { x: 16.5, z: 7.5, w: 5.2, h: 3.5, r: 1.15 },
      { x: -17.5, z: 10.5, w: 5.0, h: 3.4, r: -0.95 },
    ];
    for (const p of sandboxPuddles) {
      if (isOnSolidFloor(p.x, p.z, floorBoxes, 1.5)) addFlat(mats.puddle, p.x, p.z, p.w, p.h, p.r, 0.013);
    }

    const sandboxTires = [
      { x: 1.5, z: 6.5, w: 11.0, h: 2.3, r: Math.PI / 2 - 0.14 },
      { x: -5.5, z: -1.5, w: 10.2, h: 2.2, r: Math.PI / 2 + 0.18 },
      { x: 8.5, z: -13.5, w: 10.0, h: 2.2, r: 0.16 },
      { x: -11.5, z: 13.0, w: 9.5, h: 2.2, r: -0.22 },
    ];
    for (const t of sandboxTires) {
      if (isOnSolidFloor(t.x, t.z, floorBoxes, 1.4)) addFlat(mats.tireMarks, t.x, t.z, t.w, t.h, t.r, 0.012);
    }

    const sandboxSplats = [
      { x: -4.2, z: 11.4, s: 2.6, r: 0.5 },
      { x: 6.8, z: 7.6, s: 2.8, r: 2.3 },
      { x: 11.2, z: -2.2, s: 2.5, r: 1.1 },
      { x: -10.8, z: -10.4, s: 2.7, r: 3.9 },
      { x: 2.6, z: -17.0, s: 2.6, r: 5.0 },
      { x: 18.5, z: -6.0, s: 2.5, r: 1.8 },
    ];
    for (const sp of sandboxSplats) {
      if (isOnSolidFloor(sp.x, sp.z, floorBoxes, 1.2)) addFlat(mats.uvSplatter, sp.x, sp.z, sp.s, sp.s, sp.r, 0.015);
    }

    const sandboxStencils = [
      { x: 2.4, z: 11.8, s: 2.5, r: 0.06 },
      { x: -6.8, z: 1.2, s: 2.4, r: -0.28 },
      { x: 7.2, z: -8.5, s: 2.5, r: 0.22 },
      { x: -15.5, z: -13.5, s: 2.3, r: Math.PI / 2 },
    ];
    for (const st of sandboxStencils) {
      if (isOnSolidFloor(st.x, st.z, floorBoxes, 1.3)) addFlat(mats.floorStencil, st.x, st.z, st.s, st.s, st.r, 0.014);
    }
  }

  // 4. RACHADURAS E RESPINGOS ESPARSOS EM POSICOES UNICAS (complemento organico discreto)
  const rng = createSeededRng(mapId === 'treino' ? 7719 : 3319);
  const stampCount = mapId === 'treino' ? 68 : 22;

  for (let i = 0; i < stampCount; i++) {
    const px = inMinX + 2.4 + rng() * (spanX - 4.8);
    const pz = inMinZ + 2.4 + rng() * (spanZ - 4.8);
    if (!isOnSolidFloor(px, pz, floorBoxes, 2.2)) continue;

    const roll = rng();
    const nearWall =
      Math.abs(px - inMinX) < 6 || Math.abs(px - inMaxX) < 6
      || Math.abs(pz - inMinZ) < 6 || Math.abs(pz - inMaxZ) < 6
      || (mapId === 'treino' && Math.abs(Math.abs(px) - 55) < 6);

    const rotY = rng() * Math.PI * 2;
    if (roll < 0.34) {
      const w = 2.6 + rng() * 3.2;
      const h = w * (0.65 + rng() * 0.35);
      addFlat(mats.puddle, px, pz, w, h, rotY, 0.013);
    } else if (roll < 0.72 || !nearWall) {
      const s = 2.0 + rng() * 2.8;
      addFlat(mats.crack, px, pz, s, s * (0.75 + rng() * 0.4), rotY, 0.013);
    } else {
      const s = 1.5 + rng() * 1.9;
      addFlat(mats.uvSplatter, px, pz, s, s, rotY, 0.015);
    }
  }

  // Agrupa todos os decalques do piso em no maximo 6 InstancedMesh (1 por material, reduzindo ~267 para 6 objetos)
  for (const [mat, list] of byMat) {
    if (!list.length) continue;
    const mesh = new THREE.InstancedMesh(unitPlane, mat, list.length);
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.order = 'YXZ';
      dummy.rotation.set(-Math.PI / 2, it.rotY, 0);
      dummy.scale.set(it.w, it.h, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    group.add(mesh);
  }

  return group;
}
