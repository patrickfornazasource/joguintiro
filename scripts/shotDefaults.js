// Endereço padrão de algumas conferências do npm run shot (scripts/shot.js). Separado para ter teste.

/** Conferências da Tinta UV que só fazem sentido na estação 11 do treino (a escada de Tinta UV). */
export const UV_DEFAULT_PARAMS = 'mapa=treino&spawn=11';

/**
 * Completa o endereço (?a=1&b=2) com o padrão das conferências: --conferir-uv e --conferir-acender-uv
 * vão para ?mapa=treino&spawn=11 quando o endereço não escolhe mapa (com outro mapa, fica como está).
 * @param {string} urlParams endereço pedido ('' ou começando com ?)
 * @param {{ uv?: boolean, uvReveal?: boolean }} opts
 */
export function withDefaultParams(urlParams, opts) {
  if (!(opts.uv || opts.uvReveal) || /[?&]mapa=/.test(urlParams)) return urlParams;
  return urlParams ? `${urlParams}&${UV_DEFAULT_PARAMS}` : `?${UV_DEFAULT_PARAMS}`;
}
