import * as THREE from 'three';
import { WORLD, STRETCH, PLAN, BIOMES, BIOME_SEEDS, riverX, PASS2_TUNE } from '../config.js';
import { makeNoise2D, fbm } from '../utils/noise.js';
import { clamp, lerp, smoothstep } from '../utils/math.js';
import { TEX } from '../utils/textures.js';
import { rockify } from './rock.js';
import { plan as land } from './kinglor.js';
import { plan as rocks, TIERS } from './plateau.js';
// The ground is shaped in plan metres (see STRETCH); only the queries below the
// height field speak in drawn metres.
const { riverDist, clearingAt, karstAt, kinglorHeight, cliffSide, westAt, BASINS } = land;
const { applyPlateaus, cascadePools, nearWall, edgeDist, FACE } = rocks;
const S = STRETCH;

const n1 = makeNoise2D(WORLD.seed);
const n2 = makeNoise2D(WORLD.seed + 1);
const n3 = makeNoise2D(WORLD.seed + 2);
const n4 = makeNoise2D(WORLD.seed + 3);
const nw = makeNoise2D(WORLD.seed + 7);

const SEG = WORLD.fieldSeg, N = SEG + 1, STEP = WORLD.size / SEG;
const CHUNK = 64, CHUNKS = SEG / CHUNK;
let H = null, BA = null, BB = null, BT = null, GV = null;

const LAKES = [
  { x: -3000, z: -5200, r: 620 }, { x: 2400, z: -6000, r: 560 },
  { x: -5200, z: 2400, r: 440 }, { x: 4800, z: 4400, r: 500 },
  { x: -1500, z: -3600, r: 280 }, { x: 3300, z: -3900, r: 320 }
];

function rawWeights(x, z) {
  const wx = x + fbm(nw, x * 0.0004, z * 0.0004, 3) * 640;
  const wz = z + fbm(nw, z * 0.0004 + 40, x * 0.0004 - 17, 3) * 640;
  let d1 = 1e18, d2 = 1e18, i1 = 0, i2 = 0;
  for (let i = 0; i < BIOME_SEEDS.length; i++) {
    const s = BIOME_SEEDS[i];
    const dx = wx - s[0], dz = wz - s[1];
    const d = dx * dx + dz * dz;
    if (d < d1) { d2 = d1; i2 = i1; d1 = d; i1 = i; }
    else if (d < d2) { d2 = d; i2 = i; }
  }
  const edge = Math.sqrt(d2) - Math.sqrt(d1);
  return { a: BIOME_SEEDS[i1][2], b: BIOME_SEEDS[i2][2], t: 0.5 + smoothstep(0, 560, edge) * 0.5 };
}

function biomeHeight(id, x, z) {
  const B = BIOMES[id];
  let h = B.base + fbm(n1, x * 0.0011, z * 0.0011, 4) * B.amp;
  if (B.ridge) {
    // rounded ridges: highland country, not a picket fence
    const v = 1 - Math.abs(fbm(n3, x * 0.0012, z * 0.0012, 3));
    h += v * v * v * B.ridge * 0.8;
  }
  if (B.terrace) {
    const s = B.terrace, q = Math.floor(h / s) * s;
    h = q + smoothstep(0.25, 0.75, (h - q) / s) * s;
  }
  return h;
}

// Occasional mesas and canyon walls: landmarks in rolling jungle, not the whole floor.
function cliffs(x, z, h) {
  if (h <= WORLD.waterY - 6) return 0;
  let keep = 1;
  for (const list of [PLAN.sites.trees, PLAN.sites.bases]) for (const s of list) keep = Math.min(keep, smoothstep(150, 340, Math.hypot(x - s.x, z - s.z)));
  const rd = Math.abs(x - riverX(z));
  const region = smoothstep(0.02, 0.24, fbm(n4, x * 0.0006 - 5, z * 0.0006 + 8, 2));
  const m = fbm(n4, x * 0.0019 + 31, z * 0.0019 - 12, 3);
  const mesa = (smoothstep(0.14, 0.25, m) * 46 + smoothstep(0.34, 0.45, m) * 52) * region;
  const gorge = smoothstep(110, 170, rd) * smoothstep(500, 300, rd) * smoothstep(0.04, 0.24, fbm(n2, z * 0.0013, x * 0.0004, 2)) * 74;
  return Math.max(mesa * smoothstep(110, 170, rd), gorge * (0.8 + 0.28 * fbm(n3, x * 0.008, z * 0.008, 2))) * keep;
}

// The land north of the great cliff: the other biomes.
function northHeight(x, z, w) {
  let h = lerp(biomeHeight(w.b, x, z), biomeHeight(w.a, x, z), w.t);
  h += fbm(n2, x * 0.0055, z * 0.0055, 3) * 4.5;
  h += fbm(n3, x * 0.018, z * 0.018, 2) * 1.0;
  // Braided channels thread the wetlands.
  const wet = (w.a === 0 || w.a === 6 ? w.t : 0) + (w.b === 0 || w.b === 6 ? 1 - w.t : 0);
  if (wet > 0.01 && h < 70) {
    const c = Math.abs(fbm(n2, x * 0.0019 + 5, z * 0.0019 - 3, 2));
    let ch = smoothstep(0.085, 0.02, c) * wet * smoothstep(70, 35, h);
    if (ch > 0) {
      for (const list of [PLAN.sites.trees, PLAN.sites.bases]) for (const s of list) ch *= smoothstep(90, 220, Math.hypot(x - s.x, z - s.z));
      h = lerp(h, 1, ch);
    }
  }
  for (const L of LAKES) {
    const dl = Math.sqrt((x - L.x) ** 2 + (z - L.z) ** 2);
    if (dl < L.r) h = lerp(h, -10, smoothstep(L.r, L.r * 0.35, dl));
  }
  if (h > WORLD.waterY) h = WORLD.waterY + (h - WORLD.waterY) * 1.3;
  return h + cliffs(x, z, h);
}

function rawHeight(x, z, w) {
  const half = WORLD.half / S;
  const d = cliffSide(x, z);
  let h;
  if (d < -280) h = applyPlateaus(kinglorHeight(x, z), x, z);
  else {
    let north = northHeight(x, z, w);
    // the long cliff, ledged like old strata, easing down into the plains behind
    if (d > -25) {
      let lift = (175 + fbm(n1, x * 0.0007, 3.3, 3) * 80) * smoothstep(-25, 62, d) * (1 - smoothstep(900, 3400, d));
      if (d < 220) { const st = 44, q = Math.floor(lift / st) * st; lift = q + smoothstep(0.18, 0.82, (lift - q) / st) * st; }
      north += lift;
    }
    if (d < 70) {
      const south = kinglorHeight(x, z) + smoothstep(-280, -30, d) * 24;
      h = d < -25 ? south : lerp(south, Math.max(north, south), smoothstep(-25, 60, d));
    } else h = north;
    // the northern river cuts a gorge through it
    if (d > -60) h = lerp(h, Math.min(h, -6), smoothstep(210, 50, Math.abs(x - riverX(z))) * smoothstep(-60, 30, d));
  }
  h = cascadePools(h, x, z);

  // The border: one great escarpment round the west, north and north-east, far out.
  const wob = fbm(n2, x * 0.00055, z * 0.00055, 3) * 700;
  const east = x + half + smoothstep(300, -500, d) * 3200;
  const edge = Math.min(half - x, half - z, east) + wob;
  if (edge < 1500) {
    const rise = smoothstep(1450, 1150, edge) * 0.45 + smoothstep(1020, 760, edge) * 0.55;
    const crest = 330 + fbm(n3, x * 0.0011, z * 0.0011, 4) * 120 + fbm(n1, x * 0.005, z * 0.005, 3) * 26;
    h = lerp(h, Math.max(h, crest), rise);
  }
  return Math.max(h, -14);
}

function groveRaw(x, z) {
  const d = fbm(n4, x * 0.0055 + 13, z * 0.0055 - 7, 2) * 0.5 + 0.5;
  let v;
  if (cliffSide(x, z) < 0) {
    // the southern forest is unbroken except for water, glades and mine scars
    const r = riverDist(x, z);
    v = 0.84 + 0.16 * d;
    v *= smoothstep(0, 34, r) * (1 - clearingAt(x, z));
    if (nearWall(x, z)) v = 0;
    v *= 1 - smoothstep(0.3, 0.48, fbm(n1, x * 0.0038 - 9, z * 0.0038 + 4, 2)) * 0.55;
  } else {
    const g = fbm(n4, x * 0.00085, z * 0.00085, 3);
    v = smoothstep(-0.56, -0.2, g) * (0.78 + 0.22 * d);
    const rd = Math.abs(x - riverX(z));
    v *= smoothstep(55, 160, rd);
    v += smoothstep(330, 110, rd) * 0.3;
    // natural clearings, where the herds graze
    v *= 1 - smoothstep(0.28, 0.44, fbm(n1, x * 0.0038 - 9, z * 0.0038 + 4, 2)) * 0.82;
  }
  return clamp(v, 0, 1);
}

// Which biomes hold this spot: the south is all rainforest.
function weightsAt(x, z) {
  const d = cliffSide(x, z);
  if (d >= 220) return rawWeights(x, z);
  if (d < -20) {
    const west = westAt(x, z) > 0.4;
    return { a: west ? 3 : 0, b: west ? 3 : 0, t: 1 };
  }
  const w = rawWeights(x, z), t = smoothstep(-20, 220, d);
  return t > 0.5 ? { a: w.a, b: 0, t } : { a: 0, b: w.a, t: 1 - t };
}

// Build the one authoritative field. Chunked so the loading bar keeps moving.
export async function buildHeightField(onProgress, yieldFrame) {
  H = new Float32Array(N * N);
  BA = new Uint8Array(N * N);
  BB = new Uint8Array(N * N);
  BT = new Float32Array(N * N);
  GV = new Uint8Array(N * N);
  for (let iy = 0; iy < N; iy++) {
    const z = -WORLD.half + iy * STEP;
    const row = iy * N;
    for (let ix = 0; ix < N; ix++) {
      const x = -WORLD.half + ix * STEP;
      const u = x / S, v = z / S;
      const w = rawWeights(u, v), bw = weightsAt(u, v);
      const k = row + ix;
      BA[k] = bw.a; BB[k] = bw.b; BT[k] = bw.t;
      H[k] = rawHeight(u, v, w);
      GV[k] = groveRaw(u, v) * 255;
    }
    if ((iy & 31) === 0) { onProgress(iy / N); await yieldFrame(); }
  }
  buildOpen();
  onProgress(1);
}

// ---------- open ground ----------
// Scale comes from distance: the forest is held back along the river lanes, at
// the brinks of drops, on basin floors and in broad glades between the stands.
const OSTEP = STEP * 3, ON = Math.floor(WORLD.size / OSTEP) + 2;
let OP = null;
const RINGS = Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4), Math.sin(i * Math.PI / 4)]);
function openRaw(x, z) {                  // plan metres
  const planH = (u, v) => heightAt(u * S, v * S);
  const h = planH(x, z), south = cliffSide(x, z) < 0;
  let low = h, around = 0;
  for (const [c, s] of RINGS) {
    low = Math.min(low, planH(x + c * 90, z + s * 90));
    around += planH(x + c * 280, z + s * 280) / 8;
  }
  const brink = smoothstep(52, 86, h - low) * 0.92;           // ground falls away close by
  const bowl = smoothstep(30, 60, around - h) * 0.85;         // walled in on all sides
  const lane = south ? smoothstep(104, 40, riverDist(x, z)) * 0.94 : 0;
  const glade = smoothstep(0.34, 0.5, fbm(n1, x * 0.00125 + 31, z * 0.00125 - 17, 2)) * 0.92;
  let basin = 0;
  for (const b of BASINS) basin = Math.max(basin, smoothstep(1.15, 0.6, Math.hypot((x - b.x) / b.rx, (z - b.z) / b.rz)) * 0.45);
  // the first take-off keeps the close, framed banks it had
  const away = smoothstep(330, 640, Math.hypot(x - PLAN.spawn.x, z - PLAN.spawn.z));
  return Math.max(brink, bowl, lane, south ? glade : glade * 0.5, basin) * away;
}
function buildOpen() {
  OP = new Uint8Array(ON * ON);
  for (let j = 0; j < ON; j++) for (let i = 0; i < ON; i++) OP[j * ON + i] = openRaw((-WORLD.half + i * OSTEP) / S, (-WORLD.half + j * OSTEP) / S) * 255;
}
export function openAt(x, z) {
  if (!OP) return 0;
  const fx = clamp((x + WORLD.half) / OSTEP, 0, ON - 1.001), fz = clamp((z + WORLD.half) / OSTEP, 0, ON - 1.001);
  const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j, k = j * ON + i;
  return ((OP[k] * (1 - tx) + OP[k + 1] * tx) * (1 - tz) + (OP[k + ON] * (1 - tx) + OP[k + ON + 1] * tx) * tz) / 255;
}

// smooth 0..1 blotches: where tall stands gather and where they break
const blot = (i, j, k) => {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function patchNoise(x, z, size, k = 0) {
  const fx = x / size, fz = z / size, i = Math.floor(fx), j = Math.floor(fz);
  let tx = fx - i, tz = fz - j;
  tx = tx * tx * (3 - 2 * tx); tz = tz * tz * (3 - 2 * tz);
  return lerp(lerp(blot(i, j, k), blot(i + 1, j, k), tx), lerp(blot(i, j + 1, k), blot(i + 1, j + 1, k), tx), tz);
}

export function fieldReady() { return !!H; }

// EXACT match to the near mesh: each quad splits along (ix,iy+1)-(ix+1,iy).
export function heightAt(x, z) {
  if (!H) return rawHeight(x / S, z / S, rawWeights(x / S, z / S));
  const fx = clamp((x + WORLD.half) / STEP, 0, SEG - 1e-4);
  const fz = clamp((z + WORLD.half) / STEP, 0, SEG - 1e-4);
  const ix = fx | 0, iz = fz | 0;
  const tx = fx - ix, tz = fz - iz;
  const k = iz * N + ix;
  const h00 = H[k], h10 = H[k + 1], h01 = H[k + N], h11 = H[k + N + 1];
  if (tx + tz <= 1) return h00 + tx * (h10 - h00) + tz * (h01 - h00);
  return h11 + (1 - tx) * (h01 - h11) + (1 - tz) * (h10 - h11);
}

export function slopeAt(x, z) {
  const e = STEP * 0.5;
  const dx = heightAt(x + e, z) - heightAt(x - e, z);
  const dz = heightAt(x, z + e) - heightAt(x, z - e);
  return Math.sqrt(dx * dx + dz * dz) / (2 * e) * S;
}

function nodeOf(x, z) {
  const ix = clamp(Math.round((x + WORLD.half) / STEP), 0, SEG);
  const iz = clamp(Math.round((z + WORLD.half) / STEP), 0, SEG);
  return iz * N + ix;
}
export function biomeAt(x, z) { return H ? BA[nodeOf(x, z)] : weightsAt(x / S, z / S).a; }
export function biomeWeights(x, z) {
  if (!H) return weightsAt(x / S, z / S);
  const k = nodeOf(x, z);
  return { a: BA[k], b: BB[k], t: BT[k] };
}

// Grove field: tight, closed-canopy cores with rivers, gorges and clearings left open.
export function groveAt(x, z) { return GV ? GV[nodeOf(x, z)] / 255 : groveRaw(x / S, z / S); }
export const forestMask = groveAt;
// how thickly trees actually stand, once the open ground is taken out
export function standAt(x, z) { return groveAt(x, z) * (1 - openAt(x, z)); }

const C = {
  deep: new THREE.Color(0x0e3f48), shallow: new THREE.Color(0x3fb3a0),
  silt: new THREE.Color(0x6a7446), beach: new THREE.Color(0xbcae7c),
  snow: new THREE.Color(0xeef2f5), scorch: new THREE.Color(0x241d20),
  riverGrass: new THREE.Color(0x1f8a58), moss: new THREE.Color(0x3a8a3c),
  meadow: new THREE.Color(0x86b84a), glade: new THREE.Color(0x66804a),
  soil: new THREE.Color(0x84461f), soilDark: new THREE.Color(0x43200f), soilRim: new THREE.Color(0xa8825a),
  karst: new THREE.Color(0xa89a78), bank: new THREE.Color(0xa8a07c),
  scree: new THREE.Color(0x6e6352), turf: new THREE.Color(0x4f9a34), rubble: new THREE.Color(0x8d8a7c), damp: new THREE.Color(0x1f4a2e)
};
const GA = BIOMES.map(b => new THREE.Color(b.ga));
const GB = BIOMES.map(b => new THREE.Color(b.gb));
const RK = BIOMES.map(b => new THREE.Color(b.rock));
// What each biome's treetops look like from far off.
const CAN = [[0x17603e, 0x2f9a62], [0x8a7a24, 0xc0a63a], [0x4c8a30, 0x86bc48], [0x5a4a9a, 0x9a7ad0],
  [0x7a4a24, 0xb0743a], [0x8aa0b4, 0xc4d6e4], [0x146a68, 0x2fae98], [0x9a3a7a, 0xd8649e]]
  .map(([a, b]) => [new THREE.Color(a), new THREE.Color(b)]);
const tmpA = new THREE.Color(), tmpB = new THREE.Color();

export function biomeColor(h, slope, x, z, out) {
  const w = biomeWeights(x, z), grove = groveAt(x, z), open = openAt(x, z);
  x /= S; z /= S;                        // the paint is laid out on the plan
  const macro = fbm(n2, x * 0.0035, z * 0.0035, 3) * 0.5 + 0.5;
  const micro = fbm(n3, x * 0.035, z * 0.035, 2) * 0.5 + 0.5;
  const v = clamp(macro * 0.65 + micro * 0.35, 0, 1);
  tmpA.lerpColors(GA[w.a], GB[w.a], v);
  tmpB.lerpColors(GA[w.b], GB[w.b], v);
  out.lerpColors(tmpB, tmpA, w.t);

  if (slope < 0.35 && h > WORLD.waterY + 1) out.lerp(C.moss, smoothstep(0.35, 0.05, slope) * 0.22 * v);
  const forest = lerp(BIOMES[w.b].forest, BIOMES[w.a].forest, w.t);
  const cover = grove * (1 - open) * forest;
  if (h > WORLD.waterY + 2 && slope < 1.15) {
    if (w.a === 0 || w.a === 6) {
      out.lerp(C.meadow, (1 - smoothstep(0.1, 0.4, grove * forest)) * 0.45);
      out.lerp(C.glade, smoothstep(0.25, 0.8, open) * smoothstep(0.1, 0.4, grove * forest) * (0.4 + 0.3 * micro));
    }
    if (cover > 0.18) {
      const speck = clamp(fbm(n1, x * 0.047, z * 0.047, 2) * 1.3 + 0.5, 0, 1);
      tmpB.lerpColors(CAN[w.a][0], CAN[w.a][1], speck);
      out.lerp(tmpB, smoothstep(0.18, 0.55, cover) * 0.85);
    }
  }
  // the water's edge wanders: silt spits here, beach there
  const e = h < WORLD.waterY ? h : Math.max(WORLD.waterY, h + fbm(n1, x * 0.021 + 7, z * 0.021, 2) * 3.2 * PASS2_TUNE.ground.shore);
  if (e < WORLD.waterY - 3) out.lerp(C.deep, 0.82);
  else if (e < WORLD.waterY) out.lerp(C.shallow, smoothstep(WORLD.waterY, WORLD.waterY - 3, e) * 0.65);
  else if (e < WORLD.waterY + 1.2) out.lerp(C.silt, smoothstep(WORLD.waterY + 1.2, WORLD.waterY, e) * 0.85);
  else if (e < WORLD.waterY + 3.4) out.lerp(C.beach, smoothstep(WORLD.waterY + 3.4, WORLD.waterY + 1.2, e) * 0.7);

  if (slope > 0.8 || nearWall(x, z, -14)) {
    tmpA.lerpColors(RK[w.a], RK[w.b], 1 - w.t);
    tmpA.multiplyScalar(0.85 + 0.15 * Math.sin(h * 0.42 + micro * 2));
    out.lerp(tmpA, Math.max(smoothstep(0.8, 1.3, slope), nearWall(x, z, -14) ? 0.6 : 0));
  }
  const snowLine = BIOMES[w.a].snow || 460;
  if (h > snowLine) out.lerp(C.snow, smoothstep(snowLine, snowLine + 90, h) * (0.7 + 0.3 * micro));

  const south = cliffSide(x, z) < 0;
  const d = south ? riverDist(x, z) + 90 : Math.abs(x - riverX(z));
  if (h > WORLD.waterY && h < 90) out.lerp(C.riverGrass, smoothstep(360, 90, d) * 0.25);
  if (south) {
    const k = karstAt(x, z);
    if (k > 0 && h > WORLD.waterY + 2) out.lerp(C.karst, k * smoothstep(0.35, 0.75, micro) * 0.7);
    // broken stone strewn round the edges of the karst
    if (k > 0 && k < 0.7 && h > WORLD.waterY + 2) out.lerp(C.rubble, smoothstep(0.02, 0.2, k) * smoothstep(0.55, 0.8, macro + micro * 0.3 - 0.1) * 0.6 * PASS2_TUNE.ground.scree);
    if (h > WORLD.waterY + 1) for (let l = 0; l < TIERS; l++) {
      const d = edgeDist(x, z, l);
      // rubble banked against the foot of a tableland, bright turf along its lip
      if (d > -FACE - 75 && d < -FACE + 6) out.lerp(C.scree, smoothstep(-FACE - 75, -FACE - 14, d) * (0.3 + 0.5 * micro) * PASS2_TUNE.ground.scree);
      else if (d > -12 && d < 55) out.lerp(C.turf, smoothstep(55, 8, d) * smoothstep(0.3, 0.7, micro) * 0.5 * PASS2_TUNE.ground.moss);
    }
    // damp hollows just off the water
    if (h > WORLD.waterY + 3 && h < WORLD.waterY + 24) out.lerp(C.damp, smoothstep(WORLD.waterY + 24, WORLD.waterY + 5, h) * smoothstep(0.45, 0.7, 1 - macro) * 0.55 * PASS2_TUNE.ground.moss);
    if (h > WORLD.waterY && h < WORLD.waterY + 6) out.lerp(C.bank, smoothstep(70, 8, riverDist(x, z)) * 0.55);
    const c = clearingAt(x, z);
    if (c > 0 && h > WORLD.waterY) {
      tmpB.lerpColors(C.soilDark, C.soil, smoothstep(0.2, 0.8, micro));
      tmpB.lerp(C.soilRim, smoothstep(0.75, 0.2, c) * 0.8);
      tmpB.lerp(C.rubble, smoothstep(0.3, 0.08, c) * smoothstep(0.6, 0.85, micro) * 0.4 * PASS2_TUNE.ground.scree);
      out.lerp(tmpB, smoothstep(0.02, 0.35, c));
    }
  }
  for (const b of PLAN.sites.bases) {
    const dx = x - b.x, dz = z - b.z;
    if (dx * dx + dz * dz < 12100) out.lerp(C.scorch, smoothstep(110, 40, Math.sqrt(dx * dx + dz * dz)) * 0.9);
  }
  const j = (1 - 0.14 * smoothstep(0.25, 0.95, slope) - 0.05 * (1 - micro)) * (1 + fbm(n3, x * 0.05, z * 0.05, 1) * 0.07);
  out.r = clamp(out.r * j, 0, 1); out.g = clamp(out.g * j, 0, 1); out.b = clamp(out.b * j, 0, 1);
  return out;
}

// ---------------------------------------------------------------- meshes
// The ground is cut into chunks: full detail near the rider, coarser far off,
// each frustum-culled, with skirts hiding the seams between detail levels.
function chunkGeometry(cx, cz, step, colors) {
  const n = CHUNK / step + 1;
  const total = n * n + 4 * n;
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3), uv = new Float32Array(total * 2);
  const idx = [];
  const put = (v, ix, iy, drop) => {
    const k = iy * N + ix;
    const x = -WORLD.half + ix * STEP, z = -WORLD.half + iy * STEP;
    pos[v * 3] = x; pos[v * 3 + 1] = H[k] - drop; pos[v * 3 + 2] = z;
    const hl = H[iy * N + Math.max(0, ix - 1)], hr = H[iy * N + Math.min(N - 1, ix + 1)];
    const hd = H[Math.max(0, iy - 1) * N + ix], hu = H[Math.min(N - 1, iy + 1) * N + ix];
    const nx = hl - hr, ny = 2 * STEP, nz = hd - hu, l = Math.hypot(nx, ny, nz);
    nor[v * 3] = nx / l; nor[v * 3 + 1] = ny / l; nor[v * 3 + 2] = nz / l;
    col[v * 3] = colors[k * 3]; col[v * 3 + 1] = colors[k * 3 + 1]; col[v * 3 + 2] = colors[k * 3 + 2];
    uv[v * 2] = x / 25; uv[v * 2 + 1] = z / 25;
  };
  const x0 = cx * CHUNK, z0 = cz * CHUNK;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) put(j * n + i, x0 + i * step, z0 + j * step, 0);
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i, b = a + n, c = b + 1, d = a + 1;
    idx.push(a, b, d, b, c, d);
  }
  let v = n * n;
  const edges = [[(i) => [i, 0], false], [(i) => [i, n - 1], true], [(i) => [0, i], true], [(i) => [n - 1, i], false]];
  for (const [at, flip] of edges) {
    const base = v;
    for (let i = 0; i < n; i++) { const [gi, gj] = at(i); put(v++, x0 + gi * step, z0 + gj * step, 14 * step); }
    for (let i = 0; i < n - 1; i++) {
      const [ai, aj] = at(i), [bi, bj] = at(i + 1);
      const A = aj * n + ai, B = bj * n + bi, a = base + i, b = a + 1;
      if (flip) idx.push(A, a, B, B, a, b); else idx.push(A, B, a, B, b, a);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

export async function buildTerrain(scene, yieldFrame) {
  const colors = new Float32Array(N * N * 3);
  const col = new THREE.Color();
  for (let iy = 0; iy < N; iy++) {
    for (let ix = 0; ix < N; ix++) {
      const k = iy * N + ix;
      const hl = H[iy * N + Math.max(0, ix - 1)], hr = H[iy * N + Math.min(N - 1, ix + 1)];
      const hd = H[Math.max(0, iy - 1) * N + ix], hu = H[Math.min(N - 1, iy + 1) * N + ix];
      const slope = Math.sqrt((hr - hl) ** 2 + (hu - hd) ** 2) / (2 * STEP) * S;
      biomeColor(H[k], slope, -WORLD.half + ix * STEP, -WORLD.half + iy * STEP, col);
      colors[k * 3] = col.r; colors[k * 3 + 1] = col.g; colors[k * 3 + 2] = col.b;
    }
    if ((iy & 63) === 0) await yieldFrame();
  }

  const detail = TEX.detail.clone();
  detail.needsUpdate = true;
  const mat = rockify(new THREE.MeshStandardMaterial({ map: detail, vertexColors: true, roughness: 0.96, metalness: 0 }));
  const group = new THREE.Group();
  scene.add(group);
  const span = CHUNK * STEP;
  const chunks = [];
  for (let cz = 0; cz < CHUNKS; cz++) for (let cx = 0; cx < CHUNKS; cx++) {
    const far = chunkGeometry(cx, cz, 4, colors);
    const mesh = new THREE.Mesh(far, mat);
    mesh.receiveShadow = true;
    group.add(mesh);
    chunks.push({ cx, cz, mesh, x0: -WORLD.half + cx * span, z0: -WORLD.half + cz * span, geo: { 4: far }, step: 4 });
  }
  const lodFor = (d) => d < 1300 ? 1 : d < 3800 ? 2 : 4;
  const update = (p, budget = 1) => {
    let pick = null, pd = 1e12, pstep = 0;
    for (const c of chunks) {
      const dx = Math.max(c.x0 - p.x, 0, p.x - c.x0 - span), dz = Math.max(c.z0 - p.z, 0, p.z - c.z0 - span);
      const d = Math.hypot(dx, dz), want = lodFor(d);
      if (c.geo[1] && d > 2600 && c.step !== 1) { c.geo[1].dispose(); delete c.geo[1]; }
      if (want === c.step) continue;
      if (c.geo[want]) { c.mesh.geometry = c.geo[want]; c.step = want; }
      else if (d < pd) { pd = d; pick = c; pstep = want; }
    }
    if (pick) {
      pick.geo[pstep] = chunkGeometry(pick.cx, pick.cz, pstep, colors);
      pick.mesh.geometry = pick.geo[pstep]; pick.step = pstep;
      if (budget > 1) update(p, budget - 1);
    }
  };

  // Height + canopy height (metres) and ground colour, for the water's depth and reflections.
  const HS = 1024;
  const hdata = new Uint16Array(HS * HS * 2);
  for (let j = 0; j < HS; j++) for (let i = 0; i < HS; i++) {
    const x = -WORLD.half + (i + 0.5) / HS * WORLD.size;
    const z = -WORLD.half + (j + 0.5) / HS * WORLD.size;
    const h = heightAt(x, z), k = (j * HS + i) * 2;
    const b = BIOMES[biomeAt(x, z)];
    const canopy = h > WORLD.waterY + 1 ? smoothstep(0.2, 0.6, standAt(x, z) * b.forest) * 30 : 0;
    hdata[k] = THREE.DataUtils.toHalfFloat(h); hdata[k + 1] = THREE.DataUtils.toHalfFloat(canopy);
  }
  const heightTex = new THREE.DataTexture(hdata, HS, HS, THREE.RGFormat, THREE.HalfFloatType);
  heightTex.minFilter = heightTex.magFilter = THREE.LinearFilter;
  heightTex.needsUpdate = true;
  await yieldFrame();

  const CS = N;
  const cdata = new Uint8Array(CS * CS * 4);
  const MS = 768;
  const mc = document.createElement('canvas'); mc.width = mc.height = MS;
  const mctx = mc.getContext('2d');
  const img = mctx.createImageData(MS, MS);
  const enc = (c) => Math.min(255, Math.sqrt(c) * 255);
  for (let k = 0; k < CS * CS; k++) {
    cdata[k * 4] = enc(colors[k * 3]); cdata[k * 4 + 1] = enc(colors[k * 3 + 1]); cdata[k * 4 + 2] = enc(colors[k * 3 + 2]); cdata[k * 4 + 3] = 255;
  }
  const colorTex = new THREE.DataTexture(cdata, CS, CS, THREE.RGBAFormat);
  colorTex.minFilter = colorTex.magFilter = THREE.LinearFilter;
  colorTex.needsUpdate = true;
  for (let j = 0; j < MS; j++) for (let i = 0; i < MS; i++) {
    const ix = Math.round((1 - i / (MS - 1)) * SEG), iy = Math.round((1 - j / (MS - 1)) * SEG);
    const s = iy * N + ix, k = (j * MS + i) * 4;
    let r = enc(colors[s * 3]), g = enc(colors[s * 3 + 1]), b = enc(colors[s * 3 + 2]);
    if (H[s] < WORLD.waterY) { r = 22; g = 112 + Math.min(60, (WORLD.waterY - H[s]) * 3); b = 132; }
    img.data[k] = r; img.data[k + 1] = g; img.data[k + 2] = b; img.data[k + 3] = 255;
  }
  mctx.putImageData(img, 0, 0);
  return { group, update, heightTex, colorTex, minimapCanvas: mc };
}
