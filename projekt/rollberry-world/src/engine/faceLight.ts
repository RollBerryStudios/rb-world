import type * as THREE from 'three';

/**
 * Belichtung der Figuren (3.3.1) – reine Rechnung, dieselbe Kennlinie steht als GLSL im Figurenmaterial.
 *
 * Anlass: In hellen Räumen addierten sich Raumlicht, Lampen und Gesichtslicht auf fast weiße Haut (Aldric im
 * Rathaus, Berthold in der Taverne), und das Glühen legte einen Schein um die Köpfe. Zwei Mittel dagegen:
 * - Das Gesichtslicht im Gespräch füllt nur bis zu einem Zielwert auf, statt immer gleich viel dazuzugeben.
 * - Die Figuren haben eine Schulter: Streulicht oberhalb von `FIGURE_KNEE` läuft weich gegen `FIGURE_MAX`.
 */

/** ab hier wird das Streulicht der Figuren weich begrenzt (hellster Farbkanal, linear, vor dem Tonemapping) */
export const FIGURE_KNEE = 0.42;
/** Obergrenze des Streulichts der Figuren */
export const FIGURE_MAX = 0.86;

/** Schulter: bis `FIGURE_KNEE` unverändert, darüber weich gegen `FIGURE_MAX` (stetig, gleiche Steigung am Knie) */
export function figureShoulder(m: number): number {
  if (m <= FIGURE_KNEE) return m;
  const r = FIGURE_MAX - FIGURE_KNEE;
  return FIGURE_KNEE + r * (1 - Math.exp(-(m - FIGURE_KNEE) / r));
}

/** Schulter für direktes und indirektes Streulicht zusammen; der Farbton bleibt (gleicher Faktor je Kanal) */
export const FIGURE_SHOULDER_GLSL = /* glsl */ `
  {
    vec3 rbcSum = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
    float rbcMx = max( rbcSum.r, max( rbcSum.g, rbcSum.b ) );
    if ( rbcMx > ${FIGURE_KNEE.toFixed(3)} ) {
      float rbcRange0 = ${(FIGURE_MAX - FIGURE_KNEE).toFixed(3)};
      float rbcTo = ${FIGURE_KNEE.toFixed(3)} + rbcRange0 * ( 1.0 - exp( - ( rbcMx - ${FIGURE_KNEE.toFixed(3)} ) / rbcRange0 ) );
      reflectedLight.directDiffuse *= rbcTo / rbcMx;
      reflectedLight.indirectDiffuse *= rbcTo / rbcMx;
    }
  }
`;

/** gewünschtes Licht auf dem Gesicht (Summe der Lichtstärken am Ort des Gesichts) */
export const FACE_TARGET = 3.4;
/** kleinstes und größtes Gesichtslicht: etwas Form bleibt immer, in dunklen Räumen nie greller als bisher */
export const FACE_KEY_MIN = 0.25;
export const FACE_KEY_MAX = 1.6;

/** Stärke des Gesichtslichts, wenn am Gesicht schon `present` ankommt */
export function faceKeyIntensity(present: number): number {
  return Math.min(FACE_KEY_MAX, Math.max(FACE_KEY_MIN, FACE_TARGET - present));
}

/** Licht eines Punktlichts in der Entfernung d (Abfall wie im Shader, ohne Richtung) */
export function pointLightAt(intensity: number, d: number, distance: number, decay: number): number {
  if (distance > 0 && d >= distance) return 0;
  const f = 1 / Math.max(Math.pow(d, decay), 0.01);
  const w = distance > 0 ? Math.max(0, 1 - Math.pow(d / distance, 4)) : 1;
  return intensity * f * w * w;
}

const lum = (c: THREE.Color): number => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;

/** Licht, das am Gesicht schon ankommt: Raumlicht, Führungslicht und Lampen (halbe Wirkung, sie treffen schräg) */
export function lightAtFace(pos: THREE.Vector3, hemi: THREE.HemisphereLight, sun: THREE.DirectionalLight, lamps: readonly THREE.PointLight[], skip: THREE.PointLight | null): number {
  let e = hemi.intensity * (0.5 * lum(hemi.color) + 0.5 * lum(hemi.groundColor)) + sun.intensity * lum(sun.color) * 0.6;
  for (const l of lamps) {
    if (l === skip || l.intensity <= 0 || !l.visible) continue;
    e += 0.5 * lum(l.color) * pointLightAt(l.intensity, l.position.distanceTo(pos), l.distance, l.decay);
  }
  return e;
}
