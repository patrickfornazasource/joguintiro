// Desenha um mapa (shared/maps) com materiais de subsolo e texturas ÚNICAS por parede/trecho
// (ETAPA A: zero repetição de azulejo nas paredes, 6 camadas, 48 peças à mão, orçamento < 80 MB),
// frases pintadas nos degraus (F5-03) e marcação fluorescente consistente nas superfícies de movimento.
// Só visual: não altera colisão nem shared/maps.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BOX_TYPES as T, railSegment } from '../../shared/maps/format.js';
import { createSubsoloMaterials, planWallResolutions, hashKey } from './subsoloMaterials.js';
import { applyWorldMacroVertexColors } from './subsoloPbr.js';
import { createSubsoloProps } from './subsoloProps.js';
import { createIllustratedGraffitiLayer } from './illustratedGraffiti.js';
import { createFloorDetails } from './subsoloFloorDetails.js';
import { classifyCoverBlocks, createCoverDressing } from './coverDressing.js';

/** Recuo (m) das pecas ilustradas nos blocos de cobertura: ficam pintadas sobre a chapa/tabua. */
const COVER_PIECE_INSET = 0.07;

/** Mescla uma lista de BufferGeometries ja transformadas em coordenadas de mundo e libera as temporarias. */
function mergeWorldGeoms(geoms) {
  if (!geoms.length) return null;
  const norm = geoms.map((g) => (g.index ? g.toNonIndexed() : g));
  const merged = mergeGeometries(norm, false);
  for (const g of geoms) g.dispose();
  for (let i = 0; i < norm.length; i++) {
    if (norm[i] !== geoms[i]) norm[i].dispose();
  }
  return merged;
}

/** Contorno dos blocos de Tinta UV apagados com ?ver-uv=1 (F4-07). */
const UV_OUTLINE = { color: 0x5b1cff, opacity: 0.45 };

/** Espessura da barra do corrimão inclinado (m). */
const RAIL_BAR = 0.12;

/** Altura da faixa fluorescente de corrida na parede (m). */
const STRIPE_HEIGHT = 0.15;

/** Largura máxima (m) de um único painel contínuo de parede antes de virar seções únicas vizinhas. */
const MAX_SECTION_W = 20;

/** Escala real da malha de 2x2 placas de concreto PBR do piso (3.25 m por placa -> 6.5 m por ciclo). */
const FLOOR_TILE_M = 6.5;

/** Escala metrica real dos materiais PBR base nas paredes (tijolo 3.0 m/ciclo, concreto 3.8 m/ciclo). */
const WALL_BRICK_TILE_M = 3.0;
const WALL_CONCRETE_TILE_M = 3.8;

/**
 * Cria PlaneGeometry de parede com uv0 [0..1] (pichacao unica) e uv1 em metros (PBR 2048/1024 nitido).
 * Quando subdivide=true, gera malha leve subdividida com vertexColors em mundo para evitar repeticao.
 */
function createWallPanelGeometry(widthM, heightM, tileM, offsetU = 0, offsetV = 0, {
  subdivide = false,
  worldOffset = [0, 0, 0],
  rotY = 0,
} = {}) {
  const segX = subdivide ? Math.max(2, Math.min(12, Math.round(widthM / 2.2))) : 1;
  const segY = subdivide ? Math.max(2, Math.min(8, Math.round(heightM / 2.2))) : 1;
  const geom = new THREE.PlaneGeometry(widthM, heightM, segX, segY);
  const uv = geom.attributes.uv;
  const arr = new Float32Array(uv.count * 2);
  const su = widthM / tileM;
  const sv = heightM / tileM;
  for (let i = 0; i < uv.count; i++) {
    arr[i * 2] = offsetU + uv.getX(i) * su;
    arr[i * 2 + 1] = offsetV + uv.getY(i) * sv;
  }
  geom.setAttribute('uv1', new THREE.BufferAttribute(arr, 2));
  if (subdivide) {
    applyWorldMacroVertexColors(geom, { worldOffset, rotY, strength: 0.24, floorAo: true });
  }
  return geom;
}

/** Deslocamento visual minúsculo (m) para o painel da face ficar limpo sobre a caixa base sem z-fighting. */
const PANEL_EPS = 0.014;

/** Cria uma BoxGeometry com UVs metricos PBR e vertexColors anti-repeticao no topo/chao. */
function createFloorBoxGeometry(sx, sy, sz, center = null, isFloor = false) {
  const segX = isFloor ? Math.max(2, Math.min(20, Math.round(sx / 4.0))) : 1;
  const segZ = isFloor ? Math.max(2, Math.min(20, Math.round(sz / 4.0))) : 1;
  const geom = new THREE.BoxGeometry(sx, sy, sz, segX, 1, segZ);
  const pos = geom.attributes.position;
  const norm = geom.attributes.normal;
  const uv = geom.attributes.uv;
  const cx = center ? center.x : 0;
  const cy = center ? center.y : 0;
  const cz = center ? center.z : 0;
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const px = pos.getX(i) + cx;
    const py = pos.getY(i) + cy;
    const pz = pos.getZ(i) + cz;
    if (ny > 0.5) {
      // Mapeamento em metros reais de mundo para placas continuas sem costura entre caixas vizinhas
      uv.setXY(i, px / FLOOR_TILE_M, pz / FLOOR_TILE_M);
    } else if (nx > 0.5) {
      uv.setXY(i, pz / FLOOR_TILE_M, py / FLOOR_TILE_M);
    } else {
      uv.setXY(i, px / FLOOR_TILE_M, py / FLOOR_TILE_M);
    }
  }
  uv.needsUpdate = true;
  applyWorldMacroVertexColors(geom, {
    worldOffset: [cx, cy, cz],
    strength: isFloor ? 0.22 : 0.12,
    floorAo: false,
  });
  return geom;
}

/** Detecta automaticamente escadas sólidas no mapa para aplicar frases nos degraus (F5-03). */
function detectStairRisers(boxes) {
  const eps = 0.03;
  const approx = (a, b) => Math.abs(a - b) <= eps;
  const candidates = [];
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (b.type !== T.SOLID) continue;
    if (!approx(b.min.y, 0)) continue;
    const sx = b.max.x - b.min.x;
    const sy = b.max.y - b.min.y;
    const sz = b.max.z - b.min.z;
    if (sy < 0.12 || sy > 12) continue;
    const isZStep = sz >= 0.3 && sz <= 0.85 && sx >= 1.8;
    const isXStep = sx >= 0.3 && sx <= 0.85 && sz >= 1.8;
    if (isZStep || isXStep) candidates.push({ i, b, sx, sy, sz, isZStep, isXStep });
  }

  const risers = [];
  const stairBoxIndices = new Set();

  for (const axis of ['z', 'x']) {
    const groups = new Map();
    for (const c of candidates) {
      if (axis === 'z' && !c.isZStep) continue;
      if (axis === 'x' && !c.isXStep) continue;
      const key = axis === 'z'
        ? `${c.b.min.x.toFixed(2)}:${c.b.max.x.toFixed(2)}`
        : `${c.b.min.z.toFixed(2)}:${c.b.max.z.toFixed(2)}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(c);
    }

    for (const list of groups.values()) {
      if (list.length < 3) continue;
      list.sort((a, b) => (axis === 'z' ? a.b.min.z - b.b.min.z : a.b.min.x - b.b.min.x));

      let run = [list[0]];
      const flushRun = (seq) => {
        if (seq.length < 3) return;
        const risingPositive = seq[seq.length - 1].sy > seq[0].sy;
        const ordered = risingPositive ? seq : [...seq].reverse();
        for (let idx = 0; idx < ordered.length; idx++) {
          const cur = ordered[idx];
          if (stairBoxIndices.has(cur.i)) continue;
          const prevH = idx > 0 ? ordered[idx - 1].sy : 0;
          const rise = cur.sy - prevH;
          if (rise < 0.14 || rise > 0.6) continue;
          stairBoxIndices.add(cur.i);
          const cx = (cur.b.min.x + cur.b.max.x) / 2;
          const cz = (cur.b.min.z + cur.b.max.z) / 2;
          const cy = cur.b.max.y - rise * 0.5;
          let x = cx;
          let z = cz;
          let rotY = 0;
          let width = cur.sx;
          if (axis === 'z') {
            if (risingPositive) {
              z = cur.b.min.z - 0.008;
              rotY = Math.PI;
            } else {
              z = cur.b.max.z + 0.008;
              rotY = 0;
            }
          } else {
            width = cur.sz;
            if (risingPositive) {
              x = cur.b.min.x - 0.008;
              rotY = -Math.PI / 2;
            } else {
              x = cur.b.max.x + 0.008;
              rotY = Math.PI / 2;
            }
          }
          risers.push({ x, y: cy, z, rotY, width, rise, stepIndex: idx });
        }
      };

      for (let k = 1; k < list.length; k++) {
        const prev = list[k - 1];
        const cur = list[k];
        const touching = axis === 'z' ? approx(prev.b.max.z, cur.b.min.z) : approx(prev.b.max.x, cur.b.min.x);
        const dh = Math.abs(cur.sy - prev.sy);
        if (touching && dh >= 0.14 && dh <= 0.6) {
          run.push(cur);
        } else {
          flushRun(run);
          run = [cur];
        }
      }
      flushRun(run);
    }
  }

  return { risers, stairBoxIndices };
}

function createRiserGeometry(width, height, phraseIndex, phraseCount) {
  const geom = new THREE.PlaneGeometry(Math.max(0.4, width - 0.08), Math.max(0.1, height * 0.92));
  const uv = geom.attributes.uv;
  const row = phraseIndex % phraseCount;
  const vTop = 1 - row / phraseCount;
  const vBot = 1 - (row + 1) / phraseCount;
  for (let i = 0; i < uv.count; i++) {
    const v = uv.getY(i);
    uv.setY(i, v > 0.5 ? vTop : vBot);
  }
  uv.needsUpdate = true;
  return geom;
}

/**
 * Calcula os limites horizontais do mapa (para pular faces externas voltadas para fora do mapa,
 * economizando memória e concentrando resolução nas faces que o jogador vê de verdade).
 */
function computeMapBounds(boxes) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const b of boxes) {
    if (b.type === T.UV) continue;
    if (b.min.x < minX) minX = b.min.x;
    if (b.max.x > maxX) maxX = b.max.x;
    if (b.min.z < minZ) minZ = b.min.z;
    if (b.max.z > maxZ) maxZ = b.max.z;
  }
  return { minX, maxX, minZ, maxZ };
}

/**
 * Coleta todos os painéis verticais visíveis de parede do mapa, quebrando paredes longas em
 * trechos únicos de até MAX_SECTION_W metros (nunca repetindo textura lado a lado).
 */
export function collectWallPanels(boxes, stairBoxIndices = new Set()) {
  const bounds = computeMapBounds(boxes);
  const panels = [];
  const edgeTol = 1.5;

  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (b.type !== T.SOLID && b.type !== T.WALLRUN) continue;
    if (stairBoxIndices.has(i)) continue;

    const sx = b.max.x - b.min.x;
    const sy = b.max.y - b.min.y;
    const sz = b.max.z - b.min.z;
    const isFloor = b.type === T.SOLID && b.max.y <= 0.05 && sx * sz >= 16;
    if (isFloor || sy < 0.6) continue;

    // Recorta apenas a faixa vertical visível (no Treino as paredes descem até y = -40 m no fosso)
    const visMinY = Math.max(b.min.y, -2);
    const visMaxY = b.max.y;
    const visH = visMaxY - visMinY;
    if (visH < 0.6) continue;
    const cy = (visMinY + visMaxY) / 2;

    const materialKind = b.type === T.SOLID && visH >= 3.5 ? 'brick' : 'concrete';

    // Faces verticais (+z, -z, +x, -x), pulando faces que dão para fora do mapa ou muito finas (< 0.8 m)
    const faces = [
      { dir: '+z', span: sx, thick: sz, outOfBounds: b.max.z >= bounds.maxZ - edgeTol },
      { dir: '-z', span: sx, thick: sz, outOfBounds: b.min.z <= bounds.minZ + edgeTol },
      { dir: '+x', span: sz, thick: sx, outOfBounds: b.max.x >= bounds.maxX - edgeTol },
      { dir: '-x', span: sz, thick: sx, outOfBounds: b.min.x <= bounds.minX + edgeTol },
    ];

    for (const f of faces) {
      if (f.outOfBounds) continue;
      // Em paredes finas de corrida (espessura 0,5 m), não desperdiça textura nas quinas de 0,5 m
      if (f.span < 1.2) continue;

      const sections = Math.max(1, Math.ceil(f.span / MAX_SECTION_W));
      const secW = f.span / sections;

      for (let s = 0; s < sections; s++) {
        let px;
        let pz;
        let rotY;
        if (f.dir === '+z' || f.dir === '-z') {
          px = b.min.x + (s + 0.5) * secW;
          pz = f.dir === '+z' ? b.max.z + PANEL_EPS : b.min.z - PANEL_EPS;
          rotY = f.dir === '+z' ? 0 : Math.PI;
        } else {
          pz = b.min.z + (s + 0.5) * secW;
          px = f.dir === '+x' ? b.max.x + PANEL_EPS : b.min.x - PANEL_EPS;
          rotY = f.dir === '+x' ? Math.PI / 2 : -Math.PI / 2;
        }

        const key = `${f.dir}|${px.toFixed(1)},${cy.toFixed(1)},${pz.toFixed(1)}|${secW.toFixed(1)}x${visH.toFixed(1)}`;
        panels.push({
          key,
          wallGroupKey: `${i}:${f.dir}`,
          sectionIndex: s,
          x: px,
          y: cy,
          z: pz,
          rotY,
          widthM: secW,
          heightM: visH,
          materialKind,
        });
      }
    }
  }

  return panels;
}

/**
 * Cria um grupo com as malhas do mapa.
 * Blocos de Tinta UV apagados não aparecem; com `showUv` (?ver-uv=1) aparecem só como contorno roxo.
 * @param {{ id?: string, boxes: Array }} map
 * @param {{ showUv?: boolean, quality?: 'baixa'|'media'|'alta' }} [opts]
 * @returns {THREE.Group}
 */
export function createMapMeshes(map, { showUv = false, quality = null } = {}) {
  const group = new THREE.Group();
  group.name = `mapa:${map.id}`;

  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const unitEdges = new THREE.EdgesGeometry(unitBox);
  const mats = createSubsoloMaterials(map.id ?? 'sandbox', { quality });
  const { risers, stairBoxIndices } = detectStairRisers(map.boxes);
  // Blocos de cobertura que viram conteineres e caixotes (so visual, dentro do volume do colisor)
  const cover = classifyCoverBlocks(map.boxes, stairBoxIndices);
  const paintByBox = new Map();

  let uvLine = null;
  const edgePositionsByMat = new Map();
  const baseEdgePos = unitEdges.attributes.position;
  const pushBoxEdges = (edgeMat, cx, cy, cz, sx, sy, sz) => {
    let arr = edgePositionsByMat.get(edgeMat);
    if (!arr) {
      arr = [];
      edgePositionsByMat.set(edgeMat, arr);
    }
    for (let v = 0; v < baseEdgePos.count; v++) {
      arr.push(
        baseEdgePos.getX(v) * sx + cx,
        baseEdgePos.getY(v) * sy + cy,
        baseEdgePos.getZ(v) * sz + cz,
      );
    }
  };

  // 1. Caixas estruturais base (chão limpo, topos limpos, metal escuro em pads/corrimãos, marcações de movimento)
  for (let i = 0; i < map.boxes.length; i++) {
    const b = map.boxes[i];
    if (b.type === T.UV) {
      if (!showUv) continue;
      uvLine ??= new THREE.LineBasicMaterial({ color: UV_OUTLINE.color, transparent: true, opacity: UV_OUTLINE.opacity });
      const outline = new THREE.LineSegments(unitEdges, uvLine);
      outline.position.set((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2);
      outline.scale.set(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z);
      outline.userData.boxType = b.type;
      group.add(outline);
      continue;
    }

    if (b.type === T.RAIL && b.from && b.to) {
      const seg = railSegment(b);
      const a = new THREE.Vector3(seg.from.x, seg.from.y, seg.from.z);
      const c = new THREE.Vector3(seg.to.x, seg.to.y, seg.to.z);
      const dir = c.clone().sub(a);
      const len = dir.length();
      const mid = a.clone().add(c).multiplyScalar(0.5);
      const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.clone().normalize());

      const bar = new THREE.Mesh(unitBox, mats.darkMetal);
      bar.position.copy(mid);
      bar.quaternion.copy(quat);
      bar.scale.set(RAIL_BAR, RAIL_BAR, len);
      bar.userData.boxType = b.type;
      group.add(bar);

      const stripe = new THREE.Mesh(unitBox, mats.railTape);
      stripe.position.copy(mid).add(new THREE.Vector3(0, RAIL_BAR * 0.52, 0));
      stripe.quaternion.copy(quat);
      stripe.scale.set(RAIL_BAR * 0.65, 0.025, len * 0.995);
      group.add(stripe);
      continue;
    }

    if (cover.has(i)) continue; // desenhado em createCoverDressing

    const sx = b.max.x - b.min.x;
    const sy = b.max.y - b.min.y;
    const sz = b.max.z - b.min.z;
    const center = new THREE.Vector3(
      (b.min.x + b.max.x) / 2,
      (b.min.y + b.max.y) / 2,
      (b.min.z + b.max.z) / 2,
    );

    let meshMat;
    let edgeMat = mats.edgeSolid;
    let isFloorBox = false;
    if (b.type === T.WALLRUN) {
      meshMat = [mats.baseConcrete, mats.baseConcrete, mats.floorConcrete, mats.baseConcrete, mats.baseConcrete, mats.baseConcrete];
      edgeMat = mats.edgeWallrun;
    } else if (b.type === T.PAD) {
      meshMat = mats.darkMetal;
      edgeMat = mats.edgePad;
    } else if (b.type === T.RAIL) {
      meshMat = mats.darkMetal;
      edgeMat = mats.edgeRail;
    } else {
      isFloorBox = b.max.y <= 0.05 && sx * sz >= 16;
      meshMat = isFloorBox
        ? mats.floorConcrete
        : [mats.baseConcrete, mats.baseConcrete, mats.floorConcrete, mats.baseConcrete, mats.baseConcrete, mats.baseConcrete];
    }

    const mesh = new THREE.Mesh(createFloorBoxGeometry(sx, sy, sz, center, isFloorBox), meshMat);
    mesh.position.copy(center);
    mesh.userData.boxType = b.type;
    group.add(mesh);

    pushBoxEdges(edgeMat, center.x, center.y, center.z, sx, sy, sz);

    if (b.type === T.WALLRUN) {
      const topStripe = new THREE.Mesh(unitBox, mats.wallrunTape);
      topStripe.position.set(center.x, b.max.y - STRIPE_HEIGHT / 2, center.z);
      topStripe.scale.set(sx + 0.04, STRIPE_HEIGHT, sz + 0.04);
      group.add(topStripe);

      const botStripe = new THREE.Mesh(unitBox, mats.wallrunTape);
      botStripe.position.set(center.x, b.min.y + STRIPE_HEIGHT * 0.45, center.z);
      botStripe.scale.set(sx + 0.04, STRIPE_HEIGHT * 0.65, sz + 0.04);
      group.add(botStripe);
    } else if (b.type === T.PAD) {
      const rim = new THREE.Mesh(unitBox, mats.padAccent);
      rim.position.set(center.x, b.max.y + 0.008, center.z);
      rim.scale.set(Math.max(0.2, sx - 0.18), 0.02, Math.max(0.2, sz - 0.18));
      group.add(rim);

      const core = new THREE.Mesh(unitBox, mats.darkMetal);
      core.position.set(center.x, b.max.y + 0.012, center.z);
      core.scale.set(Math.max(0.1, sx - 0.52), 0.02, Math.max(0.1, sz - 0.52));
      group.add(core);
    } else if (b.type === T.RAIL) {
      const railTop = new THREE.Mesh(unitBox, mats.railTape);
      railTop.position.set(center.x, b.max.y + 0.012, center.z);
      railTop.scale.set(sx + 0.01, 0.028, sz + 0.01);
      group.add(railTop);
    }
  }

  // Mescla todas as arestas de caixas por material (3-4 LineSegments em vez de ~81 objetos separados)
  for (const [edgeMat, coords] of edgePositionsByMat) {
    if (!coords.length) continue;
    const edgeGeom = new THREE.BufferGeometry();
    edgeGeom.setAttribute('position', new THREE.Float32BufferAttribute(coords, 3));
    group.add(new THREE.LineSegments(edgeGeom, edgeMat));
  }

  // 2. Paineis de parede mesclados (1 malha base de tijolo + 1 base de concreto + 4-6 malhas de atlas de pichacao)
  const wallPanels = collectWallPanels(map.boxes, stairBoxIndices);
  const budget = planWallResolutions(wallPanels, mats.quality);
  group.userData.textureBudget = {
    quality: budget.quality,
    basePbrSize: budget.basePbrSize,
    atlasCount: budget.atlasCount,
    atlasSize: budget.atlasSize,
    panelCount: budget.panelCount,
    pbrBaseMB: budget.pbrBaseMB,
    illustratedAndFloorMB: budget.illustratedAndFloorMB,
    wallGraffitiMB: budget.wallGraffitiMB,
    totalMB: budget.totalMB,
    budgetMB: budget.budgetMB,
    pxPerMeter: budget.pxPerMeter,
  };

  // Mescla todas as paredes por material: evita centenas de draw calls e centenas de CanvasTextures
  const prevAtlasByWall = new Map();
  const brickBaseGeoms = [];
  const concreteBaseGeoms = [];
  const overlayGeomsByAtlas = new Map();
  const panelMatrix = new THREE.Matrix4();
  const panelQuat = new THREE.Quaternion();
  const panelPos = new THREE.Vector3();
  const panelScale = new THREE.Vector3(1, 1, 1);
  const yAxis = new THREE.Vector3(0, 1, 0);

  for (const p of wallPanels) {
    const prevAtlasIndex = prevAtlasByWall.get(p.wallGroupKey) ?? -1;
    const atlas = mats.getUniqueWallMaterial({ key: p.key, prevAtlasIndex });
    prevAtlasByWall.set(p.wallGroupKey, atlas.index);

    const boxIndex = Number(p.wallGroupKey.split(':')[0]);
    if (cover.has(boxIndex)) {
      const h = hashKey(`${map.id}:${p.key}`);
      const cropW = p.widthM < 8 ? 0.58 + ((h >>> 2) % 25) * 0.01 : 0.86 + ((h >>> 2) % 14) * 0.01;
      const cropH = p.heightM < 5 ? 0.56 + ((h >>> 7) % 26) * 0.01 : 0.84 + ((h >>> 7) % 16) * 0.01;
      const uStart = ((h >>> 12) % 100) / 100 * (1 - cropW);
      const vStart = ((h >>> 19) % 100) / 100 * (1 - cropH);
      if (!paintByBox.has(boxIndex)) paintByBox.set(boxIndex, []);
      paintByBox.get(boxIndex).push({
        panel: p,
        atlasIndex: atlas.index,
        material: atlas.material,
        uvCrop: atlas.isOverlay ? { uStart, vStart, cropW, cropH } : null,
      });
      continue;
    }

    const tileM = p.materialKind === 'brick' ? WALL_BRICK_TILE_M : WALL_CONCRETE_TILE_M;
    const cosR = Math.cos(p.rotY);
    const sinR = Math.sin(p.rotY);
    const leftX = p.x - (p.widthM * 0.5) * cosR;
    const leftZ = p.z + (p.widthM * 0.5) * sinR;
    const horizOrigin = Math.abs(cosR) >= Math.abs(sinR) ? leftX * Math.sign(cosR) : -leftZ * Math.sign(sinR);
    const offU = horizOrigin / tileM;
    const offV = (p.y - p.heightM * 0.5) / tileM;

    panelQuat.setFromAxisAngle(yAxis, p.rotY);

    if (atlas.isOverlay) {
      // Camada 1: parede PBR compartilhada mesclada em 1 malha (tijolo) + 1 malha (concreto)
      const baseGeom = createWallPanelGeometry(p.widthM, p.heightM, tileM, offU, offV, {
        subdivide: true,
        worldOffset: [p.x, p.y, p.z],
        rotY: p.rotY,
      });
      panelPos.set(p.x, p.y, p.z);
      panelMatrix.compose(panelPos, panelQuat, panelScale);
      baseGeom.applyMatrix4(panelMatrix);
      if (p.materialKind === 'brick') brickBaseGeoms.push(baseGeom);
      else concreteBaseGeoms.push(baseGeom);

      // Camada 2: pichacao por atlas com recorte unico por painel (sem espelhar letras e sem repetir lado a lado)
      const graffGeom = createWallPanelGeometry(p.widthM, p.heightM, tileM, offU, offV, { subdivide: false });
      const h = hashKey(`${map.id}:${p.key}`);
      const cropW = p.widthM < 8 ? 0.58 + ((h >>> 2) % 25) * 0.01 : 0.86 + ((h >>> 2) % 14) * 0.01;
      const cropH = p.heightM < 5 ? 0.56 + ((h >>> 7) % 26) * 0.01 : 0.84 + ((h >>> 7) % 16) * 0.01;
      const uStart = ((h >>> 12) % 100) / 100 * (1 - cropW);
      const vStart = ((h >>> 19) % 100) / 100 * (1 - cropH);
      const uv0 = graffGeom.attributes.uv;
      for (let vi = 0; vi < uv0.count; vi++) {
        uv0.setXY(vi, uStart + uv0.getX(vi) * cropW, vStart + uv0.getY(vi) * cropH);
      }
      uv0.needsUpdate = true;

      const normalShift = 0.008;
      panelPos.set(p.x + sinR * normalShift, p.y, p.z + cosR * normalShift);
      panelMatrix.compose(panelPos, panelQuat, panelScale);
      graffGeom.applyMatrix4(panelMatrix);

      let list = overlayGeomsByAtlas.get(atlas.index);
      if (!list) {
        list = { material: atlas.material, geoms: [] };
        overlayGeomsByAtlas.set(atlas.index, list);
      }
      list.geoms.push(graffGeom);
    } else {
      const panelGeom = createWallPanelGeometry(p.widthM, p.heightM, tileM, offU, offV);
      panelPos.set(p.x, p.y, p.z);
      panelMatrix.compose(panelPos, panelQuat, panelScale);
      panelGeom.applyMatrix4(panelMatrix);
      let list = overlayGeomsByAtlas.get(atlas.index);
      if (!list) {
        list = { material: atlas.material, geoms: [] };
        overlayGeomsByAtlas.set(atlas.index, list);
      }
      list.geoms.push(panelGeom);
    }
  }

  const mergedBrick = mergeWorldGeoms(brickBaseGeoms);
  if (mergedBrick) {
    const m = new THREE.Mesh(mergedBrick, mats.wallBrickBase);
    m.name = 'paredesTijoloBase';
    group.add(m);
  }
  const mergedConcrete = mergeWorldGeoms(concreteBaseGeoms);
  if (mergedConcrete) {
    const m = new THREE.Mesh(mergedConcrete, mats.wallConcreteBase);
    m.name = 'paredesConcretoBase';
    group.add(m);
  }
  for (const [idx, entry] of overlayGeomsByAtlas) {
    const mergedOverlay = mergeWorldGeoms(entry.geoms);
    if (mergedOverlay) {
      const m = new THREE.Mesh(mergedOverlay, entry.material);
      m.name = `paredesPichacaoAtlas:${idx}`;
      group.add(m);
    }
  }

  // 3. Pichacao ilustrada limpa (24 pecas WebP em InstancedMesh)
  const illustratedPanels = wallPanels.map((p) => {
    if (!cover.has(Number(p.wallGroupKey.split(':')[0]))) return p;
    return { ...p, x: p.x - Math.sin(p.rotY) * COVER_PIECE_INSET, z: p.z - Math.cos(p.rotY) * COVER_PIECE_INSET };
  });
  group.add(createIllustratedGraffitiLayer(map.id ?? 'sandbox', illustratedPanels, mats.quality));

  // 3b. Conteineres e caixotes nos blocos de cobertura (so visual, dentro do volume do colisor)
  group.add(createCoverDressing(map.boxes, cover, { pbr: mats.pbr, paintByBox, mapId: map.id ?? 'sandbox' }));

  // 4. Frases pintadas a mao nos degraus das escadas detectadas (mescladas em 1 unica malha)
  const riserGeoms = [];
  for (const r of risers) {
    const rg = createRiserGeometry(r.width, r.rise, r.stepIndex, mats.stairPhraseCount);
    panelQuat.setFromAxisAngle(yAxis, r.rotY);
    panelPos.set(r.x, r.y, r.z);
    panelMatrix.compose(panelPos, panelQuat, panelScale);
    rg.applyMatrix4(panelMatrix);
    riserGeoms.push(rg);
  }
  const mergedRisers = mergeWorldGeoms(riserGeoms);
  if (mergedRisers) {
    const riserMesh = new THREE.Mesh(mergedRisers, mats.stairRiserMaterial);
    riserMesh.name = 'escadaFrases';
    group.add(riserMesh);
  }

  // 5. Modelagem 3D arquitetonica leve, teto com vigas/canos/LEDs e detalhes nao repetitivos do piso
  group.add(createSubsoloProps(map, mats));
  group.add(createFloorDetails(map, { quality: mats.quality }));

  return group;
}
