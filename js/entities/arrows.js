import * as THREE from 'three';
import { ARROWS, WORLD } from '../config.js';
import { heightAt } from '../world/terrain.js';
import { clamp } from '../utils/math.js';

const CAP = 24, HIST = 8;
const dummy = new THREE.Object3D();
const Z = new THREE.Vector3(0, 0, 1);
const tmpV = new THREE.Vector3(), tmpC = new THREE.Color();

export class ArrowSystem {
  constructor(scene, fx) {
    this.fx = fx;
    this.list = [];
    const shaftGeo = new THREE.CylinderGeometry(0.03, 0.03, 1.5, 5);
    shaftGeo.rotateX(Math.PI / 2);
    const tipGeo = new THREE.ConeGeometry(0.09, 0.35, 6);
    tipGeo.rotateX(Math.PI / 2); tipGeo.translate(0, 0, 0.9);
    const fletchGeo = new THREE.PlaneGeometry(0.3, 0.22);
    fletchGeo.translate(0, 0.1, -0.65);
    this.shafts = new THREE.InstancedMesh(shaftGeo, new THREE.MeshStandardMaterial({ color: 0xd8c9a8, roughness: 0.6 }), CAP);
    this.tips = new THREE.InstancedMesh(tipGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.2, 2.2) }), CAP);
    this.fletch = new THREE.InstancedMesh(fletchGeo, new THREE.MeshBasicMaterial({ color: 0x38f2ff, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }), CAP);
    for (const m of [this.shafts, this.tips, this.fletch]) { m.frustumCulled = false; m.count = 0; scene.add(m); }
    for (let i = 0; i < CAP; i++) this.tips.setColorAt(i, tmpC.set(0x7dfcff));
    this.tips.instanceColor.needsUpdate = true;

    const trailGeo = new THREE.BufferGeometry();
    this.trailPos = new Float32Array(CAP * (HIST - 1) * 2 * 3);
    this.trailCol = new Float32Array(CAP * (HIST - 1) * 2 * 3);
    trailGeo.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3));
    trailGeo.setAttribute('color', new THREE.BufferAttribute(this.trailCol, 3));
    this.trails = new THREE.LineSegments(trailGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.trails.frustumCulled = false;
    scene.add(this.trails);
    for (let i = 0; i < this.trailPos.length; i += 3) this.trailPos[i + 1] = -9999;
  }

  fire(pos, dir, type, dmgMul) {
    const A = ARROWS[type];
    let a = this.list.find(a => !a.active);
    if (!a) {
      if (this.list.length >= CAP) a = this.list[0];
      else { a = { hist: new Float32Array(HIST * 3) }; this.list.push(a); }
    }
    a.active = true; a.type = type;
    a.pos = pos.clone();
    a.vel = dir.clone().normalize().multiplyScalar(A.speed);
    a.life = 4; a.dmg = A.dmg * dmgMul; a.grav = A.grav;
    a.pierce = A.pierce; a.aoe = A.aoe; a.aoeDmg = A.aoeDmg * dmgMul;
    a.hitSet = new Set();
    a.color = new THREE.Color(A.color);
    for (let i = 0; i < HIST; i++) { a.hist[i * 3] = pos.x; a.hist[i * 3 + 1] = pos.y; a.hist[i * 3 + 2] = pos.z; }
  }

  update(dt, enemies, onHit) {
    let n = 0;
    for (const a of this.list) {
      if (!a.active) continue;
      a.life -= dt;
      a.vel.y -= a.grav * dt;
      let dead = a.life <= 0;
      // Two substeps for reliable hit detection.
      for (let s = 0; s < 2 && !dead; s++) {
        a.pos.addScaledVector(a.vel, dt * 0.5);
        for (const e of enemies) {
          if (e.dead || a.hitSet.has(e)) continue;
          if (a.pos.distanceToSquared(e.pos) < (e.radius + 0.6) ** 2) {
            a.hitSet.add(e);
            onHit(e, a, a.pos);
            if (a.aoe > 0) { dead = true; break; }
            if (a.pierce > 0) { a.pierce--; }
            else { dead = true; break; }
          }
        }
        if (dead) break;
        const h = heightAt(a.pos.x, a.pos.z);
        if (a.pos.y < WORLD.waterY && h < WORLD.waterY) { this.fx.splash(a.pos); dead = true; }
        else if (a.pos.y < h + 0.3) {
          this.fx.sparks(a.pos, 5, 0x8a7a5a, 6, 1, 0.4);
          if (a.aoe > 0) onHit(null, a, a.pos);
          dead = true;
        }
      }
      if (dead) { a.active = false; continue; }
      // Shift trail history.
      a.hist.copyWithin(3, 0, (HIST - 1) * 3);
      a.hist[0] = a.pos.x; a.hist[1] = a.pos.y; a.hist[2] = a.pos.z;
      // Instance transform.
      dummy.position.copy(a.pos);
      tmpV.copy(a.vel).normalize();
      dummy.quaternion.setFromUnitVectors(Z, tmpV);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      this.shafts.setMatrixAt(n, dummy.matrix);
      this.tips.setMatrixAt(n, dummy.matrix);
      this.fletch.setMatrixAt(n, dummy.matrix);
      this.tips.setColorAt(n, a.color);
      // Trail segments.
      const base = n * (HIST - 1) * 2 * 3;
      for (let j = 0; j < HIST - 1; j++) {
        const k = base + j * 6;
        this.trailPos[k] = a.hist[j * 3]; this.trailPos[k + 1] = a.hist[j * 3 + 1]; this.trailPos[k + 2] = a.hist[j * 3 + 2];
        this.trailPos[k + 3] = a.hist[j * 3 + 3]; this.trailPos[k + 4] = a.hist[j * 3 + 4]; this.trailPos[k + 5] = a.hist[j * 3 + 5];
        const f = 1 - j / (HIST - 1);
        this.trailCol[k] = a.color.r * f; this.trailCol[k + 1] = a.color.g * f; this.trailCol[k + 2] = a.color.b * f;
        this.trailCol[k + 3] = a.color.r * f * 0.7; this.trailCol[k + 4] = a.color.g * f * 0.7; this.trailCol[k + 5] = a.color.b * f * 0.7;
      }
      n++;
    }
    // Collapse unused trail slots.
    for (let i = n; i < CAP; i++) {
      const base = i * (HIST - 1) * 2 * 3;
      for (let j = 0; j < (HIST - 1) * 2; j++) this.trailPos[base + j * 3 + 1] = -9999;
    }
    this.shafts.count = this.tips.count = this.fletch.count = n;
    this.shafts.instanceMatrix.needsUpdate = true;
    this.tips.instanceMatrix.needsUpdate = true;
    this.fletch.instanceMatrix.needsUpdate = true;
    if (this.tips.instanceColor) this.tips.instanceColor.needsUpdate = true;
    this.trails.geometry.attributes.position.needsUpdate = true;
    this.trails.geometry.attributes.color.needsUpdate = true;
  }

  clear() { for (const a of this.list) a.active = false; }
}
