// Ar do galpão com profundidade: névoa de altura (mais densa perto do chão, some para cima) e feixes
// de luz suaves saindo das luminárias do teto e dos focos neon principais.
// - Névoa: um nó de névoa da cena (scene.fogNode), sem passo extra de desenho.
// - Feixes: cones aditivos instanciados (2 desenhos no total), que somem nas bordas, embaixo e perto
//   da câmera. Não fazem sombra nem acendem nada: só imagem.
// - Qualidade baixa e ?reduzir=1: névoa simples (a FogExp2 de sempre) e sem feixes. Média: metade.
// A lista dos feixes (posição, tamanho e cor) fica em feixesLuz() e em scene.userData.feixesLuz,
// para outros efeitos (ex.: poeira flutuando dentro deles) saberem onde ficam.
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { uniform, fog, densityFogFactor, positionWorld, positionView, positionViewDirection, normalView, uv, smoothstep, exp, abs, dot, pow, float, cos } from 'three/tsl';
import { ATMOSFERA } from '../config/atmosfera.js';
import { getArtQuality } from '../config/artPalette.js';
import { resolveReduceFx } from '../player/localPlayer.js';
import { zoneLightsForMap } from './subsoloLighting.js';

let _feixes = [];

/**
 * Feixes de luz do mapa atual. Cada um: { tipo: 'teto' | 'neon', topo: {x, y, z} (de onde sai),
 * base: {x, y, z} (até onde chega, no meio), altura (m), raioTopo e raioBase (m, meia largura;
 * nos do teto, raioTopo/raioBase = [ao longo da luminária, de lado]), giroY (rad), cor ('#rrggbb') }.
 */
export function feixesLuz() {
  return _feixes;
}

/** Névoa de altura (nó de névoa da cena). Devolve os parâmetros usados, ou null se ficou a simples. */
export function aplicarNevoaAltura(scene, { mapId = 'sandbox', simples = false } = {}) {
  if (simples) return null;
  const c = ATMOSFERA.NEVOA[mapId] ?? ATMOSFERA.NEVOA.sandbox;
  const density = uniform(c.DENSIDADE);
  const heightDensity = uniform(c.ALTURA_DENSIDADE);
  const base0 = uniform(c.ALTURA_BASE);
  const falloff = uniform(c.ALTURA_QUEDA);
  const maxF = uniform(c.MAX);
  const viewZ = positionView.z.negate();
  const base = densityFogFactor(density);
  // Perto do chão a névoa engrossa com a distância; acima de ALTURA_BASE ela some aos poucos.
  const heightK = exp(positionWorld.y.sub(base0).max(0).mul(falloff).negate());
  const extra = exp(viewZ.mul(heightDensity).negate()).oneMinus().mul(heightK);
  const factor = base.add(extra.mul(base.oneMinus())).clamp(0, maxF);
  scene.fogNode = fog(uniform(new THREE.Color(c.COR)), factor);
  return c;
}

/** Cone/fatia de luz com 1 m de altura, topo em y = 0 e base em y = -1 (normais recalculadas). */
function beamGeometry(topX, topZ, botX, botZ) {
  const g = new THREE.CylinderGeometry(1, 1, 1, 20, 1, true);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const top = pos.getY(i) > 0;
    pos.setX(i, pos.getX(i) * (top ? topX : botX));
    pos.setZ(i, pos.getZ(i) * (top ? topZ : botZ));
  }
  g.translate(0, -0.5, 0);
  g.computeVertexNormals();
  return g;
}

function beamMaterial(forca, fatia = false) {
  const fc = ATMOSFERA.FEIXES;
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  m.color.set(0xffffff);
  // Some nas bordas (vistas de lado), embaixo (perto do chão) e quando a câmera chega perto.
  const edge = pow(abs(dot(normalView, positionViewDirection)), float(1.5));
  const vert = pow(uv().y.clamp(0, 1), float(1.7)); // base nunca negativa (pow de negativo dá NaN)
  const near = smoothstep(float(fc.SUMIR_PERTO[0]), float(fc.SUMIR_PERTO[1]), positionView.z.negate());
  let op = edge.mul(vert).mul(near).mul(uniform(forca));
  // Fatia (luminária comprida): mais forte no meio da face e sumindo para as pontas (sem borda dura).
  if (fatia) op = op.mul(pow(abs(cos(uv().x.mul(Math.PI * 2))), float(1.4)));
  m.opacityNode = op.clamp(0, 1);
  m.userData.artRole = 'feixeLuz';
  return m;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _c = new THREE.Color();
const _hsl = { h: 0, s: 0, l: 0 };

/**
 * Monta os feixes. `lamps`: luminárias do teto ({ x, y, z, length, rotY, mat }); `neons`: focos neon
 * ({ pos: [x, y, z], color }). `quality`: 'alta' | 'media' | 'baixa'. Devolve o grupo (vazio se desligado).
 */
export function criarFeixesLuz({ lamps = [], neons = [], quality = 'alta', reduzir = false, floorY = 0, mapId = 'sandbox' } = {}) {
  const group = new THREE.Group();
  group.name = 'feixesLuz';
  _feixes = [];
  if (quality === 'baixa' || reduzir) return group;
  const fc = ATMOSFERA.FEIXES;
  const forcaMapa = fc.MAPA?.[mapId] ?? { TETO: 1, NEON: 1 };
  const step = quality === 'media' ? 2 : 1;
  const tetoList = lamps.filter((_, i) => i % step === 0).slice(0, fc.MAX_TETO);
  const neonList = neons.slice(0, Math.ceil(fc.MAX_NEON / step));

  if (tetoList.length) {
    const t = fc.TETO;
    // Unidade: 1 m de comprimento de luminária (x) por 1 m de altura; escala por instância.
    const geo = beamGeometry(0.5, t.LARGURA_TOPO, 0.5 + t.ABRE, t.LARGURA_BASE);
    const inst = new THREE.InstancedMesh(geo, beamMaterial(t.FORCA * forcaMapa.TETO, true), tetoList.length);
    tetoList.forEach((l, i) => {
      const h = Math.max(1, (l.y - floorY) * t.COMPRIMENTO);
      _p.set(l.x, l.y - 0.08, l.z);
      _q.setFromEuler(_e.set(0, l.rotY ?? 0, 0));
      _s.set(l.length, h, Math.max(4, l.length));
      inst.setMatrixAt(i, _m.compose(_p, _q, _s));
      _c.copy(l.mat?.color ?? _c.set(0x66e0ff));
      inst.setColorAt(i, _c);
      _feixes.push({
        tipo: 'teto',
        topo: { x: l.x, y: l.y, z: l.z },
        base: { x: l.x, y: l.y - h, z: l.z },
        altura: h,
        raioTopo: [l.length * 0.5, t.LARGURA_TOPO * _s.z],
        raioBase: [l.length * (0.5 + t.ABRE), t.LARGURA_BASE * _s.z],
        giroY: l.rotY ?? 0,
        cor: `#${_c.getHexString()}`,
      });
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.frustumCulled = false;
    inst.renderOrder = 2;
    inst.name = 'feixesTeto';
    group.add(inst);
  }

  if (neonList.length) {
    const n = fc.NEON;
    const geo = beamGeometry(n.RAIO_TOPO, n.RAIO_TOPO, n.RAIO_BASE, n.RAIO_BASE);
    const inst = new THREE.InstancedMesh(geo, beamMaterial(n.FORCA * forcaMapa.NEON), neonList.length);
    neonList.forEach((s, i) => {
      const [x, y, z] = s.pos;
      const h = Math.max(1, (y - floorY) * n.COMPRIMENTO);
      _p.set(x, y, z);
      _q.identity();
      _s.set(1, h, 1);
      inst.setMatrixAt(i, _m.compose(_p, _q, _s));
      _c.set(s.color);
      // Focos rosa e roxos (cor quente-violeta) aparecem pouco no ar escuro: um pouco mais fortes.
      const hue = _c.getHSL(_hsl).h;
      const quente = hue > 0.7 && hue < 0.97;
      const cor = `#${_c.getHexString()}`;
      if (quente) _c.multiplyScalar(fc.NEON_QUENTE ?? 1);
      inst.setColorAt(i, _c);
      _feixes.push({ tipo: 'neon', topo: { x, y, z }, base: { x, y: y - h, z }, altura: h, raioTopo: n.RAIO_TOPO, raioBase: n.RAIO_BASE, giroY: 0, cor });
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.frustumCulled = false;
    inst.renderOrder = 2;
    inst.name = 'feixesNeon';
    group.add(inst);
  }
  return group;
}

/**
 * Monta o ar do mapa na cena (depois das luzes): névoa de altura e feixes das luminárias do teto e dos
 * focos neon. Qualidade baixa e ?reduzir=1: névoa simples e sem feixes. ?nevoa=0 desliga os dois
 * (para medir o custo). Guarda a lista dos feixes em scene.userData.feixesLuz.
 */
export function montarArDoGalpao(scene, map, { search = globalThis.location?.search ?? '', storage = null, quality = getArtQuality() } = {}) {
  let store = storage;
  try {
    store = store ?? globalThis.localStorage ?? null;
  } catch {
    store = null;
  }
  const reduzir = resolveReduceFx(search, store);
  _feixes = [];
  if (new URLSearchParams(search).get('nevoa') !== '0') {
    aplicarNevoaAltura(scene, { mapId: map?.id ?? 'sandbox', simples: quality === 'baixa' || reduzir });
    const lamps = [];
    scene.traverse((o) => {
      if (o.userData?.ceilingLamps) lamps.push(...o.userData.ceilingLamps);
    });
    scene.add(criarFeixesLuz({ lamps, neons: zoneLightsForMap(map?.id ?? 'sandbox'), quality, reduzir, mapId: map?.id ?? 'sandbox' }));
  }
  scene.userData.feixesLuz = _feixes;
  return _feixes;
}
