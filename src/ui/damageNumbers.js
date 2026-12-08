// Número de dano flutuante perto do alvo atingido (pedido do dono no teste da F2).
// A lógica (de que eventos sai um número, como ele sobe e some, a fila com limite) não usa DOM e é
// testada no Node; o desenho fica em createDamageNumberLayer, com um conjunto fixo de elementos
// reaproveitados (nada é criado nem apagado durante o jogo). Números visuais em src/config/camera.js.
import { DAMAGE_NUMBERS } from '../config/camera.js';

/**
 * Como o número está `age` segundos depois de aparecer: quanto subiu (px), a transparência
 * (1 inteiro, 0 sumido) e se ainda aparece. Sobe rápido no começo e devagar no fim; fica inteiro
 * até FADE_START do tempo e some em linha reta até o fim.
 */
export function floatingNumberState(age, cfg = DAMAGE_NUMBERS) {
  const life = cfg.TIME > 0 ? cfg.TIME : 0;
  if (!(age >= 0) || !(age < life)) return { rise: age < 0 ? 0 : cfg.RISE_PX, opacity: 0, alive: false };
  const t = age / life;
  const rise = cfg.RISE_PX * (1 - (1 - t) * (1 - t));
  const fadeStart = Math.max(0, Math.min(1, cfg.FADE_START));
  const opacity = t <= fadeStart ? 1 : fadeStart >= 1 ? 0 : 1 - (t - fadeStart) / (1 - fadeStart);
  return { rise, opacity, alive: true };
}

/** Texto do número: o dano arredondado (pelo menos 1, para um acerto nunca mostrar "0"). */
export function damageNumberText(damage) {
  return String(Math.max(1, Math.round(damage)));
}

/**
 * Acertos de dano de um passo, a partir dos eventos do jogador: cada 'shot' que acertou um alvo
 * (Rifle, Spray, Sniper), cada alvo pego pela explosão da Lata ('explosion') e pela Descarga
 * ('discharge'). Os bagos do Spray do mesmo passo a até MERGE_RADIUS m uns dos outros viram um
 * acerto só, com a soma do dano (cabeça se algum bago pegou a cabeça).
 * @returns {Array<{ point: {x,y,z}, damage: number, head: boolean, source: string }>}
 */
export function damageHitsFromEvents(events, cfg = DAMAGE_NUMBERS) {
  const out = [];
  const spray = [];
  for (const e of events ?? []) {
    if (!e) continue;
    if (e.type === 'shot') {
      if (e.hit !== 'target' || !(e.damage > 0) || !e.point) continue;
      const hit = { point: { ...e.point }, damage: e.damage, head: e.part === 'head', source: e.weapon ?? 'rifle' };
      if (e.weapon === 'spray') spray.push(hit);
      else out.push(hit);
    } else if (e.type === 'explosion' || e.type === 'discharge') {
      const source = e.type === 'explosion' ? 'can' : 'discharge';
      for (const t of e.targets ?? []) {
        if (t?.point && t.damage > 0) out.push({ point: { ...t.point }, damage: t.damage, head: false, source });
      }
    }
  }
  return out.concat(mergeHits(spray, cfg.MERGE_RADIUS));
}

/** Junta acertos próximos (até `radius` m do primeiro do grupo): soma o dano, ponto médio. */
export function mergeHits(hits, radius) {
  const groups = [];
  for (const h of hits) {
    const g = groups.find((g) => Math.hypot(g.first.x - h.point.x, g.first.y - h.point.y, g.first.z - h.point.z) <= radius);
    if (g) {
      g.damage += h.damage;
      g.head ||= h.head;
      g.sum.x += h.point.x;
      g.sum.y += h.point.y;
      g.sum.z += h.point.z;
      g.n++;
    } else {
      groups.push({ first: h.point, sum: { ...h.point }, n: 1, damage: h.damage, head: h.head, source: h.source });
    }
  }
  return groups.map((g) => ({ point: { x: g.sum.x / g.n, y: g.sum.y / g.n, z: g.sum.z / g.n }, damage: g.damage, head: g.head, source: g.source }));
}

/**
 * Fila dos números na tela, com no máximo MAX ao mesmo tempo: quando enche, o mais velho dá lugar
 * ao novo. Os que acabam o tempo saem na hora. Sem DOM.
 */
export function createDamageNumbers(cfg = DAMAGE_NUMBERS) {
  const list = [];
  let count = 0;
  const jitter = cfg.JITTER_PX?.length ? cfg.JITTER_PX : [0];
  return {
    /** Põe um número novo no ponto do acerto. */
    spawn(hit) {
      if (!(cfg.MAX > 0)) return;
      if (list.length >= cfg.MAX) list.shift();
      list.push({ point: { ...hit.point }, damage: hit.damage, head: !!hit.head, text: damageNumberText(hit.damage), age: 0, offsetX: jitter[count % jitter.length] });
      count++;
    },
    /** Põe um número para cada acerto dos eventos do passo. */
    addEvents(events) {
      for (const h of damageHitsFromEvents(events, cfg)) this.spawn(h);
    },
    /** Avança o relógio (s) e tira os que sumiram. */
    step(dt) {
      for (const n of list) n.age += dt;
      for (let i = list.length - 1; i >= 0; i--) if (!floatingNumberState(list[i].age, cfg).alive) list.splice(i, 1);
    },
    /** Números vivos, do mais velho para o mais novo. */
    get items() {
      return list;
    },
  };
}

// ---------- Desenho (DOM) ----------

/**
 * Posição na tela de um número (px), já com o desvio para o lado e a subida. `motion` vem do modo
 * do HUD (hudMotion em src/ui/hudStyle.js): com ?reduzir=1 sobe menos e não espalha.
 */
export function floatingNumberScreen(screen, n, st, motion = { damageRiseScale: 1, damageJitter: true }) {
  const x = screen.x + (motion.damageJitter ? n.offsetX : 0);
  const y = screen.y - st.rise * motion.damageRiseScale;
  return { x, y };
}

/**
 * Camada dos números na página: MAX elementos criados uma vez e reaproveitados.
 * Estilo na classe hud-numero (src/ui/hudStyle.js).
 * @param {{ doc?: Document, cfg?: object, motion?: () => { damageRiseScale: number, damageJitter: boolean } }} [opts]
 */
export function createDamageNumberLayer({ doc = document, cfg = DAMAGE_NUMBERS, motion = null } = {}) {
  const root = doc.createElement('div');
  root.className = 'hud-numeros';
  root.id = 'hud-damage-numbers';
  const slots = [];
  for (let i = 0; i < cfg.MAX; i++) {
    const el = doc.createElement('div');
    el.className = 'hud-numero';
    root.appendChild(el);
    slots.push({ el, text: null, head: null, shown: false });
  }
  doc.body.appendChild(root);
  const numbers = createDamageNumbers(cfg);

  return {
    el: root,
    numbers,
    /** Põe os números dos eventos de um passo. */
    addEvents(events) {
      numbers.addEvents(events);
    },
    /**
     * Avança e desenha a cada quadro.
     * @param {number} dt (s)
     * @param {(p: {x,y,z}) => ({ x: number, y: number } | null)} project ponto do mundo para pixels da tela (null atrás da câmera)
     */
    update(dt, project) {
      numbers.step(Math.min(dt, 0.1));
      const items = numbers.items;
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i];
        const n = items[i];
        const screen = n ? project(n.point) : null;
        if (!n || !screen) {
          if (s.shown) {
            s.el.style.display = 'none';
            s.shown = false;
          }
          continue;
        }
        const st = floatingNumberState(n.age, cfg);
        if (s.text !== n.text) {
          s.el.textContent = n.text;
          s.text = n.text;
        }
        if (s.head !== n.head) {
          s.el.style.color = n.head ? cfg.COLORS.head : cfg.COLORS.body;
          s.el.style.fontSize = `${n.head ? cfg.HEAD_FONT_SIZE : cfg.FONT_SIZE}px`;
          s.head = n.head;
        }
        s.el.style.opacity = String(st.opacity);
        const pos = floatingNumberScreen(screen, n, st, motion ? motion() : undefined);
        s.el.style.transform = `translate(${pos.x.toFixed(1)}px, ${pos.y.toFixed(1)}px) translate(-50%, -100%)`;
        if (!s.shown) {
          s.el.style.display = 'block';
          s.shown = true;
        }
      }
    },
  };
}
