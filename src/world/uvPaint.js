// Desenho da Tinta UV acesa (F4-02). Só imagem: aceso ou apagado é regra de shared/uv/paint.js.
// Apagado, o bloco não aparece (só o contorno do ?ver-uv=1, desenhado em mapRenderer.js); aceso,
// aparece cheio, em roxo UV que brilha sozinho. O desenho final (acender a partir do ponto de
// contato, cintilar) é a F5-06.
//
// F4-04: no último segundo aceso o bloco pisca entre forte e fraco (nunca some de todo). Em que
// ponto do piscar ele está é regra de shared/uv/paint.js (uvWarnState); aqui só se troca o
// material do bloco entre o normal e o fraco.
//
// Tudo é criado ao abrir o jogo (uma peça por bloco, os dois materiais) e só muda de visibilidade
// e de material depois: nada de objeto, forma ou programa de desenho novo no meio da partida (os
// dois materiais são do mesmo tipo e usam o mesmo programa de desenho).
import * as THREE from 'three';
import { UV } from '../../shared/constants.js';
import { uvWarnState } from '../../shared/uv/paint.js';
import { UV_LIT_VIEW } from '../config/uvPaint.js';

/**
 * Camada de desenho dos blocos de Tinta UV.
 * @param {THREE.Scene} scene
 * @param {{ boxes: Array, timers: number[] }} state estado de shared/uv/paint.js (createUvPaint)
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
  // Parte fraca do piscar (F4-04): mesmas cores com o brilho reduzido a UV_WARN_MIN_LEVEL.
  const dimLevel = UV.UV_WARN_MIN_LEVEL;
  const dimMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(UV_LIT_VIEW.COLOR).multiplyScalar(dimLevel),
    emissive: UV_LIT_VIEW.EMISSIVE,
    emissiveIntensity: UV_LIT_VIEW.EMISSIVE_INTENSITY * dimLevel,
  });
  const dimEdgeMaterial = new THREE.LineBasicMaterial({ color: new THREE.Color(UV_LIT_VIEW.EDGE).multiplyScalar(dimLevel) });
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
    return { part, mesh, outline };
  });
  scene.add(group);
  let forced = false;
  let dimCount = 0;

  return {
    group,
    /**
     * Preparo ao abrir o jogo: `true` mostra todos os blocos, metade com o material fraco do
     * piscar (para os programas de desenho ficarem prontos antes do primeiro bloco aceso), `false`
     * volta ao estado de verdade.
     */
    prepare(on) {
      forced = on;
      this.sync();
    },
    /** Mostra os acesos, esconde os apagados e faz piscar os que vão apagar (chamar a cada quadro). */
    sync() {
      dimCount = 0;
      state.boxes.forEach((b, i) => {
        const p = parts[i];
        p.part.visible = forced || b.active === true;
        const dim = forced ? i % 2 === 1 : p.part.visible && uvWarnState(state.timers[i]).dim;
        p.mesh.material = dim ? dimMaterial : material;
        p.outline.material = dim ? dimEdgeMaterial : edgeMaterial;
        if (dim && p.part.visible) dimCount++;
      });
    },
    /** Quantos blocos acesos aparecem agora. */
    get visibleCount() {
      return parts.filter((p) => p.part.visible).length;
    },
    /** Quantos blocos acesos aparecem agora na parte fraca do piscar (F4-04). */
    get dimCount() {
      return dimCount;
    },
  };
}
