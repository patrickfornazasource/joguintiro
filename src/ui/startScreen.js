// Tela inicial: "Clique para jogar" e as teclas. Some quando o mouse trava no jogo
// e volta quando solta (Esc).
// F3-08: botões "Criar sala" e "Copiar convite", e a situação da sala (conectando, sala cheia...).
import { NET } from '../../shared/constants.js';

const CONTROLS = [
  ['W A S D', 'andar'],
  ['Espaço', 'pular (segure para emendar; de novo no ar: pulo duplo)'],
  ['A/D + mouse no ar', 'curvar e ganhar velocidade'],
  ['C', 'agachar; correndo: deslizar'],
  ['Shift', 'dash para o lado das teclas (2 cargas, provisório)'],
  ['Corrimão laranja', 'cair ou deslizar em cima dele para descer (Espaço sai)'],
  ['Pular de lado numa parede', 'correr na parede (Espaço sai dela)'],
  ['Espaço encostado numa parede no ar', 'pulo na parede (até 3 seguidos)'],
  ['Mouse', 'olhar'],
  ['Clique esquerdo', 'atirar (gasta Carga; mais rápido = mais dano)'],
  ['R', 'voltar à estação mais perto'],
  ['F3', 'painel de informações'],
  ['Esc', 'soltar o mouse'],
];

/**
 * Cria a tela inicial sobre o jogo.
 * @param {{ canvas: HTMLCanvasElement, doc?: Document, extra?: Array<[string, string]>, sound?: { enabled: boolean, toggle: () => boolean } }} opts
 *   extra: teclas a mais na lista (ex.: F4 no modo ajuste)
 *   sound: liga e desliga do som (F2-11); com ele, a tela mostra o botão de som
 *   rooms: botões de sala (F3-08): { onCreate(), getInviteLink() => string }
 */
export function createStartScreen({ canvas, doc = document, extra = [], sound = null, rooms = null }) {
  const el = doc.createElement('div');
  el.id = 'start-screen';
  el.className = 'hud-inicio'; // estilo em src/ui/hudStyle.js (tema em src/config/hudTheme.js)

  const box = doc.createElement('div');
  box.className = 'hud-inicio-caixa';
  // Fitas coladas nos cantos (HUD B2, adesivo e pichação).
  for (const [color, side, x, y, w, rot] of [['magenta', 'left', -16, -9, 64, -14], ['ciano', 'right', -14, -8, 52, 12]]) {
    const t = doc.createElement('div');
    t.className = `hud-fita hud-fita-${color}`;
    Object.assign(t.style, { [side]: `${x}px`, top: `${y}px`, width: `${w}px`, transform: `rotate(${rot}deg)` });
    box.append(t);
  }
  const title = doc.createElement('div');
  title.textContent = 'LUZ NEGRA';
  title.className = 'hud-inicio-titulo';
  const cta = doc.createElement('div');
  cta.textContent = 'Clique para jogar';
  cta.className = 'hud-inicio-chamada';
  // Teclas em duas colunas (tecla em destaque, o que faz ao lado).
  const list = doc.createElement('div');
  list.className = 'hud-inicio-teclas';
  for (const [k, v] of [...CONTROLS, ...extra]) {
    const row = doc.createElement('div');
    const key = doc.createElement('b');
    key.textContent = `${k}: `;
    key.className = 'hud-inicio-tecla';
    const what = doc.createElement('span');
    what.textContent = v;
    row.append(key, what);
    list.append(row);
  }
  box.append(title, cta, list);
  // Sala (F3-08): os cliques aqui não começam o jogo (não travam o mouse).
  let roomUi = null;
  if (rooms) roomUi = createRoomControls(doc, rooms);
  if (roomUi) box.append(roomUi.el);
  // Botão de som (F2-11): liga e desliga sem começar o jogo (o clique não trava o mouse).
  let soundButton = null;
  if (sound) {
    soundButton = doc.createElement('button');
    soundButton.id = 'sound-toggle';
    soundButton.type = 'button';
    soundButton.className = 'hud-botao hud-botao-som';
    const label = () => {
      soundButton.textContent = sound.enabled ? 'Som: ligado' : 'Som: desligado';
    };
    label();
    soundButton.addEventListener('click', (e) => {
      e.stopPropagation();
      sound.toggle();
      label();
    });
    box.append(soundButton);
  }
  el.append(box);
  doc.body.appendChild(el);

  const isLocked = () => doc.pointerLockElement === canvas;
  const sync = () => {
    el.style.display = isLocked() ? 'none' : 'flex';
  };
  // A tela fica por cima do jogo, então o clique nela é que pede a trava do mouse.
  // O Chrome recusa a trava logo após o Esc (e rejeita a promessa): ignorar sem erro.
  el.addEventListener('click', () => canvas.requestPointerLock?.()?.catch?.(() => {}));
  doc.addEventListener('pointerlockchange', sync);
  sync();

  return {
    el,
    /** Mostra a situação da sala; null = sem sala (modo sozinho). */
    setRoom(info) {
      roomUi?.setRoom(info);
    },
    get visible() {
      return el.style.display !== 'none';
    },
  };
}

/**
 * Parte da sala na tela inicial: Criar sala, situação, Copiar convite e o link para copiar à mão.
 */
function createRoomControls(doc, rooms) {
  const el = doc.createElement('div');
  el.id = 'room-controls';
  el.className = 'hud-sala';
  el.addEventListener('click', (e) => e.stopPropagation());
  const button = (id, text) => {
    const b = doc.createElement('button');
    b.id = id;
    b.type = 'button';
    b.textContent = text;
    b.className = 'hud-botao hud-botao-sala';
    return b;
  };
  const create = button('create-room', 'Criar sala');
  const copy = button('copy-invite', 'Copiar convite');
  copy.style.display = 'none';
  const status = doc.createElement('div');
  status.id = 'room-status';
  status.className = 'hud-sala-situacao';
  // Link para copiar à mão quando o navegador não deixa copiar sozinho.
  const manual = doc.createElement('input');
  manual.id = 'invite-link';
  manual.readOnly = true;
  manual.className = 'hud-sala-link';
  el.append(create, copy, status, manual);

  let roomText = '';
  let notice = '';
  let noticeTimer = null;
  const render = () => {
    status.textContent = [roomText, notice].filter(Boolean).join(' · ');
    status.style.display = status.textContent ? 'block' : 'none'; // a classe começa escondida
  };
  const flash = (text) => {
    notice = text;
    render();
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => {
      notice = '';
      render();
    }, NET.INVITE_COPIED_TIME * 1000);
  };
  const showManual = (link) => {
    manual.value = link;
    manual.style.display = 'block';
    manual.focus();
    manual.select();
  };

  create.addEventListener('click', () => {
    manual.style.display = 'none';
    rooms.onCreate();
  });
  copy.addEventListener('click', async () => {
    const link = rooms.getInviteLink();
    if (!link) return;
    if (await copyText(doc, link)) {
      manual.style.display = 'none';
      flash('link copiado');
    } else {
      showManual(link);
      flash('copie o link abaixo');
    }
  });

  return {
    el,
    setRoom(info) {
      const text = info ? `Sala ${info.code}: ${info.text}` : '';
      if (text !== roomText) {
        roomText = text;
        render();
      }
      const copyDisplay = info ? '' : 'none';
      if (copy.style.display !== copyDisplay) copy.style.display = copyDisplay;
      const createText = info?.full ? 'Criar outra sala' : 'Criar sala';
      if (create.textContent !== createText) create.textContent = createText;
    },
  };
}

/** Copia um texto. Devolve true se deu certo, false se o navegador não deixou. */
async function copyText(doc, text) {
  try {
    if (doc.defaultView?.navigator?.clipboard?.writeText) {
      await doc.defaultView.navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // sem permissão (ex.: página http fora do localhost): tenta o jeito antigo
  }
  try {
    const area = doc.createElement('textarea');
    area.value = text;
    Object.assign(area.style, { position: 'fixed', opacity: '0' });
    doc.body.appendChild(area);
    area.select();
    const ok = doc.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}
