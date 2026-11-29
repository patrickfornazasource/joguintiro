// Captura de tela automática do jogo.
// Uso: npm run shot [-- --url-params "?mapa=treino"] [-- --out nome.png] [-- --sem-clique] [-- --tecla F4] [-- --atirar-todas] [-- --morrer 5]
// --atirar-todas: escolhe cada arma (teclas 1 a 4), atira uma vez e espera o jogo seguir; um erro na página falha a captura.
// --morrer N: morre N vezes seguidas (atirando um pouco em cada vida) e falha se algo se acumula a
// cada morte (objetos na cena, geometrias, texturas, efeitos, elementos da página), se um programa de
// desenho novo aparece no meio do jogo, se o jogador não renasce ou se o jogo para de desenhar.
// Usa ?teste=1 (o jogo expõe window.__teste só com ele).
// Por padrão, clica no jogo antes da foto (como uma pessoa: a tela "Clique para jogar" some).
// Com --sem-clique, fotografa a tela inicial. --tecla aperta uma tecla antes da foto (pode repetir),
// ex.: --tecla F4 abre o painel de ajuste (com ?ajuste=1).
// 1. Faz o build. 2. Sobe o vite preview numa porta livre.
// 3. Abre a página em 1280x720 e espera window.__READY === true (até 10 s).
// 4. Salva a imagem em artifacts/ e encerra tudo.
// Sai com código 1 se a página tiver erro no console ou exceção.
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';
import { chromium } from 'playwright';
import { HEALTH } from '../shared/constants.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const READY_TIMEOUT_MS = 10_000;
const VIEWPORT = { width: 1280, height: 720 };
const FIRE_SETTLE_MS = 1500; // depois de cada tiro: a lata voa, explode e a explosão some
const CLICK_SETTLE_MS = 400; // depois do clique, tempo para a tela inicial sumir e a imagem assentar
const RESPAWN_SETTLE_MS = 700; // depois do tempo de renascer, margem para o jogo assentar
const RESPAWN_SLOW_EXTRA_MS = 5000; // máquina lenta (CI com poucos quadros por segundo): espera a mais até renascer

function parseArgs(argv) {
  const opts = { urlParams: '', out: 'shot.png', click: true, keys: [], fireAll: false, deaths: 0 };
  for (let i = 0; i < argv.length; i++) {
    const [key, inline] = argv[i].split(/=(.*)/s);
    const value = () => (inline !== undefined ? inline : argv[++i]);
    if (key === '--url-params') opts.urlParams = value() ?? '';
    else if (key === '--out') opts.out = value() ?? opts.out;
    else if (key === '--sem-clique') opts.click = false;
    else if (key === '--tecla') opts.keys.push(value());
    else if (key === '--atirar-todas') opts.fireAll = true;
    else if (key === '--morrer') {
      opts.deaths = Number(value());
      if (!Number.isInteger(opts.deaths) || opts.deaths < 2) throw new Error('--morrer precisa de um número inteiro a partir de 2');
    }
    else throw new Error(`Opção desconhecida: ${argv[i]}`);
  }
  if (opts.urlParams && !opts.urlParams.startsWith('?')) opts.urlParams = `?${opts.urlParams}`;
  if (opts.deaths) opts.urlParams = opts.urlParams ? `${opts.urlParams}&teste=1` : '?teste=1';
  // Só um nome de arquivo vai para artifacts/; um caminho é usado como está.
  opts.out = path.basename(opts.out) === opts.out
    ? path.join(ROOT, 'artifacts', opts.out)
    : path.resolve(ROOT, opts.out);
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

async function launchBrowser() {
  // Primeiro o Chromium do Playwright; se não estiver instalado, Chrome ou Edge do computador.
  const attempts = [{}, { channel: 'chrome' }, { channel: 'msedge' }];
  const failures = [];
  for (const extra of attempts) {
    try {
      return await chromium.launch({ headless: true, ...extra });
    } catch (err) {
      failures.push(`${extra.channel || 'chromium'}: ${err.message.split('\n')[0]}`);
    }
  }
  throw new Error(
    `Nenhum navegador encontrado. Rode "npx playwright install chromium".\n  ${failures.join('\n  ')}`,
  );
}

/**
 * Morre `n` vezes seguidas e compara as contagens do jogo com as do começo: nada pode crescer.
 * O jogo prepara tudo ao abrir (programas de desenho, formas e imagens do mapa inteiro), então
 * morrer ou renascer num canto novo não pode carregar nada no meio da partida.
 * Devolve a lista de erros (vazia se tudo certo).
 */
async function dieRepeatedly(page, n) {
  const errors = [];
  const stats = () => page.evaluate(() => window.__teste?.stats() ?? null);
  const start = await stats();
  if (!start) return ['window.__teste não existe (o jogo não abriu com ?teste=1)'];
  let ref = null;
  for (let k = 1; k <= n; k++) {
    // Atira um pouco nesta vida (traços e marcador), como numa partida.
    await page.mouse.down();
    await page.waitForTimeout(150);
    await page.mouse.up();
    await page.evaluate(() => window.__teste.kill());
    await page.waitForTimeout(Math.ceil(HEALTH.RESPAWN_DELAY * 1000) + RESPAWN_SETTLE_MS);
    // Numa máquina lenta o relógio do jogo anda menos que o da parede: espera o renascer de verdade.
    await page
      .waitForFunction((k) => { const t = window.__teste?.stats(); return t && !t.dead && t.deaths >= k; }, k, { timeout: RESPAWN_SLOW_EXTRA_MS })
      .catch(() => {});
    const s = await stats();
    if (s.dead) errors.push(`morte ${k}: o jogador não renasceu`);
    if (s.deaths !== k) errors.push(`morte ${k}: o jogo contou ${s.deaths} morte(s)`);
    if (k === 1) ref = s;
  }
  const end = await stats();
  console.log(`Mortes: começo ${JSON.stringify(start)}`);
  console.log(`Mortes: depois da 1ª ${JSON.stringify(ref)}`);
  console.log(`Mortes: depois da ${n}ª ${JSON.stringify(end)}`);
  for (const key of ['objects', 'viewmodelObjects', 'geometries', 'textures', 'domNodes']) {
    for (const [when, s] of [['1ª morte', ref], [`${n}ª morte`, end]]) {
      if (s[key] > start[key]) errors.push(`acúmulo ao morrer: ${key} foi de ${start[key]} (começo) para ${s[key]} (${when})`);
    }
  }
  if (end.effects > 0) errors.push(`sobraram ${end.effects} efeito(s) na tela (traços ou latas) depois de renascer`);
  if (end.programs > start.programs) errors.push(`programa de desenho montado no meio do jogo: ${start.programs} no começo, ${end.programs} depois de ${n} mortes (travada ao morrer ou renascer)`);
  if (start.frames >= ref.frames) errors.push('o jogo não desenhou nada durante a 1ª morte');
  if (!(end.frames > ref.frames)) errors.push('o jogo parou de desenhar durante as mortes');
  return errors;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const errors = [];
  let server;
  let browser;

  try {
    console.log('Fazendo o build...');
    await build({ root: ROOT, logLevel: 'warn' });

    const port = await freePort();
    server = await preview({
      root: ROOT,
      logLevel: 'warn',
      preview: { host: '127.0.0.1', port, strictPort: true, open: false },
    });
    const url = `http://127.0.0.1:${port}/${opts.urlParams}`;
    console.log(`Abrindo ${url}`);

    browser = await launchBrowser();
    const page = await browser.newPage({ viewport: VIEWPORT });
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
    });
    page.on('pageerror', (err) => errors.push(`exceção: ${err.message}`));

    await page.goto(url, { waitUntil: 'load' });
    try {
      await page.waitForFunction(() => window.__READY === true, null, { timeout: READY_TIMEOUT_MS });
    } catch {
      console.warn(`Aviso: window.__READY não ficou true em ${READY_TIMEOUT_MS / 1000} s. Capturando mesmo assim.`);
    }

    if (opts.click) {
      // Clica no centro para entrar no jogo (some a tela inicial) e espera alguns quadros.
      await page.mouse.click(VIEWPORT.width / 2, VIEWPORT.height / 2);
      await page.waitForTimeout(CLICK_SETTLE_MS);
    }
    for (const k of opts.keys) {
      await page.keyboard.press(k);
      await page.waitForTimeout(CLICK_SETTLE_MS);
    }

    if (opts.fireAll) {
      // Cada arma atira uma vez (a Sniper primeiro, com a Carga cheia; depois Rifle, Spray e Lata) e o jogo precisa seguir rodando depois.
      for (const k of ['Digit4', 'Digit1', 'Digit2', 'Digit3']) {
        await page.keyboard.press(k);
        await page.waitForTimeout(CLICK_SETTLE_MS);
        await page.mouse.down();
        await page.waitForTimeout(80);
        await page.mouse.up();
        await page.waitForTimeout(FIRE_SETTLE_MS);
      }
      const before = await page.evaluate(() => window.__FRAMES ?? null);
      await page.waitForTimeout(300);
      const after = await page.evaluate(() => window.__FRAMES ?? null);
      if (before !== null && !(after > before)) errors.push('o jogo parou de desenhar depois dos tiros');
    }
    if (opts.deaths) errors.push(...(await dieRepeatedly(page, opts.deaths)));
    fs.mkdirSync(path.dirname(opts.out), { recursive: true });
    await page.screenshot({ path: opts.out });
    console.log(`Captura salva em ${path.relative(ROOT, opts.out)}`);
  } catch (err) {
    errors.push(`script: ${err.message}`);
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (server) await server.close().catch(() => {});
  }

  if (errors.length) {
    console.error(`\nFALHOU: ${errors.length} erro(s):`);
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  console.log('OK: nenhum erro na página.');
  process.exit(0);
}

main();
