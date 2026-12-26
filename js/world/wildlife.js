// Herds that break when you swoop, flocks that burst out of the canopy,
// and the old circling flocks around the spires.
import * as THREE from 'three';
import { WORLD } from '../config.js';
import { heightAt, groveAt, biomeAt } from './terrain.js';
import { mulberry32, randRange, TAU, clamp, damp } from '../utils/math.js';
import { mergeParts, part } from './tiles.js';
import { Sound } from '../audio.js';

const dummy = new THREE.Object3D();
const V = new THREE.Vector3();
const UPV = new THREE.Vector3(0, 1, 0);

function herdGeo() {
  const parts = [];
  const body = new THREE.IcosahedronGeometry(1, 0); body.scale(1.7, 1.0, 1.0);
  parts.push(part(body, new THREE.Vector3(0, 2.0, 0)));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = new THREE.CylinderGeometry(0.16, 0.12, 2.0, 4);
    parts.push(part(leg, new THREE.Vector3(sx * 1.0, 1.0, sz * 0.6)));
  }
  const neck = new THREE.CylinderGeometry(0.22, 0.34, 1.5, 4);
  const q = new THREE.Quaternion().setFromUnitVectors(UPV, new THREE.Vector3(0.7, 0.7, 0).normalize());
  parts.push(part(neck, new THREE.Vector3(1.5, 2.6, 0), q));
  const head = new THREE.IcosahedronGeometry(0.42, 0); head.scale(1.5, 1, 1);
  parts.push(part(head, new THREE.Vector3(2.3, 3.2, 0)));
  return mergeParts(parts);
}

function birdGeo() {
  const body = new THREE.ConeGeometry(0.32, 1.7, 4);
  body.rotateX(Math.PI / 2);
  const w1 = new THREE.PlaneGeometry(2.4, 0.7); w1.rotateX(-Math.PI / 2); w1.translate(-1.2, 0, 0);
  const w2 = w1.clone(); w2.translate(2.4, 0, 0);
  return mergeParts([{ g: body }, { g: w1 }, { g: w2 }]);
}

export function buildWildlife(scene, roosts, islands) {
  const rng = mulberry32(31337);
  const group = new THREE.Group();
  scene.add(group);

  const hMat = new THREE.MeshStandardMaterial({ color: 0x3f7fd4, roughness: 0.75, flatShading: true });
  const bMat = new THREE.MeshStandardMaterial({ color: 0x1a3a4a, roughness: 0.85, side: THREE.DoubleSide, flatShading: true });

  // ---- Herds ----
  const animals = [];
  let guard = 0;
  while (animals.length < 140 && guard < 20000) {
    guard++;
    const cx = randRange(rng, -3400, 3400), cz = randRange(rng, -3400, 3400);
    const ch = heightAt(cx, cz);
    if (ch < WORLD.waterY + 2 || ch > 170) continue;
    if (groveAt(cx, cz) > 0.55) continue;
    const b = biomeAt(cx, cz);
    if (b === 4 || b === 5) continue;
    for (let i = 0; i < 14 && animals.length < 140; i++) {
      const a = rng() * TAU, r = Math.sqrt(rng()) * 34;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      const h = heightAt(x, z);
      if (h < WORLD.waterY + 1) continue;
      animals.push({
        home: new THREE.Vector3(x, h, z), pos: new THREE.Vector3(x, h, z),
        yaw: rng() * TAU, ph: rng() * TAU, sc: randRange(rng, 0.8, 1.5),
        flee: 0, fx: 0, fz: 0, gait: rng() * TAU
      });
    }
  }
  const herdMesh = new THREE.InstancedMesh(herdGeo(), hMat, Math.max(1, animals.length));
  herdMesh.frustumCulled = false; herdMesh.castShadow = true;
  animals.forEach((a, i) => { herdMesh.setColorAt(i, new THREE.Color().setHSL(0.55 + rng() * 0.08, 0.55, 0.45 + rng() * 0.15)); });
  if (herdMesh.instanceColor) herdMesh.instanceColor.needsUpdate = true;
  group.add(herdMesh);

  // ---- Canopy flocks ----
  const birds = [];
  const flockCount = 12;
  for (let f = 0; f < flockCount; f++) {
    const roost = roosts.length ? roosts[(rng() * roosts.length) | 0].clone() : new THREE.Vector3(randRange(rng, -2000, 2000), 60, randRange(rng, -2000, 2000));
    for (let i = 0; i < 16; i++) {
      const a = rng() * TAU, r = rng() * 12;
      birds.push({
        roost: roost.clone().add(new THREE.Vector3(Math.cos(a) * r, randRange(rng, -4, 5), Math.sin(a) * r)),
        pos: roost.clone(), vel: new THREE.Vector3(),
        state: 0, t: 0, ph: rng() * TAU, sc: randRange(rng, 0.8, 1.4),
        cx: roost.x, cz: roost.z, cy: roost.y + 42
      });
    }
  }
  // ---- Spires circling flocks ----
  const circlers = [];
  for (let i = 0; i < 40; i++) {
    const isl = islands[i % islands.length];
    circlers.push({ cx: isl.x, cy: isl.y + 44 + (i % 5) * 9, cz: isl.z, r: isl.r + 44 + (i % 7) * 13, sp: 0.24 + (i % 4) * 0.05, ph: rng() * TAU, sc: randRange(rng, 0.9, 1.5) });
  }
  const birdMesh = new THREE.InstancedMesh(birdGeo(), bMat, Math.max(1, birds.length + circlers.length));
  birdMesh.frustumCulled = false;
  group.add(birdMesh);

  let elapsed = 0, lastPos = new THREE.Vector3(), speed = 0, soundCd = 0;

  return {
    group,
    setDensity(f) {
      herdMesh.count = Math.max(1, Math.round(animals.length * Math.max(0.4, f)));
      birdMesh.count = Math.max(1, Math.round((birds.length + circlers.length) * Math.max(0.4, f)));
    },
    update(dt, playerPos, night) {
      elapsed += dt;
      speed = dt > 0 ? lastPos.distanceTo(playerPos) / dt : 0;
      lastPos.copy(playerPos);
      soundCd = Math.max(0, soundCd - dt);
      const swoop = speed > 20;

      // Herds
      const hn = herdMesh.count;
      for (let i = 0; i < hn; i++) {
        const a = animals[i];
        const dx = a.pos.x - playerPos.x, dz = a.pos.z - playerPos.z;
        const d2 = dx * dx + dz * dz;
        const above = playerPos.y - a.pos.y;
        if (swoop && d2 < 115 * 115 && above > -10 && above < 80) {
          if (a.flee <= 0) {
            const inv = 1 / Math.max(1, Math.sqrt(d2));
            const jitter = randRange(rng, -0.5, 0.5);
            a.fx = dx * inv * Math.cos(jitter) - dz * inv * Math.sin(jitter);
            a.fz = dx * inv * Math.sin(jitter) + dz * inv * Math.cos(jitter);
          }
          a.flee = 4.2;
        }
        if (a.flee > 0) {
          a.flee -= dt;
          const sp = 24 * clamp(a.flee / 4.2 + 0.35, 0, 1);
          a.pos.x += a.fx * sp * dt;
          a.pos.z += a.fz * sp * dt;
          a.yaw = Math.atan2(a.fx, a.fz);
          a.gait += dt * 14;
        } else {
          const hx = a.home.x - a.pos.x, hz = a.home.z - a.pos.z;
          const hd = Math.hypot(hx, hz);
          if (hd > 3) {
            a.pos.x += hx / hd * 6 * dt;
            a.pos.z += hz / hd * 6 * dt;
            a.yaw = Math.atan2(hx, hz);
            a.gait += dt * 6;
          } else {
            a.pos.x += Math.sin(elapsed * 0.35 + a.ph) * 0.5 * dt;
            a.pos.z += Math.cos(elapsed * 0.29 + a.ph) * 0.5 * dt;
            a.yaw += Math.sin(elapsed * 0.2 + a.ph) * 0.25 * dt;
            a.gait += dt * 1.2;
          }
        }
        a.pos.x = clamp(a.pos.x, -3800, 3800);
        a.pos.z = clamp(a.pos.z, -3800, 3800);
        a.pos.y = heightAt(a.pos.x, a.pos.z);
        const bob = Math.abs(Math.sin(a.gait)) * (a.flee > 0 ? 0.55 : 0.12);
        dummy.position.set(a.pos.x, a.pos.y + bob, a.pos.z);
        dummy.rotation.set(0, a.yaw, Math.sin(a.gait) * (a.flee > 0 ? 0.09 : 0.02));
        dummy.scale.setScalar(a.sc);
        dummy.updateMatrix();
        herdMesh.setMatrixAt(i, dummy.matrix);
      }
      herdMesh.instanceMatrix.needsUpdate = true;

      // Birds
      let bn = 0;
      const total = birdMesh.count;
      for (let i = 0; i < birds.length && bn < total; i++) {
        const b = birds[i];
        const d = b.pos.distanceTo(playerPos);
        if (b.state === 0) {
          b.pos.copy(b.roost);
          b.pos.y += Math.sin(elapsed * 1.6 + b.ph) * 0.25;
          if (swoop && d < 82) {
            b.state = 1; b.t = 0;
            const a = rng() * TAU;
            b.vel.set(Math.cos(a) * 13, 20 + rng() * 9, Math.sin(a) * 13);
            if (soundCd <= 0 && Math.random() < 0.5) { Sound.flap(0.55); soundCd = 0.6; }
          }
        } else if (b.state === 1) {
          b.t += dt;
          b.vel.y -= 9 * dt;
          b.pos.addScaledVector(b.vel, dt);
          if (b.t > 1.5) { b.state = 2; b.t = 0; }
        } else if (b.state === 2) {
          b.t += dt;
          const a = elapsed * 1.1 + b.ph;
          V.set(b.cx + Math.cos(a) * 34, b.cy + Math.sin(a * 2) * 7, b.cz + Math.sin(a) * 34);
          b.pos.lerp(V, 1 - Math.exp(-2.2 * dt));
          if (b.t > 9) { b.state = 3; b.t = 0; }
        } else {
          b.t += dt;
          b.pos.lerp(b.roost, 1 - Math.exp(-1.4 * dt));
          if (b.pos.distanceTo(b.roost) < 2.5) { b.state = 0; }
        }
        const fly = b.state !== 0;
        dummy.position.copy(b.pos);
        V.copy(b.state === 0 ? b.roost : b.pos).sub(b.pos);
        const heading = fly ? Math.atan2(b.vel.x || (b.cx - b.pos.x), b.vel.z || (b.cz - b.pos.z)) : b.ph;
        dummy.rotation.set(0, heading, fly ? Math.sin(elapsed * 6 + b.ph) * 0.35 : 0);
        const flap = fly ? (1 + Math.sin(elapsed * 15 + b.ph) * 0.6) : 0.35;
        dummy.scale.set(b.sc * flap, b.sc, b.sc);
        dummy.updateMatrix();
        birdMesh.setMatrixAt(bn++, dummy.matrix);
      }
      for (let i = 0; i < circlers.length && bn < total; i++) {
        const c = circlers[i];
        const a = elapsed * c.sp + c.ph;
        dummy.position.set(c.cx + Math.cos(a) * c.r, c.cy + Math.sin(a * 2.3) * 7, c.cz + Math.sin(a) * c.r);
        dummy.rotation.set(0, -a + Math.PI / 2, Math.sin(elapsed * 5 + c.ph) * 0.3);
        dummy.scale.set(c.sc * (1 + Math.sin(elapsed * 9 + c.ph) * 0.55), c.sc, c.sc);
        dummy.updateMatrix();
        birdMesh.setMatrixAt(bn++, dummy.matrix);
      }
      birdMesh.instanceMatrix.needsUpdate = true;
      bMat.emissive.setRGB(0.02 * night, 0.06 * night, 0.09 * night);
    }
  };
}
