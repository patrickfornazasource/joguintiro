// Laço do jogo com passo fixo: a lógica roda sempre em passos iguais
// (PHYSICS.FIXED_DT), não importa quantos quadros por segundo o computador desenha.
import { PHYSICS } from '../../shared/constants.js';
import { advance } from '../../shared/loop.js';

export { advance };

/**
 * Cria o laço.
 * @param {object} opts
 * @param {number} [opts.step] passo fixo (s), padrão PHYSICS.FIXED_DT
 * @param {(dt: number) => void} opts.update roda N vezes por quadro, sempre com dt = step
 * @param {(alpha: number, frameDt: number) => void} [opts.render] roda 1 vez por quadro; alpha (0 a 1)
 *   é quanto do próximo passo já passou (interpolação) e frameDt o tempo do quadro (s), no relógio do vsync
 * @param {() => number} [opts.now] relógio em ms (padrão performance.now), trocável em testes
 * @param {(cb: Function) => any} [opts.raf] agenda o próximo quadro (padrão requestAnimationFrame)
 */
export function createLoop({
  step = PHYSICS.FIXED_DT,
  update,
  render = () => {},
  now = () => performance.now(),
  raf = (cb) => requestAnimationFrame(cb),
}) {
  let acc = 0;
  let last = 0;
  let running = false;

  let started = false;
  function frame(ts) {
    if (!running) return;
    // Relógio do quadro: o horário do requestAnimationFrame (marcado no vsync, igual para todo
    // quadro) em vez de performance.now() lido agora, que varia de 0 a ~1 ms conforme a carga e
    // fazia a câmera interpolada tremer (5,8% do passo por quadro a 144 Hz).
    const t = typeof ts === 'number' && Number.isFinite(ts) ? ts : now();
    if (!started) {
      // Primeiro quadro: a marca do vsync pode ser um pouco anterior ao start().
      started = true;
      last = Math.min(last, t);
    }
    const frameDt = Math.max(0, (t - last) / 1000);
    const result = advance(acc, frameDt, step);
    last = t;
    acc = result.acc;
    for (let i = 0; i < result.steps; i++) update(step);
    render(acc / step, frameDt);
    raf(frame);
  }

  return {
    start() {
      if (running) return;
      running = true;
      acc = 0;
      started = false;
      last = now();
      raf(frame);
    },
    stop() {
      running = false;
    },
    get running() {
      return running;
    },
  };
}
