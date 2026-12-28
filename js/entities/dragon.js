// The Veyra: a banshee-style flyer built from real animals. Pterosaur skull and
// hooked beak, splayed twin crest, throat pouch, one broad pair of finger-wings
// with sunbittern eyespots, a feathered tail fan and two racket streamers.
// The hide is one continuous surface re-shaped every frame, so neck and tail
// bend smoothly; wings fold into forelimbs to perch.
import * as THREE from 'three';
import { clamp, damp, lerp, TAU } from '../utils/math.js';
import { mergeParts, part } from '../world/tiles.js';
import { Sound } from '../audio.js';
import { buildDragonSkin, planUV } from './dragonSkin.js';
import { Tubes, Ribbons, spline, table, vecs, fastNormals } from './dragonGeo.js';

const V = vecs(8);
const HEAD = new THREE.Vector3(), LOOK = new THREE.Vector3();

// torso cross-sections: z, centre y, half width, height above, depth below
const TORSO = [
  [0.9, 0.02, 0.34, 0.38, 0.36], [1.6, 0.05, 0.50, 0.55, 0.55], [2.4, 0.08, 0.56, 0.68, 0.70],
  [3.3, 0.10, 0.74, 0.80, 1.02], [4.2, 0.14, 0.92, 0.82, 1.22], [4.9, 0.24, 0.78, 0.68, 0.92],
  [5.5, 0.36, 0.50, 0.50, 0.60]
];
const SKULL = [
  [-0.2, 0, 0.22, 0.25, 0.28], [0.15, 0.04, 0.40, 0.38, 0.30], [0.55, 0.06, 0.43, 0.37, 0.24],
  [0.95, 0.03, 0.28, 0.25, 0.14], [1.45, 0, 0.18, 0.18, 0.09], [1.95, -0.04, 0.12, 0.15, 0.07],
  [2.3, -0.12, 0.07, 0.11, 0.05], [2.52, -0.30, 0.012, 0.02, 0.012]
];
const JAW = [
  [0, 0, 0.28, 0.07, 0.17], [0.6, 0, 0.23, 0.06, 0.13], [1.25, 0, 0.14, 0.04, 0.09],
  [1.8, 0, 0.085, 0.035, 0.06], [2.12, 0.02, 0.012, 0.01, 0.012]
];
const TAIL_N = 24, BODY_N = 18, NECK_N = 16, TAIL_LEN = 6.4;

// wing bones: upper arm, forearm, then four two-jointed fingers [len, len, sweep, sweep]
const HUM = 2.2, FORE = 3.0;
const FINGERS = [
  [3.6, 3.2, 0.10, -0.30], [3.0, 2.8, -0.42, -0.78], [2.4, 2.4, -0.90, -1.25], [1.9, 1.9, -1.40, -1.75]
];
const DIVE1 = [0.55, 0.42, 0.30, 0.18], DIVE2 = [0.80, 0.62, 0.45, 0.30];

function loftStatic(rows, rings, sides, vOf) {
  const t = new Tubes([{ rings }], sides);
  const path = vecs(rings), w = [], top = [], bot = [], v = [];
  const z0 = rows[0][0], z1 = rows[rows.length - 1][0];
  for (let i = 0; i < rings; i++) {
    const z = lerp(z0, z1, i / (rings - 1));
    path[i].set(0, table(rows, z, 1), z);
    w.push(table(rows, z, 2)); top.push(table(rows, z, 3)); bot.push(table(rows, z, 4));
    v.push(vOf(i / (rings - 1)));
  }
  t.sweep(0, path, w, top, bot);
  t.setUV(0, v);
  t.commit();
  return t.geo;
}

// flat fan of skin around points[0], coloured per point
function fan(points, colors) {
  const pos = [], col = [], idx = [], c = new THREE.Color();
  points.forEach((p, i) => { pos.push(...p); c.setHex(colors[i]); col.push(c.r, c.g, c.b); });
  for (let i = 1; i < points.length - 1; i++) idx.push(0, i, i + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function grid(na, nb, base, idx) {
  for (let a = 0; a < na - 1; a++) {
    for (let b = 0; b < nb - 1; b++) {
      const i = base + a * nb + b, j = i + nb;
      idx.push(i, j, i + 1, j, j + 1, i + 1);
    }
  }
  return base + na * nb;
}

const bez = (out, a, c, b, t) => {
  const u = 1 - t;
  return out.set(
    u * u * a.x + 2 * u * t * c.x + t * t * b.x,
    u * u * a.y + 2 * u * t * c.y + t * t * b.y,
    u * u * a.z + 2 * u * t * c.z + t * t * b.z);
};
const aim = (out, from, side, len, sweep, lift) => out.set(
  from.x + side * Math.cos(sweep) * Math.cos(lift) * len,
  from.y + Math.sin(lift) * len,
  from.z + Math.sin(sweep) * Math.cos(lift) * len);

export class Dragon {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.scale.setScalar(0.62);
    scene.add(this.group);
    this.body = new THREE.Group();              // crouches to the ground when perched
    this.group.add(this.body);
    this.phase = 0; this.roarT = 0; this.flash = 0; this.prevFlapSin = 0; this.t = 0;
    this.diveS = 0; this.fold = 0; this.flare = 0; this.bankS = 0; this.pitchS = 0;
    this.flapListeners = [];
    this.memUniforms = { uBack: { value: 0 }, uSunTint: { value: new THREE.Color(0xffd9a0) } };

    this.buildMaterials();
    this.buildBody();
    this.buildHead();
    this.wings = [this.buildWing(1), this.buildWing(-1)];
    this.buildLimbs();
    this.buildPlumage();
    this.buildSaddle();
    this.wingtips = [new THREE.Vector3(), new THREE.Vector3()];
    this.update(0, { speed: 14 });
  }

  buildMaterials() {
    const skin = buildDragonSkin();
    this.skin = skin;
    // a cool edge light keeps the silhouette clear of the forest behind it
    const rim = (m) => {
      m.onBeforeCompile = (s) => {
        s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(0.20, 0.55, 0.65) * pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0) * 0.28;');
      };
      m.customProgramCacheKey = () => 'veyrim';
      return m;
    };
    const hide = (maps) => rim(new THREE.MeshStandardMaterial({
      map: maps.map, bumpMap: maps.bump, bumpScale: 0.06, roughness: 0.52, metalness: 0.06,
      emissive: 0xffffff, emissiveMap: maps.glow, emissiveIntensity: 0.14
    }));
    this.skinMat = hide(skin.body);
    this.headMat = hide(skin.head);
    const sail = new THREE.MeshStandardMaterial({
      map: skin.wing.map, bumpMap: skin.wing.bump, bumpScale: 0.035, side: THREE.DoubleSide,
      roughness: 0.62, metalness: 0, emissive: 0xffffff, emissiveMap: skin.wing.glow, emissiveIntensity: 0.1
    });
    sail.onBeforeCompile = (s) => {
      s.uniforms.uBack = this.memUniforms.uBack;
      s.uniforms.uSunTint = this.memUniforms.uSunTint;
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uBack;\nuniform vec3 uSunTint;')
        .replace('#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * uSunTint * (0.17 + uBack * smoothstep(0.2, 0.9, vMapUv.y) * 1.5);');
    };
    sail.customProgramCacheKey = () => 'veysail';
    this.memMat = sail;
    this.limbMat = rim(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.05 }));
    this.featherMat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.6, emissive: 0x1c0a06 });
    this.hornMat = new THREE.MeshStandardMaterial({ color: 0x1a1230, roughness: 0.35, metalness: 0.15 });
    this.toothMat = new THREE.MeshStandardMaterial({ color: 0xf2e6c8, roughness: 0.32 });
    this.darkMat = new THREE.MeshStandardMaterial({ color: 0x0c0810, roughness: 0.25 });
  }

  add(geo, mat, parent, pos, rot, scale) {
    const m = new THREE.Mesh(geo, mat);
    if (pos) m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    if (scale) Array.isArray(scale) ? m.scale.set(scale[0], scale[1], scale[2]) : m.scale.setScalar(scale);
    m.castShadow = true;
    (parent || this.body).add(m);
    return m;
  }

  // a mesh whose vertices move: never culled by its stale bounds
  live(geo, mat, shadow = true) {
    const m = this.add(geo, mat);
    m.frustumCulled = false;
    m.castShadow = shadow;
    return m;
  }

  buildBody() {
    const n = TAIL_N + BODY_N + NECK_N;
    this.spine = { path: vecs(n), w: new Float32Array(n), t: new Float32Array(n), b: new Float32Array(n) };
    this.hide = new Tubes([{ rings: n }], 24);
    const v = [];
    for (let i = 0; i < TAIL_N; i++) v.push(0.45 * (i / TAIL_N));
    for (let i = 0; i < BODY_N; i++) v.push(0.45 + 0.23 * (i / (BODY_N - 1)));
    for (let i = 1; i <= NECK_N; i++) v.push(0.68 + 0.32 * (i / NECK_N));
    this.hide.setUV(0, v);
    this.live(this.hide.geo, this.skinMat);
  }

  buildHead() {
    const head = new THREE.Group();
    head.scale.setScalar(1.14);
    this.body.add(head);
    this.head = head;
    this.add(loftStatic(SKULL, 22, 18, f => f), this.headMat, head);
    this.jaw = new THREE.Group();
    this.jaw.position.set(0, -0.2, 0.2);
    head.add(this.jaw);
    this.add(loftStatic(JAW, 14, 14, f => 0.1 + f * 0.6), this.headMat, this.jaw);

    const teeth = (rows, z0, z1, n, dir, col, shift) => {
      const out = [];
      for (let i = 0; i < n; i++) {
        const z = lerp(z0, z1, i / (n - 1)), len = 0.09 + (i % 3 === 1 ? 0.09 : 0);
        for (const sx of [-1, 1]) {
          const cone = new THREE.ConeGeometry(0.028, len, 5);
          const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(dir < 0 ? Math.PI : 0, 0, sx * -0.12 * dir));
          out.push(part(cone, new THREE.Vector3(sx * table(rows, z + shift, 2) * 0.82,
            table(rows, z + shift, 1) + dir * (table(rows, z + shift, col) * 0.55 + len * 0.45), z), q));
        }
      }
      return mergeParts(out);
    };
    this.add(teeth(SKULL, 0.7, 2.1, 9, -1, 4, 0), this.toothMat, head);
    this.add(teeth(JAW, 0.5, 1.9, 8, 1, 3, 0), this.toothMat, this.jaw);
    this.add(new THREE.SphereGeometry(0.14, 8, 6), this.darkMat, this.jaw, [0, 0.01, 0.55], null, [1.1, 0.35, 3.2]);

    const irisMat = new THREE.MeshStandardMaterial({ map: this.skin.eye, transparent: true, alphaTest: 0.2, roughness: 0.12, emissive: 0xffa024, emissiveMap: this.skin.eye, emissiveIntensity: 0.55 });
    const ball = new THREE.SphereGeometry(0.125, 12, 10), disc = new THREE.CircleGeometry(0.118, 18);
    for (const sx of [-1, 1]) {
      const eg = new THREE.Group();
      eg.position.set(sx * 0.37, 0.13, 0.62);
      eg.rotation.y = sx * 1.12;
      head.add(eg);
      this.add(ball, this.darkMat, eg);
      this.add(disc, irisMat, eg, [0, 0, 0.11]);
      this.add(new THREE.SphereGeometry(1, 10, 6), this.hornMat, head, [sx * 0.36, 0.28, 0.62], [0.12, sx * -0.3, sx * -0.35], [0.14, 0.07, 0.36]);
      this.add(new THREE.SphereGeometry(0.035, 6, 5), this.darkMat, head, [sx * 0.085, 0.09, 1.82]);
    }

    // twin sail crests, splayed so they read from the saddle
    this.crest = new THREE.Group();
    this.crest.position.set(0, 0.26, 0.2);
    head.add(this.crest);
    const sail = [[0, 0.06, -0.05], [0, 0.04, 0.72], [0, 1.45, -0.2], [0, 0.72, -0.38], [0, 1.22, -1.1], [0, 0.5, -0.92], [0, 0.66, -1.62], [0, 0, -0.3]];
    const sailCol = [0xffb430, 0xf0502c, 0xc41f48, 0xf08a24, 0x9a1c5c, 0xf08a24, 0x44146a, 0x1d6f78];
    for (const sx of [-1, 1]) {
      const g = new THREE.Group();
      g.position.x = sx * 0.1;
      g.rotation.z = -sx * 0.42;
      this.crest.add(g);
      this.add(fan(sail, sailCol), this.featherMat, g);
      const ribs = [];
      for (const tip of [2, 4, 6]) {
        const to = new THREE.Vector3(...sail[tip]), from = new THREE.Vector3(0, 0.02, 0.2);
        const d = to.clone().sub(from), len = d.length();
        const cone = new THREE.ConeGeometry(0.035, len, 5);
        ribs.push(part(cone, from.clone().addScaledVector(d, 0.5),
          new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())));
      }
      this.add(mergeParts(ribs), this.hornMat, g);
    }

    // cheek frills that flare with a roar
    this.frills = [-1, 1].map(sx => {
      const pts = [[0, 0, 0], [sx * 0.18, 0.34, -0.45], [sx * 0.46, 0.2, -0.82], [sx * 0.3, 0, -0.5], [sx * 0.5, -0.14, -0.72], [sx * 0.2, -0.2, -0.3], [0, -0.14, 0.04]];
      return this.add(fan(pts, [0x1d8a86, 0xf0502c, 0xffc23d, 0xc41f48, 0xffc23d, 0xc41f48, 0x1d8a86]), this.featherMat, head, [sx * 0.34, -0.04, 0.14]);
    });

    const pouchMat = new THREE.MeshStandardMaterial({ color: 0xd8352c, roughness: 0.42, emissive: 0x3a0806 });
    this.pouch = this.add(new THREE.SphereGeometry(1, 14, 10), pouchMat, head, [0, -0.36, 0.0], [0.12, 0, 0], [0.19, 0.19, 0.46]);
  }

  buildWing(side) {
    const w = {
      side,
      S: new THREE.Vector3(side * 0.66, 0.46, 4.35), H: new THREE.Vector3(side * 0.40, 0.22, 1.2),
      E: new THREE.Vector3(), W: new THREE.Vector3(),
      K: vecs(4), T: vecs(4), C: vecs(4),
      pose: { hum: [0, 0], fore: [0, 0], fingers: FINGERS.map(() => [0, 0, 0, 0]) }
    };
    const idx = [];
    let n = 0;
    for (let i = 0; i < 3; i++) n = grid(10, 6, n, idx);   // between the fingers
    n = grid(12, 9, n, idx);                               // arm to flank
    n = grid(10, 3, n, idx);                               // leading web
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    g.setIndex(idx);
    w.sail = g;

    // texture coordinates come from the flat, spread wing seen from above
    this.restPose(w.pose);
    this.solveWing(w);
    this.shapeSail(w, 0, 0, 0);
    const p = g.attributes.position, uv = g.attributes.uv.array;
    for (let i = 0; i < n; i++) planUV(p.getX(i), p.getZ(i), uv, i * 2);
    this.live(g, this.memMat, false);

    const specs = [{ rings: 15 }, ...FINGERS.map(() => ({ rings: 11 })), { rings: 5 }, { rings: 5 }, { rings: 5 }];
    w.bones = new Tubes(specs, 7);
    const armCol = [];
    const c = new THREE.Color(0x1b5570), d = new THREE.Color(0x4a1a58);
    for (let i = 0; i < 15; i++) armCol.push(c.clone().lerp(d, i / 14).getHex());
    w.bones.setColor(0, armCol);
    for (let i = 0; i < 4; i++) w.bones.setColor(1 + i, [0x4a1a58, 0x451850, 0x3c1446, 0x34113e, 0x2c0e36, 0x260c30, 0x200a2a, 0x1a0824, 0x16071e, 0x120618, 0x100512]);
    for (let i = 0; i < 3; i++) w.bones.setColor(5 + i, [0x3a1648, 0x6a4050, 0xc8a878, 0xf0dcae, 0xfff0d0]);
    w.paths = [vecs(15), ...FINGERS.map(() => vecs(11)), vecs(5), vecs(5), vecs(5)];
    this.live(w.bones.geo, this.limbMat);
    return w;
  }

  restPose(pose) {
    pose.hum[0] = -0.38; pose.hum[1] = 0;
    pose.fore[0] = 0.40; pose.fore[1] = 0;
    FINGERS.forEach((f, i) => { const q = pose.fingers[i]; q[0] = f[2]; q[1] = 0; q[2] = f[3]; q[3] = 0; });
  }

  solveWing(w) {
    const p = w.pose;
    aim(w.E, w.S, w.side, HUM, p.hum[0], p.hum[1]);
    aim(w.W, w.E, w.side, FORE, p.fore[0], p.fore[1]);
    for (let i = 0; i < 4; i++) {
      const q = p.fingers[i];
      aim(w.K[i], w.W, w.side, FINGERS[i][0], q[0], q[1]);
      aim(w.T[i], w.K[i], w.side, FINGERS[i][1], q[2], q[3]);
      // control point of the curve that bows through the knuckle
      w.C[i].copy(w.K[i]).multiplyScalar(2).addScaledVector(w.W, -0.5).addScaledVector(w.T[i], -0.5);
      w.C[i].lerp(w.K[i], 0.3);
    }
  }

  shapeSail(w, camber, ripple, time) {
    const pos = w.sail.attributes.position.array;
    const [a, b, q, arm, lead, tr, c1, c2] = V;
    let o = 0;
    const put = (p) => { pos[o++] = p.x; pos[o++] = p.y; pos[o++] = p.z; };
    for (let i = 0; i < 3; i++) {
      for (let ri = 0; ri < 10; ri++) {
        const r = ri / 9;
        bez(a, w.W, w.C[i], w.T[i], r);
        bez(b, w.W, w.C[i + 1], w.T[i + 1], r);
        const gap = a.distanceTo(b);
        for (let wi = 0; wi < 6; wi++) {
          const f = wi / 5, s = Math.sin(Math.PI * f);
          q.copy(a).lerp(b, f);
          q.lerp(w.W, 0.17 * s * r * r * r * r);          // scalloped trailing edge
          q.y += s * r * (camber * gap + ripple * Math.sin(time * 17 - r * 9 + f * 3 + i * 2));
          put(q);
        }
      }
    }
    const armAt = (out, s) => (s < 0.42 ? out.copy(w.S).lerp(w.E, s / 0.42) : out.copy(w.E).lerp(w.W, (s - 0.42) / 0.58));
    c1.copy(w.H).lerp(w.T[3], 0.5); c1.z += 0.55;
    for (let ai = 0; ai < 12; ai++) {
      const s = ai / 11;
      armAt(arm, s);
      bez(tr, w.H, c1, w.T[3], s);
      for (let ti = 0; ti < 9; ti++) {
        const t = ti / 8;
        q.copy(arm).lerp(tr, t);
        // meet the last finger's curve exactly along the outer edge
        bez(lead, w.W, w.C[3], w.T[3], t);
        a.copy(w.W).lerp(w.T[3], t);
        q.addScaledVector(lead.sub(a), s);
        q.y += Math.sin(Math.PI * Math.min(1, s * 0.9 + 0.05)) * Math.sin(Math.PI * t) * camber * 2.2
          + ripple * Math.sin(time * 17 - t * 8 + s * 6) * t * t * s;
        put(q);
      }
    }
    c2.copy(w.S).lerp(w.W, 0.5); c2.z += 0.75;
    for (let ai = 0; ai < 10; ai++) {
      const s = ai / 9;
      bez(lead, w.S, c2, w.W, s);
      armAt(arm, s);
      for (let ti = 0; ti < 3; ti++) put(q.copy(lead).lerp(arm, ti / 2));
    }
    fastNormals(w.sail);
    w.sail.attributes.position.needsUpdate = true;
  }

  shapeBones(w) {
    const B = w.bones, P = w.paths, side = w.side;
    spline([w.S, V[0].copy(w.S).lerp(w.E, 0.5), w.E, V[1].copy(w.E).lerp(w.W, 0.5), w.W], P[0]);
    const armR = [0.36, 0.34, 0.31, 0.27, 0.23, 0.19, 0.18, 0.19, 0.21, 0.21, 0.18, 0.15, 0.13, 0.13, 0.12];
    B.sweep(0, P[0], armR);
    for (let i = 0; i < 4; i++) {
      const path = P[1 + i];
      for (let j = 0; j < 11; j++) bez(path[j], w.W, w.C[i], w.T[i], j / 10);
      const base = i === 0 ? 0.13 : 0.095;
      B.sweep(1 + i, path, path.map((_, j) => lerp(base, 0.012, Math.pow(j / 10, 0.8)) * (j === 5 ? 1.25 : 1)));
    }
    for (let k = 0; k < 3; k++) {                          // the grasping fingers at the wrist
      const path = P[5 + k], dx = side * (k - 1) * 0.17;
      spline([w.W,
        V[0].set(w.W.x + dx * 0.7 + side * 0.05, w.W.y + 0.04, w.W.z + 0.3),
        V[1].set(w.W.x + dx + side * 0.08, w.W.y - 0.02, w.W.z + 0.55),
        V[2].set(w.W.x + dx * 1.15 + side * 0.08, w.W.y - 0.2, w.W.z + 0.62)], path);
      B.sweep(5 + k, path, [0.09, 0.065, 0.05, 0.032, 0.004]);
    }
    B.commit();
  }

  buildLimbs() {
    const specs = [];
    for (let l = 0; l < 2; l++) specs.push({ rings: 13 }, { rings: 6 }, { rings: 6 }, { rings: 6 }, { rings: 6 });
    specs.push({ rings: 10 }, { rings: 10 });            // reins
    this.limbs = new Tubes(specs, 7);
    for (let l = 0; l < 2; l++) {
      this.limbs.setColor(l * 5, [0x1b5570, 0x1b5570, 0x1a4e6a, 0x194662, 0x183e5a, 0x2a2452, 0x3a1c50, 0x3a1c50, 0x42204e, 0x4a2448, 0x523044, 0x5a3840, 0x64403c]);
      for (let k = 1; k < 5; k++) this.limbs.setColor(l * 5 + k, [0x4a2448, 0x5a3440, 0x8a6048, 0xc8a878, 0xf0dcae, 0xfff0d0]);
    }
    this.limbs.setColor(10, [0x4a2614]);
    this.limbs.setColor(11, [0x4a2614]);
    this.limbPaths = specs.map(s => vecs(s.rings));
    this.live(this.limbs.geo, this.limbMat);
  }

  shapeLimbs(fold, dive) {
    const L = this.limbs, P = this.limbPaths;
    const mix = (out, ax, ay, az, bx, by, bz) => out.set(lerp(ax, bx, fold), lerp(ay, by, fold), lerp(az, bz, fold));
    for (let l = 0; l < 2; l++) {
      const s = l ? -1 : 1, up = dive * 0.14;
      const hip = V[0].set(s * 0.38, -0.12, 1.8);
      const knee = mix(V[1], s * 0.62, -0.66 + up, 1.05, s * 0.95, -0.66, 2.55);
      const ankle = mix(V[2], s * 0.48, -0.62 + up, 0.05, s * 0.82, -1.5, 1.55);
      const foot = mix(V[3], s * 0.5, -0.76 + up, -0.45, s * 0.86, -1.9, 1.98);
      const leg = P[l * 5];
      spline([hip, V[4].copy(hip).lerp(knee, 0.5), knee, V[5].copy(knee).lerp(ankle, 0.5), ankle, foot], leg);
      L.sweep(l * 5, leg, [0.26, 0.31, 0.29, 0.23, 0.17, 0.15, 0.13, 0.11, 0.095, 0.09, 0.09, 0.1, 0.085]);
      const fz = lerp(-1, 1, fold);
      for (let k = 0; k < 4; k++) {
        const back = k === 3, d = back ? -fz * 0.7 : fz, dx = back ? 0 : s * (k - 1) * 0.2;
        const path = P[l * 5 + 1 + k];
        spline([foot,
          V[4].set(foot.x + dx * 0.7, foot.y + 0.03 - 0.05 * (1 - fold), foot.z + 0.22 * d),
          V[5].set(foot.x + dx, foot.y - 0.02 - 0.12 * (1 - fold), foot.z + 0.44 * d),
          V[6].set(foot.x + dx * 1.1, foot.y - 0.14 - 0.14 * (1 - fold), foot.z + 0.52 * d)], path);
        L.sweep(l * 5 + 1 + k, path, [0.085, 0.072, 0.055, 0.045, 0.028, 0.004]);
      }
      // reins: from the saddle horn, sagging along the neck to the corner of the jaw
      const bit = V[4].set(s * 0.33, -0.13, 0.42).applyMatrix4(this.head.matrix);
      const horn = V[5].set(s * 0.2, 1.08, 4.2);
      const sag = V[6].copy(horn).lerp(bit, 0.5);
      sag.x += s * 0.34; sag.y -= 0.12;
      const rein = P[10 + l];
      for (let i = 0; i < 10; i++) bez(rein[i], horn, sag, bit, i / 9);
      L.sweep(10 + l, rein, rein.map(() => 0.028));
    }
    L.commit();
  }

  buildPlumage() {
    // quills: pairs down neck, back and tail · seven tail feathers · two streamers
    this.quillAt = [];
    for (let i = 0; i < 9; i++) this.quillAt.push(TAIL_N + BODY_N + NECK_N - 2 - i * 2);
    for (let i = 0; i < 4; i++) this.quillAt.push(TAIL_N + 6 - i * 2);
    for (let i = 0; i < 8; i++) this.quillAt.push(TAIL_N - 2 - i * 2);
    const specs = [];
    for (let i = 0; i < this.quillAt.length * 2; i++) specs.push(4);
    this.quillEnd = specs.length;
    for (let i = 0; i < 7; i++) specs.push(7);
    this.streamAt = specs.length;
    specs.push(22, 22);
    const R = new Ribbons(specs);
    for (let i = 0; i < this.quillEnd; i++) R.setColor(i, [0x1d6f78, 0xf59a2a, 0xe0402f, 0x6a1858]);
    for (let i = 0; i < 7; i++) R.setColor(this.quillEnd + i, i & 1
      ? [0x14486a, 0x1d8a86, 0x2a9d8f, 0xf0a030, 0xe0432f, 0x7a1c52, 0x1a0c2c]
      : [0x14486a, 0x1d8a86, 0xf0a030, 0xffc23d, 0xe0432f, 0x8a1f4a, 0x1a0c2c]);
    const stream = [];
    for (let i = 0; i < 22; i++) stream.push(i < 15 ? (i < 6 ? 0x1d6f78 : 0x2a1650) : (i === 16 || i === 17 ? 0x7dfcff : i < 20 ? 0xf0a030 : 0x8a1f4a));
    for (let i = 0; i < 2; i++) R.setColor(this.streamAt + i, stream);
    this.plumes = R;
    this.live(R.geo, this.featherMat);
  }

  shapePlumage(speedNorm, fold) {
    const R = this.plumes, S = this.spine, t = this.t;
    const [base, p, dir, side] = V;
    this.quillAt.forEach((ring, q) => {
      const c = S.path[ring], a = S.path[ring - 1], b = S.path[Math.min(S.path.length - 1, ring + 1)];
      dir.copy(a).sub(b).normalize();                       // points toward the tail
      const len = q < 9 ? 0.95 - Math.abs(q - 4) * 0.08 : q < 13 ? 0.62 : 0.66 - (q - 13) * 0.05;
      for (let k = 0; k < 2; k++) {
        const s = k ? -1 : 1, flutter = Math.sin(t * 11 + q * 1.7 + k) * 0.035 * (0.3 + speedNorm);
        base.set(c.x + s * S.w[ring] * 0.14, c.y + S.t[ring] * 0.9, c.z);
        side.copy(dir).multiplyScalar(0.8); side.y += 0.55; side.x += s * 0.2; side.normalize();
        for (let i = 0; i < 4; i++) {
          const f = i / 3, lift = (0.62 - speedNorm * 0.24) * f;
          p.copy(base).addScaledVector(dir, len * f * (1 + 0.3 * speedNorm));
          p.x += s * len * 0.42 * f + flutter * f;
          p.y += len * lift;
          R.set(q * 2 + k, i, p, side, len * 0.13 * (1 - f * f));
        }
      }
    });
    const tip = S.path[0];
    const spread = 0.19 + this.flare * 0.17 + fold * 0.02 - this.diveS * 0.09;
    const widths = [0.05, 0.14, 0.23, 0.27, 0.22, 0.13, 0];
    for (let k = 0; k < 7; k++) {
      const off = k - 3, th = off * spread, len = 2.5 - Math.abs(off) * 0.22;
      for (let i = 0; i < 7; i++) {
        const f = i / 6;
        p.set(tip.x + Math.sin(th) * len * f, tip.y + 0.02 * off * off * f * 0.4 - fold * f * 0.1 + Math.abs(off) * 0.004
          - off * this.bankS * f * 0.3, tip.z + 0.45 - Math.cos(th) * len * f);
        side.set(Math.cos(th), 0, Math.sin(th));
        R.set(this.quillEnd + k, i, p, side, widths[i] * (1 - Math.abs(off) * 0.06));
      }
    }
    side.set(1, 0, 0);
    for (let k = 0; k < 2; k++) {
      const s = k ? -1 : 1;
      for (let i = 0; i < 22; i++) {
        const f = i / 21;
        const wave = Math.sin(t * 5 - f * 7 + s) * 0.45 * f * (0.45 + speedNorm);
        p.set(tip.x + s * (0.12 + f * 1.15) + wave,
          tip.y + Math.sin(t * 4.2 - f * 6 + s * 2) * 0.34 * f - f * f * 1.2 * (1 - speedNorm) * (1 - fold),
          tip.z - f * 5.2);
        p.y = Math.max(p.y, -1.9);
        const paddle = f < 0.7 ? 0.075 - f * 0.05 : f < 0.999 ? 0.05 + Math.sin(Math.PI * (f - 0.7) / 0.3) * 0.25 : 0;
        R.set(this.streamAt + k, i, p, side, paddle);
      }
    }
    R.commit();
  }

  buildSaddle() {
    const pos = [], col = [], c = new THREE.Color();
    const at = (z, a, off) => [Math.sin(a) * (table(TORSO, z, 2) + off),
      table(TORSO, z, 1) + Math.cos(a) * (table(TORSO, z, Math.cos(a) > 0 ? 3 : 4) + off), z];
    const patch = (z0, z1, a0, a1, off, nz, na, hex) => {
      c.setHex(hex);
      for (let i = 0; i < nz; i++) {
        for (let j = 0; j < na; j++) {
          const za = lerp(z0, z1, i / nz), zb = lerp(z0, z1, (i + 1) / nz);
          const aa = lerp(a0, a1, j / na), ab = lerp(a0, a1, (j + 1) / na);
          for (const p of [at(za, aa, off), at(zb, aa, off), at(za, ab, off), at(zb, aa, off), at(zb, ab, off), at(za, ab, off)]) {
            pos.push(...p); col.push(c.r, c.g, c.b);
          }
        }
      }
    };
    patch(2.25, 4.4, -1.35, 1.35, 0.035, 9, 14, 0xb42a3c);
    patch(2.25, 2.42, -1.36, 1.36, 0.05, 1, 14, 0xf0b040);
    patch(4.23, 4.4, -1.36, 1.36, 0.05, 1, 14, 0xf0b040);
    patch(2.6, 4.1, -0.9, 0.9, 0.08, 7, 10, 0x4a2614);
    for (const z of [2.7, 3.95]) patch(z, z + 0.17, 0, TAU, 0.055, 1, 30, 0x321a10);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    const leather = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
    this.saddle = this.add(g, leather);
    const y = (z) => table(TORSO, z, 1) + table(TORSO, z, 3);
    this.add(new THREE.TorusGeometry(0.24, 0.06, 6, 12, Math.PI), this.hornMat, null, [0, y(4.15) + 0.05, 4.18]);
    this.add(new THREE.TorusGeometry(0.3, 0.07, 6, 12, Math.PI), this.hornMat, null, [0, y(2.65) + 0.02, 2.62]);
  }

  onFlap(fn) { this.flapListeners.push(fn); }
  roar() { this.roarT = 1; }
  flashDamage() { this.flash = 1; }
  headPos(out) { return this.head.getWorldPosition(out); }

  update(dt, f) {
    const speedNorm = clamp((f.speed - 3) / 62, 0, 1);
    const perch = f.perch || 0;
    const dive = f.dive || 0;
    const freq = f.dead ? 0 : lerp(2.5, 0.62, speedNorm) * (f.boost ? 1.85 : 1) * (perch ? 0.22 : 1);
    const amp = f.dead ? 0 : lerp(0.92, 0.11, speedNorm) * (f.boost ? 1.55 : 1) * (1 - dive * 0.72) * (1 - perch * 0.88);
    this.phase += dt * freq * TAU;
    this.t += dt;
    const s = Math.sin(this.phase);
    if (!f.dead && !perch && this.prevFlapSin > 0 && s <= 0) {
      const intensity = 0.35 + amp;
      Sound.flap(intensity);
      for (const fn of this.flapListeners) fn(intensity);
    }
    this.prevFlapSin = s;

    this.diveS = damp(this.diveS, dive, 5, dt);
    this.fold = damp(this.fold, perch >= 0.9 ? 1 : 0, 4.5, dt);
    this.flare = damp(this.flare, perch > 0 && perch < 0.9 ? 1 : 0, 5, dt);
    this.bankS = damp(this.bankS, clamp(f.bank || 0, -1.2, 1.2), 6, dt);
    this.pitchS = damp(this.pitchS, f.pitch || 0, 5, dt);
    const fold = this.fold, flare = this.flare, dv = this.diveS, bank = this.bankS;

    this.roarT = Math.max(0, this.roarT - dt * 1.2);
    const roar = Math.sin(this.roarT * Math.PI);
    this.flash = Math.max(0, this.flash - dt * 3);
    const night = f.night || 0;
    const surge = f.surge ? 1.6 : 0;
    const g = 1 - this.flash * 0.8;
    for (const m of [this.skinMat, this.headMat, this.memMat]) {
      if (f.surge) m.emissive.setRGB(1, 0.85, 0.4); else m.emissive.setRGB(1, g, g);
    }
    this.skinMat.emissiveIntensity = 0.14 + night * 1.05 + surge;
    this.headMat.emissiveIntensity = 0.14 + night * 1.0 + surge;
    this.memMat.emissiveIntensity = 0.1 + night * 1.2 + surge * 0.8;
    if (f.surge) this.memUniforms.uSunTint.value.setRGB(1, 0.82, 0.42);
    else this.memUniforms.uSunTint.value.setRGB(1, 0.85 * g, 0.63 * g);
    this.memUniforms.uBack.value = f.backlight || 0;

    // feet meet the ground; on water it rides higher, like a swimming bird
    const crouch = clamp(1.97 - (f.clearance ?? 2.4) / 0.62, -1.9, 0.7);
    this.body.position.y = crouch * fold - s * amp * 0.14 * (1 - fold);

    this.poseWings(amp, speedNorm, f.dead);
    this.poseSpine(amp, speedNorm, roar, f.dead);

    this.jaw.rotation.x = roar * 0.72 + (f.dead ? 0.32 : 0) + Math.max(0, Math.sin(this.t * 2.2)) * 0.03;
    this.crest.rotation.x = -dv * 0.5 - speedNorm * 0.18 + roar * 0.3 + fold * 0.12;
    const flareF = 1 + roar * 0.7 + flare * 0.25 + fold * 0.1;
    for (const fr of this.frills) fr.scale.setScalar(flareF);
    const breathe = 1 + Math.sin(this.t * 2.2) * 0.07 + roar * 0.9;
    this.pouch.scale.set(0.19 * breathe, 0.19 * breathe, 0.46 * (1 + roar * 0.25));

    this.shapeLimbs(fold, dv);
    this.shapePlumage(speedNorm, fold);

    this.body.updateWorldMatrix(true, false);
    this.wingtips[0].copy(this.wings[0].T[0]).applyMatrix4(this.body.matrixWorld);
    this.wingtips[1].copy(this.wings[1].T[0]).applyMatrix4(this.body.matrixWorld);
  }

  poseWings(amp, speedNorm, dead) {
    const ph = this.phase, fold = this.fold, flare = this.flare;
    for (const w of this.wings) {
      // the wing on the inside of a turn half-closes
      const dv = clamp(this.diveS + Math.max(0, -w.side * this.bankS) * 0.2, 0, 1);
      const beat = Math.sin(ph) * amp * 0.85;
      const gather = Math.max(0, Math.cos(ph)) * amp * 0.3;  // drawn in on the upstroke
      const base = dead ? -0.75 : 0.2 + speedNorm * 0.04 - dv * 0.26 + flare * 0.24;
      const P = w.pose;
      const hum = base + beat;
      const fore = base + beat * 0.6 + Math.sin(ph - 0.75) * amp * 0.55;
      const hand = base * 0.3 + beat * 0.5 + Math.sin(ph - 1.35) * amp * 0.72 - 0.03;
      const tipLift = Math.sin(ph - 2.0) * amp * 0.4 + lerp(-0.14, 0.05, speedNorm) - (dead ? 0.2 : 0);
      P.hum[0] = lerp(-0.38 - dv * 0.46, -1.15, fold); P.hum[1] = lerp(hum, -0.45, fold);
      P.fore[0] = lerp(0.40 - dv * 0.34 - gather * 0.4, 0.9, fold); P.fore[1] = lerp(fore, -0.5, fold);
      for (let i = 0; i < 4; i++) {
        const q = P.fingers[i], F = FINGERS[i];
        q[0] = lerp(F[2] - dv * DIVE1[i] - gather * (1 - i * 0.2) - flare * (i - 1) * 0.07, -1.72 - i * 0.03, fold);
        q[2] = lerp(F[3] - dv * DIVE2[i] - gather * (1.3 - i * 0.25) - flare * (i - 1) * 0.09, -1.86 - i * 0.03, fold);
        q[1] = lerp(hand - i * 0.015, 0.46 - i * 0.15, fold);
        q[3] = lerp(hand + tipLift - i * 0.03, 0.36 - i * 0.14, fold);
      }
      this.solveWing(w);
      const camber = (0.085 - Math.cos(ph) * amp * 0.13 + flare * 0.12) * (1 - fold * 0.8);
      this.shapeSail(w, camber, (0.015 + speedNorm * speedNorm * 0.07 + flare * 0.04) * (1 - fold), this.t);
      this.shapeBones(w);
    }
  }

  poseSpine(amp, speedNorm, roar, dead) {
    const S = this.spine, t = this.t, ph = this.phase, fold = this.fold, dv = this.diveS, bank = this.bankS;
    // where the head wants to be, and where it looks
    HEAD.set(
      -bank * 0.85 + Math.sin(t * 0.9) * 0.07,
      lerp(1.05, 2.5, fold) - dv * 0.45 + roar * 0.55 - Math.sin(ph - 0.5) * amp * 0.2 + this.pitchS * 0.45 - (dead ? 1.2 : 0),
      lerp(7.8, 7.0, fold) + dv * 0.4 - roar * 0.35);
    LOOK.set(-bank * 0.5 + fold * Math.sin(t * 0.45) * 0.45,
      -0.12 + roar * 0.65 + this.pitchS * 0.2 + dv * 0.06 - (dead ? 0.3 : 0), 1).normalize();
    this.head.position.copy(HEAD);
    this.head.rotation.set(-Math.asin(LOOK.y), Math.atan2(LOOK.x, LOOK.z), bank * -0.22);
    this.head.updateMatrix();

    let i = 0;
    for (; i < TAIL_N; i++) {
      const u = (TAIL_N - i) / TAIL_N;                   // 1 at the tip
      const sway = Math.sin(t * 1.9 - u * 3.6) * 0.32 * u;
      const ripple = Math.sin(ph - u * 3.8) * amp * 0.55 * u;
      const y = 0.02 + ripple - u * u * (0.42 - speedNorm * 0.36) + dv * u * u * 0.55;
      S.path[i].set(sway * (1 - dv * 0.6) + bank * u * u * 1.9,
        lerp(y, -Math.min(1.65, u * 3.4), fold), 0.9 - u * TAIL_LEN);
      const r = 0.055 + 0.3 * Math.pow(1 - u, 1.35);
      S.w[i] = r; S.t[i] = r * 1.14; S.b[i] = r;
    }
    for (let j = 0; j < BODY_N; j++, i++) {
      const z = lerp(0.9, 5.5, j / (BODY_N - 1));
      S.path[i].set(0, table(TORSO, z, 1), z);
      S.w[i] = table(TORSO, z, 2); S.t[i] = table(TORSO, z, 3); S.b[i] = table(TORSO, z, 4);
    }
    const p0 = V[0].set(0, 0.36, 5.5);
    const p1 = V[1].set(HEAD.x * 0.1, lerp(0.42, 1.7, fold), lerp(6.5, 6.3, fold));
    const p2 = V[2].copy(HEAD).addScaledVector(LOOK, -lerp(0.95, 1.15, fold));
    const p3 = V[3].copy(HEAD).addScaledVector(LOOK, 0.05);
    for (let j = 1; j <= NECK_N; j++, i++) {
      const u = j / NECK_N, q = 1 - u;
      S.path[i].set(0, 0, 0).addScaledVector(p0, q * q * q).addScaledVector(p1, 3 * q * q * u)
        .addScaledVector(p2, 3 * q * u * u).addScaledVector(p3, u * u * u);
      const k = Math.pow(u, 0.7);
      S.w[i] = lerp(0.50, 0.25, k); S.t[i] = lerp(0.50, 0.29, k); S.b[i] = lerp(0.60, 0.29, k);
    }
    this.hide.sweep(0, S.path, S.w, S.t, S.b);
    this.hide.commit();
  }
}
