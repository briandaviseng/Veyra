// Floating chains. Colliders trace the real silhouette: a landable plateau
// disc plus the tapered spike — no enclosing sphere, no invisible dome.
import * as THREE from 'three';
import { ISLAND_CHAINS, PASS3_TUNE } from '../config.js';
import { TEX } from '../utils/textures.js';
import { makeNoise2D, fbm } from '../utils/noise.js';
import { mulberry32, randRange, TAU } from '../utils/math.js';
import { mergeParts } from './tiles.js';
import { foliageMaterial, bio } from './foliage.js';
import { AIR } from './haze.js';
import { FALL, FALL_GLSL, sprayMat } from './water.js';
import { curtainGeo, gardenGeo, topTreeGeo } from './crags.js';
import { rockify } from './rock.js';

const dummy = new THREE.Object3D();

export async function buildIslands(scene, yieldFrame) {
  const rng = mulberry32(777);
  const noise = makeNoise2D(555);
  const group = new THREE.Group();
  scene.add(group);
  const islands = [];
  const colliders = [];
  const fallTime = { value: 0 };
  const spray = sprayMat(0.35);
  const fallMat = new THREE.ShaderMaterial({
    uniforms: { uTime: fallTime, fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 }, ...FALL, ...AIR },
    fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `varying vec2 vUv;
      #include <fog_pars_vertex>
      void main(){
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float uTime; varying vec2 vUv;
      #include <fog_pars_fragment>
      ${FALL_GLSL}
      void main(){
        float a = smoothstep(0.0, 0.32, vUv.y) * smoothstep(1.0, 0.9, vUv.y) * smoothstep(0.0, 0.28, vUv.x) * smoothstep(1.0, 0.72, vUv.x);
        float streaks = 0.55 + 0.45*sin(vUv.x*46.0 + sin(vUv.y*14.0 + uTime*4.0)*2.0);
        float flow = fract(vUv.y*3.0 + uTime*0.9);
        float foam = clamp(smoothstep(0.3, 0.0, abs(flow - 0.5)) * 0.6 + (1.0 - vUv.y)*0.7, 0.0, 1.0);
        vec3 col = mix(vec3(0.3, 0.6, 0.62), vec3(0.9, 0.96, 0.97), foam);
        gl_FragColor = vec4(fallLit(col, foam), min(1.0, a*streaks*0.8*uFallTune.x));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  });
  const linkRocks = [];
  const roots = [];

  const barkMat = new THREE.MeshStandardMaterial({ map: TEX.bark, roughness: 0.95 });
  const vineMat = new THREE.MeshStandardMaterial({ color: 0x128c7e, emissive: 0x0e8f82, emissiveIntensity: 0.1, roughness: 0.7 });
  const tipMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 2.2, 2.2) });
  const rockMat = rockify(new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }), { all: true });
  const leafMat = foliageMaterial();
  const gardens = gardenGeo(171), curtains = curtainGeo(172), crownTree = topTreeGeo();
  const greens = [0x5fe08c, 0x3fd0a8, 0x86ec6a, 0x45c0b8, 0x6ad87a, 0xa8e860];
  const col3 = new THREE.Color();
  // instanced plants that ride along with their island
  const plant = (parent, geo, n, radius, place) => {
    const m = new THREE.InstancedMesh(geo, leafMat, n);
    for (let i = 0; i < n; i++) {
      place(dummy, i); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix);
      m.setColorAt(i, col3.set(greens[rng() * greens.length | 0]));
    }
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -radius * 0.5, 0), radius * 3);
    parent.add(m);
    return m;
  };

  const vineGeo = new THREE.CylinderGeometry(0.1, 0.24, 1, 4); vineGeo.translate(0, -0.5, 0);
  const tipGeo = new THREE.SphereGeometry(0.35, 5, 4);

  for (let ci = 0; ci < ISLAND_CHAINS.length; ci++) {
    const chain = ISLAND_CHAINS[ci];
    for (let ii = 0; ii < chain.length; ii++) {
      const s = chain[ii];
      const g = new THREE.Group();
      g.position.set(s.x, s.y, s.z);

      const geo = new THREE.IcosahedronGeometry(s.r, 4);
      const pos = geo.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.set(pos.getX(i), pos.getY(i), pos.getZ(i));
        const n = fbm(noise, v.x * 0.02 + ci * 9 + ii, v.z * 0.02 + v.y * 0.015, 3);
        const crag = fbm(noise, v.x * 0.075 + ii * 3, v.y * 0.05 + v.z * 0.075, 2);
        v.multiplyScalar(1 + n * 0.22 + crag * 0.09);
        if (v.y > s.r * 0.28) v.y = s.r * 0.28 + n * s.r * 0.06;
        if (v.y < 0) {
          const t = -v.y / s.r;
          v.y *= 2.1;
          const pinch = Math.max(0.06, 1 - t * 0.85);
          v.x *= pinch; v.z *= pinch;
        }
        pos.setXYZ(i, v.x, v.y, v.z);
        const top = v.y > s.r * 0.16;
        colors[i * 3] = top ? 0.16 : 0.42; colors[i * 3 + 1] = top ? 0.5 : 0.36; colors[i * 3 + 2] = top ? 0.32 : 0.55;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.computeVertexNormals();
      const rock = new THREE.Mesh(geo, rockMat);
      rock.castShadow = true;
      g.add(rock);

      const topY = s.r * 0.28;
      // shrubs over the plateau and rim
      plant(g, gardens, 46, s.r, (d, i) => {
        const a = rng() * TAU, rim = i >= 26;
        const r = s.r * (rim ? randRange(rng, 0.88, 1.04) : Math.sqrt(rng()) * 0.85);
        d.position.set(Math.cos(a) * r, s.r * (rim ? randRange(rng, -0.04, 0.22) : 0.29), Math.sin(a) * r);
        d.rotation.set(0, rng() * TAU, 0); d.scale.setScalar(s.r / 150 * randRange(rng, 0.8, 1.9));
      });
      // gardens clinging to the flanks
      plant(g, gardens, 34, s.r, (d) => {
        const a = rng() * TAU, o = randRange(rng, 0.08, 0.72) * s.r;
        const r = Math.sqrt(s.r * s.r - o * o) * Math.max(0.06, 1 - 0.85 * o / s.r) * 0.97;
        d.position.set(Math.cos(a) * r, -o * 2.1, Math.sin(a) * r);
        d.rotation.set(0, rng() * TAU, 0); d.scale.setScalar(s.r / 150 * randRange(rng, 0.6, 1.5));
      });
      // trees on top
      plant(g, crownTree, 14, s.r, (d) => {
        const a = rng() * TAU, r = Math.sqrt(rng()) * s.r * 0.72;
        d.position.set(Math.cos(a) * r, topY - 1, Math.sin(a) * r);
        d.rotation.set(0, rng() * TAU, 0); d.scale.setScalar(randRange(rng, 0.6, 1.5));
      });
      // long moss and vines trailing from the rim and underside
      plant(g, curtains, 44, s.r, (d, i) => {
        const a = rng() * TAU, under = i >= 28;
        const r = s.r * (under ? randRange(rng, 0.3, 0.62) : randRange(rng, 0.92, 1.05));
        d.position.set(Math.cos(a) * r, s.r * (under ? randRange(rng, -0.75, -0.3) : randRange(rng, -0.08, 0.2)), Math.sin(a) * r);
        d.rotation.set(0, Math.PI / 2 - a, 0);
        const w = randRange(rng, 1.0, 2.2) * Math.max(0.7, s.r / 140);
        d.scale.set(w, w * randRange(rng, 1.0, 2.6), w);
      });

      const vines = new THREE.InstancedMesh(vineGeo, vineMat, 12);
      const tips = new THREE.InstancedMesh(tipGeo, tipMat, 12);
      vines.frustumCulled = tips.frustumCulled = false;
      for (let i = 0; i < 12; i++) {
        const a = rng() * TAU, r = s.r * randRange(rng, 0.55, 0.88), len = randRange(rng, 18, 56);
        dummy.position.set(Math.cos(a) * r, topY - s.r * 0.15, Math.sin(a) * r);
        dummy.rotation.set(0, 0, randRange(rng, -0.06, 0.06)); dummy.scale.set(1, len, 1);
        dummy.updateMatrix(); vines.setMatrixAt(i, dummy.matrix);
        dummy.position.y -= len; dummy.scale.setScalar(1); dummy.updateMatrix(); tips.setMatrixAt(i, dummy.matrix);
      }
      vines.instanceMatrix.needsUpdate = tips.instanceMatrix.needsUpdate = true;
      g.add(vines, tips);

      const nFall = s.r > 150 ? 2 : 1;
      for (let f = 0; f < nFall; f++) {
        const fallH = s.y - 40;
        const fall = new THREE.Mesh(new THREE.PlaneGeometry(20, fallH, 1, 10), fallMat);
        const fa = rng() * TAU;
        fall.position.set(Math.cos(fa) * s.r * 0.7, topY - fallH / 2 - 2, Math.sin(fa) * s.r * 0.7);
        fall.rotation.y = fa + Math.PI / 2;
        g.add(fall);
        const mist = new THREE.Sprite(spray);
        mist.position.set(fall.position.x, topY - fallH + 10, fall.position.z);
        mist.scale.set(70, 40, 1);
        g.add(mist);
      }

      group.add(g);
      const col = { kind: 'island', x: s.x, z: s.z, y: s.y, r: s.r, top: s.y + s.r * 0.30 };
      colliders.push(col);
      islands.push({ g, baseY: s.y, phase: ci * 2.1 + ii * 1.7, col, r: s.r, x: s.x, z: s.z, y: s.y });

      for (let i = 0; i < 10; i++) {
        const a = rng() * TAU, r = s.r * randRange(rng, 0.1, 0.5);
        roots.push({ x: s.x + Math.cos(a) * r, y: s.y - s.r * randRange(rng, 0.8, 1.7), z: s.z + Math.sin(a) * r, len: randRange(rng, 30, 95), tilt: randRange(rng, -0.08, 0.08) });
      }
      await yieldFrame();
    }

    for (let ii = 0; ii < chain.length - 1; ii++) {
      const A = chain[ii], B = chain[ii + 1];
      const n = 10;
      for (let i = 1; i <= n; i++) {
        const t = i / (n + 1);
        const sag = Math.sin(t * Math.PI) * 46;
        linkRocks.push({
          x: A.x + (B.x - A.x) * t + randRange(rng, -26, 26),
          y: A.y + (B.y - A.y) * t - sag + randRange(rng, -18, 18),
          z: A.z + (B.z - A.z) * t + randRange(rng, -26, 26),
          s: randRange(rng, 5, 20), rot: rng() * TAU, ph: rng() * TAU
        });
      }
      const a = new THREE.Vector3(A.x, A.y + A.r * 0.26, A.z);
      const b = new THREE.Vector3(B.x, B.y + B.r * 0.26, B.z);
      const mid = a.clone().lerp(b, 0.5); mid.y -= a.distanceTo(b) * 0.16;
      const q1 = a.clone().lerp(mid, 0.5); q1.y -= 12;
      const q3 = mid.clone().lerp(b, 0.5); q3.y -= 12;
      const strands = [];
      for (let k = 0; k < 3; k++) {
        const off = new THREE.Vector3(randRange(rng, -5, 5), randRange(rng, -3, 3), randRange(rng, -5, 5));
        const c2 = new THREE.CatmullRomCurve3([a.clone().add(off), q1.clone().add(off), mid.clone().add(off), q3.clone().add(off), b.clone().add(off)]);
        strands.push({ g: new THREE.TubeGeometry(c2, 26, k === 0 ? 1.5 : 0.7, 5, false) });
      }
      const bridge = new THREE.Mesh(mergeParts(strands), vineMat);
      bridge.frustumCulled = false;
      group.add(bridge);
    }
  }

  const rockGeo = new THREE.IcosahedronGeometry(1, 0);
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, Math.max(1, linkRocks.length));
  rocks.frustumCulled = false; rocks.castShadow = true;
  group.add(rocks);
  const rootGeo = new THREE.CylinderGeometry(0.25, 1.1, 1, 4); rootGeo.translate(0, -0.5, 0);
  const rootMesh = new THREE.InstancedMesh(rootGeo, barkMat, Math.max(1, roots.length));
  rootMesh.frustumCulled = false;
  roots.forEach((r, i) => {
    dummy.position.set(r.x, r.y, r.z);
    dummy.rotation.set(r.tilt, 0, r.tilt);
    dummy.scale.set(1, r.len, 1);
    dummy.updateMatrix();
    rootMesh.setMatrixAt(i, dummy.matrix);
  });
  rootMesh.instanceMatrix.needsUpdate = true;
  group.add(rootMesh);

  return {
    group, colliders, list: islands,
    update(t, dt, night) {
      fallTime.value = t;
      // lianas and their beads wake with the rest of the night glow
      const glow = bio() * PASS3_TUNE.night.vines;
      vineMat.emissiveIntensity = 0.1 + glow * 0.55;
      tipMat.color.setRGB(0.6, 2.2, 2.2).multiplyScalar(0.45 + glow * 0.5);
      for (const isl of islands) {
        isl.g.position.y = isl.baseY + Math.sin(t * 0.12 + isl.phase) * 5;
        isl.g.rotation.y += dt * 0.002;
        isl.col.x = isl.g.position.x;
        isl.col.z = isl.g.position.z;
        isl.col.y = isl.g.position.y;
        isl.col.top = isl.col.y + isl.r * 0.30;
      }
      linkRocks.forEach((r, i) => {
        dummy.position.set(r.x, r.y + Math.sin(t * 0.18 + r.ph) * 4, r.z);
        dummy.rotation.set(r.rot, t * 0.05 + r.ph, r.rot * 0.5);
        dummy.scale.setScalar(r.s);
        dummy.updateMatrix();
        rocks.setMatrixAt(i, dummy.matrix);
      });
      rocks.instanceMatrix.needsUpdate = true;
    }
  };
}
