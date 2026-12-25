import * as THREE from 'three';
import { G_GLOW, G_MATTE, G_METAL, G_SCALES, MeshBuilder, SURF, mix, rgb, scaleRGB, skin1, skin2, smoothstep, v3, type RGB, type SkinW } from '../character/meshBuilder';
import type { MonsterModelKind } from '../../data/types';
import { CreatureRig, type BoneDef } from './rig';
import { LoftSampler, coarsenRows, dorsal, furPatch, loft, mergeFarGroups, mixInto, refineRows, scaleInto, setRGB, shag, tuft, type Section } from './geom';
import type { DetailTier } from './detail';
import { ProcCreature, bell, damp, smooth01, type ActionTiming } from './procBase';
import type { CreatureAction, CreatureUpdateInput } from './types';

/**
 * Vierbeiner: Wolf, Schreckenswolf, Worg (Hundeartige) und Riesenratte.
 * Eigenes Skelett (28 Knochen), Gangarten Schritt ↔ Galopp mit IK-Füßen, Kampfhaltung,
 * Biss/Ansprung/Treffer/Ausweichen/Tod/Heulen sowie Liege- und Zustandsposen.
 */

// Knochen
const ROOT = 0, PELVIS = 1, SPINE = 2, CHEST = 3, NECK = 4, HEAD = 5, JAW = 6, EAR_L = 7, EAR_R = 8, EYES = 9, T1 = 10, T2 = 11, T3 = 12;
/** Beinketten [oben, Mitte, Fußwurzel, Pfote] */
const LEGS = {
  FL: [13, 14, 15, 16],
  FR: [17, 18, 19, 20],
  HL: [21, 22, 23, 24],
  HR: [25, 26, 27, 28],
} as const;
type LegId = keyof typeof LEGS;
const LEG_IDS: LegId[] = ['FL', 'FR', 'HL', 'HR'];

type Row5 = [number, number, number, number, number];
type V = [number, number, number];

interface QuadSpec {
  key: string;
  /** Schulterhöhe (m) */
  H: number;
  girth: number;
  body: Row5[];
  head: Row5[];
  jaw: Row5[];
  bones: {
    pelvis: V; spine: V; chest: V; neck: V; head: V; jaw: V; ear: V; eyes: V;
    tail: [V, V, V]; tailEnd: V;
    fl: [V, V, V, V]; hl: [V, V, V, V];
  };
  legF: [number, number, number][];
  legH: [number, number, number][];
  tailR: number[];
  tailFur: boolean;
  ear: { w: number; h: number; round: boolean };
  /** Augen sitzen auf der Kopfoberfläche (Höhe des Augenknochens) */
  eye: { r: number; glow: RGB };
  nose: V;
  colors: { back: RGB; side: RGB; belly: RGB; muzzle: RGB; nose: RGB; claw: RGB; skin: RGB; mouth: RGB; tailTip: RGB; lip: RGB; mane: RGB };
  /** Fellzeichnung (0 … 1): Sattel, helle Wangenmaske, Brauenflecken, Strich vorn am Vorderlauf, Krause, Stromung, Schwanzfleck, Rückenkamm */
  marks: { saddle: number; mask: number; brow: number; legStripe: number; mane: number; brindle: number; tailSpot: number; hackles: number };
  ruff: number;
  mane: boolean;
  rodent: boolean;
  /** Gangtempo-Faktor (Ratte trippelt) */
  cadence: number;
}

function canine(key: string, H: number, girth: number, head: number, colors: QuadSpec['colors'], eye: RGB, ruff: number, mane: boolean, marks: QuadSpec['marks']): QuadSpec {
  const g = girth;
  const body: Row5[] = [
    [-0.665, 0.8, 0.012, 0.012, 0.012],
    [-0.652, 0.8, 0.065 * g, 0.065 * g, 0.07 * g],
    [-0.625, 0.8, 0.1 * g, 0.105 * g, 0.115 * g],
    [-0.58, 0.795, 0.125 * g, 0.13 * g, 0.14 * g],
    [-0.5, 0.79, 0.138 * g, 0.143 * g, 0.153 * g],
    [-0.38, 0.78, 0.14 * g, 0.15 * g, 0.16 * g],
    [-0.22, 0.77, 0.125 * g, 0.13 * g, 0.13 * g],
    [-0.05, 0.76, 0.13 * g, 0.15 * g, 0.15 * g],
    [0.12, 0.74, 0.15 * g, 0.19 * g, 0.24 * g],
    [0.27, 0.73, 0.16 * g, 0.21 * g, 0.27 * g],
    [0.4, 0.75, 0.145 * g, 0.19 * g, 0.22 * g],
    [0.5, 0.8, 0.12 * g, 0.15 * g, 0.15 * g],
    [0.58, 0.88, 0.1 * g, 0.12 * g, 0.11 * g],
    [0.66, 0.96, 0.09 * g, 0.1 * g, 0.09 * g],
    [0.72, 1.0, 0.065, 0.065, 0.065],
  ];
  const hk = head;
  const hc = [0.72, 1.0];
  const hs = (r: Row5): Row5 => [hc[0] + (r[0] - hc[0]) * hk, hc[1] + (r[1] - hc[1]) * hk, r[2] * hk, r[3] * hk, r[4] * hk];
  const headRows: Row5[] = [
    [0.585, 1.03, 0.02, 0.02, 0.02],
    [0.61, 1.035, 0.08, 0.075, 0.075],
    [0.66, 1.045, 0.115, 0.095, 0.09],
    [0.72, 1.04, 0.118, 0.09, 0.085],
    [0.78, 1.025, 0.095, 0.075, 0.07],
    [0.84, 0.998, 0.068, 0.06, 0.052],
    [0.91, 0.982, 0.057, 0.052, 0.042],
    [0.97, 0.975, 0.047, 0.044, 0.034],
    [1.0, 0.973, 0.03, 0.03, 0.024],
    [1.012, 0.972, 0.01, 0.01, 0.008],
  ].map((r) => hs(r as Row5));
  const jaw: Row5[] = [
    [0.72, 0.958, 0.02, 0.01, 0.02],
    [0.74, 0.955, 0.075, 0.02, 0.045],
    [0.84, 0.95, 0.058, 0.016, 0.036],
    [0.93, 0.946, 0.044, 0.013, 0.026],
    [0.985, 0.944, 0.03, 0.01, 0.019],
    [1.0, 0.945, 0.008, 0.004, 0.006],
  ].map((r) => hs(r as Row5));
  const P = (x: number, y: number, z: number): V => [x, y, z];
  const hp = (x: number, y: number, z: number): V => [x * hk, hc[1] + (y - hc[1]) * hk, hc[0] + (z - hc[0]) * hk];
  return {
    key,
    H,
    girth,
    body,
    head: headRows,
    jaw,
    bones: {
      pelvis: P(0, 0.8, -0.42), spine: P(0, 0.78, -0.08), chest: P(0, 0.75, 0.26), neck: P(0, 0.82, 0.5),
      head: hp(0, 0.98, 0.68), jaw: hp(0, 0.958, 0.73), ear: hp(0.062, 1.115, 0.665), eyes: hp(0, 1.04, 0.795),
      tail: [P(0, 0.82, -0.6), P(0, 0.82, -0.78), P(0, 0.82, -0.96)], tailEnd: P(0, 0.82, -1.16),
      fl: [P(0.095, 0.7, 0.33), P(0.095, 0.44, 0.33), P(0.095, 0.13, 0.33), P(0.095, 0.05, 0.345)],
      hl: [P(0.1, 0.76, -0.44), P(0.1, 0.47, -0.44), P(0.1, 0.2, -0.44), P(0.1, 0.05, -0.44)],
    },
    legF: [[0.9, 0.025, 0.035], [0.82, 0.06, 0.09], [0.66, 0.062, 0.085], [0.52, 0.048, 0.06], [0.44, 0.041, 0.05], [0.34, 0.035, 0.042], [0.2, 0.028, 0.032], [0.13, 0.027, 0.03], [0.07, 0.03, 0.036]],
    legH: [[0.94, 0.03, 0.045], [0.86, 0.07, 0.12], [0.68, 0.078, 0.11], [0.54, 0.056, 0.07], [0.47, 0.045, 0.055], [0.36, 0.04, 0.05], [0.24, 0.03, 0.042], [0.2, 0.028, 0.045], [0.08, 0.025, 0.03]],
    tailR: [0.04, 0.062, 0.078, 0.074, 0.06, 0.035, 0.008].map((r) => r * g),
    tailFur: true,
    ear: { w: 0.08 * hk, h: 0.1 * hk, round: false },
    eye: { r: 0.016 * hk, glow: eye },
    nose: hp(0, 0.98, 1.003),
    colors,
    marks,
    ruff,
    mane,
    rodent: false,
    cadence: 1,
  };
}

function ratSpec(): QuadSpec {
  const P = (x: number, y: number, z: number): V => [x, y, z];
  return {
    key: 'rat',
    H: 0.35,
    girth: 1,
    body: [
      [-0.9, 0.62, 0.04, 0.04, 0.04],
      [-0.84, 0.63, 0.2, 0.19, 0.2],
      [-0.66, 0.65, 0.32, 0.3, 0.36],
      [-0.4, 0.67, 0.34, 0.33, 0.38],
      [-0.14, 0.67, 0.3, 0.31, 0.36],
      [0.1, 0.66, 0.26, 0.27, 0.33],
      [0.28, 0.68, 0.21, 0.23, 0.27],
      [0.42, 0.72, 0.17, 0.19, 0.2],
      [0.52, 0.76, 0.12, 0.12, 0.12],
    ],
    head: [
      [0.44, 0.78, 0.05, 0.05, 0.05],
      [0.5, 0.79, 0.15, 0.15, 0.13],
      [0.62, 0.78, 0.165, 0.15, 0.13],
      [0.76, 0.74, 0.115, 0.1, 0.09],
      [0.88, 0.7, 0.07, 0.065, 0.055],
      [0.98, 0.675, 0.04, 0.04, 0.03],
      [1.02, 0.67, 0.012, 0.012, 0.01],
    ],
    jaw: [
      [0.66, 0.7, 0.02, 0.01, 0.02],
      [0.7, 0.7, 0.08, 0.02, 0.05],
      [0.82, 0.68, 0.055, 0.016, 0.035],
      [0.93, 0.655, 0.03, 0.012, 0.02],
      [0.96, 0.65, 0.008, 0.005, 0.008],
    ],
    bones: {
      pelvis: P(0, 0.64, -0.5), spine: P(0, 0.66, -0.15), chest: P(0, 0.66, 0.22), neck: P(0, 0.7, 0.42),
      head: P(0, 0.76, 0.56), jaw: P(0, 0.7, 0.68), ear: P(0.11, 0.9, 0.58), eyes: P(0, 0.81, 0.74),
      tail: [P(0, 0.6, -0.86), P(0, 0.6, -1.3), P(0, 0.6, -1.78)], tailEnd: P(0, 0.6, -2.4),
      fl: [P(0.16, 0.48, 0.28), P(0.16, 0.3, 0.3), P(0.16, 0.1, 0.3), P(0.16, 0.04, 0.32)],
      hl: [P(0.22, 0.56, -0.52), P(0.22, 0.36, -0.52), P(0.22, 0.16, -0.52), P(0.22, 0.05, -0.52)],
    },
    legF: [[0.68, 0.04, 0.05], [0.58, 0.09, 0.11], [0.46, 0.085, 0.1], [0.34, 0.06, 0.07], [0.28, 0.05, 0.06], [0.16, 0.04, 0.045], [0.1, 0.038, 0.04], [0.06, 0.042, 0.045]],
    legH: [[0.8, 0.05, 0.07], [0.68, 0.12, 0.16], [0.54, 0.12, 0.15], [0.42, 0.09, 0.11], [0.35, 0.065, 0.08], [0.22, 0.05, 0.06], [0.15, 0.045, 0.06], [0.07, 0.045, 0.05]],
    tailR: [0.06, 0.045, 0.034, 0.025, 0.018, 0.01, 0.003],
    tailFur: false,
    ear: { w: 0.15, h: 0.15, round: true },
    eye: { r: 0.035, glow: [0.55, 0.06, 0.05] },
    nose: P(0, 0.675, 1.02),
    colors: {
      back: rgb('#3c3129'), side: rgb('#5c4d41'), belly: rgb('#988673'), muzzle: rgb('#6a5848'), nose: rgb('#c88a84'),
      claw: rgb('#d8c8b0'), skin: rgb('#c48c84'), mouth: rgb('#5a2420'), tailTip: rgb('#a87a72'), lip: rgb('#7a4a44'), mane: rgb('#5c4d41'),
    },
    marks: { saddle: 0.35, mask: 0, brow: 0, legStripe: 0, mane: 0, brindle: 0, tailSpot: 0, hackles: 0 },
    ruff: 0,
    mane: false,
    rodent: true,
    cadence: 1.7,
  };
}

const SPECS: Record<string, () => QuadSpec> = {
  wolf: () =>
    canine('wolf', 0.8, 1, 1, {
      back: rgb('#4a443c'), side: rgb('#857a6b'), belly: rgb('#d0c6b4'), muzzle: rgb('#d6ccba'), nose: rgb('#141210'),
      claw: rgb('#2a2622'), skin: rgb('#3a2a28'), mouth: rgb('#5a2222'), tailTip: rgb('#2a2622'), lip: rgb('#161210'), mane: rgb('#c8bca8'),
    }, [1.15, 0.72, 0.18], 0.6, false, { saddle: 0.7, mask: 0.7, brow: 0.8, legStripe: 0.6, mane: 0.25, brindle: 0, tailSpot: 0.8, hackles: 0.3 }),
  dire_wolf: () =>
    canine('dire_wolf', 1.1, 1.12, 1.04, {
      back: rgb('#50555a'), side: rgb('#8e9396'), belly: rgb('#cfcfca'), muzzle: rgb('#d0d0cc'), nose: rgb('#121212'),
      claw: rgb('#2a2a2a'), skin: rgb('#3a2c2c'), mouth: rgb('#5a2424'), tailTip: rgb('#3a3e42'), lip: rgb('#141414'), mane: rgb('#d8dcdc'),
    }, [1.15, 0.95, 0.45], 0.95, false, { saddle: 0.55, mask: 0.8, brow: 0.6, legStripe: 0.3, mane: 0.75, brindle: 0, tailSpot: 0.5, hackles: 0.6 }),
  worg: () =>
    canine('worg', 1.2, 1.3, 1.16, {
      back: rgb('#211b18'), side: rgb('#3a2f28'), belly: rgb('#5a4a3e'), muzzle: rgb('#463a32'), nose: rgb('#0c0a09'),
      claw: rgb('#1a1614'), skin: rgb('#2a1c1a'), mouth: rgb('#4a1414'), tailTip: rgb('#0e0c0b'), lip: rgb('#0c0a09'), mane: rgb('#4a3e34'),
    }, [1.5, 0.22, 0.1], 1, true, { saddle: 0.4, mask: 0.25, brow: 0.3, legStripe: 0, mane: 0, brindle: 0.9, tailSpot: 0, hackles: 1 }),
  rat: ratSpec,
};

// ───────────────────────────── Skelett ─────────────────────────────

function buildRig(S: QuadSpec): CreatureRig {
  const H = S.H;
  const b = S.bones;
  const v = (p: V, mx = 1) => new THREE.Vector3(p[0] * H * mx, p[1] * H, p[2] * H);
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

// ───────────────────────────── Geometrie ─────────────────────────────

/** Auflösung je Detailstufe (Fern: grob, Mittel: bisheriger Stand, Fein: verfeinerte Zeilen + Fell/Krallen/Zähne) */
interface QuadDetail {
  tier: DetailTier;
  /** Zeilenverfeinerung (0.5 = jede zweite Zeile, 2 = Catmull-Rom-Zwischenzeilen) */
  rowK: number;
  bodySeg: number;
  headSeg: number;
  jawSeg: number;
  legSeg: number;
  tailSeg: number;
}
const QD: Record<DetailTier, QuadDetail> = {
  0: { tier: 0, rowK: 0.5, bodySeg: 10, headSeg: 8, jawSeg: 6, legSeg: 6, tailSeg: 6 },
  1: { tier: 1, rowK: 1, bodySeg: 18, headSeg: 16, jawSeg: 12, legSeg: 10, tailSeg: 12 },
  2: { tier: 2, rowK: 2, bodySeg: 22, headSeg: 20, jawSeg: 14, legSeg: 9, tailSeg: 12 },
};

function rowsFor<T extends number[]>(rows: T[], k: number): T[] {
  return k < 1 ? coarsenRows(rows) : refineRows(rows, k);
}

/** Kopfquerschnitt bei z (linear zwischen den Zeilen) */
function headRowAt(rows: Row5[], z: number): Row5 {
  for (let i = 0; i < rows.length - 1; i++) {
    const a = rows[i], b = rows[i + 1];
    if (z >= a[0] && z <= b[0]) {
      const t = (z - a[0]) / Math.max(1e-6, b[0] - a[0]);
      return [z, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t, a[4] + (b[4] - a[4]) * t];
    }
  }
  return z < rows[0][0] ? rows[0] : rows[rows.length - 1];
}

/** kontinuierliche Zeile t zu einem z (Zeilen aufsteigend nach z) */
function rowT(rows: number[][], z: number): number {
  for (let i = 0; i < rows.length - 1; i++) {
    const a = rows[i][0], b = rows[i + 1][0];
    if ((z >= a && z <= b) || (z <= a && z >= b)) return i + (z - a) / (b - a || 1);
  }
  return Math.abs(z - rows[0][0]) < Math.abs(z - rows[rows.length - 1][0]) ? 0 : rows.length - 1;
}


/** Fellfarbe des Rumpfs mit Zeichnung (Sattel, helle Brust, Mähne, Stromung, Haarsträhnen) – zr = z/H */
function bodyColor(S: QuadSpec, zr: number, a: number, out: RGB): void {
  const C = S.colors, M = S.marks;
  dorsal(a, C.back, C.side, C.belly, out);
  const sa = Math.sin(a);
  // Brust heller
  if (!S.rodent && zr > 0.3 && sa < 0.2) mixInto(out, C.belly, 0.35);
  // dunkler Sattel über Rücken und Schultern
  if (M.saddle > 0 && sa > 0.2) mixInto(out, scaleRGB(C.back, 0.62), M.saddle * smoothstep(0.2, 0.75, sa) * smoothstep(-0.62, -0.35, zr) * smoothstep(0.52, 0.2, zr));
  // helle Halskrause (Graufell: silbern)
  if (M.mane > 0 && zr > 0.3) mixInto(out, C.mane, M.mane * smoothstep(0.3, 0.5, zr) * smoothstep(-0.7, 0.2, sa));
  // Stromung (Worg): unregelmäßige dunkle Querstreifen
  if (M.brindle > 0 && sa > -0.4) {
    const st = Math.sin(zr * 41 + Math.cos(a) * 2.6 + Math.sin(zr * 13) * 1.4);
    if (st > 0.45) scaleInto(out, 1 - 0.3 * M.brindle * smoothstep(0.45, 0.8, st));
  }
  // Haarsträhnen: feine Hell-Dunkel-Streifen längs
  scaleInto(out, 1 + 0.06 * Math.sin(a * 23 + zr * 31) + 0.04 * Math.sin(a * 41 - zr * 17));
}

/** Ring entlang einer Loft-Oberfläche (Lefzen, Lidränder): Punkte bei Winkel a über den Zeilenbereich */
function surfaceLine(smp: LoftSampler, t0: number, t1: number, a: (t: number) => number, n: number, lift: number): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  const P = new THREE.Vector3(), N = new THREE.Vector3();
  for (let q = 0; q <= n; q++) {
    const t = t0 + (t1 - t0) * (q / n);
    smp.sample(t, a(t), P, N);
    pts.push(P.clone().addScaledVector(N, lift));
  }
  return pts;
}

function buildGeometry(S: QuadSpec, rig: CreatureRig, tier: DetailTier): THREE.BufferGeometry {
  const mb = new MeshBuilder();
  mb.detail = tier;
  const qd = QD[tier];
  const fine = tier === 2, far = tier === 0;
  const H = S.H;
  const C = S.colors;
  const M = S.marks;
  const R = rig.rest;
  const k = qd.rowK;
  mb.surface = SURF.fur;

  // ── Rumpf + Hals (eine Röhre)
  const bodySkin = (z: number, y: number): SkinW => {
    const zr = z / H;
    const pz = R[PELVIS].z / H, sz = R[SPINE].z / H, cz = R[CHEST].z / H, nz = R[NECK].z / H;
    if (y / H > R[NECK].y / H + 0.08 && zr > nz) return skin2(NECK, HEAD, smoothstep(nz + 0.08, nz + 0.2, zr));
    if (zr < pz + 0.08) return skin1(PELVIS);
    if (zr < sz) return skin2(PELVIS, SPINE, smoothstep(pz + 0.08, sz, zr));
    if (zr < cz) return skin2(SPINE, CHEST, smoothstep(sz, cz, zr));
    if (zr < nz - 0.04) return skin1(CHEST);
    return skin2(CHEST, NECK, smoothstep(nz - 0.04, nz + 0.1, zr));
  };
  const bodyRows = rowsFor(S.body, k);
  const bodySecs: Section[] = bodyRows.map((r) => {
    const c = v3(0, r[1] * H, r[0] * H);
    return { c, ru: r[2] * H, up: r[3] * H, down: r[4] * H, skin: bodySkin(c.z, c.y) };
  });
  const nb = bodySecs.length;
  const capRows = Math.max(1, Math.round(2 * k));
  const bodyRad = (i: number, a: number) => (i < capRows || i === nb - 1 ? 1 : shag(S.rodent ? 0.02 : 0.04, i / k, a, 1));
  loft(mb, bodySecs, qd.bodySeg, {
    uvTile: 0.07 * Math.max(0.6, H),
    radius: bodyRad,
    color: (i, a, out) => bodyColor(S, bodyRows[i][0], a, out),
    jitter: far ? 0 : 0.05,
    shadeBottom: 0.1,
  });

  // ── Halskrause / Mähne
  let ruffSmp: LoftSampler | null = null;
  if (S.ruff > 0) {
    const rows: Section[] = [];
    const kr = S.ruff;
    const nr = far ? 4 : fine ? 9 : 7;
    for (let q = 0; q < nr; q++) {
      const t = q / (nr - 1);
      const zr = 0.38 + t * 0.26;
      const r = headRowAt(S.body, zr);
      const z = zr * H;
      const y = r[1] * H;
      const g = 1 + (0.2 * kr + 0.03) * Math.pow(Math.sin(t * Math.PI), 0.7) - 0.03;
      rows.push({ c: v3(0, y, z), ru: r[2] * H * g, up: r[3] * H * g, down: r[4] * H * g * 1.06, skin: bodySkin(z, y) });
    }
    const ruffRad = (i: number, a: number) => (i === 0 || i === nr - 1 ? 0.97 : shag(0.12 * kr, (i * 6) / (nr - 1), a, 7));
    loft(mb, rows, qd.bodySeg, {
      uvTile: 0.07 * Math.max(0.6, H),
      radius: ruffRad,
      color: (i, a, out) => {
        bodyColor(S, rows[i].c.z / H, a, out);
        scaleInto(out, 1.04);
      },
      jitter: far ? 0 : 0.06,
    });
    ruffSmp = new LoftSampler(rows, undefined, ruffRad);
  }
  if (S.mane) {
    // Nackenkamm aus Fellspitzen
    const n = far ? 6 : 11;
    for (let q = 0; q < n; q++) {
      const t = q / (n - 1);
      const z = (0.66 - t * 0.85) * H;
      const row = S.body.reduce((best, r) => (Math.abs(r[0] * H - z) < Math.abs(best[0] * H - z) ? r : best));
      const top = v3(0, (row[1] + row[3]) * H * 0.98, z);
      const len = (0.1 - t * 0.06) * H;
      for (const side of [-1, 0, 1]) {
        if (side !== 0 && (q % 2 || far)) continue;
        const base = top.clone().add(v3(side * 0.035 * H, -0.01 * H, 0));
        const tip = base.clone().add(v3(side * 0.03 * H, len, -len * 0.7));
        mb.sweep([base, tip], [[0.03 * H, 0.012 * H], [0.002 * H, 0.002 * H]], far || fine ? 3 : 4, { color: scaleRGB(C.back, 0.9), skin: bodySkin(z, top.y), up: v3(1, 0, 0), capStart: true });
      }
    }
  }

  // ── Kopf
  const headRows = rowsFor(S.head, k);
  const headSecs: Section[] = headRows.map((r) => ({ c: v3(0, r[1] * H, r[0] * H), ru: r[2] * H, up: r[3] * H, down: r[4] * H, skin: skin1(HEAD) }));
  const snoutZ = R[JAW].z;
  // Augenlage (für Brauenflecken und Augen)
  const eyeB = S.bones.eyes;
  const eyeRow = headRowAt(S.head, eyeB[2]);
  const eyeA = Math.asin(Math.min(0.95, Math.max(-0.95, (eyeB[1] - eyeRow[1]) / Math.max(1e-4, eyeRow[3]))));
  const eyeC = (sx: number) => v3(sx * Math.cos(eyeA) * eyeRow[2] * H * 0.9, eyeB[1] * H, eyeB[2] * H);
  const eyeR = S.eye.r * H;
  const browL = eyeC(1).add(v3(-0.004 * H, eyeR * 2.1, -eyeR * 0.6));
  const browR = eyeC(-1).add(v3(0.004 * H, eyeR * 2.1, -eyeR * 0.6));
  const headRad = (i: number, a: number) => (S.rodent ? 1 : i > 0 && i < 4 * k ? shag(0.05, i / k, a, 3) : 1);
  loft(mb, headSecs, qd.headSeg, {
    uvTile: 0.05 * Math.max(0.6, H),
    radius: headRad,
    jitter: far ? 0 : 0.04,
    color: (i, a, out) => {
      const sa = Math.sin(a), ca = Math.cos(a);
      const z = headSecs[i].c.z;
      dorsal(a, C.back, C.side, C.muzzle, out);
      // Maske: Schnauze und Wangen heller, Unterseite der Schnauze als Lefze/Gaumen dunkel
      if (z > snoutZ && sa < -0.78) setRGB(out, C.mouth);
      else if (z > snoutZ && sa < -0.55) setRGB(out, mix(C.lip, C.muzzle, S.rodent ? 0.5 : 0.15));
      else if (z > snoutZ + 0.04 * H && sa < 0.3) setRGB(out, mix(C.muzzle, C.side, 0.2));
      if (!S.rodent && z > snoutZ && sa > 0.75) setRGB(out, mix(C.back, C.side, 0.4));
      if (far) return;
      // helle Wangen (Maske)
      if (M.mask > 0 && z < snoutZ + 0.05 * H && z > R[HEAD].z - 0.06 * H && sa > -0.75 && sa < 0.15) mixInto(out, C.muzzle, M.mask * smoothstep(-0.75, -0.3, sa) * smoothstep(0.15, -0.15, sa));
      // Brauenflecken über den Augen
      if (M.brow > 0) {
        const y = headSecs[i].c.y + sa * (sa >= 0 ? headSecs[i].up : headSecs[i].down);
        const x = ca * headSecs[i].ru;
        const dL = Math.hypot(x - browL.x, y - browL.y, z - browL.z), dR = Math.hypot(x - browR.x, y - browR.y, z - browR.z);
        const d = Math.min(dL, dR) / (eyeR * 1.6);
        if (d < 1) mixInto(out, C.muzzle, M.brow * (1 - d * d));
      }
      // Schnurrhaarpolster: dunkle Punktreihen
      if (fine && z > 0.86 * H && z < 0.97 * H && sa < -0.15 && sa > -0.52 && Math.abs(ca) > 0.4) {
        const dots = Math.sin(z / H * 160) * Math.sin(a * 26);
        if (dots > 0.72) scaleInto(out, 0.55);
      }
    },
  });
  const headSmp = new LoftSampler(headSecs, undefined, headRad);
  // Unterkiefer (am Kieferknochen), Oberseite = Mundinnenraum
  const jawRows = rowsFor(S.jaw, k);
  const jawSecs: Section[] = jawRows.map((r) => ({ c: v3(0, r[1] * H, r[0] * H), ru: r[2] * H, up: r[3] * H, down: r[4] * H, skin: skin1(JAW) }));
  loft(mb, jawSecs, qd.jawSeg, {
    color: (_i, a, out) => {
      const sa = Math.sin(a);
      setRGB(out, sa > 0.35 ? C.mouth : sa > 0.12 && !far ? mix(C.lip, C.muzzle, S.rodent ? 0.5 : 0.2) : C.muzzle);
    },
  });
  const jawSmp = new LoftSampler(jawSecs);
  // Lefzen: dunkle Lippenkante oben (Kopf) und unten (Kiefer)
  if (!far) {
    const t0 = rowT(headRows, (snoutZ - 0.03 * H) / H), t1 = rowT(headRows, (S.nose[2] - 0.025) * (1 - 0.0));
    const j0 = rowT(jawRows, (snoutZ + 0.005 * H) / H), j1 = jawRows.length - 1.6;
    mb.surface = SURF.lip;
    for (const sx of [-1, 1]) {
      const up = surfaceLine(headSmp, t0, t1, (t) => (sx > 0 ? -0.6 - 0.15 * (1 - (t - t0) / (t1 - t0)) : Math.PI + 0.6 + 0.15 * (1 - (t - t0) / (t1 - t0))), fine ? 9 : 5, 0.001 * H);
      mb.sweep(up, [[0.0045 * H, 0.0035 * H]], fine ? 4 : 3, { color: C.lip, skin: skin1(HEAD), capStart: true, capEnd: true });
      if (fine) {
        const lo = surfaceLine(jawSmp, j0, j1, () => (sx > 0 ? 0.28 : Math.PI - 0.28), 6, 0.0008 * H);
        mb.sweep(lo, [[0.0035 * H, 0.003 * H]], 4, { color: C.lip, skin: skin1(JAW), capStart: true, capEnd: true });
      }
    }
    mb.surface = SURF.fur;
  }
  // Zunge
  if (!far) {
    const j0 = S.jaw[1], j1 = S.jaw[S.jaw.length - 2];
    const c = v3(0, ((j0[1] + j1[1]) / 2 + 0.008) * H, ((j0[0] + j1[0]) / 2) * H);
    mb.surface = SURF.lip;
    mb.ellipsoid(c, j1[2] * H * 0.9, 0.008 * H, (j1[0] - j0[0]) * H * 0.45, fine ? 4 : 3, fine ? 10 : 8, { group: G_SCALES, color: rgb('#b8505a'), skin: skin1(JAW) });
    if (fine) mb.sweep([c.clone().add(v3(0, 0.0075 * H, -(j1[0] - j0[0]) * H * 0.3)), c.clone().add(v3(0, 0.0078 * H, (j1[0] - j0[0]) * H * 0.35))], [[0.0025 * H, 0.001 * H]], 3, { group: G_SCALES, color: rgb('#8a3038'), skin: skin1(JAW) });
    mb.surface = SURF.fur;
  }
  // Zähne
  const hr = S.head;
  if (!far) {
    mb.surface = SURF.horn;
    const toothCol = S.rodent ? rgb('#e0a040') : rgb('#ece6d4');
    const tooth = (p: THREE.Vector3, dir: THREE.Vector3, len: number, r: number, sk: SkinW) => {
      mb.sweep(fine ? [p, p.clone().addScaledVector(dir, len * 0.55), p.clone().addScaledVector(dir, len)] : [p, p.clone().addScaledVector(dir, len)], fine ? [[r, r], [r * 0.75, r * 0.7], [r * 0.08, r * 0.08]] : [[r, r], [r * 0.1, r * 0.1]], 5, { group: G_METAL, color: toothCol, skin: sk, capStart: true });
    };
    if (S.rodent) {
      const n = S.nose;
      for (const sx of [-1, 1]) {
        tooth(v3(sx * 0.012 * H, (n[1] - 0.05) * H, (n[0] + n[2] - 0.05) * H - n[0] * H), v3(0, -1, 0.15).normalize(), 0.07 * H, 0.012 * H, skin1(HEAD));
        if (fine) {
          // untere Nagezähne
          const jr = headRowAt(S.jaw, S.jaw[S.jaw.length - 2][0]);
          tooth(v3(sx * 0.008 * H, (jr[1] + 0.004) * H, (jr[0] - 0.01) * H), v3(0, 1, 0.35).normalize(), 0.035 * H, 0.008 * H, skin1(JAW));
        }
      }
    } else {
      // Fangzähne oben (Spitzen an der Lefze sichtbar) und unten, dazu Reißzähne
      const fz = 0.955, rf = headRowAt(hr, fz);
      const rr = headRowAt(hr, 0.88);
      const jr = headRowAt(S.jaw, 0.93);
      for (const sx of [-1, 1]) {
        tooth(v3(sx * rf[2] * H * 0.66, (rf[1] - rf[4] * 0.8) * H, fz * H), v3(0, -1, 0.08).normalize(), 0.036 * H, 0.008 * H, skin1(HEAD));
        tooth(v3(sx * rr[2] * H * 0.78, (rr[1] - rr[4] * 0.85) * H, 0.88 * H), v3(0, -1, 0), 0.018 * H, 0.007 * H, skin1(HEAD));
        tooth(v3(sx * jr[2] * H * 0.66, (jr[1] + jr[3] * 0.6) * H, 0.93 * H), v3(0, 1, 0.12).normalize(), 0.03 * H, 0.0065 * H, skin1(JAW));
        if (fine) {
          // Schneidezähne und Backenzähne
          for (let q = 0; q < 3; q++) {
            const zi = 0.975 - q * 0.004, ri = headRowAt(hr, zi);
            tooth(v3(sx * ri[2] * H * (0.18 + q * 0.2), (ri[1] - ri[4] * 0.8) * H, zi * H), v3(0, -1, 0.05).normalize(), 0.009 * H, 0.004 * H, skin1(HEAD));
            const zj = 0.965 - q * 0.006, rj = headRowAt(S.jaw, zj);
            tooth(v3(sx * rj[2] * H * (0.2 + q * 0.22), (rj[1] + rj[3] * 0.7) * H, zj * H), v3(0, 1, 0.05).normalize(), 0.01 * H, 0.004 * H, skin1(JAW));
          }
        }
      }
    }
    mb.surface = SURF.fur;
  }
  // Nase (feucht glänzend) mit Nasenlöchern
  {
    const n = S.nose;
    const nc = v3(0, n[1] * H, n[2] * H);
    const nrx = (S.rodent ? 0.035 : 0.025) * H, nry = (S.rodent ? 0.028 : 0.02) * H, nrz = 0.017 * H;
    mb.surface = SURF.lip;
    mb.ellipsoid(nc, nrx, nry, nrz, far ? 3 : fine ? 6 : 4, far ? 6 : fine ? 12 : 8, {
      group: S.rodent ? G_SCALES : G_METAL,
      color: fine && !S.rodent ? (_i, _j, x, y, _z, out) => setRGB(out, mix(C.nose, rgb('#3a3230'), 0.35 * smoothstep(0.2, 1, (y - nc.y) / nry) * (1 - Math.abs(x) / nrx))) : C.nose,
      skin: skin1(HEAD),
    });
    if (!far) {
      // Nasenlöcher: dunkle, leicht eingesenkte Schlitze vorn
      mb.surface = SURF.skin;
      for (const sx of [-1, 1]) {
        const p = nc.clone().add(v3(sx * nrx * 0.48, -nry * 0.18, nrz * 0.78));
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, sx * 0.5, sx * -0.5));
        mb.ellipsoid(p, nrx * 0.26, nry * 0.3, nrz * 0.3, 2, fine ? 7 : 5, { group: G_METAL, color: rgb('#050404'), skin: skin1(HEAD) }, q);
      }
      if (fine && !S.rodent) {
        // Nasenrinne bis zur Lippe
        const a0 = nc.clone().add(v3(0, -nry * 0.85, nrz * 0.7));
        const a1 = v3(0, (headRowAt(hr, n[2] - 0.02)[1] - headRowAt(hr, n[2] - 0.02)[4] * 0.95) * H, (n[2] - 0.022) * H);
        mb.surface = SURF.lip;
        mb.sweep([a0, a0.clone().lerp(a1, 0.5).add(v3(0, 0, 0.002 * H)), a1], [[0.0025 * H, 0.0018 * H]], 3, { color: C.lip, skin: skin1(HEAD) });
      }
    }
    mb.surface = SURF.horn;
    if (S.rodent && !far) {
      // Schnurrhaare
      const nw = fine ? 5 : 3;
      for (const sx of [-1, 1]) {
        for (let q = 0; q < nw; q++) {
          const kk = (q / (nw - 1)) * 2;
          const p0 = v3(sx * 0.03 * H, (n[1] - 0.02 + q * 0.004) * H, (n[2] - 0.06 - q * 0.006) * H);
          const p1 = p0.clone().add(v3(sx * (0.32 - kk * 0.04) * H, (0.06 - kk * 0.06) * H, (-0.05 + kk * 0.03) * H));
          const path = fine ? [p0, p0.clone().lerp(p1, 0.5).add(v3(0, 0.02 * H, 0)), p1] : [p0, p1];
          mb.sweep(path, fine ? [[0.0035 * H, 0.0035 * H], [0.002 * H, 0.002 * H], [0.0006 * H, 0.0006 * H]] : [[0.0035 * H, 0.0035 * H], [0.0008 * H, 0.0008 * H]], 3, { group: G_METAL, color: rgb('#d8d0c4'), skin: skin1(HEAD) });
        }
      }
    } else if (fine) {
      // kurze, steife Tasthaare am Schnauzenpolster
      for (const sx of [-1, 1]) {
        for (let q = 0; q < 4; q++) {
          const z = (0.9 + q * 0.018) * H;
          const r = headRowAt(hr, z / H);
          const p0 = v3(sx * r[2] * H * 0.82, (r[1] - r[4] * 0.35) * H, z);
          const p1 = p0.clone().add(v3(sx * 0.07 * H, (0.01 - q * 0.008) * H, -0.03 * H));
          mb.sweep([p0, p1], [[0.0018 * H, 0.0018 * H], [0.0004 * H, 0.0004 * H]], 3, { group: G_METAL, color: rgb('#d8d4cc'), skin: skin1(HEAD) });
        }
      }
    }
    mb.surface = SURF.fur;
  }
  // Augen (leuchtend, am Augenknochen → Lidschluss durch Skalierung); Lage auf der Kopfoberfläche
  {
    for (const sx of [-1, 1]) {
      const c = eyeC(sx);
      const out = v3(sx * 0.62, 0.12, 0.78).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(v3(0, 0, 1), out);
      const r = eyeR;
      mb.surface = SURF.eye;
      if (far) {
        mb.ellipsoid(c, r * 1.15, r * 0.8, r * 0.7, 2, 5, { group: G_GLOW, color: S.eye.glow, skin: skin1(EYES) }, q);
        continue;
      }
      // Augapfel: Iris mit dunklerem Rand (Limbus) und hellerem Kern
      const glow = S.eye.glow;
      mb.ellipsoid(c, r * 1.15, r * 0.8, r * 0.7, fine ? 6 : 4, fine ? 12 : 8, {
        group: G_GLOW,
        color: fine ? (_i, _j, x, y, z, o) => {
          const f = ((x - c.x) * out.x + (y - c.y) * out.y + (z - c.z) * out.z) / (r * 0.7);
          setRGB(o, scaleRGB(glow, 0.45 + 0.6 * smoothstep(0.1, 0.85, f)));
        } : glow,
        skin: skin1(EYES),
      }, q);
      mb.ellipsoid(c.clone().addScaledVector(out, r * 0.55), r * 0.35, r * 0.55, r * 0.25, 3, 6, { group: G_METAL, color: rgb('#080606'), skin: skin1(EYES) }, q);
      // Glanzlicht
      const hl = c.clone().addScaledVector(out, r * 0.62).add(v3(-sx * r * 0.18, r * 0.32, 0));
      mb.ellipsoid(hl, r * 0.2, r * 0.2, r * 0.12, 2, 5, { group: G_GLOW, color: [1.6, 1.55, 1.45], skin: skin1(EYES) }, q);
      mb.surface = SURF.fur;
      // Brauenwulst
      if (!S.rodent) mb.ellipsoid(c.clone().add(v3(-sx * 0.004 * H, r * 0.9, -0.004 * H)), r * 1.5, r * 0.5, r, 3, 6, { color: C.back, skin: skin1(HEAD) }, q);
      if (fine) {
        // dunkler Lidrand rund um das Auge
        const X = v3(1, 0, 0).applyQuaternion(q), Y = v3(0, 1, 0).applyQuaternion(q);
        const ring: THREE.Vector3[] = [];
        for (let e = 0; e <= 14; e++) {
          const th = (e / 14) * Math.PI * 2;
          ring.push(c.clone().addScaledVector(X, Math.cos(th) * r * 1.18).addScaledVector(Y, Math.sin(th) * r * 0.86).addScaledVector(out, r * 0.2));
        }
        mb.surface = SURF.skin;
        mb.sweep(ring, [[r * 0.2, r * 0.14]], 3, { color: S.rodent ? rgb('#3a2a28') : rgb('#151110'), skin: skin1(HEAD) });
        mb.surface = SURF.fur;
      }
    }
    mb.surface = SURF.fur;
  }
  // Ohren
  for (const sx of [-1, 1]) {
    const bone = sx > 0 ? EAR_L : EAR_R;
    const base = R[bone].clone();
    const w = S.ear.w * H, h = S.ear.h * H;
    const er = far ? 3 : fine ? 6 : 4, ec = far ? 3 : fine ? 7 : 5;
    const fill = (inner: boolean) => (i: number, j: number, out: THREE.Vector3) => {
      const t = i / (er - 1);
      const u = j / (ec - 1) - 0.5;
      if (S.ear.round) {
        const a = u * Math.PI * 1.6;
        const rr = h * 0.5 * Math.sin(Math.min(1, t * 1.05) * Math.PI * 0.5);
        out.set(base.x + sx * (Math.sin(a) * rr * 0.4 + 0.004 * H), base.y + h * 0.15 + Math.cos(a) * rr * 0.9 - h * 0.15 * (1 - t), base.z + Math.sin(a) * rr * 0.8 - (inner ? -0.004 * H : 0));
        return;
      }
      // Ohrmuschel öffnet nach vorn: Breite entlang X, Wölbung nach hinten
      const width = w * (1 - t) * (1 - 0.15 * t);
      const cup = (1 - 4 * u * u) * 0.3 * w * (1 - t * 0.7);
      out.set(base.x + sx * (u * width * 0.95 + t * 0.012 * H), base.y + t * h, base.z - cup + u * sx * width * 0.25 + (inner ? 0.004 * H : 0) - t * 0.025 * H);
    };
    mb.grid(er, ec, false, fill(false), { color: fine ? (i, _j, _x, _y, _z, o) => setRGB(o, mix(C.back, C.tailTip, smoothstep(0.55, 1, i / (er - 1)))) : C.back, skin: skin1(bone), uvTile: 0.04 });
    mb.surface = SURF.skin;
    mb.grid(er, ec, false, fill(true), { group: G_SCALES, color: S.rodent ? C.skin : mix(C.skin, C.belly, 0.4), skin: skin1(bone), orient: -1 });
    mb.surface = SURF.fur;
    if (fine && !S.rodent) {
      // helle Haarbüschel in der Ohrmuschel
      const P = new THREE.Vector3(), up = v3(0, 1, 0);
      for (let q = 0; q < 7; q++) {
        const t = 0.05 + (q % 4) * 0.08, u = (q / 6 - 0.5) * 0.6;
        fill(true)(t * (er - 1), (u + 0.5) * (ec - 1), P);
        const dir = v3(-sx * 0.25 * u, 1, 0.35).normalize();
        tuft(mb, P.add(v3(0, 0, 0.006 * H)), dir, v3(0, 0, 1), h * (0.32 + 0.08 * (q % 3)), h * 0.09, { base: mix(C.belly, C.skin, 0.3), tip: scaleRGB(C.belly, 1.1), skin: skin1(bone), lift: 0.3 });
        void up;
      }
    }
  }

  // ── Beine
  const legSmps: { smp: LoftSampler; front: boolean; x: number }[] = [];
  for (const id of LEG_IDS) {
    const front = id[0] === 'F';
    const idx = LEGS[id];
    const prof = rowsFor((front ? S.legF : S.legH) as [number, number, number][], k);
    const x = R[idx[0]].x;
    const z0 = R[idx[0]].z;
    const ys = idx.map((b) => R[b].y);
    const secs: Section[] = prof.map(([y, rx, rz]) => {
      const yy = y * H;
      let sk: SkinW;
      if (yy > ys[1] + 0.06 * H) sk = skin1(idx[0]);
      else if (yy > ys[1] - 0.05 * H) sk = skin2(idx[0], idx[1], smoothstep(ys[1] + 0.06 * H, ys[1] - 0.05 * H, yy));
      else if (yy > ys[2] + 0.03 * H) sk = skin1(idx[1]);
      else if (yy > ys[2] - 0.03 * H) sk = skin2(idx[1], idx[2], smoothstep(ys[2] + 0.03 * H, ys[2] - 0.03 * H, yy));
      else sk = skin1(idx[2]);
      // hinten: Sprunggelenk ragt nach hinten
      const zoff = !front && Math.abs(yy - ys[2]) < 0.05 * H ? -0.012 * H : 0;
      const th = Math.pow(S.girth, 0.7) * (S.rodent ? 1 : 1.18);
      return { c: v3(x, yy, z0 + zoff), ru: rx * H * th, up: rz * H * th, down: rz * H * th, skin: sk };
    });
    // unterer Abschluss
    const last = secs[secs.length - 1];
    secs.push({ c: last.c.clone().add(v3(0, -0.02 * H, 0)), ru: last.ru * 0.5, up: last.up * 0.5, down: last.down * 0.5, skin: skin1(idx[2]) });
    const legRad = (i: number, a: number) => (i < 3 * k ? shag(S.rodent ? 0.02 : 0.06, i / k, a, 5) : 1);
    loft(mb, secs, qd.legSeg, {
      up: v3(0, 0, 1),
      uvTile: 0.05 * Math.max(0.6, H),
      jitter: far ? 0 : 0.04,
      radius: legRad,
      color: (i, a, out) => {
        const yy = secs[i].c.y / H;
        const base = mix(C.side, C.belly, smoothstep(0.55, 0.15, yy));
        setRGB(out, Math.cos(a) * Math.sign(x) < -0.3 && yy > 0.4 ? mix(base, C.belly, 0.4) : base);
        // oben in die Fellfarbe des Rumpfs übergehen (keine Kante an Schulter und Keule)
        if (!far && yy > 0.5) {
          const bc: RGB = [0, 0, 0];
          bodyColor(S, z0 / H, x > 0 ? -0.15 : Math.PI + 0.15, bc);
          mixInto(out, bc, smoothstep(0.5, 0.75, yy) * (Math.cos(a) * Math.sign(x) > -0.3 ? 0.85 : 0.4));
        }
        if (S.rodent && yy < 0.18) setRGB(out, C.skin);
        // dunkler Strich vorn an den Vorderläufen (Wolf)
        if (!far && front && M.legStripe > 0 && Math.sin(a) > 0.6 && yy > 0.12 && yy < 0.5) mixInto(out, scaleRGB(C.back, 0.75), M.legStripe * smoothstep(0.6, 0.9, Math.sin(a)) * smoothstep(0.12, 0.2, yy) * smoothstep(0.5, 0.38, yy));
      },
    });
    legSmps.push({ smp: new LoftSampler(secs, v3(0, 0, 1), legRad), front, x });
    // Pfote
    const pb = R[idx[3]];
    const gk = Math.pow(S.girth, 0.6);
    const pc = v3(pb.x, 0.032 * H, pb.z + (S.rodent && !front ? 0.06 : 0.025) * H);
    const pl = (S.rodent && !front ? 0.12 : S.rodent ? 0.06 : 0.055) * H;
    const pawCol = S.rodent ? C.skin : mix(C.belly, C.side, 0.3);
    if (S.rodent) mb.surface = SURF.skin;
    mb.ellipsoid(pc, (S.rodent ? 0.05 : 0.044) * H * gk, 0.03 * H, pl, far ? 3 : 4, far ? 6 : 8, { group: S.rodent && !far ? G_SCALES : G_MATTE, color: pawCol, skin: skin1(idx[3]) });
    if (far) {
      mb.surface = SURF.fur;
      continue;
    }
    for (let q = 0; q < 4; q++) {
      const tx = (q - 1.5) * (S.rodent ? 0.025 : 0.022) * H * gk;
      const tp = v3(pc.x + tx, 0.022 * H, pc.z + pl * 0.85 - Math.abs(q - 1.5) * 0.008 * H);
      mb.surface = S.rodent ? SURF.skin : SURF.fur;
      mb.ellipsoid(tp, 0.014 * H, 0.016 * H, 0.018 * H, 3, 5, { group: S.rodent ? G_SCALES : G_MATTE, color: S.rodent ? C.skin : mix(C.belly, C.side, 0.4), skin: skin1(idx[3]) });
      mb.surface = SURF.horn;
      const c0 = tp.clone().add(v3(0, 0.002 * H, 0.012 * H)), c1 = tp.clone().add(v3(0, -0.012 * H, 0.03 * H));
      mb.sweep(fine ? [c0, c0.clone().lerp(c1, 0.5).add(v3(0, 0.003 * H, 0)), c1] : [c0, c1], fine ? [[0.0055 * H, 0.0045 * H], [0.004 * H, 0.0032 * H], [0.0008 * H, 0.0008 * H]] : [[0.005 * H, 0.004 * H], [0.001 * H, 0.001 * H]], fine ? 5 : 4, { group: G_METAL, color: C.claw, skin: skin1(idx[3]), capStart: fine });
      if (fine) {
        // Zehenballen (dunkel, Unterseite)
        mb.surface = SURF.skin;
        mb.ellipsoid(tp.clone().add(v3(0, -0.012 * H, -0.002 * H)), 0.01 * H, 0.006 * H, 0.011 * H, 2, 5, { group: G_SCALES, color: S.rodent ? mix(C.skin, C.mouth, 0.3) : rgb('#2a2220'), skin: skin1(idx[3]) });
      }
    }
    if (fine) {
      // Hauptballen und (vorn) Afterkralle
      mb.surface = SURF.skin;
      mb.ellipsoid(v3(pc.x, 0.012 * H, pc.z + pl * 0.15), 0.026 * H * gk, 0.008 * H, 0.022 * H, 2, 6, { group: G_SCALES, color: S.rodent ? mix(C.skin, C.mouth, 0.3) : rgb('#2a2220'), skin: skin1(idx[3]) });
      if (front && !S.rodent) {
        mb.surface = SURF.horn;
        const dc = v3(pc.x - Math.sign(pc.x) * 0.03 * H * gk, 0.075 * H, pc.z - 0.005 * H);
        mb.sweep([dc, dc.clone().add(v3(0, -0.012 * H, 0.012 * H))], [[0.004 * H, 0.004 * H], [0.0008 * H, 0.0008 * H]], 4, { group: G_METAL, color: C.claw, skin: skin1(idx[2]), capStart: true });
      }
    }
    mb.surface = SURF.fur;
  }

  // ── Schwanz
  let tailSmp: LoftSampler | null = null;
  {
    const p0 = R[T1].clone();
    const end = v3(p0.x, p0.y, S.bones.tailEnd[2] * H);
    const radii = rowsFor(S.tailR.map((r) => [r]), k).map((r) => r[0]);
    const n = radii.length;
    const secs: Section[] = [];
    for (let q = 0; q < n; q++) {
      const t = q / (n - 1);
      const c = p0.clone().lerp(end, t);
      const z = c.z;
      let sk: SkinW;
      if (z > R[T2].z) sk = skin2(T1, T2, smoothstep(R[T1].z, R[T2].z, z) * 0.7);
      else if (z > R[T3].z) sk = skin2(T2, T3, smoothstep(R[T2].z, R[T3].z, z));
      else sk = skin1(T3);
      if (q === 0) sk = skin2(PELVIS, T1, 0.5);
      const r = Math.max(0, radii[q]) * H;
      secs.push({ c, ru: r, up: r, down: r, skin: sk });
    }
    if (!S.tailFur) mb.surface = SURF.scales;
    const tailRad = (i: number, a: number) => (S.tailFur && i > 0 && i < n - 1 ? shag(0.18, i / k, a, 9) : 1);
    loft(mb, secs, S.tailFur ? qd.tailSeg : Math.max(5, Math.round(qd.tailSeg * 0.6)), {
      group: S.tailFur ? G_MATTE : G_SCALES,
      uvTile: S.tailFur ? 0.06 * Math.max(0.6, H) : 0.03,
      radius: tailRad,
      color: (i, a, out) => {
        const t = i / (n - 1);
        if (!S.tailFur) {
          setRGB(out, i === 0 ? C.side : mix(C.skin, C.tailTip, t));
          // Schuppenringe
          if (fine) scaleInto(out, 0.9 + 0.1 * Math.cos(t * 120));
          return;
        }
        dorsal(a, C.back, C.side, C.belly, out);
        if (t >= 0.66) mixInto(out, C.tailTip, t > 0.97 ? 1 : 0.6 * smoothstep(0.66, 0.8, t));
        // dunkler Fleck oben (Violdrüse)
        if (M.tailSpot > 0 && !far && Math.sin(a) > 0.4 && Math.abs(t - 0.22) < 0.07) mixInto(out, C.tailTip, M.tailSpot);
        scaleInto(out, 1 + 0.07 * Math.sin(a * 19 + t * 23));
      },
    });
    mb.surface = SURF.fur;
    if (S.tailFur) tailSmp = new LoftSampler(secs, v3(0, 1, 0), tailRad);
  }

  // ── Fell-Strähnen (nur Feinstufe): Krause, Rückenkamm, Flanken, Brust, Wangen, Hosen, Schwanz
  if (fine) {
    const H2 = H;
    const zOf = (t: number) => {
      const i = Math.min(bodyRows.length - 2, Math.floor(t));
      return bodyRows[i][0] + (bodyRows[i + 1][0] - bodyRows[i][0]) * (t - i);
    };
    // Wurzel wie der Untergrund, Spitzen auf dem Rücken dunkler (Wildfärbung), am Bauch heller
    const bc = (tip: boolean) => (t: number, a: number): RGB => {
      const o: RGB = [0, 0, 0];
      bodyColor(S, zOf(t), a, o);
      if (!tip) return scaleRGB(o, 0.96);
      return scaleRGB(o, Math.sin(a) > 0.3 && !S.rodent ? 0.78 : 1.12);
    };
    const bsm = new LoftSampler(bodySecs, undefined, bodyRad);
    const ut = 0.07 * Math.max(0.6, H);
    const tz = (zr: number) => rowT(bodyRows, zr);
    const sh = S.rodent ? 0.5 : 1;
    const dens = S.rodent ? 1.6 : 1;
    // Rücken (Kamm) – Strähnen nach hinten
    furPatch(mb, bsm, { t0: tz(-0.6), t1: tz(S.rodent ? 0.35 : 0.4), a0: Math.PI / 2 - 0.85, a1: Math.PI / 2 + 0.85, count: Math.round(90 * dens), len: 0.085 * H2 * sh * (1 + 0.4 * M.hackles), w: 0.02 * H2, flow: -1, droop: 0.25, lift: 0.3, uvTile: ut, base: bc(false), tip: bc(true), salt: 3, lenFn: (_t, a) => 1 - 0.4 * Math.abs(Math.cos(a)) });
    // Flanken – kurz, hängend
    for (const side of [0, Math.PI]) {
      furPatch(mb, bsm, { t0: tz(-0.55), t1: tz(0.3), a0: side - 0.75, a1: side + 0.55, count: Math.round(42 * dens), len: 0.065 * H2 * sh, w: 0.019 * H2, flow: -1, droop: 0.65, uvTile: ut, base: bc(false), tip: bc(true), salt: 5 + side });
    }
    if (!S.rodent) {
      // Brust und Kehle – nach unten
      furPatch(mb, bsm, { t0: tz(0.1), t1: tz(0.4), a0: -Math.PI / 2 - 0.9, a1: -Math.PI / 2 + 0.9, count: 50, len: 0.1 * H2, w: 0.022 * H2, flow: -1, droop: 1.2, lift: 0.3, uvTile: ut, base: bc(false), tip: bc(true), salt: 8 });
      // Halskrause rundum (sitzt auf der Krause)
      if (ruffSmp) {
        const rk = 0.6 + 0.6 * S.ruff;
        furPatch(mb, ruffSmp, { t0: 0.4, t1: ruffSmp.rows - 1.2, a0: -Math.PI, a1: Math.PI, count: Math.round(105 * rk), len: 0.11 * H2 * rk, w: 0.026 * H2, flow: -1, droop: 0.55, lift: 0.34, uvTile: ut, base: (t, a) => { const o: RGB = [0, 0, 0]; bodyColor(S, ruffSmp!.secs[Math.round(t)].c.z / H, a, o); return scaleRGB(o, 0.97); }, tip: (t, a) => { const o: RGB = [0, 0, 0]; bodyColor(S, ruffSmp!.secs[Math.round(t)].c.z / H, a, o); return scaleRGB(mix(o, C.mane, 0.3 * M.mane), Math.sin(a) > 0.4 ? 0.85 : 1.12); }, salt: 11 });
      }
      // Wangen – nach hinten abstehend
      const t0 = rowT(headRows, (R[HEAD].z / H) - 0.03), t1 = rowT(headRows, snoutZ / H + 0.01);
      for (const side of [-0.25, Math.PI + 0.25]) {
        furPatch(mb, headSmp, { t0, t1, a0: side - 0.5, a1: side + 0.35, count: 24, len: 0.065 * H2, w: 0.02 * H2, flow: -1, droop: 0.3, lift: 0.35, uvTile: ut, base: mix(C.side, C.muzzle, 0.3), tip: scaleRGB(C.muzzle, 1.05), salt: 13 + side });
      }
    }
    // Hosen der Hinterläufe und Federn hinter den Vorderläufen
    for (const L of legSmps) {
      const back = -Math.PI / 2;
      const n = L.smp.rows;
      // Schulter/Keule außen: Übergang Rumpf → Bein
      if (!S.rodent) {
        const outer = L.x > 0 ? 0 : Math.PI;
        const tc: RGB = [0, 0, 0];
        bodyColor(S, (L.front ? R[CHEST].z : R[PELVIS].z) / H, L.x > 0 ? -0.15 : Math.PI + 0.15, tc);
        furPatch(mb, L.smp, { t0: 0.15, t1: n * 0.28, a0: outer - 1.3, a1: outer + 1.3, count: 12, len: 0.06 * H2, w: 0.02 * H2, flow: 1, droop: 0.4, uvTile: ut, base: scaleRGB(tc, 0.97), tip: scaleRGB(tc, 1.08), salt: 29 + L.x });
      }
      if (!L.front) furPatch(mb, L.smp, { t0: 0.3, t1: n * 0.42, a0: back - 1.0, a1: back + 1.0, count: Math.round(28 * dens), len: 0.075 * H2 * sh, w: 0.02 * H2, flow: 1, droop: 0.6, uvTile: ut, base: mix(C.side, C.belly, 0.2), tip: mix(C.side, C.belly, 0.55), salt: 17 + L.x });
      else if (!S.rodent) furPatch(mb, L.smp, { t0: n * 0.15, t1: n * 0.45, a0: back - 0.6, a1: back + 0.6, count: 12, len: 0.055 * H2, w: 0.018 * H2, flow: 1, droop: 0.5, uvTile: ut, base: mix(C.side, C.belly, 0.3), tip: mix(C.side, C.belly, 0.6), salt: 19 + L.x });
    }
    // Schwanz – buschig, zur Spitze hin
    if (tailSmp) {
      const n = tailSmp.rows;
      furPatch(mb, tailSmp, { t0: 0.6, t1: n - 1.3, a0: -Math.PI, a1: Math.PI, count: 90, len: 0.12 * H2, w: 0.026 * H2, flow: 1, droop: 0.15, lift: 0.38, uvTile: ut, base: (t, a) => { const o: RGB = [0, 0, 0]; dorsal(a, C.back, C.side, C.belly, o); if (t / (n - 1) > 0.66) mixInto(o, C.tailTip, 0.6); return scaleRGB(o, 0.97); }, tip: (t, a) => { const o: RGB = [0, 0, 0]; dorsal(a, C.back, C.side, C.belly, o); if (t / (n - 1) > 0.6) mixInto(o, C.tailTip, 0.85); return scaleRGB(o, 1.08); }, salt: 23, lenFn: (t) => 0.55 + 0.6 * Math.sin(Math.min(1, t / (n - 1)) * Math.PI * 0.85) });
    }
  }

  if (far) mergeFarGroups(mb);
  const geo = mb.build();
  const ext = Math.max(1.3 * H, Math.abs(S.bones.tailEnd[2]) * H);
  geo.boundingSphere = new THREE.Sphere(v3(0, 0.6 * H, 0), ext * 1.6 + 0.3);
  geo.boundingBox = new THREE.Box3(v3(-ext, -0.2, -ext - 0.3), v3(ext, 1.6 * H + 0.3, ext + 0.3));
  return geo;
}

/** Nur Geometrie bauen (Tests, Budgetprüfung): Dreiecke und Materialgruppen je Stufe */
export function quadrupedGeometry(kind: 'wolf' | 'dire_wolf' | 'worg' | 'rat', tier: DetailTier): THREE.BufferGeometry {
  const S = SPECS[kind]();
  return buildGeometry(S, buildRig(S), tier);
}

// ───────────────────────────── Kreatur ─────────────────────────────

interface Params {
  crouch: number;
  lie: number;
  side: number;
  headDown: number;
  tailTuck: number;
  tailUp: number;
  jaw: number;
  earsBack: number;
  tremble: number;
  struggle: number;
  eyes: number;
}

const _t = new THREE.Vector3();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _d = new THREE.Vector3();
const _pole = new THREE.Vector3();

export class Quadruped extends ProcCreature {
  readonly kind: MonsterModelKind;
  private S: QuadSpec;
  private phase = 0;
  private P: Params = { crouch: 0, lie: 0, side: 0, headDown: 0, tailTuck: 0, tailUp: 0, jaw: 0, earsBack: 0, tremble: 0, struggle: 0, eyes: 1 };
  private sideSign: number;
  private restDirs: THREE.Vector3[] = [];
  private earTwitch = 0;
  private earTimer = 2;
  private headOff = new THREE.Vector3();
  private muzzleOff = new THREE.Vector3();

  constructor(kind: 'wolf' | 'dire_wolf' | 'worg' | 'rat', seed: number) {
    super(seed);
    this.kind = kind;
    const S = SPECS[kind]();
    this.S = S;
    const rig = buildRig(S);
    const tint = new THREE.Color(1, 1, 1).multiplyScalar(0.94 + 0.12 * ((seed * 7.31) % 1));
    this.init('quad:' + kind, rig, (tier) => buildGeometry(S, rig, tier), 'fur', tint);
    const H = S.H;
    this.dims = { height: (S.head[2][1] + S.head[2][3]) * H, radius: Math.max(0.25, (S.rodent ? 0.45 : 0.55) * H * (S.rodent ? 1.2 : 1)), eyeHeight: S.bones.eyes[1] * H };
    this.sideSign = seed % 1 < 0.5 ? 1 : -1;
    for (let i = 0; i < rig.n; i++) {
      const p = rig.parent[i];
      this.restDirs.push(p >= 0 ? rig.rest[i].clone().sub(rig.rest[p]).normalize() : new THREE.Vector3(0, 1, 0));
    }
    const hb = S.bones.head;
    this.headOff.set(0, (S.head[2][1] - hb[1]) * H, (S.head[2][0] - hb[2]) * H);
    this.muzzleOff.set(0, (S.nose[1] - hb[1] - 0.03) * H, (S.nose[2] - hb[2]) * H);
    this.snapState();
    this.update(0, { speed: 0, running: false, combat: false });
  }

  protected timing(action: CreatureAction): ActionTiming {
    const r = this.S.rodent;
    switch (action) {
      case 'attack':
        return r ? { dur: 0.55, impact: 0.27 } : { dur: 0.75, impact: 0.36 };
      case 'attack2':
        return r ? { dur: 0.6, impact: 0.3 } : { dur: 1.05, impact: 0.58 };
      case 'hit':
        return { dur: 0.45, impact: 0.03 };
      case 'dodge':
        return { dur: 0.5, impact: 0.15 };
      case 'death':
        return { dur: 1.3, impact: 0.78 };
      default:
        // Heulen/Fauchen (auch als Ersatz für Fernkampf- und Zauberaktionen)
        return r ? { dur: 1.0, impact: 0.35 } : { dur: 1.8, impact: 0.5 };
    }
  }

  protected snapState(): void {
    const t = this.targets();
    Object.assign(this.P, t);
  }

  private targets(): Params {
    const t: Params = { crouch: 0, lie: 0, side: 0, headDown: 0, tailTuck: 0, tailUp: 0, jaw: 0, earsBack: 0, tremble: 0, struggle: 0, eyes: 1 };
    const c = this.combatW;
    t.crouch = 0.28 * c;
    t.headDown = 0.35 * c;
    t.jaw = 0.16 * c;
    t.earsBack = 0.5 * c;
    t.tailUp = 0.5 * c;
    if (this.dead) {
      return { ...t, side: 1, eyes: 0, jaw: 0.25, crouch: 0, headDown: 0, tailUp: 0, earsBack: 0.3 };
    }
    switch (this.status) {
      case 'asleep':
        return { ...t, lie: 1, headDown: 1, eyes: 0, jaw: 0, tailUp: 0, crouch: 0, earsBack: 0.3 };
      case 'prone':
        return { ...t, side: 1, jaw: 0.2, struggle: 0.25 };
      case 'frightened':
        return { ...t, crouch: 0.65, tailTuck: 1, earsBack: 1, headDown: 0.5, tremble: 1, tailUp: 0, jaw: 0.05 };
      case 'restrained':
        return { ...t, crouch: 0.5, struggle: 1, jaw: 0.35, earsBack: 0.7 };
      default:
        return t;
    }
  }

  protected headBone() {
    return { bone: HEAD, offset: this.headOff };
  }

  protected muzzleBone() {
    return { bone: HEAD, offset: this.muzzleOff };
  }

  protected pose(dt: number, _input: CreatureUpdateInput): void {
    const S = this.S;
    const H = S.H;
    const rig = this.rig;
    const t = this.time;
    // ── Zustandsparameter
    const tg = this.targets();
    const P = this.P;
    for (const k of Object.keys(P) as (keyof Params)[]) P[k] = damp(P[k], tg[k], k === 'side' ? 3 : 4.5, dt);
    // ── Aktion
    const A = this.act;
    const u = A ? Math.min(1, A.t / A.dur) : 0;
    const kind = A?.kind;
    let lunge = 0, crouchA = 0, jawA = 0, leap = 0, flinch = 0, dodge = 0, howl = 0, pounceUp = 0, frontLift = 0;
    let deathSide = -1;
    if (A) {
      switch (kind) {
        case 'attack':
          crouchA = bell(u, 0, 0.3, 0.46);
          lunge = u < 0.48 ? smooth01((u - 0.3) / 0.18) : 1 - smooth01((u - 0.48) / 0.52);
          jawA = bell(u, 0.22, 0.4, 0.5);
          break;
        case 'attack2':
          if (S.rodent) {
            crouchA = bell(u, 0, 0.25, 0.45);
            lunge = u < 0.5 ? smooth01((u - 0.25) / 0.25) : 1 - smooth01((u - 0.5) / 0.5);
            jawA = bell(u, 0.3, 0.45, 0.52);
            pounceUp = bell(u, 0.3, 0.45, 0.7) * 0.5;
          } else {
            crouchA = bell(u, 0, 0.3, 0.42);
            leap = u < 0.55 ? smooth01((u - 0.34) / 0.21) : 1 - smooth01((u - 0.55) / 0.45);
            pounceUp = Math.sin(Math.PI * Math.min(1, Math.max(0, (u - 0.34) / 0.38)));
            frontLift = bell(u, 0.34, 0.5, 0.78);
            jawA = bell(u, 0.38, 0.52, 0.6);
          }
          break;
        case 'hit':
          flinch = bell(u, 0, 0.12, 1);
          break;
        case 'dodge':
          dodge = bell(u, 0, 0.35, 1);
          break;
        case 'death':
          flinch = bell(u, 0, 0.12, 0.35);
          deathSide = Math.pow(smooth01((u - 0.18) / 0.5), 1.4);
          break;
        default:
          howl = smooth01(u / 0.22) * (1 - smooth01((u - 0.82) / 0.18));
          break;
      }
    }
    const side = deathSide >= 0 ? Math.max(P.side, deathSide) : P.side;
    const eyes = deathSide >= 0 ? 1 - deathSide : P.eyes;

    // ── Gang
    const v = this.speed;
    const r = this.runB;
    const moving = Math.min(1, v / 0.3) * (1 - P.lie) * (1 - side);
    const stance = 0.65 - 0.25 * r;
    let f = (v / (H * (1.1 + 1.25 * r))) * S.cadence;
    f = Math.min(Math.max(f, 0.5 * S.cadence), 3.4 * S.cadence);
    const stride = (v * stance) / f;
    if (moving > 0.01) this.phase = (this.phase + f * dt) % 1;
    const ph = this.phase;
    const offs: Record<LegId, number> = {
      HL: 0,
      FL: 0.25 + (0.55 - 0.25) * r,
      HR: 0.5 + (0.08 - 0.5) * r,
      FR: 0.75 + (0.45 - 0.75) * r,
    };
    // Körperbewegung
    const wob = Math.cos(4 * Math.PI * ph);
    const gal = Math.sin(2 * Math.PI * ph);
    const breath = Math.sin(t * (this.combatW > 0.5 ? 5 : 2.2)) * (1 - side * 0.7);
    const tremble = P.tremble * (Math.sin(t * 41) * 0.5 + Math.sin(t * 29) * 0.5);
    const strug = P.struggle * Math.sin(t * 11);
    const sway = Math.sin(t * 1.3) * 0.02 * this.combatW;
    const lowerLie = P.lie * (S.body[6][1] - S.body[6][4] - 0.04) * H;
    let py = -P.crouch * 0.12 * H - lowerLie + moving * (-0.012 * H * (1 - r) * (0.5 - 0.5 * wob) + 0.06 * H * r * gal) + breath * 0.004 * H;
    let pz = -crouchA * 0.06 * H + lunge * (S.rodent ? 0.3 : 0.32) * H + leap * 0.55 * H - flinch * 0.07 * H;
    let px = dodge * this.sideSign * 0.28 * H + flinch * this.sideSign * 0.03 * H + strug * 0.03 * H + sway * H;
    py += -crouchA * 0.06 * H + pounceUp * 0.3 * H - flinch * 0.02 * H - dodge * 0.05 * H - howl * (S.rodent ? -0.05 : 0.12) * H + tremble * 0.006 * H;
    rig.off[PELVIS].set(px, py, pz);
    const pelvisPitch = moving * r * 0.08 * gal - pounceUp * 0.3 - howl * (S.rodent ? 0.35 : 0.22) + P.tailTuck * 0.06;
    rig.rot(PELVIS, pelvisPitch, 0, dodge * -this.sideSign * 0.12 + flinch * this.sideSign * 0.08 + strug * 0.05);
    rig.rot(SPINE, moving * r * 0.12 * Math.sin(2 * Math.PI * ph + Math.PI / 2) + P.crouch * 0.04, 0, 0);
    rig.rot(CHEST, -moving * r * 0.1 * Math.sin(2 * Math.PI * ph + Math.PI / 2) - lunge * 0.12 - frontLift * 0.2 + crouchA * 0.08 + breath * 0.012, sway * 0.5, 0);

    // ── Beine
    for (const id of LEG_IDS) {
      const idx = LEGS[id];
      const front = id[0] === 'F';
      const L = id[1] === 'L';
      const rp = rig.rest[idx[3]];
      const u2 = (ph + offs[id]) % 1;
      let fz = rp.z, fy = rp.y, fx = rp.x * (front ? 1 + 0.2 * this.combatW : 1);
      let toe = 0;
      if (moving > 0.01) {
        if (u2 < stance) {
          const tt = u2 / stance;
          fz += (stride / 2 - stride * tt) * moving;
        } else {
          const tt = (u2 - stance) / (1 - stance);
          const e = tt - Math.sin(2 * Math.PI * tt) / (2 * Math.PI);
          fz += (-stride / 2 + stride * e) * moving;
          fy += Math.sin(Math.PI * tt) * (0.1 + 0.12 * r) * H * moving;
          toe = Math.sin(Math.PI * tt) * 0.9 * moving;
        }
      }
      // Aktionen
      if (front) {
        fz += lunge * 0.22 * H + leap * 0.48 * H;
        fy += frontLift * 0.32 * H;
        fz -= howl * (S.rodent ? 0.02 : 0.04) * H;
        toe += frontLift * 0.6;
      } else {
        fz += lunge * 0.06 * H + leap * 0.3 * H;
      }
      fx += (dodge * this.sideSign * 0.22 + flinch * this.sideSign * 0.02) * H;
      fy += Math.max(0, Math.sin(t * 13 + rp.x * 40 + rp.z * 17)) * 0.06 * H * P.struggle;
      fy += dodge * Math.max(0, Math.sin(u * Math.PI * 2.4)) * 0.05 * H;
      // Liegen (Brustlage): Vorderläufe nach vorn, Hinterläufe angewinkelt
      if (P.lie > 0.001) {
        const lz = front ? rp.z + 0.24 * H : rp.z + 0.08 * H;
        const lx = rp.x * (front ? 1.0 : 1.7);
        fz += (lz - fz) * P.lie;
        fx += (lx - fx) * P.lie;
        fy += (0.035 * H - fy) * P.lie;
      }
      // Seitenlage: Beine locker (vor dem Abrollen im Körperraum)
      if (side > 0.001) {
        const bodyY = (front ? rig.rest[CHEST].y : rig.rest[PELVIS].y) + py;
        const limpY = bodyY - (front ? 0.55 : 0.5) * H;
        const limpZ = rp.z + (front ? 0.18 : -0.2) * H + Math.sin(t * 3 + rp.z * 9) * 0.04 * H * (this.dead ? 0 : P.struggle * 4);
        fx += (rp.x * 1.15 - fx) * side;
        fy += (limpY - fy) * side;
        fz += (limpZ - fz) * side;
        toe += side * 0.5;
      }
      _t.set(fx, fy, fz);
      this.solveLeg(idx, front, L, _t, toe, P.lie, side);
    }

    // ── Hals, Kopf, Kiefer
    const lookW = (1 - side) * (1 - P.lie * 0.7);
    const neckPitch = P.headDown * 0.28 - lunge * 0.3 - howl * (S.rodent ? 0.3 : 0.65) + crouchA * 0.2 + flinch * 0.25 + moving * (r * 0.1 - 0.04 * gal * r) + P.lie * 0.35 + frontLift * 0.1;
    rig.rot(NECK, neckPitch, this.lookYaw * 0.45 * lookW, 0);
    const headPitch = -P.headDown * 0.05 + lunge * 0.12 - howl * (S.rodent ? 0.2 : 0.38) + this.lookPitch * 0.8 * lookW - P.lie * 0.15 + side * 0.25 - frontLift * 0.1 + tremble * 0.02;
    rig.rot(HEAD, headPitch, this.lookYaw * 0.5 * lookW + tremble * 0.03 + strug * 0.1, side * 0.2 * this.sideSign);
    const pant = this.combatW * 0.06 * Math.max(0, Math.sin(t * 6)) * (1 - side);
    rig.rot(JAW, Math.min(0.85, (P.jaw + pant + jawA * 0.95 + flinch * 0.5 + howl * (S.rodent ? 0.6 : 0.55)) * 0.75), 0, 0);
    // Ohren
    this.earTimer -= dt;
    if (this.earTimer <= 0) {
      this.earTimer = 1.5 + ((this.seed * 13 + t) % 3);
      this.earTwitch = 1;
    }
    this.earTwitch = Math.max(0, this.earTwitch - dt * 5);
    const earB = -(P.earsBack + flinch * 0.6) * 0.8 + howl * 0.2;
    rig.rot(EAR_L, earB + this.earTwitch * 0.25, 0, -0.1 - P.earsBack * 0.25);
    rig.rot(EAR_R, earB, 0, 0.1 + P.earsBack * 0.25);
    // Augen (Lidschluss)
    rig.scale[EYES].setScalar(Math.max(0.02, eyes));

    // ── Schwanz
    const wag = Math.sin(t * (this.combatW > 0.5 ? 2 : 1.6) + this.seed * 7);
    if (S.rodent) {
      const sw = Math.sin(t * 2.2 + this.seed * 5);
      rig.rot(T1, -0.35 + P.tailUp * 0.25 - pelvisPitch, sw * 0.15, 0);
      rig.rot(T2, 0.25, sw * 0.3 + moving * Math.sin(2 * Math.PI * ph) * 0.2, 0);
      rig.rot(T3, 0.08, sw * 0.4, 0);
    } else {
      const down = -0.95 + P.tailUp * 0.75 + moving * r * 0.55 - P.tailTuck * 0.65 + howl * -0.2;
      const curl = P.lie * 1.2 * this.sideSign;
      rig.rot(T1, down - pelvisPitch, wag * 0.18 * (1 - P.tailUp * 0.6) * (1 - P.tailTuck) + curl * 0.4, 0);
      rig.rot(T2, -0.15 - P.tailTuck * 0.5 + moving * r * 0.1, wag * 0.22 * (1 - P.tailTuck) + curl * 0.5, 0);
      rig.rot(T3, 0.12 - P.tailTuck * 0.3, wag * 0.25 + curl * 0.4, 0);
    }

    // ── Seitenlage (tot / niedergeworfen): ganze Figur um die Längsachse abrollen
    if (side > 0.001) {
      const roll = side * (Math.PI / 2) * this.sideSign;
      const yp = rig.rest[CHEST].y * 0.5 + rig.rest[PELVIS].y * 0.5;
      const half = S.body[7][2] * H * 0.95;
      const drop = (yp - half) * smooth01(side);
      _q.setFromAxisAngle(_d.set(0, 0, 1), roll);
      _p.set(0, yp, 0).applyQuaternion(_q);
      rig.q[ROOT].copy(_q);
      rig.off[ROOT].set(-_p.x, yp - _p.y - drop, 0);
    }
  }

  /** Bein-IK: Pfotengelenk an (x, y, z); Fußwurzel und Pfote ausgerichtet */
  private solveLeg(idx: readonly number[], front: boolean, left: boolean, paw: THREE.Vector3, toe: number, lie: number, side: number): void {
    const rig = this.rig;
    const len = rig.rest[idx[2]].distanceTo(rig.rest[idx[3]]);
    // Richtung Fußwurzel → Pfote (vorn fast senkrecht, hinten schräg nach vorn)
    if (front) _d.set(0, -0.98, 0.18 + 0.5 * lie);
    else _d.set(0, -0.86 + 0.75 * lie, 0.5 + 0.4 * lie);
    if (side > 0) _d.lerp(_p.set(0, -0.7, front ? 0.7 : -0.5), side);
    _d.normalize();
    const joint = _t.copy(paw).addScaledVector(_d, -len);
    // Knie/Ellenbogen: vorn nach hinten, hinten nach vorn; leicht nach außen
    _pole.set(left ? 0.15 : -0.15, 0, front ? -1 : 1);
    rig.ik2(idx[0], idx[1], idx[2], joint, _pole);
    _q.setFromUnitVectors(this.restDirs[idx[3]], _d);
    rig.setWorldRot(idx[2], _q);
    // Pfote flach mit Zehenspiel
    _q.setFromAxisAngle(_p.set(1, 0, 0), toe * 0.9 + lie * (front ? 0 : 0.3));
    rig.setWorldRot(idx[3], _q);
  }
}
