// Modelos 3D detalhados em estilo punk realista para as 4 armas em primeira pessoa (LUZ NEGRA).
// Usa peças chanfradas (RoundedBoxGeometry / ExtrudeGeometry com bevel), peças torneadas
// (LatheGeometry), cabos/mangueiras (TubeGeometry) e materiais PBR de weaponMaterials.js.
// Tudo é montado uma única vez ao iniciar; zero alocação por quadro.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { createWeaponMaterials } from './weaponMaterials.js';

export { createWeaponMaterials };

// --- Helpers de geometria chanfrada e orgânica ---

function rbox(w, h, d, radius, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const r = Math.min(radius, w * 0.45, h * 0.45, d * 0.45);
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, r), mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  return m;
}

/** Perfil 2D (no plano YZ: z = frente/trás, y = cima/baixo) extrudado na largura X com chanfro (bevel). */
function extrudeSide(pointsZY, width, bevel, mat, x = 0, y = 0, z = 0) {
  const shape = new THREE.Shape();
  shape.moveTo(pointsZY[0][0], pointsZY[0][1]);
  for (let i = 1; i < pointsZY.length; i++) shape.lineTo(pointsZY[i][0], pointsZY[i][1]);
  shape.closePath();
  const depth = Math.max(0.002, width - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 8,
  });
  // Centraliza na largura e gira para o perfil ficar no plano ZY (eixo -Z = frente)
  geo.translate(0, 0, -depth / 2);
  geo.rotateY(-Math.PI / 2);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
}

/** Peça torneada ao longo do eixo Z (profile = [[raio, z], ...]). */
function latheZ(profileRZ, segs, mat, x = 0, y = 0, z = 0) {
  const pts = profileRZ.map(([r, pz]) => new THREE.Vector2(Math.max(0.0005, r), pz));
  const geo = new THREE.LatheGeometry(pts, segs);
  geo.rotateX(-Math.PI / 2); // eixo +Y do Lathe vira eixo -Z (frente da arma)
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
}

function cylZ(rTop, rBot, len, segs, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, segs), mat);
  m.rotation.x = Math.PI / 2;
  m.position.set(x, y, z);
  return m;
}

function cylY(rTop, rBot, len, segs, mat, x = 0, y = 0, z = 0, rx = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, segs), mat);
  m.position.set(x, y, z);
  if (rx || rz) m.rotation.set(rx, 0, rz);
  return m;
}

function ringZ(radius, tubeR, segT, segR, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.TorusGeometry(radius, tubeR, segT, segR), mat);
  m.position.set(x, y, z);
  return m;
}

/** Cabo, mangueira ou guarda-mato curvo seguindo pontos 3D. */
function cable(points, radius, tubularSegs, radialSegs, mat) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  return new THREE.Mesh(new THREE.TubeGeometry(curve, tubularSegs, radius, radialSegs, false), mat);
}

/** Trilho Picatinny com dentes fresados ao longo do eixo Z. */
function addPicatinnyRail(group, mat, y, zStart, zEnd, width = 0.024, toothStep = 0.014) {
  const len = Math.abs(zEnd - zStart);
  const zMid = (zStart + zEnd) / 2;
  group.add(rbox(width, 0.007, len, 0.002, mat, 0, y, zMid));
  const toothGeo = new RoundedBoxGeometry(width + 0.003, 0.0055, toothStep * 0.56, 1, 0.0012);
  const dir = zEnd < zStart ? -1 : 1;
  const count = Math.floor(len / toothStep);
  for (let i = 0; i < count; i++) {
    const t = new THREE.Mesh(toothGeo, mat);
    t.position.set(0, y + 0.005, zStart + dir * (i + 0.5) * toothStep);
    group.add(t);
  }
}

/** Parafusos sextavados (rebites reais) sobre a superfície. */
function addHexBolts(group, mat, points, radius = 0.0036, height = 0.004, axis = 'x') {
  const geo = new THREE.CylinderGeometry(radius, radius, height, 6);
  if (axis === 'x') geo.rotateZ(Math.PI / 2);
  else if (axis === 'z') geo.rotateX(Math.PI / 2);
  for (const [x, y, z] of points) {
    const b = new THREE.Mesh(geo, mat);
    b.position.set(x, y, z);
    group.add(b);
  }
}

/** Empunhadura ergonômica chanfrada + guarda-mato curvo + gatilho. */
function addPistolGrip(group, m, { x = 0, y = -0.04, z = 0.095, tapeMat = null }) {
  // Perfil anatômico da empunhadura (plano ZY)
  const grip = extrudeSide(
    [
      [-0.02, 0.015],
      [0.025, 0.015],
      [0.048, -0.098],
      [0.01, -0.106],
      [-0.012, -0.03],
    ],
    0.036,
    0.005,
    m.polymer,
    x,
    y,
    z,
  );
  group.add(grip);
  // Base metálica do cabo
  group.add(rbox(0.039, 0.012, 0.044, 0.003, m.alloy, x, y - 0.102, z + 0.03, 0.2, 0, 0));
  // Enrolado de fita de perigo ou fita isolante no meio do cabo (mesma inclinação da empunhadura)
  if (tapeMat) {
    group.add(rbox(0.04, 0.036, 0.044, 0.005, tapeMat, x, y - 0.052, z + 0.018, -0.24, 0, 0));
  }
  // Guarda-mato metálico curvo + gatilho
  group.add(
    cable(
      [
        [x, y + 0.002, z - 0.01],
        [x, y - 0.032, z - 0.018],
        [x, y - 0.034, z - 0.056],
        [x, y + 0.004, z - 0.068],
      ],
      0.0032,
      12,
      6,
      m.alloy,
    ),
  );
  group.add(rbox(0.006, 0.024, 0.007, 0.002, m.steel, x, y - 0.014, z - 0.032, -0.28, 0, 0));
}

// ============================================================================
// 1. RIFLE CINÉTICO (carabina tática punk: upper/lower receiver chanfrados,
//    Picatinny, guarda-mão ventilado, bobina de cobre, fita, spray e trilho ciano)
// ============================================================================
function buildRifle(m, neon) {
  const g = new THREE.Group();
  g.name = 'rifle';

  // Upper receiver esculpido com chanfro + lower receiver
  g.add(
    extrudeSide(
      [
        [-0.12, 0.044],
        [0.145, 0.044],
        [0.165, 0.022],
        [0.165, -0.015],
        [-0.12, -0.015],
      ],
      0.056,
      0.006,
      m.darkMetal,
      0,
      0,
      0,
    ),
  );
  // Painel lateral esquerdo com spray laranja e adesivos punk (chanfrado)
  g.add(rbox(0.06, 0.054, 0.23, 0.005, m.riflePanel, 0, 0.006, -0.01));
  // Lower receiver + poço do carregador
  g.add(rbox(0.05, 0.038, 0.2, 0.005, m.alloy, 0, -0.026, 0.01));
  g.add(rbox(0.044, 0.032, 0.064, 0.004, m.darkMetal, 0, -0.045, -0.052));
  // Coronha traseira chanfrada com soleira de borracha e fita
  g.add(
    extrudeSide(
      [
        [0.155, 0.036],
        [0.255, 0.036],
        [0.262, -0.052],
        [0.228, -0.052],
        [0.155, -0.014],
      ],
      0.042,
      0.005,
      m.polymer,
      0,
      0,
      0,
    ),
  );
  g.add(rbox(0.046, 0.09, 0.014, 0.004, m.rubber, 0, -0.008, 0.262));
  g.add(rbox(0.046, 0.034, 0.038, 0.004, m.hazardTape, 0, 0.014, 0.205, 0, 0, 0.08));

  // Guarda-mão tático chanfrado com rasgos de ventilação
  g.add(rbox(0.06, 0.054, 0.165, 0.007, m.alloy, 0, 0.012, -0.195));
  for (let i = 0; i < 3; i++) {
    g.add(rbox(0.064, 0.01, 0.028, 0.002, m.bore, 0, 0.014, -0.145 - i * 0.044));
  }
  // Fita isolante preta prendendo o guarda-mão ao corpo
  g.add(rbox(0.065, 0.06, 0.03, 0.005, m.blackTape, 0, 0.01, -0.112, 0, 0, 0.04));

  // Cano de aço torneado + bloco de gás + freio de boca tático com boca oca
  g.add(
    latheZ(
      [
        [0.015, 0.0],
        [0.014, 0.07],
        [0.0125, 0.13],
        [0.016, 0.14],
        [0.016, 0.195],
        [0.014, 0.2],
      ],
      14,
      m.steel,
      0,
      0.016,
      -0.255,
    ),
  );
  // Rasgos do compensador + boca escura oca
  g.add(rbox(0.034, 0.034, 0.052, 0.005, m.darkMetal, 0, 0.016, -0.43));
  g.add(rbox(0.037, 0.011, 0.011, 0.002, m.bore, 0, 0.016, -0.415));
  g.add(rbox(0.037, 0.011, 0.011, 0.002, m.bore, 0, 0.016, -0.44));
  g.add(cylZ(0.011, 0.011, 0.012, 12, m.bore, 0, 0.016, -0.456));

  // Trilho Picatinny no topo + mira reflex compacta chanfrada + alça traseira
  addPicatinnyRail(g, m.darkMetal, 0.046, 0.13, -0.26, 0.024, 0.015);
  // Armação da mira reflex
  g.add(rbox(0.036, 0.01, 0.058, 0.003, m.alloy, 0, 0.056, 0.095));
  g.add(rbox(0.006, 0.03, 0.046, 0.002, m.darkMetal, -0.016, 0.072, 0.095));
  g.add(rbox(0.006, 0.03, 0.046, 0.002, m.darkMetal, 0.016, 0.072, 0.095));
  g.add(rbox(0.036, 0.006, 0.046, 0.002, m.darkMetal, 0, 0.088, 0.095));
  // Alavanca de manejo lateral
  g.add(rbox(0.024, 0.01, 0.014, 0.003, m.steel, -0.036, 0.026, -0.065));

  // Bobina de cobre cinética improvisada + cabo trançado ligando ao trilho
  for (let i = 0; i < 5; i++) {
    g.add(ringZ(0.013, 0.0036, 8, 14, m.copper, 0, 0.062, -0.005 + i * 0.011));
  }
  g.add(
    cable(
      [
        [-0.014, 0.06, 0.038],
        [-0.034, 0.048, 0.03],
        [-0.034, 0.03, -0.015],
        [-0.028, 0.034, -0.055],
      ],
      0.0038,
      14,
      6,
      m.rubber,
    ),
  );

  // Carregador curvo com nervuras e fita de perigo
  g.add(rbox(0.03, 0.095, 0.052, 0.005, m.darkMetal, 0, -0.088, -0.055, -0.18, 0, 0));
  g.add(rbox(0.034, 0.028, 0.056, 0.004, m.hazardTape, 0, -0.098, -0.058, -0.18, 0, 0));
  g.add(rbox(0.034, 0.01, 0.056, 0.003, m.alloy, 0, -0.135, -0.065, -0.18, 0, 0));

  // Empunhadura + guarda-mato + gatilho
  addPistolGrip(g, m, { x: 0, y: -0.032, z: 0.072, tapeMat: m.hazardTape });

  // Parafusos sextavados reais na lateral esquerda (-X) e traseira
  addHexBolts(g, m.rivet, [
    [-0.031, 0.032, 0.115], [-0.031, -0.008, 0.115],
    [-0.031, 0.032, -0.03], [-0.031, -0.008, -0.03],
    [-0.031, 0.028, -0.16], [-0.031, 0.028, -0.245],
  ], 0.0035, 0.004, 'x');
  addHexBolts(g, m.rivet, [
    [-0.016, 0.022, 0.166], [0.016, 0.022, 0.166],
    [-0.016, -0.004, 0.166], [0.016, -0.004, 0.166],
  ], 0.0032, 0.004, 'z');

  // Suportes chanfrados segurando o tubo cinético no trilho Picatinny
  g.add(rbox(0.024, 0.018, 0.016, 0.003, m.alloy, 0, 0.056, -0.05));
  g.add(rbox(0.024, 0.018, 0.016, 0.003, m.alloy, 0, 0.056, -0.235));

  // Detalhes neon ciano (adicionados POR ÚLTIMO para reagirem à Carga)
  g.add(cylZ(0.007, 0.007, 0.22, 10, neon, 0, 0.062, -0.145)); // tubo cinético no topo
  g.add(rbox(0.063, 0.007, 0.14, 0.002, neon, 0, 0.034, -0.185)); // filamento lateral
  g.add(rbox(0.018, 0.005, 0.006, 0.001, neon, 0, 0.072, 0.118)); // LED indicador na mira
  g.scale.setScalar(1.08);
  return g;
}

// ============================================================================
// 2. SPRAY (escopeta tática de canos duplos sobrepostos, tanque de tinta sob o cano,
//    mangueira trançada, manômetro com mostrador, bomba com fita e anéis rosa choque)
// ============================================================================
function buildSpray(m, neon) {
  const g = new THREE.Group();
  g.name = 'spray';

  // Culatra chanfrada e esculpida (perfil clássico de escopeta pesada)
  g.add(
    extrudeSide(
      [
        [-0.055, 0.048],
        [0.11, 0.046],
        [0.145, 0.018],
        [0.145, -0.032],
        [0.08, -0.044],
        [-0.055, -0.044],
      ],
      0.078,
      0.008,
      m.darkMetal,
      0,
      0,
      0,
    ),
  );
  // Chapas laterais reforçadas + janela de ejeção
  g.add(rbox(0.083, 0.062, 0.135, 0.006, m.alloy, 0, 0.004, 0.03));
  g.add(rbox(0.006, 0.022, 0.058, 0.002, m.bore, 0.041, 0.012, 0.01));
  // Cão externo serrilhado no topo traseiro
  g.add(rbox(0.014, 0.028, 0.022, 0.003, m.steel, 0, 0.056, 0.115, -0.5, 0, 0));
  // Mini trilho Picatinny no topo
  addPicatinnyRail(g, m.darkMetal, 0.049, 0.085, -0.045, 0.026, 0.015);

  // Canos duplos pesados torneados (sobrepostos) com bocas ocas + nervura ventilada superior
  for (const by of [0.034, -0.012]) {
    g.add(
      latheZ(
        [
          [0.023, 0.0],
          [0.022, 0.2],
          [0.025, 0.205],
          [0.025, 0.245],
          [0.021, 0.25],
        ],
        16,
        m.steel,
        0,
        by,
        -0.045,
      ),
    );
    // Boca escura oca do cano
    g.add(cylZ(0.016, 0.016, 0.016, 14, m.bore, 0, by, -0.292));
  }
  // Nervura ventilada sobre o cano superior + massa de mira
  g.add(rbox(0.014, 0.009, 0.21, 0.002, m.darkMetal, 0, 0.061, -0.155));
  g.add(rbox(0.008, 0.014, 0.012, 0.002, m.limePaint, 0, 0.07, -0.255));
  // Braçadeiras chanfradas unindo os dois canos
  g.add(rbox(0.054, 0.088, 0.022, 0.005, m.darkMetal, 0, 0.011, -0.1));
  g.add(rbox(0.054, 0.088, 0.02, 0.005, m.darkMetal, 0, 0.011, -0.245));

  // Bomba frontal (pump) ergonômica com ranhuras e fita de perigo
  g.add(rbox(0.06, 0.044, 0.115, 0.012, m.polymer, 0, -0.022, -0.155));
  g.add(rbox(0.064, 0.046, 0.072, 0.01, m.hazardTape, 0, -0.022, -0.155));

  // Tanque pressurizado de tinta sob o cano (torneado com calotas arredondadas)
  g.add(
    latheZ(
      [
        [0.008, 0.0],
        [0.024, 0.012],
        [0.031, 0.028],
        [0.031, 0.125],
        [0.024, 0.14],
        [0.012, 0.15],
      ],
      16,
      m.sprayTank,
      0,
      -0.078,
      -0.055,
    ),
  );
  // Válvula reguladora de latão + mangueira trançada ligando o tanque ao corpo
  g.add(cylZ(0.011, 0.013, 0.026, 10, m.brass, 0, -0.078, -0.214));
  g.add(cylY(0.006, 0.006, 0.032, 8, m.brass, 0, -0.054, -0.205));
  g.add(
    cable(
      [
        [-0.012, -0.075, -0.06],
        [-0.048, -0.062, -0.03],
        [-0.05, -0.022, 0.015],
        [-0.042, 0.015, 0.038],
      ],
      0.0055,
      16,
      8,
      m.rubber,
    ),
  );

  // Manômetro circular detalhado na lateral esquerda (-X)
  g.add(cylY(0.024, 0.026, 0.014, 16, m.brass, -0.044, 0.024, 0.042, 0, Math.PI / 2));
  g.add(cylY(0.019, 0.019, 0.004, 16, m.gaugeDial, -0.052, 0.024, 0.042, 0, Math.PI / 2));
  // Respingo/adesivo verde-limão na lateral esquerda
  g.add(rbox(0.005, 0.022, 0.036, 0.002, m.limePaint, -0.043, -0.014, 0.01, 0, 0, 0.06));

  // Empunhadura inclinada de escopeta envolta em fita + guarda-mato + gatilho
  addPistolGrip(g, m, { x: 0, y: -0.03, z: 0.11, tapeMat: m.hazardTape });
  g.add(rbox(0.044, 0.02, 0.044, 0.004, m.blackTape, 0, -0.055, 0.12, 0.26, 0, 0));

  // Parafusos sextavados reais
  addHexBolts(g, m.rivet, [
    [-0.043, 0.032, 0.095], [-0.043, -0.02, 0.095],
    [-0.043, 0.032, -0.025], [-0.043, -0.02, -0.025],
    [-0.028, 0.04, -0.1], [-0.028, -0.018, -0.1],
  ], 0.0036, 0.004, 'x');
  addHexBolts(g, m.rivet, [
    [-0.024, 0.028, 0.146], [0.024, 0.028, 0.146],
    [-0.024, -0.018, 0.146], [0.024, -0.018, 0.146],
  ], 0.0034, 0.004, 'z');

  // Detalhes neon rosa choque (sutis e nítidos, por último)
  g.add(ringZ(0.0235, 0.0042, 8, 18, neon, 0, 0.034, -0.296)); // anel boca superior
  g.add(ringZ(0.0235, 0.0042, 8, 18, neon, 0, -0.012, -0.296)); // anel boca inferior
  g.add(ringZ(0.021, 0.0032, 8, 16, neon, -0.053, 0.024, 0.042)); // aro do manômetro (girado abaixo)
  g.children[g.children.length - 1].rotation.y = Math.PI / 2;
  g.add(rbox(0.007, 0.007, 0.11, 0.002, neon, -0.043, 0.042, 0.025)); // barra de Carga lateral esquerda
  g.add(rbox(0.007, 0.007, 0.11, 0.002, neon, 0.043, 0.042, 0.025)); // barra de Carga lateral direita
  g.scale.setScalar(1.08);
  return g;
}

// ============================================================================
// 3. LATA (lançador industrial tático com tubo chanfrado, gaiola aberta mostrando
//    a lata de spray detalhada dentro, alça superior, mangueira e anéis verde-limão)
// ============================================================================
function buildCan(m, neon) {
  const g = new THREE.Group();
  g.name = 'can';

  // Tubo frontal industrial com estêncil de caveira e boca escalonada oca
  g.add(cylZ(0.054, 0.054, 0.175, 18, m.lataStencil, 0, 0.01, -0.195));
  g.add(
    latheZ(
      [
        [0.054, 0.0],
        [0.062, 0.006],
        [0.062, 0.036],
        [0.056, 0.044],
        [0.046, 0.044],
        [0.046, 0.01],
      ],
      18,
      m.darkMetal,
      0,
      0.01,
      -0.275,
    ),
  );
  g.add(cylZ(0.044, 0.044, 0.02, 16, m.bore, 0, 0.01, -0.305));

  // Tubo traseiro + tampa fechada reforçada com trava em cruz
  g.add(cylZ(0.052, 0.052, 0.115, 18, m.alloy, 0, 0.01, 0.115));
  g.add(cylZ(0.06, 0.058, 0.042, 18, m.darkMetal, 0, 0.01, 0.186));
  // Cruzeta metálica e válvula central na traseira
  g.add(rbox(0.098, 0.018, 0.014, 0.004, m.steel, 0, 0.01, 0.209));
  g.add(rbox(0.018, 0.098, 0.014, 0.004, m.steel, 0, 0.01, 0.209));
  g.add(cylZ(0.019, 0.019, 0.018, 12, m.brass, 0, 0.01, 0.214));

  // Gaiola aberta da câmara central (flanges + 3 trilhos chanfrados deixando o lado esquerdo aberto!)
  g.add(rbox(0.118, 0.022, 0.168, 0.005, m.darkMetal, 0, 0.066, -0.025)); // barra superior
  g.add(rbox(0.118, 0.022, 0.168, 0.005, m.darkMetal, 0, -0.046, -0.025)); // barra inferior
  g.add(rbox(0.018, 0.096, 0.168, 0.004, m.alloy, 0.052, 0.01, -0.025)); // fechamento direito
  // Flanges de conexão frente e trás da câmara
  g.add(cylZ(0.061, 0.061, 0.02, 16, m.alloy, 0, 0.01, -0.105));
  g.add(cylZ(0.061, 0.061, 0.02, 16, m.alloy, 0, 0.01, 0.055));

  // Lata de spray realista dentro da câmara (torneada: corpo, ombro de alumínio, borda frisada, bico)
  g.add(cylZ(0.036, 0.036, 0.096, 16, m.canOrange, -0.004, 0.01, -0.015));
  g.add(cylZ(0.0366, 0.0366, 0.032, 16, m.canCyan, -0.004, 0.01, -0.02));
  g.add(
    latheZ(
      [
        [0.036, 0.0],
        [0.034, 0.008],
        [0.021, 0.024],
        [0.016, 0.027],
        [0.016, 0.032],
      ],
      16,
      m.steel,
      -0.004,
      0.01,
      -0.062,
    ),
  );
  // Bico plástico verde-limão da lata
  g.add(cylZ(0.01, 0.01, 0.015, 10, m.limePaint, -0.004, 0.01, -0.098));

  // Alça superior com miras táticas assentadas no tubo e conexões de latão para o tubo de pressão
  addPicatinnyRail(g, m.darkMetal, 0.079, 0.04, -0.09, 0.026, 0.016);
  g.add(rbox(0.022, 0.03, 0.02, 0.003, m.steel, 0, 0.074, -0.175)); // mira média encaixada no tubo
  g.add(rbox(0.018, 0.03, 0.018, 0.003, m.steel, 0, 0.078, -0.285)); // mira frontal no colar da boca
  g.add(cylY(0.011, 0.013, 0.026, 10, m.brass, 0, 0.088, 0.05));
  g.add(cylY(0.011, 0.013, 0.026, 10, m.brass, 0, 0.088, -0.105));

  // Empunhadura traseira anatômica + empunhadura dianteira inclinada com fita de perigo
  addPistolGrip(g, m, { x: 0, y: -0.038, z: 0.09, tapeMat: m.blackTape });
  g.add(rbox(0.05, 0.02, 0.056, 0.004, m.alloy, 0, -0.05, -0.185));
  g.add(cylY(0.019, 0.016, 0.095, 12, m.polymer, 0, -0.092, -0.185, -0.18, 0));
  g.add(cylY(0.0205, 0.0185, 0.055, 12, m.hazardTape, 0, -0.094, -0.186, -0.18, 0));

  // Parafusos sextavados reais
  addHexBolts(g, m.rivet, [
    [-0.06, 0.066, -0.085], [-0.06, 0.066, 0.035],
    [-0.06, -0.046, -0.085], [-0.06, -0.046, 0.035],
    [-0.058, 0.036, -0.265], [-0.058, -0.016, -0.265],
  ], 0.0038, 0.004, 'x');
  addHexBolts(g, m.rivet, [
    [-0.036, 0.01, 0.218], [0.036, 0.01, 0.218],
    [0, 0.046, 0.218], [0, -0.026, 0.218],
  ], 0.0038, 0.004, 'z');

  // Detalhes neon verde-limão (por último)
  g.add(ringZ(0.057, 0.0052, 8, 20, neon, 0, 0.01, -0.128));
  g.add(ringZ(0.057, 0.0052, 8, 20, neon, 0, 0.01, -0.155));
  g.add(ringZ(0.056, 0.0052, 8, 20, neon, 0, 0.01, 0.085));
  g.add(
    cable(
      [
        [0, 0.092, 0.05],
        [0, 0.106, 0.03],
        [0, 0.106, -0.085],
        [0, 0.092, -0.105],
      ],
      0.0068,
      16,
      10,
      neon,
    ),
  );
  g.scale.setScalar(1.06);
  return g;
}

// ============================================================================
// 4. SNIPER DE CARGA (fuzil railgun de precisão: corpo chanfrado, trilhos duplos
//    fresados, freio de boca pesado, luneta torneada com torres e lente UV, fita)
// ============================================================================
function buildSniper(m, neon) {
  const g = new THREE.Group();
  g.name = 'sniper';

  // Corpo principal chanfrado (perfil de fuzil de precisão com apoio de bochecha)
  g.add(
    extrudeSide(
      [
        [-0.12, 0.038],
        [0.14, 0.038],
        [0.245, 0.034],
        [0.255, -0.056],
        [0.195, -0.056],
        [0.125, -0.026],
        [-0.12, -0.026],
      ],
      0.052,
      0.006,
      m.darkMetal,
      0,
      0,
      0,
    ),
  );
  // Painel lateral esquerdo com adesivos punk e spray roxo UV
  g.add(rbox(0.056, 0.052, 0.22, 0.005, m.sniperPanel, 0, 0.004, 0.07));
  // Soleira emborrachada + apoio de bochecha elevado
  g.add(rbox(0.054, 0.088, 0.014, 0.004, m.rubber, 0, -0.01, 0.258));
  g.add(rbox(0.044, 0.016, 0.085, 0.005, m.polymer, 0, 0.044, 0.19));

  // Trilhos aceleradores duplos fresados (superior + inferior) com aletas de resfriamento
  g.add(rbox(0.036, 0.016, 0.34, 0.004, m.alloy, 0, 0.03, -0.28));
  g.add(rbox(0.042, 0.018, 0.31, 0.004, m.darkMetal, 0, -0.015, -0.265));
  // Fita de perigo enrolada no apoio dianteiro
  g.add(rbox(0.047, 0.024, 0.076, 0.005, m.hazardTape, 0, -0.015, -0.175));
  // Braçadeiras estruturais de aço prendendo os dois trilhos
  for (const cz of [-0.21, -0.32, -0.41]) {
    g.add(rbox(0.048, 0.062, 0.016, 0.004, m.steel, 0, 0.008, cz));
  }
  // Ponta do cano + freio de boca pesado de precisão com câmaras laterais e boca oca
  g.add(cylZ(0.011, 0.013, 0.08, 12, m.steel, 0, 0.009, -0.46));
  g.add(rbox(0.036, 0.03, 0.068, 0.005, m.darkMetal, 0, 0.009, -0.518));
  g.add(rbox(0.039, 0.014, 0.013, 0.002, m.bore, 0, 0.009, -0.504));
  g.add(rbox(0.039, 0.014, 0.013, 0.002, m.bore, 0, 0.009, -0.528));
  g.add(cylZ(0.009, 0.009, 0.012, 10, m.bore, 0, 0.009, -0.55));

  // Trilho Picatinny no topo + luneta tática torneada multi-peça
  addPicatinnyRail(g, m.darkMetal, 0.041, 0.11, -0.11, 0.024, 0.015);
  // Corpo torneado da luneta (ocular -> tubo central -> anel de zoom -> objetiva)
  g.add(
    latheZ(
      [
        [0.023, 0.0],
        [0.024, 0.036],
        [0.017, 0.052],
        [0.017, 0.165],
        [0.021, 0.175],
        [0.028, 0.2],
        [0.029, 0.245],
        [0.025, 0.248],
      ],
      18,
      m.alloy,
      0,
      0.082,
      0.11,
    ),
  );
  // Lente ocular com brilho UV refletivo + lente frontal escura
  g.add(cylZ(0.02, 0.02, 0.005, 16, m.scopeGlass, 0, 0.082, 0.111));
  g.add(cylZ(0.024, 0.024, 0.006, 16, m.bore, 0, 0.082, -0.135));
  // Anéis/braçadeiras duplas parafusadas prendendo a luneta ao trilho
  for (const sz of [-0.04, 0.042]) {
    g.add(rbox(0.042, 0.036, 0.018, 0.004, m.darkMetal, 0, 0.06, sz));
    g.add(ringZ(0.019, 0.005, 8, 16, m.steel, 0, 0.082, sz));
  }
  // Torres de ajuste (elevação e vento) em cobre/latão + fita isolante prendendo a luneta
  g.add(cylY(0.0095, 0.0105, 0.018, 10, m.brass, 0, 0.105, 0.0));
  g.add(cylY(0.0085, 0.0095, 0.016, 10, m.brass, -0.024, 0.082, 0.0, 0, Math.PI / 2));
  g.add(rbox(0.041, 0.042, 0.024, 0.005, m.blackTape, 0, 0.082, -0.015, 0, 0, 0.12));

  // Alavanca do ferrolho + esfera metálica na direita
  g.add(rbox(0.032, 0.008, 0.008, 0.002, m.steel, 0.036, 0.018, 0.055));
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 8), m.steel));
  g.children[g.children.length - 1].position.set(0.052, 0.014, 0.055);

  // Carregador retangular metálico + empunhadura anatômica + gatilho
  g.add(rbox(0.03, 0.072, 0.064, 0.004, m.alloy, 0, -0.06, -0.025));
  g.add(rbox(0.034, 0.01, 0.068, 0.003, m.darkMetal, 0, -0.095, -0.025));
  addPistolGrip(g, m, { x: 0, y: -0.028, z: 0.085, tapeMat: m.hazardTape });

  // Parafusos sextavados reais
  addHexBolts(g, m.rivet, [
    [-0.029, 0.024, 0.14], [-0.029, -0.014, 0.14],
    [-0.029, 0.024, 0.02], [-0.029, -0.014, 0.02],
    [-0.025, 0.026, -0.21], [-0.025, 0.026, -0.32],
  ], 0.0032, 0.004, 'x');
  addHexBolts(g, m.rivet, [
    [-0.015, 0.02, 0.258], [0.015, 0.02, 0.258],
    [-0.015, -0.038, 0.258], [0.015, -0.038, 0.258],
  ], 0.0032, 0.004, 'z');

  // Detalhes neon roxo UV (por último)
  g.add(cylZ(0.0085, 0.0085, 0.34, 10, neon, 0, 0.009, -0.275)); // núcleo acelerador entre trilhos
  g.add(rbox(0.059, 0.0065, 0.15, 0.002, neon, 0, 0.024, 0.04)); // filamento lateral
  g.add(ringZ(0.023, 0.0032, 8, 18, neon, 0, 0.082, 0.109)); // anel fino na ocular
  g.scale.setScalar(1.06);
  return g;
}

const BUILDERS = {
  rifle: buildRifle,
  spray: buildSpray,
  can: buildCan,
  sniper: buildSniper,
};

/** Constrói o grupo 3D estilizado punk da arma `id` usando a paleta PBR `materials` e o material neon `neonMat`. */
export function buildPunkWeapon(id, materials, neonMat) {
  const fn = BUILDERS[id];
  if (!fn) return new THREE.Group();
  return fn(materials, neonMat);
}

/** Conta quantos triângulos e peças (meshes) existem em um modelo 3D. */
export function countModelGeometry(root) {
  let meshes = 0;
  let triangles = 0;
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    meshes++;
    const g = obj.geometry;
    if (g.index) triangles += g.index.count / 3;
    else if (g.attributes?.position) triangles += g.attributes.position.count / 3;
  });
  return { meshes, triangles: Math.round(triangles) };
}
