import * as THREE from 'three';
import { WORLD, SITES, BIOMES, FLORA, riverX } from '../config.js';
import { heightAt, slopeAt, groveAt, biomeAt } from './terrain.js';
import { TEX } from '../utils/textures.js';
import { mulberry32, randRange, TAU, clamp } from '../utils/math.js';
import { Bus } from '../state.js';
import { TileField, mergeParts, part } from './tiles.js';
import { Wake, WAKE_N } from './wake.js';

const dummy = new THREE.Object3D();
const tmpC = new THREE.Color();
const windU = { value: 0 };
const TINTS = BIOMES.map(b => new THREE.Color(b.tint));
const FERNS = BIOMES.map(b => new THREE.Color(b.fern));
const UPV = new THREE.Vector3(0, 1, 0);

function living(mat, { sway = false, wakeColor = null, key = '' } = {}) {
  const wc = new THREE.Color(wakeColor || 0x7dfcff);
  mat.onBeforeCompile = (s) => {
    if (sway) s.uniforms.uTime = windU;
    if (wakeColor) {
      s.uniforms.uWake = Wake.uWake;
      s.uniforms.uWakeNight = Wake.uWakeNight;
      s.uniforms.uWakeCol = { value: wc };
    }
    let vs = s.vertexShader;
    let fs = s.fragmentShader;
    if (sway || wakeColor) vs = vs.replace('#include <common>', '#include <common>\nuniform float uTime;\n' + (wakeColor ? `uniform vec4 uWake[${WAKE_N}];\nvarying float vWake;` : ''));
    let inject = '';
    if (sway) inject += `
      #ifdef USE_INSTANCING
        vec2 ip = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
        float sway = sin(uTime*1.6 + ip.x*0.15 + ip.y*0.11) * 0.14 * position.y;
        transformed.x += sway; transformed.z += sway*0.6;
      #endif`;
    if (wakeColor) inject += `
      #ifdef USE_INSTANCING
        vec3 iOrigin = (modelMatrix * instanceMatrix * vec4(0.0,0.0,0.0,1.0)).xyz;
      #else
        vec3 iOrigin = (modelMatrix * vec4(0.0,0.0,0.0,1.0)).xyz;
      #endif
      float wsum = 0.0;
      for (int i = 0; i < ${WAKE_N}; i++) {
        vec4 w = uWake[i];
        wsum += smoothstep(78.0, 0.0, distance(iOrigin, w.xyz)) * w.w;
      }
      vWake = min(wsum, 1.0);`;
    if (inject) vs = vs.replace('#include <begin_vertex>', '#include <begin_vertex>' + inject);
    if (wakeColor) {
      fs = fs.replace('#include <common>', '#include <common>\nuniform float uWakeNight;\nuniform vec3 uWakeCol;\nvarying float vWake;');
      fs = fs.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += uWakeCol * vWake * uWakeNight * 0.85;');
    }
    s.vertexShader = vs;
    s.fragmentShader = fs;
  };
  mat.customProgramCacheKey = () => 'living:' + key;
  return mat;
}

function scatter(rng, count, test, maxTries = 26) {
  const out = [];
  let tries = 0, cap = count * maxTries;
  while (out.length < count && tries < cap) {
    tries++;
    const x = randRange(rng, -3750, 3750), z = randRange(rng, -3750, 3750);
    const h = heightAt(x, z);
    if (test(x, z, h)) out.push({ x, z, h, b: biomeAt(x, z) });
  }
  return out;
}

// Foliage: clumps of crossed quads carrying many small leaves.
// One set of triangles lit from both sides with the same soft normal.
export function twoSided(mat) {
  mat.side = THREE.DoubleSide;
  const prev = mat.onBeforeCompile, key = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (s, r) => {
    prev.call(mat, s, r);
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);');
  };
  const k = key();
  mat.customProgramCacheKey = () => k + '|2s';
  return mat;
}

export function leafCluster(rng, R, n) {
  const pos = [], nor = [], uv = [], idx = [];
  const v = new THREE.Vector3(), e = new THREE.Euler(), nn = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const a = i * 2.4, rr = i === 0 ? 0 : R * 0.8 * Math.sqrt(i / (n - 1));
    const cx = Math.cos(a) * rr, cy = (rng() - 0.45) * R * 0.75, cz = Math.sin(a) * rr;
    const h = R * (0.42 + rng() * 0.16);
    for (let q = 0; q < 3; q++) {
      e.set(q === 2 ? -Math.PI / 2 + (rng() - 0.5) * 0.5 : (rng() - 0.5) * 0.5, q * Math.PI / 2 + rng(), 0, 'YXZ');
      const base = pos.length / 3;
      for (const [u, w] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        v.set((u - 0.5) * 2 * h, (w - 0.5) * 2 * h, 0).applyEuler(e);
        v.x += cx; v.y += cy; v.z += cz;
        pos.push(v.x, v.y, v.z);
        nn.set(v.x, v.y + R * 0.7, v.z).normalize();
        nor.push(nn.x, nn.y, nn.z); uv.push(u, w);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// Titan archetype. Trunk radius profile is shared verbatim with its collider.
const TITAN_R_TOP = 0.32, TITAN_R_SPAN = 0.95, TITAN_R_CURVE = 2.3;
function titan(rng, variant) {
  const Ht = 100, baseR = 10 + variant * 2.5;
  const bark = [], leaf = [];
  const prof = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    prof.push(new THREE.Vector2(baseR * (TITAN_R_TOP + TITAN_R_SPAN * Math.pow(1 - t, TITAN_R_CURVE)), t * Ht));
  }
  bark.push({ g: new THREE.LatheGeometry(prof, 8) });

  const q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + rng() * 0.35;
    const len = 26 + rng() * 20;
    const g = new THREE.CylinderGeometry(0.7, 3.6, len, 5, 1, true);
    g.translate(0, len / 2, 0);
    v.set(Math.cos(a), -0.34, Math.sin(a)).normalize();
    q.setFromUnitVectors(UPV, v);
    bark.push(part(g, new THREE.Vector3(Math.cos(a) * baseR * 0.35, 12, Math.sin(a) * baseR * 0.35), q.clone(), s));
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + rng() * 0.5;
    const y = Ht * (0.52 + rng() * 0.3);
    const len = 34 + rng() * 26;
    const g = new THREE.CylinderGeometry(1.0, 2.8, len, 5, 1, true);
    g.translate(0, len / 2, 0);
    v.set(Math.cos(a), 0.42 + rng() * 0.2, Math.sin(a)).normalize();
    q.setFromUnitVectors(UPV, v);
    const start = new THREE.Vector3(Math.cos(a) * baseR * 0.3, y, Math.sin(a) * baseR * 0.3);
    bark.push(part(g, start, q.clone(), s));
    const tip = start.clone().addScaledVector(v, len);
    const blob = leafCluster(rng, 15 + rng() * 7, 7);
    leaf.push(part(blob, tip, null, s));
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + rng();
    const blob = leafCluster(rng, 21 + rng() * 9, 9);
    leaf.push(part(blob, new THREE.Vector3(Math.cos(a) * 13, Ht + rng() * 8, Math.sin(a) * 13), null, s));
  }
  return { bark: mergeParts(bark), leaf: mergeParts(leaf), baseR, Ht };
}

export async function buildFlora(scene, onProgress, yieldFrame) {
  const rng = mulberry32(4242);
  const group = new THREE.Group();
  scene.add(group);
  const tiles = new TileField(group);
  const glowMats = [];
  const colliders = [];
  const roosts = [];
  const giants = [];

  const jitter = (c, amt) => c.offsetHSL(randRange(rng, -0.03, 0.03), randRange(rng, -0.08, 0.08), randRange(rng, -amt, amt));

  // ---------- Titans (always fully drawn) ----------
  const titanPts = [];
  let tguard = 0;
  while (titanPts.length < FLORA.giants && tguard < 60000) {
    tguard++;
    const x = randRange(rng, -3500, 3500), z = randRange(rng, -3500, 3500);
    const h = heightAt(x, z);
    if (h < WORLD.waterY + 3 || h > 190 || slopeAt(x, z) > 0.4) continue;
    const b = biomeAt(x, z);
    if (!(b === 0 || b === 3 || b === 6 || b === 7)) continue;
    if (groveAt(x, z) < 0.45) continue;
    let ok = true;
    for (const p of titanPts) if ((p.x - x) ** 2 + (p.z - z) ** 2 < 165 * 165) { ok = false; break; }
    if (!ok) continue;
    titanPts.push({ x, z, h, b, v: titanPts.length % 3, sc: randRange(rng, 0.8, 1.5), rot: rng() * TAU });
  }
  const archetypes = [titan(mulberry32(11), 0), titan(mulberry32(22), 1), titan(mulberry32(33), 2)];
  const titanBarkMat = living(new THREE.MeshStandardMaterial({ map: TEX.bark, roughness: 0.95 }), { wakeColor: 0x2f8f5a, key: 'tbark' });
  const titanLeafMat = twoSided(living(new THREE.MeshStandardMaterial({ map: TEX.leafCard, alphaTest: 0.5, roughness: 0.92, emissive: 0x082e18, emissiveIntensity: 0.12 }), { wakeColor: 0x63ffd0, key: 'tleaf' }));
  glowMats.push({ mat: titanLeafMat, day: 0.1, night: 0.45 });
  for (let v = 0; v < 3; v++) {
    const list = titanPts.filter(p => p.v === v);
    if (!list.length) continue;
    for (const [geo, mat] of [[archetypes[v].bark, titanBarkMat], [archetypes[v].leaf, titanLeafMat]]) {
      const m = new THREE.InstancedMesh(geo, mat, list.length);
      m.frustumCulled = false; m.castShadow = true;
      list.forEach((p, i) => {
        dummy.position.set(p.x, p.h - 2, p.z);
        dummy.rotation.set(0, p.rot, 0);
        dummy.scale.setScalar(p.sc);
        dummy.updateMatrix();
        m.setMatrixAt(i, dummy.matrix);
      });
      m.instanceMatrix.needsUpdate = true;
      group.add(m);
    }
  }
  // Solid trunk, ground to crown, radius matching the lathe exactly.
  for (const p of titanPts) {
    const A = archetypes[p.v], R = A.baseR * p.sc;
    colliders.push({
      kind: 'cyl', x: p.x, z: p.z,
      y0: p.h - 4, y1: p.h + A.Ht * p.sc,
      rBase: R * (TITAN_R_TOP + TITAN_R_SPAN), rTop: R * TITAN_R_TOP, curve: TITAN_R_CURVE
    });
    giants.push({ x: p.x, z: p.z, top: p.h + 100 * p.sc });
  }
  await yieldFrame(); onProgress(0.16);

  // ---------- Canopy groves ----------
  const treePts = scatter(rng, FLORA.canopy, (x, z, h) => {
    if (h < WORLD.waterY + 2 || h > 370 || slopeAt(x, z) > 0.62) return false;
    return rng() < groveAt(x, z) * BIOMES[biomeAt(x, z)].forest;
  }, 40);
  for (const p of treePts) {
    p.sc = randRange(rng, 1.7, 3.6);
    p.rot = rng() * TAU;
    p.cs = randRange(rng, 0.95, 1.35);
    p.ua = rng() * TAU;
    p.ur = randRange(rng, 2.6, 4.6);
    p.us = randRange(rng, 0.5, 0.8);
  }
  const trunkGeo = new THREE.CylinderGeometry(0.55, 1.5, 14, 5, 1, true); trunkGeo.translate(0, 7, 0);
  const canopyGeo = leafCluster(mulberry32(99), 8.5, 6);
  const trunkMat = living(new THREE.MeshStandardMaterial({ map: TEX.bark, roughness: 0.95 }), { wakeColor: 0x2f8f5a, key: 'bark' });
  const canopyMat = twoSided(living(new THREE.MeshStandardMaterial({ map: TEX.leafCard, alphaTest: 0.5, roughness: 0.92, emissive: 0x082e18, emissiveIntensity: 0.12 }), { sway: true, wakeColor: 0x63ffd0, key: 'canopy' }));
  glowMats.push({ mat: canopyMat, day: 0.1, night: 0.45 });

  tiles.add({ geo: trunkGeo, mat: trunkMat, items: treePts, far: 2700, height: 46, castShadow: true,
    place: (d, p) => { d.position.set(p.x, p.h - 0.6, p.z); d.rotation.set(0, p.rot, 0); d.scale.setScalar(p.sc); } });
  tiles.add({ geo: canopyGeo, mat: canopyMat, items: treePts, far: 2700, height: 46, castShadow: true,
    place: (d, p) => { d.position.set(p.x, p.h + 13.4 * p.sc, p.z); d.rotation.set(0, p.rot, 0); if (p.ua < 1.9) d.scale.set(p.sc * p.cs * 1.5, p.sc * p.cs * 0.55, p.sc * p.cs * 1.5); else d.scale.setScalar(p.sc * p.cs); },
    colors: (c, p) => jitter(c.copy(TINTS[p.b]), 0.08) });
  for (let i = 0; i < treePts.length; i += 70) {
    const p = treePts[i];
    roosts.push(new THREE.Vector3(p.x, p.h + 13 * p.sc, p.z));
  }
  await yieldFrame(); onProgress(0.36);

  // ---------- Understory ----------
  const underPts = scatter(rng, FLORA.understory, (x, z, h) => {
    if (h < WORLD.waterY + 2 || h > 350 || slopeAt(x, z) > 0.6) return false;
    const g = groveAt(x, z) * BIOMES[biomeAt(x, z)].forest;
    return g > 0.22 && rng() < 0.85;
  }, 30);
  for (const p of underPts) { p.sc = randRange(rng, 0.35, 0.8); p.rot = rng() * TAU; }
  tiles.add({ geo: trunkGeo, mat: trunkMat, items: underPts, far: 1500, height: 24,
    place: (d, p) => { d.position.set(p.x, p.h - 0.4, p.z); d.rotation.set(0, p.rot, 0); d.scale.setScalar(p.sc); } });
  tiles.add({ geo: canopyGeo, mat: canopyMat, items: underPts, far: 1500, height: 24,
    place: (d, p) => { d.position.set(p.x, p.h + 13 * p.sc, p.z); d.rotation.set(0, p.rot, 0); d.scale.setScalar(p.sc * 1.15); },
    colors: (c, p) => jitter(c.copy(TINTS[p.b]).multiplyScalar(0.7), 0.07) });
  await yieldFrame(); onProgress(0.5);

  // ---------- Palms, mushrooms ----------
  const palmPts = scatter(rng, FLORA.palms, (x, z, h) => {
    const d = Math.abs(x - riverX(z));
    return h > WORLD.waterY + 0.5 && h < 70 && (d < 330 || biomeAt(x, z) === 6);
  });
  for (const p of palmPts) { p.sc = randRange(rng, 0.7, 1.6); p.rot = rng() * TAU; p.tilt = randRange(rng, -0.08, 0.08); }
  const palmTrunk = new THREE.CylinderGeometry(0.55, 1.2, 18, 6, 1, true); palmTrunk.translate(0, 9, 0);
  const frondGeo = leafCluster(mulberry32(5), 5.2, 5); frondGeo.scale(1.2, 0.95, 1.2);
  const frondMat = twoSided(living(new THREE.MeshStandardMaterial({ map: TEX.leafCard, alphaTest: 0.5, roughness: 0.88, emissive: 0x08381e, emissiveIntensity: 0.16 }), { sway: true, wakeColor: 0x63ffd0, key: 'frond' }));
  glowMats.push({ mat: frondMat, day: 0.12, night: 0.6 });
  tiles.add({ geo: palmTrunk, mat: trunkMat, items: palmPts, far: 1900, height: 32,
    place: (d, p) => { d.position.set(p.x, p.h, p.z); d.rotation.set(p.tilt, p.rot, p.tilt); d.scale.setScalar(p.sc); } });
  tiles.add({ geo: frondGeo, mat: frondMat, items: palmPts, far: 1900, height: 32,
    place: (d, p) => { d.position.set(p.x, p.h + 16.5 * p.sc, p.z); d.rotation.set(0, p.rot, 0); d.scale.setScalar(p.sc); },
    colors: (c, p) => jitter(c.copy(TINTS[p.b]), 0.06) });

  const shroomPts = scatter(rng, FLORA.mushrooms, (x, z, h) => h > WORLD.waterY + 1 && h < 210 && BIOMES[biomeAt(x, z)].shroom && groveAt(x, z) > 0.15);
  for (const p of shroomPts) { p.sc = randRange(rng, 0.7, 3.0); p.rot = rng() * TAU; p.hue = p.b === 7 ? 0.9 : (rng() < 0.5 ? 0.85 : 0.5); }
  const stemGeo = new THREE.CylinderGeometry(0.16, 0.3, 1.6, 5); stemGeo.translate(0, 0.8, 0);
  const capGeo = new THREE.SphereGeometry(0.9, 8, 6, 0, TAU, 0, Math.PI * 0.55); capGeo.translate(0, 1.5, 0);
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x9ab8c8, roughness: 0.8 });
  const capMat = living(new THREE.MeshStandardMaterial({ color: 0x3a1a4a, emissive: 0xff3fd4, emissiveIntensity: 0.3, roughness: 0.5 }), { wakeColor: 0xff8ae4, key: 'cap' });
  glowMats.push({ mat: capMat, day: 0.3, night: 1.9 });
  tiles.add({ geo: stemGeo, mat: stemMat, items: shroomPts, far: 950, height: 8,
    place: (d, p) => { d.position.set(p.x, p.h, p.z); d.rotation.set(0, p.rot, 0); d.scale.setScalar(p.sc); } });
  tiles.add({ geo: capGeo, mat: capMat, items: shroomPts, far: 950, height: 8,
    place: (d, p) => { d.position.set(p.x, p.h, p.z); d.rotation.set(0, p.rot, 0); d.scale.setScalar(p.sc); },
    colors: (c, p) => c.setHSL(p.hue, 0.9, 0.6) });
  await yieldFrame(); onProgress(0.64);

  // ---------- Undergrowth, reeds, water ----------
  const fernPts = scatter(rng, FLORA.ferns, (x, z, h) => {
    if (h < WORLD.waterY + 0.8 || h > 380 || slopeAt(x, z) > 0.62) return false;
    const b = biomeAt(x, z);
    if (b === 5) return rng() < 0.12;
    if (b === 4) return rng() < 0.25;
    return rng() < 0.35 + groveAt(x, z) * 0.65;
  }, 24);
  for (const p of fernPts) { p.sc = randRange(rng, 0.7, 2.4); p.rot = rng() * TAU; }
  const fp = new THREE.PlaneGeometry(2.8, 2.8); fp.translate(0, 1.4, 0);
  const fp2 = fp.clone(); fp2.rotateY(Math.PI / 2);
  const fernGeo = mergeParts([{ g: fp }, { g: fp2 }]);
  const fernMat = living(new THREE.MeshStandardMaterial({ map: TEX.fern, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9, emissive: 0x082c14, emissiveIntensity: 0.08 }), { sway: true, wakeColor: 0x63ffd0, key: 'fern' });
  glowMats.push({ mat: fernMat, day: 0.06, night: 0.4 });
  tiles.add({ geo: fernGeo, mat: fernMat, items: fernPts, far: 1250, height: 7,
    place: (d, p) => { d.position.set(p.x, p.h, p.z); d.rotation.set(0, p.rot, 0); d.scale.setScalar(p.sc); },
    colors: (c, p) => jitter(c.copy(FERNS[p.b]), 0.07) });

  const reedPts = scatter(rng, FLORA.reeds, (x, z, h) => {
    if (h < WORLD.waterY - 0.4 || h > WORLD.waterY + 2.4) return false;
    return biomeAt(x, z) === 6 || Math.abs(x - riverX(z)) < 250;
  });
  for (const p of reedPts) { p.sx = randRange(rng, 0.5, 0.9); p.sy = randRange(rng, 2.2, 3.8); p.rot = rng() * TAU; }
  const reedMat = living(new THREE.MeshStandardMaterial({ map: TEX.fern, alphaTest: 0.4, side: THREE.DoubleSide, color: 0x6fa87a, roughness: 0.9 }), { sway: true, wakeColor: 0x63ffd0, key: 'reed' });
  tiles.add({ geo: fernGeo, mat: reedMat, items: reedPts, far: 1050, height: 11,
    place: (d, p) => { d.position.set(p.x, p.h - 0.3, p.z); d.rotation.set(0, p.rot, 0); d.scale.set(p.sx, p.sy, p.sx); } });

  const lilyPts = [];
  let raft = 0;
  while (lilyPts.length < FLORA.lilies && raft < 6000) {
    raft++;
    const cx = randRange(rng, -3600, 3600), cz = randRange(rng, -3600, 3600);
    const ch = heightAt(cx, cz);
    if (ch > WORLD.waterY - 0.6 || ch < WORLD.waterY - 8) continue;
    if (biomeAt(cx, cz) !== 6 && Math.abs(cx - riverX(cz)) > 210) continue;
    const n = 12 + ((rng() * 14) | 0), rr = 12 + rng() * 18;
    for (let i = 0; i < n && lilyPts.length < FLORA.lilies; i++) {
      const a = rng() * TAU, r = Math.sqrt(rng()) * rr;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, h = heightAt(x, z);
      if (h < WORLD.waterY - 0.5 && h > WORLD.waterY - 9) lilyPts.push({ x, z, h, b: 6, sc: randRange(rng, 0.8, 2.6), rot: rng() * TAU });
    }
  }
  const lilyGeo = new THREE.CircleGeometry(1.8, 12); lilyGeo.rotateX(-Math.PI / 2);
  const lilyMat = living(new THREE.MeshStandardMaterial({ map: TEX.lily, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.75 }), { wakeColor: 0x35f0ff, key: 'lily' });
  tiles.add({ geo: lilyGeo, mat: lilyMat, items: lilyPts, far: 1150, height: 3,
    place: (d, p) => { d.position.set(p.x, WORLD.waterY + 0.14, p.z); d.rotation.set(0, p.rot, 0); d.scale.setScalar(p.sc); } });
  const lotusPts = lilyPts.filter((_, i) => i % 4 === 0);
  const lotusGeo = new THREE.ConeGeometry(0.4, 0.7, 5); lotusGeo.translate(0, 0.4, 0);
  const lotusMat = living(new THREE.MeshStandardMaterial({ color: 0xd98fb8, emissive: 0xff3fd4, emissiveIntensity: 0.25, roughness: 0.6 }), { wakeColor: 0xff8ae4, key: 'lotus' });
  glowMats.push({ mat: lotusMat, day: 0.2, night: 1.3 });
  tiles.add({ geo: lotusGeo, mat: lotusMat, items: lotusPts, far: 950, height: 3,
    place: (d, p) => { d.position.set(p.x, WORLD.waterY + 0.2, p.z); d.rotation.set(0, p.rot, 0); d.scale.setScalar(p.sc * 0.7); } });
  await yieldFrame(); onProgress(0.76);

  // ---------- Rock, frost pines, hanging vines ----------
  const rockPts = scatter(rng, FLORA.boulders, (x, z, h) => {
    const b = biomeAt(x, z);
    return h > WORLD.waterY && (b === 4 || b === 5 || slopeAt(x, z) > 0.5);
  });
  for (const p of rockPts) { p.s = randRange(rng, 1.4, 7); p.sy = randRange(rng, 0.6, 1); p.rot = rng() * TAU; }
  const rockGeo = new THREE.IcosahedronGeometry(1, 0);
  const rockMat = new THREE.MeshStandardMaterial({ map: TEX.rock, roughness: 0.95, flatShading: true });
  tiles.add({ geo: rockGeo, mat: rockMat, items: rockPts, far: 2300, height: 14, castShadow: true,
    place: (d, p) => { d.position.set(p.x, p.h + p.s * 0.25, p.z); d.rotation.set(p.rot, p.rot * 0.7, p.rot * 0.3); d.scale.set(p.s, p.s * p.sy, p.s); } });

  const pinePts = scatter(rng, FLORA.pines, (x, z, h) => biomeAt(x, z) === 5 && h > 150 && h < 330 && slopeAt(x, z) < 0.5);
  for (const p of pinePts) { p.sc = randRange(rng, 0.7, 1.6); p.rot = rng() * TAU; }
  const pineGeo = new THREE.ConeGeometry(2.8, 10, 6); pineGeo.translate(0, 6.5, 0);
  const pineMat = new THREE.MeshStandardMaterial({ map: TEX.leaf, color: 0x9fb8c8, roughness: 0.9 });
  tiles.add({ geo: trunkGeo, mat: trunkMat, items: pinePts, far: 1900, height: 22,
    place: (d, p) => { d.position.set(p.x, p.h - 1, p.z); d.rotation.set(0, p.rot, 0); d.scale.setScalar(p.sc * 0.45); } });
  tiles.add({ geo: pineGeo, mat: pineMat, items: pinePts, far: 1900, height: 22,
    place: (d, p) => { d.position.set(p.x, p.h, p.z); d.rotation.set(0, p.rot, 0); d.scale.setScalar(p.sc); } });

  const vinePts = scatter(rng, FLORA.vines, (x, z, h) => {
    if (h < WORLD.waterY + 2 || h > 190) return false;
    const b = biomeAt(x, z);
    return (b === 0 || b === 3 || b === 6 || b === 7) && groveAt(x, z) > 0.3;
  }, 24);
  for (const p of vinePts) { p.top = p.h + randRange(rng, 14, 34); p.len = randRange(rng, 6, 19); p.tilt = randRange(rng, -0.1, 0.1); }
  const vineGeo = new THREE.CylinderGeometry(0.05, 0.13, 1, 4); vineGeo.translate(0, -0.5, 0);
  const vineMat = living(new THREE.MeshStandardMaterial({ color: 0x3f7a34, roughness: 0.9, emissive: 0x082c14, emissiveIntensity: 0.08 }), { sway: true, wakeColor: 0x63ffd0, key: 'vine' });
  glowMats.push({ mat: vineMat, day: 0.06, night: 0.34 });
  tiles.add({ geo: vineGeo, mat: vineMat, items: vinePts, far: 1450, height: 40,
    place: (d, p) => { d.position.set(p.x, p.top, p.z); d.rotation.set(p.tilt, 0, p.tilt); d.scale.set(1, p.len, 1); } });
  await yieldFrame(); onProgress(0.86);

  // ---------- Spirit trees ----------
  const spiritTrees = [];
  for (const site of SITES.trees) {
    const y = Math.max(heightAt(site.x, site.z), WORLD.waterY + 1);
    const g = new THREE.Group();
    g.position.set(site.x, y, site.z);
    const prof = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      prof.push(new THREE.Vector2(2.4 + (1 - t) * (1 - t) * 9 + Math.sin(t * 9) * 0.5, t * 78));
    }
    const trunk = new THREE.Mesh(new THREE.LatheGeometry(prof, 10), new THREE.MeshStandardMaterial({ map: TEX.bark, color: 0x8a7ab8, roughness: 0.9 }));
    trunk.castShadow = true;
    g.add(trunk);
    const canopyMatT = living(new THREE.MeshStandardMaterial({ map: TEX.leaf, color: 0x9ff8e8, emissive: 0x1d6b5a, emissiveIntensity: 0.45, roughness: 0.85 }), { wakeColor: 0x9ff8ff, key: 'spirit' + spiritTrees.length });
    for (let i = 0; i < 7; i++) {
      const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(i < 5 ? 18 : 12, 0), canopyMatT);
      const a = (i / 5) * TAU;
      blob.position.set(Math.cos(a) * (i < 5 ? 12 : 18), 76 + (i % 3) * 6, Math.sin(a) * (i < 5 ? 12 : 18));
      blob.scale.set(1, 0.62, 1);
      blob.castShadow = true;
      g.add(blob);
    }
    const tendrilMat = new THREE.MeshStandardMaterial({ color: 0x2a4a5a, emissive: 0x9ff8ff, emissiveIntensity: 1.1, roughness: 0.6 });
    const tendrilGeo = new THREE.CylinderGeometry(0.06, 0.16, 1, 4); tendrilGeo.translate(0, -0.5, 0);
    const tendrils = new THREE.InstancedMesh(tendrilGeo, tendrilMat, 72);
    tendrils.frustumCulled = false;
    for (let i = 0; i < 72; i++) {
      const a = rng() * TAU, r = 6 + rng() * 20;
      dummy.position.set(Math.cos(a) * r, 72 + rng() * 6, Math.sin(a) * r);
      dummy.rotation.set(randRange(rng, -0.12, 0.12), 0, randRange(rng, -0.12, 0.12));
      dummy.scale.set(1, randRange(rng, 10, 26), 1);
      dummy.updateMatrix();
      tendrils.setMatrixAt(i, dummy.matrix);
    }
    tendrils.instanceMatrix.needsUpdate = true;
    g.add(tendrils);
    const aura = new THREE.Mesh(new THREE.RingGeometry(58, 61, 48), new THREE.MeshBasicMaterial({ color: 0x38f2ff, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false }));
    aura.rotation.x = -Math.PI / 2; aura.position.y = 0.6;
    g.add(aura);
    group.add(g);
    spiritTrees.push({ pos: new THREE.Vector3(site.x, y, site.z), name: site.name, group: g, aura, tendrilMat, canopyMat: canopyMatT, hp: 100, dimT: 0 });
    colliders.push({ kind: 'cyl', x: site.x, z: site.z, y0: y - 3, y1: y + 78, rBase: 11.4, rTop: 2.4, curve: 2 });
  }
  await yieldFrame(); onProgress(0.93);

  // ---------- Spores & ground glow ----------
  function glowPoints(count, place, size, drift, maxPx) {
    const pos = new Float32Array(count * 3), seed = new Float32Array(count);
    for (let i = 0; i < count; i++) { const p = place(i); pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z; seed[i] = rng() * 100; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const uni = { uTime: { value: 0 }, uOpacity: { value: 0.5 }, uScale: { value: 600 }, uMap: { value: drift ? TEX.spore : TEX.sprite }, uDrift: { value: drift ? 1 : 0 }, uSize: { value: size }, uMaxPx: { value: maxPx } };
    const mat = new THREE.ShaderMaterial({
      uniforms: uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute float aSeed;
        uniform float uTime, uScale, uDrift, uSize, uMaxPx;
        varying float vA; varying vec3 vC;
        void main(){
          vec3 p = position;
          p.x += sin(uTime*0.25 + aSeed*17.0)*3.0*uDrift;
          p.y += sin(uTime*0.18 + aSeed*29.0)*2.2*uDrift;
          p.z += cos(uTime*0.21 + aSeed*23.0)*3.0*uDrift;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float d = max(0.1, -mv.z);
          gl_PointSize = min(uMaxPx, uSize * uScale / d);
          vA = (0.55 + 0.45*sin(uTime*0.8 + aSeed*40.0)) * smoothstep(2.0, 14.0, d);
          vC = mix(vec3(0.5,1.0,1.0), vec3(1.0,0.6,0.95), step(0.6, fract(aSeed*0.37)));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D uMap; uniform float uOpacity;
        varying float vA; varying vec3 vC;
        void main(){
          vec4 t = texture2D(uMap, gl_PointCoord);
          float a = t.a * vA * uOpacity;
          if (a < 0.02) discard;
          gl_FragColor = vec4(vC * t.rgb, a);
        }`
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    group.add(pts);
    return { pts, uni, cap: count };
  }
  const spores = glowPoints(1100, () => {
    const t = spiritTrees[(rng() * spiritTrees.length) | 0];
    return { x: t.pos.x + randRange(rng, -170, 170), y: t.pos.y + randRange(rng, 8, 110), z: t.pos.z + randRange(rng, -170, 170) };
  }, 0.8, true, 22);
  const dry = fernPts.filter(p => p.h > WORLD.waterY + 1.2);
  const glowDots = glowPoints(2600, () => {
    const p = dry[(rng() * dry.length) | 0] || { x: 0, h: 20, z: 0 };
    return { x: p.x + randRange(rng, -4, 4), y: p.h + 0.5, z: p.z + randRange(rng, -4, 4) };
  }, 0.35, false, 10);

  // ---------- Spirit seeds ----------
  const seedPts = scatter(rng, 72, (x, z, h) => h > WORLD.waterY - 2 && h < 220);
  const seedMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.55, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 2.2, 2.0) }), Math.max(1, seedPts.length));
  seedMesh.frustumCulled = false;
  group.add(seedMesh);
  const seeds = seedPts.map(p => ({ pos: new THREE.Vector3(p.x, Math.max(p.h, WORLD.waterY) + randRange(rng, 6, 30), p.z), base: null, active: true, respawn: 0, phase: rng() * TAU }));
  seeds.forEach(s => s.base = s.pos.clone());

  let elapsed = 0;
  return {
    group, spiritTrees, colliders, tiles, roosts, giants, titanPts, treePts,
    seeds: {
      list: seeds,
      update(dt, t, playerPos, playing) {
        let n = 0;
        for (const s of seeds) {
          if (!s.active) { s.respawn -= dt; if (s.respawn <= 0) { s.active = true; s.pos.copy(s.base); } continue; }
          s.pos.y = s.base.y + Math.sin(t * 1.2 + s.phase) * 1.4;
          if (playing && playerPos) {
            const d = s.pos.distanceTo(playerPos);
            if (d < 20) s.pos.lerp(playerPos, Math.min(1, 6 * dt / Math.max(d, 1)) * d * 0.3);
            if (d < 6.5) { s.active = false; s.respawn = 45; Bus.emit('seed', { pos: s.pos.clone() }); continue; }
          }
          dummy.position.copy(s.pos);
          dummy.rotation.set(0, t * 1.5 + s.phase, 0);
          dummy.scale.setScalar(1 + Math.sin(t * 3 + s.phase) * 0.15);
          dummy.updateMatrix();
          seedMesh.setMatrixAt(n++, dummy.matrix);
        }
        seedMesh.count = n;
        seedMesh.instanceMatrix.needsUpdate = true;
      }
    },
    setDensity(f, sporeF) {
      tiles.setDensity(f);
      // Titans are landmarks with colliders — never density-culled.
      spores.pts.geometry.setDrawRange(0, Math.round(spores.cap * sporeF));
      glowDots.pts.geometry.setDrawRange(0, Math.round(glowDots.cap * sporeF));
    },
    setPointScale(v) { spores.uni.uScale.value = v; glowDots.uni.uScale.value = v; },
    update(dt, t, night, camera, playerPos) {
      elapsed += dt;
      windU.value = elapsed;
      tiles.update(camera, playerPos);
      spores.uni.uTime.value = elapsed; glowDots.uni.uTime.value = elapsed;
      spores.uni.uOpacity.value = 0.22 + night * 0.5;
      glowDots.uni.uOpacity.value = 0.08 + night * 0.55;
      for (const g of glowMats) g.mat.emissiveIntensity = g.day + (g.night - g.day) * night;
      for (const tr of spiritTrees) {
        tr.dimT = Math.max(0, tr.dimT - dt);
        const dim = tr.dimT > 0 ? 0.25 : 1;
        tr.tendrilMat.emissiveIntensity = (1.1 + night * 1.9) * dim;
        tr.canopyMat.emissiveIntensity = (0.35 + night * 0.7) * dim;
        tr.aura.material.opacity = (0.07 + night * 0.09) * dim + Math.sin(elapsed * 2) * 0.02;
      }
    }
  };
}
