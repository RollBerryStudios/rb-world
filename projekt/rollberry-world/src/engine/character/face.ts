/**
 * Mimik der Figuren: Gesichtsausdrücke (Brauen, Lider, Mundwinkel, Kiefer, Haltung), Lippenbewegung beim Sprechen.
 * Rein numerisch (ohne three.js); der Animator wendet die Werte auf die Gesichtsknochen an
 * (BROW_L/R, MOUTH_L/R, LIDS, JAW, EYE_L/R – siehe rig.ts).
 */
import type { Mood } from './mood';

export type Expression = Mood;

export const EXPRESSIONS: readonly Expression[] = ['neutral', 'happy', 'sad', 'angry', 'surprised', 'thinking', 'worried', 'smug'];

/**
 * Ein Gesichtsausdruck. Längen in Millimetern bezogen auf einen Menschenkopf (der Animator skaliert mit der Kopfgröße).
 */
export interface FaceShape {
  /** Brauen heben (+) / senken (−) */
  browY: number;
  /** Innenkante der Brauen hoch (+, traurig/besorgt) bzw. runter (−, zornig) */
  browTilt: number;
  /** Brauen zusammenziehen (+) */
  browIn: number;
  /** Linke Braue zusätzlich anheben (fragend/verschmitzt) */
  browAsym: number;
  /** Oberlid: −0,2 weit aufgerissen … 0,5 zusammengekniffen (Radiant am Lidknochen). Seit 2.5 zurückhaltend: die Augen
   *  sollen im Gespräch lesbar bleiben, den Ausdruck tragen Brauen und Mund. */
  lid: number;
  /** Mundwinkel hoch (+) / runter (−) */
  mouthUp: number;
  /** Mund breiter (+) / schmaler (−) */
  mouthWide: number;
  /** Linker Mundwinkel zusätzlich hoch (schiefes Lächeln) */
  mouthAsym: number;
  /** Kiefer leicht geöffnet (0..1 des Sprechumfangs) */
  jaw: number;
  // Haltung (Radiant, additiv)
  headPitch: number;
  headYaw: number;
  headRoll: number;
  chestPitch: number;
  spinePitch: number;
  /** Schultern hochziehen (+) / hängen lassen (−) */
  shoulders: number;
}

const Z: FaceShape = {
  browY: 0, browTilt: 0, browIn: 0, browAsym: 0, lid: 0, mouthUp: 0, mouthWide: 0, mouthAsym: 0, jaw: 0,
  headPitch: 0, headYaw: 0, headRoll: 0, chestPitch: 0, spinePitch: 0, shoulders: 0,
};

const shape = (s: Partial<FaceShape>): FaceShape => ({ ...Z, ...s });

/** Ausdrücke (abgestimmt auf die stilisierten Köpfe; gut lesbar auch in der Halbtotalen) */
export const FACE_SHAPES: Record<Expression, FaceShape> = {
  neutral: shape({}),
  happy: shape({ browY: 1.6, browTilt: 0.35, lid: 0.05, mouthUp: 3.4, mouthWide: 1.8, jaw: 0.06, headRoll: 0.05, headPitch: -0.04, chestPitch: -0.04 }),
  sad: shape({ browY: 0.6, browTilt: 1.15, browIn: 0.4, lid: 0.2, mouthUp: -2.8, mouthWide: -0.7, headPitch: 0.17, spinePitch: 0.05, chestPitch: 0.07, shoulders: -0.07 }),
  angry: shape({ browY: -3.6, browTilt: -2.0, browIn: 2.1, lid: 0.15, mouthUp: -2.5, mouthWide: 0.7, jaw: 0.05, headPitch: 0.1, chestPitch: -0.035, spinePitch: -0.02, shoulders: 0.06 }),
  surprised: shape({ browY: 4.6, browTilt: 0.3, lid: -0.18, mouthWide: -1.3, jaw: 0.5, headPitch: -0.09, chestPitch: -0.05, shoulders: 0.09 }),
  thinking: shape({ browY: 0.6, browTilt: -0.35, browIn: 0.6, browAsym: 1.7, lid: 0.1, mouthUp: -0.7, mouthWide: -0.9, mouthAsym: -0.6, headRoll: 0.1, headYaw: 0.08, headPitch: -0.05 }),
  worried: shape({ browY: 1.5, browTilt: 1.25, browIn: 0.9, lid: 0.04, mouthUp: -1.7, mouthWide: -0.5, headPitch: 0.06, shoulders: 0.08 }),
  smug: shape({ browY: 0.3, browTilt: -0.2, browAsym: 2.3, lid: 0.15, mouthUp: 1.2, mouthWide: 0.5, mouthAsym: 2.5, headPitch: -0.08, headRoll: -0.06, chestPitch: -0.04 }),
};

const KEYS = Object.keys(Z) as (keyof FaceShape)[];

/** Gemischter Gesichtsausdruck mit weichen Übergängen */
export class FaceBlend {
  readonly weights = new Float32Array(EXPRESSIONS.length);
  private target: Expression = 'neutral';
  private intensity = 1;
  readonly current: FaceShape = { ...Z };

  constructor() {
    this.weights[0] = 1;
  }

  get expression(): Expression {
    return this.target;
  }

  set(expr: Expression, intensity = 1): void {
    this.target = EXPRESSIONS.includes(expr) ? expr : 'neutral';
    this.intensity = Math.max(0, Math.min(1.5, intensity));
  }

  /** Sofort umschalten (ohne Übergang) */
  snap(): void {
    this.weights.fill(0);
    const i = EXPRESSIONS.indexOf(this.target);
    if (this.target === 'neutral') this.weights[0] = 1;
    else {
      this.weights[i] = this.intensity;
      this.weights[0] = Math.max(0, 1 - this.intensity);
    }
    this.mix();
  }

  update(dt: number): FaceShape {
    const ti = EXPRESSIONS.indexOf(this.target);
    // Gesicht reagiert schnell, klingt etwas langsamer ab
    for (let i = 0; i < this.weights.length; i++) {
      let goal = i === ti ? this.intensity : 0;
      if (i === 0 && ti !== 0) goal = Math.max(0, 1 - this.intensity);
      const rate = goal > this.weights[i] ? 7 : 4.5;
      this.weights[i] = goal + (this.weights[i] - goal) * Math.exp(-rate * dt);
    }
    this.mix();
    return this.current;
  }

  private mix(): void {
    const c = this.current;
    for (const k of KEYS) c[k] = 0;
    for (let i = 1; i < EXPRESSIONS.length; i++) {
      const w = this.weights[i];
      if (w < 1e-4) continue;
      const s = FACE_SHAPES[EXPRESSIONS[i]];
      for (const k of KEYS) c[k] += s[k] * w;
    }
  }
}

// ───────────────────────────── Sprechen ─────────────────────────────

function hash01(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Mundbild beim Sprechen */
export interface Viseme {
  /** Kieferöffnung 0..1 */
  open: number;
  /** Lippen gerundet (o/u) 0..1 */
  round: number;
  /** Lippen breit (e/i) 0..1 */
  wide: number;
}

/**
 * Lippenbewegung bis zu einem „sprechen bis“-Zeitpunkt: Silbenrhythmus (≈ 5–6 Silben/s) mit wechselnder
 * Öffnung und Mundform; Pausen (z. B. an Satzzeichen) schließen den Mund.
 */
export class SpeechTrack {
  private t0 = 0;
  private t1 = -1;
  private pauses: [number, number][] = [];
  private seed: number;
  private sylStart = 0;
  private sylLen = 0.2;
  private sylIdx = 0;
  private lastT = 0;

  constructor(seed = 0) {
    this.seed = seed;
  }

  /** Sprechen ab `now` für `dur` Sekunden; Pausen relativ zum Beginn */
  start(now: number, dur: number, pauses: [number, number][] = []): void {
    this.t0 = now;
    this.t1 = now + Math.max(0, dur);
    this.pauses = pauses.filter((p) => p[1] > p[0]).map((p) => [now + p[0], now + p[1]] as [number, number]);
    this.sylStart = now;
    this.sylIdx = Math.floor(this.seed * 1000);
    this.sylLen = this.nextLen();
  }

  stop(now: number): void {
    if (this.t1 > now) this.t1 = now;
  }

  /** Spricht gerade (inkl. kurzer Pausen) */
  active(now: number): boolean {
    return now >= this.t0 && now < this.t1;
  }

  /** Verbleibende Sprechzeit */
  remaining(now: number): number {
    return Math.max(0, this.t1 - now);
  }

  private nextLen(): number {
    return 0.15 + hash01(this.sylIdx + this.seed * 97) * 0.11;
  }

  private inPause(t: number): number {
    // 0 = spricht, 1 = Pause (weiche Ränder 60 ms)
    let p = 0;
    for (const [a, b] of this.pauses) {
      if (t < a - 0.06 || t > b + 0.06) continue;
      const k = Math.min(1, Math.min(t - (a - 0.06), b + 0.06 - t) / 0.06);
      p = Math.max(p, k);
    }
    return p;
  }

  sample(now: number, out: Viseme): Viseme {
    out.open = out.round = out.wide = 0;
    if (now < this.t0 || now >= this.t1) return out;
    if (now < this.lastT) this.sylStart = now;
    this.lastT = now;
    while (now - this.sylStart > this.sylLen) {
      this.sylStart += this.sylLen;
      this.sylIdx++;
      this.sylLen = this.nextLen();
    }
    const u = (now - this.sylStart) / this.sylLen;
    const h = hash01(this.sylIdx * 3.7 + this.seed * 13);
    const amp = 0.45 + 0.55 * h;
    let open = Math.pow(Math.sin(Math.PI * u), 0.85) * amp;
    // Satzende/Pause
    open *= 1 - this.inPause(now);
    const fadeIn = Math.min(1, (now - this.t0) / 0.08);
    const fadeOut = Math.max(0, Math.min(1, (this.t1 - now) / 0.12));
    open *= fadeIn * fadeOut;
    const shape = hash01(this.sylIdx * 1.3 + 5 + this.seed);
    out.open = Math.max(0, Math.min(1, open));
    out.round = shape < 0.3 ? (0.3 - shape) / 0.3 : 0;
    out.wide = shape > 0.65 ? (shape - 0.65) / 0.35 : 0;
    return out;
  }
}
