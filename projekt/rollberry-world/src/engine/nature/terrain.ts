import * as THREE from 'three';
import type { GroundInfo } from './ground';
import { SLOPE_RANGE } from '../builders/surfaceData';
import { GROUND_NEAR, GROUND_TILT, groundDetailReady, groundTex } from './groundTex';
import { terrainDetailTexture } from './textures';
import type { Quality } from './uniforms';

/**
 * Terrain-Mesh exakt aus dem Höhenraster (identisch zu `hf.heightAt`), Vertexfarben je Bodenart
 * und eine kachelnde Detailtextur (Gras-/Erdmuster) nur in Kameranähe.
 *
 * Leistung (PERF2):
 * - Die großflächige Makro-Helligkeitsvariation (früher eine Texturabfrage je Pixel) ist in die Vertexfarben
 *   eingebacken – sie ändert sich erst über viele Meter, das 2-m-Raster bildet sie unverändert ab.
 * - Das feine Detailmuster wird nur bis `DETAIL[q].far` abgefragt und davor weich zum Mittelwert der Textur
 *   ausgeblendet (dorthin mittelt die Mipmap ohnehin). Fernes Gelände kostet damit keine Detail-Abfragen.
 *   Hoch: zwei Maßstäbe, Mittel: einer, Niedrig: keiner (eigene Shader-Variante je Qualität).
 * - LOOK N2: Nur bei „Hoch“ und nur im Detailbereich zusätzlich feine Blütentupfer in Wiesen (Attribut `aFlora`,
 *   ohne weitere Texturabfrage – nutzt die schon gelesenen Detailwerte) und eine leichte gelb-/blaugrüne Fleckung.
 * - 6×6 Kacheln mit gemeinsamen Vertex-Puffern und je eigener Hüllkugel → Frustum-Culling je Kachel.
 *   Gröbere Fernstufen (jeder 2./4. Rasterpunkt, Ränder per Fächer rissfrei) wurden gemessen und verworfen:
 *   an Felswänden weicht das grobe Netz bis zu 35–60 m ab (Streifen, Durchdringung mit der Bergkulisse), und
 *   nur ≈ 7 von 36 Kacheln wären fehlerarm (< 0,35 m) – Ersparnis < 15 k Dreiecke (≈ 2 %).
 */
export interface TerrainHandle {
  readonly group: THREE.Group;
  setQuality(q: Quality): void;
  dispose(): void;
}

/** Kacheln je Achse (Rasterzellen je Achse müssen durch diese Zahl teilbar sein) */
export const TERRAIN_TILES = 6;

/** Detailmuster je Qualität: Zahl der Maßstäbe, Ausblendbereich (m), Anisotropie */
const DETAIL: Record<Quality, { scales: 0 | 1 | 2; near: number; far: number; aniso: number }> = {
  ultra: { scales: 2, near: 40, far: 62, aniso: 16 },
  high: { scales: 2, near: 22, far: 34, aniso: 8 },
  medium: { scales: 1, near: 14, far: 24, aniso: 4 },
  low: { scales: 0, near: 0, far: 0, aniso: 1 },
};

/** Makrowert (0..1, Kanal B der Detailtextur) wie früher im Shader: Abtastung bei xz·0.021 + (0.13, 0.71) */
function macroSampler(tex: THREE.DataTexture): (x: number, z: number) => number {
  const img = tex.image as { data: Uint8Array; width: number };
  const S = img.width;
  const d = img.data;
  return (x, z) => {
    const u = (x * 0.021 + 0.13) * S - 0.5;
    const v = (z * 0.021 + 0.71) * S - 0.5;
    const iu = Math.floor(u), iv = Math.floor(v);
    const fu = u - iu, fv = v - iv;
    const x0 = ((iu % S) + S) % S, x1 = (x0 + 1) % S;
    const y0 = ((iv % S) + S) % S, y1 = (y0 + 1) % S;
    const a = d[(y0 * S + x0) * 4 + 2], b = d[(y0 * S + x1) * 4 + 2];
    const c = d[(y1 * S + x0) * 4 + 2], e = d[(y1 * S + x1) * 4 + 2];
    return (a + (b - a) * fu + (c - a) * fv + (a - b - c + e) * fu * fv) / 255;
  };
}

/** Mittelwerte der Muster (x = Erde/G, y = Gras/R): Zielwert der Ausblendung (= kleinste Mipmap) */
function detailMeans(tex: THREE.DataTexture): THREE.Vector2 {
  const d = (tex.image as { data: Uint8Array }).data;
  let r = 0, g = 0;
  const n = d.length / 4;
  for (let i = 0; i < n; i++) {
    r += d[i * 4];
    g += d[i * 4 + 1];
  }
  return new THREE.Vector2(g / n / 255, r / n / 255);
}

/**
 * Indexliste einer Kachel (Zellen [cx0, cx0+cells) × [cz0, cz0+cells)) im Raster mit `res` Punkten je Achse,
 * gleiche Diagonale wie `hf.triangulation()` (Normale nach oben).
 */
export function terrainTileIndices(res: number, cx0: number, cz0: number, cells: number): number[] {
  const out: number[] = [];
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const a = (cz0 + j) * res + cx0 + i;
      const b = a + 1, c = a + res, d = c + 1;
      out.push(a, c, b, b, c, d);
    }
  }
  return out;
}

const TERRAIN_VERT_HEAD = /* glsl */ `
attribute float aDetail;
varying float vDetail;
#if TERRAIN_DETAIL > 1
attribute float aFlora;
varying float vFlora;
#endif
varying vec2 vTerrXZ;
varying vec3 vTerrPN;
varying float vTerrD;
`;

const TERRAIN_FRAG_HEAD = /* glsl */ `
uniform sampler2D uDetailTex;
uniform vec2 uDetailFar;
uniform vec2 uDetailMean;
varying float vDetail;
#if TERRAIN_DETAIL > 1
varying float vFlora;
#endif
varying vec2 vTerrXZ;
varying vec3 vTerrPN;
varying float vTerrD;
`;

/*
 * Detail im Fragment-Shader. Die Verzweigungen sparen die Abfragen ganz, wo kein Pixel eines Blocks sie braucht
 * (fernes Gelände, flache Flächen). Abfragen mit impliziten Ableitungen innerhalb der Verzweigung sind hier
 * unbedenklich: an der Grenze der Verzweigung ist das Gewicht des Ergebnisses bereits 0 (Ausblendung bzw.
 * steep → 0). `textureGrad` wäre korrekter, ist aber deutlich teurer (gemessen in SwiftShader: +35 %).
 */
const TERRAIN_FRAG_DETAIL = /* glsl */ `
{
  float det = mix(uDetailMean.x, uDetailMean.y, vDetail);
  #if TERRAIN_DETAIL > 0
  if (vTerrD < uDetailFar.y) {
    vec4 dA = texture2D(uDetailTex, vTerrXZ * 0.31);
    #if TERRAIN_DETAIL > 1
    vec4 dB = texture2D(uDetailTex, vTerrXZ * 0.83 + vec2(0.37, 0.11));
    float grassPat = dA.r * 0.65 + dB.r * 0.35;
    float soilPat = dA.g * 0.7 + dB.g * 0.3;
    #else
    float grassPat = dA.r;
    float soilPat = dA.g;
    #endif
    float nearW = 1.0 - smoothstep(uDetailFar.x, uDetailFar.y, vTerrD);
    det = mix(det, mix(soilPat, grassPat, vDetail), nearW);
    #if TERRAIN_DETAIL > 1
    // LOOK N2 (nur Hoch, nah): Grasfarbe leicht fleckig (gelb-/blaugrün) und feine Blütentupfer in Wiesen
    diffuseColor.rgb *= 1.0 + vec3(0.05, 0.0, -0.06) * (dB.b - 0.5) * vDetail * nearW;
    float fl = vFlora * nearW;
    if (TERRAIN_NEAR == 0 && fl > 0.02) {
      float spot = smoothstep(0.71, 0.77, dA.a) * smoothstep(0.3, 0.6, dB.r);
      vec3 fc = dA.b > 0.62 ? vec3(0.92, 0.78, 0.22) : dA.b < 0.4 ? vec3(0.62, 0.48, 0.86) : vec3(0.93, 0.92, 0.86);
      diffuseColor.rgb = mix(diffuseColor.rgb, fc * 0.75, spot * fl);
    }
    #endif
  }
  #endif
  #if TERRAIN_NEAR
  // 3.4: Halme, Krume und Kiesel aus der Nähe; wo Gras und Erde sich mischen, entscheidet ihre Höhe
  float nearG = 1.0 - smoothstep(16.0, 30.0, vTerrD);
  if (nearG > 0.0) {
    vec4 gn = groundNear(vTerrXZ);
    float edge = 4.0 * vDetail * (1.0 - vDetail);
    float gs = clamp(vDetail + (gn.r - gn.g) * 1.6 * edge, 0.0, 1.0);
    det += nearG * mix((gn.g - 0.5) * 1.4, (gn.r - 0.5) * 2.1, gs);
    diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(1.12, 0.96, 0.84), vec3(0.9, 1.05, 0.88), gs), edge * nearG);
    // Blüten: höchstens eine je Zelle, fünf Blätter und gelbe Mitte
    float bl = vFlora * nearG;
    if (bl > 0.02) {
      vec2 cell = floor(vTerrXZ * 3.6), q = fract(vTerrXZ * 3.6) - 0.5;
      vec4 r = fract(sin(vec4(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)), dot(cell, vec2(419.2, 371.9)), dot(cell, vec2(73.7, 157.3)))) * 43758.5453);
      q -= (r.xy - 0.5) * 0.66;
      float rad = 0.055 + 0.055 * r.z, d = length(q);
      float leaf = rad * (0.74 + 0.26 * cos(5.0 * atan(q.y, q.x) + r.w * 6.28)), px = max(fwidth(vTerrXZ.x) + fwidth(vTerrXZ.y), 0.002) * 3.6;
      vec3 fc = r.z > 0.7 ? vec3(0.86, 0.66, 0.12) : r.z < 0.22 ? vec3(0.44, 0.34, 0.74) : vec3(0.84, 0.83, 0.76);
      float on = step(r.w, bl * 0.8) * (1.0 - smoothstep(leaf - px, leaf + px, d));
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.72, 0.5, 0.08), fc * (0.72 + 0.28 * d / rad), smoothstep(rad * 0.22, rad * 0.34, d)), on);
    }
    terrSl = (gn.ba * 2.0 - 1.00392) * ${SLOPE_RANGE.toFixed(1)} * (1.0 - gs) * nearG;
  }
  #endif
  float detF = 0.70 + 0.62 * det;
  diffuseColor.rgb *= detF;
  // Felswände: seitliche Projektion mit horizontalen Schichten statt gestreckter Draufsicht
  float steep = smoothstep(0.8, 0.55, vTerrPN.y);
  if (steep > 0.001) {
    float side = vTerrPN.z > 0.0 ? vTerrXZ.y : vTerrXZ.x;
    vec2 sUV = vec2(side * 0.07, vTerrPN.x * 0.15);
    vec4 r1 = texture2D(uDetailTex, sUV);
    // feine Schichtung nur nah (fern: Mittelwert, wie ihn die Mipmap liefern würde)
    float fineG = uDetailMean.x;
    #if TERRAIN_DETAIL > 1
    if (vTerrD < uDetailFar.y) {
      vec4 r2 = texture2D(uDetailTex, sUV * vec2(3.1, 2.3) + 0.5);
      fineG = mix(r2.g, fineG, smoothstep(uDetailFar.x, uDetailFar.y, vTerrD));
    }
    #endif
    float fine = 0.22 * (fineG - 0.5);
    float strata = 0.8 + 0.32 * r1.b + fine + 0.05 * sin(vTerrPN.x * 1.3 + r1.a * 6.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb / max(0.6, detF) * strata, steep);
  }
  // Grasspitzen leicht gelblich, tiefe Stellen bläulich-dunkel
  diffuseColor.rgb += vec3(0.020, 0.018, -0.012) * (det - 0.5) * vDetail;
}
`;

function createTerrainMaterial(q: Quality, detailTex: THREE.DataTexture, mean: THREE.Vector2): {
  material: THREE.MeshLambertMaterial;
  setQuality(q: Quality): void;
} {
  const far = { value: new THREE.Vector2() };
  const meanU = { value: mean };
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  let cur: Quality = q;
  /** Nahstruktur nur auf den Stufen mit zwei Maßstäben */
  const near = () => (DETAIL[cur].scales > 1 && groundDetailReady() ? 1 : 0);
  const apply = (nq: Quality) => {
    cur = nq;
    const d = DETAIL[nq];
    far.value.set(d.near, d.far);
    mat.defines = { TERRAIN_DETAIL: d.scales };
    if (detailTex.anisotropy !== d.aniso) {
      detailTex.anisotropy = d.aniso;
      detailTex.needsUpdate = true;
    }
    mat.needsUpdate = true;
  };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uDetailTex = { value: detailTex };
    sh.uniforms.uDetailFar = far;
    sh.uniforms.uDetailMean = meanU;
    sh.uniforms.uGroundNear = { value: groundTex.detail };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${TERRAIN_VERT_HEAD}`)
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvDetail = aDetail;\n#if TERRAIN_DETAIL > 1\nvFlora = aFlora;\n#endif\nvTerrXZ = position.xz;\nvTerrPN = vec3(position.y, normal.y, abs(normal.x) - abs(normal.z));',
      )
      .replace('#include <project_vertex>', '#include <project_vertex>\nvTerrD = length(mvPosition.xyz);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n#define TERRAIN_NEAR ${near()}\n${TERRAIN_FRAG_HEAD}vec2 terrSl = vec2(0.0);\n${GROUND_NEAR}${GROUND_TILT}`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n#if TERRAIN_NEAR\nnormal = groundTilt(normal, terrSl);\n#endif')
      .replace('#include <color_fragment>', `#include <color_fragment>\n${TERRAIN_FRAG_DETAIL}`)
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a = 0.35;'); // Anteil der Umgebungsverdeckung
  };
  mat.customProgramCacheKey = () => `nature-terrain-${DETAIL[cur].scales}-${near()}`;
  apply(q);
  return { material: mat, setQuality: apply };
}

export function buildTerrain(info: GroundInfo, quality: Quality = 'high'): TerrainHandle {
  const hf = info.hf;
  const res = hf.res;
  const { positions, indices } = hf.triangulation();
  const detailTex = terrainDetailTexture();
  // Vertexfarben mit eingebackener Makrovariation (eigene Kopie: info.color nutzen Gras/Streuung weiter)
  const macro = macroSampler(detailTex);
  const color = new Float32Array(info.color.length);
  for (let i = 0; i < res * res; i++) {
    const f = 0.84 + 0.32 * macro(positions[i * 3], positions[i * 3 + 2]);
    color[i * 3] = info.color[i * 3] * f;
    color[i * 3 + 1] = info.color[i * 3 + 1] * f;
    color[i * 3 + 2] = info.color[i * 3 + 2] * f;
  }
  // Normalen aus dem Gesamtnetz (an Kachelrändern stetig)
  const full = new THREE.BufferGeometry();
  full.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  full.setIndex(new THREE.BufferAttribute(indices, 1));
  full.computeVertexNormals();
  const posAttr = full.getAttribute('position') as THREE.BufferAttribute;
  const nrmAttr = full.getAttribute('normal') as THREE.BufferAttribute;
  const colAttr = new THREE.BufferAttribute(color, 3);
  const detAttr = new THREE.BufferAttribute(info.detail, 1);
  const floraAttr = new THREE.BufferAttribute(info.flora, 1);
  const cellsPer = (res - 1) / TERRAIN_TILES;

  const mat = createTerrainMaterial(quality, detailTex, detailMeans(detailTex));
  const group = new THREE.Group();
  group.name = 'nature.terrain';
  group.matrixAutoUpdate = false;
  const big = res * res > 65535;
  const geos: THREE.BufferGeometry[] = [];
  const v = new THREE.Vector3();
  for (let tz = 0; tz < TERRAIN_TILES; tz++) {
    for (let tx = 0; tx < TERRAIN_TILES; tx++) {
      const cx0 = tx * cellsPer, cz0 = tz * cellsPer;
      const idx = terrainTileIndices(res, cx0, cz0, cellsPer);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', posAttr);
      g.setAttribute('normal', nrmAttr);
      g.setAttribute('color', colAttr);
      g.setAttribute('aDetail', detAttr);
      g.setAttribute('aFlora', floraAttr);
      g.setIndex(new THREE.BufferAttribute(big ? new Uint32Array(idx) : new Uint16Array(idx), 1));
      // Hülle nur über die Punkte der Kachel
      const box = new THREE.Box3();
      for (let iz = cz0; iz <= cz0 + cellsPer; iz++) for (let ix = cx0; ix <= cx0 + cellsPer; ix++) box.expandByPoint(v.fromBufferAttribute(posAttr, iz * res + ix));
      g.boundingBox = box;
      g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      geos.push(g);
      const mesh = new THREE.Mesh(g, mat.material);
      mesh.name = 'nature.terrain';
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      group.add(mesh);
    }
  }

  return {
    group,
    setQuality(q: Quality) {
      mat.setQuality(q);
    },
    dispose() {
      for (const g of geos) g.dispose();
      mat.material.dispose();
    },
  };
}
