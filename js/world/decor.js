// Valley mist and god rays. Hanging moss now lives in the tiled flora field.
import * as THREE from 'three';
import { WORLD } from '../config.js';
import { heightAt, biomeAt, groveAt } from './terrain.js';
import { TEX } from '../utils/textures.js';
import { mulberry32, randRange, TAU, lerp } from '../utils/math.js';

export function buildDecor(scene) {
  const rng = mulberry32(9001);
  const group = new THREE.Group();
  scene.add(group);

  const mists = [];
  const mistMat = new THREE.SpriteMaterial({ map: TEX.cloud, color: 0xcfe8e2, transparent: true, opacity: 0.14, depthWrite: false });
  for (let i = 0; i < 40; i++) {
    let x = 0, z = 0, h = 999, tries = 0;
    while (h > 40 && tries < 60) { x = randRange(rng, -3600, 3600); z = randRange(rng, -3600, 3600); h = heightAt(x, z); tries++; }
    const sp = new THREE.Sprite(mistMat.clone());
    sp.position.set(x, Math.max(h, WORLD.waterY) + 5 + rng() * 12, z);
    const s = 340 + rng() * 460;
    sp.scale.set(s, s * 0.26, 1);
    sp.material.rotation = (rng() - 0.5) * 0.08;
    group.add(sp);
    mists.push({ sp, base: sp.position.x, y0: sp.position.y, ph: rng() * TAU });
  }

  const rays = [];
  const rayGeo = new THREE.PlaneGeometry(34, 300);
  const rayMat = new THREE.MeshBasicMaterial({ color: 0xffe6b0, transparent: true, opacity: 0.06, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  for (let i = 0; i < 26; i++) {
    let x = 0, z = 0, ok = false, tries = 0;
    while (!ok && tries < 80) {
      x = randRange(rng, -3400, 3400); z = randRange(rng, -3400, 3400);
      const b = biomeAt(x, z);
      ok = (b === 0 || b === 3 || b === 7) && heightAt(x, z) > WORLD.waterY + 2 && groveAt(x, z) > 0.35;
      tries++;
    }
    if (!ok) continue;
    const m = new THREE.Mesh(rayGeo, rayMat.clone());
    m.position.set(x, heightAt(x, z) + 140, z);
    m.rotation.y = rng() * TAU;
    m.rotation.z = (rng() - 0.5) * 0.22;
    group.add(m);
    rays.push(m);
  }

  let elapsed = 0;
  return {
    group,
    setDensity(f) {
      mists.forEach((m, i) => m.sp.visible = i < Math.round(mists.length * Math.max(0.45, f)));
      rays.forEach((r, i) => r.visible = i < Math.round(rays.length * Math.max(0.4, f)));
    },
    update(dt, night) {
      elapsed += dt;
      for (const m of mists) {
        m.sp.position.x = m.base + Math.sin(elapsed * 0.05 + m.ph) * 45;
        m.sp.position.y = m.y0 + Math.sin(elapsed * 0.11 + m.ph) * 1.6;
        m.sp.material.opacity = lerp(0.14, 0.2, night) * (0.8 + 0.2 * Math.sin(elapsed * 0.2 + m.ph));
      }
      const rayA = (1 - night) * 0.065;
      for (const r of rays) r.material.opacity = rayA * (0.7 + 0.3 * Math.sin(elapsed * 0.3 + r.position.x));
    }
  };
}
