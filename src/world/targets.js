// Desenho dos alvos de treino (F2-05): cápsula colorida com contorno escuro de alto contraste
// e a cabeça marcada em outra cor (GDD seção 11: jogadores sempre visíveis). Só visual: a regra
// (vida, cabeça, morte e volta) fica em shared/combat/targets.js. Os números daqui são visuais.
import * as THREE from 'three';
import { PLAYER } from '../../shared/constants.js';

/** Cores: corpo, cabeça, contorno e o piscar ao levar um tiro. */
const BODY_COLOR = 0xff2d6f;
const HEAD_COLOR = 0xffe14a;
const OUTLINE_COLOR = 0x050505;
const FLASH_COLOR = 0xffffff;
/** Espessura do contorno (vezes o tamanho da peça) e tempo do piscar (s). */
const OUTLINE_SCALE = 1.12;
const FLASH_TIME = 0.08;

/** Peça com contorno: a cor por cima e uma cópia um pouco maior, escura, só com o lado de dentro. */
function outlined(geometry, color) {
  const group = new THREE.Group();
  const fill = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color }));
  const edge = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: OUTLINE_COLOR, side: THREE.BackSide }));
  edge.scale.setScalar(OUTLINE_SCALE);
  group.add(edge, fill);
  return { group, fill };
}

/** Um boneco: corpo (cápsula) até a base da cabeça e a cabeça no topo. */
function createDummy(headHeight) {
  const r = PLAYER.RADIUS;
  const bodyH = PLAYER.HEIGHT - headHeight;
  const root = new THREE.Group();
  const body = outlined(new THREE.CapsuleGeometry(r, Math.max(0.01, bodyH - 2 * r), 4, 12), BODY_COLOR);
  body.group.position.y = bodyH / 2;
  const head = outlined(new THREE.SphereGeometry(1, 16, 12), HEAD_COLOR);
  head.group.scale.set(r * 0.85, headHeight / 2, r * 0.85);
  head.group.position.y = PLAYER.HEIGHT - headHeight / 2;
  root.add(body.group, head.group);
  return { root, body, head, flash: 0, lastHealth: null };
}

/** Cria os desenhos dos alvos (`targets` de shared/combat/targets.js) e os põe na cena. */
export function createTargetMeshes(scene, targets) {
  const dummies = targets.map((t) => {
    const d = createDummy(t.headHeight);
    scene.add(d.root);
    return d;
  });
  return {
    /** Acompanha posição, direção e vida; esconde quem está morto. Chamar a cada quadro. */
    update(frameDt) {
      targets.forEach((t, i) => {
        const d = dummies[i];
        d.root.visible = !t.dead;
        if (t.dead) return;
        d.root.position.set(t.pos.x, t.pos.y, t.pos.z);
        d.root.rotation.y = t.yaw;
        if (d.lastHealth !== null && t.health < d.lastHealth) d.flash = FLASH_TIME;
        d.lastHealth = t.health;
        d.flash = Math.max(0, d.flash - Math.max(0, frameDt));
        d.body.fill.material.color.setHex(d.flash > 0 ? FLASH_COLOR : BODY_COLOR);
        d.head.fill.material.color.setHex(d.flash > 0 ? FLASH_COLOR : HEAD_COLOR);
      });
    },
  };
}
