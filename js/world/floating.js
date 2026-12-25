import * as THREE from 'three';
import { SITES, WORLD } from '../config.js';
import { TEX } from '../utils/textures.js';
import { makeNoise2D, fbm } from '../utils/noise.js';
import { mulberry32, randRange, TAU } from '../utils/math.js';

const dummy = new THREE.Object3D();

export async function buildIslands(scene, yieldFrame) {
  const rng = mulberry32(777);
  const noise = makeNoise2D(555);
  const group = new THREE.Group();
  scene.add(group);
  const islands = [];
  const colliders = [];
  const fallUniforms = [];

  const rockMat = new THREE.MeshStandardMaterial({ map: TEX.rock, roughness: 0.95, flatShading: true });
  const mossMat = new THREE.MeshStandardMaterial({ map: TEX.leaf, roughness: 0.9, emissive: 0x0a3a30, emissiveIntensity: 0.2 });
  const vineMat = new THREE.MeshStandardMaterial({ color: 0x19c8b4, emissive: 0x19c8b4, emissiveIntensity: 0.4, roughness: 0.7 });
  const tipMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 2.2, 2.2) });

  for (let idx = 0; idx < SITES.islands.length; idx++) {
    const s = SITES.islands[idx];
    const g = new THREE.Group();
    g.position.set(s.x, s.y, s.z);

    const geo = new THREE.IcosahedronGeometry(s.r, 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.set(pos.getX(i), pos.getY(i), pos.getZ(i));
      const n = fbm(noise, v.x * 0.02 + idx * 9, v.z * 0.02 + v.y * 0.015, 3);
      v.multiplyScalar(1 + n * 0.22);
      if (v.y > s.r * 0.28) v.y = s.r * 0.28 + n * s.r * 0.06; // plateau
      if (v.y < 0) { // taper into a hanging spike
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
    const rock = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: TEX.rock, vertexColors: true, roughness: 0.95, flatShading: true }));
    rock.castShadow = true;
    g.add(rock);

    // Plateau trees.
    const topY = s.r * 0.28;
    const trunkGeo = new THREE.CylinderGeometry(0.4, 0.9, 9, 6); trunkGeo.translate(0, 4.5, 0);
    const canopyGeo = new THREE.IcosahedronGeometry(4.4, 1); canopyGeo.scale(1, 0.7, 1);
    const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ map: TEX.bark, roughness: 0.95 }), 5);
    const canopies = new THREE.InstancedMesh(canopyGeo, mossMat, 5);
    trunks.frustumCulled = canopies.frustumCulled = false;
    for (let i = 0; i < 5; i++) {
      const a = rng() * TAU, r = rng() * s.r * 0.5;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, sc = randRange(rng, 0.7, 1.5);
      dummy.position.set(x, topY - 1, z); dummy.rotation.set(0, rng() * TAU, 0); dummy.scale.setScalar(sc);
      dummy.updateMatrix(); trunks.setMatrixAt(i, dummy.matrix);
      dummy.position.y = topY + 8 * sc; dummy.updateMatrix(); canopies.setMatrixAt(i, dummy.matrix);
    }
    trunks.instanceMatrix.needsUpdate = canopies.instanceMatrix.needsUpdate = true;
    g.add(trunks, canopies);

    // Hanging vines with glowing tips.
    const vineGeo = new THREE.CylinderGeometry(0.1, 0.22, 1, 4); vineGeo.translate(0, -0.5, 0);
    const vines = new THREE.InstancedMesh(vineGeo, vineMat, 10);
    const tips = new THREE.InstancedMesh(new THREE.SphereGeometry(0.35, 6, 5), tipMat, 10);
    vines.frustumCulled = tips.frustumCulled = false;
    for (let i = 0; i < 10; i++) {
      const a = rng() * TAU, r = s.r * randRange(rng, 0.55, 0.85);
      const x = Math.cos(a) * r, z = Math.sin(a) * r, len = randRange(rng, 14, 42);
      dummy.position.set(x, topY - s.r * 0.15, z); dummy.rotation.set(0, 0, randRange(rng, -0.06, 0.06)); dummy.scale.set(1, len, 1);
      dummy.updateMatrix(); vines.setMatrixAt(i, dummy.matrix);
      dummy.position.y -= len; dummy.scale.setScalar(1); dummy.updateMatrix(); tips.setMatrixAt(i, dummy.matrix);
    }
    vines.instanceMatrix.needsUpdate = tips.instanceMatrix.needsUpdate = true;
    g.add(vines, tips);

    // Waterfall ribbon.
    const fallH = s.y - 50;
    const fu = { uTime: { value: 0 } };
    fallUniforms.push(fu);
    const fall = new THREE.Mesh(
      new THREE.PlaneGeometry(6, fallH, 1, 8),
      new THREE.ShaderMaterial({
        uniforms: fu, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `
          uniform float uTime; varying vec2 vUv;
          void main(){
            float a = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
            float streaks = 0.55 + 0.45*sin(vUv.x*40.0 + sin(vUv.y*14.0 + uTime*4.0)*2.0);
            float flow = fract(vUv.y*3.0 + uTime*0.9);
            float bright = 0.7 + 0.5*smoothstep(0.3, 0.0, abs(flow - 0.5));
            gl_FragColor = vec4(vec3(0.75, 0.92, 1.0)*bright, a*streaks*0.5);
          }`
      })
    );
    const fa = rng() * TAU;
    fall.position.set(Math.cos(fa) * s.r * 0.7, topY - fallH / 2 - 2, Math.sin(fa) * s.r * 0.7);
    fall.rotation.y = fa + Math.PI / 2;
    g.add(fall);
    const mist = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.smoke, color: 0xbfefff, transparent: true, opacity: 0.35, depthWrite: false }));
    mist.position.set(fall.position.x, topY - fallH + 6, fall.position.z);
    mist.scale.set(40, 24, 1);
    g.add(mist);

    group.add(g);
    const col = { pos: new THREE.Vector3(s.x, s.y - s.r * 0.3, s.z), r: s.r * 0.92 };
    colliders.push(col);
    islands.push({ g, baseY: s.y, phase: idx * 1.7, col, r: s.r });
    await yieldFrame();
  }

  return {
    group, colliders,
    update(t, dt, night) {
      for (const u of fallUniforms) u.uTime.value = t;
      vineMat.emissiveIntensity = 0.3 + night * 1.4;
      mossMat.emissiveIntensity = 0.15 + night * 0.6;
      for (const isl of islands) {
        isl.g.position.y = isl.baseY + Math.sin(t * 0.12 + isl.phase) * 5;
        isl.g.rotation.y += dt * 0.002;
        isl.col.pos.set(isl.g.position.x, isl.g.position.y - isl.r * 0.3, isl.g.position.z);
      }
    }
  };
}
