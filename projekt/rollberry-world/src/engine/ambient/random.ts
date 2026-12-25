/**
 * Deterministische Hilfsfunktionen für die lebendige Welt (ohne three.js, in Node testbar).
 * Alles, was den Spielstand berühren könnte (Wetter), wird aus Hashes von Spieltag/-zeit abgeleitet –
 * nie aus Math.random() pro Bild.
 */

/** Ganzzahl-Hash (32 Bit) aus beliebig vielen Zahlen. */
export function ihash(...vals: number[]): number {
  let h = 0x811c9dc5 | 0;
  for (const v of vals) {
    // Zahl in zwei 32-Bit-Hälften zerlegen (auch Nachkommastellen/negativ stabil)
    const lo = Math.floor(v) | 0;
    const hi = Math.floor((v - Math.floor(v)) * 4294967296) | 0;
    h = Math.imul(h ^ lo, 0x01000193);
    h ^= h >>> 15;
    h = Math.imul(h ^ hi, 0x2c1b3c6d);
    h ^= h >>> 12;
  }
  h = Math.imul(h ^ (h >>> 16), 0x297a2d39);
  h ^= h >>> 15;
  return h >>> 0;
}

/** Hash → [0, 1) */
export function hashU(...vals: number[]): number {
  return ihash(...vals) / 4294967296;
}

/** Glatte 1D-Wertrauschen-Funktion → [0, 1] (kubisch interpoliert, stetig differenzierbar). */
export function smoothNoise(t: number, seed = 0): number {
  const i = Math.floor(t);
  const f = t - i;
  const a = hashU(i, seed);
  const b = hashU(i + 1, seed);
  const u = f * f * (3 - 2 * f);
  return a + (b - a) * u;
}

/** Fraktales 1D-Rauschen (2–4 Oktaven) → [0, 1] */
export function fbm1(t: number, seed = 0, octaves = 3): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let f = 1;
  for (let o = 0; o < octaves; o++) {
    sum += smoothNoise(t * f, seed + o * 17) * amp;
    norm += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return sum / norm;
}

/** Kleiner, schneller Pseudozufall (mulberry32) */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export function smoothstep(a: number, b: number, v: number): number {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
}
/** Bildratenunabhängiges Annähern */
export function damp(a: number, b: number, lambda: number, dt: number): number {
  return b + (a - b) * Math.exp(-lambda * dt);
}
