# Fichas de tarefa

Cada arquivo desta pasta é **uma tarefa para um bot**: objetivo, passo a passo, arquivos, critérios de pronto, como verificar e o pedido pronto para colar.

Regra de detalhamento: só as fases **atual e seguinte** ficam detalhadas em fichas. As outras continuam como itens do `ROADMAP.md` e são detalhadas quando a fase anterior termina, porque dependem do que for aprendido (código existente, resultado dos testes humanos). Essa é a tarefa de fechamento de cada fase (`Fx-99`).

## Fase 0: Fundação

| Ficha | Tarefa | Depende de | Tamanho |
|---|---|---|---|
| [F0-01](F0-01.md) | Estrutura do projeto e cena 3D vazia | (nenhuma) | P |
| [F0-02](F0-02.md) | Servidor mínimo com WebSocket | F0-01 | P |
| [F0-03](F0-03.md) | Comando único para rodar tudo | F0-02 | P |
| [F0-04](F0-04.md) | Pasta shared e constantes centralizadas | F0-01 | P |
| [F0-05](F0-05.md) | Testes automáticos de lógica | F0-04 | P |
| [F0-06](F0-06.md) | Captura de tela automática | F0-01 | M |
| [F0-07](F0-07.md) | Verificação automática no GitHub (CI) | F0-05, F0-06 | P |
| [F0-08](F0-08.md) | Laço do jogo com passo fixo | F0-04, F0-05 | P |
| [F0-09](F0-09.md) | Leitura de teclado e mouse | F0-08 | P |
| [F0-10](F0-10.md) | Painel de depuração (F3) | F0-09 | P |
| [F0-11](F0-11.md) | Versão de teste por link | F0-07 | M |

## Fase 1: Movimento

| Ficha | Tarefa | Depende de | Tamanho |
|---|---|---|---|
| [F1-01](F1-01.md) | Formato de mapa e mapa cinza inicial | F0-04 | M |
| [F1-02](F1-02.md) | Estado do jogador e gravidade | F0-04, F0-05 | P |
| [F1-03](F1-03.md) | Colisão com o cenário | F1-01, F1-02 | M |
| [F1-04](F1-04.md) | Subir degraus andando | F1-03 | P |
| [F1-05](F1-05.md) | Câmera em primeira pessoa e andar pelo mapa | F0-09, F1-04 | M |
| [F1-06](F1-06.md) | Aceleração no chão e atrito | F1-05 | P |
| [F1-07](F1-07.md) | Pulo, bunny hop e tolerância de borda | F1-06 | P |
| [F1-08](F1-08.md) | Controle aéreo (air strafe) | F1-07 | P |
| [F1-09](F1-09.md) | Pulo duplo | F1-07 | P |
| [F1-10](F1-10.md) | Deslize e slide hop | F1-07 | M |
| [F1-11](F1-11.md) | Detector de parede | F1-03 | P |
| [F1-12](F1-12.md) | Corrida na parede | F1-08, F1-09, F1-11 | G |
| [F1-13](F1-13.md) | Pulo na parede | F1-07, F1-11 | P |
| [F1-14](F1-14.md) | Golpe no chão (slam) e pulo de slam (removido depois do Teste humano #1) | F1-10 | M |
| [F1-15](F1-15.md) | Dash provisório | F1-07 | P |
| [F1-16](F1-16.md) | Plataformas de salto | F1-07 | P |
| [F1-17](F1-17.md) | Corrimão deslizável | F1-10 | M |
| [F1-18](F1-18.md) | Sensação de velocidade e velocímetro | F1-12, F1-14, F1-15 | M |
| [F1-19](F1-19.md) | Mapa de treino com estações | F1-12, F1-13, F1-14, F1-16, F1-17 | M |
| [F1-20](F1-20.md) | Painel de ajuste ao vivo (F4) | F1-18 | M |
| [F1-21](F1-21.md) | Roteiro do Teste humano #1 | F1-19, F1-20, F0-11 | P |

## Fase 2: Combate e Carga Cinética

| Ficha | Tarefa | Depende de | Tamanho |
|---|---|---|---|
| [F2-01](F2-01.md) | Sistema de Carga | F1-21 | M |
| [F2-02](F2-02.md) | Rifle Cinético | F2-01 | M |
| [F2-02b](F2-02b.md) | Rifle em rajada de 3 | F2-02 | P |
| [F2-03](F2-03.md) | Descarga (disparo alternativo) | F2-02 | M |
| [F2-04](F2-04.md) | HUD de combate | F2-01, F2-02 | M |
| [F2-05](F2-05.md) | Alvos treináveis (bots offline) | F2-02 | M |
| [F2-06](F2-06.md) | Spray (escopeta) | F2-02 | P |
| [F2-07](F2-07.md) | Lata (projétil explosivo) | F2-02 | M |
| [F2-08](F2-08.md) | Troca de armas | F2-06, F2-07 | P |
| [F2-09](F2-09.md) | Morte e renascimento | F2-02, F2-05 | M |
| [F2-10](F2-10.md) | Arma na tela (viewmodel) | F2-08 | M |
| [F2-11](F2-11.md) | Sons sintetizados | F2-02 | P |
| [F2-12](F2-12.md) | Dash de coice definitivo (**descartada pelo dono, 29/11**) | | |
| [F2-13](F2-13.md) | Sniper de Carga | F2-01, F2-02 | M |

**Armas (decisão do dono em 28/11):** são 4 armas, todas com a mesma Carga, trocadas com as teclas 1 a 4 ou a roda do mouse:
1. **Rifle**: rajada de 3 tiros (F2-02 entregou o tiro único; a rajada é a F2-02b).
2. **Spray**: escopeta (F2-06).
3. **Lata**: projétil explosivo (F2-07).
4. **Sniper de Carga**: um único tiro, que só mata na hora (hitkill) em alta velocidade (F2-13).

**Decisões do dono para a Fase 2 (28/11):**
- Os números provisórios das fichas valem como ponto de partida. O dono quer uma versão jogável com a arma o quanto antes.
- Dano que cresce com a velocidade, ritmo de morte e tiro quase infinito a 45 m/s: ok por enquanto, ajustes depois.
- "Fazenda" de Carga limitada: no máximo 3 bônus de pulo na parede por voo e 3 s entre bônus de deslize longo. Deslize longo a partir de 0,5 s.
- Dano em si mesmo: a Lata dá metade do dano em quem atira; a Descarga e o coice do próprio disparo não dão dano.
- Teto de 20 m/s para a velocidade para cima vinda de armas (Descarga, Lata e coice com parte vertical). Entra com a F2-03.
- Pode atirar durante a corrida na parede e no corrimão; a Descarga cancela os dois.
- O dash fica como está (não gasta Carga, 2 cargas). A F2-12 foi descartada pelo dono em 29/11.
- Nuvem de tinta do dash do Spray: só visual.
- Acerto na cabeça: 1,5 vezes o dano (provisório). Corpos e alvos têm uma parte de cabeça (F2-05).
- A vida regenera depois de 10 s sem levar dano, a +10 por segundo (provisório, F2-09). Sem proteção ao renascer.
- Ainda não: alvos que atiram de volta; levar dano empurrar (o dono quer ser consultado depois de testar).

**Ordem de execução (decisão do dono em 28/11, uma por vez):**
1. F2-02 Rifle Cinético (feito).
2. Ajustes do Teste humano #1 (PR #39).
3. Decisões do dono nas fichas da Fase 2 (este ajuste, com o limite da "fazenda" de Carga).
4. F2-05 Alvos treináveis (com cabeça, para o dono testar o dano).
5. F2-04 HUD de combate.
6. F2-03 Descarga (já com o teto vertical de 20 m/s).
7. F2-02b Rifle em rajada de 3.
8. Depois, nesta ordem: F2-06, F2-07, F2-08, F2-13, F2-09, F2-10, F2-11. A F2-12 foi descartada.

## Fase 3: Multiplayer básico

| Ficha | Tarefa | Depende de | Tamanho |
|---|---|---|---|
| [F3-01](F3-01.md) | Servidor de salas | Marco F2, F0-02 | M |
| [F3-02](F3-02.md) | Sincronização de posição | F3-01 | M |
| [F3-03](F3-03.md) | Interpolação | F3-02 | M |
| [F3-04](F3-04.md) | Modelo do jogador remoto | F3-02 | M |
| [F3-05](F3-05.md) | Tiros e dano pela rede | F3-03, F3-04, F2-09 | G |
| [F3-06](F3-06.md) | Empurrão ao levar dano (**desligado por padrão; aguarda o dono**) | F3-05 | P |
| [F3-07](F3-07.md) | Placar (Tab) e feed de abates | F3-05 | M |
| [F3-08](F3-08.md) | Link de convite | F3-01 | P |
| [F3-09](F3-09.md) | Teste de carga | F3-05, F3-08 | M |
| [F3-10](F3-10.md) | Hospedagem de teste (**conta e publicação são do dono**) | F3-08, F3-09 | M |

**Regras comuns da Fase 3:**
- O servidor importa o mesmo código de `shared/` (física, combate, vida, nascimento). Nenhuma regra copiada para `server/`; o que faltar vira função pura em `shared/` (lógica de rede em `shared/net/`).
- Números de rede no grupo `NET` de `shared/constants.js`; números de balanceamento continuam só em `shared/constants.js`.
- O servidor decide vida, mortes, nascimento e placar (F3-05, F3-07). O movimento ainda é calculado por cada jogador até a F8-01.
- O jogo sozinho (treino, alvos, painel F4) continua funcionando sem servidor, e o `npm run shot` não pode ter erro no console.

**Dúvidas para o dono abertas nas fichas da Fase 3** (cada ficha traz uma sugestão provisória):
1. Abrir o jogo sem link entra numa sala ou abre o treino sozinho? (F3-01, F3-08)
2. De onde vem o nome do jogador antes da tela inicial da F7-06? (F3-01)
3. Qual mapa a sala usa e se os alvos de treino aparecem na sala online. (F3-02)
4. Cores extras para chegar a 8 jogadores (a ESTETICA.md tem 4). (F3-04)
5. Painel de ajuste F4 na sala online: valores do servidor ou de cada um? (F3-05)
6. Empurrão ao levar dano: fazer agora (desligado por padrão) ou esperar? (F3-06)
7. Morrer sozinho (cair, a própria Lata) tira abate? Quem leva o abate de quem cai logo depois de levar tiro? (F3-07)
8. Qual serviço de hospedagem e quem escreve o roteiro do Teste humano #3. (F3-10)

## Fase 4: Mapa reativo (Tinta UV)

**Decisão do dono (29/11):** a Fase 4 começa sem esperar o Teste humano #3 da Fase 3 (o dono testa depois, com a hospedagem). A F3-10 continua `[~]` até o dono publicar.

| Ficha | Tarefa | Depende de | Tamanho |
|---|---|---|---|
| [F4-01](F4-01.md) | Aura de luz negra | Marco F3 (liberado), F1-18 | M |
| [F4-02](F4-02.md) | Superfícies de Tinta UV | F4-01, F4-07 | M |
| [F4-03](F4-03.md) | Sincronização da Tinta UV pelo servidor | F4-02, F3-02 | M |
| [F4-04](F4-04.md) | Aviso antes de apagar | F4-02 | P |
| [F4-05](F4-05.md) | Rastro de pichação | F4-01, F3-04 | M |
| [F4-06](F4-06.md) | Bônus de Carga ao ativar Tinta UV | F4-02, F2-01 | P |
| [F4-07](F4-07.md) | Ferramenta de posicionamento da Tinta UV | F1-01 | P |

**Regras comuns da Fase 4:**
- Números da aura, da Tinta UV e do rastro no grupo `UV` de `shared/constants.js`; regras em `shared/uv/` como código puro (o servidor usa na F4-03).
- O formato de mapa já tem o tipo `uv` e a colisão já ignora bloco `uv` com `active: false` (F1-01, F1-03): as tarefas usam isso, sem criar outro jeito.
- O jogo sozinho continua funcionando sem servidor; na sala, quem decide a Tinta UV é o servidor (F4-03).
- Desenhos novos ficam prontos ao abrir o jogo: `npm run shot -- --morrer 5` sem acúmulo nem programa de desenho novo.

**Sugestão de ordem (o ROADMAP lista a F4-07 por último, mas a F4-02 precisa dos blocos marcados):** F4-01, F4-07, F4-02, F4-04, F4-03, F4-06, F4-05.

**Dúvidas para o dono abertas nas fichas da Fase 4** (cada ficha traz uma sugestão provisória):
1. Velocidade limite e tamanho da aura (sugestão: aparece a 15 m/s com 2 m, chega a 6 m a 30 m/s). (F4-01)
2. A aura aparece em volta dos outros jogadores? (sugestão: sim). (F4-01)
3. Onde fica a primeira Tinta UV (sugestão: estação nova no treino e poucos blocos no Sandbox). (F4-07)
4. Quanto tempo a Tinta UV fica acesa e se ficar na aura mantém acesa (sugestão: 4 s depois que a aura sai; sim). (F4-02)
5. Bloco que acende em cima de alguém (sugestão: só fica sólido para essa pessoa quando ela sair de dentro). (F4-02)
6. Atraso de quem tem internet lenta ao ver a Tinta UV (sugestão: aceitar até a Fase 8). (F4-03)
7. Ritmo do piscar no último segundo (sugestão: 6 por segundo, sem apagar de todo). (F4-04)
8. Velocidade e duração do rastro, e se precisa ser idêntico para todos (sugestão: 15 m/s, 8 s, parecido e não idêntico até a F7-04). (F4-05)
9. Quanto de Carga a Tinta UV dá e qual limite (sugestão: 5 por bloco, 3 por voo). (F4-06)

## Ordem e paralelismo

Tarefas sem dependência entre si podem ser feitas por bots diferentes ao mesmo tempo. Ondas sugeridas:

| Onda | Tarefas (podem rodar em paralelo) |
|---|---|
| 1 | F0-01 |
| 2 | F0-02, F0-04, F0-06 |
| 3 | F0-03, F0-05 |
| 4 | F0-07, F0-08, F1-02 |
| 5 | F0-09, F1-01 (F0-11 adiada: testes locais por enquanto) |
| 6 | F0-10, F1-03 |
| 7 | F1-04, F1-11 |
| 8 | F1-05 |
| 9 | F1-06 |
| 10 | F1-07 |
| 11 | F1-08, F1-09, F1-10, F1-13, F1-15, F1-16 |
| 12 | F1-12, F1-14, F1-17 |
| 13 | F1-18, F1-19 |
| 14 | F1-20 |
| 15 | F1-21 (fim da fase: Teste humano #1) |
| 16 | F2-01 |
| 17 | F2-02 |
| 18 | F2-02b, F2-03, F2-04, F2-05, F2-06, F2-07, F2-11, F2-13 |
| 19 | F2-08, F2-09 (F2-12 descartada pelo dono) |
| 20 | F2-10 (fim da fase: Teste humano #2) |
| 21 | F3-01 |
| 22 | F3-02, F3-08 |
| 23 | F3-03, F3-04 |
| 24 | F3-05 |
| 25 | F3-06 (se o dono liberar), F3-07, F3-09 |
| 26 | F3-10 (fim da fase: Teste humano #3, com o dono publicando) |
| 27 | F4-01, F4-07 |
| 28 | F4-02, F4-05 |
| 29 | F4-03, F4-04, F4-06 (fim da fase: Teste humano #4) |

**Recomendação para começar:** uma tarefa por vez, em sequência, até a Fase 0 terminar. Paralelismo só depois que o processo de revisão estiver rodando bem.
