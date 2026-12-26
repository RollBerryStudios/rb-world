import * as THREE from 'three';
import { stoneHead } from './figure_parts';
import { BARREL_OPEN, JAR_CLOTH, KEG_PROFILE, bouquetGeo, chestBody, chestLid, curledSheet, effigy, fringeGeo, lancetRelief, rugSheet, shardGeo, sleeveGeo, spokedWheel, trophyShield } from './furniture_extras';
import { HERBS, boneGeo, bookGeo, bottle, candleGeo, drapeGeo, foldedGeo, foodGeo, globeGeo, helmGeo, herbGeo, jar, openBookGeo, pillowGeo, pot, quiltGeo, ropeCoilGeo, runnerGeo, sackGeo, skullGeo, tabardGeo, tableclothGeo, tankard, tongsGeo, tubeGeo, turnedGeo, wickerGeo, yarnBall, bellowsLeatherGeo, mailShirtGeo, tallPlantGeo } from './goods';
import { armsAt, axeHead, bellowsPlate, benchCheek, bucketAt, coalBed, copperPot, discBoard, horseshoe, ingotGeo, inkwell, knifeAt, ladderSlat, leafCapital, masonry, mushroomAt, oakCrest, openBox, panelDoor, pewEnd, put, quillGeo, ringPull, robeGeo, roundShield, sawBlade, scrollAt, seatBoard, stewSurface, strapHinge, sunDisc, turnedLeg, voussoirs } from './furniture_parts';
import { foliageGeometry, foliageMaterial } from '../nature/trees';
import type { InteriorDef, InteriorFurniture, RegionDef } from '../../data/types';
import type { BuildContext } from './sink';
import type { MaterialLibrary } from './materials';
import {
  Kit, GEO, boxCol, circleCol, rotXZ, rngFor, pick, shade, mix, lp, rockGeo, staveLatheGeo, WOOD, registerSurface, snapToSurface, type B2Mats,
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
  const k = f.k.withDetail('detail');
  if (amb === 'home') put(k, tableclothGeo(L + 0.03, D + 0.03, 0.24, '#e4dcc8', '#8f3a32', '#97423a'), e.b2.fabricVC, 0, H, 0);
  else if (amb === 'hall') put(k, tableclothGeo(L + 0.03, D + 0.03, 0.3, '#4e2230', '#a88848'), e.b2.fabricVC, 0, H, 0);
  else if (amb === 'tavern' && f.rnd() < 0.6) put(k, runnerGeo(L + 0.02, 0.38, 0.17, '#c0ab82', '#7c4032'), e.b2.fabricVC, 0, H, 0);
}

function candleAt(e: FurnEnv, k: Kit, x: number, y: number, z: number, h = 0.13, holder = true): void {
  if (holder) {
    // Schale mit Rand, Tülle und Fingerring
    put(k, turnedGeo([[0, 0], [0.05, 0], [0.058, 0.008], [0.062, 0.02], [0.058, 0.02], [0.048, 0.008], [0.02, 0.007], [0.021, 0.034], [0.026, 0.037], [0.018, 0.037], [0, 0.036]], 14, '#c69a4c'), e.b2.metal, x, y, z);
    put(k, tubeGeo([[0.055, 0.015, 0], [0.085, 0.03, 0], [0.1, 0.018, 0], [0.085, 0.002, 0], [0.058, 0.008, 0]], 0.0045, 6, '#b88c42'), e.b2.metal, x, y, z);
  }
  const by = y + (holder ? 0.03 : 0);
  put(k, candleGeo(0.016, h, Math.round(h * 100) % 5, !holder), e.VC, x, by, z);
  flame(e, k, x, by + h + 0.004, z, 0.055);
}

function jarAt(e: FurnEnv, k: Kit, x: number, y: number, z: number, h: number, r: number, color: string, glow = false): void {
  if (glow) {
    k.geo(GEO.lathe('jar', lp(0, 0, 0.9, 0, 1, 0.12, 1, 0.82, 0.72, 0.92, 0.72, 1, 0, 1), 10), e.b2.unlit, x, y, z, r, h, r, { color });
    k.cylB(e.VC, r * 0.78, h * 0.12, x, y + h * 0.98, z, { color: '#9a7048', seg: 8 });
    return;
  }
  // Größe und Farbe entscheiden über den Verschluss (gleiches Glas ⇒ gleicher Deckel)
  const cloth = Math.round(h * 1000 + r * 5000) % 3 !== 0;
  k.geo(jar(color, cloth ? 'cloth' : 'cork', cloth ? JAR_CLOTH[Math.round(h * 777) % JAR_CLOTH.length] : '#a07a50'), e.b2.gloss, x, y, z, r, h, r, { keepColors: true });
}

function bottleAt(e: FurnEnv, k: Kit, x: number, y: number, z: number, h: number, color: string): void {
  const shape = Math.round(h * 1000 + x * 300) % 3;
  const v = Math.abs(shape);
  k.geo(bottle(v, color, v !== 1), e.b2.gloss, x, y, z, h, h, h, { keepColors: true, ry: (x * 7) % 1 });
}

function mugAt(e: FurnEnv, k: Kit, x: number, y: number, z: number, ry = 0, pewter = false): void {
  k.geo(tankard(pewter ? 'pewter' : 'wood'), pewter ? e.b2.metal : e.VC, x, y, z, 1, 1, 1, { ry, keepColors: true });
}

function bookRow(e: FurnEnv, k: Kit, x0: number, x1: number, y: number, z: number, depth: number, rnd: () => number, maxH = 0.3): void {
  const cols = ['#5e2a22', '#3c4730', '#2c3a52', '#6e5230', '#452a36', '#7c6c50', '#533826', '#2c4444', '#84382a'];
  const labels = ['#2a1a12', '#5a1f1a', '#26321e', '#c0a870'];
  let x = x0;
  while (x < x1 - 0.03) {
    const r = rnd();
    if (r < 0.06) {
      x += 0.08 + rnd() * 0.12; // Lücke
      continue;
    }
    if (r < 0.14 && x1 - x > 0.3) {
      // liegender Stapel, Rücken zum Betrachter
      const n = 2 + Math.floor(rnd() * 3);
      let y0 = y;
      for (let i = 0; i < n; i++) {
        const t = 0.032 + rnd() * 0.022;
        const kk = k.at(x + 0.13, y0, z, (rnd() - 0.5) * 0.22, 1, 0, Math.PI / 2);
        put(kk, bookGeo(t, 0.24, depth * 0.85, pick(rnd, cols), pick(rnd, labels), i), e.VC, t / 2, -0.12, 0);
        y0 += t + 0.001;
      }
      x += 0.3;
      continue;
    }
    const w = 0.03 + rnd() * 0.04;
    const h = maxH * (0.7 + rnd() * 0.3);
    const lean = r > 0.94 ? 0.25 : 0;
    const d = depth * (0.72 + rnd() * 0.14);
    put(k, bookGeo(w, h, d, pick(rnd, cols), pick(rnd, labels), Math.floor(rnd() * 9)), e.VC, x + w / 2 + (lean ? h * 0.12 : 0), y, z + (depth * 0.86 - d) * 0.4, { rz: -lean });
    x += w + 0.003;
  }
}

function shelfCase(e: FurnEnv, k: Kit, w: number, h: number, d: number, shelves: number[], color: string, back = true): void {
  const W = e.W;
  for (const sx of [-1, 1]) k.boxB(W, 0.045, h, d, (sx * (w - 0.045)) / 2, 0, 0, { color });
  if (back) {
    // Rückwand aus einzelnen Brettern
    const n = Math.max(3, Math.round(w / 0.24));
    // durchgehende dunkle Lage hinter den Fugen – sonst scheint die helle Wand als Lichtschlitz durch
    k.boxB(W, w - 0.01, h, 0.006, 0, 0, -d / 2 + 0.005, { color: shade(color, 0.3), sharp: true });
    for (let i = 0; i < n; i++) k.boxB(W, w / n - 0.004, h, 0.018, -w / 2 + ((i + 0.5) * w) / n, 0, -d / 2 + 0.009, { color: shade(color, 0.66), sharp: true });
  }
  // Kranz: Platte, Kehle, Leiste
  k.boxB(W, w + 0.09, 0.028, d + 0.06, 0, h + 0.032, 0.012, { color: shade(color, 0.95) });
  k.boxB(W, w + 0.05, 0.034, d + 0.035, 0, h, 0.008, { color: shade(color, 0.82) });
  k.boxB(W, w, 0.08, d - 0.02, 0, 0, -0.01, { color: shade(color, 0.72) });
  for (const sy of shelves) {
    k.boxB(W, w - 0.08, 0.03, d - 0.03, 0, sy, -0.005, { color });
    k.boxB(W, w - 0.08, 0.042, 0.016, 0, sy - 0.008, d / 2 - 0.012, { color: shade(color, 1.1) });
  }
}

function plankPanel(e: FurnEnv, k: Kit, w: number, h: number, x: number, y: number, z: number, color: string, ry = 0, n = 0): void {
  const kk = k.at(x, y, z, ry);
  const cnt = n || Math.max(2, Math.round(w / 0.16));
  const pw = w / cnt;
  kk.boxB(e.W, w - 0.01, h, 0.01, 0, 0, -0.008, { color: shade(color, 0.3), sharp: true });
  for (let i = 0; i < cnt; i++) kk.boxB(e.W, pw - 0.006, h, 0.03, -w / 2 + pw * (i + 0.5), 0, (i % 2) * 0.003, { color: shade(color, 0.92 + ((i * 7) % 3) * 0.05) });
}

// ───────────────────────────── Builder ─────────────────────────────

const BUILDERS: Record<string, Builder> = {
  table(f, e) {
    const { k, s } = f;
    const L = 1.8 * s;
    const D = 0.9 * s;
    const H = 0.78;
    const wood = WOOD.oak;
    // Platte: vier Bohlen, an den Enden von Hirnleisten gefasst
    for (let i = 0; i < 4; i++) k.boxB(e.W, L - 0.2, 0.055, D / 4 - 0.004, 0, H - 0.055, -D / 2 + D / 8 + (i * D) / 4, { color: shade(wood, 0.9 + ((i * 3) % 4) * 0.05) });
    for (const sx of [-1, 1]) k.boxB(e.W, 0.098, 0.055, D, sx * (L / 2 - 0.05), H - 0.055, 0, { color: shade(wood, 0.86) });
    for (const sz of [-1, 1]) k.boxB(e.W, L - 0.34, 0.1, 0.035, 0, H - 0.155, sz * (D / 2 - 0.12), { color: WOOD.dark });
    for (const sx of [-1, 1]) {
      k.boxB(e.W, 0.035, 0.1, D - 0.26, sx * (L / 2 - 0.16), H - 0.155, 0, { color: WOOD.dark });
      for (const sz of [-1, 1]) turnedLeg(k, e.W, 0.048, H - 0.055, sx * (L / 2 - 0.16), 0, sz * (D / 2 - 0.12), WOOD.dark);
      k.boxB(e.W, 0.045, 0.05, D - 0.26, sx * (L / 2 - 0.16), 0.13, 0, { color: WOOD.dark });
    }
    k.boxB(e.W, L - 0.34, 0.045, 0.05, 0, 0.133, 0, { color: WOOD.dark });
    tableCloth(e, f, L, D, H);
    col(e, f, 0, 0, L / 2, D / 2, H);
    surf(e, f, 0, 0, L / 2, D / 2, H);
  },

  table_round(f, e) {
    const { k, s } = f;
    const r = 0.55 * s;
    const H = 0.78;
    // Bretter der Platte als Kreisabschnitte, Rand mit umlaufender Kante
    k.cylB(e.W, r, 0.05, 0, H - 0.052, 0, { color: shade(WOOD.oak, 0.82), seg: 28 });
    const n = 6;
    for (let i = 0; i < n; i++) k.geo(discBoard(r - 0.012, n, i), e.W, 0, H - 0.0035, 0, 1, 1, 1, { color: shade(WOOD.oak, 0.88 + ((i * 3) % 4) * 0.06), uvScale: 2 });
    k.cylB(e.W, r * 0.86, 0.06, 0, H - 0.11, 0, { color: WOOD.dark, seg: 24, open: true });
    // gedrehte Säule auf vier geschwungenen Füßen
    put(k, turnedGeo([[0.05, 0.1], [0.085, 0.13], [0.09, 0.17], [0.055, 0.22], [0.05, 0.25], [0.085, 0.36], [0.08, 0.45], [0.048, 0.56], [0.06, 0.6], [0.05, 0.63], [0.1, 0.69], [0.1, 0.7]], 14, WOOD.dark), e.W, 0, 0, 0);
    for (let i = 0; i < 4; i++) {
      const kk = k.at(0, 0, 0, (i * Math.PI) / 2 + Math.PI / 4);
      put(kk, tubeGeo([[0.05, 0.2, 0], [r * 0.3, 0.17, 0], [r * 0.55, 0.06, 0], [r * 0.72, 0.035, 0]], [0.042, 0.038, 0.032, 0.036], 8, WOOD.dark), e.W, 0, 0, 0);
    }
    e.ctx.colliders.push(circleCol(f.x, f.z, r, f.y, f.y + H, 'furniture'));
    surf(e, f, 0, 0, r * 0.72, r * 0.72, H);
  },

  table_small(f, e) {
    const { k } = f;
    const H = 0.7;
    k.boxB(e.W, 0.62, 0.036, 0.5, 0, H - 0.036, 0, { color: WOOD.oak });
    k.boxB(e.W, 0.52, 0.12, 0.4, 0, H - 0.156, 0, { color: WOOD.mid });
    k.boxB(e.W, 0.32, 0.085, 0.014, 0, H - 0.14, 0.203, { color: shade(WOOD.mid, 1.12) });
    k.sphere(e.b2.brass, 0.014, 0.014, 0.014, 0, H - 0.098, 0.222);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) turnedLeg(k, e.W, 0.026, H - 0.036, sx * 0.26, 0, sz * 0.2, WOOD.dark);
    k.boxB(e.W, 0.5, 0.022, 0.38, 0, 0.16, 0, { color: shade(WOOD.mid, 0.92) });
    put(k, pot('pitcher', '#d8cfbe', '#5a7490'), e.b2.gloss, -0.17, H, 0.0, { ry: 0.6 });
    put(k, pot('basin', '#d4ccbc', '#5a7490'), e.b2.gloss, 0.1, H, 0.02);
    put(k, foldedGeo(0.2, 0.028, 0.14, ['#dcd2be'], 2), e.b2.fabricVC, 0, 0.183, 0.02, { ry: 0.2 });
    col(e, f, 0, 0, 0.31, 0.25, H);
    surf(e, f, 0, 0, 0.31, 0.25, H);
  },

  chair(f, e) {
    const { k } = f;
    const c = WOOD.mid;
    k.geo(seatBoard(0.44, 0.42, 0.036), e.W, 0, 0.45, 0, 1, 1, 1, { color: shade(c, 1.12), uvScale: 2 });
    for (const sx of [-1, 1]) {
      turnedLeg(k, e.W, 0.022, 0.425, sx * 0.185, 0, 0.17, WOOD.dark);
      // Hinterbein läuft als Lehnenholm leicht nach hinten geneigt durch
      k.boxB(e.W, 0.036, 0.43, 0.036, sx * 0.185, 0, -0.18, { color: WOOD.dark });
      k.rod(e.W, sx * 0.185, 0.42, -0.18, sx * 0.192, 1.0, -0.225, 0.036, { color: WOOD.dark });
      k.sphere(e.W, 0.024, 0.03, 0.024, sx * 0.193, 1.022, -0.227, { color: WOOD.dark, w: 8, h: 6 });
      k.rod(e.W, sx * 0.185, 0.16, -0.165, sx * 0.185, 0.16, 0.155, 0.018, { color: WOOD.dark, seg: 7 });
    }
    // drei gebogene Lehnensprossen
    for (const [y, h] of [[0.6, 0.055], [0.735, 0.06], [0.885, 0.095]] as const) k.geo(ladderSlat(0.36, h), e.W, 0, y, -0.185 - (y - 0.42) * 0.078, 1, 1, 1, { color: shade(c, 1.04), uvScale: 2 });
    k.rod(e.W, -0.18, 0.2, 0.17, 0.18, 0.2, 0.17, 0.017, { color: WOOD.dark, seg: 7 });
    k.rod(e.W, -0.18, 0.2, -0.18, 0.18, 0.2, -0.18, 0.017, { color: WOOD.dark, seg: 7 });
  },

  stool(f, e) {
    const { k } = f;
    put(k, turnedGeo([[0, -0.05], [0.13, -0.05], [0.165, -0.03], [0.172, -0.012], [0.165, 0], [0.12, -0.004], [0, -0.012]], 18, WOOD.oak), e.W, 0, 0.45, 0);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.3;
      const c = Math.cos(a), sn = Math.sin(a);
      k.rod(e.W, c * 0.1, 0.41, sn * 0.1, c * 0.145, 0.2, sn * 0.145, 0.021, { color: WOOD.dark, seg: 8 });
      k.rod(e.W, c * 0.145, 0.21, sn * 0.145, c * 0.187, 0, sn * 0.187, 0.024, { color: WOOD.dark, seg: 8 });
      k.sphere(e.W, 0.03, 0.016, 0.03, c * 0.146, 0.2, sn * 0.146, { color: WOOD.dark, w: 8, h: 5 });
      const b = a + (Math.PI * 2) / 3;
      k.rod(e.W, c * 0.15, 0.17, sn * 0.15, Math.cos(b) * 0.15, 0.17, Math.sin(b) * 0.15, 0.011, { color: WOOD.dark, seg: 6 });
    }
  },

  bench(f, e) {
    const { k, s } = f;
    const L = 1.7 * s;
    for (const sz of [-1, 1]) k.boxB(e.W, L, 0.048, 0.157, 0, 0.402, sz * 0.081, { color: shade(WOOD.oak, sz > 0 ? 1.03 : 0.94) });
    for (const sx of [-1, 1]) {
      const x = sx * (L / 2 - 0.18);
      // Wange mit ausgesägtem Bogen
      k.geo(benchCheek(), e.W, x, 0, 0, 1, 1, 1, { color: WOOD.dark, uvScale: 2 });
      k.box(e.W, 0.075, 0.035, 0.03, x + sx * 0.05, 0.2, 0, { color: shade(WOOD.mid, 1.1) });
    }
    k.boxB(e.W, L - 0.24, 0.07, 0.035, 0, 0.165, 0, { color: WOOD.dark });
  },

  pew(f, e) {
    const { k, s } = f;
    const L = 3.0 * s;
    const c = '#7f5638';
    for (const [z, w] of [[-0.075, 0.2], [0.13, 0.19]] as const) k.boxB(e.W, L, 0.045, w, 0, 0.405, z, { color: shade(c, 1.05 + z * 0.4) });
    // Rückenlehne mit Rahmenfüllungen
    const n = Math.max(3, Math.round(L / 0.6));
    const back = k.at(0, 0.45, -0.19, 0, 1, -0.12);
    for (let i = 0; i < n; i++) panelDoor(back, e.W, L / n, 0.52, -L / 2 + ((i + 0.5) * L) / n, 0, 0.012, c);
    back.boxB(e.W, L, 0.5, 0.012, 0, 0.01, -0.012, { color: shade(c, 0.8), sharp: true });
    k.box(e.W, L + 0.02, 0.04, 0.09, 0, 0.99, -0.25, { color: shade(c, 0.85) });
    k.box(e.W, L, 0.03, 0.06, 0, 0.96, -0.25, { color: shade(c, 0.7) });
    for (const sx of [-1, 1]) k.geo(pewEnd(), e.W, sx * (L / 2 + 0.02), 0, -0.02, 1, 1, 1, { color: shade(c, 0.86), uvScale: 2 });
    for (let i = 0; i < 4; i++) k.boxB(e.W, 0.05, 0.4, 0.05, -L / 2 + 0.5 + (i * (L - 1)) / 3, 0, 0.0, { color: shade(c, 0.75) });
    // Kniebank hinten (für die Reihe dahinter)
    k.boxB(e.W, L - 0.1, 0.05, 0.16, 0, 0.15, -0.42, { color: shade(c, 0.9) });
    for (const sx of [-1, 1]) k.boxB(e.W, 0.05, 0.15, 0.12, sx * (L / 2 - 0.2), 0, -0.42, { color: shade(c, 0.75) });
    k.boxB(e.W, L, 0.04, 0.05, 0, 0.12, 0.0, { color: shade(c, 0.75) });
    if (f.rnd() < 0.4) put(k.at((f.rnd() - 0.5) * L * 0.6, 0.45, 0.05, 0.3, 1, 0, Math.PI / 2), bookGeo(0.035, 0.2, 0.14, '#53281f', '#b89a50', 1), e.VC, 0.0175, -0.1, 0);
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
    for (let i = 0; i < 4; i++) put(k, pot('bowl', pick(rnd, ['#d2c7b0', '#a8623a', '#71808e']), pick(rnd, ['#3c587e', '#7a4a34'])), e.b2.gloss, -0.42 + i * 0.27, 0.35, 0.02);
    for (let i = 0; i < 3; i++) put(k, pot('crock', pick(rnd, ['#84583a', '#967350', '#66665a'])), e.b2.gloss, -0.35 + i * 0.35, 0.08, 0.02, {}, 0.95);
    for (let i = 0; i < 3; i++) put(k, pot('plate', '#dcd4c0', i % 2 ? '#7a4a34' : '#3c587e'), e.b2.gloss, -0.35 + i * 0.3, h + 0.185, -0.13, { rx: Math.PI / 2 - 0.25 }, 0.95);
    put(k, pot('pitcher', '#3c587e', '#d8d0bc'), e.b2.gloss, 0.42, h + 0.06, 0.05, { ry: 2.4 });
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
    // Schriftrollen mit Band
    for (const [x, y, z, ry] of [[0.35, 1.81, 0.02, 0], [0.31, 1.81, 0.1, 0.12], [0.33, 1.877, 0.055, 0.05]]) scrollAt(e, k, x, y, z, 0.28, ry);
    // Globus im Messingring
    const gx = -0.3;
    put(k, turnedGeo([[0, 0], [0.085, 0], [0.088, 0.012], [0.04, 0.03], [0.018, 0.05], [0.022, 0.075], [0.014, 0.1], [0, 0.102]], 14, '#c69a4c'), e.b2.metal, gx, h + 0.06, 0);
    put(k, globeGeo(), e.b2.gloss, gx, h + 0.28, 0, { rz: 0.4, ry: 0.8 });
    k.part(GEO.torus(0.05, 5, 24), e.b2.brass, gx, h + 0.28, 0, 0.128, 0.128, 0.128, { rz: 0.4 });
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
    let i = 0;
    while (x < w / 2 - 0.2) {
      if (rnd() < 0.5) put(k, sackGeo(i % 3, i % 2 === 1, pick(rnd, ['#b9a27e', '#c6b590', '#a88c64']), pick(rnd, ['#c8a858', '#8a5a38', '#d8d0b4'])), e.b2.fabricVC, x, 0.08, 0.02, { ry: rnd() * 6 }, 0.6);
      else k.geo(staveLatheGeo('keg', KEG_PROFILE, '#8d6139'), e.W, x, 0.08, 0.02, 1.1, 1.3, 1.1, { keepColors: true });
      x += 0.34;
      i++;
    }
    // Ebene 1: Gläser & Kistchen
    x = -w / 2 + 0.1;
    while (x < w / 2 - 0.12) {
      const r = rnd();
      if (r < 0.55) {
        const jr = 0.05 + rnd() * 0.03;
        jarAt(e, k, x + jr, 0.585, (rnd() - 0.5) * 0.15, 0.14 + rnd() * 0.1, jr, pick(rnd, ['#b8924a', '#8f4a38', '#6f8a52', '#c8c0a2', '#7c618a', '#b06e36']));
        x += jr * 2 + 0.03;
      } else {
        // Holzkistchen mit Ware
        const c = pick(rnd, ['#a88c60', '#987850']);
        openBox(e, k, 0.24, 0.12, 0.3, x + 0.12, 0.585, 0.01, c);
        const kind = pick(rnd, ['apple', 'onion', 'egg', 'pear'] as const);
        for (let q = 0; q < 6; q++) put(k, foodGeo(kind === 'onion' ? 'garlic' : kind, q % 2, kind === 'apple' && q % 3 === 0 ? '#8aa03c' : ''), kind === 'apple' ? e.b2.gloss : e.VC, x + 0.06 + (q % 3) * 0.06, kind === 'onion' ? 0.74 : 0.655, -0.06 + Math.floor(q / 3) * 0.14, { ry: q * 1.3 }, 0.8);
        x += 0.28;
      }
    }
    // Ebene 2: Stoffe, Seil, Laterne, Töpfe
    x = -w / 2 + 0.1;
    i = 0;
    while (x < w / 2 - 0.15) {
      const t = i++ % 4;
      if (t === 0) {
        put(k, foldedGeo(0.29, 0.058, 0.33, [0, 1, 2, 3].map(() => pick(rnd, ['#7c2c38', '#30567c', '#4a6c3c', '#b08c40', '#d0c8b0'])), i), e.b2.fabricVC, x + 0.15, 1.082, 0.01);
        x += 0.36;
      } else if (t === 1) {
        put(k, ropeCoilGeo(0.105, 0.017, 4), e.VC, x + 0.14, 1.082, 0);
        x += 0.32;
      } else if (t === 2) {
        k.cylB(e.b2.metal, 0.07, 0.03, x + 0.08, 1.085, 0, { seg: 8, color: '#3a3a3c' });
        k.cylB(e.mats.lanternGlass, 0.055, 0.16, x + 0.08, 1.115, 0, { seg: 8 });
        for (let q = 0; q < 4; q++) k.rod(e.b2.metal, x + 0.08 + Math.cos(q * 1.571 + 0.4) * 0.06, 1.11, Math.sin(q * 1.571 + 0.4) * 0.06, x + 0.08 + Math.cos(q * 1.571 + 0.4) * 0.06, 1.28, Math.sin(q * 1.571 + 0.4) * 0.06, 0.005, { seg: 5, color: '#3a3a3c' });
        put(k, turnedGeo([[0.078, 0], [0.08, 0.008], [0.05, 0.035], [0.028, 0.05], [0.024, 0.07], [0, 0.075]], 10, '#3a3a3c'), e.b2.metal, x + 0.08, 1.275, 0);
        x += 0.2;
      } else {
        copperPot(e, k, x + 0.14, 1.082, 0);
        x += 0.32;
      }
    }
    // Ebene 3: Körbe, Flaschen, Werkzeug
    x = -w / 2 + 0.12;
    while (x < w / 2 - 0.15) {
      const r = rnd();
      if (r < 0.35) {
        put(k, wickerGeo(0.12, 0.165, 0.15), e.b2.woodDS, x + 0.17, 1.585, 0);
        x += 0.38;
      } else if (r < 0.7) {
        for (let j = 0; j < 3; j++) bottleAt(e, k, x + 0.05 + j * 0.08, 1.585, (rnd() - 0.5) * 0.1, 0.24 + rnd() * 0.06, pick(rnd, ['#3a5a3a', '#5a3a1a', '#7a8a6a', '#4a2a1a']));
        x += 0.28;
      } else {
        // Hammer und Beil lehnen an der Rückwand
        k.rod(e.W, x + 0.08, 1.6, 0.12, x + 0.12, 2.03, -0.12, 0.014, { color: WOOD.mid, seg: 7 });
        k.box(e.b2.metal, 0.13, 0.05, 0.05, x + 0.12, 2.04, -0.12, { color: '#5c5c60', rx: -0.5 });
        k.rod(e.W, x + 0.24, 1.6, 0.12, x + 0.25, 2.0, -0.12, 0.013, { color: WOOD.light, seg: 7 });
        k.geo(axeHead(), e.b2.metal, x + 0.25, 1.96, -0.1, 0.13, 0.13, 0.13, { color: '#84878c', rx: -0.5 });
        x += 0.36;
      }
    }
    // obendrauf
    crate(e, k, -w / 4, h + 0.06, 0, 0.36);
    put(k, wickerGeo(0.14, 0.2, 0.2, '#a88454'), e.b2.woodDS, w / 4, h + 0.06, 0);
    col(e, f, 0, 0, w / 2, d / 2, h);
  },

  jar_shelf(f, e) {
    const { k, rnd, s } = f;
    const w = 1.8 * s;
    const h = 2.0;
    const d = 0.4;
    const shelves = [0.42, 0.8, 1.18, 1.56];
    shelfCase(e, k, w, h, d, shelves, '#7a5434');
    const cols = ['#a03a34', '#3f7646', '#3f5f9c', '#b88a36', '#74489a', '#cfc8aa', '#4a9488', '#a8602e', '#84a452'];
    for (const sy of [0.08, ...shelves]) {
      let x = -w / 2 + 0.07;
      while (x < w / 2 - 0.1) {
        const r = 0.04 + rnd() * 0.035;
        const hh = 0.1 + rnd() * 0.16;
        const glow = rnd() < 0.08;
        jarAt(e, k, x + r, sy + 0.03, (rnd() - 0.5) * 0.12, hh, r, pick(rnd, cols), glow);
        x += r * 2 + 0.02 + rnd() * 0.03;
      }
    }
    // Kräuterbündel an der Oberkante
    for (let i = 0; i < 5; i++) {
      const x = -w / 2 + 0.2 + i * ((w - 0.4) / 4);
      herbBundle(e, k, x, h + 0.02, d / 2 + 0.05, rnd, 0.3);
    }
    col(e, f, 0, 0, w / 2, d / 2, h);
  },

  bottle_shelf(f, e) {
    const { k, rnd, s } = f;
    const w = 2.6 * s;
    const h = 2.15;
    const d = 0.36;
    shelfCase(e, k, w, h, d, [0.88, 1.3, 1.7], '#6a4428');
    // Unterschrank mit Rahmentüren
    for (let i = 0; i < 4; i++) {
      const x = -w / 2 + 0.06 + (i + 0.5) * ((w - 0.12) / 4);
      panelDoor(k, e.W, (w - 0.12) / 4 - 0.02, 0.76, x, 0.09, d / 2, '#7a5030');
      k.sphere(e.b2.brass, 0.018, 0.018, 0.018, x + (i % 2 ? -1 : 1) * 0.24, 0.5, d / 2 + 0.03);
    }
    const bcols = ['#2a4a2a', '#5a3010', '#7a2020', '#b8a870', '#3a2a10', '#4a6a3a', '#8a5a20'];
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
      kk.geo(staveLatheGeo('keg', KEG_PROFILE, '#8d6139'), e.W, 0, 0, 0, 1.1, 1.15, 1.1, { keepColors: true });
    }
    // Haken mit Krügen an der Unterkante des untersten Bords
    for (let i = 0; i < 6; i++) k.part(GEO.torus(0.2, 5, 10), e.b2.metal, -0.9 + i * 0.36, 0.86, d / 2 - 0.04, 0.02, 0.02, 0.02, { color: '#3a3a3a' });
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
      k.rod(W, sx * 0.75, 0.36, -0.3, sx * 0.75, 0.86, 0.3, 0.05, { d: 0.03, color: WOOD.mid });
    }
    for (const yy of [0.3, 0.93]) for (const sz of [-1, 1]) k.boxB(W, 1.58, 0.06, 0.06, 0, yy, sz * 0.25, { color: WOOD.mid });
    const kegs: [number, number, number][] = [[-0.38, 0.36, 0.95], [0.38, 0.36, 0.95], [0, 0.99, 0.85]];
    for (const [x, y, sc] of kegs) {
      const kk = k.at(x, y + 0.28 * sc, -0.42 * sc, 0, sc, Math.PI / 2);
      barrel(e, kk, 0, 0, 0, true);
      // Keile gegen das Rollen
      for (const sx of [-1, 1]) k.box(W, 0.07, 0.05, 0.08, x + sx * 0.17 * sc, y + 0.01, 0.25, { color: WOOD.light, rz: -sx * 0.5 });
      // Zapfhahn mit Knebel
      const tk = k.at(x, y + 0.14 * sc, 0.43 * sc);
      put(tk, tubeGeo([[0, 0, -0.02], [0, 0.002, 0.05], [0, -0.002, 0.1], [0, -0.035, 0.115]], [0.016, 0.014, 0.014, 0.013], 8, '#c69a4c'), e.b2.metal, 0, 0, 0);
      tk.cylB(e.b2.metal, 0.009, 0.045, 0, 0.005, 0.06, { color: '#c69a4c', seg: 8 });
      tk.box(e.b2.metal, 0.055, 0.012, 0.012, 0, 0.052, 0.06, { color: '#c69a4c' });
    }
    col(e, f, 0, 0, 0.82, 0.45, 1.4);
  },

  barrel(f, e) {
    const { k } = f;
    const v = (f.f.variant ?? 0) % 3;
    barrel(e, k, 0, 0, 0, v !== 2);
    if (v === 1) bucketAt(e, k, 0.03, 0.93, 0.02);
    else if (v === 2) {
      k.cylB(e.b2.waterStill, 0.245, 0.01, 0, 0.8, 0, { seg: 18 });
      put(k, turnedGeo([[0, 0], [0.045, 0.004], [0.06, 0.03], [0.062, 0.06], [0.056, 0.06], [0.05, 0.025], [0, 0.012]], 12, WOOD.light), e.W, -0.02, 0.8, 0.05, { rx: 0.25 });
      k.rod(e.W, 0.03, 0.83, 0.05, 0.27, 1.1, 0.12, 0.013, { color: WOOD.mid, seg: 7 });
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
    const { k, rnd } = f;
    const open = (f.f.variant ?? 0) % 2 === 1;
    const sd = Math.floor(rnd() * 3);
    if (open) {
      put(k, sackGeo(sd, true, '#b9a27e', pick(rnd, ['#c8a858', '#d8ccb0', '#8a5a38'])), e.b2.fabricVC, 0, 0, 0, { ry: rnd() * 6 });
      // Schaufel steckt im Korn
      const kk = k.at(0.06, 0.53, 0.04, 0.6, 1, -0.5);
      put(kk, turnedGeo([[0, 0], [0.04, 0.004], [0.052, 0.03], [0.054, 0.08], [0.048, 0.08], [0.044, 0.03], [0, 0.012]], 12, WOOD.light), e.W, 0, 0, 0);
      kk.rod(e.W, 0, 0.0, -0.045, 0, 0.17, -0.12, 0.011, { color: WOOD.mid, seg: 7 });
    } else put(k, sackGeo(sd, false, pick(rnd, ['#b9a27e', '#c0ac84', '#a88c64'])), e.b2.fabricVC, 0, 0, 0, { ry: rnd() * 6 });
  },

  counter(f, e) {
    const { k, s } = f;
    const L = 2.6 * s;
    const D = 0.65;
    const H = 1.02;
    for (let i = 0; i < 3; i++) k.boxB(e.W, L + 0.1, 0.055, (D + 0.1) / 3 - 0.003, 0, H - 0.055, 0.03 + (i - 1) * ((D + 0.1) / 3), { color: shade('#a07448', 0.94 + (i % 2) * 0.09) });
    k.boxB(e.W, L + 0.04, 0.03, 0.05, 0, H - 0.085, D / 2 + 0.03, { color: WOOD.dark });
    // Front aus Rahmenfeldern
    const n = Math.max(3, Math.round(L / 0.62));
    for (let i = 0; i < n; i++) panelDoor(k, e.W, L / n, H - 0.19, -L / 2 + ((i + 0.5) * L) / n, 0.1, D / 2, '#8a6440');
    k.boxB(e.W, L, H - 0.1, 0.02, 0, 0.04, D / 2 - 0.025, { color: '#5e432c', sharp: true });
    k.boxB(e.W, L + 0.04, 0.1, 0.05, 0, 0, D / 2 + 0.01, { color: WOOD.dark });
    for (const sx of [-1, 1]) k.boxB(e.W, 0.04, H - 0.06, D, sx * (L / 2 - 0.02), 0, 0, { color: '#8a6440' });
    k.boxB(e.W, L - 0.1, 0.03, D - 0.1, 0, 0.45, -0.02, { color: '#8a6440' });
    // Ware unter der Theke (Händlerseite)
    for (let i = 0; i < 4; i++) {
      const x = -L / 2 + 0.4 + i * 0.6;
      if (i % 2) put(k, wickerGeo(0.12, 0.165, 0.15), e.b2.woodDS, x, 0.48, -0.1);
      else openBox(e, k, 0.32, 0.17, 0.3, x, 0.48, -0.1, pick(f.rnd, ['#a88c60', '#987850']));
    }
    // auf der Theke: aufgeschlagenes Kontorbuch, Tintenfass mit Feder, Münzstapel
    put(k, openBookGeo('#4a2c1c'), e.VC, -0.7, H, -0.05, { ry: 0.2 + Math.PI }, 0.9);
    inkwell(e, k, -0.38, H, -0.15);
    for (let i = 0; i < 9; i++) k.cylB(e.b2.metal, 0.0145, 0.0045, -0.1 + (i % 3) * 0.036 + (i > 5 ? 0.002 : 0), H + Math.floor(i / 3) * 0.0046, 0.1 + (i % 3 === 1 ? 0.02 : 0), { color: i % 3 === 1 ? '#a8aab0' : '#c8a040', seg: 12 });
    jarAt(e, k, -1.05, H, 0.05, 0.2, 0.07, '#b8863a');
    jarAt(e, k, -0.92, H, 0.12, 0.15, 0.055, '#963a2c');
    col(e, f, 0, 0, L / 2 + 0.05, D / 2 + 0.05, H);
    surf(e, f, 0, 0.03, L / 2, D / 2, H);
  },

  bar_counter(f, e) {
    const { k, s } = f;
    const L = 3.5 * s;
    const D = 0.72;
    const H = 1.08;
    for (let i = 0; i < 3; i++) k.boxB(e.W, L + 0.12, 0.065, (D + 0.12) / 3 - 0.003, 0, H - 0.065, 0.03 + (i - 1) * ((D + 0.12) / 3), { color: shade('#7a4a2a', 0.95 + (i % 2) * 0.1) });
    k.boxB(e.W, L + 0.05, 0.04, 0.05, 0, H - 0.105, D / 2 + 0.04, { color: '#4a3020' });
    // Front: Pilaster, dazwischen Rahmenfelder
    const n = 6;
    for (let i = 0; i < n; i++) panelDoor(k, e.W, L / n - 0.08, H - 0.24, -L / 2 + ((i + 0.5) * L) / n, 0.12, D / 2, '#8a5634');
    for (let i = 0; i <= n; i++) {
      const x = -L / 2 + (i * L) / n;
      k.boxB(e.W, 0.085, H - 0.24, 0.05, x, 0.11, D / 2 + 0.01, { color: '#5e3c24' });
      k.boxB(e.W, 0.11, 0.045, 0.075, x, H - 0.155, D / 2 + 0.015, { color: '#6e482c' });
    }
    k.boxB(e.W, L, H - 0.12, 0.02, 0, 0.05, D / 2 - 0.025, { color: '#4e3220', sharp: true });
    k.boxB(e.W, L + 0.08, 0.12, 0.07, 0, 0, D / 2 + 0.01, { color: '#4a3020' });
    for (const sx of [-1, 1]) k.boxB(e.W, 0.05, H - 0.07, D, sx * (L / 2 - 0.02), 0, 0, { color: '#8a5634' });
    // Fußleiste aus Messing
    k.cyl(e.b2.brass, 0.022, L, 0, 0.16, D / 2 + 0.16, { rz: Math.PI / 2, seg: 10 });
    for (const sx of [-1, 1]) k.sphere(e.b2.brass, 0.034, 0.034, 0.034, (sx * L) / 2, 0.16, D / 2 + 0.16);
    for (let i = 0; i < 4; i++) {
      const x = -L / 2 + 0.3 + (i * (L - 0.6)) / 3;
      put(k, tubeGeo([[0, 0, 0], [0, 0.0, -0.06], [0, 0.03, -0.11], [0, 0.03, -0.14]], 0.012, 6, '#b8903f'), e.b2.metal, x, 0.16, D / 2 + 0.16);
    }
    // Bord unter der Theke (Wirtseite)
    k.boxB(e.W, L - 0.12, 0.03, D - 0.2, 0, 0.5, -0.06, { color: '#7a4a2a' });
    for (let i = 0; i < 10; i++) mugAt(e, k, -L / 2 + 0.2 + i * ((L - 0.4) / 9), 0.53, -0.12, i, i % 4 === 0);
    // Zapfanlage
    const tk = k.at(0.6, H, -0.12);
    tk.boxB(e.W, 0.5, 0.05, 0.22, 0, 0, 0, { color: '#5a3a22' });
    for (const x of [-0.12, 0.12]) {
      put(tk, turnedGeo([[0.04, 0], [0.044, 0.015], [0.026, 0.04], [0.022, 0.1], [0.03, 0.17], [0.022, 0.24], [0.026, 0.3], [0.034, 0.33], [0.03, 0.36], [0.012, 0.385], [0, 0.39]], 14, '#c69a4c'), e.b2.metal, x, 0.05, 0);
      put(tk, tubeGeo([[0, 0, 0], [0, 0.012, 0.06], [0, 0, 0.1], [0, -0.04, 0.112]], [0.013, 0.012, 0.012, 0.014], 8, '#c69a4c'), e.b2.metal, x, 0.33, 0.01);
      put(tk, turnedGeo([[0.008, 0], [0.008, 0.02], [0.018, 0.05], [0.02, 0.1], [0.012, 0.13], [0, 0.135]], 10, '#2f1f14'), e.VC, x, 0.43, 0);
    }
    // Krüge, Lappen, Zinntablett
    mugAt(e, k, -0.4, H, 0.12, 0.3);
    mugAt(e, k, -0.25, H, 0.2, 1.2);
    mugAt(e, k, 1.2, H, 0.15, 2.0, true);
    put(k, foldedGeo(0.24, 0.022, 0.17, ['#cfc6b2'], 5), e.b2.fabricVC, -1.1, H, 0.05, { ry: 0.4 });
    put(k, turnedGeo([[0, 0], [0.17, 0], [0.2, 0.012], [0.21, 0.016], [0.2, 0.018], [0.17, 0.006], [0, 0.006]], 24, '#a4a6aa'), e.b2.metal, 1.4, H, -0.05);
    bottleAt(e, k, 1.45, H + 0.006, -0.05, 0.28, '#5a3010');
    col(e, f, 0, 0, L / 2 + 0.06, D / 2 + 0.06, H);
    surf(e, f, 0, 0.03, L / 2, D / 2, H);
  },

  platform_step(f, e) {
    const { k } = f;
    // Podest: Rahmen mit Füllbrettern, Dielen quer obenauf
    k.boxB(e.W, 1.52, 0.4, 0.72, 0, 0, 0, { color: shade('#8a6440', 0.55), sharp: true });
    for (const sz of [-1, 1]) for (let i = 0; i < 2; i++) k.boxB(e.W, 1.52, 0.19, 0.03, 0, 0.01 + i * 0.2, sz * 0.375, { color: shade('#8a6440', 0.95 + ((i + sz + 1) % 3) * 0.06) });
    for (const sx of [-1, 1]) for (let i = 0; i < 2; i++) k.boxB(e.W, 0.03, 0.19, 0.72, sx * 0.775, 0.01 + i * 0.2, 0, { color: shade('#8a6440', 0.92 + i * 0.08) });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.boxB(e.W, 0.08, 0.415, 0.08, sx * 0.76, 0, sz * 0.36, { color: WOOD.dark });
    for (let i = 0; i < 5; i++) k.boxB(e.W, 1.64, 0.028, 0.157, 0, 0.417, -0.32 + i * 0.16, { color: shade('#a07448', 0.9 + ((i * 2) % 3) * 0.07) });
    for (const sx of [-1, 1]) k.boxB(e.W, 0.04, 0.205, 0.28, sx * 0.46, 0, -0.55, { color: '#7a5434' });
    k.boxB(e.W, 0.9, 0.15, 0.025, 0, 0.03, -0.66, { color: shade('#7a5434', 0.9) });
    for (let i = 0; i < 2; i++) k.boxB(e.W, 1.02, 0.028, 0.157, 0, 0.203, -0.63 + i * 0.16, { color: shade('#a07448', 0.96 + i * 0.07) });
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
    const iron = '#33312f';
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      const c = Math.cos(a), sn = Math.sin(a);
      put(k, tubeGeo([[c * 0.45, 0.012, sn * 0.45], [c * 0.4, 0.05, sn * 0.4], [c * 0.2, 0.55, sn * 0.2], [c * 0.02, 1.02, sn * 0.02]], [0.017, 0.012, 0.012, 0.013], 7, iron), M, 0, 0, 0);
    }
    k.part(GEO.torus(0.18, 6, 14), M, 0, 1.015, 0, 0.045, 0.045, 0.045, { rx: Math.PI / 2, color: iron });
    for (let i = 0; i < 6; i++) k.part(GEO.torus(0.22, 4, 8), M, 0, 0.97 - i * 0.034, 0, 0.012, 0.02, 0.012, { ry: (i % 2) * 1.571, color: '#4a4744' });
    put(k, tubeGeo([[-0.205, 0.6, 0], [-0.19, 0.7, 0], [0, 0.785, 0], [0.19, 0.7, 0], [0.205, 0.6, 0]], 0.008, 6, iron), M, 0, 0, 0);
    put(k, turnedGeo([[0, 0.32], [0.1, 0.325], [0.19, 0.37], [0.225, 0.46], [0.21, 0.56], [0.19, 0.61], [0.19, 0.61], [0.212, 0.625], [0.212, 0.637], [0.18, 0.636], [0.172, 0.6], [0.17, 0.55]], 20, iron), M, 0, 0, 0);
    for (const sx of [-1, 1]) k.part(GEO.torus(0.24, 5, 10), M, sx * 0.207, 0.6, 0, 0.022, 0.024, 0.022, { color: iron });
    stewSurface(e, k, 0.178, 0.6, f.rnd);
    put(k, tubeGeo([[0.03, 0.6, 0.03], [0.13, 0.78, 0.09], [0.23, 0.97, 0.15]], [0.011, 0.01, 0.013], 7, '#a07850'), e.VC, 0, 0, 0);
    // Glut & kleine Flammen darunter
    coalBed(k, e.b2, 0.42, 0.42, 0, 0.0, 0, f.rnd, 14, 60);
    for (let i = 0; i < 3; i++) k.cyl(e.W, 0.03, 0.42, 0, 0.06 + i * 0.012, 0, { rz: Math.PI / 2, ry: i * 1.05, seg: 8, color: '#332419' });
    useEmbers(e.ctx);
    addFire(e.ctx, k.point(0, 0.03, 0), 0.36, '#ff8a2a', 0.8, 3);
    addSteam(e.ctx, k.point(0, 0.65, 0), 0.25, 1.3, 8);
  },

  anvil(f, e) {
    const { k } = f;
    k.cylB(e.W, 0.285, 0.5, 0, 0, 0, { color: '#6e5038', seg: 14, top: 0.95 });
    k.cylB(e.W, 0.262, 0.004, 0, 0.5, 0, { color: '#a8835a', seg: 14 });
    for (const y of [0.08, 0.36]) put(k, turnedGeo([[0.284 - y * 0.02, 0], [0.294 - y * 0.02, 0], [0.294 - y * 0.02, 0], [0.292 - y * 0.02, 0.045], [0.292 - y * 0.02, 0.045], [0.28 - y * 0.02, 0.045]], 18, '#45423e', 1, 0), e.b2.metal, 0, y, 0);
    anvilAt(e, k, 0, 0.5, 0);
    // Hammer und glühendes Werkstück auf der Bahn
    k.rod(e.W, -0.05, 0.84, 0.05, 0.25, 0.85, 0.12, 0.014, { color: WOOD.mid, seg: 8 });
    k.box(e.b2.metal, 0.05, 0.052, 0.13, 0.25, 0.855, 0.12, { color: '#4a4846', ry: -0.23 });
    k.box(e.b2.ember('#ff7a28', 1.8), 0.16, 0.012, 0.03, -0.05, 0.83, -0.02, {});
    col(e, f, 0, 0, 0.4, 0.2, 0.85);
  },

  forge(f, e) {
    const { k } = f;
    const brick = '#8d6a56';
    const Wd = 2.0;
    const D = 1.5;
    const r = f.rnd;
    const B = e.b2;
    // Herdblock mit Aschenloch
    masonry(k, B, Wd, 0.82, D, 0, 0, 0, r, { color: brick, course: 0.137, stone: 0.3 });
    k.boxB(B.void, 0.52, 0.34, 0.02, 0, 0.1, D / 2 + 0.024, { sharp: true });
    voussoirs(k, B, 0.52, 0.14, 0.08, 0, 0.44, D / 2 + 0.01, 0.1, shade(brick, 1.1), r, 7);
    // Deckplatten rund um die Feuergrube
    for (const [x, z, w, d] of [[0, 0.64, Wd + 0.1, 0.3], [0, -0.55, Wd + 0.1, 0.46], [-0.78, 0.085, 0.53, 0.8], [0.78, 0.085, 0.53, 0.8]] as const) k.boxB(B.rockVC, w - 0.012, 0.1, d - 0.012, x, 0.82, z, { color: shade('#857b70', 0.9 + r() * 0.2), uvScale: 1.2 });
    k.boxB(B.soot, 1.06, 0.03, 0.84, 0, 0.84, 0.085, { sharp: true });
    coalBed(k, B, 0.94, 0.7, 0, 0.875, 0.085, r, 40, 20);
    useEmbers(e.ctx);
    addFire(e.ctx, k.point(0, 0.93, 0.05), 0.55, '#ff7a28', 1.3, 7);
    // Esse: Rauchfang aus Bruchstein auf eiserner Zarge, darüber der Schlot
    const hoodB = 1.75;
    const hoodT = 2.65;
    const rows = 5;
    for (let i = 0; i < rows; i++) {
      const t = i / rows, q = 1 - t * 0.56;
      masonry(k, B, (Wd + 0.16) * q, (hoodT - hoodB) / rows, (D + 0.06) * (1 - t * 0.5), 0, hoodB + t * (hoodT - hoodB), -0.02 - t * 0.09, r, { color: '#6a5a50', course: 0.18, stone: 0.3 });
    }
    k.boxB(B.metal, Wd + 0.24, 0.09, 0.05, 0, hoodB - 0.08, D / 2 + 0.05, { color: '#33312f' });
    for (const sx of [-1, 1]) k.boxB(B.metal, 0.05, 0.09, D + 0.04, sx * (Wd / 2 + 0.1), hoodB - 0.08, 0.02, { color: '#33312f' });
    for (let i = 0; i < 7; i++) k.withDetail('fine').sphere(B.metal, 0.014, 0.014, 0.01, -Wd / 2 + (i * Wd) / 6, hoodB - 0.035, D / 2 + 0.077, { color: '#5a5650', w: 6, h: 4 });
    masonry(k, B, 0.84, e.spring - hoodT, 0.7, 0, hoodT, -0.12, r, { color: '#6a5a50', course: 0.2, stone: 0.3 });
    for (const sx of [-1, 1]) masonry(k, B, 0.24, hoodB - 0.9, 0.42, sx * (Wd / 2 - 0.11), 0.9, -D / 2 + 0.2, r, { color: shade(brick, 0.92), course: 0.17, stone: 0.26 });
    // Zange, Schürhaken und Schaufel am Rauchfang
    const z = D / 2 + 0.1;
    k.cyl(B.metal, 0.008, 0.56, 0.72, hoodB - 0.12, z, { rz: Math.PI / 2, seg: 6, color: '#33312f' });
    put(k, tongsGeo(), B.metal, 0.52, hoodB - 0.12, z);
    put(k, tubeGeo([[0, 0, 0], [0.012, -0.03, 0], [0, -0.06, 0], [0, -0.58, 0], [0.04, -0.64, 0], [0.07, -0.61, 0]], 0.008, 6, '#3a3734'), B.metal, 0.72, hoodB - 0.12, z);
    put(k, tubeGeo([[0, 0, 0], [0.012, -0.03, 0], [0, -0.06, 0], [0, -0.55, 0]], 0.008, 6, '#3a3734'), B.metal, 0.9, hoodB - 0.12, z);
    k.boxB(B.metal, 0.11, 0.15, 0.012, 0.9, hoodB - 0.82, z, { color: '#4a4744' });
    // Kohleneimer
    bucketAt(e, k, -Wd / 2 + 0.2, 0, D / 2 + 0.25, true, 1.25);
    for (let i = 0; i < 9; i++) k.geo(rockGeo(30 + (i % 5), 0, 0.3), B.soot, -Wd / 2 + 0.2 + (r() - 0.5) * 0.18, 0.245 + r() * 0.03, D / 2 + 0.25 + (r() - 0.5) * 0.18, 0.045, 0.04, 0.045);
    col(e, f, 0, 0, Wd / 2, D / 2, 1.0);
  },

  bellows(f, e) {
    const { k } = f;
    const W = e.W;
    for (const x of [-0.35, 0.45]) {
      for (const sz of [-1, 1]) k.boxB(W, 0.08, 0.7, 0.08, x, 0, sz * 0.3, { color: WOOD.dark });
      k.boxB(W, 0.06, 0.07, 0.6, x, 0.3, 0, { color: WOOD.dark });
    }
    k.boxB(W, 0.94, 0.05, 0.66, 0.05, 0.63, 0, { color: WOOD.mid });
    // Balg: zwei Holzplatten in Tropfenform, dazwischen gefaltetes Leder
    const plate = bellowsPlate();
    k.geo(plate, W, 0, 0.7, 0, 1, 1, 1, { color: WOOD.mid, uvScale: 2 });
    k.geo(plate, W, 0, 1.02, 0, 1, 1, 1, { color: shade(WOOD.mid, 1.1), uvScale: 2, rz: -0.05 });
    put(k, bellowsLeatherGeo(0.29), e.b2.fabricVC, 0, 0.735, 0);
    for (let i = 0; i < 12; i++) k.withDetail('fine').sphere(e.b2.brass, 0.012, 0.007, 0.012, -0.5 + (i % 6) * 0.13, 1.062 + 0.026 - (i % 6) * 0.0065, (i < 6 ? 1 : -1) * (0.36 - Math.abs((i % 6) - 1.6) * 0.045), { w: 6, h: 4 });
    put(k, turnedGeo([[0.055, 0], [0.05, 0.05], [0.036, 0.1], [0.028, 0.3], [0.036, 0.31], [0.036, 0.33], [0.024, 0.33], [0.02, 0.25]], 12, '#b08c48'), e.b2.metal, 0.5, 0.86, 0, { rz: -Math.PI / 2 });
    // Hebel mit Zugseil
    k.rod(W, -0.3, 1.05, 0, -0.9, 1.5, 0, 0.026, { color: WOOD.dark, seg: 8 });
    k.rod(e.VC, -0.88, 1.5, 0, -0.88, 2.4, 0, 0.009, { color: '#b8985a', seg: 6 });
    k.cyl(W, 0.016, 0.16, -0.88, 1.42, 0, { rx: Math.PI / 2, seg: 8, color: WOOD.light });
    k.rod(e.VC, -0.88, 1.5, 0, -0.88, 1.42, 0, 0.009, { color: '#b8985a', seg: 6 });
    col(e, f, 0.05, 0, 0.5, 0.36, 1.1);
  },

  quench_tub(f, e) {
    const { k } = f;
    k.geo(staveLatheGeo('tubV', lp(0, 0, 0.36, 0, 0.42, 0.55, 0.395, 0.55, 0.345, 0.05, 0, 0.05), '#6e5038', 18), e.W, 0, 0, 0, 1, 1, 1, { keepColors: true });
    for (const yy of [0.08, 0.4]) {
      const r = 0.36 + yy * 0.109;
      put(k, turnedGeo([[r - 0.004, 0], [r + 0.008, 0], [r + 0.008, 0], [r + 0.012, 0.04], [r + 0.012, 0.04], [r, 0.04]], 22, '#45423e', 1, 0), e.b2.metal, 0, yy, 0);
    }
    k.cylB(e.b2.waterStill, 0.39, 0.01, 0, 0.46, 0, { seg: 20 });
    put(k.at(0.12, 0.96, 0.08, 0.4, 1, 0, -0.42), tongsGeo(), e.b2.metal, 0, 0, 0);
    ccol(e, f, 0, 0, 0.44, 0.6);
  },

  weapon_rack(f, e) {
    const { k } = f;
    const W = e.W;
    for (const sx of [-1, 1]) {
      k.boxB(W, 0.09, 1.9, 0.09, sx * 0.78, 0, -0.08, { color: WOOD.dark });
      k.boxB(W, 0.12, 0.07, 0.42, sx * 0.78, 0, 0, { color: WOOD.dark });
      k.sphere(W, 0.05, 0.045, 0.05, sx * 0.78, 1.93, -0.08, { color: WOOD.dark });
    }
    for (const [y, d] of [[0.12, 0.3], [0.95, 0.12], [1.75, 0.12]] as [number, number][]) k.boxB(W, 1.66, 0.07, d, 0, y, -0.08 + d / 2 - 0.06, { color: WOOD.mid });
    // Schwerter (Klinge nach unten), Äxte, Speere: dieselben Modelle, die auch die Figuren tragen
    for (let i = 0; i < 4; i++) armsAt(e, k, i % 2 ? 'longsword' : 'sword', -0.6 + i * 0.22, i % 2 ? 1.1 : 0.98, 0.03, { rz: Math.PI, ry: Math.PI / 2 });
    for (let i = 0; i < 2; i++) armsAt(e, k, 'battleaxe', 0.3 + i * 0.22, 0.42, 0.03, { ry: 0.15 });
    for (let i = 0; i < 2; i++) armsAt(e, k, 'spear', 0.64 + i * 0.09, 0.98, 0.03, { rx: -0.05, ry: Math.PI / 2 });
    // Rundschilde
    for (let i = 0; i < 2; i++) roundShield(e, k.at(-0.4 + i * 0.6, 2.25, -0.02, 0, 1, -0.1), 0.29, i ? '#2f4c74' : '#7c3528', '#c8b27a');
    col(e, f, 0, 0, 0.85, 0.2, 2.0);
  },

  armor_stand(f, e) {
    const { k } = f;
    const W = e.W;
    const M = e.b2.metal;
    k.boxB(W, 0.6, 0.06, 0.1, 0, 0, 0, { color: WOOD.dark });
    k.boxB(W, 0.1, 0.06, 0.6, 0, 0, 0, { color: WOOD.dark });
    k.cylB(W, 0.035, 1.75, 0, 0.05, 0, { color: WOOD.dark, seg: 10 });
    k.box(W, 0.5, 0.05, 0.06, 0, 1.45, 0, { color: WOOD.dark });
    // Kettenhemd mit kurzen Ärmeln, darüber der Wappenrock
    put(k, mailShirtGeo(), M, 0, 0.72, 0);
    put(k, tabardGeo('#7a2a2a', '#c8a850'), e.b2.fabricVC, 0, 1.42, 0);
    k.geo(oakCrest(), e.b2.fabricVC, 0, 1.13, 0.206, 0.24, 0.24, 0.6, { color: '#c8a850' });
    put(k, turnedGeo([[0.232, 0], [0.24, 0], [0.24, 0.045], [0.232, 0.045]], 20, '#4a3020', 1), e.VC, 0, 0.99, 0, {}, 1);
    k.box(e.b2.brass, 0.06, 0.055, 0.012, 0.03, 1.012, 0.186, {});
    // Nasalhelm
    put(k, helmGeo(), M, 0, 1.56, 0);
    // Schild an den Fuß gelehnt
    roundShield(e, k.at(0.34, 0.3, 0.24, -0.4, 1, -0.25), 0.3, '#2f4c74', '#c8b27a');
    ccol(e, f, 0, 0, 0.35, 1.8);
  },

  workbench(f, e) {
    const { k, rnd } = f;
    const W = e.W;
    const M = e.b2.metal;
    const L = 2.0;
    const D = 0.72;
    const H = 0.9;
    for (let i = 0; i < 3; i++) k.boxB(W, L, 0.09, D / 3 - 0.004, 0, H - 0.09, (i - 1) * (D / 3), { color: shade('#8a6440', 0.92 + (i % 2) * 0.1) });
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.boxB(W, 0.1, H - 0.09, 0.1, sx * (L / 2 - 0.1), 0, sz * (D / 2 - 0.08), { color: WOOD.dark });
    for (const sz of [-1, 1]) k.boxB(W, L - 0.3, 0.09, 0.04, 0, H - 0.18, sz * (D / 2 - 0.08), { color: WOOD.dark });
    for (let i = 0; i < 3; i++) k.boxB(W, L - 0.2, 0.035, D / 3 - 0.05, 0, 0.225, (i - 1) * (D / 3 - 0.03), { color: shade('#7a5434', 0.94 + (i % 2) * 0.1) });
    // Schraubstock: feste und bewegliche Backe, Spindel mit Knebel
    const vk = k.at(L / 2 - 0.22, H, D / 2 - 0.1);
    vk.boxB(M, 0.13, 0.03, 0.2, 0, 0, 0, { color: '#3c3a38' });
    vk.boxB(M, 0.07, 0.1, 0.07, 0, 0.02, -0.04, { color: '#403e3c' });
    for (const z of [-0.025, 0.05]) vk.boxB(M, 0.14, 0.045, 0.028, 0, 0.1, z, { color: '#565350' });
    vk.boxB(M, 0.06, 0.09, 0.045, 0, 0.02, 0.07, { color: '#403e3c' });
    vk.cyl(M, 0.013, 0.24, 0, 0.06, 0.12, { rx: Math.PI / 2, seg: 10, color: '#77746e' });
    vk.cyl(M, 0.006, 0.17, 0, 0.06, 0.225, { rz: 1.2, seg: 6, color: '#77746e' });
    // Werkzeuge
    for (let i = 0; i < 6; i++) {
      const kk = k.at(-0.75 + i * 0.22, H, 0.05, (rnd() - 0.5) * 0.5);
      if (i % 3 === 0) {
        kk.cyl(W, 0.013, 0.3, 0, 0.022, 0, { rx: Math.PI / 2, seg: 8, color: WOOD.mid });
        kk.box(M, 0.1, 0.042, 0.042, 0, 0.021, -0.15, { color: '#55524e' });
      } else if (i % 3 === 1) put(kk.at(0, 0.012, -0.17, 0, 0.55, Math.PI / 2), tongsGeo(), M, 0, 0, 0);
      else horseshoe(e, kk, 0, 0.008, 0, 0.062, { rx: Math.PI / 2 });
    }
    // unten: Barren und Roheisen
    for (let i = 0; i < 4; i++) k.geo(ingotGeo(), M, -0.6 + (i % 3) * 0.16 + (i === 3 ? 0.08 : 0), 0.262 + (i === 3 ? 0.055 : 0), 0, 1, 1, 1, { color: '#8a8e94', ry: Math.PI / 2 });
    for (let i = 0; i < 6; i++) k.geo(rockGeo(50 + i, 0, 0.3), M, 0.4 + rnd() * 0.4, 0.29, (rnd() - 0.5) * 0.4, 0.07, 0.04, 0.06, { color: '#5a4a40' });
    col(e, f, 0, 0, L / 2, D / 2, H);
    surf(e, f, 0, 0, L / 2, D / 2, H);
  },

  grindstone(f, e) {
    const { k } = f;
    const W = e.W;
    for (const sx of [-1, 1]) {
      k.rod(W, sx * 0.25, 0, -0.35, sx * 0.25, 0.75, 0, 0.065, { color: WOOD.dark });
      k.rod(W, sx * 0.25, 0, 0.35, sx * 0.25, 0.75, 0, 0.065, { color: WOOD.dark });
      k.boxB(W, 0.05, 0.05, 0.5, sx * 0.25, 0.2, 0, { color: WOOD.mid });
      k.cyl(e.b2.metal, 0.05, 0.075, sx * 0.25, 0.75, 0, { rz: Math.PI / 2, seg: 12, color: '#4a4744' });
    }
    // Wassertrog aus Brettern
    openBox(e, k, 0.4, 0.17, 0.62, 0, 0.18, 0, '#7a5a3e');
    k.boxB(e.b2.waterStill, 0.34, 0.01, 0.56, 0, 0.31, 0, {});
    // Schleifstein mit eingeschliffener Bahn
    put(k, turnedGeo([[0, -0.055], [0.33, -0.055], [0.352, -0.045], [0.348, -0.02], [0.344, 0], [0.348, 0.02], [0.352, 0.045], [0.33, 0.055], [0, 0.055]], 28, '#a8a194', 1), e.b2.rockVC, 0, 0.75, 0, { rz: Math.PI / 2 });
    k.cyl(e.b2.metal, 0.02, 0.72, 0, 0.75, 0, { rz: Math.PI / 2, seg: 10, color: '#4a4744' });
    k.cyl(e.b2.metal, 0.05, 0.13, 0, 0.75, 0, { rz: Math.PI / 2, seg: 8, color: '#4a4744' });
    put(k, tubeGeo([[0.35, 0.75, 0], [0.38, 0.74, 0.01], [0.385, 0.65, 0.07], [0.385, 0.56, 0.14], [0.4, 0.55, 0.15]], 0.012, 7, '#4a4744'), e.b2.metal, 0, 0, 0);
    k.cyl(W, 0.02, 0.13, 0.46, 0.55, 0.15, { rz: Math.PI / 2, seg: 9, color: WOOD.light });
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
    for (let i = 0; i < 5; i++) k.box(W, 1.7, 0.185, 0.03, 0, -0.38 + i * 0.19, 0.018, { color: shade('#7a5434', 0.88 + ((i * 3) % 4) * 0.06) });
    for (const yy of [-0.42, 0.42]) k.box(W, 1.8, 0.07, 0.05, 0, yy, 0.045, { color: WOOD.dark });
    for (let i = 0; i < 8; i++) {
      const x = -0.72 + i * 0.205;
      k.cyl(M, 0.006, 0.09, x, 0.32, 0.075, { rx: Math.PI / 2 - 0.15, seg: 6, color: '#3a3734' });
      const t = i % 4;
      if (t === 0) {
        k.cyl(W, 0.013, 0.36, x, 0.12, 0.09, { seg: 8, color: WOOD.mid });
        k.box(M, 0.12, 0.045, 0.045, x, 0.3, 0.09, { color: '#55524e' });
        k.box(M, 0.02, 0.055, 0.055, x + 0.055, 0.3, 0.09, { color: '#6a6660' });
      } else if (t === 1) put(k, tongsGeo(), M, x, 0.3, 0.09, {}, 0.8);
      else if (t === 2) for (const y of [0.22, 0.02]) horseshoe(e, k, x, y, 0.075, 0.066, {});
      else {
        // Fuchsschwanzsäge
        k.geo(sawBlade(), M, x, 0.28, 0.085, 1, 1, 1, { color: '#9a9da2' });
        put(k, tubeGeo([[-0.035, 0, 0], [-0.045, 0.06, 0], [0, 0.1, 0], [0.045, 0.06, 0], [0.035, 0, 0]], 0.012, 7, '#8a5c38'), e.VC, x, 0.27, 0.085);
      }
    }
  },

  cauldron(f, e) {
    const { k, rnd } = f;
    const M = e.b2.metal;
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      k.geo(rockGeo(90 + (i % 6), 1, 0.22), e.b2.rockVC, Math.cos(a) * 0.55, 0.06, Math.sin(a) * 0.55, 0.13 + rnd() * 0.03, 0.1, 0.11, { ry: rnd() * 6, color: shade('#8f897e', 0.85 + rnd() * 0.3) });
    }
    coalBed(k, e.b2, 0.86, 0.86, 0, 0.0, 0, rnd, 26, 90);
    for (let i = 0; i < 4; i++) k.cyl(e.W, 0.048, 0.66, 0, 0.09 + (i % 2) * 0.03, 0, { rz: Math.PI / 2, ry: i * 0.8, seg: 9, color: i % 2 ? '#3a2a1e' : '#2a201a' });
    useEmbers(e.ctx);
    addFire(e.ctx, k.point(0, 0.05, 0), 0.5, '#ff8a2a', 1, 11);
    const iron = '#2e2d2c';
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4, c = Math.cos(a), sn = Math.sin(a);
      put(k, tubeGeo([[c * 0.36, 0.5, sn * 0.36], [c * 0.4, 0.3, sn * 0.4], [c * 0.39, 0.1, sn * 0.39], [c * 0.45, 0.012, sn * 0.45]], [0.04, 0.026, 0.02, 0.032], 8, iron), M, 0, 0, 0);
    }
    put(k, turnedGeo([[0, 0.3], [0.18, 0.31], [0.37, 0.4], [0.49, 0.58], [0.5, 0.72], [0.455, 0.86], [0.44, 0.9], [0.44, 0.9], [0.485, 0.93], [0.5, 0.955], [0.485, 0.975], [0.45, 0.965], [0.425, 0.92], [0.43, 0.84]], 28, iron), M, 0, 0, 0);
    // Gurtband und Henkelringe
    put(k, turnedGeo([[0.495, 0], [0.512, 0.004], [0.512, 0.03], [0.495, 0.034]], 28, '#3c3a38', 1), M, 0, 0.66, 0);
    for (const sx of [-1, 1]) {
      k.part(GEO.torus(0.2, 6, 14), M, sx * 0.5, 0.79, 0, 0.065, 0.065, 0.065, { ry: Math.PI / 2, color: iron });
      k.sphere(M, 0.03, 0.026, 0.026, sx * 0.485, 0.86, 0, { color: iron });
    }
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
    put(k, tubeGeo([[0.08, 0.8, 0.08], [0.24, 1.06, 0.17], [0.38, 1.36, 0.25]], [0.014, 0.012, 0.018], 8, WOOD.mid), e.VC, 0, 0, 0);
    ccol(e, f, 0, 0, 0.62, 1.0);
  },

  herb_rack(f, e) {
    const { k, rnd } = f;
    const top = e.spring - f.y;
    k.cyl(e.W, 0.024, 1.7, 0, 0, 0, { rz: Math.PI / 2, seg: 9, color: WOOD.mid });
    for (const sx of [-1, 1]) {
      k.rod(e.VC, sx * 0.75, 0, 0, sx * 0.7, top, 0, 0.007, { color: '#b8a070', seg: 5 });
      k.part(GEO.torus(0.25, 5, 10), e.VC, sx * 0.75, 0, 0, 0.03, 0.03, 0.03, { ry: Math.PI / 2, color: '#b8a070' });
    }
    for (let i = 0; i < 8; i++) herbBundle(e, k, -0.72 + i * 0.205, -0.02, 0, rnd, 0.35 + rnd() * 0.15);
  },

  mortar_table(f, e) {
    const { k, rnd } = f;
    const L = 1.45;
    const D = 0.7;
    const H = 0.82;
    for (let i = 0; i < 3; i++) k.boxB(e.W, L, 0.05, D / 3 - 0.004, 0, H - 0.05, (i - 1) * (D / 3), { color: shade('#96704c', 0.92 + (i % 2) * 0.12) });
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) turnedLeg(k, e.W, 0.038, H - 0.05, sx * (L / 2 - 0.09), 0, sz * (D / 2 - 0.09), WOOD.dark);
    for (const sz of [-1, 1]) k.boxB(e.W, L - 0.24, 0.09, 0.03, 0, H - 0.14, sz * (D / 2 - 0.09), { color: WOOD.dark });
    k.boxB(e.W, L - 0.2, 0.03, D - 0.18, 0, 0.2, 0, { color: '#8a6440' });
    put(k, wickerGeo(0.13, 0.18, 0.16), e.b2.woodDS, -0.4, 0.23, 0);
    put(k, pot('crock', '#7a6a54', '#4a5a4a'), e.b2.gloss, 0.05, 0.23, 0.05);
    put(k, pot('crock', '#8a5a40'), e.b2.gloss, 0.32, 0.23, -0.04, {}, 0.85);
    // Mörser aus Stein, Stößel, zerriebenes Kraut
    put(k, turnedGeo([[0, 0], [0.07, 0], [0.078, 0.01], [0.062, 0.03], [0.09, 0.07], [0.112, 0.125], [0.118, 0.13], [0.11, 0.136], [0.094, 0.125], [0.07, 0.075], [0, 0.06]], 18, '#a8a294'), e.b2.rockVC, 0.55, H, 0.12);
    put(k, tubeGeo([[0.55, H + 0.075, 0.12], [0.58, H + 0.16, 0.08], [0.61, H + 0.25, 0.04]], [0.024, 0.014, 0.02], 9, '#b8b2a4'), e.b2.rockVC, 0, 0, 0);
    k.sphere(e.VC, 0.06, 0.014, 0.06, 0.55, H + 0.075, 0.12, { color: '#5a7a42' });
    // Schneidebrett mit Messer und Kräutern
    k.boxB(e.W, 0.34, 0.018, 0.22, 0.42, H, -0.18, { color: WOOD.light, ry: 0.2 });
    knifeAt(e, k, 0.5, H + 0.02, -0.12, 0.5);
    put(k, herbGeo('mint', 0.2, 1), e.b2.leaf, 0.3, H + 0.045, -0.2, { rz: Math.PI / 2, ry: 0.3 }, 0.8);
    // Gläschen
    for (let i = 0; i < 4; i++) jarAt(e, k, -0.6 + (i % 2) * 0.1, H, -0.2 + Math.floor(i / 2) * 0.12, 0.09 + rnd() * 0.05, 0.035, pick(rnd, ['#a03a34', '#3f7646', '#b88a36', '#4a9488']));
    put(k, herbGeo('lavender', 0.3, 0), e.b2.leaf, -0.3, H + 0.05, 0.2, { rz: Math.PI / 2 });
    put(k, herbGeo('sage', 0.25, 1), e.b2.leaf, -0.15, H + 0.045, 0.1, { rz: Math.PI / 2, ry: 0.35 });
    col(e, f, 0, 0, L / 2, D / 2, H);
    surf(e, f, 0, 0, L / 2, D / 2, H);
  },

  basket(f, e) {
    const { k, rnd } = f;
    put(k, wickerGeo(0.2, 0.29, 0.3, '#b8915a', true), e.b2.woodDS, 0, 0, 0);
    // gesammelte Kräuter und Pilze quellen heraus
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + rnd();
      put(k, herbGeo((['mint', 'sage', 'yarrow', 'rosemary', 'lavender'] as const)[i], 0.25, i % 3), e.b2.leaf, -Math.cos(a) * 0.06, 0.2, -Math.sin(a) * 0.06, { rz: Math.PI / 2 + 0.55, ry: -a + Math.PI });
    }
    for (let i = 0; i < 3; i++) mushroomAt(e, k, Math.cos(i * 2.2 + 0.5) * 0.13, 0.22, Math.sin(i * 2.2 + 0.5) * 0.13, 0.9 + rnd() * 0.4);
  },

  plant_pot(f, e) {
    const { k, rnd } = f;
    const v = (f.f.variant ?? 0) % 2;
    put(k, pot('potted', '#a8603c', '#7a4028'), e.b2.gloss, 0, 0, 0);
    put(k, turnedGeo([[0.17, 0.0], [0.215, 0.012], [0.225, 0.02], [0.215, 0.025]], 18, '#96543a'), e.b2.gloss, 0, 0, 0);
    k.geo(rockGeo(7, 1, 0.12), e.VC, 0, 0.3, 0, 0.18, 0.03, 0.18, { color: '#3a2a1e' });
    if (v === 0) {
      const clumps: [number, number, number, number][] = [[0, 0.74, 0, 0.17]];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        clumps.push([Math.cos(a) * 0.13, 0.5 + rnd() * 0.12, Math.sin(a) * 0.13, 0.15]);
      }
      k.geo(foliageGeometry({ seed: 120, clumps, palette: 'bush', leaf: 'small', cards: 7, size: 1.9 }), foliageMaterial(), 0, 0, 0, 1, 1, 1, { uv: 'keep', keepColors: true });
    } else put(k, tallPlantGeo(Math.floor(rnd() * 3)), e.b2.leaf, 0, 0.31, 0, { ry: rnd() * 6 });
  },

  altar(f, e) {
    const { k } = f;
    const S = e.b2.ashlarVC;
    const stone = '#cfc7b8';
    k.boxB(S, 2.4, 0.08, 1.3, 0, 0, 0, { color: shade(stone, 0.84) });
    k.boxB(S, 2.24, 0.07, 1.16, 0, 0.08, 0, { color: shade(stone, 0.92) });
    k.boxB(S, 1.96, 0.85, 0.9, 0, 0.15, 0, { color: stone, sharp: true });
    k.boxB(S, 2.08, 0.05, 1.02, 0, 0.94, 0, { color: shade(stone, 0.95) });
    k.boxB(S, 2.2, 0.07, 1.1, 0, 0.99, 0, { color: shade(stone, 1.05) });
    k.boxB(S, 2.04, 0.09, 0.98, 0, 0.15, 0, { color: shade(stone, 0.95) });
    // Halbsäulen an der Front, dazwischen Felder mit Rosetten
    for (let i = 0; i < 4; i++) {
      const x = -0.9 + i * 0.6;
      put(k, turnedGeo([[0.055, 0], [0.055, 0.025], [0.042, 0.04], [0.038, 0.06], [0.036, 0.6], [0.05, 0.64], [0.052, 0.67]], 12, stone), S, x, 0.24, 0.45);
      put(k, turnedGeo([[0.055, 0], [0.055, 0.025], [0.042, 0.04], [0.038, 0.06], [0.036, 0.6], [0.05, 0.64], [0.052, 0.67]], 12, stone), S, x, 0.24, -0.45);
    }
    for (const x of [-0.6, 0.6]) {
      k.boxB(S, 0.4, 0.5, 0.02, x, 0.33, 0.455, { color: shade(stone, 0.82) });
      for (let j = 0; j < 8; j++) { const a = (j / 8) * Math.PI * 2; k.sphere(S, 0.038, 0.07, 0.02, x + Math.sin(a) * 0.075, 0.58 + Math.cos(a) * 0.075, 0.468, { rz: -a, color: shade(stone, 1.03), w: 8, h: 5 }); }
      k.sphere(e.b2.gold, 0.034, 0.034, 0.025, x, 0.58, 0.475);
    }
    // Altartuch: Leinen über der Platte, vorn und hinten herabfallend, mit bestickter Borte
    const F = e.b2.fabricVC;
    put(k, tableclothGeo(2.24, 1.13, 0.16, '#e6dfd0', '#b89a50'), F, 0, 1.06, 0);
    put(k, drapeGeo(0.9, 0.58, 2, 0.012, '#e9e2d4', { trim: '#4f7096', border: '#b89a50' }), F, 0, 1.055, 0.615);
    sunDisc(k.at(0, 0.8, 0.632), e.b2.gold, 0.065);
    // Sonnenmonstranz
    const top = 1.07;
    put(k, turnedGeo([[0, 0], [0.12, 0], [0.13, 0.012], [0.1, 0.03], [0.045, 0.06], [0.028, 0.1], [0.024, 0.18], [0.048, 0.22], [0.048, 0.25], [0.022, 0.29], [0.02, 0.42], [0.034, 0.45], [0, 0.46]], 18, '#d8a848'), e.b2.gold, 0, top, -0.25);
    sunDisc(k.at(0, top + 0.7, -0.25), e.b2.gold, 0.165);
    // Kelch, Buch, Kerzen, Blumen
    put(k, turnedGeo([[0, 0], [0.058, 0], [0.062, 0.008], [0.03, 0.025], [0.012, 0.05], [0.022, 0.078], [0.012, 0.1], [0.02, 0.125], [0.058, 0.155], [0.068, 0.2], [0.069, 0.235], [0.063, 0.235], [0.058, 0.2], [0, 0.165]], 18, '#d8a848'), e.b2.gold, 0.45, top, 0.1);
    put(k, openBookGeo(), e.VC, -0.45, top + 0.005, 0.12, { ry: 0.15 });
    for (const sx of [-0.85, 0.85]) candleAt(e, k, sx, top, -0.2, 0.32);
    for (const sx of [-0.65, 0.65]) {
      put(k, pot('vase', '#dcd6c8', '#4f7096'), e.b2.gloss, sx, top, -0.35);
      put(k, bouquetGeo(sx > 0 ? 1 : 0), e.b2.leaf, sx, top + 0.19, -0.35);
    }
    col(e, f, 0, 0, 1.2, 0.65, 1.1);
    surf(e, f, 0, 0, 1.05, 0.5, top);
  },

  statue_goddess(f, e) {
    const { k } = f;
    const S = e.b2.ashlarVC;
    const marble = '#bdb6a8';
    // Sockel mit Profilen und Inschriftfeld
    k.boxB(S, 1.1, 0.14, 0.8, 0, 0, 0, { color: '#b8b0a2' });
    k.boxB(S, 1.02, 0.07, 0.72, 0, 0.14, 0, { color: '#c4bcae' });
    k.boxB(S, 0.9, 0.52, 0.6, 0, 0.21, 0, { color: '#cfc7b8', sharp: true });
    k.boxB(S, 0.64, 0.32, 0.02, 0, 0.3, 0.302, { color: '#bdb5a6' });
    for (let i = 0; i < 3; i++) k.boxB(e.b2.gold, 0.46 - i * 0.07, 0.016, 0.006, 0, 0.52 - i * 0.07, 0.313, {});
    k.boxB(S, 0.98, 0.05, 0.68, 0, 0.73, 0, { color: '#c4bcae' });
    k.boxB(S, 1.05, 0.05, 0.75, 0, 0.78, 0, { color: '#d2cabc' });
    const b = 0.83;
    const MV = e.b2.marble;
    put(k, robeGeo(marble), MV, 0, b, 0, {}, 1.08);
    // Fußspitzen unter dem Saum
    for (const sx of [-1, 1]) k.sphere(MV, 0.055, 0.035, 0.1, sx * 0.1, b + 0.025, 0.31 + (sx > 0 ? 0.03 : 0), { color: shade(marble, 0.95) });
    // Gürtel mit herabhängendem Ende
    k.part(GEO.torus(0.09, 6, 32), e.b2.gold, 0, b + 1.09, 0, 0.196, 0.158, 0.196, { rx: Math.PI / 2 });
    put(k, tubeGeo([[0.03, 1.09, 0.16], [0.035, 0.95, 0.19], [0.05, 0.75, 0.215], [0.045, 0.62, 0.24]], [0.012, 0.01, 0.01, 0.014], 6, '#d8a848'), e.b2.gold, 0, b, 0);
    // Kopf und Hals aus der Figurenwerkstatt
    const head = stoneHead({ race: 'human', bodyType: 'f', hairStyle: 'long' }, marble);
    const hs = 0.33 / head.h;
    put(k, head.geo, MV, 0, b + 1.5 - head.y * hs, 0.015, {}, hs);
    // erhobene Arme mit weiten Ärmeln halten die Sonne
    for (const sx of [-1, 1]) {
      put(k, tubeGeo([[sx * 0.17, 1.46, 0], [sx * 0.29, 1.6, 0.05], [sx * 0.33, 1.83, 0.08]], [0.075, 0.068, 0.058], 10, marble), MV, 0, b, 0);
      put(k, tubeGeo([[sx * 0.33, 1.8, 0.08], [sx * 0.31, 1.95, 0.1], [sx * 0.22, 2.17, 0.11]], [0.045, 0.036, 0.027], 9, shade(marble, 1.02)), MV, 0, b, 0);
      // Ärmelsaum fällt vom Ellenbogen
      k.geo(sleeveGeo(), MV, sx * 0.33, b + 1.84, 0.08, sx, 1, 1, { color: shade(marble, 0.95) });
      // Hand: Ballen und Finger am Sonnenrand
      k.sphere(MV, 0.033, 0.045, 0.022, sx * 0.21, b + 2.2, 0.11, { rz: sx * 0.35, color: marble });
      for (let i = 0; i < 4; i++) put(k, tubeGeo([[sx * (0.225 - i * 0.016), 2.225, 0.1 + i * 0.004], [sx * (0.2 - i * 0.014), 2.27 + i * 0.004, 0.125], [sx * (0.175 - i * 0.012), 2.29 + i * 0.004, 0.12]], [0.0105, 0.0095, 0.0075], 5, marble, 2), MV, 0, b, 0);
    }
    sunDisc(k.at(0, b + 2.36, 0.09), e.b2.gold, 0.15);
    // Strahlenkranz hinter dem Kopf
    k.part(GEO.torus(0.05, 5, 32), e.b2.gold, 0, b + 1.72, -0.12, 0.25, 0.25, 0.25, {});
    for (let i = 0; i < 9; i++) { const a = ((i - 4) / 9) * 3.6; k.cone(e.b2.gold, 0.014, 0.1, Math.sin(a) * 0.305, b + 1.72 + Math.cos(a) * 0.305, -0.12, { rz: -a, seg: 5 }); }
    col(e, f, 0, 0, 0.55, 0.4, 3.2);
  },

  candelabra(f, e) {
    const { k } = f;
    const M = e.b2.metal;
    const c = '#c0924a';
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a);
      put(k, tubeGeo([[x * 0.02, 0.2, z * 0.02], [x * 0.12, 0.19, z * 0.12], [x * 0.18, 0.08, z * 0.18], [x * 0.26, 0.03, z * 0.26], [x * 0.28, 0.05, z * 0.28]], [0.018, 0.016, 0.014, 0.018, 0.01], 7, c), M, 0, 0, 0);
    }
    put(k, turnedGeo([[0.03, 0.12], [0.05, 0.16], [0.045, 0.2], [0.02, 0.25], [0.018, 0.38], [0.042, 0.41], [0.042, 0.43], [0.018, 0.46], [0.017, 0.78], [0.04, 0.81], [0.04, 0.83], [0.017, 0.86], [0.016, 1.2], [0.036, 1.25], [0.03, 1.3], [0.018, 1.34], [0.04, 1.4], [0.05, 1.42], [0.02, 1.422], [0, 1.42]], 14, c), M, 0, 0, 0);
    const arms: [number, number][] = [[0, 0], [-0.28, 0], [0.28, 0], [0, -0.28], [0, 0.28]];
    arms.forEach(([x, z], i) => {
      if (x || z) put(k, tubeGeo([[x * 0.08, 1.24, z * 0.08], [x * 0.35, 1.16, z * 0.35], [x * 0.75, 1.2, z * 0.75], [x, 1.32, z], [x, 1.42, z]], [0.013, 0.011, 0.01, 0.009, 0.011], 7, c), M, 0, 0, 0);
      put(k, turnedGeo([[0, 0], [0.02, 0], [0.042, 0.012], [0.046, 0.022], [0.04, 0.02], [0.019, 0.012], [0.021, 0.034], [0, 0.034]], 14, c), M, x, 1.415, z);
      put(k, candleGeo(0.018, 0.16, i, false), e.VC, x, 1.44, z);
      flame(e, k, x, 1.605, z, 0.06);
    });
    ccol(e, f, 0, 0, 0.25, 1.6);
  },

  candle(f, e) {
    candleAt(e, f.k, 0, 0, 0, 0.13);
  },

  candle_stand(f, e) {
    const { k } = f;
    const M = e.b2.metal;
    const c = '#33312f';
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a);
      put(k, tubeGeo([[0, 0.2, 0], [x * 0.08, 0.16, z * 0.08], [x * 0.14, 0.04, z * 0.14], [x * 0.2, 0.012, z * 0.2], [x * 0.215, 0.035, z * 0.215]], [0.013, 0.012, 0.01, 0.012, 0.007], 6, c), M, 0, 0, 0);
    }
    put(k, turnedGeo([[0.012, 0.14], [0.012, 0.52], [0.026, 0.55], [0.026, 0.57], [0.012, 0.6], [0.012, 1.04], [0.024, 1.08], [0.075, 1.1], [0.086, 1.12], [0.078, 1.12], [0.03, 1.108], [0, 1.108]], 12, c), M, 0, 0, 0);
    // zwei geschmiedete Voluten am Schaft
    for (const s of [-1, 1]) put(k, tubeGeo([[s * 0.01, 0.85, 0], [s * 0.05, 0.9, 0], [s * 0.065, 0.97, 0], [s * 0.04, 1.0, 0], [s * 0.028, 0.97, 0], [s * 0.042, 0.955, 0]], [0.006, 0.006, 0.006, 0.005, 0.005, 0.005], 5, c), M, 0, 0, 0);
    put(k, candleGeo(0.035, 0.165, 2), e.VC, 0, 1.11, 0);
    flame(e, k, 0, 1.285, 0, 0.07);
  },

  pillar(f, e) {
    const { k } = f;
    const S = e.b2.ashlarVC;
    const stone = '#cfc7b8';
    const H = e.spring;
    k.boxB(S, 0.82, 0.14, 0.82, 0, 0, 0, { color: shade(stone, 0.86) });
    k.boxB(S, 0.74, 0.08, 0.74, 0, 0.14, 0, { color: shade(stone, 0.94) });
    // attische Basis, Schaft mit leichter Schwellung und Trommelfugen
    put(k, turnedGeo([[0.36, 0.22], [0.375, 0.245], [0.36, 0.275], [0.325, 0.29], [0.318, 0.31], [0.335, 0.325], [0.34, 0.345], [0.33, 0.365], [0.31, 0.375]], 24, stone), S, 0, 0, 0);
    const y0 = 0.37, y1 = H - 0.72;
    const drums = Math.max(3, Math.round((y1 - y0) / 0.8));
    for (let i = 0; i < drums; i++) {
      const a = y0 + (i * (y1 - y0)) / drums, h = (y1 - y0) / drums;
      const R = (t: number): number => 0.308 - 0.035 * t + 0.012 * Math.sin(t * Math.PI);
      const t0 = i / drums, t1 = (i + 1) / drums;
      put(k, turnedGeo([[R(t0) - 0.007, 0], [R(t0), 0.007], [R(t0), 0.007], [R((t0 + t1) / 2), h / 2], [R(t1), h - 0.007], [R(t1), h - 0.007], [R(t1) - 0.007, h]], 24, shade(stone, 0.95 + ((i * 7) % 3) * 0.04), 1, 0.03), S, 0, a, 0);
    }
    put(k, turnedGeo([[0.272, 0], [0.3, 0.015], [0.3, 0.035], [0.272, 0.05]], 24, shade(stone, 0.95)), S, 0, y1, 0);
    leafCapital(k, S, 0.275, 0.46, 0, H - 0.67, 0, shade(stone, 1.02));
    k.boxB(S, 0.86, 0.09, 0.86, 0, H - 0.21, 0, { color: shade(stone, 0.97) });
    k.boxB(S, 0.94, 0.12, 0.94, 0, H - 0.12, 0, { color: shade(stone, 0.92) });
    e.ctx.colliders.push(circleCol(f.x, f.z, 0.4, f.y, f.y + H, 'furniture'));
  },

  pillar_square(f, e) {
    const { k, rnd } = f;
    const H = e.spring;
    const c = '#7f7a70';
    const S = e.b2.rockVC;
    k.boxB(S, 0.86, 0.2, 0.86, 0, 0, 0, { color: shade(c, 0.82), uvScale: 1.2 });
    k.boxB(S, 0.76, 0.1, 0.76, 0, 0.2, 0, { color: shade(c, 0.92), uvScale: 1.2 });
    masonry(k, e.b2, 0.64, H - 0.62, 0.64, 0, 0.3, 0, rnd, { color: c, course: 0.27, stone: 0.36, faces: 'flrb' });
    k.boxB(S, 0.74, 0.12, 0.74, 0, H - 0.32, 0, { color: shade(c, 0.95), uvScale: 1.2 });
    k.boxB(S, 0.9, 0.2, 0.9, 0, H - 0.2, 0, { color: shade(c, 0.82), uvScale: 1.2 });
    // Moospolster in den Fugen
    for (let i = 0; i < 4; i++) k.geo(rockGeo(140 + i, 1, 0.2), e.b2.leaf, (rnd() - 0.5) * 0.5, i % 2 ? 0.31 : H - 0.31, 0.36, 0.1 + rnd() * 0.08, 0.025, 0.045, { color: pick(rnd, ['#46583a', '#566640', '#3e5034']) });
    col(e, f, 0, 0, 0.42, 0.42, H);
  },

  pedestal(f, e) {
    // Modell kommt vom Sonderobjekt 'pedestal' (worldObjects), wenn eines an dieser Stelle existiert
    if (e.region.specials.some((s) => s.area === e.areaId && s.kind === 'pedestal' && Math.hypot(s.pos[0] - f.x, s.pos[1] - f.z) < 0.5)) return;
    const { k } = f;
    put(k, turnedGeo([[0.36, 0], [0.36, 0.08], [0.36, 0.08], [0.3, 0.13], [0.26, 0.2], [0.25, 0.7], [0.3, 0.78], [0.35, 0.82], [0.35, 0.82], [0.35, 0.9], [0.35, 0.9], [0, 0.9]], 20, '#c8c0b0'), e.b2.ashlarVC, 0, 0, 0);
    ccol(e, f, 0, 0, 0.36, 0.95);
  },

  banner(f, e) {
    const { k } = f;
    const color = f.f.color ?? '#7a2a2a';
    const temple = e.def.ambient === 'temple';
    const w = 0.9;
    const h = temple ? 2.4 : 1.6;
    k.cyl(e.W, 0.02, w + 0.25, 0, 0, 0.08, { rz: Math.PI / 2, seg: 10, color: WOOD.dark });
    for (const sx of [-1, 1]) {
      put(k, turnedGeo([[0.02, 0], [0.034, 0.006], [0.03, 0.02], [0.04, 0.045], [0.022, 0.075], [0, 0.085]], 12, '#d8a848'), e.b2.gold, sx * (w / 2 + 0.12), 0, 0.08, { rz: -sx * (Math.PI / 2) });
      k.rod(e.VC, sx * (w / 2 - 0.05), 0.01, 0.08, 0, 0.25, 0.02, 0.005, { color: '#b8954a', seg: 5 });
      // Quasten
      put(k, turnedGeo([[0.004, 0.12], [0.004, 0.02], [0.018, 0.01], [0.012, -0.012], [0.022, -0.09], [0, -0.09]], 10, '#b8954a'), e.b2.fabricVC, sx * (w / 2 + 0.05), -0.16, 0.085);
    }
    // Schlaufen und Tuch mit Falten, Schwalbenschwanz
    for (let i = 0; i < 6; i++) k.part(GEO.torus(0.18, 5, 10), e.b2.fabricVC, -w / 2 + 0.08 + (i * (w - 0.16)) / 5, 0, 0.08, 0.03, 0.03, 0.1, { ry: Math.PI / 2, color: shade(color, 0.9) });
    put(k, drapeGeo(w, h, 2.5, 0.022, color, { border: '#b89a50', tail: 0.28, trim: '#b89a50' }), e.b2.fabricVC, 0, -0.02, 0.085);
    const em = k.at(0, -h * 0.42, 0.115);
    if (temple) sunDisc(em, e.b2.gold, 0.16);
    else em.geo(oakCrest(), e.b2.gold, 0, 0, 0, 0.95, 0.95, 1);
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
    k.geo(shaftGeo(w * 0.8, h * 0.7, dir, L, false), shaft, 0, -h * 0.05, 0.08, 1, 1, 1, { uv: 'keep', cast: false, recv: false });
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
    k.geo(rugSheet(w, l), e.b2.rug(v === 1 ? 1 : f.x > 0 ? 2 : 0), 0, 0.001, 0, 1, 1, 1, { uv: 'keep', cast: false });
    put(k, fringeGeo(w), e.VC, 0, 0.002, l / 2 - 0.004, { cast: false });
    put(k, fringeGeo(w), e.VC, 0, 0.002, -l / 2 + 0.004, { cast: false, ry: Math.PI });
  },

  wardrobe(f, e) {
    const { k } = f;
    const c = '#7a5034';
    k.boxB(e.W, 1.1, 1.8, 0.58, 0, 0.1, -0.01, { color: shade(c, 0.86) });
    for (const sx of [-1, 1]) for (const z of [-0.24, 0.24]) put(k, turnedGeo([[0.03, 0], [0.045, 0.02], [0.05, 0.05], [0.036, 0.08], [0.045, 0.1]], 12, shade(c, 0.7)), e.W, sx * 0.48, 0, z);
    k.boxB(e.W, 1.16, 0.09, 0.63, 0, 0.08, 0.005, { color: shade(c, 0.78) });
    // Kranzgesims in drei Stufen, geschnitzter Giebel
    for (const [y, w, h] of [[1.89, 1.14, 0.04], [1.93, 1.19, 0.045], [1.975, 1.25, 0.035]] as const) k.boxB(e.W, w, h, 0.6 + (w - 1.1) * 0.6, 0, y, 0.005, { color: shade(c, 0.8 + (y - 1.89) * 2) });
    k.geo(ladderSlat(0.95, 0.15), e.W, 0, 2.07, 0.27, 1, 1, 1.6, { color: shade(c, 0.9) });
    for (const sx of [-1, 1]) {
      panelDoor(k, e.W, 0.5, 1.68, sx * 0.257, 0.19, 0.29, shade(c, 1.05), 2);
      put(k, turnedGeo([[0.028, 0], [0.028, 0.04], [0.018, 0.06], [0.022, 0.4], [0.026, 0.84], [0.022, 1.28], [0.018, 1.62], [0.028, 1.64], [0.028, 1.68]], 10, shade(c, 0.92)), e.W, sx * 0.528, 0.19, 0.28);
      ringPull(k, e.b2, 0.026, sx * 0.05, 1.05, 0.306, '#8a7444');
      for (const y of [0.4, 1.62]) strapHinge(k, e.b2, 0.2, sx * 0.49, y, 0.31, sx > 0 ? -1 : 1, 0.03);
    }
    col(e, f, 0, 0, 0.57, 0.32, 2.0);
  },

  cupboard(f, e) {
    const { k, rnd } = f;
    const c = '#8a5a38';
    const w = 1.2;
    k.boxB(e.W, w, 0.83, 0.49, 0, 0.06, -0.01, { color: shade(c, 0.88) });
    k.boxB(e.W, w + 0.03, 0.07, 0.52, 0, 0, 0, { color: shade(c, 0.72) });
    k.boxB(e.W, w + 0.08, 0.04, 0.57, 0, 0.91, 0.02, { color: shade(c, 1.02) });
    k.boxB(e.W, w + 0.04, 0.025, 0.53, 0, 0.885, 0.01, { color: shade(c, 0.78) });
    for (const sx of [-1, 1]) {
      panelDoor(k, e.W, w / 2 - 0.05, 0.6, sx * (w / 4 - 0.005), 0.09, 0.245, shade(c, 1.08));
      k.boxB(e.W, w / 2 - 0.05, 0.15, 0.024, sx * (w / 4 - 0.005), 0.715, 0.245, { color: shade(c, 1.12) });
      ringPull(k, e.b2, 0.02, sx * 0.07, 0.45, 0.262, '#a8884a');
      ringPull(k, e.b2, 0.02, sx * (w / 4), 0.8, 0.262, '#a8884a');
    }
    // Aufsatz mit Tellern
    const top = k.at(0, 0.95, -0.1);
    shelfCase(e, top, w - 0.04, 1.0, 0.3, [0.32, 0.64], c);
    for (let r = 0; r < 3; r++) {
      const y = 0.06 + r * 0.32;
      if (r < 2) for (let i = 0; i < 4; i++) put(top, pot('plate', pick(rnd, ['#dcd4c0', '#cfc6b0', '#3c587e']), pick(rnd, ['#3c587e', '#7a4a34', '#5a6a42'])), e.b2.gloss, -0.4 + i * 0.267, y + 0.145, -0.075, { rx: Math.PI / 2 - 0.2 }, 0.88);
      else for (let i = 0; i < 4; i++) put(top, pot('pitcher', pick(rnd, ['#a8623a', '#3c587e', '#d4ccba']), pick(rnd, ['', '#d8d0bc'])), e.b2.gloss, -0.4 + i * 0.27, y + 0.01, 0.02, { ry: rnd() * 3 }, 0.8);
    }
    for (let i = 0; i < 5; i++) {
      k.part(GEO.torus(0.2, 5, 8, Math.PI * 1.4), e.b2.metal, -0.45 + i * 0.22, 1.245, 0.03, 0.014, 0.014, 0.014, { color: '#8a7444' });
      put(top, turnedGeo([[0, 0], [0.022, 0], [0.034, 0.02], [0.036, 0.055], [0.033, 0.055], [0.03, 0.02], [0, 0.008]], 14, i % 2 ? '#d4ccba' : '#3c587e'), e.b2.gloss, -0.45 + i * 0.22, 0.215, 0.125, { rz: 0.2 });
    }
    col(e, f, 0, 0, w / 2 + 0.04, 0.28, 1.95);
  },

  chest_decor(f, e) {
    const { k } = f;
    const c = '#8a5a34';
    chestBody(k, e, 1.0, 0.46, 0.56, c);
    chestLid(k.at(0, 0.46, 0), e, 1.0, 0.56, c);
    col(e, f, 0, 0, 0.52, 0.3, 0.65);
  },

  spinning_wheel(f, e) {
    const { k } = f;
    const W = e.W;
    const kk = k.at(0, 0, 0, 0, 1, 0, 0.12);
    kk.boxB(W, 0.9, 0.055, 0.2, 0, 0.42, 0, { color: WOOD.mid });
    const leg = turnedGeo([[0.02, 0], [0.028, 0.03], [0.02, 0.07], [0.026, 0.2], [0.032, 0.3], [0.02, 0.36], [0.03, 0.4], [0.022, 0.46]], 10, WOOD.dark);
    put(k, leg, W, -0.45, 0, 0.1, { rz: -0.15, rx: -0.2 });
    for (const sz of [-1, 1]) put(k, leg, W, 0.39, 0, sz * 0.18, { rz: 0.12, rx: -sz * 0.22 }, 1.1);
    // Radstützen und Rad
    const post = turnedGeo([[0.022, 0], [0.026, 0.06], [0.017, 0.1], [0.024, 0.3], [0.017, 0.44], [0.026, 0.5], [0.02, 0.56], [0.027, 0.6], [0.012, 0.63], [0, 0.635]], 10, WOOD.dark);
    for (const sz of [-1, 1]) put(k, post, W, 0.19, 0.45, sz * 0.085, { rz: 0.07 });
    spokedWheel(k.at(0.15, 0.9, 0), W, 0.35, 12, WOOD.mid);
    k.rod(e.b2.metal, 0.15, 0.9, -0.12, 0.15, 0.9, 0.14, 0.007, { seg: 6, color: '#55524c' });
    // Kurbel zum Tritt
    k.rod(e.b2.metal, 0.15, 0.9, 0.14, 0.18, 0.86, 0.14, 0.007, { seg: 6, color: '#55524c' });
    k.rod(W, 0.18, 0.86, 0.14, 0.24, 0.1, 0.05, 0.009, { seg: 6, color: WOOD.light });
    // Antriebsschnur zum Spinnflügel
    for (const s of [-1, 1]) k.rod(e.VC, 0.13, 0.9 + s * 0.345, 0, -0.32, 0.85 + s * 0.035, 0, 0.003, { color: '#cbbb94', seg: 4 });
    for (const x of [-0.42, -0.22]) put(k, turnedGeo([[0.018, 0], [0.022, 0.05], [0.014, 0.1], [0.02, 0.24], [0.014, 0.34], [0.022, 0.4], [0.014, 0.44], [0, 0.45]], 9, WOOD.dark), W, x, 0.44, 0);
    put(k, turnedGeo([[0.012, 0], [0.012, 0.02], [0.05, 0.03], [0.05, 0.045], [0.026, 0.06], [0.04, 0.09], [0.042, 0.13], [0.026, 0.165], [0.048, 0.18], [0.048, 0.195], [0.012, 0.2], [0.01, 0.26], [0, 0.26]], 14, '#e4dac4'), e.VC, -0.44, 0.85, 0, { rz: -Math.PI / 2 });
    put(k, tubeGeo([[-0.2, 0.85, 0], [-0.23, 0.91, 0], [-0.3, 0.925, 0], [-0.4, 0.925, 0]], 0.008, 6, WOOD.dark), W, 0, 0, 0);
    put(k, tubeGeo([[-0.2, 0.85, 0], [-0.23, 0.79, 0], [-0.3, 0.775, 0], [-0.4, 0.775, 0]], 0.008, 6, WOOD.dark), W, 0, 0, 0);
    // Rocken mit Flachs, Faden
    k.rod(W, -0.44, 0.44, 0.02, -0.6, 1.36, 0, 0.012, { seg: 7, color: WOOD.dark });
    put(k, turnedGeo([[0.02, 0], [0.065, 0.05], [0.085, 0.14], [0.075, 0.26], [0.04, 0.36], [0.012, 0.42], [0, 0.425]], 12, '#e0d2ac', 3, 0.4), e.b2.fabricVC, -0.548, 1.02, 0.005, { rz: 0.17 });
    k.part(GEO.torus(0.12, 5, 12), e.b2.fabricVC, -0.578, 1.2, 0.004, 0.08, 0.08, 0.08, { rx: Math.PI / 2, ry: 0.17, color: '#8a3a34' });
    k.rod(e.VC, -0.55, 1.08, 0.04, -0.44, 0.86, 0, 0.0025, { color: '#eee6d6', seg: 4 });
    // Tritt
    k.box(W, 0.3, 0.022, 0.13, 0.16, 0.07, 0.04, { color: WOOD.mid, rz: 0.1 });
    k.rod(W, 0.02, 0.05, -0.12, 0.02, 0.05, 0.16, 0.011, { seg: 6, color: WOOD.dark });
  },

  /** Trittwebstuhl mit halb gewebtem Tuch und Sitzbank (Weberei Lindenbruch, Version 2.18); Vorderseite = +Z */
  loom(f, e) {
    const { k } = f;
    const W = e.W;
    const F = e.b2.fabricVC;
    const zb = -0.85, zf = 0.25; // hinteres und vorderes Pfostenpaar
    const zm = (zb + zf) / 2;
    for (const sx of [-1, 1]) {
      for (const z of [zb, zf]) {
        k.boxB(W, 0.09, 1.62, 0.09, sx * 0.78, 0, z, { color: WOOD.dark });
        k.boxB(W, 0.13, 0.05, 0.22, sx * 0.78, 0, z, { color: shade(WOOD.dark, 0.85) });
        put(k, turnedGeo([[0.02, 0], [0.036, 0.02], [0.04, 0.045], [0.02, 0.075], [0, 0.08]], 10, WOOD.dark), W, sx * 0.78, 1.65, z);
      }
      k.boxB(W, 0.07, 0.09, zf - zb + 0.09, sx * 0.78, 1.56, zm, { color: WOOD.mid });
      k.boxB(W, 0.06, 0.08, zf - zb, sx * 0.78, 0.36, zm, { color: WOOD.mid });
      // Keile der Zapfen
      for (const z of [zb - 0.07, zf + 0.07]) k.box(W, 0.03, 0.09, 0.025, sx * 0.78, 0.4, z, { color: WOOD.light });
    }
    for (const z of [zb, zf]) k.boxB(W, 1.65, 0.08, 0.07, 0, 1.6, z, { color: WOOD.mid });
    // Kettbaum (hinten, mit Garn) und Warenbaum (vorn, mit fertigem Tuch), beide mit Sperrrad
    const beam: [number, number][] = [[0, -0.76], [0.05, -0.76], [0.05, -0.68], [0.1, -0.67], [0.1, -0.65], [0.1, -0.65], [0.045, -0.64], [0.045, 0.64], [0.1, 0.65], [0.1, 0.65], [0.1, 0.67], [0.05, 0.68], [0.05, 0.76], [0, 0.76]];
    put(k, turnedGeo(beam, 14, WOOD.light), W, 0, 0.86, zb + 0.02, { rz: Math.PI / 2 });
    put(k, turnedGeo(beam, 14, WOOD.light), W, 0, 0.8, zf - 0.02, { rz: Math.PI / 2 });
    put(k, turnedGeo([[0.05, -0.64], [0.082, -0.63], [0.086, 0], [0.082, 0.63], [0.05, 0.64]], 18, '#e9e0cb', 9, 0.3), F, 0, 0.86, zb + 0.02, { rz: Math.PI / 2 });
    put(k, turnedGeo([[0.05, -0.63], [0.088, -0.62], [0.09, 0], [0.088, 0.62], [0.05, 0.63]], 18, '#5f7045', 2), F, 0, 0.8, zf - 0.02, { rz: Math.PI / 2 });
    // Kette (ungewebt) als einzelne Fäden, Tuch (moosgrün mit goldenem Streifen)
    for (let i = 0; i < 42; i++) k.boxB(e.VC, 0.007, 0.004, 0.66, -0.615 + i * 0.03, 0.9 + (i % 2) * 0.012, zb + 0.35, { color: i % 4 ? '#e9e0cb' : '#cfc2a0', sharp: true });
    k.box(F, 1.26, 0.012, 0.42, 0, 0.9, 0.01, { color: '#5f7045' });
    for (const [z, c, w] of [[-0.06, '#c8a24a', 0.045], [-0.12, '#7c3a30', 0.02], [0.0, '#7c3a30', 0.02], [0.1, '#c8a24a', 0.012]] as const) k.box(F, 1.262, 0.014, w, 0, 0.9, z, { color: c });
    // Schäfte: zwei Rahmen mit Litzen, an Schnüren über Rollen vom oberen Holm
    for (const [z, y] of [[-0.44, 0.72], [-0.36, 0.78]] as const) {
      for (const dy of [0, 0.34]) k.boxB(W, 1.34, 0.026, 0.02, 0, y + dy, z, { color: WOOD.light });
      for (let i = 0; i < 27; i++) k.box(e.VC, 0.0035, 0.31, 0.0035, -0.6 + i * 0.046, y + 0.185, z, { color: '#d8cfb8', sharp: true });
      for (const sx of [-1, 1]) k.rod(e.VC, sx * 0.5, y + 0.37, z, sx * 0.5, 1.6, -0.4, 0.004, { color: '#cfc4aa', seg: 5 });
    }
    for (const sx of [-1, 1]) k.cyl(W, 0.045, 0.03, sx * 0.5, 1.6, -0.4, { rz: Math.PI / 2, seg: 14, color: WOOD.mid });
    k.rod(W, -0.78, 1.6, -0.4, 0.78, 1.6, -0.4, 0.02, { seg: 8, color: WOOD.dark });
    // Lade mit Riet, hängt an zwei Armen
    k.boxB(W, 1.4, 0.07, 0.05, 0, 0.84, -0.16, { color: WOOD.mid });
    k.geo(ladderSlat(1.4, 0.07), W, 0, 1.045, -0.15, 1, 1, 1.4, { color: WOOD.mid });
    for (let i = 0; i < 40; i++) k.box(e.VC, 0.004, 0.13, 0.008, -0.61 + i * 0.0313, 0.965, -0.16, { color: '#b8a888', sharp: true });
    for (const sx of [-1, 1]) k.rod(W, sx * 0.7, 0.86, -0.16, sx * 0.7, 1.64, -0.24, 0.036, { d: 0.022, color: WOOD.dark });
    // Tritte mit Schnüren, Sitzbank, Schiffchen, Garnkorb
    for (const x of [-0.16, 0.16]) {
      k.box(W, 0.11, 0.03, 0.85, x, 0.1, -0.2, { color: WOOD.mid, rx: 0.1 });
      k.rod(e.VC, x, 0.13, -0.38, x, 0.74, -0.4, 0.004, { color: '#cfc4aa', seg: 5 });
    }
    k.geo(seatBoard(1.1, 0.3, 0.045), W, 0, 0.52, 0.72, 1, 1, 1, { color: WOOD.mid });
    for (const sx of [-1, 1]) k.geo(benchCheek(), W, sx * 0.46, 0, 0.72, 1, 1.18, 0.95, { color: WOOD.dark });
    put(k, tubeGeo([[-0.14, 0, 0], [-0.08, 0.004, 0], [0, 0.006, 0], [0.08, 0.004, 0], [0.14, 0, 0]], [0.003, 0.018, 0.022, 0.018, 0.003], 8, WOOD.light), W, 0.3, 0.925, 0.06, { ry: 0.4 });
    put(k, wickerGeo(0.13, 0.18, 0.16), e.b2.woodDS, 0.95, 0, 0.55);
    for (const [x, y, z, c] of [[0.9, 0.13, 0.52, '#8a3a34'], [1.0, 0.14, 0.52, '#5f7045'], [0.95, 0.14, 0.61, '#c8a24a'], [0.96, 0.2, 0.54, '#e9e0cb']] as const) put(k, yarnBall(c), e.VC, x, y, z, { rx: x * 7, ry: z * 9 });
  },

  desk(f, e) {
    const { k } = f;
    const W = e.W;
    const L = 1.6;
    const D = 0.8;
    const H = 0.8;
    const c = '#6a4428';
    k.boxB(W, L + 0.08, 0.04, D + 0.06, 0, H - 0.04, 0, { color: shade(c, 1.18) });
    k.boxB(W, L + 0.02, 0.025, D, 0, H - 0.065, 0, { color: shade(c, 0.85) });
    k.boxB(e.b2.fabricVC, L - 0.3, 0.003, D - 0.25, 0, H - 0.001, -0.02, { color: '#2f4a32' });
    for (const [x, z, w, d] of [[0, (D - 0.25) / 2 - 0.02, L - 0.28, 0.012], [0, -(D - 0.25) / 2 - 0.02, L - 0.28, 0.012], [(L - 0.3) / 2, -0.02, 0.012, D - 0.25], [-(L - 0.3) / 2, -0.02, 0.012, D - 0.25]] as const) k.boxB(e.b2.gold, w, 0.004, d, x, H - 0.001, z, {});
    for (const sx of [-1, 1]) {
      const x = sx * (L / 2 - 0.21);
      k.boxB(W, 0.42, H - 0.12, D - 0.04, x, 0.06, 0, { color: c });
      k.boxB(W, 0.45, 0.06, D, x, 0, 0, { color: shade(c, 0.75) });
      for (let i = 0; i < 3; i++) {
        k.boxB(W, 0.36, 0.195, 0.018, x, 0.09 + i * 0.215, -D / 2 + 0.012, { color: shade(c, 1.12) });
        k.boxB(W, 0.29, 0.13, 0.012, x, 0.122 + i * 0.215, -D / 2 + 0.002, { color: shade(c, 1.25) });
        ringPull(k.at(x, 0.2 + i * 0.215, -D / 2 - 0.006, Math.PI), e.b2, 0.02, 0, 0, 0, '#a8884a');
      }
    }
    // Vorderseite zum Besucher: Rahmenfelder
    for (let i = 0; i < 3; i++) panelDoor(k, W, L / 3 - 0.01, H - 0.14, -L / 3 + (i * L) / 3, 0.07, D / 2 - 0.02, shade(c, 1.05));
    // Tintenfass, Feder, Siegel, Bücher
    const top = H;
    inkwell(e, k, 0.3, top, 0.1);
    put(k, turnedGeo([[0, 0], [0.018, 0], [0.018, 0.01], [0.009, 0.02], [0.015, 0.045], [0.011, 0.065], [0, 0.07]], 12, '#c69a4c'), e.b2.metal, -0.15, top, 0.25);
    k.cylB(e.b2.gloss, 0.012, 0.08, -0.1, top + 0.006, 0.2, { rx: Math.PI / 2, ry: 0.4, seg: 10, color: '#8a2420' });
    let y = top;
    for (let i = 0; i < 3; i++) {
      const t = 0.042 + i * 0.006;
      put(k.at(-0.6, y, -0.15, (i - 1) * 0.16, 1, 0, Math.PI / 2), bookGeo(t, 0.26 - i * 0.015, 0.19, pick(f.rnd, ['#5e2a22', '#2c3a52', '#3c4730']), '#b89a50', i), e.VC, t / 2, -0.13, 0);
      y += t + 0.001;
    }
    // Sanduhr im Holzgestell
    for (const yy of [0, 0.165]) put(k, turnedGeo([[0, 0], [0.05, 0], [0.054, 0.007], [0.05, 0.015], [0, 0.015]], 14, WOOD.dark), W, 0.6, top + yy, -0.2);
    put(k, turnedGeo([[0, 0.015], [0.036, 0.016], [0.04, 0.045], [0.024, 0.07], [0.006, 0.09], [0.024, 0.11], [0.04, 0.135], [0.036, 0.164], [0, 0.165]], 14, '#d8cfae'), e.b2.gloss, 0.6, top, -0.2);
    for (let i = 0; i < 3; i++) k.rod(W, 0.6 + Math.cos(i * 2.09) * 0.046, top + 0.01, -0.2 + Math.sin(i * 2.09) * 0.046, 0.6 + Math.cos(i * 2.09) * 0.046, top + 0.17, -0.2 + Math.sin(i * 2.09) * 0.046, 0.004, { seg: 6, color: WOOD.dark });
    col(e, f, 0, 0, L / 2 + 0.04, D / 2, H);
    surf(e, f, 0, 0, L / 2, D / 2, H);
  },

  papers(f, e) {
    const { k, rnd } = f;
    for (let i = 0; i < 6; i++) k.geo(curledSheet(), e.b2.paper, 0, i * 0.0035, 0, 1, 1, 1, { uv: 'keep', ry: (rnd() - 0.5) * 0.18 });
    k.geo(curledSheet(), e.b2.paper, 0.24, 0, 0.06, 1, 1, 1, { uv: 'keep', ry: 0.5 });
    k.geo(curledSheet(), e.b2.paper, -0.2, 0, 0.1, 1, 1, 1, { uv: 'keep', ry: -0.3 });
    scrollAt(e, k, -0.05, 0.0, -0.2, 0.26, 0.2);
    put(k, quillGeo(), e.VC, 0.1, 0.022, 0.03, { rz: -1.05, ry: 2.4 });
  },

  lectern(f, e) {
    const { k } = f;
    const W = e.W;
    const c = '#6a4428';
    // Kreuzfuß mit geschwungenen Armen, gedrehte Säule
    for (let i = 0; i < 4; i++) put(k.at(0, 0, 0, (i * Math.PI) / 2), tubeGeo([[0.03, 0.16, 0], [0.12, 0.14, 0], [0.2, 0.05, 0], [0.27, 0.03, 0]], [0.04, 0.034, 0.028, 0.034], 8, WOOD.dark), W, 0, 0, 0);
    put(k, turnedGeo([[0.05, 0.06], [0.075, 0.1], [0.08, 0.17], [0.05, 0.22], [0.045, 0.26], [0.068, 0.42], [0.06, 0.54], [0.04, 0.66], [0.056, 0.7], [0.04, 0.74], [0.046, 0.86], [0.1, 0.95], [0.1, 0.96]], 16, c), W, 0, 0, 0);
    const top = k.at(0, 0.98, 0, 0, 1, 0.32);
    top.boxB(W, 0.62, 0.03, 0.46, 0, -0.03, 0, { color: '#7a5034' });
    top.boxB(W, 0.56, 0.02, 0.4, 0, -0.05, 0, { color: shade('#7a5034', 0.75) });
    top.boxB(W, 0.62, 0.045, 0.028, 0, -0.01, 0.228, { color: WOOD.dark });
    ccol(e, f, 0, 0, 0.3, 1.1);
  },

  map_wall(f, e) {
    const { k } = f;
    k.box(e.W, 1.7, 1.2, 0.03, 0, 0, 0.018, { color: '#4a3020', sharp: true });
    for (const s of [-1, 1]) {
      k.box(e.W, 1.86, 0.09, 0.055, 0, s * 0.615, 0.03, { color: '#5e3f28' });
      k.box(e.W, 0.09, 1.16, 0.055, s * 0.885, 0, 0.03, { color: '#5e3f28' });
      k.box(e.b2.gold, 1.68, 0.012, 0.012, 0, s * 0.568, 0.05, {});
      k.box(e.b2.gold, 0.012, 1.13, 0.012, s * 0.836, 0, 0.05, {});
    }
    k.box(e.b2.map, 1.65, 1.12, 0.01, 0, 0, 0.04, { uv: 'keep' });
    for (const [x, y] of [[-0.78, 0.51], [0.78, 0.51], [-0.78, -0.51], [0.78, -0.51]]) k.sphere(e.b2.brass, 0.014, 0.014, 0.01, x, y, 0.048);
    // Stecknadeln mit Fähnchen und Faden dazwischen
    const pins = [[0.0, -0.05, '#a82a2a'], [0.55, 0.42, '#2f5a9c'], [-0.4, -0.28, '#c8a040']] as [number, number, string][];
    for (const [x, y, c] of pins) {
      k.rod(e.b2.metal, x, y, 0.045, x + 0.008, y + 0.012, 0.085, 0.0022, { seg: 5, color: '#9a9ca0' });
      k.sphere(e.b2.gloss, 0.012, 0.012, 0.012, x + 0.009, y + 0.013, 0.09, { color: c });
    }
    for (let i = 0; i < 2; i++) k.rod(e.VC, pins[i][0] + 0.006, pins[i][1] + 0.01, 0.072, pins[(i + 1) % 3][0] + 0.006, pins[(i + 1) % 3][1] + 0.01, 0.072, 0.0018, { seg: 4, color: '#8a2420' });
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
      k.boxB(W, width - 0.08, 0.042, run + 0.045, 0, rise * (i + 1) - 0.042, z + run / 2 - 0.012, { color: shade(WOOD.oak, 0.9 + ((i * 3) % 4) * 0.05) });
      k.boxB(W, width - 0.1, 0.014, 0.012, 0, rise * (i + 1) - 0.058, z - 0.016, { color: shade(WOOD.oak, 0.75) });
      k.boxB(W, width - 0.1, rise - 0.03, 0.02, 0, rise * i, z, { color: shade(WOOD.mid, 0.92 + (i % 2) * 0.08) });
      // begehbare Stufe (Füße stehen auf der Trittfläche)
      walk(e, f, 0, z + run / 2, width / 2 - 0.02, run / 2, rise * (i + 1), { tag: 'stairs', group });
    }
    for (const sx of [-1, 1]) k.rod(W, sx * (width / 2 - 0.02), 0, z0, sx * (width / 2 - 0.02), H, z0 + len, 0.06, { d: 0.26, color: WOOD.dark });
    // Geländer (+X Seite): gedrechselte Stäbe auf der Wange, Handlauf, Antrittspfosten mit Knauf
    const rx = width / 2 + 0.02;
    const bal = turnedGeo([[0.017, 0], [0.017, 0.12], [0.024, 0.14], [0.014, 0.18], [0.025, 0.32], [0.022, 0.42], [0.013, 0.55], [0.022, 0.6], [0.014, 0.63], [0.018, 0.88]], 10, WOOD.dark);
    for (let i = 0; i < n; i++) put(k, bal, W, rx, rise * (i + 1) - 0.02, z0 + i * run + run / 2);
    k.rod(W, rx, 0.9 + rise * 0.55, z0 + 0.02, rx, H + 0.9, z0 + len, 0.075, { d: 0.05, color: WOOD.mid });
    k.rod(W, rx, 0.93 + rise * 0.55, z0 + 0.02, rx, H + 0.93, z0 + len, 0.05, { d: 0.03, color: shade(WOOD.mid, 1.1) });
    k.boxB(W, 0.12, 1.02, 0.12, rx, 0, z0, { color: WOOD.dark });
    k.boxB(W, 0.155, 0.14, 0.155, rx, 0, z0, { color: shade(WOOD.dark, 0.85) });
    k.boxB(W, 0.16, 0.035, 0.16, rx, 1.02, z0, { color: WOOD.mid });
    put(k, turnedGeo([[0.03, 0], [0.045, 0.01], [0.03, 0.025], [0.05, 0.06], [0.044, 0.095], [0.02, 0.12], [0, 0.125]], 14, WOOD.mid), W, rx, 1.055, z0);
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
    for (const y of [0.35, h - 0.4]) strapHinge(k, e.b2, w * 0.82, -w / 2 + 0.03, y, 0.044, 1);
    ringPull(k, e.b2, 0.055, w / 2 - 0.16, 1.08, 0.04);
    k.boxB(e.b2.metal, 0.07, 0.11, 0.01, w / 2 - 0.16, 0.86, 0.038, { color: '#34332f' });
    k.boxB(e.b2.rockVC, w + 0.3, 0.04, 0.3, 0, 0, 0.12, { color: '#857f74', uvScale: 1.2 });
  },

  lantern_hanging(f, e) {
    const { k } = f;
    const M = e.b2.metal;
    const top = e.spring - f.y;
    const c = '#33312f';
    // Kette bis zur Decke, Haken
    const links = Math.min(40, Math.max(2, Math.floor((top - 0.36) / 0.045)));
    for (let i = 0; i < links; i++) k.withDetail('detail').part(GEO.torus(0.2, 4, 8), M, 0, 0.375 + ((i + 0.5) * (top - 0.375)) / links, 0, 0.013, ((top - 0.375) / links) * 0.66, 0.013, { ry: (i % 2) * 1.571, color: c });
    k.part(GEO.torus(0.16, 6, 14), M, 0, 0.34, 0, 0.034, 0.034, 0.034, { color: c });
    // geschweiftes Dach, Boden, vier Stäbe mit Sprossen
    put(k, turnedGeo([[0.125, 0.18], [0.13, 0.19], [0.13, 0.198], [0.09, 0.22], [0.05, 0.25], [0.034, 0.285], [0.026, 0.3], [0.02, 0.32], [0, 0.325]], 8, c, 2, 0.3), M, 0, 0, 0, { ry: Math.PI / 8 });
    put(k, turnedGeo([[0, -0.12], [0.02, -0.115], [0.05, -0.1], [0.115, -0.085], [0.12, -0.07], [0.12, -0.06], [0, -0.06]], 8, c, 2, 0.3), M, 0, 0, 0, { ry: Math.PI / 8 });
    k.cylB(e.b2.lanternLit, 0.092, 0.24, 0, -0.06, 0, { seg: 8, ry: Math.PI / 8, open: true });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      k.rod(M, Math.sin(a) * 0.1, -0.065, Math.cos(a) * 0.1, Math.sin(a) * 0.1, 0.19, Math.cos(a) * 0.1, i % 2 ? 0.0035 : 0.006, { seg: 5, color: c });
    }
    k.part(GEO.torus(0.05, 5, 16), M, 0, 0.06, 0, 0.099, 0.099, 0.099, { rx: Math.PI / 2, color: c });
    put(k, candleGeo(0.02, 0.06, 1), e.VC, 0, -0.06, 0);
    flame(e, k, 0, 0.005, 0, 0.05, '#ffb050', 0.6);
  },

  antlers(f, e) {
    const { k } = f;
    const bone = '#cbbb98';
    // geschnitztes Schild
    k.geo(trophyShield(), e.W, 0, -0.02, 0.018, 1, 1, 1, { color: '#6a4428' });
    k.geo(trophyShield(), e.W, 0, -0.02, 0.034, 0.84, 0.84, 0.8, { color: '#84583a' });
    put(k, turnedGeo([[0, -0.12], [0.035, -0.11], [0.05, -0.06], [0.072, 0.02], [0.066, 0.07], [0.03, 0.095], [0, 0.1]], 14, bone), e.VC, 0, 0, 0.07);
    for (const sx of [-1, 1]) {
      put(k, tubeGeo([[sx * 0.05, 0.06, 0.09], [sx * 0.14, 0.13, 0.15], [sx * 0.27, 0.2, 0.19], [sx * 0.39, 0.38, 0.2], [sx * 0.43, 0.62, 0.15], [sx * 0.36, 0.84, 0.09]], [0.03, 0.026, 0.024, 0.02, 0.016, 0.005], 8, bone), e.VC, 0, 0, 0);
      k.part(GEO.torus(0.35, 5, 12), e.VC, sx * 0.055, 0.065, 0.095, 0.027, 0.027, 0.027, { ry: sx * 0.9, rx: 0.6, color: shade(bone, 0.85) });
      for (const [x, y, z, dx, dy, dz, l] of [[0.1, 0.1, 0.13, 0.02, 0.1, 0.14, 1], [0.24, 0.18, 0.18, -0.02, 0.13, 0.12, 1], [0.38, 0.36, 0.2, -0.12, 0.16, 0.08, 1], [0.43, 0.58, 0.16, 0.1, 0.14, 0.05, 0.9]]) {
        put(k, tubeGeo([[sx * x, y, z], [sx * (x + dx * 0.6), y + dy * 0.45 * l, z + dz * 0.8], [sx * (x + dx), y + dy * l, z + dz]], [0.018, 0.013, 0.004], 7, bone), e.VC, 0, 0, 0);
      }
    }
  },

  mug_set(f, e) {
    const { k, rnd } = f;
    mugAt(e, k, -0.15, 0, 0.05, rnd() * 6);
    mugAt(e, k, 0.12, 0, -0.08, rnd() * 6, true);
    mugAt(e, k, 0.2, 0, 0.15, rnd() * 6);
    put(k, pot('pitcher', '#a8623a', '#d8c8a4'), e.b2.gloss, -0.05, 0, -0.2, { ry: rnd() * 6 }, 1.1);
  },

  plates(f, e) {
    const { k, rnd } = f;
    for (const [x, z] of [[-0.2, 0.05], [0.2, -0.05]]) put(k, pot('plate', '#d8cfba', '#7a4a34'), e.b2.gloss, x, 0, z);
    // Brot, Käse, Wurst, Apfel
    put(k, foodGeo('loaf'), e.VC, -0.21, 0.01, 0.04, { ry: 0.5 }, 0.62);
    put(k, foodGeo('cheese'), e.VC, -0.17, 0.012, 0.06, { ry: 2.0 }, 0.62);
    k.at(0.2, 0.034, -0.12, 0.4).geo(foodGeo('sausage'), e.b2.gloss, 0, 0, 0, 0.8, 0.8, 0.8, { rx: Math.PI / 2, keepColors: true });
    put(k, foodGeo('sausage', 1), e.b2.gloss, 0.235, 0.034, -0.125, { rx: Math.PI / 2, ry: 0.1 }, 0.8);
    put(k, foodGeo('apple', 0), e.b2.gloss, 0.33, 0.0, 0.08, {});
    knifeAt(e, k, 0.05, 0.002, 0.16, Math.PI / 2 + 0.3);
    put(k, pot('bowl', '#8a5f3c', '#6a4628'), e.VC, 0.02, 0, 0.2, {});
    stewSurface(e, k.at(0.02, 0.058, 0.2), 0.088, 0, rnd);
  },

  scales(f, e) {
    const { k } = f;
    const B = e.b2.metal;
    const c = '#c0924a';
    k.boxB(e.W, 0.34, 0.035, 0.18, 0, 0, 0, { color: WOOD.dark });
    put(k, turnedGeo([[0.05, 0.035], [0.052, 0.045], [0.02, 0.06], [0.014, 0.09], [0.022, 0.12], [0.011, 0.15], [0.01, 0.4], [0.02, 0.42], [0.02, 0.44], [0.008, 0.46], [0.014, 0.485], [0, 0.505]], 14, c), B, 0, 0, 0);
    put(k, tubeGeo([[-0.23, 0.465, 0], [-0.2, 0.445, 0], [-0.08, 0.455, 0], [0, 0.45, 0], [0.08, 0.455, 0], [0.2, 0.445, 0], [0.23, 0.465, 0]], [0.004, 0.006, 0.007, 0.01, 0.007, 0.006, 0.004], 7, c), B, 0, 0, 0);
    for (const sx of [-1, 1]) {
      const y0 = sx > 0 ? 0.17 : 0.2;
      for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + 0.5; k.rod(B, sx * 0.22, 0.45, 0, sx * 0.22 + Math.cos(a) * 0.082, y0 + 0.028, Math.sin(a) * 0.082, 0.0022, { seg: 4, color: c }); }
      put(k, turnedGeo([[0, 0], [0.045, 0.003], [0.08, 0.02], [0.092, 0.03], [0.088, 0.031], [0.045, 0.009], [0, 0.006]], 18, c), B, sx * 0.22, y0, 0);
    }
    for (let i = 0; i < 3; i++) put(k, turnedGeo([[0, 0], [1, 0], [1, 0], [0.92, 1.4], [0.92, 1.4], [0.35, 1.5], [0.35, 1.8], [0.5, 2], [0, 2.1]], 12, c, 1), B, -0.1 + i * 0.06, 0.035, 0.05, {}, 0.013 + i * 0.004);
    k.geo(rockGeo(160, 1, 0.3), e.VC, 0.22, 0.188, 0, 0.04, 0.024, 0.04, { color: '#b89c68' });
  },

  hanging_goods(f, e) {
    const { k, rnd } = f;
    const top = e.spring - f.y;
    k.cyl(e.W, 0.026, 1.8, 0, 0, 0, { rz: Math.PI / 2, seg: 10, color: WOOD.mid });
    for (const sx of [-1, 1]) {
      k.rod(e.VC, sx * 0.8, 0, 0, sx * 0.78, top, 0, 0.007, { seg: 5, color: '#b8a070' });
      k.part(GEO.torus(0.22, 5, 12), e.VC, sx * 0.8, 0, 0, 0.032, 0.032, 0.032, { ry: Math.PI / 2, color: '#b8a070' });
    }
    let x = -0.8;
    let i = 0;
    while (x < 0.8) {
      const t = i++ % 5;
      if (t === 0) {
        for (let j = 0; j < 4; j++) put(k, foodGeo('sausage', j % 2, j % 3 ? '#7c3222' : '#94462c'), e.b2.gloss, x + j * 0.05, -0.03 - (j % 2) * 0.02, 0, { rz: (j - 1.5) * 0.06, ry: j * 1.7 });
        x += 0.24;
      } else if (t === 1 || t === 4) {
        // Zopf aus Knoblauch bzw. Zwiebeln
        put(k, tubeGeo([[x + 0.02, 0.02, 0], [x + 0.015, -0.2, 0], [x + 0.025, -0.42, 0.005]], [0.01, 0.014, 0.004], 6, '#b09a5e'), e.VC, 0, 0, 0);
        for (let j = 0; j < 9; j++) put(k, foodGeo(t === 1 ? 'garlic' : 'onion'), e.VC, x + 0.02, -0.03 - j * 0.04, 0, { rz: (j % 2 ? 1 : -1) * 0.65, ry: (j % 3) * 1.1 }, t === 1 ? 0.85 : 1);
        x += 0.16;
      } else if (t === 2) {
        put(k, foodGeo('ham'), e.VC, x, 0, 0, { ry: rnd() * 6 });
        x += 0.28;
      } else {
        k.part(GEO.torus(0.2, 5, 10), e.b2.metal, x, -0.03, 0, 0.02, 0.03, 0.02, { color: '#4a4744' });
        copperPot(e, k, x, -0.36, 0.05, true);
        x += 0.3;
      }
      x += 0.05 + rnd() * 0.04;
    }
  },

  bread_basket(f, e) {
    const { k } = f;
    put(k, wickerGeo(0.13, 0.2, 0.1, '#b8915a'), e.b2.woodDS, 0, 0, 0);
    put(k, pillowGeo(0.36, 0.05, 0.33, '#dcd2be'), e.b2.fabricVC, 0, 0.055, 0, { ry: 0.6 });
    put(k, foodGeo('loaf'), e.VC, -0.03, 0.06, -0.01, { ry: 0.4 }, 0.85);
    put(k, foodGeo('roll'), e.VC, 0.1, 0.06, 0.06, { rz: -0.2 });
    put(k, foodGeo('roll', 1), e.VC, 0.05, 0.06, -0.1, { rx: -0.2, ry: 0.6 });
    put(k, foodGeo('roll', 2), e.VC, -0.08, 0.06, 0.1, { rx: 0.2, ry: 0.3 });
  },

  stone_coffin(f, e) {
    const { k, rnd } = f;
    const S = e.b2.rockVC;
    const c = shade('#968f82', 0.9 + rnd() * 0.15);
    // Wanne mit Sockel, eingetieften Feldern und Eckpilastern
    k.boxB(S, 1.02, 0.1, 2.12, 0, 0, 0, { color: shade(c, 0.8), uvScale: 1.3 });
    k.boxB(S, 0.88, 0.46, 1.96, 0, 0.1, 0, { color: shade(c, 0.78), uvScale: 1.3 });
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 4; i++) k.boxB(S, 0.05, 0.44, 0.13, sx * 0.45, 0.1, -0.92 + i * 0.613, { color: shade(c, 0.98 + (i % 2) * 0.06), uvScale: 1.1 });
      for (let i = 0; i < 3; i++) k.geo(lancetRelief(), S, sx * 0.445, 0.14, -0.613 + i * 0.613, 1, 1, 1, { ry: (sx * Math.PI) / 2, color: shade(c, 0.95) });
      for (const sz of [-1, 1]) k.boxB(S, 0.13, 0.44, 0.05, sx * 0.38, 0.1, sz * 0.985, { color: c, uvScale: 1.1 });
    }
    k.boxB(S, 0.98, 0.05, 2.08, 0, 0.55, 0, { color: shade(c, 0.95), uvScale: 1.3 });
    // Deckel leicht verschoben, mit liegender Ritterfigur im Flachrelief
    const lid = k.at(0, 0.6, 0, rnd() * 0.05 - 0.025);
    lid.boxB(S, 1.0, 0.075, 2.1, 0, 0, 0.0, { color: shade(c, 1.05), uvScale: 1.3 });
    lid.boxB(S, 0.84, 0.055, 1.94, 0, 0.075, 0, { color: shade(c, 0.97), uvScale: 1.3 });
    effigy(lid.at(0, 0.125, 0), S, shade(c, 1.06));
    for (let i = 0; i < 4; i++) k.geo(rockGeo(170 + i, 1, 0.2), e.b2.leaf, (rnd() < 0.5 ? -1 : 1) * (0.34 + rnd() * 0.12), 0.675, (rnd() - 0.5) * 1.8, 0.09 + rnd() * 0.08, 0.018, 0.1 + rnd() * 0.08, { color: pick(rnd, ['#46583a', '#566640', '#3e5034']) });
    col(e, f, 0, 0, 0.51, 1.06, 0.78);
    surf(e, f, 0, 0, 0.4, 0.9, 0.76);
  },

  bones(f, e) {
    const { k, rnd } = f;
    const n = (f.f.variant ?? 0) % 2 ? 9 : 6;
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2;
      const d = rnd() * 0.45;
      const len = 0.2 + Math.floor(rnd() * 4) * 0.06;
      put(k, boneGeo(len, i % 3), e.VC, Math.cos(a) * d, 0, Math.sin(a) * d, { ry: rnd() * 6 });
    }
    put(k, skullGeo(), e.VC, 0.1, 0, -0.05, { ry: rnd() * 3 - 1.5, rx: -0.12 });
    // Rippenbogen
    for (let i = 0; i < 5; i++) {
      const s = 1 - Math.abs(i - 2) * 0.1;
      put(k, tubeGeo([[-0.12 * s, 0.01, 0], [-0.13 * s, 0.07, 0.01], [-0.06 * s, 0.135, 0.02], [0.02, 0.145, 0.02]], [0.005, 0.008, 0.008, 0.01], 6, '#cbbc98'), e.VC, -0.2, 0, 0.12 + i * 0.045);
      put(k, tubeGeo([[0.16 * s, 0.01, 0], [0.165 * s, 0.06, 0.01], [0.1 * s, 0.13, 0.02], [0.02, 0.145, 0.02]], [0.005, 0.008, 0.008, 0.01], 6, '#cbbc98'), e.VC, -0.2, 0, 0.12 + i * 0.045);
    }
    for (let i = 0; i < 6; i++) k.geo(rockGeo(320 + (i % 3), 0, 0.25), e.VC, -0.18, 0.15, 0.1 + i * 0.045, 0.016, 0.014, 0.017, { color: '#c4b48e' });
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
    if (v === 0) {
      put(k, pot('urn', '#76563f', '#b8924a'), e.b2.gloss, 0, 0, 0);
      put(k, turnedGeo([[0.145, 0], [0.15, 0.01], [0.12, 0.03], [0.05, 0.05], [0.02, 0.06], [0.026, 0.08], [0.018, 0.095], [0, 0.1]], 18, '#66493a'), e.b2.gloss, 0, 0.562, 0);
    } else {
      const kk = k.at(0, 0.18, 0, 0.8, 1, 0, Math.PI / 2 - 0.2);
      put(kk, pot('urn', '#857b6a', '#5a5248'), e.b2.gloss, 0, -0.28, 0);
      // verschüttete Asche und Scherben
      k.geo(rockGeo(8, 1, 0.2), e.VC, 0.35, 0, 0.1, 0.27, 0.03, 0.2, { color: '#625e57' });
      for (let i = 0; i < 6; i++) k.geo(shardGeo(i % 3), e.b2.gloss, -0.22 + i * 0.1, 0.012, 0.24 + (i % 2) * 0.06, 1, 1, 1, { ry: i * 1.3, rx: 0.2, color: i % 3 ? '#857b6a' : '#5a5248' });
    }
    ccol(e, f, 0, 0, 0.24, 0.6);
  },

  rubble(f, e) {
    const { k, rnd, s } = f;
    k.geo(rockGeo(9, 2, 0.14), e.b2.rockVC, 0, -0.03, 0, 1.0 * s, 0.15 * s, 0.9 * s, { color: '#5e5a51' });
    for (let i = 0; i < 26; i++) {
      const a = rnd() * Math.PI * 2;
      const d = Math.sqrt(rnd()) * 0.92 * s;
      const big = i < 12;
      const sz = (big ? 0.12 + rnd() * 0.22 : 0.035 + rnd() * 0.05) * s * (1.1 - (0.4 * d) / s);
      const y = 0.1 * s * (1 - (d / s) ** 2);
      const color = shade('#857f74', 0.8 + rnd() * 0.32);
      // behauene Quader mit abgeschlagenen Ecken neben Bruchsteinen
      if (big && i % 3 === 0) k.box(e.b2.rockVC, sz * 1.7, sz, sz * 1.1, Math.cos(a) * d, y + sz * 0.4, Math.sin(a) * d, { rx: rnd() * 0.5, ry: rnd() * 3, rz: rnd() * 0.5, color, uvScale: 1.1 });
      else k.geo(rockGeo(190 + (i % 7), big ? 1 : 0, 0.3), e.b2.rockVC, Math.cos(a) * d, y + sz * 0.42, Math.sin(a) * d, sz, sz * 0.78, sz * 0.9, { ry: rnd() * 6, color, uvScale: 1.1 });
    }
    ccol(e, f, 0, 0, 0.65 * s, 0.5 * s);
  },

  brazier(f, e) {
    const { k } = f;
    const M = e.b2.metal;
    const iron = '#33312f';
    const color = f.f.color ?? '#ff8a2a';
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      put(k, tubeGeo([[c * 0.31, 0.02, s * 0.31], [c * 0.27, 0.04, s * 0.27], [c * 0.17, 0.35, s * 0.17], [c * 0.2, 0.62, s * 0.2], [c * 0.32, 0.86, s * 0.32], [c * 0.37, 0.95, s * 0.37], [c * 0.35, 0.99, s * 0.35]], [0.024, 0.015, 0.014, 0.015, 0.014, 0.011, 0.007], 7, iron), M, 0, 0, 0);
    }
    k.part(GEO.torus(0.07, 6, 20), M, 0, 0.35, 0, 0.175, 0.175, 0.175, { rx: Math.PI / 2, color: iron });
    put(k, turnedGeo([[0, 0], [0.1, 0.005], [0.2, 0.05], [0.28, 0.13], [0.31, 0.19], [0.33, 0.2], [0.33, 0.22], [0.3, 0.22], [0.27, 0.14], [0.18, 0.09], [0, 0.07]], 22, iron), M, 0, 0.66, 0);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; k.withDetail('fine').sphere(M, 0.012, 0.012, 0.012, Math.cos(a) * 0.332, 0.87, Math.sin(a) * 0.332, { color: '#5a5650', w: 6, h: 4 }); }
    const glowCol = mix(color, '#ffffff', 0.25);
    k.geo(rockGeo(10, 1, 0.2), e.b2.ember(glowCol, 2.2), 0, 0.81, 0, 0.25, 0.05, 0.25, {});
    for (let i = 0; i < 14; i++) { const a = i * 2.4, q = 0.06 + (i / 14) * 0.17; k.geo(rockGeo(200 + (i % 7), 0, 0.3), i % 3 ? e.b2.soot : e.b2.ember(glowCol, 2.2), Math.cos(a) * q, 0.85 - q * 0.1, Math.sin(a) * q, 0.05, 0.04, 0.045, { ry: a }); }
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
  const kind = HERBS[Math.floor(rnd() * HERBS.length)];
  const l = Math.round(Math.min(0.4, Math.max(0.2, len)) * 20) / 20;
  put(k, herbGeo(kind, l, Math.floor(rnd() * 3)), e.b2.leaf, x, y, z, { ry: rnd() * 6, rx: (rnd() - 0.5) * 0.12 });
}

function barrel(e: FurnEnv, k: Kit, x: number, y: number, z: number, lid: boolean): void {
  k.geo(staveLatheGeo('barrel', lid ? BARREL_PROFILE : BARREL_OPEN, '#96683f'), e.W, x, y, z, 1, 1, 1, { keepColors: true });
  // Reifen liegen auf, mit eigener Dicke und Nietstoß
  for (const yy of [0.055, 0.2, 0.7, 0.845]) {
    const r = 0.25 + 0.05 * Math.sin((yy / 0.9) * Math.PI);
    const dr = 0.05 * Math.cos((yy / 0.9) * Math.PI) * (Math.PI / 0.9) * 0.036;
    put(k, turnedGeo([[r - 0.004, 0], [r + 0.008, 0], [r + 0.008, 0], [r + dr + 0.008, 0.036], [r + dr + 0.008, 0.036], [r + dr - 0.004, 0.036]], 18, '#45423e', 1, 0), e.b2.metal, x, y + yy, z);
    k.withDetail('fine').sphere(e.b2.metal, 0.007, 0.007, 0.005, x, y + yy + 0.018, z + r + 0.009, { color: '#6a665e', w: 6, h: 4 });
  }
  if (lid) {
    // Deckel aus Brettern auf dem Kimm; Oberkante = Ablagehöhe 0,93
    k.cylB(e.W, 0.256, 0.022, x, y + 0.9, z, { seg: 24, color: '#6f4b2c' });
    for (let i = 0; i < 5; i++) k.geo(discBoard(0.25, 5, i), e.W, x, y + 0.9265, z, 1, 1, 1, { color: shade('#8f6239', 0.9 + ((i * 2) % 3) * 0.09), uvScale: 2 });
  }
}

function crate(e: FurnEnv, k: Kit, x: number, y: number, z: number, s: number): void {
  const color = '#a78558';
  const slat = shade(color, 0.76);
  const kk = k.at(x, y, z);
  kk.boxB(e.W, s - 0.09, s - 0.07, s - 0.09, 0, 0.02, 0, { color: shade(color, 0.3), sharp: true });
  const n = 4, bw = (s - 0.02) / n;
  // Bretter mit Fugen an allen vier Seiten und obenauf
  for (let i = 0; i < n; i++) {
    const c = -((n - 1) / 2) * bw + i * bw;
    const tone = (j: number): string => shade(color, 0.86 + ((i * 5 + j * 3) % 4) * 0.08);
    for (const a of [-1, 1]) {
      kk.box(e.W, s - 0.05, bw - 0.01, 0.018, 0, s / 2 + c, a * (s / 2 - 0.036), { color: tone(a + 1) });
      kk.box(e.W, 0.018, bw - 0.01, s - 0.05, a * (s / 2 - 0.036), s / 2 + c, 0, { color: tone(a + 2) });
    }
    kk.box(e.W, s - 0.012, 0.02, bw - 0.008, 0, s - 0.012, c, { color: tone(1) });
  }
  const fk = kk.withDetail('fine');
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) kk.boxB(e.W, 0.06, s - 0.03, 0.022, (a * (s - 0.07)) / 2, 0.01, (b * (s - 0.03)) / 2, { color: slat });
    for (const y0 of [0.01, s - 0.09]) kk.boxB(e.W, s - 0.19, 0.06, 0.022, 0, y0, (a * (s - 0.03)) / 2, { color: slat });
    kk.rod(e.W, -s / 2 + 0.11, 0.09, (a * (s - 0.034)) / 2, s / 2 - 0.11, s - 0.11, (a * (s - 0.034)) / 2, 0.055, { d: 0.02, color: slat });
    for (const b of [-1, 1]) for (const y0 of [0.04, s - 0.06]) fk.sphere(e.b2.metal, 0.006, 0.006, 0.004, (a * (s - 0.07)) / 2, y0, (b * (s - 0.005)) / 2, { color: '#4a4844', w: 6, h: 4 });
  }
}

function buildBed(f: F, e: FurnEnv, width: number): void {
  const { k, rnd } = f;
  const L = 2.05;
  const W = e.W;
  const c = '#7a5034';
  const F = e.b2.fabricVC;
  const quilt = f.f.color ?? pick(rnd, ['#7c3a38', '#3c566e', '#5a663c', '#6c4860']);
  for (const sx of [-1, 1]) {
    k.boxB(W, 0.05, 0.22, L - 0.1, sx * (width / 2 - 0.03), 0.18, 0, { color: c });
    // Pfosten: Kantholz unten, gedrehter Knauf oben
    for (const [z, h] of [[-L / 2 + 0.045, 1.06], [L / 2 - 0.045, 0.71]] as const) {
      const x = sx * (width / 2 - 0.045);
      k.boxB(W, 0.088, h, 0.088, x, 0, z, { color: shade(c, 0.85) });
      k.cylB(W, 0.03, 0.03, x, h, z, { color: shade(c, 0.75), seg: 10, top: 0.8 });
      put(k, turnedGeo([[0.022, 0], [0.034, 0.012], [0.05, 0.045], [0.044, 0.08], [0.02, 0.1], [0, 0.102]], 12, shade(c, 0.9)), W, x, h + 0.024, z);
    }
  }
  // Kopfteil mit geschwungener Oberkante und Füllungen, Fußteil niedriger
  const inner = width - 0.18;
  const n = width > 1.3 ? 3 : 2;
  for (const [z, y0, h, s] of [[-L / 2 + 0.045, 0.35, 0.6, 1], [L / 2 - 0.045, 0.24, 0.42, -1]] as const) {
    for (let i = 0; i < n; i++) panelDoor(k.at(-inner / 2 + ((i + 0.5) * inner) / n, y0, z, s > 0 ? 0 : 0), W, inner / n, h, 0, 0, 0, c);
    k.boxB(W, inner, 0.05, 0.05, 0, y0 + h, z, { color: shade(c, 0.85) });
  }
  const arch = GEO.custom(`bedarch${width}`, () => {
    const sh = new THREE.Shape();
    const w2 = inner / 2;
    sh.moveTo(-w2, 0);
    sh.lineTo(w2, 0);
    sh.lineTo(w2, 0.03);
    sh.bezierCurveTo(w2 * 0.6, 0.03, w2 * 0.55, 0.16, 0, 0.16);
    sh.bezierCurveTo(-w2 * 0.55, 0.16, -w2 * 0.6, 0.03, -w2, 0.03);
    return new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 1, curveSegments: 7 });
  });
  k.geo(arch, W, 0, 1.0, -L / 2 + 0.03, 1, 1, 1, { color: shade(c, 0.95) });
  // Matratze mit gerundeten Kanten, Steppdecke, Kissen
  k.boxB(F, width - 0.11, 0.17, L - 0.14, 0, 0.375, 0, { color: '#dcd0b6' });
  const ql = Math.round(L * 0.64 * 100) / 100;
  put(k, quiltGeo(width - 0.02, ql, 0.24, quilt, shade(quilt, 1.35), '#e8dec8'), F, 0, 0.545, L / 2 - 0.1 - ql / 2);
  const pillows = width > 1.3 ? [-width / 4, width / 4] : [0];
  for (const px of pillows) put(k, pillowGeo(Math.min(0.62, width * 0.58), 0.17, 0.38, '#e9e2d2'), F, px, 0.625, -L / 2 + 0.3, { rx: 0.22, ry: (rnd() - 0.5) * 0.12 });
  // gefaltete Wolldecke am Fußende
  if (rnd() < 0.6) put(k, foldedGeo(0.5, 0.05, 0.36, [shade(quilt, 1.6)], 3), F, width / 2 - 0.32, 0.585, L / 2 - 0.34, { ry: 0.12 });
  e.ctx.colliders.push(boxCol(f.x, f.z, width / 2, L / 2, f.rot, f.y, f.y + 0.6, 'furniture'));
}

function buildFireplace(f: F, e: FurnEnv): void {
  const { k, s } = f;
  const stone = '#9c958a';
  const Wd = 2.0 * s;
  const D = 0.8;
  const H = e.spring;
  const r = f.rnd;
  const B = e.b2;
  const mouth = Wd - 0.84;
  // Herdplatte aus großen Steinplatten
  const slabs = Math.max(3, Math.round(Wd / 0.6));
  for (let i = 0; i < slabs; i++) k.boxB(B.rockVC, (Wd + 0.3) / slabs - 0.012, 0.15, 0.95, -(Wd + 0.3) / 2 + ((i + 0.5) * (Wd + 0.3)) / slabs, 0, 0.3, { color: shade(stone, 0.78 + r() * 0.2), uvScale: 1.2 });
  // Wangen aus einzelnen Steinen, Bogen aus Keilsteinen
  for (const sx of [-1, 1]) masonry(k, B, 0.42, 1.05, D, sx * (Wd / 2 - 0.21), 0.15, 0, r, { color: stone, course: 0.2, stone: 0.3 });
  voussoirs(k, B, mouth + 0.1, 0.24, 0.2, 0, 0.98, D / 2 - 0.09, 0.08, stone, r, s > 1.15 ? 11 : 9);
  masonry(k, B, Wd - 0.1, 0.16, D - 0.1, 0, 1.26, -0.04, r, { color: stone, course: 0.16, faces: 'lr' });
  k.boxB(B.soot, mouth + 0.2, 0.24, D - 0.24, 0, 1.06, -0.08, { sharp: true });
  // Feuerraum: rußige Rückwand mit Steinfugen
  masonry(k, B, mouth + 0.1, 1.0, 0.08, 0, 0.15, -D / 2 + 0.05, r, { color: '#3a322c', course: 0.18, stone: 0.28, faces: 'f', proud: 0.018 });
  k.boxB(B.soot, mouth, 0.02, D, 0, 0.15, 0, { sharp: true });
  for (const sx of [-1, 1]) k.boxB(B.soot, 0.012, 1.05, D - 0.16, sx * (mouth / 2 - 0.004), 0.15, 0.0, { sharp: true });
  // Kaminbalken auf Konsolen, darüber das Sims
  k.boxB(e.W, Wd + 0.14, 0.17, 0.26, 0, 1.25, D / 2 - 0.08, { color: '#5e4229' });
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) k.boxB(e.W, 0.13 - i * 0.012, 0.055, 0.24 - i * 0.055, sx * (Wd / 2 - 0.12), 1.195 - i * 0.055, D / 2 - 0.09 - i * 0.02, { color: '#553a24' });
  k.boxB(e.W, Wd + 0.32, 0.055, 0.42, 0, 1.435, D / 2 - 0.12, { color: '#6b4a2e' });
  k.boxB(e.W, Wd + 0.22, 0.03, 0.34, 0, 1.41, D / 2 - 0.12, { color: '#4a3220' });
  // Kaminbrust, nach oben schmaler
  masonry(k, B, Wd - 0.35, 0.62, 0.62, 0, 1.45, -0.09, r, { color: shade(stone, 0.96), course: 0.205, stone: 0.36 });
  masonry(k, B, Wd - 0.6, H - 2.07, 0.54, 0, 2.07, -0.13, r, { color: shade(stone, 0.9), course: 0.215, stone: 0.36 });
  k.boxB(B.rockVC, Wd - 0.3, 0.06, 0.66, 0, 2.05, -0.09, { color: shade(stone, 0.85), uvScale: 1.2 });
  // Feuerböcke mit Knauf, Scheite mit Rinde und Glutrissen
  for (const sx of [-1, 1]) {
    k.boxB(B.metal, 0.035, 0.26, 0.035, sx * 0.3, 0.17, 0.26, { color: '#2f2d2b' });
    k.sphere(B.metal, 0.03, 0.03, 0.03, sx * 0.3, 0.45, 0.26, { color: '#3a3734' });
    k.boxB(B.metal, 0.03, 0.035, 0.5, sx * 0.3, 0.215, 0.02, { color: '#2f2d2b' });
  }
  coalBed(k, B, Math.min(1.0, mouth - 0.1), 0.5, 0, 0.17, 0, r, 26, 210);
  for (let i = 0; i < 4; i++) {
    const [x, y, ry, z] = [[-0.1, 0.29, 0.3, 0.1], [0.12, 0.29, -0.25, -0.08], [0.02, 0.4, 0.08, 0.02], [0.2, 0.36, 1.0, 0.04]][i];
    k.cyl(e.W, 0.062 - i * 0.005, 0.72 - i * 0.07, x, y, z, { rz: Math.PI / 2, ry, seg: 9, color: ['#3a2a1e', '#2a201a', '#4a3424', '#332419'][i] });
  }
  useEmbers(e.ctx);
  addFire(e.ctx, k.point(0, 0.22, 0.02), 0.65 * Math.min(1.2, s), '#ff8a2a', 1.3, Math.round(f.x * 7 + f.z * 3));
  // Kesselhaken, falls kein Kochtopf davor
  const pot0 = e.def.furniture.some((o) => o.type === 'cooking_pot' && Math.hypot(o.pos[0] - f.x, o.pos[1] - f.z) < 1.3);
  if (!pot0) {
    k.rod(B.metal, -0.45, 0.4, -0.25, -0.45, 1.05, -0.25, 0.02, { seg: 6, color: '#2a2a2c' });
    k.rod(B.metal, -0.45, 0.98, -0.25, 0.05, 0.98, -0.05, 0.02, { seg: 6, color: '#2a2a2c' });
    put(k, tubeGeo([[0.05, 0.98, -0.05], [0.05, 0.9, -0.05], [0.062, 0.86, -0.05], [0.05, 0.835, -0.05]], 0.007, 6, '#2a2a2c'), B.metal, 0, 0, 0);
    put(k, turnedGeo([[0, 0], [0.09, 0], [0.135, 0.03], [0.155, 0.09], [0.14, 0.155], [0.085, 0.19], [0.085, 0.19], [0.09, 0.2], [0.05, 0.222], [0.014, 0.228], [0.014, 0.228], [0.02, 0.245], [0, 0.252]], 16, '#33312f'), B.metal, 0.05, 0.6, -0.05);
    put(k, tubeGeo([[0.14, 0.1, 0], [0.19, 0.14, 0], [0.215, 0.2, 0]], [0.026, 0.018, 0.013], 8, '#33312f'), B.metal, 0.05, 0.6, -0.05);
    put(k, tubeGeo([[-0.11, 0.17, 0], [-0.1, 0.24, 0], [0, 0.285, 0], [0.1, 0.24, 0], [0.11, 0.17, 0]], 0.008, 6, '#2a2a2c'), B.metal, 0.05, 0.6, -0.05);
    addSteam(e.ctx, k.point(0.05, 0.85, -0.05), 0.1, 0.6, 4);
  }
  // Kaminsims-Deko
  const top = 1.49;
  candleAt(e, k, -Wd / 2 + 0.25, top, D / 2 - 0.12, 0.16);
  candleAt(e, k, Wd / 2 - 0.25, top, D / 2 - 0.12, 0.12);
  put(k, pot('pitcher', pick(r, ['#a8623a', '#3c587e'])), B.gloss, -0.35, top, D / 2 - 0.15);
  for (let i = 0; i < 2; i++) put(k, pot('plate', '#d8cfba', i ? '#3c587e' : '#8a4a34'), B.gloss, 0.1 + i * 0.29, top + 0.13, D / 2 - 0.24, { rx: Math.PI / 2 - 0.22 });
  for (let i = 0; i < 3; i++) herbBundle(e, k, -0.6 + i * 0.5, 1.41, D / 2 + 0.075, r, 0.25);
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

/** Lichtbahn: Prisma von einem Rechteck (Breite w, Höhe h, in XY bei z=0, zentriert) entlang dir, Länge L; u läuft entlang der Bahn.
 * `under` = false: ohne untere und schräge Fläche – sie schnitten sichtbar durch Dinge vor dem Fenster (Sonnenscheibe des Altars). */
export function shaftGeo(w: number, h: number, dir: THREE.Vector3, L: number, under = true): THREE.BufferGeometry {
  const c = [
    new THREE.Vector3(-w / 2, -h / 2, 0),
    new THREE.Vector3(w / 2, -h / 2, 0),
    new THREE.Vector3(w / 2, h / 2, 0),
    new THREE.Vector3(-w / 2, h / 2, 0),
  ];
  const off = dir.clone().multiplyScalar(L);
  const pos: number[] = [];
  const uv: number[] = [];
  for (let i = under ? 0 : 1; i < 4; i++) {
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
  if (under) {
    pos.push(d0.x, d0.y, d0.z, d2.x, d2.y, d2.z, d2b.x, d2b.y, d2b.z, d0.x, d0.y, d0.z, d2b.x, d2b.y, d2b.z, d0b.x, d0b.y, d0b.z);
    uv.push(0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
