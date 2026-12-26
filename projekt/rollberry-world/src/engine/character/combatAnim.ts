import * as THREE from 'three';
import { B } from './rig';
import { GRIP_Y } from './proportions';
import type { Animator, Pose } from './animator';

/**
 * Kampfhaltung, Kampf-Einmalanimationen und Zustandsposen für das prozedurale Figurenskelett.
 * Alle Posen werden aus „Kanälen“ (Becken, Rumpf, Kopf, Fuß- und Handziele, Waffenrichtung) aufgebaut;
 * Einmalanimationen sind Schlüsselbildfolgen über diese Kanäle, ausgehend von der Kampfhaltung.
 * Koordinaten im Figurenraum: +Z vorn, +X links der Figur, +Y oben.
 */

export type AnimAction =
  | 'attack_melee' | 'attack_heavy' | 'shoot_bow' | 'shoot_crossbow' | 'cast' | 'cast_heal' | 'drink' | 'hit' | 'dodge' | 'death' | 'throw'
  /** Kreaturen: Drohgebärde */
  | 'roar';

export type AnimStatus = 'none' | 'asleep' | 'prone' | 'paralyzed' | 'frightened' | 'restrained';

/** Griffart der Haupthandwaffe */
export type GripKind = 'none' | 'blade' | 'thrust' | 'great' | 'spear' | 'staff' | 'bow' | 'crossbow';
/** Nutzung der Nebenhand */
export type OffGrip = 'free' | 'shield' | 'book' | 'lantern';

export function gripOf(kind: string | null): GripKind {
  switch (kind) {
    case null:
      return 'none';
    case 'dagger':
    case 'rapier':
      return 'thrust';
    case 'greatsword':
      return 'great';
    case 'spear':
      return 'spear';
    case 'staff':
    case 'hoe':
    case 'fishing_rod':
      return 'staff';
    case 'bow_short':
    case 'bow_long':
      return 'bow';
    case 'crossbow':
      return 'crossbow';
    default:
      // sword, longsword, axe, hammer, sickle, ladle, mace, scimitar, warhammer, battleaxe und Unbekanntes
      return 'blade';
  }
}

export function offGripOf(kind: string | null): OffGrip {
  if (kind === 'shield_round' || kind === 'shield_heater') return 'shield';
  if (kind === 'book') return 'book';
  if (kind === 'lantern' || kind === 'torch') return 'lantern';
  // Laute hängt am Rücken; Unbekanntes wird wie eine freie Hand behandelt
  return 'free';
}

/** Wurfwaffen, die beim Werfen selbst fliegen (statt einer Phiole) */
export function isThrowable(kind: string | null): boolean {
  return kind === 'dagger' || kind === 'axe' || kind === 'spear' || kind === 'hammer' || kind === 'sickle';
}

export interface ActionTiming {
  dur: number;
  impact: number;
  fadeIn: number;
  fadeOut: number;
}

export function actionTiming(action: AnimAction, grip: GripKind): ActionTiming {
  switch (action) {
    case 'attack_melee':
      return grip === 'thrust' || grip === 'spear' ? { dur: 0.58, impact: 0.27, fadeIn: 0.08, fadeOut: 0.16 } : grip === 'great' ? { dur: 0.8, impact: 0.45, fadeIn: 0.08, fadeOut: 0.18 } : { dur: 0.64, impact: 0.3, fadeIn: 0.08, fadeOut: 0.16 };
    case 'attack_heavy':
      return { dur: 0.92, impact: 0.53, fadeIn: 0.1, fadeOut: 0.2 };
    case 'shoot_bow':
      return { dur: 1.15, impact: 0.78, fadeIn: 0.12, fadeOut: 0.22 };
    case 'shoot_crossbow':
      return { dur: 0.85, impact: 0.45, fadeIn: 0.1, fadeOut: 0.2 };
    case 'cast':
      return { dur: 0.85, impact: 0.45, fadeIn: 0.1, fadeOut: 0.2 };
    case 'cast_heal':
      return { dur: 0.95, impact: 0.52, fadeIn: 0.1, fadeOut: 0.2 };
    case 'drink':
      return { dur: 1.35, impact: 0.88, fadeIn: 0.12, fadeOut: 0.2 };
    case 'hit':
      return { dur: 0.42, impact: 0.02, fadeIn: 0.04, fadeOut: 0.18 };
    case 'dodge':
      return { dur: 0.5, impact: 0.18, fadeIn: 0.05, fadeOut: 0.18 };
    case 'death':
      return { dur: 1.3, impact: 0.8, fadeIn: 0.06, fadeOut: 0 };
    case 'throw':
      return { dur: 0.75, impact: 0.4, fadeIn: 0.08, fadeOut: 0.18 };
    case 'roar':
      return { dur: 1.2, impact: 0.45, fadeIn: 0.12, fadeOut: 0.25 };
  }
}

// ───────────────────────────── Kanäle ─────────────────────────────

type V = [number, number, number];

type LMode = 'free' | 'grip' | 'shield' | 'book' | 'lantern' | 'string';

interface Ch {
  hipP: V;
  hipR: V;
  spine: V;
  chest: V;
  neck: V;
  head: V;
  lf: V;
  rf: V;
  lfYaw: number;
  rfYaw: number;
  rh: V;
  rPole: V;
  rd: V;
  rr: V;
  lh: V;
  lPole: V;
  /** Nebenhand: Blickrichtung des Schildes bzw. Ausrichtung des Gegenstands */
  ld: V;
  lMode: LMode;
  /** Zweihandgriff: Abstand entlang der Waffe (positiv = Richtung Knauf) */
  lGrip: number;
  lOff: V;
  /** Bogen: Auszug 0..1 */
  draw: number;
  jaw: number;
}

type Key = { u: number; ease?: 'io' | 'in' | 'out' | 'lin' } & Partial<Ch>;

const _q0 = new THREE.Quaternion();
const _q1 = new THREE.Quaternion();
const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

function smooth(t: number): number {
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
}
function easeOf(e: Key['ease'], t: number): number {
  switch (e) {
    case 'in':
      return t * t;
    case 'out':
      return 1 - (1 - t) * (1 - t);
    case 'lin':
      return t;
    default:
      return smooth(t);
  }
}
function lerpV(a: V, b: V, t: number): V {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
function addV(a: V, b: V): V {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
/** Richtungen sphärisch interpolieren (verhindert Umklappen bei großen Drehungen) */
function slerpDir(a: V, b: V, t: number): V {
  _a.set(a[0], a[1], a[2]).normalize();
  _b.set(b[0], b[1], b[2]).normalize();
  const d = _a.dot(_b);
  if (d > 0.9995) return lerpV(a, b, t);
  if (d < -0.9995) {
    // Gegenrichtung: über eine Senkrechte drehen
    _v3.set(1, 0, 0);
    if (Math.abs(_a.x) > 0.9) _v3.set(0, 1, 0);
    _v3.cross(_a).normalize();
    _q0.setFromAxisAngle(_v3, Math.PI * t);
    _a.applyQuaternion(_q0);
    return [_a.x, _a.y, _a.z];
  }
  _q0.setFromUnitVectors(_a, _b);
  _q1.identity().slerp(_q0, t);
  _a.applyQuaternion(_q1);
  return [_a.x, _a.y, _a.z];
}

const DIR_KEYS = new Set<keyof Ch>(['rd', 'rr', 'ld']);

function mixCh(a: Ch, b: Ch, t: number): Ch {
  const out = { ...a };
  for (const k of Object.keys(a) as (keyof Ch)[]) {
    const va = a[k];
    const vb = b[k];
    if (Array.isArray(va) && Array.isArray(vb)) {
      (out as Record<string, unknown>)[k] = DIR_KEYS.has(k) ? slerpDir(va as V, vb as V, t) : lerpV(va as V, vb as V, t);
    } else if (typeof va === 'number' && typeof vb === 'number') {
      (out as Record<string, unknown>)[k] = va + (vb - va) * t;
    } else {
      (out as Record<string, unknown>)[k] = t < 0.5 ? va : vb;
    }
  }
  return out;
}

// ───────────────────────────── Kampfhaltung ─────────────────────────────

/** Kanäle der Kampfhaltung (abhängig von Waffe/Nebenhand, mit Atmung) */
export function stanceChannels(a: Animator): Ch {
  const bs = a.cfg.bs;
  const s = bs.s;
  const t = a.time;
  const L = bs.hipY - bs.ankleY;
  const sx = bs.shoulderX;
  const g = a.grip;
  const breath = Math.sin((t * Math.PI * 2) / 2.8);
  const sway = Math.sin((t * Math.PI * 2) / 5.3 + a.seedValue * 5);
  const yaw0 = g === 'great' ? -0.15 : g === 'bow' ? 0.18 : g === 'crossbow' ? 0.1 : -0.28;
  const ch: Ch = {
    hipP: [sway * 0.012 * s, -0.075 * L + breath * 0.004 * s, 0.015 * s],
    hipR: [0.04, yaw0, 0],
    spine: [0.07, -yaw0 * 0.35, 0],
    chest: [0.03 - breath * 0.015, -yaw0 * 0.25, 0],
    neck: [0.02, -yaw0 * 0.2, 0],
    head: [0, -yaw0 * 0.2, 0],
    lf: [bs.hipX * 1.45 + 0.01 * s, bs.ankleY, 0.15 * s],
    rf: [-bs.hipX * 1.6 - 0.01 * s, bs.ankleY, -0.13 * s],
    lfYaw: 0.05,
    rfYaw: -0.45,
    rh: [-0.85 * sx, bs.waistY + 0.05 * s + breath * 0.005 * s, 0.26 * s],
    rPole: [-0.6, -0.7, -0.3],
    rd: [0.12, 0.78, 0.6],
    rr: [0, -0.6, 0.8],
    lh: [1.0 * sx, bs.chestY - 0.12 * s, 0.22 * s],
    lPole: [0.6, -0.7, -0.3],
    ld: [0.35, 0, 1],
    lMode: 'free',
    lGrip: 0,
    lOff: [0, 0, 0],
    draw: 0,
    jaw: 0,
  };
  const ws = Math.pow(s, 0.6);
  switch (g) {
    case 'thrust':
      if (a.cfg.mainKind === 'dagger') {
        ch.rh = [-0.75 * sx, bs.waistY + 0.08 * s, 0.28 * s];
        ch.rd = [0.15, 0.3, 1];
      } else {
        ch.rh = [-0.55 * sx, bs.chestY - 0.12 * s, 0.36 * s];
        ch.rd = [0.1, 0.22, 1];
        // Fechterhaltung: freie Hand in die Hüfte gestützt
        ch.lh = [bs.hipW + 0.07 * s, bs.waistY + 0.01 * s, -0.02 * s];
        ch.lPole = [1, 0.1, -0.4];
      }
      ch.rr = [0, 1, 0];
      break;
    case 'great':
      ch.rh = [-0.35 * sx, bs.waistY + 0.02 * s, 0.27 * s];
      ch.rd = [0.15, 0.82, 0.55];
      ch.lMode = 'grip';
      ch.lGrip = 0.16 * ws;
      break;
    case 'spear':
      if (a.offGrip === 'shield') {
        ch.rh = [-1.0 * sx, bs.shoulderY + 0.06 * s, 0.08 * s];
        ch.rd = [0.05, -0.12, 1];
      } else {
        ch.rh = [-0.6 * sx, bs.hipY + 0.14 * s, 0.02 * s];
        ch.rd = [0.12, 0.25, 1];
        ch.lMode = 'grip';
        ch.lGrip = -0.42 * ws;
      }
      ch.rr = [0, 1, 0];
      break;
    case 'staff': {
      const below = bs.shoulderY - bs.uArm - bs.fArm - bs.handLen * GRIP_Y + 0.02;
      ch.rh = [-(sx + 0.08 * s), below, 0.2 * s];
      ch.rPole = [-0.4, -0.5, -1];
      ch.rd = [-0.04, 1, 0.12];
      ch.rr = [0, 0, 1];
      // freie Hand: Zauberhand, Handfläche nach vorn
      ch.lh = [0.5 * sx, bs.chestY - 0.06 * s, 0.3 * s];
      break;
    }
    case 'bow':
      // Bogen seitlich vor dem Körper, Zughand locker
      ch.rh = [-1.05 * sx, bs.waistY - 0.03 * s, 0.17 * s];
      ch.rd = [0.12, 0.95, 0.3];
      ch.rr = [0, 0, 1];
      ch.lh = [1.0 * sx, bs.waistY - 0.04 * s, 0.1 * s];
      break;
    case 'crossbow':
      ch.rh = [-0.5 * sx, bs.waistY + 0.04 * s, 0.18 * s];
      ch.rd = [0.04, -0.2, 1];
      ch.rr = [0, 1, 0.2];
      ch.lMode = 'grip';
      ch.lGrip = -0.27 * ws;
      ch.lOff = [0, -0.035 * s, 0];
      break;
    case 'none':
      // Fäuste vor dem Körper (Deckung)
      ch.rh = [-0.6 * sx, bs.shoulderY - 0.15 * s, 0.27 * s];
      ch.lh = [0.5 * sx, bs.shoulderY - 0.1 * s, 0.33 * s];
      ch.rPole = [-0.7, -0.7, 0];
      ch.lPole = [0.7, -0.7, 0];
      break;
  }
  if (ch.lMode === 'free') {
    switch (a.offGrip) {
      case 'shield':
        ch.lMode = 'shield';
        ch.lh = [0.7 * sx, bs.chestY - 0.08 * s, 0.3 * s];
        break;
      case 'book':
        ch.lMode = 'book';
        ch.lh = [0.75 * sx, bs.waistY + 0.08 * s, 0.2 * s];
        break;
      case 'lantern':
        ch.lMode = 'lantern';
        ch.lh = [1.0 * sx, bs.waistY, 0.2 * s];
        break;
    }
  }
  return ch;
}

const _hq = new THREE.Quaternion();

/** Kanäle → Pose (IK für Beine und Arme, Requisitenausrichtung) */
function applyChannels(a: Animator, pose: Pose, ch: Ch): void {
  pose.p[0] = ch.hipP[0];
  pose.p[1] = ch.hipP[1];
  pose.p[2] = ch.hipP[2];
  pose.e(B.HIPS, ch.hipR[0], ch.hipR[1], ch.hipR[2], 'YXZ');
  pose.e(B.SPINE, ch.spine[0], ch.spine[1], ch.spine[2], 'YXZ');
  pose.e(B.CHEST, ch.chest[0], ch.chest[1], ch.chest[2], 'YXZ');
  pose.e(B.NECK, ch.neck[0], ch.neck[1], ch.neck[2], 'YXZ');
  pose.e(B.HEAD, ch.head[0], ch.head[1], ch.head[2], 'YXZ');
  a.legIK(pose, 1, ch.lf[0], ch.lf[1], ch.lf[2], 0, ch.lfYaw);
  a.legIK(pose, -1, ch.rf[0], ch.rf[1], ch.rf[2], 0, ch.rfYaw);
  // rechte Hand + Haupthandwaffe
  const hq = a.armIK(pose, -1, ch.rh[0], ch.rh[1], ch.rh[2], ch.rPole[0], ch.rPole[1], ch.rPole[2], 0, 0);
  _hq.copy(hq);
  if (a.cfg.mainKind) a.aimProp(pose, B.PROP_R, _hq, ch.rd[0], ch.rd[1], ch.rd[2], ch.rr[0], ch.rr[1], ch.rr[2]);
  // linke Hand
  let lx = ch.lh[0], ly = ch.lh[1], lz = ch.lh[2];
  if (ch.lMode === 'grip') {
    _v0.set(ch.rd[0], ch.rd[1], ch.rd[2]).normalize();
    lx = ch.rh[0] - _v0.x * ch.lGrip + ch.lOff[0];
    ly = ch.rh[1] - _v0.y * ch.lGrip + ch.lOff[1];
    lz = ch.rh[2] - _v0.z * ch.lGrip + ch.lOff[2];
  }
  if (ch.lMode === 'string' && a.cfg.bowString) {
    // Sehne: Ruhepunkt am Bogen ↔ Ankerpunkt am Mundwinkel
    a.fk(pose, B.PROP_R, _v0, _q0);
    const rest = _v1.set(0, 0, -a.cfg.bowString).applyQuaternion(_q0).add(_v0);
    a.fk(pose, B.HEAD, _v2, _q1);
    const anchor = _v3.copy(a.cfg.mouth).add(_a.set(0.035 * a.cfg.bs.s, -0.01 * a.cfg.bs.s, -0.03 * a.cfg.bs.s)).applyQuaternion(_q1).add(_v2);
    const nock = rest.lerp(anchor, ch.draw);
    lx = nock.x;
    ly = nock.y;
    lz = nock.z;
    // Streckung der Sehne (Knochen LINE skaliert entlang −Z des Griffs)
    _a.copy(nock).sub(_v0).applyQuaternion(_q1.copy(_q0).invert());
    pose.props.draw = Math.max(1, -_a.z / a.cfg.bowString);
  }
  const lq = a.armIK(pose, 1, lx, ly, lz, ch.lPole[0], ch.lPole[1], ch.lPole[2], 0, 0);
  // Fingerposen (gehaltene Gegenstände setzt der Animator ohnehin auf ihren Griff)
  handsFor(a, pose, ch.lMode);
  if (ch.lMode === 'shield') {
    a.orientShield(pose, lq, ch.ld[0], ch.ld[1], ch.ld[2]);
  } else if (ch.lMode === 'book') {
    a.aimProp(pose, B.PROP_L, lq, 0, 1, 0.1, -0.5, 0, 1);
  } else if (ch.lMode === 'string') {
    // Pfeil von der Nocke zum Bogengriff
    a.fk(pose, B.PROP_R, _v0, _q0);
    a.aimProp(pose, B.PROP_L, lq, _v0.x - lx, _v0.y - ly, _v0.z - lz, 0, 1, 0);
  }
  a.actJaw = ch.jaw;
}

/** Fingerposen der Kampfhaltung: unbewaffnet Fäuste, Zauberhand offen, Sehnenhand zupfend */
function handsFor(a: Animator, pose: Pose, lMode: LMode): void {
  if (!a.cfg.mainKind) pose.hand(-1, 'fist');
  switch (lMode) {
    case 'grip':
    case 'lantern':
      pose.hand(1, 'grip');
      break;
    case 'shield':
      pose.hand(1, 'fist');
      break;
    case 'book':
      pose.hand(1, 'book');
      break;
    case 'string':
      pose.hand(1, 'pinch');
      break;
    default:
      if (a.grip === 'none') pose.hand(1, 'fist');
      else if (a.grip === 'staff') pose.hand(1, 'open');
      else if (a.grip === 'thrust') pose.hand(1, 'cup');
  }
}

/** Kampfhaltung (Zustand) */
export function evalStance(a: Animator, pose: Pose): void {
  applyChannels(a, pose, stanceChannels(a));
}

/** Nur die Arme in Kampfhaltung (beim Gehen/Laufen im Kampf), Rumpf/Beine bleiben aus der Fortbewegung */
export function stanceArms(a: Animator, pose: Pose): void {
  const ch = stanceChannels(a);
  const hq = a.armIK(pose, -1, ch.rh[0], ch.rh[1] + 0.02 * a.cfg.bs.s, ch.rh[2], ch.rPole[0], ch.rPole[1], ch.rPole[2], 0, 0);
  _hq.copy(hq);
  if (a.cfg.mainKind) a.aimProp(pose, B.PROP_R, _hq, ch.rd[0], ch.rd[1], ch.rd[2], ch.rr[0], ch.rr[1], ch.rr[2]);
  if (ch.lMode === 'free' && a.grip !== 'none' && a.grip !== 'staff') return;
  let lx = ch.lh[0], ly = ch.lh[1], lz = ch.lh[2];
  if (ch.lMode === 'grip') {
    _v0.set(ch.rd[0], ch.rd[1], ch.rd[2]).normalize();
    lx = ch.rh[0] - _v0.x * ch.lGrip + ch.lOff[0];
    ly = ch.rh[1] + 0.02 * a.cfg.bs.s - _v0.y * ch.lGrip + ch.lOff[1];
    lz = ch.rh[2] - _v0.z * ch.lGrip + ch.lOff[2];
  }
  const lq = a.armIK(pose, 1, lx, ly, lz, ch.lPole[0], ch.lPole[1], ch.lPole[2], 0, 0);
  handsFor(a, pose, ch.lMode);
  if (ch.lMode === 'shield') a.orientShield(pose, lq, ch.ld[0], ch.ld[1], ch.ld[2]);
  else if (ch.lMode === 'book') a.aimProp(pose, B.PROP_L, lq, 0, 1, 0.1, -0.5, 0, 1);
}

// ───────────────────────────── Zustandsposen ─────────────────────────────

/** Am Boden liegend (Rückenlage, Glieder ausgebreitet) */
export function evalDown(a: Animator, pose: Pose): void {
  const bs = a.cfg.bs;
  const back = Math.max(bs.dChestB, bs.dHipB) * 0.95;
  const r = a.seedValue;
  pose.p[0] = 0;
  pose.p[1] = back - bs.hipY;
  pose.p[2] = bs.H / 2 - bs.hipY;
  pose.e(B.HIPS, -Math.PI / 2, 0, 0.04);
  pose.e(B.SPINE, 0.02, 0.05, 0);
  pose.e(B.CHEST, -0.04, -0.04, 0);
  pose.e(B.NECK, 0.12, 0, 0);
  pose.e(B.HEAD, 0.1, r > 0.5 ? 0.6 : -0.6, 0.1);
  const ab = a.cfg.armAbd;
  pose.e(B.L_UARM, -0.3, 0.1, ab + 0.95);
  pose.e(B.R_UARM, -0.25, -0.15, -ab - 0.7);
  pose.e(B.L_FARM, -0.35, 0, 0);
  pose.e(B.R_FARM, -0.7, 0, 0);
  pose.e(B.L_HAND, 0, -0.4, 0.2);
  pose.e(B.R_HAND, 0, 0.4, -0.2);
  pose.hand(1, 'relaxed', 'open', 0.5);
  pose.hand(-1, 'relaxed', 'cup', 0.5);
  pose.e(B.L_THIGH, -0.45, 0, 0.14);
  pose.e(B.L_SHIN, 0.85, 0, 0);
  pose.e(B.L_FOOT, -0.15, 0.2, 0);
  pose.e(B.R_THIGH, 0.02, 0, -0.12);
  pose.e(B.R_SHIN, 0.08, 0, 0);
  pose.e(B.R_FOOT, -0.3, -0.35, 0);
  pose.eyesClosed = 1;
}

/** Verängstigt: geduckt, Arme schützend vor dem Gesicht, zitternd */
export function evalCower(a: Animator, pose: Pose): void {
  const bs = a.cfg.bs;
  const s = bs.s;
  const t = a.time;
  const L = bs.hipY - bs.ankleY;
  const tr = Math.sin(t * 31) * 0.5 + Math.sin(t * 23.7) * 0.5;
  pose.p[1] = -0.2 * L;
  pose.p[2] = -0.04 * s;
  pose.e(B.HIPS, 0.15, 0, 0);
  pose.e(B.SPINE, 0.3, 0, 0);
  pose.e(B.CHEST, 0.18 + tr * 0.015, 0.02 * tr, 0);
  pose.e(B.NECK, 0.15, 0, 0);
  pose.e(B.HEAD, 0.25 + tr * 0.02, 0.03 * tr, 0);
  a.legIK(pose, 1, bs.hipX * 1.25, bs.ankleY, 0.06 * s, 0, 0.15);
  a.legIK(pose, -1, -bs.hipX * 1.25, bs.ankleY, 0.0, 0, -0.15);
  a.fk(pose, B.HEAD, _v0, _q0);
  a.armIK(pose, -1, _v0.x + 0.03 * s, _v0.y - 0.04 * s, _v0.z + 0.17 * s, -0.8, -0.6, -0.2, 0, 0);
  a.armIK(pose, 1, _v0.x - 0.03 * s, _v0.y + 0.02 * s, _v0.z + 0.15 * s, 0.8, -0.6, -0.2, 0, 0);
  pose.hand(1, 'open', 'claw', 0.5 + 0.5 * tr);
  pose.hand(-1, 'open', 'claw', 0.5 - 0.5 * tr);
}

/** Festgesetzt (Netz): Arme an den Körper gepresst, windet sich */
export function evalStruggle(a: Animator, pose: Pose): void {
  const bs = a.cfg.bs;
  const s = bs.s;
  const t = a.time;
  const w1 = Math.sin(t * 4.2), w2 = Math.sin(t * 4.2 + 0.6), w3 = Math.sin(t * 3.3);
  pose.p[0] = w3 * 0.01 * s;
  pose.p[1] = -0.012 * s;
  pose.e(B.HIPS, 0, w1 * 0.12, w3 * 0.03, 'YXZ');
  pose.e(B.SPINE, 0.05, w2 * 0.18, w3 * 0.06, 'YXZ');
  pose.e(B.CHEST, -0.04, w2 * 0.12, -w3 * 0.08, 'YXZ');
  pose.e(B.NECK, 0.05, Math.sin(t * 3.7) * 0.15, 0, 'YXZ');
  pose.e(B.HEAD, -0.05, Math.sin(t * 3.7 + 0.5) * 0.25, Math.sin(t * 2.9) * 0.08, 'YXZ');
  a.legIK(pose, 1, bs.hipX * 0.85, bs.ankleY, 0.01 * s, 0, 0.05);
  a.legIK(pose, -1, -bs.hipX * 0.85, bs.ankleY, 0.01 * s, 0, -0.05);
  const pull = Math.sin(t * 5.1) * 0.02 * s;
  a.armIK(pose, -1, -(bs.waistW + bs.rUArm + 0.03 * s), bs.waistY - 0.03 * s + pull, 0.05 * s, -1, 0, -0.2, 0, 0);
  a.armIK(pose, 1, bs.waistW + bs.rUArm + 0.03 * s, bs.waistY - 0.03 * s - pull, 0.05 * s, 1, 0, -0.2, 0, 0);
  pose.hand(1, 'fist');
  pose.hand(-1, 'fist');
}

// ───────────────────────────── Einmalanimationen ─────────────────────────────

/** Schlüsselbilder einer Aktion (ohne Anfangs-/Endbild = Kampfhaltung) */
function actionKeys(a: Animator, action: AnimAction, st: Ch): Key[] {
  const bs = a.cfg.bs;
  const s = bs.s;
  const sx = bs.shoulderX;
  const L = bs.hipY - bs.ankleY;
  const Y = bs.shoulderY;
  const P = (xs: number, yo: number, z: number): V => [xs * sx, Y + yo * s, z * s];
  const g = a.grip;
  const twoHand = st.lMode === 'grip';
  const free = st.lMode === 'free';
  switch (action) {
    case 'attack_melee': {
      if (g === 'great') return heavyKeys(a, st);
      if (g === 'thrust' || g === 'spear') {
        const sp = g === 'spear' && !twoHand;
        return [
          { u: 0.42, ease: 'io', rh: sp ? P(-1.05, 0.12, -0.12) : P(-0.85, -0.35, 0.0), rd: st.rd, spine: [0.0, -0.25, 0], chest: [-0.06, -0.12, 0], hipP: addV(st.hipP, [0, 0, -0.03 * s]), rf: addV(st.rf, [0, 0, -0.04 * s]) },
          { u: 0.5, ease: 'in', rh: sp ? P(-0.55, 0.0, 0.62) : P(-0.15, -0.28, 0.66), rd: [0.04, 0.04, 1], spine: [0.16, 0.32, 0], chest: [0.08, 0.12, 0], hipP: addV(st.hipP, [0, -0.07 * L, 0.13 * s]), lf: addV(st.lf, [0, 0, 0.22 * s]) },
          { u: 0.64, ease: 'out', rh: sp ? P(-0.55, 0.0, 0.6) : P(-0.15, -0.3, 0.62), rd: [0.04, 0.0, 1], spine: [0.16, 0.3, 0], chest: [0.08, 0.1, 0], hipP: addV(st.hipP, [0, -0.07 * L, 0.12 * s]), lf: addV(st.lf, [0, 0, 0.22 * s]) },
        ];
      }
      if (g === 'none') {
        return [
          { u: 0.4, ease: 'io', rh: P(-0.75, -0.32, 0.08), spine: [0.04, -0.3, 0] },
          { u: 0.52, ease: 'in', rh: P(-0.1, -0.22, 0.66), spine: [0.12, 0.38, 0], chest: [0.05, 0.12, 0], hipP: addV(st.hipP, [0, -0.02 * L, 0.06 * s]) },
          { u: 0.66, ease: 'out', rh: P(-0.12, -0.24, 0.6), spine: [0.12, 0.35, 0], chest: [0.05, 0.1, 0] },
        ];
      }
      // Schwung (Klingen, Äxte, Keulen, Stab, Fernwaffen als Schlagwaffe)
      const keys: Key[] = [
        { u: 0.36, ease: 'io', rh: P(-1.05, 0.2, -0.04), rd: [-0.35, 0.55, -0.75], rr: [-0.2, 0.75, 0.6], rPole: [-0.9, 0.2, -0.4], spine: [-0.04, -0.42, 0], chest: [-0.08, -0.15, 0], head: [0, 0.25, 0], hipP: addV(st.hipP, [0, 0, -0.03 * s]) },
        { u: 0.48, ease: 'in', rh: P(0.2, -0.78, 0.5), rd: [0.5, -0.35, 0.8], rr: [0.6, -0.8, -0.1], rPole: [-0.6, -0.5, -0.6], spine: [0.22, 0.45, 0], chest: [0.1, 0.15, 0], head: [0.05, -0.3, 0], hipP: addV(st.hipP, [0, -0.05 * L, 0.07 * s]), lf: addV(st.lf, [0, 0, 0.12 * s]) },
        { u: 0.62, ease: 'out', rh: P(0.35, -0.88, 0.36), rd: [0.72, -0.5, 0.48], rr: [0.6, -0.8, -0.1], rPole: [-0.6, -0.5, -0.6], spine: [0.24, 0.5, 0], chest: [0.1, 0.18, 0], head: [0.05, -0.35, 0], hipP: addV(st.hipP, [0, -0.05 * L, 0.07 * s]), lf: addV(st.lf, [0, 0, 0.12 * s]) },
      ];
      if (free && g === 'blade') for (const k of keys.slice(0, 1)) k.lh = P(0.85, -0.25, 0.32);
      return keys;
    }
    case 'attack_heavy':
      return heavyKeys(a, st);
    case 'shoot_bow': {
      const aim: Partial<Ch> = {
        hipR: [0.04, 0.5, 0],
        spine: [0.04, 0.25, 0],
        chest: [-0.02, 0.25, 0],
        neck: [0.0, -0.3, 0],
        head: [0.02, -0.68, 0],
        lf: [bs.hipX * 1.1, bs.ankleY, -0.16 * s],
        rf: [-bs.hipX * 0.9, bs.ankleY, 0.18 * s],
        lfYaw: 0.9,
        rfYaw: 0.75,
        rh: [-0.1 * s, Y - 0.01 * s, 0.72 * s],
        rPole: [-0.9, -0.3, 0.1],
        rd: [-0.12, 1, 0.02],
        rr: [0, 0, 1],
        lMode: 'string',
        lPole: [0.7, 0.5, -0.6],
        hipP: [0, -0.04 * L, 0],
      };
      return [
        { u: 0.2, ease: 'io', ...aim, draw: 0 },
        { u: 0.6, ease: 'io', ...aim, draw: 1 },
        { u: 0.67, ease: 'lin', ...aim, draw: 1 },
        { u: 0.69, ease: 'out', ...aim, draw: 0 },
        { u: 0.8, ease: 'out', ...aim, draw: 0, lMode: 'free', lh: P(0.2, 0.05, 0.0) },
      ];
    }
    case 'shoot_crossbow': {
      const ws = Math.pow(s, 0.6);
      const aim: Partial<Ch> = {
        hipR: [0.02, 0.22, 0],
        spine: [0.02, 0.1, 0],
        chest: [0, 0.05, 0],
        neck: [0.05, -0.15, 0],
        head: [0.12, -0.2, -0.12],
        rh: [-0.42 * sx, Y - 0.07 * s, 0.3 * s],
        rd: [0.02, 0.03, 1],
        rr: [0, 1, 0],
        lMode: 'grip',
        lGrip: -0.27 * ws,
        lOff: [0, -0.035 * s, 0],
      };
      return [
        { u: 0.35, ease: 'io', ...aim },
        { u: 0.5, ease: 'lin', ...aim },
        { u: 0.56, ease: 'out', ...aim, rd: [0.02, 0.22, 1], rh: [-0.42 * sx, Y - 0.04 * s, 0.26 * s], hipP: addV(st.hipP, [0, 0, -0.025 * s]) },
        { u: 0.72, ease: 'io', ...aim },
      ];
    }
    case 'cast': {
      if (g === 'staff') {
        const keys: Key[] = [
          { u: 0.38, ease: 'io', rh: P(-0.95, -0.25, 0.12), rd: [0.0, 1, -0.15], spine: [-0.04, -0.15, 0], chest: [-0.08, 0, 0], lh: P(0.4, -0.45, 0.18) },
          { u: 0.53, ease: 'in', rh: P(-0.6, 0.05, 0.42), rd: [0.0, 0.7, 0.72], spine: [0.15, 0.1, 0], chest: [0.06, 0, 0], hipP: addV(st.hipP, [0, -0.02 * L, 0.06 * s]), lh: P(0.25, -0.1, 0.62), lf: addV(st.lf, [0, 0, 0.1 * s]) },
          { u: 0.72, ease: 'out', rh: P(-0.62, 0.02, 0.4), rd: [0.0, 0.72, 0.7], spine: [0.15, 0.1, 0], chest: [0.06, 0, 0], hipP: addV(st.hipP, [0, -0.02 * L, 0.06 * s]), lh: P(0.25, -0.12, 0.6), lf: addV(st.lf, [0, 0, 0.1 * s]) },
        ];
        if (st.lMode === 'book') for (const k of keys) delete k.lh;
        return keys;
      }
      const keepL = st.lMode === 'shield' || st.lMode === 'book' || st.lMode === 'lantern' || twoHand;
      const keys: Key[] = [
        { u: 0.38, ease: 'io', rh: P(-0.35, -0.42, 0.18), lh: P(0.35, -0.42, 0.18), spine: [0.08, 0, 0], chest: [0.04, 0, 0], hipP: addV(st.hipP, [0, -0.03 * L, 0]) },
        { u: 0.53, ease: 'in', rh: P(-0.3, -0.12, 0.64), lh: P(0.3, -0.12, 0.64), spine: [0.16, 0.05, 0], chest: [0.06, 0, 0], hipP: addV(st.hipP, [0, -0.02 * L, 0.06 * s]), lf: addV(st.lf, [0, 0, 0.1 * s]) },
        { u: 0.72, ease: 'out', rh: P(-0.3, -0.14, 0.6), lh: P(0.3, -0.14, 0.6), spine: [0.16, 0.05, 0], chest: [0.06, 0, 0], hipP: addV(st.hipP, [0, -0.02 * L, 0.06 * s]), lf: addV(st.lf, [0, 0, 0.1 * s]) },
      ];
      for (const k of keys) {
        if (keepL) delete k.lh;
        else k.lMode = 'free';
        if (twoHand) delete k.rh;
      }
      return keys;
    }
    case 'cast_heal': {
      const keepL = st.lMode === 'shield' || st.lMode === 'lantern' || twoHand;
      const keys: Key[] = [
        { u: 0.42, ease: 'io', rh: P(-1.15, 0.42, 0.18), lh: P(1.15, 0.42, 0.18), rPole: [-0.8, -0.2, -0.5], lPole: [0.8, -0.2, -0.5], head: [-0.32, 0, 0], neck: [-0.1, 0, 0], chest: [-0.1, 0, 0], spine: [0.0, 0, 0] },
        { u: 0.56, ease: 'io', rh: P(-0.32, -0.3, 0.24), lh: P(0.32, -0.3, 0.24), head: [0.22, 0, 0], neck: [0.08, 0, 0], chest: [0.06, 0, 0], spine: [0.1, 0, 0] },
        { u: 0.72, ease: 'out', rh: P(-0.3, -0.32, 0.24), lh: P(0.3, -0.32, 0.24), head: [0.18, 0, 0], neck: [0.06, 0, 0], chest: [0.06, 0, 0], spine: [0.1, 0, 0] },
      ];
      for (const k of keys) {
        if (g === 'staff') {
          k.rd = [0, 1, 0.1];
          if (k.u < 0.5) k.rh = P(-0.95, 0.15, 0.2);
          else delete k.rh;
        } else if (twoHand || g === 'bow' || g === 'crossbow') delete k.rh;
        if (keepL || st.lMode === 'book') delete k.lh;
        else k.lMode = 'free';
      }
      return keys;
    }
    case 'drink': {
      // Mund in Ruhelage (Kopfknochen + Mundversatz)
      const m = a.cfg.mouth;
      const hb = bs.bones[B.HEAD];
      const mouth: V = [hb.x + m.x - 0.015 * s, hb.y + m.y - 0.07 * s, hb.z + m.z + 0.1 * s];
      const keys: Key[] = [
        { u: 0.22, ease: 'io', rh: [-(bs.hipW + 0.04 * s), bs.hipY + 0.05 * s, 0.05 * s], rd: [0, 1, 0.2], rr: [0, 0, 1], rPole: [-1, -0.2, -0.3] },
        { u: 0.45, ease: 'io', rh: mouth, rd: [0, 0.9, 0.3], rr: [0, -0.3, 1], rPole: [-0.8, -0.8, 0.1], head: [-0.05, 0, 0] },
        { u: 0.6, ease: 'io', rh: addV(mouth, [0, 0.025 * s, -0.02 * s]), rd: [0, 0.55, -0.83], rr: [0, 0.83, 0.55], rPole: [-0.8, -0.8, 0.1], head: [-0.36, 0, 0], neck: [-0.12, 0, 0] },
        { u: 0.74, ease: 'lin', rh: addV(mouth, [0, 0.025 * s, -0.02 * s]), rd: [0, 0.55, -0.83], rr: [0, 0.83, 0.55], rPole: [-0.8, -0.8, 0.1], head: [-0.36, 0, 0], neck: [-0.12, 0, 0] },
        { u: 0.88, ease: 'io', rh: [-(bs.hipW + 0.04 * s), bs.hipY + 0.05 * s, 0.05 * s], rd: [0, 1, 0.2], rr: [0, 0, 1], rPole: [-1, -0.2, -0.3] },
      ];
      // Zweihandwaffe ist während des Trinkens weggesteckt: Nebenhand locker an der Seite
      if (st.lMode === 'grip' || st.lMode === 'free') {
        for (const k of keys) {
          k.lMode = 'free';
          k.lh = [0.95 * sx, bs.waistY - 0.03 * s, 0.1 * s];
          k.lPole = [0.6, -0.7, -0.3];
        }
      }
      return keys;
    }
    case 'throw':
      return [
        { u: 0.42, ease: 'io', rh: P(-1.05, 0.2, -0.16), rd: [0, 0.65, -0.75], rr: [0, 0.75, 0.65], rPole: [-0.9, 0.1, -0.4], spine: [-0.08, -0.45, 0], chest: [-0.1, -0.15, 0], head: [0, 0.3, 0], hipP: addV(st.hipP, [0, 0, -0.04 * s]), rf: addV(st.rf, [0, 0, -0.04 * s]), ...(free ? { lh: P(0.75, -0.15, 0.45) } : {}) },
        { u: 0.53, ease: 'in', rh: P(-0.35, -0.12, 0.55), rd: [0.1, 0.1, 1], rr: [0, 1, -0.1], spine: [0.2, 0.4, 0], chest: [0.08, 0.15, 0], head: [0.02, -0.35, 0], hipP: addV(st.hipP, [0, -0.04 * L, 0.08 * s]), lf: addV(st.lf, [0, 0, 0.12 * s]) },
        { u: 0.7, ease: 'out', rh: P(0.0, -0.7, 0.42), rd: [0.3, -0.5, 0.8], spine: [0.24, 0.45, 0], chest: [0.1, 0.15, 0], head: [0.04, -0.4, 0], hipP: addV(st.hipP, [0, -0.04 * L, 0.08 * s]), lf: addV(st.lf, [0, 0, 0.12 * s]) },
      ];
    case 'hit': {
      const side = a.seedValue > 0.5 ? 1 : -1;
      return [
        { u: 0.22, ease: 'out', chest: [-0.28, side * 0.15, side * 0.06], spine: [-0.1, side * 0.08, 0], head: [-0.25, -side * 0.2, 0], neck: [-0.1, 0, 0], hipP: addV(st.hipP, [0, -0.02 * L, -0.07 * s]), rh: addV(st.rh, [-0.06 * s, 0.07 * s, -0.08 * s]), lh: addV(st.lh, [0.06 * s, 0.07 * s, -0.06 * s]), jaw: 0.6 },
      ];
    }
    case 'dodge': {
      const side = a.seedValue > 0.5 ? 1 : -1;
      return [
        { u: 0.32, ease: 'out', hipP: addV(st.hipP, [side * 0.24 * s, -0.12 * L, -0.03 * s]), hipR: [0.08, st.hipR[1] + side * 0.2, side * 0.1], spine: [0.2, 0, -side * 0.18], chest: [0.1, 0, -side * 0.1], head: [0.1, -side * 0.15, side * 0.1], lf: addV(st.lf, [side * 0.22 * s, 0, 0]), rf: addV(st.rf, [side * 0.16 * s, 0, 0]) },
        { u: 0.55, ease: 'io', hipP: addV(st.hipP, [side * 0.22 * s, -0.08 * L, -0.02 * s]), spine: [0.1, 0, -side * 0.08], lf: addV(st.lf, [side * 0.22 * s, 0, 0]), rf: addV(st.rf, [side * 0.16 * s, 0, 0]) },
      ];
    }
    case 'death':
      return [
        { u: 0.12, ease: 'out', chest: [-0.35, 0.15, 0.08], spine: [-0.15, 0.1, 0], head: [-0.35, -0.2, 0], hipP: addV(st.hipP, [0, -0.03 * L, -0.08 * s]), rh: addV(st.rh, [-0.1 * s, 0.1 * s, -0.08 * s]), lh: addV(st.lh, [0.1 * s, 0.1 * s, -0.06 * s]), jaw: 0.8 },
        { u: 0.28, ease: 'io', chest: [0.15, 0.2, 0.1], spine: [0.2, 0.1, 0.05], head: [0.3, -0.1, 0.1], hipP: addV(st.hipP, [0, -0.25 * L, -0.04 * s]), rh: P(-1.0, -0.95, 0.15), lh: P(1.0, -0.95, 0.1), jaw: 0.4 },
      ];
    case 'roar':
      return [
        { u: 0.3, ease: 'io', rh: P(-1.6, -0.25, 0.25), lh: P(1.6, -0.25, 0.25), rPole: [-0.3, -0.8, -0.6], lPole: [0.3, -0.8, -0.6], lMode: 'free', chest: [-0.2, 0, 0], spine: [-0.05, 0, 0], head: [-0.4, 0, 0], neck: [-0.15, 0, 0], jaw: 1, hipP: addV(st.hipP, [0, -0.02 * L, 0.04 * s]) },
        { u: 0.75, ease: 'lin', rh: P(-1.6, -0.2, 0.22), lh: P(1.6, -0.2, 0.22), rPole: [-0.3, -0.8, -0.6], lPole: [0.3, -0.8, -0.6], lMode: 'free', chest: [-0.2, 0, 0], spine: [-0.05, 0, 0], head: [-0.4, 0, 0], neck: [-0.15, 0, 0], jaw: 1, hipP: addV(st.hipP, [0, -0.02 * L, 0.04 * s]) },
      ];
  }
}

/** Wuchtiger Hieb von oben (zweihändig, bzw. einhändig mit Körpereinsatz) */
function heavyKeys(a: Animator, st: Ch): Key[] {
  const bs = a.cfg.bs;
  const s = bs.s;
  const sx = bs.shoulderX;
  const L = bs.hipY - bs.ankleY;
  const Y = bs.shoulderY;
  const P = (xs: number, yo: number, z: number): V => [xs * sx, Y + yo * s, z * s];
  const two = st.lMode === 'grip';
  const keys: Key[] = [
    { u: 0.45, ease: 'io', rh: P(two ? -0.3 : -0.75, 0.38, -0.08), rd: [0, 0.35, -0.95], rr: [0, 0.95, 0.35], rPole: [-0.7, 0.4, -0.4], spine: [-0.15, -0.15, 0], chest: [-0.12, -0.05, 0], head: [0.1, 0.1, 0], hipP: addV(st.hipP, [0, 0.02 * L, -0.04 * s]) },
    { u: 0.58, ease: 'in', rh: P(two ? -0.1 : -0.35, -0.85, 0.52), rd: [0.0, -0.55, 0.85], rr: [0, -0.85, -0.55], rPole: [-0.6, -0.6, -0.4], spine: [0.42, 0.1, 0], chest: [0.15, 0.05, 0], head: [-0.1, -0.05, 0], hipP: addV(st.hipP, [0, -0.11 * L, 0.08 * s]), lf: addV(st.lf, [0, 0, 0.14 * s]) },
    { u: 0.74, ease: 'out', rh: P(two ? -0.1 : -0.35, -0.9, 0.48), rd: [0.0, -0.6, 0.8], rr: [0, -0.8, -0.6], rPole: [-0.6, -0.6, -0.4], spine: [0.42, 0.1, 0], chest: [0.15, 0.05, 0], head: [-0.1, -0.05, 0], hipP: addV(st.hipP, [0, -0.11 * L, 0.08 * s]), lf: addV(st.lf, [0, 0, 0.14 * s]) },
  ];
  if (!two && a.grip !== 'staff' && st.lMode === 'free') {
    keys[0].lh = P(0.9, -0.2, 0.35);
  }
  return keys;
}

/** Kanäle einer Aktion zum Zeitpunkt u (0..1) */
function actionChannels(a: Animator, action: AnimAction, u: number, st: Ch): Ch {
  const keys = actionKeys(a, action, st);
  const all: Key[] = [{ u: 0 }, ...keys, { u: 1, ease: 'io' }];
  let k = 0;
  while (k < all.length - 2 && u > all[k + 1].u) k++;
  const A = all[k], Bk = all[k + 1];
  const t = easeOf(Bk.ease, (u - A.u) / Math.max(1e-4, Bk.u - A.u));
  const ca: Ch = { ...st, ...stripU(A) };
  const cb: Ch = { ...st, ...stripU(Bk) };
  // Moduswechsel der Nebenhand: Werte des Ziels übernehmen, wenn sich der Modus ändert
  if (ca.lMode !== cb.lMode) {
    const m = mixCh(ca, { ...cb, lMode: ca.lMode }, t);
    m.lMode = t < 0.5 ? ca.lMode : cb.lMode;
    return m;
  }
  return mixCh(ca, cb, t);
}

function stripU(k: Key): Partial<Ch> {
  const { u, ease, ...rest } = k;
  void u;
  void ease;
  return rest;
}

/**
 * Pose einer Einmalanimation. tmp wird für den Tod (Überblendung zur Liegepose) benötigt.
 */
export function evalAction(a: Animator, pose: Pose, tmp: Pose, action: AnimAction, u: number): void {
  pose.reset();
  const st = stanceChannels(a);
  const ch = actionChannels(a, action, u, st);
  applyChannels(a, pose, ch);
  // Requisiten
  const pr = pose.props;
  switch (action) {
    case 'shoot_bow':
      if (u > 0.14 && u < 0.69) pr.tempL = 'arrow';
      break;
    case 'drink':
      if (u > 0.16 && u < 0.92) {
        pr.main = false;
        pr.tempR = 'potion';
      }
      break;
    case 'throw':
      if (a.throwItem === 'main') {
        if (u > 0.53 && u < 0.95) pr.main = false;
      } else {
        if (u > 0.06 && u < 0.95) pr.main = false;
        if (u > 0.06 && u < 0.53) pr.tempR = 'vial';
      }
      break;
  }
  if (action === 'death') {
    // Zusammensacken → Fallen in die Liegepose
    const f = u < 0.28 ? 0 : u < 0.62 ? Math.pow((u - 0.28) / 0.34, 1.6) : 1;
    if (f > 0) {
      tmp.reset();
      evalDown(a, tmp);
      const bounce = u > 0.62 && u < 0.8 ? Math.sin(((u - 0.62) / 0.18) * Math.PI) * 0.06 : 0;
      blendPose(pose, tmp, f, true);
      pose.p[1] += bounce * 0.05 * a.cfg.bs.s;
      pose.eyesClosed = f;
    }
  }
}

/** pose ← nlerp(pose, other, w) für alle Knochen (optional samt Beckenversatz) */
export function blendPose(pose: Pose, other: Pose, w: number, withP: boolean, mask?: Float32Array): void {
  const q = pose.q, o = other.q;
  const n = q.length / 4;
  for (let b = 0; b < n; b++) {
    const ww = mask ? w * mask[b] : w;
    if (ww <= 0) continue;
    const k = b * 4;
    const d = q[k] * o[k] + q[k + 1] * o[k + 1] + q[k + 2] * o[k + 2] + q[k + 3] * o[k + 3];
    const sg = d < 0 ? -1 : 1;
    let x = q[k] + (o[k] * sg - q[k]) * ww;
    let y = q[k + 1] + (o[k + 1] * sg - q[k + 1]) * ww;
    let z = q[k + 2] + (o[k + 2] * sg - q[k + 2]) * ww;
    let wq = q[k + 3] + (o[k + 3] * sg - q[k + 3]) * ww;
    const l = Math.sqrt(x * x + y * y + z * z + wq * wq) || 1;
    x /= l;
    y /= l;
    z /= l;
    wq /= l;
    q[k] = x;
    q[k + 1] = y;
    q[k + 2] = z;
    q[k + 3] = wq;
  }
  // Fingerwinkel folgen dem Gewicht ihrer Hand
  const h = pose.h, oh = other.h, m = h.length / 2;
  for (let side = 0; side < 2; side++) {
    const ww = mask ? w * mask[side === 0 ? B.L_HAND : B.R_HAND] : w;
    if (ww > 0) for (let i = side * m; i < (side + 1) * m; i++) h[i] += (oh[i] - h[i]) * ww;
  }
  if (withP) {
    pose.p[0] += (other.p[0] - pose.p[0]) * w;
    pose.p[1] += (other.p[1] - pose.p[1]) * w;
    pose.p[2] += (other.p[2] - pose.p[2]) * w;
  }
}
