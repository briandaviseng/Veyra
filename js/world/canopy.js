// The high canopy of Kinglor: huge flat-crowned trees whose lowest leaves hang
// some 50 m up, so there is a whole layer of sky to fly in beneath them.
// Also the tall curling tendrils that stand above the forest roof.
import * as THREE from 'three';
import { WORLD, STRETCH, SITES, SPAWN, PASS4_TUNE } from '../config.js';
import { heightAt, slopeAt, groveAt } from './terrain.js';
import { riverDist, clearingAt, cliffSide, RING_PATH } from './kinglor.js';
import { nearWall, inFall, GREAT_TREES } from './plateau.js';
import { Geo, CELL, crown, strand, foliageMaterial } from './foliage.js';
import { mulberry32, clamp, lerp, TAU } from '../utils/math.js';

const G_ = 64;                        // planting grid: close, so the small crowns make one sea
const BUCKET = 500, SUPER = 1500;
const RANGE = { low: [240, 1100, 3600], medium: [300, 1500, 4800], high: [450, 1900, 5800], ultra: [600, 2400, 6800] };
const BARK = [0.32, 0.27, 0.21], PALE = [0.42, 0.39, 0.33];
const GREENS = [0x3a6a47, 0x2c5a46, 0x4d7341, 0x28574f, 0x57753e, 0x33613e].map(c => new THREE.Color(c));
const RARE = [0x7b5680, 0x8b5d72, 0x427278, 0x7a7144].map(c => new THREE.Color(c));

// per species: crown radius, crown height, trunk top, trunk radius
const SPEC = [
  { R: 43, mid: 66, top: 56, tr: 4.0 },
  { R: 35, mid: 62, top: 78, tr: 3.6 },
  { R: 40, mid: 64, top: 52, tr: 4.4 }
];

function giant(kind, near) {
  const G = new Geo(), rng = mulberry32(3100 + kind * 17 + (near ? 1 : 0));
  const sides = near ? 9 : 4;
  const leaf = near ? 1 : 0.16, big = near ? 1 : 2.45;      // more trees, so each far one is plainer
  const N = (v) => Math.max(4, Math.round(v * leaf));
  const trunk = (pts, radii, col = BARK) => G.tube(near ? pts : [pts[0], pts[pts.length - 1]], near ? radii : [radii[1], radii[radii.length - 1]], sides, col);
  const tips = [];          // where the crowns sit, for the second layer of growth
  const limb = (a, b, c, r, col = BARK) => { if (near) G.tube([a, b, c], [r, r * 0.62, r * 0.25], 5, col); else G.tube([a, c], [r * 0.8, r * 0.3], 3, col); };
  const hang = (cx, cy, cz, spread, count, lo, hi) => {
    if (!near) return;
    for (let i = 0; i < count; i++) {
      const a = rng() * TAU, r = Math.sqrt(rng()) * spread;
      strand(G, [cx + Math.cos(a) * r, cy, cz + Math.sin(a) * r], lo + rng() * (hi - lo), 1.7, { v: 0.55 + rng() * 0.2, sway: 1.1, glow: i % 7 === 0 ? 0.3 : 0 });
    }
  };
  const roots = (n, len, r) => {
    if (!near) return;
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU + rng() * 0.5, c = Math.cos(a), s = Math.sin(a), l = len * (0.7 + rng() * 0.6);
      G.tube([[c * 1.8, 13, s * 1.8], [c * l * 0.55, 3, s * l * 0.55], [c * l, -3, s * l]], [r, r * 0.65, r * 0.2], 4, BARK);
    }
  };

  if (kind === 0) {            // great umbrella
    trunk([[0, -4, 0], [0.8, 12, 0.4], [-0.6, 32, 0], [0, 56, 0]], [6.4, 4.0, 3.3, 2.6]);
    roots(6, 14, 2.2);
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * TAU + rng() * 0.45, c = Math.cos(a), s = Math.sin(a), len = 24 + rng() * 9, y = 63 + rng() * 7;
      limb([0, 44 + rng() * 10, 0], [c * len * 0.45, y - 3, s * len * 0.45], [c * len, y, s * len], 1.9);
      tips.push([c * len, y + 2, s * len, 13]);
      crown(G, rng, { c: [c * len, y + 2, s * len], rx: 13 + rng() * 4, ry: 3.2, n: N(34), size: 3.9 * big, under: 0.15, sway: 0.45, glowEvery: near ? 21 : 0 });
      hang(c * len, y - 1, s * len, 14, 4, 8, 24);
    }
    crown(G, rng, { c: [0, 74, 0], rx: 17, ry: 4.6, n: N(44), size: 4.2 * big, under: 0.2, sway: 0.5 });
  } else if (kind === 1) {     // tiered tower
    trunk([[0, -4, 0], [-0.7, 16, 0], [0.5, 46, 0], [0, 80, 0]], [5.6, 3.6, 2.6, 0.9], PALE);
    roots(5, 11, 1.9);
    [[50, 23, 7, 14, 36], [65, 17, 5, 12, 30], [79, 8, 3, 11, 30]].forEach(([y, rad, count, rx, n], t) => {
      for (let i = 0; i < count; i++) {
        const a = i / count * TAU + t * 0.7 + rng() * 0.3, c = Math.cos(a), s = Math.sin(a), r = rad * (0.85 + rng() * 0.3);
        limb([0, y - 5, 0], [c * r * 0.5, y - 1, s * r * 0.5], [c * r, y - 0.5, s * r], 1.2 - t * 0.25, PALE);
        tips.push([c * r, y + 0.5, s * r, rx * 0.85]);
        crown(G, rng, { c: [c * r, y + 0.5, s * r], rx, ry: 3.4, n: N(n), size: 3.8 * big, cell: CELL.frond, under: 0.3, sway: 0.4, glowEvery: near ? 19 : 0 });
        if (t < 2) hang(c * r, y - 2, s * r, 9, 2, 6, 17);
      }
      crown(G, rng, { c: [0, y + 2, 0], rx: rx * 0.9, ry: 4, n: N(26), size: 3.8 * big, under: 0.25, sway: 0.3 });
    });
  } else {                     // leaning, heavy-limbed
    trunk([[0, -4, 0], [-2.5, 12, 0.6], [2.5, 30, -0.5], [5, 50, 0]], [7.0, 4.4, 3.6, 2.8]);
    roots(7, 16, 2.4);
    [[-24, 58, 9], [30, 62, -10], [10, 72, 24], [-6, 70, -26], [8, 77, 2]].forEach(([x, y, z], i) => {
      limb([3, 40 + i * 2.5, 0], [(x + 4) * 0.5, y - 2, z * 0.5], [x, y, z], 2.1 - i * 0.2);
      tips.push([x, y + 3, z, 13]);
      crown(G, rng, { c: [x, y + 3, z], rx: i === 4 ? 16 : 14, ry: 4.4, n: N(38), size: 4.0 * big, under: 0.15, sway: 0.5, glowEvery: near ? 23 : 0 });
      hang(x, y - 2, z, 14, 6, 12, 30);
    });
  }
  if (near) {
    // Layering: dark leaf shelves under each crown, sunlit sprays on top, long trailing tendrils.
    const r2 = mulberry32(5200 + kind);
    G.layer();
    for (const [x, y, z, w] of tips) {
      crown(G, r2, { c: [x + (r2() - 0.5) * w * 0.6, y - 4.5, z + (r2() - 0.5) * w * 0.6], rx: w * 0.72, ry: 2.4, n: 9, size: 3.2, under: 0.5, sway: 0.5, shade: 0.62 });
      crown(G, r2, { c: [x + (r2() - 0.5) * w * 0.8, y + 3.2, z + (r2() - 0.5) * w * 0.8], rx: w * 0.55, ry: 2.0, n: 8, size: 2.6, under: 0.1, sway: 0.6, shade: 1.3 });
      for (let i = 0; i < 3; i++) {
        const a = r2() * TAU, q = w * (0.35 + r2() * 0.55);
        strand(G, [x + Math.cos(a) * q, y - 2.5, z + Math.sin(a) * q], 16 + r2() * 24, 0.85, { v: 0.5 + r2() * 0.3, sway: 1.5, glow: i === 0 && r2() < 0.35 ? 0.5 : 0 });
      }
    }
  }
  return G.build();
}

function farGiant() {
  const G = new Geo(), rng = mulberry32(91);
  G.tube([[0, -2, 0], [0, 60, 0]], [5, 3], 3, BARK);
  for (const [cx, cy, cz, rx, ry] of [[0, 72, 0, 21, 6], [-28, 61, 10, 15, 4], [24, 64, -21, 15, 4]]) {
    const ico = new THREE.IcosahedronGeometry(1, 0);
    const p = ico.attributes.position, nor = ico.attributes.normal, jit = new Map();
    for (let i = 0; i < p.count; i++) {
      const k = `${p.getX(i).toFixed(2)},${p.getY(i).toFixed(2)},${p.getZ(i).toFixed(2)}`;
      if (!jit.has(k)) jit.set(k, 0.8 + rng() * 0.45);
      const j = jit.get(k), x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const l = Math.hypot(x, y * 0.5 + 0.6, z) || 1;
      nor.setXYZ(i, x / l, (y * 0.5 + 0.6) / l, z / l);
      p.setXYZ(i, cx + x * rx * j, cy + y * ry * j, cz + z * rx * j);
    }
    G.solid(ico, [0.6, 0.6, 0.6], { tint: 1, shade: (x, y) => y < cy ? 0.62 : 1.05 });
  }
  return G.build();
}

// A corkscrewing stem with a curled tip.
function tendril(seed) {
  const G = new Geo(), rng = mulberry32(seed);
  const pts = [], radii = [], N = 44, turns = 2.2 + rng() * 1.5, lean = rng() * TAU;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    if (t <= 0.74) {
      const u = t / 0.74, a = u * turns * TAU, r = 7 * (1 - u) + 2;
      pts.push([Math.cos(a) * r + Math.cos(lean) * u * u * 14, u * 92, Math.sin(a) * r + Math.sin(lean) * u * u * 14]);
    } else {
      const u = (t - 0.74) / 0.26, a = u * 1.6 * TAU, r = 13 * (1 - u * 0.8);
      const bx = Math.cos(turns * TAU) * 2 + Math.cos(lean) * 14, bz = Math.sin(turns * TAU) * 2 + Math.sin(lean) * 14;
      pts.push([bx + Math.cos(lean) * (13 - Math.cos(a) * r), 92 + Math.sin(a) * r, bz + Math.sin(lean) * (13 - Math.cos(a) * r)]);
    }
    radii.push(2.0 * (1 - t) + 0.25);
  }
  G.tube(pts, radii, 5, [0.34, 0.5, 0.28]);
  const tip = pts[N];
  crown(G, rng, { c: [tip[0], tip[1], tip[2]], rx: 3.2, ry: 2.4, n: 6, size: 1.7, under: 0.8, sway: 0.5, glowEvery: 4 });
  for (let i = 6; i < N; i += 2) {
    const p = pts[i], a = i * 2.4;
    G.blade(p, [p[0] + Math.cos(a) * 6, p[1] + 1.5, p[2] + Math.sin(a) * 6], 1.3, { col: [0.75, 0.75, 0.75], sway: 0.4, droop: 1.6, glow: i % 8 === 0 ? 0.3 : 0 });
  }
  return G.build();
}

const hsh = (i, j, k) => {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

export function buildCanopy(scene, { titans = [], pillars = [], seeds = [], skyFloor = () => Infinity } = {}) {
  const half = WORLD.half;
  const group = new THREE.Group();
  scene.add(group);
  const mat = foliageMaterial();

  // ---------- where they stand (fixed for good, so trunks can be solid) ----------
  const avoid = new Map();
  const akey = (x, z) => Math.floor(x / 300) * 8192 + Math.floor(z / 300);
  const stamp = (x, z, r) => {
    for (let a = Math.floor((x - r) / 300); a <= Math.floor((x + r) / 300); a++) for (let b = Math.floor((z - r) / 300); b <= Math.floor((z + r) / 300); b++) {
      const k = a * 8192 + b;
      if (!avoid.has(k)) avoid.set(k, []);
      avoid.get(k).push([x, z, r * r]);
    }
  };
  // trunks keep clear of the titans and the rock
  // the forest runs right up to the foot of a colossus: that is what gives it its size
  for (const t of titans) stamp(t.x, t.z, t.hero ? 20 * t.sc + 22 : 55 * t.sc);
  for (const t of GREAT_TREES) stamp(t.x, t.z, t.R * 3.5);
  for (const t of SITES.trees) stamp(t.x, t.z, 150);
  for (const t of SITES.bases) stamp(t.x, t.z, 220);
  for (const p of pillars) stamp(p.x, p.z, p.R * 1.2 + 26);
  for (const [x, z] of RING_PATH) stamp(x, z, 34);
  stamp(SPAWN.x, SPAWN.z, 92);
  const blocked = (x, z) => (avoid.get(akey(x, z)) || []).some(([ax, az, r2]) => (x - ax) ** 2 + (z - az) ** 2 < r2);

  const cells = new Map(), buckets = new Map(), trees = [];
  const bkey = (i, j) => i * 4096 + j;
  const bucket = (x, z) => {
    const k = bkey(Math.floor((x + half) / BUCKET), Math.floor((z + half) / BUCKET));
    if (!buckets.has(k)) buckets.set(k, { trees: [], vines: [] });
    return buckets.get(k);
  };
  const n = Math.floor(WORLD.size / G_);
  const { forest: F, hero: H } = PASS4_TUNE.scale;
  const nearRings = (x, z, r) => RING_PATH.some(([bx, bz], i) => {
    if (!i) return false;
    const [ax, az] = RING_PATH[i - 1], dx = bx - ax, dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    return Math.hypot(x - ax - dx * t, z - az - dz * t) < r;
  });
  // a trunk must not swallow a spirit seed
  const holdsSeed = (t) => {
    const S = SPEC[t.kind], r = S.tr * 1.55 * t.sc + 8, top = t.y + S.top * t.sy + 8;
    return seeds.some(s => Math.abs(s.pos.x - t.x) < r && Math.abs(s.pos.z - t.z) < r && s.pos.y < top && Math.hypot(s.pos.x - t.x, s.pos.z - t.z) < r);
  };
  const list = [], heroes = [];
  // round the foot of a colossus the forest is let in closer to water and clearings
  const colossi = titans.filter(t => t.hero);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -half + (i + 0.5 + (hsh(i, j, 1) - 0.5) * 0.75) * G_;
    const z = -half + (j + 0.5 + (hsh(i, j, 2) - 0.5) * 0.75) * G_;
    if (x > 5900 * STRETCH || cliffSide(x, z) > -60 * STRETCH) continue;
    const h = heightAt(x, z);
    if (h < WORLD.waterY + 1.5 || h > 170) continue;
    if (nearWall(x, z, 46) || inFall(x, z, 40)) continue;
    const foot = colossi.some(t => Math.abs(x - t.x) < 340 && Math.abs(z - t.z) < 340);
    if (riverDist(x, z) < 34 || clearingAt(x, z) > (foot ? 0.2 : 0.02) || clearingAt(x + 45, z) > 0.3 || clearingAt(x - 45, z) > 0.3) continue;
    if (groveAt(x, z) < (foot ? 0.18 : 0.4) || slopeAt(x, z) > 0.7 || blocked(x, z)) continue;
    const u = hsh(i, j, 4);
    const kind = u < 0.45 ? 0 : u < 0.72 ? 1 : 2;
    const u5 = hsh(i, j, 5), u6 = hsh(i, j, 6);
    // a few lift a step above the sea, well short of the titans
    let hero = H > 0 && u6 > 0.972 && !nearRings(x, z, 130) && Math.hypot(x - SPAWN.x, z - SPAWN.z) > 280
      && heroes.every(o => Math.hypot(x - o.x, z - o.z) > 460) && h + (1.15 + u5 * 0.3) * 110 < skyFloor(x, z, 60);
    if (!hero && hsh(i, j, 3) > 0.91) continue;          // the roof is all but closed
    let sc = lerp(0.8 + u5 * 0.45, 0.56 + Math.pow(u5, 1.3) * 0.25, F);
    if (hero) sc = lerp(sc + 0.3, 1.15 + u5 * 0.3, H);
    else if (u6 > 0.95) sc += lerp(0.3, 0.1, F);
    const c = hsh(i, j, 7) < 0.045 ? RARE[(hsh(i, j, 8) * RARE.length) | 0] : GREENS[(hsh(i, j, 8) * GREENS.length) | 0];
    const t = { x, z, y: h - 1, kind, sc, sy: sc * (hero ? 1.05 : lerp(0.92 + hsh(i, j, 11) * 0.2, 1.14 + hsh(i, j, 11) * 0.24, F)), rot: hsh(i, j, 10) * TAU, c, v: 0.84 + hsh(i, j, 9) * 0.3, i, j, hero };
    // no crown closes over the ring path
    if (holdsSeed(t) || nearRings(x, z, Math.max(SPEC[kind].tr * 1.55 * sc + 8, SPEC[kind].R * sc * 0.75 + 10))) continue;
    list.push(t);
    if (hero) heroes.push(t);
  }
  for (const t of list) {
    // a little room at the foot of a giant, and the forest right up to it
    if (!t.hero && heroes.some(o => Math.abs(t.x - o.x) < 70 && Math.abs(t.z - o.z) < 70 && Math.hypot(t.x - o.x, t.z - o.z) < 70)) continue;
    trees.push(t);
    cells.set(bkey(t.i, t.j), t);
    bucket(t.x, t.z).trees.push(t);
  }
  // tendrils lean out over the water margins
  const rng = mulberry32(6161);
  let made = 0;
  for (let guard = 0; made < 700 && guard < 90000; guard++) {
    const x = (-7400 + rng() * 13000) * STRETCH, z = (-8000 + rng() * 8000) * STRETCH;
    if (cliffSide(x, z) > -90 * STRETCH) continue;
    const r = riverDist(x, z), h = heightAt(x, z);
    if (nearWall(x, z, 20) || inFall(x, z, 10)) continue;
    if (r < 8 || r > 110 || h < WORLD.waterY + 0.6 || h > 90 || clearingAt(x, z) > 0.1 || blocked(x, z)) continue;
    bucket(x, z).vines.push({ x, z, y: h - 1, sc: 0.42 + rng() * 0.55, rot: rng() * TAU, v: (rng() * 2) | 0 });
    made++;
  }

  // ---------- drawing ----------
  const near = [0, 1, 2].map(k => giant(k, true)), mid = [0, 1, 2].map(k => giant(k, false));
  const far = farGiant(), vines = [tendril(5), tendril(29)];
  const dummy = new THREE.Object3D(), col = new THREE.Color();
  const nodes = new Map();

  function instanced(geo, list, sphere, tinted = true) {
    if (!list.length) return null;
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((t, i) => {
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, t.rot, 0);
      dummy.scale.set(t.sc, t.sy || t.sc, t.sc);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      if (tinted) col.copy(t.c).multiplyScalar(t.v); else col.setRGB(0.28, 0.46, 0.34);
      m.setColorAt(i, col);
    });
    m.boundingSphere = sphere;
    m.matrixAutoUpdate = false;
    m.visible = false;
    group.add(m);
    return m;
  }
  function sphereFor(list, size) {
    let lo = 1e9, hi = -1e9;
    for (const t of list) { lo = Math.min(lo, t.y); hi = Math.max(hi, t.y + 90 * (t.sy || t.sc) + 30); }
    const cx = list.reduce((a, t) => a + t.x, 0) / list.length, cz = list.reduce((a, t) => a + t.z, 0) / list.length;
    let r = 0;
    for (const t of list) r = Math.max(r, Math.hypot(t.x - cx, t.z - cz));
    return new THREE.Sphere(new THREE.Vector3(cx, (lo + hi) / 2, cz), Math.hypot(r + 100, (hi - lo) / 2));
  }
  function node(key, make) {
    let n = nodes.get(key);
    if (!n) { n = make().filter(Boolean); nodes.set(key, n); }
    return n;
  }
  const bucketNode = (i, j, lod) => node(`${lod},${i},${j}`, () => {
    const b = buckets.get(bkey(i, j));
    if (!b) return [];
    const out = [];
    if (b.trees.length) {
      const sphere = sphereFor(b.trees);
      for (let k = 0; k < 3; k++) out.push(instanced(lod === 0 ? near[k] : mid[k], b.trees.filter(t => t.kind === k), sphere));
    }
    if (b.vines.length) {
      const sphere = sphereFor(b.vines);
      for (let k = 0; k < 2; k++) out.push(instanced(vines[k], b.vines.filter(t => t.v === k), sphere, false));
    }
    return out;
  });
  const superNode = (i, j) => node(`f,${i},${j}`, () => {
    const list = [];
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) { const bk = buckets.get(bkey(i * 3 + a, j * 3 + b)); if (bk) list.push(...bk.trees); }
    return list.length ? [instanced(far, list, sphereFor(list))] : [];
  });

  let range = RANGE.high;
  const shown = new Set();
  const last = new THREE.Vector2(1e9, 1e9);
  const gap = (x0, z0, size, px, pz) => Math.hypot(Math.max(x0 - px, 0, px - x0 - size), Math.max(z0 - pz, 0, pz - z0 - size));
  function select(px, pz) {
    const next = new Set();
    const [rn, rm, rf] = range;
    const S = Math.ceil(WORLD.size / SUPER);
    for (let i = 0; i < S; i++) for (let j = 0; j < S; j++) {
      const d = gap(-half + i * SUPER, -half + j * SUPER, SUPER, px, pz);
      if (d > rf) continue;
      if (d > rm) { for (const m of superNode(i, j)) next.add(m); continue; }
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
        const bi = i * 3 + a, bj = j * 3 + b;
        const bd = gap(-half + bi * BUCKET, -half + bj * BUCKET, BUCKET, px, pz);
        for (const m of bucketNode(bi, bj, bd < rn ? 0 : 1)) next.add(m);
      }
    }
    for (const m of shown) if (!next.has(m)) m.visible = false;
    for (const m of next) m.visible = true;
    shown.clear();
    for (const m of next) shown.add(m);
  }

  return {
    group,
    trees,
    heroes,
    update(pos) {
      if (Math.hypot(pos.x - last.x, pos.z - last.y) < 70) return;
      last.set(pos.x, pos.z);
      select(pos.x, pos.z);
    },
    setQuality(q) { range = RANGE[q] || RANGE.high; last.set(1e9, 1e9); },
    // Trunks are solid from the roots to where the crown begins.
    collide(pos, pad) {
      const ci = Math.floor((pos.x + half) / G_), cj = Math.floor((pos.z + half) / G_);
      let hit = false;
      for (let a = ci - 1; a <= ci + 1; a++) for (let b = cj - 1; b <= cj + 1; b++) {
        const t = cells.get(bkey(a, b));
        if (!t) continue;
        const S = SPEC[t.kind], up = (pos.y - t.y) / t.sy;
        if (up < -4 || up > S.top) continue;
        const rad = (S.tr * (up < 14 ? 1 + (1 - clamp(up, 0, 14) / 14) * 0.55 : 1 - (up - 14) / (S.top * 2.2))) * t.sc + pad;
        const dx = pos.x - t.x, dz = pos.z - t.z, d2 = dx * dx + dz * dz;
        if (d2 >= rad * rad) continue;
        const d = Math.sqrt(d2) || 0.001;
        pos.x = t.x + dx / d * rad;
        pos.z = t.z + dz / d * rad;
        hit = true;
      }
      return hit;
    },
    // Where the crowns are, for the shadow map.
    discs() { return trees.map(t => ({ x: t.x, z: t.z, r: SPEC[t.kind].R * t.sc, h: t.y + SPEC[t.kind].mid * t.sy })); },
    stats: () => ({ trees: trees.length, meshes: shown.size })
  };
}
