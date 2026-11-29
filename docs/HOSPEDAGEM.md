# Hospedagem de teste (F3-10)

Este guia coloca o LUZ NEGRA num endereço na internet. Assim você joga com amigos, cada um na sua casa, só abrindo um link.

Quem faz os passos deste guia é **você** (o dono). Os bots não criam conta, não colocam cartão e não publicam nada.

## O serviço escolhido: Render, plano gratuito

O **Render** é um site que deixa o jogo ligado na internet. Ele pega o jogo direto do GitHub, monta e liga sozinho. Já está tudo configurado no arquivo `render.yaml` do projeto: você só clica.

**Por que o Render:** tem plano gratuito, não pede cartão para o plano gratuito (pelo que as páginas oficiais dizem), lê a configuração pronta do projeto e aceita a conexão das salas (WebSocket). As outras opções conferidas pedem cartão (Fly.io) ou dão pouco crédito grátis por mês (Railway).

### Quanto custa e quais os limites

Conferido nas páginas oficiais em 29/11/2026. Os preços podem mudar; confira antes de criar a conta.

| Item | Plano gratuito do Render |
|---|---|
| Preço | R$ 0 (US$ 0 por mês) |
| Máquina | pequena: 512 MB de memória e um décimo de processador |
| Horas por mês | 750 horas grátis por mês (o servidor dormindo não gasta horas) |
| Dorme? | **Sim.** Depois de 15 minutos sem ninguém jogando, ele dorme |
| Tempo para acordar | **cerca de 1 minuto** no primeiro acesso depois de dormir |
| Tráfego | o plano grátis da conta inclui 5 GB de tráfego por mês. Sem cartão cadastrado, se acabar, o jogo fica fora do ar até o mês seguinte |
| Outros | o Render pode reiniciar o servidor a qualquer hora. Se reiniciar no meio da partida, todos voltam para a sala sozinhos ou abrem o link de novo |

**Conta de tráfego (estimativa, não medida na nuvem):** no teste de carga local com 2 jogadores, o servidor mandou cerca de 2,3 KB por segundo para cada um. Com 4 jogadores cada um recebe mais, então os 5 GB dariam algo entre **50 e 100 horas de partida por mês**. Para teste com amigos sobra.

Isso basta para teste. O adormecer é regra do plano gratuito. Se um dia quiser mais força, o plano pago mais barato custa **US$ 7 por mês** (isso fica para a F9, não precisa agora).

Fontes oficiais:

- Preços: https://render.com/pricing
- Plano gratuito e limites: https://render.com/docs/free
- Conexão das salas (WebSocket): https://render.com/docs/websocket
- Arquivo de configuração (`render.yaml`): https://render.com/docs/blueprint-spec

## Parte 1: criar a conta e publicar (uma vez só)

1. Abra https://render.com e clique para criar conta (**Sign up**).
2. Escolha entrar **com o GitHub**. Use a mesma conta do GitHub onde está o projeto `joguintiro`.
3. Se o Render pedir cartão para o plano gratuito, **pare** e avise o Gerente. Não precisa colocar cartão.
4. No painel do Render, clique em **New** e depois em **Blueprint**.
5. Na lista de projetos, procure `joguintiro` e clique em **Connect**.
   - Se `joguintiro` não aparecer: o projeto é privado e o Render ainda não tem acesso. Clique na opção de configurar o GitHub (ou abra https://github.com/apps/render/installations/new), escolha a sua conta e, em **Repository access**, marque o `joguintiro`. Salve e volte ao passo 4.
6. Dê um nome qualquer (por exemplo `luz-negra`) e deixe o branch `main`.
7. O Render mostra o que vai criar: um serviço chamado `luz-negra`, plano **Free**. Clique em **Deploy Blueprint**.
8. Espere. A primeira montagem leva alguns minutos. Quando o Render mostrar que o serviço está no ar (em inglês, algo como **Live**), está pronto.
9. No topo da página do serviço aparece o endereço do jogo, parecido com `https://luz-negra.onrender.com` (pode ter letras a mais no fim). **Copie esse endereço** e mande para o Gerente.

## Parte 2: jogar com os amigos

1. Abra o endereço do jogo no navegador (Chrome, Edge ou Firefox).
2. Se demorar, é o servidor acordando: espere cerca de 1 minuto e a página abre sozinha.
3. Na tela inicial, clique em **Criar sala**.
4. Clique em **Copiar convite** e mande o link para os amigos (WhatsApp, Discord, o que for).
5. Cada amigo abre o link e cai na mesma sala. Cabem até 8 pessoas.

Dica: abra o endereço uns 2 minutos antes de chamar a turma, para o servidor já estar acordado.

## Parte 3: atualizar o jogo depois

O jogo online **não** se atualiza sozinho quando o projeto muda (isso foi deixado desligado de propósito). Para colocar a versão mais nova:

1. Entre no painel do Render e abra o serviço `luz-negra`.
2. Vá em **Deploys**.
3. Clique em **Manual Deploy** e escolha **Deploy latest commit**.
4. Espere o serviço ficar no ar de novo. Quem estiver jogando nessa hora cai e precisa abrir o link outra vez.

## Se algo der errado

| O que acontece | O que fazer |
|---|---|
| A página demora muito para abrir | O servidor estava dormindo. Espere 1 minuto e recarregue. |
| A tela diz "não foi possível conectar" | Recarregue a página. Se continuar, veja o registro (abaixo) e avise o Gerente. |
| A publicação deu erro (em inglês, algo como **Failed**) | Abra o serviço, vá em **Deploys**, clique na publicação que falhou e copie as últimas linhas do texto. Mande para o Gerente. |
| O jogo parou de abrir no fim do mês | Pode ter acabado o limite grátis do mês. Avise o Gerente. |

**Onde ver o registro:** no painel do Render, abra o serviço `luz-negra` e clique em **Logs**. Ali aparecem as mensagens do servidor. Para mandar ao Gerente, copie as últimas linhas (ou tire um print).

Para conferir se o servidor está vivo, abra o endereço do jogo com `/health` no fim (exemplo: `https://luz-negra.onrender.com/health`). Se aparecer `{"ok":true}`, está tudo certo.

## Parte 4: roteiro da primeira partida (Teste humano #3)

1. Abra o endereço uns minutos antes e espere a tela inicial aparecer.
2. Clique em **Criar sala** e mande o convite para 1 a 3 amigos.
   - Dica: cada um pode pôr o próprio nome no fim do link, assim: `&nome=SeuNome`. O nome aparece no placar e fica guardado no navegador para a próxima vez.
3. Joguem uns **5 minutos**: corram, atirem uns nos outros, morram e voltem.
4. Aperte **Tab** para ver o placar.
5. Depois responda ao Gerente:
   - Todos conseguiram entrar pelo link?
   - Os outros jogadores andavam lisos ou davam pulos e travadas?
   - O tiro acertava quando parecia que ia acertar?
   - Alguém caiu da sala? Quando?
   - Foi divertido? O que mais incomodou?

## Para quem cuida do código (não precisa ler)

- `render.yaml`: serviço web Node 22, plano grátis, monta com `npm ci && npm run build`, liga com `npm start`, saúde em `/health`, publicação automática desligada.
- O servidor usa a porta da variável `PORT` e escuta em todos os endereços. O mesmo endereço entrega o jogo (`dist/`) e as salas (`/ws`).
- A página monta o endereço das salas a partir do próprio endereço (`wss://` quando a página é `https://`).
- Teste de carga contra o endereço publicado: `npm run loadtest -- --url wss://<endereço>/ws`.
