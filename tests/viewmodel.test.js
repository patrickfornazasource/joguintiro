import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VIEWMODEL } from '../src/config/camera.js';
import { WEAPON_SLOTS } from '../shared/combat/weapons.js';
import { recoilAmount, glowForCharge, recoilKind, bobOffset, createViewmodel } from '../src/world/viewmodel.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);

test('coice: 0 antes do tiro, sobe até 1 no pico, volta a 0 no fim', () => {
  const T = 0.2;
  const peak = VIEWMODEL.RECOIL_PEAK;
  assert.equal(recoilAmount(-0.01, T), 0);
  assert.equal(recoilAmount(0, T), 0);
  near(recoilAmount(T * peak * 0.5, T), 0.5);
  near(recoilAmount(T * peak, T), 1);
  const mid = recoilAmount(T * (peak + (1 - peak) / 2), T);
  assert.ok(mid > 0 && mid < 1, 'na volta fica entre 0 e 1');
  assert.ok(recoilAmount(T * 0.9, T) < mid, 'vai diminuindo na volta');
  assert.equal(recoilAmount(T, T), 0);
  assert.equal(recoilAmount(1, T), 0);
});

test('coice: mais forte no Spray e na Lata do que no Rifle', () => {
  const R = VIEWMODEL.RECOIL;
  assert.ok(R.spray.BACK > R.rifle.BACK && R.spray.LIFT > R.rifle.LIFT);
  assert.ok(R.can.BACK > R.rifle.BACK && R.can.LIFT > R.rifle.LIFT);
});

test('coice: segue os eventos de disparo do jogo', () => {
  assert.equal(recoilKind({ type: 'shot', weapon: 'rifle' }), 'rifle');
  assert.equal(recoilKind({ type: 'shot', weapon: 'spray' }), 'spray');
  assert.equal(recoilKind({ type: 'shot', weapon: 'sniper' }), 'sniper');
  assert.equal(recoilKind({ type: 'canThrow', weapon: 'can' }), 'can');
  assert.equal(recoilKind({ type: 'discharge' }), 'discharge');
  assert.equal(recoilKind({ type: 'dryFire', weapon: 'rifle' }), null, 'sem Carga não tem coice');
  assert.equal(recoilKind({ type: 'explosion', weapon: 'can' }), null, 'a explosão longe não mexe a arma');
  assert.equal(recoilKind({ type: 'sniperCancel', weapon: 'sniper' }), null);
});

test('brilho: apagado com Carga 0, forte com Carga cheia, proporcional no meio', () => {
  const max = 100;
  assert.equal(glowForCharge(0, max), VIEWMODEL.GLOW_MIN);
  assert.equal(VIEWMODEL.GLOW_MIN, 0);
  assert.equal(glowForCharge(max, max), VIEWMODEL.GLOW_MAX);
  near(glowForCharge(50, max), (VIEWMODEL.GLOW_MIN + VIEWMODEL.GLOW_MAX) / 2);
  assert.equal(glowForCharge(150, max), VIEWMODEL.GLOW_MAX, 'não passa do máximo');
  assert.equal(glowForCharge(-5, max), VIEWMODEL.GLOW_MIN);
});

test('balanço: parado não mexe; andando fica pequeno', () => {
  const still = bobOffset(1.2, 0);
  near(still.x, 0);
  near(still.y, 0);
  for (let ph = 0; ph < 7; ph += 0.3) {
    const b = bobOffset(ph, 1);
    assert.ok(Math.abs(b.x) <= VIEWMODEL.BOB_X + 1e-12);
    assert.ok(b.y <= 0 && b.y >= -VIEWMODEL.BOB_Y - 1e-12);
  }
  assert.ok(VIEWMODEL.BOB_Y <= 0.03 && VIEWMODEL.BOB_X <= 0.03, 'balanço leve, sem enjoar');
});

test('modelo: um por arma e só o da arma equipada aparece', () => {
  const vm = createViewmodel();
  for (const id of WEAPON_SLOTS) {
    assert.ok(vm.models[id], `falta o modelo de ${id}`);
  }
  for (const id of ['rifle', 'spray', 'can', 'sniper', 'rifle']) {
    vm.update({ weaponId: id, dt: 1 / 60 });
    assert.equal(vm.current, id);
    for (const [other, m] of Object.entries(vm.models)) assert.equal(m.visible, other === id, `${other} com ${id} na mão`);
  }
});

test('modelo: brilho do neon e coice acompanham a Carga e o tiro', () => {
  const vm = createViewmodel();
  vm.update({ weaponId: 'spray', charge: 0, chargeMax: 100, dt: 1 / 60 });
  const neonOf = (id) => {
    let mat = null;
    vm.models[id].traverse((o) => { if (o.material?.emissiveIntensity !== undefined && o.material.color.getHex() !== 0x26262e) mat = o.material; });
    return mat;
  };
  assert.equal(neonOf('spray').emissiveIntensity, VIEWMODEL.GLOW_MIN);
  vm.update({ weaponId: 'spray', charge: 100, chargeMax: 100, dt: 1 / 60 });
  assert.equal(neonOf('spray').emissiveIntensity, VIEWMODEL.GLOW_MAX);

  const rest = vm.scene.children.find((c) => c.type === 'Group').position.z;
  vm.onEvent({ type: 'shot', weapon: 'spray' });
  vm.update({ weaponId: 'spray', dt: 0 });
  vm.update({ weaponId: 'spray', dt: VIEWMODEL.RECOIL.spray.TIME * VIEWMODEL.RECOIL_PEAK });
  assert.ok(vm.recoil > 0.99, 'no pico do coice');
  vm.update({ weaponId: 'spray', dt: 0 });
  const holder = vm.scene.children.find((c) => c.type === 'Group');
  assert.ok(holder.position.z > rest + VIEWMODEL.RECOIL.spray.BACK * 0.9, 'a arma recuou');
  vm.update({ weaponId: 'spray', dt: VIEWMODEL.RECOIL.spray.TIME });
  vm.update({ weaponId: 'spray', dt: 0 });
  near(holder.position.z, rest);
});

test('posição: a arma fica no canto inferior direito, longe da mira', () => {
  assert.ok(VIEWMODEL.POS_X > 0.15, 'à direita');
  assert.ok(VIEWMODEL.POS_Y < -0.15, 'abaixo');
  assert.ok(VIEWMODEL.POS_Z < 0, 'na frente do olho');
});
