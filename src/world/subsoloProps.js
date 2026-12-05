// Modelagem 3D arquitetônica e de subsolo (ETAPA B): teto de concreto com vigas, canos,
// tubos de LED, colunas com base, rodapés, batentes de porta, grades e janelas quebradas,
// conduítes e cabos pendurados, caixas, barris, entulho, cartazes rasgados, placas de neon,
// extintores e bancos. Tudo em InstancedMesh / materiais compartilhados (60 FPS, zero objeto
// criado por quadro) e 100% VISUAL (sem colisão e sempre fora dos trajetos de movimento).
import * as THREE from 'three';
import { BOX_TYPES as T } from '../../shared/maps/format.js';
import { ESTETICA_PALETTE, createSeededRng } from './graffiti.js';
import { drawHandSprayedWord } from './graffitiPieces.js';
import { applyWorldMacroVertexColors } from './subsoloPbr.js';

const DUMMY = new THREE.Object3D();

function makeInstanced(geometry, material, transforms) {
  if (!transforms.length) return null;
  const mesh = new THREE.InstancedMesh(geometry, material, transforms.length);
  for (let i = 0; i < transforms.length; i++) {
    const t = transforms[i];
    DUMMY.position.set(t.x, t.y, t.z);
    DUMMY.rotation.set(t.rx ?? 0, t.ry ?? 0, t.rz ?? 0);
    DUMMY.scale.set(t.sx ?? 1, t.sy ?? 1, t.sz ?? 1);
    DUMMY.updateMatrix();
    mesh.setMatrixAt(i, DUMMY.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  return mesh;
}

/** Calcula os limites internos da arena e a altura livre do teto a partir das paredes externas. */
function measureArena(map) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let wallTop = 0;
  for (const b of map.boxes) {
    if (b.type !== T.SOLID) continue;
    const sx = b.max.x - b.min.x;
    const sy = b.max.y - b.min.y;
    const sz = b.max.z - b.min.z;
    if (b.max.y <= 0.05 && sx * sz >= 16) {
      if (b.min.x < minX) minX = b.min.x;
      if (b.max.x > maxX) maxX = b.max.x;
      if (b.min.z < minZ) minZ = b.min.z;
      if (b.max.z > maxZ) maxZ = b.max.z;
    }
    if (sy >= 12 && b.max.y > wallTop) wallTop = b.max.y;
  }
  if (!Number.isFinite(minX)) return null;
  const innerMinX = minX + 1.0;
  const innerMaxX = maxX - 1.0;
  const innerMinZ = minZ + 1.0;
  const innerMaxZ = maxZ - 1.0;
  const ceilY = wallTop > 6 ? wallTop - 0.35 : 19.5;
  return { minX, maxX, minZ, maxZ, innerMinX, innerMaxX, innerMinZ, innerMaxZ, ceilY };
}

/** Confere se um ponto no chão está bem fora de spawns, paredes de corrida, pads, corrimãos, escadas e alvos. */
function isFloorSpotSafe(x, z, map, clearance = 3.0) {
  for (const sp of map.spawns ?? []) {
    if (Math.hypot(x - sp.x, z - sp.z) < clearance + 1.2) return false;
  }
  for (const b of map.boxes) {
    if (b.type === T.SOLID && b.max.y <= 0.05 && (b.max.x - b.min.x) * (b.max.z - b.min.z) >= 16) continue;
    // Ignora as 4 paredes externas finas neste teste (os props encostam nelas por dentro)
    const sx = b.max.x - b.min.x;
    const sz = b.max.z - b.min.z;
    if (b.type === T.SOLID && (sx <= 1.2 || sz <= 1.2) && b.max.y >= 16) continue;
    const pad = b.type === T.WALLRUN || b.type === T.PAD || b.type === T.RAIL || b.type === T.UV ? clearance + 1.4 : clearance;
    if (x >= b.min.x - pad && x <= b.max.x + pad && z >= b.min.z - pad && z <= b.max.z + pad) return false;
  }
  // Confere se existe chão sólido sob o ponto (evita fossos no Treino)
  let hasFloor = false;
  for (const b of map.boxes) {
    if (b.type !== T.SOLID || b.max.y > 0.05) continue;
    if (x >= b.min.x + 1.2 && x <= b.max.x - 1.2 && z >= b.min.z + 1.2 && z <= b.max.z - 1.2) {
      hasFloor = true;
      break;
    }
  }
  if (!hasFloor) return false;

  const areas = map.targetAreas ?? (map.targetArea ? [map.targetArea] : []);
  for (const a of areas) {
    if (x >= a.minX - 2 && x <= a.maxX + 2 && z >= a.minZ - 2 && z <= a.maxZ + 2) return false;
  }
  return true;
}

/** Textura procedural para laje de concreto cinza médio do teto (nunca preto). */
function createCeilingMaterial() {
  if (typeof document === 'undefined') {
    const m = new THREE.MeshStandardMaterial({ color: '#7a7c82', roughness: 0.88, side: THREE.FrontSide });
    m.userData.artRole = 'ceiling';
    return m;
  }
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const rng = createSeededRng(701);
  ctx.fillStyle = '#7a7c82';
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = 'rgba(46,48,56,0.42)';
  ctx.lineWidth = 4;
  for (let k = 0; k <= 512; k += 128) {
    ctx.beginPath(); ctx.moveTo(k, 0); ctx.lineTo(k, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, k); ctx.lineTo(512, k); ctx.stroke();
  }
  for (let i = 0; i < 42; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const r = 24 + rng() * 70;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rng() > 0.5 ? 'rgba(170,174,184,0.22)' : 'rgba(54,56,66,0.22)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    emissive: new THREE.Color(0x525660),
    emissiveMap: tex,
    emissiveIntensity: 0.40,
    roughness: 0.88,
    metalness: 0.05,
  });
  mat.userData.artRole = 'ceiling';
  return mat;
}

/** Textura procedural de letreiro de neon emissivo (Canvas 2D à mão, sem fonte limpa). */
function createNeonSignMaterial(text, colorHex, seed) {
  if (typeof document === 'undefined') {
    return new THREE.MeshBasicMaterial({ color: colorHex });
  }
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d');
  const rng = createSeededRng(seed);

  ctx.fillStyle = '#1d182a';
  ctx.fillRect(0, 0, 512, 160);
  // Moldura luminosa dupla
  ctx.strokeStyle = colorHex;
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 140);
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(14, 14, 484, 132);

  const charW = Math.min(48, Math.floor(410 / Math.max(4, text.length * 0.92)));
  drawHandSprayedWord(ctx, null, text, 256, 82, {
    charH: 76,
    charW,
    color: colorHex,
    accentColor: '#ffffff',
    angle: 0,
    style: 'outlineGrosso',
    emissiveAlpha: 0,
    alpha: 0.98,
    rng,
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map: tex });
}

/** Textura procedural de cartaz rasgado de subsolo (Canvas 2D). */
function createPosterMaterial(seed, accentHex) {
  if (typeof document === 'undefined') {
    return new THREE.MeshStandardMaterial({ color: '#7a728a', roughness: 0.85 });
  }
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 340;
  const ctx = c.getContext('2d');
  const rng = createSeededRng(seed);

  // Papel envelhecido com borda inferior rasgada (transparência)
  ctx.clearRect(0, 0, 256, 340);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(8, 10);
  ctx.lineTo(246, 6);
  ctx.lineTo(250, 285);
  // Borda rasgada irregular
  for (let x = 240; x >= 12; x -= 24) {
    ctx.lineTo(x, 280 + rng() * 52);
  }
  ctx.closePath();
  ctx.clip();

  ctx.fillStyle = '#c8c0d4';
  ctx.fillRect(0, 0, 256, 340);
  ctx.fillStyle = '#251e36';
  ctx.fillRect(0, 0, 256, 118);
  ctx.fillStyle = accentHex;
  ctx.fillRect(16, 134, 224, 34);
  ctx.fillStyle = '#362e47';
  for (let y = 186; y < 276; y += 22) {
    ctx.fillRect(18, y, 120 + rng() * 96, 10);
  }
  drawHandSprayedWord(ctx, null, 'SUB', 128, 62, {
    charH: 62,
    charW: 44,
    color: accentHex,
    angle: -0.06,
    style: 'outlineGrosso',
    emissiveAlpha: 0,
    alpha: 0.95,
    rng,
  });
  // Manchas de sujeira e umidade sobre o cartaz
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = 'rgba(42,36,56,0.22)';
    ctx.beginPath();
    ctx.arc(rng() * 256, rng() * 340, 18 + rng() * 38, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.25, roughness: 0.88 });
}

/**
 * Cria toda a modelagem 3D arquitetônica e de subsolo para o mapa (100% visual).
 * Usa InstancedMesh e materiais compartilhados para manter 60 FPS em vídeo integrado.
 */
export function createSubsoloProps(map, mats) {
  const group = new THREE.Group();
  group.name = `cenario3d:${map.id}`;

  const arena = measureArena(map);
  if (!arena) return group;

  const rng = createSeededRng(map.id === 'treino' ? 9123 : 4517);
  const { innerMinX, innerMaxX, innerMinZ, innerMaxZ, ceilY } = arena;
  const spanX = innerMaxX - innerMinX;
  const spanZ = innerMaxZ - innerMinZ;
  const isTreino = map.id === 'treino';

  // Materiais compartilhados PBR em tons neutros (respondem ao neon com normal + roughness reais)
  const ceilMat = mats.ceilingConcrete ?? createCeilingMaterial();
  const steelMat = mats.darkMetal;
  const metalPbr = mats.pbr?.metal ?? null;
  const beamMat = new THREE.MeshStandardMaterial({
    color: metalPbr ? '#8a909d' : '#6b6f78',
    ...(metalPbr ? { map: metalPbr.cor, normalMap: metalPbr.normal, normalScale: new THREE.Vector2(0.9, 0.9), roughnessMap: metalPbr.rugosidade } : {}),
    emissive: new THREE.Color(0x282b34),
    emissiveIntensity: 0.28,
    roughness: metalPbr ? 0.85 : 0.44,
    metalness: 0.62,
    envMapIntensity: 1.45,
  });
  beamMat.userData.artRole = 'beam';
  const pipeMat = new THREE.MeshStandardMaterial({
    color: metalPbr ? '#949aa8' : '#757983',
    ...(metalPbr ? { map: metalPbr.cor, normalMap: metalPbr.normal, normalScale: new THREE.Vector2(0.85, 0.85), roughnessMap: metalPbr.rugosidade } : {}),
    emissive: new THREE.Color(0x2c303a),
    emissiveIntensity: 0.24,
    roughness: metalPbr ? 0.80 : 0.38,
    metalness: 0.68,
    envMapIntensity: 1.55,
  });
  pipeMat.userData.artRole = 'pipe';
  const concreteTrimMat = new THREE.MeshStandardMaterial({ color: '#6a6d76', roughness: 0.86, metalness: 0.05 });
  const crateMat = new THREE.MeshStandardMaterial({ color: '#5c5864', roughness: 0.82, metalness: 0.15 });
  const barrelMat = new THREE.MeshStandardMaterial({ color: '#465872', roughness: 0.45, metalness: 0.62 });
  const extinguisherMat = new THREE.MeshStandardMaterial({ color: '#e0422b', roughness: 0.36, metalness: 0.35 });
  const glassPaneMat = new THREE.MeshBasicMaterial({ color: '#8ab0ff', transparent: true, opacity: 0.72 });
  glassPaneMat.userData.artRole = 'windowGlass';
  const doorPanelMat = new THREE.MeshStandardMaterial({ color: '#393846', roughness: 0.55, metalness: 0.55 });
  const cableMat = new THREE.MeshStandardMaterial({ color: '#2b2b34', roughness: 0.75 });

  // Materiais de tubos de LED (nucleo super brilhante + halo aditivo de glow cyberpunk)
  const ledMats = {
    purple: new THREE.MeshBasicMaterial({ color: 0xb48cff }),
    blue: new THREE.MeshBasicMaterial({ color: 0x70b8ff }),
    pink: new THREE.MeshBasicMaterial({ color: 0xff62e6 }),
    cyan: new THREE.MeshBasicMaterial({ color: 0x6ef8ff }),
    amber: new THREE.MeshBasicMaterial({ color: 0xffd27a }),
  };
  const haloMats = {
    purple: new THREE.MeshBasicMaterial({ color: 0x7030ff, transparent: true, opacity: 0.44, blending: THREE.AdditiveBlending, depthWrite: false }),
    blue: new THREE.MeshBasicMaterial({ color: 0x2a6bff, transparent: true, opacity: 0.44, blending: THREE.AdditiveBlending, depthWrite: false }),
    pink: new THREE.MeshBasicMaterial({ color: 0xff2bd6, transparent: true, opacity: 0.46, blending: THREE.AdditiveBlending, depthWrite: false }),
    cyan: new THREE.MeshBasicMaterial({ color: 0x22f2ff, transparent: true, opacity: 0.46, blending: THREE.AdditiveBlending, depthWrite: false }),
    amber: new THREE.MeshBasicMaterial({ color: 0xffa838, transparent: true, opacity: 0.44, blending: THREE.AdditiveBlending, depthWrite: false }),
  };
  const outerHaloMats = {
    purple: new THREE.MeshBasicMaterial({ color: 0x6224ff, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false }),
    blue: new THREE.MeshBasicMaterial({ color: 0x2a5bff, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false }),
    pink: new THREE.MeshBasicMaterial({ color: 0xff2bd6, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false }),
    cyan: new THREE.MeshBasicMaterial({ color: 0x22f2ff, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false }),
    amber: new THREE.MeshBasicMaterial({ color: 0xffa838, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false }),
  };
  for (const key of Object.keys(ledMats)) {
    ledMats[key].userData.artRole = 'ledTube';
    ledMats[key].userData.ledColor = key;
    haloMats[key].userData.artRole = 'ledHalo';
    haloMats[key].userData.ledColor = key;
    outerHaloMats[key].userData.artRole = 'ledHalo';
    outerHaloMats[key].userData.ledColor = key;
  }

  // =========================================================================
  // 1. TETO REAL DE CONCRETO PBR (uv1 em metros: 6.5 m/ciclo + vertexColors anti-repeticao)
  // =========================================================================
  const ceilW = spanX + 2;
  const ceilD = spanZ + 2;
  const ceilCx = (innerMinX + innerMaxX) / 2;
  const ceilCz = (innerMinZ + innerMaxZ) / 2;
  const ceilSegX = Math.max(8, Math.min(28, Math.round(ceilW / 6)));
  const ceilSegZ = Math.max(8, Math.min(28, Math.round(ceilD / 6)));
  const ceilGeom = new THREE.PlaneGeometry(ceilW, ceilD, ceilSegX, ceilSegZ);
  const ceilUv = ceilGeom.attributes.uv;
  const ceilUv1 = new Float32Array(ceilUv.count * 2);
  const ceilTileM = 6.5;
  for (let i = 0; i < ceilUv.count; i++) {
    ceilUv1[i * 2] = ceilUv.getX(i) * (ceilW / ceilTileM);
    ceilUv1[i * 2 + 1] = ceilUv.getY(i) * (ceilD / ceilTileM);
  }
  ceilGeom.setAttribute('uv1', new THREE.BufferAttribute(ceilUv1, 2));
  applyWorldMacroVertexColors(ceilGeom, {
    worldOffset: [ceilCx, ceilY, ceilCz],
    rotX: Math.PI / 2,
    strength: 0.20,
    floorAo: false,
  });
  const ceilingSlab = new THREE.Mesh(ceilGeom, ceilMat);
  ceilingSlab.rotation.x = Math.PI / 2; // face visível voltada para baixo
  ceilingSlab.position.set(ceilCx, ceilY, ceilCz);
  group.add(ceilingSlab);

  // Listas de instâncias para InstancedMesh
  const beamBoxes = [];
  const fixtureBoxes = [];
  const pipeCyls = [];
  const pipeRings = [];
  const columnBoxes = [];
  const baseboardBoxes = [];
  const doorFrameBoxes = [];
  const doorPanelBoxes = [];
  const windowBars = [];
  const windowPanes = [];
  const crateBoxes = [];
  const barrelCyls = [];
  const rubbleBoxes = [];
  const extCyls = [];
  const benchBoxes = [];
  const ledByColor = { purple: [], blue: [], pink: [], cyan: [], amber: [] };
  const stripByColor = { purple: [], blue: [], pink: [], cyan: [], amber: [] };

  // =========================================================================
  // 2. VIGAS DE METAL, CANOS NO TETO, CABOS PENDURADOS E TUBOS DE LED
  // =========================================================================
  const beamStep = isTreino ? 20 : 12;
  const beamY = ceilY - 0.45;
  const ledY = ceilY - 0.95;

  if (!isTreino) {
    // SANDBOX: vigas transversais em X, canos longitudinais em Z, LEDs em diagonal/transversal por zona
    for (let z = innerMinZ + 6; z <= innerMaxZ - 6; z += beamStep) {
      beamBoxes.push({ x: 0, y: beamY, z, sx: spanX, sy: 0.75, sz: 0.48 });
      beamBoxes.push({ x: 0, y: beamY - 0.38, z, sx: spanX, sy: 0.14, sz: 0.85 });
      // Tubos de LED presos sob as vigas (mais densidade + tubo central para energia cyberpunk no teto)
      const zone = z < -8 ? 'cyan' : z > 8 ? 'amber' : 'cyan';
      const altZone = z < -8 ? 'blue' : z > 8 ? 'purple' : 'pink';
      ledByColor[zone].push({ x: -13.5, y: ledY, z: z + 0.6, rz: Math.PI / 2, ry: 0.16, sx: 0.095, sy: 10.5, sz: 0.095 });
      fixtureBoxes.push({ x: -13.5, y: ledY + 0.14, z: z + 0.6, ry: 0.16, sx: 10.8, sy: 0.12, sz: 0.30 });
      ledByColor[altZone].push({ x: 13.5, y: ledY, z: z - 0.6, rz: Math.PI / 2, ry: -0.16, sx: 0.095, sy: 10.5, sz: 0.095 });
      fixtureBoxes.push({ x: 13.5, y: ledY + 0.14, z: z - 0.6, ry: -0.16, sx: 10.8, sy: 0.12, sz: 0.30 });
      ledByColor[z < 0 ? 'pink' : 'cyan'].push({ x: 0, y: ledY - 0.12, z, rz: Math.PI / 2, ry: 0, sx: 0.085, sy: 7.5, sz: 0.085 });
      fixtureBoxes.push({ x: 0, y: ledY + 0.02, z, ry: 0, sx: 7.8, sy: 0.12, sz: 0.28 });
    }
    // 3 linhas de canos industriais correndo ao longo de Z no teto
    for (const px of [-20, 0, 20]) {
      pipeCyls.push({ x: px, y: ceilY - 1.15, z: 0, rx: Math.PI / 2, sx: 0.20, sy: spanZ - 1, sz: 0.20 });
      pipeCyls.push({ x: px + 0.55, y: ceilY - 1.1, z: 0, rx: Math.PI / 2, sx: 0.11, sy: spanZ - 1, sz: 0.11 });
      for (let z = innerMinZ + 6; z <= innerMaxZ - 6; z += 12) {
        pipeRings.push({ x: px, y: ceilY - 1.15, z, rx: Math.PI / 2, sx: 0.28, sy: 0.18, sz: 0.28 });
      }
    }
  } else {
    // TREINO: vigas, canos e LEDs nos 4 corredores ao redor do bloco central (-55..55)
    // Corredores norte (+z: 55..100) e sul (-z: -100..-55)
    for (const zBand of [77.5, -77.5]) {
      const zoneColor = zBand > 0 ? 'cyan' : 'pink';
      const zoneAlt = zBand > 0 ? 'blue' : 'purple';
      for (let x = -88; x <= 88; x += beamStep) {
        beamBoxes.push({ x, y: beamY, z: zBand, sx: 0.55, sy: 0.85, sz: 44 });
        ledByColor[zoneColor].push({ x: x + 2, y: ledY, z: zBand - 8, rx: Math.PI / 2, ry: 0.15, sx: 0.09, sy: 10, sz: 0.09 });
        fixtureBoxes.push({ x: x + 2, y: ledY + 0.14, z: zBand - 8, ry: 0.15, sx: 0.30, sy: 0.12, sz: 10.3 });
        ledByColor[zoneAlt].push({ x: x - 2, y: ledY, z: zBand + 8, rx: Math.PI / 2, ry: -0.15, sx: 0.09, sy: 10, sz: 0.09 });
        fixtureBoxes.push({ x: x - 2, y: ledY + 0.14, z: zBand + 8, ry: -0.15, sx: 0.30, sy: 0.12, sz: 10.3 });
      }
      pipeCyls.push({ x: 0, y: ceilY - 1.2, z: zBand - 14, rz: Math.PI / 2, sx: 0.24, sy: 196, sz: 0.24 });
      pipeCyls.push({ x: 0, y: ceilY - 1.2, z: zBand + 14, rz: Math.PI / 2, sx: 0.16, sy: 196, sz: 0.16 });
    }
    // Corredores leste (+x: 55..100) e oeste (-x: -100..-55)
    for (const xBand of [77.5, -77.5]) {
      const zoneColor = xBand > 0 ? 'purple' : 'amber';
      const zoneAlt = xBand > 0 ? 'pink' : 'purple';
      for (let z = -50; z <= 50; z += beamStep) {
        beamBoxes.push({ x: xBand, y: beamY, z, sx: 44, sy: 0.85, sz: 0.55 });
        ledByColor[zoneColor].push({ x: xBand - 7, y: ledY, z: z + 2, rz: Math.PI / 2, ry: 0.15, sx: 0.09, sy: 10, sz: 0.09 });
        fixtureBoxes.push({ x: xBand - 7, y: ledY + 0.14, z: z + 2, ry: 0.15, sx: 10.3, sy: 0.12, sz: 0.30 });
        ledByColor[zoneAlt].push({ x: xBand + 7, y: ledY, z: z - 2, rz: Math.PI / 2, ry: -0.15, sx: 0.09, sy: 10, sz: 0.09 });
        fixtureBoxes.push({ x: xBand + 7, y: ledY + 0.14, z: z - 2, ry: -0.15, sx: 10.3, sy: 0.12, sz: 0.30 });
      }
      pipeCyls.push({ x: xBand - 14, y: ceilY - 1.2, z: 0, rx: Math.PI / 2, sx: 0.24, sy: 196, sz: 0.24 });
      pipeCyls.push({ x: xBand + 14, y: ceilY - 1.2, z: 0, rx: Math.PI / 2, sx: 0.16, sy: 196, sz: 0.16 });
    }
  }

  // Cabos pendurados suaves no teto (geometria TubeGeometry única mesclada por mapa, longe do alcance)
  const cableSpans = isTreino
    ? [
        [[-88, ceilY - 0.8, 70], [-68, ceilY - 0.8, 74]],
        [[64, ceilY - 0.8, 36], [88, ceilY - 0.8, 30]],
        [[-86, ceilY - 0.8, -42], [-66, ceilY - 0.8, -36]],
      ]
    : [
        [[-22, ceilY - 0.8, -14], [-4, ceilY - 0.8, -10]],
        [[4, ceilY - 0.8, 6], [22, ceilY - 0.8, 12]],
        [[-18, ceilY - 0.8, 14], [10, ceilY - 0.8, 10]],
      ];
  for (const [p0, p1] of cableSpans) {
    const mid = [(p0[0] + p1[0]) / 2, Math.min(p0[1], p1[1]) - 1.45, (p0[2] + p1[2]) / 2];
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(...p0),
      new THREE.Vector3(...mid),
      new THREE.Vector3(...p1),
    );
    const cableMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.045, 5, false), cableMat);
    group.add(cableMesh);
  }

  // =========================================================================
  // 3. COLUNAS COM BASE, RODAPÉS, CONDUÍTES, CANOS ALTOS, JANELAS COM GRADE E PORTAS
  // =========================================================================
  const perimSides = [
    { axis: 'x', fixed: innerMinZ, normal: 1, min: innerMinX, max: innerMaxX, rotY: 0 }, // norte (+z)
    { axis: 'x', fixed: innerMaxZ, normal: -1, min: innerMinX, max: innerMaxX, rotY: Math.PI }, // sul (-z)
    { axis: 'z', fixed: innerMinX, normal: 1, min: innerMinZ, max: innerMaxZ, rotY: Math.PI / 2 }, // oeste (+x)
    { axis: 'z', fixed: innerMaxX, normal: -1, min: innerMinZ, max: innerMaxZ, rotY: -Math.PI / 2 }, // leste (-x)
  ];

  const colStep = isTreino ? 26 : 15;
  const posterMeshes = [];
  const posterMats = [
    createPosterMaterial(801, ESTETICA_PALETTE.pink),
    createPosterMaterial(802, ESTETICA_PALETTE.lime),
    createPosterMaterial(803, ESTETICA_PALETTE.cyan),
  ];

  let sideIdx = 0;
  for (const side of perimSides) {
    sideIdx++;
    const span = side.max - side.min;
    const midCoord = (side.min + side.max) / 2;

    // Rodapé rente à parede externa + cano horizontal alto (y = 14.5 m, bem acima de qualquer corrida na parede)
    if (side.axis === 'x') {
      baseboardBoxes.push({ x: midCoord, y: 0.14, z: side.fixed + side.normal * 0.05, sx: span, sy: 0.28, sz: 0.10 });
      pipeCyls.push({ x: midCoord, y: 14.6, z: side.fixed + side.normal * 0.25, rz: Math.PI / 2, sx: 0.16, sy: span - 2, sz: 0.16 });
    } else {
      baseboardBoxes.push({ x: side.fixed + side.normal * 0.05, y: 0.14, z: midCoord, sx: 0.10, sy: 0.28, sz: span });
      pipeCyls.push({ x: side.fixed + side.normal * 0.25, y: 14.6, z: midCoord, rx: Math.PI / 2, sx: 0.16, sy: span - 2, sz: 0.16 });
    }

    let bay = 0;
    for (let u = side.min + colStep * 0.5; u <= side.max - colStep * 0.4; u += colStep) {
      bay++;
      const px = side.axis === 'x' ? u : side.fixed + side.normal * 0.22;
      const pz = side.axis === 'x' ? side.fixed + side.normal * 0.22 : u;

      // Coluna estrutural rente à parede + base mais larga + conduíte vertical fino
      columnBoxes.push({ x: px, y: ceilY / 2, z: pz, sx: 0.48, sy: ceilY, sz: 0.48 });
      columnBoxes.push({ x: px, y: 0.42, z: pz, sx: 0.76, sy: 0.84, sz: 0.76 });
      pipeCyls.push({
        x: px + (side.axis === 'x' ? 0.34 : side.normal * 0.04),
        y: ceilY / 2,
        z: pz + (side.axis === 'x' ? side.normal * 0.04 : 0.34),
        sx: 0.05,
        sy: ceilY,
        sz: 0.05,
      });

      // Barras verticais de neon nas colunas (alternando cores por zona) + arandela ambar
      const lx = side.axis === 'x' ? u : side.fixed + side.normal * 0.50;
      const lz = side.axis === 'x' ? side.fixed + side.normal * 0.50 : u;
      const colPalette = ['cyan', 'pink', 'purple', 'amber', 'blue'];
      const barCol = colPalette[(bay + sideIdx * 2) % colPalette.length];
      ledByColor[barCol].push({ x: lx, y: 5.2, z: lz, sx: 0.085, sy: 4.8, sz: 0.085 });
      if ((bay + sideIdx) % 2 === 0) {
        ledByColor.amber.push({ x: lx, y: 2.3, z: lz, sx: 0.15, sy: 0.36, sz: 0.15 });
      }

      // Faixa de LED rente ao rodape do piso entre colunas (ilumina a borda do piso no escuro)
      const stripMidU = u + colStep * 0.5;
      if (stripMidU < side.max - 2) {
        const sxPos = side.axis === 'x' ? stripMidU : side.fixed + side.normal * 0.13;
        const szPos = side.axis === 'x' ? side.fixed + side.normal * 0.13 : stripMidU;
        const stripCol = colPalette[(bay + sideIdx) % colPalette.length];
        if (side.axis === 'x') {
          stripByColor[stripCol].push({ x: sxPos, y: 0.09, z: szPos, sx: Math.min(colStep - 1.4, 11), sy: 0.055, sz: 0.06 });
        } else {
          stripByColor[stripCol].push({ x: sxPos, y: 0.09, z: szPos, sx: 0.06, sy: 0.055, sz: Math.min(colStep - 1.4, 11) });
        }
      }

      // Extintor preso em algumas colunas
      if ((bay + sideIdx) % 3 === 1 && isFloorSpotSafe(px + side.normal * 0.6, pz + side.normal * 0.6, map, 1.8)) {
        const ex = side.axis === 'x' ? u : side.fixed + side.normal * 0.56;
        const ez = side.axis === 'x' ? side.fixed + side.normal * 0.56 : u;
        extCyls.push({ x: ex, y: 1.35, z: ez, sx: 0.11, sy: 0.58, sz: 0.11 });
      }

      // Entre colunas: janela quebrada com grades no alto (y = 15.8 m)
      const midU = u + colStep * 0.5;
      if (midU < side.max - 5) {
        const wx = side.axis === 'x' ? midU : side.fixed + side.normal * 0.06;
        const wz = side.axis === 'x' ? side.fixed + side.normal * 0.06 : midU;
        const wW = 4.6;
        const wH = 2.4;
        const wY = 16.0;
        // Vidro iluminado atrás da grade
        windowPanes.push({ x: wx, y: wY, z: wz, ry: side.rotY, sx: wW, sy: wH, sz: 0.04 });
        // Moldura e 5 grades verticais
        windowBars.push({ x: wx, y: wY + wH / 2, z: wz, ry: side.rotY, sx: wW + 0.25, sy: 0.16, sz: 0.18 });
        windowBars.push({ x: wx, y: wY - wH / 2, z: wz, ry: side.rotY, sx: wW + 0.25, sy: 0.16, sz: 0.18 });
        for (let b = -2; b <= 2; b++) {
          const offset = b * (wW / 5);
          const bx = side.axis === 'x' ? midU + offset : side.fixed + side.normal * 0.11;
          const bz = side.axis === 'x' ? side.fixed + side.normal * 0.11 : midU + offset;
          windowBars.push({ x: bx, y: wY, z: bz, ry: side.rotY, sx: 0.08, sy: wH, sz: 0.08 });
        }

        // Batente de porta de serviço em alguns vãos seguros
        if ((bay + sideIdx) % 3 === 0) {
          const dx = side.axis === 'x' ? midU : side.fixed + side.normal * 0.05;
          const dz = side.axis === 'x' ? side.fixed + side.normal * 0.05 : midU;
          doorPanelBoxes.push({ x: dx, y: 1.45, z: dz, ry: side.rotY, sx: 1.5, sy: 2.9, sz: 0.06 });
          doorFrameBoxes.push({ x: dx, y: 2.95, z: dz, ry: side.rotY, sx: 1.78, sy: 0.16, sz: 0.18 });
          const j1x = side.axis === 'x' ? midU - 0.82 : dx;
          const j1z = side.axis === 'x' ? dz : midU - 0.82;
          const j2x = side.axis === 'x' ? midU + 0.82 : dx;
          const j2z = side.axis === 'x' ? dz : midU + 0.82;
          doorFrameBoxes.push({ x: j1x, y: 1.45, z: j1z, ry: side.rotY, sx: 0.14, sy: 2.9, sz: 0.18 });
          doorFrameBoxes.push({ x: j2x, y: 1.45, z: j2z, ry: side.rotY, sx: 0.14, sy: 2.9, sz: 0.18 });
        }

        // Cartaz rasgado colado torto na parede externa
        if ((bay + sideIdx) % 2 === 1 && posterMeshes.length < 14) {
          const cx = side.axis === 'x' ? midU + 2.4 : side.fixed + side.normal * 0.04;
          const cz = side.axis === 'x' ? side.fixed + side.normal * 0.04 : midU + 2.4;
          const poster = new THREE.Mesh(
            new THREE.PlaneGeometry(1.05, 1.4),
            posterMats[posterMeshes.length % posterMats.length],
          );
          poster.position.set(cx, 2.0 + (rng() - 0.5) * 0.4, cz);
          poster.rotation.y = side.rotY;
          poster.rotation.z = (rng() - 0.5) * 0.14;
          posterMeshes.push(poster);
          group.add(poster);
        }
      }

      // =========================================================================
      // 4. PROPS NO CHÃO EM CANTOS SEGUROS (caixas, barris, entulho, bancos)
      // =========================================================================
      const safeX = side.axis === 'x' ? u + 2.6 : side.fixed + side.normal * 0.95;
      const safeZ = side.axis === 'x' ? side.fixed + side.normal * 0.95 : u + 2.6;
      if (isFloorSpotSafe(safeX, safeZ, map, 3.0)) {
        const pick = (bay + sideIdx) % 4;
        if (pick === 0) {
          // Pilha leve de 2 caixas industriais encostadas na parede
          crateBoxes.push({ x: safeX, y: 0.42, z: safeZ, ry: (rng() - 0.5) * 0.25, sx: 0.85, sy: 0.84, sz: 0.85 });
          crateBoxes.push({ x: safeX + 0.12, y: 1.12, z: safeZ - 0.06, ry: (rng() - 0.5) * 0.4, sx: 0.62, sy: 0.58, sz: 0.62 });
        } else if (pick === 1) {
          // Par de barris metálicos rente à parede
          barrelCyls.push({ x: safeX, y: 0.48, z: safeZ, sx: 0.34, sy: 0.96, sz: 0.34 });
          const bx2 = safeX + (side.axis === 'x' ? 0.78 : 0);
          const bz2 = safeZ + (side.axis === 'x' ? 0 : 0.78);
          if (isFloorSpotSafe(bx2, bz2, map, 2.6)) {
            barrelCyls.push({ x: bx2, y: 0.48, z: bz2, sx: 0.34, sy: 0.96, sz: 0.34 });
          }
        } else if (pick === 2) {
          // Banco metálico de estação rente à parede
          benchBoxes.push({ x: safeX, y: 0.46, z: safeZ, ry: side.rotY, sx: 1.9, sy: 0.08, sz: 0.52 });
          benchBoxes.push({ x: safeX, y: 0.22, z: safeZ, ry: side.rotY, sx: 1.5, sy: 0.44, sz: 0.36 });
        } else {
          // Pequeno entulho de concreto junto à base da coluna
          for (let r = 0; r < 3; r++) {
            rubbleBoxes.push({
              x: safeX + (rng() - 0.5) * 0.9,
              y: 0.12 + rng() * 0.08,
              z: safeZ + (rng() - 0.5) * 0.9,
              rx: rng() * 0.5,
              ry: rng() * Math.PI,
              rz: rng() * 0.5,
              sx: 0.22 + rng() * 0.26,
              sy: 0.16 + rng() * 0.16,
              sz: 0.22 + rng() * 0.26,
            });
          }
        }
      }
    }
  }

  // =========================================================================
  // 4B. FAIXAS DE LED NAS BORDAS DOS BLOCOS INTERNOS E DO NUCLEO CENTRAL (TREINO)
  // =========================================================================
  const blockNeonCycle = ['pink', 'cyan', 'purple', 'amber'];
  let blkIdx = 0;
  for (const b of map.boxes) {
    if (b.type !== T.SOLID) continue;
    const sx = b.max.x - b.min.x;
    const sy = b.max.y - b.min.y;
    const sz = b.max.z - b.min.z;
    // Ignora chao, paredes externas gigantes e degraus finos de escada
    if (b.max.y <= 0.05 || sy < 0.85 || sx > 48 && sz > 48 && sy < 2) continue;
    if ((sx <= 1.2 && sz >= 50) || (sz <= 1.2 && sx >= 50)) continue;
    if (sx < 1.6 || sz < 1.6) continue;

    // Bloco central do Treino (110x110 m): coloca faixas de LED no rodape do piso e barras verticais
    if (sx > 80 && sz > 80) {
      const coreSides = [
        { axis: 'x', fixed: b.min.z - 0.12, min: b.min.x + 6, max: b.max.x - 6, col: 'pink' },
        { axis: 'x', fixed: b.max.z + 0.12, min: b.min.x + 6, max: b.max.x - 6, col: 'cyan' },
        { axis: 'z', fixed: b.min.x - 0.12, min: b.min.z + 6, max: b.max.z - 6, col: 'amber' },
        { axis: 'z', fixed: b.max.x + 0.12, min: b.min.z + 6, max: b.max.z - 6, col: 'purple' },
      ];
      for (const cs of coreSides) {
        let k = 0;
        for (let u = cs.min; u <= cs.max; u += 22) {
          k++;
          const cCol = blockNeonCycle[(k + coreSides.indexOf(cs)) % blockNeonCycle.length];
          if (cs.axis === 'x') {
            stripByColor[cs.col].push({ x: u, y: 0.09, z: cs.fixed, sx: 14, sy: 0.055, sz: 0.06 });
            ledByColor[cCol].push({ x: u, y: 5.0, z: cs.fixed, sx: 0.085, sy: 4.5, sz: 0.085 });
          } else {
            stripByColor[cs.col].push({ x: cs.fixed, y: 0.09, z: u, sx: 0.06, sy: 0.055, sz: 14 });
            ledByColor[cCol].push({ x: cs.fixed, y: 5.0, z: u, sx: 0.085, sy: 4.5, sz: 0.085 });
          }
        }
      }
      continue;
    }

    // Blocos e plataformas de cobertura (altura 0.85 a 8 m): filete LED fino na borda superior e inferior
    if (sy <= 8.5) {
      const col = blockNeonCycle[blkIdx++ % blockNeonCycle.length];
      const cx = (b.min.x + b.max.x) / 2;
      const cz = (b.min.z + b.max.z) / 2;
      const topY = b.max.y - 0.04;
      stripByColor[col].push({ x: cx, y: topY, z: b.max.z + 0.025, sx: sx + 0.04, sy: 0.055, sz: 0.045 });
      stripByColor[col].push({ x: cx, y: topY, z: b.min.z - 0.025, sx: sx + 0.04, sy: 0.055, sz: 0.045 });
      stripByColor[col].push({ x: b.max.x + 0.025, y: topY, z: cz, sx: 0.045, sy: 0.055, sz: sz + 0.04 });
      stripByColor[col].push({ x: b.min.x - 0.025, y: topY, z: cz, sx: 0.045, sy: 0.055, sz: sz + 0.04 });
    }
  }

  // =========================================================================
  // 5. LETREIROS DE NEON EMISSIVOS + HALO DE GLOW NAS PAREDES
  // =========================================================================
  const neonSigns = isTreino
    ? [
        { text: 'SUBSOLO', color: ESTETICA_PALETTE.pink, x: 0, y: 8.2, z: innerMaxZ - 0.12, ry: Math.PI },
        { text: 'ZONA UV', color: ESTETICA_PALETTE.cyan, x: innerMaxX - 0.12, y: 8.2, z: 25, ry: -Math.PI / 2 },
        { text: 'CORRE!', color: ESTETICA_PALETTE.pink, x: 55.12, y: 9.8, z: 12, ry: Math.PI / 2 },
        { text: 'SAIDA', color: ESTETICA_PALETTE.amber, x: innerMinX + 0.12, y: 8.2, z: -25, ry: Math.PI / 2 },
        { text: 'LUZ NEGRA', color: ESTETICA_PALETTE.cyan, x: -55.12, y: 10.2, z: -24, ry: -Math.PI / 2 },
        { text: 'NIVEL -2', color: ESTETICA_PALETTE.lime, x: 0, y: 8.2, z: innerMinZ + 0.12, ry: 0 },
        { text: 'ARENA UV', color: ESTETICA_PALETTE.pink, x: 40, y: 8.5, z: innerMinZ + 0.12, ry: 0 },
      ]
    : [
        { text: 'SUBSOLO', color: ESTETICA_PALETTE.pink, x: 0, y: 12.7, z: innerMinZ + 0.12, ry: 0 },
        { text: 'LUZ NEGRA', color: ESTETICA_PALETTE.cyan, x: -16, y: 11.4, z: innerMinZ + 0.12, ry: 0 },
        { text: 'CORRE!', color: ESTETICA_PALETTE.lime, x: 16, y: 11.4, z: innerMinZ + 0.12, ry: 0 },
        { text: 'ZONA UV', color: ESTETICA_PALETTE.cyan, x: innerMaxX - 0.12, y: 9.8, z: -4, ry: -Math.PI / 2 },
        { text: 'SAIDA', color: ESTETICA_PALETTE.amber, x: innerMinX + 0.12, y: 9.8, z: 6, ry: Math.PI / 2 },
        { text: 'PERIGO', color: ESTETICA_PALETTE.pink, x: innerMaxX - 0.12, y: 9.8, z: 14, ry: -Math.PI / 2 },
      ];
  const signGeom = new THREE.PlaneGeometry(4.4, 1.38);
  const frameGeom = new THREE.BoxGeometry(4.6, 1.56, 0.16);
  const signGlowGeom = new THREE.PlaneGeometry(9.2, 4.4);
  // Textura radial suave compartilhada para o glow dos letreiros neon
  let signGlowTex = null;
  if (typeof document !== 'undefined') {
    const gc = document.createElement('canvas');
    gc.width = 64;
    gc.height = 64;
    const gctx = gc.getContext('2d');
    const rg = gctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    rg.addColorStop(0, 'rgba(255,255,255,0.85)');
    rg.addColorStop(0.45, 'rgba(255,255,255,0.28)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    gctx.fillStyle = rg;
    gctx.fillRect(0, 0, 64, 64);
    signGlowTex = new THREE.CanvasTexture(gc);
    signGlowTex.colorSpace = THREE.SRGBColorSpace;
  }
  for (let i = 0; i < neonSigns.length; i++) {
    const s = neonSigns[i];
    const holder = new THREE.Group();
    holder.position.set(s.x, s.y, s.z);
    holder.rotation.y = s.ry;
    const frame = new THREE.Mesh(frameGeom, steelMat);
    const face = new THREE.Mesh(signGeom, createNeonSignMaterial(s.text, s.color, 950 + i * 19));
    face.position.z = 0.09;
    holder.add(frame, face);
    if (signGlowTex) {
      const glowMat = new THREE.MeshBasicMaterial({
        map: signGlowTex,
        color: s.color,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const glow = new THREE.Mesh(signGlowGeom, glowMat);
      glow.position.z = 0.14;
      holder.add(glow);
    }
    group.add(holder);
  }

  // =========================================================================
  // 6. MONTA TODOS OS InstancedMesh COMPARTILHADOS
  // =========================================================================
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 10);

  const batches = [
    makeInstanced(unitBox, beamMat, beamBoxes),
    makeInstanced(unitBox, steelMat, fixtureBoxes),
    makeInstanced(unitCyl, pipeMat, pipeCyls),
    makeInstanced(unitCyl, beamMat, pipeRings),
    makeInstanced(unitBox, concreteTrimMat, columnBoxes),
    makeInstanced(unitBox, concreteTrimMat, baseboardBoxes),
    makeInstanced(unitBox, steelMat, doorFrameBoxes),
    makeInstanced(unitBox, doorPanelMat, doorPanelBoxes),
    makeInstanced(unitBox, steelMat, windowBars),
    makeInstanced(unitBox, glassPaneMat, windowPanes),
    makeInstanced(unitBox, crateMat, crateBoxes),
    makeInstanced(unitCyl, barrelMat, barrelCyls),
    makeInstanced(unitBox, concreteTrimMat, rubbleBoxes),
    makeInstanced(unitCyl, extinguisherMat, extCyls),
    makeInstanced(unitBox, steelMat, benchBoxes),
  ];

  for (const col of Object.keys(ledByColor)) {
    const list = ledByColor[col];
    if (list.length) {
      batches.push(makeInstanced(unitCyl, ledMats[col], list));
      // Halo interno brilhante + aura externa suave (glow cyberpunk em 60 FPS)
      const haloList = list.map((t) => ({ ...t, sx: t.sx * 2.4, sz: t.sz * 2.4 }));
      const outerList = list.map((t) => ({ ...t, sx: t.sx * 4.4, sz: t.sz * 4.4 }));
      batches.push(makeInstanced(unitCyl, haloMats[col], haloList));
      batches.push(makeInstanced(unitCyl, outerHaloMats[col], outerList));
    }
    const strips = stripByColor[col];
    if (strips.length) {
      batches.push(makeInstanced(unitBox, ledMats[col], strips));
      const stripHalo = strips.map((t) => ({
        ...t,
        sx: t.sx + 0.06,
        sy: t.sy * 2.6,
        sz: t.sz + 0.06,
      }));
      batches.push(makeInstanced(unitBox, haloMats[col], stripHalo));
    }
  }

  for (const m of batches) {
    if (m) group.add(m);
  }

  return group;
}
