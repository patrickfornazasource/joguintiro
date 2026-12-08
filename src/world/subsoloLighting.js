// Iluminacao cyberpunk noturna (ETAPA C / F5-05, ajuste final mais escuro e mais neon):
// luz base e ambiente baixas para o galpao ficar escuro e dramatico, iluminado principalmente
// por fontes neon (maximo 6 PointLights reais por mapa, 2 em baixa), pocas de luz colorida
// fortes no chao, lavagens neon nas paredes, feixes de janela e reflexo umido marcado no piso
// via envMap estatico 128x128 de alto contraste. Jogadores seguem #1 no teste em cinza e nenhum
// ponto de nascimento fica breu.
import * as THREE from 'three';
import { ART_PALETTE, artSettings, getArtQuality, onArtSettingsChange } from '../config/artPalette.js';
import { applyMaxAnisotropyToScene } from './subsoloPbr.js';

/** Cria um envMap estatico 128x128 escuro com tubos neon super fortes para reflexos marcados no piso umido. */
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
      g.addColorStop(0, '#121524');
      g.addColorStop(0.5, '#090b14');
      g.addColorStop(1, '#0e101c');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      // Barras neon intensas nas paredes para refletir forte no piso molhado
      ctx.fillStyle = c1;
      ctx.fillRect(8, 12, 52, 14);
      ctx.fillRect(14, 48, 8, 54);
      ctx.fillStyle = c2;
      ctx.fillRect(68, 18, 52, 12);
      ctx.fillRect(104, 42, 8, 58);
    });

    const topFace = faceCanvas((ctx, w, h) => {
      ctx.fillStyle = '#090b14';
      ctx.fillRect(0, 0, w, h);
      const tubes = [
        { x: 8, y: 12, w: 54, h: 12, c: '#00f6ff' },
        { x: 66, y: 18, w: 54, h: 12, c: '#ff2bd6' },
        { x: 10, y: 54, w: 54, h: 12, c: '#7dff3a' },
        { x: 66, y: 66, w: 52, h: 12, c: '#ffb840' },
        { x: 24, y: 98, w: 78, h: 12, c: '#7d4dff' },
      ];
      for (const t of tubes) {
        ctx.fillStyle = t.c;
        ctx.fillRect(t.x, t.y, t.w, t.h);
      }
    });

    const botFace = faceCanvas((ctx, w, h) => {
      ctx.fillStyle = '#0e101a';
      ctx.fillRect(0, 0, w, h);
    });

    const cube = new THREE.CubeTexture([
      makeWall('#00f6ff', '#ffb840'),
      makeWall('#ff2bd6', '#7dff3a'),
      topFace,
      botFace,
      makeWall('#7d4dff', '#00f6ff'),
      makeWall('#ff2bd6', '#ffb840'),
    ]);
    cube.colorSpace = THREE.SRGBColorSpace;
    cube.needsUpdate = true;
    return cube;
  } catch {
    return null;
  }
}

/** Textura radial suave para pocas de luz neon no chao e lavagens aditivas nas paredes. */
function createGlowPoolTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,0.96)');
  g.addColorStop(0.32, 'rgba(255,255,255,0.48)');
  g.addColorStop(0.68, 'rgba(255,255,255,0.14)');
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
  vg.addColorStop(0, 'rgba(255,255,255,0.78)');
  vg.addColorStop(0.45, 'rgba(255,255,255,0.28)');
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

/** Zonas de luz pontual reais: ate 12 na qualidade alta (novo limite 16), 6 na media e 2 na baixa. */
export function zoneLightsForMap(mapId) {
  if (mapId === 'treino') {
    return [
      // 6 luzes principais (usadas em media e alta; 2 primeiras em baixa)
      // Corredor norte (spawns 1, 3, 10) moderado para manter o chao mais escuro que os jogadores na F5-11
      { color: ART_PALETTE.CYAN, pos: [-35, 10.5, 77], intensity: 92, distance: 54, decay: 1.72 },
      { color: ART_PALETTE.LIME, pos: [28, 10.5, 77], intensity: 88, distance: 54, decay: 1.72 },
      { color: ART_PALETTE.CYAN, pos: [77, 9.6, 38], intensity: 165, distance: 56, decay: 1.72 },
      { color: ART_PALETTE.PINK, pos: [77, 9.6, 2], intensity: 170, distance: 58, decay: 1.72 },
      { color: ART_PALETTE.PINK, pos: [48, 10.0, -76], intensity: 168, distance: 68, decay: 1.56 },
      { color: ART_PALETTE.AMBER, pos: [-77, 9.0, -40], intensity: 160, distance: 62, decay: 1.64 },
      // Luzes extras da qualidade alta (realcam o relevo PBR 2048 nos corredores, escada e spawns 7/11)
      { color: ART_PALETTE.CYAN, pos: [77, 9.2, -62], intensity: 150, distance: 54, decay: 1.68 },
      { color: ART_PALETTE.LIME, pos: [77, 9.4, -22], intensity: 135, distance: 52, decay: 1.72 },
      { color: ART_PALETTE.UV_PURPLE, pos: [-16, 9.8, -77], intensity: 145, distance: 58, decay: 1.66 },
      { color: ART_PALETTE.PINK, pos: [-77, 9.4, -14], intensity: 130, distance: 52, decay: 1.72 },
      { color: ART_PALETTE.CYAN, pos: [-77, 9.4, 24], intensity: 135, distance: 54, decay: 1.70 },
      { color: ART_PALETTE.AMBER, pos: [-56, 10.4, 77], intensity: 64, distance: 42, decay: 1.82 },
    ];
  }
  // Sandbox: 6 focos neon principais + 4 focos adicionais na alta para acender o relevo 2048 em todas as paredes
  return [
    { color: ART_PALETTE.CYAN, pos: [-21, 8.2, -11], intensity: 175, distance: 30, decay: 1.95 },
    { color: ART_PALETTE.PINK, pos: [21, 8.2, -5], intensity: 175, distance: 30, decay: 1.95 },
    { color: ART_PALETTE.UV_PURPLE, pos: [0, 9.2, -23], intensity: 165, distance: 32, decay: 1.90 },
    { color: ART_PALETTE.AMBER, pos: [-9, 7.2, 15], intensity: 115, distance: 26, decay: 1.95 },
    { color: ART_PALETTE.LIME, pos: [17, 8.0, 17], intensity: 125, distance: 28, decay: 1.95 },
    { color: ART_PALETTE.CYAN, pos: [2, 8.2, 23], intensity: 82, distance: 26, decay: 1.95 },
    // Extras da qualidade alta (localizadas, sem lavar a atmosfera noturna)
    { color: ART_PALETTE.PINK, pos: [-24, 5.5, 6], intensity: 85, distance: 22, decay: 2.0 },
    { color: ART_PALETTE.CYAN, pos: [24, 5.5, -18], intensity: 88, distance: 22, decay: 2.0 },
    { color: ART_PALETTE.AMBER, pos: [-16, 4.8, -24], intensity: 82, distance: 22, decay: 2.0 },
    { color: ART_PALETTE.LIME, pos: [14, 4.8, 4], intensity: 76, distance: 22, decay: 2.0 },
  ];
}

/**
 * Monta pocas de luz neon fortes no chao, lavagens de cor nas paredes/teto e feixes de janela
 * (zero luz real extra, custo minimo de GPU em 60 FPS).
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

  // Pocas de luz neon fortes no chao (foco cyberpunk + garante claridade jogavel em todos os spawns 1/4/7/9/11)
  const floorPools = mapId === 'treino'
    ? [
        { x: -77, z: -48, rx: 16, rz: 18, color: ART_PALETTE.AMBER, op: 0.42 },
        { x: -77, z: -22, rx: 15, rz: 16, color: ART_PALETTE.PINK, op: 0.30 },
        { x: -77, z: 12, rx: 16, rz: 20, color: ART_PALETTE.CYAN, op: 0.34 },
        { x: 77, z: 40, rx: 16, rz: 20, color: ART_PALETTE.CYAN, op: 0.40 },
        { x: 77, z: 12, rx: 16, rz: 20, color: ART_PALETTE.PINK, op: 0.42 },
        { x: 77, z: -18, rx: 16, rz: 20, color: ART_PALETTE.LIME, op: 0.36 },
        { x: 77, z: -64, rx: 20, rz: 22, color: ART_PALETTE.CYAN, op: 0.44 }, // spawn 11 (Tinta UV)
        { x: 46, z: -77, rx: 22, rz: 18, color: ART_PALETTE.PINK, op: 0.44 }, // spawn 7 (dash)
        { x: -55, z: 77, rx: 14, rz: 12, color: ART_PALETTE.CYAN, op: 0.14 }, // spawn 1/10 (chao contido p/ F5-11)
        { x: 20, z: 77, rx: 14, rz: 12, color: ART_PALETTE.LIME, op: 0.14 }, // spawn 3 (contraste F5-11)
        { x: -16, z: -77, rx: 22, rz: 16, color: ART_PALETTE.UV_PURPLE, op: 0.34 },
      ]
    : [
        { x: -10, z: 14, rx: 12, rz: 11, color: ART_PALETTE.AMBER, op: 0.34 },
        { x: -20, z: -10, rx: 14, rz: 18, color: ART_PALETTE.CYAN, op: 0.44 },
        { x: 20, z: -6, rx: 14, rz: 18, color: ART_PALETTE.PINK, op: 0.44 },
        { x: 16, z: 17, rx: 13, rz: 12, color: ART_PALETTE.LIME, op: 0.36 },
        { x: 0, z: -21, rx: 16, rz: 12, color: ART_PALETTE.UV_PURPLE, op: 0.40 },
      ];

  // Lavagens neon focadas nas paredes ao redor dos tubos verticais e letreiros
  const wallWashes = mapId === 'treino'
    ? [
        { x: 98.8, y: 10, z: 36, ry: -Math.PI / 2, w: 22, h: 11, color: ART_PALETTE.CYAN, op: 0.32 },
        { x: 55.3, y: 10, z: 24, ry: Math.PI / 2, w: 22, h: 11, color: ART_PALETTE.PINK, op: 0.32 },
        { x: 98.8, y: 10, z: 4, ry: -Math.PI / 2, w: 22, h: 11, color: ART_PALETTE.PINK, op: 0.32 },
        { x: 55.3, y: 10, z: -18, ry: Math.PI / 2, w: 22, h: 11, color: ART_PALETTE.LIME, op: 0.30 },
        { x: -98.8, y: 9.5, z: -40, ry: Math.PI / 2, w: 22, h: 11, color: ART_PALETTE.AMBER, op: 0.34 },
        { x: -55.3, y: 9.5, z: -38, ry: -Math.PI / 2, w: 22, h: 11, color: ART_PALETTE.PINK, op: 0.28 },
        { x: 48, y: 9.5, z: -98.8, ry: 0, w: 28, h: 12, color: ART_PALETTE.PINK, op: 0.34 },
        { x: 98.8, y: 9.5, z: -64, ry: -Math.PI / 2, w: 24, h: 12, color: ART_PALETTE.CYAN, op: 0.34 },
      ]
    : [
        { x: 0, y: 11, z: -28.85, ry: 0, w: 22, h: 11, color: ART_PALETTE.UV_PURPLE, op: 0.32 },
        { x: -28.85, y: 10, z: -10, ry: Math.PI / 2, w: 20, h: 10, color: ART_PALETTE.CYAN, op: 0.34 },
        { x: 28.85, y: 10, z: -4, ry: -Math.PI / 2, w: 20, h: 10, color: ART_PALETTE.PINK, op: 0.34 },
        { x: -28.85, y: 8, z: 12, ry: Math.PI / 2, w: 16, h: 9, color: ART_PALETTE.AMBER, op: 0.28 },
        { x: 28.85, y: 8, z: 16, ry: -Math.PI / 2, w: 16, h: 9, color: ART_PALETTE.LIME, op: 0.28 },
      ];

  const rays = mapId === 'treino'
    ? [
        { x: 93, y: 9.8, z: 32, w: 6.4, h: 15.5, ry: -Math.PI / 2, tiltZ: 0.34, color: '#4af0ff', op: 0.24 },
        { x: 93, y: 9.8, z: -12, w: 6.4, h: 15.5, ry: -Math.PI / 2, tiltZ: 0.34, color: '#ff5ce0', op: 0.22 },
        { x: -93, y: 9.8, z: -44, w: 6.4, h: 15.5, ry: Math.PI / 2, tiltZ: -0.34, color: '#ffd588', op: 0.24 },
      ]
    : [
        { x: -23.5, y: 9.8, z: -10, w: 6.4, h: 15.0, ry: Math.PI / 2, tiltZ: -0.38, color: '#4af0ff', op: 0.26 },
        { x: -23.5, y: 9.8, z: 10, w: 6.0, h: 15.0, ry: Math.PI / 2, tiltZ: -0.38, color: '#ffd588', op: 0.24 },
        { x: 23.5, y: 9.8, z: -8, w: 6.4, h: 15.0, ry: -Math.PI / 2, tiltZ: 0.38, color: '#ff5ce0', op: 0.26 },
        { x: 0, y: 9.8, z: -23.5, w: 7.0, h: 15.0, ry: 0, tiltX: 0.38, color: '#9c70ff', op: 0.24 },
      ];

  const dummy = new THREE.Object3D();
  const byMat = new Map();
  const pushQuad = (mat, x, y, z, rx, ry, rz, sx, sy) => {
    let list = byMat.get(mat);
    if (!list) {
      list = [];
      byMat.set(mat, list);
    }
    list.push({ x, y, z, rx, ry, rz, sx, sy });
  };

  if (quality !== 'baixa') {
    for (const p of floorPools) {
      pushQuad(getPoolMat(p.color, p.op), p.x, 0.025, p.z, -Math.PI / 2, 0, 0, p.rx, p.rz);
    }
    for (const w of wallWashes) {
      pushQuad(getPoolMat(w.color, w.op), w.x, w.y, w.z, 0, w.ry, 0, w.w, w.h);
    }
    for (const r of rays) {
      for (const cross of [0, 0.55]) {
        pushQuad(getRayMat(r.color, r.op), r.x, r.y, r.z, r.tiltX ?? 0, (r.ry ?? 0) + cross, r.tiltZ ?? 0, r.w, r.h);
      }
    }
  }

  for (const [mat, list] of byMat) {
    const inst = new THREE.InstancedMesh(unitPlane, mat, list.length);
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(it.rx, it.ry, it.rz);
      dummy.scale.set(it.sx, it.sy, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.frustumCulled = false;
    group.add(inst);
  }

  return group;
}

/** Ajusta materiais de teto, vigas, chao e LEDs para o galpao cyberpunk noturno de alto contraste. */
function applyNightNeonMaterials(scene, isTreino, quality = 'media') {
  const isLow = quality === 'baixa';
  const seen = new Set();
  const visitMat = (mat) => {
    if (!mat || seen.has(mat)) return;
    seen.add(mat);
    const role = mat.userData?.artRole;
    if (!role) return;

    if (role === 'ceiling') {
      mat.emissive?.setHex(isTreino ? 0x101422 : 0x0b0e18);
      mat.emissiveIntensity = isLow ? 0.22 : (isTreino ? 0.11 : 0.07);
      if ('envMapIntensity' in mat) mat.envMapIntensity = 1.65;
    } else if (role === 'beam' || role === 'pipe') {
      mat.emissive?.setHex(0x080a10);
      mat.emissiveIntensity = 0.06;
      if ('envMapIntensity' in mat) mat.envMapIntensity = 2.4;
    } else if (role === 'floor') {
      if (isLow) {
        mat.color?.setHex(0xd4dce8);
        mat.emissive?.setHex(0x161a28);
        mat.emissiveIntensity = 0.30;
      } else {
        mat.color?.setHex(isTreino ? 0x868ea0 : 0x788092);
        if ('metalness' in mat) mat.metalness = isTreino ? 0.30 : 0.32;
        if ('envMapIntensity' in mat) mat.envMapIntensity = isTreino ? 2.55 : 2.75;
      }
    } else if (role === 'windowGlass') {
      mat.color?.setHex(0x5288ff);
    } else if (role === 'ledTube' && mat.userData.ledColor === 'purple') {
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
 * Configura a iluminacao cyberpunk noturna (ETAPA C / F5-05): ambiente escuro movido a neon,
 * reflexo umido forte no piso e jogadores mantidos em #1 no teste em cinza.
 */
export function applySubsoloLighting(scene, map, renderer = null) {
  const mapId = map?.id ?? 'sandbox';
  const isTreino = mapId === 'treino';
  const quality = getArtQuality();

  // Ambiente escuro de galpao cyberpunk noturno: o neon comanda o visual, com sombras reais entre zonas.
  // Em qualidade baixa (sem envMap/pocas), compensa luz difusa para manter paredes e piso bem legiveis.
  const isLow = quality === 'baixa';
  const bg = isTreino ? 0x070912 : 0x05060c;
  const fogDensity = isTreino ? 0.0052 : 0.0074;
  const hemiSky = isTreino ? 0x3b4872 : 0x2c365c;
  const hemiGround = isTreino ? 0x14131e : 0x0d0c16;
  const hemiBase = (isTreino ? 0.28 : 0.19) * (isLow ? 2.5 : 1);
  const dirColor = isTreino ? 0x9ab2f0 : 0x849ce0;
  const dirBase = (isTreino ? 0.18 : 0.12) * (isLow ? 2.1 : 1);
  const dirPos = isTreino ? [16, 24, 14] : [18, 22, -16];

  if (renderer) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
  }

  scene.background = new THREE.Color(bg);
  scene.fog = new THREE.FogExp2(bg, fogDensity);

  const envMap = quality === 'baixa' ? null : createSubsoloEnvMap(renderer);
  if (envMap) scene.environment = envMap;

  applyNightNeonMaterials(scene, isTreino, quality);
  const maxAnisotropy = applyMaxAnisotropyToScene(scene, renderer);

  const hemi = new THREE.HemisphereLight(hemiSky, hemiGround, hemiBase * artSettings.brightness);
  const sun = new THREE.DirectionalLight(dirColor, dirBase * artSettings.brightness);
  sun.position.set(dirPos[0], dirPos[1], dirPos[2]);
  scene.add(hemi, sun);

  const specs = zoneLightsForMap(mapId);
  const maxPoints = quality === 'baixa' ? 2 : quality === 'media' ? Math.min(4, specs.length) : Math.min(16, specs.length);
  const pointLights = [];
  for (let i = 0; i < maxPoints; i++) {
    const s = specs[i];
    const light = new THREE.PointLight(s.color, s.intensity * artSettings.brightness, s.distance, s.decay ?? 1.58);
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

  return { hemi, sun, pointLights, atmosphere, envMap, maxAnisotropy };
}
