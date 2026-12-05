// Modelos 3D estilizados em estilo punk para as 4 armas em primeira pessoa (LUZ NEGRA).
// Geometria procedural leve (poucos polígonos) e texturas pequenas geradas em Canvas 2D na abertura.
// Tudo é criado uma vez só ao iniciar; nada é alocado por quadro.
import * as THREE from 'three';
import { ART_PALETTE } from '../config/paletaFonte.js';

const hasCanvas = () => typeof document !== 'undefined' && typeof document.createElement === 'function';

function makeCanvasTexture(w, h, drawFn, repeatX = 1, repeatY = 1) {
  if (!hasCanvas()) return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  drawFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

/** Cria texturas procedurais pequenas (fita, spray, adesivos, estêncil) uma única vez. */
function buildTextures() {
  // 1. Fita isolante / fita de perigo preta e amarela em diagonal
  const hazardTape = makeCanvasTexture(64, 64, (ctx, w, h) => {
    ctx.fillStyle = '#1b1a22';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f2be22';
    for (let i = -h; i < w + h; i += 20) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 10, 0);
      ctx.lineTo(i + 10 - h, h);
      ctx.lineTo(i - h, h);
      ctx.closePath();
      ctx.fill();
    }
    // Riscos leves de desgaste
    ctx.fillStyle = 'rgba(20,18,28,0.28)';
    ctx.fillRect(0, 14, w, 3);
    ctx.fillRect(0, 44, w, 2);
  });

  // 2. Lateral do Rifle: metal escuro com faixas de spray laranja, escorridos e adesivos punk
  const rifleSide = makeCanvasTexture(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#383447';
    ctx.fillRect(0, 0, w, h);
    // Painel metálico mais claro
    ctx.fillStyle = '#575169';
    ctx.fillRect(8, 12, w - 16, h - 24);
    ctx.strokeStyle = '#221f2e';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 12, w - 16, h - 24);
    // 3 faixas diagonais de spray laranja com escorrido
    ctx.fillStyle = ART_PALETTE.ORANGE;
    for (let i = 0; i < 3; i++) {
      const bx = 42 + i * 26;
      ctx.beginPath();
      ctx.moveTo(bx, 18);
      ctx.lineTo(bx + 14, 18);
      ctx.lineTo(bx - 4, 86);
      ctx.lineTo(bx - 18, 86);
      ctx.closePath();
      ctx.fill();
      // Escorrido de tinta
      ctx.fillRect(bx - 10, 84, 4, 16 + (i % 2) * 10);
    }
    // Adesivo rosa punk + adesivo ciano
    ctx.save();
    ctx.translate(174, 68);
    ctx.rotate(-0.18);
    ctx.fillStyle = ART_PALETTE.PINK;
    ctx.fillRect(-26, -18, 52, 34);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.strokeRect(-26, -18, 52, 34);
    ctx.fillStyle = '#181422';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('UV!', -14, 6);
    ctx.restore();

    ctx.save();
    ctx.translate(216, 44);
    ctx.rotate(0.22);
    ctx.fillStyle = ART_PALETTE.CYAN;
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#181422';
    ctx.fillRect(-7, -3, 14, 6);
    ctx.restore();
  });

  // 3. Tanque de tinta do Spray: magenta com respingo verde-limão e adesivo
  const sprayTank = makeCanvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#c424a8';
    ctx.fillRect(0, 0, w, h);
    // Faixa metálica nas pontas
    ctx.fillStyle = '#5b556b';
    ctx.fillRect(0, 0, w, 16);
    ctx.fillRect(0, h - 16, w, 16);
    // Respingo verde-limão
    ctx.fillStyle = ART_PALETTE.LIME;
    ctx.beginPath();
    ctx.arc(64, 58, 22, 0, Math.PI * 2);
    ctx.arc(44, 48, 10, 0, Math.PI * 2);
    ctx.arc(82, 68, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(58, 72, 6, 30);
    ctx.fillRect(74, 72, 4, 20);
    // Adesivo amarelo pequeno
    ctx.save();
    ctx.translate(32, 92);
    ctx.rotate(-0.2);
    ctx.fillStyle = ART_PALETTE.AMBER;
    ctx.fillRect(-16, -10, 32, 20);
    ctx.fillStyle = '#1a1624';
    ctx.fillRect(-10, -3, 20, 6);
    ctx.restore();
  });

  // 4. Tubo frontal da Lata: metal industrial com estêncil de caveira/tag branca e escorridos
  const lataTube = makeCanvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#474257';
    ctx.fillRect(0, 0, w, h);
    // Costura de solda escura
    ctx.fillStyle = '#252130';
    ctx.fillRect(0, 0, w, 10);
    ctx.fillRect(0, h - 10, w, 10);
    // Estêncil branco estilizado (caveira punk simples)
    ctx.fillStyle = '#f2f0ff';
    ctx.beginPath();
    ctx.arc(64, 54, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(50, 70, 28, 16);
    // Olhos e nariz vazados
    ctx.fillStyle = '#252130';
    ctx.beginPath();
    ctx.arc(55, 54, 6, 0, Math.PI * 2);
    ctx.arc(73, 54, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(61, 64, 6, 6);
    // Dentes / escorrido
    ctx.fillStyle = '#f2f0ff';
    ctx.fillRect(52, 86, 4, 14);
    ctx.fillRect(62, 86, 4, 18);
    ctx.fillRect(72, 86, 4, 11);
  });

  // 5. Coronha/lateral da Sniper: metal roxo-cinza com adesivos e marcas de spray
  const sniperSide = makeCanvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#3c364d';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#282336';
    ctx.fillRect(6, 6, w - 12, h - 12);
    // Spray roxo UV
    ctx.fillStyle = ART_PALETTE.UV_PURPLE;
    ctx.fillRect(14, 18, 48, 14);
    ctx.fillRect(14, 38, 32, 8);
    // Adesivo laranja + adesivo rosa
    ctx.save();
    ctx.translate(84, 56);
    ctx.rotate(0.15);
    ctx.fillStyle = ART_PALETTE.ORANGE;
    ctx.fillRect(-22, -14, 44, 28);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.strokeRect(-22, -14, 44, 28);
    ctx.fillStyle = '#181422';
    ctx.fillRect(-14, -4, 28, 8);
    ctx.restore();

    ctx.save();
    ctx.translate(46, 92);
    ctx.rotate(-0.18);
    ctx.fillStyle = ART_PALETTE.PINK;
    ctx.fillRect(-18, -10, 36, 20);
    ctx.restore();
  });

  return { hazardTape, rifleSide, sprayTank, lataTube, sniperSide };
}

/** Cria paleta compartilhada de materiais das armas (uma vez por viewmodel). */
export function createWeaponMaterials() {
  const tex = buildTextures();
  const mat = (opts) => new THREE.MeshStandardMaterial(opts);
  return {
    darkMetal: mat({ color: 0x3b354f, metalness: 0.18, roughness: 0.58 }),
    scrapMetal: mat({ color: 0x7b738c, metalness: 0.25, roughness: 0.48 }),
    steel: mat({ color: 0xa69fbb, metalness: 0.35, roughness: 0.38 }),
    rivet: mat({ color: 0xd9d4e8, metalness: 0.4, roughness: 0.3 }),
    copper: mat({ color: 0xd97a38, metalness: 0.4, roughness: 0.38 }),
    rubberTape: mat({ color: 0x1e1b29, metalness: 0.05, roughness: 0.88 }),
    hazardTape: mat({
      color: tex.hazardTape ? 0xffffff : 0xf2be22,
      map: tex.hazardTape,
      metalness: 0.05,
      roughness: 0.7,
    }),
    riflePanel: mat({
      color: tex.rifleSide ? 0xffffff : 0x575169,
      map: tex.rifleSide,
      metalness: 0.18,
      roughness: 0.52,
    }),
    sprayTank: mat({
      color: tex.sprayTank ? 0xffffff : 0xff2bd6,
      map: tex.sprayTank,
      metalness: 0.18,
      roughness: 0.42,
    }),
    lataStencil: mat({
      color: tex.lataTube ? 0xffffff : 0x554f69,
      map: tex.lataTube,
      metalness: 0.22,
      roughness: 0.5,
    }),
    sniperPanel: mat({
      color: tex.sniperSide ? 0xffffff : 0x4c4561,
      map: tex.sniperSide,
      metalness: 0.2,
      roughness: 0.5,
    }),
    orangePaint: mat({ color: ART_PALETTE.ORANGE, metalness: 0.1, roughness: 0.52 }),
    pinkPaint: mat({ color: ART_PALETTE.PINK, metalness: 0.1, roughness: 0.48 }),
    limePaint: mat({ color: ART_PALETTE.LIME, metalness: 0.1, roughness: 0.48 }),
    cyanPaint: mat({ color: ART_PALETTE.CYAN, metalness: 0.1, roughness: 0.48 }),
    scopeGlass: mat({ color: 0x221845, emissive: 0x6b2cff, emissiveIntensity: 0.75, metalness: 0.3, roughness: 0.2 }),
  };
}

// --- Helpers de geometria leve (poucos polígonos) ---

function box(w, h, d, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  return m;
}

function tubeZ(rTop, rBot, len, segs, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, segs), mat);
  m.rotation.x = Math.PI / 2;
  m.position.set(x, y, z);
  return m;
}

function tubeY(rTop, rBot, len, segs, mat, x = 0, y = 0, z = 0, rx = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, segs), mat);
  m.position.set(x, y, z);
  if (rx || rz) m.rotation.set(rx, 0, rz);
  return m;
}

function ringZ(radius, tubeR, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.TorusGeometry(radius, tubeR, 6, 14), mat);
  m.position.set(x, y, z);
  return m;
}

function addRivets(group, mat, points, size = 0.0055) {
  const geo = new THREE.BoxGeometry(size, size, size);
  for (const [x, y, z] of points) {
    const r = new THREE.Mesh(geo, mat);
    r.position.set(x, y, z);
    group.add(r);
  }
}

// --- 1. RIFLE CINÉTICO (rajada de 3, trilho ciano no topo, bobina de cobre, spray laranja, fita) ---
function buildRifle(m, neon) {
  const g = new THREE.Group();
  g.name = 'rifle';

  // Corpo principal (chassi escuro + placa lateral esquerda pintada com spray e adesivos)
  g.add(box(0.068, 0.088, 0.34, m.darkMetal, 0, 0, 0.01));
  g.add(box(0.073, 0.072, 0.25, m.riflePanel, 0, 0.004, -0.02));
  // Guarda-mão frontal chanfrado com chapas improvisadas
  g.add(box(0.076, 0.064, 0.14, m.scrapMetal, 0, 0.008, -0.17));
  g.add(box(0.08, 0.022, 0.11, m.orangePaint, 0, -0.022, -0.15));
  // Cano + freio de boca robusto com rasgos
  g.add(tubeZ(0.015, 0.017, 0.17, 8, m.steel, 0, 0.014, -0.3));
  g.add(box(0.044, 0.046, 0.065, m.darkMetal, 0, 0.014, -0.38));
  g.add(box(0.048, 0.014, 0.014, m.scrapMetal, 0, 0.014, -0.365));
  g.add(box(0.048, 0.014, 0.014, m.scrapMetal, 0, 0.014, -0.392));
  // Bobina de cobre improvisada no topo traseiro
  for (let i = 0; i < 4; i++) {
    g.add(ringZ(0.016, 0.0045, m.copper, 0, 0.058, 0.04 + i * 0.018));
  }
  // Alça de mira traseira + massa de mira frontal
  g.add(box(0.036, 0.026, 0.024, m.scrapMetal, 0, 0.056, 0.14));
  g.add(box(0.012, 0.028, 0.016, m.steel, 0, 0.058, -0.235));
  // Cabo inclinado + carregador com fita de perigo
  g.add(box(0.046, 0.115, 0.054, m.darkMetal, 0, -0.088, 0.09, 0.24, 0, 0));
  g.add(box(0.05, 0.042, 0.058, m.hazardTape, 0, -0.088, 0.09, 0.24, 0, 0));
  g.add(box(0.04, 0.082, 0.056, m.scrapMetal, 0, -0.075, -0.05, -0.18, 0, 0));
  g.add(box(0.044, 0.028, 0.06, m.hazardTape, 0, -0.082, -0.052, -0.18, 0, 0));
  // Fita isolante prendendo o guarda-mão ao corpo
  g.add(box(0.082, 0.074, 0.032, m.rubberTape, 0, 0.006, -0.095, 0, 0, 0.06));
  // Parafusos e rebites visíveis no lado esquerdo (-X), traseira (+Z) e topo
  g.add(box(0.056, 0.068, 0.014, m.scrapMetal, 0, 0, 0.182)); // placa traseira parafusada
  addRivets(g, m.rivet, [
    [-0.039, 0.03, 0.12], [-0.039, -0.02, 0.12],
    [-0.039, 0.03, -0.01], [-0.039, -0.02, -0.01],
    [-0.041, 0.028, -0.14], [-0.041, 0.028, -0.21],
    [-0.02, 0.024, 0.19], [0.02, 0.024, 0.19],
    [-0.02, -0.024, 0.19], [0.02, -0.024, 0.19],
  ]);

  // Detalhes neon (adicionados POR ÚLTIMO para reagirem à Carga)
  g.add(tubeZ(0.0095, 0.0095, 0.24, 8, neon, 0, 0.062, -0.11)); // tubo cinético no topo
  g.add(box(0.078, 0.012, 0.18, neon, 0, 0.032, -0.12)); // faixa lateral luminosa
  g.add(box(0.032, 0.008, 0.01, neon, 0, 0.058, 0.155)); // indicador traseiro de Carga
  g.scale.setScalar(1.16);
  return g;
}

// --- 2. SPRAY (escopeta de tinta cano duplo, tanque pressurizado rosa com respingo verde, fita) ---
function buildSpray(m, neon) {
  const g = new THREE.Group();
  g.name = 'spray';

  // Corpo largo da culatra + chapas laterais
  g.add(box(0.105, 0.092, 0.2, m.darkMetal, 0, 0.005, 0.05));
  g.add(box(0.112, 0.072, 0.16, m.scrapMetal, 0, 0.008, 0.04));
  // Canos duplos pesados (sobrepostos em 8, como no conceito)
  g.add(tubeZ(0.026, 0.026, 0.24, 10, m.steel, 0, 0.034, -0.14));
  g.add(tubeZ(0.026, 0.026, 0.24, 10, m.steel, 0, -0.012, -0.14));
  // Braçadeiras prendendo os canos
  g.add(box(0.066, 0.095, 0.024, m.darkMetal, 0, 0.012, -0.07));
  g.add(box(0.066, 0.095, 0.022, m.darkMetal, 0, 0.012, -0.21));
  // Bomba frontal (pump) enrolada em fita amarela/preta
  g.add(tubeZ(0.032, 0.032, 0.12, 8, m.hazardTape, 0, -0.02, -0.13));
  // Tanque pressurizado de tinta pendurado embaixo + válvula de cobre
  g.add(tubeZ(0.031, 0.031, 0.13, 10, m.sprayTank, 0, -0.074, -0.1));
  g.add(tubeZ(0.014, 0.018, 0.028, 8, m.copper, 0, -0.074, -0.178));
  g.add(tubeY(0.007, 0.007, 0.034, 6, m.steel, 0, -0.048, -0.165));
  // Adesivo verde-limão e manômetro na lateral esquerda (-X)
  g.add(box(0.008, 0.024, 0.036, m.limePaint, -0.058, -0.008, 0.02, 0, 0, 0.08));
  g.add(tubeY(0.024, 0.024, 0.012, 10, m.darkMetal, -0.058, 0.028, 0.04, 0, Math.PI / 2));
  // Cabo curvo envolto em fita de perigo e fita preta
  g.add(box(0.054, 0.115, 0.058, m.darkMetal, 0, -0.085, 0.11, 0.36, 0, 0));
  g.add(box(0.058, 0.048, 0.062, m.hazardTape, 0, -0.088, 0.112, 0.36, 0, 0));
  g.add(box(0.06, 0.02, 0.064, m.rubberTape, 0, -0.058, 0.098, 0.36, 0, 0));
  // Cão metálico, respingo verde-limão no topo e placa traseira parafusada
  g.add(box(0.02, 0.032, 0.028, m.steel, 0, 0.062, 0.125, -0.45, 0, 0));
  g.add(box(0.055, 0.008, 0.065, m.limePaint, -0.012, 0.053, 0.02, 0, 0.22, 0));
  g.add(box(0.088, 0.074, 0.014, m.scrapMetal, 0, 0.005, 0.153));
  // Rebites
  addRivets(g, m.rivet, [
    [-0.057, 0.038, 0.11], [-0.057, -0.022, 0.11],
    [-0.057, 0.038, -0.02], [-0.057, -0.022, -0.02],
    [-0.034, 0.03, 0.162], [0.034, 0.03, 0.162],
    [-0.034, -0.022, 0.162], [0.034, -0.022, 0.162],
  ]);

  // Detalhes neon rosa choque (por último, mais finos e legíveis)
  g.add(ringZ(0.027, 0.006, neon, 0, 0.034, -0.262)); // boca superior
  g.add(ringZ(0.027, 0.006, neon, 0, -0.012, -0.262)); // boca inferior
  g.add(tubeY(0.017, 0.017, 0.006, 10, neon, -0.064, 0.028, 0.04, 0, Math.PI / 2)); // mostrador lateral
  g.add(box(0.012, 0.01, 0.15, neon, -0.046, 0.052, 0.04)); // trilho neon esquerdo
  g.add(box(0.012, 0.01, 0.15, neon, 0.046, 0.052, 0.04)); // trilho neon direito
  g.scale.setScalar(1.16);
  return g;
}

// --- 3. LATA (lançador de tubo industrial, câmara aberta com lata de spray dentro, estêncil, anéis verde-limão) ---
function buildCan(m, neon) {
  const g = new THREE.Group();
  g.name = 'can';

  // Tubo frontal grosso com estêncil de caveira/tag branca
  g.add(tubeZ(0.056, 0.056, 0.17, 12, m.lataStencil, 0, 0.01, -0.19));
  // Bocal reforçado na ponta
  g.add(tubeZ(0.062, 0.062, 0.032, 12, m.darkMetal, 0, 0.01, -0.275));
  // Tubo traseiro + tampa traseira
  g.add(tubeZ(0.054, 0.054, 0.13, 12, m.scrapMetal, 0, 0.01, 0.11));
  g.add(tubeZ(0.06, 0.06, 0.028, 12, m.darkMetal, 0, 0.01, 0.175));
  // Gaiola aberta da câmara central (2 barras laterais + fundo + topo) deixando a lata visível
  g.add(box(0.118, 0.024, 0.16, m.darkMetal, 0, -0.046, -0.03));
  g.add(box(0.118, 0.022, 0.16, m.darkMetal, 0, 0.066, -0.03));
  g.add(box(0.018, 0.092, 0.16, m.scrapMetal, 0.052, 0.01, -0.03));
  // Lata de spray colorida encaixada dentro da câmara (bem visível pelo lado esquerdo!)
  g.add(tubeZ(0.036, 0.036, 0.105, 10, m.orangePaint, -0.004, 0.01, -0.022));
  g.add(tubeZ(0.037, 0.037, 0.034, 10, m.cyanPaint, -0.004, 0.01, -0.03));
  g.add(tubeZ(0.022, 0.034, 0.02, 10, m.steel, -0.004, 0.01, -0.084)); // ombro da lata
  g.add(tubeZ(0.012, 0.012, 0.018, 8, m.limePaint, -0.004, 0.01, -0.098)); // bico do spray
  // Alça de mira improvisada na frente
  g.add(box(0.016, 0.044, 0.024, m.steel, 0, 0.084, -0.15));
  g.add(box(0.014, 0.032, 0.018, m.steel, 0, 0.08, -0.255));
  // Empunhadura traseira + empunhadura dianteira com fita de perigo
  g.add(box(0.046, 0.11, 0.052, m.darkMetal, 0, -0.085, 0.09, 0.25, 0, 0));
  g.add(box(0.05, 0.035, 0.056, m.rubberTape, 0, -0.088, 0.092, 0.25, 0, 0));
  g.add(tubeY(0.019, 0.017, 0.095, 8, m.hazardTape, 0, -0.082, -0.165, -0.18, 0));
  g.add(box(0.058, 0.022, 0.052, m.scrapMetal, 0, -0.044, -0.165));
  // Suportes do tubo superior
  g.add(box(0.024, 0.032, 0.02, m.darkMetal, 0, 0.08, 0.04));
  g.add(box(0.024, 0.032, 0.02, m.darkMetal, 0, 0.08, -0.09));
  // Tampa traseira industrial com cruzeta metálica e fita de perigo
  g.add(box(0.095, 0.018, 0.012, m.steel, 0, 0.01, 0.192));
  g.add(box(0.018, 0.095, 0.012, m.steel, 0, 0.01, 0.192));
  g.add(tubeZ(0.02, 0.02, 0.016, 8, m.copper, 0, 0.01, 0.194));
  // Rebites
  addRivets(g, m.rivet, [
    [-0.059, 0.066, -0.09], [-0.059, 0.066, 0.03],
    [-0.059, -0.046, -0.09], [-0.059, -0.046, 0.03],
    [-0.057, 0.038, -0.24], [-0.057, -0.016, -0.24],
    [-0.035, 0.01, 0.196], [0.035, 0.01, 0.196],
  ]);

  // Detalhes neon verde-limão (por último)
  g.add(ringZ(0.059, 0.0075, neon, 0, 0.01, -0.115)); // anel frontal 1
  g.add(ringZ(0.059, 0.0075, neon, 0, 0.01, -0.145)); // anel frontal 2
  g.add(ringZ(0.057, 0.0075, neon, 0, 0.01, 0.125)); // anel traseiro
  g.add(tubeZ(0.0095, 0.0095, 0.16, 8, neon, 0, 0.094, -0.025)); // tubo de pressão luminoso no topo
  g.scale.setScalar(1.16);
  return g;
}

// --- 4. SNIPER DE CARGA (longa, trilhos duplos roxo UV, luneta presa com braçadeiras, fita e adesivos) ---
function buildSniper(m, neon) {
  const g = new THREE.Group();
  g.name = 'sniper';

  // Corpo alongado + lateral esquerda com adesivos e spray roxo
  g.add(box(0.056, 0.076, 0.34, m.darkMetal, 0, 0, 0.02));
  g.add(box(0.062, 0.062, 0.18, m.sniperPanel, 0, -0.004, 0.09));
  // Trilho acelerador dianteiro vazado (barra superior + barra inferior deixando o núcleo neon no meio)
  g.add(box(0.042, 0.018, 0.3, m.scrapMetal, 0, 0.032, -0.25));
  g.add(box(0.046, 0.02, 0.28, m.darkMetal, 0, -0.016, -0.24));
  // Fita de perigo no apoio dianteiro
  g.add(box(0.05, 0.028, 0.075, m.hazardTape, 0, -0.016, -0.16));
  // Braçadeiras de metal segurando os trilhos
  g.add(box(0.054, 0.066, 0.018, m.steel, 0, 0.008, -0.24));
  g.add(box(0.054, 0.066, 0.018, m.steel, 0, 0.008, -0.36));
  // Ponta do cano + freio de boca longo
  g.add(tubeZ(0.012, 0.014, 0.1, 8, m.steel, 0, 0.01, -0.43));
  g.add(box(0.034, 0.034, 0.062, m.darkMetal, 0, 0.01, -0.49));
  // Luneta improvisada presa com 2 anéis grossos e fita
  g.add(tubeZ(0.02, 0.02, 0.17, 10, m.scrapMetal, 0, 0.078, -0.01));
  g.add(tubeZ(0.029, 0.022, 0.052, 10, m.darkMetal, 0, 0.078, -0.11)); // objetiva frontal
  g.add(tubeZ(0.023, 0.024, 0.038, 10, m.darkMetal, 0, 0.078, 0.088)); // ocular traseira
  g.add(tubeZ(0.02, 0.02, 0.006, 10, m.scopeGlass, 0, 0.078, 0.107)); // lente com brilho UV
  g.add(box(0.048, 0.042, 0.018, m.steel, 0, 0.056, -0.055)); // braçadeira 1
  g.add(box(0.048, 0.042, 0.018, m.steel, 0, 0.056, 0.035)); // braçadeira 2
  g.add(tubeY(0.01, 0.01, 0.02, 8, m.copper, 0, 0.102, -0.01)); // torre de ajuste
  g.add(box(0.046, 0.048, 0.026, m.rubberTape, 0, 0.078, 0.005, 0, 0, 0.12)); // fita segurando a luneta
  // Alavanca do ferrolho na lateral direita
  g.add(box(0.032, 0.01, 0.01, m.steel, 0.04, 0.02, 0.055));
  // Carregador + cabo com fita
  g.add(box(0.036, 0.076, 0.068, m.scrapMetal, 0, -0.068, -0.02));
  g.add(box(0.044, 0.11, 0.052, m.darkMetal, 0, -0.085, 0.11, 0.24, 0, 0));
  g.add(box(0.048, 0.038, 0.056, m.hazardTape, 0, -0.088, 0.112, 0.24, 0, 0));
  // Placa traseira parafusada + rebites
  g.add(box(0.048, 0.062, 0.014, m.scrapMetal, 0, 0, 0.192));
  addRivets(g, m.rivet, [
    [-0.032, 0.024, 0.14], [-0.032, -0.022, 0.14],
    [-0.032, 0.024, 0.03], [-0.032, -0.022, 0.03],
    [-0.028, 0.032, -0.24], [-0.028, 0.032, -0.36],
    [-0.016, 0.02, 0.2], [0.016, 0.02, 0.2],
  ]);

  // Detalhes neon roxo UV (por último)
  g.add(tubeZ(0.011, 0.011, 0.34, 8, neon, 0, 0.01, -0.24)); // núcleo acelerador entre os trilhos
  g.add(box(0.064, 0.01, 0.16, neon, 0, 0.026, 0.05)); // faixa lateral luminosa
  g.add(ringZ(0.024, 0.004, neon, 0, 0.078, 0.088)); // anel luminoso na ocular da luneta
  g.scale.setScalar(1.16);
  return g;
}

const BUILDERS = {
  rifle: buildRifle,
  spray: buildSpray,
  can: buildCan,
  sniper: buildSniper,
};

/** Constrói o grupo 3D estilizado punk da arma `id` usando a paleta `materials` e o material neon `neonMat`. */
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
