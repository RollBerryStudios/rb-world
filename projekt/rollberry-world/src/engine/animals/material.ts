import * as THREE from 'three';
import { noise3 } from './noise';

let furTex: THREE.DataTexture | null = null;

/** kachelbares Fellrauschen: R = Haarstriche längs v, G = krause Locken, B = grobe Flecken (geteilt mit den Monstern) */
export function furTexture(): THREE.DataTexture {
  return (furTex ??= makeFurTexture());
}

function makeFurTexture(): THREE.DataTexture {
  const S = 128;
  const data = new Uint8Array(S * S * 4);
  const tile = (x: number, y: number, px: number, py: number, sd: number): number => {
    // nahtlos: Überblenden an den Rändern
    const u = x / S, v = y / S;
    const n = (a: number, b: number): number => noise3(a * px, b * py, sd);
    return n(u, v) * (1 - u) * (1 - v) + n(u - 1, v) * u * (1 - v) + n(u, v - 1) * (1 - u) * v + n(u - 1, v - 1) * u * v;
  };
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      const strand = tile(x, y, 46, 7, 1) * 0.65 + tile(x, y, 90, 12, 2) * 0.35;
      const curl = 1 - Math.abs(tile(x, y, 13, 13, 3) - 0.5) * 3.2;
      const curl2 = 1 - Math.abs(tile(x, y, 27, 27, 4) - 0.5) * 3.2;
      data[i] = 255 * Math.min(1, Math.max(0, (strand - 0.5) * 1.9 + 0.5));
      data[i + 1] = 255 * Math.min(1, Math.max(0, curl * 0.65 + curl2 * 0.35));
      data[i + 2] = 255 * tile(x, y, 5, 5, 5);
      data[i + 3] = 255;
    }
  const t = new THREE.DataTexture(data, S, S);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

let shared: THREE.MeshStandardMaterial | null = null;

/** gemeinsames Material aller Tiere: Eckenfarben, Fellstruktur aus der Ruhelage (dreiseitig projiziert), Glanz je Stoff */
export function animalMaterial(): THREE.MeshStandardMaterial {
  if (shared) return shared;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  const fur = { value: furTexture() };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFur = fur;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aFinish;\nvarying vec2 vFinish;\nvarying vec3 vRest;\nvarying vec3 vRestN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish = aFinish;\nvRest = position;\nvRestN = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
uniform sampler2D uFur;
varying vec2 vFinish;
varying vec3 vRest;
varying vec3 vRestN;
vec3 furAt(vec3 p) {
  vec3 w = abs(vRestN);
  w = w * w * w;
  w /= max(w.x + w.y + w.z, 1e-4);
  p *= mix(3.6, 3.2, smoothstep(0.6, 1.0, vFinish.y));
  return texture2D(uFur, p.yz).rgb * w.x + texture2D(uFur, p.xz).rgb * w.y + texture2D(uFur, p.xy).rgb * w.z;
}
float furH(vec3 f) {
  return mix(f.r, f.g, smoothstep(0.75, 1.0, vFinish.y));
}
float furHeight;`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
{
  vec3 f = furAt(vRest);
  float curl = smoothstep(0.75, 1.0, vFinish.y);
  furHeight = furH(f);
  float amt = min(vFinish.y, 1.0);
  diffuseColor.rgb *= 1.0 + amt * ((furHeight - 0.55) * mix(0.42, 0.62, curl) + (f.b - 0.5) * 0.22);
}`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.94, 0.16, vFinish.x);')
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
{
  vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
  float hs = 0.006 * min(vFinish.y, 1.0);
  // Gefälle über versetzte Abfragen statt dFdx(Höhe): sonst 2×2-Klötzchen
  float hx = (furH(furAt(vRest + dFdx(vRest))) - furHeight) * hs, hy = (furH(furAt(vRest + dFdy(vRest))) - furHeight) * hs;
  vec3 r1 = cross(dy, normal), r2 = cross(normal, dx);
  float det = dot(dx, r1);
  vec3 n2 = abs(det) * normal - sign(det) * (hx * r1 + hy * r2);
  float l = dot(n2, n2);
  if (l > 1e-20) normal = n2 / sqrt(l);
}`,
      );
  };
  m.customProgramCacheKey = () => 'tier-fell';
  shared = m;
  return m;
}
