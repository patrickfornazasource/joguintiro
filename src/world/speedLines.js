// Linhas de velocidade nas bordas da tela (F5-09, ESTETICA.md "Sensação de velocidade"). Só imagem.
// Acima de 15 m/s aparecem riscos claros que correm do meio para fora, só perto das bordas, e uma
// sombra leve nas bordas (no lugar do borrão, que precisa do pós-processamento da F5-01). O meio da
// tela (mira e inimigos à frente) fica sempre limpo.
//
// Um retângulo só, do tamanho da tela, desenhado depois da cena e antes da arma na mão. Criado ao
// abrir o jogo (warmup monta o programa de desenho); a cada quadro só mudam números (uniforms).
// Força 0: não desenha nada.
import * as THREE from 'three';
import { SPEED_LINES } from '../config/camera.js';

const VERT = `varying vec2 vP;
void main() {
  vP = position.xy;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const FRAG = `varying vec2 vP;
uniform float uAmount;
uniform float uTime;
uniform float uAspect;
uniform float uCount;
uniform float uInner;
uniform float uOuter;
uniform float uOpacity;
uniform float uShade;
uniform float uRunRate;
uniform vec3 uColor;
float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
void main() {
  vec2 p = vec2(vP.x * uAspect, vP.y);
  float r = length(p) / length(vec2(uAspect, 1.0)); // 0 no meio, 1 no canto
  float mask = smoothstep(uInner, uOuter, r);
  float turn = atan(p.y, p.x) / 6.2831853 + 0.5;
  float lane = floor(turn * uCount);
  float across = fract(turn * uCount) - 0.5;
  float h = hash(lane);
  float h2 = hash(lane + 17.3);
  float on = step(h, 0.25 + 0.45 * uAmount); // mais linhas quanto mais rápido
  float thin = 1.0 - smoothstep(0.08, 0.2 + 0.1 * h2, abs(across));
  float seg = fract(r * 1.5 - uTime * uRunRate * (0.7 + 0.6 * h2) + h);
  float dash = smoothstep(0.0, 0.1, seg) * (1.0 - smoothstep(0.3, 0.55, seg));
  float a = on * thin * dash * mask * uAmount * uOpacity;
  float shade = mask * mask * uAmount * uShade;
  gl_FragColor = vec4(uColor * a, clamp(a + shade, 0.0, 1.0));
}`;

/**
 * Camada das linhas de velocidade.
 * @returns {{ update(amount: number, dt: number, aspect: number): void, render(renderer): void, warmup(renderer): void, readonly amount: number, readonly visible: boolean, scene: THREE.Scene }}
 */
export function createSpeedLinesLayer(cfg = SPEED_LINES) {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const uniforms = {
    uAmount: { value: 0 },
    uTime: { value: 0 },
    uAspect: { value: 16 / 9 },
    uCount: { value: cfg.COUNT },
    uInner: { value: cfg.INNER },
    uOuter: { value: cfg.OUTER },
    uOpacity: { value: cfg.OPACITY },
    uShade: { value: cfg.EDGE_SHADE },
    uRunRate: { value: cfg.RUN_RATE },
    uColor: { value: new THREE.Color(cfg.COLOR).lerp(new THREE.Color(1, 1, 1), cfg.WHITEN ?? 0) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    premultipliedAlpha: true, // linhas somam luz, a sombra escurece
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  scene.add(mesh);

  function draw(renderer) {
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.render(scene, camera);
    renderer.autoClear = auto;
  }

  return {
    scene,
    /** Força (0 a 1, de speedLinesAmount), tempo do quadro (s) e proporção da tela. Chamar a cada quadro. */
    update(amount, dt, aspect) {
      const a = Number.isFinite(amount) ? Math.max(0, Math.min(1, amount)) : 0;
      uniforms.uAmount.value = a;
      uniforms.uTime.value += Math.max(0, dt) * (a > 0 ? 1 : 0);
      if (aspect > 0) uniforms.uAspect.value = aspect;
      mesh.visible = a > 0;
    },
    /** Desenha por cima do que já está na tela (depois da cena, antes da arma na mão). */
    render(renderer) {
      if (mesh.visible) draw(renderer);
    },
    /** Monta o programa de desenho ao abrir o jogo (sem travar no primeiro quadro rápido). */
    warmup(renderer) {
      const v = mesh.visible;
      mesh.visible = true;
      renderer.compile(scene, camera);
      mesh.visible = v;
    },
    get amount() {
      return uniforms.uAmount.value;
    },
    get visible() {
      return mesh.visible;
    },
  };
}
