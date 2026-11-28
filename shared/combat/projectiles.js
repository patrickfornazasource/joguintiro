// Projéteis (F2-07: Lata). Código puro (sem Three.js, sem DOM): o servidor da F3 e da F8 roda o
// mesmo código.
//
// GDD seção 6, Lata: lata de tinta lançada que voa com gravidade e explode ao bater, com dano em
// área e empurrão para longe do centro. Aqui ficam o voo (stepProjectile) e a conta da explosão
// (canExplosionHits: quem está no raio, o dano e o empurrão de cada um). Aplicar o dano e o
// empurrão fica em weapons.js (stepCans), junto dos outros impulsos de arma.
import { WEAPONS, PLAYER } from '../constants.js';
import { castRay, targetBox } from './hitscan.js';

/**
 * Quanto o centro da explosão recua do ponto de batida (m), para não começar dentro da parede ao
 * conferir se há parede entre a explosão e o alvo. Geometria, não balanceamento.
 */
const IMPACT_BACKOFF = 0.05;
/** Pontos do eixo do corpo usados para ver a explosão (fração da altura, dos pés à cabeça). Geometria. */
const BODY_SAMPLES = [0.05, 0.5, 0.95];

/**
 * Cria uma lata saindo do olho, na direção da mira, a CAN_SPEED.
 * @param {{ origin: {x,y,z}, dir: {x,y,z} }} aim
 * @param {object} owner quem atirou (a lata não bate nele no voo)
 */
export function createCan(aim, owner, cfg = WEAPONS) {
  const v = cfg.CAN_SPEED;
  return {
    kind: 'can',
    owner,
    pos: { ...aim.origin },
    vel: { x: aim.dir.x * v, y: aim.dir.y * v, z: aim.dir.z * v },
    age: 0,
    alive: true,
  };
}

/**
 * Um passo de voo: a gravidade da lata muda a velocidade e o caminho inteiro do passo é conferido
 * com um raio (caixas sólidas do mapa e corpos dos alvos). Como o raio cobre o caminho todo, a lata
 * não atravessa paredes finas em nenhuma velocidade (mesma ideia dos subpassos do jogador).
 * Caiu fundo (abaixo de PLAYER.RESPAWN_FALL_DEPTH): some sem explodir.
 * @param {object} p projétil (createCan), alterado no lugar
 * @param {{ map?: object, targets?: Array }} world
 * @returns {null | { point: {x,y,z}, hit: 'box'|'target', target?: object }} onde explodiu, se explodiu
 */
export function stepProjectile(p, world, dt, cfg = WEAPONS) {
  if (!p.alive) return null;
  p.age += dt;
  p.vel.y -= cfg.CAN_GRAVITY * dt;
  const move = { x: p.vel.x * dt, y: p.vel.y * dt, z: p.vel.z * dt };
  const len = Math.hypot(move.x, move.y, move.z);
  if (len > 1e-12) {
    const dir = { x: move.x / len, y: move.y / len, z: move.z / len };
    const hit = castRay(p.pos, dir, len, { map: world.map, targets: world.targets, ignore: p.owner });
    if (hit.kind !== 'none') {
      p.alive = false;
      const back = IMPACT_BACKOFF; // sempre recua (mesmo se a lata parou colada na face no passo anterior)
      const point = { x: hit.point.x - dir.x * back, y: hit.point.y - dir.y * back, z: hit.point.z - dir.z * back };
      p.pos = point;
      return { point, hit: hit.kind, target: hit.target };
    }
  }
  p.pos = { x: p.pos.x + move.x, y: p.pos.y + move.y, z: p.pos.z + move.z };
  if (p.pos.y < -PLAYER.RESPAWN_FALL_DEPTH) p.alive = false;
  return null;
}

/** Ponto da caixa mais perto de `c`. */
function closestPoint(b, c) {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  return { x: clamp(c.x, b.min.x, b.max.x), y: clamp(c.y, b.min.y, b.max.y), z: clamp(c.z, b.min.z, b.max.z) };
}

/** Há parede sólida entre `a` e `b`? */
function wallBetween(a, b, map) {
  const v = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
  const d = Math.hypot(v.x, v.y, v.z);
  if (d < 1e-9) return false;
  return castRay(a, { x: v.x / d, y: v.y / d, z: v.z / d }, d - 1e-6, { map }).kind === 'box';
}

/**
 * Quem a explosão de uma lata pega, com o dano e o empurrão de cada um (sem aplicar).
 * Distância = do centro até o ponto mais perto da caixa do corpo. Fora de CAN_RADIUS: nada.
 * Dano: CAN_DAMAGE no centro, caindo em linha reta até CAN_DAMAGE_EDGE na borda; quem atirou leva
 * CAN_SELF_DAMAGE_FRACTION disso (decisão do dono em 28/11: metade).
 * Empurrão: CAN_KNOCKBACK no centro, caindo em linha reta até zero na borda, na direção do centro
 * da explosão para o meio do corpo (explosão aos pés = para cima). Vale também para quem atirou.
 * Parede sólida entre a explosão e o corpo (em todos os pontos conferidos) bloqueia dano e empurrão.
 * @param {{x,y,z}} center
 * @param {Array<object>} bodies corpos com { pos (pés), height?, radius?, dead? }
 * @param {{ map?: object, owner?: object }} world
 * @returns {Array<{ body: object, dist: number, damage: number, impulse: {x,y,z}, self: boolean }>}
 */
export function canExplosionHits(center, bodies, world = {}, cfg = WEAPONS) {
  const R = cfg.CAN_RADIUS;
  const out = [];
  for (const body of bodies) {
    if (!body || body.dead) continue;
    const b = targetBox(body);
    const c = closestPoint(b, center);
    const dist = Math.hypot(c.x - center.x, c.y - center.y, c.z - center.z);
    if (!(dist <= R)) continue;
    const h = b.max.y - b.min.y;
    const checks = [c, ...BODY_SAMPLES.map((f) => ({ x: body.pos.x, y: b.min.y + h * f, z: body.pos.z }))];
    if (checks.every((q) => wallBetween(center, q, world.map))) continue;
    const k = R > 0 ? dist / R : 0; // 0 no centro, 1 na borda
    const self = body === world.owner;
    const damage = (cfg.CAN_DAMAGE + (cfg.CAN_DAMAGE_EDGE - cfg.CAN_DAMAGE) * k) * (self ? cfg.CAN_SELF_DAMAGE_FRACTION : 1);
    const mid = { x: body.pos.x - center.x, y: b.min.y + h / 2 - center.y, z: body.pos.z - center.z };
    const m = Math.hypot(mid.x, mid.y, mid.z);
    const dir = m > 1e-9 ? { x: mid.x / m, y: mid.y / m, z: mid.z / m } : { x: 0, y: 1, z: 0 };
    const amount = cfg.CAN_KNOCKBACK * (1 - k);
    out.push({ body, dist, damage, impulse: { x: dir.x * amount, y: dir.y * amount, z: dir.z * amount }, self });
  }
  return out;
}
