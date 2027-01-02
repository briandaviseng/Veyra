// World-space layered rock, shared by cliffs, stacks, arches and the floating mountains.
import { Vector3, Vector4, DataTexture, RGBAFormat, RepeatWrapping, LinearFilter, LinearMipmapLinearFilter } from 'three';
import { TEX } from '../utils/textures.js';
import { makeNoise2D, fbm } from '../utils/noise.js';
import { clamp } from '../utils/math.js';
import { WORLD, PASS2_TUNE } from '../config.js';

// One set of knobs shared by every rock material; changing quality never recompiles.
const SURF = {
  uRockA: { value: new Vector4() },     // strata, crevice, bump, detail level
  uRockB: { value: new Vector4() },     // grain, moss, scree, shore
  uPatch: { value: 1 }
};
export function setSurfaceQuality(q) {
  const T = PASS2_TUNE.tier[q] || PASS2_TUNE.tier.high, R = PASS2_TUNE.rock, G = PASS2_TUNE.ground;
  SURF.uRockA.value.set(R.strata, R.crevice, R.bump, T.detail);
  SURF.uRockB.value.set(R.grain, G.moss, G.scree, G.shore);
  SURF.uPatch.value = G.patch;
}
setSurfaceQuality('high');

// Tiling grain for the close-up: R cracked vertical weathering, G speckle, B blotches.
let grain = null;
export function grainTexture() {
  if (grain) return grain;
  const N = 256, data = new Uint8Array(N * N * 4), noise = makeNoise2D(6161);
  const tile = (x, y, fx, fy, o) => {
    const s = x / N, t = y / N;
    const at = (px, py) => fbm(noise, px * fx, py * fy, o);
    return (at(x, y) * (1 - s) + at(x - N, y) * s) * (1 - t) + (at(x, y - N) * (1 - s) + at(x - N, y - N) * s) * t;
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = (y * N + x) * 4;
    const crack = Math.pow(Math.max(0, 1 - Math.abs(tile(x, y, 0.06, 0.018, 3)) * 5), 2);
    const strata = tile(x, y, 0.012, 0.085, 3);
    data[k] = clamp(150 + tile(x, y, 0.035, 0.028, 4) * 190 + strata * 110 - crack * 110, 0, 255);
    data[k + 1] = clamp(128 + tile(x, y, 0.21, 0.21, 2) * 250, 0, 255);
    data[k + 2] = clamp(128 + tile(x, y, 0.035, 0.035, 4) * 280, 0, 255);
    data[k + 3] = 255;
  }
  const tex = new DataTexture(data, N, N, RGBAFormat);
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.magFilter = LinearFilter; tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true; tex.anisotropy = 4; tex.needsUpdate = true;
  return (grain = tex);
}

// Slopes of the grain, worked out once: R, G across and up its crack channel,
// B up its blotch channel (for the beds). Sampling slopes, rather than differencing
// heights between neighbouring pixels, keeps the relief smooth near and far.
let slope = null;
function slopeTexture() {
  if (slope) return slope;
  const g = grainTexture(), src = g.image.data, N = g.image.width, data = new Uint8Array(N * N * 4);
  const at = (x, y, c) => src[((y + N) % N * N + (x + N) % N) * 4 + c];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = (y * N + x) * 4;
    data[k] = clamp(127.5 + (at(x + 1, y, 0) - at(x - 1, y, 0)) * 2.5, 0, 255);
    data[k + 1] = clamp(127.5 + (at(x, y + 1, 0) - at(x, y - 1, 0)) * 2.5, 0, 255);
    data[k + 2] = clamp(127.5 + (at(x, y + 1, 2) - at(x, y - 1, 2)) * 2.5, 0, 255);
    data[k + 3] = 255;
  }
  const tex = new DataTexture(data, N, N, RGBAFormat);
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.magFilter = LinearFilter; tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true; tex.anisotropy = 4; tex.needsUpdate = true;
  return (slope = tex);
}

export function rockify(mat, { all = false, tint = [1, 1, 1] } = {}) {
  mat.onBeforeCompile = (s) => {
    s.uniforms.uCliff = { value: TEX.cliff };
    s.uniforms.uGrain = { value: grainTexture() };
    s.uniforms.uSlope = { value: slopeTexture() };
    s.uniforms.uRockTint = { value: new Vector3(...tint) };
    Object.assign(s.uniforms, SURF);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRockPos; varying vec3 vRockNor;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 rp = vec4(transformed, 1.0); vec3 rq = objectNormal;
        #ifdef USE_INSTANCING
          rp = instanceMatrix * rp;
          mat3 rm = mat3(instanceMatrix);
          rq = rm * (rq / vec3(dot(rm[0], rm[0]), dot(rm[1], rm[1]), dot(rm[2], rm[2])));
        #endif
        vRockPos = (modelMatrix * rp).xyz; vRockNor = normalize(mat3(modelMatrix) * rq);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vRockPos; varying vec3 vRockNor;
        uniform sampler2D uCliff, uGrain, uSlope; uniform vec3 uRockTint;
        uniform vec4 uRockA, uRockB; uniform float uPatch;
        vec3 rockGrad = vec3(0.0);     // world-space slope of the stone's relief
        vec3 rockTri(sampler2D tx, vec3 p, vec3 w, float size){
          return texture2D(tx, p.zy / size).rgb * w.x + texture2D(tx, p.xz / size).rgb * w.y + texture2D(tx, p.xy / size).rgb * w.z;
        }
        vec3 rockSlope(vec3 p, vec3 w, float size){
          vec2 a = texture2D(uSlope, p.zy / size).rg - 0.5, b = texture2D(uSlope, p.xz / size).rg - 0.5, c = texture2D(uSlope, p.xy / size).rg - 0.5;
          return (vec3(0.0, a.y, a.x) * w.x + vec3(b.x, 0.0, b.y) * w.y + vec3(c.x, c.y, 0.0) * w.z) * (51.2 / size);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 rn = normalize(vRockNor);
          vec3 w = pow(abs(rn), vec3(4.0)); w /= w.x + w.y + w.z;
          float detail = uRockA.w;
          float high = vRockPos.y - ${WORLD.waterY.toFixed(1)};
          // the old strata, kept faint so the faces read as weathered rock, not stripes
          vec3 base = mix(textureLod(uCliff, vec2(0.5), 12.0).rgb, rockTri(uCliff, vRockPos, w, 130.0), 0.45);
          vec3 big = rockTri(uGrain, vRockPos + 31.0, w, 170.0);
          vec3 mid = rockTri(uGrain, vRockPos, w, 46.0);
          vec3 fine = rockTri(uGrain, vRockPos + 5.0, w, 12.0);
          vec3 stone = base * uRockTint * (0.62 + 0.75 * big.r) * mix(1.0, 0.68 + 0.6 * mid.r, uRockB.x) * mix(1.0, 0.82 + 0.36 * fine.g, uRockB.x);
          float side = 1.0 - smoothstep(0.4, 0.74, abs(rn.y));   // beds belong on the faces
          float bed = 0.0, thin = 0.0, crev = 0.0, damp = 0.0;
          if (detail > 0.5) {
            // beds of stone at two thicknesses, warped so they never run ruler-straight
            float by = vRockPos.y + (big.b - 0.5) * 14.0 + (mid.b - 0.5) * 6.0;
            bed = texture2D(uGrain, vec2(0.21, by / 230.0)).b - 0.5;
            rockGrad.y += (texture2D(uSlope, vec2(0.21, by / 230.0)).b - 0.5) * (51.2 * 5.0 / 230.0) * side * uRockA.x;
            if (detail > 1.5) {
              thin = texture2D(uGrain, vec2(0.63, by / 61.0)).b - 0.5;
              rockGrad.y += (texture2D(uSlope, vec2(0.63, by / 61.0)).b - 0.5) * (51.2 * 1.6 / 61.0) * side * uRockA.x;
            }
            float k = uRockA.x * side;
            stone *= 1.0 + k * clamp(bed * 0.85 + thin * 0.55, -0.42, 0.42);
            stone *= mix(vec3(1.0), mix(vec3(0.88, 0.95, 1.08), vec3(1.12, 1.02, 0.86), smoothstep(-0.16, 0.16, bed)), min(k, 1.0));
            // dark seams under each bed, and cracks
            float seam = smoothstep(-0.07, -0.2, detail > 1.5 ? thin : bed) * side;
            crev = max(seam, smoothstep(0.47, 0.24, mid.r));
            stone *= 1.0 - clamp(0.46 * crev * uRockA.y, 0.0, 0.8);
            // water stains running down the faces
            float streak = texture2D(uGrain, vec2((vRockPos.x + vRockPos.z) / 41.0, vRockPos.y / 520.0)).b;
            stone *= 1.0 - side * smoothstep(0.55, 0.82, streak) * 0.32 * min(uRockA.x, 1.5);
            // pale lichen on the high exposed stone, shadow under overhangs
            stone = mix(stone, vec3(0.27, 0.26, 0.2) * (0.7 + 0.6 * fine.g), smoothstep(150.0, 330.0, high) * smoothstep(0.55, 0.78, mid.b) * 0.55);
            stone *= 1.0 - 0.46 * smoothstep(0.0, -0.7, rn.y) * min(uRockA.y, 1.5);
            stone *= 1.18;
            damp = smoothstep(16.0, 1.0, high + (mid.b - 0.5) * 12.0);
          }
          float green = smoothstep(0.5, 0.82, rn.y + (mid.b - 0.5) * 0.8);
          // broad patches of growth clinging to the faces
          green = max(green, smoothstep(0.64, 0.8, big.b + (fine.b - 0.5) * 0.45) * 0.85);
          vec3 moss = vec3(0.04, 0.135, 0.03) * (0.5 + 1.5 * fine.g);
          if (detail > 0.5) {
            // growth gathers in the damp by the water and along the tops of the beds
            green = max(green, damp * smoothstep(0.4, 0.62, mid.b) * 0.9);
            green = max(green, smoothstep(0.12, 0.24, bed + thin * 0.5) * side * smoothstep(0.45, 0.65, fine.b) * 0.75);
            green = clamp(green * uRockB.y, 0.0, 1.0);
            moss = mix(moss, moss * vec3(2.1, 1.45, 0.6), smoothstep(0.42, 0.72, big.b));
          }
          vec3 rockCol = mix(stone * 1.25, moss, green);
          if (detail > 0.5) rockCol *= 1.0 - 0.48 * smoothstep(4.0, 0.4, high + (fine.b - 0.5) * 2.0) * min(uRockB.w, 1.5);
          float amt = ${all ? '1.0' : 'smoothstep(0.78, 0.52, abs(rn.y))'};
          ${all ? `
          #ifdef USE_COLOR
            rockCol *= vColor.rgb;     // shading baked into the model: recesses, ledges, block tone
          #endif` : `
          // ground: patchy growth, rubble, and a ragged water's edge
          if (detail > 0.5) {
            vec3 g = diffuseColor.rgb;
            vec2 p = vRockPos.xz;
            float n1 = texture2D(uGrain, p / 57.0).b, n2 = texture2D(uGrain, p / 13.0).g;
            float broad = texture2D(uGrain, p / 233.0).b - 0.5;
            float grassy = smoothstep(0.0, 0.025, g.g - g.r), bare = smoothstep(0.0, 0.02, g.r - g.g);
            g *= 1.0 + grassy * uPatch * clamp(broad * 0.6 + (n1 - 0.5) * 0.55, -0.4, 0.45);
            g = mix(g, g * vec3(1.6, 1.2, 0.55), grassy * clamp(uPatch * 0.7 * smoothstep(0.58, 0.82, n1), 0.0, 1.0));
            g *= 1.0 + bare * uPatch * clamp((n2 - 0.5) * 0.45 + (n1 - 0.5) * 0.2, -0.2, 0.22);
            float sh = high + (n1 - 0.5) * 1.8 + (n2 - 0.5) * 0.7;
            float flatK = smoothstep(0.72, 0.92, rn.y);
            float sand = smoothstep(1.2, 2.1, sh) * smoothstep(5.2, 2.6, sh) * flatK * (1.0 - bare);
            g = mix(g, vec3(0.33, 0.29, 0.17) * (0.55 + 0.9 * n2), clamp(sand * 0.6 * uRockB.w, 0.0, 1.0));
            g *= 1.0 - clamp(smoothstep(1.7, 0.3, sh) * step(-1.5, high) * 0.45 * uRockB.w, 0.0, 0.8);
            float scree = smoothstep(0.95, 0.83, rn.y) * smoothstep(0.55, 0.72, rn.y) * smoothstep(0.4, 0.62, n1);
            g = mix(g, vec3(0.19, 0.165, 0.12) * (0.3 + 1.5 * n2), clamp(scree * 0.75 * uRockB.z, 0.0, 1.0));
            diffuseColor.rgb = g;
          }`}
          diffuseColor.rgb = mix(diffuseColor.rgb, rockCol, amt);
          // relief from the two larger grains; the low setting goes without
          if (detail > 0.5) rockGrad = (rockGrad + rockSlope(vRockPos + 31.0, w, 170.0) * 5.0 + rockSlope(vRockPos, w, 46.0) * 2.2) * amt * uRockA.z;
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 tilt = mat3(viewMatrix) * rockGrad;
          tilt -= normal * dot(tilt, normal);
          tilt *= min(1.0, 1.1 / max(length(tilt), 1e-5));
          normal = normalize(normal - tilt);
        }`)
            .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * 0.12;');
  };
  mat.customProgramCacheKey = () => 'rock3' + (all ? 1 : 0);
  return mat;
}
