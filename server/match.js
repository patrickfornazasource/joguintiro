// Partida de uma sala (F3-05): vida, mortes, regeneração, renascimento e latas em voo de todos os
// jogadores. O servidor é quem decide: o cliente só pede (hit, can, discharge, fell).
//
// Código puro, sem rede e sem relógio próprio: rooms.js passa as mensagens já lidas e a hora; a
// partida devolve a lista de mensagens a enviar ({ to: id, msg } ou { to: null, msg } para a sala).
// Nenhum número de combate aqui: tudo vem de shared/constants.js e das funções de shared/combat/
// (nenhuma fórmula copiada). A conferência de cada pedido está em shared/net/hitValidation.js.
// F3-06: empurrão ao levar dano (shared/combat/knockback.js), uma chave da sala (`knockback`, decidida
// por quem cria a sala com ?empurrao=1). Ligado, os tiros de raio e a Descarga mandam o empurrão junto
// do dano (o mesmo campo do empurrão da Lata); a Lata continua só com o empurrão da explosão, e a
// queda e a própria Lata não empurram.
import { NET, WEAPONS, HEALTH, PLAYER, PHYSICS, CHARGE, MOVE } from '../shared/constants.js';
import { createKnockbackBudget, hasImpulse, knockbackEnabled } from '../shared/combat/knockback.js';
import { initHealth, applyDamage, stepHealth, chooseSpawn } from '../shared/combat/health.js';
import { createRng } from '../shared/combat/targets.js';
import { createCan, stepProjectile, canExplosionHits } from '../shared/combat/projectiles.js';
import { dischargeHits } from '../shared/combat/weapons.js';
import { playerBox } from '../shared/combat/playerBox.js';
import { advance } from '../shared/loop.js';
import { validateHit, validateCan, validateDischarge, REJECT } from '../shared/net/hitValidation.js';
import { MSG, encodeDamageVictim, encodeDamageAttacker, encodeDeath, encodeRespawn } from '../shared/net/protocol.js';

/** Semente do sorteio entre pontos de nascimento empatados (fixa: testável, como no jogo sozinho). */
const SPAWN_SEED = 1;

const unit = (v) => {
  const m = Math.hypot(v.x, v.y, v.z);
  return m > 1e-9 ? { x: v.x / m, y: v.y / m, z: v.z / m } : { x: 0, y: 0, z: 0 };
};
/** Meio do corpo (onde aparece o número de dano da Lata e da Descarga, como no jogo sozinho). */
const bodyPoint = (b) => ({ x: b.pos.x, y: b.pos.y + b.height * 0.5, z: b.pos.z });

/**
 * @param {{ map: object, net?: object, weapons?: object, health?: object, player?: object,
 *   physics?: object, charge?: object, move?: object, rng?: () => number, knockback?: boolean }} opts
 *   knockback: empurrão ao levar dano nesta sala (F3-06); sem valor, vale WEAPONS.DAMAGE_KNOCKBACK_ENABLED
 */
export function createMatch({ map, net = NET, weapons = WEAPONS, health = HEALTH, player = PLAYER, physics = PHYSICS, charge = CHARGE, move = MOVE, rng = createRng(SPAWN_SEED), knockback }) {
  /** Números do empurrão ao levar dano com a chave da sala (F3-06). */
  const knockCfg = knockback === undefined ? weapons : { ...weapons, DAMAGE_KNOCKBACK_ENABLED: knockback ? 1 : 0 };
  /** id -> jogador da partida */
  const players = new Map();
  let acc = 0;
  let lastNow = null;
  const opts = { cfg: weapons, net, move, player, charge };

  /** Corpo de combate na posição do último estado (caixa da F3-04: a mesma que o cliente acerta). */
  function syncBody(p) {
    if (!p.state) return p.body;
    const hb = playerBox(p.state, { player });
    p.body.pos = hb.pos;
    p.body.height = hb.height;
    p.body.radius = hb.radius;
    p.body.headHeight = hb.headHeight;
    return p.body;
  }

  /** Corpos vivos com posição conhecida (alvos possíveis). */
  function liveBodies(exceptId = null) {
    const out = [];
    for (const p of players.values()) if (p.id !== exceptId && p.state && !p.body.dead) out.push(syncBody(p));
    return out;
  }

  function reject(p, reason, n = 1) {
    p.rejected[reason] = (p.rejected[reason] ?? 0) + n;
  }

  /** Mata (vida chegou a 0): avisa a sala e começa a contar o renascimento. */
  function onDeath(p, byId, weapon, headshot, out) {
    p.deathTimer = health.RESPAWN_DELAY;
    p.projectiles = [];
    p.fire = null;
    out.push({ to: null, msg: encodeDeath({ id: p.id, by: byId, weapon, headshot }) });
  }

  /**
   * Aplica um dano decidido pelo servidor e monta as mensagens: para quem levou (vida nova,
   * direção, empurrão da Lata) e para quem causou (confirmação, marcador e número de dano).
   */
  function hurt(victim, attacker, amount, { weapon, part = 'body', dir, point, impulse, push }, out) {
    const dealt = applyDamage(victim.body, amount, attacker ? attacker.body : null);
    if (!(dealt > 0)) return 0;
    const killed = victim.body.dead;
    const byId = attacker ? attacker.id : null;
    const self = attacker === victim;
    let imp = self ? undefined : impulse;
    // F3-06: empurrão ao levar dano (só ligado na sala, só tiro de outro jogador, só quem continua vivo).
    if (push && !imp && attacker && !self && !killed) {
      const v = push(victim.body, dir, dealt);
      if (hasImpulse(v)) imp = v;
    }
    out.push({ to: victim.id, msg: encodeDamageVictim({ amount: dealt, by: byId, weapon, part, dir, health: victim.body.health, killed, impulse: imp }, net) });
    if (attacker && !self) out.push({ to: attacker.id, msg: encodeDamageAttacker({ to: victim.id, amount: dealt, weapon, part, killed, point }, net) });
    if (killed) onDeath(victim, byId, weapon, part === 'head', out);
    return dealt;
  }

  /** Contexto da conferência: quem atira e o que o servidor sabe dos outros. */
  function context(p, now) {
    const targets = new Map();
    for (const o of players.values()) {
      if (o.id === p.id) continue;
      targets.set(o.id, { state: o.state, alive: !o.body.dead, health: o.body.health });
    }
    return {
      shooter: { id: p.id, state: p.state, alive: !p.body.dead, fire: p.fire, clock: p.clock, lastDischarge: p.lastDischarge },
      targets,
      map,
      now,
    };
  }

  function onHit(p, req, now, out) {
    const r = validateHit(req, context(p, now), opts);
    if (!r.ok) {
      reject(p, r.reason);
      return;
    }
    p.fire = r.fire;
    p.clock = r.clock;
    for (const why of r.discarded) reject(p, why);
    if (r.limited > 0) reject(p, REJECT.LIMITED, r.limited);
    const push = createKnockbackBudget(knockCfg); // um disparo = um tiro (os bagos do Spray somam até o máximo)
    for (const h of r.hits) {
      const victim = players.get(h.targetId);
      if (!victim || victim.body.dead) continue; // morreu num acerto anterior deste mesmo disparo
      syncBody(victim);
      hurt(victim, p, h.damage, { weapon: req.weapon, part: h.part, dir: h.dir, point: h.point, push }, out);
    }
  }

  function onCan(p, req, now) {
    const r = validateCan(req, context(p, now), opts);
    if (!r.ok) {
      reject(p, r.reason);
      return;
    }
    p.fire = r.fire;
    p.clock = r.clock;
    p.projectiles.push(createCan({ origin: req.origin, dir: r.dir }, syncBody(p), weapons));
  }

  function onDischarge(p, req, now, out) {
    const r = validateDischarge(req, context(p, now), opts);
    if (!r.ok) {
      reject(p, r.reason);
      return;
    }
    p.clock = r.clock;
    p.lastDischarge = req.ct;
    const hits = dischargeHits({ origin: req.origin, dir: r.dir }, r.spent, { map, targets: liveBodies(p.id), ignore: syncBody(p) }, weapons);
    for (const h of hits) {
      const victim = [...players.values()].find((o) => o.body === h.target);
      if (!victim) continue;
      const point = bodyPoint(h.target);
      hurt(victim, p, h.damage, { weapon: 'discharge', dir: unit({ x: point.x - req.origin.x, y: point.y - req.origin.y, z: point.z - req.origin.z }), point, push: createKnockbackBudget(knockCfg) }, out);
    }
  }

  /** Caiu do mapa: morte sem quem matou (D7: não conta abate para ninguém). */
  function onFell(p, out) {
    if (p.body.dead) return;
    hurt(p, null, p.body.health, { weapon: null }, out);
  }

  /** Um passo fixo: latas em voo, regeneração e renascimento. */
  function fixedStep(dt, out) {
    for (const p of players.values()) {
      if (!p.projectiles.length) continue;
      const owner = syncBody(p);
      for (const can of p.projectiles) {
        const boom = stepProjectile(can, { map, targets: liveBodies(p.id) }, dt, weapons);
        if (!boom) continue;
        const bodies = [...(p.body.dead || !p.state ? [] : [owner]), ...liveBodies(p.id)];
        for (const h of canExplosionHits(boom.point, bodies, { map, owner }, weapons)) {
          const victim = [...players.values()].find((o) => o.body === h.body);
          if (!victim) continue;
          hurt(victim, p, h.damage, { weapon: 'can', dir: unit(h.impulse), point: bodyPoint(h.body), impulse: h.impulse }, out);
        }
        if (p.body.dead) break; // a própria Lata matou: as outras latas somem (onDeath)
      }
      p.projectiles = p.projectiles.filter((c) => c.alive);
    }
    for (const p of players.values()) {
      if (!p.body.dead) {
        stepHealth(p.body, dt, health);
        continue;
      }
      if (p.deathTimer === null) continue;
      p.deathTimer -= dt;
      if (p.deathTimer > 1e-9) continue;
      respawn(p, out);
    }
  }

  /**
   * Onde os outros estão, para escolher ponto de nascimento: os vivos com posição e quem acabou de
   * entrar e ainda não mandou estado (fica no ponto que o servidor escolheu para ele ao entrar).
   */
  function occupiedSpots(exceptId) {
    const out = liveBodies(exceptId);
    for (const p of players.values()) if (p.id !== exceptId && !p.state && p.joinSpawn) out.push({ pos: p.joinSpawn, dead: false });
    return out;
  }

  /** Renasce no ponto mais longe dos inimigos vivos, com vida cheia (a Carga cheia é no cliente). */
  function respawn(p, out) {
    const spawn = chooseSpawn(map.spawns, occupiedSpots(p.id), rng);
    initHealth(p.body, player.MAX_HEALTH);
    p.deathTimer = null;
    p.fire = null;
    p.clock = null;
    p.lastDischarge = null;
    p.projectiles = [];
    p.ignoreDead = true; // estados com a marca de morto que ainda estavam a caminho
    if (p.state) p.state = { ...p.state, pos: { x: spawn.x, y: spawn.y, z: spawn.z }, vel: { x: 0, y: 0, z: 0 }, dead: false };
    syncBody(p);
    out.push({ to: null, msg: encodeRespawn({ id: p.id, pos: spawn, yaw: spawn.yaw ?? 0 }, net) });
  }

  return {
    /** Empurrão ao levar dano ligado nesta sala (F3-06)? */
    get knockback() {
      return knockbackEnabled(knockCfg);
    },

    /**
     * Jogador entrou na sala: vida cheia, ainda sem posição (até o primeiro estado). Devolve o ponto
     * onde ele começa, o mais longe dos outros (mesma regra do renascimento, F2-09), para ninguém
     * nascer dentro de outro jogador.
     * @returns {{ x: number, y: number, z: number, yaw: number }}
     */
    add(id) {
      const body = initHealth({ id, pos: { x: 0, y: 0, z: 0 }, height: player.HEIGHT, radius: player.RADIUS, headHeight: 0 }, player.MAX_HEALTH);
      const spot = chooseSpawn(map.spawns, occupiedSpots(id), rng);
      const joinSpawn = { x: spot.x, y: spot.y, z: spot.z, yaw: spot.yaw ?? 0 };
      players.set(id, { id, state: null, body, fire: null, clock: null, lastDischarge: null, projectiles: [], deathTimer: null, ignoreDead: false, rejected: {}, joinSpawn });
      return { ...joinSpawn };
    },

    /** Saiu da sala: as latas dele somem junto. */
    remove(id) {
      players.delete(id);
    },

    /**
     * Estado novo aceito (rooms.js já conferiu formato e mapa). Devolve false quando o estado deve
     * ser ignorado: ainda marcado como morto depois do renascimento decidido pelo servidor.
     */
    setState(id, state) {
      const p = players.get(id);
      if (!p) return false;
      if (p.ignoreDead) {
        if (state.dead) return false;
        p.ignoreDead = false;
      }
      p.state = state;
      return true;
    },

    /** Pedido de combate (hit, can, discharge, fell) já lido. Devolve as mensagens a enviar. */
    handle(id, msg, now) {
      const p = players.get(id);
      const out = [];
      if (!p) return out;
      if (msg.t === MSG.HIT) onHit(p, msg, now, out);
      else if (msg.t === MSG.CAN) onCan(p, msg, now);
      else if (msg.t === MSG.DISCHARGE) onDischarge(p, msg, now, out);
      else if (msg.t === MSG.FELL) onFell(p, out);
      return out;
    },

    /**
     * Anda o relógio da partida até `now` (s) em passos fixos (PHYSICS.FIXED_DT, o mesmo do
     * cliente, para a lata voar igual), com o limite PHYSICS.MAX_ACCUMULATOR. Devolve as mensagens.
     */
    advance(now) {
      const out = [];
      if (lastNow === null) {
        lastNow = now;
        return out;
      }
      const r = advance(acc, now - lastNow, physics.FIXED_DT, physics.MAX_ACCUMULATOR);
      lastNow = now;
      acc = r.acc;
      for (let i = 0; i < r.steps; i++) fixedStep(physics.FIXED_DT, out);
      return out;
    },

    /** Um passo de `dt` s direto (testes). */
    step(dt) {
      const out = [];
      fixedStep(dt, out);
      return out;
    },

    /**
     * Último estado do jogador para o snapshot: o que ele mandou, ou o ponto de renascimento
     * escolhido pelo servidor até chegar o estado novo. null antes do primeiro estado.
     */
    stateOf(id) {
      return players.get(id)?.state ?? null;
    },

    /** Morto no servidor? (a marca DEAD do snapshot vem daqui) */
    isDead(id) {
      return players.get(id)?.body.dead === true;
    },

    /** Vida no servidor (pontos) ou null. */
    healthOf(id) {
      const p = players.get(id);
      return p ? p.body.health : null;
    },

    /** Pedidos recusados por motivo (o dano limitado aparece à parte, em 'limited'). */
    rejectedOf(id) {
      return { ...(players.get(id)?.rejected ?? {}) };
    },

    /** Total de pedidos recusados ou acertos descartados (sem contar o dano limitado). */
    rejectedTotal(id) {
      const r = players.get(id)?.rejected ?? {};
      return Object.entries(r).reduce((s, [k, n]) => (k === REJECT.LIMITED ? s : s + n), 0);
    },

    /** Latas em voo de um jogador (testes e painel). */
    projectilesOf(id) {
      return players.get(id)?.projectiles ?? [];
    },

    /** Mortes contadas no servidor. */
    deathsOf(id) {
      return players.get(id)?.body.deaths ?? 0;
    },
  };
}
