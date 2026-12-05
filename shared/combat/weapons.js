// Armas (F2-02: Rifle Cinético; F2-02b: rajada de 3 tiros por clique). Código puro (sem Three.js, sem DOM): o servidor da F3 e da F8
// roda o mesmo código.
//
// GDD seção 3: atirar gasta Carga; o dano escala com a velocidade no momento do disparo; todo
// disparo empurra o jogador na direção oposta à mira. Seção 6, Rifle: tiro instantâneo e
// preciso, custo baixo, dano médio que escala forte com a velocidade, coice pequeno.
//
// Coice do Rifle: só a parte HORIZONTAL (WEAPONS.RECOIL_VERTICAL_SCALE = 0).
// F2-03: Descarga (botão direito) e o teto de 20 m/s para cima em todo impulso de arma
// (decisão do dono em 28/11, applyWeaponImpulse). F2-07: Lata (fireCan, stepCans). F2-08: troca de
// arma (switchWeapon, selectSlot, cycleWeapon). F2-13: Sniper de Carga (fireSniper).
// F3-05: weaponInterval (cadência conferida pelo servidor), world.dealDamage = false (sala online:
// o cliente calcula, o servidor aplica) e o evento 'shot' com targetId, dist e aim (pedido de acerto).
// F3-06: empurrão ao levar dano (shared/combat/knockback.js), desligado por padrão. No jogo sozinho,
// ligado, os tiros de raio e a Descarga empurram os alvos de treino; a Lata não (já empurra pela explosão).
import { WEAPONS, MOVE, PLAYER } from '../constants.js';
import { spendCharge } from './charge.js';
import { castRay } from './hitscan.js';
import { applyDamage } from './health.js';
import { capHorizontalSpeed } from '../physics/player.js';
import { endWallrun, keepWallrunAfterImpulse } from '../physics/wallrun.js';
import { endRail } from '../physics/rail.js';
import { createCan, stepProjectile, canExplosionHits } from './projectiles.js';
import { createKnockbackBudget, hasImpulse } from './knockback.js';

/**
 * Multiplicador do dano pela velocidade horizontal: 1 até a velocidade de andar, sobe em linha
 * reta até `multMax` em WEAPONS.DAMAGE_SPEED_FULL e fica travado em `multMax` acima disso.
 * O HUD (F2-04) usa a mesma função para mostrar o "dano do próximo tiro".
 * @param {number} speed velocidade horizontal (m/s)
 * @param {number} multMax máximo da arma (ex.: WEAPONS.RIFLE_SPEED_MULT_MAX)
 */
export function speedDamageMultiplier(speed, multMax, cfg = WEAPONS, move = MOVE) {
  const span = cfg.DAMAGE_SPEED_FULL - move.WALK_SPEED;
  if (!(span > 0)) return speed > move.WALK_SPEED ? multMax : 1;
  const k = Math.max(0, Math.min(1, (speed - move.WALK_SPEED) / span));
  return 1 + (multMax - 1) * k;
}

/**
 * Multiplicador máximo do dano pela velocidade de cada arma, ou null se a arma não escala com a
 * velocidade (Lata: dano fixo; Sniper: dano fixo ou hitkill a partir de SNIPER_HITKILL_SPEED).
 */
export function weaponSpeedMultMax(weaponId, cfg = WEAPONS) {
  switch (weaponId) {
    case 'rifle':
      return cfg.RIFLE_SPEED_MULT_MAX;
    case 'spray':
      return cfg.SPRAY_SPEED_MULT_MAX;
    default:
      return null;
  }
}

/** Dano do Rifle numa velocidade horizontal (pontos de vida). */
export function rifleDamage(speed, cfg = WEAPONS, move = MOVE) {
  return cfg.RIFLE_DAMAGE * speedDamageMultiplier(speed, weaponSpeedMultMax('rifle', cfg), cfg, move);
}

/**
 * Espera depois de um disparo da arma até o próximo começar (s), lida dos números que já existem:
 * Rifle = RIFLE_BURST_INTERVAL (do primeiro tiro da rajada), Spray, Lata e Sniper = o intervalo de
 * cada uma. A arma tem uma espera só para todas (trocar não zera), então o servidor da F3-05 usa a
 * espera da arma do disparo ANTERIOR, como o cliente.
 */
export function weaponInterval(weaponId = 'rifle', cfg = WEAPONS) {
  switch (weaponId) {
    case 'rifle':
      return cfg.RIFLE_BURST_INTERVAL;
    case 'spray':
      return cfg.SPRAY_FIRE_INTERVAL;
    case 'can':
      return cfg.CAN_FIRE_INTERVAL;
    case 'sniper':
      return cfg.SNIPER_FIRE_INTERVAL;
    default:
      throw new Error(`Arma desconhecida: ${weaponId}`);
  }
}

/**
 * Aplica o dano no alvo, a não ser que `world.dealDamage === false` (F3-05: na sala online quem
 * decide a vida é o servidor; o cliente só calcula o número). Devolve o dano que valeu.
 */
function dealDamage(world, target, amount, source, push = null) {
  if (world?.dealDamage === false) return 0;
  const dealt = applyDamage(target, amount, source);
  // F3-06: empurrão ao levar dano (só ligado, só em quem tem física e continua vivo, nunca em quem atirou).
  if (push && dealt > 0 && target !== source && target.vel && !target.dead) {
    const impulse = push.budget(target, push.dir, dealt);
    if (hasImpulse(impulse)) applyWeaponImpulse(target, impulse, push.cfg, push.move);
  }
  return dealt;
}

/** Empurrão ao levar dano de um tiro (F3-06): direção do tiro e um contador por tiro (os bagos do Spray somam até o máximo). */
function knockback(dir, cfg, move) {
  return { dir, budget: createKnockbackBudget(cfg), cfg, move };
}

/** Custo de um disparo da arma (pontos de Carga): Rifle = uma rajada (F2-02b), Spray = um disparo, Lata = uma lata. O HUD (F2-04) e o jogador local usam. */
export function weaponCost(weaponId = 'rifle', cfg = WEAPONS) {
  switch (weaponId) {
    case 'rifle':
      return cfg.RIFLE_BURST_COST;
    case 'spray':
      return cfg.SPRAY_COST;
    case 'can':
      return cfg.CAN_COST;
    case 'sniper':
      return cfg.SNIPER_COST;
    default:
      throw new Error(`Arma desconhecida: ${weaponId}`);
  }
}

/**
 * As 4 vagas de arma, na ordem das teclas 1 a 4 (decisão do dono em 28/11, F2-08): 1 Rifle,
 * 2 Spray, 3 Lata, 4 Sniper de Carga (F2-13). Ordem, não balanceamento.
 */
export const WEAPON_SLOTS = Object.freeze(['rifle', 'spray', 'can', 'sniper']);

/** Armas que já existem no jogo: as 4 (a Sniper de Carga entrou na F2-13, tecla 4). */
export const AVAILABLE_WEAPONS = Object.freeze(['rifle', 'spray', 'can', 'sniper']);

/** Nome de cada arma para o jogador (HUD). */
export const WEAPON_NAMES = Object.freeze({ rifle: 'Rifle', spray: 'Spray', can: 'Lata', sniper: 'Sniper de Carga' });

/**
 * Estado da arma de um jogador: qual arma, o tempo até poder começar outro disparo (s), o tempo
 * que falta da troca de arma (`switchTimer`, s, F2-08), a
 * rajada em andamento (F2-02b): `burst.left` tiros que faltam, `burst.timer` segundos até o
 * próximo, `burst.weaponId` a arma que começou a rajada; e a semente do sorteio dos bagos do
 * Spray (F2-06; repetível: mesma semente e mesmos disparos = mesmos bagos).
 */
export function createWeapon(id = 'rifle', seed = 1) {
  return { id, cooldown: 0, switchTimer: 0, burst: { left: 0, timer: 0, weaponId: null }, seed: seed >>> 0 };
}

/** Avança os relógios da arma um passo. */
export function stepWeapon(weapon, dt) {
  weapon.cooldown = Math.max(0, weapon.cooldown - dt);
  weapon.switchTimer = Math.max(0, (weapon.switchTimer ?? 0) - dt);
  if (weapon.burst?.left > 0) weapon.burst.timer -= dt;
}

/** true enquanto a troca de arma não acabou (a arma nova ainda não atira). */
export function switching(weapon) {
  return (weapon.switchTimer ?? 0) > 1e-9;
}

/**
 * Troca para a arma `id` (F2-08, GDD seção 6). Só entre as que existem (`available`); a mesma arma
 * não troca. Corta os tiros que faltam da rajada do Rifle e começa o tempo da troca
 * (WEAPON_SWITCH_TIME), em que nenhuma arma atira. A Carga é a mesma para todas: não muda.
 * @returns {boolean} se trocou
 */
export function switchWeapon(weapon, id, cfg = WEAPONS, available = AVAILABLE_WEAPONS) {
  if (!available.includes(id) || weapon.id === id) return false;
  cancelBurst(weapon);
  weapon.id = id;
  weapon.switchTimer = Math.max(0, cfg.WEAPON_SWITCH_TIME);
  return true;
}

/** Tecla 1 a 4: troca para a arma da vaga (só se ela existir). */
export function selectSlot(weapon, slot, cfg = WEAPONS, available = AVAILABLE_WEAPONS) {
  const id = WEAPON_SLOTS[slot - 1];
  return id ? switchWeapon(weapon, id, cfg, available) : false;
}

/**
 * Roda do mouse: `dir` > 0 vai para a próxima arma, < 0 para a anterior, dando a volta, só entre
 * as que existem (na ordem das vagas).
 * @returns {boolean} se trocou
 */
export function cycleWeapon(weapon, dir, cfg = WEAPONS, available = AVAILABLE_WEAPONS) {
  if (!dir) return false;
  const list = WEAPON_SLOTS.filter((id) => available.includes(id));
  if (list.length < 2) return false;
  const i = list.indexOf(weapon.id);
  const step = dir > 0 ? 1 : -1;
  const next = list[(((i < 0 ? 0 : i) + step) % list.length + list.length) % list.length];
  return switchWeapon(weapon, next, cfg, available);
}

/** Corta os tiros que faltam da rajada (trocar de arma, morrer). A Carga já gasta não volta. */
export function cancelBurst(weapon) {
  if (weapon.burst) weapon.burst = { left: 0, timer: 0, weaponId: null };
}

/** true enquanto ainda faltam tiros da rajada. */
export function burstActive(weapon) {
  return (weapon.burst?.left ?? 0) > 0;
}

/** Direção da mira (comprimento 1) a partir do olhar: yaw 0 = -z, pitch + = para cima. */
export function aimDir(yaw, pitch) {
  const c = Math.cos(pitch);
  return { x: -Math.sin(yaw) * c, y: Math.sin(pitch), z: -Math.cos(yaw) * c };
}

/**
 * Soma um impulso de arma (m/s) à velocidade do jogador (F2-03). Vale para a Descarga, a Lata e o
 * coice de qualquer arma. Na horizontal respeita MOVE.MAX_SPEED. Na vertical, para cima, respeita
 * o teto WEAPONS.WEAPON_UP_SPEED_MAX: o resultado não passa do teto e, se já estava acima (ex.:
 * plataforma de salto), o impulso não soma mais para cima (mas também não freia). Para baixo, soma
 * livre. Um impulso para cima tira o jogador do chão (como a plataforma de salto). Correndo na
 * parede, o impulso não deixa a velocidade ao longo dela abaixo do mínimo da corrida (keepWallrunAfterImpulse).
 * @param {object} player jogador da física (vel, onGround...), alterado no lugar
 * @param {{x: number, y: number, z: number}} impulse (m/s)
 */
export function applyWeaponImpulse(player, impulse, cfg = WEAPONS, move = MOVE) {
  const before = { x: player.vel.x, z: player.vel.z };
  player.vel.x += impulse.x;
  player.vel.z += impulse.z;
  if (impulse.y > 0) {
    const before = player.vel.y;
    player.vel.y = Math.max(before, Math.min(before + impulse.y, cfg.WEAPON_UP_SPEED_MAX));
    if (player.vel.y > 0) {
      player.onGround = false;
      player.coyote = 0;
    }
  } else {
    player.vel.y += impulse.y;
  }
  capHorizontalSpeed(player, move);
  // Correndo na parede, o coice de tiro não derruba (a Descarga e a explosão da Lata encerram a
  // corrida antes de chamar esta função).
  keepWallrunAfterImpulse(player, before, move);
}

/**
 * Coice: soma `amount` m/s na direção oposta à mira. A parte vertical é multiplicada por
 * RECOIL_VERTICAL_SCALE (hoje 0: o Rifle só empurra na horizontal). Usa applyWeaponImpulse
 * (limite horizontal e teto para cima).
 */
export function applyRecoil(player, dir, amount, cfg = WEAPONS, move = MOVE) {
  applyWeaponImpulse(player, { x: -dir.x * amount, y: -dir.y * amount * cfg.RECOIL_VERTICAL_SCALE, z: -dir.z * amount }, cfg, move);
}

/**
 * Dano de um bago do Spray (F2-06): cheio até SPRAY_FALLOFF_START, caindo em linha reta até zero
 * em SPRAY_RANGE; vezes o multiplicador da velocidade (mesma trava do Rifle em DAMAGE_SPEED_FULL).
 * @param {number} dist distância até o acerto (m)
 * @param {number} speed velocidade horizontal no disparo (m/s)
 */
export function sprayPelletDamage(dist, speed, cfg = WEAPONS, move = MOVE) {
  const start = cfg.SPRAY_FALLOFF_START;
  const span = cfg.SPRAY_RANGE - start;
  let k;
  if (dist <= start) k = 1;
  else if (!(span > 0) || dist >= cfg.SPRAY_RANGE) k = 0;
  else k = 1 - (dist - start) / span;
  return cfg.SPRAY_PELLET_DAMAGE * k * speedDamageMultiplier(speed, weaponSpeedMultMax('spray', cfg), cfg, move);
}

/** Dano do Spray com todos os bagos de perto, no corpo (HUD: "dano do próximo tiro"). */
export function sprayCloseDamage(speed, cfg = WEAPONS, move = MOVE) {
  return Math.max(0, Math.round(cfg.SPRAY_PELLETS)) * sprayPelletDamage(0, speed, cfg, move);
}

/** Próximo número sorteado (0 a 1) a partir de `state.seed` (mulberry32), avançando a semente. */
function nextRandom(state) {
  state.seed = (state.seed + 0x6d2b79f5) >>> 0;
  let t = state.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/**
 * Direções dos bagos: `count` raios sorteados por igual dentro do cone de abertura total
 * `spreadDeg` em volta de `dir` (comprimento 1). O sorteio usa e avança `state.seed`.
 */
export function pelletDirs(dir, count, spreadDeg, state) {
  // Base perpendicular à mira.
  const up = Math.abs(dir.y) < 0.99 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
  let u = { x: up.y * dir.z - up.z * dir.y, y: up.z * dir.x - up.x * dir.z, z: up.x * dir.y - up.y * dir.x };
  const ul = Math.hypot(u.x, u.y, u.z);
  u = { x: u.x / ul, y: u.y / ul, z: u.z / ul };
  const v = { x: dir.y * u.z - dir.z * u.y, y: dir.z * u.x - dir.x * u.z, z: dir.x * u.y - dir.y * u.x };
  const cosMax = Math.cos(((spreadDeg / 2) * Math.PI) / 180);
  const out = [];
  for (let i = 0; i < count; i++) {
    const c = 1 - nextRandom(state) * (1 - cosMax); // cosseno do ângulo: área igual no cone
    const sn = Math.sqrt(Math.max(0, 1 - c * c));
    const a = nextRandom(state) * Math.PI * 2;
    const ca = Math.cos(a) * sn;
    const sa = Math.sin(a) * sn;
    out.push({ x: dir.x * c + u.x * ca + v.x * sa, y: dir.y * c + u.y * ca + v.y * sa, z: dir.z * c + u.z * ca + v.z * sa });
  }
  return out;
}

/**
 * Dispara o Spray (F2-06, GDD seção 6): escopeta de tinta de curto alcance. Gasta SPRAY_COST,
 * solta SPRAY_PELLETS raios num cone (sorteio pela semente da arma), cada bago com o seu dano
 * (sprayPelletDamage; cabeça vezes SPRAY_HEADSHOT_MULT, por bago). Coice grande (SPRAY_RECOIL) na
 * direção oposta à mira, com parte vertical (SPRAY_RECOIL_VERTICAL_SCALE) e o teto de
 * applyWeaponImpulse: mirar para baixo no ar levanta ("shotgun jump"). Não machuca quem atira.
 * Pode atirar na corrida na parede e no corrimão (não solta). Põe um evento 'shot' por bago
 * (traço e marcador de acerto) ou 'dryFire' (sem Carga).
 * @returns {{ fired: boolean, reason?: 'switching'|'cooldown'|'noCharge', pellets?: Array, damage?: number,
 *   hits?: number, killed?: boolean, speed?: number }}
 */
export function fireSpray(shooter, aim, world = {}, cfg = WEAPONS, move = MOVE) {
  const { player, charge, weapon } = shooter;
  if (switching(weapon)) return { fired: false, reason: 'switching' };
  if (weapon.cooldown > 1e-9) return { fired: false, reason: 'cooldown' };
  if (!spendCharge(charge, cfg.SPRAY_COST)) {
    player.events.push({ type: 'dryFire', weapon: 'spray' });
    return { fired: false, reason: 'noCharge' };
  }
  weapon.cooldown = cfg.SPRAY_FIRE_INTERVAL;
  if (weapon.seed === undefined) weapon.seed = 1;
  const speed = Math.hypot(player.vel.x, player.vel.z); // velocidade no momento do disparo
  const dirs = pelletDirs(aim.dir, Math.max(0, Math.round(cfg.SPRAY_PELLETS)), cfg.SPRAY_SPREAD_DEG, weapon);
  const pellets = [];
  let damage = 0;
  let killed = false;
  const push = knockback(aim.dir, cfg, move); // um disparo = um tiro: os bagos somam até o máximo
  for (const dir of dirs) {
    const hit = castRay(aim.origin, dir, cfg.SPRAY_RANGE, { ...world, ignore: player });
    let d = 0;
    let kill = false;
    if (hit.kind === 'target') {
      d = sprayPelletDamage(hit.dist, speed, cfg, move) * (hit.part === 'head' ? cfg.SPRAY_HEADSHOT_MULT : 1);
      kill = dealDamage(world, hit.target, d, player, { ...push, dir }) > 0 && hit.target.health <= 0;
    }
    damage += d;
    killed ||= kill;
    pellets.push({ dir, hit: hit.kind, part: hit.part, dist: hit.dist, damage: d, killed: kill, point: hit.point, target: hit.target });
    player.events.push({ type: 'shot', weapon: 'spray', origin: { ...aim.origin }, dir: { ...dir }, aim: { ...aim.dir }, point: hit.point, hit: hit.kind, part: hit.part, dist: hit.dist, targetId: hit.target?.id ?? null, normal: hit.normal ?? null, box: hit.box ?? null, speed, damage: d, killed: kill });
  }
  const r = cfg.SPRAY_RECOIL;
  applyWeaponImpulse(player, { x: -aim.dir.x * r, y: -aim.dir.y * r * cfg.SPRAY_RECOIL_VERTICAL_SCALE, z: -aim.dir.z * r }, cfg, move);
  const hits = pellets.filter((p) => p.hit === 'target').length;
  return { fired: true, pellets, damage, hits, killed, speed };
}

/** Ponto no meio do corpo de um alvo (onde o HUD mostra o número de dano da Descarga e da Lata). */
function bodyPoint(t) {
  return { x: t.pos.x, y: t.pos.y + (t.height ?? PLAYER.HEIGHT) * 0.5, z: t.pos.z };
}

/** Pontos do eixo do corpo usados pelo cone (fração da altura, dos pés à cabeça). Geometria, não balanceamento. */
const BODY_SAMPLES = [0.1, 0.3, 0.5, 0.7, 0.9];

/**
 * Alvos atingidos pelo cone da Descarga, com o dano de cada um (sem aplicar).
 * Um alvo é atingido se algum ponto do eixo do corpo (BODY_SAMPLES) está a até DISCHARGE_RANGE m,
 * a até metade de DISCHARGE_CONE_DEG graus da mira e sem parede sólida no meio (assim um alvo
 * colado também conta). Vale o ponto mais perto. Dano = DISCHARGE_DAMAGE_PER_CHARGE x Carga gasta,
 * caindo em linha reta até DISCHARGE_FALLOFF_MIN na ponta do alcance. Quem dispara fica de fora.
 * @returns {Array<{ target: object, dist: number, damage: number }>}
 */
export function dischargeHits(aim, spent, world = {}, cfg = WEAPONS) {
  const cosHalf = Math.cos(((cfg.DISCHARGE_CONE_DEG / 2) * Math.PI) / 180);
  const o = aim.origin;
  const out = [];
  for (const t of world.targets ?? []) {
    if (t === world.ignore || t.dead) continue;
    const h = t.height ?? PLAYER.HEIGHT;
    let best = Infinity;
    for (const f of BODY_SAMPLES) {
      const v = { x: t.pos.x - o.x, y: t.pos.y + h * f - o.y, z: t.pos.z - o.z };
      const dist = Math.hypot(v.x, v.y, v.z);
      if (dist > cfg.DISCHARGE_RANGE || dist >= best) continue;
      const dir = dist > 1e-9 ? { x: v.x / dist, y: v.y / dist, z: v.z / dist } : aim.dir;
      if (dir.x * aim.dir.x + dir.y * aim.dir.y + dir.z * aim.dir.z < cosHalf - 1e-12) continue;
      if (dist > 1e-9 && castRay(o, dir, dist, { map: world.map }).kind === 'box') continue; // parede no meio
      best = dist;
    }
    if (best === Infinity) continue;
    const k = 1 - (1 - cfg.DISCHARGE_FALLOFF_MIN) * Math.min(1, best / cfg.DISCHARGE_RANGE);
    out.push({ target: t, dist: best, damage: cfg.DISCHARGE_DAMAGE_PER_CHARGE * spent * k });
  }
  return out;
}

/**
 * Descarga (F2-03, GDD seções 3 e 6): o disparo alternativo de qualquer arma (botão direito).
 * Só com pelo menos DISCHARGE_MIN_CHARGE de Carga; gasta TODA a Carga. Empurra quem dispara na
 * direção oposta à mira com DISCHARGE_IMPULSE_PER_CHARGE x Carga gasta (mirar para baixo levanta),
 * via applyWeaponImpulse (limite horizontal e teto para cima). Causa dano num cone curto à frente
 * (dischargeHits). Não machuca quem dispara. Na corrida na parede ou no corrimão, solta o jogador.
 * Põe um evento em `shooter.player.events`: 'discharge' ou 'dryFire' (Carga abaixo do mínimo).
 * @param {{ player: object, charge: { value: number } }} shooter
 * @param {{ origin: {x,y,z}, dir: {x,y,z} }} aim
 * @param {{ map?: object, targets?: Array }} world
 * @returns {{ fired: boolean, reason?: 'noCharge', spent?: number, impulse?: {x,y,z},
 *   hits?: Array<{ target: object, dist: number, damage: number }>, damage?: number }}
 */
export function fireDischarge(shooter, aim, world = {}, cfg = WEAPONS, move = MOVE) {
  const { player, charge } = shooter;
  if (!(charge.value + 1e-9 >= cfg.DISCHARGE_MIN_CHARGE)) {
    player.events.push({ type: 'dryFire', weapon: 'discharge' });
    return { fired: false, reason: 'noCharge' };
  }
  const spent = charge.value;
  charge.value = 0;
  if (player.wallrun) endWallrun(player);
  if (player.rail) endRail(player, 'discharge');
  const amount = cfg.DISCHARGE_IMPULSE_PER_CHARGE * spent;
  const impulse = { x: -aim.dir.x * amount, y: -aim.dir.y * amount, z: -aim.dir.z * amount };
  applyWeaponImpulse(player, impulse, cfg, move);
  const hits = dischargeHits(aim, spent, { ...world, ignore: player }, cfg);
  for (const h of hits) {
    const p = bodyPoint(h.target); // empurra de quem disparou para o meio do corpo
    dealDamage(world, h.target, h.damage, player, knockback({ x: p.x - aim.origin.x, y: p.y - aim.origin.y, z: p.z - aim.origin.z }, cfg, move));
  }
  const damage = hits.reduce((s, h) => s + h.damage, 0);
  // targets: onde e quanto cada alvo levou (número de dano flutuante do HUD).
  const targets = hits.map((h) => ({ point: bodyPoint(h.target), damage: h.damage }));
  player.events.push({ type: 'discharge', origin: { ...aim.origin }, dir: { ...aim.dir }, spent, impulse, hits: hits.length, damage, targets });
  return { fired: true, spent, impulse, hits, damage };
}

/** Tiros por rajada do Rifle (pelo menos 1, inteiro). */
function burstShots(cfg) {
  return Math.max(1, Math.round(cfg.RIFLE_BURST_SHOTS));
}

/**
 * Começa uma rajada do Rifle (se der), F2-02b. A Carga da rajada inteira (RIFLE_BURST_COST) sai
 * agora; sem Carga para a rajada inteira, não atira (evento 'dryFire'). Dá o primeiro tiro na
 * hora; os outros RIFLE_BURST_SHOTS - 1 saem em stepBurst, um a cada RIFLE_BURST_SPACING.
 * A espera para a próxima rajada (RIFLE_BURST_INTERVAL) conta a partir deste primeiro tiro.
 * @param {{ player: object, charge: { value: number }, weapon: object }} shooter
 * @param {{ origin: {x,y,z}, dir: {x,y,z} }} aim
 * @param {{ map?: object, targets?: Array }} world
 * @returns {{ fired: boolean, reason?: 'cooldown'|'noCharge', hit?: string, damage?: number,
 *   point?: {x,y,z}, target?: object }} o resultado do primeiro tiro
 */
export function fireRifle(shooter, aim, world = {}, cfg = WEAPONS, move = MOVE) {
  const { player, charge, weapon } = shooter;
  if (switching(weapon)) return { fired: false, reason: 'switching' };
  if (weapon.cooldown > 1e-9 || burstActive(weapon)) return { fired: false, reason: 'cooldown' };
  if (!spendCharge(charge, cfg.RIFLE_BURST_COST)) {
    player.events.push({ type: 'dryFire', weapon: 'rifle' });
    return { fired: false, reason: 'noCharge' };
  }
  weapon.cooldown = cfg.RIFLE_BURST_INTERVAL;
  weapon.burst = { left: burstShots(cfg) - 1, timer: cfg.RIFLE_BURST_SPACING, weaponId: 'rifle' };
  return rifleShot(shooter, aim, world, cfg, move, 1);
}

/**
 * Dá os tiros da rajada que chegaram na hora neste passo (chamar depois de stepWeapon, com a mira
 * e a posição do momento). Se a arma mudou desde o começo da rajada, corta os tiros que faltam.
 * @returns {Array} os resultados dos tiros dados agora (pode ser vazio)
 */
export function stepBurst(shooter, aim, world = {}, cfg = WEAPONS, move = MOVE) {
  const { weapon } = shooter;
  const out = [];
  if (!burstActive(weapon)) return out;
  if (weapon.burst.weaponId !== weapon.id) {
    cancelBurst(weapon);
    return out;
  }
  const total = burstShots(cfg);
  while (weapon.burst.left > 0 && weapon.burst.timer <= 1e-9) {
    const index = total - weapon.burst.left + 1;
    weapon.burst.left--;
    weapon.burst.timer += cfg.RIFLE_BURST_SPACING;
    out.push(rifleShot(shooter, aim, world, cfg, move, index));
  }
  return out;
}

/**
 * Um tiro do Rifle (hitscan): acha o primeiro acerto, aplica o dano (com a velocidade deste
 * momento) e o coice. Põe o evento 'shot' em `shooter.player.events`. Não gasta Carga (a rajada
 * já pagou no primeiro tiro).
 */
function rifleShot(shooter, aim, world, cfg, move, burstIndex) {
  const { player } = shooter;
  const speed = Math.hypot(player.vel.x, player.vel.z); // velocidade no momento do tiro
  const hit = castRay(aim.origin, aim.dir, cfg.RIFLE_RANGE, { ...world, ignore: player });
  // Cabeça (F2-05): o dano da velocidade vezes HEADSHOT_MULT.
  const damage = rifleDamage(speed, cfg, move) * (hit.part === 'head' ? cfg.HEADSHOT_MULT : 1);
  // killed: este tiro zerou a vida do alvo (marcador de acerto do HUD, F2-04).
  const killed = hit.kind === 'target' && dealDamage(world, hit.target, damage, player, knockback(aim.dir, cfg, move)) > 0 && hit.target.health <= 0;
  applyRecoil(player, aim.dir, cfg.RIFLE_RECOIL, cfg, move);
  const result = { fired: true, hit: hit.kind, part: hit.part, damage, killed, point: hit.point, target: hit.target, speed, burstIndex };
  player.events.push({ type: 'shot', weapon: 'rifle', origin: { ...aim.origin }, dir: { ...aim.dir }, point: hit.point, hit: hit.kind, part: hit.part, dist: hit.dist, targetId: hit.target?.id ?? null, normal: hit.normal ?? null, box: hit.box ?? null, speed, damage, killed, burstIndex });
  return result;
}

/**
 * Lata (F2-07, GDD seção 6): lança uma lata de tinta que voa com gravidade (CAN_GRAVITY) e explode
 * ao bater (stepCans). Custa CAN_COST; uma a cada CAN_FIRE_INTERVAL. Sem Carga: evento 'dryFire'.
 * Lançar não empurra; o empurrão vem da explosão. Pode lançar na corrida na parede e no corrimão.
 * A lata entra em `shooter.projectiles` (lista criada se faltar). Evento 'canThrow'.
 * @param {{ player: object, charge: { value: number }, weapon: object, projectiles?: Array }} shooter
 * @returns {{ fired: boolean, reason?: 'cooldown'|'noCharge', projectile?: object }}
 */
export function fireCan(shooter, aim, world = {}, cfg = WEAPONS) {
  const { player, charge, weapon } = shooter;
  if (switching(weapon)) return { fired: false, reason: 'switching' };
  if (weapon.cooldown > 1e-9 || burstActive(weapon)) return { fired: false, reason: 'cooldown' };
  if (!spendCharge(charge, cfg.CAN_COST)) {
    player.events.push({ type: 'dryFire', weapon: 'can' });
    return { fired: false, reason: 'noCharge' };
  }
  weapon.cooldown = cfg.CAN_FIRE_INTERVAL;
  const projectile = createCan(aim, player, cfg);
  (shooter.projectiles ??= []).push(projectile);
  player.events.push({ type: 'canThrow', weapon: 'can', origin: { ...aim.origin }, dir: { ...aim.dir } });
  return { fired: true, projectile };
}

/**
 * Um passo das latas em voo de quem atirou (chamar a cada passo). Cada lata que bate explode:
 * dano e empurrão em todos no raio, inclusive em quem atirou (canExplosionHits). O dano só vale
 * em quem tem vida (`health`). O empurrão passa por applyWeaponImpulse (limite horizontal e teto
 * de 20 m/s para cima) e solta da corrida na parede e do corrimão. Evento 'explosion' em
 * `shooter.player.events`. As latas que acabaram saem da lista.
 * @returns {Array<{ point: {x,y,z}, hits: Array, damage: number, kills: number }>} explosões deste passo
 */
export function stepCans(shooter, world = {}, dt, cfg = WEAPONS, move = MOVE) {
  const { player } = shooter;
  const list = shooter.projectiles ?? [];
  const out = [];
  for (const p of list) {
    const boom = stepProjectile(p, world, dt, cfg);
    if (!boom) continue;
    const bodies = [player, ...(world.targets ?? []).filter((t) => t !== player)];
    const hits = canExplosionHits(boom.point, bodies, { map: world.map, owner: player }, cfg);
    let damage = 0;
    let kills = 0;
    for (const h of hits) {
      const dealt = dealDamage(world, h.body, h.damage, player);
      if (!h.self) damage += dealt;
      if (dealt > 0 && h.body.dead) kills++;
      if (h.body.vel && Math.hypot(h.impulse.x, h.impulse.y, h.impulse.z) > 1e-9) {
        if (h.body.wallrun) endWallrun(h.body);
        if (h.body.rail) endRail(h.body, 'explosion');
        applyWeaponImpulse(h.body, h.impulse, cfg, move);
      }
    }
    const others = hits.filter((h) => !h.self);
    // targets: onde e quanto cada alvo levou (número de dano flutuante do HUD); quem atirou fica de fora.
    const targets = others.map((h) => ({ point: bodyPoint(h.body), damage: h.damage }));
    player.events.push({ type: 'explosion', weapon: 'can', point: { ...boom.point }, hits: others.length, self: hits.some((h) => h.self), damage, kills, targets });
    out.push({ point: boom.point, hits, damage, kills });
  }
  if (shooter.projectiles) shooter.projectiles = list.filter((p) => p.alive);
  return out;
}

/**
 * Dano da Sniper de Carga (F2-13) num alvo, sem aplicar. Com quem atira a pelo menos
 * SNIPER_HITKILL_SPEED (velocidade horizontal), mata na hora: o dano é a vida que o alvo tem
 * (corpo ou cabeça). Abaixo disso, dano fixo SNIPER_DAMAGE (sem o multiplicador de velocidade),
 * vezes SNIPER_HEADSHOT_MULT na cabeça.
 * @param {number} speed velocidade horizontal de quem atira no momento do tiro (m/s)
 * @param {'head'|'body'} part
 * @param {number} health vida do alvo antes do tiro
 * @returns {{ damage: number, hitkill: boolean }}
 */
export function sniperDamage(speed, part, health, cfg = WEAPONS) {
  if (speed + 1e-9 >= cfg.SNIPER_HITKILL_SPEED) return { damage: Math.max(0, health), hitkill: true };
  return { damage: cfg.SNIPER_DAMAGE * (part === 'head' ? cfg.SNIPER_HEADSHOT_MULT : 1), hitkill: false };
}

/**
 * Sniper de Carga (F2-13, GDD Pilar 1): um tiro de raio (hitscan), alcance SNIPER_RANGE. Sai na
 * hora ao clicar, sem tempo de carga (decisão do dono depois do teste da F2). Custa SNIPER_COST
 * (o nome "de Carga" vem desse custo alto); um a cada
 * SNIPER_FIRE_INTERVAL. Sem Carga suficiente, não atira (evento 'dryFire'). Dano em sniperDamage
 * (hitkill a partir de SNIPER_HITKILL_SPEED). Coice SNIPER_RECOIL só na horizontal. Evento 'shot'
 * com o campo `hitkill`.
 * @returns {{ fired: boolean, reason?: 'switching'|'cooldown'|'noCharge', hit?: string,
 *   part?: string, damage?: number, killed?: boolean, hitkill?: boolean, point?: object, target?: object, speed?: number }}
 */
export function fireSniper(shooter, aim, world = {}, cfg = WEAPONS, move = MOVE) {
  const { player, charge, weapon } = shooter;
  if (switching(weapon)) return { fired: false, reason: 'switching' };
  if (weapon.cooldown > 1e-9 || burstActive(weapon)) return { fired: false, reason: 'cooldown' };
  if (!spendCharge(charge, cfg.SNIPER_COST)) {
    player.events.push({ type: 'dryFire', weapon: 'sniper' });
    return { fired: false, reason: 'noCharge' };
  }
  weapon.cooldown = cfg.SNIPER_FIRE_INTERVAL;
  const speed = Math.hypot(player.vel.x, player.vel.z); // só a horizontal, como a Carga
  const hit = castRay(aim.origin, aim.dir, cfg.SNIPER_RANGE, { ...world, ignore: player });
  let damage = 0;
  let hitkill = false; // acertou um alvo na velocidade do hitkill
  let killed = false;
  if (hit.kind === 'target') {
    const d = sniperDamage(speed, hit.part, hit.target.health ?? 0, cfg);
    damage = d.damage;
    hitkill = d.hitkill;
    killed = dealDamage(world, hit.target, damage, player, knockback(aim.dir, cfg, move)) > 0 && hit.target.health <= 0;
  }
  applyRecoil(player, aim.dir, cfg.SNIPER_RECOIL, cfg, move);
  player.events.push({ type: 'shot', weapon: 'sniper', origin: { ...aim.origin }, dir: { ...aim.dir }, point: hit.point, hit: hit.kind, part: hit.part, dist: hit.dist, targetId: hit.target?.id ?? null, normal: hit.normal ?? null, box: hit.box ?? null, speed, damage, killed, hitkill });
  return { fired: true, hit: hit.kind, part: hit.part, damage, killed, hitkill, point: hit.point, target: hit.target, speed };
}

/**
 * Dispara a arma atual de quem atira: o Rifle começa uma rajada (os outros tiros saem em
 * stepBurst); o Spray (F2-06) solta os bagos de uma vez; a Lata (F2-07) lança uma lata (a
 * explosão sai em stepCans); a Sniper (F2-13) dá um tiro de raio na hora.
 */
export function fireWeapon(shooter, aim, world = {}, cfg = WEAPONS, move = MOVE) {
  switch (shooter.weapon.id) {
    case 'rifle':
      return fireRifle(shooter, aim, world, cfg, move);
    case 'spray':
      return fireSpray(shooter, aim, world, cfg, move);
    case 'can':
      return fireCan(shooter, aim, world, cfg);
    case 'sniper':
      return fireSniper(shooter, aim, world, cfg, move);
    default:
      throw new Error(`Arma desconhecida: ${shooter.weapon.id}`);
  }
}
