import * as THREE from 'three';
import { G_GLOW, G_MATTE, G_METAL, G_SCALES, MeshBuilder, SURF, mix, rgb, scaleRGB, skin1, skin2, smoothstep, v3, type RGB, type SkinW } from '../character/meshBuilder';
import { fbm3 } from '../animals/noise';
import type { P3, Shape } from '../animals/implicit';
import type { CreatureRig } from './rig';
import type { DetailTier } from './detail';
import { mergeFarGroups, mixInto, scaleInto, setRGB } from './geom';
import { LimbSet, addSkin, cellOf, fieldOf, furOnSkin, mainMat, takeSculpt, type P4, type SculptPart, type SkinPoint } from './sculpt';
import { CHEST, EAR_L, EAR_R, EYES, HEAD, JAW, LEGS, LEG_IDS, NECK, PELVIS, SPINE, T1, T2, T3, canineHead, type QuadSpec } from './quadruped_spec';

/**
 * Körper der Vierbeiner (Version 3.1): Rumpf, Hals, Läufe und Rute als eine durchgehende Oberfläche mit Muskeln,
 * dazu ein feiner aufgelöster Kopf mit Augenhöhlen und Lefzen, beweglicher Unterkiefer und einzeln geformte Pfoten.
 * Darüber liegt Fell aus Strähnen, die dem Haarstrich folgen.
 */

const FL = LEGS.FL, FR = LEGS.FR, HL = LEGS.HL, HR = LEGS.HR;

// ───────────────────────────── Formen ─────────────────────────────

function canineTrunk(S: QuadSpec, tier: DetailTier): Shape {
  const g = S.girth, H = S.H;
  const lx = S.bones.fl[0][0];
  const L = new LimbSet(H);
  const c = (pts: P4[]): P4[] => pts.map(([x, y, z, r]) => [x, y, z, r * g]);
  // Rumpf: tiefe Brust, eingezogene Flanke, runde Kruppe
  L.chain(c([[0, 0.79, -0.52, 0.112], [0, 0.79, -0.38, 0.13], [0, 0.785, -0.16, 0.122], [0, 0.745, 0.06, 0.158], [0, 0.725, 0.24, 0.178], [0, 0.745, 0.38, 0.15]]), [PELVIS, PELVIS, SPINE, CHEST, CHEST], 'coat', { sx: 0.8, k: 0.08 });
  // Rückenlinie mit Widerrist; Buckel bei Schreckenswolf und Worg
  L.chain(c([[0, 0.845, 0.34, 0.082], [0, 0.862, 0.2, 0.076], [0, 0.858, -0.02, 0.05]]), [CHEST, SPINE], 'coat', { sx: 0.9, k: 0.09 });
  if (S.hump > 0) L.chain([[0, 0.85 + 0.05 * S.hump, 0.3, 0.1 * g], [0, 0.85 + 0.035 * S.hump, 0.12, 0.07 * g]], [CHEST], 'coat', { sx: 0.95, k: 0.1 });
  // Hals und Kragen
  L.chain(c([[0, 0.79, 0.4, 0.14], [0, 0.89, 0.54, 0.118]]), [CHEST], 'coat', { sx: 0.84, k: 0.08 });
  L.chain([[0, 0.89, 0.54, 0.118 * g], [0, 0.985, 0.655, 0.098 * S.head]], [NECK], 'coat', { sx: 0.88, k: 0.07 });
  const rf = 0.06 + 0.07 * S.ruff;
  L.chain(c([[0, 0.69, 0.4, rf + 0.02], [0, 0.79, 0.52, rf + 0.01]]), [CHEST], 'ruff', { sx: 0.95, k: 0.09 });
  L.chain([[0, 0.79, 0.52, (rf + 0.005) * g], [0, 0.91, 0.62, rf]], [NECK], 'ruff', { sx: 1, k: 0.08 });
  // Vorderläufe: Schulterblatt, Oberarm, Ellenbogen, Unterarm, Mittelfuß
  const t = 0.72 + 0.28 * g;
  const f = S.bones.fl, h = S.bones.hl;
  L.pair([[lx * 0.55, 0.8, 0.24, 0.085 * g], [lx * 0.95, 0.68, 0.345, 0.082 * g]], CHEST, CHEST, 'coat', { k: 0.08 });
  L.pair([[lx, 0.67, 0.34, 0.08 * g], [lx, 0.55, 0.292, 0.062 * t], [lx, 0.45, 0.268, 0.046 * t]], FL[0], FR[0], 'coat', { k: 0.055 });
  L.pair([[lx, 0.45, 0.27, 0.046 * t], [lx * 0.99, 0.33, 0.297, 0.036 * t], [lx * 0.97, 0.15, 0.332, 0.0265 * t]], FL[1], FR[1], 'leg', { k: 0.03 });
  L.pair([[f[2][0], 0.135, 0.336, 0.031 * t], [f[3][0], 0.07, 0.343, 0.028 * t]], FL[2], FR[2], 'leg', { k: 0.02 });
  // Hinterläufe: Keule, Knie, Unterschenkel, Fersenbein, Mittelfuß
  L.pair([[lx * 0.55, 0.8, -0.45, 0.11 * g], [lx * 0.9, 0.7, -0.42, 0.108 * g]], PELVIS, PELVIS, 'coat', { k: 0.08 });
  L.pair([[lx, 0.7, -0.415, 0.106 * g], [lx * 1.03, 0.59, -0.352, 0.083 * g], [lx * 1.05, 0.49, -0.302, 0.054 * t]], HL[0], HR[0], 'coat', { k: 0.06 });
  L.pair([[lx * 1.05, 0.5, -0.31, 0.056 * t], [lx * 1.03, 0.4, -0.392, 0.044 * t], [lx * 1.01, 0.25, -0.522, 0.0315 * t]], HL[1], HR[1], 'leg', { k: 0.045 });
  L.pair([[h[2][0], 0.24, -0.545, 0.0305 * t], [h[2][0], 0.18, -0.516, 0.0275 * t], [h[3][0], 0.07, -0.463, 0.0275 * t]], HL[2], HR[2], 'leg', { k: 0.025 });
  // Rute
  const tl = 0.8 + 0.2 * g;
  L.chain([[0, 0.825, -0.55, 0.045 * tl], [0, 0.82, -0.64, 0.05 * tl], [0, 0.82, -0.78, 0.066 * tl], [0, 0.82, -0.94, 0.07 * tl], [0, 0.82, -1.06, 0.048 * tl], [0, 0.82, -1.17, 0.012]], [T1, T1, T2, T3, T3], 'tail', { k: 0.045 });
  if (tier === 0) pawLimbs(S, L, false);
  const amp = 0.012 * S.fur * H;
  const q = 1 / H;
  const relief = (x: number, y: number, z: number, mat: string): number => {
    if (mat === 'leg' || mat === 'paw') return 0;
    return amp * (mat === 'ruff' || mat === 'tail' ? 1.6 : 1) * (fbm3(x * q * 26, y * q * 20, z * q * 11) - 0.5) * 1.6;
  };
  return L.shape({ floor: 0, relief: tier === 0 ? undefined : relief });
}

function pawLimbs(S: QuadSpec, L: LimbSet, toes: boolean): void {
  const f = S.bones.fl, h = S.bones.hl;
  if (S.rodent) {
    for (const front of [true, false]) {
      const [x, , z] = front ? f[3] : h[3];
      const a = front ? FL : HL, b = front ? FR : HR;
      const len = front ? 0.07 : 0.2;
      L.pair([[x, 0.05, z - 0.02, 0.034], [x, 0.034, z + len, 0.034]], a[3], b[3], 'paw', { sx: 1.15, k: 0.02 });
      if (toes) for (let q = 0; q < 4; q++) {
        const u = q - 1.5;
        L.pair([[x + u * 0.022, 0.03, z + len, 0.016], [x + u * 0.036, 0.022, z + len + 0.085 - Math.abs(u) * 0.014, 0.0135]], a[3], b[3], 'paw', { k: 0.008 });
      }
    }
    return;
  }
  const t = 0.72 + 0.28 * S.girth;
  for (const front of [true, false]) {
    const [x, , z] = front ? f[3] : h[3];
    const a = front ? FL : HL, b = front ? FR : HR;
    const s = (front ? 1 : 0.9) * t;
    if (toes) L.pair([[(front ? f : h)[2][0], 0.12, front ? z - 0.006 : z - 0.035, 0.027 * t], [x, 0.065, z, 0.0265 * t]], a[2], b[2], 'leg', { k: 0.02 });
    L.pair([[x, 0.05, z, 0.032 * s], [x, 0.036, z + 0.035, 0.034 * s]], a[3], b[3], 'paw', { sx: 1.12, k: 0.02 });
    if (toes) for (let q = 0; q < 4; q++) {
      const u = q - 1.5, mid = Math.abs(u) < 1 ? 1 : 0;
      const tx = x + u * 0.021 * s;
      L.pair([[tx, 0.04, z + 0.045 * s, 0.0165 * s], [tx + u * 0.0035, 0.029, z + (0.068 + 0.012 * mid) * s, 0.0165 * s], [tx + u * 0.004, 0.018, z + (0.08 + 0.013 * mid) * s, 0.012 * s]], a[3], b[3], 'paw', { k: 0.005 });
    }
  }
}

function canineHeadShape(S: QuadSpec, tier: DetailTier): Shape {
  const L = new LimbSet(S.H, canineHead(S));
  // Schädel, Stirn, Jochbein, Fang, Nasenrücken, Lefzen
  L.chain([[0, 1.035, 0.675, 0.088], [0, 1.05, 0.745, 0.08]], HEAD, 'head', { sx: 1.06, k: 0.05 });
  L.pair([[0.03, 1.078, 0.765, 0.034], [0.05, 1.07, 0.748, 0.03]], HEAD, HEAD, 'brow', { k: 0.035 });
  L.chain([[0, 1.022, 0.8, 0.054], [0, 1.0, 0.88, 0.0435], [0, 0.994, 0.962, 0.0355]], HEAD, 'muzzle', { sx: 0.88, k: 0.04 });
  L.chain([[0, 1.052, 0.8, 0.026], [0, 1.024, 0.88, 0.022], [0, 1.016, 0.962, 0.02]], HEAD, 'bridge', { sx: 0.95, k: 0.025 });
  L.pair([[0.03, 0.984, 0.82, 0.029], [0.0245, 0.975, 0.93, 0.023]], HEAD, HEAD, 'muzzle', { k: 0.018 });
  L.pair([[0.054, 1.01, 0.715, 0.056], [0.05, 0.99, 0.785, 0.035]], HEAD, HEAD, 'cheek', { k: 0.045 });
  L.chain([[0, 0.975, 0.65, 0.07], [0, 0.985, 0.7, 0.056]], HEAD, 'cheek', { sx: 1.1, k: 0.05 });
  if (S.ruff > 0) L.pair([[0.06, 0.985, 0.68, 0.04 + 0.018 * S.ruff], [0.075, 0.99, 0.635, 0.03]], HEAD, HEAD, 'cheek', { k: 0.05 });
  if (tier > 0) {
    // Augenhöhlen und Gaumen
    L.cut([[0.071, 1.05, 0.808, 0.0185]], { k: 0.016, both: true });
    L.cut([[0, 0.922, 0.73, 0.036], [0, 0.93, 0.99, 0.0285]], { sx: 1.7, k: 0.007 });
  }
  const amp = 0.004 * S.H * S.fur, q = 1 / S.H;
  return L.shape({ relief: tier === 0 ? undefined : (x, y, z, mat) => (mat === 'muzzle' || mat === 'bridge' ? 0 : amp * (fbm3(x * q * 40, y * q * 40, z * q * 16) - 0.5) * 2) });
}

function canineJaw(S: QuadSpec): Shape {
  const L = new LimbSet(S.H, canineHead(S));
  const j = S.jaw;
  L.chain([[0, 0.957, 0.735, 0.034 * j], [0, 0.95, 0.84, 0.0275 * j], [0, 0.95, 0.94, 0.021 * j]], JAW, 'jaw', { sx: 1.12, k: 0.03 });
  L.pair([[0.034, 0.965, 0.72, 0.03], [0.026, 0.953, 0.82, 0.018 * j]], JAW, JAW, 'jaw', { k: 0.025 });
  L.cut([[0, 0.998, 0.7, 0.034], [0, 0.99, 0.985, 0.0265]], { sx: 2.4, k: 0.006 });
  return L.shape();
}

function ratTrunk(S: QuadSpec, tier: DetailTier): Shape {
  const L = new LimbSet(S.H);
  L.chain([[0, 0.55, -0.68, 0.26], [0, 0.6, -0.44, 0.325], [0, 0.61, -0.14, 0.3], [0, 0.585, 0.12, 0.25], [0, 0.64, 0.3, 0.2]], [PELVIS, PELVIS, SPINE, CHEST], 'coat', { sx: 0.94, k: 0.12 });
  L.chain([[0, 0.64, 0.3, 0.19], [0, 0.73, 0.46, 0.155]], [NECK], 'coat', { sx: 0.95, k: 0.1 });
  const f = S.bones.fl, h = S.bones.hl;
  L.pair([[0.12, 0.5, 0.2, 0.13], [0.165, 0.38, 0.23, 0.09], [f[1][0], 0.28, 0.2, 0.058]], [CHEST, FL[0]], [CHEST, FR[0]], 'coat', { k: 0.08 });
  L.pair([[f[1][0], 0.28, 0.2, 0.052], [f[2][0], 0.12, 0.29, 0.034]], FL[1], FR[1], 'leg', { k: 0.03 });
  L.pair([[f[2][0], 0.115, 0.295, 0.034], [f[3][0], 0.05, 0.33, 0.032]], FL[2], FR[2], 'paw', { k: 0.02 });
  L.pair([[0.15, 0.52, -0.46, 0.2], [0.22, 0.44, -0.38, 0.17], [h[1][0], 0.34, -0.27, 0.1]], [PELVIS, HL[0]], [PELVIS, HR[0]], 'coat', { k: 0.09 });
  L.pair([[h[1][0], 0.33, -0.28, 0.085], [h[2][0], 0.16, -0.54, 0.044]], HL[1], HR[1], 'coat', { k: 0.05 });
  L.pair([[h[2][0], 0.13, -0.57, 0.038], [h[3][0], 0.06, -0.5, 0.036]], HL[2], HR[2], 'paw', { k: 0.02 });
  // kahler Schwanz
  L.chain([[0, 0.53, -0.82, 0.12], [0, 0.5, -0.97, 0.062], [0, 0.5, -1.32, 0.045], [0, 0.5, -1.8, 0.032], [0, 0.5, -2.2, 0.019], [0, 0.5, -2.42, 0.006]], [PELVIS, T1, T2, T3, T3], 'baretail', { k: 0.05 });
  if (tier === 0) pawLimbs(S, L, false);
  const q = 1 / S.H, amp = 0.028 * S.H;
  return L.shape({ floor: 0, relief: tier === 0 ? undefined : (x, y, z, mat) => (mat === 'coat' ? amp * (fbm3(x * q * 13, y * q * 13, z * q * 6) - 0.5) * 1.6 : 0) });
}

function ratHead(S: QuadSpec, tier: DetailTier): Shape {
  const L = new LimbSet(S.H);
  L.chain([[0, 0.765, 0.5, 0.15], [0, 0.765, 0.64, 0.125]], HEAD, 'head', { sx: 0.95, k: 0.07 });
  L.chain([[0, 0.745, 0.72, 0.095], [0, 0.712, 0.86, 0.064], [0, 0.693, 0.98, 0.041]], HEAD, 'muzzle', { sx: 0.95, k: 0.05 });
  L.pair([[0.07, 0.72, 0.6, 0.085], [0.05, 0.7, 0.76, 0.05]], HEAD, HEAD, 'cheek', { k: 0.05 });
  L.pair([[0.028, 0.678, 0.88, 0.036], [0.022, 0.67, 0.965, 0.03]], HEAD, HEAD, 'muzzle', { k: 0.02 });
  if (tier > 0) {
    L.cut([[0.1, 0.805, 0.745, 0.03]], { k: 0.02, both: true });
    L.cut([[0, 0.6, 0.68, 0.05], [0, 0.62, 1.02, 0.026]], { sx: 1.8, k: 0.01 });
  }
  const q = 1 / S.H, amp = 0.01 * S.H;
  return L.shape({ relief: tier === 0 ? undefined : (x, y, z, mat) => (mat === 'muzzle' ? 0 : amp * (fbm3(x * q * 20, y * q * 20, z * q * 9) - 0.5) * 2) });
}

function ratJaw(S: QuadSpec): Shape {
  const L = new LimbSet(S.H);
  L.chain([[0, 0.665, 0.66, 0.056], [0, 0.65, 0.8, 0.036], [0, 0.64, 0.91, 0.02]], JAW, 'jaw', { k: 0.03 });
  L.cut([[0, 0.735, 0.62, 0.05], [0, 0.69, 0.98, 0.036]], { sx: 2.2, k: 0.01 });
  return L.shape();
}

export function quadParts(S: QuadSpec, tier: DetailTier): SculptPart[] {
  const H = S.H, r = S.rodent ? 1.35 : 0.85 + 0.15 * S.girth;
  const parts: SculptPart[] = [
    { name: 'trunk', shape: S.rodent ? ratTrunk(S, tier) : canineTrunk(S, tier), cell: cellOf(tier, 0.074, 0.048, 0.029) * H * r, soft: (S.rodent ? 0.045 : 0.034) * H },
    { name: 'head', shape: S.rodent ? ratHead(S, tier) : canineHeadShape(S, tier), cell: cellOf(tier, 0.046, 0.0255, 0.0125) * H * (S.rodent ? 1.3 : S.head), soft: 0.02 * H },
    { name: 'jaw', shape: S.rodent ? ratJaw(S) : canineJaw(S), cell: cellOf(tier, 0.034, 0.022, 0.0125) * H * (S.rodent ? 1.2 : S.head), soft: 0.02 * H },
  ];
  if (tier > 0) {
    const L = new LimbSet(H);
    pawLimbs(S, L, true);
    parts.push({ name: 'paws', shape: L.shape({ floor: 0.001 * H }), cell: cellOf(tier, 0, 0.0215, 0.0135) * H * (S.rodent ? 1.25 : r), soft: 0.012 * H });
  }
  return parts;
}

// ───────────────────────────── Färbung ─────────────────────────────

const _c: RGB = [0, 0, 0];

function coatColor(S: QuadSpec, p: SkinPoint, out: RGB): void {
  const C = S.colors, M = S.marks, q = 1 / S.H;
  const x = p.x * q, y = p.y * q, z = p.z * q, up = p.ny;
  const n = fbm3(x * 7 + 3, y * 7, z * 5);
  const m = p.mats;
  const leg = (m.get('leg') ?? 0) + (m.get('paw') ?? 0);
  const tail = (m.get('tail') ?? 0);
  // Rücken → Flanke → Bauch, Grenzen durch Rauschen aufgelöst
  setRGB(out, C.side);
  mixInto(out, C.back, smoothstep(0.05, 0.85, up + (n - 0.5) * 0.7));
  mixInto(out, C.belly, smoothstep(0.05, 0.8, -up + (n - 0.5) * 0.4) * (S.rodent ? 0.9 : 1));
  if (M.saddle > 0) {
    const s = smoothstep(-0.25, 0.45, up + (n - 0.5) * 0.9) * smoothstep(-0.66, -0.4, z) * smoothstep(0.5, 0.2, z) * smoothstep(0.6, 0.74, y);
    mixInto(out, scaleRGB(C.back, 0.6), M.saddle * s);
  }
  if (!S.rodent) {
    // Brust und Kragen heller, Mähne silbern
    if (z > 0.3 && !leg) mixInto(out, C.belly, 0.6 * smoothstep(0.25, -0.35, up) * smoothstep(0.3, 0.45, z));
    if (M.mane > 0) mixInto(out, C.mane, M.mane * smoothstep(0.34, 0.5, z) * smoothstep(0.75, 0.1, up + (n - 0.5) * 0.6) * (1 - leg));
    if (M.brindle > 0) {
      const st = Math.sin(z * 39 + Math.abs(x) * 16 + n * 7);
      mixInto(out, scaleRGB(C.back, 0.75), 0.75 * M.brindle * smoothstep(0.25, 0.75, st) * (1 - tail));
    }
  }
  if (leg > 0) {
    // Läufe: außen Flankenfarbe, innen und unten hell, Strich vorn
    setRGB(_c, C.side);
    mixInto(_c, C.belly, Math.max(smoothstep(0.42, 0.12, y) * 0.75, 0.6 * smoothstep(0.1, 0.8, -p.nx * Math.sign(x))));
    if (M.legStripe > 0 && z > 0) mixInto(_c, scaleRGB(C.back, 0.8), M.legStripe * smoothstep(0.45, 0.95, p.nz) * smoothstep(0.12, 0.22, y) * smoothstep(0.5, 0.36, y));
    if (S.rodent) setRGB(_c, C.skin);
    mixInto(out, _c, leg);
  }
  if (tail > 0) {
    setRGB(_c, C.side);
    mixInto(_c, C.back, smoothstep(-0.2, 0.7, up));
    mixInto(_c, C.belly, 0.6 * smoothstep(0.2, 0.9, -up));
    mixInto(_c, C.tailTip, smoothstep(-0.92, -1.08, z + (n - 0.5) * 0.14));
    mixInto(out, _c, tail);
  }
  const bare = m.get('baretail') ?? 0;
  if (bare > 0) {
    setRGB(_c, mix(C.skin, C.tailTip, smoothstep(-0.9, -2.2, z)));
    // Schuppenringe
    scaleInto(_c, 0.86 + 0.2 * Math.abs(Math.sin(z * 46)));
    mixInto(out, _c, bare);
  }
  // Hautfalten und Strähnenflecken, Bauchseite im eigenen Schatten
  scaleInto(out, (0.86 + 0.28 * n) * (1 - 0.2 * Math.max(0, -up)));
}

function headColor(S: QuadSpec, eye: THREE.Vector3, p: SkinPoint, out: RGB): void {
  const C = S.colors, M = S.marks, q = 1 / S.H;
  const x = p.x * q, y = p.y * q, z = p.z * q;
  const m = p.mats;
  const n = fbm3(x * 16 + 9, y * 16, z * 11);
  const mz = m.get('muzzle') ?? 0, br = m.get('bridge') ?? 0, ch = m.get('cheek') ?? 0;
  setRGB(out, C.side);
  mixInto(out, C.back, 0.75 * smoothstep(-0.1, 0.8, p.ny + (n - 0.5) * 0.6));
  mixInto(out, C.muzzle, ch * (S.rodent ? 0.3 : 0.25 + 0.7 * M.mask) * smoothstep(0.35, -0.2, p.ny + (n - 0.5) * 0.4));
  mixInto(out, C.muzzle, mz * (S.rodent ? 0.6 : 0.92));
  mixInto(out, mix(C.back, C.side, 0.45), br * 0.85);
  if (!S.rodent && M.brow > 0) {
    // helle Brauenflecken
    const d = Math.hypot(Math.abs(p.x) - eye.x + 0.012 * S.H, p.y - eye.y - 0.036 * S.H * S.head, p.z - eye.z + 0.008 * S.H) / (0.022 * S.H * S.head);
    mixInto(out, C.muzzle, M.brow * smoothstep(1.2, 0.5, d));
  }
  // dunkle Augenhöhle mit Tränenstrich zur Schnauze
  const ex = Math.abs(p.x) - eye.x, ey = p.y - eye.y, ez = p.z - eye.z;
  const er = S.eye.r * S.H;
  mixInto(out, S.rodent ? rgb('#1c1210') : C.lip, 0.92 * smoothstep(1.95, 1.15, Math.hypot(ex, ey, ez) / er));
  // Lefzenrand und Gaumen
  const palate = smoothstep(-0.45, -0.8, p.ny) * (z > S.bones.jaw[2] ? 1 : 0);
  const lipY = S.bones.jaw[1] - (S.rodent ? 0.02 : 0.004);
  if (z > S.bones.jaw[2] - 0.02) mixInto(out, C.lip, 0.95 * smoothstep(0.012, 0.0, y - lipY));
  mixInto(out, C.mouth, palate);
  scaleInto(out, (0.84 + 0.32 * n) * (1 - 0.15 * Math.max(0, -p.ny)));
}

function jawColor(S: QuadSpec, p: SkinPoint, out: RGB): void {
  const C = S.colors;
  setRGB(out, mix(C.muzzle, C.belly, 0.4));
  if (!S.rodent) mixInto(out, C.lip, 0.95 * smoothstep(0.1, 0.45, p.ny));
  mixInto(out, C.mouth, smoothstep(0.6, 0.85, p.ny));
}

function pawColor(S: QuadSpec, p: SkinPoint, out: RGB): void {
  if (S.rodent) setRGB(out, C0(S.colors.skin, 1));
  else {
    coatColor(S, p, out);
    mixInto(out, mix(S.colors.belly, S.colors.side, 0.35), 0.5);
  }
  // Ballen und Zwischenräume dunkler
  mixInto(out, S.rodent ? mix(S.colors.skin, S.colors.mouth, 0.3) : rgb('#241c1a'), smoothstep(0.35, 0.85, -p.ny));
  scaleInto(out, 0.72 + 0.28 * smoothstep(-0.2, 0.7, p.ny + p.nz * 0.4));
}
const C0 = (c: RGB, k: number): RGB => scaleRGB(c, k);

// ───────────────────────────── Zusammenbau ─────────────────────────────

const cone = (mb: MeshBuilder, tier: DetailTier, p: THREE.Vector3, dir: THREE.Vector3, bend: THREE.Vector3, len: number, r: number, color: RGB, skin: SkinW): void => {
  const at = (t: number): THREE.Vector3 => p.clone().addScaledVector(dir, len * t).addScaledVector(bend, len * t * t);
  const pts = tier === 2 ? [at(0), at(0.35), at(0.7), at(1)] : [at(0), at(0.55), at(1)];
  const rad: [number, number][] = tier === 2 ? [[r, r * 0.9], [r * 0.86, r * 0.76], [r * 0.52, r * 0.46], [r * 0.06, r * 0.06]] : [[r, r], [r * 0.7, r * 0.65], [r * 0.08, r * 0.08]];
  mb.sweep(pts, rad, tier === 2 ? 6 : 4, { group: G_METAL, cols: pts.map((_, i) => scaleRGB(color, 0.72 + 0.32 * (i / (pts.length - 1)))), skin });
};

export function buildQuadGeometry(S: QuadSpec, rig: CreatureRig, tier: DetailTier, key: string): THREE.BufferGeometry {
  const { skins, parts } = takeSculpt(key, () => quadParts(S, tier));
  const mb = new MeshBuilder();
  mb.detail = tier;
  const fine = tier === 2, far = tier === 0;
  const H = S.H, C = S.colors, R = rig.rest;
  const hw = S.rodent ? ((p: P4): P4 => p) : canineHead(S);
  const hp = (x: number, y: number, z: number): P3 => {
    const w = hw([x, y, z, 0]);
    return [w[0] * H, w[1] * H, w[2] * H];
  };
  const headF = fieldOf(parts, 'head'), jawF = fieldOf(parts, 'jaw');

  // Augenlage: von schräg vorn auf die Höhle treffen
  const eyeR = S.eye.r * H;
  const look = (S.rodent ? v3(0.86, 0.22, 0.46) : v3(0.62, 0.16, 0.77)).normalize();
  const e0 = S.rodent ? v3(0.1 * H, 0.805 * H, 0.745 * H) : v3(...hp(0.056, 1.049, 0.797));
  const eyeHit = v3(...headF.hit([e0.x + look.x * 0.08 * H, e0.y + look.y * 0.08 * H, e0.z + look.z * 0.08 * H], [-look.x, -look.y, -look.z], 0.2 * H));
  const eyeL = eyeHit.clone().addScaledVector(look, -eyeR * (S.rodent ? 0.25 : 0.42));

  // Rute: gleichmäßig biegen statt an den Gelenken zu knicken
  const tz = [R[PELVIS].z, R[T1].z, R[T2].z, R[T3].z, S.bones.tailEnd[2] * H];
  const tailB = [PELVIS, T1, T2, T3];
  const tailSkin = (p: SkinPoint): SkinW | null => {
    if (((p.mats.get('tail') ?? 0) + (p.mats.get('baretail') ?? 0)) < 0.5 || p.z > tz[1]) return null;
    for (let i = 1; i < 4; i++) {
      const m0 = (tz[i] + tz[i - 1]) / 2, m1 = (tz[i] + tz[i + 1]) / 2;
      if (p.z > m1 || i === 3) return skin2(tailB[i - 1], tailB[i], smoothstep(m0, m1, p.z));
    }
    return null;
  };
  const surface = (mat: string): number => (mat === 'baretail' || (S.rodent && (mat === 'paw' || mat === 'leg')) ? SURF.skin : SURF.fur);
  const uvBody = (p: SkinPoint): [number, number] => [Math.min(1, (p.mats.get('leg') ?? 0) + (p.mats.get('paw') ?? 0) + (p.mats.get('ruff') ?? 0)), 0];
  addSkin(mb, skins.get('trunk')!, { group: G_MATTE, color: (p, o) => coatColor(S, p, o), surface, uv: uvBody, skin: tailSkin });
  addSkin(mb, skins.get('head')!, { group: G_MATTE, color: (p, o) => headColor(S, eyeL, p, o), surface: () => SURF.fur });
  addSkin(mb, skins.get('jaw')!, { group: G_MATTE, color: (p, o) => jawColor(S, p, o), surface: () => SURF.fur });
  if (skins.has('paws')) addSkin(mb, skins.get('paws')!, { group: G_MATTE, color: (p, o) => pawColor(S, p, o), surface, uv: () => [1, 0] });

  ears(mb, S, R, tier);
  eyes(mb, S, eyeL, look, eyeR, tier);
  // Nasenspiegel
  {
    const [, ny, nz] = S.nose;
    const k = S.rodent ? 1.25 : S.head * (0.4 + 0.6 * S.muzzle[1]);
    const tip = headF.hit([0, ny * H, (nz + 0.12) * H], [0, 0, -1], 0.3 * H);
    const c = v3(0, (ny + 0.004) * H, tip[2] - 0.0085 * k * H);
    mb.surface = SURF.lip;
    mb.ellipsoid(c, 0.0235 * H * k, 0.0175 * H * k, 0.019 * H * k, far ? 3 : fine ? 8 : 5, far ? 6 : fine ? 14 : 9, {
      group: far ? G_MATTE : S.rodent ? G_SCALES : G_METAL,
      color: C.nose,
      skin: skin1(HEAD),
    });
    if (!far) {
      mb.surface = SURF.skin;
      for (const sx of [-1, 1]) {
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.2, sx * 0.62, sx * -0.55));
        mb.ellipsoid(c.clone().add(v3(sx * 0.0112 * H * k, -0.002 * H * k, 0.0142 * H * k)), 0.0062 * H * k, 0.0042 * H * k, 0.0052 * H * k, 3, 7, { group: G_METAL, color: rgb('#030202'), skin: skin1(HEAD) }, q);
      }
    }
  }
  if (!far) {
    mouth(mb, S, headF, jawF, hp, tier);
    claws(mb, S, R, tier);
  }
  if (S.rodent && !far) whiskers(mb, S, tier);

  // ── Fell
  if (!far) {
    const u = 1 / H, L = S.fur * H;
    const flow = (p: SkinPoint, o: THREE.Vector3): void => {
      const leg = (p.mats.get('leg') ?? 0);
      const low = smoothstep(0.62, 0.45, p.y * u) * (p.mats.has('tail') ? 0 : 1);
      const ruff = p.mats.get('ruff') ?? 0;
      const down = Math.max(leg, low, ruff * 0.9);
      o.set(p.nx * 0.2, -0.32 - down * 1.1, -1 + down * 0.75);
      if (p.mats.get('tail') ?? 0 > 0.5) o.set(0, -0.12, -1);
    };
    const dens = fine ? 1 : 0.3;
    if (S.rodent) {
      furOnSkin(mb, skins.get('trunk')!, {
        count: Math.round(900 * dens), seed: 3, lift: 0.15, slim: 0.17, flow, style: { flat: true },
        len: (p) => (mainMat(p.mats) !== 'coat' || p.ny < -0.75 ? 0 : (0.1 + 0.05 * Math.max(0, p.ny)) * H),
        color: (p, o) => coatColor(S, p, o), shade: [0.95, 1.25],
      });
    } else {
      const trunk = skins.get('trunk')!;
      furOnSkin(mb, trunk, {
        count: Math.round(1250 * dens), seed: 5, flow, lift: 0.17, slim: 0.23, style: { flat: true }, skin: tailSkin,
        len: (p) => {
          const y = p.y * u, z = p.z * u, mat = mainMat(p.mats);
          if (mat === 'leg' && !(y > 0.36 && p.nz < -0.2)) return 0;
          if (z > 0.6) return 0;
          const bk = smoothstep(0.4, 0.95, p.ny) * smoothstep(-0.6, 0.1, z);
          let l = 0.062 + 0.05 * bk * (0.4 + S.hackles) + 0.03 * smoothstep(0.3, 0.8, -p.ny);
          if (y < 0.6 && z < -0.3) l *= p.nz < 0 ? 1.15 : 0.55;
          else if (y < 0.56) l *= 0.6;
          if (mat === 'tail') l = 0.105;
          return l * L;
        },
        color: (p, o) => coatColor(S, p, o), shade: [0.9, 1.16],
      });
      // Halskrause: lange, dichte Lage
      furOnSkin(mb, trunk, {
        count: Math.round((260 + 260 * S.ruff) * dens), seed: 11, flow, lift: 0.2, slim: 0.15,
        len: (p) => {
          const z = p.z * u, y = p.y * u;
          if (z < 0.3 || y < 0.6 || p.mats.has('leg')) return 0;
          return (0.07 + 0.055 * S.ruff * smoothstep(0.3, 0.46, z)) * L;
        },
        color: (p, o) => coatColor(S, p, o), shade: [0.88, 1.2],
      });
      // Wangenbart und Stirn
      furOnSkin(mb, skins.get('head')!, {
        count: Math.round(340 * dens), seed: 17, lift: 0.18, slim: 0.22, style: { flat: true },
        flow: (p, o) => void o.set(Math.sign(p.x) * 0.35, p.y * u > S.bones.eyes[1] ? 0.25 : -0.55, -1),
        len: (p) => {
          const z = p.z * u, mat = mainMat(p.mats);
          if (mat === 'muzzle' || mat === 'bridge' || mat === 'brow') return 0;
          if (z > S.bones.jaw[2] - 0.05 && p.y * u < S.bones.jaw[1] + 0.03) return 0; // Maulwinkel frei
          if (Math.hypot(Math.abs(p.x) - eyeL.x, p.y - eyeL.y, p.z - eyeL.z) < eyeR * 2.6) return 0;
          return (mat === 'cheek' ? 0.052 + 0.035 * S.ruff * smoothstep(S.bones.eyes[2], S.bones.head[2] - 0.04, z) : 0.028) * L;
        },
        color: (p, o) => headColor(S, eyeL, p, o), shade: [0.94, 1.12],
      });
    }
  }

  if (far) mergeFarGroups(mb);
  const geo = mb.build();
  const ext = Math.max(1.3 * H, Math.abs(S.bones.tailEnd[2]) * H);
  geo.boundingSphere = new THREE.Sphere(v3(0, 0.6 * H, 0), ext * 1.6 + 0.3);
  geo.boundingBox = new THREE.Box3(v3(-ext, -0.2, -ext - 0.3), v3(ext, 1.6 * H + 0.3, ext + 0.3));
  return geo;
}

/** Ohren: gewölbte Muschel mit Rückseite, Innenseite und Haarbüschel; am eigenen Knochen */
function ears(mb: MeshBuilder, S: QuadSpec, R: THREE.Vector3[], tier: DetailTier): void {
  const fine = tier === 2, far = tier === 0;
  const H = S.H, C = S.colors;
  for (const sx of [-1, 1]) {
    const bone = sx > 0 ? EAR_L : EAR_R;
    const base = R[bone];
    const w = S.ear.w * H, h = S.ear.h * H;
    const rows = far ? 3 : fine ? 9 : 5, cols = far ? 4 : fine ? 11 : 7;
    // Achsen: Ohr nach außen und leicht nach hinten geneigt, Öffnung nach vorn außen
    const up = v3(sx * (S.rodent ? 0.72 : 0.24), 1, S.rodent ? -0.42 : -0.14).normalize();
    const face = v3(sx * (S.rodent ? 0.35 : 0.42), 0, 1);
    face.addScaledVector(up, -face.dot(up)).normalize();
    const side = new THREE.Vector3().crossVectors(up, face).normalize();
    const torn = S.ear.torn && sx > 0;
    const fill = (inner: boolean) => (i: number, j: number, o: THREE.Vector3): void => {
      const t = i / (rows - 1), u = (j / (cols - 1)) * 2 - 1;
      // Umriss: breiter Ansatz, bauchige Mitte, gerundete Spitze (Ratte: rund)
      let half = S.rodent ? 0.5 * w * Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, t - 0.35) / 0.65, 2))) * (0.72 + 0.28 * Math.min(1, t / 0.35)) : 0.5 * w * Math.pow(1 - t, 0.62) * (0.92 + 0.42 * Math.sin(Math.min(1, t * 1.25) * Math.PI));
      if (torn && u * sx > 0.2 && t > 0.3) half *= 1 - 0.34 * Math.exp(-Math.pow((t - 0.62) / 0.09, 2));
      const a = u * (S.rodent ? 0.95 : 1.25) * (1 - 0.35 * t);
      const cup = half / Math.max(0.35, Math.sin(Math.min(1.45, Math.abs(1.25 * (1 - 0.35 * t)))));
      o.copy(base).addScaledVector(up, (t - 0.1) * h);
      o.addScaledVector(side, Math.sin(a) * cup).addScaledVector(face, -Math.cos(a) * cup + cup * 0.62 - 0.05 * h * t);
      if (inner) o.addScaledVector(face, 0.035 * w * (1 - 0.6 * Math.abs(u)));
    };
    mb.surface = S.rodent ? SURF.skin : SURF.fur;
    const back: RGB = S.rodent ? mix(C.skin, C.side, 0.45) : C.back;
    mb.grid(rows, cols, false, fill(false), { color: (i, j, _x, _y, _z, o) => { setRGB(o, back); const e = Math.abs((j / (cols - 1)) * 2 - 1); mixInto(o, S.rodent ? C.skin : scaleRGB(C.back, 0.6), Math.max(smoothstep(0.6, 1, i / (rows - 1)), smoothstep(0.75, 1, e) * 0.6)); }, skin: skin1(bone), facing: face.clone().negate() });
    mb.surface = SURF.skin;
    mb.grid(rows, cols, false, fill(true), { group: far ? G_MATTE : G_SCALES, color: (i, j, _x, _y, _z, o) => { const e = Math.abs((j / (cols - 1)) * 2 - 1); setRGB(o, S.rodent ? C.skin : mix(scaleRGB(C.skin, 0.75), C.belly, 0.55 * smoothstep(0.35, 0.95, e))); scaleInto(o, 0.55 + 0.5 * Math.max(e * e, i / (rows - 1))); }, skin: skin1(bone), facing: face });
    if (!far && !S.rodent) {
      // helle Haare aus der Ohrmuschel
      const P = new THREE.Vector3(), N = face.clone();
      const cnt = fine ? 14 : 5;
      for (let q = 0; q < cnt; q++) {
        const u = (((q * 0.618) % 1) * 2 - 1) * 0.6;
        fill(true)((0.05 + 0.4 * ((q * 0.37) % 1)) * (rows - 1), ((u + 1) / 2) * (cols - 1), P);
        const dir = up.clone().addScaledVector(side, u * 0.35);
        const a = P.clone(), len = h * (0.26 + 0.16 * ((q * 0.73) % 1));
        const col = mix(C.belly, C.skin, 0.2);
        mb.surface = SURF.fur;
        const s = side.clone().multiplyScalar(len * 0.12);
        const i0 = mb.vertex(a.x - s.x, a.y - s.y, a.z - s.z, N.x, N.y, N.z, scaleRGB(col, 0.7), 0, 0, skin1(bone));
        const i1 = mb.vertex(a.x + s.x, a.y + s.y, a.z + s.z, N.x, N.y, N.z, scaleRGB(col, 0.7), 0, 0, skin1(bone));
        const tip = a.clone().addScaledVector(dir, len).addScaledVector(face, len * 0.2);
        const i2 = mb.vertex(tip.x, tip.y, tip.z, N.x, N.y, N.z, col, 0, 0, skin1(bone));
        mb.tri(G_MATTE, i0, i1, i2);
        mb.tri(G_MATTE, i0, i2, i1);
      }
    }
  }
}

/** Augen: Iris mit Limbus, Schlitz- oder Rundpupille, Glanzpunkt, Lidrand; am Augenknochen (Lidschluss per Skalierung) */
function eyes(mb: MeshBuilder, S: QuadSpec, eye: THREE.Vector3, look: THREE.Vector3, r: number, tier: DetailTier): void {
  const fine = tier === 2, far = tier === 0;
  for (const sx of [-1, 1]) {
    const c = v3(sx * eye.x, eye.y, eye.z), f = v3(sx * look.x, look.y, look.z);
    const q = new THREE.Quaternion().setFromUnitVectors(v3(0, 0, 1), f);
    mb.surface = SURF.eye;
    if (far) {
      mb.ellipsoid(c, r * 1.1, r * 0.8, r, 2, 5, { group: G_GLOW, color: S.eye.glow, skin: skin1(EYES) }, q);
      continue;
    }
    const glow = S.eye.glow;
    mb.ellipsoid(c, r * 1.08, r, r, fine ? 10 : 6, fine ? 16 : 10, {
      group: G_GLOW,
      color: (_i, _j, x, y, z, o) => {
        const d = Math.hypot((x - c.x) - f.x * ((x - c.x) * f.x + (y - c.y) * f.y + (z - c.z) * f.z), (y - c.y) - f.y * ((x - c.x) * f.x + (y - c.y) * f.y + (z - c.z) * f.z), (z - c.z) - f.z * ((x - c.x) * f.x + (y - c.y) * f.y + (z - c.z) * f.z)) / r;
        const front = (x - c.x) * f.x + (y - c.y) * f.y + (z - c.z) * f.z > 0;
        setRGB(o, front && d < 0.74 ? scaleRGB(glow, 0.72 - 0.42 * smoothstep(0.35, 0.72, d)) : S.rodent ? [0.03, 0.006, 0.006] : [0.05, 0.035, 0.02]);
      },
      skin: skin1(EYES),
    }, q);
    const pr = S.rodent ? 0.5 : 0.36;
    mb.ellipsoid(c.clone().addScaledVector(f, r * 0.9), r * pr, r * pr * 1.12, r * 0.16, 4, fine ? 16 : 9, { group: G_METAL, color: rgb('#040303'), skin: skin1(EYES) }, q);
    mb.surface = SURF.glint;
    mb.ellipsoid(c.clone().addScaledVector(f, r * 0.97).add(v3(-r * 0.22, r * 0.34, 0)), r * 0.16, r * 0.16, r * 0.08, 2, 5, { group: G_GLOW, color: [1.6, 1.55, 1.45], skin: skin1(EYES) }, q);
    if (!S.rodent) {
      // Lider: oben schräg angeschnitten (strenger Blick), unten schmal
      mb.surface = SURF.fur;
      const X = v3(1, 0, 0).applyQuaternion(q), Y = v3(0, 1, 0).applyQuaternion(q);
      const lid = (top: boolean): void => {
        const rows = fine ? 5 : 3, cols = fine ? 11 : 7, R = r * 1.13;
        mb.grid(rows, cols, false, (i, j, o) => {
          const t = i / (rows - 1), u = (j / (cols - 1)) * 2 - 1;
          const az = u * 1.35;
          // Kante: oben zur Nase hin abfallend
          const inner = -u * sx;
          const edge = top ? 0.3 - 0.34 * inner * (inner > 0 ? 1 : 0.25) - 0.34 * u * u : -0.42 + 0.34 * u * u;
          const el = top ? 1.35 + (edge - 1.35) * t : -1.35 + (edge + 1.35) * t;
          const ce = Math.cos(el);
          o.copy(c).addScaledVector(X, Math.sin(az) * ce * R * 1.08).addScaledVector(Y, Math.sin(el) * R).addScaledVector(f, Math.cos(az) * ce * R);
        }, { color: (i, _j, _x, _y, _z, o) => setRGB(o, mix(S.colors.lip, S.colors.back, 0.5 * (1 - i / (rows - 1)))), skin: skin1(HEAD), facing: f });
      };
      lid(true);
      lid(false);
    }
  }
  mb.surface = SURF.fur;
}

/** Zähne, Zunge, Tasthaare */
function mouth(mb: MeshBuilder, S: QuadSpec, headF: ReturnType<typeof fieldOf>, jawF: ReturnType<typeof fieldOf>, hp: (x: number, y: number, z: number) => P3, tier: DetailTier): void {
  const fine = tier === 2;
  const H = S.H;
  const down = v3(0, -1, 0), up = v3(0, 1, 0);
  const SH = skin1(HEAD), SJ = skin1(JAW);
  mb.surface = SURF.horn;
  if (S.rodent) {
    const col = rgb('#d9a24a');
    for (const sx of [-1, 1]) {
      cone(mb, tier, v3(sx * 0.0125 * H, 0.668 * H, 0.975 * H), v3(0, -1, 0.12).normalize(), v3(0, 0, -0.25), 0.095 * H, 0.0125 * H, col, SH);
      cone(mb, tier, v3(sx * 0.009 * H, 0.64 * H, 0.9 * H), v3(0, 1, 0.45).normalize(), v3(0, 0, -0.15), 0.055 * H, 0.0095 * H, col, SJ);
    }
  } else {
    const ivory = rgb('#e6dfc9'), old = rgb('#cbb98f');
    const col = S.key === 'worg' ? old : ivory;
    const at = (f: ReturnType<typeof fieldOf>, x: number, z: number, dir: 1 | -1): THREE.Vector3 => {
      // auf den Kieferrand setzen: von der Maulspalte her auf die Oberfläche treffen
      const s = hp(x, 0.967, z);
      const h = f.hit([s[0], s[1], s[2]], [0, dir, 0], 0.05 * H);
      return v3(h[0], h[1] + dir * 0.004 * H, h[2]);
    };
    for (const sx of [-1, 1]) {
      const F = S.fang * S.head, thick = (0.75 + 0.25 * S.fang) * S.head;
      cone(mb, tier, at(headF, sx * 0.0265, 0.948, 1), down, v3(sx * 0.12, 0, -0.16), 0.042 * H * Math.min(1.25, S.fang) * S.head, 0.0082 * H * thick, col, SH);
      cone(mb, tier, at(jawF, sx * (0.02 + 0.004 * (S.fang - 1)), 0.93, -1), up.clone().add(v3(sx * 0.16 * S.fang, 0, 0.1)).normalize(), v3(-sx * 0.12, 0, -0.2), 0.034 * H * F, 0.0074 * H * thick, col, SJ);
      const back = fine ? 6 : 3;
      for (let q = 0; q < back; q++) {
        const z = 0.915 - (q / back) * 0.12;
        const big = q === back - 2 ? 1.5 : 1;
        cone(mb, 1, at(headF, sx * (0.028 + 0.012 * (q / back)), z, 1), down, v3(0, 0, -0.1), 0.0155 * H * big * S.head, 0.0065 * H * S.head, col, SH);
        cone(mb, 1, at(jawF, sx * (0.021 + 0.012 * (q / back)), z - 0.008, -1), up, v3(0, 0, -0.1), 0.0135 * H * big * S.head, 0.006 * H * S.head, col, SJ);
      }
      if (fine) for (let q = 0; q < 3; q++) {
        cone(mb, 1, at(headF, sx * (0.0035 + q * 0.0062), 0.968 - q * 0.004, 1), down, v3(0, 0, 0), 0.0125 * H * S.head, 0.0042 * H * S.head, col, SH);
        cone(mb, 1, at(jawF, sx * (0.003 + q * 0.0052), 0.951 - q * 0.004, -1), up, v3(0, 0, 0), 0.0105 * H * S.head, 0.0036 * H * S.head, col, SJ);
      }
    }
  }
  // Zunge
  mb.surface = SURF.lip;
  const T = (S.rodent ? [[0, 0.662, 0.7], [0, 0.662, 0.79], [0, 0.65, 0.87]] : [[0, 0.962, 0.77], [0, 0.965, 0.86], [0, 0.96, 0.925]]).map((p) => v3(...(S.rodent ? ([p[0] * H, p[1] * H, p[2] * H] as P3) : hp(p[0], p[1], p[2]))));
  const tw = (S.rodent ? 0.03 : 0.021 * S.head * S.muzzle[1]) * H;
  mb.sweep(T, [[tw * 0.9, tw * 0.3], [tw, tw * 0.26], [tw * 0.6, tw * 0.16]], fine ? 9 : 6, { group: G_SCALES, color: rgb('#a8434c'), skin: SJ, capStart: true, capEnd: true, up: v3(1, 0, 0) });
  if (fine && !S.rodent) {
    mb.surface = SURF.horn;
    for (const sx of [-1, 1])
      for (let q = 0; q < 6; q++) {
        const s = hp(sx * 0.06, 0.99 - (q % 2) * 0.012, 0.9 + (q >> 1) * 0.02);
        const h = headF.hit(s, [-sx, 0, 0], 0.08 * H);
        const p0 = v3(...h);
        mb.sweep([p0, p0.clone().add(v3(sx * 0.045 * H, -0.004 * H, -0.02 * H)), p0.clone().add(v3(sx * 0.075 * H, -0.02 * H, -0.055 * H))], [[0.0011 * H, 0.0011 * H], [0.0008 * H, 0.0008 * H], [0.0003 * H, 0.0003 * H]], 3, { group: G_METAL, color: rgb('#c9c3b6'), skin: SH });
      }
  }
  mb.surface = SURF.fur;
}

function whiskers(mb: MeshBuilder, S: QuadSpec, tier: DetailTier): void {
  const H = S.H, n = tier === 2 ? 7 : 3;
  mb.surface = SURF.horn;
  for (const sx of [-1, 1])
    for (let q = 0; q < n; q++) {
      const k = q / (n - 1);
      const p0 = v3(sx * 0.036 * H, (0.675 + (q % 3) * 0.012) * H, (0.94 - k * 0.05) * H);
      const len = 0.3 - 0.06 * k;
      const p2 = p0.clone().add(v3(sx * len * H, (0.09 - 0.17 * k) * H, (-0.12 + 0.06 * k) * H));
      const p1 = p0.clone().lerp(p2, 0.5).add(v3(0, 0.03 * H, 0.03 * H));
      mb.sweep([p0, p1, p2], [[0.0028 * H, 0.0028 * H], [0.0018 * H, 0.0018 * H], [0.0006 * H, 0.0006 * H]], 3, { group: G_METAL, color: rgb('#d8d0c4'), skin: skin1(HEAD) });
    }
  mb.surface = SURF.fur;
}

function claws(mb: MeshBuilder, S: QuadSpec, R: THREE.Vector3[], tier: DetailTier): void {
  const H = S.H;
  const t = S.rodent ? 1 : 0.72 + 0.28 * S.girth;
  mb.surface = SURF.horn;
  for (const id of LEG_IDS) {
    const front = id[0] === 'F';
    const b = LEGS[id][3];
    const p = R[b];
    const s = (front ? 1 : 0.9) * t;
    for (let q = 0; q < 4; q++) {
      const u = q - 1.5, mid = Math.abs(u) < 1 ? 1 : 0;
      const sgn = Math.sign(p.x);
      let c: THREE.Vector3;
      if (S.rodent) c = v3(p.x + sgn * u * 0.036 * H, 0.024 * H, p.z + ((front ? 0.07 : 0.2) + 0.09 - Math.abs(u) * 0.014) * H);
      else c = v3(p.x + sgn * u * 0.025 * s * H, 0.02 * H, p.z + (0.086 + 0.013 * mid) * s * H);
      const len = (S.rodent ? 0.042 : 0.027) * H * s;
      cone(mb, tier, c, v3(0, -0.12, 1).normalize(), v3(0, -0.34, 0), len, (S.rodent ? 0.009 : 0.0066) * H * s, S.colors.claw, skin1(b));
    }
  }
  mb.surface = SURF.fur;
}
