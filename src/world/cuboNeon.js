// Cubo de luz negra (F5 polimento): o antigo cubo de teste da F0-01 (cinza liso, girando no alto do
// centro do mapa) ganha o acabamento do jogo. Só visual: não tem colisão, não está nas caixas do mapa
// e não muda nenhuma regra. Mesma posição, tamanho (1 m) e giro de antes (DEMO.CUBE_SPIN_SPEED).
// Peça: armação de metal escuro, tubos de neon magenta e ciano nas 12 arestas (com halo aditivo, como as
// luminárias do subsolo) e um núcleo violeta de luz negra girando ao contrário dentro.
// Leve: 4 malhas (armação, neon, halo, núcleo), geometria mesclada, nada criado por quadro.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Medidas e cores do cubo (m, cores em hex). Só visual. */
export const CUBO_NEON = Object.freeze({
  LADO: 1,
  BARRA: 0.11, // espessura da armação de metal
  TUBO: 0.032, // raio do tubo de neon (na frente da armação)
  HALO: 0.1, // espessura do halo aditivo em volta do tubo
  NUCLEO: 0.4, // lado do núcleo de luz negra
  NUCLEO_GIRO: -1.7, // giro do núcleo em relação ao cubo (vezes o giro do cubo)
  COR_A: 0xff62e6, // magenta (arestas de cima e de baixo)
  COR_B: 0x6ef8ff, // ciano (arestas de pé)
  HALO_A: 0xff2bd6,
  HALO_B: 0x22f2ff,
  NUCLEO_COR: 0x7a3cff,
  METAL: 0x1a1824,
});

/** As 12 arestas de um cubo de lado `s` centrado na origem: [centro, eixo ('x'|'y'|'z')]. */
export function arestasDoCubo(s = 1) {
  const h = s / 2;
  const out = [];
  for (const a of [-h, h]) for (const b of [-h, h]) {
    out.push([{ x: 0, y: a, z: b }, 'x']);
    out.push([{ x: a, y: 0, z: b }, 'y']);
    out.push([{ x: a, y: b, z: 0 }, 'z']);
  }
  return out;
}

function barra(centro, eixo, comprimento, grossura) {
  const g = new THREE.BoxGeometry(
    eixo === 'x' ? comprimento : grossura,
    eixo === 'y' ? comprimento : grossura,
    eixo === 'z' ? comprimento : grossura,
  );
  g.translate(centro.x, centro.y, centro.z);
  return g;
}

function tubo(centro, eixo, comprimento, raio) {
  const g = new THREE.CylinderGeometry(raio, raio, comprimento, 10, 1);
  if (eixo === 'x') g.rotateZ(Math.PI / 2);
  if (eixo === 'z') g.rotateX(Math.PI / 2);
  g.translate(centro.x, centro.y, centro.z);
  return g;
}

/** Junta geometrias (só posição, normal e uv) numa só. */
function juntar(geoms) {
  const limpas = geoms.map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k);
    return n;
  });
  const g = mergeGeometries(limpas, false);
  for (const x of limpas) x.dispose();
  for (const x of geoms) x.dispose();
  return g;
}

/**
 * Cria o cubo de luz negra. Devolve um grupo (gire o grupo como o cubo antigo) com `update(dt)`, que
 * gira o núcleo por dentro.
 */
export function createNeonCube(cfg = CUBO_NEON) {
  const grupo = new THREE.Group();
  grupo.name = 'cuboNeon';
  const s = cfg.LADO;
  const arestas = arestasDoCubo(s);
  const vertical = ([, eixo]) => eixo === 'y';

  // Armação de metal escuro (um pouco maior que o neon, que fica por fora dela).
  const metal = new THREE.MeshStandardMaterial({ color: cfg.METAL, roughness: 0.38, metalness: 0.85 });
  const armacao = new THREE.Mesh(juntar(arestas.map(([c, e]) => barra(c, e, s + cfg.BARRA, cfg.BARRA))), metal);

  // Tubos de neon: deslocados para fora da aresta, para aparecerem em todos os ângulos.
  const fora = (c) => {
    const k = 1 + (cfg.BARRA * 0.55) / (s / 2);
    return { x: c.x * k, y: c.y * k, z: c.z * k };
  };
  const tubosA = arestas.filter((a) => !vertical(a)).map(([c, e]) => tubo(fora(c), e, s, cfg.TUBO));
  const tubosB = arestas.filter(vertical).map(([c, e]) => tubo(fora(c), e, s, cfg.TUBO));
  const halosA = arestas.filter((a) => !vertical(a)).map(([c, e]) => barra(fora(c), e, s + cfg.HALO, cfg.HALO));
  const halosB = arestas.filter(vertical).map(([c, e]) => barra(fora(c), e, s + cfg.HALO, cfg.HALO));

  const neonA = new THREE.MeshBasicMaterial({ color: cfg.COR_A });
  const neonB = new THREE.MeshBasicMaterial({ color: cfg.COR_B });
  const haloA = new THREE.MeshBasicMaterial({ color: cfg.HALO_A, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false });
  const haloB = new THREE.MeshBasicMaterial({ color: cfg.HALO_B, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false });
  for (const m of [neonA, neonB]) m.userData.artRole = 'ledTube';
  for (const m of [haloA, haloB]) m.userData.artRole = 'ledHalo';

  // Núcleo de luz negra: cubo menor, violeta, que brilha por dentro.
  const nucleoMat = new THREE.MeshStandardMaterial({ color: 0x14081f, emissive: cfg.NUCLEO_COR, emissiveIntensity: 1.6, roughness: 0.3, metalness: 0.2 });
  const nucleo = new THREE.Mesh(new THREE.BoxGeometry(cfg.NUCLEO, cfg.NUCLEO, cfg.NUCLEO), nucleoMat);
  nucleo.rotation.set(Math.PI / 4, 0, Math.atan(Math.SQRT1_2)); // apoiado na ponta
  nucleo.name = 'nucleo';

  grupo.add(
    armacao,
    new THREE.Mesh(juntar(tubosA), neonA),
    new THREE.Mesh(juntar(tubosB), neonB),
    new THREE.Mesh(juntar(halosA), haloA),
    new THREE.Mesh(juntar(halosB), haloB),
    nucleo,
  );
  for (const m of grupo.children) m.renderOrder = m.material.transparent ? 1 : 0;

  /** Gira o núcleo por dentro (dt em s; `giro` é o giro do cubo em rad/s). */
  grupo.userData.update = (dt, giro) => {
    nucleo.rotation.y += giro * cfg.NUCLEO_GIRO * dt;
  };
  return grupo;
}
