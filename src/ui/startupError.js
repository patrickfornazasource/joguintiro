// Erro ao abrir o jogo: em vez de tela preta, mostra o que aconteceu e o que fazer.
// Vale só até o jogo desenhar o primeiro quadro (window.__READY); depois disso um erro não cobre o jogo.

/** Texto do aviso para uma pessoa que não programa. `err` pode ser um Error, um texto ou nada. */
export function startupErrorMessage(err) {
  const detail = String((err && err.message) || err || 'erro desconhecido');
  if (/webgl/i.test(detail)) {
    return {
      title: 'O navegador não deixou o jogo usar a placa de vídeo (WebGL).',
      steps: [
        'Feche o navegador inteiro e abra de novo (às vezes ele bloqueia a placa de vídeo depois de um travamento).',
        'Confira se a "aceleração de hardware" está ligada nas configurações do navegador.',
        'Tente outro navegador (Chrome, Edge ou Firefox).',
      ],
      detail,
    };
  }
  return {
    title: 'O jogo não conseguiu abrir.',
    steps: [
      'Recarregue a página (F5).',
      'Se continuar, aperte F12, abra a aba Console e mande uma foto dela.',
    ],
    detail,
  };
}

/** Mostra o aviso por cima de tudo (uma vez só). */
export function showStartupError(err, doc = document) {
  const old = doc.getElementById('erro-ao-abrir');
  // O aviso genérico do index.html (código ainda não carregou) dá lugar ao aviso com o erro de verdade.
  if (old && old.getAttribute && old.getAttribute('data-sem-codigo') === '1') old.remove();
  else if (old) return;
  const m = startupErrorMessage(err);
  const box = doc.createElement('div');
  box.id = 'erro-ao-abrir';
  box.setAttribute('role', 'alert');
  box.style.cssText =
    'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:#08060c;color:#eee;' +
    'font:16px/1.5 system-ui,sans-serif;z-index:99999;padding:24px';
  const card = doc.createElement('div');
  card.style.cssText = 'max-width:640px;border:1px solid #22f2ff;border-radius:8px;padding:24px;background:#100c18';
  const h = doc.createElement('h1');
  h.textContent = 'LUZ NEGRA';
  h.style.cssText = 'margin:0 0 12px;font-size:22px;letter-spacing:4px';
  const p = doc.createElement('p');
  p.textContent = m.title;
  p.style.cssText = 'margin:0 0 12px;color:#ff8a1f;font-weight:600';
  const ol = doc.createElement('ol');
  for (const s of m.steps) {
    const li = doc.createElement('li');
    li.textContent = s;
    ol.appendChild(li);
  }
  const small = doc.createElement('p');
  small.textContent = `Detalhe: ${m.detail}`;
  small.style.cssText = 'margin:12px 0 0;color:#888;font-size:13px;word-break:break-word';
  card.append(h, p, ol, small);
  box.appendChild(card);
  doc.body.appendChild(box);
}

/** Liga o aviso para erros que acontecem antes do primeiro quadro do jogo. */
export function watchStartupErrors(win = window) {
  const onError = (err) => {
    if (!win.__READY) showStartupError(err, win.document);
  };
  win.addEventListener('error', (e) => onError(e.error || e.message));
  win.addEventListener('unhandledrejection', (e) => onError(e.reason));
}
