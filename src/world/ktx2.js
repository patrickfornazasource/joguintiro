// F5 polimento: texturas comprimidas na placa de vídeo (KTX2 / Basis Universal).
// As texturas grandes (mapa, pichações, armas, braços, corredor) têm uma cópia .ktx2 gerada por
// scripts/art/ktx2/comprimir.mjs. A placa guarda essa cópia comprimida (BC7/BC1, ASTC ou ETC2), com
// cerca de 4 a 8 vezes menos memória que a imagem aberta.
// Reserva: na qualidade baixa, ou quando a placa (WebGPU ou WebGL2) não lê nenhum formato comprimido,
// o jogo continua com os webp e glb originais, como antes.
import * as THREE from 'three';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { getArtQuality } from '../config/artPalette.js';

/** Pasta do decodificador Basis (copiado de three/examples/jsm/libs/basis para public/basis). */
export const BASIS_PASTA = '/basis/';

let loader = null;
let ativo = false;
/** Promessa: true quando o decodificador Basis abriu (sem ele, os modelos usam o .glb original). */
let decodificadorPronto = Promise.resolve(false);

/** Algum formato comprimido que a placa lê direto (sem isso o Basis abriria a imagem inteira). */
export function temFormatoComprimido(cfg) {
  if (!cfg) return false;
  return Boolean(cfg.astcSupported || cfg.bptcSupported || cfg.dxtSupported || cfg.etc2Supported || cfg.etc1Supported);
}

/**
 * Prepara o carregador KTX2 para este renderizador (chame depois de renderer.init() e depois de escolher
 * a qualidade). Devolve true quando as cópias comprimidas vão ser usadas.
 */
export function iniciarKtx2(renderer, quality = getArtQuality()) {
  ativo = false;
  if (!renderer || typeof window === 'undefined' || quality === 'baixa') return false;
  if (new URLSearchParams(window.location?.search ?? '').get('ktx2') === '0') return false; // comparação antes/depois
  try {
    const k = new KTX2Loader().setTranscoderPath(BASIS_PASTA).setWorkerLimit(2);
    k.detectSupport(renderer);
    if (!temFormatoComprimido(k.workerConfig)) {
      k.dispose();
      return false;
    }
    loader = k;
    ativo = true;
    decodificadorPronto = k.init().then(
      () => true,
      (err) => {
        console.warn('LUZ NEGRA: decodificador de texturas comprimidas não abriu; usando os modelos originais.', err);
        return false;
      },
    );
  } catch (err) {
    console.warn('LUZ NEGRA: texturas comprimidas indisponíveis; usando as originais.', err);
  }
  window.__KTX2 = ativo; // npm run shot e as medições mostram se a cópia comprimida foi usada
  return ativo;
}

export function ktx2Ativo() {
  return ativo;
}

/** Endereço da cópia comprimida de uma imagem do mapa, de pichação ou de decalque do chão (/art/x/y.webp -> /art/ktx2/x/y.ktx2). */
export function urlKtx2DaArte(url) {
  return url.replace(/^\/art\/(superficies|pecas|piso)\/([^/]+)\.webp$/, '/art/ktx2/$1/$2.ktx2');
}

/** Endereço do modelo com texturas comprimidas (/models/x.glb -> /models/ktx2/x.glb). */
export function urlKtx2DoModelo(url) {
  return url.replace(/^\/models\/([^/]+\.glb)$/, '/models/ktx2/$1');
}

/**
 * Carrega um modelo .glb: a versão com texturas comprimidas quando o KTX2 está ligado e, se ela falhar
 * (arquivo, decodificador ou placa), o .glb original. Devolve a mesma promessa do loadAsync.
 */
export function carregarModelo(gltfLoader, url) {
  if (!ativo) return gltfLoader.loadAsync(url);
  return decodificadorPronto.then((ok) => {
    if (!ok) return gltfLoader.loadAsync(url);
    gltfLoader.setKTX2Loader(loader);
    return gltfLoader.loadAsync(urlKtx2DoModelo(url)).catch((err) => {
      console.warn(`LUZ NEGRA: modelo comprimido falhou, usando o original ${url}:`, err);
      return gltfLoader.loadAsync(url);
    });
  });
}

/** Vira a textura vazia numa textura comum com a imagem webp original (reserva quando o KTX2 falha). */
function usarReservaWebp(tex, url, fim) {
  new THREE.ImageLoader().load(
    url,
    (img) => {
      tex.isCompressedTexture = false;
      tex.image = img;
      tex.mipmaps = [];
      tex.format = THREE.RGBAFormat;
      tex.type = THREE.UnsignedByteType;
      tex.flipY = true; // como o TextureLoader
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.needsUpdate = true;
      fim();
    },
    undefined,
    () => fim(),
  );
}

/**
 * Carrega uma imagem do mapa ou de pichação. Devolve na hora uma textura (como o TextureLoader), que
 * recebe a cópia comprimida quando ela chega. Sem KTX2 ativo devolve null (quem chama usa o TextureLoader).
 * `fim` é chamado uma vez quando termina (com ou sem erro).
 */
export function carregarArteKtx2(url, fim = () => {}) {
  const urlK = ativo ? urlKtx2DaArte(url) : url;
  if (!ativo || urlK === url) return null;
  const tex = new THREE.CompressedTexture([], 4, 4); // vazia até a cópia chegar (a placa usa a textura padrão)
  tex.flipY = false; // a cópia já foi gravada virada, igual ao TextureLoader
  loader.load(
    urlK,
    (t) => {
      tex.image = t.image;
      tex.mipmaps = t.mipmaps;
      tex.format = t.format;
      tex.type = t.type;
      tex.generateMipmaps = false;
      tex.minFilter = t.mipmaps.length > 1 ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      tex.premultiplyAlpha = t.premultiplyAlpha;
      tex.needsUpdate = true;
      fim();
    },
    undefined,
    (err) => {
      console.warn(`LUZ NEGRA: textura comprimida falhou, usando o original ${url}:`, err);
      usarReservaWebp(tex, url, fim);
    },
  );
  return tex;
}
