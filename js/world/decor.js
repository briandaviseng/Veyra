// Frontiers-style jungle dressing: valley mist banks, god-ray shafts, hanging canopy moss.
import * as THREE from 'three';
import { WORLD, BIOMES } from '../config.js';
import { heightAt, biomeAt, forestMask } from './terrain.js';
import { TEX } from '../utils/textures.js';
import { mulberry32, randRange, TAU, lerp } from '../utils/math.js';

const dummy = new THREE.Object3D();

export function buildDecor(scene) {
  const rng = mulberry32(9001);
  const group = new THREE.Group();
  scene.add(group);

  // --- Valley mist banks ---
  const mists = [];
  const mistMat = new THREE.SpriteMaterial({ map: TEX.cloud, color: 0xbfe8e0, transparent: true, opacity: 0.12, depthWrite: false });
  for (let i = 0; i < 26; i++) {
    let x = 0, z = 0, h = 999, tries = 0;
    while (h > 45 && tries < 40) { x = randRange(rng, -3600, 3600); z = randRange(rng, -3600, 3600); h = heightAt(x, z); tries++; }
    const sp = new THREE.Sprite(mistMat.clone());
    sp.position.set(x, Math.max(h, WORLD.waterY) + 10 + rng() * 14, z);
    const s = 300 + rng() * 380;
    sp.scale.set(s, s * 0.3, 1);
    sp.material.rotation = (rng() - 0.5) * 0.1;
    group.add(sp);
    mists.push({ sp, base: sp.position.x, ph: rng() * TAU });
  }

  // --- God-ray shafts in the deep forest ---
  const rays = [];
  const rayGeo = new THREE.PlaneGeometry(26, 240);
  const rayMat = new THREE.MeshBasicMaterial({ color: 0xffe9b8, transparent: true, opacity: 0.05, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  for (let i = 0; i < 16; i++) {
    let x = 0, z = 0, ok = false, tries = 0;
    while (!ok && tries < 60) {
      x = randRange(rng, -3400, 3400); z = randRange(rng, -3400, 3400);
      const b = biomeAt(x, z);
      ok = (b === 0 || b === 3 || b === 7) && heightAt(x, z) > WORLD.waterY + 2 && forestMask(x, z) > 0.1;
      tries++;
    }
    if (!ok) continue;
    const m = new THREE.Mesh(rayGeo, rayMat.clone());
    m.position.set(x, heightAt(x, z) + 110, z);
    m.rotation.y = rng() * TAU;
    m.rotation.z = (rng() - 0.5) * 0.25;
    group.add(m);
    rays.push(m);
  }

  // --- Hanging moss / vines under the canopy ---
  const vinePts = [];
  let tries = 0;
  while (vinePts.length < 900 && tries < 20000) {
    tries++;
    const x = randRange(rng, -3600, 3600), z = randRange(rng, -3600, 3600);
    const h = heightAt(x, z);
    const b = biomeAt(x, z);
    if (h > WORLD.waterY + 2 && h < 180 && (b === 0 || b === 3 || b === 6 || b === 7) && forestMask(x, z) > 0.2) vinePts.push({ x, z, h });
  }
  const vineGeo = new THREE.CylinderGeometry(0.05, 0.12, 1, 4);
  vineGeo.translate(0, -0.5, 0);
  const vineMat = new THREE.MeshStandardMaterial({ color: 0x3f7a34, roughness: 0.9, emissive: 0x0a3a1a, emissiveIntensity: 0.1 });
  const vines = new THREE.InstancedMesh(vineGeo, vineMat, Math.max(1, vinePts.length));
  vines.frustumCulled = false;
  for (let i = 0; i < vinePts.length; i++) {
    const p = vinePts[i];
    const top = p.h + randRange(rng, 11, 26);
    dummy.position.set(p.x, top, p.z);
    dummy.rotation.set((rng() - 0.5) * 0.12, 0, (rng() - 0.5) * 0.12);
    dummy.scale.set(1, randRange(rng, 5, 15), 1);
    dummy.updateMatrix();
    vines.setMatrixAt(i, dummy.matrix);
  }
  vines.instanceMatrix.needsUpdate = true;
  group.add(vines);

  let elapsed = 0;
  return {
    group,
    setDensity(f) {
      vines.count = Math.max(1, Math.round(vinePts.length * f));
      mists.forEach((m, i) => m.sp.visible = i < Math.round(mists.length * Math.max(0.4, f)));
      rays.forEach((r, i) => r.visible = i < Math.round(rays.length * Math.max(0.4, f)));
    },
    update(dt, night) {
      elapsed += dt;
      for (const m of mists) {
        m.sp.position.x = m.base + Math.sin(elapsed * 0.05 + m.ph) * 40;
        m.sp.material.opacity = lerp(0.12, 0.18, night) * (0.8 + 0.2 * Math.sin(elapsed * 0.2 + m.ph));
      }
      const rayA = (1 - night) * 0.055;
      for (const r of rays) r.material.opacity = rayA * (0.7 + 0.3 * Math.sin(elapsed * 0.3 + r.position.x));
      vineMat.emissiveIntensity = 0.08 + night * 0.4;
    }
  };
}
