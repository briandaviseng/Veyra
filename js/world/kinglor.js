// Kinglor: the southern forest, laid out from a traced overhead map —
// braided rivers, the long northern cliff, rock-mound country, the open
// wounds left by mining, and the delta running out to sea.
import { makeNoise2D, fbm } from '../utils/noise.js';
import { clamp, lerp, smoothstep } from '../utils/math.js';
import { WORLD, STRETCH, riverX } from '../config.js';

const n1 = makeNoise2D(WORLD.seed + 21);
const n2 = makeNoise2D(WORLD.seed + 22);
const n3 = makeNoise2D(WORLD.seed + 23);
const nw = makeNoise2D(WORLD.seed + 24);

// Map pixels to world metres. North is +z, east is -x.
const plan_mapPoint = (ix, iy) => [(700 - ix) * 14.6, (465 - iy) * 18];

// [half width in metres, map points...]
const RIVERS = [
  [130, 634,590, 660,604], [105, 668,615, 694,620], [95, 650,575, 668,592],
  [170, 505,575, 540,566], [150, 570,560, 600,568], [140, 496,622, 520,630], [110, 535,610, 565,603],
  [190, 478,605, 500,600, 525,603, 550,598, 562,588],
  [55, 545,580, 560,582, 580,590, 597,592, 607,577, 622,570, 650,575],
  [42, 545,605, 600,600, 603,615, 610,625, 615,640, 625,650, 640,655, 660,652],
  [55, 452,598, 438,620, 433,640, 440,655, 455,665, 475,665, 490,668, 502,664],
  [50, 433,648, 420,655, 405,665, 395,675, 380,668, 365,672, 350,684],
  [36, 470,668, 468,685, 470,700, 466,715, 462,725, 450,735, 455,750, 470,762, 475,780, 490,790],
  [32, 468,718, 485,722, 500,733, 520,738, 535,740, 548,730, 565,722, 580,715, 590,700, 600,690, 610,680, 620,672, 635,668, 650,660, 660,652],
  [40, 590,712, 610,718, 620,730, 635,740, 650,745, 660,752, 668,740, 680,737],
  [70, 732,400, 732,430, 735,475, 742,495, 755,515, 765,530, 763,545, 765,560, 775,575, 780,580],
  [46, 780,578, 800,578, 815,575, 830,572, 840,580, 848,592, 860,600, 875,602, 890,603, 905,605, 920,600, 935,600, 950,608, 962,605, 970,598, 975,590],
  [40, 770,560, 755,553, 730,548, 715,545, 700,545, 690,548, 675,552, 660,562, 650,575],
  [54, 778,582, 760,592, 750,600, 752,610, 765,620, 775,635, 790,645, 805,648, 820,650, 835,652, 845,655, 850,668, 860,678, 870,680, 885,685, 890,695, 902,700, 920,705, 932,712],
  [36, 700,590, 695,605, 688,625, 684,645, 683,660, 680,675, 675,685, 668,695, 665,710, 668,725, 680,737],
  [30, 752,600, 735,590, 720,582, 710,585, 700,590, 705,578, 712,562, 716,548],
  [26, 800,648, 798,660, 795,670],
  [30, 850,600, 862,620, 860,635, 855,645, 845,655],
  [30, 890,603, 880,615, 885,625, 870,640, 862,652, 850,660],
  [34, 660,752, 665,740, 680,755, 695,762, 710,757, 725,748, 735,740, 750,735, 765,730, 775,740, 785,748, 790,760, 800,770],
  [30, 680,737, 700,728, 715,722, 728,724, 738,718, 755,730, 765,730],
  [30, 772,740, 778,730, 790,725, 805,722, 820,728, 835,735, 850,732, 865,735],
  [30, 865,735, 860,750, 862,765, 872,780, 885,785, 900,788, 915,782, 925,765, 935,760, 940,748, 932,712],
  [30, 975,600, 985,610, 990,620, 1000,622],
  [32, 1000,665, 1006,678, 1015,683, 1020,695, 1012,705, 1008,718, 1000,722],
  [28, 1025,648, 1028,662, 1035,670, 1030,680, 1018,684, 1015,683],
  [95, 932,712, 945,715, 960,718, 970,725, 982,728, 990,726, 1000,724, 1010,722, 1025,718, 1040,715, 1055,722, 1065,730, 1080,740, 1095,750, 1120,765],
  [42, 1040,715, 1052,700, 1048,688, 1042,675],
  [80, 985,728, 995,738, 1010,750, 1020,765, 1035,775, 1045,790, 1060,800, 1080,808, 1100,818],
  [70, 980,730, 985,750, 995,765, 1002,780, 1012,795, 1030,815, 1040,830, 1060,842, 1085,862],
  [75, 970,725, 968,745, 962,765, 965,785, 965,800, 968,815, 975,835, 990,845, 1005,858, 1025,882],
  [46, 940,715, 928,725, 920,740, 925,755, 918,770, 905,775, 895,790, 885,800, 870,806]
];

// Still water: broad lakes strung between the channels.
const LAKES = [
  [150, 742,646, 756,652], [170, 676,742, 692,748], [160, 884,716, 900,712], [140, 548,716, 560,722],
  [130, 640,704, 652,700], [150, 790,706, 802,702]
];

// Open-cast mine scars: [map x, map y, radius in map pixels]
const plan_CLEARINGS = [
  [462,620,28], [452,600,22], [488,745,30], [520,730,22], [508,772,30], [578,575,20], [612,578,22],
  [722,530,26], [790,515,42], [745,578,17], [822,600,18], [765,630,16], [915,582,18], [1008,628,32],
  [1032,712,24], [1052,778,32], [1038,825,20], [828,745,18], [800,635,14]
].map(([ix, iy, r]) => { const [x, z] = plan_mapPoint(ix, iy); return { x, z, r: r * 12 }; });

// Rock-mound country: [map x, map y, rx, ry, density]
const plan_KARST = [
  [565,690,58,70,1.0], [545,640,30,25,0.6], [655,775,70,28,0.7], [790,732,42,24,0.9], [600,845,120,30,0.8],
  [760,835,95,28,0.7], [900,730,32,22,0.5], [880,688,24,20,0.4], [385,725,40,55,0.9], [420,785,60,40,0.6],
  [675,548,28,22,0.5], [870,625,22,18,0.5], [955,650,20,40,0.35]
].map(([ix, iy, rx, ry, d]) => { const [x, z] = plan_mapPoint(ix, iy); return { x, z, rx: rx * 14.6, rz: ry * 18, d }; });

// The long northern cliff, west to east.
const EDGE = [[300,610], [380,592], [440,572], [500,548], [580,520], [650,505], [720,500], [760,486], [800,492], [840,522],
  [900,555], [950,572], [1000,598], [1040,645], [1062,692], [1110,722], [1200,752]].map(([a, b]) => plan_mapPoint(a, b)).reverse();
const COAST = [[870,990], [880,940], [900,900], [945,880], [990,868], [1055,832], [1062,792], [1092,752], [1200,748]].map(([a, b]) => plan_mapPoint(a, b)).reverse();

function along(line, x) {
  if (x <= line[0][0]) return line[0][1];
  for (let i = 1; i < line.length; i++) {
    if (x <= line[i][0]) {
      const a = line[i - 1], b = line[i];
      return lerp(a[1], b[1], (x - a[0]) / Math.max(1e-6, b[0] - a[0]));
    }
  }
  return line[line.length - 1][1];
}
const plan_boundaryZ = (x) => along(EDGE, x);

// Signed distance north of the cliff line, with its ragged edge.
function plan_cliffSide(x, z) {
  return z - plan_boundaryZ(x) + fbm(n2, x * 0.0031, z * 0.0031, 3) * 70;
}

// ---------- rivers ----------
const CELL = 500, REACH = 800;
const grid = new Map();
const key = (i, j) => i * 8192 + j;
const broad = (hw) => hw * 1.25 + 12;
for (const row of [...RIVERS, ...LAKES]) {
  const hw = broad(row[0]);
  for (let k = 1; k + 3 < row.length; k += 2) {
    const [ax, az] = plan_mapPoint(row[k], row[k + 1]), [bx, bz] = plan_mapPoint(row[k + 2], row[k + 3]);
    const seg = { ax, az, dx: bx - ax, dz: bz - az, hw, l2: Math.max(1, (bx - ax) ** 2 + (bz - az) ** 2) };
    const pad = hw + REACH;
    for (let i = Math.floor((Math.min(ax, bx) - pad) / CELL); i <= Math.floor((Math.max(ax, bx) + pad) / CELL); i++)
      for (let j = Math.floor((Math.min(az, bz) - pad) / CELL); j <= Math.floor((Math.max(az, bz) + pad) / CELL); j++) {
        const g = key(i, j);
        if (!grid.has(g)) grid.set(g, []);
        grid.get(g).push(seg);
      }
  }
}
// Short reaches of the narrower channels, with their direction: places to span with arches.
const plan_RIVER_SPANS = RIVERS.filter(r => r[0] < 65).flatMap(row => {
  const out = [];
  for (let k = 3; k + 3 < row.length; k += 4) {
    const [ax, az] = plan_mapPoint(row[k], row[k + 1]), [bx, bz] = plan_mapPoint(row[k + 2], row[k + 3]);
    const l = Math.hypot(bx - ax, bz - az) || 1;
    out.push({ x: (ax + bx) / 2, z: (az + bz) / 2, tx: (bx - ax) / l, tz: (bz - az) / l, hw: row[0] * 1.25 + 12 });
  }
  return out;
});

// Metres to the nearest channel edge: negative in the water, capped at REACH.
function plan_riverDist(x, z) {
  const px = x + fbm(nw, x * 0.0045, z * 0.0045, 2) * 55, pz = z + fbm(nw, z * 0.0045 + 9, x * 0.0045 - 4, 2) * 55;
  const list = grid.get(key(Math.floor(px / CELL), Math.floor(pz / CELL)));
  let best = REACH;
  if (list) for (const s of list) {
    const t = clamp(((px - s.ax) * s.dx + (pz - s.az) * s.dz) / s.l2, 0, 1);
    const d = Math.hypot(px - s.ax - s.dx * t, pz - s.az - s.dz * t) - s.hw;
    if (d < best) best = d;
  }
  return best;
}

function plan_clearingAt(x, z) {
  let k = 0;
  for (const c of plan_CLEARINGS) {
    const dx = x - c.x, dz = z - c.z;
    if (Math.abs(dx) > c.r * 1.6 || Math.abs(dz) > c.r * 1.6) continue;
    const d = Math.hypot(dx, dz) * (1 + fbm(n3, x * 0.008, z * 0.008, 2) * 0.45);
    k = Math.max(k, smoothstep(c.r * 1.18, c.r * 0.82, d));
  }
  return k;
}

// Mine floors are cut level, at the height of the ground they sit on.
function clearingBase(x, z) {
  let best = 1e9, pick = null;
  for (const c of plan_CLEARINGS) { const d = Math.hypot(x - c.x, z - c.z) / c.r; if (d < best) { best = d; pick = c; } }
  if (pick.base === null || pick.base === undefined) pick.base = reliefAt(pick.x, pick.z);
  return pick.base;
}

function plan_karstAt(x, z) {
  let k = 0;
  for (const e of plan_KARST) {
    const d = Math.hypot((x - e.x) / e.rx, (z - e.z) / e.rz);
    if (d < 1.25) k = Math.max(k, e.d * smoothstep(1.25, 0.55, d));
  }
  return k;
}

// How far into the western heights: 0 in the forest, 1 on the mountains.
const plan_westAt = (x, z) => smoothstep(5200, 6700, x + fbm(n2, x * 0.0006, z * 0.0006, 3) * 1500 + fbm(n1, x * 0.004, z * 0.004, 2) * 260);


// ---------- the lie of the land ----------
// Highest at Stoneblade Ridge, lowest in the Gossamer Lakes and Waterway Valley basins.
const poly = (pts) => pts.map(([a, b]) => plan_mapPoint(a, b));
const plan_RIDGES = [
  { pts: poly([[716,532], [748,544], [800,556], [845,562], [882,570], [925,588]]), h: 320, reach: 1050 },
  { pts: poly([[792,622], [842,628], [890,642], [918,662]]), h: 150, reach: 700 }
];
// [map x, map y, rx, ry, height]
const UPLANDS = [
  [468,748,100,75,105], [690,688,130,75,48], [885,800,115,58,75], [645,556,65,42,65], [1045,645,55,42,90], [600,790,120,50,60]
].map(([ix, iy, rx, ry, h]) => { const [x, z] = plan_mapPoint(ix, iy); return { x, z, rx: rx * 14.6, rz: ry * 18, h }; });
const plan_BASINS = [[545,586,135,68], [1062,790,160,95]].map(([ix, iy, rx, ry]) => { const [x, z] = plan_mapPoint(ix, iy); return { x, z, rx: rx * 14.6, rz: ry * 18 }; });
// Spinner's Circle: a ring of high ground round a hollow
const RING = (() => { const [x, z] = plan_mapPoint(958, 655); return { x, z, r: 640, w: 330, h: 105 }; })();

function lineDist(pts, x, z) {
  let best = 1e9;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], dx = pts[i][0] - ax, dz = pts[i][1] - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

// Metres of rise above the river flats, before the channels are cut into it.
export function reliefAt(x, z) {
  const wx = x + fbm(n3, x * 0.0016 + 3, z * 0.0016, 3) * 260, wz = z + fbm(n3, z * 0.0016 - 7, x * 0.0016, 3) * 260;
  let h = 0;
  for (const R of plan_RIDGES) {
    const d = lineDist(R.pts, wx, wz);
    if (d < R.reach) h = Math.max(h, R.h * Math.pow(smoothstep(R.reach, 60, d), 1.15) * (0.9 + fbm(n1, x * 0.0021 + 11, z * 0.0021, 3) * 0.4));
  }
  for (const u of UPLANDS) {
    const d = Math.hypot((wx - u.x) / u.rx, (wz - u.z) / u.rz);
    if (d < 1.35) h = Math.max(h, u.h * smoothstep(1.35, 0.25, d));
  }
  const rd = Math.abs(Math.hypot(wx - RING.x, wz - RING.z) - RING.r);
  if (rd < RING.w) h = Math.max(h, RING.h * smoothstep(RING.w, 40, rd));
  h += Math.max(0, fbm(n2, x * 0.0007 - 5, z * 0.0007 + 2, 3) + 0.22) * 55;
  let low = 0;
  for (const b of plan_BASINS) low = Math.max(low, smoothstep(1.55, 0.75, Math.hypot((wx - b.x) / b.rx, (wz - b.z) / b.rz)));
  // eases off under the great cliff, so the wall still reads behind it
  return h * (1 - low) * (1 - 0.45 * smoothstep(-700, -40, plan_cliffSide(x, z)));
}
plan_CLEARINGS.forEach(c => { c.base = null; });

// Ground of the southern forest, before the cliff is raised behind it.
function plan_kinglorHeight(x, z) {
  const r = plan_riverDist(x, z);
  let h = 15 + fbm(n1, x * 0.0011, z * 0.0011, 4) * 20 + fbm(n2, x * 0.0065, z * 0.0065, 2) * 3.4;
  const spur = 1 - Math.abs(fbm(n3, x * 0.0021, z * 0.0021, 3));
  h += smoothstep(0.76, 0.99, spur) * 26;
  h = Math.max(h, 8.4);
  const up = reliefAt(x, z);
  if (up > 0) {
    // uplands break into ledges and gullies as they climb
    const rough = smoothstep(30, 140, up);
    h += up + rough * (fbm(n3, x * 0.0052, z * 0.0052, 3) * 30 - Math.pow(1 - Math.abs(fbm(n1, x * 0.0034 + 7, z * 0.0034, 2)), 6) * 34);
    h = Math.max(h, 8.4);
  }
  const k = plan_karstAt(x, z);
  if (k > 0) h += k * (6 + 22 * Math.max(0, fbm(n3, x * 0.008, z * 0.008, 2) + 0.35));
  const c = plan_clearingAt(x, z);
  if (c > 0) h = lerp(h, 9.6 + clearingBase(x, z) + fbm(n2, x * 0.02, z * 0.02, 2) * 1.6, c);

  // the southern rim: broken rock country
  const rim = smoothstep(-6700, -7500, z) * smoothstep(-2600, -900, x);
  if (rim > 0) h += rim * smoothstep(40, 200, r) * (18 + Math.pow(1 - Math.abs(fbm(n1, x * 0.0028, z * 0.0028, 3)), 3) * 90);

  // the western mountains
  const wm = plan_westAt(x, z);
  if (wm > 0) {
    const v = 1 - Math.abs(fbm(n3, x * 0.0013, z * 0.0013, 3));
    h = lerp(h, Math.max(h, 130 + v * v * v * 190 + fbm(n1, x * 0.006, z * 0.006, 3) * 24), wm);
  }

  // water: low flat banks, shallow bed, islands where the channel runs wide
  // the higher the ground, the wider and deeper the valley the water has cut
  const valley = Math.min(430, 110 + up * 1.15);
  if (r < valley && (wm <= 0.5 || h < 140)) h = Math.min(h, lerp(6.5, h, smoothstep(6, valley, r)));
  if (r < 300 && h < 40) {
    const braid = smoothstep(0.075, 0.02, Math.abs(fbm(n2, x * 0.0022 + 5, z * 0.0022 - 3, 2))) * smoothstep(300, 80, r) * (1 - c);
    if (braid > 0) h = lerp(h, 2.6, braid);
  }
  h = lerp(h, -4.5, smoothstep(17, -13, r));
  if (r < -17) {
    const isl = fbm(n3, x * 0.0088, z * 0.0088, 2);
    if (isl > 0.08) h = lerp(h, 8.2 + smoothstep(0.14, 0.42, isl) * 4.5, smoothstep(0.08, 0.26, isl) * smoothstep(-17, -40, r));
  }

  // the delta runs out into open sea
  const wob = fbm(n1, x * 0.0016, z * 0.0016, 3) * 320;
  let sea = 0;
  if (x < COAST[COAST.length - 1][0] + 400) sea = smoothstep(-120, 260, along(COAST, x) - z + wob) * smoothstep(COAST[COAST.length - 1][0] + 400, COAST[COAST.length - 1][0] - 100, x);
  sea = Math.max(sea, smoothstep(-7900, -8250, z + wob));
  if (sea > 0) {
    const islet = smoothstep(0.34, 0.52, fbm(n2, x * 0.0075, z * 0.0075, 3)) * 17;
    h = lerp(h, -12 + islet, sea);
  }
  return h;
}

// Ring-trial course: from the take-off river north, through the gorge in the
// great cliff, and on up the northern river. (World x, z after the gorge.)
const plan_RING_PATH = [[766,556], [763,546], [765,532], [756,515], [744,500], [735,478], [732,450], [732,430]].map(([a, b]) => plan_mapPoint(a, b))
  .concat([1100, 1700, 2300, 2900, 3500].map(z => [riverX(z), z]));

// ---------- the drawn map ----------
// Everything above is authored in plan metres. The rest of the game sees that
// plan drawn STRETCH times wider: heights stay, distances grow.
const S = STRETCH;
export const plan = {
  riverDist: plan_riverDist, clearingAt: plan_clearingAt, karstAt: plan_karstAt, cliffSide: plan_cliffSide,
  westAt: plan_westAt, boundaryZ: plan_boundaryZ, kinglorHeight: plan_kinglorHeight, mapPoint: plan_mapPoint,
  CLEARINGS: plan_CLEARINGS, RING_PATH: plan_RING_PATH, BASINS: plan_BASINS
};
export const mapPoint = (ix, iy) => { const [x, z] = plan_mapPoint(ix, iy); return [x * S, z * S]; };
export const riverDist = (x, z) => plan_riverDist(x / S, z / S) * S;
export const clearingAt = (x, z) => plan_clearingAt(x / S, z / S);
export const cliffSide = (x, z) => plan_cliffSide(x / S, z / S) * S;
export const boundaryZ = (x) => plan_boundaryZ(x / S) * S;
export const RIVER_SPANS = plan_RIVER_SPANS.map(r => ({ ...r, x: r.x * S, z: r.z * S, hw: r.hw * S }));
export const KARST = plan_KARST.map(e => ({ ...e, x: e.x * S, z: e.z * S, rx: e.rx * S, rz: e.rz * S }));
export const RIDGES = plan_RIDGES.map(r => ({ ...r, pts: r.pts.map(([x, z]) => [x * S, z * S]), reach: r.reach * S }));
export const RING_PATH = plan_RING_PATH.map(([x, z]) => [x * S, z * S]);
