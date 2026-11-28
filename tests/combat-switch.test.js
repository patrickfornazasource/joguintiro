// F2-08: troca de armas. Teclas 1 a 4 (1 Rifle, 2 Spray, 3 Lata, 4 Sniper de Carga da F2-13, que
// ainda não existe), roda do mouse dando a volta só entre as armas que existem, tempo da troca sem
// atirar (WEAPON_SWITCH_TIME), Carga igual para todas e rajada do Rifle cortada na troca.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, PHYSICS, PLAYER } from '../shared/constants.js';
import { box } from '../shared/maps/format.js';
import { createPlayer } from '../shared/physics/player.js';
import { createCharge } from '../shared/combat/charge.js';
import {
  createWeapon, stepWeapon, stepBurst, fireWeapon, switchWeapon, selectSlot, cycleWeapon, switching,
  WEAPON_SLOTS, AVAILABLE_WEAPONS, WEAPON_NAMES,
} from '../shared/combat/weapons.js';
import { createInputState, attachInput, BINDINGS, resolveCode } from '../src/core/input.js';
import { weaponLabel } from '../src/ui/combatHud.js';
import { WEAPON_TUNING_GROUPS } from '../shared/tuning.js';
import { createLocalPlayer } from '../src/player/localPlayer.js';
import { getMap } from '../shared/maps/index.js';

const DT = PHYSICS.FIXED_DT;
const FWD = { x: 0, y: 0, z: -1 };
const ALL4 = ['rifle', 'spray', 'can', 'sniper']; // como ficará quando a Sniper (F2-13) existir
const floor = box(0, -0.5, 0, 400, 1, 400);

function shooter(id = 'rifle', charge = 100) {
  const player = createPlayer({ x: 0, y: 0, z: 0 });
  player.health = PLAYER.MAX_HEALTH;
  const c = createCharge();
  c.value = charge;
  return { player, charge: c, weapon: createWeapon(id), projectiles: [] };
}
const aim = () => ({ origin: { x: 0, y: 1.6, z: 0 }, dir: { ...FWD } });
const world = () => ({ map: { boxes: [floor] }, targets: [] });
/** Passa `secs` segundos de relógio da arma. */
function wait(weapon, secs) {
  for (let t = 0; t < secs - 1e-9; t += DT) stepWeapon(weapon, DT);
}

const NO_SNIPER = ['rifle', 'spray', 'can']; // como era antes da F2-13

test('vagas: 1 Rifle, 2 Spray, 3 Lata, 4 Sniper de Carga; as 4 existem (F2-13)', () => {
  assert.deepEqual([...WEAPON_SLOTS], ALL4);
  assert.deepEqual([...AVAILABLE_WEAPONS], ALL4);
  assert.equal(WEAPON_NAMES.sniper, 'Sniper de Carga');
});

test('teclas 1, 2 e 3 escolhem a arma; a 4 não faz nada se a Sniper não existir', () => {
  const w = createWeapon('rifle');
  assert.equal(selectSlot(w, 2, WEAPONS, NO_SNIPER), true);
  assert.equal(w.id, 'spray');
  assert.equal(selectSlot(w, 3, WEAPONS, NO_SNIPER), true);
  assert.equal(w.id, 'can');
  assert.equal(selectSlot(w, 1, WEAPONS, NO_SNIPER), true);
  assert.equal(w.id, 'rifle');
  assert.equal(selectSlot(w, 4, WEAPONS, NO_SNIPER), false, 'tecla 4 sem a Sniper');
  assert.equal(w.id, 'rifle');
  assert.equal(switching(w), true, 'ainda trocando para o Rifle');
  wait(w, WEAPONS.WEAPON_SWITCH_TIME);
  assert.equal(selectSlot(w, 4, WEAPONS, NO_SNIPER), false);
  assert.equal(switching(w), false, 'tecla 4 sem a Sniper não começa troca');
  assert.equal(selectSlot(w, 1), false, 'a mesma arma não troca');
  assert.equal(switching(w), false);
});

test('tecla 4 escolhe a Sniper de Carga (F2-13), com a lista padrão', () => {
  const w = createWeapon('rifle');
  assert.equal(selectSlot(w, 4), true);
  assert.equal(w.id, 'sniper');
});

test('tecla 4 escolhe a Sniper quando ela existir (vaga pronta)', () => {
  const w = createWeapon('rifle');
  assert.equal(selectSlot(w, 4, WEAPONS, ALL4), true);
  assert.equal(w.id, 'sniper');
});

test('roda do mouse: dá a volta só entre as armas que existem', () => {
  const w = createWeapon('rifle');
  const seen = [];
  for (let i = 0; i < 4; i++) {
    cycleWeapon(w, 1, WEAPONS, NO_SNIPER);
    seen.push(w.id);
  }
  assert.deepEqual(seen, ['spray', 'can', 'rifle', 'spray'], 'para baixo: próxima, volta do fim para o começo');
  const back = [];
  for (let i = 0; i < 3; i++) {
    cycleWeapon(w, -1, WEAPONS, NO_SNIPER);
    back.push(w.id);
  }
  assert.deepEqual(back, ['rifle', 'can', 'spray'], 'para cima: anterior, volta do começo para o fim');
  assert.equal(cycleWeapon(w, 0, WEAPONS, NO_SNIPER), false, 'sem giro, não troca');
});

test('roda do mouse: com a Sniper, dá a volta pelas 4', () => {
  const w = createWeapon('rifle');
  const seen = [];
  for (let i = 0; i < 5; i++) {
    cycleWeapon(w, 1, WEAPONS, ALL4);
    seen.push(w.id);
  }
  assert.deepEqual(seen, ['spray', 'can', 'sniper', 'rifle', 'spray']);
  cycleWeapon(w, -1, WEAPONS, ALL4);
  cycleWeapon(w, -1, WEAPONS, ALL4);
  assert.equal(w.id, 'sniper', 'para trás do Rifle vai para a Sniper');
});

test('não atira durante a troca, em nenhuma arma; atira quando a troca acaba', () => {
  for (const [from, to] of [['rifle', 'spray'], ['spray', 'can'], ['can', 'rifle']]) {
    const s = shooter(from);
    assert.equal(switchWeapon(s.weapon, to), true);
    const before = s.charge.value;
    const r = fireWeapon(s, aim(), world());
    assert.equal(r.fired, false, `${to} logo após a troca`);
    assert.equal(r.reason, 'switching');
    assert.equal(s.charge.value, before, 'não gastou Carga');
    assert.equal(s.player.events.filter((e) => e.type === 'shot' || e.type === 'canThrow').length, 0);
    wait(s.weapon, WEAPONS.WEAPON_SWITCH_TIME - 2 * DT);
    assert.equal(fireWeapon(s, aim(), world()).fired, false, `${to} ainda trocando`);
    wait(s.weapon, 3 * DT);
    assert.equal(fireWeapon(s, aim(), world()).fired, true, `${to} depois da troca`);
  }
});

test('o tempo da troca vem de WEAPON_SWITCH_TIME', () => {
  assert.ok(WEAPONS.WEAPON_SWITCH_TIME > 0);
  const s = shooter('rifle');
  switchWeapon(s.weapon, 'spray', { ...WEAPONS, WEAPON_SWITCH_TIME: 0 });
  assert.equal(fireWeapon(s, aim(), world()).fired, true, 'com tempo 0, atira na hora');
  const t = shooter('rifle');
  switchWeapon(t.weapon, 'spray', { ...WEAPONS, WEAPON_SWITCH_TIME: 1 });
  wait(t.weapon, 0.9);
  assert.equal(switching(t.weapon), true);
  wait(t.weapon, 0.15);
  assert.equal(switching(t.weapon), false);
});

test('a Carga é a mesma para todas: trocar não muda a Carga', () => {
  for (const value of [0, 17.5, 40, 100]) {
    const s = shooter('rifle', value);
    for (const slot of [2, 3, 1, 4, 3]) {
      selectSlot(s.weapon, slot);
      assert.equal(s.charge.value, value);
    }
    for (const dir of [1, 1, -1, 1, -1, -1]) {
      cycleWeapon(s.weapon, dir);
      assert.equal(s.charge.value, value);
    }
  }
});

test('trocar no meio da rajada do Rifle corta os tiros que faltam (e voltar não retoma)', () => {
  const s = shooter('rifle');
  assert.equal(fireWeapon(s, aim(), world()).fired, true);
  const shots = () => s.player.events.filter((e) => e.type === 'shot').length;
  assert.equal(shots(), 1);
  switchWeapon(s.weapon, 'spray');
  switchWeapon(s.weapon, 'rifle'); // volta na hora
  for (let i = 0; i < 30; i++) {
    stepWeapon(s.weapon, DT);
    stepBurst(s, aim(), world());
  }
  assert.equal(shots(), 1, 'os tiros 2 e 3 não saem');
});

test('entrada: tecla 4 (Digit4) é a ação weapon4, também pelo caractere', () => {
  assert.deepEqual(BINDINGS.weapon4, ['Digit4']);
  assert.equal(resolveCode({ code: '', key: '4' }), 'Digit4');
  const s = createInputState();
  s.press('Digit4');
  assert.equal(s.pressed('weapon4'), true);
});

test('entrada: a roda vale um passo e não quebra o resto', () => {
  const s = createInputState();
  assert.equal(s.wheelDir(), 0);
  s.addWheel(100);
  s.addWheel(53);
  assert.equal(s.wheelDir(), 1, 'para baixo');
  s.press('KeyW');
  s.endStep();
  assert.equal(s.wheelDir(), 0, 'zera no fim do passo');
  assert.equal(s.isDown('forward'), true, 'a tecla segurada continua');
  s.addWheel(-3);
  assert.equal(s.wheelDir(), -1, 'para cima');
  s.addWheel(0);
  assert.equal(s.wheelDir(), -1);
});

test('navegador: a roda só troca com o mouse travado no jogo', () => {
  const target = () => {
    const listeners = {};
    return {
      addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
      removeEventListener(type, fn) { listeners[type] = (listeners[type] || []).filter((f) => f !== fn); },
      fire(type, ev = {}) {
        const e = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...ev };
        for (const fn of listeners[type] || []) fn(e);
        return e;
      },
    };
  };
  const win = target();
  const doc = Object.assign(target(), { pointerLockElement: null, hidden: false });
  const canvas = target();
  canvas.requestPointerLock = () => {
    doc.pointerLockElement = canvas;
    doc.fire('pointerlockchange');
  };
  const input = attachInput({ canvas, target: win, doc });
  const e1 = win.fire('wheel', { deltaY: 100 });
  assert.equal(input.wheelDir(), 0, 'sem trava, a roda é da página');
  assert.equal(e1.defaultPrevented, false);
  canvas.fire('mousedown', { button: 0 }); // trava
  const e2 = win.fire('wheel', { deltaY: -100 });
  assert.equal(input.wheelDir(), -1);
  assert.equal(e2.defaultPrevented, true);
  input.detach();
});

test('jogador local: teclas 1 a 4 e a roda trocam (a 4 é a Sniper, F2-13); não atira na troca', () => {
  const me = createLocalPlayer({ map: getMap('sandbox') });
  const k = ({ pressed = [], held = [], wheel = 0 } = {}) => ({ isDown: (a) => held.includes(a), pressed: (a) => pressed.includes(a), wheelDir: () => wheel });
  me.step(k({ pressed: ['weapon2'] }), DT);
  assert.equal(me.weapon.id, 'spray');
  const before = me.charge.value;
  me.step(k({ pressed: ['fire'], held: ['fire'] }), DT);
  assert.equal(me.charge.value >= before - 1e-9, true, 'não gastou Carga durante a troca');
  me.step(k({ pressed: ['weapon3'] }), DT);
  assert.equal(me.weapon.id, 'can');
  me.step(k({ pressed: ['weapon4'] }), DT);
  assert.equal(me.weapon.id, 'sniper', 'tecla 4: Sniper de Carga');
  me.step(k({ wheel: 1 }), DT);
  assert.equal(me.weapon.id, 'rifle', 'roda para baixo depois da Sniper dá a volta');
  me.step(k({ wheel: -1 }), DT);
  assert.equal(me.weapon.id, 'sniper');
  me.step(k({ wheel: -1 }), DT);
  assert.equal(me.weapon.id, 'can');
  me.step(k({ pressed: ['weapon1'] }), DT);
  assert.equal(me.weapon.id, 'rifle');
  me.step(k({ pressed: ['weapon1', 'weapon3'] }), DT);
  assert.equal(me.weapon.id, 'rifle', 'duas teclas no mesmo passo: vale a de número menor');
});

test('HUD: mostra a arma atual e avisa durante a troca', () => {
  assert.equal(weaponLabel('rifle'), 'Rifle');
  assert.equal(weaponLabel('spray'), 'Spray');
  assert.equal(weaponLabel('can'), 'Lata');
  assert.equal(weaponLabel('can', true), 'Lata (trocando)');
});

test('painel F4: grupo "Troca de arma" com WEAPON_SWITCH_TIME', () => {
  const g = WEAPON_TUNING_GROUPS.find((x) => x.name === 'Troca de arma');
  assert.ok(g, 'grupo Troca de arma');
  const item = g.items.find((i) => i[0] === 'WEAPON_SWITCH_TIME');
  assert.ok(item);
  assert.equal(item[2], 's');
});
