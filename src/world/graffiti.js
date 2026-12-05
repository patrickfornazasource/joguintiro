// Gerador de pichação procedural em Canvas 2D com semente fixa (F5-02).
// Toda letra, tag, rabisco, seta, coroa e frase de degrau é desenhada com pincel de spray à mão
// (traço irregular, tremido, espessura variando, respingos e escorridos), sem fontes limpas.
// Paleta e hierarquia seguem docs/ESTETICA.md: pichação sempre mais discreta que jogadores.

/** Paleta oficial de docs/ESTETICA.md. */
export const ESTETICA_PALETTE = Object.freeze({
  shadowFloor: '#2a2638',
  baseMid: '#6b6478',
  uvPurple: '#5b1cff',
  electricBlue: '#2a4bff',
  pink: '#ff2bd6',
  lime: '#7dff3a',
  orange: '#ff8a1f',
  cyan: '#22f2ff',
  amber: '#ffcf7a',
});

/** Frases pintadas nos degraus das escadas (F5-03). */
export const STAIR_PHRASES = Object.freeze([
  'NAO PARA DE CORRER',
  'VELOCIDADE E MUNICAO',
  'O COICE E O MOTOR',
  'CORRE OU APAGA',
  'SOBE NA PAREDE',
  'SEM FREIO NO AR',
  'DESLIZA NO CORRIMAO',
  'SUBSOLO LUZ NEGRA',
]);

const STREET_WORDS = Object.freeze([
  'SUBSOLO', 'LUZ', 'CORRE', 'NEON', 'RUSH', 'TAG', 'UV',
  'FUGA', 'NOITE', 'ZERO', 'PULA!', 'V1B3', 'CAOS', 'FREIO',
]);

/** Gerador pseudoaleatório determinístico (mulberry32): mesma semente gera sempre o mesmo desenho. */
export function createSeededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Alfabeto de spray à mão (polilinhas em 0..1, sem usar fonte de computador). */
export const GLYPHS = Object.freeze({
  A: [[[0.06, 0.98], [0.46, 0.04], [0.55, 0.02], [0.95, 0.98]], [[0.18, 0.64], [0.85, 0.56]]],
  B: [[[0.12, 0.04], [0.08, 0.98]], [[0.10, 0.06], [0.76, 0.06], [0.88, 0.25], [0.68, 0.46], [0.14, 0.48]], [[0.14, 0.48], [0.84, 0.52], [0.92, 0.78], [0.68, 0.96], [0.08, 0.96]]],
  C: [[[0.88, 0.18], [0.52, 0.03], [0.14, 0.22], [0.08, 0.58], [0.22, 0.92], [0.62, 0.97], [0.92, 0.80]]],
  D: [[[0.14, 0.04], [0.10, 0.96]], [[0.12, 0.05], [0.68, 0.09], [0.92, 0.36], [0.86, 0.78], [0.55, 0.96], [0.10, 0.95]]],
  E: [[[0.16, 0.05], [0.12, 0.96]], [[0.14, 0.06], [0.90, 0.04]], [[0.14, 0.49], [0.76, 0.46]], [[0.12, 0.95], [0.92, 0.92]]],
  F: [[[0.16, 0.05], [0.10, 0.97]], [[0.14, 0.06], [0.90, 0.04]], [[0.14, 0.50], [0.76, 0.46]]],
  G: [[[0.88, 0.16], [0.50, 0.02], [0.14, 0.24], [0.08, 0.64], [0.28, 0.95], [0.78, 0.94], [0.92, 0.56], [0.54, 0.54]]],
  H: [[[0.14, 0.04], [0.10, 0.97]], [[0.86, 0.03], [0.84, 0.97]], [[0.12, 0.50], [0.86, 0.46]]],
  I: [[[0.26, 0.06], [0.76, 0.04]], [[0.50, 0.05], [0.48, 0.95]], [[0.24, 0.95], [0.78, 0.94]]],
  J: [[[0.26, 0.06], [0.84, 0.04]], [[0.66, 0.05], [0.64, 0.78], [0.44, 0.97], [0.18, 0.90], [0.12, 0.72]]],
  K: [[[0.14, 0.04], [0.12, 0.97]], [[0.88, 0.04], [0.16, 0.52], [0.92, 0.97]]],
  L: [[[0.16, 0.04], [0.12, 0.95], [0.92, 0.93]]],
  M: [[[0.08, 0.97], [0.14, 0.05], [0.50, 0.60], [0.84, 0.04], [0.92, 0.97]]],
  N: [[[0.12, 0.97], [0.14, 0.05], [0.84, 0.95], [0.88, 0.04]]],
  O: [[[0.48, 0.04], [0.14, 0.22], [0.08, 0.62], [0.28, 0.94], [0.68, 0.95], [0.92, 0.66], [0.86, 0.22], [0.48, 0.04]]],
  P: [[[0.14, 0.97], [0.14, 0.05], [0.74, 0.06], [0.90, 0.26], [0.76, 0.52], [0.16, 0.54]]],
  Q: [[[0.48, 0.04], [0.14, 0.24], [0.10, 0.66], [0.34, 0.94], [0.74, 0.92], [0.92, 0.58], [0.82, 0.18], [0.48, 0.04]], [[0.58, 0.66], [0.96, 0.98]]],
  R: [[[0.14, 0.97], [0.14, 0.05], [0.74, 0.06], [0.88, 0.26], [0.72, 0.50], [0.16, 0.52]], [[0.46, 0.50], [0.92, 0.97]]],
  S: [[[0.86, 0.14], [0.52, 0.03], [0.16, 0.16], [0.18, 0.40], [0.78, 0.56], [0.88, 0.80], [0.52, 0.97], [0.12, 0.86]]],
  T: [[[0.06, 0.07], [0.94, 0.04]], [[0.50, 0.06], [0.46, 0.97]]],
  U: [[[0.14, 0.05], [0.14, 0.74], [0.36, 0.96], [0.70, 0.95], [0.86, 0.72], [0.86, 0.04]]],
  V: [[[0.10, 0.05], [0.48, 0.96], [0.90, 0.04]]],
  W: [[[0.06, 0.05], [0.24, 0.96], [0.50, 0.44], [0.74, 0.96], [0.94, 0.05]]],
  X: [[[0.10, 0.05], [0.90, 0.96]], [[0.88, 0.05], [0.10, 0.96]]],
  Y: [[[0.10, 0.05], [0.48, 0.50], [0.90, 0.04]], [[0.48, 0.50], [0.46, 0.97]]],
  Z: [[[0.10, 0.07], [0.90, 0.05], [0.10, 0.95], [0.92, 0.93]]],
  0: [[[0.48, 0.05], [0.16, 0.26], [0.14, 0.72], [0.46, 0.96], [0.82, 0.76], [0.84, 0.24], [0.48, 0.05]], [[0.24, 0.76], [0.76, 0.24]]],
  1: [[[0.26, 0.26], [0.54, 0.05], [0.52, 0.96]], [[0.24, 0.95], [0.80, 0.94]]],
  2: [[[0.14, 0.24], [0.46, 0.04], [0.82, 0.16], [0.84, 0.42], [0.14, 0.94], [0.90, 0.94]]],
  3: [[[0.16, 0.12], [0.68, 0.04], [0.86, 0.24], [0.48, 0.48], [0.86, 0.66], [0.76, 0.94], [0.16, 0.90]]],
  4: [[[0.72, 0.96], [0.70, 0.05], [0.12, 0.64], [0.92, 0.62]]],
  5: [[[0.84, 0.06], [0.20, 0.08], [0.16, 0.46], [0.76, 0.46], [0.88, 0.74], [0.56, 0.96], [0.14, 0.88]]],
  6: [[[0.80, 0.08], [0.34, 0.12], [0.12, 0.56], [0.24, 0.92], [0.74, 0.94], [0.88, 0.66], [0.56, 0.48], [0.14, 0.58]]],
  7: [[[0.12, 0.08], [0.88, 0.05], [0.34, 0.96]]],
  8: [[[0.48, 0.48], [0.18, 0.28], [0.48, 0.04], [0.82, 0.24], [0.48, 0.48], [0.14, 0.72], [0.48, 0.96], [0.86, 0.74], [0.48, 0.48]]],
  9: [[[0.84, 0.46], [0.44, 0.50], [0.14, 0.30], [0.44, 0.04], [0.84, 0.22], [0.82, 0.74], [0.46, 0.96], [0.18, 0.88]]],
  '!': [[[0.52, 0.04], [0.48, 0.68]], [[0.46, 0.86], [0.52, 0.96]]],
  '-': [[[0.18, 0.52], [0.82, 0.48]]],
  '/': [[[0.82, 0.06], [0.18, 0.95]]],
});

function defaultMakeCanvas(w, h) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function hexToRgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgba(hex, a) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

/** Atenua a saturação misturando com o tom médio da parede (#6b6478) para manter hierarquia. */
function muteHex(hex, amount = 0) {
  if (amount <= 0) return hex;
  const [r, g, b] = hexToRgb(hex);
  const rr = Math.round(r + (107 - r) * amount);
  const gg = Math.round(g + (100 - g) * amount);
  const bb = Math.round(b + (120 - b) * amount);
  return `#${((1 << 24) | (rr << 16) | (gg << 8) | bb).toString(16).slice(1)}`;
}

function airbrush(ctx, x, y, radius, color, alpha = 0.22) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, rgba(color, alpha));
  g.addColorStop(0.55, rgba(color, alpha * 0.32));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

function sprayCloud(ctx, x, y, radius, color, count, rng, alphaMax = 0.32) {
  const [r, g, b] = hexToRgb(color);
  for (let i = 0; i < count; i++) {
    const a = rng() * Math.PI * 2;
    const d = Math.pow(rng(), 0.7) * radius;
    const px = x + Math.cos(a) * d;
    const py = y + Math.sin(a) * d;
    const sz = 1 + rng() * 2.8;
    const al = (1 - d / radius) * alphaMax * (0.35 + rng() * 0.65);
    ctx.fillStyle = `rgba(${r},${g},${b},${al.toFixed(3)})`;
    ctx.fillRect(px, py, sz, sz);
  }
}

function drawDrip(ctx, eCtx, x, y, color, rng, emissiveAlpha = 0.45, scale = 1) {
  const len = (12 + Math.pow(rng(), 1.45) * 125) * scale;
  const thick = (1.5 + rng() * 4.5) * Math.sqrt(scale);
  const w1 = (rng() - 0.5) * 6;
  const w2 = (rng() - 0.5) * 8;

  const paint = (target, alpha) => {
    target.save();
    target.strokeStyle = rgba(color, alpha);
    target.fillStyle = rgba(color, alpha);
    target.lineCap = 'round';
    target.lineWidth = thick * 1.12;
    target.beginPath();
    target.moveTo(x, y);
    target.quadraticCurveTo(x + w1, y + len * 0.45, x + w2 * 0.5, y + len * 0.88);
    target.stroke();
    target.lineWidth = thick * 0.68;
    target.beginPath();
    target.moveTo(x + w2 * 0.5, y + len * 0.85);
    target.lineTo(x + w2 * 0.6, y + len);
    target.stroke();
    target.beginPath();
    target.ellipse(x + w2 * 0.6, y + len + thick * 0.32, thick * 0.8, thick * 1.05, 0, 0, Math.PI * 2);
    target.fill();
    target.restore();
  };
  paint(ctx, 0.85);
  if (eCtx && emissiveAlpha > 0) paint(eCtx, emissiveAlpha);
}

function sprayPolyline(ctx, eCtx, pts, opts) {
  const {
    color,
    outlineColor = '#140f20',
    width = 10,
    wobble = 2.4,
    spatter = 0.9,
    dripChance = 0.06,
    emissiveAlpha = 0.42,
    alpha = 0.88,
    outlined = true,
    rng,
  } = opts;

  if (pts.length < 2) return;

  const samples = [];
  const phase = rng() * 10;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(2, Math.ceil(dist / Math.max(2.6, width * 0.32)));
    for (let s = 0; s <= steps; s++) {
      if (i > 0 && s === 0) continue;
      const t = s / steps;
      const u = (i + t) / (pts.length - 1);
      const jx = (rng() - 0.5) * wobble * 2 + Math.sin(u * 14 + phase) * wobble * 0.5;
      const jy = (rng() - 0.5) * wobble * 2 + Math.cos(u * 11 + phase) * wobble * 0.5;
      const taper = 0.72 + 0.36 * Math.sin(u * Math.PI) + (rng() - 0.5) * 0.34;
      samples.push({
        x: x0 + (x1 - x0) * t + jx,
        y: y0 + (y1 - y0) * t + jy,
        r: Math.max(1.4, width * 0.5 * taper),
      });
    }
  }

  const [cr, cg, cb] = hexToRgb(color);
  const [or, og, ob] = hexToRgb(outlineColor);

  // Névoa suave de spray ao redor do traço
  for (let i = 0; i < samples.length; i += 3) {
    const p = samples[i];
    const mistR = p.r * (2.0 + rng() * 0.85);
    const g = ctx.createRadialGradient(p.x, p.y, p.r * 0.3, p.x, p.y, mistR);
    g.addColorStop(0, `rgba(${cr},${cg},${cb},${(0.18 * alpha).toFixed(3)})`);
    g.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, mistR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Contorno escuro irregular deslocado
  if (outlined) {
    ctx.fillStyle = `rgba(${or},${og},${ob},${Math.min(0.94, alpha + 0.08).toFixed(3)})`;
    for (const p of samples) {
      const ox = 2.0 + (rng() - 0.5) * 2.0;
      const oy = 2.5 + (rng() - 0.5) * 2.0;
      const rr = p.r * (1.36 + (rng() - 0.5) * 0.24);
      ctx.beginPath();
      ctx.ellipse(p.x + ox, p.y + oy, rr, rr * (0.85 + rng() * 0.3), rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Corpo de tinta irregular + respingos nas bordas + escorridos
  for (const p of samples) {
    ctx.fillStyle = `rgba(${cr},${cg},${cb},${(alpha * (0.76 + rng() * 0.24)).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, p.r * (0.9 + rng() * 0.24), p.r * (0.82 + rng() * 0.28), rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();

    const dotCount = Math.round(spatter * (1.2 + rng() * 2.2));
    for (let d = 0; d < dotCount; d++) {
      const ang = rng() * Math.PI * 2;
      const dist = p.r * (0.85 + rng() * 1.45);
      const sz = 1 + rng() * 2.0;
      ctx.fillStyle = `rgba(${cr},${cg},${cb},${(alpha * (0.24 + rng() * 0.42)).toFixed(3)})`;
      ctx.fillRect(p.x + Math.cos(ang) * dist, p.y + Math.sin(ang) * dist, sz, sz);
    }

    if (eCtx && emissiveAlpha > 0) {
      eCtx.fillStyle = `rgba(${cr},${cg},${cb},${(emissiveAlpha * (0.7 + rng() * 0.3)).toFixed(3)})`;
      eCtx.beginPath();
      eCtx.arc(p.x, p.y, p.r * 0.9, 0, Math.PI * 2);
      eCtx.fill();
    }

    if (rng() < dripChance) {
      drawDrip(ctx, eCtx, p.x + (rng() - 0.5) * p.r, p.y + p.r * 0.5, color, rng, emissiveAlpha * 0.9, Math.max(0.5, width / 13));
    }
  }
}

/** Desenha uma palavra ou frase 100% em spray à mão (sem fontes limpas). */
export function drawHandSprayedWord(ctx, eCtx, text, x, y, opts) {
  const {
    charH = 60,
    charW = 38,
    color = ESTETICA_PALETTE.pink,
    accentColor = null,
    outlineColor = '#120d1e',
    angle = 0,
    style = 'tag',
    emissiveAlpha = 0.42,
    alpha = 0.9,
    rng,
  } = opts;

  const chars = [...text.toUpperCase()];
  const overlap = style === 'throwup' ? 0.78 : style === 'riser' ? 0.92 : 0.84;
  const totalW = chars.length * charW * overlap;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const tp = (lx, ly) => [x + lx * cos - ly * sin, y + lx * sin + ly * cos];

  if (style === 'throwup') {
    airbrush(ctx, x, y, Math.max(totalW * 0.62, charH), color, 0.2 * alpha);
  }

  let cursorX = -totalW * 0.5;
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === ' ') {
      cursorX += charW * 0.55;
      continue;
    }
    const strokes = GLYPHS[ch];
    if (!strokes) {
      cursorX += charW * 0.5;
      continue;
    }

    const lScaleX = 0.84 + rng() * 0.34;
    const lScaleY = 0.84 + rng() * 0.34;
    const lTilt = (rng() - 0.5) * (style === 'riser' ? 0.20 : 0.34);
    const lBounceY = (rng() - 0.5) * charH * (style === 'riser' ? 0.14 : 0.25);
    const slant = -0.15 + (rng() - 0.5) * 0.22;

    const cw = charW * lScaleX;
    const chH = charH * lScaleY;
    const lcx = cursorX + cw * 0.5;
    const lc = Math.cos(lTilt);
    const ls = Math.sin(lTilt);

    const strokeW =
      style === 'throwup' ? Math.max(10, charH * 0.24)
      : style === 'riser' ? Math.max(6.5, charH * 0.15)
      : Math.max(4.0, charH * 0.105);

    for (const stroke of strokes) {
      const worldPts = stroke.map(([gx, gy]) => {
        const sx = (gx - 0.5) * cw + (0.5 - gy) * chH * slant;
        const sy = (gy - 0.5) * chH;
        return tp(lcx + sx * lc - sy * ls, lBounceY + sx * ls + sy * lc);
      });

      sprayPolyline(ctx, eCtx, worldPts, {
        color,
        outlineColor,
        width: strokeW,
        wobble: style === 'throwup' ? strokeW * 0.18 : strokeW * 0.24,
        spatter: style === 'throwup' ? 1.3 : 1.0,
        dripChance: style === 'throwup' ? 0.08 : style === 'riser' ? 0.04 : 0.055,
        emissiveAlpha,
        alpha,
        outlined: true,
        rng,
      });

      if (style === 'throwup' && accentColor) {
        const hiPts = worldPts.map(([px, py]) => [px - strokeW * 0.16, py - strokeW * 0.16]);
        sprayPolyline(ctx, null, hiPts, {
          color: accentColor,
          width: strokeW * 0.3,
          wobble: strokeW * 0.12,
          spatter: 0.3,
          dripChance: 0,
          emissiveAlpha: 0,
          alpha: 0.45,
          outlined: false,
          rng,
        });
      }
    }

    cursorX += charW * overlap * (0.86 + rng() * 0.28);
  }

  if (style === 'tag' && rng() > 0.3) {
    const uy = charH * 0.58;
    const p0 = tp(-totalW * 0.52, uy + (rng() - 0.5) * 12);
    const p1 = tp(0, uy + charH * (0.14 + rng() * 0.12));
    const p2 = tp(totalW * 0.58, uy - (rng() - 0.5) * 14);
    const a1 = tp(totalW * 0.44, uy - charH * 0.16);
    const a2 = tp(totalW * 0.44, uy + charH * 0.16);
    sprayPolyline(ctx, eCtx, [p0, p1, p2], {
      color, outlineColor, width: Math.max(3.5, charH * 0.085), wobble: 2.2, spatter: 0.9, dripChance: 0.05, emissiveAlpha, alpha: alpha * 0.88, outlined: true, rng,
    });
    sprayPolyline(ctx, eCtx, [a1, p2, a2], {
      color, outlineColor, width: Math.max(3.0, charH * 0.075), wobble: 1.6, spatter: 0.7, dripChance: 0.03, emissiveAlpha, alpha: alpha * 0.88, outlined: true, rng,
    });
  }
}

function drawSprayCrown(ctx, eCtx, x, y, size, color, rng, emissiveAlpha = 0.5) {
  const ang = (rng() - 0.5) * 0.38;
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const tp = (lx, ly) => [x + lx * c - ly * s, y + lx * s + ly * c];
  const pts = [
    tp(-size * 0.55, size * 0.30),
    tp(-size * 0.68, -size * 0.26),
    tp(-size * 0.22, size * 0.06),
    tp(0, -size * 0.48),
    tp(size * 0.24, size * 0.04),
    tp(size * 0.66, -size * 0.24),
    tp(size * 0.54, size * 0.28),
    tp(-size * 0.55, size * 0.30),
  ];
  sprayPolyline(ctx, eCtx, pts, {
    color, width: Math.max(4.5, size * 0.09), wobble: size * 0.03, spatter: 1.1, dripChance: 0.06, emissiveAlpha, alpha: 0.88, outlined: true, rng,
  });
  sprayPolyline(ctx, eCtx, [tp(-size * 0.6, size * 0.42), tp(size * 0.62, size * 0.38)], {
    color, width: Math.max(3.8, size * 0.075), wobble: size * 0.025, spatter: 0.9, dripChance: 0.07, emissiveAlpha, alpha: 0.88, outlined: true, rng,
  });
}

function drawSprayArrow(ctx, eCtx, x, y, len, angle, color, rng, emissiveAlpha = 0.44) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const tp = (lx, ly) => [x + lx * c - ly * s, y + lx * s + ly * c];
  const bend = (rng() - 0.5) * len * 0.38;
  const w = Math.max(4.5, len * 0.075);
  sprayPolyline(ctx, eCtx, [tp(-len * 0.5, 0), tp(-len * 0.1, bend), tp(len * 0.5, 0)], {
    color, width: w, wobble: 3.0, spatter: 1.1, dripChance: 0.05, emissiveAlpha, alpha: 0.86, outlined: true, rng,
  });
  sprayPolyline(ctx, eCtx, [tp(len * 0.24, -len * 0.2), tp(len * 0.52, 0), tp(len * 0.22, len * 0.22)], {
    color, width: w, wobble: 2.4, spatter: 1.0, dripChance: 0.04, emissiveAlpha, alpha: 0.86, outlined: true, rng,
  });
}

function drawWildScribble(ctx, eCtx, x, y, size, color, rng, emissiveAlpha = 0.4) {
  const kind = Math.floor(rng() * 4);
  if (kind === 1) {
    sprayPolyline(ctx, eCtx, [[x - size * 0.65, y - size * 0.45], [x + size * 0.65, y + size * 0.45]], {
      color, width: Math.max(4.5, size * 0.09), wobble: 3.6, spatter: 1.2, dripChance: 0.07, emissiveAlpha, alpha: 0.84, outlined: true, rng,
    });
    sprayPolyline(ctx, eCtx, [[x + size * 0.58, y - size * 0.48], [x - size * 0.62, y + size * 0.42]], {
      color, width: Math.max(4.5, size * 0.09), wobble: 3.6, spatter: 1.2, dripChance: 0.07, emissiveAlpha, alpha: 0.84, outlined: true, rng,
    });
    return;
  }
  if (kind === 2) {
    const rays = 5 + Math.floor(rng() * 4);
    for (let r = 0; r < rays; r++) {
      const a = (r / rays) * Math.PI * 2 + (rng() - 0.5) * 0.35;
      const rr = size * (0.45 + rng() * 0.45);
      sprayPolyline(ctx, eCtx, [[x, y], [x + Math.cos(a) * rr, y + Math.sin(a) * rr]], {
        color, width: Math.max(3.8, size * 0.07), wobble: 2.5, spatter: 1.0, dripChance: 0.04, emissiveAlpha, alpha: 0.82, outlined: true, rng,
      });
    }
    return;
  }
  const pts = [];
  if (kind === 0) {
    let cx = x - size * 0.8;
    let cy = y + (rng() - 0.5) * size * 0.4;
    pts.push([cx, cy]);
    const segs = 5 + Math.floor(rng() * 5);
    for (let i = 0; i < segs; i++) {
      cx += size * (0.2 + rng() * 0.35) * (rng() > 0.2 ? 1 : -0.6);
      cy += (i % 2 === 0 ? -1 : 1) * size * (0.22 + rng() * 0.55);
      pts.push([cx, cy]);
    }
  } else {
    const count = 6 + Math.floor(rng() * 4);
    for (let i = 0; i <= count; i++) {
      const a = (i / count) * Math.PI * 2.4 + rng() * 0.5;
      pts.push([x + Math.cos(a) * size * (0.35 + rng() * 0.65), y + Math.sin(a) * size * (0.28 + rng() * 0.55)]);
    }
  }
  sprayPolyline(ctx, eCtx, pts, {
    color, width: Math.max(4.0, size * 0.085), wobble: 3.2, spatter: 1.2, dripChance: 0.06, emissiveAlpha, alpha: 0.85, outlined: true, rng,
  });
}

function drawWildstyleBlob(ctx, eCtx, cx, cy, rad, fillColor, rng, emissiveAlpha = 0.34) {
  const pts = [];
  const count = 8 + Math.floor(rng() * 4);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.32;
    const r = rad * (0.48 + rng() * 0.64);
    pts.push([cx + Math.cos(a) * r * 1.28, cy + Math.sin(a) * r * 0.82]);
  }
  pts.push(pts[0]);

  airbrush(ctx, cx, cy, rad * 1.3, fillColor, 0.22);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const cur = pts[i];
    ctx.quadraticCurveTo(prev[0], prev[1], (prev[0] + cur[0]) * 0.5, (prev[1] + cur[1]) * 0.5);
  }
  ctx.closePath();
  ctx.fillStyle = rgba(fillColor, 0.64);
  ctx.fill();
  ctx.restore();

  if (eCtx && emissiveAlpha > 0) {
    eCtx.save();
    eCtx.beginPath();
    eCtx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) eCtx.lineTo(pts[i][0], pts[i][1]);
    eCtx.closePath();
    eCtx.fillStyle = rgba(fillColor, emissiveAlpha * 0.52);
    eCtx.fill();
    eCtx.restore();
  }

  sprayPolyline(ctx, null, pts, {
    color: '#140f20', width: 9 + rng() * 4.5, wobble: 3.5, spatter: 1.0, dripChance: 0.03, emissiveAlpha: 0, alpha: 0.9, outlined: false, rng,
  });
  for (let d = 0; d < 3 + Math.floor(rng() * 4); d++) {
    drawDrip(ctx, eCtx, cx + (rng() - 0.5) * rad * 1.3, cy + rad * (0.1 + rng() * 0.4), fillColor, rng, emissiveAlpha, 0.7 + rng() * 0.65);
  }
}

/** Aplica camadas densas de pichação à mão sobre um canvas base (tijolo ou concreto). */
function paintDenseGraffitiLayers(ctx, eCtx, W, H, seed, opts = {}) {
  const rng = createSeededRng(seed);
  const mute = opts.mute ?? 0.22; // atenua saturação para jogadores sempre vencerem o fundo
  const emScale = opts.emissiveScale ?? 0.45;
  const scale = W / 1024;

  const pink = muteHex(ESTETICA_PALETTE.pink, mute);
  const lime = muteHex(ESTETICA_PALETTE.lime, mute);
  const cyan = muteHex(ESTETICA_PALETTE.cyan, mute + 0.08);
  const orange = muteHex(ESTETICA_PALETTE.orange, mute + 0.08);
  const blue = muteHex(ESTETICA_PALETTE.electricBlue, mute + 0.06);
  const palette = opts.pinkGreenHeavy ? [pink, lime, pink, lime, cyan, orange, blue] : [pink, lime, cyan, orange, blue];

  // Camada 1: névoas antigas e tags apagadas por baixo
  for (let i = 0; i < 14; i++) {
    const col = palette[i % palette.length];
    airbrush(ctx, rng() * W, rng() * H, (95 + rng() * 130) * scale, col, 0.22);
    airbrush(eCtx, rng() * W, rng() * H, (80 + rng() * 100) * scale, col, 0.09 * emScale);
  }
  for (let i = 0; i < 5; i++) {
    drawHandSprayedWord(ctx, eCtx, STREET_WORDS[Math.floor(rng() * STREET_WORDS.length)], (130 + rng() * 764) * scale, (120 + rng() * 784) * scale, {
      charH: (68 + rng() * 44) * scale,
      charW: (42 + rng() * 22) * scale,
      color: palette[i % palette.length],
      angle: (rng() - 0.5) * 0.45,
      style: 'throwup',
      emissiveAlpha: 0.24 * emScale,
      alpha: 0.52,
      rng,
    });
  }

  // Camada 2: manchas wildstyle com contorno preto grosso
  for (let i = 0; i < 7; i++) {
    drawWildstyleBlob(ctx, eCtx, (100 + rng() * 824) * scale, (100 + rng() * 824) * scale, (72 + rng() * 80) * scale, palette[i % palette.length], rng, 0.36 * emScale);
  }

  // Camada 3: throw-ups grandes sobrepostos
  for (let i = 0; i < 6; i++) {
    const col = palette[i % palette.length];
    drawHandSprayedWord(ctx, eCtx, STREET_WORDS[(i * 3 + seed) % STREET_WORDS.length], (130 + rng() * 764) * scale, (130 + rng() * 764) * scale, {
      charH: (74 + rng() * 48) * scale,
      charW: (44 + rng() * 24) * scale,
      color: col,
      accentColor: '#ffffff',
      angle: (rng() - 0.5) * 0.42,
      style: 'throwup',
      emissiveAlpha: 0.52 * emScale,
      alpha: 0.85,
      rng,
    });
  }

  // Camada 4: tags rápidas, rabiscos, riscos em X, setas e coroas por cima de tudo
  for (let i = 0; i < 11; i++) {
    drawHandSprayedWord(ctx, eCtx, STREET_WORDS[Math.floor(rng() * STREET_WORDS.length)], (90 + rng() * 844) * scale, (90 + rng() * 844) * scale, {
      charH: (38 + rng() * 32) * scale,
      charW: (25 + rng() * 17) * scale,
      color: palette[Math.floor(rng() * palette.length)],
      angle: (rng() - 0.5) * 0.55,
      style: 'tag',
      emissiveAlpha: 0.56 * emScale,
      alpha: 0.88,
      rng,
    });
  }
  for (let i = 0; i < 10; i++) {
    drawWildScribble(ctx, eCtx, (80 + rng() * 864) * scale, (80 + rng() * 864) * scale, (50 + rng() * 68) * scale, palette[i % palette.length], rng, 0.46 * emScale);
  }
  for (let i = 0; i < 5; i++) {
    drawSprayArrow(ctx, eCtx, (110 + rng() * 804) * scale, (110 + rng() * 804) * scale, (92 + rng() * 88) * scale, (rng() - 0.5) * 2.4, palette[i % palette.length], rng, 0.5 * emScale);
  }
  for (let i = 0; i < 3; i++) {
    drawSprayCrown(ctx, eCtx, (120 + rng() * 784) * scale, (100 + rng() * 824) * scale, (62 + rng() * 48) * scale, i % 2 === 0 ? pink : lime, rng, 0.55 * emScale);
  }

  // Camada 5: escorridos irregulares e respingos espalhados
  for (let i = 0; i < 28; i++) {
    drawDrip(ctx, eCtx, rng() * W, rng() * (H * 0.75), palette[i % palette.length], rng, 0.52 * emScale, (0.65 + rng() * 1.1) * scale);
  }
  for (let i = 0; i < 14; i++) {
    sprayCloud(ctx, rng() * W, rng() * H, (50 + rng() * 60) * scale, palette[i % palette.length], 75, rng, 0.30);
  }
}

/** Texturas de parede de tijolo de subsolo com pichação densa à mão (F5-02 / F5-04). */
export function generateBrickGraffitiTextures(seed = 101, opts = {}) {
  const size = opts.size ?? 768;
  const makeCanvas = opts.makeCanvas ?? defaultMakeCanvas;
  const colorCanvas = makeCanvas(size, size);
  const bumpCanvas = makeCanvas(size, size);
  const emissiveCanvas = makeCanvas(size, size);
  if (!colorCanvas || !bumpCanvas || !emissiveCanvas) return null;

  const ctx = colorCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const eCtx = emissiveCanvas.getContext('2d');
  const rng = createSeededRng(seed);

  ctx.fillStyle = '#474156';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#242424';
  bCtx.fillRect(0, 0, size, size);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  const rows = opts.rows ?? 26;
  const cols = opts.cols ?? 11;
  const brickH = size / rows;
  const brickW = size / cols;
  const mortar = Math.max(3, size * 0.0048);

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (brickW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * brickW + offset;
      const by = r * brickH;
      const tone = 96 + Math.floor(rng() * 34);
      const rCol = Math.min(255, tone + Math.floor((rng() - 0.35) * 16));
      const gCol = Math.min(255, tone - 6 + Math.floor((rng() - 0.5) * 12));
      const bCol = Math.min(255, tone + 16 + Math.floor((rng() - 0.5) * 18));
      ctx.fillStyle = `rgb(${rCol},${gCol},${bCol})`;
      ctx.fillRect(bx + mortar, by + mortar, brickW - mortar * 2, brickH - mortar * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(bx + mortar, by + mortar, brickW - mortar * 2, 2.5);
      ctx.fillStyle = 'rgba(22,18,36,0.22)';
      ctx.fillRect(bx + mortar, by + brickH - mortar - 2.5, brickW - mortar * 2, 2.5);

      const bh = 180 + Math.floor(rng() * 58);
      bCtx.fillStyle = `rgb(${bh},${bh},${bh})`;
      bCtx.fillRect(bx + mortar, by + mortar, brickW - mortar * 2, brickH - mortar * 2);
    }
  }
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(25,20,40,0.07)';
    ctx.fillRect(rng() * size, rng() * size, 2, 2);
  }

  paintDenseGraffitiLayers(ctx, eCtx, size, size, seed + 7, {
    pinkGreenHeavy: true,
    mute: opts.mute ?? 0.22,
    emissiveScale: opts.emissiveScale ?? 0.46,
  });

  // Re-marca rejunte por cima da tinta para os tijolos continuarem legíveis
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = 'rgba(38,34,52,0.44)';
  for (let r = 0; r < rows; r++) {
    const by = r * brickH;
    ctx.fillRect(0, by - 1, size, mortar);
    const offset = (r % 2) * (brickW * 0.5);
    for (let c = -1; c <= cols; c++) {
      ctx.fillRect(c * brickW + offset - 1, by, mortar, brickH);
    }
  }
  ctx.restore();

  eCtx.save();
  eCtx.fillStyle = 'rgba(0,0,0,0.52)';
  for (let r = 0; r < rows; r++) eCtx.fillRect(0, r * brickH - 1, size, mortar);
  eCtx.restore();

  return { colorCanvas, bumpCanvas, emissiveCanvas };
}

/** Texturas de parede de concreto de subsolo com pichação densa à mão (F5-02 / F5-04). */
export function generateConcreteGraffitiTextures(seed = 202, opts = {}) {
  const size = opts.size ?? 768;
  const makeCanvas = opts.makeCanvas ?? defaultMakeCanvas;
  const colorCanvas = makeCanvas(size, size);
  const bumpCanvas = makeCanvas(size, size);
  const emissiveCanvas = makeCanvas(size, size);
  if (!colorCanvas || !bumpCanvas || !emissiveCanvas) return null;

  const ctx = colorCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const eCtx = emissiveCanvas.getContext('2d');
  const rng = createSeededRng(seed);

  ctx.fillStyle = ESTETICA_PALETTE.baseMid;
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  const step = size / 4;
  ctx.strokeStyle = 'rgba(42,38,56,0.34)';
  ctx.lineWidth = 3;
  bCtx.strokeStyle = '#383838';
  bCtx.lineWidth = 3;
  for (let k = step; k < size; k += step) {
    ctx.beginPath(); ctx.moveTo(k, 0); ctx.lineTo(k, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, k); ctx.lineTo(size, k); ctx.stroke();
    bCtx.beginPath(); bCtx.moveTo(k, 0); bCtx.lineTo(k, size); bCtx.stroke();
    bCtx.beginPath(); bCtx.moveTo(0, k); bCtx.lineTo(size, k); bCtx.stroke();
  }
  for (let i = 0; i < 45; i++) {
    const mx = rng() * size;
    const my = rng() * size;
    const mr = (30 + rng() * 100) * (size / 768);
    const g = ctx.createRadialGradient(mx, my, 0, mx, my, mr);
    g.addColorStop(0, rng() > 0.5 ? 'rgba(182,174,198,0.12)' : 'rgba(42,38,56,0.16)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
  }
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(30,24,42,0.06)';
    ctx.fillRect(rng() * size, rng() * size, 2, 2);
  }

  paintDenseGraffitiLayers(ctx, eCtx, size, size, seed + 13, {
    pinkGreenHeavy: false,
    mute: opts.mute ?? 0.24,
    emissiveScale: opts.emissiveScale ?? 0.42,
  });

  return { colorCanvas, bumpCanvas, emissiveCanvas };
}

/** Textura de chão/topo de concreto limpo com manchas sutis e respingos leves (mantém piso legível). */
export function generateFloorConcreteTextures(seed = 303, opts = {}) {
  const size = opts.size ?? 512;
  const makeCanvas = opts.makeCanvas ?? defaultMakeCanvas;
  const colorCanvas = makeCanvas(size, size);
  const bumpCanvas = makeCanvas(size, size);
  if (!colorCanvas || !bumpCanvas) return null;

  const ctx = colorCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const rng = createSeededRng(seed);

  ctx.fillStyle = '#655f73';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  const step = size / 4;
  ctx.strokeStyle = 'rgba(42,38,56,0.32)';
  ctx.lineWidth = 2.5;
  bCtx.strokeStyle = '#404040';
  bCtx.lineWidth = 2.5;
  for (let k = 0; k <= size; k += step) {
    ctx.beginPath(); ctx.moveTo(k, 0); ctx.lineTo(k, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, k); ctx.lineTo(size, k); ctx.stroke();
    bCtx.beginPath(); bCtx.moveTo(k, 0); bCtx.lineTo(k, size); bCtx.stroke();
    bCtx.beginPath(); bCtx.moveTo(0, k); bCtx.lineTo(size, k); bCtx.stroke();
  }
  for (let i = 0; i < 40; i++) {
    const mx = rng() * size;
    const my = rng() * size;
    const mr = 25 + rng() * 75;
    const g = ctx.createRadialGradient(mx, my, 0, mx, my, mr);
    g.addColorStop(0, rng() > 0.5 ? 'rgba(170,164,186,0.1)' : 'rgba(42,38,56,0.14)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
  }
  const cols = [ESTETICA_PALETTE.pink, ESTETICA_PALETTE.lime, ESTETICA_PALETTE.cyan, ESTETICA_PALETTE.orange];
  for (let i = 0; i < 12; i++) {
    sprayCloud(ctx, rng() * size, rng() * size, 18 + rng() * 34, cols[i % cols.length], 24, rng, 0.16);
  }
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(26,22,38,0.055)';
    ctx.fillRect(rng() * size, rng() * size, 2, 2);
  }

  return { colorCanvas, bumpCanvas };
}

/** Textura de metal escuro escovado para corrimãos e bases de plataforma de salto (F5-04). */
export function generateDarkMetalTextures(seed = 404, opts = {}) {
  const size = opts.size ?? 256;
  const makeCanvas = opts.makeCanvas ?? defaultMakeCanvas;
  const colorCanvas = makeCanvas(size, size);
  const bumpCanvas = makeCanvas(size, size);
  if (!colorCanvas || !bumpCanvas) return null;

  const ctx = colorCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const rng = createSeededRng(seed);

  ctx.fillStyle = '#332e42';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 2) {
    const delta = Math.floor((rng() - 0.5) * 18);
    ctx.fillStyle = delta > 0 ? `rgba(180,175,205,${(delta / 240).toFixed(3)})` : `rgba(16,12,26,${(-delta / 220).toFixed(3)})`;
    ctx.fillRect(0, y, size, 2);
    const bv = 128 + delta * 2;
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(0, y, size, 2);
  }
  // Pontos sutis de ferrugem / desgaste urbano
  for (let i = 0; i < 16; i++) {
    airbrush(ctx, rng() * size, rng() * size, 12 + rng() * 24, '#6e4736', 0.14);
  }

  return { colorCanvas, bumpCanvas };
}

/**
 * Atlas vertical único (1024x1024) com todas as frases de degrau pintadas à mão (F5-03).
 * Todos os degraus compartilham a mesma textura e material (desempenho de 60 FPS).
 */
export function generateStairPhraseAtlas(phrases = STAIR_PHRASES, seed = 505, opts = {}) {
  const W = 1024;
  const count = phrases.length;
  const rowH = 128;
  const H = rowH * count;
  const makeCanvas = opts.makeCanvas ?? defaultMakeCanvas;
  const colorCanvas = makeCanvas(W, H);
  const emissiveCanvas = makeCanvas(W, H);
  if (!colorCanvas || !emissiveCanvas) return null;

  const ctx = colorCanvas.getContext('2d');
  const eCtx = emissiveCanvas.getContext('2d');
  const rng = createSeededRng(seed);
  const colors = [
    ESTETICA_PALETTE.pink,
    ESTETICA_PALETTE.cyan,
    ESTETICA_PALETTE.lime,
    ESTETICA_PALETTE.orange,
    ESTETICA_PALETTE.electricBlue,
  ];

  ctx.fillStyle = '#474156';
  ctx.fillRect(0, 0, W, H);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, W, H);

  for (let i = 0; i < count; i++) {
    const y0 = i * rowH;
    const phrase = phrases[i];
    const col = muteHex(colors[i % colors.length], 0.08);

    // Concreto desgastado no espelho do degrau
    ctx.fillStyle = 'rgba(255,255,255,0.11)';
    ctx.fillRect(0, y0, W, 6);
    ctx.fillStyle = 'rgba(20,16,32,0.32)';
    ctx.fillRect(0, y0 + rowH - 8, W, 8);
    sprayCloud(ctx, 200 + rng() * 624, y0 + rowH * 0.5, 95, col, 45, rng, 0.2);

    const len = Math.max(6, phrase.length);
    const charW = Math.min(54, Math.floor(840 / (len * 0.92)));
    const charH = Math.min(82, Math.floor(charW * 1.72));

    drawHandSprayedWord(ctx, eCtx, phrase, W * 0.5, y0 + rowH * 0.5, {
      charH,
      charW,
      color: col,
      angle: (rng() - 0.5) * 0.035,
      style: 'riser',
      emissiveAlpha: 0.62,
      alpha: 0.92,
      rng,
    });

    if (rng() > 0.35) {
      const sideX = rng() > 0.5 ? 65 + rng() * 60 : W - 65 - rng() * 60;
      drawWildScribble(ctx, eCtx, sideX, y0 + rowH * 0.5, 28, colors[(i + 2) % colors.length], rng, 0.38);
    }
  }

  return { colorCanvas, emissiveCanvas, count };
}
