import * as THREE from 'three';
import type { HandLayout } from './proportions';
import { HAND_PARAMS, THUMB_AT, gripGeo, solveGrip, thumbReach, thumbToFinger, fingerPoint, type GripGeo } from './hands_grip';
import { THUMB_BACK, THUMB_DIR } from './hand_shape';
import { B, BONE_COUNT, HAND_BONES, fingerBone } from './rig';

/**
 * Handposen (Version 3.3: jeder Finger für sich). Eine Pose ist ein Satz Gelenkwinkel (hands_grip.ts: HAND_PARAMS);
 * Winkel lassen sich ohne Umwege mischen, erst am Ende werden daraus Knochendrehungen. Griffe um Gegenstände
 * (Stiel, Faust) rechnet solveGrip aus dem Durchmesser, die übrigen Haltungen stehen hier als Tabelle.
 */

export type HandPoseKind =
  | 'straight' | 'relaxed' | 'loose' | 'open' | 'flat' | 'grip' | 'grip_thin' | 'fist' | 'mug' | 'pinch' | 'cup' | 'claw' | 'point' | 'book' | 'ring' | 'rest' | 'hip' | 'think';

type Four = readonly [number, number, number, number];
interface PoseSpec {
  /** Beugung von Grund-, Mittel- und Endgelenk je Finger (Zeige- … Kleinfinger) */
  m: Four;
  p: Four;
  d: Four;
  /** seitliche Neigung (+ = zur Daumenseite) */
  s: Four;
  /** Daumen: Richtung (in die Handfläche, nach oben, zur Daumenseite), Drehung um die Längsachse, Beugung des Endglieds */
  t: readonly [number, number, number];
  roll: number;
  tip: number;
}

const POSES: Record<Exclude<HandPoseKind, 'grip' | 'grip_thin' | 'fist'>, PoseSpec> = {
  straight: { m: [0, 0, 0, 0], p: [0, 0, 0, 0], d: [0, 0, 0, 0], s: [0, 0, 0, 0], t: THUMB_DIR, roll: 0, tip: 0 },
  /** hängende Hand: vom Zeige- zum Kleinfinger stärker gebeugt */
  relaxed: { m: [0.2, 0.3, 0.38, 0.42], p: [0.34, 0.46, 0.54, 0.52], d: [0.16, 0.22, 0.26, 0.26], s: [-0.03, 0, 0.02, 0.05], t: [0.3, -0.92, 0.22], roll: 0.35, tip: 0.2 },
  /** lockere Faust beim Laufen */
  loose: { m: [0.62, 0.78, 0.88, 0.92], p: [1.05, 1.18, 1.24, 1.2], d: [0.45, 0.5, 0.52, 0.5], s: [0.02, 0, -0.02, -0.03], t: [0.62, -0.78, 0.02], roll: 0.8, tip: 0.35 },
  open: { m: [-0.02, 0.06, 0.12, 0.1], p: [0.1, 0.16, 0.2, 0.16], d: [0.05, 0.08, 0.1, 0.08], s: [0.08, 0.02, -0.05, -0.13], t: [0.3, -0.68, 0.66], roll: 0.15, tip: 0.05 },
  flat: { m: [0.02, 0.03, 0.04, 0.05], p: [0.05, 0.06, 0.07, 0.07], d: [0.03, 0.03, 0.04, 0.04], s: [-0.075, -0.015, 0.035, 0.085], t: [0.12, -0.96, 0.24], roll: 0.1, tip: 0.05 },
  /** hohle Faust um einen Henkel oder Flaschenhals */
  mug: { m: [1.0, 1.05, 1.08, 1.1], p: [1.35, 1.4, 1.42, 1.38], d: [0.62, 0.66, 0.68, 0.66], s: [0.04, 0, -0.04, -0.08], t: [0.75, -0.62, -0.05], roll: 0.95, tip: 0.45 },
  /** Daumen gegen Zeige- und Mittelfinger (Pfeil, Phiole, Buchseite) */
  pinch: { m: [0.72, 0.8, 0.95, 1.05], p: [0.72, 0.78, 1.15, 1.25], d: [0.4, 0.42, 0.55, 0.55], s: [-0.02, 0.02, -0.02, -0.05], t: [0.6, -0.7, 0], roll: 0.9, tip: 0.3 },
  cup: { m: [0.32, 0.38, 0.44, 0.48], p: [0.46, 0.5, 0.54, 0.54], d: [0.26, 0.28, 0.3, 0.3], s: [-0.03, 0, 0.02, 0.05], t: [0.45, -0.78, 0.42], roll: 0.4, tip: 0.15 },
  claw: { m: [0.42, 0.46, 0.5, 0.46], p: [0.98, 1.05, 1.08, 1.0], d: [0.7, 0.74, 0.74, 0.7], s: [0.07, 0.01, -0.05, -0.12], t: [0.62, -0.62, 0.45], roll: 0.6, tip: 0.6 },
  /** Zeigefinger gestreckt, übrige Finger eingerollt */
  point: { m: [0.04, 1.32, 1.4, 1.44], p: [0.08, 1.75, 1.8, 1.8], d: [0.04, 0.85, 0.85, 0.85], s: [0, 0, -0.03, -0.08], t: [0.7, -0.7, -0.1], roll: 1, tip: 0.5 },
  /** Buch am Rücken gefasst: lange Finger auf dem einen, Daumen auf dem anderen Deckel */
  book: { m: [0.78, 0.82, 0.86, 0.9], p: [0.62, 0.66, 0.66, 0.6], d: [0.3, 0.32, 0.32, 0.3], s: [0.03, 0, -0.02, -0.05], t: [0.55, -0.35, 0.75], roll: 0.3, tip: 0.15 },
  /** Daumen und Zeigefinger zum Ring geschlossen, die übrigen Finger aufgefächert (genaue Erklärung) */
  ring: { m: [0.74, 0.34, 0.2, 0.1], p: [0.98, 0.42, 0.32, 0.26], d: [0.46, 0.22, 0.16, 0.14], s: [0, 0.02, -0.05, -0.13], t: [0.6, -0.7, 0], roll: 0.9, tip: 0.3 },
  /** Hand liegt auf Oberschenkel oder Tisch */
  rest: { m: [-0.06, -0.02, 0.02, 0.04], p: [0.2, 0.24, 0.26, 0.26], d: [0.14, 0.16, 0.16, 0.16], s: [0.02, 0, -0.02, -0.04], t: [0.18, -0.86, 0.46], roll: 0.15, tip: 0.12 },
  /** nachdenklich am Kinn: Zeigefinger halb gestreckt, übrige Finger eingerollt, Daumen abgespreizt */
  think: { m: [0.35, 0.95, 1.08, 1.15], p: [0.42, 1.35, 1.42, 1.42], d: [0.2, 0.6, 0.62, 0.62], s: [0.1, 0, -0.02, -0.05], t: [0.5, -0.8, 0.5], roll: 0.4, tip: 0.1 },
  /** Hand in die Hüfte gestemmt: Finger nach vorn um die Taille, Daumen nach hinten */
  hip: { m: [0.34, 0.42, 0.5, 0.56], p: [0.5, 0.56, 0.6, 0.6], d: [0.28, 0.3, 0.32, 0.32], s: [0.02, 0, -0.02, -0.04], t: [0.7, -0.45, 0.55], roll: 0.3, tip: 0.1 },
};
export const HAND_POSE_KINDS: readonly HandPoseKind[] = [...(Object.keys(POSES) as HandPoseKind[]), 'grip', 'grip_thin', 'fist'];

/** Stieldurchmesser der allgemeinen Griffposen (halbiert, Meter bei Menschengröße); Gegenstände geben ihren eigenen an */
const GRIP_R = { grip: 0.0145, grip_thin: 0.006, fist: 0 } as const;

/** Alle Fingerknochen: links Zeige- … Kleinfinger (je drei Glieder), Daumen (zwei); dann rechts */
export const FINGER_BONES: readonly number[] = Array.from({ length: 2 * HAND_BONES }, (_, i) => B.L_FING + i);

const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();

/** Daumen einer Tabellenpose: Richtung + Drehung → Drehvektor */
function thumbDir(p: Float32Array, dir: readonly [number, number, number], roll: number, tip: number): void {
  _v.set(...THUMB_DIR).normalize();
  _w.set(...dir).normalize();
  _q.setFromUnitVectors(_v, _w);
  _q2.setFromAxisAngle(_w, roll);
  _q.premultiply(_q2);
  const s = _q.w < 0 ? -1 : 1, l = Math.hypot(_q.x, _q.y, _q.z), k = l < 1e-6 ? 2 : (2 * Math.atan2(l, Math.abs(_q.w))) / l;
  p[THUMB_AT] = _q.x * s * k;
  p[THUMB_AT + 1] = _q.y * s * k;
  p[THUMB_AT + 2] = _q.z * s * k;
  p[THUMB_AT + 3] = tip;
}

/** Daumen auf das Mittelglied des Mittelfingers legen (zeigende Hand) */
function thumbOnMiddle(g: GripGeo, p: Float32Array): void {
  const a = fingerPoint(g, p, 1, 1, 0.55);
  thumbReach(g, [a[0] + (g.f[1].r + g.rt) * 0.72, a[1], a[2] + 0.03], [-1, 0, -0.3], p, 1.1, 0.2, 1.1);
}

const presets = new WeakMap<HandLayout, Map<HandPoseKind, Float32Array>>();

/** Winkelsatz einer Handpose für eine bestimmte Hand (Zwischenspeicher – nicht verändern) */
export function handPreset(kind: HandPoseKind, hand: HandLayout): Float32Array {
  if (kind === 'grip' || kind === 'grip_thin' || kind === 'fist') return solveGrip(hand, (GRIP_R[kind] * hand.hl) / 0.185);
  let m = presets.get(hand);
  if (!m) presets.set(hand, (m = new Map()));
  let p = m.get(kind);
  if (p) return p;
  p = new Float32Array(HAND_PARAMS);
  const c = POSES[kind];
  for (let f = 0; f < 4; f++) p.set([c.m[f], c.p[f], c.d[f], c.s[f]], f * 4);
  thumbDir(p, c.t, c.roll, c.tip);
  const g = gripGeo(hand);
  if (kind === 'point') thumbOnMiddle(g, p);
  else if (kind === 'pinch' || kind === 'ring') {
    // Grundgelenk so weit beugen, bis der Daumen die Kuppe wirklich erreicht (kurze Daumen, große Hände)
    for (let i = 0; i < 24 && thumbToFinger(g, p, 0, kind === 'pinch' ? 0.075 : 0.062) > 0.004; i++) {
      p[0] += 0.04;
      if (kind === 'pinch') p[4] += 0.04;
    }
  }
  m.set(kind, p);
  return p;
}

/**
 * Winkelsatz als lokale Knochendrehungen schreiben. side: 1 = links, −1 = rechts; o = Beginn des Satzes in p.
 * put bekommt Knochen und Quaternion (Letztere wird wiederverwendet).
 */
export function writeHand(side: number, p: ArrayLike<number>, o: number, put: (bone: number, q: THREE.Quaternion) => void): void {
  for (let f = 0; f < 4; f++) {
    const k = o + f * 4;
    // seitlich neigen, dann beugen; die linke Hand ist das Spiegelbild der rechten
    _e.set(-p[k + 3], 0, -side * p[k], 'XYZ');
    put(fingerBone(side, f, 0), _q.setFromEuler(_e));
    for (let j = 1; j < 3; j++) {
      const a = (-side * p[k + j]) / 2;
      put(fingerBone(side, f, j), _q.set(0, 0, Math.sin(a), Math.cos(a)));
    }
  }
  const t = o + THUMB_AT, x = p[t], y = side > 0 ? -p[t + 1] : p[t + 1], z = side > 0 ? -p[t + 2] : p[t + 2], a = Math.sqrt(x * x + y * y + z * z);
  const k = a < 1e-6 ? 0.5 : Math.sin(a / 2) / a;
  put(fingerBone(side, 4, 0), _q.set(x * k, y * k, z * k, Math.cos(a / 2)));
  // Endglied beugt zur Daumenbeere
  const h = p[t + 3] / 2, s = Math.sin(h);
  put(fingerBone(side, 4, 1), _q.set(TIP_AXIS[0] * s, (side > 0 ? -1 : 1) * TIP_AXIS[1] * s, (side > 0 ? -1 : 1) * TIP_AXIS[2] * s, Math.cos(h)));
}
/** Beugeachse des Daumenendglieds: dir × Beere */
const TIP_AXIS: readonly [number, number, number] = [
  -(THUMB_DIR[1] * THUMB_BACK[2] - THUMB_DIR[2] * THUMB_BACK[1]),
  -(THUMB_DIR[2] * THUMB_BACK[0] - THUMB_DIR[0] * THUMB_BACK[2]),
  -(THUMB_DIR[0] * THUMB_BACK[1] - THUMB_DIR[1] * THUMB_BACK[0]),
];

/** Knochendrehungen einer Hand als flaches Feld über alle Knochen (Prüfungen, Werkzeuge) */
export function handQuats(side: number, p: ArrayLike<number>, o = 0, out = new Float32Array(BONE_COUNT * 4)): Float32Array {
  writeHand(side, p, o, (b, q) => out.set([q.x, q.y, q.z, q.w], b * 4));
  return out;
}

// ───────────────────────────── Gegenstände ─────────────────────────────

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

/** Fester halber Durchmesser an der Griffstelle (Meter bei Menschengröße), wo Ausmessen nicht trägt (Henkel, Bügel, Schildfessel) */
const FIXED_R: Record<string, number> = { mug: 0.0075, lantern: 0.0045, shield_round: 0.0115, shield_heater: 0.0115 };

/**
 * Wie eine Hand den Gegenstand fasst: fester oder gemessener halber Durchmesser, null = keine Griffberechnung
 * (Pinzettengriff, Buch). measured = Ergebnis von measureGrip.
 */
export function itemGripRadius(kind: string | null | undefined, measured: number, ws: number): number | null {
  const pose = itemHandPose(kind);
  if (!kind || !pose || pose === 'pinch' || pose === 'book' || pose === 'cup') return null;
  if (kind in FIXED_R) return FIXED_R[kind] * ws;
  return Math.min(0.036, Math.max(0.004, measured > 0 ? measured : 0.0145 * ws));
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
