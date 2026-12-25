/**
 * LOOK (Rolle W) – Werkzeuge für prozedurale, kachelbare Texturen (Pixelfelder statt Pinselstriche).
 *
 * - `fbm`: periodisches Wertrauschen (mehrere Oktaven, je Achse eigene Periode) → weiche Flecken, Maserung, Wolken
 * - `cells`: periodisches Zellrauschen (Voronoi) mit echtem Abstand zur Zellkante → Bruchstein, Pflaster, Dellen
 * - `Img`: RGBA-Puffer mit Mischhilfen; am Ende per `toCanvas` in eine Leinwand
 *
 * Alle Felder sind nahtlos kachelbar (Gitter modulo Periode). Kosten: O(Pixel × Oktaven) bzw. O(Pixel × 9) –
 * bei 512² wenige Millisekunden je Feld; erzeugt wird einmal beim Laden (gemeinsame Materialbibliothek).
 */

/** Ganzzahl-Hash → [0, 1) */
export function hash01(x: number, y: number, s: number): number {
  // Kombination + murmur3-Finalisierer (gute Durchmischung auch kleiner Gitterkoordinaten)
  let h = (Math.imul(x | 0, 0x27d4eb2d) + Math.imul(y | 0, 0x165667b1) + Math.imul(s | 0, 0x9e3779b9)) | 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * Periodisches fBm-Wertrauschen auf S×S Pixeln, Werte in [0, 1].
 * `px`/`py`: Gitterzellen der ersten Oktave je Kachel (ganzzahlig, je Oktave verdoppelt).
 */
export function fbm(S: number, px: number, py: number, octaves: number, seed: number, gain = 0.5): Float32Array {
  // niederfrequente Felder auf kleinerem Raster rechnen und hochskalieren (gleiches Ergebnis, weniger Arbeit)
  const maxP = Math.max(px, py) * 2 ** (octaves - 1);
  let R = 32;
  while (R < maxP * 4 && R < S) R *= 2;
  if (R < S) return upsample(fbmAt(R, px, py, octaves, seed, gain), R, S);
  return fbmAt(S, px, py, octaves, seed, gain);
}

/** bilineare, kachelbare Vergrößerung eines R×R-Feldes auf S×S */
function upsample(src: Float32Array, R: number, S: number): Float32Array {
  const out = new Float32Array(S * S);
  const k = R / S;
  for (let y = 0; y < S; y++) {
    const v = y * k - 0.5 + R;
    const j0 = Math.floor(v);
    const fy = v - j0;
    const r0 = (j0 % R) * R, r1 = ((j0 + 1) % R) * R;
    for (let x = 0; x < S; x++) {
      const u = x * k - 0.5 + R;
      const i0 = Math.floor(u);
      const fx = u - i0;
      const a0 = i0 % R, a1 = (i0 + 1) % R;
      const top = src[r0 + a0] + (src[r0 + a1] - src[r0 + a0]) * fx;
      const bot = src[r1 + a0] + (src[r1 + a1] - src[r1 + a0]) * fx;
      out[y * S + x] = top + (bot - top) * fy;
    }
  }
  return out;
}

function fbmAt(S: number, px: number, py: number, octaves: number, seed: number, gain: number): Float32Array {
  const out = new Float32Array(S * S);
  let amp = 1;
  let total = 0;
  const rowW = new Float32Array(S);
  const rowI0 = new Int32Array(S);
  const rowI1 = new Int32Array(S);
  for (let o = 0; o < octaves; o++) {
    const Px = Math.max(1, Math.round(px * 2 ** o));
    const Py = Math.max(1, Math.round(py * 2 ** o));
    const lat = new Float32Array(Px * Py);
    for (let j = 0; j < Py; j++) for (let i = 0; i < Px; i++) lat[j * Px + i] = hash01(i, j, seed * 131 + o * 7919);
    // x-Gewichte je Spalte vorab
    for (let x = 0; x < S; x++) {
      const u = (x / S) * Px;
      const i0 = Math.floor(u);
      const f = u - i0;
      rowW[x] = f * f * (3 - 2 * f);
      rowI0[x] = i0 % Px;
      rowI1[x] = (i0 + 1) % Px;
    }
    for (let y = 0; y < S; y++) {
      const v = (y / S) * Py;
      const j0 = Math.floor(v);
      let g = v - j0;
      g = g * g * (3 - 2 * g);
      const r0 = (j0 % Py) * Px, r1 = ((j0 + 1) % Py) * Px;
      const base = y * S;
      for (let x = 0; x < S; x++) {
        const w = rowW[x];
        const a = lat[r0 + rowI0[x]], b = lat[r0 + rowI1[x]];
        const c = lat[r1 + rowI0[x]], d = lat[r1 + rowI1[x]];
        const top = a + (b - a) * w, bot = c + (d - c) * w;
        out[base + x] += (top + (bot - top) * g) * amp;
      }
    }
    total += amp;
    amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

/** Kontrast um 0,5 strecken und auf [0, 1] begrenzen (Wertrauschen liegt meist eng um 0,5) */
export function stretch(f: Float32Array, k: number): Float32Array {
  for (let i = 0; i < f.length; i++) f[i] = clamp01(0.5 + (f[i] - 0.5) * k);
  return f;
}

export interface CellField {
  /** Index der nächsten Zelle (0 … gx·gy−1) */
  id: Int32Array;
  /** Abstand zur nächsten Zellgrenze (Pixel, im gestreckten Raum) */
  edge: Float32Array;
  /** Abstand zum Zellpunkt (Pixel) */
  f1: Float32Array;
  count: number;
}

/**
 * Periodisches Zellrauschen: gx × gy Zellen mit je einem verschobenen Punkt (jitter 0 … 1). `ax` streckt die
 * x-Achse (> 1 → breite, flache Steine). Liefert je Pixel Zelle, Kantenabstand und Abstand zum Punkt.
 */
export function cells(S: number, gx: number, gy: number, jitter: number, seed: number, ax = 1): CellField {
  const n = gx * gy;
  const cx = new Float32Array(n), cy = new Float32Array(n);
  const sx = S / gx, sy = S / gy;
  for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) {
    const k = j * gx + i;
    cx[k] = (i + 0.5 + (hash01(i, j, seed) - 0.5) * jitter) * sx;
    cy[k] = (j + 0.5 + (hash01(i, j, seed + 77) - 0.5) * jitter) * sy;
  }
  const id = new Int32Array(S * S);
  const edge = new Float32Array(S * S);
  const f1 = new Float32Array(S * S);
  const iax = 1 / ax;
  // Nachbarn (bis 2 Zellen weit bei starker Verschiebung)
  const R = jitter > 0.9 ? 2 : 1;
  const nb = (2 * R + 1) * (2 * R + 1);
  const nx = new Float32Array(nb), ny = new Float32Array(nb);
  const nk = new Int32Array(nb);
  for (let y = 0; y < S; y++) {
    const cj = Math.floor(y / sy);
    for (let x = 0; x < S; x++) {
      const ci = Math.floor(x / sx);
      let m = 0;
      let best = Infinity, bi = 0;
      for (let dj = -R; dj <= R; dj++) {
        for (let di = -R; di <= R; di++) {
          let ii = ci + di, jj = cj + dj;
          let ox = 0, oy = 0;
          if (ii < 0) { ii += gx; ox = -S; } else if (ii >= gx) { ii -= gx; ox = S; }
          if (jj < 0) { jj += gy; oy = -S; } else if (jj >= gy) { jj -= gy; oy = S; }
          const k = jj * gx + ii;
          const px = (cx[k] + ox) * iax, py = cy[k] + oy;
          nx[m] = px; ny[m] = py; nk[m] = k;
          const dx = x * iax - px, dy = y - py;
          const d = dx * dx + dy * dy;
          if (d < best) { best = d; bi = m; }
          m++;
        }
      }
      // echter Kantenabstand: Abstand zur Mittelsenkrechten zwischen nächstem und jedem anderen Punkt
      const ax0 = nx[bi], ay0 = ny[bi];
      const qx = x * iax, qy = y;
      let e = Infinity;
      for (let t = 0; t < m; t++) {
        if (t === bi) continue;
        const bx = nx[t] - ax0, by = ny[t] - ay0;
        const L = Math.sqrt(bx * bx + by * by) || 1;
        const d = ((ax0 + nx[t]) / 2 - qx) * (bx / L) + ((ay0 + ny[t]) / 2 - qy) * (by / L);
        if (d < e) e = d;
      }
      const o = y * S + x;
      id[o] = nk[bi];
      edge[o] = e;
      f1[o] = Math.sqrt(best);
    }
  }
  return { id, edge, f1, count: n };
}

/** Zufallswerte je Zelle/Index vorab (statt Hash je Pixel) */
export function randTable(count: number, k: number, seed: number): Float32Array {
  const t = new Float32Array(count);
  for (let i = 0; i < count; i++) t[i] = hash01(i, k, seed);
  return t;
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function smooth(a: number, b: number, v: number): number {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
}

/** RGBA-Bildpuffer (Werte 0 … 1 je Kanal beim Schreiben) */
export class Img {
  readonly d: Float32Array;
  constructor(readonly S: number) {
    this.d = new Float32Array(S * S * 3);
  }
  set(i: number, r: number, g: number, b: number): void {
    const o = i * 3;
    this.d[o] = r; this.d[o + 1] = g; this.d[o + 2] = b;
  }
  /** mit Farbe (r,g,b) zu Anteil t überblenden */
  mix(i: number, r: number, g: number, b: number, t: number): void {
    if (t <= 0) return;
    const o = i * 3, d = this.d;
    d[o] += (r - d[o]) * t; d[o + 1] += (g - d[o + 1]) * t; d[o + 2] += (b - d[o + 2]) * t;
  }
  mul(i: number, f: number): void {
    const o = i * 3, d = this.d;
    d[o] *= f; d[o + 1] *= f; d[o + 2] *= f;
  }
  gray(i: number, v: number): void {
    const o = i * 3;
    this.d[o] = this.d[o + 1] = this.d[o + 2] = v;
  }
  toCanvas(): HTMLCanvasElement {
    const S = this.S;
    const c = makeCanvas(S, S);
    const ctx = c.getContext('2d')!;
    const im = ctx.createImageData(S, S);
    const p = im.data, d = this.d;
    for (let i = 0, n = S * S; i < n; i++) {
      p[i * 4] = d[i * 3] * 255;
      p[i * 4 + 1] = d[i * 3 + 1] * 255;
      p[i * 4 + 2] = d[i * 3 + 2] * 255;
      p[i * 4 + 3] = 255;
    }
    ctx.putImageData(im, 0, 0);
    return c;
  }
}

/** Hex-Farbe → [r, g, b] (0 … 1, sRGB-Werte wie im Canvas) */
export function rgb(hex: string): [number, number, number] {
  const v = parseInt(hex.slice(1), 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

/**
 * Leinwand anlegen – im Hauptthread ein Canvas-Element, im Worker (Texturerzeugung im Hintergrund, siehe
 * texWorker.ts) eine OffscreenCanvas. Beide bieten dieselbe 2D-Zeichen-API; der Typ bleibt der des Elements.
 */
export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  if (typeof document === 'undefined' && typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h) as unknown as HTMLCanvasElement;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}
