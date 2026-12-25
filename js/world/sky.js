import * as THREE from 'three';
import { WORLD } from '../config.js';
import { State } from '../state.js';
import { TEX } from '../utils/textures.js';
import { clamp, lerp, smoothstep, TAU } from '../utils/math.js';

const WHITE = new THREE.Color(0xffffff);

// Keyframes: midnight, dawn, noon, dusk (t = 0, .25, .5, .75)
const KEYS = [
  { zen: 0x070d24, hor: 0x101b3a, sun: 0x8fb4ff, fog: 0x0a1228, hs: 0x1b2c55, hg: 0x0c1420, si: 0.5 },
  { zen: 0x1d4d66, hor: 0xff8f5e, sun: 0xffc08a, fog: 0x8a6a72, hs: 0x7fa0b8, hg: 0x3a2f44, si: 1.6 },
  { zen: 0x2f8fa3, hor: 0xbfe8d8, sun: 0xfff2cf, fog: 0x9fd4cf, hs: 0x9fd8d4, hg: 0x33473f, si: 2.8 },
  { zen: 0x35245e, hor: 0xff6a3d, sun: 0xff9e5a, fog: 0x7c4a5e, hs: 0x8a5f9e, hg: 0x2c2038, si: 1.5 }
].map(k => ({
  zen: new THREE.Color(k.zen), hor: new THREE.Color(k.hor), sun: new THREE.Color(k.sun),
  fog: new THREE.Color(k.fog), hs: new THREE.Color(k.hs), hg: new THREE.Color(k.hg), si: k.si
}));

export function buildSky(scene) {
  const group = new THREE.Group();
  scene.add(group);

  const uniforms = {
    uTime: { value: 0 }, uNight: { value: 0 },
    uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() }
  };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(6500, 32, 20),
    new THREE.ShaderMaterial({
      uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: `varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        uniform float uTime, uNight;
        uniform vec3 uZenith, uHorizon, uSunDir, uSunCol;
        varying vec3 vPos;
        float hash3(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164))) * 43758.5453); }
        void main(){
          vec3 dir = normalize(vPos);
          float el = dir.y;
          vec3 col = mix(uHorizon, uZenith, smoothstep(-0.05, 0.5, el));
          float sd = max(dot(dir, normalize(uSunDir)), 0.0);
          col += uSunCol * (pow(sd, 900.0)*3.0 + pow(sd, 18.0)*0.35*(1.0 - uNight*0.7));
          vec3 cell = floor(dir * 380.0);
          float h = hash3(cell);
          float star = smoothstep(0.9975, 1.0, h) * uNight * smoothstep(0.0, 0.25, el);
          col += vec3(0.8, 0.9, 1.0) * star * (0.55 + 0.45*sin(uTime*3.0 + h*40.0));
          float band = sin(dir.x*3.0 + uTime*0.15 + sin(dir.z*2.0 + uTime*0.1)*1.5);
          float mask = smoothstep(0.12, 0.42, el) * smoothstep(0.9, 0.5, el);
          float a = smoothstep(0.5, 0.95, band) * mask * uNight;
          vec3 aur = mix(vec3(0.2,1.0,0.7), vec3(1.0,0.25,0.85), sin(dir.z*4.0 + uTime*0.2)*0.5+0.5);
          col += aur * a * 0.33;
          col = mix(col, uHorizon, smoothstep(0.12, -0.05, el)*0.6);
          gl_FragColor = vec4(col, 1.0);
        }`
    })
  );
  dome.renderOrder = -100; dome.frustumCulled = false;
  group.add(dome);

  // Vayu — the banded gas giant, with a faint ring.
  const giantDir = new THREE.Vector3(0.45, 0.3, 0.85).normalize();
  const giant = new THREE.Mesh(
    new THREE.SphereGeometry(950, 48, 32),
    new THREE.MeshStandardMaterial({ map: TEX.giant, emissive: 0xffffff, emissiveMap: TEX.giant, emissiveIntensity: 0.32, roughness: 1, fog: false })
  );
  giant.position.copy(giantDir).multiplyScalar(5200);
  giant.rotation.z = 0.35;
  group.add(giant);
  const ringTexC = document.createElement('canvas'); ringTexC.width = 256; ringTexC.height = 8;
  const rctx = ringTexC.getContext('2d');
  for (let x = 0; x < 256; x++) {
    const a = (Math.sin(x * 0.3) * 0.5 + 0.5) * 0.5 * smoothstep(0, 30, x) * smoothstep(256, 200, x);
    rctx.fillStyle = `rgba(220,200,170,${a})`; rctx.fillRect(x, 0, 1, 8);
  }
  const ringTex = new THREE.CanvasTexture(ringTexC);
  const gRing = new THREE.Mesh(
    new THREE.RingGeometry(1250, 1950, 96, 1),
    new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, side: THREE.DoubleSide, opacity: 0.55, fog: false, depthWrite: false })
  );
  gRing.position.copy(giant.position);
  gRing.rotation.set(1.35, 0.3, 0.2);
  group.add(gRing);

  const moonMat = new THREE.MeshStandardMaterial({ color: 0xb8b4d8, emissive: 0x8a86b8, emissiveIntensity: 0.25, roughness: 1, fog: false });
  const moon1 = new THREE.Mesh(new THREE.SphereGeometry(120, 20, 14), moonMat);
  moon1.position.set(-0.7, 0.45, 0.3).normalize().multiplyScalar(5600);
  const moon2 = new THREE.Mesh(new THREE.SphereGeometry(70, 16, 12), moonMat);
  moon2.position.set(0.2, 0.6, -0.75).normalize().multiplyScalar(5800);
  group.add(moon1, moon2);

  // Drifting clouds.
  const clouds = [];
  const cloudMat = new THREE.SpriteMaterial({ map: TEX.cloud, transparent: true, opacity: 0.32, depthWrite: false, fog: false });
  for (let i = 0; i < 12; i++) {
    const sp = new THREE.Sprite(cloudMat.clone());
    const a = (i / 12) * TAU;
    sp.position.set(Math.cos(a) * (1400 + (i % 3) * 700), 520 + (i % 4) * 90, Math.sin(a) * (1400 + (i % 3) * 700));
    const s = 700 + (i % 5) * 220;
    sp.scale.set(s, s * 0.42, 1);
    sp.material.rotation = (i % 2 ? 1 : -1) * 0.06;
    group.add(sp); clouds.push(sp);
  }

  const sun = new THREE.DirectionalLight(0xfff2cf, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -260; sun.shadow.camera.right = 260;
  sun.shadow.camera.top = 260; sun.shadow.camera.bottom = -260;
  sun.shadow.camera.near = 50; sun.shadow.camera.far = 1400;
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 1.5;
  scene.add(sun); scene.add(sun.target);
  const hemi = new THREE.HemisphereLight(0x9fd8d4, 0x33473f, 0.7);
  scene.add(hemi);
  const amb = new THREE.AmbientLight(0x16204a, 0.2);
  scene.add(amb);

  scene.fog = new THREE.FogExp2(0x9fd4cf, 0.00045);

  const atmos = {
    night: 0, sunDir: new THREE.Vector3(0, 1, 0), lightDir: new THREE.Vector3(0, 1, 0),
    fogColor: new THREE.Color(), horizon: new THREE.Color(), zenith: new THREE.Color(),
    sunCol: new THREE.Color(), fogDensity: 0.00045, exposure: 1.05
  };
  const kA = { zen: new THREE.Color(), hor: new THREE.Color(), sun: new THREE.Color(), fog: new THREE.Color(), hs: new THREE.Color(), hg: new THREE.Color(), si: 1 };
  const moonDir = new THREE.Vector3();

  function blendKeys(t) {
    const seg = Math.floor(t * 4) % 4;
    const f = smoothstep(0, 1, (t * 4) % 1);
    const a = KEYS[seg], b = KEYS[(seg + 1) % 4];
    kA.zen.lerpColors(a.zen, b.zen, f); kA.hor.lerpColors(a.hor, b.hor, f);
    kA.sun.lerpColors(a.sun, b.sun, f); kA.fog.lerpColors(a.fog, b.fog, f);
    kA.hs.lerpColors(a.hs, b.hs, f); kA.hg.lerpColors(a.hg, b.hg, f);
    kA.si = lerp(a.si, b.si, f);
  }

  let elapsed = 0;
  return {
    group, sun, hemi, atmos, clouds,
    setTime(t) { State.timeOfDay = ((t % 1) + 1) % 1; },
    setCloudCount(n) { clouds.forEach((c, i) => c.visible = i < n); },
    update(dt, camera, focus) {
      elapsed += dt;
      State.timeOfDay = (State.timeOfDay + dt * State.settings.timeSpeed / WORLD.dayLength) % 1;
      const t = State.timeOfDay;
      const el = Math.sin((t - 0.25) * TAU);
      const az = (t - 0.25) * TAU;
      const cosEl = Math.sqrt(Math.max(0.0001, 1 - el * el));
      atmos.sunDir.set(Math.sin(az) * cosEl, el, Math.cos(az) * cosEl).normalize();
      const night = smoothstep(0.12, -0.12, el);
      atmos.night = night;
      moonDir.copy(atmos.sunDir).negate();
      atmos.lightDir.copy(el > -0.05 ? atmos.sunDir : moonDir);
      blendKeys(t);
      atmos.zenith.copy(kA.zen); atmos.horizon.copy(kA.hor); atmos.sunCol.copy(kA.sun);
      atmos.fogColor.copy(kA.fog);
      atmos.fogDensity = 0.00042 + night * 0.0002;
      atmos.exposure = 1.1 - night * 0.25;
      uniforms.uTime.value = elapsed;
      uniforms.uNight.value = night;
      uniforms.uZenith.value.copy(kA.zen);
      uniforms.uHorizon.value.copy(kA.hor);
      uniforms.uSunDir.value.copy(atmos.lightDir);
      uniforms.uSunCol.value.copy(kA.sun);
      scene.fog.color.copy(kA.fog);
      scene.fog.density = atmos.fogDensity;
      sun.color.copy(kA.sun);
      sun.intensity = kA.si;
      hemi.color.copy(kA.hs); hemi.groundColor.copy(kA.hg);
      hemi.intensity = lerp(0.7, 0.3, night);
      amb.intensity = lerp(0.15, 0.5, night);
      // Shadow frustum follows the player, snapped to texel grid.
      const texel = 520 / sun.shadow.mapSize.x;
      const fx = Math.round(focus.x / texel) * texel, fz = Math.round(focus.z / texel) * texel;
      sun.position.set(fx + atmos.lightDir.x * 600, focus.y + atmos.lightDir.y * 600, fz + atmos.lightDir.z * 600);
      sun.target.position.set(fx, focus.y, fz);
      group.position.copy(camera.position);
      for (let i = 0; i < clouds.length; i++) {
        const c = clouds[i];
        c.position.x += dt * 2.2;
        if (c.position.x > 3200) c.position.x = -3200;
        c.material.opacity = lerp(0.32, 0.1, night);
        c.material.color.copy(kA.hor).lerp(WHITE, 0.5);
      }
      giant.rotation.y += dt * 0.004;
    }
  };
}
