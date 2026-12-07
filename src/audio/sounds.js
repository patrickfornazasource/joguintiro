// Sons sintetizados (F2-11): gerados na hora pelo navegador (Web Audio), sem arquivos.
// Tiro, acerto, pulo, deslize, plataforma de salto e a Lata (lançar e explodir). Só som: os números daqui não são
// balanceamento (volume, notas e durações), por isso ficam neste arquivo.
// Tinta (F5, pedido do dono): chiado de spray pressurizado, jato de tinta no Rifle, estouro de tinta na
// Sniper com o zumbido de carga, bolinha da lata chacoalhando ao pegar a Lata, estalo de tinta ao lançar
// e respingo (splat) onde o tiro acerta, mais baixo quanto mais longe. Cada tiro varia um pouco o tom e
// o volume (VARY) para não cansar em repetição. Tudo gerado aqui: sem arquivos de som de terceiros.
// O navegador só deixa tocar som depois de um clique da pessoa: unlock() é chamado no primeiro clique.

export const SOUND_STORAGE_KEY = 'luzNegra.som';

/** Volume geral (0 = mudo, 1 = máximo). Só som. */
export const MASTER_VOLUME = 0.35;

/** Notas e durações de cada som. Frequências em Hz, tempos em s, volumes de 0 a 1. Só som. */
const SOUND = {
  // Tiro por arma: um "estalo" (onda que cai de nota) com um pouco de chiado.
  shot: {
    rifle: { wave: 'square', from: 900, to: 160, time: 0.08, gain: 0.35, noise: 0.05, noiseGain: 0.25, noiseFreq: 3000 },
    spray: { wave: 'square', from: 1400, to: 500, time: 0.04, gain: 0.22, noise: 0.03, noiseGain: 0.2, noiseFreq: 5000 },
    sniper: { wave: 'sawtooth', from: 600, to: 60, time: 0.25, gain: 0.45, noise: 0.15, noiseGain: 0.35, noiseFreq: 1500 },
    discharge: { wave: 'sawtooth', from: 180, to: 40, time: 0.35, gain: 0.5, noise: 0.25, noiseGain: 0.4, noiseFreq: 600 },
  },
  // Acerto: um "plim" curto; mais agudo na cabeça; duas notas quando derruba.
  hit: { wave: 'sine', body: 1100, head: 1700, time: 0.07, gain: 0.3, killNote: 2200, killDelay: 0.07 },
  // Pulo: nota que sobe rápido.
  jump: { wave: 'sine', from: 220, to: 480, time: 0.11, gain: 0.25 },
  // Deslize: chiado grave que some.
  slide: { time: 0.35, gain: 0.3, noiseFreq: 700 },
  // Plataforma de salto: subida longa e brilhante.
  pad: { wave: 'triangle', from: 140, to: 1100, time: 0.4, gain: 0.35 },
  // Lata lançada: um "fuup" curto que sobe, com um sopro de ar.
  canThrow: { wave: 'triangle', from: 260, to: 620, time: 0.12, gain: 0.25, noise: 0.1, noiseGain: 0.15, noiseFreq: 1200 },
  // Explosão da Lata: estrondo grave que cai, com chiado longo.
  explosion: { wave: 'sawtooth', from: 120, to: 30, time: 0.5, gain: 0.55, noise: 0.6, noiseGain: 0.5, noiseFreq: 400 },
  // Tinta (F5). Chiado: ruído filtrado com ataque curto (attack) e cauda; freq e fim da varredura (to).
  paint: {
    // Spray: chiado pressurizado de lata de spray, agudo e curto.
    spray: { time: 0.16, attack: 0.008, gain: 0.35, freq: 6500, to: 5200, filter: 'bandpass' },
    // Rifle: jato de tinta curto por cima do estalo.
    rifle: { time: 0.07, attack: 0.004, gain: 0.18, freq: 4200, to: 1800, filter: 'bandpass' },
    // Sniper: estouro de tinta grave e mais longo.
    sniper: { time: 0.22, attack: 0.004, gain: 0.3, freq: 1400, to: 380, filter: 'lowpass' },
    // Descarga: um jato largo.
    discharge: { time: 0.2, attack: 0.006, gain: 0.18, freq: 2600, to: 700, filter: 'bandpass' },
  },
  // Sniper: zumbido de carga que sobe depois do tiro, até perto de ficar pronta (1,2 s entre tiros).
  sniperCharge: { wave: 'triangle', from: 220, to: 880, time: 0.7, gain: 0.12, delay: 0.35 },
  // Lata: estalo de tinta ao lançar (bico abrindo).
  canPop: { time: 0.035, attack: 0.002, gain: 0.25, freq: 2600, to: 1500, filter: 'bandpass' },
  // Lata: bolinha chacoalhando dentro da lata (cliques secos em sequência) ao pegar a Lata.
  canRattle: { clicks: 6, gap: 0.055, time: 0.018, attack: 0.001, gain: 0.45, freq: 3600, to: 2800, filter: 'bandpass' },
  // Respingo de tinta onde o tiro acerta: chiado molhado que cai + um "plop" grave.
  splat: {
    box: { time: 0.1, attack: 0.003, gain: 0.4, freq: 1600, to: 350, filter: 'lowpass', plop: { wave: 'sine', from: 260, to: 90, time: 0.06, gain: 0.16 } },
    target: { time: 0.13, attack: 0.003, gain: 0.5, freq: 1300, to: 260, filter: 'lowpass', plop: { wave: 'sine', from: 200, to: 70, time: 0.08, gain: 0.22 } },
  },
  // Explosão da Lata: chuva de respingos por cima do estrondo.
  explosionSplat: { time: 0.35, attack: 0.01, gain: 0.25, freq: 1800, to: 300, filter: 'lowpass' },
};

/**
 * Distância e volume dos respingos: volume x SPLAT_DIST.REF / (REF + distância), nunca abaixo de MIN;
 * além de MAX m, sem som. Respingos do mesmo instante (bagos do Spray) tocam no máximo PER_BURST
 * vezes a cada BURST_WINDOW s.
 */
export const SPLAT_DIST = { REF: 8, MIN: 0.12, MAX: 120, PER_BURST: 2, BURST_WINDOW: 0.03 };

/** Variação a cada tiro (fração): tom (freq) e volume. Só som. */
export const VARY = { pitch: 0.08, gain: 0.15 };

/** Um tiro do Spray são vários bagos (um evento cada): o som do disparo toca uma vez a cada SHOT_DEDUP s. */
const SHOT_DEDUP = 0.02;

/** Duração do chiado guardado (s). Cada som usa um pedaço dele. */
const NOISE_SECONDS = 1;
/** Volume mínimo no fim de cada som (a rampa exponencial não chega a zero). */
const SILENT = 0.0001;

/**
 * Quais sons um acontecimento do jogo toca: lista de [nome do som, detalhe].
 * Acontecimentos sem som devolvem lista vazia.
 * @param {{ type: string, weapon?: string, hit?: string, part?: string, killed?: boolean, hits?: number, kills?: number }} e
 * @returns {Array<[string, object]>}
 */
export function soundsForEvent(e) {
  switch (e?.type) {
    case 'shot': {
      const out = [['shot', { weapon: e.weapon }]];
      if (e.hit === 'target') out.push(['hit', { head: e.part === 'head', killed: !!e.killed }]);
      if (e.hit === 'box' || e.hit === 'target') out.push(['splat', { on: e.hit, dist: e.dist ?? 0 }]);
      return out;
    }
    case 'discharge':
      return e.hits > 0
        ? [['shot', { weapon: 'discharge' }], ['hit', { head: false, killed: false }]]
        : [['shot', { weapon: 'discharge' }]];
    case 'canThrow':
      return [['canThrow', {}]];
    case 'weaponSwitch':
      if (e.weapon === 'can') return [['canRattle', {}]];
      if (e.weapon === 'sniper') return [['sniperCharge', {}]];
      return [];
    case 'explosion':
      return e.hits > 0
        ? [['explosion', {}], ['hit', { head: false, killed: e.kills > 0 }]]
        : [['explosion', {}]];
    case 'jump':
    case 'doubleJump':
    case 'wallJump':
    case 'wallrunJump':
      return [['jump', {}]];
    case 'slideStart':
      return [['slide', {}]];
    case 'pad':
      return [['pad', {}]];
    default:
      return [];
  }
}

/** Liga ou desliga salvo neste navegador (padrão: ligado). */
export function loadSoundEnabled(storage) {
  try {
    return storage?.getItem(SOUND_STORAGE_KEY) !== '0';
  } catch {
    return true;
  }
}

/** Volume (0 a 1) de um respingo a `dist` m de quem ouve (veja SPLAT_DIST). */
export function splatVolume(dist) {
  const d = Math.max(0, Number(dist) || 0);
  if (d > SPLAT_DIST.MAX) return 0;
  return Math.max(SPLAT_DIST.MIN, Math.min(1, SPLAT_DIST.REF / (SPLAT_DIST.REF + d)));
}

/**
 * Cria o tocador de sons.
 * @param {{ createContext?: () => AudioContext|null, storage?: Storage|null, volume?: number, random?: () => number }} [opts]
 *   createContext: cria o contexto de áudio (no Node, os testes passam um "áudio falso").
 *   random: sorteio de 0 a 1 da variação de tom e volume (padrão Math.random).
 */
export function createSounds({ createContext = defaultContext, storage = null, volume = MASTER_VOLUME, random = Math.random } = {}) {
  let ctx = null;
  let lastShot = { weapon: null, at: -Infinity };
  let splats = { at: -Infinity, count: 0 };
  /** Fator de variação em volta de 1 (±amount). */
  const vary = (amount) => 1 + (random() * 2 - 1) * amount;
  let master = null;
  let noiseBuffer = null;
  let enabled = loadSoundEnabled(storage);

  const ready = () => enabled && ctx && master && ctx.state !== 'closed';

  // Um tom que desliza de uma nota para outra e some.
  function tone({ wave, from, to = from, time, gain, delay = 0 }) {
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(from, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(to, 1), t0 + time);
    amp.gain.setValueAtTime(gain, t0);
    amp.gain.exponentialRampToValueAtTime(SILENT, t0 + time);
    osc.connect(amp);
    amp.connect(master);
    osc.start(t0);
    osc.stop(t0 + time + 0.02);
  }

  // Um chiado filtrado que some (ruído branco por um filtro).
  function noise({ time, gain, freq, filter = 'bandpass', delay = 0, attack = 0, to = null }) {
    if (!noiseBuffer) {
      const len = Math.floor(ctx.sampleRate * NOISE_SECONDS);
      noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const bq = ctx.createBiquadFilter();
    bq.type = filter;
    bq.frequency.setValueAtTime(freq, t0);
    if (to) bq.frequency.exponentialRampToValueAtTime(Math.max(to, 20), t0 + time);
    const amp = ctx.createGain();
    if (attack > 0) {
      // Ataque curto: o chiado "abre" em vez de estalar no começo.
      amp.gain.setValueAtTime(SILENT, t0);
      amp.gain.exponentialRampToValueAtTime(Math.max(gain, SILENT * 2), t0 + attack);
    } else amp.gain.setValueAtTime(gain, t0);
    amp.gain.exponentialRampToValueAtTime(SILENT, t0 + Math.max(time, attack + 0.005));
    src.connect(bq);
    bq.connect(amp);
    amp.connect(master);
    // Começa num ponto sorteado do chiado guardado: cada respingo soa um pouco diferente.
    src.start(t0, random() * Math.max(0, NOISE_SECONDS - time - 0.05));
    src.stop(t0 + time + 0.02);
  }

  /** Chiado de tinta com variação de tom e volume (`k`: volume extra, ex.: distância). */
  function paintNoise(p, k = 1, delay = 0) {
    const pf = vary(VARY.pitch);
    noise({ ...p, delay, gain: p.gain * k * vary(VARY.gain), freq: p.freq * pf, to: p.to ? p.to * pf : null });
  }

  const api = {
    /** Liga o áudio. Chamar num clique (regra do navegador). Pode ser chamado de novo sem problema. */
    unlock() {
      if (!ctx) {
        try {
          ctx = createContext();
        } catch {
          ctx = null;
        }
        if (!ctx) return false;
        master = ctx.createGain();
        master.gain.value = volume;
        master.connect(ctx.destination);
      }
      if (ctx.state === 'suspended') ctx.resume?.()?.catch?.(() => {});
      return true;
    },
    get unlocked() {
      return !!ctx;
    },
    get enabled() {
      return enabled;
    },
    /** Liga ou desliga o som (fica salvo neste navegador). */
    setEnabled(on) {
      enabled = !!on;
      try {
        storage?.setItem(SOUND_STORAGE_KEY, enabled ? '1' : '0');
      } catch {
        // sem armazenamento: vale só nesta visita
      }
      return enabled;
    },
    toggle() {
      return api.setEnabled(!enabled);
    },

    shot({ weapon } = {}) {
      if (!ready()) return;
      // Bagos do mesmo disparo do Spray chegam juntos: um som só por disparo.
      if (lastShot.weapon === weapon && ctx.currentTime - lastShot.at < SHOT_DEDUP) return;
      lastShot = { weapon, at: ctx.currentTime };
      const s = SOUND.shot[weapon] ?? SOUND.shot.rifle;
      const pf = vary(VARY.pitch);
      const gf = vary(VARY.gain);
      tone({ ...s, from: s.from * pf, to: s.to * pf, gain: s.gain * gf });
      noise({ time: s.noise, gain: s.noiseGain * gf, freq: s.noiseFreq, filter: 'highpass' });
      const paint = SOUND.paint[weapon];
      if (paint) paintNoise(paint);
      if (weapon === 'sniper') api.sniperCharge({ afterShot: true });
    },
    /** Respingo de tinta onde o tiro acertou (`on`: 'box' parede/chão, 'target' jogador ou alvo). */
    splat({ on = 'box', dist = 0 } = {}) {
      if (!ready()) return;
      const k = splatVolume(dist);
      if (k <= 0) return;
      if (ctx.currentTime - splats.at > SPLAT_DIST.BURST_WINDOW) splats = { at: ctx.currentTime, count: 0 };
      if (splats.count >= SPLAT_DIST.PER_BURST) return;
      splats.count++;
      const s = SOUND.splat[on] ?? SOUND.splat.box;
      // O som chega um pouco depois do tiro, como o respingo de longe (até 0,15 s).
      const delay = Math.min(0.15, Math.max(0, Number(dist) || 0) / 340);
      paintNoise(s, k, delay);
      const pf = vary(VARY.pitch);
      tone({ ...s.plop, from: s.plop.from * pf, to: s.plop.to * pf, gain: s.plop.gain * k * vary(VARY.gain), delay });
    },
    /** Zumbido de carga da Sniper: ao pegar a arma e depois de cada tiro (até ficar pronta). */
    sniperCharge({ afterShot = false } = {}) {
      if (!ready()) return;
      const s = SOUND.sniperCharge;
      tone({ ...s, delay: afterShot ? s.delay : 0, gain: s.gain * vary(VARY.gain) });
    },
    /** Bolinha da lata chacoalhando: cliques secos em sequência, com ritmo e tom sorteados. */
    canRattle() {
      if (!ready()) return;
      const s = SOUND.canRattle;
      let at = 0;
      for (let i = 0; i < s.clicks; i++) {
        paintNoise(s, 1 - i * 0.08, at);
        at += s.gap * vary(0.35);
      }
    },
    hit({ head = false, killed = false } = {}) {
      if (!ready()) return;
      const s = SOUND.hit;
      tone({ wave: s.wave, from: head ? s.head : s.body, time: s.time, gain: s.gain });
      if (killed) tone({ wave: s.wave, from: s.killNote, time: s.time, gain: s.gain, delay: s.killDelay });
    },
    jump() {
      if (ready()) tone(SOUND.jump);
    },
    slide() {
      if (!ready()) return;
      const s = SOUND.slide;
      noise({ time: s.time, gain: s.gain, freq: s.noiseFreq });
    },
    pad() {
      if (ready()) tone(SOUND.pad);
    },
    canThrow() {
      if (!ready()) return;
      const s = SOUND.canThrow;
      tone(s);
      noise({ time: s.noise, gain: s.noiseGain, freq: s.noiseFreq });
      paintNoise(SOUND.canPop); // estalo de tinta do bico
    },
    explosion() {
      if (!ready()) return;
      const s = SOUND.explosion;
      tone(s);
      noise({ time: s.noise, gain: s.noiseGain, freq: s.noiseFreq, filter: 'lowpass' });
      paintNoise(SOUND.explosionSplat, 1, 0.03); // chuva de tinta logo depois do estrondo
    },

    /** Toca o(s) som(ns) de um acontecimento do jogo (veja soundsForEvent). */
    play(e) {
      if (!ready()) return;
      for (const [name, detail] of soundsForEvent(e)) api[name](detail);
    },
  };
  return api;
}

function defaultContext() {
  const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  return AC ? new AC() : null;
}
