// Outros jogadores da sala (F3-02 posição, F3-04 modelo, F5-08 corredor cyberpunk animado).
//
// Carrega /models/corredor.glb (Meshopt, atlas PBR único, esqueleto leve de 15 ossos e 12 clipes)
// e dirige os ciclos de animação pelo estado já replicado na rede (parado, andar, correr, pular,
// cair, agachar, deslizar, correr na parede, atirar e morrer), com mistura suave (crossFade),
// velocidade de passo casada à velocidade no chão (sem deslizar pés) e braço da arma ligado à mira.
// - Preserva medidas de colisão (shared/combat/playerBox.js), contorno por distância (morph target
//   ThickOutline) e visibilidade em cinza a 20 m.
// - Materiais 100% padrão Three.js (MeshStandardMaterial, compatível com WebGPU).
// - Zero alocação por quadro; descarte limpo ao sair da sala.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { prepararModelo } from './ktx2.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { NET, PLAYER, REMOTE_VIEW } from '../../shared/constants.js';
import { playerBox } from '../../shared/combat/playerBox.js';
import { BOX_TYPES, railSegment } from '../../shared/maps/format.js';
import { colorOf } from '../../shared/net/colors.js';
import { BLOOM_SCALE, getArtQuality } from '../config/artPalette.js';
import { limitarTexturas } from './limitarTexturas.js';
import { createRemoteWeaponRig, preloadRemoteWeapons } from './remoteWeapons.js';

const RUNNER_MODEL_URL = '/models/corredor.glb';

/** Clipes esperados no corredor.glb (gerados por scripts/art/animate_runner.py). */
export const RUNNER_CLIPS = Object.freeze([
  'Idle', 'Walk', 'Run', 'Jump', 'Fall',
  'Crouch', 'CrouchWalk', 'Slide', 'WallrunL', 'WallrunR',
  'Shoot', 'Die',
]);

/** Velocidades naturais (m/s) de cada ciclo de locomoção para casar passada com chão. */
const STRIDE_SPEED = Object.freeze({
  Walk: 2.65,
  Run: 7.9,
  CrouchWalk: 3.0,
  WallrunL: 9.5,
  WallrunR: 9.5,
});

/** Tempo de mistura suave (s) ao entrar em cada estado. */
const FADE_TIME = Object.freeze({
  Idle: 0.20,
  Walk: 0.18,
  Run: 0.16,
  Jump: 0.10,
  Fall: 0.14,
  Crouch: 0.16,
  CrouchWalk: 0.16,
  Slide: 0.12,
  WallrunL: 0.12,
  WallrunR: 0.12,
  Die: 0.10,
});

const DIE_HIDE_AFTER_S = 1.85;
const SHOOT_RECOIL_DECAY = 9.5;
const LAND_SQUAT_DURATION = 0.28;
const WALL_PUSH_DURATION = 0.24;
const DASH_LUNGE_DURATION = 0.22;
const SHOOT_TRACK_BONES = new Set(['Chest', 'UpperArmR', 'ForearmR']);

/** Caixa unitária usada apenas enquanto o .glb ainda carrega nos primeiros milissegundos. */
const FALLBACK_BOX = new THREE.BoxGeometry(1, 1, 1);

/** Objetos temporários pré-alocados (zero alocação por quadro). */
const _tmpColor = new THREE.Color();
const _darkCloth = new THREE.Color(0x1a1d25);
const _darkPlate = new THREE.Color(0x0d0e13);
/**
 * Traje de perto x silhueta de longe (F5-08/F5-11). De perto: tecido técnico grafite e placas foscas escuras,
 * a cor do jogador só nos circuitos, frisos e visor. De `nearDist` a `farDist` o corpo acende na cor do jogador
 * (tecido, placas e o miolo do neon), para o corredor seguir o elemento mais visível em cinza.
 * `far` é a fração da distância nessa faixa, elevada a `curve` (sobe mais cedo, sem pular).
 */
const BODY_FILL = {
  nearDist: 3.5, farDist: 12, curve: 0.5, neonNear: 0.55, outlineNear: 0.5, outlineFar: 0.95,
  tintNear: 0.05, tintFar: 0.30,
  jacketNear: 0.0, jacketFar: 1.7, baseNear: 0.0, baseFar: 1.15,
  baseGainNear: 0.62, baseGainFar: 1.5,
  glowNear: 0.10, glowFar: 1.0, glowTintNear: 0.12,
  neon: 1.55, neonLift: 0.22, refLum: 0.28, minScale: 0.2,
};

/**
 * Quanto do preenchimento cada cor precisa: o rosa (escuro em cinza) leva tudo; verde, ciano, amarelo e
 * branco já são claros e levam menos, para não ficarem pastel. Calculado uma vez por cor, não por quadro.
 */
export function bodyFillScale(color) {
  const lum = 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
  return clamp((BODY_FILL.refLum / Math.max(lum, 1e-3)) ** 1.5, BODY_FILL.minScale, 1);
}
const _white = new THREE.Color(0xffffff);
const _camPos = new THREE.Vector3();
const _rigWorldQ = new THREE.Quaternion();
const _parentWorldQ = new THREE.Quaternion();
const _invParentQ = new THREE.Quaternion();
const _deltaQ = new THREE.Quaternion();
const _rightAxis = new THREE.Vector3(1, 0, 0);
const _localAxis = new THREE.Vector3();

/** Cache único do modelo base (geometrias, clipes e atlas PBR compartilhados entre todos os jogadores). */
let templatePromise = null;
let loadedTemplate = null;
const templateListeners = new Set();

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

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

/** Filtra o clipe de disparo para agir só nas rotações de peito e braço direito, sem mutar buffers compartilhados. */
function buildAdditiveShootClip(clips) {
  const shootRaw = clips.find((c) => c.name === 'Shoot');
  const idleRaw = clips.find((c) => c.name === 'Idle');
  if (!shootRaw) return null;
  const upperTracks = shootRaw.tracks
    .filter((tr) => {
      const [boneName, prop] = tr.name.split('.');
      return prop === 'quaternion' && SHOOT_TRACK_BONES.has(boneName);
    })
    .map((tr) => tr.clone());
  const filtered = new THREE.AnimationClip('Shoot', shootRaw.duration, upperTracks);
  if (idleRaw) {
    return THREE.AnimationUtils.makeClipAdditive(filtered, 0, idleRaw, 24);
  }
  return filtered;
}

function loadRunnerTemplate() {
  if (loadedTemplate) return Promise.resolve(loadedTemplate);
  if (templatePromise) return templatePromise;
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return Promise.resolve(null);

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  templatePromise = loader.loadAsync(prepararModelo(loader, RUNNER_MODEL_URL)).then((gltf) => {
    // Qualidade baixa: imagens do corredor em no máximo 512 (menos memória e abertura mais rápida).
    if (getArtQuality() === 'baixa') limitarTexturas(gltf.scene);
    let sharedPbrMat = null;
    let meshCount = 0;
    gltf.scene.traverse((obj) => {
      if (!obj.isMesh) return;
      meshCount++;
      if (!sharedPbrMat && obj.name && !obj.name.endsWith('Neon') && !obj.name.endsWith('Outline') && obj.material) {
        sharedPbrMat = configurePbrMaterial(obj.material);
      }
    });

    if (!sharedPbrMat || meshCount === 0) {
      console.warn('LUZ NEGRA: corredor.glb sem malhas esperadas; mantendo reserva.');
      return null;
    }

    const rawClips = gltf.animations ?? [];
    const clipMap = new Map();
    for (const c of rawClips) {
      if (c.name === 'Shoot') continue;
      clipMap.set(c.name, c);
    }
    const shootClip = buildAdditiveShootClip(rawClips);
    if (shootClip) clipMap.set('Shoot', shootClip);

    loadedTemplate = { scene: gltf.scene, pbrMat: sharedPbrMat, clips: clipMap };
    for (const cb of templateListeners) cb(loadedTemplate);
    templateListeners.clear();
    return loadedTemplate;
  }).catch((err) => {
    console.warn('LUZ NEGRA: falha ao carregar corredor.glb:', err?.message ?? err);
    return null;
  });

  return templatePromise;
}

/**
 * Decide o estado de animação do corredor a partir do estado já replicado pela rede
 * ({ vel, onGround, low, wallrun, dead }), com histerese leve para evitar tremedeira.
 */
export function resolveAnimState(p, { wallSide = 'R', prevState = 'Idle' } = {}) {
  if (p?.dead) return 'Die';
  const vx = p?.vel?.x ?? 0;
  const vy = p?.vel?.y ?? 0;
  const vz = p?.vel?.z ?? 0;
  const speed = Math.hypot(vx, vz);

  if (p?.wallrun) return wallSide === 'L' ? 'WallrunL' : 'WallrunR';

  if (p?.onGround === false) {
    if (vy > 0.8) return 'Jump';
    if (vy < -0.5) return 'Fall';
    return prevState === 'Jump' ? 'Jump' : 'Fall';
  }

  if (p?.low) {
    const slideEnter = prevState === 'Slide' ? 4.2 : 5.0;
    if (speed > slideEnter) return 'Slide';
    const crouchWalkEnter = prevState === 'CrouchWalk' ? 0.35 : 0.55;
    return speed > crouchWalkEnter ? 'CrouchWalk' : 'Crouch';
  }

  const runEnter = prevState === 'Run' ? 4.0 : 4.8;
  if (speed > runEnter) return 'Run';
  const walkEnter = prevState === 'Walk' ? 0.30 : 0.45;
  if (speed > walkEnter) return 'Walk';
  return 'Idle';
}

/**
 * Descobre o lado ('L'/'R'), o ponto de contato e a normal externa da face real da parede mais
 * próxima usando as caixas do mapa (sem mudar protocolo de rede).
 */
export function detectWallContact(p, map) {
  const forcedSide = (p?.wallSide === 'L' || p?.wallSide === 'R') ? p.wallSide : null;
  const boxes = map?.boxes;
  if (!boxes || !p?.pos) return { side: forcedSide ?? 'R', point: null, normal: null, dist: Infinity };

  const yaw = Number.isFinite(p.yaw) ? p.yaw : 0;
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  const rx = Math.cos(yaw);
  const rz = -Math.sin(yaw);
  const handY = p.pos.y + PLAYER.HEIGHT * 0.66;
  const probe = PLAYER.RADIUS + 0.65;

  let bestLeft = Infinity;
  let bestRight = Infinity;
  let leftPt = null;
  let rightPt = null;
  let leftNormal = null;
  let rightNormal = null;

  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (b.uv && !b.solid) continue;
    if (handY < b.min.y || handY > b.max.y) continue;

    // Ponto mais próximo da parede à frente do ombro (para antebraço e palma deslizarem paralelos à parede).
    const px = p.pos.x + fx * 0.34;
    const pz = p.pos.z + fz * 0.34;
    const cx = clamp(px, b.min.x, b.max.x);
    const cz = clamp(pz, b.min.z, b.max.z);
    const dx = cx - px;
    const dz = cz - pz;
    const dist = Math.hypot(dx, dz);
    if (dist > probe || dist < 1e-4) continue;

    // Normal da face real apontando da parede para fora (em direção ao jogador).
    let nx = 0;
    let nz = 0;
    if (Math.abs(dx) >= Math.abs(dz)) {
      nx = dx > 0 ? -1 : 1;
    } else {
      nz = dz > 0 ? -1 : 1;
    }

    const sideDot = (dx * rx + dz * rz) / dist;
    if (sideDot > 0.35 && dist < bestRight) {
      bestRight = dist;
      rightPt = { x: cx, y: handY, z: cz };
      rightNormal = { x: nx, y: 0, z: nz };
    } else if (sideDot < -0.35 && dist < bestLeft) {
      bestLeft = dist;
      leftPt = { x: cx, y: handY, z: cz };
      leftNormal = { x: nx, y: 0, z: nz };
    }
  }

  if (forcedSide === 'L') return { side: 'L', point: leftPt, normal: leftNormal, dist: bestLeft };
  if (forcedSide === 'R') return { side: 'R', point: rightPt, normal: rightNormal, dist: bestRight };
  if (bestLeft < bestRight) return { side: 'L', point: leftPt, normal: leftNormal, dist: bestLeft };
  if (bestRight < bestLeft) return { side: 'R', point: rightPt, normal: rightNormal, dist: bestRight };
  return { side: 'R', point: null, normal: null, dist: Infinity };
}

/** Compatibilidade: devolve apenas o lado ('L' ou 'R') da parede na corrida na parede. */
export function detectWallSide(p, map) {
  return detectWallContact(p, map).side;
}

/**
 * Deduz se o jogador remoto está deslizando num corrimão do mapa (não há flag de corrimão no
 * protocolo de rede): fora do chão, fora da parede, pés perto de um trilho e velocidade alinhada.
 */
export function detectRailRide(p, map) {
  const boxes = map?.boxes;
  if (!boxes || !p?.pos || !p?.vel || p.onGround || p.wallrun || p.dead) return false;
  const speed = Math.hypot(p.vel.x, p.vel.y, p.vel.z);
  if (speed < 3.5) return false;

  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (b.type !== BOX_TYPES.RAIL) continue;
    const seg = railSegment(b);
    if (!seg) continue;
    const dx = seg.to.x - seg.from.x;
    const dy = seg.to.y - seg.from.y;
    const dz = seg.to.z - seg.from.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) continue;
    const tx = dx / len;
    const ty = dy / len;
    const tz = dz / len;
    const proj = clamp((p.pos.x - seg.from.x) * tx + (p.pos.y - seg.from.y) * ty + (p.pos.z - seg.from.z) * tz, 0, len);
    const cx = seg.from.x + tx * proj;
    const cy = seg.from.y + ty * proj;
    const cz = seg.from.z + tz * proj;
    const dist = Math.hypot(p.pos.x - cx, p.pos.y - cy, p.pos.z - cz);
    if (dist > 0.48) continue;
    const align = Math.abs(p.vel.x * tx + p.vel.y * ty + p.vel.z * tz) / speed;
    if (align > 0.75) return true;
  }
  return false;
}

/** Força de agachamento ao pousar (0..1) proporcional à velocidade vertical da queda (m/s). */
export function computeLandingStrength(fallSpeed) {
  if (!(fallSpeed > 3.5)) return 0;
  return clamp((fallSpeed - 3.5) / 13.0, 0.18, 1.0);
}

/**
 * Aplica uma rotação incremental em torno do eixo +X (direita) do personagem sobre um osso,
 * independente do roll local do osso na armadura (zero alocação).
 */
function applyCharacterPitch(bone, rigRoot, angleRad) {
  if (!bone || !bone.parent || Math.abs(angleRad) < 1e-5) return;
  rigRoot.getWorldQuaternion(_rigWorldQ);
  bone.parent.getWorldQuaternion(_parentWorldQ);
  _invParentQ.copy(_parentWorldQ).invert().multiply(_rigWorldQ);
  _localAxis.copy(_rightAxis).applyQuaternion(_invParentQ).normalize();
  _deltaQ.setFromAxisAngle(_localAxis, angleRad);
  bone.quaternion.premultiply(_deltaQ);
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

/**
 * Um corredor cyberpunk remoto animado: esqueleto leve + AnimationMixer com mistura suave,
 * braço da arma ligado à mira, contorno por distância (morph target) e nome flutuante.
 */
function createAvatar() {
  const root = new THREE.Group();

  // Materiais exclusivos deste jogador (criados uma vez ao entrar na sala, nunca por quadro).
  const neonMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffffff,
    // Forte o bastante para passar do limiar do bloom (0,80) sem estourar para branco (cor saturada).
    emissiveIntensity: BLOOM_SCALE.PLAYER_ACCENT * BODY_FILL.neon,
    roughness: 0.22,
    metalness: 0.06,
  });
  const outlineMat = new THREE.MeshStandardMaterial({
    color: 0x050308,
    emissive: 0xffffff,
    // Contorno discreto: só marca a borda; quem enche o corpo de cor é o neon e o tecido.
    emissiveIntensity: 0.95,
    roughness: 1.0,
    metalness: 0.0,
    side: THREE.BackSide,
  });
  // Placas largas (peito, ombros, braços, coxas, canelas): de perto, compósito fosco escuro com leve brilho
  // de fundo; de longe acendem na cor do jogador e enchem a silhueta.
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0x0d0e13,
    emissive: 0xffffff,
    emissiveIntensity: 0,
    roughness: 0.62,
    metalness: 0.35,
  });
  const playerColor = new THREE.Color(0xffffff);
  let lastFar = -1;
  let neonFull = BLOOM_SCALE.PLAYER_ACCENT * BODY_FILL.neon; // brilho máximo do neon desta cor

  // Clones leves do material PBR base (compartilham as mesmas texturas do atlas único na GPU).
  let jacketMat = null;
  let baseMat = null;
  let activeCamera = null;
  const outlineMeshes = [];
  const handMorphMeshes = [];

  // Reserva leve exibida apenas nos poucos milissegundos enquanto o .glb carrega.
  const fallback = new THREE.Group();
  const fbBody = new THREE.Mesh(FALLBACK_BOX, neonMat);
  const fbEdge = new THREE.Mesh(FALLBACK_BOX, outlineMat);
  fallback.add(fbEdge, fbBody);
  root.add(fallback);

  // Contêiner do rig animado.
  const rigHolder = new THREE.Group();
  rigHolder.visible = false;
  root.add(rigHolder);

  let rigScene = null;
  let mixer = null;
  const actions = new Map();
  const bones = {
    Head: null, Chest: null,
    UpperArmR: null, ForearmR: null, UpperArmL: null, ForearmL: null,
    ThighL: null, ShinL: null, ThighR: null, ShinR: null,
  };
  const weaponRig = createRemoteWeaponRig(rigHolder, root);
  let currentState = null;
  let currentAction = null;
  let rigAttached = false;
  let disposed = false;
  let shownName = null;
  let shownColor = null;
  let wasDead = false;
  let initialized = false;
  let dieTimer = 0;
  let shootRecoil = 0;
  let smoothedPitch = 0;
  let smoothedLeanZ = 0;
  // Estados dinâmicos deduzidos da velocidade/transições já replicadas (pouso, pulo na parede, impulso).
  let prevOnGround = true;
  let prevWallrun = false;
  let prevSpeed = 0;
  let prevVy = 0;
  let peakFallSpeed = 0;
  let landTimer = LAND_SQUAT_DURATION;
  let landStrength = 0;
  let wallPushTimer = 0;
  let wallPushSide = 'L';
  let dashTimer = 0;
  let fill = 1; // parte do preenchimento que esta cor precisa (bodyFillScale)

  /**
   * Aplica a mistura perto/longe (0 = traje escuro de perto, 1 = silhueta cheia de longe). Só mexe em
   * números e cores já existentes (sem alocar); chamada por quadro só quando a distância muda o bastante.
   */
  function applyDistanceFill(far) {
    const lerp = (a, b) => a + (b - a) * far;
    neonMat.emissive.copy(playerColor).lerp(_white, BODY_FILL.neonLift * fill * far);
    neonMat.color.copy(neonMat.emissive);
    // Contorno só marca a borda de perto; fica mais forte de longe, junto com o preenchimento.
    outlineMat.emissiveIntensity = lerp(BODY_FILL.outlineNear, BODY_FILL.outlineFar);

    glowMat.color.copy(_darkPlate).lerp(playerColor, lerp(BODY_FILL.glowTintNear, 1) * (0.5 + 0.5 * fill));
    glowMat.emissive.copy(neonMat.emissive);
    // De perto o neon brilha menos (o halo do bloom não cobre o tecido); de longe volta ao máximo.
    neonMat.emissiveIntensity = neonFull * lerp(BODY_FILL.neonNear, 1);
    glowMat.emissiveIntensity = neonFull * lerp(BODY_FILL.glowNear, BODY_FILL.glowFar);

    if (jacketMat) {
      jacketMat.color.copy(_darkCloth).lerp(playerColor, lerp(BODY_FILL.tintNear, BODY_FILL.tintFar) * (0.5 + 0.5 * fill));
      jacketMat.emissiveIntensity = fill * lerp(BODY_FILL.jacketNear, BODY_FILL.jacketFar);
    }
    if (baseMat) {
      const g = lerp(BODY_FILL.baseGainNear, BODY_FILL.baseGainFar);
      baseMat.color.setRGB(0.95 * g, 0.96 * g, 1.04 * g);
      baseMat.emissiveIntensity = fill * lerp(BODY_FILL.baseNear, BODY_FILL.baseFar);
    }
    lastFar = far;
  }

  function applyPlayerColor(colorHex) {
    _tmpColor.set(colorHex);
    playerColor.copy(_tmpColor);
    fill = bodyFillScale(_tmpColor);
    // Cores claras (verde, ciano, amarelo, branco) com neon um pouco mais baixo: seguem saturadas e acima do bloom.
    neonFull = BLOOM_SCALE.PLAYER_ACCENT * BODY_FILL.neon * (0.65 + 0.35 * fill);

    outlineMat.color.copy(_tmpColor);
    outlineMat.emissive.copy(_tmpColor);
    if (jacketMat) jacketMat.emissive.copy(_tmpColor);
    if (baseMat) baseMat.emissive.copy(_tmpColor);
    applyDistanceFill(lastFar < 0 ? 0 : lastFar);
    weaponRig.setColor(colorHex);
  }

  function transitionTo(nextState, immediate = false) {
    if (!mixer || currentState === nextState) return;
    const nextAction = actions.get(nextState) ?? actions.get('Idle');
    if (!nextAction) return;

    const fade = immediate ? 0 : (FADE_TIME[nextState] ?? 0.16);
    nextAction.reset();
    nextAction.enabled = true;
    nextAction.setEffectiveWeight(1);

    if (nextState === 'Die') {
      nextAction.setLoop(THREE.LoopOnce, 1);
      nextAction.clampWhenFinished = true;
    } else {
      nextAction.setLoop(THREE.LoopRepeat, Infinity);
      nextAction.clampWhenFinished = false;
    }

    nextAction.play();
    if (currentAction && currentAction !== nextAction && fade > 0) {
      currentAction.crossFadeTo(nextAction, fade, false);
    } else if (currentAction && currentAction !== nextAction) {
      currentAction.stop();
    }

    currentState = nextState;
    currentAction = nextAction;
  }

  function triggerShot() {
    shootRecoil = 1.0;
    weaponRig.triggerShot();
    const shootAction = actions.get('Shoot');
    if (shootAction && currentState !== 'Die') {
      shootAction.reset();
      shootAction.enabled = true;
      shootAction.setLoop(THREE.LoopOnce, 1);
      shootAction.clampWhenFinished = false;
      shootAction.setEffectiveWeight(0.95);
      shootAction.play();
    }
  }

  function attachRig(tpl) {
    if (!tpl || rigAttached || disposed) return;
    jacketMat = tpl.pbrMat.clone();
    baseMat = tpl.pbrMat.clone();

    rigScene = SkeletonUtils.clone(tpl.scene);
    let camHookSet = false;

    rigScene.traverse((obj) => {
      if (obj.isBone && obj.name in bones) {
        bones[obj.name] = obj;
      }
      if (!obj.isMesh) return;
      obj.castShadow = false;
      obj.receiveShadow = false;
      // Evita corte falso quando o corredor desliza, agacha ou cai fora da esfera de bind pose.
      obj.frustumCulled = false;

      if (obj.morphTargetDictionary && ('MaoAbertaL' in obj.morphTargetDictionary || 'MaoAbertaR' in obj.morphTargetDictionary)) {
        handMorphMeshes.push(obj);
      }

      if (obj.name.endsWith('Outline')) {
        obj.material = outlineMat;
        outlineMeshes.push(obj);
      } else if (obj.name.endsWith('Neon')) {
        obj.material = neonMat;
      } else if (obj.name.endsWith('Glow')) {
        obj.material = glowMat;
      } else if (obj.name.endsWith('Jacket')) {
        obj.material = jacketMat;
      } else {
        obj.material = baseMat;
        if (!camHookSet) {
          obj.onBeforeRender = (_r, _s, cam) => {
            activeCamera = cam;
          };
          camHookSet = true;
        }
      }
    });

    rigHolder.add(rigScene);

    mixer = new THREE.AnimationMixer(rigScene);
    for (const [name, clip] of tpl.clips) {
      const action = mixer.clipAction(clip);
      if (name === 'Shoot') {
        action.blendMode = THREE.AdditiveAnimationBlendMode;
        action.setLoop(THREE.LoopOnce, 1);
      }
      actions.set(name, action);
    }

    if (shownColor) applyPlayerColor(shownColor);
    rigAttached = true;
    rigHolder.visible = true;
    fallback.visible = false;
    transitionTo('Idle', true);
  }

  if (loadedTemplate) attachRig(loadedTemplate);
  else templateListeners.add(attachRig);

  // Nome flutuante acima da cabeça (mesmo comportamento da F3-04).
  const canvas = document.createElement('canvas');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const tagMat = new THREE.SpriteMaterial({ map: texture, sizeAttenuation: false, depthTest: true, transparent: true });
  const tag = new THREE.Sprite(tagMat);
  tag.center.set(0.5, 0);
  tag.visible = false;
  root.add(tag);

  return {
    root,
    triggerShot,
    /** Acompanha um estado da rede ({ pos, vel, low, yaw, pitch, onGround, wallrun, dead }) com nome e cor da sala. */
    update(p, name, colorIndex, dt = 1 / 60, map = null) {
      const stepDt = clamp(dt, 0, 0.1);
      const color = colorOf(colorIndex);
      if (color !== shownColor) {
        applyPlayerColor(color);
      }

      const box = playerBox(p);
      root.position.set(p.pos.x, p.pos.y, p.pos.z);

      // Ciclo de morte: ao morrer, toca o clipe Die no lugar e esconde após acomodar no chão.
      if (p.dead) {
        const freezeDie = Number.isFinite(p.animTime);
        if (!initialized && !freezeDie) {
          // Já chegou morto (ex.: entrou na sala durante a morte): esconde direto.
          wasDead = true;
          initialized = true;
          root.visible = false;
          return;
        }
        if (!wasDead) {
          wasDead = true;
          initialized = true;
          dieTimer = 0;
          if (rigAttached) {
            transitionTo('Die', freezeDie);
            weaponRig.onDeath();
            if (freezeDie) weaponRig.updateDead(0.45, true);
          }
        }
        dieTimer += stepDt;
        const showCorpse = rigAttached && (freezeDie || dieTimer < DIE_HIDE_AFTER_S);
        root.visible = showCorpse;
        tag.visible = false;
        if (!freezeDie) weaponRig.updateDead(stepDt, showCorpse);
        if (showCorpse && mixer) {
          if (freezeDie) {
            const yaw = Number.isFinite(p.yaw) ? p.yaw : 0;
            rigHolder.rotation.set(0, yaw, 0);
            const dieAction = actions.get('Die');
            if (dieAction) {
              if (currentState !== 'Die') transitionTo('Die', true);
              dieAction.time = clamp(p.animTime, 0, dieAction.getClip().duration);
              mixer.update(0);
            }
          } else {
            mixer.update(stepDt);
          }
        }
        return;
      }

      // Vivo (ou acabou de renascer).
      const justRespawned = wasDead;
      if (justRespawned) weaponRig.onRespawn();
      wasDead = false;
      initialized = true;
      root.visible = true;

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
        const rawPitch = clamp(Number.isFinite(p.pitch) ? p.pitch : 0, -1.05, 1.05);
        const vx = p.vel?.x ?? 0;
        const vy = p.vel?.y ?? 0;
        const vz = p.vel?.z ?? 0;
        const speed = Math.hypot(vx, vz);
        const fx = -Math.sin(yaw);
        const fz = -Math.cos(yaw);
        const rx = Math.cos(yaw);
        const rz = -Math.sin(yaw);
        const fwdSpeed = vx * fx + vz * fz;
        const sideSpeed = vx * rx + vz * rz;

        const wallContact = (p.wallrun || p.wallSide) ? detectWallContact(p, map) : null;
        const wallSide = wallContact?.side ?? 'R';
        const onRail = detectRailRide(p, map);
        const nextState = onRail
          ? 'Crouch'
          : resolveAnimState(p, { wallSide, prevState: currentState ?? 'Idle' });
        transitionTo(nextState, justRespawned || Number.isFinite(p.animTime));

        // Dedução de pouso proporcional à queda, pulo na parede e impulso/dash pelo estado replicado.
        const onGroundNow = p.onGround !== false;
        if (!Number.isFinite(p.animTime)) {
          if (!onGroundNow && !p.wallrun && !onRail) {
            peakFallSpeed = Math.max(peakFallSpeed, -vy);
          } else if (onGroundNow && !prevOnGround) {
            const strength = computeLandingStrength(peakFallSpeed);
            if (strength > 0) {
              landStrength = strength;
              landTimer = 0;
            }
            peakFallSpeed = 0;
          } else if (p.wallrun || onRail) {
            peakFallSpeed = 0;
          }

          if (prevWallrun && !p.wallrun && vy > 1.5) {
            wallPushTimer = WALL_PUSH_DURATION;
          } else if (!onGroundNow && !p.wallrun && (vy - prevVy) > 4.5) {
            const nearWall = detectWallContact(p, map);
            if (nearWall.dist < 0.7) {
              wallPushSide = nearWall.side;
              wallPushTimer = WALL_PUSH_DURATION;
            }
          }
          if (p.wallrun) wallPushSide = wallSide;

          if (!p.low && (speed - prevSpeed) > 4.8 && speed > 10.5) {
            dashTimer = DASH_LUNGE_DURATION;
          }

          if (landTimer < LAND_SQUAT_DURATION) landTimer = Math.min(LAND_SQUAT_DURATION, landTimer + stepDt);
          if (wallPushTimer > 0) wallPushTimer = Math.max(0, wallPushTimer - stepDt);
          if (dashTimer > 0) dashTimer = Math.max(0, dashTimer - stepDt);
        }
        prevOnGround = onGroundNow;
        prevWallrun = !!p.wallrun;
        prevSpeed = speed;
        prevVy = vy;

        const landDip = Number.isFinite(p.landImpact)
          ? clamp(p.landImpact, 0, 1)
          : (landTimer < LAND_SQUAT_DURATION ? landStrength * Math.sin(Math.PI * (landTimer / LAND_SQUAT_DURATION)) : 0);
        const wallPush = Number.isFinite(p.wallPushImpact)
          ? clamp(p.wallPushImpact, 0, 1)
          : (wallPushTimer > 0 ? wallPushTimer / WALL_PUSH_DURATION : 0);
        const activePushSide = (p.wallSide === 'L' || p.wallSide === 'R') ? p.wallSide : wallPushSide;
        const dashAmount = Number.isFinite(p.dashImpact)
          ? clamp(p.dashImpact, 0, 1)
          : (dashTimer > 0 ? Math.sin(Math.PI * (dashTimer / DASH_LUNGE_DURATION)) : 0);

        // Velocidade de reprodução casada à velocidade no chão/parede (evita deslize de pés).
        if (currentAction) {
          const baseSpeed = STRIDE_SPEED[nextState];
          if (baseSpeed) {
            const rate = clamp(speed / baseSpeed, 0.50, 2.25);
            const reverse = (nextState === 'Walk' || nextState === 'Run' || nextState === 'CrouchWalk')
              && fwdSpeed < -0.6 && Math.abs(fwdSpeed) > Math.abs(sideSpeed) * 0.7;
            currentAction.setEffectiveTimeScale(reverse ? -rate : rate);
          } else {
            currentAction.setEffectiveTimeScale(1.0);
          }
        }

        // Disparo contínuo (ex.: modo fantasma de demonstração ou flag de estado).
        if (p.firing && shootRecoil < 0.25) {
          triggerShot();
        }
        shootRecoil = Math.max(0, shootRecoil - stepDt * SHOOT_RECOIL_DECAY);

        // Inclinação lateral sutil ao strafar + impulso para fora ao pular da parede + lean no dash.
        const pushKickZ = wallPush > 0 ? (activePushSide === 'L' ? 0.16 : -0.16) * wallPush : 0;
        const targetLeanZ = p.wallrun ? 0 : (clamp(-sideSpeed * 0.007, -0.10, 0.10) + pushKickZ);
        const smooth = 1 - Math.exp(-16 * stepDt);
        smoothedLeanZ += (targetLeanZ - smoothedLeanZ) * smooth;
        smoothedPitch += (rawPitch - smoothedPitch) * smooth;

        rigHolder.position.set(0, -landDip * 0.28, 0);
        rigHolder.rotation.set(-dashAmount * 0.20 - landDip * 0.14, yaw, smoothedLeanZ);

        // Avança o AnimationMixer (ou fixa o instante em capturas determinísticas com animTime).
        if (Number.isFinite(p.animTime) && currentAction) {
          const clipDur = currentAction.getClip().duration || 1;
          currentAction.time = ((p.animTime % clipDur) + clipDur) % clipDur;
          mixer.update(0);
        } else {
          mixer.update(stepDt);
        }

        // Atualiza matrizes do esqueleto para aplicar pouso proporcional e mira.
        rigHolder.updateMatrixWorld(true);

        // Agachamento proporcional ao pouso nos joelhos/coxas (sem interromper o clipe atual).
        if (landDip > 0.01) {
          applyCharacterPitch(bones.ThighL, rigHolder, landDip * 0.62);
          applyCharacterPitch(bones.ThighR, rigHolder, landDip * 0.56);
          bones.ThighL?.updateMatrixWorld(true);
          bones.ThighR?.updateMatrixWorld(true);
          applyCharacterPitch(bones.ShinL, rigHolder, -landDip * 1.15);
          applyCharacterPitch(bones.ShinR, rigHolder, -landDip * 1.05);
        }

        const aimPitch = Number.isFinite(p.animTime) ? rawPitch : smoothedPitch;
        const recoilKick = shootRecoil * shootRecoil;
        applyCharacterPitch(bones.Chest, rigHolder, aimPitch * 0.18 + recoilKick * 0.05 - landDip * 0.18 - dashAmount * 0.16);
        bones.Chest?.updateMatrixWorld(true);
        applyCharacterPitch(bones.Head, rigHolder, aimPitch * 0.62 + landDip * 0.16 + dashAmount * 0.14);

        // Arma 3D na mão com pose por arma, troca (~0,25 s), coice, clarão e IK de 2 ossos
        // (mão livre no chão no deslize, mão na superfície da parede no wallrun, empurrão ao pular).
        weaponRig.updateAlive({
          weaponId: p.weapon,
          state: nextState,
          aimPitch,
          dt: stepDt,
          bones,
          frozen: Number.isFinite(p.animTime),
          firing: !!p.firing,
          wallContact,
          wallPush,
          wallPushSide: activePushSide,
          landDip,
          dashAmount,
        });

        // Engrossa o contorno de forma discreta com a distância via morph target ThickOutline
        // e preenche o corpo à distância para o corredor nunca virar só contorno ("aramado").
        let outlineFactor = 0.0;
        if (activeCamera) {
          activeCamera.getWorldPosition(_camPos);
          const dist = _camPos.distanceTo(root.position);
          outlineFactor = clamp((dist - 4.0) * 0.03, 0.0, 0.5);
          const far = clamp((dist - BODY_FILL.nearDist) / (BODY_FILL.farDist - BODY_FILL.nearDist), 0.0, 1.0) ** BODY_FILL.curve;
          if (Math.abs(far - lastFar) > 0.004) applyDistanceFill(far);
        }
        for (let i = 0; i < outlineMeshes.length; i++) {
          const m = outlineMeshes[i];
          const idx = m.morphTargetDictionary?.ThickOutline ?? 0;
          if (m.morphTargetInfluences && idx < m.morphTargetInfluences.length) {
            m.morphTargetInfluences[idx] = outlineFactor;
          }
        }
        // Abre a mão do lado da parede (shape key MaoAbertaL/R) somente durante a corrida na parede.
        const openL = nextState === 'WallrunL' ? 1.0 : 0.0;
        const openR = nextState === 'WallrunR' ? 1.0 : 0.0;
        for (let i = 0; i < handMorphMeshes.length; i++) {
          const m = handMorphMeshes[i];
          const d = m.morphTargetDictionary;
          if (!d || !m.morphTargetInfluences) continue;
          if ('MaoAbertaL' in d) m.morphTargetInfluences[d.MaoAbertaL] = openL;
          if ('MaoAbertaR' in d) m.morphTargetInfluences[d.MaoAbertaR] = openR;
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
      } else {
        tag.visible = !!name;
      }
      shownColor = color;
    },
    get name() {
      return shownName;
    },
    get color() {
      return shownColor;
    },
    get state() {
      return currentState ?? 'Idle';
    },
    get wallMetrics() {
      return weaponRig.wallMetrics;
    },
    dispose() {
      disposed = true;
      templateListeners.delete(attachRig);
      if (mixer && rigScene) {
        mixer.stopAllAction();
        mixer.uncacheRoot(rigScene);
      }
      actions.clear();
      outlineMeshes.length = 0;
      handMorphMeshes.length = 0;
      weaponRig.dispose();
      root.removeFromParent();
      neonMat.dispose();
      glowMat.dispose();
      outlineMat.dispose();
      jacketMat?.dispose();
      baseMat?.dispose();
      tagMat.dispose();
      texture.dispose();
    },
  };
}

export function createRemotePlayers(scene, { map = null } = {}) {
  const group = new THREE.Group();
  scene.add(group);
  // Inicia o carregamento único do corredor.glb e das 4 armas imediatamente.
  loadRunnerTemplate();
  preloadRemoteWeapons();
  /** id -> avatar */
  const avatars = new Map();
  let lastSyncMs = 0;

  return {
    /**
     * Um avatar por jogador de `players` (estados da rede); some e é apagado quem saiu; morto toca
     * a animação de queda e depois esconde. `roster` é a lista da sala ({ id, name, color }).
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
        avatar.update(p, r?.name ?? '', r?.color ?? null, dt, map);
      }
      for (const [id, avatar] of avatars) {
        if (seen.has(id)) continue;
        avatar.dispose();
        avatars.delete(id);
      }
    },
    /** Dispara o coice de tiro no braço da arma de um jogador remoto (ex.: evento de combate do servidor). */
    triggerShot(id) {
      avatars.get(id)?.triggerShot();
    },
    /** Quantos avatares existem (para conferir que quem sai é apagado). */
    get count() {
      return avatars.size;
    },
    /** Se o modelo 3D corredor.glb já terminou de carregar. */
    get modelReady() {
      return loadedTemplate !== null;
    },
    /** Nome, cor, estado de animação e métricas da mão na parede de cada avatar. */
    describe() {
      return [...avatars.entries()].map(([id, a]) => ({
        id,
        name: a.name,
        color: a.color,
        visible: a.root.visible,
        state: a.state,
        wall: a.wallMetrics?.active ? { ...a.wallMetrics } : null,
      }));
    },
  };
}

/**
 * Captura de teste (?fantasma=1, só sem sala): dois jogadores falsos à frente do nascimento, um em
 * pé (com velocidade alta, para mostrar a aura da F4-01) e um agachado, olhando para quem nasceu.
 * Com ?anim=estados1 ou ?anim=estados2, mostra vitrine de poses de animação para revisão visual.
 */
export function ghostPlayers(spawn) {
  const fx = -Math.sin(spawn.yaw);
  const fz = -Math.cos(spawn.yaw);
  const params = typeof window !== 'undefined' && window.location?.search ? new URLSearchParams(window.location.search) : null;
  const distParam = params ? Number(params.get('dist')) : NaN;
  const d = Number.isFinite(distParam) && distParam >= 2 && distParam <= 45 ? distParam : REMOTE_VIEW.GHOST_DISTANCE;
  const animShowcase = params?.get('anim') ?? '';
  const showThree = params?.get('corredores') === '3';
  const s = showThree ? Math.max(1.45, d * 0.095) : REMOTE_VIEW.GHOST_SPACING / 2;
  const at = (side, extraD = 0, extraY = 0) => ({
    x: spawn.x + fx * (d + extraD) - fz * side,
    y: spawn.y + extraY,
    z: spawn.z + fz * (d + extraD) + fx * side,
  });
  const base = { vel: { x: 0, y: 0, z: 0 }, yaw: spawn.yaw + Math.PI, pitch: 0, weapon: 'rifle', onGround: true, wallrun: false, dead: false };

  // Vitrines de movimento avançado (?anim=mov-deslize | mov-parede | mov-pouso).
  if (animShowcase === 'mov-deslize') {
    const faceYaw = spawn.yaw + Math.PI - 0.65;
    const runFx = -Math.sin(faceYaw);
    const runFz = -Math.cos(faceYaw);
    return {
      players: [
        { ...base, id: 'mov-s1', pos: at(-1.6, 0.1), yaw: faceYaw + 0.15, pitch: 0.05, weapon: 'rifle', low: true, vel: { x: runFx * 11, y: 0, z: runFz * 11 }, animTime: 0.15 },
        { ...base, id: 'mov-s2', pos: at(0.0, -0.1), yaw: faceYaw - 0.25, pitch: 0.08, weapon: 'spray', low: true, firing: true, vel: { x: runFx * 12, y: 0, z: runFz * 12 }, animTime: 0.25 },
        { ...base, id: 'mov-s3', pos: at(1.6, 0.1), yaw: faceYaw - 0.9, pitch: 0.02, weapon: 'sniper', low: true, vel: { x: runFx * 11, y: 0, z: runFz * 11 }, animTime: 0.35 },
      ],
      roster: [
        { id: 'mov-s1', name: 'Deslize Frente', color: 0 },
        { id: 'mov-s2', name: 'Deslize+Tiro', color: 1 },
        { id: 'mov-s3', name: 'Deslize Perfil', color: 3 },
      ],
    };
  }

  if (animShowcase === 'mov-parede') {
    // Encosta os fantasmas nas duas paredes reais do corredor da estação 5 do treino
    // (?mapa=treino&spawn=5: spawn em x=77, z=0.5, yaw=0; paredes reais em x=76.0 e x=78.0, z=-14..-4).
    // Se aberto fora da estação 5, mantém posicionamento relativo ao spawn.
    const inTreinoWallTower = Math.abs(spawn.x - 77) < 0.5 && Math.abs(spawn.z - 0.5) < 0.5;
    if (inTreinoWallTower) {
      const towardCamYaw = Math.PI; // correndo para +Z (de frente para a câmera)
      const vToward = { x: 0, y: 0, z: 10.5 };
      return {
        players: [
          // Parede real em x=76.0: pos.x = 76.38 -> ombro a ~0,35 m da parede, palma aberta a 0,01 m!
          { ...base, id: 'mov-wr', pos: { x: 76.38, y: 0.72, z: -5.2 }, yaw: towardCamYaw, pitch: 0.04, weapon: 'spray', onGround: false, wallrun: true, vel: vToward, animTime: 0.22 },
          // Parede real em x=78.0: pos.x = 77.62 -> ombro a ~0,35 m da parede, palma aberta a 0,01 m!
          { ...base, id: 'mov-wl', pos: { x: 77.62, y: 0.72, z: -7.8 }, yaw: towardCamYaw, pitch: 0.04, weapon: 'rifle', onGround: false, wallrun: true, vel: vToward, animTime: 0.14 },
        ],
        roster: [
          { id: 'mov-wr', name: 'Parede Dir (palma na parede)', color: 0 },
          { id: 'mov-wl', name: 'Parede Esq (palma na parede)', color: 3 },
        ],
      };
    }
    const faceYaw = spawn.yaw + Math.PI - 0.45;
    const runFx = -Math.sin(faceYaw);
    const runFz = -Math.cos(faceYaw);
    const vWall = { x: runFx * 10.5, y: 0, z: runFz * 10.5 };
    return {
      players: [
        { ...base, id: 'mov-wl', pos: at(-1.6, 0.1, 0.55), yaw: faceYaw, pitch: 0.04, weapon: 'rifle', onGround: false, wallrun: true, wallSide: 'L', vel: vWall, animTime: 0.18 },
        { ...base, id: 'mov-wr', pos: at(0.0, 0.0, 0.55), yaw: faceYaw + 0.35, pitch: 0.04, weapon: 'spray', onGround: false, wallrun: true, wallSide: 'R', vel: vWall, animTime: 0.26 },
        { ...base, id: 'mov-wp', pos: at(1.6, 0.1, 0.72), yaw: faceYaw + 0.15, pitch: -0.05, weapon: 'rifle', onGround: false, wallSide: 'L', wallPushImpact: 0.92, vel: { x: runFx * 8, y: 5.5, z: runFz * 8 }, animTime: 0.18 },
      ],
      roster: [
        { id: 'mov-wl', name: 'Parede Esq', color: 3 },
        { id: 'mov-wr', name: 'Parede Dir', color: 0 },
        { id: 'mov-wp', name: 'Empurrao Pulo', color: 1 },
      ],
    };
  }

  if (animShowcase === 'mov-pouso') {
    const faceYaw = spawn.yaw + Math.PI - 0.55;
    const runFx = -Math.sin(faceYaw);
    const runFz = -Math.cos(faceYaw);
    return {
      players: [
        { ...base, id: 'mov-fall', pos: at(-1.6, 0.1, 0.55), yaw: faceYaw, pitch: -0.25, weapon: 'rifle', onGround: false, vel: { x: runFx * 4, y: -9.5, z: runFz * 4 }, animTime: 0.25 },
        { ...base, id: 'mov-land', pos: at(0.0, 0.0), yaw: faceYaw, pitch: -0.05, weapon: 'spray', onGround: true, landImpact: 0.92, vel: { x: runFx * 3, y: 0, z: runFz * 3 }, animTime: 0.10 },
        { ...base, id: 'mov-dash', pos: at(1.6, 0.1), yaw: faceYaw, pitch: 0.02, weapon: 'can', onGround: true, dashImpact: 0.95, vel: { x: runFx * 16, y: 0, z: runFz * 16 }, animTime: 0.18 },
      ],
      roster: [
        { id: 'mov-fall', name: 'Queda', color: 2 },
        { id: 'mov-land', name: 'Pouso Forte', color: 0 },
        { id: 'mov-dash', name: 'Impulso Dash', color: 3 },
      ],
    };
  }

  // Vitrine de armas parado: as 4 armas seguradas com as duas mãos (com clarão de tiro no Rifle).
  if (animShowcase === 'armas-parado') {
    const faceYaw = spawn.yaw + Math.PI - 0.55;
    return {
      players: [
        { ...base, id: 'arma-rifle', pos: at(-2.1, 0.2), yaw: faceYaw + 0.15, pitch: 0.04, weapon: 'rifle', firing: true, animTime: 0.25 },
        { ...base, id: 'arma-spray', pos: at(-0.7, 0.0), yaw: faceYaw + 0.05, pitch: 0.02, weapon: 'spray', animTime: 0.30 },
        { ...base, id: 'arma-can', pos: at(0.7, 0.0), yaw: faceYaw - 0.05, pitch: 0.05, weapon: 'can', animTime: 0.35 },
        { ...base, id: 'arma-sniper', pos: at(2.1, 0.2), yaw: faceYaw - 0.15, pitch: 0.02, weapon: 'sniper', animTime: 0.40 },
      ],
      roster: [
        { id: 'arma-rifle', name: 'Rifle (tiro)', color: 0 },
        { id: 'arma-spray', name: 'Spray', color: 1 },
        { id: 'arma-can', name: 'Lata', color: 2 },
        { id: 'arma-sniper', name: 'Sniper', color: 3 },
      ],
    };
  }

  // Vitrine de armas correndo: as 4 armas em corrida com as duas mãos e postura própria.
  if (animShowcase === 'armas-correndo') {
    const faceYaw = spawn.yaw + Math.PI - 0.55;
    const runFx = -Math.sin(faceYaw);
    const runFz = -Math.cos(faceYaw);
    const vRun = { x: runFx * 9.5, y: 0, z: runFz * 9.5 };
    return {
      players: [
        { ...base, id: 'run-rifle', pos: at(-2.1, 0.2), yaw: faceYaw, pitch: 0.0, weapon: 'rifle', vel: vRun, animTime: 0.16 },
        { ...base, id: 'run-spray', pos: at(-0.7, 0.0), yaw: faceYaw, pitch: 0.02, weapon: 'spray', vel: vRun, animTime: 0.28 },
        { ...base, id: 'run-can', pos: at(0.7, 0.0), yaw: faceYaw, pitch: 0.04, weapon: 'can', vel: vRun, animTime: 0.40 },
        { ...base, id: 'run-sniper', pos: at(2.1, 0.2), yaw: faceYaw, pitch: 0.0, weapon: 'sniper', vel: vRun, animTime: 0.12 },
      ],
      roster: [
        { id: 'run-rifle', name: 'Rifle Run', color: 0 },
        { id: 'run-spray', name: 'Spray Run', color: 1 },
        { id: 'run-can', name: 'Lata Run', color: 2 },
        { id: 'run-sniper', name: 'Sniper Run', color: 3 },
      ],
    };
  }

  // Vitrine 1: Parado, Correndo (passada alta), Pulando e Deslizando com mira.
  if (animShowcase === 'locomocao') {
    const faceYaw = spawn.yaw + Math.PI - 0.55;
    const runFx = -Math.sin(faceYaw);
    const runFz = -Math.cos(faceYaw);
    return {
      players: [
        { ...base, id: 'anim-idle', pos: at(-2.2, 0.3), yaw: faceYaw + 0.35, pitch: 0.05, animTime: 0.25 },
        { ...base, id: 'anim-run', pos: at(-0.75, 0.0), yaw: faceYaw, pitch: 0.0, vel: { x: runFx * 9.5, y: 0, z: runFz * 9.5 }, animTime: 0.18 },
        { ...base, id: 'anim-jump', pos: at(0.75, 0.0, 0.42), yaw: faceYaw, pitch: -0.18, onGround: false, vel: { x: runFx * 7, y: 4.5, z: runFz * 7 }, animTime: 0.22 },
        { ...base, id: 'anim-slide', pos: at(2.25, 0.2), yaw: faceYaw, pitch: 0.20, low: true, vel: { x: runFx * 11, y: 0, z: runFz * 11 }, animTime: 0.25 },
      ],
      roster: [
        { id: 'anim-idle', name: 'Parado', color: 3 },
        { id: 'anim-run', name: 'Correndo', color: 0 },
        { id: 'anim-jump', name: 'Pulando', color: 1 },
        { id: 'anim-slide', name: 'Deslizando', color: 2 },
      ],
    };
  }

  // Vitrine 2: Agachado, Corrida na Parede, Atirando (mira para cima) e Morrendo (queda).
  if (animShowcase === 'combate') {
    const faceYaw = spawn.yaw + Math.PI - 0.50;
    const runFx = -Math.sin(faceYaw);
    const runFz = -Math.cos(faceYaw);
    return {
      players: [
        { ...base, id: 'anim-crouch', pos: at(-2.25, 0.3), yaw: faceYaw + 0.3, pitch: 0.1, low: true, animTime: 0.4 },
        { ...base, id: 'anim-wallrun', pos: at(-0.75, 0.1, 0.45), yaw: faceYaw, pitch: 0.05, onGround: false, wallrun: true, wallSide: 'L', vel: { x: runFx * 10, y: 0, z: runFz * 10 }, animTime: 0.20 },
        { ...base, id: 'anim-shoot', pos: at(0.75, 0.0), yaw: faceYaw + 0.2, pitch: 0.62, firing: true, animTime: 0.10 },
        { ...base, id: 'anim-die', pos: at(2.25, 0.2), yaw: faceYaw + 0.15, dead: true, animTime: 0.62 },
      ],
      roster: [
        { id: 'anim-crouch', name: 'Agachado', color: 1 },
        { id: 'anim-wallrun', name: 'Parede', color: 3 },
        { id: 'anim-shoot', name: 'Mira+Tiro', color: 0 },
        { id: 'anim-die', name: 'Morrendo', color: 2 },
      ],
    };
  }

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
