/**
 * Gesprächsgesten der Figuren (Hände, Kopfnicken, Schulterzucken, Zeigen …).
 * Armgesten werden als Ziel-Pose (Arm-IK im Figurenraum) über die Grundpose geblendet,
 * Kopfgesten wirken additiv auf Nacken/Kopf. Auswahl je Stimmung zufällig gewichtet.
 * Koordinaten im Figurenraum: +Z vorn, +X links der Figur, +Y oben.
 */
import { B } from './rig';
import type { Animator, Pose } from './animator';
import type { Mood } from './mood';
import type { HandPoseKind } from './hands_pose';

export type GestureKind =
  | 'nod' | 'shake' | 'tilt'
  | 'shrug' | 'open_palms' | 'point' | 'hand_chest' | 'beat' | 'fist' | 'wave_off'
  | 'arms_wide' | 'hands_hips' | 'arms_crossed' | 'chin' | 'scratch_head' | 'wring';

export interface GestureDef {
  /** Dauer in Sekunden */
  dur: number;
  /** Armbeteiligung: keine (nur Kopf), eine Hand, beide */
  arms: 'none' | 'one' | 'both';
  /** Anteil Einblenden/Ausblenden an der Dauer */
  fadeIn: number;
  fadeOut: number;
}

export const GESTURES: Record<GestureKind, GestureDef> = {
  nod: { dur: 0.9, arms: 'none', fadeIn: 0.1, fadeOut: 0.2 },
  shake: { dur: 1.0, arms: 'none', fadeIn: 0.1, fadeOut: 0.2 },
  tilt: { dur: 2.2, arms: 'none', fadeIn: 0.25, fadeOut: 0.3 },
  shrug: { dur: 1.3, arms: 'both', fadeIn: 0.3, fadeOut: 0.35 },
  open_palms: { dur: 1.9, arms: 'both', fadeIn: 0.22, fadeOut: 0.3 },
  point: { dur: 1.6, arms: 'one', fadeIn: 0.22, fadeOut: 0.3 },
  hand_chest: { dur: 2.2, arms: 'one', fadeIn: 0.22, fadeOut: 0.25 },
  beat: { dur: 1.5, arms: 'one', fadeIn: 0.15, fadeOut: 0.25 },
  fist: { dur: 1.5, arms: 'one', fadeIn: 0.18, fadeOut: 0.25 },
  wave_off: { dur: 1.2, arms: 'one', fadeIn: 0.15, fadeOut: 0.3 },
  arms_wide: { dur: 2.0, arms: 'both', fadeIn: 0.22, fadeOut: 0.28 },
  hands_hips: { dur: 3.2, arms: 'both', fadeIn: 0.12, fadeOut: 0.14 },
  arms_crossed: { dur: 3.6, arms: 'both', fadeIn: 0.12, fadeOut: 0.12 },
  chin: { dur: 3.0, arms: 'both', fadeIn: 0.14, fadeOut: 0.16 },
  scratch_head: { dur: 1.9, arms: 'one', fadeIn: 0.2, fadeOut: 0.25 },
  wring: { dur: 2.6, arms: 'both', fadeIn: 0.15, fadeOut: 0.18 },
};

export const HEAD_GESTURES: readonly GestureKind[] = ['nod', 'shake', 'tilt'];

/** Gesten beim Sprechen je Stimmung (Gewicht) */
export const SPEAK_GESTURES: Record<Mood, [GestureKind, number][]> = {
  neutral: [['open_palms', 3], ['beat', 3], ['point', 1.5], ['hand_chest', 1], ['nod', 1.5], ['tilt', 1], ['shrug', 0.8]],
  happy: [['arms_wide', 2.5], ['open_palms', 3], ['hand_chest', 1.5], ['beat', 1.5], ['nod', 2], ['point', 1]],
  sad: [['hand_chest', 3], ['shake', 2], ['shrug', 1.5], ['open_palms', 1], ['tilt', 1]],
  angry: [['point', 3], ['fist', 3], ['beat', 2], ['hands_hips', 1.5], ['wave_off', 1.5], ['shake', 1]],
  surprised: [['arms_wide', 2], ['hand_chest', 2], ['open_palms', 2.5], ['shake', 0.8]],
  thinking: [['chin', 3.5], ['scratch_head', 2], ['tilt', 2], ['open_palms', 1], ['shrug', 0.8]],
  worried: [['wring', 3.5], ['hand_chest', 2], ['open_palms', 1.5], ['shake', 1], ['point', 0.5]],
  smug: [['hands_hips', 2.5], ['arms_crossed', 2], ['wave_off', 2], ['point', 1], ['tilt', 1.5], ['shrug', 1]],
};

/** Reaktionen beim Zuhören je Stimmung (nur gelegentlich) */
export const LISTEN_GESTURES: Record<Mood, [GestureKind, number][]> = {
  neutral: [['nod', 3], ['tilt', 1.5]],
  happy: [['nod', 3], ['tilt', 1]],
  sad: [['shake', 1], ['nod', 1.5], ['tilt', 1]],
  angry: [['shake', 1.5], ['arms_crossed', 2], ['hands_hips', 1]],
  surprised: [['tilt', 2], ['nod', 1]],
  thinking: [['chin', 2.5], ['tilt', 2.5], ['nod', 1]],
  worried: [['wring', 1.5], ['nod', 1.5], ['tilt', 1]],
  smug: [['arms_crossed', 2.5], ['tilt', 1.5], ['nod', 1]],
};

/** Zufallsauswahl (r ∈ [0,1)) aus einer gewichteten Liste; `avoid` wird nach Möglichkeit nicht wiederholt */
export function pickGesture(list: [GestureKind, number][], r: number, avoid?: GestureKind | null, allowArms = true): GestureKind | null {
  const cand = list.filter(([k]) => (allowArms || GESTURES[k].arms === 'none') && k !== avoid);
  const pool = cand.length ? cand : list.filter(([k]) => allowArms || GESTURES[k].arms === 'none');
  if (!pool.length) return null;
  const total = pool.reduce((s, [, w]) => s + w, 0);
  let x = r * total;
  for (const [k, w] of pool) {
    x -= w;
    if (x <= 0) return k;
  }
  return pool[pool.length - 1][0];
}

function smooth(t: number): number {
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
}

/** Hüllkurve 0..1 einer Geste zum Zeitpunkt u ∈ [0,1] */
export function gestureEnvelope(kind: GestureKind, u: number): number {
  const g = GESTURES[kind];
  return Math.min(smooth(u / g.fadeIn), smooth((1 - u) / g.fadeOut));
}

/** Additive Kopf-/Schulterbewegung einer Geste (Radiant) */
export interface HeadOffset {
  pitch: number;
  yaw: number;
  roll: number;
  /** Schultern hochziehen */
  sho: number;
}

export function gestureHead(kind: GestureKind, u: number, env: number, out: HeadOffset): HeadOffset {
  out.pitch = out.yaw = out.roll = out.sho = 0;
  const TAU = Math.PI * 2;
  switch (kind) {
    case 'nod':
      out.pitch = 0.15 * (0.5 - 0.5 * Math.cos(TAU * 2 * u)) * env;
      break;
    case 'shake':
      out.yaw = 0.17 * Math.sin(TAU * 2.5 * u) * env;
      out.pitch = 0.03 * env;
      break;
    case 'tilt':
      out.roll = 0.15 * env;
      out.pitch = -0.03 * env;
      out.yaw = 0.05 * env;
      break;
    case 'shrug':
      out.sho = 0.2 * Math.sin(Math.PI * Math.min(1, u * 1.15)) * env;
      out.roll = 0.08 * env;
      out.pitch = -0.04 * env;
      break;
    case 'chin':
      out.pitch = -0.06 * env;
      out.roll = -0.06 * env;
      break;
    case 'scratch_head':
      out.roll = 0.1 * env;
      out.pitch = 0.04 * env;
      break;
    case 'point':
    case 'fist':
      out.pitch = 0.05 * env;
      break;
    case 'arms_wide':
      out.pitch = -0.06 * env;
      break;
    case 'hand_chest':
      out.pitch = 0.05 * env;
      out.roll = 0.04 * env;
      break;
    case 'wring':
      out.pitch = 0.07 * env;
      out.sho = 0.06 * env;
      break;
    case 'arms_crossed':
    case 'hands_hips':
      out.pitch = -0.05 * env;
      break;
    default:
      break;
  }
  return out;
}

/**
 * Arm-Pose einer Geste in `pose` schreiben (nur Arm-/Handknochen; Rest bleibt unverändert).
 * side: Hand der Einhandgeste (1 = links, −1 = rechts). u = Fortschritt 0..1 (für Bewegung innerhalb der Geste).
 */
export function evalGestureArms(a: Animator, pose: Pose, kind: GestureKind, u: number, side: 1 | -1): void {
  const bs = a.cfg.bs;
  const s = bs.s;
  const sx = bs.shoulderX;
  const t = a.time;
  const TAU = Math.PI * 2;
  const hd = bs.head;
  // Hilfen: Hand-Ziel per IK, Ellbogen-Pol nach außen-unten-hinten
  const ik = (sd: number, x: number, y: number, z: number, px = 0.6, py = -0.7, pz = -0.3, wx = 0, wz = 0) =>
    a.armIK(pose, sd, x, y, z, sd * px, py, pz, wx, sd * wz);
  const palm = (sd: number, twist: number, bend = 0) => {
    const HA = sd > 0 ? B.L_HAND : B.R_HAND;
    pose.e(HA, bend, -sd * twist, 0);
  };
  // Fingerpose der Geste (Hände mit Gegenstand behalten ihren Griff, siehe Animator.handsFinal)
  const fingers = (sd: number, k: HandPoseKind, k2?: HandPoseKind, tt = 0) => pose.hand(sd, k, k2, tt);
  switch (kind) {
    case 'open_palms': {
      const w = 0.5 + 0.5 * Math.sin(TAU * u * 0.9);
      for (const sd of [1, -1]) {
        a.placeHand(pose, sd, sd * (sx + 0.05 * s + 0.03 * s * w), bs.waistY + 0.06 * s + 0.02 * s * w, 0.3 * s, [0.4, 0.12, 1], [-0.25, 1, -0.05], [0.7, -0.8, -0.4]);
        fingers(sd, 'open', 'relaxed', 0.3 * (1 - w));
      }
      break;
    }
    case 'shrug':
      for (const sd of [1, -1]) {
        a.placeHand(pose, sd, sd * (sx + 0.17 * s), bs.waistY + 0.07 * s, 0.22 * s, [1, 0.12, 0.55], [-0.1, 1, 0.12], [0.6, -0.9, -0.3]);
        fingers(sd, 'open');
      }
      break;
    case 'point': {
      const jab = 0.03 * s * Math.max(0, Math.sin(TAU * 1.6 * u));
      ik(side, side * sx * 0.55, bs.shoulderY - 0.06 * s, 0.5 * s + jab, 0.4, -0.9, -0.1, -0.15);
      palm(side, 0.2, -0.1);
      fingers(side, 'point');
      break;
    }
    case 'hand_chest':
      // flach auf das Brustbein, Finger schräg nach oben zur anderen Schulter
      a.placeHand(pose, side, side * 0.03 * s, bs.chestY + 0.015 * s, bs.dChestF + 0.024 * s + bs.bust * 0.55, [-1, 0.45, 0.1], [0, 0, -1], [0.75, -0.75, 0.05]);
      fingers(side, 'flat');
      break;
    case 'beat': {
      const b = Math.pow(Math.abs(Math.sin(TAU * 1.5 * u)), 1.5);
      a.placeHand(pose, side, side * (sx - 0.01 * s), bs.waistY + 0.17 * s - 0.07 * s * b, 0.31 * s, [-0.1, 0.55 - 0.5 * b, 1], [-1, -0.2, 0.1], [0.6, -0.9, -0.2]);
      // Aufzählen: Daumen und Zeigefinger bilden einen Ring, der im Takt aufgeht
      fingers(side, 'ring', 'open', 0.55 * (1 - b));
      break;
    }
    case 'fist': {
      const sh = 0.012 * s * Math.sin(t * 38);
      a.placeHand(pose, side, side * (sx * 0.85), bs.chestY + 0.09 * s + sh, 0.27 * s, [-0.05, 1, 0.25], [-0.75, 0.1, -0.7], [0.6, -0.85, 0.1]);
      fingers(side, 'fist');
      break;
    }
    case 'wave_off': {
      const k = smooth((u - 0.15) / 0.55);
      ik(side, side * (0.06 * s + (sx + 0.22 * s) * k), bs.chestY - 0.06 * s, (0.26 - 0.08 * k) * s, 0.8, -0.6, -0.2);
      palm(side, 0.3 + 0.9 * k, -0.4 * k);
      fingers(side, 'relaxed', 'open', k);
      break;
    }
    case 'arms_wide':
      for (const sd of [1, -1]) {
        a.placeHand(pose, sd, sd * (sx + 0.33 * s), bs.shoulderY - 0.13 * s, 0.2 * s, [1, 0.32, 0.4], [-0.3, 0.6, 0.75], [0.5, -0.85, -0.45]);
        fingers(sd, 'open');
      }
      break;
    case 'hands_hips':
      for (const sd of [1, -1]) {
        // Hand auf den Beckenkamm: Finger nach vorn unten, Daumen nach hinten, Ellbogen weit außen
        a.placeHand(pose, sd, sd * (bs.hipW + 0.026 * s), bs.waistY - 0.045 * s, 0.01 * s, [-0.12, -0.42, 1], [-1, -0.12, 0], [1, -0.05, -0.55]);
        fingers(sd, 'hip');
      }
      break;
    case 'arms_crossed': {
      const z = Math.max(bs.dChestF, bs.dWaistF) + bs.bust * 0.6;
      ik(1, -0.11 * s, bs.chestY - 0.13 * s, z + 0.05 * s, 1, -0.3, 0.3, 0, -0.3);
      ik(-1, 0.11 * s, bs.chestY - 0.1 * s, z + 0.09 * s, 1, -0.3, 0.3, 0, -0.3);
      fingers(1, 'cup');
      fingers(-1, 'cup');
      break;
    }
    case 'chin': {
      // Hand am Kinn, der andere Arm stützt den Ellbogen
      const chinY = hd.c.y - hd.hh * 0.95;
      const tap = 0.004 * s * Math.sin(t * 5);
      // Faust locker unter dem Kinn, der Zeigefinger liegt an der Wange
      a.placeHand(pose, side, side * 0.022 * s, chinY - 0.052 * s + tap, hd.c.z + hd.hd * 0.8 + 0.016 * s, [-0.12, 1, -0.12], [-0.35, 0, -1], [0.45, -1, 0.2]);
      fingers(side, 'think');
      fingers(-side, 'cup');
      const z = Math.max(bs.dChestF, bs.dWaistF) + bs.bust * 0.6;
      ik(-side, side * 0.07 * s, bs.chestY - 0.16 * s, z + 0.07 * s, 1, -0.4, 0.2, 0, -0.3);
      break;
    }
    case 'scratch_head': {
      const sc = 0.008 * s * Math.sin(t * 22);
      ik(side, side * (hd.hw + 0.03 * s), hd.c.y + hd.hh * 0.35 + sc, hd.c.z - 0.01 * s, 0.6, 0.6, -0.5, -0.4);
      palm(side, 0.2, -0.6);
      fingers(side, 'claw');
      break;
    }
    case 'wring': {
      const r = 0.012 * s;
      const z = Math.max(bs.dWaistF, bs.dChestF * 0.8) + 0.1 * s;
      for (const sd of [1, -1]) {
        const ph = t * 4.2 + (sd > 0 ? 0 : Math.PI);
        ik(sd, sd * 0.035 * s + Math.cos(ph) * r * 0.5, bs.waistY + 0.04 * s + Math.sin(ph) * r, z, 0.9, -0.6, -0.2);
        palm(sd, 0.9, -0.2);
        fingers(sd, 'mug', 'cup', 0.5 + 0.5 * Math.sin(ph));
      }
      break;
    }
    default:
      break;
  }
}

/** Maske der Armknochen (für das Überblenden; die Finger folgen ihrer Hand) */
export function armMask(count: number, sides: 'left' | 'right' | 'both', withShoulders = false): Float32Array {
  const m = new Float32Array(count);
  const L = [B.L_UARM, B.L_FARM, B.L_HAND];
  const R = [B.R_UARM, B.R_FARM, B.R_HAND];
  if (sides !== 'right') for (const b of L) m[b] = 1;
  if (sides !== 'left') for (const b of R) m[b] = 1;
  if (withShoulders) {
    if (sides !== 'right') m[B.L_SHO] = 1;
    if (sides !== 'left') m[B.R_SHO] = 1;
  }
  return m;
}
