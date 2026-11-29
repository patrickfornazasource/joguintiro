import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PHYSICS, PLAYER, MOVE } from '../shared/constants.js';
import { validateMap } from '../shared/maps/format.js';
import { getMap } from '../shared/maps/index.js';
import { BOX_TYPES } from '../shared/maps/format.js';
import { treino as M, TREINO_CORRIDOR as CO, TREINO_TOWER as S, TREINO_RANGE as R } from '../shared/maps/treino.js';
import { createTargets, stepTarget, targetAreas, resolveTargetCount } from '../shared/combat/targets.js';
import { castRay } from '../shared/combat/hitscan.js';
import { createPlayer, stepPlayer, emptyInput } from '../shared/physics/player.js';
import { createLocalPlayer } from '../src/player/localPlayer.js';
import { createCircuitTimer, formatTime, BEST_KEY_PREFIX } from '../src/ui/timer.js';
import { searchEscapes } from './helpers/escape-search.js';
import { uvStates } from './helpers/uv-states.js';
import { searchClimb } from './helpers/climb-search.js';

const DT = PHYSICS.FIXED_DT;
const input = (over = {}) => ({ ...emptyInput(), ...over });
const has = (p, type) => p.events.some((e) => e.type === type);
const EAST_YAW = M.spawns[2].yaw; // olhando para +x

/** Jogador parado no ponto de nascimento da estação k (1 a 11). */
function atStation(k) {
  const s = M.spawns[k - 1];
  const p = createPlayer(s);
  stepPlayer(p, input({ yaw: s.yaw }), M, DT);
  return { p, yaw: s.yaw };
}

test('validateMap aceita o mapa de treino; ?mapa=treino o escolhe', () => {
  assert.deepEqual(validateMap(M).errors, []);
  assert.equal(getMap('treino'), M);
});

test('11 estações (10 da volta e a de Tinta UV): 11 pontos de nascimento, 11 placas, cronômetro com largada e chegada', () => {
  assert.equal(M.spawns.length, 11);
  assert.equal(M.signs.length, 11);
  M.signs.forEach((s, i) => assert.ok(s.title.startsWith(`${i + 1} `), s.title));
  assert.ok(M.timer.start && M.timer.finish);
});

test('cada ponto de nascimento começa de pé, sem cair (estações jogáveis)', () => {
  for (let k = 1; k <= M.spawns.length; k++) {
    const s = M.spawns[k - 1];
    const p = createPlayer(s);
    for (let i = 0; i < 30; i++) stepPlayer(p, emptyInput(), M, DT);
    assert.equal(p.onGround, true, `estação ${k}`);
    assert.ok(Math.abs(p.pos.y - s.y) < 1e-6, `estação ${k}: y ${p.pos.y}`);
  }
});

test('estação 4: entradas roteirizadas atravessam o corredor das 4 paredes sem tocar o chão', () => {
  const { p, yaw } = atStation(4);
  p.vel = { x: -1.5, y: 0, z: -12 }; // correndo para o corredor, puxando para a parede da esquerda
  let starts = 0;
  let touchedFloor = false;
  for (let i = 0; i < 6 / DT; i++) {
    let inp = input({ moveZ: 1, yaw, jump: i === 0, jumpPressed: i === 0 });
    // pula para a próxima parede 0,05 s depois de grudar; na última, só corre até o fim
    if (p.wallrun && p.wallrun.time > 0.05 && starts < CO.walls.length) inp = input({ moveZ: 1, yaw, jump: true, jumpPressed: true });
    stepPlayer(p, inp, M, DT);
    if (has(p, 'wallrunStart')) starts++;
    if (p.onGround && p.pos.y < 1) touchedFloor = true;
    if (i > 5 && p.onGround) break;
  }
  assert.equal(starts, 4, `paredes: ${starts}`);
  assert.equal(touchedFloor, false, 'não tocou o chão');
  assert.ok(Math.abs(p.pos.y - CO.height) < 1e-9 && p.pos.z < CO.endZ, `pousou na plataforma de chegada: ${p.pos.y}, ${p.pos.z}`);
});

test('estação 6 (salto da torre): da torre, saltando ou só andando para a direita, cai na plataforma do outro lado do vão', () => {
  // O slam foi removido (Teste humano #1). A estação agora é um salto simples, que funciona
  // em toda a borda da torre: com pulo, sem pulo (só andando) e com pulo duplo.
  const run = (z, mode) => {
    const p = createPlayer({ x: 72, y: S.perch.top, z, yaw: 0 });
    stepPlayer(p, input({ yaw: 0 }), M, DT);
    let jumped = false;
    let doubled = false;
    for (let i = 0; i < 5 / DT; i++) {
      const edge = p.pos.x > S.perch.maxX - 0.6 && p.onGround && p.pos.y > S.perch.top - 0.1;
      const jump = mode !== 'andando' && edge && !jumped;
      if (jump) jumped = true;
      const dbl = mode === 'duplo' && jumped && !doubled && !p.onGround && p.vel.y < 0.5;
      if (dbl) doubled = true;
      stepPlayer(p, input({ moveX: 1, yaw: 0, jump: jump || dbl, jumpPressed: jump || dbl }), M, DT);
      if (p.onGround && p.pos.y < S.perch.top - 0.1) return Math.abs(p.pos.y - S.target.top) < 1e-9 && p.pos.x >= S.target.minX;
    }
    return false;
  };
  for (const z of [-33.5, -32, -30.5]) {
    for (const mode of ['pulo', 'andando', 'duplo']) assert.ok(run(z, mode), `z = ${z}, ${mode}`);
  }
});

test('estação 7: o vão pede pulo + duplo + dash (só pulo + duplo cai)', () => {
  const tryCross = (useDash) => {
    const { p, yaw } = atStation(7);
    let jumped = false;
    let doubled = false;
    let dashed = false;
    for (let i = 0; i < 5 / DT; i++) {
      if ((jumped && p.onGround && i > 5) || p.pos.y < -2) break;
      let inp = input({ moveZ: 1, yaw });
      if (!jumped && p.pos.x < 43.6 && p.onGround) {
        jumped = true;
        inp = input({ moveZ: 1, yaw, jump: true, jumpPressed: true });
      } else if (jumped && !doubled && p.vel.y < 0.5) {
        doubled = true;
        inp = input({ moveZ: 1, yaw, jump: true, jumpPressed: true });
      } else if (useDash && doubled && !dashed && p.vel.y < 0) {
        dashed = true;
        inp = input({ moveZ: 1, yaw, dashPressed: true });
      }
      stepPlayer(p, inp, M, DT);
    }
    return p.pos.x < 32 && p.pos.y > -0.1;
  };
  assert.equal(tryCross(true), true, 'com dash atravessa');
  assert.equal(tryCross(false), false, 'sem dash cai');
});

test('estação 8: as plataformas de salto levam uma à outra até o outro lado', () => {
  const { p, yaw } = atStation(8);
  let pads = 0;
  for (let i = 0; i < 8 / DT; i++) {
    stepPlayer(p, input({ moveZ: pads ? 0 : 1, yaw }), M, DT);
    pads += p.events.filter((e) => e.type === 'pad').length;
    if ((pads >= 4 && p.onGround) || p.pos.y < -3) break;
  }
  assert.equal(pads, 4);
  assert.ok(p.pos.x < -40 && p.onGround && p.pos.y === 0, `do outro lado: ${p.pos.x}`);
});

test('cair num fosso: renasce na estação mais perto (e R faz o mesmo)', () => {
  const me = createLocalPlayer({ map: M, spawnIndex: 6 }); // estação 7
  const keys = (...held) => ({ isDown: (a) => held.includes(a), pressed: () => false });
  for (let i = 0; i < 8 / DT && me.respawns === 0; i++) me.step(keys('forward'), DT); // corre e cai no vão
  assert.equal(me.respawns, 1);
  assert.deepEqual(me.player.pos, { x: M.spawns[6].x, y: M.spawns[6].y, z: M.spawns[6].z }, 'de volta à estação 7');
  me.player.pos = { x: -70, y: 0, z: -30 }; // perto da estação 9
  me.respawnNearest();
  assert.deepEqual(me.player.pos, { x: M.spawns[8].x, y: M.spawns[8].y, z: M.spawns[8].z }, 'R: estação 9');
});

test('cronômetro: sair da largada começa, passar pelos corredores e chegar termina e guarda o melhor tempo', () => {
  const data = new Map();
  const storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
  const t = createCircuitTimer(M.timer, { mapId: 'treino', storage });
  const startPos = { x: -92, y: 0, z: 77 };
  const outside = { x: -70, y: 0, z: 77 };
  const east = { x: 77, y: 0, z: 0 };
  const south = { x: 0, y: 0, z: -77 };
  const west = { x: -77, y: 0, z: -20 };
  const finishPos = { x: -77, y: 0, z: 45 };
  const lap = (t0, tEnd) => {
    t.update(startPos, t0);
    t.update(outside, t0 + 1);
    t.update(east, t0 + 10);
    t.update(south, t0 + 20);
    t.update(west, t0 + 30);
    return t.update(finishPos, tEnd);
  };
  assert.equal(t.update(startPos, 0), null);
  assert.equal(t.state, 'armed');
  assert.deepEqual(t.update(outside, 1), { type: 'start' });
  t.update(east, 10);
  t.update(south, 20);
  t.update(west, 30);
  assert.equal(t.update(finishPos, 61.5).type, 'finish');
  assert.equal(t.elapsed, 60.5);
  assert.equal(t.best, 60.5);
  assert.equal(data.get(BEST_KEY_PREFIX + 'treino'), '60.5');
  // Segunda volta mais lenta: não troca o recorde.
  const slow = lap(100, 200);
  assert.equal(slow.record, false);
  assert.equal(t.best, 60.5);
  // O recorde salvo volta ao abrir de novo.
  const again = createCircuitTimer(M.timer, { mapId: 'treino', storage });
  assert.equal(again.best, 60.5);
  // Chegar sem ter largado não conta.
  const fresh = createCircuitTimer(M.timer, { mapId: 'x', storage });
  assert.equal(fresh.update(finishPos, 5), null);
  assert.equal(formatTime(62.346), '1:02,35');
  assert.equal(formatTime(9.5), '9,50');
});

test('cronômetro: chegar sem passar pelas estações não conta (nem salva recorde)', () => {
  const data = new Map();
  const storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
  // O atalho do Revisor: sair da faixa verde para o sul e entrar logo na vermelha (0,33 s).
  const u = createCircuitTimer(M.timer, { mapId: 'treino', storage });
  u.update({ x: -92, y: 0, z: 60 }, 0);
  assert.deepEqual(u.update({ x: -92, y: 0, z: 53 }, 0.2), { type: 'start' });
  assert.equal(u.update({ x: -92, y: 0, z: 45 }, 0.33), null, 'chegada sem passar pelos corredores não termina');
  assert.equal(u.state, 'running');
  assert.equal(u.best, null);
  assert.equal(data.size, 0, 'nada salvo');
  // Fora de ordem também não vale: oeste antes de leste e sul.
  u.update({ x: -77, y: 0, z: -20 }, 5);
  u.update({ x: 77, y: 0, z: 0 }, 10);
  u.update({ x: 0, y: 0, z: -77 }, 20);
  assert.equal(u.update({ x: -92, y: 0, z: 45 }, 30), null, 'faltou o oeste depois do sul');
  u.update({ x: -77, y: 0, z: -20 }, 40);
  assert.equal(u.update({ x: -92, y: 0, z: 45 }, 50).type, 'finish');
});

test('estação 3: por cima do teto baixo não passa (pulo, duplo e dash, sem deslizar)', () => {
  let passed = 0;
  let tries = 0;
  // Começa depois dos fossos da estação 2 (x > 12), correndo a 12 ou 20 m/s.
  for (let jumpX = 14; jumpX <= 21.5; jumpX += 0.5) {
    for (const z of [56, 65, 77.5, 90, 99]) {
      for (const [useDash, speed] of [[false, 12], [true, 12], [false, 20], [true, 20]]) {
        tries++;
        const p = createPlayer({ x: 13, y: 0, z, yaw: EAST_YAW });
        p.vel = { x: speed, y: 0, z: 0 };
        let jumped = false;
        let doubled = false;
        let dashed = false;
        for (let i = 0; i < 4 / DT; i++) {
          let inp = input({ moveZ: 1, yaw: EAST_YAW });
          if (!jumped && p.onGround && p.pos.x >= jumpX) {
            jumped = true;
            inp = input({ moveZ: 1, yaw: EAST_YAW, jump: true, jumpPressed: true });
          } else if (jumped && !doubled && p.vel.y < 0.5) {
            doubled = true;
            inp = input({ moveZ: 1, yaw: EAST_YAW, jump: true, jumpPressed: true });
          } else if (useDash && doubled && !dashed) {
            dashed = true;
            inp = input({ moveZ: 1, yaw: EAST_YAW, dashPressed: true });
          }
          stepPlayer(p, inp, M, DT);
          assert.equal(p.sliding, false);
          if (p.pos.x > 38) break;
        }
        if (p.pos.x > 38) passed++;
      }
    }
  }
  assert.equal(passed, 0, `${passed} de ${tries} passaram sem deslizar`);
  // Deslizando, passa.
  const { p, yaw } = atStation(3);
  p.vel = { x: 12, y: 0, z: 0 };
  let slid = false;
  for (let i = 0; i < 6 / DT && p.pos.x <= 38.5; i++) {
    const press = !slid && p.pos.x > 19;
    if (press) slid = true;
    stepPlayer(p, input({ moveZ: 1, yaw, crouch: slid, crouchPressed: press }), M, DT);
  }
  assert.ok(p.pos.x > 38.5, `deslizando atravessa: x = ${p.pos.x}`);
});

test('estação 9: roteiro simples (W na escada, no alto W + D) desce o corrimão', () => {
  for (const pullAt of [-38.9, -38.5, -37, -35]) {
    const { p, yaw } = atStation(9);
    let rode = false;
    for (let i = 0; i < 10 / DT; i++) {
      const right = p.pos.y > 2.9 && p.pos.z >= pullAt;
      stepPlayer(p, input({ moveZ: 1, moveX: right ? 1 : 0, yaw }), M, DT);
      if (has(p, 'railStart')) rode = true;
      if (has(p, 'railEnd')) break;
    }
    assert.ok(rode, `puxando D em z = ${pullAt}: pegou o corrimão`);
    assert.ok(p.pos.z > -16, `chegou ao fim do corrimão: z = ${p.pos.z.toFixed(2)}`);
  }
});

test('nada sai do mapa a partir das estações (varredura: pulo, duplo, dash, pulo na parede)', () => {
  const starts = M.spawns.map((s) => ({ x: s.x, y: s.y, z: s.z }));
  starts.push({ x: 73.4, y: S.perch.top, z: (S.perch.minZ + S.perch.maxZ) / 2 }); // alto da torre (estação 6)
  starts.push({ x: 77, y: 3.5, z: -16.5 }); // alto da torre de pulo na parede
  // F4-02: com a Tinta UV acesa (sólida) e apagada.
  for (const [uv, m] of uvStates(M)) {
    const r = searchEscapes(m, starts, 100); // faces internas das paredes externas em ±100
    assert.deepEqual(r.escapes, [], `${uv}: saiu em ${r.escapes.length} de ${r.tries}`);
  }
});

// ---- Revisão do #39: entrada na corrida na parede andando e pulando com W + A (estação 4) ----
// Com o arranque mais lento no chão (GROUND_ACCEL 4), o empurrão para o lado no passo do pulo
// caiu de 0,74 para 0,19 m/s e o jogador pousava antes da parede. O passo do pulo usa
// JUMP_STEER_ACCEL (16), sem mexer no arranque no chão.
/** Da plataforma da estação 4, a `gap` m da parede da esquerda: anda `walk` s com W e pula com W + A. */
function station4Entry(gap, walk, cfg = MOVE) {
  const s = M.spawns[3];
  const p = createPlayer({ ...s, x: CO.leftFace + PLAYER.RADIUS + gap }, cfg);
  stepPlayer(p, input({ yaw: s.yaw }), M, DT, cfg);
  const J = Math.round(walk / DT);
  for (let i = 0; i < 3 / DT; i++) {
    const jump = i === J;
    stepPlayer(p, input({ moveZ: 1, moveX: i >= J ? -1 : 0, yaw: s.yaw, jump, jumpPressed: jump }), M, DT, cfg);
    if (has(p, 'wallrunStart')) return true;
  }
  return false;
}

test('estação 4: andando 0,62 s e pulando com W + A a 0,6 m da parede entra na corrida na parede', () => {
  assert.equal(station4Entry(0.6, 0.62), true);
  // O mesmo pulo com o empurrão lento do chão (o defeito) não chega à parede.
  assert.equal(station4Entry(0.6, 0.62, { ...MOVE, JUMP_STEER_ACCEL: MOVE.GROUND_ACCEL }), false);
});

test('estação 4 do jeito da placa: 15 tentativas (3 distâncias x 5 tempos de corrida) entram como antes', () => {
  const count = (cfg) => {
    let n = 0;
    for (const gap of [0.3, 0.6, 0.9]) for (const walk of [0.3, 0.4, 0.5, 0.62, 0.8]) if (station4Entry(gap, walk, cfg)) n++;
    return n;
  };
  // Medido: 11/15 agora, 11/15 com o arranque antigo (14) e 7/15 com o defeito.
  const now = count(MOVE);
  assert.ok(now >= 10, `entradas: ${now}/15`);
  assert.equal(now, count({ ...MOVE, GROUND_ACCEL: 14 }), 'igual ao arranque antigo');
  assert.ok(count({ ...MOVE, JUMP_STEER_ACCEL: MOVE.GROUND_ACCEL }) < now, 'o defeito entrava menos');
});

// ---- Área dos alvos com paredes de corrida e faixa de deslize (pedido do dono no teste da F2) ----
const AREAS = targetAreas(M);
const center = (a) => ({ x: (a.minX + a.maxX) / 2, y: a.y ?? 0, z: (a.minZ + a.maxZ) / 2 });

/** Vê o peito de um alvo no meio da área `a` a partir do olho em `eye` (nenhuma caixa no caminho)? */
function sees(eye, a) {
  const c = center(a);
  const to = { x: c.x - eye.x, y: c.y + 1.2 - eye.y, z: c.z - eye.z };
  const d = Math.hypot(to.x, to.y, to.z);
  const hit = castRay(eye, { x: to.x / d, y: to.y / d, z: to.z / d }, d, { map: M });
  return hit.kind === 'none';
}

test('área dos alvos: duas paredes de corrida boas (20 m, 6 m de altura) com alvos perto', () => {
  assert.equal(R.walls.length, 2);
  for (const w of R.walls) {
    const b = M.boxes.find((x) => x.type === BOX_TYPES.WALLRUN && Math.abs((x.min.x + x.max.x) / 2 - w.x) < 1e-9 && x.min.z === w.minZ && x.max.z === w.maxZ);
    assert.ok(b, `parede em x = ${w.x}`);
    // Comprimento: a corrida inteira (WALLRUN_MAX_TIME) a 12 m/s cabe quase toda nela.
    assert.ok(b.max.z - b.min.z >= 0.9 * 12 * MOVE.WALLRUN_MAX_TIME, `comprimento ${b.max.z - b.min.z}`);
    assert.ok(b.max.y >= 5 && b.min.y <= 0, `altura ${b.max.y}`);
    // Alvos perto: áreas de alvos a até 12 m da face de corrida, do lado certo.
    const sign = w.side === 'east' ? 1 : -1;
    const near = AREAS.filter((a) => {
      const c = center(a);
      const dx = (c.x - w.face) * sign;
      return dx > 0 && dx < 12 && c.z > w.minZ - 10 && c.z < w.maxZ + 10;
    });
    assert.ok(near.length >= 2, `parede em x = ${w.x}: ${near.length} áreas de alvos perto`);
  }
});

test('área dos alvos: alvos no chão e em plataformas de alturas variadas, perto e longe', () => {
  const heights = [...new Set(AREAS.map((a) => a.y ?? 0))].sort((a, b) => a - b);
  assert.ok(heights.includes(0), 'alvos no chão');
  assert.ok(heights.filter((h) => h > 0).length >= 3, `alturas: ${heights}`);
  assert.ok(Math.max(...heights) >= 4, `mais alta: ${Math.max(...heights)}`);
  // Cada área elevada fica em cima de um bloco sólido do mapa (o alvo não nasce no ar).
  for (const a of AREAS.filter((x) => (x.y ?? 0) > 0)) {
    const c = center(a);
    const under = M.boxes.find((b) => b.type === BOX_TYPES.SOLID && b.max.y === a.y && b.min.x <= a.minX && b.max.x >= a.maxX && b.min.z <= a.minZ && b.max.z >= a.maxZ);
    assert.ok(under, `plataforma sob a área em ${c.x}, ${c.z}`);
  }
  // Perto e longe de quem entra na faixa de deslize (fim do corrimão).
  const entry = { x: -79, z: R.slideLane.minZ };
  const dist = AREAS.map((a) => Math.hypot(center(a).x - entry.x, center(a).z - entry.z));
  assert.ok(Math.min(...dist) < 15 && Math.max(...dist) > 35, `distâncias: ${dist.map((d) => d.toFixed(0))}`);
  // Sem ?alvos=N: pelo menos um alvo por área.
  assert.ok(resolveTargetCount('', M) >= AREAS.length);
});

test('área dos alvos: faixa de deslize lisa e livre (chão inteiro, nada no caminho) e dá para deslizar nela', () => {
  const L = R.slideLane;
  // A faixa aparece no chão (marca colorida) e começa onde o corrimão da estação 9 termina.
  assert.ok(M.marks.some((m) => m.minX === L.minX && m.maxX === L.maxX && m.minZ === L.minZ && m.maxZ === L.maxZ), 'marca da faixa');
  assert.ok(L.minX < -79.4 && L.maxX > -79.4 && L.minZ <= -12, 'o corrimão desemboca na faixa');
  for (const b of M.boxes) {
    if (b.type === BOX_TYPES.RAIL || b.max.y <= 0) continue;
    const overlap = b.min.x < L.maxX && b.max.x > L.minX && b.min.z < L.maxZ && b.max.z > L.minZ && b.min.y < 2.5;
    assert.ok(!overlap, `caixa no caminho da faixa: ${JSON.stringify(b.min)}`);
  }
  // Desliza do começo da faixa para +z, abaixado, sem sair dela.
  const p = createPlayer({ x: (L.minX + L.maxX) / 2, y: 0, z: L.minZ + 1, yaw: Math.PI });
  stepPlayer(p, input({ yaw: Math.PI }), M, DT);
  p.vel = { x: 0, y: 0, z: 12 };
  let slideTime = 0;
  for (let i = 0; i < 2 / DT; i++) {
    stepPlayer(p, input({ moveZ: 1, yaw: Math.PI, crouch: true, crouchPressed: i === 0 }), M, DT);
    if (p.sliding) slideTime += DT;
    assert.ok(p.onGround && p.pos.y === 0, `no chão liso: y = ${p.pos.y}`);
    assert.ok(p.pos.x > L.minX && p.pos.x < L.maxX && p.pos.z < L.maxZ, 'dentro da faixa');
  }
  assert.ok(slideTime > 1, `deslizou ${slideTime.toFixed(2)} s`);
  // Da faixa, abaixado (olho a ~1 m), vê alvos dos dois lados.
  const eye = { x: -79, y: 1, z: 10 };
  const seen = AREAS.filter((a) => sees(eye, a));
  assert.ok(seen.some((a) => center(a).x < -81) && seen.some((a) => center(a).x > -77), `vê ${seen.length} áreas`);
});

test('área dos alvos: corre em cada parede (pulo simples: ~1 s, uns 8 m) e, correndo, vê alvos no chão e no alto', () => {
  for (const w of R.walls) {
    const sign = w.side === 'east' ? 1 : -1; // a face de corrida olha para +x (leste) ou -x (oeste)
    const yaw = Math.PI; // correndo para +z
    // Olhando para +z, a direita é -x: a parede oeste fica à direita (D), a leste à esquerda (A).
    const toWall = sign === 1 ? 1 : -1;
    const p = createPlayer({ x: w.face + sign * (PLAYER.RADIUS + 0.4), y: 0, z: w.minZ - 1.5, yaw });
    stepPlayer(p, input({ yaw }), M, DT);
    p.vel = { x: 0, y: 0, z: 11 };
    let onWall = 0;
    let runFrom = null;
    const seenWhileRunning = new Set();
    const J = Math.round(0.05 / DT);
    for (let i = 0; i < 3 / DT; i++) {
      const jump = i === J;
      stepPlayer(p, input({ moveZ: 1, moveX: i >= J ? toWall : 0, yaw, jump, jumpPressed: jump }), M, DT);
      if (p.wallrun) {
        onWall += DT;
        runFrom ??= p.pos.z;
        const eye = { x: p.pos.x, y: p.pos.y + PLAYER.EYE_HEIGHT, z: p.pos.z };
        AREAS.forEach((a, k) => sees(eye, a) && seenWhileRunning.add(k));
      }
      if (onWall > 0 && !p.wallrun) break;
    }
    // Um pulo simples a partir do chão dá ~1 s na parede (a corrida quase não cai, mas começa a
    // ~1,3 m); com pulo duplo ou vindo de uma plataforma dura mais (até WALLRUN_MAX_TIME).
    assert.ok(onWall > 0.7, `parede em x = ${w.x}: correu ${onWall.toFixed(2)} s`);
    assert.ok(p.pos.z - runFrom > 6, `parede em x = ${w.x}: correu ${(p.pos.z - runFrom).toFixed(1)} m`);
    const seen = [...seenWhileRunning].map((k) => AREAS[k].y ?? 0);
    assert.ok(seen.includes(0) && seen.some((y) => y > 0), `parede em x = ${w.x}: viu alturas ${seen}`);
  }
});

test('alvos nas plataformas ficam lá em cima (e quem cai da beira volta para a plataforma)', () => {
  const targets = createTargets(M, AREAS.length, { seed: 3 });
  for (let i = 0; i < 40 / DT; i++) {
    for (const t of targets) {
      stepTarget(t, M, DT);
      const y = t.brain.area.y ?? 0;
      if (y > 0 && t.onGround) assert.ok(Math.abs(t.pos.y - y) < 1e-6, `alvo da plataforma de ${y} m parado a ${t.pos.y.toFixed(2)} m`);
    }
  }
  // Empurrado para fora da beira: cai no chão e volta para cima da plataforma.
  const high = targets.find((t) => (t.brain.area.y ?? 0) >= 4);
  const pl = R.platforms.find((x) => x.top === high.brain.area.y);
  high.pos = { x: pl.maxX + PLAYER.RADIUS + 0.2, y: pl.top, z: (pl.minZ + pl.maxZ) / 2 }; // já fora da beira
  high.vel = { x: 3, y: 0, z: 0 };
  let left = false;
  let back = false;
  for (let i = 0; i < 5 / DT && !back; i++) {
    stepTarget(high, M, DT);
    if (high.pos.y < high.brain.area.y - 0.5) left = true;
    back = left && high.onGround && Math.abs(high.pos.y - high.brain.area.y) < 1e-6;
  }
  assert.ok(left, 'caiu da plataforma');
  assert.ok(back, 'voltou para a plataforma');
});

test('nada sai do mapa a partir da área dos alvos (faixa, alto das paredes de corrida e das plataformas)', () => {
  const starts = [
    { x: -79, y: 0, z: -10 },
    { x: -79, y: 0, z: 30 },
    ...R.walls.map((w) => ({ x: w.x, y: w.height, z: (w.minZ + w.maxZ) / 2 })),
    ...R.platforms.map((pl) => ({ x: (pl.minX + pl.maxX) / 2, y: pl.top, z: (pl.minZ + pl.maxZ) / 2 })),
  ];
  for (const [uv, m] of uvStates(M)) {
    const r = searchEscapes(m, starts, 100);
    assert.deepEqual(r.escapes, [], `${uv}: saiu em ${r.escapes.length} de ${r.tries}`);
  }
});

test('escalada na área dos alvos: junto das paredes de corrida, das plataformas e da parede externa não sai do mapa', () => {
  const starts = [
    { x: -96, y: 0, z: 10 }, // entre a parede de corrida oeste e a parede externa (vão de ~8 m)
    { x: -89, y: 0, z: 10 }, // face de corrida da parede oeste
    { x: -59, y: 0, z: 16 }, // entre a parede de corrida leste e o bloco central
    { x: -64, y: 0, z: 16 }, // face de corrida da parede leste
    { x: -88, y: 0, z: -1 }, // entre a plataforma alta e a parede oeste
    { x: -66, y: 0, z: 28 }, // entre a parede leste e a plataforma mais alta
    ...R.platforms.map((pl) => ({ x: (pl.minX + pl.maxX) / 2, y: pl.top, z: (pl.minZ + pl.maxZ) / 2 })),
  ];
  let best = 0;
  for (const [uv, m] of uvStates(M)) {
    for (const [i, s] of starts.entries()) {
      const shape = { map: m, area: { x0: s.x - 2, x1: s.x + 2, z0: s.z - 2, z1: s.z + 2 } };
      const r = searchClimb(shape, { tries: 50, seed: i + 1, startY: s.y, limit: 100 });
      assert.equal(r.escapes, 0, `${uv}: saiu do mapa a partir de ${JSON.stringify(s)}`);
      best = Math.max(best, r.height);
    }
  }
  // Paredes externas e bloco central: 20 m e 18 m. A escalada aqui fica bem abaixo.
  assert.ok(best < 18 - 2, `altura máxima ${best.toFixed(2)} m`);
});
