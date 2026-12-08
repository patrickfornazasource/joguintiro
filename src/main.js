import * as THREE from 'three';
import { PHYSICS, PLAYER, DEMO, VIEW, MOVE, CHARGE, WEAPONS, TARGETS, HEALTH, NET, UV } from '../shared/constants.js';
import { rifleDamage, WEAPON_NAMES } from '../shared/combat/weapons.js';
import { createTracers } from './world/tracers.js';
import { applyDamage } from '../shared/combat/health.js';
import { createTargets, stepTarget, resolveTargetCount } from '../shared/combat/targets.js';
import { createTargetMeshes } from './world/targets.js';
import { createProjectileMeshes } from './world/projectiles.js';
import { createViewmodel } from './world/viewmodel.js';
import { createAuraLayer } from './world/aura.js';
import { createPaintTrailLayer } from './world/paintTrail.js';
import { trailColorOf } from '../shared/uv/trail.js';
import { createLoop } from './core/loop.js';
import { attachInput, ACTIONS } from './core/input.js';
import { createDebugPanel, createRateCounter } from './ui/debug.js';
import { getMap } from '../shared/maps/index.js';
import { validateMap } from '../shared/maps/format.js';
import { createUvPaint, stepUvPaint, resetUvPaint, uvPaintSummary, lightAllUv, uvWarnState } from '../shared/uv/paint.js';
import { playerAura } from '../shared/uv/aura.js';
import { applyUvState, stepUvMirror } from '../shared/uv/sync.js';
import { addUvChargeBonus } from '../shared/combat/charge.js';
import { createUvPaintLayer } from './world/uvPaint.js';
import { iniciarEfeitosVisuais } from './world/visualFx.js';
import { createMapMeshes } from './world/mapRenderer.js';
import { iniciarKtx2 } from './world/ktx2.js';
import { createGameRenderer, createPosProcessamento, isSoftwareRenderer } from './world/posProcessamento.js';
import { useLowQualityIfNotChosen, getArtQuality, onArtSettingsChange } from './config/artPalette.js';
import { installHudStyle } from './ui/hudStyle.js';
import { HUD_THEME } from './config/hudTheme.js';
import { comoNoWebGLEmTudo } from './world/semTonsDeFilme.js';
import { applySubsoloLighting } from './world/subsoloLighting.js';
import { montarArDoGalpao } from './world/nevoaFeixes.js';
import { createScenarioAnim } from './world/scenarioAnim.js';
import { createLocalPlayer, resolveSensitivity, resolveFov } from './player/localPlayer.js';
import { createStartScreen } from './ui/startScreen.js';
import { createHud } from './ui/hud.js';
import { createCombatHud, deathCauseText } from './ui/combatHud.js';
import { createDamageNumberLayer } from './ui/damageNumbers.js';
import { createSigns, createFloorMarks } from './world/signs.js';
import { createCircuitTimer, createTimerDisplay } from './ui/timer.js';
import { isTuningEnabled, loadTuning, createTuningPanel } from './ui/tuning.js';
import { createSounds } from './audio/sounds.js';
import { createNeonCube } from './world/cuboNeon.js';
import { createNetClient, resolveOnline, resolveName, resolveKnockback, knockbackLabel, roomStatus, remoteTargets, scrubRemoteHits, applyServerCombat } from './net/client.js';
import { generateRoomCode, roomUrl, inviteUrl } from '../shared/net/roomCode.js';
import { playerState } from '../shared/net/snapshot.js';
import { createRemotePlayers, ghostPlayers } from './world/remotePlayers.js';
import { watchStartupErrors } from './ui/startupError.js';
import { createScoreboardPanel, exampleScoreboard, createScoreStrip } from './ui/scoreboard.js';
import { createKillFeed, killFeedLine } from './ui/killFeed.js';
import { scoreboardView } from '../shared/net/scoreboard.js';

// Erro antes do primeiro quadro (ex.: o navegador não deixa usar a placa de vídeo): mostra um aviso
// na tela em vez de deixar tudo preto.
watchStartupErrors();

const canvas = document.getElementById('game');

// F5-10: WebGPU, com reserva automática em WebGL2 quando o navegador não tem WebGPU.
const { renderer, kind: rendererKind } = await createGameRenderer(canvas);
window.__RENDERIZADOR = rendererKind; // npm run shot e npm run desempenho mostram qual foi usado
// Desenho por software (CI, máquina sem placa): qualidade baixa se ninguém escolheu outra, antes de
// montar o mapa e carregar os modelos (texturas menores; o jogo abre bem mais rápido).
if (isSoftwareRenderer(renderer)) useLowQualityIfNotChosen();
// Texturas comprimidas na placa (KTX2), fora da qualidade baixa; sem suporte, ficam os webp/glb originais.
iniciarKtx2(renderer);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x101014);

// Mapa escolhido por ?mapa=<id> no endereço (padrão: sandbox).
const mapId = new URLSearchParams(window.location.search).get('mapa');
const mapFile = getMap(mapId);
if (mapId && mapId !== mapFile.id) console.warn(`Mapa "${mapId}" não existe; usando "${mapFile.id}".`);
const check = validateMap(mapFile);
if (!check.ok) throw new Error(`Mapa "${mapFile.id}" inválido: ${check.errors.join('; ')}`);
// Para jogar: cópia do mapa com o estado da Tinta UV (F4-02), tudo apagado (invisível e sem colisão).
// As auras de luz negra acendem os blocos a cada passo (stepUvPaint, mais abaixo).
const uvPaint = createUvPaint(mapFile);
const map = uvPaint.map;
// ?ver-uv=1 (F4-07): mostra os blocos de Tinta UV apagados como contorno roxo (para quem monta mapa).
const showUv = new URLSearchParams(window.location.search).get('ver-uv') === '1';
scene.add(createMapMeshes(map, { showUv }));
const uvLayer = createUvPaintLayer(scene, uvPaint); // blocos de Tinta UV acesos (F4-02)
scene.add(createSigns(map)); // placas com o nome de cada estação (mapa de treino)
scene.add(createFloorMarks(map)); // marcas no chão (faixas do cronômetro, entrada do túnel)
console.info(`LUZ NEGRA: mapa "${map.name}" (${map.boxes.length} caixas)`);

// Câmera em primeira pessoa (posição e direção vêm do jogador local a cada quadro).
const camera = new THREE.PerspectiveCamera(VIEW.FOV, window.innerWidth / window.innerHeight, 0.05, 500);
camera.rotation.order = 'YXZ'; // gira primeiro para os lados (yaw), depois para cima/baixo (pitch)

// Cubo girando no alto do centro do mapa: sinal visual de que o jogo está rodando (F0-01). Desde o
// polimento da F5, com o acabamento de luz negra (armação, neon e núcleo). Só visual, sem colisão.
const cube = createNeonCube();
cube.position.set(0, 3, 0);
scene.add(cube);

// Luzes de subsolo, zonas de cor LED e claridade base (F5-05 / Etapa C)
applySubsoloLighting(scene, map, renderer);

// Ar do galpão: névoa de altura e feixes de luz (baixa e ?reduzir=1: simples; ?nevoa=0 desliga).
montarArDoGalpao(scene, map);

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', onResize);

// Teclado e mouse. Clique na tela trava o ponteiro; Esc solta.
const input = attachInput({ canvas });
// Em desenvolvimento, deixa a entrada acessível no console do navegador para depuração.
if (import.meta.env.DEV) window.__input = input;

// Painel de depuração: F3 liga e desliga; ?debug=1 no endereço já abre ligado.
const debug = createDebugPanel();

// Sensibilidade do mouse: ?sens=0.003 no endereço muda e fica salva.
let storage = null;
try {
  storage = window.localStorage;
} catch {
  storage = null;
}
// Modo online (F3-01): só com ?sala=<código> no endereço; ?nome=Ana escolhe o nome.
// Sem ?sala= o jogo fica sozinho como antes e nem tenta falar com o servidor.
// F3-08: o botão "Criar sala" gera um código, põe ?sala= no endereço (sem recarregar) e entra.
// F3-02: a sala usa o mapa de quem entrou primeiro; se for outro, recarrega com ?mapa= certo.
function switchToRoomMap(roomMapId) {
  if (getMap(roomMapId).id !== roomMapId || roomMapId === map.id) return;
  const url = new URL(window.location.href);
  url.searchParams.set('mapa', roomMapId);
  window.location.replace(url.toString());
}
let netClient = null;
let remotePlayers = null; // F3-02/F3-04: bonecos dos outros jogadores (criados ao entrar na primeira sala)
function joinRoom(room) {
  netClient?.close();
  // F3-06: ?empurrao=1 no endereço de quem cria a sala liga o empurrão ao levar dano para a sala toda.
  netClient = createNetClient({ room, name: resolveName(window.location.search, storage), map: map.id, onMap: switchToRoomMap, empurrao: resolveKnockback(window.location.search) });
  remotePlayers ??= createRemotePlayers(scene, { map });
  if (import.meta.env.DEV) window.__net = netClient;
}
function createRoom() {
  const code = generateRoomCode();
  window.history.replaceState(null, '', roomUrl(window.location.href, code));
  joinRoom(code);
}
const online = resolveOnline(window.location.search, storage);
if (online) joinRoom(online.room);

const sensitivity = resolveSensitivity(window.location.search, storage);
// Campo de visão base: ?fov=100 no endereço muda e fica salvo (F1-18).
const fovBase = resolveFov(window.location.search, storage);

// Jogador local no primeiro ponto de nascimento do mapa.
// ?spawn=N começa na estação N (1 = primeiro ponto de nascimento do mapa).
const spawnParam = Number(new URLSearchParams(window.location.search).get('spawn'));
const spawnIndex = Number.isInteger(spawnParam) && spawnParam >= 1 && spawnParam <= map.spawns.length ? spawnParam - 1 : 0;
// F3-04: ?fantasma=1 (só sem sala, para a captura de tela) mostra dois jogadores remotos falsos.
const ghosts = !online && new URLSearchParams(window.location.search).get('fantasma') === '1' ? ghostPlayers(map.spawns[spawnIndex]) : null;
if (ghosts) remotePlayers ??= createRemotePlayers(scene, { map });
// Painel de ajuste ao vivo (F1-20): só com ?ajuste=1. Os números do movimento viram uma cópia
// editável (com os valores salvos neste navegador); sem ?ajuste=1, vale sempre o padrão.
const tuningOn = isTuningEnabled(window.location.search);
const tuning = tuningOn ? loadTuning(storage) : null;
// Alvos de treino (F2-05): ?alvos=N no endereço; sem ele, alguns no treino e nenhum no Sandbox.
const targetsCfg = tuning ? tuning.targets : TARGETS;
// F3-02: na sala online os alvos ficam desligados (só jogadores de verdade).
const targets = createTargets(map, online ? 0 : resolveTargetCount(window.location.search, map, targetsCfg), { cfg: targetsCfg, move: tuning ? tuning.cfg : MOVE });
const me = createLocalPlayer({ map, sensitivity, fovBase, spawnIndex, move: tuning ? tuning.cfg : MOVE, chargeCfg: tuning ? tuning.charge : CHARGE, weaponsCfg: tuning ? tuning.weapons : WEAPONS, targets, healthCfg: tuning ? tuning.health : HEALTH });
const tuningPanel = tuning ? createTuningPanel({ cfg: tuning.cfg, charge: tuning.charge, weapons: tuning.weapons, targets: tuning.targets, health: tuning.health, storage, loaded: tuning.loaded }) : null;
if (tuningPanel) {
  // Na fase de captura: os controles do painel (lil-gui) seguram as teclas apertadas neles,
  // e o F4 precisa funcionar também com o foco dentro do painel.
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'F4') return;
    e.preventDefault();
    if (!e.repeat) tuningPanel.toggle();
  }, true);
}
// Em desenvolvimento, o jogador local fica acessível no console (depuração e testes visuais).
if (import.meta.env.DEV) window.__me = me;
if (import.meta.env.DEV) window.__targets = targets;
// Sons sintetizados (F2-11): só começam depois do primeiro clique (regra do navegador).
const sounds = createSounds({ storage });
window.addEventListener('pointerdown', () => sounds.unlock(), true);
if (import.meta.env.DEV) window.__sounds = sounds;
// Estilo do HUD (art/hud-1): tema em src/config/hudTheme.js. ?reduzir=1 e a qualidade baixa mudam o HUD também.
// O ?reduzir=1 entra mais abaixo, depois que os efeitos visuais decidem me.reduceFx.
const hudStyle = installHudStyle({ quality: getArtQuality() });
onArtSettingsChange((s) => hudStyle.setMode({ quality: s.quality }));
const startScreen = createStartScreen({
  canvas,
  extra: tuningOn ? [['F4', 'painel de ajuste do movimento']] : [],
  sound: sounds,
  rooms: {
    onCreate: createRoom,
    getInviteLink: () => (netClient ? inviteUrl(window.location.href, netClient.room) : null),
  },
});
const hud = createHud();
const combatHud = createCombatHud(); // F2-04: Carga em tiros, vida, dano do próximo tiro, marcador de acerto
const damageNumbers = createDamageNumberLayer({ motion: () => hudStyle.motion }); // número de dano flutuante perto do alvo atingido
// F3-07: placar (segurar Tab) e feed de abates. Com ?fantasma=1 (sem sala), um placar e um feed de
// exemplo para a captura de tela; o feed de exemplo fica parado na tela.
const scoreboardPanel = createScoreboardPanel();
const killFeed = createKillFeed();
const example = ghosts ? exampleScoreboard(ghosts.roster) : null;
if (example) for (const d of example.deaths) killFeed.add(d, example.roster);
// Placar curto no topo (HUD B2): sua posição e abates na sala; 4 vezes por segundo basta.
const scoreStrip = createScoreStrip();
let scoreStripWait = 0;
function updateScoreStrip(dt) {
  scoreStripWait -= dt;
  if (scoreStripWait > 0) return;
  scoreStripWait = 0.25;
  if (netClient) {
    const v = netClient.state.view;
    scoreStrip.update(netClient.inRoom ? scoreboardView(v.players, netClient.state.scores, v.selfId) : null);
  } else {
    scoreStrip.update(example ? scoreboardView(example.roster, example.scores, example.selfId) : null);
  }
}
function updateScoreboard() {
  if (!input.isDown('scoreboard')) {
    scoreboardPanel.hide();
    return;
  }
  if (netClient) {
    const v = netClient.state.view;
    const rows = scoreboardView(v.players, netClient.state.scores, v.selfId);
    scoreboardPanel.show(rows, { title: `PLACAR, sala ${netClient.room}`, note: netClient.inRoom ? '' : 'sem conexão com o servidor' });
  } else if (example) {
    scoreboardPanel.show(scoreboardView(example.roster, example.scores, example.selfId), { title: 'PLACAR (EXEMPLO)', note: 'exemplo para a captura de tela, sem servidor' });
  } else {
    scoreboardPanel.show([], { note: 'jogo sozinho: o placar conta na sala online (botão Criar sala)' });
  }
}
// Ponto do mundo para pixels da tela (null atrás da câmera), sem criar objetos a cada quadro.
const projected = new THREE.Vector3();
const screenPoint = { x: 0, y: 0 };
function projectToScreen(p) {
  projected.set(p.x, p.y, p.z).project(camera);
  if (projected.z > 1 || projected.z < -1) return null;
  screenPoint.x = (projected.x * 0.5 + 0.5) * window.innerWidth;
  screenPoint.y = (-projected.y * 0.5 + 0.5) * window.innerHeight;
  return screenPoint;
}
// Cronômetro do circuito (só em mapas com faixas de largada e chegada).
const circuit = map.timer ? createCircuitTimer(map.timer, { mapId: map.id, storage }) : null;
const timerDisplay = circuit ? createTimerDisplay() : null;
// R: volta para a estação (ponto de nascimento) mais perto.
window.addEventListener('keydown', (e) => {
  if (e.code !== 'KeyR' || e.repeat || !input.isLocked()) return;
  me.respawnNearest();
  circuit?.reset();
});
// F: inspeciona a arma na tela (~2 s, só visual; cancela ao atirar ou mover forte).
window.addEventListener('keydown', (e) => {
  if (e.code !== 'KeyF' || e.repeat || me.dead) return;
  const tag = e.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
  viewmodel.triggerInspect();
});
const deg = (rad) => Math.round((rad * 180) / Math.PI);
const tracers = createTracers(scene);
const targetMeshes = createTargetMeshes(scene, targets);
const projectileMeshes = createProjectileMeshes(scene); // Lata (F2-07)
const viewmodel = createViewmodel(); // arma na tela (F2-10)
if (import.meta.env.DEV) window.__vm = viewmodel;
// F5-01: o quadro inteiro (cena, linhas de velocidade e arma) sai do pós-processamento.
// Desenho por software (CI, máquina sem placa): reserva rápida sem pós; ?pos=1 liga o pós mesmo assim.
const softwareGpu = isSoftwareRenderer(renderer);
const semPos = softwareGpu && new URLSearchParams(window.location.search).get('pos') !== '1';
window.__SOFTWARE = softwareGpu;
const post = createPosProcessamento({ renderer, scene, camera, viewmodel, semPos });
// F4-01: aura de luz negra (a do jogador, com luz roxa, e a de cada outro jogador da sala).
const auras = createAuraLayer(scene);
// F4-05: rastro de pichação de cada jogador (o meu e o de cada outro lugar da sala).
const paintTrails = createPaintTrailLayer(scene);
const scenarioAnim = createScenarioAnim(scene, map, { storage }); // animações sutis do cenário neon (falha LED, poeira, vapor, pingos)
paintTrails.prepare(true); // aparece só no preparo, para o desenho do rastro ficar pronto ao abrir
auras.prepare(true); // aparece só no preparo abaixo, para o desenho dela ficar pronto ao abrir
uvLayer.prepare(true); // a Tinta UV acesa também (F4-02)
// Monta agora todos os programas de desenho (paredes, alvos, traço, lata, explosão, armas na tela,
// pós-processamento). Sem isso, o navegador montava um programa novo no meio do jogo (no primeiro
// tiro, na primeira explosão ou ao renascer num canto do mapa ainda não visto) e o quadro travava.
// Um desenho de preparo com o mapa inteiro (sem cortar o que está fora da tela): as formas e as
// imagens das placas vão para a placa de vídeo já ao abrir, e não ao renascer num canto novo.
// F5-10: os véus transparentes misturam como no WebGL antigo (src/world/semTonsDeFilme.js).
comoNoWebGLEmTudo(scene);
comoNoWebGLEmTudo(viewmodel.scene);
const culled = [];
scene.traverse((o) => {
  if (o.frustumCulled) {
    culled.push(o);
    o.frustumCulled = false;
  }
});
post.render();
for (const o of culled) o.frustumCulled = true;
auras.prepare(false);
paintTrails.prepare(false);
uvLayer.prepare(false);
tracers.warmup(post.compiler, camera);
projectileMeshes.warmup(post.compiler, camera);
viewmodel.warmup(renderer, scene, post.compiler);
viewmodel.loadAssets(renderer, scene, post.compiler);
// Conferência automática (npm run shot -- --morrer N): ?teste=1 no endereço deixa o script matar o
// jogador e ler quantos objetos e programas de desenho existem, para pegar acúmulo a cada morte.
if (new URLSearchParams(window.location.search).get('teste') === '1') {
  window.__teste = {
    /** Mata o jogador como um dano de fora (ex.: servidor). */
    kill: () => applyDamage(me.player, me.player.health + 1),
    /** Contagens de agora: tudo que cresce sem parar a cada morte é vazamento. */
    stats() {
      let objects = 0;
      scene.traverse(() => objects++);
      const vm = { objects: 0 };
      viewmodel.scene.traverse(() => vm.objects++);
      return {
        objects,
        viewmodelObjects: vm.objects,
        programs: renderer.info.memory.programs,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        effects: tracers.count + projectileMeshes.count,
        domNodes: document.getElementsByTagName('*').length,
        deaths: me.deaths,
        dead: me.dead,
        frames: window.__FRAMES ?? 0,
      };
    },
    /** Quantas auras de luz negra estão aparecendo (F4-01, npm run shot -- --conferir-aura). */
    auras: () => auras.visibleCount,
    /** Quantos blocos de Tinta UV acesos aparecem (F4-02, npm run shot -- --conferir-uv). */
    uvLit: () => uvLayer.visibleCount,
    /**
     * Mantém a velocidade do jogador em `vel` a cada passo da física (F4-05: a captura corre igual em
     * máquina lenta). `null` solta.
     */
    holdVel: (vel) => {
      heldVel = vel;
    },
    /** Quantas marcas do rastro de pichação aparecem (F4-05, npm run shot -- --conferir-rastro). */
    trailMarks: () => paintTrails.visibleMarks,
    /**
     * Prende todos os blocos de Tinta UV acesos com `time` segundos para apagar (F4-04, npm run
     * shot -- --conferir-aviso-uv): congela o piscar numa fase para a foto. `null` solta.
     */
    uvHold: (time) => {
      uvHoldTime = time;
    },
    /** Quantos blocos de Tinta UV acesos aparecem na parte fraca do piscar (F4-04). */
    uvDim: () => uvLayer.dimCount,
    /** Põe o jogador em `pos` com velocidade `vel` (F4-03 e F4-06: testes da Tinta UV). */
    place: (pos, vel) => {
      Object.assign(me.player.pos, pos);
      Object.assign(me.player.vel, vel);
    },
    /** Onde o jogador está (pés), para conferir se um bloco de Tinta UV segura. */
    where: () => ({ ...me.player.pos }),
    /** Carga agora e troca da Carga (F4-06: o bônus só aparece se couber). */
    charge: () => me.charge.value,
    setCharge: (v) => {
      me.charge.value = v;
    },
    /** Texto do aviso "+N Carga" na tela ('' sem aviso, F4-06). */
    chargeNote: () => combatHud.chargeNote.text,
    /** Tempo que falta de cada bloco de Tinta UV (s), e se veio do servidor (F4-03). */
    uv: () => ({ timers: uvPaint.timers.slice(), server: !!netClient?.inRoom }),
    /** Estado dos jogadores remotos e métricas da mão na parede (só com ?teste=1). */
    remotes: () => remotePlayers?.describe() ?? [],
    /** Ajusta olhar da câmera (yaw, pitch em rad) para capturas de conferência (só com ?teste=1). */
    aim: (yaw, pitch) => {
      if (Number.isFinite(yaw)) me.look((me.yaw - yaw) / me.sensitivity, 0);
      if (Number.isFinite(pitch)) me.look(0, (me.pitch - pitch) / me.sensitivity);
    },
    /** Resumo das animações do cenário neon (falhas LED, poeira, vapor, pingos, ?reduzir=1). */
    scenarioAnim: () => scenarioAnim.summary(),
    /** Tela do relógio do pulso e o número do HUD (devem ser iguais), triângulos e redesenhos. */
    relogio: () => {
      const r = viewmodel.bracos.relogio;
      return { ...r.display, hud: hud.text, hudTier: hud.tier, triangles: r.triangles, redraws: r.redraws, ready: r.ready };
    },
  };
}
iniciarEfeitosVisuais({ renderer, camera, me, uvLayer, uvAuras, viewmodel, debug, storage, tracers, netClient, post, scene, targets, ghosts, map }); // F5-06, F5-07, F5-09, F5-01 e F5-11 (Executor)
hudStyle.setMode({ reduce: me.reduceFx }); // HUD sem piscar nem tremor com ?reduzir=1 (art/hud-1)
let lastFrame = performance.now();
// Diagnóstico do mouse no F3 (bug relatado: câmera travada na corrida na parede).
let lastFrameMouse = { x: 0, y: 0 };
let mouseSeen = 0;
const mouseRate = createRateCounter();

// Nomes das ações em português, só para exibir no painel.
const ACTION_LABELS = {
  forward: 'frente',
  back: 'trás',
  left: 'esquerda',
  right: 'direita',
  jump: 'pulo',
  crouch: 'agachar',
  dash: 'dash',
  fire: 'tiro',
  altFire: 'tiro alternativo',
  scoreboard: 'placar',
  weapon1: 'arma 1',
  weapon2: 'arma 2',
  weapon3: 'arma 3',
  weapon4: 'arma 4',
};
const keyText = (k) => (k ? `${k.code || '(sem código)'} / ${k.key === ' ' ? 'Espaço' : k.key}` : '-');
// F3-05: último dano que levei na sala online (painel F3; a direção é para a F3-06).
let lastDamageTaken = null;
// F4-02: renascer no jogo sozinho volta com toda a Tinta UV apagada.
let uvRespawns = me.respawns;
// F4-06: último bônus de Carga da Tinta UV (painel F3).
let lastUvBonus = null;
// F4-04: só para a captura automática (?teste=1, window.__teste.uvHold): tempo fixo para apagar.
let uvHoldTime = null;
// F4-05: só para a captura automática (?teste=1, window.__teste.holdVel): velocidade fixa a cada passo.
let heldVel = null;
/** Arma do passo anterior, para o som de troca de arma (F5). */
let lastWeaponId = null;

/**
 * Auras de luz negra que acendem a Tinta UV neste passo (F4-02): a do jogador, a dos alvos de
 * treino (se estiverem rápidos) e a dos outros jogadores da sala, como desenhados (100 ms no
 * passado). Com ?fantasma=1, a dos jogadores falsos da captura. Mortos não têm aura.
 */
function uvAuras() {
  const list = [playerAura(me.player)];
  for (const t of targets) list.push(playerAura(t));
  const others = netClient ? netClient.others() : ghosts?.players ?? [];
  for (const o of others) if (o?.pos && o.vel) list.push(playerAura(o));
  return list;
}

/**
 * F4-06: acendi o bloco `block` (sozinho: a minha aura acendeu; na sala: o servidor avisou). Soma o
 * bônus de Carga com os limites (shared/combat/charge.js) e mostra "+N Carga".
 */
function onUvLit(block) {
  const got = addUvChargeBonus(me.charge, block, UV, me.chargeCfg);
  lastUvBonus = { block, got };
  if (got > 0) combatHud.chargeBonus(got);
}

/**
 * F4-03: na sala, a Tinta UV vem do servidor (welcome e uv): aplica o que chegou, descontando o tempo
 * que a mensagem levou (relógio do servidor, F3-03), e deixa o tempo descer para o piscar. O jogo
 * não acende nem apaga bloco sozinho. F4-06: os blocos que o servidor diz que eu acendi dão bônus.
 */
function stepRoomUv(dt) {
  stepUvMirror(uvPaint, dt);
  const serverNow = netClient.serverNow();
  for (const u of netClient.drainUv()) {
    if (u.type === 'uv') applyUvState(uvPaint, u.blocks, serverNow === null ? 0 : serverNow - u.st, { full: u.full });
    else if (u.type === 'uvLit') for (const b of u.blocks) onUvLit(b);
  }
}

const loop = createLoop({
  step: PHYSICS.FIXED_DT,
  // Lógica em passos fixos: mesma física em qualquer FPS.
  update(dt) {
    cube.rotation.y += DEMO.CUBE_SPIN_SPEED * dt;
    cube.userData.update?.(dt, DEMO.CUBE_SPIN_SPEED);
    for (const t of targets) stepTarget(t, map, dt, targetsCfg, me.move);
    // F3-05: na sala (conectado), o servidor decide a vida e as mortes e o tiro acerta os outros
    // jogadores (100 ms no passado, como desenhados). Se a conexão cair, volta às regras de sozinho.
    const onlineNow = !!netClient?.inRoom;
    if (me.online !== onlineNow) me.setOnline(onlineNow);
    if (onlineNow) me.setRemoteTargets(remoteTargets(netClient.others()));
    // F4-02: Tinta UV antes da física, para o bloco que a aura alcança já segurar neste passo.
    // F4-03: na sala (conectado) quem decide é o servidor; sem conexão, a regra do jogo sozinho.
    if (onlineNow) stepRoomUv(dt);
    else {
      const uvStep = stepUvPaint(uvPaint, uvAuras(), dt);
      // F4-06: bloco que a minha aura (a primeira da lista) acendeu dá bônus de Carga.
      uvStep.lit.forEach((b, k) => {
        if (uvStep.litBy[k].includes(0)) onUvLit(b);
      });
    }
    if (uvHoldTime !== null) lightAllUv(uvPaint, uvHoldTime);
    if (heldVel) Object.assign(me.player.vel, heldVel);
    me.step(input, dt);
    // F4-05: rastro de pichação do jogador, pela posição e velocidade depois da física deste passo.
    paintTrails.stepSelf(me.player, dt, me.dead);
    if (me.respawns !== uvRespawns) {
      uvRespawns = me.respawns;
      if (!onlineNow) resetUvPaint(uvPaint); // sozinho: renasce com tudo apagado
    }
    // F3-02: manda o próprio estado NET.CLIENT_SEND_RATE vezes por segundo (relógio do passo fixo).
    netClient?.step(dt, () => playerState(me.player, { yaw: me.yaw, pitch: me.pitch, weaponId: me.weapon?.id, dead: me.dead }));
    let events = me.player.events;
    let serverHits = [];
    // Troca de arma (F5, som de tinta): pegar a Lata chacoalha a bolinha; pegar a Sniper, zumbido de carga.
    const weaponNow = me.weapon?.id ?? null;
    if (weaponNow !== lastWeaponId) {
      if (lastWeaponId !== null && weaponNow) sounds.play({ type: 'weaponSwitch', weapon: weaponNow });
      lastWeaponId = weaponNow;
    }
    if (onlineNow) {
      // Pedidos de tiro, Lata, Descarga e queda para o servidor; os acertos daqui só acendem o HUD
      // quando o servidor confirmar (as confirmações entram no lugar deles).
      netClient.sendCombat(events);
      const combatMsgs = netClient.drainCombat();
      const server = applyServerCombat(combatMsgs, me, netClient.selfId);
      // F3-07: cada morte da sala vai para o feed de abates, com os nomes e cores da lista da sala.
      for (const c of combatMsgs) {
        if (c.type === 'death') {
          killFeed.add(c, netClient.state.view.players);
          // Tela "Você caiu" (HUD B2): quem te derrubou e com que arma, quando se sabe.
          if (c.id === netClient.selfId) combatHud.setDeathCause(deathCauseText(killFeedLine(c, netClient.state.view.players)));
          if (c.by && c.by !== netClient.selfId) remotePlayers?.triggerShot(c.by);
        } else if (c.type === 'damage' && c.role === 'victim' && c.by && c.by !== netClient.selfId) {
          remotePlayers?.triggerShot(c.by);
        }
      }
      if (server.lastDamage) lastDamageTaken = server.lastDamage;
      serverHits = server.hits;
      events = scrubRemoteHits(events);
    }
    // Confirmações do servidor: marcador, número de dano e som de acerto (sem traço, coice nem som de tiro).
    for (const h of serverHits) {
      combatHud.marker.onEvent(h);
      sounds.hit?.({ head: h.part === 'head', killed: h.killed });
    }
    damageNumbers.addEvents(serverHits.length ? events.concat(serverHits) : events); // número de dano perto de cada alvo atingido
    // Traço de cada tiro deste passo (F2-02).
    for (const e of events) {
      viewmodel.onEvent(e); // coice da arma na tela (F2-10)
      sounds.play(e); // som de tiro, acerto, pulo, deslize, plataforma de salto e Lata (F2-11)
      // Explosão da Lata (F2-07): o desenho e o marcador de acerto (se pegou algum alvo).
      if (e.type === 'explosion') {
        projectileMeshes.explode(e.point, me.weaponsCfg.CAN_RADIUS);
        if (e.hits > 0) combatHud.marker.onEvent({ type: 'shot', hit: 'target', part: 'body', killed: e.kills > 0 });
        continue;
      }
      if (e.type !== 'shot') continue;
      tracers.add(e.origin, e.dir, e.point, e.weapon, e); // rastro, faíscas e marca de impacto (F5-07)
      combatHud.marker.onEvent(e); // marcador de acerto (F2-04)
    }
    // Fim do passo: os apertos (pressed) deste passo já foram vistos.
    input.endStep();
    debug.step();
  },
  render(alpha, loopDt) {
    const now = performance.now();
    // Tempo do quadro no relógio do vsync (o mesmo da interpolação): sem o tremido de performance.now().
    const frameDt = Number.isFinite(loopDt) ? loopDt : (now - lastFrame) / 1000;
    lastFrame = now;
    // Mouse a cada quadro (resposta imediata); posição interpolada entre passos.
    const mouse = input.consumeMouseDelta();
    me.look(mouse.x, mouse.y);
    lastFrameMouse = mouse;
    const eye = me.eye(alpha, frameDt);
    camera.position.set(eye.x, eye.y, eye.z);
    camera.rotation.set(me.pitch, me.yaw, me.roll);
    // F4-01: aura de luz negra do jogador (onde a câmera está) e dos outros (100 ms no passado, como os bonecos).
    const myAura = auras.updateSelf(me.player, eye);
    const others = netClient ? netClient.others() : ghosts?.players ?? null;
    if (others) auras.syncOthers(others);
    // F4-05: rastro dos outros pelo que já chega da rede (sem mensagem nova) e o meu na minha cor da sala.
    const roster = netClient ? netClient.state.view.players : ghosts?.roster ?? null;
    if (netClient) paintTrails.setSelfColor(trailColorOf(roster.find((r) => r.id === netClient.selfId)?.color));
    if (others) paintTrails.syncOthers(others, roster, map, frameDt);
    paintTrails.draw();
    uvLayer.sync(); // F4-02: Tinta UV acesa aparece, apagada some
    // Campo de visão abre com a velocidade (F1-18).
    if (Math.abs(camera.fov - me.fov) > 1e-3) {
      camera.fov = me.fov;
      camera.updateProjectionMatrix();
    }
    hud.update(me.speed);
    combatHud.update({ charge: me.charge.value, speed: me.speed, health: me.player.health, weaponId: me.weapon?.id, switching: (me.weapon?.switchTimer ?? 0) > 1e-9, dt: frameDt, weaponsCfg: me.weaponsCfg, move: me.move, dead: me.dead, respawnIn: me.respawnIn });
    camera.updateMatrixWorld();
    damageNumbers.update(frameDt, projectToScreen); // depois da câmera deste quadro
    if (!example) killFeed.update(frameDt); // F3-07: as linhas velhas do feed somem
    updateScoreStrip(frameDt);
    updateScoreboard(); // F3-07: placar enquanto Tab está apertado
    tracers.update(frameDt);
    targetMeshes.update(frameDt);
    projectileMeshes.sync(me.projectiles);
    projectileMeshes.update(frameDt);
    scenarioAnim.update(frameDt, camera);
    // F3-02/F3-03/F3-04: boneco de cada outro jogador 100 ms no passado, liso, com nome e cor da lista da sala.
    if (netClient) remotePlayers?.sync(others, netClient.state.view.players);
    else if (ghosts) remotePlayers?.sync(ghosts.players, ghosts.roster);
    if (circuit) {
      circuit.update(me.player.pos, now / 1000);
      timerDisplay.show(circuit);
    }
    // Lado da parede na corrida na parede (somente leitura visual: +1 direita, -1 esquerda, 0 fora).
    let wallSide = 0;
    if (me.player.wallrun) {
      const wn = me.player.wallrun.normal;
      const wrx = Math.cos(me.yaw);
      const wrz = -Math.sin(me.yaw);
      const wdot = -(wn.x * wrx + wn.z * wrz);
      if (Math.abs(wdot) > 0.2) wallSide = Math.sign(wdot);
    }
    viewmodel.update({
      weaponId: me.weapon?.id,
      charge: me.charge.value,
      chargeMax: me.chargeCfg.CHARGE_MAX,
      speed: me.speed,
      walking: me.player.onGround && me.player.state === 'ground',
      onGround: me.player.onGround,
      state: me.player.state,
      wallSide,
      wallNormal: me.player.wallrun?.normal ?? null,
      mapBoxes: map.boxes,
      playerY: me.player.pos.y,
      velY: me.player.vel.y,
      landDip: me.landDip,
      lookDx: lastFrameMouse.x * me.sensitivity,
      lookDy: lastFrameMouse.y * me.sensitivity,
      reduced: me.reduceFx,
      dt: frameDt,
      aspect: camera.aspect,
      worldScene: scene,
      worldCamera: camera,
    });
    viewmodel.render(renderer); // arma pronta (e linhas de velocidade, F5-09)
    post.render(); // F5-01/F5-10: cena, linhas e arma num quadro só, com o brilho neon
    // Números do desenho do quadro inteiro (todos os passes).
    const drawCalls = renderer.info.render.drawCalls;
    const drawTriangles = renderer.info.render.triangles;
    const p = me.player;
    startScreen.setRoom(netClient ? { code: netClient.room, ...roomStatus(netClient.state) } : null);
    if (netClient) {
      const room = netClient.describe();
      debug.set('sala (F3-01)', room.sala);
      debug.set('jogadores na sala', room.jogadores);
      const snap = netClient.snapshots.latest;
      debug.set('rede (F3-02)', `${netClient.state.sent} estados enviados, ${netClient.state.received} snapshots recebidos`);
      debug.set('outros jogadores', snap ? `${snap.players.length}, último há ${Math.round(now - snap.receivedAt)} ms` : '-');
      const clock = netClient.clock;
      debug.set('relógio (F3-03)', clock.synced ? `ping ${Math.round(clock.rtt * 1000)} ms, desenho ${Math.round(NET.INTERP_DELAY * 1000)} ms atrás` : '-');
      const st = netClient.state;
      debug.set('vida no servidor (F3-05)', st.serverHealth === null ? '-' : `${Math.ceil(st.serverHealth)} de ${PLAYER.MAX_HEALTH}`);
      debug.set('pedidos de combate (F3-05)', `${st.combatSent} enviados, ${st.rejected} recusados pelo servidor`);
      debug.set('empurrão ao levar dano (F3-06)', knockbackLabel(st.view.empurrao));
      debug.set('último dano recebido', lastDamageTaken ? `${lastDamageTaken.amount.toFixed(1)} de ${lastDamageTaken.by ?? 'queda'} (${lastDamageTaken.weapon ?? 'queda'})` : '-');
    }
    debug.set('posição', p.pos);
    debug.set('velocidade (m/s)', Math.hypot(p.vel.x, p.vel.z));
    debug.set('aura de luz negra (F4-01)', myAura.radius > 0 ? `raio ${myAura.radius.toFixed(1)} m` : `sem aura (abaixo de ${UV.UV_AURA_MIN_SPEED} m/s)`);
    const uvInfo = uvPaintSummary(uvPaint, p.pos);
    debug.set('Tinta UV acesa (F4-02)', uvInfo.total ? `${netClient?.inRoom ? '(servidor) ' : ''}${uvInfo.lit} de ${uvInfo.total}${uvInfo.nearestTime !== null ? `, a mais perto apaga em ${uvInfo.nearestTime.toFixed(1)} s${uvWarnState(uvInfo.nearestTime).warning ? ' (piscando, F4-04)' : ''}` : ''}` : 'sem Tinta UV neste mapa');
    debug.set('queda (m/s)', p.vel.y);
    debug.set('no chão', p.onGround ? 'sim' : 'não');
    const SIDES = { left: 'esquerda', right: 'direita', front: 'frente', back: 'trás' };
    debug.set('parede', p.wall
      ? `${SIDES[p.wall.side]} (${p.wall.type})${p.wall.age > 0 ? ` lembrada ${p.wall.age.toFixed(2)} s` : ''}`
      : '-');
    debug.set('pulo duplo', p.jumpsLeft > 0 ? 'disponível' : 'usado');
    debug.set('pulos na parede', `${p.wallJumpsLeft} de ${me.move.WALL_JUMP_MAX}`);
    debug.set('Carga (F2)', `${me.charge.value.toFixed(1)} de ${me.chargeCfg.CHARGE_MAX} (+${me.charge.rate.toFixed(1)}/s)`);
    debug.set('bônus Tinta UV (F4-06)', `${me.charge.uvBonuses} de ${UV.CHARGE_UV_BONUS_MAX} neste voo${lastUvBonus ? `, último: bloco ${lastUvBonus.block} ${lastUvBonus.got > 0 ? `+${lastUvBonus.got.toFixed(0)}` : '(barrado pelo limite)'}` : ''}`);
    debug.set('dano do Rifle agora', rifleDamage(me.speed, me.weaponsCfg, me.move).toFixed(1));
    debug.set('último tiro', Number.isFinite(me.lastShot?.damage) ? `${me.lastShot.damage.toFixed(1)} de dano, acertou ${{ box: 'parede', target: me.lastShot.part === 'head' ? 'alvo na cabeça' : 'alvo no corpo', none: 'nada' }[me.lastShot.hit]}` : '-');
    debug.set('última Descarga', me.lastDischarge ? `${me.lastDischarge.spent.toFixed(0)} de Carga, ${me.lastDischarge.damage.toFixed(1)} de dano em ${me.lastDischarge.hits.length} alvo(s)` : '-');
    debug.set('arma (1 a 4 ou roda)', `${WEAPON_NAMES[me.weapon.id] ?? me.weapon.id}${me.weapon.switchTimer > 1e-9 ? ' (trocando)' : ''}`);
    debug.set('última Lata', me.lastExplosion ? `${me.lastExplosion.damage.toFixed(1)} de dano em ${me.lastExplosion.hits.filter((h) => !h.self).length} alvo(s)${me.lastExplosion.hits.some((h) => h.self) ? ', pegou você' : ''}` : '-');
    debug.set('alvos vivos', targets.length ? `${targets.filter((t) => !t.dead).length} de ${targets.length}` : '-');
    debug.set('dash (cargas)', `${p.dashCharges} de ${me.move.DASH_CHARGES}`);
    debug.set('estado', { ground: 'no chão', air: 'no ar', slide: 'deslizando', crouch: 'agachado', wallrun: 'correndo na parede', dash: 'dash', rail: 'no corrimão' }[p.state] ?? p.state);
    debug.set('olhar (graus)', `${deg(me.yaw)} / ${deg(me.pitch)}`);
    debug.set('inclinação da câmera (graus)', deg(me.roll));
    // Mouse: movimentos por segundo que chegam com o mouse travado (os que giram a câmera),
    // o movimento deste quadro e o último recebido. Se ficar 0 mexendo o mouse, o navegador
    // (ou o sistema) parou de mandar o mouse para o jogo.
    const ms = input.mouseStats;
    for (; mouseSeen < ms.locked; mouseSeen++) mouseRate.tick();
    mouseRate.sample(now);
    debug.set('mouse (movimentos/s)', mouseRate.measured ? mouseRate.rate.toFixed(0) : 'medindo...');
    debug.set('mouse neste quadro (pixels)', `${lastFrameMouse.x}, ${lastFrameMouse.y}`);
    debug.set('mouse último movimento (pixels)', `${ms.last.x}, ${ms.last.y}`);
    debug.set('mouse sem trava (movimentos)', ms.unlocked);
    debug.set('janela com foco', document.hasFocus() ? 'sim' : 'não');
    debug.set('sensibilidade', me.sensitivity.toFixed(4));
    debug.set('campo de visão (graus)', me.fov.toFixed(1));
    debug.set('renasceu', me.respawns);
    debug.set('vida (F2-09)', me.dead ? `morto, renasce em ${(me.respawnIn ?? 0).toFixed(1)} s` : `${Math.ceil(p.health)} de ${PLAYER.MAX_HEALTH}`);
    debug.set('mortes', me.deaths);
    debug.set('chamadas de desenho', drawCalls);
    debug.set('triângulos', drawTriangles);
    // Se algum destes crescer a cada morte (ou tiro), algo está sobrando e o FPS vai caindo.
    debug.set('programas de desenho', renderer.info.memory.programs);
    debug.set('geometrias / texturas', `${renderer.info.memory.geometries} / ${renderer.info.memory.textures}`);
    debug.set('desenho (F5-10)', `${rendererKind}${softwareGpu ? ' (software)' : ''}, qualidade ${post.quality}, brilho neon ${post.bloomStrength.toFixed(2)}`);
    debug.set('HUD', `tema ${HUD_THEME.NAME}, reduzir ${hudStyle.mode.reduce ? 'sim' : 'não'}, qualidade ${hudStyle.mode.quality}`);
    debug.set('efeitos na tela (traços, latas)', tracers.count + projectileMeshes.count);
    debug.set('teclas', ACTIONS.filter((a) => input.isDown(a)).map((a) => ACTION_LABELS[a] ?? a));
    // Diagnóstico: a última tecla que o navegador entregou (código físico / caractere).
    debug.set('última tecla', keyText(input.lastKey));
    debug.set('mouse travado', input.isLocked() ? 'sim' : 'não');
    debug.frame(performance.now());
    // Avisa o script de captura (npm run shot) que o primeiro quadro já foi desenhado e os modelos .glb carregaram.
    // No desenho por software o jogo fica pronto no primeiro quadro, sem esperar as armas .glb (que
    // terminam de carregar depois); quem precisa delas espera window.__ARMAS_PRONTAS.
    window.__ARMAS_PRONTAS = viewmodel.loaded;
    if (remotePlayers) window.__CORREDOR_PRONTO = remotePlayers.modelReady; // npm run visibilidade (F5-11)
    if (!window.__READY && (viewmodel.loaded || softwareGpu)) window.__READY = true;
    window.__FRAMES = (window.__FRAMES ?? 0) + 1; // quadros completos (npm run shot confere que o jogo segue)
  },
});
loop.start();

console.info(`LUZ NEGRA: constantes carregadas (passo ${PHYSICS.FIXED_DT.toFixed(5)} s, altura ${PLAYER.HEIGHT} m)`);
