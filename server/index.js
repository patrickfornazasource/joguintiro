// Ponto de entrada: `npm start` ou `npm run server`.
// Na nuvem (F3-10, docs/HOSPEDAGEM.md) o serviço diz a porta pela variável PORT, e o servidor
// escuta em todos os endereços de rede, entregando o jogo (dist/) e as salas (/ws) no mesmo endereço.
import { startServer, resolvePort } from './app.js';
import { NET } from '../shared/constants.js';

const { port: actual } = await startServer({ port: resolvePort(process.env) });
console.log(`Servidor LUZ NEGRA em http://localhost:${actual} (rede a ${NET.TICK_RATE} Hz, salas de até ${NET.MAX_PLAYERS_PER_ROOM})`);

// Desligar limpo quando o serviço pede (ex.: ao publicar uma versão nova).
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => process.exit(0));
