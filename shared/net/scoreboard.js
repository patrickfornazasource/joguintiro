// Placar da sala (F3-07): abates, mortes e atraso de rede de cada jogador. Código puro: roda no
// servidor (que é o dono do placar e conta a partir das mortes que ele mesmo decidiu na F3-05), no
// cliente e nos testes.
//
// Regras:
// - Abate soma 1 para quem matou; morte soma 1 para quem morreu.
// - Morte sem quem matou (queda do mapa) ou pela própria Lata conta só como morte, sem abate para
//   ninguém (decisão provisória D7 da F3-05; a ficha F3-07 deixa a dúvida para o dono).
// - Ordem: mais abates primeiro; empate, menos mortes; empate de novo, quem entrou antes.
// - Quem sai some do placar; quem entra começa com zero.
//
// Formato na rede (servidor -> sala, mensagem 'scores', e no welcome):
//   { t: 'scores', s: [[id, abates, mortes, atraso em ms ou null], ...] }
import { NET } from '../constants.js';
import { MSG } from './protocol.js';

/** Id de jogador dado pelo servidor ("p" e um número). */
const PLAYER_ID = /^p\d{1,9}$/;
const isCount = (v) => Number.isSafeInteger(v) && v >= 0;

/** Ordena linhas do placar: mais abates, depois menos mortes, depois a ordem de entrada (estável). */
export function sortScoreRows(rows) {
  return rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => b.r.kills - a.r.kills || a.r.deaths - b.r.deaths || a.i - b.i)
    .map(({ r }) => r);
}

/**
 * Quem leva o abate de uma morte: quem matou, se for outro jogador. null na queda (by null) e na
 * própria Lata (by igual ao id de quem morreu).
 */
export function killCredit(death) {
  if (!death || !death.by || death.by === death.id) return null;
  return death.by;
}

/** Atraso de rede informado pelo cliente (ms): inteiro entre 0 e NET.PING_REPORT_MAX, ou null. */
export function cleanPing(ms, net = NET) {
  if (!Number.isFinite(ms) || ms < 0) return null;
  return Math.min(net.PING_REPORT_MAX, Math.round(ms));
}

/** Placar de uma sala (no servidor). Os jogadores ficam na ordem em que entraram. */
export function createScoreboard(net = NET) {
  /** id -> { id, kills, deaths, ping } */
  const players = new Map();
  return {
    /** Entrou na sala: começa com zero. Entrar de novo zera. */
    add(id) {
      players.set(id, { id, kills: 0, deaths: 0, ping: null });
    },
    /** Saiu da sala: some do placar. */
    remove(id) {
      players.delete(id);
    },
    /**
     * Uma morte decidida pelo servidor ({ id, by }). Devolve true se o placar mudou.
     * Quem matou e já saiu da sala não ganha nada (não está mais no placar).
     */
    onDeath(death) {
      const victim = players.get(death?.id);
      if (!victim) return false;
      victim.deaths += 1;
      const killer = players.get(killCredit(death));
      if (killer) killer.kills += 1;
      return true;
    },
    /** Atraso de rede que o jogador mediu (ms). Devolve true se mudou. */
    setPing(id, ms) {
      const p = players.get(id);
      const v = cleanPing(ms, net);
      if (!p || v === null || v === p.ping) return false;
      p.ping = v;
      return true;
    },
    /** Linhas na ordem do placar (cópias). */
    rows() {
      return sortScoreRows([...players.values()].map((p) => ({ ...p })));
    },
    /** Linha de um jogador (cópia) ou null. */
    of(id) {
      const p = players.get(id);
      return p ? { ...p } : null;
    },
  };
}

/** Linhas do placar no formato da rede (lista de listas curtas). */
export function encodeScoreRows(rows) {
  return rows.map((r) => [r.id, r.kills, r.deaths, r.ping ?? null]);
}

/** Mensagem 'scores' (servidor -> sala) com o placar inteiro. */
export function encodeScores(rows) {
  return { t: MSG.SCORES, s: encodeScoreRows(rows) };
}

/** Lê as linhas do placar vindas do servidor; null se vierem com defeito. */
export function decodeScoreRows(s, net = NET) {
  if (!Array.isArray(s) || s.length > net.MAX_PLAYERS_PER_ROOM) return null;
  const out = [];
  for (const row of s) {
    if (!Array.isArray(row) || row.length !== 4) return null;
    const [id, kills, deaths, ping] = row;
    if (typeof id !== 'string' || !PLAYER_ID.test(id) || !isCount(kills) || !isCount(deaths)) return null;
    if (!(ping === null || (isCount(ping) && ping <= net.PING_REPORT_MAX))) return null;
    out.push({ id, kills, deaths, ping });
  }
  return out;
}

/**
 * Placar para mostrar na tela: a lista da sala (nome e cor) junto com o placar do servidor. Quem
 * está na lista e ainda não está no placar aparece com zero; quem não está mais na lista some.
 * @param {Array<{ id: string, name: string, color: number|null }>} roster
 * @param {Array<{ id: string, kills: number, deaths: number, ping: number|null }>|null} scores
 * @param {string|null} selfId
 * @returns {Array<{ id, name, color, kills, deaths, ping, self: boolean }>}
 */
export function scoreboardView(roster, scores, selfId = null) {
  const byId = new Map((scores ?? []).map((r) => [r.id, r]));
  const rows = (roster ?? []).map((p) => {
    const s = byId.get(p.id);
    return { id: p.id, name: p.name, color: p.color ?? null, kills: s?.kills ?? 0, deaths: s?.deaths ?? 0, ping: s?.ping ?? null, self: p.id === selfId };
  });
  return sortScoreRows(rows);
}
