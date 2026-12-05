// Regras puras dos efeitos de tiro (F5-07): de que lado da caixa o tiro bateu, onde fica a marca de
// impacto (decalque), para onde voam as faíscas e o anel fixo de lugares que os efeitos reaproveitam.
// Código puro (sem Three.js, sem DOM): o desenho fica em src/world/tracers.js e os números só de
// imagem em src/config/shotFx.js (passados como parâmetro).

const AXES = ['x', 'y', 'z'];

/**
 * Lado da caixa (alinhada aos eixos) onde o raio entrou: vetor de comprimento 1 que sai da face.
 * Escolhe a face em que o ponto está (a mais perto do ponto), só entre as que olham contra o tiro.
 * Raio que começa dentro da caixa (sem face de entrada): a face contra a maior parte da direção.
 * @param {{x,y,z}} point ponto de entrada (castRay)
 * @param {{x,y,z}} dir direção do tiro
 * @param {{ min: {x,y,z}, max: {x,y,z} }} box
 * @returns {{x: number, y: number, z: number}}
 */
export function boxHitNormal(point, dir, box) {
  let best = null;
  let bestGap = Infinity;
  for (const a of AXES) {
    if (dir[a] > 1e-12) {
      const gap = Math.abs(point[a] - box.min[a]);
      if (gap < bestGap) [best, bestGap] = [{ axis: a, sign: -1 }, gap];
    } else if (dir[a] < -1e-12) {
      const gap = Math.abs(point[a] - box.max[a]);
      if (gap < bestGap) [best, bestGap] = [{ axis: a, sign: 1 }, gap];
    }
  }
  if (!best || bestGap > 1e-6) {
    // Dentro da caixa: contra o eixo de maior parte da direção.
    let axis = 'x';
    for (const a of AXES) if (Math.abs(dir[a]) > Math.abs(dir[axis])) axis = a;
    best = { axis, sign: dir[axis] > 0 ? -1 : 1 };
  }
  const n = { x: 0, y: 0, z: 0 };
  n[best.axis] = best.sign;
  return n;
}

/**
 * Onde fica a marca de impacto (decalque) de um tiro que bateu numa caixa: um pouco para fora da
 * face (para não piscar com a parede) e, se a face for maior que a marca, sem passar da borda (a marca
 * não fica pendurada no ar numa quina). Face menor que a marca: centro da face naquele eixo.
 * @param {{x,y,z}} point ponto do acerto
 * @param {{x,y,z}} normal lado da caixa (boxHitNormal)
 * @param {{ min, max }|null} box caixa acertada (sem caixa, só o afastamento)
 * @param {{ radius: number, offset: number }} cfg raio da marca (m) e afastamento da face (m)
 * @returns {{ pos: {x,y,z}, normal: {x,y,z} }}
 */
export function impactMark(point, normal, box, cfg) {
  const pos = { x: point.x, y: point.y, z: point.z };
  if (box) {
    for (const a of AXES) {
      if (normal[a] !== 0) continue; // eixo da face: fica no ponto
      const lo = box.min[a] + cfg.radius;
      const hi = box.max[a] - cfg.radius;
      pos[a] = lo > hi ? (box.min[a] + box.max[a]) / 2 : Math.min(hi, Math.max(lo, pos[a]));
    }
  }
  pos.x += normal.x * cfg.offset;
  pos.y += normal.y * cfg.offset;
  pos.z += normal.z * cfg.offset;
  return { pos, normal: { x: normal.x, y: normal.y, z: normal.z } };
}

/** Número de 0 a 1 que só depende de `seed` e `i` (mesmas faíscas no mesmo tiro, sem Math.random). */
export function hash01(seed, i) {
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul((i + 1) | 0, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Velocidade de cada faísca de um acerto: o tiro refletido na superfície (ricochete), misturado com
 * um espalhamento aleatório (sempre para fora da superfície). Escreve em `out` (lista de {x,y,z}
 * já existente) para não criar objetos a cada tiro; devolve quantas escreveu.
 * @param {{x,y,z}} dir direção do tiro
 * @param {{x,y,z}} normal lado da superfície
 * @param {number} count quantas faíscas
 * @param {{ speed: number, speedJitter: number, spread: number }} cfg velocidade (m/s), variação (0 a 1),
 *   espalhamento (0 = só o ricochete, 1 = tudo aleatório)
 * @param {number} seed
 * @param {Array<{x,y,z}>} out
 */
export function sparkVelocities(dir, normal, count, cfg, seed, out) {
  const dn = dir.x * normal.x + dir.y * normal.y + dir.z * normal.z;
  const rx = dir.x - 2 * dn * normal.x;
  const ry = dir.y - 2 * dn * normal.y;
  const rz = dir.z - 2 * dn * normal.z;
  const n = Math.min(count, out.length);
  for (let i = 0; i < n; i++) {
    // Direção aleatória na esfera, virada para fora da superfície.
    const u = hash01(seed, i * 3) * 2 - 1;
    const t = hash01(seed, i * 3 + 1) * Math.PI * 2;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    let ox = s * Math.cos(t);
    let oy = u;
    let oz = s * Math.sin(t);
    const on = ox * normal.x + oy * normal.y + oz * normal.z;
    if (on < 0) {
      ox -= 2 * on * normal.x;
      oy -= 2 * on * normal.y;
      oz -= 2 * on * normal.z;
    }
    let vx = rx * (1 - cfg.spread) + ox * cfg.spread;
    let vy = ry * (1 - cfg.spread) + oy * cfg.spread;
    let vz = rz * (1 - cfg.spread) + oz * cfg.spread;
    // Nunca para dentro da superfície (o ricochete raspando pode cancelar a parte para fora).
    const vn = vx * normal.x + vy * normal.y + vz * normal.z;
    if (vn < 0.1) {
      vx += (0.1 - vn) * normal.x;
      vy += (0.1 - vn) * normal.y;
      vz += (0.1 - vn) * normal.z;
    }
    const len = Math.hypot(vx, vy, vz) || 1;
    const speed = cfg.speed * (1 - cfg.speedJitter * hash01(seed, i * 3 + 2));
    const o = out[i];
    o.x = (vx / len) * speed;
    o.y = (vy / len) * speed;
    o.z = (vz / len) * speed;
  }
  return n;
}

/**
 * Posição de uma faísca `age` s depois do acerto (queda com a gravidade). Escreve em `out`.
 * @param {{x,y,z}} p0 @param {{x,y,z}} v @param {number} age @param {number} gravity (m/s², para baixo)
 */
export function sparkPosition(p0, v, age, gravity, out) {
  out.x = p0.x + v.x * age;
  out.y = p0.y + v.y * age - 0.5 * gravity * age * age;
  out.z = p0.z + v.z * age;
  return out;
}

/**
 * Quanto sobra de um efeito com `age` s de `life` s (1 no começo, 0 no fim). Com `hold` (0 a 1,
 * só para a captura automática), o efeito fica parado nessa parte da vida.
 */
export function fadeAt(age, life, hold = null) {
  if (!(life > 0)) return 0;
  const f = Math.min(1, Math.max(0, age / life));
  return 1 - (hold === null ? f : Math.min(f, hold));
}

/**
 * Anel de lugares de um conjunto fixo (rastros, faíscas, marcas): cada efeito novo pega o próximo
 * lugar e, cheio, toma o lugar do mais velho. Nada cresce: `capacity` é o tamanho criado ao abrir
 * o jogo e `limit` (até `capacity`) o quanto se usa agora (menor na qualidade baixa).
 */
export function createRing(capacity) {
  if (!(Number.isInteger(capacity) && capacity > 0)) throw new Error('createRing: capacity precisa ser inteiro maior que 0');
  return { capacity, limit: capacity, next: 0 };
}

/** Próximo lugar do anel (o mais velho, se estiver cheio). */
export function ringTake(ring) {
  const slot = ring.next;
  ring.next = (ring.next + 1) % ring.limit;
  return slot;
}

/**
 * Troca o quanto do anel se usa (1 a capacity). Devolve os lugares que saem de uso (de `limit` até o
 * antigo), para o desenho apagar o que estava neles.
 */
export function ringSetLimit(ring, limit) {
  const lim = Math.max(1, Math.min(ring.capacity, Math.floor(limit)));
  const dropped = [];
  for (let i = lim; i < ring.limit; i++) dropped.push(i);
  ring.limit = lim;
  if (ring.next >= lim) ring.next = 0;
  return dropped;
}

/**
 * Quantas faíscas um acerto solta: o número da arma, vezes a parte que sobra na qualidade baixa ou
 * com efeitos reduzidos (pelo menos 1 se a arma solta alguma).
 */
export function sparkCountFor(perHit, scale) {
  if (!(perHit > 0)) return 0;
  return Math.max(1, Math.round(perHit * Math.max(0, scale)));
}

/** Armas de raio: as que deixam rastro de tinta (a Lata e a Descarga têm desenho próprio). */
export const RAY_WEAPONS = Object.freeze(['rifle', 'spray', 'sniper']);

/**
 * Tiros de outros jogadores que me acertaram, a partir das mensagens de combate que já chegam do
 * servidor (F3-05: damage para a vítima, com quem atirou e a direção). Sem mensagem nova de rede.
 * Os bagos do Spray que chegam juntos viram um rastro só por atirador e mensagem.
 * @param {Array} messages fila de drainCombat()
 * @returns {Array<{ by: string, dir: {x,y,z}, weapon: string }>}
 */
export function incomingShots(messages) {
  const out = [];
  for (const c of messages ?? []) {
    if (!c || c.type !== 'damage' || c.role !== 'victim' || !c.by || !c.dir) continue;
    if (!RAY_WEAPONS.includes(c.weapon)) continue;
    if (c.weapon === 'spray' && out.some((o) => o.by === c.by && o.weapon === 'spray')) continue;
    out.push({ by: c.by, dir: c.dir, weapon: c.weapon });
  }
  return out;
}

/**
 * Olho de quem atirou, pela lista dos outros jogadores como desenhados (others(), com id e pos nos
 * pés). null se não está na lista (o rastro usa só a direção).
 */
export function shooterEye(id, others, eyeHeight) {
  const o = (others ?? []).find((p) => p?.id === id && p.pos);
  return o ? { x: o.pos.x, y: o.pos.y + eyeHeight, z: o.pos.z } : null;
}
