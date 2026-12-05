// Testes visuais da ETAPA A: biblioteca de 40+ peças, variedade sem repetição lado a lado,
// determinismo por semente e orçamento de memória de texturas (< 80 MB) em baixa/média/alta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PIECE_LIBRARY, WALL_DOMINANT_COLORS, planWallComposition } from '../src/world/graffiti.js';
import { MAX_TEXTURE_BUDGET_BYTES, planWallResolutions } from '../src/world/subsoloMaterials.js';
import { collectWallPanels, createMapMeshes } from '../src/world/mapRenderer.js';
import { applySubsoloLighting } from '../src/world/subsoloLighting.js';
import {
  ILLUSTRATED_PIECES,
  HERO_MURALS,
  getCuratedMurals,
  planIllustratedPlacements,
} from '../src/world/illustratedGraffiti.js';
import * as THREE from 'three';
import {
  ART_PALETTE,
  UV_PAINT_COLORS,
  SHOT_COLORS,
  BLOOM_LIMIAR,
  BLOOM_SCALE,
  HIERARCHY,
  QUALITY_LEVELS,
  getArtQuality,
  setArtQuality,
  setArtAccessibility,
} from '../src/config/artPalette.js';
import { PLAYER_COLORS } from '../shared/constants.js';
import { sandbox } from '../shared/maps/sandbox.js';
import { treino } from '../shared/maps/treino.js';

test('biblioteca de pichação tem 40+ peças distintas com ids únicos e estilos variados', () => {
  assert.ok(PIECE_LIBRARY.length >= 40, `esperava >= 40 peças, achou ${PIECE_LIBRARY.length}`);
  const ids = new Set(PIECE_LIBRARY.map((p) => p.id));
  assert.equal(ids.size, PIECE_LIBRARY.length);
  const styles = new Set(PIECE_LIBRARY.map((p) => p.style));
  assert.ok(styles.size >= 4, 'precisa ter estilos variados (contorno, 3D, drip, spray fino, stencil)');
});

test('mesma semente gera o mesmo layout; trechos vizinhos da mesma parede não repetem peças', () => {
  const a1 = planWallComposition({ seed: 1001, widthM: 15, heightM: 20 });
  const a2 = planWallComposition({ seed: 1001, widthM: 15, heightM: 20 });
  assert.deepEqual(a1.pieceIds, a2.pieceIds);
  assert.equal(a1.dominantColor, a2.dominantColor);
  assert.ok(WALL_DOMINANT_COLORS.includes(a1.dominantColor));

  // Trecho vizinho exclui as peças do trecho anterior: zero repetição lado a lado
  const b = planWallComposition({ seed: 2002, widthM: 15, heightM: 20, excludePieceIds: a1.pieceIds });
  const overlap = b.pieceIds.filter((id) => a1.pieceIds.includes(id));
  assert.deepEqual(overlap, [], `peças repetidas lado a lado: ${overlap.join(', ')}`);
});

test('paredes do mapa variam densidade e cor dominante (não ficam todas iguais)', () => {
  const densities = new Set();
  const colors = new Set();
  for (let i = 0; i < 24; i++) {
    const p = planWallComposition({ seed: 500 + i * 97, widthM: 15, heightM: 10 });
    densities.add(p.density);
    colors.add(p.dominantColor);
  }
  assert.ok(densities.size >= 3, `esperava variedade de densidade, achou ${[...densities].join(', ')}`);
  assert.ok(colors.size >= 4, `esperava variedade de cores dominantes, achou ${colors.size}`);
});

test('orçamento de texturas únicas fica abaixo de 80 MB no Sandbox e no Treino em baixa, média e alta', () => {
  for (const map of [sandbox, treino]) {
    const panels = collectWallPanels(map.boxes);
    assert.ok(panels.length >= 16, `${map.id} precisa gerar vários painéis únicos`);
    for (const q of ['baixa', 'media', 'alta']) {
      const budget = planWallResolutions(panels, q);
      assert.ok(
        budget.totalBytes < MAX_TEXTURE_BUDGET_BYTES,
        `${map.id} (${q}): ${budget.totalMB} MB passou de 80 MB`,
      );
      assert.ok(
        budget.totalMB <= budget.budgetMB + 0.5,
        `${map.id} (${q}): ${budget.totalMB} MB passou do orçamento do perfil (${budget.budgetMB} MB)`,
      );
    }
    const group = createMapMeshes(map, { quality: 'media' });
    assert.ok(group.userData.textureBudget.totalMB < 80);
  }
});

test('contrato artPalette.js: cores de Tinta UV e tiro não colidem com PLAYER_COLORS e respeitam BLOOM_LIMIAR', () => {
  const playerSet = new Set(PLAYER_COLORS.map((c) => c.toLowerCase()));
  for (const hex of [...Object.values(UV_PAINT_COLORS), ...Object.values(SHOT_COLORS)]) {
    assert.ok(!playerSet.has(hex.toLowerCase()), `cor ${hex} colide com PLAYER_COLORS`);
  }
  assert.ok(ART_PALETTE.UV_PURPLE && ART_PALETTE.AMBER);
  assert.ok(BLOOM_SCALE.GRAFFITI_MAX < BLOOM_LIMIAR, 'pichação deve ficar abaixo de BLOOM_LIMIAR');
  assert.ok(BLOOM_SCALE.UV_PAINT_ACTIVE > BLOOM_LIMIAR, 'Tinta UV acesa deve ficar acima de BLOOM_LIMIAR');
  assert.ok(BLOOM_SCALE.SHOT_TRACER > BLOOM_LIMIAR, 'tiros devem ficar acima de BLOOM_LIMIAR');
  assert.ok(HIERARCHY.PLAYERS > HIERARCHY.SHOTS_AND_HAZARDS);
  assert.ok(HIERARCHY.SHOTS_AND_HAZARDS > HIERARCHY.UV_AND_MOVEMENT);
  assert.ok(HIERARCHY.UV_AND_MOVEMENT > HIERARCHY.GRAFFITI_AND_DECOR);

  const prev = getArtQuality();
  assert.deepEqual([...QUALITY_LEVELS], ['baixa', 'media', 'alta']);
  assert.equal(setArtQuality('alta'), 'alta');
  assert.equal(getArtQuality(), 'alta');
  setArtQuality(prev);
});

test('iluminacao Etapa C: no maximo 6 PointLights reais (2 em baixa), nevoa leve e ajuste de brilho ao vivo', () => {
  const prevQ = getArtQuality();
  for (const map of [sandbox, treino]) {
    setArtQuality('alta');
    const sceneHigh = new THREE.Scene();
    const resHigh = applySubsoloLighting(sceneHigh, map);
    assert.ok(resHigh.pointLights.length >= 4 && resHigh.pointLights.length <= 6);
    assert.ok(sceneHigh.fog instanceof THREE.FogExp2);

    const baseSun = resHigh.sun.intensity;
    setArtAccessibility({ brightness: 1.2 });
    assert.ok(resHigh.sun.intensity > baseSun);
    setArtAccessibility({ brightness: 1.0 });

    setArtQuality('baixa');
    const sceneLow = new THREE.Scene();
    const resLow = applySubsoloLighting(sceneLow, map);
    assert.ok(resLow.pointLights.length <= 2);
  }
  setArtQuality(prevQ);
});

test('24 pecas ilustradas e 2 murais aprovados existem em public/art, sem repetir peca lado a lado', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  assert.equal(ILLUSTRATED_PIECES.length, 24);
  for (const p of ILLUSTRATED_PIECES) {
    const abs = path.join(root, 'public', p.url.replace(/^\//, ''));
    assert.ok(fs.existsSync(abs), `falta arquivo da peca: ${p.url}`);
  }
  for (const m of Object.values(HERO_MURALS)) {
    const abs = path.join(root, 'public', m.url.replace(/^\//, ''));
    assert.ok(fs.existsSync(abs), `falta arquivo do mural: ${m.url}`);
  }

  for (const map of [sandbox, treino]) {
    const panels = collectWallPanels(map.boxes);
    const placements = planIllustratedPlacements(panels, map.id);
    assert.ok(placements.length >= 24, `${map.id}: poucas pecas ilustradas (${placements.length})`);
    const uniqueUsed = new Set(placements.map((p) => p.pieceId));
    assert.ok(uniqueUsed.size >= 20, `${map.id}: baixa variedade de pecas (${uniqueUsed.size}/24)`);

    // Confere zero repeticao dentro do mesmo painel e em secoes vizinhas da mesma parede
    const byPanel = new Map();
    for (const pl of placements) {
      if (!byPanel.has(pl.panelKey)) byPanel.set(pl.panelKey, []);
      byPanel.get(pl.panelKey).push(pl.pieceId);
    }
    for (const [k, ids] of byPanel) {
      assert.equal(new Set(ids).size, ids.length, `peca repetida no mesmo painel ${k}`);
    }
    const prevByWall = new Map();
    for (const panel of panels) {
      const cur = byPanel.get(panel.key) ?? [];
      const prev = prevByWall.get(panel.wallGroupKey) ?? [];
      const overlap = cur.filter((id) => prev.includes(id));
      assert.deepEqual(overlap, [], `${map.id}: peca repetida lado a lado na parede ${panel.wallGroupKey}`);
      prevByWall.set(panel.wallGroupKey, cur);
    }

    const murals = getCuratedMurals(map.id);
    assert.ok(murals.length >= 2, `${map.id}: precisa ter os murais aprovados`);
  }
});
