import * as THREE from 'three';
import { WORLD } from '../config.js';

export function buildWater(scene, heightTex) {
  const geo = new THREE.PlaneGeometry(WORLD.size, WORLD.size, 96, 96);
  geo.rotateX(-Math.PI / 2);
  const uniforms = {
    uTime: { value: 0 }, uNight: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSky: { value: new THREE.Color(0x9fd4cf) },
    uDeep: { value: new THREE.Color(0x0a3742) },
    uFogColor: { value: new THREE.Color(0x9fd4cf) },
    uFogDensity: { value: 0.00045 },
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
        wp.y += sin(wp.x*0.08 + uTime*1.2)*0.22 + cos(wp.z*0.06 + uTime*0.9)*0.22;
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform float uTime, uNight, uWaterY, uHalf, uSize, uFogDensity;
      uniform vec3 uSunDir, uSky, uDeep, uFogColor;
      uniform sampler2D uHeight;
      varying vec3 vWorld;
      void main(){
        vec2 uv = (vWorld.xz + uHalf) / uSize;
        float h = texture2D(uHeight, uv).r * 540.0 - 40.0;
        float depth = uWaterY - h;
        if (depth < -0.35) discard;
        float dnx = sin(vWorld.x*0.14 + uTime*1.1)*0.16 + sin(vWorld.z*0.23 + uTime*1.7)*0.1 + sin((vWorld.x+vWorld.z)*0.05 - uTime*0.6)*0.08;
        float dnz = cos(vWorld.z*0.15 + uTime*1.3)*0.16 + sin(vWorld.x*0.21 - uTime*1.5)*0.1 + cos((vWorld.x-vWorld.z)*0.06 + uTime*0.7)*0.08;
        vec3 n = normalize(vec3(dnx, 1.0, dnz));
        vec3 view = normalize(cameraPosition - vWorld);
        float fres = pow(1.0 - max(dot(view, n), 0.0), 3.0);
        vec3 col = mix(uDeep, uSky, fres*0.75 + 0.08);
        vec3 refl = reflect(-normalize(uSunDir), n);
        float spec = pow(max(dot(refl, view), 0.0), 180.0) * (1.0 - uNight*0.6) * 2.0;
        float b1 = sin(vWorld.x*0.05 + uTime*0.4) * sin(vWorld.z*0.06 - uTime*0.3);
        float b2 = sin(vWorld.x*0.045 - uTime*0.33 + 2.0) * sin(vWorld.z*0.052 + uTime*0.27);
        col += vec3(0.21, 0.95, 1.0) * smoothstep(0.55, 0.95, b1) * uNight * 1.5;
        col += vec3(1.0, 0.25, 0.83) * smoothstep(0.6, 0.97, b2) * uNight * 0.8;
        float foam = smoothstep(1.6, 0.15, depth) * (0.6 + 0.4*sin(uTime*2.0 + vWorld.x*0.5 + vWorld.z*0.4));
        col = mix(col, vec3(0.75, 0.95, 1.0), foam*0.5);
        col += spec;
        float dist = length(cameraPosition - vWorld);
        float fogF = 1.0 - exp(-uFogDensity*uFogDensity*dist*dist);
        col = mix(col, uFogColor, fogF);
        float alpha = (0.86 + fres*0.1) * smoothstep(-0.35, 0.3, depth);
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
      uniforms.uSky.value.copy(atmos.horizon);
      uniforms.uFogColor.value.copy(atmos.fogColor);
      uniforms.uFogDensity.value = atmos.fogDensity;
    }
  };
}
