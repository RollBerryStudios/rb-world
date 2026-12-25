import * as THREE from 'three';

/**
 * Materialien der Kampfeffekte (alle mit Nebelunterstützung):
 *  - Strahl: Zylinder mit weichem, flackerndem Kern (additiv)
 *  - Bodenmarkierung: Band (Ringe, Kegelränder, Pfade) mit optionalen Laufstrichen, Fläche mit radialem Verlauf
 *  - Schale: Explosions-/Druckwellenkugel (additiv, Rand betont)
 */

const FOG_FRAG_ADD = /* glsl */ `
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    gl_FragColor.rgb *= 1.0 - fogFactor;
  #endif
`;

export function beamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uColor: { value: new THREE.Color() }, uTime: { value: 0 }, uOpacity: { value: 1 }, uLen: { value: 1 } }]),
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vRim;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalize(normalMatrix * normal);
        vRim = abs(dot(n, normalize(-mvPosition.xyz)));
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uTime;
      uniform float uOpacity;
      uniform float uLen;
      varying vec2 vUv;
      varying float vRim;
      #include <fog_pars_fragment>
      void main() {
        float core = pow(vRim, 2.5);
        float hot = pow(vRim, 10.0);
        float flick = 0.75 + 0.25 * sin(vUv.y * uLen * 9.0 - uTime * 40.0) * sin(vUv.y * uLen * 3.1 + uTime * 23.0);
        float ends = smoothstep(0.0, 0.04, vUv.y) * smoothstep(1.0, 0.96, vUv.y);
        vec3 c = uColor * core * flick + vec3(1.0) * hot * 0.8;
        gl_FragColor = vec4(c * uOpacity * ends, 1.0);
        ${FOG_FRAG_ADD}
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: true,
  });
}

export function shellMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uColor: { value: new THREE.Color() }, uOpacity: { value: 1 } }]),
    vertexShader: /* glsl */ `
      varying float vRim;
      #include <fog_pars_vertex>
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalize(normalMatrix * normal);
        vRim = 1.0 - abs(dot(n, normalize(-mvPosition.xyz)));
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vRim;
      #include <fog_pars_fragment>
      void main() {
        float a = 0.25 + 0.75 * pow(vRim, 1.6);
        gl_FragColor = vec4(uColor * a * uOpacity, 1.0);
        ${FOG_FRAG_ADD}
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: true,
  });
}

/**
 * Bodenmarkierung. uv.x = Länge in Metern (für Laufstriche), uv.y = 0..1 quer (Band) bzw. Radius 0..1 (Fläche).
 * uMode 0 = Band, 1 = Band gestrichelt, 2 = Fläche
 */
export function decalMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uColor: { value: new THREE.Color() }, uTime: { value: 0 }, uOpacity: { value: 1 }, uMode: { value: 0 } }]),
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uTime;
      uniform float uOpacity;
      uniform float uMode;
      varying vec2 vUv;
      #include <fog_pars_fragment>
      void main() {
        float a;
        if (uMode < 1.5) {
          float e = 1.0 - abs(vUv.y * 2.0 - 1.0);
          a = smoothstep(0.0, 0.45, e);
          if (uMode > 0.5) {
            float d = fract(vUv.x * 2.2 - uTime * 0.8);
            a *= smoothstep(0.0, 0.08, d) * smoothstep(0.62, 0.5, d);
          }
        } else {
          a = 0.18 + 0.32 * pow(vUv.y, 3.0);
          a *= 0.85 + 0.15 * sin(uTime * 4.0);
        }
        gl_FragColor = vec4(uColor * (1.15 + 0.25 * a), a * uOpacity);
        #include <fog_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
    toneMapped: false,
    fog: true,
  });
}
