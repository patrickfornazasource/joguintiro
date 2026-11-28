// O golpe no chão (slam) e o pulo de slam foram removidos a pedido do dono (Teste humano #1, 28/11).
// Estes testes travam a remoção: agachar (C) no ar não faz nada; não sobram números nem eventos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PHYSICS, MOVE, VIEW } from '../shared/constants.js';
import { box } from '../shared/maps/format.js';
import { createPlayer, stepPlayer, emptyInput } from '../shared/physics/player.js';

const DT = PHYSICS.FIXED_DT;
const floorMap = { id: 't', name: 't', boxes: [box(0, -0.5, 0, 400, 1, 400)], spawns: [] };
const input = (over = {}) => ({ ...emptyInput(), ...over });

/** Pula correndo e, no ar, aperta ou não C. Devolve o caminho e os eventos. */
function run(crouchInAir) {
  const p = createPlayer({ x: 0, y: 0, z: 0, yaw: 0 });
  stepPlayer(p, input(), floorMap, DT);
  p.vel = { x: 0, y: 0, z: -10 };
  const trace = [];
  const events = [];
  for (let i = 0; i < 1.2 / DT; i++) {
    const press = crouchInAir && i === 20;
    stepPlayer(p, input({ moveZ: 1, yaw: 0, jump: i === 0, jumpPressed: i === 0, crouch: crouchInAir && i >= 20 && !p.onGround, crouchPressed: press }), floorMap, DT);
    trace.push(p.pos.y.toFixed(6));
    events.push(...p.events.map((e) => e.type));
  }
  return { trace: trace.join(','), events, p };
}

test('C no ar não faz nada: a queda é igual à de quem não aperta', () => {
  const plain = run(false);
  const crouched = run(true);
  assert.equal(crouched.trace, plain.trace, 'mesma altura a cada passo');
  assert.ok(!crouched.events.some((e) => e.startsWith('slam')), 'sem eventos de slam');
  assert.ok(!['slam'].includes(crouched.p.state));
});

test('não sobram números do slam (movimento, câmera) nem campos no jogador', () => {
  assert.deepEqual(Object.keys(MOVE).filter((k) => k.startsWith('SLAM')), []);
  assert.deepEqual(Object.keys(VIEW).filter((k) => k.startsWith('SLAM')), []);
  const p = createPlayer({ x: 0, y: 0, z: 0 });
  assert.deepEqual(Object.keys(p).filter((k) => k.toLowerCase().includes('slam')), []);
});

test('pular logo depois de pousar de uma queda alta é um pulo normal (sem pulo de slam)', () => {
  const p = createPlayer({ x: 0, y: 10, z: 0 });
  let i = 0;
  while (!p.onGround && i++ < 600) stepPlayer(p, input({ crouch: true, crouchPressed: i === 1 }), floorMap, DT);
  stepPlayer(p, input({ jump: true, jumpPressed: true }), floorMap, DT);
  assert.ok(Math.abs(p.vel.y - (MOVE.JUMP_SPEED - MOVE.GRAVITY * DT)) < 1e-9, `subida do pulo normal: ${p.vel.y}`);
});
