import * as THREE from 'three';
import type { Heightfield } from '../../world/heightfield';
import { chaikin, resample } from './ground_decals';
import { waterNormalTexture } from './textures';
import { natureUniforms } from './uniforms';

/**
 * Fluss als Band entlang `river.points` auf `waterLevel` mit eigenem Wasser-Shader:
 * strömungsausgerichtete Wellen-Normalen, Tiefenfarbe (aus der echten Flussbetttiefe),
 * Uferschaum, Fresnel-Spiegelung der Himmelsfarben (aus natureUniforms ← SkySystem),
 * Sonnen-/Mondglanz, Transparenz und three.js-Nebel.
 */
export function buildRiver(hf: Heightfield): THREE.Mesh {
  const L = hf.layout;
  const hw = L.river.width / 2;
  const pts = chaikin(L.river.points, 2);
  const samples = resample(pts, 1.4);
  const over = 2.2; // Überlappung unter die Ufer
  const cols = 13;
  const pos: number[] = [];
  const uv: number[] = [];
  const depth: number[] = [];
  const flow: number[] = [];
  const idx: number[] = [];
  for (const s of samples) {
    const nx = -s.tz, nz = s.tx;
    for (let c = 0; c < cols; c++) {
      const k = (c / (cols - 1)) * 2 - 1; // -1..1
      const off = k * (hw + over);
      const x = s.x + nx * off, z = s.z + nz * off;
      pos.push(x, L.waterLevel, z);
      uv.push(off, s.s);
      depth.push(L.waterLevel - hf.heightAt(x, z));
      flow.push(s.tx, s.tz);
    }
  }
  for (let r = 0; r < samples.length - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const i0 = r * cols + c, i1 = i0 + 1, i2 = i0 + cols, i3 = i2 + 1;
      idx.push(i0, i1, i2, i1, i3, i2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aDepth', new THREE.Float32BufferAttribute(depth, 1));
  geo.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();

  const mat = createWaterMaterial();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'nature.river';
  mesh.renderOrder = 1;
  mesh.receiveShadow = false;
  return mesh;
}

export function createWaterMaterial(): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    name: 'NatureWater',
    transparent: true,
    depthWrite: false,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uNormalTex: { value: waterNormalTexture() },
        uShallow: { value: new THREE.Color('#7f9468') },
        uMid: { value: new THREE.Color('#2e6a58') },
        uDeep: { value: new THREE.Color('#123c3c') },
        uFoam: { value: new THREE.Color('#eef4f0') },
      },
    ]) as Record<string, THREE.IUniform>,
    vertexShader: /* glsl */ `
      attribute float aDepth;
      attribute vec2 aFlow;
      varying vec2 vRiver;
      varying float vDepth;
      varying vec2 vFlow;
      varying vec3 vWorld;
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        vRiver = uv;
        vDepth = aDepth;
        vFlow = aFlow;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uNormalTex;
      uniform vec3 uShallow;
      uniform vec3 uMid;
      uniform vec3 uDeep;
      uniform vec3 uFoam;
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uAmbient;
      uniform float uNight;
      varying vec2 vRiver;
      varying float vDepth;
      varying vec2 vFlow;
      varying vec3 vWorld;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        vec2 p = vRiver; // x = quer (m), y = entlang (m)
        float t = uTime;
        vec4 s1 = texture2D(uNormalTex, vec2(p.x * 0.16, p.y * 0.12 - t * 0.075));
        vec4 s2 = texture2D(uNormalTex, vec2(p.x * 0.31 + 0.37, p.y * 0.26 - t * 0.21));
        vec4 s3 = texture2D(uNormalTex, vec2(p.x * 0.07 - 0.2, p.y * 0.05 - t * 0.022));
        vec2 nxy = (s1.xy * 2.0 - 1.0) * 0.55 + (s2.xy * 2.0 - 1.0) * 0.35 + (s3.xy * 2.0 - 1.0) * 0.4;
        vec3 across = vec3(-vFlow.y, 0.0, vFlow.x);
        vec3 along = vec3(vFlow.x, 0.0, vFlow.y);
        vec3 N = normalize(vec3(0.0, 1.0, 0.0) + (across * nxy.x + along * nxy.y) * 0.32);

        vec3 V = normalize(cameraPosition - vWorld);
        float ndv = max(dot(N, V), 0.0);
        float fres = 0.025 + 0.975 * pow(1.0 - ndv, 5.0);
        vec3 R = reflect(-V, N);
        float ry = max(R.y, 0.0);
        vec3 sky = mix(uHorizonColor, uSkyColor * 0.9, smoothstep(0.0, 0.55, ry));
        // flache Reflexionswinkel spiegeln Ufer und Bäume (dunkel, grünlich) statt Himmel
        vec3 bank = vec3(0.10, 0.14, 0.07) * (uAmbient + uSunColor * 0.4) * RECIPROCAL_PI;
        bank = mix(bank, uHorizonColor, 0.25);
        vec3 refl = mix(bank, sky, smoothstep(0.03, 0.3, ry));

        float d = clamp(vDepth, 0.0, 3.0);
        float depthT = smoothstep(0.05, 1.5, d);
        // Wasserkörper: Ufer sandig-grün (Grund scheint durch) → Türkis → dunkles Flussgrün in der Rinne
        vec3 body = mix(uShallow, uMid, smoothstep(0.03, 0.55, d));
        body = mix(body, uDeep, smoothstep(0.5, 1.6, d));
        // Beleuchtung ähnlich zu Lambert (Albedo/π · Bestrahlung)
        float ndl = max(dot(N, uSunDir), 0.0);
        vec3 irr = uAmbient + uSunColor * (0.35 + 0.65 * ndl) * max(uSunDir.y, 0.0);
        vec3 col = body * irr * RECIPROCAL_PI;

        col = mix(col, refl, fres * 0.8);

        // Glanz: scharfe Glitzerpunkte + breiter Glanzpfad (bei tiefer Sonne golden)
        float rs = max(dot(R, uSunDir), 0.0);
        float lowSun = 1.0 - smoothstep(0.05, 0.45, uSunDir.y);
        float spec = pow(rs, 220.0) * 3.2 + pow(rs, 28.0) * (0.12 + 0.22 * lowSun);
        col += uSunColor * spec * step(0.0, uSunDir.y) * 0.5;

        // Uferschaum (Saum direkt am Ufer + bewegte Flecken im Flachwasser) und Strömungsstreifen
        float h1 = s1.a, h2 = s2.a;
        float shore = 1.0 - smoothstep(0.0, 0.32, d);
        float foamN = h1 * 0.55 + h2 * 0.55 + s3.a * 0.3;
        float foam = shore * smoothstep(0.62, 1.0, foamN + shore * 0.45);
        foam = max(foam, (1.0 - smoothstep(0.0, 0.07, d)) * smoothstep(0.35, 0.8, h2 + 0.25));
        float streak = smoothstep(0.8, 0.97, h2) * smoothstep(0.35, 1.0, depthT) * 0.17;
        foam = clamp(foam + streak, 0.0, 1.0);
        vec3 foamCol = uFoam * (uAmbient + uSunColor * max(uSunDir.y, 0.0)) * RECIPROCAL_PI;
        col = mix(col, foamCol, foam * 0.75);

        float alpha = mix(0.55, 0.92, depthT);
        alpha = max(alpha, fres * 0.95);
        alpha = max(alpha, foam);
        alpha *= smoothstep(-0.05, 0.04, vDepth);

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
  bindSharedUniforms(mat);
  return mat;
}

/** Bindet die gemeinsamen Uniforms (werden nicht kopiert, damit SkySystem sie live ändert) */
export function bindSharedUniforms(mat: THREE.ShaderMaterial): void {
  const U = natureUniforms as unknown as Record<string, THREE.IUniform>;
  for (const k of Object.keys(U)) mat.uniforms[k] = U[k];
}
