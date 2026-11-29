// Desenho da Tinta UV acesa (F4-02). Só imagem: aceso ou apagado é regra de shared/uv/paint.js.
// Apagado, o bloco não aparece (só o contorno do ?ver-uv=1, desenhado em mapRenderer.js); aceso,
// aparece cheio, em roxo UV que brilha sozinho. O desenho final (acender a partir do ponto de
// contato, cintilar) é a F5-06; o piscar antes de apagar é a F4-04.
//
// Tudo é criado ao abrir o jogo (uma peça por bloco) e só muda de visibilidade depois: nada de
// objeto, forma ou programa de desenho novo no meio da partida.
import * as THREE from 'three';
import { UV_LIT_VIEW } from '../config/uvPaint.js';

/**
 * Camada de desenho dos blocos de Tinta UV.
 * @param {THREE.Scene} scene
 * @param {{ boxes: Array }} state estado de shared/uv/paint.js (createUvPaint)
 */
export function createUvPaintLayer(scene, state) {
  const group = new THREE.Group();
  group.name = 'tinta-uv';
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const edges = new THREE.EdgesGeometry(geometry);
  const material = new THREE.MeshStandardMaterial({
    color: UV_LIT_VIEW.COLOR,
    emissive: UV_LIT_VIEW.EMISSIVE,
    emissiveIntensity: UV_LIT_VIEW.EMISSIVE_INTENSITY,
  });
  const edgeMaterial = new THREE.LineBasicMaterial({ color: UV_LIT_VIEW.EDGE });
  const parts = state.boxes.map((b) => {
    const part = new THREE.Group();
    part.position.set((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2);
    const size = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z];
    const mesh = new THREE.Mesh(geometry, material);
    mesh.scale.set(...size);
    mesh.userData.boxType = 'uv-aceso';
    const outline = new THREE.LineSegments(edges, edgeMaterial);
    outline.scale.set(...size);
    part.add(mesh, outline);
    part.visible = false;
    group.add(part);
    return part;
  });
  scene.add(group);
  let forced = false;

  return {
    group,
    /**
     * Preparo ao abrir o jogo: `true` mostra todos os blocos (para o programa de desenho ficar
     * pronto antes do primeiro bloco aceso), `false` volta ao estado de verdade.
     */
    prepare(on) {
      forced = on;
      this.sync();
    },
    /** Mostra os acesos e esconde os apagados (chamar a cada quadro). */
    sync() {
      state.boxes.forEach((b, i) => {
        parts[i].visible = forced || b.active === true;
      });
    },
    /** Quantos blocos acesos aparecem agora. */
    get visibleCount() {
      return parts.filter((p) => p.visible).length;
    },
  };
}
