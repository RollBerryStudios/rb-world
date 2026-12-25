import * as THREE from 'three';
import { Field, skinShapeSteps, type Limb, type P3, type Shape, type SkinData } from '../animals/implicit';
import { SURF, type MeshBuilder, type RGB, type SkinW } from '../character/meshBuilder';
import { tuft, type TuftStyle } from './geom';
import type { DetailTier } from './detail';

/**
 * Geformte Monsterkörper (Version 3.1): Brücke zwischen dem Formverfahren der Tiere (animals/implicit.ts – weich
 * verschmolzene Glieder, eine durchgehende Oberfläche) und dem Netzbauer der Kreaturen (vier Materialgruppen,
 * Oberflächenkanal). Skelett und Bewegungen der Kreaturen bleiben unverändert.
 */

/** ein eigenständig geformtes Teil (Rumpf, Kopf, Kiefer): Kantenlänge `cell` und Übergang der Knochengewichte `soft` (m) */
export interface SculptPart {
  name: string;
  shape: Shape;
  cell: number;
  soft: number;
}

/** Rechenzeit je Bild (ms) für das Formen einer noch fehlenden Stufe */
export const SCULPT_MS = 5;

interface Job {
  parts: SculptPart[];
  done: Map<string, SkinData>;
  gen: Generator<void, SkinData, void> | null;
}
const jobs = new Map<string, Job>();

/**
 * Hüllen einer Art und Stufe weiterformen, höchstens `budgetMs` (mindestens ein Schritt); true, sobald alle fertig
 * sind. So entsteht die feine Stufe über mehrere Bilder verteilt statt in einem Ruckler.
 */
export function sculptStep(key: string, parts: () => SculptPart[], budgetMs: number): boolean {
  let j = jobs.get(key);
  if (!j) jobs.set(key, (j = { parts: parts(), done: new Map(), gen: null }));
  const t0 = performance.now();
  while (j.done.size < j.parts.length) {
    const p = j.parts[j.done.size];
    j.gen ??= skinShapeSteps(p.shape, p.cell, p.soft);
    const r = j.gen.next();
    if (r.done) {
      j.done.set(p.name, r.value);
      j.gen = null;
    }
    if (performance.now() - t0 >= budgetMs) return j.done.size === j.parts.length;
  }
  return true;
}

/** fertige Hüllen abholen (formt den Rest sofort); danach hält sie nur noch die gebaute Geometrie */
export function takeSculpt(key: string, parts: () => SculptPart[]): { skins: Map<string, SkinData>; parts: SculptPart[] } {
  while (!sculptStep(key, parts, Infinity));
  const j = jobs.get(key)!;
  jobs.delete(key);
  return { skins: j.done, parts: j.parts };
}

// ───────────────────────────── Glieder ─────────────────────────────

export type P4 = [number, number, number, number];

/** Gliedersammler: Punkte [x, y, z, Radius] in Körpereinheiten, skaliert mit `scale` in Meter */
export class LimbSet {
  readonly limbs: Limb[] = [];
  readonly cuts: NonNullable<Shape['cuts']> = [];
  /** `minR` (Körpereinheiten): Mindestradius, damit dünne Teile auf groben Gittern nicht abreißen */
  constructor(readonly scale = 1, readonly warp?: (p: P4) => P4, readonly minR = 0) {}

  private p(q: P4): { c: P3; r: number } {
    const w = this.warp ? this.warp(q) : q;
    const s = this.scale;
    return { c: [w[0] * s, w[1] * s, w[2] * s], r: Math.max(w[3], this.minR) * s };
  }

  /** Kette; je Abschnitt ein Knochen (der letzte gilt weiter). `k` = Weichheit in Körpereinheiten */
  chain(pts: P4[], bones: number | number[], mat: string, o: { sx?: number; k?: number } = {}): this {
    const n = Math.max(1, pts.length - 1);
    for (let i = 0; i < n; i++) {
      const a = this.p(pts[i]), b = this.p(pts[Math.min(i + 1, pts.length - 1)]);
      this.limbs.push({ a: a.c, b: b.c, ra: a.r, rb: b.r, bone: typeof bones === 'number' ? bones : bones[Math.min(i, bones.length - 1)], mat, sx: o.sx, k: o.k === undefined ? 0.05 * this.scale : o.k * this.scale });
    }
    return this;
  }

  /** beidseitig: Knochen links (+x) und rechts (−x) */
  pair(pts: P4[], left: number | number[], right: number | number[], mat: string, o: { sx?: number; k?: number } = {}): this {
    this.chain(pts, left, mat, o);
    return this.chain(pts.map(([x, y, z, r]) => [-x, y, z, r] as P4), right, mat, o);
  }

  cut(pts: P4[], o: { sx?: number; k?: number; both?: boolean } = {}): this {
    const add = (list: P4[]): void => {
      const n = Math.max(1, list.length - 1);
      for (let i = 0; i < n; i++) {
        const a = this.p(list[i]), b = this.p(list[Math.min(i + 1, list.length - 1)]);
        this.cuts.push({ a: a.c, b: b.c, ra: a.r, rb: b.r, sx: o.sx, k: (o.k ?? 0.012) * this.scale });
      }
    };
    add(pts);
    if (o.both) add(pts.map(([x, y, z, r]) => [-x, y, z, r] as P4));
    return this;
  }

  shape(extra: Partial<Shape> = {}): Shape {
    return { limbs: this.limbs, cuts: this.cuts, ...extra };
  }
}

// ───────────────────────────── Hülle → Netz ─────────────────────────────

/** Ecke der geformten Hülle für Farb- und Stofffunktionen (Meter) */
export interface SkinPoint {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  mats: Map<string, number>;
  /** Offenheit 0 … 1 (1, wenn nicht berechnet) */
  ao: number;
}

export interface SkinStyle {
  group: number;
  /** Oberflächenkanal (SURF) nach Stoff mit dem größten Anteil; Standard Fell */
  surface?: (mat: string) => number;
  color: (p: SkinPoint, out: RGB) => void;
  /** Texturkoordinaten; bei Fell: u = Strichrichtung (0 = längs z, 1 = längs y) */
  uv?: (p: SkinPoint) => [number, number];
  /** eigene Knochengewichte (lange, gleichmäßig gebogene Teile wie der Schwanz); null = aus der Form */
  skin?: (p: SkinPoint) => SkinW | null;
  /** Teil in eigenen Maßen geformt: Lage im Körper, `mirror` = an x gespiegelt (zweite Hand, zweiter Fuß) */
  place?: { o: { x: number; y: number; z: number }; mirror?: boolean; bone?: (b: number) => number };
}

const _pt: SkinPoint = { x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, mats: new Map(), ao: 1 };

export function mainMat(m: Map<string, number>): string {
  let best = '', w = -1;
  for (const [k, v] of m) if (v > w) (best = k), (w = v);
  return best;
}

function pointOf(d: SkinData, i: number): SkinPoint {
  _pt.x = d.pos[i * 3];
  _pt.y = d.pos[i * 3 + 1];
  _pt.z = d.pos[i * 3 + 2];
  _pt.nx = d.nor[i * 3];
  _pt.ny = d.nor[i * 3 + 1];
  _pt.nz = d.nor[i * 3 + 2];
  _pt.mats = d.mats[i];
  _pt.ao = d.ao ? d.ao[i] : 1;
  return _pt;
}

export function skinOf(d: SkinData, i: number): SkinW {
  const b = d.si, w = d.sw, q = i * 4;
  return { b0: b[q], b1: b[q + 1], w1: w[q + 1], b2: b[q + 2], w2: w[q + 2], b3: b[q + 3], w3: w[q + 3] };
}

export function addSkin(mb: MeshBuilder, d: SkinData, st: SkinStyle): void {
  const base = mb.vcount;
  const n = d.pos.length / 3;
  const c: RGB = [1, 1, 1];
  const keep = mb.surface;
  for (let i = 0; i < n; i++) {
    const p = pointOf(d, i);
    st.color(p, c);
    mb.surface = st.surface ? st.surface(mainMat(p.mats)) : SURF.fur;
    const uv = st.uv ? st.uv(p) : ([0, 0] as [number, number]);
    let sk = st.skin?.(p) ?? skinOf(d, i);
    const pl = st.place;
    if (!pl) {
      mb.vertex(p.x, p.y, p.z, p.nx, p.ny, p.nz, c, uv[0], uv[1], sk);
      continue;
    }
    if (pl.bone) sk = { ...sk, b0: pl.bone(sk.b0), b1: pl.bone(sk.b1), b2: pl.bone(sk.b2), b3: pl.bone(sk.b3) };
    const m = pl.mirror ? -1 : 1;
    mb.vertex(pl.o.x + m * p.x, pl.o.y + p.y, pl.o.z + p.z, m * p.nx, p.ny, p.nz, c, uv[0], uv[1], sk);
  }
  mb.surface = keep;
  const I = mb.idx[st.group];
  if (st.place?.mirror) for (let q = 0; q < d.idx.length; q += 3) I.push(base + d.idx[q], base + d.idx[q + 2], base + d.idx[q + 1]);
  else for (const q of d.idx) I.push(base + q);
}

// ───────────────────────────── Fell ─────────────────────────────

export interface FurSpec {
  /** Anzahl der Strähnen (gleichmäßig über die zugelassene Fläche) */
  count: number;
  /** Länge (m) an dieser Stelle; ≤ 0 = keine Strähne */
  len: (p: SkinPoint) => number;
  /** Breite je Länge */
  slim?: number;
  /** Wuchsrichtung (wird auf die Oberfläche gelegt) */
  flow: (p: SkinPoint, out: THREE.Vector3) => void;
  color: (p: SkinPoint, out: RGB) => void;
  /** Helligkeit an Wurzel und Spitze */
  shade?: [number, number];
  lift?: number;
  seed?: number;
  style?: Partial<TuftStyle>;
  skin?: (p: SkinPoint) => SkinW | null;
}

const _r = new THREE.Vector3();
const _n = new THREE.Vector3();
const _f = new THREE.Vector3();

/**
 * Fellsträhnen auf der geformten Hülle. Die Gitterecken liegen gleichmäßig dicht auf der Oberfläche; eine gemischte
 * Reihenfolge ergibt daher eine gleichmäßige Streuung ohne Klumpen. Normalen und Knochengewichte kommen vom
 * Untergrund – die Strähnen gehen ohne Kante ins Fell über.
 */
export function furOnSkin(mb: MeshBuilder, d: SkinData, f: FurSpec): void {
  const n = d.pos.length / 3;
  const ok: number[] = [];
  for (let i = 0; i < n; i++) if (f.len(pointOf(d, i)) > 0) ok.push(i);
  if (!ok.length) return;
  let h = (f.seed ?? 1) * 7919 + 13;
  const rnd = (): number => {
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) + 0x297a2d39;
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
    return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
  };
  const count = Math.min(f.count, ok.length);
  const [k0, k1] = f.shade ?? [0.92, 1.12];
  const c: RGB = [1, 1, 1];
  for (let q = 0; q < count; q++) {
    const i = ok[Math.min(ok.length - 1, Math.floor(((q + rnd()) / count) * ok.length))];
    const p = pointOf(d, i);
    const len = f.len(p) * (0.7 + 0.6 * rnd());
    _n.set(p.nx, p.ny, p.nz);
    f.flow(p, _f);
    _f.x += (rnd() - 0.5) * 0.5;
    _f.y += (rnd() - 0.5) * 0.3;
    _f.addScaledVector(_n, -_f.dot(_n));
    if (_f.lengthSq() < 1e-6) continue;
    _f.normalize();
    _r.set(p.x, p.y, p.z).addScaledVector(_n, -len * 0.05);
    f.color(p, c);
    const w = 0.94 + 0.12 * rnd();
    tuft(mb, _r, _f, _n, len, len * (f.slim ?? 0.26) * (0.8 + 0.4 * rnd()), {
      base: [c[0] * k0 * w, c[1] * k0 * w, c[2] * k0 * w],
      tip: [c[0] * k1 * w, c[1] * k1 * w, c[2] * k1 * w],
      skin: f.skin?.(p) ?? skinOf(d, i),
      lift: f.lift ?? 0.2,
      uv: [Math.min(1, Math.max(0, Math.abs(_f.y) * 1.8 - Math.abs(_f.z) * 0.6)), 0],
      ...f.style,
    });
  }
}

/** Kantenlänge je Stufe */
export const cellOf = (tier: DetailTier, far: number, mid: number, fine: number): number => (tier === 0 ? far : tier === 1 ? mid : fine);

/** Feld eines Teils (Augen, Warzen und Zähne auf die Oberfläche setzen) */
export function fieldOf(parts: SculptPart[], name: string): Field {
  return new Field(parts.find((p) => p.name === name)!.shape);
}
