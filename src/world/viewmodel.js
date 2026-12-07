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
import { createBracos } from './bracos.js';

const MAX_WORLD_POINT_LIGHTS = 6;

// Modelos .glb com PBR 2K (Poly Haven CC0), decalques 2K nítidos e mãos cyberpunk em primeira pessoa.
// O holder já tem VIEWMODEL.YAW (+0.05 rad), então rot.y = -0.035 deixa o cano quase reto para frente.
// Rifle e Sniper ficam levemente mais à frente/esquerda para enquadrar os DOIS braços (apoio no guarda-mão + empunhadura) sem tapar a mira.
const GLB_WEAPONS = Object.freeze({
  rifle: Object.freeze({
    url: '/models/rifle.glb',
    pos: [-0.045, 0.046, 0.04],
    rot: [0.0, -0.035, 0.0],
    scale: 0.94,
  }),
  spray: Object.freeze({
    url: '/models/spray.glb',
    pos: [-0.025, 0.04, 0.11],
    rot: [0.0, -0.035, 0.0],
    scale: 0.96,
  }),
  can: Object.freeze({
    url: '/models/can.glb',
    pos: [-0.02, 0.028, 0.11],
    rot: [0.0, -0.035, 0.0],
    scale: 0.92,
  }),
  sniper: Object.freeze({
    url: '/models/sniper.glb',
    pos: [-0.045, 0.042, 0.02],
    rot: [0.0, -0.035, 0.0],
    scale: 0.90,
  }),
});

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smoothstep = (t) => {
  const u = clamp01(t);
  return u * u * (3 - 2 * u);
};
const lerpNum = (a, b, t) => a + (b - a) * t;

const ZERO_POSE = Object.freeze({ x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 });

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

/**
 * Coreografia independente das mãos ao sacar/guardar (~0,30 s):
 * - Guardar: mão esquerda (apoio) solta primeiro para baixo-esquerda; direita abaixa a arma.
 * - Sacar: mão direita entra de baixo-direita agarrando a empunhadura e trazendo a arma;
 *   mão esquerda entra logo em seguida e assenta firme no guarda-mão.
 */
export function switchHandPoses(progress, cfg = VIEWMODEL, reduced = false) {
  const sw = cfg.SWITCH ?? VIEWMODEL.SWITCH;
  const h = cfg.HANDS ?? VIEWMODEL.HANDS;
  if (!(progress > 0) || progress >= 1) {
    return { left: ZERO_POSE, right: ZERO_POSE };
  }
  const scale = reduced ? 0.45 : 1;
  if (progress < sw.STOW_RATIO) {
    const u = progress / sw.STOW_RATIO;
    // Mão esquerda solta mais cedo no guardar
    const lOut = smoothstep(u / 0.72) * scale;
    const rOut = smoothstep(Math.max(0, (u - 0.35) / 0.65)) * 0.4 * scale;
    return {
      left: {
        x: h.DRAW_LEFT_X * lOut,
        y: h.DRAW_LEFT_Y * lOut,
        z: h.DRAW_LEFT_Z * lOut,
        rx: h.DRAW_LEFT_PITCH * lOut,
        ry: h.DRAW_LEFT_YAW * lOut,
        rz: h.DRAW_LEFT_ROLL * lOut,
      },
      right: {
        x: h.DRAW_RIGHT_X * rOut,
        y: h.DRAW_RIGHT_Y * rOut,
        z: h.DRAW_RIGHT_Z * rOut,
        rx: h.DRAW_RIGHT_PITCH * rOut,
        ry: 0,
        rz: h.DRAW_RIGHT_ROLL * rOut,
      },
    };
  }
  const u = (progress - sw.STOW_RATIO) / (1 - sw.STOW_RATIO);
  // Mão direita entra primeiro e agarra a empunhadura (0..0.48), puxando a arma para a posição
  const rIn = (1 - smoothstep(u / 0.48)) * scale;
  // Mão esquerda entra de baixo-esquerda e assenta no guarda-mão (0.10..0.86) com leve encaixe final
  const lIn = (1 - smoothstep((u - 0.1) / 0.76)) * scale;
  const settle = u > 0.78 ? Math.sin(Math.PI * ((u - 0.78) / 0.22)) * 0.008 * scale : 0;
  return {
    left: {
      x: h.DRAW_LEFT_X * lIn,
      y: h.DRAW_LEFT_Y * lIn - settle,
      z: h.DRAW_LEFT_Z * lIn,
      rx: h.DRAW_LEFT_PITCH * lIn,
      ry: h.DRAW_LEFT_YAW * lIn,
      rz: h.DRAW_LEFT_ROLL * lIn,
    },
    right: {
      x: h.DRAW_RIGHT_X * rIn,
      y: h.DRAW_RIGHT_Y * rIn,
      z: h.DRAW_RIGHT_Z * rIn,
      rx: h.DRAW_RIGHT_PITCH * rIn,
      ry: 0,
      rz: h.DRAW_RIGHT_ROLL * rIn,
    },
  };
}

/**
 * Reação da mão de apoio (esquerda) no guarda-mão durante o recuo (mais marcada no Rifle e no Sniper).
 */
export function supportHandRecoilPose(recoilK, weaponId, cfg = VIEWMODEL, reduced = false) {
  if (!(recoilK > 0)) return ZERO_POSE;
  const h = cfg.HANDS ?? VIEWMODEL.HANDS;
  const spec = h.SUPPORT_RECOIL?.[weaponId] ?? h.SUPPORT_RECOIL?.rifle;
  if (!spec) return ZERO_POSE;
  const scale = reduced ? 0.45 : 1;
  const k = clamp01(recoilK) * scale;
  return {
    x: 0,
    y: spec.Y * k,
    z: spec.Z * k,
    rx: spec.PITCH * k,
    ry: 0,
    rz: spec.ROLL * k,
  };
}

/**
 * Pequeno ajuste raro de pegada depois de uma rajada ou disparo pesado (0..1).
 * No Rifle e Sniper a mão de apoio ajeita no guarda-mão; no Spray e Lata a mão direita ajusta de leve.
 */
export function regripPose(progress, weaponId, cfg = VIEWMODEL, reduced = false) {
  if (!(progress > 0) || progress >= 1) {
    return { left: ZERO_POSE, right: ZERO_POSE, weaponRoll: 0 };
  }
  const rg = (cfg.HANDS ?? VIEWMODEL.HANDS).REGRIP;
  const scale = reduced ? 0.35 : 1;
  // Curva suave de levantar/reassentar (pico em 0,42, assento firme no final)
  const lift = Math.sin(Math.PI * Math.pow(progress, 0.85)) * scale;
  const shift = Math.sin(Math.PI * 2 * progress) * 0.5 * scale;
  const isTwoHandedLong = weaponId === 'rifle' || weaponId === 'sniper';
  if (isTwoHandedLong) {
    return {
      left: {
        x: -0.004 * lift,
        y: rg.LIFT_Y * lift,
        z: rg.SHIFT_Z * shift,
        rx: 0.05 * lift,
        ry: 0,
        rz: rg.ROLL * lift,
      },
      right: ZERO_POSE,
      weaponRoll: rg.WEAPON_ROLL * lift,
    };
  }
  return {
    left: ZERO_POSE,
    right: {
      x: 0.004 * lift,
      y: rg.LIFT_Y * 0.75 * lift,
      z: rg.SHIFT_Z * 0.6 * shift,
      rx: -0.04 * lift,
      ry: 0,
      rz: -rg.ROLL * 0.7 * lift,
    },
    weaponRoll: -rg.WEAPON_ROLL * 0.7 * lift,
  };
}

/**
 * Inspecionar a arma (tecla F, ~2 s): gira e mostra o grafite lateral e depois o trilho neon superior.
 * Só visual; cancela ao atirar ou mover forte.
 */
export function inspectPose(progress, cfg = VIEWMODEL, reduced = false) {
  if (!(progress > 0) || progress >= 1) {
    return { weapon: ZERO_POSE, left: ZERO_POSE, right: ZERO_POSE };
  }
  const ins = cfg.INSPECT ?? VIEWMODEL.INSPECT;
  const rotScale = reduced ? 0.6 : 1;
  let wx = 0, wy = 0, wz = 0, wrx = 0, wry = 0, wrz = 0;
  let lx = 0, ly = 0, lz = 0, lrx = 0, lry = 0, lrz = 0;
  let rx = 0, ry = 0, rz = 0, rrx = 0, rry = 0, rrz = 0;

  if (progress < 0.22) {
    // 1. Levanta e gira a lateral esquerda (grafite) para a câmera
    const u = smoothstep(progress / 0.22);
    wx = ins.LEFT_VIEW_X * u;
    wy = ins.LEFT_VIEW_Y * u;
    wz = ins.LEFT_VIEW_Z * u;
    wrx = ins.LEFT_VIEW_PITCH * u * rotScale;
    wry = ins.LEFT_VIEW_YAW * u * rotScale;
    wrz = ins.LEFT_VIEW_ROLL * u * rotScale;
    lx = -0.025 * u;
    ly = -0.022 * u;
    lz = 0.042 * u;
    lrz = 0.14 * u * rotScale;
  } else if (progress < 0.56) {
    // 2. Segura e desliza devagar mostrando os adesivos e grafites da lateral
    const u = smoothstep((progress - 0.22) / 0.34);
    wx = ins.LEFT_VIEW_X - 0.012 * u;
    wy = ins.LEFT_VIEW_Y + 0.008 * Math.sin(Math.PI * u);
    wz = ins.LEFT_VIEW_Z + 0.01 * u;
    wrx = (ins.LEFT_VIEW_PITCH + 0.06 * u) * rotScale;
    wry = (ins.LEFT_VIEW_YAW + 0.12 * u) * rotScale;
    wrz = (ins.LEFT_VIEW_ROLL - 0.05 * u) * rotScale;
    lx = -0.025 - 0.008 * u;
    ly = -0.022;
    lz = 0.042 + 0.01 * u;
    lrz = 0.14 * rotScale;
  } else if (progress < 0.84) {
    // 3. Gira para o outro lado mostrando o trilho neon superior e a outra lateral; mão esquerda afasta de leve
    const u = smoothstep((progress - 0.56) / 0.28);
    wx = lerpNum(ins.LEFT_VIEW_X - 0.012, ins.TOP_VIEW_X, u);
    wy = lerpNum(ins.LEFT_VIEW_Y, ins.TOP_VIEW_Y, u);
    wz = lerpNum(ins.LEFT_VIEW_Z + 0.01, ins.TOP_VIEW_Z, u);
    wrx = lerpNum(ins.LEFT_VIEW_PITCH + 0.06, ins.TOP_VIEW_PITCH, u) * rotScale;
    wry = lerpNum(ins.LEFT_VIEW_YAW + 0.12, ins.TOP_VIEW_YAW, u) * rotScale;
    wrz = lerpNum(ins.LEFT_VIEW_ROLL - 0.05, ins.TOP_VIEW_ROLL, u) * rotScale;
    lx = lerpNum(-0.033, -0.072, u);
    ly = lerpNum(-0.022, -0.095, u);
    lz = lerpNum(0.052, 0.065, u);
    lrx = -0.22 * u * rotScale;
    lrz = lerpNum(0.14, 0.28, u) * rotScale;
    rx = 0.008 * u;
    rrz = -0.1 * u * rotScale;
  } else {
    // 4. Volta suave à posição pronta e a mão esquerda reassenta no guarda-mão
    const u = 1 - smoothstep((progress - 0.84) / 0.16);
    wx = ins.TOP_VIEW_X * u;
    wy = ins.TOP_VIEW_Y * u;
    wz = ins.TOP_VIEW_Z * u;
    wrx = ins.TOP_VIEW_PITCH * u * rotScale;
    wry = ins.TOP_VIEW_YAW * u * rotScale;
    wrz = ins.TOP_VIEW_ROLL * u * rotScale;
    lx = -0.072 * u;
    ly = -0.095 * u;
    lz = 0.065 * u;
    lrx = -0.22 * u * rotScale;
    lrz = 0.28 * u * rotScale;
    rx = 0.008 * u;
    rrz = -0.1 * u * rotScale;
  }

  return {
    weapon: { x: wx, y: wy, z: wz, rx: wrx, ry: wry, rz: wrz },
    left: { x: lx, y: ly, z: lz, rx: lrx, ry: lry, rz: lrz },
    right: { x: rx, y: ry, z: rz, rx: rrx, ry: rry, rz: rrz },
  };
}

/**
 * Força de amortecimento ao pousar (0 a 1), proporcional à altura da queda em metros.
 */
export function landingCushionForHeight(fallHeight, cfg = VIEWMODEL) {
  const h = cfg.HANDS ?? VIEWMODEL.HANDS;
  if (!(fallHeight > h.LAND_MIN_HEIGHT)) return 0;
  const span = Math.max(1e-6, h.LAND_FULL_HEIGHT - h.LAND_MIN_HEIGHT);
  return clamp01((fallHeight - h.LAND_MIN_HEIGHT) / span);
}

/**
 * Reação secundária dos braços ao pouso de pulo e ao deslize (mão livre perto do chão com leve tremor de atrito).
 * Zerada em ?reduzir=1 / ?reduzir-efeitos=1.
 */
export function armReactionPose(landImpact, slideBlend, cfg = VIEWMODEL, reduced = false, time = 0, speed = 12) {
  if (reduced) return { left: ZERO_POSE, right: ZERO_POSE };
  const h = cfg.HANDS ?? VIEWMODEL.HANDS;
  const land = clamp01(landImpact);
  const sl = clamp01(slideBlend);
  const spdScale = clamp01(speed / 16);
  const tremX = sl > 0.01 ? Math.sin(time * h.SLIDE_TREMOR_FREQ) * h.SLIDE_TREMOR_AMP * sl * spdScale : 0;
  const tremY = sl > 0.01 ? Math.cos(time * h.SLIDE_TREMOR_FREQ * 1.23) * h.SLIDE_TREMOR_AMP * 0.8 * sl * spdScale : 0;
  return {
    left: {
      x: h.SLIDE_LEFT_X * sl + tremX,
      y: h.LAND_ARM_Y * land + h.SLIDE_LEFT_Y * sl + tremY,
      z: h.LAND_ARM_Z * land + h.SLIDE_LEFT_Z * sl,
      rx: h.LAND_ARM_PITCH * land + (h.SLIDE_LEFT_PITCH ?? 0) * sl,
      ry: (h.SLIDE_LEFT_YAW ?? 0) * sl,
      rz: h.SLIDE_LEFT_ROLL * sl,
    },
    right: {
      x: h.SLIDE_RIGHT_X * sl + tremX * 0.35,
      y: h.LAND_ARM_Y * 0.85 * land + h.SLIDE_RIGHT_Y * sl + tremY * 0.35,
      z: h.LAND_ARM_Z * 0.8 * land,
      rx: h.LAND_ARM_PITCH * 0.85 * land,
      ry: 0,
      rz: h.SLIDE_RIGHT_ROLL * sl,
    },
  };
}

/**
 * Corrida na parede (wall ride): a mão livre do lado da parede toca e desliza na parede com palma aberta,
 * enquanto a arma vai para o outro lado; ao sair ou pular, a mão dá um empurrão curto na parede.
 */
export function wallrunPose(leftWall, rightWall, time = 0, speed = 12, push = null, cfg = VIEWMODEL, reduced = false) {
  const wr = (cfg.HANDS ?? VIEWMODEL.HANDS).WALLRUN;
  const lw = clamp01(leftWall);
  const rw = clamp01(rightWall);
  const hasPush = push && push.t < wr.PUSH_TIME && push.side !== 0;
  if (lw <= 1e-4 && rw <= 1e-4 && !hasPush) {
    return { weapon: ZERO_POSE, left: ZERO_POSE, right: ZERO_POSE };
  }
  const scale = reduced ? 0.35 : 1;
  const osc = reduced ? 0 : Math.sin(time * wr.SLIDE_OSC_FREQ) * wr.SLIDE_OSC_AMP * clamp01(speed / 14);
  let pushL = 0;
  let pushR = 0;
  if (hasPush) {
    const p = Math.sin(Math.PI * clamp01(push.t / wr.PUSH_TIME)) * scale;
    if (push.side < 0) pushL = p;
    else if (push.side > 0) pushR = p;
  }
  return {
    weapon: {
      x: (wr.WEAPON_LEFT_WALL_X * lw + wr.WEAPON_RIGHT_WALL_X * rw) * scale,
      y: (wr.WEAPON_LEFT_WALL_Y * lw + wr.WEAPON_RIGHT_WALL_Y * rw) * scale,
      z: 0,
      rx: 0,
      ry: 0,
      rz: (wr.WEAPON_LEFT_WALL_ROLL * lw + wr.WEAPON_RIGHT_WALL_ROLL * rw) * scale,
    },
    left: {
      x: (wr.LEFT_HAND_X * lw - wr.PUSH_X * pushL) * scale,
      y: (wr.LEFT_HAND_Y * lw + osc * lw) * scale,
      z: (wr.LEFT_HAND_Z * lw + wr.PUSH_Z * pushL) * scale,
      rx: wr.LEFT_HAND_PITCH * lw * scale,
      ry: wr.LEFT_HAND_YAW * lw * scale,
      rz: (wr.LEFT_HAND_ROLL * lw + wr.PUSH_ROLL * pushL) * scale,
    },
    right: {
      x: (wr.RIGHT_HAND_X * rw + wr.PUSH_X * pushR) * scale,
      y: (wr.RIGHT_HAND_Y * rw + osc * rw) * scale,
      z: (wr.RIGHT_HAND_Z * rw + wr.PUSH_Z * pushR) * scale,
      rx: wr.RIGHT_HAND_PITCH * rw * scale,
      ry: wr.RIGHT_HAND_YAW * rw * scale,
      rz: (wr.RIGHT_HAND_ROLL * rw - wr.PUSH_ROLL * pushR) * scale,
    },
  };
}

/**
 * Corrimão (rail grind): mão esquerda desliza sobre o corrimão com leve vibração e arma equilibra do outro lado.
 */
export function railPose(railBlend, time = 0, speed = 12, cfg = VIEWMODEL, reduced = false) {
  const r = (cfg.HANDS ?? VIEWMODEL.HANDS).RAIL;
  const k = clamp01(railBlend);
  if (k <= 1e-4) return { weapon: ZERO_POSE, left: ZERO_POSE };
  const scale = reduced ? 0.35 : 1;
  const vib = reduced ? 0 : Math.sin(time * r.GRIND_FREQ) * r.GRIND_AMP * k * clamp01(speed / 15);
  return {
    weapon: { x: r.WEAPON_X * k * scale, y: r.WEAPON_Y * k * scale + vib * 0.5, z: 0, rx: 0, ry: 0, rz: r.WEAPON_ROLL * k * scale },
    left: {
      x: r.LEFT_X * k * scale + vib,
      y: r.LEFT_Y * k * scale + vib,
      z: r.LEFT_Z * k * scale,
      rx: r.LEFT_PITCH * k * scale,
      ry: r.LEFT_YAW * k * scale,
      rz: r.LEFT_ROLL * k * scale,
    },
  };
}

/**
 * Pulo na parede, pulo duplo e dash: puxada curta dos braços e da arma (0..1).
 */
export function boostPullPose(progress, cfg = VIEWMODEL, reduced = false) {
  if (reduced || !(progress > 0) || progress >= 1) {
    return { weapon: ZERO_POSE, arm: ZERO_POSE };
  }
  const bp = (cfg.HANDS ?? VIEWMODEL.HANDS).BOOST_PULL;
  const k = Math.sin(Math.PI * Math.pow(progress, 0.75));
  return {
    weapon: { x: 0, y: bp.WEAPON_Y * k, z: bp.WEAPON_Z * k, rx: bp.WEAPON_PITCH * k, ry: 0, rz: 0 },
    arm: { x: 0, y: bp.ARM_Y * k, z: bp.ARM_Z * k, rx: bp.ARM_PITCH * k, ry: 0, rz: 0 },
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
/** Só no modo dev: ajuste de enquadramento por cima da configuração (globalThis.__VM_OV), para comparar variações. */
function devOverride(cfg) {
  const ov = import.meta.env?.DEV ? globalThis.__VM_OV : null;
  if (!ov) return cfg;
  const merge = (a, b) => {
    if (!b || typeof b !== 'object' || Array.isArray(b)) return b ?? a;
    const o = { ...a };
    for (const k of Object.keys(b)) o[k] = merge(a?.[k], b[k]);
    return o;
  };
  return merge(cfg, ov);
}

export function createViewmodel(cfgIn = VIEWMODEL) {
  const cfg = devOverride(cfgIn);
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
  let baseLedIntensity = 0.78;
  let baseGlowOpacity = 0.17;

  // Materiais únicos pré-alocados para o neon colorido dos braços/luvas (brilho contido, sem estourar em branco, mantendo o PBR da luva legível).
  const armLedMat = new THREE.MeshStandardMaterial({
    color: 0x006680,
    emissive: 0x00e5ff,
    emissiveIntensity: 0.78,
    roughness: 0.22,
    metalness: 0.12,
    toneMapped: true,
  });
  const armGlowMat = new THREE.MeshBasicMaterial({
    color: 0x00e5ff,
    transparent: true,
    opacity: 0.17,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: true,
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

      // Neon colorido dos braços/luvas acompanha a zona com brilho contido (sem estourar em branco)
      _smoothZone.getHSL(_hsl);
      if (_hsl.s > 0.20) {
        _vividNeon.setHSL(_hsl.h, 0.95, 0.46);
      } else {
        _vividNeon.setHex(0x00d8f0);
      }
      _baseArmColor.copy(_vividNeon);
      baseLedIntensity = 0.72 + 0.16 * zonePower;
      baseGlowOpacity = 0.15 + 0.05 * zonePower;
    } else {
      zoneRimLight.color.setHex(0x9a70ff);
      zoneRimLight.intensity = 0.75;
      zoneBounceLight.intensity = 0;
      _baseArmColor.setHex(0x00d8f0);
      baseLedIntensity = 0.78;
      baseGlowOpacity = 0.17;
    }
  }

  const camera = new THREE.PerspectiveCamera(cfg.FOV, 16 / 9, 0.01, 10);

  const holder = new THREE.Group(); // posição na tela + balanço + coice
  scene.add(holder);
  // Braços com esqueleto (um par para as 4 armas): a mão encaixa nos pontos de pegada da arma.
  const bracos = createBracos(cfg);
  scene.add(bracos.root);
  const materials = createWeaponMaterials();
  const models = {};
  const neons = {};
  const rigs = {};
  for (const id of Object.keys(cfg.COLORS)) {
    const neon = new THREE.MeshStandardMaterial({ color: NEON_BASE, emissive: cfg.COLORS[id], emissiveIntensity: cfg.GLOW_MIN });
    neons[id] = neon;
    models[id] = buildPunkWeapon(id, materials, neon);
    const leftFallback = new THREE.Group();
    leftFallback.name = 'LeftArmPivot';
    const rightFallback = new THREE.Group();
    rightFallback.name = 'RightArmPivot';
    models[id].add(leftFallback, rightFallback);
    rigs[id] = {
      left: leftFallback,
      right: rightFallback,
      leftRestPos: leftFallback.position.clone(),
      leftRestRot: leftFallback.rotation.clone(),
      rightRestPos: rightFallback.position.clone(),
      rightRestRot: rightFallback.rotation.clone(),
    };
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
  let inspectState = null; // { t, cancelling, weight }
  let regripState = null; // { weaponId, t }
  let pendingRegrip = null; // { weaponId, delay }
  let regripShotCount = 0;
  let elapsed = 0;
  let lastRegripAt = -100;
  let phase = 0;
  let amp = 0;
  let slideBlend = 0;
  let airY = 0;
  let airPitch = 0;
  let wasAirborne = false;
  let wasOnGround = true;
  let airPeakY = null;
  let lastFallHeight = 0;
  let lastVelY = 0;
  let landArmImpact = 0;
  let landAnim = null; // { t, strength }
  let wallLeftBlend = 0;
  let wallRightBlend = 0;
  let prevWallSide = 0;
  let wallPush = null; // { side, t }
  let railBlend = 0;
  let boostPull = null; // { t }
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
  const handsCfg = cfg.HANDS ?? VIEWMODEL.HANDS;
  const inspectCfg = cfg.INSPECT ?? VIEWMODEL.INSPECT;

  const _base = new THREE.Vector3();
  const _defaultFraming = Object.freeze({ POS: [cfg.POS_X, cfg.POS_Y, cfg.POS_Z], ROT: [0, cfg.YAW, 0], ESCALA: 1 });
  /** Posição (m), giro (rad: x, y, z) e escala da arma na tela, por arma. */
  function framingOf(id) {
    return cfg.ENQUADRAMENTO?.[id] ?? _defaultFraming;
  }

  function resetArmRig(id) {
    const rig = rigs[id];
    if (!rig) return;
    if (rig.left) {
      rig.left.position.copy(rig.leftRestPos);
      rig.left.rotation.copy(rig.leftRestRot);
    }
    if (rig.right) {
      rig.right.position.copy(rig.rightRestPos);
      rig.right.rotation.copy(rig.rightRestRot);
    }
  }

  function applyArmRig(id, lx, ly, lz, lrx, lry, lrz, rx, ry, rz, rrx, rry, rrz) {
    const rig = rigs[id];
    if (!rig) return;
    if (rig.left) {
      rig.left.position.set(rig.leftRestPos.x + lx, rig.leftRestPos.y + ly, rig.leftRestPos.z + lz);
      rig.left.rotation.set(rig.leftRestRot.x + lrx, rig.leftRestRot.y + lry, rig.leftRestRot.z + lrz);
    }
    if (rig.right) {
      rig.right.position.set(rig.rightRestPos.x + rx, rig.rightRestPos.y + ry, rig.rightRestPos.z + rz);
      rig.right.rotation.set(rig.rightRestRot.x + rrx, rig.rightRestRot.y + rry, rig.rightRestRot.z + rrz);
    }
  }

  function cancelInspect() {
    if (inspectState) inspectState.cancelling = true;
  }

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
      const hex = cfg.COLORS[shown ?? current] ?? 0x00d8f0;
      _weaponColor.setHex(hex);
      _pulseColor.lerp(_weaponColor, hpCfg.WEAPON_TINT * k);
      if (hpCfg.HOT_WHITE > 0) _pulseColor.lerp(_whiteColor, hpCfg.HOT_WHITE * k);
    }
    armLedMat.emissive.copy(_pulseColor);
    armLedMat.color.copy(_pulseColor).multiplyScalar(0.38);
    const ledRatio = Math.min(0.3, (hpCfg.MAX_LED_RATIO ?? 0.28) * k);
    armLedMat.emissiveIntensity = baseLedIntensity * (1 + ledRatio);
    armGlowMat.color.copy(_pulseColor);
    armGlowMat.opacity = Math.min(hpCfg.GLOW_MAX_OPACITY, baseGlowOpacity + hpCfg.GLOW_BOOST * k);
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
    const leftPivot = gltfScene.getObjectByName('LeftArmPivot') ?? null;
    const rightPivot = gltfScene.getObjectByName('RightArmPivot') ?? null;
    // Os braços antigos embutidos na arma dão lugar aos braços com esqueleto (bracos.js); os nós ficam como pontos de pegada.
    for (const pv of [leftPivot, rightPivot]) {
      if (!pv) continue;
      for (const ch of pv.children) ch.visible = false;
    }
    rigs[id] = {
      left: leftPivot,
      right: rightPivot,
      leftRestPos: leftPivot ? leftPivot.position.clone() : new THREE.Vector3(),
      leftRestRot: leftPivot ? leftPivot.rotation.clone() : new THREE.Euler(),
      rightRestPos: rightPivot ? rightPivot.position.clone() : new THREE.Vector3(),
      rightRestRot: rightPivot ? rightPivot.rotation.clone() : new THREE.Euler(),
    };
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
    /** true durante a animação de troca de arma (~0,30 s). */
    get switching() {
      return switchState !== null;
    },
    /** true enquanto a inspeção da arma (tecla F, ~2 s) está ativa. */
    get inspecting() {
      return inspectState !== null && !inspectState.cancelling;
    },
    /** true durante o ajuste raro de pegada depois de uma rajada ou tiro pesado. */
    get regripping() {
      return regripState !== null;
    },
    /** Referência ao rig das mãos (LeftArmPivot / RightArmPivot) de uma arma. */
    armRig(id = shown ?? current) {
      return rigs[id] ?? null;
    },
    /** Braços com esqueleto (bracos.js). */
    bracos,
    /** Última altura de queda medida no pouso (m, só leitura visual). */
    get lastFallHeight() {
      return lastFallHeight;
    },
    /** Lado da parede no wallrun atual (-1 esquerda, +1 direita, 0 fora da parede). */
    get wallSide() {
      return prevWallSide;
    },
    /** Inicia a inspeção visual da arma (tecla F, ~2 s). Ignora se estiver trocando ou atirando. */
    triggerInspect() {
      if (switchState || recoil || !current) return false;
      regripState = null;
      pendingRegrip = null;
      inspectState = { t: 0, cancelling: false, weight: 1 };
      return true;
    },
    cancelInspect,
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
      if (e && (e.type === 'wallJump' || e.type === 'wallrunJump' || e.type === 'doubleJump' || e.type === 'dash' || e.type === 'pad')) {
        boostPull = { t: 0 };
        cancelInspect();
        if ((e.type === 'wallJump' || e.type === 'wallrunJump') && prevWallSide !== 0) {
          wallPush = { side: prevWallSide, t: 0 };
        }
      }
      const kind = recoilKind(e);
      if (kind && cfg.RECOIL[kind]) {
        recoil = { kind, t: 0 };
        handPulse = { kind, t: 0 };
        cancelInspect();
        regripState = null;
        // Conta rajadas/tiros pesados (no Rifle só o 1º tiro da rajada conta) para o ajuste raro de pegada.
        if (e.burstIndex === undefined || e.burstIndex === 1) {
          regripShotCount++;
          const rg = handsCfg.REGRIP;
          if (regripShotCount % rg.EVERY_N_SHOTS === 0 && elapsed - lastRegripAt >= rg.MIN_COOLDOWN) {
            pendingRegrip = { weaponId: kind === 'discharge' ? (current ?? 'rifle') : kind, delay: rg.DELAY_AFTER_SHOT };
          } else {
            pendingRegrip = null;
          }
        } else if (pendingRegrip) {
          // Rajada ainda em curso: adia o início do ajuste para depois do último tiro da rajada.
          pendingRegrip.delay = handsCfg.REGRIP.DELAY_AFTER_SHOT;
        }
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
      onGround = walking || state === 'slide' || state === 'crouch',
      wallSide = 0,
      playerY = null,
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
      elapsed += step;

      // Troca de arma: na primeira abertura equipa direto; depois anima guardar/sacar em ~0,30 s.
      if (weaponId !== current) {
        if (current === null) {
          setVisibleWeapon(weaponId);
          current = weaponId;
          switchState = null;
        } else {
          current = weaponId;
          recoil = null;
          regripState = null;
          pendingRegrip = null;
          inspectState = null;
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

      // Avança a troca de arma e troca o modelo visível no ponto mais baixo (fim do guardar).
      let swPose = { y: 0, z: 0, pitch: 0, roll: 0, phase: 'idle' };
      let swHands = { left: ZERO_POSE, right: ZERO_POSE };
      if (switchState) {
        const stowTime = swCfg.TIME * swCfg.STOW_RATIO;
        switchState.t += step;
        if (switchState.t >= stowTime && shown !== switchState.to) {
          resetArmRig(shown);
          setVisibleWeapon(switchState.to);
        }
        const swProg = switchState.t / swCfg.TIME;
        swPose = switchPose(swProg, cfg, isReduced);
        swHands = switchHandPoses(swProg, cfg, isReduced);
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

      // Movimento forte cancela a inspeção (tecla F) suavemente.
      const strongMove =
        speed > inspectCfg.CANCEL_SPEED ||
        state === 'slide' ||
        state === 'dash' ||
        state === 'wallrun' ||
        velY > inspectCfg.CANCEL_VEL_Y;
      if (strongMove && inspectState && !inspectState.cancelling) {
        inspectState.cancelling = true;
      }

      let insPose = { weapon: ZERO_POSE, left: ZERO_POSE, right: ZERO_POSE };
      let insWeight = 0;
      if (inspectState) {
        if (inspectState.cancelling) {
          inspectState.weight *= Math.exp(-inspectCfg.BLEND_OUT_RATE * step);
          if (inspectState.weight < 0.01) {
            inspectState = null;
          } else {
            insPose = inspectPose(inspectState.t / inspectCfg.TIME, cfg, isReduced);
            insWeight = inspectState.weight;
          }
        } else {
          inspectState.t += step;
          if (inspectState.t >= inspectCfg.TIME) {
            inspectState = null;
          } else {
            insPose = inspectPose(inspectState.t / inspectCfg.TIME, cfg, isReduced);
            insWeight = inspectState.weight;
          }
        }
      }

      // Pequeno ajuste raro de pegada depois de uma rajada ou disparo pesado.
      let startedRegrip = false;
      if (pendingRegrip && !recoil && !switchState && !inspectState) {
        pendingRegrip.delay -= step;
        if (pendingRegrip.delay <= 0) {
          regripState = { weaponId: pendingRegrip.weaponId, t: 0 };
          pendingRegrip = null;
          lastRegripAt = elapsed;
          startedRegrip = true;
        }
      }
      let rgPose = { left: ZERO_POSE, right: ZERO_POSE, weaponRoll: 0 };
      if (regripState) {
        if (!startedRegrip) regripState.t += step;
        const rgTime = handsCfg.REGRIP.TIME;
        if (regripState.t >= rgTime) {
          regripState = null;
        } else {
          rgPose = regripPose(regripState.t / rgTime, regripState.weaponId, cfg, isReduced);
        }
      }

      // Balanço ao andar/correr, deslize, parede, corrimão, pulos, pouso proporcional e inércia ao mirar.
      let bob = { x: 0, y: 0 };
      let bobRoll = 0;
      let effectiveLandDip = 0;
      let landWeaponY = 0;
      let landWeaponPitch = 0;
      const airborne = !onGround && state !== 'slide' && state !== 'crouch' && state !== 'rail';
      const activeWallSide = state === 'wallrun' ? (wallSide > 0 ? 1 : wallSide < 0 ? -1 : 0) : 0;

      // Medição de altura da queda para amortecimento proporcional ao pousar (somente leitura visual).
      if (playerY !== null && Number.isFinite(playerY)) {
        if (!onGround && state !== 'rail') {
          airPeakY = airPeakY === null ? playerY : Math.max(airPeakY, playerY);
        } else if (!wasOnGround && onGround && airPeakY !== null) {
          lastFallHeight = Math.max(0, airPeakY - playerY);
          const strength = landingCushionForHeight(lastFallHeight, cfg);
          if (strength > 0) {
            landAnim = { t: 0, strength };
            landArmImpact = Math.max(landArmImpact, strength);
          }
          airPeakY = null;
        } else if (onGround) {
          airPeakY = null;
        }
      }

      // Detecta saída da corrida na parede para disparar empurrão da mão na parede.
      if (prevWallSide !== 0 && activeWallSide === 0 && !wallPush) {
        wallPush = { side: prevWallSide, t: 0 };
      }
      prevWallSide = activeWallSide;

      // Avança impulsos curtos (empurrão da parede, puxada de pulo duplo/dash, amortecimento do pouso).
      if (wallPush) {
        wallPush.t += step;
        if (wallPush.t >= handsCfg.WALLRUN.PUSH_TIME) wallPush = null;
      }
      let bpPose = { weapon: ZERO_POSE, arm: ZERO_POSE };
      if (boostPull) {
        boostPull.t += step;
        if (boostPull.t >= handsCfg.BOOST_PULL.TIME) {
          boostPull = null;
        } else {
          bpPose = boostPullPose(boostPull.t / handsCfg.BOOST_PULL.TIME, cfg, isReduced);
        }
      }
      let landAnimK = 0;
      if (landAnim) {
        landAnim.t += step;
        if (landAnim.t >= handsCfg.LAND_DURATION) {
          landAnim = null;
        } else if (!isReduced) {
          const u = landAnim.t / handsCfg.LAND_DURATION;
          landAnimK = Math.sin(Math.PI * Math.pow(u, 0.72)) * landAnim.strength;
          landWeaponY = handsCfg.LAND_WEAPON_Y * landAnimK;
          landWeaponPitch = handsCfg.LAND_WEAPON_PITCH * landAnimK;
        }
      }

      // Misturas suaves de parede e corrimão.
      const wrAlpha = 1 - Math.exp(-handsCfg.WALLRUN.SMOOTH_RATE * step);
      const wlTarget = activeWallSide < 0 ? 1 : 0;
      const wrTarget = activeWallSide > 0 ? 1 : 0;
      wallLeftBlend += (wlTarget - wallLeftBlend) * wrAlpha;
      wallRightBlend += (wrTarget - wallRightBlend) * wrAlpha;
      if (Math.abs(wlTarget - wallLeftBlend) < 1e-4) wallLeftBlend = wlTarget;
      if (Math.abs(wrTarget - wallRightBlend) < 1e-4) wallRightBlend = wrTarget;

      const railAlpha = 1 - Math.exp(-handsCfg.RAIL.SMOOTH_RATE * step);
      const railTarget = state === 'rail' ? 1 : 0;
      railBlend += (railTarget - railBlend) * railAlpha;
      if (Math.abs(railTarget - railBlend) < 1e-4) railBlend = railTarget;

      if (isReduced) {
        amp = 0;
        slideBlend = 0;
        airY = 0;
        airPitch = 0;
        landArmImpact = 0;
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

        const airYTarget = airborne ? clamp(-velY * mvCfg.AIR_Y_SCALE, -mvCfg.AIR_Y_MAX, mvCfg.AIR_Y_MAX) : 0;
        const airPitchTarget = airborne ? clamp(-velY * mvCfg.AIR_PITCH_SCALE, -mvCfg.AIR_PITCH_MAX, mvCfg.AIR_PITCH_MAX) : 0;
        airY += (airYTarget - airY) * moveAlpha;
        airPitch += (airPitchTarget - airPitch) * moveAlpha;
        if (Math.abs(airY) < 1e-5 && airYTarget === 0) airY = 0;
        if (Math.abs(airPitch) < 1e-5 && airPitchTarget === 0) airPitch = 0;

        // Reação secundária do braço ao pouso (acompanha altura da queda, landDip e pequenos pulos).
        if (wasAirborne && !airborne && lastVelY < -2.2 && !landAnim) {
          landArmImpact = Math.max(landArmImpact, clamp01(-lastVelY / 11));
        }
        const landFromCamera = landDip > 0 ? clamp01(landDip / 0.14) : 0;
        const landTarget = Math.max(landFromCamera, landAnimK);
        if (landTarget > landArmImpact) {
          landArmImpact = landTarget;
        } else {
          landArmImpact *= Math.exp(-handsCfg.LAND_SMOOTH_RATE * step);
          if (landArmImpact < 1e-4) landArmImpact = 0;
        }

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
      wasAirborne = airborne;
      wasOnGround = !!onGround;
      lastVelY = velY;

      const wrPose = wallrunPose(wallLeftBlend, wallRightBlend, elapsed, speed, wallPush, cfg, isReduced);
      const rlPose = railPose(railBlend, elapsed, speed, cfg, isReduced);

      // Coice: recua, sobe a ponta e dá leve giro lateral, depois volta suave.
      let back = 0;
      let lift = 0;
      let recoilRoll = 0;
      let recoilDrop = 0;
      let recoilK = 0;
      let recoilWeapon = activeId;
      if (recoil) {
        const r = cfg.RECOIL[recoil.kind];
        recoilWeapon = recoil.kind;
        recoilK = recoilAmount(recoil.t, r.TIME, cfg.RECOIL_PEAK);
        back = r.BACK * recoilK;
        lift = r.LIFT * recoilK * (isReduced ? 0.65 : 1);
        recoilRoll = (r.ROLL ?? 0) * recoilK * (isReduced ? 0.35 : 1);
        recoilDrop = (r.DROP ?? 0) * recoilK * (isReduced ? 0.5 : 1);
        recoil.t += step;
        if (recoil.t >= r.TIME) recoil = null;
      }

      // Enquadramento de cada arma (posição, giro e escala próprios; o padrão é POS_*/YAW).
      const fr = framingOf(activeId);
      for (const [id, m] of Object.entries(models)) m.scale.setScalar(id === activeId ? fr.ESCALA : 1);
      const posX = fr.POS[0] + bob.x + mvCfg.SLIDE_X * slideBlend + swayX + insPose.weapon.x * insWeight + wrPose.weapon.x + rlPose.weapon.x;
      const posY = fr.POS[1] + bob.y + mvCfg.SLIDE_Y * slideBlend + airY - effectiveLandDip + landWeaponY - recoilDrop + swayY + swPose.y + insPose.weapon.y * insWeight + wrPose.weapon.y + rlPose.weapon.y + bpPose.weapon.y;
      const posZ = fr.POS[2] + back + swPose.z + insPose.weapon.z * insWeight + bpPose.weapon.z;
      const rotX = fr.ROT[0] + lift + airPitch + landWeaponPitch + swayPitch + swPose.pitch + insPose.weapon.rx * insWeight + bpPose.weapon.rx;
      const rotY = fr.ROT[1] + swayYaw + insPose.weapon.ry * insWeight;
      const rotZ = fr.ROT[2] + bobRoll + mvCfg.SLIDE_ROLL * slideBlend + swayRoll + recoilRoll + swPose.roll + rgPose.weaponRoll + insPose.weapon.rz * insWeight + wrPose.weapon.rz + rlPose.weapon.rz;

      holder.position.set(posX, posY, posZ);
      holder.rotation.set(rotX, rotY, rotZ);

      // Articulação independente das mãos (sacar/guardar + apoio no recuo + ajuste raro + inspeção + deslize/parede/corrimão/pulos/pouso).
      const supRec = supportHandRecoilPose(recoilK, recoilWeapon, cfg, isReduced);
      const react = armReactionPose(landArmImpact, slideBlend, cfg, isReduced, elapsed, speed);
      const lx = swHands.left.x + supRec.x + rgPose.left.x + insPose.left.x * insWeight + react.left.x + wrPose.left.x + rlPose.left.x;
      const ly = swHands.left.y + supRec.y + rgPose.left.y + insPose.left.y * insWeight + react.left.y + wrPose.left.y + rlPose.left.y + bpPose.arm.y;
      const lz = swHands.left.z + supRec.z + rgPose.left.z + insPose.left.z * insWeight + react.left.z + wrPose.left.z + rlPose.left.z + bpPose.arm.z;
      const lrx = swHands.left.rx + supRec.rx + rgPose.left.rx + insPose.left.rx * insWeight + react.left.rx + wrPose.left.rx + rlPose.left.rx + bpPose.arm.rx;
      const lry = swHands.left.ry + supRec.ry + rgPose.left.ry + insPose.left.ry * insWeight + react.left.ry + wrPose.left.ry + rlPose.left.ry;
      const lrz = swHands.left.rz + supRec.rz + rgPose.left.rz + insPose.left.rz * insWeight + react.left.rz + wrPose.left.rz + rlPose.left.rz;
      const rx = swHands.right.x + rgPose.right.x + insPose.right.x * insWeight + react.right.x + wrPose.right.x;
      const ry = swHands.right.y + rgPose.right.y + insPose.right.y * insWeight + react.right.y + wrPose.right.y + bpPose.arm.y;
      const rz = swHands.right.z + rgPose.right.z + insPose.right.z * insWeight + react.right.z + wrPose.right.z + bpPose.arm.z;
      const rrx = swHands.right.rx + rgPose.right.rx + insPose.right.rx * insWeight + react.right.rx + wrPose.right.rx + bpPose.arm.rx;
      const rry = swHands.right.ry + rgPose.right.ry + insPose.right.ry * insWeight + react.right.ry + wrPose.right.ry;
      const rrz = swHands.right.rz + rgPose.right.rz + insPose.right.rz * insWeight + react.right.rz + wrPose.right.rz;
      applyArmRig(activeId, lx, ly, lz, lrx, lry, lrz, rx, ry, rz, rrx, rry, rrz);
      holder.updateMatrixWorld(true);
      _base.set(fr.POS[0], fr.POS[1], fr.POS[2]);
      bracos.update(rigs[activeId], activeId, holder, null, _base);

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
          const ts = framingOf(current ?? flashState.kind).ESCALA;
          muzzleFlashGroup.position.set(tip[0] * ts, tip[1] * ts, tip[2] * ts);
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
      const prevArms = bracos.root.visible;
      bracos.root.visible = bracos.ready;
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
      bracos.root.visible = prevArms;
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
        ).concat(
          loader
            .loadAsync((cfg.BRACOS ?? VIEWMODEL.BRACOS).URL)
            .then((gltf) => {
              if (getArtQuality() === 'baixa') limitarTexturas(gltf.scene);
              bracos.attach(gltf.scene, armLedMat);
            })
            .catch((err) => console.warn('LUZ NEGRA: falha ao carregar os braços:', err)),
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
