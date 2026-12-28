// Valley mist and god rays. Hanging moss now lives in the tiled flora field.
import * as THREE from 'three';
import { WORLD } from '../config.js';
import { heightAt, groveAt } from './terrain.js';
import { TEX } from '../utils/textures.js';
import { mulberry32, randRange, TAU, lerp } from '../utils/math.js';

export function buildDecor(scene) {
  const rng = mulberry32(9001);
  const group = new THREE.Group();
  scene.add(group);

  // Mist banks and light shafts live in a window around the rider and wrap with it.
  const SPAN = 4200;
  const wrap = (v, c) => c + ((((v - c + SPAN / 2) % SPAN) + SPAN) % SPAN) - SPAN / 2;

  const mists = [];
  const mistMat = new THREE.SpriteMaterial({ map: TEX.cloud, color: 0xcfe8e2, transparent: true, opacity: 0.14, depthWrite: false });
  for (let i = 0; i < 46; i++) {
    const sp = new THREE.Sprite(mistMat.clone());
    const s = 300 + rng() * 420;
    sp.scale.set(s, s * 0.24, 1);
    sp.material.rotation = (rng() - 0.5) * 0.08;
    group.add(sp);
    mists.push({ sp, x: rng() * SPAN, z: rng() * SPAN, lift: 6 + rng() * 26, y0: 0, ph: rng() * TAU, on: true });
  }

  const rays = [];
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 128;
  const g2 = cv.getContext('2d');
  const gx = g2.createLinearGradient(0, 0, 64, 0);
  gx.addColorStop(0, 'rgba(255,255,255,0)'); gx.addColorStop(0.5, 'rgba(255,255,255,1)'); gx.addColorStop(1, 'rgba(255,255,255,0)');
  g2.fillStyle = gx; g2.fillRect(0, 0, 64, 128);
  g2.globalCompositeOperation = 'destination-in';
  const gy = g2.createLinearGradient(0, 0, 0, 128);
  gy.addColorStop(0, 'rgba(0,0,0,0)'); gy.addColorStop(0.35, 'rgba(0,0,0,1)'); gy.addColorStop(1, 'rgba(0,0,0,0.15)');
  g2.fillStyle = gy; g2.fillRect(0, 0, 64, 128);
  const rayTex = new THREE.CanvasTexture(cv);
  const rayGeo = new THREE.PlaneGeometry(44, 260);
  const rayMat = new THREE.MeshBasicMaterial({ map: rayTex, color: 0xffe2a8, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  for (let i = 0; i < 34; i++) {
    const m = new THREE.Mesh(rayGeo, rayMat.clone());
    m.rotation.set(0, rng() * TAU, (rng() - 0.5) * 0.4);
    group.add(m);
    rays.push({ m, x: rng() * SPAN, z: rng() * SPAN, ok: false, on: true });
  }

  // Cloud puffs hanging among the peaks, to fly past and through.
  const puffs = [];
  const puffMat = new THREE.SpriteMaterial({ map: TEX.cloud, color: 0xf4f8fb, transparent: true, opacity: 0.6, depthWrite: false });
  const PSPAN = 9000;
  for (let c = 0; c < 26; c++) {
    const cx = rng() * PSPAN, cz = rng() * PSPAN, cy = 430 + rng() * 330;
    for (let i = 0; i < 5; i++) {
      const sp = new THREE.Sprite(puffMat);
      const s = 220 + rng() * 300;
      sp.scale.set(s, s * (0.34 + rng() * 0.14), 1);
      group.add(sp);
      puffs.push({ sp, x: cx + (rng() - 0.5) * 520, y: cy + (rng() - 0.5) * 70, z: cz + (rng() - 0.5) * 340 });
    }
  }
  const pwrap = (v, c) => c + ((((v - c + PSPAN / 2) % PSPAN) + PSPAN) % PSPAN) - PSPAN / 2;

  function settle(o, x, z) {
    o.x = x; o.z = z;
    const h = heightAt(x, z);
    if (o.sp) {
      o.sp.visible = o.on && h < 220;
      o.y0 = Math.max(h, WORLD.waterY) + o.lift;
      o.sp.position.set(x, o.y0, z);
    } else {
      o.ok = h > WORLD.waterY && h < 200 && groveAt(x, z) > 0.3;
      o.m.visible = o.on && o.ok;
      o.m.position.set(x, h + 110, z);
    }
  }
  [...mists, ...rays].forEach(o => settle(o, wrap(o.x, 0), wrap(o.z, -1760)));

  let elapsed = 0;
  return {
    group,
    setDensity(f) {
      mists.forEach((m, i) => { m.on = i < Math.round(mists.length * Math.max(0.45, f)); settle(m, m.x, m.z); });
      rays.forEach((r, i) => { r.on = i < Math.round(rays.length * Math.max(0.4, f)); settle(r, r.x, r.z); });
    },
    update(dt, night, pos) {
      elapsed += dt;
      for (const p of puffs) p.sp.position.set(pwrap(p.x + elapsed * 3.2, pos.x), p.y, pwrap(p.z + elapsed * 1.1, pos.z));
      puffMat.color.setRGB(1 - night * 0.82, 1 - night * 0.8, 1 - night * 0.72);
      for (const o of [...mists, ...rays]) {
        const x = wrap(o.x, pos.x), z = wrap(o.z, pos.z);
        if (Math.abs(x - o.x) > 1 || Math.abs(z - o.z) > 1) settle(o, x, z);
      }
      for (const m of mists) {
        m.sp.position.x = m.x + Math.sin(elapsed * 0.05 + m.ph) * 45;
        m.sp.position.y = m.y0 + Math.sin(elapsed * 0.11 + m.ph) * 1.6;
        m.sp.material.opacity = lerp(0.14, 0.2, night) * (0.8 + 0.2 * Math.sin(elapsed * 0.2 + m.ph));
      }
      const rayA = (1 - night) * 0.11;
      for (const r of rays) r.m.material.opacity = rayA * (0.6 + 0.4 * Math.sin(elapsed * 0.3 + r.x));
    }
  };
}
