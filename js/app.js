import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { QUALITY, DIFF, SPAWN, PASS1_TUNE, PASS3_TUNE } from './config.js';
import { State, Bus, setMode, loadAll, saveSettings, saveGame, flushSave } from './state.js';
import { buildTextures } from './utils/textures.js';
import { buildWorld } from './world/world.js';
import { Dragon } from './entities/dragon.js';
import { Rider } from './entities/rider.js';
import { EnemyManager } from './entities/enemies.js';
import { ArrowSystem } from './entities/arrows.js';
import { FX } from './entities/particles.js';
import { Controls } from './game/controls.js';
import { Gameplay } from './game/gameplay.js';
import { HUD } from './ui/hud.js';
import { Menus } from './ui/menus.js';
import { PadUI } from './ui/pad.js';
import { SpotifyDock } from './spotify.js';
import { Sound } from './audio.js';
import { clamp } from './utils/math.js';

window.__veyraBooted = true;
if (window.__veyraStep) window.__veyraStep('world', 'run', 'generating');

const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
};

const canvas = document.getElementById('gl');
let renderer, scene, camera, composer, bloomPass, useBloom = true;
let world, dragon, rider, enemies, arrows, fx, controls, gp, hud, menus, spotify, pad;
let autoDropped = 0, fpsEMA = 60, lowT = 0, saveT = 0, running = false;

function fatal(msg, err) {
  if (window.__veyraFail) window.__veyraFail(err || new Error(msg), 'world');
  else console.error('[VEYRA]', msg, err);
}

function setupRenderer() {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = PASS1_TUNE.toneMappingExposure;
  renderer.setClearColor(0x060a18);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 1, 14500);
  camera.position.set(SPAWN.x, SPAWN.y + 6, SPAWN.z - 24);
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), PASS1_TUNE.bloomStrength, 0.5, 0.9);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    running = false;
    fatal('Graphics context lost', new Error('WebGL context lost — reload to restore the sky.'));
  });
}

function applyQuality(q) {
  const Q = QUALITY[q] || QUALITY.high;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, Q.pr));
  composer.setPixelRatio(Math.min(devicePixelRatio || 1, Q.pr));
  composer.setSize(innerWidth, innerHeight);
  useBloom = Q.bloom;
  world.setQuality(q);
  fx.setCap(Q.fx);
  onResize();
}

function onResize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
  if (hud) hud.sizeCanvases();
  updatePointScale();
}

function updatePointScale() {
  const h = renderer.domElement.height;
  const scale = h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)));
  fx.setScale(scale);
  world.setPointScale(scale);
}

async function init() {
  Bus.on('progress', ({ p, label }) => {
    const bar = document.getElementById('load-bar-fill');
    const pct = document.getElementById('load-pct');
    const step = document.getElementById('load-step');
    if (bar) bar.style.width = Math.round(p * 100) + '%';
    if (pct) pct.textContent = Math.round(p * 100) + '%';
    if (label && step) step.textContent = label;
  });
  loadAll();
  const coarse = matchMedia('(pointer: coarse)').matches;
  const mem = navigator.deviceMemory || 8;
  if (!store.get('veyra.settings.v1')) {
    State.settings.quality = coarse ? (mem <= 4 ? 'low' : 'medium') : 'high';
    State.settings.shake = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (coarse) State.settings.mouseFlight = false;
  }
  setMode('loading');
  setupRenderer();
  Bus.emit('progress', { p: 0.04, label: 'Mixing the colors of light…' });
  await new Promise(r => requestAnimationFrame(r));
  buildTextures(renderer);
  Bus.emit('progress', { p: 0.14, label: 'Weaving skin and membrane…' });
  world = await buildWorld(scene, renderer, (p, label) => Bus.emit('progress', { p, label }));

  Bus.emit('progress', { p: 0.76, label: 'Waking the Veyra…' });
  await new Promise(r => requestAnimationFrame(r));
  dragon = new Dragon(scene);
  rider = new Rider(dragon);
  Bus.emit('progress', { p: 0.82, label: 'Arming the raiders…' });
  await new Promise(r => requestAnimationFrame(r));
  fx = new FX(scene);
  enemies = new EnemyManager(scene, fx);
  arrows = new ArrowSystem(scene, fx);
  Bus.emit('progress', { p: 0.9, label: 'Stringing the bow…' });
  await new Promise(r => requestAnimationFrame(r));
  controls = new Controls(canvas);
  hud = new HUD(world);
  spotify = new SpotifyDock();
  menus = new Menus(spotify);
  pad = new PadUI(spotify);
  gp = new Gameplay({ scene, camera, world, dragon, rider, enemies, arrows, fx, controls, hud });
  hud.setGame(gp);

  Bus.on('ui-start', () => { Sound.init(); gp.start(); if (State.settings.musicAuto && !State.settings.muted) spotify.play(); });
  Bus.on('ui-resume', () => { menus.closeSheets(); if (State.mode === 'paused') gp.resume(); });
  Bus.on('ui-restart', () => { menus.closeSheets(); Sound.init(); gp.respawn(); });
  Bus.on('ui-menu', () => { menus.closeSheets(); gp.toMenu(); });
  Bus.on('act-pause', () => {
    if (State.mode === 'playing') gp.pause();
    else if (State.mode === 'paused') { menus.closeSheets(); gp.resume(); }
  });
  Bus.on('lock-lost', () => { if (State.mode === 'playing' && !controls.padActive) gp.pause(); });
  Bus.on('ui-setting', ({ k, v }) => {
    State.settings[k] = v;
    saveSettings();
    if (k === 'quality') applyQuality(v);
    if (k === 'volMaster' || k === 'volSfx' || k === 'volAmb') Sound.setVolumes();
    if (k === 'difficulty') enemies.diff = DIFF[v] || DIFF.standard;
    Bus.emit('settings-sync');
  });
  Bus.on('ui-timescrub', (t) => world.sky.setTime(t));
  Bus.on('progress-reset', () => hud.renderSlots());
  Bus.on('sw-update', () => Bus.emit('toast', { text: 'A new version of the sky is ready.', cls: 'info', action: { label: 'Reload', fn: () => location.reload() } }));

  enemies.diff = DIFF[State.settings.difficulty] || DIFF.standard;
  applyQuality(State.settings.quality);
  Sound.setVolumes();
  Sound.muted = State.settings.muted;
  updatePointScale();

  addEventListener('resize', onResize);
  addEventListener('orientationchange', () => setTimeout(onResize, 300));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && State.mode === 'playing') gp.pause();
  });
  addEventListener('pointerdown', () => Sound.init(), { once: true });
  addEventListener('beforeunload', () => { saveGame(); flushSave(); });

  if ('serviceWorker' in navigator && !location.search.includes('nosw=1') &&
      (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) Bus.emit('sw-update');
        });
      });
    }).catch(() => {});
  }

  Bus.emit('progress', { p: 1, label: 'The sky opens.' });
  if (window.__veyraStep) window.__veyraStep('world', 'ok', 'ready');
  await new Promise(r => setTimeout(r, 350));
  setMode('menu');
  Bus.emit('ready');
  if (matchMedia('(pointer: coarse)').matches && screen.orientation && screen.orientation.lock) {
    Bus.on('ui-start', () => { try { screen.orientation.lock('landscape').catch(() => {}); } catch (e) {} });
  }
  running = true;
  requestAnimationFrame(loop);
}

let last = performance.now(), frames = 0, fpsT = 0;
function loop(now) {
  if (!running) return;
  requestAnimationFrame(loop);
  let dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  frames++; fpsT += dt;
  if (fpsT >= 0.5) { State.fps = frames / fpsT; fpsEMA = fpsEMA * 0.7 + State.fps * 0.3; frames = 0; fpsT = 0; }

  controls.pollGamepad(dt);

  const m = State.mode;
  if (m === 'menu' || m === 'boot' || m === 'loading') gp.updateMenu(dt);
  else if (m === 'playing' || m === 'dying') gp.update(dt);
  else if (m === 'paused') gp.updatePaused(dt);
  else if (m === 'dead') gp.updateDeath(dt);

  const wdt = m === 'paused' ? dt * 0.05 : dt;
  world.update(wdt, camera, gp.player.pos);
  fx.update(wdt, camera);
  updatePointScale();

  const atmos = world.sky.atmos;
  renderer.toneMappingExposure = PASS1_TUNE.toneMappingExposure * atmos.exposure;
  const Q = QUALITY[State.settings.quality] || QUALITY.high;
  bloomPass.strength = PASS1_TUNE.bloomStrength * (1 + atmos.night * 1.13 * PASS3_TUNE.night.bloom) * (Q.bloomMul || 1);

  const p = gp.player;
  Sound.update(dt, {
    mode: m, speedNorm: clamp((p.speed - 4) / 90, 0, 1), boost: gp.flapAnim > 0,
    alt: p.pos.y - Math.max(0, 5.5), overWater: true,
    night: atmos.night, hpFrac: State.hp / State.maxHp
  });

  hud.frame(dt);
  pad.update(dt, gp);

  saveT += dt;
  if (saveT > 10) { saveT = 0; flushSave(); }

  if ((m === 'playing') && fpsEMA < 26) {
    lowT += dt;
    if (lowT > 6 && autoDropped < 2) {
      lowT = 0; autoDropped++;
      const next = State.settings.quality === 'ultra' || State.settings.quality === 'high' ? 'medium' : 'low';
      if (next !== State.settings.quality) {
        Bus.emit('ui-setting', { k: 'quality', v: next });
        Bus.emit('toast', { text: `Performance mode: ${next} quality (change anytime in Settings)`, cls: 'warn' });
      }
    }
  } else lowT = Math.max(0, lowT - dt);

  if (useBloom) composer.render();
  else renderer.render(scene, camera);
}

addEventListener('unhandledrejection', (e) => {
  if (!running && !window.__veyraFailed) fatal('Unhandled rejection during boot', e.reason);
});

init().catch((err) => {
  console.error('[VEYRA] world build failed', err);
  fatal('World build failed', err);
});
