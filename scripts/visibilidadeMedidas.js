// F5-11: medições das capturas de visibilidade, código puro (sem navegador, sem Three.js, sem DOM).
// Usado por scripts/visibilidade.js e testado em tests/visibilidade.test.js.
//
// Imagens em tons de cinza são Uint8Array de largura x altura (um byte por pixel, linha por linha).
// Máscaras são Uint8Array do mesmo tamanho com 1 (dentro) ou 0 (fora).

/** RGBA (4 bytes por pixel) para cinza com os pesos Rec. 709, igual ao teste em cinza do Artista. */
export function toGray(rgba) {
  const n = rgba.length >> 2;
  const out = new Uint8Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    out[i] = Math.round(0.2126 * rgba[j] + 0.7152 * rgba[j + 1] + 0.0722 * rgba[j + 2]);
  }
  return out;
}

/** Brilho médio (0 a 255); com máscara, só dos pixels marcados (NaN se nenhum). */
export function meanGray(gray, mask = null) {
  let sum = 0;
  let n = 0;
  for (let i = 0; i < gray.length; i++) {
    if (mask && !mask[i]) continue;
    sum += gray[i];
    n++;
  }
  return n ? sum / n : NaN;
}

/** % de pixels (fora da máscara `exclude`, se houver) com brilho abaixo de `limit`. */
export function shareBelow(gray, limit, exclude = null) {
  let hit = 0;
  let n = 0;
  for (let i = 0; i < gray.length; i++) {
    if (exclude && exclude[i]) continue;
    n++;
    if (gray[i] < limit) hit++;
  }
  return n ? (hit / n) * 100 : 0;
}

/** % de pixels (fora da máscara `exclude`) mais claros que `level`. */
export function shareAbove(gray, level, exclude = null) {
  let hit = 0;
  let n = 0;
  for (let i = 0; i < gray.length; i++) {
    if (exclude && exclude[i]) continue;
    n++;
    if (gray[i] > level) hit++;
  }
  return n ? (hit / n) * 100 : 0;
}

/** Máscara dos pixels que mudaram mais que `threshold` entre as duas imagens. */
export function diffMask(a, b, threshold) {
  if (a.length !== b.length) throw new Error('imagens de tamanhos diferentes');
  const out = new Uint8Array(a.length);
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > threshold) out[i] = 1;
  return out;
}

/** Só as manchas (pixels ligados pelos 4 lados) com pelo menos `minArea` pixels. */
export function keepBlobs(mask, w, h, minArea) {
  const out = new Uint8Array(mask.length);
  const seen = new Uint8Array(mask.length);
  const stack = [];
  const blob = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    blob.length = 0;
    stack.push(start);
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop();
      blob.push(i);
      const x = i % w;
      const y = (i - x) / w;
      const near = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1];
      for (const j of near) {
        if (j < 0 || !mask[j] || seen[j]) continue;
        seen[j] = 1;
        stack.push(j);
      }
    }
    if (blob.length >= minArea) for (const i of blob) out[i] = 1;
  }
  return out;
}

/** Engorda a máscara `r` pixels para cada lado (quadrado), em duas passadas (linhas e colunas). */
export function dilate(mask, w, h, r) {
  const rows = new Uint8Array(mask.length);
  for (let y = 0; y < h; y++) {
    let last = -Infinity; // último pixel marcado à esquerda
    for (let x = 0; x < w; x++) {
      if (mask[y * w + x]) last = x;
      if (x - last <= r) rows[y * w + x] = 1;
    }
    last = Infinity;
    for (let x = w - 1; x >= 0; x--) {
      if (mask[y * w + x]) last = x;
      if (last - x <= r) rows[y * w + x] = 1;
    }
  }
  const out = new Uint8Array(mask.length);
  for (let x = 0; x < w; x++) {
    let last = -Infinity;
    for (let y = 0; y < h; y++) {
      if (rows[y * w + x]) last = y;
      if (y - last <= r) out[y * w + x] = 1;
    }
    last = Infinity;
    for (let y = h - 1; y >= 0; y--) {
      if (rows[y * w + x]) last = y;
      if (last - y <= r) out[y * w + x] = 1;
    }
  }
  return out;
}

/** Anel de `r` pixels em volta da máscara (engordada menos a original). */
export function ringAround(mask, w, h, r) {
  const big = dilate(mask, w, h, r);
  for (let i = 0; i < big.length; i++) if (mask[i]) big[i] = 0;
  return big;
}

/** Apaga da máscara (no lugar) o que fica fora do retângulo `region` (pixels, fim exclusivo). */
export function keepInside(mask, w, h, { x0, y0, x1, y1 }) {
  const ax = Math.max(0, Math.floor(x0));
  const ay = Math.max(0, Math.floor(y0));
  const bx = Math.min(w, Math.ceil(x1));
  const by = Math.min(h, Math.ceil(y1));
  for (let y = 0; y < h; y++) {
    const inRow = y >= ay && y < by;
    for (let x = 0; x < w; x++) if (!inRow || x < ax || x >= bx) mask[y * w + x] = 0;
  }
  return mask;
}

function countOn(mask) {
  let n = 0;
  for (let i = 0; i < mask.length; i++) n += mask[i];
  return n;
}

/**
 * Mede um ponto do mapa a partir de duas fotos em cinza do mesmo lugar: com o boneco de teste (`withPlayer`)
 * e sem ele (`withoutPlayer`). O boneco é o que mudou entre as fotos (sem as manchas pequenas). Com
 * `region` (pixels), só conta o que mudou dentro dela: o cenário animado (letreiro que pisca, vapor,
 * pingos) muda entre as fotos longe do boneco e não pode entrar na conta como se fosse ele.
 * @param {{ withPlayer: Uint8Array, withoutPlayer: Uint8Array, w: number, h: number,
 *   region?: { x0: number, y0: number, x1: number, y1: number }|null }} shots
 * @param {{ LIMIAR_DIFERENCA: number, MANCHA_MINIMA: number, ANEL_PX: number, ESCURO: number }} cfg
 * @returns {{ brilhoMedio: number, escurosPct: number, area: number, jogador: number, fundo: number,
 *   contraste: number, cenarioMaisClaroPct: number }}
 */
export function measurePoint({ withPlayer, withoutPlayer, w, h, region = null }, cfg) {
  if (withPlayer.length !== w * h || withoutPlayer.length !== w * h) throw new Error('tamanho da imagem não bate com largura x altura');
  const changed = diffMask(withPlayer, withoutPlayer, cfg.LIMIAR_DIFERENCA);
  if (region) keepInside(changed, w, h, region);
  const player = keepBlobs(changed, w, h, cfg.MANCHA_MINIMA);
  const area = countOn(player);
  const brilhoMedio = meanGray(withoutPlayer);
  const escurosPct = shareBelow(withoutPlayer, cfg.ESCURO);
  if (!area) return { brilhoMedio, escurosPct, area: 0, jogador: NaN, fundo: NaN, contraste: 0, cenarioMaisClaroPct: 100 };
  const jogador = meanGray(withPlayer, player);
  const fundo = meanGray(withPlayer, ringAround(player, w, h, cfg.ANEL_PX));
  return {
    brilhoMedio,
    escurosPct,
    area,
    jogador,
    fundo,
    contraste: Math.abs(jogador - fundo),
    cenarioMaisClaroPct: shareAbove(withoutPlayer, jogador, player),
  };
}

/**
 * Problemas de um ponto medido contra os mínimos (lista vazia = passou).
 * @param {ReturnType<typeof measurePoint>} m
 * @param {{ MIN: { BRILHO_MEDIO: number, CONTRASTE_JOGADOR: number, AREA_JOGADOR: number }, MAX_CENARIO_MAIS_CLARO_PCT: number }} limits
 */
export function checkPoint(m, limits) {
  const out = [];
  if (m.area < limits.MIN.AREA_JOGADOR) {
    out.push(`boneco de teste quase sem aparecer (${m.area} pixels, mínimo ${limits.MIN.AREA_JOGADOR}): escondido atrás de algo?`);
    return out;
  }
  if (m.brilhoMedio < limits.MIN.BRILHO_MEDIO) out.push(`brilho médio ${m.brilhoMedio.toFixed(1)} abaixo do mínimo ${limits.MIN.BRILHO_MEDIO}`);
  if (m.contraste < limits.MIN.CONTRASTE_JOGADOR) out.push(`contraste do jogador ${m.contraste.toFixed(1)} abaixo do mínimo ${limits.MIN.CONTRASTE_JOGADOR}`);
  if (m.cenarioMaisClaroPct > limits.MAX_CENARIO_MAIS_CLARO_PCT) {
    out.push(`${m.cenarioMaisClaroPct.toFixed(1)}% do cenário mais claro que o jogador (máximo ${limits.MAX_CENARIO_MAIS_CLARO_PCT}%)`);
  }
  return out;
}

/** Tabela em texto, uma linha por ponto: { ponto, m, problems }. */
export function formatTable(rows) {
  const head = ['ponto', 'boneco a', 'brilho', 'escuros%', 'jogador', 'fundo', 'contraste', 'cenário+claro%', 'área', 'resultado'];
  const num = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '-');
  const body = rows.map(({ ponto, m, problems }) => [
    ponto,
    Number.isFinite(m.distancia) ? `${m.distancia} m` : '-',
    num(m.brilhoMedio),
    num(m.escurosPct),
    num(m.jogador),
    num(m.fundo),
    num(m.contraste),
    num(m.cenarioMaisClaroPct),
    String(m.area),
    problems.length ? 'FALHOU' : 'ok',
  ]);
  const widths = head.map((t, c) => Math.max(t.length, ...body.map((r) => r[c].length)));
  const line = (r) => r.map((t, c) => (c === 0 ? t.padEnd(widths[c]) : t.padStart(widths[c]))).join('  ');
  return [line(head), widths.map((n) => '-'.repeat(n)).join('  '), ...body.map(line)].join('\n');
}

/** Pontos conferidos: todos os nascimentos de cada mapa (no Treino, cada nascimento é uma estação). */
export function visibilityPoints(maps) {
  const out = [];
  for (const map of maps) {
    map.spawns.forEach((s, i) => out.push({ ponto: `${map.id} ${i + 1}`, mapa: map.id, spawn: i + 1, pos: { x: s.x, y: s.y, z: s.z }, yaw: s.yaw }));
  }
  return out;
}
