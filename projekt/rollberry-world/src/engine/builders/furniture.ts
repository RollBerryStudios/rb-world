import * as THREE from 'three';
import { foliageGeometry, foliageMaterial } from '../nature/trees';
import type { InteriorDef, InteriorFurniture, RegionDef } from '../../data/types';
import type { BuildContext } from './sink';
import type { MaterialLibrary } from './materials';
import {
  Kit, GEO, b2mats, boxCol, circleCol, rotXZ, rngFor, pick, shade, mix, lp, rockGeo, staveLatheGeo, WOOD, registerSurface, snapToSurface, type B2Mats,
} from './b2_kit';

const BARREL_PROFILE = lp(0, 0, 0.25, 0, 0.3, 0.45, 0.25, 0.9, 0, 0.9);
import { addFlame, addFire, addSteam, useEmbers, waterDisc, bubbles } from './b2_fx';
import { anvilAt } from './props';
import { stairsDims, type WalkBox } from '../../world/walk';

/**
 * Teil B2 – Möbel & Einrichtung für Innenräume. Konventionen: Sitzfläche schaut nach lokal +Z,
 * Betten Kopfende −Z, Wandmöbel Rückseite an −Z. Sitzhöhe 0.45, Matratzenoberkante 0.55, Tischhöhe 0.78.
 */

export interface FurnEnv {
  ctx: BuildContext;
  mats: MaterialLibrary;
  b2: B2Mats;
  def: InteriorDef;
  region: RegionDef;
  areaId: string;
  W: THREE.Material;
  VC: THREE.Material;
  /** Höhe der Gewölbe-Kämpferlinie (Tempel) bzw. Raumhöhe */
  spring: number;
}

interface F {
  k: Kit;
  x: number;
  y: number;
  z: number;
  rot: number;
  s: number;
  rnd: () => number;
  f: InteriorFurniture;
}

type Builder = (f: F, e: FurnEnv) => void;

export function buildFurniture(fd: InteriorFurniture, e: FurnEnv): void {
  const fn = BUILDERS[fd.type];
  if (!fn) {
    console.warn(`[interior] unbekannter Möbeltyp: ${fd.type}`);
    return;
  }
  const [x, z] = fd.pos;
  let y = fd.y ?? 0;
  if (SMALL_ON_SURFACE.has(fd.type) && fd.y !== undefined) y = snapToSurface(e.ctx, x, z, y);
  const rot = fd.rot ?? 0;
  const s = fd.scale ?? 1;
  // Bezugspunkt = Standort (eine Detailzelle je Möbelstück, PERF2)
  const fr: F = { k: new Kit(e.ctx.sink, undefined, undefined, { x, z }).at(x, y, z, rot), x, y, z, rot, s, rnd: rngFor(`${fd.type}|${x}|${z}`), f: fd };
  fn(fr, e);
}

/** Kleinteile, die auf Tischflächen einrasten */
const SMALL_ON_SURFACE = new Set(['mug_set', 'plates', 'candle', 'papers', 'scales', 'bread_basket']);

/** Reihenfolge: zuerst große Möbel (registrieren Flächen), dann Kleinteile */
export function furnitureOrder(t: string): number {
  return SMALL_ON_SURFACE.has(t) ? 1 : 0;
}

function col(e: FurnEnv, f: F, lx: number, lz: number, hw: number, hd: number, h: number, tag = 'furniture'): void {
  const [x, z] = rotXZ(f.x, f.z, f.rot, lx, lz);
  e.ctx.colliders.push(boxCol(x, z, hw, hd, f.rot, f.y, f.y + h, tag));
}

function ccol(e: FurnEnv, f: F, lx: number, lz: number, r: number, h: number, tag = 'furniture'): void {
  const [x, z] = rotXZ(f.x, f.z, f.rot, lx, lz);
  e.ctx.colliders.push(circleCol(x, z, r, f.y, f.y + h, tag));
}

function surf(e: FurnEnv, f: F, lx: number, lz: number, hw: number, hd: number, top: number): void {
  const [x, z] = rotXZ(f.x, f.z, f.rot, lx, lz);
  registerSurface(e.ctx, { x, z, hw, hd, rot: f.rot, y: f.y + top });
}

/** Begehbare Fläche (Stufe, Podest) im Möbelrahmen: lokales Rechteck um (lx, lz), Oberkante `top` über f.y */
function walk(e: FurnEnv, f: F, lx: number, lz: number, hw: number, hd: number, top: number, opts: { tag?: WalkBox['tag']; group?: string; below?: boolean } = {}): void {
  const [x, z] = rotXZ(f.x, f.z, f.rot, lx, lz);
  e.ctx.walk.push({ x, z, hw, hd, rot: f.rot, top: f.y + top, tag: opts.tag, group: opts.group, below: opts.below });
}

function flame(e: FurnEnv, k: Kit, x: number, y: number, z: number, h = 0.06, color = '#ffae4a', wild = 0.8): void {
  addFlame(e.ctx, k.point(x, y, z), h, color, wild);
}

/**
 * LOOK: Tischdecke je nach Raum – Wohnhaus: Leinen mit rotem Läufer, Rathaus: dunkler Samt mit Goldborte,
 * Taverne: grober Läufer (nicht auf jedem Tisch). Liegt 4 mm über der Platte (Tischfläche bleibt gleich).
 */
function tableCloth(e: FurnEnv, f: F, L: number, D: number, H: number): void {
  const amb = e.def.ambient;
  const F = e.b2.fabricVC;
  const k = f.k.withDetail('detail');
  const o = { cast: false } as const;
  if (amb === 'home' || amb === 'hall') {
    const c = amb === 'home' ? '#ece6d8' : '#5a2232';
    const drop = amb === 'home' ? 0.24 : 0.3;
    k.boxB(F, L + 0.08, 0.006, D + 0.08, 0, H + 0.001, 0, { color: c, ...o });
    for (const sz of [-1, 1]) k.box(F, L + 0.08, drop, 0.006, 0, H + 0.004 - drop / 2, sz * (D / 2 + 0.043), { color: c, ...o });
    for (const sx of [-1, 1]) k.box(F, 0.006, drop, D + 0.08, sx * (L / 2 + 0.043), H + 0.004 - drop / 2, 0, { color: c, ...o });
    if (amb === 'home') {
      k.boxB(F, L * 0.42, 0.004, D + 0.09, 0, H + 0.006, 0, { color: '#a83a32', ...o });
      for (const sz of [-1, 1]) k.box(F, L * 0.42, drop + 0.04, 0.004, 0, H + 0.006 - (drop + 0.04) / 2, sz * (D / 2 + 0.047), { color: '#a83a32', ...o });
    } else {
      // Goldborte am Saum
      for (const sz of [-1, 1]) k.box(F, L + 0.09, 0.035, 0.008, 0, H + 0.004 - drop + 0.03, sz * (D / 2 + 0.046), { color: '#c8a040', ...o });
      for (const sx of [-1, 1]) k.box(F, 0.008, 0.035, D + 0.09, sx * (L / 2 + 0.046), H + 0.004 - drop + 0.03, 0, { color: '#c8a040', ...o });
    }
  } else if (amb === 'tavern' && f.rnd() < 0.6) {
    k.boxB(F, L * 0.9, 0.004, 0.36, 0, H + 0.001, 0, { color: '#c8b48a', ...o });
    for (const sx of [-1, 1]) k.box(F, 0.02, 0.006, 0.36, sx * L * 0.45, H + 0.003, 0, { color: '#8a3a2a', ...o });
  }
}

/** Kerze mit Halter, Fuß bei y */
function candleAt(e: FurnEnv, k: Kit, x: number, y: number, z: number, h = 0.13, holder = true): void {
  if (holder) {
    k.cylB(e.b2.brass, 0.05, 0.012, x, y, z, { seg: 10 });
    k.cylB(e.b2.brass, 0.018, 0.03, x, y + 0.012, z, { seg: 8 });
    k.part(GEO.torus(0.25, 4, 8, Math.PI), e.b2.brass, x + 0.05, y + 0.03, z, 0.025, 0.025, 0.025, { rz: -Math.PI / 2 });
  }
  const by = y + (holder ? 0.03 : 0);
  k.cylB(e.VC, 0.016, h, x, by, z, { color: '#f2e8cc', seg: 8 });
  k.sphere(e.VC, 0.02, 0.012, 0.02, x + 0.008, by + h * 0.7, z, { color: '#f6eed8', w: 6, h: 4 });
  waxDrips(e, k, x, by, z, 0.016, h);
  k.box(e.VC, 0.004, 0.012, 0.004, x, by + h + 0.006, z, { color: '#1a1410' });
  flame(e, k, x, by + h + 0.004, z, 0.055);
}

/** LOOK: Wachsläufer an der Kerze und erstarrte Wachspfütze am Fuß (Feinteile) */
function waxDrips(e: FurnEnv, k: Kit, x: number, y: number, z: number, r: number, h: number): void {
  const fk = k.withDetail('fine');
  const o = { color: '#f4ead2', cast: false, w: 5, h: 4 } as const;
  for (let i = 0; i < 3; i++) {
    const a = 0.7 + i * 2.1;
    const len = h * (0.25 + 0.2 * ((i * 7) % 3));
    fk.sphere(e.VC, r * 0.35, len / 2, r * 0.35, x + Math.cos(a) * r * 0.95, y + h - len / 2 - 0.004, z + Math.sin(a) * r * 0.95, o);
  }
  fk.sphere(e.VC, r * 2.1, 0.006, r * 1.8, x + r * 0.4, y + 0.002, z, { ...o, color: '#efe4c8' });
}

function jarAt(e: FurnEnv, k: Kit, x: number, y: number, z: number, h: number, r: number, color: string, glow = false): void {
  k.geo(GEO.lathe('jar', lp(0, 0, 0.9, 0, 1, 0.12, 1, 0.82, 0.72, 0.92, 0.72, 1, 0, 1), 10), glow ? e.b2.unlit : e.b2.gloss, x, y, z, r, h, r, { color });
  k.cylB(e.VC, r * 0.78, h * 0.12, x, y + h * 0.98, z, { color: '#9a7048', seg: 8 });
  if (!glow && h > 0.1) k.cyl(e.VC, r * 1.01, h * 0.28, x, y + h * 0.45, z, { color: '#e8dcbc', seg: 10, open: true });
}

function bottleAt(e: FurnEnv, k: Kit, x: number, y: number, z: number, h: number, color: string): void {
  k.geo(GEO.lathe('bottle', lp(0, 0, 0.9, 0, 1, 0.08, 1, 0.58, 0.45, 0.72, 0.32, 0.8, 0.32, 1, 0, 1), 8), e.b2.gloss, x, y, z, h * 0.22, h, h * 0.22, { color });
  k.cylB(e.VC, h * 0.075, h * 0.08, x, y + h * 0.97, z, { color: '#a07850', seg: 6 });
}

function mugAt(e: FurnEnv, k: Kit, x: number, y: number, z: number, ry = 0, pewter = false): void {
  const kk = k.at(x, y, z, ry);
  if (pewter) {
    kk.cylB(e.b2.metal, 0.045, 0.12, 0, 0, 0, { color: '#9a9ca0', seg: 10, top: 0.9 });
  } else {
    kk.cylB(e.W, 0.047, 0.125, 0, 0, 0, { color: WOOD.mid, seg: 10, top: 0.92 });
    for (const yy of [0.025, 0.1]) kk.cyl(e.b2.metal, 0.049, 0.012, 0, yy, 0, { color: '#4a4a4c', seg: 10, open: true });
  }
  kk.part(GEO.torus(0.22, 4, 8, Math.PI), pewter ? e.b2.metal : e.W, 0.05, 0.065, 0, 0.032, 0.035, 0.032, { rz: -Math.PI / 2, color: pewter ? '#9a9ca0' : WOOD.dark });
  kk.cylB(e.VC, 0.042, 0.012, 0, 0.11, 0, { color: '#f0e6cc', seg: 10 });
}

function bookRow(e: FurnEnv, k: Kit, x0: number, x1: number, y: number, z: number, depth: number, rnd: () => number, maxH = 0.3): void {
  const cols = ['#6a2a22', '#3a4a2a', '#2a3a5a', '#7a5a2a', '#4a2a3a', '#8a7a5a', '#5a3a22', '#2a4a4a', '#9a3a2a'];
  let x = x0;
  while (x < x1 - 0.03) {
    const r = rnd();
    if (r < 0.06) {
      x += 0.08 + rnd() * 0.12; // Lücke
      continue;
    }
    if (r < 0.14 && x1 - x > 0.3) {
      // liegender Stapel
      const n = 2 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i++) k.boxB(e.VC, 0.24, 0.045, depth * 0.85, x + 0.13, y + i * 0.046, z, { color: pick(rnd, cols), ry: (rnd() - 0.5) * 0.2 });
      x += 0.3;
      continue;
    }
    const w = 0.03 + rnd() * 0.04;
    const h = maxH * (0.7 + rnd() * 0.3);
    const c = pick(rnd, cols);
    const lean = r > 0.94 ? 0.25 : 0;
    k.boxB(e.VC, w, h, depth * (0.8 + rnd() * 0.15), x + w / 2 + (lean ? h * 0.12 : 0), y, z, { color: c, rz: -lean });
    if (rnd() < 0.5) k.boxB(e.VC, w + 0.002, 0.012, depth * 0.82, x + w / 2, y + h * 0.82, z, { color: '#c8a040' });
    x += w + 0.004;
  }
}

function shelfCase(e: FurnEnv, k: Kit, w: number, h: number, d: number, shelves: number[], color: string, back = true): void {
  const W = e.W;
  for (const sx of [-1, 1]) k.boxB(W, 0.045, h, d, (sx * (w - 0.045)) / 2, 0, 0, { color });
  if (back) k.boxB(W, w, h, 0.02, 0, 0, -d / 2 + 0.01, { color: shade(color, 0.8) });
  k.boxB(W, w + 0.06, 0.06, d + 0.04, 0, h, 0.01, { color: shade(color, 0.9) });
  k.boxB(W, w, 0.08, d, 0, 0, 0, { color: shade(color, 0.85) });
  for (const sy of shelves) k.boxB(W, w - 0.08, 0.03, d - 0.02, 0, sy, 0.0, { color });
}

function plankPanel(e: FurnEnv, k: Kit, w: number, h: number, x: number, y: number, z: number, color: string, ry = 0, n = 0): void {
  const kk = k.at(x, y, z, ry);
  const cnt = n || Math.max(2, Math.round(w / 0.16));
  const pw = w / cnt;
  for (let i = 0; i < cnt; i++) kk.boxB(e.W, pw - 0.006, h, 0.03, -w / 2 + pw * (i + 0.5), 0, (i % 2) * 0.003, { color: shade(color, 0.92 + ((i * 7) % 3) * 0.05) });
}

function invertedHalfCyl(): THREE.BufferGeometry {
  return GEO.custom('halfcylB', () => new THREE.CylinderGeometry(1, 1, 1, 12, 1, false, 0, Math.PI));
}

// ───────────────────────────── Builder ─────────────────────────────

const BUILDERS: Record<string, Builder> = {
  table(f, e) {
    const { k, s } = f;
    const L = 1.8 * s;
    const D = 0.9 * s;
    const H = 0.78;
    const wood = WOOD.oak;
    for (let i = 0; i < 4; i++) k.boxB(e.W, L, 0.055, D / 4 - 0.006, 0, H - 0.055, -D / 2 + D / 8 + (i * D) / 4, { color: shade(wood, 0.94 + (i % 2) * 0.08) });
    for (const sz of [-1, 1]) k.boxB(e.W, L - 0.25, 0.1, 0.04, 0, H - 0.155, sz * (D / 2 - 0.12), { color: WOOD.dark });
    for (const sx of [-1, 1]) {
      k.boxB(e.W, 0.04, 0.1, D - 0.25, sx * (L / 2 - 0.16), H - 0.155, 0, { color: WOOD.dark });
      for (const sz of [-1, 1]) k.cylB(e.W, 0.045, H - 0.055, sx * (L / 2 - 0.16), 0, sz * (D / 2 - 0.12), { color: WOOD.dark, seg: 8, top: 0.8 });
    }
    k.boxB(e.W, L - 0.3, 0.05, 0.05, 0, 0.14, 0, { color: WOOD.dark });
    tableCloth(e, f, L, D, H);
    col(e, f, 0, 0, L / 2, D / 2, H);
    surf(e, f, 0, 0, L / 2, D / 2, H);
  },

  table_round(f, e) {
    const { k, s } = f;
    const r = 0.55 * s;
    const H = 0.78;
    k.cylB(e.W, r, 0.05, 0, H - 0.05, 0, { color: WOOD.oak, seg: 18 });
    k.cylB(e.W, r * 0.92, 0.06, 0, H - 0.11, 0, { color: WOOD.dark, seg: 18, open: true });
    k.cylB(e.W, 0.07, H - 0.1, 0, 0.05, 0, { color: WOOD.dark, seg: 8 });
    for (let i = 0; i < 4; i++) k.boxB(e.W, 0.07, 0.07, r * 1.3, 0, 0, 0, { ry: (i * Math.PI) / 2 + Math.PI / 4, color: WOOD.dark });
    e.ctx.colliders.push(circleCol(f.x, f.z, r, f.y, f.y + H, 'furniture'));
    surf(e, f, 0, 0, r * 0.72, r * 0.72, H);
  },

  table_small(f, e) {
    const { k } = f;
    const H = 0.7;
    k.boxB(e.W, 0.62, 0.04, 0.5, 0, H - 0.04, 0, { color: WOOD.oak });
    k.boxB(e.W, 0.54, 0.12, 0.42, 0, H - 0.16, 0, { color: WOOD.mid });
    k.boxB(e.W, 0.3, 0.08, 0.01, 0, H - 0.14, 0.215, { color: shade(WOOD.mid, 1.1) });
    k.sphere(e.b2.brass, 0.015, 0.015, 0.015, 0, H - 0.1, 0.225);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.boxB(e.W, 0.04, H - 0.04, 0.04, sx * 0.27, 0, sz * 0.21, { color: WOOD.dark });
    k.geo(GEO.lathe('pitcher', lp(0, 0, 0.06, 0, 0.08, 0.06, 0.07, 0.14, 0.045, 0.19, 0.06, 0.22, 0, 0.22), 10), e.b2.gloss, -0.12, H, 0.02, 1, 1, 1, { color: '#e0d8c8' });
    k.geo(GEO.lathe('basin', lp(0, 0, 0.08, 0, 0.16, 0.06, 0.17, 0.07, 0, 0.03), 12), e.b2.gloss, 0.12, H, 0, 1, 1, 1, { color: '#d8d0c0' });
    col(e, f, 0, 0, 0.31, 0.25, H);
    surf(e, f, 0, 0, 0.31, 0.25, H);
  },

  chair(f, e) {
    const { k } = f;
    const c = WOOD.mid;
    k.boxB(e.W, 0.44, 0.04, 0.42, 0, 0.41, 0, { color: shade(c, 1.08) });
    for (const sx of [-1, 1]) {
      k.boxB(e.W, 0.04, 0.41, 0.04, sx * 0.19, 0, 0.18, { color: WOOD.dark });
      k.boxB(e.W, 0.045, 0.98, 0.045, sx * 0.19, 0, -0.18, { color: WOOD.dark });
      k.sphere(e.W, 0.028, 0.028, 0.028, sx * 0.19, 1.0, -0.18, { color: WOOD.dark });
    }
    k.boxB(e.W, 0.34, 0.1, 0.025, 0, 0.82, -0.18, { color: c });
    k.boxB(e.W, 0.34, 0.06, 0.025, 0, 0.62, -0.18, { color: c });
    k.boxB(e.W, 0.36, 0.03, 0.03, 0, 0.15, 0, { color: WOOD.dark });
    for (const sx of [-1, 1]) k.boxB(e.W, 0.03, 0.03, 0.36, sx * 0.19, 0.15, 0, { color: WOOD.dark });
  },

  stool(f, e) {
    const { k } = f;
    k.cylB(e.W, 0.17, 0.05, 0, 0.4, 0, { color: WOOD.oak, seg: 12 });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.3;
      k.rod(e.W, Math.cos(a) * 0.1, 0.41, Math.sin(a) * 0.1, Math.cos(a) * 0.18, 0, Math.sin(a) * 0.18, 0.032, { color: WOOD.dark, seg: 6 });
    }
    k.part(GEO.torus(0.12, 4, 12), e.W, 0, 0.16, 0, 0.14, 0.14, 0.14, { rx: Math.PI / 2, color: WOOD.dark });
  },

  bench(f, e) {
    const { k, s } = f;
    const L = 1.7 * s;
    k.boxB(e.W, L, 0.05, 0.32, 0, 0.4, 0, { color: WOOD.oak });
    for (const sx of [-1, 1]) {
      k.boxB(e.W, 0.05, 0.4, 0.26, sx * (L / 2 - 0.18), 0, 0, { color: WOOD.dark });
      k.boxB(e.W, 0.08, 0.05, 0.32, sx * (L / 2 - 0.18), 0, 0, { color: WOOD.dark });
    }
    k.boxB(e.W, L - 0.4, 0.06, 0.04, 0, 0.18, 0, { color: WOOD.dark });
  },

  pew(f, e) {
    const { k, s } = f;
    const L = 3.0 * s;
    const c = '#8a5c3a';
    k.boxB(e.W, L, 0.05, 0.42, 0, 0.4, 0.02, { color: shade(c, 1.1) });
    k.box(e.W, L, 0.5, 0.04, 0, 0.72, -0.2, { color: c, rx: -0.12 });
    k.box(e.W, L, 0.06, 0.07, 0, 0.98, -0.23, { color: shade(c, 0.85) });
    for (const sx of [-1, 1]) {
      const kk = k.at(sx * (L / 2 + 0.02), 0, -0.02);
      kk.boxB(e.W, 0.06, 0.88, 0.56, 0, 0, 0, { color: shade(c, 0.85) });
      kk.part(invertedHalfCyl(), e.W, 0, 0.88, -0.06, 0.16, 0.06, 0.16, { rz: Math.PI / 2, color: shade(c, 0.85) });
    }
    for (let i = 0; i < 4; i++) k.boxB(e.W, 0.05, 0.4, 0.05, -L / 2 + 0.5 + (i * (L - 1)) / 3, 0, 0.0, { color: shade(c, 0.75) });
    // Kniebank hinten (für die Reihe dahinter)
    k.boxB(e.W, L - 0.1, 0.06, 0.16, 0, 0.14, -0.42, { color: shade(c, 0.9) });
    for (const sx of [-1, 1]) k.boxB(e.W, 0.04, 0.14, 0.04, sx * (L / 2 - 0.2), 0, -0.42, { color: shade(c, 0.75) });
    k.boxB(e.W, L, 0.04, 0.2, 0, 0.08, 0.0, { color: shade(c, 0.75) });
    if (f.rnd() < 0.4) k.boxB(e.VC, 0.14, 0.035, 0.2, (f.rnd() - 0.5) * L * 0.6, 0.45, 0.05, { color: '#5a2a22' });
  },

  bed(f, e) {
    buildBed(f, e, 1.0);
  },
  bed_double(f, e) {
    buildBed(f, e, 1.65);
  },

  shelf(f, e) {
    const { k, rnd } = f;
    const w = 1.2;
    const h = 0.86;
    const d = 0.42;
    shelfCase(e, k, w, h, d, [0.32], WOOD.mid);
    // Geschirr
    for (let i = 0; i < 4; i++) k.geo(GEO.lathe('bowl2', lp(0, 0, 0.05, 0, 0.09, 0.04, 0.1, 0.07, 0, 0.03), 10), e.b2.gloss, -0.42 + i * 0.27, 0.35, 0.02, 1, 1, 1, { color: pick(rnd, ['#d8cdb8', '#b8643a', '#7a8a9a']) });
    for (let i = 0; i < 3; i++) k.geo(GEO.lathe('crock', lp(0, 0, 0.09, 0, 0.11, 0.1, 0.09, 0.18, 0.07, 0.2, 0, 0.2), 10), e.b2.gloss, -0.35 + i * 0.35, 0.08, 0.02, 1, 1, 1, { color: pick(rnd, ['#8a5a3a', '#a07850', '#6a6a5a']) });
    for (let i = 0; i < 3; i++) k.cylB(e.b2.gloss, 0.12, 0.012, -0.35 + i * 0.3, h + 0.13, -0.12, { rx: Math.PI / 2 - 0.25, color: '#e8e0cc', seg: 16 });
    k.geo(GEO.lathe('pitcher', lp(0, 0, 0.06, 0, 0.08, 0.06, 0.07, 0.14, 0.045, 0.19, 0.06, 0.22, 0, 0.22), 10), e.b2.gloss, 0.42, h + 0.06, 0.05, 1, 1, 1, { color: '#3a5a8a' });
    col(e, f, 0, 0, w / 2, d / 2, h);
    surf(e, f, 0, 0, w / 2, d / 2, h + 0.06);
  },

  bookshelf(f, e) {
    const { k, rnd, s } = f;
    const w = 1.4 * s;
    const h = 2.1;
    const d = 0.38;
    const shelves = [0.5, 0.92, 1.34, 1.74];
    shelfCase(e, k, w, h, d, shelves, '#6a4a30');
    bookRow(e, k, -w / 2 + 0.05, w / 2 - 0.05, 0.08, 0.02, d, rnd, 0.36);
    for (const sy of shelves.slice(0, 3)) bookRow(e, k, -w / 2 + 0.05, w / 2 - 0.05, sy + 0.03, 0.02, d, rnd, 0.32);
    bookRow(e, k, -w / 2 + 0.05, 0.1, 1.77, 0.02, d, rnd, 0.28);
    k.cyl(e.VC, 0.04, 0.3, 0.35, 1.81, 0.02, { rz: Math.PI / 2, color: '#e8dcb8', seg: 8 });
    k.cyl(e.VC, 0.035, 0.28, 0.3, 1.88, 0.0, { rz: Math.PI / 2, ry: 0.2, color: '#e0d4b0', seg: 8 });
    k.geo(GEO.lathe('globeStand', lp(0, 0, 0.08, 0, 0.03, 0.04, 0.03, 0.12, 0, 0.12), 8), e.b2.brass, -0.3, h + 0.06, 0, 1, 1, 1);
    k.sphere(e.b2.gloss, 0.11, 0.11, 0.11, -0.3, h + 0.29, 0, { color: '#5a7a9a' });
    col(e, f, 0, 0, w / 2, d / 2, h);
  },

  goods_shelf(f, e) {
    const { k, rnd, s } = f;
    const w = 2.0 * s;
    const h = 2.2;
    const d = 0.5;
    const shelves = [0.55, 1.05, 1.55];
    shelfCase(e, k, w, h, d, shelves, '#8a6440');
    // unten: Säcke & Fässchen
    let x = -w / 2 + 0.25;
    while (x < w / 2 - 0.2) {
      if (rnd() < 0.5) {
        k.geo(GEO.lathe('sack', lp(0, 0, 0.22, 0.02, 0.27, 0.15, 0.26, 0.38, 0.2, 0.5, 0.1, 0.56, 0.12, 0.64, 0, 0.66), 10), e.b2.fabricVC, x, 0.08, 0.02, 0.6, 0.62, 0.6, { color: pick(rnd, ['#c8b08a', '#d8c8a0', '#b89a70']) });
        x += 0.34;
      } else {
        k.geo(GEO.lathe('keg', lp(0, 0, 0.12, 0, 0.145, 0.15, 0.12, 0.3, 0, 0.3), 12), e.W, x, 0.08, 0.02, 1.1, 1.3, 1.1, { color: '#9a6a40' });
        x += 0.34;
      }
    }
    // Ebene 1: Gläser & Kistchen
    x = -w / 2 + 0.1;
    while (x < w / 2 - 0.12) {
      const r = rnd();
      if (r < 0.55) {
        const jr = 0.05 + rnd() * 0.03;
        jarAt(e, k, x + jr, 0.585, (rnd() - 0.5) * 0.15, 0.14 + rnd() * 0.1, jr, pick(rnd, ['#c8a050', '#a0503a', '#7a9a5a', '#d8d0b0', '#8a6a9a', '#c87a3a']));
        x += jr * 2 + 0.03;
      } else {
        k.boxB(e.W, 0.24, 0.16, 0.3, x + 0.12, 0.585, 0, { color: pick(rnd, ['#b89a6a', '#a8845a']) });
        x += 0.28;
      }
    }
    // Ebene 2: Stoffe, Seil, Laterne, Töpfe
    x = -w / 2 + 0.1;
    let i = 0;
    while (x < w / 2 - 0.15) {
      const t = i++ % 4;
      if (t === 0) {
        for (let j = 0; j < 3; j++) k.boxB(e.b2.fabricVC, 0.3, 0.06, 0.32, x + 0.15, 1.085 + j * 0.06, 0, { color: pick(rnd, ['#8a2a3a', '#2a5a8a', '#4a7a3a', '#c8a040', '#e0d8c0']), ry: (rnd() - 0.5) * 0.1 });
        x += 0.36;
      } else if (t === 1) {
        for (let j = 0; j < 3; j++) k.part(GEO.torus(0.22, 4, 12), e.VC, x + 0.14, 1.11 + j * 0.035, 0, 0.12, 0.12, 0.12, { rx: Math.PI / 2, color: '#b8985a' });
        x += 0.3;
      } else if (t === 2) {
        k.cylB(e.b2.metal, 0.07, 0.04, x + 0.08, 1.085, 0, { seg: 6, color: '#3a3a3c' });
        k.cylB(e.mats.lanternGlass, 0.06, 0.16, x + 0.08, 1.125, 0, { seg: 6 });
        k.cylB(e.b2.metal, 0.08, 0.06, x + 0.08, 1.285, 0, { seg: 6, top: 0.3, color: '#3a3a3c' });
        x += 0.2;
      } else {
        k.geo(GEO.lathe('pot', lp(0, 0, 0.1, 0, 0.13, 0.05, 0.13, 0.13, 0.12, 0.14, 0, 0.14), 12), e.b2.metal, x + 0.14, 1.085, 0, 1, 1, 1, { color: '#b87a4a' });
        x += 0.3;
      }
    }
    // Ebene 3: Körbe, Flaschen, Werkzeug
    x = -w / 2 + 0.12;
    while (x < w / 2 - 0.15) {
      const r = rnd();
      if (r < 0.35) {
        k.geo(GEO.lathe('basketS', lp(0.12, 0, 0.16, 0.04, 0.18, 0.16, 0.17, 0.17, 0.14, 0.03, 0, 0.03), 10), e.b2.woodDS, x + 0.17, 1.585, 0, 1, 1, 1, { color: '#c8a068' });
        x += 0.38;
      } else if (r < 0.7) {
        for (let j = 0; j < 3; j++) bottleAt(e, k, x + 0.05 + j * 0.08, 1.585, (rnd() - 0.5) * 0.1, 0.24 + rnd() * 0.06, pick(rnd, ['#3a5a3a', '#5a3a1a', '#7a8a6a', '#4a2a1a']));
        x += 0.28;
      } else {
        k.rod(e.W, x + 0.05, 1.6, 0.1, x + 0.2, 2.08, -0.05, 0.025, { color: WOOD.mid, seg: 5 });
        k.box(e.b2.metal, 0.03, 0.14, 0.2, x + 0.2, 2.05, -0.05, { color: '#6a6c70' });
        k.rod(e.W, x + 0.15, 1.6, 0.1, x + 0.28, 2.0, -0.05, 0.025, { color: WOOD.mid, seg: 5 });
        x += 0.36;
      }
    }
    // obendrauf
    k.boxB(e.W, 0.4, 0.25, 0.35, -w / 4, h + 0.06, 0, { color: '#b89a6a' });
    k.geo(GEO.lathe('basketS', lp(0.12, 0, 0.16, 0.04, 0.18, 0.16, 0.17, 0.17, 0.14, 0.03, 0, 0.03), 10), e.b2.woodDS, w / 4, h + 0.06, 0, 1.2, 1.2, 1.2, { color: '#c8a068' });
    col(e, f, 0, 0, w / 2, d / 2, h);
  },

  jar_shelf(f, e) {
    const { k, rnd, s } = f;
    const w = 1.8 * s;
    const h = 2.0;
    const d = 0.4;
    const shelves = [0.42, 0.8, 1.18, 1.56];
    shelfCase(e, k, w, h, d, shelves, '#7a5434');
    const cols = ['#c83a3a', '#3a8a4a', '#3a6ac8', '#d8a030', '#8a4ab8', '#e8e0c0', '#4ab8a8', '#c86a2a', '#9ac85a'];
    for (const sy of [0.08, ...shelves]) {
      let x = -w / 2 + 0.07;
      while (x < w / 2 - 0.1) {
        const r = 0.04 + rnd() * 0.035;
        const hh = 0.1 + rnd() * 0.16;
        const glow = rnd() < 0.12;
        jarAt(e, k, x + r, sy + 0.03, (rnd() - 0.5) * 0.12, hh, r, pick(rnd, cols), glow);
        x += r * 2 + 0.02 + rnd() * 0.03;
      }
    }
    // Kräuterbündel an der Oberkante
    for (let i = 0; i < 5; i++) {
      const x = -w / 2 + 0.2 + i * ((w - 0.4) / 4);
      herbBundle(e, k, x, h + 0.02, d / 2 + 0.03, rnd, 0.3);
    }
    col(e, f, 0, 0, w / 2, d / 2, h);
  },

  bottle_shelf(f, e) {
    const { k, rnd, s } = f;
    const w = 2.6 * s;
    const h = 2.15;
    const d = 0.36;
    shelfCase(e, k, w, h, d, [0.88, 1.3, 1.7], '#6a4428');
    // Unterschrank mit Türen
    for (let i = 0; i < 4; i++) {
      const x = -w / 2 + 0.06 + (i + 0.5) * ((w - 0.12) / 4);
      k.boxB(e.W, (w - 0.12) / 4 - 0.03, 0.7, 0.02, x, 0.1, d / 2, { color: '#7a5030' });
      k.boxB(e.W, (w - 0.12) / 4 - 0.12, 0.55, 0.012, x, 0.175, d / 2 + 0.012, { color: '#6a4428' });
      k.sphere(e.b2.brass, 0.018, 0.018, 0.018, x + (i % 2 ? -1 : 1) * 0.2, 0.5, d / 2 + 0.03);
    }
    const bcols = ['#2a4a2a', '#5a3010', '#7a2020', '#c8b880', '#3a2a10', '#4a6a3a', '#8a5a20'];
    for (const sy of [0.91, 1.33]) {
      let x = -w / 2 + 0.08;
      while (x < w / 2 - 0.08) {
        const hh = 0.24 + rnd() * 0.1;
        bottleAt(e, k, x + 0.04, sy, (rnd() - 0.5) * 0.12, hh, pick(rnd, bcols));
        x += 0.085 + rnd() * 0.03;
      }
    }
    // oben Krüge
    for (let i = 0; i < 9; i++) mugAt(e, k, -w / 2 + 0.18 + i * ((w - 0.36) / 8), 1.73, 0.0, rnd() * 6, i % 3 === 0);
    // kleine Fässchen obendrauf
    for (let i = 0; i < 3; i++) {
      const kk = k.at(-0.8 + i * 0.8, h + 0.06 + 0.16, 0, Math.PI / 2, 1, 0, Math.PI / 2).at(0, -0.17, 0);
      kk.geo(GEO.lathe('keg', lp(0, 0, 0.12, 0, 0.145, 0.15, 0.12, 0.3, 0, 0.3), 12), e.W, 0, 0, 0, 1.1, 1.15, 1.1, { color: '#9a6a40' });
    }
    // Haken mit Krügen an der Unterkante des untersten Bords
    for (let i = 0; i < 6; i++) k.part(GEO.torus(0.2, 4, 8), e.b2.metal, -0.9 + i * 0.36, 0.86, d / 2 - 0.04, 0.02, 0.02, 0.02, { color: '#3a3a3a' });
    col(e, f, 0, 0, w / 2, d / 2, h);
  },

  keg_rack(f, e) {
    const { k } = f;
    const W = e.W;
    for (const sx of [-1, 1]) {
      k.boxB(W, 0.08, 1.35, 0.08, sx * 0.75, 0, -0.35, { color: WOOD.dark });
      k.boxB(W, 0.08, 1.35, 0.08, sx * 0.75, 0, 0.35, { color: WOOD.dark });
      k.boxB(W, 0.08, 0.08, 0.78, sx * 0.75, 0.25, 0, { color: WOOD.dark });
      k.boxB(W, 0.08, 0.08, 0.78, sx * 0.75, 0.88, 0, { color: WOOD.dark });
    }
    for (const yy of [0.3, 0.93]) for (const sz of [-1, 1]) k.boxB(W, 1.58, 0.06, 0.06, 0, yy, sz * 0.25, { color: WOOD.mid });
    const kegs: [number, number, number][] = [[-0.38, 0.36, 0.95], [0.38, 0.36, 0.95], [0, 0.99, 0.85]];
    for (const [x, y, sc] of kegs) {
      const kk = k.at(x, y + 0.28 * sc, -0.42 * sc, 0, sc, Math.PI / 2);
      kk.geo(staveLatheGeo('barrel', BARREL_PROFILE, '#9a6a40'), W, 0, 0, 0, 1, 1, 1, { keepColors: true });
      for (const yy of [0.1, 0.3, 0.6, 0.8]) kk.cyl(e.b2.metal, 0.25 + 0.05 * Math.sin((yy / 0.9) * Math.PI) + 0.006, 0.03, 0, yy, 0, { seg: 14, open: true, color: '#3e3c3a' });
      // Zapfhahn
      k.cyl(e.b2.brass, 0.022, 0.12, x, y + 0.2 * sc, 0.5 * sc, { rx: Math.PI / 2, seg: 8 });
      k.box(e.b2.brass, 0.02, 0.08, 0.02, x, y + 0.24 * sc, 0.55 * sc, {});
    }
    col(e, f, 0, 0, 0.82, 0.45, 1.4);
  },

  barrel(f, e) {
    const { k } = f;
    const v = (f.f.variant ?? 0) % 3;
    barrel(e, k, 0, 0, 0, v !== 2);
    if (v === 1) {
      k.geo(GEO.lathe('bucket', lp(0, 0, 0.12, 0, 0.15, 0.22, 0.14, 0.22, 0.11, 0.02, 0, 0.02), 10), e.b2.woodDS, 0.05, 0.93, 0.02, 1, 1, 1, { color: WOOD.light });
    } else if (v === 2) {
      k.cylB(e.b2.waterStill, 0.245, 0.01, 0, 0.82, 0, { seg: 14 });
      k.rod(e.W, 0.1, 0.5, 0.0, 0.28, 1.1, 0.12, 0.025, { color: WOOD.mid, seg: 5 });
    }
    ccol(e, f, 0, 0, 0.32, 0.92);
    surf(e, f, 0, 0, 0.2, 0.2, 0.93);
  },

  crate(f, e) {
    const { k, s } = f;
    crate(e, k, 0, 0, 0, 0.7 * s);
    col(e, f, 0, 0, 0.36 * s, 0.36 * s, 0.7 * s);
    surf(e, f, 0, 0, 0.3 * s, 0.3 * s, 0.7 * s);
  },

  sack(f, e) {
    const { k } = f;
    const open = (f.f.variant ?? 0) % 2 === 1;
    if (open) {
      k.geo(GEO.lathe('sackOpen', lp(0, 0, 0.24, 0.02, 0.28, 0.2, 0.26, 0.48, 0.28, 0.54, 0.25, 0.55), 12), e.b2.fabricVC, 0, 0, 0, 1, 1, 1, { color: '#c8b08a' });
      k.part(GEO.hemi(12, 4), e.VC, 0, 0.48, 0, 0.25, 0.07, 0.25, { color: '#d8b860' });
      k.geo(GEO.lathe('scoop', lp(0, 0, 0.05, 0, 0.06, 0.05, 0, 0.05), 8), e.W, 0.05, 0.53, 0.05, 1, 1, 1, { color: WOOD.light, rz: 0.4 });
    } else {
      k.geo(GEO.lathe('sack', lp(0, 0, 0.22, 0.02, 0.27, 0.15, 0.26, 0.38, 0.2, 0.5, 0.1, 0.56, 0.12, 0.64, 0, 0.66), 10), e.b2.fabricVC, 0, 0, 0, 1, 1, 1, { color: '#c8b08a' });
      k.part(GEO.torus(0.3, 4, 10), e.VC, 0, 0.56, 0, 0.1, 0.1, 0.1, { rx: Math.PI / 2, color: '#6a5034' });
    }
  },

  counter(f, e) {
    const { k, s } = f;
    const L = 2.6 * s;
    const D = 0.65;
    const H = 1.02;
    k.boxB(e.W, L + 0.1, 0.06, D + 0.1, 0, H - 0.06, 0.03, { color: '#a07448' });
    plankPanel(e, k, L, H - 0.1, 0, 0.04, D / 2 - 0.02, '#8a6440');
    for (let i = 0; i <= 4; i++) k.boxB(e.W, 0.07, H - 0.08, 0.04, -L / 2 + (i * L) / 4, 0.02, D / 2 + 0.01, { color: WOOD.dark });
    k.boxB(e.W, L + 0.04, 0.08, 0.05, 0, 0, D / 2 + 0.01, { color: WOOD.dark });
    for (const sx of [-1, 1]) k.boxB(e.W, 0.04, H - 0.06, D, sx * (L / 2 - 0.02), 0, 0, { color: '#8a6440' });
    k.boxB(e.W, L - 0.1, 0.03, D - 0.1, 0, 0.45, -0.02, { color: '#8a6440' });
    // Ware unter der Theke (Händlerseite)
    for (let i = 0; i < 4; i++) k.boxB(e.W, 0.3, 0.18, 0.3, -L / 2 + 0.4 + i * 0.6, 0.48, -0.1, { color: pick(f.rnd, ['#b89a6a', '#a8845a']) });
    // auf der Theke: Kontorbuch, Tintenfass, Münzen
    k.boxB(e.b2.paper, 0.4, 0.02, 0.3, -0.7, H, -0.05, { uv: 'keep', ry: 0.2 });
    k.cylB(e.b2.gloss, 0.03, 0.05, -0.38, H, -0.15, { color: '#1a1a2a', seg: 8 });
    k.rod(e.VC, -0.38, H + 0.04, -0.15, -0.32, H + 0.22, -0.2, 0.006, { color: '#f0f0ea', seg: 3 });
    for (let i = 0; i < 5; i++) k.cylB(e.b2.metal, 0.018, 0.005, -0.1 + (i % 3) * 0.04, H + Math.floor(i / 3) * 0.005, 0.1, { color: '#d8b040', seg: 8 });
    jarAt(e, k, -1.05, H, 0.05, 0.2, 0.07, '#d8a050');
    jarAt(e, k, -0.92, H, 0.12, 0.15, 0.055, '#a83a2a');
    col(e, f, 0, 0, L / 2 + 0.05, D / 2 + 0.05, H);
    surf(e, f, 0, 0.03, L / 2, D / 2, H);
  },

  bar_counter(f, e) {
    const { k, s } = f;
    const L = 3.5 * s;
    const D = 0.72;
    const H = 1.08;
    k.boxB(e.W, L + 0.12, 0.07, D + 0.12, 0, H - 0.07, 0.03, { color: '#7a4a2a' });
    plankPanel(e, k, L, H - 0.12, 0, 0.05, D / 2 - 0.02, '#8a5634');
    for (let i = 0; i <= 6; i++) k.boxB(e.W, 0.08, H - 0.1, 0.05, -L / 2 + (i * L) / 6, 0.02, D / 2 + 0.01, { color: '#5a3a22' });
    k.boxB(e.W, L + 0.06, 0.1, 0.06, 0, 0, D / 2 + 0.01, { color: '#4a3020' });
    k.boxB(e.W, L + 0.06, 0.06, 0.06, 0, H - 0.16, D / 2 + 0.02, { color: '#5a3a22' });
    for (const sx of [-1, 1]) k.boxB(e.W, 0.05, H - 0.07, D, sx * (L / 2 - 0.02), 0, 0, { color: '#8a5634' });
    // Fußleiste aus Messing
    k.cyl(e.b2.brass, 0.022, L, 0, 0.16, D / 2 + 0.16, { rz: Math.PI / 2, seg: 8 });
    for (let i = 0; i < 4; i++) k.rod(e.b2.brass, -L / 2 + 0.3 + (i * (L - 0.6)) / 3, 0.16, D / 2 + 0.16, -L / 2 + 0.3 + (i * (L - 0.6)) / 3, 0.3, D / 2 + 0.03, 0.015, { seg: 5 });
    // Bord unter der Theke (Wirtseite)
    k.boxB(e.W, L - 0.12, 0.03, D - 0.2, 0, 0.5, -0.06, { color: '#7a4a2a' });
    for (let i = 0; i < 10; i++) mugAt(e, k, -L / 2 + 0.2 + i * ((L - 0.4) / 9), 0.53, -0.12, i, i % 4 === 0);
    // Zapfanlage
    const tk = k.at(0.6, H, -0.12);
    tk.boxB(e.W, 0.5, 0.06, 0.2, 0, 0, 0, { color: '#5a3a22' });
    for (const x of [-0.12, 0.12]) {
      tk.cylB(e.b2.brass, 0.025, 0.36, x, 0.06, 0, { seg: 8 });
      tk.cyl(e.b2.brass, 0.018, 0.12, x, 0.36, 0.06, { rx: Math.PI / 2, seg: 8 });
      tk.boxB(e.W, 0.03, 0.14, 0.03, x, 0.42, 0.0, { color: '#2a1a10' });
    }
    // Krüge, Lappen, Tablett
    mugAt(e, k, -0.4, H, 0.12, 0.3);
    mugAt(e, k, -0.25, H, 0.2, 1.2);
    mugAt(e, k, 1.2, H, 0.15, 2.0, true);
    k.boxB(e.b2.fabricVC, 0.25, 0.015, 0.18, -1.1, H, 0.05, { color: '#d8d0c0', ry: 0.4 });
    k.cylB(e.b2.metal, 0.2, 0.015, 1.4, H, -0.05, { color: '#9a9ca0', seg: 14 });
    bottleAt(e, k, 1.45, H + 0.015, -0.05, 0.28, '#5a3010');
    col(e, f, 0, 0, L / 2 + 0.06, D / 2 + 0.06, H);
    surf(e, f, 0, 0.03, L / 2, D / 2, H);
  },

  platform_step(f, e) {
    const { k } = f;
    k.boxB(e.W, 1.6, 0.42, 0.8, 0, 0, 0, { color: '#8a6440' });
    for (let i = 0; i < 5; i++) k.boxB(e.W, 1.62, 0.025, 0.16, 0, 0.42, -0.32 + i * 0.16, { color: shade('#a07448', 0.93 + (i % 2) * 0.08) });
    k.boxB(e.W, 1.0, 0.21, 0.3, 0, 0, -0.55, { color: '#7a5434' });
    k.boxB(e.W, 1.02, 0.02, 0.32, 0, 0.21, -0.55, { color: '#a07448' });
    surf(e, f, 0, 0, 0.8, 0.4, 0.44);
    // begehbar: Tritt vorne, darüber das Podest
    const group = `platform:${e.areaId}:${f.f.pos[0]},${f.f.pos[1]}`;
    walk(e, f, 0, -0.55, 0.5, 0.15, 0.23, { tag: 'step', group });
    walk(e, f, 0, 0, 0.8, 0.4, 0.445, { tag: 'platform', group });
  },

  fireplace(f, e) {
    buildFireplace(f, e);
  },

  cooking_pot(f, e) {
    // Dreibein mit Kessel; steht auf der Herdplatte, falls ein Kamin daneben ist
    const nearFire = e.def.furniture.some((o) => o.type === 'fireplace' && Math.hypot(o.pos[0] - f.x, o.pos[1] - f.z) < 1.3);
    const base = nearFire ? 0.15 : 0;
    const k = f.k.at(0, base, 0);
    const M = e.b2.metal;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      k.rod(M, Math.cos(a) * 0.42, 0, Math.sin(a) * 0.42, 0, 1.0, 0, 0.022, { color: '#2a2a2c', seg: 5 });
    }
    k.rod(M, 0, 1.0, 0, 0, 0.66, 0, 0.008, { color: '#3a3a3c', seg: 4 });
    k.part(GEO.torus(0.06, 4, 14, Math.PI), M, 0, 0.62, 0, 0.2, 0.2, 0.2, { color: '#2a2a2c' });
    k.geo(GEO.lathe('cookpot', lp(0, 0, 0.12, 0.0, 0.2, 0.06, 0.22, 0.18, 0.2, 0.3, 0.21, 0.32, 0.18, 0.31, 0.17, 0.2, 0, 0.18), 16), M, 0, 0.32, 0, 1, 1, 1, { color: '#26262a' });
    k.cylB(e.VC, 0.19, 0.01, 0, 0.6, 0, { color: '#8a4a22', seg: 14 });
    for (let i = 0; i < 4; i++) k.sphere(e.VC, 0.025, 0.012, 0.025, Math.cos(i * 1.7) * 0.09, 0.612, Math.sin(i * 1.7) * 0.09, { color: i % 2 ? '#d89040' : '#6a8a3a' });
    k.rod(e.W, 0.05, 0.6, 0.05, 0.22, 0.95, 0.15, 0.02, { color: WOOD.mid, seg: 5 });
    // Glut & kleine Flammen darunter
    k.cylB(e.b2.ember('#ff5a18', 2.6), 0.2, 0.03, 0, 0.0, 0, { seg: 10 });
    for (let i = 0; i < 5; i++) k.geo(rockGeo(60 + i, 0, 0.3), e.b2.soot, Math.cos(i * 1.3) * 0.17, 0.04, Math.sin(i * 1.3) * 0.17, 0.07, 0.04, 0.06);
    useEmbers(e.ctx);
    addFire(e.ctx, k.point(0, 0.03, 0), 0.36, '#ff8a2a', 0.8, 3);
    addSteam(e.ctx, k.point(0, 0.65, 0), 0.25, 1.3, 8);
  },

  anvil(f, e) {
    const { k } = f;
    k.cylB(e.W, 0.28, 0.5, 0, 0, 0, { color: '#7a5a3e', seg: 10 });
    for (let i = 0; i < 3; i++) k.part(GEO.torus(0.04, 4, 14), e.b2.metal, 0, 0.1 + i * 0.15, 0, 0.285, 0.285, 0.285, { rx: Math.PI / 2, color: '#3a3a3a' });
    anvilAt(e, k, 0, 0.5, 0);
    k.rod(e.W, -0.05, 0.84, 0.05, 0.25, 0.85, 0.12, 0.025, { color: WOOD.mid, seg: 5 });
    k.box(e.b2.metal, 0.06, 0.07, 0.12, 0.27, 0.86, 0.12, { color: '#3a3a3c' });
    k.box(e.b2.ember('#ff7a28', 1.8), 0.16, 0.012, 0.03, -0.05, 0.83, -0.02, {});
    col(e, f, 0, 0, 0.4, 0.2, 0.85);
  },

  forge(f, e) {
    const { k } = f;
    const S = e.b2.stoneVC;
    const brick = '#8a6a5a';
    const Wd = 2.0;
    const D = 1.5;
    k.boxB(S, Wd, 0.82, D, 0, 0, 0, { color: brick, uvScale: 1.2 });
    k.boxB(S, Wd + 0.08, 0.1, D + 0.08, 0, 0.82, 0, { color: shade(brick, 0.8) });
    k.boxB(e.b2.soot, 1.0, 0.02, 0.75, 0, 0.9, 0.05, {});
    // Glutbett & Kohle
    k.boxB(e.b2.ember('#ff5a10', 2.8), 0.8, 0.05, 0.55, 0, 0.9, 0.05, {});
    const r = f.rnd;
    for (let i = 0; i < 18; i++) k.geo(rockGeo(20 + (i % 8), 0, 0.3), i % 3 ? e.b2.soot : e.b2.ember('#ff7a20', 2.0), (r() - 0.5) * 0.85, 0.95, 0.05 + (r() - 0.5) * 0.55, 0.06, 0.04, 0.06);
    useEmbers(e.ctx);
    addFire(e.ctx, k.point(0, 0.93, 0.05), 0.55, '#ff7a28', 1.3, 7);
    // Esse/Rauchfang
    const hoodB = 1.75;
    const hoodT = 2.65;
    const g = GEO.custom('hood', () => new THREE.CylinderGeometry(0.42, 1, 1, 4, 1, true));
    k.geo(g, e.b2.stoneVC, 0, (hoodB + hoodT) / 2, 0, (Wd + 0.2) / Math.SQRT2, hoodT - hoodB, (D + 0.1) / Math.SQRT2, { ry: Math.PI / 4, color: '#5a4a42' });
    k.boxB(e.b2.metal, Wd + 0.24, 0.08, 0.06, 0, hoodB - 0.08, D / 2 + 0.06, { color: '#2a2a2c' });
    k.boxB(S, 0.8, e.spring - hoodT, 0.65, 0, hoodT, -0.1, { color: '#5a4a42' });
    for (const sx of [-1, 1]) k.boxB(S, 0.22, hoodB, 0.4, sx * (Wd / 2 - 0.11), 0.9, -D / 2 + 0.2, { color: shade(brick, 0.9) });
    // Werkzeuge am Rauchfang
    for (let i = 0; i < 3; i++) {
      const x = 0.6 + i * 0.12;
      k.rod(e.b2.metal, x, hoodB - 0.08, D / 2 + 0.09, x + 0.02, hoodB - 0.75, D / 2 + 0.12, 0.012, { color: '#2a2a2c', seg: 4 });
    }
    // Kohleneimer
    k.geo(GEO.lathe('bucket', lp(0, 0, 0.12, 0, 0.15, 0.22, 0.14, 0.22, 0.11, 0.02, 0, 0.02), 10), e.b2.metal, -Wd / 2 + 0.2, 0, D / 2 + 0.25, 1.3, 1.3, 1.3, { color: '#3a3a3a' });
    for (let i = 0; i < 5; i++) k.geo(rockGeo(30 + i, 0, 0.3), e.b2.soot, -Wd / 2 + 0.2 + (r() - 0.5) * 0.12, 0.27, D / 2 + 0.25 + (r() - 0.5) * 0.12, 0.05, 0.04, 0.05);
    col(e, f, 0, 0, Wd / 2, D / 2, 1.0);
  },

  bellows(f, e) {
    const { k } = f;
    const W = e.W;
    for (const sz of [-1, 1]) k.boxB(W, 0.08, 0.7, 0.08, -0.35, 0, sz * 0.3, { color: WOOD.dark });
    for (const sz of [-1, 1]) k.boxB(W, 0.08, 0.7, 0.08, 0.45, 0, sz * 0.3, { color: WOOD.dark });
    k.boxB(W, 0.9, 0.06, 0.66, 0.05, 0.62, 0, { color: WOOD.mid });
    const bk = k.at(0, 0.7, 0);
    bk.part(GEO.cyl(3, 1), W, -0.05, 0.02, 0, 0.6, 0.04, 0.45, { rz: 0, ry: Math.PI / 2 + Math.PI / 6, color: WOOD.mid });
    bk.part(GEO.cyl(3, 1), e.VC, -0.05, 0.16, 0, 0.58, 0.22, 0.43, { ry: Math.PI / 2 + Math.PI / 6, color: '#5a3a24' });
    bk.part(GEO.cyl(3, 1), W, -0.05, 0.3, 0, 0.6, 0.04, 0.45, { ry: Math.PI / 2 + Math.PI / 6, rz: -0.05, color: WOOD.mid });
    bk.cyl(e.b2.brass, 0.04, 0.4, 0.62, 0.12, 0, { rz: Math.PI / 2, seg: 8, top: 0.5 });
    // Hebel
    k.rod(W, -0.3, 1.02, 0, -0.9, 1.5, 0, 0.05, { color: WOOD.dark, seg: 6 });
    k.rod(e.b2.metal, -0.9, 1.5, 0, -0.9, 2.4, 0, 0.012, { color: '#3a3a3c', seg: 4 });
    col(e, f, 0.05, 0, 0.5, 0.36, 1.1);
  },

  quench_tub(f, e) {
    const { k } = f;
    k.geo(GEO.lathe('tub', lp(0, 0, 0.36, 0, 0.42, 0.55, 0.38, 0.56, 0.33, 0.04, 0, 0.04), 16), e.b2.woodDS, 0, 0, 0, 1, 1, 1, { color: '#7a5a3e' });
    for (const yy of [0.1, 0.42]) k.cyl(e.b2.metal, 0.37 + yy * 0.1 + 0.01, 0.03, 0, yy, 0, { seg: 16, open: true, color: '#3a3a3a' });
    k.cylB(e.b2.waterStill, 0.37, 0.01, 0, 0.46, 0, { seg: 16 });
    k.rod(e.b2.metal, 0.2, 0.4, 0.1, 0.5, 0.95, 0.25, 0.015, { color: '#2a2a2c', seg: 4 });
    k.rod(e.b2.metal, 0.23, 0.4, 0.12, 0.52, 0.95, 0.22, 0.015, { color: '#2a2a2c', seg: 4 });
    ccol(e, f, 0, 0, 0.44, 0.6);
  },

  weapon_rack(f, e) {
    const { k, rnd } = f;
    const W = e.W;
    const M = e.b2.metal;
    for (const sx of [-1, 1]) k.boxB(W, 0.09, 1.9, 0.09, sx * 0.78, 0, -0.08, { color: WOOD.dark });
    for (const [y, d] of [[0.12, 0.3], [0.95, 0.12], [1.75, 0.12]] as [number, number][]) k.boxB(W, 1.66, 0.07, d, 0, y, -0.08 + d / 2 - 0.06, { color: WOOD.mid });
    // Schwerter (Klinge nach unten)
    for (let i = 0; i < 4; i++) {
      const x = -0.6 + i * 0.22;
      const len = 0.75 + (i % 2) * 0.12;
      k.boxB(M, 0.045, len, 0.01, x, 0.2, 0.0, { color: '#c8ccd4' });
      k.box(M, 0.16, 0.03, 0.03, x, 0.2 + len + 0.01, 0.0, { color: '#b08a3a' });
      k.cylB(e.VC, 0.016, 0.16, x, 0.2 + len + 0.02, 0.0, { color: '#3a2414', seg: 6 });
      k.sphere(M, 0.025, 0.025, 0.025, x, 0.2 + len + 0.2, 0, { color: '#b08a3a' });
    }
    // Äxte
    for (let i = 0; i < 2; i++) {
      const x = 0.3 + i * 0.25;
      k.cylB(W, 0.018, 0.85, x, 0.22, 0.0, { color: WOOD.mid, seg: 6 });
      k.boxB(M, 0.03, 0.16, 0.14, x, 0.92, 0.07, { color: '#9aa0a8' });
    }
    // Speere
    for (let i = 0; i < 2; i++) {
      const x = 0.62 + i * 0.08;
      k.rod(W, x, 0.15, 0.08, x - 0.05, 2.1, -0.02, 0.018, { color: WOOD.light, seg: 6 });
      k.cone(M, 0.03, 0.18, x - 0.052, 2.18, -0.022, { seg: 4, color: '#c8ccd4' });
    }
    // Rundschilde
    for (let i = 0; i < 2; i++) {
      const x = -0.4 + i * 0.6;
      const kk = k.at(x, 2.25, -0.02, 0, 1, Math.PI / 2 - 0.1);
      kk.cylB(W, 0.28, 0.03, 0, 0, 0, { seg: 18, color: i ? '#2a4a7a' : '#8a3a2a' });
      kk.cylB(M, 0.07, 0.05, 0, 0.02, 0, { seg: 10, color: '#9aa0a8' });
      kk.part(GEO.torus(0.06, 4, 20), M, 0, 0.03, 0, 0.28, 0.28, 0.28, { rx: Math.PI / 2, color: '#6a6c70' });
    }
    void rnd;
    col(e, f, 0, 0, 0.85, 0.2, 2.0);
  },

  armor_stand(f, e) {
    const { k } = f;
    const W = e.W;
    const M = e.b2.metal;
    k.boxB(W, 0.6, 0.06, 0.1, 0, 0, 0, { color: WOOD.dark });
    k.boxB(W, 0.1, 0.06, 0.6, 0, 0, 0, { color: WOOD.dark });
    k.cylB(W, 0.035, 1.75, 0, 0.05, 0, { color: WOOD.dark, seg: 6 });
    k.box(W, 0.5, 0.05, 0.06, 0, 1.45, 0, { color: WOOD.dark });
    k.geo(GEO.lathe('mail', lp(0.22, 0, 0.21, 0.25, 0.19, 0.42, 0.21, 0.6, 0.12, 0.66, 0, 0.66), 12), M, 0, 0.82, 0, 1, 1, 0.75, { color: '#8a9098' });
    for (const sx of [-1, 1]) k.cyl(M, 0.07, 0.3, sx * 0.25, 1.33, 0, { rz: sx * 0.3, seg: 8, color: '#8a9098' });
    k.box(e.b2.fabricVC, 0.3, 0.55, 0.02, 0, 1.1, 0.165, { color: '#7a2a2a' });
    k.box(e.b2.gold, 0.12, 0.12, 0.01, 0, 1.22, 0.177, { rz: Math.PI / 4 });
    k.boxB(e.VC, 0.42, 0.06, 0.32, 0, 0.84, 0, { color: '#4a3020' });
    // Helm
    k.part(GEO.hemi(12, 5), M, 0, 1.6, 0, 0.13, 0.17, 0.14, { color: '#9aa0a8' });
    k.cylB(M, 0.135, 0.04, 0, 1.58, 0, { seg: 12, color: '#6a6e74' });
    k.boxB(M, 0.03, 0.12, 0.02, 0, 1.5, 0.14, { color: '#6a6e74' });
    // Schild an den Fuß gelehnt
    const sk = k.at(0.32, 0.0, 0.2, -0.4, 1, -0.25);
    sk.cylB(W, 0.3, 0.03, 0, 0.3, 0, { rx: Math.PI / 2, seg: 18, color: '#2a4a7a' });
    sk.cyl(M, 0.07, 0.06, 0, 0.3, 0.03, { rx: Math.PI / 2, seg: 10, color: '#9aa0a8' });
    ccol(e, f, 0, 0, 0.35, 1.8);
  },

  workbench(f, e) {
    const { k, rnd } = f;
    const W = e.W;
    const M = e.b2.metal;
    const L = 2.0;
    const D = 0.72;
    const H = 0.9;
    k.boxB(W, L, 0.09, D, 0, H - 0.09, 0, { color: '#8a6440' });
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.boxB(W, 0.1, H - 0.09, 0.1, sx * (L / 2 - 0.1), 0, sz * (D / 2 - 0.08), { color: WOOD.dark });
    k.boxB(W, L - 0.2, 0.04, D - 0.12, 0, 0.22, 0, { color: '#7a5434' });
    // Schraubstock
    k.boxB(M, 0.14, 0.14, 0.22, L / 2 - 0.15, H, D / 2 - 0.12, { color: '#3a3a3e' });
    k.cyl(M, 0.012, 0.3, L / 2 - 0.15, H + 0.07, D / 2 + 0.05, { rx: Math.PI / 2, seg: 5, color: '#5a5a5e' });
    // Werkzeuge
    const tools = 6;
    for (let i = 0; i < tools; i++) {
      const x = -0.75 + i * 0.22;
      const ry = (rnd() - 0.5) * 0.5;
      const kk = k.at(x, H, 0.05, ry);
      if (i % 3 === 0) {
        kk.cyl(W, 0.016, 0.3, 0, 0.02, 0, { rx: Math.PI / 2, seg: 5, color: WOOD.mid });
        kk.boxB(M, 0.05, 0.05, 0.1, 0, 0, -0.17, { color: '#4a4a50' });
      } else if (i % 3 === 1) {
        kk.box(M, 0.012, 0.012, 0.28, 0, 0.01, 0, { color: '#5a5a60' });
        kk.box(M, 0.012, 0.012, 0.28, 0.02, 0.01, 0, { color: '#5a5a60', ry: 0.15 });
      } else {
        kk.part(GEO.torus(0.18, 4, 10, Math.PI * 1.3), M, 0, 0.012, 0, 0.06, 0.06, 0.06, { rx: Math.PI / 2, color: '#4a4a4c' });
      }
    }
    for (let i = 0; i < 4; i++) k.part(GEO.cyl(4, 0.72), M, -0.5 + i * 0.14, 0.27, 0, 0.1, 0.05, 0.05, { ry: Math.PI / 4, color: '#8a8e96' });
    for (let i = 0; i < 6; i++) k.geo(rockGeo(50 + i, 0, 0.3), M, 0.4 + rnd() * 0.4, 0.29, (rnd() - 0.5) * 0.4, 0.07, 0.04, 0.06, { color: '#5a4a40' });
    col(e, f, 0, 0, L / 2, D / 2, H);
    surf(e, f, 0, 0, L / 2, D / 2, H);
  },

  grindstone(f, e) {
    const { k } = f;
    const W = e.W;
    for (const sx of [-1, 1]) {
      k.rod(W, sx * 0.25, 0, -0.35, sx * 0.25, 0.75, 0, 0.07, { color: WOOD.dark });
      k.rod(W, sx * 0.25, 0, 0.35, sx * 0.25, 0.75, 0, 0.07, { color: WOOD.dark });
    }
    k.boxB(W, 0.4, 0.15, 0.6, 0, 0.18, 0, { color: '#7a5a3e' });
    k.boxB(e.b2.waterStill, 0.34, 0.01, 0.54, 0, 0.32, 0, {});
    k.cyl(e.b2.rockVC, 0.36, 0.12, 0, 0.75, 0, { rz: Math.PI / 2, seg: 18, color: '#c8c0b0' });
    k.cyl(e.b2.metal, 0.025, 0.7, 0, 0.75, 0, { rz: Math.PI / 2, seg: 6, color: '#3a3a3a' });
    k.rod(e.b2.metal, 0.35, 0.75, 0, 0.35, 0.55, 0.15, 0.02, { seg: 5, color: '#3a3a3a' });
    k.cyl(W, 0.025, 0.14, 0.42, 0.55, 0.15, { rz: Math.PI / 2, seg: 6, color: WOOD.dark });
    k.box(W, 0.12, 0.03, 0.5, 0, 0.06, 0.45, { color: WOOD.mid, rx: 0.15 });
    col(e, f, 0, 0, 0.42, 0.42, 1.1);
  },

  ladder(f, e) {
    const { k } = f;
    const top = e.spring - 0.05;
    const zb = 0.35;
    const zt = -0.5;
    for (const sx of [-1, 1]) k.rod(e.W, sx * 0.22, 0, zb, sx * 0.22, top, zt, 0.06, { color: WOOD.mid, d: 0.05 });
    const n = Math.floor(top / 0.3);
    for (let i = 1; i <= n; i++) {
      const t = i / (n + 0.4);
      k.cyl(e.W, 0.02, 0.44, 0, top * t, zb + (zt - zb) * t, { rz: Math.PI / 2, seg: 6, color: WOOD.light });
    }
    // Öffnung zum Dachboden
    k.boxB(e.b2.void, 0.9, 0.02, 0.8, 0, e.spring - 0.005, -0.35, {});
    for (const sx of [-1, 1]) k.boxB(e.W, 0.08, 0.1, 0.9, sx * 0.48, e.spring - 0.1, -0.35, { color: WOOD.dark });
  },

  tool_wall(f, e) {
    const { k } = f;
    const W = e.W;
    const M = e.b2.metal;
    k.box(W, 1.7, 0.95, 0.04, 0, 0, 0.02, { color: '#7a5434' });
    for (const yy of [-0.42, 0.42]) k.box(W, 1.8, 0.07, 0.06, 0, yy, 0.04, { color: WOOD.dark });
    const items = 8;
    for (let i = 0; i < items; i++) {
      const x = -0.72 + i * 0.205;
      k.cyl(W, 0.012, 0.08, x, 0.32, 0.08, { rx: Math.PI / 2, seg: 5, color: WOOD.dark });
      const t = i % 4;
      if (t === 0) {
        k.cyl(W, 0.015, 0.36, x, 0.12, 0.09, { seg: 5, color: WOOD.mid });
        k.box(M, 0.12, 0.05, 0.05, x, 0.3, 0.09, { color: '#4a4a50' });
      } else if (t === 1) {
        k.rod(M, x - 0.02, 0.3, 0.09, x - 0.04, -0.2, 0.09, 0.012, { seg: 4, color: '#3a3a3c' });
        k.rod(M, x + 0.02, 0.3, 0.09, x + 0.04, -0.2, 0.09, 0.012, { seg: 4, color: '#3a3a3c' });
      } else if (t === 2) {
        k.part(GEO.torus(0.16, 4, 10, Math.PI * 1.3), M, x, 0.2, 0.09, 0.07, 0.07, 0.07, { rz: Math.PI * 1.35, color: '#4a4a4c' });
        k.part(GEO.torus(0.16, 4, 10, Math.PI * 1.3), M, x, 0.02, 0.09, 0.07, 0.07, 0.07, { rz: Math.PI * 1.35, color: '#4a4a4c' });
      } else {
        k.box(M, 0.08, 0.4, 0.008, x, 0.1, 0.09, { color: '#8a8e96' });
        k.box(W, 0.06, 0.12, 0.03, x, 0.34, 0.09, { color: WOOD.mid });
      }
    }
  },

  cauldron(f, e) {
    const { k } = f;
    const M = e.b2.metal;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      k.geo(rockGeo(90 + i, 0, 0.25), e.b2.rockVC, Math.cos(a) * 0.55, 0.07, Math.sin(a) * 0.55, 0.14, 0.11, 0.12, { color: '#b0aa9e' });
    }
    k.cylB(e.b2.ember('#ff5a18', 2.6), 0.4, 0.03, 0, 0.0, 0, { seg: 12 });
    for (let i = 0; i < 4; i++) k.cyl(e.W, 0.05, 0.6, 0, 0.06, 0, { rz: Math.PI / 2, ry: i * 0.8, seg: 6, color: '#3a2a1e' });
    useEmbers(e.ctx);
    addFire(e.ctx, k.point(0, 0.05, 0), 0.5, '#ff8a2a', 1, 11);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4;
      k.rod(M, Math.cos(a) * 0.42, 0.0, Math.sin(a) * 0.42, Math.cos(a) * 0.38, 0.48, Math.sin(a) * 0.38, 0.03, { seg: 5, color: '#2a2a2c' });
    }
    k.geo(GEO.lathe('cauldron', lp(0, 0.3, 0.2, 0.32, 0.4, 0.42, 0.5, 0.62, 0.48, 0.86, 0.44, 0.92, 0.47, 0.95, 0.45, 0.97, 0.42, 0.93, 0.42, 0.85), 20), M, 0, 0, 0, 1, 1, 1, { color: '#26262a' });
    for (const sx of [-1, 1]) k.part(GEO.torus(0.15, 4, 10), M, sx * 0.5, 0.82, 0, 0.07, 0.07, 0.07, { color: '#26262a' });
    // leuchtende, wallende Flüssigkeit
    const liq = e.b2.ember('#40e070', 1.1);
    const holder = new THREE.Group();
    holder.position.copy(k.point(0, 0.86, 0));
    const surfMesh = waterDisc(e.ctx, 0.43, 0.01, [{ x: 0.1, z: -0.05, amp: 0.012, k: 20, w: 6 }, { x: -0.15, z: 0.1, amp: 0.01, k: 26, w: 8 }], liq, 24, 5, 0.006);
    holder.add(surfMesh);
    bubbles(e.ctx, holder, 0.4, 14, liq);
    e.ctx.root.add(holder);
    addSteam(e.ctx, k.point(0, 0.95, 0), 0.5, 1.4, 14, '#9affb8');
    // Kelle
    k.rod(e.W, 0.1, 0.8, 0.1, 0.38, 1.35, 0.25, 0.022, { color: WOOD.mid, seg: 5 });
    ccol(e, f, 0, 0, 0.62, 1.0);
  },

  herb_rack(f, e) {
    const { k, rnd } = f;
    const top = e.spring - f.y;
    k.cyl(e.W, 0.035, 1.7, 0, 0, 0, { rz: Math.PI / 2, seg: 6, color: WOOD.mid });
    for (const sx of [-1, 1]) k.rod(e.VC, sx * 0.75, 0, 0, sx * 0.7, top, 0, 0.01, { color: '#b8a070', seg: 4 });
    for (let i = 0; i < 8; i++) herbBundle(e, k, -0.72 + i * 0.205, 0.0, 0, rnd, 0.35 + rnd() * 0.15);
  },

  mortar_table(f, e) {
    const { k, rnd } = f;
    const L = 1.45;
    const D = 0.7;
    const H = 0.82;
    k.boxB(e.W, L, 0.05, D, 0, H - 0.05, 0, { color: '#9a7450' });
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.boxB(e.W, 0.07, H - 0.05, 0.07, sx * (L / 2 - 0.08), 0, sz * (D / 2 - 0.08), { color: WOOD.dark });
    k.boxB(e.W, L - 0.2, 0.03, D - 0.15, 0, 0.2, 0, { color: '#8a6440' });
    // Mörser
    k.geo(GEO.lathe('mortar', lp(0, 0, 0.09, 0, 0.1, 0.03, 0.11, 0.11, 0.1, 0.12, 0.07, 0.06, 0, 0.05), 12), e.b2.rockVC, 0.55, H, 0.12, 1, 1, 1, { color: '#c8c2b6' });
    k.rod(e.b2.rockVC, 0.55, H + 0.06, 0.12, 0.6, H + 0.22, 0.05, 0.025, { color: '#d0cabe', seg: 6 });
    k.sphere(e.VC, 0.06, 0.012, 0.06, 0.55, H + 0.08, 0.12, { color: '#5a8a4a' });
    // Schneidebrett mit Kräutern
    k.boxB(e.W, 0.32, 0.02, 0.22, 0.48, H, -0.18, { color: WOOD.light, ry: 0.2 });
    for (let i = 0; i < 8; i++) k.sphere(e.VC, 0.02, 0.006, 0.012, 0.42 + rnd() * 0.15, H + 0.025, -0.22 + rnd() * 0.1, { color: pick(rnd, ['#5a8a4a', '#7a9a5a', '#8a6ab0']) });
    // Gläschen
    for (let i = 0; i < 4; i++) jarAt(e, k, -0.6 + (i % 2) * 0.1, H, -0.2 + Math.floor(i / 2) * 0.12, 0.09 + rnd() * 0.05, 0.035, pick(rnd, ['#c83a3a', '#3a8a4a', '#d8a030', '#4ab8a8']));
    herbBundle(e, k.at(-0.15, H + 0.05, 0.22, 0, 1, 0, Math.PI / 2), 0, 0, 0, rnd, 0.3);
    col(e, f, 0, 0, L / 2, D / 2, H);
    surf(e, f, 0, 0, L / 2, D / 2, H);
  },

  basket(f, e) {
    const { k, rnd } = f;
    k.geo(GEO.lathe('basketB', lp(0.2, 0, 0.26, 0.06, 0.3, 0.3, 0.29, 0.31, 0.25, 0.06, 0, 0.06), 14), e.b2.woodDS, 0, 0, 0, 1, 1, 1, { color: '#c8a068' });
    for (let i = 0; i < 4; i++) k.part(GEO.torus(0.05, 3, 16), e.W, 0, 0.06 + i * 0.07, 0, 0.22 + i * 0.02, 0.22 + i * 0.02, 0.22 + i * 0.02, { rx: Math.PI / 2, color: '#a88050' });
    k.part(GEO.torus(0.04, 4, 14, Math.PI), e.W, 0, 0.3, 0, 0.28, 0.32, 0.28, { color: '#a88050' });
    for (let i = 0; i < 9; i++) {
      const a = rnd() * Math.PI * 2;
      const d = rnd() * 0.18;
      if (i % 3 === 0) k.part(GEO.hemi(8, 3), e.VC, Math.cos(a) * d, 0.25, Math.sin(a) * d, 0.06, 0.04, 0.06, { color: '#8a5a3a' });
      else k.sphere(e.b2.leaf, 0.08, 0.04, 0.05, Math.cos(a) * d, 0.27, Math.sin(a) * d, { ry: rnd() * 3, color: pick(rnd, ['#5a8a4a', '#7a9a5a', '#4a7a3a']) });
    }
  },

  plant_pot(f, e) {
    const { k, rnd } = f;
    const v = (f.f.variant ?? 0) % 2;
    k.geo(GEO.lathe('pot', lp(0, 0, 0.15, 0, 0.2, 0.3, 0.22, 0.32, 0.22, 0.36, 0.19, 0.35, 0.17, 0.05, 0, 0.05), 14), e.b2.gloss, 0, 0, 0, 1, 1, 1, { color: '#b8643a' });
    k.cylB(e.VC, 0.19, 0.02, 0, 0.3, 0, { color: '#3a2a1e', seg: 12 });
    if (v === 0) {
      const clumps: [number, number, number, number][] = [[0, 0.74, 0, 0.17]];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        clumps.push([Math.cos(a) * 0.13, 0.5 + rnd() * 0.12, Math.sin(a) * 0.13, 0.15]);
      }
      k.geo(foliageGeometry({ seed: 120, clumps, palette: 'bush', leaf: 'small', cards: 7, size: 1.9 }), foliageMaterial(), 0, 0, 0, 1, 1, 1, { uv: 'keep', keepColors: true });
    } else {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + rnd();
        const h = 0.7 + rnd() * 0.5;
        const x = Math.cos(a) * 0.25;
        const z = Math.sin(a) * 0.25;
        k.rod(e.VC, 0, 0.3, 0, x, h, z, 0.012, { color: '#4a6a2a', seg: 4 });
        k.at(x, h, z, -a, 1, 0, 0.8).sphere(e.b2.leaf, 0.06, 0.2, 0.015, 0, 0.1, 0, { color: '#5a8a3a' });
      }
      for (let i = 0; i < 4; i++) k.sphere(e.VC, 0.04, 0.03, 0.04, Math.cos(i * 1.6) * 0.15, 0.9 + i * 0.08, Math.sin(i * 1.6) * 0.15, { color: '#e8d8f0' });
    }
  },

  altar(f, e) {
    const { k } = f;
    const S = e.b2.ashlarVC;
    const stone = '#d8d0c2';
    k.boxB(S, 2.4, 0.15, 1.3, 0, 0, 0, { color: shade(stone, 0.85) });
    k.boxB(S, 2.0, 0.85, 0.95, 0, 0.15, 0, { color: stone });
    k.boxB(S, 2.15, 0.08, 1.08, 0, 0.98, 0, { color: shade(stone, 1.05) });
    for (let i = 0; i < 3; i++) k.boxB(S, 0.42, 0.55, 0.03, -0.6 + i * 0.6, 0.3, 0.48, { color: shade(stone, 0.88) });
    // Altartuch
    const F = e.b2.fabricVC;
    k.boxB(F, 2.2, 0.012, 1.1, 0, 1.06, 0, { color: '#f2eee4' });
    k.boxB(F, 1.0, 0.62, 0.012, 0, 0.45, 0.555, { color: '#f2eee4' });
    k.boxB(F, 1.0, 0.08, 0.014, 0, 0.45, 0.556, { color: '#4a7ab8' });
    k.boxB(F, 1.0, 0.03, 0.015, 0, 0.55, 0.557, { color: '#d8b040' });
    k.box(e.b2.gold, 0.26, 0.26, 0.012, 0, 0.82, 0.565, { rz: Math.PI / 4 });
    // Sonnenscheibe
    const top = 1.07;
    k.cylB(e.b2.gold, 0.1, 0.05, 0, top, -0.25, { seg: 12 });
    k.cylB(e.b2.gold, 0.025, 0.42, 0, top + 0.05, -0.25, { seg: 8 });
    const sun = k.at(0, top + 0.7, -0.25);
    sun.cyl(e.b2.gold, 0.17, 0.04, 0, 0, 0, { rx: Math.PI / 2, seg: 20 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      sun.box(e.b2.gold, 0.035, i % 2 ? 0.14 : 0.2, 0.02, Math.sin(a) * 0.25, Math.cos(a) * 0.25, 0, { rz: -a });
    }
    // Kelch, Buch, Kerzen, Blumen
    k.geo(GEO.lathe('chalice', lp(0, 0, 0.06, 0, 0.012, 0.03, 0.012, 0.12, 0.06, 0.16, 0.07, 0.22, 0.06, 0.22, 0, 0.15), 12), e.b2.gold, 0.45, top, 0.1, 1, 1, 1);
    const bk = k.at(-0.45, top, 0.12, 0.15);
    bk.boxB(F, 0.46, 0.014, 0.32, 0, 0, 0, { color: '#6a1a1a' });
    for (const sgn of [-1, 1]) bk.boxB(e.b2.paper, 0.21, 0.03, 0.29, sgn * 0.108, 0.012, 0, { uv: 'keep', rz: sgn * -0.07 });
    for (const sx of [-0.85, 0.85]) candleAt(e, k, sx, top, -0.2, 0.32);
    for (const sx of [-0.65, 0.65]) {
      k.geo(GEO.lathe('vase', lp(0, 0, 0.06, 0, 0.08, 0.08, 0.05, 0.16, 0.06, 0.2, 0, 0.2), 8), e.b2.gloss, sx, top, -0.35, 1, 1, 1, { color: '#e8e4dc' });
      for (let i = 0; i < 5; i++) {
        const a = i * 1.25;
        k.rod(e.VC, sx, top + 0.15, -0.35, sx + Math.cos(a) * 0.1, top + 0.38, -0.35 + Math.sin(a) * 0.08, 0.008, { color: '#3a6a2a', seg: 3 });
        k.sphere(e.VC, 0.04, 0.035, 0.04, sx + Math.cos(a) * 0.1, top + 0.39, -0.35 + Math.sin(a) * 0.08, { color: i % 2 ? '#f4f0f8' : '#e8d060', w: 6, h: 4 });
      }
    }
    col(e, f, 0, 0, 1.2, 0.65, 1.1);
    surf(e, f, 0, 0, 1.05, 0.5, top);
  },

  statue_goddess(f, e) {
    const { k } = f;
    const S = e.b2.ashlarVC;
    const marble = '#efebe2';
    k.boxB(S, 1.1, 0.25, 0.8, 0, 0, 0, { color: '#c8c0b2' });
    k.boxB(S, 0.95, 0.5, 0.65, 0, 0.25, 0, { color: '#d8d0c2' });
    k.boxB(S, 1.05, 0.08, 0.75, 0, 0.75, 0, { color: '#c8c0b2' });
    const b = 0.83;
    k.geo(GEO.lathe('robe', lp(0, 0, 0.36, 0, 0.34, 0.15, 0.27, 0.6, 0.21, 1.05, 0.18, 1.3, 0.2, 1.42, 0.13, 1.55, 0, 1.58), 16), S, 0, b, 0, 1, 1, 0.8, { color: marble });
    // Faltenwurf
    for (let i = 0; i < 7; i++) {
      const a = -1.2 + i * 0.4;
      k.rod(S, Math.sin(a) * 0.33, b + 0.02, Math.cos(a) * 0.27, Math.sin(a) * 0.2, b + 1.0, Math.cos(a) * 0.15, 0.04, { seg: 5, color: shade(marble, 0.94) });
    }
    k.cylB(S, 0.06, 0.12, 0, b + 1.55, 0, { seg: 8, color: marble });
    k.sphere(S, 0.12, 0.14, 0.13, 0, b + 1.78, 0.01, { color: marble });
    k.sphere(S, 0.13, 0.15, 0.11, 0, b + 1.79, -0.04, { color: shade(marble, 0.95) });
    k.cyl(S, 0.1, 0.5, 0, b + 1.55, -0.12, { rx: 0.15, seg: 8, top: 0.6, color: shade(marble, 0.95) });
    // erhobene Arme mit Sonne
    for (const sx of [-1, 1]) {
      k.rod(S, sx * 0.2, b + 1.42, 0, sx * 0.3, b + 1.88, 0.06, 0.055, { seg: 6, color: marble });
      k.rod(S, sx * 0.3, b + 1.88, 0.06, sx * 0.16, b + 2.2, 0.08, 0.045, { seg: 6, color: marble });
    }
    const sun = k.at(0, b + 2.36, 0.08);
    sun.cyl(e.b2.gold, 0.16, 0.05, 0, 0, 0, { rx: Math.PI / 2, seg: 20 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      sun.box(e.b2.gold, 0.03, i % 2 ? 0.12 : 0.2, 0.02, Math.sin(a) * 0.24, Math.cos(a) * 0.24, 0, { rz: -a });
    }
    k.part(GEO.torus(0.04, 4, 24), e.b2.gold, 0, b + 1.82, -0.1, 0.24, 0.24, 0.24, {});
    k.part(GEO.torus(0.04, 4, 20, Math.PI), e.b2.gold, 0, b + 0.05, 0, 0.36, 0.36, 0.29, { rx: Math.PI / 2 });
    col(e, f, 0, 0, 0.55, 0.4, 3.2);
  },

  candelabra(f, e) {
    const { k } = f;
    const M = e.b2.brass;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      k.rod(M, 0, 0.18, 0, Math.cos(a) * 0.25, 0, Math.sin(a) * 0.25, 0.02, { seg: 5 });
      k.sphere(M, 0.03, 0.03, 0.03, Math.cos(a) * 0.25, 0.02, Math.sin(a) * 0.25);
    }
    k.cylB(M, 0.022, 1.25, 0, 0.15, 0, { seg: 8 });
    for (const y of [0.4, 0.8]) k.sphere(M, 0.045, 0.035, 0.045, 0, y, 0);
    k.cylB(M, 0.06, 0.04, 0, 1.38, 0, { seg: 10 });
    const arms: [number, number][] = [[0, 0], [-0.28, 0], [0.28, 0], [0, -0.28], [0, 0.28]];
    for (const [x, z] of arms) {
      if (x || z) {
        k.rod(M, 0, 1.32, 0, x * 0.6, 1.28, z * 0.6, 0.014, { seg: 5 });
        k.rod(M, x * 0.6, 1.28, z * 0.6, x, 1.4, z, 0.014, { seg: 5 });
      }
      k.cylB(M, 0.035, 0.02, x, 1.42, z, { seg: 8 });
      k.cylB(e.VC, 0.018, 0.16, x, 1.44, z, { color: '#f4ecd4', seg: 8 });
      flame(e, k, x, 1.605, z, 0.06);
    }
    ccol(e, f, 0, 0, 0.25, 1.6);
  },

  candle(f, e) {
    candleAt(e, f.k, 0, 0, 0, 0.13);
  },

  candle_stand(f, e) {
    const { k } = f;
    const M = e.b2.metal;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      k.rod(M, 0, 0.12, 0, Math.cos(a) * 0.18, 0, Math.sin(a) * 0.18, 0.018, { seg: 5, color: '#2a2a2c' });
    }
    k.cylB(M, 0.02, 1.0, 0, 0.1, 0, { seg: 6, color: '#2a2a2c' });
    k.cylB(M, 0.08, 0.02, 0, 1.1, 0, { seg: 10, color: '#2a2a2c' });
    k.cylB(e.VC, 0.035, 0.16, 0, 1.12, 0, { color: '#f0e6c8', seg: 10 });
    for (let i = 0; i < 4; i++) k.cyl(e.VC, 0.01, 0.06, Math.cos(i * 1.6) * 0.033, 1.2, Math.sin(i * 1.6) * 0.033, { color: '#f4ecd4', seg: 4 });
    // LOOK: Wachszapfen am Teller
    for (let i = 0; i < 5; i++) k.withDetail('fine').sphere(e.VC, 0.008, 0.03, 0.008, Math.cos(i * 1.3) * 0.075, 1.09, Math.sin(i * 1.3) * 0.075, { color: '#f0e6cc', cast: false, w: 5, h: 4 });
    flame(e, k, 0, 1.285, 0, 0.07);
  },

  pillar(f, e) {
    const { k } = f;
    const S = e.b2.ashlarVC;
    const stone = '#d8d0c2';
    const H = e.spring;
    k.boxB(S, 0.82, 0.22, 0.82, 0, 0, 0, { color: shade(stone, 0.88) });
    k.part(GEO.torus(0.3, 5, 16), S, 0, 0.28, 0, 0.34, 0.34, 0.34, { rx: Math.PI / 2, color: shade(stone, 0.95) });
    k.cylB(S, 0.32, H - 0.75, 0, 0.3, 0, { seg: 16, top: 0.9, color: stone });
    k.cylB(S, 0.3, 0.3, 0, H - 0.5, 0, { seg: 16, top: 1.35, color: shade(stone, 1.03) });
    k.boxB(S, 0.9, 0.2, 0.9, 0, H - 0.2, 0, { color: shade(stone, 0.95) });
    e.ctx.colliders.push(circleCol(f.x, f.z, 0.4, f.y, f.y + H, 'furniture'));
  },

  pillar_square(f, e) {
    const { k, rnd } = f;
    const S = e.b2.stoneVC;
    const H = e.spring;
    const c = '#8a857a';
    k.boxB(S, 0.85, 0.3, 0.85, 0, 0, 0, { color: shade(c, 0.85) });
    k.boxB(S, 0.62, H - 0.6, 0.62, 0, 0.3, 0, { color: c, uvScale: 1.4 });
    k.boxB(S, 0.85, 0.3, 0.85, 0, H - 0.3, 0, { color: shade(c, 0.85) });
    for (let i = 0; i < 3; i++) k.box(e.b2.soot, 0.012, 0.3 + rnd() * 0.4, 0.02, (rnd() - 0.5) * 0.4, 0.8 + rnd() * 1.2, 0.315, { rz: (rnd() - 0.5) * 0.6 });
    if (rnd() < 0.6) k.geo(rockGeo(140, 0, 0.2), e.b2.leaf, 0.2, H - 0.32, 0.32, 0.25, 0.06, 0.08, { color: '#3e5034' });
    col(e, f, 0, 0, 0.42, 0.42, H);
  },

  pedestal(f, e) {
    // Modell kommt vom Sonderobjekt 'pedestal' (worldObjects), wenn eines an dieser Stelle existiert
    if (e.region.specials.some((s) => s.area === e.areaId && s.kind === 'pedestal' && Math.hypot(s.pos[0] - f.x, s.pos[1] - f.z) < 0.5)) return;
    const { k } = f;
    k.cylB(e.b2.ashlarVC, 0.35, 0.9, 0, 0, 0, { seg: 8, color: '#d8d0c0' });
    ccol(e, f, 0, 0, 0.36, 0.95);
  },

  banner(f, e) {
    const { k } = f;
    const color = f.f.color ?? '#7a2a2a';
    const F = e.b2.fabricVC;
    const temple = e.def.ambient === 'temple';
    const w = 0.9;
    const h = temple ? 2.4 : 1.6;
    k.cyl(e.W, 0.025, w + 0.25, 0, 0, 0.08, { rz: Math.PI / 2, seg: 6, color: WOOD.dark });
    for (const sx of [-1, 1]) k.sphere(e.b2.gold, 0.04, 0.04, 0.04, sx * (w / 2 + 0.13), 0, 0.08);
    k.rod(e.VC, -w / 2 + 0.05, 0, 0.08, 0, 0.25, 0.02, 0.006, { color: '#c8a040', seg: 3 });
    k.rod(e.VC, w / 2 - 0.05, 0, 0.08, 0, 0.25, 0.02, 0.006, { color: '#c8a040', seg: 3 });
    k.box(F, w, h, 0.012, 0, -h / 2, 0.07, { color });
    // Schwalbenschwanz
    for (const sx of [-1, 1]) k.part(GEO.cyl(3, 0), F, sx * w * 0.25, -h - 0.15, 0.07, w * 0.29, 0.3, 0.006, { rx: Math.PI, color });
    for (const sx of [-1, 1]) k.box(F, 0.04, h, 0.014, sx * (w / 2 - 0.06), -h / 2, 0.075, { color: '#d8b040' });
    k.box(F, w - 0.08, 0.04, 0.014, 0, -0.12, 0.075, { color: '#d8b040' });
    const em = k.at(0, -h * 0.42, 0.082);
    if (temple) {
      em.cyl(e.b2.gold, 0.16, 0.012, 0, 0, 0, { rx: Math.PI / 2, seg: 20 });
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        em.box(e.b2.gold, 0.03, i % 2 ? 0.1 : 0.17, 0.01, Math.sin(a) * 0.24, Math.cos(a) * 0.24, 0, { rz: -a });
      }
    } else {
      // Eiche von Eichenfurt
      em.box(e.b2.gold, 0.06, 0.3, 0.01, 0, -0.12, 0, {});
      em.cyl(e.b2.gold, 0.2, 0.012, 0, 0.12, 0, { rx: Math.PI / 2, seg: 16 });
      for (let i = 0; i < 5; i++) em.cyl(e.b2.gold, 0.1, 0.012, Math.cos(i * 1.26) * 0.18, 0.12 + Math.sin(i * 1.26) * 0.15, 0, { rx: Math.PI / 2, seg: 10 });
      em.box(e.b2.gold, 0.3, 0.03, 0.01, 0, -0.27, 0, {});
    }
  },

  stained_window(f, e) {
    const { k } = f;
    const w = 1.7;
    const h = 3.4;
    const S = e.b2.ashlarVC;
    const shape = lancetShape(w, h);
    const g = GEO.custom(`lancet${w}|${h}`, () => {
      const sg = new THREE.ShapeGeometry(shape, 12);
      const pos = sg.getAttribute('position');
      const uv = sg.getAttribute('uv');
      for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + w / 2) / w, pos.getY(i) / h);
      return sg;
    });
    k.geo(g, e.b2.stained, 0, -h / 2, 0.04, 1, 1, 1, { uv: 'keep', cast: false });
    // Maßwerk-Rahmen
    const frameShape = lancetShape(w + 0.36, h + 0.3);
    frameShape.holes.push(lancetPath(w, h, 0.15));
    const fg = GEO.custom(`lancetFrame${w}|${h}`, () => new THREE.ExtrudeGeometry(frameShape, { depth: 0.12, bevelEnabled: false, curveSegments: 12 }));
    k.geo(fg, S, 0, -h / 2 - 0.15, 0.0, 1, 1, 1, { color: '#cfc6b6' });
    k.box(S, 0.08, h * 0.72, 0.1, 0, -h / 2 + h * 0.36, 0.05, { color: '#cfc6b6' });
    k.box(S, w, 0.08, 0.1, 0, -h / 2 + h * 0.42, 0.05, { color: '#cfc6b6' });
    k.boxB(S, w + 0.5, 0.12, 0.3, 0, -h / 2 - 0.27, 0.1, { color: '#bfb6a6' });
    // farbige Lichtbahn in den Raum
    const shaft = coloredShaft(e.b2);
    const L = 7.5;
    const dir = new THREE.Vector3(0, -0.5, 0.86).normalize();
    k.geo(shaftGeo(w * 0.8, h * 0.7, dir, L), shaft, 0, -h * 0.05, 0.08, 1, 1, 1, { uv: 'keep', cast: false, recv: false });
  },

  rug(f, e) {
    const { k, s } = f;
    const v = f.f.variant ?? 0;
    let w: number;
    let l: number;
    if (v === 1) {
      w = 1.05 * Math.min(s, 1.3);
      l = 3.8 * s;
    } else {
      w = 2.2 * s;
      l = 1.5 * s;
    }
    k.boxB(e.b2.rug(v === 1 ? 1 : f.x > 0 ? 2 : 0), w, 0.012, l, 0, 0.001, 0, { uv: 'keep', cast: false });
    for (const sz of [-1, 1]) for (let i = 0; i < Math.floor(w / 0.05); i++) k.box(e.VC, 0.012, 0.004, 0.06, -w / 2 + 0.03 + i * 0.05, 0.004, sz * (l / 2 + 0.03), { color: '#d8ccb0', cast: false });
  },

  wardrobe(f, e) {
    const { k } = f;
    const c = '#7a5034';
    k.boxB(e.W, 1.1, 1.85, 0.6, 0, 0.08, 0, { color: c });
    k.boxB(e.W, 1.2, 0.1, 0.68, 0, 1.93, 0.02, { color: shade(c, 0.85) });
    k.boxB(e.W, 1.15, 0.08, 0.62, 0, 0.0, 0.0, { color: shade(c, 0.8) });
    k.boxB(e.W, 0.9, 0.12, 0.04, 0, 2.03, 0.26, { color: shade(c, 0.85) });
    for (const sx of [-1, 1]) {
      k.boxB(e.W, 0.5, 1.7, 0.02, sx * 0.27, 0.15, 0.305, { color: shade(c, 1.08) });
      k.boxB(e.W, 0.36, 0.65, 0.015, sx * 0.27, 0.3, 0.318, { color: shade(c, 0.95) });
      k.boxB(e.W, 0.36, 0.65, 0.015, sx * 0.27, 1.08, 0.318, { color: shade(c, 0.95) });
      k.box(e.b2.metal, 0.02, 0.1, 0.02, sx * 0.04, 1.0, 0.33, { color: '#3a3a3a' });
      for (const y of [0.35, 1.55]) k.boxB(e.b2.metal, 0.12, 0.03, 0.01, sx * 0.49, y, 0.316, { color: '#3a3a3a' });
    }
    col(e, f, 0, 0, 0.57, 0.32, 2.0);
  },

  cupboard(f, e) {
    const { k, rnd } = f;
    const c = '#8a5a38';
    const w = 1.2;
    k.boxB(e.W, w, 0.85, 0.5, 0, 0.05, 0, { color: c });
    k.boxB(e.W, w + 0.08, 0.05, 0.56, 0, 0.9, 0.02, { color: shade(c, 0.85) });
    for (const sx of [-1, 1]) {
      k.boxB(e.W, w / 2 - 0.06, 0.7, 0.02, sx * (w / 4), 0.12, 0.255, { color: shade(c, 1.1) });
      k.sphere(e.b2.brass, 0.018, 0.018, 0.018, sx * 0.05, 0.5, 0.275);
    }
    // Aufsatz mit Tellern
    const top = k.at(0, 0.95, -0.1);
    shelfCase(e, top, w - 0.04, 1.0, 0.3, [0.32, 0.64], c);
    for (let r = 0; r < 3; r++) {
      const y = 0.06 + r * 0.32;
      if (r < 2) for (let i = 0; i < 4; i++) top.cylB(e.b2.gloss, 0.12, 0.012, -0.39 + i * 0.26, y + 0.12, -0.06, { rx: Math.PI / 2 - 0.2, color: pick(rnd, ['#e8e0cc', '#d8d0bc', '#3a5a8a']), seg: 16 });
      else for (let i = 0; i < 4; i++) top.geo(GEO.lathe('pitcher', lp(0, 0, 0.06, 0, 0.08, 0.06, 0.07, 0.14, 0.045, 0.19, 0.06, 0.22, 0, 0.22), 10), e.b2.gloss, -0.4 + i * 0.27, y + 0.01, 0.02, 0.8, 0.8, 0.8, { color: pick(rnd, ['#b86a3a', '#3a5a8a', '#e0d8c8']) });
    }
    for (let i = 0; i < 5; i++) top.part(GEO.torus(0.25, 4, 8, Math.PI), e.b2.gloss, -0.45 + i * 0.22, 0.27, 0.12, 0.03, 0.04, 0.03, { color: '#e0d8c8' });
    col(e, f, 0, 0, w / 2 + 0.04, 0.28, 1.95);
  },

  chest_decor(f, e) {
    const { k } = f;
    const W = e.W;
    const M = e.b2.metal;
    const c = '#8a5a34';
    k.boxB(W, 1.0, 0.46, 0.56, 0, 0, 0, { color: c });
    k.part(invertedHalfCyl(), W, 0, 0.5, 0, 0.14, 1.0, 0.28, { rz: Math.PI / 2, color: shade(c, 1.05) });
    k.boxB(W, 1.0, 0.04, 0.56, 0, 0.46, 0, { color: shade(c, 0.9) });
    for (const sx of [-1, 1]) {
      k.boxB(M, 0.06, 0.47, 0.58, sx * 0.36, 0, 0, { color: '#3a3a3c' });
      k.part(invertedHalfCyl(), M, sx * 0.36, 0.5, 0, 0.152, 0.065, 0.292, { rz: Math.PI / 2, color: '#3a3a3c' });
    }
    k.boxB(e.b2.brass, 0.12, 0.14, 0.02, 0, 0.3, 0.29, {});
    col(e, f, 0, 0, 0.52, 0.3, 0.65);
  },

  spinning_wheel(f, e) {
    const { k } = f;
    const W = e.W;
    const kk = k.at(0, 0, 0, 0, 1, 0, 0.12);
    kk.boxB(W, 0.9, 0.06, 0.24, 0, 0.42, 0, { color: WOOD.mid });
    k.rod(W, -0.38, 0.42, 0.0, -0.45, 0, 0.1, 0.04, { seg: 6, color: WOOD.dark });
    k.rod(W, 0.32, 0.5, -0.08, 0.38, 0, -0.18, 0.04, { seg: 6, color: WOOD.dark });
    k.rod(W, 0.32, 0.5, 0.08, 0.38, 0, 0.18, 0.04, { seg: 6, color: WOOD.dark });
    for (const sz of [-1, 1]) k.rod(W, 0.2, 0.45, sz * 0.07, 0.15, 1.05, sz * 0.07, 0.035, { seg: 6, color: WOOD.dark });
    const wk = k.at(0.15, 0.9, 0, Math.PI / 2);
    wk.part(GEO.torus(0.06, 4, 24), W, 0, 0, 0, 0.34, 0.34, 0.34, { color: WOOD.mid });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      wk.rod(W, 0, 0, 0, Math.cos(a) * 0.33, Math.sin(a) * 0.33, 0, 0.012, { seg: 4, color: WOOD.mid });
    }
    wk.cyl(W, 0.04, 0.16, 0, 0, 0, { rx: Math.PI / 2, seg: 8, color: WOOD.dark });
    // Spindel & Rocken mit Wolle
    k.rod(W, -0.3, 0.45, 0, -0.32, 0.85, 0, 0.03, { seg: 6, color: WOOD.dark });
    k.cyl(W, 0.025, 0.25, -0.32, 0.85, 0, { rz: Math.PI / 2, seg: 6, color: WOOD.light });
    k.rod(W, -0.45, 0.45, 0, -0.6, 1.3, 0, 0.025, { seg: 6, color: WOOD.dark });
    k.sphere(e.b2.fabricVC, 0.1, 0.18, 0.1, -0.58, 1.25, 0, { color: '#eee6d6' });
    k.rod(e.VC, -0.55, 1.15, 0, -0.32, 0.86, 0, 0.004, { color: '#eee6d6', seg: 3 });
    // Tritt
    k.box(W, 0.1, 0.03, 0.3, 0.3, 0.06, 0, { color: WOOD.mid, rz: 0.2 });
  },

  /** Trittwebstuhl mit halb gewebtem Tuch und Sitzbank (Weberei Lindenbruch, Version 2.18); Vorderseite = +Z */
  loom(f, e) {
    const { k } = f;
    const W = e.W;
    const F = e.b2.fabricVC;
    const zb = -0.85, zf = 0.25; // hinteres und vorderes Pfostenpaar
    const zm = (zb + zf) / 2;
    for (const sx of [-1, 1]) {
      for (const z of [zb, zf]) k.boxB(W, 0.09, 1.62, 0.09, sx * 0.78, 0, z, { color: WOOD.dark });
      k.boxB(W, 0.07, 0.09, zf - zb + 0.09, sx * 0.78, 1.56, zm, { color: WOOD.mid });
      k.boxB(W, 0.06, 0.08, zf - zb, sx * 0.78, 0.36, zm, { color: WOOD.mid });
    }
    for (const z of [zb, zf]) k.boxB(W, 1.65, 0.08, 0.07, 0, 1.6, z, { color: WOOD.mid });
    // Kettbaum (hinten, mit Garn) und Warenbaum (vorn, mit fertigem Tuch)
    k.cyl(W, 0.06, 1.52, 0, 0.86, zb + 0.02, { rz: Math.PI / 2, seg: 10, color: WOOD.light });
    k.cyl(F, 0.085, 1.3, 0, 0.86, zb + 0.02, { rz: Math.PI / 2, seg: 10, color: '#e9e0cb' });
    k.cyl(W, 0.055, 1.52, 0, 0.8, zf - 0.02, { rz: Math.PI / 2, seg: 10, color: WOOD.light });
    k.cyl(F, 0.09, 1.26, 0, 0.8, zf - 0.02, { rz: Math.PI / 2, seg: 10, color: '#5f7045' });
    // Kette (ungewebt) und Tuch (moosgrün mit goldenem Streifen)
    k.box(F, 1.26, 0.012, 0.62, 0, 0.9, zb + 0.34, { color: '#e9e0cb' });
    for (let i = 0; i < 11; i++) k.box(e.VC, 0.008, 0.016, 0.62, -0.58 + i * 0.116, 0.9, zb + 0.34, { color: '#c4b898' });
    k.box(F, 1.26, 0.018, 0.42, 0, 0.9, 0.01, { color: '#5f7045' });
    k.box(F, 1.265, 0.02, 0.045, 0, 0.9, -0.06, { color: '#c8a24a' });
    // Schäfte: zwei Rahmen mit Litzen, an Schnüren vom oberen Holm
    for (const [z, y] of [[-0.44, 0.72], [-0.36, 0.78]] as const) {
      k.boxB(W, 1.34, 0.03, 0.025, 0, y, z, { color: WOOD.light });
      k.boxB(W, 1.34, 0.03, 0.025, 0, y + 0.34, z, { color: WOOD.light });
      for (let i = 0; i < 14; i++) k.box(e.VC, 0.006, 0.31, 0.006, -0.6 + i * 0.092, y + 0.185, z, { color: '#d8cfb8' });
      for (const sx of [-1, 1]) k.rod(e.VC, sx * 0.5, y + 0.37, z, sx * 0.5, 1.6, z, 0.006, { color: '#cfc4aa', seg: 3 });
    }
    // Lade mit Riet, hängt an zwei Armen
    k.boxB(W, 1.4, 0.07, 0.05, 0, 0.84, -0.16, { color: WOOD.mid });
    k.boxB(W, 1.4, 0.04, 0.04, 0, 1.02, -0.16, { color: WOOD.mid });
    k.box(e.VC, 1.28, 0.11, 0.006, 0, 0.965, -0.16, { color: '#b8a888' });
    for (const sx of [-1, 1]) k.rod(W, sx * 0.7, 1.04, -0.16, sx * 0.7, 1.6, -0.24, 0.025, { seg: 5, color: WOOD.dark });
    // Tritte, Sitzbank, Schiffchen
    for (const x of [-0.16, 0.16]) k.box(W, 0.11, 0.03, 0.85, x, 0.1, -0.2, { color: WOOD.mid, rx: 0.1 });
    k.boxB(W, 1.1, 0.05, 0.3, 0, 0.47, 0.72, { color: WOOD.mid });
    for (const sx of [-1, 1]) k.boxB(W, 0.06, 0.47, 0.26, sx * 0.46, 0, 0.72, { color: WOOD.dark });
    k.box(W, 0.26, 0.03, 0.05, 0.3, 0.928, 0.06, { color: WOOD.light, ry: 0.4 });
  },

  desk(f, e) {
    const { k } = f;
    const W = e.W;
    const L = 1.6;
    const D = 0.8;
    const H = 0.8;
    const c = '#6a4428';
    k.boxB(W, L + 0.08, 0.05, D + 0.06, 0, H - 0.05, 0, { color: shade(c, 1.15) });
    k.boxB(e.b2.fabricVC, L - 0.3, 0.004, D - 0.25, 0, H, -0.02, { color: '#2a4a2a' });
    for (const sx of [-1, 1]) {
      k.boxB(W, 0.42, H - 0.05, D - 0.04, sx * (L / 2 - 0.21), 0, 0, { color: c });
      for (let i = 0; i < 3; i++) {
        k.boxB(W, 0.36, 0.2, 0.015, sx * (L / 2 - 0.21), 0.08 + i * 0.23, -D / 2 + 0.01, { color: shade(c, 1.12) });
        k.sphere(e.b2.brass, 0.014, 0.014, 0.014, sx * (L / 2 - 0.21), 0.18 + i * 0.23, -D / 2 - 0.005);
      }
    }
    k.boxB(W, L - 0.84, H - 0.25, 0.03, 0, 0.2, D / 2 - 0.05, { color: c });
    for (let i = 0; i < 3; i++) k.boxB(W, 0.2, H - 0.35, 0.012, -0.25 + i * 0.25, 0.25, D / 2 - 0.03, { color: shade(c, 0.9) });
    // Tintenfass, Feder, Siegel, Bücher
    const top = H;
    k.cylB(e.b2.gloss, 0.035, 0.05, 0.3, top, 0.1, { color: '#1a1a2a', seg: 8 });
    k.rod(e.VC, 0.3, top + 0.04, 0.1, 0.38, top + 0.26, 0.04, 0.006, { color: '#f0f0ea', seg: 3 });
    k.sphere(e.VC, 0.012, 0.09, 0.004, 0.36, top + 0.2, 0.05, { color: '#f0f0ea', rz: -0.35 });
    k.cylB(e.b2.brass, 0.022, 0.06, -0.15, top, 0.25, { seg: 8 });
    for (let i = 0; i < 3; i++) k.boxB(e.VC, 0.26, 0.05, 0.19, -0.6, top + i * 0.05, -0.15, { color: pick(f.rnd, ['#6a2a22', '#2a3a5a', '#3a4a2a']), ry: (i - 1) * 0.12 });
    // Sanduhr
    k.cylB(W, 0.05, 0.015, 0.6, top, -0.2, { seg: 8, color: WOOD.dark });
    k.geo(GEO.lathe('hourglass', lp(0, 0, 0.04, 0.0, 0.04, 0.04, 0.008, 0.075, 0.04, 0.11, 0.04, 0.15, 0, 0.15), 10), e.b2.gloss, 0.6, top + 0.015, -0.2, 1, 1, 1, { color: '#e8e0c8' });
    k.cylB(W, 0.05, 0.015, 0.6, top + 0.165, -0.2, { seg: 8, color: WOOD.dark });
    col(e, f, 0, 0, L / 2 + 0.04, D / 2, H);
    surf(e, f, 0, 0, L / 2, D / 2, H);
  },

  papers(f, e) {
    const { k, rnd } = f;
    for (let i = 0; i < 6; i++) k.boxB(e.b2.paper, 0.21, 0.004, 0.29, 0, i * 0.005, 0, { uv: 'keep', ry: (rnd() - 0.5) * 0.15 });
    k.boxB(e.b2.paper, 0.21, 0.004, 0.29, 0.24, 0, 0.06, { uv: 'keep', ry: 0.5 });
    k.boxB(e.b2.paper, 0.21, 0.004, 0.29, -0.2, 0, 0.1, { uv: 'keep', ry: -0.3 });
    k.cyl(e.VC, 0.022, 0.26, -0.05, 0.03, -0.2, { rz: Math.PI / 2, ry: 0.2, color: '#e8dcb8', seg: 8 });
    k.cyl(e.VC, 0.024, 0.02, -0.05, 0.03, -0.2, { rz: Math.PI / 2, ry: 0.2, color: '#a02a2a', seg: 8 });
  },

  lectern(f, e) {
    const { k } = f;
    const W = e.W;
    k.boxB(W, 0.5, 0.06, 0.12, 0, 0, 0, { color: WOOD.dark });
    k.boxB(W, 0.12, 0.06, 0.5, 0, 0, 0, { color: WOOD.dark });
    k.boxB(W, 0.14, 0.9, 0.14, 0, 0.06, 0, { color: '#6a4428' });
    k.sphere(W, 0.09, 0.05, 0.09, 0, 0.5, 0, { color: WOOD.dark });
    const top = k.at(0, 0.98, 0, 0, 1, 0.32);
    top.boxB(W, 0.6, 0.035, 0.46, 0, -0.035, 0, { color: '#7a5034' });
    top.boxB(W, 0.6, 0.05, 0.03, 0, -0.01, 0.23, { color: WOOD.dark });
    ccol(e, f, 0, 0, 0.3, 1.1);
  },

  map_wall(f, e) {
    const { k } = f;
    k.box(e.W, 1.82, 1.32, 0.05, 0, 0, 0.025, { color: '#4a3020' });
    k.box(e.b2.map, 1.65, 1.15, 0.01, 0, 0, 0.055, { uv: 'keep' });
    for (const [x, y] of [[-0.78, 0.53], [0.78, 0.53], [-0.78, -0.53], [0.78, -0.53]]) k.sphere(e.b2.brass, 0.018, 0.018, 0.018, x, y, 0.065);
    for (const [x, y, c] of [[0.0, -0.05, '#c02a2a'], [0.55, 0.42, '#2a5ac0'], [-0.4, -0.28, '#d8b040']] as [number, number, string][]) k.sphere(e.b2.gloss, 0.02, 0.02, 0.02, x, y, 0.07, { color: c });
  },

  stairs(f, e) {
    // steigt von lokal −Z (unten) nach +Z (oben, durch die Decke ins Obergeschoss)
    const { k } = f;
    const W = e.W;
    const H = e.spring;
    const { n, rise, run, len, width } = stairsDims(H);
    const z0 = -len / 2;
    const group = `stairs:${e.areaId}:${f.f.pos[0]},${f.f.pos[1]}`;
    for (let i = 0; i < n; i++) {
      const z = z0 + i * run;
      k.boxB(W, width - 0.08, 0.05, run + 0.04, 0, rise * (i + 1) - 0.05, z + run / 2, { color: shade(WOOD.oak, 0.95 + (i % 2) * 0.06) });
      k.boxB(W, width - 0.1, rise, 0.02, 0, rise * i, z, { color: WOOD.mid });
      // begehbare Stufe (Füße stehen auf der Trittfläche)
      walk(e, f, 0, z + run / 2, width / 2 - 0.02, run / 2, rise * (i + 1), { tag: 'stairs', group });
    }
    for (const sx of [-1, 1]) k.rod(W, sx * (width / 2 - 0.02), 0, z0, sx * (width / 2 - 0.02), H, z0 + len, 0.06, { d: 0.26, color: WOOD.dark });
    // Geländer (+X Seite)
    const rx = width / 2 + 0.02;
    for (let i = 0; i < n; i += 2) {
      const z = z0 + i * run + run / 2;
      const y = rise * (i + 1);
      k.boxB(W, 0.04, 0.9, 0.04, rx, y, z, { color: WOOD.dark });
    }
    k.rod(W, rx, 0.95 + rise, z0 + run / 2, rx, H + 0.9, z0 + len, 0.07, { d: 0.05, color: WOOD.mid });
    k.boxB(W, 0.1, 1.05, 0.1, rx, 0, z0, { color: WOOD.dark });
    // Treppenloch in der Decke
    k.boxB(e.b2.void, width + 0.3, 0.02, 1.6, 0, H - 0.003, z0 + len - 0.8, { cast: false });
    for (const sx of [-1, 1]) k.boxB(W, 0.1, 0.12, 1.7, sx * (width / 2 + 0.2), H - 0.12, z0 + len - 0.8, { color: WOOD.dark });
    k.boxB(W, width + 0.5, 0.12, 0.1, 0, H - 0.12, z0 + len - 1.6, { color: WOOD.dark });
    // Geländer (+X) als Collider – man kann nicht seitlich durch das Geländer treten; die Wandseite (−X) schließt
    // die Raumwand bzw. das Gefälle zur Seite (zu hohe Stufe → wirkt wie eine Wand, Abstieg nach unten möglich)
    col(e, f, rx + 0.02, 0, 0.06, len / 2 + 0.05, H + 1.0);
    // Unterseite: unter den hohen Stufen kann niemand stehen (Kopf an der Treppe) – Sperre unter dem oberen Drittel
    col(e, f, 0, z0 + len * 0.83, width / 2, len * 0.17, Math.max(0.2, H * 0.62));
  },

  stairs_down(f, e) {
    // Treppenschacht im Obergeschoss: Öffnung im Boden, Stufen führen nach lokal −Z hinab (unter den Boden)
    const { k } = f;
    const W = e.W;
    const { rise, run, width } = stairsDims(3.4);
    const steps = 6;
    const len = steps * run;
    const zTop = len / 2;
    const group = `stairs:${e.areaId}:${f.f.pos[0]},${f.f.pos[1]}`;
    // dunkler Schacht (Boden ist ausgespart, siehe InteriorDef.floorHoles)
    k.boxB(e.b2.void, width + 0.3, 0.02, len + 0.4, 0, -steps * rise - 0.6, 0, { cast: false });
    for (const sx of [-1, 1]) k.boxB(e.mats.plaster('#d8c8a8'), 0.08, steps * rise + 0.6, len + 0.4, sx * (width / 2 + 0.12), -steps * rise - 0.6, 0, { cast: false });
    k.boxB(e.mats.plaster('#d8c8a8'), width + 0.3, steps * rise + 0.6, 0.08, 0, -steps * rise - 0.6, -len / 2 - 0.2, { cast: false });
    for (let i = 0; i < steps; i++) {
      const z = zTop - (i + 1) * run;
      const top = -rise * (i + 1);
      k.boxB(W, width - 0.08, 0.05, run + 0.04, 0, top - 0.05, z + run / 2, { color: shade(WOOD.oak, 0.95 + (i % 2) * 0.06) });
      k.boxB(W, width - 0.1, rise, 0.02, 0, top, z + run, { color: WOOD.mid });
      walk(e, f, 0, z + run / 2, width / 2 - 0.02, run / 2, top, { tag: 'stairs', group, below: true });
    }
    // Rand der Öffnung und Geländer an drei Seiten (offen zur oberen Kante, +Z)
    const ow = width + 0.3, ol = len + 0.4;
    for (const sx of [-1, 1]) {
      k.boxB(W, 0.12, 0.08, ol, sx * (ow / 2 + 0.06), 0, 0, { color: WOOD.dark });
      for (let j = 0; j <= 4; j++) k.boxB(W, 0.05, 0.92, 0.05, sx * (ow / 2 + 0.06), 0.08, -ol / 2 + (j * ol) / 4, { color: WOOD.dark });
      k.boxB(W, 0.08, 0.08, ol + 0.1, sx * (ow / 2 + 0.06), 0.98, 0, { color: WOOD.mid });
      col(e, f, sx * (ow / 2 + 0.06), 0, 0.06, ol / 2 + 0.05, 1.05);
    }
    k.boxB(W, ow + 0.24, 0.08, 0.12, 0, 0, -ol / 2 - 0.06, { color: WOOD.dark });
    for (let j = 0; j <= 3; j++) k.boxB(W, 0.05, 0.92, 0.05, -ow / 2 + (j * ow) / 3, 0.08, -ol / 2 - 0.06, { color: WOOD.dark });
    k.boxB(W, ow + 0.3, 0.08, 0.08, 0, 0.98, -ol / 2 - 0.06, { color: WOOD.mid });
    col(e, f, 0, -ol / 2 - 0.06, ow / 2 + 0.1, 0.06, 1.05);
  },

  stairs_up(f, e) {
    // Rückseite (−Z) an der Wand: steigt von vorne (+Z) nach hinten durch einen Gang nach oben (Gruftausgang)
    const { k } = f;
    const S = e.b2.stoneVC;
    const width = 1.5;
    const n = 12;
    const rise = 0.2;
    const run = 0.32;
    const zStart = 0.75;
    const group = `stairs:${e.areaId}:${f.f.pos[0]},${f.f.pos[1]}`;
    for (let i = 0; i < n; i++) {
      const z = zStart - i * run;
      k.boxB(S, width, rise * (i + 1), run, 0, 0, z - run / 2, { color: shade('#8a857a', 0.9 + (i % 3) * 0.06), uvScale: 1.3 });
      walk(e, f, 0, z - run / 2, width / 2 - 0.02, run / 2, rise * (i + 1), { tag: 'stairs', group });
    }
    // Gangwände als Collider (der Gang führt durch die Türöffnung nach oben hinaus)
    for (const sx of [-1, 1]) col(e, f, sx * (width / 2 + 0.25), zStart - (n * run) / 2, 0.25, (n * run) / 2 + 0.3, n * rise + 2.4);
    // Gang
    const zEnd = zStart - n * run;
    const L = zStart - zEnd + 0.5;
    const zc = (zStart + zEnd) / 2 - 0.25;
    const topY = n * rise + 2.3;
    for (const sx of [-1, 1]) k.boxB(e.b2.rock, 0.5, topY, L, sx * (width / 2 + 0.25), 0, zc, { uvScale: 2 });
    // schräge Decke
    k.rod(e.b2.rock, 0, 2.5, zStart - 0.4, 0, topY - 0.15, zEnd - 0.2, width + 0.9, { d: 0.4, uvScale: 2 });
    // Licht von oben
    k.box(e.b2.outside, width, 1.6, 0.02, 0, n * rise + 1.0, zEnd - 0.2, { cast: false });
    k.boxB(S, width + 0.4, 0.3, 0.6, 0, n * rise, zEnd - 0.4, { color: '#7a766e' });
    const shaft = e.b2.shaft;
    k.geo(shaftGeo(width * 0.9, 1.4, new THREE.Vector3(0, -0.55, 0.83).normalize(), 4.5), shaft, 0, n * rise + 0.4, zEnd + 0.1, 1, 1, 1, { uv: 'keep', cast: false, recv: false, ry: Math.PI });
  },

  door_back(f, e) {
    const { k } = f;
    const W = e.W;
    const w = 1.0;
    const h = 2.1;
    for (const sx of [-1, 1]) k.boxB(W, 0.14, h + 0.1, 0.12, sx * (w / 2 + 0.07), 0, 0.04, { color: WOOD.dark });
    k.boxB(W, w + 0.42, 0.16, 0.14, 0, h, 0.05, { color: WOOD.dark });
    plankPanel(e, k, w, h - 0.02, 0, 0.01, 0.015, '#7a5434', 0, 6);
    for (const y of [0.35, h - 0.4]) k.boxB(e.b2.metal, w * 0.85, 0.06, 0.015, -0.05, y, 0.045, { color: '#2e2e30' });
    k.part(GEO.torus(0.15, 4, 12), e.b2.metal, w / 2 - 0.16, 1.05, 0.06, 0.06, 0.06, 0.06, { color: '#2e2e30' });
    k.boxB(e.b2.stoneVC, w + 0.3, 0.04, 0.3, 0, 0, 0.12, { color: '#8a857a' });
  },

  lantern_hanging(f, e) {
    const { k } = f;
    const M = e.b2.metal;
    const top = e.spring - f.y;
    k.rod(M, 0, 0.3, 0, 0, top, 0, 0.012, { seg: 4, color: '#2a2a2c' });
    k.cylB(M, 0.09, 0.2, 0, 0.18, 0, { seg: 4, ry: Math.PI / 4, top: 0.2, color: '#2a2a2c' });
    k.part(GEO.torus(0.2, 4, 10), M, 0, 0.32, 0, 0.04, 0.04, 0.04, { color: '#2a2a2c' });
    k.cylB(e.b2.lanternLit, 0.085, 0.24, 0, -0.06, 0, { seg: 4, ry: Math.PI / 4 });
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.boxB(M, 0.018, 0.26, 0.018, sx * 0.06, -0.07, sz * 0.06, { color: '#2a2a2c' });
    k.cylB(M, 0.1, 0.04, 0, -0.1, 0, { seg: 4, ry: Math.PI / 4, color: '#2a2a2c' });
    k.cylB(e.VC, 0.02, 0.06, 0, -0.06, 0, { color: '#f0e8d0', seg: 6 });
    flame(e, k, 0, 0.005, 0, 0.05, '#ffb050', 0.6);
  },

  antlers(f, e) {
    const { k } = f;
    const bone = '#e0d4b8';
    k.part(GEO.cyl(8), e.W, 0, 0, 0.02, 0.22, 0.04, 0.28, { rx: Math.PI / 2, color: '#6a4428' });
    k.sphere(e.VC, 0.09, 0.11, 0.07, 0, -0.02, 0.08, { color: bone });
    for (const sx of [-1, 1]) {
      const pts: [number, number, number][] = [[sx * 0.06, 0.06, 0.1], [sx * 0.25, 0.18, 0.18], [sx * 0.38, 0.38, 0.2], [sx * 0.42, 0.62, 0.15], [sx * 0.36, 0.8, 0.1]];
      for (let i = 0; i + 1 < pts.length; i++) {
        const [ax, ay, az] = pts[i];
        const [bx, by, bz] = pts[i + 1];
        k.rod(e.VC, ax, ay, az, bx, by, bz, 0.028 - i * 0.004, { seg: 5, color: bone });
      }
      for (let i = 1; i < 4; i++) {
        const [ax, ay, az] = pts[i];
        k.rod(e.VC, ax, ay, az, ax - sx * 0.08, ay + 0.18, az + 0.06, 0.016, { seg: 4, color: bone });
      }
    }
  },

  mug_set(f, e) {
    const { k, rnd } = f;
    mugAt(e, k, -0.15, 0, 0.05, rnd() * 6);
    mugAt(e, k, 0.12, 0, -0.08, rnd() * 6, true);
    mugAt(e, k, 0.2, 0, 0.15, rnd() * 6);
    k.geo(GEO.lathe('pitcher', lp(0, 0, 0.06, 0, 0.08, 0.06, 0.07, 0.14, 0.045, 0.19, 0.06, 0.22, 0, 0.22), 10), e.b2.gloss, -0.05, 0, -0.2, 1.1, 1.1, 1.1, { color: '#b86a3a' });
  },

  plates(f, e) {
    const { k, rnd } = f;
    const plate = (x: number, z: number) => {
      k.geo(GEO.lathe('plate', lp(0, 0, 0.09, 0, 0.13, 0.02, 0.135, 0.025, 0.1, 0.012, 0, 0.012), 14), e.b2.gloss, x, 0, z, 1, 1, 1, { color: '#ddd3be' });
    };
    plate(-0.2, 0.05);
    plate(0.2, -0.05);
    k.sphere(e.VC, 0.08, 0.04, 0.05, -0.2, 0.04, 0.05, { color: '#b07a3a' });
    k.part(GEO.cyl(3, 1), e.VC, -0.12, 0.03, 0.1, 0.05, 0.04, 0.05, { color: '#e8c050' });
    k.cyl(e.VC, 0.022, 0.16, 0.2, 0.035, -0.05, { rz: Math.PI / 2, ry: 0.4, color: '#8a3a22', seg: 6 });
    k.sphere(e.b2.gloss, 0.04, 0.038, 0.04, 0.27, 0.05, -0.0, { color: '#c8302a' });
    k.box(e.b2.metal, 0.015, 0.004, 0.17, 0.05, 0.002, 0.1, { color: '#a0a4a8', ry: 0.3 });
    k.geo(GEO.lathe('bowl', lp(0, 0, 0.05, 0, 0.09, 0.03, 0.1, 0.07, 0.092, 0.07, 0.083, 0.035, 0, 0.03), 12), e.W, 0.02, 0, 0.2, 1, 1, 1, { color: '#8a6040' });
    k.cylB(e.VC, 0.085, 0.01, 0.02, 0.055, 0.2, { color: '#8a5a2a', seg: 12 });
    void rnd;
  },

  scales(f, e) {
    const { k } = f;
    const B = e.b2.brass;
    k.boxB(e.W, 0.34, 0.04, 0.18, 0, 0, 0, { color: WOOD.dark });
    k.cylB(B, 0.018, 0.42, 0, 0.04, 0, { seg: 8 });
    k.box(B, 0.46, 0.02, 0.02, 0, 0.45, 0, {});
    k.cone(B, 0.03, 0.06, 0, 0.5, 0, { seg: 6 });
    for (const sx of [-1, 1]) {
      for (const dz of [-0.04, 0.04]) k.rod(B, sx * 0.22, 0.45, 0, sx * 0.22, 0.2, dz, 0.004, { seg: 3 });
      k.geo(GEO.lathe('pan', lp(0, 0, 0.07, 0, 0.09, 0.025, 0, 0.02), 12), B, sx * 0.22, 0.18, 0, 1, 1, 1);
    }
    for (let i = 0; i < 3; i++) k.cylB(B, 0.018 + i * 0.006, 0.025 + i * 0.01, -0.1 + i * 0.06, 0.04, 0.12, { seg: 8 });
    k.geo(rockGeo(160, 0, 0.3), e.VC, 0.22, 0.2, 0, 0.04, 0.03, 0.04, { color: '#c8b080' });
  },

  hanging_goods(f, e) {
    const { k, rnd } = f;
    const top = e.spring - f.y;
    k.cyl(e.W, 0.035, 1.8, 0, 0, 0, { rz: Math.PI / 2, seg: 6, color: WOOD.mid });
    for (const sx of [-1, 1]) k.rod(e.VC, sx * 0.8, 0, 0, sx * 0.78, top, 0, 0.01, { seg: 4, color: '#b8a070' });
    let x = -0.8;
    let i = 0;
    while (x < 0.8) {
      const t = i++ % 5;
      if (t === 0) {
        // Würste
        for (let j = 0; j < 4; j++) k.cyl(e.VC, 0.025, 0.2, x + j * 0.04, -0.15 - j * 0.02, 0, { seg: 6, color: '#8a3a22', rz: (j - 1.5) * 0.08 });
        x += 0.22;
      } else if (t === 1) {
        // Knoblauchzopf
        for (let j = 0; j < 6; j++) k.sphere(e.VC, 0.035, 0.032, 0.035, x + (j % 2) * 0.03, -0.06 - j * 0.06, 0, { color: '#efe8d8', w: 6, h: 5 });
        x += 0.14;
      } else if (t === 2) {
        // Schinken
        k.rod(e.VC, x, 0, 0, x, -0.12, 0, 0.006, { seg: 3, color: '#c8b080' });
        k.geo(GEO.lathe('ham', lp(0, 0, 0.09, 0.03, 0.12, 0.14, 0.08, 0.26, 0.03, 0.32, 0, 0.33), 10), e.VC, x, -0.48, 0, 1, 1, 1, { color: '#9a4a2a' });
        x += 0.28;
      } else if (t === 3) {
        // Kupfertopf
        k.rod(e.VC, x, 0, 0, x, -0.1, 0, 0.006, { seg: 3, color: '#3a3a3a' });
        k.geo(GEO.lathe('potH', lp(0, 0, 0.1, 0, 0.12, 0.04, 0.12, 0.12, 0.13, 0.13, 0, 0.13), 12), e.b2.metal, x, -0.25, 0, 1, 1, 1, { color: '#c07a4a' });
        x += 0.28;
      } else {
        // Zwiebeln
        for (let j = 0; j < 5; j++) k.sphere(e.VC, 0.04, 0.038, 0.04, x + (j % 2) * 0.035, -0.06 - j * 0.065, 0, { color: '#b8783a', w: 6, h: 5 });
        x += 0.14;
      }
      x += 0.05 + rnd() * 0.04;
    }
  },

  bread_basket(f, e) {
    const { k } = f;
    k.geo(GEO.lathe('breadbasket', lp(0.12, 0, 0.16, 0.03, 0.2, 0.1, 0.19, 0.11, 0.15, 0.025, 0, 0.025), 12), e.b2.woodDS, 0, 0, 0, 1, 1, 0.75, { color: '#c8a068' });
    k.boxB(e.b2.fabricVC, 0.3, 0.004, 0.25, 0, 0.08, 0, { color: '#e8dcc8', ry: 0.6, rx: 0.1 });
    k.sphere(e.VC, 0.09, 0.05, 0.06, -0.04, 0.1, 0, { color: '#b07a3a', ry: 0.4 });
    k.sphere(e.VC, 0.05, 0.04, 0.05, 0.08, 0.11, 0.04, { color: '#c08a4a' });
    k.sphere(e.VC, 0.05, 0.04, 0.05, 0.06, 0.1, -0.06, { color: '#a87038' });
  },

  stone_coffin(f, e) {
    const { k, rnd } = f;
    const S = e.b2.rockVC;
    const c = shade('#a8a296', 0.9 + rnd() * 0.15);
    k.boxB(S, 0.95, 0.6, 2.05, 0, 0, 0, { color: c });
    k.boxB(S, 1.02, 0.08, 2.12, 0, 0.0, 0, { color: shade(c, 0.85) });
    const lid = k.at(0, 0.6, 0, rnd() * 0.05 - 0.025);
    lid.boxB(S, 1.0, 0.1, 2.1, 0, 0, 0.0, { color: shade(c, 1.05) });
    lid.boxB(S, 0.8, 0.05, 1.9, 0, 0.1, 0, { color: shade(c, 1.0) });
    lid.box(S, 0.08, 0.02, 1.0, 0, 0.16, -0.2, { color: shade(c, 0.85) });
    lid.box(S, 0.5, 0.02, 0.08, 0, 0.16, -0.45, { color: shade(c, 0.85) });
    for (let i = 0; i < 2; i++) k.box(e.b2.soot, 0.012, 0.25, 0.02, -0.2 + i * 0.5, 0.3, 1.04, { rz: 0.4 - i * 0.8 });
    if (rnd() < 0.7) k.geo(rockGeo(170, 0, 0.2), e.b2.leaf, 0.3, 0.63, 0.7, 0.2, 0.04, 0.25, { color: '#3e5034' });
    col(e, f, 0, 0, 0.51, 1.06, 0.78);
    surf(e, f, 0, 0, 0.4, 0.9, 0.76);
  },

  bones(f, e) {
    const { k, rnd } = f;
    const bone = '#d8ccb0';
    const n = (f.f.variant ?? 0) % 2 ? 9 : 6;
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2;
      const d = rnd() * 0.45;
      const kk = k.at(Math.cos(a) * d, 0.025, Math.sin(a) * d, rnd() * 6);
      const len = 0.18 + rnd() * 0.22;
      kk.cyl(e.VC, 0.018, len, 0, 0, 0, { rz: Math.PI / 2, seg: 5, color: bone });
      for (const sx of [-1, 1]) kk.sphere(e.VC, 0.03, 0.026, 0.03, (sx * len) / 2, 0.005, 0, { color: bone, w: 6, h: 4 });
    }
    // Schädel
    const sk = k.at(0.1, 0, -0.05, rnd() * 3);
    sk.sphere(e.VC, 0.1, 0.09, 0.12, 0, 0.09, 0, { color: bone });
    sk.sphere(e.VC, 0.07, 0.05, 0.06, 0, 0.04, 0.08, { color: shade(bone, 0.95) });
    for (const sx of [-1, 1]) sk.sphere(e.b2.void, 0.025, 0.025, 0.015, sx * 0.04, 0.1, 0.1, {});
    for (let i = 0; i < 3; i++) k.part(GEO.torus(0.05, 3, 10, Math.PI), e.VC, -0.2 + i * 0.06, 0.02, 0.2, 0.12, 0.12, 0.12, { rx: Math.PI / 2, rz: 0.2, color: bone });
  },

  cobweb(f, e) {
    const sx = Math.sign(f.x) || 1;
    const sz = Math.sign(f.z) || 1;
    const hw = e.def.size[0] / 2;
    const hd = e.def.size[1] / 2;
    const v = (f.f.variant ?? 0) % 2;
    const webs: [number, number, number][] = [[e.spring - 0.04, 1.3 + v * 0.3, 0.5], [e.spring - 1.1 - v * 0.3, 0.8, 0.55]];
    const k = new Kit(e.ctx.sink);
    for (const [y, size, drop] of webs) {
      const C = new THREE.Vector3(sx * hw - sx * 0.02, y, sz * hd - sz * 0.02);
      const A = new THREE.Vector3(sx * hw - sx * 0.02, y - drop, sz * hd - sz * size);
      const B = new THREE.Vector3(sx * hw - sx * size, y - drop, sz * hd - sz * 0.02);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([C.x, C.y, C.z, A.x, A.y, A.z, B.x, B.y, B.z], 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 0, 0], 2));
      g.computeVertexNormals();
      k.geo(g, e.b2.cobweb, 0, 0, 0, 1, 1, 1, { uv: 'keep', cast: false });
    }
  },

  urn(f, e) {
    const { k } = f;
    const v = (f.f.variant ?? 0) % 2;
    const prof = lp(0, 0, 0.12, 0, 0.1, 0.04, 0.2, 0.22, 0.22, 0.32, 0.14, 0.48, 0.1, 0.52, 0.13, 0.56, 0, 0.56);
    if (v === 0) {
      k.geo(GEO.lathe('urn', prof, 14), e.b2.gloss, 0, 0, 0, 1, 1, 1, { color: '#7a5a44' });
      k.cyl(e.VC, 0.205, 0.04, 0, 0.3, 0, { seg: 14, open: true, color: '#c8a050' });
      k.part(GEO.hemi(10, 3), e.b2.gloss, 0, 0.56, 0, 0.13, 0.06, 0.13, { color: '#6a4a38' });
    } else {
      const kk = k.at(0, 0.18, 0, 0.8, 1, 0, Math.PI / 2 - 0.2);
      kk.geo(GEO.lathe('urn', prof, 14), e.b2.gloss, 0, -0.28, 0, 1, 1, 1, { color: '#8a8070' });
      k.part(GEO.hemi(10, 3), e.VC, 0.35, 0, 0.1, 0.25, 0.04, 0.2, { color: '#6a6660' });
      for (let i = 0; i < 4; i++) k.geo(rockGeo(180 + i, 0, 0.4), e.b2.gloss, -0.2 + i * 0.1, 0.02, 0.25, 0.05, 0.02, 0.04, { color: '#8a8070' });
    }
    ccol(e, f, 0, 0, 0.24, 0.6);
  },

  rubble(f, e) {
    const { k, rnd, s } = f;
    for (let i = 0; i < 12; i++) {
      const a = rnd() * Math.PI * 2;
      const d = rnd() * 0.9 * s;
      const sz = (0.12 + rnd() * 0.22) * s;
      if (i % 3 === 0) k.box(e.b2.rockVC, sz * 1.6, sz, sz * 1.1, Math.cos(a) * d, sz * 0.4, Math.sin(a) * d, { rx: rnd() * 0.5, ry: rnd() * 3, rz: rnd() * 0.5, color: shade('#8a857a', 0.8 + rnd() * 0.3) });
      else k.geo(rockGeo(190 + (i % 7), 0, 0.3), e.b2.rockVC, Math.cos(a) * d, sz * 0.5, Math.sin(a) * d, sz, sz * 0.8, sz, { color: shade('#8a857a', 0.8 + rnd() * 0.3) });
    }
    k.part(GEO.hemi(10, 3), e.VC, 0, 0, 0, 1.0 * s, 0.12 * s, 0.9 * s, { color: '#5a564e' });
    ccol(e, f, 0, 0, 0.65 * s, 0.5 * s);
  },

  brazier(f, e) {
    const { k } = f;
    const M = e.b2.metal;
    const color = f.f.color ?? '#ff8a2a';
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      k.rod(M, Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3, Math.cos(a) * 0.16, 0.7, Math.sin(a) * 0.16, 0.025, { seg: 5, color: '#2a2a2c' });
      k.sphere(M, 0.04, 0.03, 0.04, Math.cos(a) * 0.3, 0.02, Math.sin(a) * 0.3, { color: '#2a2a2c' });
    }
    k.part(GEO.torus(0.08, 4, 14), M, 0, 0.35, 0, 0.22, 0.22, 0.22, { rx: Math.PI / 2, color: '#2a2a2c' });
    k.geo(GEO.lathe('brazierBowl', lp(0, 0, 0.12, 0.0, 0.26, 0.1, 0.32, 0.2, 0.3, 0.21, 0.24, 0.12, 0, 0.1), 14), M, 0, 0.66, 0, 1, 1, 1, { color: '#2a2a2c' });
    const glowCol = mix(color, '#ffffff', 0.25);
    k.part(GEO.hemi(10, 3), e.b2.ember(glowCol, 2.2), 0, 0.8, 0, 0.26, 0.06, 0.26, {});
    for (let i = 0; i < 7; i++) k.geo(rockGeo(200 + i, 0, 0.3), e.b2.soot, Math.cos(i) * 0.15, 0.84, Math.sin(i) * 0.15, 0.06, 0.04, 0.06);
    useEmbers(e.ctx);
    addFire(e.ctx, k.point(0, 0.84, 0), 0.5, color, 0.8, 13 + Math.round(f.x * 10));
    ccol(e, f, 0, 0, 0.3, 1.0);
  },

  rune_glow(f, e) {
    const k = e.def.walls === 'cave' ? f.k.at(0, 0, 0.34) : f.k;
    k.box(e.b2.ashlarVC, 2.9, 1.5, 0.06, 0, 0, 0.03, { color: '#5a5650' });
    k.box(e.b2.runes, 2.7, 1.35, 0.01, 0, 0, 0.07, { uv: 'keep', cast: false });
    const mat = e.b2.runes;
    e.ctx.updaters.push((_dt, u) => {
      mat.opacity = 0.75 + 0.25 * Math.sin(u.time * 1.3);
    });
  },
};

// ───────────────────────────── Hilfsmodelle ─────────────────────────────

function herbBundle(e: FurnEnv, k: Kit, x: number, y: number, z: number, rnd: () => number, len = 0.3): void {
  const col = pick(rnd, ['#6a8a4a', '#7a7a3a', '#8a6a9a', '#5a7a3a', '#9a8a4a', '#6a5a3a']);
  k.rod(e.VC, x, y, z, x, y - 0.06, z, 0.006, { color: '#b8a070', seg: 3 });
  k.cyl(e.VC, 0.022, 0.05, x, y - 0.08, z, { color: '#8a6a3a', seg: 6 });
  k.part(GEO.cone(7), e.b2.leaf, x, y - 0.1 - len / 2, z, 0.08 + rnd() * 0.03, len, 0.08 + rnd() * 0.03, { rx: Math.PI, color: col });
  for (let i = 0; i < 4; i++) k.sphere(e.b2.leaf, 0.035, 0.07, 0.02, x + (rnd() - 0.5) * 0.1, y - 0.15 - rnd() * len * 0.8, z + (rnd() - 0.5) * 0.08, { color: shade(col, 0.85 + rnd() * 0.3), rz: rnd() });
}

function barrel(e: FurnEnv, k: Kit, x: number, y: number, z: number, lid: boolean): void {
  k.geo(staveLatheGeo('barrel', BARREL_PROFILE, '#a87448'), e.W, x, y, z, 1, 1, 1, { keepColors: true });
  for (const yy of [0.1, 0.3, 0.6, 0.8]) k.cyl(e.b2.metal, 0.25 + 0.05 * Math.sin((yy / 0.9) * Math.PI) + 0.006, 0.032, x, y + yy, z, { seg: 14, open: true, color: '#3e3c3a' });
  if (lid) k.cylB(e.W, 0.255, 0.03, x, y + 0.9, z, { seg: 14, color: '#8a5c36' });
}

function crate(e: FurnEnv, k: Kit, x: number, y: number, z: number, s: number): void {
  const color = '#b8925e';
  const slat = shade(color, 0.72);
  const kk = k.at(x, y, z);
  kk.boxB(e.W, s - 0.04, s - 0.04, s - 0.04, 0, 0.02, 0, { color });
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) kk.boxB(e.W, 0.06, s, 0.06, (a * (s - 0.06)) / 2, 0, (b * (s - 0.06)) / 2, { color: slat });
    kk.boxB(e.W, s, 0.06, 0.03, 0, s - 0.06, (a * s) / 2, { color: slat });
    kk.boxB(e.W, s, 0.06, 0.03, 0, 0, (a * s) / 2, { color: slat });
    kk.rod(e.W, -s / 2 + 0.05, 0.08, (a * s) / 2, s / 2 - 0.05, s - 0.08, (a * s) / 2, 0.05, { d: 0.025, color: slat });
  }
}

function buildBed(f: F, e: FurnEnv, width: number): void {
  const { k, rnd } = f;
  const L = 2.05;
  const W = e.W;
  const c = '#7a5034';
  const F = e.b2.fabricVC;
  const quilt = f.f.color ?? pick(rnd, ['#8a3a3a', '#3a5a7a', '#5a6a3a', '#7a4a6a']);
  for (const sx of [-1, 1]) {
    k.boxB(W, 0.06, 0.22, L, sx * (width / 2 - 0.03), 0.18, 0, { color: c });
    k.boxB(W, 0.09, 1.1, 0.09, sx * (width / 2 - 0.045), 0, -L / 2 + 0.045, { color: shade(c, 0.85) });
    k.boxB(W, 0.09, 0.75, 0.09, sx * (width / 2 - 0.045), 0, L / 2 - 0.045, { color: shade(c, 0.85) });
    k.sphere(W, 0.05, 0.05, 0.05, sx * (width / 2 - 0.045), 1.12, -L / 2 + 0.045, { color: shade(c, 0.85) });
  }
  k.boxB(W, width - 0.1, 0.65, 0.04, 0, 0.35, -L / 2 + 0.05, { color: c });
  k.boxB(W, width - 0.1, 0.06, 0.06, 0, 1.0, -L / 2 + 0.05, { color: shade(c, 0.85) });
  k.boxB(W, width - 0.1, 0.35, 0.04, 0, 0.3, L / 2 - 0.05, { color: c });
  // Matratze, Laken, Decke, Kissen
  k.boxB(F, width - 0.1, 0.17, L - 0.12, 0, 0.38, 0, { color: '#e6dcc4' });
  const ql = L * 0.64;
  k.boxB(F, width - 0.04, 0.045, ql, 0, 0.53, L / 2 - 0.06 - ql / 2, { color: quilt });
  for (const sx of [-1, 1]) k.boxB(F, 0.02, 0.22, ql, sx * (width / 2 - 0.01), 0.33, L / 2 - 0.06 - ql / 2, { color: shade(quilt, 0.9) });
  k.boxB(F, width - 0.04, 0.05, 0.16, 0, 0.535, L / 2 - 0.06 - ql + 0.02, { color: '#efe6d2' });
  // Steppmuster
  for (let i = 1; i < 4; i++) k.boxB(F, width - 0.06, 0.004, 0.012, 0, 0.576, L / 2 - 0.06 - ql + (i * ql) / 4, { color: shade(quilt, 0.75) });
  const pillows = width > 1.3 ? [-width / 4, width / 4] : [0];
  for (const px of pillows) k.sphere(F, Math.min(0.32, width * 0.3), 0.07, 0.17, px, 0.6, -L / 2 + 0.28, { color: '#f2ece0' });
  if (rnd() < 0.6) k.box(F, 0.6, 0.03, 0.5, width / 2 - 0.25, 0.58, L / 2 - 0.35, { color: shade(quilt, 1.25), ry: 0.3 });
  e.ctx.colliders.push(boxCol(f.x, f.z, width / 2, L / 2, f.rot, f.y, f.y + 0.6, 'furniture'));
}

function buildFireplace(f: F, e: FurnEnv): void {
  const { k, s } = f;
  const S = e.b2.stoneVC;
  const stone = '#a8a092';
  const Wd = 2.0 * s;
  const D = 0.8;
  const H = e.spring;
  // Herdplatte
  k.boxB(S, Wd + 0.3, 0.15, 0.95, 0, 0, 0.3, { color: shade(stone, 0.85) });
  // Wangen
  for (const sx of [-1, 1]) k.boxB(S, 0.42, 1.05, D, sx * (Wd / 2 - 0.21), 0.15, 0, { color: stone, uvScale: 1.2 });
  // Feuerraum
  k.boxB(e.b2.soot, Wd - 0.84, 1.05, 0.06, 0, 0.15, -D / 2 + 0.03, {});
  k.boxB(e.b2.soot, Wd - 0.84, 0.02, D, 0, 0.15, 0, {});
  for (const sx of [-1, 1]) k.boxB(e.b2.soot, 0.02, 1.05, D - 0.06, sx * (Wd / 2 - 0.43), 0.15, 0.03, {});
  // Sturz & Kaminsims
  k.boxB(e.W, Wd + 0.12, 0.22, 0.3, 0, 1.2, D / 2 - 0.12, { color: WOOD.dark });
  k.boxB(e.W, Wd + 0.3, 0.07, 0.4, 0, 1.42, D / 2 - 0.12, { color: '#5a3a24' });
  k.boxB(S, Wd - 0.1, 0.25, D, 0, 1.2, -0.02, { color: stone });
  // Kaminbrust bis zur Decke
  k.boxB(S, Wd - 0.35, H - 1.45, 0.6, 0, 1.45, -0.1, { color: shade(stone, 0.95), uvScale: 1.3 });
  // Feuerböcke, Scheite, Glut
  for (const sx of [-1, 1]) {
    k.boxB(e.b2.metal, 0.04, 0.22, 0.04, sx * 0.3, 0.17, 0.25, { color: '#2a2a2c' });
    k.boxB(e.b2.metal, 0.04, 0.04, 0.45, sx * 0.3, 0.2, 0.05, { color: '#2a2a2c' });
  }
  k.boxB(e.b2.ember('#ff5a18', 2.6), Wd - 1.0, 0.03, 0.5, 0, 0.17, 0.0, {});
  for (let i = 0; i < 3; i++) k.cyl(e.W, 0.07, 0.75, (i - 1) * 0.12, 0.28 + (i === 1 ? 0.1 : 0), 0.0, { rz: Math.PI / 2, ry: (i - 1) * 0.35, seg: 7, color: '#4a3424' });
  for (let i = 0; i < 6; i++) k.geo(rockGeo(210 + i, 0, 0.3), i % 2 ? e.b2.soot : e.b2.ember('#ff7a20', 2.0), -0.3 + i * 0.12, 0.2, 0.15, 0.05, 0.03, 0.05);
  useEmbers(e.ctx);
  addFire(e.ctx, k.point(0, 0.22, 0.02), 0.65 * Math.min(1.2, s), '#ff8a2a', 1.3, Math.round(f.x * 7 + f.z * 3));
  // Kesselhaken, falls kein Kochtopf davor
  const pot = e.def.furniture.some((o) => o.type === 'cooking_pot' && Math.hypot(o.pos[0] - f.x, o.pos[1] - f.z) < 1.3);
  if (!pot) {
    k.rod(e.b2.metal, -0.45, 0.4, -0.25, -0.45, 1.05, -0.25, 0.02, { seg: 5, color: '#2a2a2c' });
    k.rod(e.b2.metal, -0.45, 0.98, -0.25, 0.05, 0.98, -0.05, 0.02, { seg: 5, color: '#2a2a2c' });
    k.rod(e.b2.metal, 0.05, 0.98, -0.05, 0.05, 0.85, -0.05, 0.008, { seg: 4, color: '#2a2a2c' });
    k.geo(GEO.lathe('kettle', lp(0, 0, 0.1, 0, 0.15, 0.06, 0.15, 0.16, 0.08, 0.22, 0, 0.23), 12), e.b2.metal, 0.05, 0.6, -0.05, 1, 1, 1, { color: '#2a2a2c' });
    k.part(GEO.torus(0.06, 4, 12, Math.PI), e.b2.metal, 0.05, 0.82, -0.05, 0.12, 0.12, 0.12, { color: '#2a2a2c' });
    addSteam(e.ctx, k.point(0.05, 0.85, -0.05), 0.1, 0.6, 4);
  }
  // Kaminsims-Deko
  const top = 1.49;
  const r = f.rnd;
  candleAt(e, k, -Wd / 2 + 0.25, top, D / 2 - 0.12, 0.16);
  candleAt(e, k, Wd / 2 - 0.25, top, D / 2 - 0.12, 0.12);
  k.geo(GEO.lathe('pitcher', lp(0, 0, 0.06, 0, 0.08, 0.06, 0.07, 0.14, 0.045, 0.19, 0.06, 0.22, 0, 0.22), 10), e.b2.gloss, -0.35, top, D / 2 - 0.15, 1, 1, 1, { color: pick(r, ['#b86a3a', '#3a5a8a']) });
  for (let i = 0; i < 2; i++) k.cylB(e.b2.gloss, 0.11, 0.012, 0.1 + i * 0.25, top + 0.12, D / 2 - 0.25, { rx: Math.PI / 2 - 0.2, color: '#e0d8c4', seg: 14 });
  for (let i = 0; i < 3; i++) herbBundle(e, k, -0.6 + i * 0.5, 1.4, D / 2 + 0.06, r, 0.25);
  col(e, f, 0, 0.1, Wd / 2 + 0.1, 0.5, 1.5);
}

/** Lanzettbogen (Spitzbogen) als Shape, Unterkante y=0 */
export function lancetShape(w: number, h: number): THREE.Shape {
  const s = new THREE.Shape();
  const r = w;
  const archH = Math.sqrt(r * r - (w / 2) * (w / 2));
  const yS = h - archH;
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, yS);
  s.absarc(-w / 2, yS, r, 0, Math.acos(0.5), false);
  s.absarc(w / 2, yS, r, Math.PI - Math.acos(0.5), Math.PI, false);
  s.lineTo(-w / 2, 0);
  return s;
}

function lancetPath(w: number, h: number, yOff: number): THREE.Path {
  const p = new THREE.Path();
  const r = w;
  const archH = Math.sqrt(r * r - (w / 2) * (w / 2));
  const yS = h - archH;
  p.moveTo(-w / 2, yOff);
  p.lineTo(-w / 2, yS + yOff);
  p.absarc(w / 2, yS + yOff, r, Math.PI, Math.PI - Math.acos(0.5), true);
  p.absarc(-w / 2, yS + yOff, r, Math.acos(0.5), 0, true);
  p.lineTo(w / 2, yOff);
  p.lineTo(-w / 2, yOff);
  return p;
}

let coloredShaftMat: THREE.MeshBasicMaterial | null = null;
function coloredShaft(b2: B2Mats): THREE.MeshBasicMaterial {
  if (!coloredShaftMat) {
    coloredShaftMat = new THREE.MeshBasicMaterial({ map: b2.shaft.map, color: '#a8c0ff', transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  }
  return coloredShaftMat;
}

/** Lichtbahn: Prisma von einem Rechteck (Breite w, Höhe h, in XY bei z=0, zentriert) entlang dir, Länge L; u läuft entlang der Bahn */
export function shaftGeo(w: number, h: number, dir: THREE.Vector3, L: number): THREE.BufferGeometry {
  const c = [
    new THREE.Vector3(-w / 2, -h / 2, 0),
    new THREE.Vector3(w / 2, -h / 2, 0),
    new THREE.Vector3(w / 2, h / 2, 0),
    new THREE.Vector3(-w / 2, h / 2, 0),
  ];
  const off = dir.clone().multiplyScalar(L);
  const pos: number[] = [];
  const uv: number[] = [];
  for (let i = 0; i < 4; i++) {
    const a = c[i];
    const b = c[(i + 1) % 4];
    const a2 = a.clone().add(off);
    const b2 = b.clone().add(off);
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, b2.x, b2.y, b2.z, a.x, a.y, a.z, b2.x, b2.y, b2.z, a2.x, a2.y, a2.z);
    uv.push(0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0);
  }
  // diagonale Mittelfläche für mehr Volumen
  const d0 = c[0], d2 = c[2];
  const d0b = d0.clone().add(off), d2b = d2.clone().add(off);
  pos.push(d0.x, d0.y, d0.z, d2.x, d2.y, d2.z, d2b.x, d2b.y, d2b.z, d0.x, d0.y, d0.z, d2b.x, d2b.y, d2b.z, d0b.x, d0b.y, d0b.z);
  uv.push(0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
