// Tinta UV acesa e apagada para as varreduras de física (F4-02). Usado pelos testes (não é código
// do jogo): a varredura de saída do mapa e a de escalada rodam com os dois estados, porque um bloco
// aceso é sólido (dá para pisar e correr nele) e um apagado é atravessado.
import { createUvPaint, lightAllUv } from '../../shared/uv/paint.js';

/** Cópia para jogar com toda a Tinta UV apagada. */
export const uvOff = (map) => createUvPaint(map).map;

/** Cópia para jogar com toda a Tinta UV acesa. */
export function uvLit(map) {
  const s = createUvPaint(map);
  lightAllUv(s);
  return s.map;
}

/** Os dois estados, com o nome para a mensagem do teste. */
export const uvStates = (map) => [['Tinta UV apagada', uvOff(map)], ['Tinta UV acesa', uvLit(map)]];
