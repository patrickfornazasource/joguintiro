import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VIEWMODEL } from '../src/config/camera.js';
import { WEAPON_SLOTS } from '../shared/combat/weapons.js';
import { resolveReduceFx } from '../src/player/localPlayer.js';
import {
  recoilAmount,
  handPulseAmount,
  switchPose,
  switchHandPoses,
  supportHandRecoilPose,
  regripPose,
  inspectPose,
  armReactionPose,
  wallrunPose,
  railPose,
  boostPullPose,
  landingCushionForHeight,
  glowForCharge,
  recoilKind,
  bobOffset,
  createViewmodel,
} from '../src/world/viewmodel.js';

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

test('troca de arma: tira a antiga, troca no ponto baixo e põe a nova em ~0,30 s com mãos articuladas', () => {
  near(VIEWMODEL.SWITCH.TIME, 0.3, 0.03);
  const idle = switchPose(0);
  near(idle.y, 0);
  const stow = switchPose(VIEWMODEL.SWITCH.STOW_RATIO * 0.5);
  assert.equal(stow.phase, 'stow');
  assert.ok(stow.y < 0, 'desce ao tirar');
  const draw = switchPose(VIEWMODEL.SWITCH.STOW_RATIO + 0.1);
  assert.equal(draw.phase, 'draw');
  assert.ok(draw.y < 0, 'sobe vindo de baixo ao pôr');
  near(switchPose(1).y, 0);

  // Coreografia das mãos: ao sacar, mão direita entra primeiro e mão esquerda assenta no guarda-mão
  const drawStartHands = switchHandPoses(VIEWMODEL.SWITCH.STOW_RATIO + 0.02);
  assert.ok(drawStartHands.right.y < -0.05 && drawStartHands.left.y < -0.1, 'mãos entram de baixo para agarrar a arma');
  const drawMidHands = switchHandPoses(VIEWMODEL.SWITCH.STOW_RATIO + 0.35);
  assert.ok(Math.abs(drawMidHands.right.y) < Math.abs(drawMidHands.left.y), 'mão direita agarra antes da esquerda assentar');
  const stowHands = switchHandPoses(VIEWMODEL.SWITCH.STOW_RATIO * 0.5);
  assert.ok(stowHands.left.y < -0.04, 'mão esquerda solta primeiro ao guardar');

  const vm = createViewmodel();
  const holder = vm.scene.children.find((c) => c.type === 'Group');
  vm.update({ weaponId: 'rifle', dt: 1 / 60 });
  assert.equal(vm.switching, false);
  const restY = holder.position.y;

  // Começa troca para o Spray: na primeira parte ainda mostra o Rifle descendo e mão esquerda soltando
  vm.update({ weaponId: 'spray', dt: VIEWMODEL.SWITCH.TIME * 0.2 });
  assert.equal(vm.switching, true);
  assert.equal(vm.current, 'spray');
  assert.equal(vm.shown, 'rifle');
  assert.ok(holder.position.y < restY - 0.02, 'arma antiga abaixando');
  assert.ok(vm.armRig('rifle').left.position.y < -0.02, 'mão esquerda solta ao guardar');

  // Passou do ponto baixo: troca o modelo para o Spray subindo com as mãos entrando
  vm.update({ weaponId: 'spray', dt: VIEWMODEL.SWITCH.TIME * 0.35 });
  assert.equal(vm.shown, 'spray');
  assert.equal(vm.models.spray.visible, true);
  assert.equal(vm.models.rifle.visible, false);
  const sprayRestY = VIEWMODEL.ENQUADRAMENTO.spray.POS[1];
  assert.ok(holder.position.y < sprayRestY - 0.01, 'arma nova ainda subindo');
  assert.ok(vm.armRig('spray').left.position.y < -0.02, 'mão esquerda ainda assentando');

  // Termina os 0,30 s: volta ao repouso com mãos assentadas
  vm.update({ weaponId: 'spray', dt: VIEWMODEL.SWITCH.TIME * 0.5 });
  assert.equal(vm.switching, false);
  near(holder.position.y, sprayRestY, 1e-6);
  near(vm.armRig('spray').left.position.y, 0, 1e-6);
  near(vm.armRig('spray').right.position.y, 0, 1e-6);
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

test('mão neon: brilho contido em repouso, pulso curto (<= +30%) ao atirar e volta ao normal sem criar luzes novas', () => {
  const vm = createViewmodel();
  const lightsBefore = vm.scene.children.filter((c) => c.isLight).length;
  vm.update({ weaponId: 'sniper', dt: 1 / 60 });
  const baseLed = vm.armLedIntensity;
  const baseGlow = vm.armGlowOpacity;
  assert.ok(baseLed <= 0.9, 'brilho em repouso contido (~40-50% menor que antes)');
  assert.ok(baseGlow <= 0.22, 'halo em repouso contido, sem estourar em branco');
  assert.equal(vm.handPulse, 0);

  vm.onEvent({ type: 'shot', weapon: 'sniper' });
  const peakTime = VIEWMODEL.HAND_PULSE.BY_KIND.sniper.TIME * VIEWMODEL.HAND_PULSE.PEAK;
  vm.update({ weaponId: 'sniper', dt: peakTime });
  vm.update({ weaponId: 'sniper', dt: 0 });
  assert.ok(vm.handPulse > 0.9, 'pulso ativo na Sniper');
  assert.ok(vm.armLedIntensity > baseLed * 1.15 && vm.armLedIntensity <= baseLed * 1.3 + 1e-6, 'pulso do LED fica entre +15% e +30% sobre o repouso');
  assert.ok(vm.armGlowOpacity > baseGlow + 0.03 && vm.armGlowOpacity <= VIEWMODEL.HAND_PULSE.GLOW_MAX_OPACITY + 1e-6, 'halo pulsa de leve sem lavar');
  assert.ok(handPulseAmount(peakTime, VIEWMODEL.HAND_PULSE.BY_KIND.sniper.TIME) > 0.99);

  // Depois da duração do pulso, volta ao valor base
  vm.update({ weaponId: 'sniper', dt: VIEWMODEL.HAND_PULSE.BY_KIND.sniper.TIME });
  vm.update({ weaponId: 'sniper', dt: 0 });
  assert.equal(vm.handPulse, 0);
  near(vm.armLedIntensity, baseLed, 1e-6);
  near(vm.armGlowOpacity, baseGlow, 1e-6);
  assert.equal(vm.scene.children.filter((c) => c.isLight).length, lightsBefore, 'nenhuma luz real nova criada');
});

test('mão de apoio (Rifle e Sniper) absorve recuo e faz ajuste raro de pegada depois de rajadas', () => {
  const recSniper = supportHandRecoilPose(1, 'sniper');
  const recRifle = supportHandRecoilPose(1, 'rifle');
  assert.ok(recSniper.z > recRifle.z && recRifle.z > 0, 'Sniper absorve mais recuo no guarda-mão que Rifle');
  assert.ok(recSniper.rx > 0 && recRifle.rx > 0);
  const rg = regripPose(0.5, 'rifle');
  assert.ok(rg.left.y > 0.005, 'mão de apoio levanta de leve ao ajeitar a pegada');

  const vm = createViewmodel();
  vm.update({ weaponId: 'rifle', dt: 1 / 60 });
  // Dispara 3 rajadas espaçadas (EVERY_N_SHOTS = 3): o ajuste raro só dispara após a 3ª
  for (let i = 0; i < 3; i++) {
    vm.onEvent({ type: 'shot', weapon: 'rifle', burstIndex: 1 });
    vm.update({ weaponId: 'rifle', dt: VIEWMODEL.RECOIL.rifle.TIME + 0.02 });
    if (i < 2) assert.equal(vm.regripping, false, 'não ajusta pegada a todo tiro');
  }
  vm.update({ weaponId: 'rifle', dt: VIEWMODEL.HANDS.REGRIP.DELAY_AFTER_SHOT + 0.05 });
  assert.equal(vm.regripping, true, 'ajuste raro de pegada começa após o intervalo');
  vm.update({ weaponId: 'rifle', dt: VIEWMODEL.HANDS.REGRIP.TIME * 0.4 });
  assert.ok(vm.armRig('rifle').left.position.y > 0.002, 'mão esquerda ajeita a pegada no guarda-mão');
  vm.update({ weaponId: 'rifle', dt: VIEWMODEL.HANDS.REGRIP.TIME });
  assert.equal(vm.regripping, false, 'volta ao repouso');
});

test('inspecionar arma (tecla F): gira mostrando o grafite por ~2 s e cancela ao atirar ou mover forte', () => {
  near(VIEWMODEL.INSPECT.TIME, 2.0, 0.1);
  const midLeft = inspectPose(0.35);
  assert.ok(midLeft.weapon.ry > 0.5, 'mostra a lateral do grafite');
  const midTop = inspectPose(0.82);
  assert.ok(midTop.weapon.ry < -0.3, 'gira para mostrar o outro lado / trilho');
  near(inspectPose(1).weapon.ry, 0);

  const vm = createViewmodel();
  const holder = vm.scene.children.find((c) => c.type === 'Group');
  vm.update({ weaponId: 'rifle', dt: 1 / 60 });
  assert.equal(vm.triggerInspect(), true);
  assert.equal(vm.inspecting, true);
  vm.update({ weaponId: 'rifle', dt: 0.5 });
  assert.ok(holder.rotation.y > VIEWMODEL.YAW + 0.4, 'arma virou para mostrar o grafite');

  // Atirar cancela a inspeção
  vm.onEvent({ type: 'shot', weapon: 'rifle' });
  assert.equal(vm.inspecting, false, 'atirar cancela inspeção');
  vm.update({ weaponId: 'rifle', dt: 0.5 });

  // Mover forte (velocidade alta ou deslize) também cancela
  assert.equal(vm.triggerInspect(), true);
  vm.update({ weaponId: 'rifle', speed: VIEWMODEL.INSPECT.CANCEL_SPEED + 2, walking: true, dt: 0.05 });
  assert.equal(vm.inspecting, false, 'mover forte cancela inspeção');
});

test('braço reage ao pouso de pulo e ao deslize, e ?reduzir=1 zera a reação', () => {
  const reactLand = armReactionPose(1, 0);
  assert.ok(reactLand.left.y < -0.01 && reactLand.right.y < -0.01, 'braços absorvem impacto do pouso');
  const reactSlide = armReactionPose(0, 1);
  assert.ok(reactSlide.left.rz > 0.05 && reactSlide.left.y < -0.01, 'braços acompanham o deslize');
  const reduced = armReactionPose(1, 1, VIEWMODEL, true);
  near(reduced.left.y, 0);
  near(reduced.right.y, 0);

  const vm = createViewmodel();
  vm.update({ weaponId: 'rifle', state: 'air', walking: false, velY: -9, dt: 1 / 60 });
  // Pousa no chão: braços absorvem impacto
  vm.update({ weaponId: 'rifle', state: 'ground', walking: true, velY: 0, landDip: 0.12, dt: 1 / 60 });
  assert.ok(vm.armRig('rifle').left.position.y < -0.01, 'braço esquerdo reage ao pouso');
  assert.ok(vm.armRig('rifle').right.position.y < -0.01, 'braço direito reage ao pouso');

  // Com ?reduzir=1, braços ficam estáveis
  vm.setReduced(true);
  vm.update({ weaponId: 'rifle', state: 'slide', speed: 15, landDip: 0.15, dt: 1 / 60 });
  near(vm.armRig('rifle').left.position.y, 0, 1e-6);
  near(vm.armRig('rifle').right.position.y, 0, 1e-6);
});

test('movimento FP: deslize abaixa mão livre perto do chão, parede esquerda/direita posicionam mão na parede e empurram ao sair', () => {
  // Parede à esquerda: mão esquerda vai para a parede (-x) e arma desloca um pouco para a direita (+x)
  const wl = wallrunPose(1, 0, 0.2, 16, null);
  assert.ok(wl.left.x < -0.15 && wl.left.rz > 0.5, 'mão esquerda aberta na parede esquerda');
  assert.ok(wl.weapon.x > 0.02, 'arma desloca para a direita na parede esquerda');

  // Parede à direita: arma vai para a esquerda (-x) e mão direita toca a parede direita (+x)
  const wr = wallrunPose(0, 1, 0.2, 16, null);
  assert.ok(wr.right.x > 0.12 && wr.right.rz < -0.5, 'mão direita aberta na parede direita');
  assert.ok(wr.weapon.x < -0.1, 'arma vai para o outro lado na parede direita');

  // Empurrão ao sair da parede esquerda
  const pushL = wallrunPose(0, 0, 0.2, 16, { side: -1, t: VIEWMODEL.HANDS.WALLRUN.PUSH_TIME * 0.5 });
  assert.ok(pushL.left.x < -0.03, 'mão esquerda empurra a parede ao soltar');

  // Corrimão: mão esquerda desliza sobre o trilho
  const rl = railPose(1, 0.3, 18);
  assert.ok(rl.left.y < -0.08 && rl.left.x < -0.08, 'mão esquerda desliza no corrimão');

  // Pulo duplo / pulo na parede / dash: puxada curta dos braços
  const bp = boostPullPose(0.45);
  assert.ok(bp.arm.y < -0.015 && bp.weapon.y < -0.015, 'puxada curta dos braços no impulso');
  near(boostPullPose(0.45, VIEWMODEL, true).arm.y, 0);

  // Pouso proporcional à altura da queda
  assert.equal(landingCushionForHeight(0.2), 0, 'degrau pequeno não dispara amortecimento');
  const low = landingCushionForHeight(1.5);
  const high = landingCushionForHeight(6.5);
  assert.ok(low > 0 && high > low && high >= 0.99, 'amortecimento cresce com a altura da queda');

  // Integração no viewmodel: queda de 5 m produz amortecimento maior e wallrun/doubleJump funcionam
  const vm = createViewmodel();
  const holder = vm.scene.children.find((c) => c.type === 'Group');
  vm.update({ weaponId: 'rifle', onGround: true, state: 'ground', playerY: 5, dt: 1 / 60 });
  vm.update({ weaponId: 'rifle', onGround: false, state: 'air', playerY: 5, velY: -6, dt: 1 / 60 });
  vm.update({ weaponId: 'rifle', onGround: true, state: 'ground', playerY: 0, velY: 0, dt: 1 / 60 });
  near(vm.lastFallHeight, 5, 1e-6);
  vm.update({ weaponId: 'rifle', onGround: true, state: 'ground', playerY: 0, velY: 0, dt: 0.08 });
  assert.ok(holder.position.y < VIEWMODEL.POS_Y - 0.02, 'arma amortece pouso de 5 m');
  assert.ok(vm.armRig('rifle').left.position.y < -0.015, 'braço amortece pouso de 5 m');

  // Corrida na parede direita no viewmodel
  for (let i = 0; i < 20; i++) {
    vm.update({ weaponId: 'rifle', onGround: false, state: 'wallrun', wallSide: 1, speed: 16, dt: 1 / 60 });
  }
  assert.equal(vm.wallSide, 1);
  assert.ok(holder.position.x < VIEWMODEL.POS_X - 0.1, 'arma foi para o lado esquerdo na parede direita');
  assert.ok(vm.armRig('rifle').right.position.x > 0.1, 'mão direita alcançou a parede direita');
});
