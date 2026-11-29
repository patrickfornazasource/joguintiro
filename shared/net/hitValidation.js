// Conferência dos tiros pela rede (F3-05). Código puro (sem rede, sem relógio próprio, sem
// Three.js): o servidor chama, os testes chamam com o que quiserem.
//
// Nesta fase quem atira acha o acerto no próprio computador (contra os bonecos que vê, 100 ms no
// passado) e manda um pedido. O servidor confere os limites com o que ele sabe (o último estado de
// cada um) e decide. Nenhuma fórmula de dano é copiada: tudo vem de shared/combat/.
//
// Ordem (ficha F3-05): vivos e na mesma sala, cadência, origem, distância, parede, dano máximo.
// O dano é sempre o do servidor; o pedido nem leva número de dano.
//
// Relógio (decisão provisória D2): a cadência é medida na hora de jogo do cliente (ct, s), que não
// pode andar mais rápido que a do servidor (NET.CLIENT_CLOCK_SLACK).
import { NET, MOVE, WEAPONS, PLAYER, CHARGE } from '../constants.js';
import { rifleDamage, sprayPelletDamage, sniperDamage, weaponInterval, aimDir } from '../combat/weapons.js';
import { castRay } from '../combat/hitscan.js';
import { playerHitbox } from '../combat/playerBox.js';
import { minRechargeTime } from '../combat/charge.js';

/** Motivos de recusa (contados por jogador no servidor, painel F3). */
export const REJECT = Object.freeze({
  DEAD_SHOOTER: 'deadShooter',
  CLOCK: 'clock',
  CADENCE: 'cadence',
  ORIGIN: 'origin',
  UNKNOWN_TARGET: 'unknownTarget',
  DEAD_TARGET: 'deadTarget',
  SELF: 'self',
  RANGE: 'range',
  WALL: 'wall',
  SPREAD: 'spread',
  CHARGE: 'charge',
  /** Não recusa: o dano foi limitado (velocidade, distância do Spray ou cabeça que virou corpo). */
  LIMITED: 'limited',
});

/** Alcance do raio de cada arma (m). */
function weaponRange(weaponId, cfg) {
  switch (weaponId) {
    case 'rifle':
      return cfg.RIFLE_RANGE;
    case 'spray':
      return cfg.SPRAY_RANGE;
    case 'sniper':
      return cfg.SNIPER_RANGE;
    default:
      return 0;
  }
}

const speedOf = (v) => Math.hypot(v.x, v.y, v.z);
const flatSpeed = (v) => Math.hypot(v.x, v.z);

/** Distância de um ponto até uma caixa (0 dentro). */
function distToBox(p, b) {
  const dx = Math.max(b.min.x - p.x, 0, p.x - b.max.x);
  const dy = Math.max(b.min.y - p.y, 0, p.y - b.max.y);
  const dz = Math.max(b.min.z - p.z, 0, p.z - b.max.z);
  return Math.hypot(dx, dy, dz);
}

/**
 * Tempo em que um estado pode estar atrasado em relação ao que o atirador viu (s): o desenho é
 * INTERP_DELAY no passado e o estado chega a cada 1 / TICK_RATE (decisão provisória D3).
 */
export function staleWindow(net = NET) {
  return net.INTERP_DELAY + 1 / net.TICK_RATE;
}

/** Folga da distância para um alvo com este estado (m): fixa mais a velocidade dele vezes o atraso (D3). */
export function distanceSlack(state, net = NET) {
  return net.HIT_DISTANCE_SLACK + speedOf(state.vel) * staleWindow(net);
}

/**
 * Relógio do cliente (D2): `clock` = { ct0, t0 } (hora do cliente e do servidor no primeiro pedido
 * depois de entrar ou renascer), ou null. Recusa se o cliente andou mais que o servidor mais a
 * folga. Se o cliente ficou muito para trás (aba parada, travada), a base anda junto, para ele não
 * juntar "tempo guardado" e depois atirar em sequência.
 * @returns {{ ok: boolean, clock: { ct0: number, t0: number } }} o relógio novo (guardar só se ok)
 */
export function checkClock(clock, ct, now, net = NET) {
  if (!clock) return { ok: true, clock: { ct0: ct, t0: now } };
  const slack = net.CLIENT_CLOCK_SLACK;
  const lead = ct - clock.ct0 - (now - clock.t0);
  if (lead > slack + 1e-9) return { ok: false, clock };
  if (lead < -slack) return { ok: true, clock: { ct0: ct + slack, t0: now } };
  return { ok: true, clock };
}

/**
 * Cadência (cooldown único, como no cliente): `fire` = { w, ct0, last, b } do disparo anterior (arma,
 * hora do começo, hora do último tiro, número do tiro na rajada) ou null.
 * Disparo novo (b = 1): espera da arma anterior (weaponInterval) desde o começo dele e, se a arma
 * mudou, a troca (WEAPON_SWITCH_TIME) desde o último tiro. Tiro 2 e 3 do Rifle: a mesma rajada, o
 * número seguinte, no máximo RIFLE_BURST_SHOTS, (b - 1) x RIFLE_BURST_SPACING desde o primeiro.
 * Tudo com a folga NET.FIRE_INTERVAL_SLACK.
 * @returns {{ ok: boolean, fire: object }} o estado novo (guardar só se ok)
 */
export function checkCadence(fire, weaponId, ct, burst = 1, cfg = WEAPONS, net = NET) {
  const slack = net.FIRE_INTERVAL_SLACK;
  if (burst > 1) {
    const shots = Math.max(1, Math.round(cfg.RIFLE_BURST_SHOTS));
    const ok = weaponId === 'rifle' && fire && fire.w === 'rifle' && fire.b === burst - 1 && burst <= shots
      && ct + 1e-9 >= fire.last && ct - fire.ct0 + 1e-9 >= (burst - 1) * cfg.RIFLE_BURST_SPACING - slack;
    return ok ? { ok: true, fire: { ...fire, last: ct, b: burst } } : { ok: false, fire };
  }
  if (fire) {
    if (ct - fire.ct0 + 1e-9 < weaponInterval(fire.w, cfg) - slack) return { ok: false, fire };
    if (weaponId !== fire.w && ct - fire.last + 1e-9 < cfg.WEAPON_SWITCH_TIME - slack) return { ok: false, fire };
    if (ct + 1e-9 < fire.last) return { ok: false, fire };
  }
  return { ok: true, fire: { w: weaponId, ct0: ct, last: ct, b: 1 } };
}

/**
 * Origem do tiro perto do olho do último estado de quem atira: até HIT_DISTANCE_SLACK mais a
 * distância que ele anda entre dois estados (velocidade / CLIENT_SEND_RATE). O olho fica entre a
 * altura agachado e em pé (o cliente mira do olho de agora).
 */
export function originOk(origin, state, net = NET, player = PLAYER) {
  const lo = state.pos.y + player.CROUCH_EYE_HEIGHT;
  const hi = state.pos.y + player.EYE_HEIGHT;
  const y = Math.max(lo, Math.min(hi, origin.y));
  const d = Math.hypot(origin.x - state.pos.x, origin.y - y, origin.z - state.pos.z);
  return d <= net.HIT_DISTANCE_SLACK + speedOf(state.vel) / net.CLIENT_SEND_RATE + 1e-9;
}

/** Ângulo entre dois vetores de comprimento 1 (rad). */
function angleBetween(a, b) {
  const dot = Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z));
  return Math.acos(dot);
}

/** Começo comum de todo pedido: quem atira vivo e relógio dentro do limite. */
function checkShooter(shooter, ct, now, net) {
  if (!shooter || !shooter.alive || !shooter.state) return { ok: false, reason: REJECT.DEAD_SHOOTER };
  const clock = checkClock(shooter.clock, ct, now, net);
  if (!clock.ok) return { ok: false, reason: REJECT.CLOCK };
  return { ok: true, clock: clock.clock };
}

/**
 * Confere um pedido de acerto de raio (Rifle, Spray, Sniper).
 * @param {{ weapon: 'rifle'|'spray'|'sniper', ct: number, origin: {x,y,z}, yaw: number, pitch: number,
 *   speed: number, burst: number, hits: Array<{ targetId: string, part: 'head'|'body', dist: number,
 *   yaw?: number, pitch?: number }> }} req pedido já lido (shared/net/protocol.js)
 * @param {{ shooter: { id: string, state: object, alive: boolean, fire: object|null, clock: object|null },
 *   targets: Map<string, { state: object, alive: boolean, health: number }>, map: object, now: number }} ctx
 *   now = hora do servidor (s); state = último estado aceito (shared/net/snapshot.js)
 * @returns {{ ok: false, reason: string } | { ok: true, fire: object, clock: object,
 *   hits: Array<{ targetId, part, damage, point, hitkill, dir }>, discarded: Array<string>, limited: number }}
 */
export function validateHit(req, ctx, { cfg = WEAPONS, net = NET, move = MOVE, player = PLAYER } = {}) {
  const { shooter, targets, map, now } = ctx;
  const start = checkShooter(shooter, req.ct, now, net);
  if (!start.ok) return start;
  const cadence = checkCadence(shooter.fire, req.weapon, req.ct, req.burst, cfg, net);
  if (!cadence.ok) return { ok: false, reason: REJECT.CADENCE };
  if (!originOk(req.origin, shooter.state, net, player)) return { ok: false, reason: REJECT.ORIGIN };

  const range = weaponRange(req.weapon, cfg);
  const aim = aimDir(req.yaw, req.pitch);
  // Velocidade usada no dano: a informada, até MOVE.MAX_SPEED e até a do último estado mais a folga.
  const maxSpeed = Math.min(move.MAX_SPEED, flatSpeed(shooter.state.vel) + net.SPEED_SLACK);
  const speed = Math.max(0, Math.min(req.speed, maxSpeed));
  let limited = req.speed > speed + 1e-9 ? 1 : 0;
  const coneMax = ((cfg.SPRAY_SPREAD_DEG / 2) * Math.PI) / 180 + 4 / net.ANGLE_SCALE; // mais o arredondamento
  const hits = [];
  const discarded = [];
  for (const h of req.hits) {
    if (h.targetId === shooter.id) {
      discarded.push(REJECT.SELF);
      continue;
    }
    const t = targets.get(h.targetId);
    if (!t || !t.state) {
      discarded.push(REJECT.UNKNOWN_TARGET);
      continue;
    }
    if (!t.alive) {
      discarded.push(REJECT.DEAD_TARGET);
      continue;
    }
    if (!(h.dist >= 0) || h.dist > range + 1e-6) {
      discarded.push(REJECT.RANGE);
      continue;
    }
    let dir = aim;
    if (req.weapon === 'spray') {
      dir = aimDir(h.yaw, h.pitch);
      if (angleBetween(dir, aim) > coneMax) {
        discarded.push(REJECT.SPREAD);
        continue;
      }
    }
    const point = { x: req.origin.x + dir.x * h.dist, y: req.origin.y + dir.y * h.dist, z: req.origin.z + dir.z * h.dist };
    const box = playerHitbox(t.state, { player });
    const full = { min: box.body.min, max: box.head.max };
    const slack = distanceSlack(t.state, net);
    if (distToBox(point, full) > slack + 1e-9) {
      discarded.push(REJECT.RANGE);
      continue;
    }
    // Parede no caminho: o raio até o ponto do acerto não pode bater numa caixa sólida do mapa.
    const ray = castRay(req.origin, dir, Math.max(0, h.dist - 1e-3), { map });
    if (ray.kind === 'box') {
      discarded.push(REJECT.WALL);
      continue;
    }
    // Cabeça só se a altura do raio no acerto cabe na cabeça do servidor (mais a folga).
    let part = h.part === 'head' ? 'head' : 'body';
    if (part === 'head') {
      const hs = net.HEAD_HEIGHT_SLACK + Math.abs(t.state.vel.y) * staleWindow(net);
      if (point.y < box.head.min.y - hs || point.y > box.head.max.y + hs) {
        part = 'body';
        limited++;
      }
    }
    let damage;
    let hitkill = false;
    if (req.weapon === 'rifle') {
      damage = rifleDamage(speed, cfg, move) * (part === 'head' ? cfg.HEADSHOT_MULT : 1);
    } else if (req.weapon === 'spray') {
      // A distância informada já foi presa ao alvo do servidor (o ponto do acerto fica a no máximo a
      // folga da caixa dele): dizer "de perto" com o alvo longe é recusado acima, sem dano cheio.
      damage = sprayPelletDamage(h.dist, speed, cfg, move) * (part === 'head' ? cfg.SPRAY_HEADSHOT_MULT : 1);
    } else {
      const d = sniperDamage(speed, part, t.health ?? 0, cfg);
      damage = d.damage;
      hitkill = d.hitkill;
    }
    hits.push({ targetId: h.targetId, part, damage, point, hitkill, dir });
  }
  return { ok: true, fire: cadence.fire, clock: start.clock, hits, discarded, limited };
}

/**
 * Confere um lançamento de Lata: quem atira vivo, relógio, cadência (a Lata entra no mesmo
 * cooldown das outras armas) e origem. A simulação e o dano ficam com o servidor (projectiles.js).
 * @returns {{ ok: false, reason: string } | { ok: true, fire: object, clock: object, dir: {x,y,z} }}
 */
export function validateCan(req, ctx, { cfg = WEAPONS, net = NET, player = PLAYER } = {}) {
  const { shooter, now } = ctx;
  const start = checkShooter(shooter, req.ct, now, net);
  if (!start.ok) return start;
  const cadence = checkCadence(shooter.fire, 'can', req.ct, 1, cfg, net);
  if (!cadence.ok) return { ok: false, reason: REJECT.CADENCE };
  if (!originOk(req.origin, shooter.state, net, player)) return { ok: false, reason: REJECT.ORIGIN };
  return { ok: true, fire: cadence.fire, clock: start.clock, dir: aimDir(req.yaw, req.pitch) };
}

/**
 * Confere uma Descarga (decisão provisória D5): o servidor não sabe a Carga de ninguém até a F8.
 * Aceita Carga gasta entre DISCHARGE_MIN_CHARGE e CHARGE_MAX e só se, desde a última Descarga
 * (`shooter.lastDischarge`, hora do cliente; null depois de entrar ou renascer, que enchem a Carga),
 * deu tempo de juntar essa Carga no ganho máximo (minRechargeTime). Também relógio e origem.
 * @returns {{ ok: false, reason: string } | { ok: true, clock: object, dir: {x,y,z}, spent: number }}
 */
export function validateDischarge(req, ctx, { cfg = WEAPONS, net = NET, charge = CHARGE, move = MOVE, player = PLAYER } = {}) {
  const { shooter, now } = ctx;
  const start = checkShooter(shooter, req.ct, now, net);
  if (!start.ok) return start;
  if (!(req.charge + 1e-9 >= cfg.DISCHARGE_MIN_CHARGE) || req.charge > charge.CHARGE_MAX + 1e-9) return { ok: false, reason: REJECT.CHARGE };
  const last = shooter.lastDischarge;
  if (last !== null && last !== undefined && req.ct - last + 1e-9 < minRechargeTime(req.charge, charge, move) - net.FIRE_INTERVAL_SLACK) {
    return { ok: false, reason: REJECT.CHARGE };
  }
  if (!originOk(req.origin, shooter.state, net, player)) return { ok: false, reason: REJECT.ORIGIN };
  return { ok: true, clock: start.clock, dir: aimDir(req.yaw, req.pitch), spent: req.charge };
}
