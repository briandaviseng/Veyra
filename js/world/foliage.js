// Shared foliage: one texture atlas, one material, and a tiny geometry builder.
// Every plant in the world draws with this program, so dense forest stays cheap.
import * as THREE from 'three';
import { mulberry32 } from '../utils/math.js';
import { WORLD, PASS2_TUNE, PASS3_TUNE } from '../config.js';
import { Wake, WAKE_N } from './wake.js';

export const FOL = {
  uTime: { value: 0 }, uNight: { value: 0 },
  uFill: { value: new THREE.Color(0.1, 0.12, 0.1) },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunCol: { value: new THREE.Color(1, 0.9, 0.7) },
  uTone: { value: new THREE.Vector3(1, 1, 1) },     // variation, sunlit warmth, height lift
  uBio: { value: 0 },                               // how awake the night glow is
  uLife: { value: new THREE.Vector2(1, 1) }         // gusts, breathing glow
};

// The glow wakes after the sun has begun to dim and is full before the darkest hour,
// so dusk hands over to night in stages.
let glowTier = 1, awake = 0;
export const bio = () => awake;
export function setBio(night) {
  const t = Math.max(0, Math.min(1, (night - 0.15) / 0.75));
  awake = t * t * (3 - 2 * t) * glowTier;
  FOL.uBio.value = awake * PASS3_TUNE.night.foliage;
}

// Geometry that carries a second layer of growth (see Geo.layer): quality decides how much shows.
const growable = new Set();
let growth = 1;
const applyGrowth = (g) => {
  const { base, full } = g.userData;
  g.setDrawRange(0, base + Math.floor((full - base) / 6 * growth) * 6);
};
export function setFoliageQuality(q) {
  const T = PASS2_TUNE.tier[q] || PASS2_TUNE.tier.high, F = PASS2_TUNE.foliage;
  FOL.uTone.value.set(F.variation, F.sunlit, F.height);
  growth = Math.max(0, Math.min(1, T.growth * F.density));
  const N = PASS3_TUNE.tier[q] || PASS3_TUNE.tier.high;
  glowTier = N.glow;
  FOL.uLife.value.set(PASS3_TUNE.life.sway * N.motion, PASS3_TUNE.life.pulse * N.motion);
  growable.forEach(applyGrowth);
}

const AS = 1024;
// Atlas cells in pixels. DataTexture rows start at v = 0, so no flipping.
export const CELL = {
  leaf:  [0, 0, 512, 512],
  frond: [512, 0, 512, 512],
  broad: [0, 512, 512, 512],
  solid: [512, 512, 512, 512]
};
const CUT = 0.42;
let atlas = null;

function paintAtlas() {
  const c = document.createElement('canvas'); c.width = c.height = AS;
  const x = c.getContext('2d', { willReadFrequently: true });
  const rng = mulberry32(2024);
  const tone = (v) => {
    const warm = (rng() - 0.5) * 2;
    return `rgb(${Math.min(255, v * (228 + warm * 26)) | 0},${Math.min(255, v * 250) | 0},${Math.min(255, v * (222 - warm * 30)) | 0})`;
  };
  const leaf = (px, py, len, wid, ang, v) => {
    x.save(); x.translate(px, py); x.rotate(ang);
    x.fillStyle = tone(v);
    x.beginPath(); x.moveTo(-len / 2, 0);
    x.quadraticCurveTo(0, -wid, len / 2, 0);
    x.quadraticCurveTo(0, wid, -len / 2, 0);
    x.fill();
    x.strokeStyle = tone(Math.min(1.1, v * 1.28)); x.lineWidth = 1.6;
    x.beginPath(); x.moveTo(-len * 0.45, 0); x.lineTo(len * 0.4, 0); x.stroke();
    x.restore();
  };
  // Small oval leaves on twigs.
  {
    const cx = 256, cy = 256;
    x.strokeStyle = 'rgb(120,104,86)'; x.lineWidth = 4;
    for (let i = 0; i < 11; i++) {
      const a = i / 11 * Math.PI * 2 + rng() * 0.4;
      x.beginPath(); x.moveTo(cx, cy);
      x.quadraticCurveTo(cx + Math.cos(a + 0.4) * 90, cy + Math.sin(a + 0.4) * 90, cx + Math.cos(a) * 205, cy + Math.sin(a) * 205);
      x.stroke();
    }
    for (let i = 0; i < 560; i++) {
      const a = rng() * Math.PI * 2, r = Math.pow(rng(), 0.55) * 225;
      leaf(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 34 + rng() * 14, 12 + rng() * 5, a + (rng() - 0.5) * 1.6, 0.48 + 0.52 * (i / 560) + (rng() - 0.5) * 0.1);
    }
  }
  // Feathery fronds.
  {
    const cx = 768, cy = 256;
    for (let f = 0; f < 13; f++) {
      const a = f / 13 * Math.PI * 2 + rng() * 0.3, len = 180 + rng() * 60, bend = (rng() - 0.5) * 0.9;
      const k = 0.55 + 0.45 * (f / 13);
      for (let t = 0.08; t < 1; t += 0.045) {
        const aa = a + bend * t * t, px = cx + Math.cos(aa) * len * t, py = cy + Math.sin(aa) * len * t;
        const ll = 46 * Math.sin(t * Math.PI * 0.9 + 0.2);
        for (const side of [-1, 1]) leaf(px + Math.cos(aa + side * 1.15) * ll * 0.5, py + Math.sin(aa + side * 1.15) * ll * 0.5, ll, 6, aa + side * 1.15, k * (0.85 + rng() * 0.25));
      }
      x.strokeStyle = tone(Math.min(1, k * 1.15)); x.lineWidth = 3;
      x.beginPath(); x.moveTo(cx, cy);
      x.quadraticCurveTo(cx + Math.cos(a) * len * 0.5, cy + Math.sin(a) * len * 0.5, cx + Math.cos(a + bend) * len, cy + Math.sin(a + bend) * len);
      x.stroke();
    }
  }
  // One broad veined leaf, stem at the bottom edge (v = 0 side).
  {
    const ox = 256, oy = 512;
    const g = x.createLinearGradient(0, oy, 0, oy + 500);
    g.addColorStop(0, 'rgb(150,170,140)'); g.addColorStop(1, 'rgb(238,252,226)');
    x.fillStyle = g;
    x.beginPath(); x.moveTo(ox, oy + 16);
    x.bezierCurveTo(ox + 250, oy + 60, ox + 235, oy + 340, ox, oy + 500);
    x.bezierCurveTo(ox - 235, oy + 340, ox - 250, oy + 60, ox, oy + 16);
    x.fill();
    x.strokeStyle = 'rgba(255,255,230,0.95)'; x.lineWidth = 9;
    x.beginPath(); x.moveTo(ox, oy + 4); x.lineTo(ox, oy + 470); x.stroke();
    for (let i = 1; i < 10; i++) {
      const y = oy + 30 + i * 42;
      x.lineWidth = 4; x.strokeStyle = 'rgba(255,255,230,0.75)';
      for (const s of [-1, 1]) { x.beginPath(); x.moveTo(ox, y); x.quadraticCurveTo(ox + s * 80, y + 14, ox + s * (170 - Math.abs(i - 4) * 16), y + 66); x.stroke(); }
    }
    for (let i = 0; i < 260; i++) {
      x.fillStyle = `rgba(90,120,90,${0.1 + rng() * 0.18})`;
      x.beginPath(); x.arc(ox + (rng() - 0.5) * 300, oy + 60 + rng() * 360, 2 + rng() * 6, 0, 7); x.fill();
    }
  }
  // Opaque bark grain, tinted per use by vertex colour.
  {
    x.fillStyle = 'rgb(208,208,204)'; x.fillRect(512, 512, 512, 512);
    for (let i = 0; i < 900; i++) {
      const v = 120 + rng() * 135 | 0;
      x.fillStyle = `rgba(${v},${v},${v - 10},0.55)`;
      x.fillRect(512 + rng() * 512, 512 + rng() * 512, 3 + rng() * 6, 14 + rng() * 70);
    }
  }
  return x.getImageData(0, 0, AS, AS).data;
}

// Box-filtered mips that keep each cell's leaf coverage, so canopies do not thin out with distance.
function buildMips(base) {
  const data = new Uint8Array(base.length);
  data.set(base);
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] < 8) { data[i] = 150; data[i + 1] = 165; data[i + 2] = 145; }
  const cut = CUT * 255;
  const coverage = (d, size, cell, scale) => {
    const f = size / AS;
    const x0 = Math.floor(cell[0] * f), y0 = Math.floor(cell[1] * f), w = Math.max(1, Math.floor(cell[2] * f));
    let n = 0;
    for (let y = y0; y < y0 + w; y++) for (let x = x0; x < x0 + w; x++) if (d[(y * size + x) * 4 + 3] * scale > cut) n++;
    return n / (w * w);
  };
  const cells = [CELL.leaf, CELL.frond, CELL.broad];
  const want = cells.map(c => coverage(data, AS, c, 1));
  const mips = [{ data, width: AS, height: AS }];
  let prev = data, ps = AS;
  while (ps > 1) {
    const s = ps >> 1, d = new Uint8Array(s * s * 4);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      let r = 0, g = 0, b = 0, a = 0, wsum = 0;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
        const k = ((y * 2 + j) * ps + x * 2 + i) * 4, w = prev[k + 3] + 1;
        r += prev[k] * w; g += prev[k + 1] * w; b += prev[k + 2] * w; a += prev[k + 3]; wsum += w;
      }
      const o = (y * s + x) * 4;
      d[o] = r / wsum; d[o + 1] = g / wsum; d[o + 2] = b / wsum; d[o + 3] = a / 4;
    }
    const out = new Uint8Array(d);
    if (s >= 8) cells.forEach((cell, ci) => {
      let lo = 0.5, hi = 4;
      for (let it = 0; it < 7; it++) { const mid = (lo + hi) / 2; if (coverage(d, s, cell, mid) < want[ci]) lo = mid; else hi = mid; }
      const f = s / AS, x0 = Math.floor(cell[0] * f), y0 = Math.floor(cell[1] * f), w = Math.floor(cell[2] * f);
      for (let y = y0; y < y0 + w; y++) for (let x = x0; x < x0 + w; x++) { const o = (y * s + x) * 4 + 3; out[o] = Math.min(255, d[o] * hi); }
    });
    mips.push({ data: out, width: s, height: s });
    prev = d; ps = s;
  }
  return mips;
}

export function foliageAtlas() {
  if (atlas) return atlas;
  const mips = buildMips(paintAtlas());
  atlas = new THREE.DataTexture(mips[0].data, AS, AS, THREE.RGBAFormat);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.mipmaps = mips;
  atlas.generateMipmaps = false;
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.magFilter = THREE.LinearFilter;
  atlas.anisotropy = 4;
  atlas.needsUpdate = true;
  return atlas;
}

let shared = null;
export function foliageMaterial() {
  if (shared) return shared;
  const mat = new THREE.MeshLambertMaterial({ map: foliageAtlas(), vertexColors: true, alphaTest: CUT, side: THREE.DoubleSide });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, FOL, { uWake: Wake.uWake, uWakeNight: Wake.uWakeNight });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aTint; attribute float aSway; attribute float aGlow;
        uniform float uTime, uBio; uniform vec2 uLife; uniform vec4 uWake[${WAKE_N}];
        varying float vGlow; varying float vWake;
        varying float vLeaf; varying vec3 vShade;`)
      .replace('#include <color_vertex>', `
        vColor = vec3(1.0) * color;
        #ifdef USE_INSTANCING_COLOR
          vColor *= mix(vec3(1.0), instanceColor, aTint);
        #endif
        vGlow = aGlow;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 io = vec3(0.0);
        vec4 wy = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          io = instanceMatrix[3].xyz;
          wy = instanceMatrix * wy;
        #endif
        // x: this plant's own cast, y: clumps within a crown, z: how high it stands
        vShade = vec3(fract(sin(dot(io.xz, vec2(12.9898, 78.233))) * 43758.5453) - 0.5,
          sin(position.x*0.23 + position.y*0.31 + io.x) * sin(position.z*0.27 - position.y*0.17 + io.z),
          smoothstep(8.0, 130.0, (modelMatrix * wy).y - ${WORLD.waterY.toFixed(1)}) - 0.4);
        vLeaf = aTint;
        // a slow gust rolls across the forest, so whole stands lean together
        float gust = 1.0 + uLife.x * 0.55 * sin(uTime*0.42 - dot(io.xz, vec2(0.0052, 0.0031)));
        float sw = sin(uTime*1.25 + io.x*0.047 + io.z*0.063 + position.y*0.21 + position.x*0.13) * aSway * gust;
        vGlow *= 1.0 + uLife.y * 0.3 * min(uBio, 1.0) * sin(uTime*0.8 + dot(io.xz, vec2(0.031, 0.047)) + position.y*0.12);
        transformed.x += sw; transformed.z += sw*0.6;
        float wsum = 0.0;
        for (int i = 0; i < ${WAKE_N}; i++) {
          vec4 w = uWake[i];
          wsum += smoothstep(78.0, 0.0, distance((modelMatrix * vec4(io, 1.0)).xyz, w.xyz)) * w.w;
        }
        vWake = min(wsum, 1.0);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uNight, uBio, uWakeNight; uniform vec3 uFill, uSunDir, uSunCol, uTone;
        varying float vGlow; varying float vWake;
        varying float vLeaf; varying vec3 vShade;`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          vec3 sv = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
          float back = pow(max(dot(normalize(-vViewPosition), sv), 0.0), 3.0);
          // leaves only: warm on the side the sun finds, cool in the shade, no two plants alike
          float lit = smoothstep(-0.2, 0.85, dot(normal, sv)) * (1.0 - uNight);
          vec3 tone = mix(vec3(1.0), mix(vec3(0.82, 0.93, 1.1), vec3(1.24, 1.12, 0.74), lit), uTone.y * (1.0 - uNight*0.7));
          tone *= 1.0 + uTone.x * (vShade.x * vec3(0.42, 0.08, -0.34) + vShade.y * vec3(0.16, 0.18, 0.07));
          tone *= 1.0 + uTone.z * vShade.z * 0.3;
          diffuseColor.rgb *= mix(vec3(1.0), max(tone, 0.0), vLeaf);
          totalEmissiveRadiance += diffuseColor.rgb * (uFill + uSunCol * back * 0.55 * (1.0 - uNight));
          totalEmissiveRadiance += diffuseColor.rgb * vGlow * (0.35 + uBio * 2.2);
          // after dark some clumps keep a soft light of their own, teal or violet
          float soft = smoothstep(0.12, 0.75, vShade.y + vShade.x * 0.7) * uBio * vLeaf;
          totalEmissiveRadiance += mix(vec3(0.0, 0.17, 0.2), vec3(0.17, 0.015, 0.3), step(0.2, vShade.x)) * soft * (1.0 - smoothstep(0.07, 0.3, diffuseColor.g));
          totalEmissiveRadiance += vec3(0.12, 0.75, 0.62) * vWake * uWakeNight * 0.3;
        }`);
  };
  mat.customProgramCacheKey = () => 'foliage3';
  shared = mat;
  return mat;
}

// ---------------------------------------------------------------- builder
const _n = new THREE.Vector3(), _t = new THREE.Vector3(), _b = new THREE.Vector3(), _u = new THREE.Vector3(0, 1, 0), _x = new THREE.Vector3(1, 0, 0);
export class Geo {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.tint = []; this.sway = []; this.glow = []; this.idx = []; }
  vert(p, n, u, v, col, tint, sway, glow) {
    this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.uv.push(u, v);
    this.c.push(col[0], col[1], col[2]); this.tint.push(tint); this.sway.push(sway); this.glow.push(glow);
    return this.p.length / 3 - 1;
  }
  // Cards added after this call are the second layer, drawn only as far as quality allows.
  layer() { this.from = this.idx.length; }
  // A textured card facing `face`, lit with `light`.
  card({ at, face, light = face, size, sizeY = size, roll = 0, cell = CELL.leaf, col = [1, 1, 1], tint = 1, sway = 0, glow = 0 }) {
    _n.set(face[0], face[1], face[2]).normalize();
    _t.crossVectors(Math.abs(_n.y) > 0.94 ? _x : _u, _n).normalize();
    _b.crossVectors(_n, _t);
    const cs = Math.cos(roll), sn = Math.sin(roll);
    const tx = _t.x * cs + _b.x * sn, ty = _t.y * cs + _b.y * sn, tz = _t.z * cs + _b.z * sn;
    const bx = _b.x * cs - _t.x * sn, by = _b.y * cs - _t.y * sn, bz = _b.z * cs - _t.z * sn;
    const l = Math.hypot(light[0], light[1], light[2]) || 1, ln = [light[0] / l, light[1] / l, light[2] / l];
    const [cx, cy, cw, ch] = cell;
    const u0 = (cx + 2) / AS, u1 = (cx + cw - 2) / AS, v0 = (cy + 2) / AS, v1 = (cy + ch - 2) / AS;
    const base = this.p.length / 3;
    for (const [a, b, u, v] of [[-1, -1, u0, v0], [1, -1, u1, v0], [1, 1, u1, v1], [-1, 1, u0, v1]]) {
      this.vert([at[0] + tx * a * size + bx * b * sizeY, at[1] + ty * a * size + by * b * sizeY, at[2] + tz * a * size + bz * b * sizeY], ln, u, v, col, tint, sway, glow);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  // A blade from `from` towards `to`, texture stem at the base.
  blade(from, to, halfW, { cell = CELL.broad, col = [1, 1, 1], tint = 1, sway = 0, glow = 0, droop = 0 } = {}) {
    const dx = to[0] - from[0], dz = to[2] - from[2], l = Math.hypot(dx, dz) || 1;
    const sx = -dz / l * halfW, sz = dx / l * halfW;
    const mid = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2 + droop, (from[2] + to[2]) / 2];
    const [cx, cy, cw, ch] = cell;
    const u0 = (cx + 2) / AS, u1 = (cx + cw - 2) / AS, v0 = (cy + 2) / AS, v1 = (cy + ch - 2) / AS;
    const n = [dx / l * 0.3, 0.95, dz / l * 0.3];
    const base = this.p.length / 3;
    [[from, v0, 0.35, 0], [mid, (v0 + v1) / 2, 1, sway * 0.5], [to, v1, 0.7, sway]].forEach(([p, v, w, s]) => {
      this.vert([p[0] - sx * w, p[1], p[2] - sz * w], n, u0, v, col, tint, s, glow);
      this.vert([p[0] + sx * w, p[1], p[2] + sz * w], n, u1, v, col, tint, s, glow);
    });
    for (let k = 0; k < 2; k++) { const i = base + k * 2; this.idx.push(i, i + 1, i + 3, i, i + 3, i + 2); }
  }
  // Tapered tube through points. Uses the opaque bark cell.
  tube(pts, radii, sides, col, { tint = 0, glow = 0, sway = 0 } = {}) {
    const [cx, cy, cw, ch] = CELL.solid;
    const base = this.p.length / 3;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      _n.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      _t.crossVectors(Math.abs(_n.y) > 0.94 ? _x : _u, _n).normalize();
      _b.crossVectors(_n, _t);
      const r = radii[i], tv = i / (pts.length - 1);
      for (let s = 0; s <= sides; s++) {
        const an = s / sides * Math.PI * 2, c = Math.cos(an), sn = Math.sin(an);
        const nx = _t.x * c + _b.x * sn, ny = _t.y * c + _b.y * sn, nz = _t.z * c + _b.z * sn;
        this.vert([pts[i][0] + nx * r, pts[i][1] + ny * r, pts[i][2] + nz * r], [nx, ny, nz],
          (cx + 4 + (s / sides) * (cw - 8)) / AS, (cy + 4 + tv * (ch - 8)) / AS, col, tint, sway * tv, glow);
      }
    }
    const w = sides + 1;
    for (let i = 0; i < pts.length - 1; i++) for (let s = 0; s < sides; s++) {
      const k = base + i * w + s;
      this.idx.push(k, k + 1, k + w, k + 1, k + w + 1, k + w);
    }
  }
  // Any indexed/non-indexed three geometry as a solid-coloured part.
  solid(geo, col, { tint = 0, glow = 0, sway = 0, shade = null } = {}) {
    const pos = geo.attributes.position, nor = geo.attributes.normal;
    const [cx, cy, cw, ch] = CELL.solid;
    const base = this.p.length / 3;
    for (let i = 0; i < pos.count; i++) {
      const k = shade ? shade(pos.getX(i), pos.getY(i), pos.getZ(i)) : 1;
      this.vert([pos.getX(i), pos.getY(i), pos.getZ(i)], [nor.getX(i), nor.getY(i), nor.getZ(i)],
        (cx + 8 + ((pos.getX(i) * 37 + pos.getZ(i) * 11) % 1 + 1) % 1 * (cw - 16)) / AS, (cy + 8 + ((pos.getY(i) * 0.13) % 1 + 1) % 1 * (ch - 16)) / AS,
        [col[0] * k, col[1] * k, col[2] * k], tint, sway, glow);
    }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) this.idx.push(base + geo.index.array[i]);
    else for (let i = 0; i < pos.count; i++) this.idx.push(base + i);
    geo.dispose();
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aTint', new THREE.Float32BufferAttribute(this.tint, 1));
    g.setAttribute('aSway', new THREE.Float32BufferAttribute(this.sway, 1));
    g.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.glow, 1));
    if (this.from !== undefined) {
      // shuffle the added cards so a partial draw thins every tree evenly
      const rng = mulberry32(this.idx.length);
      for (let i = (this.idx.length - this.from) / 6 - 1; i > 0; i--) {
        const a = this.from + i * 6, b = this.from + (rng() * (i + 1) | 0) * 6;
        for (let k = 0; k < 6; k++) { const t = this.idx[a + k]; this.idx[a + k] = this.idx[b + k]; this.idx[b + k] = t; }
      }
    }
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    if (this.from !== undefined) {
      g.userData = { base: this.from, full: this.idx.length };
      growable.add(g);
      applyGrowth(g);
    }
    return g;
  }
}

// Leaf cards over an ellipsoid crown: many small overlapping sprays, darker underneath.
export function crown(G, rng, { c, rx, ry, n, size, cell = CELL.leaf, sway = 0.25, under = 0.25, glowEvery = 0, shade = 1 }) {
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    let dy = 1 - t * (2 - under);
    const r = Math.sqrt(Math.max(0, 1 - dy * dy)), a = i * 2.39996 + rng() * 0.5;
    const d = [Math.cos(a) * r, dy, Math.sin(a) * r];
    const k = 0.72 + rng() * 0.34;
    const at = [c[0] + d[0] * rx * k, c[1] + d[1] * ry * k, c[2] + d[2] * rx * k];
    const face = [d[0] + (rng() - 0.5) * 0.9, d[1] * 0.6 + 0.55 + (rng() - 0.5) * 0.7, d[2] + (rng() - 0.5) * 0.9];
    const v = (0.5 + 0.5 * (d[1] * 0.5 + 0.5) + (rng() - 0.5) * 0.16) * shade;
    G.card({ at, face, light: [d[0], d[1] * 0.7 + 0.55, d[2]], size: size * (0.8 + rng() * 0.45), roll: rng() * 6.28, cell, col: [v, v, v], sway,
      glow: glowEvery && i % glowEvery === 3 ? 0.35 : 0 });
  }
}

// Hanging strand: a string of small leaf sprays, so it never looks stretched.
export function strand(G, at, len, w, { v = 0.8, glow = 0, sway = 0.6, cell = CELL.leaf } = {}) {
  const n = Math.max(2, Math.min(7, Math.round(len / (w * 1.9))));
  const step = len / n;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, a = i * 2.2 + at[0] * 0.7 + at[2] * 0.3;
    const nx = Math.cos(a), nz = Math.sin(a), k = v * (1.05 - t * 0.3);
    G.card({ at: [at[0] + nz * w * 0.18, at[1] - step * (i + 0.5), at[2] - nx * w * 0.18], face: [nx, 0.15, nz], light: [nx * 0.3, 1, nz * 0.3],
      size: w * (1.12 - t * 0.45), sizeY: step * 0.72, cell, col: [k, k, k], sway: sway * (0.35 + t), glow: i === n - 1 ? glow : 0 });
  }
}
