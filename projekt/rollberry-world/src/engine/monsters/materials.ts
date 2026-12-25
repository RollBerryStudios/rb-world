import * as THREE from 'three';
import { canvasTex } from '../character/materials';
import { furTexture } from '../animals/material';

/**
 * Materialien der Kreaturen (4 Gruppen wie bei den Figuren: 0 matt/Fell, 1 glänzend/Metall, 2 leuchtend, 3 Chitin/Haut).
 * Texturen werden einmal erzeugt und geteilt; Materialien je Kreatur (für die Hervorhebung).
 */

let tex: { fur: THREE.Texture; bone: THREE.Texture; chitin: THREE.Texture; weave: THREE.Texture } | null = null;

function rnd(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function textures() {
  if (tex) return tex;
  // Fell: kurze Haarsträhnen entlang v (Körperachse)
  const fur = canvasTex(128, (ctx, s) => {
    ctx.fillStyle = '#b4b4b4';
    ctx.fillRect(0, 0, s, s);
    const r = rnd(7);
    for (let i = 0; i < 1500; i++) {
      const x = r() * s, y = r() * s;
      const len = 5 + r() * 11;
      const a = (r() - 0.5) * 0.5;
      const v = 150 + Math.floor(r() * 105);
      ctx.strokeStyle = `rgb(${v},${v},${v})`;
      ctx.lineWidth = 0.8 + r() * 1.2;
      for (const dx of [-s, 0, s]) {
        for (const dy of [-s, 0, s]) {
          ctx.beginPath();
          ctx.moveTo(x + dx, y + dy);
          ctx.lineTo(x + dx + Math.sin(a) * len, y + dy + Math.cos(a) * len);
          ctx.stroke();
        }
      }
    }
  });
  // Knochen: feine Poren und Haarrisse
  const bone = canvasTex(128, (ctx, s) => {
    ctx.fillStyle = '#d0d0d0';
    ctx.fillRect(0, 0, s, s);
    const r = rnd(11);
    for (let i = 0; i < 700; i++) {
      const v = 150 + Math.floor(r() * 90);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.beginPath();
      ctx.arc(r() * s, r() * s, 0.6 + r() * 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(90,90,90,0.55)';
    for (let i = 0; i < 14; i++) {
      let x = r() * s, y = r() * s;
      ctx.lineWidth = 0.6 + r() * 0.6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let k = 0; k < 5; k++) {
        x += (r() - 0.5) * 14;
        y += r() * 10;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  });
  // Chitin: unregelmäßige Platten mit hellen Kanten
  const chitin = canvasTex(128, (ctx, s) => {
    ctx.fillStyle = '#a0a0a0';
    ctx.fillRect(0, 0, s, s);
    const r = rnd(5);
    for (let i = 0; i < 60; i++) {
      const x = r() * s, y = r() * s, rad = 6 + r() * 12;
      const g = ctx.createRadialGradient(x, y, 1, x, y, rad);
      g.addColorStop(0, '#e0e0e0');
      g.addColorStop(0.8, '#a8a8a8');
      g.addColorStop(1, '#707070');
      ctx.fillStyle = g;
      for (const dx of [-s, 0, s]) for (const dy of [-s, 0, s]) {
        ctx.beginPath();
        ctx.arc(x + dx, y + dy, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
  // Gewebe (Leinen/Wolle, grob) für Stoffreste der Skelette
  const weave = canvasTex(64, (ctx, sz) => {
    const img = ctx.createImageData(sz, sz);
    const r = rnd(13);
    for (let y = 0; y < sz; y++) {
      for (let x = 0; x < sz; x++) {
        const w = ((x >> 1) + (y >> 1)) % 2 ? 1 : 0;
        const v = 115 + w * 65 + Math.floor((r() - 0.5) * 50);
        const k = (y * sz + x) * 4;
        img.data[k] = img.data[k + 1] = img.data[k + 2] = v;
        img.data[k + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  });
  tex = { fur, bone, chitin, weave };
  return tex;
}

// ───────────────────────────── Oberflächenkanal (SURF) ─────────────────────────────

/**
 * Feinstruktur je Oberflächenkanal (Vertexattribut `surface`, siehe SURF in meshBuilder.ts) in EINEM Material:
 * Stärke der Farbtextur, Stärke des Reliefs und Rauheit. Fell, Schuppen und Stoff bleiben wie bisher; Haut, Horn,
 * Krallen, Zähne, Augen, Lippen, Knochen und Metall bekommen eigene Werte. Kein zusätzlicher Drawcall, ein
 * gemeinsames Shaderprogramm für alle Kreaturen (Programmschlüssel unabhängig vom Exemplar).
 */
const SURF_GLSL = /* glsl */ `
varying float rbcSurf;
uniform vec3 uRim;
// x = Farbtextur-Anteil, y = Relief-Anteil, z = Rauheit (< 0: Materialwert)
vec3 rbcParams(float s) {
  if (s < 0.5) return vec3(1.0, 1.0, -1.0);   // cloth
  if (s < 1.5) return vec3(0.3, 0.35, 0.6);   // skin
  if (s < 2.5) return vec3(1.0, 0.8, 0.75);   // hair
  if (s < 3.5) return vec3(0.45, 0.7, 0.68);  // leather
  if (s < 4.5) return vec3(0.0, 0.35, 0.4);   // metal
  if (s < 5.5) return vec3(0.6, 0.8, 0.8);    // wood
  if (s < 6.5) return vec3(0.0, 0.0, 0.08);   // eye
  if (s < 7.5) return vec3(0.1, 0.15, 0.42);  // lip
  if (s < 8.5) return vec3(0.12, 0.25, 0.36); // horn (Krallen, Hörner)
  if (s < 9.5) return vec3(1.0, 1.0, -1.0);   // fur
  if (s < 10.5) return vec3(1.0, 1.0, -1.0);  // scales / Chitin
  if (s < 11.5) return vec3(0.7, 1.0, 0.85);  // stone
  return vec3(0.55, 1.0, 0.62);               // bone
}
`;

let normalChunk: string | null = null;
function surfNormalChunk(): string {
  if (normalChunk === null) {
    const src = THREE.ShaderChunk.normal_fragment_maps;
    normalChunk = src.includes('dHdxy_fwd()') ? src.replace('dHdxy_fwd()', '( dHdxy_fwd() * rbcK.y )') : src;
  }
  return normalChunk;
}

/** Oberflächenkanal + Randlicht-Hervorhebung (gleiche Formel wie die Figuren) in ein Standardmaterial einbauen */
function surfaceShading(m: THREE.MeshStandardMaterial): { value: THREE.Color } {
  const u = { value: new THREE.Color(0, 0, 0) };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRim = u;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float surface;\nvarying float rbcSurf;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nrbcSurf = surface;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + SURF_GLSL)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nvec3 rbcK = rbcParams(rbcSurf);')
      .replace(
        '#include <map_fragment>',
        '#ifdef USE_MAP\n vec4 sampledDiffuseColor = texture2D( map, vMapUv );\n diffuseColor.rgb *= mix( vec3( 0.8 ), sampledDiffuseColor.rgb, rbcK.x );\n#endif',
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif ( rbcK.z >= 0.0 ) roughnessFactor = rbcK.z;')
      .replace('#include <normal_fragment_maps>', surfNormalChunk())
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n{ float fr = 1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0); totalEmissiveRadiance += uRim * (0.03 + 1.3 * pow(fr, 2.6)); }',
      );
  };
  m.customProgramCacheKey = () => 'rollberry-creature-surf-1';
  return u;
}

/**
 * Fell der geformten Vierbeiner: Haarstriche aus der Ruhelage (dreiseitig projiziert) statt aus Texturkoordinaten –
 * ohne Nähte, ohne Verzerrung. Die erste Texturkoordinate dreht den Strich: 0 = längs des Rumpfs (z), 1 = abwärts (Läufe, Kragen).
 * Streiflicht bekommt einen weichen Schimmer, wie ihn abstehende Haarspitzen geben.
 */
const FUR_GLSL = /* glsl */ `
varying vec3 vRest;
varying vec3 vRestN;
varying float vFurDir;
uniform sampler2D uFur;
float furHeight;
float furAt(vec3 p) {
  vec3 w = abs(vRestN);
  w = w * w * w;
  w /= max(w.x + w.y + w.z, 1e-4);
  p *= 8.5;
  float d = clamp(vFurDir, 0.0, 1.0);
  float a = mix(texture2D(uFur, p.yz).r, texture2D(uFur, p.zy).r, d);
  return a * w.x + texture2D(uFur, p.xz).r * w.y + texture2D(uFur, p.xy).r * w.z;
}
`;

function furShading(m: THREE.MeshStandardMaterial): { value: THREE.Color } {
  const u = surfaceShading(m);
  const base = m.onBeforeCompile;
  const fur = { value: furTexture() };
  m.onBeforeCompile = (sh, r) => {
    base.call(m, sh, r);
    sh.uniforms.uFur = fur;
    sh.vertexShader = sh.vertexShader
      .replace('varying float rbcSurf;', 'varying float rbcSurf;\nvarying vec3 vRest;\nvarying vec3 vRestN;\nvarying float vFurDir;')
      .replace('rbcSurf = surface;', 'rbcSurf = surface;\nvRest = position;\nvRestN = normal;\nvFurDir = uv.x;');
    sh.fragmentShader = sh.fragmentShader
      .replace('vec3 rbcParams(float s) {', FUR_GLSL + '\nvec3 rbcParams(float s) {')
      .replace(/#ifdef USE_MAP\n vec4 sampledDiffuseColor[\s\S]*?#endif/, 'furHeight = furAt(vRest);\ndiffuseColor.rgb *= 1.0 + rbcK.x * (furHeight - 0.5) * 0.46;')
      .replace(
        surfNormalChunk(),
        /* glsl */ `{
  vec3 fdx = dFdx(-vViewPosition), fdy = dFdy(-vViewPosition);
  float hs = 0.0026 * rbcK.y;
  float hx = (furAt(vRest + dFdx(vRest)) - furHeight) * hs, hy = (furAt(vRest + dFdy(vRest)) - furHeight) * hs;
  vec3 r1 = cross(fdy, normal), r2 = cross(normal, fdx);
  float det = dot(fdx, r1);
  vec3 n2 = abs(det) * normal - sign(det) * (hx * r1 + hy * r2);
  float l = dot(n2, n2);
  if (l > 1e-20) normal = n2 / sqrt(l);
  float ff = 1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
  if (rbcSurf > 8.5 && rbcSurf < 9.5) diffuseColor.rgb *= 1.0 + 0.55 * ff * ff * ff;
}`,
      );
  };
  m.customProgramCacheKey = () => 'rollberry-creature-fur-1';
  return u;
}

export interface CreatureMaterials {
  list: THREE.Material[];
  rim: { value: THREE.Color }[];
  /** Grundfarbe (Tönung je Exemplar) */
  tint(c: THREE.Color): void;
}

export type MaterialSet = 'fur' | 'chitin';

export function createCreatureMaterials(set: MaterialSet): CreatureMaterials {
  const t = textures();
  const matte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, map: t.fur, bumpMap: t.fur, bumpScale: 0.8 });
  const glossy = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.05 });
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: true });
  const fourth = set === 'chitin'
    ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.12, map: t.chitin, bumpMap: t.chitin, bumpScale: 0.9 })
    : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0, bumpMap: t.bone, bumpScale: 0.5 });
  matte.name = 'creature-fur';
  glossy.name = 'creature-gloss';
  glow.name = 'creature-glow';
  fourth.name = set === 'chitin' ? 'creature-chitin' : 'creature-skin';
  const rim = [set === 'fur' ? furShading(matte) : surfaceShading(matte), surfaceShading(glossy), surfaceShading(fourth)];
  return {
    list: [matte, glossy, glow, fourth],
    rim,
    tint(c: THREE.Color) {
      matte.color.copy(c);
      fourth.color.copy(c);
    },
  };
}

/**
 * Materialien der Skelette: Gruppe 0 Knochen (Poren-Relief, Kanal bone), 1 Metall der Figuren (Waffen, rostige
 * Rüstung), 2 Leuchten, 3 Stoff/Leder (Gewebe-Relief). Knochen und Stoff werten den Oberflächenkanal aus.
 */
export function createBoneMaterials(metal: THREE.Material, glow: THREE.Material, metalRim: { value: THREE.Color }): { list: THREE.Material[]; rim: { value: THREE.Color }[] } {
  const t = textures();
  const bone = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0, bumpMap: t.bone, bumpScale: 0.8 });
  bone.name = 'skeleton-bone';
  const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, bumpMap: t.weave, bumpScale: 0.8 });
  cloth.name = 'skeleton-cloth';
  return { list: [bone, metal, glow, cloth], rim: [surfaceShading(bone), metalRim, surfaceShading(cloth)] };
}

/** Knochen-Textur für Skelette (Bump der matten Gruppe) */
export function boneTexture(): THREE.Texture {
  return textures().bone;
}
