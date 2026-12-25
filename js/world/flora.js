import * as THREE from 'three';
import { WORLD, SITES } from '../config.js';
import { heightAt, slopeAt, forestMask } from './terrain.js';
import { TEX } from '../utils/textures.js';
import { mulberry32, randRange, TAU, clamp } from '../utils/math.js';
import { Bus } from '../state.js';

const dummy = new THREE.Object3D();
const tmpC = new THREE.Color();
const windU = { value: 0 };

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
    const x = randRange(rng, -1750, 1750), z = randRange(rng, -1750, 1750);
    const h = heightAt(x, z);
    if (test(x, z, h)) out.push({ x, z, h });
  }
  return out;
}

export async function buildFlora(scene, onProgress, yieldFrame) {
  const rng = mulberry32(4242);
  const group = new THREE.Group();
  scene.add(group);
  const inst = []; // {mesh, cap}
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

  // --- Kinara canopy trees ---
  const treePts = scatter(rng, 2200, (x, z, h) => h > WORLD.waterY + 2 && h < 165 && slopeAt(x, z) < 0.55 && forestMask(x, z) > 0.15);
  const trunkGeo = new THREE.CylinderGeometry(0.55, 1.4, 14, 7);
  trunkGeo.translate(0, 7, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ map: TEX.bark, roughness: 0.95 });
  const canopyGeo = new THREE.IcosahedronGeometry(6.5, 1);
  canopyGeo.scale(1, 0.72, 1);
  const canopyMat = new THREE.MeshStandardMaterial({ map: TEX.leaf, roughness: 0.9, emissive: 0x0a3a30, emissiveIntensity: 0.15 });
  glowMats.push({ mat: canopyMat, day: 0.12, night: 0.5 });
  const treeScale = treePts.map(() => randRange(rng, 0.7, 1.9));
  makeInstanced(trunkGeo, trunkMat, treePts, (d, p, i) => {
    d.position.set(p.x, p.h - 0.5, p.z); d.rotation.set(0, rng() * TAU, 0);
    d.scale.setScalar(treeScale[i]);
  });
  makeInstanced(canopyGeo, canopyMat, treePts, (d, p, i) => {
    d.position.set(p.x, p.h + 13 * treeScale[i], p.z); d.rotation.set(0, rng() * TAU, 0);
    d.scale.setScalar(treeScale[i] * randRange(rng, 0.9, 1.3));
  }, (c) => c.setRGB(1, 1, 1).offsetHSL(randRange(rng, -0.05, 0.09), randRange(rng, -0.1, 0.15), randRange(rng, -0.08, 0.1)));
  inst[0].mesh.castShadow = true; inst[1].mesh.castShadow = true;
  await yieldFrame(); onProgress(0.35);

  // --- Spire palms near the river ---
  const palmPts = scatter(rng, 500, (x, z, h) => {
    const d = Math.abs(x - (240 * Math.sin(z * 0.0015) + 130 * Math.sin(z * 0.0006 + 2.1)));
    return h > WORLD.waterY + 1 && h < 60 && d > 40 && d < 260;
  });
  const palmTrunk = new THREE.CylinderGeometry(0.22, 0.5, 18, 6);
  palmTrunk.translate(0, 9, 0);
  const frondGeo = new THREE.ConeGeometry(4.2, 5, 7);
  frondGeo.translate(0, 2.5, 0);
  const frondMat = new THREE.MeshStandardMaterial({ map: TEX.leaf, roughness: 0.85, emissive: 0x0a4a3a, emissiveIntensity: 0.2 });
  glowMats.push({ mat: frondMat, day: 0.15, night: 0.7 });
  makeInstanced(palmTrunk, trunkMat, palmPts, (d, p) => { d.position.set(p.x, p.h, p.z); d.rotation.set(randRange(rng, -0.08, 0.08), rng() * TAU, randRange(rng, -0.08, 0.08)); d.scale.setScalar(randRange(rng, 0.7, 1.4)); });
  makeInstanced(frondGeo, frondMat, palmPts, (d, p) => { d.position.set(p.x, p.h + 16, p.z); d.rotation.set(0, rng() * TAU, 0); d.scale.set(randRange(rng, 0.8, 1.5), randRange(rng, 0.6, 1), randRange(rng, 0.8, 1.5)); });
  await yieldFrame(); onProgress(0.5);

  // --- Bioluminescent mushrooms ---
  const shroomPts = scatter(rng, 700, (x, z, h) => h > WORLD.waterY + 1 && h < 140 && forestMask(x, z) > 0.05);
  const stemGeo = new THREE.CylinderGeometry(0.16, 0.3, 1.6, 6); stemGeo.translate(0, 0.8, 0);
  const capGeo = new THREE.SphereGeometry(0.9, 10, 8, 0, TAU, 0, Math.PI * 0.55); capGeo.translate(0, 1.5, 0);
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x9ab8c8, roughness: 0.8 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0x3a1a4a, emissive: 0xff3fd4, emissiveIntensity: 0.35, roughness: 0.5 });
  glowMats.push({ mat: capMat, day: 0.35, night: 2.4 });
  makeInstanced(stemGeo, stemMat, shroomPts, (d, p) => { d.position.set(p.x, p.h, p.z); d.rotation.set(0, rng() * TAU, 0); d.scale.setScalar(randRange(rng, 0.7, 2.6)); });
  makeInstanced(capGeo, capMat, shroomPts, (d, p) => { d.position.set(p.x, p.h, p.z); d.rotation.set(0, rng() * TAU, 0); d.scale.setScalar(randRange(rng, 0.7, 2.6)); },
    (c) => c.setHSL(rng() < 0.5 ? 0.85 : 0.5, 0.9, 0.6));
  await yieldFrame(); onProgress(0.65);

  // --- Ferns (wind-swayed cutouts) ---
  const fernPts = scatter(rng, 7000, (x, z, h) => h > WORLD.waterY + 1 && h < 150 && slopeAt(x, z) < 0.6 && forestMask(x, z) > -0.1);
  const fernGeo = new THREE.PlaneGeometry(2.6, 2.6);
  fernGeo.translate(0, 1.3, 0);
  const fernGeo2 = fernGeo.clone(); fernGeo2.rotateY(Math.PI / 2);
  const merged = mergeGeos([fernGeo, fernGeo2]);
  const fernMat = swayMaterial(new THREE.MeshStandardMaterial({ map: TEX.fern, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9, emissive: 0x0a3a2a, emissiveIntensity: 0.1 }));
  glowMats.push({ mat: fernMat, day: 0.08, night: 0.45 });
  makeInstanced(merged, fernMat, fernPts, (d, p) => { d.position.set(p.x, p.h, p.z); d.rotation.set(0, rng() * TAU, 0); d.scale.setScalar(randRange(rng, 0.6, 2)); });
  await yieldFrame(); onProgress(0.8);

  // --- Spirit trees (Aylora) ---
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
    const canopyMatT = new THREE.MeshStandardMaterial({ map: TEX.leaf, color: 0x9ff8e8, emissive: 0x1d6b5a, emissiveIntensity: 0.5, roughness: 0.85 });
    for (let i = 0; i < 5; i++) {
      const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(15, 1), canopyMatT);
      const a = (i / 5) * TAU;
      blob.position.set(Math.cos(a) * 10, 58 + (i % 2) * 6, Math.sin(a) * 10);
      blob.scale.set(1, 0.65, 1);
      blob.castShadow = true;
      g.add(blob);
    }
    const tendrilMat = new THREE.MeshStandardMaterial({ color: 0x2a4a5a, emissive: 0x9ff8ff, emissiveIntensity: 1.2, roughness: 0.6 });
    const tendrilGeo = new THREE.CylinderGeometry(0.06, 0.16, 1, 4);
    tendrilGeo.translate(0, -0.5, 0);
    const tendrils = new THREE.InstancedMesh(tendrilGeo, tendrilMat, 60);
    tendrils.frustumCulled = false;
    for (let i = 0; i < 60; i++) {
      const a = rng() * TAU, r = 6 + rng() * 16;
      dummy.position.set(Math.cos(a) * r, 54 + rng() * 6, Math.sin(a) * r);
      dummy.rotation.set(randRange(rng, -0.12, 0.12), 0, randRange(rng, -0.12, 0.12));
      dummy.scale.set(1, randRange(rng, 8, 20), 1);
      dummy.updateMatrix();
      tendrils.setMatrixAt(i, dummy.matrix);
    }
    tendrils.instanceMatrix.needsUpdate = true;
    g.add(tendrils);
    const aura = new THREE.Mesh(new THREE.RingGeometry(58, 61, 48), new THREE.MeshBasicMaterial({ color: 0x38f2ff, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false }));
    aura.rotation.x = -Math.PI / 2; aura.position.y = 0.6;
    g.add(aura);
    group.add(g);
    spiritTrees.push({ pos: new THREE.Vector3(site.x, y, site.z), name: site.name, group: g, aura, tendrilMat, canopyMat: canopyMatT, hp: 100, dimT: 0 });
  }
  const colliders = spiritTrees.map(t => ({ pos: t.pos.clone().add(new THREE.Vector3(0, 25, 0)), r: 11 }));
  await yieldFrame(); onProgress(0.9);

  // --- Atokirina spores + ground glow (GPU-drifting points) ---
  function glowPoints(count, place, size, drift) {
    const pos = new Float32Array(count * 3), seed = new Float32Array(count);
    for (let i = 0; i < count; i++) { const p = place(i); pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z; seed[i] = rng() * 100; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const uni = { uTime: { value: 0 }, uOpacity: { value: 0.5 }, uScale: { value: 600 }, uMap: { value: drift ? TEX.spore : TEX.sprite }, uDrift: { value: drift ? 1 : 0 }, uSize: { value: size } };
    const mat = new THREE.ShaderMaterial({
      uniforms: uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute float aSeed;
        uniform float uTime, uScale, uDrift, uSize;
        varying float vA; varying vec3 vC;
        void main(){
          vec3 p = position;
          p.x += sin(uTime*0.25 + aSeed*17.0)*3.0*uDrift;
          p.y += sin(uTime*0.18 + aSeed*29.0)*2.2*uDrift;
          p.z += cos(uTime*0.21 + aSeed*23.0)*3.0*uDrift;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = min(64.0, uSize * uScale / max(0.1, -mv.z));
          vA = 0.55 + 0.45*sin(uTime*0.8 + aSeed*40.0);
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
  const spores = glowPoints(700, () => {
    const t = spiritTrees[(rng() * 4) | 0];
    return { x: t.pos.x + randRange(rng, -120, 120), y: t.pos.y + randRange(rng, 5, 90), z: t.pos.z + randRange(rng, -120, 120) };
  }, 2.4, true);
  const glowDots = glowPoints(1600, () => {
    const p = fernPts[(rng() * fernPts.length) | 0] || { x: 0, h: 20, z: 0 };
    return { x: p.x + randRange(rng, -4, 4), y: p.h + 0.5, z: p.z + randRange(rng, -4, 4) };
  }, 1.1, false);
  await yieldFrame(); onProgress(0.95);

  // --- Spirit seeds (collectibles) ---
  const seedPts = scatter(rng, 46, (x, z, h) => h > WORLD.waterY - 2 && h < 120);
  const seedMesh = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.55, 1),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 2.4, 2.2) }),
    Math.max(1, seedPts.length)
  );
  seedMesh.frustumCulled = false;
  group.add(seedMesh);
  const seeds = seedPts.map((p, i) => ({
    pos: new THREE.Vector3(p.x, Math.max(p.h, WORLD.waterY) + randRange(rng, 6, 26), p.z),
    base: null, active: true, respawn: 0, phase: rng() * TAU
  }));
  seeds.forEach(s => s.base = s.pos.clone());

  // --- Stingbat flocks ---
  const birdGeo = new THREE.ConeGeometry(0.5, 2.2, 4);
  birdGeo.rotateX(Math.PI / 2);
  const birds = new THREE.InstancedMesh(birdGeo, new THREE.MeshStandardMaterial({ color: 0x1a3a4a, roughness: 0.8 }), 28);
  birds.frustumCulled = false;
  group.add(birds);
  const birdData = [];
  for (let i = 0; i < 28; i++) {
    const isl = SITES.islands[i % SITES.islands.length];
    birdData.push({ cx: isl.x, cy: isl.y + 40 + (i % 5) * 8, cz: isl.z, r: isl.r + 40 + (i % 7) * 10, sp: 0.25 + (i % 4) * 0.05, ph: rng() * TAU });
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
      spores.uni.uOpacity.value = 0.3 + night * 0.7;
      glowDots.uni.uOpacity.value = 0.12 + night * 0.88;
      for (const g of glowMats) g.mat.emissiveIntensity = g.day + (g.night - g.day) * night;
      for (const tr of spiritTrees) {
        tr.dimT = Math.max(0, tr.dimT - dt);
        const dim = tr.dimT > 0 ? 0.25 : 1;
        tr.tendrilMat.emissiveIntensity = (1.2 + night * 2.2) * dim;
        tr.canopyMat.emissiveIntensity = (0.4 + night * 0.8) * dim;
        tr.aura.material.opacity = (0.1 + night * 0.12) * dim + Math.sin(elapsed * 2) * 0.03;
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
  // Minimal merge for identical-attribute plane geometries.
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
