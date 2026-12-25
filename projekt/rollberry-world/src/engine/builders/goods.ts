import * as THREE from 'three';
import { mulberry32, hashString } from '../../core/math';

/**
 * Geformte Kleinteile des Baukastens B2 (Version 3.2): Tücher, Kissen, Säcke, Kräuter, Bücher, Glas, Keramik, Körbe,
 * Backwaren, Obst und Gemüse. Jede Funktion liefert eine Geometrie in Metern mit eingebackenen Vertex-Farben
 * (im Kit mit `keepColors` ablegen); gleiche Angaben ⇒ gleiche, geteilte Geometrie.
 */

export type RGB = [number, number, number];
export type V3 = [number, number, number];

const cache = new Map<string, THREE.BufferGeometry>();
export function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = cache.get(key);
  if (!g) cache.set(key, (g = make()));
  return g;
}

export function rgb(c: THREE.ColorRepresentation, f = 1): RGB {
  const k = new THREE.Color(c);
  return [Math.min(1, k.r * f), Math.min(1, k.g * f), Math.min(1, k.b * f)];
}
export const mul = (c: RGB, f: number): RGB => [Math.min(1, c[0] * f), Math.min(1, c[1] * f), Math.min(1, c[2] * f)];
export const mixc = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
export const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const TAU = Math.PI * 2;

/** Sammelt Dreiecksnetze mit weichen Normalen je Netz; `build()` liefert eine indizierte Geometrie */
export class Mesh {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  idx: number[] = [];

  /** Raster u × v (u geschlossen: Mantel um Y). Außenseite: du × dv. `flip` kehrt sie um */
  grid(nu: number, nv: number, closeU: boolean, at: (u: number, v: number, i: number, j: number) => V3, color: (u: number, v: number, p: V3) => RGB, flip = false): this {
    const base = this.pos.length / 3;
    const cols = closeU ? nu : nu + 1;
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i < cols; i++) {
        const p = at(i / nu, j / nv, i, j);
        this.pos.push(...p);
        this.nor.push(0, 0, 0);
        this.col.push(...color(i / nu, j / nv, p));
      }
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = base + j * cols + i, b = base + j * cols + ((i + 1) % cols), c = b + cols, d = a + cols;
        this.face(a, b, c, flip);
        this.face(a, c, d, flip);
      }
    }
    return this;
  }

  /** Dreieck über vorhandene Ecken; seine Flächennormale geht in die Ecknormalen ein */
  face(a: number, b: number, c: number, flip = false): void {
    if (flip) [b, c] = [c, b];
    const P = this.pos;
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz < 1e-22) return;
    this.idx.push(a, b, c);
    for (const k of [a, b, c]) {
      this.nor[k * 3] += nx;
      this.nor[k * 3 + 1] += ny;
      this.nor[k * 3 + 2] += nz;
    }
  }

  vert(p: V3, c: RGB): number {
    this.pos.push(...p);
    this.nor.push(0, 0, 0);
    this.col.push(...c);
    return this.pos.length / 3 - 1;
  }

  tri(a: V3, b: V3, c: V3, ca: RGB, cb = ca, cc = ca): void {
    this.face(this.vert(a, ca), this.vert(b, cb), this.vert(c, cc));
  }

  /** Röhre entlang von Punkten (Radius je Punkt), offen */
  tube(pts: V3[], r: number[] | number, seg: number, color: RGB | ((t: number) => RGB)): this {
    const v = pts.map((p) => new THREE.Vector3(...p));
    const n = pts.length;
    const T = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3();
    const ref = new THREE.Vector3(0.31, 0.17, 0.94);
    const frames = v.map((_, i) => {
      T.subVectors(v[Math.min(n - 1, i + 1)], v[Math.max(0, i - 1)]).normalize();
      A.crossVectors(T, ref);
      if (A.lengthSq() < 0.01) A.crossVectors(T, new THREE.Vector3(1, 0, 0));
      A.normalize();
      B.crossVectors(T, A);
      return [A.clone(), B.clone()] as const;
    });
    return this.grid(seg, n - 1, true, (u, _v, _i, j) => {
      const rr = typeof r === 'number' ? r : r[j], a = u * TAU, [fa, fb] = frames[j];
      const c = Math.cos(a) * rr, s = Math.sin(a) * rr;
      return [v[j].x + fa.x * c + fb.x * s, v[j].y + fa.y * c + fb.y * s, v[j].z + fa.z * c + fb.z * s];
    }, (_u, w) => (typeof color === 'function' ? color(w) : color));
  }

  build(): THREE.BufferGeometry {
    const nor = this.nor;
    for (let i = 0; i < nor.length; i += 3) {
      const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]) || 1;
      nor[i] /= l;
      nor[i + 1] /= l;
      nor[i + 2] /= l;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    return g;
  }
}

// ───────────────────────────── Drehkörper ─────────────────────────────

/**
 * Profil [Radius, Höhe, …] glätten: Catmull-Rom zwischen Knicken; ein doppelt angegebener Punkt ist eine harte Kante.
 */
export function smoothProfile(pts: [number, number][], sub: number): [number, number][] {
  const runs: [number, number][][] = [[]];
  pts.forEach((p, i) => {
    runs[runs.length - 1].push(p);
    if (i + 1 < pts.length && pts[i + 1][0] === p[0] && pts[i + 1][1] === p[1]) runs.push([]);
  });
  const out: [number, number][] = [];
  for (const r of runs) {
    for (let i = 0; i + 1 < r.length; i++) {
      const p0 = r[Math.max(0, i - 1)], p1 = r[i], p2 = r[i + 1], p3 = r[Math.min(r.length - 1, i + 2)];
      for (let s = 0; s < sub; s++) {
        const t = s / sub;
        const f = (a: number, b: number, c: number, d: number): number => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
        out.push([Math.max(0, f(p0[0], p1[0], p2[0], p3[0])), f(p0[1], p1[1], p2[1], p3[1])]);
      }
    }
    out.push(r[r.length - 1]);
  }
  return out;
}

export type Profile = [number, number][];

/** Bemalung eines Drehkörpers: Höhe y (0…1 über die Gesamthöhe), Radius r (0…1), Winkel a, `t` = Lauf im Profil */
type Paint = (y: number, r: number, a: number, t: number) => RGB;

function turned(m: Mesh, pts: Profile, seg: number, paint: Paint, sub = 2, wobble = 0): Mesh {
  const p = smoothProfile(pts, sub);
  const y0 = Math.min(...p.map((q) => q[1])), y1 = Math.max(...p.map((q) => q[1])), rm = Math.max(...p.map((q) => q[0]));
  return m.grid(seg, p.length - 1, true, (u, _v, _i, j) => {
    const a = u * TAU, r = p[j][0] * (1 + wobble * Math.sin(a * 2 + p[j][1] * 9));
    return [r * Math.sin(a), p[j][1], r * Math.cos(a)];
  }, (u, v, q) => paint((q[1] - y0) / (y1 - y0 || 1), Math.hypot(q[0], q[2]) / rm, u * TAU, v));
}

/** Henkel als gebogene Röhre an der +X-Seite */
function handle(m: Mesh, x0: number, yTop: number, x1: number, yBot: number, out: number, r: number, color: RGB): void {
  const pts: V3[] = [];
  for (let i = 0; i <= 7; i++) {
    const t = i / 7;
    pts.push([x0 + (x1 - x0) * t + Math.sin(t * Math.PI) ** 0.8 * out, yTop + (yBot - yTop) * t + Math.sin(t * TAU) * -out * 0.12 + (t < 0.5 ? Math.sin(t * Math.PI) * out * 0.25 : 0), 0]);
  }
  m.tube(pts, [r * 1.35, r, r * 0.95, r * 0.95, r * 0.95, r * 0.95, r, r * 1.4], 6, color);
}

// ───────────────────────────── Keramik, Glas, Zinn ─────────────────────────────

export type Pot = 'pitcher' | 'crock' | 'bowl' | 'plate' | 'vase' | 'basin' | 'urn' | 'potted';

const POTS: Record<Pot, { pts: Profile; seg: number; handle?: [number, number, number, number, number, number]; spout?: boolean }> = {
  pitcher: { pts: [[0, 0], [0.055, 0], [0.055, 0], [0.062, 0.012], [0.082, 0.06], [0.078, 0.11], [0.05, 0.165], [0.048, 0.19], [0.062, 0.222], [0.064, 0.226], [0.057, 0.224], [0.043, 0.19], [0.05, 0.15], [0, 0.14]], seg: 14, handle: [0.05, 0.205, 0.078, 0.085, 0.048, 0.0085], spout: true },
  crock: { pts: [[0, 0], [0.085, 0], [0.085, 0], [0.097, 0.02], [0.112, 0.1], [0.1, 0.165], [0.086, 0.18], [0.093, 0.192], [0.093, 0.2], [0.08, 0.2], [0.078, 0.17], [0, 0.165]], seg: 14 },
  bowl: { pts: [[0, 0], [0.045, 0], [0.045, 0.008], [0.075, 0.02], [0.102, 0.065], [0.105, 0.07], [0.098, 0.07], [0.07, 0.028], [0, 0.018]], seg: 14 },
  plate: { pts: [[0, 0], [0.075, 0], [0.09, 0.006], [0.134, 0.021], [0.137, 0.025], [0.131, 0.026], [0.09, 0.013], [0.08, 0.009], [0, 0.009]], seg: 18 },
  vase: { pts: [[0, 0], [0.045, 0], [0.045, 0], [0.05, 0.01], [0.075, 0.08], [0.06, 0.14], [0.038, 0.175], [0.055, 0.205], [0.048, 0.204], [0.03, 0.17], [0, 0.16]], seg: 12 },
  basin: { pts: [[0, 0], [0.075, 0], [0.08, 0.012], [0.135, 0.045], [0.172, 0.075], [0.178, 0.078], [0.172, 0.081], [0.125, 0.05], [0.07, 0.022], [0, 0.018]], seg: 18 },
  urn: { pts: [[0, 0], [0.115, 0], [0.12, 0.012], [0.098, 0.04], [0.14, 0.1], [0.205, 0.22], [0.222, 0.32], [0.19, 0.41], [0.125, 0.48], [0.1, 0.52], [0.118, 0.545], [0.14, 0.56], [0.122, 0.565], [0.085, 0.53], [0, 0.52]], seg: 18 },
  potted: { pts: [[0, 0], [0.145, 0], [0.145, 0], [0.15, 0.01], [0.192, 0.27], [0.192, 0.27], [0.216, 0.275], [0.224, 0.34], [0.216, 0.355], [0.196, 0.35], [0.185, 0.3], [0, 0.29]], seg: 18 },
};

/** Gefäß aus glasierter Keramik: dunkler Fuß aus rohem Ton, gemalte Bänder, heller Rand */
export function pot(kind: Pot, glaze: string, band = '', key = ''): THREE.BufferGeometry {
  return cached(`pot:${kind}|${glaze}|${band}|${key}`, () => {
    const d = POTS[kind];
    const G = rgb(glaze), clay = rgb('#9a6a48'), B = band ? rgb(band) : mul(G, 0.62), rim = mixc(G, rgb('#fff6e4'), 0.35);
    const m = new Mesh();
    turned(m, d.pts, d.seg, (y, r, a, t) => {
      if (kind === 'plate' || kind === 'bowl' || kind === 'basin') {
        // Fahne mit Band und Strichdekor, Spiegel heller
        if (t < 0.3) return mul(G, 0.8);
        if (r > 0.955) return B;
        if (r > 0.72 && r < 0.86) return Math.sin(a * 9) > 0.2 ? mixc(G, B, 0.85) : G;
        return r < 0.25 && kind === 'plate' ? mixc(G, B, 0.45) : G;
      }
      if (y < 0.09) return clay;
      const wave = 0.02 * Math.sin(a * 5);
      if (y > 0.93) return rim;
      if (Math.abs(y - 0.62 - wave) < 0.055) return B;
      if (Math.abs(y - 0.3) < 0.035) return B;
      return mul(G, 0.82 + 0.22 * y + 0.05 * Math.sin(a * 3 + y * 11));
    }, 2, 0.006);
    if (d.spout) {
      // Schnaupe: Rand nach −X ausziehen
      for (let i = 0; i < m.pos.length; i += 3) {
        const x = m.pos[i], y = m.pos[i + 1], z = m.pos[i + 2];
        const w = smooth(0.17, 0.225, y) * smooth(0.6, 1, -x / (Math.hypot(x, z) || 1));
        m.pos[i] -= w * 0.026;
        m.pos[i + 1] += w * 0.008;
      }
    }
    if (d.handle) handle(m, ...d.handle, mul(G, 0.92));
    return m.build();
  });
}

const BOTTLES: Profile[] = [
  // Weinflasche, Kugelflasche, Schulterflasche (Höhe 1, Radius bezogen auf Höhe)
  [[0, 0], [0.12, 0], [0.135, 0.02], [0.138, 0.3], [0.13, 0.5], [0.07, 0.66], [0.046, 0.76], [0.044, 0.93], [0.044, 0.93], [0.058, 0.94], [0.058, 0.98], [0.042, 1], [0, 1]],
  [[0, 0], [0.1, 0], [0.16, 0.05], [0.205, 0.2], [0.17, 0.38], [0.075, 0.52], [0.048, 0.66], [0.046, 0.9], [0.062, 0.92], [0.062, 0.97], [0.044, 1], [0, 1]],
  [[0, 0], [0.13, 0], [0.142, 0.02], [0.142, 0.56], [0.142, 0.56], [0.11, 0.64], [0.05, 0.7], [0.048, 0.9], [0.06, 0.91], [0.06, 0.96], [0.044, 1], [0, 1]],
];

/** Glasflasche (Höhe 1): Füllstand, heller Glasrand darüber, bei `label` ein Papieretikett; mit Korken */
export function bottle(shape: number, glass: string, label: boolean): THREE.BufferGeometry {
  return cached(`bottle:${shape}|${glass}|${label}`, () => {
    const G = rgb(glass), fill = mul(G, 0.5), air = mixc(G, rgb('#dfe8dc'), 0.4), paper = rgb('#e4d6b0');
    const level = [0.5, 0.36, 0.58][shape];
    const m = new Mesh();
    turned(m, BOTTLES[shape], 10, (y, _r, a) => {
      if (label && y > 0.16 && y < [0.42, 0.28, 0.46][shape] && Math.cos(a) > -0.1) return mul(paper, y > 0.2 && y < 0.24 ? 0.6 : 1);
      if (y > level) return mul(air, 0.8 + 0.4 * y);
      return mul(mixc(fill, G, 0.35 + 0.3 * Math.sin(a + 0.6)), y > level - 0.05 ? 1.5 : 1);
    }, 1);
    m.grid(7, 2, true, (u, v) => { const a = u * TAU, r = 0.036 * (1 + v * 0.12) * (v > 0.9 ? 0.9 : 1); return [r * Math.sin(a), 0.98 + v * 0.07, r * Math.cos(a)]; }, (_u, v) => rgb('#b08a5c', 0.85 + v * 0.3));
    m.grid(7, 1, true, (u, v) => { const a = u * TAU, r = 0.036 * (1 - v); return [r * Math.sin(a), 1.05, r * Math.cos(a)]; }, () => rgb('#c09a6a'));
    return m.build();
  });
}

/** Vorratsglas (Höhe 1, Radius 1; wird skaliert): Inhalt bis zum Hals, Stoffhaube mit Schnur oder Korkdeckel */
export function jar(content: string, cap: 'cork' | 'cloth', capColor: string): THREE.BufferGeometry {
  return cached(`jar:${content}|${cap}|${capColor}`, () => {
    const G = rgb(content), glass = mixc(G, rgb('#e6efe6'), 0.55), C = rgb(capColor);
    const m = new Mesh();
    turned(m, [[0, 0], [0.86, 0], [0.98, 0.05], [1, 0.12], [1, 0.62], [0.96, 0.74], [0.76, 0.82], [0.74, 0.86], [0.8, 0.88]], 12, (y, _r, a) => {
      if (y > 0.86) return glass;
      const grit = 0.86 + 0.16 * Math.sin(a * 7 + y * 23) * Math.sin(a * 3 - y * 41);
      return y < 0.06 ? mul(glass, 0.7) : mul(G, grit * (0.72 + 0.4 * y));
    }, 1);
    if (cap === 'cork') {
      turned(m, [[0.79, 0.86], [0.8, 0.88], [0.8, 1], [0.8, 1], [0, 1.01]], 12, (y) => mul(C, 0.8 + 0.25 * y), 1);
    } else {
      // Stoffhaube: gewölbt, unter der Schnur gerüscht
      m.grid(20, 5, true, (u, v) => {
        const a = u * TAU, ruff = v < 0.35 ? (0.35 - v) / 0.35 : 0;
        const r = v < 0.35 ? 0.82 + ruff * 0.24 + ruff * 0.09 * Math.sin(a * 10) : 0.84 * Math.sqrt(Math.max(0, 1 - ((v - 0.35) / 0.65) ** 2.4));
        return [r * Math.sin(a), v < 0.35 ? 0.8 + v * 0.22 : 0.877 + Math.sin(((v - 0.35) / 0.65) * 1.57) * 0.12, r * Math.cos(a)];
      }, (u, v) => (Math.abs(v - 0.4) < 0.05 ? rgb('#7a5a34') : mul(C, 0.85 + 0.2 * Math.sin(u * TAU * 10) * (v < 0.35 ? 1 : 0.2) + (Math.floor(u * 20) % 2) * 0.08)));
    }
    return m.build();
  });
}

/** Zinnkrug (Höhe 0,125) mit Schaumkrone */
export function tankard(kind: 'wood' | 'pewter'): THREE.BufferGeometry {
  return cached(`tankard:${kind}`, () => {
    const m = new Mesh();
    if (kind === 'pewter') {
      const P = rgb('#a4a6aa');
      turned(m, [[0, 0], [0.05, 0], [0.053, 0.006], [0.045, 0.02], [0.046, 0.06], [0.042, 0.105], [0.046, 0.122], [0.046, 0.125], [0.04, 0.123], [0.039, 0.1]], 14, (y) => mul(P, y < 0.12 || Math.abs(y - 0.55) < 0.05 || y > 0.94 ? 1.12 : 0.86));
      handle(m, 0.043, 0.108, 0.046, 0.026, 0.036, 0.006, P);
    } else {
      // Daubenkrug mit Reifen
      const W = rgb('#a07448'), I = rgb('#4c4a48');
      turned(m, [[0, 0], [0.05, 0], [0.05, 0], [0.051, 0.02], [0.046, 0.06], [0.046, 0.122], [0.046, 0.122], [0.04, 0.124], [0.04, 0.1]], 16, (y, _r, a) => {
        if (Math.abs(y - 0.18) < 0.055 || Math.abs(y - 0.8) < 0.055) return I;
        const st = (a / TAU) * 8;
        return mul(W, st % 1 < 0.13 ? 0.45 : 0.84 + 0.3 * ((Math.floor(st) * 0.37) % 1));
      });
      handle(m, 0.044, 0.105, 0.049, 0.03, 0.034, 0.0075, mul(W, 0.75));
    }
    // Schaum: unregelmäßige Kuppe
    m.grid(12, 3, true, (u, v) => { const a = u * TAU, r = 0.0405 * (1 - v * v) ; return [r * Math.sin(a), 0.112 + v * 0.016 + 0.003 * Math.sin(a * 3 + v * 5), r * Math.cos(a)]; }, (u, v) => rgb('#f4ecd8', 0.92 + 0.08 * Math.sin(u * 40 + v * 9)));
    return m.build();
  });
}

// ───────────────────────────── Stoff ─────────────────────────────

/**
 * Tischdecke: liegt auf der Platte L × D (Oberkante y = 0) und fällt über den Rand, mit Falten und hängenden Zipfeln.
 * `runner` = Läufer quer in der Mitte, `hem` = Borte am Saum.
 */
export function tableclothGeo(L: number, D: number, drop: number, color: string, hem: string, runner = ''): THREE.BufferGeometry {
  return cached(`cloth:${L}|${D}|${drop}|${color}|${hem}|${runner}`, () => {
    const C = rgb(color), H = rgb(hem), R = runner ? rgb(runner) : C;
    const axis = (len: number, n: number): number[] => {
      const e = [1, 0.8, 0.55, 0.3, 0.1].map((t) => len / 2 + t * drop);
      const mid = Array.from({ length: n + 1 }, (_, i) => -len / 2 + (i / n) * len);
      return [...e.map((x) => -x), ...mid, ...e.reverse()];
    };
    const xs = axis(L, Math.max(10, Math.round(L / 0.075))), zs = axis(D, Math.max(6, Math.round(D / 0.085)));
    const m = new Mesh();
    const fold = (x: number, len: number, ph: number): number => {
      const end = smooth(len / 2 - 0.16, len / 2, Math.abs(x));
      return (0.1 + 0.07 * Math.sin(x * 17 + ph) + 0.035 * Math.sin(x * 31 + ph * 2)) * (1 - end) + 0.24 * end;
    };
    m.grid(xs.length - 1, zs.length - 1, false, (_u, _v, i, j) => {
      const x = xs[i], z = zs[j];
      const dx = Math.max(0, Math.abs(x) - L / 2), dz = Math.max(0, Math.abs(z) - D / 2), sx = Math.sign(x), sz = Math.sign(z);
      const lift = 0.006 + 0.0015 * Math.sin(x * 7 + z * 5);
      if (!dx && !dz) return [x, lift, z];
      const d = Math.hypot(dx, dz), round = 0.012 * (1 - Math.exp(-d / 0.02));
      if (dx && dz) {
        // Zipfel: legt sich an der Ecke in zwei Falten
        const a = Math.atan2(dz, dx), o = round + d * (0.24 - 0.2 * Math.sin(2 * a) ** 2);
        return [sx * (L / 2 + o * Math.cos(a) * 1.1), lift - d * 0.97, sz * (D / 2 + o * Math.sin(a) * 1.1)];
      }
      if (dx) return [sx * (L / 2 + round + d * fold(z, D, 1.3 + sx)), lift - d * 0.985, z];
      return [x, lift - d * 0.985, sz * (D / 2 + round + d * fold(x, L, 0.4 + sz))];
    }, (u, v) => {
      const x = xs[Math.round(u * (xs.length - 1))], z = zs[Math.round(v * (zs.length - 1))];
      const dx = Math.max(0, Math.abs(x) - L / 2), dz = Math.max(0, Math.abs(z) - D / 2), d = Math.max(dx, dz);
      const base = d > drop * 0.78 ? H : runner && Math.abs(x) < L * 0.2 ? R : C;
      // Faltentäler dunkler
      return d > 0 ? mul(base, 0.84 + 0.16 * (dx ? Math.sin(z * 17 + 1.3 + Math.sign(x)) : Math.sin(x * 17 + 0.4 + Math.sign(z)))) : base;
    }, true);
    return m.build();
  });
}

/**
 * Hängender Stoff (Vorhang, Banner, Wandteppich): Breite w, Länge h, oben y = 0, Vorderseite +Z. `tie` (0…1) rafft in
 * dieser Höhe zur Seite `side`, `trim` = Borte unten, `tail` = Schwalbenschwanz (m).
 */
export function drapeGeo(w: number, h: number, folds: number, depth: number, color: string, o: { tie?: number; side?: -1 | 1; trim?: string; border?: string; tail?: number } = {}): THREE.BufferGeometry {
  return cached(`drape:${w}|${h}|${folds}|${depth}|${color}|${JSON.stringify(o)}`, () => {
    const C = rgb(color), T = o.trim ? rgb(o.trim) : C, B = o.border ? rgb(o.border) : C;
    const nu = Math.max(8, Math.ceil(folds * 6)), nv = o.tie !== undefined ? 14 : 8;
    const phase = (u: number, v: number): number => u * folds * TAU + 0.5 * Math.sin(u * 5 + v * 1.4);
    const m = new Mesh();
    m.grid(nu, nv, false, (u, v) => {
      let x = (u - 0.5) * w;
      let amp = depth * (0.55 + 0.45 * v);
      if (o.tie !== undefined) {
        const g = Math.exp(-(((v - o.tie) / 0.16) ** 2));
        const s = o.side ?? 1, keep = 1 - 0.72 * g - (v > o.tie ? 0.28 * (1 - g) : 0);
        x = s * (w / 2) + (x - s * (w / 2)) * keep;
        amp *= 1 - 0.55 * g;
      }
      const y = -v * h - (o.tail ? v * o.tail * Math.abs(u - 0.5) * 2 : 0);
      return [x, y, Math.sin(phase(u, v)) * amp + 0.012 * Math.sin(v * 5 + u * 3)];
    }, (u, v) => {
      const shade = 0.8 + 0.26 * Math.sin(phase(u, v));
      if (o.border && (Math.min(u, 1 - u) * w < 0.055)) return mul(B, shade);
      if (o.trim && v > 1 - 0.07 / h * 1.4) return mul(T, shade);
      if (o.tie !== undefined && Math.abs(v - o.tie) < 0.04) return mul(T, shade * 0.9);
      return mul(C, shade);
    }, true);
    // Vorderseite ist +Z: u → +x, v → −y ergibt −z, daher umgedreht
    return m.build();
  });
}

/** Kissen: Breite w (X), Dicke t (Y), Tiefe d (Z), Mitte in y = 0; Zipfel an den Ecken, Mulde in der Mitte */
export function pillowGeo(w: number, t: number, d: number, color: string): THREE.BufferGeometry {
  return cached(`pillow:${w}|${t}|${d}|${color}`, () => {
    const C = rgb(color);
    const m = new Mesh();
    for (const s of [1, -1]) {
      m.grid(12, 8, false, (u, v) => {
        const a = u * 2 - 1, b = v * 2 - 1;
        const e = (1 - a ** 4) * (1 - b ** 4);
        const pinch = 1 - 0.07 * (1 - a * a) * b * b - 0.07 * (1 - b * b) * a * a;
        const dent = s > 0 ? 0.26 * Math.exp(-(a * a * 3 + b * b * 4)) : 0;
        return [(a * w * pinch) / 2, s * (t / 2) * (Math.sqrt(Math.max(0, e)) * (1 - dent) + 0.05 * Math.sin(a * 9 + b * 4) * e), (b * d * pinch) / 2];
      }, (u, v) => { const e = Math.min(u, 1 - u, v, 1 - v); return mul(C, e < 0.01 ? 0.82 : 0.9 + 0.12 * smooth(0, 0.3, e)); }, s > 0);
    }
    return m.build();
  });
}

/**
 * Steppdecke über einem Bett: Breite w, Länge l (Kopfende −Z), liegt bei y = 0 und fällt seitlich `drop` herab;
 * am Kopfende umgeschlagen (Laken `sheet`). Karos abwechselnd in `color` und `alt`.
 */
export function quiltGeo(w: number, l: number, drop: number, color: string, alt: string, sheet: string): THREE.BufferGeometry {
  return cached(`quilt:${w}|${l}|${drop}|${color}|${alt}|${sheet}`, () => {
    const A = rgb(color), B = rgb(alt), S = rgb(sheet);
    const cell = 0.24, nx = 30, nz = Math.round(l / 0.05);
    const total = w + 2 * drop, m = new Mesh();
    const puff = (s: number, z: number): number => Math.sqrt(Math.abs(Math.sin((s / cell) * Math.PI) * Math.sin((z / cell) * Math.PI)));
    m.grid(nx, nz, false, (u, v) => {
      const s = (u - 0.5) * total, z = -l / 2 + v * l, o = Math.abs(s) - w / 2, turn = z < -l / 2 + 0.2;
      const p = turn ? 0.012 : 0.02 * puff(s, z);
      const body = 0.018 * Math.sin(z * 3.1 + 0.6) * Math.cos(s * 2.2) + 0.02 * Math.exp(-(((Math.abs(s) - w * 0.24) / 0.16) ** 2)) * smooth(-l / 2, -l / 4, z);
      if (o <= -0.05) return [s, 0.03 + p + body + (turn ? 0.022 : 0), z];
      // Bettkante: Viertelkreis, dann senkrecht mit Wellen
      const R = 0.05, arc = Math.min(1, (o + 0.05) / (R * 1.57)), hang = Math.max(0, o + 0.05 - R * 1.57);
      const a = arc * 1.57;
      const wave = hang * (0.12 + 0.12 * Math.sin(z * 14 + Math.sign(s)));
      return [Math.sign(s) * (w / 2 - 0.05 + Math.sin(a) * (R + p) + wave), 0.03 - R + Math.cos(a) * (R + p) - hang + body * (1 - arc) + (turn ? 0.022 : 0) * (1 - arc), z];
    }, (u, v) => {
      const s = (u - 0.5) * total, z = -l / 2 + v * l;
      if (z < -l / 2 + 0.2) return mul(S, z < -l / 2 + 0.17 ? 1 : 0.7);
      const q = (Math.floor(s / cell + 100) + Math.floor(z / cell + 100)) % 2 ? A : B;
      return mul(q, 0.62 + 0.45 * puff(s, z));
    }, true);
    return m.build();
  });
}

/** Sack (Höhe ≈ 0,62, Radius ≈ 0,27): prall mit Stofffalten; zugebunden oder offen mit gerolltem Rand */
export function sackGeo(seed: number, open: boolean, color: string, content = '#d8b860'): THREE.BufferGeometry {
  return cached(`sack:${seed}|${open}|${color}|${content}`, () => {
    const rnd = mulberry32(seed * 733 + 11);
    const C = rgb(color), ph = rnd() * 6, lean = (rnd() - 0.5) * 0.06, sq = 0.05 + rnd() * 0.05;
    const prof: Profile = open
      ? [[0, 0], [0.2, 0], [0.255, 0.03], [0.285, 0.14], [0.278, 0.3], [0.262, 0.42], [0.272, 0.47], [0.295, 0.475], [0.3, 0.505], [0.275, 0.53], [0.245, 0.515], [0.235, 0.46]]
      : [[0, 0], [0.19, 0], [0.25, 0.03], [0.283, 0.14], [0.27, 0.3], [0.225, 0.42], [0.13, 0.5], [0.062, 0.535], [0.055, 0.55], [0.09, 0.585], [0.118, 0.63], [0.1, 0.632], [0.045, 0.57]];
    const m = new Mesh();
    const p = smoothProfile(prof, 2);
    m.grid(20, p.length - 1, true, (u, _v, _i, j) => {
      const a = u * TAU, [r0, y] = p[j];
      const neck = open ? 0 : smooth(0.34, 0.52, y);
      let r = r0 * (1 + sq * Math.cos(2 * a + ph) * (1 - neck) + 0.045 * Math.sin(3 * a + ph + y * 7) * (1 - neck) + neck * 0.16 * Math.sin(9 * a + ph));
      r += 0.012 * Math.sin(a * 5 + y * 19 + ph) * (1 - neck) * smooth(0, 0.05, y);
      return [r * Math.sin(a) + lean * y * 2, y - 0.02 * (r0 > 0.2 ? Math.sin(a * 2 + ph) * smooth(0.1, 0.4, y) : 0), r * Math.cos(a)];
    }, (u, v) => {
      const y = p[Math.round(v * (p.length - 1))][1], a = u * TAU;
      if (!open && y > 0.525 && y < 0.56) return rgb('#6a4e2c');
      const seam = Math.abs(((a + 0.2) % Math.PI) - 1.57) < 0.17 ? 0.8 : 1;
      return mul(C, (0.74 + 0.32 * smooth(0, 0.3, y)) * seam * (0.95 + 0.07 * Math.sin(a * 5 + y * 19 + ph)));
    });
    if (open) {
      const K = rgb(content);
      m.grid(16, 5, true, (u, v) => { const a = u * TAU, r = 0.245 * (1 - v); return [r * Math.sin(a), 0.47 + 0.075 * Math.sin(v * 1.57) + 0.008 * Math.sin(a * 6 + v * 20), r * Math.cos(a)]; }, (u, v) => mul(K, 0.8 + 0.3 * (((u * 97 + v * 53) * 7.3) % 1)));
    }
    return m.build();
  });
}

// ───────────────────────────── Bücher ─────────────────────────────

/**
 * Stehendes Buch: Breite w (X), Höhe h, Tiefe d; gerundeter Rücken nach +Z mit Bünden, Titelschild und Goldlinien,
 * oben und unten zurückgesetzter Buchblock. Unterkante y = 0.
 */
export function bookGeo(w: number, h: number, d: number, color: string, label: string, seed: number): THREE.BufferGeometry {
  const m = new Mesh();
  const C = rgb(color), L = rgb(label), gold = rgb('#c8a046'), page = rgb('#e6d9b8');
  const bands = 3 + (seed % 2), bulge = Math.min(0.012, w * 0.3);
  const zF = d / 2 - bulge, zB = -d / 2;
  // Rücken: fünf Spalten, Reihen mit Bünden
  const rows: [number, number, RGB][] = [[0, 0, mul(C, 0.8)], [0.03, 0, C]];
  for (let i = 1; i <= bands; i++) {
    const y = i / (bands + 1);
    const field = i === bands ? L : C;
    rows.push([y - 0.022, 0, rows[rows.length - 1][2]], [y - 0.012, 1, gold], [y + 0.012, 1, gold], [y + 0.022, 0, field]);
  }
  rows.push([0.97, 0, C], [1, 0, mul(C, 1.15)]);
  m.grid(4, rows.length - 1, false, (u, _v, _i, j) => {
    const a = (u - 0.5) * Math.PI, r = rows[j][1] * 0.0022;
    return [Math.sin(a) * (w / 2 + r * 0.4), rows[j][0] * h, zF + Math.cos(a) * bulge + r];
  }, (u, v) => mul(rows[Math.round(v * (rows.length - 1))][2], 0.82 + 0.2 * Math.sin(u * Math.PI)));
  // Deckel links und rechts
  for (const s of [-1, 1]) {
    const x = (s * w) / 2, q: V3[] = [[x, 0, zF], [x, 0, zB], [x, h, zB], [x, h, zF]];
    const o = s > 0 ? [0, 1, 2, 3] : [3, 2, 1, 0];
    m.tri(q[o[0]], q[o[1]], q[o[2]], C);
    m.tri(q[o[0]], q[o[2]], q[o[3]], C);
  }
  // Buchblock oben, von Deckelkanten eingefasst
  const t = Math.min(0.004, w * 0.14), yi = h - 0.006;
  const flat = (x0: number, x1: number, y: number, c: RGB): void => {
    m.tri([x0, y, zF + bulge * 0.5], [x1, y, zF + bulge * 0.5], [x1, y, zB], c);
    m.tri([x0, y, zF + bulge * 0.5], [x1, y, zB], [x0, y, zB], c);
  };
  flat(-w / 2 + t, w / 2 - t, yi, page);
  flat(-w / 2, -w / 2 + t, h, mul(C, 1.2));
  flat(w / 2 - t, w / 2, h, mul(C, 1.2));
  return m.build();
}

/** Aufgeschlagenes Buch (0,44 × 0,3): gewölbte Seiten mit Schriftzeilen auf ledernem Einband, Unterkante y = 0 */
export function openBookGeo(cover = '#6a1f1a'): THREE.BufferGeometry {
  return cached(`openbook:${cover}`, () => {
    const m = new Mesh(), K = rgb(cover), P = rgb('#efe4c8'), ink = rgb('#5a4a3a');
    m.grid(2, 1, false, (u, v) => [(u - 0.5) * 0.45, 0.004 + Math.abs(u - 0.5) * 0.01, (v - 0.5) * 0.31], () => K, true);
    m.grid(24, 22, false, (u, v) => {
      const x = (u - 0.5) * 2, a = Math.abs(x);
      return [x * 0.215, 0.008 + 0.034 * Math.sin(Math.min(1, a * 1.25) * 1.9) * (1 - a * 0.45), (v - 0.5) * 0.29];
    }, (u, v) => {
      const a = Math.abs(u - 0.5) * 2, line = Math.round(v * 22) % 2 === 0;
      if (a < 0.05) return mul(P, 0.55);
      return line && a > 0.16 && a < 0.88 && v > 0.1 && v < 0.9 ? mixc(P, ink, 0.42) : mul(P, 0.92 + 0.1 * a);
    }, true);
    return m.build();
  });
}

// ───────────────────────────── Kräuter ─────────────────────────────

export type Herb = 'lavender' | 'sage' | 'yarrow' | 'rosemary' | 'mint' | 'dried';
export const HERBS: readonly Herb[] = ['lavender', 'sage', 'yarrow', 'rosemary', 'mint', 'dried'];

/** Blatt: Mittelrippe von p in Richtung (dx, dy, dz), Breite w, leicht gefaltet und zur Spitze gebogen */
export function leaf(m: Mesh, p: V3, dir: THREE.Vector3, up: THREE.Vector3, len: number, w: number, c: RGB): void {
  const s = new THREE.Vector3().crossVectors(dir, up).normalize().multiplyScalar(w / 2);
  const n = new THREE.Vector3().crossVectors(s, dir).normalize();
  const at = (t: number, k: number, lift: number): V3 => [
    p[0] + dir.x * len * t + s.x * k + n.x * lift, p[1] + dir.y * len * t + s.y * k + n.y * lift - 0.18 * len * t * t, p[2] + dir.z * len * t + s.z * k + n.z * lift,
  ];
  const root = at(0, 0, 0), mid = at(0.45, 0, -w * 0.16), tip = at(1, 0, 0), l = at(0.4, 1, w * 0.1), r = at(0.4, -1, w * 0.1);
  const dark = mul(c, 0.72), lite = mul(c, 1.12);
  m.tri(root, l, mid, dark, lite, c);
  m.tri(root, mid, r, dark, c, lite);
  m.tri(mid, l, tip, c, lite, lite);
  m.tri(mid, tip, r, c, lite, lite);
}

/** Kräuterbund, hängt von y = 0 nach unten (Länge len): Schlaufe, umwickelte Stiele, je Art eigene Blätter und Blüten */
export function herbGeo(kind: Herb, len: number, seed: number): THREE.BufferGeometry {
  return cached(`herb:${kind}|${len.toFixed(2)}|${seed}`, () => {
    const rnd = mulberry32(hashString(kind) + seed * 97);
    const m = new Mesh();
    const tone: Record<Herb, [string, string]> = {
      lavender: ['#7a8a62', '#8a6ab4'], sage: ['#8fa084', '#8fa084'], yarrow: ['#6f8048', '#d8b04a'], rosemary: ['#4f6b46', '#4f6b46'], mint: ['#5c8a44', '#5c8a44'], dried: ['#a08a52', '#8a5a34'],
    };
    const stem = rgb(tone[kind][0], 0.8), green = rgb(tone[kind][0]), bloom = rgb(tone[kind][1]), twine = rgb('#c2a468');
    m.tube([[0, 0.012, 0], [0.008, -0.02, 0], [0, -0.05, 0.004]], 0.003, 4, twine);
    m.grid(8, 3, true, (u, v) => { const a = u * TAU, r = 0.017 + 0.004 * Math.sin(v * 9); return [r * Math.sin(a), -0.075 + v * 0.03, r * Math.cos(a)]; }, (_u, v) => mul(twine, 0.8 + 0.25 * Math.sin(v * 20)));
    const n = kind === 'sage' ? 7 : 10;
    const up = new THREE.Vector3(), dir = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rnd() * 0.5, out = (0.25 + rnd() * 0.75) * len * 0.3, l = len * (0.78 + rnd() * 0.22);
      const px = (t: number): V3 => [Math.cos(a) * (0.012 + out * t * t), -0.04 - l * t, Math.sin(a) * (0.012 + out * t * t)];
      // abgeschnittene Stielenden über der Schnur
      m.tube([[Math.cos(a) * 0.02, -0.012 + rnd() * 0.02, Math.sin(a) * 0.02], [Math.cos(a) * 0.011, -0.06, Math.sin(a) * 0.011], px(0.5), px(1)], [0.0022, 0.0022, 0.002, 0.0012], 3, stem);
      const leaves = kind === 'rosemary' ? 11 : kind === 'sage' || kind === 'mint' ? 7 : kind === 'dried' ? 6 : 4;
      for (let j = 0; j < leaves; j++) {
        const t = kind === 'lavender' || kind === 'yarrow' ? 0.15 + 0.4 * (j / leaves) : 0.2 + 0.78 * (j / (leaves - 0.6));
        const b = a + j * 2.4 + rnd(), sp = kind === 'rosemary' ? 0.55 : 0.8;
        dir.set(Math.cos(b) * sp, -0.75, Math.sin(b) * sp).normalize();
        up.set(Math.cos(b), 0.6, Math.sin(b));
        const size = kind === 'sage' ? 0.075 : kind === 'mint' ? 0.052 : kind === 'rosemary' ? 0.034 : kind === 'dried' ? 0.05 : 0.06;
        const wide = kind === 'sage' ? 0.036 : kind === 'mint' ? 0.034 : kind === 'rosemary' ? 0.006 : kind === 'dried' ? 0.024 : 0.008;
        leaf(m, px(t), dir.clone(), up.clone(), size * (0.8 + rnd() * 0.4), wide, mul(green, 0.8 + rnd() * 0.4));
      }
      const tip = px(1);
      if (kind === 'lavender') {
        for (let j = 0; j < 5; j++) {
          const q = px(0.68 + j * 0.08);
          bud(m, q, 0.0085 * (1.15 - j * 0.12), 0.011, mul(bloom, 0.8 + rnd() * 0.4));
        }
      } else if (kind === 'yarrow') {
        for (let j = 0; j < 5; j++) bud(m, [tip[0] + (rnd() - 0.5) * 0.04, tip[1] + (rnd() - 0.5) * 0.01, tip[2] + (rnd() - 0.5) * 0.04], 0.011, 0.006, mul(bloom, 0.85 + rnd() * 0.3));
      } else if (kind === 'dried' && i % 2 === 0) bud(m, tip, 0.013, 0.018, mul(bloom, 0.8 + rnd() * 0.4));
    }
    return m.build();
  });
}

/** Knospe: Oktaeder mit weichen Normalen */
function bud(m: Mesh, p: V3, r: number, h: number, c: RGB): void {
  const v = [m.vert([p[0], p[1] + h, p[2]], mul(c, 1.15))];
  for (let i = 0; i < 4; i++) v.push(m.vert([p[0] + Math.sin(i * 1.571) * r, p[1], p[2] + Math.cos(i * 1.571) * r], c));
  v.push(m.vert([p[0], p[1] - h, p[2]], mul(c, 0.8)));
  for (let i = 0; i < 4; i++) {
    const a = v[1 + i], b = v[1 + ((i + 1) % 4)];
    m.face(a, b, v[0]);
    m.face(b, a, v[5]);
  }
}

// ───────────────────────────── Körbe ─────────────────────────────

/** Geflochtener Korb: Radius unten r0, oben r1, Höhe h; Ruten laufen abwechselnd vor und hinter den Staken, Zopfrand */
export function wickerGeo(r0: number, r1: number, h: number, color = '#c49a5e', hoop = false): THREE.BufferGeometry {
  return cached(`wicker:${r0}|${r1}|${h}|${color}|${hoop}`, () => {
    const C = rgb(color);
    const m = new Mesh();
    const stakes = Math.max(8, Math.round((r1 * TAU) / 0.075)), rows = Math.max(3, Math.round(h / 0.03)), nu = stakes * 2;
    const R = (v: number): number => r0 + (r1 - r0) * Math.sin(v * 1.35) / Math.sin(1.35);
    m.grid(nu, rows * 2, true, (u, v, i, j) => {
      const row = Math.floor(j / 2), over = (i + row * 2) % 4 < 2 ? 1 : -1;
      const r = R(v) + (j % 2 ? 0.006 : 0) + (i % 2 ? 0 : 0.0055 * over);
      return [r * Math.sin(u * TAU), v * h, r * Math.cos(u * TAU)];
    }, (u, v) => {
      const j = Math.round(v * rows * 2), i = Math.round(u * nu), row = Math.floor(j / 2);
      return mul(C, (j % 2 ? 1.08 : 0.5) * (0.82 + 0.3 * (((i + row * 2) % 4 < 2 ? 1 : 0))) * (0.92 + 0.14 * ((row * 0.618) % 1)));
    });
    // Innenseite und Boden
    m.grid(stakes, 2, true, (u, v) => { const r = (R(1 - v) - 0.012) * (v > 0.99 ? 1 : 1); return [r * Math.sin(u * TAU), h * (1 - v) + 0.004, r * Math.cos(u * TAU)]; }, (_u, v) => mul(C, 0.62 - 0.3 * v));
    m.grid(stakes, 1, true, (u, v) => { const r = (r0 - 0.012) * (1 - v); return [r * Math.sin(u * TAU), 0.006, r * Math.cos(u * TAU)]; }, () => mul(C, 0.4));
    // Zopfrand aus zwei verdrillten Ruten
    const n = stakes * 2;
    for (const ph of [0, Math.PI]) {
      const pts: V3[] = [];
      for (let i = 0; i <= n; i++) { const a = (i / n) * TAU, t = i * 1.05 + ph, r = r1 + 0.007 * Math.cos(t); pts.push([r * Math.sin(a), h + 0.007 * Math.sin(t), r * Math.cos(a)]); }
      m.tube(pts, 0.0075, 4, (t) => mul(C, 0.85 + 0.25 * Math.sin(t * n * 1.05 + ph)));
    }
    if (hoop) {
      for (const dx of [-0.008, 0.008]) {
        const pts: V3[] = [];
        for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI; pts.push([Math.cos(a) * r1, h - 0.02 + Math.sin(a) * r1 * 1.05, dx * Math.cos(i * 1.3)]); }
        m.tube(pts, 0.008, 5, (t) => mul(C, 0.75 + 0.25 * Math.sin(t * 40 + dx * 300)));
      }
    }
    return m.build();
  });
}

// ───────────────────────────── Speisen ─────────────────────────────

export type Food = 'loaf' | 'roll' | 'cheese' | 'wheel' | 'sausage' | 'ham' | 'apple' | 'pear' | 'cabbage' | 'carrot' | 'pumpkin' | 'onion' | 'garlic' | 'fish' | 'egg' | 'turnip';

/** Speise bzw. Ware in natürlicher Größe, liegt auf y = 0 (Würste, Schinken, Zwiebeln: hängen mit der Aufhängung bei y = 0) */
export function foodGeo(kind: Food, seed = 0, tint = ''): THREE.BufferGeometry {
  return cached(`food:${kind}|${seed}|${tint}`, () => {
    const rnd = mulberry32(hashString(kind) + seed * 31);
    const m = new Mesh();
    const blob = (nu: number, nv: number, f: (a: number, b: number) => V3, c: (a: number, b: number, p: V3) => RGB): void => {
      // a = Längengrad, b = −π/2 … π/2
      m.grid(nu, nv, true, (u, v) => f(u * TAU, (v - 0.5) * Math.PI), (u, v, p) => c(u * TAU, (v - 0.5) * Math.PI, p));
    };
    const ph = rnd() * 6;
    switch (kind) {
      case 'loaf': {
        // Laib mit drei Einschnitten: dunkle Kruste, helle Krume, Mehl
        const crust = rgb('#a8672c'), crumb = rgb('#e8c88c'), flour = rgb('#e4cfa4');
        blob(22, 12, (a, b) => {
          const x = Math.cos(b) * Math.sin(a) * 0.13, z = Math.cos(b) * Math.cos(a) * 0.075, s = Math.sin(b);
          const cut = s > 0.2 ? Math.max(...[-0.06, 0, 0.06].map((o) => Math.exp(-(((x + z * 0.45 - o) / 0.011) ** 2)))) * smooth(0.2, 0.6, s) : 0;
          return [x, Math.max(0, 0.03 + s * (s > 0 ? 0.062 : 0.03)) - cut * 0.011, z];
        }, (_a, b, p) => {
          const s = Math.sin(b);
          const cut = s > 0.2 ? Math.max(...[-0.06, 0, 0.06].map((o) => Math.exp(-(((p[0] + p[2] * 0.45 - o) / 0.014) ** 2)))) : 0;
          return mixc(mixc(mul(crust, 0.62 + 0.45 * clamp01(s + 0.4)), flour, 0.28 * smooth(0.5, 1, s) * (0.5 + 0.5 * Math.sin(p[0] * 190 + p[2] * 240))), crumb, cut * 0.85);
        });
        break;
      }
      case 'roll': {
        const crust = rgb('#b87a38');
        blob(14, 8, (a, b) => { const s = Math.sin(b), c = Math.cos(b); const cross = s > 0.3 ? Math.max(Math.exp(-((c * Math.sin(a) / 0.16) ** 2)), Math.exp(-((c * Math.cos(a) / 0.16) ** 2))) : 0; return [c * Math.sin(a) * 0.052, Math.max(0, 0.02 + s * (s > 0 ? 0.034 : 0.02)) - cross * 0.004, c * Math.cos(a) * 0.05]; }, (a, b) => { const s = Math.sin(b), c = Math.cos(b); const cross = s > 0.3 ? Math.max(Math.exp(-((c * Math.sin(a) / 0.2) ** 2)), Math.exp(-((c * Math.cos(a) / 0.2) ** 2))) : 0; return mixc(mul(crust, 0.65 + 0.4 * clamp01(s + 0.4)), rgb('#e8c88c'), cross * 0.7); });
        break;
      }
      case 'cheese':
      case 'wheel': {
        const wedge = kind === 'cheese', rind = rgb(tint || '#c8862e'), pulp = rgb('#f0d078'), R = wedge ? 0.11 : 0.15, H = wedge ? 0.055 : 0.085;
        const a0 = wedge ? 0.9 : 0, sweep = wedge ? 0.95 : TAU;
        const rim: [number, number][] = [[1, 0.0], [1.03, 0.2], [1.045, 0.5], [1.03, 0.8], [0.985, 1]];
        m.grid(wedge ? 6 : 20, 4, !wedge, (u, _v, _i, j) => { const a = a0 + u * sweep; return [rim[j][0] * R * Math.sin(a), rim[j][1] * H, rim[j][0] * R * Math.cos(a)]; }, (u, v) => mul(rind, 0.8 + 0.25 * v + 0.06 * Math.sin(u * 40)));
        m.grid(wedge ? 6 : 20, 1, !wedge, (u, v) => { const a = a0 + u * sweep, r = 0.985 * R * (1 - v); return [r * Math.sin(a), H, r * Math.cos(a)]; }, () => mul(rind, 1.1));
        if (wedge) {
          for (const e of [0, 1]) {
            const a = a0 + e * sweep;
            m.grid(6, 3, false, (u, v) => {
              const r = R * u, hole = Math.max(0, 1 - Math.hypot(u - 0.62, (v - 0.45) * 0.6) / 0.16) + Math.max(0, 1 - Math.hypot(u - 0.3, (v - 0.7) * 0.6) / 0.12);
              const inA = a + (e ? -1 : 1) * hole * 0.05;
              return [r * Math.sin(inA), v * H, r * Math.cos(inA)];
            }, (u, v) => mul(pulp, Math.hypot(u - 0.62, (v - 0.45) * 0.6) < 0.13 || Math.hypot(u - 0.3, (v - 0.7) * 0.6) < 0.1 ? 0.7 : 1), e === 0);
          }
        } else {
          // Prägung auf der Oberseite
          m.grid(20, 1, true, (u, v) => { const a = u * TAU, r = R * (0.62 - v * 0.05); return [r * Math.sin(a), H + 0.0015, r * Math.cos(a)]; }, () => mul(rind, 0.6));
        }
        break;
      }
      case 'sausage': {
        const C = rgb(tint || '#8a3a24'), pts: V3[] = [], rr: number[] = [];
        m.tube([[0, 0.02, 0], [0, -0.02, 0]], 0.002, 3, rgb('#cdb27e'));
        for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push([0.022 * Math.sin(t * Math.PI), -0.015 - t * 0.2, 0]); rr.push(0.021 * Math.pow(Math.sin(clamp01(t * 0.94 + 0.03) * Math.PI), 0.3) * (1 + 0.03 * Math.sin(i * 2.1))); }
        m.tube(pts, rr, 8, (t) => mul(C, 0.85 + 0.2 * Math.sin(t * 17) * Math.sin(t * 7 + ph) + 0.1));
        break;
      }
      case 'ham': {
        const skin = rgb('#9a4e2a'), fat = rgb('#e6c8a4'), bone = rgb('#ece0c4');
        const p = smoothProfile([[0, -0.44], [0.055, -0.435], [0.1, -0.39], [0.118, -0.31], [0.1, -0.21], [0.055, -0.13], [0.032, -0.09], [0.026, -0.06], [0, -0.055]], 2);
        m.grid(16, p.length - 1, true, (u, _v, _i, j) => { const a = u * TAU; return [p[j][0] * Math.sin(a) * 1.08 + 0.02 * Math.sin(p[j][1] * 9), p[j][1], p[j][0] * Math.cos(a) * 0.78]; }, (u, v, q) => {
          return q[1] < -0.41 ? fat : mul(skin, 0.72 + 0.4 * v + 0.12 * Math.sin(u * TAU * 3 + q[1] * 40));
        });
        m.tube([[0, -0.07, 0], [0, -0.025, 0]], [0.012, 0.016], 6, bone);
        m.tube([[0, -0.03, 0], [0, 0.015, 0]], 0.003, 4, rgb('#cdb27e'));
        break;
      }
      case 'apple':
      case 'pear':
      case 'turnip': {
        const base = rgb(tint || (kind === 'apple' ? '#b8281e' : kind === 'pear' ? '#b8b03c' : '#e8dcd8')), blush = kind === 'turnip' ? rgb('#8a4a7a') : rgb('#d8a83c');
        blob(14, 9, (a, b) => {
          const s = Math.sin(b), c = Math.cos(b);
          if (kind === 'pear') { const r = c * (s > 0 ? 0.034 * (1 - 0.42 * s) : 0.036); return [r * Math.sin(a), 0.034 + s * (s > 0 ? 0.052 : 0.034), r * Math.cos(a)]; }
          if (kind === 'turnip') { const r = c * 0.042; return [r * Math.sin(a), 0.036 + s * 0.034 - (s < -0.9 ? 0.012 : 0), r * Math.cos(a)]; }
          const r = 0.038 * (c + 0.12 * Math.sin(2 * b) ) * (1 + 0.025 * Math.cos(5 * a) * (s < 0 ? 1 : 0.4)), dip = 0.012 * Math.exp(-((c / 0.35) ** 2));
          return [r * Math.sin(a), 0.034 + s * 0.035 - (s > 0 ? dip : -dip * 0.6), r * Math.cos(a)];
        }, (a, b) => { const s = Math.sin(b); return kind === 'turnip' ? mixc(base, blush, smooth(0.0, 0.5, s)) : mixc(mul(base, 0.8 + 0.2 * s), blush, clamp01(0.5 * Math.sin(a + ph) + 0.35 * s) * 0.6); });
        const top = kind === 'pear' ? 0.086 : 0.058;
        if (kind === 'turnip') for (let i = 0; i < 5; i++) leaf(m, [0, 0.066, 0], new THREE.Vector3(Math.cos(i * 1.26) * 0.5, 1, Math.sin(i * 1.26) * 0.5).normalize(), new THREE.Vector3(Math.cos(i * 1.26), 0, Math.sin(i * 1.26)), 0.09, 0.03, rgb('#5a8a3a'));
        else {
          m.tube([[0, top, 0], [0.003, top + 0.012, 0], [0.009, top + 0.02, 0]], [0.0016, 0.0013, 0.002], 4, rgb('#5a3a1e'));
          if (seed % 2 === 0) leaf(m, [0.002, top + 0.008, 0], new THREE.Vector3(-0.8, 0.45, 0.3).normalize(), new THREE.Vector3(0, 1, 0), 0.032, 0.015, rgb('#4f8030'));
        }
        break;
      }
      case 'cabbage': {
        const inner = rgb('#a8c070'), outer = rgb('#5e8c44');
        blob(16, 9, (a, b) => { const s = Math.sin(b), c = Math.cos(b), r = 0.078 * (1 + 0.05 * Math.sin(a * 5 + b * 3)); return [r * c * Math.sin(a), 0.075 + s * 0.07, r * c * Math.cos(a)]; }, (a, b) => mul(inner, 0.72 + 0.35 * Math.abs(Math.sin(a * 2.5 + Math.sin(b * 4)))));
        // Hüllblätter mit gewelltem Rand
        for (let i = 0; i < 6; i++) {
          const a0 = (i / 6) * TAU + ph, wide = 0.75;
          m.grid(6, 5, false, (u, v) => {
            const a = a0 + (u - 0.5) * 2 * wide * Math.sin(0.5 + v * 1.7), b = -1.2 + v * 1.75, lift = 0.004 + 0.018 * v * v + 0.008 * v * Math.sin(u * 14 + i);
            const r = 0.082 + lift;
            return [r * Math.cos(b) * Math.sin(a), 0.075 + Math.sin(b) * 0.076, r * Math.cos(b) * Math.cos(a)];
          }, (u, v) => mul(mixc(outer, inner, 0.35 * v), Math.abs(u - 0.5) < 0.1 ? 1.45 : 0.85 + 0.15 * v));
        }
        break;
      }
      case 'carrot': {
        const C = rgb('#d8701c');
        const pts: V3[] = [], rr: number[] = [];
        for (let i = 0; i <= 9; i++) { const t = i / 9; pts.push([0.09 - t * 0.2, 0.016 + 0.002 * Math.sin(i), 0.004 * Math.sin(t * 5 + ph)]); rr.push(i === 0 ? 0.004 : i === 9 ? 0.0012 : 0.0175 * Math.pow(1 - t * 0.86, 0.8) * (1 + 0.05 * Math.sin(i * 2.6))); }
        m.tube(pts, rr, 8, (t) => mul(C, 0.86 + 0.18 * Math.sin(t * 60)));
        for (let i = 0; i < 6; i++) leaf(m, [0.088, 0.016, 0], new THREE.Vector3(0.9, 0.35 + 0.25 * Math.sin(i * 2), (i - 2.5) * 0.2).normalize(), new THREE.Vector3(0, 1, 0.2), 0.085, 0.014, rgb('#4f8a34', 0.8 + rnd() * 0.4));
        break;
      }
      case 'pumpkin': {
        const C = rgb(tint || '#d0701c'), ribs = 10;
        blob(ribs * 4, 12, (a, b) => {
          const s = Math.sin(b), c = Math.cos(b), rib = Math.pow(Math.abs(Math.cos((a * ribs) / 2)), 0.6), r = (0.15 + 0.025 * rib) * Math.pow(c, 0.8) + 0.002;
          const dip = 0.035 * Math.exp(-((c / 0.3) ** 2));
          return [r * Math.sin(a), 0.115 + s * 0.115 - (s > 0 ? dip : -dip * 0.4), r * Math.cos(a)];
        }, (a, b) => mul(C, 0.6 + 0.48 * Math.pow(Math.abs(Math.cos((a * ribs) / 2)), 0.5) + 0.06 * Math.sin(b * 4)));
        m.tube([[0, 0.185, 0], [0.004, 0.215, 0], [0.018, 0.245, 0.004], [0.04, 0.262, 0.006]], [0.026, 0.014, 0.012, 0.015], 6, (t) => mixc(rgb('#6a7a34'), rgb('#a89058'), t));
        break;
      }
      case 'onion':
      case 'garlic': {
        const C = rgb(kind === 'onion' ? '#b87430' : '#efe6d6'), lines = kind === 'onion' ? 12 : 7;
        const p = smoothProfile([[0, -0.082], [0.01, -0.081], [0.03, -0.07], [0.038, -0.05], [0.028, -0.03], [0.009, -0.016], [0.006, 0.002]], 2);
        m.grid(14, p.length - 1, true, (u, _v, _i, j) => { const a = u * TAU, r = p[j][0] * (kind === 'garlic' ? 1 + 0.09 * Math.cos(a * lines) : 1); return [r * Math.sin(a), p[j][1], r * Math.cos(a)]; }, (u, v) => mul(C, (0.82 + 0.2 * Math.sin(u * TAU * lines)) * (v > 0.85 ? 0.75 : 1)));
        break;
      }
      case 'fish': {
        const back = rgb('#5a7484'), belly = rgb('#dfe4e2');
        const p: [number, number, number][] = [[-0.15, 0.004, 0.01], [-0.135, 0.017, 0.012], [-0.1, 0.03, 0.017], [-0.05, 0.037, 0.02], [0.01, 0.034, 0.018], [0.07, 0.022, 0.012], [0.11, 0.012, 0.007], [0.13, 0.01, 0.004]];
        m.grid(12, p.length - 1, true, (u, _v, _i, j) => { const a = u * TAU; return [p[j][0], 0.02 + Math.sin(a) * p[j][2], Math.cos(a) * p[j][1]]; }, (u, v) => { const t = Math.cos(u * TAU); return mul(mixc(belly, back, smooth(-0.1, 0.5, t)), (v < 0.17 && v > 0.12 ? 0.6 : 1) * (0.9 + 0.14 * Math.sin(v * 70) * Math.sin(u * 60))); }, true);
        const F = mul(back, 0.85), y = 0.02;
        m.tri([0.12, y, 0], [0.185, y + 0.004, 0.042], [0.165, y, 0], F);
        m.tri([0.12, y, 0], [0.165, y, 0], [0.185, y - 0.002, -0.042], F);
        m.tri([-0.05, y, 0.034], [0.03, y, 0.058], [0.05, y, 0.024], F);
        bud(m, [-0.122, 0.031, 0.006], 0.0045, 0.003, rgb('#14181c'));
        break;
      }
      case 'egg':
        blob(10, 7, (a, b) => { const s = Math.sin(b), r = Math.cos(b) * 0.021 * (1 - 0.13 * s); return [r * Math.sin(a), 0.021 + s * 0.028, r * Math.cos(a)]; }, () => rgb(tint || '#e8d2b4', 0.95 + rnd() * 0.05));
        break;
    }
    return m.build();
  });
}

// ───────────────────────────── Kerze ─────────────────────────────

/** Kerze (Radius r, Höhe h, Fuß y = 0): geschmolzener Rand, Läufer, Pfütze am Fuß, Docht */
export function candleGeo(r: number, h: number, seed: number, puddle = true): THREE.BufferGeometry {
  return cached(`candle:${r}|${h.toFixed(3)}|${seed}|${puddle}`, () => {
    const rnd = mulberry32(seed * 57 + 3), W = rgb('#f0e4c4'), warm = rgb('#f8dca0');
    const runs = Array.from({ length: 4 }, (_, i) => ({ a: i * 1.6 + rnd(), l: h * (0.25 + rnd() * 0.6), w: 0.24 + rnd() * 0.14 }));
    const m = new Mesh();
    const drip = (a: number, y: number): number => Math.max(0, ...runs.map((q) => { const d = Math.atan2(Math.sin(a - q.a), Math.cos(a - q.a)); const below = h - q.l; return Math.exp(-((d / q.w) ** 2)) * smooth(below - r * 0.6, below + r * 0.3, y) * (0.7 + 0.5 * Math.exp(-(((y - below) / (r * 0.8)) ** 2))); }));
    const nv = 12;
    m.grid(16, nv, true, (u, v) => {
      const a = u * TAU, y = v * h, top = 0.12 * r * Math.sin(a * 2 + seed);
      const foot = puddle ? r * 1.1 * Math.exp(-y / (r * 0.35)) * (1 + 0.3 * Math.sin(a * 3 + seed)) : 0;
      const q = r * (1 + 0.24 * drip(a, y)) + foot;
      return [q * Math.sin(a), y + (v === 1 ? top : 0), q * Math.cos(a)];
    }, (_u, v) => mixc(mul(W, 0.9), warm, smooth(0.6, 1, v)));
    m.grid(16, 2, true, (u, v) => { const a = u * TAU, q = r * (1 - v); return [q * Math.sin(a), h - r * 0.5 * Math.sin(v * 1.57) + (v === 0 ? 0.12 * r * Math.sin(a * 2 + seed) : 0), q * Math.cos(a)]; }, () => warm);
    m.tube([[0, h - r * 0.6, 0], [0.0005, h + 0.006, 0], [0.003, h + 0.013, 0]], 0.0016, 4, rgb('#1a1410'));
    return m.build();
  });
}

// ───────────────────────────── Allgemeine Drehteile und Kleinformen ─────────────────────────────

/** Drehkörper aus einem Profil in Metern (doppelter Punkt = harte Kante), einfarbig mit leichtem Verlauf nach oben */
export function turnedGeo(pts: Profile, seg: number, color: string, sub = 2, tone = 0.16): THREE.BufferGeometry {
  return cached(`turned:${pts.join(';')}|${seg}|${color}|${sub}|${tone}`, () => {
    const C = rgb(color);
    return turned(new Mesh(), pts, seg, (y) => mul(C, 1 - tone / 2 + tone * y), sub).build();
  });
}

/** Gebogene Röhre durch die Punkte (geglättet), für Henkel, Ranken, Haken, Taue */
export function tubeGeo(pts: V3[], r: number | number[], seg: number, color: string, smoothBy = 3): THREE.BufferGeometry {
  return cached(`tube:${pts.join(';')}|${r}|${seg}|${color}|${smoothBy}`, () => {
    const C = rgb(color);
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const n = (pts.length - 1) * smoothBy;
    const at: V3[] = [], rr: number[] = [];
    for (let i = 0; i <= n; i++) {
      const v = curve.getPoint(i / n);
      at.push([v.x, v.y, v.z]);
      const f = (i / n) * (pts.length - 1), k = Math.min(pts.length - 2, Math.floor(f));
      rr.push(typeof r === 'number' ? r : r[k] + (r[k + 1] - r[k]) * (f - k));
    }
    const m = new Mesh().tube(at, rr, seg, (t) => mul(C, 0.94 + 0.12 * Math.sin(t * 9)));
    // Enden schließen
    for (const e of [0, n]) {
      const c = m.vert(at[e], C), base = e * seg;
      for (let i = 0; i < seg; i++) m.face(...((e ? [c, base + i, base + ((i + 1) % seg)] : [c, base + ((i + 1) % seg), base + i]) as [number, number, number]));
    }
    return m.build();
  });
}

/** Aufgeschossenes Tau: `turns` Lagen, Radius R, Tauradius r, liegt auf y = 0 */
export function ropeCoilGeo(R: number, r: number, turns: number, color = '#b8985a'): THREE.BufferGeometry {
  return cached(`rope:${R}|${r}|${turns}|${color}`, () => {
    const C = rgb(color), pts: V3[] = [], per = 18, n = Math.round(turns * per);
    for (let i = 0; i <= n; i++) {
      const a = (i / per) * TAU, layer = i / per;
      const q = R * (1 + 0.05 * Math.sin(layer * 2.3)) ;
      pts.push([q * Math.cos(a), r + layer * r * 1.7, q * Math.sin(a)]);
    }
    pts.push([R * 1.35, r, R * 0.4]);
    const m = new Mesh();
    m.tube(pts, r, 6, () => C);
    // Schlag des Taus: Streifen je Umfangsecke
    for (let i = 0; i < m.col.length / 3; i++) {
      const f = (Math.floor(i / 6) + (i % 6)) % 3 === 0 ? 0.62 : 1.05;
      for (let c = 0; c < 3; c++) m.col[i * 3 + c] = Math.min(1, m.col[i * 3 + c] * f);
    }
    return m.build();
  });
}

/** Gefalteter Stoffstapel: `n` Lagen à Höhe t, Breite w, Tiefe d; runde Bruchkante nach +Z */
export function foldedGeo(w: number, t: number, d: number, colors: string[], seed: number): THREE.BufferGeometry {
  return cached(`folded:${w}|${t}|${d}|${colors.join()}|${seed}`, () => {
    const rnd = mulberry32(seed * 13 + 5), m = new Mesh();
    colors.forEach((c, i) => {
      const C = rgb(c), W = w * (0.94 + rnd() * 0.08), D = d * (0.93 + rnd() * 0.08), ox = (rnd() - 0.5) * 0.02, oz = (rnd() - 0.5) * 0.015, y0 = i * t;
      // Querschnitt (z, y): zweimal gelegt, vorn runde Brüche
      const sec: [number, number, number][] = [];
      const push = (z: number, y: number, s: number): void => { sec.push([z, y, s]); };
      push(-D / 2, 0.02 * t, 0.7);
      push(D / 2 - t * 0.25, 0.02 * t, 0.7);
      for (let k = 0; k <= 4; k++) { const a = -1.57 + (k / 4) * 3.14; push(D / 2 - t * 0.25 + Math.cos(a) * t * 0.25, t * 0.25 + Math.sin(a) * t * 0.23, 0.75 + 0.3 * (k / 4)); }
      push(D / 2 - t * 0.5, t * 0.5, 0.45);
      for (let k = 0; k <= 4; k++) { const a = -1.57 + (k / 4) * 3.14; push(D / 2 - t * 0.28 + Math.cos(a) * t * 0.25, t * 0.75 + Math.sin(a) * t * 0.23, 0.8 + 0.3 * (k / 4)); }
      push(0, t * 1.01, 1.05);
      push(-D / 2, t * 0.98, 1);
      m.grid(5, sec.length - 1, false, (u, _v, _i, j) => [ox + (u - 0.5) * W, y0 + sec[j][1] + (sec[j][1] > t * 0.5 ? 0.004 * Math.sin(u * 7 + i) : 0), oz + sec[j][0]], (_u, v) => mul(C, sec[Math.round(v * (sec.length - 1))][2]));
      for (const s of [-1, 1]) {
        const x = ox + (s * W) / 2, q: V3[] = [[x, y0, oz - D / 2], [x, y0, oz + D / 2 - t * 0.2], [x, y0 + t, oz + D / 2 - t * 0.2], [x, y0 + t, oz - D / 2]];
        const o = s > 0 ? [1, 0, 3, 2] : [0, 1, 2, 3];
        m.tri(q[o[0]], q[o[1]], q[o[2]], mul(C, 0.72));
        m.tri(q[o[0]], q[o[2]], q[o[3]], mul(C, 0.72));
      }
    });
    return m.build();
  });
}

/** Läufer längs auf einem Tisch: Länge L, Breite w, Enden hängen `drop` herab, Borte und Fransen */
export function runnerGeo(L: number, w: number, drop: number, color: string, hem: string): THREE.BufferGeometry {
  return cached(`runner:${L}|${w}|${drop}|${color}|${hem}`, () => {
    const C = rgb(color), H = rgb(hem), m = new Mesh();
    const xs = [-L / 2 - drop, -L / 2 - drop * 0.8, -L / 2 - drop * 0.5, -L / 2 - 0.02, ...Array.from({ length: 13 }, (_, i) => -L / 2 + (i / 12) * L), L / 2 + 0.02, L / 2 + drop * 0.5, L / 2 + drop * 0.8, L / 2 + drop];
    m.grid(xs.length - 1, 5, false, (_u, v, i) => {
      const x = xs[i], d = Math.max(0, Math.abs(x) - L / 2), z = (v - 0.5) * w;
      return d ? [Math.sign(x) * (L / 2 + 0.008 + 0.012 * Math.min(1, d * 20) + 0.01 * Math.sin(v * 9 + 1) * (d / drop)), 0.005 - d, z] : [x, 0.005 + 0.002 * Math.sin(x * 6 + v * 4), z + 0.006 * Math.sin(x * 3)];
    }, (u, v) => {
      const x = xs[Math.round(u * (xs.length - 1))], d = Math.max(0, Math.abs(x) - L / 2);
      return d > drop * 0.6 || v < 0.1 || v > 0.9 ? H : C;
    }, true);
    for (const s of [-1, 1]) for (let i = 0; i < 12; i++) {
      const z = -w / 2 + ((i + 0.5) / 12) * w, x = s * (L / 2 + 0.02);
      m.tri([x, 0.007 - drop, z - 0.009], [x, 0.007 - drop, z + 0.009], [x + s * 0.004, -0.04 - drop, z], C);
    }
    return m.build();
  });
}

// ───────────────────────────── Knochen ─────────────────────────────

/** Röhrenknochen der Länge len, liegt entlang X auf y = 0, mit doppelten Gelenkköpfen */
export function boneGeo(len: number, seed = 0): THREE.BufferGeometry {
  return cached(`bone:${len.toFixed(2)}|${seed}`, () => {
    const C = rgb('#d4c6a4'), m = new Mesh(), r = len * 0.055, n = 12;
    m.grid(8, n, true, (u, v) => {
      const a = u * TAU, t = Math.abs(v - 0.5) * 2, knob = smooth(0.72, 0.95, t);
      const cap = t > 0.96 ? Math.sqrt(Math.max(0, 1 - ((t - 0.96) / 0.04) ** 2)) : 1;
      const rr = (r * (0.82 + 0.25 * t * t) + knob * r * (0.75 + 0.55 * Math.abs(Math.cos(a)))) * cap;
      return [(v - 0.5) * len, r * 1.5 + Math.sin(a) * rr * 0.9 + 0.05 * len * Math.sin(v * 3 + seed) * 0.4, Math.cos(a) * rr];
    }, (u, v) => mul(C, 0.78 + 0.2 * Math.sin(u * TAU) + 0.12 * Math.abs(v - 0.5)), true);
    return m.build();
  });
}

/** Schädel (etwa 0,17 breit), ruht mit dem Unterkiefer auf y = 0, Gesicht nach +Z */
export function skullGeo(): THREE.BufferGeometry {
  return cached('skull', () => {
    const C = rgb('#d8caa8'), dark = rgb('#17110c'), m = new Mesh();
    const eye = (x: number, y: number, s: number): number => Math.hypot((x - s * 0.033) / 0.024, (y - 0.088) / 0.022);
    m.grid(26, 20, true, (u, v) => {
      const a = u * TAU, b = (v - 0.5) * Math.PI, c = Math.cos(b), s = Math.sin(b);
      let x = c * Math.sin(a) * 0.076, y = 0.103 + s * (s > 0 ? 0.074 : 0.098), z = c * Math.cos(a) * 0.094 - 0.006;
      const front = smooth(0.1, 0.75, Math.cos(a) * c);
      // Schläfen eingezogen, Gesicht schmaler und flacher, Kiefer nach vorn
      if (y < 0.1) { const t = smooth(0.1, 0.02, y); x *= 1 - 0.36 * t; z = z * (1 - 0.12 * t) + front * 0.012 * t; if (z < 0) z *= 1 - 0.45 * t; }
      x *= 1 - 0.1 * smooth(0.02, 0.05, z) * smooth(0.06, 0.12, y);
      for (const q of [-1, 1]) { const e = eye(x, y, q); if (e < 1.25 && front > 0) z -= 0.03 * (1 - smooth(0.55, 1.25, e)) * front; if (front > 0) z += 0.006 * Math.exp(-(((e - 1.4) / 0.25) ** 2)); }
      const nose = Math.hypot(x / 0.011, (y - 0.056) / 0.016);
      if (nose < 1.2 && front > 0) z -= 0.018 * (1 - smooth(0.4, 1.2, nose));
      return [x, y, z];
    }, (_u, _v, p) => {
      const [x, y, z] = p;
      if (z > 0.02) {
        if (Math.min(eye(x, y, -1), eye(x, y, 1)) < 0.95 || Math.hypot(x / 0.011, (y - 0.056) / 0.016) < 0.95) return dark;
        if (Math.abs(y - 0.026) < 0.012 && Math.abs(x) < 0.034) return mul(C, Math.abs(y - 0.026) < 0.003 ? 0.35 : Math.sin(x * 560) > 0.75 ? 0.5 : 1.12);
      }
      return mul(C, 0.72 + 0.32 * smooth(0, 0.15, y));
    });
    return m.build();
  });
}

// ───────────────────────────── Werkstatt, Rüstung, Pflanzen ─────────────────────────────

/** Schmiedezange, hängt mit dem Gelenk bei y ≈ −0,2 von y = 0 (Griffe oben) nach unten; Länge 0,62 */
export function tongsGeo(): THREE.BufferGeometry {
  return cached('tongs', () => {
    const C = rgb('#3d3a37'), m = new Mesh();
    for (const s of [-1, 1]) {
      const c = new THREE.CatmullRomCurve3([[s * 0.035, 0], [s * 0.03, -0.16], [s * 0.018, -0.34], [-s * 0.012, -0.44], [-s * 0.034, -0.51], [-s * 0.03, -0.57], [-s * 0.006, -0.62]].map(([x, y]) => new THREE.Vector3(x, y, s * 0.006)));
      const pts: V3[] = [], rr: number[] = [];
      for (let i = 0; i <= 14; i++) { const v = c.getPoint(i / 14); pts.push([v.x, v.y, v.z]); rr.push(i === 0 ? 0.009 : 0.0062 + 0.004 * smooth(0.55, 0.75, i / 14)); }
      m.tube(pts, rr, 6, (t) => mul(C, 0.9 + 0.3 * smooth(0.75, 1, t)));
    }
    m.tube([[0.004, -0.4, -0.016], [0.004, -0.4, 0.016]], 0.014, 8, rgb('#5c5852'));
    return m.build();
  });
}

/** Hufeisen (Radius 1), Stollen nach unten offen, liegt in der XY-Ebene; mit Nagellöchern */
export function horseshoeGeo(): THREE.BufferGeometry {
  return cached('horseshoe', () => {
    const C = rgb('#55514c'), m = new Mesh(), n = 22;
    m.grid(8, n, true, (u, v) => {
      const a = -0.95 + v * (Math.PI + 1.9), wide = 0.2 * (1 - 0.35 * Math.abs(v - 0.5) * 2);
      const q = [[1, 0.06], [1, 0.12], [-1, 0.12], [-1, 0.05], [-1, -0.05], [-1, -0.12], [1, -0.12], [1, -0.06]][Math.round(u * 8) % 8];
      const r = 0.86 + q[0] * wide, sq = 1 + 0.16 * Math.max(0, -Math.sin(a));
      return [Math.cos(a) * r * 0.92 * (Math.sin(a) < 0 ? 1 - 0.12 * -Math.sin(a) : 1), Math.sin(a) * r * sq, q[1]];
    }, (u, v) => mul(C, Math.round(u * 8) % 8 > 0 && Math.round(u * 8) % 8 < 3 && Math.round(v * n) % 3 === 1 ? 0.45 : 0.9 + 0.2 * Math.sin(v * 9)));
    return m.build();
  });
}

/** Nasalhelm: Spangen, Stirnreif mit Nieten, Nasensteg; Rand bei y = 0, Vorderseite +Z */
export function helmGeo(steel = '#9a9ea6', trim = '#8a7444'): THREE.BufferGeometry {
  return cached(`helm:${steel}|${trim}`, () => {
    const C = rgb(steel), T = rgb(trim), m = new Mesh();
    m.grid(24, 9, true, (u, v) => {
      const a = u * TAU, t = v * 1.57, ridge = 1 + 0.045 * Math.pow(Math.abs(Math.cos(a * 2)), 14) * (v < 0.95 ? 1 : 0);
      const r = Math.cos(t) * ridge;
      return [Math.sin(a) * 0.112 * r, Math.sin(t) * 0.15 + 0.02 * smooth(0.8, 1, v), Math.cos(a) * 0.13 * r];
    }, (u, v) => { const rib = Math.pow(Math.abs(Math.cos(u * TAU * 2)), 14) > 0.25; return rib ? T : mul(C, 0.82 + 0.25 * v); });
    m.grid(24, 3, true, (u, v) => { const a = u * TAU, r = [1.02, 1.07, 1.07, 1.02][Math.round(v * 3)]; return [Math.sin(a) * 0.112 * r, [0, 0, 0.034, 0.034][Math.round(v * 3)], Math.cos(a) * 0.13 * r]; }, (u) => (Math.round(u * 24) % 3 === 0 ? mul(T, 1.35) : T));
    // Nasensteg
    m.grid(4, 4, false, (u, v) => [(u - 0.5) * (0.026 + 0.014 * v), 0.03 - v * 0.115, 0.139 + 0.008 * Math.cos((u - 0.5) * 3) + 0.004 * v], (u) => mul(T, 0.85 + 0.3 * Math.cos((u - 0.5) * 3)), true);
    // Ohrklappen
    for (const s of [-1, 1]) m.grid(3, 4, false, (u, v) => [s * (0.115 - 0.004 * v), 0.0 - v * 0.09, (u - 0.5) * 0.09 * (1 - 0.4 * v)], (_u, v) => mul(C, 0.95 - 0.2 * v), s > 0);
    return m.build();
  });
}

/** Kettenhemd auf dem Ständer: Unterkante y = 0, Schulter y ≈ 0,76, kurze Ärmel */
export function mailShirtGeo(): THREE.BufferGeometry {
  return cached('mailshirt', () => {
    const C = rgb('#7d828a'), m = new Mesh();
    const link = (i: number, j: number): number => ((i + (j % 2)) % 2 ? 1.12 : 0.66);
    const prof: [number, number, number][] = [[0, 0.262, 0.2], [0.1, 0.25, 0.19], [0.24, 0.232, 0.176], [0.38, 0.226, 0.17], [0.5, 0.235, 0.172], [0.6, 0.242, 0.165], [0.68, 0.225, 0.14], [0.735, 0.16, 0.105], [0.765, 0.09, 0.08], [0.775, 0.07, 0.07]];
    const rows = 40;
    const at = (t: number): [number, number, number] => { const f = t * (prof.length - 1), i = Math.min(prof.length - 2, Math.floor(f)), k = f - i; return [0, 1, 2].map((q) => prof[i][q] + (prof[i + 1][q] - prof[i][q]) * k) as [number, number, number]; };
    m.grid(56, rows, true, (u, v) => { const [y, rx, rz] = at(v), a = u * TAU, f = 1 + 0.03 * Math.sin(a * 7) * (1 - v) ; return [Math.sin(a) * rx * f, y + (v === 0 ? 0.012 * Math.sin(a * 6) : 0), Math.cos(a) * rz * f]; }, (u, v) => mul(C, link(Math.round(u * 56), Math.round(v * rows)) * (0.8 + 0.3 * v)));
    for (const s of [-1, 1]) m.grid(20, 12, true, (u, v) => { const a = u * TAU, r = 0.085 - 0.004 * v + 0.012 * v * v; const dx = 0.17 + v * 0.2, y = 0.66 - v * 0.2; return [s * (dx + Math.cos(a) * r * 0.68), y + Math.cos(a) * r * 0.72, Math.sin(a) * r]; }, (u, v) => mul(C, link(Math.round(u * 20), Math.round(v * 12)) * 0.95), s < 0);
    return m.build();
  });
}

/** Wappenrock: vordere und hintere Bahn, hängt von den Schultern (y = 0) herab */
export function tabardGeo(color: string, trim: string): THREE.BufferGeometry {
  return cached(`tabard:${color}|${trim}`, () => {
    const C = rgb(color), T = rgb(trim), m = new Mesh();
    for (const s of [1, -1]) {
      m.grid(26, 34, false, (u, v) => {
        const y = 0.06 - v * 0.78, w = 0.3 + 0.05 * v, x = (u - 0.5) * w, waist = Math.exp(-(((y + 0.42) / 0.12) ** 2));
        const z = 0.075 + 0.105 * smooth(0, 0.22, v) - 0.004 * waist - x * x * 1.1 + (y < -0.42 ? 0.012 + 0.01 * Math.sin(u * 19) * smooth(-0.42, -0.7, y) : 0);
        return [x, y, s * (z + 0.012)];
      }, (u, v) => (u < 0.05 || u > 0.95 || v > 0.965 ? T : mul(C, 0.9 + 0.14 * Math.sin(u * 19))), s > 0);
    }
    return m.build();
  });
}

/** Leder eines Blasebalgs: Tropfenform, Höhe h, mit umlaufenden Falten; Spitze nach +X */
export function bellowsLeatherGeo(h: number): THREE.BufferGeometry {
  return cached(`bellows:${h}`, () => {
    const C = rgb('#6a4026'), m = new Mesh(), n = 13;
    m.grid(30, n - 1, true, (u, v) => { const [x, z] = bellowsOutline(u), f = 0.94 + 0.05 * (Math.round(v * (n - 1)) % 2); return [0 + (x - 0.05) * f + 0.05, v * h * (1 - 0.1 * (x + 0.55)), z * f]; }, (_u, v) => mul(C, Math.round(v * (n - 1)) % 2 ? 1.15 : 0.55));
    return m.build();
  });
}
/** Umriss eines Blasebalgs (x, z), u = 0…1 */
export function bellowsOutline(u: number): [number, number] {
  const a = u * TAU, c = Math.cos(a), s = Math.sin(a);
  const x = c > 0 ? c * 0.56 : c * 0.52;
  return [x, s * 0.37 * (c > 0 ? 1 - 0.85 * smooth(0, 1, c) * Math.abs(c) : 1)];
}

/** Hohe Topfpflanze: gebogene, breite Blätter und eine Blütenrispe; wächst aus y = 0 */
export function tallPlantGeo(seed: number): THREE.BufferGeometry {
  return cached(`tallplant:${seed}`, () => {
    const rnd = mulberry32(seed * 91 + 7), m = new Mesh(), G = rgb('#5b8040');
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4 + rnd() * 0.4, len = 0.55 + rnd() * 0.5, up = 1.25 - (i / 11) * 0.65, w = 0.05 + rnd() * 0.025, tone = 0.75 + rnd() * 0.45;
      const c = Math.cos(a), s = Math.sin(a), bend = 0.6 + rnd() * 0.7;
      m.grid(4, 9, false, (u, v) => {
        const e = up - bend * v * v, r = len * v * Math.cos(Math.max(-0.4, e)) * 0.85, y = len * (v * Math.sin(up) - 0.32 * bend * v * v);
        const half = w * Math.sin(Math.min(1, v * 1.02 + 0.06) * Math.PI) ** 0.75 * (u - 0.5) * 2, fold = Math.abs(u - 0.5) * 0.05;
        return [c * r - s * half, y + fold * Math.sin(v * Math.PI), s * r + c * half];
      }, (u, v) => mul(G, tone * (Math.abs(u - 0.5) < 0.1 ? 1.3 : 0.85 + 0.2 * v)));
    }
    m.tube([[0, 0, 0], [0.02, 0.5, 0.01], [0.05, 0.95, 0]], [0.009, 0.007, 0.004], 5, G);
    for (let j = 0; j < 16; j++) { const t = j / 16; bud(m, [0.03 + 0.025 * t + Math.cos(j * 2.4) * 0.026 * (1 - t * 0.6), 0.62 + t * 0.36, Math.sin(j * 2.4) * 0.026 * (1 - t * 0.6)], 0.017 * (1.1 - t * 0.6), 0.015, rgb('#c9b2dc', 0.85 + rnd() * 0.25)); }
    return m.build();
  });
}

/** Pilz: Stiel mit Manschette, gewölbter Hut mit Tupfen und Lamellen */
export function mushroomGeo(cap: string, stem: string, spots = false): THREE.BufferGeometry {
  return cached(`mushroom:${cap}|${stem}|${spots}`, () => {
    const C = rgb(cap), S = rgb(stem), m = new Mesh();
    turned(m, [[0, 0], [0.024, 0], [0.028, 0.012], [0.017, 0.035], [0.015, 0.05], [0.022, 0.054], [0.015, 0.06], [0.014, 0.078]], 10, (y) => mul(S, 0.8 + 0.25 * y));
    m.grid(18, 8, true, (u, v) => { const a = u * TAU, t = v * 1.57, r = Math.cos(t) * 0.056 * (1 + 0.03 * Math.sin(a * 3)); return [Math.sin(a) * r, 0.07 + Math.sin(t) * 0.036, Math.cos(a) * r]; }, (u, v) => (spots && ((Math.round(u * 18) * 7 + Math.round(v * 8) * 5) % 9 === 0) && v > 0.1 && v < 0.95 ? rgb('#f0e6d4') : mul(C, 0.75 + 0.35 * v)));
    m.grid(18, 2, true, (u, v) => { const a = u * TAU, r = 0.056 * (1 - v * 0.75); return [Math.sin(a) * r, 0.07 + 0.012 * Math.sin(v * 1.57), Math.cos(a) * r]; }, (u, v) => mul(S, (Math.round(u * 18) % 2 ? 0.62 : 0.9) * (1 - 0.15 * v)), true);
    return m.build();
  });
}

/** Globus (Radius 0,115) mit Landmassen */
export function globeGeo(): THREE.BufferGeometry {
  return cached('globe', () => {
    const sea = rgb('#5d7f94'), land = rgb('#b59a5e'), m = new Mesh();
    m.grid(32, 18, true, (u, v) => { const a = u * TAU, b = (v - 0.5) * Math.PI; return [Math.cos(b) * Math.sin(a) * 0.115, Math.sin(b) * 0.115, Math.cos(b) * Math.cos(a) * 0.115]; }, (u, v) => {
      const a = u * TAU, n = Math.sin(a * 2 + 1) * Math.sin(v * 7) + 0.6 * Math.sin(a * 3 - v * 9) + 0.4 * Math.cos(a * 5 + v * 13);
      return n > 0.45 ? mul(land, 0.85 + 0.2 * n) : mul(sea, Math.round(u * 32) % 8 === 0 ? 0.8 : 1);
    });
    return m.build();
  });
}

/** Schriftrolle der Länge len entlang X, liegt auf y = 0: aufgewickeltes Ende, Band mit Siegel */
export function scrollGeo(len: number, paper = '#dccb9e', band = '#8a2c24'): THREE.BufferGeometry {
  return cached(`scroll:${len}|${paper}|${band}`, () => {
    const P = rgb(paper), B = rgb(band), m = new Mesh(), R = 0.032;
    m.grid(18, 12, true, (u, v) => { const a = u * TAU, ribbon = Math.abs(v - 0.5) < 0.05, r = R + (ribbon ? 0.0025 : 0) + 0.002 * Math.sin(a * 2 + v * 5); return [(v - 0.5) * len, R + Math.sin(a) * r, Math.cos(a) * r]; }, (u, v) => (Math.abs(v - 0.5) < 0.05 ? B : mul(P, 0.86 + 0.14 * Math.sin(u * TAU) + (v < 0.05 || v > 0.95 ? -0.12 : 0))), true);
    // Spirale an den Stirnseiten
    for (const s of [-1, 1]) m.grid(18, 4, true, (u, v) => { const a = u * TAU, r = R * (1 - v); return [s * (len / 2 - v * 0.01), R + Math.sin(a) * r, Math.cos(a) * r]; }, (u, v) => mul(P, Math.sin(v * 20 + u * TAU) > 0.1 ? 0.95 : 0.42), s < 0);
    bud(m, [0, R * 1.05, R + 0.002], 0.012, 0.012, mul(B, 0.8));
    return m.build();
  });
}

/** Garnknäuel (Radius 0,055) mit gewickelten Fadenlagen */
export function yarnBall(color: string): THREE.BufferGeometry {
  return cached(`yarn:${color}`, () => {
    const C = rgb(color), m = new Mesh();
    m.grid(20, 14, true, (u, v) => { const a = u * TAU, b = (v - 0.5) * Math.PI, w = 1 + 0.05 * Math.sin(a * 5 + v * 26); const r = 0.055 * w; return [Math.cos(b) * Math.sin(a) * r, Math.sin(b) * r, Math.cos(b) * Math.cos(a) * r]; }, (u, v) => mul(C, 0.85 + 0.25 * Math.sin(u * TAU * 5 + v * 26)));
    return m.build();
  });
}
