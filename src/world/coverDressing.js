// Blocos de cobertura com cara de objeto industrial real (só visual, colisão intacta):
// - blocos grandes viram CONTÊINERES de carga (chapa corrugada com nervuras reais alinhadas ao
//   normal map, colunas, longarinas, quinas fundidas, portas com travas, ferrugem e numeração gasta);
// - blocos pequenos e médios viram CAIXOTES industriais (cantoneiras de aço, tábuas, cintas).
// Tudo fica DENTRO do volume do colisor de cada bloco (nada passa da caixa de shared/maps).
// Só MeshStandardMaterial (sem ShaderMaterial nem onBeforeCompile: pronto para WebGPU).
// Geometrias mescladas por material (poucas chamadas de desenho), feitas uma vez ao montar o mapa.
import * as THREE from 'three';
import { BOX_TYPES as T } from '../../shared/maps/format.js';

/** Passo real da chapa corrugada de contêiner (m): 8 nervuras por ciclo de 2,2 m do normal map CC0. */
const RIB_PITCH = 0.275;
/** Ciclo da textura da chapa (m) e fase da crista no normal map (fração do passo). */
const SHEET_TILE_M = 2.2;
const RIB_PHASE = 0.399;
/** Profundidades medidas para dentro da face do colisor (m). */
const CREST = 0.03;
const VALLEY = 0.065;
const POST = 0.16; // coluna e longarina
const WOOD_TILE_M = 2.0;
const IRON_TILE_M = 1.1;
/** Folga da pichação sobre a superfície pintada (m). */
const PAINT_LIFT = 0.004;

const CODES = [
  ['LNGU 418207 3', '22G1'],
  ['SBSU 730415 8', '45G1'],
  ['LNGU 205966 1', '22G1'],
  ['NGRU 664120 5', '42G1'],
];

function hash3(x, y, z) {
  let h = Math.imul(Math.round(x * 10) | 0, 73856093) ^ Math.imul(Math.round(y * 10) | 0, 19349663) ^ Math.imul(Math.round(z * 10) | 0, 83492791);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Acumula triângulos de um material em coordenadas de mundo. */
class Builder {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.uv = [];
  }

  tri(a, b, c, n, ua, ub, uc) {
    this.pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    for (let i = 0; i < 3; i++) this.nor.push(n.x, n.y, n.z);
    this.uv.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
  }

  /** Quadrilátero p0..p3 no sentido anti-horário visto de fora. */
  quad(p0, p1, p2, p3, n, u0, u1, u2, u3) {
    this.tri(p0, p1, p2, n, u0, u1, u2);
    this.tri(p0, p2, p3, n, u0, u2, u3);
  }

  /** Caixa alinhada aos eixos com UV métrica planar (tile em m). */
  box(min, max, tile, skipBottom = true) {
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const { x: x0, y: y0, z: z0 } = min;
    const { x: x1, y: y1, z: z1 } = max;
    const t = 1 / tile;
    // +z, -z, +x, -x, +y, -y
    this.quad(V(x0, y0, z1), V(x1, y0, z1), V(x1, y1, z1), V(x0, y1, z1), V(0, 0, 1), [x0 * t, y0 * t], [x1 * t, y0 * t], [x1 * t, y1 * t], [x0 * t, y1 * t]);
    this.quad(V(x1, y0, z0), V(x0, y0, z0), V(x0, y1, z0), V(x1, y1, z0), V(0, 0, -1), [-x1 * t, y0 * t], [-x0 * t, y0 * t], [-x0 * t, y1 * t], [-x1 * t, y1 * t]);
    this.quad(V(x1, y0, z1), V(x1, y0, z0), V(x1, y1, z0), V(x1, y1, z1), V(1, 0, 0), [-z1 * t, y0 * t], [-z0 * t, y0 * t], [-z0 * t, y1 * t], [-z1 * t, y1 * t]);
    this.quad(V(x0, y0, z0), V(x0, y0, z1), V(x0, y1, z1), V(x0, y1, z0), V(-1, 0, 0), [z0 * t, y0 * t], [z1 * t, y0 * t], [z1 * t, y1 * t], [z0 * t, y1 * t]);
    this.quad(V(x0, y1, z1), V(x1, y1, z1), V(x1, y1, z0), V(x0, y1, z0), V(0, 1, 0), [x0 * t, -z1 * t], [x1 * t, -z1 * t], [x1 * t, -z0 * t], [x0 * t, -z0 * t]);
    if (!skipBottom) {
      this.quad(V(x0, y0, z0), V(x1, y0, z0), V(x1, y0, z1), V(x0, y0, z1), V(0, -1, 0), [x0 * t, z0 * t], [x1 * t, z0 * t], [x1 * t, z1 * t], [x0 * t, z1 * t]);
    }
  }

  /** Copia uma geometria (ex.: cilindro de trava) já posicionada no mundo. */
  geometry(geom, tile = IRON_TILE_M) {
    const g = geom.index ? geom.toNonIndexed() : geom;
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const u = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      this.nor.push(n.getX(i), n.getY(i), n.getZ(i));
      this.uv.push(u.getX(i) * 0.3 / tile * 3, u.getY(i) * 0.3 / tile * 3);
    }
  }

  build() {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeBoundingSphere();
    return g;
  }
}

/**
 * Base de uma face vertical de uma caixa: normal para fora `n`, direita `r` (vista de fora),
 * plano `c` (= ponto da face · n) e faixa `s` ao longo de r.
 */
function faceBasis(min, max, dir) {
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  switch (dir) {
    case '+z': return { dir, n: V(0, 0, 1), r: V(1, 0, 0), c: max.z, s0: min.x, s1: max.x };
    case '-z': return { dir, n: V(0, 0, -1), r: V(-1, 0, 0), c: -min.z, s0: -max.x, s1: -min.x };
    case '+x': return { dir, n: V(1, 0, 0), r: V(0, 0, -1), c: max.x, s0: -max.z, s1: -min.z };
    default: return { dir, n: V(-1, 0, 0), r: V(0, 0, 1), c: -min.x, s0: min.z, s1: max.z };
  }
}

/** Ponto do mundo a partir de (s ao longo da face, altura y, profundidade d para dentro). */
function fp(F, s, y, d) {
  return new THREE.Vector3(
    F.r.x * s + F.n.x * (F.c - d),
    y,
    F.r.z * s + F.n.z * (F.c - d),
  );
}

/** Caixa descrita em coordenadas da face (s, y, profundidade), devolvida como min/max de mundo. */
function faceBox(F, s0, s1, y0, y1, d0, d1) {
  const a = fp(F, s0, y0, d0);
  const b = fp(F, s1, y1, d1);
  return {
    min: new THREE.Vector3(Math.min(a.x, b.x), y0, Math.min(a.z, b.z)),
    max: new THREE.Vector3(Math.max(a.x, b.x), y1, Math.max(a.z, b.z)),
  };
}

/** Profundidade da chapa trapezoidal em s (crista larga, alma inclinada, vale). */
function ribDepth(s, crest = CREST, valley = VALLEY) {
  const t = ((s / RIB_PITCH - RIB_PHASE) % 1 + 1) % 1; // 0 = centro da crista
  const a = Math.min(t, 1 - t); // distância ao centro da crista (0..0.5)
  if (a <= 0.18) return crest;
  if (a >= 0.32) return valley;
  return crest + (valley - crest) * ((a - 0.18) / 0.14);
}

/** Pontos de quebra do perfil corrugado entre s0 e s1. */
function ribBreaks(s0, s1) {
  const out = [s0];
  const k0 = Math.floor(s0 / RIB_PITCH) - 1;
  const k1 = Math.ceil(s1 / RIB_PITCH) + 1;
  for (let k = k0; k <= k1; k++) {
    const c = (RIB_PHASE + k) * RIB_PITCH;
    for (const f of [-0.32, -0.18, 0.18, 0.32]) {
      const s = c + f * RIB_PITCH;
      if (s > s0 + 1e-4 && s < s1 - 1e-4) out.push(s);
    }
  }
  out.push(s1);
  return out.sort((a, b) => a - b);
}

/**
 * Chapa corrugada real (nervuras verticais) na face F, entre s0..s1 e y0..y1.
 * `lift` aproxima a superfície (pichação), `uvFn(s, y)` dá a UV.
 */
function corrugated(builder, F, s0, s1, y0, y1, uvFn, { lift = 0, crest = CREST, valley = VALLEY } = {}) {
  const br = ribBreaks(s0, s1);
  for (let i = 0; i < br.length - 1; i++) {
    const sa = br[i];
    const sb = br[i + 1];
    const da = ribDepth(sa, crest, valley) - lift;
    const db = ribDepth(sb, crest, valley) - lift;
    const ds = sb - sa;
    const dd = db - da;
    const n = F.n.clone().multiplyScalar(ds).add(F.r.clone().multiplyScalar(dd)).normalize();
    builder.quad(fp(F, sa, y0, da), fp(F, sb, y0, db), fp(F, sb, y1, db), fp(F, sa, y1, da), n,
      uvFn(sa, y0), uvFn(sb, y0), uvFn(sb, y1), uvFn(sa, y1));
  }
}

/** Plano liso na face F (pichação e numeração), na profundidade d. */
function flatQuad(builder, F, s0, s1, y0, y1, d, uvFn) {
  builder.quad(fp(F, s0, y0, d), fp(F, s1, y0, d), fp(F, s1, y1, d), fp(F, s0, y1, d), F.n,
    uvFn(s0, y0), uvFn(s1, y0), uvFn(s1, y1), uvFn(s0, y1));
}

const sheetUv = (s, y) => [s / SHEET_TILE_M, y / SHEET_TILE_M];

/**
 * Escolhe quais blocos viram contêiner ou caixote. Só blocos sólidos apoiados no chão, com
 * formato de caixa comum: paredes finas, paredes externas, núcleo do Treino, teto do túnel,
 * torres altas e degraus de escada ficam como estão.
 * @returns {Map<number, 'conteiner'|'caixote'>}
 */
export function classifyCoverBlocks(boxes, stairBoxIndices = new Set()) {
  const out = new Map();
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (b.type !== T.SOLID || stairBoxIndices.has(i)) continue;
    if (Math.abs(b.min.y) > 0.05) continue;
    const sx = b.max.x - b.min.x;
    const sy = b.max.y - b.min.y;
    const sz = b.max.z - b.min.z;
    if (sy < 0.8 || sy > 6.5) continue;
    if (Math.min(sx, sz) < 1.6 || Math.max(sx, sz) > 16) continue;
    out.set(i, Math.max(sx, sz) >= 5 ? 'conteiner' : 'caixote');
  }
  return out;
}

/** Divide um bloco em células (contêineres empilhados/lado a lado ou pilha de caixotes). */
function splitCells(b, kind) {
  const sx = b.max.x - b.min.x;
  const sy = b.max.y - b.min.y;
  const sz = b.max.z - b.min.z;
  const longX = sx >= sz;
  let nx;
  let nz;
  let ny;
  if (kind === 'conteiner') {
    const nL = Math.max(1, Math.round((longX ? sx : sz) / 6.1));
    const nW = Math.max(1, Math.round((longX ? sz : sx) / 2.5));
    nx = longX ? nL : nW;
    nz = longX ? nW : nL;
    ny = Math.max(1, Math.round(sy / 2.6));
  } else {
    nx = Math.max(1, Math.round(sx / 2));
    nz = Math.max(1, Math.round(sz / 2));
    ny = Math.max(1, Math.round(sy / 1.5));
  }
  const cells = [];
  for (let ix = 0; ix < nx; ix++) {
    for (let iy = 0; iy < ny; iy++) {
      for (let iz = 0; iz < nz; iz++) {
        cells.push({
          min: { x: b.min.x + (sx * ix) / nx, y: b.min.y + (sy * iy) / ny, z: b.min.z + (sz * iz) / nz },
          max: { x: b.min.x + (sx * (ix + 1)) / nx, y: b.min.y + (sy * (iy + 1)) / ny, z: b.min.z + (sz * (iz + 1)) / nz },
          longX,
          top: iy === ny - 1,
        });
      }
    }
  }
  return cells;
}

const DIRS = ['+z', '-z', '+x', '-x'];

/** A face `dir` da célula está na borda do bloco (visível)? */
function onBlockFace(cell, b, dir) {
  const e = 1e-3;
  if (dir === '+z') return Math.abs(cell.max.z - b.max.z) < e;
  if (dir === '-z') return Math.abs(cell.min.z - b.min.z) < e;
  if (dir === '+x') return Math.abs(cell.max.x - b.max.x) < e;
  return Math.abs(cell.min.x - b.min.x) < e;
}

/** Monta um contêiner dentro da célula. */
function buildContainer(cell, b, B, codeSpots) {
  const { min, max } = cell;
  const y0 = min.y;
  const y1 = max.y;
  const h = y1 - y0;
  const rail = Math.min(POST, h * 0.1);
  const variant = Math.floor(hash3(min.x + max.x, y0, min.z + max.z) * 3) % 3;
  const sheet = B.sheet[variant];
  const doorDir = cell.longX ? '+x' : '+z';

  // Quinas fundidas (8) rentes à caixa: o ponto mais externo do contêiner.
  const cw = 0.178;
  const ch = Math.min(0.118, h * 0.08);
  for (const yy of [[y0, y0 + ch], [y1 - ch, y1]]) {
    for (const xx of [[min.x, min.x + cw], [max.x - cw, max.x]]) {
      for (const zz of [[min.z, min.z + cw], [max.z - cw, max.z]]) {
        B.iron.box({ x: xx[0], y: yy[0], z: zz[0] }, { x: xx[1], y: yy[1], z: zz[1] }, IRON_TILE_M, false);
      }
    }
  }

  // Teto: chapa um pouco abaixo do topo (o topo das longarinas fica exatamente no topo do colisor).
  if (cell.top) {
    sheet.box({ x: min.x + 0.05, y: y1 - 0.035, z: min.z + 0.05 }, { x: max.x - 0.05, y: y1 - 0.012, z: max.z - 0.05 }, SHEET_TILE_M);
  }

  for (const dir of DIRS) {
    if (!onBlockFace(cell, b, dir)) continue;
    const F = faceBasis(min, max, dir);
    const a = F.s0;
    const z = F.s1;
    // Colunas de canto e longarinas (aço pintado da mesma cor, levemente recuadas das quinas)
    sheet.box(...Object.values(faceBox(F, a, a + POST, y0 + ch, y1 - ch, 0.012, POST)), SHEET_TILE_M);
    sheet.box(...Object.values(faceBox(F, z - POST, z, y0 + ch, y1 - ch, 0.012, POST)), SHEET_TILE_M);
    sheet.box(...Object.values(faceBox(F, a + cw, z - cw, y1 - rail, y1, 0.012, 0.13)), SHEET_TILE_M);
    sheet.box(...Object.values(faceBox(F, a + cw, z - cw, y0, y0 + rail, 0.012, 0.13)), SHEET_TILE_M);

    const ps0 = a + POST;
    const ps1 = z - POST;
    const py0 = y0 + rail;
    const py1 = y1 - rail;
    if (ps1 - ps0 < 0.3 || py1 - py0 < 0.3) continue;

    if (dir === doorDir) {
      // Portas: duas folhas com chapa de nervura rasa, fresta no meio, 4 barras de trava,
      // mancais, maçanetas e dobradiças.
      const mid = (ps0 + ps1) / 2;
      corrugated(sheet, F, ps0, mid - 0.006, py0, py1, sheetUv, { crest: 0.04, valley: 0.058 });
      corrugated(sheet, F, mid + 0.006, ps1, py0, py1, sheetUv, { crest: 0.04, valley: 0.058 });
      B.iron.box(...Object.values(faceBox(F, mid - 0.006, mid + 0.006, py0, py1, 0.07, 0.09)), IRON_TILE_M);
      const leafW = (ps1 - ps0) / 2;
      const bars = [ps0 + leafW * 0.24, ps0 + leafW * 0.7, mid + leafW * 0.3, mid + leafW * 0.76];
      const barH = py1 - py0 - 0.06;
      for (let k = 0; k < bars.length; k++) {
        const s = bars[k];
        const c = fp(F, s, (py0 + py1) / 2, 0.034);
        const cyl = new THREE.CylinderGeometry(0.022, 0.022, barH, 10, 1, true);
        cyl.translate(c.x, c.y, c.z);
        B.iron.geometry(cyl);
        cyl.dispose();
        for (const yy of [py0 + 0.02, py1 - 0.1, py0 + barH * 0.34]) {
          B.iron.box(...Object.values(faceBox(F, s - 0.045, s + 0.045, yy, yy + 0.08, 0.014, 0.05)), IRON_TILE_M);
        }
        // maçaneta horizontal
        const hy = y0 + Math.min(1.15, h * 0.42);
        const dirS = k % 2 === 0 ? 1 : -1;
        const sA = Math.min(s, s + dirS * 0.24);
        B.iron.box(...Object.values(faceBox(F, sA, sA + 0.24, hy, hy + 0.035, 0.016, 0.04)), IRON_TILE_M);
      }
      for (const s of [ps0 + 0.01, ps1 - 0.07]) {
        for (const f of [0.12, 0.38, 0.62, 0.88]) {
          const yy = py0 + (py1 - py0) * f;
          B.iron.box(...Object.values(faceBox(F, s, s + 0.06, yy, yy + 0.1, 0.02, 0.05)), IRON_TILE_M);
        }
      }
      if (h > 1.4) codeSpots.push({ F, s0: mid + leafW * 0.12, s1: mid + leafW * 0.12 + Math.min(0.95, leafW * 0.62), y1: py1 - 0.12, d: 0.036, door: true });
      B.paintFaces.push({ F, kind: 'door', ps0, ps1, py0, py1, mid });
    } else {
      corrugated(sheet, F, ps0, ps1, py0, py1, sheetUv);
      if (h > 1.4 && ps1 - ps0 > 3 && hash3(min.x, min.z, dir.length + dir.charCodeAt(1)) > 0.4) {
        const w = Math.min(1.7, (ps1 - ps0) * 0.3);
        codeSpots.push({ F, s0: ps1 - 0.25 - w, s1: ps1 - 0.25, y1: py1 - 0.12, d: CREST - PAINT_LIFT, door: false });
      }
      B.paintFaces.push({ F, kind: 'sheet', ps0, ps1, py0, py1 });
    }
  }
}

/** Monta um caixote industrial dentro da célula. */
function buildCrate(cell, b, B) {
  const { min, max } = cell;
  const y0 = min.y;
  const y1 = max.y;
  const sx = max.x - min.x;
  const sz = max.z - min.z;
  const L = 0.075; // aba da cantoneira
  const tk = 0.007; // espessura da cantoneira
  const plank = 0.03; // tábuas recuadas
  const ironBox = (bx) => B.iron.box(bx.min, bx.max, IRON_TILE_M, false);
  const woodUvSide = (s, y) => [y / WOOD_TILE_M, s / WOOD_TILE_M]; // tábuas deitadas

  // Tampa de tábuas
  if (cell.top) {
    const top = new Builder();
    const P = (x, z) => new THREE.Vector3(x, y1 - plank, z);
    B.wood.quad(P(min.x + L, max.z - L), P(max.x - L, max.z - L), P(max.x - L, min.z + L), P(min.x + L, min.z + L), new THREE.Vector3(0, 1, 0),
      [min.x / WOOD_TILE_M, -max.z / WOOD_TILE_M], [max.x / WOOD_TILE_M, -max.z / WOOD_TILE_M], [max.x / WOOD_TILE_M, -min.z / WOOD_TILE_M], [min.x / WOOD_TILE_M, -min.z / WOOD_TILE_M]);
    void top;
  }

  for (const dir of DIRS) {
    if (!onBlockFace(cell, b, dir)) continue;
    const F = faceBasis(min, max, dir);
    const a = F.s0;
    const z = F.s1;
    // Tábuas da face (recuadas) + fundo escuro das frestas
    flatQuad(B.wood, F, a + L * 0.5, z - L * 0.5, y0 + L * 0.5, y1 - L * 0.5, plank, woodUvSide);
    // Cantoneiras em L: verticais nos cantos e horizontais em cima e embaixo (abas na face)
    ironBox(faceBox(F, a, a + L, y0, y1, 0, tk));
    ironBox(faceBox(F, z - L, z, y0, y1, 0, tk));
    ironBox(faceBox(F, a, a + tk, y0, y1, 0, L));
    ironBox(faceBox(F, z - tk, z, y0, y1, 0, L));
    ironBox(faceBox(F, a + L, z - L, y1 - L, y1, 0, tk));
    ironBox(faceBox(F, a + L, z - L, y0, y0 + L, 0, tk));
    ironBox(faceBox(F, a + L, z - L, y1 - tk, y1, 0, L));
    // Travessa diagonal de reforço feita de tábua mais grossa: uma faixa horizontal no meio
    const midY = (y0 + y1) / 2;
    B.woodDark.box(...Object.values(faceBox(F, a + L, z - L, midY - 0.06, midY + 0.06, plank - 0.012, plank)), WOOD_TILE_M);
    // Cantos reforçados (chapas de canto rebitadas)
    for (const s of [a + tk, z - 0.16 - tk]) {
      for (const yy of [y0 + tk, y1 - 0.16 - tk]) ironBox(faceBox(F, s, s + 0.16, yy, yy + 0.16, 0.001, 0.012));
    }
    B.paintFaces.push({ F, kind: 'crate', ps0: a + L, ps1: z - L, py0: y0 + L, py1: y1 - L });
  }

  // Duas cintas de aço em volta (laterais + tampa), ao longo do lado maior
  const alongX = sx >= sz;
  const len = alongX ? sx : sz;
  for (const f of [0.27, 0.73]) {
    const c = (alongX ? min.x : min.z) + len * f;
    const w = 0.045;
    const d0 = 0.012;
    const d1 = plank;
    if (alongX) {
      if (onBlockFace(cell, b, '+z')) ironBox({ min: { x: c - w / 2, y: y0, z: max.z - d1 }, max: { x: c + w / 2, y: y1, z: max.z - d0 } });
      if (onBlockFace(cell, b, '-z')) ironBox({ min: { x: c - w / 2, y: y0, z: min.z + d0 }, max: { x: c + w / 2, y: y1, z: min.z + d1 } });
      if (cell.top) ironBox({ min: { x: c - w / 2, y: y1 - d1, z: min.z + d0 }, max: { x: c + w / 2, y: y1 - d0, z: max.z - d0 } });
    } else {
      if (onBlockFace(cell, b, '+x')) ironBox({ min: { x: max.x - d1, y: y0, z: c - w / 2 }, max: { x: max.x - d0, y: y1, z: c + w / 2 } });
      if (onBlockFace(cell, b, '-x')) ironBox({ min: { x: min.x + d0, y: y0, z: c - w / 2 }, max: { x: min.x + d1, y: y1, z: c + w / 2 } });
      if (cell.top) ironBox({ min: { x: min.x + d0, y: y1 - d1, z: c - w / 2 }, max: { x: max.x - d0, y: y1 - d0, z: c + w / 2 } });
    }
  }
  // Cantoneiras horizontais do topo nas 4 bordas
  if (cell.top) {
    ironBox({ min: { x: min.x, y: y1 - tk, z: min.z }, max: { x: max.x, y: y1, z: min.z + L } });
    ironBox({ min: { x: min.x, y: y1 - tk, z: max.z - L }, max: { x: max.x, y: y1, z: max.z } });
    ironBox({ min: { x: min.x, y: y1 - tk, z: min.z + L }, max: { x: min.x + L, y: y1, z: max.z - L } });
    ironBox({ min: { x: max.x - L, y: y1 - tk, z: min.z + L }, max: { x: max.x, y: y1, z: max.z - L } });
  }
}

/** Numeração de contêiner pintada e gasta (Canvas 2D, 1 textura para o mapa todo). */
function createCodeAtlas(seed) {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 512;
  const ctx = cv.getContext('2d');
  let s = seed >>> 0;
  const rnd = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < 4; i++) {
    const ox = (i % 2) * 512;
    const oy = Math.floor(i / 2) * 256;
    ctx.fillStyle = 'rgba(232,230,220,1)';
    ctx.font = 'bold 64px "Arial Narrow", Arial, sans-serif';
    ctx.textBaseline = 'top';
    ctx.fillText(CODES[i][0], ox + 16, oy + 20);
    ctx.font = 'bold 54px "Arial Narrow", Arial, sans-serif';
    ctx.fillText(CODES[i][1], ox + 16, oy + 100);
    ctx.font = '22px "Arial Narrow", Arial, sans-serif';
    ctx.fillText('MAX. GROSS  30.480 KG', ox + 190, oy + 108);
    ctx.fillText('TARE        2.230 KG', ox + 190, oy + 136);
    ctx.fillText('NET         28.250 KG', ox + 190, oy + 164);
  }
  // Desgaste: lascas, riscos e falhas de tinta
  ctx.globalCompositeOperation = 'destination-out';
  for (let k = 0; k < 2600; k++) {
    const r = rnd() < 0.85 ? 1 + rnd() * 3 : 4 + rnd() * 9;
    ctx.globalAlpha = 0.4 + rnd() * 0.6;
    ctx.beginPath();
    ctx.ellipse(rnd() * 1024, rnd() * 512, r * (0.6 + rnd()), r, rnd() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.lineWidth = 2;
  for (let k = 0; k < 140; k++) {
    ctx.globalAlpha = 0.5 + rnd() * 0.5;
    const x = rnd() * 1024;
    const y = rnd() * 512;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rnd() - 0.5) * 120, y + (rnd() - 0.5) * 30);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Cria os materiais da cobertura (texturas PBR CC0 compartilhadas, ver subsoloPbr.js).
 * Sem DOM (testes em Node): cores sólidas equivalentes.
 */
function createCoverMaterials(pbr) {
  const cv = pbr?.cobertura;
  const std = (cfg) => new THREE.MeshStandardMaterial(cfg);
  const sheetTints = ['#d88470', '#7ea8cc', '#bcc6c2'];
  const sheetFallback = ['#7a3a2c', '#34506a', '#4f5754'];
  const sheet = [0, 1, 2].map((i) => {
    if (!cv) return std({ color: sheetFallback[i], roughness: 0.7, metalness: 0.3 });
    const cfg = {
      map: cv.conteinerCor,
      color: sheetTints[i],
      roughness: cv.conteinerRugosidade ? 1 : 0.68,
      metalness: 0.36,
      envMapIntensity: 1.75,
    };
    if (cv.conteinerNormal) {
      cfg.normalMap = cv.conteinerNormal;
      cfg.normalScale = new THREE.Vector2(0.85, 0.85);
    }
    if (cv.conteinerRugosidade) cfg.roughnessMap = cv.conteinerRugosidade;
    return std(cfg);
  });
  let iron;
  if (cv) {
    const ironMap = cv.ferrugemCor ?? pbr.metal?.cor ?? null;
    const ironNorm = cv.ferrugemNormal ?? pbr.metal?.normal ?? null;
    const cfg = {
      color: cv.ferrugemCor ? '#cfc6bc' : '#9a705a',
      roughness: 0.72,
      metalness: 0.58,
      envMapIntensity: 1.65,
    };
    if (ironMap) cfg.map = ironMap;
    if (ironNorm) cfg.normalMap = ironNorm;
    iron = std(cfg);
  } else {
    iron = std({ color: '#4a3a32', roughness: 0.8, metalness: 0.5 });
  }
  const makeWood = (tint, fallbackColor, env) => {
    if (!cv) return std({ color: fallbackColor, roughness: 0.9 });
    const cfg = {
      map: cv.caixoteCor,
      color: tint,
      roughness: 0.88,
      metalness: 0,
      envMapIntensity: env,
    };
    if (cv.caixoteNormal) {
      cfg.normalMap = cv.caixoteNormal;
      cfg.normalScale = new THREE.Vector2(1.25, 1.25);
    }
    return std(cfg);
  };
  const wood = makeWood('#e6dacc', '#5a4636', 1.15);
  const woodDark = makeWood('#aba092', '#3e3026', 1.0);
  for (const m of [...sheet, iron, wood, woodDark]) m.userData.artRole = 'cover';
  return { sheet, iron, wood, woodDark };
}

/** UV do painel de pichação no atlas compartilhado (mesma convenção do PlaneGeometry girado). */
function panelUv(panel, F, crop) {
  const sc = F.r.x * panel.x + F.r.z * panel.z;
  const left = sc - panel.widthM / 2;
  const bottom = panel.y - panel.heightM / 2;
  const u0 = crop?.uStart ?? 0;
  const v0 = crop?.vStart ?? 0;
  const cw = crop?.cropW ?? 1;
  const ch = crop?.cropH ?? 1;
  return (s, y) => [
    u0 + ((s - left) / panel.widthM) * cw,
    v0 + ((y - bottom) / panel.heightM) * ch,
  ];
}

/**
 * Monta contêineres e caixotes para os blocos escolhidos.
 * @param {Array} boxes caixas do mapa (só leitura)
 * @param {Map<number,'conteiner'|'caixote'>} cover blocos escolhidos (classifyCoverBlocks)
 * @param {{ pbr: object|null, paintByBox: Map<number, Array<{panel, atlasIndex, material, uvCrop}>>, mapId: string }} opts
 * @returns {THREE.Group}
 */
export function createCoverDressing(boxes, cover, { pbr = null, paintByBox = new Map(), mapId = 'sandbox' } = {}) {
  const group = new THREE.Group();
  group.name = `cobertura:${mapId}`;
  const mats = createCoverMaterials(pbr);
  const B = { sheet: [new Builder(), new Builder(), new Builder()], iron: new Builder(), wood: new Builder(), woodDark: new Builder(), paintFaces: [] };
  const codeSpots = [];
  const paintByAtlas = new Map();
  let containers = 0;
  let crates = 0;

  for (const [i, kind] of cover) {
    const b = boxes[i];
    B.paintFaces = [];
    for (const cell of splitCells(b, kind)) {
      if (kind === 'conteiner') {
        buildContainer(cell, b, B, codeSpots);
        containers++;
      } else {
        buildCrate(cell, b, B);
        crates++;
      }
    }
    // Pichação do atlas compartilhado pintada SOBRE a chapa/tábua (mesclada por atlas).
    for (const { panel, atlasIndex, material, uvCrop } of paintByBox.get(i) ?? []) {
      const dir = panel.wallGroupKey.split(':')[1];
      let bucket = paintByAtlas.get(atlasIndex);
      if (!bucket) {
        let paintMat = material;
        if (material.normalMap || material.roughnessMap) {
          paintMat = material.clone();
          paintMat.normalMap = null;
          paintMat.roughnessMap = null;
        }
        bucket = { material: paintMat, builder: new Builder() };
        paintByAtlas.set(atlasIndex, bucket);
      }
      const pb = bucket.builder;
      const pr = 0.5 * panel.widthM;
      for (const pf of B.paintFaces) {
        if (pf.F.dir !== dir) continue;
        const F = pf.F;
        const uvFn = panelUv(panel, F, uvCrop);
        const sc = F.r.x * panel.x + F.r.z * panel.z;
        const s0 = Math.max(pf.ps0, sc - pr);
        const s1 = Math.min(pf.ps1, sc + pr);
        if (s1 - s0 < 0.05) continue;
        // a face do painel tem que ser a mesma face da caixa (mesmo plano)
        const planeP = F.n.x * panel.x + F.n.z * panel.z;
        if (Math.abs(planeP - F.c) > 0.1) continue;
        if (pf.kind === 'sheet') corrugated(pb, F, s0, s1, pf.py0, pf.py1, uvFn, { lift: PAINT_LIFT });
        else if (pf.kind === 'door') {
          corrugated(pb, F, s0, Math.min(s1, pf.mid - 0.006), pf.py0, pf.py1, uvFn, { lift: PAINT_LIFT, crest: 0.04, valley: 0.058 });
          corrugated(pb, F, Math.max(s0, pf.mid + 0.006), s1, pf.py0, pf.py1, uvFn, { lift: PAINT_LIFT, crest: 0.04, valley: 0.058 });
        } else flatQuad(pb, F, s0, s1, pf.py0, pf.py1, 0.03 - PAINT_LIFT, uvFn);
      }
    }
  }

  const add = (builder, mat, name) => {
    const g = builder.build();
    if (!g) return;
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = name;
    mesh.userData.boxType = T.SOLID;
    group.add(mesh);
  };
  B.sheet.forEach((s, k) => add(s, mats.sheet[k], `chapaConteiner${k}`));
  add(B.iron, mats.iron, 'ferragens');
  add(B.wood, mats.wood, 'tabuasCaixote');
  add(B.woodDark, mats.woodDark, 'travessasCaixote');
  for (const [idx, bucket] of paintByAtlas) {
    const g = bucket.builder.build();
    if (!g) continue;
    const m = new THREE.Mesh(g, bucket.material);
    m.name = `pichacaoCobertura:${idx}`;
    m.renderOrder = 2;
    group.add(m);
  }

  // Numeração gasta (1 textura e 1 malha para o mapa todo)
  const atlas = createCodeAtlas(mapId.length * 7919 + 13);
  if (atlas && codeSpots.length) {
    const nb = new Builder();
    codeSpots.forEach((c, k) => {
      const cell = k % 4;
      const u0 = (cell % 2) * 0.5;
      const v1 = 1 - Math.floor(cell / 2) * 0.5;
      const w = c.s1 - c.s0;
      const hgt = w * 0.5;
      const y0 = c.y1 - hgt;
      const uvFn = (s, y) => [u0 + ((s - c.s0) / w) * 0.5, v1 - 0.5 + ((y - y0) / hgt) * 0.5];
      flatQuad(nb, c.F, c.s0, c.s1, y0, c.y1, c.d - 0.002, uvFn);
    });
    const codeMat = new THREE.MeshStandardMaterial({
      map: atlas,
      transparent: true,
      alphaTest: 0.35,
      depthWrite: false,
      roughness: 0.85,
      metalness: 0.1,
      color: '#cfcac0',
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    add(nb, codeMat, 'numeracaoConteiner');
  }

  group.userData.cover = { containers, crates, blocks: cover.size };
  return group;
}
