// Código da sala e link de convite (F3-08). Código puro: roda no navegador, no servidor e nos testes.
//
// - generateRoomCode: código novo para o botão "Criar sala" (NET.ROOM_CODE_LEN caracteres
//   de NET.ROOM_CODE_ALPHABET, sem letras e números que confundem).
// - validateRoomCode: confere um código vindo do endereço ou da rede. Aceita letras minúsculas,
//   números e hífen (as mesmas regras da F3-01), até NET.ROOM_CODE_MAX_LEN. Código inválido: null.
// - roomUrl / inviteUrl: montam o endereço com ?sala= a partir do endereço atual da página
//   (nunca com localhost fixo), mantendo ?mapa= e os outros parâmetros.
import { NET } from '../constants.js';

const ALLOWED = /^[a-z0-9-]+$/;

/**
 * Gera um código de sala novo.
 * @param {() => number} [random] gerador de 0 (incluso) a 1 (excluso); Math.random por padrão.
 */
export function generateRoomCode(random = Math.random, net = NET) {
  const abc = net.ROOM_CODE_ALPHABET;
  let code = '';
  for (let i = 0; i < net.ROOM_CODE_LEN; i++) {
    const k = Math.min(abc.length - 1, Math.floor(random() * abc.length));
    code += abc[k];
  }
  return code;
}

/**
 * Confere um código de sala. Maiúsculas viram minúsculas e espaços nas pontas saem.
 * Devolve o código limpo ou null se estiver vazio, tiver caractere proibido ou for grande demais.
 */
export function validateRoomCode(raw, net = NET) {
  if (typeof raw !== 'string') return null;
  const code = raw.trim().toLowerCase();
  if (code.length === 0 || code.length > net.ROOM_CODE_MAX_LEN) return null;
  return ALLOWED.test(code) ? code : null;
}

/** Endereço atual com ?sala=<código> (troca só a sala; ?mapa= e o resto ficam). */
export function roomUrl(href, code) {
  const url = new URL(href);
  url.searchParams.set('sala', code);
  return url.toString();
}

/**
 * Link para mandar aos amigos: igual ao roomUrl, mas sem ?nome= (cada um usa o próprio nome).
 */
export function inviteUrl(href, code) {
  const url = new URL(roomUrl(href, code));
  url.searchParams.delete('nome');
  return url.toString();
}
