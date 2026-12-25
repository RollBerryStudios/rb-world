import * as THREE from 'three';
import { patchStone } from './stone';
import { natureUniforms } from './uniforms';

/**
 * Vegetationsmaterial: MeshLambertMaterial mit Wind im Vertex-Shader (onBeforeCompile).
 * Geometrie-Attribut `aVeg` (vec2): x = Biegegewicht (0 am Boden … 1 Spitze), y = Tönungsmaske
 * (1 → Instanz-Tönung `aTint` wird angewandt, z. B. Laub/Blüten; 0 → Stamm/Stängel bleibt).
 * Instanz-Attribut `aTint` (vec3, optional). Das gleiche Patch wird auf das Tiefenmaterial
 * (Schatten) angewandt, damit Schatten mitschwingen.
 */
export interface VegOptions {
  key: string;
  /** Biegeamplitude in Metern bei Wind 1 und aVeg.x = 1 */
  amp: number;
  /** Frequenz der Grundschwingung */
  freq?: number;
  /** Flattern der Blätter (m) */
  flutter?: number;
  /** Instanz-Tönung über `aTint` */
  tint?: boolean;
  /** Ausblenden (Schrumpfen) über die Entfernung zum Zentrum `fadeCenter` */
  fade?: { center: THREE.Vector3; near: number; far: number };
  /** Normalen bei doppelseitigen Karten nicht umdrehen (Gras, Farn …) */
  noFlip?: boolean;
  /** einfache „Durchleuchtung“ (Rückseitenlicht) für Laub */
  translucency?: number;
  /** Normale aus Instanz-Attribut `aGroundN` (Weltraum) – Gras wird exakt wie der Boden beleuchtet */
  groundNormal?: boolean;
  /**
   * Ausdünnen mit der Entfernung (nur mit `fade`): Dichte = min(1, (near/d)²); jede Instanz hat eine Schwelle
   * `aRand` (0..1) und schrumpft weich weg, sobald die Dichte darunter fällt. Verbleibende ferne Instanzen
   * werden bis `maxScale` vergrößert (gleiche Bedeckung mit weniger Büscheln). Uniform `uThin` = (near, maxScale).
   */
  thin?: { near: number; maxScale: number };
  /** Anteil der Umgebungsverdeckung im Bild (1 = voll); steht im Alphakanal, siehe post/index.ts */
  ao?: number;
  /** Felsoberfläche: Körnung, Risse und Moos aus `stone.ts` */
  stone?: boolean;
  /** direkt vor der Kamera (m) wegschrumpfen, damit keine Karte das Bild verdeckt */
  clearView?: number;
}

export interface VegMaterials {
  material: THREE.MeshLambertMaterial;
  depth: THREE.MeshDepthMaterial;
  fadeUniform?: { value: THREE.Vector2 };
  thinUniform?: { value: THREE.Vector2 };
}

function patchVertex(src: string, o: VegOptions, withColor: boolean): string {
  const header = /* glsl */ `
    attribute vec2 aVeg;
    ${o.tint ? 'attribute vec3 aTint;' : ''}
    ${o.groundNormal ? 'attribute vec3 aGroundN;' : ''}
    ${o.thin && o.fade ? 'attribute float aRand;\nuniform vec2 uThin;' : ''}
    uniform float uTime;
    uniform float uWind;
    uniform vec2 uWindDir;
    ${o.fade ? 'uniform vec3 uFadeCenter;\nuniform vec2 uFadeRange;' : ''}
  `;
  const begin = /* glsl */ `
    vec3 transformed = vec3(position);
    #ifdef USE_INSTANCING
      mat4 vegM = modelMatrix * instanceMatrix;
    #else
      mat4 vegM = modelMatrix;
    #endif
    vec3 vegO = vegM[3].xyz;
    mat3 vegR = mat3(vegM);
    float vegS2 = max(dot(vegR[0], vegR[0]), 1e-6);
    ${
      o.fade
        ? `float vegD = distance(vegO.xz, uFadeCenter.xz);
           transformed *= 1.0 - smoothstep(uFadeRange.x, uFadeRange.y, vegD);`
        : ''
    }
    ${
      o.thin && o.fade
        ? `float vegDen = min(1.0, uThin.x * uThin.x / max(vegD * vegD, 1e-4));
           transformed *= smoothstep(aRand - 0.07, aRand, vegDen) * min(uThin.y, inversesqrt(max(vegDen, 0.04)));`
        : ''
    }
    ${o.clearView && withColor ? `transformed *= smoothstep(${(o.clearView * 0.45).toFixed(2)}, ${o.clearView.toFixed(2)}, distance(vegO.xz, cameraPosition.xz) + max(0.0, cameraPosition.y - vegO.y - 1.4));` : ''}
    float vegPh = dot(vegO.xz, vec2(0.173, 0.131));
    float vegGust = 0.6 + 0.4 * sin(uTime * 0.37 + vegO.x * 0.023 + vegO.z * 0.017);
    float vegW = uWind * vegGust;
    float vegB = (sin(uTime * ${(o.freq ?? 1.3).toFixed(3)} + vegPh) * 0.5
                + sin(uTime * ${((o.freq ?? 1.3) * 2.37).toFixed(3)} + vegPh * 1.7) * 0.18 + 0.55) * vegW * aVeg.x * ${o.amp.toFixed(4)};
    vec3 vegOff = vec3(uWindDir.x, 0.0, uWindDir.y) * vegB;
    ${
      o.flutter
        ? `vec3 vegP = position * 2.7;
           vegOff += vec3(sin(uTime * 5.1 + vegP.x + vegP.y * 1.3 + vegPh),
                          sin(uTime * 4.3 + vegP.z * 1.1 + vegPh) * 0.6,
                          cos(uTime * 4.7 + vegP.y + vegP.x * 0.7 + vegPh))
                     * ${o.flutter.toFixed(4)} * aVeg.y * (0.35 + vegW) * aVeg.x;`
        : ''
    }
    vegOff.y -= dot(vegOff.xz, vegOff.xz) * 0.35 * aVeg.x;
    transformed += (transpose(vegR) * vegOff) / vegS2;
  `;
  let out = src.replace('#include <common>', `#include <common>\n${header}`).replace('#include <begin_vertex>', begin);
  if (withColor && o.tint) {
    out = out.replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb *= mix(vec3(1.0), aTint, aVeg.y);');
  }
  if (withColor && o.groundNormal) {
    out = out.replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\ntransformedNormal = normalize(mat3(viewMatrix) * aGroundN);');
  }
  return out;
}

/**
 * Lichtanpassung für Laub im Fragment-Shader: `noFlip` behält die (runden) Normalen auch auf Kartenrückseiten,
 * `translucency` lässt einen Anteil des direkten Lichts von hinten durchscheinen.
 */
export function leafFragment(src: string, noFlip: boolean, translucency: number): string {
  let out = src;
  if (noFlip) {
    out = out.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifndef FLAT_SHADED\nnormal = normalize(vNormal);\n#endif');
  }
  if (translucency > 0) {
    out = out.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
        {
          vec3 tl = directionalLights[0].direction;
          float back = max(-dot(normal, tl), 0.0);
          reflectedLight.indirectDiffuse += directionalLights[0].color * back * ${translucency.toFixed(3)} * BRDF_Lambert(diffuseColor.rgb);
        }
        #endif`,
    );
  }
  return out;
}

export function createVegMaterials(o: VegOptions, params: THREE.MeshLambertMaterialParameters): VegMaterials {
  const U = natureUniforms;
  const fadeUniform = o.fade ? { value: new THREE.Vector2(o.fade.near, o.fade.far) } : undefined;
  const fadeCenter = o.fade ? { value: o.fade.center } : undefined;
  const thinUniform = o.thin && o.fade ? { value: new THREE.Vector2(o.thin.near, o.thin.maxScale) } : undefined;
  const bind = (sh: THREE.WebGLProgramParametersWithUniforms) => {
    sh.uniforms.uTime = U.uTime;
    sh.uniforms.uWind = U.uWind;
    sh.uniforms.uWindDir = U.uWindDir;
    if (fadeUniform && fadeCenter) {
      sh.uniforms.uFadeRange = fadeUniform;
      sh.uniforms.uFadeCenter = fadeCenter;
    }
    if (thinUniform) sh.uniforms.uThin = thinUniform;
  };
  const key = `veg-${o.key}-${o.amp}-${o.freq ?? 0}-${o.flutter ?? 0}-${o.tint ? 1 : 0}-${o.fade ? 1 : 0}-${o.noFlip ? 1 : 0}-${o.translucency ?? 0}-${o.groundNormal ? 1 : 0}-${o.thin ? 1 : 0}-${o.clearView ?? 0}-${o.ao ?? 1}-${o.stone ? 1 : 0}`;

  const material = new THREE.MeshLambertMaterial({ vertexColors: true, ...params });
  material.onBeforeCompile = (sh) => {
    bind(sh);
    sh.vertexShader = patchVertex(sh.vertexShader, o, true);
    sh.fragmentShader = leafFragment(sh.fragmentShader, !!o.noFlip, o.translucency ?? 0);
    if (o.stone) patchStone(sh);
    if (o.ao !== undefined) sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>\ngl_FragColor.a = ${o.ao.toFixed(2)};`);
  };
  material.customProgramCacheKey = () => key;

  const depth = new THREE.MeshDepthMaterial({
    map: params.map ?? null,
    alphaTest: params.alphaTest ?? 0,
    side: params.side ?? THREE.FrontSide,
  });
  depth.onBeforeCompile = (sh) => {
    bind(sh);
    sh.vertexShader = patchVertex(sh.vertexShader, o, false);
  };
  depth.customProgramCacheKey = () => `${key}-depth`;
  return { material, depth, fadeUniform, thinUniform };
}
