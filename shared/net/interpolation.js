// Movimento suave dos outros jogadores (F3-03). Código puro: sem Three.js e sem DOM.
//
// O servidor manda o estado dos outros só NET.TICK_RATE vezes por segundo. Em vez de desenhar
// cada um no último ponto recebido (pulos de mais de 2 m a 45 m/s), o cliente desenha todos
// NET.INTERP_DELAY no passado, misturando os dois estados recebidos em volta dessa hora.
//
// Todas as horas aqui estão em segundos (a hora do servidor chega em ms no snapshot: dividir
// por 1000 antes de usar).
//   - createStateBuffer / pushState: fila de estados de um jogador, com a hora do servidor.
//   - sampleState: estado na hora pedida (mistura, continua pela velocidade ou pula no teleporte).
//   - createServerClock: estimativa suave da hora do servidor e da hora de desenho.
import { NET } from '../constants.js';
import { wrapAngle } from './snapshot.js';

/** Fila vazia de estados de um jogador: [{ time, state }], do mais velho para o mais novo. */
export function createStateBuffer() {
  return [];
}

/**
 * Guarda um estado com a hora do servidor (s). Estado com hora igual ou mais velha que o último
 * é descartado (chegou fora de ordem). Saem os estados mais velhos que NET.INTERP_BUFFER_TIME
 * antes do mais novo. Devolve true quando guardou.
 */
export function pushState(buffer, time, state, net = NET) {
  const last = buffer[buffer.length - 1];
  if (last && time <= last.time) return false;
  buffer.push({ time, state });
  const oldest = time - net.INTERP_BUFFER_TIME;
  let drop = 0;
  while (drop < buffer.length - 1 && buffer[drop].time < oldest) drop++;
  if (drop > 0) buffer.splice(0, drop);
  return true;
}

const lerp = (a, b, t) => a + (b - a) * t;
const lerpVec = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t) });

/** Giro de a até b pelo caminho mais curto (350 graus para 10 graus passa por 0, não por 180). */
export function lerpAngle(a, b, t) {
  return wrapAngle(a + wrapAngle(b - a) * t);
}

/** Cópia do estado (o desenho pode mexer no resultado sem estragar a fila). */
function copyState(s) {
  return { ...s, pos: { ...s.pos }, vel: { ...s.vel } };
}

/** Distância entre as posições de dois estados (m). */
function distance(a, b) {
  return Math.hypot(b.pos.x - a.pos.x, b.pos.y - a.pos.y, b.pos.z - a.pos.z);
}

/**
 * Estado do jogador na hora `time` (s, relógio do servidor).
 * - Entre dois estados: posição, velocidade e giro vertical em linha reta; giro horizontal pelo
 *   caminho mais curto; o resto (arma, agachado, parede, morto) vem do estado mais perto.
 * - Teleporte (renascer, cair do mapa): se os dois estados estão a mais de NET.SNAP_DISTANCE,
 *   não mistura: fica no primeiro até a hora do segundo e então pula direto.
 * - Sem estado mais novo que a hora pedida: continua pela última velocidade por no máximo
 *   NET.EXTRAPOLATE_MAX e então para onde chegou (morto não anda).
 * - Antes do estado mais velho: o mais velho.
 * Devolve null com a fila vazia.
 */
export function sampleState(buffer, time, net = NET) {
  if (buffer.length === 0) return null;
  const first = buffer[0];
  if (time <= first.time) return copyState(first.state);
  const last = buffer[buffer.length - 1];
  if (time >= last.time) {
    const out = copyState(last.state);
    if (out.dead) return out;
    const dt = Math.min(time - last.time, net.EXTRAPOLATE_MAX);
    out.pos.x += out.vel.x * dt;
    out.pos.y += out.vel.y * dt;
    out.pos.z += out.vel.z * dt;
    return out;
  }
  // Procura do fim, porque a hora pedida fica quase sempre perto dos estados mais novos.
  let i = buffer.length - 2;
  while (i > 0 && buffer[i].time > time) i--;
  const a = buffer[i];
  const b = buffer[i + 1];
  if (distance(a.state, b.state) > net.SNAP_DISTANCE) return copyState(a.state);
  const t = (time - a.time) / (b.time - a.time);
  const near = t < 0.5 ? a.state : b.state;
  return {
    ...near,
    pos: lerpVec(a.state.pos, b.state.pos, t),
    vel: lerpVec(a.state.vel, b.state.vel, t),
    yaw: lerpAngle(a.state.yaw, b.state.yaw, t),
    pitch: lerp(a.state.pitch, b.state.pitch, t),
  };
}

/**
 * Relógio do servidor visto pelo cliente. Horas em segundos; `local` é o relógio do navegador
 * (performance.now() / 1000).
 * - Cada snapshot dá uma amostra da diferença entre os relógios (hora do servidor menos a hora
 *   em que chegou). A estimativa anda só NET.CLOCK_SMOOTHING do caminho até cada amostra, então
 *   uma mensagem atrasada não faz o desenho saltar. Diferença maior que NET.CLOCK_RESYNC (o
 *   servidor reiniciou, a aba ficou parada) troca a estimativa de uma vez.
 * - O ping/pong mede o tempo de ida e volta; metade dele é somada (a mensagem levou esse tempo
 *   para chegar), também suavizado.
 * - A hora de desenho é a hora do servidor menos NET.INTERP_DELAY e nunca volta para trás.
 */
export function createServerClock(net = NET) {
  let offset = null; // hora do servidor - hora local, sem o caminho da mensagem (s)
  let rtt = 0; // tempo de ida e volta (s)
  let lastRender = -Infinity;
  return {
    /** Snapshot com a hora do servidor `serverTime` chegou na hora local `local`. */
    onSnapshot(serverTime, local) {
      const sample = serverTime - local;
      if (offset === null || Math.abs(sample - offset) > net.CLOCK_RESYNC) offset = sample;
      else offset += (sample - offset) * net.CLOCK_SMOOTHING;
    },
    /** Resposta do ping: `sentAt` e `local` são as horas locais de envio e de chegada. */
    onPong(sentAt, local) {
      const sample = local - sentAt;
      if (!(sample >= 0)) return;
      rtt = rtt === 0 ? sample : rtt + (sample - rtt) * net.CLOCK_SMOOTHING;
    },
    get synced() {
      return offset !== null;
    },
    get rtt() {
      return rtt;
    },
    /** Hora estimada do servidor agora (s), ou null antes do primeiro snapshot. */
    serverNow(local) {
      return offset === null ? null : local + offset + rtt / 2;
    },
    /** Hora em que os outros jogadores são desenhados: servidor agora menos NET.INTERP_DELAY. */
    renderTime(local) {
      if (offset === null) return null;
      const t = this.serverNow(local) - net.INTERP_DELAY;
      // Sem voltar para trás (a estimativa pode descer um pouco); depois de um salto grande
      // (ressincronizou) segue a hora nova.
      lastRender = t < lastRender && lastRender - t < net.CLOCK_RESYNC ? lastRender : t;
      return lastRender;
    },
    reset() {
      offset = null;
      rtt = 0;
      lastRender = -Infinity;
    },
  };
}
