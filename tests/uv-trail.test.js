// Rastro de pichação (F4-05): regra em shared/uv/trail.js e desenho em src/world/paintTrail.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { UV, PLAYER, PLAYER_COLORS, NET } from '../shared/constants.js';
import { createPaintTrail, stepPaintTrail, markFade, trailColorOf, localTrailSample, remoteTrailSample, clearPaintTrail } from '../shared/uv/trail.js';
import { createPaintTrailLayer, trailPaintColor } from '../src/world/paintTrail.js';
import { TRAIL_VIEW } from '../src/config/paintTrail.js';
import { box, BOX_TYPES as T } from '../shared/maps/format.js';
import { createPlayer } from '../shared/physics/player.js';

const DT = 1 / 120;
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);
const alive = (trail) => trail.marks.filter((m) => m.alive);

/** Corre em linha reta em +x a `speed` m/s por `seconds` segundos, no chão (ou como em `extra`). */
function run(trail, speed, seconds, extra = { onGround: true }, start = { x: 0, y: 0, z: 0 }) {
  const pos = { ...start };
  const s = { pos, vel: { x: speed, y: 0, z: 0 }, ...extra };
  let made = 0;
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    pos.x += speed * DT;
    made += stepPaintTrail(trail, s, DT);
  }
  return made;
}

test('rastro: números do grupo UV fazem sentido', () => {
  for (const k of ['TRAIL_MIN_SPEED', 'TRAIL_SPACING', 'TRAIL_TIME', 'TRAIL_MAX_MARKS']) {
    assert.ok(Number.isFinite(UV[k]) && UV[k] > 0, `${k} positivo`);
  }
  assert.ok(Number.isInteger(UV.TRAIL_MAX_MARKS));
  // Sugestões provisórias da ficha (o dono pode trocar): a partir de 15 m/s, some em 8 s.
  assert.equal(UV.TRAIL_MIN_SPEED, 15);
  assert.equal(UV.TRAIL_TIME, 8);
});

test('rastro: abaixo da velocidade limite não sai marca', () => {
  const trail = createPaintTrail();
  assert.equal(run(trail, 8, 2), 0); // andando
  assert.equal(run(trail, UV.TRAIL_MIN_SPEED - 0.01, 2), 0); // logo abaixo
  assert.equal(trail.count, 0);
  // Cair rápido não conta: a velocidade é a horizontal.
  const s = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: -40, z: 0 }, onGround: true };
  assert.equal(stepPaintTrail(trail, s, DT), 0);
});

test('rastro: acima do limite sai uma marca a cada TRAIL_SPACING metros, no chão', () => {
  const trail = createPaintTrail();
  const speed = 20;
  const seconds = 1;
  const made = run(trail, speed, seconds);
  const meters = speed * seconds;
  // Uma na hora em que passa do limite e depois uma a cada TRAIL_SPACING.
  assert.equal(made, 1 + Math.floor(meters / UV.TRAIL_SPACING - 1e-9));
  const xs = alive(trail).map((m) => m.x).sort((a, b) => a - b);
  for (let i = 1; i < xs.length; i++) near(xs[i] - xs[i - 1], UV.TRAIL_SPACING);
  for (const m of alive(trail)) {
    assert.deepEqual([m.nx, m.ny, m.nz], [0, 1, 0], 'deitada no chão');
    near(m.y, 0);
    assert.deepEqual([m.dx, m.dy, m.dz], [1, 0, 0], 'esticada na direção da corrida');
  }
});

test('rastro: num passo longo (quadro atrasado) não abre buraco', () => {
  const trail = createPaintTrail();
  const s = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 20, y: 0, z: 0 }, onGround: true };
  stepPaintTrail(trail, s, DT);
  s.pos.x = 3.5;
  assert.equal(stepPaintTrail(trail, s, 0.1), 3); // marcas em 1, 2 e 3 m
  assert.deepEqual(alive(trail).map((m) => m.x).sort((a, b) => a - b), [0, 1, 2, 3]);
});

test('rastro: no ar não sai marca, e ao voltar ao chão a marca sai na hora', () => {
  const trail = createPaintTrail();
  assert.equal(run(trail, 25, 1, { onGround: false }), 0);
  assert.equal(trail.count, 0);
  assert.equal(run(trail, 25, DT, { onGround: true }, { x: 30, y: 0, z: 0 }), 1);
  // Morto também não deixa rastro.
  assert.equal(run(trail, 25, 1, { onGround: true, dead: true }, { x: 50, y: 0, z: 0 }), 0);
});

test('rastro: correndo na parede a marca fica na parede, à altura do meio do corpo', () => {
  const trail = createPaintTrail();
  const wall = { x: -1, y: 0, z: 0 }; // parede em +x do jogador, normal saindo da parede para -x
  const s = { pos: { x: 0, y: 3, z: 0 }, vel: { x: 0, y: 0, z: 18 }, onGround: false, wallNormal: wall, height: PLAYER.HEIGHT };
  assert.equal(stepPaintTrail(trail, s, DT), 1);
  const [m] = alive(trail);
  assert.deepEqual([m.nx, m.ny, m.nz], [-1, 0, 0]);
  near(m.x, PLAYER.RADIUS); // encostada na parede, não no meio do corpo
  near(m.y, 3 + PLAYER.HEIGHT / 2);
  assert.deepEqual([m.dx, m.dy, m.dz], [0, 0, 1]);
  // Trocar de superfície (parede para chão) solta a marca na hora, sem esperar o espaçamento.
  s.wallNormal = null;
  s.onGround = true;
  s.pos.z += 0.1;
  assert.equal(stepPaintTrail(trail, s, DT), 1);
});

test('rastro: as marcas somem depois de TRAIL_TIME e vão esmaecendo até lá', () => {
  const trail = createPaintTrail();
  run(trail, 20, 0.5);
  const n = trail.count;
  assert.ok(n > 0);
  const first = trail.marks[0];
  near(markFade(first), 1 - first.age / UV.TRAIL_TIME);
  // Parado: só envelhece.
  const still = { pos: { x: 100, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, onGround: true };
  stepPaintTrail(trail, still, UV.TRAIL_TIME / 2);
  assert.equal(trail.count, n, 'na metade do tempo ainda estão lá');
  assert.ok(markFade(first) < 0.5 && markFade(first) > 0, 'mais fracas');
  stepPaintTrail(trail, still, UV.TRAIL_TIME / 2);
  assert.equal(trail.count, 0, 'depois de TRAIL_TIME sumiram');
  assert.equal(markFade(first), 0);
});

test('rastro: no máximo TRAIL_MAX_MARKS por jogador, a mais velha sai primeiro', () => {
  const trail = createPaintTrail();
  const total = UV.TRAIL_MAX_MARKS + 30;
  const speed = 30;
  run(trail, speed, (total * UV.TRAIL_SPACING) / speed);
  assert.ok(trail.made >= total);
  assert.equal(trail.count, UV.TRAIL_MAX_MARKS);
  assert.equal(trail.marks.length, UV.TRAIL_MAX_MARKS, 'conjunto fixo, sem crescer');
  // As que ficaram são as mais novas: a mais velha viva é a de número made - TRAIL_MAX_MARKS.
  const seqs = alive(trail).map((m) => m.seq);
  assert.equal(Math.min(...seqs), trail.made - UV.TRAIL_MAX_MARKS);
});

test('rastro: a cor é a do jogador', () => {
  for (let i = 0; i < PLAYER_COLORS.length; i++) {
    assert.equal(trailColorOf(i), PLAYER_COLORS[i]);
    assert.equal(createPaintTrail(trailColorOf(i)).color, PLAYER_COLORS[i]);
  }
  assert.equal(trailColorOf(undefined), PLAYER_COLORS[0], 'sem cor (jogo sozinho): a primeira');
  const t = createPaintTrail(PLAYER_COLORS[2]);
  run(t, 20, 0.2);
  clearPaintTrail(t, PLAYER_COLORS[5]);
  assert.equal(t.count, 0);
  assert.equal(t.color, PLAYER_COLORS[5]);
});

test('rastro: amostra do jogador da física (chão e corrida na parede)', () => {
  const p = createPlayer({ x: 0, y: 0, z: 0 });
  p.onGround = true;
  const s = localTrailSample(p);
  assert.equal(s.onGround, true);
  assert.equal(s.wallNormal, null);
  p.onGround = false;
  p.wallrun = { normal: { x: 0, y: 0, z: 1 }, time: 0 };
  assert.deepEqual(localTrailSample(p, false, s).wallNormal, { x: 0, y: 0, z: 1 });
  assert.equal(localTrailSample(p, true, s).dead, true);
});

test('rastro: outros jogadores usam só o que chega da rede (a parede vem do mapa)', () => {
  // Parede em x de 1 a 2; jogador encostado no lado de -x dela.
  const map = { boxes: [box(1.5, 2, 0, 1, 4, 10, T.WALLRUN)] };
  const state = { pos: { x: 1 - PLAYER.RADIUS - 0.05, y: 1, z: 0 }, vel: { x: 0, y: 0, z: 20 }, yaw: 0, onGround: false, wallrun: true, low: false, dead: false };
  const s = remoteTrailSample(state, map);
  assert.deepEqual(s.wallNormal, { x: -1, y: 0, z: 0 });
  const trail = createPaintTrail();
  assert.equal(stepPaintTrail(trail, s, DT), 1);
  // Sem a marca de corrida na parede, no ar: sem marca.
  const air = remoteTrailSample({ ...state, wallrun: false }, map);
  assert.equal(stepPaintTrail(createPaintTrail(), air, DT), 0);
  // No chão (bandeira da rede): marca no chão.
  const ground = remoteTrailSample({ ...state, wallrun: false, onGround: true }, map);
  assert.equal(stepPaintTrail(createPaintTrail(), ground, DT), 1);
});

test('rastro (desenho): mais apagado que o jogador (hierarquia da ESTETICA.md)', () => {
  assert.ok(TRAIL_VIEW.BRIGHTNESS > 0 && TRAIL_VIEW.BRIGHTNESS < 1);
  assert.ok(TRAIL_VIEW.OPACITY > 0 && TRAIL_VIEW.OPACITY < 1);
  const player = new THREE.Color(PLAYER_COLORS[0]);
  const paint = trailPaintColor(PLAYER_COLORS[0]);
  assert.ok(paint.r < player.r && paint.b < player.b, 'cor da tinta mais fraca que a do jogador');
  assert.ok(TRAIL_VIEW.LENGTH > UV.TRAIL_SPACING, 'marcas emendam');
});

test('rastro (desenho): peças fixas, marcas aparecem e somem sem criar objetos', () => {
  const scene = new THREE.Scene();
  const layer = createPaintTrailLayer(scene);
  let before = 0;
  scene.traverse(() => before++);
  assert.equal(layer.visibleMarks, 0);
  const p = createPlayer({ x: 0, y: 0, z: 0 });
  p.onGround = true;
  p.vel.x = 22;
  for (let i = 0; i < 120; i++) {
    p.pos.x += p.vel.x * DT;
    layer.stepSelf(p, DT);
  }
  // Dois outros jogadores (estado da rede), um rápido no chão e um parado.
  const roster = [{ id: 'a', color: 3 }, { id: 'b', color: 1 }];
  const others = [
    { id: 'a', pos: { x: 0, y: 0, z: 5 }, vel: { x: 0, y: 0, z: 25 }, onGround: true, wallrun: false, low: false, dead: false },
    { id: 'b', pos: { x: 0, y: 0, z: -5 }, vel: { x: 0, y: 0, z: 0 }, onGround: true, wallrun: false, low: false, dead: false },
  ];
  for (let i = 0; i < 30; i++) {
    others[0].pos.z += 25 / 60;
    layer.syncOthers(others, roster, { boxes: [] }, 1 / 60);
  }
  layer.draw();
  assert.ok(layer.selfTrail.count >= 20);
  assert.equal(layer.visibleMarks, layer.selfTrail.count + layer.otherMarks().a);
  assert.ok(layer.otherMarks().a > 5, 'quem corre deixa rastro');
  assert.equal(layer.otherMarks().b, 0, 'quem está parado não');
  // Quem sai da sala libera o lugar (o rastro dele some).
  layer.syncOthers([others[1]], roster, { boxes: [] }, 1 / 60);
  layer.draw();
  assert.equal(layer.otherMarks().a, undefined);
  // Depois de TRAIL_TIME, tudo sumiu.
  layer.stepSelf({ ...p, vel: { x: 0, y: 0, z: 0 } }, UV.TRAIL_TIME);
  layer.draw();
  assert.equal(layer.selfTrail.count, 0);
  let after = 0;
  scene.traverse(() => after++);
  assert.equal(after, before, 'nenhum objeto novo na cena');
  // Um conjunto para mim e um para cada outro lugar da sala.
  const meshes = [];
  scene.traverse((o) => o.isInstancedMesh && meshes.push(o));
  assert.equal(meshes.length, NET.MAX_PLAYERS_PER_ROOM);
  for (const m of meshes) assert.equal(m.count, UV.TRAIL_MAX_MARKS);
});
