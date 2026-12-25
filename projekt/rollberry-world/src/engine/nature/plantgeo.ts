import * as THREE from 'three';
import { clamp } from '../../core/math';
import type { UvRect } from './leaves';

/**
 * Werkzeug der prozeduralen Pflanzen: Rauschen, Geometrie-Sammler (`aVeg` für Wind/Tönung) und Grundformen
 * (Röhre, verbeulter Ballen, Halm).
 */

export type V3 = THREE.Vector3;
export const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const col = (hex: string) => new THREE.Color(hex);

// ───────────────────────── Rauschen ─────────────────────────

export function hash3(x: number, y: number, z: number): number {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** 3D-Wertrauschen −1..1 */
export function vnoise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const L = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => hash3(xi + dx, yi + dy, zi + dz);
  const x00 = L(c(0, 0, 0), c(1, 0, 0), u), x10 = L(c(0, 1, 0), c(1, 1, 0), u);
  const x01 = L(c(0, 0, 1), c(1, 0, 1), u), x11 = L(c(0, 1, 1), c(1, 1, 1), u);
  return L(L(x00, x10, v), L(x01, x11, v), w) * 2 - 1;
}

// ───────────────────────── Akkumulator ─────────────────────────

export class GeoAcc {
  p: number[] = [];
  n: number[] = [];
  c: number[] = [];
  veg: number[] = [];
  uv: number[] = [];
  idx: number[] = [];
  hasUv = false;

  get count() {
    return this.p.length / 3;
  }

  vert(p: V3, n: V3, c: THREE.Color, sway: number, tint: number, u = 0, v = 0): number {
    this.p.push(p.x, p.y, p.z);
    this.n.push(n.x, n.y, n.z);
    this.c.push(c.r, c.g, c.b);
    this.veg.push(sway, tint);
    this.uv.push(u, v);
    return this.p.length / 3 - 1;
  }

  /** Dreieck; mit `hint` wird die Reihenfolge so gewählt, dass die Flächennormale zum Hinweis zeigt */
  tri(a: number, b: number, c: number, hint?: V3) {
    if (hint) {
      const P = this.p;
      const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
      const e1x = P[b * 3] - ax, e1y = P[b * 3 + 1] - ay, e1z = P[b * 3 + 2] - az;
      const e2x = P[c * 3] - ax, e2y = P[c * 3 + 1] - ay, e2z = P[c * 3 + 2] - az;
      const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
      if (nx * hint.x + ny * hint.y + nz * hint.z < 0) {
        this.idx.push(a, c, b);
        return;
      }
    }
    this.idx.push(a, b, c);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aVeg', new THREE.Float32BufferAttribute(this.veg, 2));
    if (this.hasUv) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

// ───────────────────────── Grundformen ─────────────────────────

export interface TubeOpts {
  radial: number;
  color: (p: V3, n: V3, t: number, ang: number) => THREE.Color;
  sway: (p: V3) => number;
  /** Tönungsmaske (Standard 0: Holz bleibt ungetönt) */
  tint?: number;
  cap?: boolean;
  /** Atlas-Ausschnitt der Borke: u um den Umfang, v je Abschnitt hin und her (nahtlos gespiegelt) */
  uv?: UvRect;
}

/** Verjüngte Röhre entlang eines Pfades (Stämme, Äste) */
export function tube(acc: GeoAcc, path: V3[], radii: number[], o: TubeOpts) {
  const n = path.length;
  const T: V3[] = [];
  for (let i = 0; i < n; i++) {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(n - 1, i + 1)];
    T.push(b.clone().sub(a).normalize());
  }
  // Paralleltransport des Rahmens
  let N = Math.abs(T[0].y) < 0.9 ? v3(0, 1, 0).cross(T[0]).normalize() : v3(1, 0, 0).cross(T[0]).normalize();
  const rings: number[][] = [];
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      const axis = T[i - 1].clone().cross(T[i]);
      const s = axis.length();
      if (s > 1e-6) {
        const ang = Math.asin(clamp(s, -1, 1));
        N.applyAxisAngle(axis.normalize(), ang);
      }
    }
    const B = T[i].clone().cross(N).normalize();
    N = B.clone().cross(T[i]).normalize();
    const ring: number[] = [];
    for (let j = 0; j <= o.radial; j++) {
      const ang = (j / o.radial) * Math.PI * 2;
      const dir = N.clone().multiplyScalar(Math.cos(ang)).add(B.clone().multiplyScalar(Math.sin(ang)));
      const p = path[i].clone().addScaledVector(dir, radii[i]);
      const t = i / (n - 1);
      const q = o.uv;
      ring.push(
        q
          ? acc.vert(p, dir, o.color(p, dir, t, ang), o.sway(p), o.tint ?? 0, q[0] + (q[2] - q[0]) * (j / o.radial), i % 2 ? q[3] : q[1])
          : acc.vert(p, dir, o.color(p, dir, t, ang), o.sway(p), o.tint ?? 0),
      );
    }
    rings.push(ring);
  }
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < o.radial; j++) {
      const a = rings[i][j], b = rings[i][j + 1], c = rings[i + 1][j], d = rings[i + 1][j + 1];
      const mid = path[i].clone().add(path[i + 1]).multiplyScalar(0.5);
      const hint = v3(acc.p[a * 3], acc.p[a * 3 + 1], acc.p[a * 3 + 2]).sub(mid);
      acc.tri(a, b, c, hint);
      acc.tri(b, d, c, hint);
    }
  }
  if (o.cap) {
    const last = path[n - 1];
    const tip = last.clone().addScaledVector(T[n - 1], radii[n - 1] * 1.5);
    const ti = acc.vert(tip, T[n - 1], o.color(tip, T[n - 1], 1, 0), o.sway(tip), o.tint ?? 0, o.uv ? (o.uv[0] + o.uv[2]) / 2 : 0, o.uv ? (o.uv[1] + o.uv[3]) / 2 : 0);
    const ring = rings[n - 1];
    for (let j = 0; j < o.radial; j++) acc.tri(ring[j], ring[j + 1], ti, T[n - 1]);
  }
}

export interface BlobOpts {
  detail: number;
  squash: number;
  seed: number;
  rough: number;
  /** Zentrum der Krone für weiche, „volumige“ Normalen */
  crownCenter: V3;
  normalBlend: number;
  /** `cav` = −1 (Mulde zwischen Blattbüscheln) … 1 (vorstehender Büschel) */
  color: (p: V3, n: V3, cav: number) => THREE.Color;
  sway: (p: V3) => number;
  tint: number;
  flatBottom?: number;
  /** feine Büschel-Beulen (Anteil des Radius, Standard 0) */
  lumps?: number;
  /** Atlas-Ausschnitt (eben von vorn aufgelegt, Rückseite gespiegelt) */
  uv?: UvRect;
}

const icoCache = new Map<number, Float32Array>();
export function unitIco(detail: number): Float32Array {
  let a = icoCache.get(detail);
  if (!a) {
    a = new THREE.IcosahedronGeometry(1, detail).getAttribute('position').array as Float32Array;
    icoCache.set(detail, a);
  }
  return a;
}

/** Ikosaeder als indizierte Liste (gemeinsame Ecken: ≈ 1/5 der Vertices der nicht indizierten Form) */
const icoIdxCache = new Map<number, { pos: Float32Array; idx: number[] }>();
function unitIcoIndexed(detail: number): { pos: Float32Array; idx: number[] } {
  let e = icoIdxCache.get(detail);
  if (!e) {
    const src = unitIco(detail);
    const map = new Map<string, number>();
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i < src.length; i += 3) {
      const key = `${Math.round(src[i] * 1e4)},${Math.round(src[i + 1] * 1e4)},${Math.round(src[i + 2] * 1e4)}`;
      let k = map.get(key);
      if (k === undefined) {
        k = pos.length / 3;
        map.set(key, k);
        pos.push(src[i], src[i + 1], src[i + 2]);
      }
      idx.push(k);
    }
    e = { pos: new Float32Array(pos), idx };
    icoIdxCache.set(detail, e);
  }
  return e;
}

/**
 * Laubballen/Busch-Ballen als verbeulte Ikosaeder-Kugel (indiziert, weich schattiert). Die Beulen bilden
 * Blattbüschel; die Farbfunktion erhält die Wölbung (`cav`), um Mulden dunkler und Büschel heller zu tönen.
 */
export function blob(acc: GeoAcc, center: V3, radius: number, o: BlobOpts) {
  const { pos, idx } = unitIcoIndexed(o.detail);
  const s = o.seed * 7.31;
  const base = acc.count;
  const lumps = o.lumps ?? 0;
  const span = o.rough * 1.5 + lumps + 1e-6;
  for (let i = 0; i < pos.length; i += 3) {
    const d = v3(pos[i], pos[i + 1], pos[i + 2]).normalize();
    const n1 = vnoise3(d.x * 2.1 + s, d.y * 2.1 - s, d.z * 2.1 + s * 0.5);
    const n2 = vnoise3(d.x * 4.3 - s, d.y * 4.3, d.z * 4.3 + s);
    const n3 = lumps > 0 ? Math.abs(vnoise3(d.x * 7.7 + s * 0.3, d.y * 7.7 + 3.1, d.z * 7.7 - s)) * 2 - 0.6 : 0;
    const off = o.rough * n1 + o.rough * 0.5 * n2 + lumps * n3;
    const disp = 1 + off;
    const p = d.clone().multiplyScalar(radius * disp);
    p.y *= o.squash;
    if (o.flatBottom !== undefined && p.y < -radius * o.flatBottom) p.y = -radius * o.flatBottom + (p.y + radius * o.flatBottom) * 0.15;
    p.add(center);
    const toC = p.clone().sub(o.crownCenter).normalize();
    const nrm = d.clone().multiplyScalar(1 - o.normalBlend).addScaledVector(toC, o.normalBlend).normalize();
    const cav = clamp(off / span, -1, 1);
    const q = o.uv;
    if (q) acc.vert(p, nrm, o.color(p, nrm, cav), o.sway(p), o.tint, q[0] + (q[2] - q[0]) * (0.5 + 0.48 * d.x), q[1] + (q[3] - q[1]) * (0.5 + 0.48 * d.y));
    else acc.vert(p, nrm, o.color(p, nrm, cav), o.sway(p), o.tint);
  }
  for (let i = 0; i < idx.length; i++) acc.idx.push(base + idx[i]);
}

/** Gebogener Halm/Blatt als Streifen (doppelseitig zu rendern) */
export function blade(
  acc: GeoAcc,
  root: V3,
  dir: V3,
  height: number,
  width: number,
  bend: number,
  segs: number,
  colorFn: (t: number) => THREE.Color,
  swayScale: number,
  tint: number,
  uvs = false,
) {
  const side = v3(-dir.z, 0, dir.x).normalize();
  if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
  const ids: [number, number][] = [];
  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    const p = root.clone().add(v3(0, height * t * (1 - bend * 0.35 * t * t), 0)).addScaledVector(dir, bend * height * t * t);
    const w = width * (1 - t * 0.85) * (s === segs ? 0 : 1);
    const nrm = v3(0, 1, 0);
    const c = colorFn(t);
    const sw = Math.pow(t, 1.5) * swayScale;
    if (s === segs) {
      const i = acc.vert(p, nrm, c, sw, tint, 0.5, 1);
      ids.push([i, i]);
    } else {
      const a = acc.vert(p.clone().addScaledVector(side, -w / 2), nrm, c, sw, tint, 0, t);
      const b = acc.vert(p.clone().addScaledVector(side, w / 2), nrm, c, sw, tint, 1, t);
      ids.push([a, b]);
    }
  }
  if (uvs) acc.hasUv = true;
  for (let s = 0; s < segs; s++) {
    const [a, b] = ids[s];
    const [c, d] = ids[s + 1];
    acc.idx.push(a, b, c);
    if (c !== d) acc.idx.push(b, d, c);
  }
}
