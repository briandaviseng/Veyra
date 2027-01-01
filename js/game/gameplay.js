import * as THREE from 'three';
import { WORLD, STRETCH, SITES, FLIGHT, ARROWS, DIFF, SCORE, XP, riverX, RING_COUNT, SPAWN } from '../config.js';
import { RING_PATH } from '../world/kinglor.js';
import { State, Bus, addXP, setMode, saveGame, markSave, surgeDur } from '../state.js';
import { heightAt } from '../world/terrain.js';
import { tableFloor, collideTables } from '../world/plateau.js';
import { collideMass } from '../world/range.js';
import { Sound } from '../audio.js';
import { clamp, damp, angleDamp, wrapAngle, fmtTime, smoothstep, TAU } from '../utils/math.js';

const F = new THREE.Vector3(), FC = new THREE.Vector3(), V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const CAMQ = new THREE.Quaternion();
const RING_IDLE = new THREE.Color(0.15, 0.7, 0.85);
const RING_NEXT = new THREE.Color(1.6, 1.1, 0.3);
const RING_DONE = new THREE.Color(0.3, 1.4, 0.6);
const STREAKS = 26;
const PAD = 4.5;

// Horizontal radius of an island at a given world height — matches the mesh.
function islandRadius(c, py) {
  const dy = py - c.y;
  if (dy >= -0.05 * c.r) return c.r * 0.97;
  const orig = -dy / 2.1;
  if (orig >= c.r) return 0;
  return Math.sqrt(c.r * c.r - orig * orig) * Math.max(0.06, 1 - 0.85 * orig / c.r);
}

const SPH = new THREE.Vector3();
export class Gameplay {
  constructor(deps) {
    Object.assign(this, deps);
    this.player = {
      pos: new THREE.Vector3(SPAWN.x, SPAWN.y, SPAWN.z), yaw: SPAWN.yaw, pitch: 0, speed: FLIGHT.base,
      vel: new THREE.Vector3(), bank: 0, dead: false, landed: false,
      camQuat: CAMQ,
      panTo: (p) => { V3.copy(p).sub(this.player.pos).normalize(); return clamp(V3.dot(this.right), -1, 1) * 0.7; }
    };
    this.right = new THREE.Vector3(-1, 0, 0);
    this.look = { yaw: 0, pitch: 0, idle: 9 };
    this.camPos = new THREE.Vector3(SPAWN.x, SPAWN.y + 4, SPAWN.z - 12);
    this.camLook = new THREE.Vector3();
    this.fov = 58;
    this.cd = 0; this.invuln = 0; this.grazeCd = 0; this.roarCd = 0;
    this.rollT = 0; this.rollDir = 1; this.rollCd = 0; this.flapAnim = 0;
    this.shake = 0; this.camMode = 0;
    // tighter chase: the Veyra fills the frame
    this.camModes = [{ d: 10.5, h: 3.2 }, { d: 17, h: 5.5 }, { d: 8.2, h: 2.2 }];
    this.target = null;
    this.playT = 0; this.calmT = 6; this.eventIdx = 0; this.lastSite = -1;
    this.hitStop = 0; this.dyingT = 0; this.boundsWarnT = 0; this.healToastT = 0;
    this.menuAngle = 0;
    this.aiming = false; this.braking = false;

    this.beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(4, 4, 560, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffc23d, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
    );
    this.beacon.visible = false;
    this.scene.add(this.beacon);

    this.streakGeo = new THREE.BufferGeometry();
    this.streakPos = new Float32Array(STREAKS * 6);
    this.streakGeo.setAttribute('position', new THREE.BufferAttribute(this.streakPos, 3));
    this.streakMat = new THREE.LineBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    this.streaks = new THREE.LineSegments(this.streakGeo, this.streakMat);
    this.streaks.frustumCulled = false;
    this.scene.add(this.streaks);
    this.streakSeed = [];
    for (let i = 0; i < STREAKS; i++) this.streakSeed.push({ a: Math.random() * TAU, r: 5 + Math.random() * 9, o: Math.random() * 30 });

    this.rings = [];
    const ringGeo = new THREE.TorusGeometry(11, 0.55, 10, 40);
    this.ringMesh = new THREE.InstancedMesh(ringGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(2, 2, 2) }), RING_COUNT);
    this.ringMesh.frustumCulled = false;
    this.scene.add(this.ringMesh);
    const dummy = new THREE.Object3D();
    const legs = RING_PATH.slice(1).map((b, i) => Math.hypot(b[0] - RING_PATH[i][0], b[1] - RING_PATH[i][1]));
    const total = legs.reduce((a, b) => a + b, 0);
    for (let i = 0; i < RING_COUNT; i++) {
      let s = i / (RING_COUNT - 1) * total, k = 0;
      while (k < legs.length - 1 && s > legs[k]) s -= legs[k++];
      const a = RING_PATH[k], b = RING_PATH[k + 1], f = s / legs[k];
      const x = a[0] + (b[0] - a[0]) * f, z = a[1] + (b[1] - a[1]) * f;
      const y = Math.max(WORLD.waterY, heightAt(x, z)) + 24 + (Math.sin(i * 0.9) * 0.5 + 0.5) * 26;
      const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
      const pos = new THREE.Vector3(x, y, z);
      this.freeOfRock(pos);
      this.rings.push({ pos, phase: i * 0.7, yaw });
      dummy.position.copy(pos);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      this.ringMesh.setMatrixAt(i, dummy.matrix);
      this.ringMesh.setColorAt(i, RING_IDLE);
    }
    this.ringMesh.instanceMatrix.needsUpdate = true;
    this.ringMesh.instanceColor.needsUpdate = true;
    this.ringDummy = dummy;
    // nothing to be collected may sit inside the scenery
    for (const s of this.world.flora.seeds.list) { this.freeOfRock(s.base); s.pos.copy(s.base); }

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
    Bus.on('act-roll', (dir) => this.tryRoll(dir || 1));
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

  backlight() {
    const a = this.world.sky.atmos;
    return clamp(F.dot(a.lightDir), 0, 1) * (1 - a.night) * 0.9;
  }

  // Solid trunks (tapered cylinders) and island silhouettes.
  // ease a ring or a seed out of anything solid it happens to have been set into
  freeOfRock(pos) {
    for (let i = 0; i < 120; i++) {
      const x = pos.x, y = pos.y, z = pos.z;
      this.resolveColliders(pos, false);
      pos.y = Math.max(pos.y, Math.max(heightAt(pos.x, pos.z), WORLD.waterY) + 6);
      if (Math.hypot(pos.x - x, pos.y - y, pos.z - z) < 0.01) break;
    }
  }

  resolveColliders(pos, isCamera) {
    const bx = pos.x, by = pos.y, bz = pos.z;
    this.world.canopy.collide(pos, isCamera ? 2 : PAD);
    collideTables(pos, isCamera ? 4 : PAD + 6, isCamera ? 1e9 : 4.5);
    for (const c of this.world.colliders) {
      if (c.kind === 'mass') {
        collideMass(c, pos, isCamera ? 2 : PAD, isCamera ? 1e9 : 4.5);
      } else if (c.kind === 'cyl') {
        if (pos.y < c.y0 - PAD || pos.y > c.y1 + PAD) continue;
        const t = clamp((pos.y - c.y0) / (c.y1 - c.y0), 0, 1);
        // the great spires narrow to a rounded crown, and so does their collider
        const crown = c.domed && t > 0.82 ? Math.sqrt(Math.max(0.015, 1 - ((t - 0.82) / 0.182) ** 2)) : 1;
        const rad = (c.rTop + (c.rBase - c.rTop) * Math.pow(1 - t, c.curve)) * crown + (isCamera ? 2 : PAD);
        const dx = pos.x - c.x, dz = pos.z - c.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < rad * rad) {
          const d = Math.sqrt(d2) || 0.0001;
          const most = isCamera ? 1e9 : 4.5, side = rad - d, up = c.y1 + PAD - pos.y;
          // coming down on the crown, ride up over it rather than being flung off the side
          if (up < side && up < 40) pos.y += Math.min(up + 0.01, most);
          else {
            const out = d + Math.min(side, most);
            pos.x = c.x + dx / d * out;
            pos.z = c.z + dz / d * out;
          }
        }
      } else if (c.kind === 'island') {
        if (pos.y > c.top + 2.4 || pos.y < c.y - c.r * 2.2) continue;
        const rad = islandRadius(c, pos.y) + (isCamera ? 2 : PAD);
        if (rad <= 0) continue;
        const dx = pos.x - c.x, dz = pos.z - c.z;
        const d2 = dx * dx + dz * dz;
        if (d2 >= rad * rad) continue;
        if (pos.y > c.top - 2.5) {
          pos.y = c.top + 2.4;
        } else {
          const d = Math.sqrt(d2) || 0.0001;
          pos.x = c.x + dx / d * rad;
          pos.z = c.z + dz / d * rad;
        }
      } else {
        // its own scratch vector: the camera passes V1 in as pos
        const min = c.r + (isCamera ? 2 : 5);
        if (Math.abs(pos.x - c.pos.x) > min || Math.abs(pos.z - c.pos.z) > min) continue;
        SPH.copy(pos).sub(c.pos);
        const d = SPH.length();
        if (d < min && d > 0.01) pos.copy(c.pos).addScaledVector(SPH.divideScalar(d), min);
      }
    }
    // however many solids overlap, the flier is eased out of them, never thrown
    if (isCamera) return;
    const moved = Math.hypot(pos.x - bx, pos.y - by, pos.z - bz);
    if (moved > 6) { const k = 6 / moved; pos.x = bx + (pos.x - bx) * k; pos.y = by + (pos.y - by) * k; pos.z = bz + (pos.z - bz) * k; }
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

  tryRoll(dir) {
    if (State.mode !== 'playing' || this.player.landed || this.rollCd > 0) return;
    this.rollT = FLIGHT.rollTime; this.rollDir = dir; this.rollCd = FLIGHT.rollCd;
    this.invuln = Math.max(this.invuln, 0.6);
    Sound.nearMiss(dir * 0.5);
    this.fx.sparks(this.player.pos, 6, 0x9fe8ff, 10, 1.2, 0.35);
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
    this.player.dead = false; this.player.landed = false; this.dyingT = 0;
    this.look.yaw = 0; this.look.pitch = 0; this.look.idle = 9;
    this.rollT = 0; this.rollCd = 0;
    this.playT = 0; this.calmT = 6; this.eventIdx = 0; this.lastSite = -1;
    this.enemies.clearAll(); this.arrows.clear();
    this.invuln = 2;
    this.world.seedsActive = true;
    document.body.classList.remove('surging', 'low-hp', 'braking');
    setMode('playing');
    this.controls.setEnabled(true);
    this.controls.requestLock();
    this.hud.renderSlots();
    Bus.emit('toast', { text: 'Dive and flap for speed · LB / Z brakes to a perch · Back opens the map.', cls: 'success' });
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
    document.body.classList.remove('surging', 'low-hp', 'braking');
    this.player.dead = false; this.player.landed = false;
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
    this.player.pitch = 0; this.player.speed = FLIGHT.base; this.player.bank = 0;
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
    } else {
      // the map is wide: choose among the three closest, never the same one twice
      const list = type === 'raze' ? SITES.bases : SITES.trees, p = this.player.pos;
      const near = list.map((q, i) => ({ i, d: Math.hypot(q.x - p.x, q.z - p.z) }))
        .filter(o => o.i !== this.lastSite).sort((m, n) => m.d - n.d).slice(0, 3);
      idx = near[(Math.random() * near.length) | 0].i;
      site = list[idx];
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
    this.rollCd = Math.max(0, this.rollCd - dt);
    this.flapAnim = Math.max(0, this.flapAnim - dt);
    this.healToastT = Math.max(0, this.healToastT - dt);
    if (State.comboT > 0) { State.comboT -= dt; if (State.comboT <= 0) State.combo = 0; }
    if (State.surge > 0) {
      State.surge -= dt;
      if (State.surge <= 0) document.body.classList.remove('surging');
    }
    State.stamina = Math.min(State.maxStamina, State.stamina + FLIGHT.stamRegen * dt);

    const h = heightAt(p.pos.x, p.pos.z);
    // solid footing: the ground, or the back of a floating mountain
    const floor = Math.max(h, WORLD.waterY - 2, this.world.range.floorAt(p.pos), tableFloor(p.pos.x, p.pos.y, p.pos.z)) + 2.4;

    const sens = S.sens;
    const { mx, my } = C.consumeMouse();
    const inv = S.invertY ? -1 : 1;
    this.aiming = C.aim;
    this.braking = !!C.brake && !p.landed;
    document.body.classList.toggle('aiming', this.aiming);
    document.body.classList.toggle('braking', this.braking);

    if (S.mouseFlight && C.locked) {
      if (this.aiming) {
        this.look.yaw -= mx * 0.0021 * sens * 0.6;
        this.look.pitch -= my * 0.0017 * sens * 0.6;
        this.look.idle = 0;
      } else {
        p.yaw -= mx * 0.0021 * sens;
        p.pitch -= my * 0.0017 * sens * inv;
      }
    }
    const steerMul = p.landed ? 0.4 : (this.aiming ? 0.6 : 1);
    p.yaw -= C.steerX * FLIGHT.turn * dt * steerMul;
    if (!p.landed) p.pitch += C.steerY * FLIGHT.pitchRate * dt * inv;
    const noInput = Math.abs(C.steerY) < 0.05 && Math.abs(my) < 1;
    if (noInput && !p.landed) p.pitch = damp(p.pitch, 0, 0.5, dt);
    p.pitch = clamp(p.pitch, -FLIGHT.pitchMax, FLIGHT.pitchMax);
    p.yaw = wrapAngle(p.yaw);

    const L = this.look;
    const lookMul = this.aiming ? 0.55 : 1;
    if (Math.abs(C.lookX) > 0.01 || Math.abs(C.lookY) > 0.01) {
      L.yaw -= C.lookX * FLIGHT.lookRate * dt * sens * lookMul;
      L.pitch -= C.lookY * FLIGHT.lookPitchRate * dt * sens * lookMul;
      L.idle = 0;
    }
    const tl = C.consumeLook();
    if (tl.dx || tl.dy) {
      L.yaw -= tl.dx * 0.0052 * sens;
      L.pitch -= tl.dy * 0.0042 * sens;
      L.idle = 0;
    }
    if (this.aiming || C.fire) L.idle = 0; else L.idle += dt;
    if (L.idle > FLIGHT.lookRecenter) {
      L.yaw = damp(L.yaw, 0, 2.2, dt);
      L.pitch = damp(L.pitch, 0, 2.2, dt);
    }
    L.yaw = clamp(L.yaw, -FLIGHT.lookYawMax, FLIGHT.lookYawMax);
    L.pitch = clamp(L.pitch, -FLIGHT.lookPitchMax, FLIGHT.lookPitchMax);

    const diveF = clamp(-Math.sin(p.pitch), 0, 1);

    // Flap burst / perch / launch — flapping in a dive is worth more.
    const flap = C.consumeFlap();
    if (flap) {
      if (p.landed) {
        p.landed = false; p.speed = 12; p.pos.y += 2.5; p.pitch = 0.25;
        this.flapAnim = 0.5; this.invuln = Math.max(this.invuln, 0.5);
        Sound.flap(1.3);
      } else if (p.speed < FLIGHT.perchSpeed && (p.pos.y - floor) < FLIGHT.perchAlt) {
        p.landed = true; p.speed = 0; p.pitch = 0; p.pos.y = floor;
        Sound.flap(0.7);
        Bus.emit('toast', { text: 'Perched. Flap again (or pull up) to launch.', cls: 'info' });
      } else if (State.stamina >= FLIGHT.flapCost || State.surge > 0) {
        if (State.surge <= 0) State.stamina -= FLIGHT.flapCost;
        p.speed = Math.min(FLIGHT.max, p.speed + FLIGHT.flapImpulse * (1 + diveF * FLIGHT.flapDiveBonus));
        this.flapAnim = 0.45;
        Sound.flap(1.2 + diveF * 0.4);
        this.fx.sparks(this.dragon.wingtips[0], 2, 0x9fe8ff, 4, 1, 0.3);
        this.fx.sparks(this.dragon.wingtips[1], 2, 0x9fe8ff, 4, 1, 0.3);
      }
    }
    if (p.landed && p.pitch > 0.35) { p.landed = false; p.speed = 11; p.pos.y += 2; this.flapAnim = 0.5; Sound.flap(1.2); }

    // Energy flight: gravity along the path, light drag, dedicated brake.
    if (p.landed) {
      p.speed = 0;
      p.pos.y = damp(p.pos.y, floor, 8, dt);
    } else {
      p.speed += -Math.sin(p.pitch) * FLIGHT.diveGrav * dt;
      const cruise = this.braking ? FLIGHT.brakeSpeed : FLIGHT.base * (State.surge > 0 ? 1.25 : 1);
      const drag = this.braking ? FLIGHT.brakeDrag : FLIGHT.drag * (1 - 0.55 * diveF);
      p.speed = damp(p.speed, cruise, drag, dt);
      // climbing is done on working wings, so it never stalls to a crawl
      if (!this.braking && p.pitch > 0.08) p.speed = Math.max(p.speed, FLIGHT.climbSpeed * smoothstep(0.08, 0.45, p.pitch));
      p.speed = clamp(p.speed, FLIGHT.min, FLIGHT.max);
      if (this.braking && p.speed < 6 && (p.pos.y - floor) < FLIGHT.perchAlt) {
        p.landed = true; p.speed = 0; p.pitch = 0; p.pos.y = floor;
        Sound.flap(0.7);
        Bus.emit('toast', { text: 'Perched. Flap again (or pull up) to launch.', cls: 'info' });
      }
    }

    this.forward(F);
    p.vel.copy(F).multiplyScalar(p.speed);
    if (!p.landed) p.pos.addScaledVector(p.vel, dt);

    let rollSpin = 0;
    if (this.rollT > 0) {
      this.rollT = Math.max(0, this.rollT - dt);
      const t = 1 - this.rollT / FLIGHT.rollTime;
      rollSpin = this.rollDir * (t * t * (3 - 2 * t)) * TAU;
      if (!p.landed) p.pos.addScaledVector(this.right, this.rollDir * 16 * dt);
    }

    const prevYaw = this.prevYaw ?? p.yaw;
    const yawRate = wrapAngle(p.yaw - prevYaw) / Math.max(dt, 0.001);
    this.prevYaw = p.yaw;
    p.bank = damp(p.bank, clamp(-yawRate / FLIGHT.turn, -1, 1) * FLIGHT.bankMax, 6, dt);
    this.right.set(-Math.cos(p.yaw), 0, Math.sin(p.yaw));

    if (!p.landed && p.pos.y < floor) {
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
        if (p.speed > 36 && this.grazeCd <= 0) {
          this.grazeCd = 0.6;
          this.damage(6, p.pos);
          this.fx.sparks(p.pos, 10, 0x8a7a5a, 12, 1.2, 0.4);
        }
      }
    }
    if (p.pos.y > WORLD.ceiling) { p.pos.y = WORLD.ceiling; p.pitch = Math.min(p.pitch, 0); }
    this.resolveColliders(p.pos, false);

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

    // Aylora mends anywhere in its column — canopy height included.
    for (const t of this.world.spiritTrees) {
      if (t.dimT > 0) continue;
      if (Math.hypot(p.pos.x - t.pos.x, p.pos.z - t.pos.z) < 70) {
        State.hp = Math.min(State.maxHp, State.hp + 6 * dt);
        State.stamina = Math.min(State.maxStamina, State.stamina + 10 * dt);
        if (this.healToastT <= 0 && State.hp < State.maxHp - 1) {
          this.healToastT = 12;
          Sound.heal();
          Bus.emit('toast', { text: `${t.name} mends you`, cls: 'success' });
        }
      }
    }

    this.acquireTarget();
    if (C.fire && this.cd <= 0 && !p.landed) this.fire();

    const dive = diveF * clamp((p.speed - 26) / 32, 0, 1);
    this.dragon.group.position.copy(p.pos);
    V1.copy(p.pos).add(F);
    this.dragon.group.lookAt(V1);
    this.dragon.group.rotateZ(p.bank + rollSpin);
    this.dragon.update(dt, {
      speed: p.speed, boost: this.flapAnim > 0, bank: p.bank, pitch: p.pitch,
      surge: State.surge > 0, night: this.world.sky.atmos.night, dead: false,
      dive, perch: p.landed ? 1 : (this.braking ? 0.35 : 0), backlight: this.backlight(),
      // height of the saddle point over whatever is underfoot, so a landing can crouch onto it
      clearance: p.pos.y - Math.max(heightAt(p.pos.x, p.pos.z), this.world.range.floorAt(p.pos), tableFloor(p.pos.x, p.pos.y, p.pos.z), WORLD.waterY)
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

    const streakA = clamp((p.speed - 32) / 30, 0, 0.5);
    this.streakMat.opacity = streakA;
    this.streaks.visible = streakA > 0.02;
    if (this.streaks.visible) {
      const len = 6 + p.speed * 0.14;
      for (let i = 0; i < STREAKS; i++) {
        const s = this.streakSeed[i];
        const a = s.a + this.playT * 0.4;
        V1.set(Math.cos(a) * s.r, Math.sin(a) * s.r * 0.7, 0);
        V2.copy(p.pos).addScaledVector(F, 12 + ((s.o + this.playT * p.speed) % 30));
        V3.copy(this.right).multiplyScalar(V1.x).addScaledVector(UP, V1.y);
        V2.add(V3);
        const k = i * 6;
        this.streakPos[k] = V2.x; this.streakPos[k + 1] = V2.y; this.streakPos[k + 2] = V2.z;
        V2.addScaledVector(F, -len);
        this.streakPos[k + 3] = V2.x; this.streakPos[k + 4] = V2.y; this.streakPos[k + 5] = V2.z;
      }
      this.streakGeo.attributes.position.needsUpdate = true;
    }

    this.enemies.update(dt, p, this.world.sky.atmos.night, this.invuln > 0);
    this.arrows.update(dt, this.enemies.list, (e, a, pt) => this.onArrowHit(e, a, pt));

    if (State.objective) {
      const o = State.objective;
      o.t += dt;
      if (o.type === 'defend' && o.tree) {
        let drain = 0;
        for (const e of this.enemies.list) {
          if (e.event && !e.dead && !e.retreat && Math.hypot(e.pos.x - o.tree.pos.x, e.pos.z - o.tree.pos.z) < 220) drain += 2.2;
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
    this.updateCamera(dt, rollSpin);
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
        Bus.emit('toast', { text: 'Sky Trial begun — chase the violet rings up through the gorge', cls: 'info' });
      }
      return;
    }
    T.t += dt; T.idle += dt;
    if (T.idle > 70) {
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
        const bonus = SCORE.trial + Math.max(0, Math.round((600 * STRETCH - T.t) * 3));      // the course is longer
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
      d.rotation.set(0, r.yaw, t * 0.3 + r.phase);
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

  updateCamera(dt, rollSpin = 0) {
    const p = this.player, S = State.settings;
    const mode = this.camModes[this.camMode];
    const dist = mode.d * S.camDist * (this.aiming ? 0.78 : 1);
    this.camForward(FC);
    V1.copy(p.pos).addScaledVector(FC, -dist).addScaledVector(UP, mode.h);
    const camH = heightAt(V1.x, V1.z) + 1.8;
    if (V1.y < camH) V1.y = camH;
    this.resolveColliders(V1, true);
    this.camPos.x = damp(this.camPos.x, V1.x, 7, dt);
    this.camPos.y = damp(this.camPos.y, V1.y, 7, dt);
    this.camPos.z = damp(this.camPos.z, V1.z, 7, dt);
    this.camera.position.copy(this.camPos);
    V2.copy(p.pos).addScaledVector(FC, 16).addScaledVector(UP, p.landed ? -1.6 : 1.4);
    this.camLook.x = damp(this.camLook.x, V2.x, 9, dt);
    this.camLook.y = damp(this.camLook.y, V2.y, 9, dt);
    this.camLook.z = damp(this.camLook.z, V2.z, 9, dt);
    this.camera.lookAt(this.camLook);
    this.camera.rotation.z += p.bank * 0.14 + rollSpin * 0.25;
    if (this.shake > 0 && S.shake) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake * 1.4;
      this.camera.position.y += (Math.random() - 0.5) * this.shake * 1.4;
      this.camera.rotation.z += (Math.random() - 0.5) * this.shake * 0.04;
    }
    this.shake = Math.max(0, this.shake - dt * 1.8);
    const speedNorm = clamp((p.speed - 9) / 55, 0, 1);
    const targetFov = this.aiming ? 42 : 58 + speedNorm * 16 + (this.camMode === 2 ? 5 : 0);
    this.fov = damp(this.fov, targetFov, 5, dt);
    this.camera.fov = this.fov;
    this.camera.updateProjectionMatrix();
    this.camera.getWorldQuaternion(CAMQ);
  }

  updateDying(dt) {
    const p = this.player;
    this.dyingT -= dt;
    p.pitch = damp(p.pitch, -0.8, 1.5, dt);
    p.speed = damp(p.speed, 12, 1, dt);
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
    V1.copy(p.pos).addScaledVector(F, -24).addScaledVector(UP, 9);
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
    p.landed = false;
    this.menuAngle += dt * 0.03;
    const wx = SPAWN.x + Math.sin(this.menuAngle) * 700, wz = SPAWN.z + Math.cos(this.menuAngle) * 700;
    const targetAlt = 150 + Math.sin(this.menuAngle * 2.3) * 55;
    const desiredYaw = Math.atan2(wx - p.pos.x, wz - p.pos.z);
    p.yaw = angleDamp(p.yaw, desiredYaw, 1.1, dt);
    p.pitch = damp(p.pitch, clamp((targetAlt - p.pos.y) * 0.004, -0.25, 0.25), 1.5, dt);
    p.speed = damp(p.speed, 16, 1, dt);
    this.forward(F);
    p.vel.copy(F).multiplyScalar(p.speed);
    p.pos.addScaledVector(p.vel, dt);
    const h = heightAt(p.pos.x, p.pos.z);
    if (p.pos.y < h + 34) p.pos.y = h + 34;
    this.resolveColliders(p.pos, false);
    p.bank = damp(p.bank, clamp(wrapAngle(desiredYaw - p.yaw) * 2, -0.6, 0.6), 3, dt);
    this.dragon.group.position.copy(p.pos);
    V1.copy(p.pos).add(F);
    this.dragon.group.lookAt(V1);
    this.dragon.group.rotateZ(p.bank);
    this.dragon.update(dt, { speed: p.speed, bank: p.bank, pitch: p.pitch, night: this.world.sky.atmos.night, backlight: this.backlight() });
    this.rider.update(dt, 0, 0, p.bank, this.world.sky.atmos.night, false);
    const side = Math.sin(this.menuAngle * 1.7) * 0.9;
    V1.copy(p.pos).addScaledVector(F, -18);
    V2.set(-Math.cos(p.yaw), 0, Math.sin(p.yaw));
    V1.addScaledVector(V2, side * 11).addScaledVector(UP, 6.5);
    const camH = heightAt(V1.x, V1.z) + 3;
    if (V1.y < camH) V1.y = camH;
    this.resolveColliders(V1, true);
    this.camPos.lerp(V1, 1 - Math.exp(-2.5 * dt));
    this.camera.position.copy(this.camPos);
    V2.copy(p.pos).addScaledVector(F, 9);
    this.camLook.lerp(V2, 1 - Math.exp(-3 * dt));
    this.camera.lookAt(this.camLook);
    this.camera.fov = damp(this.camera.fov, 54, 2, dt);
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
    V1.set(p.pos.x + Math.sin(this.menuAngle) * 26, p.pos.y + 11, p.pos.z + Math.cos(this.menuAngle) * 26);
    this.camPos.lerp(V1, 1 - Math.exp(-1.5 * dt));
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(p.pos);
    this.camera.getWorldQuaternion(CAMQ);
    this.dragon.update(dt, { speed: 0, dead: true, night: this.world.sky.atmos.night });
  }
}
