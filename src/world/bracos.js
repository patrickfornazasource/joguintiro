// Braços em primeira pessoa (public/models/bracos.glb, gerado por scripts/art/build_bracos.py).
// Um par de braços com esqueleto serve as 4 armas: a mão encaixa no ponto de pegada da arma
// (nós LeftArmPivot / RightArmPivot do .glb da arma) e o cotovelo sai por IK de 2 ossos, a partir de
// um ombro fora da tela, para fora e para baixo. Os dedos fecham por arma (pegada, gatilho, guarda-mão).
// Só imagem: não muda o tiro. Nada é alocado por quadro.
import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { lights, uniform, normalViewGeometry, positionViewDirection, dot, pow, float, clamp } from 'three/tsl';
import { VIEWMODEL } from '../config/camera.js';
import { RELOGIO } from '../config/relogio.js';
import { createRelogio } from './relogio.js';

const SIDES = Object.freeze({ left: 'E_', right: 'D_' });
const FINGERS = Object.freeze(['Indicador', 'Medio', 'Anelar', 'Minimo', 'Polegar']);

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _qd = new THREE.Quaternion();
const _m1 = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _scl = new THREE.Vector3();
const _X = new THREE.Vector3(1, 0, 0);

const COPY_KEYS = ['name', 'color', 'map', 'normalMap', 'normalScale', 'roughness', 'roughnessMap', 'metalness', 'metalnessMap', 'aoMap', 'aoMapIntensity', 'vertexColors', 'side', 'transparent', 'opacity', 'envMapIntensity'];

/**
 * Material do braço com luzes escolhidas: copia o PBR do .glb e liga só `armLights` (as luzes que
 * espelham a cena), sem o contorno e o rebote extras que o viewmodel usa na arma. `rim` põe um brilho
 * de borda fraco (mais forte onde a superfície fica de lado para a câmera): a luva preta mostra a
 * forma contra o fundo escuro sem virar silhueta.
 */
function armMaterial(src, armLights, rim = null) {
  const params = {};
  for (const k of COPY_KEYS) if (src[k] !== undefined) params[k] = src[k];
  const m = new MeshStandardNodeMaterial(params);
  if (armLights) m.lightsNode = lights(armLights);
  if (rim && rim.strength > 0) {
    // Força e potência como uniformes: dá para ajustar ao vivo (m.userData.borda) sem recompilar.
    const strength = uniform(rim.strength);
    const power = uniform(rim.power);
    const ndv = clamp(dot(normalViewGeometry, positionViewDirection), 0, 1);
    m.emissiveNode = rim.color.mul(pow(float(1).sub(ndv), power).mul(strength));
    m.userData.borda = { strength, power, color: rim.color };
  }
  return m;
}

/** Base ortonormal (a, b, a×b) como matriz de rotação; b é ortogonalizado contra a. */
function basis(a, b, out) {
  _v3.copy(b).addScaledVector(a, -b.dot(a));
  if (_v3.lengthSq() < 1e-10) _v3.set(0, 1, 0).addScaledVector(a, -a.y);
  _v3.normalize();
  _v2.crossVectors(a, _v3);
  return out.makeBasis(a, _v3, _v2);
}

/**
 * Cotovelo de uma cadeia de 2 ossos (ombro S, pulso W, comprimentos L1 e L2), do lado do vetor `pole`.
 * Devolve false se o pulso está longe demais (o chamador aproxima o ombro).
 */
export function solveElbow(S, W, L1, L2, pole, outE) {
  _v1.subVectors(W, S);
  const d = Math.max(1e-6, _v1.length());
  _v1.divideScalar(d);
  const dd = Math.min(d, (L1 + L2) * 0.9995);
  const a = (L1 * L1 - L2 * L2 + dd * dd) / (2 * dd);
  const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  _pole.copy(pole).addScaledVector(_v1, -pole.dot(_v1));
  if (_pole.lengthSq() < 1e-10) _pole.set(0, -1, 0);
  _pole.normalize();
  outE.copy(S).addScaledVector(_v1, a).addScaledVector(_pole, h);
  return d <= (L1 + L2) * 0.9995;
}

export function createBracos(cfg = VIEWMODEL) {
  const bc = cfg.BRACOS ?? VIEWMODEL.BRACOS;
  const root = new THREE.Group();
  root.name = 'bracos';
  root.visible = false;
  const arms = {};
  let ready = false;
  // Cor do brilho de borda: neutra, puxada um pouco para a cor do céu da zona (segue o neon da cena).
  const borda = bc.BORDA ?? null;
  const rimColor = uniform(new THREE.Color(...(borda ? borda.COR : [0, 0, 0])));
  const rimNeutral = new THREE.Color(...(borda ? borda.COR : [0, 0, 0]));
  let rimSky = null;
  // Relógio tático no pulso (velocímetro): peça separada presa ao osso do antebraço (relogio.js).
  const relogio = createRelogio(RELOGIO);

  function setupSide(scene, key) {
    const P = SIDES[key];
    const bone = (n) => scene.getObjectByName(P + n);
    const upper = bone('Braco');
    const fore = bone('Antebraco');
    const hand = bone('Mao');
    if (!upper || !fore || !hand) return null;
    const fingers = {};
    for (const f of FINGERS) {
      const bones = [1, 2, 3].map((i) => bone(f + i)).filter(Boolean);
      fingers[f] = bones.map((b) => ({ bone: b, bind: b.quaternion.clone() }));
    }
    const S0 = upper.getWorldPosition(new THREE.Vector3());
    const E0 = fore.getWorldPosition(new THREE.Vector3());
    const W0 = hand.getWorldPosition(new THREE.Vector3());
    const sign = key === 'left' ? 1 : -1;
    const arm = {
      key,
      upper,
      fore,
      hand,
      fingers,
      L1: S0.distanceTo(E0),
      L2: E0.distanceTo(W0),
      bindUpperQ: upper.getWorldQuaternion(new THREE.Quaternion()),
      bindForeQ: fore.getWorldQuaternion(new THREE.Quaternion()),
      bindHandQ: hand.getWorldQuaternion(new THREE.Quaternion()),
      bindUpperDir: new THREE.Vector3().subVectors(E0, S0).normalize(),
      bindForeDir: new THREE.Vector3().subVectors(W0, E0).normalize(),
      // Na pose de ligação o cotovelo aponta para fora e para baixo; o dorso da mão para cima (+Y).
      bindPole: new THREE.Vector3(-0.6 * sign, -0.8, 0).normalize(),
      bindBack: new THREE.Vector3(0, 1, 0),
      // Centro da palma no espaço do osso da mão (a pegada encaixa a palma, não o pulso).
      palmLocal: new THREE.Vector3(),
      S: new THREE.Vector3(),
      E: new THREE.Vector3(),
      W: new THREE.Vector3(),
      handQ: new THREE.Quaternion(),
      tmpQ: new THREE.Quaternion(),
    };
    _v1.set(0, -0.016, -0.058).add(W0);
    hand.worldToLocal(arm.palmLocal.copy(_v1));
    for (const o of [upper, fore, hand]) o.matrixAutoUpdate = true;
    return arm;
  }

  /** Coloca o osso `b` com orientação de mundo `q` (o pai já está atualizado). */
  function setWorldQuat(b, q) {
    b.parent.getWorldQuaternion(_q1);
    b.quaternion.copy(_q1.invert().multiply(q));
    b.updateMatrixWorld(true);
  }

  function setWorldPos(b, p) {
    _m1.copy(b.parent.matrixWorld).invert();
    b.position.copy(p).applyMatrix4(_m1);
  }

  /**
   * Resolve um braço: ombro `S` (espaço da câmera da arma), alvo da palma com orientação `targetQ`
   * (relativa à pose de ligação da mão), vetor do cotovelo `pole` e dedos `curl`.
   */
  function solveArm(arm, S, palmPos, targetQ, pole, curl) {
    // Orientação final da mão e pulso que leva a palma ao alvo.
    arm.handQ.copy(targetQ).multiply(arm.bindHandQ);
    _v2.copy(arm.palmLocal).applyQuaternion(arm.handQ);
    arm.W.copy(palmPos).sub(_v2);
    // Ombro escorrega na direção do pulso se o braço não alcança (fica fora da tela).
    arm.S.copy(S);
    const reach = (arm.L1 + arm.L2) * 0.985;
    const dist = arm.S.distanceTo(arm.W);
    if (dist > reach) {
      _v1.subVectors(arm.S, arm.W).multiplyScalar(reach / dist);
      arm.S.copy(arm.W).add(_v1);
    }
    solveElbow(arm.S, arm.W, arm.L1, arm.L2, pole, arm.E);

    // Braço: eixo do osso no cotovelo, cotovelo virado para o pole.
    _v1.subVectors(arm.E, arm.S).normalize();
    basis(arm.bindUpperDir, arm.bindPole, _m1);
    basis(_v1, pole, _m2);
    _qd.setFromRotationMatrix(_m2.multiply(_m1.transpose()));
    arm.tmpQ.copy(_qd).multiply(arm.bindUpperQ);
    setWorldPos(arm.upper, arm.S);
    setWorldQuat(arm.upper, arm.tmpQ);

    // Antebraço: torção dividida entre o cotovelo e a mão (o dorso da mão manda mais).
    _v1.subVectors(arm.W, arm.E).normalize();
    _v2.copy(arm.bindBack).applyQuaternion(targetQ); // dorso da mão no alvo
    _v3.copy(arm.bindBack).applyQuaternion(_qd); // dorso que o braço levaria
    _v2.multiplyScalar(bc.TWIST_HAND).addScaledVector(_v3, 1 - bc.TWIST_HAND);
    basis(arm.bindForeDir, arm.bindBack, _m1);
    const fwd = _pos.copy(_v1);
    _scl.copy(_v2);
    basis(fwd, _scl, _m2);
    _q2.setFromRotationMatrix(_m2.multiply(_m1.transpose()));
    arm.tmpQ.copy(_q2).multiply(arm.bindForeQ);
    setWorldQuat(arm.fore, arm.tmpQ);

    // Mão.
    setWorldQuat(arm.hand, arm.handQ);

    // Dedos: fecha cada falange no eixo X local (para a palma).
    for (let fi = 0; fi < FINGERS.length; fi++) {
      const name = FINGERS[fi];
      const bones = arm.fingers[name];
      const c = curl?.[name];
      for (let i = 0; i < bones.length; i++) {
        const fb = bones[i];
        const ang = c ? (c[i] ?? 0) : 0;
        fb.bone.quaternion.copy(fb.bind);
        if (name !== 'Polegar' && i === 0 && c && c[3]) {
          // Afastar os dedos (mão aberta): gira a primeira falange para o lado, no plano da palma.
          fb.bone.quaternion.multiply(_q1.setFromAxisAngle(_v1.set(0, 0, 1), c[3] * (arm.key === 'left' ? -1 : 1)));
        }
        if (ang) fb.bone.quaternion.multiply(_q1.setFromAxisAngle(_X, -ang));
        if (name === 'Polegar' && i === 0 && c && c[3]) {
          // Oposição do polegar (gira para baixo da palma).
          fb.bone.quaternion.multiply(_q1.setFromAxisAngle(_v1.set(0, 1, 0), c[3] * (arm.key === 'left' ? -1 : 1)));
        }
      }
    }
  }

  // Orientação de cada pegada (direção dos dedos e do dorso da mão no espaço do ponto de pegada), calculada uma vez.
  const gripQuats = new Map();
  function gripQuat(g) {
    let q = gripQuats.get(g);
    if (q) return q;
    const f = new THREE.Vector3(...g.DEDOS).normalize();
    const back = new THREE.Vector3(...g.DORSO);
    back.addScaledVector(f, -back.dot(f)).normalize();
    const z = f.clone().negate();
    const x = new THREE.Vector3().crossVectors(back, z);
    q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, back, z));
    gripQuats.set(g, q);
    return q;
  }

  /** Prende o relógio ao antebraço do lado escolhido, com as mesmas luzes e o mesmo brilho de borda do braço. */
  function attachRelogio(gltfScene, armLights) {
    const arm = arms[RELOGIO.LADO];
    if (!arm) return;
    let mesh = null;
    gltfScene.traverse((o) => {
      if (!mesh && o.isSkinnedMesh && o.skeleton.bones.includes(arm.fore)) mesh = o;
    });
    if (!mesh) return;
    // Onde o ombro fica na malha (o .glb desloca cada braço para o lado).
    const bi = mesh.skeleton.bones.indexOf(arm.upper);
    const armOffsetX = bi >= 0 ? new THREE.Vector3().setFromMatrixPosition(_m1.copy(mesh.skeleton.boneInverses[bi]).invert()).x : 0;
    const makeMaterial = (params, rimK) => {
      const m = new MeshStandardNodeMaterial(params);
      if (armLights) m.lightsNode = lights(armLights);
      const k = borda ? borda.FORCA * rimK : 0;
      if (k > 0) {
        const ndv = clamp(dot(normalViewGeometry, positionViewDirection), 0, 1);
        m.emissiveNode = rimColor.mul(pow(float(1).sub(ndv), borda.POTENCIA).mul(k));
      }
      return m;
    };
    relogio.attach({ mesh, bone: arm.fore, armOffsetX, makeMaterial });
  }

  const _palm = new THREE.Vector3();
  const _gq = new THREE.Quaternion();
  const _pq = new THREE.Quaternion();
  const _S = new THREE.Vector3();
  const _poleV = new THREE.Vector3();

  return {
    root,
    get ready() {
      return ready;
    },
    /** Relógio tático do pulso (relogio.js). */
    relogio,
    /** Encaixa o .glb carregado (cena do GLTFLoader) e troca o neon pelo material compartilhado. */
    attach(gltfScene, ledMat, armLights = null) {
      const converted = new Map();
      gltfScene.traverse((o) => {
        if (o.isMesh) {
          o.frustumCulled = false;
          const mn = o.material?.name ?? '';
          if (mn.includes('CyberArmLED') && ledMat) o.material = ledMat;
          else if (o.material) {
            let m = converted.get(o.material);
            if (!m) {
              for (const t of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) {
                const tex = o.material[t];
                if (tex) {
                  tex.anisotropy = 8;
                  tex.needsUpdate = true;
                }
              }
              const mc = bc.MATERIAIS?.[mn] ?? null;
              const rimK = borda ? borda.FORCA * (mc?.BORDA ?? 1) : 0;
              m = armMaterial(o.material, armLights, rimK > 0 ? { color: rimColor, strength: rimK, power: borda.POTENCIA } : null);
              m.envMapIntensity = mc?.ENV ?? bc.ENV_INTENSITY;
              // Luva: couro preto (albedo ~0,03) com rugosidade de couro usado, que pega o reflexo do neon.
              if (mn === 'BracoLuva') {
                m.color.setScalar(bc.LUVA_COR);
                m.roughness = bc.LUVA_ROUGHNESS;
              }
              converted.set(o.material, m);
              o.material.dispose();
            }
            o.material = m;
          }
        }
      });
      rimSky = armLights?.find((l) => l.isHemisphereLight) ?? null;
      root.add(gltfScene);
      root.updateMatrixWorld(true);
      arms.left = setupSide(gltfScene, 'left');
      arms.right = setupSide(gltfScene, 'right');
      ready = !!(arms.left && arms.right);
      if (ready) attachRelogio(gltfScene, armLights);
      return ready;
    },
    /**
     * Atualiza os dois braços a partir dos pontos de pegada da arma visível.
     * `rig` = { left, right } (nós LeftArmPivot/RightArmPivot já com a matriz de mundo do quadro),
     * `weaponId` escolhe a pegada; `holder` é o grupo da arma (o ombro acompanha um pouco o balanço).
     */
    update(rig, weaponId, holder, overrides = null, base = null) {
      if (!ready || !rig) {
        root.visible = false;
        return;
      }
      root.visible = true;
      if (borda && rimSky) rimColor.value.copy(rimNeutral).lerp(rimSky.color, borda.TINGE);
      const grips = bc.GRIP[weaponId] ?? bc.GRIP.rifle;
      for (const key of ['left', 'right']) {
        const arm = arms[key];
        const pivot = rig[key];
        const g = grips[key];
        if (!arm || !pivot || !g) continue;
        pivot.matrixWorld.decompose(_palm, _pq, _scl);
        _v1.set(g.POS[0], g.POS[1], g.POS[2]).applyQuaternion(_pq);
        _palm.add(_v1);
        _gq.copy(gripQuat(g)).premultiply(_pq);
        const sh = key === 'left' ? bc.SHOULDER_L : bc.SHOULDER_R;
        _S.set(sh[0], sh[1], sh[2]);
        if (holder) {
          const bx = base ? base.x : cfg.POS_X;
          const by = base ? base.y : cfg.POS_Y;
          const bz = base ? base.z : cfg.POS_Z;
          _S.addScaledVector(_v1.set(holder.position.x - bx, holder.position.y - by, holder.position.z - bz), bc.SHOULDER_FOLLOW);
        }
        const pl = key === 'left' ? bc.POLE_L : bc.POLE_R;
        _poleV.set(pl[0], pl[1], pl[2]);
        const ov = overrides?.[key];
        if (ov && ov.weight > 0) {
          _palm.lerp(ov.pos, ov.weight);
          _gq.slerp(ov.quat, ov.weight);
          if (ov.pole) _poleV.lerp(ov.pole, ov.weight);
          // Ombro do movimento (parede/deslize): o braço entra pela borda daquele lado.
          if (ov.shoulder && ov.shoulder.lengthSq() > 0) _S.lerp(ov.shoulder, ov.weight);
          // Arco no caminho entre a arma e o alvo: a mão passa por fora e por baixo da arma.
          if (ov.arc) _palm.y -= ov.arc;
        }
        solveArm(arm, _S, _palm, _gq, _poleV, ov && ov.weight > 0.5 && ov.curl ? ov.curl : g.CURL);
      }
    },
    /** Posição atual da palma de um lado (depuração e testes). */
    palmWorld(key, out = new THREE.Vector3()) {
      const arm = arms[key];
      if (!arm) return out.set(0, 0, 0);
      return arm.hand.localToWorld(out.copy(arm.palmLocal));
    },
  };
}
