// Draws the tablelands: blocky layered rock faces hung with growth, and the
// broad falls that pour off them and off the great northern cliff.
import * as THREE from 'three';
import { WORLD, STRETCH as S, PASS2_TUNE, PASS4_TUNE } from '../config.js';
import { heightAt } from './terrain.js';
import { boundaryZ } from './kinglor.js';
import { FACE, TIERS, edgeDist, topAt, falls, CASCADES } from './plateau.js';
import { AIR, AIR_GLSL } from './haze.js';
import { FALL, FALL_GLSL, sprayMat } from './water.js';
import { rockify } from './rock.js';
import { foliageMaterial } from './foliage.js';
import { curtainGeo, gardenGeo, topTreeGeo, tiered, thin, FINE_REACH } from './crags.js';
import { TEX } from '../utils/textures.js';
import { makeNoise2D, fbm } from '../utils/noise.js';
import { mulberry32, randRange, shuffle, clamp, lerp, smoothstep, TAU } from '../utils/math.js';

const REGION = 1400, SEE = 2500, STEP = 16;
const hash = (a, b) => { let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// outward direction of the face through this point
function outward(x, z, tier) {
  const ex = edgeDist(x + 22, z, tier) - edgeDist(x - 22, z, tier), ez = edgeDist(x, z + 22, tier) - edgeDist(x, z - 22, tier);
  const g = Math.hypot(ex, ez) || 1;
  return [-ex / g, -ez / g];
}

// Trace the foot line of every face: marching squares on the edge field.
function loops(tier, bounds) {
  const C = 14, { x0, x1, z0, z1 } = bounds;
  const W = Math.ceil((x1 - x0) / C) + 1, H = Math.ceil((z1 - z0) / C) + 1;
  const v = new Float32Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) v[j * W + i] = edgeDist(x0 + i * C, z0 + j * C, tier) + FACE;
  const pts = new Map(), links = new Map();
  const edge = (a, b, ax, az, bx, bz) => {
    const key = a * 1000003 + b;
    if (!pts.has(key)) { const t = v[a] / (v[a] - v[b]); pts.set(key, [ax + (bx - ax) * t, az + (bz - az) * t]); }
    return key;
  };
  const join = (a, b) => { if (!links.has(a)) links.set(a, []); if (!links.has(b)) links.set(b, []); links.get(a).push(b); links.get(b).push(a); };
  for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
    const a = j * W + i, b = a + 1, c = a + W + 1, d = a + W;
    const code = (v[a] > 0 ? 1 : 0) | (v[b] > 0 ? 2 : 0) | (v[c] > 0 ? 4 : 0) | (v[d] > 0 ? 8 : 0);
    if (code === 0 || code === 15) continue;
    const x = x0 + i * C, z = z0 + j * C;
    const S = () => edge(a, b, x, z, x + C, z), E = () => edge(b, c, x + C, z, x + C, z + C);
    const N = () => edge(d, c, x, z + C, x + C, z + C), Wst = () => edge(a, d, x, z, x, z + C);
    const cases = { 1: [[Wst, S]], 2: [[S, E]], 3: [[Wst, E]], 4: [[E, N]], 5: [[Wst, S], [E, N]], 6: [[S, N]], 7: [[Wst, N]], 8: [[N, Wst]], 9: [[N, S]], 10: [[S, E], [N, Wst]], 11: [[N, E]], 12: [[E, Wst]], 13: [[E, S]], 14: [[S, Wst]] };
    for (const [p, q] of cases[code]) join(p(), q());
  }
  const seen = new Set(), out = [];
  for (const start of links.keys()) {
    if (seen.has(start)) continue;
    const line = [];
    let cur = start, prev = null;
    while (cur !== undefined && !seen.has(cur)) {
      seen.add(cur); line.push(pts.get(cur));
      const next = links.get(cur).find(k => k !== prev && !seen.has(k));
      prev = cur; cur = next;
    }
    // even spacing round the loop
    let len = 0;
    for (let i = 0; i < line.length; i++) { const p = line[i], q = line[(i + 1) % line.length]; len += Math.hypot(q[0] - p[0], q[1] - p[1]); }
    const n = Math.round(len / STEP);
    if (n < 8) continue;
    const even = [];
    let i = 0, acc = 0;
    for (let k = 0; k < n; k++) {
      const want = k * len / n;
      for (;;) {
        const p = line[i % line.length], q = line[(i + 1) % line.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (acc + l >= want || i >= line.length) { const t = l ? (want - acc) / l : 0; even.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); break; }
        acc += l; i++;
      }
    }
    out.push(even);
  }
  return out;
}

function fallingAt(x, z, pad) {
  for (const f of falls()) {
    const rx = x - f.x, rz = z - f.z;
    if (Math.abs(rx * f.nx + rz * f.nz) < 90 * S && Math.abs(rx * f.nz - rz * f.nx) < f.width / 2 + pad) return f;
  }
  return null;
}

export function buildCliffs(scene) {
  const rng = mulberry32(2718);
  const noise = makeNoise2D(3141);
  const group = new THREE.Group();
  scene.add(group);
  const rockMat = rockify(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true, side: THREE.DoubleSide, vertexColors: true }), { all: true, tint: [1.25, 1.15, 0.98] });

  const regions = new Map();
  const region = (x, z) => {
    const k = Math.floor(x / REGION) + ',' + Math.floor(z / REGION);
    if (!regions.has(k)) regions.set(k, { cx: (Math.floor(x / REGION) + 0.5) * REGION, cz: (Math.floor(z / REGION) + 0.5) * REGION, pos: [], col: [], idx: [], curtain: [], curtain2: [], garden: [], tree: [], meshes: [] });
    return regions.get(k);
  };
  const greens = [0x3c6b49, 0x2f5e52, 0x527544, 0x34625e, 0x446c48, 0x607844];
  const accents = [0x7d5a82, 0x8a6074, 0x497582];
  const tint = () => rng() < 0.05 ? accents[rng() * 3 | 0] : greens[rng() * greens.length | 0];
  const put = (kind, x, y, z, sx, sy = sx, yaw = rng() * TAU) => region(x, z)[kind].push({ x, y, z, sx, sy, yaw, c: tint() });

  const K = PASS4_TUNE.scale.ledge, shrink = (f) => lerp(1, f, K);
  const more = mulberry32(2818), extras = [];
  const extra = (kind, x, y, z, sx, sy = sx, yaw = more() * TAU) => extras.push({ kind, x, y, z, sx, sy, yaw, c: greens[more() * greens.length | 0] });
  const scrub = (...plant) => { extra(...plant); extras[extras.length - 1].fine = true; };

  // ---------- the faces ----------
  const bounds = { x0: -6600 * S, x1: 6600 * S, z0: -7600 * S, z1: -600 * S };
  let faceMetres = 0;
  for (let tier = 0; tier < TIERS; tier++) {
    for (const loop of loops(tier, bounds)) {
      const n = loop.length;
      faceMetres += n * STEP;
      const cols = loop.map(([x, z], i) => {
        const [nx, nz] = outward(x, z, tier);
        const ix = x - nx * (FACE + 24), iz = z - nz * (FACE + 24);
        let top = Math.max(topAt(ix, iz, tier), heightAt(ix, iz));
        const foot = Math.min(heightAt(x + nx * 30, z + nz * 30), heightAt(x, z), top);
        const fall = fallingAt(x, z, 16);
        if (fall) top = Math.min(top, fall.top - 7);
        return { x, z, nx, nz, top, foot: Math.max(foot, -10), s: i * STEP, fall };
      });
      let tallest = 0;
      for (const c of cols) tallest = Math.max(tallest, c.top - c.foot);
      if (tallest < 14) continue;
      const rows = clamp(Math.round(tallest / 15), 3, 20);
      // one stretch of face per region, so it can be culled
      const at = [];
      for (let i = 0; i <= n; i++) {
        const c = cols[i % n], R = region(cols[Math.floor(Math.min(i, n - 1) / 32) * 32].x, cols[Math.floor(Math.min(i, n - 1) / 32) * 32].z);
        at.push(R);
      }
      // tone baked per vertex: recesses and the undersides of ledges darken, blocks differ
      const shade = (R, occ, bed) => {
        const warm = hash(bed, 11) - 0.5;
        R.col.push(occ * (1 + warm * 0.16), occ, occ * (1 - warm * 0.2));
      };
      const column = (R, i) => {
        const c = cols[i % n], base = R.pos.length / 3;
        let above = null;
        for (let j = 0; j <= rows; j++) {
          const t = j / rows;
          const y = lerp(c.top + 1.4, c.foot - 14, t);
          // beds of stone, each broken into blocks of its own width
          const wy = y + fbm(noise, c.x * 0.006, c.z * 0.006, 2) * 22;
          const bed = Math.floor(wy / 30);
          const block = Math.floor((c.s + hash(bed, 7) * 90) / (22 + hash(bed, 3) * 30));
          const pillar = fbm(noise, c.x * 0.021 + 40, c.z * 0.021, 2);
          let p = (hash(bed, block) - 0.4) * 17 + pillar * 20 + t * t * t * 24 + (hash(i, j) - 0.5) * 3.5;
          if (j === 0) p = Math.max(p, 2) + 3;
          if (c.fall) p = Math.min(p * 0.25, 3);
          R.pos.push(c.x + c.nx * p, y, c.z + c.nz * p);
          const depth = clamp((p - pillar * 20 - t * t * t * 24) * 0.022, -0.26, 0.16);   // recessed or proud
          const under = above === null ? 0 : clamp((above - p) * 0.028, 0, 0.34);          // tucked beneath the bed above
          const occ = clamp(0.98 + depth - under + (hash(bed, block + 5) - 0.5) * 0.2 - smoothstep(0.78, 1, t) * 0.2, 0.5, 1.22);
          shade(R, lerp(1, occ, PASS2_TUNE.rock.crevice), bed);
          above = p;
        }
        // turf rolled over the lip and back onto the flat
        const lip = R.pos[base * 3 + 1];
        const x1 = c.x - c.nx * 17, z1 = c.z - c.nz * 17, x2 = c.x - c.nx * (FACE + 24), z2 = c.z - c.nz * (FACE + 24);
        R.pos.push(x1, c.fall ? lip - 1 : lip + 0.6, z1);
        R.pos.push(x2, c.fall ? c.fall.top - 9 : heightAt(x2, z2) - 1.5, z2);
        R.col.push(0.82, 1.04, 0.72, 0.78, 1.0, 0.68);
        return base;
      };
      for (let i = 0; i < n; i++) {
        const R = at[i];
        const A = column(R, i), B = column(R, i + 1);
        if (cols[i].top - cols[i].foot < 9 && cols[(i + 1) % n].top - cols[(i + 1) % n].foot < 9) continue;
        for (let j = 0; j < rows; j++) R.idx.push(A + j, B + j, A + j + 1, B + j, B + j + 1, A + j + 1);
        const e = rows + 1;
        R.idx.push(A + e, B + e, A, B + e, B, A, A + e + 1, B + e + 1, A + e, B + e + 1, B + e, A + e);
      }

      // what grows on it
      for (let i = 0; i < n; i++) {
        const c = cols[i], h = c.top - c.foot;
        // the faces run longer now: about the same growth, with bare stone between
        if (h < 22 || c.fall || hash(Math.round(c.x / 70), Math.round(c.z / 70)) > 1 / S) continue;
        const u = rng();
        if (i % 2 === 0 && u < 0.85) put(rng() < 0.5 ? 'curtain' : 'curtain2', c.x + c.nx * 16, c.top + 1, c.z + c.nz * 16, randRange(rng, 0.9, 1.8) * shrink(0.65), randRange(rng, 1.4, Math.min(5, h / 26)) * shrink(0.85), Math.PI / 2 - Math.atan2(c.nx, c.nz));
        if (i % 3 === 0) put('garden', c.x - c.nx * 2, c.top - 3, c.z - c.nz * 2, randRange(rng, 1.0, 2.2) * shrink(0.6));
        if (i % 4 === 1) put('tree', c.x - c.nx * randRange(rng, 16, 44), c.top - 2, c.z - c.nz * randRange(rng, 16, 44), randRange(rng, 0.8, 1.7) * shrink(0.58));
        if (rng() < h / 520) {
          const t = randRange(rng, 0.25, 0.8), y = lerp(c.top, c.foot, t);
          put('garden', c.x + c.nx * 12, y, c.z + c.nz * 12, randRange(rng, 0.8, 1.9) * shrink(0.6));
          if (rng() < 0.5) put('curtain', c.x + c.nx * 22, y + 3, c.z + c.nz * 22, randRange(rng, 0.8, 1.4) * shrink(0.65), randRange(rng, 1, 2.4) * shrink(0.75), Math.PI / 2 - Math.atan2(c.nx, c.nz));
        }
        // small growth between: a ragged fringe along the lip and tufts on the ledges
        if (more() < 0.32 * K) scrub('garden', c.x + c.nx * randRange(more, -2, 9), c.top - randRange(more, 1, 8), c.z + c.nz * randRange(more, -2, 9), randRange(more, 0.4, 0.9));
        if (i % 8 === 3 && more() < K) { const back = randRange(more, 8, 30); extra('tree', c.x - c.nx * back, c.top - 2, c.z - c.nz * back, randRange(more, 0.3, 0.6)); }
        // thin vines and tufts all over the face, seated where the stone stands out
        const proud = (t) => fbm(noise, c.x * 0.021 + 40, c.z * 0.021, 2) * 20 + t * t * t * 24 + 8;
        const out = Math.PI / 2 - Math.atan2(c.nx, c.nz);
        if (more() < 0.45 * K) { const s = randRange(more, 0.4, 0.8), d = proud(0) + randRange(more, 4, 9); scrub(more() < 0.5 ? 'curtain' : 'curtain2', c.x + c.nx * d, c.top + 1, c.z + c.nz * d, s, s * randRange(more, 1.5, Math.max(2, h / 24)), out); }
        for (let k = Math.floor(more() + K * h / 150); k > 0; k--) {
          const t = randRange(more, 0.12, 0.85), y = lerp(c.top, c.foot, t), d = proud(t), s = randRange(more, 0.4, 0.9), side = (more() - 0.5) * STEP;
          const x = c.x + c.nx * d - c.nz * side, z = c.z + c.nz * d + c.nx * side;
          scrub('garden', x, y, z, s);
          if (more() < 0.4) scrub(more() < 0.5 ? 'curtain' : 'curtain2', x + c.nx * 3, y + 2, z + c.nz * 3, s, s * randRange(more, 1, 2.6), out);
        }
      }
    }
  }

  const geos = K > 0
    ? { curtain: curtainGeo(63, 5, 1.5), curtain2: curtainGeo(64, 5, 1.5), garden: gardenGeo(73, 22, 2.75, 5), tree: topTreeGeo(58, 3.5) }
    : { curtain: curtainGeo(63), curtain2: curtainGeo(64), garden: gardenGeo(73), tree: topTreeGeo() };
  const added = new Map();
  for (const e of extras) {
    const R = region(e.x, e.z), k = added.get(R) || { curtain: [], curtain2: [], garden: [], tree: [] };
    k[e.kind].push(e); added.set(R, k);
  }
  const leafMat = foliageMaterial();
  const dummy = new THREE.Object3D(), col = new THREE.Color();
  for (const R of regions.values()) {
    if (R.idx.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(R.pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(R.col, 3));
      g.setIndex(R.idx);
      g.computeVertexNormals();
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, rockMat);
      m.receiveShadow = true;
      group.add(m);
    }
    R.pos = R.col = R.idx = null;
    for (const kind in geos) {
      const list = R[kind], plus = added.get(R)?.[kind] || [];
      if (!list.length && !plus.length) continue;
      shuffle(list, rng);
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
      m.boundingSphere = new THREE.Sphere(new THREE.Vector3(R.cx, (lo + hi) / 2, R.cz), Math.hypot(REGION, (hi - lo) / 2 + 80));
      tiered(m, fine.length);
      group.add(m); R.meshes.push(m);
    }
  }

  // ---------- falling and running water ----------
  const uTime = { value: 0 };
  // uv.x runs across (0..1), uv.y is metres travelled; aW is the width in metres
  const waterMat = (kind) => new THREE.ShaderMaterial({
    uniforms: { uTime, uKind: { value: kind }, fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 }, ...FALL, ...AIR },
    fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `
      attribute float aW, aDrop;
      varying vec2 vUv; varying float vW, vDrop, vY;
      #include <fog_pars_vertex>
      void main(){
        vUv = uv; vW = aW; vDrop = aDrop;
        vY = position.y;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float uTime, uKind;
      ${FALL_GLSL}
      varying vec2 vUv; varying float vW, vDrop, vY;
      #include <fog_pars_fragment>
      float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
      void main(){
        float x = vUv.x * vW, y = vUv.y;
        float speed = uKind > 0.5 ? 9.0 : 46.0;
        float a = vn(vec2(x / 9.0, (y - uTime * speed) / 55.0));
        float b = vn(vec2(x / 3.4 + 7.0, (y - uTime * speed * 1.35) / 22.0));
        float c = vn(vec2(x / 24.0 + 3.0, (y - uTime * speed * 0.6) / 110.0));
        float ragged = (vn(vec2(y / 30.0 - uTime * speed / 30.0, x / 40.0)) - 0.5) * 0.14;
        float edge = smoothstep(0.0, 0.2, vUv.x + ragged) * smoothstep(1.0, 0.8, vUv.x + ragged);
        float foam = smoothstep(0.35, 0.8, a * 0.55 + b * 0.45);
        vec3 col; float alpha;
        if (vDrop > 1.001) {
          // foam spreading out over the pool where the water lands
          float r = clamp((vDrop - 1.002) / 0.998, 0.0, 1.0);
          float run = r * 94.0 - 24.0, k = clamp(run / 70.0, 0.0, 1.0);
          float churn = vn(vec2(x / 11.0, r * 7.0 - uTime * 0.9)) * 0.6 + vn(vec2(x / 4.0 + 3.0, r * 18.0 - uTime * 1.7)) * 0.4;
          float lace = smoothstep(0.35 + k * 0.3, 0.8 + k * 0.2, churn + (1.0 - k) * 0.35);
          col = mix(vec3(0.22, 0.42, 0.44), vec3(0.84, 0.89, 0.90), lace);
          alpha = edge * smoothstep(-24.0, 4.0, run) * (1.0 - smoothstep(4.0, 70.0, run)) * (0.35 + 0.65 * lace) * uFallTune.z;
          foam = lace;
        } else if (uKind > 0.5) {
          col = mix(vec3(0.06, 0.21, 0.23), vec3(0.54, 0.68, 0.68), foam * 0.5);
          alpha = 0.9 * edge;
        } else {
          // glassy at the lip, breaking into white lace and spray below
          col = mix(vec3(0.18, 0.42, 0.44), vec3(0.84, 0.89, 0.90), clamp(foam + vDrop * 0.55, 0.0, 1.0));
          float strands = smoothstep(0.18, 0.62, c * 0.6 + b * 0.4);
          alpha = edge * mix(0.95, 0.5 + 0.5 * strands, smoothstep(0.02, 0.4, vDrop));
          alpha *= mix(1.0, 0.8 + 0.2 * a, vDrop);
        }
        // the sheet breaks up into the pool instead of stopping on a hard line
        if (uKind < 0.5 && vDrop <= 1.001) alpha *= smoothstep(${(WORLD.waterY - 1).toFixed(1)}, ${(WORLD.waterY + 11).toFixed(1)}, vY);
        gl_FragColor = vec4(fallLit(col, foam), min(1.0, alpha * uFallTune.x));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  });
  const fallMat = waterMat(0), runMat = waterMat(1);
  const sheet = (grid, mat, order = 2) => {
    // grid[column][row] = [x, y, z, u, metres, width, drop]
    const pos = [], uv = [], w = [], drop = [], idx = [];
    const rows = grid[0].length;
    for (const column of grid) for (const [x, y, z, u, v, width, d] of column) { pos.push(x, y, z); uv.push(u, v); w.push(width); drop.push(d); }
    for (let i = 0; i < grid.length - 1; i++) for (let j = 0; j < rows - 1; j++) {
      const a = i * rows + j, b = a + rows;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aW', new THREE.Float32BufferAttribute(w, 1));
    g.setAttribute('aDrop', new THREE.Float32BufferAttribute(drop, 1));
    g.setIndex(idx);
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.renderOrder = order;
    group.add(m);
    return m;
  };

  // Foam rows where a fall lands: they start just behind the foot, so the sheet
  // melts into them, and run out over the pool. Nothing shows on high ground.
  const landing = (column, x, z, nx, nz, sx, sz, u, metres, width, ground) => {
    const dry = ground > WORLD.waterY + 4;
    for (const run of [-24, -4, 16, 42, 70]) {
      const out = Math.max(0, run) / 70, spread = 0.22 * out;
      const px = x + nx * run + sx * spread, pz = z + nz * run + sz * spread;
      column.push([px, Math.max(heightAt(px, pz), WORLD.waterY) + 0.5, pz, u, metres + run, width, dry ? 1.002 : 1.002 + (run + 24) / 94 * 0.998]);
    }
  };

  const mistMat = sprayMat(0.34);
  const mists = [];
  const mist = (x, y, z, w) => {
    for (let i = 0; i < 4; i++) {
      const sp = new THREE.Sprite(mistMat);
      const s = w * randRange(rng, 0.55, 0.95);
      sp.position.set(x + randRange(rng, -w, w) * 0.32, y + s * 0.18, z + randRange(rng, -w, w) * 0.22);
      sp.scale.set(s, s * 0.6, 1);
      sp.renderOrder = 3;
      group.add(sp);
      mists.push({ sp, s, y: sp.position.y, ph: rng() * TAU });
    }
  };

  for (const f of falls()) {
    const tx = f.nz, tz = -f.nx;                        // along the lip
    const lipY = f.top - 3.5;
    const foot = [];
    const grid = [], COLS = Math.max(6, Math.round(f.width / 12)), ROWS = 18;
    let low = 1e9;
    for (let i = 0; i <= COLS; i++) {
      const u = i / COLS, s = (u - 0.5) * f.width;
      // settle each strand onto the face beneath it
      let x = f.x + tx * s, z = f.z + tz * s;
      for (let k = 0; k < 6; k++) { const d = edgeDist(x, z, f.tier) + FACE; if (Math.abs(d) < 2) break; const move = clamp(d, -30, 30); x += f.nx * move; z += f.nz * move; }
      const ground = Math.max(heightAt(x + f.nx * 45, z + f.nz * 45), WORLD.waterY);
      low = Math.min(low, ground);
      foot.push({ x, z, ground });
    }
    // soften the line of the lip
    for (let k = 0; k < 3; k++) for (let i = 1; i < foot.length - 1; i++) { foot[i].x = (foot[i - 1].x + foot[i].x * 2 + foot[i + 1].x) / 4; foot[i].z = (foot[i - 1].z + foot[i].z * 2 + foot[i + 1].z) / 4; }
    for (let i = 0; i <= COLS; i++) {
      const u = i / COLS, p = foot[i], column = [];
      column.push([p.x - f.nx * 22, lipY, p.z - f.nz * 22, u, -26, f.width, 0]);
      const fall = lipY - (p.ground - 1);
      for (let j = 0; j <= ROWS; j++) {
        const t = j / ROWS;
        const out = 8 + 34 * Math.sqrt(t);
        column.push([p.x + f.nx * out, lipY - 2 - (fall - 2) * t, p.z + f.nz * out, u, t * fall, f.width, t]);
      }
      landing(column, p.x + f.nx * 42, p.z + f.nz * 42, f.nx, f.nz, tx * (u - 0.5) * f.width, tz * (u - 0.5) * f.width, u, fall, f.width, p.ground);
      grid.push(column);
    }
    sheet(grid, fallMat);
    // the spring and stream that feed it
    const run = [], N = 10;
    for (let i = 0; i <= 6; i++) {
      const u = i / 6, s = (u - 0.5) * f.width, column = [];
      for (let j = 0; j <= N; j++) {
        const t = j / N;                                 // spring to lip
        const back = lerp(FACE + 290 * S, 20 * S, t);
        const wide = f.width * (0.92 + 0.6 * smoothstep(0.45, 0.15, t)) * smoothstep(-0.02, 0.14, t);
        const k = wide / f.width;
        const mouth = smoothstep(0.7, 1, t);
        const fx = lerp(f.x - f.nx * back + tx * s * k, foot[Math.round(u * COLS)].x - f.nx * 22, mouth);
        const fz = lerp(f.z - f.nz * back + tz * s * k, foot[Math.round(u * COLS)].z - f.nz * 22, mouth);
        column.push([fx, lipY, fz, u, t * (FACE + 290 * S), Math.max(20, wide), 0]);
      }
      run.push(column);
    }
    sheet(run, runMat);
    mist(f.x + f.nx * 52, low, f.z + f.nz * 52, f.width);
  }

  // the great cascades: hung just clear of the cliff's ledges, from the brink to the pool
  for (const c of CASCADES) {
    const COLS = Math.round(c.width / 13), ROWS = 22, grid = [], run = [];
    for (let i = 0; i <= COLS; i++) {
      const u = i / COLS, x = c.x + (u - 0.5) * c.width;
      const face = [];
      let top = -1e9;
      for (let z = c.pool.z - 20; z <= boundaryZ(x) + 230 * S; z += 8) { const h = heightAt(x, z); face.push([z, h]); if (h > top) top = h; }
      const lip = top * 0.93;
      // the southernmost rock at or above a height: the water hangs in front of it
      const front = (y) => { for (const [z, h] of face) if (h >= y) return z; return face[face.length - 1][0]; };
      const column = [];
      let z = front(lip);
      column.push([x, lip + 3, z + 14, u, -20, c.width, 0]);
      for (let j = 0; j <= ROWS; j++) {
        const t = j / ROWS, y = lerp(lip, WORLD.waterY + 0.5, t);
        z = Math.min(z, front(y) - 10 - 30 * Math.sqrt(t));
        column.push([x, y + 3 * (1 - t), z, u, t * lip, c.width, t]);
      }
      landing(column, x, z, 0, -1, (u - 0.5) * c.width, 0, u, lip, c.width, Math.max(heightAt(x, z - 20), WORLD.waterY));
      grid.push(column);
      // the river arriving at the brink
      const brink = front(lip), stream = [];
      for (let j = 0; j <= 8; j++) {
        const zz = lerp(brink + 210 * S, brink + 12, j / 8);
        stream.push([x, Math.max(heightAt(x, zz), heightAt(x, zz - 12), lip) + 3.2, zz, u, j * 25, c.width * 0.9, 0]);
      }
      run.push(stream);
    }
    sheet(grid, fallMat);
    sheet(run, runMat);
    mist(c.x, WORLD.waterY, c.pool.z + 40, c.width);
    mist(c.x, WORLD.waterY, c.pool.z + 90, c.width * 0.7);
  }

  let see = SEE, tick = 0;
  return {
    group, faceMetres,
    setDensity(f) {
      see = SEE * Math.max(0.6, Math.min(1.15, f + 0.2));
      const share = Math.min(1, Math.max(0.45, f + 0.2) * PASS2_TUNE.foliage.density);
      for (const R of regions.values()) for (const m of R.meshes) thin(m, share);
    },
    update(t, pos, night) {
      uTime.value = t;
      for (const m of mists) {
        const k = Math.sin(t * 0.55 + m.ph);
        m.sp.scale.set(m.s * (1 + k * 0.08), m.s * 0.6 * (1 + k * 0.12), 1);
        m.sp.position.y = m.y + k * m.s * 0.03;
      }
      if (tick++ % 8) return;
      for (const R of regions.values()) {
        const d = Math.hypot(R.cx - pos.x, R.cz - pos.z) - REGION * 0.7;
        const on = d < see, close = d < FINE_REACH * see / SEE;
        for (const m of R.meshes) {
          m.visible = on;
          m.count = close ? m.userData.tier.near : m.userData.tier.far;
        }
      }
    }
  };
}
