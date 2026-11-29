// F4-02: superfícies de Tinta UV (acender com a aura, apagar depois de UV_ACTIVE_TIME, colisão).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PHYSICS, PLAYER, UV } from '../shared/constants.js';
import { box, uvBoxes, BOX_TYPES as T } from '../shared/maps/format.js';
import { treino, TREINO_UV as U } from '../shared/maps/treino.js';
import { sandbox } from '../shared/maps/sandbox.js';
import { createPlayer, stepPlayer, emptyInput } from '../shared/physics/player.js';
import { isSolid } from '../shared/physics/collide.js';
import { castRay } from '../shared/combat/hitscan.js';
import { playerAura } from '../shared/uv/aura.js';
import { createUvPaint, stepUvPaint, resetUvPaint, lightAllUv, sphereTouchesBox, uvPaintSummary } from '../shared/uv/paint.js';
import { createUvPaintLayer } from '../src/world/uvPaint.js';
import * as THREE from 'three';

const DT = PHYSICS.FIXED_DT;
const T_ON = UV.UV_ACTIVE_TIME;
const floor = box(0, -0.5, 0, 60, 1, 60);
const mapOf = (...boxes) => ({ id: 't', name: 'teste', boxes: [floor, ...boxes], spawns: [{ x: 0, y: 0, z: 20, yaw: 0 }] });
/** Aura de alguém parado em (x, y, z) com velocidade horizontal `speed` (a regra de verdade da F4-01). */
const auraAt = (x, y, z, speed) => playerAura({ pos: { x, y, z }, vel: { x: speed, y: 0, z: 0 }, height: PLAYER.HEIGHT });
const steps = (s) => Math.round(s / DT);

// Parede de Tinta UV fina em x = 5 (de 4,75 a 5,25), 4 m de altura.
const uvWall = () => box(5, 2, 0, 0.5, 4, 10, T.UV);

test('começa tudo apagado (treino e Sandbox); o arquivo do mapa não muda', () => {
  for (const file of [treino, sandbox]) {
    const s = createUvPaint(file);
    assert.equal(s.boxes.length, uvBoxes(file).length);
    assert.ok(s.boxes.length > 0, file.id);
    assert.ok(s.boxes.every((b) => b.active === false && !isSolid(b)), 'apagados e sem colisão');
    assert.ok(s.timers.every((t) => t === 0));
    assert.deepEqual(uvBoxes(s.map), s.boxes, 'os blocos do estado são os da cópia para jogar');
    assert.ok(uvBoxes(file).every((b) => !('active' in b)), 'o arquivo continua sem active');
  }
});

test('esfera da aura contra a caixa do bloco: encosta pela distância ao ponto mais perto', () => {
  const b = box(0, 1, 0, 2, 2, 2); // de -1 a 1 em x e z, 0 a 2 em y
  assert.equal(sphereTouchesBox({ x: 0, y: 1, z: 0 }, 0.1, b), true, 'centro dentro');
  assert.equal(sphereTouchesBox({ x: 3, y: 1, z: 0 }, 2, b), true, 'na face, exato');
  assert.equal(sphereTouchesBox({ x: 3.01, y: 1, z: 0 }, 2, b), false);
  assert.equal(sphereTouchesBox({ x: 2, y: 3, z: 2 }, Math.sqrt(3) - 0.01, b), false, 'quina: distância √3');
  assert.equal(sphereTouchesBox({ x: 2, y: 3, z: 2 }, Math.sqrt(3) + 0.01, b), true);
  assert.equal(sphereTouchesBox({ x: 0, y: 1, z: 0 }, 0, b), false, 'raio 0 (sem aura) nunca encosta');
});

test('bloco na aura acende (e fica sólido); devagar, sem aura, não acende', () => {
  const s = createUvPaint(mapOf(uvWall()));
  const [b] = s.boxes;
  // Parado a 3 m da face, abaixo da velocidade limite: sem aura.
  stepUvPaint(s, [auraAt(1.75, 0, 0, UV.UV_AURA_MIN_SPEED - 0.5)], DT);
  assert.equal(b.active, false);
  // Na velocidade limite (raio 2 m) a 3 m da face: ainda longe.
  stepUvPaint(s, [auraAt(1.75, 0, 0, UV.UV_AURA_MIN_SPEED)], DT);
  assert.equal(b.active, false);
  // Rápido (raio 6 m): acende.
  const r = stepUvPaint(s, [auraAt(1.75, 0, 0, UV.UV_AURA_FULL_SPEED)], DT);
  assert.equal(b.active, true);
  assert.equal(isSolid(b), true);
  assert.deepEqual(r.lit, [0]);
  assert.equal(s.timers[0], T_ON);
});

test('fora da aura apaga depois de UV_ACTIVE_TIME (nem antes, nem depois)', () => {
  const s = createUvPaint(mapOf(uvWall()));
  const [b] = s.boxes;
  stepUvPaint(s, [auraAt(4, 0, 0, 30)], DT);
  assert.equal(b.active, true);
  const n = steps(T_ON);
  let offAt = null;
  for (let i = 1; i <= n + 5; i++) {
    const r = stepUvPaint(s, [], DT);
    if (r.off.length && offAt === null) offAt = i;
  }
  assert.equal(offAt, n, `apagou no passo ${offAt}, esperado ${n} (${T_ON} s)`);
  assert.equal(b.active, false);
  assert.equal(isSolid(b), false);
});

test('na aura o tempo recomeça: aceso enquanto alguma aura encosta, e UV_ACTIVE_TIME depois que a última sai', () => {
  const s = createUvPaint(mapOf(uvWall()));
  const [b] = s.boxes;
  const near = auraAt(4, 0, 0, 30);
  for (let i = 0; i < steps(T_ON * 2.5); i++) stepUvPaint(s, [near], DT);
  assert.equal(b.active, true, 'ficou aceso mais que UV_ACTIVE_TIME com a aura encostando');
  assert.equal(s.timers[0], T_ON);
  // Sai da aura por metade do tempo e volta: o tempo recomeça cheio.
  for (let i = 0; i < steps(T_ON / 2); i++) stepUvPaint(s, [], DT);
  assert.ok(Math.abs(s.timers[0] - T_ON / 2) < DT);
  stepUvPaint(s, [near], DT);
  assert.equal(s.timers[0], T_ON);
  for (let i = 0; i < steps(T_ON) - 1; i++) stepUvPaint(s, [], DT);
  assert.equal(b.active, true, 'ainda aceso um passo antes');
  stepUvPaint(s, [], DT);
  assert.equal(b.active, false);
});

test('aura de outro jogador (estado da rede: pos, vel, low) também acende; morto não acende', () => {
  const s = createUvPaint(mapOf(uvWall()));
  const other = { pos: { x: 3, y: 0, z: 2 }, vel: { x: 0, y: 0, z: 25 }, low: false };
  stepUvPaint(s, [auraAt(-20, 0, 0, 0), playerAura({ ...other, dead: true })], DT);
  assert.equal(s.boxes[0].active, false, 'morto: sem aura');
  stepUvPaint(s, [auraAt(-20, 0, 0, 0), playerAura(other)], DT);
  assert.equal(s.boxes[0].active, true, 'a aura do outro acendeu para mim também');
});

test('só os blocos que a aura alcança acendem; resetUvPaint apaga tudo', () => {
  const a = box(5, 2, 0, 0.5, 4, 2, T.UV);
  const far = box(-25, 2, 0, 0.5, 4, 2, T.UV);
  const s = createUvPaint(mapOf(a, far));
  stepUvPaint(s, [auraAt(3, 0, 0, 30)], DT);
  assert.deepEqual(s.boxes.map((b) => b.active), [true, false]);
  assert.deepEqual(uvPaintSummary(s, { x: 0, y: 0, z: 0 }), { lit: 1, total: 2, nearestTime: T_ON });
  resetUvPaint(s);
  assert.deepEqual(s.boxes.map((b) => b.active), [false, false]);
  assert.equal(uvPaintSummary(s, { x: 0, y: 0, z: 0 }).nearestTime, null);
});

/** Voa em +x a 20 m/s contra a parede por 0,4 s (no ar, sem o atrito do chão); devolve onde terminou. */
function runInto(map) {
  const p = createPlayer({ x: 0, y: 1, z: 0 });
  p.vel.x = 20;
  p.onGround = false;
  for (let i = 0; i < steps(0.4); i++) stepPlayer(p, emptyInput(), map, DT);
  return p;
}

test('física de verdade (stepPlayer): aceso bloqueia, apagado é atravessado', () => {
  const s = createUvPaint(mapOf(uvWall()));
  assert.ok(runInto(s.map).pos.x > 5.25, 'apagado: passou');
  lightAllUv(s);
  const p = runInto(s.map);
  assert.ok(Math.abs(p.pos.x - (4.75 - PLAYER.RADIUS)) < 1e-6, `aceso: parou na face (x = ${p.pos.x})`);
  // Mapa direto do arquivo (sem estado): apagado é o padrão.
  assert.ok(runInto(mapOf(uvWall())).pos.x > 5.25, 'sem estado: passou');
});

test('tiro passa pela Tinta UV apagada e para na acesa', () => {
  const s = createUvPaint(mapOf(uvWall()));
  const ray = (m) => castRay({ x: 0, y: 1.5, z: 0 }, { x: 1, y: 0, z: 0 }, 20, { map: m, targets: [] });
  assert.equal(ray(s.map).kind, 'none', 'apagado: o tiro passa');
  assert.equal(ray(mapOf(uvWall())).kind, 'none', 'sem estado: o tiro passa');
  lightAllUv(s);
  const r = ray(s.map);
  assert.equal(r.kind, 'box');
  assert.ok(Math.abs(r.point.x - 4.75) < 1e-6);
});

test('em cima de um bloco aceso, ao apagar a pessoa cai', () => {
  const s = createUvPaint(mapOf(box(0, 1, 0, 4, 2, 4, T.UV))); // topo em y = 2
  const p = createPlayer({ x: 0, y: 2, z: 0 });
  const aura = auraAt(6, 0, 0, 30); // alguém rápido passando perto (raio 6 m) mantém aceso
  for (let i = 0; i < steps(1); i++) {
    stepUvPaint(s, [aura], DT);
    stepPlayer(p, emptyInput(), s.map, DT);
  }
  assert.ok(p.onGround && Math.abs(p.pos.y - 2) < 1e-6, 'aceso: em pé em cima');
  for (let i = 0; i < steps(T_ON) + steps(0.5); i++) {
    stepUvPaint(s, [], DT);
    stepPlayer(p, emptyInput(), s.map, DT);
  }
  assert.equal(s.boxes[0].active, false);
  assert.ok(p.pos.y < 0.01, `apagou: caiu até o chão (y = ${p.pos.y.toFixed(2)})`);
});

test('bloco que acende com alguém dentro: a pessoa não fica presa, sai andando, e depois ele é sólido para ela', () => {
  const s = createUvPaint(mapOf(box(0, 1, 0, 4, 2, 4, T.UV))); // de -2 a 2 em x
  const p = createPlayer({ x: 0, y: 0, z: 0 });
  lightAllUv(s, 100);
  // Dentro do bloco aceso: anda para +x e sai sem ser jogado nem travado.
  for (let i = 0; i < steps(1.5); i++) stepPlayer(p, { ...emptyInput(), moveZ: 1, yaw: -Math.PI / 2 }, s.map, DT);
  assert.ok(p.pos.x > 2 + PLAYER.RADIUS, `saiu do bloco (x = ${p.pos.x.toFixed(2)})`);
  assert.ok(Math.abs(p.pos.y) < 1e-6, 'continuou no chão, não foi jogado para cima');
  // Fora dele, o bloco aceso barra: voltando para -x, para na face.
  for (let i = 0; i < steps(1.5); i++) stepPlayer(p, { ...emptyInput(), moveZ: 1, yaw: Math.PI / 2 }, s.map, DT);
  assert.ok(Math.abs(p.pos.x - (2 + PLAYER.RADIUS)) < 1e-6, `parou na face (x = ${p.pos.x.toFixed(3)})`);
});

// ---- Estação 11 do treino, com a física e a aura de verdade ----

/** Da frente da escada (estação 11), anda/corre para -z segurando W, com a Tinta UV pela aura do próprio jogador. */
function climbStation11({ speed, seconds = 1.2, paint = true }) {
  const s = createUvPaint(treino);
  const p = createPlayer({ x: U.x, y: 0, z: U.stairs.z0 + 2, yaw: 0 });
  p.vel.z = -speed;
  let maxY = 0;
  for (let i = 0; i < steps(seconds); i++) {
    if (paint) stepUvPaint(s, [playerAura(p)], DT);
    // Mantém a velocidade (como quem vem embalado), para o teste não depender do arranque.
    p.vel.z = Math.min(p.vel.z, -speed);
    stepPlayer(p, { ...emptyInput(), moveZ: 1, yaw: 0 }, s.map, DT);
    maxY = Math.max(maxY, p.pos.y);
    if (p.pos.z < U.platform.minZ + 1) break;
  }
  return { p, maxY, s };
}

test('estação 11: devagar (sem aura), a escada e a plataforma de Tinta UV apagadas são atravessadas', () => {
  const { p, maxY, s } = climbStation11({ speed: 8, seconds: 2 });
  assert.ok(s.boxes.every((b) => !b.active), 'nada acendeu');
  assert.ok(maxY < 0.01, `ficou no chão o tempo todo (subiu até ${maxY.toFixed(2)} m)`);
  assert.ok(p.pos.z < U.platform.maxZ, `passou por dentro da escada e entrou embaixo da plataforma (z = ${p.pos.z.toFixed(1)})`);
});

test('estação 11: correndo rápido, a aura acende a escada e o jogador sobe até a plataforma de Tinta UV', () => {
  const { p, maxY, s } = climbStation11({ speed: 18, seconds: 2 });
  assert.ok(s.boxes.some((b) => b.active), 'acendeu');
  assert.ok(Math.abs(maxY - U.platform.top) < 0.3, `subiu até ${maxY.toFixed(2)} m (plataforma a ${U.platform.top} m)`);
  assert.ok(p.pos.z < U.platform.maxZ && p.pos.y > U.platform.top - 0.3, 'está em cima da plataforma');
});

/**
 * Junto da parede de Tinta UV da estação 11 (face em x = 88), no ar a 18 m/s para -z (como quem
 * pulou embalado), segurando W + A (para a parede, à esquerda).
 */
function wallrunStation11({ paint }) {
  const s = createUvPaint(treino);
  const p = createPlayer({ x: 88 + PLAYER.RADIUS + 0.3, y: 1, z: U.wall.maxZ - 1, yaw: 0 });
  p.vel.z = -18;
  p.vel.x = -1;
  p.onGround = false;
  let ran = false;
  for (let i = 0; i < steps(1.5); i++) {
    if (paint) stepUvPaint(s, [playerAura(p)], DT);
    stepPlayer(p, { ...emptyInput(), moveZ: 1, moveX: -1, yaw: 0 }, s.map, DT);
    if (p.events.some((e) => e.type === 'wallrunStart')) ran = true;
  }
  return { ran, s, p };
}

test('estação 11: dá para correr na parede de Tinta UV acesa; apagada, não', () => {
  const lit = wallrunStation11({ paint: true });
  assert.ok(lit.s.boxes.some((b) => b.active && b.max.y === U.wall.height), 'a parede acendeu');
  assert.ok(lit.ran, 'correu na parede de Tinta UV');
  const off = wallrunStation11({ paint: false });
  assert.equal(off.ran, false, 'apagada: não tem parede');
  assert.ok(off.p.pos.x < 88 - PLAYER.RADIUS, `apagada: atravessou a parede (x = ${off.p.pos.x.toFixed(2)})`);
});

// ---- Desenho ----

test('desenho: bloco apagado não aparece; aceso aparece; o preparo mostra todos sem criar nada depois', () => {
  const s = createUvPaint(treino);
  const scene = new THREE.Scene();
  const layer = createUvPaintLayer(scene, s);
  layer.sync();
  assert.equal(layer.visibleCount, 0, 'tudo apagado: nada aparece');
  layer.prepare(true);
  assert.equal(layer.visibleCount, s.boxes.length, 'preparo: todos aparecem');
  layer.prepare(false);
  assert.equal(layer.visibleCount, 0);
  let objects = 0;
  scene.traverse(() => objects++);
  stepUvPaint(s, [playerAura({ pos: { x: U.x, y: 0, z: U.stairs.z0 }, vel: { x: 0, y: 0, z: -25 }, height: PLAYER.HEIGHT })], DT);
  layer.sync();
  const lit = s.boxes.filter((b) => b.active).length;
  assert.ok(lit > 0);
  assert.equal(layer.visibleCount, lit, 'aparecem só os acesos');
  let after = 0;
  scene.traverse(() => after++);
  assert.equal(after, objects, 'acender não cria objeto novo');
  const mesh = layer.group.children[0].children[0];
  assert.ok(mesh.material.emissive.getHex() > 0, 'cor UV que brilha sozinha');
});

// ---- Sala online (até a F4-03): cada jogo calcula com as auras de todos ----

test('sala de verdade com dois jogadores: o bloco que A acende correndo aparece aceso também no jogo de B (sem mensagem nova)', async () => {
  const { default: WebSocket } = await import('ws');
  const { startServer } = await import('../server/app.js');
  const { MSG } = await import('../shared/net/protocol.js');
  const { encodeState, decodeSnapshot } = await import('../shared/net/snapshot.js');
  const srv = await startServer({ port: 0, host: '127.0.0.1' });
  const open = (name) => {
    const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/ws`);
    const msgs = [];
    ws.on('message', (d) => msgs.push(JSON.parse(d.toString())));
    return { ws, msgs, name, ready: new Promise((r) => ws.once('open', r)) };
  };
  const waitFor = (c, pred, ms = 3000) => new Promise((resolve, reject) => {
    const t0 = Date.now();
    const iv = setInterval(() => {
      const m = c.msgs.find(pred);
      if (m) {
        clearInterval(iv);
        resolve(m);
      } else if (Date.now() - t0 > ms) {
        clearInterval(iv);
        reject(new Error(`${c.name}: não chegou`));
      }
    }, 10);
  });
  const state = (pos, vz) => ({ pos, vel: { x: 0, y: 0, z: vz }, yaw: 0, pitch: 0, weapon: 'rifle', onGround: true, low: false, wallrun: false, dead: false });
  // A corre a 22 m/s na frente da escada de Tinta UV; B está parado longe dela (na estação 1).
  const stA = state({ x: U.x, y: 0, z: U.stairs.z0 + 1 }, -22);
  const stB = state({ x: treino.spawns[0].x, y: 0, z: treino.spawns[0].z }, 0);
  const a = open('A');
  const b = open('B');
  try {
    await Promise.all([a.ready, b.ready]);
    a.ws.send(JSON.stringify({ t: MSG.JOIN, room: 'tinta', name: 'A', map: 'treino' }));
    const wa = await waitFor(a, (m) => m.t === MSG.WELCOME);
    assert.equal(wa.map, 'treino');
    b.ws.send(JSON.stringify({ t: MSG.JOIN, room: 'tinta', name: 'B', map: 'treino' }));
    await waitFor(b, (m) => m.t === MSG.WELCOME);
    a.ws.send(JSON.stringify(encodeState(stA, 1)));
    b.ws.send(JSON.stringify(encodeState(stB, 1)));
    const snapB = decodeSnapshot(await waitFor(b, (m) => m.t === MSG.SNAPSHOT && m.ps.some((p) => p.i === wa.id)));
    const snapA = decodeSnapshot(await waitFor(a, (m) => m.t === MSG.SNAPSHOT && m.ps.length > 0));
    // Cada jogo: a própria aura + as dos outros que vieram no snapshot (o que o main.js faz).
    const game = (self, snap) => {
      const s = createUvPaint(treino);
      stepUvPaint(s, [playerAura(self), ...snap.players.map((o) => playerAura(o))], DT);
      return s.boxes.map((x) => x.active);
    };
    const inA = game(stA, snapA);
    const inB = game(stB, snapB);
    assert.ok(inA.some(Boolean), 'no jogo de A, a escada acendeu');
    assert.deepEqual(inB, inA, 'no jogo de B, os mesmos blocos acesos');
    // Só com a própria aura (parado), B não acenderia nada: quem acendeu foi a aura de A.
    const alone = createUvPaint(treino);
    stepUvPaint(alone, [playerAura(stB)], DT);
    assert.ok(alone.boxes.every((x) => !x.active));
  } finally {
    a.ws.terminate();
    b.ws.terminate();
    await srv.close();
  }
});
