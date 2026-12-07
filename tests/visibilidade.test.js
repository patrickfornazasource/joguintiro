// F5-11: medições dos testes de visibilidade (scripts/visibilidadeMedidas.js) e o boneco de teste.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  toGray, meanGray, shareBelow, shareAbove, diffMask, keepBlobs, dilate, ringAround,
  measurePoint, checkPoint, formatTable, visibilityPoints,
} from '../scripts/visibilidadeMedidas.js';
import { VISIBILIDADE } from '../src/config/visibilidade.js';
import { testDummy } from '../src/world/visualFx.js';
import { MAPS } from '../shared/maps/index.js';

/** Imagem cinza w x h com fundo `bg` e um retângulo [x0,x1) x [y0,y1) de valor `v`. */
function image(w, h, bg, rect = null) {
  const g = new Uint8Array(w * h).fill(bg);
  if (rect) for (let y = rect.y0; y < rect.y1; y++) for (let x = rect.x0; x < rect.x1; x++) g[y * w + x] = rect.v;
  return g;
}

test('cinza com os pesos Rec. 709 (igual ao teste em cinza do Artista)', () => {
  const g = toGray(new Uint8Array([255, 255, 255, 255, 0, 0, 0, 255, 255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255]));
  assert.deepEqual([...g], [255, 0, 54, 182, 18]);
});

test('brilho médio, com e sem máscara', () => {
  const g = new Uint8Array([0, 100, 200, 100]);
  assert.equal(meanGray(g), 100);
  assert.equal(meanGray(g, new Uint8Array([0, 0, 1, 0])), 200);
  assert.ok(Number.isNaN(meanGray(g, new Uint8Array(4))));
});

test('parte escura e parte mais clara, ignorando a máscara', () => {
  const g = new Uint8Array([10, 20, 40, 200]);
  assert.equal(shareBelow(g, 32), 50);
  assert.equal(shareAbove(g, 30), 50);
  assert.ok(Math.abs(shareAbove(g, 30, new Uint8Array([0, 0, 0, 1])) - 100 / 3) < 1e-9);
});

test('máscara de diferença: só o que mudou mais que o limiar', () => {
  const m = diffMask(new Uint8Array([10, 10, 10]), new Uint8Array([10, 15, 30]), 10);
  assert.deepEqual([...m], [0, 0, 1]);
  assert.throws(() => diffMask(new Uint8Array(2), new Uint8Array(3), 1));
});

test('manchas pequenas somem, a grande fica', () => {
  const w = 10;
  const h = 10;
  const m = new Uint8Array(w * h);
  m[0] = 1; // mancha de 1 pixel
  for (let y = 4; y < 8; y++) for (let x = 4; x < 8; x++) m[y * w + x] = 1; // 16 pixels
  const out = keepBlobs(m, w, h, 5);
  assert.equal(out[0], 0);
  assert.equal(out.reduce((a, b) => a + b, 0), 16);
});

test('pixels na diagonal não se ligam (manchas pelos 4 lados)', () => {
  const m = new Uint8Array([1, 0, 0, 1]);
  assert.equal(keepBlobs(m, 2, 2, 2).reduce((a, b) => a + b, 0), 0);
});

test('engordar e anel em volta', () => {
  const w = 7;
  const h = 7;
  const m = new Uint8Array(w * h);
  m[3 * w + 3] = 1;
  assert.equal(dilate(m, w, h, 1).reduce((a, b) => a + b, 0), 9);
  assert.equal(dilate(m, w, h, 2).reduce((a, b) => a + b, 0), 25);
  const ring = ringAround(m, w, h, 1);
  assert.equal(ring.reduce((a, b) => a + b, 0), 8);
  assert.equal(ring[3 * w + 3], 0);
  // Na borda da imagem o anel não passa para a outra linha.
  const edge = new Uint8Array(w * h);
  edge[w - 1] = 1;
  assert.equal(dilate(edge, w, h, 1)[w], 0);
});

const CFG = { LIMIAR_DIFERENCA: 10, MANCHA_MINIMA: 20, ANEL_PX: 3, ESCURO: 32 };

test('boneco claro num cenário escuro: contraste alto, quase nada do cenário mais claro', () => {
  const w = 40;
  const h = 30;
  const rect = { x0: 15, x1: 25, y0: 8, y1: 26, v: 200 };
  const m = measurePoint({ withPlayer: image(w, h, 20, rect), withoutPlayer: image(w, h, 20), w, h }, CFG);
  assert.equal(m.area, 180);
  assert.equal(m.jogador, 200);
  assert.equal(m.fundo, 20);
  assert.equal(m.contraste, 180);
  assert.equal(m.brilhoMedio, 20);
  assert.equal(m.escurosPct, 100);
  assert.equal(m.cenarioMaisClaroPct, 0);
  // Imagem pequena: a área mínima do teste de verdade (1280x720) fica de fora aqui.
  const limits = { ...VISIBILIDADE, MIN: { ...VISIBILIDADE.MIN, AREA_JOGADOR: 100 } };
  assert.deepEqual(checkPoint(m, limits), []);
});

test('boneco da mesma cor do fundo: não aparece e falha', () => {
  const w = 40;
  const h = 30;
  const m = measurePoint({ withPlayer: image(w, h, 90), withoutPlayer: image(w, h, 90), w, h }, CFG);
  assert.equal(m.area, 0);
  const p = checkPoint(m, VISIBILIDADE);
  assert.equal(p.length, 1);
  assert.match(p[0], /quase sem aparecer/);
});

test('contraste baixo, cenário escuro demais e cenário mais claro que o jogador falham', () => {
  const ok = { area: 5000, brilhoMedio: 30, contraste: 80, cenarioMaisClaroPct: 2 };
  assert.deepEqual(checkPoint(ok, VISIBILIDADE), []);
  assert.match(checkPoint({ ...ok, contraste: VISIBILIDADE.MIN.CONTRASTE_JOGADOR - 1 }, VISIBILIDADE)[0], /contraste do jogador/);
  assert.match(checkPoint({ ...ok, brilhoMedio: VISIBILIDADE.MIN.BRILHO_MEDIO - 1 }, VISIBILIDADE)[0], /brilho médio/);
  assert.match(checkPoint({ ...ok, cenarioMaisClaroPct: VISIBILIDADE.MAX_CENARIO_MAIS_CLARO_PCT + 1 }, VISIBILIDADE)[0], /mais claro que o jogador/);
});

test('os mínimos deixam passar o cenário neon escuro (nascimentos com brilho médio de 17 a 18)', () => {
  assert.ok(VISIBILIDADE.MIN.BRILHO_MEDIO < 17);
  assert.ok(VISIBILIDADE.MIN.CONTRASTE_JOGADOR > 0);
  assert.ok(VISIBILIDADE.BONECO_DISTANCIAS.length >= 1);
});

test('tabela: uma linha por ponto, com o resultado', () => {
  const m = { distancia: 6, brilhoMedio: 20, escurosPct: 80, jogador: 100, fundo: 20, contraste: 80, cenarioMaisClaroPct: 3, area: 7000 };
  const t = formatTable([{ ponto: 'sandbox 1', m, problems: [] }, { ponto: 'treino 3', m: { ...m, contraste: 5 }, problems: ['x'] }]).split('\n');
  assert.equal(t.length, 4);
  assert.match(t[2], /^sandbox 1 .* ok$/);
  assert.match(t[3], /^treino 3 .* FALHOU$/);
});

test('pontos: todos os nascimentos do Sandbox e todas as estações do Treino', () => {
  const pts = visibilityPoints([MAPS.sandbox, MAPS.treino]);
  assert.equal(pts.length, MAPS.sandbox.spawns.length + MAPS.treino.spawns.length);
  assert.equal(pts[0].ponto, 'sandbox 1');
  assert.equal(pts.at(-1).ponto, `treino ${MAPS.treino.spawns.length}`);
  assert.deepEqual(pts.at(-1).pos, { x: MAPS.treino.spawns.at(-1).x, y: MAPS.treino.spawns.at(-1).y, z: MAPS.treino.spawns.at(-1).z });
});

test('main.js passa os jogadores falsos na linha já existente dos efeitos visuais', async () => {
  const fs = await import('node:fs');
  const code = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.equal(code.split('\n').filter((l) => /iniciarEfeitosVisuais\(/.test(l)).length, 1);
  assert.match(code, /iniciarEfeitosVisuais\(\{[^}]*\bghosts\b[^}]*\}\)/);
});

test('boneco de teste: à frente da câmera, parado, e o outro falso some', () => {
  const players = [{ pos: { x: 0, y: 0, z: 0 }, vel: { x: 25, y: 0, z: 0 }, low: true, dead: false }, { dead: false }];
  const me = { yaw: 0, player: { pos: { x: 10, y: 3, z: 20 } } };
  const d = testDummy(players, me);
  const p = d.place(6, -1.5);
  // Olhando para -z (giro 0): 6 m à frente e 1,5 m para a esquerda.
  assert.deepEqual(p, { x: 8.5, y: 3, z: 14 });
  assert.deepEqual(players[0].vel, { x: 0, y: 0, z: 0 });
  assert.equal(players[0].low, false);
  assert.equal(players[1].dead, true);
  d.show(false);
  assert.equal(players[0].dead, true);
  d.show(true);
  assert.equal(players[0].dead, false);
});

test('medição: com a região do boneco, o que pisca longe dele não conta', () => {
  const w = 40;
  const h = 20;
  const without = new Uint8Array(w * h).fill(20);
  const withP = new Uint8Array(without);
  // Boneco claro em x 5..9, y 5..14; um letreiro piscando longe dele (x 30..37, y 2..9).
  for (let y = 5; y < 15; y++) for (let x = 5; x < 10; x++) withP[y * w + x] = 120;
  for (let y = 2; y < 10; y++) for (let x = 30; x < 38; x++) withP[y * w + x] = 200;
  const cfg = { LIMIAR_DIFERENCA: 10, MANCHA_MINIMA: 4, ANEL_PX: 2, ESCURO: 32 };
  const sem = measurePoint({ withPlayer: withP, withoutPlayer: without, w, h }, cfg);
  const com = measurePoint({ withPlayer: withP, withoutPlayer: without, w, h, region: { x0: 2, y0: 2, x1: 13, y1: 18 } }, cfg);
  assert.equal(sem.area, 50 + 64);
  assert.equal(com.area, 50);
  assert.equal(com.jogador, 120);
  assert.equal(com.fundo, 20);
});

test('boneco de teste: retângulo na tela em volta dele (0 a 1, de cima à esquerda)', async () => {
  const { PerspectiveCamera } = await import('three');
  const camera = new PerspectiveCamera(75, 16 / 9, 0.1, 100);
  camera.position.set(0, 1.6, 0);
  camera.updateMatrixWorld();
  const players = [{ pos: { x: 0, y: 0, z: 0 }, dead: false }];
  const me = { yaw: 0, player: { pos: { x: 0, y: 0, z: 0 } } };
  const d = testDummy(players, me, camera);
  d.place(6, 0);
  const b = d.screenBox();
  assert.ok(b.x0 < 0.5 && b.x1 > 0.5, 'centrado na horizontal');
  assert.ok(b.y0 < 0.5 && b.y1 > 0.5 && b.y1 < 1, 'pés abaixo do meio e cabeça acima');
  assert.equal(testDummy(players, me).screenBox(), null);
});
