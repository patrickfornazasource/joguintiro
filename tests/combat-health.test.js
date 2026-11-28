// F2-09: morte e renascimento. Dano, morte uma vez só, ponto de nascimento longe dos inimigos,
// renascer com vida e Carga cheias, queda continua como antes e regeneração da vida.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HEALTH, PHYSICS, PLAYER, CHARGE, TARGETS } from '../shared/constants.js';
import { initHealth, applyDamage, stepHealth, chooseSpawn } from '../shared/combat/health.js';
import { applyDamage as targetApplyDamage, createTarget, createRng } from '../shared/combat/targets.js';
import { createLocalPlayer } from '../src/player/localPlayer.js';
import { getMap } from '../shared/maps/index.js';
import { deathScreen } from '../src/ui/combatHud.js';
import { HEALTH_TUNING_GROUPS, TUNING_SETS } from '../shared/tuning.js';

const DT = PHYSICS.FIXED_DT;
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;
const idle = { isDown: () => false, pressed: () => false };
const body = () => initHealth({ pos: { x: 0, y: 0, z: 0 }, events: [] });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

test('dano tira vida e guarda quem causou; dano zero ou negativo não faz nada', () => {
  const b = body();
  const killer = { name: 'alguém' };
  assert.equal(b.health, PLAYER.MAX_HEALTH);
  assert.equal(applyDamage(b, 30, killer), 30);
  assert.equal(b.health, PLAYER.MAX_HEALTH - 30);
  assert.equal(b.dead, false);
  assert.equal(applyDamage(b, 0, killer), 0);
  assert.equal(applyDamage(b, -5, killer), 0);
  assert.equal(b.health, PLAYER.MAX_HEALTH - 30);
});

test('vida 0 mata uma vez só: um evento de morte, com quem matou; morto não leva mais dano', () => {
  const b = body();
  const killer = { name: 'alguém' };
  applyDamage(b, 60, killer);
  assert.equal(applyDamage(b, 60, killer), 40, 'só vale o que restava');
  assert.equal(b.health, 0);
  assert.equal(b.dead, true);
  assert.equal(b.deaths, 1);
  assert.equal(b.killedBy, killer);
  assert.equal(applyDamage(b, 50, { name: 'outro' }), 0, 'morto não leva dano');
  const deaths = b.events.filter((e) => e.type === 'death');
  assert.equal(deaths.length, 1, 'sem morte dupla');
  assert.equal(deaths[0].killer, killer);
  assert.equal(b.deaths, 1);
  assert.equal(b.killedBy, killer, 'quem matou não muda depois');
});

test('os alvos de treino usam a mesma regra de morte (com evento e quem matou)', () => {
  assert.equal(targetApplyDamage, applyDamage);
  const t = createTarget({ area: { minX: 0, maxX: 0, minZ: -10, maxZ: -10, y: 0 }, seed: 1 });
  const me = { name: 'eu' };
  applyDamage(t, TARGETS.TARGET_HEALTH + 5, me);
  assert.equal(t.dead, true);
  assert.equal(t.killedBy, me);
  assert.equal(t.events.filter((e) => e.type === 'death').length, 1);
});

test('ponto de nascimento: o mais longe do inimigo vivo mais perto; mortos não contam; empate com sorteio', () => {
  const spawns = [{ x: 0, y: 0, z: 0 }, { x: 20, y: 0, z: 0 }, { x: 40, y: 0, z: 0 }];
  const at = (x) => ({ pos: { x, y: 0, z: 0 }, dead: false });
  assert.equal(chooseSpawn(spawns, [at(1)]), spawns[2]);
  assert.equal(chooseSpawn(spawns, [at(39)]), spawns[0]);
  // Dois inimigos nas pontas: o do meio é o mais longe do inimigo mais perto (20 m).
  assert.equal(chooseSpawn(spawns, [at(0), at(40)]), spawns[1]);
  // Inimigo morto não conta.
  assert.equal(chooseSpawn(spawns, [{ ...at(1), dead: true }, at(39)]), spawns[0]);
  // Empate (ninguém vivo): sem sorteio, o primeiro; com sorteio, a mesma semente dá o mesmo ponto
  // e sementes diferentes chegam a todos os pontos.
  assert.equal(chooseSpawn(spawns, []), spawns[0]);
  assert.equal(chooseSpawn(spawns, [], createRng(5)), chooseSpawn(spawns, [], createRng(5)));
  const seen = new Set();
  for (let s = 1; s <= 50; s++) seen.add(chooseSpawn(spawns, [], createRng(s)));
  assert.equal(seen.size, spawns.length);
});

test('jogador local: vida 0 mata, fica "você caiu" por RESPAWN_DELAY e renasce longe dos alvos, com vida e Carga cheias', () => {
  const map = getMap('treino');
  assert.ok(map.spawns.length >= 2);
  // Um alvo em cima do primeiro ponto de nascimento.
  const targets = [{ pos: { ...map.spawns[0] }, dead: false, health: 100 }];
  const scoreOf = (s) => dist(s, targets[0].pos);
  const far = Math.max(...map.spawns.map(scoreOf));
  const me = createLocalPlayer({ map, targets, spawnIndex: 0 });
  me.step(idle, DT);
  me.charge.value = 0;
  applyDamage(me.player, 1000, me.player);
  me.step(idle, DT); // percebe a morte
  assert.equal(me.dead, true);
  assert.equal(me.deaths, 1);
  assert.ok(near(me.respawnIn, HEALTH.RESPAWN_DELAY));
  assert.equal(deathScreen(me.dead, me.respawnIn).show, true);
  const respawnsBefore = me.respawns;
  const deadPos = { ...me.player.pos };
  const steps = Math.round(HEALTH.RESPAWN_DELAY / DT);
  for (let i = 0; i < steps - 1; i++) me.step({ isDown: (a) => a === 'forward', pressed: () => false }, DT);
  assert.equal(me.dead, true, 'ainda morto um passo antes');
  assert.deepEqual(me.player.pos, deadPos, 'morto não anda');
  assert.equal(me.respawns, respawnsBefore);
  me.step(idle, DT);
  assert.equal(me.dead, false, 'renasceu no passo de RESPAWN_DELAY');
  assert.equal(me.respawnIn, null);
  assert.equal(me.respawns, respawnsBefore + 1);
  assert.equal(me.player.health, PLAYER.MAX_HEALTH, 'vida cheia');
  assert.equal(me.charge.value, CHARGE.CHARGE_MAX, 'Carga cheia (GDD seção 11)');
  assert.ok(near(scoreOf(me.player.pos), far, 1e-6), `renasceu a ${scoreOf(me.player.pos).toFixed(1)} m do alvo; o mais longe é ${far.toFixed(1)} m`);
  assert.equal(deathScreen(me.dead, me.respawnIn).show, false);
});

test('jogador local: a própria Lata aos pés mata quem está com pouca vida (metade do dano em si)', () => {
  const me = createLocalPlayer({ map: getMap('sandbox') });
  const press = (a) => ({ isDown: (x) => x === a, pressed: (x) => x === a });
  me.step(press('weapon3'), DT);
  for (let i = 0; i < 200 && me.weapon.switchTimer > 1e-9; i++) me.step(idle, DT);
  me.look(0, 1e6); // olha reto para baixo
  me.player.health = 5;
  me.step(press('fire'), DT);
  for (let i = 0; i < 2 / DT && !me.dead; i++) me.step(idle, DT);
  assert.equal(me.dead, true, 'a lata matou');
  assert.equal(me.player.killedBy, me.player, 'quem matou foi o próprio jogador');
  assert.equal(me.projectiles.length, 0);
});

test('cair no buraco continua renascendo como antes (na hora, sem contar morte)', () => {
  const me = createLocalPlayer({ map: getMap('sandbox') });
  me.step(idle, DT);
  me.player.health = 40;
  me.player.pos.y = -PLAYER.RESPAWN_FALL_DEPTH - 5;
  me.player.vel.y = -10;
  me.step(idle, DT);
  assert.equal(me.respawns, 1);
  assert.equal(me.dead, false);
  assert.equal(me.deaths, 0);
  assert.ok(me.player.pos.y > -1, 'voltou para o chão do ponto de nascimento');
  assert.equal(me.player.health, PLAYER.MAX_HEALTH);
});

test('regeneração: nada antes de HEALTH_REGEN_DELAY sem dano; depois sobe HEALTH_REGEN_RATE por segundo até o máximo', () => {
  assert.equal(HEALTH.HEALTH_REGEN_DELAY, 10);
  assert.equal(HEALTH.HEALTH_REGEN_RATE, 10);
  const b = body();
  applyDamage(b, 50);
  const dt = 0.1;
  for (let i = 0; i < 99; i++) stepHealth(b, dt); // 9,9 s
  assert.equal(b.health, 50, 'sem regenerar antes de 10 s');
  for (let i = 0; i < 11; i++) stepHealth(b, dt); // 11 s
  assert.ok(near(b.health, 60, 1e-6), `1 s depois da espera: ${b.health}`);
  for (let i = 0; i < 100; i++) stepHealth(b, dt);
  assert.equal(b.health, PLAYER.MAX_HEALTH, 'para no máximo');
  // Morto não regenera.
  const d = body();
  applyDamage(d, 1000);
  for (let i = 0; i < 300; i++) stepHealth(d, dt);
  assert.equal(d.health, 0);
});

test('regeneração: um dano no meio zera a espera', () => {
  const b = body();
  const dt = 0.1;
  applyDamage(b, 50);
  for (let i = 0; i < 80; i++) stepHealth(b, dt); // 8 s
  applyDamage(b, 1); // zera a espera
  for (let i = 0; i < 99; i++) stepHealth(b, dt); // mais 9,9 s (17,9 s desde o primeiro dano)
  assert.equal(b.health, 49, 'a espera recomeçou no segundo dano');
  for (let i = 0; i < 11; i++) stepHealth(b, dt);
  assert.ok(near(b.health, 59, 1e-6), `${b.health}`);
});

test('jogador local regenera com os números do painel', () => {
  const me = createLocalPlayer({ map: getMap('sandbox') });
  me.step(idle, DT);
  applyDamage(me.player, 30, me.player);
  for (let i = 0; i < Math.round(9 / DT); i++) me.step(idle, DT);
  assert.ok(near(me.player.health, 70), `antes da espera: ${me.player.health}`);
  for (let i = 0; i < Math.round(3 / DT); i++) me.step(idle, DT); // 12 s
  assert.ok(near(me.player.health, 90, 0.2), `2 s depois da espera: ${me.player.health}`);
});

test('HUD: tela "você caiu" com o tempo para renascer', () => {
  assert.deepEqual(deathScreen(false, null), { show: false, text: '' });
  assert.deepEqual(deathScreen(true, 1.44), { show: true, text: 'Renasce em 1,4 s' });
  assert.equal(deathScreen(true, -0.01).text, 'Renasce em 0,0 s');
});

test('painel F4: grupo "Vida e renascimento" com os números novos', () => {
  const keys = HEALTH_TUNING_GROUPS.flatMap((g) => g.items.map((i) => i[0]));
  assert.deepEqual(keys.sort(), Object.keys(HEALTH).sort());
  assert.ok(TUNING_SETS.some((s) => s.base === HEALTH));
});
