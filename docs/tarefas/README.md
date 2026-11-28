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
| [F2-12](F2-12.md) | Dash de coice definitivo (**adiada por decisão do dono, 28/11**) | F1-15, F2-01, F2-06, F2-07 | M |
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
- Dano em si mesmo: a Lata e o dash da Lata dão metade do dano em quem atira; a Descarga e o coice do próprio disparo não dão dano.
- Teto de 20 m/s para a velocidade para cima vinda de armas (Descarga, Lata e coice com parte vertical). Entra com a F2-03.
- Pode atirar durante a corrida na parede e no corrimão; a Descarga cancela os dois.
- O dash fica como está (não gasta Carga, 2 cargas). A F2-12 está adiada até o dono pedir.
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
8. Depois, nesta ordem: F2-06, F2-07, F2-08, F2-13, F2-09, F2-10, F2-11. A F2-12 está adiada.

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
| 19 | F2-08, F2-09 (F2-12 adiada por decisão do dono) |
| 20 | F2-10 (fim da fase: Teste humano #2) |

**Recomendação para começar:** uma tarefa por vez, em sequência, até a Fase 0 terminar. Paralelismo só depois que o processo de revisão estiver rodando bem.
