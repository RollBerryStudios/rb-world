import * as THREE from 'three';
import { mulberry32 } from '../../core/math';
import { Kit, WOOD, lp, shade } from './b2_kit';
import { boneGeo, rgb, turnedGeo, tubeGeo, type RGB } from './goods';
import { panelDoor, put, ringPull, type PartEnv } from './furniture_parts';

/** Weitere Formen für Möbel und Einbauten (Version 3.2): Truhe, Teppichkante, Reliefs, Papier, Blumen, Scherben. */

const cache = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = cache.get(key);
  if (!g) cache.set(key, (g = make()));
  return g;
}

/** kleines Fass, Länge 0,3 */
export const KEG_PROFILE: [number, number][] = lp(0, 0, 0.12, 0, 0.145, 0.15, 0.12, 0.3, 0, 0.3);
/** offenes Fass mit Innenwand */
export const BARREL_OPEN: [number, number][] = lp(0, 0, 0.25, 0, 0.3, 0.45, 0.25, 0.9, 0.228, 0.9, 0.262, 0.5, 0, 0.5);
/** Stoffe über Einmachgläsern */
export const JAR_CLOTH: readonly string[] = ['#a8483c', '#d8cdb4', '#5a7a8a', '#7a8a4c', '#c09a4a'];

interface Buf { pos: number[]; col: number[]; idx: number[]; uv?: number[] }
function geoOf(b: Buf, normals?: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  if (b.col.length) g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
  if (b.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  g.setIndex(b.idx);
  if (normals) g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  else g.computeVertexNormals();
  return g;
}
const scaled = (c: RGB, f: number): RGB => [Math.min(1, c[0] * f), Math.min(1, c[1] * f), Math.min(1, c[2] * f)];

/** Blumenstrauß, wächst aus y = 0: Stiele, Blätter, Blüten mit einzelnen Blütenblättern (flach, doppelseitig) */
export function bouquetGeo(v: number): THREE.BufferGeometry {
  return cached(`bouquet${v}`, () => {
    const rnd = mulberry32(v * 37 + 5), b: Buf = { pos: [], col: [], idx: [] };
    const tri = (A: number[], B: number[], C: number[], c: RGB): void => { const n = b.pos.length / 3; b.pos.push(...A, ...B, ...C); for (let i = 0; i < 3; i++) b.col.push(...c); b.idx.push(n, n + 1, n + 2); };
    const heads = [['#e9e4da', '#d8b040'], ['#d9a8b0', '#c89040'], ['#7f8fc4', '#e0d08a'], ['#e0c060', '#8a5a2a']];
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4, q = Math.sqrt(i / 11) * 0.12, h = 0.24 - q * 0.6 + rnd() * 0.05;
      const P = [Math.cos(a) * q, h, Math.sin(a) * q];
      const G = rgb('#5c7a3c', 0.8 + rnd() * 0.4);
      tri([0.004, 0, 0], [-0.004, 0, 0], P, G);
      tri([0, 0, 0.004], [0, 0, -0.004], P, G);
      // Blatt am Stiel
      const L = [P[0] * 0.5, h * 0.45, P[2] * 0.5], d = [Math.cos(a + 1) * 0.07, 0.035, Math.sin(a + 1) * 0.07], w = [-d[2] * 0.22, 0, d[0] * 0.22];
      const M = [L[0] + d[0] * 0.5, L[1] + 0.03, L[2] + d[2] * 0.5], T = [L[0] + d[0], L[1] + d[1], L[2] + d[2]];
      tri(L, [M[0] + w[0], M[1], M[2] + w[2]], T, G);
      tri(L, T, [M[0] - w[0], M[1], M[2] - w[2]], scaled(G, 0.85));
      const [pc, cc] = heads[(i + v) % 4], R = 0.03 + rnd() * 0.01, n = 7;
      const nx = P[0] * 2.4, nz = P[2] * 2.4;
      for (let j = 0; j < n; j++) {
        const b0 = (j / n) * 6.283, b1 = b0 + 0.72 * (6.283 / n), bm = (b0 + b1) / 2;
        const at = (t: number, r: number, y: number): number[] => { const x = Math.cos(t) * r, z = Math.sin(t) * r; return [P[0] + x, P[1] + y - x * nx * 0.8 - z * nz * 0.8, P[2] + z]; };
        const c = rgb(pc, 0.88 + (j % 3) * 0.07);
        tri(at(bm, 0.006, 0), at(b1, R * 0.75, 0.007), at(bm, R, 0.002), c);
        tri(at(bm, 0.006, 0), at(bm, R, 0.002), at(b0, R * 0.75, 0.007), c);
        tri(at(b0, 0.009, 0.006), at(b0 + 6.283 / n, 0.009, 0.006), [P[0], P[1] + 0.011, P[2]], rgb(cc));
      }
    }
    return geoOf(b);
  });
}

/** Teppichfläche mit leichter Welle (UV 0…1), Oberseite y ≈ 0,008 */
export function rugSheet(w: number, l: number): THREE.BufferGeometry {
  return cached(`rug${w.toFixed(2)}|${l.toFixed(2)}`, () => {
    const nx = 14, nz = Math.max(10, Math.round(l * 9)), b: Buf = { pos: [], col: [], idx: [], uv: [] };
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const u = i / nx, v = j / nz, e = Math.min(u, 1 - u, v, 1 - v);
      const y = 0.009 + (e > 0 ? 0.0035 * Math.sin(v * l * 5 + u * 2) * Math.sin(u * 7) : -0.006) + 0.004 * Math.exp(-(((u - 0.9) / 0.1) ** 2) - (((v - 0.9) / 0.06) ** 2));
      b.pos.push((u - 0.5) * w * (1 + 0.004 * Math.sin(v * 21)), y, (v - 0.5) * l);
      b.uv!.push(u, 1 - v);
      if (i < nx && j < nz) { const p = j * (nx + 1) + i; b.idx.push(p, p + nx + 1, p + 1, p + 1, p + nx + 1, p + nx + 2); }
    }
    return geoOf(b);
  });
}

/** Fransenreihe der Breite w entlang X, zeigt nach +Z (Länge 0,07) */
export function fringeGeo(w: number): THREE.BufferGeometry {
  return cached(`fringe${w.toFixed(2)}`, () => {
    const n = Math.round(w / 0.022), b: Buf = { pos: [], col: [], idx: [] }, rnd = mulberry32(n), nor: number[] = [];
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + ((i + 0.5) * w) / n, lean = (rnd() - 0.5) * 0.02, L = 0.058 + rnd() * 0.016, c = rgb('#d6c7a2', 0.8 + rnd() * 0.3), s = b.pos.length / 3;
      b.pos.push(x - 0.006, 0.009, 0, x + 0.006, 0.009, 0, x + lean * 0.4 - 0.005, 0.007, L * 0.5, x + lean * 0.4 + 0.005, 0.007, L * 0.5, x + lean - 0.007, 0.004, L, x + lean + 0.007, 0.004, L);
      for (let q = 0; q < 6; q++) { b.col.push(...scaled(c, q === 2 || q === 3 ? 0.75 : 1)); nor.push(0, 1, 0); }
      b.idx.push(s, s + 2, s + 1, s + 1, s + 2, s + 3, s + 2, s + 4, s + 3, s + 3, s + 4, s + 5);
    }
    return geoOf(b, nor);
  });
}

function flat(key: string, depth: number, bevel: number, draw: (s: THREE.Shape) => void, place?: (g: THREE.BufferGeometry) => void): THREE.BufferGeometry {
  return cached(key, () => {
    const s = new THREE.Shape();
    draw(s);
    const g = new THREE.ExtrudeGeometry(s, { depth: depth - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 8 });
    g.translate(0, 0, bevel - depth / 2);
    place?.(g);
    return g;
  });
}

/** Schild unter einem Geweih (0,34 × 0,46), Vorderseite +Z */
export function trophyShield(): THREE.BufferGeometry {
  return flat('trophy', 0.03, 0.007, (s) => {
    s.moveTo(0, -0.25);
    s.bezierCurveTo(0.09, -0.2, 0.17, -0.12, 0.165, 0.02);
    s.bezierCurveTo(0.16, 0.08, 0.19, 0.12, 0.17, 0.17);
    s.bezierCurveTo(0.1, 0.15, 0.06, 0.17, 0, 0.22);
    s.bezierCurveTo(-0.06, 0.17, -0.1, 0.15, -0.17, 0.17);
    s.bezierCurveTo(-0.19, 0.12, -0.16, 0.08, -0.165, 0.02);
    s.bezierCurveTo(-0.17, -0.12, -0.09, -0.2, 0, -0.25);
  });
}

/** Relief eines Spitzbogens (0,44 × 0,36) mit Kleeblatt, Vorderseite +Z, Unterkante y = 0 */
export function lancetRelief(): THREE.BufferGeometry {
  return cached('lancetRelief', () => {
    const arch = (w: number, h: number, y0: number, T: THREE.Shape | THREE.Path): void => {
      T.moveTo(-w / 2, y0);
      T.lineTo(w / 2, y0);
      T.lineTo(w / 2, y0 + h * 0.5);
      T.quadraticCurveTo(w / 2, y0 + h * 0.86, 0, y0 + h);
      T.quadraticCurveTo(-w / 2, y0 + h * 0.86, -w / 2, y0 + h * 0.5);
      T.closePath();
    };
    const s = new THREE.Shape();
    arch(0.44, 0.38, 0, s);
    const hole = new THREE.Path();
    arch(0.33, 0.3, 0.035, hole);
    s.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.01, bevelOffset: -0.008, bevelSegments: 2, curveSegments: 7 });
    const c = new THREE.Shape();
    c.moveTo(-0.018, 0.075); c.lineTo(0.018, 0.075); c.lineTo(0.018, 0.17); c.lineTo(0.07, 0.17); c.lineTo(0.07, 0.205); c.lineTo(0.018, 0.205); c.lineTo(0.018, 0.27); c.lineTo(-0.018, 0.27); c.lineTo(-0.018, 0.205); c.lineTo(-0.07, 0.205); c.lineTo(-0.07, 0.17); c.lineTo(-0.018, 0.17);
    c.closePath();
    const x = new THREE.ExtrudeGeometry(c, { depth: 0.004, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.007, bevelOffset: -0.005, bevelSegments: 1 });
    const pos = [...g.getAttribute('position').array, ...x.getAttribute('position').array], nor = [...g.getAttribute('normal').array, ...x.getAttribute('normal').array];
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    return out;
  });
}

/** Liegende Ritterfigur im Hochrelief (Länge 1,75), Kopf −Z, liegt auf y = 0 */
export function effigyGeo(): THREE.BufferGeometry {
  return cached('effigy', () => {
    const nx = 44, nz = 96, W = 0.64, L = 1.78, b: Buf = { pos: [], col: [], idx: [] };
    const g2 = (x: number, z: number, sx: number, sz: number): number => Math.max(0, 1 - (x / sx) ** 2 - (z / sz) ** 2);
    const H = (x: number, z: number): number => {
      // z: 0 = Scheitel, 1.7 = Zehen
      const ax = Math.abs(x);
      let h = 0;
      const up = (v: number): void => { if (v > h) h = v; };
      up(0.075 * Math.sqrt(g2(x, z - 0.15, 0.24, 0.19)) + 0.0); // Kissen
      up(0.075 + 0.105 * Math.sqrt(g2(x, z - 0.15, 0.088, 0.125))); // Kopf
      if (g2(x, z - 0.15, 0.088, 0.125) <= 0 && h === 0.075) h = 0.075 * Math.sqrt(g2(x, z - 0.15, 0.24, 0.19));
      up(0.15 * Math.sqrt(g2(x, z - 0.56, 0.2, 0.32))); // Brust
      up(0.135 * Math.sqrt(g2(x, z - 0.88, 0.17, 0.32))); // Rock
      up(0.105 * Math.sqrt(g2(ax - 0.215, z - 0.52, 0.062, 0.27))); // Oberarme
      const t = (z - 0.62) / 0.18; // Unterarme laufen zur Mitte
      if (t > -0.3 && t < 1.1) up(0.165 * Math.sqrt(Math.max(0, 1 - ((ax - (0.19 - 0.16 * Math.min(1, Math.max(0, t)))) / 0.06) ** 2)) * (1 - 0.25 * Math.abs(t - 0.5)));
      up(0.19 * Math.sqrt(g2(x, z - 0.74, 0.055, 0.1))); // gefaltete Hände
      up(0.11 * Math.sqrt(g2(ax - 0.085, z - 1.22, 0.075, 0.42))); // Beine
      up(0.15 * Math.sqrt(g2(ax - 0.09, z - 1.63, 0.05, 0.09))); // Füße
      // Schwert auf dem Leib
      if (z > 0.72 && z < 1.5 && ax < 0.017) up(0.165 - 0.02 * (z - 0.72) - ax * 0.5);
      if (Math.abs(z - 0.83) < 0.014 && ax < 0.11) up(0.165);
      // Gesicht: Nase, Augenhöhlen, Helmrand
      if (h > 0.11 && z < 0.28) {
        h += 0.02 * Math.exp(-((x / 0.012) ** 2) - (((z - 0.165) / 0.022) ** 2)) - 0.012 * Math.exp(-(((ax - 0.032) / 0.014) ** 2) - (((z - 0.14) / 0.012) ** 2));
        h -= 0.006 * Math.exp(-((x / 0.026) ** 2) - (((z - 0.2) / 0.006) ** 2));
        h += 0.008 * Math.exp(-(((Math.hypot(x / 0.88, (z - 0.15) / 1.2) - 0.066) / 0.006) ** 2));
      }
      // Rockfalten
      if (z > 0.8 && z < 1.15 && h > 0.05) h += 0.006 * Math.sin(x * 90);
      return h;
    };
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = (i / nx - 0.5) * W, z = (j / nz) * L - 0.03, h = H(x, z);
      b.pos.push(x, h - (h < 0.002 ? 0.004 : 0), z - 0.87);
      if (i < nx && j < nz) { const p = j * (nx + 1) + i; b.idx.push(p, p + nx + 1, p + 1, p + 1, p + nx + 1, p + nx + 2); }
    }
    return geoOf(b);
  });
}
export function effigy(k: Kit, S: THREE.Material, color: string): void {
  k.geo(effigyGeo(), S, 0, 0, 0, 1, 1, 1, { color, uvScale: 1.3 });
}

/** gewölbte Tonscherbe */
export function shardGeo(v: number): THREE.BufferGeometry {
  return cached(`shard${v}`, () => {
    const rnd = mulberry32(v * 13 + 3), n = 6, b: Buf = { pos: [0, 0.012, 0], col: [], idx: [] };
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, r = 0.035 + rnd() * 0.035; b.pos.push(Math.cos(a) * r, 0.012 - (Math.cos(a) * r) ** 2 * 4, Math.sin(a) * r); }
    b.pos.push(...b.pos.slice(0, (n + 1) * 3).map((q, i) => (i % 3 === 1 ? q - 0.009 : q)));
    for (let i = 0; i < n; i++) {
      const p = 1 + i, q = 1 + ((i + 1) % n), m = n + 1;
      b.idx.push(0, q, p, m, m + p, m + q, p, q, m + q, p, m + q, m + p);
    }
    const g = geoOf(b).toNonIndexed();
    g.computeVertexNormals();
    return g;
  });
}

/** Schriftblatt 0,21 × 0,3 mit gewelltem Rand (UV 0…1), liegt bei y ≈ 0 */
export function curledSheet(): THREE.BufferGeometry {
  return cached('sheet', () => {
    const nx = 6, nz = 8, b: Buf = { pos: [], col: [], idx: [], uv: [] };
    for (let side = 0; side < 2; side++) {
      const s0 = b.pos.length / 3;
      for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
        const u = i / nx, v = j / nz, c = Math.max(0, u + v - 1.6);
        b.pos.push((u - 0.5) * 0.21, 0.002 + c * c * 0.16 + 0.004 * Math.max(0, 0.18 - v) - side * 0.0008, (v - 0.5) * 0.3);
        b.uv!.push(u, 1 - v);
        if (i < nx && j < nz) { const p = s0 + j * (nx + 1) + i, w = nx + 1; if (side) b.idx.push(p, p + 1, p + w, p + 1, p + w + 1, p + w); else b.idx.push(p, p + w, p + 1, p + 1, p + w, p + w + 1); }
      }
    }
    return geoOf(b);
  });
}

/** Herabfallender Ärmel einer Gewandstatue: offener Trichter, hängt vom Ursprung nach unten */
export function sleeveGeo(): THREE.BufferGeometry {
  return cached('sleeve', () => {
    const b: Buf = { pos: [], col: [], idx: [] }, nu = 18, nv = 8;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const v = j / nv, a = (i / nu) * 6.283, f = 1 + 0.12 * Math.sin(a * 4) * v;
      b.pos.push((0.055 + 0.018 * v) * Math.sin(a) * f + 0.01 * v, 0.03 - v * (0.16 + 0.12 * (0.5 - 0.5 * Math.cos(a))), (0.05 + 0.055 * v) * Math.cos(a) * f - 0.05 * v);
      if (i < nu && j < nv) { const p = j * (nu + 1) + i, w = nu + 1; b.idx.push(p, p + w, p + 1, p + 1, p + w, p + w + 1); }
    }
    return geoOf(b);
  });
}

// ───────────────────────────── Truhe ─────────────────────────────

/** Halbrunder Truhendeckel aus sechs Brettern: Länge w (X), Tiefe d, Wölbung h; Unterkante y = 0, mittig */
function domeGeo(w: number, d: number, h: number, planks: number): THREE.BufferGeometry {
  return cached(`dome${w.toFixed(3)}|${d.toFixed(3)}|${h.toFixed(3)}|${planks}`, () => {
    const b: Buf = { pos: [], col: [], idx: [] }, nor: number[] = [];
    const P = (a: number, f = 1): [number, number] => [Math.cos(a) * (d / 2) * f, Math.sin(a) * h * f];
    const quad = (A: number[], B: number[], C: number[], D: number[], nA: number[], nB: number[]): void => { const s = b.pos.length / 3; b.pos.push(...A, ...B, ...C, ...D); nor.push(...nA, ...nA, ...nB, ...nB); b.idx.push(s, s + 1, s + 2, s, s + 2, s + 3); };
    for (let i = 0; i < planks; i++) {
      const a0 = (i / planks) * Math.PI, a1 = ((i + 1) / planks) * Math.PI, g = 0.012;
      const cuts = [a0, a0 + g, (a0 + a1) / 2, a1 - g, a1], fs = [0.965, 1, 1.012, 1, 0.965];
      if (planks === 1) { cuts.length = 0; fs.length = 0; for (let q = 0; q <= 12; q++) { cuts.push((q / 12) * Math.PI); fs.push(1); } }
      for (let q = 0; q < cuts.length - 1; q++) {
        const [z0, y0] = P(cuts[q], fs[q]), [z1, y1] = P(cuts[q + 1], fs[q + 1]);
        const n = (a: number): number[] => { const y = Math.sin(a) / h, z = Math.cos(a) / (d / 2), l = Math.hypot(y, z); return [0, y / l, z / l]; };
        const mid = planks === 1 ? null : (a0 + a1) / 2;
        quad([-w / 2, y0, z0], [w / 2, y0, z0], [w / 2, y1, z1], [-w / 2, y1, z1], n(mid === null ? cuts[q] : cuts[q] * 0.5 + mid * 0.5), n(mid === null ? cuts[q + 1] : cuts[q + 1] * 0.5 + mid * 0.5));
      }
    }
    // Stirnseiten
    const n = 14;
    for (const s of [-1, 1]) for (let q = 0; q < n; q++) {
      const [z0, y0] = P((q / n) * Math.PI, 0.995), [z1, y1] = P(((q + 1) / n) * Math.PI, 0.995), t = b.pos.length / 3;
      b.pos.push((s * w) / 2, 0, 0, (s * w) / 2, y0, z0, (s * w) / 2, y1, z1);
      nor.push(s, 0, 0, s, 0, 0, s, 0, 0);
      if (s > 0) b.idx.push(t, t + 2, t + 1); else b.idx.push(t, t + 1, t + 2);
    }
    return geoOf(b, nor);
  });
}

export interface ChestLook { metal?: string; iron?: boolean; lock?: string; interior?: boolean }

/** Truhenkorpus: Bretter in Nut, Eckbeschläge mit Nieten, Tragegriffe, Schlossblech; Maße w × h × d, Unterkante y = 0 */
export function chestBody(k: Kit, e: PartEnv, w: number, h: number, d: number, color: string, o: ChestLook = {}): void {
  const W = e.W, M = e.b2.metal, metal = o.metal ?? '#45443f', fk = k.withDetail('fine');
  k.boxB(W, w - 0.05, h - 0.02, d - 0.05, 0, 0.015, 0, { color: shade(color, 0.55), sharp: true });
  const n = 3, bh = (h - 0.05) / n;
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
    const y = 0.045 + i * bh;
    k.boxB(W, w - 0.03, bh - 0.006, 0.028, 0, y, s * (d / 2 - 0.016), { color: shade(color, 0.92 + ((i * 2 + s + 1) % 3) * 0.08) });
    k.boxB(W, 0.028, bh - 0.006, d - 0.06, s * (w / 2 - 0.016), y, 0, { color: shade(color, 0.88 + ((i + s + 2) % 3) * 0.08) });
  }
  k.boxB(W, w + 0.02, 0.05, d + 0.02, 0, 0, 0, { color: shade(color, 0.72) });
  if (o.interior) k.boxB(e.b2.soot, w - 0.09, 0.004, d - 0.09, 0, h - 0.003, 0, { cast: false });
  for (const sx of [-1, 1]) {
    // Winkelbeschläge an den Ecken, Bänder über die Front
    for (const sz of [-1, 1]) {
      k.boxB(M, 0.06, h - 0.05, 0.008, sx * (w / 2 - 0.028), 0.05, sz * (d / 2 + 0.001), { color: metal });
      k.boxB(M, 0.008, h - 0.05, 0.06, sx * (w / 2 + 0.001), 0.05, sz * (d / 2 - 0.028), { color: metal });
      for (const y of [0.09, h * 0.5, h - 0.05]) fk.sphere(M, 0.008, 0.008, 0.005, sx * (w / 2 - 0.03), y, sz * (d / 2 + 0.007), { color: shade(metal, 1.5), w: 6, h: 4 });
    }
    k.boxB(M, 0.05, h - 0.05, 0.008, sx * (w / 2 - 0.2), 0.05, d / 2 + 0.001, { color: metal });
    for (const y of [0.09, h * 0.45, h - 0.05]) fk.sphere(M, 0.008, 0.008, 0.005, sx * (w / 2 - 0.2), y, d / 2 + 0.007, { color: shade(metal, 1.5), w: 6, h: 4 });
    // Griff: Bügel an zwei Ösen
    put(k, tubeGeo([[0, 0.02, -0.07], [0.016, -0.02, -0.075], [0.028, -0.055, -0.04], [0.028, -0.06, 0], [0.028, -0.055, 0.04], [0.016, -0.02, 0.075], [0, 0.02, 0.07]], 0.0075, 6, metal), M, sx * (w / 2 + 0.006), h * 0.62, 0, { ry: sx > 0 ? 0 : Math.PI });
  }
  if (o.iron) for (const y of [0.075, h - 0.085]) for (const s of [-1, 1]) k.boxB(M, w - 0.02, 0.045, 0.01, 0, y, s * (d / 2 + 0.002), { color: metal });
  const lock = o.lock ?? '#b48d40';
  k.geo(lockPlate(), M, 0, h - 0.13, d / 2 + 0.006, 1, 1, 1, { color: lock });
  k.boxB(e.b2.unlit, 0.012, 0.032, 0.004, 0, h - 0.145, d / 2 + 0.013, { color: '#140c06' });
  k.cyl(e.b2.unlit, 0.011, 0.004, 0, h - 0.112, d / 2 + 0.013, { rx: Math.PI / 2, seg: 10, color: '#140c06' });
}

/** Wappenförmiges Schlossblech 0,13 × 0,17 */
function lockPlate(): THREE.BufferGeometry {
  return flat('lockplate', 0.012, 0.003, (s) => {
    s.moveTo(0, -0.09);
    s.quadraticCurveTo(0.03, -0.06, 0.062, -0.045);
    s.lineTo(0.055, 0.03);
    s.quadraticCurveTo(0.075, 0.05, 0.06, 0.08);
    s.lineTo(-0.06, 0.08);
    s.quadraticCurveTo(-0.075, 0.05, -0.055, 0.03);
    s.lineTo(-0.062, -0.045);
    s.quadraticCurveTo(-0.03, -0.06, 0, -0.09);
  });
}

/** Gewölbter Truhendeckel, Unterkante y = 0, mittig über dem Korpus */
export function chestLid(k: Kit, e: PartEnv, w: number, d: number, color: string, o: ChestLook = {}): void {
  const W = e.W, M = e.b2.metal, metal = o.metal ?? '#45443f', fk = k.withDetail('fine'), dome = 0.15;
  k.boxB(W, w + 0.01, 0.055, d + 0.01, 0, 0, 0, { color: shade(color, 0.86) });
  k.geo(domeGeo(w - 0.01, d, dome, 6), W, 0, 0.055, 0, 1, 1, 1, { color });
  const bands = o.iron ? [-(w / 2 - 0.2), 0, w / 2 - 0.2] : [-(w / 2 - 0.2), w / 2 - 0.2];
  for (const x of [...bands, -(w / 2 - 0.02), w / 2 - 0.02]) {
    k.geo(domeGeo(0.05, d + 0.022, dome + 0.011, 1), M, x, 0.055, 0, 1, 1, 1, { color: metal });
    k.boxB(M, 0.05, 0.055, 0.008, x, 0, d / 2 + 0.008, { color: metal });
    for (let i = 1; i < 6; i++) { const a = (i / 6) * Math.PI; fk.sphere(M, 0.008, 0.006, 0.008, x, 0.055 + Math.sin(a) * (dome + 0.013), Math.cos(a) * (d / 2 + 0.013), { color: shade(metal, 1.5), w: 6, h: 4 }); }
  }
  // Überwurf
  k.boxB(M, 0.05, 0.1, 0.012, 0, -0.055, d / 2 + 0.014, { color: o.lock ?? '#b48d40' });
  k.cyl(M, 0.02, 0.01, 0, 0.03, d / 2 + 0.018, { rx: Math.PI / 2, seg: 12, color: shade(o.lock ?? '#b48d40', 1.15) });
}

// ───────────────────────────── Tür- und Fensterteile ─────────────────────────────

/** Fensterflügel oder Schranktür mit Bleiverglasung wäre hier zu teuer: Rahmen mit Sprossen genügt (Innenansicht) */
export function drawerFront(k: Kit, e: PartEnv, w: number, h: number, x: number, y: number, z: number, color: string): void {
  panelDoor(k, e.W, w, h, x, y, z, color);
  ringPull(k, e.b2, 0.022, x, y + h * 0.55, z + 0.016, '#a8884a');
}

/** Knochenhaufen aus n Röhrenknochen */
export function boneHeap(k: Kit, e: PartEnv, x: number, y: number, z: number, n: number, r: number, rnd: () => number): void {
  for (let i = 0; i < n; i++) {
    const a = rnd() * 6.28, q = Math.sqrt(rnd()) * r;
    put(k, boneGeo(0.22 + (i % 3) * 0.06, i % 3), e.VC, x + Math.cos(a) * q, y + (1 - q / r) * 0.08, z + Math.sin(a) * q, { ry: rnd() * 6, rz: (rnd() - 0.5) * 0.4 });
  }
}

/** Speichenrad (Radius 1, Achse Z): Felge mit Profil, gedrechselte Speichen, Nabe */
export function spokedWheel(k: Kit, W: THREE.Material, r: number, spokes: number, color: string): void {
  put(k, turnedGeo([[r * 0.9, -0.022], [r * 0.985, -0.022], [r * 0.985, -0.022], [r, -0.012], [r * 0.985, 0], [r, 0.012], [r * 0.985, 0.022], [r * 0.985, 0.022], [r * 0.9, 0.022], [r * 0.9, 0.022], [r * 0.9, -0.022]], 32, color), W, 0, 0, 0, { rx: Math.PI / 2 });
  put(k, turnedGeo([[0, -0.07], [0.022, -0.07], [0.03, -0.05], [0.042, -0.03], [0.045, 0.03], [0.03, 0.05], [0.022, 0.07], [0, 0.07]], 14, WOOD.dark), W, 0, 0, 0, { rx: Math.PI / 2 });
  const L = r * 0.9 - 0.035, g = turnedGeo([[0.012, 0], [0.012, L * 0.12], [0.017, L * 0.2], [0.009, L * 0.3], [0.015, L * 0.55], [0.009, L * 0.82], [0.014, L * 0.9], [0.01, L]], 8, shade(color, 1.05));
  for (let i = 0; i < spokes; i++) { const a = (i / spokes) * 6.283; put(k, g, W, -Math.sin(a) * 0.035, Math.cos(a) * 0.035, 0, { rz: a }); }
}
