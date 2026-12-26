// World-space layered rock, shared by cliffs, stacks and floating mountains.
import { TEX } from '../utils/textures.js';

export function rockify(mat, { all = false } = {}) {
  mat.onBeforeCompile = (s) => {
    s.uniforms.uCliff = { value: TEX.cliff };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRockPos;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 rp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          rp = instanceMatrix * rp;
        #endif
        vRockPos = (modelMatrix * rp).xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRockPos;\nuniform sampler2D uCliff;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 rn = normalize(cross(dFdx(vRockPos), dFdy(vRockPos)));
          float u = abs(rn.x) > abs(rn.z) ? vRockPos.z : vRockPos.x;
          vec3 big = texture2D(uCliff, vec2(u, vRockPos.y) / 95.0).rgb;
          vec3 fine = texture2D(uCliff, vec2(u, vRockPos.y) / 23.0 + 0.37).rgb;
          vec3 stone = big * (0.8 + 0.9 * fine.g);
          float green = smoothstep(0.5, 0.82, rn.y + (fine.r - 0.4) * 0.35);
          vec3 moss = vec3(0.045, 0.15, 0.035) * (0.6 + 2.0 * fine.g);
          // damp streaks and patches of growth running down the faces
          float streak = texture2D(uCliff, vec2(u / 70.0, vRockPos.y / 420.0) + 0.61).g;
          float patchy = texture2D(uCliff, vec2(u, vRockPos.y) / 260.0 + 0.13).r;
          green = max(green, smoothstep(0.27, 0.17, streak) * 0.85);
          green = max(green, smoothstep(0.26, 0.16, patchy) * 0.75);
          stone *= 0.7 + 1.0 * patchy;
          vec3 rockCol = mix(stone, moss, green);
          float amt = ${all ? '1.0' : 'smoothstep(0.82, 0.55, abs(rn.y))'};
          diffuseColor.rgb = mix(diffuseColor.rgb, rockCol, amt);
        }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * 0.11;');
  };
  mat.customProgramCacheKey = () => 'rock' + (all ? 1 : 0);
  return mat;
}
