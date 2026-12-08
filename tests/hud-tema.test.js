// Tema do HUD (art/hud-1): cores, fontes e tamanhos num lugar só (src/config/hudTheme.js), o CSS
// gerado por src/ui/hudStyle.js, as fontes locais e os modos ?reduzir=1 e qualidade baixa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { HUD_THEME, HUD_FONT_FACES } from '../src/config/hudTheme.js';
import { HUD, DAMAGE_NUMBERS } from '../src/config/camera.js';
import { hudCss, hudFontFaceCss, hudModeClasses, hudMotion, hudScale, installHudStyle, HUD_STYLE_ID, HUD_REDUCE_CLASS, HUD_LOW_CLASS } from '../src/ui/hudStyle.js';
import { floatingNumberScreen } from '../src/ui/damageNumbers.js';
import { scoreStripView } from '../src/ui/scoreboard.js';
import { healthLow, respawnFraction, deathCauseText, createHitSticker } from '../src/ui/combatHud.js';
import { crosshairSvg, spraySvg, dripsSvg } from '../src/ui/hudDecor.js';

const ROOT = new URL('../', import.meta.url);
const read = (rel) => fs.readFileSync(new URL(rel, ROOT), 'utf8');
const HUD_FILES = ['src/ui/hudDecor.js', 'src/ui/hud.js', 'src/ui/combatHud.js', 'src/ui/damageNumbers.js', 'src/ui/killFeed.js', 'src/ui/scoreboard.js', 'src/ui/timer.js', 'src/ui/startScreen.js'];

test('toda classe hud-* usada pelo HUD tem regra no CSS do tema', () => {
  const css = hudCss();
  const used = new Set();
  for (const f of HUD_FILES) {
    for (const m of read(f).matchAll(/className\s*=\s*'([^']*)'/g)) for (const c of m[1].split(/\s+/).filter(Boolean)) used.add(c);
    for (const m of read(f).matchAll(/make\('\w+', '([^']*)'/g)) for (const c of m[1].split(/\s+/).filter(Boolean)) used.add(c);
  }
  assert.ok(used.size > 30, `poucas classes achadas: ${used.size}`);
  // Classes só de marcação (sem estilo próprio).
  const markOnly = new Set(['hud-dano-valor', 'hud-acerto-numero', 'hud-vel-f0']);
  for (const c of used) {
    if (markOnly.has(c)) continue;
    assert.ok(css.includes(`.${c}{`) || css.includes(`.${c},`), `falta regra para .${c}`);
  }
});

test('os arquivos do HUD não têm cor solta: as cores vêm do tema', () => {
  for (const f of HUD_FILES) {
    const code = read(f).split('\n').filter((l) => !/^\s*(\/\/|\*)/.test(l)).join('\n');
    assert.doesNotMatch(code, /['"`]#[0-9a-fA-F]{3,8}['"`]/, `${f} tem cor solta`);
    assert.doesNotMatch(code, /rgba\(/, `${f} tem cor solta`);
  }
});

test('cores e tamanhos de camera.js (HUD, DAMAGE_NUMBERS) vêm do tema', () => {
  assert.deepEqual([...HUD.SPEED_COLORS], [...HUD_THEME.COLORS.SPEED]);
  assert.equal(HUD.BACKDROP, HUD_THEME.COLORS.BACKDROP);
  assert.equal(HUD.CHARGE_NOTE_COLOR, HUD_THEME.COLORS.UV);
  assert.equal(HUD.HIT_MARKER_SIZE, HUD_THEME.SIZES.HIT_MARKER);
  assert.equal(HUD.CROSSHAIR_CHARGE_BAR_WIDTH, HUD_THEME.SIZES.NEAR_CHARGE_BAR_WIDTH);
  assert.equal(DAMAGE_NUMBERS.FONT_SIZE, HUD_THEME.SIZES.DAMAGE_NUMBER_FONT);
  assert.equal(DAMAGE_NUMBERS.COLORS.head, HUD_THEME.COLORS.HEAD);
});

test('fontes livres locais: cada arquivo existe, é woff2, tem licença e crédito', () => {
  const credits = read('docs/CREDITOS-ARTE.md');
  const families = new Set(HUD_FONT_FACES.map((f) => f.family));
  assert.deepEqual([...families].sort(), ['Bungee', 'JetBrains Mono', 'Permanent Marker', 'Space Grotesk']);
  for (const f of HUD_FONT_FACES) {
    const buf = fs.readFileSync(new URL(`public/fonts/${f.file}`, ROOT));
    assert.equal(buf.subarray(0, 4).toString('latin1'), 'wOF2', `${f.file} não é woff2`);
    assert.ok(buf.length < 40_000, `${f.file} grande demais (${buf.length} bytes)`);
    assert.ok(credits.includes(f.file), `${f.file} sem crédito em docs/CREDITOS-ARTE.md`);
  }
  for (const lic of ['OFL-bungee.txt', 'OFL-space-grotesk.txt', 'OFL-jetbrains-mono.txt']) {
    assert.match(read(`public/fonts/${lic}`), /SIL Open Font License, Version 1\.1/);
  }
  assert.match(read('public/fonts/LICENCA-permanent-marker.txt'), /Apache License\s+Version 2\.0/);
  const faces = hudFontFaceCss();
  assert.equal(faces.match(/@font-face/g).length, HUD_FONT_FACES.length);
  assert.match(faces, /font-display:swap/);
  assert.match(faces, /url\('\/fonts\/bungee-latin-400-normal\.woff2'\)/);
});

test('modos: ?reduzir=1 e qualidade baixa viram classes no <html>', () => {
  assert.deepEqual(hudModeClasses({}), []);
  assert.deepEqual(hudModeClasses({ reduce: true }), [HUD_REDUCE_CLASS]);
  assert.deepEqual(hudModeClasses({ quality: 'baixa' }), [HUD_LOW_CLASS]);
  assert.deepEqual(hudModeClasses({ reduce: true, quality: 'baixa' }), [HUD_REDUCE_CLASS, HUD_LOW_CLASS]);
  const css = hudCss();
  assert.match(css, new RegExp(`:root\\.${HUD_REDUCE_CLASS} \\[class\\^="hud-"\\][^{]*\\{animation:none !important;transition:none !important;\\}`));
  // Com ?reduzir=1 e na qualidade baixa, o brilho some e os enfeites diminuem (baixa: somem).
  assert.ok(css.includes(`:root.${HUD_REDUCE_CLASS}{--hud-brilho:0 0 0;--hud-enfeite:${HUD_THEME.DECOR.REDUCED};}`));
  assert.ok(css.includes(`:root.${HUD_LOW_CLASS}{--hud-brilho:0 0 0;--hud-enfeite:0;}`));
  assert.ok(css.includes(`:root.${HUD_LOW_CLASS} .hud-enfeite{display:none;}`));
});

test('?reduzir=1: números de dano sobem menos e não espalham para os lados', () => {
  const n = { offsetX: 36 };
  const st = { rise: 40 };
  const screen = { x: 100, y: 200 };
  assert.deepEqual(floatingNumberScreen(screen, n, st), { x: 136, y: 160 });
  assert.deepEqual(floatingNumberScreen(screen, n, st, hudMotion({ reduce: false })), { x: 136, y: 160 });
  const r = floatingNumberScreen(screen, n, st, hudMotion({ reduce: true }));
  assert.equal(r.x, 100);
  assert.equal(r.y, 200 - 40 * HUD_THEME.REDUCED.DAMAGE_RISE_SCALE);
});

test('installHudStyle põe a <style> uma vez e troca as classes de modo', () => {
  const classes = new Set();
  const added = [];
  const doc = {
    getElementById: (id) => added.find((e) => e.id === id) ?? null,
    createElement: () => ({ id: '', textContent: '' }),
    head: { appendChild: (e) => added.push(e) },
    documentElement: { classList: { add: (...c) => c.forEach((x) => classes.add(x)), remove: (...c) => c.forEach((x) => classes.delete(x)) } },
  };
  const a = installHudStyle({ doc, quality: 'baixa' });
  assert.ok(classes.has(HUD_LOW_CLASS));
  installHudStyle({ doc, quality: 'baixa' });
  assert.equal(added.length, 1);
  assert.equal(added[0].id, HUD_STYLE_ID);
  assert.ok(added[0].textContent.includes('.hud-combate{'));
  assert.ok(classes.has(HUD_LOW_CLASS));
  a.setMode({ reduce: true, quality: 'alta' });
  assert.ok(classes.has(HUD_REDUCE_CLASS));
  assert.ok(!classes.has(HUD_LOW_CLASS));
  assert.ok(classes.has('hud-q-alta'));
  assert.deepEqual(a.mode, { reduce: true, quality: 'alta' });
  assert.equal(a.motion.damageJitter, false);
});

test('escala do HUD pela altura da janela (720 px = 1) e com limites', () => {
  assert.equal(hudScale(720), 1);
  assert.equal(hudScale(768), 1.067);
  assert.equal(hudScale(1080), 1.5);
  assert.equal(hudScale(300), HUD_THEME.SCALE.MIN);
  assert.equal(hudScale(4000), HUD_THEME.SCALE.MAX);
  assert.equal(hudScale(undefined), 1);
});

test('placar curto: posição e abates só na sala; sozinho, só a tecla', () => {
  assert.deepEqual(scoreStripView(null), { rank: '', kills: '', online: false });
  const rows = [{ name: 'A', kills: 5, self: false }, { name: 'B', kills: 3, self: true }];
  assert.deepEqual(scoreStripView(rows), { rank: '2º', kills: '3', online: true });
});

test('vida baixa, barrinha do renascer, "eliminado por" e adesivo de acerto', () => {
  assert.equal(healthLow(25), true);
  assert.equal(healthLow(26), false);
  assert.equal(healthLow(10, true), false, 'morto: a tela "Você caiu" já avisa');
  assert.equal(respawnFraction(1, 2), 0.5);
  assert.equal(respawnFraction(5, 2), 1);
  assert.equal(respawnFraction(null, 2), 0);
  assert.equal(deathCauseText({ killer: null, weapon: null }), '');
  assert.equal(deathCauseText({ killer: { name: 'Kira' }, weapon: 'Rifle' }), 'eliminado por Kira · Rifle');
  const st = createHitSticker(0.35);
  st.onEvent({ type: 'shot', hit: 'box' });
  assert.equal(st.visible, false);
  st.onEvent({ type: 'shot', hit: 'target', part: 'body', damage: 20.4 });
  assert.equal(st.text, '+20');
  assert.equal(st.tag, '');
  st.onEvent({ type: 'shot', hit: 'target', part: 'head', damage: 26 });
  assert.equal(st.text, '+46');
  assert.equal(st.tag, 'CABEÇA!');
  st.onEvent({ type: 'shot', hit: 'target', part: 'body', damage: 10, killed: true });
  assert.equal(st.tag, 'ABATE!');
  st.step(0.4);
  assert.equal(st.visible, false);
  assert.equal(st.text, '');
});

test('enfeites SVG: leves, sem filtros e sempre iguais', () => {
  for (const svg of [crosshairSvg(), spraySvg(), dripsSvg()]) {
    assert.match(svg, /^<svg /);
    assert.doesNotMatch(svg, /<filter|feTurbulence|feGaussianBlur|<image/);
    assert.ok(svg.length < 12_000, `SVG grande demais: ${svg.length}`);
  }
  assert.equal(spraySvg(), spraySvg());
});
