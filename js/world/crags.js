// Rock stacks, mossy natural arches, moss curtains, lianas and waterfalls.
import * as THREE from 'three';
import { WORLD, STRETCH as S, SITES, SPAWN, riverXAt, PASS2_TUNE, PASS4_TUNE } from '../config.js';
import { KARST, RIDGES, RIVER_SPANS, RING_PATH, mapPoint, riverDist, clearingAt, cliffSide, boundaryZ } from './kinglor.js';
import { heightAt } from './terrain.js';
import { nearWall, inFall, edgeDist, GREAT_TREES } from './plateau.js';
import { TEX } from '../utils/textures.js';
import { makeNoise2D, fbm } from '../utils/noise.js';
import { mulberry32, randRange, shuffle, clamp, lerp, TAU } from '../utils/math.js';
import { mergeParts } from './tiles.js';
import { Geo, FOL, crown, strand, foliageMaterial } from './foliage.js';
import { AIR } from './haze.js';
import { FALL, FALL_GLSL, sprayMat } from './water.js';
import { rockify } from './rock.js';

const R_TOP = 0.72, R_BASE = 1.2, CURVE = 1.7;
const profile = (t) => R_TOP + (R_BASE - R_TOP) * Math.pow(1 - t, CURVE);
const BARK = [0.3, 0.25, 0.18];
const REGION = 1400;          // vegetation is batched per region so it can be culled
const SEE = 2600;

// The fallen giants that stride over the central lakes: [map x, y of one foot, of the other, rise, thickness]
export const GREAT_ARCHES = [
  [626, 584, 660, 601, 0.46, 34], [648, 626, 678, 598, 0.40, 29], [680, 576, 703, 601, 0.52, 27],
  [606, 614, 634, 588, 0.44, 23], [668, 636, 698, 620, 0.55, 24], [640, 570, 672, 568, 0.50, 19]
].map(([x1, y1, x2, y2, rise, thick]) => {
  const [ax, az] = mapPoint(x1, y1), [bx, bz] = mapPoint(x2, y2);
  const g = 1.15 / S;
  return { x: (ax + bx) / 2, z: (az + bz) / 2, dx: (bx - ax) / 2 * g, dz: (bz - az) / 2 * g, span: Math.hypot(bx - ax, bz - az) * g, k: rise * 1.3, thick: thick * 1.5, great: true };
});
// is this spot under one of their feet?
const underGreat = (x, z, pad) => GREAT_ARCHES.some(a => [-1, 1].some(e => Math.hypot(x - a.x - a.dx * e, z - a.z - a.dz * e) < pad));

const domeK = (t) => t > 0.82 ? Math.sqrt(Math.max(0.015, 1 - ((t - 0.82) / 0.182) ** 2)) : 1;
const shape = (t) => profile(t) * domeK(t);

// One point of a pillar's skin: x and z in rock radii, y in rock heights.
function stackPoint(noise, a, t) {
  const c = Math.cos(a), sn = Math.sin(a);
  const lump = fbm(noise, c * 1.6 + t * 1.3, sn * 1.6 + t * 3.4, 3);
  const flute = fbm(noise, c * 4.2 + 7, sn * 4.2 + t * 0.9, 2);
  const ledge = Math.sin(t * 31 + lump * 5) * 0.035;
  const k = profile(t) * domeK(t) * (1 + lump * 0.46 + flute * 0.2 + ledge);
  return { x: c * k, y: t + lump * 0.035 * (t > 0.05 ? 1 : 0), z: sn * k, lump, flute, ledge };
}

// A weathered pillar: domed crown, fluted flanks, soft ledges. One open grid,
// so the normals run smoothly right round it.
function stackGeo(seed, COLS = 22, ROWS = 24) {
  const noise = makeNoise2D(seed);
  const pos = [], idx = [], col = [];
  const tone = (v) => { const o = 1 + (v - 1) * PASS2_TUNE.rock.crevice; col.push(o, o, o); };
  for (let j = 0; j <= ROWS; j++) {
    const t = j / ROWS;
    for (let i = 0; i < COLS; i++) {
      const { x, y, z, lump, flute, ledge } = stackPoint(noise, i / COLS * TAU, t);
      pos.push(x, y, z);
      // flutes and hollows sit in shade, each ledge throws a line beneath it
      tone(Math.max(0.55, Math.min(1.18, 1 + flute * 0.85 + lump * 0.35 + Math.min(0, ledge) * 4.5 - Math.max(0, 0.18 - t) * 0.9)));
    }
  }
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
    const a = j * COLS + i, b = j * COLS + (i + 1) % COLS, d = a + COLS, e = b + COLS;
    idx.push(a, d, b, b, d, e);
  }
  const top = pos.length / 3;
  pos.push(0, 1.015, 0);
  tone(1);
  for (let i = 0; i < COLS; i++) idx.push(ROWS * COLS + i, top, ROWS * COLS + (i + 1) % COLS);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

// ---------- hanging and clinging growth, built once and instanced ----------
export function curtainGeo(seed, strands = 7, width = 1.25) {
  const G = new Geo(), rng = mulberry32(seed);
  for (let i = 0; i < strands; i++) {
    const x = -6 + i * 12 / (strands - 1) + (rng() - 0.5) * 1.4, z = (rng() - 0.5) * 2;
    strand(G, [x, rng() * 0.6, z], 7 + rng() * 15, width + rng() * 0.5, { v: 0.6 + rng() * 0.25, sway: 0.5, glow: rng() < 0.18 ? 0.55 : 0 });
  }
  return G.build();
}
export function gardenGeo(seed, cards = 38, size = 2.1, vines = 6) {
  const G = new Geo(), rng = mulberry32(seed);
  crown(G, rng, { c: [0, 3.4, 0], rx: 6.5, ry: 4.2, n: cards, size, sway: 0.2, under: 0.55 });
  for (let i = 0; i < vines; i++) {
    const a = i / vines * TAU + rng();
    strand(G, [Math.cos(a) * 5.4, 2.4, Math.sin(a) * 5.4], 4 + rng() * 7, 1.1, { v: 0.62 });
  }
  return G.build();
}
export function topTreeGeo(cards = 80, size = 3) {
  const G = new Geo(), rng = mulberry32(88);
  G.tube([[0, -2, 0], [1.2, 9, 0], [0, 18, 0]], [1.4, 0.9, 0.45], 5, BARK);
  crown(G, rng, { c: [0, 20, 0], rx: 11, ry: 5.5, n: cards, size, sway: 0.3, under: 0.35, glowEvery: 17 });
  for (let i = 0; i < 10; i++) {
    const a = rng() * TAU, r = 5 + rng() * 5;
    strand(G, [Math.cos(a) * r, 18, Math.sin(a) * r], 5 + rng() * 8, 1.0, { v: 0.6 });
  }
  return G.build();
}

// Two runs of instances in one mesh, the shaping growth first and the fine scrub
// after it: far away only the first run is drawn, so silhouettes stay and it costs
// no extra draw call.
export const FINE_REACH = 900;      // metres beyond its region that fine scrub is drawn
export function tiered(m, fine) {
  m.userData.tier = { main: m.count - fine, fine, mats: m.instanceMatrix.array.slice(), cols: m.instanceColor.array.slice(), near: m.count, far: m.count - fine };
}
export function thin(m, share) {
  const T = m.userData.tier, a = Math.round(T.main * share), b = Math.round(T.fine * share);
  for (const [attr, src, w] of [[m.instanceMatrix, T.mats, 16], [m.instanceColor, T.cols, 3]]) {
    attr.array.set(src.subarray(0, a * w), 0);
    attr.array.set(src.subarray(T.main * w, (T.main + b) * w), a * w);
    attr.needsUpdate = true;
  }
  T.far = a; T.near = a + b; m.count = T.near;
}

export function buildCrags(scene, flora, skyFloor = () => Infinity) {
  const rng = mulberry32(9001);
  const noise = makeNoise2D(515);
  const group = new THREE.Group();
  scene.add(group);
  const colliders = [];
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const sites = [...SITES.trees, ...SITES.bases];
  const nearSite = (x, z, r) => sites.some(s => Math.hypot(x - s.x, z - s.z) < r);
  const limit = WORLD.bounds - 500;

  // ---------- placement: groves of stone ----------
  const pts = [];
  const nearPath = (x, z, r) => RING_PATH.some(([ax, az]) => Math.hypot(x - ax, z - az) < r);
  const crowded = (x, z, R) => pts.some(p => Math.hypot(x - p.x, z - p.z) < (R + p.R) * 1.3);
  const push = (x, z, R, H, y, kind) => pts.push({ x, z, R, H, y, kind, v: pts.length % 2, rot: rng() * TAU });
  // pillars keep off the tablelands' faces, out of the falls and clear of the hometrees
  // the colossal titans are placed first, so the rock keeps off their trunks
  const heroTrees = (flora.titanPts || []).filter(t => t.hero);
  const onHero = (x, z, R) => heroTrees.some(t => Math.hypot(x - t.x, z - t.z) < R + 21 * t.sc + 14);
  const taken = (x, z, R) => nearWall(x, z, R * 1.2) || inFall(x, z, R * 1.3) || onHero(x, z, R) || GREAT_TREES.some(t => Math.hypot(x - t.x, z - t.z) < 230 + R);

  // Rising Spires: great slender towers of rock standing far out of the canopy
  {
    const [cx, cz] = mapPoint(882, 803);
    for (let made = 0, guard = 0; made < 52 && guard < 1500; guard++) {
      const giant = made < 11;
      const a = rng() * TAU, q = Math.pow(rng(), giant ? 0.6 : 0.5);
      const x = cx + Math.cos(a) * q * 1150 * S, z = cz + Math.sin(a) * q * 800 * S;
      const R = giant ? randRange(rng, 94, 142) : randRange(rng, 28, 56);
      if (riverDist(x, z) < R * 1.2 + 8 || nearSite(x, z, 150 + R) || nearPath(x, z, R + 90) || crowded(x, z, R) || taken(x, z, R)) continue;
      push(x, z, R, giant ? randRange(rng, 520, 780) : randRange(rng, 220, 440), heightAt(x, z) - 16, 'spire');
      made++;
    }
  }

  // bare stacks on the northern plains
  const north = (x, z, R) => !(cliffSide(x, z) < 260 * S + R || Math.abs(x - riverXAt(z)) < 130 * S + R || nearSite(x, z, 200 + R) || crowded(x, z, R) || onHero(x, z, R));
  const centres = [];
  while (centres.length < 52) {
    const x = randRange(rng, -limit, limit), z = randRange(rng, -limit, limit);
    if (cliffSide(x, z) > 400 * S) centres.push([x, z]);
  }
  for (const [cx, cz] of centres) {
    let made = 0;
    const want = 4 + (rng() * 7 | 0);
    for (let guard = 0; made < want && guard < 90; guard++) {
      const x = cx + randRange(rng, -340, 340) * S, z = cz + randRange(rng, -340, 340) * S;
      const big = rng() < 0.2;
      const R = big ? randRange(rng, 34, 56) : randRange(rng, 11, 28);
      if (!north(x, z, R)) continue;
      const h = heightAt(x, z);
      if (h > 330) continue;
      push(x, z, R, big ? randRange(rng, 190, 340) : randRange(rng, 60, 180), h - 10, 'stack');
      made++;
    }
  }

  // Kinglor's rock-mound country
  const fits = (x, z, R) => !(riverDist(x, z) < R * 1.1 + 6 || clearingAt(x, z) > 0.05 || nearSite(x, z, 170 + R) ||
    Math.hypot(x - SPAWN.x, z - SPAWN.z) < 190 + R || nearPath(x, z, R + 70) || crowded(x, z, R) || underGreat(x, z, R + 70) || taken(x, z, R));
  const mound = (x, z, big, tall = 1) => {
    const R = big ? randRange(rng, 48, 78) : randRange(rng, 20, 44);
    if (cliffSide(x, z) > -110 * S - R || !fits(x, z, R)) return false;
    const h = heightAt(x, z);
    push(x, z, R, (R * randRange(rng, 1.7, 3.3) + 22) * tall * 0.82, h - 12, 'mound');
    return true;
  };
  for (const e of KARST) {
    const want = Math.round(Math.PI * e.rx * e.rz * e.d / (165 * 165));
    let made = 0;
    for (let guard = 0; made < want && guard < want * 8; guard++) {
      const a = rng() * TAU, q = Math.sqrt(rng());
      if (mound(e.x + Math.cos(a) * e.rx * q, e.z + Math.sin(a) * e.rz * q, rng() < 0.2)) made++;
    }
  }
  const scatter = (count, x0, x1, z0, z1, tall, ok) => {
    let made = 0;
    for (let guard = 0; made < count && guard < count * 10; guard++) {
      const x = randRange(rng, x0, x1) * S, z = randRange(rng, z0, z1) * S;
      if (ok && !ok(x, z)) continue;
      if (mound(x, z, rng() < 0.25, tall)) made++;
    }
  };
  scatter(175, -2600, 5200, -8100, -6900, 1.0);                       // southern rim
  scatter(112, 5400, 7300, -6800, -300, 1.5);                          // western heights
  scatter(56, -5800, 4800, -6400, -900, 0.75);                        // lone sentinels
  scatter(26, -4300, -1500, -7100, -5300, 1.0);                       // footstones round the Spires
  scatter(40, -7800, -2800, -8200, -5200, 0.8, (x, z) => heightAt(x, z) < 3);   // sea stacks

  // buttresses that break up the face of the great cliff
  for (let x = -7000 * S; x < 5400 * S; x += randRange(rng, 70, 115)) {
    const z = boundaryZ(x) + randRange(rng, -25, 20) * S;
    const R = randRange(rng, 28, 60);
    if (riverDist(x, z) < R + 30 || Math.abs(x - riverXAt(z)) < 240 * S + R || nearSite(x, z, 180 + R) || nearPath(x, z, R + 90) || inFall(x, z, R * 1.3) || onHero(x, z, R)) continue;
    const top = heightAt(x, z + 130 * S), base = heightAt(x, z - 100 * S);
    if (top - base < 60) continue;
    push(x, z, R, (top - base) * randRange(rng, 0.66, 1.06) + 14, base - 12, 'mound');
  }

  // Stoneblade Ridge: long thin fins of rock standing along the crest
  const blades = [];
  for (const ridge of RIDGES) {
    const tall = ridge.h / 290;
    for (let i = 1; i < ridge.pts.length; i++) {
      const [ax, az] = ridge.pts[i - 1], [bx, bz] = ridge.pts[i];
      const len = Math.hypot(bx - ax, bz - az), n = Math.ceil(len / 150);
      for (let k = 0; k < n; k++) {
        const t = (k + randRange(rng, 0.15, 0.85)) / n, side = randRange(rng, -130, 130) * S;
        const x = ax + (bx - ax) * t - (bz - az) / len * side, z = az + (bz - az) * t + (bx - ax) / len * side;
        const T = randRange(rng, 13, 24), L = randRange(rng, 55, 105);
        if (taken(x, z, L * 0.7) || riverDist(x, z) < L + 15 || clearingAt(x, z) > 0.05 || nearSite(x, z, 190) || nearPath(x, z, L + 80) || Math.hypot(x - SPAWN.x, z - SPAWN.z) < 320) continue;
        const h = heightAt(x, z);
        if (h < 60) continue;
        const yaw = Math.atan2(bx - ax, bz - az) + randRange(rng, -0.2, 0.2);
        blades.push({ x, z, T, L, H: randRange(rng, 70, 190) * tall, y: h - 30, yaw });
      }
    }
  }

  // The great spires stand taller and their lesser neighbours shorter, so the group
  // has a clear order of size. Footprints, and so everything round them, are unchanged.
  const { ledge: K, hero: H } = PASS4_TUNE.scale;
  pts.filter(p => p.kind === 'spire').forEach((p, i) => {
    p.H0 = p.H;
    const tall = p.H * lerp(1, i < 11 ? 1.3 : 0.85, H);
    if (tall < p.H || p.y + tall + 40 < skyFloor(p.x, p.z, p.R)) p.H = tall;
  });
  // a few go higher still, far enough apart that each one stands alone against the sky
  const crowns = [];
  for (const p of pts.filter(p => p.kind === 'spire').sort((a, b) => b.H - a.H)) {
    if (crowns.length >= 4) break;
    const tall = p.H * lerp(1, 1.22, H);
    if (crowns.some(q => Math.hypot(p.x - q.x, p.z - q.z) < 600) || p.y + tall + 40 >= Math.min(skyFloor(p.x, p.z, p.R), WORLD.ceiling - 200)) continue;
    p.H = tall; crowns.push(p);
  }

  // ---------- the stone, batched per region with a plainer shape far off ----------
  const rockMat = rockify(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, vertexColors: true }), { all: true });
  const karstMat = rockify(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, vertexColors: true }), { all: true, tint: [1.22, 1.14, 0.96] });
  const nearG = [stackGeo(40), stackGeo(41)], farG = [stackGeo(40, 9, 9), stackGeo(41, 9, 9)];
  const spireNear = [stackGeo(52, 34, 48), stackGeo(57, 34, 48)], spireFar = [stackGeo(52, 14, 16), stackGeo(57, 14, 16)];
  const ROCK = 2100;
  const rockBins = new Map();
  for (const p of pts) {
    const k = `${p.kind},${p.v},${Math.floor(p.x / ROCK)},${Math.floor(p.z / ROCK)}`;
    if (!rockBins.has(k)) rockBins.set(k, []);
    rockBins.get(k).push(p);
  }
  const rocks = [];
  for (const list of rockBins.values()) {
    const v = list[0].v;
    const tall = list[0].kind === 'spire';
    const m = new THREE.InstancedMesh((tall ? spireFar : farG)[v], list[0].kind === 'stack' ? rockMat : karstMat, list.length);
    m.receiveShadow = true;
    let cx = 0, cz = 0, lo = 1e9, hi = -1e9;
    list.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z); dummy.rotation.set(0, p.rot, 0); dummy.scale.set(p.R, p.H, p.R);
      dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix);
      cx += p.x / list.length; cz += p.z / list.length; lo = Math.min(lo, p.y); hi = Math.max(hi, p.y + p.H);
    });
    let r = 0;
    for (const p of list) r = Math.max(r, Math.hypot(p.x - cx, p.z - cz) + p.R * 1.7);
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, (lo + hi) / 2, cz), Math.hypot(r, (hi - lo) / 2 + 20));
    group.add(m);
    rocks.push({ m, cx, cz, r, v, near: false, hi: tall ? spireNear : nearG, lo: tall ? spireFar : farG });
  }
  for (const p of pts) colliders.push({ kind: 'cyl', domed: true, x: p.x, z: p.z, y0: p.y, y1: p.y + p.H * 0.98, rBase: p.R * R_BASE, rTop: p.R * R_TOP, curve: CURVE });

  if (blades.length) {
    const m = new THREE.InstancedMesh(stackGeo(43, 26, 22), karstMat, blades.length);
    blades.forEach((b, i) => {
      dummy.position.set(b.x, b.y, b.z); dummy.rotation.set(0, b.yaw, 0); dummy.scale.set(b.T, b.H, b.L);
      dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix);
      // three overlapping posts stand in for the long thin shape
      for (const o of [-0.62, 0, 0.62]) colliders.push({
        kind: 'cyl', x: b.x + Math.sin(b.yaw) * b.L * o, z: b.z + Math.cos(b.yaw) * b.L * o,
        y0: b.y, y1: b.y + b.H * (o ? 0.86 : 0.98), rBase: b.T * R_BASE * 1.25, rTop: b.T * 0.9, curve: CURVE
      });
    });
    m.computeBoundingSphere();
    m.receiveShadow = true; m.castShadow = true;
    group.add(m);
  }

  // ---------- vegetation buckets ----------
  const regions = new Map();
  const region = (x, z) => {
    const k = Math.floor(x / REGION) + ',' + Math.floor(z / REGION);
    if (!regions.has(k)) regions.set(k, { cx: (Math.floor(x / REGION) + 0.5) * REGION, cz: (Math.floor(z / REGION) + 0.5) * REGION, curtain: [], curtain2: [], garden: [], tree: [], vines: [], meshes: [] });
    return regions.get(k);
  };
  const greens = [0x3c6b49, 0x2f5e52, 0x527544, 0x34625e, 0x446c48, 0x607844];
  const accents = [0x7d5a82, 0x8a6074, 0x497582];
  const tint = () => rng() < 0.06 ? accents[rng() * 3 | 0] : greens[rng() * greens.length | 0];
  const put = (kind, x, y, z, sx, sy = sx, yaw = rng() * TAU) => region(x, z)[kind].push({ x, y, z, sx, sy, yaw, c: tint() });
  const curtain = (x, y, z, s, yaw, len = 1) => put(rng() < 0.5 ? 'curtain' : 'curtain2', x, y, z, s, s * len, yaw);
  // Smaller growth makes the rock it clings to read as huge. `shrink` scales a plant down;
  // the extra plants that fill the gaps use their own random run, so nothing else moves.
  const shrink = (f) => lerp(1, f, PASS4_TUNE.scale.ledge);
  const capped = (s, f, most) => lerp(s, Math.min(s * f, most), PASS4_TUNE.scale.ledge);
  const more = mulberry32(9101), extras = [];
  const extra = (kind, x, y, z, sx, sy = sx, yaw = more() * TAU) => extras.push({ kind, x, y, z, sx, sy, yaw, c: greens[more() * greens.length | 0] });
  const many = (n) => Math.round(n * PASS4_TUNE.scale.ledge);
  const scrub = (...plant) => { extra(...plant); extras[extras.length - 1].fine = true; };

  // Where a plant really meets the rock: the same lumps the stone was built from.
  const skins = { 40: makeNoise2D(40), 41: makeNoise2D(41), 52: makeNoise2D(52), 57: makeNoise2D(57) };
  const onSkin = (p, a, t, lift = 0) => {
    const s = stackPoint(skins[(p.kind === 'spire' ? [52, 57] : [40, 41])[p.v]], a, t);
    const c = Math.cos(p.rot), sn = Math.sin(p.rot);
    const x = s.x * c + s.z * sn, z = s.z * c - s.x * sn, out = Math.atan2(z, x);
    return { x: p.x + x * p.R + Math.cos(out) * lift, y: p.y + s.y * p.H, z: p.z + z * p.R + Math.sin(out) * lift, out, lump: s.lump };
  };
  // slide a plant from its rough spot onto the skin, so it is not buried in a bulge
  const seat = (p, a, t, x, y, z, lift = 1) => {
    const q = onSkin(p, a - p.rot, t, lift);
    return [lerp(x, q.x, K), lerp(y, q.y, K), lerp(z, q.z, K)];
  };

  // gardens on top of and clinging to the stacks
  for (const p of pts) {
    const top = p.y + p.H, rt = p.R * R_TOP;
    // (stood on the dome's apex, or a small tree would be swallowed by the rock)
    put('tree', p.x, lerp(top - 2, p.y + p.H * 1.012 - 3, K), p.z, lerp(p.R / 26 + 0.35, clamp(0.35 + p.R / 130, 0.45, 1.1), K));
    for (let i = 0; i < 4; i++) {
      const a = rng() * TAU, q = 0.25 + rng() * 0.5, r = q * rt;
      const [x, y, z] = seat(p, a, 0.82 + 0.182 * Math.sqrt(1 - q * q), p.x + Math.cos(a) * r, p.y + p.H * (1 - 0.1 * q * q) - 3, p.z + Math.sin(a) * r, 0);
      put('garden', x, y, z, capped(rt * randRange(rng, 0.07, 0.11), 0.6, 1.2));
    }
    for (let i = 0; i < 7; i++) {
      const t = randRange(rng, 0.2, 0.93), a = rng() * TAU, r = p.R * shape(t) * 0.97;
      const [x, y, z] = seat(p, a, t, p.x + Math.cos(a) * r, p.y + p.H * t, p.z + Math.sin(a) * r);
      put('garden', x, y, z, capped(randRange(rng, 0.5, 1.2) * Math.min(1.7, p.R / 24), 0.6, 1));
    }
    for (let i = 0; i < 9; i++) {
      const t = i < 6 ? randRange(rng, 0.84, 0.92) : randRange(rng, 0.45, 0.82), a = rng() * TAU, r = p.R * shape(t) * 1.04;
      const [x, y, z] = seat(p, a, t, p.x + Math.cos(a) * r, p.y + p.H * t + 1, p.z + Math.sin(a) * r, 2);
      curtain(x, y, z, randRange(rng, 0.8, 1.5) * shrink(0.65), Math.PI / 2 - a, randRange(rng, 0.9, 2.0));
    }
  }

  for (const p of pts) {
    // a crown of small trees and scrub, and more tufts down the flanks
    for (let i = 0; i < many(Math.min(6, p.R / 14)); i++) {
      const a = more() * TAU, q = Math.sqrt(more()) * 0.95;
      const { x, y, z } = onSkin(p, a, 0.82 + 0.182 * Math.sqrt(1 - q * q));
      if (p.R > 40 && i < 2) extra('tree', x, y, z, randRange(more, 0.35, 0.6));
      else scrub('garden', x, y - 1, z, randRange(more, 0.4, 0.85));
    }
    for (let i = 0; i < many(Math.min(7, p.R / 11)); i++) {
      const t = randRange(more, 0.25, 0.92), a = more() * TAU;
      if (i % 2) { const q = onSkin(p, a, t, 1); scrub('garden', q.x, q.y, q.z, randRange(more, 0.3, 0.7)); }
      else {
        const s = randRange(more, 0.45, 0.8), q = onSkin(p, a, t, 2);
        scrub(more() < 0.5 ? 'curtain' : 'curtain2', q.x, q.y, q.z, s, s * randRange(more, 0.8, 1.6), Math.PI / 2 - q.out);
      }
    }
  }

  // the lower stacks keep a tuft of the same on top
  for (const p of pts) {
    if (p.kind === 'spire') continue;
    for (let i = 0; i < many(Math.min(5, p.R / 8)); i++) {
      const a = more() * TAU, u = Math.sqrt(more()) * 0.99;
      const { x, y, z } = onSkin(p, a, 0.82 + 0.182 * Math.sqrt(1 - u * u), 1);
      extra('garden', x, y - 1.5, z, randRange(more, 0.9, 1.8));
    }
  }

  // The spires wear a thick cap of jungle and shaggy green shelves, all of it small,
  // so the towers under it read as enormous.
  for (const p of pts) {
    if (p.kind !== 'spire') continue;
    for (let i = 0; i < many(Math.min(105, p.R * p.R / 115)); i++) {
      const a = more() * TAU, u = Math.sqrt(more()) * 0.995;
      const { x, y, z } = onSkin(p, a, 0.82 + 0.182 * Math.sqrt(1 - u * u), 1.5);
      if (i % 8 === 0) extra('tree', x, y - 1, z, randRange(more, 0.45, 0.8));
      else extra('garden', x, y - 1.5, z, randRange(more, 1.1, 2.1));
    }
    // moss and vines spilling over the rim
    for (let i = 0; i < many(p.R / 6); i++) {
      const q = onSkin(p, more() * TAU, randRange(more, 0.86, 0.95), 3), s = randRange(more, 0.9, 1.6);
      extra(i % 2 ? 'curtain' : 'curtain2', q.x, q.y + 2, q.z, s, s * randRange(more, 1.1, 2.3), Math.PI / 2 - q.out);
    }
    // a knot of it right on the summit, so no spire ends in a bare point
    for (let i = 0; i < many(6); i++) {
      const { x, y, z } = onSkin(p, more() * TAU, randRange(more, 0.975, 0.998), 1);
      extra('garden', x, y - 2, z, randRange(more, 1.3, 2.2));
    }
    // the rock's own ledges sit a fifth of its height apart
    for (let band = 1; band <= 3; band++) {
      const level = (Math.PI / 2 + TAU * band) / 31;
      for (let c = 0; c < many(p.R / 19); c++) {
        const mid = more() * TAU;
        for (let i = 0; i < 3; i++) {
          const a = mid + (i - 1 + more() - 0.5) * 9 / p.R;
          const t = level - onSkin(p, a, level).lump * 5 / 31 + 0.008 + (more() - 0.5) * 0.012;
          const q = onSkin(p, a, t, 1.5);
          if (i === 1 && c % 2 === 0) { const s = randRange(more, 0.6, 1); scrub(band % 2 ? 'curtain' : 'curtain2', q.x, q.y + 1, q.z, s, s * randRange(more, 1, 2), Math.PI / 2 - q.out); }
          scrub('garden', q.x, q.y - 1, q.z, randRange(more, 0.75, 1.4));
        }
      }
    }
  }

  for (const p of pts) {
    if (p.kind !== 'spire') continue;
    for (let i = 0; i < many(p.H / 20); i++) {
      const t = randRange(more, 0.08, 0.94), q = onSkin(p, more() * TAU, t, 1);
      scrub('garden', q.x, q.y, q.z, randRange(more, 0.4, 0.9));
    }
    for (let i = 0; i < Math.round(p.H0 / 14); i++) {
      const t = randRange(rng, 0.1, 0.9), a = rng() * TAU, r = p.R * shape(t);
      const [x, y, z] = seat(p, a, t, p.x + Math.cos(a) * r, p.y + p.H * t, p.z + Math.sin(a) * r);
      if (i % 3 === 0) put('tree', x, y - 3, z, randRange(rng, 0.5, 0.95) * shrink(0.65));
      else if (i % 3 === 1) put('garden', x, y, z, randRange(rng, 0.9, 1.8) * shrink(0.55));
      else curtain(x, y, z, randRange(rng, 1.1, 2.0) * shrink(0.6), Math.PI / 2 - a, randRange(rng, 1.2, 2.6) * shrink(0.8));
    }
  }

  for (const b of blades) {
    const sx = Math.sin(b.yaw), sz = Math.cos(b.yaw);
    for (let i = 0; i < 7; i++) {
      const o = randRange(rng, -0.75, 0.75), t = randRange(rng, 0.35, 0.95), side = (rng() < 0.5 ? -1 : 1) * b.T * shape(t);
      const x = b.x + sx * b.L * o * 0.8 + sz * side, z = b.z + sz * b.L * o * 0.8 - sx * side;
      if (i < 3) put('garden', x, b.y + b.H * t, z, randRange(rng, 0.5, 1.1) * shrink(0.65));
      else curtain(x, b.y + b.H * t, z, randRange(rng, 0.7, 1.3) * shrink(0.7), b.yaw + Math.PI / 2, randRange(rng, 0.9, 2.0));
    }
  }

  // ---------- natural arches ----------
  const arches = [];
  const tries = [];
  const reaches = RIVER_SPANS.slice().sort(() => rng() - 0.5);
  for (const r of reaches) tries.push({ x: r.x, z: r.z, yaw: Math.atan2(-r.tx, -r.tz) + randRange(rng, -0.25, 0.25), span: r.hw * 2 + randRange(rng, 50, 110), south: true });
  const northTries = [];
  while (northTries.length < 60) {
    const z = randRange(rng, -limit, limit);
    const t = rng() < 0.5 ? { x: riverXAt(z), z, yaw: randRange(rng, -0.4, 0.4) } : { x: randRange(rng, -limit, limit), z, yaw: rng() * Math.PI };
    if (cliffSide(t.x, t.z) > 350 * S) northTries.push({ ...t, span: randRange(rng, 85, 190) });
  }
  let southN = 0, northN = 0;
  for (const t of tries.concat(northTries)) {
    if (t.south ? southN >= 30 : northN >= 28) continue;
    const { x, z, yaw, span } = t;
    const dx = Math.cos(yaw) * span / 2, dz = -Math.sin(yaw) * span / 2;
    if (nearSite(x, z, 200 + span / 2) || arches.some(a => Math.hypot(a.x - x, a.z - z) < 440) || pts.some(p => Math.hypot(p.x - x, p.z - z) < span / 2 + p.R + 30)) continue;
    if (t.south && (nearPath(x, z, span / 2 + 60) || Math.hypot(x - SPAWN.x, z - SPAWN.z) < 300 || cliffSide(x, z) > -200 * S)) continue;
    const ya = Math.max(heightAt(x - dx, z - dz), WORLD.waterY - 3), yb = Math.max(heightAt(x + dx, z + dz), WORLD.waterY - 3);
    if (Math.max(ya, yb) > 260 || Math.abs(ya - yb) > 90) continue;
    if (t.south && [-1, -0.5, 0, 0.5, 1].some(e => nearWall(x + dx * e, z + dz * e, 24) || inFall(x + dx * e, z + dz * e, 30) || edgeDist(x + dx * e, z + dz * e, 0) > -40)) continue;
    arches.push({ x, z, dx, dz, span, ya, yb, rise: span * randRange(rng, 0.4, 0.6), thick: span * randRange(rng, 0.052, 0.08), seed: arches.length });
    if (t.south) southN++; else northN++;
  }
  // thin, root-like arches over the forest: something near to fly under, everywhere
  for (let guard = 0, made = 0; made < 38 && guard < 2600; guard++) {
    const x = randRange(rng, -6400, 6200) * S, z = randRange(rng, -7600, -1500) * S;
    const span = randRange(rng, 190, 380), yaw = rng() * Math.PI, thick = randRange(rng, 5, 8.5);
    const dx = Math.cos(yaw) * span / 2, dz = -Math.sin(yaw) * span / 2;
    if (cliffSide(x, z) > -200 * S || nearSite(x, z, 200 + span / 2) || nearPath(x, z, span / 2 + 60) || Math.hypot(x - SPAWN.x, z - SPAWN.z) < 300 + span / 2) continue;
    if (arches.some(a => Math.hypot(a.x - x, a.z - z) < 460)) continue;
    const along = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1];
    if (along.some(e => nearWall(x + dx * e, z + dz * e, 24) || inFall(x + dx * e, z + dz * e, 30) || edgeDist(x + dx * e, z + dz * e, 0) > -40)) continue;
    // clear of the rock and of the titans' trunks
    if (along.some(e => pts.some(p => Math.hypot(p.x - x - dx * e, p.z - z - dz * e) < p.R + thick + 24)
      || flora.titanPts.some(p => Math.hypot(p.x - x - dx * e, p.z - z - dz * e) < (p.hero ? 21 : 13) * p.sc + thick + 10))) continue;
    const ya = Math.max(heightAt(x - dx, z - dz), WORLD.waterY - 3), yb = Math.max(heightAt(x + dx, z + dz), WORLD.waterY - 3);
    const rise = span * randRange(rng, 0.3, 0.48);
    if (Math.max(ya, yb) > 260 || Math.abs(ya - yb) > 90 || Math.max(ya, yb) + rise + 40 > skyFloor(x, z, span / 2)) continue;
    arches.push({ x, z, dx, dz, span, ya, yb, rise, thick, slim: true, seed: arches.length });
    made++;
  }
  for (const g of GREAT_ARCHES) {
    const ya = Math.max(heightAt(g.x - g.dx, g.z - g.dz), WORLD.waterY - 3), yb = Math.max(heightAt(g.x + g.dx, g.z + g.dz), WORLD.waterY - 3);
    let rise = g.span * g.k;
    const higher = rise * lerp(1, 1.22, PASS4_TUNE.scale.hero);
    if (Math.max(ya, yb) + higher + g.thick * 2 < skyFloor(g.x, g.z, g.span / 2)) rise = higher;
    arches.push({ ...g, ya, yb, rise, seed: arches.length });
  }
  const paleMat = rockify(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, side: THREE.DoubleSide, vertexColors: true }), { all: true, tint: [1.38, 1.28, 1.12] });
  const rootMat = rockify(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, side: THREE.DoubleSide, vertexColors: true }), { all: true, tint: [0.86, 0.92, 0.66] });
  const archParts = new Map();
  for (const a of arches) {
    const SEG = a.great ? 72 : 34, RAD = a.great ? 16 : 9, an = makeNoise2D(900 + a.seed);
    const point = (t, out) => {
      const th = Math.PI * t, c = -Math.cos(th);
      const y = a.ya + (a.yb - a.ya) * t + Math.pow(Math.sin(th), 0.72) * a.rise;
      return out.set(a.x + a.dx * c, y - 8 * (1 - Math.sin(th)), a.z + a.dz * c);
    };
    const radius = (t) => a.thick * (1 + Math.pow(Math.abs(t - 0.5) * 2, 2.2) * 1.1);
    const q = new THREE.Vector3(), q2 = new THREE.Vector3(), T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3();
    const across = new THREE.Vector3(-a.dz, 0, a.dx).normalize();
    const pos = [], idx = [], shadeCol = [];
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG;
      point(Math.max(0, t - 0.01), q); point(Math.min(1, t + 0.01), q2);
      T.subVectors(q2, q).normalize();
      B.crossVectors(T, across).normalize();
      point(t, q);
      for (let j = 0; j <= RAD; j++) {
        const g = (j % RAD) / RAD * TAU;
        // the great ones are knotted and ribbed, like old bone or root
        const ribs = a.great ? Math.pow(Math.abs(Math.sin(t * a.span * 0.055 + Math.sin(g * 2) * 1.2)), 6) * 0.22
          : a.slim ? Math.pow(Math.abs(Math.sin(t * a.span * 0.07 + g * 2)), 3) * 0.3 : 0;        // twisted like a vine
        const rough = fbm(an, i * 0.34 + Math.cos(g) * 1.3, Math.sin(g) * 1.3, 3);
        N.copy(across).multiplyScalar(Math.cos(g) * 1.15).addScaledVector(B, Math.sin(g) * 0.85);
        // level beds cut across the whole curve, so they read as layered stone
        const bedY = q.y + N.y * radius(t);
        const groove = Math.pow(Math.abs(Math.sin(bedY * 0.082 + rough * 2.2)), 8);
        const k = radius(t) * (1 + rough * 0.65 + ribs - groove * 0.085 * PASS2_TUNE.rock.strata);
        pos.push(q.x + N.x * k, q.y + N.y * k, q.z + N.z * k);
        const occ = Math.max(0.52, Math.min(1.2, 1 + rough * 0.55 + ribs * 0.7 - groove * 0.3 - Math.max(0, -Math.sin(g)) * 0.24));
        const o = 1 + (occ - 1) * PASS2_TUNE.rock.crevice;
        shadeCol.push(o, o, o);
      }
    }
    for (let i = 0; i < SEG; i++) for (let j = 0; j < RAD; j++) {
      const k = i * (RAD + 1) + j;
      idx.push(k, k + RAD + 1, k + 1, k + 1, k + RAD + 1, k + RAD + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(shadeCol, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, a.great ? paleMat : a.slim ? rootMat : rockMat);
    m.material.side = THREE.DoubleSide;
    g.computeBoundingSphere();
    m.receiveShadow = true; m.castShadow = true;
    group.add(m);
    archParts.set(a, point);

    // colliders follow the stone, so the opening stays flyable
    const len = a.span * 0.5 + a.rise * 2;
    const steps = Math.ceil(len / (a.thick * 0.85));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      colliders.push({ kind: 'sphere', pos: point(t, new THREE.Vector3()), r: radius(t) * 0.92 });
    }
    // moss on the back of the arch, curtains beneath it
    const moss = a.great ? Math.round(a.span / 9) : a.slim ? 14 : 26, hang = a.great ? Math.round(a.span / 8) : a.slim ? 12 : 22, long = a.great ? 1.8 : a.slim ? 1.3 : 1;
    for (let i = 0; i < moss; i++) {
      const t = randRange(rng, 0.06, 0.94);
      point(t, q);
      const off = randRange(rng, -0.7, 0.7) * radius(t);
      put('garden', q.x + across.x * off, q.y + radius(t) * 0.55, q.z + across.z * off, capped(a.thick / (a.great ? 20 : 13) * randRange(rng, 0.6, 1.1), 0.6, 0.9));
    }
    for (let i = 0; i < many(moss * 0.6); i++) {
      const t = randRange(more, 0.05, 0.95);
      point(t, q);
      const off = randRange(more, -0.85, 0.85) * radius(t);
      scrub('garden', q.x + across.x * off, q.y + radius(t) * 0.55, q.z + across.z * off, randRange(more, 0.35, 0.7));
    }
    const yaw = Math.atan2(-a.dz, a.dx);
    for (let i = 0; i < hang; i++) {
      const t = randRange(rng, 0.16, 0.84);
      point(t, q);
      const off = randRange(rng, -0.8, 0.8) * radius(t);
      curtain(q.x + across.x * off, q.y - radius(t) * lerp(0.6, 0.8, K), q.z + across.z * off, randRange(rng, 0.7, 1.3) * long * shrink(0.6), yaw + randRange(rng, -0.4, 0.4), randRange(rng, 0.7, 1.7));
    }
    // many short hangers under the whole span: a fine fringe makes the arch look vast
    for (let i = 0; i < many(hang * 1.4); i++) {
      const t = randRange(more, 0.1, 0.9);
      point(t, q);
      const off = randRange(more, -0.85, 0.85) * radius(t), s = randRange(more, 0.55, 1) * (a.great ? 1.2 : 0.8);
      scrub(i % 2 ? 'curtain' : 'curtain2', q.x + across.x * off, q.y - radius(t) * 0.82, q.z + across.z * off, s, s * randRange(more, 1, 2.4), yaw + randRange(more, -0.5, 0.5));
    }
  }

  // hanging moss under the titans
  for (const t of flora.titanPts) {
    const big = t.hero ? 1.68 : 1;
    for (let i = 0; i < (t.hero ? 18 : 7); i++) {
      const a = rng() * TAU, r = randRange(rng, 14, 44) * t.sc * (t.hero ? 1.9 : 1);
      curtain(t.x + Math.cos(a) * r, t.h + (t.sy || t.sc) * randRange(rng, 70, 98) * big, t.z + Math.sin(a) * r, capped(randRange(rng, 0.9, 1.6) * t.sc, 0.7, 1.3), rng() * TAU, randRange(rng, 0.8, 1.5));
    }
  }

  // ---------- lianas slung between titans, hung with moss ----------
  const vineMat = new THREE.MeshLambertMaterial({ map: TEX.bark, color: 0x86b878, emissive: 0x0a1c10 });
  const sling = (A, B, thick) => {
    const mid = A.clone().lerp(B, 0.5); mid.y -= Math.min(52, A.distanceTo(B) * 0.2);
    const curve = new THREE.QuadraticBezierCurve3(A, mid, B);
    region(mid.x, mid.z).vines.push({ g: new THREE.TubeGeometry(curve, 14, thick, 4, false) });
    for (let k = 1; k < 6; k++) {
      const q = curve.getPoint(k / 6);
      curtain(q.x, q.y, q.z, randRange(rng, 0.4, 0.8), Math.atan2(-(B.z - A.z), B.x - A.x), randRange(rng, 0.6, 1.4));
    }
  };
  let slung = 0;
  const T = flora.titanPts;
  for (let i = 0; i < T.length && slung < 230; i++) for (let j = i + 1; j < T.length && slung < 230; j++) {
    const A = T[i], B = T[j];
    if (Math.hypot(A.x - B.x, A.z - B.z) < 270 * S && rng() < 0.75) {
      sling(new THREE.Vector3(A.x, A.h + Math.min(A.sy || A.sc, 1.7) * randRange(rng, 45, 80), A.z), new THREE.Vector3(B.x, B.h + Math.min(B.sy || B.sc, 1.7) * randRange(rng, 45, 80), B.z), 1.3);
      slung++;
    }
  }

  // ---------- batch per region ----------
  const light = PASS4_TUNE.scale.ledge > 0;
  const geos = light
    ? { curtain: curtainGeo(61, 5, 1.5), curtain2: curtainGeo(62, 5, 1.5), garden: gardenGeo(71, 22, 2.75, 5), tree: topTreeGeo(58, 3.5) }
    : { curtain: curtainGeo(61), curtain2: curtainGeo(62), garden: gardenGeo(71), tree: topTreeGeo() };
  const leafMat = foliageMaterial();
  for (const e of extras) region(e.x, e.z);
  const added = new Map();
  for (const e of extras) {
    const R = region(e.x, e.z), k = added.get(R) || { curtain: [], curtain2: [], garden: [], tree: [] };
    k[e.kind].push(e); added.set(R, k);
  }
  for (const R of regions.values()) {
    for (const kind in geos) {
      const list = R[kind], plus = added.get(R)?.[kind] || [];
      if (!list.length && !plus.length) continue;
      shuffle(list, rng);
      // mixed together, so a lower quality setting thins both alike
      if (plus.length) { list.push(...plus); shuffle(list, more); }
      const fine = list.filter(it => it.fine);
      if (fine.length) list.splice(0, list.length, ...list.filter(it => !it.fine), ...fine);
      const m = new THREE.InstancedMesh(geos[kind], leafMat, list.length);
      let lo = 1e9, hi = -1e9;
      list.forEach((it, i) => {
        dummy.position.set(it.x, it.y, it.z); dummy.rotation.set(0, it.yaw, 0); dummy.scale.set(it.sx, it.sy, it.sx);
        dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix);
        m.setColorAt(i, col.set(it.c));
        lo = Math.min(lo, it.y); hi = Math.max(hi, it.y);
      });
      m.boundingSphere = new THREE.Sphere(new THREE.Vector3(R.cx, (lo + hi) / 2, R.cz), Math.hypot(REGION * 0.75, (hi - lo) / 2 + 60));
      tiered(m, fine.length);
      group.add(m); R.meshes.push(m);
    }
    if (R.vines.length) {
      const g = mergeParts(R.vines);
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, vineMat);
      group.add(m); R.meshes.push(m);
    }
  }

  // ---------- waterfalls hugging the taller stacks ----------
  const uTime = { value: 0 };
  const fallMat = new THREE.ShaderMaterial({
    uniforms: { uTime, fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 }, ...FALL, ...AIR },
    fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `varying vec2 vUv;
      #include <fog_pars_vertex>
      void main(){
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float uTime; varying vec2 vUv;
      #include <fog_pars_fragment>
      ${FALL_GLSL}
      void main(){
        float edge = smoothstep(0.0, 0.3, vUv.x) * smoothstep(1.0, 0.7, vUv.x);
        float streaks = 0.6 + 0.4*sin(vUv.x*38.0 + sin(vUv.y*22.0 + uTime*3.0)*1.7);
        float flow = 0.75 + 0.25*sin(vUv.y*40.0 + uTime*7.0 + vUv.x*9.0);
        // glassy at the lip and white lace toward the foot, in the great falls' colours
        float drop = clamp(1.0 - vUv.y/0.9, 0.0, 1.0);
        float foam = clamp(flow*streaks - 0.4 + drop*0.8, 0.0, 1.0);
        vec3 col = mix(vec3(0.18, 0.42, 0.44), vec3(0.84, 0.89, 0.90), foam);
        gl_FragColor = vec4(fallLit(col, foam), min(1.0, edge*streaks*0.8*smoothstep(0.0, 0.12, vUv.y)*uFallTune.x));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  });
  const mistMat = sprayMat(0.4);
  let falls = 0;
  for (const p of pts) {
    if (p.kind === 'spire' || p.H < 110 || falls >= 60 || rng() > 0.7) continue;
    falls++;
    const a = rng() * TAU, segs = 14, w = randRange(rng, 7, 15);
    const pos = [], uv = [], idx = [];
    for (let j = 0; j <= segs; j++) {
      const t = j / segs * 0.9, r = p.R * shape(t) * (j === segs ? 0.92 : 1.2);
      const cx = p.x + Math.cos(a) * r, cz = p.z + Math.sin(a) * r, y = p.y + p.H * t;
      const sx = -Math.sin(a) * w * (0.8 - t * 0.3), sz = Math.cos(a) * w * (0.8 - t * 0.3);
      pos.push(cx - sx, y, cz - sz, cx + sx, y, cz + sz); uv.push(0, t, 1, t);
      if (j < segs) { const k = j * 2; idx.push(k, k + 1, k + 3, k, k + 3, k + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    group.add(new THREE.Mesh(g, fallMat));
    const mist = new THREE.Sprite(mistMat);
    mist.position.set(p.x + Math.cos(a) * p.R * 1.5, Math.max(heightAt(p.x, p.z), WORLD.waterY) + 10, p.z + Math.sin(a) * p.R * 1.5);
    mist.scale.set(60, 34, 1); group.add(mist);
  }

  let see = SEE, tick = 0;
  const pillars = pts.concat(blades.map(b => ({ x: b.x, z: b.z, R: b.L * 0.7 })), arches.flatMap(a => [{ x: a.x + a.dx, z: a.z + a.dz, R: a.thick * 2 }, { x: a.x - a.dx, z: a.z - a.dz, R: a.thick * 2 }]));
  return {
    group, colliders, list: pts, arches, pillars,
    setDensity(f) {
      see = SEE * Math.max(0.6, Math.min(1.15, f + 0.2));
      const share = Math.min(1, Math.max(0.4, f + 0.15) * PASS2_TUNE.foliage.density);
      for (const R of regions.values()) for (const m of R.meshes) if (m.userData.tier) thin(m, share);
    },
    update(t, pos) {
      uTime.value = t;
      if (tick++ % 8) return;
      for (const k of rocks) {
        const near = Math.hypot(k.cx - pos.x, k.cz - pos.z) - k.r < 900;
        if (near !== k.near) { k.near = near; k.m.geometry = (near ? k.hi : k.lo)[k.v]; }
      }
      for (const R of regions.values()) {
        const d = Math.hypot(R.cx - pos.x, R.cz - pos.z) - REGION * 0.7;
        const on = d < see, close = d < FINE_REACH * see / SEE;
        for (const m of R.meshes) {
          m.visible = on;
          if (m.userData.tier) m.count = close ? m.userData.tier.near : m.userData.tier.far;
        }
      }
    }
  };
}
