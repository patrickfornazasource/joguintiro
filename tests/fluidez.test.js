import { test } from 'node:test';
import assert from 'node:assert/strict';
import { critSpring, springKick } from '../src/core/spring.js';
import { createLoop } from '../src/core/loop.js';
import { switchPose } from '../src/world/viewmodel.js';
import { VIEWMODEL } from '../src/config/camera.js';

test('mola: mesmo resultado a 60 e 144 Hz, sem passar do alvo, e continua a velocidade ao trocar de alvo', () => {
  const run = (hz) => {
    const s = { p: 0, v: 0 };
    let max = 0;
    for (let i = 0; i < Math.round(0.5 * hz); i++) max = Math.max(max, critSpring(s, 1, 15, 1 / hz));
    return { p: s.p, max };
  };
  const a = run(60);
  const b = run(144);
  assert.ok(Math.abs(a.p - b.p) < 1e-9, `${a.p} vs ${b.p}`);
  assert.ok(a.max <= 1 + 1e-9);
  // Troca de alvo no meio: a posição e a velocidade não pulam.
  const s = { p: 0, v: 0 };
  for (let i = 0; i < 6; i++) critSpring(s, 1, 15, 1 / 60);
  const p0 = s.p;
  const v0 = s.v;
  critSpring(s, 0, 15, 1e-4);
  assert.ok(Math.abs(s.p - p0) < 1e-3 && Math.abs(s.v - v0) < Math.abs(v0) * 0.05 + 0.05);
  // Impulso: pico no valor pedido.
  const k = { p: 0, v: 0 };
  springKick(k, 0.1, 10);
  let peak = 0;
  for (let i = 0; i < 60; i++) peak = Math.max(peak, critSpring(k, 0, 10, 1 / 240));
  assert.ok(Math.abs(peak - 0.1) < 0.002, `pico ${peak}`);
});

test('laço: usa o horário do vsync (requestAnimationFrame); o atraso de performance.now() não treme a interpolação', () => {
  let pending = null;
  const alphas = [];
  let jitter = 0;
  const loop = createLoop({
    update: () => {},
    render: (alpha, dt) => alphas.push([alpha, dt]),
    now: () => 0 + jitter,
    raf: (cb) => {
      pending = cb;
    },
  });
  loop.start();
  for (let i = 1; i <= 288; i++) {
    jitter = Math.random(); // performance.now() lido com atraso variável
    const cb = pending;
    cb((i * 1000) / 144);
  }
  loop.stop();
  const dts = alphas.slice(2).map((x) => x[1]);
  for (const d of dts) assert.ok(Math.abs(d - 1 / 144) < 1e-9, `quadro de ${d}`);
});

test('troca de arma: o giro da arma é contínuo no ponto baixo e começa/termina sem tranco', () => {
  const sw = VIEWMODEL.SWITCH;
  const before = switchPose(sw.STOW_RATIO - 1e-6, VIEWMODEL);
  const after = switchPose(sw.STOW_RATIO + 1e-6, VIEWMODEL);
  for (const k of ['y', 'z', 'pitch', 'roll']) assert.ok(Math.abs(before[k] - after[k]) < 1e-3, `${k}: ${before[k]} -> ${after[k]}`);
  // Velocidade ~0 no começo, no ponto baixo e no fim.
  const vel = (p) => (switchPose(p + 1e-4, VIEWMODEL).y - switchPose(p - 1e-4, VIEWMODEL).y) / 2e-4;
  for (const p of [1e-3, sw.STOW_RATIO - 2e-4, sw.STOW_RATIO + 2e-4, 1 - 2e-3]) assert.ok(Math.abs(vel(p)) < 0.05, `velocidade em ${p}: ${vel(p)}`);
});
