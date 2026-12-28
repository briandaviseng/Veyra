import * as THREE from 'three';
import { TEX } from '../utils/textures.js';
import { clamp, damp } from '../utils/math.js';

export class Rider {
  constructor(dragon) {
    this.group = new THREE.Group();
    this.group.position.set(0, 1.02, 3.3);
    this.group.scale.setScalar(1.45);
    (dragon.body || dragon.group).add(this.group);
    this.drawT = 0; this.twang = 0;

    const skin = new THREE.MeshStandardMaterial({
      map: TEX.rider, roughness: 0.6,
      emissive: 0xffffff, emissiveMap: TEX.riderGlow, emissiveIntensity: 0.2
    });
    this.skinMat = skin;
    const cloth = new THREE.MeshStandardMaterial({ color: 0x7a3fa8, roughness: 0.85 });
    const hairM = new THREE.MeshStandardMaterial({ color: 0x101830, roughness: 0.9 });

    this.chest = new THREE.Group();
    this.chest.position.y = 0.22;
    this.group.add(this.chest);
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.55, 4, 8), skin);
    torso.position.y = 0.35; torso.castShadow = true;
    this.chest.add(torso);
    const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.34, 0.3, 8), cloth);
    wrap.position.y = 0.12;
    this.chest.add(wrap);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), skin);
    head.position.y = 0.92; head.castShadow = true;
    this.chest.add(head);
    const braid = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.03, 0.7, 5), hairM);
    braid.position.set(0, 0.75, -0.22); braid.rotation.x = 0.5;
    this.chest.add(braid);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.21, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), hairM);
    hair.position.y = 0.95;
    this.chest.add(hair);

    // Arms.
    this.armL = new THREE.Group(); this.armL.position.set(0.34, 0.62, 0);
    this.chest.add(this.armL);
    const upperL = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.4, 3, 6), skin);
    upperL.position.set(0.05, -0.05, 0.22); upperL.rotation.x = 1.2;
    this.armL.add(upperL);
    this.armR = new THREE.Group(); this.armR.position.set(-0.34, 0.62, 0);
    this.chest.add(this.armR);
    const upperR = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.4, 3, 6), skin);
    upperR.position.set(-0.02, 0, 0.18); upperR.rotation.x = 1.1;
    this.armR.add(upperR);

    // Bow in left hand.
    this.bow = new THREE.Group();
    this.bow.position.set(0.1, -0.1, 0.5);
    this.armL.add(this.bow);
    const bowArc = new THREE.Mesh(
      new THREE.TorusGeometry(0.55, 0.035, 6, 20, Math.PI * 0.85),
      new THREE.MeshStandardMaterial({ color: 0xd8c9a8, roughness: 0.5, emissive: 0x38f2ff, emissiveIntensity: 0.25 })
    );
    bowArc.rotation.z = Math.PI * 0.575;
    bowArc.rotation.y = Math.PI / 2;
    this.bow.add(bowArc);
    const stringGeo = new THREE.BufferGeometry();
    stringGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    this.string = new THREE.Line(stringGeo, new THREE.LineBasicMaterial({ color: 0xe9f6ff, transparent: true, opacity: 0.8 }));
    this.bow.add(this.string);
    this.nocked = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.8, 4), new THREE.MeshStandardMaterial({ color: 0xd8c9a8, emissive: 0x7dfcff, emissiveIntensity: 1 }));
    this.nocked.rotation.x = Math.PI / 2;
    this.nocked.visible = false;
    this.bow.add(this.nocked);
    this.bowTip = new THREE.Object3D();
    this.bowTip.position.set(0, 0, 0.3);
    this.bow.add(this.bowTip);

    // Seated legs.
    for (const sx of [-1, 1]) {
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.35, 3, 6), cloth);
      thigh.position.set(sx * 0.29, 0.1, 0.25); thigh.rotation.x = 1.35;
      this.group.add(thigh);
      const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.35, 3, 6), skin);
      shin.position.set(sx * 0.46, -0.25, 0.45); shin.rotation.x = 0.25;
      this.group.add(shin);
    }
    // Quiver.
    const quiver = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.6, 6), cloth);
    quiver.position.set(-0.2, 0.5, -0.3); quiver.rotation.z = 0.3; quiver.rotation.x = 0.2;
    this.chest.add(quiver);
    for (let i = 0; i < 3; i++) {
      const a = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 4), new THREE.MeshStandardMaterial({ color: 0xd8c9a8, emissive: 0x7dfcff, emissiveIntensity: 0.8 }));
      a.position.set(-0.2 + (i - 1) * 0.04, 0.9, -0.32);
      a.rotation.z = 0.3;
      this.chest.add(a);
    }
  }

  shoot() { this.drawT = 0; this.twang = 1; }
  worldBowPos(out) { return this.bowTip.getWorldPosition(out); }

  update(dt, aimRelYaw, aimPitch, bank, night, aiming) {
    this.drawT = Math.min(1, this.drawT + dt * 4);
    this.twang = Math.max(0, this.twang - dt * 6);
    this.chest.rotation.y = damp(this.chest.rotation.y, clamp(aimRelYaw, -0.9, 0.9), 8, dt);
    this.chest.rotation.x = damp(this.chest.rotation.x, clamp(-aimPitch, -0.5, 0.5), 8, dt);
    this.group.rotation.z = damp(this.group.rotation.z, -bank * 0.35, 6, dt);
    const draw = aiming ? this.drawT : this.drawT * 0.4;
    this.armR.rotation.x = -0.4 - draw * 0.5;
    this.armR.position.z = -draw * 0.22;
    this.nocked.visible = draw > 0.15;
    this.nocked.position.z = 0.3 - draw * 0.3;
    // Bowstring: tips + pulled nock point.
    const attr = this.string.geometry.attributes.position;
    const pull = -draw * 0.3 + Math.sin(this.twang * 30) * this.twang * 0.06;
    attr.setXYZ(0, 0, 0.52, 0.1);
    attr.setXYZ(1, 0, 0, pull);
    attr.setXYZ(2, 0, -0.52, 0.1);
    attr.needsUpdate = true;
    this.skinMat.emissiveIntensity = 0.15 + night * 1.2;
  }
}
