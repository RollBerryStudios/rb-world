import * as THREE from 'three';
import { Kit, rngFor, shade } from './b2_kit';
import type { PartEnv } from './dnd_parts';
import { cached, Mesh, mixc, mul, rgb, smooth, turnedGeo, type RGB, type V3 } from './goods';
import { leafCapital, put } from './furniture_parts';
import { charLogGeo, moundGeo } from './outdoor_parts';
import { blockGeo, cragGeo, drumGeo, slabGeo } from './rock_parts';
import { fernGeo } from './wild_parts';

/**
 * Alte Warte (Version 3.2): Mauerwerk aus einzeln gesetzten Quadern mit ausgebrochener Krone, Bogen aus Keilsteinen,
 * kannelierte Säulentrommeln, Steinplatten, Schutt. Maße in Metern, Farben eingebacken; Kollisionen bleiben in ruin.ts.
 */

const { abs, cos, floor, max, min, PI, sin } = Math;
const TAU = PI * 2;
const KC = { keepColors: true } as const;

export const RUIN_TONES = ['#d3cebf', '#c1bcae', '#dcd5c4', '#b5b1a7', '#cbc3b2'];

/** Ansichtsfläche eines Quaders: 1 × 1 in XY, Schauseite +Z, Tiefe ≈ 1 (skalieren); gebrochene Kanten, einzelne Ecke abgeschlagen */
export function ashlarFaceGeo(seed: number, tone: string): THREE.BufferGeometry {
  return cached(`ashlarface:${seed}|${tone}`, () => {
    const m = new Mesh(), C = rgb(tone), moss = rgb('#6f8048'), ph = seed * 1.71, cx = seed % 3 === 0 ? (seed % 2 ? 0 : 3) : -1, cy = seed % 4 < 2 ? 3 : 0;
    const X = [0, 0.055, 0.945, 1], Y = [0, 0.1, 0.9, 1];
    m.grid(3, 3, false, (_u, _v, i, j) => {
      const rim = i === 0 || i === 3 || j === 0 || j === 3, corner = i === cx && j === cy;
      const x = X[i] - 0.5 + (corner ? (i ? -0.07 : 0.07) : 0) + 0.012 * sin(ph + j * 2 + i), y = Y[j] - 0.5 + (corner ? (j ? -0.16 : 0.16) : 0) + 0.02 * sin(ph * 2 + i * 3);
      return [x, y, rim ? 0 : 0.85 + 0.2 * sin(ph + i * 2 + j * 3)];
    }, (u, v) => { const i = Math.round(u * 3), j = Math.round(v * 3), rim = i === 0 || i === 3 || j === 0 || j === 3; return mixc(mul(C, rim ? 0.5 : 0.93 + 0.08 * v + 0.05 * sin(ph + i + j * 2)), moss, rim ? 0.22 : seed % 5 === 0 ? 0.22 : 0.05); });
    return m.build();
  });
}

export interface WallHole { s: number; w: number; y0: number; y1: number }
export interface WallRun {
  /** Länge entlang der Mittelachse, Dicke, unterste Lage */
  L: number;
  th: number;
  y0: number;
  seed: string;
  /** Lage der Mittelachse; +Z des Rahmens = Außenseite; kOut/kIn strecken die Steine einer gekrümmten Mauer */
  at(s: number): { x: number; z: number; ry: number };
  kOut?: number;
  kIn?: number;
  top(s: number): number;
  ground(s: number): number;
  holes?: WallHole[];
}

const COURSE = 0.31;
const LEN = [0.48, 0.6, 0.72, 0.84];

/** Oberkante der höchsten Lage unter `top` – darunter bleibt der glatte Mauerkern verborgen */
export const courseTop = (y0: number, top: number): number => y0 + floor((top - y0) / COURSE + 0.45) * COURSE;

/** Mauer aus Lagen: innen verblendete Quader, an Krone, Enden und Öffnungen ganze Blöcke */
export function blockWall(k: Kit, e: PartEnv, w: WallRun): void {
  const S = e.b2.rockVC, rnd = rngFor(w.seed), kO = w.kOut ?? 1, kI = w.kIn ?? 1, bd = w.th / 2 - 0.015;
  let yMax = -Infinity;
  for (let s = 0; s <= w.L; s += 0.35) yMax = max(yMax, w.top(s));
  let below: [number, number][] = [];
  for (let c = 0; c < 60; c++) {
    const y = w.y0 + c * COURSE, here: [number, number][] = [];
    // Öffnungen tragen die Lage darüber (Bogenkopf)
    for (const h of w.holes ?? []) if (y < h.y1 + COURSE * 0.5 && y > h.y1 - COURSE * 1.5) below.push([h.s - h.w / 2, h.s + h.w / 2]);
    if (y > yMax) break;
    // Lage an Öffnungen unterbrechen
    let spans: [number, number][] = [[0, w.L]];
    for (const h of w.holes ?? []) if (y + COURSE * 0.5 > h.y0 && y + COURSE * 0.5 < h.y1) spans = spans.flatMap(([a, b]): [number, number][] => { const p = h.s - h.w / 2, q = h.s + h.w / 2; return q <= a || p >= b ? [[a, b]] : ([[a, p], [q, b]] as [number, number][]).filter(([m, n]) => n - m > 0.06); });
    for (const [a, b] of spans) {
      let s = a, first = true;
      while (s < b - 0.03) {
        let l = LEN[floor(rnd() * 4)] * (first && c % 2 ? 0.6 : 1);
        if (b - (s + l) < 0.28) l = b - s;
        const mid = s + l / 2, edge = first || s + l > b - 0.03, t = min(w.top(mid), w.top(s + 0.05) + 0.12, w.top(s + l - 0.05) + 0.12);
        s += l;
        first = false;
        if (y + COURSE < w.ground(mid) - 0.06) { here.push([mid - l / 2, mid + l / 2]); continue; }
        if (y + COURSE * 0.55 > t) continue;
        // nur auf tragender Lage: sonst schwebten Einzelsteine über der Krone
        if (c > 0 && below.reduce((q, [m, n]) => q + max(0, min(n, mid + l / 2) - max(m, mid - l / 2)), 0) < l * 0.62) continue;
        here.push([mid - l / 2, mid + l / 2]);
        const open = y + COURSE * 1.55 > t, crown = open || y + COURSE * 1.55 > min(w.top(max(0, mid - l / 2 - 0.4)), w.top(min(w.L, mid + l / 2 + 0.4))), p = w.at(mid), q = k.at(p.x, y + COURSE / 2, p.z, p.ry), tone = RUIN_TONES[floor(rnd() * 5)];
        if (crown || edge) {
          // ganze Blöcke, an der Krone verwittert, bemoost, gelegentlich ausgebrochen
          for (const z of [1, -1]) {
            if (open && !edge && rnd() < 0.14) continue;
            const f = z > 0 ? kO : kI, sd = floor(rnd() * 5), n = l > 0.66 ? 0.76 : l > 0.5 ? 0.6 : 0.4;
            q.geo(blockGeo(n, COURSE, bd, sd, tone, crown ? 0.9 : 0.5, open ? 0.95 : 0, 1), S, (rnd() - 0.5) * (crown ? 0.03 : 0), crown ? (rnd() - 0.5) * 0.02 : 0, (z * w.th) / 4 + (crown ? (rnd() - 0.5) * 0.03 : 0), ((l - 0.008) * f) / n, crown ? 0.9 + rnd() * 0.16 : 0.985, 1, { ...KC, ry: crown ? (rnd() - 0.5) * 0.07 : 0, rz: crown ? (rnd() - 0.5) * 0.035 : 0, detail: 'core' });
          }
          if (open && rnd() < 0.2) q.geo(moundGeo(0.3, 0.26, 0.07, 1, 51 + floor(rnd() * 3)), e.VC, 0, COURSE * 0.42, (rnd() - 0.5) * 0.4, 1, 1, 1, { ...KC, cast: false, detail: 'detail' });
          continue;
        }
        const f = (z: number, kk: number): void => { q.geo(ashlarFaceGeo(floor(rnd() * 12), tone), S, 0, 0, z * (w.th / 2 - 0.055), (l - 0.004) * kk, COURSE - 0.004, 0.042 + rnd() * 0.03, { ...KC, ry: z > 0 ? 0 : PI }); };
        f(1, kO); f(-1, kI);
      }
    }
    below = here;
  }
}

/** Keilstein: Kreisausschnitt der Weite da (rad), innen ri, außen ro, Tiefe d; Mitte des Ausschnitts zeigt nach +Y, Kreismitte im Ursprung */
export function wedgeGeo(ri: number, ro: number, da: number, d: number, seed: number, tone: string): THREE.BufferGeometry {
  return cached(`wedge:${ri.toFixed(2)}|${ro.toFixed(2)}|${da.toFixed(3)}|${d}|${seed}|${tone}`, () => {
    const m = new Mesh(), C = rgb(tone), ph = seed * 1.9, b = 0.022;
    // Achteck-Querschnitt (Radius/Tiefe) mit gebrochenen Kanten, entlang des Winkels geführt
    const sec: [number, number][] = [[ri + b, d / 2], [ro - b, d / 2], [ro, d / 2 - b], [ro, -d / 2 + b], [ro - b, -d / 2], [ri + b, -d / 2], [ri, -d / 2 + b], [ri, d / 2 - b]];
    const as = [-1, -0.94, 0, 0.94, 1], P = (i: number, j: number): V3 => { const [r, z] = sec[i % 8], t = as[j], a = (t * da) / 2, q = abs(t) === 1 ? 1 - b / (ro - ri) : 1, rm = (ri + ro) / 2, rr = rm + (r - rm) * q + 0.008 * sin(ph + i * 2 + j); return [sin(a) * rr, cos(a) * rr, z * q]; };
    m.grid(8, 4, true, (_u, _v, i, j) => P(i, j), (u, v) => mul(C, (v < 0.1 || v > 0.9 ? 0.6 : 0.95) + 0.07 * sin(ph + u * 9)), true);
    for (const j of [0, 4]) { const c = P(0, j), o = P(4, j), z: V3 = [(c[0] + o[0]) / 2, (c[1] + o[1]) / 2, 0], K = mul(C, 0.86); for (let i = 0; i < 8; i++) { const A = P(i, j), B = P(i + 1, j); if (j) m.tri(z, B, A, K, K, K); else m.tri(z, A, B, K, K, K); } }
    return m.build();
  });
}

/** Spitzbogenkopf eines Fensters: Quader w × h × d mit ausgeschnittenem Bogen, Unterkante y = 0 */
export function lancetHeadGeo(w: number, h: number, d: number): THREE.BufferGeometry {
  return cached(`lancethead:${w.toFixed(2)}|${h}|${d}`, () => {
    const s = new THREE.Shape(), r = w / 2;
    s.moveTo(-r - 0.02, 0); s.lineTo(-r + 0.045, 0); s.quadraticCurveTo(-r + 0.06, h * 0.55, 0, h * 0.8); s.quadraticCurveTo(r - 0.06, h * 0.55, r - 0.045, 0); s.lineTo(r + 0.02, 0); s.lineTo(r + 0.02, h); s.lineTo(-r - 0.02, h);
    const g = new THREE.ExtrudeGeometry(s, { depth: d - 0.03, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.015, bevelOffset: -0.012, bevelSegments: 1, curveSegments: 7 });
    g.translate(0, 0, -d / 2 + 0.015);
    return g;
  });
}

/** Fenster- oder Schartenöffnung mit Gewände, Kopf und Sohlbank; Rahmen: +Z außen, Mitte der Öffnung x = 0 */
export function windowDressing(k: Kit, e: PartEnv, h: WallHole, th: number, sill: boolean): void {
  const S = e.b2.rockVC, tone = '#d8d1c0';
  k.geo(lancetHeadGeo(h.w, sill ? 0.42 : 0.16, th + 0.03), S, 0, h.y1 - (sill ? 0.42 : 0.16), 0, 1, 1, 1, { color: tone });
  if (sill) { k.geo(blockGeo(h.w + 0.24, 0.13, th + 0.14, 2, tone, 0.6, 0.3, 1), S, 0, h.y0 + 0.02, 0, 1, 1, 1, KC); }
}

/** Säule: Plinthe, Wulst, kannelierte Trommeln, Kapitell mit Deckplatte; `v` 0 = ganz, 1 = abgebrochen, 2 = Stumpf */
export function ruinColumn(k: Kit, e: PartEnv, v: number, sc: number, shaftH: number, lean: number, rnd: () => number): void {
  const S = e.b2.rockVC, c = '#ded8c9', cr = 0.36 * sc;
  k.geo(blockGeo(1.0 * sc, 0.26, 1.0 * sc, 3, shade(c, 0.88), 0.8, 0.35, 2), S, 0, 0.09, 0, 1, 1, 1, { ...KC, ry: 0.12 });
  put(k, turnedGeo([[cr + 0.13, 0], [cr + 0.15, 0.03], [cr + 0.15, 0.065], [cr + 0.09, 0.1], [cr + 0.05, 0.115], [cr + 0.055, 0.135], [cr + 0.09, 0.15], [cr + 0.09, 0.18], [cr + 0.02, 0.2]], 32, c), S, 0, 0.215, 0, {});
  let y = 0.4, i = 0;
  while (y < 0.4 + shaftH - 0.05) {
    const h = min(0.62, 0.4 + shaftH - y), r = (q: number): number => cr * (1 - (q / (3.4 * sc)) * 0.13), last = y + h >= 0.4 + shaftH - 0.05;
    k.geo(drumGeo(r(y - 0.4), r(y - 0.4 + h), h - 0.006, i % 4, shade(c, 0.93 + (i % 3) * 0.05), v !== 0 && last, last ? 0.9 : 0), S, y * lean + (rnd() - 0.5) * 0.012, y, (rnd() - 0.5) * 0.012, 1, 1, 1, { ...KC, ry: (i * TAU) / 12, rz: -lean });
    y += h;
    i++;
  }
  if (v === 0) {
    const kk = k.at((0.4 + shaftH) * lean, 0.4 + shaftH, 0, 0.1, 1, 0, -lean);
    leafCapital(kk, S, cr * 0.87, 0.34 * sc, 0, 0, 0, c);
    kk.geo(blockGeo(0.98 * sc, 0.16, 0.98 * sc, 1, shade(c, 0.96), 0.9, 1, 2), S, 0, 0.42 * sc, 0, 1, 1, 1, { ...KC, ry: 0.1 });
    kk.geo(moundGeo(0.34, 0.3, 0.08, 1, 54), e.VC, -0.12, 0.42 * sc + 0.07, 0.1, 1, 1, 1, KC);
  }
}

/** Schutthaufen: Erdkegel mit Bruchsteinen, Quaderresten, Farn (Radius ≈ 1,3 · sc, Höhe ≈ 0,5 · sc); `h` = Geländehöhe relativ zum Rahmen */
export function rubblePile(k: Kit, e: PartEnv, sc: number, rnd: () => number, h: (x: number, z: number) => number): void {
  const S = e.b2.rockVC;
  k.geo(moundGeo(1.2, 1.05, 0.38, 0.75, 61 + floor(rnd() * 3)), e.VC, 0, -0.06, 0, sc, sc, sc, { ...KC, ry: rnd() * 3 });
  const n = Math.round(20 * sc);
  for (let i = 0; i < n; i++) {
    const a = rnd() * TAU, d = Math.sqrt(rnd()) * 1.3 * sc, x = sin(a) * d, z = cos(a) * d, y = max(h(x, z), h(0, 0) + 0.4 * sc * max(0, 1 - (d / (1.25 * sc)) ** 2)), t = shade(RUIN_TONES[floor(rnd() * 5)], 0.95), o = { ...KC, ry: rnd() * 6, rx: (rnd() - 0.5) * 0.9, rz: (rnd() - 0.5) * 0.9 };
    if (i % 4 < 3) { const s = 0.55 + rnd() * 0.5; k.geo(blockGeo([0.6, 0.48, 0.4][i % 3], 0.3, [0.4, 0.36, 0.3][i % 3], i % 5, t, 1, 0.5, 1), S, x, y + 0.07, z, s, s * (0.8 + rnd() * 0.3), s, o); }
    else { const s = 0.3 + rnd() * 0.4; k.geo(cragGeo(110 + (i % 6), 0.3, 0.2, 0.24, t, 0.4, 2, 0.4), S, x, y + 0.05, z, s, s, s, o); }
  }
  for (let i = 0; i < 2 + sc; i++) { const a = rnd() * TAU, x = sin(a) * 1.2 * sc, z = cos(a) * 1.1 * sc; k.geo(fernGeo(i % 3), e.b2.leaf, x, h(x, z), z, 0.75, 0.75, 0.75, { ...KC, ry: a }); }
}

/** Bodenplatte einer Zelle (cell × cell), Oberseite y = 0: ganz, geteilt oder gesprungen; Grasbüschel in den Fugen */
export function pavingCell(k: Kit, e: PartEnv, cell: number, rnd: () => number): void {
  const S = e.b2.rockVC, g = 0.035, t = (): number => (rnd() - 0.5) * 0.035, tone = (): string => ['#d2ccbd', '#bfbaac', '#d9d2c2', '#b3afa4'][floor(rnd() * 4)], q = rnd();
  const put1 = (w: number, d: number, x: number, z: number, crack = false): void => { k.geo(slabGeo(w - g, d - g, 0.12, floor(rnd() * 5), tone(), crack), S, x, (rnd() - 0.5) * 0.02, z, 1, 1, 1, { ...KC, rx: t(), rz: t(), cast: false }); };
  const c = cell, h = c / 2;
  if (q < 0.34) put1(c, c, 0, 0);
  else if (q < 0.5) put1(c, c, 0, 0, true);
  else if (q < 0.68) { put1(c, h, 0, -h / 2); put1(c, h, 0, h / 2); }
  else if (q < 0.84) { put1(h, c, -h / 2, 0); if (rnd() < 0.8) put1(h, c, h / 2, 0, true); }
  else { put1(c, h, 0, -h / 2); put1(h, h, -h / 2, h / 2); if (rnd() < 0.7) put1(h, h, h / 2, h / 2); }
  if (rnd() < 0.3) k.geo(moundGeo(0.24, 0.2, 0.05, 1, 71 + floor(rnd() * 3)), e.VC, (rnd() < 0.5 ? -1 : 1) * h, -0.02, (rnd() - 0.5) * c, 1, 1, 1, { ...KC, cast: false, detail: 'detail' });
}

/** erloschene Feuerschale: Stufensockel, kannelierter Schaft, Bronzeschale mit Rand und Klauen, kalte Kohle; Höhe ≈ 0,15 + 1,07 · sc */
export function oldBrazier(k: Kit, e: PartEnv, sc: number, rnd: () => number): void {
  const S = e.b2.rockVC, c = '#cdc7b8', M = e.b2.metal, y = 0.15 + 0.75 * sc;
  k.geo(blockGeo(0.62 * sc, 0.16, 0.62 * sc, 4, shade(c, 0.9), 0.9, 0.7, 2), S, 0, 0.04, 0, 1, 1, 1, { ...KC, ry: 0.3 });
  put(k, turnedGeo([[0.25, 0.11], [0.26, 0.14], [0.21, 0.18], [0.17, 0.21], [0.155, 0.5], [0.15, 0.76], [0.185, 0.8], [0.185, 0.83], [0.13, 0.86], [0.12, 0.9]].map(([r, h]) => [r * sc, h * sc + 0.0] as [number, number]), 12, c), S, 0, 0, 0, {});
  const bronze = '#7d6a4a', green = rgb('#5f8a74');
  k.geo(cached(`altschale:${sc}`, () => {
    const m = new Mesh(), B = rgb(bronze), P: V3[] = [[0.1, 0, 0], [0.2, 0.025, 0], [0.33, 0.1, 0], [0.42, 0.22, 0], [0.445, 0.29, 0], [0.48, 0.3, 0], [0.485, 0.325, 0], [0.455, 0.335, 0], [0.425, 0.31, 0], [0.395, 0.22, 0], [0.3, 0.12, 0], [0, 0.08, 0]];
    m.grid(32, P.length - 1, true, (u, _v, _i, j) => { const a = u * TAU, d = j > 3 && j < 9 && abs(a - 2.1) < 0.35 ? 0.03 * cos((a - 2.1) * 4.5) : 0; return [cos(a) * (P[j][0] - d) * sc, (P[j][1] - d * 0.7) * sc, sin(a) * (P[j][0] - d) * sc]; },
      (u, v) => { const n = 0.5 + 0.5 * sin(u * 31 + 5 * sin(v * 9)) * sin(v * 17 + u * 11); const x: RGB = mixc(B, green, 0.65 * smooth(0.45, 0.8, n)); return v > 0.72 ? mul(x, 0.45) : x; });
    for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + 0.4, p = (r: number, h: number): V3 => [cos(a) * r * sc, h * sc, sin(a) * r * sc]; m.tube([p(0.12, -0.02), p(0.27, 0.0), p(0.4, 0.13), p(0.47, 0.27), p(0.51, 0.33)], [0.02, 0.018, 0.016, 0.014, 0.004], 7, mixc(B, green, 0.3)); }
    return m.build();
  }), M, 0, y, 0, 1, 1, 1, KC);
  k.cylB(e.b2.soot, 0.38 * sc, 0.012, 0, y + 0.2 * sc, 0, { seg: 18, color: '#2c2825', cast: false });
  for (let i = 0; i < 5; i++) k.geo(charLogGeo(i), e.VC, (rnd() - 0.5) * 0.26 * sc, y + (0.225 + (i % 2) * 0.035) * sc, (rnd() - 0.5) * 0.26 * sc, 0.034 * sc, 0.034 * sc, 0.4 * sc, { ...KC, ry: i * 1.25 + rnd() * 0.4, rx: (rnd() - 0.5) * 0.24 });
}


/** Reihe gleich hoher Quader von x0 bis x1 (lokal X), Oberkante y = top, Unterkante y = bot, Tiefe d */
export function curbRow(k: Kit, e: PartEnv, x0: number, x1: number, bot: number, top: number, d: number, tone: string, rnd: () => number): void {
  const n = max(1, Math.round((x1 - x0) / 0.8)), w = (x1 - x0) / n;
  for (let i = 0; i < n; i++) k.geo(blockGeo(w, top - bot, d, floor(rnd() * 5), shade(tone, 0.94 + rnd() * 0.12), 0.7, 0.35, 1), e.b2.rockVC, x0 + (i + 0.5) * w, (top + bot) / 2, 0, 0.99, 1, 0.985, KC);
}

/** Verschlussplatte des Siegels (Kantenlänge a, Oberseite y = 0): Bronzeringe, Runenkranz, drei Sinnbilder, Hebeösen */
export function sealLid(k: Kit, e: PartEnv, a: number, symbols: THREE.BufferGeometry[][], strokes: (k: Kit, i: number) => void): void {
  const S = e.b2.rockVC, M = e.b2.metal, tone = '#dcd6c7', bronze = '#8f7645';
  k.geo(blockGeo(a, 0.22, a, 3, tone, 0.8, 0.25, 4), S, 0, -0.11, 0, 1, 1, 1, KC);
  // eingetiefter Kreis mit erhabenem Rand
  put(k, turnedGeo([[1.12, -0.002], [1.11, 0.018], [1.07, 0.024], [1.04, 0.012], [1.03, 0.003], [0, 0.003]], 56, shade(tone, 0.93)), S, 0, 0, 0, {});
  for (const [r, w] of [[0.97, 0.035], [0.64, 0.028]]) put(k, turnedGeo([[r + w, 0.002], [r + w - 0.006, 0.011], [r - w + 0.006, 0.011], [r - w, 0.002]], 56, bronze, 1, 0.12), M, 0, 0, 0, {});
  for (let i = 0; i < 12; i++) strokes(k.at(0, 0.006, 0, (i / 12) * TAU + 0.26).at(0, 0, 0.72, 0, 1, -PI / 2), i);
  symbols.forEach((gs, i) => { const q = k.at(0, 0.012, 0, (i / 3) * TAU + PI).at(0, 0, 0.35, PI, 1, -PI / 2); for (const g of gs) q.geo(g, M, 0, 0, 0, 0.66, 0.66, 0.66, { color: shade(bronze, 1.1), cast: false }); });
  for (const s of [-1, 1]) for (const t of [-1, 1]) {
    k.geo(cached('oese', () => { const m = new Mesh(), C = rgb('#4b4742'); m.tube([[-0.05, -0.02, 0], [-0.05, 0.03, 0], [0, 0.055, 0], [0.05, 0.03, 0], [0.05, -0.02, 0]], 0.014, 8, C); m.tube(Array.from({ length: 21 }, (_, i) => { const q = (i / 20) * TAU; return [sin(q) * 0.085, 0.022, 0.085 - cos(q) * 0.085] as V3; }), 0.012, 8, mul(C, 1.15)); return m.build(); }), M, s * (a / 2 - 0.16), 0, t * (a / 2 - 0.16), 1, 1, 1, { ...KC, ry: t > 0 ? PI : 0 });
  }
}
