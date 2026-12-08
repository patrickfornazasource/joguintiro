// Modelagem 3D detalhada de todas as luzes neon do subsolo (100% WebGPU-safe, zero shader custom,
// InstancedMesh e geometria mesclada, zero objeto criado por quadro, zero luz pontual extra):
// 1. Luminarias de teto: calha metalica com chanfro, refletor interno, tampas laterais, tubo
//    cilindrico de 14 lados com soquetes/tampas nas pontas, presilhas, hastes/correntes com
//    flanges no teto e cabo eletrico saindo em curva.
// 2. Barras verticais de parede: perfil de aluminio chanfrado, tampas, suportes de parede,
//    tubo cilindrico de 14 lados com tampas, duplo halo aditivo e chicote de cabo.
// 3. Fitas LED (rodapes e bordas de blocos): perfil de aluminio em U com espessura + difusor
//    arredondado com espessura + tampas nas pontas + halo aditivo.
// 4. Letreiros neon de parede: caixa/placa metalica com moldura e parafusos sextavados, tubo de
//    vidro cilindrico dobrado acompanhando cada letra e a borda (TubeGeometry), presilhas/suportes,
//    tampas de eletrodo, transformador pequeno com aletas e fiacao curva.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLYPHS } from './graffitiPieces.js';

const DUMMY = new THREE.Object3D();
const V_RIGHT = new THREE.Vector3();
const V_UP = new THREE.Vector3();
const V_FWD = new THREE.Vector3();
const M_TMP = new THREE.Matrix4();

function safeMerge(geoms) {
  if (!geoms.length) return null;
  const norm = geoms.map((g) => {
    const ng = g.index ? g.toNonIndexed() : g.clone();
    if (!ng.attributes.normal) ng.computeVertexNormals();
    if (!ng.attributes.uv) {
      ng.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(ng.attributes.position.count * 2), 2));
    }
    for (const k of Object.keys(ng.attributes)) {
      if (k !== 'position' && k !== 'normal' && k !== 'uv') ng.deleteAttribute(k);
    }
    return ng;
  });
  const merged = mergeGeometries(norm, false);
  for (const g of norm) g.dispose();
  return merged;
}

function makeInstanced(geometry, material, matrices) {
  if (!geometry || !matrices.length) return null;
  const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
  for (let i = 0; i < matrices.length; i++) {
    mesh.setMatrixAt(i, matrices[i]);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  return mesh;
}

/** Cria uma matriz 4x4 a partir de posicao, rotacao Euler XYZ e escala. */
function matTRS(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  DUMMY.position.set(x, y, z);
  DUMMY.rotation.set(rx, ry, rz);
  DUMMY.scale.set(sx, sy, sz);
  DUMMY.updateMatrix();
  return DUMMY.matrix.clone();
}

/** Cria uma matriz 4x4 a partir de origem, eixos ortonormais (dirX, dirY, dirZ) e escala. */
function matBasis(ox, oy, oz, ax, ay, az, sx = 1, sy = 1, sz = 1) {
  V_RIGHT.copy(ax).multiplyScalar(sx);
  V_UP.copy(ay).multiplyScalar(sy);
  V_FWD.copy(az).multiplyScalar(sz);
  M_TMP.makeBasis(V_RIGHT, V_UP, V_FWD);
  M_TMP.setPosition(ox, oy, oz);
  return M_TMP.clone();
}

// =============================================================================
// GEOMETRIAS EXTRUDADAS COMPARTILHADAS (calha chanfrada, perfil de aluminio, difusor, cabo)
// =============================================================================

/**
 * Calha metalica industrial com chanfro a 45 graus (comprimento unitario 1.0 ao longo do eixo X,
 * centro em X=0, face inferior aberta voltada para -Y onde fica o tubo neon).
 */
function createChamferedTroughGeometry() {
  const s = new THREE.Shape();
  // Perfil em plano XY (sera girado para extrudar ao longo de X):
  // largura externa 0.34 m, altura 0.14 m, ombros chanfrados + abas internas
  s.moveTo(-0.17, -0.05);
  s.lineTo(-0.17, 0.02);
  s.lineTo(-0.10, 0.09);
  s.lineTo(0.10, 0.09);
  s.lineTo(0.17, 0.02);
  s.lineTo(0.17, -0.05);
  s.lineTo(0.135, -0.05);
  s.lineTo(0.135, 0.01);
  s.lineTo(0.082, 0.062);
  s.lineTo(-0.082, 0.062);
  s.lineTo(-0.135, 0.01);
  s.lineTo(-0.135, -0.05);
  s.closePath();

  const geom = new THREE.ExtrudeGeometry(s, {
    depth: 1.0,
    bevelEnabled: false,
    curveSegments: 2,
  });
  // ExtrudeGeometry extruda em +Z [0..1]; centraliza e gira para o comprimento ficar no eixo X [-0.5..0.5]
  geom.translate(0, 0, -0.5);
  geom.rotateY(Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

/** Tampa chanfrada de ponta para a calha metalica da luminaria de teto (espessura 0.04 m em X). */
function createTroughEndCapGeometry() {
  const s = new THREE.Shape();
  s.moveTo(-0.176, -0.054);
  s.lineTo(-0.176, 0.024);
  s.lineTo(-0.104, 0.096);
  s.lineTo(0.104, 0.096);
  s.lineTo(0.176, 0.024);
  s.lineTo(0.176, -0.054);
  s.closePath();

  const geom = new THREE.ExtrudeGeometry(s, { depth: 0.045, bevelEnabled: false });
  geom.translate(0, 0, -0.0225);
  geom.rotateY(Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Perfil de aluminio em U chanfrado (comprimento unitario 1.0 ao longo do eixo X)
 * para fitas LED de rodape/blocos e barras verticais de parede.
 */
function createAluminumChannelGeometry() {
  const s = new THREE.Shape();
  // Largura 0.095 m, altura 0.062 m, paredes laterais visiveis segurando o difusor
  s.moveTo(-0.048, -0.032);
  s.lineTo(0.048, -0.032);
  s.lineTo(0.048, 0.026);
  s.lineTo(0.034, 0.030);
  s.lineTo(0.032, -0.016);
  s.lineTo(-0.032, -0.016);
  s.lineTo(-0.034, 0.030);
  s.lineTo(-0.048, 0.026);
  s.closePath();

  const geom = new THREE.ExtrudeGeometry(s, { depth: 1.0, bevelEnabled: false });
  geom.translate(0, 0, -0.5);
  geom.rotateY(Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

/** Difusor arredondado de policarbonato com espessura (comprimento unitario 1.0 ao longo de X). */
function createLedDiffuserGeometry() {
  const s = new THREE.Shape();
  s.moveTo(-0.031, -0.012);
  s.lineTo(0.031, -0.012);
  s.lineTo(0.031, 0.018);
  s.absarc(0, 0.018, 0.031, 0, Math.PI, false);
  s.closePath();

  const geom = new THREE.ExtrudeGeometry(s, { depth: 1.0, bevelEnabled: false, curveSegments: 6 });
  geom.translate(0, 0, -0.5);
  geom.rotateY(Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

/** Cabo eletrico em curva natural saindo da ponta da luminaria de teto ate a caixa de passagem. */
function createFixtureCableGeometry() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.0, 0.02, 0.0),
    new THREE.Vector3(0.24, -0.08, 0.06),
    new THREE.Vector3(0.46, 0.14, 0.10),
    new THREE.Vector3(0.56, 0.62, 0.05),
    new THREE.Vector3(0.58, 0.96, 0.0),
  ]);
  return new THREE.TubeGeometry(curve, 12, 0.018, 6, false);
}

/** Chicote de cabo saindo da base de uma barra vertical de neon na parede. */
function createWallWhipCableGeometry() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.0, 0.0, 0.0),
    new THREE.Vector3(0.0, -0.18, 0.05),
    new THREE.Vector3(0.14, -0.34, 0.03),
    new THREE.Vector3(0.28, -0.36, -0.06),
  ]);
  return new THREE.TubeGeometry(curve, 8, 0.015, 6, false);
}

// =============================================================================
// COLETOR DE LUMINARIAS, BARRAS VERTICAIS E FITAS LED (tudo em InstancedMesh)
// =============================================================================

export function createNeonFixtureBuilder({ steelMat, cableMat, ledMats, haloMats, outerHaloMats, quality = 'media' }) {
  const isLow = quality === 'baixa';
  // Materiais metalicos complementares (100% MeshStandardMaterial WebGPU-safe)
  const aluminumMat = new THREE.MeshStandardMaterial({
    color: '#9aa4b6',
    emissive: new THREE.Color(0x141824),
    emissiveIntensity: 0.22,
    roughness: 0.28,
    metalness: 0.84,
    envMapIntensity: 2.4,
  });
  const reflectorMat = new THREE.MeshStandardMaterial({
    color: '#d4dce8',
    emissive: new THREE.Color(0x1c2030),
    emissiveIntensity: 0.26,
    roughness: 0.18,
    metalness: 0.90,
    envMapIntensity: 2.8,
  });
  const socketMat = new THREE.MeshStandardMaterial({
    color: '#252630',
    roughness: 0.58,
    metalness: 0.32,
  });

  // Listas de matrizes por tipo de peca
  const troughMats = [];
  const troughCapMats = [];
  const reflectorMats = [];
  const rodMats = [];
  const flangeMats = [];
  const clipMats = [];
  const socketCapMats = [];
  const cableMats = [];
  const whipCableMats = [];
  const aluChannelMats = [];
  const aluEndCapMats = [];
  const wallBracketMats = [];

  const colorKeys = Object.keys(ledMats);
  const tubeByColor = Object.fromEntries(colorKeys.map((k) => [k, []]));
  /** Luminárias do teto (posição, comprimento, giro e material do tubo): usadas pelos feixes de luz. */
  const ceilingLamps = [];
  const tubeInnerHaloByColor = Object.fromEntries(colorKeys.map((k) => [k, []]));
  const tubeOuterHaloByColor = Object.fromEntries(colorKeys.map((k) => [k, []]));
  const diffuserByColor = Object.fromEntries(colorKeys.map((k) => [k, []]));
  const diffuserHaloByColor = Object.fromEntries(colorKeys.map((k) => [k, []]));
  const flickerTubes = [];

  const axX = new THREE.Vector3();
  const axY = new THREE.Vector3();
  const axZ = new THREE.Vector3();

  /**
   * Adiciona uma luminaria industrial completa de teto:
   * calha metalica chanfrada + refletor + tampas laterais + tubo 14 lados + tampas/soquetes +
   * presilhas + 2 hastes/correntes com anel e flange presas em ceilY + cabo eletrico saindo.
   */
  function addCeilingLamp({ x, y, z, length = 10.0, rotY = 0, color = 'cyan', ceilY = 19.15, flicker = false, flickerSeed = 0 }) {
    const colKey = ledMats[color] ? color : 'cyan';
    ceilingLamps.push({ x, y, z, length, rotY, colKey, mat: ledMats[colKey] });
    const cos = Math.cos(rotY);
    const sin = Math.sin(rotY);
    // Eixo local X = ao longo do comprimento da luminaria; Y = para cima; Z = lateral
    axX.set(cos, 0, -sin);
    axY.set(0, 1, 0);
    axZ.set(sin, 0, cos);

    const hoodY = y + 0.11;
    // 1. Calha metalica chanfrada + refletor interno metalico
    troughMats.push(matBasis(x, hoodY, z, axX, axY, axZ, length + 0.16, 1.0, 1.0));
    reflectorMats.push(matBasis(x, hoodY + 0.048, z, axX, axY, axZ, length, 0.016, 0.17));

    // 2. Tampas metalicas nas duas pontas da calha
    const halfL = (length + 0.16) * 0.5;
    troughCapMats.push(matBasis(x + axX.x * halfL, hoodY, z + axX.z * halfL, axX, axY, axZ, 1, 1, 1));
    troughCapMats.push(matBasis(x - axX.x * halfL, hoodY, z - axX.z * halfL, axX, axY, axZ, 1, 1, 1));

    // 3. Tubo cilindrico de 14 lados (alinhado ao eixo X) + duplo halo aditivo
    const tubeLen = Math.max(0.4, length - 0.18);
    const tubeR = 0.056;
    // CylinderGeometry tem eixo em Y -> trocamos basis (axY, axX, -axZ) para alinhar eixo Y do cilindro em axX
    const negZ = axZ.clone().negate();
    const tubeMat4 = matBasis(x, y, z, axY, axX, negZ, tubeR, tubeLen, tubeR);
    const innerMat4 = matBasis(x, y, z, axY, axX, negZ, tubeR * 2.35, tubeLen + 0.04, tubeR * 2.35);
    const outerMat4 = matBasis(x, y, z, axY, axX, negZ, tubeR * 4.4, tubeLen + 0.08, tubeR * 4.4);
    if (flicker) {
      flickerTubes.push({
        colKey,
        seed: flickerSeed || (flickerTubes.length * 37 + 11),
        tubeMat4,
        innerMat4,
        outerMat4,
      });
    } else {
      tubeByColor[colKey].push(tubeMat4);
      tubeInnerHaloByColor[colKey].push(innerMat4);
      tubeOuterHaloByColor[colKey].push(outerMat4);
    }

    // 4. Tampas/soquetes cilindricos nas pontas do tubo de vidro
    const capOff = tubeLen * 0.5 + 0.04;
    for (const sign of [-1, 1]) {
      const cx = x + axX.x * (capOff * sign);
      const cz = z + axX.z * (capOff * sign);
      socketCapMats.push(matBasis(cx, y, cz, axY, axX, negZ, tubeR * 1.24, 0.09, tubeR * 1.24));
      // Suporte vertical do soquete ate a calha
      clipMats.push(matBasis(cx, y + 0.075, cz, axX, axY, axZ, 0.055, 0.11, 0.09));
    }

    // 5. Presilhas intermediarias segurando o tubo na calha
    const clipSpans = length > 8 ? [-0.30, 0, 0.30] : [-0.26, 0.26];
    for (const frac of clipSpans) {
      const px = x + axX.x * (length * frac);
      const pz = z + axX.z * (length * frac);
      clipMats.push(matBasis(px, y + 0.035, pz, axX, axY, axZ, 0.045, 0.12, 0.145));
    }

    // 6. Duas hastes/correntes de suspensao presas ao teto com anel e flange superior
    const topHoodY = hoodY + 0.09;
    const rodLen = Math.max(0.25, ceilY - topHoodY);
    const rodMidY = topHoodY + rodLen * 0.5;
    for (const sign of [-1, 1]) {
      const dist = length * 0.34 * sign;
      const rx = x + axX.x * dist;
      const rz = z + axX.z * dist;
      // Haste cilindrica vertical
      rodMats.push(matTRS(rx, rodMidY, rz, 0, 0, 0, 0.018, rodLen, 0.018));
      // Flange no teto + bracadeira inferior na calha + anel intermediario de corrente/emenda
      flangeMats.push(matTRS(rx, ceilY - 0.025, rz, 0, 0, 0, 0.11, 0.05, 0.11));
      flangeMats.push(matTRS(rx, topHoodY + 0.03, rz, 0, 0, 0, 0.065, 0.06, 0.065));
      flangeMats.push(matTRS(rx, topHoodY + rodLen * 0.5, rz, 0, 0, 0, 0.042, 0.055, 0.042));
    }

    // 7. Cabo eletrico curvo saindo de uma ponta da luminaria ate uma caixa de passagem no teto
    const endX = x + axX.x * halfL;
    const endZ = z + axX.z * halfL;
    const cableScaleY = Math.max(0.4, (ceilY - hoodY) / 0.96);
    cableMats.push(matBasis(endX, hoodY, endZ, axX, axY, axZ, 1.0, cableScaleY, 1.0));
    flangeMats.push(matTRS(endX + axX.x * 0.58, ceilY - 0.04, endZ + axX.z * 0.58, 0, rotY, 0, 0.16, 0.08, 0.16));
  }

  /**
   * Adiciona uma barra vertical de neon modelada na parede/coluna:
   * perfil de aluminio em U + tampas + 3 suportes de parede + tubo 14 lados + duplo halo + chicote de cabo.
   * `normalX, normalZ` aponta da parede para dentro da arena.
   */
  function addVerticalWallBar({ x, y, z, height = 4.6, normalX = 0, normalZ = 1, color = 'cyan', flicker = false, flickerSeed = 0 }) {
    const colKey = ledMats[color] ? color : 'cyan';
    // Base local: axX = ao longo da barra (+Y), axY = saindo da parede (normal), axZ = tangente horizontal
    axX.set(0, 1, 0);
    axY.set(normalX, 0, normalZ).normalize();
    axZ.crossVectors(axX, axY).normalize();

    const railX = x - axY.x * 0.032;
    const railZ = z - axY.z * 0.032;

    // 1. Perfil de aluminio em U atras da barra + tampas superior e inferior
    aluChannelMats.push(matBasis(railX, y, railZ, axX, axY, axZ, height + 0.12, 1.15, 1.15));
    const halfH = (height + 0.12) * 0.5;
    aluEndCapMats.push(matBasis(railX, y + halfH, railZ, axX, axY, axZ, 0.045, 0.085, 0.12));
    aluEndCapMats.push(matBasis(railX, y - halfH, railZ, axX, axY, axZ, 0.045, 0.085, 0.12));

    // 2. Tres suportes/presilhas prendendo o perfil na parede
    for (const frac of [-0.40, 0, 0.40]) {
      const by = y + height * frac;
      wallBracketMats.push(matBasis(railX - axY.x * 0.05, by, railZ - axY.z * 0.05, axX, axY, axZ, 0.075, 0.12, 0.145));
    }

    // 3. Tubo cilindrico de 14 lados + duplo halo + soquetes nas pontas
    const tubeLen = Math.max(0.3, height - 0.12);
    const tubeR = 0.046;
    const tubeX = x + axY.x * 0.015;
    const tubeZ = z + axY.z * 0.015;
    const tubeMat4 = matTRS(tubeX, y, tubeZ, 0, 0, 0, tubeR, tubeLen, tubeR);
    const innerMat4 = matTRS(tubeX, y, tubeZ, 0, 0, 0, tubeR * 2.3, tubeLen + 0.03, tubeR * 2.3);
    const outerMat4 = matTRS(tubeX, y, tubeZ, 0, 0, 0, tubeR * 4.2, tubeLen + 0.06, tubeR * 4.2);
    if (flicker) {
      flickerTubes.push({
        colKey,
        seed: flickerSeed || (flickerTubes.length * 41 + 19),
        tubeMat4,
        innerMat4,
        outerMat4,
      });
    } else {
      tubeByColor[colKey].push(tubeMat4);
      tubeInnerHaloByColor[colKey].push(innerMat4);
      tubeOuterHaloByColor[colKey].push(outerMat4);
    }

    const capY = tubeLen * 0.5 + 0.035;
    socketCapMats.push(matTRS(tubeX, y + capY, tubeZ, 0, 0, 0, tubeR * 1.28, 0.075, tubeR * 1.28));
    socketCapMats.push(matTRS(tubeX, y - capY, tubeZ, 0, 0, 0, tubeR * 1.28, 0.075, tubeR * 1.28));

    // 4. Chicote de cabo eletrico saindo da base da barra
    const whipRotY = Math.atan2(axY.x, axY.z);
    whipCableMats.push(matTRS(railX, y - halfH, railZ, 0, whipRotY, 0, 1, 1, 1));
  }

  /**
   * Adiciona uma fita LED modelada com perfil de aluminio em U + difusor arredondado com espessura
   * + tampas nas pontas + halo aditivo (para rodapes do piso e bordas de blocos de cobertura).
   */
  function addLedStripProfile({ x, y, z, length = 6.0, axis = 'x', color = 'pink' }) {
    const colKey = ledMats[color] ? color : 'pink';
    const rotY = axis === 'z' ? Math.PI / 2 : 0;
    const cos = Math.cos(rotY);
    const sin = Math.sin(rotY);
    axX.set(cos, 0, -sin);
    axY.set(0, 1, 0);
    axZ.set(sin, 0, cos);

    // 1. Perfil de aluminio em U com espessura
    aluChannelMats.push(matBasis(x, y, z, axX, axY, axZ, length + 0.04, 1.0, 1.0));

    // 2. Tampas metalicas nas duas pontas do perfil
    const halfL = (length + 0.04) * 0.5;
    aluEndCapMats.push(matBasis(x + axX.x * halfL, y, z + axX.z * halfL, axX, axY, axZ, 0.03, 0.068, 0.105));
    aluEndCapMats.push(matBasis(x - axX.x * halfL, y, z - axX.z * halfL, axX, axY, axZ, 0.03, 0.068, 0.105));

    // 3. Difusor arredondado com espessura alojado dentro do perfil + halo aditivo
    diffuserByColor[colKey].push(matBasis(x, y + 0.008, z, axX, axY, axZ, length, 1.0, 1.0));
    diffuserHaloByColor[colKey].push(matBasis(x, y + 0.014, z, axX, axY, axZ, length + 0.04, 2.5, 2.4));
  }

  /** Monta todos os InstancedMesh das luminarias, barras verticais e fitas LED em um grupo. */
  function buildGroup() {
    const group = new THREE.Group();
    group.name = 'luminariasNeon3d';

    const troughGeom = createChamferedTroughGeometry();
    const troughCapGeom = createTroughEndCapGeometry();
    const aluChannelGeom = createAluminumChannelGeometry();
    const diffuserGeom = createLedDiffuserGeometry();
    const cableGeom = createFixtureCableGeometry();
    const whipGeom = createWallWhipCableGeometry();
    const tube14Geom = new THREE.CylinderGeometry(1, 1, 1, 14);
    const haloTube14Geom = new THREE.CylinderGeometry(1, 1, 1, 14, 1, true);
    const rod8Geom = new THREE.CylinderGeometry(1, 1, 1, 8);
    const unitBox = new THREE.BoxGeometry(1, 1, 1);

    const parts = [
      makeInstanced(troughGeom, steelMat, troughMats),
      makeInstanced(troughCapGeom, steelMat, troughCapMats),
      makeInstanced(unitBox, reflectorMat, reflectorMats),
      makeInstanced(rod8Geom, aluminumMat, rodMats),
      makeInstanced(rod8Geom, steelMat, flangeMats),
      makeInstanced(unitBox, aluminumMat, clipMats),
      makeInstanced(tube14Geom, socketMat, socketCapMats),
      makeInstanced(cableGeom, cableMat, cableMats),
      makeInstanced(whipGeom, cableMat, whipCableMats),
      makeInstanced(aluChannelGeom, aluminumMat, aluChannelMats),
      makeInstanced(unitBox, steelMat, aluEndCapMats),
      makeInstanced(unitBox, steelMat, wallBracketMats),
    ];

    for (const k of colorKeys) {
      parts.push(makeInstanced(tube14Geom, ledMats[k], tubeByColor[k]));
      parts.push(makeInstanced(haloTube14Geom, haloMats[k], tubeInnerHaloByColor[k]));
      if (!isLow) parts.push(makeInstanced(haloTube14Geom, outerHaloMats[k], tubeOuterHaloByColor[k]));
      parts.push(makeInstanced(diffuserGeom, ledMats[k], diffuserByColor[k]));
      parts.push(makeInstanced(diffuserGeom, haloMats[k], diffuserHaloByColor[k]));
    }

    for (const m of parts) {
      if (m) group.add(m);
    }

    // Tubos individuais com falha sutil/rara (1-2 por zona, reusando a mesma geometria compartilhada)
    const flickerTargets = [];
    for (const ft of flickerTubes) {
      const coreMat = ledMats[ft.colKey].clone();
      coreMat.userData = { ...ledMats[ft.colKey].userData };
      const innerMat = haloMats[ft.colKey].clone();
      innerMat.userData = { ...haloMats[ft.colKey].userData };
      const outerMat = isLow ? null : outerHaloMats[ft.colKey].clone();
      if (outerMat) outerMat.userData = { ...outerHaloMats[ft.colKey].userData };

      const addMatrixMesh = (geom, mat, mat4) => {
        const mesh = new THREE.Mesh(geom, mat);
        mesh.matrixAutoUpdate = false;
        mesh.matrix.copy(mat4);
        mesh.matrixWorldNeedsUpdate = true;
        group.add(mesh);
      };
      addMatrixMesh(tube14Geom, coreMat, ft.tubeMat4);
      addMatrixMesh(haloTube14Geom, innerMat, ft.innerMat4);
      if (outerMat) addMatrixMesh(haloTube14Geom, outerMat, ft.outerMat4);

      flickerTargets.push({
        kind: 'tube',
        seed: ft.seed,
        coreMat,
        innerMat,
        outerMat,
        glowMat: null,
        baseCoreHex: null, // preenchido apos applyNightNeonMaterials (que pode recolorir 'purple')
        baseInnerOp: innerMat.opacity,
        baseOuterOp: outerMat ? outerMat.opacity : 0,
        baseGlowOp: 0,
      });
    }
    if (flickerTargets.length) group.userData.flickerTargets = flickerTargets;
    return group;
  }

  return {
    addCeilingLamp,
    ceilingLamps,
    addVerticalWallBar,
    addLedStripProfile,
    buildGroup,
    materials: { aluminumMat, reflectorMat, socketMat },
  };
}

// =============================================================================
// LETREIROS DE NEON MODELADOS EM 3D (TubeGeometry dobrado por letra + caixa +
// parafusos + presilhas/suportes + transformador + fiacao)
// =============================================================================

/**
 * Constroi um letreiro de neon 3D completo em geometria mesclada:
 * - placa de fundo + moldura chanfrada metalica + 8 parafusos sextavados
 * - tubo de vidro cilindrico dobrado acompanhando cada letra e a moldura (TubeGeometry)
 * - duplo halo aditivo acompanhando cada tubo dobrado
 * - presilhas/suportes prendendo os tubos na placa + tampas de eletrodo nas pontas
 * - pequeno transformador de alta tensao na lateral + cabos eletricos curvos
 */
const SHARED_SIGN_INNER_MAT = new THREE.MeshStandardMaterial({
  color: '#171422',
  roughness: 0.72,
  metalness: 0.25,
});
const SHARED_SIGN_SCREW_MAT = new THREE.MeshStandardMaterial({
  color: '#a2acb8',
  roughness: 0.30,
  metalness: 0.88,
  envMapIntensity: 2.3,
});

export function createModeledNeonSign({
  text,
  colorHex,
  steelMat,
  cableMat,
  signGlowTex = null,
  width = 4.6,
  height = 1.56,
}) {
  const holder = new THREE.Group();
  holder.name = `letreiroNeon3d:${text}`;

  const metalParts = [];
  const screwParts = [];
  const darkParts = [];
  const coreTubeParts = [];
  const innerHaloParts = [];
  const outerHaloParts = [];

  const pushBox = (arr, w, h, d, x, y, z) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    arr.push(g);
  };

  const pushCyl = (arr, rTop, rBot, h, segs, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const g = new THREE.CylinderGeometry(rTop, rBot, h, segs);
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    if (rz) g.rotateZ(rz);
    g.translate(x, y, z);
    arr.push(g);
  };

  // 1. Caixa / placa de fundo metalica com moldura rebaixada + 4 suportes traseiros de parede
  const boxD = 0.11;
  pushBox(metalParts, width, height, boxD, 0, 0, boxD * 0.5);
  // Moldura metalica em relevo nos 4 lados
  const rim = 0.085;
  const rimD = 0.055;
  pushBox(metalParts, width + 0.04, rim, rimD, 0, height * 0.5 - rim * 0.45, boxD + rimD * 0.5);
  pushBox(metalParts, width + 0.04, rim, rimD, 0, -height * 0.5 + rim * 0.45, boxD + rimD * 0.5);
  pushBox(metalParts, rim, height - rim, rimD, -width * 0.5 + rim * 0.45, 0, boxD + rimD * 0.5);
  pushBox(metalParts, rim, height - rim, rimD, width * 0.5 - rim * 0.45, 0, boxD + rimD * 0.5);

  // 8 parafusos sextavados com arruela nos cantos e meios da moldura
  const screwCoords = [
    [-width * 0.46, height * 0.42], [width * 0.46, height * 0.42],
    [-width * 0.46, -height * 0.42], [width * 0.46, -height * 0.42],
    [0, height * 0.44], [0, -height * 0.44],
    [-width * 0.47, 0], [width * 0.47, 0],
  ];
  for (const [sx, sy] of screwCoords) {
    pushCyl(screwParts, 0.042, 0.042, 0.016, 10, sx, sy, boxD + rimD + 0.008, Math.PI / 2);
    pushCyl(screwParts, 0.028, 0.028, 0.032, 6, sx, sy, boxD + rimD + 0.022, Math.PI / 2);
  }

  // Fundo escuro fosco dentro da moldura (destaca os tubos dobrados)
  const innerFace = new THREE.Mesh(
    new THREE.PlaneGeometry(width - rim * 1.8, height - rim * 1.8),
    SHARED_SIGN_INNER_MAT,
  );
  innerFace.position.z = boxD + 0.006;
  holder.add(innerFace);

  // 2. Transformador pequeno de alta tensao montado no lado direito da caixa + aletas + cabos
  const txX = width * 0.5 + 0.16;
  const txY = -height * 0.18;
  const txZ = boxD * 0.65;
  pushBox(metalParts, 0.28, 0.42, 0.18, txX, txY, txZ);
  // Aletas de dissipacao + abas de fixacao com parafusos
  for (let f = -2; f <= 2; f++) {
    pushBox(screwParts, 0.30, 0.018, 0.19, txX, txY + f * 0.068, txZ + 0.01);
  }
  pushCyl(screwParts, 0.022, 0.022, 0.03, 6, txX + 0.11, txY + 0.18, txZ + 0.095, Math.PI / 2);
  pushCyl(screwParts, 0.022, 0.022, 0.03, 6, txX + 0.11, txY - 0.18, txZ + 0.095, Math.PI / 2);

  // Fiacao curva saindo do transformador para dentro do letreiro e para um conduite na parede
  const feedCurves = [
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(txX - 0.10, txY + 0.16, txZ + 0.05),
      new THREE.Vector3(width * 0.47, txY + 0.34, boxD + 0.09),
      new THREE.Vector3(width * 0.42, txY + 0.42, boxD + 0.04),
    ]),
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(txX - 0.10, txY - 0.16, txZ + 0.05),
      new THREE.Vector3(width * 0.47, txY - 0.28, boxD + 0.09),
      new THREE.Vector3(width * 0.41, -height * 0.36, boxD + 0.04),
    ]),
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(txX + 0.02, txY - 0.21, txZ),
      new THREE.Vector3(txX + 0.08, txY - 0.48, txZ + 0.02),
      new THREE.Vector3(txX + 0.22, txY - 0.62, 0.02),
    ]),
  ];
  for (const fc of feedCurves) {
    darkParts.push(new THREE.TubeGeometry(fc, 10, 0.016, 6, false));
  }

  // 3. Tubo de vidro dobrado da moldura retangular com cantos arredondados + presilhas
  const tubeZ = boxD + 0.135;
  const bx = width * 0.5 - 0.22;
  const by = height * 0.5 - 0.20;
  const cr = 0.11;
  const borderPts = [
    new THREE.Vector3(-bx + cr, by, tubeZ),
    new THREE.Vector3(bx - cr, by, tubeZ),
    new THREE.Vector3(bx, by - cr, tubeZ),
    new THREE.Vector3(bx, -by + cr, tubeZ),
    new THREE.Vector3(bx - cr, -by, tubeZ),
    new THREE.Vector3(-bx + cr, -by, tubeZ),
    new THREE.Vector3(-bx, -by + cr, tubeZ),
    new THREE.Vector3(-bx, by - cr, tubeZ),
  ];
  const borderCurve = new THREE.CatmullRomCurve3(borderPts, true, 'catmullrom', 0.22);
  const borderR = 0.024;
  coreTubeParts.push(new THREE.TubeGeometry(borderCurve, 44, borderR, 8, true));
  innerHaloParts.push(new THREE.TubeGeometry(borderCurve, 36, borderR * 2.1, 7, true));
  outerHaloParts.push(new THREE.TubeGeometry(borderCurve, 28, borderR * 3.7, 6, true));

  // Presilhas prendendo a moldura de vidro na placa metalica
  const borderClips = [
    [-bx * 0.6, by], [0, by], [bx * 0.6, by],
    [-bx * 0.6, -by], [0, -by], [bx * 0.6, -by],
    [-bx, 0], [bx, 0],
  ];
  for (const [cx, cy] of borderClips) {
    pushCyl(screwParts, 0.015, 0.019, tubeZ - boxD, 6, cx, cy, (boxD + tubeZ) * 0.5, Math.PI / 2);
    pushCyl(darkParts, 0.032, 0.032, 0.034, 8, cx, cy, tubeZ, Math.PI / 2);
  }

  // 4. Letras em tubo de vidro dobrado (TubeGeometry por traco de cada letra de GLYPHS)
  const chars = text.toUpperCase().split('');
  const usableW = width - 0.78;
  const charH = Math.min(0.84, height - 0.58);
  const stepX = usableW / Math.max(1, chars.length);
  const charW = Math.min(charH * 0.68, stepX * 0.78);
  const startX = -((chars.length - 1) * stepX) * 0.5;
  const letterR = Math.max(0.024, Math.min(0.034, charW * 0.088));

  for (let ci = 0; ci < chars.length; ci++) {
    const ch = chars[ci];
    const strokes = GLYPHS[ch];
    if (!strokes) continue;
    const cx = startX + ci * stepX;

    for (const stroke of strokes) {
      if (stroke.length < 2) continue;
      const pts3 = stroke.map(([gx, gy]) => new THREE.Vector3(
        cx + (gx - 0.5) * charW,
        (0.5 - gy) * charH,
        tubeZ + 0.012,
      ));

      const isClosed = pts3.length >= 4 && pts3[0].distanceTo(pts3[pts3.length - 1]) < 0.03;
      const curvePts = isClosed ? pts3.slice(0, -1) : pts3;
      const curve = curvePts.length === 2
        ? new THREE.LineCurve3(curvePts[0], curvePts[1])
        : new THREE.CatmullRomCurve3(curvePts, isClosed, 'catmullrom', 0.28);

      const segs = Math.max(8, Math.min(28, curvePts.length * 5));
      coreTubeParts.push(new THREE.TubeGeometry(curve, segs, letterR, 10, isClosed));
      innerHaloParts.push(new THREE.TubeGeometry(curve, Math.max(6, Math.round(segs * 0.75)), letterR * 2.15, 7, isClosed));
      outerHaloParts.push(new THREE.TubeGeometry(curve, Math.max(6, Math.round(segs * 0.6)), letterR * 3.85, 6, isClosed));

      // Presilha central prendendo o tubo dobrado na placa de fundo
      const midPt = curve.getPoint(0.5);
      pushCyl(screwParts, 0.014, 0.018, (midPt.z - boxD), 6, midPt.x, midPt.y, (boxD + midPt.z) * 0.5, Math.PI / 2);
      pushCyl(darkParts, letterR * 1.32, letterR * 1.32, 0.032, 8, midPt.x, midPt.y, midPt.z, Math.PI / 2);

      // Tampas de eletrodo + retorno curvado para a caixa nas pontas de tracos abertos
      if (!isClosed) {
        for (const endPt of [pts3[0], pts3[pts3.length - 1]]) {
          // Eletrodo de borracha preta dobrando para tras ate a placa de fundo
          const bootCurve = new THREE.CatmullRomCurve3([
            endPt.clone(),
            new THREE.Vector3(endPt.x, endPt.y, boxD + 0.07),
            new THREE.Vector3(endPt.x, endPt.y, boxD + 0.005),
          ]);
          darkParts.push(new THREE.TubeGeometry(bootCurve, 5, letterR * 1.18, 7, false));
        }
      }
    }
  }

  // Materiais do letreiro (nucleo brilhante + duplo halo aditivo + metal + parafusos + eletrodos)
  const coreCol = new THREE.Color(colorHex).lerp(new THREE.Color(0xffffff), 0.36);
  const coreMat = new THREE.MeshBasicMaterial({ color: coreCol });
  const innerHaloMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const outerHaloMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.16,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const addMerged = (geoms, mat) => {
    const merged = safeMerge(geoms);
    for (const g of geoms) g.dispose();
    if (merged) holder.add(new THREE.Mesh(merged, mat));
  };

  addMerged(metalParts, steelMat);
  addMerged(screwParts, SHARED_SIGN_SCREW_MAT);
  addMerged(darkParts, cableMat);
  addMerged(coreTubeParts, coreMat);
  addMerged(innerHaloParts, innerHaloMat);
  addMerged(outerHaloParts, outerHaloMat);

  // Halo suave radial na parede logo atras dos tubos de vidro (nao ofusca os detalhes em close)
  if (signGlowTex) {
    const glowMat = new THREE.MeshBasicMaterial({
      map: signGlowTex,
      color: colorHex,
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(width * 1.9, height * 2.6), glowMat);
    glow.position.z = boxD + 0.025;
    holder.add(glow);
  }

  return holder;
}

/**
 * Constroi TODOS os letreiros neon 3D do mapa em um unico grupo com geometrias mescladas por material
 * (reduz ~56 malhas separadas no Treino para ~14 malhas, preservando cada tubo dobrado, parafuso e transformador).
 */
export function buildModeledNeonSignsGroup(signs, {
  steelMat,
  cableMat,
  signGlowTex = null,
  quality = 'media',
  width = 4.6,
  height = 1.56,
}) {
  const group = new THREE.Group();
  group.name = 'letreirosNeon3d';
  group.userData.signCount = signs.length;
  const isLow = quality === 'baixa';

  const metalAll = [];
  const screwAll = [];
  const darkAll = [];
  const innerFaceAll = [];
  const byColor = new Map();
  const flickerSignEntries = [];

  const ensureColor = (hex) => {
    let bucket = byColor.get(hex);
    if (!bucket) {
      bucket = { core: [], inner: [], outer: [], glow: [] };
      byColor.set(hex, bucket);
    }
    return bucket;
  };

  const mSign = new THREE.Matrix4();
  const qSign = new THREE.Quaternion();
  const pSign = new THREE.Vector3();
  const sOne = new THREE.Vector3(1, 1, 1);
  const yAxis = new THREE.Vector3(0, 1, 0);

  for (const s of signs) {
    const single = createModeledNeonSign({
      text: s.text,
      colorHex: s.color,
      steelMat,
      cableMat,
      signGlowTex: null,
      width,
      height,
    });
    qSign.setFromAxisAngle(yAxis, s.ry ?? 0);
    pSign.set(s.x, s.y, s.z);
    mSign.compose(pSign, qSign, sOne);

    const colBucket = ensureColor(s.color);
    // Ordem criada em createModeledNeonSign: [0]=innerFace, [1]=metal, [2]=screw, [3]=dark, [4]=core, [5]=innerHalo, [6]=outerHalo
    const kids = single.children;
    const grab = (mesh, target) => {
      if (!mesh?.geometry) return;
      const g = mesh.geometry.clone();
      mesh.updateMatrix();
      g.applyMatrix4(mesh.matrix);
      g.applyMatrix4(mSign);
      target.push(g);
    };
    grab(kids[0], innerFaceAll);
    grab(kids[1], metalAll);
    grab(kids[2], screwAll);
    grab(kids[3], darkAll);
    if (s.flicker) {
      const entry = {
        text: s.text,
        color: s.color,
        seed: s.flickerSeed || (flickerSignEntries.length * 67 + 203),
        core: [],
        inner: [],
        outer: [],
        glow: [],
      };
      grab(kids[4], entry.core);
      grab(kids[5], entry.inner);
      if (!isLow) grab(kids[6], entry.outer);
      if (signGlowTex && !isLow) {
        const gg = new THREE.PlaneGeometry(width * 1.9, height * 2.6);
        gg.translate(0, 0, 0.135);
        gg.applyMatrix4(mSign);
        entry.glow.push(gg);
      }
      flickerSignEntries.push(entry);
    } else {
      grab(kids[4], colBucket.core);
      grab(kids[5], colBucket.inner);
      if (!isLow) grab(kids[6], colBucket.outer);

      if (signGlowTex && !isLow) {
        const gg = new THREE.PlaneGeometry(width * 1.9, height * 2.6);
        gg.translate(0, 0, 0.135);
        gg.applyMatrix4(mSign);
        colBucket.glow.push(gg);
      }
    }
    // Libera geometrias e materiais temporarios do letreiro unitario
    for (const k of kids) {
      k.geometry?.dispose();
      if (k.material && k.material !== steelMat && k.material !== cableMat && k.material !== SHARED_SIGN_INNER_MAT && k.material !== SHARED_SIGN_SCREW_MAT) {
        k.material.dispose();
      }
    }
  }

  const addBatch = (geoms, mat) => {
    const merged = safeMerge(geoms);
    for (const g of geoms) g.dispose();
    if (merged) group.add(new THREE.Mesh(merged, mat));
  };

  addBatch(innerFaceAll, SHARED_SIGN_INNER_MAT);
  addBatch(metalAll, steelMat);
  addBatch(screwAll, SHARED_SIGN_SCREW_MAT);
  addBatch(darkAll, cableMat);

  for (const [colorHex, b] of byColor) {
    const coreCol = new THREE.Color(colorHex).lerp(new THREE.Color(0xffffff), 0.36);
    addBatch(b.core, new THREE.MeshBasicMaterial({ color: coreCol }));
    addBatch(b.inner, new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    if (b.outer.length) {
      addBatch(b.outer, new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }));
    }
    if (b.glow.length && signGlowTex) {
      addBatch(b.glow, new THREE.MeshBasicMaterial({
        map: signGlowTex,
        color: colorHex,
        transparent: true,
        opacity: 0.36,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }));
    }
  }

  if (flickerSignEntries.length) {
    const flickerTargets = [];
    for (const fe of flickerSignEntries) {
      const coreCol = new THREE.Color(fe.color).lerp(new THREE.Color(0xffffff), 0.36);
      const coreMat = new THREE.MeshBasicMaterial({ color: coreCol });
      const innerMat = new THREE.MeshBasicMaterial({
        color: fe.color,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const outerMat = fe.outer.length
        ? new THREE.MeshBasicMaterial({
          color: fe.color,
          transparent: true,
          opacity: 0.16,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
        : null;
      const glowMat = (fe.glow.length && signGlowTex)
        ? new THREE.MeshBasicMaterial({
          map: signGlowTex,
          color: fe.color,
          transparent: true,
          opacity: 0.36,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
        : null;

      addBatch(fe.core, coreMat);
      addBatch(fe.inner, innerMat);
      if (outerMat) addBatch(fe.outer, outerMat);
      if (glowMat) addBatch(fe.glow, glowMat);

      flickerTargets.push({
        kind: 'sign',
        label: fe.text,
        seed: fe.seed,
        coreMat,
        innerMat,
        outerMat,
        glowMat,
        baseCoreHex: null,
        baseInnerOp: innerMat.opacity,
        baseOuterOp: outerMat ? outerMat.opacity : 0,
        baseGlowOp: glowMat ? glowMat.opacity : 0,
      });
    }
    group.userData.flickerTargets = flickerTargets;
  }

  return group;
}
