// Valley mist and god rays. Hanging moss now lives in the tiled flora field.
import * as THREE from 'three';
import { WORLD, PASS2_TUNE, PASS3_TUNE, PASS4_TUNE } from '../config.js';
import { heightAt, groveAt } from './terrain.js';
import { mistAt } from './haze.js';
import { TEX } from '../utils/textures.js';
import { mulberry32, randRange, TAU, lerp, clamp, smoothstep } from '../utils/math.js';

export function buildDecor(scene) {
  const rng = mulberry32(9001);
  const group = new THREE.Group();
  scene.add(group);

  // Mist banks and light shafts live in a window around the rider and wrap with it.
  const SPAN = 4200;
  const wrap = (v, c, span = SPAN) => c + ((((v - c + span / 2) % span) + span) % span) - span / 2;
  const MSPAN = 6200;      // the banks lie further apart than the shafts of light

  const mists = [];
  const mistMat = new THREE.SpriteMaterial({ map: TEX.cloud, color: 0xcfe8e2, transparent: true, opacity: 0.14, depthWrite: false });
  for (let i = 0; i < 46; i++) {
    const sp = new THREE.Sprite(mistMat.clone());
    const s = 300 + rng() * 420, high = i % 3 === 0;          // every third one is a thin upper wisp
    sp.material.rotation = (rng() - 0.5) * 0.08;
    group.add(sp);
    mists.push({ sp, s: high ? s * 0.62 : s, high, x: rng() * MSPAN, z: rng() * MSPAN, lift: high ? 22 + rng() * 26 : 5 + rng() * 14, y0: 0, valley: 0, ph: rng() * TAU, on: true });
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
    rays.push({ m, x: rng() * SPAN, z: rng() * SPAN, ok: false, on: true, wide: 0.45 + rng() * 1.2, long: 0.8 + rng() * 0.7, base: 0 });
  }

  // Cloud puffs hanging among the peaks, to fly past and through.
  const puffs = [];
  // three shades, so a bank reads as a lit top over a greyer belly
  const puffMats = [0.82, 0.93, 1.04].map(shade => Object.assign(new THREE.SpriteMaterial({ map: TEX.cloud, color: 0xf4f8fb, transparent: true, opacity: 0.6, depthWrite: false }), { userData: { shade } }));
  const PSPAN = 13000;
  for (let c = 0; c < 26; c++) {
    const cx = rng() * PSPAN, cz = rng() * PSPAN, cy = 430 + rng() * 330;
    for (let i = 0; i < 5; i++) {
      const dy = rng() - 0.5;
      const sp = new THREE.Sprite(puffMats[dy < -0.17 ? 0 : dy < 0.17 ? 1 : 2]);
      const s = 220 + rng() * 300;
      sp.scale.set(s, s * (0.34 + rng() * 0.14), 1);
      group.add(sp);
      puffs.push({ sp, x: cx + (rng() - 0.5) * 520, y: cy + dy * 70, z: cz + (rng() - 0.5) * 340 });
    }
  }
  const pwrap = (v, c) => c + ((((v - c + PSPAN / 2) % PSPAN) + PSPAN) % PSPAN) - PSPAN / 2;

  const V = PASS4_TUNE.depth.valley;
  const SEEK = [[240, 0], [-240, 0], [0, 240], [0, -240], [170, 170], [-170, -170], [170, -170], [-170, 170]];
  function settle(o, x, z) {
    o.x = x; o.z = z;
    let h = heightAt(x, z), px = x, pz = z;
    // a bank slides to the lowest ground near its spot, so they gather in rivers and gorges
    if (o.sp && V > 0) for (const [dx, dz] of SEEK) {
      const at = heightAt(x + dx * V, z + dz * V);
      if (at < h - 3) { h = at; px = x + dx * V; pz = z + dz * V; }
    }
    if (o.sp) {
      o.sp.visible = o.on && h < 160;
      // banks lie thick and wide in the river bottoms, thin on dry ground
      o.px = px; o.pz = pz;
      o.valley = Math.max(clamp((WORLD.waterY + 24 - h) / 22, 0, 1), V * mistAt(px, pz));
      const s = o.s * (0.75 + 0.55 * o.valley);
      o.w = s; o.t = s * (o.high ? 0.13 : 0.22);
      o.sp.scale.set(o.w, o.t, 1);
      o.y0 = Math.max(h, WORLD.waterY) + o.lift * (1 - 0.4 * o.valley);
      o.sp.position.set(px, o.y0, pz);
    } else {
      o.ok = h > WORLD.waterY && h < 200 && groveAt(x, z) > 0.3;
      o.m.visible = o.on && o.ok;
      o.base = h;
    }
  }
  [...mists, ...rays].forEach(o => settle(o, wrap(o.x, 0), wrap(o.z, -1760)));

  const M = PASS2_TUNE.mist, A = PASS3_TUNE.air, L = PASS3_TUNE.life;
  let tierMist = 1, drift = 1, elapsed = 0;
  const white = new THREE.Color(0xffffff), haze = new THREE.Color(), warm = new THREE.Color(), gold = new THREE.Color(0xffe2a8), glow = new THREE.Color();
  const axis = new THREE.Vector3(), right = new THREE.Vector3(), facing = new THREE.Vector3(), basis = new THREE.Matrix4();
  return {
    group,
    setDensity(f, q) {
      tierMist = (PASS2_TUNE.tier[q] || PASS2_TUNE.tier.high).mist;
      drift = L.drift * (PASS3_TUNE.tier[q] || PASS3_TUNE.tier.high).motion;
      mists.forEach((m, i) => { m.on = i < Math.round(mists.length * Math.max(0.45, f)); settle(m, m.x, m.z); });
      rays.forEach((r, i) => { r.on = i < Math.round(rays.length * Math.max(0.4, f)); settle(r, r.x, r.z); });
      puffs.forEach((p, i) => { p.sp.visible = i < Math.round(puffs.length * Math.min(1, tierMist)); });
    },
    update(dt, night, pos, atmos) {
      elapsed += dt;
      for (const p of puffs) p.sp.position.set(pwrap(p.x + elapsed * 3.2, pos.x), p.y, pwrap(p.z + elapsed * 1.1, pos.z));
      // lit tops take the sun's colour and bellies the air's, so banks have a shape at dawn and dusk
      glow.copy(atmos.sunCol);
      for (const m of puffMats) {
        const k = Math.max(0, 0.93 + (m.userData.shade - 0.93) * 1.4 * A.contrast);
        const top = clamp((m.userData.shade - 0.82) / 0.22, 0, 1);
        m.color.setRGB(k, k, k).lerp(haze.copy(atmos.fogColor), Math.min(1, (1 - top) * 0.3 * A.contrast));
        m.color.lerp(glow, Math.min(1, top * 0.4 * A.contrast * (1 - night)));
        m.color.r *= 1 - night * 0.82; m.color.g *= 1 - night * 0.8; m.color.b *= 1 - night * 0.72;
        m.opacity = Math.min(1, 0.6 * M.puffs);
      }
      for (const o of [...mists, ...rays]) {
        const span = o.sp ? MSPAN : SPAN, x = wrap(o.x, pos.x, span), z = wrap(o.z, pos.z, span);
        if (Math.abs(x - o.x) > 1 || Math.abs(z - o.z) > 1) settle(o, x, z);
      }
      // the banks take the colour of the air, warmed by a low sun
      haze.copy(atmos.fogColor).lerp(white, 0.42).lerp(atmos.sunCol, 0.18 * (1 - night));
      for (const m of mists) {
        m.sp.position.x = m.px + Math.sin(elapsed * 0.05 + m.ph) * 45;
        m.sp.position.z = m.pz + Math.sin(elapsed * 0.037 + m.ph * 1.7) * 28 * drift;
        m.sp.position.y = m.y0 + Math.sin(elapsed * 0.11 + m.ph) * 1.6;
        // thin out close by, so flying through one never shows a hard card
        const near = smoothstep(90, 340, Math.hypot(m.sp.position.x - pos.x, m.sp.position.y - pos.y, m.sp.position.z - pos.z));
        m.sp.material.color.copy(haze);
        const swell = Math.sin(elapsed * 0.09 + m.ph * 2.3) * 0.05 * drift;
        m.sp.scale.set(m.w * (1 + swell), m.t * (1 - swell), 1);
        m.sp.material.opacity = Math.min(0.45, lerp(1, 1.35, night) * lerp(0.055 + 0.125 * m.valley, 0.018 + 0.135 * m.valley, V) * (m.high ? 0.75 : 1) * near * M.banks * tierMist * (0.8 + 0.2 * Math.sin(elapsed * 0.2 + m.ph)));
      }
      // shafts lie along the sun's own direction and turn to face the rider
      axis.copy(atmos.lightDir); axis.y = Math.max(axis.y, 0.42); axis.normalize();
      warm.copy(atmos.sunCol).lerp(gold, 0.5);
      const rayA = (1 - night) * 0.105 * (1 + (1 - axis.y) * 0.9 * A.contrast) * M.rays * A.rays * tierMist;
      for (const r of rays) {
        if (!r.m.visible) continue;
        r.m.position.set(r.x, r.base + 30, r.z).addScaledVector(axis, 115 * r.long);
        facing.subVectors(pos, r.m.position);
        const reach = 130 * r.long, along = clamp(facing.dot(axis), -reach, reach);
        const d = Math.hypot(facing.x - axis.x * along, facing.y - axis.y * along, facing.z - axis.z * along);
        right.crossVectors(axis, facing).normalize();
        facing.crossVectors(right, axis);
        r.m.quaternion.setFromRotationMatrix(basis.makeBasis(right, axis, facing));
        // the shaft breathes and flickers as leaves move across it
        r.m.scale.set(r.wide * (1 + 0.13 * drift * Math.sin(elapsed * 0.23 + r.z)), r.long, 1);
        const shimmer = 0.62 + 0.28 * Math.sin(elapsed * 0.3 + r.x) + 0.12 * drift * Math.sin(elapsed * 1.6 + r.z) * Math.sin(elapsed * 0.7 + r.x);
        r.m.material.color.copy(warm);
        r.m.material.opacity = rayA * smoothstep(45, 210, d) * smoothstep(2400, 1100, d) * shimmer;
      }
    }
  };
}
