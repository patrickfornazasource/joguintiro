// Carregador de materiais PBR base (CC0 Poly Haven em WebP comprimido 2048/1024/512) 100% padrao
// Three.js (MeshStandardMaterial / MeshPhysicalMaterial, SEM onBeforeCompile e SEM ShaderMaterial,
// pronto para a migracao do renderizador para WebGPU).
// - baixa / media: bases em 1024 + normal/rugosidade 512 (mantem total < 80 MB)
// - alta: bases em 2048 + normal 2048 (tijolo, concreto e teto) + rugosidade 1024 (< 250 MB)
// - mipmaps trilineares completos e anisotropia maxima (renderer.capabilities.getMaxAnisotropy())
// - variacao macro por vertex colors em coordenadas de mundo para evitar repeticao visivel
import * as THREE from 'three';
import { carregarArteKtx2 } from './ktx2.js';

const MIP_FACTOR = 1.34;
const bytesForTex = (size) => Math.round(size * size * 4 * MIP_FACTOR);

/**
 * Blocos de cobertura (conteineres e caixotes, src/world/coverDressing.js): chapa corrugada
 * pintada com ferrugem (tinta neutra tingida em 3 cores), tabuas envelhecidas e ferragens
 * enferrujadas (CC0 Poly Haven).
 */
function coverProfile(quality) {
  const S = '/art/superficies/';
  if (quality === 'baixa') {
    return Object.freeze({
      conteinerCor: `${S}conteiner-cor-cinza-512.webp`,
      conteinerNormal: null,
      conteinerRugosidade: null,
      caixoteCor: `${S}caixote-cor-512.webp`,
      caixoteNormal: null,
      ferrugemCor: `${S}ferrugem-cor-512.webp`,
      ferrugemNormal: null,
      bytes: bytesForTex(512) * 3,
    });
  }
  if (quality === 'media') {
    return Object.freeze({
      conteinerCor: `${S}conteiner-cor-cinza-512.webp`,
      conteinerNormal: `${S}conteiner-normal-512.webp`,
      conteinerRugosidade: null,
      caixoteCor: `${S}caixote-cor-512.webp`,
      caixoteNormal: `${S}caixote-normal-512.webp`,
      ferrugemCor: null, // reaproveita metal base para manter media < 78.5 MB
      ferrugemNormal: null,
      bytes: bytesForTex(512) * 4,
    });
  }
  return Object.freeze({
    conteinerCor: `${S}conteiner-cor-cinza-1024.webp`,
    conteinerNormal: `${S}conteiner-normal-1024.webp`,
    conteinerRugosidade: `${S}conteiner-rugosidade-512.webp`,
    caixoteCor: `${S}caixote-cor-1024.webp`,
    caixoteNormal: `${S}caixote-normal-512.webp`,
    ferrugemCor: `${S}ferrugem-cor-512.webp`,
    ferrugemNormal: null,
    bytes: bytesForTex(1024) * 3 + bytesForTex(512) * 3,
  });
}

/** Catalogo de texturas PBR WebP em public/art/superficies/ por perfil de qualidade. */
export const PBR_PROFILES = Object.freeze({
  baixa: Object.freeze({
    baseSize: 1024,
    // Na qualidade baixa (placas fracas e CI por software), usa so mapas de cor 1024/512 sem normal/roughness
    tijolo: Object.freeze({
      cor: '/art/superficies/tijolo-cor-1024.webp',
      normal: null,
      rugosidade: null,
      bytes: bytesForTex(1024),
    }),
    concreto: Object.freeze({
      cor: '/art/superficies/concreto-cor-1024.webp',
      normal: null,
      rugosidade: null,
      bytes: bytesForTex(1024),
    }),
    teto: Object.freeze({
      cor: '/art/superficies/teto-cor-1024.webp',
      normal: null,
      rugosidade: null,
      bytes: bytesForTex(1024),
    }),
    metal: Object.freeze({
      cor: '/art/superficies/metal-cor-512.webp',
      normal: null,
      rugosidade: null,
      bytes: bytesForTex(512),
    }),
    cobertura: coverProfile('baixa'),
  }),
  media: Object.freeze({
    baseSize: 1024,
    tijolo: Object.freeze({
      cor: '/art/superficies/tijolo-cor-1024.webp',
      normal: '/art/superficies/tijolo-normal-512.webp',
      rugosidade: '/art/superficies/tijolo-rugosidade-512.webp',
      bytes: bytesForTex(1024) + bytesForTex(512) + bytesForTex(512),
    }),
    concreto: Object.freeze({
      cor: '/art/superficies/concreto-cor-1024.webp',
      normal: '/art/superficies/concreto-normal-512.webp',
      rugosidade: '/art/superficies/concreto-rugosidade-512.webp',
      bytes: bytesForTex(1024) + bytesForTex(512) + bytesForTex(512),
    }),
    teto: Object.freeze({
      cor: '/art/superficies/teto-cor-1024.webp',
      normal: '/art/superficies/teto-normal-512.webp',
      rugosidade: '/art/superficies/teto-rugosidade-512.webp',
      bytes: bytesForTex(1024) + bytesForTex(512) + bytesForTex(512),
    }),
    metal: Object.freeze({
      cor: '/art/superficies/metal-cor-512.webp',
      normal: '/art/superficies/metal-normal-512.webp',
      rugosidade: '/art/superficies/metal-rugosidade-512.webp',
      bytes: bytesForTex(512) * 3,
    }),
    cobertura: coverProfile('media'),
  }),
  alta: Object.freeze({
    baseSize: 2048,
    tijolo: Object.freeze({
      cor: '/art/superficies/tijolo-cor-2048.webp',
      normal: '/art/superficies/tijolo-normal-2048.webp',
      rugosidade: '/art/superficies/tijolo-rugosidade-1024.webp',
      bytes: bytesForTex(2048) + bytesForTex(2048) + bytesForTex(1024),
    }),
    concreto: Object.freeze({
      cor: '/art/superficies/concreto-cor-2048.webp',
      normal: '/art/superficies/concreto-normal-2048.webp',
      rugosidade: '/art/superficies/concreto-rugosidade-1024.webp',
      bytes: bytesForTex(2048) + bytesForTex(2048) + bytesForTex(1024),
    }),
    teto: Object.freeze({
      cor: '/art/superficies/teto-cor-2048.webp',
      normal: '/art/superficies/teto-normal-2048.webp',
      rugosidade: '/art/superficies/teto-rugosidade-1024.webp',
      bytes: bytesForTex(2048) + bytesForTex(2048) + bytesForTex(1024),
    }),
    metal: Object.freeze({
      cor: '/art/superficies/metal-cor-1024.webp',
      normal: '/art/superficies/metal-normal-512.webp',
      rugosidade: '/art/superficies/metal-rugosidade-512.webp',
      bytes: bytesForTex(1024) + bytesForTex(512) + bytesForTex(512),
    }),
    cobertura: coverProfile('alta'),
  }),
});

/** Lista unica de todas as URLs de arquivos WebP PBR (usada nos testes). */
export const ALL_PBR_ASSET_URLS = Object.freeze([
  ...new Set(
    Object.values(PBR_PROFILES)
      .flatMap((p) => [
        p.tijolo.cor, p.tijolo.normal, p.tijolo.rugosidade,
        p.concreto.cor, p.concreto.normal, p.concreto.rugosidade,
        p.teto.cor, p.teto.normal, p.teto.rugosidade,
        p.metal.cor, p.metal.normal, p.metal.rugosidade,
        p.cobertura.conteinerCor, p.cobertura.conteinerNormal, p.cobertura.conteinerRugosidade,
        p.cobertura.caixoteCor, p.cobertura.caixoteNormal,
        p.cobertura.ferrugemCor, p.cobertura.ferrugemNormal,
      ])
      .filter(Boolean),
  ),
]);

/** Memoria estimada de GPU (RGBA8 + mipmaps) para os materiais PBR base do perfil. */
export function getPbrBaseBytes(quality = 'media') {
  const p = PBR_PROFILES[quality] ?? PBR_PROFILES.media;
  return p.tijolo.bytes + p.concreto.bytes + p.teto.bytes + p.metal.bytes + p.cobertura.bytes;
}

let sharedLoader = null;
const pbrSetCache = new Map();

function trackPendingArt(delta) {
  if (typeof window !== 'undefined') {
    window.__artPending = Math.max(0, (window.__artPending ?? 0) + delta);
  }
}

function loadPbrTex(url, { isColor = false, channel = 0 } = {}) {
  if (!url) return null;
  if (!sharedLoader) sharedLoader = new THREE.TextureLoader();
  trackPendingArt(1);
  const done = () => trackPendingArt(-1);
  // Cópia comprimida na placa (KTX2) quando disponível; senão o webp de sempre.
  const tex = carregarArteKtx2(url, done) ?? sharedLoader.load(url, done, undefined, done);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = !tex.isCompressedTexture; // a cópia comprimida já traz os mipmaps
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 16; // ajustado para renderer.capabilities.getMaxAnisotropy() ao aplicar luz
  tex.channel = channel;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Carrega e faz cache dos conjuntos PBR WebP para a qualidade pedida.
 * Canais (100% nativos do MeshStandardMaterial/MeshPhysicalMaterial, compativeis com WebGPU):
 * - tijolo: channel 1 (uv1 metrica na parede base e no overlay de pichacao; uv0 fica para pichacao)
 * - teto: channel 1 (uv1 metrica na laje do teto e nas paredes de concreto)
 * - concreto: channel 0 (uv metrica no piso e topos)
 * - metal: channel 0 (vigas, canos, carcacas de luminarias, batentes e corrimoes)
 */
export function getPbrTextureSet(quality = 'media') {
  const q = PBR_PROFILES[quality] ? quality : 'media';
  if (typeof document === 'undefined') return null;
  if (pbrSetCache.has(q)) return pbrSetCache.get(q);

  const p = PBR_PROFILES[q];
  const set = {
    quality: q,
    baseSize: p.baseSize,
    tijolo: {
      cor: loadPbrTex(p.tijolo.cor, { isColor: true, channel: 1, kind: 'color' }),
      normal: loadPbrTex(p.tijolo.normal, { isColor: false, channel: 1, kind: 'normal' }),
      rugosidade: loadPbrTex(p.tijolo.rugosidade, { isColor: false, channel: 1, kind: 'roughness' }),
    },
    concreto: {
      cor: loadPbrTex(p.concreto.cor, { isColor: true, channel: 0, kind: 'color' }),
      normal: loadPbrTex(p.concreto.normal, { isColor: false, channel: 0, kind: 'normal' }),
      rugosidade: loadPbrTex(p.concreto.rugosidade, { isColor: false, channel: 0, kind: 'roughness' }),
    },
    teto: {
      cor: loadPbrTex(p.teto.cor, { isColor: true, channel: 1, kind: 'color' }),
      normal: loadPbrTex(p.teto.normal, { isColor: false, channel: 1, kind: 'normal' }),
      rugosidade: loadPbrTex(p.teto.rugosidade, { isColor: false, channel: 1, kind: 'roughness' }),
    },
    metal: {
      cor: loadPbrTex(p.metal.cor, { isColor: true, channel: 0, kind: 'color' }),
      normal: loadPbrTex(p.metal.normal, { isColor: false, channel: 0, kind: 'normal' }),
      rugosidade: loadPbrTex(p.metal.rugosidade, { isColor: false, channel: 0, kind: 'roughness' }),
    },
    cobertura: {
      conteinerCor: loadPbrTex(p.cobertura.conteinerCor, { isColor: true, channel: 0, kind: 'color' }),
      conteinerNormal: loadPbrTex(p.cobertura.conteinerNormal, { isColor: false, channel: 0, kind: 'normal' }),
      conteinerRugosidade: loadPbrTex(p.cobertura.conteinerRugosidade, { isColor: false, channel: 0, kind: 'roughness' }),
      caixoteCor: loadPbrTex(p.cobertura.caixoteCor, { isColor: true, channel: 0, kind: 'color' }),
      caixoteNormal: loadPbrTex(p.cobertura.caixoteNormal, { isColor: false, channel: 0, kind: 'normal' }),
      ferrugemCor: loadPbrTex(p.cobertura.ferrugemCor, { isColor: true, channel: 0, kind: 'color' }),
      ferrugemNormal: loadPbrTex(p.cobertura.ferrugemNormal, { isColor: false, channel: 0, kind: 'normal' }),
    },
  };

  pbrSetCache.set(q, set);
  return set;
}

/** Ruido 3D suave em coordenadas de mundo para quebrar repeticao de textura via vertex colors (WebGPU-safe). */
function worldMacroNoise(x, y, z) {
  const n1 = Math.sin(x * 0.21 + z * 0.17) * Math.cos(y * 0.19 - x * 0.11);
  const n2 = Math.sin(x * 0.53 - z * 0.47 + y * 0.29) * 0.5;
  const n3 = Math.cos(z * 0.97 + x * 0.79 - y * 0.61) * 0.25;
  const v = 0.5 + (n1 + n2 + n3) * 0.28;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Grava cores por vertice (vertexColors) com variacao organica em coordenadas de mundo e sujeira
 * suave perto do chao/teto. Evita qualquer repeticao visivel sem usar shader customizado.
 */
export function applyWorldMacroVertexColors(geometry, {
  worldOffset = [0, 0, 0],
  rotY = 0,
  rotX = 0,
  strength = 0.24,
  floorAo = false,
} = {}) {
  const pos = geometry.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cosY = Math.cos(rotY);
  const sinY = Math.sin(rotY);
  const cosX = Math.cos(rotX);
  const sinX = Math.sin(rotX);
  const [ox, oy, oz] = worldOffset;

  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i);
    const ly = pos.getY(i);
    const lz = pos.getZ(i);
    // Aplica rotX depois rotY para achar a coordenada real no mundo
    const y1 = ly * cosX - lz * sinX;
    const z1 = ly * sinX + lz * cosX;
    const wx = ox + lx * cosY + z1 * sinY;
    const wy = oy + y1;
    const wz = oz - lx * sinY + z1 * cosY;

    const nA = worldMacroNoise(wx, wy, wz);
    const nB = worldMacroNoise(wx * 1.9 + 11.3, wy * 1.7 + 4.1, wz * 1.9 - 7.7);
    let tone = (1 - strength) + nA * (strength * 1.75);
    tone *= 0.92 + nB * 0.16;
    if (floorAo) {
      // Escurecimento realista de sujeira/umidade perto do rodape
      const ao = wy < 2.2 ? 0.78 + Math.max(0, wy / 2.2) * 0.22 : 1.0;
      tone *= ao;
    }
    const warm = (nB - 0.5) * 0.06;
    colors[i * 3] = Math.max(0.45, Math.min(1.18, tone + warm));
    colors[i * 3 + 1] = Math.max(0.45, Math.min(1.18, tone));
    colors[i * 3 + 2] = Math.max(0.48, Math.min(1.22, tone - warm * 0.8 + 0.02));
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/**
 * Aplica mipmaps completos e anisotropia maxima suportada pela GPU em todas as texturas da cena
 * (corrige borrao do chao, paredes e teto vistos em angulo raso).
 */
export function applyMaxAnisotropyToScene(scene, renderer = null) {
  const maxAniso = Math.max(1, renderer?.capabilities?.getMaxAnisotropy?.() ?? 16);
  const visited = new Set();
  const texSlots = [
    'map',
    'normalMap',
    'roughnessMap',
    'bumpMap',
    'emissiveMap',
    'aoMap',
    'metalnessMap',
    'clearcoatRoughnessMap',
    'clearcoatNormalMap',
  ];

  const tuneTex = (tex) => {
    if (!tex || visited.has(tex) || tex.isCubeTexture) return;
    visited.add(tex);
    tex.anisotropy = maxAniso;
    if (tex.isCompressedTexture) return; // KTX2: mipmaps já vêm prontos no arquivo
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    if (tex.image) tex.needsUpdate = true;
  };

  const visitMat = (mat) => {
    if (!mat) return;
    for (const slot of texSlots) tuneTex(mat[slot]);
  };

  scene.traverse((obj) => {
    if (!obj.material) return;
    if (Array.isArray(obj.material)) obj.material.forEach(visitMat);
    else visitMat(obj.material);
  });

  return maxAniso;
}
