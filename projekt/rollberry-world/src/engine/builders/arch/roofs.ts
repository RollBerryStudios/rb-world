import type * as THREE from 'three';
import { Acc, type PO, type V3 } from './mesh';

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
}

export function buildRoof(acc: Acc, mat: THREE.Material, R: RoofSpec, opt: RoofOpts = {}): RoofInfo {
  const p = R.pitch;
  const tp = Math.tan(p);
  const cp = Math.cos(p);
  const tv = R.t / cp;
  const s = R.s ?? 1.6;
  const o: PO = { cast: opt.cast };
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
