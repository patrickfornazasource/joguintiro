import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createRelogio, faixaRelogio, numeroRelogio, segmentosRelogio } from '../src/world/relogio.js';
import { RELOGIO } from '../src/config/relogio.js';
import { speedTier } from '../src/player/localPlayer.js';

/** Documento falso: o canvas aceita qualquer desenho e conta as chamadas. */
function fakeDoc() {
  const calls = { fillText: 0 };
  const ctx = new Proxy(
    {},
    {
      get(target, k) {
        if (k in target) return target[k];
        if (k === 'createRadialGradient') return () => ({ addColorStop() {} });
        if (k === 'fillText') return () => calls.fillText++;
        return () => {};
      },
      set(target, k, v) {
        target[k] = v;
        return true;
      },
    },
  );
  return { calls, doc: { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) } };
}

/** Braço mínimo com pele (um osso de antebraço), como o do .glb. */
function fakeArm() {
  const bone = new THREE.Bone();
  bone.name = 'E_Antebraco';
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([0, 0, 0, 0], 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0], 4));
  const mesh = new THREE.SkinnedMesh(geo, new THREE.MeshBasicMaterial());
  mesh.add(bone);
  mesh.bind(new THREE.Skeleton([bone]));
  return { mesh, bone };
}

test('relógio: mostra o mesmo número e a mesma faixa do HUD', () => {
  for (const v of [0, 0.4, 0.6, 9.5, 14.9, 15, 15.2, 24.6, 25, 25.01, 33.3, 45, 120]) {
    assert.equal(numeroRelogio(v), Math.min(99, Math.round(v)), `número a ${v} m/s`);
    assert.equal(faixaRelogio(v), speedTier(v), `faixa a ${v} m/s`);
  }
  assert.equal(numeroRelogio(NaN), 0);
  assert.equal(segmentosRelogio(0, 30), 0);
  assert.equal(segmentosRelogio(RELOGIO.ARCO_MAX, 30), 30);
  assert.equal(segmentosRelogio(RELOGIO.ARCO_MAX * 3, 30), 30);
  assert.equal(RELOGIO.CORES.length, 3);
});

test('relógio: preso ao antebraço, leve e só redesenha a tela quando o número muda', () => {
  const { doc, calls } = fakeDoc();
  const r = createRelogio(RELOGIO, { doc });
  const { mesh, bone } = fakeArm();
  const ok = r.attach({ mesh, bone, armOffsetX: 0.25, makeMaterial: (p) => new THREE.MeshStandardMaterial(p) });
  assert.ok(ok && r.ready);
  assert.equal(r.group.parent, bone, 'o relógio segue o osso do antebraço');
  assert.ok(r.triangles > 500 && r.triangles < 6000, `triângulos: ${r.triangles}`);
  const base = r.redraws;
  for (let i = 0; i < 50; i++) r.update(12.2, false);
  assert.equal(r.redraws, base + 1, 'mesmo número: desenha uma vez só');
  r.update(12.4, false);
  assert.equal(r.redraws, base + 1, '12,4 ainda mostra 12');
  r.update(16, false);
  assert.equal(r.display.tier, 1);
  assert.equal(r.display.num, 16);
  r.update(16, true);
  assert.equal(r.display.simple, true, 'brilho simples (?reduzir=1 / qualidade baixa)');
  assert.ok(calls.fillText > 0);
  r.dispose();
  assert.equal(r.group.parent, null);
});
