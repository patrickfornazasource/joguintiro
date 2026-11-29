// Aviso ao abrir (tela preta): erro antes do primeiro quadro vira um aviso na tela, em português.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startupErrorMessage, showStartupError, watchStartupErrors } from '../src/ui/startupError.js';

/** Página falsa mínima: guarda os elementos criados e acha pelo id. */
function fakeDocument() {
  const all = [];
  const el = (tag) => {
    const e = { tag, id: '', style: {}, children: [], textContent: '', attrs: {} };
    e.setAttribute = (k, v) => (e.attrs[k] = v);
    e.appendChild = (c) => e.children.push(c);
    e.append = (...cs) => e.children.push(...cs);
    all.push(e);
    return e;
  };
  const body = el('body');
  return {
    body,
    createElement: el,
    getElementById: (id) => all.find((e) => e.id === id && isIn(body, e)) ?? null,
  };
}
const isIn = (root, e) => root === e || root.children.some((c) => isIn(c, e));
const texts = (e) => [e.textContent, ...e.children.flatMap(texts)].filter(Boolean);

test('sem WebGL o aviso fala da placa de vídeo e dá passos', () => {
  const m = startupErrorMessage(new Error('Error creating WebGL context.'));
  assert.match(m.title, /placa de vídeo/);
  assert.ok(m.steps.length >= 2);
  assert.equal(m.detail, 'Error creating WebGL context.');
});

test('outro erro pede para recarregar e mandar o Console', () => {
  const m = startupErrorMessage(new Error('x is not defined'));
  assert.match(m.title, /não conseguiu abrir/);
  assert.ok(m.steps.some((s) => /F12/.test(s)));
  assert.equal(startupErrorMessage(undefined).detail, 'erro desconhecido');
  assert.equal(startupErrorMessage('texto').detail, 'texto');
});

test('o aviso entra na página uma vez só', () => {
  const doc = fakeDocument();
  showStartupError(new Error('Error creating WebGL context.'), doc);
  showStartupError(new Error('outro'), doc);
  const box = doc.getElementById('erro-ao-abrir');
  assert.ok(box, 'o aviso não entrou na página');
  assert.equal(doc.body.children.length, 1);
  assert.ok(texts(box).some((t) => /placa de vídeo/.test(t)));
});

test('erro antes do primeiro quadro mostra o aviso; depois de pronto, não cobre o jogo', () => {
  const listeners = {};
  const win = { document: fakeDocument(), __READY: false, addEventListener: (t, f) => (listeners[t] = f) };
  watchStartupErrors(win);
  win.__READY = true;
  listeners.error({ error: new Error('depois de pronto') });
  assert.equal(win.document.getElementById('erro-ao-abrir'), null, 'erro no meio do jogo não pode cobrir a tela');
  win.__READY = false;
  listeners.unhandledrejection({ reason: new Error('Error creating WebGL context.') });
  assert.ok(win.document.getElementById('erro-ao-abrir'));
});
