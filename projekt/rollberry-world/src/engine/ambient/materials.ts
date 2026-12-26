import * as THREE from 'three';

/**
 * Gemeinsame Materialien der lebendigen Welt. Alle eigenen Shader unterstützen Nebel, Tone-Mapping
 * und Ausgabe-Farbraum wie die übrigen Materialien.
 */

const POINTS_VS = /* glsl */ `
attribute float aSize;
attribute vec4 aColor;
varying vec4 vColor;
uniform float uScale;
uniform float uMinPx;
#include <fog_pars_vertex>
void main() {
  vColor = aColor;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  gl_PointSize = clamp(aSize * uScale / max(0.05, -mvPosition.z), uMinPx, 96.0);
  if (aColor.a <= 0.002) gl_PointSize = 0.0;
  #include <fog_vertex>
}`;

const POINTS_FS = /* glsl */ `
varying vec4 vColor;
uniform float uSoft;
#include <fog_pars_fragment>
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r = dot(c, c);
  if (r > 1.0) discard;
  // weicher Rand; uSoft = 1 → Wölkchen, 0 → kompakter Tropfen/Glühpunkt mit hellem Kern
  float a = mix(pow(1.0 - r, 1.6) * 1.25, smoothstep(1.0, 0.0, r) * (0.55 + 0.45 * smoothstep(0.35, 0.0, r)), 1.0 - uSoft);
  gl_FragColor = vec4(vColor.rgb, vColor.a * a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export interface PointsMaterialOptions {
  additive?: boolean;
  /** 1 = weiche Wolke (Staub, Atem), 0 = kompakter Punkt (Glühwürmchen, Tropfen) */
  soft?: number;
  /** Nebel anwenden (Glühwürmchen leuchten durch den Nebel etwas hindurch → false) */
  fog?: boolean;
  /** Mindestgröße in Pixeln (kleine Lichtpunkte bleiben sichtbar) */
  minPx?: number;
}

/** Punkt-Sprites mit Größe in Metern (Attribute aSize, aColor rgba) */
export function createPointsMaterial(o: PointsMaterialOptions = {}): THREE.ShaderMaterial {
  const m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uScale: { value: 500 }, uSoft: { value: o.soft ?? 1 }, uMinPx: { value: o.minPx ?? 0 } }]),
    vertexShader: POINTS_VS,
    fragmentShader: POINTS_FS,
    transparent: true,
    depthWrite: false,
    fog: o.fog ?? true,
    blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  return m;
}

/** Pixel je Meter in 1 m Abstand (für gl_PointSize) – vor dem Rendern aktualisieren */
export function pointScale(camera: THREE.Camera, viewportHeight: number): number {
  const pc = camera as THREE.PerspectiveCamera;
  if (!pc.isPerspectiveCamera) return viewportHeight;
  return viewportHeight / (2 * Math.tan(THREE.MathUtils.degToRad(pc.fov) / 2));
}

/**
 * Flügelschlag per Instanz-Attribut `aFlap` (x = Anheben der Flügelspitzen als tan(Winkel), y = Anlegen 0..1).
 * Die Geometrie trägt `aWing` (0 = Rumpf, 1 = Flügel).
 */
export function createFlapMaterial(color: THREE.ColorRepresentation, key: string, extra: THREE.MeshLambertMaterialParameters = {}): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, ...extra });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aWing;\nattribute vec2 aFlap;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        if (aWing > 0.5) {
          transformed.x *= mix(1.0, 0.18, aFlap.y);
          transformed.z -= abs(transformed.x) * aFlap.y * 0.6;
          transformed.y += abs(transformed.x) * aFlap.x;
        }`,
      );
    // Deckung 0 = schnell und klein: kein Verlauf in der Kantenglättung über mehrere Bilder (post/ultra.ts), keine Verdeckung
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a = 0.0;');
  };
  m.customProgramCacheKey = () => `ambient-flap2-${key}`;
  return m;
}

const RIPPLE_VS = /* glsl */ `
attribute float aAge;
varying vec2 vP;
varying float vAge;
#include <fog_pars_vertex>
void main() {
  vP = uv * 2.0 - 1.0;
  vAge = aAge;
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const RIPPLE_FS = /* glsl */ `
varying vec2 vP;
varying float vAge;
uniform vec3 uColor;
uniform float uOpacity;
#include <fog_pars_fragment>
void main() {
  if (vAge <= 0.0 || vAge >= 1.0) discard;
  float r = length(vP);
  float w = 0.05 + 0.1 * vAge;
  float ring = smoothstep(vAge - w, vAge, r) * (1.0 - smoothstep(vAge, vAge + w * 0.6, r));
  float inner = smoothstep(vAge - 0.35, vAge - w, r) * (1.0 - smoothstep(vAge - w, vAge, r)) * 0.35;
  float a = (ring + inner) * (1.0 - vAge) * (1.0 - vAge) * uOpacity;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uColor, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

/** Wellenringe auf Wasser (InstancedMesh, Instanz-Attribut aAge 0..1) */
export function createRippleMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uColor: { value: new THREE.Color(0.85, 0.9, 0.95) }, uOpacity: { value: 0.55 } }]),
    vertexShader: RIPPLE_VS,
    fragmentShader: RIPPLE_FS,
    transparent: true,
    depthWrite: false,
    fog: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}
