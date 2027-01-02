// Landmarks of the living world: titans, spirit trees, spirit seeds — plus the
// streamed forest that fills everything between them.
import * as THREE from 'three';
import { WORLD, STRETCH, SITES, BIOMES, FLORA, SPAWN, PASS3_TUNE, PASS4_TUNE } from '../config.js';
import { heightAt, slopeAt, groveAt, biomeAt } from './terrain.js';
import { TEX } from '../utils/textures.js';
import { mulberry32, randRange, clamp, lerp, TAU } from '../utils/math.js';
import { RING_PATH, cliffSide, riverDist, clearingAt } from './kinglor.js';
import { Bus } from '../state.js';
import { Geo, FOL, CELL, crown, strand, foliageMaterial, foliageAtlas, bio, setBio } from './foliage.js';
import { buildForest } from './forest.js';
import { nearWall, inFall, GREAT_TREES } from './plateau.js';
import { GREAT_ARCHES } from './crags.js';

const dummy = new THREE.Object3D();

// Titan archetype. Trunk radius profile is shared verbatim with its collider.
const TITAN_R_TOP = 0.32, TITAN_R_SPAN = 0.95, TITAN_R_CURVE = 2.3;
const HERO_HT = 168, HERO_R = 15, HERO_TOP = 0.46, HERO_SPAN = 0.85;   // the colossi, in the model's own units
const BARK = [0.36, 0.29, 0.22];
function titan(seed, variant, near) {
  const rng = mulberry32(seed);
  const Ht = 100, baseR = 10 + variant * 2.5;
  const G = new Geo();
  const sides = near ? 11 : 7, segs = near ? 9 : 4;
  const pts = [], radii = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    pts.push([0, t * Ht, 0]);
    radii.push(baseR * (TITAN_R_TOP + TITAN_R_SPAN * Math.pow(1 - t, TITAN_R_CURVE)));
  }
  G.tube(pts, radii, sides, BARK);
  const leafN = near ? 1 : 0.19, big = near ? 1 : 2.1;
  for (let i = 0; i < 7; i++) {                       // buttress roots
    const a = (i / 7) * TAU + rng() * 0.35, len = 26 + rng() * 20;
    const c = Math.cos(a), s = Math.sin(a);
    G.tube([[c * baseR * 0.4, 17, s * baseR * 0.4], [c * (baseR + len * 0.35), 4, s * (baseR + len * 0.35)], [c * (baseR + len * 0.8), -4, s * (baseR + len * 0.8)]], [3.6, 2.2, 0.7], 4, BARK);
  }
  const tips = [];
  for (let i = 0; i < 7; i++) {                   // limbs carrying their own crowns
    const a = (i / 7) * TAU + rng() * 0.5, y = Ht * (0.48 + rng() * 0.34), len = 34 + rng() * 28;
    const c = Math.cos(a), s = Math.sin(a);
    const tip = [c * len * 0.9, y + len * (0.32 + rng() * 0.2), s * len * 0.9];
    G.tube([[c * 3, y, s * 3], [c * len * 0.5, y + len * 0.12, s * len * 0.5], tip], [2.8, 1.9, 0.8], near ? 6 : 4, BARK);
    tips.push(tip);
    crown(G, rng, { c: tip, rx: 18 + rng() * 7, ry: 9 + rng() * 3, n: Math.round(52 * leafN), size: 4.8 * big, under: 0.3, sway: 0.5, glowEvery: near ? 17 : 0 });
    if (near) for (let k = 0; k < 7; k++) {
      const u = 0.35 + rng() * 0.65, r = len * 0.9 * u;
      strand(G, [c * r + (rng() - 0.5) * 8, y + (tip[1] - y) * u * u - 1, s * r + (rng() - 0.5) * 8], 12 + rng() * 30, 2.2, { v: 0.6, sway: 1.4, glow: k === 0 ? 0.25 : 0 });
    }
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 4) * TAU + rng(), r = i < 4 ? 17 : 0;
    crown(G, rng, { c: [Math.cos(a) * r, Ht + 2 + rng() * 9 + (i === 4 ? 12 : 0), Math.sin(a) * r], rx: 24 + rng() * 8, ry: 13 + rng() * 4, n: Math.round(70 * leafN), size: 5.6 * big, under: 0.35, sway: 0.6, glowEvery: near ? 17 : 0 });
  }
  if (near) {
    const r2 = mulberry32(seed + 900);
    G.layer();
    for (const [x, y, z] of tips) {
      crown(G, r2, { c: [x * 0.86, y - 9, z * 0.86], rx: 13, ry: 4, n: Math.round(14), size: 4.2, under: 0.5, sway: 0.5, shade: 0.62 });
      crown(G, r2, { c: [x + (r2() - 0.5) * 14, y + 8, z + (r2() - 0.5) * 14], rx: 10, ry: 3.5, n: Math.round(12), size: 3.4, under: 0.1, sway: 0.6, shade: 1.3 });
      for (let i = 0; i < 4; i++) {
        const a = r2() * TAU, q = 4 + r2() * 14;
        strand(G, [x + Math.cos(a) * q, y - 5, z + Math.sin(a) * q], 20 + r2() * 34, 1.1, { v: 0.5 + r2() * 0.3, sway: 1.7, glow: i === 0 && r2() < 0.4 ? 0.5 : 0 });
      }
    }
  }
  return { geo: G.build(), baseR, Ht, top: TITAN_R_TOP, span: TITAN_R_SPAN };
}

// The colossi: a fluted, buttressed column carrying tier upon tier of flat boughs, each
// as broad as a whole ordinary crown. The stacked tiers with sky between them, and leaf
// that stays small against the whole, are what make one read as enormous.
function colossus(near) {
  const rng = mulberry32(44), G = new Geo(), Ht = HERO_HT, baseR = HERO_R;
  const radius = (t) => baseR * (HERO_TOP + HERO_SPAN * Math.pow(1 - t, TITAN_R_CURVE));
  const segs = near ? 14 : 5, pts = [], radii = [];
  for (let i = 0; i <= segs; i++) { const t = i / segs; pts.push([0, t * Ht, 0]); radii.push(radius(t)); }
  G.tube(pts, radii, near ? 16 : 7, BARK);
  for (let i = 0; i < 9; i++) {                       // buttress fins running far out from the foot
    const a = (i / 9) * TAU + rng() * 0.35, len = 36 + rng() * 30, c = Math.cos(a), s = Math.sin(a);
    const mid = baseR * 1.05 + len * 0.25, end = baseR + len * 0.85;
    G.tube([[c * baseR * 0.7, 34 + rng() * 14, s * baseR * 0.7], [c * mid, 9, s * mid], [c * end, -4, s * end]], [5.4, 3.6, 1], near ? 6 : 4, BARK);
  }
  if (near) for (let i = 0; i < 7; i++) {             // braided stems wound up the bole
    const a0 = (i / 7) * TAU + rng() * 0.5, twist = (rng() < 0.5 ? -1 : 1) * (1.2 + rng());
    const p = [], r = [];
    for (let k = 0; k <= 9; k++) {
      const t = k / 9 * 0.88, a = a0 + twist * t, q = radius(t) * 0.97;
      p.push([Math.cos(a) * q, t * Ht, Math.sin(a) * q]); r.push(2.8 * (1 - t) + 0.9);
    }
    G.tube(p, r, 5, BARK);
  }
  const pads = [];                                    // [x, y, z, radius] of each table of leaf
  for (const [at, count, reach, wide] of [[0.47, 5, 72, 23], [0.65, 5, 60, 22], [0.81, 4, 46, 20]]) {
    const turn = rng() * TAU;
    for (let i = 0; i < count; i++) {
      const a = turn + (i / count) * TAU + rng() * 0.35, c = Math.cos(a), s = Math.sin(a);
      const y = Ht * (at + (rng() - 0.5) * 0.04), len = reach * (0.82 + rng() * 0.3);
      const tip = [c * len, y + len * (0.1 + rng() * 0.1), s * len];
      G.tube([[c * 4, y - 7, s * 4], [c * len * 0.5, y + len * 0.03, s * len * 0.5], tip], [5, 3, 1.2], near ? 7 : 4, BARK);
      pads.push([tip[0], tip[1], tip[2], wide * (0.85 + rng() * 0.3)]);
    }
  }
  for (let i = 0; i < 6; i++) {                       // the head
    const a = (i / 5) * TAU + rng(), q = i < 5 ? 28 : 0;
    pads.push([Math.cos(a) * q, Ht + (i < 5 ? 1 + rng() * 10 : 23), Math.sin(a) * q, 26 + rng() * 7]);
  }
  for (const [x, y, z, w] of pads) {
    crown(G, rng, { c: [x, y + 2, z], rx: w, ry: w * 0.34, n: near ? 96 : 17, size: near ? 3.5 : 8.6, under: 0.24, sway: 0.5, glowEvery: near ? 23 : 0 });
  }
  if (near) {
    G.layer();
    for (const [x, y, z, w] of pads) {
      for (let k = 0; k < 4; k++) {                   // ragged sprays round the rim, light and dark
        const a = rng() * TAU, q = w * (0.72 + rng() * 0.4);
        crown(G, rng, { c: [x + Math.cos(a) * q, y + (rng() - 0.5) * 6, z + Math.sin(a) * q], rx: w * 0.32, ry: w * 0.14, n: 15, size: 2.7, under: 0.3, sway: 0.6, shade: k % 2 ? 1.28 : 0.72 });
      }
      for (let k = 0; k < 9; k++) {                   // curtains that would reach the ground on a lesser tree
        const a = rng() * TAU, q = Math.sqrt(rng()) * w;
        strand(G, [x + Math.cos(a) * q, y - 1, z + Math.sin(a) * q], 14 + rng() * 46, 1.25, { v: 0.5 + rng() * 0.25, sway: 1.5, glow: k === 0 && rng() < 0.5 ? 0.4 : 0 });
      }
    }
  }
  return { geo: G.build(), baseR, Ht, top: HERO_TOP, span: HERO_SPAN };
}

export async function buildFlora(scene, onProgress, yieldFrame, skyFloor = () => Infinity) {
  const rng = mulberry32(4242);
  const group = new THREE.Group();
  scene.add(group);
  const colliders = [];
  const giants = [];

  // ---------- Titans ----------
  const titanPts = [];
  const half = WORLD.half;
  const ringGap = (x, z) => RING_PATH.slice(1).reduce((low, [bx, bz], i) => {
    const [ax, az] = RING_PATH[i], dx = bx - ax, dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    return Math.min(low, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }, Infinity);
  // how much of the ground about a spot can carry forest (0..1)
  const wooded = (x, z) => {
    let n = 0;
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * TAU, r = i % 2 ? 160 : 290, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, h = heightAt(px, pz);
      if (h > WORLD.waterY + 2 && h < 170 && riverDist(px, pz) > 40 && clearingAt(px, pz) < 0.1 && groveAt(px, pz) > 0.4) n++;
    }
    return n / 16;
  };
  // a few hometrees standing in view of the first take-off. The marked ones are to be
  // colossi, and look further for a spot that can take one.
  // (plan metres: the last four stand close about the take-off itself)
  for (const [px, pz, sc, claim] of [[-1330, -1068, 1.4, true], [-607, -606, 1.4, true], [-1545, 86, 1.4, true],
    [-330, -1010, 1.25, true], [470, -760, 1.5, true], [-520, -350, 1.15], [260, 90, 1.4],
    [-1096, -1567, 1.16], [-336, -2009, 1.39], [-580, -2464, 1.63], [-1149, -2466, 1.75]]) {
    const cx = px * STRETCH, cz = pz * STRETCH;
    for (let i = 0; i < (claim ? 220 : 60); i++) {
      const x = cx + Math.cos(i * 2.4) * i * 3, z = cz + Math.sin(i * 2.4) * i * 3, h = heightAt(x, z);
      if (h < WORLD.waterY + 3 || h > 220 || slopeAt(x, z) > 0.55) continue;
      if (claim && (groveAt(x, z) < 0.45 || ringGap(x, z) < 240 || nearWall(x, z, 90) || inFall(x, z, 90) || [...SITES.trees, ...SITES.bases].some(s => Math.hypot(x - s.x, z - s.z) < 360))) continue;
      titanPts.push({ x, z, h, b: biomeAt(x, z), v: titanPts.length % 3, sc, rot: rng() * TAU, claim });
      break;
    }
  }
  const homeCount = titanPts.length;
  // a few more than asked for: the heroes clear their own ground afterwards
  for (let guard = 0; titanPts.length < FLORA.giants + 44 && guard < 900000; guard++) {
    const x = randRange(rng, -half + 900, half - 900), z = randRange(rng, -half + 900, half - 900);
    const h = heightAt(x, z);
    if (h < WORLD.waterY + 3 || h > 220 || slopeAt(x, z) > 0.55) continue;
    const b = biomeAt(x, z);
    if (!(b === 0 || b === 3 || b === 6 || b === 7)) continue;
    if (groveAt(x, z) < 0.4) continue;
    if (titanPts.some(p => (p.x - x) ** 2 + (p.z - z) ** 2 < 178 * 178)) continue;
    if (nearWall(x, z, 70) || inFall(x, z, 60) || GREAT_TREES.some(t => Math.hypot(x - t.x, z - t.z) < 440)) continue;
    if (SITES.trees.some(s => Math.hypot(x - s.x, z - s.z) < 130) || SITES.bases.some(s => Math.hypot(x - s.x, z - s.z) < 170)) continue;
    titanPts.push({ x, z, h, b, v: titanPts.length % 3, sc: randRange(rng, 1.05, 1.7), rot: rng() * TAU });
  }
  await yieldFrame(); onProgress(0.4);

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
    const trunk = new THREE.Mesh(new THREE.LatheGeometry(prof, 10), new THREE.MeshStandardMaterial({ map: TEX.bark, color: 0xd8ccff, emissive: 0x14262e, roughness: 0.9 }));
    trunk.castShadow = true;
    g.add(trunk);
    const canopyMatT = new THREE.MeshStandardMaterial({ map: foliageAtlas(), vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, color: 0xaefff0, emissive: 0x1d8a74, emissiveMap: foliageAtlas(), emissiveIntensity: 0.6, roughness: 0.85 });
    // the crown's own light follows its leaves: dim inside, bright at the tips
    canopyMatT.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance *= vColor.rgb * vColor.rgb;`);
    };
    canopyMatT.customProgramCacheKey = () => 'spiritCrown';
    const SG = new Geo(), sr = mulberry32(60 + spiritTrees.length);
    for (let i = 0; i < 7; i++) {
      const a = (i / 5) * TAU, rad = i < 5 ? 13 : 20;
      crown(SG, sr, { c: [Math.cos(a) * rad, 76 + (i % 3) * 6, Math.sin(a) * rad], rx: i < 5 ? 19 : 13, ry: i < 5 ? 12 : 9, n: i < 5 ? 80 : 45, size: 4.2, under: 0.3 });
    }
    const s2 = mulberry32(160 + spiritTrees.length);
    SG.layer();
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * TAU + s2() * 0.4, rad = 10 + s2() * 19;
      if (i % 2) crown(SG, s2, { c: [Math.cos(a) * rad * 0.6, 72 + s2() * 6, Math.sin(a) * rad * 0.6], rx: 10, ry: 5, n: 22, size: 3.6, under: 0.6, shade: 0.6 });
      else crown(SG, s2, { c: [Math.cos(a) * rad, 86 + s2() * 10, Math.sin(a) * rad], rx: 8, ry: 4.5, n: 12, size: 2.8, under: 0.1, shade: 1.12 });
      for (let k = 0; k < 3; k++) {
        const b = a + (s2() - 0.5) * 0.5, q = rad * (0.8 + s2() * 0.45);
        strand(SG, [Math.cos(b) * q, 74 + s2() * 8, Math.sin(b) * q], 12 + s2() * 24, 0.8, { v: 0.42 + s2() * 0.3 });
      }
    }
    const blobs = new THREE.Mesh(SG.build(), canopyMatT);
    blobs.castShadow = true;
    g.add(blobs);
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
    // a second, finer fall of tendrils further out, and a bead of light at every tip
    const fine = new THREE.InstancedMesh(tendrilGeo, tendrilMat, 60), beads = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.34, 0), tendrilMat, 132);
    fine.frustumCulled = beads.frustumCulled = false;
    const tipM = new THREE.Matrix4(), end = new THREE.Vector3();
    for (let i = 0; i < 72; i++) {
      tendrils.getMatrixAt(i, tipM);
      beads.setMatrixAt(i, tipM.makeTranslation(end.set(0, -1, 0).applyMatrix4(tipM)));
    }
    const s3 = mulberry32(260 + spiritTrees.length);
    for (let i = 0; i < 60; i++) {
      const a = s3() * TAU, r = 18 + s3() * 17;
      dummy.position.set(Math.cos(a) * r, 68 + s3() * 12, Math.sin(a) * r);
      dummy.rotation.set(randRange(s3, -0.16, 0.16), 0, randRange(s3, -0.16, 0.16));
      dummy.scale.set(0.55, randRange(s3, 8, 40), 0.55);
      dummy.updateMatrix();
      fine.setMatrixAt(i, dummy.matrix);
      beads.setMatrixAt(72 + i, tipM.makeTranslation(end.set(0, -1, 0).applyMatrix4(dummy.matrix)));
    }
    g.add(fine, beads);
    const aura = new THREE.Mesh(new THREE.RingGeometry(58, 61, 48), new THREE.MeshBasicMaterial({ color: 0x38f2ff, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false }));
    aura.rotation.x = -Math.PI / 2; aura.position.y = 0.6;
    g.add(aura);
    group.add(g);
    spiritTrees.push({ pos: new THREE.Vector3(site.x, y, site.z), name: site.name, group: g, drift: [tendrils, fine, beads], aura, tendrilMat, canopyMat: canopyMatT, trunkMat: trunk.material, hp: 100, dimT: 0 });
    colliders.push({ kind: 'cyl', x: site.x, z: site.z, y0: y - 3, y1: y + 78, rBase: 11.4, rTop: 2.4, curve: 2 });
  }
  await yieldFrame(); onProgress(0.93);


  function glowPoints(count, place, size, drift, maxPx, { rise = 0, box = null } = {}) {
    const pos = new Float32Array(count * 3), seed = new Float32Array(count);
    for (let i = 0; i < count; i++) { const p = place(i); pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z; seed[i] = rng() * 100; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const uni = { uTime: { value: 0 }, uOpacity: { value: 0.5 }, uScale: { value: 600 }, uMap: { value: drift ? TEX.spore : TEX.sprite }, uDrift: { value: drift ? 1 : 0 }, uSize: { value: size }, uMaxPx: { value: maxPx },
      uRise: { value: rise }, uWrap: { value: box ? 1 : 0 }, uBox: { value: new THREE.Vector3(...(box || [1, 1, 1])) }, uCentre: { value: new THREE.Vector3() } };
    const mat = new THREE.ShaderMaterial({
      uniforms: uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute float aSeed;
        uniform float uTime, uScale, uDrift, uSize, uMaxPx, uRise, uWrap;
        uniform vec3 uBox, uCentre;
        varying float vA; varying vec3 vC;
        void main(){
          vec3 p = position;
          p.x += sin(uTime*0.25 + aSeed*17.0)*3.0*uDrift;
          p.y += sin(uTime*0.18 + aSeed*29.0)*2.2*uDrift;
          p.z += cos(uTime*0.21 + aSeed*23.0)*3.0*uDrift;
          // motes hang in the air and wrap around the rider, out of sight at the edges
          float edge = 1.0;
          if (uWrap > 0.5) {
            p = mod(p - uCentre + uBox, uBox*2.0) - uBox + uCentre;
            vec3 q = abs(p - uCentre) / uBox;
            edge = 1.0 - smoothstep(0.7, 1.0, max(q.x, max(q.y, q.z)));
          }
          // spores lift slowly, fade, and begin again
          float f = fract(uTime*(0.014 + fract(aSeed*0.07)*0.014) + aSeed*0.61);
          p.y += (f - 0.5) * 30.0 * uRise;
          edge *= mix(1.0, smoothstep(0.0, 0.18, f) * smoothstep(1.0, 0.75, f), min(uRise, 1.0));
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float d = max(0.1, -mv.z);
          gl_PointSize = min(uMaxPx, uSize * uScale / d);
          vA = (0.6 + 0.4*sin(uTime*(0.45 + fract(aSeed*0.13)*0.9) + aSeed*40.0)) * smoothstep(2.0, 14.0, d) * edge;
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

  const spores = glowPoints(1400, () => {
    const t = spiritTrees[(rng() * spiritTrees.length) | 0];
    return { x: t.pos.x + randRange(rng, -170, 170), y: t.pos.y + randRange(rng, 8, 110), z: t.pos.z + randRange(rng, -170, 170) };
  }, 0.8, true, 22, { rise: 1 });
  // drifting motes that follow the rider through the jungle
  const motes = glowPoints(900, () => ({ x: randRange(rng, -200, 200), y: randRange(rng, -60, 60), z: randRange(rng, -200, 200) }), 0.55, true, 12, { box: [200, 60, 200] });

  // ---------- Spirit seeds ----------
  const seedPts = [];
  for (let guard = 0; seedPts.length < FLORA.seeds && guard < 40000; guard++) {
    const x = randRange(rng, -half + 1200, half - 1200), z = randRange(rng, -half + 1200, half - 1200), h = heightAt(x, z);
    if (h > WORLD.waterY - 2 && h < 220) seedPts.push({ x, z, h });
  }
  const seedMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.55, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 2.2, 2.0) }), Math.max(1, seedPts.length));
  seedMesh.frustumCulled = false;
  group.add(seedMesh);
  const seeds = seedPts.map(p => ({ pos: new THREE.Vector3(p.x, Math.max(p.h, WORLD.waterY) + randRange(rng, 6, 30), p.z), base: null, active: true, respawn: 0, phase: rng() * TAU }));
  seeds.forEach(s => s.base = s.pos.clone());

  // ---------- hero titans: a few stand far above the rest ----------
  // Chosen last, well apart, so none swallows a ring, a seed, a spirit tree or a
  // camp, or runs up into the floating rock.
  const H = PASS4_TUNE.scale.hero;
  // not straddling the great arches
  const onArch = (x, z, r) => GREAT_ARCHES.some(a => {
    const t = clamp(((x - a.x + a.dx) * a.dx + (z - a.z + a.dz) * a.dz) / (2 * (a.dx * a.dx + a.dz * a.dz) || 1), 0, 1);
    return Math.hypot(x - a.x + a.dx - 2 * a.dx * t, z - a.z + a.dz - 2 * a.dz * t) < r + a.thick * 2;
  });
  for (const p of titanPts) p.sy = p.sc;
  const heroes = [];
  // The ones in view of the first take-off get first claim, then Kinglor, where the
  // canopy sea is there to measure them against; the other countries share the rest.
  const mixed = titanPts.map((p, i) => i).slice(homeCount).sort((a, b) => (a * 0.618) % 1 - (b * 0.618) % 1);
  const inKinglor = (i) => cliffSide(titanPts[i].x, titanPts[i].z) < -200 * STRETCH;
  const order = titanPts.map((p, i) => i).filter(i => titanPts[i].claim).concat(mixed.filter(inKinglor), mixed.filter(i => !inKinglor(i)));
  for (const i of order) {
    if (!(H > 0) || heroes.length >= 40) break;
    const p = titanPts[i];
    if (heroes.length >= 30 && inKinglor(i)) continue;
    if (inKinglor(i) && !p.claim && wooded(p.x, p.z) < 0.45) continue;
    if (heroes.some(o => Math.hypot(o.x - p.x, o.z - p.z) < 900)) continue;
    const u = (i * 0.618) % 1, w = (i * 0.381) % 1;
    const sc = lerp(p.sc, 2.4 + u * 0.45, H), sy = lerp(p.sc, (2.4 + u * 0.45) * (0.98 + w * 0.2), H);
    const trunk = HERO_R * sc * (HERO_TOP + HERO_SPAN), top = p.h + (HERO_HT + 36) * sy;
    const clear = (x, z, r) => Math.hypot(x - p.x, z - p.z) > r;
    if (ringGap(p.x, p.z) < trunk + 90 || !clear(SPAWN.x, SPAWN.z, 600) || onArch(p.x, p.z, trunk + 60)) continue;
    if (!SITES.trees.every(s => clear(s.x, s.z, 340)) || !SITES.bases.every(s => clear(s.x, s.z, 340))) continue;
    if (!GREAT_TREES.every(t => clear(t.x, t.z, 650))) continue;
    if (seedPts.some(s => !clear(s.x, s.z, trunk + 12) && Math.max(s.h, WORLD.waterY) < top)) continue;
    if (top + 20 > skyFloor(p.x, p.z, 80 * sc)) continue;
    p.sc = sc; p.sy = sy; p.v = 3; p.hero = true;
    heroes.push(p);
  }
  // Everything else drops to just above the canopy sea, so nothing comes near a hero's size.
  const kept = titanPts.filter((p, i) => {
    if (p.hero) return true;
    if (i >= homeCount && heroes.some(o => Math.hypot(o.x - p.x, o.z - p.z) < 130)) return false;
    p.sc *= lerp(1, i < homeCount ? 0.56 : 0.5, H); p.sy = p.sc;
    return true;
  });
  titanPts.length = 0;
  titanPts.push(...kept);

  const mat = foliageMaterial();
  const TINT = [0x46d080, 0x2cbc94, 0x66dc64, 0xb496f6, 0xf47cc4, 0x34ccb4].map(c => new THREE.Color(c));
  const archetypes = [0, 1, 2].map(v => ({ near: titan(11 + v * 11, v, true), far: titan(11 + v * 11, v, false) }));
  archetypes.push({ near: colossus(true), far: colossus(false) });      // v 3: the colossi
  const lodSets = archetypes.map((A, v) => {
    const list = titanPts.filter(p => p.v === v);
    const make = (geo, shadow) => {
      const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
      m.frustumCulled = false; m.castShadow = shadow; m.count = 0;
      const c = new THREE.Color();
      for (let i = 0; i < Math.max(1, list.length); i++) m.setColorAt(i, c);
      group.add(m);
      return m;
    };
    return { list, near: make(A.near.geo, true), far: make(A.far.geo, false) };
  });
  const lastSort = new THREE.Vector2(1e9, 1e9);
  let nearRange = 720;
  function sortTitans(p) {
    if (Math.hypot(p.x - lastSort.x, p.z - lastSort.y) < 90) return;
    lastSort.set(p.x, p.z);
    for (const set of lodSets) {
      let n = 0, f = 0;
      for (const t of set.list) {
        const d = Math.hypot(t.x - p.x, t.z - p.z);
        // heroes are landmarks: they hold their detail longer and show from farther off
        if (d > (t.hero ? 13000 : 6000)) continue;
        const close = d < nearRange * (t.hero ? 2.3 : 1);
        const m = close ? set.near : set.far;
        const i = close ? n++ : f++;
        dummy.position.set(t.x, t.h - 2, t.z);
        dummy.rotation.set(0, t.rot, 0);
        dummy.scale.set(t.sc, t.sy, t.sc);
        dummy.updateMatrix();
        m.setMatrixAt(i, dummy.matrix);
        m.setColorAt(i, TINT[t.b === 3 ? 3 : t.b === 7 ? 4 : t.b === 6 ? 5 : (t.x * 7 & 1023) % 3]);
      }
      set.near.count = n; set.far.count = f;
      for (const m of [set.near, set.far]) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
    }
  }
  // Solid trunk, ground to crown, radius matching the drawn trunk.
  const trunks = [];
  for (const p of titanPts) {
    const A = archetypes[p.v].near, R = A.baseR * p.sc;
    trunks.push({
      kind: 'cyl', x: p.x, z: p.z,
      y0: p.h - 4, y1: p.h + A.Ht * p.sy,
      rBase: R * (A.top + A.span), rTop: R * A.top, curve: TITAN_R_CURVE
    });
    giants.push({ x: p.x, z: p.z, top: p.h + A.Ht * p.sy });
  }
  colliders.unshift(...trunks);
  const forest = buildForest(group, titanPts);
  await yieldFrame(); onProgress(0.93);

  const fill = new THREE.Color();
  let elapsed = 0, motion = 1;
  return {
    group, spiritTrees, colliders, giants, titanPts, forest,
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
    setDensity(f, sporeF, q) {
      if (q) forest.setQuality(q);
      motion = (PASS3_TUNE.tier[q] || PASS3_TUNE.tier.high).motion;
      spores.uni.uRise.value = PASS3_TUNE.life.drift * motion;
      nearRange = 720 * Math.max(0.6, Math.min(1.2, f + 0.25));
      lastSort.set(1e9, 1e9);
      // Titans are landmarks with colliders — never density-culled.
      spores.pts.geometry.setDrawRange(0, Math.round(spores.cap * sporeF));
      motes.pts.geometry.setDrawRange(0, Math.round(motes.cap * sporeF));
    },
    setPointScale(v) { spores.uni.uScale.value = v; motes.uni.uScale.value = v; },
    update(dt, t, night, camera, playerPos, atmos) {
      elapsed += dt;
      FOL.uTime.value = elapsed;
      FOL.uNight.value = night;
      setBio(night);
      const N = PASS3_TUNE.night, glow = bio();
      FOL.uFill.value.setRGB(0.09, 0.105, 0.09).lerp(fill.setRGB(0.17, 0.2, 0.52).multiplyScalar(N.fill), night);
      if (atmos) { FOL.uSunDir.value.copy(atmos.lightDir); FOL.uSunCol.value.copy(atmos.sunCol); }
      forest.update(playerPos);
      sortTitans(playerPos);
      spores.uni.uTime.value = elapsed; motes.uni.uTime.value = elapsed;
      spores.uni.uOpacity.value = 0.22 + glow * 0.52 * N.spores;
      motes.uni.uOpacity.value = 0.12 + glow * 0.65 * N.motes;
      motes.uni.uCentre.value.copy(playerPos);
      for (const tr of spiritTrees) {
        tr.dimT = Math.max(0, tr.dimT - dt);
        const dim = tr.dimT > 0 ? 0.25 : 1;
        const sway = Math.sin(elapsed * 0.23 + tr.pos.x) * 0.06;
        for (const d of tr.drift) d.rotation.y = sway;
        const lit = glow * N.spirit, breath = Math.sin(elapsed * 0.9 + tr.pos.x) * PASS3_TUNE.life.pulse * motion;
        tr.tendrilMat.emissiveIntensity = (1.1 + lit * 0.95) * (1 + breath * 0.12) * dim;
        tr.canopyMat.emissiveIntensity = (0.65 + lit * 1.25) * (1 + breath * 0.07) * dim;
        tr.trunkMat.emissiveIntensity = (1 + lit) * dim;
        tr.aura.material.opacity = (0.07 + lit * 0.11) * dim + Math.sin(elapsed * 2) * 0.02;
      }
    }
  };
}
