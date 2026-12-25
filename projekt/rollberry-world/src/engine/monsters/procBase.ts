import * as THREE from 'three';
import type { MonsterModelKind } from '../../data/types';
import { FreezeState, gateSkeleton, installFreeze } from '../character/freeze';
import { attachShadowProxy } from '../character/shadowProxy';
import { acquireGeometry, hasGeometry, makeSkinnedMesh, releaseGeometry, type CreatureRig } from './rig';
import { createCreatureMaterials, type CreatureMaterials, type MaterialSet } from './materials';
import type { CreatureAction, CreatureModel, CreatureStats, CreatureStatus, CreatureUpdateInput } from './types';
import type { DetailTier } from './detail';

/**
 * Gemeinsame Grundlage der prozeduralen Tierkreaturen (Vierbeiner, Spinnen):
 * Skelett + SkinnedMesh (eine Geometrie je Art, geteilt), Einmalanimationen mit Trefferzeitpunkt,
 * weich überblendete Zustandsparameter, Blickrichtung, Hervorhebung, Aufräumen.
 */

export interface ActionTiming {
  dur: number;
  impact: number;
}

export interface RunningAction {
  kind: CreatureAction;
  t: number;
  dur: number;
  impact: number;
  fired: boolean;
  onImpact?: () => void;
}

const _v = new THREE.Vector3();
const _m = new THREE.Matrix4();

export function damp(cur: number, target: number, rate: number, dt: number): number {
  return target + (cur - target) * Math.exp(-rate * dt);
}
export function smooth01(t: number): number {
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
}
/** Glockenkurve: 0 → 1 (bei peak) → 0 innerhalb [a, b] */
export function bell(u: number, a: number, peak: number, b: number): number {
  if (u <= a || u >= b) return 0;
  return u < peak ? smooth01((u - a) / (peak - a)) : 1 - smooth01((u - peak) / (b - peak));
}

/** Rechenzeit je Bild fürs Vorformen einer Detailstufe (ms) */
const SCULPT_MS = 5;

export abstract class ProcCreature implements CreatureModel {
  readonly root = new THREE.Group();
  abstract readonly kind: MonsterModelKind;
  dims = { height: 1, radius: 0.5, eyeHeight: 0.8 };
  stats: CreatureStats = { triangles: 0, groups: 0, buildMs: 0 };

  protected rig!: CreatureRig;
  protected mesh!: THREE.SkinnedMesh;
  protected mats!: CreatureMaterials;
  /** gemeinsamer Satz (Art des Materials + gestufte Tönung) bzw. eigener, solange hervorgehoben */
  private sharedMats!: CreatureMaterials;
  private ownMats: CreatureMaterials | null = null;
  private matSet: MaterialSet = 'fur';
  private matTint = new THREE.Color(1, 1, 1);
  private geoKey = '';
  /** Grundschlüssel der geteilten Geometrie (je Stufe `<key>:<stufe>`) und Aufbau je Stufe */
  private geoBase = '';
  private buildTier: ((tier: DetailTier) => THREE.BufferGeometry) | null = null;
  /** Vorformen einer Stufe über mehrere Bilder (sculpt.ts); true = fertig */
  private prepTier: ((tier: DetailTier, budgetMs: number) => boolean) | null = null;
  private tier: DetailTier = 1;
  protected seed: number;
  /** Animationszeit (steht bei Lähmung still) */
  protected time = 0;
  protected realTime = 0;
  protected speed = 0;
  protected runB = 0;
  protected combatW = 0;
  protected act: RunningAction | null = null;
  protected dead = false;
  protected status: CreatureStatus = 'none';
  protected lookYaw = 0;
  protected lookPitch = 0;
  private highlight = false;
  /** Einfrieren ruhender Posen (siehe character/freeze.ts) */
  readonly freeze = new FreezeState();
  private shadowOn = true;
  /** Schatten-Stellvertreter (ein Drawcall statt vier, siehe character/shadowProxy.ts) */
  private shadowMesh: THREE.SkinnedMesh | null = null;

  constructor(seed: number) {
    this.seed = seed;
    this.time = seed * 37.1;
    this.root.name = 'creature';
    // Rückverweis (Testbühnen/Diagnose: Detailstufe nach Abstand setzen, ohne Zugriff auf das Kreaturensystem)
    this.root.userData.creatureModel = this;
    installFreeze(this.root, this.freeze);
  }

  /** Aufbau (von der Unterklasse im Konstruktor aufgerufen); Start in der mittleren Stufe */
  protected init(key: string, rig: CreatureRig, build: (tier: DetailTier) => THREE.BufferGeometry, set: MaterialSet, tint: THREE.Color, prep?: (tier: DetailTier, budgetMs: number) => boolean): void {
    this.rig = rig;
    this.prepTier = prep ?? null;
    this.geoBase = key;
    this.buildTier = build;
    this.geoKey = `${key}:${this.tier}`;
    const t0 = performance.now();
    const tier = this.tier;
    const { geo } = acquireGeometry(this.geoKey, () => build(tier));
    // Materialien teilen sich alle Kreaturen gleicher Art und Tönungsstufe (Materialwechsel kosten je Zeichenaufruf
    // CPU-Zeit, siehe character/CharacterModel.ts); die Helligkeitsstreuung (±6 %) wird dafür auf drei Stufen gerundet
    this.matSet = set;
    this.matTint.copy(quantizeTint(tint));
    this.sharedMats = sharedCreatureMaterials(set, this.matTint);
    this.mats = this.sharedMats;
    this.mesh = makeSkinnedMesh(geo, rig, this.mats.list, true);
    this.mesh.name = 'creature-mesh';
    gateSkeleton(this.mesh.skeleton, this.freeze);
    this.root.add(this.mesh);
    this.stats = { triangles: geo.index ? geo.index.count / 3 : 0, groups: geo.groups.length, buildMs: performance.now() - t0 };
  }

  get detailTier(): DetailTier {
    return this.tier;
  }

  /**
   * Detailstufe wechseln: geteilte Geometrie der Stufe holen (einmal je Art gebaut), alte freigeben. Muss der Körper
   * erst geformt werden, geschieht das in Häppchen über die Aufrufe der nächsten Bilder; bis dahin bleibt die bisherige
   * Stufe stehen. `now` = sofort fertig bauen (Testbühnen).
   */
  setDetailTier(tier: DetailTier, now = false): void {
    if (tier === this.tier || !this.buildTier) return;
    const build = this.buildTier;
    const key = `${this.geoBase}:${tier}`;
    if (!now && this.prepTier && !hasGeometry(key) && !this.prepTier(tier, SCULPT_MS)) return;
    const t0 = performance.now();
    const { geo } = acquireGeometry(key, () => build(tier));
    this.mesh.geometry = geo;
    if (this.shadowMesh) this.shadowMesh.geometry = geo;
    releaseGeometry(this.geoKey);
    this.geoKey = key;
    this.tier = tier;
    this.stats = { triangles: geo.index ? geo.index.count / 3 : 0, groups: geo.groups.length, buildMs: performance.now() - t0 };
  }

  // ───────────── abstrakt ─────────────
  protected abstract timing(action: CreatureAction): ActionTiming;
  /** Pose berechnen (rig.reset() ist bereits erfolgt) */
  protected abstract pose(dt: number, input: CreatureUpdateInput): void;
  protected abstract headBone(): { bone: number; offset: THREE.Vector3 };
  protected abstract muzzleBone(): { bone: number; offset: THREE.Vector3 };

  // ───────────── CreatureModel ─────────────

  update(dt: number, input: CreatureUpdateInput): void {
    dt = Math.min(Math.max(dt, 0), 0.1);
    const frozen = this.status === 'paralyzed' && !this.dead;
    this.realTime += dt;
    if (!frozen) this.time += dt;
    const sp = this.dead || this.status === 'asleep' || this.status === 'prone' || this.status === 'restrained' || frozen ? 0 : input.speed;
    this.speed = damp(this.speed, sp, 8, dt);
    this.runB = damp(this.runB, input.running && sp > 1.2 ? 1 : 0, 5, dt);
    this.combatW = damp(this.combatW, input.combat ? 1 : 0, 4, dt);
    this.updateLook(dt, input.lookAt ?? null);
    // Einmalanimation
    const A = this.act;
    if (A) {
      A.t += frozen ? 0 : dt;
      if (!A.fired && A.t >= A.impact) {
        A.fired = true;
        this.callImpact(A);
      }
    }
    this.rig.reset();
    this.pose(frozen ? 0 : dt, input);
    if (A && A.t >= A.dur) {
      this.act = null;
      if (A.kind === 'death') {
        // Endpose der Todesanimation = Liegepose: Zustandsparameter direkt übernehmen
        this.dead = true;
        this.snapState();
      }
    }
    this.rig.apply();
    this.freeze.dirty = true;
  }

  /** Detailstufe Schatten (ferne Kreaturen werfen keinen) */
  setShadow(on: boolean): void {
    if (on === this.shadowOn) return;
    this.shadowOn = on;
    if (this.shadowMesh) this.shadowMesh.castShadow = on;
    else this.mesh.castShadow = on;
  }

  /** Schatten über einen Stellvertreter werfen (ein Drawcall statt vier; nur in der Spielwelt, siehe shadowProxy.ts) */
  useShadowProxy(): void {
    if (!this.shadowMesh) this.shadowMesh = attachShadowProxy(this.mesh, this.shadowOn);
  }
  private updateLook(dt: number, target: THREE.Vector3 | null): void {
    let yaw = 0, pitch = 0;
    if (target && !this.dead) {
      const hb = this.headBone();
      this.root.updateWorldMatrix(true, false);
      _m.copy(this.root.matrixWorld).invert();
      _v.copy(target).applyMatrix4(_m);
      const hy = this.rig.rest[hb.bone].y + hb.offset.y;
      const hz = this.rig.rest[hb.bone].z + hb.offset.z;
      _v.y -= hy;
      _v.z -= hz;
      yaw = Math.max(-0.9, Math.min(0.9, Math.atan2(_v.x, Math.max(0.05, _v.z))));
      pitch = Math.max(-0.5, Math.min(0.5, -Math.atan2(_v.y, Math.hypot(_v.x, _v.z))));
      if (_v.z < 0) yaw *= Math.max(0, 1 + _v.z);
    }
    this.lookYaw = damp(this.lookYaw, yaw, 5, dt);
    this.lookPitch = damp(this.lookPitch, pitch, 5, dt);
  }

  play(action: CreatureAction, opts?: { onImpact?: () => void }): number {
    this.flushImpact();
    if (this.dead) {
      // Tote Kreaturen spielen nichts mehr ab; Rückruf trotzdem auslösen
      if (opts?.onImpact) this.callImpact({ kind: action, t: 0, dur: 0, impact: 0, fired: true, onImpact: opts.onImpact });
      return 0;
    }
    const tm = this.timing(action);
    this.act = { kind: action, t: 0, dur: tm.dur, impact: tm.impact, fired: false, onImpact: opts?.onImpact };
    return tm.dur;
  }

  private flushImpact(): void {
    const a = this.act;
    if (a && !a.fired) {
      a.fired = true;
      this.callImpact(a);
    }
  }

  private callImpact(a: RunningAction): void {
    if (!a.onImpact) return;
    try {
      a.onImpact();
    } catch (e) {
      console.error('Kreatur: Fehler im onImpact-Rückruf', e);
    }
  }

  setDead(dead: boolean): void {
    this.flushImpact();
    this.act = null;
    this.dead = dead;
    this.snapState();
  }

  setStatus(status: CreatureStatus): void {
    this.status = status;
  }

  /** Zustandsparameter sofort auf ihr Ziel setzen (geladener Zustand) */
  protected abstract snapState(): void;

  setHighlight(on: boolean): void {
    if (on === this.highlight) return;
    this.highlight = on;
    // hervorgehoben: eigener Satz mit eigenem Randlicht; sonst wieder der gemeinsame
    if (on && !this.ownMats) {
      this.ownMats = createCreatureMaterials(this.matSet);
      this.ownMats.tint(this.matTint);
      for (const u of this.ownMats.rim) u.value.setRGB(0.28, 0.1, 0.05);
    }
    this.mats = on ? this.ownMats! : this.sharedMats;
    this.mesh.material = this.mats.list;
  }

  get highlighted(): boolean {
    return this.highlight;
  }

  getHeadWorldPos(out: THREE.Vector3): THREE.Vector3 {
    const h = this.headBone();
    return this.boneWorld(h.bone, h.offset, out);
  }

  getMuzzleWorldPos(out: THREE.Vector3): THREE.Vector3 {
    const m = this.muzzleBone();
    return this.boneWorld(m.bone, m.offset, out);
  }

  /** Punkt (Ruhelage relativ zum Knochen) in Weltkoordinaten */
  protected boneWorld(b: number, offset: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    const bone = this.rig.bones[b];
    bone.updateWorldMatrix(true, false);
    return out.copy(offset).applyMatrix4(bone.matrixWorld);
  }

  dispose(): void {
    this.flushImpact();
    this.act = null;
    this.root.remove(this.mesh);
    if (this.shadowMesh) this.root.remove(this.shadowMesh);
    this.mesh.skeleton.dispose();
    // gemeinsame Sätze bleiben für andere Kreaturen
    if (this.ownMats) for (const m of this.ownMats.list) m.dispose();
    this.ownMats = null;
    releaseGeometry(this.geoKey);
    if (this.root.parent) this.root.parent.remove(this.root);
  }
}

/** Tönung auf drei Helligkeitsstufen runden (0,96 / 1 / 1,04) – gemeinsame Materialsätze */
function quantizeTint(c: THREE.Color): THREE.Color {
  const l = Math.max(-1, Math.min(1, Math.round((c.r - 1) / 0.04)));
  return new THREE.Color(1, 1, 1).multiplyScalar(1 + 0.04 * l);
}

const sharedSets = new Map<string, CreatureMaterials>();

function sharedCreatureMaterials(set: MaterialSet, tint: THREE.Color): CreatureMaterials {
  const key = `${set}|${tint.r.toFixed(2)}`;
  let m = sharedSets.get(key);
  if (!m) {
    m = createCreatureMaterials(set);
    m.tint(tint);
    sharedSets.set(key, m);
  }
  return m;
}
