import * as THREE from 'three';
import { AO_COMMON } from './ao';

/**
 * Bildraum-Licht der Stufe „Ultra“ (3.4). Vier Durchgänge zwischen Szene und Abschluss:
 *   1. Verdeckung und Lichtabprall in halber Auflösung: je Bildpunkt zwei Schnitte durch die Tiefe, je Schnitt ein
 *      32-teiliger Halbkreis, in dem jede Fläche die von ihr verdeckten Sektoren belegt („visibility bitmask“ nach
 *      Therrien u. a. 2023). Freie Sektoren = Umgebungslicht, neu belegte = Licht, das diese Fläche zurückwirft.
 *   2. Dunst in halber Auflösung: Strahlmarsch durch die Schattenkarte der Sonne – wo Licht zwischen Häusern und
 *      Bäumen durchfällt, stehen Bahnen in der Luft.
 *   3. Anwenden in voller Auflösung (tiefengewichtet hochgeholt).
 *   4. Kanten über mehrere Bilder: Die Kamera wird je Bild um Bruchteile eines Bildpunkts versetzt, das Ergebnis mit
 *      dem Verlauf gemischt. Der Verlauf wird über die Tiefe zurückgerechnet und auf die Nachbarschaft begrenzt
 *      (keine Schlieren). Rauschen aus 1, 2 und den Schatten mittelt sich dabei heraus.
 * Alphakanal ab Schritt 3: 1 = gezeichnete Welt, 0 = Himmel (bleibt ohne Tonemapping, siehe Abschluss-Durchgang).
 */
export interface ShaftLight {
  /** Schattenkarte der Sonne (Vergleichstextur) und Matrix Welt → Schattenkarte */
  map: THREE.Texture | null;
  matrix: THREE.Matrix4;
  /** Richtung zum Licht (Welt), Farbe × Stärke */
  dir: THREE.Vector3;
  color: THREE.Color;
  /** Dunstdichte (1/m); 0 = aus */
  density: number;
}

const HALTON: readonly (readonly [number, number])[] = Array.from({ length: 8 }, (_, i) => {
  const h = (n: number, b: number): number => {
    let f = 1, r = 0;
    for (let k = n; k > 0; k = Math.floor(k / b)) r += (f /= b) * (k % b);
    return r;
  };
  return [h(i + 1, 2) - 0.5, h(i + 1, 3) - 0.5] as const;
});

/** Versatz des Bildes `n` in Bildpunkten (−0,5 … 0,5) */
export const jitterAt = (n: number): readonly [number, number] => HALTON[n % HALTON.length];

export class UltraPasses {
  private gi: THREE.WebGLRenderTarget | null = null;
  private giBlur: THREE.WebGLRenderTarget | null = null;
  private shafts: THREE.WebGLRenderTarget | null = null;
  private lit: THREE.WebGLRenderTarget | null = null;
  private hist: THREE.WebGLRenderTarget[] = [];
  private frame = 0;
  private fresh = true;
  private readonly giMat: THREE.ShaderMaterial;
  private readonly blurMat: THREE.ShaderMaterial;
  private readonly shaftMat: THREE.ShaderMaterial;
  private readonly applyMat: THREE.ShaderMaterial;
  private readonly taaMat: THREE.ShaderMaterial;
  private readonly copyMat: THREE.ShaderMaterial;
  private readonly prevVP = new THREE.Matrix4();
  private readonly curVP = new THREE.Matrix4();
  private readonly base = new THREE.Matrix4();
  private readonly prevCam = new THREE.Vector3(Infinity, 0, 0);
  private readonly prevFigure = new THREE.Vector3(Infinity, 0, 0);
  /** Fußpunkt der Spielfigur: Sie bewegt sich mit der Kamera, ihr Verlauf muss mitwandern */
  readonly figure = new THREE.Vector3(Infinity, 0, 0);
  /** Abstimmung */
  bounce = 1;
  /** Phase des Rauschens in diesem Bild (0 … 7), auch für die Schattenabgriffe der Materialien */
  get phase(): number {
    return this.frame % 8;
  }

  constructor(
    mk: (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => THREE.ShaderMaterial,
    private readonly draw: (m: THREE.ShaderMaterial, t: THREE.WebGLRenderTarget | null) => void,
    shared: { uProj: THREE.IUniform; uNearFar: THREE.IUniform; uFadeEnd: THREE.IUniform },
  ) {
    const v = <T>(value: T): { value: T } => ({ value });
    const common = { uProj: shared.uProj, uNearFar: shared.uNearFar, uFadeEnd: shared.uFadeEnd };
    this.giMat = mk(GI_FRAG, { tDepth: v(null), tScene: v(null), uTexel: v(new THREE.Vector2()), uPhase: v(0), uAoOn: v(1), ...common });
    this.giMat.defines = { STEPS: 5 };
    this.blurMat = mk(GI_BLUR_FRAG, { tGi: v(null), tDepth: v(null), ...common });
    this.shaftMat = mk(SHAFT_FRAG, { tDepth: v(null), tSun: v(null), uTexel: v(new THREE.Vector2()), uInvVP: v(new THREE.Matrix4()), uSun: v(new THREE.Matrix4()), uEye: v(new THREE.Vector3()), uPhase: v(0), ...common });
    this.shaftMat.defines = { STEPS: 20 };
    this.applyMat = mk(APPLY_FRAG, { tScene: v(null), tDepth: v(null), tGi: v(null), tShaft: v(null), uBounce: v(1), uShaft: v(new THREE.Vector3()), uSunView: v(new THREE.Vector3()), uDensity: v(0), ...common });
    this.taaMat = mk(TAA_FRAG, {
      tCur: v(null), tHist: v(null), tDepth: v(null), uTexel: v(new THREE.Vector2()), uJitter: v(new THREE.Vector2()), uInvVP: v(new THREE.Matrix4()), uCurVP: v(this.curVP), uPrevVP: v(this.prevVP),
      uFigure: v(new THREE.Vector3()), uFigureStep: v(new THREE.Vector3()), uFresh: v(1),
    });
    this.copyMat = mk('uniform sampler2D tSrc; varying vec2 vUv; void main() { gl_FragColor = texture2D(tSrc, vUv); }', { tSrc: v(null) });
  }

  get materials(): THREE.ShaderMaterial[] {
    return [this.giMat, this.blurMat, this.shaftMat, this.applyMat, this.taaMat, this.copyMat];
  }

  setSamples(gi: number, shaft: number): void {
    const s = Math.max(2, Math.round(gi / 4)), t = Math.max(4, shaft);
    if (this.giMat.defines.STEPS !== s) (this.giMat.defines.STEPS = s), (this.giMat.needsUpdate = true);
    if (this.shaftMat.defines.STEPS !== t) (this.shaftMat.defines.STEPS = t), (this.shaftMat.needsUpdate = true);
  }

  resize(w: number, h: number): void {
    this.dispose();
    const mk = (W: number, H: number, name: string, filter: THREE.MagnificationTextureFilter): THREE.WebGLRenderTarget => {
      const t = new THREE.WebGLRenderTarget(Math.max(1, W), Math.max(1, H), { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, stencilBuffer: false, minFilter: filter, magFilter: filter, generateMipmaps: false });
      t.texture.name = `post.ultra.${name}`;
      return t;
    };
    const w2 = Math.floor(w / 2), h2 = Math.floor(h / 2);
    this.gi = mk(w2, h2, 'gi', THREE.NearestFilter);
    this.giBlur = mk(w2, h2, 'giBlur', THREE.NearestFilter);
    this.shafts = mk(w2, h2, 'shafts', THREE.NearestFilter);
    this.lit = mk(w, h, 'lit', THREE.LinearFilter);
    this.hist = [mk(w, h, 'hist0', THREE.LinearFilter), mk(w, h, 'hist1', THREE.LinearFilter)];
    this.fresh = true;
  }

  get ready(): boolean {
    return this.lit !== null;
  }

  /** Verlauf verwerfen (Ortswechsel, Kameraschnitt) */
  reset(): void {
    this.fresh = true;
  }

  /** vor dem Zeichnen der Szene: Projektion um Bruchteile eines Bildpunkts versetzen */
  begin(cam: THREE.PerspectiveCamera, w: number, h: number): void {
    const [jx, jy] = jitterAt(this.frame), e = cam.projectionMatrix.elements;
    this.base.copy(cam.projectionMatrix);
    e[8] += (2 * jx) / w;
    e[9] += (2 * jy) / h;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    (this.taaMat.uniforms.uJitter.value as THREE.Vector2).set(jx, jy);
  }

  /** nach dem Zeichnen: unversetzte Projektion wiederherstellen */
  end(cam: THREE.PerspectiveCamera): void {
    // Welt ← Bild mit der tatsächlich gezeichneten (versetzten) Projektion
    const inv = this.taaMat.uniforms.uInvVP.value as THREE.Matrix4;
    inv.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse);
    (this.shaftMat.uniforms.uInvVP.value as THREE.Matrix4).copy(inv);
    cam.projectionMatrix.copy(this.base);
    cam.projectionMatrixInverse.copy(this.base).invert();
    this.curVP.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  }

  /** Durchgänge 1–4; Ergebnis: Textur mit ruhigem HDR-Bild */
  run(rt: THREE.WebGLRenderTarget, cam: THREE.PerspectiveCamera, light: ShaftLight | null, ao: boolean): THREE.WebGLRenderTarget {
    const w = rt.width, h = rt.height, depth = rt.depthTexture, eye = _eye.setFromMatrixPosition(cam.matrixWorld);
    const g = this.giMat.uniforms;
    g.tDepth.value = depth;
    g.tScene.value = rt.texture;
    g.uTexel.value.set(1 / w, 1 / h);
    g.uPhase.value = this.phase;
    g.uAoOn.value = ao ? 1 : 0;
    this.draw(this.giMat, this.gi);
    this.blurMat.uniforms.tGi.value = this.gi!.texture;
    this.blurMat.uniforms.tDepth.value = depth;
    this.draw(this.blurMat, this.giBlur);

    const a = this.applyMat.uniforms, on = !!light && light.density > 0 && !!light.map;
    if (on) {
      const s = this.shaftMat.uniforms;
      s.tDepth.value = depth;
      s.tSun.value = light!.map;
      s.uTexel.value.set(1 / w, 1 / h);
      s.uSun.value.copy(light!.matrix);
      s.uEye.value.copy(eye);
      s.uPhase.value = this.phase;
      this.draw(this.shaftMat, this.shafts);
      a.uShaft.value.set(light!.color.r, light!.color.g, light!.color.b);
      a.uSunView.value.copy(light!.dir).transformDirection(cam.matrixWorldInverse);
    }
    a.uDensity.value = on ? light!.density : 0;
    a.tScene.value = rt.texture;
    a.tDepth.value = depth;
    a.tGi.value = this.giBlur!.texture;
    a.tShaft.value = this.shafts!.texture;
    a.uBounce.value = this.bounce;
    this.draw(this.applyMat, this.lit);

    const t = this.taaMat.uniforms, out = this.hist[this.frame % 2], prev = this.hist[(this.frame + 1) % 2];
    if (eye.distanceToSquared(this.prevCam) > 4) this.fresh = true;
    const step = _step.subVectors(this.figure, this.prevFigure);
    if (!(step.lengthSq() < 1)) step.set(0, 0, 0);
    t.tCur.value = this.lit!.texture;
    t.tHist.value = prev.texture;
    t.tDepth.value = depth;
    t.uTexel.value.set(1 / w, 1 / h);
    t.uFigure.value.copy(this.figure);
    t.uFigureStep.value.copy(step);
    t.uFresh.value = this.fresh ? 1 : 0;
    this.draw(this.taaMat, out);
    this.prevVP.copy(this.curVP);
    this.prevCam.copy(eye);
    this.prevFigure.copy(this.figure);
    this.fresh = false;
    this.frame++;
    return out;
  }

  /** ruhiges Bild zurück ins Szenenziel (dessen Tiefe Regen und Funken noch brauchen) */
  copyTo(src: THREE.WebGLRenderTarget, rt: THREE.WebGLRenderTarget): void {
    this.copyMat.uniforms.tSrc.value = src.texture;
    this.draw(this.copyMat, rt);
  }

  dispose(): void {
    for (const t of [this.gi, this.giBlur, this.shafts, this.lit, ...this.hist]) t?.dispose();
    this.gi = this.giBlur = this.shafts = this.lit = null;
    this.hist = [];
  }
}
const _eye = new THREE.Vector3();
const _step = new THREE.Vector3();

const NOISE = /* glsl */ `
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;

/** Durchgang 1: rgb = zurückgeworfenes Licht, a = freier Anteil des Halbraums */
const GI_FRAG = /* glsl */ `
uniform sampler2D tDepth;
uniform sampler2D tScene;
uniform vec2 uTexel;
uniform float uPhase;
uniform float uAoOn;
varying vec2 vUv;
${AO_COMMON}
${NOISE}
ivec2 dSize;
float depthAt(ivec2 p) { return texelFetch(tDepth, clamp(p, ivec2(0), dSize - 1), 0).r; }
vec3 posAt(ivec2 p) { return aoViewPos((vec2(clamp(p, ivec2(0), dSize - 1)) + 0.5) * uTexel, aoViewZ(depthAt(p))); }
uint sectors(float a, float b) {
  // gerundet statt aufgerundet: ebene Böden verdeckten sich sonst selbst
  float f = floor(clamp(a, 0.0, 1.0) * 32.0 + 0.5);
  uint s = uint(f), n = uint(max(floor(clamp(b, 0.0, 1.0) * 32.0 + 0.5) - f, 0.0));
  if (n == 0u || s > 31u) return 0u;
  return (n >= 32u ? 0xFFFFFFFFu : ((1u << n) - 1u)) << s;
}
float bits(uint v) {
  v = v - ((v >> 1) & 0x55555555u);
  v = (v & 0x33333333u) + ((v >> 2) & 0x33333333u);
  return float((((v + (v >> 4)) & 0x0F0F0F0Fu) * 0x01010101u) >> 24);
}
void main() {
  dSize = textureSize(tDepth, 0);
  ivec2 pc = ivec2(gl_FragCoord.xy) * 2;
  float d = depthAt(pc);
  gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
  if (d >= 0.99999) return;
  vec2 uvc = (vec2(pc) + 0.5) * uTexel;
  float zc = aoViewZ(d), dist = -zc;
  if (dist > 70.0) return;
  vec3 P = aoViewPos(uvc, zc);
  vec3 Pl = posAt(pc - ivec2(1, 0)), Pr = posAt(pc + ivec2(1, 0));
  vec3 Pb = posAt(pc - ivec2(0, 1)), Pt = posAt(pc + ivec2(0, 1));
  vec3 N = normalize(cross(abs(Pl.z - zc) < abs(Pr.z - zc) ? P - Pl : Pr - P, abs(Pb.z - zc) < abs(Pt.z - zc) ? P - Pb : Pt - P));
  vec3 V = normalize(-P);
  P += N * (0.004 + 0.003 * dist);
  // Reichweite 2,2 m, auf dem Bildschirm gedeckelt
  float R = 2.2;
  vec2 rUv = R * 0.5 * uProj.xy / dist;
  float cap = min(1.0, 0.24 / rUv.y);
  rUv *= cap;
  R *= cap;
  if (rUv.y < uTexel.y * 3.0) return;
  float n0 = ign(gl_FragCoord.xy + 5.588238 * uPhase);
  float n1 = fract(n0 * 7.13 + 0.61803 * uPhase);
  float ao = 0.0;
  vec3 light = vec3(0.0);
  for (int k = 0; k < 2; k++) {
    float phi = (float(k) + n0) * 1.5707963;
    vec2 om = vec2(cos(phi), sin(phi));
    vec3 dir = vec3(om, 0.0);
    vec3 ortho = dir - dot(dir, V) * V;
    vec3 axis = cross(dir, V);
    vec3 pn = N - axis * dot(N, axis) / max(dot(axis, axis), 1e-5);
    float n = sign(dot(ortho, pn)) * acos(clamp(dot(pn, V) / max(length(pn), 1e-5), 0.0, 1.0));
    uint occ = 0u, touch = 0u;
    for (int side = 0; side < 2; side++) {
      float sg = side == 0 ? 1.0 : -1.0;
      for (int j = 0; j < STEPS; j++) {
        float s = (float(j) + n1) / float(STEPS);
        s = s * s + 0.004;
        vec2 suv = uvc + sg * om * s * rUv;
        if (any(lessThan(suv, vec2(0.0))) || any(greaterThan(suv, vec2(1.0)))) break;
        ivec2 sp = ivec2(suv / uTexel);
        if (sp == pc) continue;
        vec3 S = posAt(sp), v = S - P;
        float l = length(v);
        if (l > R * 1.6) continue;
        vec3 vd = v / max(l, 1e-4);
        // Rückseite: angenommene Dicke, damit dünne Dinge nicht den ganzen Halbraum verdecken
        vec2 fb = acos(clamp(vec2(dot(vd, V), dot(normalize(v - V * (0.3 + 0.25 * l)), V)), -1.0, 1.0));
        // Winkel im Halbraum um die Flächennormale (Lage n zur Blickrichtung), 0 … 1; mit −n verdeckte sich ebener Boden selbst
        fb = clamp((-sg * fb + n + 1.5707963) / 3.1415927, 0.0, 1.0);
        fb = sg > 0.0 ? fb.yx : fb;
        uint b = sectors(fb.x, fb.y);
        float seen = bits(b & ~occ) / 32.0;
        if (seen > 0.0) light += seen * max(dot(N, vd), 0.0) * min(texelFetch(tScene, sp, 0).rgb, vec3(6.0)) * (1.0 - smoothstep(R, R * 1.6, l));
        // Verdeckung klingt mit dem Abstand aus (weiter Entferntes nimmt kaum Himmelslicht)
        if (l < 1.1 || fract(n0 * 13.7 + float(j) * 0.618) > smoothstep(0.6, 2.0, l)) occ |= b;
        if (l < 0.25) touch |= b;
      }
    }
    // was fast berührt, zählt mehr: Stiefel und Möbelfüße stehen sonst ohne Schatten auf dem Boden (Fugen bleiben außen vor)
    ao += (1.0 - bits(occ) / 32.0) * (1.0 - 1.3 * max(bits(touch) / 32.0 - 0.2, 0.0));
  }
  float fade = 1.0 - smoothstep(45.0, 70.0, dist);
  fade *= smoothstep(uTexel.y * 3.0, uTexel.y * 9.0, rUv.y);
  gl_FragColor = vec4(light * fade, mix(1.0, ao * 0.5, fade * uAoOn));
}`;

/** Glätten 4 × 4 mit Tiefengewicht */
const GI_BLUR_FRAG = /* glsl */ `
uniform sampler2D tGi;
uniform sampler2D tDepth;
varying vec2 vUv;
${AO_COMMON}
void main() {
  ivec2 size = textureSize(tGi, 0), p = ivec2(gl_FragCoord.xy);
  float d = texelFetch(tDepth, p * 2, 0).r;
  if (d >= 0.99999) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  float zc = -aoViewZ(d), tol = 0.04 * zc + 0.02, ws = 0.0;
  vec4 sum = vec4(0.0);
  for (int j = -2; j < 2; j++) {
    for (int i = -2; i < 2; i++) {
      ivec2 q = clamp(p + ivec2(i, j), ivec2(0), size - 1);
      float w = max(0.0, 1.0 - abs(-aoViewZ(texelFetch(tDepth, q * 2, 0).r) - zc) / tol);
      sum += texelFetch(tGi, q, 0) * w;
      ws += w;
    }
  }
  gl_FragColor = ws > 0.0 ? sum / ws : texelFetch(tGi, p, 0);
}`;

/** Durchgang 2: beleuchtete Strecke (m) entlang des Blickstrahls, mit der Dichte gewichtet */
const SHAFT_FRAG = /* glsl */ `
uniform sampler2D tDepth;
uniform highp sampler2DShadow tSun;
uniform vec2 uTexel;
uniform mat4 uInvVP;
uniform mat4 uSun;
uniform vec3 uEye;
uniform float uPhase;
varying vec2 vUv;
${AO_COMMON}
${NOISE}
void main() {
  ivec2 pc = ivec2(gl_FragCoord.xy) * 2;
  float d = texelFetch(tDepth, pc, 0).r;
  vec2 uv = (vec2(pc) + 0.5) * uTexel;
  vec4 w = uInvVP * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vec3 ray = w.xyz / w.w - uEye;
  float len = length(ray);
  ray /= len;
  float end = min(len, 70.0), dt = end / float(STEPS), sum = 0.0;
  float o = ign(gl_FragCoord.xy + 5.588238 * uPhase);
  for (int i = 0; i < STEPS; i++) {
    vec3 p = uEye + ray * (float(i) + o) * dt;
    vec4 c = uSun * vec4(p, 1.0);
    c.xyz /= c.w;
    bool in01 = all(greaterThan(c.xy, vec2(0.0))) && all(lessThan(c.xy, vec2(1.0))) && c.z < 1.0;
    float lit = in01 ? texture(tSun, vec3(c.xy, c.z - 0.0006)) : 1.0;
    // Dunst liegt am Boden und dünnt nach oben aus
    sum += lit * exp(-max(p.y - 2.0, 0.0) * 0.06);
  }
  gl_FragColor = vec4(sum * dt, 0.0, 0.0, 1.0);
}`;

/** Durchgang 3 */
const APPLY_FRAG = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tDepth;
uniform sampler2D tGi;
uniform sampler2D tShaft;
uniform float uBounce;
uniform vec3 uShaft;
uniform vec3 uSunView;
uniform float uDensity;
varying vec2 vUv;
${AO_COMMON}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 src = texelFetch(tScene, p, 0);
  vec3 c = src.rgb;
  // ungültige Bildpunkte dürfen nicht in den Verlauf
  if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0);
  float d = texelFetch(tDepth, p, 0).r;
  bool sky = d >= 0.99999;
  float zc = -aoViewZ(d), tol = 0.04 * zc + 0.02, ws = 0.0, shaft = 0.0;
  vec4 gi = vec4(0.0);
  ivec2 size = textureSize(tGi, 0);
  vec2 st = (vec2(p) - 0.5) * 0.5, f = fract(st);
  ivec2 b = ivec2(floor(st));
  for (int j = 0; j < 2; j++) {
    for (int i = 0; i < 2; i++) {
      ivec2 q = clamp(b + ivec2(i, j), ivec2(0), size - 1);
      float w = ((i == 0 ? 1.0 - f.x : f.x) * (j == 0 ? 1.0 - f.y : f.y) + 0.02) * max(0.001, 1.0 - abs(-aoViewZ(texelFetch(tDepth, q * 2, 0).r) - zc) / tol);
      if (sky) w = (i == 0 ? 1.0 - f.x : f.x) * (j == 0 ? 1.0 - f.y : f.y) + 0.001;
      gi += texelFetch(tGi, q, 0) * w;
      if (uDensity > 0.0) shaft += texelFetch(tShaft, q, 0).r * w;
      ws += w;
    }
  }
  gi /= ws;
  shaft /= ws;
  if (!sky) {
    // Leuchtendes (Fenster, Feuer, Glut) bleibt hell; Alpha der Szene = Anteil der Verdeckung (Gras niedrig)
    float k = clamp(src.a, 0.0, 1.0), top = max(c.r, max(c.g, c.b));
    float ao = mix(1.0, pow(gi.a, 1.6), 0.95 * k);
    // mehrfach gestreutes Licht: helle Flächen werden in Ecken weniger dunkel als dunkle
    vec3 al = clamp(c / max(top, 1e-3), 0.0, 1.0) * mix(0.16, 0.6, smoothstep(0.02, 0.7, top));
    float al1 = dot(al, vec3(0.3333));
    float aoc = max(ao, ((2.0404 * al1 - 0.3324) * ao + (-4.7951 * al1 + 0.6417)) * ao * ao + (2.7552 * al1 + 0.6903) * ao);
    c = c * mix(aoc, 1.0, smoothstep(1.4, 4.0, top)) + gi.rgb * al * uBounce * k;
  }
  if (uDensity > 0.0) {
    vec3 ray = normalize(aoViewPos((vec2(p) + 0.5) / vec2(textureSize(tScene, 0)), -1.0));
    float mu = dot(ray, uSunView);
    // Henyey-Greenstein: vorwärts gerichtet (gegen die Sonne stehen die Bahnen im Bild) plus gleichmäßiger Anteil
    float ph = mix(0.0796, 0.0597 / pow(1.25 - mu, 1.5), 0.6);
    c += uShaft * ph * (1.0 - exp(-uDensity * shaft)) * (sky ? 0.35 : 1.0);
  }
  gl_FragColor = vec4(min(c, vec3(60.0)), sky ? 0.0 : 1.0);
}`;

/** Durchgang 4 */
const TAA_FRAG = /* glsl */ `
uniform sampler2D tCur;
uniform sampler2D tHist;
uniform sampler2D tDepth;
uniform vec2 uTexel;
uniform vec2 uJitter;
uniform mat4 uInvVP;
uniform mat4 uCurVP;
uniform mat4 uPrevVP;
uniform vec3 uFigure;
uniform vec3 uFigureStep;
uniform float uFresh;
varying vec2 vUv;
vec3 squash(vec3 c) { return c / (1.0 + max(c.r, max(c.g, c.b))); }
vec3 expand(vec3 c) { return c / max(1.0 - max(c.r, max(c.g, c.b)), 1e-3); }
vec3 ycc(vec3 c) { return vec3(dot(c, vec3(0.25, 0.5, 0.25)), 0.5 * (c.r - c.b), dot(c, vec3(-0.25, 0.5, -0.25))); }
vec3 rgb(vec3 y) { return vec3(y.x + y.y - y.z, y.x + y.z, y.x - y.y - y.z); }
// Verlauf scharf abtasten (Catmull-Rom mit 5 gefilterten Abgriffen)
vec4 history(vec2 uv) {
  vec2 s = 1.0 / uTexel, pos = uv * s, c = floor(pos - 0.5) + 0.5, f = pos - c;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2, t0 = (c - 1.0) * uTexel, t3 = (c + 2.0) * uTexel, t12 = (c + w2 / w12) * uTexel;
  vec4 r = texture2D(tHist, vec2(t12.x, t0.y)) * (w12.x * w0.y) + texture2D(tHist, vec2(t0.x, t12.y)) * (w0.x * w12.y) + texture2D(tHist, t12) * (w12.x * w12.y) + texture2D(tHist, vec2(t3.x, t12.y)) * (w3.x * w12.y) + texture2D(tHist, vec2(t12.x, t3.y)) * (w12.x * w3.y);
  return max(r / (w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y), vec4(0.0));
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), hi = textureSize(tCur, 0) - 1;
  vec3 m1 = vec3(0.0), m2 = vec3(0.0), lo = vec3(9.0), up = vec3(-9.0);
  vec4 cur = vec4(0.0);
  float ws = 0.0, dn = 1.0, alo = 1.0, aup = 0.0;
  ivec2 dp = p;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      ivec2 q = clamp(p + ivec2(i, j), ivec2(0), hi);
      vec4 s = texelFetch(tCur, q, 0);
      vec3 y = ycc(squash(s.rgb));
      m1 += y; m2 += y * y;
      lo = min(lo, y); up = max(up, y);
      alo = min(alo, s.a); aup = max(aup, s.a);
      // Abtastort dieses Bildpunkts im unversetzten Bild: Nachbar + Versatz
      vec2 o = vec2(float(i), float(j)) + uJitter;
      float w = exp(-2.3 * dot(o, o));
      cur += vec4(y, s.a) * w; ws += w;
      // nächstgelegene Tiefe der Nachbarschaft: Kanten wandern mit dem Vordergrund
      float d = texelFetch(tDepth, q, 0).r;
      if (d < dn) { dn = d; dp = q; }
    }
  }
  cur /= ws;
  vec4 o = cur;
  if (uFresh < 0.5) {
    vec4 w = uInvVP * vec4((vec2(dp) + 0.5) * uTexel * 2.0 - 1.0, dn * 2.0 - 1.0, 1.0);
    vec3 world = w.xyz / w.w;
    vec4 c1 = uCurVP * vec4(world, 1.0);
    vec3 r = world - uFigure;
    if (dot(r.xz, r.xz) < 0.8 && r.y > -0.1 && r.y < 2.6) world -= uFigureStep;
    vec4 c0 = uPrevVP * vec4(world, 1.0);
    vec2 vel = (c1.xy / c1.w - c0.xy / c0.w) * 0.5, huv = vUv - vel;
    if (c0.w > 0.0 && all(greaterThan(huv, vec2(0.0))) && all(lessThan(huv, vec2(1.0)))) {
      vec4 h = history(huv);
      vec3 hy = ycc(squash(h.rgb));
      m1 /= 9.0;
      vec3 sd = sqrt(max(m2 / 9.0 - m1 * m1, vec3(0.0)));
      // schnelle Bewegung: enger begrenzen, neuer Anteil größer
      float px = length(vel / uTexel);
      vec3 e = sd * mix(1.5, 1.0, clamp(px * 0.25, 0.0, 1.0)) + 1e-4;
      vec3 a = max(lo, m1 - e), b = min(up, m1 + e);
      vec3 mid = 0.5 * (a + b), half_ = 0.5 * (b - a) + 1e-5, v = hy - mid, av = abs(v / half_);
      float k = max(av.x, max(av.y, av.z));
      if (k > 1.0) hy = mid + v / k;
      o = mix(vec4(hy, clamp(h.a, alo, aup)), cur, alo < 0.01 ? 0.7 : mix(0.07, 0.16, clamp(px * 0.1, 0.0, 1.0))); // Vögel, Falter: fast nur dieses Bild
    }
  }
  gl_FragColor = vec4(expand(clamp(rgb(o.xyz), 0.0, 0.999)), o.a);
}`;
