import * as THREE from 'three';
import { WORLD, PASS4_TUNE } from '../config.js';
import { State } from '../state.js';
import { TEX } from '../utils/textures.js';
import { cloudTex } from './haze.js';
import { clamp, lerp, smoothstep, TAU } from '../utils/math.js';

const WHITE = new THREE.Color(0xffffff);

// Warmer key, cooler fill, stronger aerial perspective.
const KEYS = [
  { zen: 0x121650, hor: 0x46429a, sun: 0xa8bcff, fog: 0x2e3478, hs: 0x5e68c8, hg: 0x16243a, si: 0.7 },
  { zen: 0x1b4a63, hor: 0xff9a63, sun: 0xffc78e, fog: 0x8f6f74, hs: 0x86a6bb, hg: 0x3a3040, si: 1.75 },
  { zen: 0x2470c4, hor: 0xa8dce8, sun: 0xfff0c4, fog: 0x86bcc4, hs: 0xc4e6ee, hg: 0x55704a, si: 3.3 },
  { zen: 0x33235c, hor: 0xff7440, sun: 0xffa864, fog: 0x83505f, hs: 0x8f639c, hg: 0x2b2036, si: 1.6 }
].map(k => ({
  zen: new THREE.Color(k.zen), hor: new THREE.Color(k.hor), sun: new THREE.Color(k.sun),
  fog: new THREE.Color(k.fog), hs: new THREE.Color(k.hs), hg: new THREE.Color(k.hg), si: k.si
}));

// The dome's colours and clouds, shared with whatever hangs out there so it can
// be drawn inside the same air instead of pasted on top of it.
const SKY_GLSL = `
  uniform float uTime, uNight;
  uniform vec3 uZenith, uHorizon, uSunDir, uSunCol;
  uniform sampler2D uClouds;
  // (no sun disc in this one, or it would shine through whatever it veils)
  vec3 skyBase(vec3 dir){
    float el = dir.y;
    vec3 col = mix(uHorizon, uZenith, smoothstep(-0.05, 0.55, el));
    float sd = max(dot(dir, normalize(uSunDir)), 0.0);
    col += uSunCol * pow(sd, 22.0)*0.28*(1.0 - uNight*0.7);
    return mix(col, uHorizon, smoothstep(0.14, -0.05, el)*0.65);
  }
  // broken cumulus, lit on the side that faces the sun (colour, cover)
  vec4 skyCloud(vec3 dir){
    float el = dir.y;
    if (el <= 0.0) return vec4(0.0);
    float sd = max(dot(dir, normalize(uSunDir)), 0.0);
    vec2 cp = dir.xz / (el + 0.16);
    vec2 drift = vec2(uTime*0.0011, uTime*0.0004);
    vec2 q = cp*0.085 + drift;
    float d = texture2D(uClouds, q).g*0.72 + texture2D(uClouds, q*3.1 - drift*2.0).r*0.28;
    vec2 toSun = normalize(uSunDir.xz + vec2(1e-4));
    float d2 = texture2D(uClouds, q + toSun*0.018).g*0.72 + texture2D(uClouds, (q + toSun*0.018)*3.1 - drift*2.0).r*0.28;
    float c = smoothstep(0.5, 0.72, d);
    float lit = clamp(0.62 + (d - d2)*5.0, 0.0, 1.0);
    vec3 shadow = mix(uHorizon, uZenith, 0.35)*0.92;
    vec3 bright = mix(uHorizon, vec3(1.0), 0.72) + uSunCol*(0.12 + 0.3*pow(sd, 6.0));
    return vec4(mix(shadow, bright*(1.0 - uNight*0.78), lit), c * smoothstep(0.015, 0.14, el) * 0.92);
  }
`;

// Veil a planet, moon or ring with the sky behind it and the clouds in front.
function veil(material, uniforms, ring) {
  material.onBeforeCompile = (s) => {
    for (const k of ['uTime', 'uNight', 'uZenith', 'uHorizon', 'uSunDir', 'uSunCol', 'uClouds']) s.uniforms[k] = uniforms[k];
    s.vertexShader = s.vertexShader
      .replace('void main() {', 'varying vec3 vSkyDir;\nvoid main() {')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vSkyDir = (modelMatrix * vec4(transformed, 1.0)).xyz - cameraPosition;');
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', 'varying vec3 vSkyDir;\n' + SKY_GLSL + 'void main() {')
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
  {
    vec3 dir = normalize(vSkyDir);
    float haze = mix(0.12, 0.6, smoothstep(0.42, 0.06, dir.y)) * (1.0 - 0.3 * uNight);
    vec4 cl = skyCloud(dir);
    ${ring ? `gl_FragColor.a *= (1.0 - haze * 0.6) * (1.0 - cl.a * 0.85);`
      : `float limb = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 3.0);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, skyBase(dir), mix(haze, 1.0, limb * 0.6));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, cl.rgb, cl.a * 0.82);`}
  }`);
  };
  material.customProgramCacheKey = () => ring ? 'skyveil-ring' : 'skyveil';
  return material;
}

export function buildSky(scene) {
  const group = new THREE.Group();
  scene.add(group);

  const uniforms = {
    uTime: { value: 0 }, uNight: { value: 0 },
    uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() },
    uClouds: { value: cloudTex }
  };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(12000, 32, 20),
    new THREE.ShaderMaterial({
      uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: `varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: SKY_GLSL + `
        varying vec3 vPos;
        float hash3(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164))) * 43758.5453); }
        void main(){
          vec3 dir = normalize(vPos);
          float el = dir.y;
          vec3 col = mix(uHorizon, uZenith, smoothstep(-0.05, 0.55, el));
          float sd = max(dot(dir, normalize(uSunDir)), 0.0);
          col += uSunCol * (pow(sd, 1200.0)*2.4 + pow(sd, 22.0)*0.28*(1.0 - uNight*0.7));
          vec3 cell = floor(dir * 380.0);
          float h = hash3(cell);
          float star = smoothstep(0.9975, 1.0, h) * uNight * smoothstep(0.0, 0.25, el);
          col += vec3(0.8, 0.9, 1.0) * star * (0.5 + 0.4*sin(uTime*3.0 + h*40.0));
          float band = sin(dir.x*3.0 + uTime*0.15 + sin(dir.z*2.0 + uTime*0.1)*1.5);
          float mask = smoothstep(0.12, 0.42, el) * smoothstep(0.9, 0.5, el);
          float a = smoothstep(0.5, 0.95, band) * mask * uNight;
          vec3 aur = mix(vec3(0.2,1.0,0.7), vec3(1.0,0.25,0.85), sin(dir.z*4.0 + uTime*0.2)*0.5+0.5);
          col += aur * a * 0.26;
          col = mix(col, uHorizon, smoothstep(0.14, -0.05, el)*0.65);
          vec4 cl = skyCloud(dir);
          col = mix(col, cl.rgb, cl.a);
          gl_FragColor = vec4(col, 1.0);
        }`
    })
  );
  dome.renderOrder = -100; dome.frustumCulled = false;
  group.add(dome);

  const giantDir = new THREE.Vector3(0.45, 0.3, 0.85).normalize();
  const giant = new THREE.Mesh(
    new THREE.SphereGeometry(1900, 48, 32),
    veil(new THREE.MeshStandardMaterial({ map: TEX.giant, emissive: 0xffffff, emissiveMap: TEX.giant, emissiveIntensity: 0.26, roughness: 1, fog: false }), uniforms)
  );
  giant.position.copy(giantDir).multiplyScalar(10400);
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
    new THREE.RingGeometry(2500, 3900, 96, 1),
    veil(new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, side: THREE.DoubleSide, opacity: 0.45, fog: false, depthWrite: false }), uniforms, true)
  );
  gRing.position.copy(giant.position);
  gRing.rotation.set(1.35, 0.3, 0.2);
  group.add(gRing);

  const moonMat = veil(new THREE.MeshStandardMaterial({ color: 0xb8b4d8, emissive: 0x8a86b8, emissiveIntensity: 0.2, roughness: 1, fog: false }), uniforms);
  const moon1 = new THREE.Mesh(new THREE.SphereGeometry(240, 20, 14), moonMat);
  moon1.position.set(-0.7, 0.45, 0.3).normalize().multiplyScalar(11200);
  const moon2 = new THREE.Mesh(new THREE.SphereGeometry(140, 16, 12), moonMat);
  moon2.position.set(0.2, 0.6, -0.75).normalize().multiplyScalar(11600);
  group.add(moon1, moon2);

  const clouds = [];
  const cloudMat = new THREE.SpriteMaterial({ map: TEX.cloud, transparent: true, opacity: 0.3, depthWrite: false, fog: false });
  for (let i = 0; i < 12; i++) {
    const sp = new THREE.Sprite(cloudMat.clone());
    const a = (i / 12) * TAU;
    sp.position.set(Math.cos(a) * (4200 + (i % 3) * 2100), 800 + (i % 4) * 190, Math.sin(a) * (4200 + (i % 3) * 2100));
    const s = 1800 + (i % 5) * 520;
    sp.scale.set(s, s * 0.42, 1);
    sp.material.rotation = (i % 2 ? 1 : -1) * 0.06;
    group.add(sp); clouds.push(sp);
  }

  const sun = new THREE.DirectionalLight(0xfff0c4, 3.1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -260; sun.shadow.camera.right = 260;
  sun.shadow.camera.top = 260; sun.shadow.camera.bottom = -260;
  sun.shadow.camera.near = 50; sun.shadow.camera.far = 1600;
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.15;
  scene.add(sun); scene.add(sun.target);
  const hemi = new THREE.HemisphereLight(0x9fd0cc, 0x2f4436, 0.95);
  scene.add(hemi);
  const amb = new THREE.AmbientLight(0x141d40, 0.08);
  scene.add(amb);

  scene.fog = new THREE.FogExp2(0xa8cfc6, 0.00024);

  const atmos = {
    night: 0, sunDir: new THREE.Vector3(0, 1, 0), lightDir: new THREE.Vector3(0, 1, 0),
    fogColor: new THREE.Color(), horizon: new THREE.Color(), zenith: new THREE.Color(),
    sunCol: new THREE.Color(), fogDensity: 0.000168, exposure: 1   // times PASS1_TUNE.toneMappingExposure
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
      atmos.fogDensity = (0.00024 - night * 0.00001) * PASS4_TUNE.depth.haze;
      atmos.exposure = 1 - night * 0.038;
      uniforms.uTime.value = elapsed;
      uniforms.uNight.value = night;
      uniforms.uZenith.value.copy(kA.zen);
      uniforms.uHorizon.value.copy(kA.hor);
      uniforms.uSunDir.value.copy(atmos.lightDir);
      uniforms.uSunCol.value.copy(kA.sun);
      scene.fog.color.copy(kA.fog);
      scene.fog.density = atmos.fogDensity;
      sun.color.copy(kA.sun);
      // by day a stronger key and weaker fill, so crowns, cliffs and arches model clearly
      sun.intensity = kA.si * lerp(1.12, 1, night);
      hemi.color.copy(kA.hs); hemi.groundColor.copy(kA.hg);
      hemi.intensity = lerp(0.89, 0.75, night);
      amb.intensity = lerp(0.08, 0.32, night);
      const texel = 520 / sun.shadow.mapSize.x;
      // just enough offset to stop acne at this shadow resolution
      sun.shadow.normalBias = clamp(texel * 0.6, 0.08, 0.25);
      const fx = Math.round(focus.x / texel) * texel, fz = Math.round(focus.z / texel) * texel;
      sun.position.set(fx + atmos.lightDir.x * 700, focus.y + atmos.lightDir.y * 700, fz + atmos.lightDir.z * 700);
      sun.target.position.set(fx, focus.y, fz);
      group.position.copy(camera.position);
      for (let i = 0; i < clouds.length; i++) {
        const c = clouds[i];
        c.position.x += dt * 2.6;
        if (c.position.x > 9600) c.position.x = -9600;
        c.material.opacity = lerp(0.3, 0.09, night);
        c.material.color.copy(kA.hor).lerp(WHITE, 0.5);
      }
      giant.rotation.y += dt * 0.004;
    }
  };
}
