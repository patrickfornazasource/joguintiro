// F5-09: linhas de velocidade, campo de visão e inclinação da câmera pela velocidade, com a opção de
// reduzir os efeitos de câmera (acessibilidade).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PHYSICS, PLAYER_COLORS } from '../shared/constants.js';
import { box } from '../shared/maps/format.js';
import { CAMERA, SPEED_LINES } from '../src/config/camera.js';
import {
  createLocalPlayer, speedLinesAmount, turnTiltTarget, wallJumpTilt, resolveReduceFx, fovForSpeed, REDUCE_FX_STORAGE_KEY,
} from '../src/player/localPlayer.js';
import * as THREE from 'three';
import { vec3, screenUV } from 'three/tsl';
import { createSpeedLinesLayer } from '../src/world/speedLines.js';
import { iniciarEfeitosVisuais } from '../src/world/visualFx.js';
import { SHOT_COLORS, BLOOM_SCALE, setArtQuality, getArtQuality } from '../src/config/artPalette.js';

const DT = PHYSICS.FIXED_DT;
const FRAME = 1 / 60;
const floor = box(0, -0.5, 0, 400, 1, 400);
const flat = { id: 't', name: 't', boxes: [floor], spawns: [{ x: 0, y: 0, z: 0, yaw: 0 }] };
// Poço estreito (2 m) para pulos na parede (o mesmo de camera-wallrun.test.js).
const shaft = {
  id: 't2',
  name: 't2',
  boxes: [box(0, -0.5, 0, 40, 1, 40), box(-1.25, 10, 0, 0.5, 20, 6), box(1.25, 10, 0, 0.5, 20, 6)],
  spawns: [{ x: -0.6, y: 0, z: 0, yaw: 0 }],
};
const keys = (held = [], pressed = []) => ({ isDown: (a) => held.includes(a), pressed: (a) => pressed.includes(a) });

// ---- Regras puras ----

test('linhas de velocidade: nenhuma até 15 m/s (ESTETICA.md), crescem e ficam inteiras em FULL_SPEED', () => {
  assert.equal(SPEED_LINES.MIN_SPEED, 15);
  assert.equal(speedLinesAmount(0), 0);
  assert.equal(speedLinesAmount(15), 0);
  assert.ok(speedLinesAmount(16) > 0);
  assert.ok(speedLinesAmount(22) > speedLinesAmount(18));
  assert.equal(speedLinesAmount(SPEED_LINES.FULL_SPEED), 1);
  assert.equal(speedLinesAmount(45), 1);
  assert.equal(speedLinesAmount(NaN), 0);
  assert.equal(speedLinesAmount(30, CAMERA.REDUCED.SPEED_LINES), 0, 'reduzido: sem linhas');
  assert.ok(SPEED_LINES.INNER >= 0.4, 'o meio da tela fica limpo');
  assert.ok(SPEED_LINES.OPACITY <= 0.5, 'linhas leves');
});

test('campo de visão: abre com a velocidade; reduzido, fica no base', () => {
  assert.equal(fovForSpeed(30), CAMERA.FOV_MAX);
  assert.equal(fovForSpeed(30, 90, CAMERA.REDUCED.FOV), 90);
  assert.equal(fovForSpeed(15, 100, 0.5), 100 + (CAMERA.FOV_MAX - CAMERA.FOV_BASE) * 0.25);
});

test('inclinação nas curvas: para o lado da curva, só em velocidade, no máximo TURN_TILT_MAX', () => {
  const full = CAMERA.TURN_TILT_FULL_RATE;
  assert.equal(turnTiltTarget(full, 5), 0, 'devagar: não inclina');
  assert.equal(turnTiltTarget(full, CAMERA.TURN_TILT_MIN_SPEED), 0);
  assert.ok(Math.abs(turnTiltTarget(full, 25) - CAMERA.TURN_TILT_MAX) < 1e-12, 'curva para a esquerda: cabeça para a esquerda (positivo)');
  assert.ok(Math.abs(turnTiltTarget(-full, 25) + CAMERA.TURN_TILT_MAX) < 1e-12, 'para a direita: negativo, como ao andar de lado com D');
  assert.ok(Math.abs(turnTiltTarget(-10 * full, 25) + CAMERA.TURN_TILT_MAX) < 1e-12, 'giro rápido não passa do máximo');
  const mid = turnTiltTarget(full / 2, 25);
  assert.ok(mid > 0 && mid < CAMERA.TURN_TILT_MAX);
  const midSpeed = (CAMERA.TURN_TILT_MIN_SPEED + CAMERA.TURN_TILT_FULL_SPEED) / 2;
  assert.ok(Math.abs(turnTiltTarget(full, midSpeed) - CAMERA.TURN_TILT_MAX / 2) < 1e-12, 'metade da faixa de velocidade, metade da inclinação');
  assert.equal(turnTiltTarget(NaN, 25), 0);
  assert.ok(CAMERA.TURN_TILT_MAX <= (3 * Math.PI) / 180, 'leve');
});

test('pulo de parede: a inclinação vai até WALL_JUMP_TILT para o lado do pulo e volta a zero', () => {
  const T = CAMERA.WALL_JUMP_TILT_TIME;
  assert.equal(wallJumpTilt(0, 1), 0);
  assert.ok(Math.abs(wallJumpTilt(T, 1)) < 1e-12, 'começa em zero (sem tranco)');
  assert.ok(Math.abs(wallJumpTilt(T / 2, 1) - CAMERA.WALL_JUMP_TILT) < 1e-12, 'pico no meio');
  assert.ok(Math.abs(wallJumpTilt(T / 2, -1) + CAMERA.WALL_JUMP_TILT) < 1e-12, 'para a direita: negativo');
  assert.equal(wallJumpTilt(T / 2, 0), 0);
  assert.ok(CAMERA.WALL_JUMP_TILT <= (5 * Math.PI) / 180, 'leve');
});

test('opção de reduzir efeitos: ?reduzir-efeitos=1 liga e fica salva; =0 desliga; padrão desligada', () => {
  const data = new Map();
  const storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
  assert.equal(resolveReduceFx('', storage), false);
  assert.equal(resolveReduceFx('?reduzir-efeitos=1', storage), true);
  assert.equal(data.get(REDUCE_FX_STORAGE_KEY), '1');
  assert.equal(resolveReduceFx('?mapa=treino', storage), true, 'lembra');
  assert.equal(resolveReduceFx('?reduzir-efeitos=abc', storage), true, 'valor estranho: ignora');
  assert.equal(resolveReduceFx('?reduzir-efeitos=0', storage), false);
  assert.equal(resolveReduceFx('', storage), false);
  assert.equal(resolveReduceFx('?reduzir-efeitos=1', null), true, 'sem localStorage: vale nesta sessão');
  const broken = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } };
  assert.equal(resolveReduceFx('?reduzir-efeitos=1', broken), true);
  assert.equal(resolveReduceFx('', broken), false);
});

// ---- No jogador ----

/** Jogador correndo a `speed` m/s em linha reta por alguns quadros. */
function running(speed, opts = {}) {
  const me = createLocalPlayer({ map: flat, ...opts });
  me.step(keys(), DT);
  for (let i = 0; i < 120; i++) {
    me.player.vel.x = 0;
    me.player.vel.z = -speed;
    me.eye(1, FRAME);
  }
  return me;
}

test('jogador rápido: linhas de velocidade e campo de visão aberto; parado, nada', () => {
  const fast = running(28);
  assert.ok(fast.speedLines > 0.8, `linhas ${fast.speedLines}`);
  assert.ok(fast.fov > CAMERA.FOV_BASE + 15, `fov ${fast.fov}`);
  const slow = running(10);
  assert.equal(slow.speedLines, 0);
});

test('reduzir efeitos: sem linhas, campo de visão fixo, sem inclinação e sem afundamento ao pousar', () => {
  const me = running(28, { reduceFx: true });
  assert.equal(me.reduceFx, true);
  assert.equal(me.speedLines, 0);
  assert.equal(me.fov, CAMERA.FOV_BASE);
  // Andando de lado no chão e girando rápido: nada inclina.
  for (let i = 0; i < 60; i++) {
    me.step(keys(['right']), DT);
    me.player.vel.z = -25;
    me.look(-40, 0);
    me.eye(1, FRAME);
    assert.equal(me.roll, 0);
  }
  // Queda alta: sem afundamento.
  const fall = createLocalPlayer({ map: { ...flat, spawns: [{ x: 0, y: 8, z: 0, yaw: 0 }] }, reduceFx: true });
  for (let i = 0; i < 3 / DT && !fall.player.onGround; i++) fall.step(keys(), DT);
  fall.eye(1, CAMERA.LAND_DIP_TIME / 2);
  assert.equal(fall.landDip, 0);
  // Dá para trocar no meio do jogo: desligar a opção volta os efeitos.
  me.reduceFx = false;
  for (let i = 0; i < 120; i++) me.eye(1, FRAME);
  assert.ok(me.speedLines > 0 && me.fov > CAMERA.FOV_BASE);
});

test('curva em velocidade: a câmera inclina para o lado da curva; devagar, não', () => {
  const turnFor = (speed) => {
    const me = createLocalPlayer({ map: flat });
    me.step(keys(), DT);
    me.player.onGround = false; // no ar (sem a inclinação de andar de lado)
    let peak = 0;
    for (let i = 0; i < 40; i++) {
      me.player.vel.x = 0;
      me.player.vel.z = -speed;
      me.look(20, 0); // mouse para a direita: curva para a direita
      me.eye(1, FRAME);
      peak = Math.min(peak, me.roll);
    }
    return { me, peak };
  };
  const fast = turnFor(25);
  assert.ok(fast.me.yawRate < 0, 'giro para a direita medido');
  assert.ok(fast.peak < -CAMERA.TURN_TILT_MAX * 0.5, `inclinou para a direita: ${fast.peak}`);
  assert.ok(fast.peak >= -CAMERA.TILT_LIMIT - 1e-9, 'leve');
  const slow = turnFor(5);
  assert.equal(slow.peak, 0, 'devagar: sem inclinação');
  // Parou de girar: volta ao meio.
  for (let i = 0; i < 120; i++) {
    fast.me.player.vel.z = -25;
    fast.me.eye(1, FRAME);
  }
  assert.ok(Math.abs(fast.me.roll) < 1e-3, `voltou: ${fast.me.roll}`);
});

test('pulo de parede: a câmera inclina para o lado do pulo e volta; reduzido, não inclina', () => {
  const run = (reduceFx) => {
    const me = createLocalPlayer({ map: shaft, reduceFx });
    me.step(keys([], ['jump']), DT);
    let peak = 0;
    let jumps = 0;
    for (let i = 0; i < 240; i++) {
      const press = i % 24 === 12;
      me.step(keys(['left'], press ? ['jump'] : []), DT);
      if (me.player.events.some((e) => e.type === 'wallJump')) jumps++;
      me.eye(1, DT);
      if (Math.abs(me.roll) > Math.abs(peak)) peak = me.roll;
    }
    return { peak, jumps };
  };
  const normal = run(false);
  assert.ok(normal.jumps >= 1, `pulos na parede: ${normal.jumps}`);
  assert.ok(Math.abs(normal.peak) > CAMERA.WALL_JUMP_TILT * 0.6, `inclinou: ${normal.peak}`);
  assert.ok(Math.abs(normal.peak) <= CAMERA.WALL_JUMP_TILT + CAMERA.TILT_LIMIT + 1e-9);
  const reduced = run(true);
  assert.ok(reduced.jumps >= 1);
  assert.equal(reduced.peak, 0);
});

// ---- Desenho das linhas ----

test('desenho das linhas: trecho de nós criado ao abrir; força 0 não aparece; nada novo a cada quadro', () => {
  const layer = createSpeedLinesLayer();
  layer.update(0, FRAME, 16 / 9);
  assert.equal(layer.visible, false);
  assert.equal(layer.amount, 0, 'parado: força 0 (a imagem fica igual)');
  const u = layer.uniforms;
  const color = u.uColor.value;
  for (let i = 0; i < 100; i++) layer.update(speedLinesAmount(15 + i * 0.2), FRAME, 16 / 9);
  assert.equal(layer.visible, true);
  assert.ok(layer.amount > 0 && layer.amount <= 1);
  assert.equal(layer.uniforms, u, 'mesmos números');
  assert.equal(u.uColor.value, color, 'mesma cor');
  assert.ok(u.uTime.value > 0, 'o relógio anda com as linhas');
  // O trecho de nós monta sem erro em cima de qualquer cor (o pós-processamento usa este).
  const node = layer.apply(vec3(0.2, 0.2, 0.2), screenUV);
  assert.ok(node && node.isNode);
  layer.update(5, FRAME, 1);
  assert.equal(layer.amount, 1, 'força limitada a 1');
  assert.equal(u.uAspect.value, 1);
  layer.update(NaN, FRAME, 1);
  assert.equal(layer.visible, false);
});

// ---- Qualidade, paleta e ligação ao jogo (COORDENACAO-F5) ----

test('qualidade baixa: sem linhas e inclinações pela metade; FOV continua', () => {
  const low = running(28, { quality: 'baixa' });
  assert.equal(low.speedLines, 0);
  assert.ok(low.fov > CAMERA.FOV_BASE + 15);
  const turnPeak = (quality) => {
    const me = createLocalPlayer({ map: flat, quality });
    me.step(keys(), DT);
    me.player.onGround = false;
    let peak = 0;
    for (let i = 0; i < 60; i++) {
      me.player.vel.z = -25;
      me.look(20, 0);
      me.eye(1, FRAME);
      peak = Math.min(peak, me.roll);
    }
    return peak;
  };
  assert.ok(Math.abs(turnPeak('baixa') - turnPeak('alta') * CAMERA.LOW_QUALITY.TILT) < 1e-6, 'metade');
  // A opção de acessibilidade vence a qualidade (vale o menor).
  const both = running(28, { quality: 'baixa', reduceFx: true });
  assert.equal(both.fov, CAMERA.FOV_BASE);
});

test('cor das linhas vem da paleta e não é cor de jogador', () => {
  assert.equal(SPEED_LINES.COLOR, SHOT_COLORS.SPEED_LINES);
  assert.equal(SPEED_LINES.BRIGHTNESS, BLOOM_SCALE.MOVEMENT_CUES);
  assert.ok(!PLAYER_COLORS.includes(SHOT_COLORS.SPEED_LINES));
  const layer = createSpeedLinesLayer();
  const color = layer.uniforms.uColor.value;
  const want = new THREE.Color(SHOT_COLORS.SPEED_LINES).multiplyScalar(BLOOM_SCALE.MOVEMENT_CUES);
  assert.ok(Math.abs(color.r - want.r) < 1e-9 && Math.abs(color.b - want.b) < 1e-9);
});

test('ligação ao jogo: uma chamada liga a opção salva, a qualidade, as auras, o pós-processamento e as linhas antes da arma na mão', () => {
  const calls = [];
  const renderer = {};
  const me = running(28);
  let auraSource = null;
  const uvLayer = { setAuraSource: (f) => (auraSource = f), holdReveal() {}, revealingCount: 0 };
  const viewmodel = { render: () => calls.push('arma') };
  let lines = null;
  let reduced = null;
  const post = { setSpeedLines: (l) => (lines = l), setReduced: (on) => (reduced = on) };
  const win = { __teste: {} };
  const uvAuras = () => [];
  const data = new Map([[REDUCE_FX_STORAGE_KEY, '0']]);
  const storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
  const fx = iniciarEfeitosVisuais({ renderer, camera: { aspect: 16 / 9 }, me, uvLayer, uvAuras, viewmodel, storage, search: '', win, post });
  assert.equal(lines, fx.speedLines, 'linhas entregues ao pós-processamento ao abrir');
  assert.equal(reduced, false, 'efeitos normais: aberração e granulação ligadas');
  assert.equal(auraSource, uvAuras);
  assert.equal(me.reduceFx, false);
  assert.equal(me.quality, getArtQuality());
  // Qualidade trocada nas opções de arte (onArtSettingsChange): o jogador e a Tinta UV seguem.
  let uvQuality = null;
  uvLayer.setQuality = (q) => (uvQuality = q);
  setArtQuality('baixa');
  assert.equal(me.quality, 'baixa');
  assert.equal(uvQuality, 'baixa');
  assert.equal(me.speedLines, 0, 'baixa: sem linhas');
  setArtQuality('alta');
  assert.equal(me.quality, 'alta');
  viewmodel.render(renderer);
  assert.deepEqual(calls, ['arma'], 'arma pronta depois das linhas');
  assert.ok(fx.speedLines.amount > 0, 'linhas atualizadas antes da arma');
  const c = win.__teste.camera();
  assert.ok(c.lines > 0 && c.linesVisible && c.fovBase === CAMERA.FOV_BASE);
  // Com ?reduzir-efeitos=1: liga e salva, e o pós-processamento tira aberração e granulação.
  const me2 = running(28);
  iniciarEfeitosVisuais({ renderer, camera: { aspect: 1 }, me: me2, uvLayer, uvAuras, viewmodel: { render() {} }, storage, search: '?reduzir-efeitos=1', win: {}, post });
  assert.equal(me2.reduceFx, true);
  assert.equal(reduced, true);
  assert.equal(data.get(REDUCE_FX_STORAGE_KEY), '1');
});

test('main.js: os efeitos do Executor entram por uma linha só (COORDENACAO-F5)', async () => {
  const fs = await import('node:fs');
  const code = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const lines = code.split('\n').filter((l) => /iniciarEfeitosVisuais|speedLines|resolveReduceFx/.test(l));
  assert.equal(lines.filter((l) => !/^import /.test(l)).length, 1, lines.join('\n'));
});
