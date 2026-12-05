// Iluminação de galpão abandonado com atmosfera e claridade garantida (ETAPA C / F5-05).
// Poucas luzes dinâmicas reais (4 a 6 PointLights no máximo), o resto em quads/feixes aditivos
// baratos (god rays de janelas, poças de luz no chão, lavagem de cor dos LEDs por zona) +
// envMap estático leve para reflexo dos LEDs nas poças molhadas do chão e nas vigas (60 FPS).
import * as THREE from 'three';
import { ART_PALETTE, artSettings, getArtQuality, onArtSettingsChange } from '../config/artPalette.js';

/** Cria um envMap estático 128x128 com tubos de LED e janelas no teto para reflexos baratos nas poças. */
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
    // Ordem CubeTexture: +x, -x, +y (teto com LEDs!), -y (chão), +z, -z
    const makeWall = (c1, c2) => faceCanvas((ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#5a5078');
      g.addColorStop(0.5, '#3d3554');
      g.addColorStop(1, '#4c4459');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      // Faixas luminosas de janela e LED refletíveis nas poças
      ctx.fillStyle = c1;
      ctx.fillRect(10, 14, 46, 12);
      ctx.fillStyle = c2;
      ctx.fillRect(70, 18, 46, 10);
    });
    const topFace = faceCanvas((ctx, w, h) => {
      ctx.fillStyle = '#4f4866';
      ctx.fillRect(0, 0, w, h);
      // Tubos de LED coloridos no teto para brilhar nas poças molhadas do chão!
      const tubes = [
        { x: 14, y: 18, w: 42, h: 7, c: '#c4b0ff' },
        { x: 70, y: 24, w: 44, h: 7, c: '#ff7be8' },
        { x: 16, y: 62, w: 46, h: 7, c: '#7af5ff' },
        { x: 68, y: 74, w: 46, h: 7, c: '#7da6ff' },
        { x: 34, y: 102, w: 54, h: 7, c: '#ffdf9a' },
      ];
      for (const t of tubes) {
        ctx.fillStyle = t.c;
        ctx.fillRect(t.x, t.y, t.w, t.h);
      }
    });
    const botFace = faceCanvas((ctx, w, h) => {
      ctx.fillStyle = '#5c5468';
      ctx.fillRect(0, 0, w, h);
    });
    const cube = new THREE.CubeTexture([
      makeWall('#ff7be8', '#7af5ff'),
      makeWall('#7af5ff', '#ffcf7a'),
      topFace,
      botFace,
      makeWall('#7da6ff', '#c4b0ff'),
      makeWall('#ff7be8', '#ffcf7a'),
    ]);
    cube.colorSpace = THREE.SRGBColorSpace;
    cube.needsUpdate = true;
    return cube;
  } catch {
    return null;
  }
}

/** Textura radial suave para poças de luz no chão e lavagens de cor dos LEDs (aditiva, barata). */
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
  vg.addColorStop(0, 'rgba(255,255,255,0.68)');
  vg.addColorStop(0.45, 'rgba(255,255,255,0.24)');
  vg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, 128, 256);

  // Atenua suavemente nas bordas esquerda e direita para não parecer retângulo duro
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

/** Zonas de luz pontual reais (estritamente 4 a 6 no máximo por mapa para 60 FPS). */
function zoneLightsForMap(mapId) {
  if (mapId === 'treino') {
    return [
      // Zona Azul/Ciano (corredor norte, estações 1-3)
      { color: ART_PALETTE.CYAN, pos: [-25, 11, 77], intensity: 68, distance: 65 },
      { color: ART_PALETTE.ELECTRIC_BLUE, pos: [30, 11, 77], intensity: 72, distance: 65 },
      // Zona Rosa/Roxo UV (corredor leste, estações 4-6)
      { color: ART_PALETTE.PINK, pos: [77, 11, 24], intensity: 72, distance: 65 },
      { color: ART_PALETTE.UV_PURPLE, pos: [77, 11, -24], intensity: 72, distance: 65 },
      // Zona Azul/Rosa (corredor sul, estações 7-8)
      { color: ART_PALETTE.ELECTRIC_BLUE, pos: [-12, 11, -77], intensity: 68, distance: 65 },
      // Zona Âmbar quente de serviço (corredor oeste, estação 9 escada + alvos)
      { color: ART_PALETTE.AMBER, pos: [-77, 9, -38], intensity: 74, distance: 65 },
    ];
  }
  // Sandbox: 6 luzes reais distribuídas entre azul/ciano (norte), rosa/UV (sul/meio) e âmbar de serviço
  return [
    { color: ART_PALETTE.CYAN, pos: [-19, 9.5, -14], intensity: 52, distance: 44 },
    { color: ART_PALETTE.ELECTRIC_BLUE, pos: [19, 9.5, -6], intensity: 54, distance: 44 },
    { color: ART_PALETTE.PINK, pos: [0, 10, 16], intensity: 50, distance: 44 },
    { color: ART_PALETTE.UV_PURPLE, pos: [-3, 10, -2], intensity: 52, distance: 46 },
    { color: ART_PALETTE.AMBER, pos: [-6, 7.5, 8], intensity: 48, distance: 38 },
    { color: ART_PALETTE.AMBER, pos: [21, 9.0, 20], intensity: 48, distance: 38 },
  ];
}

/**
 * Monta os feixes de luz ("god rays" baratos), poças de luz no chão e lavagens aditivas de cor
 * dos LEDs por zona (zero luz real extra, custo mínimo de GPU).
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

  // Poças de luz no chão + lavagem de cor nas paredes e teto ao redor das zonas LED
  const floorPools = mapId === 'treino'
    ? [
        { x: -77, z: -48, rx: 14, rz: 16, color: ART_PALETTE.AMBER, op: 0.24 }, // escada estação 9
        { x: -77, z: 12, rx: 16, rz: 20, color: ART_PALETTE.AMBER, op: 0.20 }, // área de alvos
        { x: 77, z: 28, rx: 15, rz: 22, color: ART_PALETTE.PINK, op: 0.22 }, // corredor corrida parede 4
        { x: 77, z: -16, rx: 15, rz: 18, color: ART_PALETTE.UV_PURPLE, op: 0.24 }, // torre 5/6
        { x: -60, z: 77, rx: 18, rz: 16, color: ART_PALETTE.CYAN, op: 0.20 }, // estação 1
        { x: 24, z: 77, rx: 18, rz: 16, color: ART_PALETTE.ELECTRIC_BLUE, op: 0.20 }, // estação 3
        { x: -16, z: -77, rx: 22, rz: 16, color: ART_PALETTE.PINK, op: 0.20 }, // estação 8
      ]
    : [
        { x: 0, z: 16, rx: 16, rz: 14, color: ART_PALETTE.PINK, op: 0.20 }, // zona rosa (spawn sul)
        { x: -18, z: -10, rx: 15, rz: 18, color: ART_PALETTE.CYAN, op: 0.22 }, // zona ciano (corredor oeste)
        { x: 18, z: -6, rx: 15, rz: 18, color: ART_PALETTE.ELECTRIC_BLUE, op: 0.22 }, // zona azul (corredor leste)
        { x: -6, z: 8, rx: 12, rz: 12, color: ART_PALETTE.AMBER, op: 0.24 }, // refletor âmbar (escada)
        { x: 0, z: -18, rx: 18, rz: 12, color: ART_PALETTE.UV_PURPLE, op: 0.22 }, // fundo norte
        { x: 14, z: 18, rx: 14, rz: 12, color: ART_PALETTE.AMBER, op: 0.22 }, // zona salto leste
      ];

  for (const p of floorPools) {
    const m = new THREE.Mesh(unitPlane, getPoolMat(p.color, p.op));
    m.rotation.x = -Math.PI / 2;
    m.position.set(p.x, 0.025, p.z);
    m.scale.set(p.rx, p.rz, 1);
    group.add(m);
  }

  // Lavagem de cor suave nas paredes (glow barato ao redor dos LEDs de zona e luminárias âmbar)
  const wallWashes = mapId === 'treino'
    ? [
        { x: 98.8, y: 12, z: 24, ry: -Math.PI / 2, w: 28, h: 14, color: ART_PALETTE.PINK, op: 0.18 },
        { x: 55.3, y: 12, z: 24, ry: Math.PI / 2, w: 28, h: 14, color: ART_PALETTE.UV_PURPLE, op: 0.18 },
        { x: -98.8, y: 10, z: -40, ry: Math.PI / 2, w: 26, h: 13, color: ART_PALETTE.AMBER, op: 0.20 },
        { x: -55.3, y: 10, z: -40, ry: -Math.PI / 2, w: 26, h: 13, color: ART_PALETTE.UV_PURPLE, op: 0.16 },
      ]
    : [
        { x: 0, y: 12, z: -28.85, ry: 0, w: 26, h: 13, color: ART_PALETTE.CYAN, op: 0.17 },
        { x: -28.85, y: 11, z: -6, ry: Math.PI / 2, w: 24, h: 12, color: ART_PALETTE.UV_PURPLE, op: 0.18 },
        { x: 28.85, y: 11, z: -4, ry: -Math.PI / 2, w: 24, h: 12, color: ART_PALETTE.PINK, op: 0.18 },
        { x: -28.85, y: 7, z: 10, ry: Math.PI / 2, w: 16, h: 10, color: ART_PALETTE.AMBER, op: 0.18 },
        { x: 28.85, y: 7, z: 18, ry: -Math.PI / 2, w: 16, h: 10, color: ART_PALETTE.AMBER, op: 0.18 },
      ];

  for (const w of wallWashes) {
    const m = new THREE.Mesh(unitPlane, getPoolMat(w.color, w.op));
    m.position.set(w.x, w.y, w.z);
    m.rotation.y = w.ry;
    m.scale.set(w.w, w.h, 1);
    group.add(m);
  }

  // Feixes de luz ("god rays" baratos) descendo das janelas quebradas altas (desligado só na qualidade baixa)
  if (quality !== 'baixa') {
    const rays = mapId === 'treino'
      ? [
          { x: 93, y: 9.8, z: 26, w: 6.2, h: 15.5, ry: -Math.PI / 2, tiltZ: 0.34, color: '#9ab6ff', op: 0.15 },
          { x: 93, y: 9.8, z: -18, w: 6.2, h: 15.5, ry: -Math.PI / 2, tiltZ: 0.34, color: '#c4a8ff', op: 0.14 },
          { x: -93, y: 9.8, z: -44, w: 6.2, h: 15.5, ry: Math.PI / 2, tiltZ: -0.34, color: '#ffdf9e', op: 0.16 },
          { x: -93, y: 9.8, z: 12, w: 6.2, h: 15.5, ry: Math.PI / 2, tiltZ: -0.34, color: '#9ab6ff', op: 0.14 },
        ]
      : [
          { x: -23.5, y: 9.8, z: -10, w: 6.2, h: 15.0, ry: Math.PI / 2, tiltZ: -0.38, color: '#9bb8ff', op: 0.15 },
          { x: -23.5, y: 9.8, z: 10, w: 5.8, h: 15.0, ry: Math.PI / 2, tiltZ: -0.38, color: '#ffdf9e', op: 0.15 },
          { x: 23.5, y: 9.8, z: -8, w: 6.2, h: 15.0, ry: -Math.PI / 2, tiltZ: 0.38, color: '#cfa8ff', op: 0.15 },
          { x: 0, y: 9.8, z: -23.5, w: 6.8, h: 15.0, ry: 0, tiltX: 0.38, color: '#9ad8ff', op: 0.15 },
        ];

    for (const r of rays) {
      // Dois planos cruzados levemente para o feixe aparecer de qualquer ângulo sem virar placa fina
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

/**
 * Configura toda a iluminação atmosférica de galpão abandonado (ETAPA C / F5-05).
 * Chamada única em src/main.js: mantém jogadores como o elemento mais visível da tela.
 */
export function applySubsoloLighting(scene, map, renderer = null) {
  const mapId = map?.id ?? 'sandbox';
  const quality = getArtQuality();

  // Fundo e névoa leve e colorida para profundidade sem lavar os jogadores
  scene.background = new THREE.Color(0x3a3250);
  scene.fog = new THREE.FogExp2(0x3a3250, mapId === 'treino' ? 0.0040 : 0.0054);

  // Reflexo estático barato de LEDs para as poças molhadas do chão e vigas metálicas
  const envMap = createSubsoloEnvMap(renderer);
  if (envMap) scene.environment = envMap;

  // Luz base: céu azul-arroxeado + chão âmbar frio + 1 refletor direcional de serviço
  const hemiBase = 1.62;
  const dirBase = 1.12;
  const hemi = new THREE.HemisphereLight(0xa2acff, 0x9c8e7e, hemiBase * artSettings.brightness);
  const sun = new THREE.DirectionalLight(0xf6f1ff, dirBase * artSettings.brightness);
  sun.position.set(14, 24, 12);
  scene.add(hemi, sun);

  // Máximo 4 a 6 luzes pontuais dinâmicas reais por mapa (2 na qualidade baixa)
  const specs = zoneLightsForMap(mapId);
  const maxPoints = quality === 'baixa' ? 2 : specs.length;
  const pointLights = [];
  for (let i = 0; i < maxPoints; i++) {
    const s = specs[i];
    const light = new THREE.PointLight(s.color, s.intensity * artSettings.brightness, s.distance, 1.45);
    light.position.set(s.pos[0], s.pos[1], s.pos[2]);
    scene.add(light);
    pointLights.push({ light, base: s.intensity });
  }

  // Feixes de luz, poças de luz no chão e lavagens aditivas de cor dos LEDs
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
