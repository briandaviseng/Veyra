// The living world. Animals are grown cell by cell around the rider: grazing
// sailbacks and titanbacks in the clearings, stilt-waders in the shallows,
// bright skimmer flocks, gliding mantles and wild four-wings overhead.
import * as THREE from 'three';
import { WORLD, PASS3_TUNE } from '../config.js';
import { bio } from './foliage.js';
import { heightAt, groveAt, biomeAt, slopeAt } from './terrain.js';
import { mulberry32, randRange, TAU, clamp } from '../utils/math.js';
import { Sound } from '../audio.js';

const CELL = 520;
const dummy = new THREE.Object3D();

// ---------------------------------------------------------------- geometry
class Beast {
  constructor() { this.p = []; this.n = []; this.c = []; this.limb = []; this.tint = []; this.glow = []; this.idx = []; }
  add(geo, color, { at, rot, scale, tint = 0, glow = 0, limb = null } = {}) {
    if (scale) geo.scale(scale[0], scale[1], scale[2]);
    if (rot) geo.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2])));
    if (at) geo.translate(at[0], at[1], at[2]);
    const pos = geo.attributes.position, nor = geo.attributes.normal, base = this.p.length / 3;
    const c = new THREE.Color(color);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      this.p.push(x, y, z); this.n.push(nor.getX(i), nor.getY(i), nor.getZ(i));
      this.c.push(c.r, c.g, c.b);
      const l = limb ? limb(x, y, z) : [0, 0, 0, 0];
      this.limb.push(l[0], l[1], l[2], l[3]);
      this.tint.push(tint); this.glow.push(glow);
    }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) this.idx.push(base + geo.index.array[i]);
    else for (let i = 0; i < pos.count; i++) this.idx.push(base + i);
    geo.dispose();
    return this;
  }
  // flat polygon (wings, sails, fins)
  sheet(points, color, opts = {}) {
    const g = new THREE.BufferGeometry();
    const flat = [];
    for (let i = 1; i < points.length - 1; i++) flat.push(...points[0], ...points[i], ...points[i + 1]);
    g.setAttribute('position', new THREE.Float32BufferAttribute(flat, 3));
    g.computeVertexNormals();
    return this.add(g, color, opts);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aLimb', new THREE.Float32BufferAttribute(this.limb, 4));
    g.setAttribute('aTint', new THREE.Float32BufferAttribute(this.tint, 1));
    g.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.glow, 1));
    g.setIndex(this.idx);
    return g;
  }
}
const ball = (r = 1, d = 1) => new THREE.IcosahedronGeometry(r, d);
const tube = (a, b, len, seg = 5) => { const g = new THREE.CylinderGeometry(a, b, len, seg, 3); return g; };
const leg = (phase, hip) => (x, y) => [Math.max(0, (hip - y) / hip), phase, 0, 0];
const headW = (from, to) => (x, y, z) => [0, 0, 0, clamp((z - from) / (to - from), 0, 1)];

function sailback() {
  const B = new Beast();
  B.add(ball(1, 2), 0xffffff, { scale: [1.15, 1.25, 2.3], at: [0, 3.2, 0], tint: 1 });
  B.add(ball(1, 1), 0xe8d8a8, { scale: [0.95, 0.8, 1.8], at: [0, 2.75, 0.1] });
  for (const [sx, sz, ph] of [[-1, 1, 0], [1, 1, Math.PI], [-1, -1, Math.PI], [1, -1, 0]]) {
    B.add(tube(0.34, 0.16, 3.2), 0xffffff, { at: [sx * 0.75, 1.6, sz * 1.45], tint: 1, limb: leg(ph, 3.2) });
    B.add(ball(0.24, 0), 0x22263a, { at: [sx * 0.75, 0.15, sz * 1.45], limb: leg(ph, 3.2) });
  }
  B.add(tube(0.38, 0.62, 2.6, 6), 0xffffff, { rot: [0.75, 0, 0], at: [0, 4.5, 2.4], tint: 1, limb: headW(1.6, 3.4) });
  B.add(ball(0.55, 1), 0xffffff, { scale: [0.85, 0.85, 1.55], at: [0, 5.5, 3.5], tint: 1, limb: headW(1.6, 3.4) });
  for (const sx of [-1, 1]) {
    B.sheet([[sx * 0.3, 5.8, 3.4], [sx * 1.6, 7.4, 2.4], [sx * 0.9, 6.0, 2.3]], 0xff8a2a, { glow: 0.25, limb: headW(1.6, 3.4) });
    B.add(ball(0.12, 0), 0xfff3a0, { at: [sx * 0.42, 5.65, 3.9], glow: 0.8, limb: headW(1.6, 3.4) });
  }
  B.sheet([[0, 4.3, 1.7], [0, 6.4, 0.7], [0, 6.0, -0.4], [0, 6.6, -1.1], [0, 4.2, -1.8]], 0xff6a2a, { glow: 0.15 });
  B.add(tube(0.08, 0.5, 3.4), 0xffffff, { rot: [-1.95, 0, 0], at: [0, 2.9, -3.5], tint: 1 });
  B.sheet([[0, 2.3, -5.0], [0, 3.6, -5.9], [0, 2.0, -6.4], [0, 1.6, -5.6]], 0xff6a2a);
  for (let i = 0; i < 6; i++) for (const sx of [-1, 1]) B.add(ball(0.16, 0), 0x9ff8ff, { at: [sx * 1.12, 3.5 - (i % 2) * 0.35, 1.3 - i * 0.52], glow: 0.7 });
  return B.build();
}

function strider() {
  const B = new Beast();
  B.add(ball(1, 2), 0xffffff, { scale: [0.8, 0.85, 1.6], at: [0, 4.6, 0], tint: 1 });
  for (const [sx, ph] of [[-1, 0], [1, Math.PI]]) {
    B.add(tube(0.14, 0.08, 4.6), 0x3a3048, { at: [sx * 0.45, 2.3, 0], limb: leg(ph, 4.6) });
    B.sheet([[sx * 0.45, 0.1, -0.2], [sx * 0.45 - 0.5, 0, 0.9], [sx * 0.45 + 0.5, 0, 0.9]], 0x3a3048, { limb: leg(ph, 4.6) });
    B.sheet([[sx * 0.7, 5.1, 0.7], [sx * 1.9, 4.6, -1.3], [sx * 0.6, 4.3, -1.6]], 0xffd34a, { glow: 0.1 });
  }
  B.add(tube(0.17, 0.3, 3.4), 0xffffff, { rot: [0.5, 0, 0], at: [0, 6.3, 1.7], tint: 1, limb: headW(0.8, 2.6) });
  B.add(ball(0.4, 1), 0xffffff, { scale: [0.8, 0.8, 1.3], at: [0, 8.0, 2.55], tint: 1, limb: headW(0.8, 2.6) });
  B.add(new THREE.ConeGeometry(0.2, 1.7, 5), 0xffb02e, { rot: [1.75, 0, 0], at: [0, 7.85, 3.7], limb: headW(0.8, 2.6) });
  B.sheet([[0, 8.3, 2.4], [0, 9.6, 1.2], [0, 8.5, 1.4]], 0xff4a8a, { glow: 0.3, limb: headW(0.8, 2.6) });
  B.sheet([[0, 4.9, -1.3], [0, 5.6, -3.4], [0, 3.6, -3.0]], 0xff4a8a);
  return B.build();
}

function titanback() {
  const B = new Beast();
  B.add(ball(1, 2), 0xffffff, { scale: [3.3, 2.9, 6.6], at: [0, 7, 0], tint: 1 });
  B.add(ball(1, 1), 0xd9c9a0, { scale: [2.8, 2.0, 5.4], at: [0, 5.7, 0] });
  for (const [sz, ph] of [[3.8, 0], [0, 2.1], [-3.8, 4.2]]) for (const sx of [-1, 1]) {
    B.add(tube(1.0, 0.62, 6.4, 6), 0xffffff, { at: [sx * 2.5, 3.2, sz], tint: 1, limb: leg(ph + (sx > 0 ? Math.PI : 0), 6.4) });
  }
  B.add(tube(1.2, 1.9, 4.4, 7), 0xffffff, { rot: [1.2, 0, 0], at: [0, 8, 7], tint: 1, limb: headW(5, 10) });
  B.add(ball(1.7, 1), 0xffffff, { scale: [1.15, 0.8, 1.45], at: [0, 8.7, 9.8], tint: 1, limb: headW(5, 10) });
  for (const sx of [-1, 1]) B.add(new THREE.ConeGeometry(0.55, 3.8, 6), 0xf0e2c0, { rot: [1.9, 0, sx * -0.55], at: [sx * 2.4, 8.4, 11.2], limb: headW(5, 10) });
  for (let i = 0; i < 6; i++) {
    const z = 4.5 - i * 1.8;
    B.sheet([[0, 9.4, z + 0.8], [0, 12.6 - Math.abs(i - 2) * 0.5, z - 0.5], [0, 9.4, z - 1.1]], 0xd8502a, { glow: 0.12 });
    for (const sx of [-1, 1]) B.add(ball(0.34, 0), 0x6ff8e8, { at: [sx * 3.15, 7.6 - (i % 2) * 0.6, z - 0.4], glow: 0.7 });
  }
  B.add(tube(0.2, 1.4, 7), 0xffffff, { rot: [-1.85, 0, 0], at: [0, 6.6, -9.4], tint: 1 });
  return B.build();
}

// wing weight grows toward the tip so the shader can flap it
const wingW = (span, phase = 0) => (x) => [0, phase, Math.pow(Math.min(1, Math.abs(x) / span), 1.4) * span * 0.55, 0];

function skimmer() {
  const B = new Beast();
  B.add(ball(1, 1), 0xffffff, { scale: [0.28, 0.28, 0.95], tint: 1 });
  B.add(new THREE.ConeGeometry(0.13, 0.55, 4), 0xffc23d, { rot: [Math.PI / 2, 0, 0], at: [0, 0, 1.15] });
  for (const s of [-1, 1]) {
    B.sheet([[s * 0.2, 0.05, 0.45], [s * 1.5, 0.1, 0.2], [s * 2.1, 0.05, -0.5], [s * 0.2, 0.05, -0.4]], 0xffffff, { tint: 1, limb: wingW(2.1) });
    B.sheet([[s * 1.5, 0.11, 0.2], [s * 2.1, 0.06, -0.5], [s * 1.1, 0.06, -0.35]], 0x2a1a3a, { limb: wingW(2.1) });
  }
  B.sheet([[0, 0, -0.8], [0.45, 0, -1.7], [0, 0, -1.35], [-0.45, 0, -1.7]], 0xff4a8a);
  return B.build();
}

function mantle() {
  const B = new Beast();
  B.add(ball(1, 2), 0xffffff, { scale: [2.0, 0.9, 4.2], tint: 1 });
  for (const s of [-1, 1]) {
    B.sheet([[s * 1.2, 0.2, 3.0], [s * 6.5, 0.3, 1.4], [s * 11.5, 0.2, -1.8], [s * 6.0, 0.15, -2.2], [s * 1.2, 0.2, -2.6]], 0xffffff, { tint: 1, limb: wingW(11.5) });
    B.sheet([[s * 6.5, 0.36, 1.4], [s * 11.5, 0.26, -1.8], [s * 7.5, 0.3, -1.0]], 0xff8a2a, { glow: 0.25, limb: wingW(11.5) });
    for (let i = 0; i < 4; i++) B.add(ball(0.28, 0), 0x9ff8ff, { at: [s * (2.4 + i * 1.7), 0.35, 0.6 - i * 0.45], glow: 0.9, limb: wingW(11.5) });
    B.add(ball(0.2, 0), 0xfff3a0, { at: [s * 0.9, 0.4, 3.7], glow: 0.8 });
  }
  B.add(tube(0.05, 0.4, 11), 0xffffff, { rot: [Math.PI / 2, 0, 0], at: [0, 0, -9], tint: 1, limb: (x, y, z) => [0, z * 0.45, Math.max(0, -z - 4) * 0.12, 0] });
  return B.build();
}

function fourwing() {
  const B = new Beast();
  B.add(ball(1, 1), 0xffffff, { scale: [0.6, 0.65, 2.3], tint: 1 });
  B.add(tube(0.2, 0.4, 2.0), 0xffffff, { rot: [1.25, 0, 0], at: [0, 0.3, 2.7], tint: 1 });
  B.add(ball(0.5, 1), 0xd8402a, { scale: [0.8, 0.7, 1.6], at: [0, 0.55, 4.0] });
  for (const s of [-1, 1]) {
    B.sheet([[s * 0.4, 0.2, 1.3], [s * 3.4, 0.5, 1.2], [s * 6.6, 0.3, -0.6], [s * 3.6, 0.2, -0.4], [s * 2.2, 0.15, -1.2], [s * 0.4, 0.15, -0.3]], 0xffffff, { tint: 1, limb: wingW(6.6) });
    B.sheet([[s * 3.4, 0.52, 1.2], [s * 6.6, 0.32, -0.6], [s * 4.0, 0.4, 0.3]], 0xff6a2a, { limb: wingW(6.6) });
    B.sheet([[s * 0.4, -0.1, -0.6], [s * 3.6, 0, -2.2], [s * 2.0, -0.05, -2.4], [s * 0.4, -0.1, -1.8]], 0xffc04a, { limb: wingW(6.6, 1.1) });
  }
  B.add(tube(0.05, 0.3, 4.4), 0xffffff, { rot: [Math.PI / 2, 0, 0], at: [0, 0, -4.3], tint: 1 });
  B.sheet([[0, 0, -6.2], [1.1, 0, -7.4], [0, 0, -7.0], [-1.1, 0, -7.4]], 0xd8402a);
  return B.build();
}

// ---------------------------------------------------------------- material
const beastU = { uNight: { value: 0 } };
function beastMaterial() {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, beastU);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aLimb; attribute float aTint; attribute float aGlow; attribute vec3 aAnim; varying float vGlow;')
      .replace('#include <color_vertex>', `
        vColor = vec3(1.0) * color;
        #ifdef USE_INSTANCING_COLOR
          vColor *= mix(vec3(1.0), instanceColor, aTint);
        #endif
        vGlow = aGlow;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float ph = aAnim.x + aLimb.y;
        transformed.z += sin(ph) * aAnim.y * aLimb.x * 1.1;
        transformed.y += max(0.0, cos(ph)) * aAnim.y * aLimb.x * 0.45;
        transformed.y += sin(ph) * aAnim.y * aLimb.z;
        transformed.y -= aAnim.z * aLimb.w * (transformed.y * 0.72);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNight; varying float vGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * (0.14 + vGlow * (0.3 + uNight * 2.4));');
  };
  mat.customProgramCacheKey = () => 'beast';
  return mat;
}

class Pool {
  constructor(group, geo, mat, cap) {
    this.cap = cap; this.n = 0; this.scale = 1;
    this.anim = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    this.anim.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aAnim', this.anim);
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    const c = new THREE.Color(1, 1, 1);
    for (let i = 0; i < cap; i++) this.mesh.setColorAt(i, c);
    this.mesh.count = 0;
    group.add(this.mesh);
  }
  begin() { this.n = 0; }
  put(a, phase, amp, graze) {
    if (this.n >= this.cap) return;
    const i = this.n++;
    dummy.updateMatrix();
    this.mesh.setMatrixAt(i, dummy.matrix);
    this.mesh.setColorAt(i, a.col);
    this.anim.setXYZ(i, phase, amp, graze);
  }
  end() {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor.needsUpdate = true;
    this.anim.needsUpdate = true;
  }
}

const COLS = {
  sailback: [0x3f78f0, 0x2aa8e8, 0x6a58e8, 0x28c8c0],
  strider: [0xf4f0ff, 0xff90b8, 0x90e8d0, 0xffb060],
  titanback: [0x7a86a8, 0x8a7a9a, 0x5a8a86],
  skimmer: [0xff7a30, 0xff4a9a, 0x30d8f0, 0xffe040, 0xb070ff, 0xffffff],
  mantle: [0x4a6ae0, 0x8a50d0, 0x2aa89a],
  fourwing: [0x30b860, 0x2a90d0, 0xd08030, 0xa050c0]
};

export function buildWildlife(scene, islands) {
  const group = new THREE.Group();
  scene.add(group);
  const mat = beastMaterial();
  const pools = {
    sailback: new Pool(group, sailback(), mat, 420),
    strider: new Pool(group, strider(), mat, 220),
    titanback: new Pool(group, titanback(), mat, 40),
    skimmer: new Pool(group, skimmer(), mat, 700),
    mantle: new Pool(group, mantle(), mat, 60),
    fourwing: new Pool(group, fourwing(), mat, 120)
  };

  const cells = new Map();
  let density = 1;
  const pickCol = (rng, k) => new THREE.Color(COLS[k][(rng() * COLS[k].length) | 0]);

  function findSpot(rng, x0, z0, test) {
    for (let t = 0; t < 14; t++) {
      const x = x0 + rng() * CELL, z = z0 + rng() * CELL;
      if (Math.abs(x) > WORLD.bounds || Math.abs(z) > WORLD.bounds) continue;
      const h = heightAt(x, z);
      if (test(x, z, h)) return { x, z, h };
    }
    return null;
  }

  function populate(i, j) {
    const rng = mulberry32((Math.imul(i + 911, 73856093) ^ Math.imul(j + 577, 19349663)) >>> 0);
    const x0 = i * CELL, z0 = j * CELL;
    const cell = { ground: [], flocks: [], sky: [] };

    const herd = (kind, spot, count, spread, sc0, sc1, wet) => {
      const col = pickCol(rng, kind);
      for (let n = 0; n < count; n++) {
        const a = rng() * TAU, r = Math.sqrt(rng()) * spread;
        const x = spot.x + Math.cos(a) * r, z = spot.z + Math.sin(a) * r, h = heightAt(x, z);
        if (wet ? (h > WORLD.waterY + 2.5 || h < WORLD.waterY - 3.5) : h < WORLD.waterY + 0.8) continue;
        cell.ground.push({ kind, x, z, h, hx: x, hz: z, wet, yaw: rng() * TAU, ph: rng() * TAU, gait: rng() * TAU,
          sc: randRange(rng, sc0, sc1), flee: 0, fx: 0, fz: 0, walk: 0, col: col.clone().offsetHSL(0, 0, (rng() - 0.5) * 0.12) });
      }
    };
    const open = (x, z, h) => h > WORLD.waterY + 1.5 && h < 240 && groveAt(x, z) < 0.45 && slopeAt(x, z) < 0.4;
    for (let k = 0; k < 2; k++) {
      const s = findSpot(rng, x0, z0, open);
      if (!s || rng() > (k ? 0.45 : 0.9)) continue;
      const b = biomeAt(s.x, s.z);
      if (rng() < (b === 1 || b === 2 ? 0.22 : 0.07)) herd('titanback', s, 1 + ((rng() * 3) | 0), 60, 0.8, 1.35);
      else herd('sailback', s, 6 + ((rng() * 9) | 0), 46, 0.9, 1.7);
    }
    const shore = findSpot(rng, x0, z0, (x, z, h) => h > WORLD.waterY - 2.5 && h < WORLD.waterY + 1.2);
    if (shore && rng() < 0.85) herd('strider', shore, 4 + ((rng() * 7) | 0), 40, 0.8, 1.35, true);

    const nFlock = rng() < 0.86 ? 1 + (rng() < 0.42 ? 1 : 0) : 0;
    for (let f = 0; f < nFlock; f++) {
      const x = x0 + rng() * CELL, z = z0 + rng() * CELL;
      const col = pickCol(rng, 'skimmer');
      const flock = { x, z, y: Math.max(heightAt(x, z), WORLD.waterY) + randRange(rng, 34, 90), r: randRange(rng, 40, 130), sp: randRange(rng, 0.14, 0.3) * (rng() < 0.5 ? -1 : 1), ph: rng() * TAU, scare: 0, birds: [] };
      const n = 14 + ((rng() * 18) | 0);
      for (let k = 0; k < n; k++) flock.birds.push({ dx: (rng() - 0.5) * 34, dy: (rng() - 0.5) * 12, dz: (rng() - 0.5) * 34, ph: rng() * TAU, sc: randRange(rng, 0.8, 1.5), col });
      cell.flocks.push(flock);
    }
    if (rng() < 0.3) {
      const x = x0 + rng() * CELL, z = z0 + rng() * CELL, col = pickCol(rng, 'mantle');
      const y = Math.max(heightAt(x, z), WORLD.waterY) + randRange(rng, 110, 260), n = 1 + ((rng() * 3) | 0);
      for (let k = 0; k < n; k++) cell.sky.push({ kind: 'mantle', x, z, y: y + k * 16, r: randRange(rng, 120, 340), sp: randRange(rng, 0.03, 0.07), ph: rng() * TAU + k * 0.5, sc: randRange(rng, 0.9, 1.8), col, rate: 1.1, amp: 0.34 });
    }
    if (rng() < 0.3) {
      const x = x0 + rng() * CELL, z = z0 + rng() * CELL, col = pickCol(rng, 'fourwing');
      const y = Math.max(heightAt(x, z), WORLD.waterY) + randRange(rng, 80, 220), r = randRange(rng, 90, 260), ph = rng() * TAU;
      const n = 3 + ((rng() * 4) | 0);
      for (let k = 0; k < n; k++) cell.sky.push({ kind: 'fourwing', x, z, y: y + randRange(rng, -12, 12), r: r + randRange(rng, -26, 26), sp: 0.11, ph: ph + k * 0.13, sc: randRange(rng, 0.9, 1.3), col, rate: 5.2, amp: 0.3 });
    }
    return cell;
  }

  // permanent rookeries wheeling round the floating chains
  const rng = mulberry32(31337);
  const rook = [];
  for (const isl of islands) for (let k = 0; k < 8; k++) {
    rook.push({ kind: 'fourwing', x: isl.x, z: isl.z, y: isl.y + 40 + (k % 4) * 16, r: isl.r + 40 + (k % 5) * 18, sp: 0.13 + (k % 3) * 0.03, ph: rng() * TAU, sc: randRange(rng, 0.8, 1.2), col: pickCol(rng, 'fourwing'), rate: 5, amp: 0.3 });
  }

  let elapsed = 0, soundCd = 0, speed = 0;
  const lastPos = new THREE.Vector3();
  let lastI = 1e9, lastJ = 1e9;

  function stream(p, range, budget) {
    const ci = Math.floor(p.x / CELL), cj = Math.floor(p.z / CELL), R = Math.ceil(range / CELL);
    if (ci !== lastI || cj !== lastJ) {
      for (const [key, c] of cells) if (Math.hypot(c.i - ci, c.j - cj) > R + 1) cells.delete(key);
      lastI = ci; lastJ = cj;
    }
    for (let di = -R; di <= R && budget > 0; di++) for (let dj = -R; dj <= R && budget > 0; dj++) {
      if (di * di + dj * dj > R * R + 1) continue;
      const key = (ci + di) + ',' + (cj + dj);
      if (cells.has(key)) continue;
      const c = populate(ci + di, cj + dj);
      c.i = ci + di; c.j = cj + dj;
      cells.set(key, c);
      budget--;
    }
  }

  function circle(o, t) {
    const a = t * o.sp + o.ph;
    dummy.position.set(o.x + Math.cos(a) * o.r, o.y + Math.sin(a * 2.3 + o.ph) * 9, o.z + Math.sin(a) * o.r);
    const dir = Math.sign(o.sp) || 1;
    dummy.rotation.set(0, Math.atan2(-Math.sin(a) * dir, Math.cos(a) * dir), 0.22 * dir);
    dummy.scale.setScalar(o.sc);
    pools[o.kind].put(o, t * o.rate + o.ph * 7, o.amp, 0);
  }

  return {
    group,
    setDensity(f) { density = Math.max(0.45, Math.min(1, f + 0.15)); cells.clear(); lastI = 1e9; },
    prewarm(p) { stream(p, 1700, 999); },
    stats() { return Object.fromEntries(Object.entries(pools).map(([k, v]) => [k, v.n])); },
    update(dt, playerPos, night) {
      elapsed += dt;
      beastU.uNight.value = bio() * PASS3_TUNE.night.foliage;
      speed = dt > 0 ? lastPos.distanceTo(playerPos) / dt : 0;
      lastPos.copy(playerPos);
      soundCd = Math.max(0, soundCd - dt);
      const swoop = speed > 11 && speed < 400;
      stream(playerPos, 1700 * (0.6 + 0.4 * density), 2);
      for (const k in pools) pools[k].begin();
      let nth = 0;

      for (const cell of cells.values()) {
        for (const a of cell.ground) {
          if (density < 1 && ((nth++ * 0.618) % 1) > density) continue;
          const dx = a.x - playerPos.x, dz = a.z - playerPos.z, d2 = dx * dx + dz * dz;
          if (d2 > 1600 * 1600) continue;
          const above = playerPos.y - a.h;
          if (swoop && d2 < 120 * 120 && above > -10 && above < 75) {
            if (a.flee <= 0) {
              const inv = 1 / Math.max(1, Math.sqrt(d2)), j = (a.ph % 1) - 0.5;
              a.fx = dx * inv * Math.cos(j) - dz * inv * Math.sin(j);
              a.fz = dx * inv * Math.sin(j) + dz * inv * Math.cos(j);
            }
            a.flee = 4.5;
          }
          const big = a.kind === 'titanback';
          let amp = 0, graze = 0, rate = 0;
          if (a.flee > 0) {
            a.flee -= dt;
            const sp = (big ? 8 : 20) * clamp(a.flee / 4.5 + 0.35, 0, 1);
            const nx = a.x + a.fx * sp * dt, nz = a.z + a.fz * sp * dt, nh = heightAt(nx, nz);
            if (nh > WORLD.waterY - 4) { a.x = nx; a.z = nz; a.h = nh; }
            a.yaw = Math.atan2(a.fx, a.fz);
            amp = 0.8; rate = big ? 4 : 11;
          } else {
            // graze, then amble a few steps
            const cycle = Math.sin(elapsed * 0.13 + a.ph * 3);
            const hx = a.hx - a.x, hz = a.hz - a.z, hd = hx * hx + hz * hz;
            if (cycle > 0.45 || hd > 900) {
              const want = hd > 900 ? Math.atan2(hx, hz) : a.ph + Math.sin(elapsed * 0.05 + a.ph) * 2;
              let diff = want - a.yaw; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
              a.yaw += diff * Math.min(1, dt * 1.5);
              const sp = big ? 2.2 : 3.4;
              const nx = a.x + Math.sin(a.yaw) * sp * dt, nz = a.z + Math.cos(a.yaw) * sp * dt, nh = heightAt(nx, nz);
              if (a.wet ? (nh < WORLD.waterY + 2.5 && nh > WORLD.waterY - 3.5) : nh > WORLD.waterY + 0.6) { a.x = nx; a.z = nz; a.h = nh; }
              amp = 0.42; rate = big ? 1.8 : 4.2;
            } else graze = clamp((0.3 - cycle) * 1.6, 0, 1) * (0.85 + 0.15 * Math.sin(elapsed * 1.7 + a.ph));
          }
          a.gait += dt * rate;
          dummy.position.set(a.x, a.h + (a.flee > 0 ? Math.abs(Math.sin(a.gait)) * 0.6 : 0), a.z);
          dummy.rotation.set(0, a.yaw, 0);
          dummy.scale.setScalar(a.sc);
          pools[a.kind].put(a, a.gait, amp, graze);
        }

        for (const f of cell.flocks) {
          const a = elapsed * f.sp + f.ph;
          const cx = f.x + Math.cos(a) * f.r, cz = f.z + Math.sin(a) * f.r, cy = f.y + Math.sin(a * 1.7) * 10;
          const d = Math.hypot(cx - playerPos.x, cy - playerPos.y, cz - playerPos.z);
          if (d > 1500) continue;
          if (swoop && d < 75 && f.scare <= 0) { f.scare = 6; if (soundCd <= 0) { Sound.flap(0.55); soundCd = 1; } }
          if (f.scare > 0) f.scare -= dt;
          const burst = f.scare > 0 ? Math.sin((6 - f.scare) / 6 * Math.PI) : 0;
          const dir = Math.sign(f.sp);
          const yaw = Math.atan2(-Math.sin(a) * dir, Math.cos(a) * dir);
          for (const b of f.birds) {
            const wob = Math.sin(elapsed * 0.9 + b.ph);
            dummy.position.set(cx + b.dx * (1 + burst * 2.4) + wob * 3, cy + b.dy * (1 + burst * 2) + burst * 26 + Math.sin(elapsed * 1.7 + b.ph) * 2, cz + b.dz * (1 + burst * 2.4));
            dummy.rotation.set(0, yaw + wob * 0.2, wob * 0.25);
            dummy.scale.setScalar(b.sc);
            pools.skimmer.put(b, elapsed * (9 + burst * 7) + b.ph, 0.42, 0);
          }
        }
        for (const s of cell.sky) circle(s, elapsed);
      }
      for (const r of rook) if (Math.abs(r.x - playerPos.x) < 2600 && Math.abs(r.z - playerPos.z) < 2600) circle(r, elapsed);
      for (const k in pools) pools[k].end();
    }
  };
}
