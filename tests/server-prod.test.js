// F3-10: caminho de produção (hospedagem de teste). O servidor usa a porta da variável PORT,
// escuta em todos os endereços, entrega o jogo montado (index.html) e as salas (/ws) no mesmo
// endereço, e o cliente monta o endereço das salas a partir da página (wss em https).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { startServer, resolvePort } from '../server/app.js';
import { serverSocketUrl } from '../src/net/client.js';
import { NET } from '../shared/constants.js';
import { MSG } from '../shared/net/protocol.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Porta livre do sistema (abre e fecha um servidor na porta 0). */
function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

/** Abre um cliente e espera a próxima mensagem de um tipo. */
function connect(url) {
  const ws = new WebSocket(url);
  const queue = [];
  const waiters = [];
  ws.on('message', (data) => {
    const msg = JSON.parse(data.toString());
    const i = waiters.findIndex((w) => w.t === msg.t);
    if (i >= 0) waiters.splice(i, 1)[0].resolve(msg);
    else queue.push(msg);
  });
  const next = (t, ms = 3000) => {
    const i = queue.findIndex((m) => m.t === t);
    if (i >= 0) return Promise.resolve(queue.splice(i, 1)[0]);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`esperava "${t}"`)), ms);
      waiters.push({ t, resolve: (m) => (clearTimeout(timer), resolve(m)) });
    });
  };
  const opened = new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });
  const close = () => new Promise((r) => (ws.readyState === ws.CLOSED ? r() : (ws.once('close', r), ws.close())));
  return { ws, next, opened, send: (m) => ws.send(JSON.stringify(m)), close };
}

test('porta vem da variável PORT, com a porta padrão quando falta ou é inválida', () => {
  assert.equal(resolvePort({ PORT: '10000' }), 10000);
  assert.equal(resolvePort({ PORT: '3000' }), 3000);
  assert.equal(resolvePort({}), NET.DEFAULT_PORT);
  assert.equal(resolvePort({ PORT: '' }), NET.DEFAULT_PORT);
  assert.equal(resolvePort({ PORT: 'abc' }), NET.DEFAULT_PORT);
  assert.equal(resolvePort({ PORT: '70000' }), NET.DEFAULT_PORT);
  assert.equal(resolvePort(), NET.DEFAULT_PORT);
});

test('cliente: endereço das salas vem da página (wss em https, ws em http), sem localhost fixo', () => {
  assert.equal(serverSocketUrl({ protocol: 'https:', host: 'luz-negra.onrender.com' }), 'wss://luz-negra.onrender.com/ws');
  assert.equal(serverSocketUrl({ protocol: 'http:', host: 'localhost:8787' }), 'ws://localhost:8787/ws');
  assert.equal(serverSocketUrl({ protocol: 'http:', host: '192.168.0.10:5173' }), 'ws://192.168.0.10:5173/ws');
});

test('mesmo endereço entrega /health, o index.html do jogo montado e as salas em /ws', async () => {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'luz-negra-dist-'));
  fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>LUZ NEGRA teste F3-10</title>');
  // Sem host: escuta em todos os endereços de rede, como na nuvem.
  const srv = await startServer({ port: 0, dist });
  try {
    const base = `http://127.0.0.1:${srv.port}`;
    const health = await fetch(`${base}/health`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { ok: true });

    const home = await fetch(`${base}/`);
    assert.equal(home.status, 200);
    assert.match(home.headers.get('content-type'), /text\/html/);
    assert.match(await home.text(), /LUZ NEGRA teste F3-10/);

    // Dois jogadores na mesma sala, pelo mesmo endereço da página.
    const url = serverSocketUrl({ protocol: 'http:', host: `127.0.0.1:${srv.port}` });
    const a = connect(url);
    const b = connect(url);
    await Promise.all([a.opened, b.opened]);
    a.send({ t: MSG.JOIN, room: 'nuvem', name: 'Ana' });
    await a.next(MSG.WELCOME);
    b.send({ t: MSG.JOIN, room: 'nuvem', name: 'Beto' });
    const wb = await b.next(MSG.WELCOME);
    assert.deepEqual(wb.players.map((p) => p.name), ['Ana', 'Beto']);
    assert.equal((await a.next(MSG.PLAYER_JOINED)).player.name, 'Beto');
    await Promise.all([a.close(), b.close()]);
  } finally {
    await srv.close();
    fs.rmSync(dist, { recursive: true, force: true });
  }
});

test('npm start (server/index.js) escuta na porta da variável PORT', async () => {
  const port = await freePort();
  const child = spawn(process.execPath, ['server/index.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    await new Promise((resolve, reject) => {
      let out = '';
      const timer = setTimeout(() => reject(new Error(`servidor não ligou: ${out}`)), 10000);
      const onData = (d) => {
        out += d.toString();
        if (out.includes(`:${port}`)) {
          clearTimeout(timer);
          resolve();
        }
      };
      child.stdout.on('data', onData);
      child.stderr.on('data', onData);
      child.once('exit', (code) => reject(new Error(`servidor saiu (código ${code}): ${out}`)));
    });
    const health = await fetch(`http://127.0.0.1:${port}/health`);
    assert.deepEqual(await health.json(), { ok: true });
    const c = connect(`ws://127.0.0.1:${port}/ws`);
    await c.opened;
    assert.equal((await c.next(MSG.HELLO)).t, MSG.HELLO);
    await c.close();
  } finally {
    child.kill();
  }
});

test('render.yaml: plano gratuito, build, início, Node 22 e caminho de saúde, sem segredo', () => {
  const yaml = fs.readFileSync(path.join(ROOT, 'render.yaml'), 'utf8');
  assert.match(yaml, /type:\s*web/);
  assert.match(yaml, /runtime:\s*node/);
  assert.match(yaml, /plan:\s*free/);
  assert.match(yaml, /buildCommand:\s*npm ci && npm run build/);
  assert.match(yaml, /startCommand:\s*npm start/);
  assert.match(yaml, /healthCheckPath:\s*\/health/);
  assert.match(yaml, /key:\s*NODE_VERSION\s+value:\s*"?22"?/);
  assert.doesNotMatch(yaml, /password|senha|token|secret|api[_-]?key/i);
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts.start, 'node server/index.js');
  assert.equal(pkg.engines?.node, '22.x');
});
