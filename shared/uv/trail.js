// Rastro de pichação (F4-05). Código puro (sem Three.js, sem DOM): o modo Pichação (F7-04) usa o
// mesmo código no servidor para contar território.
//
// GDD seção 3, Pilar 3: cada jogador deixa um rastro de pichação com a cor dele por onde passa em
// alta velocidade; o rastro some com o tempo.
//
// Regra (números no grupo UV de shared/constants.js, provisórios):
// - abaixo de TRAIL_MIN_SPEED (velocidade horizontal, como na aura): sem marca nova;
// - no chão a marca fica no chão; correndo na parede, na parede (à altura do meio do corpo); no ar
//   (pulo, queda, dash no ar), sem marca;
// - uma marca a cada TRAIL_SPACING metros andados sobre a mesma superfície;
// - cada marca some depois de TRAIL_TIME segundos; no máximo TRAIL_MAX_MARKS por jogador (a mais
//   velha sai primeiro).
// As marcas ficam num conjunto fixo criado uma vez (sem criar objeto novo a cada marca), para o
// desenho reaproveitar as mesmas peças.
import { UV, PLAYER, PLAYER_COLORS } from '../constants.js';
import { colorOf } from '../net/colors.js';
import { detectWall } from '../physics/walls.js';

/** Superfície do chão: a marca fica deitada, de frente para cima. */
const FLOOR = Object.freeze({ x: 0, y: 1, z: 0 });

/**
 * Rastro vazio de um jogador.
 * @param {string} [color] cor do jogador (hex '#rrggbb'); padrão: a primeira cor da sala
 * @param {typeof UV} [cfg]
 */
export function createPaintTrail(color = PLAYER_COLORS[0], cfg = UV) {
  const marks = Array.from({ length: cfg.TRAIL_MAX_MARKS }, () => ({
    alive: false,
    /** Ponto da marca na superfície (m). */
    x: 0,
    y: 0,
    z: 0,
    /** Para onde a superfície olha (sai da superfície, comprimento 1). */
    nx: 0,
    ny: 1,
    nz: 0,
    /** Direção da corrida ao longo da superfície (comprimento 1): a marca se estica nela. */
    dx: 1,
    dy: 0,
    dz: 0,
    /** Idade (s). */
    age: 0,
    /** Número da marca desde o começo (para o desenho variar o formato e saber o que é novo). */
    seq: 0,
  }));
  return {
    color,
    marks,
    /** Marcas vivas agora. */
    count: 0,
    /** Marcas já soltas desde o começo (só cresce). */
    made: 0,
    /** Próxima posição do conjunto a usar (a mais velha quando está cheio). */
    next: 0,
    /** Última marca solta (para medir TRAIL_SPACING), ou sem marca (hasLast false). */
    hasLast: false,
    lastX: 0,
    lastY: 0,
    lastZ: 0,
    lastNx: 0,
    lastNy: 1,
    lastNz: 0,
  };
}

/** Cor do rastro pela posição da cor do jogador na sala (F3-04): a mesma do boneco dele. */
export function trailColorOf(colorIndex) {
  return colorOf(colorIndex);
}

/** Apaga todas as marcas (ex.: o lugar do rastro passa para outro jogador). Troca a cor se vier. */
export function clearPaintTrail(trail, color = trail.color) {
  for (const m of trail.marks) m.alive = false;
  trail.count = 0;
  trail.hasLast = false;
  trail.color = color;
}

/**
 * Superfície em que o jogador corre agora: o chão ({ x: 0, y: 1, z: 0 }), a parede da corrida na
 * parede (a normal dela) ou null (no ar).
 * @param {{ onGround?: boolean, wallNormal?: {x:number,y:number,z:number} | null }} s
 */
export function trailSurface(s) {
  if (s.wallNormal) return s.wallNormal;
  if (s.onGround) return FLOOR;
  return null;
}

/**
 * Amostra do jogador da física (pos, vel, onGround, wallrun, height) para stepPaintTrail. `out` é
 * reaproveitado (sem criar objeto a cada passo).
 */
export function localTrailSample(player, dead = false, out = {}) {
  out.pos = player.pos;
  out.vel = player.vel;
  out.onGround = !!player.onGround;
  out.wallNormal = player.wallrun?.normal ?? null;
  out.height = player.height;
  out.dead = !!dead;
  return out;
}

/**
 * Amostra de outro jogador pelo estado que chega da rede (pos, vel, onGround, wallrun, low, dead,
 * yaw). A rede não manda a parede da corrida na parede (F3-02), então a parede vem do mapa: a mais
 * perto do corpo. Sem parede achada, conta como no ar (sem marca). `out` é reaproveitado.
 */
export function remoteTrailSample(state, map, out = {}, player = PLAYER) {
  out.pos = state.pos;
  out.vel = state.vel;
  out.onGround = !!state.onGround;
  out.height = state.low ? player.CROUCH_HEIGHT : player.HEIGHT;
  out.wallNormal = null;
  if (state.wallrun && map) {
    const wall = detectWall({ pos: state.pos, height: out.height, yaw: state.yaw ?? 0 }, map);
    out.wallNormal = wall ? wall.normal : null;
  }
  out.dead = !!state.dead;
  return out;
}

/** Solta uma marca no conjunto (reaproveita a mais velha quando está cheio). */
function dropMark(trail, x, y, z, n, vel) {
  const m = trail.marks[trail.next];
  if (!m.alive) trail.count++;
  m.alive = true;
  m.x = x;
  m.y = y;
  m.z = z;
  m.nx = n.x;
  m.ny = n.y;
  m.nz = n.z;
  // Direção da corrida ao longo da superfície: a velocidade sem a parte que entra na superfície.
  const along = vel.x * n.x + vel.y * n.y + vel.z * n.z;
  let dx = vel.x - along * n.x;
  let dy = vel.y - along * n.y;
  let dz = vel.z - along * n.z;
  const len = Math.hypot(dx, dy, dz);
  if (len > 1e-9) {
    dx /= len;
    dy /= len;
    dz /= len;
  } else {
    // Sem direção (não acontece acima da velocidade limite): qualquer direção da superfície.
    dx = n.y !== 0 ? 1 : -n.z;
    dy = 0;
    dz = n.y !== 0 ? 0 : n.x;
  }
  m.dx = dx;
  m.dy = dy;
  m.dz = dz;
  m.age = 0;
  m.seq = trail.made++;
  trail.next = (trail.next + 1) % trail.marks.length;
  trail.hasLast = true;
  trail.lastX = x;
  trail.lastY = y;
  trail.lastZ = z;
  trail.lastNx = n.x;
  trail.lastNy = n.y;
  trail.lastNz = n.z;
}

/**
 * Um passo do rastro: envelhece as marcas (as que passam de TRAIL_TIME somem) e solta as novas pela
 * posição e velocidade do jogador.
 * @param {ReturnType<typeof createPaintTrail>} trail
 * @param {{ pos, vel, onGround?: boolean, wallNormal?: object|null, height?: number, dead?: boolean } | null} s
 *   amostra do jogador (localTrailSample ou remoteTrailSample); null = só envelhece
 * @param {number} dt duração do passo (s)
 * @returns {number} quantas marcas novas saíram neste passo
 */
export function stepPaintTrail(trail, s, dt, cfg = UV, player = PLAYER) {
  for (const m of trail.marks) {
    if (!m.alive) continue;
    m.age += dt;
    if (m.age >= cfg.TRAIL_TIME) {
      m.alive = false;
      trail.count--;
    }
  }
  if (!s) {
    trail.hasLast = false;
    return 0;
  }
  const speed = Math.hypot(s.vel.x, s.vel.z);
  const n = s.dead ? null : trailSurface(s);
  if (!n || !(speed >= cfg.TRAIL_MIN_SPEED)) {
    trail.hasLast = false; // ao voltar a correr, a primeira marca sai na hora
    return 0;
  }
  // Ponto da marca: nos pés (chão) ou na parede, à altura do meio do corpo.
  let x = s.pos.x;
  let y = s.pos.y;
  let z = s.pos.z;
  if (n !== FLOOR && n.y === 0) {
    const h = Number.isFinite(s.height) && s.height > 0 ? s.height : player.HEIGHT;
    x -= n.x * player.RADIUS;
    z -= n.z * player.RADIUS;
    y += h / 2;
  }
  const sameSurface = trail.hasLast && trail.lastNx === n.x && trail.lastNy === n.y && trail.lastNz === n.z;
  if (!sameSurface) {
    dropMark(trail, x, y, z, n, s.vel);
    return 1;
  }
  const spacing = cfg.TRAIL_SPACING;
  let ex = x - trail.lastX;
  let ey = y - trail.lastY;
  let ez = z - trail.lastZ;
  let d = Math.hypot(ex, ey, ez);
  // Salto de lugar (voltar para a estação, renascer): começa um rastro novo ali, sem linha no meio.
  // A folga (5 espaços além do passo) aceita um quadro atrasado sem abrir buraco no rastro.
  if (d > spacing * 5 + speed * dt * 2) {
    dropMark(trail, x, y, z, n, s.vel);
    return 1;
  }
  if (d < spacing) return 0;
  ex /= d;
  ey /= d;
  ez /= d;
  // Uma marca a cada TRAIL_SPACING metros no caminho (num passo longo, mais de uma).
  let made = 0;
  while (d >= spacing && made < trail.marks.length) {
    dropMark(trail, trail.lastX + ex * spacing, trail.lastY + ey * spacing, trail.lastZ + ez * spacing, n, s.vel);
    d -= spacing;
    made++;
  }
  return made;
}

/** Quanto a marca ainda aparece (1 = acabou de sair, 0 = sumiu), caindo em linha reta até TRAIL_TIME. */
export function markFade(mark, cfg = UV) {
  if (!mark.alive) return 0;
  return Math.max(0, Math.min(1, 1 - mark.age / cfg.TRAIL_TIME));
}
