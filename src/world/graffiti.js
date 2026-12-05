// Gerador de paredes únicas e pichação procedural em 6 camadas (F5-02 / ETAPA A).
// Cada parede/trecho recebe textura própria (sem repetição), semente derivada da posição,
// 1 cor dominante da paleta do docs/ESTETICA.md e peças variadas da biblioteca de 48 peças à mão.
import {
  GLYPHS,
  PIECE_LIBRARY,
  hexToRgb,
  rgba,
  sprayCloud,
  drawDrip,
  sprayPolyline,
  drawHandSprayedWord,
} from './graffitiPieces.js';

export { GLYPHS, PIECE_LIBRARY };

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

/** Cores dominantes permitidas por parede (só da paleta do ESTETICA.md). */
export const WALL_DOMINANT_COLORS = Object.freeze([
  ESTETICA_PALETTE.pink,
  ESTETICA_PALETTE.lime,
  ESTETICA_PALETTE.cyan,
  ESTETICA_PALETTE.orange,
  ESTETICA_PALETTE.electricBlue,
]);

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

/** Gerador pseudoaleatório determinístico (mulberry32). */
export function createSeededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Mistura uma cor com o tom médio da parede (#6b6478) para manter o jogador sempre #1 em contraste. */
function muteHex(hex, amount = 0) {
  if (amount <= 0) return hex;
  const [r, g, b] = hexToRgb(hex);
  const rr = Math.round(r + (107 - r) * amount);
  const gg = Math.round(g + (100 - g) * amount);
  const bb = Math.round(b + (120 - b) * amount);
  return `#${((1 << 24) | (rr << 16) | (gg << 8) | bb).toString(16).slice(1)}`;
}

function defaultMakeCanvas(w, h) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function airbrush(ctx, x, y, radius, color, alpha = 0.2) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, rgba(color, alpha));
  g.addColorStop(0.55, rgba(color, alpha * 0.34));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Planeja a composição de uma parede única (puro, sem DOM, 100% determinístico).
 * Escolhe densidade, 1 cor dominante e peças distintas sem repetir a mesma peça perto.
 */
export function planWallComposition({
  seed,
  widthM = 12,
  heightM = 6,
  excludePieceIds = [],
  densityOverride = null,
  dominantColorOverride = null,
}) {
  const rng = createSeededRng(seed);

  // Densidade variada entre paredes: cheias, médias, quase limpas e painel grande
  let density = densityOverride;
  if (!density) {
    const roll = rng();
    if (roll < 0.30) density = 'cheia';
    else if (roll < 0.65) density = 'media';
    else if (roll < 0.83) density = 'painel';
    else density = 'limpa';
  }

  // 1 cor dominante por parede + 1 cor de apoio secundária da paleta oficial
  const domIdx = Math.floor(rng() * WALL_DOMINANT_COLORS.length);
  const dominantColor = dominantColorOverride ?? WALL_DOMINANT_COLORS[domIdx];
  const accentColor = WALL_DOMINANT_COLORS[(domIdx + 1 + Math.floor(rng() * (WALL_DOMINANT_COLORS.length - 1))) % WALL_DOMINANT_COLORS.length];

  // Escala a contagem de peças pela área visível da parede
  const area = Math.max(4, Math.min(280, widthM * heightM));
  const areaFactor = Math.max(0.55, Math.min(1.65, Math.sqrt(area / 60)));

  const counts =
    density === 'cheia' ? { old: Math.round(5 * areaFactor), mid: Math.round(7 * areaFactor), fresh: 3 }
    : density === 'media' ? { old: Math.round(3 * areaFactor), mid: Math.round(4 * areaFactor), fresh: 2 }
    : density === 'painel' ? { old: Math.round(3 * areaFactor), mid: Math.round(2 * areaFactor), fresh: 2 }
    : { old: 2, mid: 1, fresh: 1 }; // limpa

  const excluded = new Set(excludePieceIds);
  const usedOnWall = new Set();

  // Embaralha a biblioteca de 48 peças com a semente da parede
  const pool = [...PIECE_LIBRARY];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  const pickPiece = (preferKind = null) => {
    // 1ª passada: não usada nesta parede e não usada na parede vizinha
    let found = pool.find((p) => !usedOnWall.has(p.id) && !excluded.has(p.id) && (!preferKind || p.kind === preferKind));
    // 2ª passada: qualquer tipo não usada nesta parede nem na vizinha
    if (!found) found = pool.find((p) => !usedOnWall.has(p.id) && !excluded.has(p.id));
    // 3ª passada: qualquer peça ainda não usada nesta parede
    if (!found) found = pool.find((p) => !usedOnWall.has(p.id));
    if (!found) found = pool[Math.floor(rng() * pool.length)];
    usedOnWall.add(found.id);
    return found;
  };

  // Posiciona peças distribuídas em grade com jitter para evitar embolar tudo num ponto só
  const placed = [];
  const chooseSpot = (layer, isHero = false) => {
    if (isHero) {
      return { nx: 0.34 + rng() * 0.32, ny: 0.38 + rng() * 0.28 };
    }
    let best = { nx: 0.14 + rng() * 0.72, ny: 0.18 + rng() * 0.66 };
    let bestMinDist = -1;
    for (let attempt = 0; attempt < 6; attempt++) {
      const nx = 0.10 + rng() * 0.80;
      // Mais pichação na faixa alcançável (meio para baixo), menos no topo extremo
      const ny = layer === 'antiga' ? 0.15 + rng() * 0.72 : 0.22 + rng() * 0.64;
      let minD = 99;
      for (const prev of placed) {
        if (prev.layer !== layer) continue;
        const d = Math.hypot(prev.nx - nx, prev.ny - ny);
        if (d < minD) minD = d;
      }
      if (minD > bestMinDist) {
        bestMinDist = minD;
        best = { nx, ny };
      }
    }
    return best;
  };

  const pushPlacement = (layer, isHero = false) => {
    const preferKind = isHero ? (rng() > 0.35 ? 'wildstyle' : 'simbolo') : null;
    const piece = pickPiece(preferKind);
    const { nx, ny } = chooseSpot(layer, isHero);
    const baseScale = isHero ? (1.45 + rng() * 0.45) : (0.68 + rng() * 0.68);
    // Maioria usa a cor dominante; poucos toques usam a cor de apoio
    const useAccent = !isHero && rng() < 0.28;
    placed.push({
      pieceId: piece.id,
      piece,
      layer,
      isHero,
      nx,
      ny,
      scale: baseScale,
      angle: (rng() - 0.5) * (isHero ? 0.20 : 0.48),
      flipX: piece.canFlip && rng() < 0.5,
      color: useAccent ? accentColor : dominantColor,
      accent: useAccent ? dominantColor : accentColor,
    });
  };

  for (let i = 0; i < counts.old; i++) pushPlacement('antiga', false);
  for (let i = 0; i < counts.mid; i++) pushPlacement('media', false);
  if (density === 'painel') {
    pushPlacement('nova', true);
    for (let i = 1; i < counts.fresh; i++) pushPlacement('nova', false);
  } else {
    for (let i = 0; i < counts.fresh; i++) pushPlacement('nova', false);
  }

  // Retângulos de tinta chapada (repintura/buffing) cobrindo partes da camada antiga
  const buffCount = density === 'limpa' ? (2 + Math.floor(rng() * 3)) : (1 + Math.floor(rng() * 3));
  const buffPatches = [];
  for (let i = 0; i < buffCount; i++) {
    buffPatches.push({
      nx: 0.06 + rng() * 0.68,
      ny: 0.20 + rng() * 0.56,
      nw: 0.14 + rng() * 0.24,
      nh: 0.14 + rng() * 0.28,
      toneIdx: Math.floor(rng() * 4),
    });
  }

  return {
    seed,
    density,
    dominantColor,
    accentColor,
    placements: placed,
    buffPatches,
    pieceIds: [...usedOnWall],
  };
}

/** Camada (i): base de tijolo ou concreto com variação em larga escala, umidade, sujeira do teto e rachaduras. */
function paintWallBase(ctx, W, H, widthM, heightM, materialKind, rng) {
  const isBrick = materialKind === 'brick';

  // Cor base média (#6b6478 ou variação leve de subsolo)
  ctx.fillStyle = isBrick ? '#4a4459' : ESTETICA_PALETTE.baseMid;
  ctx.fillRect(0, 0, W, H);

  if (isBrick) {
    // Tijolos proporcionais ao tamanho real da parede em metros (cada tijolo ~0.42 m x 0.18 m)
    const cols = Math.max(8, Math.min(44, Math.round(widthM / 0.44)));
    const rows = Math.max(6, Math.min(54, Math.round(heightM / 0.20)));
    const bw = W / cols;
    const bh = H / rows;
    const mortar = Math.max(1.2, Math.min(3.5, Math.min(bw, bh) * 0.1));

    // Variação de baixa frequência por região da parede (manchas largas de cor nos tijolos)
    const driftPhaseX = rng() * 6.28;
    const driftPhaseY = rng() * 6.28;
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (bw * 0.5);
      const ny = r / rows;
      for (let c = -1; c <= cols; c++) {
        const nx = c / cols;
        const bx = c * bw + offset;
        const by = r * bh;
        // Ruído de baixa frequência + variação por tijolo (concreto/tijolo neutro de galpão)
        const lowFreq = Math.sin(nx * 5.2 + driftPhaseX) * 14 + Math.cos(ny * 4.5 + driftPhaseY) * 12;
        const base = 96 + lowFreq + (rng() - 0.5) * 30;
        const rc = Math.max(56, Math.min(162, Math.round(base + (rng() - 0.45) * 16)));
        const gc = Math.max(54, Math.min(160, Math.round(base - 2 + (rng() - 0.5) * 14)));
        const bc = Math.max(58, Math.min(168, Math.round(base + 4 + (rng() - 0.5) * 14)));
        ctx.fillStyle = `rgb(${rc},${gc},${bc})`;
        ctx.fillRect(bx + mortar, by + mortar, bw - mortar * 2, bh - mortar * 2);
        if (bh > 8) {
          ctx.fillStyle = 'rgba(255,255,255,0.06)';
          ctx.fillRect(bx + mortar, by + mortar, bw - mortar * 2, 1.5);
          ctx.fillStyle = 'rgba(22,18,36,0.20)';
          ctx.fillRect(bx + mortar, by + bh - mortar - 1.5, bw - mortar * 2, 1.5);
        }
      }
    }
  } else {
    // Placas de concreto moldado proporcionais às medidas reais (~2.4 m por placa)
    const cols = Math.max(2, Math.min(16, Math.round(widthM / 2.4)));
    const rows = Math.max(2, Math.min(12, Math.round(heightM / 2.2)));
    const cw = W / cols;
    const ch = H / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const delta = Math.round((rng() - 0.5) * 20);
        ctx.fillStyle = `rgb(${106 + delta},${100 + delta},${118 + delta})`;
        ctx.fillRect(c * cw, r * ch, cw, ch);
      }
    }
    ctx.strokeStyle = 'rgba(42,38,56,0.34)';
    ctx.lineWidth = Math.max(1.5, W / 420);
    for (let c = 1; c < cols; c++) {
      ctx.beginPath(); ctx.moveTo(c * cw, 0); ctx.lineTo(c * cw, H); ctx.stroke();
    }
    for (let r = 1; r < rows; r++) {
      ctx.beginPath(); ctx.moveTo(0, r * ch); ctx.lineTo(W, r * ch); ctx.stroke();
    }
  }

  // Ruído de baixa frequência em larga escala (nuvens suaves de variação de cor)
  for (let i = 0; i < 18; i++) {
    const mx = rng() * W;
    const my = rng() * H;
    const mr = (0.14 + rng() * 0.24) * Math.max(W, H);
    const tone = i % 3 === 0 ? '#857d96' : i % 3 === 1 ? '#3b344d' : '#534963';
    airbrush(ctx, mx, my, mr, tone, 0.18 + rng() * 0.14);
  }

  // Manchas de umidade subindo do rodapé e cantos
  for (let i = 0; i < 7; i++) {
    const mx = rng() * W;
    const mr = (0.12 + rng() * 0.20) * Math.max(W, H);
    airbrush(ctx, mx, H * (0.85 + rng() * 0.18), mr, '#2f293d', 0.26 + rng() * 0.16);
  }

  // Sujeira escorrida do teto (infiltração escura descendo do topo)
  const streakCount = 8 + Math.floor(rng() * 12);
  for (let i = 0; i < streakCount; i++) {
    const sx = rng() * W;
    const slen = H * (0.12 + rng() * 0.42);
    const sw = 3 + rng() * 14;
    const g = ctx.createLinearGradient(sx, 0, sx, slen);
    g.addColorStop(0, 'rgba(34,29,48,0.42)');
    g.addColorStop(0.6, 'rgba(34,29,48,0.16)');
    g.addColorStop(1, 'rgba(34,29,48,0)');
    ctx.fillStyle = g;
    ctx.fillRect(sx - sw * 0.5, 0, sw, slen);
  }

  // Rachaduras orgânicas ramificadas
  const crackCount = 2 + Math.floor(rng() * 4);
  ctx.strokeStyle = 'rgba(30,25,42,0.52)';
  ctx.lineWidth = Math.max(1.2, W / 580);
  for (let i = 0; i < crackCount; i++) {
    let cx = rng() * W;
    let cy = rng() * H;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    const segs = 6 + Math.floor(rng() * 8);
    let ang = rng() * Math.PI * 2;
    for (let s = 0; s < segs; s++) {
      ang += (rng() - 0.5) * 0.9;
      const step = (14 + rng() * 34) * (W / 768);
      cx += Math.cos(ang) * step;
      cy += Math.sin(ang) * step;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }

  // Grão fino de superfície
  const grainCount = Math.min(2600, Math.round((W * H) / 160));
  for (let i = 0; i < grainCount; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(25,20,38,0.06)';
    ctx.fillRect(rng() * W, rng() * H, 2, 2);
  }
}

/** Camada (iii): retângulos de tinta chapada (repintura) cobrindo parte da pichação antiga. */
function paintBuffPatches(ctx, eCtx, W, H, buffPatches, emScale, rng) {
  const tones = ['#585168', '#70697f', '#4b455a', '#635c72'];
  for (const bp of buffPatches) {
    const x = bp.nx * W;
    const y = bp.ny * H;
    const w = bp.nw * W;
    const h = bp.nh * H;
    const tone = tones[bp.toneIdx % tones.length];

    ctx.save();
    ctx.fillStyle = rgba(tone, 0.86);
    ctx.fillRect(x, y, w, h);
    // Bordas irregulares de rolo de tinta
    for (let k = 0; k < 18; k++) {
      const rx = x + rng() * w;
      const ry = k % 2 === 0 ? y + (rng() - 0.5) * 10 : y + h + (rng() - 0.5) * 10;
      ctx.fillStyle = rgba(tone, 0.5 + rng() * 0.35);
      ctx.fillRect(rx - 14, ry - 4, 28, 8);
    }
    ctx.restore();

    // Apaga o emissivo da pichação antiga que ficou coberta pela tinta chapada
    if (eCtx) {
      eCtx.fillStyle = 'rgba(0,0,0,0.90)';
      eCtx.fillRect(x * emScale, y * emScale, w * emScale, h * emScale);
    }
  }
}

/** Re-marca rejunte de tijolo sutil por cima de tudo para a textura física continuar visível. */
function reEtchBrickMortar(ctx, eCtx, W, H, widthM, heightM, emScale) {
  const cols = Math.max(8, Math.min(44, Math.round(widthM / 0.44)));
  const rows = Math.max(6, Math.min(54, Math.round(heightM / 0.20)));
  const bw = W / cols;
  const bh = H / rows;
  const mortar = Math.max(1.1, Math.min(2.8, Math.min(bw, bh) * 0.09));

  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = 'rgba(38,34,52,0.34)';
  for (let r = 0; r < rows; r++) {
    const by = r * bh;
    ctx.fillRect(0, by - 0.5, W, mortar);
    const offset = (r % 2) * (bw * 0.5);
    for (let c = -1; c <= cols; c++) {
      ctx.fillRect(c * bw + offset - 0.5, by, mortar, bh);
    }
  }
  ctx.restore();

  if (eCtx) {
    eCtx.fillStyle = 'rgba(0,0,0,0.44)';
    for (let r = 0; r < rows; r++) {
      eCtx.fillRect(0, r * bh * emScale, W * emScale, Math.max(1, mortar * emScale));
    }
  }
}

/**
 * Gera texturas ÚNICAS (sem repetição) para uma parede/trecho com composição em 6 camadas:
 * (i) base tijolo/concreto variada, (ii) pichação antiga apagada, (iii) retângulos de repintura,
 * (iv) pichação média, (v) pichação nova em pontos de interesse, (vi) escorridos e respingos.
 */
export function generateUniqueWallTextures({
  widthPx = 768,
  heightPx = 512,
  widthM = 12,
  heightM = 6,
  materialKind = 'concrete', // 'brick' | 'concrete'
  seed = 101,
  excludePieceIds = [],
  cleanBase = true,
  makeCanvas = defaultMakeCanvas,
}) {
  const plan = planWallComposition({ seed, widthM, heightM, excludePieceIds });
  const colorCanvas = makeCanvas(widthPx, heightPx);
  if (!colorCanvas) return { colorCanvas: null, emissiveCanvas: null, plan };

  const ctx = colorCanvas.getContext('2d');
  const rng = createSeededRng(seed + 997);

  // (i) Base limpa de tijolo/concreto arquitetonico (sem borrao nem rabisco procedural forcado)
  paintWallBase(ctx, widthPx, heightPx, widthM, heightM, materialKind, rng);

  if (cleanBase) {
    return { colorCanvas, emissiveCanvas: null, plan };
  }

  const emScale = 0.5;
  const emW = Math.max(64, Math.round(widthPx * emScale));
  const emH = Math.max(64, Math.round(heightPx * emScale));
  const emissiveCanvas = makeCanvas(emW, emH);
  if (!emissiveCanvas) return { colorCanvas, emissiveCanvas: null, plan };
  const eCtx = emissiveCanvas.getContext('2d');
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, emW, emH);

  const refDim = Math.min(widthPx, heightPx);
  const drawLayerPieces = (layerName, { alpha, mute, emAlpha }) => {
    for (const pl of plan.placements) {
      if (pl.layer !== layerName) continue;
      const x = pl.nx * widthPx;
      const y = pl.ny * heightPx;
      const size = Math.max(36, refDim * (pl.isHero ? 0.52 : 0.25) * pl.scale);
      pl.piece.draw(ctx, eCtx, {
        x,
        y,
        size,
        angle: pl.angle,
        flipX: pl.flipX,
        color: muteHex(pl.color, mute),
        accent: muteHex(pl.accent, mute * 0.8),
        alpha,
        emAlpha,
        emScale,
        rng,
      });
    }
  };

  // (ii) Pichação ANTIGA e apagada por baixo
  drawLayerPieces('antiga', { alpha: 0.34, mute: 0.42, emAlpha: 0.08 });

  // (iii) Retângulos de tinta chapada cobrindo parte da pichação antiga
  paintBuffPatches(ctx, eCtx, widthPx, heightPx, plan.buffPatches, emScale, rng);

  // (iv) Pichação MÉDIA
  drawLayerPieces('media', { alpha: 0.78, mute: 0.16, emAlpha: 0.36 });

  // (v) Pichação NOVA e forte por cima em poucos pontos de interesse (cores neon vivas, ainda abaixo dos jogadores)
  drawLayerPieces('nova', { alpha: 0.94, mute: 0.04, emAlpha: 0.58 });

  // (vi) Escorridos irregulares e respingos finais
  const dripCount = plan.density === 'cheia' ? 22 : plan.density === 'media' ? 14 : plan.density === 'painel' ? 12 : 5;
  const domMuted = muteHex(plan.dominantColor, 0.08);
  const accMuted = muteHex(plan.accentColor, 0.14);
  for (let i = 0; i < dripCount; i++) {
    const col = i % 3 === 0 ? accMuted : domMuted;
    drawDrip(ctx, eCtx, rng() * widthPx, rng() * (heightPx * 0.78), col, rng, 0.42, (0.55 + rng() * 1.1) * (refDim / 512), emScale);
  }
  const cloudCount = plan.density === 'limpa' ? 4 : 10;
  for (let i = 0; i < cloudCount; i++) {
    const col = i % 3 === 0 ? accMuted : domMuted;
    sprayCloud(ctx, rng() * widthPx, rng() * heightPx, (26 + rng() * 52) * (refDim / 512), col, 48, rng, 0.24);
  }

  if (materialKind === 'brick') {
    reEtchBrickMortar(ctx, eCtx, widthPx, heightPx, widthM, heightM, emScale);
  }

  return { colorCanvas, emissiveCanvas, plan };
}

/**
 * Textura de chão/topo de concreto de galpão com manchas, rachaduras sutis e poças molhadas
 * (roughnessCanvas com poças de roughness baixa para refletir os LEDs sem custo extra por quadro).
 */
export function generateFloorConcreteTextures(seed = 303, opts = {}) {
  const size = opts.size ?? 512;
  const makeCanvas = opts.makeCanvas ?? defaultMakeCanvas;
  const colorCanvas = makeCanvas(size, size);
  const bumpCanvas = makeCanvas(size, size);
  const roughnessCanvas = makeCanvas(size, size);
  if (!colorCanvas || !bumpCanvas || !roughnessCanvas) return null;

  const ctx = colorCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const rCtx = roughnessCanvas.getContext('2d');
  const rng = createSeededRng(seed);

  ctx.fillStyle = '#767880';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  // Concreto seco fosco (roughness ~0.88)
  rCtx.fillStyle = '#e0e0e0';
  rCtx.fillRect(0, 0, size, size);

  const step = size / 4;
  ctx.strokeStyle = 'rgba(40,42,48,0.32)';
  ctx.lineWidth = 2.2;
  bCtx.strokeStyle = '#3c3c3c';
  bCtx.lineWidth = 2.2;
  for (let k = 0; k <= size; k += step) {
    ctx.beginPath(); ctx.moveTo(k, 0); ctx.lineTo(k, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, k); ctx.lineTo(size, k); ctx.stroke();
    bCtx.beginPath(); bCtx.moveTo(k, 0); bCtx.lineTo(k, size); bCtx.stroke();
    bCtx.beginPath(); bCtx.moveTo(0, k); bCtx.lineTo(size, k); bCtx.stroke();
  }
  // Variação larga de desgaste e manchas de concreto (neutro para responder a cada zona de luz)
  for (let i = 0; i < 42; i++) {
    const mx = rng() * size;
    const my = rng() * size;
    const mr = 28 + rng() * 88;
    airbrush(ctx, mx, my, mr, rng() > 0.5 ? '#96989e' : '#4b4d56', 0.17);
  }
  // Poças molhadas orgânicas (vários lóbulos irregulares espalhados, sem parecer ovais repetidas!)
  for (let i = 0; i < 4; i++) {
    const px = 90 + rng() * (size - 180);
    const py = 90 + rng() * (size - 180);
    const lobes = 5 + Math.floor(rng() * 4);
    for (let l = 0; l < lobes; l++) {
      const lx = px + (rng() - 0.5) * size * 0.16;
      const ly = py + (rng() - 0.5) * size * 0.14;
      const rad = (24 + rng() * 54) * (size / 512);

      const cg = ctx.createRadialGradient(lx, ly, 4, lx, ly, rad);
      cg.addColorStop(0, 'rgba(38,34,54,0.22)');
      cg.addColorStop(0.65, 'rgba(44,40,60,0.12)');
      cg.addColorStop(1, 'rgba(44,40,60,0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(lx, ly, rad, 0, Math.PI * 2);
      ctx.fill();

      const rg = rCtx.createRadialGradient(lx, ly, 4, lx, ly, rad);
      rg.addColorStop(0, 'rgba(28,28,28,0.88)'); // poça úmida reflexiva (roughness ~0.14)
      rg.addColorStop(0.6, 'rgba(72,72,72,0.55)');
      rg.addColorStop(1, 'rgba(224,224,224,0)');
      rCtx.fillStyle = rg;
      rCtx.beginPath();
      rCtx.arc(lx, ly, rad, 0, Math.PI * 2);
      rCtx.fill();
    }
  }
  // Rachaduras finas no piso
  ctx.strokeStyle = 'rgba(34,29,48,0.42)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 4; i++) {
    let cx = rng() * size;
    let cy = rng() * size;
    let ang = rng() * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 6; s++) {
      ang += (rng() - 0.5) * 0.9;
      cx += Math.cos(ang) * (16 + rng() * 24);
      cy += Math.sin(ang) * (16 + rng() * 24);
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }
  const cols = [ESTETICA_PALETTE.pink, ESTETICA_PALETTE.lime, ESTETICA_PALETTE.cyan, ESTETICA_PALETTE.orange];
  for (let i = 0; i < 12; i++) {
    sprayCloud(ctx, rng() * size, rng() * size, 16 + rng() * 32, cols[i % cols.length], 22, rng, 0.16);
  }
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(26,22,38,0.055)';
    ctx.fillRect(rng() * size, rng() * size, 2, 2);
  }

  return { colorCanvas, bumpCanvas, roughnessCanvas };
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
  for (let i = 0; i < 14; i++) {
    airbrush(ctx, rng() * size, rng() * size, 12 + rng() * 24, '#6e4736', 0.14);
  }

  return { colorCanvas, bumpCanvas };
}

/** Atlas vertical único com as frases de degrau pintadas à mão (F5-03). */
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

    ctx.fillStyle = 'rgba(255,255,255,0.11)';
    ctx.fillRect(0, y0, W, 6);
    ctx.fillStyle = 'rgba(20,16,32,0.32)';
    ctx.fillRect(0, y0 + rowH - 8, W, 8);
    sprayCloud(ctx, 200 + rng() * 624, y0 + rowH * 0.5, 95, col, 40, rng, 0.2);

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
      emScale: 1,
      alpha: 0.92,
      rng,
    });

    if (rng() > 0.35) {
      const sideX = rng() > 0.5 ? 65 + rng() * 60 : W - 65 - rng() * 60;
      sprayPolyline(ctx, eCtx, [[sideX - 20, y0 + 42], [sideX + 20, y0 + 84]], {
        color: colors[(i + 2) % colors.length], width: 4.5, wobble: 2.5, spatter: 0.9, dripChance: 0.08, emissiveAlpha: 0.4, emScale: 1, alpha: 0.85, outlined: true, rng,
      });
    }
  }

  return { colorCanvas, emissiveCanvas, count };
}
