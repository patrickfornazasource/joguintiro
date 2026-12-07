// Entrada do deslize vindo do ar (pedido do dono, F5): apertar ou segurar agachar no ar já desliza
// no primeiro passo no chão, sem soltar e apertar de novo, e o pouso não come a velocidade.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PHYSICS, MOVE, PLAYER, VIEW } from '../shared/constants.js';
import { box } from '../shared/maps/format.js';
import { createPlayer, stepPlayer, emptyInput } from '../shared/physics/player.js';
import { crouchEyeStep } from '../src/player/localPlayer.js';

const DT = PHYSICS.FIXED_DT;
const floorMap = { id: 't', name: 't', boxes: [box(0, -0.5, 0, 4000, 1, 4000)], spawns: [] };
const input = (over = {}) => ({ ...emptyInput(), ...over });
const speedOf = (p) => Math.hypot(p.vel.x, p.vel.z);
const has = (p, type) => p.events.some((e) => e.type === type);
const W = { moveZ: 1, yaw: 0 };

/**
 * Cai de `height` m andando a `speed` m/s em -z. `air(i, stepsLeft)` dá a entrada no ar (stepsLeft:
 * passos que faltam até tocar o chão, calculado antes). Devolve o jogador já apoiado (onGround) e a
 * velocidade logo antes do primeiro passo no chão.
 */
function fall(speed, air, height = 2) {
  // Quantos passos até tocar o chão, com a mesma queda (a física horizontal não muda a vertical).
  const probe = createPlayer({ x: 0, y: height, z: 0 });
  probe.vel.z = -speed;
  let n = 0;
  while (!probe.onGround && n < 1000) { stepPlayer(probe, input(W), floorMap, DT); n++; }
  const p = createPlayer({ x: 0, y: height, z: 0 });
  p.vel.z = -speed;
  for (let i = 0; i < n; i++) stepPlayer(p, input({ ...W, ...air(i, n - i) }), floorMap, DT);
  assert.ok(p.onGround, 'tocou o chão');
  return { p, before: speedOf(p), steps: n };
}

test('segurando agachar no ar: desliza no primeiro passo no chão, sem soltar e apertar de novo', () => {
  const { p } = fall(12, (i) => ({ crouch: true, crouchPressed: i === 0 }));
  stepPlayer(p, input({ ...W, crouch: true }), floorMap, DT); // primeiro passo no chão
  assert.ok(has(p, 'slideStart'), 'evento slideStart no pouso');
  assert.equal(p.state, 'slide');
  assert.equal(p.height, PLAYER.CROUCH_HEIGHT);
});

test('aperto curto pouco antes do chão (dentro de SLIDE_BUFFER) e soltou: desliza no pouso', () => {
  const pressAt = Math.round(0.1 / DT); // 0,1 s antes do chão
  const { p } = fall(12, (i, left) => ({ crouch: left === pressAt, crouchPressed: left === pressAt }));
  stepPlayer(p, input(W), floorMap, DT); // tecla já solta no pouso
  assert.ok(has(p, 'slideStart'));
  assert.equal(p.state, 'slide');
  // Soltar a tecla continua terminando o deslize no passo seguinte (regra de sempre).
  stepPlayer(p, input(W), floorMap, DT);
  assert.notEqual(p.state, 'slide');
});

test('aperto cedo demais (antes de SLIDE_BUFFER) e soltou: pousa normal, sem deslize', () => {
  const pressAt = Math.round((MOVE.SLIDE_BUFFER + 0.1) / DT);
  const { p, steps } = fall(12, (i, left) => ({ crouch: left === pressAt, crouchPressed: left === pressAt }), 4);
  assert.ok(steps > pressAt, 'a queda é longa o bastante para o teste');
  stepPlayer(p, input(W), floorMap, DT);
  assert.ok(!has(p, 'slideStart'));
  assert.equal(p.state, 'ground');
});

test('velocidade preservada no pouso: o passo do pouso deslizando não perde nada (sem atrito)', () => {
  for (const speed of [8, 12, 16]) {
    const { p, before } = fall(speed, (i) => ({ crouch: true, crouchPressed: i === 0 }));
    stepPlayer(p, input({ ...W, crouch: true }), floorMap, DT);
    const after = speedOf(p);
    assert.ok(after >= before - 1e-9, `${speed} m/s: antes ${before}, depois ${after}`);
    // E o ganho é o pedaço gradual do impulso, nunca um salto.
    assert.ok(after - before <= (MOVE.SLIDE_BOOST / MOVE.SLIDE_BOOST_TIME) * DT + 1e-9, `ganho ${after - before}`);
    // Nada de quique: segue no chão, sem velocidade para cima.
    assert.ok(p.onGround);
    assert.ok(p.vel.y <= 0);
  }
});

test('comparação: pousar sem agachar freia com o atrito do chão; deslizando, não', () => {
  const plain = fall(12, () => ({}));
  stepPlayer(plain.p, input(W), floorMap, DT);
  const slid = fall(12, (i) => ({ crouch: true, crouchPressed: i === 0 }));
  stepPlayer(slid.p, input({ ...W, crouch: true }), floorMap, DT);
  assert.ok(speedOf(plain.p) < plain.before - 0.5, `chão: ${plain.before} para ${speedOf(plain.p)}`);
  assert.ok(speedOf(slid.p) > speedOf(plain.p) + 0.5);
});

test('aperto no ar abaixo de SLIDE_MIN_SPEED: só agacha no pouso (não desliza)', () => {
  const { p } = fall(MOVE.SLIDE_MIN_SPEED - 1, (i) => ({ crouch: true, crouchPressed: i === 0 }));
  stepPlayer(p, input({ ...W, crouch: true }), floorMap, DT);
  assert.ok(!has(p, 'slideStart'));
  assert.equal(p.state, 'crouch');
});

test('pulo antecipado vence: apertar pulo e segurar agachar no pouso pula (slide hop), sem deslize', () => {
  const left1 = 2;
  const { p } = fall(12, (i, left) => ({ crouch: true, crouchPressed: i === 0, jump: left === left1, jumpPressed: left === left1 }));
  stepPlayer(p, input({ ...W, crouch: true }), floorMap, DT);
  assert.ok(has(p, 'jump'));
  assert.ok(!has(p, 'slideStart'));
});

test('impulso vindo do ar continua gradual e respeita a espera entre impulsos', () => {
  const { p, before } = fall(12, (i) => ({ crouch: true, crouchPressed: i === 0 }));
  let peak = 0;
  for (let i = 0; i < (MOVE.SLIDE_BOOST_TIME + 0.05) / DT; i++) {
    stepPlayer(p, input({ ...W, crouch: true }), floorMap, DT);
    peak = Math.max(peak, speedOf(p));
  }
  assert.ok(peak < before + MOVE.SLIDE_BOOST, `pico ${peak}`);
  // O impulso todo entra em SLIDE_BOOST_TIME, menos o atrito baixo do deslize nesse tempo.
  const friction = 1 - (1 - MOVE.SLIDE_FRICTION * DT) ** (MOVE.SLIDE_BOOST_TIME / DT);
  assert.ok(peak > before + MOVE.SLIDE_BOOST - friction * (before + MOVE.SLIDE_BOOST) - 0.05, `pico ${peak}`);
});

test('slide hop e pouso segurando agachar dentro de SLIDE_BOOST_COOLDOWN: volta a deslizar sem impulso novo', () => {
  const { p } = fall(12, (i) => ({ crouch: true, crouchPressed: i === 0 }));
  stepPlayer(p, input({ ...W, crouch: true }), floorMap, DT); // pouso: desliza com impulso
  let t = DT;
  stepPlayer(p, input({ ...W, crouch: true, jump: true, jumpPressed: true }), floorMap, DT); // pulo do deslize
  t += DT;
  while (!p.onGround && t < 2) { stepPlayer(p, input({ ...W, crouch: true }), floorMap, DT); t += DT; }
  assert.ok(t < MOVE.SLIDE_BOOST_COOLDOWN, `pousou em ${t} s, dentro da espera`);
  assert.equal(p.slideBoostLeft, 0, 'o resto do impulso acabou no ar');
  stepPlayer(p, input({ ...W, crouch: true }), floorMap, DT);
  assert.equal(p.state, 'slide');
  assert.equal(p.slideBoostLeft, 0, 'sem impulso novo dentro da espera');
});

test('agachar no ar continua sem efeito no ar (sem slam): a queda é a mesma', () => {
  const a = fall(12, () => ({}), 4).p;
  const b = fall(12, (i) => ({ crouch: true, crouchPressed: i === 0 }), 4).p;
  assert.equal(a.pos.y, b.pos.y);
  assert.equal(a.vel.x, b.vel.x);
  assert.equal(a.vel.z, b.vel.z);
});

test('câmera ao entrar no deslize: mola sem tranco no primeiro quadro e sem passar do alvo', () => {
  const dt = 1 / 60;
  const from = PLAYER.EYE_HEIGHT;
  const to = PLAYER.CROUCH_EYE_HEIGHT;
  let s = { h: from, v: 0 };
  s = crouchEyeStep(s.h, s.v, to, dt);
  const firstDrop = from - s.h;
  const oldFirstDrop = (from - to) * (1 - Math.exp(-12 * dt)); // a descida exponencial antiga
  assert.ok(firstDrop < oldFirstDrop / 2, `primeiro quadro: ${firstDrop} (antes ${oldFirstDrop})`);
  let t = dt;
  let low = s.h;
  while (t < 1) { s = crouchEyeStep(s.h, s.v, to, dt); t += dt; low = Math.min(low, s.h); if (t < 0.3 && from - s.h >= 0.9 * (from - to)) break; }
  assert.ok(t <= 0.3, `90% da descida em ${t.toFixed(3)} s`);
  for (let i = 0; i < 120; i++) { s = crouchEyeStep(s.h, s.v, to, dt); low = Math.min(low, s.h); }
  assert.ok(low >= to - 1e-6, `não passa do alvo: ${low}`);
  assert.equal(s.h, to);
  assert.ok(VIEW.CROUCH_SMOOTH_RATE > 0);
});
