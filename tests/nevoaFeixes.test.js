import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { criarFeixesLuz, aplicarNevoaAltura, montarArDoGalpao, feixesLuz } from '../src/world/nevoaFeixes.js';
import { ATMOSFERA } from '../src/config/atmosfera.js';

const lamp = (x, z) => ({ x, y: 10, z, length: 10, rotY: 0.2, mat: { color: new THREE.Color(0x00e0ff) } });
const lamps = Array.from({ length: 10 }, (_, i) => lamp(i * 5, 0));
const neons = [{ pos: [0, 8, 0], color: 0xff3df0 }, { pos: [5, 8, 5], color: 0x00f0ff }];

test('feixes: alta tem todos, média a metade, baixa e ?reduzir=1 nenhum; a lista diz onde ficam', () => {
  const alta = criarFeixesLuz({ lamps, neons, quality: 'alta' });
  assert.equal(feixesLuz().length, 12);
  const f = feixesLuz()[0];
  assert.equal(f.tipo, 'teto');
  assert.deepEqual(f.topo, { x: 0, y: 10, z: 0 });
  assert.ok(f.altura > 1 && f.base.y < f.topo.y && /^#[0-9a-f]{6}$/.test(f.cor));
  assert.equal(feixesLuz()[10].tipo, 'neon');
  assert.equal(alta.children.length, 2, 'dois desenhos no total (instanciados)');
  criarFeixesLuz({ lamps, neons, quality: 'media' });
  assert.equal(feixesLuz().filter((x) => x.tipo === 'teto').length, 5);
  for (const opts of [{ quality: 'baixa' }, { quality: 'alta', reduzir: true }]) {
    const g = criarFeixesLuz({ lamps, neons, ...opts });
    assert.equal(g.children.length, 0);
    assert.equal(feixesLuz().length, 0);
  }
  assert.ok(ATMOSFERA.FEIXES.MAX_TETO >= 1);
});

test('névoa: de altura na alta; simples (a FogExp2 de antes) na baixa, com ?reduzir=1 e ?nevoa=0', () => {
  const s1 = new THREE.Scene();
  assert.ok(aplicarNevoaAltura(s1, { mapId: 'treino' }));
  assert.ok(s1.fogNode);
  const s2 = new THREE.Scene();
  assert.equal(aplicarNevoaAltura(s2, { mapId: 'treino', simples: true }), null);
  assert.equal(s2.fogNode ?? null, null);
  const s3 = new THREE.Scene();
  montarArDoGalpao(s3, { id: 'sandbox' }, { search: '?reduzir=1', quality: 'alta' });
  assert.equal(s3.fogNode ?? null, null);
  assert.deepEqual(s3.userData.feixesLuz, []);
  const s4 = new THREE.Scene();
  montarArDoGalpao(s4, { id: 'sandbox' }, { search: '?nevoa=0', quality: 'alta' });
  assert.equal(s4.fogNode ?? null, null);
});
