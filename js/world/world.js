import { buildTerrain } from './terrain.js';
import { buildWater } from './water.js';
import { buildSky } from './sky.js';
import { buildFlora } from './flora.js';
import { buildIslands } from './floating.js';
import { buildDecor } from './decor.js';
import { QUALITY } from '../config.js';

export async function buildWorld(scene, renderer, onProgress) {
  const yieldFrame = () => new Promise(r => requestAnimationFrame(r));
  const step = async (label, p, fn) => { onProgress(p, label); await yieldFrame(); const r = fn ? await fn() : null; await yieldFrame(); return r; };

  const terrain = await step('Raising the mountains…', 0.18, () => buildTerrain(scene));
  const water = await step('Carving the glowing rivers…', 0.3, () => buildWater(scene, terrain.heightTex));
  const sky = await step('Hanging Vayu in the sky…', 0.38, () => buildSky(scene));
  const flora = await step('Growing the luminous forest…', 0.42, () =>
    buildFlora(scene, (f) => onProgress(0.42 + f * 0.24, 'Growing the luminous forest…'), yieldFrame));
  const islands = await step('Lifting the floating spires…', 0.68, () => buildIslands(scene, yieldFrame));
  const decor = await step('Breathing mist into the valleys…', 0.74, () => buildDecor(scene));

  let elapsed = 0;
  const api = {
    terrain, water, sky, flora, islands, decor,
    minimapCanvas: terrain.minimapCanvas,
    spiritTrees: flora.spiritTrees,
    colliders: [...flora.colliders, ...islands.colliders],
    update(dt, camera, playerPos) {
      elapsed += dt;
      sky.update(dt, camera, playerPos);
      water.update(elapsed, sky.atmos);
      flora.update(dt, elapsed, sky.atmos.night);
      flora.seeds.update(dt, elapsed, playerPos, api.seedsActive);
      islands.update(elapsed, dt, sky.atmos.night);
      decor.update(dt, sky.atmos.night);
    },
    seedsActive: false,
    setQuality(q) {
      const Q = QUALITY[q] || QUALITY.high;
      flora.setDensity(Q.flora, Q.spores);
      decor.setDensity(Q.flora);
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
