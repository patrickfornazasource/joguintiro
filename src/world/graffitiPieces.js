// Biblioteca de 48 peças distintas de grafite desenhadas 100% em spray à mão (ETAPA A / F5-02).
// Sem fontes limpas de computador (nenhum fillText/strokeText). Cada peça tem estilo próprio
// (outlineGrosso, 3dSombra, drip, sprayFino, stencil) e pode ser posicionada, escalada, girada
// e (para símbolos) espelhada com semente determinística.

/** Alfabeto de spray à mão (polilinhas em 0..1). */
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

export function hexToRgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgba(hex, a) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a.toFixed(3)})`;
}

export function sprayCloud(ctx, x, y, radius, color, count, rng, alphaMax = 0.28) {
  const [r, g, b] = hexToRgb(color);
  for (let i = 0; i < count; i++) {
    const a = rng() * Math.PI * 2;
    const d = Math.pow(rng(), 0.68) * radius;
    const px = x + Math.cos(a) * d;
    const py = y + Math.sin(a) * d;
    const sz = 1 + rng() * 2.4;
    const al = (1 - d / radius) * alphaMax * (0.35 + rng() * 0.65);
    ctx.fillStyle = `rgba(${r},${g},${b},${al.toFixed(3)})`;
    ctx.fillRect(px, py, sz, sz);
  }
}

export function drawDrip(ctx, eCtx, x, y, color, rng, emissiveAlpha = 0.4, scale = 1, emScale = 0.5) {
  const len = (10 + Math.pow(rng(), 1.45) * 95) * scale;
  const thick = Math.max(1.2, (1.4 + rng() * 3.8) * Math.sqrt(scale));
  const w1 = (rng() - 0.5) * 5;
  const w2 = (rng() - 0.5) * 7;

  const paint = (target, alpha, s) => {
    target.save();
    target.strokeStyle = rgba(color, alpha);
    target.fillStyle = rgba(color, alpha);
    target.lineCap = 'round';
    target.lineWidth = Math.max(0.8, thick * s);
    target.beginPath();
    target.moveTo(x * s, y * s);
    target.quadraticCurveTo((x + w1) * s, (y + len * 0.48) * s, (x + w2 * 0.55) * s, (y + len) * s);
    target.stroke();
    target.beginPath();
    target.arc((x + w2 * 0.55) * s, (y + len) * s, Math.max(0.9, thick * 0.78 * s), 0, Math.PI * 2);
    target.fill();
    target.restore();
  };
  paint(ctx, 0.84, 1);
  if (eCtx && emissiveAlpha > 0) paint(eCtx, emissiveAlpha, emScale);
}

/**
 * Traço de spray rápido e orgânico (sem criar milhares de gradientes radiais):
 * tremido à mão, espessura variável, névoa de spray, respingos nas bordas e escorridos.
 */
export function sprayPolyline(ctx, eCtx, pts, opts) {
  const {
    color,
    outlineColor = '#140f20',
    width = 8,
    wobble = 2.0,
    spatter = 0.7,
    dripChance = 0.05,
    emissiveAlpha = 0.36,
    emScale = 0.5,
    alpha = 0.88,
    outlined = true,
    shadow3d = false,
    stencil = false,
    rng,
  } = opts;

  if (pts.length < 2) return;

  const samples = [];
  const phase = rng() * 10;
  const stepPx = Math.max(2.8, width * 0.36);
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(2, Math.ceil(dist / stepPx));
    for (let s = 0; s <= steps; s++) {
      if (i > 0 && s === 0) continue;
      const t = s / steps;
      const u = (i + t) / (pts.length - 1);
      // Pequenas falhas propositais em modo stencil
      if (stencil && rng() < 0.09) continue;
      const jx = (rng() - 0.5) * wobble * 2 + Math.sin(u * 13 + phase) * wobble * 0.45;
      const jy = (rng() - 0.5) * wobble * 2 + Math.cos(u * 11 + phase) * wobble * 0.45;
      const taper = 0.72 + 0.36 * Math.sin(u * Math.PI) + (rng() - 0.5) * 0.32;
      samples.push({
        x: x0 + (x1 - x0) * t + jx,
        y: y0 + (y1 - y0) * t + jy,
        r: Math.max(1.2, width * 0.5 * taper),
      });
    }
  }
  if (!samples.length) return;

  const [cr, cg, cb] = hexToRgb(color);
  const [or, og, ob] = hexToRgb(outlineColor);

  // 1. Névoa de spray leve (círculos translúcidos baratos, 10x mais rápido que gradiente radial)
  ctx.fillStyle = `rgba(${cr},${cg},${cb},${(0.11 * alpha).toFixed(3)})`;
  ctx.beginPath();
  for (let i = 0; i < samples.length; i += 2) {
    const p = samples[i];
    const mr = p.r * 1.95;
    ctx.moveTo(p.x + mr, p.y);
    ctx.arc(p.x, p.y, mr, 0, Math.PI * 2);
  }
  ctx.fill();

  // 2. Extrusão 3D com sombra deslocada (estilo 3dSombra)
  if (shadow3d) {
    const off = Math.max(4, width * 0.58);
    ctx.fillStyle = `rgba(${or},${og},${ob},${Math.min(0.92, alpha * 0.92).toFixed(3)})`;
    ctx.beginPath();
    for (const p of samples) {
      const rr = p.r * 1.32;
      ctx.moveTo(p.x + off + rr, p.y + off * 1.1);
      ctx.arc(p.x + off, p.y + off * 1.1, rr, 0, Math.PI * 2);
    }
    ctx.fill();
  }

  // 3. Contorno escuro irregular
  if (outlined) {
    ctx.fillStyle = `rgba(${or},${og},${ob},${Math.min(0.94, alpha + 0.06).toFixed(3)})`;
    ctx.beginPath();
    for (const p of samples) {
      const ox = 1.6 + (rng() - 0.5) * 1.6;
      const oy = 2.0 + (rng() - 0.5) * 1.6;
      const rr = p.r * (1.34 + (rng() - 0.5) * 0.22);
      ctx.moveTo(p.x + ox + rr, p.y + oy);
      ctx.arc(p.x + ox, p.y + oy, rr, 0, Math.PI * 2);
    }
    ctx.fill();
  }

  // 4. Núcleo de tinta irregular + respingos nas bordas
  for (const p of samples) {
    ctx.fillStyle = `rgba(${cr},${cg},${cb},${(alpha * (0.76 + rng() * 0.24)).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, p.r * (0.88 + rng() * 0.24), p.r * (0.80 + rng() * 0.28), rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();

    const dots = Math.round(spatter * (1 + rng() * 2));
    for (let d = 0; d < dots; d++) {
      const ang = rng() * Math.PI * 2;
      const dist = p.r * (0.85 + rng() * 1.5);
      const sz = 1 + rng() * 1.8;
      ctx.fillStyle = `rgba(${cr},${cg},${cb},${(alpha * (0.24 + rng() * 0.42)).toFixed(3)})`;
      ctx.fillRect(p.x + Math.cos(ang) * dist, p.y + Math.sin(ang) * dist, sz, sz);
    }
  }

  // 5. Emissivo em meia resolução (brilho suave e barato de VRAM)
  if (eCtx && emissiveAlpha > 0) {
    eCtx.fillStyle = `rgba(${cr},${cg},${cb},${emissiveAlpha.toFixed(3)})`;
    eCtx.beginPath();
    for (const p of samples) {
      const rr = Math.max(0.9, p.r * 0.9 * emScale);
      eCtx.moveTo(p.x * emScale + rr, p.y * emScale);
      eCtx.arc(p.x * emScale, p.y * emScale, rr, 0, Math.PI * 2);
    }
    eCtx.fill();
  }

  // 6. Escorridos irregulares
  if (dripChance > 0) {
    for (const p of samples) {
      if (rng() < dripChance) {
        drawDrip(ctx, eCtx, p.x + (rng() - 0.5) * p.r, p.y + p.r * 0.5, color, rng, emissiveAlpha * 0.9, Math.max(0.45, width / 12), emScale);
      }
    }
  }
}

/** Desenha palavra ou frase 100% em spray à mão centrada em (x, y). */
export function drawHandSprayedWord(ctx, eCtx, text, x, y, opts) {
  const {
    charH = 52,
    charW = 34,
    color,
    accentColor = null,
    outlineColor = '#120d1e',
    angle = 0,
    style = 'sprayFino', // 'sprayFino' | 'outlineGrosso' | '3dSombra' | 'drip' | 'stencil' | 'riser'
    emissiveAlpha = 0.36,
    emScale = 0.5,
    alpha = 0.9,
    rng,
  } = opts;

  const chars = [...text.toUpperCase()];
  const isFat = style === '3dSombra' || style === 'outlineGrosso';
  const overlap = isFat ? 0.78 : style === 'riser' ? 0.92 : 0.85;
  const totalW = chars.length * charW * overlap;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const tp = (lx, ly) => [x + lx * cos - ly * sin, y + lx * sin + ly * cos];

  let cursorX = -totalW * 0.5;
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === ' ') {
      cursorX += charW * 0.52;
      continue;
    }
    const strokes = GLYPHS[ch];
    if (!strokes) {
      cursorX += charW * 0.48;
      continue;
    }

    const lScaleX = 0.84 + rng() * 0.32;
    const lScaleY = 0.84 + rng() * 0.32;
    const lTilt = (rng() - 0.5) * (style === 'riser' ? 0.18 : 0.32);
    const lBounceY = (rng() - 0.5) * charH * (style === 'riser' ? 0.14 : 0.24);
    const slant = -0.14 + (rng() - 0.5) * 0.22;

    const cw = charW * lScaleX;
    const chH = charH * lScaleY;
    const lcx = cursorX + cw * 0.5;
    const lc = Math.cos(lTilt);
    const ls = Math.sin(lTilt);

    const strokeW =
      style === '3dSombra' ? Math.max(8, charH * 0.24)
      : style === 'outlineGrosso' ? Math.max(7, charH * 0.21)
      : style === 'drip' ? Math.max(5, charH * 0.14)
      : style === 'riser' ? Math.max(5.5, charH * 0.15)
      : style === 'stencil' ? Math.max(5, charH * 0.14)
      : Math.max(3.2, charH * 0.10);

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
        wobble: isFat ? strokeW * 0.17 : strokeW * 0.24,
        spatter: style === 'stencil' ? 1.3 : isFat ? 0.9 : 0.75,
        dripChance: style === 'drip' ? 0.14 : style === '3dSombra' ? 0.065 : style === 'riser' ? 0.035 : 0.03,
        emissiveAlpha,
        emScale,
        alpha,
        outlined: style !== 'stencil',
        shadow3d: style === '3dSombra',
        stencil: style === 'stencil',
        rng,
      });

      if (isFat && accentColor) {
        const hiPts = worldPts.map(([px, py]) => [px - strokeW * 0.15, py - strokeW * 0.15]);
        sprayPolyline(ctx, null, hiPts, {
          color: accentColor,
          width: Math.max(2, strokeW * 0.28),
          wobble: strokeW * 0.1,
          spatter: 0.2,
          dripChance: 0,
          emissiveAlpha: 0,
          alpha: alpha * 0.45,
          outlined: false,
          rng,
        });
      }
    }

    cursorX += charW * overlap * (0.86 + rng() * 0.28);
  }

  // Sublinhado com seta em tags rápidas
  if ((style === 'sprayFino' || style === 'drip') && rng() > 0.35) {
    const uy = charH * 0.58;
    const p0 = tp(-totalW * 0.50, uy + (rng() - 0.5) * 10);
    const p1 = tp(0, uy + charH * (0.14 + rng() * 0.10));
    const p2 = tp(totalW * 0.55, uy - (rng() - 0.5) * 12);
    sprayPolyline(ctx, eCtx, [p0, p1, p2], {
      color, outlineColor, width: Math.max(3, charH * 0.08), wobble: 2.0, spatter: 0.7, dripChance: 0.05, emissiveAlpha, emScale, alpha: alpha * 0.88, outlined: true, rng,
    });
  }
}

// Auxiliar para desenhar um símbolo normalizado (-1..1) em (x, y) com rotação, escala e espelho
function drawSymbolStrokes(ctx, eCtx, x, y, size, angle, flipX, strokeList, opts) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const fx = flipX ? -1 : 1;
  const tp = ([lx, ly]) => {
    const sx = lx * size * 0.5 * fx;
    const sy = ly * size * 0.5;
    return [x + sx * c - sy * s, y + sx * s + sy * c];
  };
  for (const st of strokeList) {
    const pts = st.pts.map(tp);
    sprayPolyline(ctx, eCtx, pts, {
      ...opts,
      color: st.color ?? opts.color,
      width: (st.w ?? 0.11) * size,
      wobble: Math.max(1.5, size * 0.024),
      outlined: st.outlined ?? opts.outlined ?? true,
    });
  }
}

function circlePts(cx, cy, rx, ry, steps = 12, start = 0, end = Math.PI * 2) {
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const a = start + (i / steps) * (end - start);
    out.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return out;
}

// =========================================================================
// BIBLIOTECA COM 48 PEÇAS DISTINTAS (tags, wildstyle, frases e 20 símbolos!)
// =========================================================================
function makeWordPiece(id, text, style, aspect = 0.62) {
  return Object.freeze({
    id,
    kind: style === '3dSombra' || style === 'outlineGrosso' ? 'wildstyle' : 'texto',
    style,
    canFlip: false,
    draw(ctx, eCtx, { x, y, size, angle, color, accent, alpha, emAlpha, emScale, rng }) {
      const charH = size * 0.42;
      const charW = Math.min(charH * aspect, (size * 1.45) / Math.max(3, text.length));
      drawHandSprayedWord(ctx, eCtx, text, x, y, {
        charH,
        charW,
        color,
        accentColor: accent,
        angle,
        style,
        emissiveAlpha: emAlpha,
        emScale,
        alpha,
        rng,
      });
    },
  });
}

function makeSymbolPiece(id, style, buildStrokes) {
  return Object.freeze({
    id,
    kind: 'simbolo',
    style,
    canFlip: true,
    draw(ctx, eCtx, { x, y, size, angle, flipX, color, accent, alpha, emAlpha, emScale, rng }) {
      const strokes = buildStrokes(color, accent, rng);
      drawSymbolStrokes(ctx, eCtx, x, y, size, angle, flipX, strokes, {
        color,
        emissiveAlpha: emAlpha,
        emScale,
        alpha,
        spatter: style === 'stencil' ? 1.2 : 0.8,
        dripChance: style === 'drip' ? 0.12 : 0.045,
        shadow3d: style === '3dSombra',
        stencil: style === 'stencil',
        outlined: style !== 'stencil',
        rng,
      });
    },
  });
}

export const PIECE_LIBRARY = Object.freeze([
  // --- 14 Tags / Siglas / Palavras (estilos variados) ---
  makeWordPiece('tag_subsolo', 'SUBSOLO', 'sprayFino'),
  makeWordPiece('tag_luz', 'LUZ', 'drip'),
  makeWordPiece('tag_corre', 'CORRE', 'outlineGrosso'),
  makeWordPiece('tag_rush', 'RUSH', 'sprayFino'),
  makeWordPiece('tag_neon', 'NEON', 'stencil'),
  makeWordPiece('tag_uv99', 'UV-99', 'drip'),
  makeWordPiece('tag_zero', 'ZERO', 'sprayFino'),
  makeWordPiece('tag_fuga', 'FUGA', 'outlineGrosso'),
  makeWordPiece('tag_noite', 'NOITE', 'sprayFino'),
  makeWordPiece('tag_caos', 'CAOS', 'drip'),
  makeWordPiece('tag_freio', 'FREIO', 'stencil'),
  makeWordPiece('tag_tag', 'TAG!', 'sprayFino'),
  makeWordPiece('tag_kinetic', 'KINETIC', 'stencil'),
  makeWordPiece('tag_sobe', 'SOBE!', 'drip'),

  // --- 8 Throw-ups / Bolhas / Wildstyle 3D ---
  makeWordPiece('wild_luz_negra', 'LUZ NEGRA', '3dSombra', 0.68),
  makeWordPiece('wild_sub', 'SUB', '3dSombra', 0.72),
  makeWordPiece('wild_v1b3', 'V1B3', 'outlineGrosso', 0.70),
  makeWordPiece('wild_pula', 'PULA!', '3dSombra', 0.68),
  makeWordPiece('wild_rush_ex', 'RUSH!', 'outlineGrosso', 0.70),
  makeWordPiece('wild_corre_ex', 'CORRE!', '3dSombra', 0.66),
  makeWordPiece('wild_uv', 'UV!', '3dSombra', 0.74),
  makeWordPiece('wild_404', '404', 'outlineGrosso', 0.72),

  // --- 6 Frases curtas de rua ---
  makeWordPiece('frase_nao_para', 'NAO PARA', 'sprayFino', 0.56),
  makeWordPiece('frase_sem_freio', 'SEM FREIO', 'drip', 0.56),
  makeWordPiece('frase_corre_apaga', 'CORRE OU APAGA', 'stencil', 0.52),
  makeWordPiece('frase_so_quem', 'SO QUEM CORRE', 'sprayFino', 0.52),
  makeWordPiece('frase_embaixo', 'AQUI EMBAIXO', 'stencil', 0.54),
  makeWordPiece('frase_velocidade', 'VELOCIDADE', 'drip', 0.54),

  // --- 20 Símbolos & Ícones de rua desenhados à mão ---
  makeSymbolPiece('sym_crown_classic', 'outlineGrosso', () => [
    { pts: [[-0.8, 0.45], [-0.92, -0.35], [-0.32, 0.08], [0, -0.72], [0.32, 0.08], [0.92, -0.35], [0.8, 0.45], [-0.8, 0.45]], w: 0.12 },
    { pts: [[-0.84, 0.66], [0.84, 0.62]], w: 0.10 },
  ]),
  makeSymbolPiece('sym_crown_jagged', 'drip', (c, acc) => [
    { pts: [[-0.88, 0.52], [-0.95, -0.45], [-0.52, 0.05], [-0.25, -0.75], [0.02, 0.05], [0.35, -0.78], [0.58, 0.04], [0.94, -0.42], [0.84, 0.52], [-0.88, 0.52]], w: 0.10 },
    { pts: [[-0.78, 0.72], [0.82, 0.68]], color: acc, w: 0.08 },
  ]),
  makeSymbolPiece('sym_arrow_curved', '3dSombra', () => [
    { pts: [[-0.92, 0.35], [-0.25, -0.25], [0.42, -0.22], [0.88, -0.02]], w: 0.13 },
    { pts: [[0.42, -0.52], [0.92, -0.02], [0.38, 0.42]], w: 0.13 },
  ]),
  makeSymbolPiece('sym_arrow_double', 'sprayFino', (c, acc) => [
    { pts: [[-0.85, -0.65], [0.82, 0.65]], w: 0.10 },
    { pts: [[0.45, 0.68], [0.85, 0.66], [0.74, 0.25]], w: 0.10 },
    { pts: [[-0.82, 0.62], [0.84, -0.62]], color: acc, w: 0.10 },
    { pts: [[0.44, -0.66], [0.86, -0.64], [0.76, -0.24]], color: acc, w: 0.10 },
  ]),
  makeSymbolPiece('sym_arrow_drip', 'drip', () => [
    { pts: [[-0.88, -0.15], [0.15, -0.15], [0.15, -0.55], [0.92, 0.02], [0.15, 0.58], [0.15, 0.18], [-0.88, 0.18], [-0.88, -0.15]], w: 0.11 },
  ]),
  makeSymbolPiece('sym_eye_wide', 'outlineGrosso', (c, acc) => [
    { pts: [[-0.92, 0], [-0.45, -0.52], [0.45, -0.52], [0.92, 0], [0.45, 0.52], [-0.45, 0.52], [-0.92, 0]], w: 0.11 },
    { pts: circlePts(0, 0, 0.34, 0.34, 10), color: acc, w: 0.11 },
    { pts: circlePts(0, 0, 0.11, 0.11, 6), color: '#140f20', w: 0.12, outlined: false },
  ]),
  makeSymbolPiece('sym_eye_drip', 'drip', (c, acc) => [
    { pts: [[-0.88, -0.15], [0, -0.62], [0.88, -0.15], [0, 0.34], [-0.88, -0.15]], w: 0.11 },
    { pts: circlePts(0, -0.14, 0.24, 0.24, 9), color: acc, w: 0.10 },
    { pts: [[-0.3, 0.32], [-0.34, 0.92]], w: 0.08 },
    { pts: [[0.18, 0.34], [0.22, 0.85]], color: acc, w: 0.08 },
  ]),
  makeSymbolPiece('sym_mouth_fangs', 'outlineGrosso', (c, acc) => [
    { pts: [[-0.90, -0.25], [-0.35, 0.45], [0.35, 0.45], [0.90, -0.25], [0.32, -0.05], [-0.32, -0.05], [-0.90, -0.25]], w: 0.11 },
    { pts: [[-0.52, -0.06], [-0.38, 0.28], [-0.24, -0.04]], color: acc, w: 0.08 },
    { pts: [[0.24, -0.04], [0.38, 0.28], [0.52, -0.06]], color: acc, w: 0.08 },
  ]),
  makeSymbolPiece('sym_mouth_lips', 'drip', () => [
    { pts: [[-0.90, 0.04], [-0.35, -0.45], [0, -0.20], [0.35, -0.45], [0.90, 0.04]], w: 0.12 },
    { pts: [[-0.90, 0.04], [-0.30, 0.48], [0.30, 0.48], [0.90, 0.04]], w: 0.12 },
    { pts: [[-0.72, 0.05], [0, 0.12], [0.72, 0.05]], w: 0.07 },
  ]),
  makeSymbolPiece('sym_star_punk', 'sprayFino', () => [
    { pts: [[0, -0.92], [0.56, 0.82], [-0.88, -0.24], [0.88, -0.24], [-0.56, 0.82], [0, -0.92]], w: 0.10 },
  ]),
  makeSymbolPiece('sym_starburst', 'sprayFino', (c, acc) => {
    const out = [{ pts: circlePts(0, 0, 0.34, 0.34, 10), color: acc, w: 0.11 }];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const r2 = i % 2 === 0 ? 0.96 : 0.74;
      out.push({ pts: [[Math.cos(a) * 0.42, Math.sin(a) * 0.42], [Math.cos(a) * r2, Math.sin(a) * r2]], color: i % 2 === 0 ? c : acc, w: 0.08 });
    }
    return out;
  }),
  makeSymbolPiece('sym_skull_spray', 'outlineGrosso', (c, acc) => [
    { pts: circlePts(0, -0.18, 0.68, 0.62, 12, Math.PI * 0.82, Math.PI * 2.18), w: 0.11 },
    { pts: [[-0.56, 0.18], [-0.42, 0.82], [0.42, 0.82], [0.56, 0.18]], w: 0.11 },
    // Olhos em X
    { pts: [[-0.44, -0.34], [-0.14, -0.06]], color: acc, w: 0.09 },
    { pts: [[-0.14, -0.34], [-0.44, -0.06]], color: acc, w: 0.09 },
    { pts: [[0.14, -0.34], [0.44, -0.06]], color: acc, w: 0.09 },
    { pts: [[0.44, -0.34], [0.14, -0.06]], color: acc, w: 0.09 },
    // Dentes
    { pts: [[-0.20, 0.46], [-0.20, 0.80]], w: 0.07 },
    { pts: [[0.0, 0.46], [0.0, 0.80]], w: 0.07 },
    { pts: [[0.20, 0.46], [0.20, 0.80]], w: 0.07 },
  ]),
  makeSymbolPiece('sym_skull_crown', 'drip', (c, acc) => [
    { pts: circlePts(0, 0.05, 0.56, 0.52, 11), w: 0.10 },
    { pts: [[-0.52, -0.52], [-0.62, -0.94], [-0.2, -0.68], [0, -0.98], [0.2, -0.68], [0.62, -0.94], [0.52, -0.52], [-0.52, -0.52]], color: acc, w: 0.09 },
    { pts: circlePts(-0.22, -0.02, 0.12, 0.12, 6), w: 0.09 },
    { pts: circlePts(0.22, -0.02, 0.12, 0.12, 6), w: 0.09 },
    { pts: [[-0.25, 0.34], [0.25, 0.34]], w: 0.08 },
  ]),
  makeSymbolPiece('sym_face_smiley_x', 'drip', (c, acc) => [
    { pts: circlePts(0, 0, 0.78, 0.78, 14), w: 0.11 },
    { pts: [[-0.42, -0.38], [-0.14, -0.10]], w: 0.09 },
    { pts: [[-0.14, -0.38], [-0.42, -0.10]], w: 0.09 },
    { pts: [[0.14, -0.38], [0.42, -0.10]], w: 0.09 },
    { pts: [[0.42, -0.38], [0.14, -0.10]], w: 0.09 },
    { pts: [[-0.48, 0.22], [0, 0.52], [0.48, 0.22]], w: 0.10 },
    { pts: [[0.08, 0.44], [0.26, 0.82], [0.42, 0.38]], color: acc, w: 0.09 },
  ]),
  makeSymbolPiece('sym_face_ghost', 'drip', (c, acc) => [
    { pts: [[-0.65, 0.75], [-0.68, -0.25], [-0.40, -0.82], [0.40, -0.82], [0.68, -0.25], [0.65, 0.75], [0.35, 0.48], [0.02, 0.82], [-0.32, 0.48], [-0.65, 0.75]], w: 0.11 },
    { pts: circlePts(-0.24, -0.22, 0.12, 0.18, 7), color: acc, w: 0.09 },
    { pts: circlePts(0.24, -0.22, 0.12, 0.18, 7), color: acc, w: 0.09 },
    { pts: circlePts(0, 0.16, 0.14, 0.18, 7), w: 0.08 },
  ]),
  makeSymbolPiece('sym_face_mask', 'stencil', (c, acc) => [
    { pts: [[-0.68, -0.25], [-0.35, -0.82], [0.35, -0.82], [0.68, -0.25], [0.55, 0.62], [0, 0.86], [-0.55, 0.62], [-0.68, -0.25]], w: 0.11 },
    { pts: [[-0.55, -0.26], [0.55, -0.26], [0.45, 0.02], [-0.45, 0.02], [-0.55, -0.26]], color: acc, w: 0.10 },
    { pts: circlePts(-0.36, 0.42, 0.18, 0.18, 8), w: 0.09 },
    { pts: circlePts(0.36, 0.42, 0.18, 0.18, 8), w: 0.09 },
  ]),
  makeSymbolPiece('sym_lightning', '3dSombra', () => [
    { pts: [[0.25, -0.92], [-0.48, 0.04], [0.06, 0.04], [-0.28, 0.94], [0.52, -0.06], [-0.02, -0.06], [0.25, -0.92]], w: 0.11 },
  ]),
  makeSymbolPiece('sym_spray_can', 'outlineGrosso', (c, acc) => [
    { pts: [[-0.44, -0.25], [0.44, -0.25], [0.44, 0.86], [-0.44, 0.86], [-0.44, -0.25]], w: 0.10 },
    { pts: [[-0.44, -0.25], [-0.24, -0.58], [0.24, -0.58], [0.44, -0.25]], w: 0.10 },
    { pts: [[-0.14, -0.58], [-0.14, -0.82], [0.14, -0.82], [0.14, -0.58]], color: acc, w: 0.09 },
    // Jato saindo do bico
    { pts: [[0.22, -0.74], [0.85, -0.92]], color: acc, w: 0.07 },
    { pts: [[0.22, -0.72], [0.92, -0.70]], color: acc, w: 0.07 },
    { pts: [[0.22, -0.68], [0.84, -0.46]], color: acc, w: 0.07 },
  ]),
  makeSymbolPiece('sym_heart_broken', 'drip', (c, acc) => [
    { pts: [[0, 0.78], [-0.82, 0.05], [-0.82, -0.52], [-0.36, -0.78], [0, -0.42], [0.36, -0.78], [0.82, -0.52], [0.82, 0.05], [0, 0.78]], w: 0.11 },
    { pts: [[0.04, -0.42], [-0.18, -0.05], [0.16, 0.25], [-0.06, 0.68]], color: acc, w: 0.08 },
  ]),
  makeSymbolPiece('sym_target_cross', 'stencil', (c, acc) => [
    { pts: circlePts(0, 0, 0.74, 0.74, 14), w: 0.10 },
    { pts: circlePts(0, 0, 0.34, 0.34, 10), color: acc, w: 0.09 },
    { pts: [[-0.95, 0], [0.95, 0]], w: 0.08 },
    { pts: [[0, -0.95], [0, 0.95]], w: 0.08 },
  ]),
]);
