// F2-05: alvos de treino (bots offline) com cabeça.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TARGETS, WEAPONS, PHYSICS, PLAYER } from '../shared/constants.js';
import { box, rail } from '../shared/maps/format.js';
import { createPlayer } from '../shared/physics/player.js';
import { createCharge } from '../shared/combat/charge.js';
import { castRay } from '../shared/combat/hitscan.js';
import { createWeapon, fireRifle, rifleDamage } from '../shared/combat/weapons.js';
import { createTarget, createTargets, stepTarget, applyDamage, resolveTargetCount, targetAreas } from '../shared/combat/targets.js';
import { getMap } from '../shared/maps/index.js';
import { TARGET_TUNING_GROUPS, WEAPON_TUNING_GROUPS, tuningItem } from '../shared/tuning.js';

const DT = PHYSICS.FIXED_DT;
const floor = box(0, -0.5, 0, 400, 1, 400);
const FWD = { x: 0, y: 0, z: -1 };

function shooter({ speed = 0, y = 0 } = {}) {
  const player = createPlayer({ x: 0, y, z: 0 });
  player.vel = { x: 0, y: 0, z: -speed };
  const charge = createCharge();
  charge.value = 100;
  return { player, charge, weapon: createWeapon('rifle') };
}
/** Alvo parado num ponto (área de um ponto só: volta sempre ali). */
function still(x, z, seed = 1) {
  return createTarget({ area: { minX: x, maxX: x, minZ: z, maxZ: z, y: 0 }, seed });
}
const BODY_Y = 1.0; // altura do peito
const HEAD_Y = PLAYER.HEIGHT - TARGETS.TARGET_HEAD_HEIGHT / 2; // meio da cabeça

test('o alvo anda e pula sem sair do mapa (treino e Sandbox), e anda de verdade', () => {
  for (const id of ['treino', 'sandbox']) {
    const map = getMap(id);
    const targets = createTargets(map, 6, { seed: 7 });
    const start = targets.map((t) => ({ ...t.pos }));
    let jumps = 0;
    let maxDist = 0;
    for (let i = 0; i < 30 / DT; i++) {
      for (const [k, t] of targets.entries()) {
        stepTarget(t, map, DT);
        const a = t.brain.area; // cada alvo fica na sua área (o treino tem várias: chão e plataformas)
        jumps += t.events.filter((e) => e.type === 'jump').length;
        maxDist = Math.max(maxDist, Math.hypot(t.pos.x - start[k].x, t.pos.z - start[k].z));
        // Folga de 5 m: o alvo pode passar um pouco da área perseguindo o ponto, mas não sai dela.
        // Era 3 m, mas só passava com esta semente: no main, das sementes 1 a 40, o alvo já passava
        // até 3,35 m (Sandbox) e 4,65 m (treino), porque ele usa a física do jogador (bunny hop e
        // corrida na parede ao longo da parede atrás da área). Com a correção da corrida na parede
        // (mínimo menor, 28/11), a semente 7 passa 3,59 m no Sandbox.
        assert.ok(t.pos.x > a.minX - 5 && t.pos.x < a.maxX + 5 && t.pos.z > a.minZ - 5 && t.pos.z < a.maxZ + 5,
          `${id}: alvo ${k} saiu da área em ${t.pos.x.toFixed(1)}, ${t.pos.z.toFixed(1)}`);
        const floorY = a.y ?? 0;
        assert.ok(t.pos.y > floorY - 1 && t.pos.y < floorY + 6, `${id}: altura ${t.pos.y}`);
      }
    }
    assert.ok(jumps >= 6, `${id}: pulos em 30 s: ${jumps}`);
    assert.ok(maxDist > 5, `${id}: andou ${maxDist.toFixed(1)} m`);
  }
});

test('a mesma semente dá o mesmo caminho; outra semente, outro caminho', () => {
  const map = getMap('treino');
  const run = (seed) => {
    const t = createTarget({ area: targetAreas(map)[0], seed });
    const path = [];
    for (let i = 0; i < 10 / DT; i++) {
      stepTarget(t, map, DT);
      if (i % 60 === 0) path.push([t.pos.x, t.pos.y, t.pos.z]);
    }
    return path;
  };
  assert.deepEqual(run(42), run(42));
  assert.notDeepEqual(run(42), run(43));
});

test('morre com dano suficiente: some, o tiro passa por ele e volta em TARGET_RESPAWN_TIME com vida cheia', () => {
  const map = { boxes: [floor] };
  const t = still(0, -10);
  assert.equal(t.health, TARGETS.TARGET_HEALTH);
  applyDamage(t, 60);
  assert.equal(t.dead, false);
  applyDamage(t, 60);
  assert.equal(t.health, 0);
  assert.equal(t.dead, true);
  assert.equal(t.deaths, 1);
  // Morto, o tiro não acerta.
  assert.equal(castRay({ x: 0, y: BODY_Y, z: 0 }, FWD, 100, { targets: [t] }).kind, 'none');
  // Volta no tempo certo (nem antes, nem muito depois).
  const steps = Math.round(TARGETS.TARGET_RESPAWN_TIME / DT);
  for (let i = 0; i < steps - 1; i++) stepTarget(t, map, DT);
  assert.equal(t.dead, true, 'ainda não voltou um passo antes');
  stepTarget(t, map, DT);
  assert.equal(t.dead, false, 'voltou no passo de TARGET_RESPAWN_TIME');
  assert.equal(t.health, TARGETS.TARGET_HEALTH);
  assert.equal(castRay({ x: 0, y: BODY_Y, z: 0 }, FWD, 100, { targets: [t] }).kind, 'target');
});

test('vida mínima 0: a vida do alvo nunca fica negativa (dano enorme, tiros seguidos, tiro rápido)', () => {
  const t = still(0, -10);
  applyDamage(t, 1e6);
  assert.equal(t.health, 0);
  applyDamage(t, 50); // já morto: não muda
  assert.equal(t.health, 0);
  // Pelo Rifle: tiros seguidos na cabeça correndo rápido.
  const u = still(0, -10);
  for (let i = 0; i < 5; i++) {
    const s = shooter({ speed: 40 });
    fireRifle(s, { origin: { x: 0, y: HEAD_Y, z: 0 }, dir: FWD }, { map: { boxes: [floor] }, targets: [u] });
    assert.ok(u.health >= 0, `vida ${u.health}`);
  }
  assert.equal(u.health, 0);
  assert.equal(u.dead, true);
});

test('cabeça: o tiro diz a parte acertada e na cabeça dá HEADSHOT_MULT (1,5) vezes o dano do corpo', () => {
  assert.equal(WEAPONS.HEADSHOT_MULT, 1.5);
  const world = (t) => ({ map: { boxes: [floor] }, targets: [t] });
  for (const speed of [0, 25]) {
    const body = still(0, -10);
    const head = still(0, -10);
    const rb = fireRifle(shooter({ speed }), { origin: { x: 0, y: BODY_Y, z: 0 }, dir: FWD }, world(body));
    const rh = fireRifle(shooter({ speed }), { origin: { x: 0, y: HEAD_Y, z: 0 }, dir: FWD }, world(head));
    assert.equal(rb.part, 'body');
    assert.equal(rh.part, 'head');
    const dBody = TARGETS.TARGET_HEALTH - body.health;
    const dHead = TARGETS.TARGET_HEALTH - head.health;
    assert.ok(Math.abs(dBody - rifleDamage(speed)) < 1e-9, `corpo a ${speed} m/s: ${dBody}`);
    assert.ok(Math.abs(dHead - 1.5 * dBody) < 1e-9, `cabeça a ${speed} m/s: ${dHead} (corpo ${dBody})`);
  }
  // A linha entre corpo e cabeça fica em TARGET_HEAD_HEIGHT abaixo do topo.
  const t = still(0, -10);
  const cut = PLAYER.HEIGHT - TARGETS.TARGET_HEAD_HEIGHT;
  assert.equal(castRay({ x: 0, y: cut - 0.01, z: 0 }, FWD, 100, { targets: [t] }).part, 'body');
  assert.equal(castRay({ x: 0, y: cut + 0.01, z: 0 }, FWD, 100, { targets: [t] }).part, 'head');
  // De cima para baixo, entra pela cabeça.
  assert.equal(castRay({ x: 0, y: 10, z: -10 }, { x: 0, y: -1, z: 0 }, 100, { targets: [t] }).part, 'head');
});

test('o tiro atravessa o corrimão e acerta o alvo atrás dele (o corrimão não bloqueia)', () => {
  const t = still(0, -12);
  // Corrimão cruzando a linha do tiro, na altura do peito, entre quem atira e o alvo.
  const r = rail({ x: -3, y: BODY_Y, z: -6 }, { x: 3, y: BODY_Y, z: -6 });
  const s = shooter();
  const res = fireRifle(s, { origin: { x: 0, y: BODY_Y, z: 0 }, dir: FWD }, { map: { boxes: [floor, r] }, targets: [t] });
  assert.equal(res.hit, 'target');
  assert.equal(t.health, TARGETS.TARGET_HEALTH - WEAPONS.RIFLE_DAMAGE);
  // No mapa de treino de verdade: atirando através do corrimão da estação 9.
  const map = getMap('treino');
  const mapRail = map.boxes.find((b) => b.type === 'rail');
  const cx = (mapRail.min.x + mapRail.max.x) / 2;
  const cz = (mapRail.min.z + mapRail.max.z) / 2;
  const cy = (mapRail.min.y + mapRail.max.y) / 2;
  const behind = createTarget({ area: { minX: cx - 3, maxX: cx - 3, minZ: cz, maxZ: cz, y: 0 } });
  behind.pos.y = cy - BODY_Y; // o corpo na altura do corrimão
  const hit = castRay({ x: cx + 3, y: cy, z: cz }, { x: -1, y: 0, z: 0 }, 100, { map, targets: [behind] });
  assert.equal(hit.kind, 'target', 'o corrimão do treino não segura o tiro');
});

test('?alvos=N: padrão nenhum no Sandbox e alguns no treino; N vale nos dois, até o máximo', () => {
  const sandbox = getMap('sandbox');
  const treino = getMap('treino');
  assert.equal(resolveTargetCount('', sandbox), 0);
  // No treino: um alvo por área (chão e plataformas), ou TARGET_TRAINING_COUNT se for maior.
  const trainingDefault = Math.max(TARGETS.TARGET_TRAINING_COUNT, targetAreas(treino).length);
  assert.equal(resolveTargetCount('?mapa=treino', treino), trainingDefault);
  assert.ok(TARGETS.TARGET_TRAINING_COUNT > 0);
  assert.equal(resolveTargetCount('?alvos=3', sandbox), 3);
  assert.equal(resolveTargetCount('?mapa=treino&alvos=0', treino), 0);
  assert.equal(resolveTargetCount('?alvos=999', treino), TARGETS.TARGET_MAX_COUNT);
  assert.equal(resolveTargetCount('?alvos=-2', treino), 0);
  assert.equal(resolveTargetCount('?alvos=abc', treino), trainingDefault);
  assert.equal(createTargets(treino, 4).length, 4);
  assert.equal(createTargets({ boxes: [] }, 4).length, 0, 'mapa sem área de alvos');
});

test('painel F4: grupo "Alvos de treino" com todos os números dos alvos; cabeça no grupo do Rifle', () => {
  const keys = TARGET_TUNING_GROUPS.flatMap((g) => g.items.map(([k]) => k));
  assert.deepEqual([...keys].sort(), Object.keys(TARGETS).sort());
  for (const k of keys) assert.ok(tuningItem(k).label && tuningItem(k).unit, k);
  assert.ok(WEAPON_TUNING_GROUPS.flatMap((g) => g.items.map(([k]) => k)).includes('HEADSHOT_MULT'));
});
