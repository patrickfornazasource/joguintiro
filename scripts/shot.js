// Captura de tela automática do jogo.
// Uso: npm run shot [-- --url-params "?mapa=treino"] [-- --out nome.png] [-- --sem-clique] [-- --tecla F4] [-- --atirar-todas] [-- --morrer 5]
// --atirar-todas: escolhe cada arma (teclas 1 a 4), atira uma vez e espera o jogo seguir; um erro na página falha a captura.
// --morrer N: morre N vezes seguidas (atirando um pouco em cada vida) e falha se algo se acumula a
// cada morte (objetos na cena, geometrias, texturas, efeitos, elementos da página), se um programa de
// desenho novo aparece no meio do jogo, se o jogador não renasce ou se o jogo para de desenhar.
// Usa ?teste=1 (o jogo expõe window.__teste só com ele).
// --navegador firefox: usa o Firefox do Playwright ("npx playwright install firefox") em vez do Chromium.
// --modo-dev: abre o jogo pelo Vite de desenvolvimento (como no npm run dev), com cada arquivo carregado
// separado, em vez do jogo montado pelo build. Pega arquivo que não carrega só no modo dev.
// --webgpu: liga o WebGPU no Chromium sem janela (sem esta opção ele não tem WebGPU e o jogo usa a
// reserva WebGL2, como no CI). Em Windows usa a placa de vídeo de verdade (ANGLE D3D11).
// --sem-webgl: abre o navegador sem placa de vídeo (WebGL) e confere que aparece o aviso na tela
// ("O navegador não deixou o jogo usar a placa de vídeo"), e não uma tela preta.
// --bloquear-arquivo CAMINHO: finge um bloqueador de anúncios barrando esse arquivo (ex.:
// shared/combat/playerBox.js; use com --modo-dev) e confere que o aviso falando do bloqueador aparece em até 3 s.
// Sempre: falha se o jogo não ficar pronto (window.__READY) ou se o desenho do jogo sair todo preto.
// Por padrão, clica no jogo antes da foto (como uma pessoa: a tela "Clique para jogar" some).
// Com --sem-clique, fotografa a tela inicial. --tecla aperta uma tecla antes da foto (pode repetir),
// ex.: --tecla F4 abre o painel de ajuste (com ?ajuste=1).
// --segurar TECLA: segura a tecla apertada durante a foto (pode repetir), ex.: --segurar Tab mostra o
// placar (F3-07; com ?fantasma=1, um placar de exemplo sem servidor).
// --conferir-texto TEXTO: falha se este texto não estiver visível na tela na hora da foto (pode repetir).
// --conferir-aura: falha se nenhuma aura de luz negra (F4-01) estiver aparecendo na hora da foto (ex.: com
// ?fantasma=1, o jogador falso rápido). Usa ?teste=1.
// --conferir-uv: põe o jogador correndo rápido na frente da escada de Tinta UV do treino, volta a 6 m
// dela parado e falha se nenhum bloco de Tinta UV aceso (F4-02) estiver aparecendo na hora da foto. Sem
// ?mapa= no endereço, usa ?mapa=treino&spawn=11 sozinho. Usa ?teste=1.
// --conferir-aviso-uv: acende todos os blocos de Tinta UV presos no último segundo, na parte fraca do
// piscar (F4-04), e falha se nenhum bloco aparecer fraco na hora da foto (ex.: ?mapa=treino&spawn=11).
// Usa ?teste=1.
// --conferir-bonus-uv: põe o jogador correndo rápido na frente da escada de Tinta UV do treino com a
// Carga pela metade e falha se a Carga não subir com o aviso "+N Carga" (F4-06). Use com
// ?mapa=treino&spawn=11. Usa ?teste=1.
// --conferir-rastro: faz o jogador correr rápido de lado na frente de onde nasceu (Sandbox, 6 m à
// frente), volta para o nascimento olhando para o caminho e falha se o rastro de pichação (F4-05) não
// aparecer com marcas na hora da foto. Use sem ?mapa= (Sandbox). Usa ?teste=1.
// --conferir-acender-uv: congela o acender da Tinta UV (F5-06) no meio, põe o jogador correndo na
// frente da escada de Tinta UV do treino até um bloco acender e falha se nenhum bloco aparecer
// acendendo a partir do ponto de contato. Sem ?mapa= no endereço, usa ?mapa=treino&spawn=11 sozinho.
// Usa ?teste=1.
// --conferir-tiro: atira três rajadas do Rifle no chão e na parede à frente do nascimento do Sandbox com
// os efeitos parados no meio da vida e falha se o rastro de tinta, as faíscas ou as marcas de impacto
// (F5-07) não aparecerem na hora da foto. Use sem ?mapa= (Sandbox). Usa ?teste=1.
// --conferir-velocidade: segura o jogador a 28 m/s (F5-09) e falha se as linhas de velocidade não
// aparecerem ou o campo de visão não abrir. Com ?reduzir-efeitos=1 no endereço, confere o contrário:
// sem linhas e com o campo de visão parado. Usa ?teste=1.
// 1. Faz o build. 2. Sobe o vite preview numa porta livre.
// 3. Abre a página em 1280x720 e espera window.__READY === true (até 30 s). No desenho por software o
//    jogo fica pronto antes das armas .glb; depois espera window.__ARMAS_PRONTAS (até 90 s, à parte).
// 4. Salva a imagem em artifacts/ e encerra tudo.
// Sai com código 1 se a página tiver erro no console ou exceção.
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, preview, createServer } from 'vite';
import { chromium, firefox } from 'playwright';
import { HEALTH, UV, CHARGE } from '../shared/constants.js';
import { UV_LIT_FX } from '../src/config/uvPaint.js';
import { TREINO_UV } from '../shared/maps/treino.js';
import { withDefaultParams } from './shotDefaults.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// F5-10: sem placa de vídeo (CI) o WebGPURenderer cai na reserva WebGL2 por software e monta os
// programas de desenho em JavaScript ao abrir: leva mais que os 10 s de antes. Com placa de vídeo abre
// em 1 a 4 s (WebGPU em 1,5 s).
const READY_TIMEOUT_MS = 30_000;
const WEAPONS_TIMEOUT_MS = 90_000; // armas .glb terminando de carregar depois do __READY (desenho por software)
const BLOCKED_WARNING_MS = 3000; // arquivo barrado: o aviso precisa sair bem antes do prazo genérico do index.html
const VIEWPORT = { width: 1280, height: 720 };
const FIRE_SETTLE_MS = 1500; // depois de cada tiro: a lata voa, explode e a explosão some
const CLICK_SETTLE_MS = 400; // depois do clique, tempo para a tela inicial sumir e a imagem assentar
// --morrer: espera pelo estado do jogo (morte contada, jogador vivo de novo), não por tempo fixo.
// O prazo só serve para não ficar preso: no desenho por software (CI) o jogo faz menos de 1 quadro
// por segundo e o relógio do jogo anda bem mais devagar que o da parede.
const DEATH_COUNT_TIMEOUT_MS = 10_000; // com placa de vídeo: até o jogo contar a morte
const DEATH_COUNT_TIMEOUT_SOFTWARE_MS = 60_000; // desenho por software
const RESPAWN_TIMEOUT_MS = Math.ceil(HEALTH.RESPAWN_DELAY * 1000) + 10_000; // com placa: até renascer
const RESPAWN_TIMEOUT_SOFTWARE_MS = 180_000; // desenho por software
const RESPAWN_SETTLE_FRAMES = 3; // quadros do jogo depois de renascer, para as contagens assentarem

function parseArgs(argv) {
  const opts = { urlParams: '', out: 'shot.png', click: true, keys: [], hold: [], texts: [], fireAll: false, deaths: 0, noWebgl: false, browser: 'chromium', dev: false, block: '', webgpu: false, aura: false, uv: false, uvWarn: false, paintTrail: false, uvReveal: false, speedFx: false, shotFx: false };
  for (let i = 0; i < argv.length; i++) {
    const [key, inline] = argv[i].split(/=(.*)/s);
    const value = () => (inline !== undefined ? inline : argv[++i]);
    if (key === '--url-params') opts.urlParams = value() ?? '';
    else if (key === '--out') opts.out = value() ?? opts.out;
    else if (key === '--sem-clique') opts.click = false;
    else if (key === '--tecla') opts.keys.push(value());
    else if (key === '--segurar') opts.hold.push(value());
    else if (key === '--conferir-texto') opts.texts.push(value());
    else if (key === '--atirar-todas') opts.fireAll = true;
    else if (key === '--conferir-aura') opts.aura = true;
    else if (key === '--conferir-uv') opts.uv = true;
    else if (key === '--conferir-aviso-uv') opts.uvWarn = true;
    else if (key === '--conferir-bonus-uv') opts.uvBonus = true;
    else if (key === '--conferir-rastro') opts.paintTrail = true;
    else if (key === '--conferir-acender-uv') opts.uvReveal = true;
    else if (key === '--conferir-velocidade') opts.speedFx = true;
    else if (key === '--conferir-tiro') opts.shotFx = true;
    else if (key === '--sem-webgl') opts.noWebgl = true;
    else if (key === '--webgpu') opts.webgpu = true;
    else if (key === '--modo-dev') opts.dev = true;
    else if (key === '--bloquear-arquivo') opts.block = value() ?? '';
    else if (key === '--navegador') {
      opts.browser = value();
      if (!['chromium', 'firefox'].includes(opts.browser)) throw new Error('--navegador precisa ser chromium ou firefox');
    }
    else if (key === '--morrer') {
      opts.deaths = Number(value());
      if (!Number.isInteger(opts.deaths) || opts.deaths < 2) throw new Error('--morrer precisa de um número inteiro a partir de 2');
    }
    else throw new Error(`Opção desconhecida: ${argv[i]}`);
  }
  if (opts.urlParams && !opts.urlParams.startsWith('?')) opts.urlParams = `?${opts.urlParams}`;
  opts.urlParams = withDefaultParams(opts.urlParams, opts);
  const isCiMechanicalCheck = opts.deaths || opts.uvBonus || opts.uv || opts.uvWarn || opts.uvReveal;
  if (process.env.CI && isCiMechanicalCheck && !/[?&]qualidade=/.test(opts.urlParams)) {
    opts.urlParams = opts.urlParams ? `${opts.urlParams}&qualidade=baixa` : '?qualidade=baixa';
  }
  if ((opts.deaths || opts.aura || opts.uv || opts.uvWarn || opts.uvBonus || opts.paintTrail || opts.uvReveal || opts.speedFx || opts.shotFx) && !/[?&]teste=1/.test(opts.urlParams)) opts.urlParams = opts.urlParams ? `${opts.urlParams}&teste=1` : '?teste=1';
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

/** Opções do Chromium para ter WebGPU sem janela (F5-10). */
function webgpuArgs(platform = process.platform) {
  return platform === 'win32' ? ['--enable-unsafe-webgpu', '--use-angle=d3d11', '--disable-dawn-features=use_dxc'] : ['--enable-unsafe-webgpu'];
}

async function launchBrowser(args = [], engine = 'chromium') {
  if (engine === 'firefox') {
    // Sem placa de vídeo no Firefox: desliga o WebGL pelas preferências.
    // F5-10: sem WebGPU também (o jogo tentaria o WebGPU antes da reserva WebGL2).
    const firefoxUserPrefs = args.length ? { 'webgl.disabled': true, 'dom.webgpu.enabled': false } : {};
    return firefox.launch({ headless: true, firefoxUserPrefs });
  }
  // Primeiro o Chromium do Playwright; se não estiver instalado, Chrome ou Edge do computador.
  const attempts = [{}, { channel: 'chrome' }, { channel: 'msedge' }];
  const failures = [];
  for (const extra of attempts) {
    try {
      return await chromium.launch({ headless: true, args, ...extra });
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
  const software = await page.evaluate(() => window.__SOFTWARE === true).catch(() => false);
  const countTimeout = software ? DEATH_COUNT_TIMEOUT_SOFTWARE_MS : DEATH_COUNT_TIMEOUT_MS;
  const respawnTimeout = software ? RESPAWN_TIMEOUT_SOFTWARE_MS : RESPAWN_TIMEOUT_MS;
  const waitState = (fn, arg, timeout) =>
    page.waitForFunction(fn, arg, { timeout, polling: 100 }).then(() => true, () => false);
  let ref = null;
  for (let k = 1; k <= n; k++) {
    // Atira um pouco nesta vida (traços e marcador), como numa partida.
    await page.mouse.down();
    await page.waitForTimeout(150);
    await page.mouse.up();
    const t0 = Date.now();
    await page.evaluate(() => window.__teste.kill());
    // 1. Espera o jogo contar esta morte (não segue adiante antes).
    const counted = await waitState((k) => (window.__teste?.stats()?.deaths ?? 0) >= k, k, countTimeout);
    const tCount = Date.now() - t0;
    // 2. Espera o jogador estar vivo de novo, pelo estado do jogo (não por tempo fixo de relógio).
    const alive = counted && (await waitState((k) => { const t = window.__teste?.stats(); return t && !t.dead && t.deaths >= k; }, k, respawnTimeout));
    const tAlive = Date.now() - t0;
    // 3. Alguns quadros do jogo depois de renascer, para as contagens assentarem.
    if (alive) {
      const f0 = await page.evaluate(() => window.__FRAMES ?? 0);
      await waitState(({ f0, m }) => (window.__FRAMES ?? 0) >= f0 + m, { f0, m: RESPAWN_SETTLE_FRAMES }, respawnTimeout);
    }
    const s = await stats();
    console.log(`Morte ${k}: contada em ${(tCount / 1000).toFixed(1)} s, ${alive ? `renasceu em ${(tAlive / 1000).toFixed(1)} s` : 'não renasceu no prazo'} (quadro ${s.frames}${software ? ', desenho por software' : ''})`);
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

/**
 * Tela preta: fotografa um quadrado do meio do desenho do jogo (com o resto da página escondido por
 * um instante, para o texto da tela não contar) e falha se tudo estiver apagado ou se não houver
 * desenho. F5-10: funciona com WebGPU e com a reserva WebGL2 (a foto vem da tela, não do WebGL).
 */
async function checkNotBlack(page) {
  const size = 64;
  const ok = await page.evaluate(() => {
    const c = document.getElementById('game');
    if (!c || c.width === 0 || !window.__RENDERIZADOR) return false;
    for (const el of document.body.children) {
      if (el === c) continue;
      el.dataset.shotHidden = el.style.visibility || '-';
      el.style.visibility = 'hidden';
    }
    return true;
  });
  if (!ok) return ['tela preta: o jogo não tem desenho (sem canvas ou sem WebGPU/WebGL2)'];
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const png = await page.screenshot({ clip: { x: (VIEWPORT.width - size) / 2, y: (VIEWPORT.height - size) / 2, width: size, height: size } });
  const lit = await page.evaluate(async ({ b64, size }) => {
    for (const el of document.body.children) {
      if (el.dataset.shotHidden === undefined) continue;
      el.style.visibility = el.dataset.shotHidden === '-' ? '' : el.dataset.shotHidden;
      delete el.dataset.shotHidden;
    }
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const buf = ctx.getImageData(0, 0, size, size).data;
    let n = 0;
    for (let i = 0; i < buf.length; i += 4) if (buf[i] + buf[i + 1] + buf[i + 2] > 30) n++;
    return n;
  }, { b64: png.toString('base64'), size });
  if (lit === 0) return ['tela preta: o meio do desenho do jogo saiu todo preto'];
  return [];
}

/** Sem WebGL o jogo precisa mostrar o aviso (e não ficar preto). */
async function checkNoWebglWarning(page) {
  // Espera o aviso da placa de vídeo (o aviso genérico do index.html pode aparecer antes numa máquina lenta).
  try {
    await page.waitForFunction(
      () => /placa de vídeo/.test(document.getElementById('erro-ao-abrir')?.innerText ?? ''),
      null,
      { timeout: READY_TIMEOUT_MS },
    );
    return [];
  } catch {
    const text = await page.locator('#erro-ao-abrir').innerText().catch(() => '');
    if (!text) return ['sem WebGL a tela ficou preta: o aviso de erro ao abrir não apareceu'];
    return [`o aviso sem WebGL não fala da placa de vídeo: "${text.slice(0, 120)}"`];
  }
}

/** Arquivo barrado (como um bloqueador de anúncios faz): o aviso sai logo e fala do bloqueador. */
async function checkBlockedWarning(page) {
  try {
    await page.waitForFunction(
      () => /bloqueador de anúncios/.test(document.getElementById('erro-ao-abrir')?.innerText ?? ''),
      null,
      { timeout: BLOCKED_WARNING_MS },
    );
    return [];
  } catch {
    return [`com um arquivo barrado, o aviso falando do bloqueador não apareceu em ${BLOCKED_WARNING_MS / 1000} s`];
  }
}

/**
 * F5-07: efeitos de tiro parados em SHOT_FX_HOLD da vida; três rajadas do Rifle em mira diferentes
 * (chão perto, chão mais longe e a parede do fundo) e confere rastros, faíscas e marcas na tela.
 */
const SHOT_FX_HOLD = 0.3;
const SHOT_FX_AIMS = [
  { yaw: 0.25, pitch: -0.45 },
  { yaw: -0.2, pitch: -0.3 },
  { yaw: 0.05, pitch: 0.02 },
];
async function checkShotFx(page) {
  const ok = await page.evaluate((hold) => {
    const t = window.__teste;
    if (!t?.shotFxHold || !t.aim || !t.shotFx) return false;
    t.shotFxHold(hold);
    return true;
  }, SHOT_FX_HOLD);
  if (!ok) return ['window.__teste.shotFx não existe (o jogo não abriu com ?teste=1)'];
  await page.keyboard.press('Digit1'); // Rifle
  await page.waitForTimeout(CLICK_SETTLE_MS);
  for (const a of SHOT_FX_AIMS) {
    await page.evaluate(({ yaw, pitch }) => window.__teste.aim(yaw, pitch), a);
    await page.waitForTimeout(50);
    await page.mouse.down();
    await page.waitForTimeout(60);
    await page.mouse.up();
    await page.waitForTimeout(450); // a rajada inteira sai antes da próxima mira
  }
  await page.evaluate((a) => window.__teste.aim(a.yaw, a.pitch), { yaw: 0, pitch: -0.25 });
  await page.waitForTimeout(200);
  const r = await page.evaluate(() => window.__teste.shotFx());
  console.log(`Efeitos de tiro na tela: ${JSON.stringify(r)}`);
  const errors = [];
  if (!(r.tracers >= 1)) errors.push('nenhum rastro de tinta apareceu depois dos tiros');
  if (!(r.sparks >= 1)) errors.push('nenhuma faísca apareceu depois dos tiros');
  if (!(r.decals >= 1)) errors.push('nenhuma marca de impacto apareceu depois dos tiros');
  return errors;
}

/** Jogo normal: espera ficar pronto, confere tela preta, clica, teclas, tiros, mortes e a foto. */
async function playAndShoot(page, opts, errors) {
  try {
    await page.waitForFunction(() => window.__READY === true, null, { timeout: READY_TIMEOUT_MS });
  } catch {
    errors.push(`o jogo não ficou pronto em ${READY_TIMEOUT_MS / 1000} s (window.__READY): tela preta ou travada ao abrir`);
  }
  // As fotos, os tiros e as contagens de --morrer precisam das armas .glb já montadas.
  try {
    await page.waitForFunction(() => window.__ARMAS_PRONTAS !== false, null, { timeout: WEAPONS_TIMEOUT_MS });
  } catch {
    errors.push(`as armas .glb não terminaram de carregar em ${WEAPONS_TIMEOUT_MS / 1000} s (window.__ARMAS_PRONTAS)`);
  }
  // Aguarda o envio inicial das texturas WebP para a GPU antes de tirar foto ou medir a linha de base de --morrer.
  await page.waitForFunction(() => !(window.__artPending > 0), null, { timeout: 5000 }).catch(() => {});
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))).catch(() => {});
  console.log(`Desenho: ${await page.evaluate(() => window.__RENDERIZADOR ?? '?')}`);
  errors.push(...(await checkNotBlack(page)));
  if (!(await page.locator('text=Clique para jogar').isVisible().catch(() => false))) {
    errors.push('a tela inicial ("Clique para jogar") não apareceu');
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
  for (const k of opts.hold) await page.keyboard.down(k);
  if (opts.hold.length) await page.waitForTimeout(CLICK_SETTLE_MS);
  for (const t of opts.texts) {
    if (!(await page.getByText(t, { exact: false }).first().isVisible().catch(() => false))) errors.push(`o texto "${t}" não apareceu na tela`);
  }
  if (opts.aura) {
    const n = await page.evaluate(() => window.__teste?.auras?.() ?? null);
    if (n === null) errors.push('window.__teste.auras não existe (o jogo não abriu com ?teste=1)');
    else if (n < 1) errors.push('nenhuma aura de luz negra apareceu na tela');
    else console.log(`Auras de luz negra na tela: ${n}`);
  }
  if (opts.uv) {
    // O nascimento 11 fica a 20 m da escada (para dar tempo de pegar velocidade): o jogador passa
    // correndo a 22 m/s (acima da aura) na frente da escada e volta a 6 m dela, parado, para a foto.
    const n = await page.evaluate(async ({ x, z }) => {
      const t = window.__teste;
      if (!t?.place || !t.uvLit) return null;
      const t0 = performance.now();
      while (t.uvLit() < 1 && performance.now() - t0 < 2000) {
        t.place({ x, y: 0, z: z + 1 }, { x: 0, y: 0, z: -22 });
        await new Promise((ok) => setTimeout(ok, 16));
      }
      t.place({ x, y: 0, z: z + 6 }, { x: 0, y: 0, z: 0 });
      await new Promise((ok) => setTimeout(ok, 300));
      return t.uvLit();
    }, { x: TREINO_UV.x, z: TREINO_UV.stairs.z0 });
    if (n === null) errors.push('window.__teste.uvLit não existe (o jogo não abriu com ?teste=1)');
    else if (n < 1) errors.push('nenhum bloco de Tinta UV aceso apareceu na tela');
    else console.log(`Blocos de Tinta UV acesos na tela: ${n}`);
  }
  if (opts.uvWarn) {
    // Meio da primeira parte fraca do piscar: 1/4 de piscada depois do começo do aviso.
    const hold = UV.UV_WARN_TIME - 0.25 / UV.UV_WARN_BLINK_RATE;
    const ok = await page.evaluate((t) => {
      if (!window.__teste?.uvHold) return false;
      window.__teste.uvHold(t);
      return true;
    }, hold);
    if (!ok) errors.push('window.__teste.uvHold não existe (o jogo não abriu com ?teste=1)');
    else {
      await page.waitForTimeout(CLICK_SETTLE_MS);
      const n = await page.evaluate(() => window.__teste.uvDim());
      if (!(n >= 1)) errors.push('nenhum bloco de Tinta UV apareceu na parte fraca do piscar');
      else console.log(`Blocos de Tinta UV piscando (parte fraca) na tela: ${n}`);
    }
  }
  if (opts.uvBonus) {
    // Corre a 22 m/s (acima da aura) na frente da escada de Tinta UV, com a Carga pela metade.
    const r = await page.evaluate(async ({ x, z, half }) => {
      const t = window.__teste;
      if (!t?.place || !t.setCharge) return null;
      t.setCharge(half);
      const before = t.charge();
      // Até o aviso aparecer (ou 2 s): a foto sai com o aviso na tela.
      const t0 = performance.now();
      while (!t.chargeNote() && performance.now() - t0 < 2000) {
        t.place({ x, y: 0, z: z + 1 }, { x: 0, y: 0, z: -22 });
        await new Promise((ok) => setTimeout(ok, 16));
      }
      return { before, after: t.charge(), note: t.chargeNote() };
    }, { x: TREINO_UV.x, z: TREINO_UV.stairs.z0, half: CHARGE.CHARGE_MAX / 2 });
    if (r === null) errors.push('window.__teste.place não existe (o jogo não abriu com ?teste=1)');
    else if (!(r.after > r.before + UV.CHARGE_UV_BONUS - 1e-6)) errors.push(`a Carga não recebeu o bônus da Tinta UV (${r.before} para ${r.after})`);
    else if (!/^\+\d+ Carga$/.test(r.note)) errors.push(`o aviso "+N Carga" não apareceu (texto: "${r.note}", Carga ${r.before} para ${r.after})`);
    else console.log(`Bônus de Carga da Tinta UV: ${r.before.toFixed(1)} para ${r.after.toFixed(1)}, aviso "${r.note}"`);
  }
  if (opts.paintTrail) {
    // Corre a 25 m/s (acima de UV.TRAIL_MIN_SPEED, com folga para o atrito do chão) de lado, 6 m à frente do nascimento do Sandbox
    // (x de -3 a 10, z = 14, chão livre), e volta para o nascimento parado, olhando para o caminho.
    // A velocidade fica presa a cada passo da física (holdVel): numa máquina lenta (CI) o jogo anda
    // menos passos por segundo, mas o caminho e as marcas saem iguais.
    const r = await page.evaluate(async ({ speed }) => {
      const t = window.__teste;
      if (!t?.place || !t.trailMarks || !t.holdVel) return null;
      const home = t.where();
      const vel = { x: speed, y: 0, z: 0 };
      t.place({ x: -3, y: 0, z: 14 }, vel);
      t.holdVel(vel);
      const t0 = performance.now();
      while (t.where().x < 10 && performance.now() - t0 < 20000) await new Promise((ok) => setTimeout(ok, 16));
      t.holdVel(null);
      t.place(home, { x: 0, y: 0, z: 0 });
      await new Promise((ok) => setTimeout(ok, 300));
      return t.trailMarks();
    }, { speed: 25 });
    if (r === null) errors.push('window.__teste.trailMarks não existe (o jogo não abriu com ?teste=1)');
    else if (!(r >= 5)) errors.push(`o rastro de pichação não apareceu (${r} marca(s) na tela depois de correr 13 m a 25 m/s)`);
    else console.log(`Marcas do rastro de pichação na tela: ${r}`);
  }
  if (opts.uvReveal) {
    // Acender congelado em 15% do tempo; o jogador corre a 30 m/s a 4 m da escada de Tinta UV até um
    // bloco acender e então fica parado ali (a aura some, o bloco fica aceso por UV_ACTIVE_TIME).
    const r = await page.evaluate(async ({ x, z, age }) => {
      const t = window.__teste;
      if (!t?.place || !t.uvRevealHold || !t.uvRevealing) return null;
      t.uvRevealHold(age);
      const t0 = performance.now();
      while (t.uvLit() < 1 && performance.now() - t0 < 3000) {
        t.place({ x, y: 0, z: z + 4 }, { x: 0, y: 0, z: -30 });
        await new Promise((ok) => setTimeout(ok, 16));
      }
      t.place({ x, y: 0, z: z + 4 }, { x: 0, y: 0, z: 0 });
      await new Promise((ok) => setTimeout(ok, 300));
      return { lit: t.uvLit(), revealing: t.uvRevealing() };
    }, { x: TREINO_UV.x, z: TREINO_UV.stairs.z0, age: UV_LIT_FX.REVEAL_TIME * 0.15 });
    if (r === null) errors.push('window.__teste.uvRevealHold não existe (o jogo não abriu com ?teste=1)');
    else if (!(r.revealing >= 1)) errors.push(`nenhum bloco de Tinta UV apareceu acendendo (${r.lit} aceso(s), ${r.revealing} acendendo)`);
    else console.log(`Tinta UV acendendo a partir do ponto de contato: ${r.revealing} bloco(s) de ${r.lit} aceso(s)`);
  }
  if (opts.speedFx) {
    // Segura o jogador no mesmo lugar com velocidade de 28 m/s (sem bater em parede, igual em máquina lenta).
    const ok = await page.evaluate(() => {
      const t = window.__teste;
      if (!t?.place || !t.camera || !t.holdVel) return false;
      const home = t.where();
      const vel = { x: 0, y: 0, z: -28 };
      t.holdVel(vel); // a cada passo da física, antes do atrito
      window.__speedHold = setInterval(() => t.place(home, vel), 8);
      return true;
    });
    if (!ok) errors.push('window.__teste.camera não existe (o jogo não abriu com ?teste=1)');
    else {
      await page.waitForTimeout(1500);
      const c = await page.evaluate(() => window.__teste.camera());
      console.log(`Câmera em alta velocidade: ${JSON.stringify(c)}`);
      if (c.reduced) {
        if (c.lines !== 0 || c.linesVisible) errors.push(`efeitos reduzidos, mas as linhas de velocidade apareceram (${c.lines})`);
        if (Math.abs(c.fov - c.fovBase) > 0.01) errors.push(`efeitos reduzidos, mas o campo de visão abriu (${c.fov} com base ${c.fovBase})`);
        if (c.roll !== 0) errors.push(`efeitos reduzidos, mas a câmera inclinou (${c.roll})`);
      } else {
        if (!(c.lines > 0.5) || !c.linesVisible) errors.push(`as linhas de velocidade não apareceram a ${c.speed.toFixed(1)} m/s (força ${c.lines})`);
        if (!(c.fov > c.fovBase + 10)) errors.push(`o campo de visão não abriu em alta velocidade (${c.fov} com base ${c.fovBase})`);
      }
    }
  }
  if (opts.shotFx) errors.push(...(await checkShotFx(page)));
  fs.mkdirSync(path.dirname(opts.out), { recursive: true });
  await page.screenshot({ path: opts.out });
  console.log(`Captura salva em ${path.relative(ROOT, opts.out)}`);
  for (const k of opts.hold) await page.keyboard.up(k);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const errors = [];
  let server;
  let browser;

  try {
    const port = await freePort();
    if (opts.dev) {
      // Como no npm run dev: o Vite entrega cada arquivo de src/ e shared/ separado.
      server = await createServer({ root: ROOT, logLevel: 'warn', server: { host: '127.0.0.1', port, strictPort: true, open: false, hmr: false } });
      await server.listen();
    } else {
      console.log('Fazendo o build...');
      await build({ root: ROOT, logLevel: 'warn' });
      server = await preview({
        root: ROOT,
        logLevel: 'warn',
        preview: { host: '127.0.0.1', port, strictPort: true, open: false },
      });
    }
    const url = `http://127.0.0.1:${port}/${opts.urlParams}`;
    console.log(`Abrindo ${url}`);

    browser = await launchBrowser(opts.noWebgl ? ['--disable-webgl', '--disable-3d-apis'] : opts.webgpu ? webgpuArgs() : [], opts.browser);
    console.log(`Navegador: ${opts.browser}${opts.dev ? ' (modo dev)' : ''}`);
    const page = await browser.newPage({ viewport: VIEWPORT });
    const expectFailure = opts.noWebgl || Boolean(opts.block);
    if (opts.block) {
      const name = opts.block.replace(/^\/+/, '');
      await page.route((u) => new URL(u).pathname.replace(/^\/+/, '') === name, (route) => route.abort('blockedbyclient'));
    }
    page.on('console', (msg) => {
      // Sem placa de vídeo o erro do WebGL é o esperado; o que importa é o aviso na tela.
      if (msg.type() === 'error' && !expectFailure) errors.push(`console: ${msg.text()}`);
    });
    page.on('pageerror', (err) => {
      if (!expectFailure) errors.push(`exceção: ${err.message}`);
    });

    await page.goto(url, { waitUntil: 'load' });
    if (opts.block || opts.noWebgl) {
      errors.push(...(await (opts.block ? checkBlockedWarning(page) : checkNoWebglWarning(page))));
      fs.mkdirSync(path.dirname(opts.out), { recursive: true });
      await page.screenshot({ path: opts.out });
      console.log(`Captura salva em ${path.relative(ROOT, opts.out)}`);
    } else {
      await playAndShoot(page, opts, errors);
    }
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
