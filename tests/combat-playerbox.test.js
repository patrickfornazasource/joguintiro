// F3-04: corpo e cabeça do jogador (shared/combat/playerBox.js) têm as medidas que o tiro acerta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLAYER, TARGETS } from '../shared/constants.js';
import { playerHitbox } from '../shared/combat/playerBox.js';
import { castRay, targetBox, hitPart } from '../shared/combat/hitscan.js';

const EPS = 1e-9;
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < EPS, `${msg}: ${a} != ${b}`);

test('em pé: altura, raio e cabeça vêm de PLAYER e da cabeça dos alvos (F2-05)', () => {
  const h = playerHitbox({ pos: { x: 2, y: 1, z: -3 }, low: false });
  assert.equal(h.height, PLAYER.HEIGHT);
  assert.equal(h.radius, PLAYER.RADIUS);
  assert.equal(h.headHeight, TARGETS.TARGET_HEAD_HEIGHT);
  assert.deepEqual(h.body.min, { x: 2 - PLAYER.RADIUS, y: 1, z: -3 - PLAYER.RADIUS });
  near(h.head.max.y, 1 + PLAYER.HEIGHT, 'topo da cabeça');
  near(h.head.min.y, 1 + PLAYER.HEIGHT - TARGETS.TARGET_HEAD_HEIGHT, 'base da cabeça');
  near(h.body.max.y, h.head.min.y, 'corpo termina onde a cabeça começa');
  near(h.head.max.x - h.head.min.x, PLAYER.RADIUS * 2, 'largura da cabeça');
  near(h.body.max.z - h.body.min.z, PLAYER.RADIUS * 2, 'largura do corpo');
});

test('agachado ou deslizando: mais baixo (PLAYER.CROUCH_HEIGHT), cabeça do mesmo tamanho', () => {
  const up = playerHitbox({ pos: { x: 0, y: 0, z: 0 }, low: false });
  const low = playerHitbox({ pos: { x: 0, y: 0, z: 0 }, low: true });
  assert.equal(low.height, PLAYER.CROUCH_HEIGHT);
  assert.ok(low.height < up.height);
  near(low.head.max.y, PLAYER.CROUCH_HEIGHT, 'topo agachado');
  near(low.head.max.y - low.head.min.y, TARGETS.TARGET_HEAD_HEIGHT, 'cabeça agachado');
});

test('a caixa inteira é exatamente a caixa que o tiro usa (targetBox)', () => {
  for (const low of [false, true]) {
    const h = playerHitbox({ pos: { x: -4, y: 2.5, z: 7 }, low });
    const shot = targetBox(h);
    assert.deepEqual({ min: h.body.min, max: h.head.max }, shot);
    assert.deepEqual(h.head.min.x, shot.min.x);
    assert.deepEqual(h.body.max.z, shot.max.z);
  }
});

test('o tiro acerta cabeça e corpo exatamente nas partes desenhadas', () => {
  for (const low of [false, true]) {
    const h = playerHitbox({ pos: { x: 0, y: 0, z: -10 }, low });
    const dir = { x: 0, y: 0, z: -1 };
    const shoot = (y) => castRay({ x: 0, y, z: 0 }, dir, 100, { targets: [h] });
    // Logo acima e logo abaixo da linha do pescoço.
    const neck = h.head.min.y;
    assert.equal(shoot(neck + 0.01).part, 'head');
    assert.equal(shoot(neck - 0.01).part, 'body');
    assert.equal(shoot(h.head.max.y - 0.01).part, 'head');
    assert.equal(shoot(h.head.max.y + 0.01).kind, 'none', 'acima do topo desenhado não acerta');
    assert.equal(shoot(h.body.min.y + 0.01).part, 'body');
    // De lado: a borda desenhada é a borda do acerto.
    const side = (x) => castRay({ x, y: neck - 0.2, z: 0 }, dir, 100, { targets: [h] }).kind;
    assert.equal(side(h.body.max.x - 0.01), 'target');
    assert.equal(side(h.body.max.x + 0.01), 'none');
    assert.equal(hitPart(h, { x: 0, y: neck, z: 0 }), 'head');
  }
});

test('medidas mudam junto com as constantes (nenhum número próprio)', () => {
  const player = { ...PLAYER, HEIGHT: 2, CROUCH_HEIGHT: 1.2, RADIUS: 0.5 };
  const targets = { ...TARGETS, TARGET_HEAD_HEIGHT: 0.5 };
  const h = playerHitbox({ pos: { x: 0, y: 0, z: 0 }, low: false }, { player, targets });
  assert.equal(h.height, 2);
  assert.equal(h.radius, 0.5);
  near(h.head.min.y, 1.5, 'base da cabeça');
  near(playerHitbox({ pos: { x: 0, y: 0, z: 0 }, low: true }, { player, targets }).head.max.y, 1.2, 'agachado');
});
