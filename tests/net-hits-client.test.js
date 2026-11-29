// F3-05 (parte 2): o jogo no navegador na sala online. Quem atira acha o acerto nos outros
// jogadores, manda os pedidos (que o servidor aceita) e não tira vida sozinho; a vida, a morte e o
// renascimento vêm do servidor. O jogo sozinho continua igual.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PHYSICS, PLAYER, HEALTH, WEAPONS, CHARGE } from '../shared/constants.js';
import { box } from '../shared/maps/format.js';
import { parseClientMessage, MSG, encodeDamageAttacker, encodeDamageVictim, encodeDeath, encodeRespawn, decodeCombatMessage } from '../shared/net/protocol.js';
import { validateHit } from '../shared/net/hitValidation.js';
import { createLocalPlayer } from '../src/player/localPlayer.js';
import { combatRequests, scrubRemoteHits, serverHitEvent, remoteTargets, applyServerCombat, dirAngles } from '../src/net/client.js';
import { damageHitsFromEvents } from '../src/ui/damageNumbers.js';
import { aimDir } from '../shared/combat/weapons.js';

const DT = PHYSICS.FIXED_DT;
const floor = box(0, -0.5, 0, 400, 1, 400);
const MAP = { id: 'teste', boxes: [floor], spawns: [{ x: 0, y: 0, z: 0, yaw: 0 }, { x: 30, y: 0, z: 30, yaw: 1 }] };
const PIT = { id: 'fosso', boxes: [box(0, -0.5, 0, 4, 1, 4)], spawns: [{ x: 0, y: 0, z: 0, yaw: 0 }] };

/** Teclado falso: `held` segurado; `press` apertado só no primeiro passo. */
function keys(held = [], press = []) {
  let first = true;
  return { isDown: (a) => held.includes(a) || (first && press.includes(a)), pressed: (a) => first && press.includes(a), wheelDir: () => 0, end() { first = false; } };
}
function step(me, k, seconds) {
  const events = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    me.step(k, DT);
    events.push(...me.player.events);
    k.end?.();
  }
  return events;
}
const remote = (id, x, z) => ({ id, pos: { x, y: 0, z }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, low: false, dead: false });
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

function onlinePlayer(map = MAP) {
  const me = createLocalPlayer({ map });
  me.setOnline(true);
  return me;
}

test('online: o Rifle acerta o outro jogador, manda um pedido por tiro da rajada (com o alvo) e o servidor aceita', () => {
  const me = onlinePlayer();
  me.setRemoteTargets(remoteTargets([remote('p2', 0, -10)]));
  const events = step(me, keys(['fire']), WEAPONS.RIFLE_BURST_SPACING * 3);
  const shots = events.filter((e) => e.type === 'shot');
  assert.equal(shots.length, 3, 'rajada de 3');
  assert.ok(shots.every((e) => e.targetId === 'p2' && e.hit === 'target'));
  // Pedidos montados e lidos como o servidor lê.
  const reqs = combatRequests(shots, 5).map((m) => parseClientMessage(JSON.parse(JSON.stringify(m))));
  assert.deepEqual(reqs.map((r) => r.burst), [1, 2, 3]);
  assert.ok(reqs.every((r) => r.t === MSG.HIT && r.hits.length === 1 && r.hits[0].targetId === 'p2'));
  // O servidor aceita o primeiro tiro e calcula o dano dele.
  const ctx = {
    shooter: { id: 'p1', state: { pos: { ...me.player.pos }, vel: { x: 0, y: 0, z: 0 }, low: false }, alive: true, fire: null, clock: null, lastDischarge: null },
    targets: new Map([['p2', { state: remote('p2', 0, -10), alive: true, health: 100 }]]),
    map: MAP,
    now: 100,
  };
  const ok = validateHit(reqs[0], ctx);
  assert.ok(ok.ok && ok.hits.length === 1, JSON.stringify(ok.discarded));
});

test('online: o cliente não tira vida de ninguém (nem a própria na Lata) e a vida não regenera sozinha', () => {
  const me = onlinePlayer();
  me.setHealth(50);
  assert.equal(me.player.health, 50, 'vida do servidor');
  // Lata nos próprios pés.
  me.look(0, 1e6); // olha para baixo
  step(me, keys([], ['weapon3']), WEAPONS.WEAPON_SWITCH_TIME + 0.05);
  const events = step(me, keys([], ['fire']), 0.5);
  assert.ok(events.some((e) => e.type === 'explosion' && e.self), 'a explosão pegou quem atirou');
  assert.equal(me.player.health, 50, 'online a própria Lata não tira vida (o servidor decide)');
  step(me, keys(), HEALTH.HEALTH_REGEN_DELAY + 2);
  assert.equal(me.player.health, 50, 'sem regeneração local');
  // Jogo sozinho: a própria Lata tira vida, como antes.
  const solo = createLocalPlayer({ map: MAP });
  solo.look(0, 1e6);
  step(solo, keys([], ['weapon3']), WEAPONS.WEAPON_SWITCH_TIME + 0.05);
  step(solo, keys([], ['fire']), 0.5);
  assert.ok(solo.player.health < PLAYER.MAX_HEALTH);
});

test('online: a morte só vem do servidor; não renasce sozinho; serverRespawn enche vida e Carga no ponto dado', () => {
  const me = onlinePlayer();
  me.charge.value = 10;
  me.serverDeath();
  assert.ok(me.dead);
  step(me, keys(), HEALTH.RESPAWN_DELAY + 1);
  assert.ok(me.dead, 'espera o servidor');
  assert.equal(me.respawnIn, 0, 'o relógio da tela para em 0');
  me.serverRespawn({ x: 30, y: 0, z: 30 }, 1);
  assert.equal(me.dead, false);
  assert.equal(me.player.health, PLAYER.MAX_HEALTH);
  assert.equal(me.charge.value, CHARGE.CHARGE_MAX);
  assert.deepEqual([me.player.pos.x, me.player.pos.z, me.yaw], [30, 30, 1]);
  // Conexão caiu morto: volta às regras de sozinho e renasce depois de RESPAWN_DELAY.
  me.serverDeath();
  me.setOnline(false);
  step(me, keys(), HEALTH.RESPAWN_DELAY + 0.1);
  assert.equal(me.dead, false);
});

test('online: cair do mapa vira morte avisada ao servidor (evento fell), sem voltar sozinho; a tecla R não faz nada', () => {
  const me = onlinePlayer(PIT);
  const events = step(me, keys(['forward']), 4);
  assert.ok(events.some((e) => e.type === 'fell'));
  assert.ok(me.dead);
  assert.equal(me.respawns, 0);
  const fell = combatRequests([{ type: 'fell' }], 2.5)[0];
  assert.deepEqual(parseClientMessage(fell), { t: MSG.FELL, ct: 2.5 });
  const alive = onlinePlayer();
  step(alive, keys(['forward']), 0.5);
  const z = alive.player.pos.z;
  alive.respawnNearest();
  assert.equal(alive.player.pos.z, z, 'R desligado online');
  // Sozinho, cair volta para a estação como antes.
  const solo = createLocalPlayer({ map: PIT });
  step(solo, keys(['forward']), 4);
  assert.equal(solo.dead, false);
  assert.ok(solo.respawns > 0);
});

test('pedidos: Spray vira um hit só com a direção de cada bago; Lata e Descarga também viram pedido', () => {
  const me = onlinePlayer();
  me.setRemoteTargets(remoteTargets([remote('p2', 0, -3)]));
  step(me, keys([], ['weapon2']), WEAPONS.WEAPON_SWITCH_TIME + 0.05);
  const events = step(me, keys([], ['fire', 'altFire']), DT);
  const reqs = combatRequests(events, 7).map((m) => parseClientMessage(JSON.parse(JSON.stringify(m))));
  const spray = reqs.find((r) => r.t === MSG.HIT);
  assert.equal(spray.weapon, 'spray');
  assert.equal(reqs.filter((r) => r.t === MSG.HIT).length, 1, 'um pedido por disparo');
  assert.ok(spray.hits.length > 0 && spray.hits.every((h) => h.targetId === 'p2' && Number.isFinite(h.yaw)));
  const d = reqs.find((r) => r.t === MSG.DISCHARGE);
  assert.ok(d && d.charge >= WEAPONS.DISCHARGE_MIN_CHARGE);
  // Lata (sem disparar de verdade: o evento basta).
  const can = parseClientMessage(combatRequests([{ type: 'canThrow', origin: { x: 0, y: 1.6, z: 0 }, dir: aimDir(0.3, 0.1) }], 1)[0]);
  assert.equal(can.t, MSG.CAN);
  assert.ok(near(can.yaw, 0.3, 0.001) && near(can.pitch, 0.1, 0.001));
  const a = dirAngles(aimDir(-2, -0.5));
  assert.ok(near(a.yaw, -2, 1e-9) && near(a.pitch, -0.5, 1e-9));
});

test('HUD online: acerto local não acende nada; a confirmação do servidor acende o marcador e o número de dano', () => {
  const local = [{ type: 'shot', weapon: 'rifle', hit: 'target', part: 'head', damage: 30, killed: true, point: { x: 0, y: 1, z: -9 }, origin: { x: 0, y: 1.6, z: 0 }, dir: { x: 0, y: 0, z: -1 } }, { type: 'explosion', hits: 1, kills: 1, damage: 50, targets: [{ point: { x: 0, y: 1, z: 0 }, damage: 50 }] }];
  const scrubbed = scrubRemoteHits(local);
  assert.equal(damageHitsFromEvents(scrubbed).length, 0, 'nenhum número de dano');
  assert.equal(scrubbed[0].hit, 'none');
  assert.ok(scrubbed[0].point && scrubbed[0].origin, 'o traço continua');
  const confirm = decodeCombatMessage(JSON.parse(JSON.stringify(encodeDamageAttacker({ to: 'p2', amount: 18, weapon: 'rifle', part: 'head', killed: false, point: { x: 0, y: 1.7, z: -9.6 } }))));
  const ev = serverHitEvent(confirm);
  assert.equal(ev.hit, 'target');
  const numbers = damageHitsFromEvents([ev]);
  assert.equal(numbers.length, 1);
  assert.ok(near(numbers[0].damage, 18, 0.05));
  assert.equal(numbers[0].head, true);
});

test('mensagens do servidor no jogador local, na ordem: dano, empurrão da Lata, morte e renascimento; snapshot velho não desfaz dano', () => {
  const me = onlinePlayer();
  const read = (m) => decodeCombatMessage(JSON.parse(JSON.stringify(m)));
  const msgs = [
    { type: 'health', health: 100 },
    read(encodeDamageVictim({ amount: 30, by: 'p2', weapon: 'can', part: 'body', health: 70, killed: false, impulse: { x: 0, y: 8, z: 0 } })),
    read(encodeDamageAttacker({ to: 'p2', amount: 12, weapon: 'rifle', part: 'body', killed: false, point: { x: 0, y: 1, z: 0 } })),
  ];
  const r = applyServerCombat(msgs, me, 'p1');
  assert.equal(me.player.health, 70);
  assert.ok(me.player.vel.y > 7, 'o empurrão da Lata do outro jogador (D4)');
  assert.equal(r.hits.length, 1);
  assert.equal(r.lastDamage.by, 'p2');
  applyServerCombat([{ type: 'health', health: 85 }], me, 'p1');
  assert.equal(me.player.health, 85, 'vida do snapshot (regeneração no servidor)');
  applyServerCombat([{ type: 'health', health: 0 }], me, 'p1');
  assert.equal(me.player.health, 85, 'vida 0 no snapshot não mata: a morte vem na mensagem death');
  applyServerCombat([read(encodeDeath({ id: 'p9', by: 'p1', weapon: 'rifle' }))], me, 'p1');
  assert.equal(me.dead, false, 'morte de outro jogador não me mata');
  applyServerCombat([read(encodeDeath({ id: 'p1', by: 'p2', weapon: 'sniper' })), { type: 'health', health: 0 }], me, 'p1');
  assert.ok(me.dead);
  applyServerCombat([read(encodeRespawn({ id: 'p1', pos: { x: 30, y: 0, z: 30 }, yaw: 1 })), { type: 'health', health: 100 }], me, 'p1');
  assert.equal(me.dead, false);
  assert.equal(me.player.pos.x, 30);
  assert.equal(me.player.health, 100);
});
