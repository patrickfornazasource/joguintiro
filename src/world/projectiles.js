// Desenho da Lata (F2-07): a lata em voo (bolinha) e a explosão (esfera que cresce até o raio e
// some). Só visual e simples: o efeito caprichado é da Fase 5. A regra fica em shared/combat/.
// Os números daqui são visuais (não são balanceamento).
import * as THREE from 'three';
import { comoNoWebGL } from './semTonsDeFilme.js';

/** Tamanho da lata desenhada (m) e cores. */
const CAN_SIZE = 0.15;
const CAN_COLOR = 0xb6ff00;
const BLAST_COLOR = 0xff7a00;
/** Quanto tempo a explosão fica na tela (s). */
const BLAST_TIME = 0.35;

export function createProjectileMeshes(scene) {
  const canGeometry = new THREE.SphereGeometry(CAN_SIZE, 10, 8);
  const canMaterial = new THREE.MeshBasicMaterial({ color: CAN_COLOR });
  const blastGeometry = new THREE.SphereGeometry(1, 20, 14);
  const cans = new Map(); // projétil -> malha
  const blasts = [];
  return {
    /** Põe as malhas nas latas em voo e tira as que acabaram. Chamar a cada quadro. */
    sync(projectiles) {
      const live = new Set(projectiles);
      for (const [p, mesh] of cans) {
        if (!live.has(p) || !p.alive) {
          scene.remove(mesh);
          cans.delete(p);
        }
      }
      for (const p of projectiles) {
        // Ainda no olho (acabou de sair, sem passo de voo): não desenha, senão cobre a tela.
        if (!p.alive || !(p.age > 0)) continue;
        let mesh = cans.get(p);
        if (!mesh) {
          mesh = new THREE.Mesh(canGeometry, canMaterial);
          scene.add(mesh);
          cans.set(p, mesh);
        }
        mesh.position.set(p.pos.x, p.pos.y, p.pos.z);
      }
    },
    /** Uma explosão no ponto, crescendo até `radius` m. */
    explode(point, radius) {
      const material = comoNoWebGL(new THREE.MeshBasicMaterial({ color: BLAST_COLOR, transparent: true, opacity: 0.6, depthWrite: false }));
      const mesh = new THREE.Mesh(blastGeometry, material);
      mesh.position.set(point.x, point.y, point.z);
      mesh.scale.setScalar(0.01);
      scene.add(mesh);
      blasts.push({ mesh, time: BLAST_TIME, radius });
    },
    /**
     * Prepara o desenho da lata e da explosão antes do jogo começar (o programa de desenho é
     * montado agora, e não no meio da partida). Não deixa nada na cena.
     */
    warmup(renderer, camera) {
      const can = new THREE.Mesh(canGeometry, canMaterial);
      const material = comoNoWebGL(new THREE.MeshBasicMaterial({ color: BLAST_COLOR, transparent: true, opacity: 0.6, depthWrite: false }));
      const blast = new THREE.Mesh(blastGeometry, material);
      scene.add(can, blast);
      renderer.compile(scene, camera);
      scene.remove(can, blast);
      material.dispose();
    },
    /** Quantas latas e explosões estão desenhadas agora (para conferir que nada sobra). */
    get count() {
      return cans.size + blasts.length;
    },
    /** Anima as explosões; tira da cena ao acabar. Chamar a cada quadro. */
    update(frameDt) {
      for (let i = blasts.length - 1; i >= 0; i--) {
        const b = blasts[i];
        b.time -= Math.max(0, frameDt);
        const k = 1 - Math.max(0, b.time / BLAST_TIME); // 0 no começo, 1 no fim
        b.mesh.scale.setScalar(Math.max(0.01, b.radius * Math.min(1, k * 3)));
        b.mesh.material.opacity = 0.6 * (1 - k);
        if (b.time <= 0) {
          scene.remove(b.mesh);
          b.mesh.material.dispose();
          blasts.splice(i, 1);
        }
      }
    },
  };
}
