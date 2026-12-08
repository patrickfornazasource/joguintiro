// F5 polimento: comprime as texturas grandes do jogo para KTX2 (Basis Universal), que a placa de vídeo
// guarda comprimidas (cerca de 4 a 8 vezes menos memória que a imagem aberta).
//
// Uso (uma vez, na pasta desta ferramenta):
//   cd scripts/art/ktx2 && npm install && node comprimir.mjs [--refazer]
//
// Gera (os originais em webp e glb ficam: são a reserva quando a placa não lê textura comprimida e
// a versão da qualidade baixa):
//   public/art/superficies/*.webp -> public/art/ktx2/superficies/*.ktx2   (paredes, chão, teto, caixas)
//   public/art/pecas/*.webp       -> public/art/ktx2/pecas/*.ktx2         (pichações)
//   public/art/piso/*.webp        -> public/art/ktx2/piso/*.ktx2          (decalques do chão)
//   public/models/*.glb           -> public/models/ktx2/*.glb             (armas, braços, corredor)
//
// Modo de cada textura (pedido do Gerente):
//   - normal, pichação e decalque do chão: UASTC (qualidade alta, vira BC7/ASTC na placa)
//   - o resto (cor, rugosidade, ORM): ETC1S (arquivo pequeno)
// As texturas do mapa e das pichações são viradas de cabeça para baixo (flipY), como o TextureLoader faz;
// as do glb não (o glTF já vem na orientação certa).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '../../..');
const PUB = path.join(RAIZ, 'public');

const kb = (n) => `${(n / 1024).toFixed(0)} KB`;

/** Opções do codificador por modo. */
const MODOS = {
  // Cor: ETC1S em sRGB.
  cor: { isUASTC: false, qualityLevel: 230, compressionLevel: 2, isPerceptual: true, isSetKTX2SRGBTransferFunc: true },
  // Dados lineares (rugosidade, ORM): ETC1S sem sRGB, qualidade máxima (canais independentes).
  dado: { isUASTC: false, qualityLevel: 255, compressionLevel: 2, isPerceptual: false, isSetKTX2SRGBTransferFunc: false },
  // Normal: UASTC com ajuste de normal map e RDO leve, Zstandard para o download.
  normal: { isUASTC: true, isNormalMap: true, uastcLDRQualityLevel: 1, enableRDO: true, rdoQualityLevel: 2, needSupercompression: true, isPerceptual: false, isSetKTX2SRGBTransferFunc: false },
  // Pichação: UASTC em sRGB (traço fino e transparência sem bloco).
  picho: { isUASTC: true, uastcLDRQualityLevel: 2, enableRDO: true, rdoQualityLevel: 1, needSupercompression: true, isPerceptual: true, isSetKTX2SRGBTransferFunc: true },
};

if (!isMainThread) {
  // Trabalhador: recebe { id, entrada (bytes), modo, virar } e devolve o .ktx2.
  const { encodeToKTX2 } = await import('ktx2-encoder');
  const sharp = (await import('sharp')).default;
  const decodificar = async (buf) => {
    const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    return { width: info.width, height: info.height, data: new Uint8Array(data) };
  };
  parentPort.on('message', async ({ id, entrada, modo, virar }) => {
    try {
      const out = await encodeToKTX2(new Uint8Array(entrada), {
        ...MODOS[modo],
        isYFlip: virar,
        generateMipmap: true,
        isKTX2File: true,
        imageDecoder: decodificar,
      });
      parentPort.postMessage({ id, out });
    } catch (err) {
      parentPort.postMessage({ id, erro: String(err?.stack ?? err) });
    }
  });
} else {
  await principal();
}

function criarFila(n) {
  const livres = [];
  const espera = [];
  const pendentes = new Map();
  let proximo = 0;
  const todos = [];
  for (let i = 0; i < n; i++) {
    const w = new Worker(fileURLToPath(import.meta.url));
    w.on('message', ({ id, out, erro }) => {
      const p = pendentes.get(id);
      pendentes.delete(id);
      livres.push(w);
      soltar();
      if (erro) p.reject(new Error(erro));
      else p.resolve(Buffer.from(out));
    });
    w.on('error', (e) => console.error('trabalhador falhou:', e));
    livres.push(w);
    todos.push(w);
  }
  function soltar() {
    while (livres.length && espera.length) {
      const w = livres.pop();
      const tarefa = espera.shift();
      pendentes.set(tarefa.id, tarefa);
      w.postMessage({ id: tarefa.id, entrada: tarefa.entrada, modo: tarefa.modo, virar: tarefa.virar });
    }
  }
  return {
    codificar(entrada, modo, virar) {
      return new Promise((resolve, reject) => {
        espera.push({ id: proximo++, entrada, modo, virar, resolve, reject });
        soltar();
      });
    },
    fechar: () => Promise.all(todos.map((w) => w.terminate())),
  };
}

function modoDaSuperficie(nome) {
  if (nome.includes('-normal-')) return 'normal';
  if (nome.includes('-rugosidade-')) return 'dado';
  return 'cor';
}

function velho(saida, entrada) {
  return !fs.existsSync(saida) || fs.statSync(saida).mtimeMs < fs.statSync(entrada).mtimeMs;
}


async function principal() {
  const refazer = process.argv.includes('--refazer');
  const fila = criarFila(Math.max(1, Math.min(10, os.cpus().length - 1)));
  const tarefas = [];
  const t0 = Date.now();

  // 1) Superfícies do mapa e 2) pichações.
  for (const [pasta, modoFixo] of [['superficies', null], ['pecas', 'picho'], ['piso', 'picho']]) {
    const de = path.join(PUB, 'art', pasta);
    const para = path.join(PUB, 'art', 'ktx2', pasta);
    fs.mkdirSync(para, { recursive: true });
    for (const nome of fs.readdirSync(de).filter((f) => f.endsWith('.webp')).sort()) {
      const entrada = path.join(de, nome);
      const saida = path.join(para, nome.replace(/\.webp$/, '.ktx2'));
      if (!refazer && !velho(saida, entrada)) continue;
      const modo = modoFixo ?? modoDaSuperficie(nome);
      tarefas.push(
        fila.codificar(fs.readFileSync(entrada), modo, true).then((out) => {
          fs.writeFileSync(saida, out);
          console.log(`${pasta}/${nome} [${modo}] ${kb(fs.statSync(entrada).size)} -> ${kb(out.length)}`);
        }),
      );
    }
  }

  // 3) Modelos glb: troca cada imagem webp por KTX2 (extensão KHR_texture_basisu), malha igual.
  tarefas.push(comprimirModelos(fila, refazer));

  await Promise.all(tarefas);
  await fila.fechar();
  console.log(`pronto em ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}

async function comprimirModelos(fila, refazer) {
  const { NodeIO } = await import('@gltf-transform/core');
  const { ALL_EXTENSIONS, KHRTextureBasisu, EXTTextureWebP } = await import('@gltf-transform/extensions');
  const { getTextureColorSpace, listTextureSlots } = await import('@gltf-transform/functions');
  const { MeshoptDecoder, MeshoptEncoder } = await import('meshoptimizer');
  await MeshoptDecoder.ready;
  await MeshoptEncoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

  const de = path.join(PUB, 'models');
  const para = path.join(de, 'ktx2');
  fs.mkdirSync(para, { recursive: true });
  const modelos = fs.readdirSync(de).filter((f) => f.endsWith('.glb')).sort();
  await Promise.all(
    modelos.map(async (nome) => {
      const entrada = path.join(de, nome);
      const saida = path.join(para, nome);
      if (!refazer && !velho(saida, entrada)) return;
      const doc = await io.read(entrada);
      const texturas = doc.getRoot().listTextures();
      await Promise.all(
        texturas.map(async (t) => {
          const slots = listTextureSlots(t);
          const modo = slots.some((s) => /normal/i.test(s)) ? 'normal' : getTextureColorSpace(t) === 'srgb' ? 'cor' : 'dado';
          const out = await fila.codificar(Buffer.from(t.getImage()), modo, false);
          t.setImage(new Uint8Array(out)).setMimeType('image/ktx2');
          if (t.getURI()) t.setURI(t.getURI().replace(/\.\w+$/, '.ktx2'));
        }),
      );
      doc.createExtension(KHRTextureBasisu).setRequired(true);
      for (const ext of doc.getRoot().listExtensionsUsed()) {
        if (ext.extensionName === EXTTextureWebP.EXTENSION_NAME) ext.dispose();
      }
      await io.write(saida, doc);
      console.log(`models/${nome} (${texturas.length} imagens) ${kb(fs.statSync(entrada).size)} -> ${kb(fs.statSync(saida).size)}`);
    }),
  );
}
