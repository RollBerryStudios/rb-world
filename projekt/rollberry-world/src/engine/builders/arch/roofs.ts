import type * as THREE from 'three';
import { Acc, type PO, type V3 } from './mesh';
import { coneTiles, fascia, ridgeTiles, smin, soffit, thatchHull, tileSlope, type RoofNear, type Slope } from './roofs_near';

/**
 * Teil B1 – Dachformen. Alle Dächer liegen im aktuellen Rahmen des Sammlers, First entlang lokal X,
 * zentriert auf (0, 0). Dachflächen bekommen eigene UVs: u entlang der Traufe, v hangaufwärts
 * (Ziegelreihen liegen waagerecht, Strohhalme laufen den Hang hinab).
 */
export type RoofKind = 'gable' | 'hip' | 'halfhip' | 'lean' | 'pyramid' | 'cone';

export interface RoofSpec {
  kind: RoofKind;
  /** Wandmaß unter dem Dach (lokal X × Z). Bei 'cone' ist W der Durchmesser. */
  W: number;
  D: number;
  /** Höhe der Mauerkrone (Auflager) */
  y0: number;
  pitch: number;
  /** Überstand an der Traufe / am Ortgang */
  ovE: number;
  ovG: number;
  /** Plattenstärke senkrecht zur Fläche */
  t: number;
  /** halfhip: Anteil der halben Tiefe, ab dem der Krüppelwalm beginnt (0.3 … 0.5) */
  hipFrac?: number;
  /** Meter pro Texturwiederholung */
  s?: number;
  /** cone: Segmente */
  seg?: number;
}

export interface RoofInfo {
  /** Firsthöhe (Oberseite) */
  yTop: number;
  /** Traufhöhe (Unterkante) */
  ye: number;
  /** Höhe der Dachoberfläche bei lokalem (x, z) */
  top(x: number, z: number): number;
  /** Höhe der Dachunterseite (Sparrenebene) bei lokalem (x, z) – für Giebelwände */
  under(x: number, z: number): number;
  /** halfhip: Höhe, bis zu der die Giebelwand reicht */
  gableTop: number;
}

export interface RoofOpts {
  /** Firstabdeckung: 'tile' (Hohlziegel), 'thatch' (Strohwulst), 'none' */
  ridge?: 'tile' | 'thatch' | 'none';
  /** Windbretter am Ortgang */
  barge?: { mat: THREE.Material; color: string };
  cast?: boolean;
  /** ausmodellierte Nahfassung (Lagen, Traufziegel, Strohhülle); die einfache Dachplatte bleibt Fernform und Schatten */
  near?: RoofNear;
}

export function buildRoof(acc: Acc, mat: THREE.Material, R: RoofSpec, opt: RoofOpts = {}): RoofInfo {
  const info = roofSlab(acc, mat, R, opt);
  if (opt.near) roofNear(acc, R, opt.near, info);
  return info;
}

/** Nahfassung passend zur Dachplatte (gleiche Ebenen, Überstände und Höhen) */
function roofNear(acc: Acc, R: RoofSpec, near: RoofNear, info: RoofInfo): void {
  const r: RoofNear = { ...near, s: near.kind === 'thatch' ? near.s : R.s ?? near.s };
  const p = R.pitch, tp = Math.tan(p), cp = Math.cos(p), sp = Math.sin(p);
  const tv = R.t / cp;
  const ye = R.y0 - R.ovE * tp;
  const thatch = r.kind === 'thatch';
  if (R.kind === 'cone') {
    const Re = R.W / 2 + R.ovE;
    coneTiles(acc, r, Re, ye + tv, info.yTop);
    // Untersicht
    const n = 20;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2, Ri = R.W / 2 - 0.05;
      const q = (a: number, rr: number, y: number): V3 => [Math.sin(a) * rr, y, Math.cos(a) * rr];
      soffit(acc, r, q(a0, Ri, R.y0), q(a1, Ri, R.y0), q(a1, Re, ye), q(a0, Re, ye));
    }
    return;
  }
  const Zw = R.D / 2;
  if (R.kind === 'lean') {
    const X = R.W / 2 + R.ovG, Zlo = Zw + R.ovE, Zhi = -Zw;
    const yb = (z: number) => R.y0 - (z + Zw) * tp;
    if (thatch) {
      thatchHull(acc, r, { X, Z: (Zlo - Zhi) / 2, t: tv, cp, axis: () => 'z', ridge: null, top: (_x, z) => yb(z) + tv, soft: (_x, z) => yb(z + (Zlo + Zhi) / 2) + tv, leanBack: true });
      return;
    }
    tileSlope(acc, { o: [0, yb(Zlo) + tv, Zlo], u: [1, 0, 0], v: [0, sp, -cp], n: [0, cp, sp], len: (Zlo - Zhi) / cp, left: () => -X, right: () => X, eave: true }, r);
    soffit(acc, r, [-X, yb(Zhi), Zhi], [X, yb(Zhi), Zhi], [X, yb(Zlo), Zlo], [-X, yb(Zlo), Zlo], 0.42, 0.7);
    fascia(acc, r, [-X, yb(Zlo) - 0.02, Zlo - 0.02], [X, yb(Zlo) - 0.02, Zlo - 0.02], tv + 0.04, [0, 0, 1]);
    for (const sx of [-1, 1]) fascia(acc, r, [sx * X, yb(Zlo) - 0.03, Zlo], [sx * X, yb(Zhi) - 0.03, Zhi], tv + 0.05, [sx, 0, 0]);
    return;
  }
  const hip = R.kind === 'hip' || R.kind === 'pyramid';
  const W = R.kind === 'pyramid' ? R.D : R.W;
  const X = W / 2 + (hip ? R.ovE : R.ovG), Z = Zw + R.ovE;
  const yR = R.y0 + Zw * tp + tv;
  const zK = R.kind === 'halfhip' ? (R.hipFrac ?? 0.4) * Zw : 0;
  const yK = R.y0 + (Zw - zK) * tp + tv;
  const xr = R.kind === 'halfhip' ? X - zK : hip ? Math.max(0, (W - R.D) / 2) : X;
  if (thatch) {
    const k = 0.34;
    const soft = (x: number, z: number) => {
      let y = smin(yR - z * tp, yR + z * tp, k);
      if (R.kind !== 'gable') {
        const e = hip ? ye + tv : yK;
        y = smin(smin(y, e + (X - x) * tp, k), e + (X + x) * tp, k);
      }
      return y;
    };
    thatchHull(acc, r, {
      X, Z, t: tv, cp, top: (x, z) => info.top(x, z), soft, ridge: r.ridge === false ? null : xr,
      axis: (x, z) => (R.kind !== 'gable' && (hip ? ye + tv : yK) + (X - Math.abs(x)) * tp < yR - Math.abs(z) * tp ? 'x' : 'z'),
    });
    for (const sz of [1, -1]) soffit(acc, r, [-X + 0.3, R.y0 + 0.02, sz * (Zw - 0.1)], [X - 0.3, R.y0 + 0.02, sz * (Zw - 0.1)], [X - 0.3, ye + 0.02, sz * (Z - 0.3)], [-X + 0.3, ye + 0.02, sz * (Z - 0.3)]);
    return;
  }
  const S = hip ? 0 : r.sag ?? 0;
  const len = Z / cp;
  const sag = S ? (u: number, v: number) => S * Math.sin((Math.PI * (u + X)) / (2 * X)) * Math.max(0, v / len) ** 1.4 : undefined;
  const vK = (Z - zK) / cp;
  const left = (v: number) => (hip ? -X + v * cp : R.kind === 'halfhip' ? -X + Math.max(0, v - vK) * cp : -X);
  for (const sz of [1, -1]) {
    const sl: Slope = { o: [0, ye + tv, sz * Z], u: [1, 0, 0], v: [0, sp, -sz * cp], n: [0, cp, sz * sp], len, left, right: (v) => -left(v), sag, eave: true };
    tileSlope(acc, sl, r);
    // Untersicht: Überstand hell, Dachraum dunkel
    const xe = hip ? W / 2 : X;
    soffit(acc, r, [-xe, R.y0, sz * Zw], [xe, R.y0, sz * Zw], [X, ye, sz * Z], [-X, ye, sz * Z]);
    if (R.kind === 'gable') soffit(acc, r, [-X, yR - tv, 0], [X, yR - tv, 0], [X, R.y0, sz * Zw], [-X, R.y0, sz * Zw], 0.5, 0.5);
    fascia(acc, r, [-X, ye - 0.02, sz * (Z - 0.02)], [X, ye - 0.02, sz * (Z - 0.02)], tv + 0.04, [0, 0, sz]);
    if (!hip) for (const sx of [-1, 1]) fascia(acc, r, [sx * X, ye - 0.02, sz * Z], [sx * X, (R.kind === 'gable' ? yR : yK) - tv - 0.02, sz * zK], tv + 0.04, [sx, 0, 0]);
  }
  if (hip || R.kind === 'halfhip') {
    const zE = hip ? Z : zK, yE = hip ? ye + tv : yK;
    for (const sx of [1, -1]) {
      tileSlope(acc, { o: [sx * X, yE, 0], u: [0, 0, 1], v: [-sx * cp, sp, 0], n: [sx * sp, cp, 0], len: zE / cp, left: (v) => -zE + v * cp, right: (v) => zE - v * cp, eave: true }, r);
      if (hip) soffit(acc, r, [sx * (W / 2), R.y0, -Zw], [sx * (W / 2), R.y0, Zw], [sx * X, ye, Z], [sx * X, ye, -Z]);
      fascia(acc, r, [sx * (X - 0.02), yE - tv - 0.02, -zE], [sx * (X - 0.02), yE - tv - 0.02, zE], tv + 0.04, [sx, 0, 0]);
    }
  }
  if (r.ridge === false) return;
  const rad = r.kind === 'slate' ? 0.11 : 0.125;
  if (xr > 0.05) ridgeTiles(acc, r, [-xr - (hip ? 0 : 0.04), yR - 0.045, 0], [xr + (hip ? 0 : 0.04), yR - 0.045, 0], rad, S / cp);
  if (hip || R.kind === 'halfhip') {
    const zE = hip ? Z : zK, yE = hip ? ye + tv : yK;
    for (const sx of [1, -1]) for (const sz of [1, -1]) ridgeTiles(acc, r, [sx * (X + 0.02), yE - 0.035, sz * (zE + 0.02)], [sx * xr, yR - 0.05, 0], rad * 0.92);
  }
}

function roofSlab(acc: Acc, mat: THREE.Material, R: RoofSpec, opt: RoofOpts): RoofInfo {
  const p = R.pitch;
  const tp = Math.tan(p);
  const cp = Math.cos(p);
  const tv = R.t / cp;
  const s = R.s ?? 1.6;
  const o: PO = { cast: opt.cast, detail: opt.near ? 'far' : undefined };
  const ok: PO = { ...o, uv: 'keep' };
  const ridgeR = opt.ridge === 'thatch' ? 0.3 : 0.12;

  const cap = (a: V3, b: V3) => {
    if (opt.ridge === 'none') return;
    acc.cylBetween(mat, a, b, ridgeR, opt.ridge === 'thatch' ? 10 : 7, { ...o, uv: 'world', s });
  };

  switch (R.kind) {
    case 'gable': {
      const X = R.W / 2 + R.ovG, Z = R.D / 2 + R.ovE;
      const ye = R.y0 - R.ovE * tp, yR = R.y0 + (R.D / 2) * tp;
      const uv = (x: number, z: number): [number, number] => [x / s, (Z - Math.abs(z)) / cp / s];
      for (const sz of [1, -1]) {
        const top: V3[] = [[-X, ye + tv, sz * Z], [X, ye + tv, sz * Z], [X, yR + tv, 0], [-X, yR + tv, 0]];
        acc.poly(mat, top, ok, top.map((q) => uv(q[0], q[2])), [0, 1, sz]);
        const bot: V3[] = [[-X, ye, sz * Z], [X, ye, sz * Z], [X, yR, 0], [-X, yR, 0]];
        acc.poly(mat, bot, ok, bot.map((q) => uv(q[0], q[2])), [0, -1, -sz * 0.3]);
        acc.poly(mat, [[-X, ye, sz * Z], [X, ye, sz * Z], [X, ye + tv, sz * Z], [-X, ye + tv, sz * Z]], { ...o, uv: 'world', s }, undefined, [0, 0, sz]);
        for (const sx of [1, -1]) {
          acc.poly(mat, [[sx * X, ye, sz * Z], [sx * X, yR, 0], [sx * X, yR + tv, 0], [sx * X, ye + tv, sz * Z]], { ...o, uv: 'world', s }, undefined, [sx, 0, 0]);
        }
      }
      cap([-X - 0.03, yR + tv - 0.04, 0], [X + 0.03, yR + tv - 0.04, 0]);
      if (opt.barge) {
        const bo: PO = { color: opt.barge.color, detail: 'detail', cast: false };
        for (const sx of [1, -1]) for (const sz of [1, -1]) {
          acc.beam(opt.barge.mat, [sx * (X + 0.04), ye + tv * 0.35, sz * (Z + 0.02)], [sx * (X + 0.04), yR + tv * 0.35, 0], 0.07, 0.3, bo);
        }
      }
      return {
        yTop: yR + tv + (opt.ridge === 'none' ? 0 : ridgeR),
        ye,
        top: (_x, z) => R.y0 + (R.D / 2 - Math.abs(z)) * tp + tv,
        under: (_x, z) => R.y0 + (R.D / 2 - Math.abs(z)) * tp,
        gableTop: yR,
      };
    }
    case 'hip':
    case 'pyramid': {
      const W = R.kind === 'pyramid' ? R.D : R.W;
      const X = W / 2 + R.ovE, Z = R.D / 2 + R.ovE;
      const r = Math.max(0, (W - R.D) / 2);
      const ye = R.y0 - R.ovE * tp, yR = R.y0 + (R.D / 2) * tp;
      for (const off of [tv, 0]) {
        const up = off > 0;
        for (const sz of [1, -1]) {
          const pts: V3[] = r > 1e-3
            ? [[-X, ye + off, sz * Z], [X, ye + off, sz * Z], [r, yR + off, 0], [-r, yR + off, 0]]
            : [[-X, ye + off, sz * Z], [X, ye + off, sz * Z], [0, yR + off, 0]];
          acc.poly(mat, pts, ok, pts.map((q) => [q[0] / s, (Z - Math.abs(q[2])) / cp / s]), up ? [0, 1, sz] : [0, -1, -sz * 0.3]);
        }
        for (const sx of [1, -1]) {
          const pts: V3[] = [[sx * X, ye + off, -Z], [sx * X, ye + off, Z], [sx * r, yR + off, 0]];
          acc.poly(mat, pts, ok, pts.map((q) => [q[2] / s, (X - Math.abs(q[0])) / cp / s]), up ? [sx, 1, 0] : [-sx * 0.3, -1, 0]);
        }
      }
      for (const sz of [1, -1]) acc.poly(mat, [[-X, ye, sz * Z], [X, ye, sz * Z], [X, ye + tv, sz * Z], [-X, ye + tv, sz * Z]], { ...o, uv: 'world', s }, undefined, [0, 0, sz]);
      for (const sx of [1, -1]) acc.poly(mat, [[sx * X, ye, -Z], [sx * X, ye, Z], [sx * X, ye + tv, Z], [sx * X, ye + tv, -Z]], { ...o, uv: 'world', s }, undefined, [sx, 0, 0]);
      if (opt.ridge !== 'none') {
        const rr = ridgeR * 0.85;
        for (const sx of [1, -1]) for (const sz of [1, -1]) {
          acc.cylBetween(mat, [sx * X, ye + tv - 0.02, sz * Z], [sx * r, yR + tv - 0.03, 0], rr, 6, { ...o, s });
        }
        if (r > 1e-3) cap([-r, yR + tv - 0.04, 0], [r, yR + tv - 0.04, 0]);
      }
      return {
        yTop: yR + tv + ridgeR,
        ye,
        top: (x, z) => R.y0 + Math.min(R.D / 2 - Math.abs(z), W / 2 - Math.abs(x)) * tp + tv,
        under: (x, z) => R.y0 + Math.min(R.D / 2 - Math.abs(z), W / 2 - Math.abs(x)) * tp,
        gableTop: R.y0,
      };
    }
    case 'halfhip': {
      const X = R.W / 2 + R.ovG, Z = R.D / 2 + R.ovE;
      const zK = (R.hipFrac ?? 0.4) * (R.D / 2);
      const ye = R.y0 - R.ovE * tp, yR = R.y0 + (R.D / 2) * tp, yK = R.y0 + (R.D / 2 - zK) * tp;
      const xr = X - zK;
      for (const off of [tv, 0]) {
        const up = off > 0;
        for (const sz of [1, -1]) {
          const pts: V3[] = [[-X, ye + off, sz * Z], [X, ye + off, sz * Z], [X, yK + off, sz * zK], [xr, yR + off, 0], [-xr, yR + off, 0], [-X, yK + off, sz * zK]];
          acc.poly(mat, pts, ok, pts.map((q) => [q[0] / s, (Z - Math.abs(q[2])) / cp / s]), up ? [0, 1, sz] : [0, -1, -sz * 0.3]);
        }
        for (const sx of [1, -1]) {
          const pts: V3[] = [[sx * X, yK + off, -zK], [sx * X, yK + off, zK], [sx * xr, yR + off, 0]];
          acc.poly(mat, pts, ok, pts.map((q) => [q[2] / s, (X - Math.abs(q[0])) / cp / s]), up ? [sx, 1, 0] : [-sx * 0.3, -1, 0]);
        }
      }
      const w: PO = { ...o, uv: 'world', s };
      for (const sz of [1, -1]) acc.poly(mat, [[-X, ye, sz * Z], [X, ye, sz * Z], [X, ye + tv, sz * Z], [-X, ye + tv, sz * Z]], w, undefined, [0, 0, sz]);
      for (const sx of [1, -1]) {
        acc.poly(mat, [[sx * X, yK, -zK], [sx * X, yK, zK], [sx * X, yK + tv, zK], [sx * X, yK + tv, -zK]], w, undefined, [sx, 0, 0]);
        for (const sz of [1, -1]) {
          acc.poly(mat, [[sx * X, ye, sz * Z], [sx * X, yK, sz * zK], [sx * X, yK + tv, sz * zK], [sx * X, ye + tv, sz * Z]], w, undefined, [sx, 0, 0]);
        }
      }
      if (opt.ridge !== 'none') {
        cap([-xr, yR + tv - 0.06, 0], [xr, yR + tv - 0.06, 0]);
        for (const sx of [1, -1]) for (const sz of [1, -1]) {
          acc.cylBetween(mat, [sx * X, yK + tv - 0.04, sz * zK], [sx * xr, yR + tv - 0.06, 0], ridgeR * 0.7, 7, w);
        }
      }
      if (opt.barge) {
        const bo: PO = { color: opt.barge.color, detail: 'detail', cast: false };
        for (const sx of [1, -1]) for (const sz of [1, -1]) {
          acc.beam(opt.barge.mat, [sx * (X + 0.04), ye + tv * 0.35, sz * (Z + 0.02)], [sx * (X + 0.04), yK + tv * 0.35, sz * zK], 0.07, 0.3, bo);
        }
      }
      return {
        yTop: yR + tv + ridgeR,
        ye,
        top: (x, z) => Math.min(R.y0 + (R.D / 2 - Math.abs(z)) * tp, yK + (X - Math.abs(x)) * tp) + tv,
        under: (x, z) => Math.min(R.y0 + (R.D / 2 - Math.abs(z)) * tp, yK + (X - Math.abs(x)) * tp),
        gableTop: yK,
      };
    }
    case 'lean': {
      // Hohe Seite bei z = −D/2 (an der Hauswand), fällt nach +z ab
      const X = R.W / 2 + R.ovG, Zlo = R.D / 2 + R.ovE, Zhi = -R.D / 2;
      const yb = (z: number) => R.y0 - (z + R.D / 2) * tp;
      const uv = (x: number, z: number): [number, number] => [x / s, (Zlo - z) / cp / s];
      const top: V3[] = [[-X, yb(Zlo) + tv, Zlo], [X, yb(Zlo) + tv, Zlo], [X, yb(Zhi) + tv, Zhi], [-X, yb(Zhi) + tv, Zhi]];
      acc.poly(mat, top, ok, top.map((q) => uv(q[0], q[2])), [0, 1, 0.3]);
      const bot: V3[] = [[-X, yb(Zlo), Zlo], [X, yb(Zlo), Zlo], [X, yb(Zhi), Zhi], [-X, yb(Zhi), Zhi]];
      acc.poly(mat, bot, ok, bot.map((q) => uv(q[0], q[2])), [0, -1, 0]);
      const w: PO = { ...o, uv: 'world', s };
      acc.poly(mat, [[-X, yb(Zlo), Zlo], [X, yb(Zlo), Zlo], [X, yb(Zlo) + tv, Zlo], [-X, yb(Zlo) + tv, Zlo]], w, undefined, [0, 0, 1]);
      acc.poly(mat, [[-X, yb(Zhi), Zhi], [X, yb(Zhi), Zhi], [X, yb(Zhi) + tv, Zhi], [-X, yb(Zhi) + tv, Zhi]], w, undefined, [0, 0, -1]);
      for (const sx of [1, -1]) acc.poly(mat, [[sx * X, yb(Zlo), Zlo], [sx * X, yb(Zhi), Zhi], [sx * X, yb(Zhi) + tv, Zhi], [sx * X, yb(Zlo) + tv, Zlo]], w, undefined, [sx, 0, 0]);
      return { yTop: R.y0 + tv, ye: yb(Zlo), top: (_x, z) => yb(z) + tv, under: (_x, z) => yb(z), gableTop: R.y0 };
    }
    case 'cone': {
      const Rw = R.W / 2;
      const Re = Rw + R.ovE;
      const seg = R.seg ?? 20;
      const ye = R.y0 - R.ovE * tp, yA = R.y0 + Rw * tp;
      const slant = Re / cp;
      for (let i = 0; i < seg; i++) {
        const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2, am = (a0 + a1) / 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        // Oberseite: in zwei Lagen geteilt, damit die UV-Verzerrung zur Spitze hin gering bleibt
        const mid = 0.55;
        const rm = Re * (1 - mid);
        const ym = ye + (yA - ye) * mid;
        const quad: V3[] = [[Re * c0, ye + tv, Re * s0], [Re * c1, ye + tv, Re * s1], [rm * c1, ym + tv, rm * s1], [rm * c0, ym + tv, rm * s0]];
        const u0 = (a0 * Re) / s, u1 = (a1 * Re) / s;
        acc.poly(mat, quad, ok, [[u0, 0], [u1, 0], [u1, (slant * mid) / s], [u0, (slant * mid) / s]], [Math.cos(am), 1, Math.sin(am)]);
        const tri: V3[] = [[rm * c0, ym + tv, rm * s0], [rm * c1, ym + tv, rm * s1], [0, yA + tv, 0]];
        const um0 = (a0 * rm) / s, um1 = (a1 * rm) / s;
        acc.poly(mat, tri, ok, [[um0, (slant * mid) / s], [um1, (slant * mid) / s], [(um0 + um1) / 2, slant / s]], [Math.cos(am), 1, Math.sin(am)]);
        // Untersicht + Stirn
        acc.poly(mat, [[Re * c0, ye, Re * s0], [Re * c1, ye, Re * s1], [0, ye, 0]], { ...o, uv: 'world', s }, undefined, [0, -1, 0]);
        acc.poly(mat, [[Re * c0, ye, Re * s0], [Re * c1, ye, Re * s1], [Re * c1, ye + tv, Re * s1], [Re * c0, ye + tv, Re * s0]], { ...o, uv: 'world', s }, undefined, [Math.cos(am), 0, Math.sin(am)]);
      }
      return {
        yTop: yA + tv,
        ye,
        top: (x, z) => R.y0 + (Rw - Math.hypot(x, z)) * tp + tv,
        under: (x, z) => R.y0 + (Rw - Math.hypot(x, z)) * tp,
        gableTop: R.y0,
      };
    }
  }
}
