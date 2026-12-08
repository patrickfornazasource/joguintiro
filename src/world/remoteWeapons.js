// Armas 3D na mão dos jogadores remotos (acoplamento, poses por arma, IK simples de 2 ossos,
// troca visível ~0,25 s, coice com clarão no cano e queda na morte).
//
// Reaproveita os mesmos GLBs do Armeiro em public/models/{rifle,spray,can,sniper}.glb (zero MB
// extra em disco), filtrando as mãos de primeira pessoa (CyberArm*, *Hands) e compartilhando
// geometrias e texturas em cache único entre todos os jogadores da sala.
// Materiais 100% padrão Three.js (compatível com WebGPU, zero alocação por quadro).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { prepararModelo } from './ktx2.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { getArtQuality } from '../config/artPalette.js';
import { limitarTexturas } from './limitarTexturas.js';

export const WEAPON_IDS = Object.freeze(['rifle', 'spray', 'can', 'sniper']);
export const SWAP_DURATION = 0.25;
const MUZZLE_FLASH_DURATION = 0.075;

/**
 * Configuração por arma em terceira pessoa (espaço local do personagem relativo ao Chest):
 * - pos: deslocamento (x direita, y altura relativa ao Chest, z frente negativo)
 * - rot: orientação base (pitch, yaw, roll)
 * - grip: ponto local na arma onde a mão direita segura
 * - forend: ponto local na arma onde a mão esquerda apoia o guarda-mão
 * - muzzle: ponta do cano para o clarão de tiro
 */
export const WEAPON_POSES = Object.freeze({
  rifle: Object.freeze({
    url: '/models/rifle.glb',
    scale: 0.90,
    pos: [0.16, 0.06, -0.25],
    rot: [0.02, 0.08, 0.0],
    grip: [0.0, -0.075, 0.09],
    forend: [-0.015, -0.02, -0.21],
    muzzle: [0.0, 0.03, -0.57],
    recoilZ: 0.055,
    recoilPitch: 0.14,
    flashScale: 1.0,
    leftBlend: 0.94,
  }),
  spray: Object.freeze({
    url: '/models/spray.glb',
    scale: 1.00,
    pos: [0.17, 0.01, -0.22],
    rot: [-0.02, 0.12, 0.04],
    grip: [0.0, -0.07, 0.09],
    forend: [-0.02, -0.03, -0.17],
    muzzle: [0.0, 0.02, -0.40],
    recoilZ: 0.085,
    recoilPitch: 0.22,
    flashScale: 1.35,
    leftBlend: 0.92,
  }),
  can: Object.freeze({
    url: '/models/can.glb',
    scale: 0.94,
    pos: [0.18, -0.01, -0.21],
    rot: [0.04, 0.14, -0.04],
    grip: [0.0, -0.075, 0.08],
    forend: [-0.025, -0.025, -0.18],
    muzzle: [0.0, 0.02, -0.48],
    recoilZ: 0.075,
    recoilPitch: 0.18,
    flashScale: 1.25,
    leftBlend: 0.88,
  }),
  sniper: Object.freeze({
    url: '/models/sniper.glb',
    scale: 0.92,
    pos: [0.15, 0.10, -0.27],
    rot: [0.01, 0.04, 0.0],
    grip: [0.0, -0.075, 0.10],
    forend: [-0.015, -0.018, -0.31],
    muzzle: [0.0, 0.03, -0.75],
    recoilZ: 0.095,
    recoilPitch: 0.24,
    flashScale: 1.40,
    leftBlend: 0.96,
  }),
});

/** Ajustes sutis da postura da arma conforme o estado de locomoção. */
export const STATE_WEAPON_OFFSETS = Object.freeze({
  Idle:       Object.freeze({ pos: [0.00,  0.00,  0.00], rot: [ 0.00, 0.00,  0.00], leftScale: 1.00 }),
  Walk:       Object.freeze({ pos: [0.00, -0.01, -0.01], rot: [-0.02, 0.06,  0.00], leftScale: 0.96 }),
  Run:        Object.freeze({ pos: [-0.02, -0.03, -0.02], rot: [-0.08, 0.24, 0.08], leftScale: 0.85 }),
  Jump:       Object.freeze({ pos: [0.01,  0.02, -0.01], rot: [ 0.06, 0.08, -0.04], leftScale: 0.85 }),
  Fall:       Object.freeze({ pos: [0.01,  0.01,  0.00], rot: [-0.06, 0.08,  0.04], leftScale: 0.82 }),
  Crouch:     Object.freeze({ pos: [0.00, -0.02, -0.03], rot: [ 0.02, 0.04,  0.00], leftScale: 0.96 }),
  CrouchWalk: Object.freeze({ pos: [0.00, -0.02, -0.03], rot: [ 0.00, 0.08,  0.00], leftScale: 0.94 }),
  Slide:      Object.freeze({ pos: [0.04,  0.04, -0.05], rot: [ 0.04, 0.04, -0.06], leftScale: 0.0 }),
  WallrunL:   Object.freeze({ pos: [0.03,  0.02, -0.02], rot: [-0.02, 0.08,  0.12], leftScale: 0.0 }),
  WallrunR:   Object.freeze({ pos: [-0.03, 0.02, -0.02], rot: [-0.02, -0.08, -0.12], leftScale: 0.0 }),
});

/** Normaliza qualquer id de arma vindo da rede para uma das 4 armas válidas. */
export function normalizeWeaponId(id) {
  return id && Object.prototype.hasOwnProperty.call(WEAPON_POSES, id) ? id : 'rifle';
}

/**
 * Curva da troca de arma (~0,25 s):
 * - 0..0.5: guarda a arma atual (desce, gira para baixo, solta mão esquerda)
 * - 0.5: ponto de troca do modelo visível
 * - 0.5..1.0: saca a arma nova até a postura normal
 */
export function remoteSwapPose(progress) {
  if (!(progress > 0) || progress >= 1) {
    return { y: 0, z: 0, pitch: 0, roll: 0, leftFactor: 1, swapped: progress >= 0.5 };
  }
  if (progress < 0.5) {
    const u = progress * 2;
    const e = u * u;
    return {
      y: -0.26 * e,
      z: 0.10 * e,
      pitch: -0.82 * e,
      roll: 0.25 * e,
      leftFactor: Math.max(0, 1 - u * 1.4),
      swapped: false,
    };
  }
  const u = (progress - 0.5) * 2;
  const inv = 1 - u;
  const e = inv * inv * inv;
  return {
    y: -0.26 * e,
    z: 0.10 * e,
    pitch: -0.68 * e,
    roll: -0.18 * e,
    leftFactor: Math.min(1, u * 1.35),
    swapped: true,
  };
}

/** Cache único dos modelos GLB das 4 armas (geometrias e texturas compartilhadas na GPU). */
const weaponCache = new Map();
const weaponPromises = new Map();
const weaponListeners = new Set();

function isFirstPersonHandMesh(name) {
  if (!name) return false;
  return name.includes('Hand') || name.includes('CyberArm');
}

function loadWeaponTemplate(id) {
  const key = normalizeWeaponId(id);
  if (weaponCache.has(key)) return Promise.resolve(weaponCache.get(key));
  if (weaponPromises.has(key)) return weaponPromises.get(key);
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return Promise.resolve(null);

  const cfg = WEAPON_POSES[key];
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const p = loader.loadAsync(prepararModelo(loader, cfg.url)).then((gltf) => {
    if (getArtQuality() === 'baixa') limitarTexturas(gltf.scene);
    const holder = new THREE.Group();
    holder.name = `RemoteWeapon_${key}`;
    const toAttach = [];
    gltf.scene.traverse((obj) => {
      if (!obj.isMesh) return;
      if (isFirstPersonHandMesh(obj.name)) return;
      toAttach.push(obj);
    });
    for (const m of toAttach) {
      m.updateMatrixWorld(true);
      const mesh = new THREE.Mesh(m.geometry, m.material);
      mesh.name = m.name;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
      holder.add(mesh);
    }
    weaponCache.set(key, holder);
    for (const cb of weaponListeners) cb(key, holder);
    return holder;
  }).catch((err) => {
    console.warn(`LUZ NEGRA: falha ao carregar arma remota ${key}:`, err?.message ?? err);
    return null;
  });

  weaponPromises.set(key, p);
  return p;
}

export function preloadRemoteWeapons() {
  for (const id of WEAPON_IDS) loadWeaponTemplate(id);
}

/** Geometrias compartilhadas do clarão de disparo (criadas uma vez para todos os jogadores). */
let sharedFlashGeoms = null;
function getFlashGeoms() {
  if (sharedFlashGeoms) return sharedFlashGeoms;
  const fin = new THREE.PlaneGeometry(0.11, 0.34);
  fin.translate(0, 0.16, 0);
  fin.rotateX(-Math.PI / 2); // aponta ao longo de -Z (ponta do cano)
  const core = new THREE.PlaneGeometry(0.16, 0.16);
  sharedFlashGeoms = { fin, core };
  return sharedFlashGeoms;
}

/**
 * Resolve IK simples de 2 ossos (ombro -> cotovelo -> punho) em espaço mundo e aplica a rotação
 * nos dois ossos da armadura, com mistura `blend` (0..1) e vetor polo para manter o cotovelo natural.
 * Zero alocação por quadro.
 */
const _pA = new THREE.Vector3();
const _pB = new THREE.Vector3();
const _pC = new THREE.Vector3();
const _vAB = new THREE.Vector3();
const _vBC = new THREE.Vector3();
const _vAT = new THREE.Vector3();
const _dirAT = new THREE.Vector3();
const _bendAxis = new THREE.Vector3();
const _poleDir = new THREE.Vector3();
const _desiredB = new THREE.Vector3();
const _curDir = new THREE.Vector3();
const _desDir = new THREE.Vector3();
const _qWorldDelta = new THREE.Quaternion();
const _qParentWorld = new THREE.Quaternion();
const _qParentInv = new THREE.Quaternion();
const _qLocalDelta = new THREE.Quaternion();
const _qStart = new THREE.Quaternion();
const _qGoal = new THREE.Quaternion();

function rotateBoneToDirectionWorld(bone, curWorldDir, desiredWorldDir, blend) {
  if (!bone || !bone.parent || blend <= 1e-4) return;
  _curDir.copy(curWorldDir).normalize();
  _desDir.copy(desiredWorldDir).normalize();
  if (_curDir.lengthSq() < 1e-6 || _desDir.lengthSq() < 1e-6) return;

  _qWorldDelta.setFromUnitVectors(_curDir, _desDir);
  bone.parent.getWorldQuaternion(_qParentWorld);
  _qParentInv.copy(_qParentWorld).invert();
  // Converte delta mundo em delta no espaço do pai: qParentInv * qWorldDelta * qParentWorld
  _qLocalDelta.copy(_qParentInv).multiply(_qWorldDelta).multiply(_qParentWorld);

  _qStart.copy(bone.quaternion);
  _qGoal.copy(_qLocalDelta).multiply(_qStart);
  if (blend >= 0.999) {
    bone.quaternion.copy(_qGoal);
  } else {
    bone.quaternion.copy(_qStart).slerp(_qGoal, blend);
  }
  bone.updateMatrixWorld(true);
}

/**
 * Aplica IK de 2 ossos em um braço (`upperBone` -> `lowerBone`) levando o ponto da mão/punho
 * (`tipLen` m ao longo do eixo +Y local do antebraço) até `targetWorld`, com o cotovelo voltado
 * para `poleWorld`.
 */
export function solveTwoBoneArmIK(upperBone, lowerBone, targetWorld, poleWorld, blend = 1.0, tipLen = 0.24) {
  if (!upperBone || !lowerBone || blend <= 1e-4) return;
  upperBone.updateMatrixWorld(true);
  lowerBone.updateMatrixWorld(true);

  upperBone.getWorldPosition(_pA);
  lowerBone.getWorldPosition(_pB);
  _pC.set(0, tipLen, 0).applyMatrix4(lowerBone.matrixWorld);

  _vAB.subVectors(_pB, _pA);
  _vBC.subVectors(_pC, _pB);
  const len1 = _vAB.length();
  const len2 = _vBC.length();
  if (len1 < 1e-4 || len2 < 1e-4) return;

  _vAT.subVectors(targetWorld, _pA);
  const maxReach = (len1 + len2) * 0.99;
  const minReach = Math.abs(len1 - len2) + 0.03;
  const dist = Math.min(maxReach, Math.max(minReach, _vAT.length()));
  _dirAT.copy(_vAT).normalize();

  // Lei dos cossenos para posição ideal do cotovelo.
  const cosAngle = Math.min(1, Math.max(-1, (len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist)));
  const sinAngle = Math.sqrt(Math.max(0, 1 - cosAngle * cosAngle));

  // Direção perpendicular ao segmento ombro->alvo voltada para o vetor polo (cotovelo natural).
  _poleDir.subVectors(poleWorld, _pA);
  _poleDir.addScaledVector(_dirAT, -_poleDir.dot(_dirAT));
  if (_poleDir.lengthSq() < 1e-6) {
    _poleDir.set(0, -1, 0);
  } else {
    _poleDir.normalize();
  }

  _desiredB.copy(_pA)
    .addScaledVector(_dirAT, len1 * cosAngle)
    .addScaledVector(_poleDir, len1 * sinAngle);

  _bendAxis.subVectors(_desiredB, _pA);
  rotateBoneToDirectionWorld(upperBone, _vAB, _bendAxis, blend);

  // Recalcula posição real do cotovelo e ponta da mão após girar o ombro, depois alinha o antebraço.
  lowerBone.getWorldPosition(_pB);
  _pC.set(0, tipLen, 0).applyMatrix4(lowerBone.matrixWorld);
  _vBC.subVectors(_pC, _pB);
  _vAT.subVectors(targetWorld, _pB);
  rotateBoneToDirectionWorld(lowerBone, _vBC, _vAT, blend);
}

/** Temporários para update da arma remota (zero alocação por quadro). */
const _gripWorld = new THREE.Vector3();
const _forendWorld = new THREE.Vector3();
const _freeHandWorld = new THREE.Vector3();
const _wallPole = new THREE.Vector3();
const _poleR = new THREE.Vector3();
const _poleL = new THREE.Vector3();
const _shoulderWorld = new THREE.Vector3();
const _palmWorld = new THREE.Vector3();
const _chestWorldPos = new THREE.Vector3();
const _rigWorldPos = new THREE.Vector3();
const _localChestPos = new THREE.Vector3();
const _invRigMat = new THREE.Matrix4();
const _flashColor = new THREE.Color();

/** Comprimento do antebraço até o centro da palma da luva aberta (0,243 m antebraço + 0,052 m palma). */
export const PALM_TIP_LEN = 0.295;
/** Folga da palma para fora da face real da parede (1,0 cm: meta 0,5 a 1,5 cm, nunca atravessa). */
export const WALL_HAND_CLEARANCE = 0.010;
const MAX_NATURAL_ARM_REACH = 0.51;

const _forearmAxisW = new THREE.Vector3();
const _curPalmN = new THREE.Vector3();
const _desPalmN = new THREE.Vector3();
const _projCur = new THREE.Vector3();
const _projDes = new THREE.Vector3();
const _crossPalm = new THREE.Vector3();
const _twistQ = new THREE.Quaternion();
const _yAxis = new THREE.Vector3(0, 1, 0);

/**
 * Gira axialmente o antebraço em torno do próprio eixo (+Y local) para que a normal da palma
 * fique oposta à normal externa da parede (palma plana encostada na parede, dedos para frente/cima).
 * Devolve o ângulo residual (em graus) entre a normal da palma e -wallNormal.
 */
function alignPalmNormalToWall(forearmBone, side, wallNormal) {
  if (!forearmBone || !wallNormal) return 0;
  forearmBone.updateMatrixWorld(true);
  // Eixo do antebraço (+Y local) e normal da palma aberta (com pulso dobrado para trás em MaoAberta).
  const sx = side === 'R' ? 1 : -1;
  _forearmAxisW.set(0, 1, 0).transformDirection(forearmBone.matrixWorld).normalize();
  _curPalmN.set(sx * 0.85, 0.52, 0).normalize().transformDirection(forearmBone.matrixWorld).normalize();
  _desPalmN.set(-wallNormal.x, -(wallNormal.y ?? 0), -wallNormal.z).normalize();

  // Projeta normal atual e normal desejada no plano perpendicular ao eixo do antebraço.
  _projCur.copy(_curPalmN).addScaledVector(_forearmAxisW, -_curPalmN.dot(_forearmAxisW));
  _projDes.copy(_desPalmN).addScaledVector(_forearmAxisW, -_desPalmN.dot(_forearmAxisW));
  if (_projCur.lengthSq() > 1e-6 && _projDes.lengthSq() > 1e-6) {
    _projCur.normalize();
    _projDes.normalize();
    const cosA = Math.min(1, Math.max(-1, _projCur.dot(_projDes)));
    _crossPalm.crossVectors(_projCur, _projDes);
    const sinA = _crossPalm.dot(_forearmAxisW);
    const twistAngle = Math.atan2(sinA, cosA);
    _twistQ.setFromAxisAngle(_yAxis, twistAngle);
    forearmBone.quaternion.multiply(_twistQ);
    forearmBone.updateMatrixWorld(true);
  }

  _curPalmN.set(sx * 0.85, 0.52, 0).normalize().transformDirection(forearmBone.matrixWorld).normalize();
  const dot = Math.min(1, Math.max(-1, _curPalmN.dot(_desPalmN)));
  return (Math.acos(dot) * 180) / Math.PI;
}

/**
 * Calcula o alvo seguro do punho na parede usando a normal externa da face real:
 * - A palma para NA superfície com ~1,5 a 2 cm de folga para fora (nunca atravessa o plano).
 * - Se a parede estiver além do alcance natural do braço, limita o alcance sem entrar na parede.
 */
export function computeSafeWallHandTarget(wallContact, shoulderWorld, out = new THREE.Vector3()) {
  if (!wallContact?.point) return null;
  const nx = wallContact.normal?.x ?? 0;
  const ny = wallContact.normal?.y ?? 0;
  const nz = wallContact.normal?.z ?? 0;
  // Ponto seguro do punho deslocado para fora da face real pela normal.
  out.set(
    wallContact.point.x + nx * WALL_HAND_CLEARANCE,
    wallContact.point.y + ny * WALL_HAND_CLEARANCE,
    wallContact.point.z + nz * WALL_HAND_CLEARANCE,
  );
  // Limita o alcance ao comprimento natural do braço sem jamais cruzar o plano da parede.
  const dx = out.x - shoulderWorld.x;
  const dy = out.y - shoulderWorld.y;
  const dz = out.z - shoulderWorld.z;
  const d = Math.hypot(dx, dy, dz);
  if (d > MAX_NATURAL_ARM_REACH && d > 1e-4) {
    const k = MAX_NATURAL_ARM_REACH / d;
    out.set(shoulderWorld.x + dx * k, shoulderWorld.y + dy * k, shoulderWorld.z + dz * k);
  }
  // Garante estritamente que o ponto nunca cruze para dentro da face da parede.
  const signed = (out.x - wallContact.point.x) * nx + (out.y - wallContact.point.y) * ny + (out.z - wallContact.point.z) * nz;
  if (signed < WALL_HAND_CLEARANCE) {
    const push = WALL_HAND_CLEARANCE - signed;
    out.x += nx * push;
    out.y += ny * push;
    out.z += nz * push;
  }
  return out;
}

/**
 * Controlador das 4 armas 3D acopladas a um avatar remoto:
 * - Troca visível (~0,25 s) ao mudar `weapon`
 * - Poses por arma e por estado de locomoção
 * - Mão direita e mão esquerda segurando via IK simples de 2 ossos
 * - Coice + clarão no cano
 * - Queda suave no chão ao morrer (e ocultação junto com o corpo)
 */
export function createRemoteWeaponRig(rigHolder, root) {
  const mount = new THREE.Group();
  mount.name = 'RemoteWeaponMount';
  rigHolder.add(mount);

  const weaponPivot = new THREE.Group();
  weaponPivot.name = 'RemoteWeaponPivot';
  mount.add(weaponPivot);

  // Clarão de disparo leve (2 planos cruzados + núcleo aditivo, WebGPU-safe).
  const geoms = getFlashGeoms();
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffe8a3,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const flashGroup = new THREE.Group();
  flashGroup.visible = false;
  const fin1 = new THREE.Mesh(geoms.fin, flashMat);
  const fin2 = new THREE.Mesh(geoms.fin, flashMat);
  fin2.rotation.z = Math.PI / 2;
  const fin3 = new THREE.Mesh(geoms.fin, flashMat);
  fin3.rotation.z = Math.PI / 4;
  const core = new THREE.Mesh(geoms.core, flashMat);
  flashGroup.add(fin1, fin2, fin3, core);
  weaponPivot.add(flashGroup);

  const meshesByWeapon = new Map();
  let currentWeapon = 'rifle';
  let pendingWeapon = null;
  let swapTimer = 0;
  let swapping = false;
  let initialized = false;
  let recoil = 0;
  let flashTimer = 0;
  let flashRoll = 0;
  let dropped = false;
  const dropPos = new THREE.Vector3();
  const dropVel = new THREE.Vector3();
  const dropRot = new THREE.Euler();
  const wallMetrics = { active: false, side: null, wallPoint: null, palmPos: null, shoulderDist: null, palmDist: null, palmAngleDeg: null };
  let disposed = false;

  function attachWeaponMesh(id, tpl) {
    if (disposed || meshesByWeapon.has(id) || !tpl) return;
    const clone = tpl.clone(true);
    const cfg = WEAPON_POSES[id];
    clone.scale.setScalar(cfg.scale);
    clone.visible = (id === currentWeapon);
    weaponPivot.add(clone);
    meshesByWeapon.set(id, clone);
  }

  for (const id of WEAPON_IDS) {
    const cached = weaponCache.get(id);
    if (cached) attachWeaponMesh(id, cached);
    else loadWeaponTemplate(id);
  }
  const onLoaded = (id, tpl) => attachWeaponMesh(id, tpl);
  weaponListeners.add(onLoaded);

  function setVisibleWeapon(id) {
    currentWeapon = normalizeWeaponId(id);
    for (const [wid, obj] of meshesByWeapon) {
      obj.visible = (wid === currentWeapon);
    }
    const cfg = WEAPON_POSES[currentWeapon];
    flashGroup.position.set(cfg.muzzle[0], cfg.muzzle[1], cfg.muzzle[2]);
  }

  setVisibleWeapon('rifle');

  return {
    get weapon() {
      return currentWeapon;
    },
    get swapping() {
      return swapping;
    },
    get wallMetrics() {
      return wallMetrics;
    },
    setColor(colorHex) {
      _flashColor.set(colorHex).lerp(new THREE.Color(0xfff4d0), 0.65);
      flashMat.color.copy(_flashColor);
    },
    triggerShot() {
      recoil = 1.0;
      flashTimer = MUZZLE_FLASH_DURATION;
      flashRoll = (flashRoll + 1.17) % (Math.PI * 2);
    },
    /** Inicia a queda da arma no chão quando o corredor morre. */
    onDeath() {
      if (dropped) return;
      dropped = true;
      swapping = false;
      pendingWeapon = null;
      flashGroup.visible = false;
      // Converte posição atual da arma para o espaço de `root` e reparenta para cair livre no chão.
      mount.updateMatrixWorld(true);
      root.updateMatrixWorld(true);
      mount.getWorldPosition(dropPos);
      root.worldToLocal(dropPos);
      dropPos.y = Math.max(0.25, dropPos.y);
      dropVel.set(0.55, 1.35, -0.35);
      dropRot.set(0.2, rigHolder.rotation.y + 0.4, 0.35);
      root.add(mount);
      mount.position.copy(dropPos);
      mount.rotation.copy(dropRot);
      weaponPivot.position.set(0, 0, 0);
      weaponPivot.rotation.set(0, 0, 0);
    },
    /** Avança a queda da arma enquanto o corpo está morrendo. */
    updateDead(dt, visible) {
      mount.visible = visible;
      if (!visible || !dropped) return;
      if (dropPos.y > 0.065) {
        dropVel.y -= 14.0 * dt;
        dropPos.addScaledVector(dropVel, dt);
        dropRot.z = Math.min(Math.PI * 0.48, dropRot.z + 3.8 * dt);
        dropRot.x += 1.2 * dt;
        if (dropPos.y <= 0.065) {
          dropPos.y = 0.065;
          dropVel.set(0, 0, 0);
        }
      }
      mount.position.copy(dropPos);
      mount.rotation.copy(dropRot);
    },
    /** Restaura a arma na mão ao renascer. */
    onRespawn() {
      if (!dropped) return;
      dropped = false;
      rigHolder.add(mount);
      mount.visible = true;
    },
    /**
     * Atualiza posição da arma, troca (~0,25 s), coice, clarão e aplica IK nos dois braços:
     * - Normal: mão direita no punho, esquerda no guarda-mão.
     * - Deslize: mão direita segura/mira a arma, mão esquerda livre roça o chão por IK.
     * - Corrida na parede: mão do lado da parede toca/desliza na superfície por IK, arma na outra mão.
     * - Empurrão ao pular da parede: braço do lado da parede estende para fora num empurrão dinâmico.
     */
    updateAlive({
      weaponId,
      state,
      aimPitch,
      dt,
      bones,
      frozen = false,
      firing = false,
      wallContact = null,
      wallPush = 0,
      wallPushSide = 'L',
      landDip = 0,
      dashAmount = 0,
    }) {
      if (dropped) this.onRespawn();
      mount.visible = true;

      const targetWeapon = normalizeWeaponId(weaponId);
      if (!initialized || frozen) {
        initialized = true;
        swapping = false;
        pendingWeapon = null;
        if (targetWeapon !== currentWeapon) setVisibleWeapon(targetWeapon);
      } else if (targetWeapon !== (pendingWeapon ?? currentWeapon)) {
        pendingWeapon = targetWeapon;
        swapTimer = 0;
        swapping = true;
      }

      let swap = { y: 0, z: 0, pitch: 0, roll: 0, leftFactor: 1, swapped: false };
      if (swapping) {
        swapTimer += dt;
        const progress = Math.min(1, swapTimer / SWAP_DURATION);
        swap = remoteSwapPose(progress);
        if (swap.swapped && pendingWeapon && currentWeapon !== pendingWeapon) {
          setVisibleWeapon(pendingWeapon);
        }
        if (progress >= 1) {
          swapping = false;
          pendingWeapon = null;
        }
      }

      if (firing) {
        if (frozen) {
          recoil = 0.72;
          flashTimer = MUZZLE_FLASH_DURATION * 0.7;
        } else if (flashTimer <= 0 && recoil < 0.25) {
          this.triggerShot();
        }
      } else if (!frozen) {
        recoil = Math.max(0, recoil - dt * 9.5);
        flashTimer = Math.max(0, flashTimer - dt);
      }

      const cfg = WEAPON_POSES[currentWeapon];
      const stOff = STATE_WEAPON_OFFSETS[state] ?? STATE_WEAPON_OFFSETS.Idle;
      // Na corrida na parede à direita (ou empurrão da parede direita), a arma passa para a mão esquerda
      // enquanto a mão direita toca/empurra a parede.
      const useLeftWeaponHand = state === 'WallrunR' || (wallPush > 0.15 && wallPushSide === 'R');
      const sideSign = useLeftWeaponHand ? -1 : 1;

      // Posiciona o mount relativo à posição atual do Chest no espaço do rigHolder.
      rigHolder.updateMatrixWorld(true);
      if (bones.Chest) {
        bones.Chest.getWorldPosition(_chestWorldPos);
        _invRigMat.copy(rigHolder.matrixWorld).invert();
        _localChestPos.copy(_chestWorldPos).applyMatrix4(_invRigMat);
      } else {
        _localChestPos.set(0, 1.22, 0);
      }

      // Acompanha a altura e inclinação do peito + mira vertical (aimPitch) + inércia de pouso/dash.
      mount.position.set(
        _localChestPos.x + sideSign * cfg.pos[0] + stOff.pos[0],
        _localChestPos.y + cfg.pos[1] + stOff.pos[1] + swap.y - landDip * 0.06 - dashAmount * 0.03,
        _localChestPos.z + cfg.pos[2] + stOff.pos[2] + swap.z + dashAmount * 0.04,
      );
      mount.rotation.set(
        aimPitch * 0.88 + cfg.rot[0] + stOff.rot[0] + swap.pitch - landDip * 0.08 - dashAmount * 0.12,
        sideSign * cfg.rot[1] + stOff.rot[1],
        cfg.rot[2] + stOff.rot[2] + swap.roll,
      );

      // Coice local da arma (empurra para trás em +Z e levanta o cano).
      const kick = recoil * recoil;
      weaponPivot.position.set(0, kick * 0.014, kick * cfg.recoilZ);
      weaponPivot.rotation.set(kick * cfg.recoilPitch, 0, 0);

      // Clarão na ponta do cano.
      const showFlash = flashTimer > 0 && !swapping;
      flashGroup.visible = showFlash;
      if (showFlash) {
        const t = flashTimer / MUZZLE_FLASH_DURATION;
        const s = cfg.flashScale * (0.65 + 0.55 * t);
        flashGroup.scale.set(s, s, s * (0.85 + 0.4 * t));
        flashGroup.rotation.z = flashRoll;
        flashMat.opacity = Math.min(1, t * 1.4);
      }

      // Pontos de pega na arma em espaço mundo.
      weaponPivot.updateMatrixWorld(true);
      _gripWorld.set(cfg.grip[0], cfg.grip[1], cfg.grip[2]).applyMatrix4(weaponPivot.matrixWorld);
      _forendWorld.set(cfg.forend[0], cfg.forend[1], cfg.forend[2]).applyMatrix4(weaponPivot.matrixWorld);

      // Vetores polo em espaço mundo (cotovelos para fora e para baixo, atrás do torso).
      _poleR.set(0.55, _localChestPos.y - 0.28, _localChestPos.z + 0.35).applyMatrix4(rigHolder.matrixWorld);
      _poleL.set(-0.55, _localChestPos.y - 0.32, _localChestPos.z + 0.25).applyMatrix4(rigHolder.matrixWorld);

      wallMetrics.active = false;
      if (useLeftWeaponHand) {
        // Arma na mão esquerda; mão direita toca a superfície real da parede direita sem atravessar.
        if (bones.UpperArmL && bones.ForearmL) {
          solveTwoBoneArmIK(bones.UpperArmL, bones.ForearmL, _gripWorld, _poleL, 1.0);
        }
        if (bones.UpperArmR && bones.ForearmR) {
          bones.UpperArmR.updateMatrixWorld(true);
          bones.UpperArmR.getWorldPosition(_shoulderWorld);
          if (state === 'WallrunR' && wallContact?.point) {
            // Alinha a altura do toque exatamente à altura do ombro, um pouco à frente do corpo.
            const contactAtShoulder = {
              point: { x: wallContact.point.x, y: _shoulderWorld.y, z: wallContact.point.z },
              normal: wallContact.normal,
            };
            computeSafeWallHandTarget(contactAtShoulder, _shoulderWorld, _freeHandWorld);
            _wallPole.set(0.18, _localChestPos.y - 0.55, _localChestPos.z + 0.35).applyMatrix4(rigHolder.matrixWorld);
            solveTwoBoneArmIK(bones.UpperArmR, bones.ForearmR, _freeHandWorld, _wallPole, 1.0, PALM_TIP_LEN);
            const angleDeg = alignPalmNormalToWall(bones.ForearmR, 'R', wallContact.normal);
            _palmWorld.set(0, PALM_TIP_LEN, 0).applyMatrix4(bones.ForearmR.matrixWorld);
            const nx = wallContact.normal?.x ?? 0;
            const nz = wallContact.normal?.z ?? 0;
            wallMetrics.active = true;
            wallMetrics.side = 'R';
            wallMetrics.wallPoint = { ...contactAtShoulder.point };
            wallMetrics.palmPos = { x: _palmWorld.x, y: _palmWorld.y, z: _palmWorld.z };
            wallMetrics.shoulderDist = (_shoulderWorld.x - contactAtShoulder.point.x) * nx + (_shoulderWorld.z - contactAtShoulder.point.z) * nz;
            wallMetrics.palmDist = (_palmWorld.x - contactAtShoulder.point.x) * nx + (_palmWorld.z - contactAtShoulder.point.z) * nz;
            wallMetrics.palmAngleDeg = angleDeg;
          } else {
            const reachX = state === 'WallrunR' ? 0.38 : 0.48 + wallPush * 0.12;
            _freeHandWorld.set(reachX, _localChestPos.y + 0.04, _localChestPos.z - 0.16).applyMatrix4(rigHolder.matrixWorld);
            _wallPole.set(0.22, _localChestPos.y - 0.52, _localChestPos.z + 0.32).applyMatrix4(rigHolder.matrixWorld);
            solveTwoBoneArmIK(bones.UpperArmR, bones.ForearmR, _freeHandWorld, _wallPole, state === 'WallrunR' ? 0.90 : Math.min(1, wallPush * 1.1), PALM_TIP_LEN);
          }
        }
      } else {
        // Arma na mão direita.
        if (bones.UpperArmR && bones.ForearmR) {
          solveTwoBoneArmIK(bones.UpperArmR, bones.ForearmR, _gripWorld, _poleR, 1.0);
        }
        if (bones.UpperArmL && bones.ForearmL) {
          if (state === 'Slide') {
            // Deslize: mão esquerda livre estende para baixo perto do chão!
            _freeHandWorld.set(-0.34, 0.14, _localChestPos.z + 0.08).applyMatrix4(rigHolder.matrixWorld);
            solveTwoBoneArmIK(bones.UpperArmL, bones.ForearmL, _freeHandWorld, _poleL, 0.90);
          } else if (state === 'WallrunL') {
            // Corrida na parede à esquerda: palma para NA face real com folga de 2 cm!
            bones.UpperArmL.updateMatrixWorld(true);
            bones.UpperArmL.getWorldPosition(_shoulderWorld);
            if (wallContact?.point) {
              const contactAtShoulder = {
                point: { x: wallContact.point.x, y: _shoulderWorld.y, z: wallContact.point.z },
                normal: wallContact.normal,
              };
              computeSafeWallHandTarget(contactAtShoulder, _shoulderWorld, _freeHandWorld);
              _wallPole.set(-0.18, _localChestPos.y - 0.55, _localChestPos.z + 0.35).applyMatrix4(rigHolder.matrixWorld);
              solveTwoBoneArmIK(bones.UpperArmL, bones.ForearmL, _freeHandWorld, _wallPole, 1.0, PALM_TIP_LEN);
              const angleDeg = alignPalmNormalToWall(bones.ForearmL, 'L', wallContact.normal);
              _palmWorld.set(0, PALM_TIP_LEN, 0).applyMatrix4(bones.ForearmL.matrixWorld);
              const nx = wallContact.normal?.x ?? 0;
              const nz = wallContact.normal?.z ?? 0;
              wallMetrics.active = true;
              wallMetrics.side = 'L';
              wallMetrics.wallPoint = { ...contactAtShoulder.point };
              wallMetrics.palmPos = { x: _palmWorld.x, y: _palmWorld.y, z: _palmWorld.z };
              wallMetrics.shoulderDist = (_shoulderWorld.x - contactAtShoulder.point.x) * nx + (_shoulderWorld.z - contactAtShoulder.point.z) * nz;
              wallMetrics.palmDist = (_palmWorld.x - contactAtShoulder.point.x) * nx + (_palmWorld.z - contactAtShoulder.point.z) * nz;
              wallMetrics.palmAngleDeg = angleDeg;
            } else {
              _freeHandWorld.set(-0.38, _localChestPos.y + 0.04, _localChestPos.z - 0.16).applyMatrix4(rigHolder.matrixWorld);
              _wallPole.set(-0.18, _localChestPos.y - 0.55, _localChestPos.z + 0.35).applyMatrix4(rigHolder.matrixWorld);
              solveTwoBoneArmIK(bones.UpperArmL, bones.ForearmL, _freeHandWorld, _wallPole, 0.90, PALM_TIP_LEN);
            }
          } else if (wallPush > 0.12 && wallPushSide === 'L') {
            // Empurrão ao pular da parede esquerda!
            _freeHandWorld.set(-0.48 - wallPush * 0.12, _localChestPos.y + 0.04, _localChestPos.z - 0.12).applyMatrix4(rigHolder.matrixWorld);
            _wallPole.set(-0.22, _localChestPos.y - 0.52, _localChestPos.z + 0.32).applyMatrix4(rigHolder.matrixWorld);
            solveTwoBoneArmIK(bones.UpperArmL, bones.ForearmL, _freeHandWorld, _wallPole, Math.min(1, wallPush * 1.1), PALM_TIP_LEN);
          } else {
            const leftBlend = cfg.leftBlend * stOff.leftScale * swap.leftFactor;
            if (leftBlend > 0.02) {
              solveTwoBoneArmIK(bones.UpperArmL, bones.ForearmL, _forendWorld, _poleL, leftBlend);
            }
          }
        }
      }
    },
    dispose() {
      disposed = true;
      weaponListeners.delete(onLoaded);
      mount.removeFromParent();
      flashMat.dispose();
      meshesByWeapon.clear();
    },
  };
}
