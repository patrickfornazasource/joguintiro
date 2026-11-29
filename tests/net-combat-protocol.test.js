// F3-05: mensagens de combate pela rede (shared/net/protocol.js e o snapshot com hp/rj).
// Ida e volta de cada mensagem e pedidos malformados ignorados (teste 20 do plano).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NET, WEAPONS } from '../shared/constants.js';
import {
  MSG,
  parseClientMessage,
  encodeHit,
  encodeCan,
  encodeDischarge,
  encodeFell,
  encodeDamageVictim,
  encodeDamageAttacker,
  encodeDeath,
  encodeRespawn,
  decodeCombatMessage,
} from '../shared/net/protocol.js';
import { encodeSnapshot, decodeSnapshot } from '../shared/net/snapshot.js';

const near = (a, b, eps) => Math.abs(a - b) <= eps;
const wire = (m) => JSON.parse(JSON.stringify(m)); // como chega pela rede
const shot = (over = {}) => ({ weapon: 'rifle', ct: 12.3456, origin: { x: 1.234, y: 1.6, z: -2.345 }, yaw: 0.5, pitch: -0.2, speed: 17.26, burst: 2, hits: [{ targetId: 'p2', part: 'head', dist: 9.876 }], ...over });

test('hit: ida e volta com a precisão da rede (cm, milésimos de radiano, décimos de m/s, ms)', () => {
  const back = parseClientMessage(wire(encodeHit(shot())));
  assert.equal(back.t, MSG.HIT);
  assert.equal(back.weapon, 'rifle');
  assert.equal(back.burst, 2);
  assert.ok(near(back.ct, 12.3456, 0.0005));
  assert.ok(near(back.origin.x, 1.234, 0.005) && near(back.origin.z, -2.345, 0.005));
  assert.ok(near(back.yaw, 0.5, 0.0005) && near(back.pitch, -0.2, 0.0005));
  assert.ok(near(back.speed, 17.26, 0.05));
  assert.deepEqual(back.hits.map((h) => [h.targetId, h.part]), [['p2', 'head']]);
  assert.ok(near(back.hits[0].dist, 9.876, 0.005));
  // Spray: cada acerto leva a direção do bago; sem acerto, lista vazia.
  const spray = parseClientMessage(wire(encodeHit(shot({ weapon: 'spray', burst: 1, hits: [{ targetId: 'p3', part: 'body', dist: 3, yaw: 0.51, pitch: -0.19 }] }))));
  assert.ok(near(spray.hits[0].yaw, 0.51, 0.0005) && near(spray.hits[0].pitch, -0.19, 0.0005));
  assert.deepEqual(parseClientMessage(wire(encodeHit(shot({ hits: [] })))).hits, []);
  // O dano nunca vai no pedido.
  assert.ok(!('damage' in encodeHit(shot())));
});

test('can, discharge e fell: ida e volta', () => {
  const can = parseClientMessage(wire(encodeCan(shot())));
  assert.equal(can.t, MSG.CAN);
  assert.ok(near(can.ct, 12.3456, 0.0005));
  const d = parseClientMessage(wire(encodeDischarge({ ...shot(), charge: 73.6 })));
  assert.equal(d.t, MSG.DISCHARGE);
  assert.equal(d.charge, 74);
  const f = parseClientMessage(wire(encodeFell(3.21)));
  assert.equal(f.t, MSG.FELL);
  assert.ok(near(f.ct, 3.21, 0.0005));
});

test('20. pedido malformado é ignorado (null): id estranho, acertos demais, NaN, texto gigante, rajada impossível', () => {
  const ok = encodeHit(shot());
  const bad = [
    { ...ok, h: [['jogador-1', 0, 100]] },
    { ...ok, h: [['p2'.repeat(500), 0, 100]] },
    { ...ok, w: 2 }, // Lata não manda hit
    { ...ok, w: 9 },
    { ...ok, b: 0 },
    { ...ok, b: Math.round(WEAPONS.RIFLE_BURST_SHOTS) + 1 },
    { ...ok, h: [['p2', 0, 100], ['p3', 0, 100]] }, // Rifle: um acerto por tiro
    { ...encodeHit(shot({ weapon: 'spray', burst: 1, hits: [] })), h: Array.from({ length: 50 }, () => ['p2', 0, 100, 0, 0]) },
    { ...ok, h: [['p2', 2, 100]] },
    { ...ok, h: [['p2', 0, -1]] },
    { ...ok, h: [['p2', 0, 1e12]] },
    { ...ok, ct: Number.NaN },
    { ...ok, ct: -5 },
    { ...ok, o: [1, 2] },
    { ...ok, o: [1, 'x', 3] },
    { ...ok, a: [99999, 0] },
    { ...ok, v: 1.5 },
    { ...ok, h: 'tudo' },
    { t: MSG.DISCHARGE, ct: 1, o: [0, 0, 0], a: [0, 0], c: 'cem' },
    { t: MSG.FELL, ct: 'agora' },
  ];
  for (const m of bad) assert.equal(parseClientMessage(wire(m)), null, JSON.stringify(m).slice(0, 80));
  // NaN vira null no JSON, que também é recusado.
  assert.equal(parseClientMessage({ ...ok, v: Number.NaN }), null);
});

test('damage, death e respawn: ida e volta; mensagem com defeito vira null', () => {
  const v = decodeCombatMessage(wire(encodeDamageVictim({ amount: 13.37, by: 'p1', weapon: 'sniper', part: 'head', dir: { x: 0, y: 0, z: -1 }, health: 66.66, killed: false, impulse: { x: 1, y: 5.55, z: 0 } })));
  assert.equal(v.role, 'victim');
  assert.ok(near(v.amount, 13.37, 0.05) && near(v.health, 66.66, 0.05));
  assert.equal(v.by, 'p1');
  assert.equal(v.weapon, 'sniper');
  assert.equal(v.part, 'head');
  assert.ok(near(v.impulse.y, 5.55, 0.05));
  const fall = decodeCombatMessage(wire(encodeDamageVictim({ amount: 100, by: null, weapon: null, part: 'body', health: 0, killed: true })));
  assert.equal(fall.weapon, null);
  assert.equal(fall.killed, true);
  assert.equal(fall.impulse, undefined);
  const a = decodeCombatMessage(wire(encodeDamageAttacker({ to: 'p2', amount: 64, weapon: 'discharge', part: 'body', killed: true, point: { x: 1, y: 2, z: 3 } })));
  assert.equal(a.role, 'attacker');
  assert.equal(a.to, 'p2');
  assert.equal(a.weapon, 'discharge');
  assert.deepEqual(a.point, { x: 1, y: 2, z: 3 });
  const d = decodeCombatMessage(wire(encodeDeath({ id: 'p2', by: 'p1', weapon: 'rifle', headshot: true })));
  assert.deepEqual(d, { type: 'death', id: 'p2', by: 'p1', weapon: 'rifle', headshot: true });
  const r = decodeCombatMessage(wire(encodeRespawn({ id: 'p2', pos: { x: 5, y: 0, z: -3 }, yaw: Math.PI / 2 })));
  assert.deepEqual(r.pos, { x: 5, y: 0, z: -3 });
  assert.ok(near(r.yaw, Math.PI / 2, 0.001));
  for (const m of [{ t: MSG.DAMAGE, r: 'v', a: 'x' }, { t: MSG.DAMAGE, r: 'z', a: 1, w: 0, p: 0, k: 0 }, { t: MSG.DEATH, id: 7 }, { t: MSG.RESPAWN, id: 'p1', p: [1, 2], y: 0 }, null]) {
    assert.equal(decodeCombatMessage(m), null);
  }
});

test('snapshot leva a vida do próprio jogador (hp) e os pedidos recusados (rj); sem eles continua igual', () => {
  const snap = decodeSnapshot(wire(encodeSnapshot(1000, [], { health: 42.26, rejected: 3 })));
  assert.ok(near(snap.health, 42.26, 1 / NET.HEALTH_SCALE));
  assert.equal(snap.rejected, 3);
  const plain = decodeSnapshot(wire(encodeSnapshot(1000, [])));
  assert.equal(plain.health, undefined);
  assert.equal(plain.rejected, undefined);
});
