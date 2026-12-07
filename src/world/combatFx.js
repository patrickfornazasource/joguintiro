// Efeitos de combate em pool (zero alocação por tiro/morte, sem luzes reais):
// - Marca de impacto curta no jogador/alvo (respingo neon na cor do dono do tiro).
// - Explosão curta ao morrer em neon na cor do jogador (anel de choque + estilhaços + núcleo breve).
// Tudo pré-alocado em InstancedMesh com MeshBasicNodeMaterial + semTonsDeFilme (WebGPU e WebGL2).
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { semTonsDeFilme } from './semTonsDeFilme.js';
import { COMBAT_FX } from '../config/combatFx.js';
import { createRing, ringTake, fadeAt, hash01, sparkPosition } from '../../shared/combat/impact.js';
import { colorOf } from '../../shared/net/colors.js';

const { HIT_MARK, DEATH } = COMBAT_FX;
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const UP_AXIS = new THREE.Vector3(0, 1, 0);

/** Textura procedural em código (sem arquivo e sem Canvas 2D). */
function radialTexture(size, alphaAt) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) / size) * 2 - 1;
      const v = ((y + 0.5) / size) * 2 - 1;
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(255 * Math.max(0, Math.min(1, alphaAt(Math.hypot(u, v), Math.atan2(v, u)))));
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

/** Respingo/cruz de impacto no jogador: anel quebrado com pontas curtas e miolo limpo. */
const hitSplashAlpha = (r, a) => {
  const ring = Math.max(0, 1 - Math.abs(r - 0.58) / 0.14);
  const rays = Math.pow(Math.abs(Math.cos(a * 2)), 8) * Math.max(0, 1 - Math.abs(r - 0.62) / 0.34);
  const core = Math.max(0, 1 - r / 0.28) * 0.65;
  return Math.min(1, ring * 0.9 + rays * 0.85 + core);
};

/** Anel fino de onda de choque da explosão de morte. */
const shockRingAlpha = (r) => {
  const outer = Math.max(0, 1 - Math.abs(r - 0.80) / 0.11);
  const inner = Math.max(0, 1 - Math.abs(r - 0.62) / 0.06) * 0.38;
  return Math.min(1, outer + inner);
};

/** Núcleo suave central da explosão de morte. */
const softCoreAlpha = (r) => {
  if (r >= 1) return 0;
  const k = 1 - r;
  return k * k * k;
};

function instanced(geometry, material, count) {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = count;
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < count; i++) mesh.setMatrixAt(i, zero);
  return mesh;
}

const additiveNodeMat = (map = null, doubleSided = false) =>
  semTonsDeFilme(
    new MeshBasicNodeMaterial({
      color: 0xffffff,
      map,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    }),
  );

export function createCombatFx(scene) {
  const group = new THREE.Group();
  group.name = 'efeitos de combate (pool)';
  scene.add(group);

  // Geometrias compartilhadas (criadas uma vez).
  const quad = new THREE.PlaneGeometry(2, 2);
  const shardStick = new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5);
  const spAttr = shardStick.attributes.position;
  for (let i = 0; i < spAttr.count; i++) {
    if (spAttr.getZ(i) < 0.5) spAttr.setXY(i, spAttr.getX(i) * 0.15, spAttr.getY(i) * 0.15);
  }

  const hitTex = radialTexture(64, hitSplashAlpha);
  const ringTex = radialTexture(64, shockRingAlpha);
  const coreTex = radialTexture(64, softCoreAlpha);

  const hitMarkMesh = instanced(quad, additiveNodeMat(hitTex, true), HIT_MARK.MAX);
  const deathRingMesh = instanced(quad, additiveNodeMat(ringTex, true), DEATH.RING_MAX);
  const deathCoreMesh = instanced(quad, additiveNodeMat(coreTex, true), DEATH.CORE_MAX);
  const deathShardMesh = instanced(shardStick, additiveNodeMat(null, false), DEATH.SHARD_MAX);

  hitMarkMesh.name = 'marcas de impacto no jogador';
  deathRingMesh.name = 'anéis de explosão ao morrer';
  deathCoreMesh.name = 'núcleos de explosão ao morrer';
  deathShardMesh.name = 'estilhaços ao morrer';
  hitMarkMesh.renderOrder = 4;
  deathRingMesh.renderOrder = 4;
  deathCoreMesh.renderOrder = 4;
  deathShardMesh.renderOrder = 4;
  group.add(hitMarkMesh, deathRingMesh, deathCoreMesh, deathShardMesh);

  const slots = (n, make) => Array.from({ length: n }, make);
  const hitMarks = slots(HIT_MARK.MAX, () => ({
    live: false, age: 0, isHead: false, spin: 0,
    pos: new THREE.Vector3(), normal: new THREE.Vector3(0, 0, 1), color: new THREE.Color(0xffffff),
  }));
  const deathRings = slots(DEATH.RING_MAX, () => ({
    live: false, age: 0, tiltX: 0, tiltZ: 0,
    pos: new THREE.Vector3(), color: new THREE.Color(0xffffff),
  }));
  const deathCores = slots(DEATH.CORE_MAX, () => ({
    live: false, age: 0,
    pos: new THREE.Vector3(), color: new THREE.Color(0xffffff),
  }));
  const deathShards = slots(DEATH.SHARD_MAX, () => ({
    live: false, age: 0, gain: 1,
    p0: { x: 0, y: 0, z: 0 }, v: { x: 0, y: 0, z: 0 }, color: new THREE.Color(0xffffff),
  }));

  const hitRing = createRing(HIT_MARK.MAX);
  const dRing = createRing(DEATH.RING_MAX);
  const dCore = createRing(DEATH.CORE_MAX);
  const dShard = createRing(DEATH.SHARD_MAX);

  let liveHits = 0;
  let liveRings = 0;
  let liveCores = 0;
  let liveShards = 0;
  let quality = 'media';
  let reduced = false;
  let hold = null;
  let seed = 17;

  // Rastreamento sem alocação por quadro para detectar morte de alvos e jogadores remotos.
  const targetDeadState = [];
  const remoteDeadState = new Map();

  // Scratch objects (zero alocação por quadro).
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const spinQ = new THREE.Quaternion();
  const tiltQ = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const dirV = new THREE.Vector3();
  const colorScratch = new THREE.Color();
  const hotWhite = new THREE.Color(0xfff6f0);
  const tmpP = { x: 0, y: 0, z: 0 };
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);

  function placeStick(mesh, i, a, b, w) {
    dirV.subVectors(b, a);
    const len = dirV.length();
    if (len < 1e-6 || w <= 0) {
      mesh.setMatrixAt(i, zero);
      return;
    }
    q.setFromUnitVectors(Z_AXIS, dirV.multiplyScalar(1 / len));
    s.set(w, w, len);
    m.compose(a, q, s);
    mesh.setMatrixAt(i, m);
  }

  function addHitMark(point, normal, color = DEATH.TARGET_COLOR, isHead = false) {
    const i = ringTake(hitRing);
    const h = hitMarks[i];
    if (!h.live) liveHits++;
    h.live = true;
    h.age = 0;
    h.isHead = !!isHead;
    seed = (seed + 1) | 0;
    h.spin = hash01(seed, 1) * Math.PI * 2;
    const nx = normal?.x ?? 0;
    const ny = normal?.y ?? 0;
    const nz = normal?.z ?? 1;
    const nLen = Math.hypot(nx, ny, nz) || 1;
    h.normal.set(nx / nLen, ny / nLen, nz / nLen);
    h.pos.set(
      point.x + h.normal.x * HIT_MARK.OFFSET,
      point.y + h.normal.y * HIT_MARK.OFFSET,
      point.z + h.normal.z * HIT_MARK.OFFSET,
    );
    h.color.set(color ?? DEATH.TARGET_COLOR);
  }

  function addDeathExplosion(feetOrCenterPos, color = DEATH.TARGET_COLOR, isCenter = false) {
    if (!feetOrCenterPos) return;
    seed = (seed + 1) | 0;
    const cx = feetOrCenterPos.x;
    const cy = feetOrCenterPos.y + (isCenter ? 0 : DEATH.TORSO_Y);
    const cz = feetOrCenterPos.z;

    // 1. Anel de choque neon
    const ri = ringTake(dRing);
    const r = deathRings[ri];
    if (!r.live) liveRings++;
    r.live = true;
    r.age = 0;
    r.pos.set(cx, cy, cz);
    r.color.set(color ?? DEATH.TARGET_COLOR);
    r.tiltX = (hash01(seed, 2) - 0.5) * 0.45;
    r.tiltZ = (hash01(seed, 3) - 0.5) * 0.45;

    // 2. Núcleo neon breve
    const ci = ringTake(dCore);
    const c = deathCores[ci];
    if (!c.live) liveCores++;
    c.live = true;
    c.age = 0;
    c.pos.set(cx, cy, cz);
    c.color.set(color ?? DEATH.TARGET_COLOR);

    // 3. Estilhaços neon radiais (menos em qualidade baixa ou ?reduzir=1)
    const low = quality === 'baixa' || reduced;
    const shardCount = low ? DEATH.SHARD_COUNT_LOW : DEATH.SHARD_COUNT;
    for (let k = 0; k < shardCount; k++) {
      const si = ringTake(dShard);
      const sh = deathShards[si];
      if (!sh.live) liveShards++;
      sh.live = true;
      sh.age = 0;
      sh.p0.x = cx;
      sh.p0.y = cy;
      sh.p0.z = cz;
      // Direção radial esférica com leve viés para cima (estética energética)
      const u = hash01(seed, k * 4 + 10) * 1.75 - 0.75;
      const theta = hash01(seed, k * 4 + 11) * Math.PI * 2;
      const rad = Math.sqrt(Math.max(0, 1 - u * u));
      const spd = DEATH.SHARD_SPEED * (1 - DEATH.SHARD_SPEED_JITTER * hash01(seed, k * 4 + 12));
      sh.v.x = rad * Math.cos(theta) * spd;
      sh.v.y = (u * 0.85 + 0.25) * spd;
      sh.v.z = rad * Math.sin(theta) * spd;
      sh.gain = 0.78 + 0.22 * hash01(seed, k * 4 + 13);
      sh.color.set(color ?? DEATH.TARGET_COLOR);
    }
  }

  return {
    group,
    addHitMark,
    addDeathExplosion,
    /** Detecta transição vivo -> morto nos alvos de treino sem alocar. */
    observeTargets(targets) {
      if (!targets) return;
      for (let i = 0; i < targets.length; i++) {
        const t = targets[i];
        const prev = targetDeadState[i];
        const deadNow = !!t.dead;
        if (prev === false && deadNow && t.pos) {
          addDeathExplosion(t.pos, DEATH.TARGET_COLOR, false);
        }
        targetDeadState[i] = deadNow;
      }
    },
    /** Detecta transição vivo -> morto nos jogadores remotos da sala sem alocar. */
    observeRemote(players, roster = null) {
      if (!players) return;
      for (let i = 0; i < players.length; i++) {
        const p = players[i];
        if (!p || !p.id) continue;
        const prev = remoteDeadState.get(p.id);
        const deadNow = !!p.dead;
        if (prev === false && deadNow && p.pos) {
          let hex = DEATH.TARGET_COLOR;
          if (roster) {
            for (let j = 0; j < roster.length; j++) {
              if (roster[j]?.id === p.id) {
                hex = colorOf(roster[j].color);
                break;
              }
            }
          }
          addDeathExplosion(p.pos, hex, false);
        }
        remoteDeadState.set(p.id, deadNow);
      }
    },
    /** Avança todos os efeitos de combate. Zero alocação por quadro. */
    update(frameDt, cameraPos = null) {
      const dt = Math.max(0, frameDt);

      // 1. Marcas de impacto no jogador
      if (liveHits > 0) {
        const hitLumBase = reduced ? HIT_MARK.REDUCED_BRIGHTNESS : HIT_MARK.BRIGHTNESS;
        const hitScaleMult = reduced ? HIT_MARK.REDUCED_SCALE : 1;
        for (let i = 0; i < hitMarks.length; i++) {
          const h = hitMarks[i];
          if (!h.live) continue;
          h.age += dt;
          const f = fadeAt(h.age, HIT_MARK.LIFE, hold);
          if (f <= 0) {
            h.live = false;
            liveHits--;
            hitMarkMesh.setMatrixAt(i, zero);
            continue;
          }
          const k = 1 - f;
          const ease = 1 - (1 - k) * (1 - k);
          const rad = (HIT_MARK.RADIUS_START + (HIT_MARK.RADIUS_END - HIT_MARK.RADIUS_START) * ease) * (h.isHead ? HIT_MARK.HEAD_SCALE : 1) * hitScaleMult;
          q.setFromUnitVectors(Z_AXIS, h.normal);
          q.multiply(spinQ.setFromAxisAngle(Z_AXIS, h.spin + k * 0.4));
          s.set(rad, rad, 1);
          m.compose(h.pos, q, s);
          hitMarkMesh.setMatrixAt(i, m);
          colorScratch.copy(h.color).lerp(hotWhite, 0.3 * f);
          const lum = hitLumBase * f;
          hitMarkMesh.instanceColor.setXYZ(i, colorScratch.r * lum, colorScratch.g * lum, colorScratch.b * lum);
        }
        hitMarkMesh.instanceMatrix.needsUpdate = true;
        hitMarkMesh.instanceColor.needsUpdate = true;
      }
      hitMarkMesh.visible = liveHits > 0;

      // 2. Anéis de explosão ao morrer
      if (liveRings > 0) {
        const ringLumBase = DEATH.RING_BRIGHTNESS * (reduced ? DEATH.REDUCED_BRIGHTNESS_SCALE : 1);
        for (let i = 0; i < deathRings.length; i++) {
          const r = deathRings[i];
          if (!r.live) continue;
          r.age += dt;
          const f = fadeAt(r.age, DEATH.RING_LIFE, hold);
          if (f <= 0) {
            r.live = false;
            liveRings--;
            deathRingMesh.setMatrixAt(i, zero);
            continue;
          }
          const k = 1 - f;
          const ease = 1 - (1 - k) * (1 - k);
          const rad = DEATH.RING_RADIUS_START + (DEATH.RING_RADIUS_END - DEATH.RING_RADIUS_START) * ease;
          // Anel quase horizontal, levemente inclinado para leitura de qualquer ângulo
          q.setFromUnitVectors(Z_AXIS, UP_AXIS);
          q.multiply(tiltQ.setFromAxisAngle(Z_AXIS, r.tiltZ));
          q.multiply(spinQ.setFromAxisAngle(UP_AXIS, r.tiltX));
          s.set(rad, rad, 1);
          m.compose(r.pos, q, s);
          deathRingMesh.setMatrixAt(i, m);
          colorScratch.copy(r.color).lerp(hotWhite, 0.25 * f);
          const lum = ringLumBase * f;
          deathRingMesh.instanceColor.setXYZ(i, colorScratch.r * lum, colorScratch.g * lum, colorScratch.b * lum);
        }
        deathRingMesh.instanceMatrix.needsUpdate = true;
        deathRingMesh.instanceColor.needsUpdate = true;
      }
      deathRingMesh.visible = liveRings > 0;

      // 3. Núcleo breve da explosão ao morrer (billboard voltado para a câmera)
      if (liveCores > 0) {
        const coreLumBase = reduced ? DEATH.REDUCED_CORE_BRIGHTNESS : DEATH.CORE_BRIGHTNESS;
        for (let i = 0; i < deathCores.length; i++) {
          const c = deathCores[i];
          if (!c.live) continue;
          c.age += dt;
          const f = fadeAt(c.age, DEATH.CORE_LIFE, hold);
          if (f <= 0) {
            c.live = false;
            liveCores--;
            deathCoreMesh.setMatrixAt(i, zero);
            continue;
          }
          const k = 1 - f;
          const rad = DEATH.CORE_RADIUS_START + (DEATH.CORE_RADIUS_END - DEATH.CORE_RADIUS_START) * k;
          if (cameraPos) {
            dirV.set(cameraPos.x - c.pos.x, cameraPos.y - c.pos.y, cameraPos.z - c.pos.z);
            const len = dirV.length();
            if (len > 1e-5) q.setFromUnitVectors(Z_AXIS, dirV.multiplyScalar(1 / len));
            else q.identity();
          } else {
            q.identity();
          }
          s.set(rad, rad, 1);
          m.compose(c.pos, q, s);
          deathCoreMesh.setMatrixAt(i, m);
          colorScratch.copy(c.color).lerp(hotWhite, 0.45 * f);
          const lum = coreLumBase * f * f;
          deathCoreMesh.instanceColor.setXYZ(i, colorScratch.r * lum, colorScratch.g * lum, colorScratch.b * lum);
        }
        deathCoreMesh.instanceMatrix.needsUpdate = true;
        deathCoreMesh.instanceColor.needsUpdate = true;
      }
      deathCoreMesh.visible = liveCores > 0;

      // 4. Estilhaços neon radiais ao morrer
      if (liveShards > 0) {
        const shardLumBase = DEATH.SHARD_BRIGHTNESS * (reduced ? DEATH.REDUCED_BRIGHTNESS_SCALE : 1);
        for (let i = 0; i < deathShards.length; i++) {
          const sh = deathShards[i];
          if (!sh.live) continue;
          sh.age += dt;
          const f = fadeAt(sh.age, DEATH.SHARD_LIFE, hold);
          if (f <= 0) {
            sh.live = false;
            liveShards--;
            deathShardMesh.setMatrixAt(i, zero);
            continue;
          }
          const age = hold === null ? sh.age : Math.min(sh.age, DEATH.SHARD_LIFE * hold);
          sparkPosition(sh.p0, sh.v, age, DEATH.SHARD_GRAVITY, tmpP);
          pA.set(tmpP.x, tmpP.y, tmpP.z);
          sparkPosition(sh.p0, sh.v, Math.max(0, age - DEATH.SHARD_STREAK_TIME), DEATH.SHARD_GRAVITY, tmpP);
          pB.set(tmpP.x, tmpP.y, tmpP.z);
          placeStick(deathShardMesh, i, pB, pA, DEATH.SHARD_WIDTH * (0.35 + 0.65 * f));
          colorScratch.copy(sh.color).lerp(hotWhite, 0.32 * f);
          const lum = shardLumBase * sh.gain * f;
          deathShardMesh.instanceColor.setXYZ(i, colorScratch.r * lum, colorScratch.g * lum, colorScratch.b * lum);
        }
        deathShardMesh.instanceMatrix.needsUpdate = true;
        deathShardMesh.instanceColor.needsUpdate = true;
      }
      deathShardMesh.visible = liveShards > 0;
    },
    setQuality(qv) {
      quality = qv;
    },
    setReduced(on) {
      reduced = !!on;
    },
    holdFx(f) {
      hold = f === null ? null : Math.max(0, Math.min(1, f));
    },
    initTextures(renderer) {
      renderer?.initTexture?.(hitTex);
      renderer?.initTexture?.(ringTex);
      renderer?.initTexture?.(coreTex);
    },
    warmup(renderer, camera) {
      const vis = group.children.map((c) => c.visible);
      for (const c of group.children) c.visible = true;
      renderer?.compile?.(scene, camera);
      renderer?.initTexture?.(hitTex);
      renderer?.initTexture?.(ringTex);
      renderer?.initTexture?.(coreTex);
      group.children.forEach((c, k) => (c.visible = vis[k]));
    },
    get count() {
      return liveHits + liveRings + liveCores + liveShards;
    },
    get hitMarkCount() {
      return liveHits;
    },
    get deathCount() {
      return liveRings + liveCores + liveShards;
    },
    get limits() {
      const low = quality === 'baixa' || reduced;
      return {
        hitMarks: HIT_MARK.MAX,
        deathRings: DEATH.RING_MAX,
        deathShardsPerBurst: low ? DEATH.SHARD_COUNT_LOW : DEATH.SHARD_COUNT,
        reduced,
      };
    },
  };
}
