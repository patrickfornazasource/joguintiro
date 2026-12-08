// HUD de combate (F2-04): barra de Carga dividida em tiros, vida, "dano do próximo tiro" ao
// lado da mira e marcador de acerto.
// A lógica (funções puras e o marcador) não usa DOM e é testada no Node; o desenho fica em
// createCombatHud. Os números de jogo vêm de shared/constants.js; os visuais, de src/config/camera.js.
import { CHARGE, WEAPONS, MOVE, PLAYER, HEALTH } from '../../shared/constants.js';
import { rifleDamage, sprayCloseDamage, sniperDamage, speedDamageMultiplier, weaponSpeedMultMax, weaponCost as sharedWeaponCost, WEAPON_NAMES, WEAPON_SLOTS } from '../../shared/combat/weapons.js';
import { HUD } from '../config/camera.js';
import { HUD_THEME } from '../config/hudTheme.js';
import { crosshairSvg, spraySvg, dripsSvg } from './hudDecor.js';
import { speedTier } from '../player/localPlayer.js';

/** Custo de um disparo da arma atual (pontos de Carga): Rifle = uma rajada, Spray = um disparo, Lata = uma lata (regra em shared/). */
export function weaponCost(weaponId = 'rifle', cfg = WEAPONS) {
  return sharedWeaponCost(weaponId, cfg);
}

/** Nome da arma equipada para o HUD (F2-08); "(trocando)" durante a troca. */
export function weaponLabel(weaponId = 'rifle', isSwitching = false) {
  const name = WEAPON_NAMES[weaponId] ?? weaponId;
  return isSwitching ? `${name} (trocando)` : name;
}

/** Quantos disparos a Carga paga agora (mesma folga de spendCharge). */
export function shotsAvailable(charge, cost) {
  if (!(cost > 0)) return 0;
  return Math.max(0, Math.floor((charge + 1e-9) / cost));
}

/** Texto da barra: o Rifle conta rajadas ("1 rajada", "N rajadas", F2-02b); as outras, tiros. */
export function shotsText(n, weaponId = 'rifle') {
  if (weaponId === 'rifle') return n === 1 ? '1 rajada' : `${n} rajadas`;
  if (weaponId === 'can') return n === 1 ? '1 lata' : `${n} latas`;
  return n === 1 ? '1 tiro' : `${n} tiros`;
}

/**
 * Carga como o HUD mostra (canto e perto da mira usam o mesmo): texto "N rajadas/tiros" da
 * arma equipada, fração cheia da barra (0 a 1) e se está sem Carga para um disparo.
 */
export function chargeReadout(charge, weaponId = 'rifle', cfg = WEAPONS, max = CHARGE.CHARGE_MAX) {
  const shots = shotsAvailable(charge, weaponCost(weaponId, cfg));
  const fraction = max > 0 ? Math.max(0, Math.min(1, charge / max)) : 0;
  return { shots, text: shotsText(shots, weaponId), fraction, empty: shots === 0 };
}

/** Posições das divisões da barra (fração 0 a 1), uma a cada `cost`, sem as pontas. */
export function chargeDivisions(cost, max = CHARGE.CHARGE_MAX) {
  const out = [];
  if (!(cost > 0)) return out;
  for (let v = cost; v < max - 1e-9; v += cost) out.push(v / max);
  return out;
}

/** A marca da Descarga acende com Carga suficiente (GDD seção 3: mínimo 40). */
export function dischargeReady(charge, cfg = WEAPONS) {
  return charge + 1e-9 >= cfg.DISCHARGE_MIN_CHARGE;
}

/**
 * "Dano do próximo tiro" na velocidade horizontal atual: o mesmo cálculo do disparo
 * (rifleDamage, com speedDamageMultiplier), num tiro no corpo. Spray: todos os bagos de perto.
 */
export function nextShotDamage(speed, weaponId = 'rifle', cfg = WEAPONS, move = MOVE) {
  switch (weaponId) {
    case 'rifle':
      return rifleDamage(speed, cfg, move);
    case 'spray':
      return sprayCloseDamage(speed, cfg, move);
    case 'can':
      return cfg.CAN_DAMAGE; // Lata: dano no centro da explosão (não muda com a velocidade)
    case 'sniper':
      // Sniper (F2-13): na velocidade do hitkill mata um alvo de vida cheia; abaixo, o dano baixo no corpo.
      return sniperDamage(speed, 'body', PLAYER.MAX_HEALTH, cfg).damage;
    default:
      throw new Error(`Arma desconhecida: ${weaponId}`);
  }
}

/** Texto do dano (inteiro arredondado) e a faixa de cor (a mesma do velocímetro). Sniper na velocidade do hitkill: "MATA". */
export function damageReadout(speed, weaponId = 'rifle', cfg = WEAPONS, move = MOVE) {
  const damage = nextShotDamage(speed, weaponId, cfg, move);
  const hitkill = weaponId === 'sniper' && sniperDamage(speed, 'body', PLAYER.MAX_HEALTH, cfg).hitkill;
  return { damage, text: hitkill ? 'MATA' : String(Math.round(damage)), tier: speedTier(speed), hitkill };
}

/** Número com vírgula decimal e uma casa (ex.: 1,8). */
function decimal1(v) {
  return v.toFixed(1).replace('.', ',');
}

/**
 * Indicador "o dano sobe com a velocidade", ao lado do dano do próximo tiro. Usa a mesma regra do
 * disparo (speedDamageMultiplier com o máximo da arma, em shared/).
 * Rifle e Spray: texto "x1,8" e `level` (0 parado, 1 no máximo). Lata: dano fixo, sem
 * multiplicador (texto vazio). Sniper: sem multiplicador; abaixo da velocidade do hitkill mostra a
 * velocidade que falta atingir ("mata a 21 m/s") e `level` sobe até ela; na velocidade, texto vazio
 * (o dano já mostra "MATA").
 * @returns {{ scales: boolean, mult: number, text: string, level: number }}
 */
export function speedMultReadout(speed, weaponId = 'rifle', cfg = WEAPONS, move = MOVE) {
  const max = weaponSpeedMultMax(weaponId, cfg);
  if (max !== null) {
    const mult = speedDamageMultiplier(speed, max, cfg, move);
    const level = max > 1 ? Math.max(0, Math.min(1, (mult - 1) / (max - 1))) : 0;
    return { scales: true, mult, text: `x${decimal1(mult)}`, level };
  }
  if (weaponId === 'sniper') {
    const hitkill = sniperDamage(speed, 'body', PLAYER.MAX_HEALTH, cfg).hitkill;
    const need = cfg.SNIPER_HITKILL_SPEED;
    const level = hitkill ? 1 : need > 0 ? Math.max(0, Math.min(1, speed / need)) : 1;
    return { scales: false, mult: 1, text: hitkill ? '' : `mata a ${Math.round(need)} m/s`, level };
  }
  return { scales: false, mult: 1, text: '', level: 0 };
}

/** Vida para mostrar (0 ao máximo). Sem vida (undefined), mostra cheia. */
export function healthReadout(health, max = PLAYER.MAX_HEALTH) {
  const h = Math.max(0, Math.min(max, Number.isFinite(health) ? health : max));
  return { value: h, text: String(Math.ceil(h)), fraction: max > 0 ? h / max : 0 };
}

/**
 * Tela "você caiu" (F2-09): só morto. Mostra quanto falta para renascer, em décimos de segundo
 * (vírgula decimal), sem passar de 0.
 */
export function deathScreen(dead, respawnIn) {
  if (!dead) return { show: false, text: '' };
  const left = Math.max(0, Number.isFinite(respawnIn) ? respawnIn : 0);
  return { show: true, text: `Renasce em ${left.toFixed(1).replace('.', ',')} s` };
}

/**
 * Marcador de acerto: some depois de `time` segundos. Tipos: 'body', 'head', 'kill'
 * (o acerto que mata ganha do acerto na cabeça).
 */
export function createHitMarker(time = HUD.HIT_MARKER_TIME) {
  let kind = null;
  let left = 0;
  return {
    /** Vê um evento do jogador; só o 'shot' que acertou um alvo acende o marcador. */
    onEvent(e) {
      if (!e || e.type !== 'shot' || e.hit !== 'target') return;
      kind = e.killed ? 'kill' : e.part === 'head' ? 'head' : 'body';
      left = time;
    },
    /** Avança o relógio (s). */
    step(dt) {
      if (left <= 0) return;
      left = Math.max(0, left - dt);
      if (left <= 0) kind = null;
    },
    get visible() {
      return left > 0;
    },
    get kind() {
      return left > 0 ? kind : null;
    },
    get timeLeft() {
      return left;
    },
  };
}

/**
 * Aviso curto "+N Carga" (F4-06, bônus de Tinta UV): aparece ao receber um bônus e some depois de
 * `time` segundos. Bônus seguidos com o aviso ainda na tela somam no mesmo aviso. Sem DOM.
 */
export function createChargeNote(time = HUD.CHARGE_NOTE_TIME) {
  let amount = 0;
  let left = 0;
  return {
    /** Bônus que entrou (pontos). 0 ou menos não mostra nada (Carga já estava cheia). */
    add(n) {
      if (!(n > 0)) return;
      amount = left > 0 ? amount + n : n;
      left = time;
    },
    /** Avança o relógio (s). */
    step(dt) {
      if (left <= 0) return;
      left = Math.max(0, left - dt);
      if (left <= 0) amount = 0;
    },
    /** Texto do aviso ('' quando não aparece). */
    get text() {
      return left > 0 ? `+${Math.max(1, Math.round(amount))} Carga` : '';
    },
    /** Transparência: inteiro na primeira metade do tempo, some em linha reta na segunda. */
    get opacity() {
      return left > 0 && time > 0 ? Math.min(1, (2 * left) / time) : 0;
    },
  };
}

/** Cartão de vida em alerta (só imagem): vivo e com a vida igual ou abaixo de HUD_THEME.HEALTH_LOW. */
export function healthLow(health, dead = false, limit = HUD_THEME.HEALTH_LOW) {
  return !dead && Number.isFinite(health) && health <= limit;
}

/** Quanto falta para renascer (1 logo ao cair, 0 ao renascer), para a barrinha da tela "Você caiu". */
export function respawnFraction(respawnIn, delay = HEALTH.RESPAWN_DELAY) {
  if (!(delay > 0) || !Number.isFinite(respawnIn)) return 0;
  return Math.max(0, Math.min(1, respawnIn / delay));
}

/**
 * Linha "eliminado por" da tela "Você caiu", a partir da linha do feed da sua morte (killFeedLine).
 * Sem quem matou (queda, a própria Lata) ou fora da sala: vazio (não mostra).
 */
export function deathCauseText(line) {
  if (!line?.killer) return '';
  return `eliminado por ${line.killer.name} · ${line.weapon}`;
}

/**
 * Adesivo "+N CABEÇA!" perto da mira: soma o dano dos acertos seguidos enquanto ele está na tela e
 * diz o tipo do último (corpo, cabeça ou abate). Sem DOM.
 */
export function createHitSticker(time = HUD_THEME.HIT_STICKER_TIME) {
  let left = 0;
  let damage = 0;
  let kind = null;
  let count = 0;
  return {
    /** Vê um evento do jogador; só o 'shot' que acertou um alvo conta. */
    onEvent(e) {
      if (!e || e.type !== 'shot' || e.hit !== 'target') return;
      const d = Number.isFinite(e.damage) && e.damage > 0 ? e.damage : 0;
      damage = left > 0 ? damage + d : d;
      const k = e.killed ? 'kill' : e.part === 'head' ? 'head' : 'body';
      kind = kind === 'kill' && left > 0 ? 'kill' : k;
      left = time;
      count++;
    },
    step(dt) {
      if (left <= 0) return;
      left = Math.max(0, left - dt);
      if (left <= 0) {
        damage = 0;
        kind = null;
      }
    },
    get visible() {
      return left > 0 && damage > 0;
    },
    /** Número do adesivo ("+46"). */
    get text() {
      return left > 0 && damage > 0 ? `+${Math.max(1, Math.round(damage))}` : '';
    },
    /** Selo ao lado: "CABEÇA!" ou "ABATE!" ('' no acerto no corpo). */
    get tag() {
      if (!(left > 0)) return '';
      return kind === 'kill' ? 'ABATE!' : kind === 'head' ? 'CABEÇA!' : '';
    },
    get kind() {
      return left > 0 ? kind : null;
    },
    /** Quantos acertos já entraram (o desenho recomeça o "pop" a cada um). */
    get count() {
      return count;
    },
  };
}

// ---------- Desenho (DOM) ----------
// Visual B2 (adesivo e pichação). Cores, fontes, tamanhos e posições: classes hud-* de
// src/ui/hudStyle.js (tema em src/config/hudTheme.js). No estilo do próprio elemento só fica o que muda
// durante o jogo (larguras, cores por estado, mostrar/esconder).

/**
 * Cria o HUD de combate na página.
 * @param {{ doc?: Document, chargeMax?: number, healthMax?: number, respawnDelay?: number }} [opts]
 */
export function createCombatHud({ doc = document, chargeMax = CHARGE.CHARGE_MAX, healthMax = PLAYER.MAX_HEALTH, respawnDelay = HEALTH.RESPAWN_DELAY } = {}) {
  const make = (tag, className, parent) => {
    const el = doc.createElement(tag);
    el.className = className;
    if (parent) parent.appendChild(el);
    return el;
  };
  const tape = (parent, color, x, y, w, rot, side = 'left') => {
    const el = make('div', `hud-fita hud-fita-${color}`, parent);
    Object.assign(el.style, { [side]: `${x}px`, top: `${y}px`, width: `${w}px`, transform: `rotate(${rot}deg)` });
    return el;
  };
  const root = make('div', 'hud-combate');
  root.id = 'hud-combat';

  // Vinheta da vida baixa (atrás de tudo).
  const vignette = make('div', 'hud-vinheta', root);

  // Enfeites da doca (atrás dos cartões): respingo de spray e pingos/rabiscos. Desenhados uma vez.
  make('div', 'hud-enfeite hud-spray', root).innerHTML = spraySvg();
  make('div', 'hud-enfeite hud-pingos', root).innerHTML = dripsSvg();

  // Mira stencil: 4 cantos e o ponto do meio. Dano do próximo tiro na pílula logo abaixo.
  make('div', 'hud-mira', root).innerHTML = crosshairSvg();
  const damageEl = make('div', 'hud-dano', root);
  damageEl.id = 'hud-damage';
  const damageValueEl = make('span', 'hud-dano-valor', damageEl);
  // Multiplicador pela velocidade ("x1,8"), logo depois do número do dano: acende ao correr.
  const multEl = make('span', 'hud-dano-mult', damageEl);
  multEl.id = 'hud-damage-mult';

  // Carga perto da mira: "N rajadas/tiros" e uma barrinha, abaixo do dano. Discreto.
  const nearBox = make('div', 'hud-carga-mira', root);
  nearBox.id = 'hud-charge-crosshair';
  const nearText = make('div', 'hud-carga-mira-texto', nearBox);
  const nearTrack = make('div', 'hud-carga-mira-trilho', nearBox);
  const nearFill = make('div', 'hud-barra-cheia hud-barra-carga', nearTrack);

  // Marcador de acerto: "x" no centro. Adesivo "+N CABEÇA!" ao lado.
  const markerEl = make('div', 'hud-acerto', root);
  markerEl.id = 'hud-hitmarker';
  markerEl.textContent = '×';
  const stickerEl = make('div', 'hud-acerto-adesivo', root);
  stickerEl.id = 'hud-hit-sticker';
  const stickerNum = make('span', 'hud-acerto-numero', stickerEl);
  const stickerTag = make('span', 'hud-acerto-tag', stickerEl);

  // Vida: cartão embaixo à esquerda ("VIDA", número, barra e o selo "CRÍTICO!" da vida baixa).
  const healthBox = make('div', 'hud-vida', root);
  healthBox.id = 'hud-health';
  const healthText = make('div', 'hud-vida-numero', healthBox);
  const healthTrack = make('div', 'hud-trilho hud-vida-trilho', healthBox);
  const healthFill = make('div', 'hud-barra-cheia hud-barra-vida', healthTrack);
  make('div', 'hud-vida-rotulo', healthBox).textContent = 'Vida';
  make('div', 'hud-vida-selo', healthBox).textContent = 'CRÍTICO!';
  tape(healthBox, 'laranja', -13, -7, 38, -28);

  // Arma e Carga: cartão ao lado da vida. Os dois primeiros filhos ficam sendo o texto e a barra.
  const chargeBox = make('div', 'hud-carga', root);
  chargeBox.id = 'hud-charge';
  const chargeLabel = make('div', 'hud-carga-rotulo', chargeBox);
  const chargeTrack = make('div', 'hud-trilho hud-carga-trilho', chargeBox);
  const chargeFill = make('div', 'hud-barra-cheia hud-barra-carga', chargeTrack);
  const divisionsBox = make('div', 'hud-divisoes', chargeTrack);
  const dischargeMark = make('div', 'hud-descarga', chargeTrack);
  // Arma equipada (F2-08) e as 4 armas (teclas 1 a 4), a equipada acesa.
  const weaponEl = make('div', 'hud-arma', chargeBox);
  weaponEl.id = 'hud-weapon';
  const slotsEl = make('div', 'hud-slots', chargeBox);
  const slots = WEAPON_SLOTS.map((id, i) => {
    const el = make('div', 'hud-slot', slotsEl);
    el.textContent = String(i + 1);
    return { id, el };
  });
  make('div', 'hud-descarga-selo', chargeBox).textContent = 'DESCARGA!';
  make('div', 'hud-carga-vazia-tag', chargeBox).textContent = 'SEM CARGA · CORRE!';
  tape(chargeBox, 'magenta', -10, -7, 44, 19, 'right');

  // Aviso "+N Carga" ao acender Tinta UV (F4-06): adesivo verde-limão acima do cartão da arma.
  const noteEl = make('div', 'hud-aviso-carga', root);
  noteEl.id = 'hud-charge-note';

  // Tela "você caiu" (F2-09): véu escuro e a faixa no meio, com a contagem real e a barrinha.
  const deathEl = make('div', 'hud-morte', root);
  deathEl.id = 'hud-death';
  const deathBanner = make('div', 'hud-morte-faixa', deathEl);
  make('div', 'hud-morte-titulo', deathBanner).textContent = 'Você caiu';
  const deathCause = make('div', 'hud-morte-causa', deathBanner);
  const deathText = make('div', 'hud-morte-texto', deathBanner);
  const deathTrack = make('div', 'hud-morte-trilho', deathBanner);
  const deathFill = make('div', 'hud-morte-cheia', deathTrack);
  tape(deathBanner, 'magenta', -14, -9, 52, -12);
  tape(deathBanner, 'ciano', -12, 112, 46, 8, 'right');

  doc.body.appendChild(root);

  const marker = createHitMarker();
  const hitSticker = createHitSticker();
  const chargeNote = createChargeNote();
  let lastCost = null;
  let lastDischargeAt = null;
  let lastCount = 0;
  let cause = '';
  let wasDead = false;
  const view = { note: '', noteOpacity: null, weapon: null, slot: null, shots: null, chargeState: null, fill: null, damageText: null, multText: null, multOpacity: null, tier: null, health: null, low: null, markerKind: undefined, sticker: null, death: null, cause: null, deathFill: null };

  function drawDivisions(cost) {
    divisionsBox.textContent = '';
    for (const f of chargeDivisions(cost, chargeMax)) {
      make('div', 'hud-divisao', divisionsBox).style.left = `${f * 100}%`;
    }
  }

  return {
    el: root,
    marker,
    hitSticker,
    chargeNote,
    /** Bônus de Carga que entrou (F4-06): mostra "+N Carga". */
    chargeBonus(amount) {
      chargeNote.add(amount);
    },
    /** Quem te derrubou (texto de deathCauseText); vale até renascer. */
    setDeathCause(text) {
      cause = text || '';
    },
    /**
     * Atualiza a cada quadro.
     * @param {{ charge: number, speed: number, health?: number, weaponId?: string, switching?: boolean,
     *   events?: Array, dt: number, weaponsCfg?: object, move?: object,
     *   dead?: boolean, respawnIn?: number|null }} s
     *   dead/respawnIn: tela "você caiu" (F2-09).
     */
    update({ charge, speed, health, weaponId = 'rifle', switching = false, events = [], dt = 0, weaponsCfg = WEAPONS, move = MOVE, dead = false, respawnIn = null }) {
      if (wasDead && !dead) cause = '';
      wasDead = dead;
      const ds = deathScreen(dead, respawnIn);
      const dKey = ds.show ? ds.text : '';
      if (dKey !== view.death) {
        deathEl.style.display = ds.show ? 'flex' : 'none';
        deathText.textContent = ds.text;
        view.death = dKey;
      }
      const shownCause = ds.show ? cause : '';
      if (shownCause !== view.cause) {
        deathCause.textContent = shownCause;
        deathCause.style.display = shownCause ? 'block' : 'none';
        view.cause = shownCause;
      }
      if (ds.show) {
        const df = `${(respawnFraction(respawnIn, respawnDelay) * 100).toFixed(1)}%`;
        if (df !== view.deathFill) {
          deathFill.style.width = df;
          view.deathFill = df;
        }
      }
      const w = weaponLabel(weaponId, switching);
      if (w !== view.weapon) {
        weaponEl.textContent = w;
        weaponEl.style.opacity = switching ? String(HUD_THEME.OPACITY.WEAPON_SWITCHING) : '1';
        view.weapon = w;
      }
      if (weaponId !== view.slot) {
        for (const sl of slots) sl.el.className = sl.id === weaponId ? 'hud-slot hud-slot-ativa' : 'hud-slot';
        view.slot = weaponId;
      }
      const cost = weaponCost(weaponId, weaponsCfg);
      if (cost !== lastCost) {
        drawDivisions(cost);
        lastCost = cost;
      }
      if (weaponsCfg.DISCHARGE_MIN_CHARGE !== lastDischargeAt) {
        dischargeMark.style.left = `${(weaponsCfg.DISCHARGE_MIN_CHARGE / chargeMax) * 100}%`;
        lastDischargeAt = weaponsCfg.DISCHARGE_MIN_CHARGE;
      }
      const c = chargeReadout(charge, weaponId, weaponsCfg, chargeMax);
      const fillWidth = `${c.fraction * 100}%`;
      if (fillWidth !== view.fill) {
        chargeFill.style.width = fillWidth;
        nearFill.style.width = fillWidth;
        view.fill = fillWidth;
      }
      const ready = dischargeReady(charge, weaponsCfg);
      const chargeState = c.empty ? 'sem' : ready ? 'pronta' : '';
      if (chargeState !== view.chargeState) {
        chargeBox.className = `hud-carga${c.empty ? ' hud-carga-sem' : ''}${ready ? ' hud-descarga-pronta' : ''}`;
        dischargeMark.style.opacity = ready ? '1' : String(HUD_THEME.OPACITY.DISCHARGE_OFF);
        view.chargeState = chargeState;
      }
      if (c.text !== view.shots) {
        const color = c.empty ? HUD_THEME.COLORS.CHARGE_EMPTY : HUD_THEME.COLORS.TEXT;
        chargeLabel.textContent = `Carga: ${c.text}`;
        chargeLabel.style.color = color;
        nearText.textContent = c.text;
        nearText.style.color = color;
        view.shots = c.text;
      }

      const d = damageReadout(speed, weaponId, weaponsCfg, move);
      if (d.text !== view.damageText) {
        damageValueEl.textContent = d.text;
        view.damageText = d.text;
      }
      const m = speedMultReadout(speed, weaponId, weaponsCfg, move);
      if (m.text !== view.multText) {
        multEl.textContent = m.text;
        multEl.style.display = m.text ? 'inline' : 'none';
        view.multText = m.text;
      }
      const mo = (HUD.DAMAGE_MULT_OPACITY_MIN + (HUD.DAMAGE_MULT_OPACITY_MAX - HUD.DAMAGE_MULT_OPACITY_MIN) * m.level).toFixed(2);
      if (mo !== view.multOpacity) {
        multEl.style.opacity = mo;
        view.multOpacity = mo;
      }
      const tier = d.hitkill ? HUD.SPEED_COLORS.length - 1 : d.tier; // hitkill: a cor mais forte
      if (tier !== view.tier) {
        damageEl.style.color = HUD.SPEED_COLORS[tier];
        view.tier = tier;
      }

      const h = healthReadout(health, healthMax);
      if (h.text !== view.health) {
        healthText.textContent = h.text;
        healthFill.style.width = `${h.fraction * 100}%`;
        view.health = h.text;
      }
      const low = healthLow(h.value, dead);
      if (low !== view.low) {
        healthBox.className = low ? 'hud-vida hud-vida-baixa' : 'hud-vida';
        vignette.style.display = low ? 'block' : 'none';
        view.low = low;
      }

      const hudDt = Math.min(dt, 0.1);
      chargeNote.step(hudDt);
      const note = chargeNote.text;
      if (note !== view.note) {
        noteEl.textContent = note;
        noteEl.style.display = note ? 'block' : 'none';
        view.note = note;
      }
      const no = chargeNote.opacity.toFixed(2);
      if (no !== view.noteOpacity) {
        noteEl.style.opacity = no;
        view.noteOpacity = no;
      }

      marker.step(hudDt);
      hitSticker.step(hudDt);
      for (const e of events) {
        marker.onEvent(e);
        hitSticker.onEvent(e);
      }
      const kind = marker.kind;
      if (kind !== view.markerKind) {
        if (kind) {
          markerEl.style.display = 'block';
          markerEl.style.color = HUD.HIT_MARKER_COLORS[kind];
          markerEl.style.fontSize = `${kind === 'kill' ? HUD.HIT_MARKER_KILL_SIZE : HUD.HIT_MARKER_SIZE}px`;
        } else {
          markerEl.style.display = 'none';
        }
        view.markerKind = kind;
      }
      const sKey = hitSticker.visible ? `${hitSticker.text}|${hitSticker.tag}` : '';
      if (sKey !== view.sticker || (sKey && hitSticker.count !== lastCount)) {
        if (sKey) {
          stickerNum.textContent = hitSticker.text;
          stickerTag.textContent = hitSticker.tag;
          stickerTag.style.display = hitSticker.tag ? 'inline-block' : 'none';
          stickerTag.className = hitSticker.kind === 'kill' ? 'hud-acerto-tag hud-acerto-abate' : 'hud-acerto-tag';
          // "Pop" a cada acerto novo: troca entre duas animações iguais (recomeça sem medir a página).
          stickerEl.className = `hud-acerto-adesivo ${hitSticker.count % 2 ? 'hud-acerto-pop-a' : 'hud-acerto-pop-b'}`;
          stickerEl.style.display = 'block';
        } else {
          stickerEl.style.display = 'none';
        }
        view.sticker = sKey;
        lastCount = hitSticker.count;
      }
    },
  };
}
