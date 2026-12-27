import * as THREE from 'three';
import { buildHeightField, buildTerrain } from './terrain.js';
import { buildWater } from './water.js';
import { buildSky } from './sky.js';
import { buildFlora } from './flora.js';
import { buildIslands } from './floating.js';
import { buildCrags } from './crags.js';
import { buildDecor } from './decor.js';
import { buildWildlife } from './wildlife.js';
import './haze.js';
import { Wake } from './wake.js';
import { QUALITY } from '../config.js';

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
  const flora = await buildFlora(scene, (f) => onProgress(0.34 + f * 0.3, 'Growing the luminous forest…'), yieldFrame);
  const islands = await buildIslands(scene, yieldFrame);
  onProgress(0.7, 'Lifting the floating chains…'); await yieldFrame();
  const crags = buildCrags(scene, flora);
  const decor = buildDecor(scene);
  onProgress(0.74, 'Waking the herds…'); await yieldFrame();
  const wildlife = buildWildlife(scene, islands.list);

  // grow the ground around the first take-off before the sky opens
  const spawn = new THREE.Vector3(0, 220, -1500);
  onProgress(0.75, 'Raising the canopy…'); await yieldFrame();
  terrain.update(spawn, 999);
  await flora.forest.prewarm(spawn, yieldFrame, (f) => onProgress(0.75 + f * 0.01, 'Raising the canopy…'));
  wildlife.prewarm(spawn);

  let elapsed = 0;
  const api = {
    terrain, water, sky, flora, islands, decor, wildlife,
    minimapCanvas: terrain.minimapCanvas,
    spiritTrees: flora.spiritTrees,
    colliders: [...flora.colliders, ...islands.colliders, ...crags.colliders],
    seedsActive: false,
    update(dt, camera, playerPos) {
      elapsed += dt;
      terrain.update(playerPos);
      sky.update(dt, camera, playerPos);
      const night = sky.atmos.night;
      Wake.update(dt, playerPos, night);
      water.update(elapsed, sky.atmos);
      flora.update(dt, elapsed, night, camera, playerPos, sky.atmos);
      flora.seeds.update(dt, elapsed, playerPos, api.seedsActive);
      islands.update(elapsed, dt, night);
      crags.update(elapsed, playerPos);
      decor.update(dt, night, playerPos);
      wildlife.update(dt, playerPos, night);
    },
    setQuality(q) {
      const Q = QUALITY[q] || QUALITY.high;
      flora.setDensity(Q.flora, Q.spores, q);
      crags.setDensity(Q.flora);
      decor.setDensity(Q.flora);
      wildlife.setDensity(Q.flora);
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
