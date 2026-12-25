import type * as THREE from 'three';
import { hash01 } from '../texgen';
import { Acc, type V3 } from './mesh';
import { Patch, sstep, vnoise } from './near';

/**
 * Nahfassungen der Dächer (Stufe 'detail', ohne Schattenwurf – den wirft weiter die einfache Dachplatte):
 *  - Ziegel/Schiefer: einzelne Lagen mit echter Stufe von Reihe zu Reihe, geformte Traufziegel, Firstziegel aus
 *    Hohlpfannen, leicht durchhängender First
 *  - Stroh: eine weiche, dicke Hülle mit gerundeter Traufe und aufgesetzter Firsthaube
 */
export interface RoofNear {
  kind: 'tile' | 'slate' | 'thatch';
  mat: THREE.Material;
  /** Grundton (Vertex-Farbe) */
  color: string;
  /** Meter je Texturwiederholung (die Lagen folgen den Reihen der Textur) */
  s: number;
  /** Holz der Untersicht */
  wood?: { mat: THREE.Material; planks: THREE.Material; color: string };
  /** Durchhang des Firsts (m) */
  sag?: number;
  seed: number;
  ridge?: boolean;
}

/** Reihen je Texturwiederholung und Anteil des sichtbaren Fußes – muss zu `roofTileTexture`/`slateTexture` passen */
const COURSE = { tile: { rows: 8, tail: 0.42, lift: 0.03 }, slate: { rows: 10, tail: 0.32, lift: 0.016 } } as const;
const TILE_COLS = 8;
/**
 * Helligkeit der Reihenstirn in der Stufe 'detail': nahe an der Fläche, sonst flimmern die nur wenige Millimeter hohen
 * dunklen Kanten ab etwa 25 m als Bogenmuster. Den kräftigen Schatten trägt eine eigene Lage der Stufe 'fine'.
 */
const RISER = 0.86;
const mul3 = (c: V3, f: number): V3 => [c[0] * f, c[1] * f, c[2] * f];

/** ebene Dachfläche: Ursprung an der Traufe (Oberseite), u entlang der Traufe, v hangaufwärts */
export interface Slope {
  o: V3;
  u: V3;
  v: V3;
  n: V3;
  /** Länge hangaufwärts */
  len: number;
  /** Grenzen in u je v (geradlinig) */
  left(v: number): number;
  right(v: number): number;
  /** Durchhang (m, entgegen der Normalen) */
  sag?(u: number, v: number): number;
  /** Traufziegel ausformen (nicht an der Kante eines Krüppelwalms) */
  eave?: boolean;
}

const at = (sl: Slope, u: number, v: number, h: number): V3 => {
  const hh = h - (sl.sag ? sl.sag(u, v) : 0);
  return [sl.o[0] + sl.u[0] * u + sl.v[0] * v + sl.n[0] * hh, sl.o[1] + sl.u[1] * u + sl.v[1] * v + sl.n[1] * hh, sl.o[2] + sl.u[2] * u + sl.v[2] * v + sl.n[2] * hh];
};

const tilt = (sl: Slope, a: number, b: number): V3 => {
  // Normale um a (entlang u) und b (entlang v) geneigt
  const r: V3 = [sl.n[0] + sl.u[0] * a + sl.v[0] * b, sl.n[1] + sl.u[1] * a + sl.v[1] * b, sl.n[2] + sl.u[2] * a + sl.v[2] * b];
  const l = Math.hypot(r[0], r[1], r[2]);
  return [r[0] / l, r[1] / l, r[2] / l];
};

/** Witterung: großflächige Flecken (Moos grünlich-dunkel, ausgeblichen warm), zur Traufe hin dunkler */
function weather(u: number, v: number, len: number, seed: number, kind: 'tile' | 'slate'): V3 {
  const a = vnoise(u * 0.45, v * 0.45, seed), b = vnoise(u * 1.3, v * 1.1, seed + 9), c = vnoise(u * 0.3, v * 0.6, seed + 17);
  const f = (0.84 + 0.2 * a + 0.12 * b) * (0.84 + 0.16 * sstep(0, 1.4, v)) * (0.95 + 0.05 * sstep(len, len - 0.6, v));
  const moss = sstep(0.6, 0.85, c) * (0.35 + 0.5 * sstep(1.8, 0, v));
  const warm = (b - 0.5) * (kind === 'tile' ? 0.16 : 0.05);
  return [f * (1 + warm) * (1 - 0.34 * moss), f * (1 + moss * 0.02), f * (1 - warm) * (1 - 0.3 * moss)];
}

export function tileSlope(acc: Acc, sl: Slope, r: RoofNear): void {
  const kind = r.kind === 'slate' ? 'slate' : 'tile';
  const C = COURSE[kind];
  const e = r.s / C.rows;
  const o = C.tail * e;
  const pa = new Patch(), shadow = new Patch();
  // Schattenkante knapp vor der Stirn (hangabwärts)
  const down = (p: V3): V3 => [p[0] - sl.v[0] * 0.004, p[1] - sl.v[1] * 0.004, p[2] - sl.v[2] * 0.004];
  const dh: V3 = [-sl.v[0], -sl.v[1], -sl.v[2]];
  const K = Math.ceil((sl.len + o) / e);
  const uv = (u: number, v: number): [number, number] => [u / r.s, v / r.s];
  for (let k = 0; k <= K; k++) {
    const v0 = Math.max(0, k * e - o), v1 = Math.min(sl.len, (k + 1) * e - o + 0.02);
    if (v1 - v0 < 0.01) continue;
    const l0 = sl.left(v0), r0 = sl.right(v0), l1 = sl.left(v1), r1 = sl.right(v1);
    if (r0 - l0 < 0.02) continue;
    const n = Math.max(1, Math.round((r0 - l0) / 1.1));
    const lift = (j: number) => C.lift * (0.75 + 0.5 * hash01(j, k, r.seed));
    const row = 0.95 + 0.1 * hash01(k, 3, r.seed);
    for (let j = 0; j < n; j++) {
      const a = j / n, b = (j + 1) / n;
      const ua0 = l0 + (r0 - l0) * a, ub0 = l0 + (r0 - l0) * b, ua1 = l1 + (r1 - l1) * a, ub1 = l1 + (r1 - l1) * b;
      const ha = lift(j), hb = lift(j + 1);
      const nn = tilt(sl, (hash01(j, k, r.seed + 1) - 0.5) * 0.07, C.lift / e + (hash01(j, k, r.seed + 2) - 0.5) * 0.06);
      const seg = row * (0.94 + 0.12 * hash01(j, k, r.seed + 3));
      const col = (u: number, v: number): V3 => {
        const w = weather(u, v, sl.len, r.seed, kind);
        return [w[0] * seg, w[1] * seg, w[2] * seg];
      };
      pa.quad([at(sl, ua0, v0, ha), at(sl, ub0, v0, hb), at(sl, ub1, v1, 0.002), at(sl, ua1, v1, 0.002)], nn, [uv(ua0, v0), uv(ub0, v0), uv(ub1, v1), uv(ua1, v1)], [col(ua0, v0), col(ub0, v0), col(ub1, v1), col(ua1, v1)]);
      // Stirn der Reihe
      if (k > 0) {
        const q: [V3, V3, V3, V3] = [at(sl, ua0, v0, 0), at(sl, ub0, v0, 0), at(sl, ub0, v0, hb), at(sl, ua0, v0, ha)];
        const w = col((ua0 + ub0) / 2, v0);
        const uq: [number, number][] = [uv(ua0, v0 + e * 0.3), uv(ub0, v0 + e * 0.3), uv(ub0, v0 + e * 0.45), uv(ua0, v0 + e * 0.45)];
        pa.quad(q, nn, uq, [mul3(w, RISER), mul3(w, RISER), mul3(w, RISER), mul3(w, RISER)], dh);
        shadow.quad([down(q[0]), down(q[1]), down(q[2]), down(q[3])], nn, uq, 0.42, dh);
      }
    }
    // Treppung am Ortgang schließen
    for (const [u0, u1, sgn] of [[l0, l1, -1], [r0, r1, 1]] as const) {
      const nn: V3 = [sl.u[0] * sgn, sl.u[1] * sgn, sl.u[2] * sgn];
      pa.tri([at(sl, u0, v0, 0), at(sl, u0, v0, C.lift), at(sl, u1, v1, 0)], [nn, nn, nn], [uv(u0, v0), uv(u0, v0 + 0.03), uv(u1, v1)], [0.7, 0.7, 0.7]);
    }
  }
  if (sl.eave) eaveTiles(pa, sl, r, kind, e, o);
  pa.flush(acc, r.mat, { color: r.color });
  shadow.flush(acc, r.mat, { color: r.color, detail: 'fine' });
}

/** Traufreihe aus einzeln ausgeformten Ziegeln; Umriss und UV folgen den gemalten Ziegeln der Textur */
function eaveTiles(pa: Patch, sl: Slope, r: RoofNear, kind: 'tile' | 'slate', e: number, o: number): void {
  const L = sl.left(0), R = sl.right(0);
  const w = kind === 'tile' ? r.s / TILE_COLS : 0.17;
  const hw = w / 2 - 0.004;
  const vTop = e * 0.9, th = kind === 'tile' ? 0.024 : 0.014;
  const j0 = Math.ceil((L + hw) / w - 0.5), j1 = Math.floor((R - hw) / w - 0.5);
  for (let j = j0; j <= j1; j++) {
    const cu = (j + 0.5) * w;
    const q = hash01(j, 91, r.seed);
    const h0 = 0.035 + q * 0.012, drop = -0.045 - hash01(j, 92, r.seed) * 0.018, tw = (hash01(j, 93, r.seed) - 0.5) * 0.02;
    const wt = weather(cu, 0.1, sl.len, r.seed, kind);
    const f0 = 0.8 + 0.36 * hash01(j, 94, r.seed), warm = (hash01(j, 95, r.seed) - 0.5) * (kind === 'tile' ? 0.2 : 0.06);
    const col: V3 = [wt[0] * f0 * (1 + warm), wt[1] * f0, wt[2] * f0 * (1 - warm)];
    const N = 5;
    const edge: [number, number][] = [];
    for (let i = 0; i <= N; i++) {
      const x = -1 + (2 * i) / N;
      // Biberschwanz rund, Schieferplatte mit gestutzten Ecken
      const y = kind === 'tile' ? o * (1 - Math.sqrt(Math.max(0, 1 - x * x))) : Math.max(0, Math.abs(x) - 0.6) * 0.05;
      edge.push([x * hw, y + drop]);
    }
    const nn = tilt(sl, tw, 0.1);
    const P0 = edge.map(([x, v]) => at(sl, cu + x + tw * 0.2, v, h0)), P1 = edge.map(([x, v]) => at(sl, cu + x + tw * 0.2, v, h0 - th));
    // UV in den Körper eines Ziegels (ohne Fugen)
    const uvq = (x: number, v: number): [number, number] => [(cu + x * 0.86) / r.s, (e * 0.05 + ((v - drop) / (vTop - drop)) * e * 0.5) / r.s];
    const tl = at(sl, cu - hw, vTop, 0.02), tr = at(sl, cu + hw, vTop, 0.02), tc = at(sl, cu, vTop, 0.02);
    const mid = N / 2;
    for (let i = 0; i < N; i++) {
      const top = i < mid - 0.5 ? tl : i > mid - 0.5 ? tr : tc;
      const tx = i < mid - 0.5 ? -hw : i > mid - 0.5 ? hw : 0;
      pa.tri([P0[i], P0[i + 1], top], [nn, nn, nn], [uvq(edge[i][0], edge[i][1]), uvq(edge[i + 1][0], edge[i + 1][1]), uvq(tx, vTop)], [col, col, col]);
      const dn: V3 = [-sl.v[0], -sl.v[1], -sl.v[2]];
      pa.quad([P1[i], P1[i + 1], P0[i + 1], P0[i]], dn, [uvq(edge[i][0], edge[i][1]), uvq(edge[i + 1][0], edge[i + 1][1]), uvq(edge[i + 1][0], edge[i + 1][1] + 0.02), uvq(edge[i][0], edge[i][1] + 0.02)], [col, col, col, col]);
      const un: V3 = [-sl.n[0], -sl.n[1], -sl.n[2]];
      const dk: V3 = [col[0] * 0.5, col[1] * 0.5, col[2] * 0.5];
      if (i === 0) pa.quad([P1[0], P1[N], at(sl, cu + hw, 0.06, h0 - th), at(sl, cu - hw, 0.06, h0 - th)], un, [uvq(-hw, drop), uvq(hw, drop), uvq(hw, 0.06), uvq(-hw, 0.06)], [dk, dk, dk, dk]);
    }
    // Zwickel zwischen Fußpunkt und Oberkante links/rechts der Mitte
    pa.tri([P0[2], tc, tl], [nn, nn, nn], [uvq(edge[2][0], edge[2][1]), uvq(0, vTop), uvq(-hw, vTop)], [col, col, col]);
    pa.tri([P0[3], tr, tc], [nn, nn, nn], [uvq(edge[3][0], edge[3][1]), uvq(hw, vTop), uvq(0, vTop)], [col, col, col]);
  }
}

/** First oder Grat aus einzelnen Hohlziegeln (von a nach b, jeder greift über den vorigen); `sag` = Durchhang in der Mitte */
export function ridgeTiles(acc: Acc, r: RoofNear, a: V3, b: V3, rad: number, sag = 0): void {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const n = Math.max(1, Math.round(len / 0.36));
  const dx = (b[0] - a[0]) / len, dy = (b[1] - a[1]) / len, dz = (b[2] - a[2]) / len;
  // seitlich (waagerecht): s = d × y; oben: s × d
  const sl = Math.hypot(dx, dz) || 1;
  const sx = -dz / sl, sz = dx / sl;
  const up: V3 = [-sz * dy, sl, sx * dy];
  const pa = new Patch();
  const S = 6;
  for (let i = 0; i < n; i++) {
    const q = hash01(i, 41, r.seed), q2 = hash01(i, 42, r.seed);
    const t0 = (i - 0.12) / n, t1 = (i + 1) / n;
    const c0 = rad * (1.1 + q * 0.08), c1 = rad * (0.93 + q2 * 0.05);
    const lift = 0.012 + q * 0.012, yaw = (q2 - 0.5) * 0.05;
    const f0 = 0.8 + 0.34 * hash01(i, 43, r.seed), warm = (hash01(i, 44, r.seed) - 0.5) * (r.kind === 'tile' ? 0.22 : 0.06);
    const col: V3 = [f0 * (1 + warm), f0, f0 * (1 - warm)];
    const ring = (t: number, c: number, h: number, off: number): { p: V3; n: V3 }[] => {
      const g = sag * 4 * t * (1 - t);
      const px = a[0] + (b[0] - a[0]) * t + sx * off, py = a[1] + (b[1] - a[1]) * t - g, pz = a[2] + (b[2] - a[2]) * t + sz * off;
      const out: { p: V3; n: V3 }[] = [];
      for (let k = 0; k <= S; k++) {
        const th = -0.12 * Math.PI + (k / S) * Math.PI * 1.24;
        const cs = Math.cos(th), sn = Math.sin(th);
        const nn: V3 = [sx * cs + up[0] * sn, up[1] * sn, sz * cs + up[2] * sn];
        out.push({ n: nn, p: [px + nn[0] * c + up[0] * h, py + nn[1] * c + up[1] * h, pz + nn[2] * c + up[2] * h] });
      }
      return out;
    };
    const A = ring(t0, c0, lift, yaw), B = ring(t1, c1, 0, -yaw), I = ring(t0, c0 - 0.022, lift, yaw);
    const uk = (k: number, v: number): [number, number] => [((i * 3 + 0.12 + (k / S) * 0.76) * (r.s / TILE_COLS)) / r.s, ((i % 5) * 0.2 + 0.05 + v * 0.5 * (r.s / 8)) / r.s];
    for (let k = 0; k < S; k++) {
      const s0 = k === 0 || k === S - 1 ? 0.8 : 1;
      const c2: V3 = [col[0] * s0, col[1] * s0, col[2] * s0];
      pa.quad([A[k].p, A[k + 1].p, B[k + 1].p, B[k].p], [A[k].n, A[k + 1].n, B[k + 1].n, B[k].n], [uk(k, 0), uk(k + 1, 0), uk(k + 1, 1), uk(k, 1)], [c2, c2, c2, c2]);
      // Stirn (Wandstärke des Hohlziegels)
      pa.quad([I[k].p, I[k + 1].p, A[k + 1].p, A[k].p], [-dx, -dy, -dz], [uk(k, 0), uk(k + 1, 0), uk(k + 1, 0.1), uk(k, 0.1)], 0.62);
    }
  }
  pa.flush(acc, r.mat, { color: r.color });
}

// ───────────────────────── Stroh ─────────────────────────

/** weiches Minimum: rundet First, Grate und Kehlen */
export function smin(a: number, b: number, k: number): number {
  const h = Math.max(0, k - Math.abs(a - b)) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

export interface ThatchSpec {
  /** halbe Ausdehnung der Dachfläche (mit Überstand) */
  X: number;
  Z: number;
  /** Höhe der Oberseite (ungerundete Ebenen) */
  top(x: number, z: number): number;
  /** Rundung an First und Graten */
  soft(x: number, z: number): number;
  /** lotrechte Dicke */
  t: number;
  /** Neigung (für das UV hangaufwärts) */
  cp: number;
  /** hangabwärts zeigende Richtung an (x, z): 'z' Hauptflächen, 'x' Walm */
  axis(x: number, z: number): 'x' | 'z';
  /** Firstlinie (halbe Länge) und Höhe darüber; null = keine Haube (Pultdach) */
  ridge: number | null;
  /** halbe Ausdehnung des Hauses: außerhalb davon ist die Unterseite sichtbar */
  inner: { x: number; z: number };
  /** hohe Kante bei −Z (Pultdach): dort ohne Rundung an die Wand */
  leanBack?: boolean;
}

export function thatchHull(acc: Acc, r: RoofNear, q: ThatchSpec): void {
  const pa = new Patch();
  const inset = 0.16;
  const Xi = q.X - inset, Zi = q.Z - inset;
  const nx = Math.max(4, Math.round((2 * Xi) / 0.42)), nz = Math.max(4, Math.round((2 * Zi) / 0.36));
  const wob = (x: number, z: number) => (vnoise(x * 1.1, z * 1.1, r.seed) - 0.5) * 0.07 + (vnoise(x * 3.1, z * 2.6, r.seed + 4) - 0.5) * 0.03;
  const H = (x: number, z: number) => q.soft(x, z) + wob(x, z);
  const nrm = (x: number, z: number): V3 => {
    const d = 0.12;
    const gx = (H(x + d, z) - H(x - d, z)) / (2 * d), gz = (H(x, z + d) - H(x, z - d)) / (2 * d);
    const l = Math.hypot(gx, 1, gz);
    return [-gx / l, 1 / l, -gz / l];
  };
  const uvAt = (x: number, z: number, ax: 'x' | 'z'): [number, number] => (ax === 'z' ? [x / r.s, (q.Z - Math.abs(z)) / q.cp / r.s] : [z / r.s, (q.X - Math.abs(x)) / q.cp / r.s]);
  const col = (x: number, z: number): V3 => {
    const a = vnoise(x * 0.5, z * 0.5, r.seed + 1), b = vnoise(x * 1.6, z * 1.6, r.seed + 2), c = vnoise(x * 0.4, z * 0.4, r.seed + 3);
    const down = Math.min(q.X - Math.abs(x), q.Z - Math.abs(z));
    const f = (0.82 + 0.22 * a + 0.12 * b) * (0.86 + 0.14 * sstep(0, 0.9, down));
    const m = sstep(0.62, 0.86, c) * 0.4;
    return [f * (1 - 0.3 * m), f * (1 - 0.06 * m), f * (1 - 0.28 * m)];
  };
  const gx = (i: number) => -Xi + (2 * Xi * i) / nx, gz = (j: number) => -Zi + (2 * Zi * j) / nz;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const xa = gx(i), xb = gx(i + 1), za = gz(j), zb = gz(j + 1);
    const ax = q.axis((xa + xb) / 2, (za + zb) / 2);
    const pt = (x: number, z: number): V3 => [x, H(x, z), z];
    pa.quad([pt(xa, za), pt(xb, za), pt(xb, zb), pt(xa, zb)], [nrm(xa, za), nrm(xb, za), nrm(xb, zb), nrm(xa, zb)], [uvAt(xa, za, ax), uvAt(xb, za, ax), uvAt(xb, zb, ax), uvAt(xa, zb, ax)], [col(xa, za), col(xb, za), col(xb, zb), col(xa, zb)]);
  }
  // Unterseite des Überstands (über dem Haus verdeckt sie die Wand)
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const xa = gx(i), xb = gx(i + 1), za = gz(j), zb = gz(j + 1);
    if (Math.max(-xa, xb) < q.inner.x - 0.35 && Math.max(-za, zb) < q.inner.z - 0.35) continue;
    const pt = (x: number, z: number): V3 => [x, H(x, z) - q.t - 0.05, z];
    const dn = (x: number, z: number): V3 => { const n = nrm(x, z); return [-n[0], -n[1], -n[2]]; };
    pa.quad([pt(xa, za), pt(xb, za), pt(xb, zb), pt(xa, zb)], [dn(xa, za), dn(xb, za), dn(xb, zb), dn(xa, zb)], [[xa / r.s, za / r.s], [xb / r.s, za / r.s], [xb / r.s, zb / r.s], [xa / r.s, zb / r.s]], 0.42);
  }
  // Rand: gerundete Schnittkante ringsum
  type E = { x: number; z: number; ox: number; oz: number; s: number };
  const loop: E[] = [];
  let run = 0;
  const push = (x: number, z: number, ox: number, oz: number) => {
    const l = loop[loop.length - 1];
    if (l) run += Math.hypot(x - l.x, z - l.z);
    loop.push({ x, z, ox, oz, s: run });
  };
  const D = Math.SQRT1_2 * 1.25;
  for (let i = 0; i <= nx; i++) push(gx(i), Zi, i === 0 ? -D : i === nx ? D : 0, i === 0 || i === nx ? D : 1);
  for (let j = nz - 1; j >= 0; j--) push(Xi, gz(j), j === 0 ? D : 1, j === 0 ? -D : 0);
  for (let i = nx - 1; i >= 0; i--) push(gx(i), -Zi, i === 0 ? -D : 0, i === 0 ? -D : -1);
  for (let j = 1; j <= nz; j++) push(-Xi, gz(j), j === nz ? -D : -1, j === nz ? D : 0);
  // Profil: nach außen, nach unten, Farbe, Neigung der Normalen (1 = waagerecht nach außen, −1 = nach unten)
  const T = q.t;
  const prof = [[0, 0, 1, 0.1], [0.1, 0.02, 1, 0.5], [0.155, 0.07, 0.98, 0.9], [0.16, T * 0.42, 0.86, 1], [0.12, T * 0.8, 0.7, 0.7], [0.03, T, 0.52, -0.3], [0, T + 0.05, 0.42, -1]] as const;
  for (let k = 0; k + 1 < loop.length; k++) {
    const A = loop[k], B = loop[k + 1];
    if (q.leanBack && A.oz < -0.9 && B.oz < -0.9) continue;
    const point = (e: E, m: number): V3 => {
      const [o, d] = prof[m];
      const w = m > 1 && m < 6 ? (hash01(Math.round(e.s * 40), m, r.seed) - 0.5) * 0.035 : 0;
      const x = e.x + e.ox * (o + w), z = e.z + e.oz * (o + w);
      return [x, H(e.x + e.ox * Math.min(o, 0.1), e.z + e.oz * Math.min(o, 0.1)) - d, z];
    };
    const nor = (e: E, m: number): V3 => {
      const a = prof[m][3];
      const h = Math.max(0, 1 - Math.abs(1 - Math.abs(a)));
      const y = a < 0 ? -1 : 1 - Math.abs(a);
      const v: V3 = [e.ox * (a < 0 ? 0.2 : h + 0.05), y, e.oz * (a < 0 ? 0.2 : h + 0.05)];
      const l = Math.hypot(v[0], v[1], v[2]) || 1;
      return [v[0] / l, v[1] / l, v[2] / l];
    };
    for (let m = 0; m + 1 < prof.length; m++) {
      const c0 = col(A.x, A.z), c1 = col(B.x, B.z);
      const f0 = prof[m][2], f1 = prof[m + 1][2];
      const mul = (c: V3, f: number): V3 => [c[0] * f, c[1] * f, c[2] * f];
      const v0 = prof[m][1] / r.s, v1 = prof[m + 1][1] / r.s;
      pa.quad([point(A, m), point(B, m), point(B, m + 1), point(A, m + 1)], [nor(A, m), nor(B, m), nor(B, m + 1), nor(A, m + 1)], [[A.s / r.s, -v0], [B.s / r.s, -v0], [B.s / r.s, -v1], [A.s / r.s, -v1]], [mul(c0, f0), mul(c1, f0), mul(c1, f1), mul(c0, f1)], [(A.ox + B.ox) / 2, m === 0 ? 1 : -0.15, (A.oz + B.oz) / 2]);
    }
  }
  pa.flush(acc, r.mat, { color: r.color });
  if (q.ridge !== null) thatchRidge(acc, r, q, H, nrm);
}

/** Firsthaube: aufgesetzte Lage mit gebogtem Saum, gehalten von Haselruten */
function thatchRidge(acc: Acc, r: RoofNear, q: ThatchSpec, H: (x: number, z: number) => number, nrm: (x: number, z: number) => V3): void {
  const pa = new Patch();
  const R = q.ridge! + 0.1;
  const n = Math.max(6, Math.round((2 * R) / 0.17));
  const half = (x: number) => 0.62 + 0.13 * Math.abs(Math.sin((x * Math.PI) / 0.62));
  const M = 4;
  const lift = 0.075;
  const p = (x: number, k: number, sgn: number, h: number): V3 => {
    const z = sgn * half(x) * (k / M);
    const nn = nrm(x, z);
    return [x + nn[0] * h, H(x, z) + nn[1] * h, z + nn[2] * h];
  };
  const f = (x: number, k: number) => (0.86 + 0.2 * vnoise(x * 1.4, k, r.seed + 8)) * (k === M ? 0.92 : 1);
  for (let i = 0; i < n; i++) {
    const xa = -R + (2 * R * i) / n, xb = -R + (2 * R * (i + 1)) / n;
    for (const sg of [-1, 1]) {
      for (let k = 0; k < M; k++) {
        const uv = (x: number, kk: number): [number, number] => [x / r.s, (1 - kk / M) * 0.28];
        pa.quad([p(xa, k, sg, lift), p(xb, k, sg, lift), p(xb, k + 1, sg, lift), p(xa, k + 1, sg, lift)], [nrm(xa, sg * half(xa) * (k / M)), nrm(xb, sg * half(xb) * (k / M)), nrm(xb, sg * half(xb) * ((k + 1) / M)), nrm(xa, sg * half(xa) * ((k + 1) / M))], [uv(xa, k), uv(xb, k), uv(xb, k + 1), uv(xa, k + 1)], [f(xa, k), f(xb, k), f(xb, k + 1), f(xa, k + 1)]);
      }
      // Saum
      pa.quad([p(xa, M, sg, lift), p(xb, M, sg, lift), p(xb, M, sg, -0.03), p(xa, M, sg, -0.03)], [0, -0.3, sg * 0.95], [[xa / r.s, 0], [xb / r.s, 0], [xb / r.s, 0.04], [xa / r.s, 0.04]], [0.7, 0.7, 0.45, 0.45]);
    }
  }
  // Stirnseiten der Haube
  for (const sx of [-1, 1]) for (const sg of [-1, 1]) for (let k = 0; k < M; k++) {
    pa.quad([p(sx * R, k, sg, lift), p(sx * R, k + 1, sg, lift), p(sx * R, k + 1, sg, -0.04), p(sx * R, k, sg, -0.04)], [sx, 0, 0], [[0, 0], [0.08, 0], [0.08, 0.04], [0, 0.04]], [0.75, 0.75, 0.5, 0.5]);
  }
  pa.flush(acc, r.mat, { color: r.color });
  // Haselruten: zwei Längsruten je Seite, dazwischen gekreuzte Spaltruten
  if (!r.wood) return;
  const rod = (x0: number, z0: number, x1: number, z1: number) => {
    const P3 = (x: number, z: number): V3 => {
      const nn = nrm(x, z);
      return [x + nn[0] * (lift + 0.012), H(x, z) + nn[1] * (lift + 0.012), z + nn[2] * (lift + 0.012)];
    };
    acc.beam(r.wood!.mat, P3(x0, z0), P3(x1, z1), 0.022, 0.02, { color: '#8a7350', detail: 'fine' });
  };
  for (const sg of [-1, 1]) {
    for (const zz of [0.2, 0.48]) for (let i = 0; i < Math.round((2 * R) / 0.8); i++) rod(-R + 0.8 * i, sg * zz, Math.min(R, -R + 0.8 * (i + 1)), sg * zz);
    for (let i = 0; i < Math.round((2 * R) / 0.4); i++) {
      const x0 = -R + 0.4 * i, x1 = Math.min(R, x0 + 0.4);
      rod(x0, sg * (i % 2 ? 0.48 : 0.2), x1, sg * (i % 2 ? 0.2 : 0.48));
    }
  }
}

// ───────────────────────── Kegel ─────────────────────────

/** Kegeldach (Turmhelm, Apsis) in Ringlagen um die y-Achse; Winkel wie sin/cos → x/z */
export function coneTiles(acc: Acc, r: RoofNear, Re: number, ye: number, yA: number, a0 = 0, a1 = Math.PI * 2): void {
  const kind = r.kind === 'slate' ? 'slate' : 'tile';
  const C = COURSE[kind];
  const e = r.s / C.rows, o = C.tail * e;
  const len = Math.hypot(Re, yA - ye), cp = Re / len, sp = (yA - ye) / len;
  const K = Math.ceil((len + o) / e);
  const seg = Math.max(8, Math.round((28 * (a1 - a0)) / (Math.PI * 2)));
  const pa = new Patch();
  let uRef = Re;
  for (let k = 0; k <= K; k++) {
    const v0 = Math.max(0, k * e - o), v1 = Math.min(len, (k + 1) * e - o + 0.02);
    if (v1 - v0 < 0.01) continue;
    const r0 = Re - v0 * cp, r1 = Math.max(0, Re - v1 * cp);
    // Ziegelbreite nachführen, sobald sie um ein Drittel zu schmal würde
    if (r0 < uRef * 0.67) uRef = Math.max(0.2, r0);
    for (let j = 0; j < seg; j++) {
      const t0 = a0 + ((a1 - a0) * j) / seg, t1 = a0 + ((a1 - a0) * (j + 1)) / seg;
      const h0 = C.lift * (0.75 + 0.5 * hash01(j, k, r.seed)), h1 = C.lift * (0.75 + 0.5 * hash01((j + 1) % seg, k, r.seed));
      const q = (th: number, rr: number, v: number, h: number): V3 => [Math.sin(th) * (rr + h * sp), ye + v * sp + h * cp, Math.cos(th) * (rr + h * sp)];
      const nn = (th: number): V3 => {
        const b = C.lift / e;
        const l = Math.hypot(1, b);
        return [(Math.sin(th) * (sp - cp * b)) / l, (cp + sp * b) / l, (Math.cos(th) * (sp - cp * b)) / l];
      };
      const w = weather((t0 + t1) * 0.5 * Re, v0, len, r.seed, kind), f = 0.9 + 0.16 * hash01(j, k, r.seed + 3);
      const c: V3 = [w[0] * f, w[1] * f, w[2] * f];
      const uv = (th: number, v: number): [number, number] => [(th * uRef) / r.s, v / r.s];
      pa.quad([q(t0, r0, v0, h0), q(t1, r0, v0, h1), q(t1, r1, v1, 0.002), q(t0, r1, v1, 0.002)], [nn(t0), nn(t1), nn(t1), nn(t0)], [uv(t0, v0), uv(t1, v0), uv(t1, v1), uv(t0, v1)], [c, c, c, c]);
      const tm = (t0 + t1) / 2;
      pa.quad([q(t0, r0, v0, k ? 0 : -0.06), q(t1, r0, v0, k ? 0 : -0.06), q(t1, r0, v0, h1), q(t0, r0, v0, h0)], k ? nn(tm) : [Math.sin(tm) * cp, -sp, Math.cos(tm) * cp], [uv(t0, v0 + e * 0.3), uv(t1, v0 + e * 0.3), uv(t1, v0 + e * 0.45), uv(t0, v0 + e * 0.45)], k ? [mul3(c, RISER), mul3(c, RISER), mul3(c, RISER), mul3(c, RISER)] : 0.5, [Math.sin(tm) * cp, -sp, Math.cos(tm) * cp]);
    }
  }
  pa.flush(acc, r.mat, { color: r.color });
}

// ───────────────────────── Untersicht ─────────────────────────

/** Schalung unter dem Dachüberstand: Streifen zwischen Wandkante a–b und Traufkante d–c; an der Wand dunkel */
export function soffit(acc: Acc, r: RoofNear, a: V3, b: V3, c: V3, d: V3, f0 = 0.4, f1 = 0.8): void {
  if (!r.wood) return;
  const pa = new Patch();
  const L = Math.hypot(d[0] - c[0], d[1] - c[1], d[2] - c[2]), H = Math.hypot(a[0] - d[0], a[1] - d[1], a[2] - d[2]);
  const n = Math.max(1, Math.round(L / 0.8));
  const lerp = (p: V3, q: V3, t: number): V3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
  // Normale nach unten
  const e1: V3 = [b[0] - d[0], b[1] - d[1], b[2] - d[2]], e2: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const m: V3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  const l = (Math.hypot(m[0], m[1], m[2]) || 1) * (m[1] > 0 ? -1 : 1);
  const nn: V3 = [m[0] / l, m[1] / l, m[2] / l];
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n;
    const k = 0.84 + 0.3 * hash01(i, 71, r.seed);
    pa.quad([lerp(a, b, t0), lerp(a, b, t1), lerp(d, c, t1), lerp(d, c, t0)], nn, [[(t0 * L) / 1.4, 0], [(t1 * L) / 1.4, 0], [(t1 * L) / 1.4, H / 1.4], [(t0 * L) / 1.4, H / 1.4]], [f0 * k, f0 * k, f1 * k, f1 * k]);
  }
  pa.flush(acc, r.wood.planks, { color: r.wood.color });
}

/** Stirnbrett unter den Traufziegeln bzw. am Ortgang */
export function fascia(acc: Acc, r: RoofNear, a: V3, b: V3, h: number, n: V3): void {
  if (!r.wood) return;
  const pa = new Patch();
  const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  pa.quad([a, b, [b[0], b[1] + h, b[2]], [a[0], a[1] + h, a[2]]], n, [[0, 0], [0, L / 1.2], [h / 1.2, L / 1.2], [h / 1.2, 0]], [0.8, 0.8, 0.6, 0.6]);
  pa.flush(acc, r.wood.mat, { color: r.wood.color });
}
