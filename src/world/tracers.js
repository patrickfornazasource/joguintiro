// Efeitos de tiro (F2-02, F5-07): rastro de tinta do cano até onde o tiro bateu, faíscas no ponto do
// acerto e marca de impacto (decalque) na parede. Só visual.
//
// Desempenho (F5-07): tudo é criado ao abrir o jogo. Cada efeito é um conjunto fixo de cópias da
// mesma forma (InstancedMesh) com um anel de lugares (shared/combat/impact.js): o efeito novo pega o
// lugar do mais velho. No meio da partida só mudam números; nenhuma forma, material ou programa de
// desenho novo, e nada de objeto novo a cada quadro.
//
// Regras puras (lado da parede, onde fica a marca, voo das faíscas, anel) em shared/combat/impact.js;
// números só de imagem em src/config/shotFx.js; cores e brilho do contrato de arte (artPalette.js).
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { semTonsDeFilme } from './semTonsDeFilme.js';
import { SHOT_FX } from '../config/shotFx.js';
import { impactMark, sparkVelocities, sparkPosition, fadeAt, createRing, ringTake, ringSetLimit, sparkCountFor, boxHitNormal } from '../../shared/combat/impact.js';

const { TRACER, SPARK, DECAL, LOW } = SHOT_FX;
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const pick = (table, weapon) => table[weapon] ?? table.rifle;

/** Imagem da marca (0 a 255 por ponto), feita em código ao abrir o jogo (sem arquivo e sem Canvas). */
function markTexture(size, alphaAt) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) / size) * 2 - 1;
      const v = ((y + 0.5) / size) * 2 - 1;
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(255 * Math.max(0, Math.min(1, alphaAt(Math.hypot(u, v), Math.atan2(v, u)))));
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}
/** Miolo escuro com borda irregular de respingo e gotas sutis ao redor. */
const coreAlpha = (r, a) => {
  const edge = 0.56 + 0.11 * Math.sin(a * 5) + 0.06 * Math.sin(a * 11 + 1.3) + 0.04 * Math.cos(a * 7 - 0.6);
  let alpha = r < edge ? 0.94 : Math.max(0, 0.94 - (r - edge) * 7.5);
  // Pequenas gotas de respingo perto da borda
  const drop = Math.max(0, Math.sin(a * 7 + 0.4) - 0.82) * 5.5 * Math.max(0, 1 - Math.abs(r - 0.80) / 0.09);
  return Math.min(1, alpha + drop * 0.55);
};
/** Anel fino e nítido em volta do miolo, com respingos neon discretos. */
const ringAlpha = (r, a) => {
  const edge = 0.68 + 0.05 * Math.sin(a * 5);
  const ring = Math.max(0, 1 - Math.abs(r - edge) / 0.10);
  const sparks = Math.max(0, Math.sin(a * 9 + 0.9) - 0.84) * 6.2 * Math.max(0, 1 - Math.abs(r - 0.86) / 0.08);
  return Math.min(1, ring + sparks * 0.7);
};

function instanced(geometry, material, count) {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false; // as cópias ficam no mapa todo; a forma única não diz onde
  mesh.count = count;
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < count; i++) mesh.setMatrixAt(i, zero);
  return mesh;
}
// F5-10: sem a curva de tons de filme do quadro (como toneMapped: false no WebGL antigo).
const glowMaterial = () => semTonsDeFilme(new MeshBasicNodeMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));

export function createTracers(scene) {
  const group = new THREE.Group();
  group.name = 'efeitos de tiro (F5-07)';
  scene.add(group);

  // ---- Conjuntos fixos ----
  // Rastro e faísca: um bastão fino de 1 m (eixo z de 0 a 1), esticado e virado a cada tiro.
  // Afina para trás (z = 0): o rastro fica fino perto do cano (não cobre a tela) e a faísca tem cauda.
  const stick = new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5);
  const sp = stick.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    if (sp.getZ(i) < 0.5) sp.setXY(i, sp.getX(i) * TRACER.TAIL_WIDTH, sp.getY(i) * TRACER.TAIL_WIDTH);
  }
  const tracerMesh = instanced(stick, glowMaterial(), TRACER.MAX);
  const sparkMesh = instanced(stick, glowMaterial(), SPARK.MAX);
  // Marca: um quadrado virado para fora da parede; miolo escuro por cima e anel que brilha somado.
  const quad = new THREE.PlaneGeometry(2, 2);
  const coreTex = markTexture(64, coreAlpha);
  const ringTex = markTexture(64, ringAlpha);
  const decalBase = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false };
  const coreMesh = instanced(quad, semTonsDeFilme(new MeshBasicNodeMaterial({ ...decalBase, color: 0xffffff, map: coreTex })), DECAL.MAX);
  const ringMesh = instanced(quad, semTonsDeFilme(new MeshBasicNodeMaterial({ ...decalBase, color: 0xffffff, map: ringTex, blending: THREE.AdditiveBlending })), DECAL.MAX);
  tracerMesh.name = 'rastros de tinta';
  sparkMesh.name = 'faíscas';
  coreMesh.name = 'marcas de impacto';
  ringMesh.name = 'anéis das marcas';
  coreMesh.renderOrder = 1;
  ringMesh.renderOrder = 2;
  sparkMesh.renderOrder = 3;
  tracerMesh.renderOrder = 3;
  group.add(coreMesh, ringMesh, sparkMesh, tracerMesh);

  const tracerColor = new THREE.Color(TRACER.COLOR);
  const sparkColor = new THREE.Color(SPARK.COLOR);
  const hotWhite = new THREE.Color(0xfff6e6);
  const ringColor = new THREE.Color(DECAL.RING_COLOR);
  const coreColor = new THREE.Color(DECAL.CORE_COLOR);
  const ownerScratch = new THREE.Color();
  const sparkScratch = new THREE.Color();
  let selfColorHex = null;
  let onTargetHit = null;

  // ---- Estado de cada lugar (criado uma vez) ----
  const slots = (n, make) => Array.from({ length: n }, make);
  const tracers = slots(TRACER.MAX, () => ({ live: false, age: 0, width: 0, start: new THREE.Vector3(), end: new THREE.Vector3() }));
  const sparks = slots(SPARK.MAX, () => ({ live: false, age: 0, p0: { x: 0, y: 0, z: 0 }, v: { x: 0, y: 0, z: 0 }, color: new THREE.Color(SPARK.COLOR), tinted: false, gain: 1 }));
  const decals = slots(DECAL.MAX, () => ({ used: false, age: 0, matrix: new THREE.Matrix4(), color: new THREE.Color(DECAL.RING_COLOR) }));
  const tracerRing = createRing(TRACER.MAX);
  const sparkRing = createRing(SPARK.MAX);
  const decalRing = createRing(DECAL.MAX);
  const velScratch = slots(Math.max(...Object.values(SPARK.PER_HIT)), () => ({ x: 0, y: 0, z: 0 }));
  let liveTracers = 0;
  let liveSparks = 0;
  let usedDecals = 0;
  let sparkScale = 1;
  let quality = 'alta';
  let reduced = false;
  let hold = null; // só para a captura automática (holdFx)
  let seed = 1;

  // Objetos de conta reaproveitados.
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const spin = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const pos = new THREE.Vector3();
  const dirV = new THREE.Vector3();
  const nV = new THREE.Vector3();
  const tmpP = { x: 0, y: 0, z: 0 };
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);

  /** Bastão de `a` até `b` com grossura `w`, no lugar `i` do conjunto. */
  function placeStick(mesh, i, a, b, w) {
    dirV.subVectors(b, a);
    const len = dirV.length();
    if (len < 1e-6 || w <= 0) {
      mesh.setMatrixAt(i, zero);
      return;
    }
    q.setFromUnitVectors(Z_AXIS, dirV.multiplyScalar(1 / len));
    s.set(w, w, len);
    m.compose(a, q, s);
    mesh.setMatrixAt(i, m);
  }

  function addTracer(start, end, weapon) {
    const i = ringTake(tracerRing);
    const t = tracers[i];
    if (!t.live) liveTracers++;
    t.live = true;
    t.age = 0;
    t.width = pick(TRACER.WIDTH, weapon);
    t.start.copy(start);
    t.end.copy(end);
  }

  const zipStart = new THREE.Vector3();

  function addSparks(point, dir, normal, weapon, ownerColor = null) {
    const n = sparkCountFor(pick(SPARK.PER_HIT, weapon), sparkScale);
    seed = (seed + 1) | 0;
    const made = sparkVelocities(dir, normal, n, { speed: SPARK.SPEED, speedJitter: SPARK.SPEED_JITTER, spread: SPARK.SPREAD }, seed, velScratch);
    const hasOwner = ownerColor !== null && ownerColor !== undefined;
    if (hasOwner) ownerScratch.set(ownerColor);
    for (let k = 0; k < made; k++) {
      const i = ringTake(sparkRing);
      const sp = sparks[i];
      if (!sp.live) liveSparks++;
      sp.live = true;
      sp.age = 0;
      sp.tinted = hasOwner;
      sp.color.copy(hasOwner ? ownerScratch : sparkColor);
      sp.gain = 0.78 + 0.22 * ((k * 37 + seed) % 11) / 10;
      Object.assign(sp.p0, point);
      Object.assign(sp.v, velScratch[k]);
    }
  }

  function addDecal(point, normal, box, weapon, ownerColor = null) {
    const radius = pick(DECAL.RADIUS, weapon);
    const mark = impactMark(point, normal, box, { radius, offset: DECAL.OFFSET });
    const i = ringTake(decalRing);
    const d = decals[i];
    if (!d.used) usedDecals++;
    d.used = true;
    d.age = 0;
    if (ownerColor !== null && ownerColor !== undefined) d.color.set(ownerColor);
    else d.color.copy(ringColor);
    nV.set(mark.normal.x, mark.normal.y, mark.normal.z);
    q.setFromUnitVectors(Z_AXIS, nV);
    // Giro aleatório em volta da normal: marcas vizinhas não ficam iguais.
    q.multiply(spin.setFromAxisAngle(Z_AXIS, ((seed * 2.399) % (Math.PI * 2))));
    pos.set(mark.pos.x, mark.pos.y, mark.pos.z);
    s.set(radius, radius, 1);
    d.matrix.compose(pos, q, s);
    coreMesh.setMatrixAt(i, d.matrix);
    ringMesh.setMatrixAt(i, d.matrix);
    coreMesh.setColorAt(i, coreColor);
    coreMesh.instanceMatrix.needsUpdate = true;
    coreMesh.instanceColor.needsUpdate = true;
    ringMesh.instanceMatrix.needsUpdate = true;
  }

  function applyLimits() {
    const low = quality === 'baixa' || reduced;
    sparkScale = low ? LOW.SPARK_SCALE : 1;
    for (const i of ringSetLimit(decalRing, low ? LOW.DECAL_MAX : DECAL.MAX)) {
      if (decals[i].used) usedDecals--;
      decals[i].used = false;
      coreMesh.setMatrixAt(i, zero);
      ringMesh.setMatrixAt(i, zero);
    }
    coreMesh.instanceMatrix.needsUpdate = true;
    ringMesh.instanceMatrix.needsUpdate = true;
  }

  const muzzle = new THREE.Vector3();
  const hitPoint = new THREE.Vector3();

  const api = {
    group,
    /**
     * Um tiro: rastro do cano até `point`; com `impact` (o evento do tiro, ou { hit, normal, box }),
     * faíscas onde acertou algo (parede ou alvo) e marca de impacto na parede.
     * @param {{x,y,z}} origin olho de quem atirou
     * @param {{x,y,z}} dir direção do tiro
     * @param {{x,y,z}} point onde bateu (ou o fim do alcance)
     * @param {string} [weapon]
     * @param {{ hit?: 'box'|'target'|'none', normal?: {x,y,z}|null, box?: object|null }} [impact]
     */
    add(origin, dir, point, weapon = 'rifle', impact = null, ownerColor = null) {
      // Direita no plano, a partir da direção do tiro.
      const h = Math.hypot(dir.x, dir.z) || 1;
      muzzle.set(origin.x + (-dir.z / h) * TRACER.MUZZLE_RIGHT, origin.y - TRACER.MUZZLE_DOWN, origin.z + (dir.x / h) * TRACER.MUZZLE_RIGHT);
      hitPoint.set(point.x, point.y, point.z);
      // O rastro começa um pouco à frente do cano (até a metade do caminho, em tiro muito perto).
      dirV.subVectors(hitPoint, muzzle);
      const len = dirV.length();
      if (len > 1e-6) muzzle.addScaledVector(dirV, Math.min(TRACER.START_GAP, len / 2) / len);
      addTracer(muzzle, hitPoint, weapon);
      const kind = impact?.hit ?? 'none';
      if (kind === 'none') return;
      const resolvedColor = ownerColor ?? impact?.color ?? selfColorHex;
      const normal = impact.normal ?? (impact.box ? boxHitNormal(point, dir, impact.box) : { x: -dir.x, y: -dir.y, z: -dir.z });
      addSparks(point, dir, normal, weapon, resolvedColor);
      if (kind === 'box') addDecal(point, normal, impact.box ?? null, weapon, resolvedColor);
      else if (kind === 'target' && onTargetHit) onTargetHit(point, normal, resolvedColor ?? DECAL.RING_COLOR, impact?.part === 'head');
    },
    /**
     * Tiro de outro jogador que me acertou (sala online, F5-07): rastro de onde ele está até perto do
     * meu olho. Sai da mensagem de dano que já chega do servidor (sem mensagem nova de rede).
     * @param {{x,y,z}|null} from olho de quem atirou (null: não está na lista; usa a direção)
     * @param {{x,y,z}} eye meu olho
     * @param {{x,y,z}} dir direção do tiro (de quem atirou para mim)
     */
    incoming(from, eye, dir, weapon = 'rifle') {
      const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
      const ux = dir.x / len;
      const uy = dir.y / len;
      const uz = dir.z / len;
      hitPoint.set(eye.x - ux * TRACER.INCOMING_STOP, eye.y - uy * TRACER.INCOMING_STOP, eye.z - uz * TRACER.INCOMING_STOP);
      if (from) muzzle.set(from.x, from.y, from.z);
      else muzzle.set(eye.x - ux * TRACER.INCOMING_FALLBACK_DIST, eye.y - uy * TRACER.INCOMING_FALLBACK_DIST, eye.z - uz * TRACER.INCOMING_FALLBACK_DIST);
      addTracer(muzzle, hitPoint, weapon);
    },
    /** Avança os efeitos (some aos poucos). Chamar a cada quadro. Não cria nada. */
    update(frameDt) {
      const dt = Math.max(0, frameDt);
      const flashScale = reduced ? 0.62 : 1;
      if (liveTracers > 0) {
        const zipFrac = TRACER.ZIP_FRACTION ?? 0;
        for (let i = 0; i < tracers.length; i++) {
          const t = tracers[i];
          if (!t.live) continue;
          t.age += dt;
          const f = fadeAt(t.age, TRACER.LIFE, hold);
          if (f <= 0) {
            t.live = false;
            liveTracers--;
            tracerMesh.setMatrixAt(i, zero);
            continue;
          }
          // A cauda desliza em direção ao ponto de impacto enquanto o rastro afina e some.
          zipStart.lerpVectors(t.start, t.end, (1 - f) * zipFrac);
          placeStick(tracerMesh, i, zipStart, t.end, t.width * (0.28 + 0.72 * f));
          s.set(tracerColor.r, tracerColor.g, tracerColor.b).multiplyScalar(TRACER.BRIGHTNESS * flashScale * f);
          tracerMesh.instanceColor.setXYZ(i, s.x, s.y, s.z);
        }
        tracerMesh.instanceMatrix.needsUpdate = true;
        tracerMesh.instanceColor.needsUpdate = true;
      }
      tracerMesh.visible = liveTracers > 0;
      if (liveSparks > 0) {
        for (let i = 0; i < sparks.length; i++) {
          const sp = sparks[i];
          if (!sp.live) continue;
          sp.age += dt;
          const f = fadeAt(sp.age, SPARK.LIFE, hold);
          if (f <= 0) {
            sp.live = false;
            liveSparks--;
            sparkMesh.setMatrixAt(i, zero);
            continue;
          }
          const age = hold === null ? sp.age : Math.min(sp.age, SPARK.LIFE * hold);
          sparkPosition(sp.p0, sp.v, age, SPARK.GRAVITY, tmpP);
          pos.set(tmpP.x, tmpP.y, tmpP.z);
          sparkPosition(sp.p0, sp.v, Math.max(0, age - SPARK.STREAK_TIME), SPARK.GRAVITY, tmpP);
          muzzle.set(tmpP.x, tmpP.y, tmpP.z);
          placeStick(sparkMesh, i, muzzle, pos, SPARK.WIDTH * (0.45 + 0.55 * f));
          // Faísca com cor do dono nasce quente (miolo branco-âmbar) e esfria na cor neon do dono.
          sparkScratch.copy(sp.color);
          if (sp.tinted) sparkScratch.lerp(hotWhite, 0.35 * f);
          const lum = SPARK.BRIGHTNESS * flashScale * sp.gain * f;
          sparkMesh.instanceColor.setXYZ(i, sparkScratch.r * lum, sparkScratch.g * lum, sparkScratch.b * lum);
        }
        sparkMesh.instanceMatrix.needsUpdate = true;
        sparkMesh.instanceColor.needsUpdate = true;
      }
      sparkMesh.visible = liveSparks > 0;
      // Anel das marcas: do quente ao resto fraco na cor do dono do tiro (só as que ainda esfriam mudam).
      let changed = false;
      const ringHot = reduced ? Math.min(DECAL.RING_HOT, 0.72) : DECAL.RING_HOT;
      for (let i = 0; i < decals.length; i++) {
        const d = decals[i];
        if (!d.used) continue;
        if (d.age > DECAL.RING_COOL_TIME && hold === null) continue;
        d.age += dt;
        const f = fadeAt(d.age, DECAL.RING_COOL_TIME, hold);
        const b = DECAL.RING_REST + (ringHot - DECAL.RING_REST) * f;
        ringMesh.instanceColor.setXYZ(i, d.color.r * b, d.color.g * b, d.color.b * b);
        changed = true;
      }
      if (changed) ringMesh.instanceColor.needsUpdate = true;
      coreMesh.visible = ringMesh.visible = usedDecals > 0;
    },
    /** Rastros e faíscas na tela agora (somem sozinhos; as marcas na parede não contam). */
    get count() {
      return liveTracers + liveSparks;
    },
    get tracerCount() {
      return liveTracers;
    },
    get sparkCount() {
      return liveSparks;
    },
    /** Marcas de impacto no mapa agora. */
    get decalCount() {
      return usedDecals;
    },
    /** Limites de agora: rastros, faíscas, marcas (a qualidade baixa usa menos marcas). */
    get limits() {
      return { tracers: tracerRing.limit, sparks: sparkRing.limit, decals: decalRing.limit, sparkScale };
    },
    /** Cor do jogador local para faíscas e anéis de impacto (null = cor neutra da paleta). */
    setSelfColor(hex) {
      selfColorHex = hex ?? null;
    },
    /** Gancho chamado quando um tiro acerta um jogador ou alvo (marca de impacto no alvo). */
    setTargetHitHandler(fn) {
      onTargetHit = typeof fn === 'function' ? fn : null;
    },
    /** Qualidade gráfica ('baixa' solta menos faíscas e guarda menos marcas). Não cria nada. */
    setQuality(qv) {
      quality = qv;
      applyLimits();
    },
    /** Opção ?reduzir-efeitos=1: igual à qualidade baixa para as faíscas e as marcas. */
    setReduced(on) {
      reduced = !!on;
      applyLimits();
    },
    /**
     * Só para a captura automática: com `f` (0 a 1) cada efeito fica parado nessa parte da vida
     * (rastro e faíscas não somem, anel fica quente); `null` solta.
     */
    holdFx(f) {
      hold = f === null ? null : Math.max(0, Math.min(1, f));
    },
    /**
     * Prepara o desenho dos efeitos antes do jogo começar (o navegador monta os programas de desenho
     * agora, e não no primeiro tiro) e manda as imagens das marcas para a placa de vídeo. Não deixa
     * nada aparecendo.
     */
    warmup(renderer, camera) {
      const vis = group.children.map((c) => c.visible);
      for (const c of group.children) c.visible = true;
      renderer.compile(scene, camera);
      renderer.initTexture?.(coreTex);
      renderer.initTexture?.(ringTex);
      group.children.forEach((c, k) => (c.visible = vis[k]));
    },
  };
  // Começa ligado (todas as cópias com tamanho zero, nada aparece): o desenho de preparo do jogo, ao
  // abrir, já manda as formas e as imagens das marcas para a placa de vídeo. O primeiro update()
  // desliga os conjuntos sem efeito vivo.
  return api;
}
