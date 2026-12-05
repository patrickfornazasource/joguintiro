// F4-04: aviso antes de apagar (a Tinta UV acesa pisca no último segundo, sem apagar de todo).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PHYSICS, PLAYER, UV } from '../shared/constants.js';
import { box, BOX_TYPES as T } from '../shared/maps/format.js';
import { treino } from '../shared/maps/treino.js';
import { isSolid } from '../shared/physics/collide.js';
import { playerAura } from '../shared/uv/aura.js';
import { createUvPaint, stepUvPaint, uvWarnState } from '../shared/uv/paint.js';
import { createUvPaintLayer } from '../src/world/uvPaint.js';
import * as THREE from 'three';

const DT = PHYSICS.FIXED_DT;
const steps = (s) => Math.round(s / DT);
const floor = box(0, -0.5, 0, 60, 1, 60);
const mapOf = (...boxes) => ({ id: 't', name: 'teste', boxes: [floor, ...boxes], spawns: [{ x: 0, y: 0, z: 20, yaw: 0 }] });
const uvWall = () => box(5, 2, 0, 0.5, 4, 10, T.UV);
const auraAt = (x, y, z, speed) => playerAura({ pos: { x, y, z }, vel: { x: speed, y: 0, z: 0 }, height: PLAYER.HEIGHT });
/** Instante `k`-ésimo quarto de piscada depois do começo do aviso, como tempo que falta. */
const quarter = (k) => UV.UV_WARN_TIME - (k * 0.25) / UV.UV_WARN_BLINK_RATE;

test('números do aviso: 1 s (GDD), 6 piscadas por segundo, fraco sem apagar de todo, aviso menor que o tempo aceso', () => {
  assert.equal(UV.UV_WARN_TIME, 1);
  assert.equal(UV.UV_WARN_BLINK_RATE, 6);
  assert.ok(UV.UV_WARN_MIN_LEVEL > 0 && UV.UV_WARN_MIN_LEVEL < 1);
  assert.ok(UV.UV_WARN_TIME < UV.UV_ACTIVE_TIME);
});

test('sem aviso com mais de 1 s restando; apagado não pisca', () => {
  for (const t of [UV.UV_ACTIVE_TIME, 2, 1.5, UV.UV_WARN_TIME + 0.01]) {
    assert.deepEqual(uvWarnState(t), { warning: false, dim: false, level: 1 }, `t = ${t}`);
  }
  for (const t of [0, -1]) assert.deepEqual(uvWarnState(t), { warning: false, dim: false, level: 0 });
});

test('aviso em todo o último segundo, nunca com brilho zero', () => {
  for (let t = UV.UV_WARN_TIME; t > 0; t -= 0.001) {
    const w = uvWarnState(t);
    assert.equal(w.warning, true, `t = ${t}`);
    assert.ok(w.level >= UV.UV_WARN_MIN_LEVEL && w.level > 0, `t = ${t}`);
  }
});

test('o piscar alterna fraco e forte no ritmo certo (começa fraco)', () => {
  // Cada piscada: primeira metade fraca, segunda forte.
  for (let n = 0; n < UV.UV_WARN_BLINK_RATE; n++) {
    const a = uvWarnState(quarter(4 * n + 1));
    const b = uvWarnState(quarter(4 * n + 3));
    assert.equal(a.dim, true, `piscada ${n}, primeira metade`);
    assert.equal(a.level, UV.UV_WARN_MIN_LEVEL);
    assert.equal(b.dim, false, `piscada ${n}, segunda metade`);
    assert.equal(b.level, 1);
  }
  // Contando as trocas de fraco para forte num segundo de aviso: uma por piscada.
  let blinks = 0;
  let prev = uvWarnState(UV.UV_WARN_TIME).dim;
  for (let i = 1; i <= 10000; i++) {
    const t = UV.UV_WARN_TIME * (1 - i / 10000);
    if (!(t > 0)) break;
    const d = uvWarnState(t).dim;
    if (prev && !d) blinks++;
    prev = d;
  }
  assert.equal(blinks, UV.UV_WARN_BLINK_RATE);
});

test('ritmo 0 (base da opção de reduzir piscadas, F9-06): aviso sem piscar', () => {
  const cfg = { ...UV, UV_WARN_BLINK_RATE: 0 };
  for (const t of [0.9, 0.5, 0.1]) assert.deepEqual(uvWarnState(t, cfg), { warning: true, dim: false, level: 1 });
});

test('o bloco continua sólido durante todo o aviso e apaga só no fim', () => {
  const s = createUvPaint(mapOf(uvWall()));
  stepUvPaint(s, [auraAt(4, 1, 0, 25)], DT); // acende
  const b = s.boxes[0];
  let warned = 0;
  let dimSeen = false;
  for (let i = 0; i < steps(UV.UV_ACTIVE_TIME) + 5; i++) {
    stepUvPaint(s, [], DT);
    if (s.timers[0] > 0) {
      assert.ok(b.active && isSolid(b), `passo ${i}: aceso e sólido`);
      const w = uvWarnState(s.timers[0]);
      if (w.warning) warned++;
      if (w.dim) dimSeen = true;
    } else {
      assert.ok(!b.active && !isSolid(b));
    }
  }
  assert.equal(b.active, false, 'apagou');
  assert.ok(Math.abs(warned - steps(UV.UV_WARN_TIME)) <= 1, `avisou por 1 s (${warned} passos)`);
  assert.ok(dimSeen);
});

test('aura que volta a encostar durante o piscar: o tempo recomeça e o piscar para', () => {
  const s = createUvPaint(mapOf(uvWall()));
  stepUvPaint(s, [auraAt(4, 1, 0, 25)], DT);
  for (let i = 0; i < steps(UV.UV_ACTIVE_TIME - 0.5); i++) stepUvPaint(s, [], DT);
  assert.equal(uvWarnState(s.timers[0]).warning, true, 'no meio do aviso');
  stepUvPaint(s, [auraAt(4, 1, 0, 25)], DT);
  assert.equal(s.timers[0], UV.UV_ACTIVE_TIME);
  assert.deepEqual(uvWarnState(s.timers[0]), { warning: false, dim: false, level: 1 });
});

test('desenho: no aviso o bloco troca para o material fraco, sem criar objeto nem material novo', () => {
  const s = createUvPaint(treino);
  const scene = new THREE.Scene();
  const layer = createUvPaintLayer(scene, s);
  const materials = () => {
    const set = new Set();
    scene.traverse((o) => o.material && set.add(o.material));
    return set;
  };
  layer.prepare(true);
  const all = materials();
  assert.ok(layer.dimCount > 0, 'o preparo mostra o material fraco também (programa pronto ao abrir)');
  layer.prepare(false);
  let objects = 0;
  scene.traverse(() => objects++);
  // Todos acesos com tempo de sobra: nada fraco.
  s.timers.fill(UV.UV_ACTIVE_TIME);
  s.boxes.forEach((b) => (b.active = true));
  layer.sync();
  assert.equal(layer.visibleCount, s.boxes.length);
  assert.equal(layer.dimCount, 0);
  // Parte fraca do piscar: todos aparecem, fracos.
  s.timers.fill(quarter(1));
  layer.sync();
  assert.equal(layer.visibleCount, s.boxes.length, 'continua aparecendo');
  assert.equal(layer.dimCount, s.boxes.length);
  // Parte forte: de volta ao normal.
  s.timers.fill(quarter(3));
  layer.sync();
  assert.equal(layer.dimCount, 0);
  let after = 0;
  scene.traverse(() => after++);
  assert.equal(after, objects, 'sem objeto novo');
  for (const m of materials()) assert.ok(all.has(m), 'sem material novo');
});
