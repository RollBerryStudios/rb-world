import * as THREE from 'three';
import { B } from './rig';

/**
 * Handposen über die Fingerknochen (je Hand: Grundgelenke, Mittelgelenke, Daumen).
 * Eine Pose besteht aus vier Winkeln: Beugung der Grundgelenke, Beugung der Mittel-/Endgelenke, Beugung des Daumens
 * zur Handfläche und Anlegen des Daumens Richtung Finger (negativ = abgespreizt).
 * Reine Daten + Umrechnung in Quaternionen (ohne Allokation pro Bild).
 */

export type HandPoseKind =
  | 'straight' | 'relaxed' | 'open' | 'flat' | 'grip' | 'grip_thin' | 'fist' | 'mug' | 'pinch' | 'cup' | 'claw' | 'point' | 'book';

/** [Grundgelenke, Mittelgelenke, Daumenbeugung, Daumen anlegen] in Radiant */
export const HAND_POSES: Record<HandPoseKind, readonly [number, number, number, number]> = {
  straight: [0, 0, 0, 0],
  relaxed: [0.3, 0.42, 0.15, 0.05],
  open: [0.06, 0.1, -0.25, -0.3],
  flat: [0.03, 0.05, -0.1, 0.15],
  /** Griff um Stiel/Heft (r ≈ 1,5 cm): Daumen quer über Zeige- und Mittelfinger */
  grip: [1.3, 2.0, 0.55, 1.05],
  /** dünner Griff (Kelle, Laternenbügel) */
  grip_thin: [1.4, 2.2, 0.5, 1.15],
  fist: [1.55, 2.3, 0.45, 1.4],
  /** Krughenkel / Flasche */
  mug: [1.1, 1.55, 0.45, 0.95],
  /** Pfeil, Phiole zwischen Daumen und Zeigefinger */
  pinch: [0.75, 0.95, 0.45, 0.75],
  /** hohle Hand (Buch von unten, Hand an der Hüfte) */
  cup: [0.45, 0.6, 0.3, 0.2],
  claw: [0.6, 1.05, 0.4, 0.55],
  /** weisende Hand (flach, Daumen angelegt) */
  point: [0.02, 0.06, 0.25, 0.65],
  /** geschlossenes Buch seitlich halten */
  book: [0.55, 0.65, -0.2, -0.2],
};

/** Knochen einer Hand: [Grundgelenke, Mittelgelenke, Daumen] */
export function fingerBones(side: number): [number, number, number] {
  return side > 0 ? [B.L_FING, B.L_FING2, B.L_THUMB] : [B.R_FING, B.R_FING2, B.R_THUMB];
}

export const FINGER_BONES: readonly number[] = [B.L_FING, B.L_FING2, B.L_THUMB, B.R_FING, B.R_FING2, B.R_THUMB];

const _e = new THREE.Euler();
const _q = new THREE.Quaternion();

/** Minimal-Schnittstelle der Pose (Quaternionen je Knochen, siehe animator.ts) */
interface PoseLike {
  q: Float32Array;
}

function setQ(pose: PoseLike, b: number, q: THREE.Quaternion): void {
  const k = b * 4;
  pose.q[k] = q.x;
  pose.q[k + 1] = q.y;
  pose.q[k + 2] = q.z;
  pose.q[k + 3] = q.w;
}

/**
 * Handpose in die Pose schreiben. side: 1 = links, −1 = rechts. Optional zwischen zwei Posen mischen (t = 0 → a).
 * Beugung = Drehung um die Querachse z der Hand zur Handfläche hin (links −, rechts +); der Daumen beugt
 * zur Handfläche (um z) und legt sich über die Finger (um x).
 */
export function setHandPose(pose: PoseLike, side: number, a: HandPoseKind, b: HandPoseKind = a, t = 0): void {
  const pa = HAND_POSES[a], pb = HAND_POSES[b];
  const c1 = pa[0] + (pb[0] - pa[0]) * t;
  const c2 = pa[1] + (pb[1] - pa[1]) * t;
  const tf = pa[2] + (pb[2] - pa[2]) * t;
  const ta = pa[3] + (pb[3] - pa[3]) * t;
  setHandAngles(pose, side, c1, c2, tf, ta);
}

export function setHandAngles(pose: PoseLike, side: number, c1: number, c2: number, tf: number, ta: number): void {
  const [f1, f2, th] = fingerBones(side);
  _e.set(0, 0, -side * c1);
  setQ(pose, f1, _q.setFromEuler(_e));
  _e.set(0, 0, -side * c2);
  setQ(pose, f2, _q.setFromEuler(_e));
  // Daumen: erst zur Handfläche beugen (z), dann quer über die Finger legen (x)
  _e.set(ta, 0, -side * tf, 'XYZ');
  setQ(pose, th, _q.setFromEuler(_e));
}

// ───────────────────────────── vorberechnete Posen ─────────────────────────────

const presetCache = new Map<HandPoseKind, Float32Array>();

/** Quaternionen einer Handpose: [links: Grund, Mittel, Daumen, rechts: Grund, Mittel, Daumen] × 4 */
export function handPresetQ(kind: HandPoseKind): Float32Array {
  let q = presetCache.get(kind);
  if (!q) {
    const tmp = { q: new Float32Array((B.R_THUMB + 1) * 4) };
    setHandPose(tmp, 1, kind);
    setHandPose(tmp, -1, kind);
    q = new Float32Array(24);
    FINGER_BONES.forEach((b, i) => q!.set(tmp.q.subarray(b * 4, b * 4 + 4), i * 4));
    presetCache.set(kind, q);
  }
  return q;
}

/** Handpose aus dem Vorrat in die Pose kopieren (ohne Allokation) */
export function applyHandPreset(pose: PoseLike, side: number, kind: HandPoseKind): void {
  const src = handPresetQ(kind);
  const o = side > 0 ? 0 : 12;
  const [f1, f2, th] = fingerBones(side);
  pose.q.set(src.subarray(o, o + 4), f1 * 4);
  pose.q.set(src.subarray(o + 4, o + 8), f2 * 4);
  pose.q.set(src.subarray(o + 8, o + 12), th * 4);
}

/** Beide Hände entspannt (Grundpose, z. B. in Pose.reset) */
export function resetHands(pose: PoseLike): void {
  applyHandPreset(pose, 1, 'relaxed');
  applyHandPreset(pose, -1, 'relaxed');
}

/**
 * Handpose für einen gehaltenen Gegenstand (Waffen-/Werkzeugart, Nebenhand-Art oder temporäres Requisit);
 * null = die Hand hält nichts Greifbares (z. B. Laute auf dem Rücken).
 */
export function itemHandPose(kind: string | null | undefined): HandPoseKind | null {
  switch (kind) {
    case null:
    case undefined:
    case 'lute':
      return null;
    case 'ladle':
    case 'lantern':
      return 'grip_thin';
    case 'mug':
    case 'potion':
      return 'mug';
    case 'vial':
    case 'arrow':
      return 'pinch';
    case 'shield_round':
    case 'shield_heater':
      return 'fist';
    case 'book':
      return 'book';
    case 'book_open':
      return 'cup';
    default:
      return 'grip';
  }
}

/**
 * Gegenstände mit Stiel/Heft entlang der Requisitenachse (+Y): die Hand wird so gedreht, dass die Finger den Stiel
 * umschließen (Faustkanal = z-Achse der Hand entlang des Stiels). Schilde, Bücher, Laternen (Bügel liegt bereits quer
 * in der Hand) und Pfeile werden nur über die Fingerpose gehalten.
 */
export function itemHasHandle(kind: string | null | undefined): boolean {
  switch (kind) {
    case null:
    case undefined:
    case 'lute':
    case 'shield_round':
    case 'shield_heater':
    case 'book':
    case 'book_open':
    case 'lantern':
    case 'arrow':
    case 'vial':
      return false;
    default:
      return true;
  }
}

/** Zweihändig zu greifende Stiele (Nebenhand rastet am Stiel ein, wenn sie in der Nähe ist) */
export function itemTwoHanded(kind: string | null | undefined): boolean {
  switch (kind) {
    case 'staff':
    case 'spear':
    case 'hoe':
    case 'greatsword':
    case 'crossbow':
    case 'fishing_rod':
    case 'broom':
    case 'rod':
    case 'battleaxe':
    case 'warhammer':
      return true;
    default:
      return false;
  }
}
