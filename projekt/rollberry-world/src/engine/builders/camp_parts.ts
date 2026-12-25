import * as THREE from 'three';
import { mulberry32 } from '../../core/math';
import { sharedNoise } from '../../core/noise';
import { Kit, shade } from './b2_kit';
import type { PartEnv } from './dnd_parts';
import { bonesScatter } from './dnd_parts';
import { cached, foodGeo, Mesh, mixc, mul, pot, rgb, sackGeo, smooth, type RGB, type V3 } from './goods';
import { armsAt, bucketAt, coalBed, put, roundShield } from './furniture_parts';
import { billetGeo, charLogGeo, logGeo, poleGeo } from './outdoor_parts';
import { chainGeo, crudeStakeGeo, featherGeo, goblinClothGeo, lashingGeo, skullAt } from './dungeon_parts';
import { chiselled, cragGeo } from './rock_parts';
import { lanternAt } from './outdoor_build';
import { fernGeo, ropeGeo } from './wild_parts';

/**
 * Goblinlager, Wolfsbau und Stollenmundloch (Version 3.2): Häutezelt, Lagerfeuer, Palisade, Waffenständer, Höhle.
 * Maße in Metern, Farben eingebacken; Grundflächen, Kollisionen und Handles bleiben in adventure.ts.
 */

const { abs, cos, floor, hypot, max, min, PI, sin } = Math;
const TAU = PI * 2;
const KC = { keepColors: true } as const;

const HIDES = ['#8a7354', '#6c573f', '#9b8562', '#5b4936', '#7c6246'];

/** Zelthaut (Kegel, Öffnung +Z): zwischen den Stangen durchhängend, aus Fellen genäht, unten ausgefranst; innen dunkel */
export function hideTentGeo(v: number, R: number, H: number, poles: number): THREE.BufferGeometry {
  return cached(`hidetent:${v}|${R}|${H}|${poles}`, () => {
    const m = new Mesh(), ph = v * 2.3 + 1, tones = HIDES.map((_, i) => rgb(HIDES[(i + v * 2) % HIDES.length])), seam = rgb('#2e2319'), pale = rgb('#c4ab80');
    const gap = (t: number): number => 0.5 * (1 - t) ** 0.7 + 0.02;
    const at = (u: number, t: number, off: number): V3 => {
      const g = gap(t), a = PI / 2 + g + u * (TAU - 2 * g), k = ((a - PI / 2) / TAU) * poles - 0.5, w = 0.5 - 0.5 * cos((k - floor(k)) * TAU);
      const hem = t === 0 ? 0.05 + 0.035 * sin(a * 9 + ph) + 0.03 * sin(a * 23) : 0;
      const sag = w * 0.13 * sin(min(1, t * 1.15 + 0.12) * PI) + 0.012 * sin(t * 15 + a * 7) * (1 - t);
      const r = (R * (1 - t) + 0.13 * t) * (1 + 0.012 * sin(a * 5 + ph)) - sag + off;
      return [cos(a) * r, hem + t * H - w * 0.035 * (1 - t), sin(a) * r];
    };
    const col = (u: number, t: number, p: V3): RGB => {
      const row = floor(t * 3.4 + 0.25 * sin(u * 9 + ph)), q = u * (6 - row) + row * 0.45 + 0.06 * sin(t * 14 + ph), id = floor(q), f = q - id, ft = t * 3.4 + 0.25 * sin(u * 9 + ph) - row;
      const e = min(f, 1 - f) * (6 / (6 - row)) * 0.9, et = min(ft, 1 - ft) * 0.55, d = min(e, et), n = sharedNoise.noise2(p[0] * 4 + id * 3, p[1] * 4 + p[2] * 3);
      const c = mul(tones[abs(id * 7 + row * 3 + v) % tones.length], 0.9 + 0.2 * n);
      const st = d < 0.035 ? (d < 0.012 ? mixc(c, seam, 0.85) : mixc(c, pale, (floor((e < et ? t * 60 : u * 90)) % 3 === 0 ? 0.6 : 0.05))) : c;
      return mul(mixc(st, seam, 0.55 * smooth(0.16, 0, t) + 0.4 * smooth(0.82, 1, t)), 1);
    };
    m.grid(54, 16, false, (u, t) => at(u, t, 0), col, false);
    m.grid(30, 8, false, (u, t) => at(u, t, -0.03), (_u, t) => mul(rgb('#4a3a28'), 0.5 + 0.35 * t), true);
    // zurückgeschlagene Eingangsklappen, Innenseite hell
    for (const s of [0, 1]) m.grid(5, 12, false, (u, tt) => {
      const t = tt * 0.8, w = 0.075 * (1 - tt) ** 0.8 * u, p = at(s ? 1 - w : w, t, 0.02 + 0.075 * sin(u * PI) + 0.035 * u);
      return [p[0], p[1] + (tt === 0 ? 0.02 : 0), p[2]];
    }, (u, t) => mul(mixc(pale, tones[1], 0.25 + 0.35 * t), u < 0.12 ? 0.62 : u > 0.9 ? 0.7 : 0.95 + 0.08 * sin(t * 40)), s === 1);
    return m.build();
  });
}

/** Goblinzelt mit Stangengerüst, Abspannung, Trophäen und Gerümpel (Radius R ≈ 1,45, Höhe ≈ 2,5) */
export function goblinTent(k: Kit, e: PartEnv, v: number, rnd: () => number): void {
  const R = 1.45, H = 2.15, poles = v === 1 ? 5 : 6, W = e.W, fk = k.withDetail('fine');
  k.geo(hideTentGeo(v, R, H, poles), e.b2.fabricVC, 0, 0, 0, 1, 1, 1, KC);
  for (let i = 0; i < poles; i++) {
    const a = ((i + 0.5) / poles) * TAU + PI / 2, c = cos(a), s = sin(a), l = 0.3 + ((i * 7) % 5) * 0.06;
    k.geo(poleGeo([[c * (R + 0.03), -0.12, s * (R + 0.03)], [c * R * 0.5 + 0.01, H * 0.52, s * R * 0.5], [c * -0.05, H + 0.04, s * -0.05], [c * (-0.05 - l * 0.55), H + l, s * (-0.05 - l * 0.55)]], 0.042, 0.024, i, i % 2 ? '#6d5438' : '#7c6243', 7), W, 0, 0, 0, 1, 1, 1, KC);
  }
  k.geo(lashingGeo(0.1, 5, '#8d7044'), e.VC, 0, H + 0.02, 0, 1, 1.3, 1, KC);
  for (let i = 0; i < 6; i++) { const a = PI / 2 + 0.75 + i * 0.96, x = cos(a) * (R + 0.62), z = sin(a) * (R + 0.62), q = R * 0.62; k.geo(ropeGeo(`tl${v}|${i}`, [[cos(a) * q, H * 0.4, sin(a) * q], [(cos(a) * q + x) / 2, H * 0.2, (sin(a) * q + z) / 2], [x, 0.09, z]], 0.0085, [[x, 0.09, z]], '#a48a5a'), e.VC, 0, 0, 0, 1, 1, 1, KC); k.geo(crudeStakeGeo(0.2, 0.024, i % 4, '#7a5f42'), W, x, 0, z, 1, 1, 1, { ...KC, rx: sin(a) * 0.4, rz: -cos(a) * 0.4 }); }
  // Eingang: Knochenschnüre, bemaltes Tuch bzw. Schädel über der Öffnung
  for (const s of [-1, 1]) {
    fk.geo(chainGeo(3, '#7a6a50'), e.b2.metal, s * 0.33, 1.45, 0.62, 1, 1, 1, KC);
    for (let i = 0; i < 3; i++) fk.geo(featherGeo(0.2 + i * 0.02, i % 2 ? '#7a2318' : '#2b2622', '#d6c9ac'), e.b2.fabricVC, s * 0.33 + (i - 1) * 0.015, 1.34, 0.65 + i * 0.006, 1, 1, 1, { ...KC, rz: PI + (i - 1) * 0.3 });
  }
  if (v === 2) skullAt(k, e, 0, 1.68, 0.5, 0, 1.35, true, -0.35);
  else k.geo(goblinClothGeo(v ? 1 : 0, 3 + v), e.b2.fabricVC, cos(2.62) * R * 0.66, 1.18, sin(2.62) * R * 0.66, 0.62, 0.62, 0.62, { ...KC, ry: PI / 2 - 2.62, rx: -0.6 });
  // Gerümpel am Zeltrand
  const q = 0.62 + v * 0.35;
  put(k, pot('crock', v % 2 ? '#7a4c34' : '#6a5a4a'), e.VC, cos(q) * 1.36, 0, sin(q) * 1.36, { ry: rnd() * 6 }, 1.3);
  k.geo(sackGeo(v, false, '#94805c'), e.b2.fabricVC, cos(PI - q) * 1.42, 0, sin(PI - q) * 1.42, 0.72, 0.66, 0.72, { ...KC, ry: v, uvScale: 0.6 });
  bonesScatter(k.at(cos(q + 0.35) * 1.45, 0.01, sin(q + 0.35) * 1.45), e, rnd, 4, 0.25, false);
}

/** Spießbraten: gebräunter Rumpf mit Schwarte und Keulen, Spieß längs X durch den Ursprung */
export function roastGeo(): THREE.BufferGeometry {
  return cached('roast', () => {
    const m = new Mesh(), C = rgb('#8a4a22'), D = rgb('#4a2210'), F = rgb('#c27c3c');
    const crust: (u: number, v: number, p: V3) => RGB = (u, v) => { const n = 0.5 + 0.5 * sin(v * 13 + 2 * sin(u * TAU * 2)) * sin(u * TAU * 3 + v * 9); return mixc(mixc(C, F, 0.5 * max(0, sin(u * TAU)) * n), D, 0.55 * max(0, -sin(u * TAU)) + 0.18 * (1 - n)); };
    const P = [0.02, 0.055, 0.092, 0.112, 0.12, 0.124, 0.128, 0.124, 0.108, 0.075, 0.03];
    m.grid(24, 40, true, (u, v) => { const a = u * TAU, i = min(9, floor(v * 10)), f = v * 10 - i, r = P[i] + (P[i + 1] - P[i]) * smooth(0, 1, f); return [(v - 0.5) * 0.52, sin(a) * r * (1 + 0.04 * sin(v * 9)), cos(a) * r * 0.88]; }, crust, true);
    for (const [x, s] of [[-0.17, 1], [-0.17, -1], [0.17, 1], [0.17, -1]]) {
      m.tube([[x, -0.03, s * 0.07], [x + 0.02 * Math.sign(x), -0.07, s * 0.115], [x + 0.055 * Math.sign(x), -0.1, s * 0.125], [x + 0.1 * Math.sign(x), -0.105, s * 0.115]], [0.05, 0.047, 0.026, 0.015], 10, (t) => mixc(C, D, t * 0.6));
      m.tube([[x + 0.1 * Math.sign(x), -0.105, s * 0.115], [x + 0.135 * Math.sign(x), -0.107, s * 0.11]], [0.009, 0.013], 7, rgb('#d8ccb0'));
    }
    return m.build();
  });
}

/** Feuerstelle eines Lagers: rußiger Steinring, Glut, angekohlte Scheite, Spieß mit Braten, Sitzgelegenheiten */
export function campFire(k: Kit, e: PartEnv, rnd: () => number): void {
  const W = e.W, fk = k.withDetail('fine');
  k.geo(cached('aschbett', () => {
    const m = new Mesh(), A = rgb('#8d867b'), K = rgb('#1b1714'), G = rgb('#3a3026');
    m.grid(30, 7, true, (u, v) => { const a = u * TAU, r = (1 - v) * (0.72 + 0.05 * sin(a * 3) + 0.03 * sin(a * 7)); return [cos(a) * r, 0.05 * (1 - (r / 0.75) ** 2) + 0.012 * sharedNoise.noise2(cos(a) * r * 9, sin(a) * r * 9) - (v === 0 ? 0.05 : 0), sin(a) * r]; },
      (_u, v, p) => { const n = sharedNoise.noise2(p[0] * 7, p[2] * 7) * 0.5 + 0.5; return mixc(mixc(G, K, smooth(0, 0.3, v)), A, smooth(0.35, 0.85, v + (n - 0.5) * 0.7) * 0.8); }, true);
    return m.build();
  }), e.VC, 0, 0, 0, 1, 1, 1, KC);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + (rnd() - 0.5) * 0.12, s = 0.9 + rnd() * 0.3;
    k.geo(cragGeo(60 + (i % 5), 0.17, 0.125, 0.13, '#8d8579', 0, 2, 0.4), e.b2.rockVC, cos(a) * 0.66, 0.05, sin(a) * 0.66, s, s, s, { ...KC, ry: -a + PI / 2 + rnd() * 0.5, rz: (rnd() - 0.5) * 0.3 });
  }
  coalBed(k, e.b2, 0.82, 0.82, 0, 0.055, 0, rnd, 46, 77);
  for (let i = 0; i < 6; i++) { const a = i * 1.05 + 0.2, b = i % 3 === 2; k.geo(b ? billetGeo(1, i) : charLogGeo(i), b ? W : e.VC, cos(a) * 0.25, 0.14 + (i % 2) * 0.04, sin(a) * 0.25, 0.062, 0.062, 0.6, { ry: -a - PI / 2, rx: 0.2, ...KC }); }
  // Bratspieß auf Astgabeln
  for (const s of [-1, 1]) {
    k.geo(poleGeo([[s * 0.9, -0.12, -0.04], [s * 0.855, 0.55, 0.012], [s * 0.86, 1.06, 0], [s * 0.93, 1.27, 0.015]], 0.034, 0.022, 4 + s, '#6b5238', 8), W, 0, 0, 0, 1, 1, 1, KC);
    k.geo(poleGeo([[s * 0.86, 1.03, 0], [s * 0.81, 1.13, 0.01], [s * 0.79, 1.25, 0.02]], 0.024, 0.016, 6 + s, '#7a6044', 7), W, 0, 0, 0, 1, 1, 1, KC);
  }
  put(k, cached('spiess', () => { const m = new Mesh(), C = rgb('#4a4642'); m.tube([[-1.02, 0, 0], [1.0, 0, 0], [1.04, 0, 0], [1.045, -0.05, 0], [1.05, -0.16, 0], [1.09, -0.17, 0], [1.2, -0.17, 0]], 0.0115, 8, C); m.tube([[-1.02, 0, 0], [-1.09, 0, 0], [-1.13, 0, 0]], [0.0115, 0.012, 0.001], 8, C); return m.build(); }), e.b2.metal, 0, 1.12, 0);
  k.geo(roastGeo(), e.b2.gloss, 0.03, 1.115, 0, 1.25, 1.25, 1.25, KC);
  // Sitzstamm und Sitzstein, Napf und Knochen
  k.geo(logGeo(2, 6), W, -1.7, 0.19, 0.6, 0.2, 0.2, 1.35, { ...KC, ry: 0.5 + PI / 2 });
  k.geo(cragGeo(31, 0.42, 0.28, 0.36, '#9a9184', 0.25, 5, 0.6), e.b2.rockVC, 1.6, 0.2, -0.9, 1, 1, 1, KC);
  put(fk, pot('bowl', '#7a4c34'), e.VC, 1.05, 0, -0.95);
  fk.geo(foodGeo('onion', 1), e.VC, 1.28, 0.2, -0.62, 1, 1, 1, KC);
  bonesScatter(fk.at(-0.95, 0.01, -0.75), e, rnd, 5, 0.35, false);
}

/** abgebrochener Spitzpfahl: Fuß y = −0,35, Bruch bei h mit Splittern */
export function brokenStakeGeo(h: number, r: number, seed: number, tone: string): THREE.BufferGeometry {
  return cached(`bstake:${h.toFixed(1)}|${r}|${seed}|${tone}`, () => {
    const m = new Mesh(), C = rgb(tone), W = rgb('#b38f60'), rnd = mulberry32(seed * 57 + 5), n = 11, top = Array.from({ length: n }, () => h - 0.06 + rnd() * 0.24), R = (a: number): number => r * (1 + 0.06 * sin(a * 2 + seed));
    m.grid(n, 4, true, (u, _v, i, j) => { const a = u * TAU, y = [-0.35, 0, h * 0.5, h - 0.12, top[i % n]][j]; return [sin(a) * R(a), y, cos(a) * R(a)]; }, (u, v) => mixc(mul(C, 0.8 + 0.2 * sin(u * TAU * 3)), W, v > 0.9 ? 0.6 : 0));
    m.grid(n, 1, true, (u, _v, i, j) => { const a = u * TAU, q = j ? 0 : 1; return [sin(a) * R(a) * q, j ? h - 0.16 : top[i % n], cos(a) * R(a) * q]; }, (_u, v) => (v ? mul(W, 0.55) : W));
    return m.build();
  });
}

/** roher Waffenständer: Astgabeln, Querholz, Speere, Krummsäbel, Axt, Rundschild */
export function crudeRack(k: Kit, e: PartEnv): void {
  const W = e.W;
  for (const s of [-1, 1]) {
    k.geo(poleGeo([[s * 0.8, -0.2, 0.02], [s * 0.74, 0.7, -0.015], [s * 0.73, 1.34, 0], [s * 0.8, 1.66, 0.01]], 0.046, 0.026, 3 + s, '#6b5238', 8), W, 0, 0, 0, 1, 1, 1, KC);
    k.geo(poleGeo([[s * 0.73, 1.3, 0], [s * 0.66, 1.45, 0], [s * 0.64, 1.6, 0.01]], 0.03, 0.018, 7 + s, '#7a6044', 7), W, 0, 0, 0, 1, 1, 1, KC);
    k.geo(poleGeo([[s * 0.74, 0.9, -0.02], [s * 0.76, 0.4, -0.25], [s * 0.78, -0.08, -0.42]], 0.028, 0.026, 1 + s, '#6f563b', 7), W, 0, 0, 0, 1, 1, 1, KC);
    k.geo(lashingGeo(0.05, 4), e.VC, s * 0.735, 0.88, -0.01, 1, 1, 1, KC);
    k.geo(lashingGeo(0.052, 4), e.VC, s * 0.73, 1.36, 0.01, 1, 1, 1.2, KC);
  }
  k.geo(poleGeo([[-0.98, 1.4, 0.015], [0, 1.385, 0.02], [0.96, 1.42, 0.01]], 0.034, 0.029, 5, '#5e4731', 8), W, 0, 0, 0, 1, 1, 1, KC);
  k.geo(poleGeo([[-0.88, 0.42, 0.03], [0, 0.41, 0.035], [0.88, 0.44, 0.03]], 0.026, 0.024, 2, '#6b5238', 7), W, 0, 0, 0, 1, 1, 1, KC);
  const rust: [string, string, string] = ['#8b847b', '#4a3524', '#6a4c30'], dark: [string, string, string] = ['#77716a', '#3c2a1c', '#5a4630'];
  for (let i = 0; i < 3; i++) armsAt(e, k, 'spear', -0.6 + i * 0.21, 0.98, 0.11 - i * 0.004, { rx: -0.13, rz: (i - 1) * 0.035, ry: i * 0.7 }, i % 2 ? rust : dark);
  for (let i = 0; i < 2; i++) armsAt(e, k, 'scimitar', 0.18 + i * 0.2, 1.24, 0.075, { rz: PI + (i ? -0.08 : 0.06), ry: PI / 2 }, i ? rust : dark);
  armsAt(e, k, 'axe', 0.56, 0.62, 0.14, { rx: -0.16, ry: 0.5 }, rust);
  roundShield(e, k.at(-0.42, 0.33, 0.3, 0.12, 1, -0.24), 0.33, '#6d2f22', '#c2a878');
  skullAt(k, e, 0.0, 1.41, 0.02, 0.15, 0.9, false);
}

/** Felsnase mit eingearbeiteter Höhlenöffnung (lokal +Z), innen ins Schwarze verlaufend */
export function denRockGeo(seed: number, sx: number, sy: number, sz: number, tone: string, mouth: { y: number; w: number; h: number; depth: number }): THREE.BufferGeometry {
  return cached(`den:${seed}`, () => {
    const g = cragGeo(seed, sx, sy, sz, tone, 1, 17, 0.95).clone(), p = g.getAttribute('position').array as Float32Array, c = g.getAttribute('color').array as Float32Array;
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i], y = p[i + 1] - mouth.y, z = p[i + 2];
      if (z < sz * 0.25) continue;
      const q = hypot(x / mouth.w, (y < 0 ? y * 0.6 : y) / mouth.h) + 0.05 * sin(x * 7 + y * 5), t = smooth(1.05, 0.62, q);
      p[i + 2] -= mouth.depth * t;
      const s = 1 - 0.97 * smooth(1.12, 0.72, q);
      c[i] *= s; c[i + 1] *= s * 0.97; c[i + 2] *= s * 0.94;
    }
    g.computeVertexNormals();
    return g;
  });
}

/** Wolfsbau: Felsnase mit Höhle, Wurzeln, Farn, Erdschwelle, Fellbüschel (Öffnung lokal +Z) */
export function wolfDen(k: Kit, e: PartEnv, rnd: () => number): void {
  const c = '#a8a091', S = e.b2.rockVC, crag = (s: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, tone: string, ry = 0, res = 10): void => k.geo(cragGeo(s, sx, sy, sz, tone, 1, res, 0.95), S, x, y, z, 1, 1, 1, { ...KC, ry, uvScale: 1.6 });
  k.geo(denRockGeo(21, 2.9, 2.35, 2.4, c, { y: -0.45, w: 1.2, h: 1.35, depth: 1.7 }), S, 0, 1.3, -0.9, 1, 1, 1, { ...KC, uvScale: 1.6 });
  crag(22, -2.0, 0.7, 0.45, 1.35, 1.4, 1.5, shade(c, 0.93));
  crag(23, 2.05, 0.6, 0.35, 1.3, 1.2, 1.45, shade(c, 1.05), 0.6);
  crag(24, 0.15, 2.42, 0.62, 1.95, 0.62, 1.25, shade(c, 0.98), 0.15);
  crag(25, 1.25, 0.12, 1.75, 0.42, 0.34, 0.4, shade(c, 0.9), 1, 5);
  crag(26, -1.35, 0.1, 1.95, 0.36, 0.28, 0.42, shade(c, 1.02), 2, 5);
  // Schwelle aus festgetretener Erde
  k.geo(cached('denSchwelle', () => { const m = new Mesh(), E = rgb('#5d4a34'), D = rgb('#32271c'); m.grid(26, 6, true, (u, v) => { const a = u * TAU, r = (1 - v) * (1 + 0.06 * sin(a * 3)); return [cos(a) * r * 1.25, 0.16 * (1 - r * r) - 0.03, sin(a) * r * 1.1]; }, (_u, _v, p) => mul(mixc(E, D, smooth(0.5, -0.8, p[2])), 0.9 + 0.2 * sharedNoise.noise2(p[0] * 6, p[2] * 6)), true); return m.build(); }), e.VC, 0, 0.22, 1.55, 1, 1, 1, KC);
  // Wurzeln, die über die Öffnung hängen
  for (let i = 0; i < 11; i++) {
    const x = (i % 2 ? 1 : -1) * (1.02 - ((i * 5) % 11) * 0.085) + (rnd() - 0.5) * 0.1, l = 0.16 + rnd() * rnd() * 0.75 * (0.4 + abs(x) * 0.6), z = 1.62 - abs(x) * 0.12, b = (rnd() - 0.5) * 0.3;
    k.geo(ropeGeo(`wurzel${i}`, [[x * 0.8, 2.2, z - 0.55], [x * 0.95, 2.02, z - 0.02], [x + b * 0.4, 1.9 - l * 0.45, z + 0.09], [x + b, 1.9 - l, z + 0.03 * cos(i)]], [0.03, 0.019, 0.012][i % 3], [], i % 2 ? '#5f4a35' : '#4b3a2a'), e.VC, 0, 0, 0, 1, 1, 1, KC);
  }
  for (const [x, y, z, s, a] of [[-1.5, 0.1, 2.0, 1, 0.3], [1.7, 0.05, 1.9, 0.9, 2], [-0.7, 2.75, 1.1, 0.8, 4], [0.9, 2.8, 0.8, 0.95, 5]]) k.geo(fernGeo(floor(a) % 3), e.b2.leaf, x, y, z, s, s, s, { ...KC, ry: a });
}

const mineRock = (k: Kit, e: PartEnv, s: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, tone: string, moss = 1, res = 11): void => k.geo(cragGeo(s, sx, sy, sz, tone, moss, res, 1.05), e.b2.rockVC, x, y, z, 1, 1, 1, { ...KC, uvScale: 1.8 });

/** Fels rund um das Mundloch (Flanken, Sturzblock, Vorsprünge) */
export function mineCrags(k: Kit, e: PartEnv): void {
  const c = '#aca393';
  mineRock(k, e, 41, -4.3, 1.2, -1.7, 2.85, 3.35, 2.6, c, 1, 15);
  mineRock(k, e, 42, -6.4, 0.4, -0.9, 1.8, 1.6, 2.0, shade(c, 0.93));
  mineRock(k, e, 43, 4.6, 1.0, -1.5, 3.0, 3.0, 2.55, shade(c, 1.04), 1, 15);
  mineRock(k, e, 44, 6.6, 0.2, -0.5, 1.6, 1.3, 1.7, shade(c, 0.96));
  mineRock(k, e, 45, 0, 4.1, -2.2, 3.6, 1.7, 2.7, shade(c, 0.98), 1, 13);
  mineRock(k, e, 46, -1.9, 3.75, -0.95, 1.4, 0.75, 1.05, c, 0.5);
  mineRock(k, e, 47, 2.05, 3.7, -0.85, 1.5, 0.75, 1.05, shade(c, 1.05), 0.4);
  mineRock(k, e, 48, -2.25, 0.7, -0.35, 0.62, 1.3, 0.75, shade(c, 0.9), 0.2, 6);
  mineRock(k, e, 49, 2.3, 0.55, -0.35, 0.65, 1.15, 0.75, shade(c, 0.95), 0.2, 6);
}

/** Kreuzhacke stehend: Stielende im Ursprung, Kopf bei y ≈ 0,95 */
export function pickaxeGeo(): THREE.BufferGeometry {
  return cached('pickaxe', () => {
    const m = new Mesh(), I = rgb('#5c5852'), L = rgb('#98948c'), W = rgb('#8a6440');
    m.tube([[0, 0, 0], [0.004, 0.3, 0], [-0.004, 0.65, 0], [0, 0.99, 0]], [0.021, 0.017, 0.016, 0.022], 8, (t) => mul(W, 0.75 + 0.3 * smooth(0, 0.5, t)));
    m.tube([[-0.33, 0.83, 0], [-0.24, 0.89, 0], [-0.12, 0.935, 0], [0, 0.95, 0], [0.12, 0.935, 0], [0.24, 0.885, 0], [0.32, 0.82, 0]], [0.004, 0.015, 0.022, 0.034, 0.022, 0.017, 0.012], 8, (t) => mixc(I, L, smooth(0.25, 0, min(t, 1 - t))));
    return m.build();
  });
}

/** Hammer und Schlägel gekreuzt, Bergmannszeichen (Höhe ≈ 0,5, Mitte im Ursprung) */
export function mineCrestGeo(): THREE.BufferGeometry {
  return cached('mineCrest', () => {
    const m = new Mesh(), I = rgb('#57534d'), L = rgb('#87827a'), W = rgb('#6d5136');
    for (const s of [-1, 1]) {
      const d: V3 = [s * 0.64, 0.77, 0], p = (t: number, z: number): V3 => [d[0] * t, d[1] * t, z];
      m.tube([p(-0.3, s * 0.014), p(0, s * 0.014), p(0.27, s * 0.014)], [0.019, 0.015, 0.017], 8, W);
      const n: V3 = [d[1], -d[0], 0], h = p(0.25, s * 0.014), q = (t: number): V3 => [h[0] + n[0] * t, h[1] + n[1] * t, h[2]];
      m.tube(s > 0 ? [q(-0.1), q(-0.095), q(0), q(0.095), q(0.1)] : [q(-0.12), q(-0.05), q(0), q(0.06), q(0.075)], s > 0 ? [0.03, 0.036, 0.034, 0.036, 0.03] : [0.003, 0.024, 0.033, 0.034, 0.03], 8, (t) => (t < 0.12 || t > 0.88 ? L : I));
    }
    return m.build();
  });
}

/** Türstock des Stollens: behauene Stempel, Kappe mit Eisenbändern, Kopfbänder, Schild an Ketten, Bergmannszeichen, Grubenlampe */
export function mineFrame(k: Kit, e: PartEnv, glass: THREE.Material): void {
  const W = e.W, M = e.b2.metal, T = '#6a4f36', fk = k.withDetail('fine');
  for (const s of [-1, 1]) {
    k.boxB(W, 0.34, 3.35, 0.32, s * 1.42, -0.3, 0.05, { color: T });
    k.boxB(W, 0.12, 1.9, 0.12, s * 1.63, -0.2, 0.2, { color: shade(T, 0.82) });
    k.rod(W, s * 1.36, 2.2, 0.05, s * 0.82, 2.93, 0.05, 0.16, { d: 0.17, color: shade(T, 1.1) });
    k.geo(cragGeo(70 + s, 0.42, 0.24, 0.42, '#948c7f', 0.5, 4, 0.5), e.b2.rockVC, s * 1.44, -0.04, 0.08, 1, 1, 1, KC);
    for (const y of [0.55, 1.75]) { for (const z of [0.217, -0.117]) k.boxB(M, 0.352, 0.06, 0.012, s * 1.42, y, z, { color: '#423d38' }); k.boxB(M, 0.012, 0.06, 0.34, s * 1.247, y, 0.05, { color: '#3c3733' }); for (const x of [-0.1, 0.1]) fk.sphere(M, 0.016, 0.016, 0.01, s * 1.42 + x, y + 0.03, 0.225, { color: '#6c665f', w: 8, h: 5 }); }
    k.boxB(M, 0.06, 0.41, 0.012, s * 1.42, 2.94, 0.266, { color: '#423d38' });
    for (const y of [2.99, 3.28]) fk.sphere(M, 0.016, 0.016, 0.01, s * 1.42, y, 0.274, { color: '#6c665f', w: 8, h: 5 });
    // Zapfen der Kopfbänder
    fk.cyl(W, 0.022, 0.03, s * 1.26, 2.36, 0.15, { rx: PI / 2, seg: 8, color: '#3f2f20' });
  }
  k.boxB(W, 3.7, 0.36, 0.4, 0, 2.95, 0.05, { color: shade(T, 0.92) });
  for (const s of [-1, 1]) k.cyl(W, 0.15, 0.012, s * 1.853, 3.13, 0.05, { rz: PI / 2, seg: 14, color: '#a8845a' });
  // Vordach aus Schwarten
  for (let i = 0; i < 9; i++) k.boxB(W, 0.385, 0.05, 0.66 + (i % 3) * 0.05, -1.6 + i * 0.4, 3.32 + (i % 2) * 0.012, 0.1, { color: shade('#5a432e', 0.85 + ((i * 5) % 4) * 0.09), rx: 0.12, rz: ((i % 3) - 1) * 0.012 });
  // Schild
  const q = k.at(0, 2.42, 0.3);
  for (let i = 0; i < 3; i++) q.boxB(W, 1.5 - (i % 2) * 0.03, 0.148, 0.036, (i - 1) * 0.008, i * 0.152, 0, { color: shade('#8a6a48', 0.86 + i * 0.09) });
  for (const s of [-1, 1]) { q.boxB(W, 0.06, 0.42, 0.02, s * 0.62, 0.02, -0.026, { color: '#5a432e' }); q.geo(chainGeo(3, '#4a4744'), M, s * 0.6, 0.555, 0.0, 1, 1, 1, KC); q.withDetail('fine').sphere(M, 0.012, 0.012, 0.008, s * 0.7, 0.23, 0.022, { color: '#6c665f', w: 8, h: 5 }); }
  q.box(e.b2.signText, 1.3, 0.32, 0.008, 0, 0.23, 0.022, { uv: 'keep', cast: false });
  k.geo(mineCrestGeo(), M, 0, 3.16, 0.285, 0.62, 0.62, 0.9, KC);
  // Lampe an geschmiedetem Haken
  put(k, cached('lampenhaken', () => { const m = new Mesh(); m.tube([[1.46, 2.52, 0.2], [1.55, 2.6, 0.3], [1.72, 2.62, 0.34], [1.8, 2.55, 0.34], [1.8, 2.5, 0.34]], 0.012, 7, rgb('#3a3734')); return m.build(); }), M, 0, 0, 0);
  lanternAt(e, k, glass, 1.8, 2.5, 0.34, 0.72, 0.2);
}

/** Abraumhalde: lockerer Kegel mit Rinnen (halbe Breite 2,7, Tiefe 2,3, Höhe 2,35) */
export function spoilGeo(): THREE.BufferGeometry {
  return cached('spoil', () => {
    const m = new Mesh(), A = rgb('#8f8676'), B = rgb('#655a4a'), L = rgb('#b3a995'), O = rgb('#8a5a3a');
    const hgt = (x: number, z: number, r: number, a: number): number => 2.5 * (1 - r) ** 0.92 * (1 + 0.05 * sin(a * 3)) + 0.11 * r * (1 - r) * 4 * sin(a * 13 + 2 * sin(r * 5)) + 0.07 * sharedNoise.noise2(x * 2.4, z * 2.4) + 0.035 * sharedNoise.noise2(x * 8, z * 8);
    m.grid(56, 18, true, (u, v) => { const a = u * TAU, r = (1 - v) ** 1.0, R = 1 + 0.07 * sin(a * 2 + 1) + 0.04 * sin(a * 5), x = cos(a) * r * R * 2.85, z = sin(a) * r * R * 2.45; return [x, min(2.35, hgt(x, z, r, a)) - (v === 0 ? 0.25 : 0), z]; },
      (u, v, p) => { const n = sharedNoise.noise2(p[0] * 3.1, p[2] * 3.1 + p[1]), g = sin(u * TAU * 13 + 2 * sin((1 - v) * 5)); return mixc(mixc(mixc(A, B, 0.45 - 0.35 * g), L, max(0, n) * 0.55), O, max(0, sharedNoise.noise2(p[0] * 1.2 + 9, p[2] * 1.2) - 0.35) * 0.9); }, true);
    return chiselled(m.build(), 0.55);
  });
}

/** Rutschhang: Brocken auf der Halde und an ihrem Fuß */
export function spoilRocks(k: Kit, e: PartEnv, rnd: () => number): void {
  for (let i = 0; i < 46; i++) {
    const a = rnd() * TAU, r = i < 26 ? 0.25 + rnd() * 0.7 : 0.92 + rnd() * 0.2, s = (0.09 + rnd() * rnd() * 0.26) * (r > 0.9 ? 1.15 : 0.9), y = 2.42 * max(0, 1 - r) ** 0.92;
    k.geo(cragGeo(80 + (i % 6), 0.5, 0.36, 0.42, '#a59c8b', 0, 2, 0.5), e.b2.rockVC, cos(a) * r * 2.75, y + s * 0.12 + 0.02, sin(a) * r * 2.35, s, s, s, { ...KC, ry: rnd() * 6, rx: (rnd() - 0.5) * 0.8 });
  }
  // Kippbohlen, Schaufel und Eimer am Ende des Gleises
  for (let i = 0; i < 4; i++) k.boxB(e.W, 1.5 - i * 0.12, 0.05, 0.2, -0.35 + (i % 2) * 0.12, 2.33 + (i % 2) * 0.02, -0.75 + i * 0.23, { color: shade('#6b523a', 0.85 + i * 0.09), ry: 0.12 * (i % 2 ? 1 : -1) + 0.2, rz: 0.03 * (i - 1.5) });
  bucketAt(e, k, 0.75, 2.05, 0.5, true, 0.9);
  k.geo(pickaxeGeo(), e.b2.metal, 1.05, 1.62, 0.95, 1, 1, 1, { ...KC, rx: -0.9, ry: 0.7 });
}

