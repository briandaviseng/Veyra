// The Boundless Range: floating mountains hanging high over Shadow Wood.
// Four weathered shapes, instanced at every size from boulder to half a
// kilometre, grown over with trees and trailing vines.
import * as THREE from 'three';
import { WORLD, STRETCH, ISLANDS } from '../config.js';
import { heightAt } from './terrain.js';
import { mapPoint } from './kinglor.js';
import { foliageMaterial } from './foliage.js';
import { grainTexture } from './rock.js';
import { AIR } from './haze.js';
import { FALL, FALL_GLSL } from './water.js';
import { curtainGeo, gardenGeo, topTreeGeo } from './crags.js';
import { makeNoise2D, fbm } from '../utils/noise.js';
import { mulberry32, randRange, shuffle, clamp, lerp, smoothstep, TAU } from '../utils/math.js';

// radius up the height of each shape, in units of its own half-width
const SHAPES = [
  { H: 1.9, seed: 11, p: [[0, .08], [.08, .34], [.25, .60], [.45, .93], [.62, .84], [.8, 1], [.92, .94], [1, .66]] },   // massif
  { H: 3.0, seed: 23, p: [[0, .06], [.12, .34], [.3, .57], [.46, .45], [.63, .66], [.8, .58], [.93, .66], [1, .42]] },  // tower
  { H: 1.7, seed: 37, p: [[0, .04], [.2, .22], [.4, .45], [.62, .72], [.78, 1], [.9, .97], [1, .72]] },                 // hanging drop
  { H: 1.2, seed: 41, p: [[0, .12], [.1, .48], [.35, .84], [.6, 1], [.86, 1], [1, .8]] }                                // table
];

function curve(p, t) {
  for (let i = 1; i < p.length; i++) if (t <= p[i][0]) {
    const a = p[i - 1], b = p[i], f = (t - a[0]) / (b[0] - a[0]);
    return lerp(a[1], b[1], f * f * (3 - 2 * f) * 0.5 + f * 0.5);
  }
  return p[p.length - 1][1];
}

// ---------- the stone ----------
function massGeo(S, COLS, ROWS) {
  const noise = makeNoise2D(S.seed), H = S.H;
  const pos = [], cre = [], idx = [];
  const axis = (t) => [fbm(noise, t * 1.9, 3.3, 3) * 0.42, fbm(noise, t * 1.9, 9.9, 3) * 0.42];
  const vert = (a, t, q) => {                       // q shrinks a ring toward the middle (the caps)
    const c = Math.cos(a), s = Math.sin(a);
    const lobe = fbm(noise, c * 1.25 + t * 0.4, s * 1.25 + t * 1.3, 3) * 0.62;
    const crag = fbm(noise, c * 3.1 + 5, s * 3.1 + t * H * 1.9, 3) * 0.36;
    const crevice = Math.pow(1 - Math.abs(fbm(noise, c * 4.6 + 11, s * 4.6 + t * 0.7, 2)) * 1.6, 4) || 0;
    const band = t * H * 2.6 + fbm(noise, c * 1.7, s * 1.7 + t, 2) * 0.9;
    const ledge = (smoothstep(0, 0.3, band - Math.floor(band)) - 0.5) * 0.11;
    const k = Math.max(0.02, curve(S.p, t) * (1 + lobe + crag - Math.max(0, crevice) * 0.2 + ledge)) * q;
    let y = t * H + fbm(noise, c * 2.3 + 21, s * 2.3 + t * 2, 2) * 0.09 * H * smoothstep(0, 0.15, t);
    // the underside hangs in ragged teeth
    if (t < 0.24) y -= Math.pow(Math.max(0, fbm(noise, c * 4 + 31, s * 4 + 2, 2) + 0.12), 1.2) * 0.75 * (1 - t / 0.24) * q;
    const [ox, oz] = axis(t);
    pos.push(c * k + ox, y, s * k + oz);
    cre.push(clamp(crevice, 0, 1));
  };
  for (let j = 0; j <= ROWS; j++) for (let i = 0; i < COLS; i++) vert(i / COLS * TAU, j / ROWS, 1);
  // crown: a few closing rings, mounded and broken
  const CAP = Math.max(3, ROWS >> 3), base = ROWS;
  for (let r = 1; r < CAP; r++) for (let i = 0; i < COLS; i++) {
    const a = i / COLS * TAU, q = 1 - r / CAP;
    vert(a, 1, q);
    const n = pos.length - 3;
    pos[n + 1] += (1 - q * q) * 0.11 * H + fbm(noise, pos[n] * 3.1, pos[n + 2] * 3.1, 3) * 0.16;
  }
  const rows = base + CAP;
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < COLS; i++) {
    const a = j * COLS + i, b = j * COLS + (i + 1) % COLS, d = a + COLS, e = b + COLS;
    idx.push(a, d, b, b, d, e);
  }
  const top = pos.length / 3, [tx, tz] = axis(1);
  pos.push(tx, H * 1.12, tz); cre.push(0);
  for (let i = 0; i < COLS; i++) idx.push((rows - 1) * COLS + i, top, (rows - 1) * COLS + (i + 1) % COLS);
  const bot = pos.length / 3, [bx, bz] = axis(0);
  pos.push(bx, -0.22, bz); cre.push(0);
  for (let i = 0; i < COLS; i++) idx.push(i, (i + 1) % COLS, bot);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // weathered grey-tan stone, dark in the clefts and underneath, green where soil can sit
  const nor = g.attributes.normal, col = new Float32Array(pos.length);
  const pale = new THREE.Color(0.78, 0.72, 0.58), grey = new THREE.Color(0.43, 0.45, 0.44), warm = new THREE.Color(0.56, 0.42, 0.27), green = new THREE.Color(0.07, 0.18, 0.045);
  const c = new THREE.Color();
  for (let i = 0; i < pos.length / 3; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], ny = nor.getY(i);
    c.lerpColors(grey, pale, smoothstep(-0.25, 0.3, fbm(noise, y * 4.5 + x * 0.5, z * 0.7, 3)));
    c.lerp(warm, smoothstep(0.05, 0.4, fbm(noise, x * 1.6 + 40, z * 1.6 + y * 1.1, 3)) * 0.7);
    c.multiplyScalar((1 - cre[i] * 0.45) * (1 - 0.2 * smoothstep(0.0, -0.7, ny)) * (0.86 + 0.14 * smoothstep(0, 0.6 * H, y)));
    const soil = smoothstep(0.3, 0.68, ny + fbm(noise, x * 4 + 70, z * 4, 3) * 0.7);
    const creeper = smoothstep(0.2, 0.4, fbm(noise, x * 2.7 + y * 0.3, z * 2.7 + y * 0.7 + 15, 3)) * smoothstep(0.1, 0.7 * H, y) * 0.85;
    c.lerp(green, Math.max(soil, creeper));
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

function massMaterial() {
  const grain = grainTexture();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uGrain = { value: grain };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMassPos; varying vec3 vMassNor;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 mp = vec4(transformed, 1.0); vec3 mn = objectNormal;
        #ifdef USE_INSTANCING
          mp = instanceMatrix * mp; mn = mat3(instanceMatrix) * mn;
        #endif
        vMassPos = mp.xyz; vMassNor = normalize(mn);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vMassPos; varying vec3 vMassNor; uniform sampler2D uGrain;
        vec3 massGrain(vec3 p, vec3 w, float size){
          return texture2D(uGrain, p.zy / size).rgb * w.x + texture2D(uGrain, p.xz / size).rgb * w.y + texture2D(uGrain, p.xy / size).rgb * w.z;
        }
        float massBump = 0.0;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 n = normalize(vMassNor);
          vec3 w = pow(abs(n), vec3(4.0)); w /= w.x + w.y + w.z;
          vec3 big = massGrain(vMassPos, w, 190.0), mid = massGrain(vMassPos + 17.0, w, 52.0), fine = massGrain(vMassPos, w, 13.0);
          diffuseColor.rgb *= (0.55 + 0.82 * big.r) * (0.6 + 0.72 * mid.r) * (0.78 + 0.44 * fine.g);
          float green = smoothstep(0.5, 0.8, n.y + (mid.b - 0.5) * 0.9);
          green = max(green, smoothstep(0.72, 0.86, big.b + (fine.b - 0.5) * 0.45) * 0.85);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.115, 0.022) * (0.4 + 1.6 * fine.g), green);
          massBump = big.r * 6.0 + mid.r * 2.4 + fine.r * 0.5;
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
          vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1);
          normal = normalize(abs(det) * normal - sign(det) * (dFdx(massBump) * r1 + dFdy(massBump) * r2));
        }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * vec3(0.15, 0.17, 0.21);');
  };
  mat.customProgramCacheKey = () => 'mass';
  return mat;
}

// ---------- the true shape, for flying round and standing on ----------
const SEC = 24, SLICE = 72, GRID = 40;
function survey(geo, H) {
  const P = geo.attributes.position, N = geo.attributes.normal, idx = geo.index.array;
  const Y0 = -0.45, Y1 = H * 1.2;
  const prof = new Float32Array(SEC * SLICE);
  const top = new Float32Array(GRID * GRID).fill(-99);
  let maxR = 0;
  for (let i = 0; i < P.count; i++) maxR = Math.max(maxR, Math.hypot(P.getX(i), P.getZ(i)));
  const mark = (x, y, z) => {
    const s = ((Math.floor((Math.atan2(z, x) / TAU + 1) * SEC)) % SEC + SEC) % SEC;
    const l = clamp(Math.round((y - Y0) / (Y1 - Y0) * (SLICE - 1)), 0, SLICE - 1);
    const k = l * SEC + s;
    prof[k] = Math.max(prof[k], Math.hypot(x, z));
    const gx = Math.floor((x / maxR * 0.5 + 0.5) * (GRID - 1) + 0.5), gz = Math.floor((z / maxR * 0.5 + 0.5) * (GRID - 1) + 0.5);
    if (y > top[gz * GRID + gx]) top[gz * GRID + gx] = y;
  };
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    for (let u = 0; u <= 8; u++) for (let v = 0; u + v <= 8; v++) {
      const p = u / 8, q = v / 8, r = 1 - p - q;
      mark(P.getX(a) * r + P.getX(b) * p + P.getX(c) * q, P.getY(a) * r + P.getY(b) * p + P.getY(c) * q, P.getZ(a) * r + P.getZ(b) * p + P.getZ(c) * q);
    }
  }
  // standable ground only: the upper surface, not the flanks
  for (let i = 0; i < GRID * GRID; i++) if (top[i] < H * 0.72) top[i] = -99;
  // spots for growth, sorted by where they sit
  const crown = [], ledge = [], under = [];
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), ny = N.getY(i);
    if (y > H * 0.9 && ny > 0.5) crown.push([x, y, z]);
    else if (y > H * 0.2 && ny > 0.32) ledge.push([x, y, z]);
    if (ny < 0.12 && ny > -0.95 && (y < H * 0.45 || y > H * 0.86)) under.push([x, y, z, N.getX(i), N.getZ(i)]);
  }
  return { prof, top, maxR, Y0, Y1, crown, ledge, under };
}

// Keep a point out of a floating mountain. The way out is whichever is shorter:
// sideways off its flank, or back down from its underside.
// `most` caps how far one step may shove, so the flier slides off and never jumps.
export function collideMass(c, pos, pad, most = 1e9) {
  const ly = (pos.y - c.y) / c.R;
  if (ly < c.s.Y0 - pad / c.R || ly > c.s.Y1 + pad / c.R) return;
  const dx = pos.x - c.x, dz = pos.z - c.z, reach = c.s.maxR * c.R + pad;
  if (dx * dx + dz * dz > reach * reach) return;
  const s = c.s, cs = Math.cos(c.rot), sn = Math.sin(c.rot);
  const lx = (cs * dx - sn * dz) / c.R, lz = (sn * dx + cs * dz) / c.R;
  const top = topOf(s, lx, lz);
  if (top > -90) {
    const surf = c.y + top * c.R;
    if (pos.y >= surf - 5) { if (pos.y < surf + 2.4) pos.y = Math.min(surf + 2.4, pos.y + most); return; }
  }
  const sec = (Math.atan2(lz, lx) / TAU + 1) * SEC - 0.5;
  const s0 = Math.floor(sec) % SEC, s1 = (s0 + 1) % SEC, f = sec - Math.floor(sec);
  const ring = (l) => (s.prof[l * SEC + s0] * (1 - f) + s.prof[l * SEC + s1] * f) * c.R;
  const step = (s.Y1 - s.Y0) / (SLICE - 1);
  const radius = (u) => {                      // u counts slices up from the lowest
    const i = clamp(Math.floor(u), 0, SLICE - 2), g = clamp(u - i, 0, 1);
    return ring(i) * (1 - g) + ring(i + 1) * g;
  };
  const u = clamp((ly - s.Y0) / step, 0, SLICE - 1);
  const d = Math.hypot(dx, dz), here = radius(u);
  if (here <= 0 || d >= here + pad) return;
  const side = here + pad - d;
  // how far down until the rock no longer covers this spot
  let v = u;
  while (v > 0 && d < radius(v) + pad) v -= 0.25;
  const down = (u - v) * step * c.R;
  if (down < side && down < 30) { pos.y -= Math.min(down, most); return; }
  const k = d > 0.01 ? (d + Math.min(side, most)) / d : 0;
  if (k) { pos.x = c.x + dx * k; pos.z = c.z + dz * k; } else pos.x = c.x + Math.min(side, most);
}
function topOf(s, lx, lz) {
  const gx = Math.floor((lx / s.maxR * 0.5 + 0.5) * (GRID - 1) + 0.5), gz = Math.floor((lz / s.maxR * 0.5 + 0.5) * (GRID - 1) + 0.5);
  return gx < 0 || gz < 0 || gx >= GRID || gz >= GRID ? -99 : s.top[gz * GRID + gx];
}

// ---------- layout ----------
// [map x, map y, half-width, height of the underside, shape]
const GREAT = [
  [478, 690, 430, 540, 0], [405, 762, 320, 640, 1], [568, 735, 300, 470, 2],
  [432, 636, 240, 660, 2], [528, 786, 185, 860, 0], [368, 694, 230, 500, 3], [528, 650, 195, 960, 1],
  [458, 800, 170, 430, 2], [592, 684, 170, 690, 0], [328, 762, 150, 400, 1], [412, 592, 165, 560, 3],
  [498, 604, 140, 780, 0], [612, 786, 130, 520, 2], [346, 618, 120, 900, 1], [470, 728, 115, 270, 0],
  // a few stragglers leading in from the take-off and the lakes
  [640, 672, 100, 470, 0], [662, 632, 62, 620, 2], [604, 612, 85, 330, 3]
];
const CEIL = 1550;            // nothing's crown rises past this

// Where each floating mountain hangs: the same run of numbers every time.
function layout(rng) {
  const list = [];

  const add = (x, z, R, y, v) => {
    const S = SHAPES[v];
    const ground = Math.max(heightAt(x, z), WORLD.waterY);
    const floor = ground + 150 + R * 0.25;
    const base = Math.max(floor, Math.min(y, CEIL - S.H * R));
    const m = { x, z, y: base, R, v, rot: rng() * TAU, h: S.H * R };
    list.push(m);
    return m;
  };
  const clear = (x, z, R, y, H) => !list.some(o => Math.hypot(o.x - x, o.z - z) < (o.R + R) * 1.15 && y < o.y + o.h + 30 && y + H > o.y - 30);
  for (const [ix, iy, R, y, v] of GREAT) { const [x, z] = mapPoint(ix, iy); add(x, z, R, y, v); }
  const [cx, cz] = mapPoint(475, 705);        // Shadow Wood
  const scatter = (want, r0, r1) => {
    for (let made = 0, guard = 0; made < want && guard < want * 12; guard++) {
      const a = rng() * TAU, q = Math.pow(rng(), 0.8);
      const x = cx + Math.cos(a) * q * 3100 * STRETCH, z = cz + Math.sin(a) * q * 2400 * STRETCH;
      const R = lerp(r0, r1, rng() * rng()), v = rng() * 4 | 0;
      // a few hang just over the treetops; most ride far above them
      const h = rng(), y = h < 0.13 ? randRange(rng, 230, 340) : h < 0.72 ? randRange(rng, 430, 740) : randRange(rng, 740, 1150);
      if (!clear(x, z, R, y, SHAPES[v].H * R)) continue;
      add(x, z, R, y, v); made++;
    }
  };
  scatter(62, 40, 110);
  scatter(104, 11, 40);
  return list;
}

// The lowest floating rock over a spot, so nothing is grown up into it.
let hanging = null;
export function skyFloor(x, z, reach = 0) {
  if (!hanging) hanging = layout(mulberry32(60601)).map(m => ({ x: m.x, z: m.z, R: m.R, low: m.y - 40 }))
    .concat(ISLANDS.map(i => ({ x: i.x, z: i.z, R: i.r * 1.1, low: i.y - i.r * 2.2 })));
  let low = Infinity;
  for (const m of hanging) if (Math.hypot(m.x - x, m.z - z) < m.R + reach) low = Math.min(low, m.low);
  return low;
}

export function buildRange(scene) {
  const rng = mulberry32(60601);
  const group = new THREE.Group();
  scene.add(group);
  const list = layout(rng);

  // ---------- stone, instanced per shape and level of detail ----------
  const mat = massMaterial();
  const LOD = [[72, 60], [42, 34], [22, 18]];
  const geos = SHAPES.map(S => LOD.map(([c, r]) => massGeo(S, c, r)));
  const shapes = geos.map((g, v) => survey(g[0], SHAPES[v].H));
  const dummy = new THREE.Object3D();
  const meshes = geos.map((lods, v) => lods.map(g => {
    const n = list.filter(m => m.v === v).length;
    const m = new THREE.InstancedMesh(g, mat, Math.max(1, n));
    m.frustumCulled = false; m.count = 0; m.receiveShadow = true;
    group.add(m);
    return m;
  }));
  const colliders = list.map(m => ({ kind: 'mass', x: m.x, z: m.z, y: m.y, R: m.R, rot: m.rot, s: shapes[m.v] }));

  let detail = 1;
  const restack = (p) => {
    const counts = meshes.map(l => l.map(() => 0));
    for (const m of list) {
      const d = Math.hypot(m.x - p.x, m.z - p.z, (m.y + m.h * 0.5) - p.y) - m.R;
      let lod = d < 650 * detail ? 0 : d < 2600 * detail ? 1 : 2;
      if (lod === 0 && m.R < 30) lod = 1;
      if (lod === 1 && m.R < 30 && d > 1200) lod = 2;
      dummy.position.set(m.x, m.y, m.z); dummy.rotation.set(0, m.rot, 0); dummy.scale.setScalar(m.R); dummy.updateMatrix();
      meshes[m.v][lod].setMatrixAt(counts[m.v][lod]++, dummy.matrix);
    }
    meshes.forEach((l, v) => l.forEach((mesh, lod) => { mesh.count = counts[v][lod]; mesh.instanceMatrix.needsUpdate = true; }));
  };

  // ---------- broken rock drifting in their wake ----------
  const pebble = massGeo({ H: 1.3, seed: 77, p: [[0, .1], [.3, .8], [.65, 1], [1, .5]] }, 9, 6);
  const drift = [];
  for (const m of list) {
    if (m.R < 45) continue;
    const n = Math.round(m.R / 9);
    for (let i = 0; i < n; i++) {
      const a = rng() * TAU, r = m.R * randRange(rng, 0.95, 1.8);
      drift.push({ x: m.x + Math.cos(a) * r, z: m.z + Math.sin(a) * r, y: m.y + randRange(rng, -0.5 * m.R, m.h * 0.75), s: 2.5 + rng() * rng() * m.R * 0.085, rot: rng() * TAU });
    }
  }
  const rocks = new THREE.InstancedMesh(pebble, mat, drift.length);
  drift.forEach((r, i) => {
    dummy.position.set(r.x, r.y, r.z); dummy.rotation.set(randRange(rng, -0.4, 0.4), r.rot, randRange(rng, -0.4, 0.4)); dummy.scale.setScalar(r.s); dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
  });
  rocks.frustumCulled = false;
  group.add(rocks);

  // ---------- growth, batched by district ----------
  const CELLSIZE = 1500;
  const cells = new Map();
  const cellOf = (m) => {
    const k = Math.floor(m.x / CELLSIZE) + ',' + Math.floor(m.z / CELLSIZE);
    if (!cells.has(k)) cells.set(k, { tree: [], garden: [], curtain: [], clump: [], near: [], far: [], x: 0, z: 0, n: 0 });
    const c = cells.get(k);
    c.x += m.x; c.z += m.z; c.n++;
    return c;
  };
  const greens = [0x4fc96a, 0x37b078, 0x76cc58, 0x2fa080, 0x94c84c].map(h => new THREE.Color(h));
  const tint = () => greens[rng() * greens.length | 0];
  const at = (m, p, out = 1) => {
    const cs = Math.cos(m.rot), sn = Math.sin(m.rot);
    return { x: m.x + (cs * p[0] * out + sn * p[2] * out) * m.R, y: m.y + p[1] * m.R, z: m.z + (-sn * p[0] * out + cs * p[2] * out) * m.R };
  };
  const pick = (a) => a[rng() * a.length | 0];
  for (const m of list) {
    const s = shapes[m.v], c = cellOf(m), small = Math.min(1, m.R / 55);
    const trees = Math.round(clamp(m.R / 5.5, 1, 52)), gardens = Math.round(clamp(m.R / 2.6, 4, 110)), vines = Math.round(clamp(m.R / 3, 5, 100));
    for (let i = 0; i < trees; i++) {
      const spot = rng() < 0.72 || !s.ledge.length ? pick(s.crown) : pick(s.ledge);
      const k = randRange(rng, 0.6, 1.7) * Math.max(0.3, small) * (m.R > 120 ? 1.35 : 1);
      c.tree.push({ ...at(m, spot, 0.96), sx: k, sy: k, yaw: rng() * TAU, c: tint() });
    }
    for (let i = 0; i < gardens; i++) {
      const spot = i % 2 && s.ledge.length ? pick(s.ledge) : pick(s.crown);
      const k = randRange(rng, 0.7, 2.1) * Math.max(0.35, small);
      c.garden.push({ ...at(m, spot), sx: k, sy: k, yaw: rng() * TAU, c: tint() });
    }
    for (let i = 0; i < vines; i++) {
      const spot = pick(s.under);
      const w = randRange(rng, 0.9, 2.4) * Math.max(0.45, small);
      const face = Math.atan2(spot[3], spot[4]) + m.rot;
      c.curtain.push({ ...at(m, spot, 1.03), sx: w, sy: w * randRange(rng, 1, 2.8), yaw: face, c: tint() });
    }
    // simple green masses that stand in for all of that from far off
    const clumps = Math.round(clamp(m.R / 7, 2, 40));
    for (let i = 0; i < clumps; i++) {
      const spot = rng() < 0.7 || !s.ledge.length ? pick(s.crown) : pick(s.ledge);
      const k = m.R * randRange(rng, 0.07, 0.15);
      const p = at(m, spot, 0.95);
      c.clump.push({ x: p.x, y: p.y + k * 0.35, z: p.z, sx: k, sy: k * 0.7, yaw: rng() * TAU, c: tint() });
    }
  }
  const leafMat = foliageMaterial();
  const plants = { tree: topTreeGeo(), garden: gardenGeo(271), curtain: curtainGeo(272) };
  const clumpGeo = new THREE.IcosahedronGeometry(1, 1);
  {
    const P = clumpGeo.attributes.position, jit = new Map();
    for (let i = 0; i < P.count; i++) {
      const k = `${P.getX(i).toFixed(2)},${P.getY(i).toFixed(2)},${P.getZ(i).toFixed(2)}`;
      if (!jit.has(k)) jit.set(k, randRange(rng, 0.7, 1.3));
      const j = jit.get(k);
      P.setXYZ(i, P.getX(i) * j, P.getY(i) * j, P.getZ(i) * j);
    }
    clumpGeo.computeVertexNormals();
  }
  const clumpMat = new THREE.MeshLambertMaterial({ color: 0x5c8c62, emissive: 0x04100a });
  const col = new THREE.Color();
  for (const c of cells.values()) {
    c.x /= c.n; c.z /= c.n;
    const batch = (items, geo, m, into) => {
      if (!items.length) return;
      shuffle(items, rng);
      const inst = new THREE.InstancedMesh(geo, m, items.length);
      items.forEach((it, i) => {
        dummy.position.set(it.x, it.y, it.z); dummy.rotation.set(0, it.yaw, 0); dummy.scale.set(it.sx, it.sy, it.sx); dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        inst.setColorAt(i, col.copy(it.c));
      });
      inst.computeBoundingSphere();
      inst.boundingSphere.radius += 90;
      inst.userData.all = items.length;
      group.add(inst); into.push(inst);
    };
    for (const kind in plants) batch(c[kind], plants[kind], leafMat, c.near);
    batch(c.clump, clumpGeo, clumpMat, c.far);
  }

  // ---------- roots and lianas ----------
  const vineMat = new THREE.MeshLambertMaterial({ color: 0x4c5a34, emissive: 0x070d05 });
  const tube = (a, b, sag, r) => {
    const mid = a.clone().lerp(b, 0.5); mid.y -= sag;
    const g = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), 16, r, 5, false);
    g.computeBoundingSphere();
    group.add(new THREE.Mesh(g, vineMat));
  };
  const V = (p) => new THREE.Vector3(p.x, p.y, p.z);
  for (const m of list.filter(m => m.R >= 100)) {
    for (let i = 0; i < 4; i++) {
      const spot = pick(shapes[m.v].under.filter(p => p[1] < SHAPES[m.v].H * 0.45));
      const a = V(at(m, spot, 0.9));
      tube(a, new THREE.Vector3(a.x + randRange(rng, -30, 30), a.y - randRange(rng, 0.3, 0.9) * m.R, a.z + randRange(rng, -30, 30)), 8, 1.1 + m.R / 190);
    }
  }
  let links = 0;
  for (let i = 0; i < list.length && links < 14; i++) for (let j = i + 1; j < list.length && links < 14; j++) {
    const A = list[i], B = list[j], d = Math.hypot(A.x - B.x, A.z - B.z);
    if (A.R < 85 || B.R < 30 || d > 800 || d < A.R + B.R + 60) continue;
    const toward = (m, o) => new THREE.Vector3(m.x + (o.x - m.x) / d * m.R * 0.55, m.y + m.h * 0.55, m.z + (o.z - m.z) / d * m.R * 0.55);
    tube(toward(A, B), toward(B, A), d * 0.22, 2.2);
    links++;
  }

  // ---------- water spilling off the great ones ----------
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
        float edge = smoothstep(0.0, 0.35, vUv.x) * smoothstep(1.0, 0.65, vUv.x);
        float streaks = 0.6 + 0.4*sin(vUv.x*31.0 + sin(vUv.y*30.0 + uTime*3.0)*1.7);
        float flow = 0.75 + 0.25*sin(vUv.y*90.0 + uTime*7.0 + vUv.x*9.0);
        float fade = smoothstep(0.0, 0.45, vUv.y) * smoothstep(1.0, 0.97, vUv.y);
        float foam = clamp(flow*streaks - 0.35 + (1.0 - vUv.y)*0.7, 0.0, 1.0);
        vec3 col = mix(vec3(0.3, 0.6, 0.62), vec3(0.9, 0.96, 0.97), foam);
        gl_FragColor = vec4(fallLit(col, foam), min(1.0, edge*streaks*fade*0.75*uFallTune.x));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  });
  list.slice(0, GREAT.length).filter((m, i) => m.R >= 110 && i % 2 === 0).forEach((m) => {
    const lip = pick(shapes[m.v].under.filter(p => p[1] > SHAPES[m.v].H * 0.86));
    if (!lip) return;
    const p = at(m, lip, 1.06), foot = Math.max(heightAt(p.x, p.z), WORLD.waterY);
    const w = m.R * 0.07, h = p.y - foot - 20;
    for (const turn of [0, Math.PI / 2]) {
      const g = new THREE.PlaneGeometry(w * 2, h, 1, 1);
      g.computeBoundingSphere();
      const f = new THREE.Mesh(g, fallMat);
      f.position.set(p.x, p.y - h / 2, p.z); f.rotation.y = turn;
      group.add(f);
    }
  });

  let tick = 0, see = 1800;
  return {
    group, colliders, list,
    setQuality(q) {
      see = { low: 1000, medium: 1600, high: 2800, ultra: 4200 }[q] || 1600;
      detail = q === 'low' ? 0.55 : q === 'medium' ? 0.8 : 1.25;
      const share = { low: 0.35, medium: 0.55, high: 0.9, ultra: 1 }[q] || 0.55;
      for (const c of cells.values()) for (const m of c.near) m.count = Math.round(m.userData.all * share);
      tick = 0;
    },
    // highest footing under this point, if it is over one of the mountains and above it
    floorAt(pos) {
      let best = -1e9;
      for (const c of colliders) {
        const dx = pos.x - c.x, dz = pos.z - c.z;
        if (Math.abs(dx) > c.s.maxR * c.R || Math.abs(dz) > c.s.maxR * c.R) continue;
        const cs = Math.cos(c.rot), sn = Math.sin(c.rot);
        const top = topOf(c.s, (cs * dx - sn * dz) / c.R, (sn * dx + cs * dz) / c.R);
        if (top < -90) continue;
        const y = c.y + top * c.R;
        if (pos.y >= y - 5) best = Math.max(best, y);
      }
      return best;
    },
    update(t, pos) {
      uTime.value = t;
      if (tick++ % 10) return;
      restack(pos);
      for (const c of cells.values()) {
        const near = Math.hypot(c.x - pos.x, c.z - pos.z) < see;
        for (const m of c.near) m.visible = near;
        for (const m of c.far) m.visible = !near;
      }
    }
  };
}
