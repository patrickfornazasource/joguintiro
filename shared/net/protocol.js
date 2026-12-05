// Protocolo de rede das salas (F3-01). Código puro: roda no servidor, no cliente e nos testes.
//
// Mensagens (JSON curto, o campo "t" é o tipo):
//   servidor -> cliente  hello         { t, v, id }                  ao conectar
//   cliente -> servidor  join          { t, room?, name?, map?, empurrao? }  entrar numa sala (map: F3-02;
//                                      empurrao: F3-06, empurrão ao levar dano, só quem cria a sala decide)
//   servidor -> cliente  welcome       { t, id, room, players, map, empurrao } entrou; lista, mapa e empurrão da sala
//   servidor -> outros   playerJoined  { t, player: { id, name, color } }  alguém entrou
//     (players do welcome também trazem color: posição em PLAYER_COLORS, F3-04)
//   cliente -> servidor  leave         { t }                         sair da sala
//   servidor -> cliente  left          { t, room }                   saiu
//   servidor -> outros   playerLeft    { t, id }                     alguém saiu, caiu ou sumiu
//   servidor -> cliente  error         { t, code, room? }            pedido recusado (ex.: sala cheia)
//   cliente -> servidor  ping { t, ms? } / servidor -> cliente  pong  "continuo aqui" (desde a F0-02);
//                                      ms: atraso de rede medido pelo cliente, para o placar (F3-07)
//   cliente -> servidor  state         { t, s, p, v, a, w, f }       estado do próprio jogador (F3-02)
//   servidor -> cliente  snapshot      { t, st, ps }                 estado dos outros da sala (F3-02)
//   F3-05 (tiros e dano pela rede; posições em NET.POS_SCALE, ângulos em NET.ANGLE_SCALE,
//   velocidade em NET.VEL_SCALE, vida e dano em NET.HEALTH_SCALE, horas do cliente em ms):
//   cliente -> servidor  hit        { t, w, ct, o, a, v, b, h }    todo disparo de raio (h: acertos)
//   cliente -> servidor  can        { t, ct, o, a }                lançou uma Lata
//   cliente -> servidor  discharge  { t, ct, o, a, c }             disparou a Descarga (c: Carga gasta)
//   cliente -> servidor  fell       { t, ct }                      caiu do mapa
//   servidor -> cliente  damage     { t, r: 'v', a, by, w, p, dr, hp, k, imp? }  você levou dano
//                                   { t, r: 'a', to, a, w, p, k, pt }            seu acerto valeu
//   servidor -> sala     death      { t, id, by, w, hs }           alguém morreu
//   servidor -> sala     respawn    { t, id, p, y }                alguém renasceu
//   F3-07 (placar): welcome também traz scores: [[id, abates, mortes, atraso ms ou null], ...]
//   servidor -> sala     scores     { t, s }                       placar inteiro, quando muda
//   F4-03 (Tinta UV pelo servidor, formato em shared/uv/sync.js): welcome também traz uv: { st, b }
//   servidor -> sala     uv         { t, st, b: [[bloco, ms que faltam], ...] }  blocos que mudaram
//   servidor -> jogador  uvLit      { t, b: [bloco, ...] }         F4-06: você acendeu (bônus de Carga)
//   Arma em w: posição em COMBAT_WEAPONS (0 Rifle, 1 Spray, 2 Lata, 3 Sniper, 4 Descarga); null = queda.
// O formato de state e snapshot está em shared/net/snapshot.js.
import { NET, WEAPONS } from '../constants.js';
import { validateRoomCode } from './roomCode.js';
import { decodeState, wrapAngle } from './snapshot.js';

export const PROTOCOL_VERSION = 1;

export const MSG = Object.freeze({
  HELLO: 'hello',
  PING: 'ping',
  PONG: 'pong',
  JOIN: 'join',
  LEAVE: 'leave',
  WELCOME: 'welcome',
  LEFT: 'left',
  PLAYER_JOINED: 'playerJoined',
  PLAYER_LEFT: 'playerLeft',
  ERROR: 'error',
  STATE: 'state',
  SNAPSHOT: 'snapshot',
  HIT: 'hit',
  CAN: 'can',
  DISCHARGE: 'discharge',
  FELL: 'fell',
  DAMAGE: 'damage',
  DEATH: 'death',
  RESPAWN: 'respawn',
  SCORES: 'scores',
  UV: 'uv',
  UV_LIT: 'uvLit',
});

/** Armas nas mensagens de combate (F3-05): as 4 vagas (WEAPON_SLOTS) e a Descarga. Ordem, não balanceamento. */
export const COMBAT_WEAPONS = Object.freeze(['rifle', 'spray', 'can', 'sniper', 'discharge']);
/** Armas de raio que mandam o pedido hit. */
const RAY_WEAPONS = Object.freeze(['rifle', 'spray', 'sniper']);
/** Id de jogador dado pelo servidor ("p" e um número). */
const PLAYER_ID = /^p\d{1,9}$/;

/** Códigos de erro enviados em { t: 'error', code }. */
export const ERR = Object.freeze({
  ROOM_FULL: 'roomFull',
  NOT_IN_ROOM: 'notInRoom',
});

/** Maior texto aceito num campo antes de limpar (evita trabalhar com textos gigantes). */
const RAW_TEXT_LIMIT = (net) => Math.max(net.ROOM_CODE_MAX_LEN, net.PLAYER_NAME_MAX_LEN, net.MAP_ID_MAX_LEN) * 4;

/**
 * Limpa o código da sala: minúsculas, só a-z, 0-9 e hífen, cortado no tamanho máximo.
 * Devolve '' quando não sobra nada.
 */
export function sanitizeRoomCode(raw, net = NET) {
  if (typeof raw !== 'string') return '';
  return raw.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, net.ROOM_CODE_MAX_LEN);
}

/**
 * Limpa o código do mapa pedido (F3-02): mesmas regras do código da sala, com NET.MAP_ID_MAX_LEN.
 * Devolve '' quando não sobra nada (o servidor usa o mapa padrão).
 */
export function sanitizeMapId(raw, net = NET) {
  if (typeof raw !== 'string') return '';
  return raw.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, net.MAP_ID_MAX_LEN);
}

/**
 * Limpa o nome: tira caracteres de controle e espaços repetidos, corta no máximo.
 * Devolve '' quando não sobra nada (o servidor escolhe "Jogador N").
 */
export function sanitizeName(raw, net = NET) {
  if (typeof raw !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  const clean = raw.replace(/[\u0000-\u001f\u007f-\u009f]/g, '').replace(/\s+/g, ' ').trim();
  return Array.from(clean).slice(0, net.PLAYER_NAME_MAX_LEN).join('').trim();
}

/**
 * Confere uma mensagem que chegou de um cliente (já decodificada do JSON).
 * Devolve a mensagem limpa ({ t, ... } só com os campos conhecidos) ou null se for inválida:
 * tipo desconhecido, campo do tipo errado ou texto grande demais.
 */
export function parseClientMessage(msg, net = NET) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return null;
  switch (msg.t) {
    case MSG.PING: {
      // F3-07: atraso de rede medido pelo cliente (ms, inteiro). Valor estranho: só o ping vale.
      const ping = { t: MSG.PING };
      if (Number.isSafeInteger(msg.ms) && msg.ms >= 0) ping.ms = Math.min(msg.ms, net.PING_REPORT_MAX);
      return ping;
    }
    case MSG.LEAVE:
      return { t: MSG.LEAVE };
    case MSG.JOIN: {
      const limit = RAW_TEXT_LIMIT(net);
      for (const key of ['room', 'name', 'map']) {
        const v = msg[key];
        if (v === undefined || v === null) continue;
        if (typeof v !== 'string' || v.length > limit) return null;
      }
      // Código da sala: a mesma conferência do endereço (F3-08). Sem código vai para a sala
      // padrão; código com caractere proibido ou grande demais recusa a mensagem.
      let room = net.DEFAULT_ROOM;
      if (typeof msg.room === 'string' && msg.room.trim() !== '') {
        room = validateRoomCode(msg.room, net);
        if (!room) return null;
      }
      const join = {
        t: MSG.JOIN,
        room,
        name: sanitizeName(msg.name, net),
      };
      const map = sanitizeMapId(msg.map, net); // F3-02: só vai junto quando o cliente pediu um mapa
      if (map) join.map = map;
      // F3-06: empurrão ao levar dano pedido por quem entra (vale só para quem cria a sala). Outro tipo: ignorado.
      if (typeof msg.empurrao === 'boolean') join.empurrao = msg.empurrao;
      return join;
    }
    case MSG.STATE: {
      const state = decodeState(msg, net);
      return state && { t: MSG.STATE, ...state };
    }
    case MSG.HIT:
      return decodeHit(msg, net);
    case MSG.CAN: {
      const base = decodeShot(msg, net);
      return base && { t: MSG.CAN, ...base };
    }
    case MSG.DISCHARGE: {
      const base = decodeShot(msg, net);
      if (!base || !isInt(msg.c) || msg.c < 0) return null;
      return { t: MSG.DISCHARGE, ...base, charge: msg.c };
    }
    case MSG.FELL: {
      if (!isClientTime(msg.ct)) return null;
      return { t: MSG.FELL, ct: msg.ct / 1000 };
    }
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------------------------
// F3-05: mensagens de combate.

const isInt = (v) => Number.isSafeInteger(v);
const intVec = (v, n) => Array.isArray(v) && v.length === n && v.every(isInt);
const isClientTime = (v) => isInt(v) && v >= 0;
const encVec = (p, scale) => [Math.round(p.x * scale), Math.round(p.y * scale), Math.round(p.z * scale)];
const decVec = (v, scale) => ({ x: v[0] / scale, y: v[1] / scale, z: v[2] / scale });
/** Giro horizontal e vertical possíveis, com o arredondamento. */
function anglesOk(a, net) {
  const tol = 2;
  return intVec(a, 2) && Math.abs(a[0]) <= Math.PI * net.ANGLE_SCALE + tol && Math.abs(a[1]) <= (Math.PI / 2) * net.ANGLE_SCALE + tol;
}
const encAngle = (a, net) => Math.round(wrapAngle(a) * net.ANGLE_SCALE);

/** Partes em comum de hit, can e discharge: hora do cliente, origem e mira. */
function encodeShot(shot, net) {
  return {
    ct: Math.max(0, Math.round(shot.ct * 1000)),
    o: encVec(shot.origin, net.POS_SCALE),
    a: [encAngle(shot.yaw, net), Math.round(shot.pitch * net.ANGLE_SCALE)],
  };
}
function decodeShot(m, net) {
  if (!isClientTime(m.ct) || !intVec(m.o, 3) || !anglesOk(m.a, net)) return null;
  return { ct: m.ct / 1000, origin: decVec(m.o, net.POS_SCALE), yaw: m.a[0] / net.ANGLE_SCALE, pitch: m.a[1] / net.ANGLE_SCALE };
}

/**
 * Pedido de acerto (cliente -> servidor), um por disparo de raio, mesmo sem acerto.
 * @param {{ weapon: 'rifle'|'spray'|'sniper', ct: number, origin: {x,y,z}, yaw: number, pitch: number,
 *   speed: number, burst: number, hits: Array<{ targetId: string, part: 'head'|'body', dist: number, yaw?: number, pitch?: number }> }} shot
 *   ct = hora de jogo do cliente (s); speed = velocidade horizontal no disparo (m/s); burst = número do
 *   tiro na rajada do Rifle (1 nas outras armas); yaw e pitch de cada acerto só no Spray (direção do bago)
 */
export function encodeHit(shot, net = NET) {
  const spray = shot.weapon === 'spray';
  return {
    t: MSG.HIT,
    w: COMBAT_WEAPONS.indexOf(shot.weapon),
    ...encodeShot(shot, net),
    v: Math.max(0, Math.round(shot.speed * net.VEL_SCALE)),
    b: shot.burst ?? 1,
    h: shot.hits.map((h) => {
      const row = [h.targetId, h.part === 'head' ? 1 : 0, Math.max(0, Math.round(h.dist * net.POS_SCALE))];
      if (spray) row.push(encAngle(h.yaw, net), Math.round(h.pitch * net.ANGLE_SCALE));
      return row;
    }),
  };
}

/** Lê um pedido de acerto; null se algo vier errado (arma, rajada, lista grande demais, id estranho...). */
function decodeHit(m, net, cfg = WEAPONS) {
  if (!isInt(m.w) || !RAY_WEAPONS.includes(COMBAT_WEAPONS[m.w])) return null;
  const weapon = COMBAT_WEAPONS[m.w];
  const base = decodeShot(m, net);
  if (!base || !isInt(m.v) || m.v < 0 || !isInt(m.b) || m.b < 1) return null;
  const shots = weapon === 'rifle' ? Math.max(1, Math.round(cfg.RIFLE_BURST_SHOTS)) : 1;
  if (m.b > shots) return null;
  const maxHits = weapon === 'spray' ? Math.max(0, Math.round(cfg.SPRAY_PELLETS)) : 1;
  if (!Array.isArray(m.h) || m.h.length > maxHits) return null;
  // Limite só contra números absurdos; o alcance de cada arma é conferido em hitValidation.js.
  const maxDist = Math.max(cfg.RIFLE_RANGE, cfg.SPRAY_RANGE, cfg.SNIPER_RANGE) * net.POS_SCALE * 2;
  const spray = weapon === 'spray';
  const hits = [];
  for (const row of m.h) {
    if (!Array.isArray(row) || row.length !== (spray ? 5 : 3)) return null;
    const [id, part, dist] = row;
    if (typeof id !== 'string' || !PLAYER_ID.test(id)) return null;
    if (part !== 0 && part !== 1) return null;
    if (!isInt(dist) || dist < 0 || dist > maxDist) return null;
    const hit = { targetId: id, part: part === 1 ? 'head' : 'body', dist: dist / net.POS_SCALE };
    if (spray) {
      if (!anglesOk([row[3], row[4]], net)) return null;
      hit.yaw = row[3] / net.ANGLE_SCALE;
      hit.pitch = row[4] / net.ANGLE_SCALE;
    }
    hits.push(hit);
  }
  return { t: MSG.HIT, weapon, ...base, speed: m.v / net.VEL_SCALE, burst: m.b, hits };
}

/** Lançamento de Lata (cliente -> servidor). */
export function encodeCan(shot, net = NET) {
  return { t: MSG.CAN, ...encodeShot(shot, net) };
}

/** Descarga (cliente -> servidor), com a Carga gasta arredondada. */
export function encodeDischarge(shot, net = NET) {
  return { t: MSG.DISCHARGE, ...encodeShot(shot, net), c: Math.max(0, Math.round(shot.charge)) };
}

/** Caiu do mapa (cliente -> servidor). */
export function encodeFell(ct) {
  return { t: MSG.FELL, ct: Math.max(0, Math.round(ct * 1000)) };
}

const weaponCode = (w) => (w === null || w === undefined ? null : COMBAT_WEAPONS.indexOf(w));
const weaponFrom = (code) => (code === null || code === undefined ? null : COMBAT_WEAPONS[code] ?? null);
const hpEnc = (v, net) => Math.max(0, Math.round(v * net.HEALTH_SCALE));

/**
 * Dano para quem levou (servidor -> cliente).
 * @param {{ amount: number, by: string|null, weapon: string|null, part: 'head'|'body', dir?: {x,y,z},
 *   health: number, killed: boolean, impulse?: {x,y,z} }} d
 */
export function encodeDamageVictim(d, net = NET) {
  const msg = {
    t: MSG.DAMAGE,
    r: 'v',
    a: hpEnc(d.amount, net),
    by: d.by ?? null,
    w: weaponCode(d.weapon),
    p: d.part === 'head' ? 1 : 0,
    dr: encVec(d.dir ?? { x: 0, y: 0, z: 0 }, net.POS_SCALE),
    hp: hpEnc(d.health, net),
    k: d.killed ? 1 : 0,
  };
  if (d.impulse) msg.imp = encVec(d.impulse, net.VEL_SCALE);
  return msg;
}

/** Confirmação de acerto para quem atirou (servidor -> cliente). */
export function encodeDamageAttacker(d, net = NET) {
  return {
    t: MSG.DAMAGE,
    r: 'a',
    to: d.to,
    a: hpEnc(d.amount, net),
    w: weaponCode(d.weapon),
    p: d.part === 'head' ? 1 : 0,
    k: d.killed ? 1 : 0,
    pt: encVec(d.point, net.POS_SCALE),
  };
}

/** Morte (servidor -> sala). by: quem matou (null na queda; o próprio id na própria Lata). */
export function encodeDeath(d) {
  return { t: MSG.DEATH, id: d.id, by: d.by ?? null, w: weaponCode(d.weapon), hs: d.headshot ? 1 : 0 };
}

/** Renascimento (servidor -> sala): ponto e giro do ponto de nascimento. */
export function encodeRespawn(d, net = NET) {
  return { t: MSG.RESPAWN, id: d.id, p: encVec(d.pos, net.POS_SCALE), y: encAngle(d.yaw ?? 0, net) };
}

/**
 * Lê uma mensagem de combate do servidor (damage, death, respawn) no formato do jogo; null se
 * vier com defeito (o cliente desconfia do que recebe também).
 */
export function decodeCombatMessage(m, net = NET) {
  if (!m || typeof m !== 'object') return null;
  const idOk = (v) => typeof v === 'string' && PLAYER_ID.test(v);
  const wOk = (w) => w === null || (isInt(w) && w >= 0 && w < COMBAT_WEAPONS.length);
  switch (m.t) {
    case MSG.DAMAGE: {
      if (!isInt(m.a) || m.a < 0 || !wOk(m.w) || (m.p !== 0 && m.p !== 1) || (m.k !== 0 && m.k !== 1)) return null;
      const base = { amount: m.a / net.HEALTH_SCALE, weapon: weaponFrom(m.w), part: m.p === 1 ? 'head' : 'body', killed: m.k === 1 };
      if (m.r === 'v') {
        if (!(m.by === null || idOk(m.by)) || !intVec(m.dr, 3) || !isInt(m.hp) || m.hp < 0) return null;
        if (m.imp !== undefined && !intVec(m.imp, 3)) return null;
        const out = { type: 'damage', role: 'victim', ...base, by: m.by, dir: decVec(m.dr, net.POS_SCALE), health: m.hp / net.HEALTH_SCALE };
        if (m.imp) out.impulse = decVec(m.imp, net.VEL_SCALE);
        return out;
      }
      if (m.r === 'a') {
        if (!idOk(m.to) || !intVec(m.pt, 3)) return null;
        return { type: 'damage', role: 'attacker', ...base, to: m.to, point: decVec(m.pt, net.POS_SCALE) };
      }
      return null;
    }
    case MSG.DEATH:
      if (!idOk(m.id) || !(m.by === null || idOk(m.by)) || !wOk(m.w)) return null;
      return { type: 'death', id: m.id, by: m.by, weapon: weaponFrom(m.w), headshot: m.hs === 1 };
    case MSG.RESPAWN:
      if (!idOk(m.id) || !intVec(m.p, 3) || !isInt(m.y)) return null;
      return { type: 'respawn', id: m.id, pos: decVec(m.p, net.POS_SCALE), yaw: m.y / net.ANGLE_SCALE };
    default:
      return null;
  }
}

/** Jogador da lista da sala no cliente: id, nome e cor (posição em PLAYER_COLORS; null se não veio). */
function rosterEntry(p) {
  return { id: p.id, name: p.name, color: Number.isInteger(p.color) ? p.color : null };
}

/** Estado da sala visto pelo cliente. */
export function createRoomView() {
  return { room: null, selfId: null, map: null, empurrao: null, players: [] };
}

/**
 * Aplica uma mensagem do servidor ao estado da sala do cliente. Devolve um estado novo
 * (não altera o anterior). Mensagens que não mexem na sala devolvem o mesmo objeto.
 */
export function applyServerMessage(view, msg) {
  if (!msg || typeof msg !== 'object') return view;
  switch (msg.t) {
    case MSG.WELCOME:
      if (!Array.isArray(msg.players)) return view;
      return { room: msg.room, selfId: msg.id, map: typeof msg.map === 'string' ? msg.map : null, empurrao: typeof msg.empurrao === 'boolean' ? msg.empurrao : null, players: msg.players.map(rosterEntry) };
    case MSG.PLAYER_JOINED:
      if (!view.room || !msg.player || view.players.some((p) => p.id === msg.player.id)) return view;
      return { ...view, players: [...view.players, rosterEntry(msg.player)] };
    case MSG.PLAYER_LEFT:
      if (!view.room) return view;
      return { ...view, players: view.players.filter((p) => p.id !== msg.id) };
    case MSG.LEFT:
      return createRoomView();
    default:
      return view;
  }
}
