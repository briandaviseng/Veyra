// Re-shapeable geometry for a creature that bends: tubes swept along a path and
// flat ribbons (quills, tail feathers). Many parts share one buffer / draw call.
import * as THREE from 'three';

const TAU = Math.PI * 2;
const T = new THREE.Vector3(), R = new THREE.Vector3(), U = new THREE.Vector3(), C = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0), FWD = new THREE.Vector3(0, 0, 1);

// computeVertexNormals on raw arrays: these meshes are rebuilt every frame
export function fastNormals(geo) {
  const p = geo.attributes.position.array, idx = geo.index.array;
  if (!geo.attributes.normal) geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(p.length), 3));
  const n = geo.attributes.normal.array;
  n.fill(0);
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    const bx = p[b], by = p[b + 1], bz = p[b + 2];
    const ux = p[c] - bx, uy = p[c + 1] - by, uz = p[c + 2] - bz;
    const vx = p[a] - bx, vy = p[a + 1] - by, vz = p[a + 2] - bz;
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    n[a] += x; n[a + 1] += y; n[a + 2] += z;
    n[b] += x; n[b + 1] += y; n[b + 2] += z;
    n[c] += x; n[c + 1] += y; n[c + 2] += z;
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.sqrt(n[i] * n[i] + n[i + 1] * n[i + 1] + n[i + 2] * n[i + 2]) || 1;
    n[i] /= l; n[i + 1] /= l; n[i + 2] /= l;
  }
  geo.attributes.normal.needsUpdate = true;
}

export class Tubes {
  // specs: [{ rings }], all with the same number of sides
  constructor(specs, sides) {
    this.sides = sides;
    const n = sides + 1;
    this.sin = []; this.cos = [];
    for (let k = 0; k < n; k++) { const a = (k % sides) / sides * TAU; this.sin.push(Math.sin(a)); this.cos.push(Math.cos(a)); }
    let verts = 0;
    this.tubes = specs.map(s => { const t = { rings: s.rings, at: verts }; verts += s.rings * n; return t; });
    const idx = [];
    for (const t of this.tubes) {
      for (let i = 0; i < t.rings - 1; i++) {
        for (let k = 0; k < sides; k++) {
          const a = t.at + i * n + k, b = a + n;
          idx.push(a, b, a + 1, b, b + 1, a + 1);
        }
      }
    }
    this.geo = new THREE.BufferGeometry();
    const attr = (size) => new THREE.BufferAttribute(new Float32Array(verts * size), size).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', attr(3));
    this.geo.setAttribute('normal', attr(3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(verts * 3).fill(1), 3));
    this.geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(verts * 2), 2));
    this.geo.setIndex(idx);
  }

  // path: array of Vector3 (ring centres); w / top / bot: half sizes per ring
  sweep(index, path, w, top, bot) {
    const t = this.tubes[index], n = this.sides + 1, pos = this.geo.attributes.position.array;
    for (let i = 0; i < t.rings; i++) {
      const c = path[i];
      T.copy(path[Math.min(t.rings - 1, i + 1)]).sub(path[Math.max(0, i - 1)]).normalize();
      R.crossVectors(Math.abs(T.y) > 0.92 ? FWD : UP, T).normalize();
      U.crossVectors(T, R);
      let o = (t.at + i * n) * 3;
      for (let k = 0; k < n; k++) {
        const sx = this.sin[k] * w[i], cy = this.cos[k], sy = cy * (cy > 0 ? (top ? top[i] : w[i]) : (bot ? bot[i] : w[i]));
        pos[o++] = c.x + R.x * sx + U.x * sy;
        pos[o++] = c.y + R.y * sx + U.y * sy;
        pos[o++] = c.z + R.z * sx + U.z * sy;
      }
    }
  }

  // v: per-ring texture coordinate
  setUV(index, v) {
    const t = this.tubes[index], n = this.sides + 1, uv = this.geo.attributes.uv;
    for (let i = 0; i < t.rings; i++) for (let k = 0; k < n; k++) uv.setXY(t.at + i * n + k, k / this.sides, v[i]);
    uv.needsUpdate = true;
  }

  // colours: per-ring hex values
  setColor(index, colors) {
    const t = this.tubes[index], n = this.sides + 1, col = this.geo.attributes.color;
    for (let i = 0; i < t.rings; i++) {
      C.setHex(colors[Math.min(i, colors.length - 1)]);
      for (let k = 0; k < n; k++) col.setXYZ(t.at + i * n + k, C.r, C.g, C.b);
    }
    col.needsUpdate = true;
  }

  commit() {
    const g = this.geo, n = this.sides + 1;
    fastNormals(g);
    const nr = g.attributes.normal.array;
    for (const t of this.tubes) {
      for (let i = 0; i < t.rings; i++) {          // weld the seam's shading
        const a = (t.at + i * n) * 3, b = a + this.sides * 3;
        for (let j = 0; j < 3; j++) nr[a + j] = nr[b + j] = (nr[a + j] + nr[b + j]) * 0.5;
      }
    }
    g.attributes.position.needsUpdate = true;
  }
}

export class Ribbons {
  constructor(specs) {
    let verts = 0;
    this.strips = specs.map(n => { const s = { n, at: verts }; verts += n * 2; return s; });
    const idx = [];
    for (const s of this.strips) {
      for (let i = 0; i < s.n - 1; i++) {
        const a = s.at + i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(verts * 3), 3));
    this.geo.setIndex(idx);
  }
  set(strip, i, p, side, width) {
    const o = (this.strips[strip].at + i * 2) * 3, a = this.geo.attributes.position.array;
    a[o] = p.x - side.x * width; a[o + 1] = p.y - side.y * width; a[o + 2] = p.z - side.z * width;
    a[o + 3] = p.x + side.x * width; a[o + 4] = p.y + side.y * width; a[o + 5] = p.z + side.z * width;
  }
  setColor(strip, colors) {
    const s = this.strips[strip], col = this.geo.attributes.color;
    for (let i = 0; i < s.n; i++) {
      C.setHex(colors[Math.min(i, colors.length - 1)]);
      col.setXYZ(s.at + i * 2, C.r, C.g, C.b);
      col.setXYZ(s.at + i * 2 + 1, C.r, C.g, C.b);
    }
  }
  commit() {
    fastNormals(this.geo);
    this.geo.attributes.position.needsUpdate = true;
  }
}

// Sample a Catmull-Rom curve through `pts` into `out` (both arrays of Vector3).
const cr = (a, b, c, d, f) => 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f * f * f);
export function spline(pts, out) {
  const n = pts.length - 1, m = out.length - 1;
  for (let i = 0; i <= m; i++) {
    const t = (i / m) * n, k = Math.min(n - 1, Math.floor(t)), f = t - k;
    const a = pts[Math.max(0, k - 1)], b = pts[k], c = pts[k + 1], d = pts[Math.min(n, k + 2)];
    out[i].set(cr(a.x, b.x, c.x, d.x, f), cr(a.y, b.y, c.y, d.y, f), cr(a.z, b.z, c.z, d.z, f));
  }
  return out;
}

// Linear interpolation of rows [key, a, b, ...] sorted by key.
export function table(rows, key, col) {
  if (key <= rows[0][0]) return rows[0][col];
  for (let i = 1; i < rows.length; i++) {
    if (key <= rows[i][0]) {
      const f = (key - rows[i - 1][0]) / (rows[i][0] - rows[i - 1][0]);
      return rows[i - 1][col] + (rows[i][col] - rows[i - 1][col]) * f;
    }
  }
  return rows[rows.length - 1][col];
}

export const vecs = (n) => Array.from({ length: n }, () => new THREE.Vector3());
