import { hash01 } from '../texgen';
import { mix, type Acc, type V3 } from './mesh';
import type { LocalMats } from './mats';
import { Patch } from './near';

/** Blumen und Kletterpflanzen am Haus: einzelne Blüten und Blätter aus wenigen Dreiecken, Farbe je Eckpunkt */

const rgbOf = (hex: string): V3 => {
  // sRGB → linear wie THREE.Color (Farbfaktoren wirken auf weißes Grundmaterial)
  const f = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return [f(1), f(3), f(5)];
};
const mul = (c: V3, f: number): V3 => [c[0] * f, c[1] * f, c[2] * f];
const norm = (v: V3): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const Z2: [number, number][] = [[0, 0], [0, 0], [0, 0]];

/** Blatt: Stiel bei p, Spitze in Richtung d, Fläche zeigt nach n; längs geknickt, Mittelrippe dunkler */
export function leaf(pa: Patch, p: V3, d: V3, n: V3, len: number, wid: number, col: V3): void {
  const s = norm(cross(d, n));
  const at = (t: number, w: number, h: number): V3 => [p[0] + d[0] * len * t + s[0] * wid * w + n[0] * h, p[1] + d[1] * len * t + s[1] * wid * w + n[1] * h, p[2] + d[2] * len * t + s[2] * wid * w + n[2] * h];
  const tip = at(1, 0, -len * 0.12), base = at(0, 0, 0), mid = at(0.45, 0, -wid * 0.18);
  const dk = mul(col, 0.72);
  for (const sg of [-1, 1]) {
    const e = at(0.34, sg, wid * 0.1);
    const nn = norm([n[0] - s[0] * sg * 0.35, n[1] - s[1] * sg * 0.35, n[2] - s[2] * sg * 0.35]);
    pa.tri([base, e, mid], [nn, nn, nn], Z2, [dk, col, dk]);
    pa.tri([mid, e, tip], [nn, nn, nn], Z2, [dk, col, mul(col, 1.1)]);
  }
}

/** Blüte: fünf Blütenblätter, gelbe Mitte */
export function blossom(pa: Patch, p: V3, n: V3, r: number, col: V3, rot: number): void {
  const a: V3 = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u = norm(cross(a, n)), v = cross(n, u);
  const at = (th: number, q: number, h: number): V3 => {
    const c = Math.cos(th) * q, s = Math.sin(th) * q;
    return [p[0] + u[0] * c + v[0] * s + n[0] * h, p[1] + u[1] * c + v[1] * s + n[1] * h, p[2] + u[2] * c + v[2] * s + n[2] * h];
  };
  const eye: V3 = [0.85, 0.6, 0.12];
  for (let k = 0; k < 5; k++) {
    const th = rot + (k / 5) * Math.PI * 2;
    const nn = norm([n[0] + (at(th, 1, 0)[0] - p[0]) * 0.3, n[1] + (at(th, 1, 0)[1] - p[1]) * 0.3, n[2] + (at(th, 1, 0)[2] - p[2]) * 0.3]);
    const c = at(0, 0, 0), l = at(th - 0.5, r * 0.8, r * 0.2), t = at(th, r, r * 0.12), q = at(th + 0.5, r * 0.8, r * 0.2);
    pa.tri([c, l, t], [nn, nn, nn], Z2, [mul(col, 0.6), col, mul(col, 1.08)]);
    pa.tri([c, t, q], [nn, nn, nn], Z2, [mul(col, 0.6), mul(col, 1.08), col]);
  }
  pa.tri([at(rot, r * 0.26, r * 0.1), at(rot + 2.1, r * 0.26, r * 0.1), at(rot + 4.2, r * 0.26, r * 0.1)], [n, n, n], Z2, [eye, eye, eye]);
}

/** Bepflanzung eines Blumenkastens (Fassadenrahmen; Kastenoberkante y, Mitte z) */
export function boxPlants(acc: Acc, lm: LocalMats, cx: number, y: number, z: number, w: number, colors: [string, string], rnd: () => number): void {
  const pa = new Patch();
  const c1 = rgbOf(colors[0]), c2 = rgbOf(colors[1]);
  const n = Math.max(3, Math.round(w / 0.12));
  for (let i = 0; i < n; i++) {
    const x = cx - w / 2 + 0.06 + (i / (n - 1)) * (w - 0.12);
    const g = rgbOf(mix('#3d6a2c', '#6d9a44', rnd()));
    // Laub: aufrecht im Kasten, vorn überhängend
    for (let k = 0; k < 7; k++) {
      const a = rnd() * Math.PI * 2, up = 0.35 + rnd() * 0.7;
      const d = norm([Math.cos(a) * 0.8, up, Math.sin(a) * 0.8]);
      const nn = norm([Math.cos(a) * -0.3, 0.55, 0.75 + Math.sin(a) * 0.2]);
      leaf(pa, [x + (rnd() - 0.5) * 0.06, y - 0.015, z + (rnd() - 0.5) * 0.08], d, nn, 0.09 + rnd() * 0.05, 0.034, mul(g, 0.75 + rnd() * 0.5));
    }
    for (let k = 0; k < 3; k++) {
      const d = norm([(rnd() - 0.5) * 0.7, -1, 0.35]);
      leaf(pa, [x + (rnd() - 0.5) * 0.1, y - rnd() * 0.09, z + 0.115], d, [0, 0.3, 0.95], 0.08 + rnd() * 0.05, 0.034, mul(g, 0.7 + rnd() * 0.45));
    }
    // Blütenbüschel
    const col = rnd() < 0.55 ? c1 : c2;
    const top = y + 0.1 + rnd() * 0.05;
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + rnd(), q = k ? 0.042 : 0;
      const nn = norm([Math.cos(a) * q * 12, 0.75, 0.7 + Math.sin(a) * q * 8]);
      blossom(pa, [x + Math.cos(a) * q, top + (k ? -0.012 : 0.012) + rnd() * 0.012, z + 0.02 + Math.sin(a) * q], nn, 0.034 + rnd() * 0.008, mul(col, 0.82 + rnd() * 0.36), rnd() * 6);
    }
    if (i % 3 === 1) blossom(pa, [x, y - 0.05 - rnd() * 0.05, z + 0.15], [0, 0.35, 0.94], 0.034, mul(rnd() < 0.5 ? c1 : c2, 0.95), rnd() * 6);
  }
  pa.flush(acc, lm.plain, { color: '#ffffff', detail: 'fine' });
}

export interface IvySpec {
  /** Wurzelpunkt und Wuchsgrenzen im Fassadenrahmen */
  x: number;
  y0: number;
  y1: number;
  x0: number;
  x1: number;
  /** Breite der Krone (m) */
  spread: number;
  seed: number;
  /** frei bleibende Rechtecke (Fenster, Türen) */
  avoid: { x0: number; x1: number; y0: number; y1: number }[];
  /** Abstand der Blätter von der Wand je Höhe */
  z?: (y: number) => number;
  /** Krümmung (Turm) */
  map?: (x: number, y: number, z: number) => V3;
}

/** Efeu: Triebe wachsen vom Fuß aufwärts und fächern auf, Fenster und Türen bleiben frei */
export function ivy(acc: Acc, lm: LocalMats, q: IvySpec): void {
  const pa = new Patch();
  let c = 0;
  const rnd = () => hash01(++c, q.seed, 4711);
  const map = q.map ?? ((x: number, y: number, z: number): V3 => [x, y, z]);
  const zAt = q.z ?? (() => 0.08);
  const free = (x: number, y: number, m: number) => x > q.x0 + m && x < q.x1 - m && !q.avoid.some((a) => x > a.x0 - m && x < a.x1 + m && y > a.y0 - m && y < a.y1 + m);
  const H = q.y1 - q.y0;
  const stems = Math.max(4, Math.round(q.spread * 5));
  for (let i = 0; i < stems; i++) {
    let x = q.x + (rnd() - 0.5) * 0.3, y = q.y0;
    // Zielrichtung: Fächer über die Breite; äußere Triebe bleiben niedriger
    const lat = (i + 0.5) / stems - 0.5;
    const goal = q.y0 + H * (1 - 1.1 * Math.abs(lat)) * (0.7 + 0.3 * rnd());
    let ang = Math.PI / 2 - lat * 1.5;
    while (y < goal) {
      const step = 0.13;
      ang += (rnd() - 0.5) * 0.55 + (Math.PI / 2 - ang) * 0.07;
      let nx = x + Math.cos(ang) * step, ny = y + Math.max(0.03, Math.sin(ang) * step);
      if (!free(nx, ny, 0.07)) {
        // am Hindernis entlang ausweichen
        const side = nx > q.x ? 1 : -1;
        nx = x + side * step;
        ny = y + 0.02;
        if (!free(nx, ny, 0.07)) break;
      }
      const z = zAt((y + ny) / 2);
      if (i % 2 === 0) acc.beam(lm.plain, map(x, y, z - 0.02), map(nx, ny, z - 0.02), 0.022, 0.018, { color: '#5b4632', detail: 'fine', cast: false });
      const t = (ny - q.y0) / H;
      const m = 5 + (rnd() < 0.5 ? 1 : 0);
      for (let k = 0; k < m; k++) {
        const lx = nx + (rnd() - 0.5) * 0.3, ly = ny + (rnd() - 0.5) * 0.24;
        if (!free(lx, ly, 0.05) || ly > q.y1) continue;
        const a = -Math.PI / 2 + (rnd() - 0.5) * 1.9;
        const lz = z + rnd() * 0.07;
        const p = map(lx, ly, lz), p1 = map(lx, ly, lz + 1);
        const out: V3 = [p1[0] - p[0], p1[1] - p[1], p1[2] - p[2]];
        const rx: V3 = norm([out[2], 0, -out[0]]);
        const d = norm([rx[0] * Math.cos(a) + out[0] * 0.25, Math.sin(a), rx[2] * Math.cos(a) + out[2] * 0.25]);
        const tl = (rnd() - 0.5) * 0.7;
        const nn = norm([out[0] + rx[0] * tl, 0.3 + (rnd() - 0.5) * 0.3, out[2] + rx[2] * tl]);
        const young = rnd() < 0.12 + 0.35 * t;
        const g = rgbOf(young ? mix('#6f9440', '#8fae52', rnd()) : mix('#2f5226', '#4c7434', rnd()));
        const sz = (0.085 + rnd() * 0.055) * (1 - 0.3 * t);
        leaf(pa, p, d, nn, sz, sz * 0.48, mul(g, 0.75 + rnd() * 0.45));
      }
      x = nx;
      y = ny;
    }
  }
  pa.flush(acc, lm.plain, { color: '#ffffff' });
}
