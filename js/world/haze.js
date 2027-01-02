// Air and light for the whole world, patched into three.js's fog step so every
// lit surface gets it: shade under the canopy, drifting cloud shadows, haze
// that pools low, and warmth in the air toward the sun.
import * as THREE from 'three';
import { WORLD, PASS1_TUNE, PASS4_TUNE } from '../config.js';
import { heightAt, groveAt, biomeAt } from './terrain.js';
import { falls, CASCADES } from './plateau.js';
import { makeNoise2D, fbm } from '../utils/noise.js';

const MAP = 1536;
const mapData = new Uint8Array(MAP * MAP * 4);
const shadeMap = new THREE.DataTexture(mapData, MAP, MAP, THREE.RGBAFormat);
shadeMap.minFilter = shadeMap.magFilter = THREE.LinearFilter;
shadeMap.needsUpdate = true;

// R, G: shadows cast by the floating mountains (cover, height of their undersides).
// B: where ground mist gathers (rivers, lakes, valley floors, waterfall bases).
// A: how deep in a gorge the ground lies.
const ISLE = 512, TALL = 2000;
const isleData = new Uint8Array(ISLE * ISLE * 4);
const isleMap = new THREE.DataTexture(isleData, ISLE, ISLE, THREE.RGBAFormat);
isleMap.minFilter = isleMap.magFilter = THREE.LinearFilter;
isleMap.clone = () => isleMap;
isleMap.needsUpdate = true;

export function paintIsles(list) {
  const cell = WORLD.size / ISLE;
  for (const m of list) {
    if (m.R < 28) continue;
    const cx = (m.x + WORLD.half) / cell - 0.5, cz = (m.z + WORLD.half) / cell - 0.5, r = m.R * 0.82 / cell;
    const reach = Math.ceil(r + 14);
    for (let j = Math.max(0, Math.floor(cz - reach)); j <= Math.min(ISLE - 1, Math.ceil(cz + reach)); j++)
      for (let i = Math.max(0, Math.floor(cx - reach)); i <= Math.min(ISLE - 1, Math.ceil(cx + reach)); i++) {
        const q = Math.hypot(i - cx, j - cz), k = (j * ISLE + i) * 4;
        if (q > r + 14) continue;
        isleData[k + 1] = Math.max(isleData[k + 1], Math.min(255, m.y / TALL * 255));
        const a = Math.max(0, Math.min(1, (r + 1.5 - q) / 3));
        isleData[k] = Math.max(isleData[k], a * 255);
      }
  }
  isleMap.needsUpdate = true;
}

// Tileable noise: R fine (dappling), G broad (clouds).
function cloudTexture() {
  const N = 256, data = new Uint8Array(N * N * 4);
  const noise = makeNoise2D(4711);
  const tile = (x, y, f) => {
    const s = x / N, t = y / N;
    const a = fbm(noise, x * f, y * f, 4), b = fbm(noise, (x - N) * f, y * f, 4);
    const c = fbm(noise, x * f, (y - N) * f, 4), d = fbm(noise, (x - N) * f, (y - N) * f, 4);
    return (a * (1 - s) + b * s) * (1 - t) + (c * (1 - s) + d * s) * t;
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = (y * N + x) * 4;
    data[k] = Math.max(0, Math.min(255, 128 + tile(x, y, 0.11) * 230));
    data[k + 1] = Math.max(0, Math.min(255, 128 + tile(x, y, 0.028) * 250));
    data[k + 2] = data[k]; data[k + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
export const cloudTex = cloudTexture();
// three clones uniform textures per material; these two are shared as they are.
shadeMap.clone = () => shadeMap;
cloudTex.clone = () => cloudTex;

// Typed arrays are passed by reference too, so one write reaches every material.
export const AIR = {
  uShadeMap: { value: shadeMap },
  uIsleMap: { value: isleMap },
  uCloudMap: { value: cloudTex },
  uAirSun: { value: new Float32Array([0, 1, 0, 1]) },     // sun direction, daylight strength
  uAirWarm: { value: new Float32Array([1, 0.85, 0.6]) },  // colour of the air toward the sun
  uAirT: { value: new Float32Array([0, 0, 0, 0]) },       // time
  // mist height and strength; an array so one write reaches every material
  uFogMist: { value: new Float32Array([PASS1_TUNE.fogHeight, PASS1_TUNE.fogDensity]) },
  // depth layering: thinning on high ground, sunward glow, how much mist keeps to the low ground
  uAirDepth: { value: new Float32Array([PASS4_TUNE.depth.peaks, PASS4_TUNE.depth.sunward, PASS4_TUNE.depth.valley, 0]) },
  uAirFar: { value: new Float32Array([0.2, 0.2, 0.3]) }   // the cooler air that far country sinks into
};
for (const lib of Object.values(THREE.ShaderLib)) Object.assign(lib.uniforms, AIR);

export const AIR_GLSL = `
  uniform sampler2D uShadeMap, uCloudMap, uIsleMap;
  uniform vec4 uAirSun, uAirT;
  uniform vec3 uAirWarm;
  uniform vec2 uFogMist;
  uniform vec4 uAirDepth;
  uniform vec3 uAirFar;
  // Aerial perspective by distance band: the near and middle ground stay crisp,
  // then each step farther out drops toward one cool value.
  float airEven(float density, float d){ float x = density * max(d - 750.0, 0.0); return 1.0 - exp(-x * x); }
  float airBand(float d){ return smoothstep(1600.0, 3000.0, d) * 0.22 + smoothstep(3400.0, 6500.0, d) * 0.22; }
  // Ground mist: thickest low over water, fall pools and gorges, gone on high ground and floating rock.
  float airMist(vec3 w, float dist){
    float rise = max(w.y - ${(WORLD.waterY + 4).toFixed(1)}, 0.0) / max(uFogMist.x, 1.0);
    if (rise > 6.2) return 0.0;
    float pool = texture2D(uIsleMap, (w.xz + ${WORLD.half.toFixed(1)}) / ${WORLD.size.toFixed(1)}).b;
    // over water and in gorges it stands a little taller, on dry ground it lies flatter
    float low = exp(-rise * (2.25 + uAirDepth.z * mix(0.6, -0.3, pool)));
    float wisp = texture2D(uCloudMap, w.xz / 900.0 + uAirT.x * vec2(0.0021, 0.0009)).g;
    float reach = 1.0 - exp(-max(dist - 130.0, 0.0) * 0.0021);
    // a shallow layer: thick seen along it, easy to see through from above
    float steep = smoothstep(0.07, 0.45, (cameraPosition.y - w.y) / max(dist, 1.0));
    return clamp(low * reach * mix(0.28 - 0.18 * uAirDepth.z, 0.95, pool) * (0.4 + 1.2 * wisp) * uFogMist.y, 0.0, 0.82) * (1.0 - 0.76 * steep);
  }
  float airShade(vec3 w){
    if (uAirSun.w <= 0.001) return 0.0;
    vec2 uv = (w.xz + ${WORLD.half.toFixed(1)}) / ${WORLD.size.toFixed(1)};
    vec4 here = texture2D(uShadeMap, uv);
    float ground = here.a * 600.0;
    float sy = max(uAirSun.y, 0.5);
    vec2 slant = uAirSun.xz / sy;
    // the high crowns, found along the ray toward the sun
    float top = texture2D(uShadeMap, uv + slant * 40.0 / ${WORLD.size.toFixed(1)}).g * 600.0;
    vec2 p = w.xz + slant * max(top - w.y, 0.0);
    vec4 m = texture2D(uShadeMap, (p + ${WORLD.half.toFixed(1)}) / ${WORLD.size.toFixed(1)});
    float dapple = texture2D(uCloudMap, p / 190.0).r;
    float high = smoothstep(0.2, 0.75, m.r + (dapple - 0.5) * 1.1) * smoothstep(-8.0, 6.0, m.g * 600.0 - w.y);
    // the gloom beneath the lower forest
    float low = here.b * smoothstep(26.0, 3.0, w.y - ground) * (0.45 + 0.55 * smoothstep(0.3, 0.7, texture2D(uCloudMap, w.xz / 90.0).r));
    // clouds drifting over everything
    vec2 cp = w.xz + slant * max(900.0 - w.y, 0.0) + vec2(uAirT.x * 7.0, uAirT.x * 2.5);
    float cloud = smoothstep(0.53, 0.66, texture2D(uCloudMap, cp / 5200.0).g);
    // the floors of the gorges sit well below the sunlit tops
    float deep = texture2D(uIsleMap, uv).a * smoothstep(120.0, 20.0, w.y - ground);
    // under the floating mountains
    float base = texture2D(uIsleMap, uv + slant * 800.0 / ${WORLD.size.toFixed(1)}).g * ${TALL.toFixed(1)};
    vec2 ip = w.xz + slant * max(base - w.y, 0.0);
    float isle = texture2D(uIsleMap, (ip + ${WORLD.half.toFixed(1)}) / ${WORLD.size.toFixed(1)}).r * smoothstep(10.0, -30.0, w.y - base);
    return max(max(max(max(high * 0.92, low * 0.85), cloud * 0.7), isle * 0.78), deep * 0.62) * uAirSun.w;
  }`;

THREE.ShaderChunk.fog_pars_vertex = `
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogWorld;
#endif`;
THREE.ShaderChunk.fog_vertex = `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogWorld = cameraPosition + ( mvPosition.xyz * mat3( viewMatrix ) );
#endif`;
THREE.ShaderChunk.fog_pars_fragment = `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogWorld;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
  ${AIR_GLSL}
#endif`;
THREE.ShaderChunk.fog_fragment = `
#ifdef USE_FOG
  {
    vec3 dark = vec3( 0.50, 0.58, 0.74 );
    #ifndef TONE_MAPPING
      dark = vec3( 0.22, 0.30, 0.52 );
    #endif
    gl_FragColor.rgb *= mix( vec3( 1.0 ), dark, airShade( vFogWorld ) );
  }
  #ifdef FOG_EXP2
    // high ground close by keeps its shape; far off it softens like everything else
    float thick = fogDensity * ( 1.0 - 0.4 * uAirDepth.x * smoothstep( 80.0, 600.0, vFogWorld.y ) * ( 1.0 - smoothstep( 1200.0, 3600.0, vFogDepth ) ) );
    thick *= 1.0 - 0.22 * smoothstep( 250.0, 1100.0, cameraPosition.y );   // thinner air up high
    // never quite total, so the farthest ranges stay as faint shapes miles out
    float fogFactor = airEven( thick, vFogDepth ) * 0.93;
    fogFactor += airMist( vFogWorld, vFogDepth ) * ( 1.0 - fogFactor );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  {
    float into = max( dot( normalize( vFogWorld - cameraPosition ), uAirSun.xyz ), 0.0 );
    float toSun = pow( into, 3.5 );
    vec3 warm = uAirWarm;
    #ifdef TONE_MAPPING
      warm = pow( warm, vec3( 0.4545 ) );
    #endif
    vec3 air = mix( fogColor, warm, toSun * 0.7 * uAirSun.w );
    #ifdef FOG_EXP2
      vec3 away = uAirFar;
      #ifdef TONE_MAPPING
        away = pow( away, vec3( 0.4545 ) );
      #endif
      gl_FragColor.rgb = mix( gl_FragColor.rgb, away, airBand( vFogDepth ) );
    #endif
    gl_FragColor.rgb = mix( gl_FragColor.rgb, air, fogFactor );
    // light scattered in from the sun's side, so clearer air still glows
    float scatter = pow( into, 5.0 ) * uAirSun.w * uAirDepth.y * ( 1.0 - exp( - vFogDepth * 0.0004 ) );
    gl_FragColor.rgb = mix( gl_FragColor.rgb, warm, scatter * 0.14 );
  }
#endif`;

// Paint the canopy into the shadow map: R high crowns, G their height,
// B cover of the lower forest, A ground height.
export function paintShade(discs, forestOf) {
  const cell = WORLD.size / MAP;
  const wet = new Float32Array(ISLE * ISLE), ground = new Float32Array(ISLE * ISLE), per = MAP / ISLE;
  for (let j = 0; j < MAP; j++) for (let i = 0; i < MAP; i++) {
    const x = -WORLD.half + (i + 0.5) * cell, z = -WORLD.half + (j + 0.5) * cell;
    const h = heightAt(x, z), k = (j * MAP + i) * 4;
    mapData[k] = 0; mapData[k + 1] = 0;
    const cover = h > WORLD.waterY + 1 ? groveAt(x, z) * forestOf(biomeAt(x, z)) : 0;
    mapData[k + 2] = Math.max(0, Math.min(255, (cover - 0.25) * 2 * 255));
    mapData[k + 3] = Math.max(0, Math.min(255, h / 600 * 255));
    // water counts fully, ground just above it partly
    const w = ((j / per) | 0) * ISLE + ((i / per) | 0);
    wet[w] += Math.max(0, Math.min(1, (WORLD.waterY + 11 - h) / 10)) / (per * per);
    ground[w] += Math.max(h, WORLD.waterY) / (per * per);
  }
  paintMist(wet, ground);
  for (const d of discs) {
    const cx = (d.x + WORLD.half) / cell - 0.5, cz = (d.z + WORLD.half) / cell - 0.5, r = d.r / cell;
    const reach = Math.ceil(r + 3);
    for (let j = Math.max(0, Math.floor(cz - reach)); j <= Math.min(MAP - 1, Math.ceil(cz + reach)); j++)
      for (let i = Math.max(0, Math.floor(cx - reach)); i <= Math.min(MAP - 1, Math.ceil(cx + reach)); i++) {
        const q = Math.hypot(i - cx, j - cz), k = (j * MAP + i) * 4;
        if (q > r + 2.5) continue;
        mapData[k + 1] = Math.max(mapData[k + 1], Math.min(255, d.h / 600 * 255));
        const a = Math.max(0, Math.min(1, (r + 0.7 - q) / 1.6));
        mapData[k] = Math.max(mapData[k], a * 255);
      }
  }
  shadeMap.needsUpdate = true;
}

// Spread the wet ground out over its banks, then add the foot of every waterfall.
function paintMist(wet, ground) {
  const tmp = new Float32Array(ISLE * ISLE), around = new Float32Array(ISLE * ISLE);
  const blur = (src, dst, step, stride, R) => {
    for (let a = 0; a < ISLE; a++) {
      let sum = 0;
      for (let b = -R; b < ISLE; b++) {
        if (b + R < ISLE) sum += src[a * stride + (b + R) * step];
        if (b - R - 1 >= 0) sum -= src[a * stride + (b - R - 1) * step];
        if (b >= 0) dst[a * stride + b * step] = sum / (R * 2 + 1);
      }
    }
  };
  blur(wet, tmp, 1, ISLE, 4); blur(tmp, wet, ISLE, 1, 4);
  // the lie of the land for some 400 m around, to find the gorges
  blur(ground, tmp, 1, ISLE, 12); blur(tmp, around, ISLE, 1, 12);
  const cell = WORLD.size / ISLE;
  const feet = falls().map(f => [f.pool.x, f.pool.z, f.pool.r * 2.2])
    .concat(CASCADES.map(c => [c.pool.x, c.pool.z, c.pool.r * 2.2]));
  for (let j = 0; j < ISLE; j++) for (let i = 0; i < ISLE; i++) {
    let v = Math.min(1, wet[j * ISLE + i] * 2.2);
    // low ground walled in by higher ground holds mist even where it is dry
    const g = ground[j * ISLE + i];
    const gorge = smooth(14, 60, around[j * ISLE + i] - g) * smooth(190, 90, g);
    v = Math.max(v, gorge * 0.95 * PASS4_TUNE.depth.valley);
    isleData[(j * ISLE + i) * 4 + 3] = gorge * 255 * PASS4_TUNE.depth.valley;
    const x = -WORLD.half + (i + 0.5) * cell, z = -WORLD.half + (j + 0.5) * cell;
    for (const [fx, fz, r] of feet) {
      const d = Math.hypot(x - fx, z - fz);
      if (d < r) v = Math.max(v, Math.min(1, (r - d) / (r * 0.5)));
    }
    isleData[(j * ISLE + i) * 4 + 2] = v * 255;
  }
  isleMap.needsUpdate = true;
}

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// How readily mist gathers here (0..1): rivers, lakes, gorges and fall pools.
export function mistAt(x, z) {
  const cell = WORLD.size / ISLE;
  const i = Math.max(0, Math.min(ISLE - 1, Math.floor((x + WORLD.half) / cell))), j = Math.max(0, Math.min(ISLE - 1, Math.floor((z + WORLD.half) / cell)));
  return isleData[(j * ISLE + i) * 4 + 2] / 255;
}

export function updateAir(atmos, t) {
  AIR.uFogMist.value[0] = PASS1_TUNE.fogHeight;
  AIR.uFogMist.value[1] = PASS1_TUNE.fogDensity;
  const s = AIR.uAirSun.value, w = AIR.uAirWarm.value;
  s[0] = atmos.lightDir.x; s[1] = atmos.lightDir.y; s[2] = atmos.lightDir.z;
  // long low light already darkens things; shade eases off with the sun
  const high = Math.min(1, Math.max(0, (atmos.lightDir.y - 0.05) / 0.45));
  s[3] = (1 - atmos.night) * (0.25 + 0.75 * high);
  w[0] = atmos.sunCol.r * 0.92; w[1] = atmos.sunCol.g * 0.82; w[2] = atmos.sunCol.b * 0.66;
  AIR.uAirT.value[0] = t;
  const f = AIR.uAirFar.value, a = atmos.fogColor, z = atmos.zenith;
  f[0] = a.r + (z.r - a.r) * 0.38; f[1] = a.g + (z.g - a.g) * 0.38; f[2] = a.b + (z.b - a.b) * 0.38;
}
