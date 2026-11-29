// F4-07: ferramenta de posicionamento da Tinta UV (formato, validação, lista, ?ver-uv=1, exemplos).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PHYSICS } from '../shared/constants.js';
import { box, validateMap, uvBoxes, BOX_TYPES as T } from '../shared/maps/format.js';
import { createUvPaint, lightAllUv } from '../shared/uv/paint.js';
import { MAPS } from '../shared/maps/index.js';
import { treino, TREINO_UV as U } from '../shared/maps/treino.js';
import { sandbox, SANDBOX_UV, OUTER_WALL_HEIGHT } from '../shared/maps/sandbox.js';
import { createPlayer, stepPlayer, emptyInput } from '../shared/physics/player.js';
import { createMapMeshes } from '../src/world/mapRenderer.js';
import { searchEscapes } from './helpers/escape-search.js';

const DT = PHYSICS.FIXED_DT;
/** Cópia para jogar com toda a Tinta UV apagada (estado de shared/uv/paint.js, F4-02). */
const withUvOff = (m) => createUvPaint(m).map;
/** Cópia para jogar com toda a Tinta UV acesa. */
const withUvLit = (m) => {
  const s = createUvPaint(m);
  lightAllUv(s);
  return s.map;
};
const floor = box(0, -0.5, 0, 40, 1, 40);
const mapWith = (boxes, spawns = [{ x: 0, y: 0, z: 10, yaw: 0 }]) => ({ id: 't', name: 'teste', boxes: [floor, ...boxes], spawns });

test('mapas atuais continuam válidos (com os blocos de Tinta UV novos)', () => {
  for (const m of Object.values(MAPS)) assert.deepEqual(validateMap(m).errors, [], m.id);
});

test('bloco de Tinta UV de tamanho zero em qualquer eixo é recusado; com tamanho positivo é aceito', () => {
  assert.equal(validateMap(mapWith([box(5, 1, 0, 2, 2, 2, T.UV)])).ok, true);
  for (const size of [[0, 2, 2], [2, 0, 2], [2, 2, 0]]) {
    const r = validateMap(mapWith([box(5, 1, 0, ...size, T.UV)]));
    assert.equal(r.ok, false, `tamanho ${size}`);
  }
});

test('nascimento em cima de bloco de Tinta UV é recusado (quem nasce não pode depender de bloco apagado)', () => {
  const uv = box(0, 1, 0, 4, 2, 4, T.UV); // topo em y = 2
  const r = validateMap(mapWith([uv], [{ x: 0, y: 2, z: 0, yaw: 0 }]));
  assert.equal(r.ok, false);
  assert.match(r.errors.join(), /nascimento 0: em cima da Tinta UV/);
  // logo acima (um pouco no ar) também conta
  assert.equal(validateMap(mapWith([uv], [{ x: 0, y: 2.3, z: 0, yaw: 0 }])).ok, false);
  // na beira, com só parte do corpo sobre o bloco, também
  assert.equal(validateMap(mapWith([uv], [{ x: 2.2, y: 2, z: 0, yaw: 0 }])).ok, false);
  // dentro do bloco: recusado
  assert.equal(validateMap(mapWith([uv], [{ x: 0, y: 0, z: 0, yaw: 0 }])).ok, false);
});

test('nascimento perto da Tinta UV, mas sem depender dela, é aceito', () => {
  const uv = box(0, 1, 0, 4, 2, 4, T.UV);
  assert.equal(validateMap(mapWith([uv], [{ x: 5, y: 0, z: 0, yaw: 0 }])).ok, true, 'no chão ao lado');
  // em cima de um bloco comum do mesmo tamanho: aceito (a regra é só da Tinta UV)
  assert.equal(validateMap(mapWith([box(0, 1, 0, 4, 2, 4)], [{ x: 0, y: 2, z: 0, yaw: 0 }])).ok, true);
  // numa plataforma comum bem acima de um bloco de Tinta UV: aceito
  const high = box(0, 5.5, 0, 4, 1, 4);
  assert.equal(validateMap(mapWith([uv, high], [{ x: 0, y: 6, z: 0, yaw: 0 }])).ok, true);
});

test('o campo active (aceso ou apagado) no arquivo do mapa é recusado', () => {
  for (const active of [true, false]) {
    const r = validateMap(mapWith([box(5, 1, 0, 2, 2, 2, T.UV, { active })]));
    assert.equal(r.ok, false, `active: ${active}`);
    assert.match(r.errors.join(), /caixa 1: o campo active/);
  }
});

test('uvBoxes lista só os blocos de Tinta UV, na ordem do mapa', () => {
  const a = box(5, 1, 0, 2, 2, 2, T.UV);
  const b = box(-5, 1, 0, 2, 2, 2, T.UV);
  const m = mapWith([a, box(0, 1, 5, 1, 2, 1, T.WALLRUN), b, box(0, 0.1, -5, 2, 0.2, 2, T.PAD)]);
  assert.deepEqual(uvBoxes(m), [a, b]);
  assert.deepEqual(uvBoxes(mapWith([box(5, 1, 0, 2, 2, 2)])), []);
  assert.deepEqual(uvBoxes(null), []);
  for (const m2 of [treino, sandbox]) assert.ok(uvBoxes(m2).every((x) => x.type === T.UV));
});

test('treino: estação 11 com escada (rampa), plataforma e parede de Tinta UV; placa e nascimento próprios', () => {
  const uv = uvBoxes(treino);
  const top = (bx) => bx.max.y;
  assert.equal(uv.length, U.stairs.count + 2, 'degraus + plataforma + parede');
  const platform = uv.find((bx) => bx.min.x === U.platform.minX && bx.max.z === U.platform.maxZ);
  assert.ok(platform && top(platform) === U.platform.top, 'plataforma');
  const wall = uv.find((bx) => bx.max.y === U.wall.height && bx.max.x - bx.min.x === 0.5);
  assert.ok(wall, 'parede');
  const steps = uv.filter((bx) => bx !== platform && bx !== wall);
  assert.equal(Math.max(...steps.map(top)), U.platform.top, 'a escada chega ao topo da plataforma');
  assert.equal(treino.signs[10].title, '11 · Tinta UV');
  assert.equal(treino.spawns.length, 11);
  assert.ok(uvBoxes(sandbox).length >= 2);
  assert.deepEqual(uvBoxes(sandbox), [...SANDBOX_UV]);
});

test('estado da Tinta UV (createUvPaint): cópia para jogar com toda a Tinta UV apagada; o arquivo do mapa não muda', () => {
  const off = withUvOff(treino);
  assert.equal(off.id, treino.id);
  assert.equal(uvBoxes(off).length, uvBoxes(treino).length);
  assert.ok(uvBoxes(off).every((bx) => bx.active === false));
  assert.ok(off.boxes.filter((bx) => bx.type !== T.UV).every((bx) => !('active' in bx)));
  assert.ok(uvBoxes(treino).every((bx) => !('active' in bx)), 'o arquivo continua sem active');
  assert.deepEqual(validateMap(treino).errors, []);
});

test('física de verdade: na plataforma de Tinta UV apagada o jogador cai, também no mapa direto do arquivo (sem estado); acesa ela segura', () => {
  const pl = U.platform;
  const start = { x: U.x, y: pl.top, z: (pl.minZ + pl.maxZ) / 2, yaw: 0 };
  const run = (m) => {
    const p = createPlayer(start);
    for (let i = 0; i < 0.5 / DT; i++) stepPlayer(p, emptyInput(), m, DT);
    return p.pos.y;
  };
  assert.ok(run(treino) < pl.top - 0.5, 'sem estado (mapa cru): apagada é o padrão, atravessa');
  assert.ok(run(withUvOff(treino)) < pl.top - 0.5, 'apagada: atravessa');
  assert.ok(Math.abs(run(withUvLit(treino)) - pl.top) < 1e-6, 'acesa: segura');
});

test('?ver-uv=1: sem ele a Tinta UV não é desenhada; com ele, só contorno roxo fraco (#5b1cff)', () => {
  const uvParts = (g) => g.children.filter((c) => c.userData.boxType === T.UV);
  assert.equal(uvParts(createMapMeshes(withUvOff(treino))).length, 0);
  const shown = uvParts(createMapMeshes(withUvOff(treino), { showUv: true }));
  assert.equal(shown.length, uvBoxes(treino).length);
  for (const c of shown) {
    assert.equal(c.isLineSegments, true, 'só contorno, sem bloco cheio');
    assert.equal(c.material.color.getHex(), 0x5b1cff);
    assert.ok(c.material.transparent && c.material.opacity < 1, 'fraco');
  }
  // os outros blocos continuam desenhados
  assert.ok(createMapMeshes(withUvOff(treino)).children.some((c) => c.userData.boxType === T.SOLID));
});

test('treino: da estação de Tinta UV nada sai do mapa, com os blocos acesos (sólidos) ou apagados', () => {
  const starts = [
    { x: treino.spawns[10].x, y: 0, z: treino.spawns[10].z },
    { x: U.x, y: U.platform.top, z: (U.platform.minZ + U.platform.maxZ) / 2 },
    { x: U.x, y: U.landing.top, z: (U.landing.minZ + U.landing.maxZ) / 2 },
    { x: 88.6, y: 0, z: -82 }, // junto da parede de Tinta UV
  ];
  for (const m of [withUvLit(treino), withUvOff(treino)]) {
    const r = searchEscapes(m, starts, 100);
    assert.deepEqual(r.escapes, [], `saiu em ${r.escapes.length} de ${r.tries}`);
    assert.ok(r.maxHeight < 20 - 3, `altura máxima ${r.maxHeight.toFixed(2)} m, bem abaixo das paredes (20 m)`);
  }
});

test('sandbox: dos blocos de Tinta UV nada sai do mapa, acesos ou apagados', () => {
  const starts = [
    { x: 11.4, y: 0, z: 2 }, // junto da parede de Tinta UV
    { x: 5, y: 1.5, z: 4 }, // em cima da plataforma solta
    { x: -12, y: 3.5, z: -4 }, // em cima da ponte alta
  ];
  for (const m of [withUvLit(sandbox), withUvOff(sandbox)]) {
    const r = searchEscapes(m, starts, 29);
    assert.deepEqual(r.escapes, [], `saiu em ${r.escapes.length} de ${r.tries}`);
    assert.ok(r.maxHeight < OUTER_WALL_HEIGHT - 3, `altura máxima ${r.maxHeight.toFixed(2)} m`);
  }
});
