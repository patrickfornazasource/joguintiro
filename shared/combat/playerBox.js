// Caixa de acerto de um jogador (F3-04). Código puro (sem Three.js, sem DOM).
//
// Uma só fonte para "onde o jogador está": o desenho do jogador remoto (src/world/remotePlayers.js)
// usa estas medidas agora e o combate do servidor (F3-05) usa as mesmas, para o boneco que você vê
// ser exatamente o que o tiro acerta.
//
// As medidas são as do tiro de hoje (shared/combat/hitscan.js): a caixa do corpo é a coluna
// quadrada de raio PLAYER.RADIUS e altura PLAYER.HEIGHT (PLAYER.CROUCH_HEIGHT agachado ou
// deslizando), com os lados alinhados aos eixos do mapa (não gira com a mira); a cabeça são os
// TARGETS.TARGET_HEAD_HEIGHT metros do topo dessa caixa, como nos alvos de treino (F2-05).
import { PLAYER, TARGETS } from '../constants.js';
import { targetBox } from './hitscan.js';

/**
 * Corpo e cabeça de um jogador.
 * @param {{ pos: {x,y,z}, low?: boolean }} state pos = pés; low = agachado ou deslizando
 * @param {{ player?: typeof PLAYER, targets?: typeof TARGETS }} [cfg]
 * @returns {{ pos: {x,y,z}, radius: number, height: number, headHeight: number,
 *   body: { min: {x,y,z}, max: {x,y,z} }, head: { min: {x,y,z}, max: {x,y,z} } }}
 *   `pos`, `radius`, `height` e `headHeight` têm o formato que castRay e hitPart esperam de um alvo;
 *   `body` é a parte de baixo (até a base da cabeça) e `head` a parte de cima, sem sobrepor.
 */
export function playerHitbox(state, { player = PLAYER, targets = TARGETS } = {}) {
  const height = state.low ? player.CROUCH_HEIGHT : player.HEIGHT;
  const headHeight = Math.min(targets.TARGET_HEAD_HEIGHT, height);
  const shape = { pos: { x: state.pos.x, y: state.pos.y, z: state.pos.z }, radius: player.RADIUS, height, headHeight };
  const full = targetBox(shape);
  const neck = full.max.y - headHeight;
  return {
    ...shape,
    body: { min: { ...full.min }, max: { x: full.max.x, y: neck, z: full.max.z } },
    head: { min: { x: full.min.x, y: neck, z: full.min.z }, max: { ...full.max } },
  };
}
