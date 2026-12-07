// Mola criticamente amortecida com solução exata: chega ao alvo sem passar do ponto e dá o mesmo
// resultado a 30, 60 ou 144 quadros por segundo (não depende do tamanho do passo). A velocidade
// continua de onde estava quando o alvo muda: a pose nova começa da anterior, sem tranco.
// Sem DOM e sem Three.js.

/**
 * Avança a mola `s` ({ p, v }) até `target` por `dt` s. `omega` (1/s) é a rapidez: o pico de um
 * impulso fica em 1/omega s e 95% do caminho em ~4,7/omega s.
 */
export function critSpring(s, target, omega, dt) {
  if (!(dt > 0)) return s.p;
  if (!(omega > 0)) {
    s.p = target;
    s.v = 0;
    return s.p;
  }
  const x = s.p - target;
  const k = s.v + omega * x;
  const e = Math.exp(-omega * dt);
  s.p = target + (x + k * dt) * e;
  s.v = (s.v - omega * k * dt) * e;
  if (Math.abs(s.p - target) < 1e-6 && Math.abs(s.v) < 1e-5) {
    s.p = target;
    s.v = 0;
  }
  return s.p;
}

/** Impulso com pico `peak` em 1/omega s numa mola parada (soma velocidade: continua de onde está). */
export function springKick(s, peak, omega) {
  s.v += peak * omega * Math.E;
}
