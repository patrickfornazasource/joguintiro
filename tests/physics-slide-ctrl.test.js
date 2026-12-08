// Pedido do dono (F5): "Se eu estiver segurando CTRL, quero que o personagem já deslize ao tocar no
// chão." Um teste para cada caso do diagnóstico (a até e), mais a tecla Ctrl na leitura do teclado.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PHYSICS, MOVE } from '../shared/constants.js';
import { box } from '../shared/maps/format.js';
import { createPlayer, stepPlayer, emptyInput } from '../shared/physics/player.js';
import { createInputState } from '../src/core/input.js';

const DT = PHYSICS.FIXED_DT;
const input = (over = {}) => ({ ...emptyInput(), ...over });
const W = { moveZ: 1, yaw: 0 };
const speedOf = (p) => Math.hypot(p.vel.x, p.vel.z);
// Chão alto (y = 0) até z = -20 e chão baixo depois (y = -drop): borda para cair andando em -z.
const ledgeMap = (drop) => ({ id: 'b', name: 'b', spawns: [], boxes: [box(0, -0.5, 10, 200, 1, 60), box(0, -0.5 - drop, -70, 200, 1, 100)] });

/** Põe no chão em (0, 0, z) com velocidade `v` em -z e roda `inp(i, p)` até `seconds`; devolve os estados. */
function run(map, { z = -15, v = 0, seconds = 2, inp }) {
  const p = createPlayer({ x: 0, y: 0, z });
  for (let i = 0; i < 10; i++) stepPlayer(p, input(), map, DT);
  p.vel = { x: 0, y: 0, z: -v };
  const states = [];
  for (let i = 0; i < seconds / DT; i++) {
    stepPlayer(p, input({ ...W, ...inp(i, p) }), map, DT);
    states.push(p.state);
  }
  return { p, states };
}

/** Estados logo depois do primeiro pouso (primeiro passo no chão depois de estar no ar). */
function afterLanding(states, n = 3) {
  const i = states.findIndex((s, k) => k > 0 && states[k - 1] === 'air' && s !== 'air');
  assert.ok(i > 0, 'houve pouso');
  return states.slice(i, i + 1 + n);
}

test('(a) andando agachado com Ctrl e caindo de uma borda (4,5 m/s, antes só agachava): desliza ao pousar', () => {
  const { states } = run(ledgeMap(1.2), { v: 0, inp: () => ({ crouch: true, crouchPressed: false }) });
  // Primeiro passo no chão: ainda o da colisão; no seguinte, já desliza.
  assert.ok(afterLanding(states).includes('slide'), afterLanding(states).join(','));
});

test('(a) parado segurando Ctrl e caindo reto: só agacha (sem deslize parado)', () => {
  const p = createPlayer({ x: 0, y: 3, z: 0 });
  for (let i = 0; i < 2 / DT; i++) stepPlayer(p, input({ crouch: true, crouchPressed: i === 0 }), ledgeMap(0), DT);
  assert.equal(p.state, 'crouch');
});

test('(b) pouso depois de pulo duplo segurando Ctrl: desliza', () => {
  const { states } = run(ledgeMap(0), { v: 8, seconds: 2.5, inp: (i) => ({ jump: i === 5 || i === 50, jumpPressed: i === 5 || i === 50, crouch: i >= 60, crouchPressed: i === 60 }) });
  assert.ok(afterLanding(states).includes('slide'), afterLanding(states).join(','));
});

test('(b) deslizando e descendo um degrau tão baixo que fica 1 passo no ar: o deslize continua', () => {
  // Acha um degrau que dá exatamente 1 passo no ar a 12 m/s.
  for (const drop of [0.001, 0.002, 0.004, 0.006]) {
    const { states, p } = run(ledgeMap(drop), { v: 12, seconds: 0.8, inp: (i) => ({ crouch: true, crouchPressed: i === 0 }) });
    const air = states.filter((s) => s === 'air').length;
    if (air !== 1) continue;
    const i = states.indexOf('air');
    assert.equal(states[i + 2], 'slide', `degrau ${drop} m: ${states.slice(i - 1, i + 4).join(',')}`);
    assert.ok(speedOf(p) > 10);
    return;
  }
  assert.fail('nenhum degrau deu 1 passo no ar');
});

test('(b) quem acabou de nascer no chão segurando Ctrl não "pousa" deslizando', () => {
  const p = createPlayer({ x: 0, y: 0, z: 0 });
  p.vel = { x: 0, y: 0, z: -8 };
  for (let i = 0; i < 3; i++) stepPlayer(p, input({ ...W, crouch: true }), ledgeMap(0), DT);
  assert.notEqual(p.state, 'slide');
});

test('(c) teclado: Ctrl (esquerdo ou direito) e C são a mesma ação, segurar Ctrl antes ou depois do W', () => {
  for (const ctrl of ['ControlLeft', 'ControlRight']) {
    const s = createInputState();
    s.press('KeyW');
    s.press(ctrl);
    assert.ok(s.isDown('crouch') && s.pressed('crouch') && s.isDown('forward'));
    s.endStep();
    assert.ok(s.isDown('crouch') && !s.pressed('crouch'), 'segurado, sem novo aperto');
    s.press('KeyC'); // C junto não conta como aperto novo
    assert.ok(!s.pressed('crouch'));
    s.release(ctrl);
    assert.ok(s.isDown('crouch'), 'C ainda segura');
    s.release('KeyC');
    assert.ok(!s.isDown('crouch'));
  }
});

test('(d) Espaço segurado junto com Ctrl segurado: o pouso desliza (antes pulava de novo sem parar)', () => {
  const { states } = run(ledgeMap(0), { v: 8, inp: (i) => ({ jump: i >= 5, jumpPressed: i === 5, crouch: i >= 30, crouchPressed: i === 30 }) });
  assert.ok(afterLanding(states).includes('slide'), afterLanding(states).join(','));
});

test('(d) um aperto novo de Espaço no pouso ainda pula (pulo do deslize), mesmo segurando Ctrl', () => {
  const { states } = run(ledgeMap(0), { v: 8, inp: (i, p) => {
    const j = i === 5 || (!p.onGround && p.vel.y < 0 && p.pos.y < 0.1);
    return { jump: j, jumpPressed: j, crouch: i >= 30, crouchPressed: i === 30 };
  } });
  assert.equal(afterLanding(states, 2).includes('slide'), false);
});

test('(d) Espaço segurado sem Ctrl: bunny hop de sempre, pula de novo ao pousar', () => {
  const { states } = run(ledgeMap(0), { v: 8, inp: (i) => ({ jump: i >= 5, jumpPressed: i === 5 }) });
  const i = states.findIndex((s, k) => k > 10 && states[k - 1] === 'air' && s !== 'air');
  assert.equal(states[i + 1], 'air', 'pulou de novo');
});

test('(e) deslize lento vindo do ar não acaba no mesmo passo: dura SLIDE_AIR_MIN_TIME e vira agachado', () => {
  const { states } = run(ledgeMap(1.2), { v: 0, seconds: 3, inp: () => ({ crouch: true }) });
  const first = states.indexOf('slide');
  assert.ok(first > 0);
  let n = 0;
  while (states[first + n] === 'slide') n++;
  assert.ok(n * DT >= MOVE.SLIDE_AIR_MIN_TIME - DT, `deslizou ${n * DT} s`);
  assert.equal(states[first + n], 'crouch', 'depois, agachado');
  assert.equal(states[states.length - 1], 'crouch');
});

test('entrada pelo chão continua igual: apertar Ctrl correndo abaixo de SLIDE_MIN_SPEED só agacha', () => {
  const { p } = run(ledgeMap(0), { v: MOVE.SLIDE_MIN_SPEED - 1, seconds: 0.1, inp: (i) => ({ crouch: true, crouchPressed: i === 0 }) });
  assert.equal(p.state, 'crouch');
});
