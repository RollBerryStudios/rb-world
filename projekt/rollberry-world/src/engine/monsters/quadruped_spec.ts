import * as THREE from 'three';
import { rgb, type RGB } from '../character/meshBuilder';
import { CreatureRig, type BoneDef } from './rig';

/** Maße, Farben und Skelett der Vierbeiner (Wolf, Schreckenswolf, Worg, Riesenratte) in Körpereinheiten: 1 = Schulterhöhe H */

export const ROOT = 0, PELVIS = 1, SPINE = 2, CHEST = 3, NECK = 4, HEAD = 5, JAW = 6, EAR_L = 7, EAR_R = 8, EYES = 9, T1 = 10, T2 = 11, T3 = 12;
/** Beinketten [oben, Mitte, Fußwurzel, Pfote] */
export const LEGS = {
  FL: [13, 14, 15, 16],
  FR: [17, 18, 19, 20],
  HL: [21, 22, 23, 24],
  HR: [25, 26, 27, 28],
} as const;
export type LegId = keyof typeof LEGS;
export const LEG_IDS: LegId[] = ['FL', 'FR', 'HL', 'HR'];

type V = [number, number, number];
export type QuadKind = 'wolf' | 'dire_wolf' | 'worg' | 'rat';

export interface QuadSpec {
  key: QuadKind;
  /** Schulterhöhe (m) */
  H: number;
  /** Leibesfülle */
  girth: number;
  /** Kopfgröße; Schnauze: Länge und Breite; Kieferstärke; Hauer */
  head: number;
  muzzle: [number, number];
  jaw: number;
  fang: number;
  /** Buckel über den Schultern, Halskrause, Nackenkamm */
  hump: number;
  ruff: number;
  hackles: number;
  /** Fellänge */
  fur: number;
  ear: { w: number; h: number; torn: boolean };
  eye: { r: number; glow: RGB };
  bones: {
    pelvis: V; spine: V; chest: V; neck: V; head: V; jaw: V; ear: V; eyes: V;
    tail: [V, V, V]; tailEnd: V;
    fl: [V, V, V, V]; hl: [V, V, V, V];
  };
  nose: V;
  colors: { back: RGB; side: RGB; belly: RGB; muzzle: RGB; nose: RGB; claw: RGB; skin: RGB; mouth: RGB; tailTip: RGB; lip: RGB; mane: RGB };
  /** Zeichnung (0 … 1): Sattel, helle Wangenmaske, Brauenflecken, Strich am Vorderlauf, helle Krause, Stromung */
  marks: { saddle: number; mask: number; brow: number; legStripe: number; mane: number; brindle: number };
  rodent: boolean;
  /** Gangtempo-Faktor (Ratte trippelt) */
  cadence: number;
  /** Scheitelhöhe, halbe Rumpfbreite und Absenken beim Liegen (Körpereinheiten) */
  top: number;
  half: number;
  lieDrop: number;
}

/** Kopfpunkt der Hundeartigen: Kopfgröße um den Nacken, Schnauze eigens gestreckt/verbreitert */
export function canineHead(S: Pick<QuadSpec, 'head' | 'muzzle'>): (p: [number, number, number, number]) => [number, number, number, number] {
  const [ml, mw] = S.muzzle;
  return ([x, y, z, r]) => {
    const t = Math.min(1, Math.max(0, (z - 0.77) / 0.09));
    const w = 1 + (mw - 1) * t * t * (3 - 2 * t);
    const zz = z > 0.8 ? 0.8 + (z - 0.8) * ml : z;
    return [x * w * S.head, 1 + (y - 1) * S.head, 0.72 + (zz - 0.72) * S.head, r * w * S.head];
  };
}

type CanineOpts = Pick<QuadSpec, 'girth' | 'head' | 'muzzle' | 'jaw' | 'fang' | 'hump' | 'ruff' | 'hackles' | 'fur' | 'ear' | 'colors' | 'marks'>;

function canine(key: QuadKind, H: number, eye: RGB, o: CanineOpts): QuadSpec {
  const P = (x: number, y: number, z: number): V => [x, y, z];
  const warp = canineHead(o);
  const hp = (x: number, y: number, z: number): V => {
    const w = warp([x, y, z, 0]);
    return [w[0], w[1], w[2]];
  };
  const lx = 0.1 * (0.6 + 0.4 * o.girth);
  return {
    key,
    H,
    ...o,
    eye: { r: 0.0155 * o.head, glow: eye },
    bones: {
      pelvis: P(0, 0.8, -0.42), spine: P(0, 0.78, -0.08), chest: P(0, 0.75, 0.26), neck: P(0, 0.82, 0.5),
      head: hp(0, 0.98, 0.68), jaw: hp(0, 0.965, 0.745), ear: hp(0.058, 1.11, 0.685), eyes: hp(0, 1.045, 0.8),
      tail: [P(0, 0.82, -0.6), P(0, 0.82, -0.78), P(0, 0.82, -0.96)], tailEnd: P(0, 0.82, -1.16),
      // Beine in natürlicher Winkelung: der Unterschenkel ist länger als der Abstand Hüfte–Sprunggelenk braucht,
      // sonst streckt die Beinberechnung (rig.ik2) das Bein durch
      fl: [P(lx, 0.68, 0.335), P(lx, 0.44, 0.272), P(lx * 0.97, 0.13, 0.335), P(lx * 0.96, 0.05, 0.345)],
      hl: [P(lx, 0.74, -0.43), P(lx * 1.05, 0.49, -0.3), P(lx, 0.235, -0.535), P(lx, 0.05, -0.45)],
    },
    nose: hp(0, 1.0, 1.0),
    rodent: false,
    cadence: 1,
    top: hp(0, 1.14, 0.7)[1],
    half: 0.14 * o.girth,
    lieDrop: 0.6,
  };
}

function ratSpec(): QuadSpec {
  const P = (x: number, y: number, z: number): V => [x, y, z];
  return {
    key: 'rat',
    H: 0.35,
    girth: 1,
    head: 1,
    muzzle: [1, 1],
    jaw: 1,
    fang: 1,
    hump: 0,
    ruff: 0,
    hackles: 0.4,
    fur: 1,
    ear: { w: 0.19, h: 0.155, torn: true },
    eye: { r: 0.034, glow: [0.55, 0.06, 0.05] },
    bones: {
      pelvis: P(0, 0.6, -0.5), spine: P(0, 0.62, -0.15), chest: P(0, 0.6, 0.18), neck: P(0, 0.68, 0.38),
      head: P(0, 0.75, 0.52), jaw: P(0, 0.69, 0.68), ear: P(0.105, 0.87, 0.57), eyes: P(0, 0.8, 0.74),
      tail: [P(0, 0.5, -0.88), P(0, 0.5, -1.32), P(0, 0.5, -1.8)], tailEnd: P(0, 0.5, -2.42),
      fl: [P(0.17, 0.46, 0.26), P(0.185, 0.27, 0.19), P(0.175, 0.1, 0.3), P(0.175, 0.04, 0.33)],
      hl: [P(0.2, 0.52, -0.44), P(0.26, 0.34, -0.26), P(0.24, 0.15, -0.56), P(0.24, 0.05, -0.49)],
    },
    nose: P(0, 0.69, 1.03),
    colors: {
      back: rgb('#3a2f28'), side: rgb('#63503f'), belly: rgb('#a08c76'), muzzle: rgb('#7a6654'), nose: rgb('#c4847e'),
      claw: rgb('#d8c8b0'), skin: rgb('#9c7468'), mouth: rgb('#5a2420'), tailTip: rgb('#7a5a50'), lip: rgb('#7a4a44'), mane: rgb('#5c4d41'),
    },
    marks: { saddle: 0.5, mask: 0, brow: 0, legStripe: 0, mane: 0, brindle: 0 },
    rodent: true,
    cadence: 1.7,
    top: 0.93,
    half: 0.31,
    lieDrop: 0.27,
  };
}

const SPECS: Record<QuadKind, () => QuadSpec> = {
  wolf: () =>
    canine('wolf', 0.8, [1.15, 0.72, 0.18], {
      girth: 1, head: 1.04, muzzle: [1, 1], jaw: 1, fang: 1, hump: 0, ruff: 0.6, hackles: 0.3, fur: 1,
      ear: { w: 0.095, h: 0.115, torn: false },
      colors: {
        back: rgb('#453d34'), side: rgb('#8d7e6a'), belly: rgb('#cfc3ad'), muzzle: rgb('#d3c7b2'), nose: rgb('#141210'),
        claw: rgb('#2a2622'), skin: rgb('#5a3f38'), mouth: rgb('#6a2a2a'), tailTip: rgb('#241f1b'), lip: rgb('#161210'), mane: rgb('#c0b197'),
      },
      marks: { saddle: 0.75, mask: 0.75, brow: 0.8, legStripe: 0.6, mane: 0.3, brindle: 0 },
    }),
  dire_wolf: () =>
    canine('dire_wolf', 1.1, [1.15, 0.95, 0.45], {
      girth: 1.14, head: 1.08, muzzle: [1.02, 1.12], jaw: 1.15, fang: 1.35, hump: 0.45, ruff: 1, hackles: 0.6, fur: 1.2,
      ear: { w: 0.085, h: 0.1, torn: false },
      colors: {
        back: rgb('#41464c'), side: rgb('#868c90'), belly: rgb('#cdcdc8'), muzzle: rgb('#cfcfca'), nose: rgb('#121212'),
        claw: rgb('#2a2a2a'), skin: rgb('#50403e'), mouth: rgb('#642828'), tailTip: rgb('#30343a'), lip: rgb('#141414'), mane: rgb('#d2d6d6'),
      },
      marks: { saddle: 0.6, mask: 0.8, brow: 0.6, legStripe: 0.3, mane: 0.7, brindle: 0 },
    }),
  worg: () =>
    canine('worg', 1.2, [1.6, 0.24, 0.08], {
      girth: 1.3, head: 1.2, muzzle: [0.9, 1.16], jaw: 1.35, fang: 1.8, hump: 1, ruff: 0.85, hackles: 1, fur: 1.1,
      ear: { w: 0.075, h: 0.075, torn: true },
      colors: {
        back: rgb('#1d1714'), side: rgb('#4a3a30'), belly: rgb('#6b584a'), muzzle: rgb('#33291f'), nose: rgb('#0c0a09'),
        claw: rgb('#1a1614'), skin: rgb('#3a2623'), mouth: rgb('#581a18'), tailTip: rgb('#0e0c0b'), lip: rgb('#0c0a09'), mane: rgb('#5a4839'),
      },
      marks: { saddle: 0.5, mask: 0.15, brow: 0.1, legStripe: 0, mane: 0.15, brindle: 0.9 },
    }),
  rat: ratSpec,
};

const built = new Map<QuadKind, QuadSpec>();
export function quadSpec(kind: QuadKind): QuadSpec {
  let s = built.get(kind);
  if (!s) built.set(kind, (s = SPECS[kind]()));
  return s;
}

export function buildQuadRig(S: QuadSpec): CreatureRig {
  const H = S.H;
  const b = S.bones;
  const v = (p: V, mx = 1): THREE.Vector3 => new THREE.Vector3(p[0] * H * mx, p[1] * H, p[2] * H);
  const defs: BoneDef[] = [
    { name: 'root', parent: -1, pos: new THREE.Vector3() },
    { name: 'pelvis', parent: ROOT, pos: v(b.pelvis) },
    { name: 'spine', parent: PELVIS, pos: v(b.spine) },
    { name: 'chest', parent: SPINE, pos: v(b.chest) },
    { name: 'neck', parent: CHEST, pos: v(b.neck) },
    { name: 'head', parent: NECK, pos: v(b.head) },
    { name: 'jaw', parent: HEAD, pos: v(b.jaw) },
    { name: 'ear.L', parent: HEAD, pos: v(b.ear) },
    { name: 'ear.R', parent: HEAD, pos: v(b.ear, -1) },
    { name: 'eyes', parent: HEAD, pos: v(b.eyes) },
    { name: 'tail1', parent: PELVIS, pos: v(b.tail[0]) },
    { name: 'tail2', parent: T1, pos: v(b.tail[1]) },
    { name: 'tail3', parent: T2, pos: v(b.tail[2]) },
  ];
  for (const id of LEG_IDS) {
    const front = id[0] === 'F';
    const mx = id[1] === 'L' ? 1 : -1;
    const pts = front ? b.fl : b.hl;
    const idx = LEGS[id];
    defs.push({ name: id + '1', parent: front ? CHEST : PELVIS, pos: v(pts[0], mx) });
    defs.push({ name: id + '2', parent: idx[0], pos: v(pts[1], mx) });
    defs.push({ name: id + '3', parent: idx[1], pos: v(pts[2], mx) });
    defs.push({ name: id + '4', parent: idx[2], pos: v(pts[3], mx) });
  }
  return new CreatureRig(defs);
}
