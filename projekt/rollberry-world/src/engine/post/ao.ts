/**
 * Umgebungsverdeckung (Ambient Occlusion, „LICHT 1“): weiche Schatten in Ecken, unter Dachüberständen, Möbeln und
 * Figuren – allein aus der Tiefentextur des HDR-Ziels, ohne zusätzlichen Szenendurchgang.
 *
 * Ablauf (nur Stufen mit `QualityProfile.ao`):
 *   1. Verdeckung in halber Auflösung: Position und Normale im Blickraum aus der Tiefe, `AO_SAMPLES` Abgriffe auf
 *      einer gedrehten Spirale im Umkreis von `AO_RADIUS` Metern (Schätzer nach McGuire, „Scalable Ambient
 *      Obscurance“). Ausgabe: Verdeckung (R) und lineare Tiefe in 16 Bit (G, B).
 *   2. Glätten 4 × 4 mit Tiefengewicht (kein Ausbluten über Kanten).
 *   3. Der Abschluss-Durchgang holt die Verdeckung mit 4 tiefengewichteten Abgriffen in die volle Auflösung und
 *      multipliziert sie vor dem Tonemapping ins Bild. Helle Leuchtflächen (Fenster, Feuer) bleiben unberührt.
 *
 * Reichweite: voll bis `AO_FADE_START` m, weich aus bis `AO_FADE_END` m (dahinter liegt ohnehin Dunst; der Himmel
 * bleibt unberührt). Kosten: je Bildpixel etwa 3,5 Tiefen-Abgriffe für die Verdeckung, 4 für das Glätten und 4 im
 * Abschluss – für eigenständige Grafikkarten vernachlässigbar, für Onboard-Grafik (Mittel/Niedrig) abgeschaltet.
 */

/** Radius der Verdeckung (m) */
export const AO_RADIUS = 0.75;
/** volle Wirkung bis / aus ab (m) */
export const AO_FADE_START = 38;
export const AO_FADE_END = 64;
/** Stärke im Abschluss-Durchgang (0 = aus, 1 = voll) */
export const AO_STRENGTH = 0.85;

/** gemeinsame Hilfsfunktionen: Blickraum aus Tiefe, 16-Bit-Tiefe in zwei Kanälen */
export const AO_COMMON = /* glsl */ `
uniform vec4 uProj;     // Projektionsmatrix: (P00, P11, P20, P21)
uniform vec2 uNearFar;
uniform float uFadeEnd;
float aoViewZ(float d) {
  return (uNearFar.x * uNearFar.y) / ((uNearFar.y - uNearFar.x) * d - uNearFar.y);
}
vec3 aoViewPos(vec2 uv, float z) {
  vec2 ndc = uv * 2.0 - 1.0;
  return vec3(-z * (ndc.x + uProj.z) / uProj.x, -z * (ndc.y + uProj.w) / uProj.y, z);
}
vec2 aoPack(float v) {
  v = clamp(v, 0.0, 1.0) * 255.0;
  float hi = floor(v);
  return vec2(hi / 255.0, v - hi);
}
float aoUnpack(vec2 p) {
  return (p.x * 255.0 + p.y) / 255.0;
}`;

/** Durchgang 1: Verdeckung in halber Auflösung */
export const AO_FRAG = /* glsl */ `
uniform sampler2D tDepth;
uniform vec2 uTexel;      // 1 / volle Auflösung
uniform float uRadius;
uniform vec2 uFade;
varying vec2 vUv;
${AO_COMMON}
// Tiefe immer an Texelmitten lesen (texelFetch): Die halbe Auflösung läge sonst genau auf Texelgrenzen der
// Tiefentextur – Position und Normale passten dann nicht zusammen (Streifen auf ebenen Flächen).
ivec2 dSize;
float depthAt(ivec2 p) { return texelFetch(tDepth, clamp(p, ivec2(0), dSize - 1), 0).r; }
vec3 posAt(ivec2 p) {
  return aoViewPos((vec2(clamp(p, ivec2(0), dSize - 1)) + 0.5) * uTexel, aoViewZ(depthAt(p)));
}
void main() {
  dSize = textureSize(tDepth, 0);
  ivec2 pc = ivec2(gl_FragCoord.xy) * 2;
  vec2 uvc = (vec2(pc) + 0.5) * uTexel;
  float d = depthAt(pc);
  if (d >= 0.99999) { gl_FragColor = vec4(1.0, 1.0, 0.0, 1.0); return; }
  float zc = aoViewZ(d);
  float dist = -zc;
  float lin = dist / uFadeEnd;
  if (dist >= uFade.y) { gl_FragColor = vec4(1.0, aoPack(lin), 1.0); return; }
  vec3 P = aoViewPos(uvc, zc);
  // Normale aus der Tiefe: je Achse die Seite mit dem kleineren Tiefensprung (keine Säume an Kanten)
  vec3 Pl = posAt(pc - ivec2(1, 0)), Pr = posAt(pc + ivec2(1, 0));
  vec3 Pb = posAt(pc - ivec2(0, 1)), Pt = posAt(pc + ivec2(0, 1));
  vec3 ddx = abs(Pl.z - zc) < abs(Pr.z - zc) ? P - Pl : Pr - P;
  vec3 ddy = abs(Pb.z - zc) < abs(Pt.z - zc) ? P - Pb : Pt - P;
  vec3 N = normalize(cross(ddx, ddy));
  // Radius auf dem Bildschirm (uv); sehr nah gedeckelt (Abgriffe bleiben im Cache), sehr fern entfällt die Verdeckung
  float R = uRadius;
  vec2 rUv = R * 0.5 * uProj.xy / dist;
  float cap = min(1.0, 0.11 / rUv.y);
  rUv *= cap;
  R *= cap;
  if (rUv.y < uTexel.y * 2.5) { gl_FragColor = vec4(1.0, aoPack(lin), 1.0); return; }
  float R2 = R * R;
  float bias = 0.012 + 0.0035 * dist;
  // gedrehte Spirale: 16 Drehungen, von denen jedes 4 × 4-Fenster jede genau einmal enthält – das Glätten mittelt sie
  // restlos heraus (Rauschen ohne diese Periode blieb als Kreuzmuster auf Haut und Putz stehen)
  ivec2 q4 = ivec2(gl_FragCoord.xy) & 3;
  int xy = q4.x ^ q4.y;
  float a0 = float(((xy & 1) << 3) | ((q4.y & 1) << 2) | (xy & 2) | (q4.y >> 1)) * 0.39269908;
  float occ = 0.0;
  for (int i = 0; i < AO_SAMPLES; i++) {
    float fi = (float(i) + 0.5) / float(AO_SAMPLES);
    float a = a0 + float(i) * 2.39996323;
    vec2 suv = uvc + vec2(cos(a), sin(a)) * sqrt(fi) * rUv;
    vec3 v = posAt(ivec2(floor(suv / uTexel))) - P;
    float vv = dot(v, v);
    float f = max(R2 - vv, 0.0);
    occ += f * f * f * max((dot(v, N) - bias) / (vv + 0.004), 0.0);
  }
  float ao = max(0.0, 1.0 - occ * 5.0 / (R2 * R2 * R2 * float(AO_SAMPLES)));
  // weich ausblenden: in die Ferne und für sehr kleine Bildradien
  float fade = 1.0 - smoothstep(uFade.x, uFade.y, dist);
  fade *= smoothstep(uTexel.y * 2.5, uTexel.y * 6.0, rUv.y);
  gl_FragColor = vec4(mix(1.0, ao, fade), aoPack(lin), 1.0);
}`;

/** Durchgang 2: 4 × 4 glätten, tiefengewichtet */
export const AO_BLUR_FRAG = /* glsl */ `
uniform sampler2D tAo;
varying vec2 vUv;
${AO_COMMON}
void main() {
  ivec2 size = textureSize(tAo, 0);
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 c = texelFetch(tAo, p, 0);
  float zc = aoUnpack(c.gb);
  float tol = 0.08 * zc + 0.0005;
  float sum = 0.0, wsum = 0.0;
  for (int j = -2; j < 2; j++) {
    for (int i = -2; i < 2; i++) {
      vec4 s = texelFetch(tAo, clamp(p + ivec2(i, j), ivec2(0), size - 1), 0);
      float w = max(0.0, 1.0 - abs(aoUnpack(s.gb) - zc) / tol);
      sum += s.r * w;
      wsum += w;
    }
  }
  gl_FragColor = vec4(wsum > 0.0 ? sum / wsum : c.r, c.g, c.b, 1.0);
}`;

/** Baustein für den Abschluss-Durchgang: Verdeckung tiefengewichtet in voller Auflösung (1 = unverdeckt) */
export const AO_COMPOSITE = /* glsl */ `
uniform sampler2D tAo;
uniform float uAo;
${AO_COMMON}
float aoAt(vec2 uv, float depth) {
  if (uAo <= 0.0 || depth >= 0.99999) return 1.0;
  float zc = -aoViewZ(depth) / uFadeEnd;
  if (zc >= 1.0) return 1.0;
  ivec2 size = textureSize(tAo, 0);
  // Texel (i, j) der halben Auflösung gehört zur Tiefe des vollen Texels (2i, 2j)
  vec2 st = uv * vec2(size) - 0.25;
  ivec2 b = ivec2(floor(st));
  vec2 f = st - vec2(b);
  float tol = 0.08 * zc + 0.0005;
  float sum = 0.0, wsum = 0.0;
  for (int j = 0; j < 2; j++) {
    for (int i = 0; i < 2; i++) {
      vec4 s = texelFetch(tAo, clamp(b + ivec2(i, j), ivec2(0), size - 1), 0);
      float wb = (i == 0 ? 1.0 - f.x : f.x) * (j == 0 ? 1.0 - f.y : f.y);
      float w = (wb + 0.02) * max(0.001, 1.0 - abs(aoUnpack(s.gb) - zc) / tol);
      sum += s.r * w;
      wsum += w;
    }
  }
  return mix(1.0, sum / wsum, uAo);
}`;
