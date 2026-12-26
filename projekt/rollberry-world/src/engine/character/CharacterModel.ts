import * as THREE from 'three';
import type { Appearance, EquipmentMap } from '../../data/types';
import type { AnimInput, CharacterDims } from '../types';
import { computeBody, type BodySpec } from './proportions';
import { resolveOutfit } from './outfit';
import { MeshBuilder, SURF, rgb, skin1, v3 } from './meshBuilder';
import { buildHead, type HeadBuildResult } from './head';
import {
  buildAmulet, buildArms, buildCloak, buildFeet, buildGarmentExtras, buildHands, buildLegs, buildNeck, buildSkirt, buildTail, buildTorso,
  legEnvelope, makeCtx, sectionAt, tailPath,
} from './body';
import { buildMainItem, buildOffItem, buildTempProp, type TempPropKind } from './props';
import { shoulderStrap } from './body_detail';
import type { Outfit } from './outfit';
import { createOwnCharacterMaterials, sharedCharacterMaterials, type OwnCharacterMaterials } from './materials';

/** alle Materialien eines Satzes (Körper fein/vereinfacht, Requisiten fein/grob) */
function allSetMaterials(s: OwnCharacterMaterials): THREE.Material[] {
  return [...s.fine.list, ...s.simple.list, ...s.propFine.list, ...s.propCoarse.list];
}
import { Animator } from './animator';
import type { AnimAction, AnimStatus } from './combatAnim';
import type { Expression } from './face';
import type { GestureKind } from './gestures';
import { B, BONE_COUNT, BONE_NAMES, PARENT } from './rig';
import { FreezeState, gateSkeleton, installFreeze } from './freeze';
import { attachFadeDepth, FADE_ORDER, fadeDepthMaterial } from './fadeDepth';
import { attachShadowProxy } from './shadowProxy';
import { SwingSim } from './swing';
import { swingBody } from './swing_body';

export interface CharacterModelOptions {
  castShadow?: boolean;
  /**
   * Schatten über einen Stellvertreter auf der Ebene SHADOW_PROXY_LAYER werfen (ein Schatten-Drawcall statt einem je
   * Materialgruppe). Nur in Szenen, deren Schattenkamera diese Ebene sieht (Spielwelt; siehe shadowProxy.ts).
   */
  shadowProxy?: boolean;
  /**
   * Start-Detailstufe der Geometrie (Standard 1 = Mittel): 0 Fern, 1 Mittel, 2 Fein (nah, Gespräch,
   * Charaktererstellung). Umschalten später mit `setDetailTier`.
   */
  detail?: CharacterDetailTier;
}

/** Detailstufe der Figurengeometrie (siehe `MeshBuilder.detail`): 0 Fern, 1 Mittel, 2 Fein */
export type CharacterDetailTier = 0 | 1 | 2;

/** Kennzahlen einer gebauten Detailstufe (Tests, Messung, Testbühne) */
export interface CharacterTierStats {
  triangles: number;
  vertices: number;
  /** Materialgruppen (= Drawcalls des Modells ohne Schatten) */
  groups: number;
  /** Dreiecke je Bauteil (Diagnose) */
  breakdown: Record<string, number>;
  /** Aufbauzeit dieser Stufe (ms) */
  buildMs: number;
  /** Speicher der Geometrie (Attribute + Index, Bytes; auf der Grafikkarte etwa gleich viel) */
  bytes: number;
}

interface TierGeometry {
  geo: THREE.BufferGeometry;
  stats: CharacterTierStats;
}

/** Ergebnis eines Stufenaufbaus; Kopf- und Gegenstandsdaten zählen nur aus dem Skelett-Aufbau (Mittel) */
interface TierBuild extends TierGeometry {
  head: HeadBuildResult;
  rodTip: THREE.Vector3 | null;
  bowString: number | undefined;
  muzzle: THREE.Vector3 | null;
  flame: THREE.Vector3 | null;
  /** halber Durchmesser der Gegenstände an der Griffstelle */
  mainGrip: number;
  offGrip: number;
}

function geometryBytes(g: THREE.BufferGeometry): number {
  let n = g.index ? g.index.array.byteLength : 0;
  for (const k in g.attributes) n += (g.attributes[k] as THREE.BufferAttribute).array.byteLength;
  return n;
}

/** Kampf-Einmalanimationen der Spielfigur / NPCs (docs/SPEC_WELT.md) */
export type CharacterAction = Exclude<AnimAction, 'roar'>;
export type { AnimStatus };

const tempCache = new Map<string, { geo: THREE.BufferGeometry; rodTip?: THREE.Vector3; grip: number }>();

/** Geometrie einer temporären Requisite je Größe und Detailstufe (von allen Figuren geteilt) */
function tempGeometry(kind: TempPropKind, bs: BodySpec, detail: CharacterDetailTier): { geo: THREE.BufferGeometry; rodTip?: THREE.Vector3; grip: number } {
  const key = kind + ':' + bs.s.toFixed(2) + ':' + detail;
  let g = tempCache.get(key);
  if (!g) {
    const r = buildTempProp(kind, bs, detail);
    g = { geo: r.geo, rodTip: r.info.rodTip, grip: r.info.grip ?? 0 };
    tempCache.set(key, g);
  }
  return g;
}

let lineGeo: THREE.BufferGeometry | null = null;
function fishingLineGeometry(): THREE.BufferGeometry {
  if (!lineGeo) {
    const mb = new MeshBuilder();
    const sk = skin1(0);
    mb.sweep([v3(0, 0, 0), v3(0, -1.4, 0)], [[0.0016, 0.0016]], 3, { color: rgb('#d8d8d8'), skin: sk });
    mb.ellipsoid(v3(0, -0.9, 0), 0.016, 0.022, 0.016, 4, 6, { color: rgb('#c83a2a'), skin: sk });
    lineGeo = mb.build();
  }
  return lineGeo;
}

/**
 * Prozedurales Charaktermodell: ein SkinnedMesh pro Figur (≤ 4 Materialgruppen),
 * Skelett mit Becken/Wirbelsäule/Kopf, Armen, Beinen, Schwanz, Umhang und Requisitenknochen.
 */
export class CharacterModel {
  readonly root: THREE.Group;
  dims: CharacterDims;
  /** Sitzhöhe über dem Boden für sit/drink/read (Spiel: NavNode.y; < 0.2 → am Boden bzw. stehend lesen) */
  seatHeight = 0.45;
  /** Dauer des letzten Aufbaus in ms (alle dabei gebauten Stufen; je Stufe: `tierStats(t).buildMs`) */
  lastBuildMs = 0;
  /**
   * Einfrieren ruhender Posen: Matrizen und Knochentextur werden nur nach `update()` bzw. Bewegung der Wurzel neu
   * berechnet (siehe freeze.ts). Bilder, die das Animations-LOD überspringt, kosten so fast nichts.
   */
  readonly freeze = new FreezeState();

  private appearance: Appearance;
  private equipment: EquipmentMap;
  private opts: CharacterModelOptions;
  /**
   * Materialien: Alle Figuren teilen sich je Variante EINEN Satz (`sharedCharacterMaterials`) – ein Materialwechsel
   * kostet je Zeichenaufruf das Hochladen aller Uniforms (Messung Onboard-Grafik: ≈ 0,1 ms je Wechsel; zehn Gäste
   * in der Taverne mit je eigenem Satz ≈ 3 ms CPU je Bild). Nur die hervorgehobene Figur (Randlicht) bekommt einen
   * eigenen Satz mit eigenen Randlicht-Uniforms.
   */
  private own: OwnCharacterMaterials | null = null;

  /**
   * Hilfsnetz zum Vorkompilieren der jeweils anderen Materialvariante (fein ↔ vereinfacht): teilt Geometrie und
   * Skelett, ist unsichtbar. Der Aufrufer hängt es für `World.precompile` an und entfernt es danach wieder
   * (vermeidet einen Shader-Ruckler beim ersten Stufenwechsel, z. B. zu Gesprächsbeginn).
   */
  warmupMesh(): THREE.SkinnedMesh | null {
    const mesh = this.mesh;
    if (!mesh) return null;
    const other = this.materialsFor(this.tier === 2 ? 1 : 2);
    const w = new THREE.SkinnedMesh(mesh.geometry, other);
    w.name = 'character-warmup';
    w.bind(mesh.skeleton, mesh.bindMatrix);
    w.visible = false;
    w.frustumCulled = false;
    return w;
  }

  /** Materialliste passend zur Stufe: fein = volle Oberflächen, sonst vereinfacht (gemeinsam bzw. eigen) */
  private materialsFor(t: CharacterDetailTier): THREE.Material[] {
    const set = this.currentSets();
    return (t === 2 ? set.fine : set.simple).list;
  }

  /** Materialien für Requisiten in der Hand (ungeskinnt – eigene Programme), Feinstruktur nur in der feinen Stufe */
  private propMaterialsFor(t: CharacterDetailTier): THREE.Material[] {
    const set = this.currentSets();
    return (t === 2 ? set.propFine : set.propCoarse).list;
  }

  private currentSets(): OwnCharacterMaterials {
    if (this.fade < 1) return this.fadeSets();
    return this.highlight ? this.ownSets() : sharedCharacterMaterials();
  }

  // ───────────── Ausblenden bei naher Kamera ─────────────

  /** Deckkraft 0–1 (1 = normal). Unter 1 zeichnet die Figur durchscheinend: erst nur Tiefe, dann Farbe darüber */
  private fade = 1;
  private fadeOwn: OwnCharacterMaterials | null = null;

  /** Tiefen-Vorlauf beim Ausblenden (`attachFadeDepth`): nur die vorderste Fläche der Figur mischt sich mit dem Bild */
  private fadeDepth: THREE.SkinnedMesh | null = null;

  /** eigener Satz mit Transparenz (eigene Programme, einmal vorkompiliert – siehe fadeWarmupMeshes) */
  private fadeSets(): OwnCharacterMaterials {
    if (!this.fadeOwn) {
      this.fadeOwn = createOwnCharacterMaterials();
      for (const m of allSetMaterials(this.fadeOwn)) m.transparent = true;
    }
    return this.fadeOwn;
  }

  /**
   * Spielfigur durchscheinend zeichnen, wenn die Kamera sehr nah ist (Innenräume, Wände) – sie verdeckt sonst die
   * halbe Sicht. Seit 3.2.0 echte Mischung statt eines Punktrasters (das rauschte grob): Ein Vorlauf schreibt nur die
   * Tiefe, danach besteht je Bildpunkt genau die vorderste Fläche – kein Sortieren, kein Durchblick ins Innere.
   * Schatten bleibt (eigener Stellvertreter).
   */
  setFade(k: number): void {
    const q = Math.round(Math.max(0, Math.min(1, k)) * 20) / 20;
    if (q === this.fade) return;
    const was = this.fade < 1;
    this.fade = q;
    if (q < 1) for (const m of allSetMaterials(this.fadeSets())) m.opacity = q;
    if (was !== q < 1) this.assignMaterials();
    this.syncFadeDepth();
  }

  /** Tiefen-Vorlauf anlegen, der gezeigten Geometrie angleichen oder verbergen */
  private syncFadeDepth(): void {
    const mesh = this.mesh;
    if (!mesh) return;
    const on = this.fade < 1;
    mesh.renderOrder = on ? FADE_ORDER : 0;
    if (on && !this.fadeDepth) this.fadeDepth = attachFadeDepth(mesh);
    const d = this.fadeDepth;
    if (!d) return;
    d.visible = on && this.fade > 0;
    if (d.geometry !== mesh.geometry) d.geometry = mesh.geometry;
  }

  get fadeLevel(): number {
    return this.fade;
  }

  /** Hilfsnetze zum Vorkompilieren der Ausblend-Materialien (fein und vereinfacht), unsichtbar */
  fadeWarmupMeshes(): THREE.SkinnedMesh[] {
    const mesh = this.mesh;
    if (!mesh) return [];
    const set = this.fadeSets();
    return [set.fine.list, set.simple.list, fadeDepthMaterial()].map((list) => {
      const w = new THREE.SkinnedMesh(mesh.geometry, list);
      w.name = 'character-fade-warmup';
      w.bind(mesh.skeleton, mesh.bindMatrix);
      w.visible = false;
      w.frustumCulled = false;
      return w;
    });
  }

  private ownSets(): OwnCharacterMaterials {
    return (this.own ??= createOwnCharacterMaterials());
  }

  /** Materialien von Körper und Requisiten nach Stufe/Hervorhebung neu zuweisen */
  private assignMaterials(): void {
    if (this.mesh) this.mesh.material = this.materialsFor(this.tier);
    for (const [key, m] of this.tempMeshes) {
      const t = Number(key.slice(key.lastIndexOf(':') + 1)) as CharacterDetailTier;
      const list = this.propMaterialsFor(t);
      m.material = list;
      for (const c of m.children) if ((c as THREE.Mesh).isMesh) (c as THREE.Mesh).material = list;
    }
  }
  /** Schattenwurf erlaubt (Detailstufe); wirkt nur, wenn opts.castShadow gesetzt ist */
  private shadowOn = true;
  private mesh: THREE.SkinnedMesh | null = null;
  /**
   * Geometrie je Detailstufe am SELBEN Skelett (Fern, Mittel, Fein). Fern und Mittel entstehen beim Aufbau, Fein
   * erst bei Bedarf; sie bleibt bis zum nächsten Neuaufbau zwischengespeichert (fern verworfen, siehe setDetailTier).
   */
  private tiers: (TierGeometry | null)[] = [null, null, null];
  /** gewünschte bzw. gezeigte Detailstufe */
  private tier: CharacterDetailTier = 1;
  private outfit: Outfit | null = null;
  private tail: THREE.Vector3[] | null = null;
  /** Schatten-Stellvertreter (ein Drawcall statt einem je Materialgruppe, siehe shadowProxy.ts) */
  private shadowMesh: THREE.SkinnedMesh | null = null;
  private bones: THREE.Bone[] = [];
  private anim: Animator | null = null;
  /** Umhang, Haar und Bart in Bewegung (null: nichts davon) */
  private swing: SwingSim | null = null;
  private bs: BodySpec | null = null;
  private flame: THREE.Vector3 | null = null;
  private tempR: THREE.Object3D | null = null;
  private tempL: THREE.Object3D | null = null;
  /** Requisiten-Netze je Art und Detailstufe (Schlüssel `art:stufe`), bis zum nächsten Neuaufbau */
  private tempMeshes = new Map<string, THREE.Mesh>();
  private tempLine: THREE.Mesh | null = null;
  private curTempR: TempPropKind | null = null;
  private curTempL: TempPropKind | null = null;
  private highlight = false;
  // Kampfzustand (überdauert einen Neuaufbau durch setEquipment/setAppearance)
  private combatOn = false;
  private downOn = false;
  private statusOn: AnimStatus = 'none';
  private mainMuzzle: THREE.Vector3 | null = null;
  // Mimik/Gespräch (überdauert einen Neuaufbau)
  private exprOn: { expr: Expression; intensity: number } = { expr: 'neutral', intensity: 1 };
  private conversationOn = false;
  private lookTarget: THREE.Vector3 | null = null;
  private speechEnd = 0;
  private clock = 0;

  constructor(appearance: Appearance, equipment: EquipmentMap, opts: CharacterModelOptions = {}) {
    this.root = new THREE.Group();
    this.root.name = 'character';
    installFreeze(this.root, this.freeze);
    this.appearance = appearance;
    this.equipment = { ...equipment };
    this.opts = opts;
    this.tier = opts.detail ?? 1;
    this.dims = { height: 1.78, eyeHeight: 1.65, radius: 0.3, hipHeight: 0.84, shoulderHeight: 1.45 };
    this.build();
  }

  setAppearance(a: Appearance): void {
    this.appearance = a;
    this.build();
  }

  setEquipment(eq: EquipmentMap): void {
    this.equipment = { ...eq };
    this.build();
  }

  /** Aussehen und Ausrüstung zugleich setzen (ein Neuaufbau statt zwei, z. B. Charaktererstellung) */
  setLook(a: Appearance, eq: EquipmentMap): void {
    this.appearance = a;
    this.equipment = { ...eq };
    this.build();
  }

  // ───────────── Detailstufen ─────────────

  /** gezeigte Detailstufe der Geometrie */
  get detailTier(): CharacterDetailTier {
    return this.tier;
  }

  /**
   * Detailstufe umschalten (tauscht nur die Geometrie des SkinnedMesh – Skelett, Animation, Materialien und
   * Drawcalls bleiben). Fein wird beim ersten Bedarf gebaut und zwischengespeichert; beim Wechsel nach Fern wird
   * sie verworfen (Speicher). Der Schatten-Stellvertreter zeigt nie die feine Geometrie.
   */
  setDetailTier(t: CharacterDetailTier): void {
    if (t === this.tier && (!this.mesh || this.mesh.geometry === this.tiers[t]?.geo)) return;
    this.tier = t;
    // Oberflächen-Feinstruktur (Atlas-Abtastung je Bildpunkt) nur in der feinen Stufe (eigener Materialsatz)
    if (this.mesh) this.mesh.material = this.materialsFor(t);
    const mesh = this.mesh;
    if (!mesh) return;
    mesh.geometry = this.ensureTier(t).geo;
    if (this.shadowMesh) this.shadowMesh.geometry = this.shadowGeometry();
    this.syncFadeDepth();
    if (t === 0) this.dropTier(2);
    // gehaltene temporäre Requisiten (Besen, Krug …) in der passenden Stufe
    if (this.curTempR) this.swapTemp('R', this.curTempR);
    if (this.curTempL) this.swapTemp('L', this.curTempL);
  }

  /** Ist die Geometrie dieser Stufe schon gebaut? (Stufenwahl: höchstens ein Fein-Aufbau je Bild) */
  tierReady(t: CharacterDetailTier): boolean {
    return !!this.tiers[t];
  }

  /** Kennzahlen einer Stufe; `build` = true baut sie bei Bedarf (Tests, Messung), sonst null, wenn nicht gebaut */
  tierStats(t: CharacterDetailTier, build = false): CharacterTierStats | null {
    if (build && this.bs) this.ensureTier(t);
    return this.tiers[t]?.stats ?? null;
  }

  /** Dreiecke der gezeigten Stufe */
  get triangles(): number {
    return this.tiers[this.tier]?.stats.triangles ?? this.tiers[1]?.stats.triangles ?? 0;
  }

  /** Dreiecke je Bauteil der gezeigten Stufe (Diagnose) */
  get triBreakdown(): Record<string, number> {
    return this.tiers[this.tier]?.stats.breakdown ?? this.tiers[1]?.stats.breakdown ?? {};
  }

  private ensureTier(t: CharacterDetailTier): TierGeometry {
    let g = this.tiers[t];
    if (!g) {
      // laufenden Vorbau dieser Stufe zu Ende führen statt neu zu beginnen
      if (this.pending && this.pending.tier === t) while (!this.prebuildStep(t, Infinity));
      g = this.tiers[t] ?? this.buildTier(t, false);
      this.tiers[t] = g;
    }
    return g;
  }

  /** Vorbau einer Stufe in Teilschritten (siehe `prebuildStep`) */
  private pending: { tier: CharacterDetailTier; it: Generator<void, TierBuild, void> } | null = null;

  /**
   * Stufe im Voraus bauen, verteilt über mehrere Bilder: arbeitet Teilschritte ab, bis `budgetMs` verbraucht ist
   * (mindestens einen). Rückgabe true, sobald die Stufe fertig ist – `setDetailTier` schaltet dann ohne Aufbau um.
   * So entsteht beim Annähern kein Ruckler (ein Fein-Aufbau am Stück kostet 15–45 ms).
   */
  prebuildStep(t: CharacterDetailTier, budgetMs: number): boolean {
    if (this.tiers[t]) return true;
    if (!this.bs || !this.outfit) return false;
    if (!this.pending || this.pending.tier !== t) this.pending = { tier: t, it: this.tierSteps(t, false) };
    const t0 = performance.now();
    for (;;) {
      const r = this.pending.it.next();
      if (r.done) {
        this.tiers[t] = r.value;
        this.pending = null;
        return true;
      }
      if (performance.now() - t0 >= budgetMs) return false;
    }
  }

  private dropTier(t: CharacterDetailTier): void {
    const g = this.tiers[t];
    if (!g || g.geo === this.mesh?.geometry) return;
    g.geo.dispose();
    this.tiers[t] = null;
  }

  /** Schatten-Stellvertreter: mittlere Geometrie (fern die ferne), nie die feine */
  private shadowGeometry(): THREE.BufferGeometry {
    return (this.tier === 0 && this.tiers[0] ? this.tiers[0] : this.tiers[1]!).geo;
  }

  /**
   * Geometrie einer Stufe bauen. `primary` (nur Mittel) legt dabei Gesichtsknoten und Requisitenpunkte im
   * Skelett fest; die übrigen Stufen lesen dieselben Knochenpositionen und ändern sie nicht.
   */
  private buildTier(tier: CharacterDetailTier, primary: boolean): TierBuild {
    const it = this.tierSteps(tier, primary);
    for (;;) {
      const r = it.next();
      if (r.done) return r.value;
    }
  }

  /**
   * Aufbau einer Stufe in Teilschritten (Kopf, Rumpf, Arme, Hände, Beine, Kleidung, Gegenstände, Puffer): zwischen
   * den Schritten darf der Aufrufer ein Bild zeichnen (`prebuildStep`). `buildMs` zählt nur die Rechenzeit.
   */
  private *tierSteps(tier: CharacterDetailTier, primary: boolean): Generator<void, TierBuild, void> {
    let busy = 0;
    let t0 = performance.now();
    const pause = () => {
      busy += performance.now() - t0;
    };
    const resume = () => {
      t0 = performance.now();
    };
    const bs = this.bs!;
    const outfit = this.outfit!;
    const tp = this.tail;
    const mb = new MeshBuilder();
    mb.detail = tier;
    const ctx = makeCtx(bs, outfit);

    const tb: Record<string, number> = {};
    let lastT = 0;
    const mark = (n: string) => {
      const c = mb.triangleCount();
      tb[n] = c - lastT;
      lastT = c;
    };
    // Kopf
    const headwear = outfit.head ? { kind: outfit.head.kind, c1: outfit.head.c1, c2: outfit.head.c2, c3: outfit.head.c3 } : null;
    const head = buildHead(mb, bs, headwear);
    if (primary) {
      bs.bones[B.LIDS].copy(head.eyeCenter);
      const fa = head.face;
      bs.bones[B.EYE_L].copy(fa.eyeL);
      bs.bones[B.EYE_R].copy(fa.eyeR);
      if (fa.hasBrows) {
        bs.bones[B.BROW_L].copy(fa.browL);
        bs.bones[B.BROW_R].copy(fa.browR);
      }
      if (fa.hasLips) {
        bs.bones[B.MOUTH_L].copy(fa.mouthL);
        bs.bones[B.MOUTH_R].copy(fa.mouthR);
      }
    }
    mark('head');
    pause();
    yield;
    resume();
    // Körper
    buildNeck(mb, ctx);
    buildTorso(mb, ctx);
    mark('torso');
    buildArms(mb, ctx);
    mark('arms');
    pause();
    yield;
    resume();
    buildHands(mb, ctx);
    mark('hands');
    buildLegs(mb, ctx);
    mark('legs');
    buildFeet(mb, ctx);
    mark('feet');
    pause();
    yield;
    resume();
    buildSkirt(mb, ctx);
    mark('skirt');
    buildGarmentExtras(mb, ctx);
    buildAmulet(mb, ctx);
    mark('extras');
    buildCloak(mb, ctx);
    mark('cloak');
    buildTail(mb, ctx, tp);
    mark('tail');
    pause();
    yield;
    resume();

    // Gegenstände
    let rodTip: THREE.Vector3 | null = null;
    let bowString: number | undefined;
    let muzzle: THREE.Vector3 | null = null;
    let flame: THREE.Vector3 | null = null;
    let mainGrip = 0, offGrip = 0;
    if (outfit.main) {
      const info = buildMainItem(mb, outfit.main, bs, bs.bones[B.PROP_R].clone(), skin1(B.PROP_R));
      bowString = info.bowString;
      muzzle = info.muzzle ?? null;
      mainGrip = info.grip ?? 0;
      if (info.rodTip) {
        rodTip = info.rodTip;
        if (primary) bs.bones[B.LINE].copy(bs.bones[B.PROP_R]).add(info.rodTip);
        const lp = bs.bones[B.LINE];
        const sk = skin1(B.LINE);
        const prevSurf = mb.surface;
        mb.surface = SURF.cloth;
        mb.sweep([lp.clone(), lp.clone().add(v3(0, -1.4, 0))], [[0.0016, 0.0016]], 3, { color: outfit.main.c2, skin: sk });
        mb.surface = SURF.wood;
        mb.ellipsoid(lp.clone().add(v3(0, -0.9, 0)), 0.016, 0.022, 0.016, 4, tier === 2 ? 8 : 6, { color: rgb('#c83a2a'), skin: sk });
        mb.surface = prevSurf;
      }
    }
    if (outfit.off) {
      const info = buildOffItem(mb, outfit.off, bs, bs.bones[B.PROP_L].clone(), skin1(B.PROP_L), skin1(B.LANTERN));
      if (info.flame) flame = info.flame;
      offGrip = info.grip ?? 0;
      if (outfit.off.kind === 'lute') shoulderStrap(mb, ctx, rgb('#6a4026'));
    }
    mark('items');
    pause();
    yield;
    resume();

    const geo = mb.build();
    const H = bs.H;
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, H * 0.45, 0), H * 1.05 + 0.4);
    geo.boundingBox = new THREE.Box3(new THREE.Vector3(-H, -0.6, -H), new THREE.Vector3(H, H * 1.3, H));
    geo.name = `character-tier${tier}`;
    const stats: CharacterTierStats = {
      triangles: geo.index ? geo.index.count / 3 : 0,
      vertices: mb.vcount,
      groups: geo.groups.length,
      breakdown: tb,
      buildMs: busy + (performance.now() - t0),
      bytes: geometryBytes(geo),
    };
    return { geo, stats, head, rodTip, bowString, muzzle, flame, mainGrip, offGrip };
  }

  private build(): void {
    const t0 = performance.now();
    this.pending = null;
    const oldSeat = this.seatHeight;
    // ausstehende Trefferrückrufe der alten Animation nicht verlieren
    this.anim?.stopAction();
    this.disposeMesh();
    const bs = computeBody(this.appearance);
    const outfit = resolveOutfit(this.equipment);
    this.bs = bs;
    this.outfit = outfit;
    const ctx = makeCtx(bs, outfit);

    // Schwanzpfad → Knochenpositionen
    const tp = tailPath(bs);
    this.tail = tp;
    if (tp) {
      const n = tp.length - 1;
      bs.bones[B.TAIL1].copy(tp[Math.round(n * 0.12)]);
      bs.bones[B.TAIL2].copy(tp[Math.round(n * 0.42)]);
      bs.bones[B.TAIL3].copy(tp[Math.round(n * 0.75)]);
    }

    // Mittlere Stufe zuerst: sie legt das gemeinsame Skelett fest (Gesichtsknoten, Angelschnur)
    const prim = this.buildTier(1, true);
    this.tiers[1] = prim;
    this.tiers[0] = this.buildTier(0, false);
    if (this.tier === 2) this.tiers[2] = this.buildTier(2, false);
    const head = prim.head;
    const fa = head.face;
    const rodTip = prim.rodTip;
    const bowString = prim.bowString;
    this.flame = prim.flame;
    this.mainMuzzle = prim.muzzle;
    const geo = this.tiers[this.tier]!.geo;

    // Skelett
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
    // bewegliche Teile: eigene Knochen direkt am Netz (Lage im Raum der Figur, siehe swing.ts)
    const rig = bs.swing;
    this.swing = rig.count ? new SwingSim(rig, bs, (rig.body ??= swingBody(bs, outfit)), bones) : null;
    const loose = this.swing?.bones ?? [];
    const skeleton = new THREE.Skeleton([...bones, ...loose], [...inverses, ...(this.swing?.inverses ?? [])]);
    const mesh = new THREE.SkinnedMesh(geo, this.materialsFor(this.tier));
    mesh.name = 'character-mesh';
    mesh.add(bones[0], ...loose);
    mesh.bind(skeleton, new THREE.Matrix4());
    gateSkeleton(skeleton, this.freeze);
    this.freeze.dirty = true;
    mesh.receiveShadow = !!this.opts.castShadow;
    mesh.boundingSphere = geo.boundingSphere!.clone();
    mesh.boundingBox = geo.boundingBox!.clone();
    this.root.add(mesh);
    this.mesh = mesh;
    // Schatten wirft wahlweise ein Stellvertreter (ein Drawcall), sonst das Hauptnetz selbst
    mesh.castShadow = !!this.opts.castShadow && this.shadowOn;
    this.shadowMesh = this.opts.castShadow && this.opts.shadowProxy ? attachShadowProxy(mesh, this.shadowOn) : null;
    if (this.shadowMesh) this.shadowMesh.geometry = this.shadowGeometry();
    this.syncFadeDepth();
    this.bones = bones;

    // Halter für temporäre Requisiten
    this.tempR = new THREE.Object3D();
    this.tempR.position.copy(bs.bones[B.PROP_R]).sub(bs.bones[B.R_HAND]);
    bones[B.R_HAND].add(this.tempR);
    this.tempL = new THREE.Object3D();
    this.tempL.position.copy(bs.bones[B.PROP_L]).sub(bs.bones[B.L_HAND]);
    bones[B.L_HAND].add(this.tempL);
    this.tempMeshes.clear();
    this.curTempL = this.curTempR = null;

    // Armabspreizung (Hüfte/Rock frei halten)
    const wristY = bs.shoulderY - bs.uArm - bs.fArm;
    const sec = sectionAt(ctx.st, wristY);
    let need = sec.rx + (wristY > ctx.g.hemY ? ctx.g.off : ctx.legs.off);
    if (ctx.g.skirt && wristY < ctx.g.skirt.top) {
      need = Math.max(need, Math.max(sec.rx, legEnvelope(bs, wristY)) + ctx.g.off + ctx.g.skirt.flare * (ctx.g.skirt.top - wristY) * 0.55);
    }
    need += bs.rWrist + 0.02 * bs.s;
    const armLen = bs.uArm + bs.fArm;
    const armAbd = Math.asin(Math.min(0.6, Math.max(0, need - bs.shoulderX) / armLen)) + 0.04;

    const mouthLocal = head.mouth.clone().sub(bs.bones[B.HEAD]);
    const anim = new Animator(
      {
        bs,
        armAbd,
        mainKind: outfit.main?.kind ?? null,
        offKind: outfit.off?.kind ?? null,
        hasCloak: !!outfit.cloak,
        hasTail: !!tp,
        rodTip,
        mouth: mouthLocal,
        bowString,
        mainGrip: prim.mainGrip,
        offGrip: prim.offGrip,
        face: { k: fa.k, eyeDirL: fa.eyeDirL.clone(), eyeDirR: fa.eyeDirR.clone(), hasBrows: fa.hasBrows, hasLips: fa.hasLips },
      },
      bones,
    );
    anim.seatHeight = oldSeat;
    anim.setExpression(this.exprOn.expr, this.exprOn.intensity);
    anim.face.snap();
    anim.conversation = this.conversationOn;
    anim.lookOverride = this.lookTarget;
    if (this.speechEnd > this.clock) anim.speak(this.speechEnd - this.clock);
    anim.combat = this.combatOn;
    anim.status = this.statusOn;
    if (this.downOn) anim.setDown(true);
    this.anim = anim;
    this.dims = { ...bs.dims, eyeHeight: head.eyeCenter.y };
    this.setHighlight(this.highlight);
    // Ausgangspose
    anim.update(0, { speed: 0, running: false, airborne: false, activity: 'idle' }, this.root);
    this.swing?.update(0, this.root, 0, true, 0);
    this.lastBuildMs = performance.now() - t0;
  }

  update(dt: number, input: AnimInput): void {
    const anim = this.anim;
    this.clock += Math.max(0, Math.min(dt, 0.1));
    if (!anim) return;
    anim.seatHeight = this.seatHeight;
    anim.update(dt, input, this.root);
    this.swing?.update(dt, this.root, input.speed, this.tier > 0, anim.floorY);
    const p = anim.props;
    const bones = this.bones;
    const sMain = p.main ? 1 : 0;
    const sOff = p.off ? 1 : 0;
    bones[B.PROP_R].scale.setScalar(sMain || 1e-4);
    bones[B.PROP_L].scale.setScalar(sOff || 1e-4);
    // Bogensehne spannen (Sehnenmitte hängt an LINE, Streckung entlang −Z des Griffs)
    if (anim.cfg.bowString) bones[B.LINE].scale.set(1, 1, p.draw);
    if (p.tempR !== this.curTempR) this.swapTemp('R', p.tempR);
    if (p.tempL !== this.curTempL) this.swapTemp('L', p.tempL);
    if (this.curTempR && this.tempR) {
      this.tempR.position.copy(bones[B.PROP_R].position);
      this.tempR.quaternion.copy(bones[B.PROP_R].quaternion);
      if (this.tempLine) this.tempLine.quaternion.copy(bones[B.LINE].quaternion);
    }
    if (this.curTempL && this.tempL) {
      this.tempL.position.copy(bones[B.PROP_L].position);
      this.tempL.quaternion.copy(bones[B.PROP_L].quaternion);
    }
    this.freeze.dirty = true;
  }

  /**
   * Detailstufe Schatten: false = kein Schattenwurf (z. B. ferne Bewohner). Ohne `opts.castShadow` wirkungslos.
   */
  setShadow(on: boolean): void {
    if (on === this.shadowOn) return;
    this.shadowOn = on;
    const cast = !!this.opts.castShadow && on;
    if (this.shadowMesh) this.shadowMesh.castShadow = cast;
    else if (this.mesh) this.mesh.castShadow = cast;
    for (const m of this.tempMeshes.values()) m.castShadow = cast;
  }

  get castsShadow(): boolean {
    return !!this.opts.castShadow && this.shadowOn;
  }

  /** Detailstufe Gesicht: false = Mimik, Lider, Augen und Gesprächsgesten ruhen (ferne Figuren) */
  set faceDetail(on: boolean) {
    if (this.anim) this.anim.faceDetail = on;
  }

  private swapTemp(side: 'R' | 'L', kind: TempPropKind | null): void {
    const holder = side === 'R' ? this.tempR : this.tempL;
    if (!holder || !this.bs) return;
    for (const c of [...holder.children]) holder.remove(c);
    if (side === 'R') {
      this.curTempR = kind;
      this.tempLine = null;
    } else this.curTempL = kind;
    if (!kind) return;
    this.freeze.dirty = true;
    const key = kind + ':' + this.tier;
    let m = this.tempMeshes.get(key);
    if (!m) {
      const g = tempGeometry(kind, this.bs, this.tier);
      this.anim?.tempGrip.set(kind, g.grip);
      const pm = this.propMaterialsFor(this.tier);
      m = new THREE.Mesh(g.geo, pm);
      m.castShadow = this.castsShadow;
      m.name = 'prop-' + kind;
      if (kind === 'book_open') m.position.x = -0.13 * Math.pow(this.bs.s, 0.6);
      if (kind === 'rod' && g.rodTip) {
        const line = new THREE.Mesh(fishingLineGeometry(), pm);
        line.position.copy(g.rodTip);
        m.add(line);
        m.userData.line = line;
      }
      this.tempMeshes.set(key, m);
    }
    holder.add(m);
    if (side === 'R' && m.userData.line) {
      this.tempLine = m.userData.line as THREE.Mesh;
      // Stufenwechsel ohne folgendes update() (Animations-LOD): Schnur gleich richtig ausrichten
      if (this.bones.length) this.tempLine.quaternion.copy(this.bones[B.LINE].quaternion);
    }
  }

  // ───────────── Mimik, Sprechen, Gesten, Blick (Dialoge) ─────────────

  /** Gesichtsausdruck mit weichem Übergang (Brauen, Lider, Mundwinkel, Haltung) */
  setExpression(expr: Expression, intensity = 1): void {
    this.exprOn = { expr, intensity };
    this.anim?.setExpression(expr, intensity);
  }

  get expression(): Expression {
    return this.exprOn.expr;
  }

  /**
   * Lippenbewegung für `durationSec` Sekunden („sprechen bis“ jetzt + Dauer). Optional Sprechpausen
   * (Sekunden relativ zum Beginn, z. B. an Satzzeichen), in denen der Mund geschlossen bleibt. 0 beendet das Sprechen.
   */
  speak(durationSec: number, pauses?: [number, number][]): void {
    if (durationSec <= 0) {
      this.stopSpeaking();
      return;
    }
    this.speechEnd = this.clock + durationSec;
    this.anim?.speak(durationSec, pauses);
  }

  stopSpeaking(): void {
    this.speechEnd = 0;
    this.anim?.stopSpeaking();
  }

  get speaking(): boolean {
    return !!this.anim?.speaking;
  }

  /**
   * Gesprächsmodus: Gesten nur beim Sprechen (je Stimmung zufällig variiert), beim Zuhören ruhige Haltung mit
   * gelegentlichem Nicken. Ohne Gesprächsmodus gestikuliert die Tätigkeit 'talk' wie bisher fortlaufend.
   */
  setConversation(on: boolean): void {
    this.conversationOn = on;
    if (this.anim) this.anim.conversation = on;
  }

  /** Blickkontakt: Kopf und Augen folgen diesem Weltpunkt (überschreibt AnimInput.lookAt); null = aus */
  setLookTarget(world: THREE.Vector3 | null): void {
    if (world) this.lookTarget = (this.lookTarget ?? new THREE.Vector3()).copy(world);
    else this.lookTarget = null;
    if (this.anim) this.anim.lookOverride = this.lookTarget;
  }

  /** Geste abspielen (ohne Angabe: passend zur Stimmung). Rückgabe: Dauer in Sekunden */
  gesture(kind?: GestureKind): number {
    return this.anim?.playGesture(kind) ?? 0;
  }

  // ───────────── Kampf (docs/SPEC_WELT.md) ─────────────

  /**
   * Einmalanimation (überblendet). Rückgabe = Dauer in Sekunden; onImpact zum Treffer-/Abschusszeitpunkt (genau einmal).
   * item (nur 'throw'): 'main' wirft die Haupthandwaffe, 'vial' eine Phiole; Standard je nach Waffe.
   */
  playAction(action: CharacterAction, opts?: { onImpact?: () => void; item?: 'main' | 'vial' }): number {
    if (!this.anim) {
      opts?.onImpact?.();
      return 0;
    }
    if (action === 'death') this.downOn = true;
    return this.anim.play(action, opts?.onImpact, opts?.item);
  }

  /** Kampfhaltung (Waffe bereit) statt Ruhepose */
  setCombatStance(on: boolean): void {
    this.combatOn = on;
    if (this.anim) this.anim.combat = on;
  }

  /** Liegt am Boden (ohne Animation); false = steht wieder auf */
  setDown(down: boolean): void {
    this.downOn = down;
    this.anim?.setDown(down);
  }

  /** Zustandspose: schlafend, liegend, gelähmt, verängstigt, festgesetzt */
  setStatus(status: AnimStatus): void {
    this.statusOn = status;
    if (this.anim) this.anim.status = status;
  }

  /** Läuft gerade eine Einmalanimation? */
  get actionActive(): boolean {
    return !!this.anim?.actionActive;
  }

  /**
   * Ursprung für Geschosse/Zaubereffekte in Weltkoordinaten.
   * 'weapon': Mündung/Spitze der Haupthandwaffe (Bogen: Pfeilauflage, Armbrust: Bolzenspitze, Stab: Kopf);
   * 'hand': Zauberhand (freie linke Hand, sonst rechte Hand).
   */
  getMuzzleWorldPos(out: THREE.Vector3, from: 'weapon' | 'hand' = 'weapon'): THREE.Vector3 {
    const bones = this.bones;
    if (!bones.length) return out.copy(this.root.position);
    if (from === 'weapon' && this.mainMuzzle && this.anim?.props.main !== false) {
      const pb = bones[B.PROP_R];
      pb.updateWorldMatrix(true, false);
      return out.copy(this.mainMuzzle).applyMatrix4(pb.matrixWorld);
    }
    const left = this.anim ? this.anim.offGrip === 'free' && this.anim.grip !== 'great' && this.anim.grip !== 'crossbow' : false;
    const hb = bones[left ? B.PROP_L : B.PROP_R];
    hb.updateWorldMatrix(true, false);
    return out.setFromMatrixPosition(hb.matrixWorld);
  }

  /** Weltposition der Kopfmitte */
  getHeadWorldPos(out: THREE.Vector3): THREE.Vector3 {
    const hb = this.bones[B.HEAD];
    if (!hb || !this.bs) return out.copy(this.root.position).setY(this.root.position.y + this.dims.eyeHeight);
    hb.updateWorldMatrix(true, false);
    return out.set(0, this.bs.head.c.y - this.bs.bones[B.HEAD].y, this.bs.head.c.z - this.bs.bones[B.HEAD].z).applyMatrix4(hb.matrixWorld);
  }

  setHighlight(on: boolean): void {
    if (on) for (const u of this.ownSets().rim) u.value.setRGB(0.2, 0.15, 0.06);
    if (on === this.highlight) return;
    this.highlight = on;
    // hervorgehoben: eigener Satz (eigene Randlicht-Uniforms); sonst wieder der gemeinsame
    this.assignMaterials();
  }

  getLanternWorldPos(target: THREE.Vector3): THREE.Vector3 | null {
    if (!this.flame || !this.anim || !this.anim.props.off) return null;
    const lb = this.bones[B.LANTERN];
    lb.updateWorldMatrix(true, false);
    return target.copy(this.flame).applyMatrix4(lb.matrixWorld);
  }

  /** Aktuelle Zustandsgewichte (Debug) */
  get debugWeights(): Float32Array | null {
    return this.anim ? this.anim.weights : null;
  }

  private disposeMesh(): void {
    if (this.mesh) {
      this.root.remove(this.mesh);
      if (this.shadowMesh) this.root.remove(this.shadowMesh);
      this.shadowMesh = null;
      if (this.fadeDepth) this.root.remove(this.fadeDepth);
      this.fadeDepth = null;
      this.mesh.skeleton.dispose();
      this.mesh = null;
    }
    for (let t = 0; t < 3; t++) {
      this.tiers[t]?.geo.dispose();
      this.tiers[t] = null;
    }
    this.bones = [];
    this.tempMeshes.clear();
    this.tempLine = null;
  }

  dispose(): void {
    this.pending = null;
    this.anim?.stopAction();
    this.disposeMesh();
    // gemeinsame Sätze bleiben (andere Figuren); nur den eigenen freigeben
    if (this.own) for (const s of [this.own.fine, this.own.simple, this.own.propFine, this.own.propCoarse]) for (const m of s.list) m.dispose();
    this.own = null;
    this.anim = null;
    if (this.root.parent) this.root.parent.remove(this.root);
  }
}
