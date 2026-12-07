// Placas e marcas no chão dos mapas (F1-19). Só visual, sem colisão.
// - Placas: texto em português desenhado num canvas e aplicado num plano.
// - Marcas: retângulos coloridos rentes ao chão (faixas do cronômetro, entrada do túnel).
import * as THREE from 'three';

/** Tamanho da placa no mundo (m) e resolução da textura (pixels por metro). */
const SIGN_WIDTH = 5;
const SIGN_HEIGHT = 1.6;
const PX_PER_M = 128;

/** Desenha o texto da placa num canvas e devolve a textura. */
function signTexture(doc, title, lines) {
  const canvas = doc.createElement('canvas');
  canvas.width = SIGN_WIDTH * PX_PER_M;
  canvas.height = SIGN_HEIGHT * PX_PER_M;
  const g = canvas.getContext('2d');
  g.fillStyle = 'rgba(10, 10, 16, 0.92)';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.strokeStyle = '#00e5ff';
  g.lineWidth = 8;
  g.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);
  // Diminui a fonte até o texto mais largo caber (com margem dos dois lados).
  const maxWidth = canvas.width - 56;
  const fit = (style, size, texts) => {
    let px = size;
    g.font = `${style} ${px}px system-ui, sans-serif`;
    while (px > 16 && Math.max(...texts.map((t) => g.measureText(t).width)) > maxWidth) {
      px -= 2;
      g.font = `${style} ${px}px system-ui, sans-serif`;
    }
    return px;
  };
  g.textBaseline = 'top';
  g.fillStyle = '#00e5ff';
  fit('bold', 64, [title]);
  g.fillText(title, 28, 22);
  g.fillStyle = '#f0f0f0';
  const px = fit('', 40, lines.length ? lines : ['']);
  lines.forEach((line, i) => g.fillText(line, 28, 104 + i * (px + 8)));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/**
 * Cria as placas de um mapa (`map.signs`), viradas para quem chega (yaw da direção de quem anda).
 * @param {{ signs?: Array<{x,y,z,yaw,title,lines}> }} map
 * @param {Document} [doc]
 */
export function createSigns(map, doc = document) {
  const group = new THREE.Group();
  group.name = 'placas';
  for (const s of map.signs ?? []) {
    const material = new THREE.MeshBasicMaterial({ map: signTexture(doc, s.title, s.lines ?? []), transparent: true });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(SIGN_WIDTH, SIGN_HEIGHT), material);
    plane.position.set(s.x, s.y, s.z);
    plane.rotation.y = s.yaw ?? 0; // o plano olha para +z; girar pelo yaw vira para quem vem andando
    group.add(plane);
  }
  return group;
}

/**
 * Marcas coloridas no chão: `map.marks` e as faixas do cronômetro (`map.timer`).
 * @param {{ marks?: Array, timer?: { start, finish } }} map
 */
export function createFloorMarks(map) {
  const group = new THREE.Group();
  group.name = 'marcas';
  const zones = (map.marks ?? []).map((z) => ({ ...z, fill: 0.34, edge: 0 }));
  if (map.timer) {
    // Faixas do cronômetro: miolo bem fraco (o chão perto da arma não fica verde) e contorno fino um
    // pouco mais forte, que mantém a leitura de onde a faixa começa e termina. Tons fechados para não
    // ficar mais claro que os jogadores no teste em cinza (F5-11).
    zones.push({ ...map.timer.start, color: '#1b6e26', fill: 0.12, edge: 0.85 });
    zones.push({ ...map.timer.finish, color: '#9c2424', fill: 0.14, edge: 0.85 });
  }
  const EDGE = 0.2; // largura do contorno, em metros
  const addPlane = (color, opacity, w, d, x, z, y) => {
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
    );
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(x, y, z);
    group.add(plane);
  };
  for (const z of zones) {
    const color = z.color ?? '#ffffff';
    const w = z.maxX - z.minX;
    const d = z.maxZ - z.minZ;
    const cx = (z.minX + z.maxX) / 2;
    const cz = (z.minZ + z.maxZ) / 2;
    addPlane(color, z.fill, w, d, cx, cz, 0.02);
    if (z.edge > 0) {
      addPlane(color, z.edge, w, EDGE, cx, z.minZ + EDGE / 2, 0.021);
      addPlane(color, z.edge, w, EDGE, cx, z.maxZ - EDGE / 2, 0.021);
      addPlane(color, z.edge, EDGE, d - 2 * EDGE, z.minX + EDGE / 2, cz, 0.021);
      addPlane(color, z.edge, EDGE, d - 2 * EDGE, z.maxX - EDGE / 2, cz, 0.021);
    }
  }
  return group;
}
