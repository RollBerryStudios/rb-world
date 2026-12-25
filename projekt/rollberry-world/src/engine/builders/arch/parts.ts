import * as THREE from 'three';
import { mulberry32 } from '../../../core/math';
import { Acc, P, SKIP_NY, SKIP_NZ, SKIP_PY, UNIT_BOX, cylGeo, icoGeo, mix, pick, shade, type PO, type V3 } from './mesh';
import type { LocalMats } from './mats';
import { ashlarBlock, hewn, sstep, stoneBox } from './near';
import { boxPlants } from './plants';
import { hash01 } from '../texgen';
import type { SinkDetail } from '../staticlod';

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
export const TIMBER_COLORS = ['#8d745f', '#7f6854', '#9c8268', '#917a66'];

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

function glassPane(f: FC, x0: number, y0: number, w: number, h: number, z = 0.015, detail?: SinkDetail): void {
  const nx = Math.max(2, Math.round(w / 0.22));
  const ny = Math.max(2, Math.round(h / 0.24));
  f.acc.poly(f.glass, [[x0, y0, z], [x0 + w, y0, z], [x0 + w, y0 + h, z], [x0, y0 + h, z]], detail ? { detail, cast: false } : {}, [[0, 0], [nx / 4, 0], [nx / 4, ny / 4], [0, ny / 4]], [0, 0, 1]);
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
  /** Tiefe der Wandöffnung: Fenster sitzt in der Laibung (die Wand muss dort eine Öffnung haben, siehe `wallPanel`) */
  recess?: number;
  /** Vorhänge hinter der Scheibe */
  curtains?: boolean;
}

/** Tiefe der Fensterlaibung je Wandart */
export const RECESS_TIMBER = 0.1;
export const RECESS_STONE = 0.2;
export const RECESS_PLANKS = 0.07;

export function windowAt(f: FC, cx: number, y0: number, w: number, h: number, o: WinOpts = {}): void {
  if (o.recess) {
    // aus der Ferne Scheibe auf der Wandfläche, nah in der Laibung (leuchtet nachts in beiden Fassungen)
    glassPane(f, cx - w / 2, y0, w, h, 0.015, 'far');
    glassPane(f, cx - w / 2, y0, w, h, -o.recess + 0.012, 'detail');
    windowMid(f, cx, y0, w, h, o);
  } else glassPane(f, cx - w / 2, y0, w, h);
  f.acc.lvl('detail', () => windowFrame(f, cx, y0, w, h, o), false);
}

/** Fenster in mittlerer Entfernung: Rahmen, Kreuz und Läden als flache Streifen vor der Scheibe (höchstens 20 Dreiecke) */
function windowMid(f: FC, cx: number, y0: number, w: number, h: number, o: WinOpts): void {
  const quad = (x0: number, x1: number, ya: number, yb: number, z: number, color: string) =>
    f.acc.poly(f.lm.plain, [[x0, ya, z], [x1, ya, z], [x1, yb, z], [x0, yb, z]], { color, detail: 'mid' }, undefined, [0, 0, 1]);
  const l = cx - w / 2, r = cx + w / 2, y1 = y0 + h;
  // ohne Textur wirken die Farben heller als an der Nahform – hier ausgeglichen
  const wood = shade(f.frame, 0.72);
  const frame = o.stone ? shade(o.stoneColor ?? '#d8d0c0', 0.55) : wood;
  const b = o.stone ? 0.18 : 0.1, z = 0.035;
  quad(l - b, l + 0.03, y0 - b, y1 + b, z, frame);
  quad(r - 0.03, r + b, y0 - b, y1 + b, z, frame);
  if (!o.arched) quad(l, r, y1 - 0.03, y1 + b, z, frame);
  quad(l - 0.06, r + 0.06, y0 - b, y0 + 0.03, z + 0.004, frame);
  quad(cx - 0.035, cx + 0.035, y0, y1, 0.028, wood);
  if (h > 0.7) quad(l, r, y0 + h * 0.66 - 0.03, y0 + h * 0.66 + 0.03, 0.03, wood);
  if (o.shutters) for (const s of [-1, 1]) {
    const xi = cx + s * (w / 2 + b), xo = xi + s * (w / 2);
    quad(Math.min(xi, xo), Math.max(xi, xo), y0 - 0.03, y1 + 0.03, 0.08, shade(f.shutter, 0.62));
  }
}

/** Flügelrahmen, Pfosten und Kämpfer in der Laibung (Vorderkante z) */
function sash(f: FC, cx: number, y0: number, w: number, h: number, z: number, arched: boolean): void {
  const { acc, lm } = f;
  const o = { color: f.frame, z, z0: z - 0.05, c: 0.01, rough: 0.25 };
  const x0 = cx - w / 2, x1 = cx + w / 2, b = 0.055;
  hewn(acc, lm.wood, x0 + b / 2, y0, x0 + b / 2, y0 + h, b, o);
  hewn(acc, lm.wood, x1 - b / 2, y0, x1 - b / 2, y0 + h, b, o);
  hewn(acc, lm.wood, x0 + b, y0 + b / 2, x1 - b, y0 + b / 2, b, o);
  hewn(acc, lm.wood, x0 + b, y0 + h - b / 2, x1 - b, y0 + h - b / 2, b, o);
  const m = { ...o, z: z + 0.012 };
  if (w > 0.42) hewn(acc, lm.wood, cx, y0 + b, cx, y0 + h - (arched ? 0 : b), 0.06, m);
  if (h > 0.7) hewn(acc, lm.wood, x0 + b, y0 + h * 0.66, x1 - b, y0 + h * 0.66, 0.05, m);
}

/** zwei geraffte Stoffbahnen, dicht vor der Scheibe zwischen den Flügelrahmen */
function curtains(f: FC, cx: number, y0: number, w: number, h: number, z: number): void {
  const { acc, lm, rnd } = f;
  const col = pick(rnd, ['#d8cdb4', '#c9b79a', '#b7a48c', '#a9695a', '#8f9a7e']);
  const n = 4;
  for (const sx of [-1, 1]) {
    const wd = w * (0.2 + rnd() * 0.08);
    const xo = cx + sx * (w / 2 - 0.05);
    for (let k = 0; k < n; k++) {
      // oben breit, zur Raffung auf ⅓ Höhe schmal
      const at = (t: number, y: number): V3 => {
        const k0 = y < 0.42 ? 0.5 : 0.5 + 0.5 * ((y - 0.42) / 0.58) ** 0.7;
        return [xo - sx * wd * t * k0, y0 + 0.04 + (h - 0.08) * y, z + 0.004];
      };
      const c = shade(col, k % 2 ? 0.62 : 0.86);
      const t0 = k / n, t1 = (k + 1) / n;
      acc.poly(lm.plain, [at(t0, 0), at(t1, 0), at(t1, 0.42), at(t0, 0.42)], { color: shade(c, 0.85), detail: 'detail', cast: false }, undefined, [0, 0, 1]);
      acc.poly(lm.plain, [at(t0, 0.42), at(t1, 0.42), at(t1, 1), at(t0, 1)], { color: c, detail: 'detail', cast: false }, undefined, [0, 0, 1]);
    }
  }
}

function windowFrame(f: FC, cx: number, y0: number, w: number, h: number, o: WinOpts): void {
  const { acc, lm } = f;
  const x0 = cx - w / 2;
  const r = o.recess ?? 0;
  if (o.stone) {
    const sc = o.stoneColor ?? '#d8d0c0';
    const tint = (k: number) => shade(sc, 0.92 + hash01(k, Math.round(cx * 10), 5) * 0.14);
    // Gewände aus Quadern (abwechselnd lang/kurz)
    let y = y0;
    let k = 0;
    while (y < y0 + h - 0.05) {
      const bh = Math.min(0.32, y0 + h - y);
      const bw = k % 2 ? 0.2 : 0.3;
      ashlarBlock(acc, lm.ashlar, x0 - bw / 2 + 0.02, y + bh / 2, bw, bh - 0.012, 0.075, tint(k));
      ashlarBlock(acc, lm.ashlar, x0 + w + bw / 2 - 0.02, y + bh / 2, bw, bh - 0.012, 0.075, tint(k + 20));
      y += bh;
      k++;
    }
    if (o.arched) {
      // Rundbogen aus Keilsteinen
      const rr = w / 2 + 0.12, n = 7;
      for (let i = 0; i < n; i++) {
        const a = Math.PI - ((i + 0.5) / n) * Math.PI;
        ashlarBlock(acc, lm.ashlar, cx + Math.cos(a) * rr, y0 + h + Math.sin(a) * rr * 0.9, 0.24, (Math.PI * rr) / n - 0.012, 0.085, tint(i + 40), { rz: a });
      }
      // Bogenfeld verglast (Fächer)
      const seg = 8;
      const zg = r ? -r + 0.012 : 0.015;
      for (let i = 0; i < seg; i++) {
        const a0 = Math.PI * (i / seg), a1 = Math.PI * ((i + 1) / seg);
        const ra = w / 2;
        acc.poly(f.glass, [[cx, y0 + h, zg], [cx + Math.cos(a0) * ra, y0 + h + Math.sin(a0) * ra * 0.9, zg], [cx + Math.cos(a1) * ra, y0 + h + Math.sin(a1) * ra * 0.9, zg]],
          { detail: r ? 'detail' : 'core' }, [[0.5, 0], [0.5 + Math.cos(a0) * 0.5, Math.sin(a0) * 0.5], [0.5 + Math.cos(a1) * 0.5, Math.sin(a1) * 0.5]], [0, 0, 1]);
      }
    } else {
      // gerader Sturz mit Schlussstein
      const lw = w + 0.44, kw = Math.min(0.2, lw * 0.22), sw = (lw - kw) / 2;
      ashlarBlock(acc, lm.ashlar, cx - kw / 2 - sw / 2, y0 + h + 0.13, sw - 0.008, 0.25, 0.08, tint(50));
      ashlarBlock(acc, lm.ashlar, cx + kw / 2 + sw / 2, y0 + h + 0.13, sw - 0.008, 0.25, 0.08, tint(51));
      ashlarBlock(acc, lm.ashlar, cx, y0 + h + 0.145, kw - 0.008, 0.3, 0.105, tint(52));
    }
    ashlarBlock(acc, lm.ashlar, cx, y0 - 0.055, w + 0.36, 0.11, 0.17, tint(60), { c: 0.025, z0: r ? -r : -0.01 });
    sash(f, cx, y0, w, h, r ? -r + 0.06 : 0.05, !!o.arched);
  } else {
    // Zarge zwischen den Fachwerkhölzern, ringsum gefast, etwas vor der Balkenflucht
    const fw = 0.09;
    const wo = { color: f.frame, z: 0.085, c: 0.014, rough: 0.35, z0: r ? -r : -0.01 };
    hewn(acc, lm.wood, x0 - fw / 2, y0 - fw, x0 - fw / 2, y0 + h + fw, fw, wo);
    hewn(acc, lm.wood, x0 + w + fw / 2, y0 - fw, x0 + w + fw / 2, y0 + h + fw, fw, wo);
    hewn(acc, lm.wood, x0 - fw - 0.05, y0 + h + fw * 0.55, x0 + w + fw + 0.05, y0 + h + fw * 0.55, fw * 1.1, { ...wo, z: 0.11, caps: true });
    if (o.sill === 'stone') ashlarBlock(acc, lm.ashlar, cx, y0 - 0.07, w + 0.36, 0.1, 0.17, '#d0c8b8', { c: 0.02 });
    else hewn(acc, lm.wood, x0 - fw - 0.07, y0 - 0.045, x0 + w + fw + 0.07, y0 - 0.045, 0.075, { ...wo, z: 0.17, c: 0.02, caps: true });
    sash(f, cx, y0, w, h, r ? -r + 0.06 : 0.045, false);
  }
  if (o.curtains && r) curtains(f, cx, y0, w, h, -r + 0.014);
  if (o.shutters) shutters(f, cx, y0, w, h);
  if (o.flowers) flowerBox(f, cx, y0 - (o.stone ? 0.1 : 0.12), w + 0.12);
}

export function shutters(f: FC, cx: number, y0: number, w: number, h: number): void {
  f.acc.lvl('detail', () => shutterPair(f, cx, y0, w, h), false);
}

function shutterPair(f: FC, cx: number, y0: number, w: number, h: number): void {
  const { acc, lm, rnd } = f;
  const sw = w / 2 + 0.02;
  const col = f.shutter;
  for (const side of [-1, 1]) {
    // aufgeklappt: Laden dreht um die äußere Zarge und steht leicht von der Wand ab
    const open = 0.05 + rnd() * 0.13;
    const hinge = cx + side * (w / 2 + 0.1);
    acc.in(P(hinge, y0 - 0.03, 0.095, -side * open), () => {
      const nb = Math.max(2, Math.round(sw / 0.16));
      const bw = sw / nb;
      // dunkle Lage hinter den Brettern: sonst blitzt die helle Wand durch die Fugen
      acc.boxAt(lm.wood, side * sw * 0.5, (h + 0.06) / 2, -0.005, sw - 0.012, h + 0.05, 0.014, { color: shade(col, 0.4), uv: 'beam', s: 1, skip: SKIP_NZ });
      for (let k = 0; k < nb; k++) {
        const c = shade(col, 0.88 + rnd() * 0.2);
        acc.boxAt(lm.wood, side * bw * (k + 0.5), (h + 0.06) / 2, 0, bw - 0.008, h + 0.06, 0.03, { color: c, uv: 'beam', s: 1 });
      }
      // Einschubleisten + Strebe
      const bc = shade(col, 0.78);
      for (const yy of [0.18, 0.82]) hewn(acc, lm.wood, side * 0.03, (h + 0.06) * yy, side * (sw - 0.03), (h + 0.06) * yy, 0.075, { color: bc, z: 0.034, z0: 0.012, c: 0.008, rough: 0.3, caps: true });
      // ausgesägte Raute
      acc.boxAt(lm.plain, side * sw * 0.5, (h + 0.06) * 0.5, 0.0155, 0.075, 0.075, 0.002, { color: '#1a130c' }, 0, 0, Math.PI / 4);
      // Langbänder mit Kloben (Scharnierseite) – Feinteile
      acc.lvl('fine', () => {
        const iron: PO = { color: '#2b2927', skip: SKIP_NZ };
        for (const yy of [0.18, 0.82]) {
          acc.boxAt(lm.metal, side * sw * 0.33, (h + 0.06) * yy, 0.038, sw * 0.62, 0.032, 0.01, iron);
          acc.boxAt(lm.metal, side * sw * 0.64, (h + 0.06) * yy, 0.038, 0.05, 0.05, 0.01, iron, 0, 0, Math.PI / 4);
        }
      });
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
  boxPlants(acc, lm, cx, y, 0.16, w, [pick(rnd, FLOWER_COLORS), pick(rnd, FLOWER_COLORS)], rnd);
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
    const sc = o.stoneColor ?? '#d6cebe';
    const tint = (k: number) => shade(sc, 0.92 + hash01(k, Math.round(cx * 10), 9) * 0.14);
    let y = y0;
    let k = 0;
    while (y < y0 + h - 0.05) {
      const bh = Math.min(0.36, y0 + h - y);
      const bw = k % 2 ? 0.24 : 0.36;
      ashlarBlock(acc, lm.ashlar, cx - w / 2 - bw / 2 + 0.05, y + bh / 2, bw, bh - 0.012, 0.1, tint(k), { c: 0.022, z0: -0.06 });
      ashlarBlock(acc, lm.ashlar, cx + w / 2 + bw / 2 - 0.05, y + bh / 2, bw, bh - 0.012, 0.1, tint(k + 20), { c: 0.022, z0: -0.06 });
      y += bh;
      k++;
    }
    if (o.arched) {
      const r = w / 2 + 0.16, n = 9;
      for (let i = 0; i < n; i++) {
        const a = Math.PI - ((i + 0.5) / n) * Math.PI;
        const key = i === (n - 1) / 2;
        ashlarBlock(acc, lm.ashlar, cx + Math.cos(a) * r, y0 + h + Math.sin(a) * r * 0.55, key ? 0.4 : 0.3, (Math.PI * r) / n - 0.01, key ? 0.14 : 0.105, tint(i + 40), { rz: a, c: 0.022 });
      }
    } else {
      const lw = w + 0.7, kw = 0.26, sw = (lw - kw) / 2;
      for (const sx of [-1, 1]) ashlarBlock(acc, lm.ashlar, cx + sx * (kw / 2 + sw / 2), y0 + h + 0.16, sw - 0.01, 0.32, 0.11, tint(50 + sx), { c: 0.022 });
      ashlarBlock(acc, lm.ashlar, cx, y0 + h + 0.18, kw - 0.01, 0.38, 0.145, tint(53), { c: 0.025 });
    }
  } else {
    const wo = { color: fc, z: 0.125, c: 0.028, z0: -0.06 };
    for (const sx of [-1, 1]) {
      hewn(acc, lm.wood, cx + sx * (w / 2 + 0.08), y0, cx + sx * (w / 2 + 0.08), y0 + h + 0.02, 0.17, wo);
      // Kopfknagge unter dem Sturz
      hewn(acc, lm.wood, cx + sx * (w / 2 + 0.14), y0 + h - 0.36, cx + sx * (w / 2 + 0.34), y0 + h + 0.04, 0.09, { color: shade(fc, 0.92), z: 0.105, bend: sx * 0.035, c: 0.016 });
    }
    hewn(acc, lm.wood, cx - w / 2 - 0.3, y0 + h + 0.1, cx + w / 2 + 0.3, y0 + h + 0.1, 0.2, { ...wo, z: 0.155, c: 0.035, caps: true });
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
  // Fachwerk prägt das Ortsbild auch aus größerer Entfernung: glatte Balken bis zur Gebäude-Fernform, nah behauen
  timberBeams(f, bays, o);
}

/** Überstand der Eckhölzer: die Ständer zweier Fassaden greifen an der Hausecke ineinander */
const CORNER = 0.05;

function timberBeams(f: FC, bays: Bay[], o: FrameOpts): void {
  const { acc, lm } = f;
  const L0 = bays[0].x0, L1 = bays[bays.length - 1].x1;
  const sb = 0.2;
  // LOOK: jeder Balken leicht anders getönt (Holz aus verschiedenen Stämmen, unterschiedlich verwittert)
  const br = mulberry32(Math.round((L1 - L0) * 977 + o.yb * 131 + o.headY * 17));
  const z = 0.012, d = 0.1;
  /** Balken in beiden Fassungen: glatter Quader (Ferne) und behauenes Holz (Nähe) */
  const beam = (ax: number, ay: number, bx: number, by: number, w: number, bend = 0, depth = 0.062) => {
    const color = shade(f.timber, 0.86 + br() * 0.26);
    const horiz = Math.abs(by - ay) < 1e-6, vert = Math.abs(bx - ax) < 1e-6;
    if (horiz) acc.boxAt(lm.wood, (ax + bx) / 2, ay, z, Math.abs(bx - ax), w, d, { color, s: 1.2, skip: SKIP_NZ, detail: 'mid' });
    else if (vert) acc.boxAt(lm.wood, ax, (ay + by) / 2, z, w, Math.abs(by - ay), d, { color, s: 1.2, skip: SKIP_NZ, detail: 'mid' });
    else acc.beam(lm.wood, [ax, ay, z], [bx, by, z], w, d * 0.9, { color, s: 1.2, skip: SKIP_NY, detail: 'mid' }, [0, 0, 1]);
    hewn(acc, lm.wood, ax, ay, bx, by, w, { color, bend, z: depth + (br() - 0.5) * 0.008 });
  };
  /** Holznagel (Feinteil) */
  const peg = (x: number, y: number) => acc.boxAt(lm.wood, x, y, 0.07, 0.028, 0.028, 0.02, { color: shade(f.timber, 1.25), skip: SKIP_NZ, detail: 'fine' }, 0, 0, Math.PI / 4);
  // Schwelle / Rähm
  if (!o.noSill) {
    const y = o.yb + sb / 2;
    if (o.door) {
      if (o.door.x0 > L0) beam(L0 - CORNER, y, o.door.x0, y, sb, 0, 0.07);
      if (o.door.x1 < L1) beam(o.door.x1, y, L1 + CORNER, y, sb, 0, 0.07);
    } else beam(L0 - CORNER, y, L1 + CORNER, y, sb, 0, 0.07);
  }
  beam(L0 - CORNER, o.yt - sb / 2, L1 + CORNER, o.yt - sb / 2, sb, 0, 0.07);
  const yP0 = o.yb + (o.noSill ? 0 : sb), yP1 = o.yt - sb;
  // Ständer
  const xs = [bays[0].x0, ...bays.map((b) => b.x1)];
  xs.forEach((x, i) => {
    const corner = i === 0 || i === xs.length - 1;
    const w = corner ? 0.26 : 0.18;
    const xx = i === 0 ? x + w / 2 - CORNER : i === xs.length - 1 ? x - w / 2 + CORNER : x;
    beam(xx, yP0 - 0.02, xx, yP1 + 0.02, w);
    peg(xx, yP1 + 0.09);
    if (!o.noSill) peg(xx, yP0 - 0.09);
  });
  // Riegel
  const rh = 0.13;
  for (const b of bays) {
    const cx = (b.x0 + b.x1) / 2;
    const i0 = b.x0 + 0.08, i1 = b.x1 - 0.08;
    beam(i0, o.headY + rh / 2, i1, o.headY + rh / 2, rh, 0, 0.055);
    if (b.kind !== 'door') beam(i0, o.sillY - rh / 2, i1, o.sillY - rh / 2, rh, 0, 0.055);
    if (b.kind === 'brace') {
      const outerLeft = cx < 0;
      const xa = outerLeft ? b.x1 - 0.1 : b.x0 + 0.1;
      const xb = outerLeft ? b.x0 + 0.12 : b.x1 - 0.12;
      const len = Math.hypot(xb - xa, yP1 - yP0);
      // krumm gewachsene Strebe, dazu Kopfband am Gegenständer
      beam(xa, yP0, xb, yP1, 0.17, (outerLeft ? 1 : -1) * len * 0.045, 0.058);
      if (Math.abs(xb - xa) > 0.9) beam(xa, yP1 - 0.62, xa + (xb - xa) * 0.4, yP1, 0.12, (outerLeft ? 1 : -1) * 0.03, 0.05);
    } else if (b.kind === 'window' && o.fancy && o.sillY - rh - yP0 > 0.35) {
      const y0 = yP0, y1 = o.sillY - rh;
      const k = (b.x1 - b.x0) * 0.05;
      beam(b.x0 + 0.1, y0, b.x1 - 0.1, y1, 0.115, k, 0.056);
      beam(b.x1 - 0.1, y0, b.x0 + 0.1, y1, 0.115, -k, 0.05);
    } else if (b.kind === 'window' && b.x1 - b.x0 > 0.9 && o.sillY - rh - yP0 > 0.35) {
      // Fußstreben unter dem Fenster
      const y1 = o.sillY - rh, dx = Math.min(0.45, (b.x1 - b.x0) * 0.32);
      beam(b.x0 + 0.08 + dx, yP0, b.x0 + 0.08, y1, 0.11, 0.03, 0.05);
      beam(b.x1 - 0.08 - dx, yP0, b.x1 - 0.08, y1, 0.11, -0.03, 0.05);
    }
  }
}

/** Ecksteine (Quaderverzahnung) an beiden Fassadenenden */
/** `flip`: Läufer/Binder vertauscht – an der Nachbarfassade, damit die Steine über Eck verzahnen */
export function quoins(f: FC, L: number, yb: number, yt: number, color: string, flip = false): void {
  f.acc.lvl('detail', () => quoinStones(f, L, yb, yt, color, flip ? 1 : 0), false);
}

function quoinStones(f: FC, L: number, yb: number, yt: number, color: string, flip: number): void {
  let y = yb;
  let k = 0;
  while (y < yt - 0.1) {
    const h = Math.min(0.3 + hash01(k, 3, 11) * 0.09, yt - y);
    const len = ((k + flip) % 2 ? 0.32 : 0.54) + (hash01(k, 5, 11) - 0.5) * 0.08;
    for (const s of [-1, 1]) {
      ashlarBlock(f.acc, f.lm.ashlar, s * (L / 2 - len / 2 + 0.03), y + h / 2, len, h - 0.014, 0.045, shade(color, 0.9 + hash01(k, 7 + s, 11) * 0.16), { c: 0.018 });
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
  acc.boxY(lm.stone, x, y0, ys, z, size, size, { color, s: 1.6, skip: 8 | SKIP_PY, detail: 'far' });
  acc.boxY(lm.stone, x, ys, y1, z, size, size, { color, s: 1.6, skip: SKIP_NY, grime: { y0: y1, y1: ys, f: 0.5 }, detail: 'far' });
  acc.boxY(lm.ashlar, x, y1, y1 + 0.1, z, size + 0.16, size + 0.16, { color: '#9a948a', s: 1, detail: 'far' });
  // nah: gefaster Schaft, zweifach auskragender Kopf, Tonrohre
  const tone = acc.tone;
  acc.tone = (px, py, pz) => (tone ? tone(px, py, pz) : 1) * (1 - 0.45 * sstep(ys, y1 + 0.05, py));
  stoneBox(acc, lm.stone, x, y0, y1 - 0.34, z, size, size, { color, s: 1.6, course: 0.26, c: 0.025 });
  stoneBox(acc, lm.ashlar, x, y1 - 0.36, y1 - 0.2, z, size + 0.1, size + 0.1, { color: '#aaa294', s: 1, course: 0.5, bottom: true });
  stoneBox(acc, lm.ashlar, x, y1 - 0.2, y1 + 0.02, z, size + 0.02, size + 0.02, { color: '#a49c8e', s: 1, course: 0.5 });
  stoneBox(acc, lm.ashlar, x, y1 + 0.02, y1 + 0.13, z, size + 0.2, size + 0.2, { color: '#b0a89a', s: 1, course: 0.5, bottom: true, c: 0.035 });
  acc.tone = tone;
  acc.lvl('detail', () => {
    const k = size > 0.55 ? 2 : 1, r = k > 1 ? size * 0.2 : size * 0.26;
    for (let i = 0; i < k; i++) {
      const px = x + (k > 1 ? (i - 0.5) * size * 0.5 : 0);
      acc.geo(lm.plain, cylGeo(r * 0.88, r, 0.3, 10, true), P(px, y1 + 0.27, z), { color: '#8a5a44' });
      acc.geo(lm.plain, cylGeo(r * 1.08, r * 1.08, 0.05, 10), P(px, y1 + 0.38, z), { color: '#7c4f3c' });
      acc.geo(lm.dark, cylGeo(r * 0.8, r * 0.8, 0.012, 10), P(px, y1 + 0.405, z), {});
    }
  }, false);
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
