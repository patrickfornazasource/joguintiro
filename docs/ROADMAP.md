# Roadmap: LUZ NEGRA

Plano completo do projeto, do repositório vazio ao jogo no ar para os amigos.

## Como ler este arquivo

- O projeto tem **11 fases** (F0 a F10). Cada fase termina num **marco**.
- Cada fase tem **tarefas** com código (ex.: `F1-03`). Cada tarefa cabe numa sessão de trabalho de um bot.
- Tarefas das fases atual e seguinte têm **ficha detalhada** em [`tarefas/`](tarefas/README.md). As demais são detalhadas quando a fase anterior termina.
- **Depende de:** tarefas que precisam estar prontas antes.
- **Pronto quando:** critério objetivo de aceite. Sem isso cumprido, a tarefa não está pronta.
- 🧑 **Teste humano:** marcos que só o dono do projeto pode aprovar, porque "é divertido?" não se verifica por script. **Nenhum bot avança para a fase seguinte sem esse aval.**

Status possíveis: `[ ]` a fazer, `[~]` em andamento, `[x]` pronto.

---

## F0: Fundação

Objetivo: projeto que roda no navegador com um comando, com testes automáticos que os bots usam para se verificar.
**Fichas detalhadas:** [`tarefas/`](tarefas/README.md) (dependências, ordem e paralelismo).

- [x] **[F0-01](tarefas/F0-01.md)** Estrutura do projeto e cena 3D vazia
- [x] **[F0-02](tarefas/F0-02.md)** Servidor mínimo com WebSocket
- [x] **[F0-03](tarefas/F0-03.md)** Comando único para rodar tudo
- [x] **[F0-04](tarefas/F0-04.md)** Pasta shared e constantes centralizadas
- [x] **[F0-05](tarefas/F0-05.md)** Testes automáticos de lógica
- [x] **[F0-06](tarefas/F0-06.md)** Captura de tela automática
- [x] **[F0-07](tarefas/F0-07.md)** Verificação automática no GitHub (CI)
- [x] **[F0-08](tarefas/F0-08.md)** Laço do jogo com passo fixo
- [x] **[F0-09](tarefas/F0-09.md)** Leitura de teclado e mouse
- [x] **[F0-10](tarefas/F0-10.md)** Painel de depuração (F3)
- [ ] **[F0-11](tarefas/F0-11.md)** Versão de teste por link *(adiada: testes locais por enquanto)*

**Marco F0:** tela 3D abre, testes rodam, CI ativo, jogo roda localmente com `npm run dev`.

---

## F1: Movimento (o coração)

Objetivo: correr, pular, deslizar e correr na parede precisa ser gostoso **antes** de existir tiro.

- [x] **[F1-01](tarefas/F1-01.md)** Formato de mapa e mapa cinza inicial
- [x] **[F1-02](tarefas/F1-02.md)** Estado do jogador e gravidade
- [x] **[F1-03](tarefas/F1-03.md)** Colisão com o cenário
- [x] **[F1-04](tarefas/F1-04.md)** Subir degraus andando
- [x] **[F1-05](tarefas/F1-05.md)** Câmera em primeira pessoa e andar pelo mapa
- [x] **[F1-06](tarefas/F1-06.md)** Aceleração no chão e atrito
- [x] **[F1-07](tarefas/F1-07.md)** Pulo, bunny hop e tolerância de borda
- [x] **[F1-08](tarefas/F1-08.md)** Controle aéreo (air strafe)
- [x] **[F1-09](tarefas/F1-09.md)** Pulo duplo
- [x] **[F1-10](tarefas/F1-10.md)** Deslize e slide hop
- [x] **[F1-11](tarefas/F1-11.md)** Detector de parede
- [x] **[F1-12](tarefas/F1-12.md)** Corrida na parede
- [x] **[F1-13](tarefas/F1-13.md)** Pulo na parede
- [x] **[F1-14](tarefas/F1-14.md)** Golpe no chão (slam) e pulo de slam. **Removido depois do Teste humano #1, a pedido do dono (28/11).**
- [x] **[F1-15](tarefas/F1-15.md)** Dash provisório
- [x] **[F1-16](tarefas/F1-16.md)** Plataformas de salto
- [x] **[F1-17](tarefas/F1-17.md)** Corrimão deslizável
- [x] **[F1-18](tarefas/F1-18.md)** Sensação de velocidade e velocímetro
- [x] **[F1-19](tarefas/F1-19.md)** Mapa de treino com estações
- [x] **[F1-20](tarefas/F1-20.md)** Painel de ajuste ao vivo (F4)
- [x] **[F1-21](tarefas/F1-21.md)** Roteiro do Teste humano #1

**Marco F1 🧑 Teste humano #1:** o dono do projeto segue o roteiro de `docs/testes/teste-humano-01.md` no mapa de treino, ajusta os números no painel F4 e responde: "o movimento é gostoso?". Ajustes até a resposta ser sim. **Status: testado pelo dono em 28/11.** Aprovou pulo, bunny hop, air strafe, corrida e pulo na parede. Pediu: tirar o slam, deslize e arranque mais graduais, dash com 2 cargas e velocidade de andar 8 m/s (PR "F1: ajustes do Teste humano #1"). Falta o reteste curto desses ajustes.

---

## F2: Combate e Carga Cinética

- [x] **[F2-01](tarefas/F2-01.md)** Sistema de Carga. Enche com velocidade e eventos (pulo na parede, deslize). Regras do GDD, seção 3.
  Pronto quando: testes cobrem ganho parado, ganho em alta velocidade e bônus.
- [x] **[F2-02](tarefas/F2-02.md)** Rifle Cinético. Tiro instantâneo (raycast), custo de Carga, dano escala com velocidade, coice.
- [x] **[F2-02b](tarefas/F2-02b.md)** Rifle em rajada de 3. Um clique dá 3 tiros rápidos; custo da rajada, espera entre rajadas (decisão do dono em 28/11).
- [x] **[F2-03](tarefas/F2-03.md)** Descarga (disparo alternativo). Gasta toda a Carga, impulso proporcional, dano em cone.
- [x] **[F2-04](tarefas/F2-04.md)** HUD de combate. Barra de Carga dividida em "tiros disponíveis", vida, "dano do próximo tiro", marcador de acerto.
- [x] **[F2-05](tarefas/F2-05.md)** Alvos treináveis (bots offline). Bonecos que andam e pulam para treinar sozinho.
- [x] **[F2-06](tarefas/F2-06.md)** Spray (escopeta).
- [x] **[F2-07](tarefas/F2-07.md)** Lata (projétil explosivo). Projétil com física, explosão com dano em área e empurrão.
- [x] **[F2-08](tarefas/F2-08.md)** Troca de armas. Teclas 1 a 4 e roda do mouse (4 armas).
- [x] **[F2-09](tarefas/F2-09.md)** Morte e renascimento. Pontos de nascimento longe dos inimigos; renasce com Carga cheia.
- [x] **[F2-10](tarefas/F2-10.md)** Arma na tela (viewmodel). Modelo simples, animação de coice, brilho pela Carga.
- [x] **[F2-11](tarefas/F2-11.md)** Sons sintetizados. Tiro, acerto, pulo, deslize, plataforma de salto (Web Audio, sem arquivos).
- **[F2-12](tarefas/F2-12.md)** Dash de coice definitivo: **descartada pelo dono em 29/11**. O dash fica como na F1-15.
  Depende de: F1-15 (o dash provisório; antes escrito "F1-09d"), F2-01, F2-06, F2-07.
- [x] **[F2-13](tarefas/F2-13.md)** Sniper de Carga. Tiro único, longo alcance, hitkill só acima de uma velocidade-limite (decisão do dono em 28/11).

**Marco F2 🧑 Teste humano #2:** contra os alvos, o jogador sente que "correr = mais dano" e usa o coice para se mover sem ninguém explicar?

---

## F3: Multiplayer básico

**Fichas detalhadas:** [`tarefas/`](tarefas/README.md) (dependências, ordem e paralelismo).

- [x] **[F3-01](tarefas/F3-01.md)** Servidor de salas. Conexão WebSocket, entrar, sair, lista de jogadores.
- [x] **[F3-02](tarefas/F3-02.md)** Sincronização de posição. Cliente envia estado 20x/s; servidor repassa a todos.
- [x] **[F3-03](tarefas/F3-03.md)** Interpolação. Outros jogadores desenhados 100 ms no passado, suavemente.
- [x] **[F3-04](tarefas/F3-04.md)** Modelo do jogador remoto. Corpo, cabeça, cor, nome flutuante.
- [x] **[F3-05](tarefas/F3-05.md)** Tiros e dano pela rede. Servidor valida limites (dano máximo, cadência, distância) e decide mortes.
- [x] **[F3-06](tarefas/F3-06.md)** Empurrão ao levar dano. Desligado por padrão até o dono decidir (GDD, seção 11).
- [x] **[F3-07](tarefas/F3-07.md)** Placar (Tab) e feed de abates.
- [x] **[F3-08](tarefas/F3-08.md)** Link de convite. `?sala=abc123` coloca todos na mesma sala.
- [x] **[F3-09](tarefas/F3-09.md)** Teste de carga. Script que conecta 8 clientes falsos e mede uso de CPU e banda do servidor.
  Pronto quando: 8 jogadores simulados por 10 minutos sem erro e com banda < 50 KB/s por jogador.
- [~] **[F3-10](tarefas/F3-10.md)** Hospedagem de teste (bot/F3-10: configuração e passo a passo prontos; falta o dono publicar). Servidor publicado num serviço na nuvem para jogar com amigos de verdade. A conta e a publicação são do dono; o executor prepara a configuração e o passo a passo.

**Marco F3 🧑 Teste humano #3:** primeira partida real com 2 a 4 amigos.

---

## F4: Mapa reativo (Tinta UV)

- [x] **[F4-01](tarefas/F4-01.md) Aura de luz negra.** Raio que cresce com a velocidade acima do limite.
- [x] **F4-02 Superfícies de Tinta UV.** Inativas: invisíveis e sem colisão. Na aura: ficam sólidas por N segundos, para todos.
- [x] **F4-03 Sincronização da Tinta UV pelo servidor.** O servidor é dono do estado (ativa/inativa) para não haver divergência.
- [x] **F4-04 Aviso antes de apagar.** Pisca 1 s antes.
- [x] **F4-05 Rastro de pichação.** Jogadores rápidos deixam rastro colorido que some com o tempo.
- [x] **F4-06 Bônus de Carga ao ativar Tinta UV.**
- [x] **F4-07 Ferramenta de posicionamento.** Formato de dados de mapa que permita marcar quais blocos são Tinta UV.

**Marco F4 🧑 Teste humano #4:** as rotas que aparecem e somem deixam a partida mais interessante ou só confusa?

---

## F5: Direção de arte neon

Seguir [`ESTETICA.md`](ESTETICA.md).

- [x] **[F5-01](tarefas/F5-01.md) Pós-processamento.** Bloom, aberração cromática leve, granulação. Opção de qualidade.
- [x] **F5-02 Gerador de pichação procedural.** Texturas de tags, letras, escorridos e respingos em Canvas 2D com semente (combinado com 24 peças ilustradas limpas em WebP).
- [x] **F5-03 Frases nos degraus.** Texto pintado em escadas (referência 3).
- [x] **F5-04 Materiais de subsolo.** Tijolo, concreto, metal escuro, com pichação emissiva por cima.
- [x] **F5-05 Tubos de LED e lâmpadas pontuais.**
- [x] **[F5-06](tarefas/F5-06.md) Shader da Tinta UV.** Acende a partir do ponto de contato, cintila, pisca antes de apagar.
- [x] **[F5-07](tarefas/F5-07.md) Efeitos de tiro.** Rastro de tinta, faíscas, marcas de impacto como decalque.
- [x] **F5-08 Visual dos jogadores.** Silhueta legível com contorno de alto contraste, cor por jogador/time.
- [x] **[F5-09](tarefas/F5-09.md) Linhas de velocidade e efeitos de câmera.**
- [x] **[F5-10](tarefas/F5-10.md) Migração para WebGPU.** Desenho com o WebGPURenderer do Three.js e reserva automática em WebGL2 quando o navegador não tem WebGPU; shaders portados para nós (TSL). A meta de 60 FPS em vídeo integrado saiu por decisão do dono (06/12/2026).
  Pronto quando: script de desempenho com Playwright registra o FPS médio e o desenhista usado (WebGPU ou WebGL2), sem reprovar.

- [x] **[F5-11](tarefas/F5-11.md) Testes de visibilidade automáticos.** Script que tira capturas em vários pontos do mapa, converte para cinza, mede brilho médio e contraste do jogador contra o fundo. Falha se algum ponto ficar abaixo do mínimo.

**Marco F5 🧑 Teste humano #5:** capturas de tela comparadas com as referências. "Tem a energia daquele lugar e ainda dá para ver todo mundo?"

---

## F6: Mapas definitivos

> **Lição da Fase 1 para os mapas (escalada).** Toda parede permite corrida na parede (decisão do dono). Cada parede *nova* do voo recarrega o pulo duplo e os pulos na parede. Por isso, cada parede diferente por perto soma até uns 6 m de escalada. Alturas medidas (pés): parede sozinha ~8 m; canto ou poço ~11 a 13 m; formato U ~14,5 m; quatro paredes ~17 m. O tempo total de corrida na parede por voo (`WALLRUN_TOTAL_TIME`, 3 s, decisão do dono em 28/11) não muda essas alturas: a subida usa toques curtos na parede (medido: ~0,06 s de corrida na melhor subida de um poço de 3 m). O limite de entradas por voo (`WALLRUN_MAX_ENTRIES`, 4, decisão do dono em 28/11) também não baixa o poço de 3 m (~11 m): o corredor elevado do Sandbox e a estação 4 do treino precisam de 4 entradas, e com 4 a melhor subida cabe no limite. Com 2 entradas o poço de 3 m cairia para ~9 m e as quatro paredes de ~14 m para ~9,5 m, mas o corredor fica impossível.
> - **Parede que não pode ser escalada:** precisa passar de ~12 m (e de ~18 m se estiver num poço, num U ou numa caixa fechada), ou não pode formar poço nem canto com outras paredes.
> - **Paredes externas:** confira com a busca de escalada (`tests/helpers/climb-search.js`) e com a varredura de saída (`tests/helpers/escape-search.js`).

- [ ] **F6-01 Mapa Escadaria.** Poços de escada em vários níveis, corrimãos, frases nos degraus.
- [ ] **F6-02 Mapa Galpão.** Fábrica abandonada, telhado furado, passarelas, Tinta UV no alto.
- [ ] **F6-03 Mapa Metrô.** Estação desativada com túneis em loop para velocidade máxima.
- [ ] **F6-04 Pontos de nascimento e testes de fluxo.** Script que simula bots andando e gera "mapa de calor" de onde as pessoas passam.

---

## F7: Modos de jogo e salas

- [ ] **F7-01 Ciclo de partida.** Aquecimento, partida com tempo/limite, tela de fim, próxima partida.
- [ ] **F7-02 FFA.**
- [ ] **F7-03 Times (TDM).** Escolha/balanceamento de times, cores Rosa x Verde.
- [ ] **F7-04 Modo Pichação.** Zonas pintáveis pelo rastro, pontuação por tempo.
- [ ] **F7-05 Lobby da sala.** Dono escolhe modo e mapa; lista de jogadores; botão "copiar convite".
- [ ] **F7-06 Tela inicial.** Nome, cor, sensibilidade, qualidade gráfica, volume.

**Marco F7 🧑 Teste humano #6:** noite de jogo com 6 a 8 amigos, todos os modos.

---

## F8: Netcode sério

Necessário para ficar justo com atraso de internet e evitar trapaça básica.

- [ ] **F8-01 Servidor autoritativo.** Servidor roda a mesma física de `shared/physics.js` com as entradas dos clientes.
- [ ] **F8-02 Predição no cliente e reconciliação.** Movimento responde na hora; correções do servidor são suaves.
- [ ] **F8-03 Compensação de atraso nos tiros.** Servidor "volta no tempo" para conferir acertos.
- [ ] **F8-04 Simulador de rede ruim.** Modo de teste com atraso e perda de pacotes artificiais.
- [ ] **F8-05 Mensagens binárias.** Reduzir banda trocando JSON por formato binário.
- [ ] **F8-06 Proteções básicas.** Limite de velocidade, cadência e mensagens por segundo no servidor.

---

## F9: Lançamento para os amigos

- [ ] **F9-01 Hospedagem 24h.** Servidor sempre ligado, com reinício automático em caso de erro.
- [ ] **F9-02 Domínio e HTTPS.**
- [ ] **F9-03 Monitoramento.** Registro de erros e aviso quando o servidor cai.
- [ ] **F9-04 Trilha sonora e mixagem final.**
- [ ] **F9-05 Tutorial curto.** Mapa de treino guiado: movimento, Carga, coice, Tinta UV.
- [ ] **F9-06 Página de configurações completa.** Teclas, sensibilidade, FOV, acessibilidade (reduzir brilho e piscadas).

**Marco F9 🧑 Lançamento:** link fixo enviado para o grupo de amigos.

---

## F10: Depois do lançamento (ideias para o futuro)

- Editor de tag: cada jogador desenha a própria pichação, que aparece no rastro e no mapa.
- Mais armas com coices diferentes (ex.: arma que puxa em vez de empurrar).
- Replays e "melhores momentos" automáticos.
- Editor de mapas no navegador.
- Desafios de velocidade contra o relógio (modo solo).
- Versão desktop instalável (aplicativo) usando a mesma base web.
- Gancho (grapple) e outros equipamentos: fase posterior, decisão do dono 28/11 (no Teste humano #1 ele achou interessante, mas não para agora).
