import * as THREE from 'three';
import { GEO, Kit, pick, rockGeo, shade, staveLatheGeo, WOOD } from './b2_kit';
import { foodGeo, foldedGeo, jar, pot, sackGeo, tubeGeo, turnedGeo, wickerGeo, type Food } from './goods';
import { discBoard, openBox, put, type PartEnv } from './furniture_parts';
import { BARREL_OPEN, JAR_CLOTH, spokedWheel } from './furniture_extras';
import { valanceGeo } from './outdoor_parts';

/**
 * Zusammengesetzte Bauteile der Requisiten im Freien (Version 3.2): Fässer, Kisten, Säcke, Wagenräder, Laternen,
 * Marktware. Grundflächen, Höhen und Kollisionen bleiben Sache der Aufrufer (props.ts).
 */

const BARREL: [number, number][] = [[0, 0], [0.245, 0], [0.272, 0.14], [0.294, 0.32], [0.3, 0.45], [0.294, 0.58], [0.272, 0.76], [0.245, 0.9], [0, 0.9]];

/** Reifen um ein Fass: folgt der Wölbung, mit Niete */
function hoop(k: Kit, e: PartEnv, r0: number, r1: number, y: number, h: number, color: string): void {
  put(k, turnedGeo([[r0 - 0.004, 0], [r0 + 0.005, 0], [r0 + 0.005, 0], [r1 + 0.005, h], [r1 + 0.005, h], [r1 - 0.004, h]], 20, color, 1, 0.08), e.b2.metal, 0, y, 0);
}

export interface BarrelLook { lying?: boolean; ry?: number; color?: string; lid?: boolean; open?: boolean; scale?: number }

/** Fass (Höhe 0,9, Bauchradius 0,3); `open` zeigt die Innenseite, `lid` setzt einen Bretterdeckel auf */
export function barrelAt(e: PartEnv, k: Kit, x: number, y: number, z: number, o: BarrelLook = {}): void {
  const s = o.scale ?? 1, color = o.color ?? '#a87448';
  const kk = o.lying ? k.at(x, y + 0.3 * s, z, o.ry ?? 0, s, 0, Math.PI / 2).at(0, -0.45, 0) : k.at(x, y, z, o.ry ?? 0, s);
  kk.geo(staveLatheGeo(o.open ? 'fassoffen' : 'fass', o.open ? BARREL_OPEN : BARREL, color, 18, 0.05), e.W, 0, 0, 0, 1, 1, 1, { keepColors: true });
  const at = (yy: number): number => { for (let i = 1; i < BARREL.length - 2; i++) { const [r0, y0] = BARREL[i], [r1, y1] = BARREL[i + 1]; if (yy <= y1) return r0 + ((r1 - r0) * (yy - y0)) / (y1 - y0); } return 0.245; };
  for (const [yy, h] of [[0.02, 0.045], [0.2, 0.035], [0.665, 0.035], [0.835, 0.045]]) hoop(kk, e, at(yy), at(yy + h), yy, h, '#474440');
  const fk = kk.withDetail('fine');
  for (const yy of [0.042, 0.217, 0.682, 0.857]) fk.sphere(e.b2.metal, 0.009, 0.009, 0.006, 0, yy, at(yy) + 0.006, { color: '#7a756c', w: 6, h: 4, cast: false });
  if (o.lid) { kk.cylB(e.W, 0.232, 0.02, 0, 0.892, 0, { seg: 20, color: shade(color, 0.6) }); for (let i = 0; i < 4; i++) kk.geo(discBoard(0.246, 4, i), e.W, 0, 0.912, 0, 1, 1, 1, { color: shade('#8a5c36', 0.9 + (i % 2) * 0.14) }); }
  else if (!o.open && !o.lying) for (let i = 0; i < 4; i++) kk.geo(discBoard(0.222, 4, i), e.W, 0, 0.886, 0, 1, 1, 1, { color: shade(color, 0.8 + (i % 2) * 0.1) });
  // Spundloch
  if (o.lying) { fk.cyl(e.W, 0.026, 0.02, 0, 0.45, 0.302, { rx: Math.PI / 2, seg: 8, color: '#5a3a22' }); }
}

/** Bretterkiste mit Eckleisten, Seilgriffen und Brandzeichen; `open` zeigt den Inhalt (von außen gefüllt) */
export function crateAt(e: PartEnv, k: Kit, x: number, y: number, z: number, size = 0.7, ry = 0, color = '#b8925e', open = false): void {
  const kk = k.at(x, y, z, ry), s = size, W = e.W, n = 4, bh = (s - 0.03) / n;
  kk.boxB(W, s - 0.06, s - (open ? 0.14 : 0.03), s - 0.06, 0, 0.015, 0, { color: shade(color, 0.36), sharp: true });
  for (let i = 0; i < n; i++) for (const a of [-1, 1]) {
    const t = (q: number): string => shade(color, 0.84 + ((i * 3 + q + (a > 0 ? 1 : 0) + Math.round(s * 10)) % 5) * 0.065);
    kk.boxB(W, s - 0.03, bh - 0.007, 0.022, 0, 0.015 + i * bh, a * (s / 2 - 0.026), { color: t(0) });
    kk.boxB(W, 0.022, bh - 0.007, s - 0.075, a * (s / 2 - 0.026), 0.015 + i * bh, 0, { color: t(2) });
  }
  if (!open) for (let i = 0; i < 4; i++) kk.boxB(W, s - 0.02, 0.022, s / 4 - 0.006, 0, s - 0.022, -s / 2 + (i + 0.5) * (s / 4), { color: shade(color, 0.92 + (i % 3) * 0.07) });
  const slat = shade(color, 0.72);
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) { kk.boxB(W, 0.065, s, 0.02, a * (s / 2 - 0.034), 0, b * (s / 2 - 0.006), { color: slat }); kk.boxB(W, 0.02, s, 0.05, a * (s / 2 - 0.006), 0, b * (s / 2 - 0.04), { color: shade(slat, 0.94) }); }
    kk.rod(W, -s / 2 + 0.09, 0.07, a * (s / 2 - 0.006), s / 2 - 0.09, s - 0.09, a * (s / 2 - 0.006), 0.06, { d: 0.018, color: shade(slat, 1.06) });
  }
  const fk = kk.withDetail('fine');
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) for (const yy of [0.05, s - 0.05]) fk.sphere(e.b2.metal, 0.009, 0.009, 0.005, a * (s / 2 - 0.034), yy, b * (s / 2 + 0.005), { color: '#4a4640', w: 6, h: 4, cast: false });
    put(fk, tubeGeo([[0, 0.02, -0.075], [0.018, -0.015, -0.07], [0.034, -0.055, -0.03], [0.034, -0.06, 0.02], [0.018, -0.015, 0.07], [0, 0.02, 0.075]], 0.0085, 6, '#b89a64'), e.VC, a * (s / 2 + 0.004), s * 0.7, 0, { ry: a > 0 ? 0 : Math.PI });
    // Brandzeichen: Eichel im Kreis
    fk.part(GEO.torus(0.12, 4, 18), e.VC, a * 0.13, s * 0.3, a * (s / 2 - 0.012), 0.062, 0.062, 0.02, { color: shade(color, 0.34), cast: false });
    fk.sphere(e.VC, 0.022, 0.03, 0.003, a * 0.13, s * 0.29, a * (s / 2 - 0.013), { color: shade(color, 0.34), w: 8, h: 6, cast: false });
  }
}

const seedOf = (x: number, z: number): number => Math.floor(Math.abs(Math.sin(x * 12.9 + z * 78.2) * 43758.5) % 4);

/** Sack stehend oder liegend (Höhe ≈ 0,63) */
export function sackAt(e: PartEnv, k: Kit, x: number, y: number, z: number, color = '#c8b08a', ry = 0, s = 1, lying = false, open = false): void {
  const g = sackGeo(seedOf(x, z), open, color), o = { keepColors: true, uvScale: 0.6 };
  if (lying) k.at(x, y + 0.2 * s, z, ry, s, 0, Math.PI / 2 - 0.08).geo(g, e.b2.fabricVC, 0, -0.32, 0, 1, 1, 0.82, o);
  else k.geo(g, e.b2.fabricVC, x, y, z, s, s, s, { ...o, ry });
}

/** Wagenrad: Felge, gedrechselte Speichen, Eisenreifen; `broken` = Speichen fehlen */
export function wheelAt(e: PartEnv, k: Kit, x: number, y: number, z: number, r: number, rx = 0, ry = Math.PI / 2, broken = false): void {
  const kk = k.at(x, y, z, ry, 1, rx), f = r / 0.5;
  const w = kk.at(0, 0, 0, 0, f);
  if (broken) {
    put(w, turnedGeo([[0.448, -0.035], [0.49, -0.035], [0.49, 0.035], [0.448, 0.035], [0.448, -0.035]], 28, WOOD.mid, 1), e.W, 0, 0, 0, { rx: Math.PI / 2 });
    put(w, turnedGeo([[0, -0.09], [0.045, -0.09], [0.07, -0.05], [0.07, 0.05], [0.045, 0.09], [0, 0.09]], 12, WOOD.dark), e.W, 0, 0, 0, { rx: Math.PI / 2 });
    for (let i = 0; i < 10; i++) {
      if (i === 2 || i === 5 || i === 6) continue;
      const a = (i / 10) * Math.PI * 2, l = i === 3 ? 0.26 : 0.46;
      w.rod(e.W, Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0, Math.cos(a) * l, Math.sin(a) * l, 0, 0.018, { seg: 7, color: shade(WOOD.mid, 0.9 + (i % 3) * 0.08) });
    }
  } else {
    // spokedWheel hat eine schmale Felge (Spinnrad): in der Achse gestreckt
    spokedWheel(kk.atS(0, 0, 0, 0, 1, 1, 1.7), e.W, r * 0.985, 10, WOOD.mid);
  }
  put(w, turnedGeo([[0.485, -0.04], [0.503, -0.04], [0.503, -0.04], [0.506, 0], [0.503, 0.04], [0.503, 0.04], [0.485, 0.04]], 32, '#55514b', 1, 0.05), e.b2.metal, 0, 0, 0, { rx: Math.PI / 2 });
  for (const s of [-1, 1]) put(w, turnedGeo([[0.045, 0], [0.058, 0.004], [0.058, 0.02], [0.03, 0.03], [0, 0.03]], 12, '#4a4742', 1), e.b2.metal, 0, 0, s * 0.105, { rx: s * Math.PI / 2 });
}

/** Bretterwand aus n liegenden Brettern */
export function plankBox(e: PartEnv, k: Kit, w: number, h: number, d: number, x: number, y: number, z: number, color: string, ry = 0, n = 4): void {
  const kk = k.at(x, y, z, ry), bw = h / n;
  for (let i = 0; i < n; i++) kk.boxB(e.W, w, bw - 0.008, d, 0, i * bw, (i % 2) * 0.004, { color: shade(color, 0.88 + ((i * 2 + Math.round(w * 7)) % 4) * 0.07) });
}

/** Schmiedeeiserne Laterne, hängt am Punkt (Ring oben); `s` = Größe, Glas aus `glass` */
export function lanternAt(e: PartEnv, k: Kit, glass: THREE.Material, x: number, y: number, z: number, s = 1, ry = 0): void {
  const kk = k.at(x, y, z, ry, s), M = e.b2.metal, c = '#34332f';
  kk.part(GEO.torus(0.16, 5, 12), M, 0, -0.03, 0, 0.03, 0.03, 0.03, { color: c });
  // geschweiftes Dach (sechseckig), Zierknauf
  put(kk, turnedGeo([[0, -0.052], [0.016, -0.06], [0.012, -0.075], [0.03, -0.088], [0.05, -0.12], [0.088, -0.165], [0.136, -0.19], [0.136, -0.19], [0.136, -0.2], [0.136, -0.2], [0, -0.196]], 6, c, 1), M, 0, 0, 0);
  kk.cylB(glass, 0.094, 0.27, 0, -0.475, 0, { seg: 6, top: 1.12 });
  for (let i = 0; i < 6; i++) { const a = ((i + 0.5) / 6) * Math.PI * 2 - Math.PI / 6 + Math.PI / 6; kk.rod(M, Math.sin(a) * 0.096, -0.48, Math.cos(a) * 0.096, Math.sin(a) * 0.109, -0.195, Math.cos(a) * 0.109, 0.0085, { seg: 5, color: c }); }
  put(kk, turnedGeo([[0.099, 0], [0.106, 0], [0.106, 0], [0.108, 0.014], [0.108, 0.014], [0.099, 0.014]], 6, c, 1), M, 0, -0.35, 0);
  put(kk, turnedGeo([[0, -0.535], [0.012, -0.53], [0.02, -0.51], [0.06, -0.5], [0.118, -0.495], [0.118, -0.495], [0.118, -0.472], [0.118, -0.472], [0, -0.472]], 6, c, 1), M, 0, 0, 0);
}

/** Kerbschnitt: kurze Knagge zwischen Pfosten und Balken */
export function brace(e: PartEnv, k: Kit, ax: number, ay: number, az: number, bx: number, by: number, bz: number, w: number, color: string): void {
  k.rod(e.W, ax, ay, az, bx, by, bz, w, { d: w * 0.7, color });
}

/** Häufchen Ware auf einer Fläche: `n` Stück in versetzten Reihen und oben eine zweite Lage */
function heap(e: PartEnv, k: Kit, kind: Food, w: number, d: number, y: number, step: number, rnd: () => number, layers = 2, tint?: readonly string[], mat: THREE.Material = e.b2.gloss): void {
  for (let l = 0; l < layers; l++) {
    const nx = Math.max(1, Math.floor((w - l * step) / step)), nz = Math.max(1, Math.floor((d - l * step) / step));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      if (l && rnd() < 0.3) continue;
      const x = (i - (nx - 1) / 2) * step + (j % 2) * step * 0.2 + (rnd() - 0.5) * step * 0.15, z = (j - (nz - 1) / 2) * step + (rnd() - 0.5) * step * 0.15;
      put(k, foodGeo(kind, (i * 3 + j) % 3, tint ? pick(rnd, tint) : ''), mat, x, y + l * step * 0.62, z, { ry: rnd() * 6 });
    }
  }
}

const CLOTH = ['#8a2a3a', '#2a5a8a', '#4a7a3a', '#c8a040', '#6a3a7a', '#e0d8c0'];

/** Stoffballen, liegt längs Z: aufgerollte Lagen mit losem Ende */
function clothRoll(e: PartEnv, k: Kit, x: number, y: number, z: number, r: number, len: number, color: string): void {
  put(k, turnedGeo([[0, -len / 2], [r * 0.3, -len / 2], [r * 0.32, -len / 2 + 0.012], [r * 0.6, -len / 2 + 0.004], [r * 0.62, -len / 2 + 0.016], [r * 0.95, -len / 2 + 0.006], [r, -len / 2 + 0.02], [r * 0.98, 0], [r, len / 2 - 0.02], [r * 0.95, len / 2 - 0.006], [r * 0.62, len / 2 - 0.016], [r * 0.6, len / 2 - 0.004], [r * 0.32, len / 2 - 0.012], [r * 0.3, len / 2], [0, len / 2]], 16, color, 1, 0.12), e.b2.fabricVC, x, y, z, { rx: Math.PI / 2 });
}

/**
 * Auslage eines Marktstands: 0 Obst und Gemüse, 1 Stoffe und Töpferware, 2 Backwaren, Käse und Honig.
 * Theke bei y = top, x −1,45…1,45, z ≈ 0,62; Schnur für hängende Ware unter dem vorderen Balken (y 2,26, z 0,92).
 */
export function stallGoods(e: PartEnv, k: Kit, v: number, top: number, awn: string, cream: string, rnd: () => number): void {
  const F = e.b2.fabricVC;
  const tray = (x: number, w: number, d: number, tilt: number, fill: (kk: Kit) => void): void => {
    const kk = k.at(x, top, 0.62, 0, 1, tilt);
    kk.boxB(e.W, w * 0.9, 0.05, 0.05, 0, -0.01, -d / 2 + 0.05, { color: WOOD.mid });
    const t = kk.at(0, 0.035, 0);
    openBox(e, t, w, 0.1, d, 0, 0, 0, WOOD.light);
    fill(t);
  };
  if (v === 0) {
    tray(-1.0, 0.72, 0.56, 0.12, (t) => heap(e, t, 'apple', 0.64, 0.5, 0.022, 0.082, rnd, 2, ['#b8281e', '#c23a22', '#a8b03c']));
    tray(-0.18, 0.78, 0.56, 0.12, (t) => heap(e, t, 'cabbage', 0.72, 0.5, 0.01, 0.175, rnd, 1, undefined, F));
    tray(0.62, 0.66, 0.56, 0.12, (t) => {
      for (let i = 0; i < 16; i++) put(t, foodGeo('carrot', i % 3), e.b2.gloss, (i % 2 ? 0.14 : -0.16) + (rnd() - 0.5) * 0.05, 0.022 + Math.floor(i / 10) * 0.03, -0.2 + (i % 5) * 0.1, { ry: (i % 2 ? 0.1 : Math.PI) + (rnd() - 0.5) * 0.35 });
      for (let i = 0; i < 4; i++) put(t, foodGeo('turnip', i % 3), e.b2.gloss, -0.2 + i * 0.13, 0.05, -0.14 + rnd() * 0.05, { ry: rnd() * 6 });
    });
    // Birnen im Korb auf der Theke, Eier in der Schale
    put(k, wickerGeo(0.1, 0.14, 0.1), F, 1.2, top, 0.62);
    for (let i = 0; i < 7; i++) put(k, foodGeo('pear', i % 3), e.b2.gloss, 1.2 + Math.cos(i * 0.9) * (i ? 0.07 : 0), top + 0.05 + (i ? 0 : 0.045), 0.62 + Math.sin(i * 0.9) * (i ? 0.07 : 0), { ry: i, rx: 0.3 });
    // Kürbisse vor dem Stand
    for (const [x, z, s] of [[-0.55, 1.42, 1], [-0.16, 1.5, 0.84], [-0.33, 1.72, 0.62], [0.2, 1.4, 0.95]]) put(k, foodGeo('pumpkin', Math.round(s * 10), '#c8742a'), F, x, 0, z, { ry: x * 5 }, s);
    put(k, wickerGeo(0.17, 0.23, 0.24, '#c49a5e', true), F, 1.0, 0, 1.45);
    for (let i = 0; i < 11; i++) { const r = i < 7 ? 0.13 : 0.06; put(k, foodGeo('apple', i % 3, '#c89a24'), e.b2.gloss, 1.0 + Math.cos(i * 0.9) * r, 0.2 + (i < 7 ? 0 : 0.045), 1.45 + Math.sin(i * 0.9) * r, { ry: i }); }
  } else if (v === 1) {
    for (let i = 0; i < 6; i++) clothRoll(e, k, -1.18 + (i % 3) * 0.21 + (i > 2 ? 0.1 : 0), top + 0.092 + (i > 2 ? 0.165 : 0), 0.6, 0.092, 0.6, CLOTH[i]);
    put(k, foldedGeo(0.4, 0.06, 0.32, [CLOTH[2], CLOTH[3], CLOTH[4], CLOTH[5]], 3), F, -0.32, top, 0.62, { ry: 0.12 });
    put(k, foldedGeo(0.36, 0.055, 0.3, [CLOTH[1], CLOTH[0]], 5), F, 0.12, top, 0.55, { ry: -0.1 });
    const ware: [Parameters<typeof pot>[0], string, string, number, number][] = [['pitcher', '#a8683c', '#e0c090', 0.48, 0.5], ['crock', '#7a8a96', '#4a6a86', 0.72, 0.66], ['bowl', '#b8804a', '#6a4020', 0.52, 0.8], ['vase', '#5a7a5a', '#d8c890', 0.98, 0.5], ['pitcher', '#6a7f98', '#e0dcc8', 1.24, 0.62], ['bowl', '#8a9a62', '#e8dcb8', 1.0, 0.8]];
    for (const [kind, g, b, x, z] of ware) put(k, pot(kind, g, b), e.b2.gloss, x, top, z, { ry: x * 7 });
    // Wolle im Korb
    put(k, wickerGeo(0.17, 0.23, 0.24, '#c49a5e', true), F, 0.95, 0, 1.45);
    for (let i = 0; i < 7; i++) k.sphere(F, 0.082, 0.075, 0.082, 0.95 + Math.cos(i * 1.05) * (i ? 0.12 : 0), 0.2 + (i ? 0 : 0.05), 1.45 + Math.sin(i * 1.05) * (i ? 0.12 : 0), { color: CLOTH[(i * 2 + 1) % 6], w: 10, h: 8 });
  } else {
    for (let i = 0; i < 9; i++) put(k, foodGeo('loaf', i % 3), e.VC, -1.2 + (i % 3) * 0.29 + (i > 5 ? 0.14 : 0), top + (i > 5 ? 0.085 : 0), 0.46 + (i > 5 ? 0.12 : Math.floor(i / 3) * 0.23), { ry: (rnd() - 0.5) * 0.7 }, 1.05);
    put(k, wickerGeo(0.13, 0.17, 0.08), F, -0.18, top, 0.72);
    for (let i = 0; i < 8; i++) put(k, foodGeo('roll', i % 3), e.VC, -0.18 + Math.cos(i * 0.9) * (i ? 0.09 : 0), top + 0.045 + (i ? 0 : 0.04), 0.72 + Math.sin(i * 0.9) * (i ? 0.09 : 0), { ry: i });
    k.boxB(e.W, 0.5, 0.025, 0.4, 0.3, top, 0.5, { color: '#a87a4a' });
    put(k, foodGeo('wheel', 1), e.VC, 0.2, top + 0.025, 0.45);
    put(k, foodGeo('wheel', 2, '#a83a22'), e.VC, 0.22, top + 0.11, 0.46, { ry: 1 }, 0.9);
    put(k, foodGeo('cheese', 1), e.VC, 0.42, top + 0.025, 0.6, { ry: 2.2 }, 1.2);
    for (let i = 0; i < 7; i++) k.geo(jar('#c88418', i % 3 ? 'cloth' : 'cork', JAR_CLOTH[i % JAR_CLOTH.length]), e.b2.gloss, 0.76 + (i % 4) * 0.15, top, 0.48 + Math.floor(i / 4) * 0.2, 0.052, 0.125, 0.052, { ry: i, keepColors: true });
    for (let i = 0; i < 7; i++) put(k, foodGeo(i % 3 === 2 ? 'ham' : 'sausage', i % 3), e.b2.gloss, -1.25 + i * 0.17, 2.21, 0.92, { ry: i * 1.3 }, i % 3 === 2 ? 0.62 : 1);
    put(k, wickerGeo(0.17, 0.23, 0.24, '#c49a5e', true), F, 0.95, 0, 1.45);
    for (let i = 0; i < 6; i++) put(k, foodGeo('loaf', i % 3), e.VC, 0.95 + Math.cos(i * 1.2) * 0.09, 0.17 + (i > 3 ? 0.06 : 0), 1.45 + Math.sin(i * 1.2) * 0.09, { ry: i, rz: 0.5 }, 0.85);
  }
  // Behang vor der Theke
  put(k, valanceGeo(3.0, 0.24, 0.09, 10, awn, cream, shade(awn, 0.62)), F, 0, top - 0.005, 1.05);
}

/** Kreidetafel auf einem Aufsteller */
export function chalkboard(e: PartEnv, k: Kit, x: number, z: number, ry: number, rnd: () => number): void {
  const kk = k.at(x, 0, z, ry), W = e.W;
  for (const s of [1, -1]) {
    const t = kk.at(0, 0, s * 0.13, 0, 1, -s * 0.19);
    for (const sx of [-1, 1]) t.boxB(W, 0.035, 0.68, 0.025, sx * 0.21, 0, 0, { color: WOOD.mid });
    for (const y of [0.16, 0.62]) t.boxB(W, 0.42, 0.04, 0.025, 0, y, 0, { color: WOOD.mid });
    t.boxB(e.VC, 0.39, 0.44, 0.012, 0, 0.19, 0, { color: '#2c3230' });
    if (s < 0) continue;
    const fk = t.withDetail('fine');
    for (let i = 0; i < 5; i++) { const w = 0.1 + rnd() * 0.13; fk.box(e.VC, w, 0.011, 0.003, -0.15 + w / 2, 0.56 - i * 0.075, 0.0075, { color: '#d8d6cc', rz: (rnd() - 0.5) * 0.05, cast: false }); fk.box(e.VC, 0.035, 0.013, 0.003, 0.14, 0.56 - i * 0.075, 0.0075, { color: '#e0c070', cast: false }); }
  }
  kk.cyl(e.b2.metal, 0.008, 0.44, 0, 0.655, 0, { rz: Math.PI / 2, seg: 6, color: '#4a4742' });
}

/** Zopf aus Zwiebeln oder Knoblauch, hängt von y herab */
export function onionBraid(e: PartEnv, k: Kit, x: number, y: number, z: number, kind: 'onion' | 'garlic', n: number): void {
  put(k, tubeGeo([[0, 0, 0], [0.006, -0.12, 0.004], [-0.004, -0.26, 0], [0, -0.1 - n * 0.045, 0]], 0.011, 5, '#b49a60'), e.VC, x, y, z);
  for (let i = 0; i < n; i++) { const a = i * 2.2; put(k, foodGeo(kind, i % 3), e.b2.gloss, x + Math.cos(a) * 0.028, y - 0.06 - i * 0.047, z + Math.sin(a) * 0.028, { rx: Math.sin(a) * -0.7, rz: Math.cos(a) * 0.7 }, kind === 'garlic' ? 0.85 : 1); }
}

/** Feldsteine im Kreis oder als Einfassung */
export function fieldStone(e: PartEnv, k: Kit, seed: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, color: string, ry = 0): void {
  k.geo(rockGeo(seed, 0, 0.25), e.b2.rockVC, x, y, z, sx, sy, sz, { color, ry });
}


/** Schindelreihe quer über die Breite 2·half, an den Enden bündig (halbe Schindeln im Versatz) */
export function shingleRow(k: Kit, W: THREE.Material, half: number, n: number, row: number, len: number, y: number, z: number, rx: number, color: string, rnd: () => number): void {
  const w = (2 * half) / n;
  for (let i = -(row % 2); i < n; i++) {
    const x0 = Math.max(-half, -half + (i + (row % 2) * 0.5) * w), x1 = Math.min(half, -half + (i + 1 + (row % 2) * 0.5) * w);
    if (x1 - x0 < 0.02) continue;
    k.box(W, x1 - x0 - 0.008, 0.018, len * (0.96 + rnd() * 0.08), (x0 + x1) / 2, y + (i & 1) * 0.004, z, { rx, rz: (rnd() - 0.5) * 0.015, color: shade(color, 0.78 + rnd() * 0.42) });
  }
}
