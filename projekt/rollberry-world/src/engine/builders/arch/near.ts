import * as THREE from 'three';
import { hash01 } from '../texgen';
import { Acc, P, type PO, type Tone, type V3 } from './mesh';

/**
 * Nahfassungen der Gebäude: Wände mit echten Öffnungen, behauene Balken und gefaste Steine. Sie ersetzen in der Nähe
 * (Stufe 'detail') die einfachen Fassungen ('far'/'mid', siehe staticlod.ts) und werfen selbst keinen Schatten.
 * Alle Funktionen arbeiten im Fassadenrahmen: x nach rechts, y Höhe, z nach außen (0 = Wandoberfläche).
 */

/** weiches Wertrauschen, 0 … 1 */
export function vnoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash01(xi, yi, seed), b = hash01(xi + 1, yi, seed), c = hash01(xi, yi + 1, seed), d = hash01(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function sstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** wachsender Dreiecks-Sammler (Position, Normale, UV, Farbfaktor) für EINEN `Acc.tris`-Aufruf */
export class Patch {
  readonly p: number[] = [];
  readonly n: number[] = [];
  readonly uv: number[] = [];
  readonly c: number[] = [];

  /** Eckpunkt; `f` = Farbfaktor (Zahl = grau) */
  v(p: V3, n: V3, u: number, v: number, f: number | V3): void {
    this.p.push(p[0], p[1], p[2]);
    this.n.push(n[0], n[1], n[2]);
    this.uv.push(u, v);
    if (typeof f === 'number') this.c.push(f, f, f);
    else this.c.push(f[0], f[1], f[2]);
  }

  /**
   * Dreieck; Umlaufsinn nach `out` (Außenrichtung), sonst nach der ersten Normalen – weicht die Lichtnormale stark von
   * der Fläche ab, muss `out` angegeben werden
   */
  tri(p: [V3, V3, V3], n: [V3, V3, V3], uv: [number, number][], f: (number | V3)[], out: V3 = n[0]): void {
    this.face(p, n, uv, f, 1, 2, out);
  }

  /** Viereck a-b-c-d (umlaufend) */
  quad(p: [V3, V3, V3, V3], n: V3 | [V3, V3, V3, V3], uv: [number, number][], f: number | (number | V3)[], out?: V3): void {
    const nn = (typeof n[0] === 'number' ? [n, n, n, n] : n) as [V3, V3, V3, V3];
    const ff = typeof f === 'number' ? [f, f, f, f] : f;
    this.face(p, nn, uv, ff, 1, 2, out ?? nn[0]);
    this.face(p, nn, uv, ff, 2, 3, out ?? nn[0]);
  }

  /** Dreieck aus den Ecken 0, i, j (ohne Zwischenfelder – läuft beim Laden hunderttausendfach) */
  private face(p: V3[], n: V3[], uv: [number, number][], f: (number | V3)[], i: number, j: number, out: V3): void {
    const a = p[0], b = p[i], c = p[j];
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const d = (uy * vz - uz * vy) * out[0] + (uz * vx - ux * vz) * out[1] + (ux * vy - uy * vx) * out[2];
    if (d < 0) { const t = i; i = j; j = t; }
    this.v(a, n[0], uv[0][0], uv[0][1], f[0]);
    this.v(p[i], n[i], uv[i][0], uv[i][1], f[i]);
    this.v(p[j], n[j], uv[j][0], uv[j][1], f[j]);
  }

  get tris(): number {
    return this.p.length / 9;
  }

  flush(acc: Acc, mat: THREE.Material, o: PO = {}, m: THREE.Matrix4 | null = null): void {
    if (this.p.length) acc.tris(mat, this.p, this.n, this.uv, m, { detail: 'detail', cast: false, ...o, uv: 'keep', vcol: this.c });
  }
}

// ───────────────────────── Wand mit Öffnungen ─────────────────────────

/** Öffnung in einer Wand; `arch`: Bogen über dem Kämpfer `y1` mit Stichhöhe `rise` (round = Ellipse, lancet = Spitzbogen) */
export interface Opening {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  depth: number;
  arch?: { kind: 'round' | 'lancet'; rise: number };
  /** Laibung weglassen (z. B. Türnische mit eigener Auskleidung) */
  bare?: boolean;
  /** Rundfenster: `y1` = Mitte, `arch` = Halbkreis darüber, darunter gespiegelt (`y0` = Unterkante) */
  circle?: boolean;
}

/** Rundfenster um (cx, cy) */
export function roundOpening(cx: number, cy: number, r: number, depth: number): Opening {
  return { x0: cx - r, x1: cx + r, y0: cy - r, y1: cy, depth, arch: { kind: 'round', rise: r }, circle: true };
}

export interface PanelSpec {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  /** obere Begrenzung (Giebel): Höhe je x, geradlinig zwischen den Knicken `breaks` */
  top?: (x: number) => number;
  breaks?: number[];
  /** Knicke in der Höhe (z. B. Übergang vom geböschten Sockel zum Schaft) */
  yBreaks?: number[];
  openings?: Opening[];
  /** Meter je Texturwiederholung */
  s: number;
  color: string;
  /** Rasterweite (m) für Verlauf und Unebenheit */
  step?: number;
  /** Unebenheit: Neigung der Normalen (rad), Putz ≈ 0,05, Stein ≈ 0,02 */
  wave?: number;
  seed?: number;
  /** Abbildung der ebenen Wand in den Raum (z. B. um einen Turm); Standard: eben */
  map?: (x: number, y: number, z: number) => V3;
  /** Normale zur Abbildung */
  nor?: (x: number) => V3;
  /** Regenfahnen unter Fensterbänken */
  streaks?: boolean;
}

const ARCH_SEG = 10;

/** Punkte des Bogens von links nach rechts (Kämpfer → Scheitel → Kämpfer) */
export function archPoints(o: Opening, seg = ARCH_SEG): [number, number][] {
  const w = o.x1 - o.x0, cx = (o.x0 + o.x1) / 2;
  const pts: [number, number][] = [];
  const a = o.arch;
  if (!a) return [[o.x0, o.y1], [o.x1, o.y1]];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    if (a.kind === 'round') {
      const th = Math.PI * (1 - t);
      pts.push([cx + (Math.cos(th) * w) / 2, o.y1 + Math.sin(th) * a.rise]);
    } else {
      // Spitzbogen aus zwei Kreisbögen (gleichseitig, auf die Stichhöhe gestaucht)
      const k = a.rise / (w * Math.sin(Math.PI / 3));
      if (t <= 0.5) {
        const th = Math.PI - (t / 0.5) * (Math.PI / 3);
        pts.push([o.x1 + Math.cos(th) * w, o.y1 + Math.sin(th) * w * k]);
      } else {
        const th = Math.PI / 3 - ((t - 0.5) / 0.5) * (Math.PI / 3);
        pts.push([o.x0 + Math.cos(th) * w, o.y1 + Math.sin(th) * w * k]);
      }
    }
  }
  return pts;
}

function cuts(a: number, b: number, fix: number[], step: number): number[] {
  const base = [a, b, ...fix.filter((v) => v > a + 1e-3 && v < b - 1e-3)].sort((p, q) => p - q);
  const out: number[] = [base[0]];
  for (let i = 1; i < base.length; i++) {
    const d = base[i] - base[i - 1];
    if (d < 1e-3) continue;
    const n = Math.max(1, Math.round(d / step));
    for (let k = 1; k <= n; k++) out.push(base[i - 1] + (d * k) / n);
  }
  return out;
}

export function wallPanel(acc: Acc, mat: THREE.Material, q: PanelSpec): void {
  const step = q.step ?? 0.7;
  const seed = q.seed ?? 1;
  const wave = q.wave ?? 0;
  const ops = q.openings ?? [];
  const map = q.map ?? ((x: number, y: number, z: number): V3 => [x, y, z]);
  const nor0 = q.nor ?? ((): V3 => [0, 0, 1]);
  const topOf = (o: Opening): number => o.y1 + (o.arch ? o.arch.rise : 0);
  const xs = cuts(q.x0, q.x1, [...(q.breaks ?? []), ...ops.flatMap((o) => [o.x0, o.x1])], step);
  const ys = cuts(q.y0, q.y1, [...(q.yBreaks ?? []), ...ops.flatMap((o) => [o.y0, topOf(o)])], step);
  const pa = new Patch();
  const nAt = (x: number, y: number): V3 => {
    const n = nor0(x);
    if (!wave) return n;
    const a = (vnoise(x * 1.7, y * 1.7, seed) - 0.5) * 2 * wave, b = (vnoise(x * 1.7 + 31, y * 1.7, seed + 7) - 0.5) * 2 * wave;
    // Tangente waagerecht = n um 90° gedreht
    const v: V3 = [n[0] + n[2] * a, n[1] + b, n[2] - n[0] * a];
    const l = Math.hypot(v[0], v[1], v[2]);
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const shadeAt = (x: number, y: number): V3 => {
    const n = vnoise(x * 0.9, y * 0.9, seed + 3), m = vnoise(x * 2.3, y * 0.7, seed + 5);
    let f = 1 + (n - 0.5) * 0.1 + (m - 0.5) * 0.06;
    if (q.streaks) {
      for (const o of ops) {
        if (o.bare || y > o.y0 + 0.02 || y < o.y0 - 1.1 || x < o.x0 - 0.15 || x > o.x1 + 0.15) continue;
        const edge = Math.min(1, Math.abs(x - (o.x0 + o.x1) / 2) / ((o.x1 - o.x0) / 2));
        f *= 1 - 0.14 * (1 - (o.y0 - y) / 1.1) * (0.5 + 0.5 * edge);
      }
    }
    const w = (m - 0.5) * 0.05;
    return [f * (1 + w), f, f * (1 - w * 1.2)];
  };
  const uvOf = (x: number, y: number): [number, number] => [x / q.s, y / q.s];
  const inside = (x: number, y: number): boolean => ops.some((o) => x > o.x0 && x < o.x1 && y > o.y0 && y < topOf(o));
  for (let i = 0; i + 1 < xs.length; i++) {
    const xa = xs[i], xb = xs[i + 1];
    const ta = q.top ? q.top(xa) : Infinity, tb = q.top ? q.top(xb) : Infinity;
    for (let j = 0; j + 1 < ys.length; j++) {
      const ya = ys[j], yb = ys[j + 1];
      if (inside((xa + xb) / 2, (ya + yb) / 2)) continue;
      let poly: [number, number][] = [[xa, ya], [xb, ya], [xb, yb], [xa, yb]];
      if (ta < yb || tb < yb) {
        // an der Dachlinie abschneiden (Sutherland–Hodgman gegen die Gerade)
        const h = (p: [number, number]) => ta + ((tb - ta) * (p[0] - xa)) / (xb - xa) - p[1];
        const out: [number, number][] = [];
        for (let k = 0; k < poly.length; k++) {
          const a = poly[k], b = poly[(k + 1) % poly.length];
          const ha = h(a), hb = h(b);
          if (ha >= 0) out.push(a);
          if ((ha > 0 && hb < 0) || (ha < 0 && hb > 0)) {
            const t = ha / (ha - hb);
            out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
          }
        }
        poly = out;
        if (poly.length < 3) continue;
      }
      const P3 = poly.map(([x, y]) => map(x, y, 0)), N3 = poly.map(([x, y]) => nAt(x, y)), U = poly.map(([x, y]) => uvOf(x, y)), F = poly.map(([x, y]) => shadeAt(x, y));
      for (let k = 1; k + 1 < poly.length; k++) pa.tri([P3[0], P3[k], P3[k + 1]], [N3[0], N3[k], N3[k + 1]], [U[0], U[k], U[k + 1]], [F[0], F[k], F[k + 1]]);
    }
  }
  // Bogenzwickel und Laibungen
  for (const o of ops) {
    const arc = archPoints(o);
    const yT = topOf(o);
    const cx = (o.x0 + o.x1) / 2;
    if (o.arch) {
      for (let k = 0; k + 1 < arc.length; k++) {
        const [ax, ay] = arc[k], [bx, by] = arc[k + 1];
        const nm = nAt(ax, ay);
        pa.quad([map(ax, ay, 0), map(bx, by, 0), map(bx, yT, 0), map(ax, yT, 0)], nm, [uvOf(ax, ay), uvOf(bx, by), uvOf(bx, yT), uvOf(ax, yT)], [shadeAt(ax, ay), shadeAt(bx, by), shadeAt(bx, yT), shadeAt(ax, yT)]);
        if (o.circle) {
          const ya = 2 * o.y1 - ay, yb = 2 * o.y1 - by;
          pa.quad([map(ax, o.y0, 0), map(bx, o.y0, 0), map(bx, yb, 0), map(ax, ya, 0)], nm, [uvOf(ax, o.y0), uvOf(bx, o.y0), uvOf(bx, yb), uvOf(ax, ya)], [shadeAt(ax, o.y0), shadeAt(bx, o.y0), shadeAt(bx, yb), shadeAt(ax, ya)]);
        }
      }
    }
    if (o.bare) continue;
    // Umriss gegen den Uhrzeigersinn: links unten → rechts unten → rechts hoch → Bogen → links hinab
    const ring: [number, number][] = o.circle
      ? [...arc.slice(0, -1).map(([x, y]): [number, number] => [x, 2 * o.y1 - y]), ...arc.slice(1).reverse()]
      : [[o.x0, o.y0], [o.x1, o.y0], ...arc.slice().reverse()];
    for (let k = 0; k < ring.length; k++) {
      const a = ring[k], b = ring[(k + 1) % ring.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 1e-3) continue;
      // Normale zeigt in die Öffnung
      let nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len;
      const my = (o.y0 + yT) / 2;
      if (nx * (cx - (a[0] + b[0]) / 2) + ny * (my - (a[1] + b[1]) / 2) < 0) { nx = -nx; ny = -ny; }
      const base = nor0((a[0] + b[0]) / 2);
      const n: V3 = [nx * base[2], ny, -nx * base[0]];
      // Sturz im Schatten, Sohlbank hell; nach innen dunkler
      const f = ny < -0.3 ? 0.62 : ny > 0.3 ? 1 : 0.84;
      const u0 = (k % 2 ? a[1] : a[0]) / q.s, u1 = u0 + len / q.s, d = o.depth / q.s;
      pa.quad([map(a[0], a[1], 0), map(b[0], b[1], 0), map(b[0], b[1], -o.depth), map(a[0], a[1], -o.depth)], n, [[u0, 0], [u1, 0], [u1, d], [u0, d]], [f, f, f * 0.62, f * 0.62]);
    }
  }
  pa.flush(acc, mat, { color: q.color });
}

// ───────────────────────── Behauener Balken ─────────────────────────

export interface HewnOpts {
  color: string;
  /** Vorderkante z (Rückseite liegt in der Wand) */
  z?: number;
  /** Bogen in der Fassadenebene: Stich (m), positiv = links der Laufrichtung */
  bend?: number;
  /** Stirnflächen sichtbar */
  caps?: boolean;
  seed?: number;
  /** Fasenbreite */
  c?: number;
  /** Rückseite z (Standard −0,01) */
  z0?: number;
  /** Unebenheit 0 … 1 (1 = alt, gebeilt) */
  rough?: number;
}

/** Balken in der Fassadenebene von (ax, ay) nach (bx, by): gefaste Kanten, leicht ungleiche Stärke, auf Wunsch krumm gewachsen */
export function hewn(acc: Acc, mat: THREE.Material, ax: number, ay: number, bx: number, by: number, w: number, o: HewnOpts): void {
  const len = Math.hypot(bx - ax, by - ay);
  if (len < 0.02) return;
  const tx = (bx - ax) / len, ty = (by - ay) / len;
  const nx = -ty, ny = tx;
  const z1 = o.z ?? 0.062, z0 = o.z0 ?? -0.01;
  const c = Math.min(o.c ?? 0.02, w * 0.3);
  const seed = o.seed ?? Math.round((ax * 131 + ay * 977 + bx * 53 + by * 311) * 10);
  const rough = o.rough ?? 1;
  const n = Math.max(1, Math.round(len / (o.bend ? 0.35 : 0.8)));
  const r = (k: number, i: number) => hash01(i, k, seed) - 0.5;
  const u0 = hash01(3, 1, seed) * 4, v0 = hash01(7, 2, seed) * 4;
  // Querschnitt: Rücken links → Fase → Front → Fase → Rücken rechts
  const st: { q: V3[]; n: V3[]; v: number; f: number }[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const end = i === 0 || i === n;
    const off = (end ? 0 : r(1, i) * 0.016 * rough) + (o.bend ?? 0) * Math.sin(Math.PI * t);
    const hw = (w / 2) * (1 + r(2, i) * 0.09 * rough);
    const zz = z1 + r(3, i) * 0.012 * rough;
    const px = ax + (bx - ax) * t + nx * off, py = ay + (by - ay) * t + ny * off;
    const pt = (a: number, z: number): V3 => [px + nx * a, py + ny * a, z];
    st.push({
      q: [pt(-hw, z0), pt(-hw, zz - c), pt(-hw + c, zz), pt(hw - c, zz), pt(hw, zz - c), pt(hw, z0)],
      n: [[-nx, -ny, 0], [nx * -0.7, ny * -0.7, 0.7], [0, 0, 1], [nx * 0.7, ny * 0.7, 0.7], [nx, ny, 0]],
      v: v0 + len * t, f: 1 + r(4, i) * 0.12,
    });
  }
  const pa = new Patch();
  const us = [0, z1 - z0, z1 - z0 + c, z1 - z0 + w - c, z1 - z0 + w, 2 * (z1 - z0) + w];
  // Seitenflächen liegen im Schatten des eigenen Vorsprungs, Fasen fangen Licht (abgegriffen, heller)
  const ff = [0.72, 1.14, 1, 1.14, 0.72];
  for (let i = 0; i < n; i++) {
    const a = st[i], b = st[i + 1];
    for (let k = 0; k < 5; k++) {
      pa.quad([a.q[k], a.q[k + 1], b.q[k + 1], b.q[k]], a.n[k], [[u0 + us[k], a.v], [u0 + us[k + 1], a.v], [u0 + us[k + 1], b.v], [u0 + us[k], b.v]], [a.f * ff[k], a.f * ff[k], b.f * ff[k], b.f * ff[k]]);
    }
  }
  if (o.caps) {
    for (const [e, s] of [[st[0], -1], [st[n], 1]] as const) {
      const nn: V3 = [tx * s, ty * s, 0];
      for (let k = 1; k + 1 < 6; k++) pa.tri([e.q[0], e.q[k], e.q[k + 1]], [nn, nn, nn], [[u0, 0], [u0 + 0.05 * k, 0.03], [u0 + 0.05 * (k + 1), 0.03]], [0.8, 0.8, 0.8]);
    }
  }
  pa.flush(acc, mat, { color: o.color });
}

// ───────────────────────── Gefaster Quader ─────────────────────────

/** Werkstein auf der Wand: Mitte (x, y), Vorderkante z1, Fase c rundum; Rückseite z0 in der Wand */
export function ashlarBlock(acc: Acc, mat: THREE.Material, x: number, y: number, w: number, h: number, z1: number, color: string, o: { z0?: number; c?: number; rz?: number; s?: number; f?: number } = {}): void {
  const z0 = o.z0 ?? -0.01, c = Math.min(o.c ?? 0.016, w * 0.25, h * 0.25);
  const a = w / 2, b = h / 2;
  const s = o.s ?? 1.4;
  const f = o.f ?? 1;
  const pa = new Patch();
  const uv = (px: number, py: number): [number, number] => [(px + x) / s, (py + y) / s];
  const front: V3[] = [[-a + c, -b + c, z1], [a - c, -b + c, z1], [a - c, b - c, z1], [-a + c, b - c, z1]];
  const rim: V3[] = [[-a, -b, z1 - c], [a, -b, z1 - c], [a, b, z1 - c], [-a, b, z1 - c]];
  const back: V3[] = [[-a, -b, z0], [a, -b, z0], [a, b, z0], [-a, b, z0]];
  pa.quad(front as [V3, V3, V3, V3], [0, 0, 1], front.map((p) => uv(p[0], p[1])), f);
  const ns: V3[] = [[0, -1, 0], [1, 0, 0], [0, 1, 0], [-1, 0, 0]];
  const lit = [0.8, 1.02, 1.12, 1.02];
  for (let k = 0; k < 4; k++) {
    const j = (k + 1) % 4;
    const n = ns[k];
    pa.quad([rim[k], rim[j], front[j], front[k]], [n[0] * 0.7, n[1] * 0.7, 0.7], [rim[k], rim[j], front[j], front[k]].map((p) => uv(p[0], p[1])), f * lit[k]);
    pa.quad([back[k], back[j], rim[j], rim[k]], n, [[0, 0], [w / s, 0], [w / s, (z1 - z0) / s], [0, (z1 - z0) / s]], f * 0.78);
  }
  pa.flush(acc, mat, { color }, P(x, y, 0, 0, 0, o.rz ?? 0));
}

// ───────────────────────── Freie Körper: Werksteinpfeiler und Balken ─────────────────────────

/** Steinkörper mit gefasten Kanten, in Lagen leicht verschieden getönt (Pfeiler, Gesimse, Eckverbände); steht frei im Raum */
export function stoneBox(acc: Acc, mat: THREE.Material, x: number, y0: number, y1: number, z: number, w: number, d: number, o: { color: string; s?: number; c?: number; course?: number; bottom?: boolean; seed?: number }): void {
  const s = o.s ?? 1.6, c = Math.min(o.c ?? 0.03, w * 0.2, d * 0.2, (y1 - y0) * 0.3);
  const a = w / 2, b = d / 2;
  const seed = o.seed ?? Math.round(Math.abs(x * 71 + z * 193 + y0 * 37)) + 3;
  const n = Math.max(1, Math.round((y1 - y0) / (o.course ?? 0.42)));
  // Umriss (Achteck) mit Normale je Kante; Fase fängt Licht
  const ring = (e: number): [number, number][] => [[-a + c + e, b - e], [a - c - e, b - e], [a - e, b - c - e], [a - e, -b + c + e], [a - c - e, -b + e], [-a + c + e, -b + e], [-a + e, -b + c + e], [-a + e, b - c - e]];
  const R0 = ring(0), R1 = ring(c);
  const N: V3[] = [[0, 0, 1], [0.7, 0, 0.7], [1, 0, 0], [0.7, 0, -0.7], [0, 0, -1], [-0.7, 0, -0.7], [-1, 0, 0], [-0.7, 0, 0.7]];
  const pa = new Patch();
  const uvOf = (k: number, px: number, py: number, pz: number): [number, number] => (Math.abs(N[k][0]) > 0.8 ? [(pz + z) / s, py / s] : [(px + x) / s, py / s]);
  for (let i = 0; i < n; i++) {
    const ya = y0 + ((y1 - y0 - c) * i) / n, yb = y0 + ((y1 - y0 - c) * (i + 1)) / n;
    const f = 0.93 + 0.14 * hash01(i, 5, seed);
    for (let k = 0; k < 8; k++) {
      const p = R0[k], q = R0[(k + 1) % 8];
      const g = f * (k % 2 ? 1.1 : 1);
      pa.quad([[p[0], ya, p[1]], [q[0], ya, q[1]], [q[0], yb, q[1]], [p[0], yb, p[1]]], N[k], [uvOf(k, p[0], ya, p[1]), uvOf(k, q[0], ya, q[1]), uvOf(k, q[0], yb, q[1]), uvOf(k, p[0], yb, p[1])], g);
    }
  }
  for (let k = 0; k < 8; k++) {
    const j = (k + 1) % 8;
    const nn: V3 = [N[k][0] * 0.7, 0.7, N[k][2] * 0.7];
    pa.quad([[R0[k][0], y1 - c, R0[k][1]], [R0[j][0], y1 - c, R0[j][1]], [R1[j][0], y1, R1[j][1]], [R1[k][0], y1, R1[k][1]]], nn, [uvOf(k, R0[k][0], y1 - c, R0[k][1]), uvOf(k, R0[j][0], y1 - c, R0[j][1]), uvOf(k, R1[j][0], y1, R1[j][1]), uvOf(k, R1[k][0], y1, R1[k][1])], 1.12);
    pa.tri([[0, y1, 0], [R1[k][0], y1, R1[k][1]], [R1[j][0], y1, R1[j][1]]], [[0, 1, 0], [0, 1, 0], [0, 1, 0]], [[x / s, z / s], [(R1[k][0] + x) / s, (R1[k][1] + z) / s], [(R1[j][0] + x) / s, (R1[j][1] + z) / s]], [1, 1, 1]);
    if (o.bottom) pa.tri([[0, y0, 0], [R0[k][0], y0, R0[k][1]], [R0[j][0], y0, R0[j][1]]], [[0, -1, 0], [0, -1, 0], [0, -1, 0]], [[x / s, z / s], [(R0[k][0] + x) / s, (R0[k][1] + z) / s], [(R0[j][0] + x) / s, (R0[j][1] + z) / s]], [0.6, 0.6, 0.6]);
  }
  pa.flush(acc, mat, { color: o.color }, P(x, 0, z));
}

/** freier Balken von a nach b (Breite w quer, Höhe h in Richtung `up`): gefast, leicht ungleich, Maserung längs */
export function hewnBeam(acc: Acc, mat: THREE.Material, a: V3, b: V3, w: number, h: number, o: { color: string; up?: V3; c?: number; caps?: boolean; seed?: number; rough?: number }): void {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = d.length();
  if (len < 0.02) return;
  d.divideScalar(len);
  const up = new THREE.Vector3(...(o.up ?? ([0, 1, 0] as V3)));
  if (Math.abs(up.dot(d)) > 0.98) up.set(0, 0, 1);
  const sd = new THREE.Vector3().crossVectors(d, up).normalize();
  up.crossVectors(sd, d).normalize();
  const c = Math.min(o.c ?? 0.022, w * 0.28, h * 0.28);
  const seed = o.seed ?? Math.round(Math.abs(a[0] * 131 + a[1] * 977 + a[2] * 53 + b[0] * 311 + b[2] * 17) * 10);
  const rough = o.rough ?? 1;
  const n = Math.max(1, Math.round(len / 0.9));
  const r = (k: number, i: number) => hash01(i, k, seed) - 0.5;
  const u0 = hash01(3, 1, seed) * 4, v0 = hash01(7, 2, seed) * 4;
  const S = Math.SQRT1_2;
  const nl: [number, number][] = [[0, 1], [S, S], [1, 0], [S, -S], [0, -1], [-S, -S], [-1, 0], [-S, S]];
  const N = nl.map(([p, q]): V3 => [sd.x * p + up.x * q, sd.y * p + up.y * q, sd.z * p + up.z * q]);
  const st: { q: V3[]; v: number; f: number }[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, end = i === 0 || i === n;
    const hw = (w / 2) * (1 + r(1, i) * 0.07 * rough), hh = (h / 2) * (1 + r(2, i) * 0.07 * rough);
    const os = end ? 0 : r(3, i) * 0.014 * rough, ou = end ? 0 : r(4, i) * 0.014 * rough;
    const ring: [number, number][] = [[-hw + c, hh], [hw - c, hh], [hw, hh - c], [hw, -hh + c], [hw - c, -hh], [-hw + c, -hh], [-hw, -hh + c], [-hw, hh - c]];
    st.push({
      q: ring.map(([p, q]): V3 => [a[0] + d.x * len * t + sd.x * (p + os) + up.x * (q + ou), a[1] + d.y * len * t + sd.y * (p + os) + up.y * (q + ou), a[2] + d.z * len * t + sd.z * (p + os) + up.z * (q + ou)]),
      v: v0 + len * t, f: 1 + r(5, i) * 0.12,
    });
  }
  const pa = new Patch();
  const us = [0, w, w + c, w + h, w + h + c, 2 * w + h, 2 * w + h + c, 2 * w + 2 * h, 2 * w + 2 * h + c];
  for (let i = 0; i < n; i++) {
    const p = st[i], q = st[i + 1];
    for (let k = 0; k < 8; k++) {
      const j = (k + 1) % 8;
      const g = (k % 2 ? 1.12 : 1) * (N[k][1] < -0.5 ? 0.7 : 1);
      pa.quad([p.q[k], p.q[j], q.q[j], q.q[k]], N[k], [[u0 + us[k], p.v], [u0 + us[k + 1], p.v], [u0 + us[k + 1], q.v], [u0 + us[k], q.v]], [p.f * g, p.f * g, q.f * g, q.f * g]);
    }
  }
  if (o.caps !== false) {
    for (const [e, sg] of [[st[0], -1], [st[n], 1]] as const) {
      const nn: V3 = [d.x * sg, d.y * sg, d.z * sg];
      for (let k = 1; k + 1 < 8; k++) pa.tri([e.q[0], e.q[k], e.q[k + 1]], [nn, nn, nn], [[u0, 0], [u0 + 0.04 * k, 0.03], [u0 + 0.04 * (k + 1), 0.03]], [0.85, 0.85, 0.85]);
    }
  }
  pa.flush(acc, mat, { color: o.color });
}

// ───────────────────────── Eingebackene Verschattung ─────────────────────────

export interface HouseToneSpec {
  W: number;
  D: number;
  /** tiefster Punkt am Boden, Fußboden */
  G: number;
  F: number;
  /** Höhe der Mauerkrone und Dachneigung (für Traufe und Ortgang) */
  y0: number;
  tp: number;
  hip: boolean;
  /** Höhen der Geschossböden und Auskragung (vorn/hinten, seitlich) */
  floorsY: number[];
  jz: number;
  jx: number;
}

/** Faktor je Punkt: unten erdig, unter der Traufe und unter auskragenden Geschossen dunkel */
export function houseTone(h: HouseToneSpec): Tone {
  const y1 = h.floorsY[1] ?? Infinity;
  return (x, y, z) => {
    let f = 0.66 + 0.34 * sstep(h.G - 0.15, h.F + 0.75, y);
    const dz = h.D / 2 + h.jz - Math.abs(z), dx = h.W / 2 + h.jx - Math.abs(x);
    const under = h.y0 + Math.max(0, h.hip ? Math.min(dz, dx) : dz) * h.tp;
    f *= 0.56 + 0.44 * sstep(-0.05, 0.95, under - y);
    if (y < y1 && (h.jz > 0 || h.jx > 0)) f *= 0.6 + 0.4 * sstep(0, 0.75, y1 - y);
    return f;
  };
}
