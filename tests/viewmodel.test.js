import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VIEWMODEL } from '../src/config/camera.js';
import { WEAPON_SLOTS } from '../shared/combat/weapons.js';
import { resolveReduceFx } from '../src/player/localPlayer.js';
import { recoilAmount, handPulseAmount, switchPose, glowForCharge, recoilKind, bobOffset, createViewmodel } from '../src/world/viewmodel.js';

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

test('modelo: um por arma e só o da arma equipada aparece após a troca', () => {
  const vm = createViewmodel();
  for (const id of WEAPON_SLOTS) {
    assert.ok(vm.models[id], `falta o modelo de ${id}`);
  }
  for (const id of ['rifle', 'spray', 'can', 'sniper', 'rifle']) {
    vm.update({ weaponId: id, dt: 1 / 60 });
    assert.equal(vm.current, id);
    if (vm.switching) vm.update({ weaponId: id, dt: VIEWMODEL.SWITCH.TIME });
    assert.equal(vm.switching, false);
    assert.equal(vm.shown, id);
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

test('troca de arma: tira a antiga, troca no ponto baixo e põe a nova em ~0,25 s', () => {
  near(VIEWMODEL.SWITCH.TIME, 0.25, 0.02);
  const idle = switchPose(0);
  near(idle.y, 0);
  const stow = switchPose(VIEWMODEL.SWITCH.STOW_RATIO * 0.5);
  assert.equal(stow.phase, 'stow');
  assert.ok(stow.y < 0, 'desce ao tirar');
  const draw = switchPose(VIEWMODEL.SWITCH.STOW_RATIO + 0.1);
  assert.equal(draw.phase, 'draw');
  assert.ok(draw.y < 0, 'sobe vindo de baixo ao pôr');
  near(switchPose(1).y, 0);

  const vm = createViewmodel();
  const holder = vm.scene.children.find((c) => c.type === 'Group');
  vm.update({ weaponId: 'rifle', dt: 1 / 60 });
  assert.equal(vm.switching, false);
  const restY = holder.position.y;

  // Começa troca para o Spray: na primeira parte ainda mostra o Rifle descendo
  vm.update({ weaponId: 'spray', dt: VIEWMODEL.SWITCH.TIME * 0.2 });
  assert.equal(vm.switching, true);
  assert.equal(vm.current, 'spray');
  assert.equal(vm.shown, 'rifle');
  assert.ok(holder.position.y < restY - 0.02, 'arma antiga abaixando');

  // Passou do ponto baixo: troca o modelo para o Spray subindo
  vm.update({ weaponId: 'spray', dt: VIEWMODEL.SWITCH.TIME * 0.35 });
  assert.equal(vm.shown, 'spray');
  assert.equal(vm.models.spray.visible, true);
  assert.equal(vm.models.rifle.visible, false);
  assert.ok(holder.position.y < restY - 0.01, 'arma nova ainda subindo');

  // Termina os 0,25 s: volta ao repouso
  vm.update({ weaponId: 'spray', dt: VIEWMODEL.SWITCH.TIME * 0.5 });
  assert.equal(vm.switching, false);
  near(holder.position.y, restY, 1e-6);
});

test('deslize, pulo e inércia ao mirar movem a arma de leve e ?reduzir=1 zera tudo', () => {
  assert.equal(resolveReduceFx('?reduzir=1', null), true);
  assert.equal(resolveReduceFx('?reduzir=0', null), false);

  const vm = createViewmodel();
  const holder = vm.scene.children.find((c) => c.type === 'Group');
  vm.update({ weaponId: 'rifle', dt: 1 / 60 });
  const restX = holder.position.x;
  const restY = holder.position.y;

  // Deslize: inclina e abaixa de leve
  for (let i = 0; i < 20; i++) vm.update({ weaponId: 'rifle', state: 'slide', speed: 14, dt: 1 / 60 });
  assert.ok(holder.rotation.z > 0.08, 'inclinação leve no deslize');
  assert.ok(holder.position.y < restY - 0.01, 'abaixa de leve no deslize');

  // Inércia ao mirar para a direita: arma atrasa um pouco para a esquerda e volta
  vm.update({ weaponId: 'rifle', state: 'ground', walking: false, dt: 0.5 });
  vm.update({ weaponId: 'rifle', state: 'ground', walking: false, lookDx: 0.25, dt: 1 / 60 });
  assert.ok(holder.position.x < restX - 0.004, 'inércia horizontal ao virar à direita');
  assert.ok(holder.position.x >= restX - VIEWMODEL.SWAY.MAX_X - 1e-6, 'respeita limite sem enjoar');

  // Pulo no ar: atraso vertical sutil
  for (let i = 0; i < 15; i++) vm.update({ weaponId: 'rifle', state: 'air', walking: false, velY: 8, dt: 1 / 60 });
  assert.ok(holder.position.y < restY - 0.005, 'atraso leve ao subir no pulo');

  // Modo reduzido (?reduzir=1 / ?reduzir-efeitos=1): zera balanço, deslize, ar e inércia
  vm.setReduced(true);
  vm.update({ weaponId: 'rifle', state: 'slide', walking: true, speed: 18, velY: 8, lookDx: 0.3, lookDy: -0.2, landDip: 0.15, dt: 1 / 60 });
  near(holder.position.x, VIEWMODEL.POS_X, 1e-6);
  near(holder.position.y, VIEWMODEL.POS_Y, 1e-6);
  near(holder.rotation.z, 0, 1e-6);
});

test('mão neon: pulsa brilho ao atirar e volta ao normal sem criar luzes novas', () => {
  const vm = createViewmodel();
  const lightsBefore = vm.scene.children.filter((c) => c.isLight).length;
  vm.update({ weaponId: 'sniper', dt: 1 / 60 });
  const baseLed = vm.armLedIntensity;
  const baseGlow = vm.armGlowOpacity;
  assert.equal(vm.handPulse, 0);

  vm.onEvent({ type: 'shot', weapon: 'sniper' });
  const peakTime = VIEWMODEL.HAND_PULSE.BY_KIND.sniper.TIME * VIEWMODEL.HAND_PULSE.PEAK;
  vm.update({ weaponId: 'sniper', dt: peakTime });
  vm.update({ weaponId: 'sniper', dt: 0 });
  assert.ok(vm.handPulse > 1.0, 'pulso forte na Sniper');
  assert.ok(vm.armLedIntensity > baseLed + 1.5, 'LED da mão acende mais no tiro');
  assert.ok(vm.armGlowOpacity > baseGlow + 0.2, 'halo da mão pulsa no tiro');
  assert.ok(handPulseAmount(peakTime, VIEWMODEL.HAND_PULSE.BY_KIND.sniper.TIME) > 0.99);

  // Depois da duração do pulso, volta ao valor base
  vm.update({ weaponId: 'sniper', dt: VIEWMODEL.HAND_PULSE.BY_KIND.sniper.TIME });
  vm.update({ weaponId: 'sniper', dt: 0 });
  assert.equal(vm.handPulse, 0);
  near(vm.armLedIntensity, baseLed, 1e-6);
  near(vm.armGlowOpacity, baseGlow, 1e-6);
  assert.equal(vm.scene.children.filter((c) => c.isLight).length, lightsBefore, 'nenhuma luz real nova criada');
});
