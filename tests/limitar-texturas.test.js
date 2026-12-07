import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { tamanhoLimitado, limitarTexturas, LADO_MAXIMO_BAIXA } from '../src/world/limitarTexturas.js';

test('qualidade baixa: imagens dos modelos ficam com no máximo 512 de lado', () => {
  assert.equal(LADO_MAXIMO_BAIXA, 512);
  assert.deepEqual(tamanhoLimitado(2048, 2048, 512), { largura: 512, altura: 512 });
  assert.deepEqual(tamanhoLimitado(2048, 1024, 512), { largura: 512, altura: 256 });
  assert.deepEqual(tamanhoLimitado(1024, 2048, 512), { largura: 256, altura: 512 });
  // Imagem que já cabe não muda.
  assert.deepEqual(tamanhoLimitado(512, 512, 512), { largura: 512, altura: 512 });
  assert.deepEqual(tamanhoLimitado(256, 128, 512), { largura: 256, altura: 128 });
});

test('sem tela de desenho (Node) não mexe nas texturas nem quebra', () => {
  const img = { width: 2048, height: 2048 };
  const tex = new THREE.Texture(img);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ map: tex, normalMap: tex }));
  const root = new THREE.Group();
  root.add(mesh);
  assert.equal(limitarTexturas(root), 0);
  assert.equal(tex.image, img);
});
