// Medida simples de desempenho (F5-10): quadros por segundo médios e qual desenhista o jogo usou.
// Só registra, nunca reprova (sai com código 0 mesmo se algo der errado; o erro aparece no texto).
// Uso: npm run desempenho [-- --segundos 10] [-- --url-params "?mapa=treino"] [-- --qualidade baixa]
// 1. Faz o build e sobe o vite preview numa porta livre.
// 2. Abre o jogo duas vezes no Chromium sem janela (1280x720): com o WebGPU ligado e com a reserva
//    WebGL2 forçada (?renderizador=webgl2). Clica para entrar e espera o jogo assentar.
// 3. Conta os quadros desenhados (window.__FRAMES) durante N segundos e mostra a média.
// Sem placa de vídeo (como no CI) o WebGPU e o WebGL2 rodam por software: os números são baixos.
// O navegador sem janela limita a 60 quadros por segundo (o ritmo da tela).
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VIEWPORT = { width: 1280, height: 720 };
const READY_TIMEOUT_MS = 60_000;
const SETTLE_MS = 2000;

function parseArgs(argv) {
  const opts = { seconds: 10, urlParams: '', quality: '' };
  for (let i = 0; i < argv.length; i++) {
    const [key, inline] = argv[i].split(/=(.*)/s);
    const value = () => (inline !== undefined ? inline : argv[++i]);
    if (key === '--segundos') opts.seconds = Math.max(1, Number(value()) || 10);
    else if (key === '--url-params') opts.urlParams = (value() ?? '').replace(/^\?/, '');
    else if (key === '--qualidade') opts.quality = value() ?? '';
    else console.warn(`Opção desconhecida ignorada: ${argv[i]}`);
  }
  return opts;
}

/** Opções do Chromium para ter WebGPU sem janela (as mesmas do npm run shot -- --webgpu). */
function webgpuArgs(platform = process.platform) {
  return platform === 'win32' ? ['--enable-unsafe-webgpu', '--use-angle=d3d11', '--disable-dawn-features=use_dxc'] : ['--enable-unsafe-webgpu'];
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

/** Abre o jogo, espera ficar pronto, entra e mede. Devolve { renderer, fps, startMs } ou { error }. */
async function measure(base, query, seconds) {
  const browser = await chromium.launch({ headless: true, args: webgpuArgs() });
  try {
    const page = await browser.newPage({ viewport: VIEWPORT });
    const t0 = Date.now();
    await page.goto(`${base}/?${query}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__READY === true, null, { timeout: READY_TIMEOUT_MS });
    const startMs = Date.now() - t0;
    await page.mouse.click(VIEWPORT.width / 2, VIEWPORT.height / 2);
    await page.waitForTimeout(SETTLE_MS);
    const f0 = await page.evaluate(() => ({ frames: window.__FRAMES ?? 0, t: performance.now() }));
    await page.waitForTimeout(seconds * 1000);
    const f1 = await page.evaluate(() => ({ frames: window.__FRAMES ?? 0, t: performance.now() }));
    const renderer = await page.evaluate(() => window.__RENDERIZADOR ?? '?');
    return { renderer, fps: ((f1.frames - f0.frames) * 1000) / (f1.t - f0.t), startMs };
  } catch (err) {
    return { error: err.message.split('\n')[0] };
  } finally {
    await browser.close().catch(() => {});
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  let server = null;
  const rows = [];
  try {
    const port = await freePort();
    console.log('Fazendo o build...');
    await build({ root: ROOT, logLevel: 'warn' });
    server = await preview({ root: ROOT, logLevel: 'warn', preview: { host: '127.0.0.1', port, strictPort: true, open: false } });
    const base = `http://127.0.0.1:${port}`;
    const extra = [opts.urlParams, opts.quality ? `qualidade=${opts.quality}` : ''].filter(Boolean);
    for (const [name, params] of [['WebGPU ligado', []], ['reserva WebGL2 forçada', ['renderizador=webgl2']]]) {
      const query = [...extra, ...params].join('&');
      console.log(`Medindo (${name}) por ${opts.seconds} s: /?${query}`);
      rows.push({ name, query, ...(await measure(base, query, opts.seconds)) });
    }
  } catch (err) {
    rows.push({ name: 'build', error: err.message.split('\n')[0] });
  } finally {
    if (server) await server.close().catch(() => {});
  }
  console.log('\nDesempenho (média de quadros por segundo, sem reprovar):');
  for (const r of rows) {
    if (r.error) console.log(`  - ${r.name}: não mediu (${r.error})`);
    else console.log(`  - ${r.name}: desenho com ${r.renderer}, ${r.fps.toFixed(1)} quadros/s, pronto em ${(r.startMs / 1000).toFixed(1)} s`);
  }
  const out = path.join(ROOT, 'artifacts', 'desempenho.json');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ when: new Date().toISOString(), seconds: opts.seconds, rows }, null, 2));
  console.log(`Resultado salvo em ${path.relative(ROOT, out)}`);
  process.exit(0);
}

main();
