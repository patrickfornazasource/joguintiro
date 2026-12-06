// Feed de abates (F3-07): cada morte da sala aparece por alguns segundos no canto superior direito:
// "Ana [Rifle] Beto", com as cores dos jogadores e a marca de cabeça quando for o caso. Morte sem
// quem matou (queda do mapa, a própria Lata) aparece como "Ana caiu".
// A lógica (a linha de cada morte, a fila com limite e tempo) não usa DOM e é testada no Node; o
// desenho (createKillFeed) usa um conjunto fixo de KILL_FEED_MAX linhas reaproveitadas (nada é criado
// nem apagado durante o jogo). Números em shared/constants.js (SCOREBOARD).
import { SCOREBOARD, PLAYER_COLORS } from '../../shared/constants.js';
import { WEAPON_NAMES } from '../../shared/combat/weapons.js';
import { colorOf } from '../../shared/net/colors.js';
import { killCredit } from '../../shared/net/scoreboard.js';

/** Nomes das armas no feed: os da tela de armas e a Descarga (tiro alternativo). */
const FEED_WEAPON_NAMES = Object.freeze({ ...WEAPON_NAMES, discharge: 'Descarga' });
/** Nome de quem já saiu da sala (não está mais na lista). */
const UNKNOWN_NAME = 'alguém';

/** Nome e cor (hex) de um jogador da lista da sala. */
function who(id, roster) {
  const p = (roster ?? []).find((r) => r.id === id);
  return { id, name: p?.name ?? UNKNOWN_NAME, color: p ? colorOf(p.color) : PLAYER_COLORS[PLAYER_COLORS.length - 1] };
}

/**
 * Linha do feed para uma morte ({ id, by, weapon, headshot }, como em decodeCombatMessage).
 * @returns {{ killer: {id,name,color}|null, victim: {id,name,color}, weapon: string|null, headshot: boolean, text: string }}
 */
export function killFeedLine(death, roster) {
  const victim = who(death.id, roster);
  const by = killCredit(death);
  if (!by) return { killer: null, victim, weapon: null, headshot: false, text: `${victim.name} caiu` };
  const killer = who(by, roster);
  const weapon = FEED_WEAPON_NAMES[death.weapon] ?? death.weapon ?? '?';
  const headshot = death.headshot === true;
  const tag = headshot ? `[${weapon}, cabeça]` : `[${weapon}]`;
  return { killer, victim, weapon, headshot, text: `${killer.name} ${tag} ${victim.name}` };
}

/**
 * Fila do feed: as linhas mais novas no fim, no máximo KILL_FEED_MAX; cada uma sai depois de
 * KILL_FEED_TIME segundos.
 */
export function createKillFeedList(cfg = SCOREBOARD) {
  let lines = [];
  return {
    /** Põe uma linha nova (a mais velha sai se passar do máximo). */
    add(line) {
      const max = Math.max(0, Math.floor(cfg.KILL_FEED_MAX));
      lines.push({ ...line, age: 0 });
      if (lines.length > max) lines = lines.slice(lines.length - max);
    },
    /** Passa `dt` segundos: tira as que já ficaram o tempo todo. */
    step(dt) {
      for (const l of lines) l.age += dt;
      lines = lines.filter((l) => l.age < cfg.KILL_FEED_TIME);
    },
    clear() {
      lines = [];
    },
    /** Linhas na tela agora, da mais velha (em cima) para a mais nova. */
    get lines() {
      return lines;
    },
  };
}

/**
 * Feed na tela.
 * @param {{ doc?: Document, cfg?: typeof SCOREBOARD }} [opts]
 */
export function createKillFeed({ doc = document, cfg = SCOREBOARD } = {}) {
  const list = createKillFeedList(cfg);
  const el = doc.createElement('div');
  el.id = 'feed-abates';
  Object.assign(el.style, {
    position: 'fixed',
    top: '16px',
    right: '20px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-end',
    gap: '4px',
    font: '600 15px/1.3 ui-monospace, Consolas, monospace',
    color: '#f4f4ff',
    pointerEvents: 'none',
    zIndex: '4',
  });
  const span = (style) => {
    const s = doc.createElement('span');
    Object.assign(s.style, style);
    return s;
  };
  const rows = [];
  for (let i = 0; i < Math.max(0, Math.floor(cfg.KILL_FEED_MAX)); i++) {
    const row = doc.createElement('div');
    Object.assign(row.style, { display: 'none', padding: '3px 8px', background: 'rgba(5, 3, 8, 0.65)', borderRadius: '3px', whiteSpace: 'nowrap' });
    const killer = span({});
    const mid = span({ opacity: '0.85' });
    const victim = span({});
    row.append(killer, mid, victim);
    el.appendChild(row);
    rows.push({ row, killer, mid, victim });
  }
  doc.body.appendChild(el);
  let shown = '';

  function draw() {
    const key = list.lines.map((l) => `${l.text}|${l.killer?.color}|${l.victim.color}`).join('\n');
    if (key === shown) return;
    shown = key;
    rows.forEach((r, i) => {
      const l = list.lines[i];
      if (!l) {
        r.row.style.display = 'none';
        return;
      }
      r.row.style.display = 'block';
      if (l.killer) {
        r.killer.textContent = l.killer.name;
        r.killer.style.color = l.killer.color;
        r.mid.textContent = l.headshot ? ` [${l.weapon}, cabeça] ` : ` [${l.weapon}] `;
        r.mid.style.color = l.headshot ? '#ffe81f' : '#f4f4ff';
      } else {
        r.killer.textContent = '';
        r.mid.textContent = '';
      }
      r.victim.textContent = l.killer ? l.victim.name : `${l.victim.name} caiu`;
      r.victim.style.color = l.victim.color;
    });
  }

  return {
    el,
    list,
    /** Uma morte chegou do servidor ({ id, by, weapon, headshot }); roster: lista da sala. */
    add(death, roster) {
      list.add(killFeedLine(death, roster));
      draw();
    },
    /** A cada quadro: o tempo das linhas anda e as velhas somem. */
    update(dt) {
      list.step(Math.min(dt, 0.1));
      draw();
    },
    clear() {
      list.clear();
      draw();
    },
  };
}
