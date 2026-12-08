// Desenho do quadro com WebGPU e pós-processamento (F5-10 e F5-01). Só imagem.
//
// F5-10: o jogo desenha com o WebGPURenderer do Three.js. Se o navegador não tem WebGPU, o próprio
// Three.js passa para WebGL2 (reserva automática); ?renderizador=webgl2 no endereço força a reserva.
// Sem WebGPU e sem WebGL2, o erro fala de "WebGL" e o aviso de placa de vídeo aparece
// (src/ui/startupError.js).
//
// F5-01 (ESTETICA.md, "Pós-processamento"), tudo num passe final feito de nós (TSL):
//   1. a cena num desenho próprio (luz linear, sem limite de brilho) e a arma na mão em outro, por cima;
//   2. as linhas de velocidade (F5-09) entre os dois: por cima da cena, por baixo da arma;
//   3. brilho neon (bloom): só o que passa do limiar BLOOM_LIMIAR do Artista (tubos, letreiros, Tinta UV
//      acesa, tiros, neon da arma) ganha halo; força = artSettings.bloomStrength x BLOOM_FORCA_ESCALA;
//   4. aberração cromática leve, só perto das bordas (o meio da tela fica nítido);
//   5. tons de filme (ACES) e cor da tela, depois vinheta leve e granulação sutil.
// Qualidade baixa: só 1, 2 e 5 sem vinheta e sem granulação (sem pós). Opção de reduzir efeitos
// (?reduzir-efeitos=1): sem aberração e sem granulação.
// Tudo é montado ao abrir o jogo; a cada quadro só mudam números (uniforms). Trocar a qualidade nas
// opções remonta o passe final uma vez (ação do jogador, fora da partida).
import * as THREE from 'three';
import { WebGPURenderer, RenderPipeline } from 'three/webgpu';
import { pass, uniform, screenUV, screenCoordinate, vec2, vec3, vec4, float, dot, length, smoothstep, fract, floor, clamp, max, luminance, renderOutput, time } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { BLOOM_LIMIAR, artSettings, getArtQuality, onArtSettingsChange } from '../config/artPalette.js';
import { POS } from '../config/posProcessamento.js';

const _size = new THREE.Vector2();
const _scissor = new THREE.Vector4();

/** Qual desenhista o endereço pede: 'webgl2' força a reserva; qualquer outro valor deixa automático. */
export function requestedBackend(search = '') {
  return new URLSearchParams(search).get('renderizador') === 'webgl2' ? 'webgl2' : 'auto';
}

/** Nome da placa de vídeo que é, na verdade, o processador (desenho por software, como no CI). */
export function isSoftwareGpuName(name = '') {
  return /swiftshader|llvmpipe|softpipe|lavapipe|software|basic render|microsoft basic/i.test(String(name));
}

/**
 * true quando o navegador desenha por software (SwiftShader no CI, llvmpipe no Linux sem placa):
 * aí o jogo usa a reserva rápida, sem pós (cada quadro leva ~1 s com ele). ?pos=1 força o pós.
 */
export function isSoftwareRenderer(renderer) {
  const backend = renderer?.backend;
  if (!backend) return false;
  if (backend.isWebGPUBackend) {
    const info = backend.adapter?.info;
    return !!(info?.isFallbackAdapter || isSoftwareGpuName(`${info?.vendor ?? ''} ${info?.architecture ?? ''} ${info?.description ?? ''}`));
  }
  const gl = backend.gl;
  if (!gl) return false;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  return isSoftwareGpuName(name);
}

/** Nome para pessoas do desenhista que o Three.js escolheu. */
export function backendName(renderer) {
  return renderer?.backend?.isWebGPUBackend ? 'WebGPU' : 'WebGL2';
}

/**
 * Cria o desenhista do jogo e espera a placa de vídeo responder.
 * @returns {Promise<{ renderer: WebGPURenderer, kind: 'WebGPU'|'WebGL2' }>}
 */
export async function createGameRenderer(canvas, win = window) {
  const renderer = new WebGPURenderer({ canvas, antialias: true, forceWebGL: requestedBackend(win.location?.search) === 'webgl2' });
  renderer.setPixelRatio(win.devicePixelRatio);
  renderer.setSize(win.innerWidth, win.innerHeight);
  renderer.setClearColor(0x000000, 0); // a cena tem fundo próprio; a arma fica sobre fundo transparente
  try {
    await renderer.init();
  } catch (err) {
    // A mensagem cita WebGL: o aviso de abrir mostra os passos da placa de vídeo.
    throw new Error(`o navegador não deixou usar a placa de vídeo (nem WebGPU nem WebGL2): ${err?.message ?? err}`);
  }
  const kind = backendName(renderer);
  console.info(`LUZ NEGRA: desenho com ${kind}`);
  return { renderer, kind };
}

/**
 * Pós-processamento do jogo.
 * @param {{ renderer: object, scene: THREE.Scene, camera: THREE.Camera,
 *   viewmodel: { scene: THREE.Scene, camera: THREE.Camera } }} ctx
 */
export function createPosProcessamento({ renderer, scene, camera, viewmodel, quality = getArtQuality(), semPos = false }) {
  const scenePass = pass(scene, camera);
  const armPass = pass(viewmodel.scene, viewmodel.camera);
  const sceneColor = scenePass.getTextureNode('output');
  const armColor = armPass.getTextureNode('output');

  const strength = uniform(artSettings.bloomStrength * POS.BLOOM_FORCA_ESCALA);
  const aberration = uniform(POS.ABERRACAO);
  const grain = uniform(POS.GRAO);
  const vignette = uniform(POS.VINHETA);
  const aspect = uniform(16 / 9);

  let speedLines = null;
  let reduced = false;
  // Desenho por software: sempre a reserva rápida (sem pós), sem mudar a qualidade salva do jogador.
  const effective = (q) => (semPos ? 'baixa' : q);
  let current = quality;

  /** Cena + linhas de velocidade + arma na mão, num ponto da tela (luz linear). */
  function layersAt(uvNode) {
    let base = sceneColor.sample(uvNode).rgb;
    if (speedLines) base = speedLines.apply(base, uvNode);
    const arm = armColor.sample(uvNode); // cor já multiplicada pela cobertura (fundo transparente)
    // Cobertura presa entre 0 e 1 e cor sem negativos: um valor fora da faixa (placa ou navegador
    // diferente) não vira mancha nem chiado no cenário.
    const cover = clamp(arm.a, 0, 1);
    return max(base, vec3(0)).mul(float(1).sub(cover)).add(max(arm.rgb, vec3(0)));
  }

  function buildOutput(q) {
    const base = layersAt(screenUV);
    if (q === 'baixa') return renderOutput(vec4(base, 1));
    // Aberração cromática: vermelho e azul escorregam para fora, mais forte no canto.
    const fromCenter = screenUV.sub(0.5);
    const shift = fromCenter.mul(dot(fromCenter, fromCenter).mul(2).mul(aberration));
    const lensed = vec3(layersAt(screenUV.add(shift)).r, base.g, layersAt(screenUV.sub(shift)).b);
    // Dois halos do mesmo neon: um curto e forte (o tubo brilha) e um largo e fraco (a cor do tubo
    // sangra nas paredes, no chão e no teto em volta). Os dois só pegam o que passa do limiar.
    const glow = bloom(vec4(base, 1), strength, POS.BLOOM_RAIO, BLOOM_LIMIAR);
    const spill = bloom(vec4(base, 1), strength.mul(POS.SANGRIA_FORCA), POS.SANGRIA_RAIO, BLOOM_LIMIAR);
    // Em cima da arma na mão, o brilho do cenário (ex.: chão magenta) quase não passa: a arma mostra as
    // cores dela e a cor da zona fica nas bordas e nos reflexos. O halo dos tubos da arma para fora fica.
    const armCover = clamp(armColor.sample(screenUV).a, 0, 1);
    const overArm = float(1).sub(armCover.mul(POS.BRILHO_SOBRE_ARMA_CORTE));
    const color = renderOutput(vec4(lensed.add(glow.rgb.add(spill.rgb).mul(overArm)), 1)).rgb; // tons de filme e cor da tela
    // Vinheta leve (com a proporção da tela, para ser redonda).
    const r = length(vec2(fromCenter.x.mul(aspect), fromCenter.y)).div(length(vec2(aspect.mul(0.5), 0.5)));
    const vig = float(1).sub(vignette.mul(smoothstep(POS.VINHETA_INICIO, 1, r)));
    // Granulação: ruído por pixel que muda a cada quadro, mais fraco nas partes claras.
    // Ruído de gradiente intercalado (só multiplicação e fract, sem seno de número grande): o mesmo
    // resultado em qualquer placa e em telas largas. A força fica presa entre 0 e GRAO.
    const seed = floor(fract(time.mul(0.6180339)).mul(64)).mul(5.588238);
    const noise = fract(fract(dot(screenCoordinate.xy.add(seed), vec2(0.06711056, 0.00583715))).mul(52.9829189)).sub(0.5);
    const grainK = clamp(grain.mul(float(1).sub(luminance(color).mul(POS.GRAO_SOMBRAS))), 0, grain);
    return vec4(clamp(color.mul(vig).add(noise.mul(grainK)), 0, 1), 1);
  }

  const pipeline = new RenderPipeline(renderer);
  pipeline.outputColorTransform = false; // renderOutput acima, antes da vinheta e da granulação
  function rebuild() {
    pipeline.outputNode = buildOutput(effective(current));
    pipeline.needsUpdate = true;
  }
  function applyReduced() {
    aberration.value = reduced ? 0 : POS.ABERRACAO;
    grain.value = reduced ? 0 : POS.GRAO;
  }
  rebuild();
  renderer.info.autoReset = false; // a contagem do quadro soma os passes (main.js lê depois do desenho)

  onArtSettingsChange((s) => {
    strength.value = s.bloomStrength * POS.BLOOM_FORCA_ESCALA;
    if (s.quality !== current) {
      current = s.quality;
      rebuild();
    }
  });

  /**
   * Monta os programas de desenho de `s` no mesmo alvo do passe dele (cena ou arma), sem cortar o que
   * está fora da tela. Desenha só num quadradinho de 4x4 pixels (recorte), então custa pouco; o
   * quadro seguinte desenha o alvo inteiro de novo.
   */
  function compileNow(s, c) {
    const target = s === viewmodel.scene ? armPass.renderTarget : scenePass.renderTarget;
    const culled = [];
    s.traverse((o) => {
      if (o.frustumCulled) {
        culled.push(o);
        o.frustumCulled = false;
      }
    });
    const prev = renderer.getRenderTarget();
    const scissorTest = target.scissorTest;
    _scissor.copy(target.scissor);
    target.scissor.set(0, 0, 4, 4);
    target.scissorTest = true;
    renderer.setRenderTarget(target);
    renderer.render(s, c);
    renderer.setRenderTarget(prev);
    target.scissor.copy(_scissor);
    target.scissorTest = scissorTest;
    for (const o of culled) o.frustumCulled = true;
  }

  return {
    pipeline,
    /**
     * Para os preparos ao abrir (tracers, lata, arma): `compile` monta os programas de desenho no
     * formato dos passes; `initTexture` manda a imagem para a placa de vídeo.
     */
    compiler: {
      compile: compileNow,
      initTexture: (t) => renderer.initTexture(t),
    },
    /** Linhas de velocidade (F5-09) entre a cena e a arma. */
    setSpeedLines(layer) {
      speedLines = layer;
      rebuild();
    },
    /** Opção de reduzir efeitos: sem aberração e sem granulação. */
    setReduced(on) {
      reduced = !!on;
      applyReduced();
    },
    get reduced() {
      return reduced;
    },
    get quality() {
      return effective(current);
    },
    /** true quando o desenho é por software e o pós ficou desligado. */
    get semPos() {
      return semPos;
    },
    /** Força do brilho neon agora. */
    get bloomStrength() {
      return strength.value;
    },
    /** Desenha o quadro inteiro (chamar uma vez por quadro). */
    render() {
      renderer.info.reset();
      const size = renderer.getDrawingBufferSize(_size);
      if (size.y > 0) aspect.value = size.x / size.y;
      pipeline.render();
    },
  };
}

