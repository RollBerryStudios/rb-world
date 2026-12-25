/**
 * Schärfentiefe im Gespräch (LICHT 1): Die filmische Dialogkamera stellt auf das Gesicht in der Bildmitte scharf;
 * Hintergrund und die Schulter im Vordergrund werden weich. Lenkt den Blick auf die Figur und beruhigt unruhige
 * Hintergründe (Regale, Marktstände).
 *
 * Ablauf (nur während eines Gesprächs und nur auf Stufen mit `QualityProfile.dof` – sonst keinerlei Kosten):
 *   1. Unschärfe-Ebene in halber Auflösung: Farbe × Unschärfegrad, Grad im Alpha (scharfe Pixel tragen nichts bei –
 *      die scharfe Figur blutet nicht in den weichen Hintergrund).
 *   2. Weichzeichnen in zwei Richtungen (je 7 Abgriffe).
 *   3. Der Abschluss-Durchgang mischt je Pixel nach dessen eigenem Unschärfegrad (scharfe Pixel bleiben unberührt).
 * Der Himmel bleibt außen vor (er wird ohnehin nicht tonegemappt und ist weich).
 */

/** Weichzeichner-Radius als Anteil der Bildhöhe */
export const DOF_RADIUS = 0.011;
/** größte Beimischung der Unschärfe-Ebene */
export const DOF_MAX = 0.9;

/** Unschärfegrad 0…1 aus der Tiefe (braucht `aoViewZ` und `uNearFar` aus ao.ts); `uDof` = (Schärfe-Entfernung m, Stärke) */
export const DOF_COC = /* glsl */ `
uniform vec2 uDof;
float dofCoc(float depth) {
  if (depth >= 0.99999) return 0.0;
  float dist = -aoViewZ(depth);
  float f = uDof.x;
  float far = smoothstep(1.25 * f + 0.3, 2.3 * f + 2.5, dist);
  float near = 1.0 - smoothstep(0.3 * f, 0.62 * f, dist);
  return max(far, near);
}`;

/** Durchgang 1: Unschärfe-Ebene (halbe Auflösung) – die vier vollen Texel unter dem Pixel, gewichtet mit ihrem Grad */
export const DOF_PRE_FRAG = (common: string) => /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tDepth;
uniform vec2 uTexel;
varying vec2 vUv;
${common}
${DOF_COC}
void main() {
  vec4 acc = vec4(0.0);
  for (int j = 0; j < 2; j++) {
    for (int i = 0; i < 2; i++) {
      vec2 uv = vUv + (vec2(float(i), float(j)) - 0.5) * uTexel;
      float w = dofCoc(texture2D(tDepth, uv).r);
      acc += vec4(min(texture2D(tScene, uv).rgb, vec3(16.0)) * w, w);
    }
  }
  gl_FragColor = acc * 0.25;
}`;

/** Durchgang 2/3: Weichzeichnen entlang `uStep` (7 Abgriffe, Binomialgewichte) */
export const DOF_BLUR_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uStep;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(tSrc, vUv) * 0.3125;
  c += (texture2D(tSrc, vUv + uStep) + texture2D(tSrc, vUv - uStep)) * 0.234375;
  c += (texture2D(tSrc, vUv + uStep * 2.0) + texture2D(tSrc, vUv - uStep * 2.0)) * 0.09375;
  c += (texture2D(tSrc, vUv + uStep * 3.0) + texture2D(tSrc, vUv - uStep * 3.0)) * 0.015625;
  gl_FragColor = c;
}`;

/** Baustein für den Abschluss-Durchgang */
export const DOF_COMPOSITE = /* glsl */ `
uniform sampler2D tDof;
${DOF_COC}
vec3 dofMix(vec3 c, vec2 uv, float depth) {
  if (uDof.y <= 0.0) return c;
  float coc = dofCoc(depth) * uDof.y;
  if (coc <= 0.0) return c;
  vec4 b = texture2D(tDof, uv);
  return mix(c, b.rgb / max(b.a, 1e-4), coc * smoothstep(0.0, 0.1, b.a));
}`;
