// Poeira flutuando nos feixes de luz e perto dos neons (art/poeira-1).
// - 1 unica chamada de desenho (InstancedMesh com shader TSL em MeshBasicNodeMaterial).
// - Ate 2.000 particulas pre-alocadas uma vez na abertura (zero alocacao por quadro, zero upload por quadro).
// - Movimento e brilho calculados na GPU (1 unico uniform uTime): custo de CPU < 0,01 ms/quadro.
// - Apenas 3 atributos por instancia (total 6 vertex buffers, abaixo do limite 8 do WebGPU).
// - Aparece mais dentro dos feixes de luz e some fora deles; "menos e mais" para nao tampar jogadores.
// - Menos particulas na qualidade baixa; some completamente com ?reduzir=1 / ?reduzir-efeitos=1.
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  uniform, instancedBufferAttribute, positionLocal, uv,
  modelViewMatrix, cameraProjectionMatrix,
  vec2, vec3, vec4, float, sin, cos, fract, length, smoothstep, max, sqrt,
} from 'three/tsl';
import { semTonsDeFilme } from './semTonsDeFilme.js';
import { createSeededRng } from './graffiti.js';
import { POEIRA_AR, beamsForMap, dustCountFor } from '../config/poeiraAr.js';

const COLOR_TMP = new THREE.Color();
const WHITE_TINT = new THREE.Color(0xeef4ff);

/**
 * Popula 3 atributos vec4 por instancia a partir da lista de feixes de luz:
 * - originArr: (x, y, z, size)
 * - beamArr:   (axisX, axisZ, coneRadius, verticalFade)
 * - colorArr:  (r, g, b, phase)
 */
function fillDustAttributes(beams, maxCount, seed, originArr, beamArr, colorArr) {
  const rng = createSeededRng(seed);
  let totalW = 0;
  for (let i = 0; i < beams.length; i++) totalW += Math.max(0.1, beams[i].weight ?? 1);

  for (let i = 0; i < maxCount; i++) {
    let pick = rng() * totalW;
    let b = beams[0];
    for (let j = 0; j < beams.length; j++) {
      pick -= Math.max(0.1, beams[j].weight ?? 1);
      if (pick <= 0) {
        b = beams[j];
        break;
      }
    }

    const spanY = Math.max(2.0, b.topY - b.bottomY);
    const hFrac = Math.pow(rng(), 0.90);
    const y = b.topY - hFrac * spanY;
    const coneR = b.rTop + (b.rBottom - b.rTop) * hFrac;
    // Parte dos graos nasce perto da borda do feixe para entrar e sair suavemente da luz
    const radial = Math.sqrt(rng()) * coneR * 1.25;
    const angle = rng() * Math.PI * 2;
    const axisX = b.x + (b.slantX ?? 0) * hFrac;
    const axisZ = b.z + (b.slantZ ?? 0) * hFrac;

    // Suaviza perto do teto e perto do chao (sem corte seco)
    const vTop = Math.min(1, hFrac / 0.14);
    const vBot = Math.min(1, (1 - hFrac) / 0.22);
    const vFade = vTop * vBot;

    const i4 = i * 4;
    originArr[i4] = axisX + Math.cos(angle) * radial;
    originArr[i4 + 1] = y;
    originArr[i4 + 2] = axisZ + Math.sin(angle) * radial;
    originArr[i4 + 3] = POEIRA_AR.SIZE_MIN + rng() * (POEIRA_AR.SIZE_MAX - POEIRA_AR.SIZE_MIN);

    beamArr[i4] = axisX;
    beamArr[i4 + 1] = axisZ;
    beamArr[i4 + 2] = coneR;
    beamArr[i4 + 3] = vFade;

    COLOR_TMP.set(b.color).lerp(WHITE_TINT, 0.34);
    const lum = (0.62 + rng() * 0.38) * POEIRA_AR.GLOW_SCALE;
    colorArr[i4] = COLOR_TMP.r * lum;
    colorArr[i4 + 1] = COLOR_TMP.g * lum;
    colorArr[i4 + 2] = COLOR_TMP.b * lum;
    colorArr[i4 + 3] = rng() * Math.PI * 2;
  }
}

/**
 * Cria o sistema de poeira no ar em 1 unica chamada de desenho (InstancedMesh + TSL).
 * @param {THREE.Scene} scene
 * @param {{ id?: string } | null} map
 * @param {{ quality?: string, reduced?: boolean, beams?: Array }} [opts]
 */
export function createPoeiraAr(scene, map, { quality = 'media', reduced = false, beams = null } = {}) {
  const mapId = map?.id ?? 'sandbox';
  const seed = mapId === 'treino' ? 7919 : 4993;
  const maxCount = Math.min(POEIRA_AR.MAX_PARTICLES, POEIRA_AR.COUNT.alta[mapId === 'treino' ? 'treino' : 'sandbox']);
  let curQuality = quality;
  let isReduced = !!reduced;
  let elapsed = 0;

  const activeBeams = Array.isArray(beams) && beams.length > 0 ? beams : beamsForMap(mapId);

  const originArr = new Float32Array(maxCount * 4);
  const beamArr = new Float32Array(maxCount * 4);
  const colorArr = new Float32Array(maxCount * 4);

  fillDustAttributes(activeBeams, maxCount, seed, originArr, beamArr, colorArr);

  const originAttr = new THREE.InstancedBufferAttribute(originArr, 4);
  const beamAttr = new THREE.InstancedBufferAttribute(beamArr, 4);
  const colorAttr = new THREE.InstancedBufferAttribute(colorArr, 4);

  const uTime = uniform(0);

  const aOrigin = instancedBufferAttribute(originAttr);
  const aBeam = instancedBufferAttribute(beamAttr);
  const aColorPhase = instancedBufferAttribute(colorAttr);

  const phase = aColorPhase.w;
  const size = aOrigin.w;
  // Variacao deterministica de amplitude e velocidade a partir da fase (economiza vertex buffers)
  const hRand = fract(sin(phase.mul(12.9898)).mul(43758.5453));
  const driftAmp = float(POEIRA_AR.DRIFT_AMP_MIN).add(hRand.mul(POEIRA_AR.DRIFT_AMP_MAX - POEIRA_AR.DRIFT_AMP_MIN));
  const driftY = float(0.28).add(hRand.mul(0.32));

  // Movimento lento e quase parado (flutua suavemente no ar)
  const worldX = aOrigin.x.add(sin(uTime.mul(0.24).add(phase)).mul(driftAmp));
  const worldY = aOrigin.y.add(sin(uTime.mul(0.16).add(phase.mul(1.7))).mul(driftY));
  const worldZ = aOrigin.z.add(cos(uTime.mul(0.21).add(phase.mul(1.31))).mul(driftAmp));
  const worldPos = vec3(worldX, worldY, worldZ);

  // Mascara do feixe: mais visivel dentro do cone de luz, some suavemente fora dele
  const distAxis = length(vec2(worldX.sub(aBeam.x), worldZ.sub(aBeam.y)));
  const coneRadius = aBeam.z;
  const verticalMask = aBeam.w;
  const radialMask = smoothstep(coneRadius.mul(1.12), coneRadius.mul(0.22), distAxis);
  const shimmer = float(0.74).add(float(0.26).mul(sin(uTime.mul(0.55).add(phase.mul(2.3)))));

  // Billboard em view-space (sempre de frente para a camera, 100% WebGPU + WebGL2)
  const mvCenter = modelViewMatrix.mul(vec4(worldPos, 1.0));
  const camDist = mvCenter.z.negate();
  const nearFade = smoothstep(float(POEIRA_AR.NEAR_FADE_START), float(POEIRA_AR.NEAR_FADE_END), camDist);
  const farFade = smoothstep(float(POEIRA_AR.FAR_FADE_END), float(POEIRA_AR.FAR_FADE_START), camDist);
  const billboardView = vec4(mvCenter.xy.add(positionLocal.xy.mul(size)), mvCenter.z, 1.0);

  // Disco suave procedural no fragmento (zero textura extra; centro nitido para graos de 2-4 px)
  const r = length(uv().sub(0.5)).mul(2.0);
  const disc = max(float(0.0), float(1.0).sub(r.mul(r)));
  const softDisc = disc.mul(sqrt(disc));

  const alphaNode = softDisc
    .mul(radialMask)
    .mul(verticalMask)
    .mul(shimmer)
    .mul(nearFade)
    .mul(farFade)
    .mul(float(POEIRA_AR.BEAM_OPACITY));

  const mat = semTonsDeFilme(
    new MeshBasicNodeMaterial({
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  mat.vertexNode = cameraProjectionMatrix.mul(billboardView);
  mat.colorNode = aColorPhase.xyz;
  mat.opacityNode = alphaNode;

  const geom = new THREE.PlaneGeometry(1, 1);
  geom.deleteAttribute('normal'); // nao usada pelo MeshBasicNodeMaterial (economiza 1 vertex buffer no WebGPU)
  const mesh = new THREE.InstancedMesh(geom, mat, maxCount);
  mesh.name = `poeiraAr:${mapId}`;
  mesh.frustumCulled = false;

  const identity = new THREE.Matrix4();
  for (let i = 0; i < maxCount; i++) mesh.setMatrixAt(i, identity);
  mesh.instanceMatrix.needsUpdate = true;

  scene.add(mesh);

  function applyState() {
    const active = dustCountFor(mapId, curQuality, isReduced);
    mesh.count = Math.min(maxCount, active);
    mesh.visible = !isReduced && mesh.count > 0;
  }
  applyState();

  return {
    mesh,
    /** Avanca o tempo da poeira (1 uniform na GPU; zero alocacao e zero upload de buffer). */
    update(dt) {
      if (!mesh.visible) return;
      const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
      elapsed += safeDt;
      uTime.value = elapsed;
    },
    /** Troca a qualidade sem recriar objetos nem shaders (menos particulas em baixa). */
    setQuality(q) {
      curQuality = q;
      applyState();
    },
    /** Com ?reduzir=1 a poeira some completamente. */
    setReduced(on) {
      isReduced = !!on;
      applyState();
    },
    /** Permite plugar a lista definitiva de feixes do Executor Visual quando pronta. */
    setBeams(nextBeams) {
      if (!Array.isArray(nextBeams) || nextBeams.length === 0) return;
      fillDustAttributes(nextBeams, maxCount, seed, originArr, beamArr, colorArr);
      originAttr.needsUpdate = true;
      beamAttr.needsUpdate = true;
      colorAttr.needsUpdate = true;
    },
    get count() {
      return mesh.visible ? mesh.count : 0;
    },
    get maxCount() {
      return maxCount;
    },
    get visible() {
      return mesh.visible;
    },
    get beamCount() {
      return activeBeams.length;
    },
  };
}
