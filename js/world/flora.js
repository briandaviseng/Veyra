import * as THREE from 'three';
import { WORLD, SITES, BIOMES, riverX } from '../config.js';
import { heightAt, slopeAt, forestMask, biomeAt } from './terrain.js';
import { TEX } from '../utils/textures.js';
import { mulberry32, randRange, TAU, clamp } from '../utils/math.js';
import { Bus } from '../state.js';

const dummy = new THREE.Object3D();
const tmpC = new THREE.Color();
const windU = { value: 0 };
const TINTS = BIOMES.map(b => new THREE.Color(b.tint));
const FERNS = BIOMES.map(b => new THREE.Color(b.fern));

function swayMaterial(mat) {
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTime = windU;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec2 ip = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
          float sway = sin(uTime*1.6 + ip.x*0.15 + ip.y*0.11) * 0.14 * position.y;
          transformed.x += sway; transformed.z += sway*0.6;
        #endif`);
  };
  return mat;
}

function scatter(rng, count, test) {
  const out = [];
  let tries = 0;
  while (out.length < count && tries < count * 30) {
    tries++;
    const x = randRange(rng, -3700, 3700), z = randRange(rng, -3700, 3700);
    const h = heightAt(x, z);
    if (test(x, z, h)) out.push({ x, z, h, b: biomeAt(x, z) });
  }
  return out;
}

export async function buildFlora(scene, onProgress, yieldFrame) {
  const rng = mulberry32(4242);
  const group = new THREE.Group();
  scene.add(group);
  const inst = [];
  const glowMats = [];

  function makeInstanced(geo, mat, items, place, colors) {
    const m = new THREE.InstancedMesh(geo, mat, Math.max(1, items.length));
    m.frustumCulled = false;
    for (let i = 0; i < items.length; i++) {
      place(dummy, items[i], i, rng);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      if (colors) { colors(tmpC, items[i], i, rng); m.setColorAt(i, tmpC); }
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    group.add(m);
    inst.push({ mesh: m, cap: items.length });
    return m;
  }
  const jitter = (c, amt) => c.offsetHSL(randRange(rng, -0.03, 0.03), randRange(rng, -0.08, 0.08), randRange(rng, -amt, amt));

  // --- Canopy trees: two stacked layers for a layered AFOP silhouette ---
  const treePts = scatter(rng, 4200, (x, z, h) => {
    if (h < WORLD.waterY + 2 || h > 210 || slopeAt(x, z) > 0.55) return false;
    const b = biomeAt(x, z);
    return forestMask(x, z) > BIOMES[b].trees;
  });
  const trunkGeo = new THREE.CylinderGeometry(0.55, 1.4, 14, 7); trunkGeo.translate(0, 7, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ map: TEX.bark, roughness: 0.95 });
  const canopyGeo = new THREE.IcosahedronGeometry(6.5, 1); canopyGeo.scale(1, 0.72, 1);
  const canopyMat = new THREE.MeshStandardMaterial({ map: TEX.leaf, roughness: 0.92, emissive: 0x082e18, emissiveIntensity: 0.12 });
  glowMats.push({ mat: canopyMat, day: 0.1, night: 0.42 });
  const treeScale = treePts.map(() => randRange(rng, 0.7, 2.1));
  makeInstanced(trunkGeo, trunkMat, treePts, (d, p, i) => {
    d.position.set(p.x, p.h - 0.5, p.z); d.rotation.set(0, rng() * TAU, 0); d.scale.setScalar(treeScale[i]);
  });
  makeInstanced(canopyGeo, canopyMat, treePts, (d, p, i) => {
    d.position.set(p.x, p.h + 13 * treeScale[i], p.z); d.rotation.set(0, rng() * TAU, 0);
    d.scale.setScalar(treeScale[i] * randRange(rng, 0.9, 1.3));
  }, (c, p) => jitter(c.copy(TINTS[p.b]), 0.08));
  inst[0].mesh.castShadow = true; inst[1].mesh.castShadow = true;
  // Under-canopy layer breaks the single-blob outline.
  makeInstanced(canopyGeo, canopyMat, treePts, (d, p, i) => {
    const a = rng() * TAU, r = 3.4 * treeScale[i];
    d.position.set(p.x + Math.cos(a) * r, p.h + 9.4 * treeScale[i], p.z + Math.sin(a) * r);
    d.rotation.set(0, rng() * TAU, 0);
    d.scale.setScalar(treeScale[i] * randRange(rng, 0.5, 0.78));
  }, (c, p) => jitter(c.copy(TINTS[p.b]).multiplyScalar(0.82), 0.06));
  await yieldFrame(); onProgress(0.3);

  // --- River & wetland palms ---
  const palmPts = scatter(rng, 900, (x, z, h) => {
    const d = Math.abs(x - riverX(z));
    return h > WORLD.waterY + 0.5 && h < 70 && (d < 320 || biomeAt(x, z) === 6);
  });
  const palmTrunk = new THREE.CylinderGeometry(0.22, 0.5, 18, 6); palmTrunk.translate(0, 9, 0);
  const frondGeo = new THREE.ConeGeometry(4.2, 5, 7); frondGeo.translate(0, 2.5, 0);
  const frondMat = new THREE.MeshStandardMaterial({ map: TEX.leaf, roughness: 0.88, emissive: 0x08381e, emissiveIntensity: 0.16 });
  glowMats.push({ mat: frondMat, day: 0.12, night: 0.6 });
  makeInstanced(palmTrunk, trunkMat, palmPts, (d, p) => { d.position.set(p.x, p.h, p.z); d.rotation.set(randRange(rng, -0.08, 0.08), rng() * TAU, randRange(rng, -0.08, 0.08)); d.scale.setScalar(randRange(rng, 0.7, 1.5)); });
  makeInstanced(frondGeo, frondMat, palmPts, (d, p) => { d.position.set(p.x, p.h + 16, p.z); d.rotation.set(0, rng() * TAU, 0); d.scale.set(randRange(rng, 0.8, 1.5), randRange(rng, 0.6, 1), randRange(rng, 0.8, 1.5)); },
    (c, p) => jitter(c.copy(TINTS[p.b]), 0.06));
  await yieldFrame(); onProgress(0.44);

  // --- Bioluminescent mushrooms ---
  const shroomPts = scatter(rng, 1200, (x, z, h) => h > WORLD.waterY + 1 && h < 200 && BIOMES[biomeAt(x, z)].shroom && forestMask(x, z) > 0);
  const stemGeo = new THREE.CylinderGeometry(0.16, 0.3, 1.6, 6); stemGeo.translate(0, 0.8, 0);
  const capGeo = new THREE.SphereGeometry(0.9, 10, 8, 0, TAU, 0, Math.PI * 0.55); capGeo.translate(0, 1.5, 0);
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x9ab8c8, roughness: 0.8 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0x3a1a4a, emissive: 0xff3fd4, emissiveIntensity: 0.3, roughness: 0.5 });
  glowMats.push({ mat: capMat, day: 0.3, night: 1.9 });
  makeInstanced(stemGeo, stemMat, shroomPts, (d, p) => { d.position.set(p.x, p.h, p.z); d.rotation.set(0, rng() * TAU, 0); d.scale.setScalar(randRange(rng, 0.7, 2.8)); });
  makeInstanced(capGeo, capMat, shroomPts, (d, p) => { d.position.set(p.x, p.h, p.z); d.rotation.set(0, rng() * TAU, 0); d.scale.setScalar(randRange(rng, 0.7, 2.8)); },
    (c, p) => c.setHSL(p.b === 7 ? 0.9 : rng() < 0.5 ? 0.85 : 0.5, 0.9, 0.6));
  await yieldFrame(); onProgress(0.56);

  // --- Undergrowth: ferns, grass, shore reeds ---
  const fernPts = scatter(rng, 12000, (x, z, h) => {
    if (h < WORLD.waterY + 0.8 || h > 230 || slopeAt(x, z) > 0.6) return false;
    const b = biomeAt(x, z);
    if (b === 5) return rng() < 0.12;
    if (b === 4) return rng() < 0.25;
    return forestMask(x, z) > -0.15;
  });
  const fernGeo = new THREE.PlaneGeometry(2.6, 2.6); fernGeo.translate(0, 1.3, 0);
  const fernGeo2 = fernGeo.clone(); fernGeo2.rotateY(Math.PI / 2);
  const merged = mergeGeos([fernGeo, fernGeo2]);
  const fernMat = swayMaterial(new THREE.MeshStandardMaterial({ map: TEX.fern, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9, emissive: 0x082c14, emissiveIntensity: 0.08 }));
  glowMats.push({ mat: fernMat, day: 0.06, night: 0.36 });
  makeInstanced(merged, fernMat, fernPts, (d, p) => { d.position.set(p.x, p.h, p.z); d.rotation.set(0, rng() * TAU, 0); d.scale.setScalar(randRange(rng, 0.6, 2)); },
    (c, p) => jitter(c.copy(FERNS[p.b]), 0.07));

  // Dense reed beds along the waterline.
  const reedPts = scatter(rng, 1800, (x, z, h) => {
    if (h < WORLD.waterY - 0.4 || h > WORLD.waterY + 2.2) return false;
    return biomeAt(x, z) === 6 || Math.abs(x - riverX(z)) < 240;
  });
  const reedMat = swayMaterial(new THREE.MeshStandardMaterial({ map: TEX.fern, alphaTest: 0.4, side: THREE.DoubleSide, color: 0x6fa87a, roughness: 0.9 }));
  makeInstanced(merged, reedMat, reedPts, (d, p) => {
    d.position.set(p.x, p.h - 0.3, p.z); d.rotation.set(0, rng() * TAU, 0);
    d.scale.set(randRange(rng, 0.5, 0.9), randRange(rng, 2.0, 3.4), randRange(rng, 0.5, 0.9));
  });
  await yieldFrame(); onProgress(0.68);

  // --- Lily rafts: clustered pads, not an even scatter ---
  const lilyPts = [];
  let raftTries = 0;
  while (lilyPts.length < 1100 && raftTries < 4000) {
    raftTries++;
    const cx = randRange(rng, -3600, 3600), cz = randRange(rng, -3600, 3600);
    const ch = heightAt(cx, cz);
    if (ch > WORLD.waterY - 0.6 || ch < WORLD.waterY - 8) continue;
    if (biomeAt(cx, cz) !== 6 && Math.abs(cx - riverX(cz)) > 200) continue;
    const n = 10 + ((rng() * 13) | 0), rr = 10 + rng() * 16;
    for (let i = 0; i < n && lilyPts.length < 1100; i++) {
      const a = rng() * TAU, r = Math.sqrt(rng()) * rr;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      const h = heightAt(x, z);
      if (h < WORLD.waterY - 0.5 && h > WORLD.waterY - 9) lilyPts.push({ x, z, h, b: 6 });
    }
  }
  const lilyGeo = new THREE.CircleGeometry(1.7, 14); lilyGeo.rotateX(-Math.PI / 2);
  const lilyMat = new THREE.MeshStandardMaterial({ map: TEX.lily, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.75 });
  makeInstanced(lilyGeo, lilyMat, lilyPts, (d, p) => {
    d.position.set(p.x, WORLD.waterY + 0.14, p.z); d.rotation.set(0, rng() * TAU, 0); d.scale.setScalar(randRange(rng, 0.7, 2.3));
  });
  const lotusPts = lilyPts.filter((_, i) => i % 4 === 0);
  const lotusGeo = new THREE.ConeGeometry(0.4, 0.7, 6); lotusGeo.translate(0, 0.4, 0);
  const lotusMat = new THREE.MeshStandardMaterial({ color: 0xd98fb8, emissive: 0xff3fd4, emissiveIntensity: 0.25, roughness: 0.6 });
  glowMats.push({ mat: lotusMat, day: 0.2, night: 1.3 });
  makeInstanced(lotusGeo, lotusMat, lotusPts, (d, p) => { d.position.set(p.x, WORLD.waterY + 0.2, p.z); d.rotation.set(0, rng() * TAU, 0); d.scale.setScalar(randRange(rng, 0.8, 1.6)); });

  // --- Boulders ---
  const rockPts = scatter(rng, 500, (x, z, h) => {
    const b = biomeAt(x, z);
    return h > WORLD.waterY && (b === 4 || b === 5 || slopeAt(x, z) > 0.5);
  });
  const rockGeo = new THREE.IcosahedronGeometry(1, 1);
  const rockMat = new THREE.MeshStandardMaterial({ map: TEX.rock, roughness: 0.95, flatShading: true });
  makeInstanced(rockGeo, rockMat, rockPts, (d, p) => {
    const s = randRange(rng, 1.2, 6);
    d.position.set(p.x, p.h + s * 0.25, p.z); d.rotation.set(rng() * TAU, rng() * TAU, rng() * TAU); d.scale.set(s, s * randRange(rng, 0.6, 1), s);
  });
  inst[inst.length - 1].mesh.castShadow = true;

  // --- Frost pines ---
  const pinePts = scatter(rng, 420, (x, z, h) => biomeAt(x, z) === 5 && h > 150 && h < 330 && slopeAt(x, z) < 0.5);
  const pineGeo = new THREE.ConeGeometry(2.6, 9, 7); pineGeo.translate(0, 6, 0);
  const pineMat = new THREE.MeshStandardMaterial({ map: TEX.leaf, color: 0x9fb8c8, roughness: 0.9 });
  makeInstanced(trunkGeo, trunkMat, pinePts, (d, p) => { d.position.set(p.x, p.h - 1, p.z); d.rotation.set(0, rng() * TAU, 0); d.scale.setScalar(randRange(rng, 0.35, 0.6)); });
  makeInstanced(pineGeo, pineMat, pinePts, (d, p) => { d.position.set(p.x, p.h, p.z); d.rotation.set(0, rng() * TAU, 0); d.scale.setScalar(randRange(rng, 0.7, 1.5)); },
    (c) => jitter(c.setRGB(1, 1, 1), 0.06));
  await yieldFrame(); onProgress(0.8);

  // --- Spirit trees ---
  const spiritTrees = [];
  for (const site of SITES.trees) {
    const y = Math.max(heightAt(site.x, site.z), WORLD.waterY + 1);
    const g = new THREE.Group();
    g.position.set(site.x, y, site.z);
    const prof = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      prof.push(new THREE.Vector2(2.2 + (1 - t) * (1 - t) * 7 + Math.sin(t * 9) * 0.4, t * 58));
    }
    const trunk = new THREE.Mesh(new THREE.LatheGeometry(prof, 10), new THREE.MeshStandardMaterial({ map: TEX.bark, color: 0x8a7ab8, roughness: 0.9 }));
    trunk.castShadow = true;
    g.add(trunk);
    const canopyMatT = new THREE.MeshStandardMaterial({ map: TEX.leaf, color: 0x9ff8e8, emissive: 0x1d6b5a, emissiveIntensity: 0.45, roughness: 0.85 });
    for (let i = 0; i < 7; i++) {
      const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(i < 5 ? 15 : 10, 1), canopyMatT);
      const a = (i / 5) * TAU;
      blob.position.set(Math.cos(a) * (i < 5 ? 10 : 15), 58 + (i % 3) * 5, Math.sin(a) * (i < 5 ? 10 : 15));
      blob.scale.set(1, 0.62, 1);
      blob.castShadow = true;
      g.add(blob);
    }
    const tendrilMat = new THREE.MeshStandardMaterial({ color: 0x2a4a5a, emissive: 0x9ff8ff, emissiveIntensity: 1.1, roughness: 0.6 });
    const tendrilGeo = new THREE.CylinderGeometry(0.06, 0.16, 1, 4); tendrilGeo.translate(0, -0.5, 0);
    const tendrils = new THREE.InstancedMesh(tendrilGeo, tendrilMat, 72);
    tendrils.frustumCulled = false;
    for (let i = 0; i < 72; i++) {
      const a = rng() * TAU, r = 6 + rng() * 18;
      dummy.position.set(Math.cos(a) * r, 54 + rng() * 6, Math.sin(a) * r);
      dummy.rotation.set(randRange(rng, -0.12, 0.12), 0, randRange(rng, -0.12, 0.12));
      dummy.scale.set(1, randRange(rng, 8, 22), 1);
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
  }
  const colliders = spiritTrees.map(t => ({ pos: t.pos.clone().add(new THREE.Vector3(0, 25, 0)), r: 11 }));
  await yieldFrame(); onProgress(0.88);

  // --- GPU-drifting spores & ground glow: hard pixel caps, never giant discs ---
  function glowPoints(count, place, size, drift, maxPx) {
    const pos = new Float32Array(count * 3), seed = new Float32Array(count);
    for (let i = 0; i < count; i++) { const p = place(i); pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z; seed[i] = rng() * 100; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const uni = {
      uTime: { value: 0 }, uOpacity: { value: 0.5 }, uScale: { value: 600 },
      uMap: { value: drift ? TEX.spore : TEX.sprite }, uDrift: { value: drift ? 1 : 0 },
      uSize: { value: size }, uMaxPx: { value: maxPx }
    };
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
          // Fade out when very close so a spore can never fill the screen.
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
  const spores = glowPoints(1000, () => {
    const t = spiritTrees[(rng() * spiritTrees.length) | 0];
    return { x: t.pos.x + randRange(rng, -160, 160), y: t.pos.y + randRange(rng, 8, 100), z: t.pos.z + randRange(rng, -160, 160) };
  }, 0.8, true, 22);
  // Ground glow stays on dry land — no glowing dots sitting in the rivers.
  const dryFerns = fernPts.filter(p => p.h > WORLD.waterY + 1.2);
  const glowDots = glowPoints(2400, () => {
    const p = dryFerns[(rng() * dryFerns.length) | 0] || { x: 0, h: 20, z: 0 };
    return { x: p.x + randRange(rng, -4, 4), y: p.h + 0.5, z: p.z + randRange(rng, -4, 4) };
  }, 0.35, false, 10);
  await yieldFrame(); onProgress(0.94);

  // --- Spirit seeds ---
  const seedPts = scatter(rng, 72, (x, z, h) => h > WORLD.waterY - 2 && h < 200);
  const seedMesh = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.55, 1),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 2.2, 2.0) }),
    Math.max(1, seedPts.length)
  );
  seedMesh.frustumCulled = false;
  group.add(seedMesh);
  const seeds = seedPts.map((p) => ({
    pos: new THREE.Vector3(p.x, Math.max(p.h, WORLD.waterY) + randRange(rng, 6, 26), p.z),
    base: null, active: true, respawn: 0, phase: rng() * TAU
  }));
  seeds.forEach(s => s.base = s.pos.clone());

  // --- Stingbat flocks ---
  const birdGeo = new THREE.ConeGeometry(0.5, 2.2, 4); birdGeo.rotateX(Math.PI / 2);
  const birds = new THREE.InstancedMesh(birdGeo, new THREE.MeshStandardMaterial({ color: 0x1a3a4a, roughness: 0.8 }), 36);
  birds.frustumCulled = false;
  group.add(birds);
  const birdData = [];
  for (let i = 0; i < 36; i++) {
    const isl = SITES.islands[i % SITES.islands.length];
    birdData.push({ cx: isl.x, cy: isl.y + 40 + (i % 5) * 8, cz: isl.z, r: isl.r + 40 + (i % 7) * 12, sp: 0.25 + (i % 4) * 0.05, ph: rng() * TAU });
  }

  let elapsed = 0;
  return {
    group, spiritTrees, colliders,
    seeds: {
      list: seeds,
      update(dt, t, playerPos, playing) {
        let n = 0;
        for (const s of seeds) {
          if (!s.active) {
            s.respawn -= dt;
            if (s.respawn <= 0) { s.active = true; s.pos.copy(s.base); }
            continue;
          }
          s.pos.y = s.base.y + Math.sin(t * 1.2 + s.phase) * 1.4;
          if (playing && playerPos) {
            const d = s.pos.distanceTo(playerPos);
            if (d < 20) s.pos.lerp(playerPos, Math.min(1, 6 * dt / Math.max(d, 1)) * d * 0.3);
            if (d < 6.5) {
              s.active = false; s.respawn = 45;
              Bus.emit('seed', { pos: s.pos.clone() });
              continue;
            }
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
      for (const it of inst) it.mesh.count = Math.max(1, Math.round(it.cap * f));
      spores.pts.geometry.setDrawRange(0, Math.round(spores.cap * sporeF));
      glowDots.pts.geometry.setDrawRange(0, Math.round(glowDots.cap * sporeF));
    },
    setPointScale(v) { spores.uni.uScale.value = v; glowDots.uni.uScale.value = v; },
    update(dt, t, night) {
      elapsed += dt;
      windU.value = elapsed;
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
      let bn = 0;
      for (const b of birdData) {
        const a = elapsed * b.sp + b.ph;
        dummy.position.set(b.cx + Math.cos(a) * b.r, b.cy + Math.sin(a * 2.3) * 6, b.cz + Math.sin(a) * b.r);
        const nx = b.cx + Math.cos(a + 0.1) * b.r, nz = b.cz + Math.sin(a + 0.1) * b.r;
        dummy.lookAt(nx, dummy.position.y, nz);
        dummy.scale.set(1 + Math.sin(elapsed * 9 + b.ph) * 0.55, 1, 1);
        dummy.updateMatrix();
        birds.setMatrixAt(bn++, dummy.matrix);
      }
      birds.instanceMatrix.needsUpdate = true;
    }
  };
}

function mergeGeos(geos) {
  let vCount = 0, iCount = 0;
  for (const g of geos) { vCount += g.attributes.position.count; iCount += g.index.count; }
  const pos = new Float32Array(vCount * 3), norm = new Float32Array(vCount * 3), uv = new Float32Array(vCount * 2);
  const idx = new Uint16Array(iCount);
  let vo = 0, io = 0;
  for (const g of geos) {
    pos.set(g.attributes.position.array, vo * 3);
    norm.set(g.attributes.normal.array, vo * 3);
    uv.set(g.attributes.uv.array, vo * 2);
    for (let i = 0; i < g.index.count; i++) idx[io + i] = g.index.array[i] + vo;
    vo += g.attributes.position.count; io += g.index.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}
