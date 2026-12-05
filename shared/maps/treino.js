// Mapa de treino (F1-19): o mapa do Teste humano #1.
// Uma volta com 10 estações em sequência, no sentido horário visto de cima:
//   corredor norte (indo para +x): 1 bunny hop, 2 air strafe sobre fosso, 3 deslize sob teto baixo;
//   corredor leste (indo para -z): 4 corrida na parede, 5 torre de pulo na parede, 6 salto da torre;
//   corredor sul (indo para -x): 7 dash sobre um vão, 8 plataformas de salto;
//   corredor oeste (indo para +z): 9 escada com corrimão; e a volta fecha no começo (10 circuito).
// Fora da volta, no canto sudeste: 11 Tinta UV (F4-07), blocos que só acendem com a aura (F4-02).
// Medidas em metros; o topo do chão fica em y = 0. Quem cai num fosso renasce na estação mais perto.
import { box, rail, BOX_TYPES as T } from './format.js';

const HALF = 100; // o mapa vai de -100 a 100 em x e em z (faces internas das paredes)
const WALL_HEIGHT = 20; // paredes externas: bem acima de tudo que dá para alcançar
const WALL_BELOW = 40; // e bem abaixo do chão (mais que a queda até renascer, 30 m)
const CORE = 55; // bloco central de -55 a 55: separa os quatro corredores
// Bloco central: 18 m. Com a corrida em todas as paredes, um canto (bloco central + bloco do
// túnel da estação 3) sobe até ~11 m; com 12 m ficava no limite.
const CORE_HEIGHT = 18;

// Direções (yaw) de quem anda em cada corredor: 0 olha para -z.
const EAST = -Math.PI / 2; // +x
const SOUTH = 0; // -z
const WEST = Math.PI / 2; // -x
const NORTH = Math.PI; // +z

/** Fossos: buracos no chão (sem fundo: cair neles leva de volta à estação). */
const HOLES = [
  { minX: -5, maxX: 1, minZ: 55, maxZ: HALF }, // 2: fosso do air strafe
  { minX: 1, maxX: 12, minZ: 55, maxZ: 74 }, // 2: continuação do fosso (força a curva para a direita)
  { minX: 32, maxX: 43, minZ: -HALF, maxZ: -55 }, // 7: vão do dash (11 m: só pulo + duplo + dash passa)
  { minX: -40, maxX: 0, minZ: -HALF, maxZ: -55 }, // 8: fosso das plataformas de salto
];

/** Chão com buracos: divide em retângulos e deixa de fora os que caem num buraco. */
function floorWithHoles(holes) {
  const xs = [...new Set([-HALF, HALF, ...holes.flatMap((h) => [h.minX, h.maxX])])].sort((a, b) => a - b);
  const zs = [...new Set([-HALF, HALF, ...holes.flatMap((h) => [h.minZ, h.maxZ])])].sort((a, b) => a - b);
  const inHole = (x, z) => holes.some((h) => x > h.minX && x < h.maxX && z > h.minZ && z < h.maxZ);
  const out = [];
  for (let j = 0; j < zs.length - 1; j++) {
    let i = 0;
    while (i < xs.length - 1) {
      const cz = (zs[j] + zs[j + 1]) / 2;
      if (inHole((xs[i] + xs[i + 1]) / 2, cz)) {
        i++;
        continue;
      }
      // junta células vizinhas da mesma faixa num retângulo só
      let k = i + 1;
      while (k < xs.length - 1 && !inHole((xs[k] + xs[k + 1]) / 2, cz)) k++;
      const x0 = xs[i];
      const x1 = xs[k];
      out.push(box((x0 + x1) / 2, -0.5, cz, x1 - x0, 1, zs[j + 1] - zs[j]));
      i = k;
    }
  }
  return out;
}

/** Escada reta: `count` degraus de `rise` m, subindo na direção `dir` (+1 ou -1 em z) a partir de z0. */
function stairsZ(x, z0, dir, count, rise, width) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const h = rise * (i + 1);
    out.push(box(x, h / 2, z0 + dir * (0.5 * i + 0.25), width, h, 0.5));
  }
  return out;
}

// ---- Estação 4: corredor de corrida na parede (o mesmo desenho testado no Sandbox) ----
export const TREINO_CORRIDOR = Object.freeze({
  x: 77,
  leftFace: 75, // indo para -z, a esquerda é o lado de x menor
  rightFace: 79,
  height: 3,
  start: { x: 76, z: 46 }, // em cima da plataforma de partida, encostado à esquerda
  walls: [
    { side: 'left', z: 38 },
    { side: 'right', z: 32 },
    { side: 'left', z: 26 },
    { side: 'right', z: 20 },
  ],
  wallLength: 8,
  endZ: 16, // a plataforma de chegada vai de z = 16 a 2 (longa: quem sai rápido da última parede pousa nela)
});

function corridor() {
  const c = TREINO_CORRIDOR;
  const out = [...stairsZ(c.x, 54, -1, 12, 0.25, 3)]; // escada de acesso: de z = 54 até 48
  out.push(box(c.x, c.height / 2, 45, 4, c.height, 6)); // plataforma de partida (z de 42 a 48)
  for (const w of c.walls) {
    const x = w.side === 'left' ? c.leftFace - 0.25 : c.rightFace + 0.25;
    out.push(box(x, 4.5, w.z, 0.5, 9, c.wallLength, T.WALLRUN));
  }
  out.push(box(c.x, c.height / 2, 9, 4, c.height, 14)); // plataforma de chegada (z de 2 a 16)
  return out;
}

// ---- Estação 6: salto da torre ----
// Era a estação do slam (golpe no chão), removido a pedido do dono (Teste humano #1, 28/11).
// Agora: suba a torre (8 m) e salte para a direita, sobre um vão de 3 m, até a plataforma de
// 3,5 m. A queda não machuca (não há dano de queda). Usa só pulo, pulo duplo e controle no ar.
export const TREINO_TOWER = Object.freeze({
  perch: { minX: 70, maxX: 74, minZ: -34, maxZ: -30, top: 8 }, // torre (escada de 20 degraus)
  target: { minX: 77, maxX: 92, minZ: -35, maxZ: -29, top: 3.5 }, // plataforma larga do outro lado do vão
});

function towerStation() {
  const s = TREINO_TOWER;
  const out = [...stairsZ(72, -20, -1, 20, 0.4, 3)]; // escada até a torre (z de -20 a -30)
  out.push(box(72, s.perch.top / 2, -32, 4, s.perch.top, 4)); // torre
  const t = s.target;
  out.push(box((t.minX + t.maxX) / 2, t.top / 2, (t.minZ + t.maxZ) / 2, t.maxX - t.minX, t.top, t.maxZ - t.minZ)); // plataforma
  return out;
}

// ---- Área dos alvos (F2-05, pedido do dono no teste da F2): campo de tiro em movimento ----
// No corredor oeste, depois do corrimão da estação 9. Duas paredes de corrida (uma de cada lado),
// uma faixa de chão liso no meio para deslizar mirando, e alvos no chão e em plataformas de
// alturas diferentes, perto e longe das paredes. Quem desce o corrimão cai no começo da faixa.
export const TREINO_RANGE = Object.freeze({
  // Paredes de corrida: 20 m de comprimento (a ~12 m/s dá a corrida inteira, 1,5 s) e 6 m de altura.
  walls: [
    { x: -92, minZ: 0, maxZ: 20, height: 6, face: -91.75, side: 'east' }, // oeste: corre na face leste
    { x: -62, minZ: 6, maxZ: 26, height: 6, face: -62.25, side: 'west' }, // leste: corre na face oeste
  ],
  // Faixa de deslize: chão liso e livre, de z = -12 (fim do corrimão) até z = 36.
  slideLane: { minX: -81, maxX: -77, minZ: -12, maxZ: 36 }, // inclui a linha do corrimão (x = -79,4)
  // Plataformas dos alvos elevados (blocos sólidos com o topo em `top`).
  platforms: [
    { minX: -90, maxX: -84, minZ: 24, maxZ: 30, top: 1.5 }, // baixa, no fim da parede oeste
    { minX: -69, maxX: -63, minZ: -5, maxZ: 1, top: 3 }, // média, no começo da parede leste
    { minX: -91, maxX: -85, minZ: -9, maxZ: -3, top: 4 }, // alta, antes da parede oeste
    { minX: -69, maxX: -63, minZ: 29, maxZ: 35, top: 5 }, // mais alta e mais longe, depois da parede leste
  ],
});

/** Áreas de alvos: duas no chão (junto da faixa, entre as paredes) e uma no meio de cada plataforma. */
function rangeTargetAreas() {
  const r = TREINO_RANGE;
  const ground = [
    { minX: -86, maxX: -79, minZ: 0, maxZ: 20, y: 0, byDefault: true }, // chão perto da parede oeste
    { minX: -77, maxX: -68, minZ: 8, maxZ: 24, y: 0 }, // chão perto da parede leste
  ];
  // Nas plataformas o alvo fica longe da beira (2 m) e não pula: assim quase não cai.
  const raised = r.platforms.map((pl) => ({ minX: pl.minX + 2, maxX: pl.maxX - 2, minZ: pl.minZ + 2, maxZ: pl.maxZ - 2, y: pl.top, jump: false }));
  return [...ground, ...raised];
}

function rangeBoxes() {
  const r = TREINO_RANGE;
  const out = r.walls.map((w) => box(w.x, w.height / 2, (w.minZ + w.maxZ) / 2, 0.5, w.height, w.maxZ - w.minZ, T.WALLRUN));
  for (const pl of r.platforms) out.push(box((pl.minX + pl.maxX) / 2, pl.top / 2, (pl.minZ + pl.maxZ) / 2, pl.maxX - pl.minX, pl.top, pl.maxZ - pl.minZ));
  return out;
}

// ---- Estação 11: Tinta UV (F4-07) ----
// No canto sudeste, indo para -z: escada de Tinta UV (a "rampa": degraus de 0,25 m) até uma
// plataforma de Tinta UV (topo a 2 m), depois uma parede de Tinta UV à esquerda sobre um vão e uma
// plataforma de chegada comum (sólida). Os blocos de Tinta UV ficam apagados (invisíveis e sem
// colisão) até a aura acendê-los (F4-02, shared/uv/paint.js); com ?ver-uv=1 aparecem como contorno roxo.
export const TREINO_UV = Object.freeze({
  x: 90, // centro da estação
  stairs: { z0: -64, count: 8, rise: 0.25, width: 3 }, // de z = -64 até -68, sobe até 2 m
  platform: { minX: 88, maxX: 92, minZ: -74, maxZ: -68, top: 2 }, // Tinta UV
  wall: { x: 87.75, minZ: -88, maxZ: -76, height: 6 }, // Tinta UV, face de corrida em x = 88
  landing: { minX: 88, maxX: 92, minZ: -96, maxZ: -88, top: 2 }, // sólida
});

function uvStation() {
  const u = TREINO_UV;
  const st = u.stairs;
  const out = stairsZ(u.x, st.z0, -1, st.count, st.rise, st.width).map((b) => ({ ...b, type: T.UV }));
  const pl = u.platform;
  out.push(box(u.x, pl.top / 2, (pl.minZ + pl.maxZ) / 2, pl.maxX - pl.minX, pl.top, pl.maxZ - pl.minZ, T.UV));
  const w = u.wall;
  out.push(box(w.x, w.height / 2, (w.minZ + w.maxZ) / 2, 0.5, w.height, w.maxZ - w.minZ, T.UV));
  const l = u.landing;
  out.push(box(u.x, l.top / 2, (l.minZ + l.maxZ) / 2, l.maxX - l.minX, l.top, l.maxZ - l.minZ));
  return out;
}

export const treino = Object.freeze({
  id: 'treino',
  name: 'Treino (11 estações)',
  boxes: [
    ...floorWithHoles(HOLES),
    // Paredes externas e bloco central (separa os corredores e força a volta)
    // (as paredes descem até 40 m abaixo do chão: quem cai num fosso não passa por baixo delas)
    box(0, (WALL_HEIGHT - WALL_BELOW) / 2, -HALF - 0.5, 2 * HALF + 2, WALL_HEIGHT + WALL_BELOW, 1),
    box(0, (WALL_HEIGHT - WALL_BELOW) / 2, HALF + 0.5, 2 * HALF + 2, WALL_HEIGHT + WALL_BELOW, 1),
    box(-HALF - 0.5, (WALL_HEIGHT - WALL_BELOW) / 2, 0, 1, WALL_HEIGHT + WALL_BELOW, 2 * HALF + 2),
    box(HALF + 0.5, (WALL_HEIGHT - WALL_BELOW) / 2, 0, 1, WALL_HEIGHT + WALL_BELOW, 2 * HALF + 2),
    box(0, CORE_HEIGHT / 2, 0, 2 * CORE, CORE_HEIGHT, 2 * CORE),

    // 3: teto baixo (vão de 1,4 m: em pé não passa, deslizando passa). O bloco sobe até a altura
    // das paredes externas: não dá para passar por cima pulando.
    box(30, (1.4 + WALL_HEIGHT) / 2, 77.5, 16, WALL_HEIGHT - 1.4, 45),

    // 4: corredor de corrida na parede
    ...corridor(),

    // 5: torre de pulo na parede (duas paredes com 2 m de vão) e a plataforma no alto (3,5 m)
    box(75.75, 5, -9, 0.5, 10, 10), // z de -14 a -4
    box(78.25, 5, -9, 0.5, 10, 10),
    box(77, 1.75, -16.5, 4, 3.5, 5), // z de -19 a -14

    // 6: salto da torre
    ...towerStation(),

    // 8: plataformas de salto no fosso (rentes ao chão), cada uma lança até a próxima
    ...[-2, -12, -22, -32].map((x) => box(x, -0.1, -77, 4, 0.2, 8, T.PAD, { launch: { x: -10, y: 12, z: 0 } })),

    // 9: escada (topo a 3 m) e corrimão descendo para +z. O corrimão começa logo no topo da
    // escada: sair pela beira direita em qualquer ponto do patamar pega o corrimão.
    ...stairsZ(-77, -45, 1, 12, 0.25, 3),
    box(-77, 1.5, -36, 4, 3, 6), // patamar (z de -39 a -33)
    rail({ x: -79.4, y: 3.2, z: -38.5 }, { x: -79.4, y: 0.3, z: -14 }),

    // Área dos alvos: paredes de corrida e plataformas dos alvos elevados
    ...rangeBoxes(),

    // 11: Tinta UV
    ...uvStation(),
  ],
  // Um ponto de nascimento por estação (1 a 11), no começo de cada uma.
  spawns: [
    { x: -92, y: 0, z: 77, yaw: EAST }, // 1
    { x: -25, y: 0, z: 71, yaw: EAST }, // 2
    { x: 16, y: 0, z: 80, yaw: EAST }, // 3
    { x: 76, y: 3, z: 46, yaw: SOUTH }, // 4 (em cima da plataforma de partida)
    { x: 77, y: 0, z: 0.5, yaw: SOUTH }, // 5
    { x: 72, y: 0, z: -17, yaw: SOUTH }, // 6
    { x: 62, y: 0, z: -77, yaw: WEST }, // 7
    { x: 14, y: 0, z: -77, yaw: WEST }, // 8
    { x: -77, y: 0, z: -58, yaw: NORTH }, // 9
    { x: -92, y: 0, z: 62, yaw: EAST }, // 10 (circuito completo: começa na faixa de largada)
    // 11 (Tinta UV): no chão, 20,5 m antes da escada de Tinta UV, para dar tempo de pegar velocidade
    // (a aura só aparece a 15 m/s). Fica entre a plataforma da estação 6 (até z = -35) e a escada.
    { x: 90, y: 0, z: -43.5, yaw: SOUTH },
  ],
  // Áreas dos alvos de treino (F2-05): no corredor oeste, depois do corrimão da estação 9, junto das
  // paredes de corrida e em plataformas (TREINO_RANGE). Aqui os alvos aparecem sem ?alvos=N.
  targetAreas: rangeTargetAreas(),
  // Placas: nome da estação e teclas (desenhadas em src/world/signs.js).
  signs: [
    { x: -86, y: 2.6, z: 77, yaw: EAST, title: '1 · Bunny hop', lines: ['Segure W + Espaço: os pulos emendam', 'sozinhos e a velocidade não cai.'] },
    { x: -19, y: 2.6, z: 71, yaw: EAST, title: '2 · Air strafe na curva', lines: ['Pule no fim e curve para a DIREITA:', 'segure D e vire o mouse. Espaço no ar ajuda.'] },
    { x: 21.9, y: 2.6, z: 80, yaw: EAST, title: '3 · Deslize', lines: ['Corra e aperte C antes do túnel baixo:', 'em pé não passa, deslizando passa.'] },
    { x: 81.6, y: 3.6, z: 40, yaw: SOUTH, title: '4 · Corrida na parede', lines: ['Encostado à esquerda, corra, pule e puxe A.', 'Na parede, espere um instante e Espaço.'] },
    { x: 82.5, y: 2.6, z: -8.5, yaw: Math.atan2(-5.5, 9), title: '5 · Pulo na parede', lines: ['Entre no vão e pule. Encostado: Espaço', 'de novo (até 3). Suba na plataforma.'] },
    { x: 72, y: 5.2, z: -24, yaw: SOUTH, title: '6 · Salto da torre', lines: ['Suba a torre e salte para a direita (D)', 'até a plataforma. A queda não machuca.'] },
    { x: 56, y: 2.6, z: -77, yaw: WEST, title: '7 · Dash', lines: ['O vão é grande demais para um pulo só.', 'Pule, Espaço no ar (duplo) e Shift (dash).'] },
    { x: 8, y: 2.6, z: -77, yaw: WEST, title: '8 · Plataformas de salto', lines: ['Pise na plataforma verde.', 'Uma lança na outra até o outro lado.'] },
    { x: -77, y: 2.6, z: -51, yaw: NORTH, title: '9 · Escada com corrimão', lines: ['Suba a escada segurando W e, no alto,', 'puxe D (direita): você desce o corrimão.'] },
    { x: -86, y: 2.6, z: 62, yaw: EAST, title: '10 · Circuito completo', lines: ['Saia da faixa verde: o tempo começa.', 'Dê a volta toda até a faixa vermelha.'] },
    { x: 94.5, y: 2.6, z: -48, yaw: SOUTH, title: '11 · Tinta UV', lines: ['Corra, dash (Shift), deslize (C) e pule:', 'a 15 m/s a aura aparece e acende os blocos.'] },
  ],
  // Cronômetro do circuito: sair da faixa de largada começa; entrar na de chegada termina, mas só
  // depois de passar, na ordem, pelos corredores leste (estações 4 a 6), sul (7 e 8) e oeste (9).
  timer: {
    start: { minX: -100, maxX: -84, minZ: 55, maxZ: 100 },
    finish: { minX: -100, maxX: -55, minZ: 38, maxZ: 52 },
    checkpoints: [
      { minX: 55, maxX: 100, minZ: -55, maxZ: 55 }, // corredor leste
      { minX: -55, maxX: 55, minZ: -100, maxZ: -55 }, // corredor sul
      { minX: -100, maxX: -55, minZ: -55, maxZ: 30 }, // corredor oeste
    ],
  },
  // Marcas visuais no chão (sem colisão): a faixa na entrada do túnel do deslize.
  marks: [
    { minX: 19, maxX: 22, minZ: 55, maxZ: 100, color: '#00e5ff' },
    // faixa de deslize da área dos alvos
    { minX: TREINO_RANGE.slideLane.minX, maxX: TREINO_RANGE.slideLane.maxX, minZ: TREINO_RANGE.slideLane.minZ, maxZ: TREINO_RANGE.slideLane.maxZ, color: '#00e5ff' },
  ],
});
