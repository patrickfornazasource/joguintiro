// Ponto de entrada: `npm start` ou `npm run server`.
import { startServer } from './app.js';
import { NET } from '../shared/constants.js';

const port = Number(process.env.PORT) || NET.DEFAULT_PORT;
const { port: actual } = await startServer({ port });
console.log(`Servidor LUZ NEGRA em http://localhost:${actual} (rede a ${NET.TICK_RATE} Hz, salas de até ${NET.MAX_PLAYERS_PER_ROOM})`);
