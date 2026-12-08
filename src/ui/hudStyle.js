// Estilo do HUD: escreve uma vez, na página, as variáveis CSS e as classes do HUD a partir do tema
// (src/config/hudTheme.js), com as fontes locais (@font-face).
// Também marca a página com as classes de modo:
//   hud-reduzir: ?reduzir=1 / ?reduzir-efeitos=1 (sem piscar, sem animações, sem brilho, enfeites fracos);
//   hud-q-baixa: qualidade gráfica baixa (sem brilho neon e sem respingos/pingos).
// E com a variável --hud-e: o tamanho do HUD pela altura da janela (720 px = 1).
// A lógica (texto do CSS, classes de modo, escala) não usa DOM e é testada no Node.
import { HUD_THEME, HUD_FONT_FACES, HUD_FONT_PATH } from '../config/hudTheme.js';

/** id da <style> do HUD na página. */
export const HUD_STYLE_ID = 'hud-tema';
/** Classes de modo, postas no <html>. */
export const HUD_REDUCE_CLASS = 'hud-reduzir';
export const HUD_LOW_CLASS = 'hud-q-baixa';

const px = (v) => (typeof v === 'number' ? `${v}px` : v);
/** Medida que cresce com o HUD (px na referência de 720 px vezes --hud-e). */
const ep = (v) => `calc(${v}px * var(--hud-e))`;

/** Classes de modo para estas opções (na ordem: reduzir, qualidade baixa). */
export function hudModeClasses({ reduce = false, quality = 'media' } = {}) {
  const out = [];
  if (reduce) out.push(HUD_REDUCE_CLASS);
  if (quality === 'baixa') out.push(HUD_LOW_CLASS);
  return out;
}

/** Tamanho do HUD para esta altura de janela (px): 720 = 1, dentro dos limites do tema. */
export function hudScale(height, theme = HUD_THEME) {
  const s = theme.SCALE;
  const k = Number.isFinite(height) && height > 0 ? height / s.REF_HEIGHT : 1;
  return Math.round(Math.max(s.MIN, Math.min(s.MAX, k)) * 1000) / 1000;
}

/**
 * Ajustes do HUD que o código lê (não só o CSS) para estas opções: quanto os números de dano sobem
 * e se eles espalham para os lados.
 */
export function hudMotion({ reduce = false } = {}, theme = HUD_THEME) {
  return reduce
    ? { damageRiseScale: theme.REDUCED.DAMAGE_RISE_SCALE, damageJitter: theme.REDUCED.DAMAGE_JITTER }
    : { damageRiseScale: 1, damageJitter: true };
}

/** @font-face das fontes locais. */
export function hudFontFaceCss(faces = HUD_FONT_FACES, base = HUD_FONT_PATH) {
  return faces
    .map((f) => `@font-face{font-family:'${f.family}';font-style:normal;font-weight:${f.weight};font-display:swap;src:url('${base}${f.file}') format('woff2');}`)
    .join('\n');
}

/** Variáveis CSS do tema (no :root) e o que muda com cada modo. */
export function hudVariablesCss(theme = HUD_THEME) {
  const c = theme.COLORS;
  const vars = {
    '--hud-e': '1',
    '--hud-adesivo': c.STICKER,
    '--hud-tinta': c.INK,
    '--hud-adesivo-alerta': c.STICKER_LOW,
    '--hud-texto': c.TEXT,
    '--hud-texto-suave': c.TEXT_SOFT,
    '--hud-branco': c.WHITE,
    '--hud-ciano': c.CYAN,
    '--hud-limao': c.LIME,
    '--hud-magenta': c.MAGENTA,
    '--hud-laranja': c.ORANGE,
    '--hud-perigo': c.DANGER,
    '--hud-apagado': c.OFF,
    '--hud-apagado-escuro': c.OFF_DARK,
    '--hud-fundo': c.BACKDROP,
    '--hud-veu-morte': c.DEATH_VEIL,
    '--hud-veu-inicio': c.START_VEIL,
    '--hud-vinheta': c.LOW_VIGNETTE,
    '--hud-fonte-numero': theme.FONTS.NUMBER,
    '--hud-fonte-marcador': theme.FONTS.MARKER,
    '--hud-fonte-mono': theme.FONTS.MONO,
    '--hud-fonte-texto': theme.FONTS.TEXT,
    '--hud-contorno': theme.SHADOW.OUTLINE,
    '--hud-sombra': theme.SHADOW.STICKER,
    '--hud-sombra-p': theme.SHADOW.STICKER_SMALL,
    '--hud-brilho': theme.GLOW.media,
    '--hud-enfeite': String(theme.DECOR.NORMAL),
    '--hud-borda': px(theme.SIZES.BORDER),
  };
  const body = Object.entries(vars).map(([k, v]) => `${k}:${v};`).join('');
  return [
    `:root{${body}}`,
    `:root.hud-q-alta{--hud-brilho:${theme.GLOW.alta};}`,
    `:root.${HUD_REDUCE_CLASS}{--hud-brilho:${theme.GLOW.baixa};--hud-enfeite:${theme.DECOR.REDUCED};}`,
    `:root.${HUD_LOW_CLASS}{--hud-brilho:${theme.GLOW.baixa};--hud-enfeite:${theme.DECOR.LOW};}`,
  ].join('\n');
}

/** Classes dos elementos do HUD (o que muda a cada quadro continua no estilo do próprio elemento). */
export function hudClassesCss(theme = HUD_THEME) {
  const s = theme.SIZES;
  const l = theme.LAYOUT;
  const t = theme.TILT;
  const z = theme.LAYERS;
  const sh = theme.SHADOW;
  const abs = 'position:absolute;';
  const fill = 'position:absolute;left:0;top:0;bottom:0;';
  // Peça da doca de baixo à esquerda: cresce a partir do canto de baixo à esquerda da tela.
  const dock = (pos, tilt, w, h) => `${abs}left:${ep(pos.left)};bottom:${ep(pos.bottom)};${w ? `width:${px(w)};` : ''}${h ? `height:${px(h)};` : ''}box-sizing:border-box;transform-origin:0 100%;transform:scale(var(--hud-e)) rotate(${tilt}deg);`;
  const sticker = (border) => `background:var(--hud-adesivo);border:var(--hud-borda) solid ${border};box-shadow:var(--hud-sombra);border-radius:3px 9px 4px 11px;`;
  const tag = (bg, color, font = 'var(--hud-fonte-marcador)', size = 12) => `display:inline-block;padding:0 5px;background:${bg};color:${color};font:400 ${px(size)}/1.35 ${font};white-space:nowrap;text-shadow:none;`;
  const hitX = l.HIT_STICKER.x;
  const hitY = l.HIT_STICKER.y;
  const rules = {
    // Velocímetro (src/ui/hud.js): adesivo encavalado no topo do cartão de vida.
    '.hud-velocidade': `${dock(l.SPEED, t.SPEED, null, s.SPEED_CARD_H)}position:fixed;min-width:${px(s.SPEED_CARD_W)};display:flex;align-items:baseline;justify-content:center;gap:3px;padding:3px 8px 0;${sticker('var(--hud-limao)')}color:var(--hud-texto);pointer-events:none;z-index:${z.HUD_TOP};white-space:nowrap;`,
    '.hud-velocidade-valor': `font:400 ${px(s.SPEED_FONT)}/1.2 var(--hud-fonte-numero);`,
    '.hud-velocidade-unidade': 'font:700 9px/1 var(--hud-fonte-mono);opacity:0.85;',
    '.hud-velocidade-uv': `${tag('var(--hud-tinta)', 'var(--hud-limao)', 'var(--hud-fonte-marcador)', 11)}margin-left:3px;transform:rotate(-6deg);display:none;`,
    '.hud-vel-f0': '',
    '.hud-vel-f1': 'background:var(--hud-limao);color:var(--hud-tinta);border-color:var(--hud-tinta);box-shadow:var(--hud-sombra-p), var(--hud-brilho) var(--hud-limao);',
    '.hud-vel-f2': 'background:var(--hud-magenta);color:var(--hud-branco);border-color:var(--hud-tinta);box-shadow:var(--hud-sombra-p), var(--hud-brilho) var(--hud-magenta);',
    // HUD de combate (src/ui/combatHud.js)
    '.hud-combate': `position:fixed;inset:0;pointer-events:none;z-index:${z.HUD};font:700 12px/1 var(--hud-fonte-mono);color:var(--hud-texto);`,
    '.hud-vinheta': `${abs}inset:0;display:none;box-shadow:inset 0 0 85px var(--hud-vinheta);animation:hud-pulsa 1.4s ease-in-out infinite alternate;`,
    '.hud-mira': `${abs}left:50%;top:50%;width:${px(s.CROSSHAIR)};height:${px(s.CROSSHAIR)};margin:${px(-s.CROSSHAIR / 2)} 0 0 ${px(-s.CROSSHAIR / 2)};transform:scale(var(--hud-e));line-height:0;`,
    '.hud-dano': `${abs}left:50%;top:calc(50% + ${ep(l.DAMAGE_OFFSET_Y)});transform:translate(-50%, -50%) scale(var(--hud-e)) rotate(${t.DAMAGE}deg);padding:3px 7px 2px;background:var(--hud-adesivo);border:1.8px solid var(--hud-branco);box-shadow:var(--hud-sombra-p);font:400 ${px(s.DAMAGE_FONT)}/1.1 var(--hud-fonte-numero);white-space:nowrap;`,
    '.hud-dano-valor': '',
    '.hud-dano-mult': `margin-left:5px;font:700 ${px(s.DAMAGE_MULT_FONT)}/1 var(--hud-fonte-mono);color:var(--hud-ciano);`,
    '.hud-carga-mira': `${abs}left:calc(50% + ${px(s.NEAR_CHARGE_OFFSET_X)});top:calc(50% + ${ep(s.NEAR_CHARGE_OFFSET_Y)});width:${px(s.NEAR_CHARGE_BAR_WIDTH)};opacity:${theme.OPACITY.NEAR_CHARGE};`,
    '.hud-carga-mira-texto': `font:700 ${px(s.NEAR_CHARGE_FONT)}/1 var(--hud-fonte-mono);text-align:center;white-space:nowrap;margin-bottom:2px;text-shadow:var(--hud-contorno);`,
    '.hud-carga-mira-trilho': `position:relative;height:${px(s.NEAR_CHARGE_BAR_HEIGHT)};background:rgba(9, 7, 17, 0.7);outline:1px solid var(--hud-tinta);`,
    '.hud-barra-cheia': `${fill}width:0;`,
    '.hud-barra-carga': 'background:var(--hud-ciano);box-shadow:var(--hud-brilho) var(--hud-ciano);',
    '.hud-acerto': `${abs}left:50%;top:50%;transform:translate(-50%, -52%) scale(var(--hud-e));font-family:var(--hud-fonte-numero);line-height:1;text-shadow:0 0 0 #000, 2px 2px 0 var(--hud-tinta), -2px -2px 0 var(--hud-tinta), 2px -2px 0 var(--hud-tinta), -2px 2px 0 var(--hud-tinta);display:none;`,
    '.hud-acerto-adesivo': `${abs}left:calc(50% + ${ep(hitX)});top:calc(50% + ${ep(hitY)});transform-origin:0 50%;transform:translateY(-50%) scale(var(--hud-e)) rotate(${t.HIT_STICKER}deg);padding:2px 7px 1px;background:var(--hud-magenta);color:var(--hud-branco);border:2px solid var(--hud-tinta);box-shadow:var(--hud-sombra-p);font:400 ${px(s.HIT_STICKER_FONT)}/1.15 var(--hud-fonte-numero);white-space:nowrap;display:none;`,
    '.hud-acerto-pop-a': 'animation:hud-pop-a 0.14s ease-out;',
    '.hud-acerto-pop-b': 'animation:hud-pop-b 0.14s ease-out;',
    '.hud-acerto-tag': `${tag('var(--hud-limao)', 'var(--hud-tinta)', 'var(--hud-fonte-marcador)', 12)}margin-left:6px;vertical-align:1px;`,
    '.hud-acerto-abate': 'background:var(--hud-perigo);color:var(--hud-branco);',
    // Doca de baixo à esquerda: respingo, pingos, cartão de vida, cartão de arma e Carga.
    '.hud-enfeite': 'opacity:var(--hud-enfeite);line-height:0;',
    '.hud-spray': `${dock(l.SPRAY, t.SPRAY, l.SPRAY.w, l.SPRAY.h)}opacity:calc(0.44 * var(--hud-enfeite));`,
    '.hud-pingos': `${dock(l.DRIPS, 0, l.DRIPS.w, l.DRIPS.h)}`,
    '.hud-fita': `${abs}height:10px;box-shadow:1px 1px 0 rgba(9, 7, 17, 0.6);opacity:0.92;`,
    '.hud-fita-laranja': 'background:var(--hud-laranja);',
    '.hud-fita-magenta': 'background:var(--hud-magenta);',
    '.hud-fita-ciano': 'background:var(--hud-ciano);',
    '.hud-fita-limao': 'background:var(--hud-limao);',
    '.hud-vida': `${dock(l.HEALTH, t.HEALTH, s.HEALTH_CARD_W, s.HEALTH_CARD_H)}${sticker('var(--hud-branco)')}`,
    '.hud-vida-rotulo': `${abs}left:9px;top:17px;${tag('var(--hud-branco)', 'var(--hud-tinta)', 'var(--hud-fonte-marcador)', 13)}transform:rotate(-3deg);`,
    '.hud-vida-numero': `${abs}right:9px;top:7px;font:400 ${px(s.HEALTH_FONT)}/1 var(--hud-fonte-numero);color:var(--hud-branco);`,
    '.hud-trilho': 'position:relative;background:var(--hud-apagado-escuro);border:1.5px solid var(--hud-tinta);',
    '.hud-vida-trilho': `${abs}left:9px;right:9px;bottom:8px;height:${px(s.HEALTH_BAR_H)};`,
    '.hud-barra-vida': 'width:100%;background:var(--hud-branco);',
    '.hud-vida-selo': `${abs}right:-16px;top:-15px;${tag('var(--hud-laranja)', 'var(--hud-tinta)', 'var(--hud-fonte-marcador)', 12)}border:2px solid var(--hud-tinta);transform:rotate(7deg);display:none;`,
    '.hud-vida.hud-vida-baixa': `background:var(--hud-adesivo-alerta);border-color:var(--hud-perigo);transform:scale(var(--hud-e)) rotate(${t.HEALTH_LOW}deg);box-shadow:var(--hud-sombra), var(--hud-brilho) var(--hud-perigo);`,
    '.hud-vida-baixa .hud-vida-numero': 'color:var(--hud-perigo);',
    '.hud-vida-baixa .hud-vida-rotulo': 'background:var(--hud-perigo);color:var(--hud-branco);',
    '.hud-vida-baixa .hud-barra-vida': 'background:var(--hud-perigo);',
    '.hud-vida-baixa .hud-vida-selo': 'display:inline-block;',
    '.hud-carga': `${dock(l.WEAPON, t.WEAPON, s.WEAPON_CARD_W, s.WEAPON_CARD_H)}${sticker('var(--hud-ciano)')}`,
    '.hud-arma': `${abs}left:11px;top:6px;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:400 ${px(s.WEAPON_FONT)}/1.25 var(--hud-fonte-marcador);text-transform:uppercase;color:var(--hud-branco);`,
    '.hud-slots': `${abs}right:11px;top:8px;display:flex;gap:2px;`,
    '.hud-slot': `width:${px(s.SLOT)};height:${px(s.SLOT)};box-sizing:border-box;border:1.5px solid var(--hud-apagado);color:var(--hud-apagado);font:700 9px/12px var(--hud-fonte-mono);text-align:center;`,
    '.hud-slot-ativa': 'border-color:var(--hud-ciano);background:var(--hud-ciano);color:var(--hud-tinta);',
    '.hud-carga-rotulo': `${abs}left:11px;top:31px;font:700 11px/1 var(--hud-fonte-mono);text-transform:uppercase;letter-spacing:0.03em;white-space:nowrap;`,
    '.hud-descarga-selo': `${abs}right:11px;top:28px;${tag('var(--hud-magenta)', 'var(--hud-branco)', 'var(--hud-fonte-marcador)', 11)}transform:rotate(-3deg);box-shadow:var(--hud-brilho) var(--hud-magenta);display:none;`,
    '.hud-carga-vazia-tag': `${abs}right:11px;top:28px;${tag('var(--hud-laranja)', 'var(--hud-tinta)', 'var(--hud-fonte-mono)', 10)}font-weight:700;transform:rotate(-2deg);display:none;`,
    '.hud-carga-trilho': `${abs}left:13px;right:13px;bottom:10px;height:${px(s.CHARGE_BAR_H)};transform:skewX(-14deg);`,
    '.hud-divisoes': `${abs}inset:0;`,
    '.hud-divisao': `${abs}top:-1px;bottom:-1px;width:3px;margin-left:-1.5px;background:var(--hud-adesivo);`,
    '.hud-descarga': `${abs}top:-4px;bottom:-4px;width:3px;margin-left:-1.5px;background:var(--hud-magenta);box-shadow:var(--hud-brilho) var(--hud-magenta);`,
    '.hud-carga.hud-carga-sem': 'border-color:var(--hud-apagado);',
    '.hud-carga-sem .hud-carga-trilho': 'background:repeating-linear-gradient(45deg, var(--hud-apagado-escuro) 0 4px, #15111f 4px 8px);',
    '.hud-carga-sem .hud-carga-vazia-tag': 'display:inline-block;',
    '.hud-carga.hud-descarga-pronta .hud-descarga-selo': 'display:inline-block;',
    '.hud-aviso-carga': `${dock(l.NOTE, -4)}padding:2px 6px 1px;background:var(--hud-limao);color:var(--hud-tinta);border:2px solid var(--hud-tinta);box-shadow:var(--hud-sombra-p);font:400 ${px(s.NOTE_FONT)}/1.1 var(--hud-fonte-numero);white-space:nowrap;display:none;`,
    // Tela "Você caiu"
    '.hud-morte': `${abs}inset:0;display:none;align-items:center;justify-content:center;background:var(--hud-veu-morte);`,
    '.hud-morte-faixa': `position:relative;box-sizing:border-box;width:${px(s.DEATH_W)};min-height:${px(s.DEATH_H)};padding:16px 22px 22px;display:flex;flex-direction:column;align-items:center;gap:7px;transform:scale(var(--hud-e)) rotate(${t.DEATH}deg);background:var(--hud-adesivo);border:3px solid var(--hud-perigo);box-shadow:6px 6px 0 var(--hud-tinta), var(--hud-brilho) var(--hud-perigo);border-radius:4px 12px 5px 14px;`,
    '.hud-morte-titulo': `font:400 ${px(s.DEATH_TITLE_FONT)}/1 var(--hud-fonte-marcador);text-transform:uppercase;color:var(--hud-branco);text-shadow:3px 3px 0 var(--hud-perigo);`,
    '.hud-morte-causa': 'font:700 12px/1.2 var(--hud-fonte-texto);text-transform:uppercase;letter-spacing:0.03em;color:var(--hud-texto-suave);display:none;',
    '.hud-morte-texto': `padding:4px 12px;border:2px solid var(--hud-ciano);font:700 ${px(s.DEATH_TEXT_FONT)}/1.2 var(--hud-fonte-mono);text-transform:uppercase;color:var(--hud-branco);`,
    '.hud-morte-trilho': `${abs}left:20px;right:20px;bottom:9px;height:5px;background:var(--hud-apagado-escuro);`,
    '.hud-morte-cheia': `${fill}width:100%;background:linear-gradient(90deg, var(--hud-limao), var(--hud-ciano));`,
    // Números de dano flutuantes (src/ui/damageNumbers.js)
    '.hud-numeros': `position:fixed;inset:0;pointer-events:none;z-index:${z.HUD};overflow:hidden;`,
    '.hud-numero': `${abs}left:0;top:0;display:none;font:400 ${px(s.DAMAGE_NUMBER_FONT)}/1 var(--hud-fonte-numero);text-shadow:${sh.DAMAGE_NUMBER};white-space:nowrap;will-change:transform, opacity;`,
    // Feed de abates (src/ui/killFeed.js)
    '.hud-feed': `position:fixed;top:${ep(l.FEED.top)};right:${ep(l.FEED.right)};transform-origin:100% 0;transform:scale(var(--hud-e));display:flex;flex-direction:column;align-items:flex-end;gap:6px;font:700 ${px(s.FEED_FONT)}/1.3 var(--hud-fonte-texto);color:var(--hud-texto-suave);pointer-events:none;z-index:${z.HUD};`,
    '.hud-feed-linha': 'display:none;padding:2px 9px;background:var(--hud-adesivo);border:2px solid rgba(255, 255, 255, 0.85);box-shadow:var(--hud-sombra-p);border-radius:2px 6px 3px 7px;white-space:nowrap;transform:rotate(-1.2deg);',
    '.hud-feed-linha:nth-child(even)': 'transform:rotate(1deg);',
    '.hud-feed-meio': 'font:700 11px/1 var(--hud-fonte-mono);opacity:0.9;',
    // Placar curto no topo (src/ui/scoreboard.js)
    '.hud-placar-curto': `position:fixed;left:${ep(l.STRIP.left)};top:${ep(l.STRIP.top)};transform-origin:0 0;transform:scale(var(--hud-e)) rotate(${t.STRIP}deg);height:${px(s.STRIP_H)};box-sizing:border-box;display:flex;align-items:center;gap:8px;padding:0 9px 0 7px;${sticker('var(--hud-ciano)')}color:var(--hud-texto);pointer-events:none;z-index:${z.HUD};white-space:nowrap;`,
    '.hud-curto-pos': `${tag('var(--hud-limao)', 'var(--hud-tinta)', 'var(--hud-fonte-numero)', 13)}padding:1px 5px;`,
    '.hud-curto-abates': 'font:400 16px/1 var(--hud-fonte-numero);color:var(--hud-ciano);',
    '.hud-curto-rotulo': 'font:700 10px/1 var(--hud-fonte-mono);text-transform:uppercase;opacity:0.85;',
    '.hud-curto-tab': `${tag('var(--hud-branco)', 'var(--hud-tinta)', 'var(--hud-fonte-mono)', 10)}font-weight:700;`,
    // Placar do Tab (src/ui/scoreboard.js)
    '.hud-placar': `position:fixed;left:50%;top:${px(l.SCOREBOARD_TOP)};transform-origin:50% 0;transform:translateX(-50%) scale(var(--hud-e)) rotate(-1deg);min-width:${px(s.SCOREBOARD_MIN_WIDTH)};padding:14px 20px 12px;background:var(--hud-adesivo);border:3px solid var(--hud-branco);box-shadow:6px 6px 0 var(--hud-tinta);border-radius:4px 12px 5px 14px;font:700 ${px(s.SCOREBOARD_FONT)}/1.6 var(--hud-fonte-mono);color:var(--hud-texto-suave);pointer-events:none;z-index:${z.SCOREBOARD};display:none;`,
    '.hud-placar-titulo': `font:400 ${px(s.SCOREBOARD_TITLE_FONT)}/1.2 var(--hud-fonte-marcador);text-transform:uppercase;color:var(--hud-branco);text-shadow:2px 2px 0 var(--hud-magenta);margin-bottom:8px;`,
    '.hud-placar-tabela': 'width:100%;border-collapse:collapse;',
    '.hud-placar-celula': 'padding:2px 8px;font-weight:700;',
    '.hud-placar-cabeca': 'padding:2px 8px;font:700 11px/1.6 var(--hud-fonte-texto);text-transform:uppercase;letter-spacing:0.05em;opacity:0.6;',
    '.hud-placar-cor': 'display:inline-block;width:10px;height:10px;border:1.5px solid var(--hud-tinta);margin-right:8px;transform:rotate(45deg);',
    '.hud-placar-nota': 'margin-top:6px;font:500 12px/1.3 var(--hud-fonte-texto);opacity:0.75;',
    // Cronômetro do circuito (src/ui/timer.js)
    '.hud-cronometro': `position:fixed;top:${ep(l.TIMER_TOP)};left:50%;transform-origin:50% 0;transform:translateX(-50%) scale(var(--hud-e)) rotate(-1.5deg);padding:4px 12px;background:var(--hud-adesivo);border:2px solid var(--hud-ciano);box-shadow:var(--hud-sombra-p);font:700 ${px(s.TIMER_FONT)}/1.3 var(--hud-fonte-mono);color:var(--hud-texto);text-align:center;white-space:pre;pointer-events:none;z-index:${z.HUD};`,
    '.hud-cronometro:empty': 'display:none;',
    // Tela inicial e sala (src/ui/startScreen.js)
    '.hud-inicio': `position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:var(--hud-veu-inicio);cursor:pointer;z-index:${z.START};font:500 15px/1.5 var(--hud-fonte-texto);color:var(--hud-texto);`,
    '.hud-inicio-caixa': 'position:relative;padding:24px 34px 26px;background:var(--hud-adesivo);border:3px solid var(--hud-branco);box-shadow:8px 8px 0 var(--hud-tinta);border-radius:4px 14px 6px 16px;text-align:center;transform:rotate(-1deg);',
    '.hud-inicio-titulo': 'font:400 44px/1.05 var(--hud-fonte-marcador);color:var(--hud-branco);text-shadow:3px 3px 0 var(--hud-magenta);',
    '.hud-inicio-chamada': 'display:inline-block;margin:12px 0 18px;padding:5px 14px 3px;background:var(--hud-limao);color:var(--hud-tinta);border:2px solid var(--hud-tinta);box-shadow:var(--hud-sombra-p);font:400 18px/1.2 var(--hud-fonte-numero);transform:rotate(-2deg);',
    '.hud-inicio-teclas': 'display:grid;grid-template-columns:repeat(2, auto);gap:3px 26px;font:500 12px/1.45 var(--hud-fonte-texto);text-align:left;opacity:0.92;',
    '.hud-inicio-tecla': 'font-family:var(--hud-fonte-mono);color:var(--hud-ciano);',
    '.hud-botao': 'padding:6px 14px 5px;font:700 12px/1.2 var(--hud-fonte-texto);text-transform:uppercase;letter-spacing:0.04em;color:var(--hud-texto);background:var(--hud-adesivo);border:2px solid var(--hud-ciano);border-radius:2px 6px 3px 7px;box-shadow:var(--hud-sombra-p);cursor:pointer;',
    '.hud-botao:hover': 'background:var(--hud-ciano);color:var(--hud-tinta);',
    '.hud-botao-som': 'margin-top:16px;',
    '.hud-botao-sala': 'margin:0 6px;',
    '.hud-sala': 'margin-top:16px;font-size:14px;',
    '.hud-sala-situacao': 'margin-top:8px;font:700 12px/1.4 var(--hud-fonte-mono);color:var(--hud-ciano);display:none;',
    '.hud-sala-link': 'display:none;width:100%;box-sizing:border-box;margin-top:6px;padding:4px;font:12px var(--hud-fonte-mono);color:var(--hud-texto);background:var(--hud-tinta);border:2px solid var(--hud-ciano);',
    // Números sem "tremer" (algarismos de largura fixa).
    '.hud-velocidade, .hud-vida-numero, .hud-dano, .hud-placar-tabela, .hud-cronometro, .hud-curto-abates': 'font-variant-numeric:tabular-nums;',
  };
  const out = Object.entries(rules).filter(([, body]) => body).map(([sel, body]) => `${sel}{${body}}`);
  out.push('@keyframes hud-pulsa{from{opacity:0.55}to{opacity:1}}');
  // O "pop" do adesivo de acerto: dois nomes iguais para recomeçar a cada acerto sem medir a página.
  const pop = (k) => `translateY(-50%) scale(calc(var(--hud-e) * ${k})) rotate(${t.HIT_STICKER}deg)`;
  out.push(`@keyframes hud-pop-a{from{transform:${pop(1.15)}}to{transform:${pop(1)}}}`);
  out.push(`@keyframes hud-pop-b{from{transform:${pop(1.15)}}to{transform:${pop(1)}}}`);
  // ?reduzir=1: nada pisca, pula nem desliza no HUD.
  out.push(`:root.${HUD_REDUCE_CLASS} [class^="hud-"], :root.${HUD_REDUCE_CLASS} [class*=" hud-"]{animation:none !important;transition:none !important;}`);
  // Qualidade baixa: sem respingo nem pingos, e a vinheta da vida baixa fica parada.
  out.push(`:root.${HUD_LOW_CLASS} .hud-enfeite{display:none;}`);
  out.push(`:root.${HUD_LOW_CLASS} .hud-vinheta{animation:none;}`);
  return out.join('\n');
}

/** CSS inteiro do HUD (fontes, variáveis e classes). */
export function hudCss(theme = HUD_THEME) {
  return [hudFontFaceCss(), hudVariablesCss(theme), hudClassesCss(theme)].join('\n');
}

/**
 * Põe o estilo do HUD na página (uma vez), as classes de modo no <html> e o tamanho pela janela.
 * @param {{ doc?: Document, win?: Window|null, reduce?: boolean, quality?: string, theme?: object }} [opts]
 * @returns {{ setMode(m: { reduce?: boolean, quality?: string }): void, readonly mode: { reduce: boolean, quality: string }, readonly motion: { damageRiseScale: number, damageJitter: boolean }, readonly scale: number }}
 */
export function installHudStyle({ doc = document, win = typeof window !== 'undefined' ? window : null, reduce = false, quality = 'media', theme = HUD_THEME } = {}) {
  if (!doc.getElementById(HUD_STYLE_ID)) {
    const style = doc.createElement('style');
    style.id = HUD_STYLE_ID;
    style.textContent = hudCss(theme);
    (doc.head ?? doc.body).appendChild(style);
    // Já pede as fontes (a tela inicial e o HUD aparecem com elas, sem trocar de letra depois).
    try {
      for (const f of new Set(HUD_FONT_FACES.map((x) => `400 16px '${x.family}'`))) doc.fonts?.load?.(f)?.catch?.(() => {});
    } catch {
      // navegador sem document.fonts: as fontes carregam quando forem usadas
    }
  }
  const root = doc.documentElement;
  const mode = { reduce: !!reduce, quality };
  let scale = 1;
  const apply = () => {
    root.classList.remove(HUD_REDUCE_CLASS, HUD_LOW_CLASS, 'hud-q-alta');
    root.classList.add(...hudModeClasses(mode));
    if (mode.quality === 'alta') root.classList.add('hud-q-alta');
  };
  const resize = () => {
    const next = hudScale(win?.innerHeight, theme);
    if (next === scale && root.style?.getPropertyValue?.('--hud-e')) return;
    scale = next;
    root.style?.setProperty?.('--hud-e', String(scale));
  };
  apply();
  resize();
  win?.addEventListener?.('resize', resize);
  return {
    setMode(m = {}) {
      if (m.reduce !== undefined) mode.reduce = !!m.reduce;
      if (m.quality !== undefined) mode.quality = m.quality;
      apply();
    },
    get mode() {
      return { ...mode };
    },
    get motion() {
      return hudMotion(mode, theme);
    },
    get scale() {
      return scale;
    },
  };
}
