import { cells, fbm, hash01, smooth, stretch } from './texgen';

/**
 * Oberflächenkarten des Bau-Atlas (3.4, ohne three.js – läuft im Textur-Worker).
 *
 * Je Bautextur eine Karte RGBA: R, G = Neigung des Reliefs entlang u und v, B = Höhe, A = Abweichung der Rauheit
 * (128 = keine). Aus dem Höhenbild vorab gerechnet: ein Abgriff im Shader statt drei, und die Neigung hängt nicht mehr
 * davon ab, wie groß ein Bildpunkt gerade ist (vorher wurde das Relief zur Kamera hin flacher).
 *
 * Dazu `detailData`: feine Struktur je Stoffart (Faser, Korn, Putz, Gewebe, Metall) in fünffacher Dichte – sie gibt
 * Flächen aus der Nähe Zeichnung, wo die Bautextur (rund 4 mm je Bildpunkt) weich wird. Gleiches Format.
 */

/** Neigung 1 (45°) liegt bei ±127/`SLOPE_RANGE` */
export const SLOPE_RANGE = 1.5;
/** Reliefhöhe (Bildpunkte bei 512), die ein Höhenbild von 0 bis 1 überspannt */
const HEIGHT_PX = 5;

const enc = (v: number): number => Math.max(0, Math.min(255, Math.round(128 + (v * 127) / SLOPE_RANGE)));

/** Höhen (0 … 1, S × S, Zeile 0 = v 0) → Karte an Stelle `o` von `out` */
export function writeSurface(out: Uint8Array, o: number, S: number, h: (i: number) => number, px: number, rough: (i: number, h: number) => number): void {
  for (let y = 0; y < S; y++) {
    const r0 = ((y + S - 1) % S) * S, r = y * S, r1 = ((y + 1) % S) * S;
    for (let x = 0; x < S; x++) {
      const a = (x + S - 1) % S, b = (x + 1) % S, i = r + x;
      // Sobel: gleicht die 8-Bit-Stufen der Höhenbilder aus
      const du = (h(r0 + b) - h(r0 + a) + 2 * (h(r + b) - h(r + a)) + h(r1 + b) - h(r1 + a)) / 8;
      const dv = (h(r1 + a) - h(r0 + a) + 2 * (h(r1 + x) - h(r0 + x)) + h(r1 + b) - h(r0 + b)) / 8;
      const q = (o + i) * 4;
      out[q] = enc(du * px);
      out[q + 1] = enc(dv * px);
      out[q + 2] = Math.round(h(i) * 255);
      out[q + 3] = Math.max(0, Math.min(255, Math.round(rough(i, h(i)) * 255)));
    }
  }
}

/** Oberflächenkarte einer Bautextur aus ihrem Höhenbild: Fugen und Vertiefungen rauer, Erhabenes glatter */
export function surfaceFromHeight(out: Uint8Array, layer: number, S: number, height: Uint8Array): void {
  writeSurface(out, layer * S * S, S, (i) => height[i] / 255, HEIGHT_PX * (S / 512), (_i, h) => 0.5 + (0.55 - h) * 0.7);
}

export const DETAIL_KINDS = ['flach', 'holz', 'stein', 'putz', 'gewebe', 'metall'] as const;
export const DETAIL_SIZE = 512;

/** feine Struktur je Stoffart; Mittelwert der Höhe 0,5 (hellt oder dunkelt im Mittel nicht) */
export function detailData(S = DETAIL_SIZE): Uint8Array {
  const n = S * S, out = new Uint8Array(n * 4 * DETAIL_KINDS.length);
  const layer = (k: number, h: Float32Array, px: number, rough: (i: number, h: number) => number): void => {
    let m = 0;
    for (let i = 0; i < n; i++) m += h[i];
    m = m / n - 0.5;
    for (let i = 0; i < n; i++) h[i] = Math.min(1, Math.max(0, h[i] - m));
    writeSurface(out, k * n, S, (i) => h[i], px, rough);
  };
  layer(0, new Float32Array(n).fill(0.5), 0, () => 0.5);
  // Holz: Fasern entlang v, dazu kurze dunkle Poren
  {
    const a = stretch(fbm(S, 40, 2, 3, 901), 1.8), b = stretch(fbm(S, 128, 6, 1, 902), 1.5), w = fbm(S, 4, 3, 2, 903), h = new Float32Array(n);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x, xw = (x + Math.round((w[i] - 0.5) * 18) + S) % S, j = y * S + xw;
      h[i] = 0.62 * a[j] + 0.38 * b[j];
    }
    for (let k = 0; k < 900; k++) {
      const x0 = Math.floor(hash01(k, 1, 904) * S), y0 = Math.floor(hash01(k, 2, 904) * S), len = 8 + Math.floor(hash01(k, 3, 904) * 34), d = 0.16 + 0.26 * hash01(k, 4, 904);
      for (let t = 0; t < len; t++) {
        const y = (y0 + t) % S, x = (x0 - Math.round((w[y * S + x0] - 0.5) * 18) + S) % S, e = Math.sin((Math.PI * (t + 0.5)) / len) * d;
        h[y * S + x] -= e;
        h[y * S + ((x + 1) % S)] -= e * 0.6;
      }
    }
    layer(1, h, 3.2, (_i, v) => 0.5 + (0.5 - v) * 0.6);
  }
  // Stein: Korn, Grübchen, flache Abschläge
  {
    const g = stretch(fbm(S, 64, 64, 3, 911), 1.7), l = stretch(fbm(S, 7, 7, 3, 912), 1.6), c = cells(S, 40, 40, 1, 913), h = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const pit = hash01(c.id[i], 5, 914) < 0.3 ? 1 - smooth(0.6, 3.6, c.f1[i]) : 0;
      h[i] = 0.5 + (g[i] - 0.5) * 0.42 + (l[i] - 0.5) * 0.5 - pit * 0.34;
    }
    layer(2, h, 4.2, (_i, v) => 0.5 + (0.5 - v) * 0.5);
  }
  // Putz: feiner Sand und flache Kellenzüge
  {
    const g = stretch(fbm(S, 90, 90, 2, 921), 1.5), t = stretch(fbm(S, 5, 14, 3, 922), 1.8), h = new Float32Array(n);
    for (let i = 0; i < n; i++) h[i] = 0.5 + (g[i] - 0.5) * 0.4 + (t[i] - 0.5) * 0.46;
    layer(3, h, 3.4, (_i, v) => 0.5 + (0.5 - v) * 0.35);
  }
  // Gewebe: Leinwandbindung, 72 Fäden je Kachel, ungleich dick
  {
    const T = 72, u = fbm(S, 9, 9, 2, 931), f = fbm(S, 128, 128, 1, 932), h = new Float32Array(n);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x, a = (x / S) * T, b = (y / S) * T, up = (Math.floor(a) + Math.floor(b)) % 2 === 0;
      const ca = Math.sin(Math.PI * (a % 1)), cb = Math.sin(Math.PI * (b % 1)), th = 0.85 + 0.3 * hash01(up ? Math.floor(a) : Math.floor(b), up ? 1 : 2, 933);
      h[i] = (up ? ca * (0.55 + 0.45 * cb) : cb * (0.55 + 0.45 * ca)) * 0.62 * th + (u[i] - 0.5) * 0.25 + (f[i] - 0.5) * 0.2 + 0.1;
    }
    layer(4, h, 2.6, (_i, v) => 0.5 + (0.5 - v) * 0.4);
  }
  // Metall: Hammerschläge und feine Kratzer
  {
    const c = cells(S, 9, 9, 0.9, 941), g = stretch(fbm(S, 80, 80, 2, 942), 1.4), h = new Float32Array(n);
    const R = S / 9;
    for (let i = 0; i < n; i++) h[i] = 0.5 + Math.min(1, (c.f1[i] / R) ** 2 * 1.6) * 0.42 - 0.2 + (g[i] - 0.5) * 0.09;
    for (let k = 0; k < 150; k++) {
      let x = hash01(k, 1, 943) * S, y = hash01(k, 2, 943) * S;
      const an = hash01(k, 3, 943) * Math.PI, len = 20 + hash01(k, 4, 943) * 110, d = 0.03 + 0.07 * hash01(k, 5, 943);
      for (let t = 0; t < len; t++) {
        h[((Math.floor(y) + S) % S) * S + ((Math.floor(x) + S) % S)] -= d;
        x = (x + Math.cos(an) + S) % S;
        y = (y + Math.sin(an) + S) % S;
      }
    }
    layer(5, h, 6, (i, v) => 0.5 + (0.5 - v) * 0.5 + (g[i] - 0.5) * 0.7);
  }
  return out;
}

/**
 * Feinstruktur je Atlas-Ebene (Reihenfolge ATLAS_TEXTURE_KEYS, Ebene 0 = ohne Textur):
 * [Stoffart, Stärke des Reliefs, Stärke in der Farbe, Rauheit-Verschiebung]
 */
export const DETAIL_OF: Record<string, readonly [number, number, number, number]> = {
  leer: [0, 0, 0, 0],
  plaster: [3, 0.5, 0.16, 0],
  stone: [2, 0.8, 0.3, -0.04],
  ashlar: [2, 0.7, 0.26, -0.06],
  tiles: [2, 0.5, 0.22, -0.08],
  slate: [2, 0.6, 0.2, -0.14],
  thatch: [1, 0.7, 0.35, 0],
  planks: [1, 0.55, 0.36, -0.05],
  grain: [1, 0.55, 0.34, -0.05],
  cobble: [2, 0.8, 0.3, -0.1],
  flag: [2, 0.6, 0.24, -0.14],
  metal: [5, 0.5, 0.12, 0],
  fabric: [4, 0.8, 0.3, 0],
  rock: [2, 0.8, 0.3, 0],
};
