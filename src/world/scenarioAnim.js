// Animacoes sutis do cenario neon (100% visual, zero luz real nova, zero alocacao por quadro,
// 100% WebGPU + WebGL2 safe):
// 1. Falha/pisca sutil e rara em poucos letreiros e 1-2 tubos de LED por zona (<= 3 Hz, sem estroboscopio).
// 2. Poeira leve no ar iluminada pelos tubos (1 unico THREE.Points).
// 3. Vapor/fumaca discreto em ventilacoes/canos (1 unico InstancedMesh).
// 4. Pingos d'agua sob os canos do teto + ondinhas sutis nas pocas do piso (2 pequenos InstancedMesh).
// Respeita ?reduzir=1 / ?reduzir-efeitos=1 e desliga particulas em qualidade baixa (CI/placa fraca).
import * as THREE from 'three';
import { ART_PALETTE, getArtQuality, onArtSettingsChange } from '../config/artPalette.js';
import { SCENARIO_ANIM, isScenarioReduced, sampleNeonFlicker, sampleWaterDrip } from '../config/scenarioAnim.js';
import { createSeededRng } from './graffiti.js';

const DIM_CORE_COLOR = new THREE.Color(0x1a1826);
const DUMMY = new THREE.Object3D();
const COLOR_TMP = new THREE.Color();
const QUAT_TMP = new THREE.Quaternion();
const Z_AXIS = new THREE.Vector3(0, 0, 1);

/** Textura radial suave 32x32 para particulas de poeira iluminadas pelos tubos neon. */
function createDustTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(16, 16, 1, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.42, 'rgba(255,255,255,0.42)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Textura organica 64x64 para puffs leves de vapor/fumaca em ventilacoes. */
function createVaporTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const blobs = [
    [32, 32, 28, 0.36],
    [24, 28, 18, 0.24],
    [40, 34, 17, 0.22],
    [30, 40, 16, 0.20],
  ];
  for (const [cx, cy, r, a] of blobs) {
    const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, r);
    g.addColorStop(0, `rgba(255,255,255,${a})`);
    g.addColorStop(0.55, `rgba(255,255,255,${(a * 0.42).toFixed(3)})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Textura 64x64 de anel fino + reflexo umido central para ondinhas de pingos no piso. */
function createRippleTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  // Anel externo principal
  ctx.strokeStyle = 'rgba(255,255,255,0.82)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(32, 32, 24, 0, Math.PI * 2);
  ctx.stroke();
  // Segundo anel interno suave
  ctx.strokeStyle = 'rgba(255,255,255,0.34)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(32, 32, 14, 0, Math.PI * 2);
  ctx.stroke();
  // Brilho umido suave no centro
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 10);
  g.addColorStop(0, 'rgba(255,255,255,0.32)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(22, 22, 20, 20);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Zonas de poeira iluminadas pelos tubos neon de cada mapa. */
function dustZonesForMap(mapId) {
  if (mapId === 'treino') {
    return [
      { minX: -94, maxX: -60, minY: 1.8, maxY: 13.5, minZ: -62, maxZ: 36, color: ART_PALETTE.AMBER },
      { minX: 60, maxX: 94, minY: 1.8, maxY: 13.5, minZ: -70, maxZ: 54, color: ART_PALETTE.CYAN },
      { minX: -58, maxX: 54, minY: 2.0, maxY: 13.5, minZ: 60, maxZ: 94, color: ART_PALETTE.LIME },
      { minX: -48, maxX: 66, minY: 2.0, maxY: 13.5, minZ: -94, maxZ: -60, color: ART_PALETTE.PINK },
    ];
  }
  return [
    { minX: -26, maxX: -4, minY: 1.6, maxY: 14.5, minZ: -25, maxZ: 6, color: ART_PALETTE.CYAN },
    { minX: 4, maxX: 26, minY: 1.6, maxY: 14.5, minZ: -20, maxZ: 18, color: ART_PALETTE.PINK },
    { minX: -14, maxX: 14, minY: 2.2, maxY: 15.0, minZ: -26, maxZ: -12, color: ART_PALETTE.UV_PURPLE },
    { minX: -20, maxX: 16, minY: 1.6, maxY: 12.5, minZ: 8, maxZ: 24, color: ART_PALETTE.AMBER },
  ];
}

/** Pontos de ventilacao/canos para vapor leve (longe de spawns e do centro de combate). */
function ventsForMap(mapId) {
  if (mapId === 'treino') {
    return [
      { x: 96.8, y: 2.4, z: 32, dx: -0.45, dy: 0.72, dz: 0.08, color: '#8deeff', life: 4.6 },
      { x: 96.8, y: 2.4, z: -18, dx: -0.45, dy: 0.72, dz: -0.06, color: '#ff9ae6', life: 5.0 },
      { x: -96.8, y: 2.2, z: -42, dx: 0.45, dy: 0.70, dz: 0.06, color: '#ffdca2', life: 4.8 },
      { x: 42, y: 2.4, z: -96.8, dx: -0.08, dy: 0.74, dz: 0.45, color: '#ffa8ec', life: 5.2 },
    ];
  }
  return [
    { x: -27.4, y: 2.2, z: -13.5, dx: 0.42, dy: 0.70, dz: 0.08, color: '#8deeff', life: 4.4 },
    { x: 27.4, y: 2.4, z: 7.5, dx: -0.42, dy: 0.72, dz: -0.06, color: '#ffa4eb', life: 4.9 },
    { x: -12.5, y: 2.2, z: -27.4, dx: 0.08, dy: 0.68, dz: 0.42, color: '#b49cff', life: 5.1 },
  ];
}

/** Pontos de gotejamento d'agua sob os canos do teto (sempre sobre piso solido). */
function dripsForMap(mapId) {
  if (mapId === 'treino') {
    return [
      { x: -63.5, z: 16, pipeY: 17.8, color: ART_PALETTE.CYAN, seed: 901 },
      { x: -63.5, z: -36, pipeY: 17.8, color: ART_PALETTE.AMBER, seed: 917 },
      { x: 63.5, z: 32, pipeY: 17.8, color: ART_PALETTE.CYAN, seed: 937 },
      { x: 63.5, z: -18, pipeY: 17.8, color: ART_PALETTE.PINK, seed: 953 },
      { x: -36, z: 63.5, pipeY: 17.8, color: ART_PALETTE.CYAN, seed: 971 },
      { x: 26, z: 63.5, pipeY: 17.8, color: ART_PALETTE.LIME, seed: 983 },
      { x: 42, z: -63.5, pipeY: 17.8, color: ART_PALETTE.PINK, seed: 997 },
      { x: -18, z: -63.5, pipeY: 17.8, color: ART_PALETTE.UV_PURPLE, seed: 1013 },
    ];
  }
  return [
    { x: -20.0, z: -14.0, pipeY: 17.9, color: ART_PALETTE.CYAN, seed: 809 },
    { x: -20.0, z: 8.5, pipeY: 17.9, color: ART_PALETTE.AMBER, seed: 823 },
    { x: 5.2, z: -16.5, pipeY: 17.9, color: ART_PALETTE.UV_PURPLE, seed: 839 },
    { x: 5.2, z: 12.0, pipeY: 17.9, color: ART_PALETTE.CYAN, seed: 857 },
    { x: 20.0, z: -9.5, pipeY: 17.9, color: ART_PALETTE.PINK, seed: 877 },
    { x: 20.0, z: 14.5, pipeY: 17.9, color: ART_PALETTE.LIME, seed: 887 },
  ];
}

/**
 * Monta e controla todas as animacoes sutis do cenario neon para a cena atual.
 * Deve ser chamado depois de createMapMeshes e applySubsoloLighting, e antes de comoNoWebGLEmTudo
 * e do primeiro post.render() (warmup), para nenhum shader compilar no meio da partida.
 */
export function createScenarioAnim(scene, map, { quality = null, search, storage = null } = {}) {
  const mapId = map?.id ?? 'sandbox';
  const mapKey = mapId === 'treino' ? 'treino' : 'sandbox';
  let curQuality = quality ?? getArtQuality();
  const query = search ?? (typeof window !== 'undefined' ? window.location?.search ?? '' : '');
  let reduced = isScenarioReduced(query, storage);

  const group = new THREE.Group();
  group.name = `animCenario:${mapId}`;

  // 1. Descobre tubos e letreiros marcados com falha sutil/rara na cena
  const flickerTargets = [];
  scene.traverse((obj) => {
    const list = obj.userData?.flickerTargets;
    if (!Array.isArray(list)) return;
    for (const t of list) {
      if (!t?.coreMat) continue;
      flickerTargets.push({
        ...t,
        baseCoreColor: t.coreMat.color.clone(),
        lastFactor: 1,
      });
    }
  });

  // 2. Poeira leve no ar iluminada pelos tubos (1 unico THREE.Points)
  let dustPoints = null;
  let dustData = null;
  const dustCount = SCENARIO_ANIM.DUST_COUNT[curQuality]?.[mapKey] ?? 0;
  if (dustCount > 0) {
    const rng = createSeededRng(mapKey === 'treino' ? 5107 : 3109);
    const zones = dustZonesForMap(mapKey);
    const positions = new Float32Array(dustCount * 3);
    const colors = new Float32Array(dustCount * 3);
    const phases = new Float32Array(dustCount);
    const speeds = new Float32Array(dustCount);
    const minYs = new Float32Array(dustCount);
    const maxYs = new Float32Array(dustCount);
    const baseXs = new Float32Array(dustCount);
    const baseZs = new Float32Array(dustCount);
    const white = new THREE.Color(0xe8f0ff);

    for (let i = 0; i < dustCount; i++) {
      const z = zones[i % zones.length];
      const x = z.minX + rng() * (z.maxX - z.minX);
      const y = z.minY + rng() * (z.maxY - z.minY);
      const pz = z.minZ + rng() * (z.maxZ - z.minZ);
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = pz;
      baseXs[i] = x;
      baseZs[i] = pz;
      minYs[i] = z.minY;
      maxYs[i] = z.maxY;
      phases[i] = rng() * Math.PI * 2;
      speeds[i] = 0.08 + rng() * 0.14;

      COLOR_TMP.set(z.color).lerp(white, 0.48);
      const lum = 0.55 + rng() * 0.45;
      colors[i * 3] = COLOR_TMP.r * lum;
      colors[i * 3 + 1] = COLOR_TMP.g * lum;
      colors[i * 3 + 2] = COLOR_TMP.b * lum;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const dustTex = createDustTexture();
    const mat = new THREE.PointsMaterial({
      ...(dustTex ? { map: dustTex } : {}),
      vertexColors: true,
      size: 0.16,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.40,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    dustPoints = new THREE.Points(geom, mat);
    dustPoints.name = 'poeiraNeon';
    dustPoints.frustumCulled = false;
    group.add(dustPoints);
    dustData = { count: dustCount, positions, phases, speeds, minYs, maxYs, baseXs, baseZs };
  }

  // 3. Vapor/fumaca discreto em ventilacoes (1 unico InstancedMesh)
  let vaporMesh = null;
  let vaporPuffs = null;
  const puffsPerVent = SCENARIO_ANIM.VAPOR_PUFFS_PER_VENT[curQuality] ?? 0;
  if (puffsPerVent > 0) {
    const vents = ventsForMap(mapKey);
    const totalPuffs = vents.length * puffsPerVent;
    const rng = createSeededRng(mapKey === 'treino' ? 6211 : 4217);
    const vaporTex = createVaporTexture();
    const vaporMat = new THREE.MeshBasicMaterial({
      ...(vaporTex ? { map: vaporTex } : {}),
      color: 0xffffff,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    vaporMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), vaporMat, totalPuffs);
    vaporMesh.name = 'vaporVentilacao';
    vaporMesh.frustumCulled = false;

    vaporPuffs = [];
    let idx = 0;
    for (const v of vents) {
      const col = new THREE.Color(v.color);
      for (let k = 0; k < puffsPerVent; k++) {
        vaporPuffs.push({
          vent: v,
          color: col,
          phase: (k / puffsPerVent) * v.life + rng() * 0.35,
          spinOffset: rng() * Math.PI * 2,
          spinRate: (rng() - 0.5) * 0.35,
          driftX: (rng() - 0.5) * 0.18,
          driftZ: (rng() - 0.5) * 0.18,
        });
        DUMMY.position.set(v.x, v.y, v.z);
        DUMMY.scale.set(0.5, 0.5, 1);
        DUMMY.updateMatrix();
        vaporMesh.setMatrixAt(idx, DUMMY.matrix);
        vaporMesh.setColorAt(idx, COLOR_TMP.copy(col).multiplyScalar(0.15));
        idx++;
      }
    }
    vaporMesh.instanceMatrix.needsUpdate = true;
    if (vaporMesh.instanceColor) vaporMesh.instanceColor.needsUpdate = true;
    group.add(vaporMesh);
  }

  // 4. Pingos d'agua sob os canos do teto + ondinhas/brilho umido no piso (2 InstancedMesh)
  let dripMesh = null;
  let rippleMesh = null;
  let dripSpecs = null;
  if (curQuality !== 'baixa') {
    dripSpecs = dripsForMap(mapKey).map((d) => ({
      ...d,
      col: new THREE.Color(d.color),
    }));
    const n = dripSpecs.length;
    const dripMat = new THREE.MeshBasicMaterial({
      color: 0xc8f4ff,
      transparent: true,
      opacity: 0.56,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    dripMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.014, 0.022, 0.24, 6), dripMat, n);
    dripMesh.name = 'pingosAgua';
    dripMesh.frustumCulled = false;

    const rippleTex = createRippleTexture();
    const rippleMat = new THREE.MeshBasicMaterial({
      ...(rippleTex ? { map: rippleTex } : {}),
      color: 0xffffff,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    rippleMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), rippleMat, n);
    rippleMesh.name = 'ondinhasPiso';
    rippleMesh.frustumCulled = false;

    for (let i = 0; i < n; i++) {
      const d = dripSpecs[i];
      DUMMY.position.set(d.x, 0.026, d.z);
      DUMMY.rotation.set(-Math.PI / 2, 0, 0);
      DUMMY.scale.set(0.25, 0.25, 1);
      DUMMY.updateMatrix();
      rippleMesh.setMatrixAt(i, DUMMY.matrix);
      rippleMesh.setColorAt(i, COLOR_TMP.copy(d.col).multiplyScalar(0.18));

      DUMMY.rotation.set(0, 0, 0);
      DUMMY.position.set(d.x, d.pipeY, d.z);
      DUMMY.scale.set(0.001, 0.001, 0.001);
      DUMMY.updateMatrix();
      dripMesh.setMatrixAt(i, DUMMY.matrix);
    }
    dripMesh.instanceMatrix.needsUpdate = true;
    rippleMesh.instanceMatrix.needsUpdate = true;
    if (rippleMesh.instanceColor) rippleMesh.instanceColor.needsUpdate = true;
    group.add(dripMesh, rippleMesh);
  }

  scene.add(group);

  let elapsed = 0;

  function applyVisibility() {
    const showFx = curQuality !== 'baixa';
    if (dustPoints) dustPoints.visible = showFx;
    if (vaporMesh) vaporMesh.visible = showFx && !reduced;
    if (dripMesh) dripMesh.visible = showFx && !reduced;
    if (rippleMesh) rippleMesh.visible = showFx && !reduced;
  }
  applyVisibility();

  function update(dt, camera = null) {
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    if (!reduced) elapsed += safeDt;

    // 1. Tubos e letreiros com falha sutil e rara (<= 3 Hz; estavel se reduced=true)
    for (let i = 0; i < flickerTargets.length; i++) {
      const t = flickerTargets[i];
      const { factor } = sampleNeonFlicker(elapsed, t.seed, { reduced });
      t.lastFactor = factor;
      t.coreMat.color.copy(t.baseCoreColor).lerp(DIM_CORE_COLOR, 1 - factor);
      if (t.innerMat) t.innerMat.opacity = t.baseInnerOp * factor;
      if (t.outerMat) t.outerMat.opacity = t.baseOuterOp * factor;
      if (t.glowMat) t.glowMat.opacity = t.baseGlowOp * factor;
    }

    if (curQuality === 'baixa' || reduced) return;

    // 2. Poeira no ar iluminada pelos tubos
    if (dustPoints && dustData) {
      const { count, positions, phases, speeds, minYs, maxYs, baseXs, baseZs } = dustData;
      for (let i = 0; i < count; i++) {
        const i3 = i * 3;
        const ph = phases[i];
        let y = positions[i3 + 1] + speeds[i] * safeDt;
        if (y > maxYs[i]) y = minYs[i];
        positions[i3] = baseXs[i] + Math.sin(elapsed * 0.45 + ph) * 0.42;
        positions[i3 + 1] = y;
        positions[i3 + 2] = baseZs[i] + Math.cos(elapsed * 0.38 + ph * 1.3) * 0.42;
      }
      dustPoints.geometry.attributes.position.needsUpdate = true;
    }

    // 3. Vapor/fumaca em ventilacoes (billboard para a camera)
    if (vaporMesh && vaporPuffs) {
      const camQuat = camera?.quaternion ?? null;
      for (let i = 0; i < vaporPuffs.length; i++) {
        const p = vaporPuffs[i];
        const v = p.vent;
        const age = ((elapsed + p.phase) % v.life) / v.life;
        const tSec = age * v.life;
        const x = v.x + (v.dx + p.driftX) * tSec;
        const y = v.y + v.dy * tSec;
        const z = v.z + (v.dz + p.driftZ) * tSec;
        const scale = 0.45 + age * 1.35;

        DUMMY.position.set(x, y, z);
        if (camQuat) {
          QUAT_TMP.setFromAxisAngle(Z_AXIS, p.spinOffset + elapsed * p.spinRate);
          DUMMY.quaternion.copy(camQuat).multiply(QUAT_TMP);
        } else {
          DUMMY.rotation.set(0, 0, p.spinOffset + elapsed * p.spinRate);
        }
        DUMMY.scale.set(scale, scale, 1);
        DUMMY.updateMatrix();
        vaporMesh.setMatrixAt(i, DUMMY.matrix);

        const fadeIn = Math.min(1, age * 4.5);
        const fadeOut = (1 - age) * (1 - age);
        const alpha = fadeIn * fadeOut * 0.46;
        COLOR_TMP.copy(p.color).multiplyScalar(alpha);
        vaporMesh.setColorAt(i, COLOR_TMP);
      }
      vaporMesh.instanceMatrix.needsUpdate = true;
      if (vaporMesh.instanceColor) vaporMesh.instanceColor.needsUpdate = true;
    }

    // 4. Pingos d'agua sob os canos + ondinhas sutis nas pocas do piso
    if (dripMesh && rippleMesh && dripSpecs) {
      for (let i = 0; i < dripSpecs.length; i++) {
        const d = dripSpecs[i];
        const st = sampleWaterDrip(elapsed, d.seed, d.pipeY, 0.026);
        if (st.dropVisible) {
          DUMMY.position.set(d.x, st.dropY, d.z);
          DUMMY.rotation.set(0, 0, 0);
          DUMMY.scale.set(1, st.dropStretch, 1);
        } else {
          DUMMY.position.set(d.x, d.pipeY, d.z);
          DUMMY.rotation.set(0, 0, 0);
          DUMMY.scale.set(0.0001, 0.0001, 0.0001);
        }
        DUMMY.updateMatrix();
        dripMesh.setMatrixAt(i, DUMMY.matrix);

        if (st.rippleVisible) {
          const diam = st.rippleRadius * 2;
          DUMMY.position.set(d.x, 0.026, d.z);
          DUMMY.rotation.set(-Math.PI / 2, 0, 0);
          DUMMY.scale.set(diam, diam, 1);
          COLOR_TMP.copy(d.col).multiplyScalar(st.rippleAlpha * 0.65);
        } else {
          DUMMY.position.set(d.x, 0.026, d.z);
          DUMMY.rotation.set(-Math.PI / 2, 0, 0);
          DUMMY.scale.set(0.0001, 0.0001, 1);
          COLOR_TMP.setRGB(0, 0, 0);
        }
        DUMMY.updateMatrix();
        rippleMesh.setMatrixAt(i, DUMMY.matrix);
        rippleMesh.setColorAt(i, COLOR_TMP);
      }
      dripMesh.instanceMatrix.needsUpdate = true;
      rippleMesh.instanceMatrix.needsUpdate = true;
      if (rippleMesh.instanceColor) rippleMesh.instanceColor.needsUpdate = true;
    }
  }

  // Posiciona estado inicial antes do warmup
  update(0, null);

  const unsub = onArtSettingsChange((s) => {
    curQuality = s.quality;
    applyVisibility();
  });

  return {
    group,
    update,
    setReduced(on) {
      reduced = !!on;
      applyVisibility();
      update(0, null);
    },
    setQuality(q) {
      curQuality = q;
      applyVisibility();
    },
    get reduced() {
      return reduced;
    },
    get flickerCount() {
      return flickerTargets.length;
    },
    get dustCount() {
      return dustData?.count ?? 0;
    },
    get vaporCount() {
      return vaporPuffs?.length ?? 0;
    },
    get dripCount() {
      return dripSpecs?.length ?? 0;
    },
    summary() {
      return {
        reduced,
        quality: curQuality,
        flickerTargets: flickerTargets.length,
        dust: dustPoints?.visible ? (dustData?.count ?? 0) : 0,
        vapor: vaporMesh?.visible ? (vaporPuffs?.length ?? 0) : 0,
        drips: dripMesh?.visible ? (dripSpecs?.length ?? 0) : 0,
      };
    },
    dispose: unsub,
  };
}
