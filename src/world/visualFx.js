// Efeitos visuais do Executor na F5 (F5-06 e F5-09), ligados ao jogo por UMA linha em src/main.js
// (COORDENACAO-F5: nada de lógica nova no main.js):
//   iniciarEfeitosVisuais({ renderer, camera, me, uvLayer, uvAuras, viewmodel, debug, storage });
// Chamar uma vez, depois do preparo dos desenhos e antes do laço do jogo começar.
//
// - Tinta UV (F5-06): a camada recebe de onde vêm as auras, para acender a partir do ponto de contato.
// - Câmera (F5-09): opção de reduzir efeitos (?reduzir-efeitos=1) e qualidade gráfica do contrato de
//   arte (getArtQuality, e onArtSettingsChange quando o jogador troca): na baixa, efeitos menores.
// - Linhas de velocidade (F5-09): entram no passe final do pós-processamento (F5-01,
//   src/world/posProcessamento.js), por cima da cena e por baixo da arma na mão. Os números delas
//   mudam a cada quadro logo antes da arma ficar pronta (viewmodel.render).
// - Pós-processamento (F5-01): a opção de reduzir efeitos também tira a aberração cromática e a
//   granulação.
// - Efeitos de tiro (F5-07): rastro de tinta, faíscas e marcas de impacto (src/world/tracers.js)
//   respeitam a qualidade e a opção de reduzir efeitos (menos faíscas e menos marcas). Na sala, o tiro
//   de outro jogador que me acerta ganha rastro a partir da mensagem de dano que já chega do servidor.
// - Com ?teste=1, ganchos para as capturas automáticas (npm run shot e, com ?fantasma=1, o boneco de
//   teste do npm run visibilidade, F5-11).
import { Vector3 } from 'three';
import { resolveReduceFx } from '../player/localPlayer.js';
import { createSpeedLinesLayer } from './speedLines.js';
import { createCombatFx } from './combatFx.js';
import { createPoeiraAr } from './poeiraAr.js';
import { getArtQuality, onArtSettingsChange } from '../config/artPalette.js';
import { incomingShots, shooterEye } from '../../shared/combat/impact.js';
import { colorOf } from '../../shared/net/colors.js';
import { PLAYER } from '../../shared/constants.js';

/**
 * @param {{ renderer: object, camera: object, me: object, uvLayer: object, uvAuras: () => Array,
 *   viewmodel: { render(renderer): void }, debug?: { set(k: string, v: unknown): void },
 *   storage?: Storage|null, search?: string, win?: object, tracers?: object, netClient?: object|null,
 *   post?: { setSpeedLines(layer): void, setReduced(on: boolean): void }|null,
 *   ghosts?: { players: Array }|null }} ctx
 * @returns {{ speedLines: ReturnType<typeof createSpeedLinesLayer> }}
 */
export function iniciarEfeitosVisuais({ renderer, camera, me, uvLayer, uvAuras, viewmodel, debug = null, storage = null, search, win, tracers = null, netClient = null, post = null, scene = null, targets = null, ghosts = null, map = null }) {
  const w = win ?? (typeof window !== 'undefined' ? window : {});
  const query = search ?? w.location?.search ?? '';
  me.reduceFx = resolveReduceFx(query, storage);
  me.quality = getArtQuality();
  uvLayer.setQuality?.(me.quality);
  uvLayer.setAuraSource(uvAuras);
  tracers?.setQuality(me.quality);
  tracers?.setReduced(me.reduceFx);
  viewmodel?.setReduced?.(me.reduceFx);

  // Efeitos de combate em pool (marca de impacto no jogador + explosão curta ao morrer).
  const combatFx = scene ? createCombatFx(scene) : null;
  if (combatFx) {
    combatFx.setQuality(me.quality);
    combatFx.setReduced(me.reduceFx);
    combatFx.initTextures?.(post?.compiler ?? renderer);
    tracers?.setTargetHitHandler?.((point, normal, color, isHead) => {
      combatFx.addHitMark(point, normal, color, isHead);
    });
  }
  // Poeira no ar flutuando nos feixes de luz e perto dos neons (1 chamada de desenho, <= 2000 particulas).
  const poeiraAr = scene && map ? createPoeiraAr(scene, map, { quality: me.quality, reduced: me.reduceFx }) : null;
  // Cor do dono do tiro para faíscas e marcas de impacto (local: cor 0 fora da sala; na sala acompanha o roster).
  tracers?.setSelfColor?.(colorOf(0));

  onArtSettingsChange((s) => {
    me.quality = s.quality;
    uvLayer.setQuality?.(s.quality);
    tracers?.setQuality(s.quality);
    combatFx?.setQuality(s.quality);
    poeiraAr?.setQuality(s.quality);
  });
  // F5-07: tiro de outro jogador que me acertou. Lê a fila de combate quando o jogo a lê (o jogo
  // continua recebendo as mesmas mensagens, na mesma ordem).
  if (tracers && netClient) {
    const drain = netClient.drainCombat.bind(netClient);
    netClient.drainCombat = () => {
      const msgs = drain();
      const shots = incomingShots(msgs);
      if (shots.length) {
        const others = netClient.others();
        const roster = netClient.state?.view?.players ?? null;
        for (const sh of shots) {
          const entry = roster?.find((r) => r.id === sh.by);
          const hex = entry ? colorOf(entry.color) : null;
          tracers.incoming(shooterEye(sh.by, others, PLAYER.EYE_HEIGHT), camera.position, sh.dir, sh.weapon, hex);
        }
      }
      return msgs;
    };
  }

  const speedLines = createSpeedLinesLayer();
  post?.setSpeedLines(speedLines);
  post?.setReduced(me.reduceFx);
  let last = null;
  const drawViewmodel = viewmodel.render.bind(viewmodel);
  // A arma na mão fica pronta por último em cada quadro: as linhas mudam logo antes dela.
  viewmodel.render = (r) => {
    const now = performance.now() / 1000;
    const dt = last === null ? 0 : Math.min(0.25, Math.max(0, now - last));
    last = now;
    speedLines.update(me.speedLines, dt, camera.aspect);
    if (netClient?.inRoom) {
      const roster = netClient.state?.view?.players;
      const selfEntry = roster?.find((p) => p.id === netClient.selfId);
      if (selfEntry) tracers?.setSelfColor?.(colorOf(selfEntry.color));
      if (combatFx) combatFx.observeRemote(netClient.others(), roster);
    }
    if (combatFx) {
      if (targets) combatFx.observeTargets(targets);
      combatFx.update(dt, camera.position);
    }
    poeiraAr?.update(dt);
    debug?.set('efeitos de câmera (F5-09)', `${me.reduceFx ? 'reduzidos (?reduzir=0 volta)' : 'normais (?reduzir=1 reduz)'}, qualidade ${me.quality}, linhas ${Math.round(speedLines.amount * 100)}%`);
    drawViewmodel(r);
  };

  if (w.__teste) {
    Object.assign(w.__teste, {
      /** Congela o acender da Tinta UV em `age` s (npm run shot -- --conferir-acender-uv). `null` solta. */
      uvRevealHold: (age) => uvLayer.holdReveal(age),
      /** Quantos blocos de Tinta UV ainda estão acendendo a partir do ponto de contato (F5-06). */
      uvRevealing: () => uvLayer.revealingCount,
      /** F5-07: efeitos de tiro na tela (rastros, faíscas, marcas) e limites de agora. */
      shotFx: () => (tracers ? { tracers: tracers.tracerCount, sparks: tracers.sparkCount, decals: tracers.decalCount, limits: tracers.limits } : null),
      /** F5-07: efeitos de tiro parados nessa parte da vida (0 a 1, npm run shot -- --conferir-tiro). `null` solta. */
      shotFxHold: (f) => {
        tracers?.holdFx(f);
        combatFx?.holdFx(f);
        viewmodel?.holdFlash?.(f);
      },
      /** Dispara uma explosão de morte ou marca de impacto para captura de teste (?teste=1). */
      deathFx: (pos, color) => combatFx?.addDeathExplosion(pos, color, false),
      hitMarkFx: (pos, normal, color, isHead = false) => combatFx?.addHitMark(pos, normal, color, isHead),
      combatFx: () => (combatFx ? { hitMarks: combatFx.hitMarkCount, death: combatFx.deathCount, total: combatFx.count, muzzleFlash: !!viewmodel?.muzzleFlashActive, limits: combatFx.limits } : null),
      /** Vira o olhar (rad) para a captura mirar num lugar certo (F5-07). */
      aim: (yaw, pitch) => me.look(-(yaw - me.yaw) / me.sensitivity, -(pitch - me.pitch) / me.sensitivity),
      /** Efeitos de câmera agora (F5-09, npm run shot -- --conferir-velocidade). */
      camera: () => ({ lines: speedLines.amount, linesVisible: speedLines.visible, fov: me.fov, fovBase: me.fovBase, roll: me.roll, reduced: me.reduceFx, quality: me.quality, speed: me.speed }),
      /** Poeira no ar nos feixes de luz (art/poeira-1). */
      poeiraAr: () => (poeiraAr ? { count: poeiraAr.count, maxCount: poeiraAr.maxCount, visible: poeiraAr.visible, beams: poeiraAr.beamCount } : null),
      /** F5-11 (npm run visibilidade, com ?fantasma=1): boneco de teste parado à frente da câmera. */
      visibilidade: ghosts ? testDummy(ghosts.players, me, camera) : null,
    });
  }
  return { speedLines, combatFx, poeiraAr };
}

/**
 * F5-11: o primeiro jogador falso do ?fantasma=1 vira o boneco de teste (os outros somem). `place`
 * põe o boneco parado, em pé, a `dist` m à frente do olhar e `side` m para a direita, no chão do
 * jogador, virado para a câmera; `show(false)` esconde (como morto: sem boneco e sem aura).
 * Os jogadores falsos são lidos a cada quadro, então mudar o estado deles basta. `screenBox()` diz onde o
 * boneco (com o nome em cima) fica na tela, de 0 a 1 a partir do canto de cima à esquerda, para a medição
 * ignorar o que muda fora dele entre as fotos (letreiro que pisca, vapor, pingos do cenário).
 */
export function testDummy(players, me, camera = null) {
  const [dummy, ...others] = players;
  return {
    place(dist, side) {
      const fx = -Math.sin(me.yaw);
      const fz = -Math.cos(me.yaw);
      const p = me.player.pos;
      dummy.pos = { x: p.x + fx * dist - fz * side, y: p.y, z: p.z + fz * dist + fx * side };
      dummy.vel = { x: 0, y: 0, z: 0 };
      dummy.yaw = me.yaw + Math.PI;
      dummy.pitch = 0;
      dummy.low = false;
      dummy.dead = false;
      for (const o of others) o.dead = true;
      return { ...dummy.pos };
    },
    show(visible) {
      dummy.dead = !visible;
    },
    screenBox() {
      if (!camera) return null;
      camera.updateMatrixWorld?.();
      const p = dummy.pos;
      const r = PLAYER.RADIUS + 0.45; // corpo, braços e contorno
      const top = PLAYER.HEIGHT + 0.9; // nome em cima da cabeça
      const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
      const v = new Vector3();
      for (const dx of [-r, r]) for (const dz of [-r, r]) for (const dy of [0, top]) {
        v.set(p.x + dx, p.y + dy, p.z + dz).project(camera);
        const x = (v.x + 1) / 2;
        const y = (1 - v.y) / 2;
        box.x0 = Math.min(box.x0, x);
        box.x1 = Math.max(box.x1, x);
        box.y0 = Math.min(box.y0, y);
        box.y1 = Math.max(box.y1, y);
      }
      return box;
    },
  };
}
