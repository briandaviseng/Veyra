import * as THREE from 'three';
import { WORLD, SITES, BIOMES, BIOME_SEEDS, riverX } from '../config.js';
import { makeNoise2D, fbm, ridged } from '../utils/noise.js';
import { clamp, lerp, smoothstep } from '../utils/math.js';
import { TEX } from '../utils/textures.js';

const n1 = makeNoise2D(WORLD.seed);
const n2 = makeNoise2D(WORLD.seed + 1);
const n3 = makeNoise2D(WORLD.seed + 2);
const n4 = makeNoise2D(WORLD.seed + 3);
const nw = makeNoise2D(WORLD.seed + 7);

const LAKES = [
  { x: -1500, z: -2600, r: 420 }, { x: 1200, z: -3000, r: 380 },
  { x: -2600, z: 1200, r: 300 }, { x: 2400, z: 2200, r: 340 }
];

// Domain-warped nearest-seed biome lookup with a soft blend to the runner-up.
export function biomeWeights(x, z) {
  const wx = x + fbm(nw, x * 0.0006, z * 0.0006, 2) * 300;
  const wz = z + fbm(nw, z * 0.0006 + 40, x * 0.0006 - 17, 2) * 300;
  let d1 = 1e18, d2 = 1e18, i1 = 0, i2 = 0;
  for (let i = 0; i < BIOME_SEEDS.length; i++) {
    const s = BIOME_SEEDS[i];
    const dx = wx - s[0], dz = wz - s[1];
    const d = dx * dx + dz * dz;
    if (d < d1) { d2 = d1; i2 = i1; d1 = d; i1 = i; }
    else if (d < d2) { d2 = d; i2 = i; }
  }
  const edge = Math.sqrt(d2) - Math.sqrt(d1);
  const t = smoothstep(0, 260, edge); // 0 at boundary → 0.5 mix, 1 deep inside
  return { a: BIOME_SEEDS[i1][2], b: BIOME_SEEDS[i2][2], t: 0.5 + t * 0.5 };
}
export function biomeAt(x, z) { return biomeWeights(x, z).a; }

function biomeHeight(id, x, z) {
  const B = BIOMES[id];
  let h = B.base + fbm(n1, x * 0.0011, z * 0.0011, 4) * B.amp;
  if (B.ridge) h += ridged(n3, x * 0.0016, z * 0.0016, 4) * B.ridge;
  if (B.terrace) {
    const step = B.terrace;
    const q = Math.floor(h / step) * step;
    h = q + smoothstep(0.25, 0.75, (h - q) / step) * step;
  }
  return h;
}

export function heightAt(x, z) {
  const r = Math.sqrt(x * x + z * z);
  const w = biomeWeights(x, z);
  let h = lerp(biomeHeight(w.b, x, z), biomeHeight(w.a, x, z), w.t);
  h += fbm(n2, x * 0.006, z * 0.006, 3) * 6;
  const rim = smoothstep(WORLD.half * 0.62, WORLD.half * 0.97, r);
  h += ridged(n3, x * 0.0012 + 9, z * 0.0012 - 4, 4) * 500 * rim;
  const d = Math.abs(x - riverX(z));
  h = lerp(h, -7, smoothstep(210, 32, d));
  for (const L of LAKES) {
    const dl = Math.sqrt((x - L.x) ** 2 + (z - L.z) ** 2);
    h = lerp(h, -10, smoothstep(L.r, L.r * 0.35, dl));
  }
  return Math.max(h, -14);
}

export function slopeAt(x, z) {
  const e = 8;
  const dx = heightAt(x + e, z) - heightAt(x - e, z);
  const dz = heightAt(x, z + e) - heightAt(x, z - e);
  return Math.sqrt(dx * dx + dz * dz) / (2 * e);
}

export function forestMask(x, z) {
  const d = Math.abs(x - riverX(z));
  return fbm(n4, x * 0.002, z * 0.002, 3) + smoothstep(500, 80, d) * 0.5;
}

const C = {
  deep: new THREE.Color(0x0e4a4a), shallow: new THREE.Color(0x2fa8b8),
  beach: new THREE.Color(0x9a8f62), snow: new THREE.Color(0xeef2f5),
  scorch: new THREE.Color(0x241d20), riverGrass: new THREE.Color(0x1d6b46)
};
const GA = BIOMES.map(b => new THREE.Color(b.ga));
const GB = BIOMES.map(b => new THREE.Color(b.gb));
const RK = BIOMES.map(b => new THREE.Color(b.rock));
const tmpA = new THREE.Color(), tmpB = new THREE.Color();

export function biomeColor(h, slope, x, z, out) {
  const w = biomeWeights(x, z);
  const v = fbm(n2, x * 0.01, z * 0.01, 2) * 0.5 + 0.5;
  tmpA.lerpColors(GA[w.a], GB[w.a], v);
  tmpB.lerpColors(GA[w.b], GB[w.b], v);
  out.lerpColors(tmpB, tmpA, w.t);
  if (h < WORLD.waterY - 3) out.lerp(C.deep, 0.85);
  else if (h < WORLD.waterY) out.lerp(C.shallow, smoothstep(WORLD.waterY, WORLD.waterY - 3, h) * 0.7);
  else if (h < WORLD.waterY + 3) out.lerp(C.beach, smoothstep(WORLD.waterY + 3, WORLD.waterY, h) * 0.8);
  if (slope > 0.55) {
    tmpA.lerpColors(RK[w.a], RK[w.b], 1 - w.t);
    out.lerp(tmpA, smoothstep(0.55, 0.85, slope));
  }
  const snowLine = BIOMES[w.a].snow || 380;
  if (h > snowLine) out.lerp(C.snow, smoothstep(snowLine, snowLine + 90, h));
  const d = Math.abs(x - riverX(z));
  if (h > WORLD.waterY && h < 90) out.lerp(C.riverGrass, smoothstep(360, 90, d) * 0.35);
  for (const b of SITES.bases) {
    const db = Math.sqrt((x - b.x) ** 2 + (z - b.z) ** 2);
    if (db < 110) out.lerp(C.scorch, smoothstep(110, 40, db) * 0.9);
  }
  const j = 1 + fbm(n3, x * 0.05, z * 0.05, 1) * 0.07;
  out.r = clamp(out.r * j, 0, 1); out.g = clamp(out.g * j, 0, 1); out.b = clamp(out.b * j, 0, 1);
  return out;
}

export function buildTerrain(scene) {
  const seg = 256, N = seg + 1, step = WORLD.size / seg;
  // Height grid first — colors reuse neighbor slopes instead of 4 extra samples.
  const grid = new Float32Array(N * N);
  for (let iy = 0; iy < N; iy++) for (let ix = 0; ix < N; ix++) {
    grid[iy * N + ix] = heightAt(-WORLD.half + ix * step, -WORLD.half + iy * step);
  }
  const geo = new THREE.PlaneGeometry(WORLD.size, WORLD.size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const col = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const ix = i % N, iy = (i / N) | 0;
    const h = grid[iy * N + ix];
    pos.setY(i, h);
    const hl = grid[iy * N + Math.max(0, ix - 1)], hr = grid[iy * N + Math.min(N - 1, ix + 1)];
    const hd = grid[Math.max(0, iy - 1) * N + ix], hu = grid[Math.min(N - 1, iy + 1) * N + ix];
    const slope = Math.sqrt((hr - hl) ** 2 + (hu - hd) ** 2) / (2 * step);
    biomeColor(h, slope, pos.getX(i), pos.getZ(i), col);
    colors[i * 3] = col.r; colors[i * 3 + 1] = col.g; colors[i * 3 + 2] = col.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const detail = TEX.detail.clone();
  detail.repeat.set(320, 320); detail.needsUpdate = true;
  const mat = new THREE.MeshStandardMaterial({ map: detail, vertexColors: true, roughness: 0.95, metalness: 0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true; mesh.castShadow = true;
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
    const x = -WORLD.half + (i / (MS - 1)) * WORLD.size;
    const z = WORLD.half - (j / (MS - 1)) * WORLD.size;
    const h = heightAt(x, z);
    biomeColor(h, 0.3, x, z, col);
    let r = col.r, g = col.g, b = col.b;
    if (h < WORLD.waterY) { r = 0.09; g = 0.45 + (WORLD.waterY - h) * 0.012; b = 0.55; }
    const k = (j * MS + i) * 4;
    img.data[k] = r * 255; img.data[k + 1] = g * 255; img.data[k + 2] = b * 255; img.data[k + 3] = 255;
  }
  mctx.putImageData(img, 0, 0);
  return { mesh, heightTex, minimapCanvas: mc };
}
