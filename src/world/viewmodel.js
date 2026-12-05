// Arma na tela (F2-10): um modelo simples por arma no canto inferior direito, coice ao atirar,
// brilho neon pela Carga e balanço leve ao andar e ao pousar. Só imagem: não muda o tiro.
// A arma tem cena e câmera próprias, desenhadas por cima do jogo (não entra nas paredes
// e não estica quando o campo de visão abre com a velocidade).
import * as THREE from 'three';
import { VIEWMODEL } from '../config/camera.js';
import { createWeaponMaterials, buildPunkWeapon } from './weaponModels.js';
import { createWeaponEnvMap } from './weaponMaterials.js';

const clamp01 = (v) => Math.min(1, Math.max(0, v));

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

/**
 * Cria a arma na tela. Uso: onEvent(e) para cada evento do jogo (coice),
 * update(estado) a cada quadro e render(renderer) depois de desenhar o jogo.
 */
export function createViewmodel(cfg = VIEWMODEL) {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xf6f2ff, 0x3b3552, 1.55));
  const keyLight = new THREE.DirectionalLight(0xfff5e4, 1.35);
  keyLight.position.set(1.2, 2.2, 2.0);
  scene.add(keyLight);
  // Luz de contorno roxa UV vinda da esquerda para destacar metal, adesivos, rebites e fita.
  const rimLight = new THREE.DirectionalLight(0x9a70ff, 1.0);
  rimLight.position.set(-2.2, 0.9, 1.4);
  scene.add(rimLight);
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

  let current = null;
  let recoil = null; // { kind, t }
  let phase = 0;
  let amp = 0;

  return {
    scene,
    camera,
    models,
    get current() {
      return current;
    },
    /** Força do coice agora (0 a 1). */
    get recoil() {
      return recoil ? recoilAmount(recoil.t, cfg.RECOIL[recoil.kind].TIME, cfg.RECOIL_PEAK) : 0;
    },
    onEvent(e) {
      const kind = recoilKind(e);
      if (kind && cfg.RECOIL[kind]) recoil = { kind, t: 0 };
    },
    /** Estado do quadro: arma, Carga, velocidade, se anda no chão, afundamento ao pousar e tela. */
    update({ weaponId, charge = 0, chargeMax = 100, speed = 0, walking = false, landDip = 0, dt = 0, aspect }) {
      if (weaponId !== current) {
        if (models[current]) models[current].visible = false;
        if (models[weaponId]) models[weaponId].visible = true;
        current = weaponId;
      }
      const neon = neons[weaponId];
      if (neon) neon.emissiveIntensity = glowForCharge(charge, chargeMax, cfg);
      const step = Math.max(0, dt);
      if (aspect && Math.abs(camera.aspect - aspect) > 1e-6) {
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
      }
      // Balanço só andando no chão; some suave ao parar, pular ou deslizar.
      const ampTarget = walking ? clamp01(speed / cfg.BOB_FULL_SPEED) : 0;
      amp += (ampTarget - amp) * (1 - Math.exp(-cfg.BOB_SMOOTH_RATE * step));
      if (walking) phase += speed * step * cfg.BOB_FREQ * Math.PI;
      const bob = bobOffset(phase, amp, cfg);
      // Coice: recua e a ponta sobe, depois volta.
      let back = 0;
      let lift = 0;
      if (recoil) {
        const r = cfg.RECOIL[recoil.kind];
        const k = recoilAmount(recoil.t, r.TIME, cfg.RECOIL_PEAK);
        back = r.BACK * k;
        lift = r.LIFT * k;
        recoil.t += step;
        if (recoil.t >= r.TIME) recoil = null;
      }
      holder.position.set(cfg.POS_X + bob.x, cfg.POS_Y + bob.y - landDip * cfg.LAND_FACTOR, cfg.POS_Z + back);
      holder.rotation.set(lift, cfg.YAW, 0);
    },
    /** Prepara o desenho de todas as armas antes do jogo começar (sem travada na primeira troca). */
    warmup(renderer) {
      if (!scene.environment) {
        const envMap = createWeaponEnvMap(renderer);
        if (envMap) {
          scene.environment = envMap;
          scene.environmentIntensity = 0.9;
        }
      }
      const prev = {};
      for (const [id, m] of Object.entries(models)) {
        prev[id] = m.visible;
        m.visible = true;
      }
      renderer.compile(scene, camera);
      for (const [id, m] of Object.entries(models)) m.visible = prev[id];
    },
    /** Desenha a arma por cima do jogo (depois de renderer.render do jogo). */
    render(renderer) {
      if (!models[current]) return;
      const auto = renderer.autoClear;
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(scene, camera);
      renderer.autoClear = auto;
    },
  };
}
