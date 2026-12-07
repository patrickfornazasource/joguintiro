// F5-08: valida o modelo corredor cyberpunk e a integracao de remotePlayers (WebGPU-safe, sem ShaderMaterial).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ghostPlayers, bodyFillScale, resolveAnimState, detectWallSide, detectWallContact, detectRailRide, computeLandingStrength, RUNNER_CLIPS } from '../src/world/remotePlayers.js';
import { WEAPON_IDS, WEAPON_POSES, STATE_WEAPON_OFFSETS, remoteSwapPose, normalizeWeaponId, computeSafeWallHandTarget, WALL_HAND_CLEARANCE } from '../src/world/remoteWeapons.js';
import { sandbox } from '../shared/maps/sandbox.js';
import { treino } from '../shared/maps/treino.js';
import { PLAYER, PLAYER_COLORS } from '../shared/constants.js';
import * as THREE from 'three';
import { playerBox } from '../shared/combat/playerBox.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('F5-08: public/models/corredor.glb existe e usa compressao Meshopt', () => {
  const glbPath = path.join(ROOT, 'public/models/corredor.glb');
  assert.ok(fs.existsSync(glbPath), 'corredor.glb precisa existir em public/models/');
  const buf = fs.readFileSync(glbPath);
  assert.equal(buf.subarray(0, 4).toString('ascii'), 'glTF', 'cabecalho glTF binario valido');
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const exts = gltf.extensionsUsed ?? [];
  assert.ok(exts.includes('EXT_meshopt_compression'), 'GLB precisa usar EXT_meshopt_compression');
  const nodeNames = (gltf.nodes ?? []).map((n) => n.name);
  for (const part of ['Head', 'Upper', 'LegL', 'LegR']) {
    assert.ok(nodeNames.includes(`Runner${part}`), `falta malha Runner${part} no GLB`);
    assert.ok(nodeNames.includes(`Runner${part}Neon`), `falta malha Runner${part}Neon no GLB`);
    assert.ok(nodeNames.includes(`Runner${part}Outline`), `falta malha Runner${part}Outline no GLB`);
  }
});

test('F5-08: remotePlayers.js usa apenas materiais padrao (sem ShaderMaterial nem onBeforeCompile)', () => {
  const code = fs.readFileSync(path.join(ROOT, 'src/world/remotePlayers.js'), 'utf8');
  assert.ok(!code.includes('ShaderMaterial'), 'nao pode usar ShaderMaterial (migracao WebGPU)');
  assert.ok(!code.includes('onBeforeCompile'), 'nao pode usar onBeforeCompile (migracao WebGPU)');
  assert.ok(code.includes('MeshStandardMaterial'), 'deve usar MeshStandardMaterial padrao');
  assert.ok(code.includes('MeshoptDecoder'), 'deve decodificar GLB com MeshoptDecoder');
});

test('F5-08: ghostPlayers preserva um jogador em pe e um agachado com alturas exatas de playerBox', () => {
  const g = ghostPlayers({ x: 0, y: 0, z: 0, yaw: 0 });
  assert.equal(g.players.length, 2);
  assert.equal(g.roster.length, 2);
  assert.equal(playerBox(g.players[0]).height, PLAYER.HEIGHT);
  assert.equal(playerBox(g.players[1]).height, PLAYER.CROUCH_HEIGHT);
});

test('Animacao jogadores: corredor.glb tem esqueleto, 12 clipes, morph de contorno e fica abaixo de 1.6 MB', () => {
  const glbPath = path.join(ROOT, 'public/models/corredor.glb');
  const buf = fs.readFileSync(glbPath);
  assert.ok(buf.length <= 1.6 * 1024 * 1024, `corredor.glb acima do orcamento (${(buf.length / 1024).toFixed(1)} KB)`);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  assert.ok((gltf.skins ?? []).length >= 1, 'corredor.glb precisa de skin/esqueleto');
  assert.ok(gltf.skins[0].joints.length >= 15, 'esqueleto precisa de pelo menos 15 ossos');
  const animNames = (gltf.animations ?? []).map((a) => a.name);
  for (const clip of RUNNER_CLIPS) {
    assert.ok(animNames.includes(clip), `falta clipe de animacao ${clip} no GLB`);
  }
  const upperMeshIdx = (gltf.nodes ?? []).find((n) => n.name === 'RunnerUpper')?.mesh;
  const targetNames = gltf.meshes?.[upperMeshIdx]?.extras?.targetNames ?? [];
  assert.ok(targetNames.includes('MaoAbertaL') && targetNames.includes('MaoAbertaR'), 'RunnerUpper precisa de shape keys MaoAbertaL/R');
});

test('Animacao jogadores: resolveAnimState cobre todos os estados replicados sem tremedeira', () => {
  assert.equal(resolveAnimState({ vel: { x: 0, y: 0, z: 0 }, onGround: true, low: false, wallrun: false, dead: false }), 'Idle');
  assert.equal(resolveAnimState({ vel: { x: 2.5, y: 0, z: 0 }, onGround: true, low: false, wallrun: false, dead: false }), 'Walk');
  assert.equal(resolveAnimState({ vel: { x: 8.0, y: 0, z: 0 }, onGround: true, low: false, wallrun: false, dead: false }), 'Run');
  assert.equal(resolveAnimState({ vel: { x: 4.3, y: 0, z: 0 }, onGround: true, low: false, wallrun: false, dead: false }, { prevState: 'Run' }), 'Run');
  assert.equal(resolveAnimState({ vel: { x: 0, y: 4.0, z: 0 }, onGround: false, low: false, wallrun: false, dead: false }), 'Jump');
  assert.equal(resolveAnimState({ vel: { x: 0, y: -3.0, z: 0 }, onGround: false, low: false, wallrun: false, dead: false }), 'Fall');
  assert.equal(resolveAnimState({ vel: { x: 0, y: 0, z: 0 }, onGround: true, low: true, wallrun: false, dead: false }), 'Crouch');
  assert.equal(resolveAnimState({ vel: { x: 2.2, y: 0, z: 0 }, onGround: true, low: true, wallrun: false, dead: false }), 'CrouchWalk');
  assert.equal(resolveAnimState({ vel: { x: 9.0, y: 0, z: 0 }, onGround: true, low: true, wallrun: false, dead: false }), 'Slide');
  assert.equal(resolveAnimState({ vel: { x: 8.0, y: 0, z: 0 }, onGround: false, low: false, wallrun: true, dead: false }, { wallSide: 'L' }), 'WallrunL');
  assert.equal(resolveAnimState({ vel: { x: 8.0, y: 0, z: 0 }, onGround: false, low: false, wallrun: true, dead: false }, { wallSide: 'R' }), 'WallrunR');
  assert.equal(resolveAnimState({ vel: { x: 8.0, y: 0, z: 0 }, onGround: true, low: false, wallrun: false, dead: true }), 'Die');
});

test('Animacao jogadores: detectWallSide distingue parede a esquerda e a direita no mapa', () => {
  const map = {
    boxes: [
      { min: { x: -2.0, y: 0, z: -5 }, max: { x: -0.5, y: 4, z: 5 } },
      { min: { x: 2.5, y: 0, z: -5 }, max: { x: 3.5, y: 4, z: 5 } },
    ],
  };
  assert.equal(detectWallSide({ pos: { x: 0, y: 0, z: 0 }, yaw: 0 }, map), 'L');
  assert.equal(detectWallSide({ pos: { x: 2.0, y: 0, z: 0 }, yaw: 0 }, map), 'R');
});

test('Armas remotas: 4 armas configuradas com grip, guarda-mao, cano e materiais WebGPU-safe', () => {
  const code = fs.readFileSync(path.join(ROOT, 'src/world/remoteWeapons.js'), 'utf8');
  assert.ok(!code.includes('ShaderMaterial'), 'remoteWeapons nao pode usar ShaderMaterial');
  assert.ok(!code.includes('onBeforeCompile'), 'remoteWeapons nao pode usar onBeforeCompile');
  for (const id of WEAPON_IDS) {
    const p = WEAPON_POSES[id];
    assert.ok(p && p.grip.length === 3 && p.forend.length === 3 && p.muzzle.length === 3, `pose completa para ${id}`);
  }
  for (const st of ['Idle', 'Walk', 'Run', 'Jump', 'Fall', 'Crouch', 'Slide', 'WallrunL', 'WallrunR']) {
    assert.ok(STATE_WEAPON_OFFSETS[st], `ajuste de arma para estado ${st}`);
  }
  assert.equal(normalizeWeaponId('sniper'), 'sniper');
  assert.equal(normalizeWeaponId('desconhecida'), 'rifle');
});

test('Armas remotas: remoteSwapPose guarda na primeira metade, troca no meio e saca na segunda', () => {
  const start = remoteSwapPose(0);
  const stow = remoteSwapPose(0.25);
  const mid = remoteSwapPose(0.5);
  const draw = remoteSwapPose(0.75);
  const end = remoteSwapPose(1.0);
  assert.equal(start.y, 0);
  assert.equal(stow.swapped, false);
  assert.ok(stow.y < 0 && stow.leftFactor < 1, 'guardando desce a arma e solta mao esquerda');
  assert.equal(mid.swapped, true);
  assert.ok(draw.swapped && draw.y < 0, 'sacando traz arma nova de baixo');
  assert.equal(end.y, 0);
  assert.equal(end.leftFactor, 1);
});

test('Movimento 3p: detectWallContact retorna ponto na superficie da parede, detectRailRide e computeLandingStrength funcionam', () => {
  const map = {
    boxes: [
      { min: { x: -2.0, y: 0, z: -5 }, max: { x: -0.5, y: 4, z: 5 } },
      { type: 'rail', min: { x: 4.9, y: 1.0, z: -4 }, max: { x: 5.1, y: 1.1, z: 4 } },
    ],
  };
  const wc = detectWallContact({ pos: { x: 0, y: 0, z: 0 }, yaw: 0 }, map);
  assert.equal(wc.side, 'L');
  assert.ok(wc.point && Math.abs(wc.point.x - (-0.5)) < 1e-4, 'ponto de contato deve ficar na face da parede');

  assert.equal(detectRailRide({ pos: { x: 5.0, y: 1.15, z: 0 }, vel: { x: 0, y: 0, z: -9 }, onGround: false, wallrun: false, dead: false }, map), true);
  assert.equal(detectRailRide({ pos: { x: 5.0, y: 1.15, z: 0 }, vel: { x: 0, y: 0, z: -9 }, onGround: true, wallrun: false, dead: false }, map), false);

  assert.equal(computeLandingStrength(2.0), 0);
  assert.ok(computeLandingStrength(7.0) > 0.2 && computeLandingStrength(7.0) < 0.6);
  assert.equal(computeLandingStrength(20.0), 1.0);
});

test('IK de parede: palma para fora da face real com folga e nunca cruza a parede (treino estacao 5 e Sandbox)', () => {
  // Estacao 5 do treino: paredes reais em x=76.0 (face +X) e x=78.0 (face -X).
  const cDir = detectWallContact({ pos: { x: 76.38, y: 0.72, z: -5.2 }, yaw: Math.PI }, treino);
  assert.equal(cDir.side, 'R');
  assert.ok(Math.abs(cDir.point.x - 76.0) < 1e-4 && cDir.normal.x === 1);
  const tDir = computeSafeWallHandTarget(cDir, { x: 76.55, y: 1.9, z: -5.2 });
  assert.ok(tDir.x >= 76.0 + WALL_HAND_CLEARANCE - 1e-4, 'mao direita nao pode entrar na parede x=76');

  const cEsq = detectWallContact({ pos: { x: 77.62, y: 0.72, z: -6.4 }, yaw: Math.PI }, treino);
  assert.equal(cEsq.side, 'L');
  assert.ok(Math.abs(cEsq.point.x - 78.0) < 1e-4 && cEsq.normal.x === -1);
  const tEsq = computeSafeWallHandTarget(cEsq, { x: 77.45, y: 1.9, z: -6.4 });
  assert.ok(tEsq.x <= 78.0 - WALL_HAND_CLEARANCE + 1e-4, 'mao esquerda nao pode entrar na parede x=78');

  // Parede real do Sandbox (x=18, face leste em x=18.25, z=-12..4).
  const cSb = detectWallContact({ pos: { x: 18.65, y: 1.0, z: -4.0 }, yaw: 0 }, sandbox);
  assert.equal(cSb.side, 'L');
  assert.ok(Math.abs(cSb.point.x - 18.25) < 1e-4 && cSb.normal.x === 1);
  // Mesmo com ombro longe (parede fora de alcance natural), a mao fica limitada e nunca atravessa.
  const tFar = computeSafeWallHandTarget(cSb, { x: 19.2, y: 2.2, z: -4.0 });
  assert.ok(tFar.x >= 18.25 + WALL_HAND_CLEARANCE - 1e-4);
  assert.ok(Math.hypot(tFar.x - 19.2, tFar.y - 2.2, tFar.z + 4.0) <= 0.52);
});

test('corpo: cores escuras em cinza (rosa, vermelho) levam todo o preenchimento; claras levam menos (sem pastel)', () => {
  const s = (hex) => bodyFillScale(new THREE.Color(hex));
  assert.equal(s('#ff2bd6'), 1);
  assert.equal(s('#ff2a3d'), 1);
  assert.ok(s('#7dff3a') < 0.4 && s('#22f2ff') < 0.4 && s('#f4f4ff') < 0.4);
  for (const hex of PLAYER_COLORS) {
    const v = s(hex);
    assert.ok(v >= 0.2 && v <= 1, hex);
  }
});
