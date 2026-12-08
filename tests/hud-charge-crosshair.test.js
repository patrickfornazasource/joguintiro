// HUD: Carga perto da mira. O texto e a barrinha perto da mira são os mesmos do canto.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, CHARGE } from '../shared/constants.js';
import { HUD_THEME } from '../src/config/hudTheme.js';
import { chargeReadout, shotsAvailable, shotsText, weaponCost, createCombatHud } from '../src/ui/combatHud.js';

// Página mínima de mentira (só o que o HUD usa), para rodar no Node sem navegador.
function fakeDoc() {
  const make = () => {
    const el = { style: {}, children: [], id: '', _text: '' };
    el.appendChild = (c) => { el.children.push(c); return c; };
    Object.defineProperty(el, 'textContent', { get: () => el._text, set: (v) => { el._text = String(v); if (v === '') el.children = []; } });
    return el;
  };
  const body = make();
  const find = (el, id) => (el.id === id ? el : el.children.map((c) => find(c, id)).find(Boolean));
  return { body, createElement: make, byId: (id) => find(body, id) };
}

test('chargeReadout usa o mesmo cálculo de rajadas/tiros da arma equipada', () => {
  for (const weaponId of ['rifle', 'spray']) {
    for (const charge of [0, 7, 14, 15, 35, 99, 100]) {
      const r = chargeReadout(charge, weaponId);
      const n = shotsAvailable(charge, weaponCost(weaponId));
      assert.equal(r.shots, n);
      assert.equal(r.text, shotsText(n, weaponId));
      assert.equal(r.empty, n === 0);
      assert.ok(Math.abs(r.fraction - charge / CHARGE.CHARGE_MAX) < 1e-9);
    }
  }
  assert.equal(chargeReadout(-5).fraction, 0);
  assert.equal(chargeReadout(500).fraction, 1);
});

test('perto da mira mostra o mesmo texto e a mesma barra do canto, e troca com a arma', () => {
  const doc = fakeDoc();
  const hud = createCombatHud({ doc });
  const corner = doc.byId('hud-charge');
  const near = doc.byId('hud-charge-crosshair');
  assert.ok(corner && near, 'as duas Cargas existem');
  const cornerText = () => corner.children[0].textContent;
  const nearText = () => near.children[0].textContent;
  const cornerFill = () => corner.children[1].children[0].style.width;
  const nearFill = () => near.children[1].children[0].style.width;

  for (const weaponId of ['rifle', 'spray']) {
    for (const charge of [0, 15, 35, 100]) {
      hud.update({ charge, speed: 0, weaponId, dt: 0, weaponsCfg: WEAPONS });
      assert.equal(cornerText(), `Carga: ${nearText()}`, `${weaponId} Carga ${charge}`);
      assert.equal(nearText(), shotsText(shotsAvailable(charge, weaponCost(weaponId)), weaponId));
      assert.equal(nearFill(), cornerFill());
    }
  }
  hud.update({ charge: 30, speed: 0, weaponId: 'rifle', dt: 0 });
  assert.equal(nearText(), '2 rajadas');
  hud.update({ charge: 0, speed: 0, weaponId: 'rifle', dt: 0 });
  assert.equal(near.children[0].style.color, HUD_THEME.COLORS.CHARGE_EMPTY, 'sem Carga muda de cor, como no canto (cor no tema do HUD)');
});
