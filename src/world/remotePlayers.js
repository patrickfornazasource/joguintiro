// Outros jogadores da sala (F3-02): uma caixa simples na última posição recebida de cada um.
// O movimento suave entre snapshots é a F3-03; o modelo do jogador, a F3-04.
import * as THREE from 'three';
import { PLAYER } from '../../shared/constants.js';

export function createRemotePlayers(scene) {
  const group = new THREE.Group();
  scene.add(group);
  const geometry = new THREE.BoxGeometry(PLAYER.RADIUS * 2, 1, PLAYER.RADIUS * 2);
  const material = new THREE.MeshStandardMaterial({ color: 0xff3df0, emissive: 0x3a0a36 });
  /** id -> mesh */
  const meshes = new Map();

  return {
    /** Põe uma caixa por jogador da lista (some quem saiu; morto fica escondido). */
    sync(players) {
      const seen = new Set();
      for (const p of players) {
        seen.add(p.id);
        let mesh = meshes.get(p.id);
        if (!mesh) {
          mesh = new THREE.Mesh(geometry, material);
          meshes.set(p.id, mesh);
          group.add(mesh);
        }
        const h = p.low ? PLAYER.CROUCH_HEIGHT : PLAYER.HEIGHT;
        mesh.scale.y = h;
        mesh.position.set(p.pos.x, p.pos.y + h / 2, p.pos.z); // pos = pés
        mesh.rotation.y = p.yaw;
        mesh.visible = !p.dead;
      }
      for (const [id, mesh] of meshes) {
        if (seen.has(id)) continue;
        group.remove(mesh);
        meshes.delete(id);
      }
    },
    get count() {
      return meshes.size;
    },
  };
}
