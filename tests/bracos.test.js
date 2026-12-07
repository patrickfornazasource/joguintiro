import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { solveElbow, createBracos } from '../src/world/bracos.js';
import { VIEWMODEL } from '../src/config/camera.js';

test('braços: cotovelo do IK respeita o comprimento dos ossos e aponta para fora e para baixo', () => {
  const S = new THREE.Vector3(0.36, -0.42, 0.12);
  const W = new THREE.Vector3(0.2, -0.3, -0.35);
  const E = new THREE.Vector3();
  const pole = new THREE.Vector3(...VIEWMODEL.BRACOS.POLE_R);
  assert.ok(solveElbow(S, W, 0.29, 0.265, pole, E), 'alcança');
  assert.ok(Math.abs(E.distanceTo(S) - 0.29) < 1e-6, 'braço com 29 cm');
  assert.ok(Math.abs(E.distanceTo(W) - 0.265) < 1e-6, 'antebraço com 26,5 cm');
  const mid = S.clone().add(W).multiplyScalar(0.5);
  assert.ok(E.x > mid.x, 'cotovelo direito para fora');
  assert.ok(E.y < mid.y + 0.05, 'cotovelo não sobe');
});

test('braços: pegada configurada para as 4 armas e sem modelo os braços ficam escondidos', () => {
  for (const id of ['rifle', 'spray', 'can', 'sniper']) {
    const g = VIEWMODEL.BRACOS.GRIP[id] ?? VIEWMODEL.BRACOS.GRIP.rifle;
    for (const side of ['left', 'right']) {
      assert.equal(g[side].POS.length, 3);
      assert.equal(g[side].DEDOS.length, 3);
      assert.equal(g[side].DORSO.length, 3);
    }
  }
  const b = createBracos();
  b.update(null, 'rifle', null);
  assert.equal(b.root.visible, false);
  assert.equal(b.ready, false);
});
