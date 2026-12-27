// Rock stacks, mossy natural arches, moss curtains, lianas and waterfalls.
import * as THREE from 'three';
import { WORLD, SITES, riverX } from '../config.js';
import { heightAt } from './terrain.js';
import { TEX } from '../utils/textures.js';
import { makeNoise2D, fbm } from '../utils/noise.js';
import { mulberry32, randRange, TAU } from '../utils/math.js';
import { mergeParts } from './tiles.js';
import { Geo, crown, strand, foliageMaterial } from './foliage.js';
import { rockify } from './rock.js';

const R_TOP = 0.72, R_BASE = 1.2, CURVE = 1.7;
const profile = (t) => R_TOP + (R_BASE - R_TOP) * Math.pow(1 - t, CURVE);
const BARK = [0.3, 0.25, 0.18];
const REGION = 1400;          // vegetation is batched per region so it can be culled
const SEE = 2600;

function stackGeo(seed) {
  const noise = makeNoise2D(seed);
  const g = new THREE.CylinderGeometry(1, 1, 1, 13, 16, false);
  g.translate(0, 0.5, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 0.01) { p.setY(i, y > 0.5 ? 1.02 : 0); continue; }
    const a = Math.atan2(z, x);
    const lump = fbm(noise, Math.cos(a) * 1.8 + y * 0.7, Math.sin(a) * 1.8 + y * 3.1, 3);
    const ledge = Math.round(y * 9 + fbm(noise, a * 0.8, y, 2)) % 3 === 0 ? 1.09 : 0.95;
    const k = profile(y) * (1 + lump * 0.3) * ledge;
    p.setX(i, x * k); p.setZ(i, z * k);
  }
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}

// ---------- hanging and clinging growth, built once and instanced ----------
export function curtainGeo(seed) {
  const G = new Geo(), rng = mulberry32(seed);
  for (let i = 0; i < 7; i++) {
    const x = -6 + i * 2 + (rng() - 0.5) * 1.4, z = (rng() - 0.5) * 2;
    strand(G, [x, rng() * 0.6, z], 7 + rng() * 15, 1.25 + rng() * 0.5, { v: 0.6 + rng() * 0.25, sway: 0.5, glow: rng() < 0.18 ? 0.55 : 0 });
  }
  return G.build();
}
export function gardenGeo(seed) {
  const G = new Geo(), rng = mulberry32(seed);
  crown(G, rng, { c: [0, 3.4, 0], rx: 6.5, ry: 4.2, n: 38, size: 2.1, sway: 0.2, under: 0.55 });
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * TAU + rng();
    strand(G, [Math.cos(a) * 5.4, 2.4, Math.sin(a) * 5.4], 4 + rng() * 7, 1.1, { v: 0.62 });
  }
  return G.build();
}
export function topTreeGeo() {
  const G = new Geo(), rng = mulberry32(88);
  G.tube([[0, -2, 0], [1.2, 9, 0], [0, 18, 0]], [1.4, 0.9, 0.45], 5, BARK);
  crown(G, rng, { c: [0, 20, 0], rx: 11, ry: 5.5, n: 80, size: 3, sway: 0.3, under: 0.35, glowEvery: 17 });
  for (let i = 0; i < 10; i++) {
    const a = rng() * TAU, r = 5 + rng() * 5;
    strand(G, [Math.cos(a) * r, 18, Math.sin(a) * r], 5 + rng() * 8, 1.0, { v: 0.6 });
  }
  return G.build();
}

export function buildCrags(scene, flora) {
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
  const fits = (x, z, R) => !(Math.abs(x - riverX(z)) < 130 + R || nearSite(x, z, 200 + R) || pts.some(p => Math.hypot(x - p.x, z - p.z) < (R + p.R) * 2.1));
  const addStack = (x, z, R, H) => {
    const h = heightAt(x, z);
    if (h > 330) return false;
    pts.push({ x, z, R, H, y: h - 10, v: pts.length % 4, rot: rng() * TAU });
    return true;
  };
  // a few landmarks in view of the first take-off, then clusters across the map
  const centres = [[-640, -1100], [820, -700], [-300, -2500], [1100, -2100]];
  while (centres.length < 46) centres.push([randRange(rng, -limit, limit), randRange(rng, -limit, limit)]);
  for (const [cx, cz] of centres) {
    let made = 0;
    const want = 4 + (rng() * 7 | 0);
    for (let guard = 0; made < want && guard < 90; guard++) {
      const x = cx + randRange(rng, -340, 340), z = cz + randRange(rng, -340, 340);
      const big = rng() < 0.2;
      const R = big ? randRange(rng, 34, 56) : randRange(rng, 11, 28);
      if (!fits(x, z, R)) continue;
      if (addStack(x, z, R, big ? randRange(rng, 190, 340) : randRange(rng, 60, 180))) made++;
    }
  }

  const rockMat = rockify(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true }), { all: true });
  for (let v = 0; v < 4; v++) {
    const list = pts.filter(p => p.v === v);
    const m = new THREE.InstancedMesh(stackGeo(40 + v), rockMat, list.length);
    m.frustumCulled = false; m.receiveShadow = true;
    list.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z); dummy.rotation.set(0, p.rot, 0); dummy.scale.set(p.R, p.H, p.R);
      dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix);
    });
    group.add(m);
  }
  for (const p of pts) colliders.push({ kind: 'cyl', x: p.x, z: p.z, y0: p.y, y1: p.y + p.H, rBase: p.R * R_BASE, rTop: p.R * R_TOP, curve: CURVE });

  // ---------- vegetation buckets ----------
  const regions = new Map();
  const region = (x, z) => {
    const k = Math.floor(x / REGION) + ',' + Math.floor(z / REGION);
    if (!regions.has(k)) regions.set(k, { cx: (Math.floor(x / REGION) + 0.5) * REGION, cz: (Math.floor(z / REGION) + 0.5) * REGION, curtain: [], curtain2: [], garden: [], tree: [], vines: [], meshes: [] });
    return regions.get(k);
  };
  const greens = [0x5fe08c, 0x3fd0a8, 0x86ec6a, 0x45c0b8, 0x6ad87a, 0xa8e860];
  const accents = [0xe468ff, 0xff70bc, 0x58d8ff];
  const tint = () => rng() < 0.06 ? accents[rng() * 3 | 0] : greens[rng() * greens.length | 0];
  const put = (kind, x, y, z, sx, sy = sx, yaw = rng() * TAU) => region(x, z)[kind].push({ x, y, z, sx, sy, yaw, c: tint() });
  const curtain = (x, y, z, s, yaw, len = 1) => put(rng() < 0.5 ? 'curtain' : 'curtain2', x, y, z, s, s * len, yaw);

  // gardens on top of and clinging to the stacks
  for (const p of pts) {
    const top = p.y + p.H, rt = p.R * R_TOP;
    put('tree', p.x, top - 1, p.z, p.R / 24 + 0.25);
    for (let i = 0; i < 3; i++) {
      const a = rng() * TAU, r = rng() * rt * 0.75;
      put('garden', p.x + Math.cos(a) * r, top - 1, p.z + Math.sin(a) * r, rt * randRange(rng, 0.06, 0.1));
    }
    for (let i = 0; i < 8; i++) {
      const t = randRange(rng, 0.2, 0.92), a = rng() * TAU, r = p.R * profile(t) * 0.98;
      put('garden', p.x + Math.cos(a) * r, p.y + p.H * t, p.z + Math.sin(a) * r, randRange(rng, 0.5, 1.2) * Math.min(1.4, p.R / 24));
    }
    for (let i = 0; i < 9; i++) {
      const t = i < 6 ? 1 : randRange(rng, 0.45, 0.85), a = rng() * TAU, r = p.R * profile(t) * 1.06;
      curtain(p.x + Math.cos(a) * r, p.y + p.H * t + 1, p.z + Math.sin(a) * r, randRange(rng, 0.8, 1.4), Math.PI / 2 - a, randRange(rng, 0.9, 1.8));
    }
  }

  // ---------- natural arches ----------
  const arches = [];
  const tries = [[-260, -950, 0.3], [430, -1700, 1.4], [riverX(-300), -300, 0.1], [riverX(1200), 1200, -0.2], [riverX(-3100), -3100, 0.15]];
  while (tries.length < 70) {
    const z = randRange(rng, -limit, limit);
    tries.push(rng() < 0.5 ? [riverX(z), z, randRange(rng, -0.4, 0.4)] : [randRange(rng, -limit, limit), z, rng() * Math.PI]);
  }
  for (let n = 0; n < tries.length && arches.length < 34; n++) {
    const [x, z, yaw] = tries[n];
    const span = randRange(rng, 85, 190);
    const dx = Math.cos(yaw) * span / 2, dz = -Math.sin(yaw) * span / 2;
    if (nearSite(x, z, 260 + span / 2) || arches.some(a => Math.hypot(a.x - x, a.z - z) < 420) || pts.some(p => Math.hypot(p.x - x, p.z - z) < span / 2 + p.R + 30)) continue;
    const ya = heightAt(x - dx, z - dz), yb = heightAt(x + dx, z + dz);
    if (Math.max(ya, yb) > 260 || Math.abs(ya - yb) > 90) continue;
    arches.push({ x, z, dx, dz, span, ya, yb, rise: span * randRange(rng, 0.42, 0.66), thick: span * randRange(rng, 0.065, 0.1), seed: n });
  }
  const archParts = new Map();
  for (const a of arches) {
    const SEG = 34, RAD = 9, an = makeNoise2D(900 + a.seed);
    const point = (t, out) => {
      const th = Math.PI * t, c = -Math.cos(th);
      const y = a.ya + (a.yb - a.ya) * t + Math.pow(Math.sin(th), 0.72) * a.rise;
      return out.set(a.x + a.dx * c, y - 8 * (1 - Math.sin(th)), a.z + a.dz * c);
    };
    const radius = (t) => a.thick * (1 + Math.pow(Math.abs(t - 0.5) * 2, 2.2) * 1.1);
    const q = new THREE.Vector3(), q2 = new THREE.Vector3(), T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3();
    const across = new THREE.Vector3(-a.dz, 0, a.dx).normalize();
    const pos = [], idx = [];
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG;
      point(Math.max(0, t - 0.01), q); point(Math.min(1, t + 0.01), q2);
      T.subVectors(q2, q).normalize();
      B.crossVectors(T, across).normalize();
      point(t, q);
      for (let j = 0; j <= RAD; j++) {
        const g = (j % RAD) / RAD * TAU;
        const k = radius(t) * (1 + fbm(an, i * 0.34 + Math.cos(g) * 1.3, Math.sin(g) * 1.3, 3) * 0.65);
        N.copy(across).multiplyScalar(Math.cos(g) * 1.15).addScaledVector(B, Math.sin(g) * 0.85);
        pos.push(q.x + N.x * k, q.y + N.y * k, q.z + N.z * k);
      }
    }
    for (let i = 0; i < SEG; i++) for (let j = 0; j < RAD; j++) {
      const k = i * (RAD + 1) + j;
      idx.push(k, k + RAD + 1, k + 1, k + 1, k + RAD + 1, k + RAD + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, rockMat);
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
    for (let i = 0; i < 26; i++) {
      const t = randRange(rng, 0.06, 0.94);
      point(t, q);
      const off = randRange(rng, -0.7, 0.7) * radius(t);
      put('garden', q.x + across.x * off, q.y + radius(t) * 0.55, q.z + across.z * off, a.thick / 13 * randRange(rng, 0.6, 1.1));
    }
    const yaw = Math.atan2(-a.dz, a.dx);
    for (let i = 0; i < 22; i++) {
      const t = randRange(rng, 0.16, 0.84);
      point(t, q);
      const off = randRange(rng, -0.8, 0.8) * radius(t);
      curtain(q.x + across.x * off, q.y - radius(t) * 0.6, q.z + across.z * off, randRange(rng, 0.7, 1.3), yaw + randRange(rng, -0.4, 0.4), randRange(rng, 0.7, 1.7));
    }
  }

  // hanging moss under the titans
  for (const t of flora.titanPts) {
    for (let i = 0; i < 7; i++) {
      const a = rng() * TAU, r = randRange(rng, 14, 44) * t.sc;
      curtain(t.x + Math.cos(a) * r, t.h + t.sc * randRange(rng, 70, 98), t.z + Math.sin(a) * r, randRange(rng, 0.9, 1.6) * t.sc, rng() * TAU, randRange(rng, 0.8, 1.5));
    }
  }

  // ---------- lianas slung between titans, hung with moss ----------
  const vineMat = new THREE.MeshLambertMaterial({ map: TEX.bark, color: 0x86b878, emissive: 0x0a1c10 });
  const sling = (A, B, thick) => {
    const mid = A.clone().lerp(B, 0.5); mid.y -= A.distanceTo(B) * 0.2;
    const curve = new THREE.QuadraticBezierCurve3(A, mid, B);
    region(mid.x, mid.z).vines.push({ g: new THREE.TubeGeometry(curve, 14, thick, 4, false) });
    for (let k = 1; k < 6; k++) {
      const q = curve.getPoint(k / 6);
      curtain(q.x, q.y, q.z, randRange(rng, 0.4, 0.8), Math.atan2(-(B.z - A.z), B.x - A.x), randRange(rng, 0.6, 1.4));
    }
  };
  let slung = 0;
  const T = flora.titanPts;
  for (let i = 0; i < T.length && slung < 130; i++) for (let j = i + 1; j < T.length && slung < 130; j++) {
    const A = T[i], B = T[j];
    if (Math.hypot(A.x - B.x, A.z - B.z) < 270 && rng() < 0.75) {
      sling(new THREE.Vector3(A.x, A.h + A.sc * randRange(rng, 45, 80), A.z), new THREE.Vector3(B.x, B.h + B.sc * randRange(rng, 45, 80), B.z), 1.3);
      slung++;
    }
  }

  // ---------- batch per region ----------
  const geos = { curtain: curtainGeo(61), curtain2: curtainGeo(62), garden: gardenGeo(71), tree: topTreeGeo() };
  const leafMat = foliageMaterial();
  for (const R of regions.values()) {
    for (const kind in geos) {
      const list = R[kind];
      if (!list.length) continue;
      const m = new THREE.InstancedMesh(geos[kind], leafMat, list.length);
      let lo = 1e9, hi = -1e9;
      list.forEach((it, i) => {
        dummy.position.set(it.x, it.y, it.z); dummy.rotation.set(0, it.yaw, 0); dummy.scale.set(it.sx, it.sy, it.sx);
        dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix);
        m.setColorAt(i, col.set(it.c));
        lo = Math.min(lo, it.y); hi = Math.max(hi, it.y);
      });
      m.boundingSphere = new THREE.Sphere(new THREE.Vector3(R.cx, (lo + hi) / 2, R.cz), Math.hypot(REGION * 0.75, (hi - lo) / 2 + 60));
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
    uniforms: { uTime }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform float uTime; varying vec2 vUv;
      void main(){
        float edge = smoothstep(0.0, 0.3, vUv.x) * smoothstep(1.0, 0.7, vUv.x);
        float streaks = 0.6 + 0.4*sin(vUv.x*38.0 + sin(vUv.y*22.0 + uTime*3.0)*1.7);
        float flow = 0.75 + 0.25*sin(vUv.y*40.0 + uTime*7.0 + vUv.x*9.0);
        gl_FragColor = vec4(vec3(0.82, 0.93, 0.98)*flow, edge*streaks*0.75*smoothstep(0.0, 0.12, vUv.y));
      }`
  });
  const mistMat = new THREE.SpriteMaterial({ map: TEX.smoke, color: 0xdff6ff, transparent: true, opacity: 0.4, depthWrite: false });
  let falls = 0;
  for (const p of pts) {
    if (p.H < 110 || falls >= 60 || rng() > 0.7) continue;
    falls++;
    const a = rng() * TAU, segs = 14, w = randRange(rng, 7, 15);
    const pos = [], uv = [], idx = [];
    for (let j = 0; j <= segs; j++) {
      const t = j / segs, r = p.R * profile(t) * (j === segs ? 0.9 : 1.2);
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
  return {
    group, colliders, list: pts, arches,
    setDensity(f) { see = SEE * Math.max(0.6, Math.min(1.15, f + 0.2)); },
    update(t, pos) {
      uTime.value = t;
      if (tick++ % 8) return;
      for (const R of regions.values()) {
        const on = Math.hypot(R.cx - pos.x, R.cz - pos.z) < see + REGION * 0.7;
        for (const m of R.meshes) m.visible = on;
      }
    }
  };
}
