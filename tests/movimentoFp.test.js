import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { VIEWMODEL } from '../src/config/camera.js';
import { springStep, wallContact, createMovimentoFp } from '../src/world/movimentoFp.js';

const MC = VIEWMODEL.MOVIMENTO_FP;
const DT = 1 / 60;

/** Parede comprida em z = 29 (face voltada para -z), como no Sandbox. */
const WALL = { min: { x: -30, y: 0, z: 29 }, max: { x: 30, y: 20, z: 30 }, type: 'solid' };

/** Câmera do jogo correndo ao longo da parede: `side` -1 = parede à esquerda, +1 = à direita. */
function wallCamera(side) {
  const cam = new THREE.PerspectiveCamera(100, 16 / 9, 0.05, 500);
  cam.position.set(0, 2.5, 29 - 0.35);
  // Olhando para -x a parede (+z) fica à direita; para +x, à esquerda.
  cam.lookAt(side > 0 ? -10 : 10, 2.5, 29 - 0.35);
  cam.updateMatrixWorld();
  return cam;
}

function run(mv, frames, args) {
  let out;
  for (let i = 0; i < frames; i++) out = mv.update({ dt: DT, ...args });
  return out;
}

test('mola: chega ao alvo sem salto, e com amortecimento 1 não passa do ponto', () => {
  const s = { p: 0, v: 0 };
  let max = 0;
  for (let i = 0; i < 120; i++) max = Math.max(max, springStep(s, 1, 4, 1, DT));
  assert.ok(Math.abs(s.p - 1) < 1e-3, 'chega ao alvo');
  assert.ok(max <= 1 + 1e-6, 'sem passar do ponto');
  // Quadro longo (aba em segundo plano) não explode.
  const t = { p: 0, v: 0 };
  springStep(t, 1, 6, 0.5, 5);
  assert.ok(Number.isFinite(t.p) && Math.abs(t.p) < 2);
});

test('raio da palma acha a face da parede e a normal dela', () => {
  const c = { point: new THREE.Vector3(), normal: new THREE.Vector3(), dist: 0 };
  const hit = wallContact({ x: 0, y: 2, z: 28.6 }, { x: 0, y: 0, z: 1 }, [WALL], 2, c);
  assert.ok(hit);
  assert.ok(Math.abs(c.point.z - 29) < 1e-9);
  assert.deepEqual(c.normal.toArray(), [0, 0, -1]);
  assert.equal(wallContact({ x: 0, y: 2, z: 20 }, { x: 0, y: 0, z: 1 }, [WALL], 2, c), null, 'longe demais');
  // Corrimão e Tinta UV apagada não são superfície.
  assert.equal(wallContact({ x: 0, y: 2, z: 28.6 }, { x: 0, y: 0, z: 1 }, [{ ...WALL, type: 'rail' }], 2, c), null);
});

for (const side of [-1]) {
  test(`parede ${side < 0 ? 'esquerda' : 'direita'}: a mão daquele lado sai da arma e a palma encosta na parede sem atravessar`, () => {
    const mv = createMovimentoFp();
    const cam = wallCamera(side);
    const key = side < 0 ? 'left' : 'right';
    const other = side < 0 ? 'right' : 'left';
    const args = { state: 'wallrun', onGround: false, speed: 16, wallSide: side, wallNormal: { x: 0, y: 0, z: -1 }, mapBoxes: [WALL], worldCamera: cam };
    // Transição curta (0,12 a 0,2 s): a mão já chegou quase toda em 0,2 s, sem pular de pose.
    const w1 = run(mv, 1, args).overrides[key].weight;
    assert.ok(w1 < 0.2, 'não salta para a parede no primeiro quadro');
    const w12 = run(mv, 11, args).overrides[key].weight;
    assert.ok(w12 > 0.75, `mão quase na parede em 0,2 s (${w12})`);
    const out = run(mv, 30, args);
    assert.ok(out.overrides[key].weight > 0.99);
    assert.equal(out.overrides[other].weight, 0, 'a outra mão continua na arma');
    assert.equal(mv.plantedSide, side);
    // A arma vai um pouco para o outro lado e continua na tela.
    assert.ok(Math.sign(out.weapon.x) === -side && Math.abs(out.weapon.x) > 0.02 && Math.abs(out.weapon.x) < 0.06);
    // Palma no mundo: de volta do espaço da câmera da arma (corrige o FOV) para o mundo.
    const k = Math.tan(THREE.MathUtils.degToRad(VIEWMODEL.FOV) / 2) / Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
    const p = out.overrides[key].pos.clone().divideScalar(MC.WALL_DEPTH_SCALE);
    p.x /= k;
    p.y /= k;
    p.applyMatrix4(cam.matrixWorld);
    const gap = 29 - p.z;
    assert.ok(gap >= 0.01 - 1e-6 && gap <= 0.02 + MC.GLIDE_AMP + 1e-6, `palma a 1-2 cm da parede (${gap})`);
  });
}

test('parede direita (lado da arma): nenhuma mão sai da arma; a arma só inclina um pouco', () => {
  const mv = createMovimentoFp();
  const args = { state: 'wallrun', onGround: false, speed: 16, wallSide: 1, wallNormal: { x: 0, y: 0, z: -1 }, mapBoxes: [WALL], worldCamera: wallCamera(1) };
  const out = run(mv, 40, args);
  assert.equal(out.overrides.right.weight, 0);
  assert.equal(out.overrides.left.weight, 0);
  assert.equal(mv.plantedSide, 0);
  assert.ok(out.weapon.rz > 0.02 && Math.abs(out.weapon.x) < 0.03, 'inclina sem sair do lugar');
  mv.onEvent({ type: 'wallrunJump' });
  assert.equal(run(mv, 3, { ...args, state: 'air', wallSide: 0 }).overrides.right.weight, 0, 'sem empurrão da mão da arma');
});

test('pulo da parede: a palma fica no ponto e empurra; depois volta para a arma', () => {
  const mv = createMovimentoFp();
  const args = { state: 'wallrun', onGround: false, speed: 16, wallSide: -1, wallNormal: { x: 0, y: 0, z: -1 }, mapBoxes: [WALL], worldCamera: wallCamera(-1) };
  run(mv, 30, args);
  mv.onEvent({ type: 'wallrunJump' });
  const air = { state: 'air', onGround: false, speed: 16, wallSide: 0, worldCamera: args.worldCamera, mapBoxes: [WALL] };
  assert.ok(run(mv, 3, air).overrides.left.weight > 0.9, 'empurra com a palma');
  assert.ok(run(mv, 60, air).overrides.left.weight < 0.01, 'volta para a arma');
});

test('deslize: arma inclina 10 a 15 graus e baixa; a mão esquerda segue a escolha SLIDE_MAO e volta suave', () => {
  for (const modo of ['arma', 'fora']) {
    const mv = createMovimentoFp({ ...VIEWMODEL, MOVIMENTO_FP: { ...MC, SLIDE_MAO: modo } });
    const first = run(mv, 1, { state: 'slide', onGround: true, speed: 16 });
    assert.ok(first.overrides.left.weight < 0.2, 'sem salto de pose');
    const out = run(mv, 40, { state: 'slide', onGround: true, speed: 16 });
    const deg = THREE.MathUtils.radToDeg(out.weapon.rz);
    assert.ok(deg >= 9 && deg <= 16, `inclinação ${deg}°`);
    assert.ok(out.weapon.y < -0.02, 'baixa um pouco');
    assert.equal(out.overrides.right.weight, 0);
    if (modo === 'arma') assert.equal(out.overrides.left.weight, 0, 'mão esquerda continua na arma');
    else {
      const L = out.overrides.left;
      // Fora da tela por baixo: abaixo da borda inferior da câmera da arma.
      const half = Math.tan(THREE.MathUtils.degToRad(VIEWMODEL.FOV) / 2);
      assert.ok(L.weight > 0.95 && L.pos.y / -L.pos.z < -half, 'mão sai por baixo da borda');
    }
    const back = run(mv, 60, { state: 'ground', onGround: true, speed: 8 });
    assert.ok(back.overrides.left.weight < 0.01 && Math.abs(back.weapon.rz) < 0.01, 'volta suave ao sair');
  }
});

test('pouso: mergulho proporcional à queda, com mola que volta', () => {
  function dip(h) {
    const mv = createMovimentoFp();
    mv.update({ dt: DT, state: 'ground', onGround: true, playerY: 0 });
    mv.update({ dt: DT, state: 'air', onGround: false, playerY: h });
    mv.update({ dt: DT, state: 'ground', onGround: true, playerY: 0 });
    let min = 0;
    for (let i = 0; i < 30; i++) min = Math.min(min, mv.update({ dt: DT, state: 'ground', onGround: true, playerY: 0 }).weapon.y);
    const rest = run(mv, 90, { state: 'ground', onGround: true, playerY: 0 }).weapon.y;
    return { min, rest };
  }
  assert.equal(dip(0.3).min, 0, 'degrau não mergulha');
  const low = dip(2);
  const high = dip(8);
  assert.ok(low.min < -0.005 && high.min < low.min, 'cresce com a altura');
  assert.ok(high.min > -0.08, 'sem exagero');
  assert.ok(Math.abs(high.rest) < 0.002, 'volta ao lugar');
});

test('pulo e dash: puxada curta que volta; ?reduzir=1 deixa a arma parada', () => {
  const mv = createMovimentoFp();
  mv.onEvent({ type: 'jump' });
  let min = 0;
  for (let i = 0; i < 12; i++) min = Math.min(min, mv.update({ dt: DT, state: 'air', onGround: false }).weapon.y);
  assert.ok(min < -0.008, 'puxada no pulo');
  assert.ok(Math.abs(run(mv, 90, { state: 'air', onGround: false }).weapon.y) < 0.002);
  mv.onEvent({ type: 'dash', camX: 1 });
  const d = run(mv, 4, { state: 'air', onGround: false });
  assert.ok(d.weapon.x < -0.005, 'dash para a direita puxa a arma para a esquerda');

  const red = createMovimentoFp();
  red.onEvent({ type: 'jump' }, true);
  red.onEvent({ type: 'dash', camX: 1 }, true);
  const r = run(red, 10, { state: 'slide', onGround: true, speed: 16, reduced: true });
  for (const k of ['x', 'y', 'z', 'rx', 'ry', 'rz']) assert.equal(r.weapon[k], 0);
});

test('nada é alocado por quadro: as mesmas saídas a cada chamada', () => {
  const mv = createMovimentoFp();
  const a = mv.update({ dt: DT });
  const pos = a.overrides.left.pos;
  const b = run(mv, 5, { state: 'wallrun', onGround: false, speed: 16, wallSide: -1, wallNormal: { x: 0, y: 0, z: -1 }, mapBoxes: [WALL], worldCamera: wallCamera(-1) });
  assert.equal(a, b);
  assert.equal(b.overrides.left.pos, pos);
});
