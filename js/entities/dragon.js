// The Veyra: five-finger hand wings with scalloped membranes, plated crimson
// head with hooked beak and neural queues, scaled body, finned tail.
import * as THREE from 'three';
import { TEX } from '../utils/textures.js';
import { clamp, damp, lerp, TAU } from '../utils/math.js';
import { mergeParts, part } from '../world/tiles.js';
import { Sound } from '../audio.js';

const V1 = new THREE.Vector3(), V2 = new THREE.Vector3();
const UPV = new THREE.Vector3(0, 1, 0);
const Q = new THREE.Quaternion();

// Membrane topology: fan from the wrist across a scalloped trailing edge.
function membraneTopology(nFinger, sub) {
  const edge = nFinger + (nFinger - 1) * sub;
  const verts = 4 + edge;
  const pos = new Float32Array(verts * 3);
  const uv = new Float32Array(verts * 2);
  const idx = [];
  const setUv = (i, u, v) => { uv[i * 2] = u; uv[i * 2 + 1] = v; };
  setUv(0, 0.50, 0.02); // wrist
  setUv(1, 0.02, 0.10); // shoulder
  setUv(2, 0.20, 0.04); // elbow
  setUv(3, 0.98, 0.92); // body anchor
  let k = 0;
  for (let i = 0; i < nFinger; i++) {
    setUv(4 + k, 0.06 + 0.90 * (k / (edge - 1)), 1.0); k++;
    if (i < nFinger - 1) for (let j = 1; j <= sub; j++) { setUv(4 + k, 0.06 + 0.90 * (k / (edge - 1)), 0.87); k++; }
  }
  for (let i = 0; i < edge - 1; i++) idx.push(0, 4 + i, 4 + i + 1);
  idx.push(1, 2, 0);
  idx.push(0, 3, 1);
  idx.push(0, 4 + edge - 1, 3); // last finger back to the flank
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return { geo: g, edge, sub, nFinger };
}

// pinch a flat card to points at both ends, with a gently ragged edge
function leafShape(g, halfW) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = Math.min(1, Math.abs(p.getX(i)) / halfW);
    p.setY(i, p.getY(i) * Math.max(0.04, 1 - Math.pow(u, 1.6)) * (1 + 0.12 * Math.sin(p.getX(i) * 14)));
  }
  g.computeVertexNormals();
  return g;
}

function taper(rTop, rBot, len, seg) {
  const g = new THREE.CylinderGeometry(rTop, rBot, len, seg || 6, 1, true);
  g.translate(0, len / 2, 0);
  return g;
}

export class Dragon {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.scale.setScalar(0.62);
    scene.add(this.group);
    this.phase = 0; this.roarT = 0; this.flash = 0; this.prevFlapSin = 0;
    this.flapListeners = [];
    this.memUniforms = { uBack: { value: 0 }, uSunTint: { value: new THREE.Color(0xffd9a0) } };

    const skin = new THREE.MeshPhysicalMaterial({
      map: TEX.skin, bumpMap: TEX.skinBump, bumpScale: 0.055,
      roughnessMap: TEX.skinRough, roughness: 0.72, metalness: 0.04,
      clearcoat: 0.22, clearcoatRoughness: 0.55,
      emissive: 0xffffff, emissiveMap: TEX.skinGlow, emissiveIntensity: 0.14
    });
    this.skinMat = skin;
    const head = new THREE.MeshPhysicalMaterial({
      map: TEX.head, bumpMap: TEX.headBump, bumpScale: 0.05,
      roughness: 0.58, metalness: 0.05, clearcoat: 0.3, clearcoatRoughness: 0.4,
      emissive: 0xffffff, emissiveMap: TEX.skinGlow, emissiveIntensity: 0.12
    });
    this.headMat = head;
    const mem = new THREE.MeshStandardMaterial({
      map: TEX.membrane, bumpMap: TEX.memBump, bumpScale: 0.03,
      transparent: true, opacity: 0.98, alphaTest: 0.04, side: THREE.DoubleSide,
      roughness: 0.66, metalness: 0.0,
      emissive: 0xffffff, emissiveMap: TEX.memGlow, emissiveIntensity: 0.08
    });
    mem.onBeforeCompile = (s) => {
      s.uniforms.uBack = this.memUniforms.uBack;
      s.uniforms.uSunTint = this.memUniforms.uSunTint;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vMemUv;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n vMemUv = uv;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uBack;\nuniform vec3 uSunTint;\nvarying vec2 vMemUv;')
        .replace('#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n float thin = smoothstep(0.18, 1.0, vMemUv.y);\n totalEmissiveRadiance += uSunTint * uBack * thin * 0.85;');
    };
    mem.customProgramCacheKey = () => 'veymem';
    this.memMat = mem;
    this.boneMat = new THREE.MeshStandardMaterial({ map: TEX.skin, bumpMap: TEX.skinBump, bumpScale: 0.04, roughness: 0.62, metalness: 0.05 });
    this.hornMat = new THREE.MeshPhysicalMaterial({ color: 0xe0b070, roughness: 0.34, metalness: 0.08, clearcoat: 0.5, clearcoatRoughness: 0.3 });
    this.clawMat = new THREE.MeshPhysicalMaterial({ color: 0xd8862c, roughness: 0.3, metalness: 0.1, clearcoat: 0.6 });
    this.toothMat = new THREE.MeshStandardMaterial({ color: 0xf2ead6, roughness: 0.35 });
    this.darkMat = new THREE.MeshStandardMaterial({ color: 0x14100e, roughness: 0.5 });

    this.buildBody();
    this.buildNeckHead();
    this.wings = [];
    this.buildWing(1, false); this.buildWing(-1, false);
    this.buildWing(1, true); this.buildWing(-1, true);
    this.buildTail();
    this.buildLegs();

    const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.26, 1.5), new THREE.MeshStandardMaterial({ color: 0x2a1f3d, roughness: 0.9 }));
    saddle.position.set(0, 0.96, 3.3);
    this.group.add(saddle);
    this.saddle = saddle;
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.07, 6, 18), new THREE.MeshStandardMaterial({ color: 0x7a3fa8, roughness: 0.8 }));
    strap.position.set(0, 0.1, 3.3);
    this.group.add(strap);

    this.wingtips = [new THREE.Vector3(), new THREE.Vector3()];
  }

  add(geo, mat, parent, pos, rot, scale) {
    const m = new THREE.Mesh(geo, mat);
    if (pos) m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    if (scale) Array.isArray(scale) ? m.scale.set(scale[0], scale[1], scale[2]) : m.scale.setScalar(scale);
    m.castShadow = true;
    (parent || this.group).add(m);
    return m;
  }

  buildBody() {
    const prof = [
      new THREE.Vector2(0.06, 0), new THREE.Vector2(0.42, 0.7), new THREE.Vector2(0.66, 1.7),
      new THREE.Vector2(0.86, 2.7), new THREE.Vector2(0.98, 3.5), new THREE.Vector2(0.92, 4.3),
      new THREE.Vector2(0.72, 5.1), new THREE.Vector2(0.52, 5.9), new THREE.Vector2(0.38, 6.5),
      new THREE.Vector2(0.30, 7.0)
    ];
    const g = new THREE.LatheGeometry(prof, 18);
    g.rotateX(Math.PI / 2);
    this.add(g, this.skinMat);
    // dorsal spine ridge
    const spikes = [];
    for (let i = 0; i < 12; i++) {
      const t = i / 11, z = 0.9 + t * 5.4;
      const h = 0.30 * Math.sin(Math.PI * t) + 0.10;
      const c = new THREE.ConeGeometry(0.09, h, 4);
      spikes.push(part(c, new THREE.Vector3(0, 0.80 + 0.14 * Math.sin(Math.PI * t), z)));
    }
    this.add(mergeParts(spikes), this.hornMat);
    // shoulder haunches
    for (const sx of [-1, 1]) {
      const s = new THREE.SphereGeometry(0.46, 10, 8);
      s.scale(1, 0.85, 1.25);
      this.add(s, this.skinMat, null, [sx * 0.72, 0.28, 4.3]);
    }
  }

  buildNeckHead() {
    this.neck = [];
    let parent = this.group;
    const radii = [0.34, 0.30, 0.26, 0.23];
    for (let i = 0; i < 4; i++) {
      const seg = new THREE.Group();
      seg.position.set(0, i === 0 ? 0.12 : 0.03, i === 0 ? 6.6 : 0.86);
      const m = new THREE.Mesh(taper(radii[i] * 0.9, radii[i], 0.92, 9), i >= 2 ? this.headMat : this.skinMat);
      m.rotation.x = Math.PI / 2; m.castShadow = true;
      seg.add(m);
      parent.add(seg);
      this.neck.push(seg);
      parent = seg;
    }
    const head = new THREE.Group();
    head.position.set(0, 0.04, 0.92);
    parent.add(head);
    this.head = head;

    // skull + brow + nostrils merged into one plated piece
    const skullParts = [];
    const skull = new THREE.SphereGeometry(0.46, 14, 11); skull.scale(1.0, 0.82, 1.35);
    skullParts.push(part(skull, new THREE.Vector3(0, 0, 0)));
    for (const sx of [-1, 1]) {
      const brow = new THREE.BoxGeometry(0.20, 0.11, 0.42);
      skullParts.push(part(brow, new THREE.Vector3(sx * 0.27, 0.24, 0.24), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.18, 0, sx * -0.22))));
      const nos = new THREE.SphereGeometry(0.055, 6, 5);
      skullParts.push(part(nos, new THREE.Vector3(sx * 0.13, 0.06, 1.16)));
    }
    this.add(mergeParts(skullParts), this.headMat, head);

    // hooked snout with teeth
    const snoutParts = [];
    const sn = new THREE.BoxGeometry(0.44, 0.30, 1.02);
    snoutParts.push(part(sn, new THREE.Vector3(0, -0.04, 0.86)));
    const hook = new THREE.ConeGeometry(0.15, 0.36, 6);
    snoutParts.push(part(hook, new THREE.Vector3(0, -0.12, 1.40), new THREE.Quaternion().setFromEuler(new THREE.Euler(2.35, 0, 0))));
    for (let i = 0; i < 7; i++) {
      const z = 0.44 + i * 0.14;
      for (const sx of [-1, 1]) {
        const t = new THREE.ConeGeometry(0.035, 0.15 + (i === 1 ? 0.09 : 0), 4);
        snoutParts.push(part(t, new THREE.Vector3(sx * (0.19 - i * 0.008), -0.20, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI, 0, 0))));
      }
    }
    this.add(mergeParts(snoutParts), this.headMat, head);

    // hinged lower jaw with teeth
    this.jaw = new THREE.Group();
    this.jaw.position.set(0, -0.22, 0.34);
    head.add(this.jaw);
    const jawParts = [];
    const jb = new THREE.BoxGeometry(0.38, 0.13, 1.02);
    jawParts.push(part(jb, new THREE.Vector3(0, 0, 0.50)));
    for (let i = 0; i < 6; i++) {
      const z = 0.16 + i * 0.15;
      for (const sx of [-1, 1]) {
        const t = new THREE.ConeGeometry(0.03, 0.13, 4);
        jawParts.push(part(t, new THREE.Vector3(sx * 0.16, 0.09, z)));
      }
    }
    this.add(mergeParts(jawParts), this.headMat, this.jaw);
    this.add(new THREE.SphereGeometry(0.16, 8, 6), this.darkMat, this.jaw, [0, 0.02, 0.36], null, [1, 0.4, 2.4]);

    // eyes: dark ball + facing iris disc
    for (const sx of [-1, 1]) {
      const eg = new THREE.Group();
      eg.position.set(sx * 0.30, 0.13, 0.36);
      eg.rotation.y = sx * 0.42;
      head.add(eg);
      this.add(new THREE.SphereGeometry(0.115, 10, 8), this.darkMat, eg);
      const iris = new THREE.Mesh(new THREE.CircleGeometry(0.10, 16), new THREE.MeshStandardMaterial({ map: TEX.eye, transparent: true, alphaTest: 0.2, roughness: 0.14, metalness: 0.1, emissive: 0xffb02e, emissiveIntensity: 0.35 }));
      iris.position.set(0, 0, 0.085);
      eg.add(iris);
    }

    // swept bony crest + membrane frill
    const crestParts = [];
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      const c = new THREE.ConeGeometry(0.075 - t * 0.03, 0.62 + t * 0.5, 5);
      crestParts.push(part(c, new THREE.Vector3(0, 0.34 + t * 0.16, -0.10 - t * 0.30),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.85 - t * 0.25, 0, 0))));
    }
    this.add(mergeParts(crestParts), this.hornMat, head);
    this.frill = this.add(leafShape(new THREE.PlaneGeometry(1.5, 0.95, 8, 2), 0.75), this.memMat, head, [0, 0.40, -0.42], [0.32, Math.PI / 2, 0]);

    // twin neural queues
    this.queues = [];
    for (const sx of [-1, 1]) {
      const root = new THREE.Group();
      root.position.set(sx * 0.16, 0.20, -0.34);
      root.rotation.set(-0.5, sx * 0.22, 0);
      head.add(root);
      const segs = [];
      let par = root;
      for (let i = 0; i < 3; i++) {
        const g = new THREE.Group();
        g.position.z = i === 0 ? 0 : -0.72;
        const m = new THREE.Mesh(taper(0.030 - i * 0.007, 0.042 - i * 0.008, 0.74, 5), this.darkMat);
        m.rotation.x = -Math.PI / 2;
        g.add(m);
        par.add(g); par = g; segs.push(g);
      }
      const fan = [];
      for (let i = 0; i < 5; i++) {
        const p = new THREE.PlaneGeometry(0.05, 0.34);
        fan.push(part(p, new THREE.Vector3((i - 2) * 0.035, 0, -0.86), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, (i - 2) * 0.22))));
      }
      const fm = new THREE.Mesh(mergeParts(fan), new THREE.MeshStandardMaterial({ color: 0x2a2440, roughness: 0.8, side: THREE.DoubleSide, emissive: 0x38f2ff, emissiveIntensity: 0.12 }));
      par.add(fm);
      this.queues.push({ segs, sx });
    }
  }

  buildWing(side, rear) {
    const sc = rear ? 0.52 : 1;
    const nF = rear ? 3 : 5, sub = rear ? 2 : 3;
    const root = new THREE.Group();
    root.position.set(side * (rear ? 0.68 : 0.80), rear ? 0.10 : 0.36, rear ? 2.05 : 4.35);
    this.group.add(root);

    const shoulder = new THREE.Group(); root.add(shoulder);
    const armLen = 2.6 * sc, foreLen = 3.0 * sc;
    const arm = new THREE.Mesh(taper(0.13 * sc, 0.21 * sc, armLen, 7), this.boneMat);
    arm.rotation.z = -side * Math.PI / 2; arm.castShadow = true;
    shoulder.add(arm);

    const elbow = new THREE.Group(); elbow.position.x = side * armLen; shoulder.add(elbow);
    const fore = new THREE.Mesh(taper(0.085 * sc, 0.135 * sc, foreLen, 7), this.boneMat);
    fore.rotation.z = -side * Math.PI / 2; fore.rotation.y = side * 0.233; fore.castShadow = true;
    elbow.add(fore);

    const wrist = new THREE.Group();
    wrist.position.set(side * foreLen * 0.97, 0, -foreLen * 0.23);
    elbow.add(wrist);
    // the hooked wrist claw seen in the reference
    const claw = new THREE.Mesh(new THREE.ConeGeometry(0.075 * sc, 0.46 * sc, 6), this.clawMat);
    claw.position.set(side * 0.10 * sc, 0.02, 0.16 * sc);
    claw.rotation.set(1.5, 0, side * 0.5);
    wrist.add(claw);

    const lens = (rear ? [3.2, 3.0, 2.3] : [5.6, 6.2, 5.6, 4.6, 3.4]).map(l => l * sc);
    const angles = rear ? [0.22, -0.30, -0.86] : [0.30, 0.02, -0.30, -0.62, -0.98];
    const fingers = [];
    for (let i = 0; i < nF; i++) {
      const f = new THREE.Group();
      f.rotation.y = -side * angles[i];
      const bone = new THREE.Mesh(taper(0.022 * sc, 0.062 * sc, lens[i], 5), this.boneMat);
      bone.rotation.z = -side * Math.PI / 2;
      f.add(bone);
      const tip = new THREE.Object3D(); tip.position.x = side * lens[i];
      f.add(tip);
      wrist.add(f);
      fingers.push({ g: f, tip, base: -side * angles[i], len: lens[i] });
    }

    const topo = membraneTopology(nF, sub);
    const membrane = new THREE.Mesh(topo.geo, this.memMat);
    membrane.frustumCulled = false;
    membrane.castShadow = false;
    this.group.add(membrane);

    const anchor = new THREE.Object3D();
    anchor.position.set(side * 0.52, -0.05, rear ? 0.85 : 1.55);
    this.group.add(anchor);

    this.wings.push({ side, rear, root, shoulder, elbow, wrist, fingers, membrane, anchor, topo, sc });
  }

  buildTail() {
    this.tail = [];
    let parent = this.group;
    const lens = [1.15, 1.10, 1.05, 1.00, 0.92, 0.84];
    for (let i = 0; i < lens.length; i++) {
      const seg = new THREE.Group();
      seg.position.set(0, 0.04, i === 0 ? 0.15 : -lens[i - 1]);
      const m = new THREE.Mesh(taper(0.30 - i * 0.042, 0.34 - i * 0.042, lens[i], 8), this.skinMat);
      m.rotation.x = -Math.PI / 2; m.castShadow = true;
      seg.add(m);
      parent.add(seg);
      this.tail.push(seg);
      parent = seg;
    }
    // terminal diamond fin
    this.tailFin = [];
    for (const sx of [-1, 1]) {
      const g = leafShape(new THREE.PlaneGeometry(1.6, 0.62, 8, 2), 0.8);
      const m = new THREE.Mesh(g, this.memMat);
      m.position.set(sx * 0.62, 0, -0.72);
      m.rotation.set(0, sx * 0.42, sx * 0.30);
      parent.add(m);
      this.tailFin.push(m);
    }
    const finlets = [];
    for (let i = 0; i < 5; i++) {
      const c = new THREE.ConeGeometry(0.05, 0.26 - i * 0.03, 4);
      finlets.push(part(c, new THREE.Vector3(0, 0.22, -0.3 - i * 0.9)));
    }
    this.add(mergeParts(finlets), this.hornMat, this.tail[0]);
  }

  buildLegs() {
    this.legs = [];
    for (const sx of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(sx * 0.56, -0.42, 1.85);
      this.group.add(hip);
      const thigh = new THREE.Mesh(taper(0.16, 0.27, 1.15, 7), this.skinMat);
      thigh.rotation.x = 2.25; thigh.castShadow = true;
      hip.add(thigh);
      const knee = new THREE.Group();
      knee.position.set(0, -0.42, -0.95);
      hip.add(knee);
      const shin = new THREE.Mesh(taper(0.09, 0.15, 0.95, 6), this.skinMat);
      shin.rotation.x = -0.85; shin.castShadow = true;
      knee.add(shin);
      const foot = new THREE.Group();
      foot.position.set(0, -0.34, 0.62);
      knee.add(foot);
      const claws = [];
      const pad = new THREE.SphereGeometry(0.14, 7, 6); pad.scale(1, 0.6, 1.3);
      claws.push(part(pad, new THREE.Vector3(0, 0, 0)));
      for (let c = 0; c < 3; c++) {
        const t = new THREE.ConeGeometry(0.045, 0.34, 5);
        claws.push(part(t, new THREE.Vector3((c - 1) * 0.11, -0.04, 0.20),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(1.9, (c - 1) * 0.3, 0))));
      }
      this.add(mergeParts(claws), this.clawMat, foot);
      this.legs.push({ hip, knee, foot, sx });
    }
  }

  onFlap(fn) { this.flapListeners.push(fn); }
  roar() { this.roarT = 1; }
  flashDamage() { this.flash = 1; }
  headPos(out) { return this.head.getWorldPosition(out); }

  update(dt, f) {
    const speedNorm = clamp((f.speed - 4) / 104, 0, 1);
    const perch = f.perch || 0;
    const dive = f.dive || 0;
    const freq = f.dead ? 0 : lerp(2.5, 0.62, speedNorm) * (f.boost ? 1.85 : 1) * (perch ? 0.22 : 1);
    const amp = f.dead ? 0 : lerp(0.92, 0.11, speedNorm) * (f.boost ? 1.55 : 1) * (1 - dive * 0.72) * (1 - perch * 0.88);
    this.phase += dt * freq * TAU;
    const s = Math.sin(this.phase);
    if (!f.dead && !perch && this.prevFlapSin > 0 && s <= 0) {
      const intensity = 0.35 + amp;
      Sound.flap(intensity);
      for (const fn of this.flapListeners) fn(intensity);
    }
    this.prevFlapSin = s;

    this.roarT = Math.max(0, this.roarT - dt * 1.2);
    const roarCurve = Math.sin(this.roarT * Math.PI);
    this.flash = Math.max(0, this.flash - dt * 3);
    const night = f.night || 0;
    const surge = f.surge ? 1.6 : 0;
    const er = 1, eg = 1 - this.flash * 0.8, eb = 1 - this.flash * 0.8;
    this.skinMat.emissive.setRGB(er, eg, eb);
    this.headMat.emissive.setRGB(er, eg, eb);
    this.skinMat.emissiveIntensity = 0.10 + night * 1.05 + surge;
    this.headMat.emissiveIntensity = 0.10 + night * 1.0 + surge;
    this.memMat.emissiveIntensity = 0.06 + night * 1.25 + surge * 0.8;
    if (f.surge) {
      this.skinMat.emissive.setRGB(1, 0.85, 0.4);
      this.headMat.emissive.setRGB(1, 0.85, 0.4);
      this.memMat.emissive.setRGB(1, 0.9, 0.5);
      this.memUniforms.uSunTint.value.setRGB(1, 0.82, 0.42);
    } else {
      this.memMat.emissive.setRGB(1, 1, 1);
      this.memUniforms.uSunTint.value.setRGB(1, 0.85, 0.63);
    }
    this.memUniforms.uBack.value = f.backlight || 0;

    // wings
    for (const w of this.wings) {
      const ph = this.phase + (w.rear ? 0.62 : 0);
      const flap = Math.sin(ph) * amp;
      const droop = f.dead ? 1.3 : perch * 1.18;
      const dihedral = 0.16 + speedNorm * 0.10 - dive * 0.48;
      w.shoulder.rotation.z = w.side * (dihedral + flap - droop);
      w.shoulder.rotation.y = w.side * (-0.06 - dive * 0.20);
      w.root.rotation.x = -0.2 * (1 - perch) * (1 - dive * 0.5); // trailing edge low, so the sail reads from behind
      w.elbow.rotation.z = w.side * (Math.sin(ph - 0.72) * amp * 0.58 - droop * 0.5 - dive * 0.32);
      w.wrist.rotation.z = w.side * (Math.sin(ph - 1.25) * amp * 0.30);
      const fold = Math.max(0, Math.sin(ph + 0.5)) * 0.30 * (amp / 0.92);
      for (let i = 0; i < w.fingers.length; i++) {
        const fg = w.fingers[i];
        const spread = 1 + dive * 0.55 + perch * 0.6 + fold * 0.5;
        fg.g.rotation.y = fg.base * spread;
        fg.g.rotation.z = w.side * (Math.sin(ph - 0.9 - i * 0.18) * amp * 0.10);
      }
    }

    // neck, head, queues
    for (let i = 0; i < this.neck.length; i++) {
      this.neck[i].rotation.x = -0.10 + Math.sin(this.phase * 0.5 + i * 0.62) * 0.035
        - roarCurve * 0.30 + (f.pitch || 0) * -0.13 + perch * 0.08;
      this.neck[i].rotation.y = Math.sin(this.phase * 0.31 + i * 0.5) * 0.022 + (f.bank || 0) * 0.05;
    }
    this.jaw.rotation.x = roarCurve * 0.72 + (f.dead ? 0.32 : 0) + Math.max(0, Math.sin(this.phase * 0.5)) * 0.035;
    this.frill.scale.setScalar(1 + roarCurve * 0.55 + dive * 0.12);
    for (const q of this.queues) {
      for (let i = 0; i < q.segs.length; i++) {
        q.segs[i].rotation.x = Math.sin(this.phase * 0.42 + i * 0.8 + q.sx) * 0.10 - dive * 0.10;
        q.segs[i].rotation.y = Math.sin(this.phase * 0.35 + i * 0.6) * 0.09 + (f.bank || 0) * 0.10;
      }
    }

    // tail
    for (let i = 0; i < this.tail.length; i++) {
      this.tail[i].rotation.y = Math.sin(this.phase * 0.5 + i * 0.72) * 0.085 + (f.bank || 0) * 0.13;
      this.tail[i].rotation.x = Math.sin(this.phase * 0.34 + i * 0.55) * 0.035 + (f.dead ? 0.1 : 0) + dive * 0.10 - perch * 0.13;
    }
    for (const fin of this.tailFin) fin.rotation.z = Math.sign(fin.position.x) * (0.30 + dive * 0.25 + perch * 0.2);

    // legs tuck
    for (const l of this.legs) {
      l.hip.rotation.x = -perch * 0.75 + dive * 0.12;
      l.knee.rotation.x = perch * 0.65 - dive * 0.10;
      l.foot.rotation.x = perch * 0.30;
    }

    // rebuild membranes in dragon-local space
    this.group.updateMatrixWorld(true);
    for (const w of this.wings) {
      const attr = w.membrane.geometry.attributes.position;
      const local = (obj, out) => { obj.getWorldPosition(out); this.group.worldToLocal(out); return out; };
      const wrist = local(w.wrist, new THREE.Vector3());
      const sh = local(w.shoulder, new THREE.Vector3());
      const el = local(w.elbow, new THREE.Vector3());
      const an = local(w.anchor, new THREE.Vector3());
      attr.setXYZ(0, wrist.x, wrist.y, wrist.z);
      attr.setXYZ(1, sh.x, sh.y, sh.z);
      attr.setXYZ(2, el.x, el.y, el.z);
      attr.setXYZ(3, an.x, an.y, an.z);
      const tips = w.fingers.map(fg => local(fg.tip, new THREE.Vector3()));
      let k = 4;
      for (let i = 0; i < tips.length; i++) {
        attr.setXYZ(k++, tips[i].x, tips[i].y, tips[i].z);
        if (i < tips.length - 1) {
          const a = tips[i], b = tips[i + 1];
          for (let j = 1; j <= w.topo.sub; j++) {
            const t = j / (w.topo.sub + 1);
            V1.copy(a).lerp(b, t);
            V2.copy(V1).sub(wrist);
            const sag = 0.19 * Math.sin(Math.PI * t);
            V1.addScaledVector(V2, -sag);
            attr.setXYZ(k++, V1.x, V1.y, V1.z);
          }
        }
      }
      attr.needsUpdate = true;
      w.membrane.geometry.computeVertexNormals();
      w.membrane.geometry.computeBoundingSphere();
    }
    this.wings[0].fingers[1].tip.getWorldPosition(this.wingtips[0]);
    this.wings[1].fingers[1].tip.getWorldPosition(this.wingtips[1]);
  }
}

