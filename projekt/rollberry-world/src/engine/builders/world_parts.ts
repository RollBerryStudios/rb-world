import * as THREE from 'three';
import { sharedNoise } from '../../core/noise';
import { Kit, rngFor, shade, WOOD } from './b2_kit';
import type { PartEnv } from './dnd_parts';
import { turnedGeo, pillowGeo, cached, Mesh, mixc, mul, rgb, smooth, type RGB, type V3 } from './goods';
import { leafCapital, put } from './furniture_parts';
import { effigy, lancetRelief } from './furniture_extras';
import { shingleRow } from './outdoor_build';
import { flutedGeo, poleGeo } from './outdoor_parts';
import { blockGeo } from './rock_parts';
import { lashingGeo } from './dungeon_parts';

/**
 * Weltobjekte (Version 3.2): Deckel des hohlen Stumpfs, Sarkophag, Bronzetafel, Wegschild, Absperrbock, Wandtafel,
 * Sockel des Tempels. Maße in Metern, Farben eingebacken; Kollisionen und Handles bleiben in worldObjects.ts.
 */

const { abs, cos, max, min, PI, sin, sqrt } = Math;
const TAU = PI * 2;
const KC = { keepColors: true } as const;

/** Rindenplatte als Deckel des hohlen Stumpfs: Radius ≈ 0,38, Unterkante y = 0, oben bemoost */
export function barkLidGeo(): THREE.BufferGeometry {
  return cached('barkLid', () => {
    const m = new Mesh(), W = rgb('#7d6246'), B = rgb('#4b3a2a'), G = rgb('#5d7a34');
    const R = (a: number): number => 0.365 + 0.018 * sin(a * 3 + 1) + 0.012 * sin(a * 7);
    const P: [number, number][] = [[0, 0.004], [0.55, 0.003], [0.94, 0], [1, 0.012], [1.01, 0.034], [0.95, 0.052], [0.7, 0.062], [0.35, 0.068], [0, 0.066]];
    m.grid(40, P.length - 1, true, (u, _v, _i, j) => {
      const a = u * TAU, r = R(a) * P[j][0], x = cos(a) * r, z = sin(a) * r;
      return [x, P[j][1] + (j > 4 ? 0.012 * sharedNoise.noise2(x * 9, z * 9) : 0), z];
    }, (u, _v, p) => {
      const r = sqrt(p[0] * p[0] + p[2] * p[2]), n = sharedNoise.noise2(p[0] * 5 + 3, p[2] * 5);
      if (p[1] < 0.02) return mixc(W, B, r > 0.33 ? 0.9 : 0.2 + 0.25 * abs(sin(r * 90)));
      const c = mixc(B, W, 0.35 + 0.3 * abs(sin(u * TAU * 9)));
      return mixc(c, mul(G, 0.85 + 0.35 * n), smooth(-0.35, 0.2, n) * 0.95);
    }, true);
    return m.build();
  });
}

/** In Tücher gewickelter Leichnam (Kopf −Z, Länge ≈ 1,75, Unterkante y = 0), mit Binden umschnürt */
export function shroudGeo(): THREE.BufferGeometry {
  return cached('shroud', () => {
    const m = new Mesh(), C = rgb('#a99d86'), D = rgb('#5e5445'), R = rgb('#7c6c50');
    // [z, halbe Breite, Höhe]
    const S: V3[] = [[-0.88, 0.02, 0.05], [-0.85, 0.075, 0.13], [-0.76, 0.105, 0.2], [-0.66, 0.1, 0.185], [-0.59, 0.085, 0.13], [-0.5, 0.21, 0.165], [-0.3, 0.24, 0.205], [-0.05, 0.205, 0.17], [0.15, 0.2, 0.165], [0.42, 0.15, 0.14], [0.66, 0.115, 0.115], [0.78, 0.105, 0.17], [0.86, 0.075, 0.18], [0.89, 0.02, 0.06]];
    const at = (z: number): [number, number] => { let i = 1; while (i < S.length - 1 && z > S[i][0]) i++; const a = S[i - 1], b = S[i], t = smooth(0, 1, (z - a[0]) / (b[0] - a[0])); return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
    const surf = (z: number, q: number, o: number): V3 => { const [w, h] = at(z); return [cos(q) * (w + o), max(0, sin(q)) ** 0.8 * (h + o), z]; };
    m.grid(22, 58, false, (u, v) => { const z = -0.88 + v * 1.77, q = PI * (1 - u); return surf(z, q, 0.007 * sin(z * 62 + cos(q) * 5) * sin(q) - 0.007); },
      (u, v, p) => { const f = 0.5 + 0.5 * sin(p[2] * 62 + cos(PI * (1 - u)) * 5), n = sharedNoise.noise2(p[0] * 6, p[2] * 6); return mul(mixc(mixc(C, D, 0.5 - 0.42 * f), D, max(0, 0.75 - p[1] * 9) * 0.8), 0.92 + 0.14 * n + v * 0); }, true);
    for (const z of [-0.6, -0.36, -0.08, 0.2, 0.46, 0.7]) m.tube(Array.from({ length: 13 }, (_, i) => surf(z + 0.018 * sin(i), PI * (i / 12), 0.002)), 0.0075, 5, R);
    return m.build();
  });
}

/** Sarkophag (Trog, lange Achse Z, Kopf −Z): Sockelstufe, Eckpfeiler, Maßwerkfelder; Höhe H, Breite w, Länge l */
export function sarcophagusBody(k: Kit, e: PartEnv, w: number, l: number, H: number, stone: string): void {
  const S = e.b2.rockVC, wt = 0.13, fk = k.withDetail('fine');
  k.boxB(S, w + 0.3, 0.09, l + 0.3, 0, 0, 0, { color: shade(stone, 0.78) });
  k.boxB(S, w + 0.19, 0.08, l + 0.19, 0, 0.085, 0, { color: shade(stone, 0.86) });
  for (const s of [-1, 1]) {
    k.boxB(S, wt, H - 0.16, l, s * (w / 2 - wt / 2), 0.16, 0, { color: shade(stone, 0.96) });
    k.boxB(S, w - 2 * wt, H - 0.16, wt, 0, 0.16, s * (l / 2 - wt / 2), { color: shade(stone, 0.96) });
    // Fuß- und Kopfprofil
    for (const [y, h, o] of [[0.16, 0.055, 0.035], [0.215, 0.022, 0.018], [H - 0.105, 0.022, 0.018], [H - 0.083, 0.04, 0.032], [H - 0.043, 0.043, 0.045]] as V3[]) {
      k.boxB(S, 0.06 + o, h, l + 2 * o, s * (w / 2 - 0.03 + o / 2), y, 0, { color: shade(stone, 1.0) });
      k.boxB(S, w + 2 * o - 0.01, h, 0.06 + o, 0, y, s * (l / 2 - 0.03 + o / 2), { color: shade(stone, 1.0) });
    }
    // Maßwerkfelder an den Langseiten, blaue Steine in den Zwickeln
    for (let i = 0; i < 4; i++) put(k, lancetRelief(), S, s * (w / 2 + 0.004), 0.26, (i - 1.5) * 0.51, { ry: s * PI / 2, color: shade(stone, 1.04) });
    for (let i = 0; i < 3; i++) fk.box(e.b2.unlit, 0.012, 0.05, 0.05, s * (w / 2 + 0.006), 0.6, (i - 1) * 0.51, { color: '#4a7ac0', rx: PI / 4, cast: false });
    for (const x of [-0.27, 0.27]) put(k, lancetRelief(), S, x, 0.26, s * (l / 2 + 0.004), { ry: s > 0 ? 0 : PI, color: shade(stone, 1.04) });
    // Dreiviertelsäulchen an den Ecken
    for (const t of [-1, 1]) put(k, turnedGeo([[0.05, 0], [0.062, 0.012], [0.05, 0.03], [0.036, 0.042], [0.034, 0.24], [0.03, 0.38], [0.036, 0.395], [0.032, 0.41], [0.058, 0.47]], 14, stone), S, s * (w / 2 + 0.012), 0.237, t * (l / 2 + 0.012), {});
  }
  // Inneres: Boden, verhüllter Leichnam, Staub
  k.boxB(S, w - 2 * wt, 0.3, l - 2 * wt, 0, 0.16, 0, { color: shade(stone, 0.42) });
  k.boxB(e.b2.soot, w - 2 * wt - 0.01, 0.01, l - 2 * wt - 0.01, 0, 0.455, 0, { cast: false });
  k.geo(shroudGeo(), e.b2.fabricVC, 0, 0.465, 0, 1.1, 1.1, 1.1, KC);
}

/** Sarkophagdeckel mit Karnies und liegender Wächterfigur (Unterkante y = 0) */
export function sarcophagusLid(k: Kit, e: PartEnv, w: number, l: number, stone: string): void {
  const S = e.b2.rockVC;
  k.boxB(S, w + 0.04, 0.04, l + 0.04, 0, 0, 0, { color: shade(stone, 0.9) });
  k.boxB(S, w + 0.13, 0.07, l + 0.13, 0, 0.038, 0, { color: shade(stone, 1.05) });
  k.boxB(S, w + 0.04, 0.035, l + 0.04, 0, 0.106, 0, { color: shade(stone, 0.96) });
  k.boxB(S, w - 0.12, 0.045, l - 0.12, 0, 0.14, 0, { color: shade(stone, 1.02) });
  effigy(k.at(0, 0.182, 0, 0, 1.18), S, shade(stone, 1.1));
  // Sternzeichen auf der Brust (leuchtet schwach)
  for (let i = 0; i < 4; i++) k.box(e.b2.unlit, 0.014, 0.006, i % 2 ? 0.1 : 0.17, 0, 0.462, -0.36, { ry: (i * PI) / 4, color: '#6aa8ff', cast: false });
  // Rosetten in den Ecken
  const fk = k.withDetail('fine');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) put(fk, turnedGeo([[0.052, 0], [0.05, 0.012], [0.03, 0.01], [0.02, 0.022], [0, 0.026]], 14, stone), S, sx * (w / 2 - 0.14), 0.183, sz * (l / 2 - 0.14), {});
}

/** Gegossene Tafel (w × h, Rückseite z = 0): Wulstrahmen, erhabene Schriftzeilen, vier Zierschrauben */
export function plaqueGeo(w: number, h: number, metal: string): THREE.BufferGeometry {
  return cached(`plaque:${w}|${h}|${metal}`, () => {
    const m = new Mesh(), C = rgb(metal), D = mul(C, 0.42), L = mul(C, 1.25), rnd = rngFor('plaque');
    const ring = (x: number, y: number, z: number): V3[] => [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]];
    const P: [number, number, number, RGB][] = [[0, 0, 0, mul(C, 0.7)], [0, 0, 0.014, C], [0.006, 0.006, 0.022, L], [0.018, 0.018, 0.022, L], [0.026, 0.026, 0.012, D]];
    for (let j = 0; j + 1 < P.length; j++) {
      const a = ring(w / 2 - P[j][0], h / 2 - P[j][1], P[j][2]), b = ring(w / 2 - P[j + 1][0], h / 2 - P[j + 1][1], P[j + 1][2]);
      for (let i = 0; i < 4; i++) { const n = (i + 1) % 4; m.tri(a[i], a[n], b[n], P[j][3], P[j][3], P[j + 1][3]); m.tri(a[i], b[n], b[i], P[j][3], P[j + 1][3], P[j + 1][3]); }
    }
    const f = ring(w / 2 - 0.026, h / 2 - 0.026, 0.012), F = mul(C, 0.62);
    m.tri(f[0], f[1], f[2], F, F, F); m.tri(f[0], f[2], f[3], F, F, F);
    // Wörter: flache Kissen verschiedener Länge
    const bar = (x0: number, x1: number, y: number, t: number): void => {
      const o: V3[] = [[x0, y - t, 0.012], [x1, y - t, 0.012], [x1, y + t, 0.012], [x0, y + t, 0.012]], q: V3[] = [[x0 + 0.002, y - t * 0.6, 0.018], [x1 - 0.002, y - t * 0.6, 0.018], [x1 - 0.002, y + t * 0.6, 0.018], [x0 + 0.002, y + t * 0.6, 0.018]];
      for (let i = 0; i < 4; i++) { const n = (i + 1) % 4; m.tri(o[i], o[n], q[n], D, D, L); m.tri(o[i], q[n], q[i], D, L, L); }
      m.tri(q[0], q[1], q[2], L, L, L); m.tri(q[0], q[2], q[3], L, L, L);
    };
    const rows = 6, top = h / 2 - 0.075, step = (h - 0.15) / rows;
    for (let r = 0; r < rows; r++) {
      const y = top - r * step - step * 0.3, half = w / 2 - (r === 0 ? 0.09 : 0.05);
      let x = -half;
      while (x < half - 0.012) { const l = min(half - x, 0.014 + rnd() * 0.045); if (l > 0.008) bar(x, x + l, y, r === 0 ? 0.0125 : 0.0075); x += l + 0.011; }
    }
    return m.build();
  });
}

/** Bronzetafel auf steinernem Pult (Höhe ≈ 1,08) */
export function bronzeStand(k: Kit, e: PartEnv): void {
  const S = e.b2.rockVC, stone = '#bfb7a8', B = e.b2.brass;
  k.boxB(S, 0.62, 0.1, 0.42, 0, -0.04, 0, { color: shade(stone, 0.8) });
  k.boxB(S, 0.54, 0.07, 0.34, 0, 0.055, 0, { color: shade(stone, 0.9) });
  k.boxB(S, 0.45, 0.8, 0.25, 0, 0.12, 0, { color: stone });
  for (const s of [-1, 1]) k.boxB(S, 0.05, 0.8, 0.29, s * 0.2, 0.12, 0, { color: shade(stone, 1.05) });
  k.boxB(S, 0.5, 0.05, 0.3, 0, 0.92, 0, { color: shade(stone, 0.95) });
  k.boxB(S, 0.56, 0.06, 0.35, 0, 0.968, 0, { color: shade(stone, 1.06) });
  k.boxB(S, 0.4, 0.04, 0.22, 0, 1.026, 0, { color: shade(stone, 0.98) });
  k.geo(plaqueGeo(0.34, 0.46, '#a8702c'), B, 0, 0.56, 0.127, 1, 1, 1, KC);
  const fk = k.withDetail('fine');
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) fk.sphere(B, 0.011, 0.011, 0.007, sx * 0.152, 0.56 + sy * 0.212, 0.147, { color: '#d8a24c', w: 10, h: 6, cast: false });
  // Eichelzier über der Tafel
  fk.sphere(B, 0.022, 0.03, 0.013, 0, 0.845, 0.132, { color: '#b87c34', w: 12, h: 8, cast: false });
  fk.sphere(B, 0.026, 0.014, 0.016, 0, 0.866, 0.132, { color: '#7a4c1e', w: 12, h: 6, cast: false });
}

/** Wegschild an behauenem Pfahl: Bohlentafel mit Rahmen, Schindeldächlein, Eisenbänder */
export function signPost(k: Kit, e: PartEnv, seed: string): void {
  const W = e.W, M = e.b2.metal, rnd = rngFor(seed), fk = k.withDetail('fine');
  k.geo(poleGeo([[0, -0.3, -0.045], [0.012, 0.5, -0.045], [-0.006, 1.2, -0.045], [0, 1.6, -0.045]], 0.068, 0.055, 7, '#6b4d33', 9), W, 0, 0, 0, 1, 1, 1, KC);
  for (let i = 0; i < 3; i++) k.boxB(W, 0.93 - (i === 1 ? 0.02 : 0), 0.178, 0.032, 0, 0.915 + i * 0.181, 0.03, { color: shade('#8a6442', 0.86 + rnd() * 0.22) });
  k.box(e.b2.signText, 0.79, 0.44, 0.01, 0, 1.18, 0.05, { uv: 'keep', cast: false });
  for (const s of [-1, 1]) {
    k.boxB(W, 0.045, 0.53, 0.028, s * 0.415, 0.915, 0.056, { color: WOOD.dark });
    k.boxB(W, 0.79, 0.04, 0.026, 0, 1.18 + s * 0.242 - 0.02, 0.055, { color: shade(WOOD.dark, 1.08) });
    k.boxB(W, 0.05, 0.5, 0.026, s * 0.3, 0.93, 0.002, { color: shade(WOOD.dark, 0.9) });
    // Dächlein
    for (let row = 0; row < 2; row++) shingleRow(k, W, 0.55, 8, row, 0.155, 1.525 + row * 0.052, s * (0.142 - row * 0.085), s * 0.55, '#775840', rnd);
    k.rod(W, s * 0.34, 1.3, -0.005, s * 0.34, 1.52, 0, 0.034, { d: 0.03, color: WOOD.dark });
    k.rod(W, 0, 1.28, -0.05, s * 0.3, 1.5, -0.01, 0.032, { d: 0.03, color: shade(WOOD.dark, 1.1) });
    for (const y of [0.965, 1.395]) fk.sphere(M, 0.011, 0.011, 0.006, s * 0.415, y, 0.072, { color: '#5a554e', w: 8, h: 5, cast: false });
  }
  k.boxB(W, 1.12, 0.035, 0.05, 0, 1.6, 0, { color: shade('#5e432e', 1) });
  for (const y of [1.0, 1.345]) put(k, turnedGeo([[0.06, 0], [0.069, 0], [0.069, 0], [0.068, 0.03], [0.068, 0.03], [0.058, 0.03]], 12, '#44413c', 1), M, 0, y, -0.045, {});
  // Feldsteine am Fuß
  for (let i = 0; i < 5; i++) { const a = i * 1.3 + rnd(); k.geo(blockGeo(0.13 + rnd() * 0.05, 0.1, 0.11, i, '#a39c8e', 1, 0.5), e.b2.rockVC, cos(a) * 0.13, 0.015, -0.045 + sin(a) * 0.13, 1, 1, 1, { ...KC, ry: rnd() * 6, rx: 0.2 }); }
}

/** Brett mit schrägen Warnstreifen (w × h × d, mittig) */
export function stripeBoardGeo(w: number, h: number, d: number, n: number): THREE.BufferGeometry {
  return cached(`stripe:${w}|${h}|${d}|${n}`, () => {
    const m = new Mesh(), R = rgb('#a5372a'), P = rgb('#e6ddca'), E = rgb('#8a6a4a'), s = (w + h) / n;
    const clip = (poly: [number, number][], lim: number, sg: number): [number, number][] => {
      const o: [number, number][] = [];
      poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length], ia = a[0] * sg <= lim, ib = b[0] * sg <= lim; if (ia) o.push(a); if (ia !== ib) { const t = (lim * sg - a[0]) / (b[0] - a[0]); o.push([lim * sg, a[1] + (b[1] - a[1]) * t]); } });
      return o;
    };
    for (let i = 0; i < n; i++) {
      const x = -w / 2 - h + i * s, q = clip(clip([[x, -h / 2], [x + s, -h / 2], [x + s + h, h / 2], [x + h, h / 2]], w / 2, 1), w / 2, -1), c = mul(i % 2 ? R : P, 0.9 + 0.12 * ((i * 7) % 3) / 2);
      for (let j = 1; j + 1 < q.length; j++) for (const z of [1, -1]) {
        const a: V3 = [q[0][0], q[0][1], (z * d) / 2], b: V3 = [q[j][0], q[j][1], (z * d) / 2], e: V3 = [q[j + 1][0], q[j + 1][1], (z * d) / 2];
        if (z > 0) m.tri(a, b, e, c, c, c); else m.tri(a, e, b, c, c, c);
      }
    }
    const v = (x: number, y: number, z: number): V3 => [(x * w) / 2, (y * h) / 2, (z * d) / 2];
    for (const y of [-1, 1]) { const a = v(-1, y, -1), b = v(1, y, -1), c = v(1, y, 1), q = v(-1, y, 1); if (y > 0) { m.tri(a, q, c, E, E, E); m.tri(a, c, b, E, E, E); } else { m.tri(a, c, q, E, E, E); m.tri(a, b, c, E, E, E); } }
    for (const x of [-1, 1]) { const a = v(x, -1, -1), b = v(x, 1, -1), c = v(x, 1, 1), q = v(x, -1, 1); if (x > 0) { m.tri(a, b, c, E, E, E); m.tri(a, c, q, E, E, E); } else { m.tri(a, c, b, E, E, E); m.tri(a, q, c, E, E, E); } }
    return m.build();
  });
}

/** Absperrbock mit gestreiftem Balken, verrödelten Beinen und Laterne */
export function barrier(k: Kit, e: PartEnv): void {
  const W = e.W;
  for (const s of [-1, 1]) {
    k.geo(poleGeo([[s * 0.76, -0.06, -0.3], [s * 0.74, 0.45, -0.11], [s * 0.73, 0.98, 0.07]], 0.038, 0.032, 3 + s, '#6a4e34', 8), W, 0, 0, 0, 1, 1, 1, KC);
    k.geo(poleGeo([[s * 0.76, -0.06, 0.3], [s * 0.755, 0.45, 0.1], [s * 0.76, 1.0, -0.09]], 0.038, 0.032, 5 + s, '#735538', 8), W, 0, 0, 0, 1, 1, 1, KC);
    k.geo(lashingGeo(0.058, 5), e.VC, s * 0.747, 0.74, 0, 1, 1, 1, { ...KC, rz: PI / 2 });
  }
  k.geo(stripeBoardGeo(1.8, 0.17, 0.035, 15), e.VC, 0, 0.83, 0.075, 1, 1, 1, KC);
  k.geo(poleGeo([[-0.76, 0.36, 0.13], [0, 0.35, 0.14], [0.76, 0.37, 0.13]], 0.024, 0.022, 9, '#7a5c3e', 7), W, 0, 0, 0, 1, 1, 1, KC);
  const fk = k.withDetail('fine');
  for (const s of [-1, 1]) fk.sphere(e.b2.metal, 0.012, 0.012, 0.007, s * 0.74, 0.83, 0.096, { color: '#5a554e', w: 8, h: 5, cast: false });
}

/** Steinerne Wandtafel (Rückseite z = 0, Mitte y = 0): Rahmen mit Säulchen, Gesims und Bekrönung */
export function wallTablet(k: Kit, e: PartEnv): void {
  const S = e.b2.rockVC, c = '#a8a296', fk = k.withDetail('fine');
  k.box(S, 0.98, 0.7, 0.07, 0, 0, 0.035, { color: shade(c, 0.9) });
  k.box(e.b2.engraved, 0.78, 0.55, 0.01, 0, 0, 0.074, { uv: 'keep', cast: false });
  for (const s of [-1, 1]) {
    k.boxB(S, 0.8, 0.022, 0.03, 0, s * 0.29 - 0.011, 0.07, { color: shade(c, 1.08) });
    k.boxB(S, 0.022, 0.58, 0.03, s * 0.4, -0.29, 0.07, { color: shade(c, 1.08) });
    put(k, turnedGeo([[0.05, -0.34], [0.05, -0.315], [0.036, -0.3], [0.042, -0.285], [0.031, -0.27], [0.034, 0], [0.028, 0.25], [0.036, 0.262], [0.03, 0.275], [0.05, 0.32], [0.05, 0.34]], 14, c), S, s * 0.456, 0, 0.088, {});
    fk.sphere(S, 0.026, 0.026, 0.014, s * 0.456, 0.4, 0.145, { color: shade(c, 1.1), w: 12, h: 8 });
  }
  for (const [y, h, w, d] of [[-0.435, 0.05, 1.1, 0.15], [-0.385, 0.045, 1.04, 0.13], [0.34, 0.04, 1.04, 0.13], [0.38, 0.05, 1.1, 0.155], [0.43, 0.03, 0.98, 0.12]] as [number, number, number, number][]) k.boxB(S, w, h, d, 0, y, d / 2, { color: shade(c, 0.98 + (y > 0 ? 0.08 : 0)) });
  put(k, turnedGeo([[0.085, 0], [0.085, 0.03], [0.07, 0.05], [0.052, 0.04], [0.03, 0.062], [0, 0.07]], 20, c), S, 0, 0.455, 0.03, { rx: PI / 2 });
}

/** Tempelsockel mit kannelierter Säule, Blattkapitell und Samtkissen (Kissenoberkante ≈ 1,0) */
export function templePedestal(k: Kit, e: PartEnv): void {
  const S = e.b2.rockVC, G = e.b2.gold, stone = '#ddd6c8', c = '#26387c';
  k.cylB(S, 0.42, 0.07, 0, 0, 0, { seg: 8, color: shade(stone, 0.84) });
  k.cylB(S, 0.36, 0.06, 0, 0.068, 0, { seg: 8, color: shade(stone, 0.92) });
  put(k, turnedGeo([[0.3, 0.126], [0.31, 0.145], [0.3, 0.168], [0.25, 0.182], [0.232, 0.2], [0.25, 0.222], [0.232, 0.242], [0.2, 0.25]], 32, stone), S, 0, 0, 0, {});
  k.geo(flutedGeo(0.196, 0.172, 0.42, 14, stone), S, 0, 0.248, 0, 1, 1, 1, KC);
  put(k, turnedGeo([[0.172, 0.664], [0.19, 0.67], [0.19, 0.688], [0.172, 0.694]], 32, '#d8a94a', 1), G, 0, 0, 0, {});
  leafCapital(k, S, 0.168, 0.19, 0, 0.69, 0, stone);
  k.cylB(S, 0.32, 0.045, 0, 0.872, 0, { seg: 8, color: shade(stone, 0.98) });
  put(k, turnedGeo([[0.322, 0], [0.33, 0.004], [0.33, 0.014], [0.322, 0.018]], 8, '#d8a94a', 1), G, 0, 0.886, 0, { ry: PI / 8 });
  k.geo(pillowGeo(0.46, 0.12, 0.4, c), e.b2.fabricVC, 0, 0.962, 0, 1, 1, 1, KC);
  const cord = rgb('#d3a546');
  k.geo(cached('kissenschnur', () => {
    const m = new Mesh();
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const x = sx * 0.222, z = sz * 0.192;
      m.tube([[x * 0.97, 0, z * 0.97], [x * 1.04, -0.004, z * 1.04], [x * 1.09, -0.02, z * 1.09]], 0.007, 6, cord);
      m.tube([[x * 1.09, -0.012, z * 1.09], [x * 1.1, -0.032, z * 1.1], [x * 1.11, -0.07, z * 1.11]], [0.012, 0.01, 0.017], 8, (t) => mul(cord, 1.05 - 0.4 * t));
    }
    return m.build();
  }), e.VC, 0, 0.962, 0, 1, 1, 1, KC);
}

