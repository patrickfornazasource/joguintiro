// Bug "morrer derruba o FPS": morrer várias vezes seguidas não pode deixar nada acumulado, e a tela
// de morte nunca pode ler um tempo vazio (isso parava o jogo inteiro). A parte do desenho (objetos,
// programas de desenho, formas e imagens na placa de vídeo) é conferida no navegador por
// `npm run shot -- --morrer N`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { HEALTH, PHYSICS, WEAPONS } from '../shared/constants.js';
import { applyDamage } from '../shared/combat/health.js';
import { createLocalPlayer } from '../src/player/localPlayer.js';
import { getMap } from '../shared/maps/index.js';
import { deathScreen } from '../src/ui/combatHud.js';
import { createTracers } from '../src/world/tracers.js';
import { createProjectileMeshes } from '../src/world/projectiles.js';

const DT = PHYSICS.FIXED_DT;
const idle = { isDown: () => false, pressed: () => false };
const countObjects = (scene) => {
  let n = 0;
  scene.traverse(() => n++);
  return n;
};

test('morto por dano de fora do passo: o tempo para renascer já é um número antes do passo seguinte', () => {
  const me = createLocalPlayer({ map: getMap('treino') });
  me.step(idle, DT);
  applyDamage(me.player, 1000, null); // ex.: o servidor (F3) manda o dano entre dois passos
  // Um quadro pode ser desenhado antes do próximo passo: a tela e o painel F3 leem respawnIn.
  assert.equal(me.dead, true);
  assert.ok(Number.isFinite(me.respawnIn), `respawnIn = ${me.respawnIn}`);
  assert.equal(me.respawnIn, HEALTH.RESPAWN_DELAY);
  assert.doesNotThrow(() => me.respawnIn.toFixed(1));
  assert.equal(deathScreen(me.dead, me.respawnIn).text, `Renasce em ${HEALTH.RESPAWN_DELAY.toFixed(1).replace('.', ',')} s`);
  me.step(idle, DT); // o passo percebe a morte e começa a contar
  assert.equal(me.respawnIn, HEALTH.RESPAWN_DELAY);
});

test('vivo: sem tempo para renascer', () => {
  const me = createLocalPlayer({ map: getMap('treino') });
  me.step(idle, DT);
  assert.equal(me.respawnIn, null);
});

test('morrer e renascer 20 vezes seguidas: nada se acumula no jogador e os efeitos somem da cena', () => {
  const map = getMap('treino');
  const me = createLocalPlayer({ map });
  const scene = new THREE.Scene();
  const tracers = createTracers(scene);
  const blasts = createProjectileMeshes(scene);
  const base = countObjects(scene);
  const fire = { isDown: (a) => a === 'fire', pressed: (a) => a === 'fire' };
  const pick = (slot) => ({ isDown: () => false, pressed: (a) => a === `weapon${slot}` });
  let canMeshes = 0; // vezes em que uma lata em voo estava desenhada na hora da morte
  // Uma vida: nas ímpares atira com o Rifle (traços); nas pares lança latas e morre com uma no ar.
  const life = (k) => {
    me.step(pick(k % 2 ? 1 : 3), DT);
    for (let i = 0; i < Math.round(1 / DT); i++) {
      me.step(fire, DT);
      for (const e of me.player.events) {
        if (e.type === 'shot') tracers.add(e.origin, e.dir, e.point, e.weapon);
        if (e.type === 'explosion') blasts.explode(e.point, WEAPONS.CAN_RADIUS);
      }
      blasts.sync(me.projectiles);
      tracers.update(DT);
      blasts.update(DT);
    }
    if (blasts.count > 0) canMeshes++;
    applyDamage(me.player, 1000, null);
    // Morto até renascer, desenhando como o jogo faz a cada quadro.
    for (let i = 0; i < Math.round(HEALTH.RESPAWN_DELAY / DT) + 2; i++) {
      me.step(idle, DT);
      blasts.sync(me.projectiles);
      tracers.update(DT);
      blasts.update(DT);
    }
  };
  for (let k = 1; k <= 20; k++) {
    life(k);
    assert.equal(me.dead, false, `renasceu (morte ${k})`);
    assert.equal(me.deaths, k);
    assert.equal(me.projectiles.length, 0, 'nenhuma lata sobra depois de morrer');
    assert.equal(tracers.count + blasts.count, 0, `efeitos sobrando depois da morte ${k}`);
    assert.equal(countObjects(scene), base, `objetos na cena depois da morte ${k}`);
    assert.ok(me.player.events.length < 10, 'os eventos não se acumulam entre vidas');
  }
  assert.ok(canMeshes > 0, 'o teste chegou a morrer com lata ou explosão na tela');
});
