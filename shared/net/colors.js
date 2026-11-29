// Cor de cada jogador da sala (F3-04). Código puro: roda no servidor, no cliente e nos testes.
// O servidor guarda a posição da cor em PLAYER_COLORS e a manda no welcome e no playerJoined.
import { PLAYER_COLORS } from '../constants.js';

/**
 * Escolhe a cor de quem entra: a primeira da lista que ninguém da sala usa. Se todas estiverem em
 * uso (sala maior que a lista), a menos usada (empate: a primeira da lista).
 * @param {Iterable<number>} taken posições das cores de quem já está na sala
 * @param {readonly string[]} [palette]
 * @returns {number} posição em palette
 */
export function pickColorIndex(taken, palette = PLAYER_COLORS) {
  const uses = new Array(palette.length).fill(0);
  for (const i of taken) if (Number.isInteger(i) && i >= 0 && i < palette.length) uses[i]++;
  let best = 0;
  for (let i = 1; i < palette.length; i++) if (uses[i] < uses[best]) best = i;
  return best;
}

/** Cor (hex '#rrggbb') de uma posição recebida; posição inválida ou ausente vira a primeira cor. */
export function colorOf(index, palette = PLAYER_COLORS) {
  return Number.isInteger(index) && index >= 0 && index < palette.length ? palette[index] : palette[0];
}
