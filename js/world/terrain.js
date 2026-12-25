import * as THREE from 'three';
import { WORLD, SITES, riverX } from '../config.js';
import { makeNoise2D, fbm, ridged } from '../utils/noise.js';
import { clamp, lerp, smoothstep } from '../utils/math.js';
import { TEX } from '../utils/textures.js';

const n1 = makeNoise2D(WORLD.seed);
const n2 = makeNoise2D(WORLD.seed + 1);
const n3 = makeNoise2D(WORLD.seed + 2);
const n4 = makeNoise2D(WORLD.seed + 3);

const LAKES = [{ x: -700, z: 900, r: 220 }, { x: 800, z: -1100, r: 180 }];

export function heightAt(x, z) {
  const r = Math.sqrt(x * x + z * z);
  const m = smoothstep(1050, 1950, r);
  let h = 18 + fbm(n1, x * 0.0011, z * 0.0011, 4) * 38 + fbm(n2, x * 0.006, z * 0.006, 3) * 7;
  h += ridged(n3, x * 0.0016, z * 0.0016, 4) * 430 * m;
  const d = Math.abs(x - riverX(z));
  h = lerp(h, -7, smoothstep(150, 22, d));
  for (const L of LAKES) {
    const dl = Math.sqrt((x - L.x) ** 2 + (z - L.z) ** 2);
    h = lerp(h, -9, smoothstep(L.r, L.r * 0.35, dl));
  }
  return Math.max(h, -12);
}

export function slopeAt(x, z) {
  const e = 6;
  const dx = heightAt(x + e, z) - heightAt(x - e, z);
  const dz = heightAt(x, z + e) - heightAt(x, z - e);
  return Math.sqrt(dx * dx + dz * dz) / (2 * e);
}

export function forestMask(x, z) {
  const d = Math.abs(x - riverX(z));
  return fbm(n4, x * 0.002, z * 0.002, 3) + smoothstep(400, 60, d) * 0.5;
}

const C = {
  deep: new THREE.Color(0x0d3b46), shallow: new THREE.Color(0x1d6b6b),
  beach: new THREE.Color(0x6b6f4d), grassA: new THREE.Color(0x123f2f), grassB: new THREE.Color(0x1d5c3a),
  riverGrass: new THREE.Color(0x14584a), rockA: new THREE.Color(0x4a3d63), rockB: new THREE.Color(0x5d4d78),
  high: new THREE.Color(0x8f9bd4), scorch: new THREE.Color(0x241d20)
};
const tmp = new THREE.Color();

export function biomeColor(h, slope, x, z, out) {
  const v = fbm(n2, x * 0.01, z * 0.01, 2) * 0.5 + 0.5;
  if (h < WORLD.waterY - 3) out.copy(C.deep);
  else if (h < WORLD.waterY) out.lerpColors(C.deep, C.shallow, (h - (WORLD.waterY - 3)) / 3);
  else if (h < WORLD.waterY + 2.5) out.copy(C.beach);
  else if (slope > 0.55 || h > 170) {
    out.lerpColors(C.rockA, C.rockB, Math.sin(h * 0.15) * 0.5 + 0.5);
    if (h > 330) out.lerp(C.high, smoothstep(330, 430, h));
  } else {
    out.lerpColors(C.grassA, C.grassB, v);
    const d = Math.abs(x - riverX(z));
    out.lerp(C.riverGrass, smoothstep(320, 80, d) * 0.6);
  }
  for (const b of SITES.bases) {
    const db = Math.sqrt((x - b.x) ** 2 + (z - b.z) ** 2);
    if (db < 90) out.lerp(C.scorch, smoothstep(90, 30, db) * 0.9);
  }
  const j = 1 + (fbm(n3, x * 0.05, z * 0.05, 1)) * 0.07;
  out.r = clamp(out.r * j, 0, 1); out.g = clamp(out.g * j, 0, 1); out.b = clamp(out.b * j, 0, 1);
  return out;
}

export function buildTerrain(scene) {
  const seg = 192;
  const geo = new THREE.PlaneGeometry(WORLD.size, WORLD.size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = heightAt(x, z);
    pos.setY(i, h);
    biomeColor(h, slopeAt(x, z), x, z, tmp);
    colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const detail = TEX.detail.clone();
  detail.repeat.set(160, 160); detail.needsUpdate = true;
  const mat = new THREE.MeshStandardMaterial({ map: detail, vertexColors: true, roughness: 0.95, metalness: 0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true; mesh.castShadow = true;
  scene.add(mesh);

  // Height texture for the water shader (encoded RGBA8).
  const HS = 128;
  const data = new Uint8Array(HS * HS * 4);
  for (let j = 0; j < HS; j++) for (let i = 0; i < HS; i++) {
    const x = -WORLD.half + (i / (HS - 1)) * WORLD.size;
    const z = -WORLD.half + (j / (HS - 1)) * WORLD.size;
    const v = clamp((heightAt(x, z) + 40) / 540, 0, 1) * 255;
    const k = (j * HS + i) * 4;
    data[k] = v; data[k + 1] = v; data[k + 2] = v; data[k + 3] = 255;
  }
  const heightTex = new THREE.DataTexture(data, HS, HS, THREE.RGBAFormat);
  heightTex.minFilter = heightTex.magFilter = THREE.LinearFilter;
  heightTex.needsUpdate = true;

  // Baked minimap.
  const MS = 256;
  const mc = document.createElement('canvas'); mc.width = mc.height = MS;
  const mctx = mc.getContext('2d');
  const img = mctx.createImageData(MS, MS);
  for (let j = 0; j < MS; j++) for (let i = 0; i < MS; i++) {
    const x = -WORLD.half + (i / (MS - 1)) * WORLD.size;
    const z = WORLD.half - (j / (MS - 1)) * WORLD.size; // north (+z) at top
    const h = heightAt(x, z);
    biomeColor(h, 0.3, x, z, tmp);
    let r = tmp.r, g = tmp.g, b = tmp.b;
    if (h < WORLD.waterY) { r = 0.05; g = 0.28 + (WORLD.waterY - h) * 0.01; b = 0.38; }
    const k = (j * MS + i) * 4;
    img.data[k] = r * 255; img.data[k + 1] = g * 255; img.data[k + 2] = b * 255; img.data[k + 3] = 255;
  }
  mctx.putImageData(img, 0, 0);
  return { mesh, heightTex, minimapCanvas: mc };
}
