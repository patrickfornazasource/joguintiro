// F5-11: testes de visibilidade automáticos. Uso: npm run visibilidade [-- --pontos "treino 4,sandbox 1"]
// Para cada ponto (todos os nascimentos do Sandbox e todas as estações do Treino):
// 1. Abre cada mapa uma vez com ?fantasma=1&teste=1, leva o jogador a cada nascimento (parado, olhando
//    para onde o nascimento olha) e põe um boneco de teste parado à frente da câmera.
// 2. Tira uma foto com o boneco e outra sem ele, e passa as duas para tons de cinza.
// 3. Mede o brilho médio da imagem (sem o boneco), o contraste do boneco contra o fundo logo em volta dele
//    e quanto do cenário fica mais claro que o boneco (medições em scripts/visibilidadeMedidas.js). Só conta
//    como boneco o que muda perto de onde ele está na tela (o cenário animado muda longe dele).
// 4. Imprime uma tabela por ponto e falha (código 1) se algum ponto ficar abaixo dos mínimos de
//    src/config/visibilidade.js, ou se a página tiver erro.
// Sem janela e sem tomar o mouse (navegador sem tela, como o npm run shot). As fotos (colorida e em cinza)
// ficam em artifacts/visibilidade/.
// Mede o que o jogador vê: qualidade média (a padrão) e pós-processamento ligado, mesmo sem placa de vídeo
// (lá o jogo cairia sozinho na qualidade baixa sem pós). Pede o WebGPU ao Chromium e espera as armas, o
// modelo do corredor e as imagens das paredes antes da primeira foto. A tabela diz qual desenho foi usado.
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';
import { chromium } from 'playwright';
import { MAPS } from '../shared/maps/index.js';
import { VISIBILIDADE } from '../src/config/visibilidade.js';
import { toGray, measurePoint, checkPoint, formatTable, visibilityPoints } from './visibilidadeMedidas.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'artifacts', 'visibilidade');
const VIEWPORT = { width: 1280, height: 720 };
const READY_TIMEOUT_MS = 30_000; // desenho por software monta os programas devagar (como no npm run shot)
const MODELS_TIMEOUT_MS = 90_000; // armas .glb e corredor.glb terminando de carregar depois do __READY
// O que o jogador vê por padrão (sem isso, sem placa de vídeo o jogo usaria qualidade baixa e sem pós).
const VIEW_PARAMS = 'qualidade=media&pos=1';
const CLICK_SETTLE_MS = 400; // depois do clique, a tela inicial some
const START_CLICK_TRIES = 3; // cliques para entrar no jogo antes de desistir
const START_RETRY_MS = 1000; // espera entre um clique que não entrou e o próximo
const PLACE_SETTLE_MS = 500; // depois de pôr o boneco, alguns quadros para tudo assentar

function parseArgs(argv) {
  const opts = { only: null, skipBuild: false };
  for (let i = 0; i < argv.length; i++) {
    const [key, inline] = argv[i].split(/=(.*)/s);
    const value = () => (inline !== undefined ? inline : argv[++i]);
    if (key === '--pontos') opts.only = new Set(String(value()).split(',').map((s) => s.trim()));
    else if (key === '--sem-build') opts.skipBuild = true;
    else throw new Error(`Opção desconhecida: ${argv[i]}`);
  }
  return opts;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

/** Opções do Chromium para ter WebGPU sem janela (as mesmas do npm run shot -- --webgpu). */
function webgpuArgs(platform = process.platform) {
  return platform === 'win32' ? ['--enable-unsafe-webgpu', '--use-angle=d3d11', '--disable-dawn-features=use_dxc'] : ['--enable-unsafe-webgpu'];
}

async function launchBrowser() {
  const failures = [];
  for (const extra of [{}, { channel: 'chrome' }, { channel: 'msedge' }]) {
    try {
      return await chromium.launch({ headless: true, args: webgpuArgs(), ...extra });
    } catch (err) {
      failures.push(`${extra.channel || 'chromium'}: ${err.message.split('\n')[0]}`);
    }
  }
  throw new Error(`Nenhum navegador encontrado. Rode "npx playwright install chromium".\n  ${failures.join('\n  ')}`);
}

/** Alguns quadros do jogo (o boneco aparece ou some no quadro seguinte). */
function frames(page, n) {
  return page.evaluate((n) => new Promise((ok) => {
    let k = 0;
    const step = () => (++k >= n ? ok() : requestAnimationFrame(step));
    requestAnimationFrame(step);
  }), n);
}

/** PNG para RGBA, numa página em branco à parte (o jogo não é mexido). */
async function decodePng(decoder, png) {
  const b64 = await decoder.evaluate(async (uri) => {
    const img = new Image();
    await new Promise((ok, fail) => { img.onload = ok; img.onerror = fail; img.src = uri; });
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let s = '';
    for (let i = 0; i < d.length; i += 0x8000) s += String.fromCharCode.apply(null, d.subarray(i, i + 0x8000));
    return `${c.width}x${c.height}:${btoa(s)}`;
  }, `data:image/png;base64,${png.toString('base64')}`);
  const [size, data] = b64.split(':');
  const [w, h] = size.split('x').map(Number);
  return { w, h, rgba: new Uint8Array(Buffer.from(data, 'base64')) };
}

/** Cinza para PNG (para olhar a foto em cinza depois). */
async function encodeGray(decoder, gray, w, h) {
  const b64 = await decoder.evaluate(({ data, w, h }) => {
    const bin = atob(data);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    const id = ctx.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      const v = bin.charCodeAt(i);
      id.data[i * 4] = v;
      id.data[i * 4 + 1] = v;
      id.data[i * 4 + 2] = v;
      id.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(id, 0, 0);
    return c.toDataURL('image/png').split(',')[1];
  }, { data: Buffer.from(gray).toString('base64'), w, h });
  return Buffer.from(b64, 'base64');
}

/** Abre o mapa uma vez (no 1º nascimento) e entra no jogo; os outros pontos do mesmo mapa só movem o jogador. */
async function openMap(page, base, mapId) {
  await page.goto(`${base}/?mapa=${mapId}&spawn=1&fantasma=1&teste=1&${VIEW_PARAMS}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__READY === true, null, { timeout: READY_TIMEOUT_MS });
  // Armas .glb, modelo do corredor e imagens das paredes prontos (senão a foto pega o boneco de reserva).
  try {
    await page.waitForFunction(() => window.__ARMAS_PRONTAS !== false && window.__CORREDOR_PRONTO !== false, null, { timeout: MODELS_TIMEOUT_MS });
  } catch {
    throw new Error(`as armas ou o corredor .glb não carregaram em ${MODELS_TIMEOUT_MS / 1000} s`);
  }
  await page.waitForFunction(() => !(window.__artPending > 0), null, { timeout: 5000 }).catch(() => {});
  const kind = await page.evaluate(() => `${window.__RENDERIZADOR ?? '?'}${window.__SOFTWARE ? ' (software)' : ''}`);
  // Entra no jogo: às vezes o 1º clique chega antes do jogo aceitar a trava do mouse e a tela
  // inicial fica na frente do boneco (mediria o painel, não o jogador). Confere e clica de novo.
  const startScreen = page.locator('#start-screen');
  for (let i = 0; i < START_CLICK_TRIES; i++) {
    await page.mouse.click(VIEWPORT.width / 2, VIEWPORT.height / 2);
    await page.waitForTimeout(CLICK_SETTLE_MS);
    if (!(await startScreen.isVisible().catch(() => false))) return kind;
    console.log(`(${mapId}: a tela inicial continuou depois do clique ${i + 1}; clicando de novo)`);
    await page.waitForTimeout(START_RETRY_MS);
  }
  throw new Error(`a tela inicial ("Clique para jogar") não sumiu depois de ${START_CLICK_TRIES} cliques`);
}

async function measure(page, decoder, point) {
  // Vai para o nascimento, parado, olhando para onde ele olha (como ao nascer ali).
  const moved = await page.evaluate(({ pos, yaw }) => {
    const t = window.__teste;
    if (!t?.place || !t.aim) return false;
    t.place(pos, { x: 0, y: 0, z: 0 });
    t.aim(yaw, 0);
    return true;
  }, point);
  if (!moved) throw new Error('window.__teste não existe (o jogo não abriu com ?teste=1)');
  let shot = null;
  for (const dist of VISIBILIDADE.BONECO_DISTANCIAS) {
    const placed = await page.evaluate(({ dist, side }) => window.__teste?.visibilidade?.place(dist, side) ?? null, { dist, side: VISIBILIDADE.BONECO_LADO });
    if (!placed) throw new Error('window.__teste.visibilidade não existe (o jogo não abriu com ?fantasma=1&teste=1)');
    await page.waitForTimeout(PLACE_SETTLE_MS);
    await frames(page, 3);
    const box = await page.evaluate(() => window.__teste.visibilidade.screenBox?.() ?? null);
    const withPng = await page.screenshot();
    await page.evaluate(() => window.__teste.visibilidade.show(false));
    await frames(page, 3);
    const withoutPng = await page.screenshot();
    const a = await decodePng(decoder, withPng);
    const b = await decodePng(decoder, withoutPng);
    const withPlayer = toGray(a.rgba);
    const pad = VISIBILIDADE.REGIAO_FOLGA_PX;
    const region = box && { x0: box.x0 * a.w - pad, y0: box.y0 * a.h - pad, x1: box.x1 * a.w + pad, y1: box.y1 * a.h + pad };
    const m = measurePoint({ withPlayer, withoutPlayer: toGray(b.rgba), w: a.w, h: a.h, region }, VISIBILIDADE);
    shot = { m: { ...m, distancia: dist }, withPng, withPlayer, w: a.w, h: a.h };
    if (m.area >= VISIBILIDADE.MIN.AREA_JOGADOR) break;
  }
  const name = point.ponto.replace(/\s+/g, '-');
  fs.writeFileSync(path.join(OUT_DIR, `${name}.png`), shot.withPng);
  fs.writeFileSync(path.join(OUT_DIR, `${name}-cinza.png`), await encodeGray(decoder, shot.withPlayer, shot.w, shot.h));
  return shot.m;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const errors = [];
  const rows = [];
  const kinds = new Set();
  let server;
  let browser;
  try {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    if (!opts.skipBuild) {
      console.log('Fazendo o build...');
      await build({ root: ROOT, logLevel: 'warn' });
    }
    const port = await freePort();
    server = await preview({ root: ROOT, logLevel: 'warn', preview: { host: '127.0.0.1', port, strictPort: true, open: false } });
    browser = await launchBrowser();
    const page = await browser.newPage({ viewport: VIEWPORT });
    const decoder = await browser.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
    });
    page.on('pageerror', (err) => errors.push(`exceção: ${err.message}`));

    const points = visibilityPoints([MAPS.sandbox, MAPS.treino]).filter((p) => !opts.only || opts.only.has(p.ponto));
    if (!points.length) throw new Error('nenhum ponto escolhido');
    let openMapId = null;
    for (const point of points) {
      try {
        if (point.mapa !== openMapId) {
          openMapId = null;
          kinds.add(await openMap(page, `http://127.0.0.1:${port}`, point.mapa));
          openMapId = point.mapa;
        }
        const m = await measure(page, decoder, point);
        const problems = checkPoint(m, VISIBILIDADE);
        rows.push({ ponto: point.ponto, m, problems });
        for (const p of problems) errors.push(`${point.ponto}: ${p}`);
      } catch (err) {
        errors.push(`${point.ponto}: ${err.message.split('\n')[0]}`);
      }
    }
  } catch (err) {
    errors.push(`script: ${err.message}`);
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (server) await server.close().catch(() => {});
  }

  if (rows.length) {
    const { MIN, MAX_CENARIO_MAIS_CLARO_PCT } = VISIBILIDADE;
    console.log(`\nVisibilidade (cinza de 0 a 255). Mínimos: brilho ${MIN.BRILHO_MEDIO}, contraste ${MIN.CONTRASTE_JOGADOR}, área ${MIN.AREA_JOGADOR} px; cenário mais claro que o jogador no máximo ${MAX_CENARIO_MAIS_CLARO_PCT}%.`);
    const table = `Desenho: ${[...kinds].join(', ')}; ${VIEW_PARAMS.replace('&', ', ')}
${formatTable(rows)}`;
    console.log(table);
    // A mesma tabela num arquivo, para comparar cenários (outro branch, outra arte) depois.
    fs.writeFileSync(path.join(OUT_DIR, 'resultado.txt'), `${table}\n${errors.map((e) => `- ${e}`).join('\n')}\n`);
    console.log(`Fotos e tabela (resultado.txt) em ${path.relative(ROOT, OUT_DIR)}`);
  }
  if (errors.length) {
    console.error(`\nFALHOU: ${errors.length} erro(s):`);
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  console.log('OK: todos os pontos passaram.');
  process.exit(0);
}

main();
