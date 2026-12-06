// F5-08: valida o modelo corredor cyberpunk e a integracao de remotePlayers (WebGPU-safe, sem ShaderMaterial).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ghostPlayers } from '../src/world/remotePlayers.js';
import { PLAYER } from '../shared/constants.js';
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
