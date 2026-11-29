// F3-03: movimento suave dos outros jogadores (shared/net/interpolation.js e a fila por jogador
// do cliente). Horas em segundos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NET, MOVE } from '../shared/constants.js';
import { createStateBuffer, pushState, sampleState, lerpAngle, createServerClock } from '../shared/net/interpolation.js';
import { encodeEntry, encodeSnapshot, decodeSnapshot, encodeState } from '../shared/net/snapshot.js';
import { MSG } from '../shared/net/protocol.js';
import { startServer } from '../server/app.js';
import { createRemoteInterpolation, createNetClient } from '../src/net/client.js';

const TICK = 1 / NET.TICK_RATE;
const DEG = Math.PI / 180;
const near = (a, b, msg, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a} deveria ser ${b}`);

/** Estado de exemplo (metros, m/s, radianos). */
function st(over = {}) {
  return {
    pos: { x: 0, y: 0, z: 0 },
    vel: { x: 0, y: 0, z: 0 },
    yaw: 0,
    pitch: 0,
    weapon: 'rifle',
    onGround: true,
    low: false,
    wallrun: false,
    dead: false,
    ...over,
  };
}

test('valores provisórios da ficha', () => {
  assert.equal(NET.INTERP_DELAY, 0.1);
  assert.equal(NET.EXTRAPOLATE_MAX, 0.25);
  assert.equal(NET.SNAP_DISTANCE, 8);
  // Um passo do jogo a toda velocidade (45 m/s em 50 ms) fica longe de contar como teleporte.
  assert.ok(MOVE.MAX_SPEED * TICK * 2 < NET.SNAP_DISTANCE);
});

test('no meio de dois estados devolve a média', () => {
  const b = createStateBuffer();
  pushState(b, 10, st({ pos: { x: 0, y: 1, z: 0 }, vel: { x: 40, y: 0, z: 0 }, pitch: 0.2 }));
  pushState(b, 10 + TICK, st({ pos: { x: 2, y: 2, z: -1 }, vel: { x: 44, y: 2, z: 0 }, pitch: 0.4 }));
  const s = sampleState(b, 10 + TICK / 2);
  near(s.pos.x, 1, 'x');
  near(s.pos.y, 1.5, 'y');
  near(s.pos.z, -0.5, 'z');
  near(s.vel.x, 42, 'vel x');
  near(s.pitch, 0.3, 'giro vertical');
  // Um quarto do caminho.
  near(sampleState(b, 10 + TICK / 4).pos.x, 0.5, 'um quarto');
  // Nos próprios estados, o próprio estado.
  near(sampleState(b, 10).pos.x, 0, 'no primeiro');
});

test('marcas (agachado, parede, arma) vêm do estado mais perto, sem mistura', () => {
  const b = createStateBuffer();
  pushState(b, 0, st({ low: false, wallrun: false, weapon: 'rifle' }));
  pushState(b, TICK, st({ pos: { x: 1, y: 0, z: 0 }, low: true, wallrun: true, weapon: 'spray' }));
  assert.equal(sampleState(b, TICK * 0.3).low, false);
  assert.equal(sampleState(b, TICK * 0.7).low, true);
  assert.equal(sampleState(b, TICK * 0.7).wallrun, true);
  assert.equal(sampleState(b, TICK * 0.7).weapon, 'spray');
});

test('giro de 350 graus para 10 graus passa por 0, não por 180', () => {
  const from = 350 * DEG - 2 * Math.PI; // o jogo manda o giro entre -180 e 180 graus: -10
  const to = 10 * DEG;
  near(lerpAngle(from, to, 0.5), 0, 'meio do giro', 1e-9);
  near(lerpAngle(from, to, 0.25), -5 * DEG, 'um quarto do giro', 1e-9);
  // Mesmo se os dois chegarem como 350 e 10 (sem dar a volta).
  near(lerpAngle(350 * DEG, 10 * DEG, 0.5), 0, 'sem dar a volta', 1e-9);
  // Ao contrário também, e cruzando o 180: 170 para -170 passa por 180.
  near(Math.abs(lerpAngle(170 * DEG, -170 * DEG, 0.5)), Math.PI, 'pelo 180', 1e-9);
  // Pela fila.
  const b = createStateBuffer();
  pushState(b, 0, st({ yaw: from }));
  pushState(b, TICK, st({ yaw: to }));
  near(sampleState(b, TICK / 2).yaw, 0, 'na fila', 1e-9);
});

test('sem estado novo continua pela última velocidade até o limite e depois para', () => {
  const b = createStateBuffer();
  pushState(b, 0, st({ pos: { x: -2, y: 0, z: 0 }, vel: { x: 20, y: 0, z: 0 } }));
  pushState(b, TICK, st({ pos: { x: -1, y: 0, z: 0 }, vel: { x: 20, y: 0, z: -4 } }));
  // 0,1 s depois do último: andou 0,1 * velocidade.
  const s1 = sampleState(b, TICK + 0.1);
  near(s1.pos.x, -1 + 2, 'x após 0,1 s', 1e-9);
  near(s1.pos.z, -0.4, 'z após 0,1 s', 1e-9);
  // No limite e muito depois: parado onde chegou (NET.EXTRAPOLATE_MAX de caminho, nada mais).
  const atLimit = -1 + 20 * NET.EXTRAPOLATE_MAX;
  near(sampleState(b, TICK + NET.EXTRAPOLATE_MAX).pos.x, atLimit, 'no limite', 1e-9);
  near(sampleState(b, TICK + NET.EXTRAPOLATE_MAX + 0.5).pos.x, atLimit, 'depois do limite', 1e-9);
  near(sampleState(b, TICK + 30).pos.x, atLimit, 'muito depois', 1e-9);
  // Morto não anda.
  const d = createStateBuffer();
  pushState(d, 0, st({ vel: { x: 20, y: 0, z: 0 }, dead: true }));
  near(sampleState(d, 0.2).pos.x, 0, 'morto parado');
});

test('distância grande (teleporte) pula direto, sem misturar', () => {
  const b = createStateBuffer();
  const far = NET.SNAP_DISTANCE + 1;
  pushState(b, 0, st({ pos: { x: 0, y: 0, z: 0 } }));
  pushState(b, TICK, st({ pos: { x: far, y: 0, z: 0 } }));
  // Antes da hora do segundo: no primeiro ponto (nada no meio do caminho).
  near(sampleState(b, TICK * 0.25).pos.x, 0, 'um quarto');
  near(sampleState(b, TICK * 0.9).pos.x, 0, 'quase lá');
  // Na hora do segundo: já lá.
  near(sampleState(b, TICK).pos.x, far, 'na hora do segundo');
  // Logo abaixo do limite ainda mistura.
  const m = createStateBuffer();
  const ok = NET.SNAP_DISTANCE - 0.5;
  pushState(m, 0, st({ pos: { x: 0, y: 0, z: 0 } }));
  pushState(m, TICK, st({ pos: { x: 0, y: 0, z: ok } }));
  near(sampleState(m, TICK / 2).pos.z, ok / 2, 'abaixo do limite');
  // Renascer de verdade: morto num lugar, vivo no ponto de nascimento longe.
  const r = createStateBuffer();
  pushState(r, 0, st({ pos: { x: 30, y: -40, z: 0 }, dead: true }));
  pushState(r, TICK, st({ pos: { x: -20, y: 1, z: 5 } }));
  const mid = sampleState(r, TICK / 2);
  assert.deepEqual(mid.pos, { x: 30, y: -40, z: 0 });
  assert.equal(mid.dead, true);
});

test('a fila não cresce sem fim: estados mais velhos que 1 s saem', () => {
  assert.equal(NET.INTERP_BUFFER_TIME, 1);
  const b = createStateBuffer();
  for (let i = 0; i < 20 * 60; i++) pushState(b, i * TICK, st({ pos: { x: i * 0.1, y: 0, z: 0 } }));
  const newest = b[b.length - 1].time;
  assert.ok(b.length <= NET.TICK_RATE * NET.INTERP_BUFFER_TIME + 1, `fila com ${b.length} estados`);
  assert.ok(b.every((e) => e.time >= newest - NET.INTERP_BUFFER_TIME - 1e-9), 'nenhum estado com mais de 1 s');
  // Mesmo com estados raros, o mais novo sempre fica.
  const r = createStateBuffer();
  pushState(r, 0, st());
  pushState(r, 5, st());
  assert.equal(r.length, 1);
  assert.equal(r[0].time, 5);
});

test('estado fora de ordem ou repetido é descartado', () => {
  const b = createStateBuffer();
  assert.equal(pushState(b, 1, st()), true);
  assert.equal(pushState(b, 1, st()), false);
  assert.equal(pushState(b, 0.5, st()), false);
  assert.equal(b.length, 1);
  assert.equal(sampleState(createStateBuffer(), 1), null);
});

test('relógio: a hora de desenho é 100 ms antes da hora do servidor', () => {
  const clock = createServerClock();
  assert.equal(clock.renderTime(5), null); // antes do primeiro snapshot
  // Servidor 1000 s à frente do navegador, mensagem instantânea.
  clock.onSnapshot(1000, 0);
  near(clock.serverNow(0), 1000, 'servidor agora');
  near(clock.renderTime(0), 1000 - 0.1, 'desenho 100 ms atrás');
  near(clock.renderTime(0.5), 1000.5 - NET.INTERP_DELAY, 'meio segundo depois');
  // Com ping de 60 ms, metade é somada (a mensagem levou 30 ms para chegar).
  clock.onPong(1, 1.06);
  near(clock.serverNow(2), 1002.03, 'com metade do ping', 1e-9);
});

test('relógio: uma mensagem atrasada não faz o desenho saltar', () => {
  const clock = createServerClock();
  clock.onSnapshot(1000, 0);
  const before = clock.serverNow(1);
  // Snapshot chega 80 ms atrasado: a estimativa anda só NET.CLOCK_SMOOTHING do caminho.
  clock.onSnapshot(1000.05, 0.13);
  const after = clock.serverNow(1);
  near(before - after, 0.08 * NET.CLOCK_SMOOTHING, 'andou só um pouco', 1e-9);
  assert.ok(before - after < 0.01, 'menos de 10 ms');
  // E a hora de desenho não volta para trás.
  const clock2 = createServerClock();
  clock2.onSnapshot(1000, 0);
  const t1 = clock2.renderTime(1);
  for (let i = 0; i < 5; i++) clock2.onSnapshot(1000 + i * TICK, 0.3 + i * TICK); // rede piorou 300 ms
  assert.ok(clock2.renderTime(1) >= t1, 'não volta');
  // Diferença enorme (servidor reiniciou): troca de uma vez.
  clock2.onSnapshot(5, 2);
  near(clock2.renderTime(2), 5 - NET.INTERP_DELAY, 'ressincroniza', 1e-9);
});

test('jogador correndo a 45 m/s com 20 estados por segundo anda liso, 100 ms no passado', () => {
  const remote = createRemoteInterpolation();
  const speed = MOVE.MAX_SPEED;
  // Servidor manda 20 snapshots por segundo; cada um chega 20 ms depois (relógio local = servidor - 500 s).
  const posAt = (t) => speed * (t - 1000);
  for (let i = 0; i <= 40; i++) {
    const serverT = 1000 + i * TICK;
    const entry = encodeEntry('p2', st({ pos: { x: posAt(serverT), y: 0, z: 0 }, vel: { x: speed, y: 0, z: 0 } }));
    remote.onSnapshot(decodeSnapshot(encodeSnapshot(serverT * 1000, [entry])), serverT - 500 + 0.02);
  }
  // Quadros a 144 por segundo entre os dois últimos snapshots: cada quadro anda o mesmo tanto
  // (sem pulo de 2 m) e a posição é a de 100 ms atrás.
  const local0 = 1000 + 40 * TICK - 500 + 0.02;
  let prev = null;
  for (let f = 0; f < 7; f++) {
    const local = local0 + f / 144;
    const [p] = remote.sample(local);
    assert.equal(p.id, 'p2');
    const renderT = remote.clock.renderTime(local);
    near(renderT, local + 500 - 0.02 - NET.INTERP_DELAY, 'hora de desenho', 1e-6);
    near(p.pos.x, posAt(renderT), `quadro ${f} na posição de 100 ms atrás`, 0.02);
    if (prev !== null) near(p.pos.x - prev, speed / 144, `passo do quadro ${f}`, 0.02);
    prev = p.pos.x;
  }
  // Sem interpolação o passo entre quadros seria 0 ou 2,25 m.
  assert.ok(speed * TICK > 2);
});

test('quem sai da sala some da lista', () => {
  const remote = createRemoteInterpolation();
  const e = (id) => encodeEntry(id, st());
  remote.onSnapshot(decodeSnapshot(encodeSnapshot(1000, [e('p2'), e('p3')])), 0);
  remote.onSnapshot(decodeSnapshot(encodeSnapshot(1050, [e('p2')])), 0.05);
  assert.deepEqual(remote.sample(0.2).map((p) => p.id), ['p2']);
  remote.clear();
  assert.deepEqual(remote.sample(0.3), []);
});

test('o último outro jogador que sai some sem esperar snapshot (o servidor para de mandar)', () => {
  const remote = createRemoteInterpolation();
  const e = (id) => encodeEntry(id, st());
  remote.onSnapshot(decodeSnapshot(encodeSnapshot(1000, [e('p2')])), 0);
  remote.onSnapshot(decodeSnapshot(encodeSnapshot(1050, [e('p2')])), 0.05);
  assert.deepEqual(remote.sample(0.2).map((p) => p.id), ['p2']);
  // p2 saiu: chega só o playerLeft, e nenhum snapshot depois (sobrou 1 jogador na sala).
  remote.remove('p2');
  assert.deepEqual(remote.sample(0.3), [], 'o boneco de quem saiu não pode ficar na cena');
  assert.deepEqual(remote.sample(5), []);
});

test('integração: no cliente do jogo, o boneco do último outro jogador some quando ele sai', async (t) => {
  if (typeof globalThis.WebSocket !== 'function') return t.skip('Node sem WebSocket embutido');
  const srv = await startServer({ port: 0, host: '127.0.0.1' });
  const client = createNetClient({ room: 'saida', name: 'A', url: `ws://127.0.0.1:${srv.port}/ws` });
  const waitUntil = (pred, what, ms = 3000) =>
    new Promise((resolve, reject) => {
      const t0 = Date.now();
      const iv = setInterval(() => {
        if (pred()) {
          clearInterval(iv);
          resolve();
        } else if (Date.now() - t0 > ms) {
          clearInterval(iv);
          reject(new Error(`não aconteceu: ${what}`));
        }
      }, 10);
    });
  const b = new globalThis.WebSocket(`ws://127.0.0.1:${srv.port}/ws`);
  let seq = 0;
  let sender = null;
  try {
    await waitUntil(() => client.state.view.room === 'saida', 'A entrar na sala');
    if (b.readyState !== globalThis.WebSocket.OPEN) await new Promise((r) => b.addEventListener('open', r, { once: true }));
    b.send(JSON.stringify({ t: MSG.JOIN, room: 'saida', name: 'B' }));
    sender = setInterval(() => b.send(JSON.stringify(encodeState(st({ pos: { x: 1, y: 0, z: 1 } }), ++seq))), 50);
    await waitUntil(() => client.others().length === 1, 'A ver o boneco do B');
    clearInterval(sender);
    b.close();
    await waitUntil(() => client.state.view.players.length === 1, 'o B sair da lista da sala');
    assert.deepEqual(client.others(), [], 'o boneco do B ficou na cena depois que ele saiu');
  } finally {
    clearInterval(sender);
    client.close();
    await srv.close();
  }
});
