// Iluminacao final de galpao abandonado (ETAPA C / F5-05, mistura A+B aprovada pelo dono):
// contraste noturno, sombras marcadas, feixes de janela e reflexos vivos nas pocas molhadas (A),
// combinados com concreto neutro e 4 zonas de cor distintas (ambar, ciano, rosa, verde UV) sem
// chao roxo uniforme (B). No Treino a luz base e puxada mais perto da B para nenhum corredor ou
// spawn ficar escuro demais. Maximo 6 PointLights reais por mapa (2 em baixa) para 60 FPS.
import * as THREE from 'three';
import { ART_PALETTE, artSettings, getArtQuality, onArtSettingsChange } from '../config/artPalette.js';

/** Cria um envMap estatico 128x128 de galpao noturno com tubos coloridos variados para reflexos nas pocas. */
function createSubsoloEnvMap(renderer) {
  if (!renderer || typeof document === 'undefined') return null;
  try {
    const faceCanvas = (drawFn) => {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext('2d');
      drawFn(ctx, 128, 128);
      return c;
    };

    const makeWall = (c1, c2) => faceCanvas((ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#363c4a');
      g.addColorStop(0.5, '#1e222d');
      g.addColorStop(1, '#2a2e39');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = c1;
      ctx.fillRect(10, 14, 48, 11);
      ctx.fillStyle = c2;
      ctx.fillRect(68, 18, 48, 10);
    });

    const topFace = faceCanvas((ctx, w, h) => {
      ctx.fillStyle = '#252a36';
      ctx.fillRect(0, 0, w, h);
      const tubes = [
        { x: 10, y: 15, w: 50, h: 10, c: '#38f4ff' },
        { x: 66, y: 22, w: 50, h: 10, c: '#ff4be4' },
        { x: 12, y: 58, w: 50, h: 10, c: '#ffd074' },
        { x: 68, y: 74, w: 48, h: 10, c: '#8eff52' },
        { x: 30, y: 102, w: 56, h: 9, c: '#54a4ff' },
      ];
      for (const t of tubes) {
        ctx.fillStyle = t.c;
        ctx.fillRect(t.x, t.y, t.w, t.h);
      }
    });

    const botFace = faceCanvas((ctx, w, h) => {
      ctx.fillStyle = '#333742';
      ctx.fillRect(0, 0, w, h);
    });

    const cube = new THREE.CubeTexture([
      makeWall('#38f4ff', '#ffd074'),
      makeWall('#ff4be4', '#8eff52'),
      topFace,
      botFace,
      makeWall('#54a4ff', '#ffd074'),
      makeWall('#38f4ff', '#ff4be4'),
    ]);
    cube.colorSpace = THREE.SRGBColorSpace;
    cube.needsUpdate = true;
    return cube;
  } catch {
    return null;
  }
}

/** Textura radial suave para pocas de luz no chao e lavagens aditivas de cor. */
function createGlowPoolTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,0.92)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.42)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.12)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Textura vertical suave para feixes de luz ("god rays" baratos vindo das janelas altas). */
function createGodRayTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  const vg = ctx.createLinearGradient(0, 0, 0, 256);
  vg.addColorStop(0, 'rgba(255,255,255,0.72)');
  vg.addColorStop(0.45, 'rgba(255,255,255,0.26)');
  vg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, 128, 256);

  ctx.globalCompositeOperation = 'destination-in';
  const hg = ctx.createLinearGradient(0, 0, 128, 0);
  hg.addColorStop(0, 'rgba(255,255,255,0)');
  hg.addColorStop(0.25, 'rgba(255,255,255,1)');
  hg.addColorStop(0.75, 'rgba(255,255,255,1)');
  hg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hg;
  ctx.fillRect(0, 0, 128, 256);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Zonas de luz pontual reais (estritamente 6 no maximo por mapa) na mistura A+B. */
function zoneLightsForMap(mapId) {
  if (mapId === 'treino') {
    return [
      { color: ART_PALETTE.CYAN, pos: [-25, 11, 77], intensity: 108, distance: 56, decay: 1.58 },
      { color: ART_PALETTE.LIME, pos: [30, 11, 77], intensity: 100, distance: 56, decay: 1.58 },
      { color: ART_PALETTE.CYAN, pos: [77, 10.5, 38], intensity: 122, distance: 48, decay: 1.65 },
      { color: ART_PALETTE.PINK, pos: [77, 10.5, 4], intensity: 126, distance: 48, decay: 1.65 },
      { color: ART_PALETTE.LIME, pos: [77, 10.5, -26], intensity: 108, distance: 50, decay: 1.65 },
      { color: ART_PALETTE.AMBER, pos: [-77, 9.5, -36], intensity: 118, distance: 58, decay: 1.55 },
    ];
  }
  // Sandbox: 4 zonas distintas (ambar na frente/escada, ciano na esquerda, rosa na direita, verde UV no salto)
  return [
    { color: ART_PALETTE.AMBER, pos: [-6, 8.0, 15], intensity: 108, distance: 38, decay: 1.65 },
    { color: ART_PALETTE.CYAN, pos: [-20, 9.2, -10], intensity: 132, distance: 40, decay: 1.70 },
    { color: ART_PALETTE.PINK, pos: [20, 9.2, -4], intensity: 132, distance: 40, decay: 1.70 },
    { color: ART_PALETTE.LIME, pos: [16, 8.6, 17], intensity: 102, distance: 36, decay: 1.70 },
    { color: ART_PALETTE.ELECTRIC_BLUE, pos: [0, 10.5, -22], intensity: 118, distance: 42, decay: 1.65 },
    { color: ART_PALETTE.AMBER, pos: [-18, 8.2, 16], intensity: 90, distance: 34, decay: 1.70 },
  ];
}

/**
 * Monta feixes de janela ("god rays"), pocas de luz no chao e lavagens aditivas por zona
 * (zero luz real extra, custo minimo de GPU).
 */
function buildAtmosphereQuads(mapId, quality) {
  const group = new THREE.Group();
  group.name = `atmosferaLuz:${mapId}`;
  const poolTex = createGlowPoolTexture();
  const rayTex = createGodRayTexture();
  if (!poolTex || !rayTex) return group;

  const poolMatCache = new Map();
  const getPoolMat = (hex, opacity) => {
    const key = `${hex}|${opacity}`;
    if (!poolMatCache.has(key)) {
      poolMatCache.set(key, new THREE.MeshBasicMaterial({
        map: poolTex,
        color: hex,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }));
    }
    return poolMatCache.get(key);
  };

  const rayMatCache = new Map();
  const getRayMat = (hex, opacity) => {
    const key = `${hex}|${opacity}`;
    if (!rayMatCache.has(key)) {
      rayMatCache.set(key, new THREE.MeshBasicMaterial({
        map: rayTex,
        color: hex,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }));
    }
    return rayMatCache.get(key);
  };

  const unitPlane = new THREE.PlaneGeometry(1, 1);

  const floorPools = mapId === 'treino'
    ? [
        { x: -77, z: -46, rx: 14, rz: 16, color: ART_PALETTE.AMBER, op: 0.24 },
        { x: -77, z: 12, rx: 15, rz: 18, color: ART_PALETTE.CYAN, op: 0.20 },
        { x: 77, z: 36, rx: 14, rz: 18, color: ART_PALETTE.CYAN, op: 0.24 },
        { x: 77, z: 6, rx: 14, rz: 18, color: ART_PALETTE.PINK, op: 0.24 },
        { x: 77, z: -26, rx: 14, rz: 18, color: ART_PALETTE.LIME, op: 0.22 },
        { x: -55, z: 77, rx: 16, rz: 14, color: ART_PALETTE.CYAN, op: 0.22 },
        { x: -16, z: -77, rx: 20, rz: 14, color: ART_PALETTE.PINK, op: 0.22 },
      ]
    : [
        { x: -8, z: 14, rx: 14, rz: 12, color: ART_PALETTE.AMBER, op: 0.22 },
        { x: -19, z: -10, rx: 14, rz: 18, color: ART_PALETTE.CYAN, op: 0.26 },
        { x: 19, z: -6, rx: 14, rz: 18, color: ART_PALETTE.PINK, op: 0.26 },
        { x: 16, z: 17, rx: 13, rz: 12, color: ART_PALETTE.LIME, op: 0.22 },
        { x: 0, z: -20, rx: 16, rz: 12, color: ART_PALETTE.ELECTRIC_BLUE, op: 0.22 },
      ];

  const wallWashes = mapId === 'treino'
    ? [
        { x: 98.8, y: 11, z: 34, ry: -Math.PI / 2, w: 24, h: 12, color: ART_PALETTE.CYAN, op: 0.20 },
        { x: 55.3, y: 11, z: 8, ry: Math.PI / 2, w: 24, h: 12, color: ART_PALETTE.PINK, op: 0.20 },
        { x: 98.8, y: 11, z: -24, ry: -Math.PI / 2, w: 24, h: 12, color: ART_PALETTE.LIME, op: 0.18 },
        { x: -98.8, y: 10, z: -40, ry: Math.PI / 2, w: 24, h: 12, color: ART_PALETTE.AMBER, op: 0.22 },
      ]
    : [
        { x: 0, y: 11.5, z: -28.85, ry: 0, w: 24, h: 12, color: ART_PALETTE.ELECTRIC_BLUE, op: 0.20 },
        { x: -28.85, y: 10.5, z: -10, ry: Math.PI / 2, w: 22, h: 11, color: ART_PALETTE.CYAN, op: 0.22 },
        { x: 28.85, y: 10.5, z: -4, ry: -Math.PI / 2, w: 22, h: 11, color: ART_PALETTE.PINK, op: 0.22 },
        { x: -28.85, y: 8.5, z: 12, ry: Math.PI / 2, w: 18, h: 10, color: ART_PALETTE.AMBER, op: 0.22 },
        { x: 28.85, y: 8.5, z: 16, ry: -Math.PI / 2, w: 18, h: 10, color: ART_PALETTE.LIME, op: 0.18 },
      ];

  const rays = mapId === 'treino'
    ? [
        { x: 93, y: 9.8, z: 32, w: 6.2, h: 15.5, ry: -Math.PI / 2, tiltZ: 0.34, color: '#78f2ff', op: 0.20 },
        { x: 93, y: 9.8, z: -12, w: 6.2, h: 15.5, ry: -Math.PI / 2, tiltZ: 0.34, color: '#ff8be8', op: 0.18 },
        { x: -93, y: 9.8, z: -44, w: 6.2, h: 15.5, ry: Math.PI / 2, tiltZ: -0.34, color: '#ffdf9e', op: 0.20 },
      ]
    : [
        { x: -23.5, y: 9.8, z: -10, w: 6.2, h: 15.0, ry: Math.PI / 2, tiltZ: -0.38, color: '#7af2ff', op: 0.22 },
        { x: -23.5, y: 9.8, z: 10, w: 5.8, h: 15.0, ry: Math.PI / 2, tiltZ: -0.38, color: '#ffdf9e', op: 0.22 },
        { x: 23.5, y: 9.8, z: -8, w: 6.2, h: 15.0, ry: -Math.PI / 2, tiltZ: 0.38, color: '#ff8be8', op: 0.22 },
        { x: 0, y: 9.8, z: -23.5, w: 6.8, h: 15.0, ry: 0, tiltX: 0.38, color: '#9ad8ff', op: 0.20 },
      ];

  for (const p of floorPools) {
    const m = new THREE.Mesh(unitPlane, getPoolMat(p.color, p.op));
    m.rotation.x = -Math.PI / 2;
    m.position.set(p.x, 0.025, p.z);
    m.scale.set(p.rx, p.rz, 1);
    group.add(m);
  }

  for (const w of wallWashes) {
    const m = new THREE.Mesh(unitPlane, getPoolMat(w.color, w.op));
    m.position.set(w.x, w.y, w.z);
    m.rotation.y = w.ry;
    m.scale.set(w.w, w.h, 1);
    group.add(m);
  }

  if (quality !== 'baixa') {
    for (const r of rays) {
      for (const cross of [0, 0.55]) {
        const m = new THREE.Mesh(unitPlane, getRayMat(r.color, r.op));
        m.position.set(r.x, r.y, r.z);
        m.rotation.set(r.tiltX ?? 0, (r.ry ?? 0) + cross, r.tiltZ ?? 0);
        m.scale.set(r.w, r.h, 1);
        group.add(m);
      }
    }
  }

  return group;
}

/** Ajusta materiais de teto, vigas, chao e LEDs para a mistura A+B (concreto neutro + contraste noturno). */
function applyNightNeonMaterials(scene, isTreino) {
  const seen = new Set();
  const visitMat = (mat) => {
    if (!mat || seen.has(mat)) return;
    seen.add(mat);
    const role = mat.userData?.artRole;
    if (!role) return;

    if (role === 'ceiling') {
      mat.emissive?.setHex(isTreino ? 0x3b4150 : 0x2c3240);
      mat.emissiveIntensity = isTreino ? 0.34 : 0.28;
    } else if (role === 'beam' || role === 'pipe') {
      mat.emissive?.setHex(isTreino ? 0x262b36 : 0x1c202a);
      mat.emissiveIntensity = isTreino ? 0.24 : 0.18;
      mat.envMapIntensity = 1.55;
    } else if (role === 'floor') {
      mat.color?.setHex(isTreino ? 0xb2b6be : 0xa4a8b2);
      mat.metalness = isTreino ? 0.25 : 0.28;
      mat.envMapIntensity = isTreino ? 1.95 : 2.15;
    } else if (role === 'windowGlass') {
      mat.color?.setHex(0x88bcff);
    } else if (role === 'ledTube' && mat.userData.ledColor === 'purple') {
      // Troca parte dos tubos roxos por verde UV para variar as zonas de cor (B)
      mat.color?.setHex(0x8aff52);
    } else if (role === 'ledHalo' && mat.userData.ledColor === 'purple') {
      mat.color?.setHex(0x7dff3a);
    }
  };

  scene.traverse((obj) => {
    if (!obj.material) return;
    if (Array.isArray(obj.material)) obj.material.forEach(visitMat);
    else visitMat(obj.material);
  });
}

/**
 * Configura a iluminacao final A+B de galpao noturno com zonas de cor variadas (ETAPA C / F5-05).
 * Chamada unica em src/main.js: mantem jogadores como o elemento #1 mais visivel da tela.
 */
export function applySubsoloLighting(scene, map, renderer = null) {
  const mapId = map?.id ?? 'sandbox';
  const isTreino = mapId === 'treino';
  const quality = getArtQuality();

  // Mistura A+B: Sandbox com contraste noturno mais forte (A+B), Treino puxado para perto da B (legivel em todos os corredores)
  const bg = isTreino ? 0x181d2b : 0x141824;
  const fogDensity = isTreino ? 0.0040 : 0.0056;
  const hemiSky = isTreino ? 0xa4b8d8 : 0x869cc4;
  const hemiGround = isTreino ? 0x5c5856 : 0x424044;
  const hemiBase = isTreino ? 0.88 : 0.74;
  const dirColor = isTreino ? 0xf2f4ff : 0xebf0ff;
  const dirBase = isTreino ? 0.72 : 0.60;
  const dirPos = isTreino ? [16, 24, 14] : [18, 22, -16];

  if (renderer) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
  }

  scene.background = new THREE.Color(bg);
  scene.fog = new THREE.FogExp2(bg, fogDensity);

  const envMap = createSubsoloEnvMap(renderer);
  if (envMap) scene.environment = envMap;

  applyNightNeonMaterials(scene, isTreino);

  const hemi = new THREE.HemisphereLight(hemiSky, hemiGround, hemiBase * artSettings.brightness);
  const sun = new THREE.DirectionalLight(dirColor, dirBase * artSettings.brightness);
  sun.position.set(dirPos[0], dirPos[1], dirPos[2]);
  scene.add(hemi, sun);

  const specs = zoneLightsForMap(mapId);
  const maxPoints = quality === 'baixa' ? 2 : specs.length;
  const pointLights = [];
  for (let i = 0; i < maxPoints; i++) {
    const s = specs[i];
    const light = new THREE.PointLight(s.color, s.intensity * artSettings.brightness, s.distance, s.decay ?? 1.65);
    light.position.set(s.pos[0], s.pos[1], s.pos[2]);
    scene.add(light);
    pointLights.push({ light, base: s.intensity });
  }

  const atmosphere = buildAtmosphereQuads(mapId, quality);
  scene.add(atmosphere);

  const updateBrightness = (settings) => {
    const b = settings.brightness;
    hemi.intensity = hemiBase * b;
    sun.intensity = dirBase * b;
    for (const p of pointLights) p.light.intensity = p.base * b;
  };
  onArtSettingsChange(updateBrightness);

  return { hemi, sun, pointLights, atmosphere, envMap };
}
