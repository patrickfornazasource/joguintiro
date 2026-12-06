// Desenho da aura de luz negra (F4-01): anel roxo na borda da aura e disco fraco preenchendo a área,
// à altura dos pés, do tamanho do raio. O próprio jogador também acende uma luz roxa fraca que
// alcança as paredes por perto. Abaixo da velocidade limite, nada aparece.
//
// A regra (raio pela velocidade) é de shared/uv/aura.js; aqui só o desenho. Tudo é criado ao abrir
// o jogo (uma aura para o jogador e uma para cada outro lugar da sala) e só muda de tamanho e de
// visibilidade depois: nada de objeto, forma ou programa de desenho novo no meio da partida.
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { semTonsDeFilme } from './semTonsDeFilme.js';
import { NET, UV } from '../../shared/constants.js';
import { playerAura } from '../../shared/uv/aura.js';
import { AURA_VIEW } from '../config/aura.js';

/**
 * Anel plano (no chão) com largura fixa em metros, qualquer que seja o raio. As posições são
 * reescritas no lugar quando o raio muda (sem criar forma nova).
 */
function createRingGeometry(segments) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array((segments + 1) * 2 * 3);
  const index = [];
  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    const b = a + 2;
    index.push(a, b, a + 1, a + 1, b, b + 1);
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(index);
  return geo;
}

/** Escreve o anel com borda de fora em `radius` e largura `width` (m). */
export function setRingRadius(geo, radius, width, segments) {
  const pos = geo.attributes.position;
  const inner = Math.max(0, radius - width);
  for (let i = 0; i <= segments; i++) {
    const t = (i / segments) * Math.PI * 2;
    const c = Math.cos(t);
    const s = Math.sin(t);
    pos.setXYZ(i * 2, c * inner, 0, s * inner);
    pos.setXYZ(i * 2 + 1, c * radius, 0, s * radius);
  }
  pos.needsUpdate = true;
  geo.computeBoundingSphere();
}

/** Uma aura: anel + disco. Começa escondida. */
function createAuraMesh(fillGeo, fillMat, ringMat) {
  const root = new THREE.Group();
  const ringGeo = createRingGeometry(AURA_VIEW.SEGMENTS);
  const ring = new THREE.Mesh(ringGeo, ringMat);
  const fill = new THREE.Mesh(fillGeo, fillMat);
  ring.renderOrder = 2;
  fill.renderOrder = 1;
  root.add(fill, ring);
  root.visible = false;
  let shownRadius = -1;
  return {
    root,
    ringGeo,
    /** Mostra a aura com centro nos pés (x, y, z) e raio `radius`; raio 0 esconde. */
    show(x, y, z, radius) {
      root.visible = radius > 0;
      if (!root.visible) return;
      root.position.set(x, y + AURA_VIEW.FLOOR_OFFSET, z);
      fill.scale.set(radius, radius, radius);
      if (Math.abs(radius - shownRadius) > 1e-3) {
        setRingRadius(ringGeo, radius, AURA_VIEW.RING_WIDTH, AURA_VIEW.SEGMENTS);
        shownRadius = radius;
      }
    },
    get radius() {
      return root.visible ? shownRadius : 0;
    },
  };
}

/**
 * Camada das auras de todos os jogadores. `others` é quantas auras de outros jogadores cabem
 * (padrão: o resto da sala cheia).
 * @param {THREE.Scene} scene
 */
export function createAuraLayer(scene, { cfg = UV, others = NET.MAX_PLAYERS_PER_ROOM - 1 } = {}) {
  const group = new THREE.Group();
  group.name = 'auras';
  scene.add(group);
  // Disco de raio 1 deitado no chão (o raio vem da escala).
  const fillGeo = new THREE.CircleGeometry(1, AURA_VIEW.SEGMENTS).rotateX(-Math.PI / 2);
  const common = { transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false };
  // F5-10: sem a curva de tons de filme do quadro (como toneMapped: false no WebGL), o roxo fica roxo.
  const fillMat = semTonsDeFilme(new MeshBasicNodeMaterial({ ...common, color: AURA_VIEW.COLOR, opacity: AURA_VIEW.FILL_OPACITY }));
  const ringMat = semTonsDeFilme(new MeshBasicNodeMaterial({ ...common, color: AURA_VIEW.RING_COLOR, opacity: AURA_VIEW.RING_OPACITY }));
  const self = createAuraMesh(fillGeo, fillMat, ringMat);
  const pool = Array.from({ length: others }, () => createAuraMesh(fillGeo, fillMat, ringMat));
  group.add(self.root, ...pool.map((a) => a.root));
  // Luz roxa do próprio jogador: sempre na cena (apagada com intensidade 0), para o número de luzes
  // não mudar no meio do jogo (mudar faria o navegador montar os programas de desenho de novo).
  const light = new THREE.PointLight(AURA_VIEW.COLOR, 0, 1, 2);
  light.name = 'luz da aura';
  scene.add(light);

  return {
    group,
    light,
    /**
     * Aura do próprio jogador. `x`, `z` vêm de onde a câmera está (sem tremer entre passos); a
     * altura dos pés vem do jogador.
     * @param {{ pos, vel, height, dead }} player jogador da física
     * @param {{ x: number, z: number }} [at] posição desenhada (padrão: a do jogador)
     */
    updateSelf(player, at = player.pos) {
      const aura = playerAura(player, cfg);
      self.show(at.x, player.pos.y, at.z, aura.radius);
      light.intensity = aura.radius > 0 ? AURA_VIEW.LIGHT_INTENSITY : 0;
      if (aura.radius > 0) {
        light.distance = aura.radius * AURA_VIEW.LIGHT_REACH;
        light.position.set(at.x, aura.center.y, at.z);
      }
      return aura;
    },
    /**
     * Auras dos outros jogadores, pelos estados da rede ({ pos, vel, low, dead }). Quem passa do
     * tamanho da sala fica sem aura (não acontece com o limite de jogadores).
     */
    syncOthers(players = []) {
      for (let i = 0; i < pool.length; i++) {
        const p = players[i];
        if (!p) {
          pool[i].show(0, 0, 0, 0);
          continue;
        }
        pool[i].show(p.pos.x, p.pos.y, p.pos.z, playerAura(p, cfg).radius);
      }
    },
    /**
     * Preparo ao abrir o jogo: com `on`, deixa uma aura aparecendo para o navegador montar o desenho
     * dela junto com o resto (o preparo só monta o que está visível); depois, `false` esconde de novo.
     */
    prepare(on) {
      self.show(0, 0, 0, on ? 1 : 0);
    },
    /** Raio da aura do próprio jogador desenhada agora (m, 0 = sem aura). */
    get selfRadius() {
      return self.radius;
    },
    /** Quantas auras estão aparecendo (a do jogador e as dos outros), para a captura automática. */
    get visibleCount() {
      return (self.root.visible ? 1 : 0) + pool.filter((a) => a.root.visible).length;
    },
    /** Raios das auras dos outros jogadores (só as visíveis), para os testes. */
    get otherRadii() {
      return pool.filter((a) => a.root.visible).map((a) => a.radius);
    },
  };
}
