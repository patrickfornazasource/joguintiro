// Estação 11 do treino (Tinta UV): do ponto de nascimento dá para pegar velocidade e subir.
// Achado do Testador antes do Teste humano #4: o nascimento antigo ficava a 6 m da escada de Tinta
// UV, sem espaço para chegar à velocidade da aura (UV.UV_AURA_MIN_SPEED, 15 m/s). O nascimento foi
// para trás (shared/maps/treino.js). Aqui um roteiro de teclas, com a física e a aura de verdade
// (shared/), sai do nascimento, acende a escada inteira e chega à plataforma de Tinta UV.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PHYSICS, UV } from '../shared/constants.js';
import { treino, TREINO_UV as U } from '../shared/maps/treino.js';
import { createPlayer, stepPlayer, emptyInput } from '../shared/physics/player.js';
import { playerAura } from '../shared/uv/aura.js';
import { createUvPaint, stepUvPaint } from '../shared/uv/paint.js';
import { uvStates } from './helpers/uv-states.js';
import { searchEscapes } from './helpers/escape-search.js';
import { searchClimb } from './helpers/climb-search.js';

const DT = PHYSICS.FIXED_DT;
const SPAWN = treino.spawns[10];
const OLD_SPAWN = { x: 90, y: 0, z: -58, yaw: 0 }; // o nascimento antigo (6 m antes da escada)

/** Índices dos degraus da escada de Tinta UV (blocos de 0,5 m de fundo) no estado da Tinta UV. */
const stairsOf = (s) => s.boxes.map((b, i) => (b.max.z - b.min.z <= 0.5 + 1e-9 ? i : -1)).filter((i) => i >= 0);

/**
 * Roteiro de teclas (W segurado o tempo todo, olhando para a escada):
 * 1. corre `run` segundos;
 * 2. Shift (dash);
 * 3. quando o dash acaba: C (deslize) e, 0,05 s depois, Espaço (pulo do deslize);
 * 4. no primeiro pouso: C e, 0,05 s depois, Espaço de novo (outro pulo do deslize);
 * 5. no segundo pouso: segura C (desliza escada acima) até o fim.
 * Devolve quantos degraus acenderam, se chegou em pé na plataforma e a velocidade ao chegar à escada.
 */
function runStation11(spawn, run = 0.35) {
  const s = createUvPaint(treino);
  const stairs = stairsOf(s);
  const lit = new Set();
  const p = createPlayer(spawn);
  let phase = 'run';
  let tIn = 0;
  let hops = 0;
  let footSpeed = null;
  let onPlatform = false;
  for (let i = 0; i < Math.round(6 / DT); i++) {
    const inp = { ...emptyInput(), moveZ: 1, yaw: spawn.yaw };
    if (phase === 'run' && tIn >= run - 1e-9) {
      inp.dashPressed = true; // 2. Shift
      phase = 'dash';
      tIn = 0;
    } else if (phase === 'dash' && !p.dash && tIn > DT) {
      phase = 'slideHop';
      tIn = 0;
    } else if (phase === 'air' && p.onGround && tIn > 0.1) {
      hops += 1;
      phase = hops === 1 ? 'slideHop' : 'slide'; // 4. primeiro pouso / 5. segundo pouso
      tIn = 0;
    }
    if (phase === 'slideHop') {
      // 3 e 4: C apertado, e Espaço 0,05 s depois.
      inp.crouchPressed = tIn === 0;
      inp.crouch = true;
      if (tIn >= 0.05 - 1e-9) {
        inp.crouch = false;
        inp.jump = true;
        inp.jumpPressed = true;
        phase = 'air';
        tIn = 0;
      }
    } else if (phase === 'slide') {
      inp.crouchPressed = tIn === 0;
      inp.crouch = true;
    }
    tIn += DT;
    stepUvPaint(s, [playerAura(p)], DT);
    for (const k of stairs) if (s.boxes[k].active) lit.add(k);
    stepPlayer(p, inp, s.map, DT);
    if (footSpeed === null && p.pos.z <= U.stairs.z0) footSpeed = Math.hypot(p.vel.x, p.vel.z);
    const pl = U.platform;
    if (p.onGround && p.pos.z < pl.maxZ && p.pos.z > pl.minZ && Math.abs(p.pos.y - pl.top) < 1e-3) {
      onPlatform = true;
      break;
    }
  }
  return { lit: lit.size, steps: stairs.length, onPlatform, footSpeed };
}

test('estação 11: o nascimento fica a uns 20 m ou mais da escada de Tinta UV, olhando para ela', () => {
  assert.equal(SPAWN.x, U.x);
  assert.equal(SPAWN.y, 0);
  assert.equal(SPAWN.yaw, 0, 'olhando para -z (para a escada)');
  const run = SPAWN.z - U.stairs.z0;
  assert.ok(run >= 20, `corrida até a escada: ${run} m`);
});

test('estação 11: do nascimento, correr, dash, deslizar e pular acende a escada INTEIRA e chega à plataforma', () => {
  const r = runStation11(SPAWN);
  assert.equal(r.steps, U.stairs.count);
  assert.equal(r.lit, r.steps, `acendeu ${r.lit} de ${r.steps} degraus`);
  assert.ok(r.footSpeed >= UV.UV_AURA_MIN_SPEED, `chegou à escada a ${r.footSpeed?.toFixed(1)} m/s (aura a partir de ${UV.UV_AURA_MIN_SPEED})`);
  assert.ok(r.onPlatform, 'chegou em pé na plataforma de Tinta UV');
});

test('estação 11: o mesmo roteiro funciona com o arranque um pouco antes ou depois (não é um tempo exato)', () => {
  const ok = [0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5].filter((run) => {
    const r = runStation11(SPAWN, run);
    return r.lit === r.steps && r.onPlatform;
  });
  assert.equal(ok.length, 7, `funcionou correndo ${ok.join(', ')} s antes do dash`);
});

test('estação 11: com o nascimento antigo (6 m da escada) o mesmo roteiro não acende a escada inteira', () => {
  const r = runStation11(OLD_SPAWN);
  assert.ok(r.lit < r.steps || !r.onPlatform, `acendeu ${r.lit} de ${r.steps}, plataforma: ${r.onPlatform}`);
});

test('estação 11: do nascimento novo e do caminho até a escada nada sai do mapa (varredura e escalada, Tinta UV acesa e apagada)', () => {
  const starts = [
    { x: SPAWN.x, y: 0, z: SPAWN.z }, // o nascimento
    { x: SPAWN.x, y: 0, z: -36 }, // junto da plataforma da estação 6 (atrás do nascimento)
    { x: 99, y: 0, z: SPAWN.z }, // junto da parede externa leste
    { x: SPAWN.x, y: 0, z: U.stairs.z0 + 3 }, // pé da escada
  ];
  for (const [uv, m] of uvStates(treino)) {
    const r = searchEscapes(m, starts, 100);
    assert.deepEqual(r.escapes, [], `${uv}: saiu em ${r.escapes.length} de ${r.tries}`);
    for (const [i, s] of starts.entries()) {
      const shape = { map: m, area: { x0: s.x - 2, x1: Math.min(s.x + 2, 99.6), z0: s.z - 2, z1: s.z + 2 } };
      const c = searchClimb(shape, { tries: 50, seed: i + 1, startY: s.y, limit: 100 });
      assert.equal(c.escapes, 0, `${uv}: escalando, saiu do mapa a partir de ${JSON.stringify(s)}`);
    }
  }
});
