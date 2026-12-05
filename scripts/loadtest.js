// Teste de carga do servidor (F3-09): `npm run loadtest -- --jogadores 8 --minutos 10`.
//
// Sobe o servidor num processo separado (ou usa um endereço dado com --url ws://...), conecta
// jogadores falsos numa sala de teste e mede a banda de cada jogador, o processador e a memória do
// servidor, as mensagens por segundo, o tempo de resposta do ping, as desconexões e os erros.
//
// Cada jogador falso é um jogador de verdade da física de shared/: anda pelo mapa com o cérebro
// dos alvos de treino (stepTarget), manda o estado NET.CLIENT_SEND_RATE vezes por segundo, mira no
// jogador mais perto e atira rajadas de Rifle na cadência da arma (pior caso: todos atirando o
// tempo todo), com um pedido inválido de propósito a cada NET.LOADTEST_INVALID_SHOT_EVERY disparos.
// Responde ping, morre e renasce como no jogo.
// F4-03: Tinta UV ligada. Um a cada NET.LOADTEST_UV_RUNNER_EVERY jogadores falsos, em vez de andar
// como alvo, corre sem parar entre os blocos de Tinta UV do mapa a NET.LOADTEST_UV_SPEED (acima da
// velocidade da aura): o servidor acende, segura e apaga blocos o tempo todo e manda as mensagens uv,
// que entram na banda medida.
//
// Banda: bytes que passaram de verdade pela conexão de cada jogador (com o envelope do WebSocket),
// 1 KB = 1024 bytes. O orçamento NET.BANDWIDTH_BUDGET soma o que o jogador envia e o que recebe.
// Sai com código 1 se houver erro, desconexão inesperada ou banda média acima do orçamento.
//
// Opções: --jogadores N (padrão NET.MAX_PLAYERS_PER_ROOM), --minutos M (padrão NET.LOADTEST_TIME),
// --segundos S (troca os minutos, para um teste rápido), --url ws://host:porta/ws, --sala codigo.
import { fork } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';
import WebSocket from 'ws';
import { NET, PLAYER, PHYSICS, WEAPONS } from '../shared/constants.js';
import { MSG, encodeHit } from '../shared/net/protocol.js';
import { encodeState, decodeSnapshot, playerState } from '../shared/net/snapshot.js';
import { getMap } from '../shared/maps/index.js';
import { uvBoxes } from '../shared/maps/format.js';
import { createTarget, stepTarget, targetAreas } from '../shared/combat/targets.js';
import { createPlayer } from '../shared/physics/player.js';
import { castRay } from '../shared/combat/hitscan.js';
import { playerBox } from '../shared/combat/playerBox.js';
import { aimDir } from '../shared/combat/weapons.js';
import { advance } from '../shared/loop.js';

const SCRIPT = fileURLToPath(import.meta.url);
const CHILD_FLAG = '--servidor-filho';
/** Bytes em 1 KB (conversão de unidade, não é balanceamento). */
export const KB = 1024;
/** Microssegundos em 1 s e milissegundos em 1 s (conversões de unidade). */
const US = 1e6;
const MS = 1000;
/** Bytes em 1 MB. */
const MB = KB * KB;

const round1 = (v) => Math.round(v * 10) / 10;

/** Lê as opções da linha de comando. */
export function parseArgs(argv, net = NET) {
  const get = (name) => {
    const i = argv.indexOf(name);
    return i >= 0 && i + 1 < argv.length ? argv[i + 1] : undefined;
  };
  const num = (name, fallback) => {
    const raw = get(name);
    const n = raw === undefined ? NaN : Number(raw);
    return Number.isFinite(n) && n > 0 ? n : fallback;
  };
  const minutes = num('--minutos', net.LOADTEST_TIME);
  return {
    players: Math.floor(num('--jogadores', net.MAX_PLAYERS_PER_ROOM)),
    seconds: num('--segundos', minutes * 60),
    url: get('--url') ?? null,
    room: get('--sala') ?? net.LOADTEST_ROOM,
  };
}

/**
 * Veredito do resumo: problemas encontrados (lista vazia = passou).
 * @param {object} summary resultado de runLoadTest
 * @param {{ budget?: number }} [opts] orçamento de banda por jogador (KB/s)
 */
export function judge(summary, { budget = NET.BANDWIDTH_BUDGET } = {}) {
  const problems = [];
  if (summary.joined < summary.players) problems.push(`só ${summary.joined} de ${summary.players} jogadores entraram na sala`);
  if (summary.disconnects > 0) problems.push(`${summary.disconnects} desconexões inesperadas`);
  if (summary.errors.length > 0) problems.push(`${summary.errors.length} erros: ${summary.errors.slice(0, 5).join('; ')}`);
  if (!(summary.perPlayer.worstAvg < budget)) problems.push(`banda média de um jogador ${summary.perPlayer.worstAvg} KB/s, acima do orçamento de ${budget} KB/s`);
  return { ok: problems.length === 0, problems };
}

// ---------------------------------------------------------------------------------------------
// Servidor num processo filho: assim o processador medido é só o do servidor.

/** Roda dentro do processo filho: sobe o servidor e responde aos pedidos de medida. */
async function childMain() {
  const { createGameServer } = await import('../server/app.js');
  const errors = [];
  process.on('uncaughtException', (e) => errors.push(`servidor: ${e?.message ?? e}`));
  process.on('unhandledRejection', (e) => errors.push(`servidor: ${e?.message ?? e}`));
  const game = createGameServer();
  const sockets = new Set();
  let closedRead = 0;
  let closedWritten = 0;
  game.server.on('connection', (sock) => {
    sockets.add(sock);
    sock.on('close', () => {
      closedRead += sock.bytesRead;
      closedWritten += sock.bytesWritten;
      sockets.delete(sock);
    });
  });
  game.wss.on('error', (e) => errors.push(`servidor ws: ${e?.message ?? e}`));
  game.server.on('error', (e) => errors.push(`servidor http: ${e?.message ?? e}`));
  game.server.listen(0, '127.0.0.1', () => process.send({ type: 'pronto', port: game.server.address().port }));
  process.on('message', (m) => {
    if (m?.type !== 'medir') return;
    let read = closedRead;
    let written = closedWritten;
    for (const s of sockets) {
      read += s.bytesRead;
      written += s.bytesWritten;
    }
    const mem = process.memoryUsage();
    process.send({ type: 'medida', at: performance.now(), cpu: process.cpuUsage(), rss: mem.rss, heap: mem.heapUsed, read, written, connections: game.rooms.connections, errors: errors.splice(0) });
  });
  process.on('disconnect', () => process.exit(0));
}

/** Sobe o servidor no processo filho. Devolve { url, measure(), stop() }. */
function startServerChild() {
  return new Promise((resolve, reject) => {
    const child = fork(SCRIPT, [CHILD_FLAG], { stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
    let stderr = '';
    child.stderr.on('data', (d) => (stderr += d));
    let pending = null;
    child.on('message', (m) => {
      if (m?.type === 'pronto') {
        resolve({
          url: `ws://127.0.0.1:${m.port}/ws`,
          measure: () =>
            new Promise((done) => {
              pending = done;
              child.send({ type: 'medir' });
            }),
          stop: () =>
            new Promise((done) => {
              if (child.exitCode !== null) return done();
              child.once('exit', () => done());
              child.kill();
            }),
          exited: () => (child.exitCode !== null ? `o servidor parou (código ${child.exitCode}) ${stderr.trim()}` : null),
        });
      } else if (m?.type === 'medida' && pending) {
        const done = pending;
        pending = null;
        done(m);
      }
    });
    child.once('error', reject);
    child.once('exit', (code) => reject(new Error(`o servidor não subiu (código ${code}) ${stderr.trim()}`)));
  });
}

// ---------------------------------------------------------------------------------------------
// Jogador falso.

/**
 * Um jogador falso conectado em `url`. Conta bytes e mensagens; chama onProblem(texto) em erro ou
 * desconexão inesperada.
 */
/**
 * Caminho de ida e volta pelos blocos de Tinta UV do mapa (F4-03): o pé embaixo de cada bloco (no
 * chão, nunca abaixo de 0). Menos de dois pontos: sem caminho.
 */
export function uvRoute(map) {
  const pts = uvBoxes(map).map((b) => ({ x: (b.min.x + b.max.x) / 2, y: Math.max(0, b.min.y), z: (b.min.z + b.max.z) / 2 }));
  if (pts.length < 2) return [];
  return pts.concat(pts.slice(1, -1).reverse());
}

/**
 * Posição e velocidade de quem corre pelo caminho fechado `route`, `dist` metros depois do começo, a
 * `speed` m/s.
 */
export function routeAt(route, dist, speed) {
  const segs = route.map((a, i) => {
    const b = route[(i + 1) % route.length];
    return { a, b, len: Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) };
  }).filter((s) => s.len > 1e-6);
  const total = segs.reduce((sum, s) => sum + s.len, 0);
  let d = total > 0 ? ((dist % total) + total) % total : 0;
  for (const s of segs) {
    if (d <= s.len) {
      const k = d / s.len;
      const dir = { x: (s.b.x - s.a.x) / s.len, y: (s.b.y - s.a.y) / s.len, z: (s.b.z - s.a.z) / s.len };
      return {
        pos: { x: s.a.x + (s.b.x - s.a.x) * k, y: s.a.y + (s.b.y - s.a.y) * k, z: s.a.z + (s.b.z - s.a.z) * k },
        vel: { x: dir.x * speed, y: dir.y * speed, z: dir.z * speed },
      };
    }
    d -= s.len;
  }
  return { pos: { ...route[0] }, vel: { x: 0, y: 0, z: 0 } };
}

function createFakeClient({ url, index, room, mapId, onProblem, net = NET, weapons = WEAPONS }) {
  const map = getMap(mapId);
  const areas = targetAreas(map);
  const body = createTarget({ area: areas[index % areas.length], seed: index + 1 });
  // F4-03: corredor da Tinta UV (anda pelo caminho dos blocos em vez de andar como alvo).
  const route = index % net.LOADTEST_UV_RUNNER_EVERY === net.LOADTEST_UV_RUNNER_EVERY - 1 ? uvRoute(map) : [];
  let routeDist = index * 7; // corredores espalhados pelo caminho (m)
  const c = {
    index,
    id: null,
    joined: false,
    dead: false,
    others: [],
    msgIn: 0,
    msgOut: 0,
    shots: 0,
    invalidShots: 0,
    hitsConfirmed: 0,
    deaths: 0,
    rejected: 0,
    uvRunner: route.length > 0,
    uvIn: 0,
    rtts: [],
    socket: null,
    stopping: false,
  };
  let seq = 0;
  let acc = 0;
  let lastStep = null;
  let joinedAt = 0;
  let fire = null; // { ct0, burst } da rajada atual
  let nextShot = 0;
  let yaw = 0;
  let pitch = 0;
  const pings = [];
  let lastRtt = null;
  const timers = [];

  const ws = new WebSocket(url);
  const send = (msg) => {
    if (ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify(msg));
    c.msgOut++;
  };
  const ct = () => (performance.now() - joinedAt) / MS;

  ws.on('open', () => {
    c.socket = ws._socket;
  });
  ws.on('error', (e) => onProblem(`jogador ${index + 1}: erro de conexão (${e.message})`));
  ws.on('close', () => {
    for (const t of timers) clearInterval(t);
    if (!c.stopping) {
      c.disconnected = true;
      onProblem(`jogador ${index + 1}: desconectou sem pedir`);
    }
  });
  ws.on('message', (data) => {
    c.msgIn++;
    let m;
    try {
      m = JSON.parse(data.toString());
    } catch {
      onProblem(`jogador ${index + 1}: mensagem quebrada do servidor`);
      return;
    }
    switch (m.t) {
      case MSG.HELLO:
        send({ t: MSG.JOIN, room, name: `Carga ${index + 1}`, map: mapId });
        break;
      case MSG.WELCOME:
        c.id = m.id;
        c.joined = true;
        joinedAt = performance.now();
        lastStep = joinedAt;
        timers.push(setInterval(tick, MS / net.CLIENT_SEND_RATE));
        timers.push(setInterval(ping, net.PING_INTERVAL * MS));
        break;
      case MSG.SNAPSHOT: {
        const s = decodeSnapshot(m, net);
        if (!s) {
          onProblem(`jogador ${index + 1}: snapshot com defeito`);
          break;
        }
        c.others = s.players;
        if (s.rejected !== undefined) c.rejected = s.rejected;
        break;
      }
      case MSG.DAMAGE:
        if (m.r === 'a') c.hitsConfirmed++;
        break;
      case MSG.DEATH:
        if (m.id === c.id) {
          c.dead = true;
          c.deaths++;
          fire = null;
        }
        break;
      case MSG.RESPAWN:
        if (m.id === c.id) {
          c.dead = false;
          Object.assign(body, createPlayer({ x: m.p[0] / net.POS_SCALE, y: m.p[1] / net.POS_SCALE, z: m.p[2] / net.POS_SCALE }));
          fire = null;
        }
        break;
      case MSG.UV:
      case MSG.UV_LIT:
        c.uvIn++;
        break;
      case MSG.PONG: {
        const sentAt = pings.shift();
        if (sentAt !== undefined) {
          lastRtt = performance.now() - sentAt;
          c.rtts.push(lastRtt);
        }
        break;
      }
      case MSG.ERROR:
        onProblem(`jogador ${index + 1}: o servidor recusou (${m.code})`);
        break;
      default:
        break;
    }
  });

  function ping() {
    pings.push(performance.now());
    const msg = { t: MSG.PING };
    if (lastRtt !== null) msg.ms = Math.round(lastRtt);
    send(msg);
  }

  /** Mira no jogador vivo mais perto (o que o snapshot mostra). */
  function aimAtNearest(eye) {
    let best = null;
    let bestD = Infinity;
    for (const o of c.others) {
      if (o.dead) continue;
      const d = Math.hypot(o.pos.x - body.pos.x, o.pos.y - body.pos.y, o.pos.z - body.pos.z);
      if (d < bestD) {
        bestD = d;
        best = o;
      }
    }
    if (!best) return null;
    const box = playerBox(best, { player: PLAYER });
    const dx = best.pos.x - eye.x;
    const dy = best.pos.y + box.height / 2 - eye.y;
    const dz = best.pos.z - eye.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    pitch = Math.asin(dy / len);
    yaw = Math.atan2(-dx, -dz);
    return best;
  }

  /** Um tiro da rajada: acha o acerto com o mesmo raio do jogo e manda o pedido. */
  function shoot(burst, invalid) {
    const eye = { x: body.pos.x, y: body.pos.y + PLAYER.EYE_HEIGHT, z: body.pos.z };
    aimAtNearest(eye);
    const dir = aimDir(yaw, pitch);
    const targets = c.others.filter((o) => !o.dead).map((o) => ({ ...playerBox(o, { player: PLAYER }), id: o.id }));
    const ray = castRay(eye, dir, weapons.RIFLE_RANGE, { map, targets });
    const hits = ray.kind === 'target' ? [{ targetId: ray.target.id, part: ray.part, dist: ray.dist }] : [];
    // Pedido inválido de propósito: a origem longe de onde o jogador está (o servidor recusa).
    const origin = invalid ? { x: eye.x, y: eye.y + net.MAP_HEADROOM * 2, z: eye.z } : eye;
    send(encodeHit({ weapon: 'rifle', ct: ct(), origin, yaw, pitch, speed: Math.hypot(body.vel.x, body.vel.z), burst, hits }, net));
  }

  function tick() {
    const now = performance.now();
    const r = advance(acc, (now - lastStep) / MS, PHYSICS.FIXED_DT, PHYSICS.MAX_ACCUMULATOR);
    lastStep = now;
    acc = r.acc;
    if (!c.dead && route.length) {
      routeDist += r.steps * PHYSICS.FIXED_DT * net.LOADTEST_UV_SPEED;
      const at = routeAt(route, routeDist, net.LOADTEST_UV_SPEED);
      body.pos = at.pos;
      body.vel = at.vel;
      body.onGround = true;
    } else if (!c.dead) for (let i = 0; i < r.steps; i++) stepTarget(body, map, PHYSICS.FIXED_DT);
    send(encodeState(playerState(body, { yaw, pitch, weaponId: 'rifle', dead: c.dead }), ++seq, net));
    if (c.dead) return;
    const t = ct();
    // Tiros seguintes da rajada do Rifle.
    if (fire && fire.burst < weapons.RIFLE_BURST_SHOTS && t >= fire.ct0 + fire.burst * weapons.RIFLE_BURST_SPACING) {
      fire.burst++;
      shoot(fire.burst, false);
    }
    // Disparo novo na cadência da arma, se tem alguém vivo na sala.
    if (t >= nextShot && c.others.some((o) => !o.dead)) {
      c.shots++;
      const invalid = c.shots % net.LOADTEST_INVALID_SHOT_EVERY === 0;
      if (invalid) c.invalidShots++;
      fire = invalid ? null : { ct0: t, burst: 1 };
      nextShot = t + weapons.RIFLE_BURST_INTERVAL;
      shoot(1, invalid);
    }
  }

  c.bytes = () => ({ read: c.socket?.bytesRead ?? 0, written: c.socket?.bytesWritten ?? 0 });
  c.close = () =>
    new Promise((done) => {
      c.stopping = true;
      for (const t of timers) clearInterval(t);
      if (ws.readyState === WebSocket.CLOSED) return done();
      ws.once('close', () => done());
      ws.close();
    });
  return c;
}

// ---------------------------------------------------------------------------------------------
// Teste.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Roda o teste de carga e devolve o resumo (números em KB/s, %, MB, ms).
 * @param {{ players?: number, seconds?: number, url?: string|null, room?: string, interval?: number,
 *   log?: (line: string) => void }} [opts]
 */
export async function runLoadTest({ players = NET.MAX_PLAYERS_PER_ROOM, seconds = NET.LOADTEST_TIME * 60, url = null, room = NET.LOADTEST_ROOM, interval = NET.LOADTEST_REPORT_INTERVAL, log = () => {}, net = NET } = {}) {
  const errors = [];
  const onProblem = (text) => errors.push(text);
  const server = url ? null : await startServerChild();
  const target = url ?? server.url;
  const clients = [];
  try {
    for (let i = 0; i < players; i++) clients.push(createFakeClient({ url: target, index: i, room, mapId: net.LOADTEST_MAP, onProblem, net }));
    const deadline = performance.now() + net.LOADTEST_CONNECT_TIMEOUT * MS;
    while (clients.some((c) => !c.joined) && performance.now() < deadline && errors.length === 0) await sleep(50);
    const joined = clients.filter((c) => c.joined).length;
    log(`${joined} de ${players} jogadores falsos na sala "${room}" em ${target}`);

    const intervalS = Math.min(interval, seconds);
    const rows = [];
    let prevClient = clients.map((c) => c.bytes());
    let prevMsgs = clients.reduce((s, c) => s + c.msgIn + c.msgOut, 0);
    let prevServer = server ? await server.measure() : null;
    const firstServer = prevServer;
    const firstClient = prevClient;
    const startedAt = performance.now();
    let prevAt = startedAt;
    const endAt = startedAt + seconds * MS;
    while (performance.now() < endAt) {
      await sleep(Math.min(intervalS * MS, endAt - performance.now()));
      const at = performance.now();
      const dt = (at - prevAt) / MS;
      const cur = clients.map((c) => c.bytes());
      const per = cur.map((b, i) => ({ out: (b.written - prevClient[i].written) / KB / dt, in: (b.read - prevClient[i].read) / KB / dt }));
      const msgs = clients.reduce((s, c) => s + c.msgIn + c.msgOut, 0);
      const row = { t: round1((at - startedAt) / MS), perMax: Math.max(...per.map((p) => p.in + p.out)), perAvg: per.reduce((s, p) => s + p.in + p.out, 0) / per.length, msgsPerSec: (msgs - prevMsgs) / dt };
      if (server) {
        const m = await server.measure();
        errors.push(...m.errors);
        const cpuUs = m.cpu.user - prevServer.cpu.user + (m.cpu.system - prevServer.cpu.system);
        row.cpu = (cpuUs / US / ((m.at - prevServer.at) / MS)) * 100;
        row.rss = m.rss / MB;
        row.heap = m.heap / MB;
        row.serverKBs = (m.read - prevServer.read + (m.written - prevServer.written)) / KB / ((m.at - prevServer.at) / MS);
        prevServer = m;
      }
      rows.push(row);
      log(
        `[${row.t.toFixed(0)} s] banda por jogador: média ${row.perAvg.toFixed(1)} KB/s, maior ${row.perMax.toFixed(1)} KB/s; ${row.msgsPerSec.toFixed(0)} mensagens/s` +
          (server ? `; servidor: processador ${row.cpu.toFixed(1)}%, memória ${row.rss.toFixed(0)} MB` : '') +
          (errors.length ? `; ${errors.length} problemas` : ''),
      );
      prevClient = cur;
      prevMsgs = msgs;
      prevAt = at;
      const stopped = server?.exited();
      if (stopped) {
        errors.push(stopped);
        break;
      }
    }
    const total = (performance.now() - startedAt) / MS;
    const last = clients.map((c) => c.bytes());
    const perClient = last.map((b, i) => ({ out: (b.written - firstClient[i].written) / KB / total, in: (b.read - firstClient[i].read) / KB / total }));
    const rtts = clients.flatMap((c) => c.rtts);
    const summary = {
      players,
      joined,
      seconds: round1(total),
      perPlayer: {
        inAvg: round1(perClient.reduce((s, p) => s + p.in, 0) / players),
        outAvg: round1(perClient.reduce((s, p) => s + p.out, 0) / players),
        avg: round1(perClient.reduce((s, p) => s + p.in + p.out, 0) / players),
        worstAvg: round1(Math.max(...perClient.map((p) => p.in + p.out))),
        peak: round1(Math.max(0, ...rows.map((r) => r.perMax))),
      },
      allPlayersKBs: round1(perClient.reduce((s, p) => s + p.in + p.out, 0)),
      msgsPerSec: round1(rows.length ? rows.reduce((s, r) => s + r.msgsPerSec, 0) / rows.length : 0),
      pingMs: { avg: round1(rtts.length ? rtts.reduce((s, v) => s + v, 0) / rtts.length : 0), max: round1(Math.max(0, ...rtts)) },
      shots: clients.reduce((s, c) => s + c.shots, 0),
      invalidShots: clients.reduce((s, c) => s + c.invalidShots, 0),
      hitsConfirmed: clients.reduce((s, c) => s + c.hitsConfirmed, 0),
      deaths: clients.reduce((s, c) => s + c.deaths, 0),
      rejected: clients.reduce((s, c) => s + c.rejected, 0),
      uvRunners: clients.filter((c) => c.uvRunner).length,
      uvMessages: clients.reduce((s, c) => s + c.uvIn, 0),
      disconnects: clients.filter((c) => c.disconnected).length,
      errors,
      rows,
      server: null,
    };
    if (server && rows.length) {
      const cpuUs = prevServer.cpu.user - firstServer.cpu.user + (prevServer.cpu.system - firstServer.cpu.system);
      const spanS = (prevServer.at - firstServer.at) / MS;
      summary.server = {
        cpuAvg: round1((cpuUs / US / spanS) * 100),
        cpuPeak: round1(Math.max(...rows.map((r) => r.cpu))),
        rssMax: round1(Math.max(...rows.map((r) => r.rss))),
        rssEnd: round1(rows[rows.length - 1].rss),
        heapMax: round1(Math.max(...rows.map((r) => r.heap))),
        totalKBs: round1((prevServer.read - firstServer.read + (prevServer.written - firstServer.written)) / KB / spanS),
      };
    }
    return summary;
  } finally {
    await Promise.all(clients.map((c) => c.close()));
    if (server) await server.stop();
  }
}

/** Resumo em português para a tela e para colar no PR. */
export function formatSummary(s, verdict, budget = NET.BANDWIDTH_BUDGET) {
  const p = s.perPlayer;
  const lines = [
    '',
    '===== Teste de carga LUZ NEGRA =====',
    `Jogadores falsos: ${s.joined} de ${s.players}, por ${(s.seconds / 60).toFixed(1)} min (${s.seconds} s)`,
    `Banda por jogador (enviada + recebida): média ${p.avg} KB/s (recebe ${p.inAvg}, envia ${p.outAvg}); jogador que mais usou ${p.worstAvg} KB/s; pico ${p.peak} KB/s (maior medida parcial). Orçamento: ${budget} KB/s`,
    `Banda de todos os jogadores juntos: ${s.allPlayersKBs} KB/s`,
  ];
  if (s.server) {
    lines.push(`Servidor: processador médio ${s.server.cpuAvg}% de um núcleo (pico ${s.server.cpuPeak}%); memória ${s.server.rssEnd} MB no fim (maior ${s.server.rssMax} MB); banda total do servidor ${s.server.totalKBs} KB/s`);
  } else {
    lines.push('Servidor: processador e memória não medidos (servidor remoto, --url)');
  }
  lines.push(
    `Mensagens por segundo (todas, nos dois sentidos): ${s.msgsPerSec}`,
    `Ping: média ${s.pingMs.avg} ms, maior ${s.pingMs.max} ms`,
    `Disparos: ${s.shots} (${s.invalidShots} inválidos de propósito); acertos confirmados ${s.hitsConfirmed}; mortes ${s.deaths}; pedidos recusados pelo servidor ${s.rejected}`,
    `Tinta UV (F4-03): ${s.uvRunners ?? 0} jogadores falsos correndo pelos blocos; ${s.uvMessages ?? 0} mensagens de Tinta UV recebidas (todos somados)`,
    `Desconexões inesperadas: ${s.disconnects}; erros: ${s.errors.length}`,
    verdict.ok ? 'RESULTADO: PASSOU' : `RESULTADO: FALHOU (${verdict.problems.join('; ')})`,
  );
  return lines.join('\n');
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  console.log(`Teste de carga: ${opts.players} jogadores por ${round1(opts.seconds / 60)} min. Medida a cada ${NET.LOADTEST_REPORT_INTERVAL} s.`);
  const summary = await runLoadTest({ ...opts, log: (l) => console.log(l) });
  const verdict = judge(summary);
  console.log(formatSummary(summary, verdict));
  process.exitCode = verdict.ok ? 0 : 1;
}

if (process.argv.includes(CHILD_FLAG)) {
  childMain();
} else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error('O teste de carga quebrou:', e);
    process.exitCode = 1;
  });
}
