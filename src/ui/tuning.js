// Painel de ajuste ao vivo (F1-20; Carga desde a F2-01). Só aparece com ?ajuste=1 no endereço.
// F4 abre e fecha. Cada número de MOVE e de CHARGE tem um controle deslizante (nome em português, unidade,
// valor padrão e um botão para voltar ao padrão). Mudar um controle muda o objeto `cfg`, que
// o jogador local passa para a física: vale no passo seguinte.
// Botões: Restaurar padrão, Copiar valores (JSON) e Salvar neste navegador.
// As regras (faixas, limpeza de valores, JSON) ficam em shared/tuning.js, sem DOM.
import GUI from 'lil-gui';
import { MOVE, CHARGE, WEAPONS, TARGETS, HEALTH } from '../../shared/constants.js';
import { TUNING_GROUPS, CHARGE_TUNING_GROUPS, WEAPON_TUNING_GROUPS, TARGET_TUNING_GROUPS, HEALTH_TUNING_GROUPS, tuningItem, tuningRange, sanitizeMove, changedValues, tuningJsonAll, BOOL, onOffProxy } from '../../shared/tuning.js';

/** Chave do localStorage com os valores salvos (só os diferentes do padrão). */
export const TUNING_STORAGE_KEY = 'luzNegra.ajuste.move';

/** O painel de ajuste está ligado neste endereço (?ajuste=1)? */
export function isTuningEnabled(search) {
  return new URLSearchParams(search).get('ajuste') === '1';
}

/**
 * Números para o modo ajuste: o padrão com os valores salvos neste navegador por cima.
 * Valor salvo inválido ou fora da faixa é corrigido (sanitizeMove).
 * @returns {{ cfg: Record<string, number>, charge: Record<string, number>, weapons: Record<string, number>, targets: Record<string, number>, loaded: number }}
 *   cfg = movimento, charge = Carga (F2-01), weapons = armas (F2-02), targets = alvos de treino (F2-05); loaded = quantos valores salvos valeram
 */
export function loadTuning(storage) {
  let saved = null;
  try {
    const text = storage?.getItem(TUNING_STORAGE_KEY);
    saved = text ? JSON.parse(text) : null;
  } catch {
    saved = null; // texto estragado: começa do padrão
  }
  const cfg = sanitizeMove(saved);
  const charge = sanitizeMove(saved, CHARGE);
  const weapons = sanitizeMove(saved, WEAPONS);
  const targets = sanitizeMove(saved, TARGETS);
  const health = sanitizeMove(saved, HEALTH);
  const loaded = Object.keys(changedValues(cfg)).length + Object.keys(changedValues(charge, CHARGE)).length
    + Object.keys(changedValues(weapons, WEAPONS)).length + Object.keys(changedValues(targets, TARGETS)).length
    + Object.keys(changedValues(health, HEALTH)).length;
  return { cfg, charge, weapons, targets, health, loaded };
}

/**
 * Guarda neste navegador só os valores diferentes do padrão (movimento e Carga juntos: as chaves
 * não se repetem). Devolve true se deu certo.
 */
export function saveTuning(storage, cfg, charge = null, weapons = null, targets = null, health = null) {
  try {
    const changed = {
      ...changedValues(cfg),
      ...(charge ? changedValues(charge, CHARGE) : {}),
      ...(weapons ? changedValues(weapons, WEAPONS) : {}),
      ...(targets ? changedValues(targets, TARGETS) : {}),
      ...(health ? changedValues(health, HEALTH) : {}),
    };
    storage.setItem(TUNING_STORAGE_KEY, JSON.stringify(changed));
    return true;
  } catch {
    return false;
  }
}

/** Número para mostrar em português (vírgula decimal). */
const fmt = (v) => String(Number(v.toPrecision(6))).replace('.', ',');

/** Copia texto para a área de transferência; sem permissão, tenta o jeito antigo. */
async function copyText(text, doc) {
  try {
    await doc.defaultView.navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = doc.createElement('textarea');
    area.value = text;
    doc.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = doc.execCommand('copy');
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }
}

/**
 * Cria o painel (começa fechado; F4 abre).
 * @param {{ cfg: Record<string, number>, charge?: Record<string, number>|null, storage?: Storage|null, loaded?: number, doc?: Document }} opts
 *   cfg = números do movimento; charge = números da Carga (F2-01); weapons = das armas (F2-02)
 */
export function createTuningPanel({ cfg, charge = null, weapons = null, targets = null, health = null, storage = null, loaded = 0, doc = document }) {
  const gui = new GUI({ title: 'Ajuste do movimento, da Carga, das armas, dos alvos e da vida (F4)', width: 520 });
  // Conjuntos de números: cada controle sabe de qual objeto (cfg) e qual é o padrão (base).
  const sets = [{ cfg, base: MOVE, groups: TUNING_GROUPS }];
  if (charge) sets.push({ cfg: charge, base: CHARGE, groups: CHARGE_TUNING_GROUPS });
  if (weapons) sets.push({ cfg: weapons, base: WEAPONS, groups: WEAPON_TUNING_GROUPS });
  if (targets) sets.push({ cfg: targets, base: TARGETS, groups: TARGET_TUNING_GROUPS });
  if (health) sets.push({ cfg: health, base: HEALTH, groups: HEALTH_TUNING_GROUPS });
  gui.domElement.id = 'painel-ajuste';
  Object.assign(gui.domElement.style, { maxHeight: '96vh', overflowY: 'auto', zIndex: '20' });
  gui.domElement.style.setProperty('--name-width', '58%');
  gui.hide();

  // Explicação e mensagens (no topo do painel).
  const help = doc.createElement('div');
  Object.assign(help.style, { padding: '6px 8px', lineHeight: '1.4', whiteSpace: 'normal', color: '#ddd' });
  help.textContent = 'Arraste ou digite um valor: vale na hora. Clique no jogo para testar (o painel continua aberto); '
    + 'para mexer de novo, aperte F4 (ou Esc). Valores em amarelo estão diferentes do padrão. ↺ volta aquele valor ao padrão.';
  const status = doc.createElement('div');
  Object.assign(status.style, { padding: '0 8px 6px', color: '#00e5ff', whiteSpace: 'normal' });
  gui.$children.prepend(help, status);
  const say = (text) => {
    status.textContent = text;
  };
  if (loaded > 0) say(`Valores salvos neste navegador carregados (${loaded} diferente(s) do padrão).`);

  const controllers = [];
  const baseOf = new Map(); // controle -> padrão do conjunto dele
  /** Pinta de amarelo os valores mudados. */
  const paint = (c) => {
    const base = baseOf.get(c);
    const changed = Math.abs(c.object[c.property] - base[c.property]) > 1e-9;
    c.$name.style.color = changed ? '#ffd400' : '';
  };
  const refresh = () => {
    for (const c of controllers) {
      c.updateDisplay();
      paint(c);
    }
  };

  // Botões primeiro, para não precisar rolar.
  const actions = {
    restore() {
      for (const set of sets) Object.assign(set.cfg, sanitizeMove(set.base, set.base));
      refresh();
      say('Todos os valores voltaram ao padrão. Para manter assim da próxima vez, clique em Salvar.');
    },
    async copy() {
      const ok = await copyText(tuningJsonAll(sets), doc);
      const n = sets.reduce((sum, set) => sum + Object.keys(changedValues(set.cfg, set.base)).length, 0);
      say(ok
        ? `Valores copiados (${n} mudado(s)). Cole na conversa para mandar.`
        : 'Não deu para copiar sozinho. Tente de novo depois de clicar no painel.');
    },
    save() {
      const ok = storage && saveTuning(storage, cfg, charge, weapons, targets, health);
      say(ok
        ? 'Salvo neste navegador: os valores voltam quando abrir o jogo de novo com ?ajuste=1.'
        : 'Este navegador não deixou salvar.');
    },
  };
  gui.add(actions, 'restore').name('Restaurar padrão');
  gui.add(actions, 'copy').name('Copiar valores');
  gui.add(actions, 'save').name('Salvar neste navegador');

  for (const set of sets) for (const group of set.groups) {
    const folder = gui.addFolder(group.name);
    if (!['Chão', 'Pulo', 'Carga', 'Rifle'].includes(group.name)) folder.close();
    for (const [key] of group.items) {
      const item = tuningItem(key);
      const base = set.base;
      const r = tuningRange(key, base);
      // Chave de ligar e desligar (F3-06): caixa de marcar ligada ao número 0/1 do conjunto.
      const toggle = item.kind === BOOL;
      const target = toggle ? onOffProxy(set.cfg, key) : set.cfg;
      const c = toggle ? folder.add(target, key) : folder.add(set.cfg, key, r.min, r.max, r.step);
      baseOf.set(c, toggle ? onOffProxy(base, key) : base);
      // Nome, unidade e padrão; ↺ volta ao padrão só este valor.
      c.$name.textContent = '';
      const label = doc.createElement('span');
      label.textContent = `${item.label} (${item.unit}) `;
      const def = doc.createElement('small');
      def.textContent = `padrão ${toggle ? (base[key] >= 0.5 ? 'ligado' : 'desligado') : fmt(base[key])} `;
      def.style.opacity = '0.7';
      const reset = doc.createElement('button');
      reset.textContent = '↺';
      reset.title = `Voltar ao padrão (${toggle ? (base[key] >= 0.5 ? 'ligado' : 'desligado') : fmt(base[key])})`;
      Object.assign(reset.style, { cursor: 'pointer', padding: '0 4px', minWidth: '0', width: 'auto', height: 'auto', background: 'transparent', color: 'inherit', border: '1px solid #666', borderRadius: '3px' });
      reset.addEventListener('click', (e) => {
        e.stopPropagation();
        c.setValue(toggle ? base[key] >= 0.5 : base[key]);
      });
      c.$name.append(label, def, reset);
      c.$name.title = key; // nome no código, para quem for aplicar os valores
      // Nomes longos quebram a linha; coluna do nome com largura fixa (barras alinhadas).
      Object.assign(c.$name.style, { whiteSpace: 'normal', lineHeight: '1.25', width: '58%', minWidth: '58%', maxWidth: '58%', flexShrink: '0' });
      c.onChange((v) => {
        if (toggle) {
          paint(c); // a caixa só dá ligado ou desligado: nada a corrigir
          return;
        }
        // Segurança extra: valor digitado fora da faixa (ou inválido) é corrigido na hora.
        const safe = sanitizeMove({ [key]: v }, base)[key];
        if (safe !== v) c.setValue(safe);
        paint(c);
      });
      controllers.push(c);
      paint(c);
    }
  }

  // Os controles do painel seguram as teclas apertadas neles. Clicou fora do painel (voltou ao
  // jogo) ou o mouse travou no jogo: tira o foco do painel, senão W A S D não chegariam ao jogo.
  const releaseFocus = () => {
    if (gui.domElement.contains(doc.activeElement)) doc.activeElement.blur();
  };
  doc.addEventListener('mousedown', (e) => {
    if (!gui.domElement.contains(e.target)) releaseFocus();
  }, true);
  doc.addEventListener('pointerlockchange', () => {
    if (doc.pointerLockElement) releaseFocus();
  });

  return {
    gui,
    get open() {
      return !gui._hidden;
    },
    /**
     * F4. Fechado: abre e solta o mouse do jogo. Aberto jogando (mouse preso no jogo): só solta
     * o mouse, para voltar a mexer no painel. Aberto com o mouse solto: fecha.
     */
    toggle() {
      if (!gui._hidden && doc.pointerLockElement) {
        doc.exitPointerLock();
        return;
      }
      const opening = gui._hidden;
      gui.show(opening);
      if (opening && doc.pointerLockElement) doc.exitPointerLock();
      // Com o painel aberto, a tela "Clique para jogar" some (não fica atrás do painel).
      const start = doc.getElementById('start-screen');
      if (start) start.style.visibility = opening ? 'hidden' : '';
    },
    refresh,
  };
}
