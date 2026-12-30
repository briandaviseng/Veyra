// A short-lived trail of the rider's passage. Water and foliage read the same
// uniform block, so the world lights up behind you at night.
import * as THREE from 'three';
import { PASS3_TUNE } from '../config.js';

export const WAKE_N = 6;
const LIFE = 1.7;

export const Wake = {
  uWake: { value: Array.from({ length: WAKE_N }, () => new THREE.Vector4(0, -9999, 0, 0)) },
  uWakeNight: { value: 0 },
  trail: [],
  acc: 0,
  last: new THREE.Vector3(),
  speed: 0,

  update(dt, pos, night) {
    const d = this.last.distanceTo(pos);
    this.speed = dt > 0 ? d / dt : 0;
    this.last.copy(pos);
    this.uWakeNight.value = night * PASS3_TUNE.wake;

    this.acc += dt;
    if (this.acc > 0.13) {
      this.acc = 0;
      this.trail.unshift({ x: pos.x, y: pos.y, z: pos.z, age: 0 });
      if (this.trail.length > WAKE_N) this.trail.length = WAKE_N;
    }
    const boost = Math.min(1, 0.35 + this.speed / 34);
    for (let i = 0; i < WAKE_N; i++) {
      const t = this.trail[i];
      const v = this.uWake.value[i];
      if (!t) { v.set(0, -9999, 0, 0); continue; }
      t.age += dt;
      const w = Math.max(0, 1 - t.age / LIFE) * boost;
      v.set(t.x, t.y, t.z, w);
    }
    while (this.trail.length && this.trail[this.trail.length - 1].age > LIFE) this.trail.pop();
  }
};
