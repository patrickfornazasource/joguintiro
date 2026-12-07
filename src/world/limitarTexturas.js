// Qualidade baixa: reduz as imagens grandes dos modelos .glb (armas e corredor) para no máximo
// `max` pixels de lado antes de irem para a placa de vídeo. Uma imagem 2048 ocupa ~22 MB na placa;
// em 512 ocupa ~1,4 MB. Placas fracas e o desenho por software (CI) abrem bem mais rápido.
// Cada imagem é reduzida uma vez só (texturas que dividem a mesma imagem continuam dividindo).

/** Lado máximo das imagens dos modelos na qualidade baixa. */
export const LADO_MAXIMO_BAIXA = 512;

const PROPRIEDADES = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'emissiveMap',
  'alphaMap',
  'bumpMap',
  'specularIntensityMap',
  'specularColorMap',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'iridescenceMap',
  'transmissionMap',
  'thicknessMap',
];

/** Novo tamanho (mantém a proporção, lado maior = max). */
export function tamanhoLimitado(largura, altura, max) {
  const lado = Math.max(largura, altura);
  if (!(lado > max)) return { largura, altura };
  const k = max / lado;
  return { largura: Math.max(1, Math.round(largura * k)), altura: Math.max(1, Math.round(altura * k)) };
}

function criarTela(largura, altura) {
  if (typeof document !== 'undefined' && document.createElement) {
    const c = document.createElement('canvas');
    c.width = largura;
    c.height = altura;
    return c;
  }
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(largura, altura);
  return null;
}

/**
 * Reduz as imagens maiores que `max` de todos os materiais dentro de `raiz`.
 * Devolve quantas imagens foram reduzidas. Sem tela de desenho (testes no Node), não faz nada.
 */
export function limitarTexturas(raiz, max = LADO_MAXIMO_BAIXA) {
  const feitas = new Map(); // imagem original -> imagem reduzida
  let reduzidas = 0;
  const tratar = (tex) => {
    const img = tex?.image;
    if (!img) return;
    const largura = img.width ?? 0;
    const altura = img.height ?? 0;
    const novo = tamanhoLimitado(largura, altura, max);
    if (novo.largura === largura && novo.altura === altura) return;
    let menor = feitas.get(img);
    if (!menor) {
      const tela = criarTela(novo.largura, novo.altura);
      const ctx = tela?.getContext?.('2d');
      if (!ctx) return;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, novo.largura, novo.altura);
      menor = tela;
      feitas.set(img, menor);
      reduzidas++;
    }
    tex.image = menor;
    tex.needsUpdate = true;
  };
  raiz.traverse((o) => {
    if (!o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) for (const p of PROPRIEDADES) if (m[p]?.isTexture) tratar(m[p]);
  });
  // Libera a memória das imagens grandes já decodificadas (ImageBitmap).
  for (const img of feitas.keys()) img.close?.();
  return reduzidas;
}
