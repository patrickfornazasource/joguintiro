// Relógio tático no pulso esquerdo: um velocímetro no próprio braço (mesma velocidade do HUD).
// Peça separada do bracos.glb, montada em código e presa ao osso do antebraço: acompanha todas as
// poses (pegada das 4 armas, mão na parede, deslize, inspeção, pulo e pouso) sem mexer no .glb.
// A tela é uma imagem pequena (canvas) redesenhada só quando o número ou a faixa mudam: funciona igual
// no WebGPU e no WebGL2 e não cria objetos por quadro. Só imagem: não muda nada do jogo.
import * as THREE from 'three';
import { RELOGIO } from '../config/relogio.js';
import { HUD } from '../config/camera.js';

const DEG = Math.PI / 180;
const smooth = (t) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

/** Faixa de velocidade (0, 1, 2): os mesmos limites do HUD (src/ui/hud.js). */
export function faixaRelogio(speed) {
  if (speed > HUD.SPEED_TIER_2) return 2;
  if (speed > HUD.SPEED_TIER_1) return 1;
  return 0;
}

/** Número mostrado: a velocidade arredondada, como no HUD (0 a 99). */
export function numeroRelogio(speed) {
  const n = Math.round(Number.isFinite(speed) ? Math.max(0, speed) : 0);
  return Math.min(99, n);
}

/** Quantos segmentos do arco acendem (0 a total). */
export function segmentosRelogio(speed, total, max = RELOGIO.ARCO_MAX) {
  const k = Math.min(1, Math.max(0, (Number.isFinite(speed) ? speed : 0) / max));
  return Math.round(k * total);
}

// --- Formas -------------------------------------------------------------------------------------

/** Retângulo com cantos chanfrados (caixa octogonal), centrado na origem. */
function chamferShape(hx, hy, c, holes = []) {
  const s = new THREE.Shape();
  s.moveTo(-hx + c, -hy);
  s.lineTo(hx - c, -hy);
  s.lineTo(hx, -hy + c);
  s.lineTo(hx, hy - c);
  s.lineTo(hx - c, hy);
  s.lineTo(-hx + c, hy);
  s.lineTo(-hx, hy - c);
  s.lineTo(-hx, -hy + c);
  s.closePath();
  for (const h of holes) s.holes.push(h);
  return s;
}

function roundRectPath(hx, hy, r, PathClass = THREE.Path) {
  const p = new PathClass();
  p.moveTo(-hx + r, -hy);
  p.lineTo(hx - r, -hy);
  p.quadraticCurveTo(hx, -hy, hx, -hy + r);
  p.lineTo(hx, hy - r);
  p.quadraticCurveTo(hx, hy, hx - r, hy);
  p.lineTo(-hx + r, hy);
  p.quadraticCurveTo(-hx, hy, -hx, hy - r);
  p.lineTo(-hx, -hy + r);
  p.quadraticCurveTo(-hx, -hy, -hx + r, -hy);
  return p;
}

/**
 * Curva a peça em volta do braço (eixo Y), para a caixa assentar no pulso: z -= R - sqrt(R² - x²).
 * As normais seguem a mesma curva (transposta inversa da deformação).
 */
function bend(geo, R) {
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const s = Math.sqrt(Math.max(1e-9, R * R - x * x));
    pos.setZ(i, pos.getZ(i) - (R - s));
    if (nrm) {
      const fp = x / s;
      const nx = nrm.getX(i) + fp * nrm.getZ(i);
      const ny = nrm.getY(i);
      const nz = nrm.getZ(i);
      const l = Math.hypot(nx, ny, nz) || 1;
      nrm.setXYZ(i, nx / l, ny / l, nz / l);
    }
  }
  pos.needsUpdate = true;
  if (nrm) nrm.needsUpdate = true;
  return geo;
}

function extrude(shape, depth, bevel, segs = 2) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(1e-5, depth - 2 * bevel),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: segs,
    curveSegments: 4,
  });
  g.translate(0, 0, bevel);
  return g;
}

/** Junta geometrias (mesmos atributos: posição, normal, uv) numa só, sem índice. */
function merge(geos) {
  const parts = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  let n = 0;
  for (const g of parts) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  const uv = new Float32Array(n * 2);
  let o = 0;
  for (const g of parts) {
    const c = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
    o += c;
  }
  for (const g of geos) g.dispose();
  for (const g of parts) g.dispose();
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

/** Peça dos ombros (orelhas da pulseira) num lado X (sinal sx), extrudada ao longo de Y. */
function lugGeometry(c, sx, y0, thick) {
  const hx = c.MEIO_X;
  const h = c.ALTURA;
  const pts = [
    [hx - 0.004, -0.0006],
    [hx + 0.0042, -0.0042],
    [hx + 0.0062, -0.0032],
    [hx + 0.0064, 0.0004],
    [hx + 0.0026, h * 0.72],
    [hx - 0.004, h * 0.8],
  ].map(([x, z]) => new THREE.Vector2(x * sx, z));
  const g = extrude(new THREE.Shape(pts), thick, 0.0005, 1);
  g.rotateX(Math.PI / 2); // extrusão vai para -Y
  g.translate(0, y0 + thick / 2, 0);
  return g;
}

// --- Pulseira -----------------------------------------------------------------------------------

/**
 * Pulseira em volta do punho da manga, no espaço do braço (Y ao longo do braço). `th0` é o ângulo do
 * mostrador; a pulseira dá a volta por baixo e as pontas sobem até os pinos das orelhas.
 */
function strapGeometry(cfg, th0, gapArc, lift, opts = {}) {
  const S = cfg.PULSEIRA;
  const [ra, rb] = cfg.PUNHO_RAIO;
  const aba = cfg.ABA;
  const w = (opts.w ?? S.LARGURA) / 2;
  const T = opts.t ?? S.ESPESSURA;
  const h0 = opts.h0 ?? 0;
  const cr = Math.min(0.0009, T * 0.4);
  const prof = [
    [-w + cr, 0], [w - cr, 0], [w, cr], [w, T - cr], [w - cr, T], [-w + cr, T], [-w, T - cr], [-w, cr],
  ];
  const n = opts.seg ?? 72;
  const thA = opts.thA ?? th0 + gapArc;
  const thB = opts.thB ?? th0 + 2 * Math.PI - gapArc;
  const capped = opts.caps ?? true;
  const verts = [];
  const uvs = [];
  const rows = [];
  const tabBump = (th) => {
    let d = th / DEG;
    d = ((d % 360) + 540) % 360 - 180;
    const a = smooth((d - aba.DE + 8) / 10) * (1 - smooth((d - aba.ATE - 2) / 10));
    return aba.ALTURA * a;
  };
  let arc = 0;
  let prev = null;
  const rowList = [];
  for (let i = 0; i <= n; i++) rowList.push({ th: thA + ((thB - thA) * i) / n, s: 1 });
  if (capped) {
    rowList.unshift({ th: thA, s: 0 });
    rowList.push({ th: thB, s: 0 });
  }
  for (const r of rowList) {
    const th = r.th;
    // Pontas sobem até o pino (só a pulseira principal).
    const dA = Math.abs(th - thA);
    const dB = Math.abs(thB - th);
    const up = lift > 0 ? lift * (1 - smooth(Math.min(dA, dB) / 0.32)) : 0;
    const bump = tabBump(th) + h0 + up;
    const c = Math.cos(th);
    const s = Math.sin(th);
    const pt = new THREE.Vector3(c * (ra + bump), opts.y, s * (rb + bump));
    if (prev) arc += pt.distanceTo(prev);
    prev = pt;
    const nrm = new THREE.Vector3(c / ra, 0, s / rb).normalize();
    const ring = [];
    for (let k = 0; k < prof.length; k++) {
      const [py, pz] = prof[k];
      const sy = r.s * py;
      const sz = r.s === 0 ? T / 2 : pz;
      verts.push(pt.x + nrm.x * sz, cfg.Y + sy + (opts.dy ?? 0), pt.z + nrm.z * sz);
      uvs.push(arc * 60, (py + w) / (2 * w));
      ring.push(verts.length / 3 - 1);
    }
    rows.push(ring);
  }
  const idx = [];
  for (let i = 0; i < rows.length - 1; i++) {
    const a = rows[i];
    const b = rows[i + 1];
    for (let k = 0; k < prof.length; k++) {
      const k2 = (k + 1) % prof.length;
      // Normal para fora: o perfil anda no sentido do relógio visto ao longo da pulseira.
      idx.push(a[k], a[k2], b[k], a[k2], b[k2], b[k]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Trama da pulseira de nylon (mapa de relevo pequeno, gerado uma vez, repete). */
function weaveNormalMap() {
  const N = 64;
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      // Fios na diagonal alternada (sarja) + nervuras ao longo da pulseira.
      const u = (x / N) * Math.PI * 2;
      const v = (y / N) * Math.PI * 2;
      const twill = Math.cos(u * 8 + v * 4);
      const rib = Math.cos(v * 2);
      const dx = -Math.sin(u * 8 + v * 4) * 0.55;
      const dy = -Math.sin(u * 8 + v * 4) * 0.28 - Math.sin(v * 2) * 0.35 * (0.5 + 0.5 * twill) + rib * 0;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * N + x) * 4;
      data[i] = Math.round(((dx / l) * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round(((dy / l) * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round(((1 / l) * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

// --- Tela ---------------------------------------------------------------------------------------

const NUM_TEXT = Array.from({ length: 100 }, (_, i) => String(i));
const SEGMENTOS = 30;

function mixHex(hex, k) {
  const c = new THREE.Color(hex);
  c.lerp(new THREE.Color(1, 1, 1), k);
  return `#${c.getHexString()}`;
}

function createScreen(cfg, doc) {
  const px = cfg.TELA.PX;
  const canvas = doc.createElement('canvas');
  canvas.width = px;
  canvas.height = px;
  const ctx = canvas.getContext('2d');
  const corNum = cfg.CORES.map((c) => mixHex(c, 0.42));
  const corArco = cfg.CORES.slice();
  // Fundo fixo desenhado uma vez (tela de cristal escura com grade fina de pixels).
  const bg = doc.createElement('canvas');
  bg.width = px;
  bg.height = px;
  {
    const b = bg.getContext('2d');
    const gr = b.createRadialGradient(px / 2, px * 0.48, px * 0.1, px / 2, px / 2, px * 0.72);
    gr.addColorStop(0, '#0a1218');
    gr.addColorStop(1, '#020406');
    b.fillStyle = gr;
    b.fillRect(0, 0, px, px);
    b.fillStyle = 'rgba(120, 170, 190, 0.035)';
    for (let i = 0; i < px; i += 4) {
      b.fillRect(i, 0, 1, px);
      b.fillRect(0, i, px, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;

  const cx = px / 2;
  const cy = px * 0.53;
  const R = px * 0.4;
  const a0 = 150 * DEG;
  const sweep = 240 * DEG;
  const segA = sweep / SEGMENTOS;

  function draw(num, tier, lit, simple) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(bg, 0, 0);
    ctx.translate(px / 2, px / 2);
    ctx.rotate(cfg.TELA_GIRO * DEG);
    ctx.translate(-px / 2, -px / 2);
    // Arco de segmentos: apagados primeiro, acesos por cima (com halo só no modo normal).
    ctx.lineCap = 'butt';
    ctx.lineWidth = px * 0.075;
    ctx.strokeStyle = '#122028';
    ctx.shadowBlur = 0;
    for (let i = lit; i < SEGMENTOS; i++) {
      ctx.beginPath();
      ctx.arc(cx, cy, R, a0 + i * segA + segA * 0.14, a0 + (i + 1) * segA - segA * 0.14);
      ctx.stroke();
    }
    ctx.strokeStyle = corArco[tier];
    if (!simple) {
      ctx.shadowColor = corArco[tier];
      ctx.shadowBlur = px * 0.04;
    }
    for (let i = 0; i < lit; i++) {
      ctx.beginPath();
      ctx.arc(cx, cy, R, a0 + i * segA + segA * 0.14, a0 + (i + 1) * segA - segA * 0.14);
      ctx.stroke();
    }
    // Marcas das faixas (15 e 25 m/s) por fora do arco.
    ctx.shadowBlur = 0;
    ctx.lineWidth = px * 0.012;
    ctx.strokeStyle = '#5d7885';
    for (const v of [HUD.SPEED_TIER_1, HUD.SPEED_TIER_2]) {
      const a = a0 + sweep * (v / cfg.ARCO_MAX);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * R * 1.12, cy + Math.sin(a) * R * 1.12);
      ctx.lineTo(cx + Math.cos(a) * R * 1.2, cy + Math.sin(a) * R * 1.2);
      ctx.stroke();
    }
    // Número grande (contorno escuro: legível sob qualquer neon).
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.round(px * 0.5)}px Consolas, "DejaVu Sans Mono", ui-monospace, monospace`;
    ctx.lineWidth = px * 0.03;
    ctx.strokeStyle = '#010203';
    ctx.strokeText(NUM_TEXT[num], cx, cy + px * 0.005);
    if (!simple) {
      ctx.shadowColor = corArco[tier];
      ctx.shadowBlur = px * 0.025;
    }
    ctx.fillStyle = corNum[tier];
    ctx.fillText(NUM_TEXT[num], cx, cy + px * 0.005);
    ctx.shadowBlur = 0;
    // Unidade e rótulo.
    ctx.font = `700 ${Math.round(px * 0.11)}px Consolas, "DejaVu Sans Mono", ui-monospace, monospace`;
    ctx.fillStyle = '#8fa9b5';
    ctx.fillText('m/s', cx, cy + R * 0.9);
    tex.needsUpdate = true;
  }

  return { canvas, tex, draw };
}

// --- Relógio ------------------------------------------------------------------------------------

/**
 * Cria o relógio. `attach` encaixa no braço carregado; `update(speed, simples)` a cada quadro só
 * redesenha a tela quando o número, a faixa ou o modo de brilho mudam.
 */
export function createRelogio(cfg = RELOGIO, { doc = globalThis.document } = {}) {
  const group = new THREE.Group();
  group.name = 'relogio';
  group.matrixAutoUpdate = false;
  let screen = null;
  let screenMat = null;
  let ready = false;
  let lastNum = -1;
  let lastTier = -1;
  let lastLit = -1;
  let lastSimple = null;
  let redraws = 0;
  let triangles = 0;
  const disposables = [];

  /** Monta as malhas. `makeMaterial(params, rim)` cria o material com as luzes do braço. */
  function build(makeMaterial) {
    const C = cfg.CAIXA;
    const TL = cfg.TELA;
    const th0 = cfg.ANGULO * DEG;
    const [ra, rb] = cfg.PUNHO_RAIO;
    const T = cfg.PULSEIRA.ESPESSURA;

    // Base do mostrador no espaço do braço: X em volta do braço, Y ao longo, Z para fora.
    const P = new THREE.Vector3(Math.cos(th0) * (ra + T), cfg.Y, Math.sin(th0) * (rb + T));
    const N = new THREE.Vector3(Math.cos(th0) / ra, 0, Math.sin(th0) / rb).normalize();
    const Y = new THREE.Vector3(0, 1, 0);
    const X = new THREE.Vector3().crossVectors(Y, N).normalize();
    const face = new THREE.Group();
    face.name = 'relogio-caixa';
    face.matrix.makeBasis(X, Y, N).setPosition(P);
    face.matrixAutoUpdate = false;

    const mCaixa = makeMaterial({ name: 'RelogioCaixa', color: new THREE.Color(0.03, 0.031, 0.034), roughness: 0.58, metalness: 0.0, envMapIntensity: 0.5 }, 0.9);
    const mAro = makeMaterial({ name: 'RelogioAro', color: new THREE.Color(0.1, 0.105, 0.11), roughness: 0.34, metalness: 0.9, envMapIntensity: 1.0 }, 0.6);
    const mMetal = makeMaterial({ name: 'RelogioMetal', color: new THREE.Color(0.32, 0.33, 0.35), roughness: 0.3, metalness: 1.0, envMapIntensity: 1.1 }, 0.5);
    const weave = weaveNormalMap();
    disposables.push(weave);
    const mPulseira = makeMaterial({ name: 'RelogioPulseira', color: new THREE.Color(0.026, 0.027, 0.03), roughness: 0.86, metalness: 0.0, normalMap: weave, normalScale: new THREE.Vector2(0.9, 0.9), envMapIntensity: 0.25 }, 0.7);
    const mBorracha = makeMaterial({ name: 'RelogioBorracha', color: new THREE.Color(0.045, 0.046, 0.05), roughness: 0.7, metalness: 0.0, envMapIntensity: 0.3 }, 0.8);
    disposables.push(mCaixa, mAro, mMetal, mPulseira, mBorracha);

    // Caixa octogonal de polímero, com fundo curvo para assentar no pulso.
    const caixaGeo = merge([
      bend(extrude(chamferShape(C.MEIO_X, C.MEIO_Y, C.CHANFRO), C.ALTURA, 0.0011, 2), C.CURVA),
      bend(lugGeometry(C, 1, 0.0082, 0.0042), C.CURVA),
      bend(lugGeometry(C, 1, -0.0082, 0.0042), C.CURVA),
      bend(lugGeometry(C, -1, 0.0082, 0.0042), C.CURVA),
      bend(lugGeometry(C, -1, -0.0082, 0.0042), C.CURVA),
    ]);
    // Aro de metal escuro em volta da tela, com 4 parafusos nos chanfros.
    const hole = roundRectPath(TL.MEIO_X + 0.0006, TL.MEIO_Y + 0.0006, 0.0028);
    const aroGeo = extrude(chamferShape(C.MEIO_X - 0.0011, C.MEIO_Y - 0.0011, C.CHANFRO - 0.0006, [hole]), 0.0017, 0.0005, 2);
    aroGeo.translate(0, 0, C.ALTURA - 0.0004);
    bend(aroGeo, C.CURVA);
    const metalParts = [];
    const topZ = C.ALTURA - 0.0004 + 0.0017;
    const cxs = C.MEIO_X - C.CHANFRO * 0.42;
    const cys = C.MEIO_Y - C.CHANFRO * 0.42;
    for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const sc = new THREE.CylinderGeometry(0.00095, 0.00105, 0.0005, 10, 1);
      sc.rotateX(Math.PI / 2);
      sc.translate(sx * cxs, sy * cys, topZ + 0.0001);
      metalParts.push(bend(sc, C.CURVA));
      // fenda do parafuso
      const sl = new THREE.BoxGeometry(0.0013, 0.00025, 0.0002);
      sl.rotateZ(sx * sy * 0.7);
      sl.translate(sx * cxs, sy * cys, topZ + 0.00045);
      metalParts.push(bend(sl, C.CURVA));
    }
    // Pinos das orelhas (a pulseira passa por eles).
    for (const sx of [1, -1]) {
      const pin = new THREE.CylinderGeometry(0.0011, 0.0011, 0.0166, 10, 1);
      pin.translate(sx * (C.MEIO_X + 0.0034), 0, -0.0013);
      metalParts.push(bend(pin, C.CURVA));
    }
    const metalGeo = merge(metalParts);
    // Botões de borracha nos dois lados do braço (para o cotovelo e para a mão), com guardas.
    const btnParts = [];
    for (const sy of [1, -1]) {
      for (const bx of [-0.0068, 0.0068]) {
        const b = new THREE.BoxGeometry(0.0054, 0.0024, 0.0026, 1, 1, 1);
        b.translate(bx, sy * (C.MEIO_Y + 0.0009), C.ALTURA * 0.46);
        btnParts.push(bend(b, C.CURVA));
      }
      const guard = new THREE.BoxGeometry(0.0022, 0.0032, 0.0046);
      guard.translate(0, sy * (C.MEIO_Y + 0.0012), C.ALTURA * 0.46);
      btnParts.push(bend(guard, C.CURVA));
    }
    const btnGeo = merge(btnParts);

    // Tela (vidro escuro com a imagem acesa), um pouco abaixo do aro.
    screen = createScreen(cfg, doc);
    disposables.push(screen.tex);
    const telaGeo = new THREE.PlaneGeometry(TL.MEIO_X * 2 + 0.0012, TL.MEIO_Y * 2 + 0.0012, 8, 8);
    telaGeo.translate(0, 0, C.ALTURA + 0.0001);
    bend(telaGeo, C.CURVA);
    screenMat = makeMaterial({ name: 'RelogioTela', color: new THREE.Color(0.004, 0.006, 0.008), roughness: 0.24, metalness: 0.0, emissive: new THREE.Color(1, 1, 1), emissiveMap: screen.tex, emissiveIntensity: cfg.BRILHO.NORMAL, envMapIntensity: 0.18 }, 0);
    disposables.push(screenMat);

    const meshes = [
      new THREE.Mesh(caixaGeo, mCaixa),
      new THREE.Mesh(aroGeo, mAro),
      new THREE.Mesh(metalGeo, mMetal),
      new THREE.Mesh(btnGeo, mBorracha),
      new THREE.Mesh(telaGeo, screenMat),
    ];
    for (const m of meshes) face.add(m);

    // Pulseira: dá a volta por baixo do punho; as pontas sobem até os pinos.
    const gapArc = (C.MEIO_X + 0.0034) / Math.hypot(ra, rb) * Math.SQRT2;
    const strap = new THREE.Mesh(strapGeometry(cfg, th0, gapArc, 0.0026, { y: cfg.Y, seg: 84 }), mPulseira);
    // Passador de borracha do lado de baixo (segura a ponta da pulseira).
    const thK = th0 + Math.PI * 0.62;
    const keeper = new THREE.Mesh(
      strapGeometry(cfg, th0, 0, 0, { y: cfg.Y, w: cfg.PULSEIRA.LARGURA + 0.0018, t: cfg.PULSEIRA.ESPESSURA + 0.0018, h0: -0.0009, thA: thK, thB: thK + 0.15, seg: 4 }),
      mBorracha,
    );
    // Ponta dobrada da pulseira por cima (camada extra fina antes do passador).
    const tail = new THREE.Mesh(
      strapGeometry(cfg, th0, 0, 0, { y: cfg.Y, w: cfg.PULSEIRA.LARGURA - 0.001, t: 0.0016, h0: cfg.PULSEIRA.ESPESSURA - 0.0002, thA: thK - 0.42, thB: thK + 0.08, seg: 10 }),
      mPulseira,
    );
    group.add(strap, keeper, tail, face);
    meshes.push(strap, keeper, tail);
    triangles = 0;
    for (const m of meshes) {
      m.frustumCulled = false;
      const g = m.geometry;
      triangles += (g.index ? g.index.count : g.attributes.position.count) / 3;
      disposables.push(g);
    }
  }

  return {
    group,
    get ready() {
      return ready;
    },
    get triangles() {
      return triangles;
    },
    /** Quantas vezes a tela foi redesenhada (testes: não pode redesenhar sem mudança). */
    get redraws() {
      return redraws;
    },
    get canvas() {
      return screen?.canvas ?? null;
    },
    /**
     * Prende ao antebraço do .glb dos braços. `mesh` é a malha com pele do braço, `bone` o osso do
     * antebraço e `armOffsetX` o deslocamento do braço no .glb (x do ombro).
     */
    attach({ mesh, bone, armOffsetX, makeMaterial }) {
      if (!doc || !mesh?.skeleton || !bone) return false;
      const bi = mesh.skeleton.bones.indexOf(bone);
      if (bi < 0) return false;
      build(makeMaterial);
      // Espaço do braço (Blender, Z para cima) -> espaço da malha do .glb (Y para cima) -> osso.
      const toMesh = new THREE.Matrix4().set(1, 0, 0, armOffsetX, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1);
      group.matrix.copy(mesh.skeleton.boneInverses[bi]).multiply(mesh.bindMatrix).multiply(toMesh);
      bone.add(group);
      ready = true;
      this.update(0, false);
      return true;
    },
    /** Atualiza a tela (velocidade em m/s, `simples` = brilho reduzido). Nada é criado aqui. */
    update(speed, simples) {
      if (!ready) return;
      const num = numeroRelogio(speed);
      const tier = faixaRelogio(speed);
      const lit = segmentosRelogio(speed, SEGMENTOS, cfg.ARCO_MAX);
      const simple = !!simples;
      if (num === lastNum && tier === lastTier && lit === lastLit && simple === lastSimple) return;
      if (simple !== lastSimple) screenMat.emissiveIntensity = simple ? cfg.BRILHO.SIMPLES : cfg.BRILHO.NORMAL;
      lastNum = num;
      lastTier = tier;
      lastLit = lit;
      lastSimple = simple;
      screen.draw(num, tier, lit, simple);
      redraws++;
    },
    /** Estado da tela (depuração e testes). */
    get display() {
      return { num: lastNum, tier: lastTier, lit: lastLit, simple: lastSimple };
    },
    dispose() {
      for (const d of disposables) d.dispose?.();
      group.removeFromParent();
      ready = false;
    },
  };
}
