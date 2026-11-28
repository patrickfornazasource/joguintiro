# Teste humano #1: o movimento é gostoso?

O primeiro teste foi feito em 28/11. Depois dele, mudaram cinco coisas:
- o slam (golpe no chão) saiu;
- o arranque ficou mais pesado;
- o deslize ganha velocidade aos poucos;
- o dash tem 2 cargas;
- a velocidade de andar é 8 m/s.

Comece pelo reteste curto. O roteiro completo continua abaixo, se quiser jogar tudo de novo.

## Reteste dos ajustes (uns 3 minutos)

1. **Andar e começar a correr:** parado, segure W, e depois W e Espaço juntos. O personagem agora ganha velocidade aos poucos (uns 0,3 s até a velocidade toda), e o bunny hop parado tem o mesmo ritmo.
2. **Deslizar numa descida e no corrimão:** na estação 9 (`&spawn=9`), corra e aperte C descendo a escada. Depois, suba e desça o corrimão. O impulso do deslize agora vem em 0,3 s, não de uma vez.
3. **Dash:** na estação 7 (`&spawn=7`), use o Shift. Agora são 2 cargas, não 3.

Diga, para cada um: ficou melhor? O que ainda incomoda?

## 1. Ligar o jogo

1. Se uma versão antiga do jogo estiver aberta, feche a janela do terminal dela antes.
2. Na pasta do projeto, abra o terminal e rode `npm install` (só da primeira vez).
3. Rode `npm run dev` e deixe a janela aberta.
4. No navegador, abra **http://localhost:5173/?mapa=treino&ajuste=1**. Se o terminal mostrar outro número no lugar de 5173 (por exemplo, 5174), use o número que aparecer.
5. Clique na tela para jogar. Esc solta o mouse.

## 2. Teclas

- **W A S D:** andar. **Mouse:** olhar.
- **Espaço:** pular. Segure para emendar pulos. Aperte de novo no ar para o pulo duplo.
- **C:** correndo, desliza.
- **Shift:** dash (2 cargas).
- **R:** volta para a estação mais perto.
- **F4:** painel para ajustar os números. **F3:** painel de informações.

## 3. Roteiro completo (siga as placas)

Cada estação tem uma placa. Faça na ordem, de 1 a 10.

1. **Bunny hop:** segure W e Espaço.
2. **Air strafe:** pule o buraco curvando para a direita (D e mouse).
3. **Deslize:** corra e aperte C antes do túnel baixo.
4. **Corrida na parede:** comece encostado à esquerda da plataforma; o tempo do pulo é apertado. Pule de lado numa parede (vale em qualquer parede).
5. **Pulo na parede:** suba o poço pulando de uma parede para a outra.
6. **Salto da torre:** suba a torre e salte para a direita (D) até a plataforma. A queda não machuca.
7. **Dash:** pulo, pulo duplo e Shift para cruzar o vão.
8. **Plataformas:** pise na verde e deixe ela lançar você.
9. **Corrimão:** suba a escada com W e, no alto, puxe D. O corrimão não freia: entre rápido.
10. **Circuito:** saia da faixa verde, dê a volta toda e pare na vermelha. O tempo fica no alto da tela.

Errou? Aperte **R**. Quer repetir uma estação? Use `&spawn=N` no endereço (N de 1 a 10).

## 4. Perguntas (responda sim ou não e diga o que faltou)

1. O pulo é bom?
2. O bunny hop é bom?
3. O air strafe (curvar no ar) é bom?
4. O deslize é bom?
5. A corrida na parede é boa?
6. O pulo na parede é bom?
7. O dash é bom?

## 5. Ajustar e devolver

- **Achou algo forte ou fraco demais?** Aperte F4, mude o número e teste na hora. ↺ volta ao padrão.
- **Para guardar o ajuste:** clique em **Salvar neste navegador**. Sem isso, o que você mudou some ao recarregar a página.
- **Gostou dos números?** Clique em **Copiar valores** e cole na resposta.
- **A câmera travou?** Abra com `?mapa=treino&debug=1`, aperte F3 e diga o que mostram "mouse (movimentos/s)" e "mouse travado". Diga também se usa touchpad ou mouse.
- **Para responder:** escreva no próprio relatório do OpenBot (as respostas e, se tiver, os valores copiados).
