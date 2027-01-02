// The tablelands of Kinglor: sheer-sided plateaus with forest on top, the gorges
// the rivers cut between them, the lips the great falls pour from, and the
// sites of the great hometrees. Pure data and queries; cliffs.js draws it.
import { makeNoise2D, fbm } from '../utils/noise.js';
import { clamp, lerp, smoothstep } from '../utils/math.js';
import { WORLD, STRETCH, PLAN } from '../config.js';
import { plan as land } from './kinglor.js';
const { mapPoint, riverDist, cliffSide, boundaryZ, CLEARINGS, RING_PATH } = land;

const nA = makeNoise2D(WORLD.seed + 61);
const nB = makeNoise2D(WORLD.seed + 62);
const nC = makeNoise2D(WORLD.seed + 63);

const plan_FACE = 38;   // the rock face stands this far outside a tableland's edge
const RAMP = 16;          // half-width of the ground's step up beneath it

// The great hometrees: [map x, map y, height in metres, trunk radius]
const plan_GREAT_TREES = [
  [722, 622, 700, 58], [958, 655, 745, 62], [604, 728, 600, 50], [522, 702, 530, 44], [872, 748, 565, 46]
].map(([ix, iy, H, R], i) => { const [x, z] = mapPoint(ix, iy); return { x, z, H, R, seed: 40 + i }; });

// [map x, map y, rx, ry (map pixels), top (metres), tier]
const BLOBS = [
  [712, 668, 40, 26, 165, 0],   // Silk tableland, south of the lakes
  [846, 668, 62, 46, 185, 0],   // the great gorge, split by its river
  [704, 780, 56, 32, 170, 0],   // southern plateau
  [578, 676, 40, 34, 150, 0],   // over the western mounds
  [1006, 766, 30, 40, 150, 0],  // walls of the Waterway Valley
  [1100, 722, 34, 24, 165, 0],
  [846, 556, 52, 20, 370, 0],   // Stoneblade's table
  [432, 690, 36, 42, 190, 0],   // under the floating mountains
  [612, 652, 26, 20, 118, 0],
  [738, 632, 20, 16, 96, 0],
  // upper tiers
  [700, 672, 20, 13, 248, 1],
  [850, 704, 30, 17, 275, 1],
  [708, 786, 24, 15, 255, 1],
  [426, 698, 16, 20, 285, 1]
].map(([ix, iy, rx, ry, top, tier]) => {
  const [x, z] = mapPoint(ix, iy);
  return { x, z, rx: rx * 14.6, rz: ry * 18, top, tier };
});
const TIERS = 2;

function segDist(x, z, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const t = clamp(((x - ax) * dx + (z - az) * dz) / Math.max(1, dx * dx + dz * dz), 0, 1);
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}

// How far inside the tableland's edge (metres, negative outside), after all the things it must not cover.
function cut(x, z, d) {
  d = Math.min(d, riverDist(x, z) - 56, -cliffSide(x, z) - 520, Math.hypot(x - PLAN.spawn.x, z - PLAN.spawn.z) - 430);
  if (d < -90) return d;
  for (const c of CLEARINGS) d = Math.min(d, Math.hypot(x - c.x, z - c.z) - c.r * 1.25 - 46);
  for (const list of [PLAN.sites.trees, PLAN.sites.bases]) for (const s of list) d = Math.min(d, Math.hypot(x - s.x, z - s.z) - 240);
  for (const t of plan_GREAT_TREES) d = Math.min(d, Math.hypot(x - t.x, z - t.z) - t.R * 6);
  for (let i = 1; i < RING_PATH.length; i++) d = Math.min(d, segDist(x, z, ...RING_PATH[i - 1], ...RING_PATH[i]) - 140);
  return d;
}

// ---------- the field ----------
const CELL = 14;
let grid = null;

function build() {
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const b of BLOBS) {
    x0 = Math.min(x0, b.x - b.rx - 320); x1 = Math.max(x1, b.x + b.rx + 320);
    z0 = Math.min(z0, b.z - b.rz - 320); z1 = Math.max(z1, b.z + b.rz + 320);
  }
  const W = Math.ceil((x1 - x0) / CELL) + 1, H = Math.ceil((z1 - z0) / CELL) + 1;
  const D = [], T = [];
  for (let l = 0; l < TIERS; l++) { D.push(new Float32Array(W * H).fill(-600)); T.push(new Float32Array(W * H)); }
  for (const b of BLOBS) {
    const pad = 260;
    const i0 = Math.max(0, Math.floor((b.x - b.rx - pad - x0) / CELL)), i1 = Math.min(W - 1, Math.ceil((b.x + b.rx + pad - x0) / CELL));
    const j0 = Math.max(0, Math.floor((b.z - b.rz - pad - z0) / CELL)), j1 = Math.min(H - 1, Math.ceil((b.z + b.rz + pad - z0) / CELL));
    const d = D[b.tier], t = T[b.tier];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = x0 + i * CELL, z = z0 + j * CELL;
      // ragged, bayed outlines: a broad warp, then blocky buttresses
      const wx = x + fbm(nA, x * 0.0036, z * 0.0036, 3) * 170, wz = z + fbm(nA, z * 0.0036 + 17, x * 0.0036 - 5, 3) * 170;
      const q = Math.hypot((wx - b.x) / b.rx, (wz - b.z) / b.rz);
      let v = q < 0.02 ? Math.min(b.rx, b.rz) : Math.hypot(wx - b.x, wz - b.z) * (1 - q) / q;
      if (v < -200) continue;
      v += fbm(nB, x * 0.017, z * 0.017, 2) * 24;
      v = cut(x, z, v);
      const k = j * W + i;
      if (v > d[k]) { d[k] = v; t[k] = b.top; }
    }
    // heights carry a little way past the edge, so the foot of the face knows its lip
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * W + i; if (!t[k]) t[k] = b.top; }
  }
  grid = { x0, z0, W, H, D, T };
}

function sample(a, x, z, out) {
  const fx = (x - grid.x0) / CELL, fz = (z - grid.z0) / CELL;
  if (fx < 0 || fz < 0 || fx >= grid.W - 1 || fz >= grid.H - 1) return out;
  const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j, k = j * grid.W + i;
  return lerp(lerp(a[k], a[k + 1], tx), lerp(a[k + grid.W], a[k + grid.W + 1], tx), tz);
}
function plan_edgeDist(x, z, tier) { if (!grid) build(); return sample(grid.D[tier], x, z, -600); }
// the tops are not billiard tables
function plan_topAt(x, z, tier) {
  if (!grid) build();
  const i = clamp(Math.round((x - grid.x0) / CELL), 0, grid.W - 1), j = clamp(Math.round((z - grid.z0) / CELL), 0, grid.H - 1);
  const top = grid.T[tier][j * grid.W + i];
  return top ? top + fbm(nC, x * 0.0055, z * 0.0055, 3) * 16 : 0;
}

// Is this spot on a rock face or hard against one? Nothing should grow there.
function plan_nearWall(x, z, pad = 0) {
  for (let l = 0; l < TIERS; l++) {
    const d = plan_edgeDist(x, z, l);
    if (d > -plan_FACE - 14 - pad && d < 12 + pad * 0.4) return true;
  }
  return false;
}
const plan_onTable = (x, z) => plan_edgeDist(x, z, 0) > 0;

// ---------- the falls ----------
// [blob index, map x, map y it faces, width in metres]
const FALL_SPEC = [
  [0, 712, 620, 150],
  [1, 848, 640, 170], [1, 800, 648, 110],
  [2, 704, 735, 160],
  [3, 578, 620, 120],
  [4, 1060, 790, 130],
  [6, 840, 600, 90],
  [7, 480, 660, 110],
  [11, 850, 660, 90],
  [8, 600, 610, 100]
];
const FALLS = [];
// Broad cascades off the great northern cliff: [world x, width]
const plan_CASCADES = [[-4300, 160], [-1180, 230], [1000, 210], [2850, 170]].map(([x, width]) => {
  const z = boundaryZ(x);
  return { x, z, width, pool: { x, z: z - 150, r: width * 0.8 } };
});

let fallsReady = false;
function buildFalls() {
  if (fallsReady) return;
  fallsReady = true;
  if (!grid) build();
  for (const [bi, ix, iy, width] of FALL_SPEC) {
    const b = BLOBS[bi], [tx, tz] = mapPoint(ix, iy), l = Math.hypot(tx - b.x, tz - b.z) || 1;
    // try the asked-for heading first, then fan out until the face found is a long clean one
    for (const off of [0, 0.25, -0.25, 0.5, -0.5, 0.8, -0.8, 1.2, -1.2]) {
      const a = Math.atan2((tx - b.x) / l, (tz - b.z) / l) + off;
      const nx = Math.sin(a), nz = Math.cos(a);
      let s = -1;
      for (let r = 0; r < 2200; r += 6) if (plan_edgeDist(b.x + nx * r, b.z + nz * r, b.tier) < -plan_FACE) { if (r > 60) s = r; break; }
      if (s < 0) continue;
      const x = b.x + nx * s, z = b.z + nz * s;
      const ex = plan_edgeDist(x + 30, z, b.tier) - plan_edgeDist(x - 30, z, b.tier), ez = plan_edgeDist(x, z + 30, b.tier) - plan_edgeDist(x, z - 30, b.tier);
      const g = Math.hypot(ex, ez) || 1, fnx = -ex / g, fnz = -ez / g;
      if (fnx * nx + fnz * nz < 0.35) continue;
      if (FALLS.some(f => Math.hypot(f.x - x, f.z - z) < 320)) continue;
      const top = plan_topAt(x - fnx * (plan_FACE + 30), z - fnz * (plan_FACE + 30), b.tier);
      FALLS.push({ x, z, nx: fnx, nz: fnz, width, top, tier: b.tier, pool: { x: x + fnx * (width * 0.4 + 30), z: z + fnz * (width * 0.4 + 30), r: width * 0.75 } });
      break;
    }
  }
}
function plan_falls() { buildFalls(); return FALLS; }

// keep pillars, trunks and arches out of the falling water
function plan_inFall(x, z, pad = 0) {
  buildFalls();
  for (const f of FALLS) if (Math.hypot(x - f.pool.x, z - f.pool.z) < f.pool.r + pad) return true;
  for (const c of plan_CASCADES) if (Math.abs(x - c.x) < c.width * 0.6 + pad && z > c.pool.z - c.pool.r - pad && z < c.z + 160 + pad) return true;
  return false;
}

// ---------- shaping the ground ----------
function applyPlateaus(h, x, z) {
  buildFalls();
  for (let l = 0; l < TIERS; l++) {
    const d = plan_edgeDist(x, z, l);
    if (d > -RAMP) {
      const top = plan_topAt(x, z, l);
      if (top > h) h = lerp(h, top, smoothstep(-RAMP, RAMP, d));
    }
  }
  for (const f of FALLS) {
    const rx = x - f.x, rz = z - f.z;
    if (Math.abs(rx) > 420 || Math.abs(rz) > 420) continue;
    // plunge pool below
    const pd = Math.hypot(x - f.pool.x, z - f.pool.z);
    if (pd < f.pool.r && plan_edgeDist(x, z, f.tier) < -plan_FACE + 6 && (f.tier === 0 || plan_edgeDist(x, z, 0) < -plan_FACE) && h < 80) h = lerp(h, -7, smoothstep(f.pool.r, f.pool.r * 0.62, pd));
    // stream and spring on top
    const back = -(rx * f.nx + rz * f.nz), side = Math.abs(rx * f.nz - rz * f.nx);
    if (back > plan_FACE && back < plan_FACE + 260 && plan_edgeDist(x, z, f.tier) > 4) {
      const spring = Math.hypot(back - plan_FACE - 220, side);
      const k = Math.max(smoothstep(f.width * 0.55, f.width * 0.32, side), smoothstep(f.width * 0.85, f.width * 0.55, spring));
      if (k > 0) h = lerp(h, f.top - 7, k);
    }
  }
  return h;
}
// the lakes under the great cliff's cascades, cut after the cliff itself is raised
function cascadePools(h, x, z) {
  for (const c of plan_CASCADES) {
    const pd = Math.hypot(x - c.pool.x, (z - c.pool.z) * 1.25);
    if (pd < c.pool.r && h < 110) h = lerp(h, -7, smoothstep(c.pool.r, c.pool.r * 0.6, pd));
  }
  return h;
}

// ---------- the drawn map ----------
// The tablelands are authored in plan metres, like the rest of Kinglor; what
// follows is how the drawn world (STRETCH times wider) asks about them.
const S = STRETCH;
export const plan = { FACE: plan_FACE, edgeDist: plan_edgeDist, nearWall: plan_nearWall, applyPlateaus, cascadePools };
export { TIERS };
export const FACE = plan_FACE * S;
export const GREAT_TREES = plan_GREAT_TREES.map(t => ({ ...t, x: t.x * S, z: t.z * S }));
export const CASCADES = plan_CASCADES.map(c => ({ x: c.x * S, z: c.z * S, width: c.width * S, pool: { x: c.pool.x * S, z: c.pool.z * S, r: c.pool.r * S } }));
export const edgeDist = (x, z, tier) => plan_edgeDist(x / S, z / S, tier) * S;
export const topAt = (x, z, tier) => plan_topAt(x / S, z / S, tier);
// Is this spot on a rock face or hard against one? Nothing should grow there.
export const nearWall = (x, z, pad = 0) => plan_nearWall(x / S, z / S, pad / S);
export const inFall = (x, z, pad = 0) => plan_inFall(x / S, z / S, pad / S);
let drawnFalls = null;
export function falls() {
  if (!drawnFalls) drawnFalls = plan_falls().map(f => ({ ...f, x: f.x * S, z: f.z * S, width: f.width * S, pool: { x: f.pool.x * S, z: f.pool.z * S, r: f.pool.r * S } }));
  return drawnFalls;
}

// ---------- flight ----------
// Footing on a tableland, including the lip that overhangs its ground.
export function tableFloor(x, y, z) {
  let best = -1e9;
  for (let l = 0; l < TIERS; l++) {
    if (edgeDist(x, z, l) < -FACE) continue;
    const top = topAt(x, z, l);
    if (y > top - 5) best = Math.max(best, top);
  }
  return best;
}
// Push a flyer back out of a rock face. `most` caps the step so nothing teleports.
export function collideTables(pos, pad, most) {
  let hit = false;
  for (let l = 0; l < TIERS; l++) {
    const d = edgeDist(pos.x, pos.z, l);
    if (d <= -FACE - pad) continue;
    const top = topAt(pos.x, pos.z, l);
    if (pos.y > top - 5) continue;
    const ex = edgeDist(pos.x + 24, pos.z, l) - edgeDist(pos.x - 24, pos.z, l), ez = edgeDist(pos.x, pos.z + 24, l) - edgeDist(pos.x, pos.z - 24, l);
    const g = Math.hypot(ex, ez);
    if (g < 0.01) continue;
    const push = Math.min(most, d + FACE + pad);
    pos.x -= ex / g * push; pos.z -= ez / g * push;
    hit = true;
  }
  return hit;
}
