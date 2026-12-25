import * as THREE from 'three';
import { sharedNoise } from '../../core/noise';
import { Kit, GEO, WOOD, shade, type B2Mats } from './b2_kit';
import { bouquetGeo } from './furniture_extras';
import { put } from './furniture_parts';
import { drapeGeo, pot, tubeGeo, turnedGeo } from './goods';

/**
 * Oberflächen der Raumhülle (Version 3.2): Putz, Mauerwerk und Dielen als feine Netze mit eingebackener Verschattung
 * (Ecken, Bodennähe, unter Möbeln) statt glatter Kästen, dazu gerahmte Fenster mit fallenden Vorhängen.
 */

/** Netz über [u0,u1] × [v0,v1]; `f` liefert Ausbuchtung nach +Z, `tone` die Helligkeit */
function sheet(u0: number, u1: number, v0: number, v1: number, cell: number, color: string, f: (u: number, v: number) => number, tone: (u: number, v: number) => number): THREE.BufferGeometry {
  const nu = Math.max(2, Math.round((u1 - u0) / cell)), nv = Math.max(2, Math.round((v1 - v0) / cell));
  const c = new THREE.Color(color);
  const pos = new Float32Array((nu + 1) * (nv + 1) * 3), nor = new Float32Array(pos.length), col = new Float32Array(pos.length);
  const idx: number[] = [], e = 0.02;
  let q = 0;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++, q += 3) {
    const u = u0 + ((u1 - u0) * i) / nu, v = v0 + ((v1 - v0) * j) / nv;
    pos.set([u, v, f(u, v)], q);
    const dx = (f(u + e, v) - f(u - e, v)) / (2 * e), dy = (f(u, v + e) - f(u, v - e)) / (2 * e), l = Math.hypot(dx, dy, 1);
    nor.set([-dx / l, -dy / l, 1 / l], q);
    const t = tone(u, v);
    col.set([Math.min(1, c.r * t), Math.min(1, c.g * t), Math.min(1, c.b * t)], q);
    if (i < nu && j < nv) { const p = j * (nu + 1) + i, w = nu + 1; idx.push(p, p + 1, p + w + 1, p, p + w + 1, p + w); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/** Verschattung einer Wand: dunkler am Boden, unter der Decke und in den Raumecken (L = Wandlänge, H = Höhe) */
export function wallShade(L: number, H: number): (u: number, v: number) => number {
  return (u, v) => {
    const side = L / 2 - Math.abs(u);
    return (1 - 0.3 * Math.exp(-v / 0.28)) * (1 - 0.26 * Math.exp(-(H - v) / 0.3)) * (1 - 0.26 * Math.exp(-Math.max(0, side) / 0.3)) * (0.97 + 0.05 * sharedNoise.noise2(u * 0.7, v * 0.8));
  };
}

export interface Hole { u: number; w: number; y0: number; y1: number }

/** Wandabschnitte um Öffnungen herum: [u0,u1,y0,y1] */
export function wallSpans(L: number, H: number, ops: readonly Hole[]): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  let cur = -L / 2;
  const add = (a: number, b: number, c: number, d: number): void => { if (b - a > 0.01 && d - c > 0.01) out.push([a, b, c, d]); };
  for (const o of [...ops].sort((a, b) => a.u - b.u)) {
    add(cur, o.u - o.w / 2, 0, H);
    add(o.u - o.w / 2, o.u + o.w / 2, 0, o.y0);
    add(o.u - o.w / 2, o.u + o.w / 2, o.y1, H);
    cur = o.u + o.w / 2;
  }
  add(cur, L / 2, 0, H);
  return out;
}

/** Mauerfläche mit leichten Buckeln und Verschattung; liegt knapp vor der Wand */
export function masonrySheet(k: Kit, mat: THREE.Material, L: number, H: number, ops: readonly Hole[], color: string, bump: number, uvScale: number): void {
  const t = wallShade(L, H);
  for (const [a, b, c, d] of wallSpans(L, H, ops)) {
    const edge = (u: number, v: number): number => Math.min(1, Math.max(0, Math.min(u - a, b - u, d - v, v - c)) / 0.12);
    k.geo(sheet(a, b, c, d, 0.24, color, (u, v) => 0.004 + bump * edge(u, v) * (0.55 + 0.45 * sharedNoise.noise2(u * 2.3 + L, v * 2.3)), t), mat, 0, 0, 0, 1, 1, 1, { keepColors: true, uvScale, cast: false });
  }
}

/** Putzfeld zwischen Hölzern: leicht gewölbt, zu den Rändern hin zurückgesetzt und verschattet */
export function plasterField(k: Kit, mat: THREE.Material, u0: number, u1: number, y0: number, y1: number, color: string, wall: (u: number, v: number) => number): void {
  if (u1 - u0 < 0.06 || y1 - y0 < 0.06) return;
  const m = 0.02, a = u0 - m, b = u1 + m, c = y0 - m, d = y1 + m;
  const rim = (u: number, v: number): number => Math.max(0, Math.min(u - a, b - u, d - v, v - c));
  k.geo(
    sheet(a, b, c, d, 0.13, color, (u, v) => { const r = Math.min(1, rim(u, v) / 0.16); return 0.004 + 0.024 * r * (2 - r) + 0.005 * sharedNoise.noise2(u * 3.1, v * 3.1); }, (u, v) => (1 - 0.34 * Math.exp(-Math.max(0, rim(u, v) - m) / 0.05)) * wall(u, v)),
    mat, 0, 0, 0, 1, 1, 1, { keepColors: true, uvScale: 2.2, cast: false },
  );
}

export interface FloorShadow { x: number; z: number; r: number }

/** Bodenfläche mit Laufspuren, Randverschattung und weichen Schatten unter Möbeln; Oberseite y = 0,002 */
export function floorSheet(k: Kit, mat: THREE.Material, W: number, D: number, color: string, hole: { x: number; z: number; w: number; d: number } | undefined, shadows: readonly FloorShadow[], uvScale: number): void {
  const spans: [number, number, number, number][] = [];
  if (!hole) spans.push([-W / 2, W / 2, -D / 2, D / 2]);
  else {
    const x0 = hole.x - hole.w / 2, x1 = hole.x + hole.w / 2, z0 = hole.z - hole.d / 2, z1 = hole.z + hole.d / 2;
    for (const s of [[-W / 2, W / 2, -D / 2, z0], [-W / 2, W / 2, z1, D / 2], [-W / 2, x0, z0, z1], [x1, W / 2, z0, z1]] as [number, number, number, number][]) if (s[1] - s[0] > 0.02 && s[3] - s[2] > 0.02) spans.push(s);
  }
  const tone = (x: number, z: number): number => {
    let t = (1 - 0.34 * Math.exp(-(W / 2 - Math.abs(x)) / 0.3)) * (1 - 0.34 * Math.exp(-(D / 2 - Math.abs(z)) / 0.3));
    for (const s of shadows) { const q = ((x - s.x) ** 2 + (z - s.z) ** 2) / (s.r * s.r); if (q < 5) t *= 1 - 0.4 * Math.exp(-q * 1.3); }
    // ausgetreten: Raummitte heller, großflächige Flecken
    return t * (0.96 + 0.08 * Math.exp(-((x / (W * 0.3)) ** 2) - (z / (D * 0.45)) ** 2) + 0.06 * sharedNoise.noise2(x * 0.55 + 9, z * 0.55));
  };
  for (const [a, b, c, d] of spans) k.geo(sheet(a, b, -d, -c, 0.28, color, () => 0, (x, y) => tone(x, -y)), mat, 0, 0.002, 0, 1, 1, 1, { keepColors: true, uvScale, cast: false, rx: -Math.PI / 2 });
}

const POT_GLAZE = [['#a8623a', ''], ['#5a7a8a', '#d8d0bc'], ['#c8b890', '#7a4a34']] as const;

/** Holzfenster mit Rahmen, Flügelsprossen, Griff, Fensterbank, Sturzbrett, Vorhängen und Topfpflanze (Innenseite) */
export function dressedWindow(k: Kit, M: THREE.Material, W: THREE.Material, b2: B2Mats, u: number, w: number, y0: number, h: number, depth: number, curtain: string | null, plant: number): void {
  const cy = y0 + h / 2, z = -depth;
  for (const s of [-1, 1]) {
    k.box(M, w + 0.04, 0.085, 0.12, u, s > 0 ? y0 + h - 0.042 : y0 + 0.042, z, { uvScale: 1.2 });
    k.box(M, 0.085, h, 0.12, u + s * (w / 2 - 0.042), cy, z, { uvScale: 1.2 });
    // Flügelrahmen
    k.box(M, 0.045, h - 0.16, 0.05, u + s * 0.026, cy, z + 0.04, { uvScale: 1.2 });
    k.box(M, 0.04, h - 0.16, 0.045, u + s * (w / 2 - 0.105), cy, z + 0.04, { uvScale: 1.2 });
    for (const yy of [y0 + 0.105, y0 + h - 0.105]) k.box(M, w / 2 - 0.1, 0.045, 0.045, u + s * (w / 4 - 0.01), yy, z + 0.04, { uvScale: 1.2 });
    k.box(M, w / 2 - 0.12, 0.022, 0.03, u + s * (w / 4 - 0.01), y0 + h * 0.62, z + 0.035, { uvScale: 1.2 });
  }
  k.box(b2.metal, 0.014, 0.09, 0.014, u + 0.028, y0 + h * 0.45, z + 0.072, { color: '#45423e' });
  // Laibung aus Brettern, Fensterbank mit Konsolen
  for (const s of [-1, 1]) k.box(M, 0.03, h, depth, u + s * (w / 2 - 0.012), cy, z / 2 + 0.01, { uvScale: 1.2 });
  k.boxB(W, w + 0.3, 0.045, depth + 0.1, u, y0 - 0.03, z / 2 + 0.05, { color: WOOD.mid });
  for (const s of [-1, 1]) k.boxB(W, 0.05, 0.11, 0.05, u + s * (w / 2 - 0.02), y0 - 0.14, 0.07, { color: WOOD.dark });
  if (curtain) {
    const top = y0 + h + 0.13, zc = 0.15, H = h + 0.2, cw = w * 0.5 + 0.2;
    k.cyl(W, 0.016, w + 0.62, u, top, zc, { rz: Math.PI / 2, seg: 9, color: WOOD.dark });
    for (const s of [-1, 1]) {
      put(k, turnedGeo([[0.016, 0], [0.03, 0.008], [0.022, 0.02], [0.034, 0.045], [0.02, 0.068], [0, 0.075]], 10, WOOD.dark), W, u + s * (w / 2 + 0.31), top, zc, { rz: -s * (Math.PI / 2) });
      k.rod(b2.metal, u + s * (w / 2 + 0.22), top, zc, u + s * (w / 2 + 0.22), top, 0.05, 0.009, { seg: 6, color: '#45423e' });
      put(k, drapeGeo(cw, H, 4.5, 0.026, curtain, { tie: 0.58, side: s as -1 | 1, trim: shade(curtain, 0.62) }), b2.fabricVC, u + s * (w / 2 + 0.24 - cw / 2), top - 0.012, zc);
      for (let i = 0; i < 5; i++) k.withDetail('fine').part(GEO.torus(0.18, 4, 10), b2.metal, u + s * (w / 2 + 0.2 - (i * (cw - 0.06)) / 4), top - 0.004, zc, 0.024, 0.024, 0.024, { ry: Math.PI / 2, color: '#8a7444' });
    }
  }
  if (plant > 0) {
    const [g, band] = POT_GLAZE[Math.floor(plant * 97) % POT_GLAZE.length], px = u + (plant - 0.5) * 0.5;
    put(k, pot('crock', g, band), b2.gloss, px, y0 + 0.015, 0.02, {}, 0.8);
    put(k, bouquetGeo(Math.floor(plant * 31) % 4), b2.leaf, px, y0 + 0.13, 0.02, { ry: plant * 9 }, 1.15);
  }
}

/** Fußmatte aus geflochtenem Seil */
export function doormat(k: Kit, VC: THREE.Material, x: number, z: number): void {
  for (let i = 0; i < 9; i++) put(k, tubeGeo([[-0.46, 0.008, 0], [-0.2, 0.012, 0.004], [0.1, 0.01, -0.004], [0.46, 0.008, 0]], 0.03, 6, shade('#8a7450', 0.82 + ((i * 5) % 4) * 0.09)), VC, x, -0.012, z - 0.24 + i * 0.06, { cast: false });
}
