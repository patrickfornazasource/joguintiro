// Arma na tela (F2-10): um modelo simples por arma no canto inferior direito, coice ao atirar,
// brilho neon pela Carga e balanço leve ao andar e ao pousar. Só imagem: não muda o tiro.
// A arma tem cena e câmera próprias, desenhadas por cima do jogo (não entra nas paredes
// e não estica quando o campo de visão abre com a velocidade).
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { VIEWMODEL } from '../config/camera.js';
import { COMBAT_FX } from '../config/combatFx.js';
import { semTonsDeFilme } from './semTonsDeFilme.js';
import { createWeaponMaterials, buildPunkWeapon } from './weaponModels.js';
import { createWeaponEnvMap, captureMapEnvMap } from './weaponMaterials.js';
import { getArtQuality } from '../config/artPalette.js';
import { limitarTexturas } from './limitarTexturas.js';

const MAX_WORLD_POINT_LIGHTS = 6;

// Modelos .glb com PBR 2K (Poly Haven CC0), decalques 2K nítidos e mãos cyberpunk em primeira pessoa.
// O holder já tem VIEWMODEL.YAW (+0.05 rad), então rot.y = -0.035 deixa o cano quase reto para frente.
const GLB_WEAPONS = Object.freeze({
  rifle: Object.freeze({
    url: '/models/rifle.glb',
    pos: [-0.015, 0.035, 0.14],
    rot: [0.0, -0.035, 0.0],
    scale: 0.94,
  }),
  spray: Object.freeze({
    url: '/models/spray.glb',
    pos: [-0.015, 0.038, 0.16],
    rot: [0.0, -0.035, 0.0],
    scale: 0.96,
  }),
  can: Object.freeze({
    url: '/models/can.glb',
    pos: [-0.012, 0.024, 0.15],
    rot: [0.0, -0.035, 0.0],
    scale: 0.92,
  }),
  sniper: Object.freeze({
    url: '/models/sniper.glb',
    pos: [-0.015, 0.030, 0.12],
    rot: [0.0, -0.035, 0.0],
    scale: 0.90,
  }),
});

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Força do coice no tempo t (s) desde o tiro: 0 antes e depois, 1 no pico.
 * Sobe rápido até a fração `peak` da duração e volta suave até o fim.
 */
export function recoilAmount(t, time, peak = VIEWMODEL.RECOIL_PEAK) {
  if (!(time > 0) || !(t >= 0) || t >= time) return 0;
  const k = t / time;
  if (k < peak) return k / peak;
  const back = (k - peak) / (1 - peak); // 0 no pico, 1 no fim
  return 0.5 * (1 + Math.cos(Math.PI * back));
}

/**
 * Pulso de brilho da mão neon no tempo t (s) desde o tiro: 0 antes e depois, 1 no pico.
 * Sobe num estalo curto até `peak` e esfria suave até 0.
 */
export function handPulseAmount(t, time, peak = VIEWMODEL.HAND_PULSE.PEAK) {
  if (!(time > 0) || !(t >= 0) || t >= time) return 0;
  const k = t / time;
  if (k < peak) return k / peak;
  const back = (k - peak) / (1 - peak);
  return Math.pow(1 - back, 2.2);
}

/**
 * Pose da troca de arma (tirar a antiga e pôr a nova) no progresso `progress` (0 a 1).
 * Na primeira parte (0..STOW_RATIO) a arma antiga desce; depois a nova sobe suave até assentar.
 */
export function switchPose(progress, cfg = VIEWMODEL, reduced = false) {
  const sw = cfg.SWITCH ?? VIEWMODEL.SWITCH;
  if (!(progress > 0) || progress >= 1) {
    return { y: 0, z: 0, pitch: 0, roll: 0, phase: 'idle' };
  }
  const tilt = reduced ? 0.35 : 1;
  if (progress < sw.STOW_RATIO) {
    const u = progress / sw.STOW_RATIO;
    const e = u * u;
    return {
      y: -sw.DROP_Y * e,
      z: sw.BACK_Z * e,
      pitch: sw.STOW_PITCH * e * tilt,
      roll: sw.STOW_ROLL * e * tilt,
      phase: 'stow',
    };
  }
  const u = (progress - sw.STOW_RATIO) / (1 - sw.STOW_RATIO);
  const inv = 1 - u;
  const e = inv * inv * inv;
  return {
    y: -sw.DROP_Y * e,
    z: sw.BACK_Z * e,
    pitch: sw.DRAW_PITCH * e * tilt,
    roll: sw.DRAW_ROLL * e * tilt,
    phase: 'draw',
  };
}

/** Brilho neon pela Carga: GLOW_MIN com Carga 0, GLOW_MAX com a Carga cheia. */
export function glowForCharge(charge, chargeMax, cfg = VIEWMODEL) {
  const k = chargeMax > 0 ? clamp01(charge / chargeMax) : 0;
  return cfg.GLOW_MIN + (cfg.GLOW_MAX - cfg.GLOW_MIN) * k;
}

/** Qual coice um evento do jogo pede (chave de RECOIL), ou null se não é disparo. */
export function recoilKind(event) {
  if (!event) return null;
  if (event.type === 'shot') return event.weapon ?? null;
  if (event.type === 'canThrow') return 'can';
  if (event.type === 'discharge') return 'discharge';
  return null;
}

/** Balanço ao andar: deslocamento (m) na fase `phase` (rad) com força `amp` (0 a 1). */
export function bobOffset(phase, amp, cfg = VIEWMODEL) {
  return {
    x: cfg.BOB_X * amp * Math.sin(phase),
    y: -cfg.BOB_Y * amp * Math.abs(Math.sin(phase)),
  };
}

// --- Modelos estilizados punk (src/world/weaponModels.js) ---

const NEON_BASE = 0x111111; // cor do neon apagado (Carga 0)
const { MUZZLE_FLASH } = COMBAT_FX;

/** Textura procedural do clarão do cano (sem arquivo e sem Canvas 2D). */
function flashTexture(size, alphaAt) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) / size) * 2 - 1;
      const v = ((y + 0.5) / size) * 2 - 1;
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(255 * Math.max(0, Math.min(1, alphaAt(u, v))));
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

/** Pétala longitudinal do clarão: pico quente bem na boca do cano (u = -1) afinando para frente (u = +1). */
const flashFinAlpha = (u, v) => {
  const z = (u + 1) * 0.5; // 0 na boca, 1 na ponta
  if (z <= 0 || z >= 1) return 0;
  const halfW = Math.pow(1 - z, 0.75) * Math.min(1, z * 9 + 0.18);
  const d = Math.abs(v) / Math.max(0.02, halfW);
  if (d >= 1) return 0;
  const radial = (1 - d) * (1 - d);
  const along = Math.pow(1 - z, 1.35) * Math.min(1, z * 10);
  return radial * along;
};

/** Núcleo estrelado do clarão na boca do cano. */
const flashCoreAlpha = (u, v) => {
  const r = Math.hypot(u, v);
  if (r >= 1) return 0;
  const a = Math.atan2(v, u);
  const star = 0.65 + 0.35 * Math.pow(Math.abs(Math.cos(a * 2)), 4);
  const core = Math.pow(1 - r, 2.2) * star;
  const hot = Math.max(0, 1 - r / 0.35) * 0.55;
  return Math.min(1, core + hot);
};

/**
 * Cria a arma na tela. Uso: onEvent(e) para cada evento do jogo (coice),
 * update(estado) a cada quadro e render(renderer) depois de desenhar o jogo.
 */
export function createViewmodel(cfg = VIEWMODEL) {
  const scene = new THREE.Scene();
  // Conjunto fixo de luzes pré-alocadas (zero criação por quadro) que espelha as luzes reais da cena
  // (HemisphereLight, DirectionalLight e até 6 PointLights) + contorno/rebote da cor da zona neon atual.
  const hemiLight = new THREE.HemisphereLight(0xf2efff, 0x262138, 0.95);
  scene.add(hemiLight);
  const dirLight = new THREE.DirectionalLight(0xfff4e4, 1.35);
  dirLight.position.set(1.4, 2.4, 2.0);
  scene.add(dirLight);
  const zoneRimLight = new THREE.DirectionalLight(0x9a70ff, 0.85);
  zoneRimLight.position.set(-1.6, 1.1, 1.0);
  scene.add(zoneRimLight);
  // Rebote próximo da zona neon (dá resposta visível no metal e nas placas cromadas ao trocar de zona).
  const zoneBounceLight = new THREE.PointLight(0xffffff, 0, 8, 1.2);
  zoneBounceLight.position.set(0.08, 0.42, -0.32);
  scene.add(zoneBounceLight);

  const worldPoints = [];
  for (let i = 0; i < MAX_WORLD_POINT_LIGHTS; i++) {
    const pt = new THREE.PointLight(0xffffff, 0, 40, 1.65);
    scene.add(pt);
    worldPoints.push(pt);
  }

  // Objetos temporários pré-alocados para transformar posições/cores das luzes da cena sem alocar por quadro.
  let cachedWorldScene = null;
  let cachedHemi = null;
  let cachedDir = null;
  const cachedPoints = [];
  const _camPos = new THREE.Vector3();
  const _camQuat = new THREE.Quaternion();
  const _invQuat = new THREE.Quaternion();
  const _lightPos = new THREE.Vector3();
  const _dirVec = new THREE.Vector3();
  const _zoneColor = new THREE.Color();
  const _smoothZone = new THREE.Color(0x9a70ff);
  const _vividNeon = new THREE.Color(0x00eeff);
  const _baseArmColor = new THREE.Color(0x00f0ff);
  const _pulseColor = new THREE.Color(0x00f0ff);
  const _weaponColor = new THREE.Color(0x00e5ff);
  const _whiteColor = new THREE.Color(0xffffff);
  const _hsl = { h: 0, s: 0, l: 0 };
  let zoneInitialized = false;
  let baseLedIntensity = 1.45;
  let baseGlowOpacity = 0.44;

  // Materiais únicos pré-alocados para o neon colorido dos braços/luvas (emissivo acima do limiar do bloom + halo aditivo vivo).
  const armLedMat = new THREE.MeshStandardMaterial({
    color: 0x008fb3,
    emissive: 0x00f0ff,
    emissiveIntensity: 1.45,
    roughness: 0.14,
    metalness: 0.05,
    toneMapped: false,
  });
  const armGlowMat = new THREE.MeshBasicMaterial({
    color: 0x00f0ff,
    transparent: true,
    opacity: 0.46,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const opticGlassMat = new THREE.MeshStandardMaterial({
    color: 0x1a5c88,
    roughness: 0.06,
    metalness: 0.2,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    envMapIntensity: 1.75,
  });

  function cacheWorldLights(worldScene) {
    if (!worldScene || worldScene === cachedWorldScene) return;
    cachedWorldScene = worldScene;
    cachedHemi = null;
    cachedDir = null;
    cachedPoints.length = 0;
    worldScene.traverse((o) => {
      if (!o.isLight) return;
      if (o.isHemisphereLight && !cachedHemi) cachedHemi = o;
      else if (o.isDirectionalLight && !cachedDir) cachedDir = o;
      else if (o.isPointLight && cachedPoints.length < MAX_WORLD_POINT_LIGHTS) cachedPoints.push(o);
    });
  }

  function syncWorldLights(worldScene, worldCamera, dt) {
    if (!worldScene || !worldCamera) return;
    cacheWorldLights(worldScene);
    worldCamera.getWorldPosition(_camPos);
    worldCamera.getWorldQuaternion(_camQuat);
    _invQuat.copy(_camQuat).invert();

    // 1. Espelha luz ambiente hemisférica da cena
    if (cachedHemi) {
      hemiLight.color.copy(cachedHemi.color);
      hemiLight.groundColor.copy(cachedHemi.groundColor);
      hemiLight.intensity = cachedHemi.intensity * 0.92;
    }

    // 2. Espelha luz direcional da cena girada para o referencial da câmera
    if (cachedDir) {
      dirLight.color.copy(cachedDir.color);
      dirLight.intensity = cachedDir.intensity * 1.15;
      _dirVec.copy(cachedDir.position).applyQuaternion(_invQuat);
      dirLight.position.copy(_dirVec);
    }

    // 3. Espelha até 6 PointLights reais da cena na posição relativa à câmera e calcula cor dominante da zona
    let totalWeight = 0;
    let accumR = 0;
    let accumG = 0;
    let accumB = 0;
    let strongestWeight = 0;

    for (let i = 0; i < MAX_WORLD_POINT_LIGHTS; i++) {
      const dst = worldPoints[i];
      const src = cachedPoints[i];
      if (!src || !src.visible || !(src.intensity > 0)) {
        dst.intensity = 0;
        continue;
      }
      src.getWorldPosition(_lightPos);
      _lightPos.sub(_camPos);
      const distSq = Math.max(1.0, _lightPos.lengthSq());
      const dist = Math.sqrt(distSq);
      _lightPos.applyQuaternion(_invQuat);
      dst.position.copy(_lightPos);
      dst.color.copy(src.color);
      // Amplifica moderadamente a luz pontual para o metal do viewmodel reagir bem ao neon do teto
      dst.intensity = src.intensity * 1.55;
      dst.distance = src.distance;
      dst.decay = src.decay;

      // Pondera a cor da zona pela proximidade (inverso do cubo da distância) e saturação da luz
      src.color.getHSL(_hsl);
      const satBoost = 0.25 + _hsl.s * 1.75;
      const falloff = src.distance > 0 ? Math.max(0, 1 - dist / (src.distance * 1.15)) : 1;
      const w = (src.intensity * satBoost * falloff) / (distSq * 0.15 + 1.0);
      if (w > 1e-4) {
        totalWeight += w;
        accumR += src.color.r * w;
        accumG += src.color.g * w;
        accumB += src.color.b * w;
        if (w > strongestWeight) strongestWeight = w;
      }
    }

    if (totalWeight > 1e-3) {
      _zoneColor.setRGB(accumR / totalWeight, accumG / totalWeight, accumB / totalWeight);
      if (!zoneInitialized || !(dt > 0)) {
        _smoothZone.copy(_zoneColor);
        zoneInitialized = true;
      } else {
        const blend = 1 - Math.exp(-8 * dt);
        _smoothZone.lerp(_zoneColor, blend);
      }
      const zonePower = clamp01(strongestWeight / 18);
      // Contorno e rebote local da zona neon + leve tingimento na luz hemisférica
      zoneRimLight.color.copy(_smoothZone);
      zoneRimLight.intensity = 1.1 + 1.9 * zonePower;
      zoneBounceLight.color.copy(_smoothZone);
      zoneBounceLight.intensity = 0.8 + 1.9 * zonePower;
      hemiLight.color.lerp(_smoothZone, 0.38 * zonePower);

      // Neon colorido dos braços/luvas acompanha a zona com saturação cheia (acima do limiar do bloom, sem lavar para branco)
      _smoothZone.getHSL(_hsl);
      if (_hsl.s > 0.20) {
        _vividNeon.setHSL(_hsl.h, 1.0, 0.50);
      } else {
        _vividNeon.setHex(0x00f0ff);
      }
      _baseArmColor.copy(_vividNeon);
      baseLedIntensity = 1.35 + 0.35 * zonePower;
      baseGlowOpacity = 0.42 + 0.14 * zonePower;
    } else {
      zoneRimLight.color.setHex(0x9a70ff);
      zoneRimLight.intensity = 0.75;
      zoneBounceLight.intensity = 0;
      _baseArmColor.setHex(0x00f0ff);
      baseLedIntensity = 1.45;
      baseGlowOpacity = 0.44;
    }
  }

  const camera = new THREE.PerspectiveCamera(cfg.FOV, 16 / 9, 0.01, 10);

  const holder = new THREE.Group(); // posição na tela + balanço + coice
  scene.add(holder);
  const materials = createWeaponMaterials();
  const models = {};
  const neons = {};
  for (const id of Object.keys(cfg.COLORS)) {
    const neon = new THREE.MeshStandardMaterial({ color: NEON_BASE, emissive: cfg.COLORS[id], emissiveIntensity: cfg.GLOW_MIN });
    neons[id] = neon;
    models[id] = buildPunkWeapon(id, materials, neon);
    models[id].visible = false;
    holder.add(models[id]);
  }

  // Clarão do cano pré-alocado (zero alocação por tiro, sem luz real: só emissivo + bloom existente).
  const muzzleTips = {};
  for (const [id, tip] of Object.entries(MUZZLE_FLASH.TIP_OFFSET)) muzzleTips[id] = tip.slice();
  const flashFinTex = flashTexture(64, flashFinAlpha);
  const flashCoreTex = flashTexture(64, flashCoreAlpha);
  const flashFinMat = semTonsDeFilme(
    new MeshBasicNodeMaterial({
      color: 0xffffff,
      map: flashFinTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const flashCoreMat = semTonsDeFilme(
    new MeshBasicNodeMaterial({
      color: 0xffffff,
      map: flashCoreTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  // Duas aletas cruzadas ao longo do eixo -Z (frente da arma) + disco estrelado na boca do cano.
  const finGeo = new THREE.PlaneGeometry(1, 1);
  finGeo.translate(0.5, 0, 0); // u = -1 (base) em x = 0
  finGeo.rotateY(Math.PI / 2); // estende ao longo de -Z
  const finA = new THREE.Mesh(finGeo, flashFinMat);
  const finB = new THREE.Mesh(finGeo, flashFinMat);
  finB.rotation.z = Math.PI / 2;
  const coreGeo = new THREE.PlaneGeometry(1, 1);
  const coreMesh = new THREE.Mesh(coreGeo, flashCoreMat);
  coreMesh.position.z = 0;
  const muzzleFlashGroup = new THREE.Group();
  muzzleFlashGroup.name = 'clarao do cano';
  muzzleFlashGroup.add(finA, finB, coreMesh);
  muzzleFlashGroup.visible = false;
  holder.add(muzzleFlashGroup);

  const _flashBaseColor = new THREE.Color(0xffffff);
  const _flashWhite = new THREE.Color(0xfff8f2);
  let flashState = null; // { kind, t, roll }
  let flashRollSeq = 0;
  let flashReduced = false;
  let flashHold = null;

  let current = null;
  let shown = null;
  let recoil = null; // { kind, t }
  let handPulse = null; // { kind, t }
  let switchState = null; // { from, to, t }
  let phase = 0;
  let amp = 0;
  let slideBlend = 0;
  let airY = 0;
  let airPitch = 0;
  let swayX = 0;
  let swayY = 0;
  let swayYaw = 0;
  let swayPitch = 0;
  let swayRoll = 0;
  let reducedEffects = false;
  let assetsReady = Object.keys(GLB_WEAPONS).length === 0;

  const swCfg = cfg.SWITCH ?? VIEWMODEL.SWITCH;
  const mvCfg = cfg.MOVE_ANIM ?? VIEWMODEL.MOVE_ANIM;
  const swayCfg = cfg.SWAY ?? VIEWMODEL.SWAY;
  const hpCfg = cfg.HAND_PULSE ?? VIEWMODEL.HAND_PULSE;

  function setVisibleWeapon(id) {
    if (models[shown]) models[shown].visible = false;
    if (models[id]) models[id].visible = true;
    shown = id;
  }

  function currentHandPulseValue() {
    if (!handPulse) return 0;
    const spec = hpCfg.BY_KIND[handPulse.kind] ?? hpCfg.BY_KIND.rifle;
    return spec.STRENGTH * handPulseAmount(handPulse.t, spec.TIME, hpCfg.PEAK);
  }

  function applyArmNeon(pulseVal) {
    _pulseColor.copy(_baseArmColor);
    const k = clamp01(pulseVal);
    if (k > 0) {
      const hex = cfg.COLORS[shown ?? current] ?? 0x00f0ff;
      _weaponColor.setHex(hex);
      _pulseColor.lerp(_weaponColor, hpCfg.WEAPON_TINT * k);
      _pulseColor.lerp(_whiteColor, hpCfg.HOT_WHITE * k);
    }
    armLedMat.emissive.copy(_pulseColor);
    armLedMat.color.copy(_pulseColor).multiplyScalar(0.42);
    armLedMat.emissiveIntensity = baseLedIntensity + hpCfg.LED_BOOST * pulseVal;
    armGlowMat.color.copy(_pulseColor);
    armGlowMat.opacity = Math.min(hpCfg.GLOW_MAX_OPACITY, baseGlowOpacity + hpCfg.GLOW_BOOST * pulseVal);
  }

  function applyPaintedGlb(id, gltfScene, spec, renderer = null) {
    const container = models[id];
    if (!container) return;
    const maxAniso = Math.max(4, renderer?.capabilities?.getMaxAnisotropy?.() ?? 16);
    const tuneTex = (tex, srgb = false) => {
      if (!tex) return;
      if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = maxAniso;
      tex.needsUpdate = true;
    };
    // Descarta a geometria provisória de fallback antes de encaixar o .glb pintado.
    while (container.children.length) {
      const child = container.children[0];
      container.remove(child);
      child.traverse((o) => {
        if (o.isMesh && o.geometry) o.geometry.dispose();
      });
    }
    container.scale.setScalar(1);
    gltfScene.traverse((o) => {
      if (!o.isMesh) return;
      const matName = o.material?.name ?? '';
      if (matName.includes('Neon') || o.name.includes('Neon')) {
        o.material = neons[id];
      } else if (matName.includes('CyberArmGlow') || o.name.includes('CyberArmGlow')) {
        o.material = armGlowMat;
      } else if (matName.includes('CyberArmLED') || o.name.includes('CyberArmLED')) {
        o.material = armLedMat;
      } else if (matName.includes('Glass') || o.name.includes('Glass')) {
        o.material = opticGlassMat;
      } else if (matName.includes('Decal') || o.name.includes('Decal')) {
        // Grafites e adesivos em malha própria de alta nitidez (tinta acetinada sobre o metal).
        if (o.material) {
          tuneTex(o.material.map, true);
          o.material.transparent = true;
          o.material.alphaTest = 0.08;
          o.material.depthWrite = false;
          o.material.polygonOffset = true;
          o.material.polygonOffsetFactor = -2;
          o.material.polygonOffsetUnits = -2;
          o.material.metalness = 0.08;
          o.material.roughness = 0.34;
          o.material.envMapIntensity = 0.90;
          o.material.needsUpdate = true;
        }
      } else if (o.material) {
        // Mantém o material PBR metálico completo do .glb (BaseColor + Normal + ORM [AO/Roughness/Metallic]).
        tuneTex(o.material.map, true);
        tuneTex(o.material.normalMap, false);
        tuneTex(o.material.roughnessMap, false);
        tuneTex(o.material.metalnessMap, false);
        tuneTex(o.material.aoMap, false);
        if (o.material.aoMap) o.material.aoMapIntensity = 0.85;
        o.material.envMapIntensity = 1.85;
        o.material.needsUpdate = true;
      }
    });
    const root = new THREE.Group();
    root.name = `${id}_glb`;
    root.position.set(...spec.pos);
    root.rotation.set(...spec.rot);
    root.scale.setScalar(spec.scale);
    root.add(gltfScene);
    // Calibra a ponta do cano no espaço local do holder (antes de anexar ao container).
    root.updateMatrixWorld(true);
    const glbBox = new THREE.Box3().setFromObject(root);
    if (Number.isFinite(glbBox.min.z) && muzzleTips[id]) {
      muzzleTips[id][2] = Math.max(-0.55, Math.min(-0.14, glbBox.min.z - 0.005));
    }
    container.add(root);
  }

  return {
    scene,
    camera,
    models,
    get loaded() {
      return assetsReady;
    },
    get current() {
      return current;
    },
    /** Modelo sendo desenhado agora (pode ser a arma saindo durante os primeiros 0,10 s da troca). */
    get shown() {
      return shown;
    },
    /** true durante a animação de troca de arma (~0,25 s). */
    get switching() {
      return switchState !== null;
    },
    /** Opção de reduzir efeitos (?reduzir=1 / ?reduzir-efeitos=1). */
    get reduced() {
      return reducedEffects;
    },
    setReduced(on) {
      reducedEffects = !!on;
      flashReduced = !!on;
    },
    /** Força do coice agora (0 a 1). */
    get recoil() {
      return recoil ? recoilAmount(recoil.t, cfg.RECOIL[recoil.kind].TIME, cfg.RECOIL_PEAK) : 0;
    },
    /** Se o clarão do cano está visível neste quadro. */
    get muzzleFlashActive() {
      return muzzleFlashGroup.visible;
    },
    holdFlash(f) {
      flashHold = f === null ? null : Math.max(0, Math.min(1, f));
    },
    /** Força do pulso de brilho da mão neon agora (0 em repouso). */
    get handPulse() {
      return currentHandPulseValue();
    },
    /** Intensidade emissiva atual do LED da mão neon (para depuração e testes). */
    get armLedIntensity() {
      return armLedMat.emissiveIntensity;
    },
    /** Opacidade atual do halo aditivo da mão neon (para depuração e testes). */
    get armGlowOpacity() {
      return armGlowMat.opacity;
    },
    onEvent(e) {
      const kind = recoilKind(e);
      if (kind && cfg.RECOIL[kind]) {
        recoil = { kind, t: 0 };
        handPulse = { kind, t: 0 };
      }
      if (kind && MUZZLE_FLASH.WEAPON[kind]) {
        flashRollSeq = (flashRollSeq + 1) | 0;
        flashState = { kind, t: 0, roll: (flashRollSeq * 2.399963) % (Math.PI * 2) };
      }
    },
    /**
     * Estado do quadro: arma, Carga, velocidade, estado de movimento, velocidade vertical,
     * afundamento ao pousar, movimento do mouse (rad), modo reduzido, tela e cena/câmera.
     */
    update({
      weaponId,
      charge = 0,
      chargeMax = 100,
      speed = 0,
      walking = false,
      state = walking ? 'ground' : 'air',
      velY = 0,
      landDip = 0,
      lookDx = 0,
      lookDy = 0,
      reduced = reducedEffects,
      dt = 0,
      aspect,
      worldScene = null,
      worldCamera = null,
    }) {
      const isReduced = !!reduced;
      reducedEffects = isReduced;
      const step = Math.max(0, dt);

      // Troca de arma: na primeira abertura equipa direto; depois anima tirar (0,10 s) + pôr (0,15 s).
      if (weaponId !== current) {
        if (current === null) {
          setVisibleWeapon(weaponId);
          current = weaponId;
          switchState = null;
        } else {
          current = weaponId;
          recoil = null;
          const stowTime = swCfg.TIME * swCfg.STOW_RATIO;
          if (!switchState) {
            switchState = { from: shown, to: weaponId, t: 0 };
          } else if (switchState.t < stowTime) {
            switchState.to = weaponId;
          } else {
            const drawU = clamp01((switchState.t - stowTime) / Math.max(1e-6, swCfg.TIME - stowTime));
            switchState = { from: shown, to: weaponId, t: (1 - drawU) * stowTime };
          }
        }
      }

      // Avança a troca de arma e troca o modelo visível no ponto mais baixo (fim do "tirar").
      let swPose = { y: 0, z: 0, pitch: 0, roll: 0, phase: 'idle' };
      if (switchState) {
        const stowTime = swCfg.TIME * swCfg.STOW_RATIO;
        switchState.t += step;
        if (switchState.t >= stowTime && shown !== switchState.to) {
          setVisibleWeapon(switchState.to);
        }
        swPose = switchPose(switchState.t / swCfg.TIME, cfg, isReduced);
        if (switchState.t >= swCfg.TIME) {
          setVisibleWeapon(current);
          switchState = null;
        }
      }

      const activeId = shown ?? weaponId;
      const neon = neons[activeId];
      if (neon) neon.emissiveIntensity = glowForCharge(charge, chargeMax, cfg);
      if (worldScene && worldCamera) syncWorldLights(worldScene, worldCamera, step);
      if (aspect && Math.abs(camera.aspect - aspect) > 1e-6) {
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
      }

      // Pulso de brilho da mão neon ao atirar (emissivo + halo, sem criar luzes).
      let pulseVal = 0;
      if (handPulse) {
        const spec = hpCfg.BY_KIND[handPulse.kind] ?? hpCfg.BY_KIND.rifle;
        pulseVal = spec.STRENGTH * handPulseAmount(handPulse.t, spec.TIME, hpCfg.PEAK);
        handPulse.t += step;
        if (handPulse.t >= spec.TIME) handPulse = null;
      }
      applyArmNeon(pulseVal);

      // Balanço ao andar/correr, deslize, ar/pulo e inércia ao mirar (zerados em ?reduzir=1).
      let bob = { x: 0, y: 0 };
      let bobRoll = 0;
      let effectiveLandDip = 0;
      if (isReduced) {
        amp = 0;
        slideBlend = 0;
        airY = 0;
        airPitch = 0;
        swayX = 0;
        swayY = 0;
        swayYaw = 0;
        swayPitch = 0;
        swayRoll = 0;
      } else {
        const ampTarget = walking ? clamp01(speed / cfg.BOB_FULL_SPEED) : 0;
        amp += (ampTarget - amp) * (1 - Math.exp(-cfg.BOB_SMOOTH_RATE * step));
        if (walking) {
          const effSpeed = Math.min(speed, cfg.BOB_MAX_FREQ_SPEED ?? 20);
          phase += effSpeed * step * cfg.BOB_FREQ * Math.PI;
        }
        bob = bobOffset(phase, amp, cfg);
        bobRoll = (cfg.BOB_ROLL ?? 0) * amp * Math.sin(phase);

        const moveAlpha = 1 - Math.exp(-mvCfg.SMOOTH_RATE * step);
        const slideTarget = state === 'slide' ? 1 : 0;
        slideBlend += (slideTarget - slideBlend) * moveAlpha;
        if (Math.abs(slideTarget - slideBlend) < 1e-4) slideBlend = slideTarget;

        const airborne = !walking && state !== 'slide' && state !== 'crouch';
        const airYTarget = airborne ? clamp(-velY * mvCfg.AIR_Y_SCALE, -mvCfg.AIR_Y_MAX, mvCfg.AIR_Y_MAX) : 0;
        const airPitchTarget = airborne ? clamp(-velY * mvCfg.AIR_PITCH_SCALE, -mvCfg.AIR_PITCH_MAX, mvCfg.AIR_PITCH_MAX) : 0;
        airY += (airYTarget - airY) * moveAlpha;
        airPitch += (airPitchTarget - airPitch) * moveAlpha;
        if (Math.abs(airY) < 1e-5 && airYTarget === 0) airY = 0;
        if (Math.abs(airPitch) < 1e-5 && airPitchTarget === 0) airPitch = 0;

        // Inércia ao mirar: atraso suave e limitado, independente de FPS.
        if (Number.isFinite(lookDx) && lookDx !== 0) {
          swayX = clamp(swayX - lookDx * swayCfg.POS_X, -swayCfg.MAX_X, swayCfg.MAX_X);
          swayYaw = clamp(swayYaw - lookDx * swayCfg.YAW, -swayCfg.MAX_YAW, swayCfg.MAX_YAW);
          swayRoll = clamp(swayRoll + lookDx * swayCfg.ROLL, -swayCfg.MAX_ROLL, swayCfg.MAX_ROLL);
        }
        if (Number.isFinite(lookDy) && lookDy !== 0) {
          swayY = clamp(swayY + lookDy * swayCfg.POS_Y, -swayCfg.MAX_Y, swayCfg.MAX_Y);
          swayPitch = clamp(swayPitch - lookDy * swayCfg.PITCH, -swayCfg.MAX_PITCH, swayCfg.MAX_PITCH);
        }
        const swayDecay = Math.exp(-swayCfg.SMOOTH_RATE * step);
        swayX *= swayDecay;
        swayY *= swayDecay;
        swayYaw *= swayDecay;
        swayPitch *= swayDecay;
        swayRoll *= swayDecay;
        if (Math.abs(swayX) < 1e-5) swayX = 0;
        if (Math.abs(swayY) < 1e-5) swayY = 0;
        if (Math.abs(swayYaw) < 1e-5) swayYaw = 0;
        if (Math.abs(swayPitch) < 1e-5) swayPitch = 0;
        if (Math.abs(swayRoll) < 1e-5) swayRoll = 0;

        effectiveLandDip = landDip * cfg.LAND_FACTOR;
      }

      // Coice: recua, sobe a ponta e dá leve giro lateral, depois volta suave.
      let back = 0;
      let lift = 0;
      let recoilRoll = 0;
      let recoilDrop = 0;
      if (recoil) {
        const r = cfg.RECOIL[recoil.kind];
        const k = recoilAmount(recoil.t, r.TIME, cfg.RECOIL_PEAK);
        back = r.BACK * k;
        lift = r.LIFT * k * (isReduced ? 0.65 : 1);
        recoilRoll = (r.ROLL ?? 0) * k * (isReduced ? 0.35 : 1);
        recoilDrop = (r.DROP ?? 0) * k * (isReduced ? 0.5 : 1);
        recoil.t += step;
        if (recoil.t >= r.TIME) recoil = null;
      }

      const posX = cfg.POS_X + bob.x + mvCfg.SLIDE_X * slideBlend + swayX;
      const posY = cfg.POS_Y + bob.y + mvCfg.SLIDE_Y * slideBlend + airY - effectiveLandDip - recoilDrop + swayY + swPose.y;
      const posZ = cfg.POS_Z + back + swPose.z;
      const rotX = lift + airPitch + swayPitch + swPose.pitch;
      const rotY = cfg.YAW + swayYaw;
      const rotZ = bobRoll + mvCfg.SLIDE_ROLL * slideBlend + swayRoll + recoilRoll + swPose.roll;

      holder.position.set(posX, posY, posZ);
      holder.rotation.set(rotX, rotY, rotZ);

      // Clarão do cano: curto, na cor da arma, sem luz real e suavizado em ?reduzir=1.
      if (flashState) {
        const spec = MUZZLE_FLASH.WEAPON[flashState.kind] ?? MUZZLE_FLASH.WEAPON.rifle;
        const life = flashReduced ? spec.life * 0.7 : spec.life;
        flashState.t += step;
        const rawProg = life > 0 ? Math.min(1, flashState.t / life) : 1;
        const prog = flashHold === null ? rawProg : Math.min(rawProg, flashHold);
        const f = 1 - prog;
        if (f <= 0 && flashHold === null) {
          flashState = null;
          muzzleFlashGroup.visible = false;
        } else {
          const tip = muzzleTips[current] ?? muzzleTips[flashState.kind] ?? MUZZLE_FLASH.TIP_OFFSET.rifle;
          const sizeScale = flashReduced ? MUZZLE_FLASH.REDUCED_SIZE_SCALE : 1;
          const lumScale = flashReduced ? MUZZLE_FLASH.REDUCED_BRIGHTNESS_SCALE : 1;
          const pop = 0.55 + 0.45 * Math.sin(Math.min(1, prog * 2.2) * Math.PI * 0.5);
          const hex = flashState.kind === 'discharge'
            ? MUZZLE_FLASH.DISCHARGE_COLOR
            : (cfg.COLORS[flashState.kind] ?? cfg.COLORS[current] ?? cfg.COLORS.rifle);
          _flashBaseColor.setHex(hex);
          const lum = spec.brightness * lumScale * f;
          flashFinMat.color.copy(_flashBaseColor).multiplyScalar(lum);
          flashCoreMat.color.copy(_flashBaseColor).lerp(_flashWhite, 0.55 * f).multiplyScalar(lum * 1.12);
          muzzleFlashGroup.position.set(tip[0], tip[1], tip[2]);
          muzzleFlashGroup.rotation.z = flashState.roll;
          const finR = spec.radius * sizeScale * pop * (0.4 + 0.6 * f);
          const finL = spec.length * sizeScale * pop * (0.5 + 0.5 * f);
          finA.scale.set(finR, finR, finL);
          finB.scale.set(finR, finR, finL);
          const cRad = spec.core * sizeScale * (0.45 + 0.55 * f);
          coreMesh.scale.set(cRad, cRad, 1);
          muzzleFlashGroup.visible = true;
        }
      } else {
        muzzleFlashGroup.visible = false;
      }
    },
    /** Prepara o desenho de todas as armas antes do jogo começar (e captura uma vez o cubemap do mapa). */
    warmup(renderer, worldScene = null, compiler = null) {
      if (worldScene) cacheWorldLights(worldScene);
      if (!scene.environment) {
        const envMap = worldScene ? captureMapEnvMap(renderer, worldScene) : createWeaponEnvMap(renderer);
        if (envMap) {
          scene.environment = envMap;
          scene.environmentIntensity = 1.65;
        }
      }
      const prev = {};
      for (const [id, m] of Object.entries(models)) {
        prev[id] = m.visible;
        m.visible = true;
      }
      const prevFlash = muzzleFlashGroup.visible;
      muzzleFlashGroup.visible = true;
      muzzleFlashGroup.scale.setScalar(1e-4);
      // Pré-envia geometrias e texturas das 4 armas à GPU na abertura (zero upload ou travadinha na troca 1..4).
      // Com o pós-processamento (F5-01/F5-10), monta no mesmo alvo do passe da arma.
      if (compiler) {
        compiler.compile(scene, camera);
      } else if (typeof renderer.render === 'function') {
        renderer.compile(scene, camera);
        const auto = renderer.autoClear;
        renderer.autoClear = false;
        renderer.clearDepth?.();
        renderer.render(scene, camera);
        renderer.autoClear = auto;
      }
      renderer?.initTexture?.(flashFinTex);
      renderer?.initTexture?.(flashCoreTex);
      muzzleFlashGroup.scale.setScalar(1);
      muzzleFlashGroup.visible = prevFlash;
      for (const [id, m] of Object.entries(models)) m.visible = prev[id];
    },
    /** Carrega os modelos .glb uma única vez na abertura e prepara os shaders. */
    async loadAssets(renderer, worldScene = null, compiler = null) {
      if (typeof fetch !== 'function') {
        assetsReady = true;
        return;
      }
      const loader = new GLTFLoader();
      loader.setMeshoptDecoder(MeshoptDecoder);
      const entries = Object.entries(GLB_WEAPONS);
      await Promise.all(
        entries.map(([id, spec]) =>
          loader
            .loadAsync(spec.url)
            .then((gltf) => {
              // Qualidade baixa: imagens das armas em no máximo 512 (menos memória e abertura mais rápida).
              if (getArtQuality() === 'baixa') limitarTexturas(gltf.scene);
              applyPaintedGlb(id, gltf.scene, spec, renderer);
            })
            .catch((err) => console.warn(`LUZ NEGRA: falha ao carregar ${spec.url}:`, err)),
        ),
      );
      if (renderer) this.warmup(renderer, worldScene, compiler);
      assetsReady = true;
    },
    /**
     * Deixa a arma pronta para o quadro. Quem desenha é o pós-processamento (F5-01/F5-10,
     * src/world/posProcessamento.js): a arma num passe próprio, por cima da cena e das linhas de
     * velocidade, e com o brilho neon junto com o resto.
     */
    render() {
      scene.visible = !!models[shown ?? current];
    },
  };
}
