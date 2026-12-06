// Linhas de velocidade nas bordas da tela (F5-09, ESTETICA.md "Sensação de velocidade"). Só imagem.
// Acima de 15 m/s aparecem riscos claros que correm do meio para fora, só perto das bordas, e uma
// sombra leve nas bordas. O meio da tela (mira e inimigos à frente) fica sempre limpo.
//
// F5-10: o desenho é um trecho de nós (TSL) que o pós-processamento (src/world/posProcessamento.js)
// aplica por cima da cena e por baixo da arma na mão, no mesmo passe final (sem cena nem retângulo
// próprios). Criado ao abrir o jogo; a cada quadro só mudam números (uniforms). Força 0: a imagem
// fica igual.
import * as THREE from 'three';
import { uniform, vec2, float, length, smoothstep, atan, floor, fract, sin, step, abs, clamp } from 'three/tsl';
import { SPEED_LINES } from '../config/camera.js';

/** Número pseudoaleatório (0 a 1) de um número (nó), igual ao antigo hash do shader. */
const hash = (n) => fract(sin(n.mul(127.1)).mul(43758.5453));

/**
 * Camada das linhas de velocidade.
 * @returns {{ update(amount: number, dt: number, aspect: number): void, apply(base: object, uvNode: object): object,
 *   uniforms: object, readonly amount: number, readonly visible: boolean }}
 */
export function createSpeedLinesLayer(cfg = SPEED_LINES) {
  const uniforms = {
    uAmount: uniform(0),
    uTime: uniform(0),
    uAspect: uniform(16 / 9),
    uCount: uniform(cfg.COUNT),
    uInner: uniform(cfg.INNER),
    uOuter: uniform(cfg.OUTER),
    uOpacity: uniform(cfg.OPACITY),
    uShade: uniform(cfg.EDGE_SHADE),
    uRunRate: uniform(cfg.RUN_RATE),
    uColor: uniform(new THREE.Color(cfg.COLOR).multiplyScalar(cfg.BRIGHTNESS ?? 1)),
  };
  let visible = false;

  /**
   * Cor `base` (vec3, luz linear) com as linhas e a sombra das bordas por cima, no ponto `uvNode` da
   * tela (0 a 1, origem no canto de cima). As linhas somam luz; a sombra escurece.
   */
  function apply(base, uvNode) {
    const u = uniforms;
    const vP = vec2(uvNode.x.mul(2).sub(1), float(1).sub(uvNode.y.mul(2)));
    const p = vec2(vP.x.mul(u.uAspect), vP.y);
    const r = length(p).div(length(vec2(u.uAspect, 1))); // 0 no meio, 1 no canto
    const mask = smoothstep(u.uInner, u.uOuter, r);
    const turn = atan(p.y, p.x).div(Math.PI * 2).add(0.5);
    const lane = floor(turn.mul(u.uCount));
    const across = fract(turn.mul(u.uCount)).sub(0.5);
    const h = hash(lane);
    const h2 = hash(lane.add(17.3));
    const on = step(h, u.uAmount.mul(0.45).add(0.25)); // mais linhas quanto mais rápido
    const thin = float(1).sub(smoothstep(0.08, h2.mul(0.1).add(0.2), abs(across)));
    const seg = fract(r.mul(1.5).sub(u.uTime.mul(u.uRunRate).mul(h2.mul(0.6).add(0.7))).add(h));
    const dash = smoothstep(0, 0.1, seg).mul(float(1).sub(smoothstep(0.3, 0.55, seg)));
    const a = on.mul(thin).mul(dash).mul(mask).mul(u.uAmount).mul(u.uOpacity);
    const shade = mask.mul(mask).mul(u.uAmount).mul(u.uShade);
    const alpha = clamp(a.add(shade), 0, 1);
    return base.mul(float(1).sub(alpha)).add(u.uColor.mul(a));
  }

  return {
    uniforms,
    apply,
    /** Força (0 a 1, de speedLinesAmount), tempo do quadro (s) e proporção da tela. Chamar a cada quadro. */
    update(amount, dt, aspect) {
      const a = Number.isFinite(amount) ? Math.max(0, Math.min(1, amount)) : 0;
      uniforms.uAmount.value = a;
      uniforms.uTime.value += Math.max(0, dt) * (a > 0 ? 1 : 0);
      if (aspect > 0) uniforms.uAspect.value = aspect;
      visible = a > 0;
    },
    get amount() {
      return uniforms.uAmount.value;
    },
    get visible() {
      return visible;
    },
  };
}
