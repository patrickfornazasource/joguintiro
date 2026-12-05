// F3-09: teste de carga curto. O mesmo caminho do `npm run loadtest` (servidor num processo
// separado numa porta livre, 8 jogadores falsos que andam com a física de shared/, mandam o estado
// 20 vezes por segundo, atiram e respondem ping), só que por NET.LOADTEST_SHORT_TIME segundos.
// O teste de 10 minutos roda à mão e o resultado vai no PR.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NET } from '../shared/constants.js';
import { runLoadTest, judge, parseArgs, formatSummary } from '../scripts/loadtest.js';

test('8 jogadores falsos por alguns segundos: sem erro, sem desconexão e banda abaixo do orçamento', { timeout: (NET.LOADTEST_SHORT_TIME + NET.LOADTEST_CONNECT_TIMEOUT) * 1000 * 4 }, async () => {
  const s = await runLoadTest({ players: NET.MAX_PLAYERS_PER_ROOM, seconds: NET.LOADTEST_SHORT_TIME });
  assert.equal(s.joined, NET.MAX_PLAYERS_PER_ROOM, 'todos entraram na sala');
  assert.deepEqual(s.errors, []);
  assert.equal(s.disconnects, 0);
  assert.ok(s.perPlayer.avg > 0, 'mediu banda');
  assert.ok(s.perPlayer.worstAvg < NET.BANDWIDTH_BUDGET, `banda ${s.perPlayer.worstAvg} KB/s`);
  assert.ok(s.msgsPerSec > 0, 'mediu mensagens');
  assert.ok(s.shots > 0, 'os jogadores falsos atiraram');
  // F4-03: com a Tinta UV ligada (metade dos jogadores falsos corre pelos blocos), a banda continua no orçamento.
  assert.ok(s.uvRunners > 0, 'havia jogadores falsos correndo pela Tinta UV');
  assert.ok(s.uvMessages > 0, 'chegaram mensagens de Tinta UV do servidor');
  assert.ok(s.server && s.server.rssMax > 0 && s.server.cpuAvg >= 0, 'mediu processador e memória do servidor');
  assert.deepEqual(judge(s), { ok: true, problems: [] });
  // O mesmo resultado com um orçamento artificialmente baixo precisa reprovar.
  const low = judge(s, { budget: s.perPlayer.worstAvg / 2 });
  assert.equal(low.ok, false);
  assert.match(low.problems.join(' '), /acima do orçamento/);
  assert.match(formatSummary(s, judge(s)), /PASSOU/);
});

test('o veredito reprova erro, desconexão e jogador que não entrou', () => {
  const base = { players: 8, joined: 8, disconnects: 0, errors: [], perPlayer: { worstAvg: 10 } };
  assert.equal(judge(base).ok, true);
  assert.equal(judge({ ...base, joined: 7 }).ok, false);
  assert.equal(judge({ ...base, disconnects: 1 }).ok, false);
  assert.equal(judge({ ...base, errors: ['x'] }).ok, false);
  assert.equal(judge({ ...base, perPlayer: { worstAvg: NET.BANDWIDTH_BUDGET } }).ok, false, 'no limite já reprova');
});

test('opções da linha de comando', () => {
  assert.deepEqual(parseArgs([]), { players: NET.MAX_PLAYERS_PER_ROOM, seconds: NET.LOADTEST_TIME * 60, url: null, room: NET.LOADTEST_ROOM });
  const o = parseArgs(['--jogadores', '4', '--minutos', '2', '--url', 'ws://x:1/ws']);
  assert.equal(o.players, 4);
  assert.equal(o.seconds, 120);
  assert.equal(o.url, 'ws://x:1/ws');
  assert.equal(parseArgs(['--minutos', '2', '--segundos', '30']).seconds, 30);
  assert.equal(parseArgs(['--jogadores', 'abc']).players, NET.MAX_PLAYERS_PER_ROOM, 'valor estranho: padrão');
});
