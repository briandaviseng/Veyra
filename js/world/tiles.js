// Tile-bucketed instancing: static per-tile matrices, per-frame visibility only.
// Also hosts the geometry merge used by titans, wildlife and bridges.
import * as THREE from 'three';
import { WORLD } from '../config.js';

const TILE = WORLD.tile;
const GRID = Math.ceil(WORLD.size / TILE);
const _frustum = new THREE.Frustum();
const _pm = new THREE.Matrix4();
const clampi = (v, a, b) => v < a ? a : v > b ? b : v;

export class TileField {
  constructor(scene) {
    this.scene = scene;
    this.records = [];
    this.dummy = new THREE.Object3D();
    this.col = new THREE.Color();
  }

  add({ geo, mat, items, place, colors, far, height = 20, castShadow = false }) {
    if (!items.length) return;
    const buckets = new Map();
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      const ix = clampi(Math.floor((p.x + WORLD.half) / TILE), 0, GRID - 1);
      const iz = clampi(Math.floor((p.z + WORLD.half) / TILE), 0, GRID - 1);
      const key = iz * GRID + ix;
      let b = buckets.get(key);
      if (!b) { b = []; buckets.set(key, b); }
      b.push(i);
    }
    const d = this.dummy, c = this.col;
    for (const [key, list] of buckets) {
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      mesh.frustumCulled = false;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = false;
      let sumH = 0;
      for (let j = 0; j < list.length; j++) {
        const it = items[list[j]];
        sumH += it.h || 0;
        place(d, it, list[j]);
        d.updateMatrix();
        mesh.setMatrixAt(j, d.matrix);
        if (colors) { colors(c, it, list[j]); mesh.setColorAt(j, c); }
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      this.scene.add(mesh);
      const ix = key % GRID, iz = (key / GRID) | 0;
      const cx = -WORLD.half + (ix + 0.5) * TILE;
      const cz = -WORLD.half + (iz + 0.5) * TILE;
      const cy = sumH / list.length + height * 0.5;
      this.records.push({
        mesh, cap: list.length, far,
        sphere: new THREE.Sphere(new THREE.Vector3(cx, cy, cz), TILE * 0.75 + height)
      });
    }
  }

  update(camera, playerPos) {
    _pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_pm);
    const px = playerPos.x, pz = playerPos.z;
    for (let i = 0; i < this.records.length; i++) {
      const r = this.records[i], s = r.sphere;
      const dx = s.center.x - px, dz = s.center.z - pz;
      const reach = r.far + s.radius;
      r.mesh.visible = (dx * dx + dz * dz) < reach * reach && _frustum.intersectsSphere(s);
    }
  }

  setDensity(f) {
    for (const r of this.records) r.mesh.count = Math.max(1, Math.round(r.cap * f));
  }
}

// Merge pre-transformed parts into one geometry (handles non-indexed sources).
export function mergeParts(parts) {
  let vc = 0, ic = 0;
  const prepped = parts.map(({ g, m }) => {
    const gg = g.clone();
    if (m) gg.applyMatrix4(m);
    if (!gg.index) {
      const n = gg.attributes.position.count;
      const arr = n > 65535 ? new Uint32Array(n) : new Uint16Array(n);
      for (let i = 0; i < n; i++) arr[i] = i;
      gg.setIndex(new THREE.BufferAttribute(arr, 1));
    }
    vc += gg.attributes.position.count;
    ic += gg.index.count;
    return gg;
  });
  const pos = new Float32Array(vc * 3), nor = new Float32Array(vc * 3), uv = new Float32Array(vc * 2);
  const idx = vc > 65535 ? new Uint32Array(ic) : new Uint16Array(ic);
  let vo = 0, io = 0;
  for (const gg of prepped) {
    pos.set(gg.attributes.position.array, vo * 3);
    nor.set(gg.attributes.normal.array, vo * 3);
    if (gg.attributes.uv) uv.set(gg.attributes.uv.array, vo * 2);
    const ia = gg.index.array;
    for (let i = 0; i < ia.length; i++) idx[io + i] = ia[i] + vo;
    vo += gg.attributes.position.count;
    io += ia.length;
    gg.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

// Convenience: a part positioned by an Object3D-like transform.
export function part(g, pos, quat, scale) {
  const m = new THREE.Matrix4();
  m.compose(pos, quat || new THREE.Quaternion(), scale || new THREE.Vector3(1, 1, 1));
  return { g, m };
}
