// Números do movimento ajustáveis ao vivo (F1-20). Código puro: sem DOM, sem Three.js.
// Lista cada valor de MOVE com nome em português, unidade e grupo, calcula a faixa dos controles
// (de TUNING.MIN_FACTOR x a TUNING.MAX_FACTOR x o padrão) e limpa valores vindos de fora
// (painel, valores salvos no navegador): fora da faixa é cortado, inválido volta ao padrão.
// O painel em si (lil-gui) fica em src/ui/tuning.js.
import { MOVE, CHARGE, WEAPONS, TARGETS, HEALTH, TUNING } from './constants.js';

/** Tipos de valor: número livre, inteiro (contagens) ou fração de 0 a 1. */
const NUM = 'número';
const INT = 'inteiro';
const FRAC = 'fração';
/** Chave de ligar e desligar (F3-06): 0 = desligado, 1 = ligado. O painel mostra uma caixa de marcar. */
export const BOOL = 'ligado/desligado';

/**
 * Grupos do painel, na ordem em que aparecem. Cada item: [chave em MOVE, nome, unidade, tipo].
 * Toda chave de MOVE precisa aparecer aqui (um teste confere).
 */
export const TUNING_GROUPS = Object.freeze([
  {
    name: 'Chão',
    items: [
      ['WALK_SPEED', 'Velocidade de andar', 'm/s', NUM],
      ['GROUND_ACCEL', 'Aceleração no chão', '1/s', NUM],
      ['FRICTION', 'Atrito no chão', '1/s', NUM],
      ['STOP_SPEED', 'Velocidade de parada', 'm/s', NUM],
      ['CROUCH_SPEED', 'Velocidade agachado', 'm/s', NUM],
      ['STEP_HEIGHT', 'Altura de degrau', 'm', NUM],
      ['STEP_SMOOTH_RATE', 'Suavidade da câmera no degrau', '1/s', NUM],
      ['MAX_SPEED', 'Velocidade máxima (vale para tudo)', 'm/s', NUM],
    ],
  },
  {
    name: 'Pulo',
    items: [
      ['JUMP_SPEED', 'Força do pulo', 'm/s', NUM],
      ['JUMP_STEER_ACCEL', 'Direção no instante do pulo', '1/s', NUM],
      ['GRAVITY', 'Gravidade', 'm/s²', NUM],
      ['MAX_FALL_SPEED', 'Velocidade máxima de queda', 'm/s', NUM],
      ['COYOTE_TIME', 'Tolerância de borda', 's', NUM],
      ['JUMP_BUFFER', 'Pulo antecipado', 's', NUM],
      ['AIR_JUMPS', 'Pulos duplos', 'pulos', INT],
      ['DOUBLE_JUMP_SPEED', 'Força do pulo duplo', 'm/s', NUM],
      ['DOUBLE_JUMP_REDIRECT', 'Pulo duplo vira para as teclas', '0 a 1', FRAC],
    ],
  },
  {
    name: 'Ar',
    items: [
      ['AIR_ACCEL', 'Controle no ar', '1/s', NUM],
      ['AIR_WISH_CAP', 'Ganho no air strafe', 'm/s', NUM],
    ],
  },
  {
    name: 'Deslize',
    items: [
      ['SLIDE_MIN_SPEED', 'Velocidade mínima para deslizar', 'm/s', NUM],
      ['SLIDE_BUFFER', 'Deslize antecipado (aperto antes do chão)', 's', NUM],
      ['SLIDE_AIR_MIN_SPEED', 'Velocidade mínima para deslizar ao pousar', 'm/s', NUM],
      ['SLIDE_AIR_MIN_TIME', 'Duração mínima do deslize lento ao pousar', 's', NUM],
      ['SLIDE_BOOST', 'Impulso do deslize', 'm/s', NUM],
      ['SLIDE_BOOST_TIME', 'Tempo do impulso do deslize', 's', NUM],
      ['SLIDE_FRICTION', 'Atrito no deslize', '1/s', NUM],
      ['SLIDE_BOOST_COOLDOWN', 'Espera entre impulsos', 's', NUM],
      ['SLIDE_STEER', 'Direção no deslize', '1/s', NUM],
    ],
  },
  {
    name: 'Parede',
    items: [
      ['WALLRUN_MIN_SPEED_FRACTION', 'Velocidade mínima para correr na parede (parte da velocidade de andar)', '0 a 1', FRAC],
      ['WALLRUN_MAX_TIME', 'Tempo máximo na parede', 's', NUM],
      ['WALLRUN_TOTAL_TIME', 'Tempo total na parede por voo', 's', NUM],
      ['WALLRUN_MAX_ENTRIES', 'Corridas na parede por voo', 'entradas', INT],
      ['WALLRUN_GRAVITY_SCALE', 'Gravidade na parede', '0 a 1', FRAC],
      ['WALLRUN_ACCEL', 'Ganho de velocidade na parede', 'm/s²', NUM],
      ['WALLRUN_MAX_SPEED', 'Velocidade máxima na parede', 'm/s', NUM],
      ['WALLRUN_JUMP_OUT', 'Pulo da corrida: para fora', 'm/s', NUM],
      ['WALLRUN_JUMP_UP', 'Pulo da corrida: para cima', 'm/s', NUM],
      ['WALLRUN_REATTACH_DELAY', 'Espera para voltar à mesma parede', 's', NUM],
      ['WALLRUN_STICK', 'Cola na parede', 'm/s', NUM],
      ['WALLRUN_RELEASE_DOT', 'Soltar ao puxar para fora', '0 a 1', FRAC],
      ['WALLRUN_MIN_FACE', 'Largura mínima da parede', 'm', NUM],
      ['WALL_JUMP_OUT', 'Pulo na parede: para fora', 'm/s', NUM],
      ['WALL_JUMP_UP', 'Pulo na parede: para cima', 'm/s', NUM],
      ['WALL_JUMP_MAX', 'Pulos na parede seguidos', 'pulos', INT],
      ['WALL_JUMP_SAME_WALL_DELAY', 'Espera para pular na mesma parede', 's', NUM],
      ['WALL_PROBE', 'Distância em que percebe a parede', 'm', NUM],
      ['WALL_MEMORY', 'Memória da parede', 's', NUM],
    ],
  },
  {
    name: 'Dash',
    items: [
      ['DASH_SPEED', 'Velocidade do dash', 'm/s', NUM],
      ['DASH_TIME', 'Duração do dash', 's', NUM],
      ['DASH_CHARGES', 'Cargas de dash', 'cargas', INT],
      ['DASH_RECHARGE', 'Tempo para recarregar uma carga', 's', NUM],
      ['DASH_END_SPEED_KEEP', 'Velocidade mantida ao fim do dash', '0 a 1', FRAC],
    ],
  },
  {
    name: 'Plataformas',
    items: [['PAD_SPEED', 'Força da plataforma de salto', 'm/s', NUM]],
  },
  {
    name: 'Corrimão',
    items: [
      ['RAIL_SNAP_DIST', 'Distância para grudar no corrimão', 'm', NUM],
      ['RAIL_GRAVITY_ACCEL', 'Aceleração na descida', 'm/s²', NUM],
      ['RAIL_UPHILL_GRAVITY', 'Freio da gravidade na subida', 'm/s²', NUM],
      ['RAIL_MAX_SPEED', 'Velocidade máxima no corrimão', 'm/s', NUM],
      ['RAIL_EXIT_UP', 'Pulo do corrimão: para cima', 'm/s', NUM],
      ['RAIL_MIN_SPEED', 'Velocidade mínima para grudar', 'm/s', NUM],
      ['RAIL_REATTACH_DELAY', 'Espera para voltar ao mesmo corrimão', 's', NUM],
    ],
  },
]);

/**
 * Grupo da Carga (F2-01). `CHARGE_MAX` fica fora: o GDD fixa a barra em 0 a 100.
 * Toda outra chave de CHARGE precisa aparecer aqui (um teste confere).
 */
export const CHARGE_TUNING_GROUPS = Object.freeze([
  {
    name: 'Carga',
    items: [
      ['CHARGE_IDLE_RATE', 'Carga parado', 'pontos/s', NUM],
      ['CHARGE_PER_SPEED', 'Carga por m/s acima de andar', 'pontos/s por m/s', NUM],
      ['CHARGE_WALLRUN_RATE', 'Carga extra na corrida na parede', 'pontos/s', NUM],
      ['CHARGE_WALLJUMP_BONUS', 'Bônus por pulo na parede', 'pontos', NUM],
      ['CHARGE_WALLJUMP_BONUS_MAX', 'Máximo de bônus de pulo na parede por voo', 'bônus', INT],
      ['CHARGE_LONG_SLIDE_TIME', 'Deslize longo a partir de', 's', NUM],
      ['CHARGE_LONG_SLIDE_BONUS', 'Bônus por deslize longo', 'pontos', NUM],
      ['CHARGE_LONG_SLIDE_INTERVAL', 'Intervalo mínimo entre bônus de deslize longo', 's', NUM],
    ],
  },
]);

/**
 * Grupo das armas (F2-02: Rifle). `RECOIL_VERTICAL_SCALE` fica fora (fixo em 0 até a decisão do
 * dono sobre o limite vertical de impulsos de arma). Toda outra chave de WEAPONS aparece aqui.
 */
export const WEAPON_TUNING_GROUPS = Object.freeze([
  {
    name: 'Rifle',
    items: [
      ['RIFLE_BURST_COST', 'Rifle: custo por rajada', 'pontos de Carga', NUM],
      ['RIFLE_DAMAGE', 'Rifle: dano por tiro, parado ou andando', 'pontos de vida', NUM],
      ['RIFLE_SPEED_MULT_MAX', 'Rifle: dano máximo pela velocidade', 'vezes', NUM],
      ['DAMAGE_SPEED_FULL', 'Velocidade do dano máximo (todas as armas)', 'm/s', NUM],
      ['RIFLE_BURST_SHOTS', 'Rifle: tiros por rajada', 'tiros', INT],
      ['RIFLE_BURST_SPACING', 'Rifle: tempo entre os tiros da rajada', 's', NUM],
      ['RIFLE_BURST_INTERVAL', 'Rifle: espera entre rajadas', 's', NUM],
      ['RIFLE_RANGE', 'Rifle: alcance', 'm', NUM],
      ['RIFLE_RECOIL', 'Rifle: coice (empurrão para trás)', 'm/s', NUM],
      ['HEADSHOT_MULT', 'Rifle: acerto na cabeça, dano', 'vezes', NUM],
      ['WEAPON_UP_SPEED_MAX', 'Teto para cima dos empurrões de arma (todas as armas)', 'm/s', NUM],
    ],
  },
  {
    name: 'Descarga',
    items: [
      ['DISCHARGE_MIN_CHARGE', 'Descarga: Carga mínima (e marca na barra)', 'pontos de Carga', NUM],
      ['DISCHARGE_IMPULSE_PER_CHARGE', 'Descarga: empurrão por ponto de Carga', 'm/s por ponto', NUM],
      ['DISCHARGE_RANGE', 'Descarga: alcance do cone', 'm', NUM],
      ['DISCHARGE_CONE_DEG', 'Descarga: abertura do cone', 'graus', NUM],
      ['DISCHARGE_DAMAGE_PER_CHARGE', 'Descarga: dano por ponto de Carga', 'vida por ponto', NUM],
      ['DISCHARGE_FALLOFF_MIN', 'Descarga: dano que sobra na ponta do alcance', '0 a 1', FRAC],
    ],
  },
  {
    name: 'Spray',
    items: [
      ['SPRAY_COST', 'Spray: custo por disparo', 'pontos de Carga', NUM],
      ['SPRAY_PELLETS', 'Spray: bagos por disparo', 'bagos', INT],
      ['SPRAY_PELLET_DAMAGE', 'Spray: dano de um bago de perto', 'pontos de vida', NUM],
      ['SPRAY_HEADSHOT_MULT', 'Spray: acerto na cabeça, dano por bago', 'x', NUM],
      ['SPRAY_SPEED_MULT_MAX', 'Spray: dano máximo pela velocidade', 'vezes', NUM],
      ['SPRAY_SPREAD_DEG', 'Spray: abertura do cone', 'graus', NUM],
      ['SPRAY_FALLOFF_START', 'Spray: dano cheio até', 'm', NUM],
      ['SPRAY_RANGE', 'Spray: alcance (dano zero aqui)', 'm', NUM],
      ['SPRAY_FIRE_INTERVAL', 'Spray: tempo entre disparos', 's', NUM],
      ['SPRAY_RECOIL', 'Spray: coice (empurrão para trás)', 'm/s', NUM],
      ['SPRAY_RECOIL_VERTICAL_SCALE', 'Spray: parte do coice para cima/baixo', '0 a 1', FRAC],
    ],
  },
  {
    name: 'Lata',
    items: [
      ['CAN_COST', 'Lata: custo por lata', 'pontos de Carga', NUM],
      ['CAN_SPEED', 'Lata: velocidade de lançamento', 'm/s', NUM],
      ['CAN_GRAVITY', 'Lata: gravidade em voo', 'm/s²', NUM],
      ['CAN_RADIUS', 'Lata: raio da explosão', 'm', NUM],
      ['CAN_DAMAGE', 'Lata: dano no centro', 'pontos de vida', NUM],
      ['CAN_DAMAGE_EDGE', 'Lata: dano na borda do raio', 'pontos de vida', NUM],
      ['CAN_KNOCKBACK', 'Lata: empurrão no centro', 'm/s', NUM],
      ['CAN_SELF_DAMAGE_FRACTION', 'Lata: parte do dano em quem atirou', '0 a 1', FRAC],
      ['CAN_FIRE_INTERVAL', 'Lata: espera entre latas', 's', NUM],
    ],
  },
  {
    name: 'Sniper de Carga',
    items: [
      ['SNIPER_HITKILL_SPEED', 'Sniper: velocidade para matar com um tiro', 'm/s', NUM],
      ['SNIPER_DAMAGE', 'Sniper: dano abaixo dessa velocidade', 'pontos de vida', NUM],
      ['SNIPER_HEADSHOT_MULT', 'Sniper: acerto na cabeça, abaixo dessa velocidade', 'x', NUM],
      ['SNIPER_COST', 'Sniper: custo por tiro', 'pontos de Carga', NUM],
      ['SNIPER_FIRE_INTERVAL', 'Sniper: tempo entre tiros', 's', NUM],
      ['SNIPER_RANGE', 'Sniper: alcance', 'm', NUM],
      ['SNIPER_RECOIL', 'Sniper: coice (empurrão para trás)', 'm/s', NUM],
    ],
  },
  {
    name: 'Troca de arma',
    items: [
      ['WEAPON_SWITCH_TIME', 'Troca de arma: tempo sem atirar', 's', NUM],
    ],
  },
  {
    name: 'Empurrão ao levar dano',
    items: [
      ['DAMAGE_KNOCKBACK_ENABLED', 'Empurrão ao levar dano (no jogo sozinho empurra os alvos de treino)', 'marcado = ligado', BOOL],
      ['DAMAGE_KNOCKBACK_PER_POINT', 'Empurrão ao levar dano: força por ponto de dano', 'm/s por ponto', NUM],
      ['DAMAGE_KNOCKBACK_MAX', 'Empurrão ao levar dano: força máxima de um tiro', 'm/s', NUM],
    ],
  },
]);

/** Grupo dos alvos de treino (F2-05). Toda chave de TARGETS aparece aqui (um teste confere). */
export const TARGET_TUNING_GROUPS = Object.freeze([
  {
    name: 'Alvos de treino',
    items: [
      ['TARGET_HEALTH', 'Alvo: vida', 'pontos de vida', NUM],
      ['TARGET_RESPAWN_TIME', 'Alvo: tempo para voltar', 's', NUM],
      ['TARGET_JUMP_CHANCE', 'Alvo: chance de pular', 'por segundo', NUM],
      ['TARGET_BHOP_CHANCE', 'Alvo: chance de bunny hop', 'por segundo', NUM],
      ['TARGET_BHOP_TIME', 'Alvo: duração do bunny hop', 's', NUM],
      ['TARGET_HEAD_HEIGHT', 'Alvo: altura da cabeça', 'm', NUM],
      ['TARGET_WAYPOINT_RADIUS', 'Alvo: distância de chegada ao ponto', 'm', NUM],
      ['TARGET_STUCK_TIME', 'Alvo: tempo parado até mudar de rumo', 's', NUM],
      ['TARGET_STUCK_SPEED', 'Alvo: velocidade de "quase parado"', 'm/s', NUM],
      ['TARGET_TRAINING_COUNT', 'Alvos no treino (vale ao recarregar)', 'alvos', INT],
      ['TARGET_MAX_COUNT', 'Máximo de alvos por ?alvos=N (vale ao recarregar)', 'alvos', INT],
    ],
  },
]);

/** Grupo da vida e do renascimento (F2-09). Toda chave de HEALTH aparece aqui. */
export const HEALTH_TUNING_GROUPS = Object.freeze([
  {
    name: 'Vida e renascimento',
    items: [
      ['RESPAWN_DELAY', 'Tempo para renascer depois de morrer', 's', NUM],
      ['HEALTH_REGEN_DELAY', 'Vida: tempo sem dano até começar a voltar', 's', NUM],
      ['HEALTH_REGEN_RATE', 'Vida: quanto volta por segundo', 'pontos de vida/s', NUM],
    ],
  },
]);

/**
 * Conjuntos de números do painel: cada um com o objeto padrão (congelado) e os grupos.
 * Chaves são únicas entre os conjuntos (assim os valores salvos podem ficar juntos).
 */
export const TUNING_SETS = Object.freeze([
  { id: 'MOVE', base: MOVE, groups: TUNING_GROUPS },
  { id: 'CHARGE', base: CHARGE, groups: CHARGE_TUNING_GROUPS },
  { id: 'WEAPONS', base: WEAPONS, groups: WEAPON_TUNING_GROUPS },
  { id: 'TARGETS', base: TARGETS, groups: TARGET_TUNING_GROUPS },
  { id: 'HEALTH', base: HEALTH, groups: HEALTH_TUNING_GROUPS },
]);

/** Item da lista por chave: { key, label, unit, kind, group }. */
const BY_KEY = new Map();
for (const set of TUNING_SETS) {
  for (const g of set.groups) {
    for (const [key, label, unit, kind] of g.items) BY_KEY.set(key, { key, label, unit, kind, group: g.name });
  }
}

/** Descrição de um valor (nome, unidade, tipo, grupo), ou undefined se não existe. */
export function tuningItem(key) {
  return BY_KEY.get(key);
}

/** Passo do controle: inteiros de 1 em 1; os outros com 3 algarismos de precisão. */
function stepFor(value, kind) {
  if (kind === INT || kind === BOOL) return 1;
  return 10 ** (Math.floor(Math.log10(Math.abs(value))) - 2);
}

/**
 * Faixa do controle de um valor: { min, max, step, base }.
 * De MIN_FACTOR x a MAX_FACTOR x o padrão; inteiros arredondados; frações até 1.
 */
export function tuningRange(key, base = MOVE) {
  const item = BY_KEY.get(key);
  const def = base[key];
  const kind = item?.kind ?? NUM;
  let min = def * TUNING.MIN_FACTOR;
  let max = def * TUNING.MAX_FACTOR;
  if (kind === INT) {
    min = Math.round(min);
    max = Math.round(max);
  }
  if (kind === FRAC) max = Math.min(max, 1);
  if (kind === BOOL) {
    min = 0;
    max = 1;
  }
  return { min, max, step: stepFor(def, kind), base: def };
}

/**
 * Monta um objeto completo de números (do movimento, ou de outro conjunto via `base`) a partir de
 * valores quaisquer: chave faltando, não numérica ou não finita fica com o padrão; fora da faixa
 * é cortada; inteiros são arredondados; chaves que não existem em `base` são ignoradas; chaves
 * que não estão no painel (ex.: CHARGE_MAX) ficam sempre no padrão.
 * @param {object|null|undefined} values
 * @returns {Record<string, number>} cópia nova e editável
 */
export function sanitizeMove(values, base = MOVE) {
  const out = {};
  for (const key of Object.keys(base)) {
    if (!BY_KEY.has(key)) {
      out[key] = base[key]; // fora do painel: fixo
      continue;
    }
    const { min, max } = tuningRange(key, base);
    const raw = values?.[key];
    let v = typeof raw === 'number' && Number.isFinite(raw) ? raw : base[key];
    v = Math.min(max, Math.max(min, v));
    const kind = BY_KEY.get(key)?.kind;
    if (kind === INT || kind === BOOL) v = Math.round(v);
    out[key] = v;
  }
  return out;
}

/**
 * Ponte da caixa de marcar do painel (F3-06): lê e grava `obj[key]` (0 ou 1) como verdadeiro ou
 * falso. Marcar grava 1; desmarcar grava 0.
 */
export function onOffProxy(obj, key) {
  return {
    get [key]() {
      return obj[key] >= 0.5;
    },
    set [key](on) {
      obj[key] = on ? 1 : 0;
    },
  };
}

/** Valores diferentes do padrão: { CHAVE: valor }. */
export function changedValues(cfg, base = MOVE) {
  const out = {};
  for (const key of Object.keys(base)) {
    if (Math.abs(cfg[key] - base[key]) > 1e-9) out[key] = cfg[key];
  }
  return out;
}

/**
 * Texto para "Copiar valores": JSON com os valores mudados (com o padrão de cada um) e a lista
 * completa ("todos", que pode ser lida de volta por sanitizeMove).
 */
export function tuningJson(cfg, base = MOVE) {
  return tuningJsonAll([{ cfg, base }]);
}

/**
 * Como tuningJson, juntando vários conjuntos ([{ cfg, base }], ex.: movimento e Carga) num texto.
 * As chaves são únicas entre os conjuntos.
 */
export function tuningJsonAll(sets) {
  const alterados = {};
  const todos = {};
  for (const { cfg, base } of sets) {
    for (const [key, value] of Object.entries(changedValues(cfg, base))) {
      alterados[key] = { nome: BY_KEY.get(key)?.label ?? key, padrao: base[key], novo: value };
    }
    for (const key of Object.keys(base)) todos[key] = cfg[key];
  }
  return JSON.stringify({ alterados, todos }, null, 2);
}
