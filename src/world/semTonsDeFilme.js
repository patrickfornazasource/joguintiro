// Mesma imagem do WebGL antigo no WebGPU (F5-10). Só imagem.
//
// No WebGLRenderer antigo, um material com toneMapped: false saía com a cor dele, sem a curva de tons
// de filme (ACES) do resto da cena. No WebGPURenderer a curva é aplicada uma vez no quadro inteiro
// (depois do pós-processamento), e toneMapped é ignorado: a aura, os rastros e as marcas de tiro
// mudavam de cor (o roxo da aura virava azul). Aqui o material desfaz a curva na própria cor
// (ACES ao contrário): depois da curva do quadro, a cor volta a ser a de antes.
import * as THREE from 'three';
import { Fn, vec3, vec4, mat3, sqrt, clamp, max, output, toneMappingExposure, sRGBTransferEOTF, sRGBTransferOETF, acesFilmicToneMapping } from 'three/tsl';

// Mesmas matrizes da curva ACES do Three.js (ToneMappingFunctions.js), na mesma ordem (linha por linha).
const ACES_IN = new THREE.Matrix3().set(0.59719, 0.35458, 0.04823, 0.076, 0.90834, 0.01566, 0.0284, 0.13383, 0.83777);
const ACES_OUT = new THREE.Matrix3().set(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602);
const ACES_IN_INV = ACES_IN.clone().invert();
const ACES_OUT_INV = ACES_OUT.clone().invert();
/** Maior valor que a curva ainda alcança (a curva chega perto de 1,0165 só no infinito). */
const Y_MAX = 0.99;
/**
 * Fundo de referência da mistura (cor da tela, 0 a 1): sobre um fundo deste brilho a mistura sai
 * igual à do WebGL antigo; mais escuro sai um pouco mais fraca, mais claro um pouco mais forte.
 * 0,12 é o tom das paredes e do chão do subsolo.
 */
const FUNDO_REF = 0.12;

/** Curva ACES do Three.js, em números (para os testes): cor linear antes -> cor linear depois. */
export function acesCurve(rgb, exposure = 1) {
  const v = new THREE.Vector3(...rgb).multiplyScalar(exposure / 0.6).applyMatrix3(ACES_IN);
  const fit = (x) => (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081);
  v.set(fit(v.x), fit(v.y), fit(v.z)).applyMatrix3(ACES_OUT);
  return [v.x, v.y, v.z].map((x) => Math.min(1, Math.max(0, x)));
}

/** ACES ao contrário, em números (para os testes): cor que, depois da curva, dá `rgb`. */
export function acesInverse(rgb, exposure = 1) {
  const y = new THREE.Vector3(...rgb).applyMatrix3(ACES_OUT_INV);
  const solve = (t) => {
    const c = Math.min(Y_MAX, Math.max(0, t));
    const a = 1 - 0.983729 * c;
    const b = 0.0245786 - 0.432951 * c;
    const k = -(0.000090537 + 0.238081 * c);
    return (-b + Math.sqrt(b * b - 4 * a * k)) / (2 * a);
  };
  const v = new THREE.Vector3(solve(y.x), solve(y.y), solve(y.z)).applyMatrix3(ACES_IN_INV);
  return [v.x, v.y, v.z].map((x) => (Math.max(0, x) * 0.6) / exposure);
}

/** ACES ao contrário em nós (TSL), a mesma conta de acesInverse. */
export const desfazerAces = /*@__PURE__*/ Fn(([color]) => {
  const y = clamp(mat3(ACES_OUT_INV).mul(color), 0, Y_MAX);
  const a = y.mul(-0.983729).add(1);
  const b = y.mul(-0.432951).add(0.0245786);
  const k = y.mul(0.238081).add(0.000090537).negate();
  const v = b.negate().add(sqrt(b.mul(b).sub(a.mul(k).mul(4)))).div(a.mul(2));
  return max(mat3(ACES_IN_INV).mul(v), 0).mul(0.6).div(toneMappingExposure);
});

/**
 * Faz `material` sair como saía no WebGLRenderer antigo, que desenhava direto na tela: a cor passava
 * pela curva de tons de filme (ou não, com toneMapped: false) e a transparência misturava na cor da
 * tela. No WebGPU a mistura é em luz linear e a curva vem depois, no quadro inteiro: um véu
 * transparente (a aura a 16%, as poças de luz somadas no chão) ficava bem mais forte e com outra cor.
 * Aqui o material entrega o que, depois da curva do quadro, dá a mesma soma de antes sobre fundo
 * escuro. Vale para materiais transparentes e para os com toneMapped: false (os opacos normais já
 * saem iguais). Pode ser um material comum do Three.js (o WebGPU copia outputNode ao converter).
 * Devolve o material.
 */
export function comoNoWebGL(material) {
  if (material.userData.comoNoWebGL || (!material.transparent && material.toneMapped !== false)) return material;
  const a = max(output.a, 1e-4);
  const shown = sRGBTransferOETF(material.toneMapped === false ? output.rgb : acesFilmicToneMapping(output.rgb, toneMappingExposure));
  // Fundo de referência (cor da tela e luz linear antes da curva): a soma fica igual à antiga sobre ele.
  const d0 = vec3(FUNDO_REF);
  const l0 = desfazerAces(sRGBTransferEOTF(d0));
  const additive = material.blending === THREE.AdditiveBlending;
  // Antes (na cor da tela): somado = fundo + a x cor; normal = fundo x (1 - a) + a x cor.
  const before = additive ? d0.add(shown.mul(a)) : d0.mul(a.oneMinus()).add(shown.mul(a));
  // Agora (luz linear antes da curva): somado = fundo + a x K; normal = fundo x (1 - a) + a x K.
  const keep = additive ? l0 : l0.mul(a.oneMinus());
  const k = desfazerAces(sRGBTransferEOTF(clamp(before, 0, 1))).sub(keep).div(a);
  material.outputNode = vec4(max(k, 0), output.a);
  material.userData.comoNoWebGL = true;
  return material;
}

/** Material que sai com a cor dele, sem a curva de tons de filme (toneMapped: false do WebGL antigo). */
export function semTonsDeFilme(material) {
  material.toneMapped = false;
  return comoNoWebGL(material);
}

/** Aplica comoNoWebGL em todos os materiais de `root` (uma vez, ao abrir o jogo). */
export function comoNoWebGLEmTudo(root) {
  root.traverse((o) => {
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) comoNoWebGL(m);
  });
}
