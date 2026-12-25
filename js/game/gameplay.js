import * as THREE from 'three';
import { WORLD, SITES, FLIGHT, ARROWS, DIFF, SCORE, XP, riverX, RING_COUNT } from '../config.js';
import { State, Bus, addXP, setMode, saveGame, markSave, surgeDur } from '../state.js';
import { heightAt } from '../world/terrain.js';
import { Sound } from '../audio.js';
import { clamp, damp, angleDamp, wrapAngle, lerp, smoothstep, fmtTime, TAU } from '../utils/math.js';

const F = new THREE.Vector3(), FC = new THREE.Vector3(), V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const CAMQ = new THREE.Quaternion();
const RING_IDLE = new THREE.Color(0.15, 0.7, 0.85);
const RING_NEXT = new THREE.Color(1.6, 1.1, 0.3);
const RING_DONE = new THREE.Color(0.3, 1.4, 0.6);

export class Gameplay {
  constructor(deps) {
    Object.assign(this, deps);
    this.player = {
      pos: new THREE.Vector3(0, 220, -1500), yaw: 0, pitch: 0, speed: 40,
      vel: new THREE.Vector3(), bank: 0, dead: false,
      camQuat: CAMQ,
      panTo: (p) => { V3.copy(p).sub(this.player.pos).normalize(); return clamp(V3.dot(this.right), -1, 1) * 0.7; }
    };
    this.right = new THREE.Vector3(-1, 0, 0);
    this.look = { yaw: 0, pitch: 0, idle: 9 };
    this.camPos = new THREE.Vector3(0, 232, -1524);
    this.camLook = new THREE.Vector3();
    this.fov = 62;
    this.cd = 0; this.invuln = 0; this.grazeCd = 0; this.roarCd = 0;
    this.shake = 0; this.camMode = 0; this.camModes = [{ d: 17, h: 5.2 }, { d: 28, h: 9 }, { d: 12.5, h: 3.4 }];
    this.target = null;
    this.playT = 0; this.calmT = 6; this.eventIdx = 0; this.lastSite = -1;
    this.hitStop = 0; this.dyingT = 0; this.boundsWarnT = 0; this.healToastT = 0;
    this.menuAngle = 0;
    this.aiming = false; this.boosting = false;

    this.beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(4, 4, 560, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffc23d, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
    );
    this.beacon.visible = false;
    this.scene.add(this.beacon);

    this.rings = [];
    const ringGeo = new THREE.TorusGeometry(11, 0.55, 10, 40);
    this.ringMesh = new THREE.InstancedMesh(ringGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(2, 2, 2) }), RING_COUNT);
    this.ringMesh.frustumCulled = false;
    this.scene.add(this.ringMesh);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < RING_COUNT; i++) {
      const z = -3300 + i * (6600 / (RING_COUNT - 1));
      const x = riverX(z) + Math.sin(i * 1.3) * 60;
      const y = WORLD.waterY + 46 + (Math.sin(i * 0.9) * 0.5 + 0.5) * 60;
      this.rings.push({ pos: new THREE.Vector3(x, y, z), phase: i * 0.7 });
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, Math.atan2(riverX(z + 12) - riverX(z - 12), 24), 0);
      dummy.updateMatrix();
      this.ringMesh.setMatrixAt(i, dummy.matrix);
      this.ringMesh.setColorAt(i, RING_IDLE);
    }
    this.ringMesh.instanceMatrix.needsUpdate = true;
    this.ringMesh.instanceColor.needsUpdate = true;
    this.ringDummy = dummy;

    Bus.on('player-hit', (d) => this.damage(d.dmg, d.from));
    Bus.on('enemy-killed', (d) => this.onKill(d));
    Bus.on('seed', (d) => this.onSeed(d));
    Bus.on('levelup', (d) => {
      Sound.levelup();
      Bus.emit('toast', { text: `Bond level ${d.level}${d.unlock ? ' — ' + d.unlock + ' unlocked' : ''}`, cls: 'unlock' });
      this.hud.renderSlots();
    });
    Bus.on('act-cycle', () => this.cycleArrow());
    Bus.on('act-arrow', (a) => this.selectArrow(a));
    Bus.on('act-camera', () => { this.camMode = (this.camMode + 1) % 3; Sound.click(); });
    Bus.on('act-surge', () => this.trySurge());
  }

  forward(out) {
    const p = this.player;
    return out.set(Math.sin(p.yaw) * Math.cos(p.pitch), Math.sin(p.pitch), Math.cos(p.yaw) * Math.cos(p.pitch));
  }
  camForward(out) {
    const p = this.player, L = this.look;
    const y = p.yaw + L.yaw, pt = clamp(p.pitch + L.pitch, -1.25, 1.25);
    return out.set(Math.sin(y) * Math.cos(pt), Math.sin(pt), Math.cos(y) * Math.cos(pt));
  }

  selectArrow(a) {
    if (!State.unlocks[a]) {
      Bus.emit('toast', { text: `${ARROWS[a].name} arrows unlock at bond level ${a === 'burst' ? 2 : 3}`, cls: 'warn' });
      return;
    }
    State.arrow = a; Sound.click(); this.hud.renderSlots();
  }
  cycleArrow() {
    const order = ['swift', 'burst', 'piercer'].filter(a => State.unlocks[a]);
    const i = order.indexOf(State.arrow);
    this.selectArrow(order[(i + 1) % order.length]);
  }

  trySurge() {
    if (State.mode !== 'playing') return;
    if (State.bond >= 100) {
      State.bond = 0; State.surge = surgeDur();
      document.body.classList.add('surging');
      Sound.surge();
      this.fx.ring(this.player.pos, 0xffc23d, 30, true);
      Bus.emit('toast', { text: 'SPIRIT SURGE — the bond burns golden', cls: 'unlock' });
      this.shake = Math.max(this.shake, 0.25);
    } else if (this.roarCd <= 0) {
      this.roarCd = 6;
      this.dragon.roar();
      Sound.roar();
      this.dragon.headPos(V1);
      this.fx.ring(V1, 0x7dfcff, 24, true);
      this.shake = Math.max(this.shake, 0.15);
      for (const e of this.enemies.list) if (!e.dead && e.pos.distanceTo(this.player.pos) < 70) e.stagger = 1.4;
    }
  }

  start() {
    State.score = 0; State.kills = 0; State.seedsGot = 0; State.combo = 0; State.comboT = 0;
    State.hp = State.maxHp; State.stamina = State.maxStamina; State.bond = 0; State.surge = 0;
    State.objective = null; State.trial = { active: false, idx: 0, t: 0, idle: 0 };
    this.player.dead = false; this.dyingT = 0;
    this.look.yaw = 0; this.look.pitch = 0; this.look.idle = 9;
    this.playT = 0; this.calmT = 6; this.eventIdx = 0; this.lastSite = -1;
    this.enemies.clearAll(); this.arrows.clear();
    this.invuln = 2;
    this.world.seedsActive = true;
    document.body.classList.remove('surging', 'low-hp');
    setMode('playing');
    this.controls.setEnabled(true);
    this.controls.requestLock();
    this.hud.renderSlots();
    Bus.emit('toast', { text: 'The bond is formed. Defend Lumara — right stick looks & aims.', cls: 'success' });
    this.enemies.spawn('wasp', this.player.pos.x - 500, this.player.pos.z + 300);
    this.enemies.spawn('wasp', this.player.pos.x + 600, this.player.pos.z + 200);
  }

  pause() {
    if (State.mode !== 'playing') return;
    setMode('paused');
    this.controls.setEnabled(false);
    this.controls.exitLock();
    Bus.emit('ui-pause');
  }
  resume() {
    if (State.mode !== 'paused') return;
    setMode('playing');
    this.controls.setEnabled(true);
    this.controls.requestLock();
  }
  toMenu() {
    this.enemies.clearAll(); this.arrows.clear();
    State.objective = null; this.beacon.visible = false;
    this.world.seedsActive = false;
    this.controls.setEnabled(false);
    this.controls.exitLock();
    document.body.classList.remove('surging', 'low-hp');
    this.player.dead = false;
    saveGame();
    setMode('menu');
  }

  damage(dmg, from) {
    if (this.invuln > 0 || this.player.dead || State.mode !== 'playing') return;
    State.hp -= dmg;
    this.invuln = 0.35;
    this.shake = Math.max(this.shake, 0.5);
    Sound.hurt();
    this.hud.damageFlash(from);
    this.dragon.flashDamage();
    Bus.emit('popup', { pos: this.player.pos.clone(), text: `-${Math.round(dmg)}`, cls: 'hurt' });
    if (State.hp <= 0) this.die();
  }

  die() {
    State.hp = 0;
    this.player.dead = true;
    this.dyingT = 2.4;
    setMode('dying');
    this.controls.setEnabled(false);
    this.controls.exitLock();
    Sound.death();
    this.fx.explosion(this.player.pos, 1.6, 0xff6a2e);
    this.enemies.clearEvent();
    State.best = Math.max(State.best, Math.round(State.score));
    saveGame();
  }

  respawn() {
    let best = null, bd = 1e9;
    for (const t of this.world.spiritTrees) {
      const d = t.pos.distanceTo(this.player.pos);
      if (d < bd) { bd = d; best = t; }
    }
    this.player.pos.set(best.pos.x, best.pos.y + 80, best.pos.z + 60);
    this.player.yaw = Math.atan2(-best.pos.x, -best.pos.z);
    this.player.pitch = 0; this.player.speed = 34; this.player.bank = 0;
    this.start();
    Bus.emit('toast', { text: `${best.name} breathes you back into the sky`, cls: 'success' });
  }

  onKill(d) {
    State.kills++;
    State.combo++; State.comboT = 6;
    const mult = 1 + 0.25 * Math.min(State.combo - 1, 8);
    const pts = Math.round(d.score * mult * (State.surge > 0 ? 1.5 : 1));
    State.score += pts;
    State.bond = Math.min(100, State.bond + 8);
    addXP(d.xp);
    markSave();
    Sound.kill(d.type === 'drill' ? 1.6 : 1, d.pos.distanceTo(this.player.pos), this.player.panTo(d.pos));
    this.shake = Math.max(this.shake, clamp(1 - d.pos.distanceTo(this.player.pos) / 120, 0.1, 0.6));
    Bus.emit('popup', { pos: d.pos, text: `+${pts}`, cls: State.surge > 0 ? 'gold' : '' });
    this.hud.hitmarker(true);
    this.hitStop = 0.05;
    if (State.objective && d.event) {
      State.objective.killed[d.type] = (State.objective.killed[d.type] || 0) + 1;
      this.checkObjective();
    }
    if (State.score > State.best) State.best = Math.round(State.score);
  }

  onSeed(d) {
    State.seedsGot++;
    State.score += SCORE.seed;
    State.hp = Math.min(State.maxHp, State.hp + 6);
    State.bond = Math.min(100, State.bond + 4);
    addXP(XP.seed);
    Sound.pickup();
    this.fx.pickup(d.pos, 0x7dfcff);
    Bus.emit('popup', { pos: d.pos, text: `+${SCORE.seed}`, cls: 'heal' });
  }

  acquireTarget() {
    const cone = State.settings.assist === 'off' ? 0.035 : State.settings.assist === 'strong' ? 0.42 : 0.24;
    this.camera.getWorldDirection(V1);
    let best = null, bestAng = cone;
    for (const e of this.enemies.list) {
      if (e.dead || e.retreat) continue;
      V2.copy(e.pos).sub(this.camera.position);
      const d = V2.length();
      if (d > 520) continue;
      V2.divideScalar(d);
      const ang = Math.acos(clamp(V2.dot(V1), -1, 1));
      if (ang < bestAng) { bestAng = ang; best = e; }
    }
    this.target = best;
  }

  fire() {
    const A = ARROWS[State.arrow];
    this.cd = A.cd;
    this.dragon.group.updateMatrixWorld(true);
    this.rider.worldBowPos(V2);
    let dir;
    if (this.target) {
      const d = this.target.pos.distanceTo(V2);
      V3.copy(this.target.pos).addScaledVector(this.target.vel, d / A.speed).sub(V2).normalize();
      dir = V3;
    } else {
      dir = this.camera.getWorldDirection(V3);
    }
    this.arrows.fire(V2, dir, State.arrow, State.surge > 0 ? 2 : 1);
    this.rider.shoot();
    Sound.shoot(State.arrow);
    this.fx.sparks(V2, 3, A.color, 4, 0.9, 0.2);
  }

  onArrowHit(e, a, point) {
    if (a.aoe > 0) {
      this.fx.explosion(point, 1.1, 0xff9a2e);
      Sound.kill(0.8, point.distanceTo(this.player.pos), this.player.panTo(point));
      for (const other of this.enemies.list.slice()) {
        if (other.dead) continue;
        const d = other.pos.distanceTo(point);
        if (d < a.aoe) this.enemies.hit(other, (e === other ? a.dmg : a.aoeDmg) * (1 - d / a.aoe * 0.5), point);
      }
      this.shake = Math.max(this.shake, clamp(1 - point.distanceTo(this.player.pos) / 90, 0, 0.35));
      return;
    }
    if (e) {
      const killed = this.enemies.hit(e, a.dmg, point);
      if (!killed) { Sound.hit(); this.hud.hitmarker(false); }
    }
  }

  startEvent() {
    const diff = DIFF[State.settings.difficulty] || DIFF.standard;
    const type = this.eventIdx % 2 === 0 ? 'raze' : 'defend';
    let site, idx;
    if (this.eventIdx === 0) {
      let bd = 1e9;
      SITES.bases.forEach((b, i) => { const d = Math.hypot(b.x - this.player.pos.x, b.z - this.player.pos.z); if (d < bd) { bd = d; idx = i; } });
      site = SITES.bases[idx];
    } else if (type === 'raze') {
      do { idx = (Math.random() * SITES.bases.length) | 0; } while (idx === this.lastSite);
      site = SITES.bases[idx];
    } else {
      do { idx = (Math.random() * SITES.trees.length) | 0; } while (idx === this.lastSite);
      site = SITES.trees[idx];
    }
    this.lastSite = idx;
    this.eventIdx++;
    const lvlBonus = Math.floor(State.level / 2) + diff.extra;
    const obj = { type, site, killed: {}, need: {}, treeHp: 100, tree: null, wave2: false, t: 0 };
    if (type === 'raze') {
      obj.need = { drill: 1, rig: 2, wasp: Math.max(1, 2 + lvlBonus) };
      this.enemies.spawn('drill', site.x, site.z, { event: true });
      this.enemies.spawn('rig', site.x + 28, site.z + 18, { event: true });
      this.enemies.spawn('rig', site.x - 24, site.z - 26, { event: true });
      for (let i = 0; i < obj.need.wasp; i++) this.enemies.spawn('wasp', site.x + Math.cos(i * 2.4) * 120, site.z + Math.sin(i * 2.4) * 120, { event: true });
      Bus.emit('banner', { title: 'HARVEST SITE DETECTED', sub: `Raze ${site.name} before it drinks the vale` });
    } else {
      const tree = this.world.spiritTrees[idx];
      tree.hp = 100;
      obj.tree = tree;
      obj.need = { wasp: Math.max(2, 3 + lvlBonus), rig: 2 };
      for (let i = 0; i < obj.need.wasp; i++) this.enemies.spawn('wasp', site.x + Math.cos(i * 2.1) * 220, site.z + Math.sin(i * 2.1) * 220, { event: true });
      this.enemies.spawn('rig', site.x + 75, site.z + 50, { event: true });
      this.enemies.spawn('rig', site.x - 70, site.z - 55, { event: true });
      Bus.emit('banner', { title: 'THE AYLORA CALLS', sub: `Raiders circle ${site.name} — answer` });
    }
    State.objective = obj;
    this.beacon.visible = true;
    this.beacon.position.set(site.x, heightAt(site.x, site.z) + 270, site.z);
    Sound.eventStart();
    Bus.emit('objective', obj);
  }

  checkObjective() {
    const o = State.objective;
    if (!o) return;
    const done = Object.keys(o.need).every(k => (o.killed[k] || 0) >= o.need[k]);
    if (o.type === 'defend' && !o.wave2 && (o.killed.wasp || 0) >= Math.ceil(o.need.wasp / 2)) {
      o.wave2 = true;
      o.need.wasp += 2;
      this.enemies.spawn('wasp', o.site.x + 240, o.site.z, { event: true });
      this.enemies.spawn('wasp', o.site.x - 240, o.site.z + 80, { event: true });
      Bus.emit('banner', { title: 'REINFORCEMENTS', sub: 'Two more wasps drop from the ridge' });
      Sound.eventStart();
    }
    if (done) this.completeObjective(true);
  }

  completeObjective(success) {
    const o = State.objective;
    if (!o) return;
    if (success) {
      State.score += SCORE.event;
      addXP(XP.event);
      State.hp = Math.min(State.maxHp, State.hp + 25);
      State.bond = Math.min(100, State.bond + 20);
      Sound.victory();
      Bus.emit('banner', { title: 'THE VALE BREATHES AGAIN', sub: `+${SCORE.event} spirit score` });
      this.fx.ring(this.player.pos, 0x4dff9e, 26, true);
      Bus.emit('toast', { text: o.type === 'raze' ? `${o.site.name} silenced` : `${o.site.name} is safe`, cls: 'success' });
    } else {
      Sound.fail();
      Bus.emit('banner', { title: 'THE LIGHT FADES', sub: `${o.site.name} dims — the raiders withdraw` });
      if (o.tree) o.tree.dimT = 60;
      this.enemies.clearEvent();
    }
    State.objective = null;
    this.beacon.visible = false;
    this.calmT = success ? 24 : 15;
    Bus.emit('objective', null);
    saveGame();
  }

  update(dt) {
    if (this.hitStop > 0) { this.hitStop -= dt; dt *= 0.15; }
    const p = this.player, C = this.controls, S = State.settings;
    this.playT += dt;
    C.update(dt);

    if (State.mode === 'dying') { this.updateDying(dt); return; }

    this.cd = Math.max(0, this.cd - dt);
    this.invuln = Math.max(0, this.invuln - dt);
    this.grazeCd = Math.max(0, this.grazeCd - dt);
    this.roarCd = Math.max(0, this.roarCd - dt);
    this.healToastT = Math.max(0, this.healToastT - dt);
    if (State.comboT > 0) { State.comboT -= dt; if (State.comboT <= 0) State.combo = 0; }
    if (State.surge > 0) {
      State.surge -= dt;
      if (State.surge <= 0) document.body.classList.remove('surging');
    }

    // --- steering (flight) ---
    const sens = S.sens;
    const { mx, my } = C.consumeMouse();
    const inv = S.invertY ? -1 : 1;
    this.aiming = C.aim;
    document.body.classList.toggle('aiming', this.aiming);
    if (S.mouseFlight && C.locked) {
      if (this.aiming) {
        // Aim mode: mouse looks, dragon keeps flying.
        this.look.yaw -= mx * 0.0021 * sens * 0.6;
        this.look.pitch -= my * 0.0017 * sens * 0.6 * inv;
        this.look.idle = 0;
      } else {
        const aimMul = 1;
        p.yaw -= mx * 0.0021 * sens * aimMul;
        p.pitch -= my * 0.0017 * sens * aimMul * inv;
      }
    }
    p.yaw -= C.steerX * FLIGHT.turn * dt * (this.aiming ? 0.6 : 1);
    p.pitch += C.steerY * FLIGHT.pitchRate * dt * inv;
    const noInput = Math.abs(C.steerY) < 0.05 && Math.abs(my) < 1;
    if (noInput) p.pitch = damp(p.pitch, 0, 0.5, dt);
    p.pitch = clamp(p.pitch, -FLIGHT.pitchMax, FLIGHT.pitchMax);
    p.yaw = wrapAngle(p.yaw);

    // --- free look (right stick / touch drag) ---
    const L = this.look;
    const lookMul = this.aiming ? 0.55 : 1;
    if (Math.abs(C.lookX) > 0.01 || Math.abs(C.lookY) > 0.01) {
      L.yaw -= C.lookX * FLIGHT.lookRate * dt * sens * lookMul;
      L.pitch -= C.lookY * FLIGHT.lookPitchRate * dt * sens * lookMul * inv;
      L.idle = 0;
    }
    const tl = C.consumeLook();
    if (tl.dx || tl.dy) {
      L.yaw -= tl.dx * 0.0052 * sens;
      L.pitch -= tl.dy * 0.0042 * sens * inv;
      L.idle = 0;
    }
    if (this.aiming || C.fire) L.idle = 0; else L.idle += dt;
    if (L.idle > FLIGHT.lookRecenter) {
      L.yaw = damp(L.yaw, 0, 2.2, dt);
      L.pitch = damp(L.pitch, 0, 2.2, dt);
    }
    L.yaw = clamp(L.yaw, -FLIGHT.lookYawMax, FLIGHT.lookYawMax);
    L.pitch = clamp(L.pitch, -FLIGHT.lookPitchMax, FLIGHT.lookPitchMax);

    // --- speed & stamina ---
    const wantBoost = C.boost && (State.stamina > 5 || State.surge > 0);
    this.boosting = wantBoost;
    if (wantBoost && State.surge <= 0) {
      State.stamina = Math.max(0, State.stamina - FLIGHT.boostDrain * dt);
      this.stamDelay = FLIGHT.boostRegenDelay;
    } else {
      this.stamDelay = Math.max(0, (this.stamDelay || 0) - dt);
      if (this.stamDelay <= 0) State.stamina = Math.min(State.maxStamina, State.stamina + FLIGHT.stamRegen * dt);
    }
    let targetSpeed = FLIGHT.base + (wantBoost ? FLIGHT.boostAdd : 0) - Math.sin(p.pitch) * 22;
    if (State.surge > 0) targetSpeed *= 1.25;
    p.speed = damp(p.speed, clamp(targetSpeed, FLIGHT.min, FLIGHT.max), 1.2, dt);

    this.forward(F);
    p.vel.copy(F).multiplyScalar(p.speed);
    p.pos.addScaledVector(p.vel, dt);
    const prevYaw = this.prevYaw ?? p.yaw;
    const yawRate = wrapAngle(p.yaw - prevYaw) / Math.max(dt, 0.001);
    this.prevYaw = p.yaw;
    p.bank = damp(p.bank, clamp(-yawRate / FLIGHT.turn, -1, 1) * FLIGHT.bankMax, 6, dt);
    this.right.set(-Math.cos(p.yaw), 0, Math.sin(p.yaw));

    // --- collisions ---
    const h = heightAt(p.pos.x, p.pos.z);
    const floor = Math.max(h, WORLD.waterY - 2) + 2.4;
    if (p.pos.y < floor) {
      const overWater = h < WORLD.waterY;
      if (overWater && p.pos.y < WORLD.waterY + 1.6) {
        p.pos.y = WORLD.waterY + 1.6;
        p.pitch = Math.max(p.pitch, 0.3);
        p.speed *= 0.85;
        this.fx.splash(V1.set(p.pos.x, WORLD.waterY, p.pos.z));
        Sound.splash();
      } else {
        p.pos.y = floor;
        p.pitch = Math.max(p.pitch, 0.15);
        if (p.speed > 60 && this.grazeCd <= 0) {
          this.grazeCd = 0.6;
          this.damage(6, p.pos);
          this.fx.sparks(p.pos, 10, 0x8a7a5a, 12, 1.2, 0.4);
        }
      }
    }
    if (p.pos.y > WORLD.ceiling) { p.pos.y = WORLD.ceiling; p.pitch = Math.min(p.pitch, 0); }
    for (const c of this.world.colliders) {
      V1.copy(p.pos).sub(c.pos);
      const d = V1.length(), min = c.r + 5;
      if (d < min && d > 0.01) p.pos.copy(c.pos).addScaledVector(V1.divideScalar(d), min);
    }
    const r = Math.hypot(p.pos.x, p.pos.z);
    if (r > WORLD.bounds) {
      const toCenter = Math.atan2(-p.pos.x, -p.pos.z);
      p.yaw = angleDamp(p.yaw, toCenter, 1.6, dt);
      this.boundsWarnT -= dt;
      if (this.boundsWarnT <= 0) {
        this.boundsWarnT = 6;
        Bus.emit('toast', { text: 'The sacred skies end here — turn back', cls: 'warn' });
      }
    }

    for (const t of this.world.spiritTrees) {
      if (t.dimT > 0) continue;
      if (p.pos.distanceTo(t.pos) < 70) {
        State.hp = Math.min(State.maxHp, State.hp + 6 * dt);
        State.stamina = Math.min(State.maxStamina, State.stamina + 10 * dt);
        if (this.healToastT <= 0 && State.hp < State.maxHp - 1) {
          this.healToastT = 12;
          Sound.heal();
          Bus.emit('toast', { text: `${t.name} mends you`, cls: 'success' });
        }
      }
    }

    // --- combat ---
    this.acquireTarget();
    if (C.fire && this.cd <= 0) this.fire();

    this.dragon.group.position.copy(p.pos);
    V1.copy(p.pos).add(F);
    this.dragon.group.lookAt(V1);
    this.dragon.group.rotateZ(p.bank);
    this.dragon.update(dt, {
      speed: p.speed, boost: wantBoost, bank: p.bank, pitch: p.pitch,
      surge: State.surge > 0, night: this.world.sky.atmos.night, dead: false
    });
    let aimYaw = 0, aimPitch = 0;
    if (this.target) {
      V2.copy(this.target.pos).sub(p.pos).normalize();
      aimYaw = wrapAngle(Math.atan2(V2.x, V2.z) - p.yaw);
      aimPitch = Math.asin(clamp(V2.y, -1, 1)) - p.pitch;
    }
    this.rider.update(dt, aimYaw, aimPitch, p.bank, this.world.sky.atmos.night, this.aiming || !!this.target);

    if (State.surge > 0 && Math.random() < 0.7) {
      this.fx.sparks(this.dragon.wingtips[0], 1, 0xffc23d, 2, 1.6, 0.5);
      this.fx.sparks(this.dragon.wingtips[1], 1, 0xffc23d, 2, 1.6, 0.5);
    }

    this.enemies.update(dt, p, this.world.sky.atmos.night, this.invuln > 0);
    this.arrows.update(dt, this.enemies.list, (e, a, pt) => this.onArrowHit(e, a, pt));

    // --- director ---
    if (State.objective) {
      const o = State.objective;
      o.t += dt;
      if (o.type === 'defend' && o.tree) {
        let drain = 0;
        for (const e of this.enemies.list) {
          if (e.event && !e.dead && !e.retreat && e.pos.distanceTo(o.tree.pos) < 220) drain += 2.2;
        }
        o.treeHp = Math.max(0, o.treeHp - Math.min(drain, 6.6) * dt);
        o.tree.hp = o.treeHp;
        if (o.treeHp <= 0) this.completeObjective(false);
      }
      this.beacon.material.opacity = 0.09 + Math.sin(this.playT * 2.5) * 0.04;
    } else {
      this.calmT -= dt;
      if (this.calmT <= 0 && this.enemies.count(null, true) === 0) this.startEvent();
      if (this.enemies.count('wasp') < 2 && Math.random() < dt * 0.05) {
        const a = Math.random() * TAU;
        this.enemies.spawn('wasp', p.pos.x + Math.cos(a) * 600, p.pos.z + Math.sin(a) * 600);
      }
    }

    this.updateTrial(dt);
    this.updateRings();
    this.updateCamera(dt);
    document.body.classList.toggle('low-hp', State.hp < State.maxHp * 0.3);
  }

  updateTrial(dt) {
    const T = State.trial;
    const p = this.player.pos;
    if (!T.active) {
      if (p.distanceTo(this.rings[0].pos) < 10.5) {
        T.active = true; T.idx = 1; T.t = 0; T.idle = 0;
        Sound.ring(0);
        this.fx.pickup(this.rings[0].pos, 0x8f5bff);
        Bus.emit('trial', { state: 'start' });
        Bus.emit('toast', { text: 'Sky Trial begun — chase the violet rings down the river', cls: 'info' });
      }
      return;
    }
    T.t += dt; T.idle += dt;
    if (T.idle > 30) {
      T.active = false;
      Bus.emit('trial', { state: 'reset' });
      Bus.emit('toast', { text: 'The trial faded — re-enter the first ring to retry', cls: 'warn' });
      return;
    }
    const ring = this.rings[T.idx];
    if (p.distanceTo(ring.pos) < 10.5) {
      T.idle = 0;
      Sound.ring(T.idx);
      this.fx.pickup(ring.pos, 0x8f5bff);
      State.score += SCORE.ring;
      Bus.emit('popup', { pos: ring.pos.clone(), text: `+${SCORE.ring}`, cls: '' });
      T.idx++;
      if (T.idx >= RING_COUNT) {
        T.active = false;
        const bonus = SCORE.trial + Math.max(0, Math.round((140 - T.t) * 10));
        State.score += bonus;
        addXP(XP.trial);
        const isBest = State.bestTrial === 0 || T.t < State.bestTrial;
        if (isBest) State.bestTrial = T.t;
        Sound.victory();
        Bus.emit('trial', { state: 'done', t: T.t, best: State.bestTrial, isBest });
        Bus.emit('banner', { title: isBest ? 'NEW TRIAL RECORD' : 'SKY TRIAL COMPLETE', sub: `${fmtTime(T.t)} · +${bonus} spirit score` });
        saveGame();
      } else Bus.emit('trial', { state: 'progress', idx: T.idx, t: T.t });
    }
  }

  updateRings() {
    const T = State.trial;
    const t = this.playT;
    for (let i = 0; i < RING_COUNT; i++) {
      const r = this.rings[i];
      const d = this.ringDummy;
      d.position.copy(r.pos);
      d.rotation.set(0, Math.atan2(riverX(r.pos.z + 12) - riverX(r.pos.z - 12), 24), t * 0.3 + r.phase);
      let sc = 1, col = RING_IDLE;
      if (T.active) {
        if (i < T.idx) col = RING_DONE;
        else if (i === T.idx) { col = RING_NEXT; sc = 1 + Math.sin(t * 5) * 0.08; }
      } else if (i === 0) { col = RING_NEXT; sc = 1 + Math.sin(t * 3) * 0.05; }
      d.scale.setScalar(sc);
      d.updateMatrix();
      this.ringMesh.setMatrixAt(i, d.matrix);
      this.ringMesh.setColorAt(i, col);
    }
    this.ringMesh.instanceMatrix.needsUpdate = true;
    this.ringMesh.instanceColor.needsUpdate = true;
  }

  updateCamera(dt) {
    const p = this.player, S = State.settings;
    const mode = this.camModes[this.camMode];
    const dist = mode.d * S.camDist * (this.aiming ? 0.72 : 1);
    this.camForward(FC);
    V1.copy(p.pos).addScaledVector(FC, -dist).addScaledVector(UP, mode.h);
    const camH = heightAt(V1.x, V1.z) + 2;
    if (V1.y < camH) V1.y = camH;
    this.camPos.x = damp(this.camPos.x, V1.x, 6, dt);
    this.camPos.y = damp(this.camPos.y, V1.y, 6, dt);
    this.camPos.z = damp(this.camPos.z, V1.z, 6, dt);
    this.camera.position.copy(this.camPos);
    V2.copy(p.pos).addScaledVector(FC, 26).addScaledVector(UP, 2);
    this.camLook.x = damp(this.camLook.x, V2.x, 8, dt);
    this.camLook.y = damp(this.camLook.y, V2.y, 8, dt);
    this.camLook.z = damp(this.camLook.z, V2.z, 8, dt);
    this.camera.lookAt(this.camLook);
    this.camera.rotation.z += p.bank * 0.12;
    if (this.shake > 0 && S.shake) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake * 1.4;
      this.camera.position.y += (Math.random() - 0.5) * this.shake * 1.4;
      this.camera.rotation.z += (Math.random() - 0.5) * this.shake * 0.04;
    }
    this.shake = Math.max(0, this.shake - dt * 1.8);
    const speedNorm = clamp((p.speed - 20) / 100, 0, 1);
    const targetFov = this.aiming ? 48 : 62 + speedNorm * 14 + (this.camMode === 2 ? 6 : 0);
    this.fov = damp(this.fov, targetFov, 5, dt);
    this.camera.fov = this.fov;
    this.camera.updateProjectionMatrix();
    this.camera.getWorldQuaternion(CAMQ);
  }

  updateDying(dt) {
    const p = this.player;
    this.dyingT -= dt;
    p.pitch = damp(p.pitch, -0.8, 1.5, dt);
    p.speed = damp(p.speed, 20, 1, dt);
    this.forward(F);
    p.pos.addScaledVector(F, p.speed * dt * 0.4);
    const h = heightAt(p.pos.x, p.pos.z) + 1.5;
    if (p.pos.y > h) p.pos.y = Math.max(h, p.pos.y - 30 * dt);
    this.dragon.group.position.copy(p.pos);
    V1.copy(p.pos).add(F);
    this.dragon.group.lookAt(V1);
    this.dragon.group.rotateZ(p.bank + (2.4 - this.dyingT) * 2);
    this.dragon.update(dt, { speed: p.speed, dead: true, night: this.world.sky.atmos.night });
    this.rider.update(dt, 0, 0, 0, this.world.sky.atmos.night, false);
    if (Math.random() < 0.5) this.fx.smokeTrail(p.pos);
    this.enemies.update(dt, p, this.world.sky.atmos.night, true);
    V1.copy(p.pos).addScaledVector(F, -30).addScaledVector(UP, 12);
    this.camPos.lerp(V1, 1 - Math.exp(-2 * dt));
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(p.pos);
    this.camera.getWorldQuaternion(CAMQ);
    if (this.dyingT <= 0) {
      setMode('dead');
      Bus.emit('ui-death');
    }
  }

  updateMenu(dt) {
    const p = this.player;
    this.menuAngle += dt * 0.03;
    const wx = Math.sin(this.menuAngle) * 1600, wz = Math.cos(this.menuAngle) * 1600;
    const targetAlt = 230 + Math.sin(this.menuAngle * 2.3) * 40;
    const desiredYaw = Math.atan2(wx - p.pos.x, wz - p.pos.z);
    p.yaw = angleDamp(p.yaw, desiredYaw, 1.1, dt);
    p.pitch = damp(p.pitch, clamp((targetAlt - p.pos.y) * 0.004, -0.25, 0.25), 1.5, dt);
    p.speed = damp(p.speed, 42, 1, dt);
    this.forward(F);
    p.vel.copy(F).multiplyScalar(p.speed);
    p.pos.addScaledVector(p.vel, dt);
    const h = heightAt(p.pos.x, p.pos.z);
    if (p.pos.y < h + 34) p.pos.y = h + 34;
    for (const c of this.world.colliders) {
      V1.copy(p.pos).sub(c.pos);
      const d = V1.length(), min = c.r + 14;
      if (d < min && d > 0.01) p.pos.copy(c.pos).addScaledVector(V1.divideScalar(d), min);
    }
    p.bank = damp(p.bank, clamp(wrapAngle(desiredYaw - p.yaw) * 2, -0.6, 0.6), 3, dt);
    this.dragon.group.position.copy(p.pos);
    V1.copy(p.pos).add(F);
    this.dragon.group.lookAt(V1);
    this.dragon.group.rotateZ(p.bank);
    this.dragon.update(dt, { speed: p.speed, bank: p.bank, pitch: p.pitch, night: this.world.sky.atmos.night });
    this.rider.update(dt, 0, 0, p.bank, this.world.sky.atmos.night, false);
    const side = Math.sin(this.menuAngle * 1.7) * 0.9;
    V1.copy(p.pos).addScaledVector(F, -26);
    V2.set(-Math.cos(p.yaw), 0, Math.sin(p.yaw));
    V1.addScaledVector(V2, side * 16).addScaledVector(UP, 10);
    const camH = heightAt(V1.x, V1.z) + 3;
    if (V1.y < camH) V1.y = camH;
    this.camPos.lerp(V1, 1 - Math.exp(-2.5 * dt));
    this.camera.position.copy(this.camPos);
    V2.copy(p.pos).addScaledVector(F, 12);
    this.camLook.lerp(V2, 1 - Math.exp(-3 * dt));
    this.camera.lookAt(this.camLook);
    this.camera.fov = damp(this.camera.fov, 58, 2, dt);
    this.camera.updateProjectionMatrix();
    this.camera.getWorldQuaternion(CAMQ);
    this.updateRings();
  }

  updatePaused(dt) {
    this.camera.position.y += Math.sin(performance.now() * 0.0006) * 0.003;
    this.camera.getWorldQuaternion(CAMQ);
  }

  updateDeath(dt) {
    const p = this.player;
    this.menuAngle += dt * 0.1;
    V1.set(p.pos.x + Math.sin(this.menuAngle) * 32, p.pos.y + 14, p.pos.z + Math.cos(this.menuAngle) * 32);
    this.camPos.lerp(V1, 1 - Math.exp(-1.5 * dt));
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(p.pos);
    this.camera.getWorldQuaternion(CAMQ);
    this.dragon.update(dt, { speed: 0, dead: true, night: this.world.sky.atmos.night });
  }
}
