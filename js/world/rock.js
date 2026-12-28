// World-space layered rock, shared by cliffs, stacks, arches and the floating mountains.
import { Vector3, DataTexture, RGBAFormat, RepeatWrapping, LinearFilter, LinearMipmapLinearFilter } from 'three';
import { TEX } from '../utils/textures.js';
import { makeNoise2D, fbm } from '../utils/noise.js';
import { clamp } from '../utils/math.js';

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

export function rockify(mat, { all = false, tint = [1, 1, 1] } = {}) {
  mat.onBeforeCompile = (s) => {
    s.uniforms.uCliff = { value: TEX.cliff };
    s.uniforms.uGrain = { value: grainTexture() };
    s.uniforms.uRockTint = { value: new Vector3(...tint) };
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
        uniform sampler2D uCliff, uGrain; uniform vec3 uRockTint;
        float rockBump = 0.0;
        vec3 rockTri(sampler2D tx, vec3 p, vec3 w, float size){
          return texture2D(tx, p.zy / size).rgb * w.x + texture2D(tx, p.xz / size).rgb * w.y + texture2D(tx, p.xy / size).rgb * w.z;
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 rn = normalize(vRockNor);
          vec3 w = pow(abs(rn), vec3(4.0)); w /= w.x + w.y + w.z;
          // the old strata, kept faint so the faces read as weathered rock, not stripes
          vec3 base = mix(textureLod(uCliff, vec2(0.5), 12.0).rgb, rockTri(uCliff, vRockPos, w, 130.0), 0.45);
          vec3 big = rockTri(uGrain, vRockPos + 31.0, w, 170.0);
          vec3 mid = rockTri(uGrain, vRockPos, w, 46.0);
          vec3 fine = rockTri(uGrain, vRockPos + 5.0, w, 12.0);
          vec3 stone = base * uRockTint * (0.62 + 0.75 * big.r) * (0.68 + 0.6 * mid.r) * (0.82 + 0.36 * fine.g);
          float green = smoothstep(0.5, 0.82, rn.y + (mid.b - 0.5) * 0.8);
          // broad patches of growth clinging to the faces
          green = max(green, smoothstep(0.64, 0.8, big.b + (fine.b - 0.5) * 0.45) * 0.85);
          vec3 moss = vec3(0.04, 0.135, 0.03) * (0.5 + 1.5 * fine.g);
          vec3 rockCol = mix(stone * 1.25, moss, green);
          float amt = ${all ? '1.0' : 'smoothstep(0.78, 0.52, abs(rn.y))'};
          diffuseColor.rgb = mix(diffuseColor.rgb, rockCol, amt);
          rockBump = (big.r * 5.0 + mid.r * 2.2 + fine.r * 0.45) * amt;
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
          vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1);
          normal = normalize(abs(det) * normal - sign(det) * (dFdx(rockBump) * r1 + dFdy(rockBump) * r2));
        }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * 0.12;');
  };
  mat.customProgramCacheKey = () => 'rock' + (all ? 1 : 0);
  return mat;
}
