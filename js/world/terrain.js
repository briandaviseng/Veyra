import * as THREE from 'three';
import { WORLD, SITES, BIOMES, BIOME_SEEDS, riverX } from '../config.js';
import { makeNoise2D, fbm, ridged } from '../utils/noise.js';
import { clamp, lerp, smoothstep } from '../utils/math.js';
import { TEX } from '../utils/textures.js';
import { rockify } from './rock.js';

const n1 = makeNoise2D(WORLD.seed);
const n2 = makeNoise2D(WORLD.seed + 1);
const n3 = makeNoise2D(WORLD.seed + 2);
const n4 = makeNoise2D(WORLD.seed + 3);
const nw = makeNoise2D(WORLD.seed + 7);

const SEG = WORLD.fieldSeg, N = SEG + 1, STEP = WORLD.size / SEG;
let H = null, BA = null, BB = null, BT = null;

const LAKES = [
  { x: -1500, z: -2600, r: 420 }, { x: 1200, z: -3000, r: 380 },
  { x: -2600, z: 1200, r: 300 }, { x: 2400, z: 2200, r: 340 }
];

function rawWeights(x, z) {
  const wx = x + fbm(nw, x * 0.0006, z * 0.0006, 2) * 340;
  const wz = z + fbm(nw, z * 0.0006 + 40, x * 0.0006 - 17, 2) * 340;
  let d1 = 1e18, d2 = 1e18, i1 = 0, i2 = 0;
  for (let i = 0; i < BIOME_SEEDS.length; i++) {
    const s = BIOME_SEEDS[i];
    const dx = wx - s[0], dz = wz - s[1];
    const d = dx * dx + dz * dz;
    if (d < d1) { d2 = d1; i2 = i1; d1 = d; i1 = i; }
    else if (d < d2) { d2 = d; i2 = i; }
  }
  const edge = Math.sqrt(d2) - Math.sqrt(d1);
  return { a: BIOME_SEEDS[i1][2], b: BIOME_SEEDS[i2][2], t: 0.5 + smoothstep(0, 420, edge) * 0.5 };
}

function biomeHeight(id, x, z) {
  const B = BIOMES[id];
  let h = B.base + fbm(n1, x * 0.0011, z * 0.0011, 4) * B.amp;
  if (B.ridge) h += ridged(n3, x * 0.0016, z * 0.0016, 4) * B.ridge;
  if (B.terrace) {
    const s = B.terrace, q = Math.floor(h / s) * s;
    h = q + smoothstep(0.25, 0.75, (h - q) / s) * s;
  }
  return h;
}

// Stepped mesas with steep faces, plus canyon walls flanking stretches of river.
function cliffs(x, z, h) {
  if (h <= WORLD.waterY - 6) return 0;
  let keep = 1;
  for (const list of [SITES.trees, SITES.bases]) for (const s of list) keep = Math.min(keep, smoothstep(150, 300, Math.hypot(x - s.x, z - s.z)));
  const rd = Math.abs(x - riverX(z));
  const m = fbm(n4, x * 0.0021 + 31, z * 0.0021 - 12, 3);
  const mesa = smoothstep(0.04, 0.085, m) * 48 + smoothstep(0.2, 0.235, m) * 55 + smoothstep(0.34, 0.37, m) * 45;
  const gorge = smoothstep(95, 125, rd) * smoothstep(430, 260, rd) * smoothstep(-0.05, 0.1, fbm(n2, z * 0.0016, x * 0.0004, 2)) * 85;
  return Math.max(mesa * smoothstep(95, 135, rd), gorge * (0.75 + 0.35 * fbm(n3, x * 0.012, z * 0.012, 2))) * keep;
}

function rawHeight(x, z, w) {
  const r = Math.sqrt(x * x + z * z);
  let h = lerp(biomeHeight(w.b, x, z), biomeHeight(w.a, x, z), w.t);
  h += fbm(n2, x * 0.006, z * 0.006, 3) * 6;
  h += fbm(n3, x * 0.021, z * 0.021, 2) * 1.8;
  h += ridged(n3, x * 0.0012 + 9, z * 0.0012 - 4, 4) * 500 * smoothstep(WORLD.half * 0.62, WORLD.half * 0.97, r);
  h = lerp(h, -7, smoothstep(210, 32, Math.abs(x - riverX(z))));
  for (const L of LAKES) {
    const dl = Math.sqrt((x - L.x) ** 2 + (z - L.z) ** 2);
    h = lerp(h, -10, smoothstep(L.r, L.r * 0.35, dl));
  }
  if (h > WORLD.waterY) h = WORLD.waterY + (h - WORLD.waterY) * 1.6;
  h += cliffs(x, z, h);
  return Math.max(h, -14);
}

// Build the one authoritative field. Chunked so the loading bar keeps moving.
export async function buildHeightField(onProgress, yieldFrame) {
  H = new Float32Array(N * N);
  BA = new Uint8Array(N * N);
  BB = new Uint8Array(N * N);
  BT = new Float32Array(N * N);
  for (let iy = 0; iy < N; iy++) {
    const z = -WORLD.half + iy * STEP;
    const row = iy * N;
    for (let ix = 0; ix < N; ix++) {
      const x = -WORLD.half + ix * STEP;
      const w = rawWeights(x, z);
      const k = row + ix;
      BA[k] = w.a; BB[k] = w.b; BT[k] = w.t;
      H[k] = rawHeight(x, z, w);
    }
    if ((iy & 31) === 0) { onProgress(iy / N); await yieldFrame(); }
  }
  onProgress(1);
}

export function fieldReady() { return !!H; }

// EXACT match to the rendered mesh: PlaneGeometry splits each quad along
// a=(ix,iy) b=(ix,iy+1) c=(ix+1,iy+1) d=(ix+1,iy) into (a,b,d) and (b,c,d).
export function heightAt(x, z) {
  if (!H) return rawHeight(x, z, rawWeights(x, z));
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
  return Math.sqrt(dx * dx + dz * dz) / (2 * e);
}

function nodeOf(x, z) {
  const ix = clamp(Math.round((x + WORLD.half) / STEP), 0, SEG);
  const iz = clamp(Math.round((z + WORLD.half) / STEP), 0, SEG);
  return iz * N + ix;
}
export function biomeAt(x, z) { return H ? BA[nodeOf(x, z)] : rawWeights(x, z).a; }
export function biomeWeights(x, z) {
  if (!H) return rawWeights(x, z);
  const k = nodeOf(x, z);
  return { a: BA[k], b: BB[k], t: BT[k] };
}

// Grove field: tight, closed-canopy cores with rivers and gorges left open.
export function groveAt(x, z) {
  const g = fbm(n4, x * 0.00085, z * 0.00085, 3);
  const d = fbm(n4, x * 0.0055 + 13, z * 0.0055 - 7, 2) * 0.5 + 0.5;
  let v = smoothstep(-0.34, 0.06, g) * (0.72 + 0.28 * d);
  const rd = Math.abs(x - riverX(z));
  v *= smoothstep(55, 175, rd);
  v += smoothstep(330, 110, rd) * 0.3;
  return clamp(v, 0, 1);
}
export const forestMask = groveAt;

const C = {
  deep: new THREE.Color(0x0b3a3c), shallow: new THREE.Color(0x2fa89a),
  silt: new THREE.Color(0x4e5236), beach: new THREE.Color(0x9a8f62),
  snow: new THREE.Color(0xeef2f5), scorch: new THREE.Color(0x241d20),
  riverGrass: new THREE.Color(0x1d6b46), moss: new THREE.Color(0x2f6b34)
};
const GA = BIOMES.map(b => new THREE.Color(b.ga));
const GB = BIOMES.map(b => new THREE.Color(b.gb));
const RK = BIOMES.map(b => new THREE.Color(b.rock));
const tmpA = new THREE.Color(), tmpB = new THREE.Color();

export function biomeColor(h, slope, x, z, out) {
  const w = biomeWeights(x, z);
  const macro = fbm(n2, x * 0.0035, z * 0.0035, 3) * 0.5 + 0.5;
  const micro = fbm(n3, x * 0.035, z * 0.035, 2) * 0.5 + 0.5;
  const v = clamp(macro * 0.65 + micro * 0.35, 0, 1);
  tmpA.lerpColors(GA[w.a], GB[w.a], v);
  tmpB.lerpColors(GA[w.b], GB[w.b], v);
  out.lerpColors(tmpB, tmpA, w.t);

  if (slope < 0.35 && h > WORLD.waterY + 1) out.lerp(C.moss, smoothstep(0.35, 0.05, slope) * 0.22 * v);
  if (h < WORLD.waterY - 3) out.lerp(C.deep, 0.88);
  else if (h < WORLD.waterY) out.lerp(C.shallow, smoothstep(WORLD.waterY, WORLD.waterY - 3, h) * 0.65);
  else if (h < WORLD.waterY + 1.2) out.lerp(C.silt, smoothstep(WORLD.waterY + 1.2, WORLD.waterY, h) * 0.85);
  else if (h < WORLD.waterY + 3.4) out.lerp(C.beach, smoothstep(WORLD.waterY + 3.4, WORLD.waterY + 1.2, h) * 0.7);

  if (slope > 0.5) {
    tmpA.lerpColors(RK[w.a], RK[w.b], 1 - w.t);
    tmpA.multiplyScalar(0.85 + 0.15 * Math.sin(h * 0.42 + micro * 2));
    out.lerp(tmpA, smoothstep(0.5, 0.85, slope));
  }
  const snowLine = BIOMES[w.a].snow || 380;
  if (h > snowLine) out.lerp(C.snow, smoothstep(snowLine, snowLine + 90, h) * (0.7 + 0.3 * micro));

  const d = Math.abs(x - riverX(z));
  if (h > WORLD.waterY && h < 90) out.lerp(C.riverGrass, smoothstep(360, 90, d) * 0.32);
  for (const b of SITES.bases) {
    const db = Math.sqrt((x - b.x) ** 2 + (z - b.z) ** 2);
    if (db < 110) out.lerp(C.scorch, smoothstep(110, 40, db) * 0.9);
  }
  const j = (1 - 0.2 * smoothstep(0.25, 0.95, slope) - 0.06 * (1 - micro)) * (1 + fbm(n3, x * 0.05, z * 0.05, 1) * 0.06);
  out.r = clamp(out.r * j, 0, 1); out.g = clamp(out.g * j, 0, 1); out.b = clamp(out.b * j, 0, 1);
  return out;
}

export function buildTerrain(scene) {
  const geo = new THREE.PlaneGeometry(WORLD.size, WORLD.size, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const col = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const ix = i % N, iy = (i / N) | 0, k = iy * N + ix;
    const h = H[k];
    pos.setY(i, h);
    const hl = H[iy * N + Math.max(0, ix - 1)], hr = H[iy * N + Math.min(N - 1, ix + 1)];
    const hd = H[Math.max(0, iy - 1) * N + ix], hu = H[Math.min(N - 1, iy + 1) * N + ix];
    const slope = Math.sqrt((hr - hl) ** 2 + (hu - hd) ** 2) / (2 * STEP);
    biomeColor(h, slope, pos.getX(i), pos.getZ(i), col);
    colors[i * 3] = col.r; colors[i * 3 + 1] = col.g; colors[i * 3 + 2] = col.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const detail = TEX.detail.clone();
  detail.repeat.set(340, 340); detail.needsUpdate = true;
  const mesh = new THREE.Mesh(geo, rockify(new THREE.MeshStandardMaterial({ map: detail, vertexColors: true, roughness: 0.96, metalness: 0 })));
  mesh.receiveShadow = true;
  mesh.castShadow = false; // the field is dense enough that self-shadowing costs more than it reads
  scene.add(mesh);

  const HS = 128;
  const data = new Uint8Array(HS * HS * 4);
  for (let j = 0; j < HS; j++) for (let i = 0; i < HS; i++) {
    const x = -WORLD.half + (i / (HS - 1)) * WORLD.size;
    const z = -WORLD.half + (j / (HS - 1)) * WORLD.size;
    const v = clamp((heightAt(x, z) + 40) / 640, 0, 1) * 255;
    const k = (j * HS + i) * 4;
    data[k] = v; data[k + 1] = v; data[k + 2] = v; data[k + 3] = 255;
  }
  const heightTex = new THREE.DataTexture(data, HS, HS, THREE.RGBAFormat);
  heightTex.minFilter = heightTex.magFilter = THREE.LinearFilter;
  heightTex.needsUpdate = true;

  const MS = 384;
  const mc = document.createElement('canvas'); mc.width = mc.height = MS;
  const mctx = mc.getContext('2d');
  const img = mctx.createImageData(MS, MS);
  for (let j = 0; j < MS; j++) for (let i = 0; i < MS; i++) {
    const x = WORLD.half - (i / (MS - 1)) * WORLD.size;
    const z = WORLD.half - (j / (MS - 1)) * WORLD.size;
    const h = heightAt(x, z);
    biomeColor(h, 0.3, x, z, col);
    let r = col.r, g = col.g, b = col.b;
    if (h < WORLD.waterY) { r = 0.06; g = 0.4 + (WORLD.waterY - h) * 0.012; b = 0.48; }
    const k = (j * MS + i) * 4;
    img.data[k] = r * 255; img.data[k + 1] = g * 255; img.data[k + 2] = b * 255; img.data[k + 3] = 255;
  }
  mctx.putImageData(img, 0, 0);
  return { mesh, heightTex, minimapCanvas: mc };
}
