import * as THREE from 'three';
import type { MonsterModelKind } from '../../data/types';
import type { DetailTier } from './detail';
import { ProcCreature, bell, damp, smooth01, type ActionTiming } from './procBase';
import { buildQuadGeometry, quadParts } from './quadruped_body';
import { CHEST, EAR_L, EAR_R, EYES, HEAD, JAW, LEGS, LEG_IDS, NECK, PELVIS, ROOT, SPINE, T1, T2, T3, buildQuadRig, quadSpec, type LegId, type QuadKind, type QuadSpec } from './quadruped_spec';
import { sculptStep } from './sculpt';
import type { CreatureAction, CreatureUpdateInput } from './types';

/**
 * Vierbeiner: Wolf, Schreckenswolf, Worg (Hundeartige) und Riesenratte.
 * Eigenes Skelett (28 Knochen, quadruped_spec.ts), geformter Körper (quadruped_body.ts), Gangarten Schritt ↔ Galopp
 * mit IK-Füßen, Kampfhaltung, Biss/Ansprung/Treffer/Ausweichen/Tod/Heulen sowie Liege- und Zustandsposen.
 */

/** Nur Geometrie bauen (Tests, Budgetprüfung): Dreiecke und Materialgruppen je Stufe */
export function quadrupedGeometry(kind: QuadKind, tier: DetailTier): THREE.BufferGeometry {
  const S = quadSpec(kind);
  return buildQuadGeometry(S, buildQuadRig(S), tier, `quad:${kind}:${tier}`);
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

  constructor(kind: QuadKind, seed: number) {
    super(seed);
    this.kind = kind;
    const S = quadSpec(kind);
    this.S = S;
    const rig = buildQuadRig(S);
    const tint = new THREE.Color(1, 1, 1).multiplyScalar(0.94 + 0.12 * ((seed * 7.31) % 1));
    this.init('quad:' + kind, rig, (tier) => buildQuadGeometry(S, rig, tier, `quad:${kind}:${tier}`), 'fur', tint, (tier, ms) => sculptStep(`quad:${kind}:${tier}`, () => quadParts(S, tier), ms));
    const H = S.H;
    this.dims = { height: S.top * H, radius: Math.max(0.25, (S.rodent ? 0.45 : 0.55) * H * (S.rodent ? 1.2 : 1)), eyeHeight: S.bones.eyes[1] * H };
    this.sideSign = seed % 1 < 0.5 ? 1 : -1;
    for (let i = 0; i < rig.n; i++) {
      const p = rig.parent[i];
      this.restDirs.push(p >= 0 ? rig.rest[i].clone().sub(rig.rest[p]).normalize() : new THREE.Vector3(0, 1, 0));
    }
    const hb = S.bones.head;
    this.headOff.set(0, (S.bones.eyes[1] - hb[1]) * H, (S.bones.eyes[2] - hb[2]) * 0.5 * H);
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
    const lowerLie = P.lie * S.lieDrop * H;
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
      const half = S.half * H * 0.95;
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
