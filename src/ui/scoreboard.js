// Placar na tela (F3-07): aparece enquanto Tab está apertado. Colunas: cor e nome, abates, mortes e
// atraso de rede (ms, o que cada jogador mediu no ping e mandou ao servidor). O próprio jogador fica
// destacado. O Tab não troca de campo no navegador: a tecla é do jogo (src/core/input.js).
// As linhas vêm de scoreboardView (shared/net/scoreboard.js). O desenho usa um conjunto fixo de
// linhas (uma por vaga da sala) reaproveitadas, e só reescreve quando algo muda.
import { NET } from '../../shared/constants.js';
import { colorOf } from '../../shared/net/colors.js';
import { HUD_THEME } from '../config/hudTheme.js';

/** Texto de cada coluna de uma linha do placar. */
export function scoreboardCells(row) {
  return {
    name: row.self ? `${row.name} (você)` : row.name,
    kills: String(row.kills),
    deaths: String(row.deaths),
    ping: row.ping === null || row.ping === undefined ? '-' : `${row.ping} ms`,
  };
}

/**
 * @param {{ doc?: Document, slots?: number }} [opts] slots: linhas prontas (vagas da sala)
 */
export function createScoreboardPanel({ doc = document, slots = NET.MAX_PLAYERS_PER_ROOM } = {}) {
  const el = doc.createElement('div');
  el.id = 'placar';
  el.className = 'hud-placar'; // estilo em src/ui/hudStyle.js
  const title = doc.createElement('div');
  title.className = 'hud-placar-titulo';
  const table = doc.createElement('table');
  table.className = 'hud-placar-tabela';
  const cell = (tag, text, align) => {
    const c = doc.createElement(tag);
    c.textContent = text;
    c.className = tag === 'th' ? 'hud-placar-cabeca' : 'hud-placar-celula';
    c.style.textAlign = align;
    return c;
  };
  const head = doc.createElement('tr');
  head.append(cell('th', 'jogador', 'left'), cell('th', 'abates', 'right'), cell('th', 'mortes', 'right'), cell('th', 'atraso', 'right'));
  table.appendChild(head);
  const rows = [];
  for (let i = 0; i < slots; i++) {
    const tr = doc.createElement('tr');
    tr.style.display = 'none';
    const name = cell('td', '', 'left');
    const dot = doc.createElement('span');
    dot.className = 'hud-placar-cor';
    const label = doc.createElement('span');
    name.append(dot, label);
    const kills = cell('td', '', 'right');
    const deaths = cell('td', '', 'right');
    const ping = cell('td', '', 'right');
    tr.append(name, kills, deaths, ping);
    table.appendChild(tr);
    rows.push({ tr, dot, label, kills, deaths, ping });
  }
  const note = doc.createElement('div');
  note.className = 'hud-placar-nota';
  const tape = doc.createElement('div');
  tape.className = 'hud-fita hud-fita-magenta';
  Object.assign(tape.style, { left: '-12px', top: '-8px', width: '54px', transform: 'rotate(-14deg)' });
  el.append(tape, title, table, note);
  doc.body.appendChild(el);
  let shown = '';
  let visible = false;

  return {
    el,
    get visible() {
      return visible;
    },
    /**
     * Mostra o placar com estas linhas (já na ordem). title: título; note: aviso embaixo (ex.:
     * "jogo sozinho"), vazio para nenhum.
     */
    show(list, { title: t = 'PLACAR', note: n = '' } = {}) {
      if (!visible) {
        el.style.display = 'block';
        visible = true;
      }
      const key = JSON.stringify([t, n, list]);
      if (key === shown) return;
      shown = key;
      title.textContent = t;
      note.textContent = n;
      note.style.display = n ? 'block' : 'none';
      rows.forEach((r, i) => {
        const row = list[i];
        if (!row) {
          r.tr.style.display = 'none';
          return;
        }
        const c = scoreboardCells(row);
        r.tr.style.display = '';
        r.tr.style.background = row.self ? HUD_THEME.COLORS.PANEL_SELF : 'transparent';
        r.dot.style.background = colorOf(row.color);
        r.label.textContent = c.name;
        r.label.style.color = row.self ? HUD_THEME.COLORS.WHITE : colorOf(row.color);
        r.kills.textContent = c.kills;
        r.deaths.textContent = c.deaths;
        r.ping.textContent = c.ping;
      });
    },
    hide() {
      if (!visible) return;
      el.style.display = 'none';
      visible = false;
    },
  };
}

/**
 * Placar e feed de EXEMPLO para a captura de tela sem servidor (?fantasma=1, F3-07): os dois
 * jogadores falsos da F3-04 e você, com números inventados (marcados como exemplo na tela).
 * @param {Array<{ id, name, color }>} ghostRoster lista dos jogadores falsos
 */
export function exampleScoreboard(ghostRoster) {
  const self = { id: 'voce', name: 'Ana', color: 3 };
  const roster = [self, ...ghostRoster];
  const [a, b] = ghostRoster;
  const scores = [
    { id: self.id, kills: 3, deaths: 1, ping: 24 },
    { id: a.id, kills: 5, deaths: 2, ping: 38 },
    { id: b.id, kills: 1, deaths: 4, ping: 61 },
  ];
  const deaths = [
    { id: b.id, by: a.id, weapon: 'rifle', headshot: false },
    { id: a.id, by: self.id, weapon: 'sniper', headshot: true },
    { id: b.id, by: null, weapon: null, headshot: false },
  ];
  return { roster, scores, selfId: self.id, deaths };
}

/**
 * Placar curto no topo (HUD B2): sua posição e seus abates na sala, e a tecla do placar inteiro.
 * Sem sala (jogo sozinho), só a tecla. `rows` já na ordem do placar (scoreboardView).
 * @returns {{ rank: string, kills: string, online: boolean }}
 */
export function scoreStripView(rows) {
  const i = (rows ?? []).findIndex((r) => r.self);
  if (i < 0) return { rank: '', kills: '', online: false };
  return { rank: `${i + 1}º`, kills: String(rows[i].kills), online: true };
}

/**
 * Placar curto no topo, à esquerda. Reescreve só quando algo muda.
 * @param {{ doc?: Document }} [opts]
 */
export function createScoreStrip({ doc = document } = {}) {
  const el = doc.createElement('div');
  el.id = 'placar-curto';
  el.className = 'hud-placar-curto';
  const span = (className, text = '') => {
    const s = doc.createElement('span');
    s.className = className;
    s.textContent = text;
    el.appendChild(s);
    return s;
  };
  const tape = doc.createElement('div');
  tape.className = 'hud-fita hud-fita-limao';
  Object.assign(tape.style, { left: '6px', top: '-7px', width: '34px', height: '9px', transform: 'rotate(-6deg)' });
  el.appendChild(tape);
  const rank = span('hud-curto-pos');
  const kills = span('hud-curto-abates');
  const label = span('hud-curto-rotulo', 'abates');
  span('hud-curto-tab', 'TAB');
  const hint = span('hud-curto-rotulo', 'placar');
  doc.body.appendChild(el);
  let shown = null;
  return {
    el,
    /** Mostra estas linhas do placar (ou nenhuma, no jogo sozinho). */
    update(rows) {
      const v = scoreStripView(rows);
      const key = `${v.rank}|${v.kills}`;
      if (key === shown) return;
      shown = key;
      rank.textContent = v.rank;
      kills.textContent = v.kills;
      const on = v.online ? '' : 'none';
      rank.style.display = on;
      kills.style.display = on;
      label.style.display = on;
      hint.style.display = v.online ? 'none' : '';
    },
  };
}
