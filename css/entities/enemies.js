import * as THREE from 'three';
import { TEX } from '../utils/textures.js';
import { heightAt } from '../world/terrain.js';
import { WORLD, SCORE, XP } from '../config.js';
import { Bus } from '../state.js';
import { Sound } from '../audio.js';
import { clamp, damp, TAU, randRange } from '../utils/math.js';

const dummy = new THREE.Object3D();
const V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
const BOLTCAP = 48;

function healthBar() {
  const g = new THREE.Group();
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.3), new THREE.MeshBasicMaterial({ color: 0x0a1428, transparent: true, opacity: 0.8, depthWrite: false }));
  const fg = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.18), new THREE.MeshBasicMaterial({ color: 0x4dff9e, depthWrite: false }));
  fg.position.z = 0.01;
  g.add(bg, fg);
  g.visible = false;
  return { g, fg };
}

export class EnemyManager {
  constructor(scene, fx) {
    this.scene = scene; this.fx = fx;
    this.list = [];
    this.bolts = [];
    this.diff = { dmg: 1, rate: 1, spread: 5 };
    this.metalMat = new THREE.MeshStandardMaterial({ map: TEX.metal, roughness: 0.55, metalness: 0.55 });
    this.darkMat = new THREE.MeshStandardMaterial({ color: 0x2a3140, roughness: 0.7, metalness: 0.4 });
    this.glassMat = new THREE.MeshStandardMaterial({ color: 0xa8e4ff, roughness: 0.12, metalness: 0.8, transparent: true, opacity: 0.85 });
    this.boltMesh = new THREE.InstancedMesh(
      new THREE.CapsuleGeometry(0.14, 1.5, 3, 6),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.1, 0.4) }),
      BOLTCAP
    );
    this.boltMesh.frustumCulled = false; this.boltMesh.count = 0;
    scene.add(this.boltMesh);
    this.flakMesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.34, 8, 6),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(3.0, 2.0, 0.5) }),
      BOLTCAP
    );
    this.flakMesh.frustumCulled = false; this.flakMesh.count = 0;
    scene.add(this.flakMesh);
    this.time = 0;
  }

  buildWasp() {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.1, 4.2), this.metalMat);
    hull.castShadow = true; g.add(hull);
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.9, 10, 8), this.glassMat);
    canopy.position.set(0, 0.35, 1.7); canopy.scale.set(1, 0.7, 1.1); g.add(canopy);
    const boom = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 2.6), this.darkMat);
    boom.position.set(0, 0.2, -3); g.add(boom);
    const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.2, 0.8), this.metalMat);
    tailFin.position.set(0, 0.8, -4.1); g.add(tailFin);
    const rotors = [];
    for (const sx of [-1, 1]) {
      const duct = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.22, 8, 20), this.metalMat);
      duct.position.set(sx * 2.2, 0.45, -0.3); duct.rotation.x = Math.PI / 2;
      duct.castShadow = true; g.add(duct);
      const rotor = new THREE.Group();
      rotor.position.copy(duct.position);
      for (let i = 0; i < 3; i++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(2, 0.04, 0.2), this.darkMat);
        blade.rotation.y = (i / 3) * Math.PI;
        rotor.add(blade);
      }
      const blur = new THREE.Mesh(new THREE.CircleGeometry(1, 16), new THREE.MeshBasicMaterial({ color: 0x9ab8c8, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
      blur.rotation.x = -Math.PI / 2;
      rotor.add(blur);
      g.add(rotor); rotors.push(rotor);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.14, 1), this.metalMat);
      wing.position.set(sx * 1.6, -0.1, 0.4); g.add(wing);
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 1.1, 6), this.darkMat);
      pod.rotation.x = Math.PI / 2; pod.position.set(sx * 1.9, -0.35, 0.4); g.add(pod);
    }
    const navR = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 5), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.3, 0.3) }));
    navR.position.set(-2.2, 0.5, 0.8); g.add(navR);
    const navG = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 5), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 3, 0.6) }));
    navG.position.set(2.2, 0.5, 0.8); g.add(navG);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(3.4, 15, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.05, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    cone.position.set(0, -7, 2.4); cone.rotation.x = 0.25;
    g.add(cone);
    g.scale.setScalar(1.6);
    return { g, rotors, navR, navG, cone };
  }

  buildRig() {
    const g = new THREE.Group();
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(4, 4.4, 0.6, 10), this.darkMat);
    pad.position.y = 0.3; pad.receiveShadow = true; g.add(pad);
    const scorch = new THREE.Mesh(new THREE.CircleGeometry(8, 20), new THREE.MeshBasicMaterial({ color: 0x14100f, transparent: true, opacity: 0.8, depthWrite: false }));
    scorch.rotation.x = -Math.PI / 2; scorch.position.y = 0.06; g.add(scorch);
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.6, 2.4), this.metalMat);
    body.position.y = 1.5; body.castShadow = true; g.add(body);
    for (let i = 0; i < 4; i++) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.6, 0.4), this.darkMat);
      const a = (i / 4) * TAU + Math.PI / 4;
      leg.position.set(Math.cos(a) * 1.7, 0.8, Math.sin(a) * 1.7);
      leg.rotation.z = Math.cos(a) * 0.3; leg.rotation.x = -Math.sin(a) * 0.3;
      g.add(leg);
    }
    const headG = new THREE.Group();
    headG.position.y = 2.7; g.add(headG);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.1, 10, 8), this.metalMat);
    dome.castShadow = true; headG.add(dome);
    const barrels = new THREE.Group(); headG.add(barrels);
    for (const sx of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 2.6, 6), this.darkMat);
      b.rotation.x = Math.PI / 2; b.position.set(sx * 0.35, 0.15, 1.4);
      barrels.add(b);
    }
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 5), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.6, 0.3) }));
    beacon.position.set(0, 1.2, -0.6); headG.add(beacon);
    return { g, headG, barrels, beacon };
  }

  buildDrill() {
    const g = new THREE.Group();
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(6, 6.6, 0.8, 12), this.darkMat);
    pad.position.y = 0.4; pad.receiveShadow = true; g.add(pad);
    const scorch = new THREE.Mesh(new THREE.CircleGeometry(12, 24), new THREE.MeshBasicMaterial({ color: 0x14100f, transparent: true, opacity: 0.85, depthWrite: false }));
    scorch.rotation.x = -Math.PI / 2; scorch.position.y = 0.05; g.add(scorch);
    let y = 0.8;
    for (let i = 0; i < 3; i++) {
      const w = 4.4 - i * 1.1;
      const box = new THREE.Mesh(new THREE.BoxGeometry(w, 7, w), this.metalMat);
      box.position.y = y + 3.5; box.castShadow = true;
      g.add(box); y += 7;
    }
    const drill = new THREE.Mesh(new THREE.ConeGeometry(2.2, 6, 10), this.darkMat);
    drill.position.set(3.4, 3, 0); drill.rotation.z = Math.PI;
    drill.castShadow = true; g.add(drill);
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 4, 8), this.darkMat);
    stack.position.set(-1.4, y + 2, -1.4); g.add(stack);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 0.4, 0.3) }));
    beacon.position.y = y + 0.6; g.add(beacon);
    return { g, drill, beacon, stackTop: new THREE.Vector3(-1.4, y + 4, -1.4), pulseT: 0 };
  }

  spawn(type, x, z, opts = {}) {
    const y = type === 'wasp' ? Math.max(heightAt(x, z) + 70, WORLD.waterY + 60) : Math.max(heightAt(x, z), WORLD.waterY + 0.5);
    let parts;
    if (type === 'wasp') parts = this.buildWasp();
    else if (type === 'rig') parts = this.buildRig();
    else parts = this.buildDrill();
    parts.g.position.set(x, y, z);
    this.scene.add(parts.g);
    const bar = healthBar();
    bar.g.position.y = type === 'drill' ? 26 : type === 'rig' ? 6 : 4.5;
    parts.g.add(bar.g);
    const e = {
      type, parts, pos: parts.g.position, vel: new THREE.Vector3(), prev: new THREE.Vector3(x, y, z),
      hp: type === 'wasp' ? 3 : type === 'rig' ? 5 : 14,
      maxHp: type === 'wasp' ? 3 : type === 'rig' ? 5 : 14,
      radius: type === 'wasp' ? 6 : type === 'rig' ? 5 : 8,
      dead: false, falling: false, retreat: false, flash: 0, stagger: 0,
      cd: randRange(Math.random, 1, 3), burst: 0, burstT: 0,
      orbitA: Math.random() * TAU, orbitDir: Math.random() < 0.5 ? 1 : -1,
      orbitR: randRange(Math.random, 70, 110), altOff: randRange(Math.random, -12, 22),
      home: new THREE.Vector3(x, y, z), patrolA: Math.random() * TAU,
      event: !!opts.event, bar, smokeT: 0, pulseT: 0
    };
    this.list.push(e);
    return e;
  }

  hit(e, dmg, point) {
    if (e.dead) return false;
    e.hp -= dmg; e.flash = 1;
    this.fx.sparks(point || e.pos, 8, 0xffc23d, 12, 1.3, 0.4);
    if (e.hp <= 0) {
      e.dead = true;
      Bus.emit('enemy-killed', { type: e.type, pos: e.pos.clone(), event: e.event, score: SCORE[e.type], xp: XP[e.type] });
      if (e.type === 'wasp') {
        e.falling = true;
        e.vel.set((Math.random() - 0.5) * 10, -4, (Math.random() - 0.5) * 10);
        this.fx.explosion(e.pos, 1, 0xff9a2e);
      } else {
        this.fx.explosion(e.pos, e.type === 'drill' ? 2.4 : 1.3, e.type === 'drill' ? 0xff6a2e : 0xff9a2e);
        this.remove(e);
      }
      return true;
    }
    return false;
  }

  remove(e) {
    this.scene.remove(e.parts.g);
    const i = this.list.indexOf(e);
    if (i >= 0) this.list.splice(i, 1);
  }

  clearEvent() { for (const e of this.list.slice()) if (e.event && !e.dead) e.retreat = true; }
  clearAll() { for (const e of this.list.slice()) this.remove(e); this.bolts.length = 0; }
  count(type, eventOnly) { return this.list.filter(e => !e.dead && (!type || e.type === type) && (!eventOnly || e.event)).length; }

  fireBolt(from, dir, kind, speed) {
    if (this.bolts.length >= BOLTCAP) this.bolts.shift();
    this.bolts.push({ pos: from.clone(), vel: dir.clone().normalize().multiplyScalar(speed), life: 3.2, kind, missed: false });
  }

  update(dt, player, night, playerInvuln) {
    this.time += dt;
    const pp = player.pos;
    for (const e of this.list.slice()) {
      e.flash = Math.max(0, e.flash - dt * 4);
      e.stagger = Math.max(0, e.stagger - dt);
      const distP = e.pos.distanceTo(pp);

      if (e.falling) {
        e.vel.y -= 25 * dt;
        e.pos.addScaledVector(e.vel, dt);
        e.parts.g.rotation.z += dt * 3; e.parts.g.rotation.x += dt * 1.5;
        e.smokeT -= dt;
        if (e.smokeT <= 0) { e.smokeT = 0.06; this.fx.smokeTrail(e.pos); }
        if (e.pos.y < heightAt(e.pos.x, e.pos.z) + 1) {
          this.fx.explosion(e.pos, 0.9, 0xff6a2e);
          Sound.kill(0.7, distP, 0);
          this.remove(e);
        }
        continue;
      }
      if (e.dead) continue;
      if (e.retreat) {
        e.pos.y += 30 * dt;
        V1.copy(e.pos).sub(e.home).setY(0).normalize();
        e.pos.addScaledVector(V1, 40 * dt);
        if (distP > 650) this.remove(e);
        continue;
      }

      if (e.type === 'wasp') {
        for (const r of e.parts.rotors) r.rotation.y += dt * 26;
        const blink = Math.sin(this.time * 6 + e.orbitA) > 0;
        e.parts.navR.visible = blink; e.parts.navG.visible = !blink;
        e.parts.cone.visible = night > 0.5;
        const engaged = distP < 300 && !player.dead;
        let target;
        if (engaged) {
          e.orbitA += e.orbitDir * dt * 0.35;
          target = V1.set(pp.x + Math.sin(e.orbitA) * e.orbitR, pp.y + e.altOff, pp.z + Math.cos(e.orbitA) * e.orbitR);
        } else {
          e.patrolA += dt * 0.12;
          target = V1.set(e.home.x + Math.sin(e.patrolA) * 160, e.home.y + Math.sin(this.time * 0.4) * 8, e.home.z + Math.cos(e.patrolA) * 160);
        }
        target.y = Math.max(target.y, heightAt(target.x, target.z) + 18);
        V2.copy(target).sub(e.pos).multiplyScalar(1.1);
        V2.clampLength(0, 44);
        e.vel.x = damp(e.vel.x, V2.x, 2, dt); e.vel.y = damp(e.vel.y, V2.y, 2, dt); e.vel.z = damp(e.vel.z, V2.z, 2, dt);
        if (e.stagger > 0) { e.vel.multiplyScalar(0.3); e.pos.y += Math.sin(this.time * 20) * 0.1; }
        e.pos.addScaledVector(e.vel, dt);
        e.parts.g.lookAt(pp);
        e.parts.g.rotation.z += Math.sin(this.time * 1.7 + e.orbitA) * 0.06;
        // Fire bursts with lead.
        e.cd -= dt;
        if (engaged && e.stagger <= 0 && distP < 250 && e.cd <= 0) {
          e.cd = (2.2 + Math.random() * 1.2) * this.diff.rate;
          e.burst = 3; e.burstT = 0;
        }
        if (e.burst > 0) {
          e.burstT -= dt;
          if (e.burstT <= 0) {
            e.burstT = 0.13; e.burst--;
            V2.copy(pp).addScaledVector(player.vel, distP / 150 * 0.7).sub(e.pos).normalize();
            V2.x += (Math.random() - 0.5) * this.diff.spread * 0.01;
            V2.y += (Math.random() - 0.5) * this.diff.spread * 0.01;
            V2.z += (Math.random() - 0.5) * this.diff.spread * 0.01;
            this.fireBolt(e.pos, V2, 'bolt', 150);
            Sound.enemyShot(distP, player.panTo(e.pos));
            this.fx.sparks(e.pos, 2, 0xff6a2e, 5, 1, 0.15);
          }
        }
      } else if (e.type === 'rig') {
        e.parts.beacon.visible = Math.sin(this.time * 4) > 0;
        if (distP < 340 && !player.dead) {
          V1.copy(pp); V1.y = e.pos.y;
          e.parts.headG.lookAt(V1);
          const pitch = clamp(Math.atan2(pp.y - e.pos.y - 2.7, Math.hypot(pp.x - e.pos.x, pp.z - e.pos.z)), -0.1, 1.1);
          e.parts.barrels.rotation.x = -pitch;
          e.cd -= dt;
          if (e.cd <= 0 && e.stagger <= 0 && pp.y > e.pos.y + 6) {
            e.cd = 2.6 * this.diff.rate;
            V2.copy(pp).addScaledVector(player.vel, distP / 110 * 0.5).sub(e.pos).setY(pp.y - e.pos.y - 2.7 + player.vel.y * distP / 110 * 0.5).normalize();
            V1.copy(e.pos); V1.y += 2.7;
            this.fireBolt(V1, V2, 'flak', 110);
            Sound.flak(distP * 0.5, player.panTo(e.pos));
          }
        }
      } else { // drill
        e.parts.drill.rotation.y += dt * 8;
        e.parts.beacon.visible = Math.sin(this.time * 5) > 0;
        e.smokeT -= dt;
        if (e.smokeT <= 0) {
          e.smokeT = 0.35;
          V1.copy(e.parts.stackTop).add(e.pos);
          this.fx.smokePuff(V1, 1, 4);
        }
        // Telegraphed shock pulse hazard.
        e.pulseT += dt;
        const cycle = e.pulseT % 4;
        e.parts.beacon.scale.setScalar(cycle > 3.4 ? 1.6 : 1);
        if (cycle < dt && distP < 26 && !player.dead && !playerInvuln) {
          this.fx.ring(e.pos, 0xff4444, 26, false);
          Bus.emit('player-hit', { dmg: 10 * this.diff.dmg, from: e.pos.clone() });
        }
        if (cycle > 3.9) this.fx.ring(V1.copy(e.pos).setY(e.pos.y + 1), 0xff6a2e, 24, false);
      }

      // Health bar.
      const showBar = e.hp < e.maxHp && distP < 320;
      e.bar.g.visible = showBar;
      if (showBar) {
        e.bar.g.quaternion.copy(player.camQuat);
        const f = clamp(e.hp / e.maxHp, 0, 1);
        e.bar.fg.scale.x = f;
        e.bar.fg.position.x = -(1 - f) * 1.5;
        e.bar.fg.material.color.setHSL(f * 0.33, 0.9, 0.55);
      }
      if (e.flash > 0) e.parts.g.scale.setScalar((e.type === 'wasp' ? 1.6 : 1) * (1 + e.flash * 0.05));
    }

    // Bolts.
    let bn = 0, fn = 0;
    for (const b of this.bolts.slice()) {
      b.life -= dt;
      b.pos.addScaledVector(b.vel, dt);
      let dead = b.life <= 0 || b.pos.y < heightAt(b.pos.x, b.pos.z);
      const d = b.pos.distanceTo(pp);
      if (!player.dead) {
        if (b.kind === 'flak' && d < 9) {
          this.fx.explosion(b.pos, 0.7, 0xffb02e);
          Sound.flak(d, player.panTo(b.pos));
          if (!playerInvuln && d < 14) Bus.emit('player-hit', { dmg: 14 * (1 - d / 14) * this.diff.dmg, from: b.pos.clone() });
          dead = true;
        } else if (b.kind === 'bolt' && d < 4.6) {
          if (!playerInvuln) Bus.emit('player-hit', { dmg: 8 * this.diff.dmg, from: b.pos.clone() });
          this.fx.sparks(b.pos, 6, 0xff6a2e, 8, 1.2, 0.3);
          dead = true;
        } else if (d < 10 && !b.missed) {
          b.missed = true;
          Sound.nearMiss(player.panTo(b.pos));
        }
      }
      if (dead) { this.bolts.splice(this.bolts.indexOf(b), 1); continue; }
      dummy.position.copy(b.pos);
      V1.copy(b.vel).normalize();
      dummy.quaternion.setFromUnitVectors(Y, V1);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      if (b.kind === 'bolt') this.boltMesh.setMatrixAt(bn++, dummy.matrix);
      else this.flakMesh.setMatrixAt(fn++, dummy.matrix);
    }
    this.boltMesh.count = bn; this.flakMesh.count = fn;
    this.boltMesh.instanceMatrix.needsUpdate = true;
    this.flakMesh.instanceMatrix.needsUpdate = true;
  }
}
