import * as THREE from 'three';
import { mulberry32 } from '../../core/math';
import { Kit, rngFor, rockGeo, shade } from './b2_kit';
import type { PartEnv } from './dnd_parts';
import { stoneHead } from './figure_parts';
import { boneGeo, cached, Mesh, mixc, mul, rgb, skullGeo, smooth, smoothProfile, tubeGeo, turnedGeo, type RGB, type V3 } from './goods';
import { poleGeo } from './outdoor_parts';
import { blockGeo, twistedBarGeo } from './rock_parts';

/**
 * Geformte Teile für Stollen, Goblinbau und Zwergenkammer (Version 3.2): Erzadern, Gitter, Grubenholz, Felle, Kokons,
 * Banner, Brustkörbe, Münzhaufen, Wächterstatuen. Maße in Metern, Farben eingebacken.
 */

const TAU = Math.PI * 2;
const { abs, cos, exp, floor, hypot, max, min, PI, sin, sqrt } = Math;
const KC = { keepColors: true } as const;

export interface WallPoint { x: number; y: number; z: number; nx: number; nz: number }

/**
 * Erzader: ein langes, schräg durch die Wand laufendes Band (Bodennähe bis unter die Decke) mit dunklem Saum, einem
 * dünneren Begleiter und eingewachsenen, glänzenden Kristallen.
 */
export function vesselVein(k: Kit, e: PartEnv, at: (i: number, j: number) => WallPoint, i0: number, rnd: () => number, J: number): void {
  const m = new Mesh(), core = rgb('#a9aeb2'), quartz = rgb('#c9c4b4'), dark = rgb('#4e4a45'), dir = rnd() < 0.5 ? -1 : 1, lean = 0.35 + rnd() * 0.75, j1 = J * (0.55 + rnd() * 0.2), ph = rnd() * 9;
  // Umlaufsinn der Schleife: das Band muss in den Raum zeigen
  const p0 = at(i0, J / 3), p1 = at(i0 + 1, J / 3), flip = (p1.z - p0.z) * p0.nx - (p1.x - p0.x) * p0.nz < 0;
  const strand = (off: number, w0: number, a: number, b: number): void => {
    let prev: number[] | null = null;
    const N = Math.round((b - a) * 2.2), line = (t: number): number => i0 + off + dir * lean * t + 0.42 * sin(t * 0.8 + ph + off) + 0.2 * sin(t * 2.1 + ph * 2);
    for (let q = 0; q <= N; q++) {
      const t = q / N, j = a + (b - a) * t, w = w0 * sqrt(sin(PI * (0.04 + t * 0.92))) * (0.7 + 0.45 * sin(j * 3.1 + ph) * sin(j * 1.3 + off)), c = line(j);
      const row = [-1.5, -0.8, 0, 0.8, 1.5].map((s, n) => { const p = at(c + s * w, j), o = n === 2 ? 0.014 : n % 4 ? 0.008 : 0.002; return m.vert([p.x + p.nx * o, p.y, p.z + p.nz * o], n % 4 ? mixc(core, quartz, 0.5 + 0.5 * sin(j * 5 + n * 2 + off)) : dark); });
      if (prev) for (let c2 = 0; c2 < 4; c2++) { m.face(prev[c2], row[c2], row[c2 + 1], flip); m.face(prev[c2], row[c2 + 1], prev[c2 + 1], flip); }
      prev = row;
      if (off === 0 && q > 1 && q < N - 1 && rnd() < 0.62) {
        const p = at(c + (rnd() - 0.5) * w * 1.6, j + (rnd() - 0.5) * 0.4), s = 0.018 + rnd() * 0.026;
        k.geo(rockGeo(930 + (q % 5), 0, 0.42), e.b2.gloss, p.x + p.nx * s * 0.35, p.y, p.z + p.nz * s * 0.35, s * 1.1, s * 1.5, s, { color: shade('#8d959c', 0.85 + rnd() * 0.5), ry: rnd() * 6, rz: rnd() * 2, cast: false });
      }
    }
  };
  strand(0, 0.2, 1.1, j1);
  strand(dir * (0.5 + rnd() * 0.5), 0.075, 1.6 + rnd() * 2, j1 - 1.5);
  k.geo(m.build(), e.b2.rockVC, 0, 0, 0, 1, 1, 1, { ...KC, cast: false, uvScale: 2 });
}

/** Rostiges Gittertor: Scharnier bei x = 0, Blatt nach +X (Breite w, Höhe h); Rahmen, Querbänder, gedrehte Stäbe, Nieten */
export function ironGate(k: Kit, e: PartEnv, w: number, h: number, bars: number, spears: boolean, color = '#4c3f37', box = true): void {
  const M = e.b2.metal, lite = shade(color, 1.35), fk = k.withDetail('fine'), y0 = 0.05;
  for (const [y, t] of [[y0, 0.075], [h - 0.075, 0.075], [h * 0.45, 0.06], [h * 0.45 + 0.3, 0.05]] as const) for (const s of [-1, 1]) k.boxB(M, w, t, 0.014, w / 2, y, s * 0.02, { color: shade(color, s > 0 ? 1 : 0.9) });
  for (const x of [0.03, w - 0.03]) k.boxB(M, 0.065, h, 0.055, x, 0, 0, { color });
  for (let i = 1; i < bars; i++) {
    const x = (i * w) / bars, tip = spears ? h : h - 0.03;
    k.geo(twistedBarGeo(color), M, x, 0.03, 0, 0.0125, tip - 0.03, 0.0125, KC);
    if (spears) k.geo(spearTip(lite), M, x, h - 0.01, 0, 1, 1, 1, KC);
    for (const y of [y0 + 0.037, h * 0.45 + 0.03, h - 0.037]) fk.sphere(M, 0.012, 0.012, 0.007, x, y, 0.03, { color: lite, w: 6, h: 4, cast: false });
  }
  // Angeln: Bänder um den Pfosten, Diagonale gegen das Absacken
  for (const y of [0.28, h - 0.34]) { k.boxB(M, 0.42, 0.05, 0.012, 0.21, y, 0.034, { color: shade(color, 0.85) }); k.cylB(M, 0.032, 0.13, -0.01, y - 0.04, 0, { seg: 8, color: shade(color, 0.8) }); for (const x of [0.09, 0.22, 0.36]) fk.sphere(M, 0.013, 0.013, 0.008, x, y + 0.025, 0.042, { color: lite, w: 6, h: 4 }); }
  if (!box) return;
  // Schlosskasten mit Schlüsselloch und Riegel
  k.boxB(M, 0.19, 0.27, 0.07, w - 0.15, h * 0.45 + 0.015, 0.03, { color: '#37312d' });
  k.boxB(M, 0.2, 0.045, 0.03, w - 0.02, h * 0.45 + 0.16, 0.03, { color: shade(color, 1.2) });
  fk.cyl(e.b2.unlit, 0.014, 0.004, w - 0.15, h * 0.45 + 0.13, 0.067, { rx: PI / 2, seg: 8, color: '#0a0706' });
  fk.boxB(e.b2.unlit, 0.012, 0.045, 0.004, w - 0.15, h * 0.45 + 0.08, 0.067, { color: '#0a0706' });
}

function spearTip(color: string): THREE.BufferGeometry {
  return turnedGeo([[0.017, 0], [0.024, 0.012], [0.017, 0.028], [0.026, 0.05], [0.014, 0.1], [0, 0.135]], 6, color, 1);
}

/** Hängende Kette aus ovalen Gliedern: n Glieder ab y = 0 nach unten (Gliedlänge 0,062) */
export function chainGeo(n: number, color = '#4a4744'): THREE.BufferGeometry {
  return cached(`chain:${n}|${color}`, () => {
    const m = new Mesh(), C = rgb(color);
    for (let i = 0; i < n; i++) {
      const y = -0.03 - i * 0.049, q = i % 2;
      const pts: V3[] = Array.from({ length: 11 }, (_, a) => { const t = (a / 10) * TAU, lx = cos(t) * 0.017, ly = sin(t) * 0.031; return q ? [0, y + ly, lx] : [lx, y + ly, 0]; });
      m.tube(pts, 0.0065, 5, (t) => mul(C, 0.8 + 0.35 * sin(t * PI)));
    }
    return m.build();
  });
}

/** Grubenholz: entrindeter Rundstamm, Fuß bei y = 0; oben gerade abgesägt */
export function minePost(k: Kit, e: PartEnv, h: number, r: number, seed: number, tone: string): void {
  const b = (seed % 5) * 0.012 - 0.024;
  k.geo(poleGeo([[0, -0.08, 0], [b, h * 0.45, -b * 0.6], [0, h, 0]], r * 1.06, r * 0.94, seed % 9, tone, 10), e.W, 0, 0, 0, 1, 1, 1, KC);
}

// ───────────────────────────── Felle, Stoffe, Kokons ─────────────────────────────

/** Tierfell als Lager (Länge ≈ 1,5 längs X, Breite ≈ 1): Umriss mit Läufen und Schwanz, dickes Haar am Rand */
export function hideGeo(seed: number, color: string): THREE.BufferGeometry {
  return cached(`hide:${seed}|${color}`, () => {
    const m = new Mesh(), rnd = mulberry32(seed * 43 + 3), C = rgb(color), D = mul(C, 0.5), L = mixc(C, rgb('#d8c8a8'), 0.4), N = 72, ph = seed * 1.3;
    const R = (a: number): number => {
      const legs = [0.62, 2.52, 3.76, 5.66].reduce((s, q) => s + 0.36 * exp(-(((((a - q + 9.42) % TAU) - PI) / 0.17) ** 2)), 0);
      const tail = 0.34 * exp(-(((((a - PI + 9.42) % TAU) - PI) / 0.09) ** 2)), head = 0.2 * exp(-(((((a + 9.42) % TAU) - PI) / 0.26) ** 2));
      return 0.62 * (0.9 + 0.12 * cos(a * 2)) + legs + tail + head + 0.02 * sin(a * 9 + ph);
    };
    const hgt = (x: number, z: number): number => 0.035 + 0.018 * sin(x * 5 + ph) * sin(z * 6 - ph) + 0.03 * exp(-(((z + 0.1 * sin(x * 3)) / 0.09) ** 2)) * 0.4;
    const rings = [0, 0.3, 0.6, 0.85, 0.96, 1.02];
    m.grid(N, 5, true, (u, _v, i, j) => { const a = u * TAU, r = R(a) * rings[j] * (j > 3 ? 1 + (i % 2 ? 0.03 : -0.02) : 1), x = cos(a) * r, z = sin(a) * r * 0.86; return [x, j === 5 ? 0.004 : hgt(x, z) * (j === 4 ? 0.8 : 1), z]; },
      (u, v, p) => { const ridge = exp(-((p[2] / 0.12) ** 2)); return mixc(mixc(C, D, 0.65 * ridge), L, 0.6 * smooth(0.7, 1, v) + 0.1 * sin(u * 60)); }, false);
    // Haarbüschel am Rand und auf dem Rücken
    for (let i = 0; i < 130; i++) {
      const edge = i < 80, a = rnd() * TAU, q = edge ? 0.94 + rnd() * 0.08 : rnd() * 0.85, r = R(a) * q, x = cos(a) * r, z = sin(a) * r * 0.86, y = edge ? 0.02 : hgt(x, z) - 0.004;
      const da = edge ? a + (rnd() - 0.5) * 0.5 : PI + (rnd() - 0.5) * 0.9, len = 0.05 + rnd() * 0.05, w = 0.014, c = edge ? L : mixc(C, D, rnd());
      const ex = x + cos(da) * len, ez = z + sin(da) * len, ey = edge ? 0.004 : y + 0.022;
      m.tri([x - sin(da) * w, y, z + cos(da) * w], [ex, ey, ez], [x + sin(da) * w, y, z - cos(da) * w], c, mul(c, 1.2), c);
    }
    return m.build();
  });
}

/** Aufgerollte Decke (Länge len längs X, Radius r), Spirale an den Enden, zwei Schnüre; liegt auf y = 0 */
export function bedrollGeo(len: number, r: number, color: string): THREE.BufferGeometry {
  return cached(`bedroll:${len}|${r}|${color}`, () => {
    const m = new Mesh(), C = rgb(color), D = mul(C, 0.45), rope = rgb('#c0a470');
    const rad = (a: number, x: number): number => r * (1 + 0.035 * sin(a * 3 + x * 7) - 0.16 * (exp(-(((abs(x) - len * 0.27) / 0.02) ** 2))));
    m.grid(20, 14, true, (u, v) => { const a = u * TAU, x = (v - 0.5) * len, q = rad(a, x); return [x, r + sin(a) * q * 0.94, cos(a) * q]; }, (u) => mul(C, 0.82 + 0.2 * sin(u * TAU)), true);
    for (const s of [-1, 1]) {
      m.grid(20, 6, true, (u, v) => { const a = u * TAU, q = rad(a, len / 2) * (1 - v); return [s * (len / 2 + 0.012 * sin(v * 22 + a)), r + sin(a) * q * 0.94, cos(a) * q]; }, (u, v) => (sin(v * 22 + u * TAU) > 0 ? C : D), s > 0);
      const x = s * len * 0.27;
      m.tube(Array.from({ length: 15 }, (_, i) => { const a = (i / 14) * TAU, q = r * 0.93; return [x, r + sin(a) * q * 0.94, cos(a) * q] as V3; }), 0.009, 4, rope);
    }
    return m.build();
  });
}

/** Spinnenkokon (Länge ≈ 1,2 längs Y, Mitte im Ursprung): Körperform schimmert durch, umlaufende Fadenlagen, lose Fäden */
export function cocoonGeo(seed: number): THREE.BufferGeometry {
  return cached(`cocoon:${seed}`, () => {
    const m = new Mesh(), rnd = mulberry32(seed * 31 + 5), C = rgb('#efece4'), D = rgb('#a5a094'), ph = seed * 2;
    const prof = smoothProfile([[0.01, -0.6], [0.075, -0.56], [0.1, -0.47], [0.115, -0.36], [0.17, -0.12], [0.2, 0.1], [0.215, 0.24], [0.15, 0.36], [0.115, 0.42], [0.13, 0.5], [0.09, 0.6], [0.02, 0.66]], 3), n = prof.length - 1;
    m.grid(26, n, true, (u, _v, _i, j) => { const [r, y] = prof[j], a = u * TAU, wind = abs(sin(y * 34 + sin(a + ph) * 1.6 + a * 0.5)); const q = r * (1 + 0.09 * wind) * (1 + 0.1 * cos(a * 2)); return [sin(a) * q, y, cos(a) * q * 0.88]; },
      (u, _v, p) => { const wind = abs(sin(p[1] * 34 + sin(u * TAU + ph) * 1.6 + u * TAU * 0.5)); return mixc(D, C, 0.25 + 0.75 * wind ** 0.5); });
    // breite Bänder schräg herum und abstehende Fäden
    for (let b = 0; b < 5; b++) {
      const y0 = -0.42 + b * 0.2, tilt = (rnd() - 0.5) * 0.24, rAt = (y: number): number => { let q = 0; while (q + 1 < prof.length && prof[q + 1][1] < y) q++; return prof[q][0]; };
      m.tube(Array.from({ length: 17 }, (_, i) => { const a = (i / 16) * TAU, y = y0 + tilt * sin(a), q = rAt(y) * 1.1 + 0.004; return [sin(a) * q * (1 + 0.1 * cos(a * 2)), y, cos(a) * q * 0.9] as V3; }), 0.007, 4, mul(C, 1.08));
    }
    for (let i = 0; i < 12; i++) { const a = rnd() * TAU, y = -0.5 + rnd() * 1.0, r = 0.17; m.tube([[sin(a) * r, y, cos(a) * r], [sin(a) * (r + 0.08), y - 0.05, cos(a) * (r + 0.08)], [sin(a + 0.3) * (r + 0.12), y - 0.16 - rnd() * 0.1, cos(a + 0.3) * (r + 0.12)]], [0.004, 0.003, 0.0015], 3, C); }
    return m.build();
  });
}

/** Zerfetztes Goblinbanner (Breite 0,86, Länge ≈ 1,25), hängt von y = 0: Flicken, Nähte, aufgemaltes Reißzahnmaul */
export function goblinClothGeo(variant: number, seed: number): THREE.BufferGeometry {
  return cached(`goblincloth:${variant}|${seed}`, () => {
    const m = new Mesh(), rnd = mulberry32(seed * 17 + 1), base = variant ? rgb('#6b3a2a') : rgb('#5c4a38'), red = rgb('#a3271a'), bone = rgb('#dccfae'), dark = rgb('#2a1d15'), nu = 26, nv = 30, W = 0.86;
    const rag = Array.from({ length: nu + 1 }, (_, i) => 1.02 + 0.2 * rnd() + 0.13 * abs(sin(i * 1.1 + seed)) - (i % 5 === 2 ? 0.22 * rnd() : 0));
    const patch = [[-0.27, -0.2, 0.13, '#7a6444'], [0.26, -0.78, 0.12, '#4e4a3e'], [0.2, -0.16, 0.09, '#8a5a34']] as const;
    const col = (x: number, y: number): RGB => {
      let c = mul(base, 0.85 + 0.12 * sin(x * 90) * sin(y * 90) + 0.12 * sin(x * 7 + y * 4 + seed));
      for (const [px, py, s, pc] of patch) { const d = max(abs(x - px), abs(y - py)); if (d < s) c = d > s - 0.018 ? dark : mul(rgb(pc), 0.9 + 0.1 * sin(x * 70)); }
      // Maul: rote Fläche mit zwei Zahnreihen, darüber zwei Augen
      const mx = x / 0.27, my = (y + 0.62) / 0.15, inM = mx * mx + my * my + 0.35 * mx * mx * my < 1;
      if (inM) { c = red; const tooth = abs(((x * 14 + 40) % 1) - 0.5) * 2; if (my > 0.75 - 0.62 * (1 - tooth) && my > 0.05) c = bone; if (my < -0.75 + 0.62 * (1 - tooth) && my < -0.05) c = bone; if (mx * mx + my * my > 0.86) c = dark; }
      for (const q of [-1, 1]) { const ex = (x - q * 0.15) / 0.075, ey = (y + 0.38 - q * (x - q * 0.15) * -0.35) / 0.045; if (ex * ex + ey * ey < 1) c = abs(ex) < 0.28 ? dark : red; }
      if (y > -0.03) c = mul(c, 0.7);
      return c;
    };
    for (const s of [1, -1]) m.grid(nu, nv, false, (u, v, i) => { const L = rag[i], x = (u - 0.5) * W * (1 - 0.06 * v), y = -v * L; return [x, y, 0.035 * sin(u * 9 + v * 3 + seed) * (0.25 + v) + 0.05 * v * v + s * 0.002]; }, (_u, _v, p) => mul(col(p[0], p[1]), s > 0 ? 1 : 0.7), s > 0);
    return m.build();
  });
}

/** Horn, wächst aus dem Ursprung nach +X und biegt nach oben (Länge ≈ 0,26) */
export function hornGeo(): THREE.BufferGeometry {
  return cached('horn', () => tubeGeo([[0, 0, 0], [0.06, 0.005, 0], [0.12, 0.03, 0.01], [0.155, 0.09, 0.02], [0.15, 0.16, 0.03]], [0.026, 0.024, 0.018, 0.011, 0.002], 8, '#a8946c', 2));
}

/** Feder: Länge len nach +Y, leicht gebogen */
export function featherGeo(len: number, color: string, tip: string): THREE.BufferGeometry {
  return cached(`feather:${len}|${color}|${tip}`, () => {
    const m = new Mesh(), C = rgb(color), T = rgb(tip), n = 9;
    for (const s of [1, -1]) m.grid(2, n, false, (u, v) => { const w = 0.11 * len * sqrt(max(0, sin(PI * min(1, 0.1 + v * 0.9)))) * (1 - 0.15 * (floor(v * 11) % 3 === 0 ? 1 : 0)); return [(u - 0.5) * 2 * w, v * len, 0.18 * len * v * v + (u === 0.5 ? 0.004 * s : 0) - 0.02 * abs(u - 0.5)]; }, (u, v) => mixc(u === 0.5 ? mul(T, 1.1) : C, T, smooth(0.68, 0.8, v)), s < 0);
    return m.build();
  });
}

// ───────────────────────────── Gebein ─────────────────────────────

/** Brustkorb mit Wirbelsäule: liegt auf dem Rücken entlang Z (Länge 0,52), Rippen wölben sich nach oben (Höhe ≈ 0,2) */
export function ribCageGeo(): THREE.BufferGeometry {
  return cached('ribcage', () => {
    const m = new Mesh(), C = rgb('#d0c2a0');
    for (let i = 0; i < 13; i++) { const z = -0.26 + i * 0.042; m.grid(6, 3, true, (u, v) => { const a = u * TAU, r = 0.017 * (v === 0 || v === 1 ? 0.7 : 1); return [cos(a) * r, 0.02 + sin(a) * r, z + (v - 0.5) * 0.034]; }, (_u, v) => mul(C, v > 0.3 && v < 0.7 ? 1 : 0.65)); }
    for (let i = 0; i < 9; i++) for (const s of [-1, 1]) {
      const z = -0.22 + i * 0.045, w = 0.1 + 0.045 * sin(((i + 1) / 10) * PI), h = 0.17 + 0.03 * sin((i / 9) * PI), open = i > 6 ? 0.62 : 1;
      m.tube(Array.from({ length: 8 }, (_, q) => { const t = (q / 7) * PI * 0.93 * open; return [s * sin(t) * w, 0.02 + (1 - cos(t)) * h * 0.5, z + 0.05 * sin(t)] as V3; }), [0.008, 0.009, 0.009, 0.009, 0.008, 0.008, 0.007, 0.005], 5, (t) => mul(C, 0.78 + 0.26 * t));
    }
    // Brustbein
    m.grid(6, 5, true, (u, v) => { const a = u * TAU; return [cos(a) * 0.016, 0.2 + sin(a) * 0.006 - 0.02 * (2 * v - 1) ** 2, -0.17 + v * 0.24]; }, () => mul(C, 1.05));
    return m.build();
  });
}

/** Schädel an einem Punkt; `horns` für Goblintrophäen */
export function skullAt(k: Kit, e: PartEnv, x: number, y: number, z: number, ry: number, s = 1, horns = false, rx = 0): void {
  const q = k.at(x, y, z, ry, s, rx);
  q.geo(skullGeo(), e.VC, 0, 0, 0, 1, 1, 1, KC);
  if (horns) for (const sx of [-1, 1]) q.geo(hornGeo(), e.VC, sx * 0.06, 0.13, 0, 1, 1, 1, { ...KC, ry: sx > 0 ? 0 : PI });
}

/** Liegendes Skelett in Resten von Kleidung: Kopf bei −Z, Länge ≈ 1,6 */
export function skeletonAt(k: Kit, e: PartEnv, rnd: () => number, cloth: string): void {
  const B = e.VC, b = (l: number, x: number, y: number, z: number, ry: number, i: number): void => k.geo(boneGeo(l, i), B, x, y, z, 1, 1, 1, { ...KC, ry });
  skullAt(k, e, 0.02, 0.0, -0.6, 0.5, 1.02, false, -0.7);
  k.geo(ribCageGeo(), B, 0, 0.0, -0.22, 1, 1, 1, KC);
  k.geo(tatterGeo(1, cloth), e.b2.fabricVC, 0, 0, -0.2, 1, 1, 1, KC);
  // Becken, Arme, Beine
  k.geo(pelvisGeo(), B, 0, 0.01, 0.12, 1, 1, 1, KC);
  b(0.31, 0.24, 0, -0.26, 1.25, 0); b(0.27, 0.36, 0, -0.0, 1.9, 1); b(0.31, -0.26, 0, -0.24, 1.8, 2); b(0.27, -0.24, 0, 0.05, 1.15, 3);
  b(0.44, 0.12, 0, 0.38, 1.42, 4); b(0.44, -0.13, 0, 0.36, 1.8, 5); b(0.4, 0.17, 0, 0.8, 1.52, 6); b(0.4, -0.2, 0, 0.76, 1.62, 7);
  k.geo(tatterGeo(2, shade(cloth, 0.72)), e.b2.fabricVC, 0, 0.0, 0.42, 1, 1, 1, KC);
  // Stiefel, Fingerknochen
  for (const [x, z, ry] of [[0.19, 1.04, 0.3], [-0.24, 1.0, -0.5]] as const) k.geo(bootGeo(), e.VC, x, 0, z, 1, 1, 1, { ...KC, ry });
  for (let i = 0; i < 6; i++) k.withDetail('fine').geo(boneGeo(0.06, i % 3), B, (i % 2 ? 0.32 : -0.2) + (rnd() - 0.5) * 0.08, 0, 0.16 + (rnd() - 0.5) * 0.08, 1, 1, 1, { ...KC, ry: rnd() * 3 });
}

function pelvisGeo(): THREE.BufferGeometry {
  return cached('pelvis', () => { const m = new Mesh(), C = rgb('#cbbd9a'); for (const s of [-1, 1]) m.grid(10, 5, true, (u, v) => { const a = u * TAU, b = (v - 0.5) * PI; return [s * (0.055 + 0.012 * sin(a)) + cos(b) * cos(a) * 0.052, 0.045 + sin(b) * 0.012 + 0.03 * cos(a) * s * cos(b), cos(b) * sin(a) * 0.062]; }, (u, v) => mul(C, 0.75 + 0.3 * v + 0.05 * sin(u * 9)), true); return m.build(); });
}

/** vermoderter Stoffrest über dem Gebein: 1 = Wams, 2 = Hose; Löcher am Rand */
function tatterGeo(kind: 1 | 2, color: string): THREE.BufferGeometry {
  return cached(`tatter:${kind}|${color}`, () => {
    const m = new Mesh(), C = rgb(color), nu = 22, nv = 16, w = kind === 1 ? 0.42 : 0.4, l = kind === 1 ? 0.5 : 0.62;
    for (const s of [1, -1]) m.grid(nu, nv, false, (u, v) => {
      const x = (u - 0.5) * w * (1 + 0.12 * sin(v * 9)), z = (v - 0.5) * l + 0.03 * sin(u * 14), ax = abs(x);
      const body = kind === 1 ? 0.225 * sqrt(max(0, 1 - (ax / 0.165) ** 2)) * (0.75 + 0.25 * cos(z * 5)) : 0.07 * sqrt(max(0, 1 - ((ax - 0.13) / 0.075) ** 2));
      return [x, max(0.012, body + 0.008) + 0.012 * sin(u * 21 + v * 8) * sin(v * 17) + s * 0.002, z];
    }, (u, v) => mul(C, (s > 0 ? 1 : 0.6) * (0.72 + 0.3 * sin(u * 21 + v * 8) * sin(v * 17) + 0.25 * v * (1 - v))), s > 0);
    // Löcher: Dreiecke entfernen, wo der Stoff verrottet ist
    const keep: number[] = [];
    for (let i = 0; i < m.idx.length; i += 3) { const a = m.idx[i] * 3, x = m.pos[a], z = m.pos[a + 2]; const hole = sin(x * 31 + kind) * sin(z * 27 + 1.3) + 0.35 * sin(x * 83) * sin(z * 71); if (hole < (abs(x) > w * 0.38 || abs(z) > l * 0.4 ? 0.12 : 0.55)) keep.push(m.idx[i], m.idx[i + 1], m.idx[i + 2]); }
    m.idx = keep;
    return m.build();
  });
}

/** alter Lederstiefel, liegt auf der Seite, Spitze +Z */
export function bootGeo(): THREE.BufferGeometry {
  return cached('oldboot', () => {
    const m = new Mesh(), C = rgb('#4a3526'), S = rgb('#241a13');
    const at = (u: number, v: number): V3 => { const a = u * TAU, t = v; const cx = t < 0.55 ? 0 : 0, y = 0.05 + 0 * cx, z = t < 0.5 ? -0.2 + t * 0.42 : 0.01 + (t - 0.5) * 0.34; const r = (0.046 + 0.012 * sin(t * 5)) * sqrt(max(0, 1 - max(0, (t - 0.86) / 0.14) ** 2)); return [cos(a) * r * 1.0 + (t > 0.5 ? (t - 0.5) * 0.02 : 0), y + sin(a) * r * 0.9, z]; };
    m.grid(12, 14, true, at, (u, v) => (u > 0.4 && u < 0.6 && v > 0.45 ? S : mul(C, 0.8 + 0.3 * sin(u * TAU) + 0.12 * sin(v * 40))), true);
    return m.build();
  });
}

// ───────────────────────────── Schätze ─────────────────────────────

/** Münzhaufen (Radius ≈ 0,72, Höhe h): Hügel aus dachziegelartig liegenden Münzen */
export function coinHeapGeo(h: number, color: string, seed: number): THREE.BufferGeometry {
  return cached(`coins:${h}|${color}|${seed}`, () => {
    const m = new Mesh(), rnd = mulberry32(seed * 53 + 7), C = rgb(color), H = (r: number): number => h * max(0, 1 - (r / 0.74) ** 2) ** 1.2;
    m.grid(26, 6, true, (u, v) => { const a = u * TAU, r = 0.78 * v; return [cos(a) * r, H(r) * 0.94 - 0.01, sin(a) * r]; }, (u, v) => mul(C, 0.42 + 0.2 * sin(u * 40) * sin(v * 30)), true);
    const n = 250;
    for (let i = 0; i < n; i++) {
      const t = i / n, r = 0.8 * sqrt(t) * (0.96 + rnd() * 0.12), a = i * 2.39996, x = cos(a) * r, z = sin(a) * r, y = H(r) + 0.004 + rnd() * 0.008, cr = 0.032 + rnd() * 0.01;
      const slope = -h * 2.4 * (r / 0.55) * max(0, 1 - (r / 0.74) ** 2) ** 0.2, tl = 0.3 * (rnd() - 0.5), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-slope * cos(a) * 0.55 + tl, 1, -slope * sin(a) * 0.55 + 0.3 * (rnd() - 0.5)).normalize());
      const V = new THREE.Vector3(), P = (rr: number, b: number, yy: number): V3 => { V.set(cos(b) * rr, yy, sin(b) * rr).applyQuaternion(q); return [x + V.x, y + V.y, z + V.z]; };
      const c = mul(C, 0.85 + rnd() * 0.4), seg = 8;
      m.grid(seg, 2, true, (u, _v, _i, j) => P([cr, cr, cr * 0.82][j], u * TAU, [0, 0.007, 0.008][j]), (_u, v) => mul(c, v > 0.8 ? 1.08 : 0.8), true);
      const mid = m.vert(P(0, 0, 0.0055), mul(c, 0.86)), ring = Array.from({ length: seg }, (_, s) => m.vert(P(cr * 0.82, (s / seg) * TAU, 0.006), mul(c, 0.92)));
      for (let s = 0; s < seg; s++) m.face(mid, ring[(s + 1) % seg], ring[s]);
    }
    return m.build();
  });
}

/** Kelch mit Knauf und Edelsteinen (Höhe 0,2) */
export function chaliceGeo(color: string): THREE.BufferGeometry {
  return cached(`chalice:${color}`, () => {
    const g = new Mesh(), C = rgb(color), prof = smoothProfile([[0.001, 0], [0.058, 0], [0.058, 0], [0.052, 0.012], [0.016, 0.03], [0.012, 0.055], [0.022, 0.068], [0.012, 0.082], [0.018, 0.098], [0.052, 0.125], [0.062, 0.165], [0.06, 0.2], [0.06, 0.2], [0.053, 0.2], [0.053, 0.165], [0.001, 0.12]], 2), n = prof.length - 1;
    g.grid(20, n, true, (u, _v, _i, j) => { const [r, y] = prof[j]; const a = u * TAU, fl = y > 0.1 && y < 0.15 ? 1 - 0.05 * abs(sin(a * 5)) : 1; return [sin(a) * r * fl, y, cos(a) * r * fl]; }, (_u, v) => mul(C, v > 0.8 ? 0.5 : 0.9 + 0.15 * sin(v * 20)));
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU, r = rgb(i % 2 ? '#a01c2a' : '#1f58a0'); g.grid(6, 3, true, (u, v) => { const b = (v - 0.5) * PI, q = u * TAU; return [sin(a) * 0.061 + cos(b) * cos(q) * 0.008, 0.172 + sin(b) * 0.009, cos(a) * 0.061 + cos(b) * sin(q) * 0.008]; }, () => r, true); }
    return g.build();
  });
}

/** Zackenkrone (Radius 0,085) mit Steinen */
export function crownGeo(color: string): THREE.BufferGeometry {
  return cached(`crown:${color}`, () => {
    const m = new Mesh(), C = rgb(color), n = 40, top = (u: number): number => 0.045 + 0.05 * (1 - abs(((u * 8) % 1) * 2 - 1)) ** 1.4;
    for (const s of [1, -1]) m.grid(n, 4, true, (u, v) => { const a = u * TAU, r = 0.085 + 0.008 * v + s * 0.003 + (v < 0.3 ? 0.003 * s : 0); return [sin(a) * r, v * top(u), cos(a) * r]; }, (_u, v) => mul(C, s > 0 ? (v < 0.3 ? 1.12 : 0.95) : 0.6), s < 0);
    for (let i = 0; i < 8; i++) { const a = ((i + 0.5) / 8) * TAU, c = rgb(['#a01c2a', '#1f58a0', '#1e7a4a'][i % 3]), up = i % 2 ? 0.022 : 0.03; m.grid(6, 3, true, (u, v) => { const b = (v - 0.5) * PI, q = u * TAU, w = cos(b) * 0.01; return [sin(a) * (0.09 + cos(q) * w) + cos(a) * sin(q) * w, up + sin(b) * 0.011, cos(a) * (0.09 + cos(q) * w) - sin(a) * sin(q) * w]; }, () => c, true); }
    return m.build();
  });
}

/** Geschliffener Edelstein (Radius 1): Tafel, Krone, spitzer Unterkörper – flach schattiert */
export function gemGeo(color: string): THREE.BufferGeometry {
  return cached(`gem:${color}`, () => {
    const m = new Mesh(), C = rgb(color), P = (i: number, r: number, y: number, o = 0): V3 => { const a = ((i + o) / 8) * TAU; return [cos(a) * r, y, sin(a) * r]; };
    for (let i = 0; i < 8; i++) {
      const c = (f: number): RGB => mul(C, f + 0.25 * sin(i * 2.4));
      m.tri([0, 0.42, 0], P(i + 1, 0.6, 0.42), P(i, 0.6, 0.42), c(1.5));
      m.tri(P(i, 0.6, 0.42), P(i + 1, 0.6, 0.42), P(i, 1, 0.1, 0.5), c(1.2));
      m.tri(P(i + 1, 0.6, 0.42), P(i + 1, 1, 0.1, 0.5), P(i, 1, 0.1, 0.5), c(0.9));
      m.tri(P(i, 1, 0.1, 0.5), P(i + 1, 1, 0.1, 0.5), [0, -0.75, 0], c(0.65));
    }
    return m.build();
  });
}

// ───────────────────────────── Zwergenkammer ─────────────────────────────

/** Rumpf eines Wächters: Plattenrock, Gürtel, Brustharnisch, Schulterplatten (Höhe 0…1,24) */
function guardianBodyGeo(tone: string): THREE.BufferGeometry {
  return cached(`guardian:${tone}`, () => {
    const m = new Mesh(), C = rgb(tone);
    // Rock mit Schuppen und Falten
    const skirt = [[0.36, 0.12], [0.355, 0.2], [0.33, 0.36], [0.315, 0.5], [0.3, 0.56]];
    m.grid(56, 14, true, (u, v) => { const q = v * 4, i = min(3, floor(q)), t = q - i, r = skirt[i][0] + (skirt[i + 1][0] - skirt[i][0]) * t, y = 0.12 + v * 0.44, a = u * TAU, row = floor(v * 9), sc = ((v * 9) % 1), lip = 0.014 * (1 - sc) + 0.008 * abs(sin(a * 14 + (row % 2) * PI / 2)); return [sin(a) * (r + lip) * 1.08, y, cos(a) * (r + lip) * 0.86]; }, (u, v) => mul(C, 0.66 + 0.36 * ((v * 9) % 1) - 0.12 * (abs(sin(u * TAU * 14 + (floor(v * 9) % 2) * PI / 2)) < 0.2 ? 1 : 0)));
    // Gürtel, Brustplatte
    const torso = smoothProfile([[0.315, 0.55], [0.33, 0.57], [0.33, 0.57], [0.335, 0.62], [0.325, 0.65], [0.325, 0.65], [0.31, 0.68], [0.35, 0.84], [0.375, 0.98], [0.35, 1.1], [0.25, 1.18], [0.14, 1.23], [0.13, 1.26]], 2);
    m.grid(40, torso.length - 1, true, (u, _v, _i, j) => { const [r, y] = torso[j], a = u * TAU, keel = y > 0.7 && y < 1.1 ? 0.025 * exp(-((sin(a) / 0.09) ** 2)) * (cos(a) > 0 ? 1 : 0) : 0; return [sin(a) * r * 1.12, y, cos(a) * (r * 0.8 + keel)]; }, (u, _v, p) => mul(C, p[1] < 0.655 ? 0.72 : 0.9 + 0.1 * cos(u * TAU)));
    // Stiefel
    for (const s of [-1, 1]) m.grid(14, 7, true, (u, v) => { const a = u * TAU, t = v, r = 0.105 * (1 - 0.1 * t), toe = t < 0.55 ? 0.11 * smooth(0.55, 0.1, t) * max(0, cos(a)) : 0; return [s * 0.16 + sin(a) * r, t * 0.2, 0.05 + cos(a) * (r + toe)]; }, (_u, v) => mul(C, 0.7 + 0.2 * v));
    // Schulterplatten: drei überlappende Lamellen
    for (const s of [-1, 1]) for (let l = 0; l < 3; l++) m.grid(16, 6, true, (u, v) => { const a = u * TAU, b = v * PI * 0.55, r = 0.155 - l * 0.012; return [s * (0.4 + l * 0.022) + sin(b) * cos(a) * r, 1.075 - l * 0.075 + cos(b) * r * 0.62, sin(b) * sin(a) * r * 1.1]; }, (_u, v) => mul(C, v > 0.9 ? 0.6 : 0.95 - l * 0.05), true);
    // Umhang im Rücken
    m.grid(18, 10, false, (u, v) => { const a = PI + (u - 0.5) * 2.3, r = 0.3 + 0.16 * v + 0.022 * sin(u * 26) * (0.3 + v); return [sin(a) * r * 1.15, 1.16 - v * 1.1, cos(a) * r * 0.95]; }, (u, _v) => mul(C, 0.82 + 0.16 * sin(u * 26)));
    // Arme: Ellbogen nach außen, Hände übereinander auf dem Hammerstiel
    for (const s of [-1, 1]) {
      m.tube([[s * 0.42, 1.02, 0], [s * 0.5, 0.86, 0.06], [s * 0.47, 0.74, 0.17], [s * 0.3, 0.78, 0.3], [s * 0.07, 0.83 + (s > 0 ? 0.075 : 0), 0.37]], [0.095, 0.092, 0.085, 0.078, 0.06], 12, mul(C, 0.92));
      m.tube([[s * 0.4, 0.75, 0.24], [s * 0.3, 0.78, 0.3], [s * 0.18, 0.805 + (s > 0 ? 0.03 : 0), 0.345]], [0.098, 0.092, 0.08], 12, mul(C, 1.05));
      const hy = 0.83 + (s > 0 ? 0.075 : 0);
      for (let f = 0; f < 4; f++) m.tube(Array.from({ length: 7 }, (_, i) => { const a = -0.6 + (i / 6) * 3.9; return [s * -cos(a) * 0.052, hy - 0.03 + f * 0.02, 0.4 + sin(a) * 0.052] as V3; }), 0.0125, 6, mul(C, 1.02));
    }
    return m.build();
  });
}

/** Steinerner Zwergenwächter auf rundem Sockelstein: Rüstung, Flechtbart, Helm, beide Hände auf dem Kriegshammer (Höhe ≈ 1,95) */
export function dwarfGuardian(k: Kit, e: PartEnv, tone: string, broken: boolean): void {
  const S = e.b2.rockVC, C = rgb(tone);
  k.geo(guardianBodyGeo(tone), S, 0, 0, 0, 1, 1, 1, { ...KC, uvScale: 1.1 });
  const head = stoneHead({ race: 'dwarf', bodyType: 'm', hairStyle: 'long', beardStyle: 'braided' } as never, tone);
  const s = 0.44 / head.h * 1.12;
  if (!broken) {
    k.geo(head.geo, S, 0, 1.17 - head.y * s, 0.02, s, s, s, { ...KC, uvScale: 1.1 });
    k.geo(cached(`dwarfhelm:${tone}`, () => {
      const m = new Mesh();
      const p = smoothProfile([[0.168, 0], [0.182, 0.005], [0.182, 0.035], [0.182, 0.035], [0.168, 0.04], [0.16, 0.1], [0.12, 0.175], [0.05, 0.215], [0.001, 0.225]], 2);
      m.grid(32, p.length - 1, true, (u, _v, _i, j) => { const [r, y] = p[j], a = u * TAU, rib = 1 + 0.05 * (abs(sin(a * 2)) < 0.12 ? 1 : 0) * smooth(0.04, 0.06, y); return [sin(a) * r * rib, y, cos(a) * r * rib * 1.12]; }, (u, _v, q) => mul(C, q[1] < 0.036 ? 0.78 : abs(sin(u * TAU * 2)) < 0.12 ? 1.1 : 0.9));
      m.grid(4, 4, false, (u, v) => [(u - 0.5) * 0.04, 0.01 - v * 0.1, 0.2 + 0.012 * (1 - abs(2 * u - 1)) - 0.012 * v], () => mul(C, 1.05), true);
      return m.build();
    }), S, 0, 1.17 + 0.44 * 0.78, 0.0, 1, 1, 1, { ...KC, uvScale: 1.1 });
  } else k.geo(turnedGeo([[0.13, 1.22], [0.12, 1.27], [0.07, 1.285], [0, 1.27]], 12, shade(tone, 1.1), 1), S, 0, 0, 0, 1, 1, 1, KC);
  // Kriegshammer: Kopf auf dem Sockel, Stiel senkrecht vor dem Leib
  k.cylB(S, 0.034, broken ? 0.62 : 0.86, 0, 0.12, 0.4, { seg: 10, color: shade(tone, 0.85) });
  k.geo(blockGeo(0.44, 0.24, 0.22, 3, tone, 0.2, 0, 2), S, 0, 0.13, 0.4, 1, 1, 1, KC);
  for (const sx of [-1, 1]) k.geo(blockGeo(0.05, 0.28, 0.26, 1, shade(tone, 1.08), 0.2, 0, 1), S, sx * 0.2, 0.13, 0.4, 1, 1, 1, KC);
  if (!broken) k.sphere(S, 0.045, 0.045, 0.045, 0, 1.0, 0.4, { color: shade(tone, 1.05) });
}

/** Eckrune der Zwerge (Ebene XY, Höhe 1): kantige Striche, je Nummer ein anderes Zeichen */
export function runeStrokes(k: Kit, mat: THREE.Material, i: number, x: number, y: number, z: number, h: number, color: string): void {
  const R: [number, number, number, number][][] = [
    [[0, 0, 0, 1], [0, 1, 0.4, 0.7], [0, 0.62, 0.4, 0.32]], [[0, 0, 0, 1], [0.4, 0, 0.4, 1], [0, 0.65, 0.4, 0.35]], [[0.2, 0, 0.2, 1], [0.2, 1, 0, 0.7], [0.2, 1, 0.4, 0.7]],
    [[0, 0, 0, 1], [0, 1, 0.38, 0.78], [0.38, 0.78, 0, 0.52], [0, 0.52, 0.4, 0]], [[0, 0, 0.4, 1], [0.4, 0, 0, 1]], [[0.05, 0, 0.05, 1], [0.05, 0.9, 0.38, 0.62], [0.05, 0.6, 0.38, 0.32]],
    [[0, 0.5, 0.2, 1], [0.2, 1, 0.4, 0.5], [0.4, 0.5, 0.2, 0], [0.2, 0, 0, 0.5]], [[0, 0, 0, 1], [0, 0, 0.4, 0.3], [0, 1, 0.4, 0.7]],
  ];
  for (const [ax, ay, bx, by] of R[i % R.length]) k.rod(mat, x + (ax - 0.2) * h, y + ay * h, z, x + (bx - 0.2) * h, y + by * h, z, h * 0.09, { d: 0.006, color, cast: false, sharp: true });
}

/** gekrümmter, gespaltener Pfahl mit angebrannter Spitze (Goblinarbeit) */
export function crudeStakeGeo(h: number, r: number, seed: number, tone: string): THREE.BufferGeometry {
  return cached(`stake:${h.toFixed(1)}|${r.toFixed(3)}|${seed}|${tone}`, () => {
    const m = new Mesh(), C = rgb(tone), W = rgb('#b8935f'), K = rgb('#2c2018'), rnd = mulberry32(seed * 91 + 3), ph = seed * 1.7, bend = (rnd() - 0.5) * 0.09, tip = 0.34, ys = [-0.35, 0, h * 0.25, h * 0.5, h * 0.75, h - tip, h - tip * 0.97, h - tip * 0.5, h];
    const cr = (y: number, a: number): number => r * (y > h - tip ? max(0.02, (h - y) / tip) : 1) * (1 + 0.06 * sin(a * 2 + ph) + 0.05 * sin(y * 7 + a)) * (y > h - tip ? 1 + 0.06 * (floor(a * 1.3) % 2) : 1);
    m.grid(9, ys.length - 1, true, (u, _v, _i, j) => { const y = ys[j], a = u * TAU, q = cr(y, a), b = bend * sin((max(0, y) / h) * PI); return [sin(a) * q + b, y, cos(a) * q]; }, (u, v) => { const y = ys[Math.round(v * (ys.length - 1))]; return y > h - tip * 0.98 ? mixc(W, K, smooth(h - tip * 0.6, h, y)) : mul(C, 0.78 + 0.22 * sin(u * TAU * 3 + ph) + 0.1 * smooth(0, 0.5, y)); });
    return m.build();
  });
}

/** Seilumwicklung (n Lagen) um einen Pfosten vom Radius r, Mitte im Ursprung */
export function lashingGeo(r: number, n: number, color = '#a88c5c'): THREE.BufferGeometry {
  return cached(`lash:${r.toFixed(3)}|${n}|${color}`, () => { const N = n * 10; return tubeGeo(Array.from({ length: N + 1 }, (_, i) => { const a = (i / 10) * TAU; return [sin(a) * (r + 0.008), ((i / N) - 0.5) * n * 0.02, cos(a) * (r + 0.008)] as V3; }), 0.0095, 4, color, 1); });
}

export const seedOf = (s: string): number => floor(rngFor(s)() * 1000);

/** Lumpen am Boden (≈ 0,4 × 0,3): zerknülltes Tuch mit ausgefranstem Rand, liegt auf y = 0 */
export function ragGeo(seed: number, color: string): THREE.BufferGeometry {
  return cached(`rag:${seed}|${color}`, () => {
    const m = new Mesh(), C = rgb(color), ph = seed * 2.1, N = 26;
    m.grid(N, 6, true, (u, v) => { const a = u * TAU, r = v * (0.18 + 0.03 * sin(a * 3 + ph) + 0.012 * sin(a * 11)), x = cos(a) * r * 1.25, z = sin(a) * r; return [x, max(0.003, 0.03 + 0.026 * sin(x * 26 + ph + z * 12) + 0.012 * sin(z * 48 - x * 20)) * (1 - 0.85 * v * v), z]; }, (u, v, p) => mul(C, 0.62 + 8 * p[1] + 0.08 * sin(u * 70) - 0.1 * v), true);
    return m.build();
  });
}

/** Pfütze (Radius ≈ 0,8): unregelmäßiger Umriss, flach auf y = 0 */
export function puddleGeo(seed: number): THREE.BufferGeometry {
  return cached(`puddle:${seed}`, () => {
    const m = new Mesh(), ph = seed * 1.7, W = rgb('#ffffff');
    m.grid(36, 2, true, (u, v) => { const a = u * TAU, r = v * (0.6 + 0.13 * sin(a * 2 + ph) + 0.09 * sin(a * 3 - ph) + 0.035 * sin(a * 7 + ph)); return [cos(a) * r * 1.2, 0, sin(a) * r]; }, () => W, true);
    return m.build();
  });
}
