// Animações de movimento em primeira pessoa (arma e mãos): corrida na parede com a palma na
// superfície real, deslize com a mão livre de apoio, pouso com mola e puxada curta no pulo e no dash.
// Só lê o estado do cliente (não mexe na física, na câmera do jogo nem nos tempos). Tudo com molas
// (posição + velocidade), então não há salto de pose. Nada é alocado por quadro.
import * as THREE from 'three';
import { VIEWMODEL } from '../config/camera.js';
import { rayBox } from '../../shared/combat/hitscan.js';
import { isSolid } from '../../shared/physics/collide.js';

const clamp01 = (v) => Math.min(1, Math.max(0, v));

/**
 * Mola amortecida (semi-implícita, estável com quadros longos): `freq` em Hz, `zeta` 1 = sem
 * passar do ponto, < 1 = passa um pouco e volta. Impulsos somam velocidade.
 */
export function springStep(s, target, freq, zeta, dt) {
  const w = 2 * Math.PI * freq;
  let left = Math.min(dt, 0.1);
  while (left > 1e-6) {
    const h = Math.min(left, 1 / 120);
    s.v += (w * w * (target - s.p) - 2 * zeta * w * s.v) * h;
    s.p += s.v * h;
    left -= h;
  }
  return s.p;
}

const mkSpring = () => ({ p: 0, v: 0 });
const WEAPON_KEYS = ['x', 'y', 'z', 'rx', 'ry', 'rz'];

/** Ponto e normal da parede ao lado (raio horizontal contra as caixas sólidas do mapa), ou null. */
export function wallContact(origin, dir, boxes, maxDist, out) {
  let best = maxDist;
  let hit = null;
  for (const b of boxes ?? []) {
    if (!isSolid(b)) continue;
    const t = rayBox(origin, dir, b, best);
    if (t !== null && t < best && t > 1e-4) {
      best = t;
      hit = b;
    }
  }
  if (!hit) return null;
  out.point.set(origin.x + dir.x * best, origin.y + dir.y * best, origin.z + dir.z * best);
  out.normal.set(-dir.x, -dir.y, -dir.z);
  // Normal da face atingida da caixa (eixo com a menor distância até a face).
  const p = out.point;
  const faces = [
    [Math.abs(p.x - hit.min.x), -1, 0, 0],
    [Math.abs(p.x - hit.max.x), 1, 0, 0],
    [Math.abs(p.z - hit.min.z), 0, 0, -1],
    [Math.abs(p.z - hit.max.z), 0, 0, 1],
  ];
  let f = faces[0];
  for (const c of faces) if (c[0] < f[0]) f = c;
  out.normal.set(f[1], f[2], f[3]);
  out.dist = best;
  return out;
}

export function createMovimentoFp(cfg = VIEWMODEL) {
  const mc = cfg.MOVIMENTO_FP ?? VIEWMODEL.MOVIMENTO_FP;
  const weapon = {};
  for (const k of WEAPON_KEYS) weapon[k] = mkSpring();
  const out = {
    weapon: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
    overrides: {
      left: { weight: 0, pos: new THREE.Vector3(), quat: new THREE.Quaternion(), pole: new THREE.Vector3(), shoulder: new THREE.Vector3(), curl: null },
      right: { weight: 0, pos: new THREE.Vector3(), quat: new THREE.Quaternion(), pole: new THREE.Vector3(), shoulder: new THREE.Vector3(), curl: null },
    },
  };
  const hands = {
    left: { w: mkSpring(), mode: null },
    right: { w: mkSpring(), mode: null },
  };
  // Contato com a parede (mundo) e empurrão no pulo.
  const contact = { point: new THREE.Vector3(), normal: new THREE.Vector3(), dist: 0 };
  const plant = { active: false, side: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };
  let push = null; // { t, side }
  let fireHold = 0; // s: mão da parede volta à arma ao atirar
  let slideT = 0;
  let wallT = 0;
  let wasGround = true;
  let peakY = null;
  let elapsed = 0;

  const _o = new THREE.Vector3();
  const _d = new THREE.Vector3();
  const _fwd = new THREE.Vector3();
  const _up = new THREE.Vector3();
  const _n = new THREE.Vector3();
  const _f = new THREE.Vector3();
  const _x = new THREE.Vector3();
  const _m = new THREE.Matrix4();
  const _qi = new THREE.Quaternion();
  const _p = new THREE.Vector3();
  const _inv = new THREE.Matrix4();

  /** Ponto do mundo no espaço da câmera da arma, no mesmo lugar da tela (corrige a diferença de FOV). */
  function worldToVm(worldCamera, p, outV) {
    // Inversa do quadro atual (a matrixWorldInverse da câmera só é atualizada ao desenhar).
    outV.copy(p).applyMatrix4(_inv.copy(worldCamera.matrixWorld).invert());
    const k = Math.tan(THREE.MathUtils.degToRad(cfg.FOV) / 2) / Math.tan(THREE.MathUtils.degToRad(worldCamera.fov ?? cfg.FOV) / 2);
    outV.x *= k;
    outV.y *= k;
    return outV;
  }

  function dirToVm(worldCamera, d, outV) {
    worldCamera.getWorldQuaternion(_qi).invert();
    return outV.copy(d).applyQuaternion(_qi);
  }

  /** Orientação da mão: dorso para `back`, dedos para `fingers` (espaço da câmera da arma). */
  function handQuat(back, fingers, outQ) {
    _n.copy(back).normalize();
    _f.copy(fingers).addScaledVector(_n, -fingers.dot(_n)).normalize();
    const z = _f.negate();
    _x.crossVectors(_n, z);
    _m.makeBasis(_x, _n, z);
    return outQ.setFromRotationMatrix(_m);
  }

  /** Origem do raio da palma: abaixo/acima do olho e um pouco à frente, no lado `side`. */
  function rayOrigin(worldCamera, side, outV) {
    worldCamera.getWorldPosition(outV);
    worldCamera.getWorldDirection(_fwd);
    _fwd.y = 0;
    if (_fwd.lengthSq() < 1e-6) _fwd.set(0, 0, -1);
    _fwd.normalize();
    const ray = side < 0 ? mc.WALL_RAY_L : mc.WALL_RAY_R;
    outV.y += ray[0];
    return outV.addScaledVector(_fwd, ray[1]);
  }

  // Impulsos entram em ~IMPULSE_TIME s (não num quadro só): a puxada começa na hora, sem tranco.
  const pendingKick = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 };
  function impulse(k, v) {
    pendingKick[k] += v * (mc.IMPULSE_GAIN ?? 1);
  }

  return {
    out,
    /** Lado da palma plantada na parede agora (-1 esquerda, +1 direita, 0 nenhuma). */
    get plantedSide() {
      return plant.active ? plant.side : 0;
    },
    /** Eventos do jogo: pulo, pulo duplo, pulo na parede, dash e tiro. */
    onEvent(e, reduced = false) {
      if (!e) return;
      const s = reduced ? 0 : 1; // ?reduzir=1: sem puxadas (a arma fica parada)
      if (e.type === 'jump' || e.type === 'doubleJump' || e.type === 'pad') {
        impulse('y', -mc.JUMP_KICK_Y * s);
        impulse('z', mc.JUMP_KICK_Z * s);
        impulse('rx', mc.JUMP_KICK_PITCH * s);
      } else if (e.type === 'wallJump' || e.type === 'wallrunJump') {
        impulse('y', -mc.JUMP_KICK_Y * s);
        impulse('rx', mc.JUMP_KICK_PITCH * s);
        if (plant.active) {
          push = { t: 0, side: plant.side };
          // A palma empurra a parede: a arma é jogada para o lado de fora.
          impulse('x', -plant.side * mc.WALLJUMP_KICK_X * s);
          impulse('rz', plant.side * mc.WALLJUMP_KICK_ROLL * s);
        }
      } else if (e.type === 'dash') {
        const dx = e.camX ?? 0; // direção do dash no espaço da câmera (lado), preenchida por quem chama
        impulse('x', -mc.DASH_KICK_X * dx * s);
        impulse('z', mc.DASH_KICK_Z * s);
        impulse('rz', mc.DASH_KICK_ROLL * dx * s);
      } else if (e.type === 'shot' || e.type === 'canThrow' || e.type === 'discharge') {
        fireHold = mc.FIRE_REGRIP_TIME;
      }
    },
    /**
     * Um quadro. `wallSide` (-1/+1/0) e `wallNormal` vêm da corrida na parede; `mapBoxes` são as
     * caixas do mapa (raio da palma); `worldCamera` é a câmera do jogo.
     */
    update({ dt = 0, state = 'ground', onGround = true, speed = 0, playerY = null, wallSide = 0, wallNormal = null, mapBoxes = null, worldCamera = null, reduced = false }) {
      const step = Math.max(0, Math.min(dt, 0.1));
      elapsed += step;
      const spd = clamp01(speed / 16);
      fireHold = Math.max(0, fireHold - step);

      // Pouso: mergulho proporcional à altura da queda, com mola que passa um pouco e volta.
      if (playerY !== null && Number.isFinite(playerY)) {
        if (!onGround && state !== 'rail') peakY = peakY === null ? playerY : Math.max(peakY, playerY);
        else if (!wasGround && onGround && peakY !== null) {
          const h = Math.max(0, peakY - playerY);
          const k = clamp01((h - mc.LAND_MIN_HEIGHT) / (mc.LAND_FULL_HEIGHT - mc.LAND_MIN_HEIGHT));
          if (k > 0 && !reduced) {
            const kk = Math.sqrt(k);
            impulse('y', -mc.LAND_KICK_Y * kk);
            impulse('rx', -mc.LAND_KICK_PITCH * kk);
            impulse('z', mc.LAND_KICK_Z * kk);
          }
          peakY = null;
        } else if (onGround) peakY = null;
      }
      wasGround = !!onGround;

      // Parede: raio da altura do ombro para o lado da parede; palma a 1-2 cm da superfície.
      const onWall = state === 'wallrun' && wallSide !== 0 && worldCamera && wallNormal;
      plant.active = false;
      if (worldCamera) worldCamera.updateMatrixWorld();
      // Só a mão livre (esquerda) vai à parede. Na parede do lado da arma (direita) as duas mãos
      // ficam na arma, só com a inclinação e o balanço da corrida.
      if (onWall && wallSide < 0) {
        rayOrigin(worldCamera, wallSide, _o);
        _d.set(-wallNormal.x, 0, -wallNormal.z).normalize();
        if (wallContact(_o, _d, mapBoxes, mc.WALL_RAY_MAX, contact)) {
          plant.active = true;
          plant.side = wallSide;
          plant.point.copy(contact.point).addScaledVector(contact.normal, mc.PALM_GAP);
          plant.normal.copy(contact.normal);
        }
      }
      wallT = onWall ? wallT + step : 0;
      if (push) {
        push.t += step;
        if (push.t >= mc.PUSH_TIME) push = null;
      }

      // Alvos da arma (mola leva até eles).
      const side = plant.active ? plant.side : 0;
      const runSide = state === 'wallrun' ? Math.sign(wallSide) : 0;
      const sliding = state === 'slide';
      slideT = sliding ? slideT + step : 0;
      const tgt = out.weapon;
      tgt.x = 0;
      tgt.y = 0;
      tgt.z = 0;
      tgt.rx = 0;
      tgt.ry = 0;
      tgt.rz = 0;
      if (side < 0) {
        tgt.x = mc.WALL_WEAPON_SHIFT;
        tgt.y = -0.008;
        tgt.rz = -mc.WALL_WEAPON_ROLL;
      } else if (runSide > 0) {
        // Parede do lado da arma: sem mão na parede; a arma só inclina um pouco para dentro.
        tgt.x = -mc.WALL_R_WEAPON_SHIFT;
        tgt.y = -0.006;
        tgt.rz = mc.WALL_R_WEAPON_ROLL;
      }
      if (sliding) {
        tgt.y += mc.SLIDE_WEAPON_Y;
        tgt.x += mc.SLIDE_WEAPON_X;
        tgt.rz += mc.SLIDE_WEAPON_ROLL;
        tgt.rx += mc.SLIDE_WEAPON_PITCH;
      }
      const kf = mc.IMPULSE_TIME > 0 ? 1 - Math.exp(-step / mc.IMPULSE_TIME) : 1;
      for (const k of WEAPON_KEYS) {
        const dv = pendingKick[k] * kf;
        weapon[k].v += dv;
        pendingKick[k] -= dv;
        if (Math.abs(pendingKick[k]) < 1e-6) pendingKick[k] = 0;
        if (reduced) {
          pendingKick[k] = 0;
          // ?reduzir=1: a arma fica parada (só as mãos trocam de lugar, devagar).
          weapon[k].p = 0;
          weapon[k].v = 0;
        } else springStep(weapon[k], tgt[k], mc.WEAPON_FREQ, mc.WEAPON_ZETA, step);
      }
      // Vibração leve do atrito no deslize e na parede.
      const vib = reduced ? 0 : (sliding ? 1 : side !== 0 || runSide !== 0 ? 0.5 : 0) * mc.VIB_AMP * spd;
      const t = elapsed * mc.VIB_FREQ;
      const vx = vib * (Math.sin(t * 1.0) * 0.6 + Math.sin(t * 2.37 + 1.1) * 0.4);
      const vy = vib * (Math.sin(t * 1.31 + 0.5) * 0.6 + Math.sin(t * 2.91) * 0.4);
      for (const k of WEAPON_KEYS) out.weapon[k] = weapon[k].p;
      out.weapon.x += vx;
      out.weapon.y += vy;

      // Mãos.
      for (const key of ['left', 'right']) {
        const h = hands[key];
        const ov = out.overrides[key];
        const sideSign = key === 'left' ? -1 : 1;
        let want = 0;
        let mode = null;
        const pushing = push && push.side === sideSign && worldCamera;
        if ((plant.active && plant.side === sideSign) || pushing) {
          mode = 'wall';
          want = 1;
          // Na parede direita, atirar devolve a mão direita à arma por um instante.
          if (key === 'right' && fireHold > 0 && !pushing) want = 0;
        } else if (sliding && key === 'left' && mc.SLIDE_MAO === 'fora') {
          mode = 'slide';
          want = 1;
        }
        if (mode) h.mode = mode;
        springStep(h.w, want, mc.HAND_FREQ, 1.0, step);
        const w = clamp01(h.w.p);
        ov.weight = w;
        if (w <= 1e-3) {
          h.mode = null;
          ov.weight = 0;
          continue;
        }
        if (h.mode === 'wall' && worldCamera) {
          // Palma na parede (ou presa no ponto onde empurrou, enquanto o corpo se afasta).
          const src = plant.active && plant.side === sideSign ? plant : null;
          if (src) {
            h.point = h.point ?? new THREE.Vector3();
            h.normal = h.normal ?? new THREE.Vector3();
            h.point.copy(src.point);
            h.normal.copy(src.normal);
          } else if (pushing && h.point) {
            // Empurrão: a palma segue ao lado do corpo, no plano da parede; o corpo se afasta e o braço estica.
            const d = h.normal.dot(h.point);
            rayOrigin(worldCamera, sideSign, _p);
            h.point.copy(_p).addScaledVector(h.normal, d - h.normal.dot(_p));
          }
          if (!h.point) {
            ov.weight = 0;
            continue;
          }
          worldToVm(worldCamera, h.point, ov.pos);
          // Mesmo ponto da tela, mais longe da câmera da arma: mão de tamanho natural, cortada pela borda.
          ov.pos.multiplyScalar(mc.WALL_DEPTH_SCALE);
          // Desliza com a velocidade: a palma escorrega para trás e volta (passada), sem atravessar.
          const glide = reduced ? 0 : Math.sin(elapsed * mc.GLIDE_FREQ * (0.6 + spd)) * mc.GLIDE_AMP * spd;
          ov.pos.z += glide;
          dirToVm(worldCamera, h.normal, _n);
          // Dorso virado um pouco para a câmera (diagonal leve): a palma continua de frente para a parede.
          _p.copy(ov.pos).negate().normalize();
          _n.addScaledVector(_p, mc.WALL_BACK_TO_CAM ?? 0).normalize();
          // Dedos ao longo da parede, na direção da corrida (horizontais, com WALL_FINGERS_UP de subida).
          worldCamera.getWorldDirection(_x);
          _x.addScaledVector(h.normal, -_x.dot(h.normal));
          _x.y = 0;
          if (_x.lengthSq() < 1e-6) _x.set(-h.normal.z, 0, h.normal.x);
          _x.normalize();
          _x.y = mc.WALL_FINGERS_UP;
          dirToVm(worldCamera, _x, _f);
          handQuat(_n, _f, ov.quat);
          ov.pole.set(sideSign * 0.7, -1, 0.15);
          // Ombro perto do corpo: o antebraço vai em direção à parede e o pulso dobra (mão empurrando).
          const sh = mc.WALL_SHOULDER_PUSH ?? mc.WALL_SHOULDER;
          ov.shoulder.set(sideSign * sh[0], sh[1], sh[2]);
          ov.curl = pushing ? mc.CURL_PUSH : mc.CURL_WALL;
          if (pushing) {
            // Empurrão: dedos abertos e punho estendido no começo do pulo.
            const pk = Math.sin(Math.PI * clamp01(push.t / mc.PUSH_TIME));
            ov.pos.addScaledVector(_n, -mc.PUSH_PRESS * pk * 0.25);
          }
        } else if (h.mode === 'slide') {
          // Mão livre sai de cena por baixo da borda inferior esquerda (volta com mola ao sair).
          const sp = mc.SLIDE_HAND_POS;
          ov.pos.set(sp[0], sp[1], sp[2]);
          if (!reduced) {
            ov.pos.x += vx * 1.6;
            ov.pos.y += vy * 1.6;
          }
          _n.set(-0.25, 1, 0.15);
          _f.set(-0.35, -0.25, -1);
          handQuat(_n, _f, ov.quat);
          ov.pole.set(-1, -0.6, 0.2);
          ov.shoulder.set(mc.SLIDE_SHOULDER[0], mc.SLIDE_SHOULDER[1], mc.SLIDE_SHOULDER[2]);
          ov.curl = mc.CURL_SLIDE;
        }
        // Curva no caminho entre a arma e o alvo (não atravessa a arma).
        ov.arc = Math.sin(Math.PI * w) * mc.HAND_ARC;
      }
      return out;
    },
  };
}
