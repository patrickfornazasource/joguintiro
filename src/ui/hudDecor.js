// Enfeites do HUD B2 (adesivo e pichação): desenhos SVG leves, feitos uma vez ao abrir o jogo e
// nunca redesenhados. Nenhum filtro (blur, turbulência): só formas chapadas.
// O respingo de spray atrás da doca é sorteado com semente fixa (sempre igual).
import { HUD_THEME } from '../config/hudTheme.js';

/** Números pseudoaleatórios repetíveis (mulberry32). */
export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const r1 = (v) => Math.round(v * 10) / 10;

/** Mira stencil: 4 cantos com halo escuro e o ponto verde-limão no meio (30 x 30). */
export function crosshairSvg(theme = HUD_THEME) {
  const c = theme.COLORS;
  const s = theme.SIZES.CROSSHAIR;
  const a = 2.5;
  const b = 10;
  const e = s - a;
  const corners = `M${a} ${b}V${a}H${b} M${s - b} ${a}H${e}V${b} M${e} ${s - b}V${e}H${s - b} M${b} ${e}H${a}V${s - b}`;
  const m = s / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}" aria-hidden="true">`
    + `<path d="${corners}" fill="none" stroke="${c.INK}" stroke-width="4.6" stroke-linecap="square"/>`
    + `<path d="${corners}" fill="none" stroke="${c.WHITE}" stroke-width="2" stroke-linecap="square"/>`
    + `<circle cx="${m}" cy="${m}" r="1.8" fill="${c.LIME}" stroke="${c.INK}" stroke-width="1.2"/></svg>`;
}

/** Respingo de spray atrás da doca (manchas de pontinhos em magenta, ciano e verde-limão). */
export function spraySvg(theme = HUD_THEME, seed = 7) {
  const c = theme.COLORS;
  const { w, h } = theme.LAYOUT.SPRAY;
  const rnd = seededRandom(seed);
  const blobs = [
    { x: 60, y: 34, rx: 70, ry: 30, color: c.MAGENTA },
    { x: 250, y: 24, rx: 110, ry: 26, color: c.CYAN },
    { x: 350, y: 40, rx: 48, ry: 30, color: c.MAGENTA },
    { x: 150, y: 30, rx: 60, ry: 24, color: c.LIME },
  ];
  let dots = '';
  for (const bl of blobs) {
    // Miolo cheio e borda esfarelada (pontinhos que escapam).
    dots += `<ellipse cx="${bl.x}" cy="${bl.y}" rx="${r1(bl.rx * 0.62)}" ry="${r1(bl.ry * 0.55)}" fill="${bl.color}" opacity="0.55"/>`;
    for (let i = 0; i < 26; i++) {
      const ang = rnd() * Math.PI * 2;
      const d = 0.45 + rnd() * 0.65;
      const x = bl.x + Math.cos(ang) * bl.rx * d;
      const y = bl.y + Math.sin(ang) * bl.ry * d;
      const r = 0.8 + rnd() * (d < 0.8 ? 6 : 2.2);
      dots += `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}" fill="${bl.color}" opacity="${r1(0.35 + rnd() * 0.5)}"/>`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${dots}</svg>`;
}

/** Pingos escorrendo abaixo dos adesivos, rabiscos de canetão ("x", "///") e uma tag pequena. */
export function dripsSvg(theme = HUD_THEME) {
  const c = theme.COLORS;
  const { w, h } = theme.LAYOUT.DRIPS;
  // [x, y de saída (borda de baixo do adesivo), comprimento, cor]
  const drips = [
    [44, 131, 14, c.WHITE], [64, 132, 7, c.CYAN], [128, 130, 18, c.CYAN],
    [214, 128, 11, c.CYAN], [262, 127, 20, c.MAGENTA], [338, 125, 9, c.WHITE], [392, 124, 15, c.CYAN],
  ];
  let out = '';
  for (const [x, y, len, color] of drips) {
    out += `<path d="M${x - 2} ${y}Q${x} ${y + 2} ${x} ${y + len}" stroke="${c.INK}" stroke-width="4" fill="none" stroke-linecap="round"/>`
      + `<path d="M${x - 2} ${y}Q${x} ${y + 2} ${x} ${y + len}" stroke="${color}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`
      + `<circle cx="${x}" cy="${y + len + 1.5}" r="2.4" fill="${color}" stroke="${c.INK}" stroke-width="1"/>`;
  }
  // Rabiscos: "x" ciano entre os adesivos, "///" laranja no canto, tag "CORRE" embaixo.
  out += `<path d="M212 26l9 9M221 26l-9 9" stroke="${c.CYAN}" stroke-width="2.4" stroke-linecap="round"/>`;
  out += `<path d="M420 72l6 -12M428 74l6 -12M436 76l6 -12" stroke="${c.ORANGE}" stroke-width="2.6" stroke-linecap="round"/>`;
  out += `<text x="414" y="146" transform="rotate(-8 414 146)" font-family="Permanent Marker, cursive" font-size="10" fill="${c.LIME}" stroke="${c.INK}" stroke-width="0.6">CORRE</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${out}</svg>`;
}
