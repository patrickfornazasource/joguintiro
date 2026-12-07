// Outros jogadores da sala (F3-02 posição, F3-04 modelo, F5-08 personagem corredor cyberpunk).
//
// Substitui os bonecos de caixa pelo modelo corredor cyberpunk (/models/corredor.glb, Meshopt,
// atlas PBR único), preservando medidas de colisão (shared/combat/playerBox.js), nome flutuante,
// interpolação, agachar, deslize e mira.
// - Materiais 100% padrão Three.js (MeshStandardMaterial, compatível com WebGPU).
// - Materiais por jogador criados uma única vez ao entrar na sala (zero criação por quadro).
// - Jaqueta, capacete e mangas em grafite PBR do atlas único + áreas neon largas acima do
//   limiar do bloom (0,80) + contorno claro de alto contraste que engrossa com a distância.
// - Articulação leve por pivôs (Head, Upper, LegL, LegR), sem SkinnedMesh pesado.
import * as THREE from 'three';
import { comoNoWebGL } from './semTonsDeFilme.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { NET, PLAYER, REMOTE_VIEW } from '../../shared/constants.js';
import { playerBox } from '../../shared/combat/playerBox.js';
import { colorOf } from '../../shared/net/colors.js';
import { BLOOM_SCALE, getArtQuality } from '../config/artPalette.js';
import { limitarTexturas } from './limitarTexturas.js';

const RUNNER_MODEL_URL = '/models/corredor.glb';
const PART_NAMES = ['Head', 'Upper', 'LegL', 'LegR'];

/** Caixa unitária usada apenas enquanto o .glb ainda carrega nos primeiros milissegundos. */
const FALLBACK_BOX = new THREE.BoxGeometry(1, 1, 1);

/** Objetos temporários pré-alocados (zero alocação por quadro). */
const _tmpColor = new THREE.Color();
const _darkCloth = new THREE.Color(0x282b38);
const _white = new THREE.Color(0xffffff);
const _camPos = new THREE.Vector3();

/** Cache único do modelo base (geometrias e atlas PBR compartilhados entre todos os jogadores). */
let templatePromise = null;
let loadedTemplate = null;
const templateListeners = new Set();

function configurePbrMaterial(mat) {
  if (!mat) return mat;
  // O atlas v2 já traz a oclusão (AO) assada na cor: um ganho leve mantém as placas e dobras legíveis.
  mat.color.setRGB(1.55, 1.55, 1.62);
  mat.envMapIntensity = 1.35;
  for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) {
    const tex = mat[key];
    if (tex) {
      tex.anisotropy = 8;
      tex.needsUpdate = true;
    }
  }
  mat.needsUpdate = true;
  return mat;
}

function loadRunnerTemplate() {
  if (loadedTemplate) return Promise.resolve(loadedTemplate);
  if (templatePromise) return templatePromise;
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return Promise.resolve(null);

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  templatePromise = loader.loadAsync(RUNNER_MODEL_URL).then((gltf) => {
    // Qualidade baixa: imagens do corredor em no máximo 512 (menos memória e abertura mais rápida).
    if (getArtQuality() === 'baixa') limitarTexturas(gltf.scene);
    const byName = new Map();
    gltf.scene.traverse((obj) => {
      if (obj.isMesh && obj.name) byName.set(obj.name, obj);
    });

    let sharedPbrMat = null;
    const parts = {};
    for (const part of PART_NAMES) {
      const pbrMesh = byName.get(`Runner${part}`);
      const jacketMesh = byName.get(`Runner${part}Jacket`);
      const neonMesh = byName.get(`Runner${part}Neon`);
      const outlineMesh = byName.get(`Runner${part}Outline`);
      if (!pbrMesh) continue;
      if (!sharedPbrMat && pbrMesh.material) {
        sharedPbrMat = configurePbrMaterial(pbrMesh.material);
      }
      parts[part] = {
        pbrGeom: pbrMesh.geometry,
        jacketGeom: jacketMesh?.geometry ?? null,
        neonGeom: neonMesh?.geometry ?? null,
        outlineGeom: outlineMesh?.geometry ?? null,
        pivot: pbrMesh.position.clone(),
      };
    }

    if (!sharedPbrMat || Object.keys(parts).length === 0) {
      console.warn('LUZ NEGRA: corredor.glb sem partes esperadas; mantendo reserva.');
      return null;
    }

    loadedTemplate = { pbrMat: sharedPbrMat, parts };
    for (const cb of templateListeners) cb(loadedTemplate);
    templateListeners.clear();
    return loadedTemplate;
  }).catch((err) => {
    console.warn('LUZ NEGRA: falha ao carregar corredor.glb:', err?.message ?? err);
    return null;
  });

  return templatePromise;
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

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

/**
 * Um corredor cyberpunk remoto: jaqueta PBR na cor do jogador + áreas neon emissivas fortes +
 * contorno claro de alto contraste que engrossa com a distância + nome flutuante.
 */
function createAvatar() {
  const root = new THREE.Group();

  // Materiais exclusivos deste jogador (criados uma vez ao entrar na sala, nunca por quadro).
  const neonMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffffff,
    // Forte o bastante para passar do limiar do bloom (0,80) sem estourar para branco (cor saturada).
    emissiveIntensity: BLOOM_SCALE.PLAYER_ACCENT * 1.4,
    roughness: 0.22,
    metalness: 0.06,
  });
  const outlineMat = new THREE.MeshStandardMaterial({
    color: 0x050308,
    emissive: 0xffffff,
    // Contorno discreto: só marca a borda; quem enche o corpo de cor é o neon e o tecido.
    emissiveIntensity: 0.6,
    roughness: 1.0,
    metalness: 0.0,
    side: THREE.BackSide,
  });

  // Clones leves do material PBR base (compartilham as mesmas texturas do atlas único na GPU).
  let jacketMat = null;
  let baseMat = null;
  let activeCamera = null;
  const outlineMeshes = [];

  // Reserva leve exibida apenas nos poucos milissegundos enquanto o .glb carrega.
  const fallback = new THREE.Group();
  const fbBody = new THREE.Mesh(FALLBACK_BOX, neonMat);
  const fbEdge = new THREE.Mesh(FALLBACK_BOX, outlineMat);
  fallback.add(fbEdge, fbBody);
  root.add(fallback);

  // Rig leve com 4 pivôs (sem SkinnedMesh).
  const rigRoot = new THREE.Group();
  rigRoot.visible = false;
  root.add(rigRoot);

  const pivots = { Head: null, Upper: null, LegL: null, LegR: null };
  const baseY = { Head: 1.46, Upper: 0.96, LegL: 0.94, LegR: 0.94 };
  let rigAttached = false;
  let disposed = false;
  let shownName = null;
  let shownColor = null;
  let stridePhase = 0;
  let crouchBlend = 0;

  function applyPlayerColor(colorHex) {
    _tmpColor.set(colorHex);
    // Neon bem saturado (sem lavar para branco) no visor, ombros, peito, costas, pernas e solas.
    neonMat.color.copy(_tmpColor);
    neonMat.emissive.copy(_tmpColor);

    // Contorno saturado na cor do jogador apenas nas bordas externas (sem lavar o corpo).
    outlineMat.color.copy(_tmpColor);
    outlineMat.emissive.copy(_tmpColor);

    if (jacketMat) {
      // Jaqueta técnica, capacete e capuz em grafite escuro PBR com leve reflexo da cor, preservando dobras e tecido.
      jacketMat.color.copy(_darkCloth).lerp(_tmpColor, 0.26);
      jacketMat.emissive.copy(_tmpColor);
      jacketMat.emissiveIntensity = 0.08;
    }
    if (baseMat) {
      // Calça utilitária, luvas de couro, máscara e placas metálicas em grafite escuro realista.
      baseMat.color.setRGB(0.95, 0.96, 1.04);
      baseMat.emissive.copy(_tmpColor);
      baseMat.emissiveIntensity = 0.03;
    }
  }

  function attachRig(tpl) {
    if (!tpl || rigAttached || disposed) return;
    jacketMat = tpl.pbrMat.clone();
    baseMat = tpl.pbrMat.clone();

    let camHookSet = false;
    for (const part of PART_NAMES) {
      const data = tpl.parts[part];
      if (!data) continue;
      const g = new THREE.Group();
      g.name = `Pivot${part}`;
      g.position.copy(data.pivot);
      baseY[part] = data.pivot.y;

      const pbrMesh = new THREE.Mesh(data.pbrGeom, baseMat);
      pbrMesh.castShadow = false;
      pbrMesh.receiveShadow = false;
      if (!camHookSet) {
        pbrMesh.onBeforeRender = (_r, _s, cam) => {
          activeCamera = cam;
        };
        camHookSet = true;
      }
      g.add(pbrMesh);

      if (data.jacketGeom) {
        const jackMesh = new THREE.Mesh(data.jacketGeom, jacketMat);
        g.add(jackMesh);
      }
      if (data.neonGeom) {
        const neonMesh = new THREE.Mesh(data.neonGeom, neonMat);
        g.add(neonMesh);
      }
      if (data.outlineGeom) {
        const outMesh = new THREE.Mesh(data.outlineGeom, outlineMat);
        g.add(outMesh);
        outlineMeshes.push(outMesh);
      }
      rigRoot.add(g);
      pivots[part] = g;
    }

    if (shownColor) applyPlayerColor(shownColor);
    rigAttached = true;
    rigRoot.visible = true;
    fallback.visible = false;
  }

  if (loadedTemplate) attachRig(loadedTemplate);
  else templateListeners.add(attachRig);

  // Nome flutuante acima da cabeça (mesmo comportamento da F3-04).
  const canvas = document.createElement('canvas');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const tagMat = comoNoWebGL(new THREE.SpriteMaterial({ map: texture, sizeAttenuation: false, depthTest: true, transparent: true }));
  const tag = new THREE.Sprite(tagMat);
  tag.center.set(0.5, 0);
  tag.visible = false;
  root.add(tag);

  return {
    root,
    /** Acompanha um estado da rede ({ pos, vel, low, yaw, pitch, onGround, dead }) com nome e cor da sala. */
    update(p, name, colorIndex, dt = 1 / 60) {
      root.visible = !p.dead;
      if (p.dead) return;

      const color = colorOf(colorIndex);
      if (color !== shownColor) {
        applyPlayerColor(color);
      }

      const box = playerBox(p);
      root.position.set(p.pos.x, p.pos.y, p.pos.z);

      if (!rigAttached) {
        const sx = box.body.max.x - box.body.min.x;
        const sy = box.height;
        const sz = box.body.max.z - box.body.min.z;
        const w = REMOTE_VIEW.OUTLINE_WIDTH;
        fbBody.scale.set(sx * 0.72, sy, sz * 0.72);
        fbBody.position.set(0, sy / 2, 0);
        fbEdge.scale.set(sx * 0.72 + 2 * w, sy + 2 * w, sz * 0.72 + 2 * w);
        fbEdge.position.set(0, sy / 2, 0);
      } else {
        const yaw = Number.isFinite(p.yaw) ? p.yaw : 0;
        const pitch = clamp(Number.isFinite(p.pitch) ? p.pitch : 0, -0.72, 0.72);
        const vx = p.vel?.x ?? 0;
        const vz = p.vel?.z ?? 0;
        const speed = Math.hypot(vx, vz);
        const fx = -Math.sin(yaw);
        const fz = -Math.cos(yaw);
        const rx = Math.cos(yaw);
        const rz = -Math.sin(yaw);
        const fwdSpeed = vx * fx + vz * fz;
        const sideSpeed = vx * rx + vz * rz;

        const targetCrouch = p.low ? 1 : 0;
        const smooth = 1 - Math.exp(-16 * clamp(dt, 0, 0.1));
        crouchBlend += (targetCrouch - crouchBlend) * smooth;
        const isSliding = crouchBlend > 0.5 && speed > 5.0;

        rigRoot.rotation.y = yaw;
        rigRoot.rotation.z = clamp(-sideSpeed * 0.008, -0.14, 0.14);

        const running = speed > 0.6 && (p.onGround !== false) && crouchBlend < 0.4;
        if (running) {
          stridePhase += clamp(dt, 0, 0.1) * clamp(speed * 1.05, 4.5, 13.5);
        }
        const strideAmp = running ? clamp(speed / 12, 0.12, 0.52) : 0;
        const bobY = running ? Math.abs(Math.sin(stridePhase)) * 0.032 * (strideAmp / 0.52) : 0;
        rigRoot.position.y = bobY * (1 - crouchBlend);

        // Engrossa o contorno proporcionalmente à distância da câmera (espessura constante na tela, sem alocar).
        let outlineScale = 1.0;
        if (activeCamera) {
          activeCamera.getWorldPosition(_camPos);
          const dist = _camPos.distanceTo(root.position);
          outlineScale = 1.0 + clamp((dist - 4.0) * 0.008, 0.0, 0.12);
          // Corpo cheio à distância: o tecido ganha brilho próprio na cor do jogador conforme se afasta
          // (de perto o PBR fica legível; de longe o corpo não vira só contorno). Sem alocar.
          const far = clamp((dist - 4.0) / 10.0, 0.0, 1.0);
          if (jacketMat) jacketMat.emissiveIntensity = 0.08 + far * 0.46;
          if (baseMat) baseMat.emissiveIntensity = 0.03 + far * 0.28;
        }
        for (let i = 0; i < outlineMeshes.length; i++) {
          outlineMeshes[i].scale.setScalar(outlineScale);
        }

        const heightScale = box.height / PLAYER.HEIGHT;
        const legScaleY = 1 - crouchBlend * 0.49;
        const legY = baseY.LegL * legScaleY;
        const upperScaleY = 1 - crouchBlend * 0.40;
        const upperY = legY + 0.02 * (1 - crouchBlend);
        const headY = (1 - crouchBlend) * baseY.Head + crouchBlend * (box.height - 0.34);

        const forwardLean = isSliding
          ? -0.26
          : clamp(fwdSpeed * 0.011, -0.10, 0.24) + crouchBlend * 0.18;

        if (pivots.LegL && pivots.LegR) {
          pivots.LegL.position.y = legY;
          pivots.LegR.position.y = legY;
          pivots.LegL.scale.set(1, legScaleY, 1);
          pivots.LegR.scale.set(1, legScaleY, 1);
          if (isSliding) {
            pivots.LegL.rotation.x = 0.52;
            pivots.LegR.rotation.x = -0.32;
          } else if (crouchBlend > 0.2) {
            pivots.LegL.rotation.x = -0.22 * crouchBlend + Math.sin(stridePhase) * strideAmp * 0.4;
            pivots.LegR.rotation.x = 0.14 * crouchBlend - Math.sin(stridePhase) * strideAmp * 0.4;
          } else if (p.onGround === false) {
            pivots.LegL.rotation.x = -0.24;
            pivots.LegR.rotation.x = 0.22;
          } else {
            pivots.LegL.rotation.x = Math.sin(stridePhase) * strideAmp;
            pivots.LegR.rotation.x = -Math.sin(stridePhase) * strideAmp;
          }
        }

        if (pivots.Upper) {
          pivots.Upper.position.y = upperY;
          pivots.Upper.scale.set(1, upperScaleY, 1);
          pivots.Upper.rotation.x = -forwardLean;
          pivots.Upper.rotation.y = running ? Math.sin(stridePhase) * 0.06 * strideAmp : 0;
        }

        if (pivots.Head) {
          pivots.Head.position.y = headY;
          pivots.Head.position.z = -forwardLean * 0.18 * heightScale;
          pivots.Head.rotation.x = pitch;
        }
      }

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
      disposed = true;
      templateListeners.delete(attachRig);
      root.removeFromParent();
      neonMat.dispose();
      outlineMat.dispose();
      jacketMat?.dispose();
      baseMat?.dispose();
      tagMat.dispose();
      texture.dispose();
    },
  };
}

export function createRemotePlayers(scene) {
  const group = new THREE.Group();
  scene.add(group);
  // Inicia o carregamento único do corredor.glb imediatamente.
  loadRunnerTemplate();
  /** id -> avatar */
  const avatars = new Map();
  let lastSyncMs = 0;

  return {
    /**
     * Um avatar por jogador de `players` (estados da rede); some e é apagado quem saiu; morto fica
     * escondido. `roster` é a lista da sala ({ id, name, color }), de onde vêm o nome e a cor.
     */
    sync(players, roster = []) {
      const now = typeof performance !== 'undefined' ? performance.now() : 0;
      const dt = lastSyncMs > 0 ? clamp((now - lastSyncMs) / 1000, 0, 0.1) : 1 / 60;
      lastSyncMs = now;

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
        avatar.update(p, r?.name ?? '', r?.color ?? null, dt);
      }
      for (const [id, avatar] of avatars) {
        if (seen.has(id)) continue;
        avatar.dispose();
        avatars.delete(id);
      }
    },
    /** Quantos avatares existem (para conferir que quem sai é apagado). */
    get count() {
      return avatars.size;
    },
    /** Se o modelo 3D corredor.glb já terminou de carregar. */
    get modelReady() {
      return loadedTemplate !== null;
    },
    /** Nome e cor de cada avatar (para a captura e a depuração). */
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
  const params = typeof window !== 'undefined' && window.location?.search ? new URLSearchParams(window.location.search) : null;
  const distParam = params ? Number(params.get('dist')) : NaN;
  const d = Number.isFinite(distParam) && distParam >= 2 && distParam <= 45 ? distParam : REMOTE_VIEW.GHOST_DISTANCE;
  const showThree = params?.get('corredores') === '3';
  const s = showThree ? Math.max(1.45, d * 0.095) : REMOTE_VIEW.GHOST_SPACING / 2;
  const at = (side, extraD = 0) => ({ x: spawn.x + fx * (d + extraD) - fz * side, y: spawn.y, z: spawn.z + fz * (d + extraD) + fx * side });
  const base = { vel: { x: 0, y: 0, z: 0 }, yaw: spawn.yaw + Math.PI, pitch: 0, weapon: 'rifle', onGround: true, wallrun: false, dead: false };
  if (showThree) {
    return {
      players: [
        { ...base, id: 'fantasma-1', pos: at(-s, 0.2), yaw: spawn.yaw + Math.PI + 0.22, low: false, vel: { x: -fz * 8, y: 0, z: fx * 8 } },
        { ...base, id: 'fantasma-2', pos: at(0, 0), yaw: spawn.yaw + Math.PI, low: false },
        { ...base, id: 'fantasma-3', pos: at(s, 0.15), yaw: spawn.yaw + Math.PI - 0.22, low: true },
      ],
      roster: [
        { id: 'fantasma-1', name: 'Rosa', color: 0 },
        { id: 'fantasma-2', name: 'Verde', color: 1 },
        { id: 'fantasma-3', name: 'Ciano', color: 3 },
      ],
    };
  }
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
