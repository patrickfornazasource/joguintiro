// Arma na tela (F2-10): um modelo simples por arma no canto inferior direito, coice ao atirar,
// brilho neon pela Carga e balanço leve ao andar e ao pousar. Só imagem: não muda o tiro.
// A arma tem cena e câmera próprias, desenhadas por cima do jogo (não entra nas paredes
// e não estica quando o campo de visão abre com a velocidade).
import * as THREE from 'three';
import { VIEWMODEL } from '../config/camera.js';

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

// --- Modelos (formas simples, a arte final é da Fase 5) ---

const BODY_COLOR = 0x26262e;
const NEON_BASE = 0x111111; // cor do neon apagado (Carga 0)

function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}

// Cilindro deitado ao longo do cano (eixo z).
function tube(r, len, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 16), mat);
  m.rotation.x = Math.PI / 2;
  m.position.set(x, y, z);
  return m;
}

function buildModel(id, body, neon) {
  const g = new THREE.Group();
  g.name = id;
  if (id === 'rifle') {
    g.add(box(0.07, 0.09, 0.36, body));
    g.add(tube(0.016, 0.2, body, 0, 0.01, -0.27));
    g.add(box(0.05, 0.12, 0.06, body, 0, -0.09, 0.08)); // cabo
    g.add(box(0.074, 0.015, 0.3, neon, 0, 0.03, -0.01)); // faixa neon
  } else if (id === 'spray') {
    g.add(box(0.11, 0.1, 0.26, body));
    g.add(tube(0.032, 0.1, body, 0, 0, -0.18));
    g.add(box(0.06, 0.12, 0.06, body, 0, -0.1, 0.06));
    g.add(tube(0.036, 0.02, neon, 0, 0, -0.22)); // anel neon na boca
    g.add(box(0.114, 0.02, 0.2, neon, 0, 0.035, 0));
  } else if (id === 'can') {
    g.add(tube(0.05, 0.4, body, 0, 0, -0.05));
    g.add(box(0.05, 0.12, 0.06, body, 0, -0.1, 0.06));
    g.add(tube(0.054, 0.025, neon, 0, 0, -0.2)); // anéis neon
    g.add(tube(0.054, 0.025, neon, 0, 0, 0.05));
  } else if (id === 'sniper') {
    g.add(box(0.06, 0.08, 0.46, body));
    g.add(tube(0.013, 0.24, body, 0, 0.01, -0.35));
    g.add(tube(0.025, 0.16, body, 0, 0.075, -0.02)); // luneta
    g.add(box(0.05, 0.12, 0.06, body, 0, -0.09, 0.1));
    g.add(box(0.064, 0.012, 0.4, neon, 0, 0.025, -0.02));
  }
  return g;
}

/**
 * Cria a arma na tela. Uso: onEvent(e) para cada evento do jogo (coice),
 * update(estado) a cada quadro e render(renderer) depois de desenhar o jogo.
 */
export function createViewmodel(cfg = VIEWMODEL) {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x333344, 1.2));
  const light = new THREE.DirectionalLight(0xffffff, 1.2);
  light.position.set(1, 2, 1);
  scene.add(light);
  const camera = new THREE.PerspectiveCamera(cfg.FOV, 16 / 9, 0.01, 10);

  const holder = new THREE.Group(); // posição na tela + balanço + coice
  scene.add(holder);
  const body = new THREE.MeshStandardMaterial({ color: BODY_COLOR, metalness: 0.3, roughness: 0.6 });
  const models = {};
  const neons = {};
  for (const id of Object.keys(cfg.COLORS)) {
    const neon = new THREE.MeshStandardMaterial({ color: NEON_BASE, emissive: cfg.COLORS[id], emissiveIntensity: cfg.GLOW_MIN });
    neons[id] = neon;
    models[id] = buildModel(id, body, neon);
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
      renderer.compile(scene, camera);
    },
    /**
     * Deixa a arma pronta para o quadro. Quem desenha é o pós-processamento (F5-01/F5-10,
     * src/world/posProcessamento.js): a arma num passe próprio, por cima da cena e das linhas de
     * velocidade, e com o brilho neon junto com o resto.
     */
    render() {
      scene.visible = !!models[current];
    },
  };
}
