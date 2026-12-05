// Efeitos visuais do Executor na F5 (F5-06 e F5-09), ligados ao jogo por UMA linha em src/main.js
// (COORDENACAO-F5: nada de lógica nova no main.js):
//   iniciarEfeitosVisuais({ renderer, camera, me, uvLayer, uvAuras, viewmodel, debug, storage });
// Chamar uma vez, depois do preparo dos desenhos e antes do laço do jogo começar.
//
// - Tinta UV (F5-06): a camada recebe de onde vêm as auras, para acender a partir do ponto de contato.
// - Câmera (F5-09): opção de reduzir efeitos (?reduzir-efeitos=1) e qualidade gráfica do contrato de
//   arte (getArtQuality, e onArtSettingsChange quando o jogador troca): na baixa, efeitos menores.
// - Linhas de velocidade (F5-09): desenhadas logo antes da arma na mão, ou seja, depois da cena (e do
//   pós-processamento, quando houver). O programa de desenho é montado aqui, ao abrir o jogo.
// - Com ?teste=1, ganchos para as capturas automáticas (npm run shot).
import { resolveReduceFx } from '../player/localPlayer.js';
import { createSpeedLinesLayer } from './speedLines.js';
import { getArtQuality, onArtSettingsChange } from '../config/paletaFonte.js';

/**
 * @param {{ renderer: object, camera: object, me: object, uvLayer: object, uvAuras: () => Array,
 *   viewmodel: { render(renderer): void }, debug?: { set(k: string, v: unknown): void },
 *   storage?: Storage|null, search?: string, win?: object }} ctx
 * @returns {{ speedLines: ReturnType<typeof createSpeedLinesLayer> }}
 */
export function iniciarEfeitosVisuais({ renderer, camera, me, uvLayer, uvAuras, viewmodel, debug = null, storage = null, search, win }) {
  const w = win ?? (typeof window !== 'undefined' ? window : {});
  const query = search ?? w.location?.search ?? '';
  me.reduceFx = resolveReduceFx(query, storage);
  me.quality = getArtQuality();
  uvLayer.setQuality?.(me.quality);
  uvLayer.setAuraSource(uvAuras);
  onArtSettingsChange((s) => {
    me.quality = s.quality;
    uvLayer.setQuality?.(s.quality);
  });

  const speedLines = createSpeedLinesLayer();
  speedLines.warmup(renderer);
  let last = null;
  const drawViewmodel = viewmodel.render.bind(viewmodel);
  // A arma na mão é desenhada por último em cada quadro: as linhas entram logo antes dela.
  viewmodel.render = (r) => {
    const now = performance.now() / 1000;
    const dt = last === null ? 0 : Math.min(0.25, Math.max(0, now - last));
    last = now;
    speedLines.update(me.speedLines, dt, camera.aspect);
    speedLines.render(r);
    debug?.set('efeitos de câmera (F5-09)', `${me.reduceFx ? 'reduzidos (?reduzir-efeitos=0 volta)' : 'normais (?reduzir-efeitos=1 reduz)'}, qualidade ${me.quality}, linhas ${Math.round(speedLines.amount * 100)}%`);
    drawViewmodel(r);
  };

  if (w.__teste) {
    Object.assign(w.__teste, {
      /** Congela o acender da Tinta UV em `age` s (npm run shot -- --conferir-acender-uv). `null` solta. */
      uvRevealHold: (age) => uvLayer.holdReveal(age),
      /** Quantos blocos de Tinta UV ainda estão acendendo a partir do ponto de contato (F5-06). */
      uvRevealing: () => uvLayer.revealingCount,
      /** Efeitos de câmera agora (F5-09, npm run shot -- --conferir-velocidade). */
      camera: () => ({ lines: speedLines.amount, linesVisible: speedLines.visible, fov: me.fov, fovBase: me.fovBase, roll: me.roll, reduced: me.reduceFx, quality: me.quality, speed: me.speed }),
    });
  }
  return { speedLines };
}
