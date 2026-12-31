import * as THREE from 'three';
import { WORLD, PASS3_TUNE } from '../config.js';
import { TEX } from '../utils/textures.js';
import { Wake, WAKE_N } from './wake.js';
import { AIR, AIR_GLSL } from './haze.js';

// Every waterfall, stream and puff of spray takes its light from here, so they
// all turn gold at dusk and blue after dark together.
export const FALL = {
  uFallLight: { value: new THREE.Color(1, 1, 1) },
  uFallNight: { value: 0 },
  uFallTune: { value: new THREE.Vector3(1, 1, 1) }     // foam, moon glint, apron
};
export const FALL_GLSL = `
  uniform vec3 uFallLight, uFallTune; uniform float uFallNight;
  vec3 fallLit(vec3 col, float foam){
    return col*uFallLight + vec3(0.01, 0.07, 0.1)*foam*uFallNight*uFallTune.y;
  }`;

const sprays = [];
export function sprayMat(opacity) {
  const mat = new THREE.SpriteMaterial({ map: TEX.smoke, color: 0xe6f8ff, transparent: true, opacity, depthWrite: false });
  sprays.push({ mat, opacity });
  return mat;
}

let apron = 1;
export function setFallQuality(q) {
  apron = (PASS3_TUNE.tier[q] || PASS3_TUNE.tier.high).apron;
}

const MOON = new THREE.Color().setRGB(0.15, 0.22, 0.36), WHITE = new THREE.Color(1, 1, 1);
function lightFalls(atmos) {
  const n = atmos.night, T = PASS3_TUNE.falls;
  const light = FALL.uFallLight.value.copy(WHITE).lerp(atmos.sunCol, 0.3 * (1 - n)).lerp(MOON, n);
  FALL.uFallNight.value = n;
  FALL.uFallTune.value.set(T.foam, T.moon, T.apron * apron);
  for (const s of sprays) {
    s.mat.color.copy(light).lerp(atmos.fogColor, 0.3);
    s.mat.color.g += 0.02 * n * T.moon;
    s.mat.color.b += 0.03 * n * T.moon;
    s.mat.opacity = s.opacity * (1 - n * 0.3) * T.mist;
  }
}

export function buildWater(scene, heightTex, colorTex) {
  const geo = new THREE.PlaneGeometry(WORLD.size, WORLD.size, 48, 48);
  geo.rotateX(-Math.PI / 2);
  const uniforms = {
    uTime: { value: 0 }, uNight: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunCol: { value: new THREE.Color(0xfff0c4) },
    uSky: { value: new THREE.Color(0x9fd4cf) },
    uZenith: { value: new THREE.Color(0x3d86c6) },
    uFogColor: { value: new THREE.Color(0x9fd4cf) },
    uFogDensity: { value: 0.0003 },
    uHeight: { value: heightTex },
    uColor: { value: colorTex },
    uWaterY: { value: WORLD.waterY },
    uHalf: { value: WORLD.half }, uSize: { value: WORLD.size },
    uWake: Wake.uWake, uWakeNight: Wake.uWakeNight,
    ...FALL,
    ...AIR
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: `
      varying vec3 vWorld;
      void main(){
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform float uTime, uNight, uWakeNight, uWaterY, uHalf, uSize, uFogDensity;
      uniform vec3 uSunDir, uSunCol, uSky, uZenith, uFogColor;
      uniform sampler2D uHeight, uColor;
      uniform vec4 uWake[${WAKE_N}];
      varying vec3 vWorld;
      ${AIR_GLSL}
      ${FALL_GLSL}

      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vnoise(vec2 p){
        vec2 i = floor(p), f = fract(p);
        f = f*f*(3.0-2.0*f);
        float a = hash(i), b = hash(i+vec2(1.0,0.0)), c = hash(i+vec2(0.0,1.0)), d = hash(i+vec2(1.0,1.0));
        return mix(mix(a,b,f.x), mix(c,d,f.x), f.y);
      }
      // slope of a rolling noise field
      vec2 grad(vec2 p){
        float a = vnoise(p);
        return vec2(vnoise(p + vec2(0.35, 0.0)) - a, vnoise(p + vec2(0.0, 0.35)) - a);
      }

      void main(){
        vec2 uv = (vWorld.xz + uHalf) / uSize;
        float h = texture2D(uHeight, uv).r;
        float depth = uWaterY - h;
        if (depth < -0.3) discard;

        vec2 p = vWorld.xz;
        float t = uTime;
        float dist = length(cameraPosition - vWorld);
        float calm = 1.0 / (1.0 + dist / 260.0);
        vec2 g = grad(p*0.085 + vec2(t*0.16, t*0.11)) * 0.55
               + grad(p*0.29 - vec2(t*0.33, t*0.21)) * 0.34 * calm
               + grad(p*0.97 + vec2(t*0.55, -t*0.46)) * 0.2 * calm * calm;
        vec3 n = normalize(vec3(-g.x*0.42, 1.0, -g.y*0.42));
        vec3 view = normalize(cameraPosition - vWorld);
        float ndv = max(dot(view, n), 0.0);
        float fres = clamp(0.16 + 0.84 * pow(1.0 - ndv, 3.0), 0.0, 1.0);

        // clear teal over the shallows, deep jade in the channels
        float shallowT = smoothstep(7.0, 0.2, depth);
        vec3 deep = vec3(0.006, 0.062, 0.066), shallow = vec3(0.045, 0.29, 0.22);
        vec3 body = mix(deep, shallow, shallowT) * (1.0 - uNight*0.6);
        float caust = pow(1.0 - abs(vnoise(p*0.55 + vec2(t*0.5, t*0.35)) - vnoise(p*0.6 - vec2(t*0.4, -t*0.3))), 7.0);
        body += vec3(0.11, 0.2, 0.13) * caust * shallowT * calm * (1.0 - uNight*0.8);

        // reflection: walk the mirrored ray until it meets bank or canopy
        vec3 r = reflect(-view, n);
        r.y = max(r.y, 0.025);
        r = normalize(r);
        vec3 refl = mix(uSky, uZenith, smoothstep(0.0, 0.55, r.y));
        float s = 5.0;
        for (int i = 0; i < 11; i++) {
          vec3 q = vWorld + r * s;
          vec2 quv = (q.xz + uHalf) / uSize;
          vec2 hc = texture2D(uHeight, quv).rg;
          float leaf = vnoise(q.xz*0.11) * 0.6 + vnoise(q.xz*0.31) * 0.4;
          float top = hc.r + hc.g * (0.55 + leaf * 0.9);
          if (hc.r > uWaterY - 0.5 && q.y < top) {
            vec3 land = texture2D(uColor, quv).rgb;
            land = land * land;
            vec3 shade = land * (0.42 + leaf * 0.85) * (1.0 - uNight*0.72);
            refl = mix(shade, uFogColor, 1.0 - exp(-s * 0.0016));
            break;
          }
          s *= 1.48;
        }

        vec3 col = mix(body, refl, fres);
        vec3 sr = reflect(-normalize(uSunDir), n);
        col += uSunCol * pow(max(dot(sr, view), 0.0), 260.0) * (1.0 - uNight*0.75) * 1.8 * calm;

        float foam = smoothstep(0.5, 0.04, depth) * (0.45 + 0.55*vnoise(p*0.9 + vec2(t*0.7)));
        col = mix(col, fallLit(vec3(0.72, 0.86, 0.8), foam), foam*0.42);

        // drifting plankton light and the rider's wake after dark
        float mote = smoothstep(0.82, 0.98, vnoise(p*0.6 + vec2(t*0.2, -t*0.15))) * vnoise(p*0.05);
        col += vec3(0.08, 0.5, 0.55) * mote * uNight * calm;
        col += vec3(0.04, 0.17, 0.2) * smoothstep(1.4, 0.15, depth) * uNight * 0.6;
        float wake = 0.0;
        for (int i = 0; i < ${WAKE_N}; i++) {
          vec4 w = uWake[i];
          float d = distance(p, w.xz);
          float rad = 20.0 + (1.0 - w.w) * 78.0;
          float vert = exp(-max(0.0, w.y - uWaterY) / 48.0);
          wake += smoothstep(rad, 0.0, d) * w.w * vert;
        }
        wake = min(wake, 1.3);
        col += vec3(0.16, 0.62, 0.72) * wake * uWakeNight * 0.6;
        col += vec3(0.55, 0.95, 1.0) * pow(wake, 3.0) * uWakeNight * 0.25;

        col *= mix(vec3(1.0), vec3(0.3, 0.4, 0.6), airShade(vWorld));
        col = mix(col, uAirFar, airBand(dist));
        float fog = airEven(uFogDensity, dist);
        fog += airMist(vWorld, dist) * (1.0 - fog);
        col = mix(col, uFogColor, fog);
        float alpha = mix(0.74, 0.97, smoothstep(0.2, 3.0, depth)) + fres*0.04;
        alpha *= smoothstep(-0.3, 0.25, depth);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = WORLD.waterY;
  mesh.renderOrder = 1;
  mesh.frustumCulled = false;
  scene.add(mesh);
  return {
    mesh,
    update(t, atmos) {
      uniforms.uTime.value = t;
      uniforms.uNight.value = atmos.night;
      uniforms.uSunDir.value.copy(atmos.lightDir);
      uniforms.uSunCol.value.copy(atmos.sunCol);
      uniforms.uSky.value.copy(atmos.horizon);
      uniforms.uZenith.value.copy(atmos.zenith);
      uniforms.uFogColor.value.copy(atmos.fogColor);
      uniforms.uFogDensity.value = atmos.fogDensity;
      lightFalls(atmos);
    }
  };
}
