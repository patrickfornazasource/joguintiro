import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { NET } from '../shared/constants.js';
import { createRoomManager } from './rooms.js';
import { MSG, PROTOCOL_VERSION } from '../shared/net/protocol.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');

/**
 * F3-10: porta do servidor. Serviços na nuvem (ex.: Render) dizem a porta pela variável PORT;
 * sem ela (ou com valor inválido) fica a porta padrão do jogo.
 */
export function resolvePort(env = {}) {
  const port = Number(env.PORT);
  return Number.isInteger(port) && port > 0 && port < 65536 ? port : NET.DEFAULT_PORT;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

/**
 * Texto de quem abre o servidor de salas no navegador sem o jogo montado (sem a pasta dist/).
 * No modo de desenvolvimento (npm run dev) o jogo fica no Vite, na porta 5173; este servidor só
 * cuida das salas.
 */
export const DIST_MISSING_MESSAGE = [
  'Este endereço é o servidor de salas do LUZ NEGRA, e o jogo montado (pasta dist/) não está aqui.',
  '',
  'Para jogar no modo de desenvolvimento (npm run dev), abra: http://localhost:5173',
  'Para jogar por este endereço, rode "npm run build" e depois "npm start".',
].join('\n');

function serveStatic(req, res, DIST) {
  if (!fs.existsSync(DIST)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(DIST_MISSING_MESSAGE);
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    res.writeHead(400);
    res.end('Bad request');
    return;
  }

  let filePath = path.join(DIST, pathname);
  // Impede sair da pasta dist/ (ex.: /../server/index.js)
  if (filePath !== DIST && !filePath.startsWith(DIST + path.sep)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  try {
    if (fs.statSync(filePath).isDirectory()) filePath = path.join(filePath, 'index.html');
    const data = fs.readFileSync(filePath);
    const type = MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type });
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
}

/**
 * Cria o servidor HTTP + WebSocket com as salas, sem começar a escutar.
 * Rotas: GET /health, GET /salas (lista de salas e jogadores, para conferir), /ws, arquivos de dist/.
 */
export function createGameServer({ net = NET, rooms = createRoomManager({ net }), dist = DIST } = {}) {
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    if (req.method === 'GET' && pathname === '/health') {
      sendJson(res, 200, { ok: true });
      return;
    }
    if (req.method === 'GET' && pathname === '/salas') {
      sendJson(res, 200, { rooms: rooms.list(), combate: rooms.combat() });
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405);
      res.end('Method not allowed');
      return;
    }
    serveStatic(req, res, dist);
  });

  /** id do jogador -> conexão, para fechar quem ficou sem notícia. */
  const sockets = new Map();
  // Confere quem sumiu algumas vezes dentro de cada net.TIMEOUT.
  const sweepTimer = setInterval(() => {
    for (const id of rooms.sweep()) sockets.get(id)?.terminate();
  }, (net.TIMEOUT * 1000) / 4);
  sweepTimer.unref();
  // F3-02: estado dos outros jogadores para cada um, NET.TICK_RATE vezes por segundo.
  const tickTimer = setInterval(() => rooms.tick(Date.now()), 1000 / net.TICK_RATE);
  tickTimer.unref();
  server.on('close', () => {
    clearInterval(sweepTimer);
    clearInterval(tickTimer);
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: net.MAX_MESSAGE_BYTES });

  wss.on('connection', (ws) => {
    const send = (msg) => {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
    };
    const id = rooms.connect(send);
    sockets.set(id, ws);
    send({ t: MSG.HELLO, v: PROTOCOL_VERSION, id });

    ws.on('message', (data) => {
      let msg = null;
      try {
        msg = JSON.parse(data.toString());
      } catch {
        // JSON quebrado: conta como notícia, mas não faz nada.
      }
      rooms.handle(id, msg);
    });
    ws.on('close', () => {
      sockets.delete(id);
      rooms.disconnect(id);
    });
    ws.on('error', () => {}); // o 'close' vem logo depois e limpa a sala
  });

  server.on('upgrade', (req, socket, head) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    if (pathname !== '/ws') {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  return { server, wss, rooms };
}

/**
 * Cria e começa a escutar. port 0 escolhe uma porta livre (usado nos testes). Sem host, escuta em
 * todos os endereços de rede (preciso na nuvem). dist: pasta do jogo montado (padrão dist/).
 * Devolve { port, rooms, close() }.
 */
export function startServer({ port = NET.DEFAULT_PORT, host, net, rooms, dist } = {}) {
  const game = createGameServer({ net, rooms, dist });
  return new Promise((resolve, reject) => {
    game.server.once('error', reject);
    game.server.listen(port, host, () => {
      game.server.off('error', reject);
      resolve({
        port: game.server.address().port,
        rooms: game.rooms,
        close: () =>
          new Promise((done) => {
            for (const client of game.wss.clients) client.terminate();
            game.wss.close();
            game.server.close(() => done());
          }),
      });
    });
  });
}
