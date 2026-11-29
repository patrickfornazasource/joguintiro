// Superfícies de Tinta UV (F4-02). Código puro (sem Three.js, sem DOM): o servidor usa o mesmo
// módulo na F4-03 para decidir a Tinta UV da sala.
//
// GDD seção 3, Pilar 3: superfícies de Tinta UV dentro da aura de luz negra acendem e ficam sólidas
// por alguns segundos, para todos.
//
// Estado: cada bloco de Tinta UV do mapa está apagado ou aceso, com o tempo que falta para apagar.
// O arquivo do mapa só diz onde ficam os blocos (F4-07); aceso ou apagado é estado do jogo, guardado
// aqui e escrito no campo `active` da cópia do mapa usada para jogar (a colisão lê esse campo, e
// sem ele o bloco conta como apagado). Começa tudo apagado.
//
// Regra (números no grupo UV de shared/constants.js, provisórios):
// - um bloco que encosta em alguma aura (esfera da aura contra a caixa do bloco) acende e o tempo
//   dele vai para UV_ACTIVE_TIME; enquanto alguma aura encosta, o tempo recomeça;
// - fora de toda aura, o tempo desce; em 0, apaga (quem estava em cima cai);
// - quem está dentro do espaço do bloco quando ele acende passa por ele até sair
//   (shared/physics/collide.js, insideLitUv).
import { UV } from '../constants.js';
import { BOX_TYPES } from '../maps/format.js';

/**
 * A esfera (centro, raio) encosta na caixa? Distância do centro ao ponto mais perto da caixa.
 * Raio 0 (sem aura) nunca encosta.
 */
export function sphereTouchesBox(center, radius, b) {
  if (!(radius > 0)) return false;
  let d2 = 0;
  for (const k of ['x', 'y', 'z']) {
    const v = center[k];
    const near = v < b.min[k] ? b.min[k] : v > b.max[k] ? b.max[k] : v;
    d2 += (v - near) ** 2;
  }
  return d2 <= radius * radius;
}

/** Escreve aceso/apagado de cada bloco no campo `active` (o que a colisão e o desenho leem). */
function writeActive(state) {
  state.boxes.forEach((b, i) => {
    b.active = state.timers[i] > 0;
  });
}

/**
 * Estado da Tinta UV de um mapa, com todos os blocos apagados.
 * `map` é a cópia para jogar (o arquivo do mapa não muda): use ela na física e no desenho.
 * @param {{ boxes: Array }} mapFile mapa como vem do arquivo (shared/maps)
 * @returns {{ map: object, boxes: Array, timers: number[] }}
 */
export function createUvPaint(mapFile) {
  const boxes = [];
  const map = {
    ...mapFile,
    boxes: mapFile.boxes.map((b) => {
      if (!b || b.type !== BOX_TYPES.UV) return b;
      const copy = { ...b, active: false };
      boxes.push(copy);
      return copy;
    }),
  };
  return { map, boxes, timers: boxes.map(() => 0) };
}

/** Apaga todos os blocos (nascer e renascer no jogo sozinho). */
export function resetUvPaint(state) {
  state.timers.fill(0);
  writeActive(state);
}

/**
 * Acende todos os blocos por `time` segundos (testes de física e varredura com tudo aceso).
 * @param {number} [time] (s)
 */
export function lightAllUv(state, time = UV.UV_ACTIVE_TIME) {
  state.timers.fill(time);
  writeActive(state);
}

/**
 * Um passo da Tinta UV.
 * @param {ReturnType<typeof createUvPaint>} state
 * @param {Array<{ center: {x:number,y:number,z:number}, radius: number }>} auras auras de todos os
 *   jogadores (shared/uv/aura.js, playerAura); raio 0 = sem aura
 * @param {number} dt (s)
 * @param {typeof UV} [cfg]
 * @returns {{ lit: number[], off: number[] }} índices dos blocos que acenderam e que apagaram neste passo
 */
export function stepUvPaint(state, auras, dt, cfg = UV) {
  const lit = [];
  const off = [];
  state.boxes.forEach((b, i) => {
    const was = state.timers[i] > 0;
    const touched = auras.some((a) => a && sphereTouchesBox(a.center, a.radius, b));
    if (touched) state.timers[i] = cfg.UV_ACTIVE_TIME;
    else state.timers[i] = Math.max(0, state.timers[i] - dt);
    if (state.timers[i] <= 1e-9) state.timers[i] = 0;
    const now = state.timers[i] > 0;
    if (now && !was) lit.push(i);
    if (was && !now) off.push(i);
  });
  writeActive(state);
  return { lit, off };
}

/**
 * Resumo para o painel F3: quantos blocos acesos e o tempo que falta no aceso mais perto de `pos`.
 * @returns {{ lit: number, total: number, nearestTime: number | null }}
 */
export function uvPaintSummary(state, pos) {
  let lit = 0;
  let best = Infinity;
  let nearestTime = null;
  state.boxes.forEach((b, i) => {
    if (!(state.timers[i] > 0)) return;
    lit++;
    let d2 = 0;
    for (const k of ['x', 'y', 'z']) {
      const v = pos[k];
      const near = v < b.min[k] ? b.min[k] : v > b.max[k] ? b.max[k] : v;
      d2 += (v - near) ** 2;
    }
    if (d2 < best) {
      best = d2;
      nearestTime = state.timers[i];
    }
  });
  return { lit, total: state.boxes.length, nearestTime };
}
