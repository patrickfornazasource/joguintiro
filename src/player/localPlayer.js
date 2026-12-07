// Jogador local: junta a entrada de cada passo, roda a física compartilhada e guarda
// a posição anterior e a atual para a câmera interpolar entre passos.
// Sem Three.js e sem DOM: testável no Node (a câmera é atualizada em main.js).
import { PLAYER, VIEW, MOVE, CHARGE, WEAPONS, HEALTH } from '../../shared/constants.js';
import { createCharge, updateCharge, refillCharge } from '../../shared/combat/charge.js';
import { initHealth, stepHealth, chooseSpawn, applyDamage } from '../../shared/combat/health.js';
import { createRng } from '../../shared/combat/targets.js';
import { createWeapon, stepWeapon, fireWeapon, fireDischarge, stepBurst, burstActive, cancelBurst, aimDir, weaponCost, stepCans, selectSlot, cycleWeapon, switching, applyWeaponImpulse } from '../../shared/combat/weapons.js';
import { endWallrun } from '../../shared/physics/wallrun.js';
import { endRail } from '../../shared/physics/rail.js';
import { createPlayer, stepPlayer, emptyInput } from '../../shared/physics/player.js';
import { createStepSmoother } from '../core/stepSmoothing.js';
import { critSpring, springKick } from '../core/spring.js';
import { rightOf } from '../../shared/physics/move.js';
import { CAMERA, HUD, SPEED_LINES } from '../config/camera.js';
import { isSolid } from '../../shared/physics/collide.js';
import { BOX_TYPES } from '../../shared/maps/format.js';

/** Chave do localStorage para o campo de visão escolhido. */
export const FOV_STORAGE_KEY = 'luzNegra.fov';

/**
 * Campo de visão base: ?fov= no endereço (e salvo), senão o salvo, senão o padrão.
 * Aceita de CAMERA.FOV_MIN_ALLOWED a CAMERA.FOV_MAX_ALLOWED graus.
 */
export function resolveFov(search, storage) {
  const valid = (v) => {
    const n = Number(v);
    return v !== null && v !== '' && Number.isFinite(n) && n >= CAMERA.FOV_MIN_ALLOWED && n <= CAMERA.FOV_MAX_ALLOWED ? n : null;
  };
  const fromUrl = valid(new URLSearchParams(search).get('fov'));
  if (fromUrl !== null) {
    try {
      storage?.setItem(FOV_STORAGE_KEY, String(fromUrl));
    } catch {
      // sem localStorage: vale só nesta sessão
    }
    return fromUrl;
  }
  let saved = null;
  try {
    saved = valid(storage?.getItem(FOV_STORAGE_KEY));
  } catch {
    saved = null;
  }
  return saved ?? CAMERA.FOV_BASE;
}

/**
 * Campo de visão alvo para uma velocidade horizontal: abre até FOV_MAX em FOV_MAX_AT_SPEED.
 * `scale`: quanto do abrir vale (1 = inteiro; a opção de reduzir efeitos usa CAMERA.REDUCED.FOV).
 */
export function fovForSpeed(speed, base = CAMERA.FOV_BASE, scale = 1) {
  const k = Math.max(0, Math.min(1, speed / CAMERA.FOV_MAX_AT_SPEED));
  return base + (CAMERA.FOV_MAX - CAMERA.FOV_BASE) * k * scale;
}

/** Chave do localStorage para a opção de reduzir efeitos de câmera (F5-09). */
export const REDUCE_FX_STORAGE_KEY = 'luzNegra.reduzirEfeitos';

/**
 * Opção "reduzir efeitos de câmera" (F5-09, acessibilidade): ?reduzir-efeitos=1 (ou ?reduzir=1) liga e
 * ?reduzir-efeitos=0 (ou ?reduzir=0) desliga (e fica salvo); sem nada no endereço, vale o salvo; padrão desligada.
 */
export function resolveReduceFx(search, storage) {
  const params = new URLSearchParams(search);
  const v = params.get('reduzir-efeitos') ?? params.get('reduzir');
  if (v === '1' || v === '0') {
    try {
      storage?.setItem(REDUCE_FX_STORAGE_KEY, v);
    } catch {
      // sem localStorage: vale só nesta sessão
    }
    return v === '1';
  }
  try {
    return storage?.getItem(REDUCE_FX_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Força das linhas de velocidade (F5-09), de 0 (nenhuma) a 1 (inteiras): começam em
 * SPEED_LINES.MIN_SPEED (15 m/s, ESTETICA.md) e ficam inteiras em FULL_SPEED.
 */
export function speedLinesAmount(speed, scale = 1, cfg = SPEED_LINES) {
  if (!(speed > cfg.MIN_SPEED)) return 0;
  const span = cfg.FULL_SPEED - cfg.MIN_SPEED;
  const k = span > 0 ? Math.min(1, (speed - cfg.MIN_SPEED) / span) : 1;
  return k * scale;
}

/**
 * Inclinação nas curvas (F5-09, rad): para o lado para onde a visão gira (como ao andar de lado:
 * curva para a direita inclina para a direita, valor negativo), proporcional ao giro e só em
 * velocidade (de TURN_TILT_MIN_SPEED até inteira em TURN_TILT_FULL_SPEED).
 * @param {number} yawRate giro da visão (rad/s; positivo = para a esquerda)
 * @param {number} speed velocidade horizontal (m/s)
 */
export function turnTiltTarget(yawRate, speed, cfg = CAMERA) {
  const span = cfg.TURN_TILT_FULL_SPEED - cfg.TURN_TILT_MIN_SPEED;
  const sk = span > 0 ? Math.max(0, Math.min(1, (speed - cfg.TURN_TILT_MIN_SPEED) / span)) : speed >= cfg.TURN_TILT_MIN_SPEED ? 1 : 0;
  if (!(sk > 0) || !Number.isFinite(yawRate)) return 0;
  const rk = Math.max(-1, Math.min(1, yawRate / cfg.TURN_TILT_FULL_RATE));
  return cfg.TURN_TILT_MAX * rk * sk;
}

/**
 * Inclinação do pulo de parede (F5-09, rad) `left` segundos antes de acabar: vai até WALL_JUMP_TILT
 * para o lado do pulo e volta, em WALL_JUMP_TILT_TIME. `side`: 1 = pulou para a esquerda, -1 = para
 * a direita (mesmo sentido do andar de lado).
 */
export function wallJumpTilt(left, side, cfg = CAMERA) {
  if (!(left > 0) || !side || !(cfg.WALL_JUMP_TILT_TIME > 0)) return 0;
  const k = Math.min(1, left / cfg.WALL_JUMP_TILT_TIME); // 1 no pulo, 0 no fim
  return Math.sign(side) * cfg.WALL_JUMP_TILT * Math.sin(Math.PI * (1 - k));
}

/** Faixa do velocímetro: 0 normal, 1 acima de 15 m/s, 2 acima de 25 m/s. */
export function speedTier(speed) {
  if (speed > HUD.SPEED_TIER_2) return 2;
  if (speed > HUD.SPEED_TIER_1) return 1;
  return 0;
}

/** Inclinação ao andar de lado no chão (rad): para o lado do movimento (D: direita). */
export function strafeTiltTarget(player, moveX) {
  if (!player.onGround || player.sliding || !moveX) return 0;
  return -Math.sign(moveX) * CAMERA.STRAFE_TILT;
}

/**
 * Altura do olho ao agachar ou deslizar: mola amortecida (sem passar do alvo). Começa e termina
 * devagar, sem o tranco do primeiro quadro que a descida exponencial dava ao entrar no deslize
 * correndo. `rate` (1/s) é VIEW.CROUCH_SMOOTH_RATE. Devolve { h, v } (altura e velocidade).
 */
export function crouchEyeStep(h, v, target, dt, rate = VIEW.CROUCH_SMOOTH_RATE) {
  const steps = Math.max(1, Math.ceil(Math.max(0, dt) / (1 / 120)));
  const sdt = Math.max(0, dt) / steps;
  for (let i = 0; i < steps; i++) {
    v += (rate * rate * (target - h) - 2 * rate * v) * sdt;
    h += v * sdt;
  }
  if (Math.abs(target - h) < 1e-4 && Math.abs(v) < 1e-3) return { h: target, v: 0 };
  return { h, v };
}

/** Profundidade do afundamento ao pousar de uma queda de `height` m (0 até 3 m). */
export function landDipDepth(height) {
  if (height <= CAMERA.LAND_DIP_MIN_HEIGHT) return 0;
  return CAMERA.LAND_DIP_DEPTH * Math.min(1, height / CAMERA.LAND_DIP_FULL_HEIGHT);
}

/**
 * Inclinação alvo da câmera (rad): correndo na parede, inclina para o lado oposto a ela,
 * proporcional a quanto a parede está de lado (de frente ou de costas não inclina).
 * Positivo = cabeça para a esquerda (parede à direita).
 */
export function wallrunTiltTarget(player, yaw) {
  if (!player.wallrun) return 0;
  const n = player.wallrun.normal;
  const r = rightOf(yaw);
  const wallOnRight = -(n.x * r.x + n.z * r.z); // 1 = parede bem à direita, -1 = à esquerda
  return VIEW.WALLRUN_TILT * wallOnRight;
}

/** Chave do localStorage para a sensibilidade escolhida. */
export const SENS_STORAGE_KEY = 'luzNegra.sens';

/** Sensibilidade válida? (número positivo e não absurdo) */
function validSens(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 && n < 0.1 ? n : null;
}

/**
 * Sensibilidade do mouse: ?sens= no endereço (e salva), senão a salva, senão a padrão.
 * @param {string} search ex.: '?sens=0.003'
 * @param {Storage|null} storage
 */
export function resolveSensitivity(search, storage) {
  const fromUrl = validSens(new URLSearchParams(search).get('sens'));
  if (fromUrl !== null) {
    try {
      storage?.setItem(SENS_STORAGE_KEY, String(fromUrl));
    } catch {
      // sem localStorage: vale só nesta sessão
    }
    return fromUrl;
  }
  let saved = null;
  try {
    saved = validSens(storage?.getItem(SENS_STORAGE_KEY));
  } catch {
    saved = null;
  }
  return saved ?? VIEW.MOUSE_SENSITIVITY;
}

/** Mantém o pitch entre -MAX_PITCH e +MAX_PITCH. */
export function clampPitch(pitch) {
  return Math.max(-VIEW.MAX_PITCH, Math.min(VIEW.MAX_PITCH, pitch));
}

/** Monta a entrada de um passo (formato de shared/physics/player.js) a partir do teclado. */
export function buildInput(keys, yaw, pitch) {
  const axis = (pos, neg) => (keys.isDown(pos) ? 1 : 0) - (keys.isDown(neg) ? 1 : 0);
  return {
    ...emptyInput(),
    moveX: axis('right', 'left'),
    moveZ: axis('forward', 'back'),
    yaw,
    pitch,
    jump: keys.isDown('jump'),
    jumpPressed: keys.pressed('jump'),
    crouch: keys.isDown('crouch'),
    crouchPressed: keys.pressed('crouch'),
    dashPressed: keys.pressed('dash'),
  };
}

/**
 * Retângulo (no plano) que cobre todas as caixas sólidas do mapa, paredes externas inclusive.
 * Quem passa dele saiu do mapa. Mapa sem caixas: sem limite. A Tinta UV fica de fora (acende e
 * apaga, F4-02): o limite do mapa não muda no meio do jogo.
 */
export function mapArea(map) {
  const solid = (map?.boxes ?? []).filter((b) => b.type !== BOX_TYPES.UV && isSolid(b));
  if (!solid.length) return null;
  return {
    minX: Math.min(...solid.map((b) => b.min.x)),
    maxX: Math.max(...solid.map((b) => b.max.x)),
    minZ: Math.min(...solid.map((b) => b.min.z)),
    maxZ: Math.max(...solid.map((b) => b.max.z)),
  };
}

/**
 * Põe a vida cheia no jogador. Chegar a 0 mata (F2-09): RESPAWN_DELAY depois, renasce no ponto
 * mais longe dos alvos vivos. Renascer (morte, R ou queda) volta com a vida e a Carga cheias.
 */
function withHealth(p) {
  return initHealth(p, PLAYER.MAX_HEALTH);
}

/**
 * Cria o jogador local.
 * @param {{ map: object, spawnIndex?: number, sensitivity?: number, fovBase?: number, move?: object }} opts
 *   move: números do movimento (padrão MOVE). O painel de ajuste (F1-20) passa uma cópia
 *   editável; mudar um valor nela vale no passo seguinte.
 *   chargeCfg: números da Carga (padrão CHARGE; o painel F4 passa uma cópia editável, F2-01).
 *   weaponsCfg: números das armas (padrão WEAPONS, F2-02). targets: alvos que o tiro pode acertar
 *   (e os inimigos de quem o renascimento foge, F2-09). healthCfg: vida e renascimento (padrão HEALTH).
 *   reduceFx: opção de reduzir efeitos de câmera (F5-09); quality: qualidade gráfica ('baixa' reduz
 *   os efeitos de câmera, CAMERA.LOW_QUALITY). Dá para trocar os dois depois (`reduceFx`, `quality`).
 */
export function createLocalPlayer({ map, spawnIndex = 0, sensitivity = VIEW.MOUSE_SENSITIVITY, fovBase = CAMERA.FOV_BASE, reduceFx = false, quality = 'alta', move = MOVE, chargeCfg = CHARGE, weaponsCfg = WEAPONS, targets = [], healthCfg = HEALTH }) {
  let spawn = map.spawns[spawnIndex] ?? map.spawns[0];
  let lastGround = { x: spawn.x, z: spawn.z }; // último lugar onde pisou no chão
  const smoother = createStepSmoother(move);
  const area = mapArea(map);
  let outOfMap = 0; // vezes que saiu do mapa e voltou (rede de segurança)
  let player = withHealth(createPlayer(spawn, move));
  const charge = createCharge(chargeCfg); // Carga Cinética (F2-01): começa cheia
  const weapon = createWeapon('rifle'); // começa no Rifle; troca com as teclas 1 a 4 ou a roda (F2-08)
  const shooter = { player, charge, weapon, projectiles: [] }; // latas em voo (F2-07)
  let lastExplosion = null; // resultado da última explosão de lata (painel F3)
  let lastShot = null; // resultado do último tiro (painel F3)
  let lastDischarge = null; // resultado da última Descarga (painel F3)
  let prev = { ...player.pos };
  let yaw = spawn.yaw ?? 0;
  let pitch = 0;
  let respawns = 0;
  let deaths = 0; // mortes por falta de vida (F2-09)
  let deathTimer = null; // morto: tempo até renascer (s); vivo: null
  const spawnRng = createRng(1); // sorteio entre pontos de nascimento empatados (semente fixa)
  let eyeHeight = PLAYER.EYE_HEIGHT; // altura do olho mostrada (suavizada ao agachar/levantar)
  let eyeVel = 0; // velocidade da altura do olho (m/s), da mola de crouchEyeStep
  let roll = 0; // inclinação da câmera (rad), suavizada (corrida na parede)
  let fov = fovBase; // campo de visão mostrado (suavizado), abre com a velocidade (F1-18)
  let moveX = 0; // tecla de lado do último passo (para a inclinação ao andar de lado)
  let airPeak = null; // ponto mais alto desde que saiu do chão (para o afundamento ao pousar)
  const dip = { p: 0, v: 0 }; // afundamento da câmera ao pousar de alto (mola: desce e volta)
  let dipKick = 0; // parte do afundamento que ainda vai entrar na mola
  let lastYaw = null; // yaw do quadro anterior (giro da visão, para a inclinação nas curvas)
  let yawRate = 0; // giro da visão medido e suavizado (rad/s)
  let tiltBase = 0; // inclinação suavizada sem o pulo de parede (rad)
  const tiltS = { p: 0, v: 0 }; // mola da inclinação (continua de onde estava ao trocar de alvo)
  const fovS = { p: fovBase, v: 0 }; // mola do campo de visão
  const kick = { left: 0, side: 0 }; // inclinação do pulo de parede (F5-09)
  // Sala online (F3-05): quem decide a vida, as mortes e o renascimento é o servidor. O cliente
  // calcula o tiro (contra os outros jogadores, remoteTargets) sem tirar vida de ninguém.
  let online = false;
  let remoteTargets = [];
  /** Alvos do tiro e da Lata: os outros jogadores na sala online, os alvos de treino no jogo sozinho. */
  const world = () => (online ? { map, targets: remoteTargets, dealDamage: false } : { map, targets });

  /** Ponto de nascimento mais perto de (x, z) no plano. */
  function nearestSpawn(x, z) {
    let best = spawn;
    let bestD = Infinity;
    for (const s of map.spawns) {
      const d = (s.x - x) ** 2 + (s.z - z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  }

  /**
   * Renasce num ponto. Padrão: o mais perto do último lugar onde pisou no chão (F1-19): quem cai
   * num fosso volta à estação em que estava, e não à seguinte (que pode estar mais perto do buraco).
   */
  function respawn(at = nearestSpawn(lastGround.x, lastGround.z)) {
    spawn = at;
    lastGround = { x: at.x, z: at.z };
    player = withHealth(createPlayer(spawn, move));
    shooter.player = player;
    shooter.projectiles = [];
    refillCharge(charge, chargeCfg); // GDD seção 11: renasce com Carga cheia
    cancelBurst(weapon); // morrer ou renascer corta a rajada (F2-02b)
    prev = { ...player.pos };
    smoother.reset();
    eyeHeight = PLAYER.EYE_HEIGHT;
    eyeVel = 0;
    roll = 0;
    tiltBase = 0;
    yawRate = 0;
    lastYaw = null;
    kick.left = 0;
    fov = fovBase;
    airPeak = null;
    dip.p = 0;
    dip.v = 0;
    dipKick = 0;
    tiltS.p = 0;
    tiltS.v = 0;
    fovS.v = 0;
    yaw = spawn.yaw ?? 0;
    pitch = 0;
    deathTimer = null;
    respawns++;
  }

  /**
   * Acabou de morrer (F2-09): corta a rajada, tira as latas em voo e começa a
   * contar RESPAWN_DELAY.
   */
  function onDeath() {
    deaths++;
    deathTimer = healthCfg.RESPAWN_DELAY;
    cancelBurst(weapon);
    shooter.projectiles = [];
  }

  /**
   * Sala online: caiu do mapa (ou saiu dele). Fica morto e põe o evento 'fell' para o servidor
   * saber; o renascimento vem do servidor (serverRespawn).
   */
  function fellOnline() {
    applyDamage(player, player.health, null);
    player.events.push({ type: 'fell' });
    onDeath();
  }

  /**
   * Quanto sobra de um efeito de câmera: 1 normal; com a opção de reduzir, o de CAMERA.REDUCED; na
   * qualidade baixa, o de CAMERA.LOW_QUALITY (vale o menor).
   */
  const fxScale = (key) => Math.min(api.reduceFx ? CAMERA.REDUCED[key] : 1, api.quality === 'baixa' ? CAMERA.LOW_QUALITY[key] : 1);

  const api = {
    /** Opção "reduzir efeitos de câmera" ligada (F5-09). */
    reduceFx: !!reduceFx,
    /** Qualidade gráfica ('baixa', 'media', 'alta'); na baixa os efeitos de câmera diminuem (F5-09). */
    quality,
    /** Força das linhas de velocidade agora (0 a 1, F5-09). */
    get speedLines() {
      return speedLinesAmount(Math.hypot(player.vel.x, player.vel.z), fxScale('SPEED_LINES'));
    },
    /** Giro da visão medido (rad/s, suavizado), para a inclinação nas curvas. */
    get yawRate() {
      return yawRate;
    },
    get player() {
      return player;
    },
    get yaw() {
      return yaw;
    },
    /** Campo de visão base, parado (graus): ?fov= ou o padrão. */
    fovBase,
    /** Campo de visão para desenhar (graus), atualizado em eye(). */
    get fov() {
      return fov;
    },
    /** Velocidade horizontal atual (m/s), para o velocímetro. */
    get speed() {
      return Math.hypot(player.vel.x, player.vel.z);
    },
    /** Afundamento atual da câmera ao pousar (m, positivo = para baixo). */
    get landDip() {
      return Math.max(0, dip.p) * fxScale('LAND_DIP'); // mola: desce e volta, sem recomeçar do zero
    },
    /** Inclinação da câmera para desenhar (rad), atualizada em eye(). */
    get roll() {
      return roll;
    },
    get pitch() {
      return pitch;
    },
    get respawns() {
      return respawns;
    },
    /** Morto agora (vida chegou a 0), esperando renascer (F2-09). */
    get dead() {
      return player.dead === true;
    },
    /**
     * Tempo até renascer (s), só morto; vivo: null. Morto por um dano de fora do passo, antes do
     * passo seguinte começar a contar, já vale RESPAWN_DELAY (nunca null morto: a tela e o painel
     * leem este número a cada quadro, e um quadro pode vir antes do passo).
     */
    get respawnIn() {
      if (!player.dead) return null;
      return deathTimer ?? healthCfg.RESPAWN_DELAY;
    },
    /** Mortes por falta de vida (cair do mapa não conta). */
    get deaths() {
      return deaths;
    },
    /** Números da vida e do renascimento em uso (HEALTH, ou a cópia do painel de ajuste). */
    healthCfg,
    /** Vezes que passou das paredes externas e voltou para a estação (rede de segurança). */
    get outOfMap() {
      return outOfMap;
    },
    /** Números do movimento em uso (MOVE, ou a cópia do painel de ajuste). */
    move,
    /** Carga Cinética (F2-01): { value, rate }. */
    charge,
    /** Números da Carga em uso (CHARGE, ou a cópia do painel de ajuste). */
    chargeCfg,
    /** Arma atual (F2-02): { id, cooldown }. */
    weapon,
    /** Números das armas em uso (WEAPONS, ou a cópia do painel de ajuste). */
    weaponsCfg,
    /** Resultado do último tiro (dano, acerto), ou null. */
    get lastShot() {
      return lastShot;
    },
    /** Resultado da última Descarga (Carga gasta, empurrão, dano), ou null (F2-03). */
    get lastDischarge() {
      return lastDischarge;
    },
    /** Latas em voo (F2-07), para desenhar. */
    get projectiles() {
      return shooter.projectiles;
    },
    /** Resultado da última explosão de lata (dano, quem pegou), ou null (F2-07). */
    get lastExplosion() {
      return lastExplosion;
    },
    /** Origem e direção da mira agora: o olho do jogador e para onde ele olha. */
    aim() {
      const eye = player.crouching ? PLAYER.CROUCH_EYE_HEIGHT : PLAYER.EYE_HEIGHT;
      return { origin: { x: player.pos.x, y: player.pos.y + eye, z: player.pos.z }, dir: aimDir(yaw, pitch) };
    },
    /**
     * Volta ao ponto de nascimento (estação) mais perto de onde está agora (tecla R). Morto: nada.
     * Na sala online também nada (decisão provisória D6: seria fuga e cura grátis).
     */
    respawnNearest() {
      if (player.dead || online) return;
      respawn(nearestSpawn(player.pos.x, player.pos.z));
    },
    /** Está na sala online (F3-05)? */
    get online() {
      return online;
    },
    /**
     * Liga ou desliga as regras da sala online (F3-05). Desligar (conexão caiu) volta às regras do
     * jogo sozinho: morto, renasce sozinho depois de RESPAWN_DELAY (ninguém fica morto para sempre).
     */
    setOnline(value) {
      online = !!value;
      if (!online) remoteTargets = [];
    },
    /** Outros jogadores que o tiro pode acertar agora (caixas de playerBox com o id). */
    setRemoteTargets(list) {
      remoteTargets = online ? list : [];
    },
    /** Vida mandada pelo servidor (dano e regeneração). Morto, ou 0, não muda nada: a morte vem em serverDeath. */
    setHealth(hp) {
      if (!online || player.dead || !(hp > 0)) return;
      player.health = Math.min(player.maxHealth ?? PLAYER.MAX_HEALTH, hp);
    },
    /** O servidor decidiu que o jogador morreu: fica morto (a tela de morte já existente) até serverRespawn. */
    serverDeath() {
      if (player.dead) return;
      applyDamage(player, player.health, null);
      onDeath();
    },
    /** O servidor escolheu onde renascer: vida e Carga cheias, rajada e latas cortadas. */
    serverRespawn(pos, yaw = 0) {
      respawn({ x: pos.x, y: pos.y, z: pos.z, yaw });
    },
    /** Empurrão da explosão de uma Lata de outro jogador (D4), mandado pelo servidor. */
    applyServerImpulse(impulse) {
      if (player.dead || !impulse) return;
      if (player.wallrun) endWallrun(player);
      if (player.rail) endRail(player, 'explosion');
      applyWeaponImpulse(player, impulse, weaponsCfg, move);
    },
    sensitivity,

    /** Gira a visão pelo movimento do mouse (pixels). Chamar a cada quadro. */
    look(dx, dy) {
      yaw -= dx * this.sensitivity; // mouse para a direita gira para a direita
      pitch = clampPitch(pitch - dy * this.sensitivity); // mouse para cima olha para cima
    },

    /** Um passo fixo de simulação. */
    step(keys, dt) {
      // Morto (F2-09): parado, sem atirar, até RESPAWN_DELAY passar; aí renasce no ponto de
      // nascimento mais longe dos alvos vivos, com vida e Carga cheias. Sem proteção ao renascer.
      if (player.dead) {
        player.events = [];
        prev = { ...player.pos };
        // Dano de fora do passo (ex.: servidor, teste): começa a contar agora.
        if (deathTimer === null) {
          onDeath();
          return;
        }
        deathTimer = Math.max(0, deathTimer - dt);
        // Online o renascimento vem do servidor (o relógio aqui só mostra quanto falta).
        if (!online && deathTimer <= 1e-9) respawn(chooseSpawn(map.spawns, targets, spawnRng));
        return;
      }
      const input = buildInput(keys, yaw, pitch);
      player.yaw = yaw;
      player.pitch = pitch;
      moveX = input.moveX;
      prev = { ...player.pos };
      const wasOnGround = player.onGround;
      const vx0 = player.vel.x;
      const vz0 = player.vel.z;
      stepPlayer(player, input, map, dt, move);
      // F5-09: pulo de parede inclina a câmera para o lado do empurrão (a mudança de velocidade).
      if (player.events.some((e) => e.type === 'wallJump' || e.type === 'wallrunJump')) {
        const r = rightOf(yaw);
        const lat = (player.vel.x - vx0) * r.x + (player.vel.z - vz0) * r.z; // + = empurrão para a direita
        if (Math.abs(lat) > 1e-6) {
          kick.left = CAMERA.WALL_JUMP_TILT_TIME;
          kick.side = -Math.sign(lat); // direita = negativo, como ao andar de lado
        }
      }
      updateCharge(charge, player, dt, chargeCfg, move); // depois da física: lê velocidade e eventos
      // Tiro (F2-02, rajada F2-02b): os tiros que faltam da rajada saem na hora deles, com a mira
      // deste passo. Segurar o botão começa outra rajada quando a espera acaba. Sem Carga, só o
      // aperto avisa (evento dryFire), para não repetir o aviso a cada passo.
      stepWeapon(weapon, dt);
      // Troca de arma (F2-08): teclas 1 a 4 (a 4 é a Sniper de Carga, F2-13) ou a roda do
      // mouse (para baixo = próxima). Trocar corta a rajada e dá WEAPON_SWITCH_TIME sem atirar.
      const slot = [1, 2, 3, 4].find((n) => keys.pressed(`weapon${n}`));
      if (slot) selectSlot(weapon, slot, weaponsCfg);
      else cycleWeapon(weapon, keys.wheelDir?.() ?? 0, weaponsCfg);
      if (!online) stepHealth(player, dt, healthCfg); // a vida volta depois de HEALTH_REGEN_DELAY s sem dano (online: no servidor)
      for (const x of stepCans(shooter, world(), dt, weaponsCfg, move)) lastExplosion = x;
      // A própria Lata pode matar (metade do dano em quem atira): morto, não atira mais.
      if (player.dead) {
        onDeath();
        return;
      }
      for (const s of stepBurst(shooter, this.aim(), world(), weaponsCfg, move)) lastShot = s;
      const wantsFire = keys.isDown('fire');
      // A Sniper (F2-13) atira como as outras: o tiro sai na hora ao clicar, sem tempo de carga.
      if (wantsFire && !switching(weapon) && weapon.cooldown <= 1e-9 && !burstActive(weapon) && (keys.pressed('fire') || charge.value + 1e-9 >= weaponCost(weapon.id, weaponsCfg))) {
        const shot = fireWeapon(shooter, this.aim(), world(), weaponsCfg, move);
        // A Lata não é tiro de raio (sem dano na hora): o resultado dela vai para lastExplosion.
        if (shot.fired && !shot.projectile) lastShot = shot;
      }
      // Descarga (F2-03): um disparo por clique do botão direito. Abaixo do mínimo, só o aviso (dryFire).
      if (keys.pressed('altFire')) {
        const d = fireDischarge({ player, charge, weapon }, this.aim(), world(), weaponsCfg, move);
        if (d.fired) lastDischarge = d;
      }
      // Afundamento ao pousar de alto (> 3 m): mede a queda desde o ponto mais alto no ar.
      if (!player.onGround) airPeak = Math.max(airPeak ?? player.pos.y, player.pos.y);
      if (player.onGround && !wasOnGround && airPeak !== null) {
        const depth = landDipDepth(airPeak - player.pos.y);
        if (depth > 0) dipKick += depth; // entra na mola em ~LAND_DIP_IN s (sem tranco no primeiro quadro)
        airPeak = null;
      }
      if (player.onGround) {
        airPeak = null;
        lastGround = { x: player.pos.x, z: player.pos.z };
      }
      // Online (F3-05), cair ou sair do mapa é morte avisada ao servidor; sozinho, volta para a estação.
      if (player.pos.y < -PLAYER.RESPAWN_FALL_DEPTH) {
        if (online) fellOnline();
        else respawn();
      }
      // Rede de segurança (F1-20): com números extremos no painel de ajuste, um pulo pode passar
      // por cima das paredes externas. Quem sai do mapa volta para a estação onde estava.
      else if (area && (player.pos.x < area.minX || player.pos.x > area.maxX || player.pos.z < area.minZ || player.pos.z > area.maxZ)) {
        outOfMap++;
        if (online) fellOnline();
        else respawn();
      }
    },

    /**
     * Posição do olho para desenhar: interpola entre o passo anterior e o atual
     * (alpha de 0 a 1, vindo do laço) e suaviza a subida de degraus.
     */
    eye(alpha, frameDt) {
      const lerp = (a, b) => a + (b - a) * alpha;
      const feetY = smoother.update(lerp(prev.y, player.pos.y), player.onGround, frameDt);
      // Agachar/deslizar: a física muda a altura de uma vez; a câmera desce/sobe suavemente.
      const target = player.crouching ? PLAYER.CROUCH_EYE_HEIGHT : PLAYER.EYE_HEIGHT;
      const eyeStep = crouchEyeStep(eyeHeight, eyeVel, target, Math.min(0.1, Math.max(0, frameDt)));
      eyeHeight = eyeStep.h;
      eyeVel = eyeStep.v;
      const fdt = Math.max(0, frameDt);
      const speed = Math.hypot(player.vel.x, player.vel.z);
      // Giro da visão (F5-09): mede quanto o yaw mudou neste quadro e suaviza (tira o tremido do mouse).
      if (lastYaw !== null && fdt > 0) {
        const raw = (yaw - lastYaw) / fdt;
        yawRate += (raw - yawRate) * (1 - Math.exp(-CAMERA.TURN_RATE_SMOOTH_RATE * fdt));
      }
      lastYaw = yaw;
      // Inclinação: corrida na parede (lado oposto à parede); fora dela, andar de lado no chão
      // (±1,5°) mais a curva em velocidade (F5-09), até TILT_LIMIT.
      const wallTilt = wallrunTiltTarget(player, yaw);
      const free = strafeTiltTarget(player, moveX) + turnTiltTarget(yawRate, speed);
      const tiltScale = fxScale('TILT');
      const tilt = (wallTilt !== 0 ? wallTilt : Math.max(-CAMERA.TILT_LIMIT, Math.min(CAMERA.TILT_LIMIT, free))) * tiltScale;
      // Campo de visão abre com a velocidade (F1-18).
      const fovTarget = fovForSpeed(speed, fovBase, fxScale('FOV'));
      // Molas criticamente amortecidas: começam e terminam sem tranco, iguais a 60 e 144 Hz.
      fovS.p = fov;
      fov = critSpring(fovS, fovTarget, CAMERA.FOV_SPRING, fdt);
      if (Math.abs(fovTarget - fov) < 1e-3 && Math.abs(fovS.v) < 1e-2) fov = fovS.p = fovTarget;
      if (dipKick > 0) {
        const part = CAMERA.LAND_DIP_IN > 0 ? dipKick * (1 - Math.exp(-fdt / CAMERA.LAND_DIP_IN)) : dipKick;
        springKick(dip, part, CAMERA.LAND_DIP_SPRING);
        dipKick = dipKick - part < 1e-5 ? 0 : dipKick - part;
      }
      critSpring(dip, 0, CAMERA.LAND_DIP_SPRING, fdt);
      tiltS.p = tiltBase;
      tiltBase = critSpring(tiltS, tilt, CAMERA.TILT_SPRING, fdt);
      if (Math.abs(tilt - tiltBase) < 1e-5 && Math.abs(tiltS.v) < 1e-4) tiltBase = tiltS.p = tilt;
      // Pulo de parede (F5-09): vai e volta por cima da inclinação suavizada.
      kick.left = Math.max(0, kick.left - fdt);
      roll = tiltBase + wallJumpTilt(kick.left, kick.side) * tiltScale;
      return {
        x: lerp(prev.x, player.pos.x),
        y: feetY + eyeHeight - this.landDip,
        z: lerp(prev.z, player.pos.z),
      };
    },
  };
  return api;
}
