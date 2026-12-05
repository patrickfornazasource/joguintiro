// Desenho da Tinta UV acesa (F4-02, F5-06). Só imagem: aceso ou apagado é regra de shared/uv/paint.js.
// Apagado, o bloco não aparece (só o contorno do ?ver-uv=1, desenhado em mapRenderer.js); aceso,
// aparece em roxo UV que brilha sozinho.
//
// F5-06 (ESTETICA.md, "Tinta UV"):
// - acende de dentro para fora a partir do ponto de contato da aura (shared/uv/paint.js,
//   uvContactPoint): uma esfera que cresce do ponto até o canto mais longe do bloco em
//   UV_LIT_FX.REVEAL_TIME, com uma faixa mais clara na frente. O bloco já é sólido desde o primeiro
//   instante (a regra não espera o desenho);
// - cintila: o brilho do bloco oscila um pouco e cada pontinho da superfície apaga e volta devagar;
// - pisca antes de apagar: a regra é a da F4-04 (shared/uv/paint.js, uvWarnState); aqui só se usa o
//   brilho (`level`) que ela devolve.
// O brilho nunca passa do aceso normal (a frente só puxa a cor para o branco, sem clarear), para a
// Tinta UV ficar abaixo de jogadores e tiros na ordem de destaque.
//
// Tudo é criado ao abrir o jogo (uma peça e dois materiais por bloco) e só muda de visibilidade e de
// números (uniforms) depois: nada de objeto, forma ou programa de desenho novo no meio da partida.
// Todos os blocos usam o mesmo programa de desenho (mesmo customProgramCacheKey).
import * as THREE from 'three';
import { UV } from '../../shared/constants.js';
import { uvWarnState, uvContactPoint, farthestCornerDistance } from '../../shared/uv/paint.js';
import { UV_LIT_VIEW, UV_LIT_FX } from '../config/uvPaint.js';

const TAU = Math.PI * 2;

/**
 * Raio já aceso (m) `age` segundos depois de acender, num bloco cujo canto mais longe do ponto de
 * contato fica a `maxDist` m. Começa em REVEAL_START_RADIUS, desacelera no fim e cobre o bloco
 * inteiro em REVEAL_TIME. Depois disso, sempre maior que o bloco.
 */
export function uvRevealRadius(age, maxDist, fx = UV_LIT_FX) {
  const full = maxDist + 1;
  if (!(fx.REVEAL_TIME > 0) || !(age < fx.REVEAL_TIME)) return full;
  const k = Math.max(0, age) / fx.REVEAL_TIME;
  const ease = 1 - (1 - k) * (1 - k);
  const start = Math.min(fx.REVEAL_START_RADIUS, maxDist);
  return start + (maxDist - start) * ease;
}

/**
 * Cintilação do bloco inteiro: multiplicador do brilho, entre 1 - FLICKER_DEPTH e 1 (nunca acima do
 * aceso normal). `seed` deixa cada bloco fora de compasso dos outros.
 */
export function uvFlicker(time, seed = 0, fx = UV_LIT_FX) {
  const a = Math.sin(TAU * fx.FLICKER_RATE_A * time + seed);
  const b = Math.sin(TAU * fx.FLICKER_RATE_B * time + seed * 1.7);
  return 1 - fx.FLICKER_DEPTH * (0.5 + 0.25 * a + 0.25 * b);
}

// Trechos de shader somados aos materiais padrão do Three.js (onBeforeCompile).
const VERT_HEAD = '#include <common>\nvarying vec3 vUvWorld;';
const VERT_BODY = '#include <project_vertex>\nvUvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;';
const FRAG_HEAD = `#include <common>
varying vec3 vUvWorld;
uniform vec3 uUvContact;
uniform float uUvReveal;
uniform float uUvFront;
uniform float uUvFrontWidth;
uniform float uUvFrontMix;
uniform float uUvLevel;
uniform float uUvFlicker;
uniform float uUvTime;
uniform float uUvSeed;
uniform float uUvSparkleCell;
uniform float uUvSparkleDepth;
uniform float uUvSparkleRate;
vec3 uvWhiten(vec3 c, float k) {
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return mix(c, vec3(l), k);
}`;
const FRAG_REVEAL = `#include <clipping_planes_fragment>
float uvDist = distance(vUvWorld, uUvContact);
if (uvDist > uUvReveal) discard;
float uvFrontK = uUvFront * smoothstep(uUvReveal - uUvFrontWidth, uUvReveal, uvDist) * uUvFrontMix;
vec3 uvCell = floor(vUvWorld / uUvSparkleCell);
float uvRnd = fract(sin(dot(uvCell, vec3(12.9898, 78.233, 37.719)) + uUvSeed) * 43758.5453);
float uvSparkle = 1.0 - uUvSparkleDepth * (0.5 + 0.5 * sin(uUvTime * uUvSparkleRate * 6.2831853 + uvRnd * 6.2831853));
float uvBright = uUvLevel * uUvFlicker * uvSparkle;`;
const FRAG_COLOR = `#include <color_fragment>
diffuseColor.rgb = uvWhiten(diffuseColor.rgb, uvFrontK) * uvBright;`;
const FRAG_EMISSIVE = `#include <emissivemap_fragment>
totalEmissiveRadiance = uvWhiten(totalEmissiveRadiance, uvFrontK) * uvBright;`;

/** Números do efeito de um bloco (uniforms). `time` é o mesmo objeto para todos os blocos. */
function blockUniforms(time, seed) {
  return {
    uUvContact: { value: new THREE.Vector3() },
    uUvReveal: { value: 1e6 },
    uUvFront: { value: 0 },
    uUvFrontWidth: { value: UV_LIT_FX.FRONT_WIDTH },
    uUvFrontMix: { value: UV_LIT_FX.FRONT_MIX },
    uUvLevel: { value: 1 },
    uUvFlicker: { value: 1 },
    uUvTime: time,
    uUvSeed: { value: seed },
    uUvSparkleCell: { value: UV_LIT_FX.SPARKLE_CELL },
    uUvSparkleDepth: { value: UV_LIT_FX.SPARKLE_DEPTH },
    uUvSparkleRate: { value: UV_LIT_FX.SPARKLE_RATE },
  };
}

/** Põe o efeito da Tinta UV num material padrão (malha ou contorno), com os números `uniforms`. */
function withUvEffect(material, uniforms) {
  material.userData.uv = uniforms;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', VERT_HEAD).replace('#include <project_vertex>', VERT_BODY);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', FRAG_HEAD)
      .replace('#include <clipping_planes_fragment>', FRAG_REVEAL)
      .replace('#include <color_fragment>', FRAG_COLOR)
      .replace('#include <emissivemap_fragment>', FRAG_EMISSIVE);
  };
  // Mesmo programa de desenho para todos os blocos (só os números mudam).
  material.customProgramCacheKey = () => 'tinta-uv-f5-06';
  return material;
}

/**
 * Camada de desenho dos blocos de Tinta UV.
 * @param {THREE.Scene} scene
 * @param {{ boxes: Array, timers: number[] }} state estado de shared/uv/paint.js (createUvPaint)
 */
export function createUvPaintLayer(scene, state) {
  const group = new THREE.Group();
  group.name = 'tinta-uv';
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const edges = new THREE.EdgesGeometry(geometry);
  const time = { value: 0 }; // relógio da cintilação, o mesmo para todos os blocos
  const dimLevel = UV.UV_WARN_MIN_LEVEL;
  const parts = state.boxes.map((b, i) => {
    const part = new THREE.Group();
    part.position.set((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2);
    const size = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z];
    const uniforms = blockUniforms(time, i * 1.618);
    const material = withUvEffect(new THREE.MeshStandardMaterial({
      color: UV_LIT_VIEW.COLOR,
      emissive: UV_LIT_VIEW.EMISSIVE,
      emissiveIntensity: UV_LIT_VIEW.EMISSIVE_INTENSITY,
    }), uniforms);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.scale.set(...size);
    mesh.userData.boxType = 'uv-aceso';
    const outline = new THREE.LineSegments(edges, withUvEffect(new THREE.LineBasicMaterial({ color: UV_LIT_VIEW.EDGE }), uniforms));
    outline.scale.set(...size);
    part.add(mesh, outline);
    part.visible = false;
    group.add(part);
    return { part, mesh, outline, uniforms, was: false, age: Infinity, maxDist: 0 };
  });
  scene.add(group);
  let forced = false;
  let dimCount = 0;
  let revealingCount = 0;
  let heldAge = null; // captura automática: acender congelado nesta idade (s)
  const contact = { x: 0, y: 0, z: 0 };

  return {
    group,
    /**
     * Preparo ao abrir o jogo: `true` mostra todos os blocos inteiros, metade na parte fraca do
     * piscar (para os programas de desenho ficarem prontos antes do primeiro bloco aceso), `false`
     * volta ao estado de verdade.
     */
    prepare(on) {
      forced = on;
      this.sync();
    },
    /**
     * Congela o acender de todos os blocos acesos em `age` segundos (só para a captura automática,
     * npm run shot -- --conferir-acender-uv). `null` solta.
     */
    holdReveal(age) {
      heldAge = age;
    },
    /**
     * Mostra os acesos, esconde os apagados, faz o acender, a cintilação e o piscar (chamar a cada quadro).
     * @param {{ auras?: () => Array, dt?: number }} [opts] auras: lista das auras de agora (só é lida
     *   quando um bloco acende, para achar o ponto de contato); dt: tempo do quadro (s)
     */
    sync({ auras = null, dt = 0 } = {}) {
      const step = Math.max(0, dt);
      time.value += step;
      dimCount = 0;
      revealingCount = 0;
      let auraList = null;
      state.boxes.forEach((b, i) => {
        const p = parts[i];
        const u = p.uniforms;
        const active = b.active === true;
        if (active && !p.was) {
          // Acabou de acender: o desenho começa do ponto de contato da aura.
          auraList ??= auras ? auras() : [];
          uvContactPoint(b, auraList, contact);
          u.uUvContact.value.set(contact.x, contact.y, contact.z);
          p.maxDist = farthestCornerDistance(contact, b);
          p.age = 0;
        } else if (active) p.age += step;
        p.was = active;
        p.part.visible = forced || active;
        if (forced) {
          u.uUvReveal.value = 1e6;
          u.uUvFront.value = 0;
          u.uUvLevel.value = i % 2 === 1 ? dimLevel : 1;
          u.uUvFlicker.value = 1;
          if (i % 2 === 1) dimCount++;
          return;
        }
        if (!active) return;
        const age = heldAge ?? p.age;
        u.uUvReveal.value = uvRevealRadius(age, p.maxDist);
        const revealing = age < UV_LIT_FX.REVEAL_TIME;
        u.uUvFront.value = revealing ? 1 : 0;
        if (revealing) revealingCount++;
        const warn = uvWarnState(state.timers[i]);
        u.uUvLevel.value = warn.level;
        u.uUvFlicker.value = uvFlicker(time.value, u.uUvSeed.value);
        if (warn.dim) dimCount++;
      });
    },
    /** Quantos blocos acesos aparecem agora. */
    get visibleCount() {
      return parts.filter((p) => p.part.visible).length;
    },
    /** Quantos blocos acesos aparecem agora na parte fraca do piscar (F4-04). */
    get dimCount() {
      return dimCount;
    },
    /** Quantos blocos acesos ainda estão acendendo a partir do ponto de contato (F5-06). */
    get revealingCount() {
      return revealingCount;
    },
    /** Números do efeito de cada bloco (para os testes): contato, raio aceso, brilho. */
    effectOf(i) {
      const u = parts[i].uniforms;
      return {
        contact: u.uUvContact.value.clone(),
        reveal: u.uUvReveal.value,
        front: u.uUvFront.value,
        level: u.uUvLevel.value,
        flicker: u.uUvFlicker.value,
      };
    },
  };
}
