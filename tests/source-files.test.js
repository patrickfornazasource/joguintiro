// Arquivos do jogo que o navegador carrega um por um no modo de desenvolvimento (npm run dev):
// 1. todo import aponta para um arquivo que existe, com as mesmas maiúsculas e minúsculas;
// 2. nenhum nome de arquivo, pasta, rota ou evento cai nas listas de bloqueadores de anúncio e rastreadores (uBlock
//    Origin, AdBlock, Brave etc.). Um arquivo bloqueado não carrega e o jogo fica com a tela preta
//    (aconteceu com shared/combat/hitbox.js, bloqueado pela regra "/hitbox.js" da lista EasyPrivacy).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Todos os .js de src/ e shared/ (caminhos relativos à raiz, com "/"). */
function sourceFiles() {
  const out = [];
  const walk = (dir) => {
    for (const f of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = `${dir}/${f.name}`;
      if (f.isDirectory()) walk(rel);
      else if (f.name.endsWith('.js')) out.push(rel);
    }
  };
  walk('src');
  walk('shared');
  return out;
}

/** Imports relativos de um arquivo (import ... from './x.js', export ... from, import('./x.js')). */
export function relativeImports(code) {
  const specs = [];
  const re = /(?:import|export)\s[^'"]*?from\s*['"](\.{1,2}\/[^'"]+)['"]|import\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)|^\s*import\s*['"](\.{1,2}\/[^'"]+)['"]/gm;
  for (const m of code.matchAll(re)) specs.push(m[1] ?? m[2] ?? m[3]);
  return specs;
}

/** O arquivo existe com exatamente este nome em cada pasta do caminho (Windows não liga para maiúsculas; Linux e o navegador ligam). */
function existsExact(relPath) {
  let dir = ROOT;
  for (const part of relPath.split('/')) {
    if (!fs.existsSync(dir) || !fs.readdirSync(dir).includes(part)) return false;
    dir = path.join(dir, part);
  }
  return true;
}

/**
 * LISTA DE TERMOS PROIBIDOS EM NOMES (consulte antes de criar arquivo, pasta, rota ou evento).
 * Bloqueadores de anúncio (uBlock Origin, AdBlock, Brave, listas EasyList e EasyPrivacy) barram
 * endereços com esses termos. Se o termo aparece no nome, troque o nome.
 * - LONG_TERMS: barrados em qualquer parte do nome ("myTracker.js", "ad-banner/").
 * - SHORT_TERMS: curtos demais para procurar dentro de palavras ("load" tem "ad"), então só
 *   contam como palavra inteira do nome ("ad.js", "ads/", "gtm-loader.js", "showAd.js").
 * - BLOCKED_NAMES: nomes exatos copiados das listas.
 */
export const LONG_TERMS = [
  'advert', 'banner', 'track', 'analytic', 'pixel', 'beacon', 'sponsor', 'popup', 'stats',
  'telemetry', 'metrics', 'promo', 'affiliate', 'widget', 'hitbox', 'pagead', 'adserv', 'counter',
];
export const SHORT_TERMS = ['ad', 'ads', 'gtm'];
const BLOCKED_NAMES = ['hitbox.js', 'beacon.js', 'cnt.js', 'tracker.js', 'tracking.js', 'analytics.js', 'pixel.js', 'stats.js', 'counter.js'];

/** Palavras de um nome: separa por camelCase, hífen, sublinhado, ponto e números. */
function words(name) {
  return name.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z]+/).filter(Boolean);
}

/** Termo proibido que aparece no nome (arquivo, pasta, rota ou evento), ou null. */
export function blockedTerm(name) {
  const low = name.toLowerCase();
  if (BLOCKED_NAMES.includes(low)) return low;
  const long = LONG_TERMS.find((t) => low.includes(t));
  if (long) return long;
  return SHORT_TERMS.find((t) => words(name).includes(t)) ?? null;
}

/** Arquivos e pastas que o jogo ou o servidor servem: src/, shared/, server/, public/ e index.html. */
function servedPaths() {
  const out = ['index.html'];
  const walk = (dir) => {
    if (!fs.existsSync(path.join(ROOT, dir))) return;
    out.push(dir);
    for (const f of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = `${dir}/${f.name}`;
      if (f.isDirectory()) walk(rel);
      else out.push(rel);
    }
  };
  for (const d of ['src', 'shared', 'server', 'public']) walk(d);
  return out;
}

test('os imports de src/ e shared/ apontam para arquivos que existem, com as mesmas maiúsculas', () => {
  const missing = [];
  for (const file of sourceFiles()) {
    const code = fs.readFileSync(path.join(ROOT, file), 'utf8');
    for (const spec of relativeImports(code)) {
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), spec));
      if (!existsExact(target)) missing.push(`${file} importa "${spec}" (${target} não existe com esse nome)`);
    }
  }
  assert.deepEqual(missing, []);
});

test('o leitor de imports acha as três formas', () => {
  const code = "import a from './a.js';\nexport { b } from '../b.js';\nconst c = import('./c.js');\nimport './d.js';\nimport * as T from 'three';";
  assert.deepEqual(relativeImports(code), ['./a.js', '../b.js', './c.js', './d.js']);
});

test('nenhum arquivo ou pasta do jogo e do servidor tem termo que bloqueador de anúncio barra', () => {
  const bad = [];
  for (const rel of servedPaths()) {
    for (const part of rel.split('/')) {
      const t = blockedTerm(part);
      if (t) bad.push(`${rel} (termo "${t}")`);
    }
  }
  assert.deepEqual([...new Set(bad)], [], 'troque o nome: com bloqueador o navegador não carrega o arquivo e a tela fica preta');
});

test('nenhuma rota do servidor nem evento de rede tem termo que bloqueador de anúncio barra', async () => {
  const app = fs.readFileSync(path.join(ROOT, 'server/app.js'), 'utf8');
  const routes = [...app.matchAll(/pathname\s*[!=]==\s*'([^']+)'/g)].map((m) => m[1]);
  assert.ok(routes.includes('/salas') && routes.includes('/ws'), 'o leitor de rotas achou as rotas');
  const { MSG } = await import('../shared/net/protocol.js');
  const names = [...routes.flatMap((r) => r.split('/').filter(Boolean)), ...Object.values(MSG)];
  assert.deepEqual(names.filter((n) => blockedTerm(n)), []);
});

test('a conferência de nomes pega o caso que deu tela preta e não pega nomes normais', () => {
  for (const bad of ['hitbox.js', 'hitBox.js', 'adTracker.js', 'ads', 'ad.js', 'showAd.js', 'gtm-loader.js', 'banner.css', 'popupMenu.js', 'stats.js', 'telemetry', 'pagead2.js', 'widgets', 'promoCodes.js']) {
    assert.ok(blockedTerm(bad), `devia barrar ${bad}`);
  }
  for (const ok of ['playerBox.js', 'tracers.js', 'loop.js', 'headless.js', 'damageNumbers.js', 'loader.js', 'startScreen.js', 'salas', 'ws']) {
    assert.equal(blockedTerm(ok), null, `não devia barrar ${ok}`);
  }
});
