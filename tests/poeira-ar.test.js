// Poeira no ar nos feixes de luz e perto dos neons (art/poeira-1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { POEIRA_AR, beamsForMap, dustCountFor } from '../src/config/poeiraAr.js';
import { createPoeiraAr } from '../src/world/poeiraAr.js';
import { iniciarEfeitosVisuais } from '../src/world/visualFx.js';
import { BLOOM_LIMIAR } from '../src/config/artPalette.js';

const countAll = (scene) => {
  let n = 0;
  scene.traverse(() => n++);
  return n;
};

test('poeiraAr: limites <= 2000, menos particulas na qualidade baixa e zero com ?reduzir=1', () => {
  for (const mapId of ['sandbox', 'treino']) {
    const low = dustCountFor(mapId, 'baixa', false);
    const med = dustCountFor(mapId, 'media', false);
    const high = dustCountFor(mapId, 'alta', false);
    assert.ok(low > 0 && low < med && med <= high, `${mapId}: baixa(${low}) < media(${med}) <= alta(${high})`);
    assert.ok(high <= POEIRA_AR.MAX_PARTICLES && POEIRA_AR.MAX_PARTICLES === 2000);
    assert.equal(dustCountFor(mapId, 'alta', true), 0, '?reduzir=1 zera a poeira');
    assert.ok(beamsForMap(mapId).length >= 10, `${mapId} tem feixes a partir das luminarias/neons`);
  }
  assert.ok(POEIRA_AR.GLOW_SCALE < BLOOM_LIMIAR, 'brilho fraco abaixo do limiar do bloom');
});

test('createPoeiraAr: 1 unica chamada de desenho (InstancedMesh), zero alocacao por quadro e sem luz real', () => {
  const scene = new THREE.Scene();
  const baseObjects = countAll(scene);
  const poeira = createPoeiraAr(scene, { id: 'sandbox' }, { quality: 'media', reduced: false });

  assert.equal(countAll(scene) - baseObjects, 1, 'apenas 1 objeto (InstancedMesh) na cena');
  assert.equal(poeira.mesh.isInstancedMesh, true, 'desenhada numa unica chamada de instanciacao');
  assert.equal(poeira.count, dustCountFor('sandbox', 'media', false));
  assert.equal(poeira.visible, true);

  let lights = 0;
  scene.traverse((o) => { if (o.isLight) lights++; });
  assert.equal(lights, 0, 'nenhuma luz real nova');

  // 180 quadros sem criar nenhum objeto na cena
  for (let i = 0; i < 180; i++) poeira.update(1 / 60);
  assert.equal(countAll(scene), baseObjects + 1, 'zero objetos criados por quadro');

  // Qualidade baixa: menos particulas sem recriar objeto
  poeira.setQuality('baixa');
  assert.equal(poeira.count, dustCountFor('sandbox', 'baixa', false));
  assert.equal(countAll(scene), baseObjects + 1);

  // ?reduzir=1: poeira some completamente
  poeira.setReduced(true);
  assert.equal(poeira.visible, false);
  assert.equal(poeira.count, 0);
  poeira.setReduced(false);
  assert.equal(poeira.visible, true);

  // Aceita lista externa de feixes (futuro Executor Visual) sem criar objetos
  poeira.setBeams([{ x: 0, topY: 14, bottomY: 2, z: 0, rTop: 2, rBottom: 4, slantX: 0, slantZ: 0, color: '#22f2ff', weight: 1 }]);
  assert.equal(countAll(scene), baseObjects + 1);
});

test('visualFx liga poeiraAr com ?reduzir=1 e qualidade', () => {
  const scene = new THREE.Scene();
  const me = { reduceFx: false, look() {}, yaw: 0, pitch: 0, sensitivity: 0.002, speedLines: 0 };
  const win = { __teste: {} };
  const { poeiraAr } = iniciarEfeitosVisuais({
    renderer: { compile() {} },
    camera: { aspect: 16 / 9, position: { x: 0, y: 1.6, z: 0 } },
    me,
    uvLayer: { setAuraSource() {}, holdReveal() {}, revealingCount: 0 },
    uvAuras: () => [],
    viewmodel: { render() {} },
    search: '?reduzir=1',
    win,
    scene,
    map: { id: 'treino' },
  });
  assert.ok(poeiraAr);
  assert.equal(poeiraAr.visible, false, 'com ?reduzir=1 a poeira some');
  assert.equal(win.__teste.poeiraAr().count, 0);
});
