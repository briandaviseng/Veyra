// The streamed forest. Nothing is planted up front: blocks of jungle are grown
// around the rider as they fly, from the same deterministic grid every time,
// with three levels of detail so the canopy can be dense and the map huge.
import * as THREE from 'three';
import { WORLD, STRETCH, SITES, BIOMES, PASS4_TUNE } from '../config.js';
import { heightAt, slopeAt, groveAt, biomeAt } from './terrain.js';
import { clearingAt, cliffSide, riverDist, RING_PATH } from './kinglor.js';
import { nearWall, GREAT_TREES } from './plateau.js';
import { Geo, CELL, crown, strand, foliageMaterial } from './foliage.js';
import { mulberry32, lerp, TAU } from '../utils/math.js';

const S = 22;                       // canopy grid spacing
const SIZE = [264, 792, 2376];      // near cell, mid block, far block
const RANGE = [330, 1500, 4300];    // detail distances at full quality
const QUAL = { low: { r: 0.56, d: 0.56 }, medium: { r: 0.76, d: 0.76 }, high: { r: 0.95, d: 0.94 }, ultra: { r: 1.2, d: 1 } };

const hex = (list) => list.map(h => new THREE.Color(h));
const PAL = [
  hex([0x4fe08a, 0x2fd0a0, 0x72f070, 0x30c4b4, 0x9cf060, 0x46c070]),
  hex([0xf4d354, 0xe0b23c, 0xfae878, 0xcabb48]),
  hex([0xbcf060, 0x98e052, 0xd8f878, 0x70d878]),
  hex([0xbea0ff, 0xd8c0ff, 0x98a8ff, 0xeeaeff]),
  hex([0xf49c4c, 0xd87840, 0xe8bc58, 0xacbc4c]),
  hex([0xd8f0f6, 0xbce0e8, 0xf0f8ff]),
  hex([0x40e4c4, 0x34c4d4, 0x70f8b4, 0x52d894]),
  hex([0xff84c8, 0xf06ae0, 0xffaab4, 0xd882ff, 0x74d884])
];
const ACCENT = hex([0xe468ff, 0xff70bc, 0x48ecff, 0xa488ff, 0xff9c58]);
const BARK = [0.34, 0.27, 0.2], STEM = [0.3, 0.42, 0.2];

// ---------------------------------------------------------------- plant shapes
const sun = (x, y, z) => [x, y, z];

function branches(G, rng, from, to, r) {
  const mid = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2 + 2.5, (from[2] + to[2]) / 2];
  G.tube([from, mid, to], [r, r * 0.7, r * 0.3], 4, BARK);
}

function species(kind, near) {
  const G = new Geo(), rng = mulberry32(700 + kind * 13 + (near ? 1 : 0));
  const sides = near ? 6 : 4;
  const trunk = (pts, radii) => G.tube(near ? pts : [pts[0], pts[pts.length - 1]], near ? radii : [radii[0], radii[radii.length - 1]], sides, BARK);
  const k = near ? 1 : 0.17, big = near ? 1 : 2.15;
  const n = (v) => Math.max(5, Math.round(v * k));
  const pad = (x, y, z, rx, ry, cards, cell = CELL.leaf) => crown(G, rng, { c: [x, y, z], rx, ry, n: n(cards), size: 2.7 * big, cell, sway: 0.35, under: 0.15, glowEvery: near ? 23 : 0 });
  const arm = (y0, x, y, z, r = 0.5) => { if (near) branches(G, rng, [0, y0, 0], [x, y - 1, z], r); else G.tube([[0, y0, 0], [x, y - 1, z]], [r, r * 0.4], 3, BARK); };
  if (kind === 0) {          // layered: separate flat pads held out on bare limbs
    trunk([[0, -2, 0], [0.9, 12, 0.3], [0, 25, 0]], [1.4, 0.75, 0.4]);
    for (const [a, r, y, w] of [[0.3, 9.5, 19, 6.2], [2.5, 10.5, 23, 6.6], [4.4, 8.5, 27, 5.6]]) {
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      arm(y - 8, x, y, z); pad(x, y, z, w, 1.9, 34);
    }
    pad(0.4, 30.5, -0.5, 7, 2.6, 40);
  } else if (kind === 1) {   // tiered spire, well spaced
    trunk([[0, -2, 0], [-0.5, 18, 0], [0, 39, 0]], [1.3, 0.75, 0.25]);
    for (const [y, rx, ry, c] of [[17, 9.5, 1.7, 30], [28, 7.2, 1.6, 22], [39, 4.6, 2.2, 16]]) pad(0, y, 0, rx, ry, c, CELL.frond);
  } else if (kind === 2) {   // umbrella: tall thin bole, thin flat parasol
    trunk([[0, -2, 0], [2.4, 16, 0.5], [0, 33, 0]], [1.35, 0.7, 0.45]);
    for (let i = 0; i < 5; i++) { const a = i * 1.257; arm(26, Math.cos(a) * 11.5, 35.5, Math.sin(a) * 11.5, 0.42); pad(Math.cos(a) * 11.5, 35, Math.sin(a) * 11.5, 6, 1.4, 27, CELL.frond); }
    pad(0, 36.5, 0, 7.5, 1.8, 30, CELL.frond);
    if (near) for (let i = 0; i < 9; i++) { const a = rng() * TAU, r = 6 + rng() * 9; strand(G, [Math.cos(a) * r, 34.5, Math.sin(a) * r], 6 + rng() * 11, 0.9, { v: 0.62, glow: i % 3 === 0 ? 0.6 : 0 }); }
  } else {                   // weeping: a small head and long separate tresses
    trunk([[0, -2, 0], [-1.2, 12, 0.6], [0, 23, 0]], [1.4, 0.8, 0.45]);
    pad(0, 24.5, 0, 7, 3.4, 40);
    const m = near ? 17 : 5;
    for (let i = 0; i < m; i++) { const a = i / m * TAU + rng() * 0.4, r = 6 + rng() * 5; strand(G, [Math.cos(a) * r, 21 + rng() * 5, Math.sin(a) * r], 9 + rng() * 11, near ? 1.15 : 2.6, { v: 0.72, sway: 0.8 }); }
  }
  return G.build();
}

function farBlob() {
  const G = new Geo(), rng = mulberry32(5150);
  const ico = new THREE.IcosahedronGeometry(1, 0);
  const p = ico.attributes.position, nor = ico.attributes.normal, cache = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(2)},${p.getY(i).toFixed(2)},${p.getZ(i).toFixed(2)}`;
    if (!cache.has(key)) cache.set(key, 0.75 + rng() * 0.55);
    const j = cache.get(key), y = p.getY(i);
    const x = p.getX(i) * 12 * j, z = p.getZ(i) * 12 * j, yy = y > -0.3 ? 24 + y * 5.5 * j : 20;
    const l = Math.hypot(p.getX(i), y * 0.6 + 0.55, p.getZ(i));
    nor.setXYZ(i, p.getX(i) / l, (y * 0.6 + 0.55) / l, p.getZ(i) / l);
    p.setXYZ(i, x, yy, z);
  }
  G.solid(ico, [0.62, 0.62, 0.62], { tint: 1, shade: (x, y) => y < 21 ? 0.58 : 0.78 + Math.min(1, y / 30) * 0.3 });
  G.tube([[0, -2, 0], [0, 22, 0]], [1.6, 0.9], 3, BARK);
  return G.build();
}

function understory() {
  const out = {};
  const rng = mulberry32(8080);
  {                                     // huge paddle leaves
    const G = new Geo();
    for (let i = 0; i < 8; i++) {
      const a = i * 0.82 + rng() * 0.3, r = 3.2 + rng() * 2.4, y = 1.8 + rng() * 3, v = 0.7 + rng() * 0.3;
      G.blade([0, 0.2, 0], [Math.cos(a) * r, y, Math.sin(a) * r], 1.35 + rng() * 0.5, { col: [v, v, v], sway: 0.25, droop: 1.4, glow: i === 3 ? 0.12 : 0 });
    }
    out.broad = G.build();
  }
  {                                     // ferns
    const G = new Geo();
    G.card({ at: [0, 1.5, 0], face: [0.15, 1, 0.1], size: 3, cell: CELL.frond, col: [0.95, 0.95, 0.95], sway: 0.12, glow: 0.07 });
    G.card({ at: [0, 1.4, 0], face: [1, 0.35, 0], light: [0.2, 1, 0], size: 2.2, cell: CELL.frond, col: [0.8, 0.8, 0.8], sway: 0.15 });
    G.card({ at: [0, 1.4, 0], face: [0, 0.35, 1], light: [0, 1, 0.2], size: 2.2, cell: CELL.frond, col: [0.8, 0.8, 0.8], sway: 0.15 });
    out.fern = G.build();
  }
  {                                     // shrubs
    const G = new Geo();
    crown(G, rng, { c: [0, 2.6, 0], rx: 3.8, ry: 2.8, n: 22, size: 1.6, sway: 0.18, under: 0.5, glowEvery: 7 });
    out.bush = G.build();
  }
  {                                     // lantern plants
    const G = new Geo();
    for (let i = 0; i < 4; i++) {
      const a = i * 1.57 + rng(), r = 0.4 + rng() * 1.2, y = 2 + rng() * 2.6;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      G.tube([[0, 0, 0], [x * 0.5, y * 0.7, z * 0.5], [x, y, z]], [0.18, 0.12, 0.08], 3, STEM);
      const bulb = new THREE.IcosahedronGeometry(0.42 + rng() * 0.3, 0); bulb.scale(1, 0.7, 1); bulb.translate(x, y, z);
      G.solid(bulb, [1, 1, 1], { tint: 1, glow: 0.8 });
    }
    out.glow = G.build();
  }
  {                                     // grass tufts
    const G = new Geo();
    for (let i = 0; i < 5; i++) {
      const a = i * 1.26 + rng(), v = 0.75 + rng() * 0.25;
      G.blade([Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3], [Math.cos(a) * 1.5, 1.6 + rng() * 1.2, Math.sin(a) * 1.5], 0.28, { col: [v, v, v], sway: 0.35, droop: 0.6 });
    }
    out.grass = G.build();
  }
  { const G = new Geo(); strand(G, [0, 0, 0], 10, 1.3, { v: 0.62, sway: 0.7 }); out.vine = G.build(); }
  {                                     // lily pad
    const G = new Geo();
    const c = new THREE.CircleGeometry(1.8, 11, 0, TAU - 0.4); c.rotateX(-Math.PI / 2);
    G.solid(c, [0.16, 0.42, 0.12], { shade: (x, y, z) => 1.15 - Math.hypot(x, z) * 0.22 });
    out.lily = G.build();
  }
  {                                     // water blossom
    const G = new Geo();
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; G.blade([0, 0.1, 0], [Math.cos(a) * 1.1, 0.8, Math.sin(a) * 1.1], 0.38, { glow: 0.3 }); }
    out.lotus = G.build();
  }
  {                                     // tall serrated stalks with red tips
    const G = new Geo();
    const RED = [1.0, 0.16, 0.12];
    for (let s = 0; s < 4; s++) {
      const a = s * 1.57 + rng(), r = 0.3 + rng() * 0.9, hgt = 5.5 + rng() * 4;
      const bx = Math.cos(a) * r, bz = Math.sin(a) * r, tx = Math.cos(a) * (r + 1.2), tz = Math.sin(a) * (r + 1.2);
      G.tube([[bx, 0, bz], [(bx + tx) / 2, hgt * 0.6, (bz + tz) / 2], [tx, hgt, tz]], [0.16, 0.12, 0.05], 3, STEM);
      for (let i = 1; i <= 5; i++) {
        const t = i / 5.6, an = a + i * 2.4, len = 2.6 * (1 - t * 0.55);
        const p = [bx + (tx - bx) * t, hgt * t, bz + (tz - bz) * t];
        G.blade(p, [p[0] + Math.cos(an) * len, p[1] + 1.1, p[2] + Math.sin(an) * len], 0.42, { col: [0.95, 0.95, 0.95], sway: 0.3, droop: 0.5 });
      }
      for (let i = 0; i < 3; i++) {
        const an = a + i * 2.1;
        G.blade([tx, hgt - 0.3, tz], [tx + Math.cos(an) * 1.1, hgt + 1.4, tz + Math.sin(an) * 1.1], 0.3, { col: RED, tint: 0, sway: 0.4, glow: 0.3 });
      }
    }
    out.stalk = G.build();
  }
  {                                     // drooping-frond glow palms
    const G = new Geo();
    G.tube([[0, -0.5, 0], [0.5, 4.5, 0.2], [0.2, 9.5, 0]], [0.55, 0.38, 0.26], 5, [0.3, 0.34, 0.36]);
    for (let i = 0; i < 11; i++) {
      const a = i / 11 * TAU + rng() * 0.3, len = 5 + rng() * 2.2;
      G.blade([0.2, 9.5, 0], [0.2 + Math.cos(a) * len, 6.4 + rng() * 1.6, Math.sin(a) * len], 0.85, { cell: CELL.frond, col: [1, 1, 1], sway: 0.45, droop: 3.6, glow: 0.38 });
      const b = a + 0.28;
      strand(G, [0.2 + Math.cos(b) * len * 0.5, 10.3, Math.sin(b) * len * 0.5], 2.4 + rng() * 2, 0.5, { v: 0.9, glow: 0.6, sway: 0.5 });
    }
    out.palm = G.build();
  }
  {                                     // purple stalk plants
    const G = new Geo();
    const PURPLE = [0.36, 0.1, 0.52];
    for (let s = 0; s < 6; s++) {
      const a = s * 1.05 + rng(), r = rng() * 1.4, hgt = 2.6 + rng() * 3.6;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, x2 = x * 1.5, z2 = z * 1.5;
      G.tube([[x, 0, z], [x2, hgt, z2]], [0.16, 0.1], 3, PURPLE);
      for (let i = 0; i < 4; i++) {
        const bud = new THREE.IcosahedronGeometry(0.36 - i * 0.055, 0);
        bud.translate(x2, hgt + i * 0.42, z2);
        G.solid(bud, [0.72, 0.28, 1.0], { glow: 0.45 });
      }
    }
    for (let i = 0; i < 5; i++) { const a = i * 1.26; G.blade([0, 0.1, 0], [Math.cos(a) * 2.2, 1.2, Math.sin(a) * 2.2], 0.55, { col: [0.7, 0.7, 0.7], droop: 0.6 }); }
    out.purple = G.build();
  }
  {                                     // red-tipped spike grass
    const G = new Geo();
    for (let i = 0; i < 9; i++) {
      const a = i * 0.7 + rng(), r = 0.4 + rng() * 1.3, hgt = 1.8 + rng() * 2;
      const tip = [Math.cos(a) * r * 1.8, hgt, Math.sin(a) * r * 1.8];
      G.blade([Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3], tip, 0.2, { col: [0.85, 0.85, 0.85], sway: 0.35, droop: 0.4 });
      const t = new THREE.IcosahedronGeometry(0.16, 0); t.scale(1, 2.2, 1); t.translate(tip[0], tip[1] + 0.2, tip[2]);
      G.solid(t, [1.0, 0.2, 0.14], { glow: 0.35, sway: 0.3 });
    }
    out.redgrass = G.build();
  }
  {                                     // fallen mossy log
    const G = new Geo();
    G.tube([[-7, 0.6, 0], [0, 1.1, 0.6], [7, 0.4, -0.3]], [1.1, 0.95, 0.7], 6, BARK);
    for (let i = 0; i < 12; i++) {
      const x = -6.5 + i * 1.15;
      G.card({ at: [x, 1.9, (rng() - 0.5) * 0.8], face: [rng() - 0.5, 1, rng() - 0.5], size: 0.9 + rng() * 0.6, col: [0.6, 0.6, 0.6], tint: 0 });
    }
    out.log = G.build();
  }
  {                                     // mossy boulder
    const G = new Geo();
    const r = new THREE.IcosahedronGeometry(1, 0);
    G.solid(r, [0.3, 0.31, 0.3], { shade: (x, y) => y > 0.4 ? 0.85 : 0.6 + y * 0.2 });
    out.rock = G.build();
  }
  return out;
}

const hsh = (i, j, k) => {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

export function buildForest(scene, titans) {
  const group = new THREE.Group();
  scene.add(group);
  const mat = foliageMaterial();
  const near = [0, 1, 2, 3].map(k => species(k, true));
  const mid = [0, 1, 2, 3].map(k => species(k, false));
  const blob = farBlob();
  const under = understory();
  const dummy = new THREE.Object3D(), col = new THREE.Color();

  // keep trunks clear of titan trunks and built sites
  const block = new Map();
  const bkey = (x, z) => Math.floor(x / 60) * 4096 + Math.floor(z / 60);
  const stamp = (x, z, r) => {
    for (let a = Math.floor((x - r) / 60); a <= Math.floor((x + r) / 60); a++) for (let b = Math.floor((z - r) / 60); b <= Math.floor((z + r) / 60); b++) {
      const k = a * 4096 + b;
      if (!block.has(k)) block.set(k, []);
      block.get(k).push([x, z, r * r]);
    }
  };
  for (const t of titans) stamp(t.x, t.z, (t.hero ? 20 : 15) * t.sc);
  for (const t of GREAT_TREES) stamp(t.x, t.z, t.R * 2.9);
  for (const t of SITES.trees) stamp(t.x, t.z, 55);
  for (const t of SITES.bases) stamp(t.x, t.z, 115 * STRETCH);     // the scorched ground grew too
  const blocked = (x, z) => {
    const list = block.get(bkey(x, z));
    if (!list) return false;
    for (const [bx, bz, r2] of list) if ((x - bx) ** 2 + (z - bz) ** 2 < r2) return true;
    return false;
  };

  // ---------- framing growth ----------
  // River banks, the lips of drops, fall basins and arch feet carry a closer, taller
  // fringe, so open water and bare rock always have something near to measure them by.
  const frames = new Map();
  const fkey = (a, b) => a * 4096 + b;
  // the ring course stays open over the water
  const onCourse = (x, z) => RING_PATH.some(([bx, bz], i) => {
    if (!i) return false;
    const [ax, az] = RING_PATH[i - 1], dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    return (x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2 < 44 * 44;
  });
  const framedAt = (x, z, h) => {
    let f = 0;
    const list = frames.get(fkey(Math.floor(x / 200), Math.floor(z / 200)));
    if (list) for (const s of list) {
      const d = Math.hypot(x - s.x, z - s.z);
      if (d > s.r0 && d < s.r1) f = Math.max(f, Math.min(1, (s.r1 - d) / (s.r1 - s.r0) * 1.8));
    }
    if (cliffSide(x, z) < 0) {
      const r = riverDist(x, z);
      if (r > 3 && r < 150) f = Math.max(f, Math.min(1, (150 - r) / 70));
      else if (r <= 3 && h > WORLD.waterY + 1.4 && !onCourse(x, z)) f = Math.max(f, 0.7);     // islets carry trees
    }
    // ground that falls away close by is a lip
    if (f < 0.8 && h - Math.min(heightAt(x + 55, z), heightAt(x - 55, z), heightAt(x, z + 55), heightAt(x, z - 55)) > 32) f = 0.8;
    return f > 0 ? f * (1 - clearingAt(x, z)) : 0;
  };

  let quality = QUAL.high;
  const F = PASS4_TUNE.scale.forest;
  const broad = 1 + 0.28 * F;          // smaller trees keep wide heads, so the forest stays closed
  const nodes = new Map();

  function mesh(node, geo, list) {
    if (!list.length) return;
    const n = list.length / 9;
    const m = new THREE.InstancedMesh(geo, mat, n);
    for (let i = 0; i < n; i++) {
      const o = i * 9;
      dummy.position.set(list[o], list[o + 1], list[o + 2]);
      dummy.rotation.set(0, list[o + 3], 0);
      dummy.scale.set(list[o + 4], list[o + 5], list[o + 4]);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      col.setRGB(list[o + 6], list[o + 7], list[o + 8]);
      m.setColorAt(i, col);
    }
    m.boundingSphere = node.sphere;
    m.castShadow = false;            // canopy shade comes from the shadow map in haze.js
    m.receiveShadow = false;
    m.visible = false;
    m.matrixAutoUpdate = false;
    group.add(m);
    node.meshes.push(m);
  }
  const push = (list, x, y, z, rot, sx, sy, c, v = 1) => list.push(x, y, z, rot, sx, sy, c.r * v, c.g * v, c.b * v);

  function grow(node) {
    const half = WORLD.half, { x0, z0, size, lod } = node;
    const i0 = Math.round((x0 + half) / S), j0 = Math.round((z0 + half) / S), n = Math.round(size / S);
    const trees = [[], [], [], []], far = [], hang = [];
    const step = lod === 2 ? 2 : 1;
    let sumH = 0, count = 0, maxH = 0, minH = 1e9;
    for (let j = j0; j < j0 + n; j += step) for (let i = i0; i < i0 + n; i += step) {
      const x = -half + (i + 0.5 + (hsh(i, j, 1) - 0.5) * 0.95) * S;
      const z = -half + (j + 0.5 + (hsh(i, j, 2) - 0.5) * 0.95) * S;
      if (x > half - 30 || z > half - 30) continue;
      const h = heightAt(x, z);
      if (h < WORLD.waterY + 1.4 || h > 420) continue;
      const b = biomeAt(x, z);
      const edge = BIOMES[b].forest > 0 ? framedAt(x, z, h) : 0;
      const cover = Math.max(groveAt(x, z), edge * 0.95) * BIOMES[b].forest;
      // under the high canopy the forest is a little shorter
      const under = b === 0 && cliffSide(x, z) < 0;
      if (hsh(i, j, 3) > cover * (under ? 0.76 : 1.15) * (1 + 0.2 * edge) * quality.d) continue;
      if (slopeAt(x, z) > 1.15 || blocked(x, z) || nearWall(x, z)) continue;
      const u = hsh(i, j, 4);
      const kind = b === 7 ? (u < 0.45 ? 0 : u < 0.8 ? 3 : 2) : b === 6 ? (u < 0.4 ? 3 : u < 0.7 ? 2 : u < 0.9 ? 0 : 1) : b === 3 ? (u < 0.5 ? 1 : 0) : (u < 0.46 ? 0 : u < 0.66 ? 1 : u < 0.84 ? 2 : 3);
      const u5 = hsh(i, j, 5), tall = hsh(i, j, 6);
      let sc = 0.68 + u5 * 0.62;
      if (under) sc = 0.55 + u5 * 0.5;
      else if (tall > 0.94) sc *= 1.6;
      // mostly small growth with a few that stand up, so the landmarks tower over it
      const small = under ? 0.38 + Math.pow(u5, 1.4) * 0.47 : (0.46 + Math.pow(u5, 1.5) * 0.56) * (tall > 0.95 ? 1.55 : 1);
      sc = lerp(sc, small, F) * (1 + 0.32 * edge);
      const p = PAL[b];
      const c = hsh(i, j, 7) < (b === 0 || b === 6 ? 0.075 : 0.03) ? ACCENT[(hsh(i, j, 8) * ACCENT.length) | 0] : p[(hsh(i, j, 8) * p.length) | 0];
      const v = 0.82 + hsh(i, j, 9) * 0.34, rot = hsh(i, j, 10) * TAU;
      if (lod === 2) push(far, x, h - 1, z, rot, sc * 1.55 * (1 + 0.18 * F), sc * 1.05, c, v);
      else push(trees[kind], x, h - 0.8, z, rot, sc * broad, sc * (0.88 + hsh(i, j, 11) * 0.3), c, v);
      if (lod === 0 && hsh(i, j, 12) < 0.55 + 0.35 * edge) {
        const a = hsh(i, j, 13) * TAU, r = (3 + hsh(i, j, 14) * 8) * sc * broad;
        push(hang, x + Math.cos(a) * r, h + (21 + hsh(i, j, 15) * 7) * sc, z + Math.sin(a) * r, a, 1, (0.6 + hsh(i, j, 16) * 1.1) * lerp(1, Math.min(1, sc / 0.85), F), c, v * 0.85);
      }
      sumH += h; count++; if (h > maxH) maxH = h; if (h < minH) minH = h;
    }

    const floor = count ? { lo: minH, hi: maxH } : { lo: Math.max(0, heightAt(x0 + size / 2, z0 + size / 2)), hi: 60 };
    const cy = (floor.lo + floor.hi) / 2 + 25;
    node.sphere = new THREE.Sphere(new THREE.Vector3(x0 + size / 2, cy, z0 + size / 2), Math.hypot(size * 0.72, (floor.hi - floor.lo) / 2 + 60));

    if (lod === 2) mesh(node, blob, far);
    else for (let k = 0; k < 4; k++) mesh(node, lod === 0 ? near[k] : mid[k], trees[k]);
    if (lod !== 0) return;

    // ---------- forest floor, only where the rider is close enough to see it
    const rng = mulberry32((Math.imul(i0 + 7, 92821) ^ Math.imul(j0 + 3, 68917)) >>> 0);
    const L = { broad: [], fern: [], bush: [], glow: [], grass: [], lily: [], lotus: [], rock: [], stalk: [], palm: [], purple: [], redgrass: [], log: [] };
    const samples = Math.round(1500 * quality.d * quality.d);
    for (let s = 0; s < samples; s++) {
      const x = x0 + rng() * size, z = z0 + rng() * size;
      const u = rng(), r2 = rng(), r3 = rng();
      if (x > half - 30 || z > half - 30) continue;
      const h = heightAt(x, z);
      if (h > 380) continue;
      const b = biomeAt(x, z), p = PAL[b];
      const c = r2 < 0.05 ? ACCENT[(r3 * ACCENT.length) | 0] : p[(r3 * p.length) | 0];
      const rot = r2 * TAU * 7 % TAU, v = 0.7 + r3 * 0.45;
      if (h < WORLD.waterY - 0.5) {
        if (h > WORLD.waterY - 9 && (b === 0 || b === 6 || b === 7) && groveAt(x - 30, z) + groveAt(x + 30, z) > 0.05 && u < 0.5) {
          push(L.lily, x, WORLD.waterY + 0.16, z, rot, 0.6 + r2, 1, PAL[0][0]);
          if (u < 0.06) push(L.lotus, x, WORLD.waterY + 0.2, z, rot, 0.8 + r3, 0.8 + r3, ACCENT[(r2 * 5) | 0]);
        }
        continue;
      }
      if (h < WORLD.waterY + 2.6 && !(b === 4 || b === 5)) {
        if (u > 0.62 && u < 0.76 && h > WORLD.waterY + 0.3 && cliffSide(x, z) < 0) push(L.broad, x, h - 0.3, z, rot, 0.7 + r2, 0.7 + r2, p[(r3 * p.length) | 0], v);
        else if (u > 0.76 && u < 0.9 && h > WORLD.waterY + 0.3) push(L.palm, x, h - 0.2, z, rot, 0.6 + r2 * 0.7, 0.6 + r3 * 0.8, PAL[6][(r3 * 4) | 0]);
        else if (u > 0.9 && u < 0.92) push(L.log, x, Math.max(h, WORLD.waterY - 0.2), z, rot, 0.6 + r2, 0.8 + r3 * 0.5, c);
        else if (u > 0.92) push(L.redgrass, x, Math.max(h, WORLD.waterY - 0.2), z, rot, 0.7 + r2, 0.8 + r3, p[0], v);
      }
      if (h < WORLD.waterY + 1.6) { if (u < 0.6) push(L.grass, x, Math.max(h, WORLD.waterY - 0.3), z, rot, 0.9 + r2, 1.8 + r3 * 1.6, p[0], 0.8); continue; }
      const sl = slopeAt(x, z);
      if (sl > 1.15 || blocked(x, z) || nearWall(x, z, -18)) continue;
      if (clearingAt(x, z) > 0.3) {
        if (u < 0.04) push(L.log, x, h - 0.1, z, rot, 0.6 + r2, 0.7 + r3 * 0.6, c);
        else if (u < 0.09) push(L.rock, x, h + 0.3, z, rot, 1 + r2 * 3, 0.7 + r3 * 2, c);
        continue;
      }
      const dry = b === 4 || b === 5;
      const cover = Math.max(groveAt(x, z), dry ? 0 : framedAt(x, z, h) * 0.9) * BIOMES[b].forest;
      if (dry) { if (u < 0.12) push(L.rock, x, h + 0.4, z, rot, 1 + r2 * 5, 0.8 + r3 * 3, c); else if (u < 0.3) push(L.grass, x, h, z, rot, 0.8 + r2, 0.8 + r3, c, v); continue; }
      if (cover > 0.25) {
        if (u < 0.2) push(L.broad, x, h - 0.3, z, rot, lerp(0.6 + r2 * 1.1, 0.5 + r2 * 0.75, F), lerp(0.6 + r2 * 1.1, 0.5 + r2 * 0.75, F), c, v);
        else if (u < 0.55) push(L.fern, x, h - 0.3, z, rot, 0.7 + r2, 0.7 + r2, c, v);
        else if (u < 0.73) push(L.bush, x, h - 0.5, z, rot, lerp(0.7 + r2 * 1.3, 0.6 + r2 * 0.9, F), lerp(0.7 + r2 * 1.3, 0.6 + r2 * 0.9, F), c, v * 0.85);
        else if (u < 0.79) push(L.glow, x, h - 0.1, z, rot, 0.7 + r2 * 1.5, 0.7 + r2 * 1.5, ACCENT[(r3 * ACCENT.length) | 0]);
        else if (u < 0.835) push(L.stalk, x, h - 0.2, z, rot, 0.7 + r2 * 0.8, 0.7 + r3 * 0.9, p[(r2 * p.length) | 0], v);
        else if (u < 0.855) push(L.palm, x, h - 0.2, z, rot, 0.7 + r2 * 0.8, 0.7 + r3 * 0.8, PAL[6][(r3 * 4) | 0]);
        else if (u < 0.875) push(L.purple, x, h - 0.1, z, rot, 0.7 + r2, 0.7 + r3, p[0], v);
        else if (u < 0.89) push(L.log, x, h - 0.1, z, rot, 0.6 + r2, 0.7 + r3 * 0.6, c);
        else if (u < 0.905) push(L.rock, x, h + 0.3, z, rot, 1 + r2 * 3, 0.7 + r3 * 2, c);
        else if (u < 0.93) push(L.redgrass, x, h, z, rot, 0.7 + r2, 0.7 + r3, p[0], v);
        else push(L.grass, x, h, z, rot, 1 + r2, 1 + r3, c, v);
      } else {
        if (u < 0.44) push(L.grass, x, h, z, rot, 0.8 + r2, 0.7 + r3, c, v);
        else if (u < 0.54) push(L.redgrass, x, h, z, rot, 0.6 + r2 * 0.8, 0.6 + r3 * 0.8, c, v);
        else if (u < 0.62) push(L.fern, x, h - 0.3, z, rot, 0.5 + r2 * 0.7, 0.5 + r2 * 0.7, c, v);
        else if (u < 0.65) push(L.bush, x, h - 0.4, z, rot, 0.6 + r2, 0.6 + r2, c, v);
        else if (u < 0.665) push(L.glow, x, h - 0.1, z, rot, 0.8 + r2, 0.8 + r2, ACCENT[(r3 * ACCENT.length) | 0]);
        else if (u < 0.673) push(L.purple, x, h - 0.1, z, rot, 0.7 + r2, 0.7 + r3, p[0], v);
      }
    }
    mesh(node, under.broad, L.broad);
    mesh(node, under.fern, L.fern);
    mesh(node, under.bush, L.bush);
    mesh(node, under.glow, L.glow);
    mesh(node, under.grass, L.grass);
    mesh(node, under.vine, hang);
    mesh(node, under.lily, L.lily);
    mesh(node, under.lotus, L.lotus);
    mesh(node, under.rock, L.rock);
    for (const k of ['stalk', 'palm', 'purple', 'redgrass', 'log']) mesh(node, under[k], L[k]);
  }

  // ---------- which blocks should be on screen
  const shown = new Set(), queue = [];
  let frame = 0, px = 0, pz = 0;
  const key = (level, i, j, lod) => `${level},${i},${j},${lod}`;
  const get = (level, i, j, lod) => nodes.get(key(level, i, j, lod));

  function cover(level, i, j, out) {
    const size = SIZE[level];
    const x0 = -WORLD.half + i * size, z0 = -WORLD.half + j * size;
    if (x0 >= WORLD.half || z0 >= WORLD.half) return true;
    const dx = Math.max(x0 - px, 0, px - x0 - size), dz = Math.max(z0 - pz, 0, pz - z0 - size);
    const d = Math.hypot(dx, dz);
    if (level === 2 && d > RANGE[2] * quality.r) return true;
    let lod = level;
    if (level === 0) lod = d < RANGE[0] * quality.r ? 0 : 1;
    if (level === 1 && d >= RANGE[1] * quality.r) lod = 2;
    const split = (level === 2 && d < RANGE[1] * quality.r) || (level === 1 && d < RANGE[0] * quality.r);
    if (split) {
      const tmp = [];
      let ok = true;
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) if (!cover(level - 1, i * 3 + a, j * 3 + b, tmp)) ok = false;
      if (ok) { for (const t of tmp) out.push(t); return true; }
      lod = level;
    }
    let node = get(level, i, j, lod);
    if (node) { out.push(node); return true; }
    queue.push({ level, i, j, lod, x0, z0, size, pr: d + (split ? 1e5 : 0) + level * 10 });
    // any other detail level of the same ground will do for a moment
    for (let o = 0; o < 3; o++) { node = get(level, i, j, o); if (node) { out.push(node); return true; } }
    return false;
  }

  function select() {
    queue.length = 0;
    const out = [];
    const roots = Math.ceil(WORLD.size / SIZE[2]);
    for (let i = 0; i < roots; i++) for (let j = 0; j < roots; j++) cover(2, i, j, out);
    const next = new Set(out);
    for (const n of shown) if (!next.has(n)) for (const m of n.meshes) m.visible = false;
    for (const n of next) { n.seen = frame; for (const m of n.meshes) m.visible = true; }
    shown.clear();
    for (const n of next) shown.add(n);
    queue.sort((a, b) => a.pr - b.pr);
  }

  function make(q) {
    const k = key(q.level, q.i, q.j, q.lod);
    if (nodes.has(k)) return;
    const node = { x0: q.x0, z0: q.z0, size: q.size, lod: q.lod, meshes: [], seen: frame, key: k };
    grow(node);
    nodes.set(k, node);
  }

  function drop(node) {
    for (const m of node.meshes) { group.remove(m); m.dispose(); }
    nodes.delete(node.key);
    shown.delete(node);
  }

  function evict() {
    if (nodes.size < 110) return;
    const old = [...nodes.values()].filter(n => !shown.has(n)).sort((a, b) => a.seen - b.seen);
    for (let i = 0; i < old.length && nodes.size > 90; i++) drop(old[i]);
  }

  let tick = 0;
  return {
    group,
    // keep trunks out of the rock pillars
    avoid(list) { for (const p of list) stamp(p.x, p.z, p.R * 1.15 + 3); },
    // rings of closer growth: from r0 out to r1 around each spot (set before growing)
    frame(list) {
      for (const s of list) for (let a = Math.floor((s.x - s.r1) / 200); a <= Math.floor((s.x + s.r1) / 200); a++) for (let b = Math.floor((s.z - s.r1) / 200); b <= Math.floor((s.z + s.r1) / 200); b++) {
        if (!frames.has(fkey(a, b))) frames.set(fkey(a, b), []);
        frames.get(fkey(a, b)).push(s);
      }
    },
    update(pos) {
      frame++;
      px = pos.x; pz = pos.z;
      if (tick-- <= 0 || queue.length) { select(); tick = 6; }
      const t0 = performance.now();
      while (queue.length && performance.now() - t0 < 5) make(queue.shift());
      if ((frame & 63) === 0) evict();
    },
    // Grow everything around a point now (loading screen, big jumps, quality changes).
    async prewarm(pos, yieldFrame, onProgress) {
      px = pos.x; pz = pos.z;
      for (let pass = 0; pass < 5; pass++) {
        select();
        if (!queue.length) break;
        const list = queue.splice(0);
        let t0 = performance.now();
        for (let i = 0; i < list.length; i++) {
          make(list[i]);
          if (performance.now() - t0 > 40) { if (onProgress) onProgress(i / list.length); await yieldFrame(); t0 = performance.now(); }
        }
      }
      select();
    },
    setQuality(q) {
      const next = QUAL[q] || QUAL.high;
      if (next === quality) return;
      quality = next;
      for (const n of [...nodes.values()]) drop(n);
      tick = 0;
      // rebuild the closest ground at once so the world never blinks
      select();
      for (const item of queue.splice(0)) make(item);
      select();
    },
    stats: () => ({ nodes: nodes.size, shown: shown.size, queued: queue.length })
  };
}
