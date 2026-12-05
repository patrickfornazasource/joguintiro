// Desenha um mapa (shared/maps) com materiais de subsolo (F5-04: tijolo, concreto e metal escuro
// com pichação procedural à mão da F5-02), frases pintadas nos degraus (F5-03) e marcação
// fluorescente consistente nas superfícies de movimento (ESTETICA.md). Só visual: não muda física.
import * as THREE from 'three';
import { BOX_TYPES as T, railSegment } from '../../shared/maps/format.js';
import { createSubsoloMaterials } from './subsoloMaterials.js';

/**
 * Contorno dos blocos de Tinta UV apagados com ?ver-uv=1 (F4-07): luz ambiente UV da
 * docs/ESTETICA.md, fraco, só para quem monta o mapa.
 */
const UV_OUTLINE = { color: 0x5b1cff, opacity: 0.45 };

/** Espessura da barra do corrimão inclinado (m). */
const RAIL_BAR = 0.12;

/** Altura da faixa fluorescente de corrida na parede (m). */
const STRIPE_HEIGHT = 0.15;

/** Tamanho de repetição de textura em metros (evita esticar tijolo/pichação em paredes grandes). */
const WALL_TILE_M = 4.6;
const FLOOR_TILE_M = 4.0;

/**
 * Cria uma BoxGeometry com UVs proporcionais às medidas reais em metros, para tijolos e pichações
 * manterem a mesma escala tanto numa parede de 60 m quanto num bloco de 2 m.
 */
function createWorldBoxGeometry(sx, sy, sz, tileU = WALL_TILE_M, tileV = WALL_TILE_M) {
  const geom = new THREE.BoxGeometry(sx, sy, sz);
  const uv = geom.attributes.uv;
  // Ordem das 6 faces do BoxGeometry no Three.js: +x, -x, +y, -y, +z, -z (4 vértices por face)
  const faceDims = [
    [sz / tileU, sy / tileV], // +x
    [sz / tileU, sy / tileV], // -x
    [sx / FLOOR_TILE_M, sz / FLOOR_TILE_M], // +y (topo)
    [sx / FLOOR_TILE_M, sz / FLOOR_TILE_M], // -y (base)
    [sx / tileU, sy / tileV], // +z
    [sx / tileU, sy / tileV], // -z
  ];
  for (let face = 0; face < 6; face++) {
    const [su, sv] = faceDims[face];
    const base = face * 4;
    for (let v = 0; v < 4; v++) {
      uv.setXY(base + v, uv.getX(base + v) * su, uv.getY(base + v) * sv);
    }
  }
  uv.needsUpdate = true;
  return geom;
}

/**
 * Detecta automaticamente os degraus de escadas sólidas no mapa (sem mexer em shared/maps)
 * para aplicar as frases pintadas à mão nos espelhos dos degraus (F5-03).
 */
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
  const used = new Set();

  // Agrupa degraus consecutivos em Z (mesmo min.x e max.x) e em X (mesmo min.z e max.z)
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
      // Ordena pela coordenada ao longo da escada
      list.sort((a, b) => (axis === 'z' ? a.b.min.z - b.b.min.z : a.b.min.x - b.b.min.x));

      // Quebra em sequências contíguas de degraus que sobem ou descem regularmente
      let run = [list[0]];
      const flushRun = (seq) => {
        if (seq.length < 3) return;
        const risingPositive = seq[seq.length - 1].sy > seq[0].sy;
        const ordered = risingPositive ? seq : [...seq].reverse();
        for (let idx = 0; idx < ordered.length; idx++) {
          const cur = ordered[idx];
          if (used.has(cur.i)) continue;
          const prevH = idx > 0 ? ordered[idx - 1].sy : 0;
          const rise = cur.sy - prevH;
          if (rise < 0.14 || rise > 0.6) continue;
          used.add(cur.i);
          const cx = (cur.b.min.x + cur.b.max.x) / 2;
          const cz = (cur.b.min.z + cur.b.max.z) / 2;
          const cy = cur.b.max.y - rise * 0.5;
          // Se sobe em +z, o espelho olha para -z (rotY = Math.PI). Se sobe em -z, olha para +z (rotY = 0).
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

  return risers;
}

/** Cria um plano de espelho de degrau mapeado para uma faixa específica do atlas de frases. */
function createRiserGeometry(width, height, phraseIndex, phraseCount) {
  const geom = new THREE.PlaneGeometry(Math.max(0.4, width - 0.08), Math.max(0.1, height * 0.92));
  const uv = geom.attributes.uv;
  // No CanvasTexture (flipY = true), a linha 0 (topo do canvas) fica em v de (1 - 1/N) até 1.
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
 * Cria um grupo com as malhas do mapa.
 * Blocos de Tinta UV apagados não aparecem; com `showUv` (?ver-uv=1) aparecem só como contorno roxo.
 * @param {{ id?: string, boxes: Array }} map
 * @param {{ showUv?: boolean }} [opts]
 * @returns {THREE.Group}
 */
export function createMapMeshes(map, { showUv = false } = {}) {
  const group = new THREE.Group();
  group.name = `mapa:${map.id}`;

  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const unitEdges = new THREE.EdgesGeometry(unitBox);
  const mats = createSubsoloMaterials(map.id ?? 'sandbox');

  let uvLine = null;
  let solidVariant = 0;

  for (const b of map.boxes) {
    if (b.type === T.UV) {
      // Tinta UV: o desenho aceso é a F4-02. Apagada, só o contorno de quem monta o mapa.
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
      // Corrimão inclinado: barra de metal escuro + faixa laranja fluorescente no topo (marca de movimento).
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

    if (b.type === T.WALLRUN) {
      meshMat = mats.concreteBoxMats[solidVariant++ % mats.concreteBoxMats.length];
      edgeMat = mats.edgeWallrun;
    } else if (b.type === T.PAD) {
      meshMat = mats.darkMetal;
      edgeMat = mats.edgePad;
    } else if (b.type === T.RAIL) {
      meshMat = mats.darkMetal;
      edgeMat = mats.edgeRail;
    } else {
      // T.SOLID: chão fica em concreto limpo; paredes altas em tijolo pichado; blocos/plataformas em concreto pichado.
      const isFloor = b.max.y <= 0.05 && sx * sz >= 16;
      const isTallWall = sy >= 3.5;
      if (isFloor) {
        meshMat = mats.floorConcrete;
      } else if (isTallWall) {
        meshMat = mats.brickBoxMats[solidVariant++ % mats.brickBoxMats.length];
      } else {
        meshMat = mats.concreteBoxMats[solidVariant++ % mats.concreteBoxMats.length];
      }
    }

    const tileM = sy >= 10 ? 7.8 : WALL_TILE_M;
    const geom = createWorldBoxGeometry(sx, sy, sz, tileM, tileM);
    const mesh = new THREE.Mesh(geom, meshMat);
    mesh.position.copy(center);
    mesh.userData.boxType = b.type;
    group.add(mesh);

    const outline = new THREE.LineSegments(unitEdges, edgeMat);
    outline.position.copy(center);
    outline.scale.set(sx, sy, sz);
    group.add(outline);

    // Marcações fluorescentes consistentes de superfícies de movimento (ESTETICA.md)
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
      // Borda fluorescente verde-limão no topo da plataforma de salto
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

  // F5-03: frases pintadas à mão nos espelhos dos degraus das escadas detectadas
  const risers = detectStairRisers(map.boxes);
  for (const r of risers) {
    const riserMesh = new THREE.Mesh(
      createRiserGeometry(r.width, r.rise, r.stepIndex, mats.stairPhraseCount),
      mats.stairRiserMaterial,
    );
    riserMesh.position.set(r.x, r.y, r.z);
    riserMesh.rotation.y = r.rotY;
    group.add(riserMesh);
  }

  return group;
}
