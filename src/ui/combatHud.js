// HUD de combate (F2-04): barra de Carga dividida em tiros, vida, "dano do próximo tiro" ao
// lado da mira e marcador de acerto.
// A lógica (funções puras e o marcador) não usa DOM e é testada no Node; o desenho fica em
// createCombatHud. Os números de jogo vêm de shared/constants.js; os visuais, de src/config/camera.js.
import { CHARGE, WEAPONS, MOVE, PLAYER } from '../../shared/constants.js';
import { rifleDamage, sprayCloseDamage, sniperDamage, speedDamageMultiplier, weaponSpeedMultMax, weaponCost as sharedWeaponCost, WEAPON_NAMES } from '../../shared/combat/weapons.js';
import { HUD } from '../config/camera.js';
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

// ---------- Desenho (DOM) ----------

const BAR_WIDTH = 260; // px
const BAR_HEIGHT = 14; // px

/**
 * Cria o HUD de combate na página.
 * @param {{ doc?: Document, chargeMax?: number, healthMax?: number }} [opts]
 */
export function createCombatHud({ doc = document, chargeMax = CHARGE.CHARGE_MAX, healthMax = PLAYER.MAX_HEALTH } = {}) {
  const make = (tag, style, parent) => {
    const el = doc.createElement(tag);
    Object.assign(el.style, style);
    if (parent) parent.appendChild(el);
    return el;
  };
  const shadow = '0 0 6px rgba(0, 0, 0, 0.9)';
  const root = make('div', { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '4', font: '600 14px/1 ui-monospace, Consolas, monospace', color: '#f0f0f0', textShadow: shadow });
  root.id = 'hud-combat';

  // Mira: um ponto no centro. Dano do próximo tiro à direita dela.
  make('div', { position: 'absolute', left: '50%', top: '50%', width: '4px', height: '4px', margin: '-2px 0 0 -2px', borderRadius: '50%', background: '#ffffff', boxShadow: '0 0 3px #000' }, root);
  const damageEl = make('div', { position: 'absolute', left: 'calc(50% + 16px)', top: 'calc(50% + 10px)', fontSize: '16px', fontWeight: '700' }, root);
  damageEl.id = 'hud-damage';
  const damageValueEl = make('span', {}, damageEl);
  // Multiplicador pela velocidade ("x1,8"), logo depois do número do dano: acende ao correr.
  const multEl = make('span', { marginLeft: '6px', fontSize: `${HUD.DAMAGE_MULT_FONT_SIZE}px`, fontWeight: '600' }, damageEl);
  multEl.id = 'hud-damage-mult';

  // Carga perto da mira: "N rajadas/tiros" e uma barrinha, logo abaixo do dano. Discreto.
  const nearBox = make('div', { position: 'absolute', left: `calc(50% + ${HUD.CROSSHAIR_CHARGE_OFFSET_X}px)`, top: `calc(50% + ${HUD.CROSSHAIR_CHARGE_OFFSET_Y}px)`, width: `${HUD.CROSSHAIR_CHARGE_BAR_WIDTH}px`, opacity: String(HUD.CROSSHAIR_CHARGE_OPACITY) }, root);
  nearBox.id = 'hud-charge-crosshair';
  const nearText = make('div', { fontSize: `${HUD.CROSSHAIR_CHARGE_FONT_SIZE}px`, whiteSpace: 'nowrap', marginBottom: '3px' }, nearBox);
  const nearTrack = make('div', { position: 'relative', height: `${HUD.CROSSHAIR_CHARGE_BAR_HEIGHT}px`, background: 'rgba(255, 255, 255, 0.18)' }, nearBox);
  const nearFill = make('div', { position: 'absolute', left: '0', top: '0', bottom: '0', width: '0', background: '#00e5ff' }, nearTrack);

  // Marcador de acerto: "x" no centro.
  const markerEl = make('div', { position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', fontWeight: '700', display: 'none' }, root);
  markerEl.id = 'hud-hitmarker';
  markerEl.textContent = '×';

  // Barra de Carga: embaixo à direita, acima do velocímetro.
  // Fundo escuro translúcido sutil atrás dos números (legíveis em cima da arma); a margem compensa o recuo.
  const chargeBox = make('div', { position: 'absolute', right: '18px', bottom: '84px', padding: '8px 10px', width: `${BAR_WIDTH}px`, textAlign: 'right', background: HUD.BACKDROP, borderRadius: '6px' }, root);
  chargeBox.id = 'hud-charge';
  const chargeLabel = make('div', { marginBottom: '6px' }, chargeBox);
  const chargeTrack = make('div', { position: 'relative', height: `${BAR_HEIGHT}px`, background: 'rgba(255, 255, 255, 0.12)', border: '1px solid rgba(255, 255, 255, 0.5)' }, chargeBox);
  const chargeFill = make('div', { position: 'absolute', left: '0', top: '0', bottom: '0', width: '0', background: '#00e5ff' }, chargeTrack);
  const divisionsBox = make('div', { position: 'absolute', inset: '0' }, chargeTrack);
  const dischargeMark = make('div', { position: 'absolute', top: '-5px', bottom: '-5px', width: '3px', marginLeft: '-1px', background: '#ff3df0' }, chargeTrack);

  // Aviso "+N Carga" ao acender Tinta UV (F4-06): à esquerda da barra de Carga.
  const noteEl = make('div', { position: 'absolute', right: `${28 + BAR_WIDTH + 14}px`, bottom: '92px', font: '700 18px/1 ui-monospace, Consolas, monospace', color: HUD.CHARGE_NOTE_COLOR, display: 'none' }, root);
  noteEl.id = 'hud-charge-note';

  // Arma equipada (F2-08): acima da barra de Carga.
  const weaponEl = make('div', { position: 'absolute', right: '18px', bottom: '130px', padding: '6px 10px', font: '700 18px/1 ui-monospace, Consolas, monospace', background: HUD.BACKDROP, borderRadius: '6px' }, root);
  weaponEl.id = 'hud-weapon';

  // Vida: embaixo à esquerda.
  const healthBox = make('div', { position: 'absolute', left: '28px', bottom: '20px', width: '220px' }, root);
  healthBox.id = 'hud-health';
  const healthText = make('div', { font: '700 40px/1 ui-monospace, Consolas, monospace', marginBottom: '6px' }, healthBox);
  const healthTrack = make('div', { position: 'relative', height: '10px', background: 'rgba(255, 255, 255, 0.12)', border: '1px solid rgba(255, 255, 255, 0.5)' }, healthBox);
  const healthFill = make('div', { position: 'absolute', left: '0', top: '0', bottom: '0', width: '100%', background: '#f0f0f0' }, healthTrack);

  // Tela "você caiu" (F2-09): escurece tudo enquanto espera renascer.
  const deathEl = make('div', { position: 'absolute', inset: '0', display: 'none', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '14px', background: 'rgba(0, 0, 0, 0.6)' }, root);
  deathEl.id = 'hud-death';
  make('div', { font: '700 56px/1 ui-monospace, Consolas, monospace', color: '#ff5a5a' }, deathEl).textContent = 'Você caiu';
  const deathText = make('div', { fontSize: '20px' }, deathEl);

  doc.body.appendChild(root);

  const marker = createHitMarker();
  const chargeNote = createChargeNote();
  let lastCost = null;
  let lastDischargeAt = null;
  const view = { note: '', noteOpacity: null, weapon: null, shots: null, damageText: null, multText: null, multOpacity: null, tier: null, health: null, markerKind: undefined, death: null };

  function drawDivisions(cost) {
    divisionsBox.textContent = '';
    for (const f of chargeDivisions(cost, chargeMax)) {
      make('div', { position: 'absolute', top: '0', bottom: '0', left: `${f * 100}%`, width: '2px', marginLeft: '-1px', background: 'rgba(0, 0, 0, 0.75)' }, divisionsBox);
    }
  }

  return {
    el: root,
    marker,
    chargeNote,
    /** Bônus de Carga que entrou (F4-06): mostra "+N Carga". */
    chargeBonus(amount) {
      chargeNote.add(amount);
    },
    /**
     * Atualiza a cada quadro.
     * @param {{ charge: number, speed: number, health?: number, weaponId?: string, switching?: boolean,
     *   events?: Array, dt: number, weaponsCfg?: object, move?: object,
     *   dead?: boolean, respawnIn?: number|null }} s
     *   dead/respawnIn: tela "você caiu" (F2-09).
     */
    update({ charge, speed, health, weaponId = 'rifle', switching = false, events = [], dt = 0, weaponsCfg = WEAPONS, move = MOVE, dead = false, respawnIn = null }) {
      const ds = deathScreen(dead, respawnIn);
      const dKey = ds.show ? ds.text : '';
      if (dKey !== view.death) {
        deathEl.style.display = ds.show ? 'flex' : 'none';
        deathText.textContent = ds.text;
        view.death = dKey;
      }
      const w = weaponLabel(weaponId, switching);
      if (w !== view.weapon) {
        weaponEl.textContent = w;
        weaponEl.style.opacity = switching ? '0.5' : '1';
        view.weapon = w;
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
      chargeFill.style.width = fillWidth;
      nearFill.style.width = fillWidth;
      dischargeMark.style.opacity = dischargeReady(charge, weaponsCfg) ? '1' : '0.2';
      if (c.text !== view.shots) {
        const color = c.empty ? '#ff5a5a' : '#f0f0f0';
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
      for (const e of events) marker.onEvent(e);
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
    },
  };
}
