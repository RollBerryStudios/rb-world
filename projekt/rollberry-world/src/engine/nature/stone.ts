import * as THREE from 'three';
import { noise3 } from '../animals/noise';

/**
 * Felsoberfläche (Version 3.0): Körnung, Bankung und Risse als dreiseitig projizierte Textur samt Relief, Moos auf den
 * oberen Flächen und in den Mulden. Wirkt im Fragment-Shader auf Vertexfarben – die Felsen brauchen keine UVs.
 */
let tex: THREE.DataTexture | null = null;

/** R = Höhe (Körnung, Bankung, Risse), G = weiche Flecken, B = feines Rauschen für Moosränder */
function stoneTexture(): THREE.DataTexture {
  if (tex) return tex;
  const S = 256;
  const data = new Uint8Array(S * S * 4);
  // Rauschen auf einem Torus-Gitter: ganzzahlige Frequenzen, Koordinaten gefaltet – nahtlos ohne Überblendung
  const grid = (seed: number, f: number): ((u: number, v: number) => number) => {
    const g = new Float32Array(f * f);
    for (let i = 0; i < g.length; i++) g[i] = noise3((i % f) * 7.31 + seed, Math.floor(i / f) * 5.17, seed * 3.3);
    const s = (t: number): number => t * t * (3 - 2 * t);
    return (u, v) => {
      const x = u * f, y = v * f;
      const X = Math.floor(x), Y = Math.floor(y);
      const a = s(x - X), b = s(y - Y);
      const at = (i: number, j: number): number => g[(((i % f) + f) % f) + f * (((j % f) + f) % f)];
      return (at(X, Y) * (1 - a) + at(X + 1, Y) * a) * (1 - b) + (at(X, Y + 1) * (1 - a) + at(X + 1, Y + 1) * a) * b;
    };
  };
  const n6 = grid(1, 6), n14 = grid(2, 14), n34 = grid(3, 34), n80 = grid(4, 80), w5 = grid(5, 5), c7 = grid(6, 7), c13 = grid(7, 13), sp = grid(8, 128);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S;
      const wob = (w5(u, v) - 0.5) * 0.14;
      const bed = 0.5 + 0.5 * Math.sin((v + wob) * Math.PI * 2 * 7);
      const grain = n14(u, v) * 0.35 + n34(u, v) * 0.35 + n80(u, v) * 0.3;
      // Risse: schmale Täler dort, wo gestörtes Rauschen die Mitte kreuzt
      // – und nur streckenweise, sonst umschließen sie den Stein wie Adern
      const rough = (n34(u, v) - 0.5) * 0.07;
      const part = Math.min(1, Math.max(0, (n6(v, u) - 0.5) * 5)), part2 = Math.min(1, Math.max(0, (n6(1 - u, v) - 0.45) * 4));
      const crack = 1 - (1 - Math.min(1, Math.abs(c7(u + wob * 0.5, v) - 0.5 + rough) * 22)) * 0.85 * part - (1 - Math.min(1, Math.abs(c13(u, v + wob * 0.4) - 0.5 + rough) * 14)) * 0.5 * part2;
      const i = (y * S + x) * 4;
      data[i] = 255 * Math.min(1, Math.max(0, (0.12 + 0.62 * grain + 0.2 * bed) * (0.4 + 0.6 * Math.max(0, crack))));
      data[i + 1] = 255 * n6(u, v);
      data[i + 2] = 255 * (n34(u, v) * 0.5 + sp(u, v) * 0.5);
      data[i + 3] = 255;
    }
  tex = new THREE.DataTexture(data, S, S);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function patchStone(sh: THREE.WebGLProgramParametersWithUniforms): void {
  sh.uniforms.uStone = { value: stoneTexture() };
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vStoneP;\nvarying vec3 vStoneN;\nvarying float vStoneUp;')
    .replace(
      '#include <project_vertex>',
      /* glsl */ `#include <project_vertex>
      {
        #ifdef USE_INSTANCING
          mat3 stM = mat3(modelMatrix * instanceMatrix);
        #else
          mat3 stM = mat3(modelMatrix);
        #endif
        // Maßstab der Instanz einrechnen, aber mit dem Stein drehen: die Körnung bleibt überall gleich fein
        vec3 sc = vec3(length(stM[0]), length(stM[1]), length(stM[2]));
        #ifdef USE_INSTANCING
          vec3 off = instanceMatrix[3].xyz * 0.37;
        #else
          vec3 off = vec3(0.0);
        #endif
        vStoneP = position * sc + off;
        vStoneN = normal / sc;
        vStoneUp = normalize(stM * (normal / (sc * sc))).y;
      }`,
    );
  sh.fragmentShader = sh.fragmentShader
    .replace(
      '#include <common>',
      /* glsl */ `#include <common>
uniform sampler2D uStone;
varying vec3 vStoneP;
varying vec3 vStoneN;
varying float vStoneUp;
vec3 stoneAt(vec3 p) {
  vec3 w = abs(vStoneN);
  w = w * w;
  w = w * w;
  w /= max(w.x + w.y + w.z, 1e-5);
  p *= 0.42;
  return texture2D(uStone, p.zy).rgb * w.x + texture2D(uStone, p.xz).rgb * w.y + texture2D(uStone, p.xy).rgb * w.z;
}
float stoneH, stoneMoss;`,
    )
    .replace(
      '#include <color_fragment>',
      /* glsl */ `#include <color_fragment>
{
  vec3 s = stoneAt(vStoneP);
  stoneH = s.r;
  vec3 c = diffuseColor.rgb * mix(0.52, 1.42, s.r) * mix(vec3(0.94, 0.97, 1.04), vec3(1.08, 1.0, 0.9), s.g);
  // Moos: oben, in Mulden dichter, mit ausgefranstem Rand
  float up = vStoneUp + (s.g - 0.5) * 0.9 + (s.b - 0.5) * 0.5 - s.r * 0.25;
  stoneMoss = smoothstep(0.52, 0.78, up);
  vec3 moss = mix(vec3(0.085, 0.125, 0.03), vec3(0.2, 0.26, 0.07), s.b);
  diffuseColor.rgb = mix(c, moss, stoneMoss * 0.9);
}`,
    )
    .replace(
      '#include <normal_fragment_maps>',
      /* glsl */ `#include <normal_fragment_maps>
{
  vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
  float hs = mix(0.075, 0.03, stoneMoss);
  float hx = (stoneAt(vStoneP + dFdx(vStoneP)).r - stoneH) * hs, hy = (stoneAt(vStoneP + dFdy(vStoneP)).r - stoneH) * hs;
  vec3 r1 = cross(dy, normal), r2 = cross(normal, dx);
  float det = dot(dx, r1);
  vec3 n2 = abs(det) * normal - sign(det) * (hx * r1 + hy * r2);
  float l = dot(n2, n2);
  if (l > 1e-20) normal = n2 / sqrt(l);
}`,
    );
}
