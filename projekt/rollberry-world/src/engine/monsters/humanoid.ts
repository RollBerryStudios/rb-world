import * as THREE from 'three';
import type { MonsterModelKind } from '../../data/types';
import { Animator, type FaceConfig } from '../character/animator';
import type { AnimAction } from '../character/combatAnim';
import { B, BONE_COUNT, BONE_NAMES, PARENT } from '../character/rig';
import type { BodySpec } from '../character/proportions';
import { SCULPT_MS } from './sculpt';
import { acquireGeometry, hasGeometry, releaseGeometry } from './rig';
import { FreezeState, gateSkeleton, installFreeze } from '../character/freeze';
import { attachShadowProxy } from '../character/shadowProxy';
import { SwingSim, type SwingRig } from '../character/swing';
import type { CreatureAction, CreatureModel, CreatureStats, CreatureStatus, CreatureUpdateInput } from './types';
import type { DetailTier } from './detail';

/**
 * Humanoide Kreaturen (Goblins, Skelette) auf Basis des Figurenskeletts und -animators:
 * eigene Geometrie und Materialien, aber dieselbe Fortbewegung, Kampfhaltung und Kampfanimationen wie Spielfigur/NPCs.
 */

/** Aufbau-Ergebnis (Informationen liegen in geo.userData.humanoid, damit sie mit der Geometrie geteilt werden) */
export interface HumanoidInfo {
  /** Mund relativ zum Kopfknochen (Ruhelage) */
  mouth: THREE.Vector3;
  /** Kopfmitte relativ zum Kopfknochen */
  headCenter: THREE.Vector3;
  /** Bogen: Sehnenabstand */
  bowString?: number;
  /** Mündung der Haupthandwaffe relativ zum Griff */
  muzzle?: THREE.Vector3;
  /** halber Durchmesser der Haupthandwaffe an der Griffstelle */
  mainGrip?: number;
  /** bewegliche Teile (Umhang), beim Aufbau der Geometrie angemeldet */
  swing?: SwingRig;
}

export interface HumanoidBuild extends HumanoidInfo {
  /** Geometrie (gruppiert in ≤ 4 Materialgruppen) */
  geo: THREE.BufferGeometry;
}

export interface HumanoidSetup {
  kind: MonsterModelKind;
  /** Körpermaße (aus computeBody, ggf. angepasst) */
  bs: BodySpec;
  mainKind: string | null;
  offKind: string | null;
  hasCloak: boolean;
  /** Pfeil in der linken Hand (Schützen) ist Teil der Geometrie (Knochen PROP_L) */
  arrowInGeometry: boolean;
  armAbd: number;
  hunch: number;
  /** Gesicht mit beweglichen Augen, Brauen und Mundwinkeln (wie bei den Figuren) */
  face?: FaceConfig;
  /** Geometrieschlüssel (gleiche Art + Variante = geteilte Geometrie; je Detailstufe `<key>:<stufe>`) */
  key: string;
  /** Aufbau je Detailstufe (0 Fern, 1 Mittel, 2 Fein); Mund/Kopfmitte/Sehne/Mündung sind in allen Stufen gleich */
  build: (tier: DetailTier) => HumanoidBuild;
  /** aufwendige Teile einer Stufe in Scheiben von `ms` vorbereiten; true = Aufbau kann folgen */
  prep?: (tier: DetailTier, ms: number) => boolean;
  materials: () => { list: THREE.Material[]; rim: { value: THREE.Color }[] };
  /** Zuordnung der Kreaturaktionen auf Figurenaktionen */
  actions: Partial<Record<CreatureAction, AnimAction>>;
  tint?: THREE.Color;
}

export class HumanoidCreature implements CreatureModel {
  readonly root = new THREE.Group();
  readonly kind: MonsterModelKind;
  readonly dims: { height: number; radius: number; eyeHeight: number };
  stats: CreatureStats;
  private setup: HumanoidSetup;
  private mesh: THREE.SkinnedMesh;
  private bones: THREE.Bone[] = [];
  private anim: Animator;
  /** Umhang in Bewegung (null: keiner) */
  private readonly swing: SwingSim | null;
  private mats: { list: THREE.Material[]; rim: { value: THREE.Color }[] };
  private sharedMats!: { list: THREE.Material[]; rim: { value: THREE.Color }[] };
  private ownMats: { list: THREE.Material[]; rim: { value: THREE.Color }[] } | null = null;
  private setupRef!: HumanoidSetup;
  private tintLevel = 0;
  private highlighted = false;
  private info: HumanoidInfo;
  private dead = false;
  /** Einfrieren ruhender Posen (siehe character/freeze.ts) */
  readonly freeze = new FreezeState();
  private shadowOn = true;
  /** Schatten-Stellvertreter (ein Drawcall statt einem je Materialgruppe, siehe character/shadowProxy.ts) */
  private shadowMesh: THREE.SkinnedMesh | null = null;
  private tier: DetailTier = 1;
  private geoKey: string;

  constructor(setup: HumanoidSetup) {
    this.setup = setup;
    this.kind = setup.kind;
    this.root.name = 'creature';
    // Rückverweis (Testbühnen/Diagnose: Detailstufe nach Abstand setzen, ohne Zugriff auf das Kreaturensystem)
    this.root.userData.creatureModel = this;
    installFreeze(this.root, this.freeze);
    const bs = setup.bs;
    const t0 = performance.now();
    this.geoKey = `${setup.key}:${this.tier}`;
    const { geo } = acquireGeometry(this.geoKey, () => this.buildGeo(this.tier));
    this.info = geo.userData.humanoid as HumanoidInfo;
    // gemeinsame Materialien je Art und gestufter Tönung (Materialwechsel kosten je Zeichenaufruf CPU-Zeit);
    // nur die hervorgehobene Kreatur bekommt einen eigenen Satz (setHighlight)
    this.setupRef = setup;
    this.tintLevel = setup.tint ? Math.max(-1, Math.min(1, Math.round((setup.tint.r - 1) / 0.04))) : 0;
    this.sharedMats = sharedHumanoidMaterials(setup, this.tintLevel);
    this.mats = this.sharedMats;
    // Skelett (gleiche Hierarchie wie die Figuren)
    const bones: THREE.Bone[] = [];
    for (let i = 0; i < BONE_COUNT; i++) {
      const b = new THREE.Bone();
      b.name = BONE_NAMES[i];
      const p = PARENT[i];
      if (p < 0) b.position.copy(bs.bones[i]);
      else b.position.copy(bs.bones[i]).sub(bs.bones[p]);
      bones.push(b);
    }
    for (let i = 1; i < BONE_COUNT; i++) bones[PARENT[i]].add(bones[i]);
    const inverses = bs.bones.map((p) => new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
    const rig = this.info.swing;
    this.swing = rig?.count && rig.body ? new SwingSim(rig, bs, rig.body, bones) : null;
    const loose = this.swing?.bones ?? [];
    const skeleton = new THREE.Skeleton([...bones, ...loose], [...inverses, ...(this.swing?.inverses ?? [])]);
    const mesh = new THREE.SkinnedMesh(geo, this.mats.list);
    mesh.name = 'creature-mesh';
    mesh.add(bones[0], ...loose);
    mesh.bind(skeleton, new THREE.Matrix4());
    gateSkeleton(skeleton, this.freeze);
    mesh.castShadow = mesh.receiveShadow = true;
    if (geo.boundingSphere) mesh.boundingSphere = geo.boundingSphere.clone();
    if (geo.boundingBox) mesh.boundingBox = geo.boundingBox.clone();
    this.root.add(mesh);
    this.mesh = mesh;
    this.bones = bones;
    this.anim = new Animator(
      {
        bs,
        armAbd: setup.armAbd,
        mainKind: setup.mainKind,
        offKind: setup.offKind,
        hasCloak: setup.hasCloak,
        hasTail: false,
        rodTip: null,
        mouth: this.info.mouth,
        bowString: this.info.bowString,
        mainGrip: this.info.mainGrip,
        hunch: setup.hunch,
        face: setup.face,
      },
      bones,
    );
    this.dims = { height: bs.H, radius: Math.max(0.28, bs.dims.radius * 0.95), eyeHeight: bs.dims.eyeHeight };
    this.stats = { triangles: geo.index ? geo.index.count / 3 : 0, groups: geo.groups.length, buildMs: performance.now() - t0 };
    this.update(0, { speed: 0, running: false, combat: false });
  }

  private buildGeo(tier: DetailTier): THREE.BufferGeometry {
    const b = this.setup.build(tier);
    const info: HumanoidInfo = { mouth: b.mouth, headCenter: b.headCenter, bowString: b.bowString, muzzle: b.muzzle, mainGrip: b.mainGrip, swing: this.setup.bs.swing };
    b.geo.userData.humanoid = info;
    return b.geo;
  }

  get detailTier(): DetailTier {
    return this.tier;
  }

  /**
   * Detailstufe wechseln: geteilte Geometrie der Stufe holen (einmal je Art gebaut), alte freigeben. Fehlt sie noch,
   * entsteht sie über mehrere Aufrufe verteilt; so lange bleibt die bisherige Stufe stehen (`now` = sofort bauen).
   */
  setDetailTier(tier: DetailTier, now = false): void {
    if (tier === this.tier) return;
    const key = `${this.setup.key}:${tier}`;
    if (!now && this.setup.prep && !hasGeometry(key) && !this.setup.prep(tier, SCULPT_MS)) return;
    const t0 = performance.now();
    const { geo } = acquireGeometry(key, () => this.buildGeo(tier));
    this.mesh.geometry = geo;
    if (this.shadowMesh) this.shadowMesh.geometry = geo;
    releaseGeometry(this.geoKey);
    this.geoKey = key;
    this.tier = tier;
    this.stats = { triangles: geo.index ? geo.index.count / 3 : 0, groups: geo.groups.length, buildMs: performance.now() - t0 };
  }

  update(dt: number, input: CreatureUpdateInput): void {
    const a = this.anim;
    a.combat = input.combat;
    a.update(dt, { speed: input.speed, running: input.running, airborne: false, activity: 'idle', lookAt: input.lookAt ?? null }, this.root);
    this.swing?.update(dt, this.root, input.speed, this.tier > 0, a.floorY);
    const p = a.props;
    const bones = this.bones;
    bones[B.PROP_R].scale.setScalar(p.main ? 1 : 1e-4);
    if (this.setup.arrowInGeometry) bones[B.PROP_L].scale.setScalar(p.tempL === 'arrow' ? 1 : 1e-4);
    else bones[B.PROP_L].scale.setScalar(p.off ? 1 : 1e-4);
    if (a.cfg.bowString) bones[B.LINE].scale.set(1, 1, p.draw);
    this.freeze.dirty = true;
  }

  /** Detailstufe Schatten (ferne Kreaturen werfen keinen) */
  setShadow(on: boolean): void {
    if (on === this.shadowOn) return;
    this.shadowOn = on;
    if (this.shadowMesh) this.shadowMesh.castShadow = on;
    else this.mesh.castShadow = on;
  }

  /** Schatten über einen Stellvertreter werfen (ein Drawcall statt einem je Materialgruppe; siehe shadowProxy.ts) */
  useShadowProxy(): void {
    if (!this.shadowMesh) this.shadowMesh = attachShadowProxy(this.mesh, this.shadowOn);
  }

  /** Detailstufe Gesicht (ferne Kreaturen: Augen/Brauen ruhen) */
  set faceDetail(on: boolean) {
    this.anim.faceDetail = on;
  }
  play(action: CreatureAction, opts?: { onImpact?: () => void }): number {
    if (this.dead) {
      opts?.onImpact?.();
      return 0;
    }
    const mapped = this.setup.actions[action] ?? (action === 'web' ? 'roar' : 'attack_melee');
    if (mapped === 'death') this.dead = true;
    return this.anim.play(mapped, opts?.onImpact);
  }

  setDead(dead: boolean): void {
    this.anim.stopAction();
    this.dead = dead;
    this.anim.setDown(dead);
  }

  setStatus(status: CreatureStatus): void {
    this.anim.status = status;
  }

  setHighlight(on: boolean): void {
    if (on === this.highlighted) return;
    this.highlighted = on;
    if (on && !this.ownMats) {
      this.ownMats = makeHumanoidMaterials(this.setupRef, this.tintLevel);
      for (const u of this.ownMats.rim) u.value.setRGB(0.28, 0.1, 0.05);
    }
    this.mats = on ? this.ownMats! : this.sharedMats;
    this.mesh.material = this.mats.list;
  }

  getHeadWorldPos(out: THREE.Vector3): THREE.Vector3 {
    const hb = this.bones[B.HEAD];
    hb.updateWorldMatrix(true, false);
    return out.copy(this.info.headCenter).applyMatrix4(hb.matrixWorld);
  }

  getMuzzleWorldPos(out: THREE.Vector3): THREE.Vector3 {
    const pb = this.bones[B.PROP_R];
    pb.updateWorldMatrix(true, false);
    if (this.info.muzzle && this.anim.props.main) return out.copy(this.info.muzzle).applyMatrix4(pb.matrixWorld);
    return out.setFromMatrixPosition(pb.matrixWorld);
  }

  dispose(): void {
    this.anim.stopAction();
    this.root.remove(this.mesh);
    if (this.shadowMesh) this.root.remove(this.shadowMesh);
    this.mesh.skeleton.dispose();
    if (this.ownMats) for (const m of this.ownMats.list) m.dispose();
    this.ownMats = null;
    releaseGeometry(this.geoKey);
    if (this.root.parent) this.root.parent.remove(this.root);
  }
}

type HumanoidMats = { list: THREE.Material[]; rim: { value: THREE.Color }[] };

/** Satz einer Art mit gestufter Tönung (0,96 / 1 / 1,04) */
function makeHumanoidMaterials(setup: HumanoidSetup, level: number): HumanoidMats {
  const m = setup.materials();
  if (setup.tint) {
    const f = 1 + 0.04 * level;
    for (const x of m.list) if (x instanceof THREE.MeshStandardMaterial) x.color.multiplyScalar(f);
  }
  return m;
}

const sharedHumanoid = new Map<string, HumanoidMats>();

function sharedHumanoidMaterials(setup: HumanoidSetup, level: number): HumanoidMats {
  // je Gattung (goblin:…, skeleton:…): alle Spielarten nutzen dieselbe Materialfabrik
  const key = `${setup.key.split(':')[0]}|${level}`;
  let m = sharedHumanoid.get(key);
  if (!m) sharedHumanoid.set(key, (m = makeHumanoidMaterials(setup, level)));
  return m;
}
