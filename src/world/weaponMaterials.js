// Materiais PBR realistas (metal escovado com desgaste, borracha texturizada, fita isolante,
// adesivos punk e spray) e mapa de reflexo de ambiente para as armas em primeira pessoa.
// Tudo gerado uma vez na abertura (zero alocação por quadro). Seguro para rodar sem DOM nos testes.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ART_PALETTE } from '../config/artPalette.js';
import { PMREMGenerator as WebGPUPMREMGenerator, CubeRenderTarget } from 'three/webgpu';

const hasCanvas = () => typeof document !== 'undefined' && typeof document.createElement === 'function';

/** Gerador determinístico simples para arranhões, granulação e respingos sempre iguais. */
function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createCanvasTex(w, h, drawFn, { srgb = true, repeatX = 1, repeatY = 1 } = {}) {
  if (!hasCanvas()) return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  drawFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Cria conjunto PBR (cor, rugosidade, relevo) de metal escuro escovado com desgaste e arranhões. */
function buildGunmetalSet(baseHex, brightHex, seed) {
  const map = createCanvasTex(512, 512, (ctx, w, h) => {
    const rng = makeRng(seed);
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, w, h);
    // Veios de usinagem / aço escovado horizontais
    for (let i = 0; i < 420; i++) {
      const y = rng() * h;
      const alpha = 0.03 + rng() * 0.08;
      ctx.fillStyle = rng() > 0.45 ? `rgba(210,215,235,${alpha})` : `rgba(10,10,18,${alpha})`;
      ctx.fillRect(0, y, w, 1 + rng() * 1.5);
    }
    // Manchas sutis de óleo / uso
    for (let i = 0; i < 24; i++) {
      const x = rng() * w;
      const y = rng() * h;
      const r = 24 + rng() * 65;
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, 'rgba(18,16,28,0.22)');
      g.addColorStop(1, 'rgba(18,16,28,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Arranhões metálicos claros
    ctx.strokeStyle = brightHex;
    for (let i = 0; i < 75; i++) {
      const x = rng() * w;
      const y = rng() * h;
      const len = 10 + rng() * 55;
      const ang = (rng() - 0.5) * 0.45;
      ctx.globalAlpha = 0.14 + rng() * 0.25;
      ctx.lineWidth = 0.7 + rng() * 1.2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // Linhas sutis de junção de chapas
    ctx.strokeStyle = 'rgba(12,12,18,0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(4, 4, w - 8, h - 8);
  });

  const roughnessMap = createCanvasTex(256, 256, (ctx, w, h) => {
    const rng = makeRng(seed + 7);
    ctx.fillStyle = '#9c9c9c'; // ~0.61 rugosidade base
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      const y = rng() * h;
      const v = Math.floor(115 + rng() * 85);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, w, 1 + rng() * 2);
    }
    // Arranhões mais brilhantes (rugosidade menor = mais escuro no mapa)
    ctx.strokeStyle = '#383838';
    for (let i = 0; i < 55; i++) {
      const x = rng() * w;
      const y = rng() * h;
      const len = 8 + rng() * 36;
      const ang = (rng() - 0.5) * 0.45;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
    }
  }, { srgb: false });

  const bumpMap = createCanvasTex(256, 256, (ctx, w, h) => {
    const rng = makeRng(seed + 13);
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 240; i++) {
      const y = rng() * h;
      const v = Math.floor(114 + rng() * 28);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, w, 1);
    }
    ctx.strokeStyle = '#404040';
    for (let i = 0; i < 45; i++) {
      const x = rng() * w;
      const y = rng() * h;
      const len = 8 + rng() * 34;
      const ang = (rng() - 0.5) * 0.45;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
    }
  }, { srgb: false });

  return { map, roughnessMap, bumpMap };
}

/** Cria textura PBR de borracha/polímero com recartilhado (grip antiderrapante). */
function buildGripSet() {
  const bumpMap = createCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#606060';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#d4d4d4';
    ctx.lineWidth = 2;
    const step = 12;
    for (let i = -h; i < w + h; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + h, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i + h, 0);
      ctx.lineTo(i, h);
      ctx.stroke();
    }
  }, { srgb: false, repeatX: 2, repeatY: 2 });
  return { bumpMap };
}

/** Cria conjunto PBR de fita isolante / fita de perigo com vincos e brilho vinílico. */
function buildHazardTapeSet() {
  const map = createCanvasTex(256, 256, (ctx, w, h) => {
    const rng = makeRng(404);
    ctx.fillStyle = '#19181f';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#eab31a';
    for (let i = -h; i < w + h; i += 48) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 24, 0);
      ctx.lineTo(i + 24 - h, h);
      ctx.lineTo(i - h, h);
      ctx.closePath();
      ctx.fill();
    }
    // Dobras e sujeira de uso real na fita
    for (let y = 0; y < h; y += 32) {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(0, y, w, 3);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(0, y + 3, w, 2);
    }
    for (let i = 0; i < 140; i++) {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(20,18,24,0.22)' : 'rgba(255,240,200,0.12)';
      ctx.fillRect(rng() * w, rng() * h, 4 + rng() * 14, 1 + rng() * 2);
    }
  });

  const bumpMap = createCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) {
      ctx.fillStyle = '#484848';
      ctx.fillRect(0, y, w, 3);
      ctx.fillStyle = '#b8b8b8';
      ctx.fillRect(0, y + 3, w, 5);
    }
  }, { srgb: false });

  return { map, bumpMap };
}

/** Cria textura PBR de fita isolante preta com voltas sobrepostas. */
function buildBlackTapeSet() {
  const bumpMap = createCanvasTex(256, 256, (ctx, w, h) => {
    const rng = makeRng(505);
    ctx.fillStyle = '#787878';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 28) {
      ctx.fillStyle = '#383838';
      ctx.fillRect(0, y, w, 3);
      ctx.fillStyle = '#aeaeae';
      ctx.fillRect(0, y + 3, w, 6);
    }
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(0, rng() * h, w, 1);
    }
  }, { srgb: false });
  return { bumpMap };
}

/** Desenha efeito realista de spray (névoa suave + gotículas + escorridos). */
function drawSpraySplatter(ctx, cx, cy, r, color, rng) {
  const g = ctx.createRadialGradient(cx, cy, r * 0.15, cx, cy, r);
  g.addColorStop(0, color);
  g.addColorStop(0.65, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = color;
  for (let i = 0; i < 24; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = r * (0.45 + rng() * 0.95);
    const dr = 1 + rng() * 3.8;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist, dr, 0, Math.PI * 2);
    ctx.fill();
  }
  // Escorridos de tinta
  for (let i = 0; i < 3; i++) {
    const dx = cx + (rng() - 0.5) * r * 0.9;
    const len = 14 + rng() * 34;
    ctx.fillRect(dx, cy + r * 0.35, 2.5 + rng() * 2, len);
  }
}

/** Cria decalques punk detalhados (spray + adesivos + numeração) sobre metal escovado. */
function buildWeaponDecalMaps() {
  // 1. Lateral do Rifle Cinético
  const rifleDecal = createCanvasTex(512, 256, (ctx, w, h) => {
    const rng = makeRng(101);
    ctx.fillStyle = '#31323d';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 200; i++) {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(210,215,235,0.05)' : 'rgba(10,10,16,0.07)';
      ctx.fillRect(0, rng() * h, w, 1.5);
    }
    // Painel chanfrado pintado
    ctx.strokeStyle = 'rgba(16,16,24,0.7)';
    ctx.lineWidth = 4;
    ctx.strokeRect(14, 16, w - 28, h - 32);
    // 3 faixas de spray laranja com escorridos e textura granulada
    for (let i = 0; i < 3; i++) {
      const bx = 92 + i * 52;
      ctx.fillStyle = ART_PALETTE.ORANGE;
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.moveTo(bx, 24);
      ctx.lineTo(bx + 24, 24);
      ctx.lineTo(bx - 12, 164);
      ctx.lineTo(bx - 36, 164);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(bx - 22, 160, 5, 28 + i * 11);
      ctx.fillRect(bx - 10, 162, 3, 18 + (i % 2) * 14);
    }
    ctx.globalAlpha = 1;
    // Estêncil técnico branco gasto
    ctx.fillStyle = 'rgba(240,242,255,0.75)';
    ctx.font = 'bold 20px monospace';
    ctx.fillText('LN // MK-01', 28, 224);
    // Adesivo vinil rosa punk com borda branca
    ctx.save();
    ctx.translate(342, 128);
    ctx.rotate(-0.14);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-52, -32, 104, 64);
    ctx.fillStyle = ART_PALETTE.PINK;
    ctx.fillRect(-47, -27, 94, 54);
    ctx.fillStyle = '#181422';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText('RUSH!', -38, 10);
    ctx.restore();
    // Adesivo redondo ciano
    ctx.save();
    ctx.translate(432, 82);
    ctx.rotate(0.24);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 29, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ART_PALETTE.CYAN;
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#151520';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText('UV', -15, 7);
    ctx.restore();
    // Arranhões por cima dos adesivos e da tinta
    ctx.strokeStyle = 'rgba(220,224,240,0.4)';
    for (let i = 0; i < 45; i++) {
      const x = rng() * w;
      const y = rng() * h;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 12 + rng() * 36, y + (rng() - 0.5) * 10);
      ctx.stroke();
    }
  });

  // 2. Tanque pressurizado da Spray
  const sprayTank = createCanvasTex(256, 256, (ctx, w, h) => {
    const rng = makeRng(202);
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#8f197b');
    grad.addColorStop(0.5, '#d928b8');
    grad.addColorStop(1, '#7c146b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    // Faixas metálicas nas bordas
    ctx.fillStyle = '#707485';
    ctx.fillRect(0, 0, w, 24);
    ctx.fillRect(0, h - 24, w, 24);
    // Respingo realista verde-limão
    drawSpraySplatter(ctx, 132, 118, 44, ART_PALETTE.LIME, rng);
    // Etiqueta de pressão + adesivo
    ctx.fillStyle = '#f5f2ff';
    ctx.fillRect(24, 174, 84, 34);
    ctx.fillStyle = '#1a1624';
    ctx.font = 'bold 16px monospace';
    ctx.fillText('300 PSI', 32, 197);
  });

  // 3. Tubo frontal da Lata (metal industrial + caveira em estêncil + riscos)
  const lataTube = createCanvasTex(512, 256, (ctx, w, h) => {
    const rng = makeRng(303);
    ctx.fillStyle = '#3c3d4a';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 240; i++) {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(220,225,240,0.06)' : 'rgba(12,12,18,0.08)';
      ctx.fillRect(0, rng() * h, w, 2);
    }
    // Faixa de aviso e estêncil de caveira punk
    ctx.fillStyle = 'rgba(244,244,255,0.92)';
    ctx.beginPath();
    ctx.arc(256, 108, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(230, 138, 52, 28);
    ctx.fillStyle = '#262530';
    ctx.beginPath();
    ctx.arc(240, 108, 11, 0, Math.PI * 2);
    ctx.arc(272, 108, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(251, 125, 10, 10);
    // Escorridos do estêncil
    ctx.fillStyle = 'rgba(244,244,255,0.85)';
    ctx.fillRect(234, 166, 6, 30);
    ctx.fillRect(252, 166, 6, 42);
    ctx.fillRect(270, 166, 5, 22);
    // Respingo sutil verde-limão
    drawSpraySplatter(ctx, 110, 140, 26, ART_PALETTE.LIME, rng);
    // Numeração
    ctx.fillStyle = 'rgba(255,207,122,0.8)';
    ctx.font = 'bold 22px monospace';
    ctx.fillText('LATA // 03', 340, 212);
  });

  // 4. Lateral da Sniper de Carga
  const sniperDecal = createCanvasTex(512, 256, (ctx, w, h) => {
    const rng = makeRng(606);
    ctx.fillStyle = '#2d2d39';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 200; i++) {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(200,205,230,0.05)' : 'rgba(10,10,16,0.08)';
      ctx.fillRect(0, rng() * h, w, 1.5);
    }
    // Spray roxo UV suave
    drawSpraySplatter(ctx, 118, 92, 42, ART_PALETTE.UV_PURPLE, rng);
    // Faixa técnica âmbar
    ctx.fillStyle = ART_PALETTE.AMBER;
    ctx.fillRect(24, 198, 160, 10);
    ctx.fillStyle = 'rgba(240,242,255,0.78)';
    ctx.font = 'bold 20px monospace';
    ctx.fillText('RAIL // 21M/S', 26, 186);
    // Adesivo laranja + adesivo rosa
    ctx.save();
    ctx.translate(336, 118);
    ctx.rotate(0.12);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-52, -28, 104, 56);
    ctx.fillStyle = ART_PALETTE.ORANGE;
    ctx.fillRect(-47, -23, 94, 46);
    ctx.fillStyle = '#181422';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('HV-MAX', -42, 9);
    ctx.restore();

    ctx.save();
    ctx.translate(432, 168);
    ctx.rotate(-0.18);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-34, -20, 68, 40);
    ctx.fillStyle = ART_PALETTE.PINK;
    ctx.fillRect(-30, -16, 60, 32);
    ctx.restore();
  });

  // 5. Mostrador de pressão da Spray
  const gaugeDial = createCanvasTex(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#16141f';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#ff2bd6';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(64, 64, 50, Math.PI * 0.75, Math.PI * 2.25);
    ctx.stroke();
    // Marcações do relógio
    ctx.strokeStyle = '#f2f0ff';
    ctx.lineWidth = 3;
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI * 0.75 + (i / 8) * Math.PI * 1.5;
      ctx.beginPath();
      ctx.moveTo(64 + Math.cos(a) * 34, 64 + Math.sin(a) * 34);
      ctx.lineTo(64 + Math.cos(a) * 44, 64 + Math.sin(a) * 44);
      ctx.stroke();
    }
    // Ponteiro
    ctx.strokeStyle = '#7dff3a';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(64, 64);
    ctx.lineTo(96, 38);
    ctx.stroke();
    ctx.fillStyle = '#d8d4e8';
    ctx.beginPath();
    ctx.arc(64, 64, 7, 0, Math.PI * 2);
    ctx.fill();
  });

  return { rifleDecal, sprayTank, lataTube, sniperDecal, gaugeDial };
}

/** Cria a paleta PBR compartilhada das 4 armas (chamada uma vez por viewmodel). */
export function createWeaponMaterials() {
  const darkMetalSet = buildGunmetalSet('#2f303b', '#8d92ab', 11);
  const steelSet = buildGunmetalSet('#7f8496', '#d8dceb', 29);
  const alloySet = buildGunmetalSet('#505363', '#b3b8cc', 47);
  const gripSet = buildGripSet();
  const hazardSet = buildHazardTapeSet();
  const blackTapeSet = buildBlackTapeSet();
  const decals = buildWeaponDecalMaps();

  const std = (opts) => new THREE.MeshStandardMaterial(opts);

  return {
    darkMetal: std({
      color: darkMetalSet.map ? 0xffffff : 0x2f303b,
      map: darkMetalSet.map,
      roughnessMap: darkMetalSet.roughnessMap,
      bumpMap: darkMetalSet.bumpMap,
      bumpScale: 0.0025,
      metalness: 0.78,
      roughness: 0.52,
    }),
    alloy: std({
      color: alloySet.map ? 0xffffff : 0x505363,
      map: alloySet.map,
      roughnessMap: alloySet.roughnessMap,
      bumpMap: alloySet.bumpMap,
      bumpScale: 0.002,
      metalness: 0.82,
      roughness: 0.44,
    }),
    steel: std({
      color: steelSet.map ? 0xffffff : 0x8a8fa3,
      map: steelSet.map,
      roughnessMap: steelSet.roughnessMap,
      bumpMap: steelSet.bumpMap,
      bumpScale: 0.0018,
      metalness: 0.9,
      roughness: 0.34,
    }),
    bore: std({ color: 0x09090d, metalness: 0.2, roughness: 0.92 }),
    rivet: std({ color: 0xd0d4e6, metalness: 0.92, roughness: 0.24 }),
    copper: std({
      color: 0xd17938,
      roughnessMap: steelSet.roughnessMap,
      metalness: 0.88,
      roughness: 0.32,
    }),
    brass: std({
      color: 0xd4ad4c,
      roughnessMap: steelSet.roughnessMap,
      metalness: 0.88,
      roughness: 0.34,
    }),
    polymer: std({
      color: 0x22232b,
      bumpMap: gripSet.bumpMap,
      bumpScale: 0.0035,
      metalness: 0.08,
      roughness: 0.82,
    }),
    rubber: std({
      color: 0x18181f,
      bumpMap: gripSet.bumpMap,
      bumpScale: 0.0022,
      metalness: 0.04,
      roughness: 0.9,
    }),
    blackTape: std({
      color: 0x1b1a22,
      bumpMap: blackTapeSet.bumpMap,
      bumpScale: 0.004,
      metalness: 0.06,
      roughness: 0.55,
    }),
    hazardTape: std({
      color: hazardSet.map ? 0xffffff : 0xeab31a,
      map: hazardSet.map,
      bumpMap: hazardSet.bumpMap,
      bumpScale: 0.004,
      metalness: 0.05,
      roughness: 0.58,
    }),
    riflePanel: std({
      color: decals.rifleDecal ? 0xffffff : 0x3b3c4a,
      map: decals.rifleDecal,
      roughnessMap: darkMetalSet.roughnessMap,
      bumpMap: darkMetalSet.bumpMap,
      bumpScale: 0.002,
      metalness: 0.55,
      roughness: 0.48,
    }),
    sprayTank: std({
      color: decals.sprayTank ? 0xffffff : 0xd928b8,
      map: decals.sprayTank,
      roughnessMap: steelSet.roughnessMap,
      metalness: 0.45,
      roughness: 0.36,
    }),
    lataStencil: std({
      color: decals.lataTube ? 0xffffff : 0x454654,
      map: decals.lataTube,
      roughnessMap: darkMetalSet.roughnessMap,
      bumpMap: darkMetalSet.bumpMap,
      bumpScale: 0.0024,
      metalness: 0.62,
      roughness: 0.5,
    }),
    sniperPanel: std({
      color: decals.sniperDecal ? 0xffffff : 0x363645,
      map: decals.sniperDecal,
      roughnessMap: darkMetalSet.roughnessMap,
      bumpMap: darkMetalSet.bumpMap,
      bumpScale: 0.002,
      metalness: 0.58,
      roughness: 0.46,
    }),
    gaugeDial: std({
      color: decals.gaugeDial ? 0xffffff : 0x20182b,
      map: decals.gaugeDial,
      emissive: 0x55184a,
      emissiveIntensity: 0.45,
      metalness: 0.25,
      roughness: 0.22,
    }),
    canOrange: std({ color: ART_PALETTE.ORANGE, metalness: 0.42, roughness: 0.34 }),
    canCyan: std({ color: ART_PALETTE.CYAN, metalness: 0.42, roughness: 0.34 }),
    limePaint: std({ color: ART_PALETTE.LIME, metalness: 0.12, roughness: 0.45 }),
    pinkPaint: std({ color: ART_PALETTE.PINK, metalness: 0.12, roughness: 0.45 }),
    scopeGlass: std({
      color: 0x1a1438,
      emissive: 0x6224ff,
      emissiveIntensity: 0.7,
      metalness: 0.95,
      roughness: 0.08,
    }),
  };
}

/**
 * Gerador de reflexo (PMREM) do desenhista do jogo: o do WebGPURenderer (three/webgpu, F5-10, também
 * na reserva WebGL2 dele) ou o do WebGL antigo (testes e ferramentas).
 */
function newPmrem(renderer) {
  return renderer.isWebGPURenderer ? new WebGPUPMREMGenerator(renderer) : new THREE.PMREMGenerator(renderer);
}

/**
 * Gera mapa de ambiente PBR uma única vez (RoomEnvironment + painéis de luz neon do subsolo)
 * para que aço escovado, cobre, latão e lentes reflitam com realismo.
 */
export function createWeaponEnvMap(renderer) {
  if (!renderer) return null;
  const pmrem = newPmrem(renderer);
  const envScene = new RoomEnvironment();
  // Adiciona dois painéis sutis de cor do subsolo (roxo UV e ciano) ao reflexo metálico
  const uvPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(6, 2),
    new THREE.MeshBasicMaterial({ color: 0x6b32ff, side: THREE.DoubleSide }),
  );
  uvPanel.position.set(-5, 2.5, 2);
  uvPanel.lookAt(0, 0, 0);
  envScene.add(uvPanel);

  const cyanPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(5, 1.5),
    new THREE.MeshBasicMaterial({ color: 0x38d8ff, side: THREE.DoubleSide }),
  );
  cyanPanel.position.set(5, 3, -3);
  cyanPanel.lookAt(0, 0, 0);
  envScene.add(cyanPanel);

  const envRT = pmrem.fromScene(envScene, 0.04);
  envScene.dispose();
  uvPanel.geometry.dispose();
  uvPanel.material.dispose();
  cyanPanel.geometry.dispose();
  cyanPanel.material.dispose();
  pmrem.dispose();
  return envRT.texture;
}

/**
 * Captura uma única vez ao abrir um cubemap 128x128 do mapa real (tubos LED, pichações, zonas neon)
 * e converte via PMREMGenerator para o envMap PBR do viewmodel. Descarta o CubeRenderTarget logo após.
 */
export function captureMapEnvMap(renderer, worldScene, pos = [0, 3.5, 0]) {
  if (!renderer || !worldScene) return createWeaponEnvMap(renderer);
  try {
    const CubeRT = renderer.isWebGPURenderer ? CubeRenderTarget : THREE.WebGLCubeRenderTarget;
    const cubeRT = new CubeRT(128, {
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      type: THREE.HalfFloatType,
    });
    const cubeCam = new THREE.CubeCamera(0.2, 120, cubeRT);
    cubeCam.position.set(pos[0], pos[1], pos[2]);
    cubeCam.update(renderer, worldScene);

    const pmrem = newPmrem(renderer);
    pmrem.compileCubemapShader?.();
    const envRT = pmrem.fromCubemap(cubeRT.texture);

    cubeRT.dispose();
    pmrem.dispose();
    return envRT.texture;
  } catch {
    return createWeaponEnvMap(renderer);
  }
}
