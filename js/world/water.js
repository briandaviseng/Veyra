import * as THREE from 'three';
import { WORLD } from '../config.js';

export function buildWater(scene, heightTex) {
  const geo = new THREE.PlaneGeometry(WORLD.size, WORLD.size, 128, 128);
  geo.rotateX(-Math.PI / 2);
  const uniforms = {
    uTime: { value: 0 }, uNight: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunCol: { value: new THREE.Color(0xfff0c4) },
    uSky: { value: new THREE.Color(0x9fd4cf) },
    uDeep: { value: new THREE.Color(0x0b3a3c) },
    uShallow: { value: new THREE.Color(0x2fa89a) },
    uFogColor: { value: new THREE.Color(0x9fd4cf) },
    uFogDensity: { value: 0.00028 },
    uHeight: { value: heightTex },
    uWaterY: { value: WORLD.waterY },
    uHalf: { value: WORLD.half }, uSize: { value: WORLD.size }
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorld;
      void main(){
        vec4 wp = modelMatrix * vec4(position, 1.0);
        wp.y += sin(wp.x*0.09 + uTime*1.15)*0.16 + cos(wp.z*0.07 + uTime*0.85)*0.16;
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform float uTime, uNight, uWaterY, uHalf, uSize, uFogDensity;
      uniform vec3 uSunDir, uSunCol, uSky, uDeep, uShallow, uFogColor;
      uniform sampler2D uHeight;
      varying vec3 vWorld;

      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vnoise(vec2 p){
        vec2 i = floor(p), f = fract(p);
        f = f*f*(3.0-2.0*f);
        float a = hash(i), b = hash(i+vec2(1.0,0.0)), c = hash(i+vec2(0.0,1.0)), d = hash(i+vec2(1.0,1.0));
        return mix(mix(a,b,f.x), mix(c,d,f.x), f.y);
      }

      void main(){
        vec2 uv = (vWorld.xz + uHalf) / uSize;
        float h = texture2D(uHeight, uv).r * 640.0 - 40.0;
        float depth = uWaterY - h;
        if (depth < -0.3) discard;

        vec2 p = vWorld.xz;
        float t = uTime;

        // Two-scale ripple normals — organic, never a repeating lattice.
        float n3 = vnoise(p*2.3 + vec2(t*0.9, -t*0.7));
        float dx = (vnoise(p*0.35 + vec2(t*0.35, t*0.22)) - 0.5)*0.5
                 + (vnoise(p*0.90 - vec2(t*0.50, t*0.31)) - 0.5)*0.3
                 + (n3 - 0.5)*0.12;
        float dz = (vnoise(p*0.35 + vec2(11.3, 7.7) + vec2(t*0.30, t*0.25)) - 0.5)*0.5
                 + (vnoise(p*0.90 + vec2(3.1, 9.4) - vec2(t*0.45, t*0.35)) - 0.5)*0.3
                 + (n3 - 0.5)*0.12;
        vec3 n = normalize(vec3(dx, 1.0, dz));
        vec3 view = normalize(cameraPosition - vWorld);
        float fres = pow(1.0 - max(dot(view, n), 0.0), 4.0);

        // Clear turquoise shallows falling into deep teal.
        float shallowT = smoothstep(6.0, 0.25, depth);
        vec3 body = mix(uDeep, uShallow, shallowT);
        float caust = pow(vnoise(p*1.6 + vec2(t*0.6, t*0.45)), 3.0);
        body += vec3(0.10, 0.16, 0.13) * caust * shallowT * (1.0 - uNight*0.8);

        vec3 col = mix(body, uSky, fres*0.62 + 0.05);

        // Sharp sun glint.
        vec3 refl = reflect(-normalize(uSunDir), n);
        float spec = pow(max(dot(refl, view), 0.0), 220.0) * (1.0 - uNight*0.75);
        col += uSunCol * spec * 1.6;

        // Thin shoreline foam.
        float foam = smoothstep(0.55, 0.06, depth) * (0.55 + 0.45*vnoise(p*1.2 + vec2(t*0.8)));
        col = mix(col, vec3(0.86, 0.94, 0.92), foam*0.45);

        // Night: fine current-aligned filaments + a narrow shore band.
        // Deliberately below the bloom threshold — no glowing discs.
        float flow = vnoise(vec2(p.x*0.5, p.y*0.12 - t*0.5));
        float fil = smoothstep(0.72, 0.95, flow) * smoothstep(0.9, 0.4, abs(vnoise(p*0.2) - 0.5)*2.0);
        col += vec3(0.10, 0.30, 0.34) * fil * uNight * 0.55;
        col += vec3(0.06, 0.22, 0.26) * smoothstep(1.2, 0.15, depth) * uNight * 0.5;

        float dist = length(cameraPosition - vWorld);
        float fogF = 1.0 - exp(-uFogDensity*uFogDensity*dist*dist);
        col = mix(col, uFogColor, fogF);

        float alpha = mix(0.72, 0.94, smoothstep(0.2, 3.0, depth)) + fres*0.06;
        alpha *= smoothstep(-0.3, 0.25, depth);
        gl_FragColor = vec4(col, alpha);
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
      uniforms.uFogColor.value.copy(atmos.fogColor);
      uniforms.uFogDensity.value = atmos.fogDensity;
    }
  };
}
