// Painel de números do jogo LUZ NEGRA.
// Todo número de balanceamento mora aqui (regra do CLAUDE.md).
// Código puro: sem Three.js, sem window/document. Usado pelo cliente e pelo servidor.

/** Simulação física. */
export const PHYSICS = Object.freeze({
  /** Passo fixo da simulação (s). 1/120 = 120 atualizações por segundo. */
  FIXED_DT: 1 / 120,
  /** Folga da colisão (m): caixas que só se encostam não contam como sobrepostas. */
  CONTACT_EPSILON: 0.0001,
  /**
   * Tempo máximo acumulado de uma vez no laço do jogo (s). Se um quadro demorar
   * mais (ex.: aba voltou do segundo plano), o excesso é descartado para não travar.
   */
  MAX_ACCUMULATOR: 0.25,
});

/** Corpo do jogador. */
export const PLAYER = Object.freeze({
  /** Raio da cápsula de colisão (m). */
  RADIUS: 0.35,
  /** Altura em pé (m). */
  HEIGHT: 1.8,
  /** Altura agachado ou deslizando (m). */
  CROUCH_HEIGHT: 1.1,
  /** Altura dos olhos em pé, medida dos pés (m). */
  EYE_HEIGHT: 1.6,
  /** Altura dos olhos agachado, medida dos pés (m). */
  CROUCH_EYE_HEIGHT: 0.95,
  /** Vida máxima (pontos de vida). */
  MAX_HEALTH: 100,
  /** Quem cair mais que isto abaixo do chão (y = 0) renasce no ponto de nascimento (m). */
  RESPAWN_FALL_DEPTH: 30,
});

/** Movimento: valores preenchidos ao longo das tarefas da Fase 1. */
export const MOVE = Object.freeze({
  /** Gravidade (m/s²). Mais forte que a real (9,8) para pulos rápidos e secos. */
  GRAVITY: 24,
  /** Velocidade máxima de queda (m/s). */
  MAX_FALL_SPEED: 50,
  /** Altura máxima de degrau que o jogador sobe só andando (m). Acima disso, bloqueia. */
  STEP_HEIGHT: 0.45,
  /**
   * Rapidez com que a câmera alcança a nova altura depois de subir um degrau (1/s).
   * A física sobe de uma vez; só a imagem é suavizada. Maior = mais rápido.
   */
  STEP_SMOOTH_RATE: 15,
  /** Velocidade de andar no chão (m/s): o alvo da aceleração. */
  WALK_SPEED: 8,
  /** Aceleração no chão (1/s): quanto da velocidade alvo é somado por segundo (x WALK_SPEED). */
  /**
   * Era 14 (chegava a 90% da velocidade de andar em 0,09 s, "robotizado"). O dono pediu um
   * arranque com peso no Teste humano #1. Na revisão do PR #39, o atrito deixou de frear quem anda
   * com a tecla apertada (a velocidade máxima é sempre WALK_SPEED, qualquer que seja este número no F4);
   * por isso caiu de 8 para 4: chega a 90% em ~0,23 s e à velocidade toda em 0,25 s. A parada não mudou.
   */
  GROUND_ACCEL: 4,
  /** Atrito no chão (1/s): fração da velocidade perdida por segundo. */
  FRICTION: 7,
  /** Abaixo desta velocidade (m/s), o atrito freia como se fosse esta: para de vez, sem "patinar". */
  STOP_SPEED: 3,
  /**
   * Aceleração das teclas só no passo do pulo (1/s, x WALK_SPEED), sem atrito, na parte de lado da
   * velocidade (para a frente vale GROUND_ACCEL, e o bunny hop parado segue igual a andar). Com o
   * arranque mais lento (4) e WALK_SPEED 8, 16 dá 0,75 m/s de empurrão para o lado com W + A, igual
   * ou acima do main (0,74, com 14 x 9): mantém a entrada na corrida na parede (revisão do #39).
   * Com 14 eram só 0,66 m/s e quem pulava a 0,6 m de uma parede plana pousava antes dela.
   */
  JUMP_STEER_ACCEL: 16,
  /** Velocidade para cima no pulo (m/s). Altura máxima = JUMP_SPEED² / (2 x GRAVITY), cerca de 1,33 m. */
  JUMP_SPEED: 8,
  /** Tolerância de borda (s): ainda dá para pular este tempo depois de sair do chão. */
  COYOTE_TIME: 0.1,
  /** Pulo antecipado (s): apertar até este tempo antes de tocar o chão também pula. */
  JUMP_BUFFER: 0.1,
  /** Aceleração no ar (1/s, x WALK_SPEED): força do controle aéreo (air strafe). */
  AIR_ACCEL: 12,
  /**
   * Teto da velocidade desejada no ar (m/s), usado só para calcular quanto falta acelerar.
   * Pequeno de propósito: mirar de lado com A/D + mouse soma velocidade (técnica clássica).
   */
  AIR_WISH_CAP: 1.2,
  /** Pulos extras no ar (pulo duplo). Recarregam ao tocar o chão (e, na F1-12, ao correr numa parede). */
  AIR_JUMPS: 1,
  /** Velocidade para cima no pulo duplo (m/s). Substitui a vertical do momento (cancela a queda). */
  DOUBLE_JUMP_SPEED: 7.5,
  /**
   * Quanto o pulo duplo vira a direção horizontal para as teclas apertadas (0 a 1).
   * 0 = não vira; 1 = vira totalmente. A velocidade (o módulo) não muda.
   */
  DOUBLE_JUMP_REDIRECT: 0.6,
  /** Velocidade mínima no chão para apertar agachar virar deslize (m/s). Abaixo disso, só agacha. */
  SLIDE_MIN_SPEED: 6,
  /**
   * Deslize antecipado (s): apertar agachar até este tempo antes de tocar o chão já desliza no
   * primeiro passo no chão (segurar a tecla até o pouso também vale). O dono pediu entrada mais
   * responsiva vindo do ar. Essa entrada não dá SLIDE_BOOST (só conserva a velocidade; decisão do
   * dono no #96). Agachar no ar continua sem efeito no ar (sem slam).
   */
  SLIDE_BUFFER: 0.18,
  /**
   * Velocidade mínima para o pouso com agachar segurado virar deslize (m/s). Bem menor que
   * SLIDE_MIN_SPEED (pedido do dono: "segurando Ctrl, já deslizar ao tocar o chão"): basta estar se
   * movendo; parado, só agacha. Sem impulso (decisão do dono no #96).
   */
  SLIDE_AIR_MIN_SPEED: 2,
  /** Tempo mínimo de um deslize vindo do ar abaixo de CROUCH_SPEED antes de virar agachado (s). */
  SLIDE_AIR_MIN_TIME: 0.35,
  /** Impulso ao começar a deslizar (m/s), na direção do movimento. Dado aos poucos em SLIDE_BOOST_TIME. */
  SLIDE_BOOST: 4,
  /**
   * Tempo em que o impulso do deslize é dado (s). Antes era instantâneo; o dono pediu ganho
   * gradual no Teste humano #1. Pular ou parar de deslizar antes perde o que faltava.
   */
  SLIDE_BOOST_TIME: 0.3,
  /** Atrito durante o deslize (1/s): bem menor que o normal (FRICTION), por isso o deslize vai longe. */
  SLIDE_FRICTION: 0.6,
  /** Tempo mínimo entre dois impulsos de deslize (s): deslizar de novo antes disso não ganha impulso. */
  SLIDE_BOOST_COOLDOWN: 1.0,
  /** Abaixo desta velocidade o deslize vira agachado (m/s); é também a velocidade de andar agachado. */
  CROUCH_SPEED: 4.5,
  /** Leve direcionamento no deslize (1/s): fração do ângulo até as teclas que vira por segundo. */
  SLIDE_STEER: 1.5,
  /** Distância além do corpo em que uma parede é percebida (m). */
  WALL_PROBE: 0.15,
  /** Por quanto tempo a última parede é lembrada depois de desencostar (s). */
  WALL_MEMORY: 0.15,
  /**
   * Velocidade mínima ao longo da parede para correr nela, em fração de WALK_SPEED (0 a 1).
   * Era um número fixo (6 m/s), escolhido na F1-12 com WALK_SPEED 9 (2/3 dela). O #39 baixou o andar
   * para 8 m/s e a folga caiu de 3 para 2 m/s: de lado na parede, andando, quase não grudava
   * (correção da corrida na parede, 28/11). Em fração, a regra acompanha WALK_SPEED (também no F4).
   * Com WALK_SPEED 8: 5,33 m/s.
   */
  WALLRUN_MIN_SPEED_FRACTION: 2 / 3,
  /** Tempo máximo correndo numa parede (s). */
  WALLRUN_MAX_TIME: 1.5,
  /**
   * Tempo total de corrida na parede por voo (s), somando todas as paredes. Zera ao tocar o chão
   * ou ao pisar numa plataforma de salto. Esgotado, não corre mais (nem recarrega pulos) até
   * tocar o chão. Decisão do dono (28/11, como no Titanfall 2): poços de parede não sobem sem fim.
   */
  WALLRUN_TOTAL_TIME: 3,
  /**
   * Máximo de corridas na parede por voo (entradas). Zera ao tocar o chão ou ao pisar numa
   * plataforma de salto. A entrada além do limite não vira corrida nem recarrega pulos.
   * Decisão do dono (28/11): o poço de paredes não pode subir ~11 m.
   */
  WALLRUN_MAX_ENTRIES: 4,
  /** Fração da gravidade durante a corrida na parede (0 a 1): quase não cai. */
  WALLRUN_GRAVITY_SCALE: 0.12,
  /** Ganho de velocidade ao longo da parede (m/s²). */
  WALLRUN_ACCEL: 2,
  /** Velocidade máxima alcançada só correndo na parede (m/s). */
  WALLRUN_MAX_SPEED: 16,
  /** Pulo da parede: empurrão para fora dela (m/s). */
  WALLRUN_JUMP_OUT: 6.5,
  /** Pulo da parede: velocidade para cima (m/s). */
  WALLRUN_JUMP_UP: 7.5,
  /** Tempo até poder voltar a correr na mesma parede (s). Parede diferente pode na hora. */
  WALLRUN_REATTACH_DELAY: 0.3,
  /** "Cola" contra a parede durante a corrida (m/s): mantém o contato. */
  WALLRUN_STICK: 1,
  /** Tecla apontando para longe da parede acima disto (0 a 1, alinhamento) solta da parede. */
  WALLRUN_RELEASE_DOT: 0.5,
  /** Pulo na parede: empurrão para longe dela (m/s). */
  WALL_JUMP_OUT: 7,
  /** Pulo na parede: velocidade para cima (m/s). */
  WALL_JUMP_UP: 7,
  /** Pulos na parede seguidos, no máximo. Recarregam no chão ou ao correr numa parede nova. */
  WALL_JUMP_MAX: 3,
  /** Espera para pular de novo na MESMA parede (s). A parede do outro lado vale na hora. */
  WALL_JUMP_SAME_WALL_DELAY: 0.3,
  /**
   * Comprimento mínimo da face da parede, na direção da corrida, para correr nela (m).
   * Evita "correr" na ponta estreita de uma parede fina (0,5 m) ao bater nela de frente.
   */
  WALLRUN_MIN_FACE: 1,
  /** Dash (provisório, até a F2-12): velocidade horizontal durante o dash (m/s). */
  DASH_SPEED: 18,
  /** Duração do dash (s): sem gravidade nesse tempo. */
  DASH_TIME: 0.15,
  /**
   * Cargas de dash. Era 3; caiu para 2 depois do Teste humano #1 (o dono não sabe se precisa de 3).
   * Na F2-12 o dash passa a gastar Carga e as cargas deixam de existir.
   */
  DASH_CHARGES: 2,
  /** Tempo para recarregar uma carga de dash (s). */
  DASH_RECHARGE: 1.2,
  /** Fração da velocidade do dash mantida ao fim (0 a 1), se for maior que a de antes. */
  DASH_END_SPEED_KEEP: 0.7,
  /** Plataforma de salto sem direção: velocidade para cima ao pousar (m/s). Cerca de 6 m de altura. */
  PAD_SPEED: 17,
  /**
   * Limite absoluto da velocidade horizontal (m/s), valendo para tudo (pulos, deslize, dash,
   * corrida na parede, air strafe). A queda tem o próprio limite (MAX_FALL_SPEED).
   */
  MAX_SPEED: 45,
  /** Corrimão: distância máxima dos pés ao trilho para grudar nele (m). */
  RAIL_SNAP_DIST: 0.6,
  /** Corrimão: aceleração da gravidade na descida (m/s², multiplicada pela inclinação). */
  RAIL_GRAVITY_ACCEL: 10,
  /**
   * Corrimão: freio da gravidade na subida (m/s², multiplicado pela inclinação). Igual à
   * gravidade normal (GRAVITY): subir o trilho deixa o jogador mais lento (pedido do dono).
   * No trilho plano não há atrito nenhum.
   */
  RAIL_UPHILL_GRAVITY: 24,
  /**
   * Corrimão: velocidade máxima no trilho (m/s). Igual ao limite geral (MAX_SPEED): o trilho
   * nunca freia quem entra rápido (pedido do dono; antes era 28).
   */
  RAIL_MAX_SPEED: 45,
  /** Corrimão: velocidade para cima ao pular do trilho (m/s). */
  RAIL_EXIT_UP: 5,
  /** Corrimão: velocidade mínima a favor do trilho para grudar (m/s). */
  RAIL_MIN_SPEED: 2,
  /** Corrimão: tempo até poder grudar de novo no mesmo trilho (s). */
  RAIL_REATTACH_DELAY: 0.3,
});

/** Carga Cinética (F2-01): a "munição" de todas as armas. GDD seção 3, Pilar 1. */
export const CHARGE = Object.freeze({
  /** Máximo da barra (pontos). Fixo pelo GDD (0 a 100): não entra no painel F4. */
  CHARGE_MAX: 100,
  /** Ganho mínimo, mesmo parado (pontos/s). Provisório (sugestão da ficha F2-01). */
  CHARGE_IDLE_RATE: 2,
  /**
   * Ganho por m/s acima da velocidade de andar (MOVE.WALK_SPEED), em pontos/s por m/s.
   * A 20 m/s: (20 - 9) x 0,8 = +8,8/s. Provisório.
   */
  CHARGE_PER_SPEED: 0.8,
  /** Ganho extra correndo na parede (pontos/s). Provisório. */
  CHARGE_WALLRUN_RATE: 6,
  /** Bônus por pulo na parede (pontos). Provisório. */
  CHARGE_WALLJUMP_BONUS: 5,
  /**
   * Máximo de bônus de pulo na parede por voo (bônus). Zera ao tocar o chão. Limita a "fazenda"
   * de Carga num poço (decisão do dono em 28/11). Provisório.
   */
  CHARGE_WALLJUMP_BONUS_MAX: 3,
  /** Duração mínima para o deslize contar como longo (s). Decisão do dono em 28/11: 0,5 s. Provisório. */
  CHARGE_LONG_SLIDE_TIME: 0.5,
  /** Bônus por deslize longo (pontos), dado quando o deslize termina. Provisório. */
  CHARGE_LONG_SLIDE_BONUS: 8,
  /**
   * Intervalo mínimo entre dois bônus de deslize longo (s). Limita a "fazenda" de deslizes
   * repetidos no chão (decisão do dono em 28/11). Provisório.
   */
  CHARGE_LONG_SLIDE_INTERVAL: 3,
});

/** Armas (F2-02 em diante). GDD seções 3 e 6. Valores provisórios (sugestões das fichas). */
export const WEAPONS = Object.freeze({
  /** Velocidade horizontal em que o multiplicador de dano chega ao máximo de cada arma (m/s). */
  DAMAGE_SPEED_FULL: 30,
  /**
   * Fração da parte VERTICAL do coice que é aplicada (0 a 1). 0 = o coice só empurra na
   * horizontal. Fica em 0 até a decisão do dono sobre o limite vertical de impulsos de arma
   * (dúvida 14 das fichas da F2). Fora do painel F4.
   */
  RECOIL_VERTICAL_SCALE: 0,
  /** Rifle: tiros por rajada (tiros). Decisão do dono em 28/11 (F2-02b). */
  RIFLE_BURST_SHOTS: 3,
  /** Rifle: tempo entre os tiros de uma rajada (s). Pedido do dono: cerca de 0,08. Provisório. */
  RIFLE_BURST_SPACING: 0.08,
  /** Rifle: custo da rajada inteira, cobrado no primeiro tiro (pontos de Carga). Provisório. */
  RIFLE_BURST_COST: 15,
  /**
   * Rifle: dano base de cada tiro, parado ou andando (pontos de vida). Provisório. Era 12; o dono
   * pediu para matar mais rápido (antes do Teste humano #4): com 18, parado são 6 tiros (2 rajadas)
   * em vez de 9, a 30 m/s 2 tiros em vez de 3, e na cabeça parado 4 tiros em vez de 6.
   */
  RIFLE_DAMAGE: 18,
  /** Rifle: multiplicador máximo do dano (vezes), em DAMAGE_SPEED_FULL ou acima. */
  RIFLE_SPEED_MULT_MAX: 3,
  /** Rifle: espera entre o início de uma rajada e o da próxima (s). Provisório. */
  RIFLE_BURST_INTERVAL: 0.45,
  /** Rifle: alcance máximo do raio (m). */
  RIFLE_RANGE: 200,
  /** Rifle: empurrão por tiro, na direção oposta à mira (m/s). Provisório. */
  RIFLE_RECOIL: 1,
  /** Acerto na cabeça: multiplicador do dano (vezes), só do Rifle. O Spray usa SPRAY_HEADSHOT_MULT; a Sniper (F2-13) usa SNIPER_HEADSHOT_MULT. Decisão do dono em 28/11. Provisório. */
  HEADSHOT_MULT: 1.5,
  /**
   * Teto da velocidade para cima vinda de armas (m/s): depois de qualquer impulso de arma (Descarga,
   * Lata, coice com parte vertical), a velocidade para cima não passa disto; se já estava acima, o
   * impulso não soma mais para cima. Decisão do dono em 28/11 (F2-03). Provisório.
   */
  WEAPON_UP_SPEED_MAX: 20,
  /** Descarga (F2-03): Carga mínima para disparar (pontos de Carga). Definido no GDD. O HUD (F2-04) acende a marca na barra. */
  DISCHARGE_MIN_CHARGE: 40,
  /** Descarga: impulso por ponto de Carga gasto (m/s por ponto): 40 de Carga = 16 m/s; 100 = 40 m/s. */
  DISCHARGE_IMPULSE_PER_CHARGE: 0.4,
  /** Descarga: alcance do cone de dano (m). */
  DISCHARGE_RANGE: 6,
  /** Descarga: abertura total do cone de dano (graus; metade para cada lado da mira). */
  DISCHARGE_CONE_DEG: 45,
  /** Descarga: dano por ponto de Carga gasto, colado em quem dispara (vida por ponto): 100 de Carga = 80. */
  DISCHARGE_DAMAGE_PER_CHARGE: 0.8,
  /**
   * Descarga: fração do dano que sobra na ponta do alcance (0 a 1). O dano cai em linha reta de
   * 100% (colado) até esta fração (em DISCHARGE_RANGE). Provisório.
   */
  DISCHARGE_FALLOFF_MIN: 0.5,
  /** Spray (F2-06): custo de um disparo (pontos de Carga). Provisório. */
  SPRAY_COST: 20,
  /** Spray: bagos (raios) por disparo (bagos). Provisório. */
  SPRAY_PELLETS: 8,
  /** Spray: dano base de um bago, de perto, parado ou andando (pontos de vida): 8 x 8 = 64. Provisório. */
  SPRAY_PELLET_DAMAGE: 8,
  /**
   * Spray: multiplicador do dano na cabeça, contado por bago (vezes). Próprio do Spray: com 8 bagos,
   * o HEADSHOT_MULT (1,5) ficava forte demais. Decisão do dono em 28/11. Provisório.
   */
  SPRAY_HEADSHOT_MULT: 1.2,
  /** Spray: abertura total do cone dos bagos (graus; metade para cada lado da mira). Provisório. */
  SPRAY_SPREAD_DEG: 8,
  /** Spray: até esta distância, o bago dá dano cheio (m). Provisório. */
  SPRAY_FALLOFF_START: 6,
  /** Spray: alcance máximo; o dano do bago cai em linha reta até zero aqui (m). Provisório. */
  SPRAY_RANGE: 15,
  /** Spray: tempo mínimo entre disparos (s). Provisório. */
  SPRAY_FIRE_INTERVAL: 0.7,
  /** Spray: empurrão por disparo, na direção oposta à mira (m/s). Provisório. */
  SPRAY_RECOIL: 7,
  /**
   * Spray: multiplicador máximo do dano pela velocidade (vezes), em DAMAGE_SPEED_FULL ou acima.
   * A ficha não fixa: provisório, menor que o do Rifle (que "escala forte").
   */
  SPRAY_SPEED_MULT_MAX: 2,
  /**
   * Spray: fração da parte VERTICAL do coice (0 a 1). 1 = mirar para baixo levanta ("shotgun jump"),
   * sempre com o teto WEAPON_UP_SPEED_MAX. A ficha não fixa: provisório.
   */
  SPRAY_RECOIL_VERTICAL_SCALE: 1,
  /**
   * Lata (F2-07): custo por lata (pontos de Carga). Decisão do dono depois do teste da F2: a barra
   * cheia (100) rende 4 latas (era 35, que rendia só 2). Provisório, ajustável no painel F4.
   */
  CAN_COST: 25,
  /** Lata: velocidade de lançamento (m/s). Provisório. */
  CAN_SPEED: 30,
  /** Lata: gravidade da lata em voo (m/s²), metade da do jogador. Provisório. */
  CAN_GRAVITY: 12,
  /** Lata: raio da explosão (m). Provisório. */
  CAN_RADIUS: 4,
  /** Lata: dano no centro da explosão (pontos de vida). Provisório. */
  CAN_DAMAGE: 70,
  /** Lata: dano na borda do raio (pontos de vida); entre o centro e a borda cai em linha reta. Provisório. */
  CAN_DAMAGE_EDGE: 20,
  /**
   * Lata: empurrão no centro da explosão (m/s), para longe do centro; cai em linha reta até zero na
   * borda do raio (o "até zero" é provisório: a ficha só diz "caindo até a borda").
   */
  CAN_KNOCKBACK: 14,
  /** Lata: fração do dano que vale para quem atirou (0 a 1). Decisão do dono em 28/11: metade. Provisório. */
  CAN_SELF_DAMAGE_FRACTION: 0.5,
  /** Lata: tempo mínimo entre latas (s). Provisório. */
  CAN_FIRE_INTERVAL: 0.9,
  /** Troca de arma (F2-08): tempo da troca, em que a arma nova ainda não atira (s). Sugestão da ficha. Provisório. */
  WEAPON_SWITCH_TIME: 0.2,
  /** Sniper de Carga (F2-13): o tiro sai na hora ao clicar, sem tempo de carga (decisão do dono depois do teste da F2). Velocidade horizontal mínima de quem atira para o tiro matar na hora (m/s). Decisão do dono em 28/11 ("21 ms", assumido m/s). */
  SNIPER_HITKILL_SPEED: 21,
  /** Sniper: dano abaixo da velocidade-limite (pontos de vida), sem o multiplicador de velocidade. Decisão do dono em 28/11. Provisório. */
  SNIPER_DAMAGE: 10,
  /** Sniper: multiplicador do dano na cabeça abaixo da velocidade-limite (vezes), só da Sniper. Decisão do dono em 28/11. Provisório. */
  SNIPER_HEADSHOT_MULT: 2,
  /** Sniper: custo por tiro (pontos de Carga), cobrado só quando o tiro sai. Decisão do dono em 28/11. */
  SNIPER_COST: 50,
  /** Sniper: tempo mínimo entre tiros (s). Decisão do dono em 28/11. */
  SNIPER_FIRE_INTERVAL: 1.2,
  /** Sniper: alcance máximo do raio (m). Sugestão da ficha. Provisório. */
  SNIPER_RANGE: 300,
  /** Sniper: coice, empurrão para trás só na horizontal (m/s). Sugestão da ficha. Provisório. */
  SNIPER_RECOIL: 3,
  /**
   * Empurrão ao levar dano (F3-06): 1 = ligado, 0 = desligado. Desligado por padrão (GDD, decisão de
   * 28/11: o dono decide depois de testar). Liga no painel F4 (jogo sozinho) ou com ?empurrao=1 no
   * endereço de quem cria a sala (sala online). Não vale para a Lata, que já empurra pela explosão.
   */
  DAMAGE_KNOCKBACK_ENABLED: 0,
  /** Empurrão ao levar dano: força por ponto de dano (m/s por ponto), na direção do tiro. Sugestão da ficha. Provisório. */
  DAMAGE_KNOCKBACK_PER_POINT: 0.08,
  /** Empurrão ao levar dano: máximo de um tiro (m/s; um disparo do Spray conta como um tiro). Sugestão da ficha. Provisório. */
  DAMAGE_KNOCKBACK_MAX: 8,
});

/** Alvos de treino (F2-05): bonecos offline que andam e pulam. Valores provisórios (sugestões da ficha). */
export const TARGETS = Object.freeze({
  /** Vida de um alvo (pontos de vida), igual à do jogador. */
  TARGET_HEALTH: 100,
  /** Tempo até o alvo voltar depois de morrer (s). */
  TARGET_RESPAWN_TIME: 3,
  /** Chance de pular a cada segundo andando (por segundo). */
  TARGET_JUMP_CHANCE: 0.3,
  /** Chance de começar uma sequência de bunny hop a cada segundo andando (por segundo). */
  TARGET_BHOP_CHANCE: 0.1,
  /** Duração de uma sequência de bunny hop (s). */
  TARGET_BHOP_TIME: 2,
  /** Altura da parte de cabeça, no topo do corpo (m). */
  TARGET_HEAD_HEIGHT: 0.35,
  /** Distância em que o alvo considera que chegou ao ponto e escolhe outro (m). */
  TARGET_WAYPOINT_RADIUS: 1.5,
  /** Tempo quase parado (bateu numa parede) até escolher outro ponto (s). */
  TARGET_STUCK_TIME: 0.6,
  /** Abaixo desta velocidade horizontal o alvo conta como "quase parado" (m/s). */
  TARGET_STUCK_SPEED: 1,
  /** Quantos alvos o mapa de treino tem sem ?alvos=N (alvos). */
  TARGET_TRAINING_COUNT: 4,
  /** Máximo de alvos pedidos por ?alvos=N (alvos). */
  TARGET_MAX_COUNT: 16,
});

/** Vida, morte e renascimento (F2-09, GDD seção 11). Valores provisórios. */
export const HEALTH = Object.freeze({
  /** Tempo entre morrer e renascer, com a tela "você caiu" (s). Sugestão da ficha. Provisório. */
  RESPAWN_DELAY: 2,
  /** Tempo sem levar dano até a vida começar a voltar (s). Decisão do dono em 28/11. Provisório. */
  HEALTH_REGEN_DELAY: 10,
  /** Quanto de vida volta por segundo depois da espera (pontos de vida/s). Decisão do dono em 28/11. Provisório. */
  HEALTH_REGEN_RATE: 10,
});

/** Painel de ajuste ao vivo (F4, F1-20): só com ?ajuste=1 no endereço. */
export const TUNING = Object.freeze({
  /** Menor valor de cada controle, em vezes o valor padrão (0,25 = um quarto do padrão). */
  MIN_FACTOR: 0.25,
  /** Maior valor de cada controle, em vezes o valor padrão (3 = o triplo do padrão). */
  MAX_FACTOR: 3,
});

/** Câmera e mouse. */
export const VIEW = Object.freeze({
  /** Sensibilidade padrão do mouse (rad por pixel). Ajustável por ?sens= no endereço. */
  MOUSE_SENSITIVITY: 0.0022,
  /** Limite para olhar para cima ou para baixo (rad). 89° evita virar de cabeça para baixo. */
  MAX_PITCH: (89 * Math.PI) / 180,
  /** Campo de visão vertical da câmera (graus). */
  FOV: 90,
  /**
   * Rapidez da mola da câmera ao agachar e levantar (1/s). Só visual. Mola amortecida, sem tranco
   * no começo: 90% da descida em cerca de 0,24 s (antes, exponencial a 12/s: 0,19 s, mas com o
   * maior salto no primeiro quadro).
   */
  CROUCH_SMOOTH_RATE: 16,
  /** Inclinação da câmera correndo na parede (rad), para o lado oposto à parede. */
  WALLRUN_TILT: (10 * Math.PI) / 180,
  /** Rapidez com que a câmera inclina e desinclina (1/s). Só visual. */
  TILT_SMOOTH_RATE: 10,
});

/** Rede. */
export const NET = Object.freeze({
  /** Taxa de envio de estado do servidor (Hz, vezes por segundo). */
  TICK_RATE: 20,
  /** Máximo de jogadores numa sala (GDD seção 2: 2 a 8 por sala). O nono recebe "sala cheia". */
  MAX_PLAYERS_PER_ROOM: 8,
  /** Sala usada quando a mensagem de entrada não traz código (o cliente sempre manda o de ?sala=). */
  DEFAULT_ROOM: 'principal',
  /** Tamanho máximo do código da sala (caracteres: letras minúsculas, números e hífen). */
  ROOM_CODE_MAX_LEN: 16,
  /** Tamanho do código gerado pelo botão "Criar sala" (caracteres, F3-08; como no exemplo abc123). */
  ROOM_CODE_LEN: 6,
  /**
   * Letras e números usados no código gerado (F3-08): minúsculas e algarismos sem os que
   * confundem ao ler ou ditar (0 e o, 1, l e i).
   */
  ROOM_CODE_ALPHABET: 'abcdefghjkmnpqrstuvwxyz23456789',
  /** Tempo que o aviso "link copiado" fica na tela inicial (s, F3-08). */
  INVITE_COPIED_TIME: 2,
  /** Tamanho máximo do nome do jogador (caracteres). */
  PLAYER_NAME_MAX_LEN: 16,
  /** Intervalo do ping do cliente para o servidor saber que ele continua lá (s). */
  PING_INTERVAL: 2,
  /** Tempo sem nenhuma mensagem até o servidor tirar o jogador da sala (s). */
  TIMEOUT: 10,
  /** Espera do cliente antes de tentar reconectar quando o servidor cai (s). */
  RECONNECT_DELAY: 2,
  /** Maior mensagem aceita de um cliente (bytes). Acima disso a conexão é fechada. */
  MAX_MESSAGE_BYTES: 4096,
  /** Porta do servidor quando a variável de ambiente PORT não é dada. */
  DEFAULT_PORT: 8787,
  /** Envio do estado do próprio jogador pelo cliente (vezes por segundo, ROADMAP F3-02). */
  CLIENT_SEND_RATE: 20,
  /** Teto de banda da Fase 3 por jogador, somando o que envia e o que recebe (KB/s, ROADMAP F3-09). */
  BANDWIDTH_BUDGET: 50,
  /** Folga além dos limites do mapa antes de o servidor ignorar um estado (m). */
  POS_TOLERANCE: 5,
  /** Espaço acima da caixa mais alta do mapa que ainda conta como dentro do mapa (m). Pulos e plataformas de salto. */
  MAP_HEADROOM: 20,
  /** Folga na velocidade: aceita até este fator vezes MOVE.MAX_SPEED (e MOVE.MAX_FALL_SPEED na vertical). */
  SPEED_TOLERANCE: 1.1,
  /** Precisão da posição enviada (partes por metro): 100 = centímetros. */
  POS_SCALE: 100,
  /** Precisão da velocidade enviada (partes por m/s): 10 = décimos de m/s. */
  VEL_SCALE: 10,
  /** Precisão da mira enviada (partes por radiano): 1000 = milésimos de radiano. */
  ANGLE_SCALE: 1000,
  /** Tamanho máximo do código do mapa pedido na entrada da sala (caracteres). */
  MAP_ID_MAX_LEN: 16,
  /** Quantos snapshots recebidos o cliente guarda (para o movimento suave da F3-03). */
  SNAPSHOT_BUFFER: 32,
  /** Atraso do desenho dos outros jogadores: desenhados este tempo no passado, entre dois estados (s, ROADMAP F3-03). */
  INTERP_DELAY: 0.1,
  /** Tempo máximo andando pela última velocidade quando faltam estados novos; depois para (s, F3-03). */
  EXTRAPOLATE_MAX: 0.25,
  /** Distância entre dois estados seguidos que conta como teleporte: o desenho pula sem deslizar (m, F3-03). */
  SNAP_DISTANCE: 8,
  /** Estados mais velhos que isto (antes do mais novo) saem da fila de cada jogador (s, F3-03). */
  INTERP_BUFFER_TIME: 1,
  /** Parte do caminho que a estimativa do relógio do servidor anda a cada amostra (0 a 1, F3-03). Menor = mais suave. */
  CLOCK_SMOOTHING: 0.1,
  /** Diferença no relógio do servidor que troca a estimativa de uma vez em vez de suavizar (s, F3-03). */
  CLOCK_RESYNC: 1,
  /** Altura do nome flutuante acima do topo da cabeça do jogador remoto (m, F3-04). Sugestão da ficha. Provisório. */
  NAME_TAG_HEIGHT: 0.4,
  /** Folga na cadência dos tiros conferida pelo servidor, por causa da rede (s, F3-05). Sugestão da ficha. Provisório. */
  FIRE_INTERVAL_SLACK: 0.05,
  /**
   * Folga na distância do acerto e da origem do tiro conferidas pelo servidor (m, F3-05): o alvo foi
   * visto 100 ms no passado. Sugestão da ficha. Provisório. O servidor soma a velocidade do alvo
   * vezes (INTERP_DELAY + 1 / TICK_RATE), decisão provisória D3.
   */
  HIT_DISTANCE_SLACK: 3,
  /** Folga entre a velocidade informada no tiro e a do último estado de quem atirou (m/s, F3-05). Sugestão da ficha. Provisório. */
  SPEED_SLACK: 2,
  /**
   * Folga na altura do acerto para o servidor aceitar a cabeça (m, F3-05). A ficha pede "cabeça só
   * se possível" sem número: sugestão do executor. Provisório.
   */
  HEAD_HEIGHT_SLACK: 0.3,
  /**
   * Quanto o relógio de jogo do cliente pode passar o do servidor (s, F3-05, decisão provisória D2).
   * A cadência é medida na hora do cliente; isto impede "acelerar o relógio" para atirar mais rápido.
   * Sugestão do executor. Provisório.
   */
  CLIENT_CLOCK_SLACK: 0.25,
  /** Precisão da vida e do dano enviados pelo servidor (partes por ponto de vida): 10 = décimos (F3-05). */
  HEALTH_SCALE: 10,
  /**
   * Maior atraso de rede que o cliente informa ao servidor para o placar (ms, F3-07). Acima disso o
   * placar mostra este valor. Limite só contra números absurdos.
   */
  PING_REPORT_MAX: 9999,
  /** Duração padrão do teste de carga, npm run loadtest (min, ROADMAP F3-09). */
  LOADTEST_TIME: 10,
  /** Duração do teste de carga curto que roda no npm test e no CI (s, F3-09). Sugestão da ficha. Provisório. */
  LOADTEST_SHORT_TIME: 5,
  /** Intervalo entre as medidas parciais do teste de carga (s, F3-09). */
  LOADTEST_REPORT_INTERVAL: 10,
  /** A cada quantos disparos um jogador falso manda um pedido de acerto inválido de propósito (disparos, F3-09). */
  LOADTEST_INVALID_SHOT_EVERY: 10,
  /** Espera máxima para todos os jogadores falsos entrarem na sala (s, F3-09). */
  LOADTEST_CONNECT_TIMEOUT: 10,
  /** Sala usada pelo teste de carga (F3-09). */
  LOADTEST_ROOM: 'carga-teste',
  /** Mapa usado pelo teste de carga: o treino tem áreas de andar para os jogadores falsos (F3-09). */
  LOADTEST_MAP: 'treino',
  /**
   * Tinta UV na sala (F4-03): enquanto uma aura segura um bloco aceso, o servidor só reenvia o tempo
   * dele quando o fim que os jogos conhecem ficou para trás mais do que isto (s). Menor que
   * UV.UV_ACTIVE_TIME - UV.UV_WARN_TIME, para o bloco segurado nunca piscar nos jogos. Quando a aura
   * sai, o tempo exato vai na hora. Sugestão do executor. Provisório.
   */
  UV_HOLD_RESEND: 1,
  /**
   * Teste de carga com Tinta UV (F4-03): a cada quantos jogadores falsos um corre pelos blocos de
   * Tinta UV do mapa em vez de andar como alvo (jogadores). 2 = metade corre.
   */
  LOADTEST_UV_RUNNER_EVERY: 2,
  /** Velocidade dos jogadores falsos que correm pela Tinta UV no teste de carga (m/s, F4-03). Acima de UV.UV_AURA_MIN_SPEED. */
  LOADTEST_UV_SPEED: 20,
});

/** Placar (Tab) e feed de abates (F3-07). Sugestão da ficha. Provisório. */
export const SCOREBOARD = Object.freeze({
  /** Linhas do feed de abates na tela ao mesmo tempo (linhas). */
  KILL_FEED_MAX: 5,
  /** Tempo de cada linha do feed de abates na tela (s). */
  KILL_FEED_TIME: 5,
});

/**
 * Aura de luz negra e Tinta UV (Fase 4, GDD seção 3, Pilar 3). O GDD não dá estes números:
 * sugestões da ficha F4-01, provisórias até o dono decidir. A regra fica em shared/uv/aura.js.
 */
export const UV = Object.freeze({
  /** Velocidade horizontal limite: abaixo dela, sem aura (m/s). Sugestão: onde o velocímetro muda de cor (F1-18). */
  UV_AURA_MIN_SPEED: 15,
  /** Raio da aura bem na velocidade limite (m). A aura aparece de uma vez com este raio. */
  UV_AURA_RADIUS_MIN: 2,
  /** Velocidade horizontal em que o raio chega ao teto (m/s). Sugestão: igual a WEAPONS.DAMAGE_SPEED_FULL. */
  UV_AURA_FULL_SPEED: 30,
  /** Teto do raio da aura (m). */
  UV_AURA_RADIUS_MAX: 6,
  /**
   * Quanto tempo um bloco de Tinta UV fica aceso (sólido e visível) depois que a última aura sai
   * dele (s). Enquanto alguma aura encosta no bloco, o tempo recomeça (F4-02, provisório: o GDD
   * diz "alguns segundos").
   */
  UV_ACTIVE_TIME: 4,
  /**
   * Aviso antes de apagar (F4-04, GDD seção 11): nos últimos UV_WARN_TIME segundos acesos o bloco
   * pisca, para ninguém ser pego com o chão sumindo debaixo do pé (s). Número do GDD. Precisa ser
   * menor que UV_ACTIVE_TIME (senão o bloco piscaria com a aura ainda encostando).
   */
  UV_WARN_TIME: 1,
  /**
   * Ritmo do piscar no aviso (piscadas por segundo; cada piscada é meio tempo fraco e meio tempo
   * forte). Sugestão provisória da ficha F4-04. 0 = não pisca (base para a opção de reduzir
   * piscadas da F9-06).
   */
  UV_WARN_BLINK_RATE: 6,
  /**
   * Brilho do bloco na parte fraca do piscar, em fração do brilho aceso normal (0 a 1). Maior que 0:
   * o bloco nunca some de todo durante o aviso, só fica fraco (sugestão provisória da ficha F4-04).
   */
  UV_WARN_MIN_LEVEL: 0.35,
  /**
   * Validade do estado para a aura na sala (s, F4-03). O servidor ignora a aura de quem não manda
   * estado há mais que isto (aba escondida, jogo travado, sinal perdido): sem isso, um último estado
   * perto da Tinta UV seguraria os blocos acesos para sempre. O jogo manda estado 20 vezes por
   * segundo (NET.CLIENT_SEND_RATE), então 0,75 s são uns 15 envios perdidos.
   */
  UV_AURA_STATE_MAX_AGE: 0.75,
  /**
   * Bônus de Carga ao acender um bloco de Tinta UV que estava apagado (pontos, F4-06, GDD seção 3,
   * Pilar 1). Sugestão provisória da ficha: igual ao bônus do pulo na parede.
   */
  CHARGE_UV_BONUS: 5,
  /**
   * Máximo de bônus de Tinta UV por voo (bônus, F4-06). Zera ao tocar o chão, como o pulo na parede
   * (limite da "fazenda" de Carga, decisão do dono em 28/11). Sugestão provisória da ficha.
   */
  CHARGE_UV_BONUS_MAX: 3,
  /** Espera para o mesmo bloco dar bônus de novo ao mesmo jogador (s, F4-06). Sugestão provisória da ficha. */
  CHARGE_UV_BLOCK_INTERVAL: 10,
  /**
   * Rastro de pichação (F4-05, GDD seção 3, Pilar 3): velocidade horizontal a partir da qual o
   * jogador deixa marcas de tinta por onde passa (m/s). Sugestão provisória da ficha: igual à da aura
   * (UV_AURA_MIN_SPEED). A regra fica em shared/uv/trail.js.
   */
  TRAIL_MIN_SPEED: 15,
  /** Distância entre duas marcas seguidas do rastro (m, F4-05). Sugestão provisória da ficha. */
  TRAIL_SPACING: 1,
  /** Quanto tempo uma marca do rastro leva para sumir (s, F4-05). Sugestão provisória da ficha. */
  TRAIL_TIME: 8,
  /** Máximo de marcas de um jogador ao mesmo tempo; passou disso, a mais velha sai (marcas, F4-05). */
  TRAIL_MAX_MARKS: 200,
});

/**
 * Cores dadas aos jogadores da sala (F3-04), na ordem em que são entregues. As 4 primeiras são as
 * fluorescentes da ESTETICA.md (Rosa, Verde, Laranja, Ciano); as 4 seguintes (Amarelo, Roxo claro,
 * Vermelho, Branco) são a sugestão provisória da ficha F3-04 para chegar a 8. O dono pode trocar.
 */
export const PLAYER_COLORS = Object.freeze(['#ff2bd6', '#7dff3a', '#ff8a1f', '#22f2ff', '#ffe81f', '#b98aff', '#ff2a3d', '#f4f4ff']);

/** Desenho do jogador remoto (F3-04). Só visual; as medidas do corpo vêm da caixa de acerto (shared/combat/playerBox.js). */
export const REMOTE_VIEW = Object.freeze({
  /** Cor do contorno escuro em volta do corpo e da cabeça (hex). */
  OUTLINE_COLOR: '#050308',
  /** Espessura do contorno (m), somada em cada lado da peça. */
  OUTLINE_WIDTH: 0.04,
  /** Comprimento da marca de mira que sai do centro da cabeça (m). Passa da quina da cabeça em qualquer direção. */
  AIM_MARKER_LENGTH: 0.6,
  /** Espessura da marca de mira (m). */
  AIM_MARKER_WIDTH: 0.1,
  /**
   * Tamanho do nome na tela: altura da faixa do nome como fração da altura de visão a 1 m (sem
   * encolher com a distância). 0,06 com o campo de visão de 90° dá cerca de 3% da altura da tela,
   * legível a 40 m (teste de distância da ESTETICA.md).
   */
  NAME_TAG_SCREEN_SIZE: 0.06,
  /** Altura da letra no desenho do nome (pixels da textura). */
  NAME_TAG_FONT_PX: 48,
  /** Folga em volta do nome, em vezes a altura da letra. */
  NAME_TAG_PADDING: 0.3,
  /** Fundo escuro atrás do nome (cor CSS), para ler em qualquer cenário. */
  NAME_TAG_BACKGROUND: 'rgba(5, 3, 8, 0.65)',
  /** Captura de teste (?fantasma=1, só sem sala): distância dos jogadores falsos à frente do nascimento (m). */
  GHOST_DISTANCE: 6,
  /** Captura de teste: distância entre os dois jogadores falsos, de lado (m). */
  GHOST_SPACING: 2,
  /** Captura de teste: velocidade de lado do primeiro jogador falso, só para mostrar a aura (m/s, F4-01). Não move o boneco. */
  GHOST_SPEED: 25,
});

/** Cena de demonstração da Fase 0 (sai quando o mapa real chegar). */
export const DEMO = Object.freeze({
  /** Velocidade de giro do cubo de teste (rad/s). PI/2 = um quarto de volta por segundo. */
  CUBE_SPIN_SPEED: Math.PI / 2,
});
