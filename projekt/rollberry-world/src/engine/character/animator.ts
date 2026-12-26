import { LID_CLOSE } from './head_eyes';
import * as THREE from 'three';
import type { AnimInput } from '../types';
import { B, BONE_COUNT, PARENT, POSE_BONES } from './rig';
import { GRIP_Y, type BodySpec, type HandLayout } from './proportions';
import type { TempPropKind } from './props';
import {
  actionTiming, blendPose, evalAction, evalCower, evalDown, evalStance, evalStruggle, gripOf, isThrowable, offGripOf, stanceArms,
  type AnimAction, type AnimStatus, type GripKind, type OffGrip,
} from './combatAnim';
import { FaceBlend, SpeechTrack, type Expression, type Viseme } from './face';
import {
  GESTURES, LISTEN_GESTURES, SPEAK_GESTURES, armMask, evalGestureArms, gestureEnvelope, gestureHead, pickGesture,
  type GestureKind, type HeadOffset,
} from './gestures';
import { HAND_PARAMS, THUMB_AT, fingerPoint, gripCenter, gripGeo, solveGrip, thumbPoint } from './hands_grip';
import { handPreset, itemGripRadius, itemHandPose, itemHasHandle, itemTwoHanded, writeHand, type HandPoseKind } from './hands_pose';

/** Zustände der prozeduralen Animation */
const S = {
  IDLE: 0, LOCO: 1, AIR: 2, TALK: 3, HAMMER: 4, STIR: 5, HOE: 6, SWEEP: 7, PRAY: 8, GUARD: 9, FISH: 10, READ: 11, DRINK: 12, SIT: 13, SLEEP: 14,
  /** Kampfhaltung (im Stand) */
  COMBAT: 15,
  /** am Boden liegend (kampfunfähig, tot, liegend) */
  DOWN: 16,
  /** verängstigt */
  COWER: 17,
  /** festgesetzt */
  STRUGGLE: 18,
} as const;
const STATE_COUNT = 19;

/** Unterkörper (wird bei Einmalanimationen während der Fortbewegung nicht überschrieben) */
const LOWER_MASK = new Float32Array(POSE_BONES).fill(1);
for (const b of [B.HIPS, B.L_THIGH, B.L_SHIN, B.L_FOOT, B.R_THIGH, B.R_SHIN, B.R_FOOT]) LOWER_MASK[b] = 0;
const UPPER_ONLY = LOWER_MASK;
const LOWER_ONLY = new Float32Array(POSE_BONES).map((_, i) => 1 - LOWER_MASK[i]);
const PI = Math.PI;
const TAU = PI * 2;

const ACT_STATE: Record<string, number> = {
  idle: S.IDLE, wander: S.IDLE, none: S.IDLE, talk: S.TALK, work_hammer: S.HAMMER, work_stir: S.STIR, work_hoe: S.HOE,
  sweep: S.SWEEP, pray: S.PRAY, guard: S.GUARD, fish: S.FISH, read: S.READ, drink: S.DRINK, sit: S.SIT, sleep: S.SLEEP,
};

export interface PropState {
  main: boolean;
  off: boolean;
  tempR: TempPropKind | null;
  tempL: TempPropKind | null;
  /** Bogensehne: Streckung der Sehnenmitte (1 = Ruhelage) */
  draw: number;
}

/** Knochenpose: Quaternionen, Hüftversatz und Fingerwinkel beider Hände (hands_grip.ts: HAND_PARAMS; links, rechts) */
export class Pose {
  q = new Float32Array(POSE_BONES * 4);
  p = new Float32Array(3);
  h = new Float32Array(HAND_PARAMS * 2);
  constructor(readonly hand0: HandLayout) {}
  props: PropState = { main: true, off: true, tempR: null, tempL: null, draw: 1 };
  eyesClosed = 0;
  reset(): void {
    const q = this.q;
    for (let i = 0; i < POSE_BONES; i++) {
      q[i * 4] = 0;
      q[i * 4 + 1] = 0;
      q[i * 4 + 2] = 0;
      q[i * 4 + 3] = 1;
    }
    this.p[0] = this.p[1] = this.p[2] = 0;
    this.props.main = true;
    this.props.off = true;
    this.props.tempR = null;
    this.props.tempL = null;
    this.props.draw = 1;
    this.eyesClosed = 0;
    // Finger: entspannte Grundhaltung (Ruhelage der Geometrie ist die gestreckte Hand)
    this.hand(1, 'relaxed');
    this.hand(-1, 'relaxed');
  }
  /** Handpose einer Seite setzen (1 = links, −1 = rechts); optional Mischung a → b */
  hand(side: number, a: HandPoseKind, b?: HandPoseKind, t = 0): void {
    const o = side > 0 ? 0 : HAND_PARAMS, pa = handPreset(a, this.hand0);
    if (b === undefined || t <= 0) this.h.set(pa, o);
    else {
      const pb = handPreset(b, this.hand0), k = t > 1 ? 1 : t;
      for (let i = 0; i < HAND_PARAMS; i++) this.h[o + i] = pa[i] + (pb[i] - pa[i]) * k;
    }
  }
  setQ(b: number, q: THREE.Quaternion): void {
    const k = b * 4;
    this.q[k] = q.x;
    this.q[k + 1] = q.y;
    this.q[k + 2] = q.z;
    this.q[k + 3] = q.w;
  }
  getQ(b: number, out: THREE.Quaternion): THREE.Quaternion {
    const k = b * 4;
    return out.set(this.q[k], this.q[k + 1], this.q[k + 2], this.q[k + 3]);
  }
  e(b: number, x: number, y: number, z: number, order: THREE.EulerOrder = 'XYZ'): void {
    _eu.set(x, y, z, order);
    _q0.setFromEuler(_eu);
    this.setQ(b, _q0);
  }
}

const _eu = new THREE.Euler();
const _q0 = new THREE.Quaternion();
const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _q3 = new THREE.Quaternion();
const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _v5 = new THREE.Vector3();
const _v6 = new THREE.Vector3();
const _m0 = new THREE.Matrix4();
const _m1 = new THREE.Matrix4();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const SIDES: readonly number[] = [1, -1];
const THIGH_F = [-0.3, -0.05, 1] as const, THIGH_P = [-0.12, -1, 0] as const, THIGH_E = [0.8, -0.3, -0.7] as const;
/** Einhandwaffen, die Wachen aufrecht vor der Schulter halten */
const GUARD_BLADES = new Set(['sword', 'longsword', 'axe', 'dagger', 'hammer', 'sickle', 'mace', 'rapier', 'scimitar', 'warhammer', 'battleaxe']);

function smooth01(t: number): number {
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
}
function clamp(x: number, a: number, b: number): number {
  return x < a ? a : x > b ? b : x;
}
function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
function damp(cur: number, target: number, rate: number, dt: number): number {
  return target + (cur - target) * Math.exp(-rate * dt);
}

export interface AnimConfig {
  bs: BodySpec;
  armAbd: number;
  mainKind: string | null;
  offKind: string | null;
  hasCloak: boolean;
  hasTail: boolean;
  rodTip: THREE.Vector3 | null;
  /** Mund relativ zum Kopfknochen (Ruhelage) */
  mouth: THREE.Vector3;
  /** Bogen: Abstand Griff → Sehnenmitte (Ruhelage) */
  bowString?: number;
  /** gemessener halber Durchmesser der Gegenstände an der Griffstelle (hands_grip.ts: measureGrip) */
  mainGrip?: number;
  offGrip?: number;
  /** Vorgebeugte Haltung (Kreaturen, 0..1) */
  hunch?: number;
  /** Gesichtsknochen für Mimik und Blick (nur Figuren mit Gesicht) */
  face?: FaceConfig;
}

/** Gesicht der Figur (Ruhelage der Gesichtsknochen relativ zum Kopf) */
export interface FaceConfig {
  /** Kopfmaßstab relativ zum Menschenkopf */
  k: number;
  /** Ruheblickrichtung der Augen (Kopfraum) */
  eyeDirL: THREE.Vector3;
  eyeDirR: THREE.Vector3;
  hasBrows: boolean;
  hasLips: boolean;
}

interface ActiveGesture {
  kind: GestureKind;
  t: number;
  dur: number;
  side: 1 | -1;
}

const MASK_L = armMask(POSE_BONES, 'left');
const MASK_R = armMask(POSE_BONES, 'right');
const MASK_BOTH = armMask(POSE_BONES, 'both');
const MASK_SHRUG = armMask(POSE_BONES, 'both', true);
const FACE_BONES = [B.BROW_L, B.BROW_R, B.MOUTH_L, B.MOUTH_R] as const;

interface ActiveAction {
  kind: AnimAction;
  t: number;
  dur: number;
  impact: number;
  fadeIn: number;
  fadeOut: number;
  fired: boolean;
  onImpact?: () => void;
}

export class Animator {
  /** Konfiguration (intern auch von combatAnim.ts genutzt) */
  readonly cfg: AnimConfig;
  private bones: THREE.Bone[];
  private restLocal: THREE.Vector3[] = [];
  private chains: number[][] = [];
  private pose: Pose;
  private acc = new Float32Array(POSE_BONES * 4);
  private accH = new Float32Array(HAND_PARAMS * 2);
  private accP = new Float32Array(3);
  private w = new Float32Array(STATE_COUNT);
  /** Animationszeit in Sekunden (intern) */
  time = 0;
  private phase = 0;
  private speed = 0;
  private runB = 0;
  private stride = 0;
  private stance = 0.6;
  private first = true;
  private seed: number;
  seatHeight = 0.45;
  props: PropState = { main: true, off: true, tempR: null, tempL: null, draw: 1 };
  // ── Kampf
  /** Kampfhaltung statt Ruhepose */
  combat = false;
  /** liegt am Boden (kampfunfähig / tot) */
  down = false;
  status: AnimStatus = 'none';
  readonly grip: GripKind;
  readonly offGrip: OffGrip;
  /** Wurf: die Haupthandwaffe fliegt selbst ('main') oder eine Phiole ('vial') */
  throwItem: 'main' | 'vial' = 'vial';
  /** Kieferöffnung aus der aktuellen Aktion (intern) */
  actJaw = 0;
  /** Zusätzliche Kieferöffnung von außen (Kreaturen, 0..1) */
  jawOpen = 0;
  private act: ActiveAction | null = null;
  private actPose: Pose;
  private tmpPose: Pose;
  private realTime = 0;
  // Sekundärbewegung
  private glanceTarget = 0;
  private glanceTimer = 2;
  private lookYaw = 0;
  private lookPitch = 0;
  private blinkT = 2;
  private blink = 0;
  private tailA = 0;
  private tailV = 0;
  private lanX = 0;
  private lanVX = 0;
  private lanZ = 0;
  private lanVZ = 0;
  private prevYaw = 0;
  private yawRate = 0;
  private prevHand = new THREE.Vector3();
  private prevHandV = new THREE.Vector3();
  private sipStart = 4;
  private jaw = 0;
  private rootWorld = new THREE.Matrix4();
  private rootInv = new THREE.Matrix4();
  // ── Mimik, Sprechen, Gesten, Blick (Dialoge)
  /** Gesichtsausdruck (weiche Übergänge) */
  readonly face = new FaceBlend();
  /** Lippenbewegung („sprechen bis“) */
  readonly speech: SpeechTrack;
  /** Gesprächsmodus: Gesten nur beim Sprechen, beim Zuhören ruhige Haltung mit gelegentlichem Nicken */
  conversation = false;
  /** Blickziel (Welt), überschreibt AnimInput.lookAt für Kopf und Augen */
  lookOverride: THREE.Vector3 | null = null;
  private gest: ActiveGesture | null = null;
  private headGest: ActiveGesture | null = null;
  private gestTimer = 1;
  private lastGesture: GestureKind | null = null;
  private gestAllow = 0;
  private gestPose: Pose;
  private rnd = 0;
  private vis: Viseme = { open: 0, round: 0, wide: 0 };
  private headOff: HeadOffset = { pitch: 0, yaw: 0, roll: 0, sho: 0 };
  private eyeYaw = [0, 0];
  private eyePitch = [0, 0];
  private sacX = 0;
  private sacY = 0;
  private sacTimer = 0.5;
  private avert = 0;
  private avertTimer = 3;
  private avertX = 0;
  private avertY = 0;
  private faceOff = new Float32Array(FACE_BONES.length * 3);
  private wasSpeaking = false;
  /**
   * Detailstufe: false = Augen (Blick, Sakkaden, Wegschauen), Brauen und Mundwinkel ruhen – für ferne Figuren,
   * deren Gesicht ohnehin nur wenige Pixel groß ist. Haltung, Kiefer und Lider laufen weiter.
   */
  faceDetail = true;

  constructor(cfg: AnimConfig, bones: THREE.Bone[]) {
    this.cfg = cfg;
    this.bones = bones;
    const hand = cfg.bs.hand;
    this.pose = new Pose(hand);
    this.actPose = new Pose(hand);
    this.tmpPose = new Pose(hand);
    this.gestPose = new Pose(hand);
    const pos = cfg.bs.bones;
    for (let i = 0; i < BONE_COUNT; i++) {
      const p = PARENT[i];
      this.restLocal.push(p < 0 ? pos[i].clone() : pos[i].clone().sub(pos[p]));
      const chain: number[] = [];
      let k = i;
      while (k >= 0) {
        chain.unshift(k);
        k = PARENT[k];
      }
      this.chains.push(chain);
    }
    for (const b of [B.PROP_L, B.PROP_R]) {
      this.palm.push(this.restLocal[b].clone());
      this.hold.push(this.restLocal[b].clone());
      this.holdTo.push(this.restLocal[b].clone());
    }
    this.seed = cfg.bs.seed;
    this.time = this.seed * 100;
    this.sipStart = 3 + this.seed * 5;
    this.grip = gripOf(cfg.mainKind);
    this.offGrip = offGripOf(cfg.offKind);
    this.speech = new SpeechTrack(this.seed);
    this.rnd = this.seed * 9301 + 49297;
  }

  // ───────────── Mimik / Sprechen / Gesten ─────────────

  /** Deterministischer Zufall 0..1 je Figur */
  private random(): number {
    this.rnd = (this.rnd * 9301 + 49297) % 233280;
    return this.rnd / 233280;
  }

  setExpression(expr: Expression, intensity = 1): void {
    this.face.set(expr, intensity);
  }

  /** Lippen bewegen für `dur` Sekunden (Pausen relativ zum Beginn) */
  speak(dur: number, pauses?: [number, number][]): void {
    this.speech.start(this.realTime, dur, pauses);
    if (dur > 0.3) this.gestTimer = Math.min(this.gestTimer, 0.15 + this.random() * 0.45);
  }

  stopSpeaking(): void {
    this.speech.stop(this.realTime);
  }

  get speaking(): boolean {
    return this.speech.active(this.realTime);
  }

  /**
   * Geste abspielen (ohne Angabe: zufällig passend zur Stimmung). Rückgabe: Dauer in Sekunden (0 = nicht möglich).
   */
  playGesture(kind?: GestureKind): number {
    const mood = this.face.expression;
    const k = kind ?? pickGesture(this.speaking ? SPEAK_GESTURES[mood] : LISTEN_GESTURES[mood], this.random(), this.lastGesture, this.armsFree());
    if (!k) return 0;
    return this.startGesture(k);
  }

  private armsFree(): boolean {
    return this.gestAllow > 0.5;
  }

  private startGesture(kind: GestureKind): number {
    const def = GESTURES[kind];
    const dur = def.dur * (0.9 + this.random() * 0.25);
    const g: ActiveGesture = { kind, t: 0, dur, side: this.gestureSide(kind) };
    if (def.arms === 'none') this.headGest = g;
    else this.gest = g;
    this.lastGesture = kind;
    return dur;
  }

  /** Hand für Einhandgesten: bevorzugt die freie Hand */
  private gestureSide(kind: GestureKind): 1 | -1 {
    const mainBusy = !!this.cfg.mainKind;
    const offBusy = !!this.cfg.offKind;
    if (mainBusy && !offBusy) return 1;
    if (offBusy && !mainBusy) return -1;
    if (kind === 'hand_chest') return 1;
    return this.random() < 0.6 ? -1 : 1;
  }

  /** Gesten planen und Armgesten in die Pose blenden */
  private updateGestures(dt: number, dom: number): void {
    const standing = this.w[S.IDLE] + this.w[S.TALK];
    const canArms = !this.act && !this.combat && !this.down && this.status === 'none' && (dom === S.IDLE || dom === S.TALK) && standing > 0.6;
    this.gestAllow = damp(this.gestAllow, canArms ? 1 : 0, 6, dt);
    const awake = this.status !== 'asleep' && !this.down && this.w[S.SLEEP] < 0.5 && this.w[S.DOWN] < 0.5;
    const speaking = this.speech.active(this.realTime);
    if (speaking !== this.wasSpeaking) {
      this.wasSpeaking = speaking;
      if (!speaking) this.gestTimer = Math.max(this.gestTimer, 1.2 + this.random() * 1.5);
    }
    // Planung
    if ((this.conversation || speaking) && awake) {
      this.gestTimer -= dt;
      if (this.gestTimer <= 0 && !this.gest) {
        const mood = this.face.expression;
        if (speaking) {
          const k = this.random() < 0.82 ? pickGesture(SPEAK_GESTURES[mood], this.random(), this.lastGesture, canArms) : null;
          let dur = 0;
          if (k && (GESTURES[k].arms !== 'none' || !this.headGest)) dur = this.startGesture(k);
          this.gestTimer = dur * 0.85 + 0.35 + this.random() * 1.3;
        } else {
          const k = this.random() < 0.65 ? pickGesture(LISTEN_GESTURES[mood], this.random(), this.lastGesture, canArms) : null;
          let dur = 0;
          if (k && (GESTURES[k].arms !== 'none' || !this.headGest)) dur = this.startGesture(k);
          this.gestTimer = dur + 2.2 + this.random() * 3.5;
        }
      }
    }
    // Kopfgeste fortschreiben
    const hg = this.headGest;
    if (hg) {
      hg.t += dt;
      if (hg.t >= hg.dur) this.headGest = null;
    }
    // Armgeste
    const g = this.gest;
    if (!g) return;
    g.t += dt;
    const u = g.t / g.dur;
    if (u >= 1 || this.gestAllow < 0.02 && g.t > 0.3) {
      this.gest = null;
      return;
    }
    const env = gestureEnvelope(g.kind, u) * this.gestAllow;
    if (env <= 0.001) return;
    const gp = this.gestPose;
    gp.q.set(this.pose.q);
    gp.p.set(this.pose.p);
    evalGestureArms(this, gp, g.kind, u, g.side);
    const def = GESTURES[g.kind];
    const mask = g.kind === 'shrug' ? MASK_SHRUG : def.arms === 'both' ? MASK_BOTH : g.side > 0 ? MASK_L : MASK_R;
    blendPose(this.pose, gp, env, false, mask);
  }

  /** Zufallswert 0..1 der Figur (intern) */
  get seedValue(): number {
    return this.seed;
  }

  // ───────────── Kampf-API ─────────────

  /**
   * Einmalanimation starten (überblendet). Rückgabe: Dauer in Sekunden.
   * onImpact wird genau einmal aufgerufen (Treffer-/Abschusszeitpunkt), auch wenn die Aktion vorzeitig ersetzt wird.
   */
  play(action: AnimAction, onImpact?: () => void, throwItem?: 'main' | 'vial'): number {
    this.flushImpact();
    const tm = actionTiming(action, this.grip);
    this.throwItem = throwItem ?? (isThrowable(this.cfg.mainKind) ? 'main' : 'vial');
    this.act = { kind: action, t: 0, dur: tm.dur, impact: tm.impact, fadeIn: tm.fadeIn, fadeOut: tm.fadeOut, fired: false, onImpact };
    if (action === 'death') this.down = true;
    return tm.dur;
  }

  /** Laufende Aktion sofort beenden (ausstehender Treffer wird ausgelöst) */
  stopAction(): void {
    this.flushImpact();
    if (this.act?.kind === 'death') this.snapTo(S.DOWN);
    this.act = null;
  }

  get actionActive(): boolean {
    return this.act !== null;
  }

  /** Liegen ohne Animation setzen bzw. (false) aufstehen */
  setDown(down: boolean): void {
    if (down && !this.down && this.act?.kind !== 'death') {
      this.down = true;
      this.snapTo(S.DOWN);
      return;
    }
    if (!down && this.act?.kind === 'death') this.stopAction();
    this.down = down;
  }

  private snapTo(st: number): void {
    this.w.fill(0);
    this.w[st] = 1;
  }

  private flushImpact(): void {
    const a = this.act;
    if (a && !a.fired) {
      a.fired = true;
      this.callImpact(a);
    }
  }

  private callImpact(a: ActiveAction): void {
    if (!a.onImpact) return;
    try {
      a.onImpact();
    } catch (e) {
      console.error('Animation: Fehler im onImpact-Rückruf', e);
    }
  }

  // ───────────── FK / IK ─────────────

  /** Charakterraum-Position und -Rotation eines Knochens in der Pose */
  fk(pose: Pose, b: number, outP: THREE.Vector3, outQ: THREE.Quaternion): void {
    outP.set(0, 0, 0);
    outQ.identity();
    const chain = this.chains[b];
    for (let i = 0; i < chain.length; i++) {
      const k = chain[i];
      _v6.copy(this.restLocal[k]);
      if (k === B.HIPS) _v6.x += pose.p[0], _v6.y += pose.p[1], _v6.z += pose.p[2];
      _v6.applyQuaternion(outQ);
      outP.add(_v6);
      outQ.multiply(pose.getQ(k, _q3));
    }
  }

  /**
   * Zweigelenk-IK. Setzt lokale Rotation von upper/lower. leg: Knie beugt nach hinten.
   * target: Zielposition des Endgelenks (Charakterraum), pole: Richtung, in die das Mittelgelenk zeigt.
   */
  private ik(pose: Pose, upper: number, lower: number, a: number, b: number, target: THREE.Vector3, pole: THREE.Vector3, leg: boolean, outLowerWorld?: THREE.Quaternion): void {
    const parent = PARENT[upper];
    this.fk(pose, parent, _v0, _q1); // _q1 = Elternrotation
    const root = _v1.copy(this.restLocal[upper]).applyQuaternion(_q1).add(_v0);
    const toT = _v2.subVectors(target, root);
    let d = toT.length();
    const maxD = (a + b) * 0.9995;
    const minD = Math.abs(a - b) + 0.01 * (a + b);
    d = clamp(d, minD, maxD);
    const n = toT.normalize();
    // Polrichtung senkrecht zu n
    const m = _v3.copy(pole).addScaledVector(n, -pole.dot(n));
    if (m.lengthSq() < 1e-8) m.set(0, 0, leg ? 1 : -1).addScaledVector(n, -n.z);
    m.normalize();
    const cosA = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
    const sinA = Math.sqrt(1 - cosA * cosA);
    // Oberarm/Oberschenkel-Richtung
    const u = _v4.copy(n).multiplyScalar(cosA).addScaledVector(m, sinA);
    // Ellenbogen/Knie-Winkel
    const cosK = clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1);
    const kappa = PI - Math.acos(cosK);
    // Basis: Y = −u, Z = leg ? m : −m
    _y.copy(u).negate();
    _z.copy(m).multiplyScalar(leg ? 1 : -1);
    _z.addScaledVector(_y, -_z.dot(_y)).normalize();
    _x.crossVectors(_y, _z).normalize();
    _m0.makeBasis(_x, _y, _z);
    _q0.setFromRotationMatrix(_m0); // Welt-Rotation upper
    _q2.copy(_q1).invert().multiply(_q0);
    pose.setQ(upper, _q2);
    _eu.set(leg ? kappa : -kappa, 0, 0, 'XYZ');
    _q2.setFromEuler(_eu);
    pose.setQ(lower, _q2);
    if (outLowerWorld) outLowerWorld.copy(_q0).multiply(_q2);
  }

  legIK(pose: Pose, side: number, tx: number, ty: number, tz: number, pitch: number, yaw: number): void {
    const bs = this.cfg.bs;
    const TH = side > 0 ? B.L_THIGH : B.R_THIGH;
    const SH = side > 0 ? B.L_SHIN : B.R_SHIN;
    const FT = side > 0 ? B.L_FOOT : B.R_FOOT;
    this._legTgt.set(tx, ty, tz);
    // Pol: Knie nach vorn, leicht nach außen
    this.fk(pose, B.HIPS, _v0, _q1);
    this._legPole.set(side * 0.12, 0.05, 1).applyQuaternion(_q1);
    this.ik(pose, TH, SH, bs.thigh, bs.shin, this._legTgt, this._legPole, true, _q3);
    // Fuß: gewünschte Weltrotation
    _eu.set(pitch, yaw, 0, 'YXZ');
    _q0.setFromEuler(_eu);
    _q2.copy(_q3).invert().multiply(_q0);
    pose.setQ(FT, _q2);
  }

  private _pole = new THREE.Vector3();
  private _tgt = new THREE.Vector3();
  private _legPole = new THREE.Vector3();
  private _sp = new THREE.Vector3();
  private _sq = new THREE.Quaternion();
  private _legTgt = new THREE.Vector3();
  private _handQ = new THREE.Quaternion();

  /** Arm-IK auf Griffpunkt; liefert Weltrotation der Hand in _handQ */
  armIK(pose: Pose, side: number, tx: number, ty: number, tz: number, px: number, py: number, pz: number, wristX = 0, wristZ = 0): THREE.Quaternion {
    const bs = this.cfg.bs;
    const UA = side > 0 ? B.L_UARM : B.R_UARM;
    const FA = side > 0 ? B.L_FARM : B.R_FARM;
    const HA = side > 0 ? B.L_HAND : B.R_HAND;
    this._tgt.set(tx, ty, tz);
    this._pole.set(px, py, pz);
    const b = bs.fArm + bs.handLen * 0.4;
    this.ik(pose, UA, FA, bs.uArm, b, this._tgt, this._pole, false, _q3);
    pose.e(HA, wristX, 0, wristZ);
    pose.getQ(HA, _q2);
    this._handQ.copy(_q3).multiply(_q2);
    return this._handQ;
  }

  /** Requisit in Weltrichtung ausrichten (Y-Achse → dir, Z ≈ ref) */
  aimProp(pose: Pose, prop: number, handWorld: THREE.Quaternion, dx: number, dy: number, dz: number, rx: number, ry: number, rz: number): void {
    _y.set(dx, dy, dz).normalize();
    _z.set(rx, ry, rz);
    _z.addScaledVector(_y, -_z.dot(_y));
    if (_z.lengthSq() < 1e-6) _z.set(0, 0, 1).addScaledVector(_y, -_y.z);
    _z.normalize();
    _x.crossVectors(_y, _z).normalize();
    _m1.makeBasis(_x, _y, _z);
    _q0.setFromRotationMatrix(_m1);
    _q2.copy(handWorld).invert().multiply(_q0);
    pose.setQ(prop, _q2);
  }

  private handWorld(pose: Pose, side: number, out: THREE.Quaternion): THREE.Quaternion {
    this.fk(pose, side > 0 ? B.L_HAND : B.R_HAND, _v5, out);
    return out;
  }

  /** Schild in der linken Hand ausrichten: Schildfläche (lokal +X) zeigt nach (fx, fy, fz) */
  orientShield(pose: Pose, handWorld: THREE.Quaternion, fx: number, fy: number, fz: number): void {
    _q1.copy(handWorld).invert();
    _x.set(fx, fy, fz).normalize();
    _y.set(0, 1, 0).addScaledVector(_x, -_x.y).normalize();
    _z.crossVectors(_x, _y).normalize();
    _m1.makeBasis(_x, _y, _z);
    _q0.setFromRotationMatrix(_m1);
    _q2.copy(_q1).multiply(_q0);
    pose.setQ(B.PROP_L, _q2);
  }

  // ───────────── Gemeinsame Bausteine ─────────────

  private standLegs(pose: Pose, spread: number, shift: number, fwdL = 0, fwdR = 0): void {
    const bs = this.cfg.bs;
    const x = bs.hipX * spread + 0.008 * bs.s;
    this.legIK(pose, 1, x, bs.ankleY, 0.012 * bs.s + fwdL, 0, 0.1 + shift * 0.02);
    this.legIK(pose, -1, -x, bs.ankleY, 0.012 * bs.s + fwdR, 0, -0.1 + shift * 0.02);
  }

  private relaxedArms(pose: Pose, amp: number, phaseOff = 0): void {
    const t = this.time + phaseOff;
    const a = this.cfg.armAbd;
    const sway = Math.sin(t * 0.7 + this.seed * 9) * 0.03 * amp;
    // FIGUREN 2: Ellbogen locker gebeugt, Oberarme leicht nach hinten – vorher hingen die Arme fast gestreckt herab
    pose.e(B.L_UARM, 0.05 + sway, 0.0, a + 0.015 * Math.sin(t * 1.4));
    pose.e(B.R_UARM, 0.05 - sway, 0.0, -a - 0.015 * Math.sin(t * 1.4 + 0.5));
    pose.e(B.L_FARM, -0.34 - 0.04 * Math.sin(t * 0.9), 0, 0);
    pose.e(B.R_FARM, -0.34 - 0.04 * Math.sin(t * 0.9 + 1), 0, 0);
    pose.e(B.L_HAND, 0, -0.15, 0.06);
    pose.e(B.R_HAND, 0, 0.15, -0.06);
  }

  /** Haltung des Haupthand-Gegenstands im Stand / Gehen */
  private carryMain(pose: Pose, swing: number): void {
    const k = this.cfg.mainKind;
    if (!k) return;
    const bs = this.cfg.bs;
    if (k === 'staff' || k === 'hoe' || k === 'spear') {
      // Stab senkrecht, Arm angewinkelt
      const below = bs.shoulderY - bs.uArm - bs.fArm - bs.handLen * GRIP_Y + 0.02;
      const gy = k === 'hoe' ? bs.hipY + 0.05 * bs.s : below;
      const z = 0.17 * bs.s + swing * 0.12 * bs.s;
      const hq = this.armIK(pose, -1, -(bs.shoulderX + 0.06 * bs.s), gy, z, -0.4, -0.5, -1, 0, 0.2);
      if (k === 'hoe') this.aimProp(pose, B.PROP_R, hq, 0.05, 1, -0.08, 0, 0, 1);
      else this.aimProp(pose, B.PROP_R, hq, 0, 1, 0.05 - swing * 0.1, 0, k === 'spear' ? 1 : 0, 1);
    } else if (k === 'fishing_rod') {
      pose.e(B.R_FARM, -0.9, 0, 0);
      pose.e(B.PROP_R, 0.5, 0, 0);
    } else if (k === 'greatsword') {
      // Zweihänder auf der rechten Schulter
      const s = bs.s;
      const hq = this.armIK(pose, -1, -bs.shoulderX * 0.6, bs.chestY - 0.06 * s, 0.17 * s + swing * 0.02 * s, -0.7, -0.7, -0.2, 0, 0);
      this.aimProp(pose, B.PROP_R, hq, -0.12, 0.5, -0.86, 0, 0.86, 0.5);
    } else if (k === 'bow_short' || k === 'bow_long') {
      // Bogen locker in der Hand, Wurfarme schräg
      const hq = this.handWorld(pose, -1, _q2);
      this.aimProp(pose, B.PROP_R, hq, 0.05, k === 'bow_long' ? 0.8 : 0.9, 0.55 + swing * 0.1, 0, 0, 1);
    } else if (k === 'crossbow') {
      // Armbrust gesenkt nach vorn
      const s = bs.s;
      const hq = this.armIK(pose, -1, -bs.shoulderX * 0.9, bs.hipY + 0.04 * s, 0.12 * s + swing * 0.03 * s, -0.6, -0.6, -0.5, 0, 0);
      this.aimProp(pose, B.PROP_R, hq, -0.05, -0.55, 0.83, 0, 1, 0.3);
    } else {
      // Klinge/Werkzeug locker nach unten-vorn halten
      const hq = this.handWorld(pose, -1, _q2);
      const k2 = k === 'longsword' || k === 'rapier' ? 0.85 : k === 'dagger' || k === 'sickle' ? 0.55 : 0.7;
      this.aimProp(pose, B.PROP_R, hq, -0.12, -k2, 0.62 + swing * 0.1, 0, 0.6, 0.4);
    }
  }

  private carryOff(pose: Pose): void {
    const k = this.cfg.offKind;
    if (k === 'shield_round' || k === 'shield_heater') {
      pose.e(B.L_FARM, -0.35, 0, 0);
      pose.e(B.PROP_L, 0, 0, 0);
    } else if (k === 'book') {
      pose.e(B.L_FARM, -0.25, 0, 0);
    } else if (k === 'lantern') {
      pose.e(B.L_FARM, -0.5, 0, 0);
      pose.e(B.L_UARM, -0.05, 0, this.cfg.armAbd + 0.08);
    } else if (k === 'torch') {
      // Fackel vor dem Körper erhoben (Flamme frei von Kopf und Haar)
      pose.e(B.L_FARM, -1.0, 0, 0);
      pose.e(B.L_UARM, -0.2, 0, this.cfg.armAbd + 0.16);
    }
  }

  // ───────────── Zustände ─────────────

  private evalIdle(pose: Pose, talk: boolean): void {
    const bs = this.cfg.bs;
    const t = this.time;
    const s = bs.s;
    const breath = Math.sin(t * TAU / 4.2);
    const shift = Math.sin(t * TAU / 9.5 + this.seed * 6);
    pose.p[0] = shift * 0.02 * s;
    pose.p[1] = -0.01 * s - Math.abs(shift) * 0.006 * s;
    pose.e(B.HIPS, 0, shift * 0.04, shift * 0.035);
    pose.e(B.SPINE, 0.025 + breath * 0.008, -shift * 0.02, -shift * 0.03);
    pose.e(B.CHEST, -0.02 - breath * 0.018, 0, -shift * 0.012);
    pose.e(B.NECK, 0.03, 0, shift * 0.01);
    pose.e(B.HEAD, 0.02, 0, -shift * 0.015);
    pose.e(B.L_SHO, 0, 0, breath * 0.012);
    pose.e(B.R_SHO, 0, 0, -breath * 0.012);
    this.standLegs(pose, 1.02, shift);
    this.relaxedArms(pose, 1);
    if (talk) {
      // Gesten
      const g1 = 0.5 + 0.5 * Math.sin(t * 1.3 + this.seed * 3) * Math.sin(t * 0.47 + 1);
      const g2 = 0.5 + 0.5 * Math.sin(t * 1.05 + 2 + this.seed) * Math.sin(t * 0.31 + 2.5);
      const a = this.cfg.armAbd;
      pose.e(B.R_UARM, -0.25 - 0.4 * g1, 0.25 * g1, -a - 0.12 - 0.1 * g1);
      pose.e(B.R_FARM, -0.85 - 0.55 * g1 + 0.15 * Math.sin(t * 3.1), 0, 0);
      pose.e(B.R_HAND, -0.2, 0.5 + 0.6 * g1, 0);
      pose.e(B.L_UARM, -0.12 - 0.3 * g2, -0.2 * g2, a + 0.08 + 0.08 * g2);
      pose.e(B.L_FARM, -0.5 - 0.6 * g2, 0, 0);
      pose.e(B.L_HAND, -0.2, -0.4 - 0.5 * g2, 0);
      pose.hand(-1, 'relaxed', 'open', g1);
      pose.hand(1, 'relaxed', 'open', g2);
      pose.e(B.HEAD, 0.04 + 0.05 * Math.sin(t * 2.7) * g1, 0.08 * Math.sin(t * 0.6), 0.05 * Math.sin(t * 0.8 + 1));
      pose.e(B.CHEST, -0.03 - breath * 0.015, 0.07 * Math.sin(t * 0.5), 0);
      if (this.cfg.mainKind) pose.e(B.PROP_R, PI / 2 + 0.3, 0, 0);
    } else {
      this.carryMain(pose, 0);
      this.carryOff(pose);
    }
  }

  private evalLoco(pose: Pose): void {
    const bs = this.cfg.bs;
    const s = bs.s;
    const r = this.runB;
    const L = bs.hipY - bs.ankleY;
    const st = this.stance;
    const S2 = this.stride;
    const ph = this.phase;
    const fl = bs.footLen;
    const lift = L * (0.1 + 0.2 * r);
    for (const side of SIDES) {
      let u = (ph + (side > 0 ? 0 : 0.5)) % 1;
      let z: number, y: number, pitch: number;
      if (u < st) {
        const tt = u / st;
        z = S2 / 2 - S2 * tt;
        pitch = -0.22 * (1 - smooth01(tt / 0.18)) * (1 - r * 0.6) + 0.55 * smooth01((tt - 0.62) / 0.38) * (1 + r * 0.3);
        y = bs.ankleY + (pitch > 0 ? Math.sin(pitch) * 0.55 * fl : Math.sin(-pitch) * 0.22 * fl);
        z -= pitch > 0 ? (1 - Math.cos(pitch)) * 0.55 * fl : 0;
      } else {
        const tt = (u - st) / (1 - st);
        const e = tt - Math.sin(TAU * tt) / TAU;
        z = -S2 / 2 + S2 * e;
        y = bs.ankleY + lift * Math.pow(Math.sin(PI * tt), 0.9) + (r > 0.5 ? lift * 0.3 * Math.sin(PI * Math.min(1, tt * 1.6)) : 0);
        pitch = 0.6 * (1 - smooth01(tt / 0.35)) - 0.25 * smooth01((tt - 0.6) / 0.4);
      }
      const x = side * (bs.hipX * (0.95 - 0.25 * r) + 0.005 * s);
      this.legIKLater[side > 0 ? 0 : 1].set(x, y, z);
      this.legPitch[side > 0 ? 0 : 1] = pitch;
    }
    // Hüfte
    const drop = (0.022 + 0.022 * r) * L;
    const bobW = 0.022 * L * (1 - r) * (0.5 - 0.5 * Math.cos(2 * TAU * (ph - st / 2)));
    const bobR = 0.035 * L * r * (0.5 + 0.5 * Math.cos(2 * TAU * (ph - st / 2)));
    pose.p[1] = -drop - bobW - bobR;
    pose.p[0] = (0.018 * (1 - r) + 0.006 * r) * s * Math.cos(TAU * (ph - st / 2));
    pose.p[2] = 0.02 * r * s;
    const yawAmp = 0.09 + 0.06 * r;
    const c = Math.cos(TAU * ph);
    const lean = 0.03 + 0.2 * r + 0.03 * Math.min(1, this.speed / 3);
    pose.e(B.HIPS, 0.05 * r, -yawAmp * c, 0.035 * Math.sin(TAU * ph) * (1 - r), 'YXZ');
    pose.e(B.SPINE, lean * 0.6, yawAmp * 0.5 * c, 0);
    pose.e(B.CHEST, lean * 0.4 - 0.02, yawAmp * 0.9 * c, -0.02 * Math.sin(TAU * ph));
    pose.e(B.NECK, -lean * 0.5, -yawAmp * 0.3 * c, 0);
    pose.e(B.HEAD, -lean * 0.3 + 0.02 * Math.cos(2 * TAU * ph), -yawAmp * 0.3 * c, 0);
    for (let k = 0; k < 2; k++) {
      const side = k === 0 ? 1 : -1;
      const tg = this.legIKLater[k];
      this.legIK(pose, side, tg.x, tg.y, tg.z, this.legPitch[k], side * 0.08 * (1 - r));
    }
    // Arme
    const amp = (0.32 + 0.45 * r) * clamp(this.speed / 1.6, 0.35, 1);
    const a = this.cfg.armAbd + 0.05 * r;
    const sL = c, sR = -c;
    pose.e(B.L_UARM, amp * sL - 0.15 * r, 0, a, 'XYZ');
    pose.e(B.R_UARM, amp * sR - 0.15 * r, 0, -a, 'XYZ');
    const elbowBase = 0.22 + 1.15 * r;
    pose.e(B.L_FARM, -(elbowBase + (0.25 + 0.2 * r) * Math.max(0, -sL)), 0, 0);
    pose.e(B.R_FARM, -(elbowBase + (0.25 + 0.2 * r) * Math.max(0, -sR)), 0, 0);
    pose.e(B.L_HAND, 0, -0.2, 0.05);
    pose.e(B.R_HAND, 0, 0.2, -0.05);
    if (r > 0.05) {
      pose.hand(1, 'relaxed', 'loose', r);
      pose.hand(-1, 'relaxed', 'loose', r);
    }
    this.carryMain(pose, -sR * (1 - r));
    this.carryOff(pose);
    if (this.cfg.offKind === 'shield_round' || this.cfg.offKind === 'shield_heater') pose.e(B.L_UARM, 0.1 * sL, 0, a + 0.05);
    // Im Kampf: Waffe bereit halten
    if (this.combat) stanceArms(this, pose);
  }
  private legIKLater = [new THREE.Vector3(), new THREE.Vector3()];
  private legPitch = [0, 0];

  private evalAir(pose: Pose): void {
    const bs = this.cfg.bs;
    const L = bs.hipY - bs.ankleY;
    const t = this.time;
    pose.p[1] = -0.02 * L;
    pose.e(B.SPINE, 0.08, 0, 0);
    pose.e(B.CHEST, 0.02, 0, 0);
    pose.e(B.HEAD, -0.08, 0, 0);
    this.legIK(pose, 1, bs.hipX, bs.ankleY + 0.26 * L, 0.16 * L, -0.15, 0.05);
    this.legIK(pose, -1, -bs.hipX, bs.ankleY + 0.03 * L, -0.2 * L, 0.45, -0.05);
    const a = this.cfg.armAbd;
    pose.e(B.L_UARM, 0.25 + 0.05 * Math.sin(t * 6), 0, a + 0.35);
    pose.e(B.R_UARM, -0.55, 0, -a - 0.3);
    pose.e(B.L_FARM, -0.45, 0, 0);
    pose.e(B.R_FARM, -0.6, 0, 0);
    pose.hand(1, 'open');
    pose.hand(-1, 'open');
    this.carryMain(pose, 0);
    this.carryOff(pose);
  }

  private evalHammer(pose: Pose): void {
    const bs = this.cfg.bs;
    const s = bs.s;
    const P = 1.3;
    const u = ((this.time / P) % 1 + 1) % 1;
    let up: number; // 0 = am Amboss, 1 = oben
    if (u < 0.5) up = smooth01(u / 0.5);
    else if (u < 0.66) up = 1 - Math.pow((u - 0.5) / 0.16, 2);
    else up = 0.03 * Math.sin(((u - 0.66) / 0.34) * PI);
    const strike = u > 0.6 && u < 0.75 ? 1 - Math.abs(u - 0.67) / 0.08 : 0;
    pose.p[1] = -0.035 * (bs.hipY - bs.ankleY);
    pose.e(B.HIPS, 0, -0.15, 0);
    pose.e(B.SPINE, 0.14 + 0.08 * (1 - up), 0.05, 0);
    pose.e(B.CHEST, 0.06 - 0.12 * up, 0.08 - 0.06 * up, 0);
    pose.e(B.NECK, 0.12, 0, 0);
    pose.e(B.HEAD, 0.25 - 0.08 * up, 0.08, 0);
    this.standLegs(pose, 1.35, 0, 0.1 * s, -0.06 * s);
    const anvY = bs.hipY + 0.05 * s;
    const ax = -0.04 * s, az = 0.42 * s;
    const hx = lerp(ax, -bs.shoulderX * 0.9, up);
    const hy = lerp(anvY + 0.02 * s, bs.shoulderY + 0.12 * s, up);
    const hz = lerp(az, 0.08 * s, up);
    this.armIK(pose, -1, hx, hy, hz, -0.6, -0.3, -0.5, 0, 0);
    pose.e(B.PROP_R, PI / 2 + 0.2 + 0.9 * (1 - up) - 0.6 * up, 0, 0);
    this.armIK(pose, 1, 0.1 * s, anvY + 0.04 * s + strike * 0.01 * s, az - 0.04 * s, 0.6, -0.4, -0.4, 0, 0);
    pose.hand(1, 'pinch');
    if (this.cfg.mainKind === 'hammer') pose.props.main = true;
    else {
      pose.props.main = false;
      pose.props.tempR = 'hammer';
    }
    pose.props.off = false;
  }

  private evalStir(pose: Pose): void {
    const bs = this.cfg.bs;
    const s = bs.s;
    const w = TAU / 2.4;
    const t = this.time;
    pose.p[1] = -0.02 * (bs.hipY - bs.ankleY);
    pose.e(B.SPINE, 0.16, 0.06 * Math.sin(t * w), 0);
    pose.e(B.CHEST, 0.08, 0.08 * Math.sin(t * w + 0.4), 0);
    pose.e(B.NECK, 0.12, 0, 0);
    pose.e(B.HEAD, 0.28, 0.06 * Math.sin(t * w), 0);
    this.standLegs(pose, 1.15, 0);
    const cx = -0.03 * s, cy = bs.hipY + 0.12 * s, cz = 0.36 * s;
    const rs = 0.085 * s;
    const hx = cx + Math.cos(t * w) * rs;
    const hz = cz + Math.sin(t * w) * rs * 0.8;
    const hq = this.armIK(pose, -1, hx, cy + 0.02 * s * Math.sin(t * w * 2), hz, -0.5, -0.5, -0.6, 0, 0);
    this.aimProp(pose, B.PROP_R, hq, Math.cos(t * w) * 0.25, -1, 0.35 + Math.sin(t * w) * 0.2, 0, 0, 1);
    // linke Hand an der Hüfte
    this.armIK(pose, 1, bs.hipW + 0.05 * s, bs.waistY - 0.01 * s, 0.02 * s, 1, 0, -0.6, 0.2, 0.6);
    pose.hand(1, 'flat');
    if (this.cfg.mainKind === 'ladle') pose.props.main = true;
    else {
      pose.props.main = false;
      pose.props.tempR = 'ladle';
    }
    pose.props.off = false;
  }

  private evalHoe(pose: Pose): void {
    const bs = this.cfg.bs;
    const s = bs.s;
    const P = 1.8;
    const u = ((this.time / P) % 1 + 1) % 1;
    let k: number; // 0 = oben, 1 = unten
    if (u < 0.45) k = 1 - smooth01(u / 0.45);
    else if (u < 0.58) k = Math.pow((u - 0.45) / 0.13, 2);
    else if (u < 0.8) k = 1;
    else k = 1 - 0.15 * smooth01((u - 0.8) / 0.2);
    const sz = Math.min(1, Math.pow(s, 0.7));
    const ang = lerp(-0.45, 2.25, k); // Winkel ab Senkrecht nach vorn
    const dx = 0.04, dy = Math.cos(ang), dz = Math.sin(ang);
    pose.p[1] = -0.04 * (bs.hipY - bs.ankleY) - 0.03 * k * s;
    pose.e(B.SPINE, 0.12 + 0.18 * k, -0.05, 0);
    pose.e(B.CHEST, 0.04 + 0.1 * k, -0.08, 0);
    pose.e(B.NECK, 0.1, 0, 0);
    pose.e(B.HEAD, 0.18 + 0.1 * k, 0.05, 0);
    this.standLegs(pose, 1.25, 0, 0.14 * s, -0.1 * s);
    const rx = -0.05 * s;
    const ry = lerp(bs.shoulderY + 0.02 * s, bs.waistY + 0.04 * s, k);
    const rz = lerp(0.1 * s, 0.26 * s, k);
    const hq = this.armIK(pose, -1, rx, ry, rz, -0.6, -0.4, -0.5, 0, 0);
    this.aimProp(pose, B.PROP_R, hq, dx, dy, dz, 0, -dz, dy);
    const lp = 0.36 * sz;
    this.armIK(pose, 1, rx + dx * lp + 0.02 * s, ry + dy * lp, rz + dz * lp, 0.6, -0.5, -0.3, 0, 0);
    if (this.cfg.mainKind === 'hoe') pose.props.main = true;
    else {
      pose.props.main = false;
      pose.props.tempR = 'hoe';
    }
    pose.props.off = false;
  }

  private evalSweep(pose: Pose): void {
    const bs = this.cfg.bs;
    const s = bs.s;
    const w = TAU / 1.7;
    const t = this.time;
    const sw = Math.sin(t * w);
    const sz = Math.min(1, Math.pow(s, 0.75));
    const len = 1.0 * sz;
    pose.p[0] = -sw * 0.015 * s;
    pose.p[1] = -0.03 * (bs.hipY - bs.ankleY);
    pose.e(B.HIPS, 0, sw * 0.08, 0);
    pose.e(B.SPINE, 0.16, sw * 0.08, 0);
    pose.e(B.CHEST, 0.06, sw * 0.12, 0);
    pose.e(B.NECK, 0.1, -sw * 0.08, 0);
    pose.e(B.HEAD, 0.22, -sw * 0.1, 0);
    this.standLegs(pose, 1.3, sw, 0.06 * s, -0.04 * s);
    const rx = -0.06 * s - sw * 0.06 * s;
    const ry = bs.waistY + 0.16 * s;
    const rz = 0.2 * s;
    // Besenkopf am Boden
    const bx = sw * 0.32 * s;
    const by = 0.1 * sz;
    const bz = 0.55 * s + 0.1 * s;
    let dx = bx - rx, dy = by - ry, dz = bz - rz;
    const h = Math.hypot(dx, dz);
    const vy = Math.max(-len * 0.98, dy);
    const hor = Math.sqrt(Math.max(0, len * len - vy * vy));
    dx = (dx / h) * hor;
    dz = (dz / h) * hor;
    dy = vy;
    const hq = this.armIK(pose, -1, rx, ry, rz, -0.6, -0.4, -0.6, 0, 0);
    this.aimProp(pose, B.PROP_R, hq, dx, dy, dz, 0, 0.3, 1);
    const lp = 0.4;
    this.armIK(pose, 1, rx + dx * lp + 0.01 * s, ry + dy * lp, rz + dz * lp, 0.6, -0.3, -0.4, 0, 0);
    pose.props.main = false;
    pose.props.off = false;
    pose.props.tempR = 'broom';
  }

  private evalPray(pose: Pose): void {
    const bs = this.cfg.bs;
    const s = bs.s;
    const t = this.time;
    const breath = Math.sin(t * TAU / 5);
    pose.p[1] = -0.008 * s;
    pose.e(B.SPINE, 0.06, 0, 0);
    pose.e(B.CHEST, 0.04 + breath * 0.01, 0, 0);
    pose.e(B.NECK, 0.2, 0, 0);
    pose.e(B.HEAD, 0.38 + breath * 0.02, 0, 0);
    this.standLegs(pose, 0.85, 0);
    const py = bs.chestY - 0.04 * s;
    const pz = bs.dChestF + bs.bust + 0.11 * s;
    this.armIK(pose, 1, 0.014 * s, py, pz, 1, -1, -0.4, -1.1, 0);
    this.armIK(pose, -1, -0.014 * s, py, pz, -1, -1, -0.4, -1.1, 0);
    pose.hand(1, 'flat');
    pose.hand(-1, 'flat');
    pose.props.main = false;
    pose.props.off = false;
    pose.eyesClosed = 1;
  }

  private evalGuard(pose: Pose): void {
    const bs = this.cfg.bs;
    const s = bs.s;
    const t = this.time;
    const breath = Math.sin(t * TAU / 4.5);
    const shift = Math.sin(t * TAU / 12 + this.seed * 4);
    pose.p[0] = shift * 0.01 * s;
    pose.p[1] = -0.012 * s;
    pose.e(B.SPINE, -0.01, 0, 0);
    pose.e(B.CHEST, -0.05 - breath * 0.012, 0, 0);
    pose.e(B.HEAD, 0.0, 0.45 * Math.sin(t * 0.25 + this.seed * 3), 0);
    pose.e(B.NECK, 0, 0.2 * Math.sin(t * 0.25 + this.seed * 3), 0);
    this.standLegs(pose, 1.45, shift);
    const k = this.cfg.mainKind;
    const blade = k !== null && GUARD_BLADES.has(k);
    if (blade) {
      // Klinge aufrecht vor der rechten Schulter
      const hq = this.armIK(pose, -1, -bs.shoulderX * 0.75, bs.waistY + 0.02 * s, 0.2 * s, -0.8, -0.6, -0.3, 0, 0);
      this.aimProp(pose, B.PROP_R, hq, -0.08, 1, 0.12, 0, 0, 1);
    } else if (k === 'staff' || k === 'hoe' || k === 'spear' || k === 'greatsword' || k === 'bow_short' || k === 'bow_long' || k === 'crossbow') {
      this.carryMain(pose, 0);
    } else {
      // Hände auf dem Rücken
      this.armIK(pose, -1, -0.05 * s, bs.hipY + 0.06 * s, -bs.dHipB - 0.07 * s, -1, 0, 0.3, 0, 0);
      pose.hand(-1, 'cup');
    }
    const o = this.cfg.offKind;
    if (o === 'shield_round' || o === 'shield_heater') {
      const hq = this.armIK(pose, 1, bs.shoulderX * 0.85, bs.waistY + 0.04 * s, 0.22 * s, 1, -0.6, -0.5, 0, 0);
      // Schildfläche (lokal +X) nach vorne
      _q1.copy(hq).invert();
      // Ziel: X → +Z (vorne), Y → oben
      _x.set(0.3, 0, 1).normalize();
      _y.set(0, 1, 0);
      _z.crossVectors(_x, _y).normalize();
      _m1.makeBasis(_x, _y, _z);
      _q0.setFromRotationMatrix(_m1);
      _q2.copy(_q1).multiply(_q0);
      pose.setQ(B.PROP_L, _q2);
    } else if (!k || (!blade && k !== 'staff' && k !== 'hoe' && k !== 'spear' && k !== 'greatsword' && k !== 'bow_short' && k !== 'bow_long' && k !== 'crossbow')) {
      this.armIK(pose, 1, 0.05 * s, bs.hipY + 0.06 * s, -bs.dHipB - 0.07 * s, 1, 0, 0.3, 0, 0);
      pose.hand(1, 'cup');
    } else {
      this.relaxedArmSide(pose, 1);
      this.carryOff(pose);
    }
  }

  private relaxedArmSide(pose: Pose, side: number): void {
    const a = this.cfg.armAbd;
    if (side > 0) {
      pose.e(B.L_UARM, -0.03, 0, a);
      pose.e(B.L_FARM, -0.15, 0, 0);
    } else {
      pose.e(B.R_UARM, -0.03, 0, -a);
      pose.e(B.R_FARM, -0.15, 0, 0);
    }
  }

  private evalFish(pose: Pose): void {
    const bs = this.cfg.bs;
    const s = bs.s;
    const t = this.time;
    const jerkPhase = (t + this.seed * 7) % 9;
    const jerk = jerkPhase < 0.6 ? Math.sin((jerkPhase / 0.6) * PI) : 0;
    pose.p[1] = -0.015 * s;
    pose.e(B.SPINE, 0.05, 0, 0);
    pose.e(B.CHEST, 0.02, -0.05, 0);
    pose.e(B.NECK, 0.12, 0, 0);
    pose.e(B.HEAD, 0.16, 0.05 * Math.sin(t * 0.3), 0);
    this.standLegs(pose, 1.2, Math.sin(t * 0.4));
    const ang = 0.55 + 0.04 * Math.sin(t * 1.3) + 0.25 * jerk;
    const dy = Math.sin(ang), dz = Math.cos(ang);
    const rx = -0.06 * s, ry = bs.waistY - 0.02 * s, rz = 0.22 * s;
    const hq = this.armIK(pose, -1, rx, ry, rz, -0.6, -0.5, -0.4, 0, 0);
    this.aimProp(pose, B.PROP_R, hq, 0.04, dy, dz, 0, -dz, dy);
    const lp = 0.3 * Math.min(1.1, Math.pow(s, 0.6));
    this.armIK(pose, 1, rx + 0.04 * lp + 0.02 * s, ry + dy * lp, rz + dz * lp, 0.6, -0.6, -0.2, 0, 0);
    if (this.cfg.mainKind === 'fishing_rod') pose.props.main = true;
    else {
      pose.props.main = false;
      pose.props.tempR = 'rod';
    }
    pose.props.off = false;
  }

  private sitBase(pose: Pose): void {
    const bs = this.cfg.bs;
    const s = bs.s;
    const t = this.time;
    const seat = this.seatHeight;
    const breath = Math.sin(t * TAU / 4.5);
    const hipUp = 0.085 * s;
    pose.p[0] = 0;
    pose.p[1] = hipUp - bs.hipY;
    pose.p[2] = -0.06 * s;
    pose.e(B.HIPS, -0.08, 0, 0);
    pose.e(B.SPINE, 0.06 + breath * 0.008, 0, 0);
    pose.e(B.CHEST, 0.0 - breath * 0.015, 0, 0);
    pose.e(B.NECK, 0.04, 0, 0);
    pose.e(B.HEAD, 0.04, 0, 0);
    if (seat < 0.2) {
      // Am Boden sitzen: Beine nach vorn ausgestreckt
      for (const side of SIDES) {
        this.legIK(pose, side, side * (bs.hipX + 0.02 * s), bs.ankleY - hipUp * 0.2 + 0.0, (bs.thigh + bs.shin) * 0.9 - 0.06 * s, -1.2, side * 0.2);
      }
      return;
    }
    // Oberschenkel waagrecht, Unterschenkel Richtung Boden
    for (const side of SIDES) {
      const kx = side * (bs.hipX * 1.15 + 0.01 * s);
      const kneeY = hipUp + 0.005 * s;
      const kneeZ = -0.06 * s + bs.thigh * 0.98;
      const floorY = -seat + bs.ankleY;
      const drop = kneeY - floorY;
      let fz = kneeZ + 0.04 * s, fy = floorY;
      if (drop < bs.shin) {
        fz = kneeZ + Math.sqrt(bs.shin * bs.shin - drop * drop) * 0.85;
      } else {
        fy = kneeY - bs.shin * 0.98;
        fz = kneeZ + 0.06 * s + 0.02 * Math.sin(t * 1.3 + side) * s;
      }
      this.legIK(pose, side, kx + side * 0.01 * s, fy, fz, drop < bs.shin ? 0 : 0.35, side * 0.08);
    }
  }

  /**
   * Hand frei im Raum stellen: Mitte des Handtellers bei (x, y, z), Finger zeigen nach f, die Handfläche nach p (beides
   * Figurenraum), der Ellbogen nach e (x jeweils zur Seite der Hand hin gespiegelt).
   */
  placeHand(pose: Pose, side: number, x: number, y: number, z: number, f: readonly [number, number, number], p: readonly [number, number, number], e: readonly [number, number, number]): void {
    const bs = this.cfg.bs, g = this._g;
    // Handraum: −y zu den Fingerspitzen, x (rechts) bzw. −x (links) in die Handfläche
    _y.set(side * f[0], f[1], f[2]).normalize().negate();
    _z.set(side * p[0], p[1], p[2]).multiplyScalar(-side);
    _x.copy(_z).addScaledVector(_y, -_z.dot(_y)).normalize();
    _z.crossVectors(_x, _y);
    _m1.makeBasis(_x, _y, _z);
    g.qh2.setFromRotationMatrix(_m1);
    g.P.set(0, -this.palm[0].y, 0).applyQuaternion(g.qh2);
    g.P.x += x;
    g.P.y += y;
    g.P.z += z;
    g.E.set(side * e[0], e[1], e[2]);
    this.ik(pose, side > 0 ? B.L_UARM : B.R_UARM, side > 0 ? B.L_FARM : B.R_FARM, bs.uArm, bs.fArm, g.P, g.E, false, g.qf);
    g.q.copy(g.qf).invert().multiply(g.qh2);
    pose.setQ(side > 0 ? B.L_HAND : B.R_HAND, g.q);
  }

  /** Hand flach auf den Oberschenkel legen (k = Anteil der Strecke Hüfte → Knie); Finger zeigen leicht nach innen */
  private handOnThigh(pose: Pose, side: number, k: number): void {
    const bs = this.cfg.bs, s = bs.s;
    // Oberfläche des Oberschenkels: Achse im Figurenraum plus Radius (zum Knie hin schlanker) plus Hose
    this.fk(pose, side > 0 ? B.L_THIGH : B.R_THIGH, _v0, _q1);
    this.fk(pose, side > 0 ? B.L_SHIN : B.R_SHIN, _v1, _q1);
    const top = bs.rThigh * lerp(1.04, 0.78, k) + 0.008 * s + bs.hand.th * 0.95;
    this.placeHand(pose, side, lerp(_v0.x, _v1.x, k) + side * 0.012 * s, lerp(_v0.y, _v1.y, k) + top, lerp(_v0.z, _v1.z, k), THIGH_F, THIGH_P, THIGH_E);
    pose.hand(side, 'rest');
  }

  private evalSit(pose: Pose): void {
    const bs = this.cfg.bs;
    const s = bs.s;
    this.sitBase(pose);
    this.handOnThigh(pose, 1, 0.62);
    this.handOnThigh(pose, -1, 0.6);
    pose.props.main = false;
    pose.props.off = false;
  }

  private evalDrink(pose: Pose): void {
    const bs = this.cfg.bs;
    const s = bs.s;
    this.sitBase(pose);
    // Trinkzyklus
    const period = 8;
    const u = ((this.time - this.sipStart) % period + period) % period;
    let sip = 0;
    if (u < 0.9) sip = smooth01(u / 0.9);
    else if (u < 2.3) sip = 1;
    else if (u < 3.1) sip = 1 - smooth01((u - 2.3) / 0.8);
    pose.e(B.HEAD, 0.04 - 0.22 * sip, 0, 0);
    pose.e(B.NECK, 0.04 - 0.1 * sip, 0, 0);
    // Mundposition aus FK
    this.fk(pose, B.HEAD, _v0, _q1);
    const mouth = _v1.copy(this.cfg.mouth).applyQuaternion(_q1).add(_v0);
    const restX = -bs.hipX * 1.2, restY = 0.085 * s + bs.rThigh * 1.9 + 0.05 * s, restZ = bs.thigh * 0.7;
    const hx = lerp(restX, mouth.x - 0.025 * s, sip);
    const hy = lerp(restY, mouth.y - 0.035 * s, sip);
    const hz = lerp(restZ, mouth.z + 0.075 * s, sip);
    const hq = this.armIK(pose, -1, hx, hy, hz, -0.9, -0.6, -0.3 + sip * 0.5, 0, 0);
    const tilt = sip * 1.1;
    this.aimProp(pose, B.PROP_R, hq, 0, Math.cos(tilt), -Math.sin(tilt), 0, Math.sin(tilt), Math.cos(tilt));
    this.handOnThigh(pose, 1, 0.6);
    pose.props.main = false;
    pose.props.off = false;
    pose.props.tempR = 'mug';
  }

  private evalRead(pose: Pose): void {
    const bs = this.cfg.bs;
    const s = bs.s;
    const t = this.time;
    const seated = this.seatHeight >= 0.2;
    if (seated) this.sitBase(pose);
    else {
      pose.p[1] = -0.01 * s;
      pose.e(B.SPINE, 0.04, 0, 0);
      pose.e(B.CHEST, 0.02, 0, 0);
      this.standLegs(pose, 1.0, Math.sin(t * 0.5));
    }
    pose.e(B.NECK, 0.18, 0, 0);
    pose.e(B.HEAD, 0.32 + 0.03 * Math.sin(t * 0.4), 0.06 * Math.sin(t * 0.5 + 1), 0);
    this.fk(pose, B.CHEST, _v0, _q1);
    const by = _v0.y + (bs.shoulderY - bs.hipY) * 0.12;
    const bz = _v0.z + bs.dChestF + bs.bust + 0.17 * s;
    const ws = Math.pow(s, 0.6);
    const turn = ((t + this.seed * 10) % 11) < 1.2 ? Math.sin((((t + this.seed * 10) % 11) / 1.2) * PI) : 0;
    const hqL = this.armIK(pose, 1, 0.13 * ws, by, bz, 0.8, -0.6, -0.3, 0, 0);
    this.armIK(pose, -1, -0.13 * ws + turn * 0.1 * ws, by + turn * 0.03 * s, bz + turn * 0.02 * s, -0.8, -0.6, -0.3, 0, 0);
    pose.hand(-1, 'relaxed', 'pinch', turn);
    // Buch: Y zur Lesenden (nach oben/hinten), X nach links
    _x.set(1, 0, 0);
    _y.set(0, 0.8, -0.6).normalize();
    _z.crossVectors(_x, _y).normalize();
    _m1.makeBasis(_x, _y, _z);
    _q0.setFromRotationMatrix(_m1);
    _q2.copy(hqL).invert().multiply(_q0);
    pose.setQ(B.PROP_L, _q2);
    pose.props.main = false;
    pose.props.off = false;
    pose.props.tempL = 'book_open';
  }

  private evalSleep(pose: Pose): void {
    const bs = this.cfg.bs;
    const s = bs.s;
    const t = this.time;
    const breath = Math.sin(t * TAU / 5.5);
    const back = Math.max(bs.dChestB, bs.dHipB) * 0.95;
    pose.p[0] = 0;
    pose.p[1] = back - bs.hipY;
    pose.p[2] = bs.H / 2 - bs.hipY;
    pose.e(B.HIPS, -PI / 2, 0, 0);
    pose.e(B.SPINE, 0.02, 0, 0);
    pose.e(B.CHEST, -0.03 - breath * 0.02, 0, 0);
    pose.e(B.NECK, 0.1, 0, 0);
    pose.e(B.HEAD, 0.12, 0.25 * Math.sin(this.seed * 10), 0);
    pose.e(B.L_THIGH, 0, 0, 0.06);
    pose.e(B.R_THIGH, 0, 0, -0.06);
    pose.e(B.L_SHIN, 0.05, 0, 0);
    pose.e(B.R_SHIN, 0.05, 0, 0);
    pose.e(B.L_FOOT, -0.25, 0.25, 0);
    pose.e(B.R_FOOT, -0.25, -0.25, 0);
    // Hände ruhen auf dem Bauch (IK im Liegen)
    this.fk(pose, B.SPINE, this._sp, this._sq);
    for (const side of SIDES) {
      _v1.set(side * (0.05 * s + bs.waistW * 0.25), 0.02 * s, bs.dWaistF + 0.03 * s).applyQuaternion(this._sq).add(this._sp);
      _v1.y += 0.005 * s * breath;
      const tx = _v1.x, ty = _v1.y, tz = _v1.z;
      this.armIK(pose, side, tx, ty, tz, side, -0.6, 0, 0, side * -0.3);
    }
    pose.props.main = false;
    pose.props.off = false;
    pose.eyesClosed = 1;
  }

  private evalState(st: number, pose: Pose): void {
    pose.reset();
    switch (st) {
      case S.IDLE: return this.evalIdle(pose, false);
      case S.TALK: return this.evalIdle(pose, !this.conversation);
      case S.LOCO: return this.evalLoco(pose);
      case S.AIR: return this.evalAir(pose);
      case S.HAMMER: return this.evalHammer(pose);
      case S.STIR: return this.evalStir(pose);
      case S.HOE: return this.evalHoe(pose);
      case S.SWEEP: return this.evalSweep(pose);
      case S.PRAY: return this.evalPray(pose);
      case S.GUARD: return this.evalGuard(pose);
      case S.FISH: return this.evalFish(pose);
      case S.READ: return this.evalRead(pose);
      case S.DRINK: return this.evalDrink(pose);
      case S.SIT: return this.evalSit(pose);
      case S.SLEEP: return this.evalSleep(pose);
      case S.COMBAT: return evalStance(this, pose);
      case S.DOWN: return evalDown(this, pose);
      case S.COWER: return evalCower(this, pose);
      case S.STRUGGLE: return evalStruggle(this, pose);
    }
  }

  // ───────────── Hauptschleife ─────────────

  update(dt: number, input: AnimInput, root: THREE.Object3D): void {
    dt = Math.min(Math.max(dt, 0), 0.1);
    const frozen = this.status === 'paralyzed';
    this.time += frozen ? 0 : dt;
    this.realTime += dt;
    const bs = this.cfg.bs;
    const L = bs.hipY - bs.ankleY;
    // Zielzustand
    let target: number;
    const moving = input.speed > 0.1;
    const st = this.status;
    if (this.down || st === 'prone') target = S.DOWN;
    else if (st === 'asleep') target = S.SLEEP;
    else if (st === 'frightened') target = S.COWER;
    else if (st === 'restrained') target = S.STRUGGLE;
    else if (input.airborne) target = S.AIR;
    else if (moving) target = S.LOCO;
    else if (this.combat && (input.activity === 'idle' || input.activity === 'none' || input.activity === 'wander' || input.activity === 'talk' || input.activity === 'guard')) target = S.COMBAT;
    else target = ACT_STATE[input.activity] ?? S.IDLE;
    // Gewichte
    const slow = target === S.SLEEP || target === S.SIT || target === S.DRINK || this.w[S.SLEEP] > 0.05 || this.w[S.SIT] > 0.05 || this.w[S.DRINK] > 0.05;
    const rate = target === S.AIR ? 14 : target === S.DOWN || this.w[S.DOWN] > 0.05 ? 5 : slow ? 3.5 : 7;
    if (this.first) {
      this.w.fill(0);
      this.w[target] = 1;
      this.first = false;
      this.speed = input.speed;
      this.runB = input.running ? 1 : 0;
    }
    let sum = 0;
    for (let i = 0; i < STATE_COUNT; i++) {
      this.w[i] = damp(this.w[i], i === target ? 1 : 0, rate, dt);
      if (this.w[i] < 0.002) this.w[i] = 0;
      sum += this.w[i];
    }
    for (let i = 0; i < STATE_COUNT; i++) this.w[i] /= sum || 1;

    // Fortbewegung
    this.speed = damp(this.speed, input.speed, 10, dt);
    const runTarget = input.running && input.speed > 1.2 ? 1 : 0;
    this.runB = damp(this.runB, runTarget, 6, dt);
    const v = Math.max(this.speed, 0.05);
    const r = this.runB;
    this.stance = lerp(0.6, 0.34, r);
    const vl = v / L;
    let f = lerp(0.6 + 0.2 * vl, 1.05 + 0.1 * vl, r); // Zyklen pro Sekunde
    const maxS = L * lerp(1.15, 1.45, r);
    if ((v * this.stance) / f > maxS) f = (v * this.stance) / maxS;
    this.stride = (v * this.stance) / f;
    if (this.w[S.LOCO] > 0) this.phase = (this.phase + f * dt) % 1;

    // Pose mischen
    const acc = this.acc;
    acc.fill(0);
    this.accP.fill(0);
    const accH = this.accH;
    accH.fill(0);
    // Posen rechnen mit der Mitte des Handtellers; wohin der Griff wirklich rutscht, entscheidet handsFinal
    this.restLocal[B.PROP_L].copy(this.palm[0]);
    this.restLocal[B.PROP_R].copy(this.palm[1]);
    let domW = -1;
    let dom: number = S.IDLE;
    let eyes = 0;
    let first = true;
    for (let st = 0; st < STATE_COUNT; st++) {
      const w = this.w[st];
      if (w <= 0) continue;
      this.evalState(st, this.pose);
      const q = this.pose.q, h = this.pose.h;
      for (let i = 0; i < accH.length; i++) accH[i] += h[i] * w;
      for (let b = 0; b < POSE_BONES; b++) {
        const k = b * 4;
        let sgn = 1;
        if (!first) {
          const d = acc[k] * q[k] + acc[k + 1] * q[k + 1] + acc[k + 2] * q[k + 2] + acc[k + 3] * q[k + 3];
          if (d < 0) sgn = -1;
        }
        acc[k] += q[k] * w * sgn;
        acc[k + 1] += q[k + 1] * w * sgn;
        acc[k + 2] += q[k + 2] * w * sgn;
        acc[k + 3] += q[k + 3] * w * sgn;
      }
      this.accP[0] += this.pose.p[0] * w;
      this.accP[1] += this.pose.p[1] * w;
      this.accP[2] += this.pose.p[2] * w;
      eyes += this.pose.eyesClosed * w;
      if (w > domW) {
        domW = w;
        dom = st;
        this.props.main = this.pose.props.main;
        this.props.off = this.pose.props.off;
        this.props.tempR = this.pose.props.tempR;
        this.props.tempL = this.pose.props.tempL;
      }
      first = false;
    }
    // Ergebnis in Pose zurückschreiben (für FK der Sekundärbewegung)
    const pose = this.pose;
    pose.h.set(accH);
    for (let b = 0; b < POSE_BONES; b++) {
      const k = b * 4;
      // Math.sqrt statt Math.hypot (mehrstellige hypot-Aufrufe erzeugen Garbage)
      const l = Math.sqrt(acc[k] * acc[k] + acc[k + 1] * acc[k + 1] + acc[k + 2] * acc[k + 2] + acc[k + 3] * acc[k + 3]) || 1;
      pose.q[k] = acc[k] / l;
      pose.q[k + 1] = acc[k + 1] / l;
      pose.q[k + 2] = acc[k + 2] / l;
      pose.q[k + 3] = acc[k + 3] / l;
    }
    pose.p[0] = this.accP[0];
    pose.p[1] = this.accP[1];
    pose.p[2] = this.accP[2];
    this.props.draw = 1;
    this.actJaw = 0;

    // Einmalanimation darüberlegen
    if (this.act) eyes = this.updateAction(dt, eyes);

    // Gesprächsgesten
    this.updateGestures(dt, dom);

    // Hände: Griffe um gehaltene Gegenstände, Fingerposen
    this.handsFinal(dt);

    this.secondary(dt, input, root, dom, eyes);

    // Auf Knochen anwenden
    const bones = this.bones;
    for (let b = 0; b < POSE_BONES; b++) {
      const k = b * 4;
      bones[b].quaternion.set(pose.q[k], pose.q[k + 1], pose.q[k + 2], pose.q[k + 3]);
    }
    const hp = this.restLocal[B.HIPS];
    bones[B.HIPS].position.set(hp.x + pose.p[0], hp.y + pose.p[1], hp.z + pose.p[2]);
    // Gesichtsknochen verschieben (Brauen, Mundwinkel)
    if (this.cfg.face) {
      const fo = this.faceOff;
      for (let i = 0; i < FACE_BONES.length; i++) {
        const b = FACE_BONES[i];
        const r = this.restLocal[b];
        bones[b].position.set(r.x + fo[i * 3], r.y + fo[i * 3 + 1], r.z + fo[i * 3 + 2]);
      }
    }
  }

  /** Einmalanimation auswerten und in this.pose überblenden; liefert die Lidschluss-Stärke */
  private updateAction(dt: number, eyes: number): number {
    const A = this.act!;
    A.t += dt;
    if (!A.fired && A.t >= A.impact) {
      A.fired = true;
      this.callImpact(A);
    }
    const u = Math.min(1, A.t / A.dur);
    const base = this.pose;
    const ap = this.actPose;
    const keepJaw = this.actJaw;
    evalAction(this, ap, this.tmpPose, A.kind, u);
    const jaw = this.actJaw;
    this.actJaw = keepJaw;
    let env = Math.min(1, A.t / Math.max(1e-3, A.fadeIn));
    if (A.fadeOut > 0) env = Math.min(env, Math.max(0, (A.dur - A.t) / A.fadeOut));
    // Während der Fortbewegung behalten die Beine ihre Schrittbewegung
    const moveW = A.kind === 'death' ? 0 : Math.min(1, this.w[S.LOCO] + this.w[S.AIR]);
    blendPose(base, ap, env, false, UPPER_ONLY);
    blendPose(base, ap, env * (1 - moveW), false, LOWER_ONLY);
    const lw = env * (1 - moveW);
    base.p[0] += (ap.p[0] - base.p[0]) * lw;
    base.p[1] += (ap.p[1] - base.p[1]) * lw;
    base.p[2] += (ap.p[2] - base.p[2]) * lw;
    if (env > 0.35) {
      this.props.main = ap.props.main;
      this.props.off = ap.props.off;
      this.props.tempR = ap.props.tempR;
      this.props.tempL = ap.props.tempL;
    }
    this.props.draw = 1 + (ap.props.draw - 1) * env;
    this.actJaw = jaw * env;
    eyes = Math.max(eyes * (1 - env), ap.eyesClosed * env);
    if (A.t >= A.dur) {
      if (A.kind === 'death') {
        this.down = true;
        this.snapTo(S.DOWN);
      }
      this.act = null;
    }
    return eyes;
  }

  // ───────────── Hände: Griffe und Fingerposen ─────────────

  /** Griffgewicht je Hand [links, rechts] (weiches Ein-/Ausblenden) */
  private gripW = [0, 0];
  /** Nebenhand am Zweihandstiel */
  private snapW = 0;
  /** gemessener halber Durchmesser der temporären Requisiten an der Griffstelle (setzt das Figurenmodell) */
  readonly tempGrip = new Map<string, number>();
  /** Lage des Gegenstands an der Hand je Seite [links, rechts]: Mitte des Handtellers, jetzt, Ziel */
  private readonly palm: THREE.Vector3[] = [];
  private readonly hold: THREE.Vector3[] = [];
  private readonly holdTo: THREE.Vector3[] = [];
  /** geglättete und zuletzt übertragene Fingerwinkel beider Hände */
  private fingerH = new Float32Array(HAND_PARAMS * 2);
  private fingerOut = new Float32Array(HAND_PARAMS * 2).fill(NaN);
  private fingerInit = false;
  private readonly putFinger = (b: number, q: THREE.Quaternion): void => void this.bones[b].quaternion.copy(q);
  private readonly _g = {
    C: new THREE.Vector3(),
    W: new THREE.Vector3(),
    D: new THREE.Vector3(),
    Z: new THREE.Vector3(),
    T: new THREE.Vector3(),
    E: new THREE.Vector3(),
    S: new THREE.Vector3(),
    P: new THREE.Vector3(),
    up: new THREE.Vector3(0, 1, 0),
    sC: new THREE.Vector3(),
    sD: new THREE.Vector3(),
    sP: new THREE.Vector3(),
    sT: new THREE.Vector3(),
    qp: new THREE.Quaternion(),
    qh: new THREE.Quaternion(),
    qh2: new THREE.Quaternion(),
    qr: new THREE.Quaternion(),
    qf: new THREE.Quaternion(),
    q: new THREE.Quaternion(),
    qi: new THREE.Quaternion(),
  };

  /** Winkelsatz und Griffstelle für einen Gegenstand in Hand `side`; r = halber Durchmesser (null: Haltung aus der Tabelle) */
  private holdFor(side: number, kind: HandPoseKind, r: number | null): Float32Array {
    const H = this.cfg.bs.hand, i = side > 0 ? 0 : 1, to = this.holdTo[i], g = gripGeo(H);
    if (r !== null) {
      const c = gripCenter(g, r / H.hl);
      to.set(-side * c[0] * H.hl, c[1] * H.hl, H.z0 + c[2] * H.hl);
      return solveGrip(H, r);
    }
    const p = handPreset(kind, H);
    if (kind === 'pinch') {
      // zwischen den Kuppen von Daumen und Zeigefinger
      const a = fingerPoint(g, p, 0, 2, 0.75), b = thumbPoint(g, p, 1, 1);
      to.set((-side * (a[0] + b[0]) * H.hl) / 2, ((a[1] + b[1]) * H.hl) / 2, H.z0 + ((a[2] + b[2]) * H.hl) / 2);
    } else to.copy(this.palm[i]);
    return p;
  }

  /**
   * Gehaltene Gegenstände: Hand so drehen und rücken, dass der Stiel am Handteller anliegt, Nebenhand an
   * Zweihandstielen einrasten lassen, die Finger bis zur Berührung schließen und alle Fingerbewegungen glätten.
   */
  private handsFinal(dt: number): void {
    const pose = this.pose;
    const pr = this.props;
    const cfg = this.cfg;
    const g = this._g;
    const ws = Math.pow(cfg.bs.s, 0.6);
    const rKind = pr.tempR ?? (pr.main ? cfg.mainKind : null);
    const lKind = pr.tempL ?? (pr.off ? cfg.offKind : null);
    const rPose = itemHandPose(rKind);
    const lPose = itemHandPose(lKind);
    const init = !this.fingerInit;
    this.gripW[1] = init ? (rPose ? 1 : 0) : damp(this.gripW[1], rPose ? 1 : 0, 14, dt);
    this.gripW[0] = init ? (lPose ? 1 : 0) : damp(this.gripW[0], lPose ? 1 : 0, 14, dt);
    const rR = itemGripRadius(rKind, (pr.tempR ? this.tempGrip.get(pr.tempR) : cfg.mainGrip) ?? 0, ws);
    const lR = itemGripRadius(lKind, (pr.tempL ? this.tempGrip.get(pr.tempL) : cfg.offGrip) ?? 0, ws);
    const kH = init ? 1 : 1 - Math.exp(-14 * Math.max(dt, 0));
    const rGrip = rPose ? this.holdFor(-1, rPose, rR) : null;
    if (!rGrip) this.holdTo[1].copy(this.palm[1]);
    this.hold[1].lerp(this.holdTo[1], kH);
    // Haupthand um den Stiel
    if (rPose) this.alignGrip(pose, -1, null, null, this.gripW[1], !!rKind && itemHasHandle(rKind));
    // Nebenhand am Zweihandstiel der Haupthand (wenn sie ohnehin in der Nähe ist)
    let snap = 0;
    let snapValid = false;
    if (!lKind && rKind && itemTwoHanded(rKind) && this.status === 'none') {
      const s = cfg.bs.s;
      this.restLocal[B.PROP_R].copy(this.hold[1]);
      this.fk(pose, B.PROP_R, g.sC, g.qp);
      g.sD.set(0, 1, 0).applyQuaternion(g.qp);
      this.fk(pose, B.PROP_L, g.sP, g.q);
      const t = g.sT.subVectors(g.sP, g.sC).dot(g.sD);
      // nicht in die Haupthand greifen
      const along = Math.abs(t) < 0.095 * s ? Math.sign(t || 1) * 0.095 * s : t;
      g.sT.copy(g.sC).addScaledVector(g.sD, along);
      const dist = g.sP.distanceTo(g.sT);
      snap = smooth01((0.16 * s - dist) / (0.09 * s));
      snapValid = true;
    }
    this.snapW = init ? snap : damp(this.snapW, snap, 12, dt);
    if (!snapValid) this.snapW = 0;
    const lGrip = lPose ? this.holdFor(1, lPose, lR) : snapValid && this.snapW > 0.01 ? this.holdFor(1, 'grip', rR) : null;
    if (!lGrip) this.holdTo[0].copy(this.palm[0]);
    this.hold[0].lerp(this.holdTo[0], kH);
    if (lPose) this.alignGrip(pose, 1, lKind === 'torch' ? g.up : null, null, this.gripW[0], lKind === 'torch');
    else if (lGrip) this.alignGrip(pose, 1, g.sD, g.sT, this.snapW, true);
    this.restLocal[B.PROP_R].copy(this.hold[1]);
    this.restLocal[B.PROP_L].copy(this.hold[0]);
    this.bones[B.PROP_R].position.copy(this.hold[1]);
    this.bones[B.PROP_L].position.copy(this.hold[0]);
    // Finger: Haltung der Pose, kleines Eigenleben, Griff darüber, zeitlich geglättet
    this.fingersFinal(0, lGrip, lPose ? this.gripW[0] : this.snapW, dt, init);
    this.fingersFinal(1, rGrip, this.gripW[1], dt, init);
    this.fingerInit = true;
  }

  private fingersFinal(i: number, grip: Float32Array | null, w: number, dt: number, init: boolean): void {
    const o = i * HAND_PARAMS, h = this.pose.h, cur = this.fingerH, out = this.fingerOut, t = this.time;
    const free = grip ? 1 - w : 1, live = this.faceDetail ? 0.045 * free * (1 - this.w[S.DOWN]) : 0;
    let moved = false;
    for (let k = 0; k < HAND_PARAMS; k++) {
      let v = h[o + k];
      if (grip) v += (grip[k] - v) * w;
      const f = k >> 2, j = k & 3;
      if (live > 0 && k < THUMB_AT && j < 3) v += live * (Math.sin(t * (0.9 + 0.13 * f) + f * 1.1 + i * 2.7 + this.seed * 9) + 0.6 * Math.sin(t * 0.37 + f * 2.1 + i)) * (j === 0 ? 0.7 : 1);
      // Zeigefinger zuerst, Kleinfinger zuletzt
      const c = init ? v : cur[o + k] + (v - cur[o + k]) * (1 - Math.exp(-(k >= THUMB_AT ? 15 : 19 - 2.2 * f) * Math.max(dt, 0)));
      cur[o + k] = c;
      if (!(Math.abs(c - out[o + k]) < 4e-4)) moved = true;
    }
    if (!moved) return;
    for (let k = 0; k < HAND_PARAMS; k++) out[o + k] = cur[o + k];
    writeHand(i === 0 ? 1 : -1, cur, o, this.putFinger);
  }

  /**
   * Hand `side` so drehen, dass ihr Faustkanal (z-Achse der Hand) entlang der Griffachse liegt; der Gegenstand
   * bleibt an seiner Stelle bzw. wandert zu `target`, und die Hand rückt so, dass er in `hold` liegt; der Arm folgt per
   * IK. axis: Griffachse im Figurenraum (Standard: +Y des Requisitenknochens), turn = false: nur rücken. w: 0..1.
   */
  private alignGrip(pose: Pose, side: number, axis: THREE.Vector3 | null, target: THREE.Vector3 | null, w: number, turn: boolean): void {
    if (w <= 0.001) return;
    const g = this._g;
    const HA = side > 0 ? B.L_HAND : B.R_HAND;
    const FA = side > 0 ? B.L_FARM : B.R_FARM;
    const UA = side > 0 ? B.L_UARM : B.R_UARM;
    const PR = side > 0 ? B.PROP_L : B.PROP_R;
    const bs = this.cfg.bs;
    this.fk(pose, PR, g.C, g.qp);
    this.fk(pose, HA, g.W, g.qh);
    g.qr.identity();
    if (turn) {
      // Griffachse; Richtung so wählen, dass die Hand sich möglichst wenig dreht
      const D = g.D;
      if (axis) D.copy(axis).normalize();
      else D.set(0, 1, 0).applyQuaternion(g.qp);
      g.Z.set(0, 0, 1).applyQuaternion(g.qh);
      g.T.copy(D).multiplyScalar(g.Z.dot(D) < 0 ? -1 : 1);
      g.qr.setFromUnitVectors(g.Z, g.T);
      if (w < 0.999) g.qr.slerp(g.qi, 1 - w);
    }
    g.qh2.copy(g.qr).multiply(g.qh);
    // Ziel des Handtellers
    if (target) g.C.lerp(target, w);
    // neues Handgelenk = Handteller − Drehung · Versatz des Requisitenknochens
    g.P.copy(this.hold[side > 0 ? 0 : 1]).applyQuaternion(g.qh2);
    g.P.subVectors(g.C, g.P);
    // Ellbogen-Pol aus der bisherigen Lage
    this.fk(pose, FA, g.E, g.qf);
    this.fk(pose, UA, g.S, g.qf);
    g.E.sub(g.S);
    this.ik(pose, UA, FA, bs.uArm, bs.fArm, g.P, g.E, false, g.qf);
    // Hand relativ zum Unterarm; Requisit behält seine Lage im Figurenraum
    g.q.copy(g.qf).invert().multiply(g.qh2);
    pose.setQ(HA, g.q);
    g.q.copy(g.qh2).invert().multiply(g.qp);
    pose.setQ(PR, g.q);
  }

  private mulLocal(b: number, x: number, y: number, z: number): void {
    // lokale Zusatzrotation (nachmultipliziert)
    _eu.set(x, y, z, 'YXZ');
    _q0.setFromEuler(_eu);
    this.pose.getQ(b, _q1).multiply(_q0);
    this.pose.setQ(b, _q1);
  }

  /** Bodenhöhe im Raum der Figur: Auf einer Bank steht die Wurzel auf Sitzhöhe, der Boden liegt darunter */
  get floorY(): number {
    if (this.w[S.AIR] > 0.2) return -1;
    return this.seatHeight < 0.2 ? 0 : -this.seatHeight * Math.min(1, this.w[S.SIT] + this.w[S.DRINK] + this.w[S.READ]);
  }

  private secondary(dt: number, input: AnimInput, root: THREE.Object3D, dom: number, eyes: number): void {
    const pose = this.pose;
    const bs = this.cfg.bs;
    const s = bs.s;
    const t = this.time;
    const sleepW = this.w[S.SLEEP];
    const awake = 1 - sleepW;
    // Drehrate der Figur
    root.updateWorldMatrix(true, false);
    this.rootWorld.copy(root.matrixWorld);
    const yaw = Math.atan2(this.rootWorld.elements[8], this.rootWorld.elements[10]);
    let dy = yaw - this.prevYaw;
    if (dy > PI) dy -= TAU;
    if (dy < -PI) dy += TAU;
    this.prevYaw = yaw;
    this.yawRate = damp(this.yawRate, dt > 0 ? dy / dt : 0, 8, dt);

    // Blickrichtung
    let ly = 0, lp = 0;
    const lookAt = this.lookOverride ?? input.lookAt ?? null;
    this.rootInv.copy(this.rootWorld).invert();
    if (lookAt && awake > 0.5) {
      _v0.copy(lookAt).applyMatrix4(this.rootInv);
      _v0.y -= bs.dims.eyeHeight + pose.p[1];
      ly = clamp(Math.atan2(_v0.x, _v0.z), -1.15, 1.15);
      lp = clamp(-Math.atan2(_v0.y, Math.hypot(_v0.x, _v0.z)), -0.45, 0.5);
      if (_v0.z < -0.2 && Math.abs(_v0.x) < 0.5) ly = 0;
    } else {
      // gelegentliches Umsehen
      this.glanceTimer -= dt;
      if (this.glanceTimer <= 0) {
        this.glanceTimer = 2.5 + ((this.seed * 7919 + t * 13.7) % 4.5);
        const rnd = Math.sin(t * 12.9898 + this.seed * 78.233) * 43758.5453;
        const rr = rnd - Math.floor(rnd);
        this.glanceTarget = rr < 0.45 ? 0 : (rr - 0.725) * 1.6;
      }
      const idleW = this.w[S.IDLE] + this.w[S.TALK] * 0.3;
      ly = this.glanceTarget * idleW;
    }
    this.lookYaw = damp(this.lookYaw, ly, 5, dt);
    this.lookPitch = damp(this.lookPitch, lp, 5, dt);
    if (Math.abs(this.lookYaw) > 1e-3 || Math.abs(this.lookPitch) > 1e-3) {
      const wv = awake;
      this.mulLocal(B.CHEST, 0, this.lookYaw * 0.15 * wv, 0);
      this.mulLocal(B.NECK, this.lookPitch * 0.35 * wv, this.lookYaw * 0.35 * wv, 0);
      this.mulLocal(B.HEAD, this.lookPitch * 0.55 * wv, this.lookYaw * 0.5 * wv, 0);
    }

    // Vorgebeugte Haltung (Kreaturen)
    const hunch = this.cfg.hunch ?? 0;
    if (hunch > 0) {
      const upright = Math.max(0, 1 - this.w[S.SLEEP] - this.w[S.DOWN] - this.w[S.SIT] - this.w[S.DRINK]);
      const h = hunch * upright;
      this.mulLocal(B.SPINE, h * 0.32, 0, 0);
      this.mulLocal(B.CHEST, h * 0.22, 0, 0);
      this.mulLocal(B.NECK, -h * 0.3, 0, 0);
      this.mulLocal(B.HEAD, -h * 0.22, 0, 0);
    }
    // Gelähmt: starr mit feinem Zittern
    if (this.status === 'paralyzed') {
      const rt = this.realTime;
      const tr = Math.sin(rt * 37) * Math.sin(rt * 5.3);
      this.mulLocal(B.CHEST, tr * 0.012, tr * 0.01, 0);
      this.mulLocal(B.HEAD, tr * 0.02, -tr * 0.015, 0);
    }

    // Stimmung, Kopfgesten, Blick, Lider, Kiefer, Brauen, Mundwinkel
    this.faceSecondary(dt, lookAt, eyes, awake);

    // Schwanz
    if (this.cfg.hasTail) {
      const dragon = bs.race.id === 'dragonborn';
      const moveW = this.w[S.LOCO];
      const amp = dragon ? 0.12 : 0.3;
      const swing = Math.sin(TAU * this.phase) * amp * moveW + Math.sin(t * 0.9 + this.seed * 5) * amp * 0.5 * (1 - moveW);
      this.tailV += (30 * (swing - this.yawRate * 0.15 - this.tailA) - 6 * this.tailV) * dt;
      this.tailA += this.tailV * dt;
      const lift = (this.runB * moveW * 0.25 - 0.1 * (this.w[S.SIT] + this.w[S.DRINK])) * (dragon ? 0.6 : 1);
      pose.e(B.TAIL1, -lift, this.tailA * 0.5, 0);
      pose.e(B.TAIL2, -lift * 0.5, this.tailA * 0.8 + Math.sin(t * 1.4 + 1) * 0.05, 0);
      pose.e(B.TAIL3, -lift * 0.3 + (dragon ? 0 : 0.15 * Math.sin(t * 1.1)), this.tailA * 1.0 + Math.sin(t * 1.9 + 2) * (dragon ? 0.04 : 0.2), 0);
    }

    // Requisiten: Sichtbarkeit wird außerhalb gesetzt; Laterne pendelt
    if (this.cfg.offKind === 'lantern') {
      this.fk(pose, B.PROP_L, _v0, _q1);
      // Beschleunigung der Hand
      if (!this.lanInit) {
        this.prevHand.copy(_v0);
        this.prevHandV.set(0, 0, 0);
        this.lanInit = true;
      } else if (dt > 0) {
        _v2.subVectors(_v0, this.prevHand).divideScalar(dt);
        _v3.subVectors(_v2, this.prevHandV).divideScalar(dt);
        this.prevHandV.copy(_v2);
        this.prevHand.copy(_v0);
        const ax = clamp(_v3.x, -30, 30), az = clamp(_v3.z, -30, 30) + (this.speed - this.lastSpeed) / dt;
        const l = 0.12 * Math.pow(s, 0.5);
        const g = 9.81;
        this.lanVX += (-(g / l) * Math.sin(this.lanX) - az / l - 2.5 * this.lanVX) * dt;
        this.lanX += this.lanVX * dt;
        this.lanVZ += (-(g / l) * Math.sin(this.lanZ) + ax / l - 2.5 * this.lanVZ) * dt;
        this.lanZ += this.lanVZ * dt;
        this.lanX = clamp(this.lanX, -0.8, 0.8);
        this.lanZ = clamp(this.lanZ, -0.8, 0.8);
      }
      _eu.set(this.lanX, 0, this.lanZ, 'XYZ');
      _q0.setFromEuler(_eu);
      _q2.copy(_q1).invert().multiply(_q0);
      pose.setQ(B.LANTERN, _q2);
    }
    if (this.cfg.offKind === 'torch') {
      // Fackel bleibt senkrecht (leicht nach vorn-außen geneigt), die Flamme tanzt ein wenig
      this.fk(pose, B.PROP_L, _v0, _q1);
      _eu.set(0.1 + Math.sin(t * 1.7 + this.seed) * 0.025, 0, -0.1 + Math.sin(t * 1.1 + 2) * 0.02, 'XYZ');
      _q0.setFromEuler(_eu);
      _q2.copy(_q1).invert().multiply(_q0);
      pose.setQ(B.LANTERN, _q2);
    }
    this.lastSpeed = this.speed;
    // Angelschnur hängt senkrecht
    if (this.cfg.rodTip) {
      this.fk(pose, B.PROP_R, _v0, _q1);
      _q2.copy(_q1).invert();
      pose.setQ(B.LINE, _q2);
    }
  }
  private lastSpeed = 0;
  private lanInit = false;

  private faceSecondary(dt: number, lookAt: THREE.Vector3 | null, eyes: number, awake: number): void {
    const pose = this.pose;
    const t = this.time;
    const rt = this.realTime;
    const fc = this.cfg.face;
    const fs = this.face.update(dt);
    const speaking = this.speech.active(rt);
    this.speech.sample(rt, this.vis);
    const vis = this.vis;

    // Haltung aus der Stimmung + Kopfgesten (nicht im Liegen/Schlaf, gedämpft im Kampf)
    const postW = awake * (1 - this.w[S.DOWN]) * (this.combat ? 0.3 : 1) * (this.act ? 0.35 : 1);
    if (postW > 0.01) {
      const ho = this.headOff;
      let hp = 0, hy = 0, hr = 0, hs = 0;
      // zwei feste Durchläufe statt eines Hilfsarrays (keine Allokation pro Bild)
      for (let gi = 0; gi < 2; gi++) {
        const g = gi === 0 ? this.headGest : this.gest;
        if (!g) continue;
        const u = Math.min(1, g.t / g.dur);
        gestureHead(g.kind, u, gestureEnvelope(g.kind, u), ho);
        hp += ho.pitch;
        hy += ho.yaw;
        hr += ho.roll;
        hs += ho.sho;
      }
      // Beim Sprechen kleine Betonungen mit dem Kopf
      const beat = speaking ? vis.open * 0.025 : 0;
      const p = postW;
      if (Math.abs(fs.spinePitch) > 1e-4) this.mulLocal(B.SPINE, fs.spinePitch * p, 0, 0);
      if (Math.abs(fs.chestPitch) > 1e-4) this.mulLocal(B.CHEST, fs.chestPitch * p, 0, 0);
      const pitch = (fs.headPitch + hp + beat) * p;
      const yaw = (fs.headYaw + hy) * p;
      const roll = (fs.headRoll + hr) * p;
      if (Math.abs(pitch) + Math.abs(yaw) + Math.abs(roll) > 1e-4) {
        this.mulLocal(B.NECK, pitch * 0.4, yaw * 0.4, roll * 0.35);
        this.mulLocal(B.HEAD, pitch * 0.6, yaw * 0.6, roll * 0.65);
      }
      const sho = (fs.shoulders + hs) * p;
      if (Math.abs(sho) > 1e-4) {
        this.mulLocal(B.L_SHO, 0, 0, sho);
        this.mulLocal(B.R_SHO, 0, 0, -sho);
      }
    }

    // Blinzeln (auch nach großen Blicksprüngen)
    this.blinkT -= dt;
    if (this.blinkT <= 0) {
      this.blink = 0.16;
      const rnd = Math.sin(t * 91.7 + this.seed * 33.1) * 43758.5453;
      const r = rnd - Math.floor(rnd);
      // gelegentlich ein Doppelblinzeln
      this.blinkT = r < 0.12 ? 0.32 : 2 + r * 4;
    }
    let blink = 0;
    if (this.blink > 0) {
      this.blink -= dt;
      blink = Math.sin(clamp(this.blink / 0.16, 0, 1) * PI);
    }
    const closed = Math.max(blink, eyes);

    // Augen: Blickkontakt zum Ziel, Sakkaden, Wegschauen beim Nachdenken (nur mit Gesichtsdetails)
    let gazePitch = 0;
    if (fc && this.faceDetail) {
      this.sacTimer -= dt;
      if (this.sacTimer <= 0) {
        this.sacTimer = 0.35 + this.random() * 1.4;
        this.sacX = (this.random() - 0.5) * 0.07;
        this.sacY = (this.random() - 0.5) * 0.05;
      }
      // Wegschauen: nachdenklich (nach oben zur Seite) oder kurz beim Sprechen
      this.avertTimer -= dt;
      if (this.avertTimer <= 0) {
        const thinkW = this.face.weights[5];
        const want = thinkW > 0.4 ? this.random() < 0.7 : speaking ? this.random() < 0.3 : this.random() < 0.08;
        if (want && this.avert < 0.5) {
          this.avert = 0.9 + this.random() * (thinkW > 0.4 ? 1.6 : 0.6);
          const sd = this.random() < 0.5 ? -1 : 1;
          this.avertX = sd * (0.22 + this.random() * 0.15);
          this.avertY = thinkW > 0.4 ? -0.22 : (this.random() - 0.3) * 0.25;
        }
        this.avertTimer = 1.5 + this.random() * 3;
      }
      this.avert = Math.max(0, this.avert - dt);
      const av = this.avert > 0 ? 1 : 0;
      this.fk(pose, B.HEAD, _v1, _q1);
      _q2.copy(_q1).invert();
      let jumped = false;
      for (let i = 0; i < 2; i++) {
        const eb = i === 0 ? B.EYE_L : B.EYE_R;
        const dir0 = i === 0 ? fc.eyeDirL : fc.eyeDirR;
        const yaw0 = Math.atan2(dir0.x, dir0.z);
        const pitch0 = Math.atan2(-dir0.y, Math.hypot(dir0.x, dir0.z));
        let ty = 0, tp = 0;
        if (lookAt && awake > 0.5) {
          _v2.copy(this.restLocal[eb]).applyQuaternion(_q1).add(_v1); // Augenmitte (Figurenraum)
          _v3.copy(lookAt).applyMatrix4(this.rootInv).sub(_v2).applyQuaternion(_q2); // Kopfraum
          ty = Math.atan2(_v3.x, Math.max(0.05, _v3.z)) - yaw0;
          tp = Math.atan2(-_v3.y, Math.hypot(_v3.x, _v3.z)) - pitch0;
        } else {
          ty = this.lookYaw * 0.35;
        }
        ty = clamp(ty + this.sacX + this.avertX * av, -0.5, 0.5);
        tp = clamp(tp + this.sacY + this.avertY * av, -0.32, 0.38);
        const prev = this.eyeYaw[i];
        this.eyeYaw[i] = damp(this.eyeYaw[i], ty, 24, dt);
        this.eyePitch[i] = damp(this.eyePitch[i], tp, 24, dt);
        if (Math.abs(ty - prev) > 0.3) jumped = true;
        pose.e(eb, this.eyePitch[i], this.eyeYaw[i], 0, 'YXZ');
      }
      if (jumped && this.blink <= 0 && this.blinkT > 0.4) this.blinkT = 0.05;
      gazePitch = (this.eyePitch[0] + this.eyePitch[1]) * 0.5;
    }

    // Lider: Ausdruck + Blick nach unten, Blinzeln schließt vollständig
    const lidBase = fc ? clamp(fs.lid + Math.max(0, gazePitch) * 0.35 - Math.max(0, -gazePitch) * 0.15, -0.22, 0.6) : 0;
    pose.e(B.LIDS, lidBase + (LID_CLOSE - lidBase) * closed, 0, 0);

    // Kiefer: Lippenbewegung (sprechen bis …) bzw. freies Plappern im Gesprächszustand ohne Steuerung
    let jt = 0;
    if (speaking) jt = vis.open;
    else if (!this.conversation) {
      const talkW = this.w[S.TALK];
      jt = talkW > 0.01 ? (0.5 + 0.5 * Math.sin(t * 13 + Math.sin(t * 3.1) * 2)) * (Math.sin(t * 1.7) > -0.4 ? 1 : 0.2) * talkW : 0;
    }
    this.jaw = damp(this.jaw, jt, 18, dt);
    const exprJaw = fc ? fs.jaw * 0.17 : 0;
    pose.e(B.JAW, this.jaw * (fc ? 0.14 : 0.12) + exprJaw + (this.actJaw + this.jawOpen) * 0.32, 0, 0);

    // Brauen und Mundwinkel (nur mit Gesichtsdetails; ohne bleiben die letzten Werte stehen)
    if (fc && this.faceDetail) {
      const mm = 0.001 * fc.k;
      const fo = this.faceOff;
      const emph = speaking ? vis.open * 0.5 : 0;
      for (let i = 0; i < 2; i++) {
        const sd = i === 0 ? 1 : -1; // links = +X
        // Brauen
        const by = (fs.browY + (sd > 0 ? fs.browAsym : 0) + emph) * mm;
        const bz = by > 0 ? -by * 0.35 : -by * 0.2;
        fo[i * 3] = -sd * fs.browIn * 0.8 * mm;
        fo[i * 3 + 1] = by;
        fo[i * 3 + 2] = bz;
        const tilt = fs.browTilt * 0.13 + (sd > 0 ? fs.browAsym * 0.03 : 0);
        pose.e(i === 0 ? B.BROW_L : B.BROW_R, 0, 0, -sd * tilt);
        // Mundwinkel
        const up = fs.mouthUp + (sd > 0 ? fs.mouthAsym : 0);
        const wide = fs.mouthWide + vis.wide * 1.1 - vis.round * 2.2;
        const j = 2 + i;
        fo[j * 3] = sd * wide * mm;
        fo[j * 3 + 1] = (up - this.jaw * 1.2 - fs.jaw * 1.5) * mm;
        fo[j * 3 + 2] = (-Math.max(0, up) * 0.35 + vis.round * 1.1) * mm;
      }
      if (!fc.hasBrows) fo.fill(0, 0, 6);
      if (!fc.hasLips) fo.fill(0, 6, 12);
    }
  }

  get weights(): Float32Array {
    return this.w;
  }
}
