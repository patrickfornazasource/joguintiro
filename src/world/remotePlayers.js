// Outros jogadores da sala (F3-02 posição, F3-04 modelo): um boneco simples por jogador remoto.
//
// Corpo e cabeça têm exatamente as medidas da caixa de acerto (shared/combat/playerBox.js), a mesma
// que o tiro usa: o que você vê é o que o tiro acerta. Como a caixa de acerto não gira (lados
// alinhados ao mapa), o corpo e a cabeça também não giram; quem mostra para onde o jogador olha é a
// marca de mira escura que sai da cabeça, acompanhando a mira horizontal e a vertical.
// Cor do jogador (PLAYER_COLORS, dada pelo servidor) sem depender da luz da cena, contorno escuro e
// nome flutuante em cima (sempre virado para a câmera, do mesmo tamanho na tela a qualquer distância,
// escondido atrás de paredes). O movimento suave entre snapshots é a F3-03; o visual final, a F5-08.
import * as THREE from 'three';
import { comoNoWebGL } from './semTonsDeFilme.js';
import { NET, REMOTE_VIEW } from '../../shared/constants.js';
import { playerBox } from '../../shared/combat/playerBox.js';
import { colorOf } from '../../shared/net/colors.js';

/** Caixa de 1 m usada por todas as peças (cada peça só muda a escala). */
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

/** Peça com contorno: a cor por cima e uma cópia um pouco maior, escura, só com o lado de dentro. */
function outlinedBox(fillMaterial, edgeMaterial) {
  const fill = new THREE.Mesh(UNIT_BOX, fillMaterial);
  const edge = new THREE.Mesh(UNIT_BOX, edgeMaterial);
  return { fill, edge };
}

/** Põe a peça (cor e contorno) ocupando a caixa { min, max }, relativa aos pés `pos`. */
function placeBox(part, box, pos) {
  const w = REMOTE_VIEW.OUTLINE_WIDTH;
  const sx = box.max.x - box.min.x;
  const sy = box.max.y - box.min.y;
  const sz = box.max.z - box.min.z;
  const cx = (box.min.x + box.max.x) / 2 - pos.x;
  const cy = (box.min.y + box.max.y) / 2 - pos.y;
  const cz = (box.min.z + box.max.z) / 2 - pos.z;
  part.fill.scale.set(sx, sy, sz);
  part.fill.position.set(cx, cy, cz);
  part.edge.scale.set(sx + 2 * w, sy + 2 * w, sz + 2 * w);
  part.edge.position.set(cx, cy, cz);
}

/** Desenha o nome num canvas (texto na cor do jogador sobre fundo escuro). */
function drawNameTag(canvas, name, color) {
  const font = REMOTE_VIEW.NAME_TAG_FONT_PX;
  const pad = Math.ceil(font * REMOTE_VIEW.NAME_TAG_PADDING);
  const ctx = canvas.getContext('2d');
  const css = `bold ${font}px system-ui, sans-serif`;
  ctx.font = css;
  const textW = Math.ceil(ctx.measureText(name).width);
  canvas.width = textW + 2 * pad;
  canvas.height = font + 2 * pad;
  ctx.font = css; // mudar o tamanho do canvas apaga a fonte
  ctx.fillStyle = REMOTE_VIEW.NAME_TAG_BACKGROUND;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, canvas.width / 2, canvas.height / 2);
  return canvas.width / canvas.height;
}

/** Um boneco: corpo, cabeça, marca de mira e nome. Tudo o que é dele é apagado em dispose(). */
function createAvatar() {
  const root = new THREE.Group();
  const fillMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const edgeMat = new THREE.MeshBasicMaterial({ color: REMOTE_VIEW.OUTLINE_COLOR, side: THREE.BackSide });
  const markMat = new THREE.MeshBasicMaterial({ color: REMOTE_VIEW.OUTLINE_COLOR });
  const body = outlinedBox(fillMat, edgeMat);
  const head = outlinedBox(fillMat, edgeMat);
  // Marca de mira: gira em volta do centro da cabeça (giro horizontal, depois vertical, como a câmera).
  const aim = new THREE.Group();
  aim.rotation.order = 'YXZ';
  const mark = new THREE.Mesh(UNIT_BOX, markMat);
  const len = REMOTE_VIEW.AIM_MARKER_LENGTH;
  const thick = REMOTE_VIEW.AIM_MARKER_WIDTH;
  mark.scale.set(thick, thick, len);
  mark.position.z = -len / 2; // giro 0 olha para -z
  aim.add(mark);

  const canvas = document.createElement('canvas');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  // Tamanho fixo na tela (não encolhe com a distância) e escondido atrás de paredes (depthTest).
  const tagMat = comoNoWebGL(new THREE.SpriteMaterial({ map: texture, sizeAttenuation: false, depthTest: true, transparent: true }));
  const tag = new THREE.Sprite(tagMat);
  tag.center.set(0.5, 0); // a base do nome fica no ponto de cima
  tag.visible = false;

  root.add(body.edge, body.fill, head.edge, head.fill, aim, tag);
  let shownName = null;
  let shownColor = null;

  return {
    root,
    /** Acompanha um estado da rede ({ pos, low, yaw, pitch, dead }) com nome e cor da lista da sala. */
    update(p, name, colorIndex) {
      root.visible = !p.dead;
      if (p.dead) return;
      const color = colorOf(colorIndex);
      if (color !== shownColor) fillMat.color.set(color);
      const box = playerBox(p);
      root.position.set(p.pos.x, p.pos.y, p.pos.z);
      placeBox(body, box.body, p.pos);
      placeBox(head, box.head, p.pos);
      aim.position.set(0, box.head.min.y + box.headHeight / 2 - p.pos.y, 0);
      aim.rotation.set(p.pitch, p.yaw, 0);
      tag.position.set(0, box.height + NET.NAME_TAG_HEIGHT, 0);
      if (name !== shownName || color !== shownColor) {
        tag.visible = !!name;
        if (name) {
          const aspect = drawNameTag(canvas, name, color);
          texture.needsUpdate = true;
          tag.scale.set(REMOTE_VIEW.NAME_TAG_SCREEN_SIZE * aspect, REMOTE_VIEW.NAME_TAG_SCREEN_SIZE, 1);
        }
        shownName = name;
      }
      shownColor = color;
    },
    get name() {
      return shownName;
    },
    get color() {
      return shownColor;
    },
    dispose() {
      root.removeFromParent();
      for (const m of [fillMat, edgeMat, markMat, tagMat]) m.dispose();
      texture.dispose();
    },
  };
}

export function createRemotePlayers(scene) {
  const group = new THREE.Group();
  scene.add(group);
  /** id -> boneco */
  const avatars = new Map();

  return {
    /**
     * Um boneco por jogador de `players` (estados da rede); some e é apagado quem saiu; morto fica
     * escondido. `roster` é a lista da sala ({ id, name, color }), de onde vêm o nome e a cor.
     */
    sync(players, roster = []) {
      const info = new Map(roster.map((r) => [r.id, r]));
      const seen = new Set();
      for (const p of players) {
        seen.add(p.id);
        let avatar = avatars.get(p.id);
        if (!avatar) {
          avatar = createAvatar();
          avatars.set(p.id, avatar);
          group.add(avatar.root);
        }
        const r = info.get(p.id);
        avatar.update(p, r?.name ?? '', r?.color ?? null);
      }
      for (const [id, avatar] of avatars) {
        if (seen.has(id)) continue;
        avatar.dispose();
        avatars.delete(id);
      }
    },
    /** Quantos bonecos existem (para conferir que quem sai é apagado). */
    get count() {
      return avatars.size;
    },
    /** Nome e cor de cada boneco (para a captura e a depuração). */
    describe() {
      return [...avatars.entries()].map(([id, a]) => ({ id, name: a.name, color: a.color, visible: a.root.visible }));
    },
  };
}

/**
 * Captura de teste (?fantasma=1, só sem sala): dois jogadores falsos à frente do nascimento, um em
 * pé (com velocidade alta, para mostrar a aura da F4-01) e um agachado, olhando para quem nasceu. Devolve { players, roster } no formato de sync().
 */
export function ghostPlayers(spawn) {
  const fx = -Math.sin(spawn.yaw);
  const fz = -Math.cos(spawn.yaw);
  const d = REMOTE_VIEW.GHOST_DISTANCE;
  const s = REMOTE_VIEW.GHOST_SPACING / 2;
  const at = (side) => ({ x: spawn.x + fx * d - fz * side, y: spawn.y, z: spawn.z + fz * d + fx * side });
  const base = { vel: { x: 0, y: 0, z: 0 }, yaw: spawn.yaw + Math.PI, pitch: 0, weapon: 'rifle', onGround: true, wallrun: false, dead: false };
  return {
    players: [
      // F4-01: o Fantasma "corre" de lado (só a velocidade, parado no lugar) para a captura mostrar a aura.
      { ...base, id: 'fantasma-1', pos: at(-s), low: false, vel: { x: -fz * REMOTE_VIEW.GHOST_SPEED, y: 0, z: fx * REMOTE_VIEW.GHOST_SPEED } },
      { ...base, id: 'fantasma-2', pos: at(s), low: true },
    ],
    roster: [
      { id: 'fantasma-1', name: 'Fantasma', color: 0 },
      { id: 'fantasma-2', name: 'Agachado', color: 1 },
    ],
  };
}
