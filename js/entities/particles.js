import * as THREE from 'three';
import { TEX } from '../utils/textures.js';
import { clamp } from '../utils/math.js';

const V = new THREE.Vector3();

class PointPool {
  constructor(scene, cap, { map, blending, gravity = 0, drag = 0.98, maxPx = 48 }) {
    this.cap = cap; this.cursor = 0; this.gravity = gravity; this.drag = drag;
    this.pos = new Float32Array(cap * 3);
    this.vel = new Float32Array(cap * 3);
    this.life = new Float32Array(cap);
    this.maxLife = new Float32Array(cap);
    this.aLife = new Float32Array(cap);
    this.aSize = new Float32Array(cap);
    this.aColor = new Float32Array(cap * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('aLife', new THREE.BufferAttribute(this.aLife, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.aSize, 1));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.aColor, 3));
    this.uni = { uMap: { value: map }, uScale: { value: 600 }, uMaxPx: { value: maxPx } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uni, transparent: true, depthWrite: false, blending,
      vertexShader: `
        attribute float aLife, aSize; attribute vec3 aColor;
        uniform float uScale, uMaxPx;
        varying float vA; varying vec3 vC;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float d = max(0.1, -mv.z);
          gl_PointSize = min(uMaxPx, aSize * uScale / d);
          vA = smoothstep(0.0, 0.08, aLife) * aLife * smoothstep(1.5, 9.0, d);
          vC = aColor;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D uMap;
        varying float vA; varying vec3 vC;
        void main(){
          vec4 t = texture2D(uMap, gl_PointCoord);
          float a = t.a * vA;
          if (a < 0.015) discard;
          gl_FragColor = vec4(vC * t.rgb, a);
        }`
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.geo = geo;
  }
  spawn(p, v, life, size, color) {
    const i = this.cursor; this.cursor = (this.cursor + 1) % this.cap;
    this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
    this.vel[i * 3] = v.x; this.vel[i * 3 + 1] = v.y; this.vel[i * 3 + 2] = v.z;
    this.life[i] = life; this.maxLife[i] = life;
    this.aSize[i] = size;
    this.aColor[i * 3] = color.r; this.aColor[i * 3 + 1] = color.g; this.aColor[i * 3 + 2] = color.b;
  }
  update(dt) {
    const dragF = Math.pow(this.drag, dt * 60);
    for (let i = 0; i < this.cap; i++) {
      if (this.life[i] <= 0) { this.aLife[i] = 0; continue; }
      this.life[i] -= dt;
      this.aLife[i] = clamp(this.life[i] / this.maxLife[i], 0, 1);
      this.vel[i * 3 + 1] -= this.gravity * dt;
      this.vel[i * 3] *= dragF; this.vel[i * 3 + 1] *= dragF; this.vel[i * 3 + 2] *= dragF;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aLife.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
    this.geo.attributes.aColor.needsUpdate = true;
  }
}

const C1 = new THREE.Color(), C2 = new THREE.Color();

export class FX {
  constructor(scene) {
    this.add = new PointPool(scene, 2200, { map: TEX.sprite, blending: THREE.AdditiveBlending, gravity: 4, drag: 0.96, maxPx: 40 });
    this.smoke = new PointPool(scene, 600, { map: TEX.smoke, blending: THREE.NormalBlending, gravity: -3, drag: 0.985, maxPx: 90 });
    this.rings = [];
    const ringGeo = new THREE.RingGeometry(0.86, 1, 48);
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
      m.visible = false;
      scene.add(m);
      this.rings.push({ m, t: 1, size: 1, billboard: false });
    }
    this.capF = 1;
    this.scene = scene;
  }
  setCap(f) {
    this.capF = f;
    this.add.points.geometry.setDrawRange(0, Math.round(this.add.cap * f));
    this.smoke.points.geometry.setDrawRange(0, Math.round(this.smoke.cap * f));
  }
  setScale(v) { this.add.uni.uScale.value = v; this.smoke.uni.uScale.value = v; }
  sparks(pos, n, color, speed = 14, size = 1.4, life = 0.5) {
    C1.set(color);
    n = Math.max(1, Math.round(n * this.capF));
    for (let i = 0; i < n; i++) {
      V.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.4 + Math.random() * 0.8));
      this.add.spawn(pos, V, life * (0.6 + Math.random() * 0.7), size * (0.7 + Math.random() * 0.6), C1);
    }
  }
  explosion(pos, size = 1, hue = 0xff9a2e) {
    C1.set(hue); C2.set(0xffe9b8);
    const n = Math.round(26 * size * this.capF);
    for (let i = 0; i < n; i++) {
      V.set(Math.random() - 0.5, Math.random() - 0.4, Math.random() - 0.5).normalize().multiplyScalar(20 * size * (0.3 + Math.random()));
      this.add.spawn(pos, V, 0.5 + Math.random() * 0.6, 2.0 * size * (0.6 + Math.random() * 0.8), Math.random() < 0.4 ? C2 : C1);
    }
    this.smokePuff(pos, Math.round(6 * size * this.capF), 8 * size);
    this.ring(pos, hue, 16 * size, true);
  }
  smokePuff(pos, n, speed = 6) {
    C1.setRGB(0.25, 0.22, 0.32);
    for (let i = 0; i < n; i++) {
      V.set((Math.random() - 0.5) * speed, Math.random() * speed * 0.7, (Math.random() - 0.5) * speed);
      this.smoke.spawn(pos, V, 1.4 + Math.random() * 1.4, 6 + Math.random() * 8, C1);
    }
  }
  smokeTrail(pos) {
    C1.setRGB(0.2, 0.18, 0.26);
    V.set((Math.random() - 0.5) * 3, 2 + Math.random() * 3, (Math.random() - 0.5) * 3);
    this.smoke.spawn(pos, V, 1.2, 5, C1);
  }
  splash(pos) {
    C1.set(0x9fe8ff);
    for (let i = 0; i < Math.round(20 * this.capF); i++) {
      V.set((Math.random() - 0.5) * 12, 8 + Math.random() * 14, (Math.random() - 0.5) * 12);
      this.add.spawn(pos, V, 0.6 + Math.random() * 0.4, 1.4, C1);
    }
    this.ring(pos, 0x9fe8ff, 10, false);
  }
  pickup(pos, color = 0x7dfcff) { this.sparks(pos, 14, color, 8, 1.2, 0.7); this.ring(pos, color, 6, true); }
  ring(pos, color, size, billboard) {
    const r = this.rings.find(r => r.t >= 1) || this.rings[0];
    r.t = 0; r.size = size; r.billboard = billboard;
    r.m.visible = true;
    r.m.position.copy(pos);
    r.m.material.color.set(color);
    if (!billboard) r.m.rotation.set(-Math.PI / 2, 0, 0);
  }
  update(dt, camera) {
    this.add.update(dt);
    this.smoke.update(dt);
    for (const r of this.rings) {
      if (r.t >= 1) { r.m.visible = false; continue; }
      r.t = Math.min(1, r.t + dt * 1.6);
      const e = 1 - Math.pow(1 - r.t, 3);
      r.m.scale.setScalar(Math.max(0.01, r.size * e));
      r.m.material.opacity = (1 - r.t) * 0.55;
      if (r.billboard && camera) r.m.quaternion.copy(camera.quaternion);
    }
  }
}
