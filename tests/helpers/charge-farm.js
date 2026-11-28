// Medição da "fazenda" de Carga (decisão do dono em 28/11, item 18): quanto de Carga dá para
// tirar repetindo movimentos que dão bônus. Usado pelos testes e para relatar números no PR
// (não é código do jogo).
//
// 1) Poço de 2 m: a mesma busca de escalada dos testes de movimento (roteiros sorteados com
//    corrida na parede, pulos na parede, pulo duplo e dash). Mede a maior Carga ganha num único
//    voo (de sair do chão até tocar o chão de novo) e quantos bônus de pulo na parede entraram.
// 2) Deslize repetido no chão: segurando W, aperta C a cada 1 s (segura 0,7 s, solta 0,3 s) por
//    10 s. Mede a Carga média por segundo.
import { CHARGE, PHYSICS } from '../../shared/constants.js';
import { box } from '../../shared/maps/format.js';
import { createPlayer, stepPlayer, emptyInput } from '../../shared/physics/player.js';
import { createCharge, updateCharge } from '../../shared/combat/charge.js';
import { climbShapes, searchClimb } from './climb-search.js';

const DT = PHYSICS.FIXED_DT;
// Sem teto de 100 na medição: o que interessa é quanto entraria.
const open = (cfg) => ({ ...cfg, CHARGE_MAX: 1e9 });

/**
 * Poço de 2 m: maior Carga ganha num voo.
 * @returns {{ perFlight: number, bonusPerFlight: number, wallJumpBonusesPerFlight: number }}
 */
export function measureShaftFarm(cfg = CHARGE, { tries = 300, seconds = 6, seed = 7 } = {}) {
  const c = open(cfg);
  const shape = climbShapes()['poco 2 m'];
  let charge = null;
  let lastK = -1;
  let flight = null; // { start, bonus, walljumps }
  const best = { perFlight: 0, bonusPerFlight: 0, wallJumpBonusesPerFlight: 0 };
  const close = () => {
    if (!flight) return;
    best.perFlight = Math.max(best.perFlight, charge.value - flight.start);
    best.bonusPerFlight = Math.max(best.bonusPerFlight, flight.bonus);
    best.wallJumpBonusesPerFlight = Math.max(best.wallJumpBonusesPerFlight, flight.walljumps);
    flight = null;
  };
  searchClimb(shape, {
    tries,
    seconds,
    seed,
    onStep: (p, k) => {
      if (k !== lastK) {
        close();
        charge = createCharge(c);
        charge.value = 0;
        lastK = k;
      }
      const before = charge.value;
      updateCharge(charge, p, DT, c);
      const bonus = charge.value - before - charge.rate * DT;
      if (!p.onGround && !flight) flight = { start: before, bonus: 0, walljumps: 0 };
      if (flight) {
        flight.bonus += bonus;
        if (bonus > 1e-9 && p.events.some((e) => e.type === 'wallJump')) flight.walljumps++;
      }
      if (p.onGround) close();
    },
  });
  close();
  return best;
}

/**
 * Deslize repetido no chão (C a cada 1 s, segurando W, por `seconds` segundos).
 * @returns {{ perSecond: number, bonuses: number }}
 */
export function measureSlideFarm(cfg = CHARGE, { seconds = 10, every = 1, hold = 0.7 } = {}) {
  const c = open(cfg);
  const map = { id: 't', name: 't', spawns: [], boxes: [box(0, -0.5, 0, 4000, 1, 4000)] };
  const p = createPlayer({ x: 0, y: 0, z: 0, yaw: 0 });
  const charge = createCharge(c);
  charge.value = 0;
  // 1 s andando para pegar velocidade antes de começar.
  for (let i = 0; i < 1 / DT; i++) {
    stepPlayer(p, { ...emptyInput(), moveZ: 1, yaw: 0 }, map, DT);
  }
  const steps = Math.round(seconds / DT);
  const period = Math.round(every / DT);
  const holdSteps = Math.round(hold / DT);
  let bonuses = 0;
  for (let i = 0; i < steps; i++) {
    const phase = i % period;
    const crouch = phase < holdSteps;
    stepPlayer(p, { ...emptyInput(), moveZ: 1, yaw: 0, crouch, crouchPressed: phase === 0 }, map, DT);
    const before = charge.value;
    updateCharge(charge, p, DT, c);
    if (charge.value - before - charge.rate * DT > 1e-9) bonuses++;
  }
  return { perSecond: charge.value / seconds, bonuses };
}
