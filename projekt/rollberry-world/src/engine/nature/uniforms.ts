import * as THREE from 'three';

export type Quality = 'low' | 'medium' | 'high' | 'ultra';

/**
 * Gemeinsame Uniforms der Natur-Shader (Wind, Wasser, Rauch, Wolken).
 *
 * Kopplung Himmel ↔ Wasser/Rauch: `SkySystem.update` schreibt Himmels-, Horizont-, Licht- und
 * Umgebungsfarben hier hinein; `NatureArea.update` schreibt Zeit und Wind. Alle Materialien des
 * Moduls referenzieren dieselben `{ value }`-Objekte – es ist keine weitere Verdrahtung nötig.
 * (Gleiches Objekt auch als `SkySystem.uniforms` erreichbar.)
 */
export const natureUniforms = {
  /** Sekunden (Echtzeit), von NatureArea.update gesetzt */
  uTime: { value: 0 },
  /** Windstärke 0..1 */
  uWind: { value: 0.5 },
  /** normierte Windrichtung in XZ */
  uWindDir: { value: new THREE.Vector2(0.82, 0.57) },
  /** Richtung ZUR aktiven Lichtquelle (Sonne bzw. nachts Mond) */
  uSunDir: { value: new THREE.Vector3(0.3, 0.85, 0.42).normalize() },
  /** Lichtfarbe × Intensität der aktiven Lichtquelle (linear) */
  uSunColor: { value: new THREE.Color(2.8, 2.6, 2.3) },
  /** Zenitfarbe (linear) */
  uSkyColor: { value: new THREE.Color('#3f7fd0') },
  /** Horizontfarbe (linear, = Nebelfarbe) */
  uHorizonColor: { value: new THREE.Color('#b4d0ea') },
  /** ungefähre Umgebungs-Bestrahlung (Hemisphäre, linear) für eigene Shader */
  uAmbient: { value: new THREE.Color(1.2, 1.3, 1.45) },
  /** Hemisphärenlicht oben/unten × Intensität (linear), wie three.js es dem Lambert-Material gibt (Impostoren) */
  uHemiSky: { value: new THREE.Color(1.9, 2.1, 2.4) },
  uHemiGround: { value: new THREE.Color(0.7, 0.6, 0.4) },
  /** 0 = Tag, 1 = Nacht */
  uNight: { value: 0 },
};

export type NatureUniforms = typeof natureUniforms;

export { nightFactorAt } from './nightfactor';
