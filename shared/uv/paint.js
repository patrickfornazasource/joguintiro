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

/** Ponto da caixa mais perto de `p` (o próprio `p` se estiver dentro). Escreve em `out` se vier. */
export function closestPointOnBox(p, b, out = { x: 0, y: 0, z: 0 }) {
  for (const k of ['x', 'y', 'z']) {
    const v = p[k];
    out[k] = v < b.min[k] ? b.min[k] : v > b.max[k] ? b.max[k] : v;
  }
  return out;
}

/**
 * Ponto de contato da aura com um bloco de Tinta UV (F5-06): de onde o bloco começa a acender no
 * desenho. É o ponto do bloco mais perto do centro da aura que encosta nele; com várias, a mais
 * perto. Sem aura encostando (ex.: na sala o estado vem do servidor um pouco depois), usa a aura
 * acesa mais perto; sem nenhuma aura, o centro do bloco. Sai só das auras já calculadas
 * (shared/uv/aura.js), então funciona igual no jogo sozinho e na sala, sem mensagem nova de rede.
 * @param {{ min: object, max: object }} b bloco
 * @param {Array<{ center: {x:number,y:number,z:number}, radius: number }>} auras
 * @param {{x:number,y:number,z:number}} [out] onde escrever (para não criar objeto)
 */
export function uvContactPoint(b, auras, out = { x: 0, y: 0, z: 0 }) {
  let best = null;
  let bestD2 = Infinity;
  let bestTouch = false;
  const near = { x: 0, y: 0, z: 0 };
  for (const a of auras ?? []) {
    if (!a || !(a.radius > 0)) continue;
    closestPointOnBox(a.center, b, near);
    const d2 = (a.center.x - near.x) ** 2 + (a.center.y - near.y) ** 2 + (a.center.z - near.z) ** 2;
    const touch = d2 <= a.radius * a.radius;
    // Quem encosta ganha de quem não encosta; entre iguais, o mais perto.
    if ((touch && !bestTouch) || (touch === bestTouch && d2 < bestD2)) {
      best = a;
      bestD2 = d2;
      bestTouch = touch;
    }
  }
  if (!best) {
    out.x = (b.min.x + b.max.x) / 2;
    out.y = (b.min.y + b.max.y) / 2;
    out.z = (b.min.z + b.max.z) / 2;
    return out;
  }
  return closestPointOnBox(best.center, b, out);
}

/** Distância do ponto `p` ao canto do bloco mais longe dele (até onde o acender precisa chegar). */
export function farthestCornerDistance(p, b) {
  let d2 = 0;
  for (const k of ['x', 'y', 'z']) d2 += Math.max(Math.abs(p[k] - b.min[k]), Math.abs(p[k] - b.max[k])) ** 2;
  return Math.sqrt(d2);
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
 * @returns {{ lit: number[], off: number[], litBy: number[][] }} índices dos blocos que acenderam e
 *   que apagaram neste passo; litBy[k]: posições em `auras` das auras que acenderam o bloco lit[k]
 *   (F4-06: quem ganha o bônus de Carga; dois juntos, os dois ganham)
 */
export function stepUvPaint(state, auras, dt, cfg = UV) {
  const lit = [];
  const off = [];
  const litBy = [];
  state.boxes.forEach((b, i) => {
    const was = state.timers[i] > 0;
    const touched = auras.some((a) => a && sphereTouchesBox(a.center, a.radius, b));
    if (touched) state.timers[i] = cfg.UV_ACTIVE_TIME;
    else state.timers[i] = Math.max(0, state.timers[i] - dt);
    if (state.timers[i] <= 1e-9) state.timers[i] = 0;
    const now = state.timers[i] > 0;
    if (now && !was) {
      lit.push(i);
      const who = [];
      auras.forEach((a, k) => {
        if (a && sphereTouchesBox(a.center, a.radius, b)) who.push(k);
      });
      litBy.push(who);
    }
    if (was && !now) off.push(i);
  });
  writeActive(state);
  return { lit, off, litBy };
}

/**
 * Aviso antes de apagar (F4-04, GDD seção 11): em que ponto do piscar está um bloco, a partir do
 * tempo que falta para ele apagar. Só imagem: o bloco continua aceso e sólido até o tempo acabar
 * (a colisão lê `active`, que não muda aqui). Como sai só do tempo que falta, o piscar é o mesmo no
 * jogo sozinho e na sala, sem mensagem nova de rede. Se uma aura volta a encostar, o tempo
 * recomeça (stepUvPaint) e o piscar para sozinho.
 *
 * Nos últimos UV_WARN_TIME segundos, cada piscada (1 / UV_WARN_BLINK_RATE s) começa fraca e termina
 * forte: o primeiro instante do aviso já é fraco, para a mudança ser notada logo.
 * @param {number} timeLeft tempo que falta para apagar (s); 0 = apagado
 * @param {typeof UV} [cfg]
 * @returns {{ warning: boolean, dim: boolean, level: number }} `warning`: está no aviso; `dim`: está
 *   na parte fraca do piscar; `level`: brilho de 0 (apagado) a 1 (aceso normal)
 */
export function uvWarnState(timeLeft, cfg = UV) {
  if (!(timeLeft > 0)) return { warning: false, dim: false, level: 0 };
  if (timeLeft > cfg.UV_WARN_TIME) return { warning: false, dim: false, level: 1 };
  const rate = cfg.UV_WARN_BLINK_RATE;
  if (!(rate > 0)) return { warning: true, dim: false, level: 1 };
  const t = (cfg.UV_WARN_TIME - timeLeft) * rate; // piscadas desde o começo do aviso
  // Folga contra erro de arredondamento (ex.: 0,5 virar 0,4999...).
  const frac = t - Math.floor(t + 1e-9);
  const dim = frac < 0.5 - 1e-9;
  return { warning: true, dim, level: dim ? cfg.UV_WARN_MIN_LEVEL : 1 };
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
