import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { getMap } from '../shared/maps/index.js';
import { SCENARIO_ANIM, isScenarioReduced, sampleNeonFlicker, sampleWaterDrip } from '../src/config/scenarioAnim.js';
import { createMapMeshes } from '../src/world/mapRenderer.js';
import { createScenarioAnim } from '../src/world/scenarioAnim.js';

test('isScenarioReduced: respeita ?reduzir=1, ?reduzir=0, ?reduzir-efeitos=1 e storage', () => {
  const saved = { getItem: (k) => (k === 'luzNegra.reduzirEfeitos' ? '1' : null) };
  assert.equal(isScenarioReduced('', null), false);
  assert.equal(isScenarioReduced('?reduzir=1', null), true);
  assert.equal(isScenarioReduced('?reduzir-efeitos=1', null), true);
  assert.equal(isScenarioReduced('', saved), true);
  assert.equal(isScenarioReduced('?reduzir=0', saved), false, '?reduzir=0 vence preferencia salva');
  assert.equal(isScenarioReduced('?reduzir=1&reduzir-efeitos=0', null), true, '?reduzir=1 tem prioridade');
});

test('sampleNeonFlicker: estavel com ?reduzir=1, raro no modo normal e sempre <= 3 Hz', () => {
  for (let t = 0; t < 20; t += 0.05) {
    const r = sampleNeonFlicker(t, 601, { reduced: true });
    assert.equal(r.factor, 1);
    assert.equal(r.active, false);
  }

  for (const seed of [101, 207, 313, 601, 643, 701]) {
    let activeSamples = 0;
    const totalSamples = 2000; // 40 segundos a 50 Hz
    const dt = 0.02;
    const factors = [];
    for (let i = 0; i < totalSamples; i++) {
      const s = sampleNeonFlicker(i * dt, seed, { reduced: false });
      assert.ok(s.factor >= SCENARIO_ANIM.FLICKER_MIN_FACTOR - 1e-9 && s.factor <= 1 + 1e-9);
      if (s.active) activeSamples++;
      factors.push(s.factor);
    }
    const activeRatio = activeSamples / totalSamples;
    assert.ok(activeRatio > 0.04 && activeRatio < 0.22, `falha deve ser rara (seed ${seed}: ${activeRatio.toFixed(3)})`);

    // Conta minimos locais (quedas de brilho) em qualquer janela deslizante de 1 segundo: nunca > 3 Hz
    const dipTimes = [];
    for (let i = 1; i < factors.length - 1; i++) {
      if (factors[i] < 0.85 && factors[i] <= factors[i - 1] && factors[i] < factors[i + 1]) {
        dipTimes.push(i * dt);
      }
    }
    assert.ok(dipTimes.length > 0, `seed ${seed} deve ter pelo menos uma queda em 40 s`);
    for (let i = 0; i < dipTimes.length; i++) {
      let inWindow = 0;
      for (let j = i; j < dipTimes.length && dipTimes[j] - dipTimes[i] <= 1.0; j++) inWindow++;
      assert.ok(inWindow <= SCENARIO_ANIM.MAX_FLICKER_HZ, `seed ${seed}: ${inWindow} quedas em 1 s > ${SCENARIO_ANIM.MAX_FLICKER_HZ} Hz`);
    }
  }
});

test('sampleWaterDrip: pingo cai do cano ate o piso e gera ondinha que expande e some', () => {
  let sawDrop = false;
  let sawRipple = false;
  for (let t = 0; t < 8; t += 0.04) {
    const st = sampleWaterDrip(t, 809, 17.9, 0.026);
    if (st.dropVisible) {
      sawDrop = true;
      assert.ok(st.dropY >= 0.026 && st.dropY <= 17.9);
      assert.ok(st.dropStretch >= 0.7);
    }
    if (st.rippleVisible) {
      sawRipple = true;
      assert.ok(st.rippleRadius >= SCENARIO_ANIM.RIPPLE_MIN_RADIUS - 1e-6);
      assert.ok(st.rippleRadius <= SCENARIO_ANIM.RIPPLE_MAX_RADIUS + 1e-6);
      assert.ok(st.rippleAlpha >= 0 && st.rippleAlpha <= 1);
    }
  }
  assert.ok(sawDrop && sawRipple, 'deve observar pingo caindo e ondinha no piso dentro de um ciclo');
});

test('createScenarioAnim: zero luzes reais extras, poucos objetos, sem vazamento e respeita baixa/?reduzir=1', () => {
  const map = getMap('sandbox');
  const scene = new THREE.Scene();
  scene.add(createMapMeshes(map, { quality: 'media' }));

  const countAll = () => {
    let objects = 0;
    let lights = 0;
    scene.traverse((o) => {
      objects++;
      if (o.isLight) lights++;
    });
    return { objects, lights };
  };
  const before = countAll();
  const anim = createScenarioAnim(scene, map, { quality: 'media', search: '' });
  const after = countAll();

  assert.equal(after.lights, before.lights, 'nenhuma luz real nova');
  assert.ok(anim.flickerCount >= 4 && anim.flickerCount <= 12, `poucos tubos/letreiros com falha (${anim.flickerCount})`);
  assert.ok(anim.dustCount > 0 && anim.vaporCount > 0 && anim.dripCount > 0);
  // Grupo + Points + vapor + pingos + ondinhas = apenas 5 objetos adicionados a cena
  assert.ok(after.objects - before.objects <= 6, `orcamento enxuto: +${after.objects - before.objects} objetos`);

  // Atualiza 120 quadros: contagem de objetos na cena nunca cresce
  const cam = new THREE.PerspectiveCamera();
  for (let i = 0; i < 120; i++) anim.update(1 / 60, cam);
  assert.equal(countAll().objects, after.objects, 'zero objetos criados por quadro');

  // ?reduzir=1: pausa efeitos de movimento e mantem brilho estavel
  anim.setReduced(true);
  assert.equal(anim.summary().vapor, 0);
  assert.equal(anim.summary().drips, 0);
  anim.dispose();

  // Qualidade baixa (CI): zero particulas criadas
  const sceneLow = new THREE.Scene();
  sceneLow.add(createMapMeshes(map, { quality: 'baixa' }));
  const animLow = createScenarioAnim(sceneLow, map, { quality: 'baixa', search: '' });
  assert.equal(animLow.dustCount, 0);
  assert.equal(animLow.vaporCount, 0);
  assert.equal(animLow.dripCount, 0);
  animLow.dispose();
});
