// Poeira flutuando nos feixes de luz e perto dos neons (art/poeira-1).
// - 1 unica chamada de desenho (InstancedMesh com shader TSL em MeshBasicNodeMaterial).
// - Ate 2.000 particulas pre-alocadas uma vez na abertura (zero alocacao por quadro, zero upload por quadro).
// - Movimento e brilho calculados na GPU (1 unico uniform uTime): custo de CPU < 0,01 ms/quadro.
// - Apenas 3 atributos por instancia (total 6 vertex buffers, abaixo do limite 8 do WebGPU).
// - Le opcionalmente scene.userData.feixesLuz (Executor Visual, src/world/nevoaFeixes.js) via setBeams();
//   se nao existir, usa beamsForMap(mapId) como reserva sem conflito.
// - Aparece mais dentro dos feixes de luz e some fora deles; "menos e mais" para nao tampar jogadores.
// - Menos particulas na qualidade baixa; some completamente com ?reduzir=1 / ?reduzir-efeitos=1.
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  uniform, instancedBufferAttribute, positionLocal, uv,
  modelViewMatrix, cameraProjectionMatrix,
  vec2, vec3, vec4, float, sin, cos, fract, length, smoothstep, max, mix,
} from 'three/tsl';
import { semTonsDeFilme } from './semTonsDeFilme.js';
import { createSeededRng } from './graffiti.js';
import { POEIRA_AR, adaptBeams, beamsForMap, dustCountFor } from '../config/poeiraAr.js';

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

    const spanY = Math.max(1.5, b.topY - b.bottomY);
    const hFrac = Math.pow(rng(), 0.90);
    const y = b.topY - hFrac * spanY;
    const baseAxisX = b.x + (b.slantX ?? 0) * hFrac;
    const baseAxisZ = b.z + (b.slantZ ?? 0) * hFrac;

    let px;
    let pz;
    let axisX;
    let axisZ;
    let coneR;

    if (b.kind === 'strip') {
      // Feixe em fatia de luminaria de teto (comprimento ao longo de X local, largura em Z local, girado por rotY)
      const halfLen = (b.rTopLen ?? b.rTop) + ((b.rBottomLen ?? b.rBottom) - (b.rTopLen ?? b.rTop)) * hFrac;
      const halfWid = b.rTop + (b.rBottom - b.rTop) * hFrac;
      const along = (rng() * 2 - 1) * halfLen * 0.92;
      const across = (rng() * 2 - 1) * halfWid * 1.18;
      const c = Math.cos(b.rotY ?? 0);
      const s = Math.sin(b.rotY ?? 0);
      // Ponto mais proximo na linha central da luminaria: mascara radial mede a largura real da fatia
      axisX = baseAxisX + along * c;
      axisZ = baseAxisZ - along * s;
      px = axisX + across * s;
      pz = axisZ + across * c;
      coneR = Math.max(0.6, halfWid);
    } else {
      // Feixe conico (foco neon ou janela)
      coneR = Math.max(0.6, b.rTop + (b.rBottom - b.rTop) * hFrac);
      const radial = Math.sqrt(rng()) * coneR * 1.22;
      const angle = rng() * Math.PI * 2;
      axisX = baseAxisX;
      axisZ = baseAxisZ;
      px = axisX + Math.cos(angle) * radial;
      pz = axisZ + Math.sin(angle) * radial;
    }

    // Suaviza perto do teto e perto do chao (sem corte seco)
    const vTop = Math.min(1, hFrac / 0.12);
    const vBot = Math.min(1, (1 - hFrac) / 0.18);
    const vFade = vTop * vBot;

    const i4 = i * 4;
    originArr[i4] = px;
    originArr[i4 + 1] = y;
    originArr[i4 + 2] = pz;
    originArr[i4 + 3] = POEIRA_AR.SIZE_MIN + rng() * (POEIRA_AR.SIZE_MAX - POEIRA_AR.SIZE_MIN);

    beamArr[i4] = axisX;
    beamArr[i4 + 1] = axisZ;
    beamArr[i4 + 2] = coneR;
    beamArr[i4 + 3] = vFade;

    COLOR_TMP.set(b.color).lerp(WHITE_TINT, 0.30);
    const lum = (0.68 + rng() * 0.32) * POEIRA_AR.GLOW_SCALE;
    colorArr[i4] = COLOR_TMP.r * lum;
    colorArr[i4 + 1] = COLOR_TMP.g * lum;
    colorArr[i4 + 2] = COLOR_TMP.b * lum;
    colorArr[i4 + 3] = rng() * Math.PI * 2;
  }
}

/**
 * Cria o sistema de poeira no ar em 1 unica chamada de desenho (InstancedMesh + TSL).
 * Le scene.userData.feixesLuz automaticamente quando existir; senao usa beamsForMap(mapId).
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

  const sceneBeams = Array.isArray(scene?.userData?.feixesLuz) && scene.userData.feixesLuz.length > 0
    ? scene.userData.feixesLuz
    : null;
  let sourceRef = beams ?? sceneBeams;
  let activeBeams = adaptBeams(sourceRef);
  let usingExternalBeams = activeBeams.length > 0;
  if (!usingExternalBeams) activeBeams = beamsForMap(mapId);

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
  const baseSize = aOrigin.w;
  // Variacao deterministica de amplitude a partir da fase (economiza vertex buffers)
  const hRand = fract(sin(phase.mul(12.9898)).mul(43758.5453));
  const driftAmp = float(POEIRA_AR.DRIFT_AMP_MIN).add(hRand.mul(POEIRA_AR.DRIFT_AMP_MAX - POEIRA_AR.DRIFT_AMP_MIN));
  const driftY = float(0.28).add(hRand.mul(0.32));

  // Movimento lento e quase parado (flutua suavemente no ar)
  const worldX = aOrigin.x.add(sin(uTime.mul(0.24).add(phase)).mul(driftAmp));
  const worldY = aOrigin.y.add(sin(uTime.mul(0.16).add(phase.mul(1.7))).mul(driftY));
  const worldZ = aOrigin.z.add(cos(uTime.mul(0.21).add(phase.mul(1.31))).mul(driftAmp));
  const worldPos = vec3(worldX, worldY, worldZ);

  // Mascara do feixe: mais visivel dentro do feixe de luz, some suavemente fora dele
  const distAxis = length(vec2(worldX.sub(aBeam.x), worldZ.sub(aBeam.y)));
  const coneRadius = aBeam.z;
  const verticalMask = aBeam.w;
  const radialMask = smoothstep(coneRadius.mul(1.18), coneRadius.mul(0.42), distAxis);
  const shimmer = float(0.76).add(float(0.24).mul(sin(uTime.mul(0.55).add(phase.mul(2.3)))));

  // Billboard em view-space + leve destaque perto da camera (3..15 m), sumindo bem perto do olho (< 2.6 m)
  const mvCenter = modelViewMatrix.mul(vec4(worldPos, 1.0));
  const camDist = mvCenter.z.negate();
  const nearFade = smoothstep(float(POEIRA_AR.NEAR_FADE_START), float(POEIRA_AR.NEAR_FADE_END), camDist);
  const farFade = smoothstep(float(POEIRA_AR.FAR_FADE_END), float(POEIRA_AR.FAR_FADE_START), camDist);
  const nearK = smoothstep(float(POEIRA_AR.NEAR_BOOST_END), float(POEIRA_AR.NEAR_BOOST_START), camDist);
  const size = baseSize.mul(mix(float(1.0), float(POEIRA_AR.NEAR_SIZE_BOOST), nearK));
  const nearGlow = mix(float(1.0), float(POEIRA_AR.NEAR_GLOW_BOOST), nearK);
  const billboardView = vec4(mvCenter.xy.add(positionLocal.xy.mul(size)), mvCenter.z, 1.0);

  // Disco suave com nucleo nitido (graos de 2-5 px leem bem dentro dos feixes sem lavar o fundo)
  const r = length(uv().sub(0.5)).mul(2.0);
  const disc = max(float(0.0), float(1.0).sub(r.mul(r)));
  const softDisc = disc.mul(0.55).add(disc.mul(disc).mul(0.45));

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
  mat.colorNode = aColorPhase.xyz.mul(nearGlow);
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

  function setBeams(nextBeams) {
    const adapted = adaptBeams(nextBeams);
    if (adapted.length === 0) return false;
    activeBeams = adapted;
    usingExternalBeams = true;
    sourceRef = nextBeams;
    fillDustAttributes(activeBeams, maxCount, seed, originArr, beamArr, colorArr);
    originAttr.needsUpdate = true;
    beamAttr.needsUpdate = true;
    colorAttr.needsUpdate = true;
    return true;
  }

  return {
    mesh,
    setBeams,
    /** Avanca o tempo da poeira (1 uniform na GPU; zero alocacao e zero upload de buffer). */
    update(dt) {
      // Se scene.userData.feixesLuz foi preenchido depois da criacao, sincroniza uma unica vez
      const latest = scene?.userData?.feixesLuz;
      if (Array.isArray(latest) && latest.length > 0 && latest !== sourceRef) {
        setBeams(latest);
      }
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
    get usingExternalBeams() {
      return usingExternalBeams;
    },
  };
}
