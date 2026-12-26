// Rock stacks, their hanging gardens, waterfalls and lianas.
import * as THREE from 'three';
import { WORLD, SITES, riverX } from '../config.js';
import { heightAt, slopeAt } from './terrain.js';
import { TEX } from '../utils/textures.js';
import { makeNoise2D, fbm } from '../utils/noise.js';
import { mulberry32, randRange, TAU } from '../utils/math.js';
import { mergeParts, part } from './tiles.js';
import { leafCluster, twoSided } from './flora.js';
import { rockify } from './rock.js';

const R_TOP = 0.72, R_BASE = 1.2, CURVE = 1.7;
const profile = (t) => R_TOP + (R_BASE - R_TOP) * Math.pow(1 - t, CURVE);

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

function drapeGeo() {
  const parts = [];
  for (let k = 0; k < 2; k++) {
    const g = new THREE.PlaneGeometry(1, 1);
    g.translate(0, -0.5, 0);
    g.rotateY(k * Math.PI / 2);
    const n = g.attributes.normal;
    for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
    parts.push({ g });
  }
  return mergeParts(parts);
}

export function buildCrags(scene, flora) {
  const rng = mulberry32(9001);
  const noise = makeNoise2D(515);
  const group = new THREE.Group();
  const colliders = [];
  const dummy = new THREE.Object3D();
  const sites = [...SITES.trees, ...SITES.bases];

  // ---------- placement: clustered groves of stone ----------
  const pts = [];
  for (let guard = 0; pts.length < 260 && guard < 80000; guard++) {
    const x = randRange(rng, -3600, 3600), z = randRange(rng, -3600, 3600);
    if (Math.hypot(x, z) > 3600) continue;
    if (fbm(noise, x * 0.0016, z * 0.0016, 2) < 0.06) continue;
    const big = rng() < 0.16;
    const R = big ? randRange(rng, 34, 55) : randRange(rng, 11, 28);
    if (Math.abs(x - riverX(z)) < 120 + R) continue;
    if (sites.some(s => Math.hypot(x - s.x, z - s.z) < 190 + R)) continue;
    if (pts.some(p => Math.hypot(x - p.x, z - p.z) < (R + p.R) * 2.1)) continue;
    const h = heightAt(x, z);
    if (h > 420) continue;
    const H = big ? randRange(rng, 170, 320) : randRange(rng, 55, 170);
    pts.push({ x, z, R, H, y: h - 10, v: pts.length % 4, rot: rng() * TAU });
  }

  const rockMat = rockify(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true }), { all: true });
  for (let v = 0; v < 4; v++) {
    const list = pts.filter(p => p.v === v);
    const m = new THREE.InstancedMesh(stackGeo(40 + v), rockMat, list.length);
    m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true;
    list.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z); dummy.rotation.set(0, p.rot, 0); dummy.scale.set(p.R, p.H, p.R);
      dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix);
    });
    group.add(m);
  }
  for (const p of pts) colliders.push({ kind: 'cyl', x: p.x, z: p.z, y0: p.y, y1: p.y + p.H, rBase: p.R * R_BASE, rTop: p.R * R_TOP, curve: CURVE });

  // ---------- gardens: crowns on top, shrubs on ledges ----------
  const crowns = [], trunks = [], drapes = [];
  for (const p of pts) {
    const top = p.y + p.H, rt = p.R * R_TOP;
    for (let i = 0; i < 4; i++) {
      const a = rng() * TAU, r = rng() * rt * 0.6;
      crowns.push({ x: p.x + Math.cos(a) * r, y: top + randRange(rng, 1, 5), z: p.z + Math.sin(a) * r, s: rt * randRange(rng, 0.4, 0.75) / 8.5, f: 0.8 });
    }
    const th = randRange(rng, 14, 34), a0 = rng() * TAU;
    const tx = p.x + Math.cos(a0) * rt * 0.3, tz = p.z + Math.sin(a0) * rt * 0.3;
    trunks.push({ x: tx, y: top - 2, z: tz, len: th, w: th * 0.05 });
    crowns.push({ x: tx, y: top + th, z: tz, s: th / 17, f: 0.6 });
    for (let i = 0; i < 9; i++) {
      const t = randRange(rng, 0.2, 0.95), a = rng() * TAU, r = p.R * profile(t) * 0.98;
      crowns.push({ x: p.x + Math.cos(a) * r, y: p.y + p.H * t, z: p.z + Math.sin(a) * r, s: randRange(rng, 0.45, 1.1) * p.R / 28, f: 0.65 });
    }
    for (let i = 0; i < 16; i++) {
      const t = i < 11 ? 1 : randRange(rng, 0.45, 0.85), a = rng() * TAU, r = p.R * profile(t) * 1.04;
      drapes.push({ x: p.x + Math.cos(a) * r, y: p.y + p.H * t + 1, z: p.z + Math.sin(a) * r, len: randRange(rng, 12, Math.min(70, p.H * 0.45)), w: randRange(rng, 5, 11), yaw: rng() * TAU });
    }
  }
  // hanging moss under the titans and on some canopy crowns
  for (const t of flora.titanPts) {
    for (let i = 0; i < 22; i++) {
      const a = rng() * TAU, r = randRange(rng, 10, 48) * t.sc;
      drapes.push({ x: t.x + Math.cos(a) * r, y: t.h + t.sc * randRange(rng, 68, 102), z: t.z + Math.sin(a) * r, len: randRange(rng, 14, 42) * t.sc, w: randRange(rng, 6, 13), yaw: rng() * TAU });
    }
  }
  for (let i = 0; i < flora.treePts.length; i += 6) {
    const t = flora.treePts[i], a = rng() * TAU, r = 6 * t.sc;
    drapes.push({ x: t.x + Math.cos(a) * r, y: t.h + 13 * t.sc, z: t.z + Math.sin(a) * r, len: randRange(rng, 6, 16) * t.sc * 0.6, w: randRange(rng, 3, 7), yaw: rng() * TAU });
  }

  // bushes and hanging growth clinging to the cliff faces
  const clingB = [], clingD = [];
  for (let guard = 0; (clingB.length < 6500) && guard < 160000; guard++) {
    const near = guard % 2 === 0;
    const z = randRange(rng, -3600, 3600);
    const x = near ? riverX(z) + randRange(rng, -330, 330) : randRange(rng, -3600, 3600);
    const h = heightAt(x, z);
    if (h < WORLD.waterY + 4 || slopeAt(x, z) < 0.85) continue;
    clingB.push({ x, z, h, sc: randRange(rng, 0.6, 1.9), rot: rng() * TAU });
    if (rng() < 0.6) clingD.push({ x, z, h: h + 2, len: randRange(rng, 14, 48), w: randRange(rng, 7, 15), yaw: rng() * TAU });
  }

  const instanced = (geo, mat, list, place, shadow = false) => {
    const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
    m.frustumCulled = false; m.castShadow = shadow;
    const c = new THREE.Color();
    list.forEach((it, i) => {
      place(dummy, it); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix);
      m.setColorAt(i, c.setHSL(0.27 + rng() * 0.09, 0.45, 0.52 + rng() * 0.2));
    });
    group.add(m);
    return m;
  };
  const leafMat = twoSided(new THREE.MeshStandardMaterial({ map: TEX.leafCard, alphaTest: 0.5, roughness: 0.92, emissive: 0x0c2a14, emissiveIntensity: 0.3 }));
  instanced(leafCluster(mulberry32(7), 8.5, 6), leafMat, crowns, (d, p) => { d.position.set(p.x, p.y, p.z); d.rotation.set(0, p.x % 6, 0); d.scale.set(p.s, p.s * p.f, p.s); }, true);
  const drapeMat = twoSided(new THREE.MeshStandardMaterial({ map: TEX.drape, alphaTest: 0.45, roughness: 0.95, emissive: 0x1c4a28, emissiveIntensity: 0.6 }));
  const tint = (c) => c.setHSL(0.26 + rng() * 0.11, 0.45, 0.5 + rng() * 0.22);
  flora.tiles.add({ geo: leafCluster(mulberry32(11), 8.5, 4), mat: leafMat, items: clingB, far: 1900, height: 40,
    place: (d, p) => { d.position.set(p.x, p.h + 1.5, p.z); d.rotation.set(0, p.rot, 0); d.scale.set(p.sc, p.sc * 0.8, p.sc); }, colors: tint });
  flora.tiles.add({ geo: drapeGeo(), mat: drapeMat, items: clingD, far: 1500, height: 40,
    place: (d, p) => { d.position.set(p.x, p.h, p.z); d.rotation.set(0, p.yaw, 0); d.scale.set(p.w, p.len, p.w); }, colors: tint });
  instanced(drapeGeo(), drapeMat, drapes, (d, p) => { d.position.set(p.x, p.y, p.z); d.rotation.set(0, p.yaw, 0); d.scale.set(p.w, p.len, p.w); });
  const barkMat = new THREE.MeshStandardMaterial({ map: TEX.bark, roughness: 0.95 });
  const trunkGeo = new THREE.CylinderGeometry(0.6, 1.5, 1, 6, 1, true); trunkGeo.translate(0, 0.5, 0);
  const tm = new THREE.InstancedMesh(trunkGeo, barkMat, trunks.length);
  tm.frustumCulled = false;
  trunks.forEach((p, i) => { dummy.position.set(p.x, p.y, p.z); dummy.rotation.set(0, 0, 0); dummy.scale.set(p.w, p.len, p.w); dummy.updateMatrix(); tm.setMatrixAt(i, dummy.matrix); });
  group.add(tm);

  // ---------- lianas slung between titans and between stacks ----------
  const vineParts = [], vineDrapes = [];
  const sling = (a, b, thick) => {
    const mid = a.clone().lerp(b, 0.5); mid.y -= a.distanceTo(b) * 0.2;
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    vineParts.push({ g: new THREE.TubeGeometry(curve, 18, thick, 5, false) });
    for (let k = 1; k < 8; k++) {
      const q = curve.getPoint(k / 8);
      vineDrapes.push({ x: q.x, y: q.y, z: q.z, len: randRange(rng, 6, 20), w: randRange(rng, 3, 7), yaw: rng() * TAU });
    }
  };
  const link = (list, max, dist, anchor, thick) => {
    let n = 0;
    for (let i = 0; i < list.length && n < max; i++) for (let j = i + 1; j < list.length && n < max; j++) {
      const A = list[i], B = list[j], d = Math.hypot(A.x - B.x, A.z - B.z);
      if (d < dist && rng() < 0.7) { sling(anchor(A, B), anchor(B, A), thick); n++; }
    }
  };
  link(flora.titanPts, 90, 260, (A) => new THREE.Vector3(A.x, A.h + A.sc * randRange(rng, 45, 80), A.z), 1.4);
  link(pts, 50, 230, (A, B) => {
    const d = Math.hypot(B.x - A.x, B.z - A.z), t = randRange(rng, 0.55, 0.9), r = A.R * profile(t);
    return new THREE.Vector3(A.x + (B.x - A.x) / d * r, A.y + A.H * t, A.z + (B.z - A.z) / d * r);
  }, 1.8);
  if (vineParts.length) {
    const vm = new THREE.Mesh(mergeParts(vineParts), new THREE.MeshStandardMaterial({ map: TEX.bark, color: 0x7fae6a, roughness: 1 }));
    vm.frustumCulled = false; group.add(vm);
    instanced(drapeGeo(), drapeMat, vineDrapes, (d, p) => { d.position.set(p.x, p.y, p.z); d.rotation.set(0, p.yaw, 0); d.scale.set(p.w, p.len, p.w); });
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
    if (p.H < 100 || falls >= 45 || rng() > 0.6) continue;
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
    const m = new THREE.Mesh(g, fallMat); m.frustumCulled = false; group.add(m);
    const mist = new THREE.Sprite(mistMat);
    mist.position.set(p.x + Math.cos(a) * p.R * 1.5, Math.max(heightAt(p.x, p.z), WORLD.waterY) + 10, p.z + Math.sin(a) * p.R * 1.5);
    mist.scale.set(60, 34, 1); group.add(mist);
  }

  scene.add(group);
  return { group, colliders, list: pts, update(t) { uTime.value = t; } };
}
