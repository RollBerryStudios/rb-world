import * as THREE from 'three';
import { clamp, mulberry32, smoothstep } from '../../core/math';
import { tileNoise } from './textures';

/**
 * Laub-Atlas (1024²): alle Bäume, Büsche und Hecken teilen sich diese eine Textur (ein Drawcall je Baumstufe).
 *
 *   ┌───────────────┬───────────────┐
 *   │ broad         │ small         │   broad = Büschel gelappter Blätter (Eiche, Sträucher)
 *   │               │               │   small = Zweige mit kleinen spitzen Blättern (Birke)
 *   ├───────────────┼───────┬───────┤   conifer = Nadelzweig (Fuß unten, Spitze oben)
 *   │ conifer       │ rough │ white │   rough/white = Borke Eiche/Birke, deckend, waagrecht nahtlos
 *   │               ├───────┴───────┤   carpet = geschlossenes Laub (deckend) für das dunkle Kroneninnere
 *   │               │ carpet        │
 *   └───────────────┴───────────────┘
 *
 * Gezeichnet wird ohne Canvas (reine Rechnung, analytische Kantenglättung): dieselben Daten liest auch der
 * Software-Rasterisierer der Impostoren. Die Farbe ist ein Helligkeits-/Farbfaktor (linear, Mittel `LEAF_MEAN`),
 * die eigentliche Farbe tragen die Vertexfarben. Die Mipmaps sind selbst gerechnet und behalten je Zelle die
 * Deckung bei – sonst würden ferne Kronen beim Alpha-Test ausdünnen.
 */

export const LEAF_SIZE = 1024;
/** mittlerer Helligkeitsfaktor der Textur (linear); Vertexfarben werden durch ihn geteilt */
export const LEAF_MEAN = 0.6;
/** Schwelle des Alpha-Tests */
export const LEAF_ALPHA = 0.5;

/** Ausschnitt im Atlas (u0, v0, u1, v1), v = 0 unten */
export type UvRect = readonly [number, number, number, number];

const IN = 0.004;
export const LEAF_UV: Record<'broad' | 'small' | 'conifer' | 'rough' | 'white' | 'carpet', UvRect> = {
  broad: [IN, 0.5 + IN, 0.5 - IN, 1 - IN],
  small: [0.5 + IN, 0.5 + IN, 1 - IN, 1 - IN],
  conifer: [IN, IN, 0.5 - IN, 0.5 - IN],
  rough: [0.5 + IN, 0.25 + IN, 0.75 - IN, 0.5 - IN],
  white: [0.75 + IN, 0.25 + IN, 1 - IN, 0.5 - IN],
  carpet: [0.5 + IN, IN, 1 - IN, 0.25 - IN],
};

/** Zeichenfläche: linearer Farbfaktor + Deckung, Zeile 0 = unten */
class Sheet {
  readonly rgb: Float32Array;
  readonly a: Float32Array;
  constructor(readonly w: number, readonly h: number, base: number) {
    this.rgb = new Float32Array(w * h * 3).fill(base);
    this.a = new Float32Array(w * h);
  }

  put(i: number, r: number, g: number, b: number, cov: number): void {
    const c = this.rgb;
    c[i * 3] += (r - c[i * 3]) * cov;
    c[i * 3 + 1] += (g - c[i * 3 + 1]) * cov;
    c[i * 3 + 2] += (b - c[i * 3 + 2]) * cov;
    if (cov > this.a[i]) this.a[i] = cov;
  }

  shade(i: number, k: number): void {
    const c = this.rgb;
    c[i * 3] *= k;
    c[i * 3 + 1] *= k;
    c[i * 3 + 2] *= k;
  }

  /** deckender Strich mit runden Enden (Zweige, Nadeln), `r0`/`r1` = halbe Breite am Anfang/Ende (Pixel) */
  stroke(x0: number, y0: number, x1: number, y1: number, r0: number, r1: number, r: number, g: number, b: number): void {
    const R = Math.max(r0, r1) + 1.5;
    const xa = Math.max(0, Math.floor(Math.min(x0, x1) - R)), xb = Math.min(this.w - 1, Math.ceil(Math.max(x0, x1) + R));
    const ya = Math.max(0, Math.floor(Math.min(y0, y1) - R)), yb = Math.min(this.h - 1, Math.ceil(Math.max(y0, y1) + R));
    const dx = x1 - x0, dy = y1 - y0;
    const l2 = dx * dx + dy * dy || 1;
    for (let y = ya; y <= yb; y++) {
      for (let x = xa; x <= xb; x++) {
        const px = x + 0.5 - x0, py = y + 0.5 - y0;
        const t = clamp((px * dx + py * dy) / l2, 0, 1);
        const d = Math.hypot(px - dx * t, py - dy * t);
        const cov = clamp(r0 + (r1 - r0) * t - d + 0.5, 0, 1);
        if (cov <= 0) continue;
        const k = 0.82 + 0.3 * t;
        this.put(y * this.w + x, r * k, g * k, b * k, cov);
      }
    }
  }
}

type LeafShape = 'oak' | 'birch';

/** halbe Blattbreite (Anteil der Länge) an der Stelle a = 0 Stiel … 1 Spitze */
function leafWidth(shape: LeafShape, a: number): number {
  if (a <= 0 || a >= 1) return 0;
  if (shape === 'birch') return 0.36 * Math.pow(Math.sin(Math.PI * Math.pow(a, 0.62)), 0.9) * (1 - 0.25 * a);
  const body = 0.31 * Math.pow(Math.sin(Math.PI * Math.pow(a, 1.12)), 0.72);
  // Lappen: runde Bögen, Buchten dazwischen
  return body * (0.8 + 0.24 * Math.cos((a * 3.6 + 0.35) * Math.PI * 2) * smoothstep(0.05, 0.3, a) * (1 - smoothstep(0.8, 1, a) * 0.5));
}

/** Blattbreiten als Tabelle: der Atlas fragt sie über eine Million Mal ab */
const WIDTHS = {} as Record<LeafShape, Float32Array>;
function widths(shape: LeafShape): Float32Array {
  return (WIDTHS[shape] ??= Float32Array.from({ length: 1025 }, (_, i) => leafWidth(shape, clamp(i / 1024, 0.001, 0.999))));
}

/** ein Blatt: Stiel bei (x, y), Richtung `ang`, Länge `len` in Pixeln; wirft einen weichen Schatten auf darunterliegende */
function leaf(s: Sheet, shape: LeafShape, x: number, y: number, ang: number, len: number, tone: number, warm: number): void {
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const table = widths(shape);
  // breiter als 0,37 der Länge ist kein Blatt; 8 Pixel daneben endet auch der Schatten
  const wide = 0.37 + 8 / len;
  const R = len * 0.56 + 9;
  const mx = x + ca * len * 0.5, my = y + sa * len * 0.5;
  const xa = Math.max(0, Math.floor(mx - R)), xb = Math.min(s.w - 1, Math.ceil(mx + R));
  const ya = Math.max(0, Math.floor(my - R)), yb = Math.min(s.h - 1, Math.ceil(my + R));
  for (let py = ya; py <= yb; py++) {
    for (let px = xa; px <= xb; px++) {
      const dx = px + 0.5 - x, dy = py + 0.5 - y;
      const a = (dx * ca + dy * sa) / len;
      const b = (-dx * sa + dy * ca) / len;
      if (a < -0.12 || a > 1.12 || b > wide || b < -wide) continue;
      const w = table[a <= 0 ? 0 : a >= 1 ? 1024 : (a * 1024 + 0.5) | 0];
      const over = a < 0 ? -a : a > 1 ? a - 1 : 0;
      const d = (w - Math.abs(b) - over) * len; // > 0 innen (Pixel, näherungsweise)
      const i = py * s.w + px;
      if (d <= -8) continue;
      if (d < 0.5) {
        const sh = 1 + d / 8;
        if (sh > 0) s.shade(i, 1 - 0.16 * sh);
      }
      const cov = clamp(d * 0.8 + 0.5, 0, 1);
      if (cov <= 0) continue;
      const rib = Math.exp(-((b * len) ** 2) / 2.2) * (1 - a * 0.6);
      const vein = Math.sin((a - Math.abs(b) * 0.9) * (shape === 'oak' ? 34 : 46));
      const edge = smoothstep(0, 0.09, w - Math.abs(b));
      const k = tone * (0.8 + 0.26 * a) * (b > 0 ? 1.08 : 0.9) * (0.86 + 0.14 * edge) * (1 + 0.045 * vein) * (1 + 0.28 * rib);
      s.put(i, k * (1 + warm), k, k * (1 - warm * 0.6), cov);
    }
  }
}

/** Büschel gelappter Blätter: von innen (dunkel) nach außen (hell) geschichtet, ausgefranster Umriss */
function broadSheet(S: number): Sheet {
  const s = new Sheet(S, S, LEAF_MEAN * 0.8);
  const rnd = mulberry32(4711);
  const N = 210;
  const c = S / 2;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rnd() * 0.5;
    const l = S * (0.3 + rnd() * 0.1);
    s.stroke(c, c, c + Math.cos(a) * l * 0.85, c + Math.sin(a) * l * 0.85, 3, 1.2, 0.3, 0.22, 0.16);
  }
  for (let i = 0; i < N; i++) {
    const t = i / N;
    const a = i * 2.39996 + (rnd() - 0.5) * 0.7;
    // außen beginnen, zur Mitte hin überdecken: die äußeren Blätter liegen unten
    const rr = Math.sqrt(1 - t) * (0.86 + 0.14 * Math.sin(a * 3 + 0.8)) * 0.4 * S;
    const len = S * (0.082 + rnd() * 0.032) * (t < 0.3 ? 1.08 : 1);
    const dir = a + (rnd() - 0.5) * 1.5;
    const x = c + Math.cos(a) * rr - Math.cos(dir) * len * 0.35, y = c + Math.sin(a) * rr - Math.sin(dir) * len * 0.35;
    leaf(s, 'oak', x, y, dir, len, 0.36 + 0.24 * t + rnd() * 0.32, (rnd() - 0.4) * 0.2);
  }
  return s;
}

/** Zweige mit kleinen spitzen Blättern, leicht hängend, luftiger als das Eichenlaub */
function smallSheet(S: number): Sheet {
  const s = new Sheet(S, S, LEAF_MEAN * 0.85);
  const rnd = mulberry32(913);
  const c = S / 2;
  const twigs: { x: number; y: number; a: number }[] = [];
  for (let i = 0; i < 17; i++) {
    const a = (i / 17) * Math.PI * 2 + (rnd() - 0.5) * 0.4;
    const len = S * (0.31 + rnd() * 0.11);
    let x = c + Math.cos(a) * S * 0.02, y = c + S * 0.05 + Math.sin(a) * S * 0.02;
    let dir = a;
    const steps = 11;
    for (let k = 0; k < steps; k++) {
      // Schwerkraft biegt die Zweigspitzen nach unten
      const down = Math.atan2(Math.sin(-Math.PI / 2 - dir), Math.cos(-Math.PI / 2 - dir));
      dir += down * 0.046;
      const nx = x + (Math.cos(dir) * len) / steps, ny = y + (Math.sin(dir) * len) / steps;
      s.stroke(x, y, nx, ny, 2 - k * 0.12, 1.9 - k * 0.12, 0.36, 0.26, 0.2);
      twigs.push({ x: nx, y: ny, a: dir });
      x = nx;
      y = ny;
    }
  }
  const order = twigs.map((t) => ({ t, k: rnd() })).sort((p, q) => p.k - q.k);
  order.forEach(({ t }, i) => {
    for (const side of [1, -1]) {
      const dir = t.a + side * (0.7 + rnd() * 0.6);
      const len = S * (0.054 + rnd() * 0.022);
      leaf(s, 'birch', t.x, t.y, dir, len, 0.4 + 0.18 * (i / order.length) + rnd() * 0.32, (rnd() - 0.3) * 0.2);
    }
  });
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    leaf(s, 'birch', c + Math.cos(a) * S * 0.012, c + S * 0.05 + Math.sin(a) * S * 0.012, a, S * (0.07 + rnd() * 0.02), 0.5 + rnd() * 0.26, (rnd() - 0.3) * 0.2);
  }
  return s;
}

/** Nadelzweig: Achse von unten nach oben, Seitenzweige schräg nach vorn, dichte Nadeln */
function coniferSheet(S: number): Sheet {
  const s = new Sheet(S, S, LEAF_MEAN * 0.7);
  const rnd = mulberry32(77);
  const cx = S / 2;
  const needles = (x0: number, y0: number, x1: number, y1: number, l: number, tone: number) => {
    const dx = x1 - x0, dy = y1 - y0;
    const L = Math.hypot(dx, dy);
    const ang = Math.atan2(dy, dx);
    const n = Math.max(4, Math.round(L / 4.2));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      const px = x0 + dx * t, py = y0 + dy * t;
      for (const side of [1, -1]) {
        const a = ang + side * (0.62 + rnd() * 0.35);
        const nl = l * (0.8 + rnd() * 0.4) * (1 - 0.35 * t);
        const w = tone * (0.72 + 0.4 * t + rnd() * 0.22);
        s.stroke(px, py, px + Math.cos(a) * nl, py + Math.sin(a) * nl, 1.9, 0.9, w * 0.96, w, w * 0.94);
      }
    }
    s.stroke(x0, y0, x1, y1, 2, 1.2, 0.3, 0.24, 0.17);
  };
  const N = 17;
  for (let i = 0; i < N; i++) {
    const t = i / N;
    const y = S * (0.02 + t * 0.84);
    const reach = S * 0.47 * Math.pow(1 - t, 0.75) * smoothstep(-0.16, 0.12, t) * (0.86 + rnd() * 0.2);
    for (const side of [1, -1]) {
      const a = Math.PI / 2 - side * (1.02 - t * 0.25 + (rnd() - 0.5) * 0.14);
      const x1 = clamp(cx + Math.cos(a) * reach * 1.12, 12, S - 12), y1 = Math.min(S - 8, y + Math.sin(a) * reach);
      const tone = 0.5 + 0.2 * t + rnd() * 0.12;
      // Nebenzweige
      for (const q of [0.42, 0.7]) {
        const bx = cx + (x1 - cx) * q, by = y + (y1 - y) * q;
        for (const s2 of [1, -1]) {
          const a2 = a + s2 * 0.62;
          const l2 = reach * 0.3 * (1.2 - q);
          needles(bx, by, bx + Math.cos(a2) * l2, Math.min(S - 6, by + Math.sin(a2) * l2), S * 0.026, tone * 0.94);
        }
      }
      needles(cx, y, x1, y1, S * 0.032, tone);
    }
  }
  needles(cx, S * 0.55, cx, S * 0.965, S * 0.034, 0.78);
  s.stroke(cx, 0, cx, S * 0.9, 4, 1.6, 0.3, 0.23, 0.16);
  return s;
}

/** Borke der Eiche: senkrechte Platten mit tiefen Rissen (waagrecht nahtlos) */
function roughBark(S: number): Sheet {
  const s = new Sheet(S, S, LEAF_MEAN);
  s.a.fill(1);
  const n1 = tileNoise(S, 4, 4, 31), n2 = tileNoise(S, 8, 4, 32), n3 = tileNoise(S, 16, 3, 33);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const warp = (n1[i] - 0.5) * 1.9;
      const u = (x / S) * 9 + warp;
      const cell = Math.floor(u);
      const f = u - cell;
      const row = Math.floor((y / S) * 3.2 + cell * 0.37 + (n2[i] - 0.5) * 0.7);
      const g = ((y / S) * 3.2 + cell * 0.37 + (n2[i] - 0.5) * 0.7) - row;
      const crack = Math.min(f, 1 - f) * 2;
      const cross = Math.min(g, 1 - g) * 5;
      const h = smoothstep(0.02, 0.42, Math.min(crack, cross + 0.12)) * (0.84 + 0.32 * n3[i]);
      const plate = 0.92 + 0.16 * ((((cell * 7 + row * 13) % 5) + 5) % 5) / 5;
      const k = LEAF_MEAN * (0.36 + 0.82 * h) * plate;
      s.rgb[i * 3] = k * 1.03;
      s.rgb[i * 3 + 1] = k;
      s.rgb[i * 3 + 2] = k * 0.95;
    }
  }
  return s;
}

/** Birkenrinde: hell und glatt, waagrechte Korkporen, einzelne schwarze Risse */
function whiteBark(S: number): Sheet {
  const s = new Sheet(S, S, LEAF_MEAN);
  s.a.fill(1);
  const n1 = tileNoise(S, 3, 4, 51), n2 = tileNoise(S, 12, 3, 52);
  for (let i = 0; i < S * S; i++) {
    const k = LEAF_MEAN * (1.0 + 0.24 * (n1[i] - 0.5) + 0.12 * (n2[i] - 0.5));
    s.rgb[i * 3] = k * 1.02;
    s.rgb[i * 3 + 1] = k;
    s.rgb[i * 3 + 2] = k * 0.97;
  }
  const rnd = mulberry32(520);
  const dark = (cx: number, cy: number, hw: number, hh: number, k: number) => {
    for (let y = Math.max(0, Math.floor(cy - hh - 2)); y <= Math.min(S - 1, cy + hh + 2); y++) {
      for (let q = Math.floor(cx - hw - 2); q <= cx + hw + 2; q++) {
        const x = ((q % S) + S) % S;
        const i = y * S + x;
        const e = 1 - Math.hypot((q - cx) / hw, (y - cy) / (hh * (0.6 + 0.8 * n2[i])));
        if (e > 0) s.shade(i, 1 - k * smoothstep(0, 0.35, e));
      }
    }
  };
  for (let i = 0; i < 70; i++) dark(rnd() * S, 6 + rnd() * (S - 12), 5 + rnd() * 20, 0.9 + rnd() * 1.3, 0.35 + rnd() * 0.3);
  for (let i = 0; i < 7; i++) dark(rnd() * S, 20 + rnd() * (S - 40), 16 + rnd() * 26, 5 + rnd() * 8, 0.86);
  return s;
}

/** geschlossener Laubteppich (deckend) für das Kroneninnere */
function carpetSheet(W: number, H: number): Sheet {
  const s = new Sheet(W, H, LEAF_MEAN * 0.5);
  const rnd = mulberry32(64);
  for (let i = 0; i < 420; i++) {
    const dir = rnd() * Math.PI * 2;
    leaf(s, i % 3 ? 'oak' : 'birch', rnd() * W, rnd() * H, dir, H * (0.13 + rnd() * 0.06), 0.36 + 0.26 * (i / 420) + rnd() * 0.18, (rnd() - 0.4) * 0.14);
  }
  s.a.fill(1);
  return s;
}

/** linear → sRGB (8 Bit) über eine Tabelle (die Mipmaps rechnen Millionen Werte um) */
const SRGB = Uint8Array.from({ length: 4097 }, (_, i) => {
  const v = i / 4096;
  return Math.round((v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055) * 255);
});
const toSrgb8 = (v: number) => SRGB[v <= 0 ? 0 : v >= 1 ? 4096 : (v * 4096) | 0];

export interface LeafAtlas {
  size: number;
  /** linearer Farbfaktor (RGB) je Texel, Zeile 0 = unten */
  rgb: Float32Array;
  /** Deckung je Texel */
  a: Float32Array;
}

let atlas: LeafAtlas | null = null;

/** Atlas-Daten (einmal gerechnet, danach gecacht) */
export function leafAtlas(): LeafAtlas {
  if (atlas) return atlas;
  const N = LEAF_SIZE, H = N / 2, Q = N / 4;
  const rgb = new Float32Array(N * N * 3);
  const a = new Float32Array(N * N);
  const blit = (s: Sheet, ox: number, oy: number) => {
    for (let y = 0; y < s.h; y++) {
      const o = (oy + y) * N + ox;
      rgb.set(s.rgb.subarray(y * s.w * 3, (y + 1) * s.w * 3), o * 3);
      a.set(s.a.subarray(y * s.w, (y + 1) * s.w), o);
    }
  };
  blit(broadSheet(H), 0, H);
  blit(smallSheet(H), H, H);
  blit(coniferSheet(H), 0, 0);
  blit(roughBark(Q), H, Q);
  blit(whiteBark(Q), H + Q, Q);
  blit(carpetSheet(H, Q), H, 0);
  atlas = { size: N, rgb, a };
  return atlas;
}

/** nächste Mipstufe: Farbe nach Deckung gewichtet (keine dunklen Säume) */
function halve(src: LeafAtlas): LeafAtlas {
  const N = src.size >> 1;
  const rgb = new Float32Array(N * N * 3), a = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let sa = 0, sw = 0, r = 0, g = 0, b = 0;
      for (let q = 0; q < 4; q++) {
        const i = (y * 2 + (q >> 1)) * src.size + x * 2 + (q & 1);
        const w = src.a[i] + 0.02;
        sa += src.a[i];
        sw += w;
        r += src.rgb[i * 3] * w;
        g += src.rgb[i * 3 + 1] * w;
        b += src.rgb[i * 3 + 2] * w;
      }
      const o = y * N + x;
      a[o] = sa / 4;
      rgb[o * 3] = r / sw;
      rgb[o * 3 + 1] = g / sw;
      rgb[o * 3 + 2] = b / sw;
    }
  }
  return { size: N, rgb, a };
}

/** Histogramm der Deckung eines Atlas-Viertels (256 Stufen) */
function histogram(l: LeafAtlas, qx: number, qy: number): Uint32Array {
  const h = l.size >> 1;
  const out = new Uint32Array(256);
  for (let y = 0; y < h; y++) {
    for (let x = 0, o = (qy * h + y) * l.size + qx * h; x < h; x++) out[Math.min(255, (l.a[o + x] * 255) | 0)]++;
  }
  return out;
}

/** Faktor auf die Deckung, damit der Anteil der Texel über der Alpha-Schwelle `want` bleibt */
function keepCoverage(hist: Uint32Array, texels: number, want: number): number {
  let n = 0;
  for (let q = 255; q > 0; q--) {
    n += hist[q];
    if (n >= want * texels) return clamp((LEAF_ALPHA * 255) / q, 0.6, 4);
  }
  return 1;
}

function pack(l: LeafAtlas, scale: (x: number, y: number) => number): Uint8Array {
  const N = l.size;
  const d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      d[i * 4] = toSrgb8(l.rgb[i * 3]);
      d[i * 4 + 1] = toSrgb8(l.rgb[i * 3 + 1]);
      d[i * 4 + 2] = toSrgb8(l.rgb[i * 3 + 2]);
      d[i * 4 + 3] = Math.min(255, Math.round(l.a[i] * scale(x, y) * 255));
    }
  }
  return d;
}

let texture: THREE.DataTexture | null = null;

/** Laub-Atlas als Textur mit deckungstreuen Mipmaps */
export function leafTexture(): THREE.DataTexture {
  if (texture) return texture;
  const base = leafAtlas();
  const N = base.size;
  const quads: [number, number][] = [[0, 0], [0, 1], [1, 1]];
  const want = quads.map(([x, y]) => {
    const h = histogram(base, x, y);
    let n = 0;
    for (let q = Math.round(LEAF_ALPHA * 255); q < 256; q++) n += h[q];
    return n / (N * N * 0.25);
  });
  const mips: { data: Uint8Array; width: number; height: number }[] = [{ data: pack(base, () => 1), width: N, height: N }];
  let l = base;
  while (l.size > 1) {
    l = halve(l);
    const h = l.size >> 1;
    const k = [1, 1, 1];
    if (h >= 4) {
      quads.forEach(([x, y], q) => (k[q] = keepCoverage(histogram(l, x, y), h * h, want[q])));
      // sehr grobe Stufen sieht man nur auf fast senkrecht stehenden Karten: dort nicht aufblähen (sonst Flimmerpunkte)
      if (h < 16) k.fill(1);
    }
    mips.push({
      // Laubzellen: durchsichtiger Rand in jeder Stufe, sonst sickert die deckende Borke der Nachbarzelle ein
      data: pack(l, (x, y) => {
        if (x >= h && y < h) return 1;
        const cx = x % h, cy = y % h;
        if (h >= 4 && (cx === 0 || cy === 0 || cx === h - 1 || cy === h - 1)) return 0;
        return k[y < h ? 0 : x < h ? 1 : 2];
      }),
      width: l.size,
      height: l.size,
    });
  }
  const t = new THREE.DataTexture(mips[0].data, N, N, THREE.RGBAFormat);
  t.mipmaps = mips as unknown as THREE.DataTexture['mipmaps'];
  t.generateMipmaps = false;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  texture = t;
  return t;
}
