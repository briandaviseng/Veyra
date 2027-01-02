import * as THREE from 'three';
import { buildHeightField, buildTerrain } from './terrain.js';
import { buildWater, setFallQuality } from './water.js';
import { buildSky } from './sky.js';
import { buildFlora } from './flora.js';
import { buildIslands } from './floating.js';
import { buildCrags } from './crags.js';
import { buildDecor } from './decor.js';
import { buildWildlife } from './wildlife.js';
import { paintShade, paintIsles, updateAir } from './haze.js';
import { setSurfaceQuality } from './rock.js';
import { setFoliageQuality } from './foliage.js';
import { buildCanopy } from './canopy.js';
import { falls, CASCADES } from './plateau.js';
import { buildRange, skyFloor } from './range.js';
import { buildCliffs } from './cliffs.js';
import { buildHometrees } from './hometree.js';
import { BIOMES } from '../config.js';
import { Wake } from './wake.js';
import { QUALITY, SPAWN, WORLD } from '../config.js';

export async function buildWorld(scene, renderer, onProgress) {
  const yieldFrame = () => new Promise(r => requestAnimationFrame(r));

  // One authoritative height field — the mesh and every query read it.
  onProgress(0.06, 'Surveying the ground…');
  await yieldFrame();
  await buildHeightField((f) => onProgress(0.06 + f * 0.2, 'Surveying the ground…'), yieldFrame);

  const terrain = await buildTerrain(scene, yieldFrame);
  onProgress(0.28, 'Carving the glowing rivers…'); await yieldFrame();
  const water = buildWater(scene, terrain.heightTex, terrain.colorTex);
  const sky = buildSky(scene);
  onProgress(0.34, 'Growing the luminous forest…'); await yieldFrame();
  const flora = await buildFlora(scene, (f) => onProgress(0.34 + f * 0.3, 'Growing the luminous forest…'), yieldFrame, skyFloor);
  const islands = await buildIslands(scene, yieldFrame);
  onProgress(0.7, 'Lifting the floating chains…'); await yieldFrame();
  const crags = buildCrags(scene, flora, skyFloor);
  onProgress(0.71, 'Cutting the gorges…'); await yieldFrame();
  const cliffs = buildCliffs(scene);
  onProgress(0.715, 'Raising the hometrees…'); await yieldFrame();
  const hometrees = buildHometrees(scene);
  onProgress(0.72, 'Raising the high canopy…'); await yieldFrame();
  flora.forest.avoid(crags.pillars);
  // arch feet and the basins under the falls get their own ring of growth
  flora.forest.frame(crags.arches.flatMap(a => [-1, 1].map(e => ({ x: a.x + a.dx * e, z: a.z + a.dz * e, r0: a.thick * 2.2, r1: a.thick * 2.2 + (a.great ? 190 : 80) })))
    .concat(falls().concat(CASCADES).map(f => ({ x: f.pool.x, z: f.pool.z, r0: f.pool.r, r1: f.pool.r + 170 })))
    // and thick growth packed round every colossus, to measure it against
    .concat(flora.titanPts.filter(t => t.hero).map(t => ({ x: t.x, z: t.z, r0: 20 * t.sc + 10, r1: 20 * t.sc + 270 }))));
  const canopy = buildCanopy(scene, { titans: flora.titanPts, pillars: crags.pillars, seeds: flora.seeds.list, skyFloor });
  flora.forest.avoid(canopy.heroes.map(t => ({ x: t.x, z: t.z, R: 55 })));
  // the colossi throw shade too
  const titanDiscs = flora.titanPts.filter(t => t.hero).map(t => ({ x: t.x, z: t.z, r: 66 * t.sc, h: t.h + 150 * t.sy }));
  paintShade(canopy.discs().concat(hometrees.discs, titanDiscs), (b) => BIOMES[b].forest);
  onProgress(0.73, 'Lifting the Boundless Range…'); await yieldFrame();
  const range = buildRange(scene);
  paintIsles(range.list);
  drawRange(terrain.minimapCanvas, range.list);
  const decor = buildDecor(scene);
  onProgress(0.74, 'Waking the herds…'); await yieldFrame();
  const great = range.list.slice().sort((a, b) => b.R - a.R).slice(0, 7)
    .map(m => ({ x: m.x, z: m.z, y: m.y + m.h * 0.45, r: m.R }));
  const wildlife = buildWildlife(scene, islands.list.concat(great));

  // grow the ground around the first take-off before the sky opens
  const spawn = new THREE.Vector3(SPAWN.x, SPAWN.y, SPAWN.z);
  onProgress(0.75, 'Raising the canopy…'); await yieldFrame();
  terrain.update(spawn, 999);
  await flora.forest.prewarm(spawn, yieldFrame, (f) => onProgress(0.75 + f * 0.01, 'Raising the canopy…'));
  wildlife.prewarm(spawn);
  canopy.update(spawn);
  range.update(0, spawn);

  let elapsed = 0;
  const api = {
    terrain, water, sky, flora, islands, decor, wildlife, canopy, range, crags, cliffs, hometrees,
    minimapCanvas: terrain.minimapCanvas,
    spiritTrees: flora.spiritTrees,
    colliders: [...flora.colliders, ...islands.colliders, ...crags.colliders, ...range.colliders, ...hometrees.colliders],
    seedsActive: false,
    update(dt, camera, playerPos) {
      elapsed += dt;
      terrain.update(playerPos);
      sky.update(dt, camera, playerPos);
      const night = sky.atmos.night;
      Wake.update(dt, playerPos, night);
      water.update(elapsed, sky.atmos);
      updateAir(sky.atmos, elapsed);
      canopy.update(playerPos);
      range.update(elapsed, playerPos);
      flora.update(dt, elapsed, night, camera, playerPos, sky.atmos);
      flora.seeds.update(dt, elapsed, playerPos, api.seedsActive);
      islands.update(elapsed, dt, night);
      crags.update(elapsed, playerPos);
      cliffs.update(elapsed, playerPos, night);
      hometrees.update(playerPos);
      decor.update(dt, night, playerPos, sky.atmos);
      wildlife.update(dt, playerPos, night);
    },
    setQuality(q) {
      const Q = QUALITY[q] || QUALITY.high;
      flora.setDensity(Q.flora, Q.spores, q);
      crags.setDensity(Q.flora);
      cliffs.setDensity(Q.flora);
      decor.setDensity(Q.flora, q);
      setSurfaceQuality(q); setFallQuality(q);
      setFoliageQuality(q);
      wildlife.setDensity(Q.flora);
      canopy.setQuality(q);
      range.setQuality(q);
      sky.setCloudCount(Q.clouds);
      sky.sun.castShadow = Q.shadow > 0;
      if (Q.shadow > 0 && sky.sun.shadow.mapSize.x !== Q.shadow) {
        sky.sun.shadow.mapSize.set(Q.shadow, Q.shadow);
        if (sky.sun.shadow.map) { sky.sun.shadow.map.dispose(); sky.sun.shadow.map = null; }
      }
    },
    setPointScale(v) { flora.setPointScale(v); }
  };
  return api;
}

// Pale shapes on the map where the floating mountains hang.
function drawRange(canvas, list) {
  const ctx = canvas.getContext('2d'), k = canvas.width / WORLD.size;
  for (const m of list) {
    if (m.R < 30) continue;
    const x = (WORLD.half - m.x) * k, y = (WORLD.half - m.z) * k;
    ctx.fillStyle = 'rgba(20,30,40,0.35)';
    ctx.beginPath(); ctx.arc(x + 2, y + 2, m.R * k, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(214,208,186,0.92)';
    ctx.beginPath(); ctx.arc(x, y, m.R * k * 0.85, 0, Math.PI * 2); ctx.fill();
  }
}
