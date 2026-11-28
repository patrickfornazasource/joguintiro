// Sons sintetizados (F2-11): cada acontecimento do jogo chama o som certo, com um "áudio falso" no Node.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PHYSICS } from '../shared/constants.js';
import { box } from '../shared/maps/format.js';
import { createPlayer, stepPlayer, emptyInput } from '../shared/physics/player.js';
import { createSounds, soundsForEvent, loadSoundEnabled, SOUND_STORAGE_KEY, MASTER_VOLUME } from '../src/audio/sounds.js';

const DT = PHYSICS.FIXED_DT;
const floorMap = { id: 't', name: 't', boxes: [box(0, -0.5, 0, 2000, 1, 2000)], spawns: [] };

/** Áudio falso: imita o pedaço do Web Audio que o jogo usa e anota o que foi tocado. */
function fakeContext() {
  const log = { oscillators: [], sources: [], started: 0 };
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = (extra = {}) => ({ connect() {}, ...extra });
  const ctx = {
    state: 'running',
    currentTime: 0,
    sampleRate: 8000,
    destination: node(),
    createGain: () => node({ gain: param() }),
    createOscillator() {
      const o = node({ type: 'sine', frequency: param(), start: () => log.started++, stop() {} });
      log.oscillators.push(o);
      return o;
    },
    createBuffer: (ch, len) => {
      const data = new Float32Array(len);
      return { getChannelData: () => data };
    },
    createBufferSource() {
      const s = node({ buffer: null, start: () => log.started++, stop() {} });
      log.sources.push(s);
      return s;
    },
    createBiquadFilter: () => node({ type: 'lowpass', frequency: param() }),
  };
  return { ctx, log };
}

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}

/** Tocador com áudio falso, já liberado, e com as funções de som trocadas por espiões. */
function spied() {
  const { ctx, log } = fakeContext();
  const sounds = createSounds({ createContext: () => ctx });
  assert.equal(sounds.unlock(), true);
  const calls = [];
  for (const name of ['shot', 'hit', 'jump', 'slide', 'pad', 'canThrow', 'explosion']) sounds[name] = (detail) => calls.push([name, detail]);
  return { sounds, calls, log };
}

test('mapa de acontecimentos: cada um chama a função de som certa', () => {
  const cases = [
    [{ type: 'shot', weapon: 'rifle', hit: 'box' }, [['shot', { weapon: 'rifle' }]]],
    [{ type: 'shot', weapon: 'spray', hit: 'none' }, [['shot', { weapon: 'spray' }]]],
    [{ type: 'shot', weapon: 'rifle', hit: 'target', part: 'body', killed: false },
      [['shot', { weapon: 'rifle' }], ['hit', { head: false, killed: false }]]],
    [{ type: 'shot', weapon: 'sniper', hit: 'target', part: 'head', killed: true },
      [['shot', { weapon: 'sniper' }], ['hit', { head: true, killed: true }]]],
    [{ type: 'discharge', hits: 0 }, [['shot', { weapon: 'discharge' }]]],
    [{ type: 'discharge', hits: 2 }, [['shot', { weapon: 'discharge' }], ['hit', { head: false, killed: false }]]],
    [{ type: 'canThrow', weapon: 'can' }, [['canThrow', {}]]],
    [{ type: 'explosion', hits: 1, kills: 1 }, [['explosion', {}], ['hit', { head: false, killed: true }]]],
    [{ type: 'explosion', hits: 2, kills: 0 }, [['explosion', {}], ['hit', { head: false, killed: false }]]],
    [{ type: 'explosion', hits: 0, kills: 0 }, [['explosion', {}]]],
    [{ type: 'jump' }, [['jump', {}]]],
    [{ type: 'doubleJump' }, [['jump', {}]]],
    [{ type: 'wallJump' }, [['jump', {}]]],
    [{ type: 'wallrunJump' }, [['jump', {}]]],
    [{ type: 'slideStart' }, [['slide', {}]]],
    [{ type: 'pad', launch: { x: 0, y: 10, z: 0 } }, [['pad', {}]]],
    // Sem som (por enquanto): fim do deslize, aviso sem Carga, morte, dash.
    [{ type: 'slideEnd' }, []],
    [{ type: 'dryFire', weapon: 'rifle' }, []],
    [{ type: 'death' }, []],
    [{ type: 'dash' }, []],
  ];
  for (const [event, expected] of cases) {
    assert.deepEqual(soundsForEvent(event), expected, `acontecimento ${JSON.stringify(event)}`);
    const { sounds, calls } = spied();
    sounds.play(event);
    assert.deepEqual(calls, expected, `play(${event.type}) chamou ${JSON.stringify(calls)}`);
  }
});

test('o pulo de verdade da física toca o som de pulo', () => {
  const p = createPlayer({ x: 0, y: 0, z: 0 });
  stepPlayer(p, emptyInput(), floorMap, DT);
  stepPlayer(p, { ...emptyInput(), jump: true, jumpPressed: true }, floorMap, DT);
  const { sounds, calls } = spied();
  for (const e of p.events) sounds.play(e);
  assert.deepEqual(calls.map(([n]) => n), ['jump']);
});

test('cada som monta e toca nós de áudio (sem erro)', () => {
  for (const [name, detail, osc, noise] of [
    ['shot', { weapon: 'rifle' }, 1, 1],
    ['shot', { weapon: 'spray' }, 1, 1],
    ['shot', { weapon: 'sniper' }, 1, 1],
    ['shot', { weapon: 'discharge' }, 1, 1],
    ['shot', { weapon: 'arma-nova' }, 1, 1],
    ['hit', { head: false, killed: false }, 1, 0],
    ['hit', { head: true, killed: true }, 2, 0],
    ['jump', {}, 1, 0],
    ['slide', {}, 0, 1],
    ['pad', {}, 1, 0],
    ['canThrow', {}, 1, 1],
    ['explosion', {}, 1, 1],
  ]) {
    const { ctx, log } = fakeContext();
    const sounds = createSounds({ createContext: () => ctx });
    sounds.unlock();
    sounds[name](detail);
    assert.equal(log.oscillators.length, osc, `${name} ${JSON.stringify(detail)}: tons`);
    assert.equal(log.sources.length, noise, `${name} ${JSON.stringify(detail)}: chiados`);
    assert.equal(log.started, osc + noise, `${name}: todos começam a tocar`);
  }
});

test('nada toca antes do primeiro clique (unlock)', () => {
  const { ctx, log } = fakeContext();
  let created = 0;
  const sounds = createSounds({ createContext: () => { created++; return ctx; } });
  sounds.play({ type: 'jump' });
  sounds.shot({ weapon: 'rifle' });
  assert.equal(created, 0, 'o áudio não é criado sem clique');
  assert.equal(sounds.unlocked, false);
  assert.equal(log.started, 0);
  sounds.unlock();
  sounds.unlock(); // um segundo clique não cria outro áudio
  assert.equal(created, 1);
  sounds.play({ type: 'jump' });
  assert.equal(log.started, 1);
});

test('áudio suspenso volta a tocar no clique', () => {
  const { ctx } = fakeContext();
  ctx.state = 'suspended';
  let resumed = 0;
  ctx.resume = () => { resumed++; return Promise.resolve(); };
  const sounds = createSounds({ createContext: () => ctx });
  sounds.unlock();
  assert.equal(resumed, 1);
});

test('volume geral vai no nó principal', () => {
  const { ctx } = fakeContext();
  const gains = [];
  const make = ctx.createGain;
  ctx.createGain = () => { const g = make(); gains.push(g); return g; };
  const sounds = createSounds({ createContext: () => ctx });
  sounds.unlock();
  assert.equal(gains[0].gain.value, MASTER_VOLUME);
  assert.ok(MASTER_VOLUME > 0 && MASTER_VOLUME <= 1);
});

test('botão de som: desligado não toca e fica salvo no navegador', () => {
  const storage = memoryStorage();
  const { ctx, log } = fakeContext();
  const sounds = createSounds({ createContext: () => ctx, storage });
  assert.equal(sounds.enabled, true, 'começa ligado');
  sounds.unlock();
  assert.equal(sounds.toggle(), false);
  assert.equal(storage.getItem(SOUND_STORAGE_KEY), '0');
  sounds.play({ type: 'jump' });
  sounds.pad();
  assert.equal(log.started, 0, 'desligado: nada toca');
  // Outra visita: continua desligado.
  assert.equal(loadSoundEnabled(storage), false);
  assert.equal(createSounds({ createContext: () => ctx, storage }).enabled, false);
  sounds.toggle();
  sounds.play({ type: 'jump' });
  assert.equal(log.started, 1, 'ligado de novo: toca');
});

test('sem Web Audio no navegador: não quebra', () => {
  const sounds = createSounds({ createContext: () => null });
  assert.equal(sounds.unlock(), false);
  sounds.play({ type: 'shot', weapon: 'rifle', hit: 'target' });
  const throwing = createSounds({ createContext: () => { throw new Error('sem áudio'); } });
  assert.equal(throwing.unlock(), false);
  throwing.play({ type: 'jump' });
});
