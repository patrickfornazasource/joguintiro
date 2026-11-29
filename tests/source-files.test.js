// Arquivos do jogo que o navegador carrega um por um no modo de desenvolvimento (npm run dev):
// 1. todo import aponta para um arquivo que existe, com as mesmas maiúsculas e minúsculas;
// 2. nenhum nome de arquivo cai nas listas de bloqueadores de anúncio e rastreadores (uBlock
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
 * Regras de caminho das listas públicas de bloqueio (EasyPrivacy e EasyList) que pegam nomes que
 * um jogo usaria. Copiadas das listas; a última linha pega palavras que elas bloqueiam em muitas formas.
 */
const BLOCKED_NAMES = ['hitbox.js', 'beacon.js', 'cnt.js', 'tracker.js', 'tracking.js', 'analytics.js', 'pixel.js', 'stats.js', 'counter.js'];
const BLOCKED_WORDS = /(hitbox|beacon|analytic|track(?!s)|pixel|stats?\b|counter|adserv|advert|banner)/i;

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

test('nenhum arquivo do jogo tem nome que bloqueador de anúncio bloqueia', () => {
  const bad = sourceFiles().filter((f) => {
    const name = path.posix.basename(f);
    return BLOCKED_NAMES.includes(name.toLowerCase()) || BLOCKED_WORDS.test(name);
  });
  assert.deepEqual(bad, [], 'troque o nome: no modo dev o navegador com bloqueador não carrega o arquivo e a tela fica preta');
});

test('a conferência de nomes pega o caso que deu tela preta', () => {
  assert.ok(BLOCKED_NAMES.includes('hitbox.js'));
  assert.ok(BLOCKED_WORDS.test('hitbox.js'));
  assert.ok(!BLOCKED_WORDS.test('playerBox.js'));
  assert.ok(!BLOCKED_WORDS.test('tracers.js'), 'o traço dos tiros pode continuar com esse nome');
});
