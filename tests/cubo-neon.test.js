// Cubo de luz negra (F5 polimento): o cubo de teste da F0-01 ganhou acabamento, sem virar peça de jogo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNeonCube, arestasDoCubo, CUBO_NEON } from '../src/world/cuboNeon.js';
import { getMap } from '../shared/maps/index.js';

test('12 arestas, cada uma num eixo e na borda do cubo', () => {
  const a = arestasDoCubo(1);
  assert.equal(a.length, 12);
  for (const eixo of ['x', 'y', 'z']) assert.equal(a.filter(([, e]) => e === eixo).length, 4);
  for (const [c, e] of a) for (const k of ['x', 'y', 'z']) assert.equal(Math.abs(c[k]), k === e ? 0 : 0.5);
});

test('peça leve: 6 malhas, armação de metal, neon, halo aditivo e núcleo; o núcleo gira por dentro', () => {
  const g = createNeonCube();
  assert.equal(g.children.length, 6);
  assert.ok(g.children.some((m) => m.material.blending !== undefined && m.material.transparent && m.material.depthWrite === false), 'halo aditivo');
  const nucleo = g.getObjectByName('nucleo');
  const antes = nucleo.rotation.y;
  g.userData.update(0.5, Math.PI / 2);
  assert.notEqual(nucleo.rotation.y, antes);
  // Do mesmo tamanho do cubo antigo (1 m), com a armação um pouco por fora.
  g.updateMatrixWorld(true);
  const caixa = { min: Infinity, max: -Infinity };
  g.traverse((o) => {
    if (!o.geometry) return;
    o.geometry.computeBoundingBox();
    caixa.min = Math.min(caixa.min, o.geometry.boundingBox.min.x);
    caixa.max = Math.max(caixa.max, o.geometry.boundingBox.max.x);
  });
  assert.ok(caixa.max - caixa.min < CUBO_NEON.LADO + 0.3, `largura ${caixa.max - caixa.min}`);
});

test('só visual: o cubo não entra nas caixas do mapa (sem colisão) e fica no mesmo lugar', () => {
  for (const id of ['sandbox', 'treino']) {
    const m = getMap(id);
    assert.ok(!m.boxes.some((b) => b.min.x === -0.5 && b.min.y === 2.5 && b.max.x === 0.5 && b.max.y === 3.5), id);
  }
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /cube\.position\.set\(0, 3, 0\)/);
  assert.match(main, /cube\.rotation\.y \+= DEMO\.CUBE_SPIN_SPEED \* dt/);
});
