import * as THREE from 'three';
import { mulberry32 } from '../../../core/math';
import { Acc, P, SKIP_NY, SKIP_NZ, SKIP_PY, UNIT_BOX, cylGeo, icoGeo, mix, pick, shade, type PO, type V3 } from './mesh';
import type { LocalMats } from './mats';

/**
 * Teil B1 – Fassadenbauteile. Alle Funktionen arbeiten im FASSADENRAHMEN:
 * x entlang der Fassade (von außen gesehen nach rechts), y = absolute Höhe, z = nach außen (0 = Wandoberfläche).
 */
export interface FC {
  acc: Acc;
  lm: LocalMats;
  glass: THREE.Material;
  timber: string;
  frame: string;
  shutter: string;
  doorColor: string;
  rnd: () => number;
}

export const FLOWER_COLORS = ['#d23a3a', '#e86aa0', '#f0c43a', '#f4f0e0', '#9a5ad0', '#e8803a', '#c82a5a'];
export const SHUTTER_COLORS = ['#3f6247', '#365a78', '#7c3428', '#5e4a2c', '#56683a', '#2e5560', '#6a2e3a'];
export const TIMBER_COLORS = ['#5e4028', '#523822', '#6a4a2e', '#74402a'];

// ───────────────────────── Grundformen ─────────────────────────

/** Prisma aus konvexem 2D-Polygon (x,y) zwischen z0 (hinten) und z1 (vorne) */
export function prism(acc: Acc, mat: THREE.Material, pts: [number, number][], z0: number, z1: number, o: PO = {}, sides = true): void {
  acc.poly(mat, pts.map(([x, y]) => [x, y, z1] as V3), o, undefined, [0, 0, 1]);
  acc.poly(mat, pts.map(([x, y]) => [x, y, z0] as V3), o, undefined, [0, 0, -1]);
  if (!sides) return;
  let cx = 0, cy = 0;
  for (const [x, y] of pts) { cx += x; cy += y; }
  cx /= pts.length; cy /= pts.length;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const mx = (a[0] + b[0]) / 2 - cx, my = (a[1] + b[1]) / 2 - cy;
    acc.poly(mat, [[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]], o, undefined, [mx, my, 0]);
  }
}

/** Keil (Rampe) – für Strebepfeiler-Abdeckungen u. Ä.: Grundfläche w × d, steigt von vorne (z=+d/2, Höhe 0) nach hinten (Höhe h) */
export function wedge(acc: Acc, mat: THREE.Material, w: number, h: number, d: number, m: THREE.Matrix4, o: PO = {}): void {
  acc.push(m);
  const x = w / 2, z = d / 2;
  acc.poly(mat, [[-x, 0, z], [x, 0, z], [x, h, -z], [-x, h, -z]], o, undefined, [0, 1, 1]);
  acc.poly(mat, [[-x, 0, -z], [x, 0, -z], [x, h, -z], [-x, h, -z]], o, undefined, [0, 0, -1]);
  acc.poly(mat, [[x, 0, z], [x, 0, -z], [x, h, -z]], o, undefined, [1, 0, 0]);
  acc.poly(mat, [[-x, 0, z], [-x, 0, -z], [-x, h, -z]], o, undefined, [-1, 0, 0]);
  acc.pop();
}

// ───────────────────────── Fenster ─────────────────────────

function glassPane(f: FC, x0: number, y0: number, w: number, h: number, z = 0.015): void {
  const nx = Math.max(2, Math.round(w / 0.22));
  const ny = Math.max(2, Math.round(h / 0.24));
  f.acc.poly(f.glass, [[x0, y0, z], [x0 + w, y0, z], [x0 + w, y0 + h, z], [x0, y0 + h, z]], {}, [[0, 0], [nx / 4, 0], [nx / 4, ny / 4], [0, ny / 4]], [0, 0, 1]);
}

export interface WinOpts {
  shutters?: boolean;
  flowers?: boolean;
  sill?: 'wood' | 'stone';
  /** Steinlaibung statt Holzrahmen */
  stone?: boolean;
  stoneColor?: string;
  /** Rundbogen-Sturz (Steinfenster) */
  arched?: boolean;
}

export function windowAt(f: FC, cx: number, y0: number, w: number, h: number, o: WinOpts = {}): void {
  // Glas = Kern (leuchtet nachts auch aus der Ferne), Rahmen/Laibung/Sprossen = Detail ohne Schatten
  glassPane(f, cx - w / 2, y0, w, h);
  f.acc.lvl('detail', () => windowFrame(f, cx, y0, w, h, o), false);
}

function windowFrame(f: FC, cx: number, y0: number, w: number, h: number, o: WinOpts): void {
  const { acc, lm } = f;
  const x0 = cx - w / 2;
  // Alle Rahmenteile liegen an der Wand: die Wandseite (−z) zeigt stets in die Mauer und entfällt
  const wood: PO = { color: f.frame, skip: SKIP_NZ };
  const fw = 0.08;
  if (o.stone) {
    const sc = o.stoneColor ?? '#d8d0c0';
    const so: PO = { color: sc, s: 1.2, skip: SKIP_NZ };
    // Laibung aus Quadern (abwechselnd lang/kurz)
    let y = y0;
    let k = 0;
    while (y < y0 + h - 0.05) {
      const bh = Math.min(0.32, y0 + h - y);
      const bw = k % 2 ? 0.2 : 0.3;
      acc.boxAt(lm.ashlar, x0 - bw / 2 + 0.04, y + bh / 2, 0.035, bw, bh - 0.02, 0.1, so);
      acc.boxAt(lm.ashlar, x0 + w + bw / 2 - 0.04, y + bh / 2, 0.035, bw, bh - 0.02, 0.1, so);
      y += bh;
      k++;
    }
    if (o.arched) {
      // Rundbogen aus Keilsteinen
      const r = w / 2 + 0.12, n = 7;
      for (let i = 0; i < n; i++) {
        const a = Math.PI - ((i + 0.5) / n) * Math.PI;
        const ax = cx + Math.cos(a) * r, ay = y0 + h + Math.sin(a) * r * 0.9;
        acc.boxAt(lm.ashlar, ax, ay, 0.04, 0.24, (Math.PI * r) / n - 0.02, 0.11, so, 0, 0, a - Math.PI / 2);
      }
      // Bogenfeld verglast (Fächer)
      const seg = 8;
      for (let i = 0; i < seg; i++) {
        const a0 = Math.PI * (i / seg), a1 = Math.PI * ((i + 1) / seg);
        const rr = w / 2;
        acc.poly(f.glass, [[cx, y0 + h, 0.015], [cx + Math.cos(a0) * rr, y0 + h + Math.sin(a0) * rr * 0.9, 0.015], [cx + Math.cos(a1) * rr, y0 + h + Math.sin(a1) * rr * 0.9, 0.015]],
          { detail: 'core' }, [[0.5, 0], [0.5 + Math.cos(a0) * 0.5, Math.sin(a0) * 0.5], [0.5 + Math.cos(a1) * 0.5, Math.sin(a1) * 0.5]], [0, 0, 1]);
      }
      acc.boxAt(lm.wood, cx, y0 + h, 0.03, w, 0.05, 0.05, wood);
    } else {
      acc.boxAt(lm.ashlar, cx, y0 + h + 0.13, 0.04, w + 0.42, 0.26, 0.12, so);
    }
    acc.boxAt(lm.ashlar, cx, y0 - 0.05, 0.09, w + 0.3, 0.1, 0.2, so);
    // Holzrahmen innen (schmal)
    acc.boxAt(lm.wood, x0 + 0.03, y0 + h / 2, 0.025, 0.06, h, 0.05, wood);
    acc.boxAt(lm.wood, x0 + w - 0.03, y0 + h / 2, 0.025, 0.06, h, 0.05, wood);
  } else {
    acc.boxAt(lm.wood, x0 - fw / 2, y0 + h / 2, 0.035, fw, h + fw * 2, 0.11, wood);
    acc.boxAt(lm.wood, x0 + w + fw / 2, y0 + h / 2, 0.035, fw, h + fw * 2, 0.11, wood);
    acc.boxAt(lm.wood, cx, y0 + h + fw / 2, 0.035, w + fw * 2, fw, 0.11, wood);
    acc.boxAt(lm.wood, cx, y0 - fw / 2, 0.035, w + fw * 2, fw, 0.11, wood);
    if (o.sill === 'stone') acc.boxAt(lm.ashlar, cx, y0 - fw - 0.04, 0.08, w + 0.34, 0.08, 0.2, { color: '#d0c8b8', s: 1, skip: SKIP_NZ });
    else acc.boxAt(lm.wood, cx, y0 - fw - 0.025, 0.08, w + 0.3, 0.05, 0.18, wood);
  }
  // Sprossenkreuz
  acc.boxAt(lm.wood, cx, y0 + h / 2, 0.03, 0.055, h, 0.05, wood);
  if (h > 0.7) acc.boxAt(lm.wood, cx, y0 + h * 0.64, 0.03, w, 0.05, 0.05, wood);
  if (o.shutters) shutters(f, cx, y0, w, h);
  if (o.flowers) flowerBox(f, cx, y0 - (o.stone ? 0.1 : 0.12), w + 0.12);
}

export function shutters(f: FC, cx: number, y0: number, w: number, h: number): void {
  f.acc.lvl('detail', () => shutterPair(f, cx, y0, w, h), false);
}

function shutterPair(f: FC, cx: number, y0: number, w: number, h: number): void {
  const { acc, lm } = f;
  const sw = w / 2 + 0.02;
  const col = f.shutter;
  for (const side of [-1, 1]) {
    const x = cx + side * (w / 2 + 0.1 + sw / 2);
    acc.boxAt(lm.planks, x, y0 + h / 2, 0.05, sw, h + 0.06, 0.035, { color: col, uv: 'face', s: 0.9, skip: SKIP_NZ });
    // Querleisten + Strebe
    const bc = shade(col, 0.8);
    acc.boxAt(lm.planks, x, y0 + h * 0.2, 0.075, sw - 0.06, 0.07, 0.02, { color: bc, uv: 'face', s: 0.9, skip: SKIP_NZ });
    acc.boxAt(lm.planks, x, y0 + h * 0.8, 0.075, sw - 0.06, 0.07, 0.02, { color: bc, uv: 'face', s: 0.9, skip: SKIP_NZ });
    // Ausschnitt-Ornament (dunkles Herz/Raute)
    acc.boxAt(lm.plain, x, y0 + h * 0.5, 0.07, 0.07, 0.07, 0.01, { color: '#1c140c' }, 0, 0, Math.PI / 4);
    // LOOK: Langbänder mit Kloben (Scharnierseite außen) – Feinteile
    acc.lvl('fine', () => {
      const xo = x + side * (sw / 2 - 0.02);
      const iron: PO = { color: '#2b2927', skip: SKIP_NZ };
      for (const yy of [0.2, 0.8]) acc.boxAt(lm.metal, xo - side * sw * 0.33, y0 + h * yy, 0.092, sw * 0.66, 0.035, 0.012, iron);
    });
  }
}

export function flowerBox(f: FC, cx: number, y: number, w: number): void {
  // Kasten = Detail (ohne Schatten), Konsolen und Blumen = Feinteile
  f.acc.boxAt(f.lm.planks, cx, y - 0.1, 0.16, w, 0.2, 0.22, { color: '#7a5634', uv: 'face', s: 0.8, detail: 'detail', cast: false });
  f.acc.lvl('fine', () => flowerBoxParts(f, cx, y, w));
}

function flowerBoxParts(f: FC, cx: number, y: number, w: number): void {
  const { acc, lm, rnd } = f;
  // Konsolen
  for (const s of [-1, 1]) acc.boxAt(lm.wood, cx + s * (w / 2 - 0.12), y - 0.26, 0.12, 0.06, 0.14, 0.18, { color: '#4a3220' });
  const n = Math.max(3, Math.round(w / 0.13));
  const c1 = pick(rnd, FLOWER_COLORS), c2 = pick(rnd, FLOWER_COLORS);
  for (let i = 0; i < n; i++) {
    const x = cx - w / 2 + 0.07 + (i / (n - 1)) * (w - 0.14);
    const leaf = mix('#3e6a2e', '#5a8a3a', rnd());
    acc.geo(lm.plain, icoGeo(0.085), P(x, y + 0.04, 0.17 + (rnd() - 0.5) * 0.06, rnd() * 3), { color: leaf });
    acc.geo(lm.plain, icoGeo(0.06), P(x + (rnd() - 0.5) * 0.06, y + 0.11 + rnd() * 0.05, 0.16 + (rnd() - 0.5) * 0.08, rnd() * 3), { color: rnd() < 0.5 ? c1 : c2 });
    if (i % 2 === 0) acc.geo(lm.plain, icoGeo(0.07), P(x, y - 0.06, 0.3, rnd() * 3), { color: leaf });
  }
}

/** schmale Schießscharte / Lüftungsschlitz */
export function slit(f: FC, cx: number, y0: number, w: number, h: number, stoneColor = '#cfc6b6'): void {
  f.acc.boxAt(f.lm.dark, cx, y0 + h / 2, 0.005, w, h, 0.02, {});
  f.acc.lvl('detail', () => {
    f.acc.boxAt(f.lm.ashlar, cx, y0 + h + 0.08, 0.03, w + 0.3, 0.16, 0.08, { color: stoneColor });
    f.acc.boxAt(f.lm.ashlar, cx, y0 - 0.06, 0.03, w + 0.24, 0.12, 0.08, { color: stoneColor });
  }, false);
}

// ───────────────────────── Türen ─────────────────────────

/** Türblatt im lokalen Raum: x 0..w (Scharnier bei 0), y 0..h, Außenseite +z */
export function doorLeaf(acc: Acc, lm: LocalMats, w: number, h: number, color: string, rnd: () => number, arched = false): void {
  const n = Math.max(3, Math.round(w / 0.17));
  const bw = w / n;
  // Rückplatte = Kern (die Tür bleibt aus der Ferne sichtbar), Bretter = Detail, Beschläge = Feinteile
  acc.boxAt(lm.wood, w / 2, h / 2, -0.005, w - 0.02, h - 0.1, 0.05, { color: shade(color, 0.5) });
  acc.lvl('detail', () => doorLeafBoards(acc, lm, w, h, n, bw, color, rnd, arched), false);
  acc.lvl('fine', () => doorLeafIron(acc, lm, w, h));
}

function doorLeafBoards(acc: Acc, lm: LocalMats, w: number, h: number, n: number, bw: number, color: string, rnd: () => number, arched: boolean): void {
  for (let i = 0; i < n; i++) {
    const x = bw * (i + 0.5);
    let hh = h;
    if (arched) {
      const dx = (x - w / 2) / (w / 2);
      hh = h - (w / 2) * 0.55 * (1 - Math.sqrt(Math.max(0, 1 - dx * dx)));
    }
    acc.boxAt(lm.wood, x, hh / 2, 0, bw - 0.012, hh, 0.06, { color: shade(color, 0.9 + rnd() * 0.2) });
  }
}

function doorLeafIron(acc: Acc, lm: LocalMats, w: number, h: number): void {
  const iron: PO = { color: '#2a2a2c' };
  for (const yy of [0.25, 0.75]) {
    const y = h * yy;
    acc.boxAt(lm.wood, w * 0.36, y, 0.035, w * 0.72, 0.06, 0.014, iron);
    acc.boxAt(lm.wood, w * 0.72, y, 0.035, 0.1, 0.1, 0.016, iron, 0, 0, Math.PI / 4);
    for (let k = 1; k < 5; k++) acc.boxAt(lm.wood, w * 0.72 * (k / 5), y, 0.044, 0.025, 0.025, 0.012, iron);
  }
  // Ringgriff + Schlossblech
  acc.boxAt(lm.wood, w * 0.84, 1.02, 0.035, 0.1, 0.16, 0.012, iron);
  acc.geo(lm.wood, KNOB_RING, P(w * 0.84, 0.94, 0.05), { color: '#3a3a3c' });
  // LOOK: Türklopfer (Rosette + Ring) und Ziernägel an den Brettfugen
  if (w > 0.8 && h > 1.8) {
    acc.geo(lm.wood, cylGeo(0.055, 0.055, 0.02, 8), P(w * 0.5, h * 0.72, 0.04, 0, Math.PI / 2), { color: '#4a3a24' });
    acc.geo(lm.wood, KNOCKER_RING, P(w * 0.5, h * 0.72 - 0.07, 0.055), { color: '#5a4a2c' });
    const n = Math.max(3, Math.round(w / 0.17));
    for (let i = 1; i < n; i++) acc.boxAt(lm.wood, (w * i) / n, h * 0.5, 0.04, 0.022, 0.022, 0.012, { ...iron, skip: SKIP_NZ });
  }
}

const KNOB_RING = new THREE.TorusGeometry(0.06, 0.012, 5, 12);
const KNOCKER_RING = new THREE.TorusGeometry(0.065, 0.013, 4, 10);

export interface DoorwayOpts {
  stone?: boolean;
  stoneColor?: string;
  arched?: boolean;
  /** Türblatt statisch einbauen (false → Aufrufer erzeugt bewegliches Blatt) */
  staticLeaf?: boolean;
  /** Rücksprung des Türblatts (Nische) */
  recess?: number;
  frameColor?: string;
}

export function doorway(f: FC, cx: number, y0: number, w: number, h: number, o: DoorwayOpts = {}): void {
  const { acc, lm } = f;
  acc.lvl('detail', () => doorFrame(f, cx, y0, w, h, o), false);
  if (o.staticLeaf !== false) {
    acc.in(P(cx - w / 2, y0, -(o.recess ?? 0.02)), () => doorLeaf(acc, lm, w, h, f.doorColor, f.rnd, o.arched));
  }
}

function doorFrame(f: FC, cx: number, y0: number, w: number, h: number, o: DoorwayOpts): void {
  const { acc, lm } = f;
  const fc = o.frameColor ?? f.timber;
  if (o.stone) {
    const so: PO = { color: o.stoneColor ?? '#d6cebe', s: 1.2 };
    let y = y0;
    let k = 0;
    while (y < y0 + h - 0.05) {
      const bh = Math.min(0.36, y0 + h - y);
      const bw = k % 2 ? 0.24 : 0.36;
      acc.boxAt(lm.ashlar, cx - w / 2 - bw / 2 + 0.06, y + bh / 2, 0.04, bw, bh - 0.02, 0.12, so);
      acc.boxAt(lm.ashlar, cx + w / 2 + bw / 2 - 0.06, y + bh / 2, 0.04, bw, bh - 0.02, 0.12, so);
      y += bh;
      k++;
    }
    if (o.arched) {
      const r = w / 2 + 0.16, n = 9;
      for (let i = 0; i < n; i++) {
        const a = Math.PI - ((i + 0.5) / n) * Math.PI;
        const ax = cx + Math.cos(a) * r, ay = y0 + h + Math.sin(a) * r * 0.55;
        acc.boxAt(lm.ashlar, ax, ay, 0.045, 0.3, (Math.PI * r) / n, 0.13, so, 0, 0, a - Math.PI / 2);
      }
      acc.boxAt(lm.ashlar, cx, y0 + h + r * 0.55 + 0.05, 0.045, 0.24, 0.32, 0.15, { ...so, color: shade(so.color as string, 1.06) });
    } else {
      acc.boxAt(lm.ashlar, cx, y0 + h + 0.16, 0.05, w + 0.7, 0.32, 0.14, so);
    }
  } else {
    acc.boxAt(lm.wood, cx - w / 2 - 0.08, y0 + h / 2 + 0.04, 0.04, 0.16, h + 0.08, 0.16, { color: fc });
    acc.boxAt(lm.wood, cx + w / 2 + 0.08, y0 + h / 2 + 0.04, 0.04, 0.16, h + 0.08, 0.16, { color: fc });
    acc.boxAt(lm.wood, cx, y0 + h + 0.1, 0.05, w + 0.5, 0.2, 0.18, { color: fc });
  }
}

// ───────────────────────── Fachwerk ─────────────────────────

export type BayKind = 'door' | 'window' | 'brace' | 'plain';
export interface Bay { x0: number; x1: number; kind: BayKind; wasDoor?: boolean }

/** Gefache einer Fassade: Pfosten an den Ecken, an den Türpfosten und in Abständen ≈ target */
export function layoutBays(L: number, target: number, door?: { x: number; w: number }, backSide = false): Bay[] {
  const cuts = [-L / 2, L / 2];
  let dx0 = 0, dx1 = 0;
  if (door) {
    dx0 = door.x - door.w / 2 - 0.12;
    dx1 = door.x + door.w / 2 + 0.12;
    cuts.push(dx0, dx1);
  }
  cuts.sort((a, b) => a - b);
  const all: number[] = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const a = cuts[i], b = cuts[i + 1];
    all.push(a);
    if (door && Math.abs(a - dx0) < 1e-6 && Math.abs(b - dx1) < 1e-6) continue;
    const n = Math.max(1, Math.round((b - a) / target));
    for (let k = 1; k < n; k++) all.push(a + ((b - a) * k) / n);
  }
  all.push(L / 2);
  const bays: Bay[] = [];
  for (let i = 0; i < all.length - 1; i++) {
    if (all[i + 1] - all[i] < 0.05) continue;
    bays.push({ x0: all[i], x1: all[i + 1], kind: 'plain' });
  }
  // Zuordnung: Tür, Ecken → Strebe, sonst Fenster/Strebe im Wechsel von der Mitte nach außen
  const center = door ? door.x : 0;
  const left = bays.filter((b) => (b.x0 + b.x1) / 2 < center - 0.01 && !(door && b.x0 >= dx0 - 1e-6 && b.x1 <= dx1 + 1e-6));
  const right = bays.filter((b) => (b.x0 + b.x1) / 2 > center + 0.01 && !(door && b.x0 >= dx0 - 1e-6 && b.x1 <= dx1 + 1e-6));
  for (const b of bays) {
    if (door && b.x0 >= dx0 - 1e-6 && b.x1 <= dx1 + 1e-6) b.kind = 'door';
    else if (Math.abs((b.x0 + b.x1) / 2 - center) < 0.01) b.kind = 'window';
  }
  for (const half of [left.reverse(), right]) {
    const n = half.length;
    half.forEach((b, i) => {
      const corner = i === n - 1 && n >= 2;
      if (corner) b.kind = 'brace';
      else if (n <= 3 || i % 2 === 0) b.kind = b.x1 - b.x0 > 0.85 ? 'window' : 'brace';
      else b.kind = 'brace';
      if (backSide && b.kind === 'window' && i % 2 === 1) b.kind = 'brace';
    });
  }
  return bays;
}

export interface FrameOpts {
  yb: number;
  yt: number;
  sillY: number;
  headY: number;
  door?: { x0: number; x1: number };
  /** Andreaskreuze in den Brüstungsfeldern */
  fancy?: boolean;
  /** Schwelle weglassen (z. B. wenn ein Steinsockel darunter liegt) */
  noSill?: boolean;
}

/** Fachwerk auf einer verputzten Wand (Balken stehen 6 cm vor) */
export function timberFrame(f: FC, bays: Bay[], o: FrameOpts): void {
  // Fachwerk prägt das Ortsbild auch aus größerer Entfernung → bis zur Gebäude-Fernform ('near'), ohne Schatten
  f.acc.lvl('near', () => timberBeams(f, bays, o), false);
}

function timberBeams(f: FC, bays: Bay[], o: FrameOpts): void {
  const { acc, lm } = f;
  // Balken liegen auf der Wand: Wandseite entfällt (Quader: −z, schräge Balken mit up=+z: −y)
  const tc: PO = { color: f.timber, s: 1.2, skip: SKIP_NZ };
  const tb: PO = { color: f.timber, s: 1.2, skip: SKIP_NY };
  const z = 0.012, d = 0.1;
  const L0 = bays[0].x0, L1 = bays[bays.length - 1].x1;
  const sb = 0.2;
  // Schwelle / Rähm
  if (!o.noSill) {
    if (o.door) {
      if (o.door.x0 > L0) acc.boxAt(lm.wood, (L0 + o.door.x0) / 2, o.yb + sb / 2, z, o.door.x0 - L0, sb, d, tc);
      if (o.door.x1 < L1) acc.boxAt(lm.wood, (o.door.x1 + L1) / 2, o.yb + sb / 2, z, L1 - o.door.x1, sb, d, tc);
    } else acc.boxAt(lm.wood, (L0 + L1) / 2, o.yb + sb / 2, z, L1 - L0, sb, d, tc);
  }
  acc.boxAt(lm.wood, (L0 + L1) / 2, o.yt - sb / 2, z, L1 - L0, sb, d, tc);
  const yP0 = o.yb + (o.noSill ? 0 : sb), yP1 = o.yt - sb;
  // Ständer
  const xs = [bays[0].x0, ...bays.map((b) => b.x1)];
  // LOOK: jeder Balken leicht anders getönt (Holz aus verschiedenen Stämmen, unterschiedlich verwittert)
  const br = mulberry32(Math.round((L1 - L0) * 977 + o.yb * 131 + o.headY * 17));
  const jit = (q: PO): PO => ({ ...q, color: shade(f.timber, 0.88 + br() * 0.22) });
  xs.forEach((x, i) => {
    const corner = i === 0 || i === xs.length - 1;
    const w = corner ? 0.24 : 0.19;
    const xx = i === 0 ? x + w / 2 : i === xs.length - 1 ? x - w / 2 : x;
    acc.boxAt(lm.wood, xx, (yP0 + yP1) / 2, z, w, yP1 - yP0, d, jit(tc));
  });
  // Riegel
  const rh = 0.13;
  for (const b of bays) {
    const len = b.x1 - b.x0;
    const cx = (b.x0 + b.x1) / 2;
    acc.boxAt(lm.wood, cx, o.headY + rh / 2, z, len, rh, d * 0.95, tc);
    if (b.kind !== 'door') acc.boxAt(lm.wood, cx, o.sillY - rh / 2, z, len, rh, d * 0.95, tc);
    if (b.kind === 'brace') {
      const outerLeft = cx < 0;
      const xa = outerLeft ? b.x1 - 0.1 : b.x0 + 0.1;
      const xb = outerLeft ? b.x0 + 0.12 : b.x1 - 0.12;
      acc.beam(lm.wood, [xa, yP0, z], [xb, yP1, z], 0.17, d * 0.9, jit(tb), [0, 0, 1]);
    } else if (b.kind === 'window' && o.fancy && o.sillY - rh - yP0 > 0.35) {
      const y0 = yP0, y1 = o.sillY - rh;
      acc.beam(lm.wood, [b.x0 + 0.1, y0, z], [b.x1 - 0.1, y1, z], 0.11, d * 0.85, tb, [0, 0, 1]);
      acc.beam(lm.wood, [b.x1 - 0.1, y0, z], [b.x0 + 0.1, y1, z], 0.11, d * 0.85, tb, [0, 0, 1]);
    }
  }
}

/** Ecksteine (Quaderverzahnung) an beiden Fassadenenden */
export function quoins(f: FC, L: number, yb: number, yt: number, color: string): void {
  f.acc.lvl('detail', () => quoinStones(f, L, yb, yt, color), false);
}

function quoinStones(f: FC, L: number, yb: number, yt: number, color: string): void {
  let y = yb;
  let k = 0;
  while (y < yt - 0.1) {
    const h = Math.min(0.34, yt - y);
    const len = k % 2 ? 0.32 : 0.55;
    for (const s of [-1, 1]) {
      f.acc.boxAt(f.lm.ashlar, s * (L / 2 - len / 2), y + h / 2, 0.02, len, h - 0.025, 0.06, { color: shade(color, 0.95 + ((k * 7) % 5) * 0.025), s: 1.3, skip: SKIP_NZ });
    }
    y += h;
    k++;
  }
}

// ───────────────────────── Schild, Schornstein, Stufen ─────────────────────────

/** Aushängeschild an schmiedeeisernem Ausleger (Fassadenrahmen; Schild steht senkrecht zur Wand) */
export function hangingSign(f: FC, x: number, y: number, icon: string): void {
  f.acc.lvl('detail', () => signParts(f, x, y, icon));
}

function signParts(f: FC, x: number, y: number, icon: string): void {
  const { acc, lm } = f;
  const iron: PO = { color: '#262628' };
  const reach = 1.05;
  acc.cylBetween(lm.metal, [x, y, 0], [x, y, reach], 0.028, 6, iron);
  acc.cylBetween(lm.metal, [x, y - 0.5, 0], [x, y - 0.02, reach * 0.62], 0.02, 5, iron);
  acc.geo(lm.metal, new THREE.TorusGeometry(0.11, 0.012, 4, 14, Math.PI * 1.5), P(x, y - 0.14, 0.24, Math.PI / 2), iron);
  acc.boxAt(lm.metal, x, y, 0.03, 0.14, 0.3, 0.03, iron);
  acc.boxAt(lm.metal, x, y - 0.5, 0.03, 0.12, 0.14, 0.03, iron);
  // Ketten
  for (const zz of [0.42, 0.98]) acc.cylBetween(lm.metal, [x, y, zz], [x, y - 0.16, zz], 0.008, 4, iron);
  // Brett mit Atlas-UV (Vorder-/Rückseite = Symbol, Kanten = Holz)
  const [u0, v0, u1, v1] = lm.signCell(icon);
  const [w0, wv0, w1, wv1] = lm.signCell('wood');
  const bw = 0.05, bh = 0.52, bd = 0.66;
  const P0 = new Float32Array(108);
  const UV = new Float32Array(72);
  const UNIT = UNIT_BOX;
  for (let i = 0; i < 36; i++) {
    P0[i * 3] = UNIT.P[i * 3] * bw;
    P0[i * 3 + 1] = UNIT.P[i * 3 + 1] * bh;
    P0[i * 3 + 2] = UNIT.P[i * 3 + 2] * bd;
    const face = Math.floor(i / 6);
    const u = UNIT.UV[i * 2], v = UNIT.UV[i * 2 + 1];
    if (face <= 1) {
      UV[i * 2] = u0 + (u1 - u0) * u;
      UV[i * 2 + 1] = v0 + (v1 - v0) * v;
    } else {
      UV[i * 2] = w0 + (w1 - w0) * u * 0.3;
      UV[i * 2 + 1] = wv0 + (wv1 - wv0) * v;
    }
  }
  acc.tris(lm.sign, P0, UNIT.N, UV, P(x, y - 0.16 - bh / 2, 0.7), { uv: 'keep' });
}


/** Schornstein aus Bruchstein mit Abdeckplatte. Liefert die Oberkante. */
export function chimney(acc: Acc, lm: LocalMats, x: number, z: number, y0: number, y1: number, size: number, color: string): number {
  // LOOK: Kopf vom Rauch geschwärzt (Verlauf nach oben dunkler)
  const ys = Math.max(y0 + 0.05, y1 - 0.75);
  acc.boxY(lm.stone, x, y0, ys, z, size, size, { color, s: 1.6, skip: 8 | SKIP_PY });
  acc.boxY(lm.stone, x, ys, y1, z, size, size, { color, s: 1.6, skip: SKIP_NY, grime: { y0: y1, y1: ys, f: 0.5 } });
  acc.boxY(lm.ashlar, x, y1, y1 + 0.1, z, size + 0.16, size + 0.16, { color: '#9a948a', s: 1 });
  acc.lvl('detail', () => {
    acc.boxY(lm.stone, x, y1 - 0.42, y1 - 0.3, z, size + 0.1, size + 0.1, { color: shade(color, 0.9), s: 1.6 });
    acc.boxY(lm.dark, x, y1 + 0.1, y1 + 0.11, z, size - 0.16, size - 0.16, {});
    // Abdeckhaube auf zwei Stützen
    acc.boxY(lm.ashlar, x - size * 0.3, y1 + 0.1, y1 + 0.32, z, 0.1, size * 0.7, { color: '#8a847a', s: 1 });
    acc.boxY(lm.ashlar, x + size * 0.3, y1 + 0.1, y1 + 0.32, z, 0.1, size * 0.7, { color: '#8a847a', s: 1 });
    acc.boxY(lm.ashlar, x, y1 + 0.32, y1 + 0.4, z, size + 0.06, size * 0.8, { color: '#8a847a', s: 1 });
  });
  return y1 + 0.4;
}

/**
 * Stufen vor einer Tür im aktuellen Rahmen: Oberkante yTop an z = z0, nach +z absteigend.
 * ground(z) liefert die Geländehöhe unter der jeweiligen Stufe.
 */
export function steps(acc: Acc, mat: THREE.Material, x: number, z0: number, w: number, yTop: number, ground: (x: number, z: number) => number, o: PO & { rise?: number; run?: number } = {}): void {
  const rise = o.rise ?? 0.17, run = o.run ?? 0.34;
  const group = `steps${++stepsSeq}`;
  let y = yTop;
  let z = z0;
  for (let i = 0; i < 12; i++) {
    const g = Math.min(ground(x - w / 2, z + run), ground(x + w / 2, z + run), ground(x, z + run));
    if (y <= g + 0.04) break;
    acc.boxY(mat, x, g - 0.35, y, z + run / 2, w + i * 0.0, run, { ...o, skip: 8 });
    // begehbar: Füße stehen auf der Stufe statt hindurchzugehen
    acc.walk(x - w / 2, x + w / 2, z, z + run, y, { tag: 'step', group });
    y -= rise;
    z += run;
  }
}

let stepsSeq = 0;

/** kleine Kugel-/Blob-Gruppe (Laub, Kräuterbüschel) */
export function blob(acc: Acc, mat: THREE.Material, c: V3, r: number, color: string, rnd: () => number, n = 3): void {
  for (let i = 0; i < n; i++) {
    acc.geo(mat, icoGeo(r * (0.7 + rnd() * 0.4)), P(c[0] + (rnd() - 0.5) * r, c[1] + (rnd() - 0.5) * r * 0.6, c[2] + (rnd() - 0.5) * r, rnd() * 6, rnd(), rnd()), { color: shade(color, 0.85 + rnd() * 0.3) });
  }
}

// ───────────────────────── LOOK: Regenrinne, Hauszeichen, Wandlaterne ─────────────────────────

/**
 * Hölzerne Traufrinne mit Traufbrett und eisernen Rinnhaken entlang lokal x (−X … X) in Höhe y, Außenkante bei z;
 * Fallrohr am Ende `pipeX` hinab bis `ground(x, z)` (Rahmen der Dachfläche). Detailstufe, ohne Schatten.
 */
export function gutter(acc: Acc, lm: LocalMats, X: number, y: number, z: number, wallZ: number, timber: string, pipeX: number | null, ground: (x: number, z: number) => number,
  jetty: { y: number; z: number } | null = null): void {
  acc.lvl('detail', () => {
    const wood: PO = { color: shade(timber, 1.1), s: 1 };
    // Traufbrett
    acc.boxAt(lm.wood, 0, y + 0.06, z - 0.03, 2 * X, 0.16, 0.035, { ...wood, color: timber });
    // U-Profil
    acc.boxAt(lm.wood, 0, y - 0.07, z + 0.06, 2 * X, 0.025, 0.13, wood);
    acc.boxAt(lm.wood, 0, y - 0.03, z + 0.125, 2 * X, 0.09, 0.022, wood);
    acc.boxAt(lm.wood, 0, y - 0.03, z - 0.005, 2 * X, 0.09, 0.02, wood);
    for (const sx of [-1, 1]) acc.boxAt(lm.wood, sx * (X - 0.01), y - 0.03, z + 0.06, 0.02, 0.09, 0.13, wood);
    if (pipeX !== null) {
      const iron: PO = { color: '#3e403e' };
      const zu = wallZ + 0.07;
      // auskragendes Obergeschoss: Rohr knickt am Geschossstoß zur unteren Wand zurück
      const zp = jetty ? jetty.z + 0.07 : zu;
      const g = ground(pipeX, zp);
      const yb = Math.min(y - 0.35, g + 0.32);
      acc.cylBetween(lm.metal, [pipeX, y - 0.08, z + 0.06], [pipeX, y - 0.3, z + 0.06], 0.045, 7, iron);
      acc.cylBetween(lm.metal, [pipeX, y - 0.3, z + 0.06], [pipeX, y - 0.62, zu], 0.045, 7, iron);
      if (jetty && jetty.y < y - 0.9 && jetty.y > yb + 0.5) {
        acc.cylBetween(lm.metal, [pipeX, y - 0.62, zu], [pipeX, jetty.y + 0.05, zu], 0.045, 7, iron);
        acc.cylBetween(lm.metal, [pipeX, jetty.y + 0.05, zu], [pipeX, jetty.y - 0.4, zp], 0.045, 7, iron);
        acc.cylBetween(lm.metal, [pipeX, jetty.y - 0.4, zp], [pipeX, yb, zp], 0.045, 7, iron);
      } else acc.cylBetween(lm.metal, [pipeX, y - 0.62, zu], [pipeX, yb, zu], 0.045, 7, iron);
      const zl = jetty && jetty.y < y - 0.9 && jetty.y > yb + 0.5 ? zp : zu;
      acc.cylBetween(lm.metal, [pipeX, yb, zl], [pipeX, g + 0.08, zl + 0.22], 0.045, 7, iron);
      // Schellen + Prallstein
      for (let yy = yb + 0.6; yy < y - 0.8; yy += 1.4) acc.boxAt(lm.metal, pipeX, yy, (jetty && yy < jetty.y ? zl : zu) - 0.02, 0.11, 0.035, 0.1, iron);
      acc.boxAt(lm.stone, pipeX, ground(pipeX, zl + 0.3) + 0.02, zl + 0.3, 0.32, 0.06, 0.4, { color: '#a49c8e', s: 1, detail: 'fine' });
    }
  }, false);
  // Rinnhaken (Feinteile)
  acc.lvl('fine', () => {
    for (let x = -X + 0.35; x < X - 0.2; x += 1.2) acc.boxAt(lm.metal, x, y - 0.075, z + 0.06, 0.025, 0.02, 0.17, { color: '#2e2e2e', skip: SKIP_PY });
  });
}

/** Hauszeichen über der Tür: Holzschild mit gemaltem Zeichen (Atlas), Rahmenleiste. Fassadenrahmen. */
export function housePlaque(f: FC, cx: number, y: number, icon: string, w = 0.46, h = 0.34): void {
  const { acc, lm } = f;
  acc.lvl('detail', () => {
    const [u0, v0, u1, v1] = lm.signCell(icon);
    const P0 = new Float32Array(108);
    const UV = new Float32Array(72);
    const [w0, wv0, w1, wv1] = lm.signCell('wood');
    for (let i = 0; i < 36; i++) {
      P0[i * 3] = UNIT_BOX.P[i * 3] * w;
      P0[i * 3 + 1] = UNIT_BOX.P[i * 3 + 1] * h;
      P0[i * 3 + 2] = UNIT_BOX.P[i * 3 + 2] * 0.035;
      const face = Math.floor(i / 6);
      const u = UNIT_BOX.UV[i * 2], v = UNIT_BOX.UV[i * 2 + 1];
      // Vorderseite (+z, Fläche 4) mit Zeichen, sonst Holz
      if (face === 4) {
        UV[i * 2] = u0 + (u1 - u0) * (0.08 + u * 0.84);
        UV[i * 2 + 1] = v0 + (v1 - v0) * (0.5 + (v - 0.5) * 0.84 * (h / w));
      } else {
        UV[i * 2] = w0 + (w1 - w0) * u * 0.3;
        UV[i * 2 + 1] = wv0 + (wv1 - wv0) * v * 0.3;
      }
    }
    acc.tris(lm.sign, P0, UNIT_BOX.N, UV, P(cx, y, 0.035), { uv: 'keep', cast: false });
    const fr: PO = { color: f.timber, skip: SKIP_NZ };
    acc.boxAt(lm.wood, cx, y + h / 2 + 0.025, 0.04, w + 0.1, 0.05, 0.06, fr);
    acc.boxAt(lm.wood, cx, y - h / 2 - 0.025, 0.04, w + 0.1, 0.05, 0.06, fr);
  }, false);
}

/** Wandlaterne an schmiedeeisernem Arm (Fassadenrahmen); das Glas leuchtet nachts (Material der Laternen). */
export function wallLantern(f: FC, glass: THREE.Material, x: number, y: number): void {
  const { acc, lm } = f;
  const iron: PO = { color: '#242426' };
  acc.lvl('detail', () => {
    // Wandplatte + Arm mit Schnörkel
    acc.boxAt(lm.metal, x, y + 0.32, 0.015, 0.09, 0.22, 0.03, iron);
    acc.cylBetween(lm.metal, [x, y + 0.38, 0.02], [x, y + 0.38, 0.34], 0.016, 5, iron);
    acc.cylBetween(lm.metal, [x, y + 0.24, 0.02], [x, y + 0.36, 0.2], 0.012, 5, iron);
    // Gehäuse: Dach, Boden, Eckstäbe, Glas
    const z = 0.34;
    acc.geo(lm.metal, cylGeo(0.02, 0.13, 0.12, 4), P(x, y + 0.26, z, Math.PI / 4), iron);
    acc.boxAt(lm.metal, x, y - 0.03, z, 0.16, 0.03, 0.16, iron);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) acc.boxAt(lm.metal, x + sx * 0.07, y + 0.1, z + sz * 0.07, 0.018, 0.25, 0.018, iron);
    acc.boxAt(glass, x, y + 0.1, z, 0.13, 0.22, 0.13, { detail: 'detail', cast: false });
    acc.geo(lm.metal, cylGeo(0.015, 0.015, 0.06, 5), P(x, y + 0.35, z), iron);
  }, false);
}
