import * as THREE from 'three';
import { TEX } from '../utils/textures.js';
import { clamp, damp, lerp, TAU } from '../utils/math.js';
import { Sound } from '../audio.js';

const V1 = new THREE.Vector3();

function wingMembraneGeometry() {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(8 * 3), 3));
  const uv = new Float32Array([0,0.5, 0.3,0.7, 0.55,0.85, 1,1, 1,0.72, 1,0.45, 1,0.2, 0.1,0.05]);
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex([0,1,2, 0,2,3, 0,3,4, 0,4,5, 0,5,6, 0,6,7]);
  return geo;
}

export class Dragon {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.scale.setScalar(0.62);
    scene.add(this.group);
    this.phase = 0; this.roarT = 0; this.flash = 0; this.prevFlapSin = 0;
    this.flapListeners = [];

    const skinMat = new THREE.MeshStandardMaterial({
      map: TEX.skin, roughness: 0.55, metalness: 0.05,
      emissive: 0xffffff, emissiveMap: TEX.skinGlow, emissiveIntensity: 0.15
    });
    this.skinMat = skinMat;
    const headMat = new THREE.MeshStandardMaterial({
      map: TEX.skinHead, roughness: 0.5, metalness: 0.05,
      emissive: 0xffffff, emissiveMap: TEX.skinGlow, emissiveIntensity: 0.15
    });
    this.headMat = headMat;
    const memMat = new THREE.MeshStandardMaterial({
      map: TEX.membrane, transparent: true, opacity: 0.94, side: THREE.DoubleSide,
      roughness: 0.6, emissive: 0xffffff, emissiveMap: TEX.memGlow, emissiveIntensity: 0.1
    });
    this.memMat = memMat;
    const hornMat = new THREE.MeshStandardMaterial({ color: 0xd8c9a8, roughness: 0.5 });
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x331a00, emissive: 0xffc23d, emissiveIntensity: 1.8 });

    const prof = [
      new THREE.Vector2(0.05, 0), new THREE.Vector2(0.45, 0.8), new THREE.Vector2(0.75, 2.2),
      new THREE.Vector2(0.95, 3.6), new THREE.Vector2(0.85, 4.6), new THREE.Vector2(0.6, 5.4),
      new THREE.Vector2(0.42, 6.2), new THREE.Vector2(0.3, 7.0)
    ];
    const bodyGeo = new THREE.LatheGeometry(prof, 12);
    bodyGeo.rotateX(Math.PI / 2);
    const body = new THREE.Mesh(bodyGeo, skinMat);
    body.castShadow = true;
    this.group.add(body);

    this.neck = [];
    let parent = this.group;
    const zOff = 6.2;
    for (let i = 0; i < 3; i++) {
      const seg = new THREE.Group();
      seg.position.set(0, i === 0 ? 0.1 : 0, i === 0 ? zOff : 0.95);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.3 - i * 0.05, 0.36 - i * 0.05, 1, 8), i === 2 ? headMat : skinMat);
      m.rotation.x = Math.PI / 2; m.position.z = 0.5; m.castShadow = true;
      seg.add(m);
      parent.add(seg);
      this.neck.push(seg);
      parent = seg;
    }
    const head = new THREE.Group();
    head.position.set(0, 0.05, 1);
    parent.add(head);
    this.head = head;
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), headMat);
    skull.scale.set(1, 0.8, 1.35); skull.castShadow = true;
    head.add(skull);
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.32, 1.1), headMat);
    snout.position.set(0, -0.05, 0.95); snout.castShadow = true;
    head.add(snout);
    this.jaw = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 1), headMat);
    this.jaw.position.set(0, -0.26, 0.85);
    head.add(this.jaw);
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), eyeMat);
      eye.position.set(sx * 0.3, 0.14, 0.42);
      head.add(eye);
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.12, 1.1, 6), hornMat);
      horn.position.set(sx * 0.26, 0.4, -0.35);
      horn.rotation.x = -2.2; horn.rotation.z = sx * 0.3;
      head.add(horn);
    }
    const crest = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.9), memMat);
    crest.position.set(0, 0.55, -0.3);
    crest.rotation.y = Math.PI / 2; crest.rotation.x = 0.3;
    head.add(crest);
    this.crest = crest;

    this.wings = [];
    const buildWing = (side, rear) => {
      const scale = rear ? 0.55 : 1;
      const root = new THREE.Group();
      root.position.set(side * (rear ? 0.7 : 0.8), rear ? 0.1 : 0.35, rear ? 2.0 : 4.4);
      this.group.add(root);
      const shoulder = new THREE.Group(); root.add(shoulder);
      const armLen = 3.2 * scale, foreLen = 3.6 * scale;
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * scale, 0.22 * scale, armLen, 6), skinMat);
      arm.rotation.z = Math.PI / 2; arm.position.x = side * armLen / 2; arm.castShadow = true;
      shoulder.add(arm);
      const elbow = new THREE.Group(); elbow.position.x = side * armLen; shoulder.add(elbow);
      const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.09 * scale, 0.14 * scale, foreLen, 6), skinMat);
      fore.rotation.z = Math.PI / 2; fore.rotation.y = side * -0.25; fore.position.x = side * foreLen / 2; fore.castShadow = true;
      elbow.add(fore);
      const wrist = new THREE.Group(); wrist.position.set(side * foreLen * 0.97, 0, -foreLen * 0.24); elbow.add(wrist);
      const fingers = [];
      const lens = [4.2, 4.6, 4.0, 3.2].map(l => l * scale);
      const angles = [0.18, -0.2, -0.6, -1.0];
      for (let i = 0; i < 4; i++) {
        const f = new THREE.Group();
        f.rotation.y = side * angles[i];
        const bone = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * scale, 0.07 * scale, lens[i], 5), skinMat);
        bone.rotation.z = Math.PI / 2; bone.position.x = side * lens[i] / 2;
        f.add(bone);
        const tip = new THREE.Object3D(); tip.position.x = side * lens[i];
        f.add(tip);
        wrist.add(f);
        fingers.push({ g: f, tip, base: side * angles[i] });
      }
      const membrane = new THREE.Mesh(wingMembraneGeometry(), memMat);
      membrane.frustumCulled = false;
      this.group.add(membrane);
      const anchor = new THREE.Object3D();
      anchor.position.set(side * 0.6, 0, rear ? 0.8 : 1.4);
      this.group.add(anchor);
      const w = { side, rear, root, shoulder, elbow, wrist, fingers, membrane, anchor, scale };
      this.wings.push(w);
      return w;
    };
    buildWing(1, false); buildWing(-1, false);
    buildWing(1, true); buildWing(-1, true);

    this.tail = [];
    parent = this.group;
    const lens = [1.3, 1.2, 1.1, 1.0];
    for (let i = 0; i < 4; i++) {
      const seg = new THREE.Group();
      seg.position.set(0, 0.05, i === 0 ? 0.2 : -lens[i - 1]);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.3 - i * 0.06, 0.36 - i * 0.06, lens[i], 7), skinMat);
      m.rotation.x = Math.PI / 2; m.position.z = -lens[i] / 2; m.castShadow = true;
      seg.add(m);
      parent.add(seg);
      this.tail.push(seg);
      parent = seg;
    }
    for (const sx of [-1, 1]) {
      const fin = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1), memMat);
      fin.position.set(sx * 0.5, 0, -0.8);
      fin.rotation.z = sx * 0.5; fin.rotation.y = sx * 0.4;
      parent.add(fin);
    }

    this.legs = [];
    for (const sx of [-1, 1]) {
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 1.2, 6), skinMat);
      thigh.position.set(sx * 0.55, -0.5, 1.7); thigh.rotation.x = 0.9;
      this.group.add(thigh);
      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 1, 6), skinMat);
      shin.position.set(sx * 0.55, -0.85, 2.3); shin.rotation.x = -0.7;
      this.group.add(shin);
      this.legs.push({ thigh, shin, sx });
      for (let c = 0; c < 3; c++) {
        const claw = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.35, 4), hornMat);
        claw.position.set(sx * (0.45 + c * 0.1), -1.1, 2.75);
        claw.rotation.x = Math.PI * 0.85;
        this.group.add(claw);
      }
    }

    const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.25, 1.4), new THREE.MeshStandardMaterial({ color: 0x2a1f3d, roughness: 0.9 }));
    saddle.position.set(0, 0.95, 3.3);
    this.group.add(saddle);
    this.saddle = saddle;
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.06, 6, 16), new THREE.MeshStandardMaterial({ color: 0x7a3fa8, roughness: 0.8 }));
    strap.position.set(0, 0.1, 3.3);
    this.group.add(strap);

    this.wingtips = [new THREE.Vector3(), new THREE.Vector3()];
  }

  onFlap(fn) { this.flapListeners.push(fn); }
  roar() { this.roarT = 1; }
  flashDamage() { this.flash = 1; }
  headPos(out) { return this.head.getWorldPosition(out); }

  update(dt, f) {
    const speedNorm = clamp((f.speed - 4) / 90, 0, 1);
    const perch = f.perch || 0;
    const dive = f.dive || 0;
    // Slow flight & hover beat hard; fast flight glides; dives sweep the wings.
    const freq = f.dead ? 0 : lerp(2.6, 0.7, speedNorm) * (f.boost ? 1.8 : 1) * (perch ? 0.25 : 1);
    const amp = f.dead ? 0 : lerp(0.95, 0.14, speedNorm) * (f.boost ? 1.5 : 1) * (1 - dive * 0.7) * (perch ? 0.12 : 1);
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
    const surgeGlow = f.surge ? 1.6 : 0;
    const er = 1, eg = 1 - this.flash * 0.8, eb = 1 - this.flash * 0.8;
    this.skinMat.emissive.setRGB(er, eg, eb);
    this.headMat.emissive.setRGB(er, eg, eb);
    this.skinMat.emissiveIntensity = 0.12 + night * 1.1 + surgeGlow;
    this.headMat.emissiveIntensity = 0.12 + night * 1.1 + surgeGlow;
    this.memMat.emissiveIntensity = 0.08 + night * 1.2 + surgeGlow * 0.8;
    if (f.surge) {
      this.skinMat.emissive.setRGB(1, 0.85, 0.4);
      this.headMat.emissive.setRGB(1, 0.85, 0.4);
      this.memMat.emissive.setRGB(1, 0.9, 0.5);
    } else this.memMat.emissive.setRGB(1, 1, 1);

    for (const w of this.wings) {
      const ph = this.phase + (w.rear ? 0.6 : 0);
      const flap = Math.sin(ph) * amp;
      const droop = f.dead ? 1.25 : perch * 1.15;
      const dihedral = 0.15 + speedNorm * 0.1 - dive * 0.45;
      w.shoulder.rotation.z = w.side * (dihedral + flap - droop);
      w.elbow.rotation.z = w.side * (Math.sin(ph - 0.7) * amp * 0.55 - droop * 0.5 - dive * 0.3);
      const fold = Math.max(0, Math.sin(ph + 0.5)) * 0.3 * (amp / 0.95);
      for (const fg of w.fingers) fg.g.rotation.y = fg.base + w.side * (fold * 0.4 + dive * 0.5 + perch * 0.55);
    }

    for (let i = 0; i < this.neck.length; i++) {
      this.neck[i].rotation.x = -0.12 + Math.sin(this.phase * 0.5 + i * 0.7) * 0.04 - roarCurve * 0.35 + (f.pitch || 0) * -0.15 + perch * 0.1;
    }
    this.jaw.rotation.x = roarCurve * 0.65 + (f.dead ? 0.3 : 0);
    this.crest.scale.setScalar(1 + roarCurve * 0.5);
    for (let i = 0; i < this.tail.length; i++) {
      this.tail[i].rotation.y = Math.sin(this.phase * 0.5 + i * 0.8) * 0.1 + (f.bank || 0) * 0.12;
      this.tail[i].rotation.x = Math.sin(this.phase * 0.35 + i) * 0.04 + (f.dead ? 0.1 : 0) + dive * 0.12 - perch * 0.15;
    }
    for (const leg of this.legs) {
      leg.thigh.rotation.x = 0.9 - perch * 0.7;
      leg.shin.rotation.x = -0.7 + perch * 0.6;
    }

    this.group.updateMatrixWorld(true);
    for (const w of this.wings) {
      const attr = w.membrane.geometry.attributes.position;
      const pts = [w.shoulder, w.elbow, w.wrist, w.fingers[0].tip, w.fingers[1].tip, w.fingers[2].tip, w.fingers[3].tip, w.anchor];
      for (let i = 0; i < 8; i++) {
        pts[i].getWorldPosition(V1);
        this.group.worldToLocal(V1);
        attr.setXYZ(i, V1.x, V1.y, V1.z);
      }
      attr.needsUpdate = true;
      w.membrane.geometry.computeVertexNormals();
    }
    this.wings[0].fingers[1].tip.getWorldPosition(this.wingtips[0]);
    this.wings[1].fingers[1].tip.getWorldPosition(this.wingtips[1]);
  }
}
