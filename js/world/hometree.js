// The great hometrees: a braided, buttressed trunk as wide as a city block, a
// crown that stands clear over every other tree, and vines hanging off it all.
import * as THREE from 'three';
import { heightAt } from './terrain.js';
import { GREAT_TREES } from './plateau.js';
import { Geo, CELL, crown, strand, foliageMaterial } from './foliage.js';
import { makeNoise2D, fbm } from '../utils/noise.js';
import { mulberry32, lerp, smoothstep, TAU } from '../utils/math.js';

const FINS = 8;
const TINTS = [0x55d676, 0x46c488, 0x74dc58, 0x3fbf96, 0x9ad84e];

// radius of the trunk proper at a height fraction
const core = (t) => 0.4 + 0.62 * Math.pow(Math.max(0, 1 - t), 2.3);

// Weathered bark, its own: long irregular furrows, pale ridges, patches of moss. Tiles both ways.
function barkTexture() {
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
  const ctx = c.getContext('2d'), img = ctx.createImageData(N, N);
  const noise = makeNoise2D(7311);
  // noise wrapped onto a torus-like blend so the edges meet
  const tile = (x, y, fx, fy) => {
    const s = x / N, t = y / N, at = (px, py) => fbm(noise, px * fx, py * fy, 3);
    return (at(x, y) * (1 - s) + at(x - N, y) * s) * (1 - t) + (at(x, y - N) * (1 - s) + at(x - N, y - N) * s) * t;
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const bend = tile(x, y, 0.02, 0.012) * 26;
    const ridge = Math.abs(tile((x + bend + N) % N, y, 0.075, 0.009));
    const furrow = smoothstep(0.02, 0.2, ridge);
    const grain = tile(x, y, 0.22, 0.05), blot = tile(x, y, 0.022, 0.022);
    const v = 0.5 + 0.5 * furrow + grain * 0.28 + blot * 0.16;
    const moss = smoothstep(0.1, 0.3, tile(x, y, 0.028, 0.02) + grain * 0.2);
    const k = (y * N + x) * 4;
    img.data[k] = lerp(184, 92, moss) * v;
    img.data[k + 1] = lerp(166, 134, moss) * v;
    img.data[k + 2] = lerp(138, 72, moss) * v;
    img.data[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// The same limbs are used by both levels of detail, so the outline never jumps.
function plan(tree) {
  const rng = mulberry32(tree.seed * 977);
  const { H, R } = tree;
  const fins = Array.from({ length: FINS }, (_, i) => ({ a: (i + rng() * 0.55) / FINS * TAU, len: R * (2.1 + rng() * 1.5) }));
  const limbs = [];
  const N = 11;
  for (let i = 0; i < N; i++) {
    const a = i * 2.39996 + rng() * 0.5;
    const t = 0.5 + 0.34 * (i / (N - 1)) + (rng() - 0.5) * 0.04;
    const len = H * (0.45 - 0.22 * (i / (N - 1))) * (0.85 + rng() * 0.3);
    const lift = H * (0.07 + rng() * 0.07);
    const c = Math.cos(a), s = Math.sin(a), y = t * H;
    limbs.push({
      a, y, len,
      pts: [
        [c * R * core(t) * 0.5, y - H * 0.02, s * R * core(t) * 0.5],
        [c * len * 0.34, y + lift * 0.95, s * len * 0.34],
        [c * len * 0.68 + (rng() - 0.5) * 16, y + lift * 1.15, s * len * 0.68 + (rng() - 0.5) * 16],
        [c * len, y + lift * 1.6, s * len]
      ]
    });
  }
  return { fins, limbs };
}

// The bole: one skin with twisting ribs that flare into buttress fins at the foot.
function bole(tree, P, COLS, ROWS) {
  const { H, R } = tree;
  const noise = makeNoise2D(tree.seed * 31);
  const pos = [], uv = [], col = [], idx = [];
  const top = 0.9;
  for (let j = 0; j <= ROWS; j++) {
    const u = j / ROWS, t = Math.pow(u, 1.35) * top;
    for (let i = 0; i <= COLS; i++) {
      const a = i / COLS * TAU, c = Math.cos(a), s = Math.sin(a);
      const twist = a * 6 + t * 13 + fbm(noise, c * 1.5, s * 1.5 + t * 4, 3) * 4;
      const rib = Math.pow(Math.abs(Math.sin(twist * 0.5)), 0.6) * 0.3 - 0.15;
      const lump = fbm(noise, c * 2.6 + 9, s * 2.6 + t * 9, 3) * 0.2;
      let r = R * core(t) * (1 + rib + lump) * (t > 0.82 ? lerp(1, 0.55, smoothstep(0.82, top, t)) : 1);
      // the buttresses
      let fin = 0;
      for (const f of P.fins) {
        let d = Math.atan2(Math.sin(a - f.a - t * 1.6), Math.cos(a - f.a - t * 1.6));
        fin = Math.max(fin, Math.exp(-d * d / 0.014) * f.len * 0.85 * Math.pow(Math.max(0, 1 - t / 0.26), 1.7));
      }
      r += fin;
      pos.push(c * r, t * H - (j === 0 ? 14 : 0), s * r);
      uv.push(i / COLS * 7, t * H / 70);
      // moss climbing from the roots, pale weathered bark above
      const moss = smoothstep(0.34, 0.02, t + lump * 0.7 - (fin > R ? 0.05 : 0));
      const k = 1 + rib * 1.6 + lump;
      col.push(lerp(1.15, 0.55, moss) * k, lerp(1.08, 0.8, moss) * k, lerp(0.98, 0.5, moss) * k);
    }
  }
  const w = COLS + 1;
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
    const a = j * w + i;
    idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Round bark-wrapped stems: the braids round the bole and the limbs.
function stems(list, sides) {
  const pos = [], uv = [], col = [], idx = [];
  const p = new THREE.Vector3(), T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3(1, 0, 0);
  for (const { pts, r0, r1, shade = 1, steps } of list) {
    const curve = new THREE.CatmullRomCurve3(pts.map(q => new THREE.Vector3(q[0], q[1], q[2])));
    const len = curve.getLength(), base = pos.length / 3;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      curve.getPoint(t, p); curve.getTangent(t, T);
      N.crossVectors(Math.abs(T.y) > 0.94 ? side : up, T).normalize(); B.crossVectors(T, N);
      const r = lerp(r0, r1, Math.pow(t, 0.8));
      for (let s = 0; s <= sides; s++) {
        const a = s / sides * TAU, c = Math.cos(a), sn = Math.sin(a);
        pos.push(p.x + (N.x * c + B.x * sn) * r, p.y + (N.y * c + B.y * sn) * r, p.z + (N.z * c + B.z * sn) * r);
        uv.push(s / sides * 2, t * len / 70);
        const k = shade * (0.92 + 0.16 * Math.sin(a * 3 + t * 20));
        col.push(1.08 * k, 1.02 * k, 0.94 * k);
      }
    }
    const w = sides + 1;
    for (let i = 0; i < steps; i++) for (let s = 0; s < sides; s++) {
      const k = base + i * w + s;
      idx.push(k, k + 1, k + w, k + 1, k + w + 1, k + w);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function woodwork(tree, P, near) {
  const { H, R } = tree;
  const rng = mulberry32(tree.seed * 613);
  const list = [];
  // braids spiralling from the roots up into the head
  for (let i = 0; i < 7; i++) {
    const a0 = i / 7 * TAU + rng() * 0.6, turn = 1.3 + rng() * 1.2, pts = [];
    for (let k = 0; k <= 7; k++) {
      const t = k / 7 * 0.66, a = a0 + t * turn * 2.1;
      const r = R * (core(t) * 1.02 + Math.pow(1 - k / 7, 4) * (1.3 + rng() * 0.5));
      pts.push([Math.cos(a) * r, t * H - (k === 0 ? 10 : 0), Math.sin(a) * r]);
    }
    list.push({ pts, r0: R * (0.17 + rng() * 0.08), r1: R * 0.05, shade: 0.86, steps: near ? 34 : 14 });
  }
  for (const L of P.limbs) {
    const thick = R * (0.3 - 0.15 * (L.y / H - 0.5) / 0.34);
    list.push({ pts: L.pts, r0: thick, r1: thick * 0.16, steps: near ? 16 : 6 });
    if (near) for (const [k, turn] of [[1, 0.9], [2, -0.85]]) {
      const q = L.pts[k], a = L.a + turn, l = L.len * (0.24 + rng() * 0.14);
      list.push({ pts: [q, [q[0] + Math.cos(a) * l * 0.55, q[1] + l * 0.3, q[2] + Math.sin(a) * l * 0.55], [q[0] + Math.cos(a) * l, q[1] + l * 0.36, q[2] + Math.sin(a) * l]], r0: thick * 0.4, r1: thick * 0.08, steps: 8 });
    }
  }
  // the leader, up into the crown
  list.push({ pts: [[0, H * 0.78, 0], [R * 0.25, H * 0.9, -R * 0.12], [0, H * 0.99, 0]], r0: R * 0.3, r1: R * 0.07, steps: 8 });
  return stems(list, near ? 10 : 5);
}

function leaves(tree, P, near) {
  const { H, R } = tree;
  const G = new Geo(), rng = mulberry32(tree.seed * 41 + (near ? 1 : 2));
  const size = Math.min(8.6, H * 0.016), k = near ? 1 : 0.17, big = near ? 1 : 2.5;
  const pad = (c, rx, ry, n) => crown(G, rng, { c, rx, ry, n: Math.max(7, Math.round(n * k)), size: size * big, under: 0.2, sway: 0.7, glowEvery: near ? 29 : 0 });
  const hang = (x, y, z, spread, count, lo, hi) => {
    for (let i = 0; i < (near ? count : Math.ceil(count * 0.18)); i++) {
      const a = rng() * TAU, r = Math.sqrt(rng()) * spread;
      strand(G, [x + Math.cos(a) * r, y - rng() * 6, z + Math.sin(a) * r], lo + rng() * (hi - lo), near ? 3.0 : 7, { v: 0.5 + rng() * 0.24, sway: 1.5, glow: i % 6 === 0 ? 0.3 : 0 });
    }
  };
  for (const L of P.limbs) {
    const tip = L.pts[3], mid = L.pts[2], c = Math.cos(L.a), s = Math.sin(L.a);
    const w = H * 0.118;
    pad([tip[0], tip[1] + 6, tip[2]], w, H * 0.033, 250);
    pad([tip[0] - s * w * 0.9, tip[1] - 3, tip[2] + c * w * 0.9], w * 0.7, H * 0.026, 130);
    pad([mid[0] + s * w * 0.95, mid[1] + 14, mid[2] - c * w * 0.95], w * 0.78, H * 0.028, 150);
    hang(tip[0], tip[1], tip[2], w * 0.9, 9, H * 0.05, H * 0.2);
    hang(mid[0], mid[1] - 4, mid[2], 16, 5, H * 0.08, H * 0.3);
  }
  pad([0, H * 1.01, 0], H * 0.19, H * 0.06, 460);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * TAU + rng(), r = H * (0.12 + rng() * 0.07);
    pad([Math.cos(a) * r, H * (0.89 + rng() * 0.07), Math.sin(a) * r], H * 0.115, H * 0.036, 200);
    hang(Math.cos(a) * r, H * 0.88, Math.sin(a) * r, H * 0.08, 7, H * 0.06, H * 0.22);
  }
  // ferns and moss beards clinging to the bole and the tops of the buttresses
  if (near) {
    for (let i = 0; i < 90; i++) {
      const t = Math.pow(rng(), 1.5) * 0.66 + 0.03, a = rng() * TAU, r = R * core(t) * 1.06;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, s = 3 + rng() * 6;
      crown(G, rng, { c: [x, t * H, z], rx: s, ry: s * 0.6, n: 9, size: s * 0.42, under: 0.4, sway: 0.2 });
      if (i % 2) strand(G, [x * 1.08, t * H, z * 1.08], 12 + rng() * 34, 2.0, { v: 0.55, sway: 0.7 });
    }
    for (const f of P.fins) for (let i = 1; i < 7; i++) {
      const u = i / 7, r = R * core(0) + f.len * 0.85 * (1 - u) * 0.92, y = H * 0.26 * (1 - Math.pow((1 - u), 0.59)) + 3;
      const a = f.a + y / H * 1.6;
      crown(G, rng, { c: [Math.cos(a) * r, y, Math.sin(a) * r], rx: 6, ry: 3.6, n: 12, size: 2.6, cell: CELL.frond, under: 0.3, sway: 0.2 });
    }
  }
  return G.build();
}

export function buildHometrees(scene) {
  const group = new THREE.Group();
  scene.add(group);
  const map = barkTexture();
  const barkMat = new THREE.MeshLambertMaterial({ map, vertexColors: true });
  // projected from three sides, so the buttresses never smear the grain
  barkMat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBarkP, vBarkN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBarkP = position; vBarkN = normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBarkP, vBarkN;')
      .replace('#include <map_fragment>', `
        vec3 bw = pow(abs(normalize(vBarkN)), vec3(4.0)); bw /= bw.x + bw.y + bw.z;
        vec4 bark = texture2D(map, vBarkP.zy / 62.0) * bw.x + texture2D(map, vBarkP.xy / 62.0) * bw.z + texture2D(map, vBarkP.xz / 62.0) * bw.y;
        diffuseColor *= bark;`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.14;');
  };
  barkMat.customProgramCacheKey = () => 'hometreebark';
  const leafMat = foliageMaterial();
  const colliders = [], trees = [], discs = [];
  GREAT_TREES.forEach((tree, n) => {
    const y = heightAt(tree.x, tree.z) - 3;
    const P = plan(tree);
    const lod = (near) => {
      const g = new THREE.Group();
      const trunk = new THREE.Mesh(bole(tree, P, near ? 144 : 40, near ? 54 : 18), barkMat);
      const wood = new THREE.Mesh(woodwork(tree, P, near), barkMat);
      const leaf = new THREE.InstancedMesh(leaves(tree, P, near), leafMat, 1);
      leaf.setMatrixAt(0, new THREE.Matrix4());
      leaf.setColorAt(0, new THREE.Color(TINTS[n % TINTS.length]));
      leaf.computeBoundingSphere();
      trunk.castShadow = near; wood.castShadow = near;
      g.add(trunk, wood, leaf);
      g.position.set(tree.x, y, tree.z);
      group.add(g);
      return g;
    };
    trees.push({ x: tree.x, z: tree.z, near: lod(true), far: lod(false) });
    colliders.push({ kind: 'cyl', x: tree.x, z: tree.z, y0: y - 12, y1: y + tree.H * 0.86, rBase: tree.R * 1.12, rTop: tree.R * 0.44, curve: 2.3 });
    for (const f of P.fins) for (const [u, tall] of [[0.3, 0.12], [0.6, 0.06]]) {
      const r = tree.R * core(0) + f.len * u, a = f.a + tall * 0.6;
      colliders.push({ kind: 'cyl', x: tree.x + Math.cos(a) * r, z: tree.z + Math.sin(a) * r, y0: y - 8, y1: y + tree.H * tall, rBase: f.len * 0.2, rTop: f.len * 0.08, curve: 1.4 });
    }
    discs.push({ x: tree.x, z: tree.z, r: tree.H * 0.34, h: y + tree.H * 0.88 });
  });
  return {
    group, colliders, discs,
    update(pos) {
      for (const t of trees) {
        const near = Math.hypot(t.x - pos.x, t.z - pos.z) < 2600;
        t.near.visible = near; t.far.visible = !near;
      }
    }
  };
}
