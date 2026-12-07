# Testes automáticos

Os testes conferem a lógica pura do jogo (pasta `shared/`) sem abrir o navegador. Os bots rodam `npm test` antes de abrir cada PR.

## Rodar

```bash
npm test
```

## Escrever um teste novo

1. Crie um arquivo nesta pasta com o nome `<assunto>.test.js` (ex.: `colisao.test.js`). Só arquivos terminados em `.test.js` são executados.
2. Use o executor nativo do Node, sem bibliotecas extras:

   ```js
   import { test } from 'node:test';
   import assert from 'node:assert/strict';
   import { len, v3 } from '../shared/math.js';

   test('comprimento de (3, 4, 0) é 5', () => {
     assert.equal(len(v3(3, 4, 0)), 5);
   });
   ```

3. Teste só código de `shared/` (sem Three.js, sem navegador).
4. Nunca apague ou desligue um teste para fazer o resto passar.

## Testes de rede (Fase 3)

- `net-rooms.test.js`: regras das salas sem rede (`server/rooms.js` e `shared/net/protocol.js`). O relógio é passado pelo teste, então não precisa esperar.
- `net-server.test.js`: sobe o servidor de verdade numa porta livre e conecta clientes WebSocket reais.
- `net-snapshot.test.js` (F3-02): formato do estado e do snapshot, estado velho e inválido ignorados, repasse só dos outros jogadores, ritmo de 20 envios por segundo e conta da banda com 8 jogadores.
- `net-interpolation.test.js` (F3-03): movimento suave dos outros jogadores: média entre dois estados, giro pelo caminho curto, continuar pela velocidade até o limite e parar, pulo direto no teleporte, fila limitada a 1 s, relógio suave e desenho 100 ms no passado.
- `net-colors.test.js` (F3-04): cada jogador da sala recebe uma cor da lista sem repetir; quem sai libera a cor; a cor vai no welcome e no playerJoined.
- `net-hits.test.js` (F3-05): o servidor confere cada tiro pela rede (cadência com a espera única das armas, relógio do cliente, origem, distância, parede, velocidade e cabeça possíveis, cone do Spray, Carga da Descarga) e decide vida, mortes, regeneração e renascimento; a Lata é simulada no servidor. Sem rede, relógio do teste.
- `net-hits-server.test.js` (F3-05): marca de morto e vida do próprio jogador no snapshot vindas do servidor, e integração com dois clientes de verdade (um acerta o outro, a morte chega aos dois, ele renasce).
- `net-combat-protocol.test.js` (F3-05): ida e volta das mensagens de combate (hit, can, discharge, fell, damage, death, respawn) e pedidos malformados ignorados.
- `combat-online.test.js` (F3-05): no modo online o cliente calcula o tiro sem tirar vida (nem a própria na Lata) e o empurrão continua igual; o evento do tiro traz o id do alvo.
- `combat-playerbox.test.js` (F3-04): corpo e cabeça do jogador remoto têm as medidas da caixa que o tiro acerta (mais baixo agachado).
- `startup-error.test.js`: erro ao abrir o jogo vira um aviso na tela (sem placa de vídeo fala do WebGL), uma vez só, e não cobre o jogo depois que ele abriu.
- `source-files.test.js`: todo import de src/ e shared/ aponta para um arquivo que existe (com as mesmas maiúsculas) e nenhum nome de arquivo cai nas listas de bloqueadores de anúncio (no modo dev isso deixava a tela preta).
- `net-hits-client.test.js` (F3-05): o jogo na sala online: o tiro acerta os outros jogadores e vira pedido que o servidor aceita, o cliente não tira vida nem regenera sozinho, a morte e o renascimento vêm do servidor, cair do mapa avisa o servidor, a tecla R fica desligada e o HUD só acende com a confirmação do servidor.
- `net-loadtest.test.js` (F3-09): teste de carga curto: sobe o servidor num processo separado, conecta 8 jogadores falsos por `NET.LOADTEST_SHORT_TIME` segundos (andam com a física de `shared/`, mandam o estado 20 vezes por segundo, atiram e respondem ping) e confere zero erro, zero desconexão e banda abaixo de `NET.BANDWIDTH_BUDGET`. Também confere que um orçamento baixo reprova. O teste de 10 minutos é `npm run loadtest` (à mão).
- `net-uv.test.js` (F4-03): a Tinta UV na sala é decidida pelo servidor: um jogador rápido perto de um bloco faz os dois jogadores receberem o mesmo bloco aceso, quem entra depois recebe o estado atual no welcome, o bloco apaga para todos na mesma mensagem, o servidor reenvia pouco enquanto a aura segura o bloco, o jogo na sala não acende nem apaga bloco sozinho e, no fim, um servidor de verdade com dois clientes. O teste de carga com a Tinta UV ligada fica em `net-loadtest.test.js`.
- `visibilidade.test.js` (F5-11): medições do `npm run visibilidade` sem navegador (cinza Rec. 709, brilho médio, boneco achado pela diferença entre a foto com e sem ele, manchas pequenas ignoradas, anel de fundo em volta, contraste, parte do cenário mais clara que o jogador, mínimos e tabela) e o boneco de teste à frente da câmera.
- `uv-charge.test.js` (F4-06): acender um bloco de Tinta UV apagado dá Carga; bloco já aceso não dá; no máximo `UV.CHARGE_UV_BONUS_MAX` por voo; o mesmo bloco só dá de novo depois de `UV.CHARGE_UV_BLOCK_INTERVAL`; dois juntos, os dois ganham; a Carga não passa do máximo; o aviso "+N Carga" aparece e some.
