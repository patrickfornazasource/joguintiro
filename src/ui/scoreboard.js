// Placar na tela (F3-07): aparece enquanto Tab está apertado. Colunas: cor e nome, abates, mortes e
// atraso de rede (ms, o que cada jogador mediu no ping e mandou ao servidor). O próprio jogador fica
// destacado. O Tab não troca de campo no navegador: a tecla é do jogo (src/core/input.js).
// As linhas vêm de scoreboardView (shared/net/scoreboard.js). O desenho usa um conjunto fixo de
// linhas (uma por vaga da sala) reaproveitadas, e só reescreve quando algo muda.
import { NET } from '../../shared/constants.js';
import { colorOf } from '../../shared/net/colors.js';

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
  Object.assign(el.style, {
    position: 'fixed',
    left: '50%',
    top: '18%',
    transform: 'translateX(-50%)',
    minWidth: '460px',
    padding: '14px 18px',
    background: 'rgba(5, 3, 8, 0.82)',
    border: '1px solid rgba(244, 244, 255, 0.25)',
    borderRadius: '4px',
    font: '600 16px/1.6 ui-monospace, Consolas, monospace',
    color: '#f4f4ff',
    pointerEvents: 'none',
    zIndex: '6',
    display: 'none',
  });
  const title = doc.createElement('div');
  Object.assign(title.style, { fontSize: '18px', marginBottom: '6px', letterSpacing: '0.08em' });
  const table = doc.createElement('table');
  Object.assign(table.style, { width: '100%', borderCollapse: 'collapse' });
  const cell = (tag, text, align) => {
    const c = doc.createElement(tag);
    c.textContent = text;
    Object.assign(c.style, { textAlign: align, padding: '2px 8px', fontWeight: tag === 'th' ? '400' : '600', opacity: tag === 'th' ? '0.7' : '1' });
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
    Object.assign(dot.style, { display: 'inline-block', width: '10px', height: '10px', borderRadius: '50%', marginRight: '8px' });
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
  Object.assign(note.style, { marginTop: '6px', fontSize: '13px', opacity: '0.7' });
  el.append(title, table, note);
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
        r.tr.style.background = row.self ? 'rgba(244, 244, 255, 0.14)' : 'transparent';
        r.dot.style.background = colorOf(row.color);
        r.label.textContent = c.name;
        r.label.style.color = row.self ? '#ffffff' : colorOf(row.color);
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
