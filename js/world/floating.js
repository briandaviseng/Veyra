// Floating chains. Colliders trace the real silhouette: a landable plateau
// disc plus the tapered spike — no enclosing sphere, no invisible dome.
import * as THREE from 'three';
import { ISLAND_CHAINS } from '../config.js';
import { TEX } from '../utils/textures.js';
import { makeNoise2D, fbm } from '../utils/noise.js';
import { mulberry32, randRange, TAU } from '../utils/math.js';
import { mergeParts } from './tiles.js';
import { leafCluster, twoSided } from './flora.js';
import { rockify } from './rock.js';

const dummy = new THREE.Object3D();

export async function buildIslands(scene, yieldFrame) {
  const rng = mulberry32(777);
  const noise = makeNoise2D(555);
  const group = new THREE.Group();
  scene.add(group);
  const islands = [];
  const colliders = [];
  const fallUniforms = [];
  const linkRocks = [];
  const roots = [];

  const mossMat = new THREE.MeshStandardMaterial({ map: TEX.leaf, roughness: 0.9, emissive: 0x0a3a30, emissiveIntensity: 0.2 });
  const barkMat = new THREE.MeshStandardMaterial({ map: TEX.bark, roughness: 0.95 });
  const vineMat = new THREE.MeshStandardMaterial({ color: 0x19c8b4, emissive: 0x19c8b4, emissiveIntensity: 0.4, roughness: 0.7 });
  const tipMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 2.2, 2.2) });
  const rockMat = rockify(new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }), { all: true });
  const leafMat = twoSided(new THREE.MeshStandardMaterial({ map: TEX.leafCard, color: 0x9be07a, alphaTest: 0.5, roughness: 0.92, emissive: 0x0c2a14, emissiveIntensity: 0.3 }));
  const drapeMat = new THREE.MeshStandardMaterial({ map: TEX.drape, color: 0xa8e08a, alphaTest: 0.45, roughness: 0.95, emissive: 0x10301a, emissiveIntensity: 0.35, side: THREE.DoubleSide });
  const tuftGeo = leafCluster(mulberry32(3), 8.5, 7);
  const drapeCard = new THREE.PlaneGeometry(1, 1); drapeCard.translate(0, -0.5, 0);
  for (let i = 0; i < drapeCard.attributes.normal.count; i++) drapeCard.attributes.normal.setXYZ(i, 0, 0.2, 1);

  const trunkGeo = new THREE.CylinderGeometry(0.4, 0.9, 9, 5, 1, true); trunkGeo.translate(0, 4.5, 0);
  const canopyGeo = new THREE.IcosahedronGeometry(4.6, 0); canopyGeo.scale(1, 0.7, 1);
  const vineGeo = new THREE.CylinderGeometry(0.1, 0.24, 1, 4); vineGeo.translate(0, -0.5, 0);
  const tipGeo = new THREE.SphereGeometry(0.35, 5, 4);

  for (let ci = 0; ci < ISLAND_CHAINS.length; ci++) {
    const chain = ISLAND_CHAINS[ci];
    for (let ii = 0; ii < chain.length; ii++) {
      const s = chain[ii];
      const g = new THREE.Group();
      g.position.set(s.x, s.y, s.z);

      const geo = new THREE.IcosahedronGeometry(s.r, 2);
      const pos = geo.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.set(pos.getX(i), pos.getY(i), pos.getZ(i));
        const n = fbm(noise, v.x * 0.02 + ci * 9 + ii, v.z * 0.02 + v.y * 0.015, 3);
        v.multiplyScalar(1 + n * 0.22);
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

      const tufts = new THREE.InstancedMesh(tuftGeo, leafMat, 60);
      const hangs = new THREE.InstancedMesh(drapeCard, drapeMat, 70);
      tufts.frustumCulled = hangs.frustumCulled = false; tufts.castShadow = true;
      for (let i = 0; i < 60; i++) {
        const a = rng() * TAU, rim = i >= 36;
        const r = s.r * (rim ? randRange(rng, 0.86, 1.02) : Math.sqrt(rng()) * 0.85);
        dummy.position.set(Math.cos(a) * r, s.r * (rim ? randRange(rng, -0.05, 0.24) : 0.32), Math.sin(a) * r);
        dummy.rotation.set(0, rng() * TAU, 0); dummy.scale.setScalar(s.r / 150 * randRange(rng, 1.0, 2.4));
        dummy.updateMatrix(); tufts.setMatrixAt(i, dummy.matrix);
      }
      for (let i = 0; i < 70; i++) {
        const a = rng() * TAU, r = s.r * randRange(rng, 0.9, 1.03);
        dummy.position.set(Math.cos(a) * r, s.r * randRange(rng, -0.1, 0.24), Math.sin(a) * r);
        dummy.rotation.set(0, Math.PI / 2 - a, 0); dummy.scale.set(randRange(rng, 10, 26), randRange(rng, 0.2, 0.6) * s.r, 1);
        dummy.updateMatrix(); hangs.setMatrixAt(i, dummy.matrix);
      }
      g.add(tufts, hangs);

      const topY = s.r * 0.28;
      const nv = 6;
      const trunks = new THREE.InstancedMesh(trunkGeo, barkMat, nv);
      const canopies = new THREE.InstancedMesh(canopyGeo, mossMat, nv);
      trunks.frustumCulled = canopies.frustumCulled = false;
      for (let i = 0; i < nv; i++) {
        const a = rng() * TAU, r = rng() * s.r * 0.5, sc = randRange(rng, 0.8, 1.9);
        dummy.position.set(Math.cos(a) * r, topY - 1, Math.sin(a) * r);
        dummy.rotation.set(0, rng() * TAU, 0); dummy.scale.setScalar(sc);
        dummy.updateMatrix(); trunks.setMatrixAt(i, dummy.matrix);
        dummy.position.y = topY + 8 * sc; dummy.updateMatrix(); canopies.setMatrixAt(i, dummy.matrix);
      }
      trunks.instanceMatrix.needsUpdate = canopies.instanceMatrix.needsUpdate = true;
      g.add(trunks, canopies);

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
        const fu = { uTime: { value: 0 } };
        fallUniforms.push(fu);
        const fall = new THREE.Mesh(
          new THREE.PlaneGeometry(20, fallH, 1, 10),
          new THREE.ShaderMaterial({
            uniforms: fu, transparent: true, depthWrite: false, side: THREE.DoubleSide,
            vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
            fragmentShader: `
              uniform float uTime; varying vec2 vUv;
              void main(){
                float a = smoothstep(0.0, 0.32, vUv.y) * smoothstep(1.0, 0.9, vUv.y);
                float streaks = 0.55 + 0.45*sin(vUv.x*46.0 + sin(vUv.y*14.0 + uTime*4.0)*2.0);
                float flow = fract(vUv.y*3.0 + uTime*0.9);
                float bright = 0.7 + 0.5*smoothstep(0.3, 0.0, abs(flow - 0.5));
                gl_FragColor = vec4(vec3(0.78, 0.93, 1.0)*bright, a*streaks*0.55);
              }`
          })
        );
        const fa = rng() * TAU;
        fall.position.set(Math.cos(fa) * s.r * 0.7, topY - fallH / 2 - 2, Math.sin(fa) * s.r * 0.7);
        fall.rotation.y = fa + Math.PI / 2;
        g.add(fall);
        const mist = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.smoke, color: 0xbfefff, transparent: true, opacity: 0.35, depthWrite: false }));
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
      for (const u of fallUniforms) u.uTime.value = t;
      vineMat.emissiveIntensity = 0.3 + night * 1.4;
      mossMat.emissiveIntensity = 0.15 + night * 0.6;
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
