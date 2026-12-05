// Desenho do rastro de pichação (F4-05): respingos de tinta na cor do jogador, deitados no chão ou
// colados na parede, que vão esmaecendo até sumir.
//
// A regra (quando e onde sai cada marca, quando some) é de shared/uv/trail.js; aqui só o desenho.
// Peças reaproveitadas: ao abrir o jogo sai um conjunto de marcas para o jogador e um para cada
// outro lugar da sala (um só objeto de desenho com TRAIL_MAX_MARKS cópias cada, como um decalque
// repetido). No meio da partida só mudam posição, cor e transparência: nenhum objeto, forma, imagem
// ou programa de desenho novo.
//
// A ESTETICA.md sugere DecalGeometry para os rastros; ela cria uma forma nova a cada marca, o que
// a regra de peças reaproveitadas não deixa. Como o mapa é feito de caixas (superfícies planas), um
// respingo plano encostado na superfície dá o mesmo resultado.
import * as THREE from 'three';
import { NET, UV } from '../../shared/constants.js';
import { createPaintTrail, clearPaintTrail, stepPaintTrail, markFade, localTrailSample, remoteTrailSample, trailColorOf } from '../../shared/uv/trail.js';
import { TRAIL_VIEW } from '../config/paintTrail.js';

/** Número pseudoaleatório fixo (0 a 1) a partir de um inteiro: o mesmo respingo sempre igual. */
function hash01(n) {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * Pixels (RGBA, branco com transparência) de um respingo de spray: mancha de borda irregular, grão
 * de spray e algumas gotas em volta. Feito por conta (sem canvas), então roda também nos testes.
 */
export function splatPixels(size = TRAIL_VIEW.TEXTURE_SIZE) {
  const data = new Uint8Array(size * size * 4);
  const drops = [];
  for (let k = 0; k < 6; k++) {
    const a = hash01(100 + k) * Math.PI * 2;
    const r = 0.72 + hash01(200 + k) * 0.2;
    drops.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, r: 0.04 + hash01(300 + k) * 0.05 });
  }
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = ((i + 0.5) / size) * 2 - 1;
      const v = ((j + 0.5) / size) * 2 - 1;
      const r = Math.hypot(u, v);
      const t = Math.atan2(v, u);
      const edge = 0.62 + 0.08 * Math.sin(5 * t + 1.3) + 0.05 * Math.sin(11 * t + 0.4);
      let a = Math.max(0, Math.min(1, (edge - r) / 0.12));
      for (const d of drops) {
        const dr = Math.hypot(u - d.x, v - d.y);
        a = Math.max(a, Math.max(0, Math.min(1, (d.r - dr) / 0.02)));
      }
      a *= 0.8 + 0.2 * hash01(j * size + i); // grão do spray
      const o = (j * size + i) * 4;
      data[o] = 255;
      data[o + 1] = 255;
      data[o + 2] = 255;
      data[o + 3] = Math.round(a * 255);
    }
  }
  return data;
}

/** Material de uma marca: cor do jogador mais apagada, transparência por marca (fade). */
function createTrailMaterial(map) {
  const mat = new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    opacity: TRAIL_VIEW.OPACITY,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  // Cada cópia tem o próprio quanto-aparece (instanceFade), multiplicado na transparência.
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float instanceFade;\nvarying float vTrailFade;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTrailFade = instanceFade;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vTrailFade;')
      .replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\ndiffuseColor.a *= vTrailFade;');
  };
  mat.customProgramCacheKey = () => 'luz-negra-rastro';
  return mat;
}

/** Cor da tinta: a do jogador com o brilho reduzido (hierarquia da ESTETICA.md). */
export function trailPaintColor(hex, out = new THREE.Color()) {
  return out.set(hex).multiplyScalar(TRAIL_VIEW.BRIGHTNESS);
}

const basisX = new THREE.Vector3();
const basisY = new THREE.Vector3();
const basisZ = new THREE.Vector3();
const matrix = new THREE.Matrix4();

/** Um conjunto de marcas (um jogador): rastro da regra + objeto de desenho com as cópias. */
function createSlot(map, cfg) {
  const n = cfg.TRAIL_MAX_MARKS;
  const geo = new THREE.PlaneGeometry(1, 1);
  const fade = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
  fade.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('instanceFade', fade);
  const mat = createTrailMaterial(map);
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false; // as marcas se espalham pelo mapa todo
  mesh.renderOrder = 1;
  mesh.visible = false;
  const trail = createPaintTrail(undefined, cfg);
  let shownColor = null;
  let seen = 0; // marcas já escritas no desenho (trail.made)
  return {
    mesh,
    trail,
    sample: {},
    /** Escreve no desenho as marcas novas e o quanto cada uma ainda aparece. */
    draw() {
      if (trail.color !== shownColor) {
        trailPaintColor(trail.color, mat.color);
        shownColor = trail.color;
      }
      const marks = trail.marks;
      const fresh = Math.min(trail.made - seen, marks.length);
      if (fresh > 0) {
        for (let k = 1; k <= fresh; k++) {
          const idx = (trail.next - k + marks.length) % marks.length;
          const m = marks[idx];
          const size = 1 + TRAIL_VIEW.SIZE_JITTER * (hash01(m.seq) * 2 - 1);
          basisZ.set(m.nx, m.ny, m.nz);
          basisX.set(m.dx, m.dy, m.dz);
          basisY.crossVectors(basisZ, basisX).multiplyScalar(TRAIL_VIEW.WIDTH * size);
          basisX.multiplyScalar(TRAIL_VIEW.LENGTH * size);
          matrix.makeBasis(basisX, basisY, basisZ);
          const off = TRAIL_VIEW.SURFACE_OFFSET;
          matrix.setPosition(m.x + m.nx * off, m.y + m.ny * off, m.z + m.nz * off);
          mesh.setMatrixAt(idx, matrix);
        }
        mesh.instanceMatrix.needsUpdate = true;
        seen = trail.made;
      }
      const wasVisible = mesh.visible;
      mesh.visible = trail.count > 0;
      if (!mesh.visible && !wasVisible) return;
      for (let i = 0; i < marks.length; i++) fade.array[i] = markFade(marks[i], cfg);
      fade.needsUpdate = true;
    },
  };
}

/**
 * Camada dos rastros de todos os jogadores. `others` é quantos rastros de outros jogadores cabem
 * (padrão: o resto da sala cheia).
 * @param {THREE.Scene} scene
 */
export function createPaintTrailLayer(scene, { cfg = UV, others = NET.MAX_PLAYERS_PER_ROOM - 1 } = {}) {
  const group = new THREE.Group();
  group.name = 'rastros de pichação';
  scene.add(group);
  const size = TRAIL_VIEW.TEXTURE_SIZE;
  const texture = new THREE.DataTexture(splatPixels(size), size, size, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  const self = createSlot(texture, cfg);
  const pool = Array.from({ length: others }, () => createSlot(texture, cfg));
  group.add(self.mesh, ...pool.map((s) => s.mesh));
  /** Qual lugar do conjunto é de cada outro jogador (id), para o rastro não pular de um para outro. */
  const owner = new Map();
  const seenIds = new Set();

  return {
    group,
    /** Rastro do próprio jogador (regra), para os testes e a captura. */
    get selfTrail() {
      return self.trail;
    },
    /** Cor do próprio jogador (hex), a mesma do boneco que os outros veem. */
    setSelfColor(hex) {
      self.trail.color = hex;
    },
    /** Um passo do rastro do próprio jogador (passo fixo, com a física). */
    stepSelf(player, dt, dead = false) {
      return stepPaintTrail(self.trail, localTrailSample(player, dead, self.sample), dt, cfg);
    },
    /**
     * Rastros dos outros jogadores, pelos estados da rede ({ id, pos, vel, onGround, wallrun, low,
     * dead }) e pela lista da sala (cor de cada um). Quem sai da sala libera o lugar.
     */
    syncOthers(players, roster, map, dt) {
      seenIds.clear();
      for (const p of players ?? []) {
        if (!p?.pos || !p.vel || p.id === undefined) continue;
        seenIds.add(p.id);
        let slot = owner.get(p.id);
        if (slot === undefined) {
          slot = pool.findIndex((_, i) => ![...owner.values()].includes(i));
          if (slot < 0) continue; // sala maior que o conjunto (não acontece com o limite de jogadores)
          owner.set(p.id, slot);
          clearPaintTrail(pool[slot].trail);
        }
        const r = roster?.find((x) => x.id === p.id);
        pool[slot].trail.color = trailColorOf(r?.color);
        stepPaintTrail(pool[slot].trail, remoteTrailSample(p, map, pool[slot].sample), dt, cfg);
      }
      for (const [id, slot] of owner) {
        if (seenIds.has(id)) continue;
        clearPaintTrail(pool[slot].trail);
        owner.delete(id);
      }
    },
    /** Escreve as marcas no desenho (uma vez por quadro, antes de desenhar). */
    draw() {
      self.draw();
      for (const s of pool) s.draw();
    },
    /**
     * Preparo ao abrir o jogo: com `on`, deixa todos os rastros aparecendo (ainda sem marca visível)
     * para o navegador montar o desenho e mandar as formas para a placa de vídeo junto com o resto;
     * depois, `false` esconde de novo os que não têm marca.
     */
    prepare(on) {
      for (const s of [self, ...pool]) s.mesh.visible = on || s.trail.count > 0;
    },
    /** Marcas aparecendo agora (todos os jogadores), para a captura automática. */
    get visibleMarks() {
      let n = self.mesh.visible ? self.trail.count : 0;
      for (const s of pool) if (s.mesh.visible) n += s.trail.count;
      return n;
    },
    /** Marcas de cada outro jogador aparecendo agora, por id (para os testes). */
    otherMarks() {
      const out = {};
      for (const [id, slot] of owner) out[id] = pool[slot].mesh.visible ? pool[slot].trail.count : 0;
      return out;
    },
  };
}
