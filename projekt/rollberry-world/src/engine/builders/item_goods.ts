import * as THREE from 'three';
import { mulberry32 } from '../../core/math';
import { Mesh, cached, leaf, mixc, mul, rgb, smooth, smoothProfile, type RGB, type V3 } from './goods';

/**
 * Geformte Gegenstandsmodelle, Teil 2 (seit 3.2.0): Tränke, Beutel, Speisen, Fische, Pflanzen, Schriftstücke,
 * Werkstoffe und Werkzeuge. Maße in Metern, Unterseite bei y = 0, eigene Vertex-Farben.
 */

const { sin, cos, abs, max, min, sqrt, exp, floor, PI } = Math;
const TAU = PI * 2;

/** Drehkörper mit Farbe aus (Höhe 0…1, Winkel) */
function lathe(m: Mesh, pts: [number, number][], seg: number, paint: (t: number, a: number, y: number) => RGB, o: { x?: number; z?: number; sub?: number; fold?: (a: number, t: number) => number } = {}): void {
  const p = smoothProfile(pts, o.sub ?? 3), y0 = min(...p.map((q) => q[1])), y1 = max(...p.map((q) => q[1])), n = p.length - 1;
  m.grid(seg, n, true, (u, v, _i, j) => { const a = u * TAU, r = p[j][0] * (1 + (o.fold?.(a, v) ?? 0)); return [(o.x ?? 0) + sin(a) * r, p[j][1], (o.z ?? 0) + cos(a) * r]; }, (u, _v, q) => paint((q[1] - y0) / (y1 - y0 || 1), u * TAU, q[1]));
}

const ball = (m: Mesh, x: number, y: number, z: number, rx: number, ry: number, rz: number, c: RGB | ((a: number, b: number) => RGB), nu = 10, nv = 7): void => {
  m.grid(nu, nv, true, (u, v) => { const a = u * TAU, b = (v - 0.5) * PI; return [x + sin(a) * cos(b) * rx, y + sin(b) * ry, z + cos(a) * cos(b) * rz]; }, (u, v) => (typeof c === 'function' ? c(u * TAU, (v - 0.5) * PI) : c));
};

const ring = (r: number, y: number, n: number, cx = 0, cz = 0, sq = 1): V3[] => Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * TAU; return [cx + cos(a) * r, y, cz + sin(a) * r * sq] as V3; });

// ───────────────────────────── Fläschchen und Beutel ─────────────────────────────

export type Flask = 'round' | 'grand' | 'cone' | 'drop' | 'vial' | 'holy' | 'oil';

const FLASKS: Record<Flask, { pts: [number, number][]; level: number; neck: number; top: number }> = {
  round: { pts: [[0, 0.004], [0.03, 0], [0.046, 0.012], [0.057, 0.038], [0.055, 0.066], [0.04, 0.09], [0.021, 0.104], [0.0165, 0.118], [0.0165, 0.146], [0.022, 0.152], [0.022, 0.158], [0.014, 0.158]], level: 0.084, neck: 0.112, top: 0.158 },
  grand: { pts: [[0, 0.004], [0.04, 0], [0.044, 0.008], [0.036, 0.018], [0.05, 0.034], [0.068, 0.066], [0.062, 0.104], [0.036, 0.132], [0.02, 0.146], [0.0185, 0.182], [0.026, 0.188], [0.026, 0.195], [0.016, 0.195]], level: 0.124, neck: 0.152, top: 0.195 },
  cone: { pts: [[0, 0.003], [0.054, 0], [0.059, 0.006], [0.057, 0.016], [0.04, 0.066], [0.0225, 0.108], [0.017, 0.12], [0.017, 0.148], [0.023, 0.154], [0.023, 0.16], [0.014, 0.16]], level: 0.078, neck: 0.12, top: 0.16 },
  drop: { pts: [[0, 0.003], [0.026, 0], [0.034, 0.01], [0.041, 0.035], [0.037, 0.07], [0.025, 0.11], [0.0155, 0.146], [0.0145, 0.178], [0.02, 0.184], [0.02, 0.19], [0.012, 0.19]], level: 0.1, neck: 0.15, top: 0.19 },
  vial: { pts: [[0, 0.002], [0.021, 0], [0.026, 0.005], [0.026, 0.075], [0.024, 0.084], [0.014, 0.093], [0.0125, 0.104], [0.0175, 0.109], [0.0175, 0.115], [0.011, 0.115]], level: 0.066, neck: 0.095, top: 0.115 },
  holy: { pts: [[0, 0.003], [0.03, 0], [0.033, 0.007], [0.025, 0.015], [0.04, 0.03], [0.046, 0.058], [0.036, 0.088], [0.0175, 0.104], [0.0145, 0.13], [0.021, 0.137], [0.021, 0.143], [0.012, 0.143]], level: 0.08, neck: 0.11, top: 0.143 },
  oil: { pts: [[0, 0.002], [0.02, 0], [0.026, 0.006], [0.038, 0.03], [0.04, 0.05], [0.026, 0.074], [0.013, 0.086], [0.0115, 0.112], [0.0175, 0.118], [0.0175, 0.124], [0.01, 0.124]], level: 0.056, neck: 0.09, top: 0.124 },
};

/** Gefülltes Fläschchen: Flüssigkeit, helleres Glas darüber, Glanzstreif und Bläschen */
export function flaskGeo(kind: Flask, liquid: string, glint: string): THREE.BufferGeometry {
  return cached(`flask:${kind}|${liquid}|${glint}`, () => {
    const f = FLASKS[kind], m = new Mesh(), L = rgb(liquid), glass = mixc(L, rgb('#dfeae6'), 0.62), G = rgb(glint), lobes = kind === 'grand' ? 8 : kind === 'holy' ? 6 : 0;
    lathe(m, f.pts, 28, (_t, a, y) => {
      const streak = exp(-(((((a - 0.75 + PI + TAU) % TAU) - PI) / 0.17) ** 2)) * smooth(0.01, 0.03, y), rim = exp(-(((((a + 1.6 + PI + TAU) % TAU) - PI) / 0.4) ** 2));
      if (y > f.level) return mixc(mul(glass, 0.86 + 0.14 * cos(a)), [1, 1, 1], streak * 0.8);
      const depth = 0.42 + 0.5 * (y / f.level) + 0.35 * rim, near = y > f.level - 0.004;
      return mixc(near ? mixc(L, [1, 1, 1], 0.45) : mul(L, depth), mixc(G, [1, 1, 1], 0.4), streak * 0.75);
    }, { sub: 4, fold: lobes ? (a, t) => 0.045 * cos(a * lobes) * smooth(0.1, 0.3, t) * (1 - smooth(0.5, 0.7, t)) : undefined });
    const rnd = mulberry32(kind.length * 7);
    for (let i = 0; i < 7; i++) {
      const y = f.level * (0.3 + rnd() * 0.6), a = 0.2 + rnd() * 1.6, p = smoothProfile(f.pts, 4), q = p.reduce((b, c) => (abs(c[1] - y) < abs(b[1] - y) && c[0] > 0.01 ? c : b)), r = 0.0018 + rnd() * 0.0016;
      ball(m, sin(a) * q[0], y, cos(a) * q[0], r, r, r, mixc(L, [1, 1, 1], 0.65), 5, 3);
    }
    return m.build();
  });
}

/** Verschluss: Korken, Schnur und je nach Fläschchen Siegelwachs oder Etikett */
export function flaskTrimGeo(kind: Flask, accent: string, seal: string): THREE.BufferGeometry {
  return cached(`flaskT:${kind}|${accent}|${seal}`, () => {
    const f = FLASKS[kind], m = new Mesh(), K = rgb('#b08a5c'), T = rgb('#c8a668'), r = f.pts[f.pts.length - 1][0];
    lathe(m, [[r * 0.98, f.top - 0.004], [r * 1.02, f.top], [r * 1.16, f.top + 0.02], [r * 1.1, f.top + 0.024], [0, f.top + 0.025]], 12, (t, a) => mul(K, (0.75 + 0.3 * t) * (0.94 + 0.1 * sin(a * 5 + t * 9))), { sub: 1 });
    const nr = f.pts.reduce((b, c) => (abs(c[1] - f.neck) < abs(b[1] - f.neck) ? c : b))[0];
    for (let i = 0; i < 3; i++) m.tube(ring(nr + 0.0022, f.neck + i * 0.0032, 16), 0.0021, 4, (t) => mul(T, floor(t * 32) % 2 ? 1 : 0.7));
    if (seal) {
      // Wachs über Korken und Flaschenmund, mit Nasen
      const W = rgb(seal);
      m.grid(16, 6, true, (u, v) => { const a = u * TAU, run = 0.008 + 0.009 * max(0, sin(a * 3 + 0.6)) ** 2, rr = [r * 1.62, r * 1.66, r * 1.5, r * 1.34, r * 1.12, 0][Math.round(v * 6)] ?? 0, y = [f.top - run, f.top + 0.001, f.top + 0.008, f.top + 0.02, f.top + 0.0275, f.top + 0.029, f.top + 0.029][Math.round(v * 6)]; return [sin(a) * rr, y, cos(a) * rr]; }, (_u, v) => mul(W, 0.75 + 0.45 * v));
    }
    if (accent) {
      // Anhänger aus Pergament an der Schnur
      const P = rgb('#e6d8b4'), A = rgb(accent), a0 = 0.35, x = sin(a0) * (nr + 0.004), z = cos(a0) * (nr + 0.004), out = f.pts.reduce((b, c) => max(b, c[0]), 0);
      m.tube([[x, f.neck + 0.004, z], [sin(a0) * out * 0.92, f.neck - 0.012, cos(a0) * out * 0.92 + 0.004]], 0.0012, 3, T);
      m.grid(4, 6, false, (u, v) => { const w = (u - 0.5) * 0.026 * (v > 0.85 ? 0.62 : 1), y = f.neck - 0.012 - (1 - v) * 0.036; return [sin(a0) * out * 1.0 + cos(a0) * w, y, cos(a0) * out * 1.0 + 0.006 - sin(a0) * w + 0.003 * sin(v * 3)]; }, (u, v) => (v > 0.25 && v < 0.62 && abs(u - 0.5) < 0.3 ? A : P));
    }
    return m.build();
  });
}

/** Metflasche mit Etikett (Biene) und Wachshaube */
export function meadBottleGeo(liquid: string): THREE.BufferGeometry {
  return cached(`mead:${liquid}`, () => {
    const m = new Mesh(), L = rgb(liquid), glass = mixc(rgb('#4a3a16'), L, 0.35), P = rgb('#eadcb4');
    lathe(m, [[0, 0.006], [0.036, 0], [0.042, 0.006], [0.043, 0.03], [0.043, 0.13], [0.037, 0.155], [0.019, 0.18], [0.0145, 0.2], [0.0145, 0.232], [0.019, 0.236], [0.019, 0.243], [0.012, 0.243]], 26, (_t, a, y) => {
      const aa = ((a + PI) % TAU) - PI, streak = exp(-(((aa - 1.25) / 0.14) ** 2));
      return mixc(mul(glass, y < 0.15 ? 0.75 + 0.55 * smooth(0.02, 0.15, y) + 0.25 * cos(a) : 0.7), [1, 0.95, 0.8], streak * 0.7);
    }, { sub: 3 });
    // Etikett mit Rand und Wabe
    m.grid(14, 8, false, (u, v) => { const a = (u - 0.5) * 2.1, w = 0.0438; return [sin(a) * w, 0.045 + v * 0.07, cos(a) * w]; }, (u, v) => (u < 0.08 || u > 0.92 || v < 0.1 || v > 0.9 ? rgb('#a8722c') : P));
    for (const [x, y] of [[0, 0], [0.0125, 0.0072], [-0.0125, 0.0072], [0, 0.0145], [0.0125, -0.0072], [-0.0125, -0.0072]]) { const a = x / 0.0445, pts = Array.from({ length: 7 }, (_, i) => { const b = (i / 6) * TAU, q = a + (cos(b) * 0.0072) / 0.0445; return [sin(q) * 0.0445, 0.079 + y + sin(b) * 0.0072, cos(q) * 0.0445] as V3; }); m.tube(pts, 0.0011, 3, rgb('#c8862a')); }
    const W = rgb('#a8341e');
    m.grid(16, 6, true, (u, v) => { const a = u * TAU, run = 0.012 + 0.014 * max(0, sin(a * 3 + 1)) ** 2, j = Math.round(v * 6); return [sin(a) * [0.0205, 0.0212, 0.0205, 0.0185, 0.0165, 0.012, 0][j], [0.243 - run, 0.243, 0.248, 0.257, 0.262, 0.264, 0.264][j], cos(a) * [0.0205, 0.0212, 0.0205, 0.0185, 0.0165, 0.012, 0][j]]; }, (_u, v) => mul(W, 0.72 + 0.45 * v));
    return m.build();
  });
}

/** Zugebundener Beutel mit gerafftem Rand; `patch` = aufgemaltes Zeichen */
export function pouchGeo(color: string, cord: string, patch: '' | 'flame' | 'skull' = '', mark = '#ff9a3a'): THREE.BufferGeometry {
  return cached(`pouchB:${color}|${cord}|${patch}|${mark}`, () => {
    const m = new Mesh(), C = rgb(color), K = rgb(cord), N = 48;
    const prof = smoothProfile([[0, 0.002], [0.045, 0], [0.068, 0.012], [0.078, 0.04], [0.07, 0.074], [0.045, 0.1], [0.0235, 0.113], [0.0225, 0.121], [0.034, 0.136], [0.043, 0.152], [0.045, 0.156]], 3), n = prof.length - 1;
    const at = (u: number, j: number, inn: number): V3 => {
      const [r, y] = prof[j], a = u * TAU, g = smooth(0.06, 0.115, y), sag = 1 + 0.05 * sin(a * 2 + 1) * (1 - g), f = 1 + g * 0.16 * sin(a * 12) + (1 - g) * 0.018 * sin(a * 5 + y * 40);
      return [sin(a) * r * f * sag * inn, y + (y > 0.13 ? 0.005 * sin(a * 6 + 0.5) : 0), cos(a) * r * f * inn];
    };
    m.grid(N, n, true, (u, _v, _i, j) => at(u, j, 1), (u, _v, p) => { const g = smooth(0.06, 0.115, p[1]), w = sin(u * TAU * 12); return mul(C, (0.7 + 0.32 * smooth(0, 0.06, p[1])) * (1 + g * 0.24 * w)); });
    const j0 = prof.findIndex((q) => q[1] > 0.122);
    m.grid(N, n - j0, true, (u, _v, _i, j) => at(u, j0 + j, 0.93), () => mul(C, 0.42), true);
    for (let i = 0; i < 2; i++) m.tube(ring(0.0265, 0.1145 + i * 0.0055, 22), 0.0034, 5, (t) => mul(K, floor(t * 44) % 2 ? 1.1 : 0.72));
    for (const s of [1, -1]) {
      m.tube([[s * 0.006, 0.117, 0.027], [s * 0.02, 0.104, 0.05], [s * 0.026, 0.078, 0.076], [s * 0.03, 0.05, 0.0845]], 0.0028, 5, K);
      ball(m, s * 0.03, 0.047, 0.0855, 0.006, 0.007, 0.005, mul(K, 0.85), 7, 5);
    }
    if (patch) {
      const M = rgb(mark), P = (x: number, y: number): V3 => { const r = prof.reduce((b, q) => (abs(q[1] - y) < abs(b[1] - y) ? q : b))[0] + 0.0022, a = x / r + 0.05; return [sin(a) * r * 1.02, y, cos(a) * r]; };
      if (patch === 'flame') for (const [x, h, w] of [[0, 0.036, 0.007], [0.011, 0.022, 0.0055], [-0.011, 0.024, 0.0055]]) m.tube([P(x, 0.024), P(x * 0.9 + 0.002, 0.024 + h * 0.4), P(x * 0.5, 0.024 + h)], [w * 0.7, w, 0.0004], 5, (t) => mixc(M, rgb('#ffd878'), 0.6 * (1 - t)));
    }
    return m.build();
  });
}

// ───────────────────────────── Speisen ─────────────────────────────

export function pretzelGeo(): THREE.BufferGeometry {
  return cached('pretzel', () => {
    const m = new Mesh(), C = rgb('#9a5a22'), lite = rgb('#d89a4c'), pts: V3[] = [], rr: number[] = [], N = 64;
    for (let i = 0; i <= N; i++) {
      const t = i / N, q = t * 2 - 1, a = q * PI * 1.08;
      // Bogen unten, Arme kreuzen sich und liegen oben auf
      let x = sin(a) * 0.092 * (1 - 0.1 * cos(a * 2)), z = 0.06 * -cos(a) * -1 - 0.012;
      const e = smooth(0.62, 1, abs(q));
      if (e > 0) { const s = Math.sign(q); x += (s * -0.034 - x) * e; z += (0.034 - z) * e * 0.98; }
      pts.push([x, 0.0165 + 0.016 * smooth(0.7, 0.9, abs(q)) * (1 - 0.3 * smooth(0.92, 1, abs(q))) + (q > 0.72 ? 0.006 : 0), z]);
      rr.push(0.0165 * (0.62 + 0.42 * (1 - abs(q) ** 1.6)));
    }
    m.tube(pts, rr, 12, (t) => mul(C, 0.92 + 0.1 * sin(t * 40)));
    for (let i = 0; i < m.pos.length / 3; i++) { const up = smooth(0.012, 0.034, m.pos[i * 3 + 1]); for (let k = 0; k < 3; k++) m.col[i * 3 + k] *= 0.72 + 0.4 * up; }
    // aufgeplatzter Bauch und Salz
    for (let i = 0; i < 9; i++) { const j = floor(N * (0.36 + 0.28 * (i / 8))), p = pts[j]; ball(m, p[0], p[1] + rr[j] * 0.72, p[2], 0.009, 0.005, 0.0062, mul(lite, 0.92 + 0.12 * (i % 2)), 6, 4); }
    const rnd = mulberry32(5);
    for (let i = 0; i < 34; i++) { const j = 4 + floor(rnd() * (N - 8)), p = pts[j], a = (rnd() - 0.5) * 1.7, r = rr[j], s = 0.0024 + rnd() * 0.0014; ball(m, p[0] + sin(a) * r, p[1] + cos(a) * r, p[2] + (rnd() - 0.5) * r, s, s, s, rgb('#f8f4ec'), 4, 2); }
    return m.build();
  });
}

export function smokedSausageGeo(color: string): THREE.BufferGeometry {
  return cached(`smsausage:${color}`, () => {
    const m = new Mesh(), C = rgb(color), T = rgb('#d8c090');
    const link = (z0: number, y: number, bend: number): void => {
      const pts: V3[] = [], rr: number[] = [];
      for (let i = 0; i <= 18; i++) { const t = i / 18; pts.push([(t - 0.5) * 0.25, y, z0 + bend * sin(t * PI)]); rr.push(max(0.0035, 0.0205 * sin(min(1, max(0, t * 0.96 + 0.02)) * PI) ** 0.26 * (1 + 0.025 * sin(i * 1.9)))); }
      m.tube(pts, rr, 12, (t) => mul(C, 0.85 + 0.22 * sin(t * 38 + z0 * 90) * sin(t * 13) + 0.1));
      for (const e of [0, 18]) m.tube([pts[e], [pts[e][0] + (e ? 0.012 : -0.012), y - 0.003, pts[e][2]]], [0.0045, 0.0018], 5, mul(C, 0.7));
    };
    link(-0.026, 0.0205, -0.022);
    link(0.026, 0.0205, 0.018);
    link(0.0, 0.0535, 0.012);
    for (const x of [-0.07, 0.072]) m.tube([[x, 0.004, -0.066], [x, 0.03, -0.069], [x, 0.066, -0.018], [x, 0.0765, 0.012], [x, 0.054, 0.05], [x, 0.012, 0.064]], 0.0024, 4, T);
    // Anschnitt mit Speckwürfeln
    m.grid(14, 3, true, (u, v) => { const a = u * TAU, r = 0.0195 * (1 - v); return [0.1265 + 0.001 * v, 0.0535 + sin(a) * r, 0.0025 + cos(a) * r]; }, (u, v) => ((floor(u * 14) * 5 + floor(v * 3) * 3) % 4 === 0 ? rgb('#eecbb8') : rgb('#a8402e')));
    return m.build();
  });
}

/** Rohes Fleischstück mit Knochen (Köder) */
export function rawMeatGeo(color: string): THREE.BufferGeometry {
  return cached(`meat:${color}`, () => {
    const m = new Mesh(), C = rgb(color), F = rgb('#ecd2b8');
    m.grid(26, 10, true, (u, v) => { const a = u * TAU, b = (v - 0.42) * PI, r = cos(max(-1.57, min(1.57, b))) ** 0.55 * (1 + 0.1 * sin(a * 3 + 1) + 0.05 * sin(a * 7)); return [sin(a) * r * 0.105, max(0.001, 0.03 + sin(b) * 0.032 + 0.004 * sin(a * 4 + v * 6)), cos(a) * r * 0.072]; }, (u, v) => { const a = u * TAU, rim = v > 0.28 && v < 0.55, mar = sin(a * 5 + v * 21) * sin(a * 9 - v * 13); return rim ? mul(F, 0.92 + 0.1 * sin(a * 11)) : mar > 0.55 ? mixc(C, F, 0.55) : mul(C, 0.78 + 0.34 * v); });
    m.tube([[-0.075, 0.034, 0.0], [-0.125, 0.036, 0.008], [-0.162, 0.034, 0.012]], [0.011, 0.0085, 0.0095], 8, rgb('#efe6d2'));
    for (const z of [0.003, 0.021]) ball(m, -0.168, 0.0345, z, 0.011, 0.0115, 0.0105, rgb('#f2ead8'), 9, 7);
    return m.build();
  });
}

/** Proviant: aufgeschlagenes Tuch mit Brot, Käse, Trockenfleisch */
export function rationClothGeo(color: string, second: string): THREE.BufferGeometry {
  return cached(`ration:${color}|${second}`, () => {
    const m = new Mesh(), C = rgb(color), S = rgb(second);
    m.grid(18, 18, false, (u, v) => {
      const x = (u - 0.5) * 0.3, z = (0.5 - v) * 0.3, r = Math.hypot(x, z), c = (abs(x) * abs(z)) / 0.0225;
      return [x * (1 - 0.3 * c), 0.003 + 0.045 * smooth(0.09, 0.21, r) * (0.55 + 0.45 * sin(Math.atan2(z, x) * 4)) + 0.003 * sin(x * 60 + z * 35), z * (1 - 0.3 * c)];
    }, (u, v) => { const e = min(u, v, 1 - u, 1 - v), k = floor(u * 6) % 2 === floor(v * 6) % 2; return e < 0.06 ? S : mul(C, k ? 1.05 : 0.85); });
    const D = rgb('#6e2f1f');
    for (let i = 0; i < 4; i++) m.tube([[0.03 + i * 0.012, 0.012 + (i % 2) * 0.007, 0.062], [0.035 + i * 0.012, 0.016, 0.02], [0.028 + i * 0.013, 0.012, -0.03]], [0.004, 0.0068, 0.004], 5, (t) => mul(D, 0.8 + 0.5 * abs(sin(t * 9 + i))));
    return m.build();
  });
}

/** Schale oder Teller aus Holz, Ton oder Zinn; Speisen liegen bei `y` = Bodenhöhe */
export function dishGeo(kind: 'bowl' | 'plate' | 'board', color: string): THREE.BufferGeometry {
  return cached(`dish:${kind}|${color}`, () => {
    const m = new Mesh(), C = rgb(color);
    if (kind === 'board') m.grid(4, 4, false, (u, v) => [(u - 0.5) * 0.3, 0.014, (0.5 - v) * 0.15], (_u, v) => mul(C, floor(v * 4) % 2 ? 1 : 0.9));
    const P: [number, number][] = kind === 'bowl' ? [[0, 0.004], [0.044, 0], [0.047, 0.007], [0.042, 0.012], [0.07, 0.028], [0.094, 0.062], [0.1, 0.074], [0.098, 0.078], [0.091, 0.076], [0.08, 0.05], [0.05, 0.026], [0, 0.022]] : [[0, 0.003], [0.075, 0], [0.085, 0.004], [0.128, 0.017], [0.136, 0.0215], [0.134, 0.025], [0.126, 0.0225], [0.093, 0.0115], [0.085, 0.009], [0, 0.009]];
    lathe(m, P, 32, (t, a, y) => mul(C, (kind === 'bowl' && y > 0.05 && y < 0.058 ? 0.62 : 1) * (0.74 + 0.34 * t) * (0.96 + 0.05 * sin(a * 3 + y * 90))), { sub: 2 });
    return m.build();
  });
}

export type Broth = 'stew' | 'crayfish' | 'pike' | 'silver';

/** Suppe in der Schale (Oberfläche bei y = 0.058) mit Einlage */
export function brothGeo(kind: Broth, color: string): THREE.BufferGeometry {
  return cached(`broth:${kind}|${color}`, () => {
    const m = new Mesh(), C = rgb(color), rnd = mulberry32(kind.length * 13), Y = 0.058, R = 0.085;
    m.grid(30, 6, true, (u, v) => { const a = u * TAU, r = R * (1 - v); return [sin(a) * r, Y + 0.0012 * sin(a * 5 + r * 160), cos(a) * r]; }, (u, v) => mul(C, 0.8 + 0.25 * v + 0.12 * sin(u * TAU * 3 + v * 9)));
    const spot = (q = 0.78): [number, number] => { const a = rnd() * TAU, r = sqrt(rnd()) * R * q; return [sin(a) * r, cos(a) * r]; };
    const chunk = (c: RGB, s: number): void => { const [x, z] = spot(), b = rnd() * 3; m.grid(6, 4, true, (u, v) => { const a = u * TAU + b, e = (v - 0.4) * PI; return [x + sin(a) * cos(e) * s, Y + sin(e) * s * 0.62, z + cos(a) * cos(e) * s * 0.85]; }, (_u, v) => mul(c, 0.75 + 0.4 * v)); };
    const herb = (c: RGB, n: number, l = 0.014): void => { for (let i = 0; i < n; i++) { const [x, z] = spot(), a = rnd() * TAU; leaf(m, [x, Y + 0.004, z], new THREE.Vector3(cos(a), 0.12, sin(a)).normalize(), new THREE.Vector3(0, 1, 0), l, l * 0.45, c); } };
    if (kind === 'stew') { for (let i = 0; i < 4; i++) { chunk(rgb('#d8782a'), 0.0135); chunk(rgb('#e2c678'), 0.0155); chunk(rgb('#6e3a22'), 0.016); } herb(rgb('#4f8a34'), 11); }
    else if (kind === 'silver') { for (let i = 0; i < 9; i++) { const [x, z] = spot(); m.tube(ring(0.0085, Y + 0.0025, 10, x, z), 0.0026, 4, rgb(i % 2 ? '#d8e8b8' : '#f0f4ea')); } for (let i = 0; i < 4; i++) chunk(rgb('#eef2f6'), 0.015); herb(rgb('#5e9a4a'), 10, 0.011); }
    else if (kind === 'pike') { for (let i = 0; i < 6; i++) { const a = i * 1.05, r = i === 5 ? 0 : 0.045; ball(m, sin(a) * r, Y + 0.006, cos(a) * r, 0.0215, 0.0155, 0.0165, (_p, b) => mixc(rgb('#cdbf96'), rgb('#f8f2de'), 0.5 + 0.5 * sin(b)), 14, 9); } herb(rgb('#4f8a34'), 16, 0.009); }
    else { for (let i = 0; i < 4; i++) { const [x, z] = spot(0.6); m.tube([[x - 0.014, Y + 0.004, z], [x - 0.006, Y + 0.013, z + 0.007], [x + 0.006, Y + 0.012, z + 0.005], [x + 0.013, Y + 0.003, z - 0.005]], [0.004, 0.0078, 0.0072, 0.003], 8, (t) => mixc(rgb('#f2c4a4'), rgb('#d8502c'), 0.5 + 0.5 * sin(t * 26))); } herb(rgb('#5e9a4a'), 12, 0.01); m.tube(Array.from({ length: 22 }, (_, i) => { const a = i * 0.42, r = 0.012 + i * 0.0021; return [cos(a) * r, Y + 0.0022, sin(a) * r] as V3; }), 0.0018, 4, rgb('#f8ecd8')); }
    return m.build();
  });
}

export function spoonGeo(color: string): THREE.BufferGeometry {
  return cached(`spoon:${color}`, () => {
    const m = new Mesh(), C = rgb(color);
    m.tube([[0, 0, 0], [0.05, 0.012, 0], [0.12, 0.03, 0]], [0.0042, 0.0036, 0.0056], 6, C);
    m.grid(14, 4, true, (u, v) => { const a = u * TAU, r = 1 - v * v; return [-0.02 + cos(a) * 0.024 * r, -0.009 * (1 - r * r) + 0.001, sin(a) * 0.0165 * r]; }, (_u, v) => mul(C, 1.05 - 0.4 * v), true);
    return m.build();
  });
}

export function honeyCakeGeo(color: string): THREE.BufferGeometry {
  return cached(`hcake:${color}`, () => {
    const m = new Mesh(), C = rgb(color), dark = rgb('#8a4a1c'), honey = rgb('#e8a02c'), R = 0.098, a0 = 0.55, sw = TAU - 0.85;
    const P: [number, number][] = [[0.93, 0], [1, 0.012], [1.01, 0.03], [0.985, 0.046], [0.9, 0.054], [0.45, 0.057], [0, 0.058]];
    const at = (a: number, j: number): V3 => [sin(a) * R * P[j][0], P[j][1], cos(a) * R * P[j][0]];
    m.grid(36, P.length - 1, false, (u, _v, _i, j) => at(a0 + u * sw, j), (u, v) => (v > 0.55 ? mixc(dark, honey, 0.35 + 0.3 * sin(u * 34) * sin(v * 15)) : mul(dark, 0.72 + 0.7 * v)));
    // Schnittflächen: helle, luftige Krume mit Honigschicht
    for (const e of [0, 1]) { const a = a0 + e * sw; m.grid(8, 6, false, (u, v) => { const r = u, top = r > 0.9 ? 0.054 - (r - 0.9) * 0.14 : 0.0575; return [sin(a) * R * r, v * top, cos(a) * R * r]; }, (u, v) => (abs(v - 0.5) < 0.1 ? honey : v > 0.93 || u > 0.95 ? dark : mul(C, (floor(u * 9) * 3 + floor(v * 7) * 5) % 4 === 0 ? 0.82 : 1.08)), e === 0); }
    // Mandeln im Kranz, Honig läuft herab
    for (let i = 0; i < 9; i++) { const a = a0 + ((i + 0.6) / 9.4) * sw, r = 0.068, dx = sin(a), dz = cos(a); m.grid(8, 5, true, (u, v) => { const b = u * TAU, e = (v - 0.35) * PI, w = cos(max(-1.57, min(1.57, e))); const l = cos(b) * w * 0.0145, q = sin(b) * w * 0.0072 * (1 - 0.35 * cos(b)); return [dx * (r + l) + dz * q, 0.0575 + max(-0.002, sin(e) * 0.0055), dz * (r + l) - dx * q]; }, (_u, v) => mul(rgb('#ecd2a0'), 0.82 + 0.25 * v), true); }
    for (let i = 0; i < 7; i++) { const a = a0 + 0.35 + i * 0.77, l = 0.014 + 0.014 * abs(sin(i * 2.1)); m.tube([[sin(a) * 0.09, 0.0555, cos(a) * 0.09], [sin(a) * 0.1005, 0.046, cos(a) * 0.1005], [sin(a) * 0.1025, 0.046 - l, cos(a) * 0.1025]], [0.004, 0.0048, 0.0056], 6, mul(honey, 1.08)); }
    return m.build();
  });
}

/** Becher mit Lindenblütensud */
export function teaCupGeo(liquid: string): THREE.BufferGeometry {
  return cached(`tea:${liquid}`, () => {
    const m = new Mesh(), C = rgb('#a86a42'), G = rgb('#5e7a5a');
    lathe(m, [[0, 0.003], [0.03, 0], [0.034, 0.004], [0.041, 0.03], [0.045, 0.06], [0.047, 0.084], [0.0455, 0.088], [0.042, 0.085], [0.04, 0.06]], 26, (t, a) => (t > 0.62 + 0.05 * sin(a * 5) ? mul(G, 0.85 + 0.35 * t) : mul(C, 0.78 + 0.3 * t)), { sub: 3 });
    m.tube(Array.from({ length: 11 }, (_, i) => { const a = -1.35 + (i / 10) * 2.7; return [0.043 + cos(a) * 0.026, 0.047 + sin(a) * 0.026, 0] as V3; }), [0.0055, 0.005, 0.005, 0.005, 0.005, 0.005, 0.005, 0.005, 0.005, 0.005, 0.0055], 7, G);
    m.grid(22, 3, true, (u, v) => { const a = u * TAU, r = 0.0415 * (1 - v); return [sin(a) * r, 0.074, cos(a) * r]; }, (_u, v) => mul(rgb(liquid), 0.75 + 0.35 * v));
    for (let i = 0; i < 4; i++) { const a = i * 1.9, x = sin(a) * 0.02, z = cos(a) * 0.02; for (let k = 0; k < 5; k++) { const b = k * 1.257 + i; leaf(m, [x, 0.076, z], new THREE.Vector3(cos(b), 0.35, sin(b)).normalize(), new THREE.Vector3(0, 1, 0), 0.0105, 0.005, rgb('#f4eab4')); } ball(m, x, 0.0775, z, 0.0026, 0.0026, 0.0026, rgb('#d8a838'), 5, 3); }
    leaf(m, [0.004, 0.0765, 0.006], new THREE.Vector3(-0.5, 0.05, 0.8).normalize(), new THREE.Vector3(0, 1, 0), 0.032, 0.022, rgb('#7a9a48'));
    return m.build();
  });
}

// ───────────────────────────── Fische ─────────────────────────────

export type FishKind = 'trout' | 'roach' | 'silver' | 'pike' | 'smoked' | 'fried';

interface FishSpec { len: number; h: number; back: string; belly: string; fin: string; pike?: boolean; mark: 'spots' | 'scales' | 'bars' | 'smoke'; hue: string }

const FISH: Record<FishKind, FishSpec> = {
  trout: { len: 0.32, h: 0.036, back: '#5e6a3e', belly: '#e8dcb8', fin: '#a8884a', mark: 'spots', hue: '#c8402a' },
  roach: { len: 0.24, h: 0.044, back: '#5a6a74', belly: '#e8ecee', fin: '#d0482c', mark: 'scales', hue: '#c8d4dc' },
  silver: { len: 0.27, h: 0.036, back: '#5a86b8', belly: '#f4f8fc', fin: '#8ab8e8', mark: 'scales', hue: '#d8ecff' },
  pike: { len: 0.44, h: 0.033, back: '#4a6232', belly: '#e4dcae', fin: '#a87a3a', mark: 'bars', hue: '#c8c878', pike: true },
  smoked: { len: 0.31, h: 0.034, back: '#8a5a24', belly: '#d8a452', fin: '#7a4a1c', mark: 'smoke', hue: '#e8bc68' },
  fried: { len: 0.21, h: 0.034, back: '#a8682a', belly: '#e0ac58', fin: '#8a5422', mark: 'smoke', hue: '#f0c878' },
};

/** Fisch auf der Seite liegend, Kopf nach +X, Rücken nach −Z */
export function fishGeo(kind: FishKind): THREE.BufferGeometry {
  return cached(`fishB:${kind}`, () => {
    const s = FISH[kind], m = new Mesh(), B = rgb(s.back), W = rgb(s.belly), F = rgb(s.fin), H = rgb(s.hue), L = s.len, T = s.h * 0.44, n = 30, nu = 22;
    // t: 0 Schwanzwurzel … 1 Maul
    const half = (t: number): number => s.h * (s.pike ? (t < 0.68 ? 0.34 + 0.66 * smooth(0, 0.38, t) : 1 - 0.62 * smooth(0.68, 0.97, t)) : t < 0.6 ? 0.27 + 0.73 * smooth(0, 0.6, t) ** 0.9 : sqrt(max(0, 1 - ((t - 0.6) / 0.405) ** 2.3)));
    const bend = (t: number): number => 0.012 * sin(t * PI * 0.9);
    const at = (u: number, t: number, k = 1): V3 => {
      const a = u * TAU, h = half(t) * k, th = T * (h / s.h) ** 0.72 * (t > 0.97 ? 0.7 : 1);
      return [(t - 0.5) * L, max(0.0006, T * 0.92 + sin(a) * th), -bend(t) + cos(a) * h - (s.pike ? 0 : 0.004 * (cos(a) < 0 ? 1 : 0))];
    };
    m.grid(nu, n, true, (u, v) => at(u, v), (u, v) => {
      const a = u * TAU, z = -cos(a); // +1 Rücken
      let c = mixc(W, B, smooth(-0.25, 0.55, z));
      if (v > 0.79) c = mul(c, abs(v - 0.8) < 0.018 ? 0.55 : s.pike ? 0.95 : 1.05);
      else if (s.mark === 'scales') c = mixc(mul(c, (Math.round(u * nu) + Math.round(v * n)) % 2 ? 0.86 : 1.12), H, abs(z + 0.05) < 0.25 ? 0.35 : 0);
      else if (s.mark === 'bars') c = sin(v * 55 + z * 4) > 0.35 && z > -0.45 ? mixc(c, H, 0.75) : c;
      else if (s.mark === 'smoke') c = mixc(mul(c, 0.78 + 0.3 * sin(v * 60) * sin(a * 3)), H, 0.25);
      return c;
    }, true);
    if (s.mark === 'spots') { const rnd = mulberry32(3); for (let i = 0; i < 30; i++) { const t = 0.08 + rnd() * 0.7, a = PI * (0.18 + 0.7 * rnd()), p = at(a / TAU, t, 1.0), red = i % 3 === 0; ball(m, p[0], p[1] + 0.0002, p[2], red ? 0.0036 : 0.0027, 0.0012, red ? 0.0036 : 0.0027, red ? H : rgb('#2a2a1c'), 6, 3); } }
    if (s.mark === 'smoke') for (let i = 0; i < 3; i++) { const t = 0.28 + i * 0.17; m.tube([at(0.38, t - 0.02), at(0.27, t), at(0.16, t + 0.02)].map(([x, y, z]) => [x, y + 0.0006, z] as V3), [0.0008, 0.0026, 0.0008], 4, rgb('#5a3010')); }
    // Kiemendeckel, Maul, Auge
    m.tube([at(0.4, 0.765, 1.0), at(0.3, 0.785, 1.02), at(0.2, 0.785, 1.02), at(0.08, 0.765, 1.0)], 0.0018, 4, mul(mixc(B, W, 0.4), 0.6));
    m.tube([at(0.17, 0.995), at(0.16, s.pike ? 0.91 : 0.945, 1.02)], 0.0014, 4, mul(B, 0.45));
    const e = at(0.315, s.pike ? 0.87 : 0.9, 0.98), er = s.pike ? 0.0052 : 0.0058;
    ball(m, e[0], e[1], e[2], er, 0.0028, er, kind === 'roach' ? rgb('#d8502c') : rgb(s.mark === 'smoke' ? '#e8dcc0' : '#d8b850'), 9, 5);
    ball(m, e[0], e[1] + 0.0018, e[2], er * 0.58, 0.0018, er * 0.58, rgb('#120e0c'), 7, 4);
    // Flossen: gefächerte Strahlen, beidseitig
    const fin = (root: V3[], tip: V3[], c: RGB): void => {
      const N = root.length - 1, P = (u: number, v: number): V3 => { const f = u * N, i = min(N - 1, floor(f)), q = f - i, r = root[i].map((x, k) => x + (root[i + 1][k] - x) * q), t2 = tip[i].map((x, k) => x + (tip[i + 1][k] - x) * q); return [r[0] + (t2[0] - r[0]) * v, r[1] + (t2[1] - r[1]) * v, r[2] + (t2[2] - r[2]) * v]; };
      for (const flip of [false, true]) m.grid(N * 4, 2, false, (u, v) => { const p = P(u, v); return [p[0], p[1] + (flip ? 0 : 0.0012), p[2]]; }, (u, v) => mul(c, (Math.round(u * N * 4) % 2 ? 0.68 : 1.12) * (1.05 - 0.2 * v)), flip);
    };
    const y = T * 0.92, x = (t: number): number => (t - 0.5) * L, back = (t: number, k = 0.9): V3 => at(0.5, t, k), bel = (t: number, k = 0.9): V3 => at(0, t, k), tl = s.h * 1.25;
    const z0 = -bend(0);
    for (const sg of [1, -1]) fin([[x(0.03), y, z0], [x(0.02), y, z0 + sg * s.h * 0.24]], [[x(0) - tl * 0.42, y * 0.7, z0], [x(0) - tl * 0.95, y * 0.5, z0 + sg * tl * 0.82]], F);
    const dt = s.pike ? [0.12, 0.2, 0.28] : [0.44, 0.54, 0.64];
    fin(dt.map((t) => back(t)), dt.map((t, i) => { const p = back(t, 1); return [p[0] - 0.014, p[1], p[2] - s.h * [0.45, 0.72, 0.5][i] * (s.pike ? 0.9 : 0.8)] as V3; }), F);
    const at2 = s.pike ? [0.12, 0.19, 0.25] : [0.18, 0.24, 0.3];
    fin(at2.map((t) => bel(t)), at2.map((t, i) => { const p = bel(t, 1); return [p[0] - 0.012, p[1] * 0.8, p[2] + s.h * [0.3, 0.55, 0.35][i]] as V3; }), F);
    fin([bel(0.45), bel(0.5)], [[x(0.39), y * 0.6, bel(0.45, 1)[2] + s.h * 0.42], [x(0.47), y * 0.6, bel(0.5, 1)[2] + s.h * 0.45]], F);
    const pf = at(0.17, 0.74, 1);
    fin([[pf[0], pf[1] - 0.001, pf[2]], [pf[0] - 0.002, pf[1] - 0.004, pf[2] + 0.007]], [[pf[0] - 0.036, pf[1] + 0.001, pf[2] + 0.006], [pf[0] - 0.03, pf[1] - 0.004, pf[2] + 0.02]], mul(F, 1.05));
    return m.build();
  });
}

export function eelGeo(back: string, belly: string, curl = false): THREE.BufferGeometry {
  return cached(`eel:${back}|${belly}|${curl}`, () => {
    const m = new Mesh(), B = rgb(back), W = rgb(belly), N = 60, pts: V3[] = [], rr: number[] = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      if (curl) { const a = t * 9.2, r = 0.016 + t * 0.068; pts.push([cos(a) * r, 0.0125, sin(a) * r]); }
      else pts.push([(t - 0.5) * 0.4, 0.0165, 0.052 * sin(t * PI * 2.3 + 0.4) * (1 - 0.35 * t)]);
      rr.push((curl ? 0.0125 : 0.0165) * (t < 0.08 ? 0.62 + 0.38 * smooth(0, 0.08, t) : 1 - 0.86 * smooth(0.45, 1, t)));
    }
    m.tube(pts, rr, 12, () => B);
    for (let i = 0; i < m.col.length / 3; i++) { const j = min(N, floor(i / 12)), k = smooth(-0.15, 0.6, (m.pos[i * 3 + 1] - pts[j][1]) / rr[j]), c = mixc(W, mul(B, 0.9 + 0.2 * sin(j * 1.7 + (i % 12))), k); m.col[i * 3] = c[0]; m.col[i * 3 + 1] = c[1]; m.col[i * 3 + 2] = c[2]; }
    // Flossensaum
    const F = mul(mixc(B, W, 0.35), 0.8);
    m.grid(N - 16, 1, false, (u, v) => { const j = 12 + Math.round(u * (N - 16)), p = pts[min(N, j)]; return [p[0], p[1] + rr[min(N, j)] * 0.9 + v * 0.0065 * sin(min(1, u * 6) * 1.57), p[2]]; }, (_u, v) => mul(F, 1 - 0.2 * v));
    m.grid(N - 16, 1, false, (u, v) => { const j = 12 + Math.round(u * (N - 16)), p = pts[min(N, j)]; return [p[0], p[1] + rr[min(N, j)] * 0.9 + v * 0.0065 * sin(min(1, u * 6) * 1.57), p[2]]; }, (_u, v) => mul(F, 1 - 0.2 * v), true);
    if (!curl) {
      const h = pts[0], n1 = pts[2], dx = h[0] - n1[0], dz = h[2] - n1[2], l = Math.hypot(dx, dz), ex = dx / l, ez = dz / l;
      ball(m, h[0] + ex * 0.001, h[1], h[2] + ez * 0.001, 0.0115, 0.0092, 0.0098, (_a, b) => mixc(W, B, smooth(-0.3, 0.5, sin(b))), 12, 8);
      for (const s of [1, -1]) { ball(m, h[0] + ex * 0.004 - ez * s * 0.0075, h[1] + 0.0052, h[2] + ez * 0.004 + ex * s * 0.0075, 0.0026, 0.0026, 0.0026, rgb('#e0c860'), 6, 4); ball(m, h[0] + ex * 0.005 - ez * s * 0.0088, h[1] + 0.0058, h[2] + ez * 0.005 + ex * s * 0.0088, 0.0015, 0.0018, 0.0015, rgb('#0e0c0a'), 5, 3); }
      for (const s of [1, -1]) { const p = pts[7], q = pts[8], tx = q[0] - p[0], tz = q[2] - p[2], k = Math.hypot(tx, tz); leaf(m, [p[0], p[1] + 0.002, p[2]], new THREE.Vector3((tx / k) * 0.7 - (tz / k) * s, 0.05, (tz / k) * 0.7 + (tx / k) * s).normalize(), new THREE.Vector3(0, 1, 0), 0.03, 0.016, F); }
    }
    return m.build();
  });
}

export function crayfishGeo(color: string, dark: string, s = 1): THREE.BufferGeometry {
  return cached(`crayfish:${color}|${dark}|${s}`, () => {
    const m = new Mesh(), C = rgb(color), D = rgb(dark), V = (x: number, y: number, z: number): V3 => [x * s, y * s, z * s];
    // Panzer mit Nackenfurche und Stirnstachel, Kopf nach +X
    m.grid(18, 14, true, (u, v) => { const a = u * TAU, t = v, r = 0.0225 * sin(min(1, 0.06 + t * 0.86) * PI) ** 0.55 * (t > 0.85 ? 1 - 0.75 * smooth(0.85, 1, t) : 1) * (abs(t - 0.56) < 0.03 ? 0.93 : 1); return V(-0.01 + t * 0.085, 0.0255 + sin(a) * r * 0.95, cos(a) * r); }, (u, v) => mul(mixc(D, C, 0.45 + 0.55 * smooth(-0.6, 0.6, sin(u * TAU))), (abs(v - 0.56) < 0.05 ? 0.62 : 1) * (0.94 + 0.12 * sin(u * 40 + v * 31))), true);
    m.tube([V(0.066, 0.03, 0), V(0.088, 0.034, 0)], [0.006 * s, 0.0005 * s], 6, C);
    for (const q of [1, -1]) { m.tube([V(0.064, 0.034, q * 0.008), V(0.073, 0.04, q * 0.0125)], 0.0024 * s, 5, D); ball(m, 0.0745 * s, 0.0415 * s, q * 0.0132 * s, 0.0042 * s, 0.0042 * s, 0.0042 * s, rgb('#141010'), 8, 5); }
    // Hinterleib: sechs Ringe, eingerollt, mit Fächer
    let x = -0.012, y = 0.025, th = 0;
    for (let i = 0; i < 6; i++) {
      const r = 0.0195 * (1 - i * 0.085), l = 0.0145; th += i > 2 ? 0.17 : 0.05;
      const x1 = x - cos(th) * l, y1 = y - sin(th) * l * 0.8;
      m.grid(16, 4, true, (u, _v, _i, j) => { const a = u * TAU, t = [0, 0.15, 0.75, 1][min(3, j)] ?? 1, k = [0.9, 1.04, 1, 0.86, 0.6][j], q = j === 4 ? 1 : t; return V(x + (x1 - x) * q, max(0.004, y + (y1 - y) * q + sin(a) * r * k * 0.85), cos(a) * r * k); }, (u, v) => mul(mixc(D, C, 0.45 + 0.55 * smooth(-0.6, 0.5, sin(u * TAU))), v > 0.7 ? 0.6 : 1.05));
      for (const q of [1, -1]) leaf(m, V(x - 0.004, y - r * 0.35, q * r * 0.92), new THREE.Vector3(-0.35, -0.75, q * 0.6).normalize(), new THREE.Vector3(-1, 0, 0), 0.013 * s, 0.009 * s, mul(C, 0.85));
      x = x1; y = y1;
    }
    for (let i = -2; i <= 2; i++) { const a = i * 0.5, d = new THREE.Vector3(-cos(a), -0.14, sin(a)).normalize(); leaf(m, V(x + 0.002, max(0.006, y), i * 0.002), d, new THREE.Vector3(0, 1, 0), 0.034 * s, 0.018 * s, mul(C, i % 2 ? 0.86 : 1.05)); leaf(m, V(x + 0.002, max(0.0045, y - 0.002), i * 0.002), d, new THREE.Vector3(0, -1, 0), 0.034 * s, 0.018 * s, mul(D, 1.1)); }
    // Scheren und Beine, Fühler
    for (const q of [1, -1]) {
      m.tube([V(0.052, 0.018, q * 0.017), V(0.066, 0.02, q * 0.041), V(0.088, 0.021, q * 0.046)], [0.0048 * s, 0.0062 * s, 0.0055 * s], 7, mul(C, 0.92));
      m.grid(12, 8, true, (u, v) => { const a = u * TAU, r = sin(min(1, v * 0.92 + 0.08) * PI) ** 0.7; return V(0.086 + v * 0.042, 0.021 + sin(a) * 0.0088 * r, q * (0.0465 + cos(a) * 0.0135 * r)); }, (u, v) => mul(mixc(D, C, 0.5 + 0.5 * sin(u * TAU)), 1 + 0.1 * sin(v * 30 + u * 20)), q > 0);
      for (const f of [1, -1]) m.tube([V(0.116, 0.021, q * (0.0465 + f * 0.007)), V(0.134, 0.022, q * (0.0465 + f * 0.0115)), V(0.15, 0.021, q * (0.0465 + f * 0.0025))], [0.0058 * s, 0.0046 * s, 0.0006 * s], 6, f > 0 ? C : mul(C, 0.85));
      for (let i = 0; i < 4; i++) { const px = 0.045 - i * 0.015, sw = 0.012 - i * 0.012; m.tube([V(px, 0.017, q * 0.017), V(px + sw * 0.7, 0.031, q * 0.034), V(px + sw * 1.5, 0.001, q * 0.055)], [0.0027 * s, 0.0024 * s, 0.0008 * s], 5, mul(C, 0.8)); }
      m.tube([V(0.07, 0.03, q * 0.006), V(0.1, 0.05, q * 0.022), V(0.12, 0.045, q * 0.062), V(0.108, 0.022, q * 0.1)], [0.0018 * s, 0.0012 * s, 0.0009 * s, 0.0004 * s], 4, mul(C, 0.9));
    }
    return m.build();
  });
}

// ───────────────────────────── Pflanzen ─────────────────────────────

/** Salbeistaude: samtige, gestielte Blätter, violette Blütenkerzen */
export function sagePlantGeo(color: string, dark: string): THREE.BufferGeometry {
  return cached(`sage:${color}|${dark}`, () => {
    const m = new Mesh(), rnd = mulberry32(71), C = rgb(color), D = rgb(dark), d = new THREE.Vector3(), up = new THREE.Vector3();
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4 + rnd() * 0.4, out = 0.03 + 0.055 * sqrt(i / 9), h = 0.11 + rnd() * 0.07 - i * 0.004, P = (t: number): V3 => [cos(a) * out * t ** 1.4, h * t, sin(a) * out * t ** 1.4];
      m.tube([P(0), P(0.4), P(0.75), P(1)], [0.003, 0.0026, 0.0022, 0.0014], 4, mul(D, 0.85));
      for (let j = 0; j < 9; j++) { const t = 0.14 + 0.84 * (j / 8), b = a + j * 2.4, sp = 0.95 - t * 0.35; d.set(cos(b) * sp, 0.35 + t * 0.65, sin(b) * sp).normalize(); up.set(-cos(b) * 0.4, 1, -sin(b) * 0.4); leaf(m, P(t), d.clone(), up.clone(), 0.062 * (1.15 - t * 0.5), 0.023 * (1.1 - t * 0.4), mul(mixc(D, C, 0.35 + 0.65 * rnd()), 0.9 + rnd() * 0.25)); }
    }
    for (let i = 0; i < 4; i++) {
      const a = i * 1.7 + 0.5, x = cos(a) * 0.026, z = sin(a) * 0.026, h = 0.23 + 0.025 * (i % 3);
      m.tube([[x * 0.5, 0.05, z * 0.5], [x, h * 0.7, z], [x * 1.5, h, z * 1.5]], [0.0028, 0.0022, 0.0012], 4, mul(D, 0.9));
      for (let j = 0; j < 6; j++) { const y = h * 0.62 + j * (h * 0.062), k = 1 + (y / h - 0.7) * 1.6; for (let q = 0; q < 5; q++) { const b = q * 1.257 + j * 0.6; d.set(cos(b), 0.4, sin(b)).normalize(); leaf(m, [x * k, y, z * k], d.clone(), up.set(0, 1, 0).clone(), 0.0165 - j * 0.0015, 0.0085, rgb(j % 2 ? '#7a62c0' : '#9a80d8')); } }
    }
    return m.build();
  });
}

/** Mondkraut: Farnblätter und Stängel; die Blüten leuchten und liegen in `moonBloomGeo` */
const MOON: [number, number, number][] = [[0.045, 0.21, 0.012], [-0.032, 0.245, 0.03], [-0.008, 0.19, -0.046], [0.02, 0.165, 0.052], [-0.05, 0.16, -0.016]];

export function moonwortGeo(dark: string): THREE.BufferGeometry {
  return cached(`moonwort:${dark}`, () => {
    const m = new Mesh(), rnd = mulberry32(29), D = rgb(dark), d = new THREE.Vector3(), up = new THREE.Vector3(), silver = rgb('#a8c8c0');
    // gefiederte Grundblätter
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9 + rnd() * 0.3, L = 0.1 + rnd() * 0.035, P = (t: number): V3 => [cos(a) * L * t, 0.012 + 0.055 * sin(t * 2.3), sin(a) * L * t];
      m.tube([P(0), P(0.35), P(0.7), P(1)], [0.0024, 0.002, 0.0015, 0.0006], 4, mul(D, 0.85));
      for (let j = 1; j < 8; j++) for (const s of [1, -1]) { const t = j / 8, w = 0.024 * sin(t * PI * 0.92 + 0.18); d.set(cos(a) * 0.45 - sin(a) * s, 0.12, sin(a) * 0.45 + cos(a) * s).normalize(); leaf(m, P(t), d.clone(), up.set(0, 1, 0).clone(), w, 0.0135, mixc(mul(D, 0.9 + rnd() * 0.35), silver, 0.12 + 0.2 * t)); }
    }
    for (const [x, h, z] of MOON) {
      m.tube([[0, 0, 0], [x * 0.35, h * 0.55, z * 0.35], [x * 0.75, h * 0.97, z * 0.75], [x * 1.05, h * 0.97, z * 1.05], [x * 1.12, h * 0.9, z * 1.12]], [0.0032, 0.0026, 0.002, 0.0017, 0.0014], 5, (t) => mixc(D, rgb('#7aa0b0'), t * 0.7));
      for (let i = 0; i < 5; i++) { const b = i * 1.257; d.set(cos(b) * 0.8, 0.45, sin(b) * 0.8).normalize(); leaf(m, [x * 1.12, h * 0.9, z * 1.12], d.clone(), up.set(0, 1, 0).clone(), 0.012, 0.005, mul(D, 1.1)); }
    }
    return m.build();
  });
}

/** Glockenblüten des Mondkrauts mit fünf Zipfeln (für das leuchtende Material, ohne Vertex-Farben nutzbar) */
export function moonBloomGeo(): THREE.BufferGeometry {
  return cached('moonbloom', () => {
    const m = new Mesh(), W: RGB = [1, 1, 1];
    for (const [x, h, z] of MOON) {
      const P: [number, number][] = [[0.003, 0], [0.0115, -0.005], [0.0145, -0.014], [0.0155, -0.024], [0.0215, -0.033], [0.027, -0.0345]];
      const at = (u: number, j: number, k: number): V3 => { const a = u * TAU, lob = j > 3 ? 1 + (j === 5 ? 0.24 : 0.1) * cos(a * 5) : 1, dy = j === 5 ? -0.005 * cos(a * 5) : 0; return [x * 1.12 + sin(a) * P[j][0] * lob * k, h * 0.9 + P[j][1] + dy, z * 1.12 + cos(a) * P[j][0] * lob * k]; };
      m.grid(20, 5, true, (u, _v, _i, j) => at(u, j, 1), () => W, true);
      m.grid(20, 5, true, (u, _v, _i, j) => at(u, j, 0.93), () => W);
    }
    return m.build();
  });
}

/** Baumpilz (Zunder) auf einem abgebrochenen Rindenstück */
export function tinderGeo(color: string, pore: string): THREE.BufferGeometry {
  return cached(`tinder:${color}|${pore}`, () => {
    const m = new Mesh(), C = rgb(color), P = rgb(pore), bark = rgb('#5a4432'), wood = rgb('#b08a5a');
    m.grid(9, 12, false, (u, v) => { const x = (v - 0.5) * 0.25, q = (u - 0.5) * 2; return [x, 0.012 + 0.036 * sqrt(max(0, 1 - q * q * 0.94)) + 0.005 * sin(q * 9 + x * 60) * sin(x * 38), q * 0.058 * (1 + 0.08 * sin(x * 30))]; }, (u, v) => mul(bark, 0.7 + 0.45 * abs(sin(u * 14 + sin(v * 9) * 1.6))), true);
    for (const e of [-1, 1]) m.grid(9, 1, false, (u, v) => { const q = (u - 0.5) * 2, x = e * 0.125, y = 0.012 + 0.036 * sqrt(max(0, 1 - q * q * 0.94)); return [x + e * 0.004 * v, y * (1 - v), q * 0.058 * (1 - 0.1 * v)]; }, () => wood, e < 0);
    // Konsolen: gewölbte Zuwachszonen, helle Porenseite
    for (const [x, y, r, a0] of [[-0.035, 0.044, 0.068, 0.2], [0.052, 0.04, 0.05, -0.35], [0.01, 0.036, 0.036, 2.9]]) {
      const ca = cos(a0), sa = sin(a0), rot = (px: number, py: number, pz: number): V3 => [x + px * ca + pz * sa, y + py, -px * sa + pz * ca + 0.008];
      m.grid(18, 12, false, (u, v) => { const a = (u - 0.5) * PI * 1.05, q = 1 - v, z = cos(a) * r * q * 1.05, px = sin(a) * r * q; return rot(px, 0.006 + 0.036 * (1 - q * q) * (r / 0.068) + 0.0035 * (Math.round(v * 12) % 3 === 0 ? 1 : 0) * (r / 0.068), z); }, (_u, v) => { const zn = Math.round(v * 12) % 3; return v < 0.09 ? mul(rgb('#c89a62'), 1.05) : mul(C, zn === 0 ? 1.25 : zn === 1 ? 0.92 : 0.66); });
      m.grid(18, 3, false, (u, v) => { const a = (u - 0.5) * PI * 1.05, q = 1 - v; return rot(sin(a) * r * q, 0.006 - 0.012 * sin(v * 1.57), cos(a) * r * q * 1.05); }, () => mul(P, 0.86), true);
    }
    for (let i = 0; i < 8; i++) ball(m, -0.1 + i * 0.026, 0.045 - abs(i - 3.5) * 0.002, -0.03 - 0.007 * sin(i * 3), 0.012, 0.006, 0.01, rgb('#6e8a3a', 0.8 + 0.3 * ((i * 3) % 4) / 4), 7, 4);
    return m.build();
  });
}

// ───────────────────────────── Schriftstücke ─────────────────────────────

export interface SheetSpec { w: number; d: number; color: string; seed: number; torn?: boolean; curl?: number }

/** Höhe des Blattes an (u, v) – auch für aufgemalte Zeichen */
export const sheetY = (s: SheetSpec, u: number, v: number): number => 0.002 + (s.curl ?? 0.03) * (max(0, abs(u - 0.5) * 2 - 0.62) ** 2 * 2.2 + max(0, v - 0.72) ** 2 * 5 * (0.6 + 0.8 * u)) + 0.0016 * sin(u * 7 + v * 5 + s.seed);

export function sheetInto(m: Mesh, s: SheetSpec, x = 0, y = 0, z = 0, ry = 0): void {
  const C = rgb(s.color), rnd = mulberry32(s.seed * 7 + 1), jag = Array.from({ length: 80 }, () => rnd()), nu = 16, nv = 18, ca = cos(ry), sa = sin(ry);
  const at = (u: number, v: number, dy: number): V3 => {
    const e = s.torn ? 0.035 : 0.006, i = Math.round(u * nu), j = Math.round(v * nv);
    let px = (u - 0.5) * s.w, pz = (0.5 - v) * s.d;
    if (i === 0 || i === nu) px *= 1 - e * jag[(j * 3 + i) % 80] * 2;
    if (j === 0 || j === nv) pz *= 1 - e * jag[(i * 5 + j) % 80] * 2;
    return [x + px * ca + pz * sa, y + sheetY(s, u, v) + dy, z - px * sa + pz * ca];
  };
  m.grid(nu, nv, false, (u, v) => at(u, v, 0), (u, v) => { const e = min(u, v, 1 - u, 1 - v); return mul(C, (e < 0.04 ? 0.72 : e < 0.1 ? 0.92 : 1) * (0.97 + 0.05 * sin(u * 11 + v * 7 + s.seed))); });
  m.grid(nu, nv, false, (u, v) => at(u, v, -0.0012), () => mul(C, 0.78), true);
}

/** Strich auf dem Blatt entlang von Punkten (u, v) */
export function inkInto(m: Mesh, s: SheetSpec, pts: [number, number][], r: number, c: RGB, x = 0, y = 0, z = 0, ry = 0): void {
  const ca = cos(ry), sa = sin(ry), P = pts.map(([u, v]) => { const px = (u - 0.5) * s.w, pz = (0.5 - v) * s.d; return [x + px * ca + pz * sa, y + sheetY(s, u, v) + 0.0012, z - px * sa + pz * ca] as V3; });
  for (let i = 0; i < P.length - 1; i++) {
    const [a, b] = [P[i], P[i + 1]], dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1, nx = (-dz / l) * r, nz = (dx / l) * r;
    m.tri([a[0] + nx, a[1], a[2] + nz], [b[0] + nx, b[1], b[2] + nz], [b[0] - nx, b[1], b[2] - nz], c);
    m.tri([a[0] + nx, a[1], a[2] + nz], [b[0] - nx, b[1], b[2] - nz], [a[0] - nx, a[1], a[2] - nz], c);
  }
}

export function writingInto(m: Mesh, s: SheetSpec, lines: number, v0: number, v1: number, c: RGB, x = 0, y = 0, z = 0, ry = 0): void {
  const rnd = mulberry32(s.seed * 19 + 3);
  for (let i = 0; i < lines; i++) {
    const v = v0 + ((v1 - v0) * i) / max(1, lines - 1);
    let u = 0.13;
    const end = i === lines - 1 ? 0.5 : 0.84 + rnd() * 0.04;
    while (u < end) { const w = 0.03 + rnd() * 0.075, k = max(2, Math.round(w / 0.014)); inkInto(m, s, Array.from({ length: k + 1 }, (_, q) => [min(0.88, u + (w * q) / k), v + (q % 2 ? 0.0075 : -0.0045)] as [number, number]), 0.0009, c, x, y, z, ry); u += w + 0.022; }
  }
}

/** Siegel: unregelmäßiger Wachsrand, geprägte Mitte mit Eichenblatt */
export function sealInto(m: Mesh, x: number, y: number, z: number, r: number, color: RGB, ribbon?: RGB): void {
  if (ribbon) for (const s of [1, -1]) for (const f of [false, true]) m.grid(2, 5, false, (u, v) => [x + s * (0.004 + v * r * 0.75) + (u - 0.5) * r * 0.62, y + 0.0012 + 0.002 * sin(v * 5) + (f ? -0.0006 : 0), z + r * 0.4 + v * r * 2.3 - (abs(u - 0.5) < 0.1 && v > 0.9 ? r * 0.3 : 0)], (u) => mul(ribbon, abs(u - 0.5) < 0.1 ? 1.15 : 0.9), !f);
  const R = (a: number): number => r * (1 + 0.06 * sin(a * 3 + 1) + 0.045 * sin(a * 7));
  m.grid(26, 6, true, (u, _v, _i, j) => { const a = u * TAU, q = [1, 1.02, 0.94, 0.8, 0.74, 0.4, 0][j], h = [0, 0.45, 1, 0.92, 0.55, 0.55, 0.55][j]; return [x + cos(a) * R(a) * q, y + h * r * 0.26, z + sin(a) * R(a) * q]; }, (_u, v) => mul(color, v < 0.25 ? 0.75 : v < 0.55 ? 1.25 : 0.95), true);
  for (let i = 0; i < 5; i++) { const a = -PI / 2 + (i - 2) * 0.62; m.tube([[x, y + r * 0.16, z + r * 0.42], [x + cos(a) * r * 0.3, y + r * 0.185, z + r * 0.1 + sin(a) * r * 0.3], [x + cos(a) * r * 0.58, y + r * 0.16, z + r * 0.05 + sin(a) * r * 0.55]], [r * 0.03, r * 0.085, r * 0.03], 5, mul(color, 1.3)); }
}

export function envelopeGeo(paper: string, wax: string): THREE.BufferGeometry {
  return cached(`envelope:${paper}|${wax}`, () => {
    const m = new Mesh(), P = rgb(paper), W = 0.105, D = 0.068, h = 0.0075;
    m.grid(8, 6, false, (u, v) => [(u - 0.5) * 2 * W, h + 0.0015 * sin(u * PI) * sin(v * PI), (0.5 - v) * 2 * D], (u, v) => mul(P, min(u, v, 1 - u, 1 - v) < 0.05 ? 0.86 : 0.97 + 0.04 * sin(u * 9 + v * 13)));
    m.grid(4, 1, true, (u, v) => { const i = Math.round(u * 4) % 4, c = [[1, 1], [-1, 1], [-1, -1], [1, -1]][i]; return [c[0] * W, v * h, c[1] * D]; }, () => mul(P, 0.7), true);
    // Laschen: drei gefaltete, darüber die spitze Verschlusslasche
    const flap = (a: V3, b: V3, t: V3, f: number): void => { const n = 6; for (let i = 0; i < n; i++) { const q0 = i / n, q1 = (i + 1) / n, L = (q: number, e: number): V3 => { const s0 = a.map((c, k) => c + (t[k] - c) * q), s1 = b.map((c, k) => c + (t[k] - c) * q); return s0.map((c, k) => c + (s1[k] - c) * e) as V3; }; m.tri(L(q0, 0), L(q0, 1), L(q1, 1), mul(P, f)); m.tri(L(q0, 0), L(q1, 1), L(q1, 0), mul(P, f)); } };
    const y = h + 0.0016;
    flap([-W, y, -D], [-W, y, D], [-0.018, y + 0.0014, 0], 0.93);
    flap([W, y, D], [W, y, -D], [0.018, y + 0.0014, 0], 0.93);
    flap([-W, y + 0.0004, D], [W, y + 0.0004, D], [0, y + 0.0022, -0.004], 0.98);
    flap([W, y + 0.0012, -D], [-W, y + 0.0012, -D], [0, y + 0.0042, 0.018], 1.03);
    for (const s of [1, -1]) m.tube([[s * W, y + 0.0014, -D], [0, y + 0.0042, 0.018]], 0.0007, 3, mul(P, 0.62));
    sealInto(m, 0, h + 0.0045, 0.012, 0.021, rgb(wax));
    return m.build();
  });
}

export type Paper = 'copy' | 'archive' | 'rubbing_stone' | 'rubbing_tablet' | 'orders' | 'sketch';

const RUNES: [number, number][][] = [[[0, 0], [0, 1], [0.6, 0.75], [0, 0.5]], [[0, 0], [0, 1], [0.6, 0.6], [0.6, 0]], [[0, 0], [0.3, 1], [0.6, 0]], [[0.3, 0], [0.3, 1], [0, 0.7], [0.3, 1], [0.6, 0.7]], [[0, 0], [0.6, 1], [0, 1], [0.6, 0]], [[0, 0], [0, 1], [0.5, 0.8], [0, 0.6], [0.6, 0]]];

/** Lose Blätter und Bündel je Inhalt */
export function paperGeo(kind: Paper, color: string): THREE.BufferGeometry {
  return cached(`paper:${kind}|${color}`, () => {
    const m = new Mesh(), ink = rgb('#33261c');
    if (kind === 'copy') {
      for (let i = 0; i < 3; i++) sheetInto(m, { w: 0.2, d: 0.27, color, seed: i + 1, curl: i === 2 ? 0.02 : 0.004 }, i * 0.004, i * 0.0025, -i * 0.003, (i - 1) * 0.05);
      const s: SheetSpec = { w: 0.2, d: 0.27, color, seed: 3, curl: 0.02 };
      inkInto(m, s, [[0.28, 0.9], [0.4, 0.915], [0.5, 0.9], [0.6, 0.915], [0.72, 0.9]], 0.0026, rgb('#8a2a1e'), 0.008, 0.005, -0.006, 0.05);
      writingInto(m, s, 9, 0.82, 0.33, ink, 0.008, 0.005, -0.006, 0.05);
      sealInto(m, 0.03, 0.0075, 0.085, 0.017, rgb('#9a1e1a'), rgb('#2a4a7a'));
      sealInto(m, -0.045, 0.0075, 0.088, 0.015, rgb('#3e5a34'), rgb('#c8a040'));
    } else if (kind === 'archive') {
      const s: SheetSpec = { w: 0.18, d: 0.23, color: mixHex(color, '#c8ac74', 0.4), seed: 5, curl: 0.045 };
      sheetInto(m, s);
      writingInto(m, s, 10, 0.84, 0.24, rgb('#4a3626'));
      for (const v of [0.36, 0.66]) inkInto(m, s, [[0.02, v], [0.98, v]], 0.0007, rgb('#9a8054'));
      // aufgebrochenes Siegel
      sealInto(m, 0.05, 0.004, 0.088, 0.014, rgb('#7a1a16'));
    } else if (kind === 'rubbing_stone' || kind === 'rubbing_tablet') {
      const s: SheetSpec = { w: 0.26, d: 0.3, color, seed: 8, torn: true, curl: 0.035 }, B = rgb('#2c2a2c'), rnd = mulberry32(11);
      sheetInto(m, s);
      const inside = (u: number, v: number): boolean => (kind === 'rubbing_stone' ? ((u - 0.5) / 0.4) ** 2 + ((v - 0.5) / 0.42) ** 2 < 1 : abs(u - 0.5) < 0.37 && abs(v - 0.5) < 0.4);
      // schräge Kohlestriche, die das Relief aussparen
      const on = (u: number, v: number): boolean => {
        if (kind === 'rubbing_stone') { const x = (u - 0.5) * 0.26, y = (v - 0.5) * 0.3, r = Math.hypot(x, y), a = Math.atan2(y, x); const sp = ((r / 0.021 - a / TAU + 10) % 1); return r < 0.088 ? abs(sp - 0.5) < 0.17 : abs(r - 0.103) < 0.004; }
        const cu = (u - 0.2) / 0.105, cv = (v - 0.18) / 0.165, i = floor(cu), j = floor(cv);
        if (i < 0 || i > 5 || j < 0 || j > 3) return false;
        const rune = RUNES[(i * 5 + j * 3) % RUNES.length], px = (cu - i) * 0.95, py = (cv - j) / 0.78;
        return rune.some((a, k) => { const b = rune[k + 1]; if (!b) return false; const dx = b[0] - a[0], dy = b[1] - a[1], t = max(0, min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy))); return Math.hypot(px - a[0] - dx * t, (py - a[1] - dy * t) * 1.4) < 0.11; });
      };
      const N = 84;
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const u = (i + 0.5) / N, v = (j + 0.5) / N; if (!inside(u, v) || on(u, v) || rnd() < 0.12) continue; const k = 0.5 / N; inkInto(m, s, [[u - k * 1.15, v - k * 1.15], [u + k * 1.15, v + k * 1.15]], 0.0011, mixc(B, rgb(color), rnd() * 0.32)); }
    } else if (kind === 'orders') {
      const s: SheetSpec = { w: 0.2, d: 0.17, color, seed: 13, torn: true, curl: 0.05 }, R = rgb('#7a1c14');
      sheetInto(m, s);
      // Gekrakel: Schädel, Pfeil, Striche
      inkInto(m, s, [[0.245, 0.5], [0.24, 0.57], [0.195, 0.6], [0.18, 0.7], [0.21, 0.79], [0.3, 0.83], [0.39, 0.79], [0.42, 0.7], [0.405, 0.6], [0.36, 0.57], [0.355, 0.5], [0.245, 0.5]], 0.0024, R);
      for (const q of [0.252, 0.348]) for (let i = 0; i < 4; i++) inkInto(m, s, [[q - 0.026, 0.655 + i * 0.016], [q + 0.026, 0.66 + i * 0.016]], 0.0018, R);
      inkInto(m, s, [[0.286, 0.59], [0.3, 0.63], [0.314, 0.59]], 0.0018, R);
      for (const q of [0.272, 0.3, 0.328]) inkInto(m, s, [[q, 0.5], [q, 0.55]], 0.0016, R);
      inkInto(m, s, [[0.5, 0.62], [0.82, 0.66], [0.74, 0.75], [0.82, 0.66], [0.75, 0.56]], 0.0026, R);
      for (let i = 0; i < 6; i++) inkInto(m, s, [[0.18 + i * 0.11, 0.2 + 0.02 * (i % 2)], [0.2 + i * 0.11, 0.36 - 0.02 * (i % 3)]], 0.0024, i === 4 ? R : ink);
      for (const [u, v] of [[0.1, 0.9], [0.9, 0.88]]) { const p: V3 = [(u - 0.5) * s.w, sheetY(s, u, v) + 0.0012, (0.5 - v) * s.d]; ball(m, p[0], p[1], p[2], 0.005, 0.0012, 0.005, rgb('#1c120c'), 8, 3); }
    } else {
      const s: SheetSpec = { w: 0.2, d: 0.24, color, seed: 21, curl: 0.05 }, K = rgb('#3a3836');
      sheetInto(m, s);
      // Skizze: Steinkreis und Hügel, daneben der Kohlestift
      inkInto(m, s, Array.from({ length: 13 }, (_, i) => [0.1 + i * 0.066, 0.5 + 0.09 * sin(i * 0.5) + 0.02 * sin(i * 1.7)] as [number, number]), 0.0013, K);
      for (let i = 0; i < 6; i++) { const u = 0.2 + i * 0.11, v = 0.6 + 0.05 * sin(i * 1.05), h = 0.1 + 0.03 * (i % 2); inkInto(m, s, [[u - 0.022, v], [u - 0.018, v + h], [u + 0.02, v + h * 1.05], [u + 0.024, v]], 0.0016, K); }
      for (let i = 0; i < 14; i++) inkInto(m, s, [[0.2 + i * 0.045, 0.36], [0.17 + i * 0.045, 0.28 + 0.03 * sin(i)]], 0.0009, mixc(K, rgb(color), 0.35));
      const p0: V3 = [0.02, 0.0135, 0.075], p1: V3 = [0.118, 0.011, 0.02];
      const P = (t: number): V3 => [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t, p0[2] + (p1[2] - p0[2]) * t];
      m.tube([P(-0.02), P(0.06), P(0.12), P(0.6), P(1)], [0.001, 0.0055, 0.0072, 0.0076, 0.0062], 8, (t) => mul(rgb('#262422'), 0.8 + 0.5 * abs(sin(t * 23))));
      m.tube([P(0.5), P(0.95)], 0.0088, 9, rgb('#c8b48a'));
    }
    return m.build();
  });
}

const mixHex = (a: string, b: string, t: number): string => '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();

/** Leuchtende Schriftzeichen rund um eine Schriftrolle (Länge `len`, Radius 0.034, Mitte y = 0.032) */
export function scrollRunesGeo(len: number, color: string): THREE.BufferGeometry {
  return cached(`scrollrunes:${len}|${color}`, () => {
    const m = new Mesh(), C = rgb(color), R = 0.0355;
    for (const side of [-1, 1]) for (let i = 0; i < 9; i++) {
      const a0 = 0.35 + (i - 1) * 0.33, x0 = side * len * 0.27, rune = RUNES[(i * 2 + (side > 0 ? 3 : 0)) % RUNES.length];
      m.tube(rune.map(([u, v]) => { const a = a0 + (u - 0.3) * 0.3; return [x0 + (v - 0.5) * len * 0.17, 0.032 + sin(a) * R, cos(a) * R] as V3; }), 0.0012, 4, C);
    }
    for (const x of [-0.42, -0.14, 0.14, 0.42]) m.tube(Array.from({ length: 21 }, (_, i) => { const a = (i / 20) * TAU; return [x * len, 0.032 + sin(a) * R, cos(a) * R] as V3; }), 0.0009, 3, C);
    return m.build();
  });
}

// ───────────────────────────── Werkstoffe und Kleinzeug ─────────────────────────────

/** Kantiger Brocken aus ebenen Bruchflächen; `vein` durchzieht ihn heller */
export function chunkGeo(seed: number, color: string, vein = '', flat = 0.75, hue = 0.18, fine = true): THREE.BufferGeometry {
  return cached(`chunk:${seed}|${color}|${vein}|${flat}|${hue}|${fine}`, () => {
    const m = new Mesh(), rnd = mulberry32(seed * 101 + 9), C = rgb(color), V = vein ? rgb(vein) : C;
    // konvexer Körper: Kugel, an Zufallsebenen gekappt
    const planes = Array.from({ length: 17 }, () => ({ n: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(), d: 0.62 + rnd() * 0.3, c: 1 - hue / 2 + rnd() * hue }));
    planes.push({ n: new THREE.Vector3(0, -1, 0), d: 0.6, c: 0.7 });
    const nu = fine ? 28 : 13, nv = fine ? 18 : 8, dir = new THREE.Vector3();
    const hit = (u: number, v: number): { r: number; i: number } => { const a = u * TAU, b = (v - 0.5) * PI; dir.set(sin(a) * cos(b), sin(b), cos(a) * cos(b)); let r = 1, i = -1; planes.forEach((p, k) => { const q = dir.dot(p.n); if (q > 0.05 && p.d / q < r) { r = p.d / q; i = k; } }); return { r, i }; };
    m.grid(nu, nv, true, (u, v) => { const { r } = hit(u, v); return [dir.x * r, dir.y * r * flat + 0.6 * flat, dir.z * r]; }, (u, v, p) => { const { i } = hit(u, v), c = mul(C, i < 0 ? 1.1 : planes[i].c * (0.86 + 0.2 * dir.y)); if (!vein) return c; const w = sin(p[0] * 6 + sin(p[1] * 5 + seed) * 1.6 + p[2] * 3.4); return abs(w) < 0.24 ? V : c; });
    // Normalen je Bruchfläche
    const g = m.build().toNonIndexed(), N = g.attributes.position.count, P = g.attributes.position as THREE.BufferAttribute, nor = g.attributes.normal as THREE.BufferAttribute, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i < N; i += 3) {
      a.fromBufferAttribute(P, i); b.fromBufferAttribute(P, i + 1); c.fromBufferAttribute(P, i + 2);
      const n = b.clone().sub(a).cross(c.clone().sub(a));
      if (n.lengthSq() < 1e-14) n.set(0, 1, 0);
      n.normalize();
      const best = planes.reduce((q, p) => { const s = new THREE.Vector3(p.n.x, p.n.y / flat, p.n.z).normalize(), k = s.dot(n); return k > q.k ? { k, s } : q; }, { k: 0.93, s: n });
      for (let k = 0; k < 3; k++) nor.setXYZ(i + k, best.s.x, best.s.y, best.s.z);
    }
    return g;
  });
}

/** Münze (Radius 1, flach auf y = 0) mit Rand, Perlkranz und Kopf im Profil */
export function coinGeo(color: string): THREE.BufferGeometry {
  return cached(`coinB:${color}`, () => {
    const m = new Mesh(), C = rgb(color), N = 40;
    m.grid(N, 7, true, (u, _v, i, j) => { const a = u * TAU, r = [0.96, 1, 1, 0.96, 0.88, 0.85, 0.4, 0][j] * (j > 0 && j < 3 && i % 2 ? 0.985 : 1); return [cos(a) * r, [0, 0.03, 0.2, 0.235, 0.235, 0.19, 0.19, 0.19][j], sin(a) * r]; }, (_u, v) => mul(C, [0.6, 0.75, 0.9, 1.25, 1.15, 0.72, 0.86, 0.86][Math.round(v * 7)]), true);
    const face: [number, number][] = [[-0.05, 0.55], [-0.32, 0.5], [-0.42, 0.42], [-0.3, 0.28], [-0.38, 0.02], [-0.3, -0.3], [-0.08, -0.46], [0.16, -0.42], [0.3, -0.24], [0.33, -0.08], [0.45, 0.06], [0.33, 0.1], [0.34, 0.2], [0.24, 0.3], [0.1, 0.3], [0.12, 0.46]];
    m.grid(face.length, 3, true, (_u, _v, i, j) => [face[i % face.length][0] * [1, 0.92, 0.5, 0][j], [0.19, 0.25, 0.3, 0.31][j], -face[i % face.length][1] * [1, 0.92, 0.5, 0][j]], (_u, v) => mul(C, 0.8 + 0.45 * v));
    for (let i = 0; i < 18; i++) { const a = (i / 18) * TAU; ball(m, cos(a) * 0.74, 0.195, sin(a) * 0.74, 0.045, 0.04, 0.045, mul(C, 1.15), 5, 3); }
    return m.build();
  });
}

/** Muschel, aufgeklappt; Perle gesondert */
export function shellGeo(): THREE.BufferGeometry {
  return cached('shellB', () => {
    const m = new Mesh(), out = rgb('#3a3a44'), lite = rgb('#8a8478'), nacre = rgb('#e6e0ea');
    const half = (tilt: number, flipZ: number): void => {
      const P = (u: number, v: number, k: number): V3 => {
        const a = (u - 0.5) * PI * 1.18, L = 0.082 * (1 - 0.1 * abs(u - 0.5)), r = L * v, w = 1 + 0.018 * sin(v * 44), d = 0.021 * sin(min(1, v) * PI) ** 0.75 * k;
        const x = sin(a) * r * 0.92 * w, z = cos(a) * r - 0.034, y = -d + 0.0225;
        return [x, 0.0015 + y * cos(tilt) + (z + 0.034) * sin(tilt), flipZ * ((z + 0.034) * cos(tilt) - y * sin(tilt)) - 0.03];
      };
      m.grid(18, 12, false, (u, v) => P(u, v, 1), (u, v) => mixc(out, lite, 0.5 * abs(sin(v * 40)) + 0.25 * (u > 0.4 && u < 0.6 ? 1 : 0)), flipZ > 0);
      m.grid(18, 12, false, (u, v) => { const p = P(u, v, 0.82); return [p[0], p[1] + 0.0016, p[2]]; }, (u, v) => (v > 0.95 ? mul(out, 1.4) : mixc(nacre, [0.72, 0.78, 0.98], 0.3 + 0.3 * sin(u * 9 + v * 11))), flipZ < 0);
    };
    half(0, 1);
    half(1.02, 1);
    for (let i = 0; i < 6; i++) ball(m, (i - 2.5) * 0.0085, 0.022, -0.031, 0.0055, 0.0055, 0.0055, mul(out, 0.85), 6, 4);
    return m.build();
  });
}

/** Bernstein: rundgeschliffener Tropfen mit eingeschlossener Mücke */
export function amberGeo(color: string): THREE.BufferGeometry {
  return cached(`amber:${color}`, () => {
    const m = new Mesh(), C = rgb(color);
    m.grid(24, 16, true, (u, v) => { const a = u * TAU, b = (v - 0.5) * PI, r = cos(b) * (1 + 0.09 * sin(a * 2 + 0.7) + 0.05 * sin(a * 3 + b * 2)); return [sin(a) * r * 0.05, max(0, 0.03 + sin(b) * 0.032), cos(a) * r * 0.038 - 0.006 * sin(b)]; }, (u, v) => { const a = u * TAU, g = 0.5 + 0.5 * sin(a + 0.8 + v * 2); return mixc(mul(C, 0.5 + 0.55 * v), rgb('#ffe08a'), 0.55 * g * smooth(0.35, 0.9, v) + 0.1 * sin(a * 5 + v * 17)); });
    const D = rgb('#4a2410');
    m.tube([[-0.01, 0.0605, 0.004], [0, 0.063, 0.002], [0.009, 0.0615, 0]], [0.0018, 0.0028, 0.0012], 5, D);
    for (const s of [1, -1]) for (let i = 0; i < 3; i++) m.tube([[-0.004 + i * 0.004, 0.0622, 0.002], [-0.007 + i * 0.006, 0.0612, 0.002 + s * 0.009]], 0.0006, 3, D);
    return m.build();
  });
}

export function glassBeadGeo(color: string): THREE.BufferGeometry {
  return cached(`bead:${color}`, () => {
    const m = new Mesh(), C = rgb(color), W = rgb('#f0f6ff'), R = 0.026, r = 0.017;
    m.grid(40, 16, true, (u, v) => { const a = u * TAU, b = v * TAU; return [cos(a) * (R + r * cos(b)), r * 1.02 + sin(b) * r, sin(a) * (R + r * cos(b))]; }, (u, v) => { const w = sin(u * TAU * 5 + sin(v * TAU) * 2.2); const c = w > 0.72 ? W : mul(C, 0.6 + 0.55 * (0.5 + 0.5 * sin(v * TAU))); return mixc(c, [1, 1, 1], 0.75 * exp(-(((u - 0.62) / 0.05) ** 2) - (((v - 0.17) / 0.05) ** 2))); }, true);
    // Lederschnur durch die Bohrung
    m.tube([[-0.07, 0.003, 0.03], [-0.045, 0.004, 0.012], [-0.012, 0.012, 0.002], [0.0, 0.022, 0], [0.012, 0.012, -0.004], [0.05, 0.004, -0.02], [0.075, 0.003, -0.012]], 0.0026, 5, rgb('#6a4428'));
    return m.build();
  });
}

export function leatherRollGeo(color: string): THREE.BufferGeometry {
  return cached(`leatherroll:${color}`, () => {
    const m = new Mesh(), C = rgb(color), L = 0.26, turns = 2.6, N = 60, S = (t: number): [number, number] => { if (t < 0.36) { const q = t / 0.36; return [0.15 - q * 0.15, 0.004 + 0.006 * sin(q * 7) * (1 - q)]; } const q = (t - 0.36) / 0.64, a = -PI / 2 - q * turns * TAU, r = 0.036 * (1 - 0.68 * q); return [cos(a) * r * -1 * -1, 0.0395 + sin(a) * r]; };
    for (const f of [false, true]) m.grid(12, N, false, (u, v) => { const [z, y] = S(v), e = u < 0.01 || u > 0.99 ? 0.006 * sin(v * 23) : 0; return [(u - 0.5) * L * (1 - 0.06 * (1 - v) * sin(v * 9 + 1)) + e, max(0.001, y) + (f ? 0 : 0.0016), z]; }, (u, v) => mul(f ? mixc(C, rgb('#d8b48a'), 0.55) : C, 0.86 + 0.16 * sin(u * 17 + v * 11) * sin(u * 5 - v * 23) - (u < 0.03 || u > 0.97 ? 0.2 : 0)), f);
    for (const x of [-0.065, 0.065]) m.tube(Array.from({ length: 23 }, (_, i) => { const a = (i / 22) * TAU; return [x, 0.0395 + sin(a) * 0.0395, cos(a) * 0.0395] as V3; }), 0.0032, 5, rgb('#c8a870'));
    return m.build();
  });
}

/** Vlies: eingerollte Lockenwolle mit Kordel */
export function fleeceGeo(color: string, dark: string): THREE.BufferGeometry {
  return cached(`fleece:${color}|${dark}`, () => {
    const m = new Mesh(), rnd = mulberry32(41), C = rgb(color), D = rgb(dark), NU = 66, NV = 54;
    // Locken: Kuppen mit Spiralrille auf versetzten Reihen, an den Kordeln eingeschnürt
    const cells = Array.from({ length: 15 }, (_, j) => Array.from({ length: 16 }, (_, i) => ({ u: (i + (j % 2) * 0.5 + (rnd() - 0.5) * 0.45) / 16, v: (j + 0.5 + (rnd() - 0.5) * 0.4) / 15, r: 0.85 + rnd() * 0.35, o: rnd() * TAU, t: 0.9 + rnd() * 0.18 }))).flat();
    const wool = (u: number, v: number): { h: number; t: number } => {
      let h = 0, t = 1;
      for (const c of cells) { let du = abs(u - c.u) % 1; if (du > 0.5) du = 1 - du; const x = (du * 16) / c.r, y = ((v - c.v) * 15) / c.r, d = Math.hypot(x, y); if (d > 1.1) continue; const k = sqrt(max(0, 1 - (d / 1.1) ** 2)) * (0.84 + 0.16 * cos(Math.atan2(y, x) + c.o - d * 7)); if (k > h) { h = k; t = c.t; } }
      return { h, t };
    };
    m.grid(NU, NV, true, (u, v) => { const a = u * TAU, x = (v - 0.5) * 0.3, tie = 1 - 0.2 * exp(-(((abs(x) - 0.07) / 0.011) ** 2)), e = min(1, sin(max(0.004, min(0.996, v)) * PI) ** 0.3), r = (0.054 * e + 0.0145 * wool(u, v).h * min(1, e * 1.3)) * tie; return [x, max(0.0008, 0.064 + sin(a) * r), cos(a) * r]; }, (u, v) => { const w = wool(u, v), x = (v - 0.5) * 0.3; return mul(mixc(D, C, smooth(0.15, 0.85, w.h)), w.t * (0.72 + 0.32 * w.h) * (abs(abs(x) - 0.07) < 0.012 ? 0.75 : 1)); }, true);
    for (const x of [-0.07, 0.07]) m.tube(Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * TAU; return [x, max(0.0036, 0.064 + sin(a) * 0.058), cos(a) * 0.058] as V3; }), 0.0036, 5, rgb('#a8844c'));
    return m.build();
  });
}

/** Spinnenseide auf einem Wickelholz */
export function silkGeo(color: string, dark: string): THREE.BufferGeometry {
  return cached(`silk:${color}|${dark}`, () => {
    const m = new Mesh(), C = rgb(color), D = rgb(dark), pts: V3[] = [];
    for (let i = 0; i <= 420; i++) { const t = i / 420, a = t * TAU * 24, x = 0.052 * sin(t * TAU * 5.3), r = 0.034 * (1 - 0.36 * (x / 0.052) ** 2) * (0.92 + 0.08 * t); pts.push([x, 0.037 + sin(a) * r, cos(a) * r]); }
    m.grid(18, 10, true, (u, v) => { const a = u * TAU, x = (v - 0.5) * 0.116, r = 0.0325 * (1 - 0.38 * (x / 0.052) ** 2); return [x, 0.037 + sin(a) * r, cos(a) * r]; }, () => mul(D, 0.95), true);
    m.tube(pts, 0.0017, 3, (t) => mixc(D, C, 0.45 + 0.55 * abs(sin(t * 190))));
    for (const s of [1, -1]) { m.tube([[s * 0.05, 0.037, 0], [s * 0.085, 0.037, 0]], [0.009, 0.0065], 8, rgb('#7a5a3a')); ball(m, s * 0.088, 0.037, 0, 0.007, 0.0095, 0.0095, rgb('#8a6844'), 8, 6); }
    for (let i = 0; i < 4; i++) m.tube([[-0.02 + i * 0.012, 0.012, 0.03], [-0.03 + i * 0.025, 0.004, 0.06], [-0.05 + i * 0.04, 0.0016, 0.09 + 0.012 * (i % 2)]], 0.0009, 3, C);
    return m.build();
  });
}

export function lockpicksGeo(steel: string, leather: string): { roll: THREE.BufferGeometry; tools: THREE.BufferGeometry } {
  const roll = cached(`pickroll:${leather}`, () => {
    const m = new Mesh(), C = rgb(leather);
    m.grid(22, 10, false, (u, v) => [(u - 0.5) * 0.25, 0.004 + 0.0022 * sin(u * 40) * (v < 0.6 ? 1 : 0.2) + 0.018 * max(0, u - 0.86) ** 0.7, (0.5 - v) * 0.17], (u, v) => mul(C, min(u, v, 1 - u, 1 - v) < 0.05 ? 0.62 : abs(v - 0.56) < 0.05 ? 0.7 : 1.05));
    // aufgenähte Tasche mit Schlaufen
    m.grid(28, 4, false, (u, v) => [(u - 0.46) * 0.215, 0.0085 + 0.0055 * abs(sin(u * PI * 7)) * (0.6 + 0.4 * v), 0.075 - v * 0.075], (u, v) => mul(C, abs(sin(u * PI * 7)) < 0.25 ? 0.5 : v > 0.9 ? 0.75 : 1.18));
    m.tube([[0.122, 0.02, 0], [0.15, 0.008, 0.02], [0.172, 0.003, 0.055]], 0.0025, 5, rgb('#c8a870'));
    return m.build();
  });
  const tools = cached(`picks:${steel}`, () => {
    const m = new Mesh(), S = rgb(steel);
    for (let i = 0; i < 7; i++) {
      const x = (i + 0.5 - 3.22) * 0.0305 - 0.004, l = 0.05 + 0.014 * ((i * 3) % 4) / 3, y = 0.0135, tip: V3[] = i % 4 === 0 ? [[x, y, -l], [x + 0.007, y, -l - 0.004]] : i % 4 === 1 ? [[x, y, -l], [x + 0.004, y, -l - 0.005], [x, y, -l - 0.01], [x + 0.004, y, -l - 0.015]] : i % 4 === 2 ? [[x, y, -l], [x - 0.0075, y, -l - 0.001], [x - 0.0075, y, -l + 0.006]] : [[x, y, -l], [x, y, -l - 0.012]];
      m.tube([[x, y, 0.045], [x, y, 0.0], ...tip], i % 2 ? 0.0021 : 0.0027, 5, mul(S, 0.9 + 0.2 * (i % 3) / 2));
    }
    return m.build();
  });
  return { roll, tools };
}

export type KeyKind = 'mine' | 'cage';

export function keyGeo(kind: KeyKind, color: string): THREE.BufferGeometry {
  return cached(`key:${kind}|${color}`, () => {
    const m = new Mesh(), C = rgb(color), y = 0.0095, hi = mul(C, 1.25);
    const box = (x0: number, x1: number, z0: number, z1: number, h: number, c: RGB): void => { const P = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]; m.grid(4, 3, true, (_u, _v, i, j) => { const [x, z] = P[i % 4], cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, q = j === 0 || j === 3 ? 0.9 : 1; return [cx + (x - cx) * q, y + [-h, -h * 0.75, h * 0.75, h][j], cz + (z - cz) * q]; }, () => c, true); m.tri([x0, y + h, z1], [x1, y + h, z1], [x1, y + h, z0], mul(c, 1.1)); m.tri([x0, y + h, z1], [x1, y + h, z0], [x0, y + h, z0], mul(c, 1.1)); };
    // Schaft mit Ringen
    m.tube([[-0.042, y, 0], [0.095, y, 0], [0.1, y, 0]], [0.0062, 0.0056, 0.0036], 9, C);
    for (const x of [-0.04, -0.03, 0.05]) m.tube([[x - 0.0035, y, 0], [x, y, 0], [x + 0.0035, y, 0]], [0.0068, 0.0092, 0.0068], 10, hi);
    if (kind === 'mine') {
      // Reide aus drei Schlaufen, Bart mit Stufen
      for (let k = -1; k <= 1; k++) { const a = PI + k * 1.15, cx = -0.066 + cos(a) * 0.017 * (k ? 0.7 : 1.15), cz = sin(a) * 0.026; m.tube(ring(0.0165, y, 22, cx, cz), 0.0045, 7, k ? C : hi); }
      box(0.066, 0.094, 0.004, 0.034, 0.0036, C);
      box(0.0735, 0.0785, 0.03, 0.042, 0.0036, hi);
      box(0.0865, 0.0935, 0.03, 0.039, 0.0036, hi);
      m.tube([[0.08, y + 0.004, 0.018], [0.0801, y + 0.0041, 0.018]], 0.0042, 8, mul(C, 0.25));
    } else {
      // grober Eisenring mit Lederband, einfacher Bart
      m.tube(ring(0.0265, y, 26, -0.068, 0, 0.86), 0.0055, 7, C);
      box(0.07, 0.08, 0.004, 0.031, 0.0042, C);
      box(0.0875, 0.0955, 0.004, 0.025, 0.0042, C);
      m.tube([[-0.092, y + 0.006, 0.0], [-0.108, 0.009, 0.014], [-0.13, 0.004, 0.02], [-0.148, 0.003, 0.034]], [0.003, 0.0034, 0.0034, 0.002], 5, rgb('#7a4a2a'));
      m.tube([[-0.092, y + 0.006, 0.0], [-0.112, 0.008, -0.006], [-0.135, 0.004, -0.004]], [0.003, 0.0034, 0.002], 5, rgb('#6a3e22'));
    }
    return m.build();
  });
}

/** Radbeschlag: Nabenring mit vier Laschen, Nieten und Achsnagel */
export function wheelFittingGeo(color: string): THREE.BufferGeometry {
  return cached(`wfit:${color}`, () => {
    const m = new Mesh(), C = rgb(color), hi = mul(C, 1.2);
    m.grid(40, 9, true, (u, _v, _i, j) => { const a = u * TAU, r = [0.078, 0.098, 0.1, 0.1, 0.098, 0.086, 0.078, 0.076, 0.076, 0.078][j], y = [0.001, 0.001, 0.004, 0.034, 0.038, 0.04, 0.038, 0.034, 0.004, 0.001][j]; return [cos(a) * r, y, sin(a) * r]; }, (u, v) => mul(C, (0.75 + 0.35 * min(1, v * 1.4)) * (0.95 + 0.07 * sin(u * 70))), true);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.4, ca = cos(a), sa = sin(a), R = (l: number, y: number, w: number): V3 => [ca * l - sa * w, y, sa * l + ca * w];
      m.grid(4, 8, false, (u, v) => { const l = 0.096 + v * 0.062, w = (u - 0.5) * 0.034 * (v > 0.8 ? 1 - (v - 0.8) * 3.4 : 1); return R(l, 0.0225 + 0.002 * cos((u - 0.5) * 3), w); }, (u) => mul(C, u < 0.1 || u > 0.9 ? 0.72 : 1.08));
      m.grid(4, 8, false, (u, v) => { const l = 0.096 + v * 0.062, w = (u - 0.5) * 0.034 * (v > 0.8 ? 1 - (v - 0.8) * 3.4 : 1); return R(l, 0.016, w); }, () => mul(C, 0.55), true);
      for (const l of [0.112, 0.138]) { const p = R(l, 0.0245, 0); m.grid(8, 3, true, (u, v) => { const b = u * TAU, e = v * 1.57; return [p[0] + cos(b) * cos(e) * 0.0058, p[1] + sin(e) * 0.0046, p[2] + sin(b) * cos(e) * 0.0058]; }, () => hi, true); }
    }
    m.tube([[-0.02, 0.006, 0.05], [0.03, 0.006, -0.012], [0.05, 0.007, -0.038]], [0.0022, 0.0058, 0.0062], 7, mul(C, 0.9));
    m.tube([[0.044, 0.008, -0.046], [0.06, 0.008, -0.034]], 0.0078, 8, hi);
    return m.build();
  });
}

/** Keil mit Schlagkopf, entlang X, Spitze +X; Runen gesondert über `wedgeRunesGeo` */
export function wedgeGeo(color: string, edge: string, L = 0.15, W = 0.045, H = 0.042): THREE.BufferGeometry {
  return cached(`wedge:${color}|${edge}|${L}|${W}|${H}`, () => {
    const m = new Mesh(), C = rgb(color), E = rgb(edge), N = 20;
    const R: [number, number, number][] = [[-0.5, 0.86, 0.9], [-0.485, 1.12, 1.16], [-0.44, 1.14, 1.18], [-0.41, 1, 1], [-0.1, 0.98, 0.76], [0.3, 0.98, 0.36], [0.5, 0.94, 0.05]];
    m.grid(N, R.length - 1, true, (u, _v, _i, j) => { const a = u * TAU, c = cos(a), s = sin(a), q = 1 / (abs(c) ** 7 + abs(s) ** 7) ** (1 / 7), [x, w, h] = R[j]; return [x * L, (H / 2) * 1.18 + s * q * (H / 2) * h - (H / 2) * (1 - h) * 0.35, c * q * (W / 2) * w]; }, (_u, v) => (v < 0.4 ? E : mul(mixc(C, [1, 1, 1], v > 0.95 ? 0.4 : 0), 0.85 + 0.3 * v)), true);
    m.grid(N, 1, true, (u, v) => { const a = u * TAU, c = cos(a), s = sin(a), q = (1 - v) / (abs(c) ** 7 + abs(s) ** 7) ** (1 / 7); return [-0.5 * L - 0.002 * v, (H / 2) * 1.18 + s * q * (H / 2) * 0.9, c * q * (W / 2) * 0.86]; }, () => mul(E, 1.2));
    return m.build();
  });
}

export function wedgeRunesGeo(color: string, L = 0.15, H = 0.042, n = 3, seed = 0): THREE.BufferGeometry {
  return cached(`wedgeR:${color}|${L}|${H}|${n}|${seed}`, () => {
    const m = new Mesh(), C = rgb(color);
    for (let i = 0; i < n; i++) {
      const x0 = -0.3 * L + (i * 0.52 * L) / n, rune = RUNES[(i * 2 + seed) % RUNES.length];
      const Y = (x: number): number => { const t = x / L, h = t < -0.1 ? 1 - ((t + 0.41) / 0.31) * 0.24 : 0.76 - ((t + 0.1) / 0.4) * 0.4; return (H / 2) * 1.18 + (H / 2) * h - (H / 2) * (1 - h) * 0.35 + 0.0006; };
      m.tube(rune.map(([u, v]) => { const x = x0 + u * L * 0.12; return [x, Y(x), (0.5 - v) * H * 0.62] as V3; }), 0.0014, 4, C);
    }
    return m.build();
  });
}

/** Beinernes Mahlgut: Schälchen aus Leinen mit Knochenstaub und Splittern */
export function boneDustGeo(color: string, dark: string): THREE.BufferGeometry {
  return cached(`bdust:${color}|${dark}`, () => {
    const m = new Mesh(), C = rgb(color), D = rgb(dark), cloth = rgb('#6a5a48'), rnd = mulberry32(23);
    m.grid(36, 8, true, (u, v) => { const a = u * TAU, r = 0.115 * v * (1 + 0.07 * sin(a * 5)); return [cos(a) * r, 0.003 + 0.034 * smooth(0.55, 1, v) * (0.6 + 0.4 * sin(a * 5 + 1)) + 0.002 * sin(a * 11), sin(a) * r]; }, (u, v) => mul(cloth, (v > 0.93 ? 0.7 : 1) * (0.9 + 0.12 * sin(u * 60))), true);
    m.grid(26, 8, true, (u, v) => { const a = u * TAU, r = 0.07 * (1 - v) * (1 + 0.06 * sin(a * 4 + 1)); return [sin(a) * r, 0.006 + 0.036 * smooth(0, 1, v) + 0.0015 * sin(a * 9 + v * 20), cos(a) * r]; }, (u, v) => mul(mixc(D, C, 0.6 + 0.4 * v), 0.94 + 0.1 * sin(u * 90 + v * 50)));
    for (let i = 0; i < 11; i++) { const a = rnd() * TAU, r = 0.015 + rnd() * 0.05, l = 0.016 + rnd() * 0.02, b = rnd() * TAU, y = 0.012 + 0.03 * (1 - r / 0.07); m.tube([[cos(a) * r, y, sin(a) * r], [cos(a) * r + cos(b) * l, y + 0.006, sin(a) * r + sin(b) * l]], [0.0036, 0.0016], 5, mul(C, 1.08)); }
    return m.build();
  });
}

/** Kuhglocke mit Bügel, Klöppel und Lederriemen, liegt auf der Seite */
export function sheepBellGeo(metal: string): THREE.BufferGeometry {
  return cached(`sbell:${metal}`, () => {
    const m = new Mesh(), C = rgb(metal), sq = (a: number): number => 1 / (abs(cos(a)) ** 3.4 + abs(sin(a)) ** 3.4) ** (1 / 3.4);
    const P: [number, number][] = [[0.052, 0], [0.056, 0.004], [0.05, 0.012], [0.044, 0.04], [0.038, 0.072], [0.031, 0.094], [0.016, 0.104], [0, 0.106]], p = smoothProfile(P, 3);
    m.grid(32, p.length - 1, true, (u, _v, _i, j) => { const a = u * TAU, k = sq(a); return [sin(a) * p[j][0] * k, p[j][1], cos(a) * p[j][0] * 0.74 * k]; }, (u, v) => mul(C, (v < 0.16 ? 1.2 : 0.82 + 0.25 * v) * (0.94 + 0.08 * sin(u * 31 + v * 17))));
    m.grid(32, 8, true, (u, v) => { const a = u * TAU, j = Math.round((1 - v) * (p.length - 1)), k = sq(a) * 0.92; return [sin(a) * p[j][0] * k, p[j][1] - 0.003, cos(a) * p[j][0] * 0.74 * k]; }, (_u, v) => mul(C, 0.22 + 0.3 * v));
    m.tube([[-0.017, 0.1, 0], [-0.015, 0.122, 0], [0, 0.131, 0], [0.015, 0.122, 0], [0.017, 0.1, 0]], 0.0042, 7, mul(C, 0.8));
    m.tube([[0, 0.09, 0], [0.004, 0.04, 0.004], [0.007, 0.006, 0.008]], [0.0024, 0.0026, 0.0034], 6, mul(C, 0.6));
    ball(m, 0.0075, -0.002, 0.009, 0.0098, 0.0118, 0.0098, mul(C, 0.7), 10, 7);
    for (const s of [1, -1]) for (const y of [0.03, 0.06]) ball(m, s * 0.0455 * (1 - y * 2.2), y, 0, 0.0036, 0.0036, 0.0036, mul(C, 1.3), 7, 4);
    return m.build();
  });
}

/** Bandschlaufe (Riemen) flach auf dem Boden entlang von Punkten, mit Naht */
export function strapGeo(key: string, pts: V3[], w: number, color: string): THREE.BufferGeometry {
  return cached(`strap:${key}|${w}|${color}`, () => {
    const m = new Mesh(), C = rgb(color), curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), N = pts.length * 6;
    const fr = Array.from({ length: N + 1 }, (_, i) => ({ p: curve.getPoint(i / N), t: curve.getTangent(i / N) }));
    m.grid(8, N, true, (u, _v, _i, j) => { const a = u * TAU + PI / 8, { p, t } = fr[j], sx = -t.z, sz = t.x, l = Math.hypot(sx, sz) || 1, c = Math.sign(cos(a)) * abs(cos(a)) ** 0.4 * (w / 2), h = Math.sign(sin(a)) * abs(sin(a)) ** 0.6 * 0.0028; return [p.x + (sx / l) * c, p.y + h, p.z + (sz / l) * c]; }, (u, v) => mul(C, (u > 0.1 && u < 0.3 ? 1.1 : 0.72) * (0.95 + 0.06 * sin(v * 80))), true);
    return m.build();
  });
}

/** Fass aus Dauben; Reifen gesondert */
export function kegGeo(color: string): THREE.BufferGeometry {
  return cached(`keg:${color}`, () => {
    const m = new Mesh(), C = rgb(color), H = 0.31, r = (y: number): number => 0.118 + 0.028 * sin((y / H) * PI), S = 14, rnd = mulberry32(6), tone = Array.from({ length: S }, () => 0.84 + rnd() * 0.32);
    m.grid(S * 4, 12, true, (u, v) => { const a = u * TAU, f = (u * S) % 1, y = v * H, g = f < 0.13 || f > 0.87 ? 0.965 : 1; return [sin(a) * r(y) * g, y, cos(a) * r(y) * g]; }, (u, v) => { const f = (u * S) % 1; return mul(C, (f < 0.13 || f > 0.87 ? 0.4 : tone[floor(u * S) % S]) * (0.94 + 0.08 * sin(v * 21 + floor(u * S) * 2))); });
    for (const top of [1, 0]) {
      const y0 = top ? H : 0, yd = top ? H - 0.014 : 0.014, f = top === 0;
      m.grid(S * 4, 2, true, (u, _v, _i, j) => { const a = u * TAU, q = [1, 0.93, 0.93][j]; return [sin(a) * r(y0) * q, [y0, y0, yd][j], cos(a) * r(y0) * q]; }, (_u, v) => mul(C, v > 0.6 ? 0.55 : 1.05), f);
      m.grid(24, 12, false, (u, v) => { const x = (u - 0.5) * 2, z = (0.5 - v) * 2, k = Math.hypot(x, z) || 1, q = max(abs(x), abs(z)) / k, R = r(y0) * 0.93; return [x * q * R, yd, z * q * R]; }, (u) => mul(C, abs((u * 6) % 1 - 0.5) > 0.44 ? 0.42 : 0.86 + 0.16 * tone[floor(u * 6) % S]), f);
    }
    return m.build();
  });
}

/**
 * Laute: Hals nach +X, Decke nach oben bei y = 0, gewölbter Spankorpus darunter. `detail` 0 grob, 1 mittel, 2 fein.
 * Länge 0.81 m; dieselbe Geometrie hängt auf dem Rücken der Figuren.
 */
export function luteGeo(wood: string, dark: string, detail: 0 | 1 | 2 = 2): THREE.BufferGeometry {
  return cached(`lute:${wood}|${dark}|${detail}`, () => {
    const m = new Mesh(), C = rgb(wood), D = rgb(dark), top = mixc(C, rgb('#f0d49a'), 0.62), L = 0.42, W = 0.3, fine = detail === 2, bone = rgb('#efe6d0');
    const half = (t: number): number => (W / 2) * (t < 0.4 ? sqrt(max(0, 1 - ((0.4 - t) / 0.4) ** 2)) : 1 - 0.86 * ((t - 0.4) / 0.6) ** 1.55), X = (t: number): number => (t - 0.45) * L;
    const ribs = 9, nu = fine ? ribs * 3 : detail ? 9 : 6, nv = fine ? 22 : detail ? 10 : 7, vt = (v: number): number => 0.5 - 0.5 * cos(v * PI);
    m.grid(nu, nv, false, (u, v) => { const a = u * PI, r = half(vt(v)), f = fine && (u * ribs) % 1 < 0.02 ? 0.985 : 1; return [X(vt(v)), -sin(a) * r * 0.92 * f, cos(a) * r * f]; }, (u) => { const f = (u * ribs) % 1, i = min(ribs - 1, floor(u * ribs)); return fine && (f < 0.12 || f > 0.88) ? mul(D, 0.7) : mul(i % 2 ? C : mixc(C, D, 0.4), 0.95); });
    // Decke: fein geädert, dunkle Randeinlage
    const tn = fine ? 16 : detail ? 4 : 2;
    m.grid(tn, nv, false, (u, v) => { const q = 1 - u * 2, r = half(vt(v)); return [X(vt(v)), 0.0035 * (1 - q * q), q * r]; }, (u) => (fine && (u < 0.04 || u > 0.96) ? mul(D, 0.8) : mul(top, 0.94 + 0.08 * (Math.round(u * tn) % 2))), true);
    const cx = X(0.62), R = 0.041;
    if (detail) {
      m.grid(fine ? 28 : 12, 1, true, (u, v) => { const a = u * TAU, r = R * (1 - v); return [cx + cos(a) * r, 0.0046, sin(a) * r]; }, () => rgb('#1c120b'), true);
      if (fine) {
        for (const [r, w] of [[R, 0.0026], [R * 0.52, 0.0014]]) m.tube(ring(r, 0.0052, 28, cx, 0), w, 4, mul(D, 0.95));
        for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, b = a + PI / 4; m.tube([[cx + cos(a) * R, 0.0055, sin(a) * R], [cx + cos(b) * R * 0.52, 0.006, sin(b) * R * 0.52]], 0.0012, 3, mixc(top, D, 0.3)); }
      }
    }
    // Steg, Hals mit Griffbrett, abgeknickter Wirbelkasten
    const bar = (x0: number, x1: number, w0: number, w1: number, y0: number, y1: number, th: number, c: RGB): Mesh => m.grid(fine ? 10 : 5, 3, true, (u, _v, _i, j) => { const a = u * TAU, q = j === 0 || j === 3 ? 0.001 : 1, e = j < 2 ? 0 : 1, w = (e ? w1 : w0) * q, yy = e ? y1 : y0; return [e ? x1 : x0, yy + sin(a) * th * q, cos(a) * w]; }, () => c, true);
    const nut = X(1) + 0.3;
    bar(X(0.16), X(0.16) + 0.014, 0.046, 0.046, 0.0075, 0.0075, 0.006, mul(D, 0.75));
    bar(X(0.97), nut, 0.025, 0.02, -0.0085, -0.006, 0.0145, D);
    if (detail) bar(X(0.86), nut, 0.0225, 0.0185, 0.0062, 0.0072, 0.0028, mul(D, 0.5));
    bar(nut, nut + 0.055, 0.0185, 0.014, -0.002, -0.095, 0.0115, mul(D, 0.9));
    if (fine) for (let i = 0; i < 7; i++) { const x = nut - 0.3 * (1 - 0.944 ** (i * 1.6 + 1.4)); m.tube([[x, 0.0098, -0.021], [x, 0.0112, 0], [x, 0.0098, 0.021]], 0.0011, 4, bone); }
    if (detail) for (let i = 0; i < (fine ? 7 : 6); i++) { const t = 0.12 + i * 0.128, x = nut + 0.055 * t, y = -0.004 - 0.091 * t, s = i % 2 ? 1 : -1; m.tube([[x, y, s * 0.012], [x, y, s * 0.032], [x, y, s * 0.041]], fine ? [0.0026, 0.0024, 0.0058] : [0.003, 0.003, 0.006], fine ? 7 : 4, i % 2 ? bone : mul(D, 0.6)); }
    const n = fine ? 7 : detail ? 4 : 2;
    for (let i = 0; i < n; i++) { const q = (i / (n - 1) - 0.5) * 2; m.tube([[X(0.16) + 0.008, 0.0145, q * 0.026], [nut, 0.0128, q * 0.0145], [nut + 0.03, -0.045, q * 0.009]], fine ? 0.0008 : 0.0011, 3, rgb('#e6dcc0')); }
    return m.build();
  });
}

// ───────────────────────────── Schnüre, Siegel, Kerze, Glutgefäß ─────────────────────────────

/** Gedrehte Schnur entlang von Punkten */
export function cordGeo(key: string, pts: V3[], r: number, color: string): THREE.BufferGeometry {
  return cached(`cord:${key}|${r}|${color}`, () => {
    const m = new Mesh(), C = rgb(color), curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), N = pts.length * 7;
    m.tube(Array.from({ length: N + 1 }, (_, i) => { const p = curve.getPoint(i / N); return [p.x, max(r, p.y), p.z] as V3; }), r, 6, () => C);
    for (let i = 0; i < m.col.length / 3; i++) { const f = (floor(i / 6) + (i % 6)) % 3 === 0 ? 0.64 : 1.06; for (let k = 0; k < 3; k++) m.col[i * 3 + k] = min(1, m.col[i * 3 + k] * f); }
    return m.build();
  });
}

export function cordRingGeo(R: number, r: number, color: string): THREE.BufferGeometry {
  return cached(`cordring:${R}|${r}|${color}`, () => { const m = new Mesh(), C = rgb(color); m.tube(ring(R, 0, 48), r, 6, (t) => mul(C, floor(t * 96) % 2 ? 1.05 : 0.68)); return m.build(); });
}

/** Knoten: drei verschlungene Windungen (Kleeblattknoten) */
export function knotGeo(color: string): THREE.BufferGeometry {
  return cached(`knot:${color}`, () => {
    const m = new Mesh(), C = rgb(color), N = 60;
    m.tube(Array.from({ length: N + 1 }, (_, i) => { const t = (i / N) * TAU; return [(sin(t) + 2 * sin(2 * t)) * 0.0078, (cos(t) - 2 * cos(2 * t)) * 0.0068, -sin(3 * t) * 0.0095] as V3; }), 0.0115, 7, (t) => mul(C, 0.82 + 0.28 * (floor(t * 60) % 2)));
    return m.build();
  });
}

export function stampGeo(wood: string, silver: string): THREE.BufferGeometry {
  return cached(`stamp:${wood}|${silver}`, () => {
    const m = new Mesh(), C = rgb(wood), S = rgb(silver);
    lathe(m, [[0.0275, 0.001], [0.03, 0.003], [0.03, 0.01], [0.026, 0.014], [0.014, 0.018], [0.0135, 0.024]], 30, (t) => mul(S, 0.72 + 0.45 * t), { sub: 2 });
    m.grid(30, 1, true, (u, v) => { const a = u * TAU, r = 0.0275 * (1 - v); return [cos(a) * r, 0.001, sin(a) * r]; }, () => mul(S, 0.7), true);
    lathe(m, [[0.0125, 0.022], [0.0165, 0.026], [0.0165, 0.029], [0.0115, 0.034], [0.0115, 0.046], [0.0185, 0.068], [0.021, 0.084], [0.017, 0.098], [0.0095, 0.103], [0.012, 0.108], [0.0095, 0.115], [0, 0.117]], 26, (t, a) => mul(C, (0.72 + 0.5 * t) * (0.95 + 0.07 * sin(a * 4 + t * 20))), { sub: 3 });
    m.tube(ring(0.0165, 0.0275, 24), 0.0022, 5, mul(S, 1.1));
    return m.build();
  });
}

export function waxPrintGeo(wax: string, lite: string): THREE.BufferGeometry {
  return cached(`waxprint:${wax}|${lite}`, () => { const m = new Mesh(); sealInto(m, 0, 0.001, 0, 0.03, rgb(wax)); void lite; return m.build(); });
}

export function dawnHolderGeo(gold: string): THREE.BufferGeometry {
  return cached(`dawnholder:${gold}`, () => {
    const m = new Mesh(), C = rgb(gold);
    lathe(m, [[0, 0.003], [0.046, 0], [0.056, 0.003], [0.058, 0.009], [0.052, 0.0125], [0.036, 0.0145], [0.032, 0.022], [0.0355, 0.034], [0.034, 0.037], [0.029, 0.035], [0.028, 0.02]], 34, (t, a) => mul(C, (0.72 + 0.45 * t) * (0.96 + 0.05 * sin(a * 12))), { sub: 3 });
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; m.tube([[cos(a) * 0.056, 0.007, sin(a) * 0.056], [cos(a) * (i % 2 ? 0.068 : 0.076), 0.0045, sin(a) * (i % 2 ? 0.068 : 0.076)]], [0.0056, 0.0008], 5, mul(C, i % 2 ? 0.85 : 1.1)); }
    // goldene Bänder um die Kerze
    for (const y of [0.066, 0.122]) m.tube(ring(0.0278, y, 30), 0.0022, 5, C);
    for (let i = 0; i < 6; i++) { const a = i * 1.047 + 0.3; m.tube([[cos(a) * 0.0282, 0.082, sin(a) * 0.0282], [cos(a) * 0.0292, 0.094, sin(a) * 0.0292], [cos(a) * 0.0282, 0.108, sin(a) * 0.0282]], [0.0008, 0.0034, 0.0006], 5, mul(C, 1.12)); }
    return m.build();
  });
}

export function flameGeo(): THREE.BufferGeometry {
  return cached('itemflame', () => {
    const m = new Mesh(), P = smoothProfile([[0, -0.004], [0.006, 0], [0.0085, 0.009], [0.006, 0.021], [0.0022, 0.032], [0, 0.038]], 3);
    m.grid(12, P.length - 1, true, (u, _v, _i, j) => { const a = u * TAU; return [sin(a) * P[j][0] + 0.002 * sin(P[j][1] * 90), P[j][1], cos(a) * P[j][0]]; }, (_u, v) => mixc(rgb('#fff6d0'), rgb('#ffa030'), smooth(0.25, 0.95, v)));
    return m.build();
  });
}

/** Zwei Kreidestücke, eines angeschrieben */
export function chalkGeo(color: string): THREE.BufferGeometry {
  return cached(`chalk:${color}`, () => {
    const m = new Mesh(), C = rgb(color);
    const stick = (x0: number, z0: number, x1: number, z1: number, y: number, r: number): void => { const n = 10, P = (t: number): V3 => [x0 + (x1 - x0) * t, y, z0 + (z1 - z0) * t]; m.tube([P(-0.012), ...Array.from({ length: n + 1 }, (_, i) => P(i / n)), P(1.02)], [0.0008, r * 0.72, ...Array.from({ length: n }, (_, i) => r * (1 + 0.04 * sin(i * 2.7))), 0.001], 9, (t) => mul(C, 0.88 + 0.12 * sin(t * 47))); };
    stick(-0.055, 0.06, 0.045, 0.085, 0.0125, 0.0118);
    stick(0.06, 0.048, 0.098, 0.004, 0.0115, 0.0105);
    const rnd = mulberry32(9);
    for (let i = 0; i < 12; i++) { const s = 0.002 + rnd() * 0.003; ball(m, -0.02 + rnd() * 0.12, s * 0.6, 0.03 + rnd() * 0.075, s, s * 0.7, s, mul(C, 0.9), 5, 3); }
    return m.build();
  });
}

/** Schutzkreis aus Kreide: Ringe, Dreieck und Runen, flach auf dem Boden */
export function sigilGeo(color: string): THREE.BufferGeometry {
  return cached(`sigil:${color}`, () => {
    const m = new Mesh(), C = rgb(color), L = mixc(C, [1, 1, 1], 0.45), z0 = -0.045;
    for (const [r, w] of [[0.098, 0.0021], [0.074, 0.0014]]) m.tube(ring(r, 0.0018, 48, 0, z0), w, 4, L);
    m.tube([[0, 0.0018, z0 - 0.066], [0, 0.0018, z0 + 0.062]], 0.0017, 4, C);
    m.tube(Array.from({ length: 17 }, (_, i) => { const a = (i / 16) * PI; return [cos(a) * 0.047, 0.0018, z0 - 0.044 + sin(a) * 0.052] as V3; }), 0.0017, 4, C);
    m.tube([[-0.023, 0.0018, z0 + 0.034], [0.023, 0.0018, z0 + 0.034]], 0.0015, 4, C);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, ru = RUNES[i % RUNES.length]; m.tube(ru.map(([u, v]) => { const r = 0.079 + v * 0.0135, b = a + (u - 0.3) * 0.17; return [cos(b) * r, 0.0018, z0 + sin(b) * r] as V3; }), 0.0011, 4, L); }
    return m.build();
  });
}

export function emberPotGeo(iron: string, silver: string): THREE.BufferGeometry {
  return cached(`emberpot:${iron}|${silver}`, () => {
    const m = new Mesh(), C = rgb(iron), S = rgb(silver);
    lathe(m, [[0, 0.034], [0.04, 0.03], [0.07, 0.042], [0.09, 0.075], [0.09, 0.11], [0.076, 0.138], [0.079, 0.15], [0.086, 0.155], [0.084, 0.16], [0.072, 0.157], [0.066, 0.14], [0.07, 0.12]], 40, (t, a, y) => (y > 0.146 ? S : mul(C, (0.62 + 0.5 * t) * (0.95 + 0.06 * sin(a * 7 + y * 50)))), { sub: 3 });
    // Glutschlitze als dunkle Rahmen, Füße
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, ca = sin(a), sa = cos(a), p = (y: number, r: number, o: number): V3 => [ca * r + sa * o, y, sa * r - ca * o]; m.tube([p(0.07, 0.0905, 0), p(0.082, 0.093, 0.0075), p(0.1, 0.0935, 0.0075), p(0.114, 0.091, 0), p(0.1, 0.0935, -0.0075), p(0.082, 0.093, -0.0075), p(0.07, 0.0905, 0)], 0.0022, 5, S); }
    for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + 0.5; m.tube([[cos(a) * 0.05, 0.042, sin(a) * 0.05], [cos(a) * 0.074, 0.026, sin(a) * 0.074], [cos(a) * 0.07, 0.01, sin(a) * 0.07], [cos(a) * 0.084, 0.0035, sin(a) * 0.084]], [0.0095, 0.0085, 0.0062, 0.0078], 8, mul(C, 0.9)); }
    return m.build();
  });
}

export function emberBedGeo(color: string): THREE.BufferGeometry {
  return cached(`emberbed:${color}`, () => {
    const m = new Mesh(), C = rgb(color), rnd = mulberry32(14);
    m.grid(20, 3, true, (u, v) => { const a = u * TAU, r = 0.07 * (1 - v); return [sin(a) * r, 0.132 + 0.004 * sin(a * 5) + 0.006 * v, cos(a) * r]; }, (u, v) => mul(C, 0.55 + 0.4 * abs(sin(u * 19 + v * 9))));
    for (let i = 0; i < 24; i++) { const a = rnd() * TAU, r = sqrt(rnd()) * 0.058, s = 0.008 + rnd() * 0.008, q = rnd(); ball(m, sin(a) * r, 0.139 + rnd() * 0.004, cos(a) * r, s, s * 0.75, s, (_p, b) => (q < 0.4 ? mul(rgb('#4a1c12'), 1 + 0.6 * sin(b)) : mixc(C, rgb('#ffd070'), q * 0.7 * (0.5 + 0.5 * sin(b)))), 6, 4); }
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, ca = sin(a), sa = cos(a); m.tube([[ca * 0.0885, 0.074, sa * 0.0885], [ca * 0.0905, 0.092, sa * 0.0905], [ca * 0.0888, 0.111, sa * 0.0888]], [0.0014, 0.0062, 0.0014], 6, (t) => mixc(C, rgb('#ffc860'), sin(t * PI) * 0.7)); }
    return m.build();
  });
}

export function potBailGeo(silver: string): THREE.BufferGeometry {
  return cached(`potbail:${silver}`, () => {
    const m = new Mesh(), S = rgb(silver);
    m.tube(Array.from({ length: 19 }, (_, i) => { const a = (i / 18) * PI; return [cos(a) * 0.09, 0.148 + sin(a) * 0.028, sin(a) * 0.088] as V3; }), 0.0036, 6, S);
    for (const s of [1, -1]) m.tube(ring(0.0085, 0, 12).map(([x, , z]) => [s * 0.09 + z * 0.2, 0.148 + x, z] as V3), 0.003, 5, mul(S, 0.85));
    return m.build();
  });
}

/** Liegende Schwungfeder entlang −Z: Kiel, zwei Fahnen aus Federästen mit Spalten, Daunen am Ansatz */
export function quillGeo(len: number, color: string, band: string): THREE.BufferGeometry {
  return cached(`quill:${len}|${color}|${band}`, () => {
    const m = new Mesh(), C = rgb(color), B = rgb(band), n = 46, axis = (t: number): V3 => [0.022 * len * 4 * t * t * 0.45, 0.004 + 0.05 * len * sin(t * PI) * 1.6, -t * len];
    m.tube([axis(-0.26), axis(-0.1), axis(0.2), axis(0.6), axis(1)].map(([x, y, z], i) => [x, i < 1 ? 0.0024 : y + 0.0008, z] as V3), [0.0014, 0.0026, 0.0022, 0.0013, 0.0004], 6, rgb('#efe6cf'));
    const rnd = mulberry32(17), gap = [0.31, 0.32, 0.62, 0.63];
    for (const s of [1, -1]) {
      const wide = (s > 0 ? 0.105 : 0.07) * len, W = (t: number): number => wide * sin(min(1, t * 1.02 + 0.03) * PI) ** 0.42 * (t > 0.8 ? 1 - ((t - 0.8) / 0.2) ** 2 * 0.75 : 1);
      for (let i = 0; i < n; i++) {
        // jeder Streifen ist ein Bündel Federäste, das schräg zur Spitze läuft
        const t0 = i / n, t1 = (i + 1) / n, open = gap.some((q) => abs(q - t0) < 0.012) && s > 0 ? 0.55 : 1, w = W(t0 + 0.5 / n) * (0.97 + rnd() * 0.05) * open, tone = (0.88 + rnd() * 0.16) * (i % 2 ? 1 : 0.94), dark = smooth(0.7, 0.92, t0) * 0.85 + (sin(t0 * 26) > 0.72 ? 0.35 : 0);
        const P = (t: number, q: number): V3 => { const a = axis(min(1, t)); return [a[0] + s * w * q, a[1] - 0.0085 * (q * q) * (len / 0.25) + 0.001, a[2] - w * 0.75 * q * (1 - 0.25 * q)]; }, c = mul(mixc(C, B, min(1, dark)), tone);
        for (const flip of [false, true]) m.grid(1, 3, false, (u, v) => { const p = P(t0 + (t1 - t0) * u, v); return [p[0], max(0.0008, p[1] - (flip ? 0.0005 : 0)), p[2]]; }, (_u, v) => mul(c, 1.04 - 0.16 * v), (s > 0) !== flip);
      }
      for (let i = 0; i < 9; i++) { const a = axis(-0.01 - i * 0.008), l = 0.012 + rnd() * 0.012; m.tube([a, [a[0] + s * l * 0.6, a[1] + 0.003, a[2] - l * 0.2], [a[0] + s * l, a[1] - 0.001, a[2] - l * 0.7]], [0.0011, 0.0014, 0.0003], 4, mul(C, 1.06)); }
    }
    return m.build();
  });
}
