import * as THREE from 'three';
import { skipHiddenChildMatrices } from '../matrixSkip';
import { CREATURE_MAP } from '../../data/hero/creatures';
import type { CreatureKind, EncounterDef, ResolveHow } from '../../data/types';
import { activeGroups, type Difficulty, type NoticeContext } from '../../rules/groups';
import { equipmentTotals } from '../../rules/hero';
import type { GameState } from '../../systems/state';
import type { NotifyKind } from '../../ui/api';
import type { CreatureSfxId } from '../audio';
import { FINE_RANK_BONUS, figureBudget, figureLod, fineDetailCut, lodDue, type FigureLod } from '../character/lod';
import { enableShadowProxies } from '../character/shadowProxy';
import { CombatFx } from '../fx';
import { createCreatureModel, creatureDetailTier, type CreatureModel } from '../monsters';
import { CREATURE_TIER_HYSTERESIS } from '../monsters/detail';
import { qualityProfile } from '../quality';
import { createSimEnv, type CreatureAreaLike } from './env';
import { burnsWebs, isNight, noticeContextFor, touchDamageFor } from './rules';
import {
  CreatureSim,
  HUNTING_MODES,
  type CreatureEffect,
  type CreatureMarker,
  type CreaturePose,
  type EffectOutcome,
  type SimCreature,
  type SimEnv,
  type SimEvent,
  type SimPlayer,
  type SimPoint,
} from './sim';
import { CREATURE_VOICE, createMarkerSprite, createWebMesh, disposeWebMesh, hashString, markerMaterial, seededRandom } from './visuals';

/**
 * Laufzeit der Kreaturen (docs/SPEC_WELT.md §4): verbindet den reinen Verhaltensautomaten (sim.ts) mit Modellen
 * (src/engine/monsters), Effekten (src/engine/fx), Lauten (AudioEngine.creatureSfx) und dem Spiel (Host).
 *
 * Nichts wird getötet: Kreaturen ruhen, bemerken, jagen, berühren (das Spiel zieht Leben ab), kehren heim,
 * fliehen, werden friedlich, gebannt oder sinken zusammen. Gelöste Gruppen meldet das System nur an den Host
 * (`groupResolved`); verbucht wird über rules/groups.ts → resolveGroup (Effekt 'resolveGroup').
 */

// ───────────────────────────── Host ─────────────────────────────

export type { CreatureAreaLike } from './env';

/** Wirkungen der Fähigkeiten auf der Spielfigur (AbilitySystem.buffs()) */
export interface CreatureBuffs {
  shadow?: boolean;
  camouflage?: boolean;
  stalwart?: boolean;
  unstoppable?: boolean;
  sanctuary?: boolean;
  /** Licht-Zauber aktiv */
  light?: boolean;
  /** Abstand, den lichtscheue Kreaturen halten (m) */
  lightAvoid?: number;
}

export interface CreatureHost {
  getState(): GameState | null;
  getSettings(): { difficulty?: Difficulty; quality?: 'low' | 'medium' | 'high' | 'ultra' };
  readonly scene: THREE.Scene;
  readonly camera: THREE.Camera;
  /** Laufzeit eines Bereichs (World.area(id)) */
  area(areaId: string): CreatureAreaLike | null;
  readonly player: { readonly position: THREE.Vector3; readonly radius?: number };
  readonly audio?: { creatureSfx?(id: CreatureSfxId, opts?: { volume?: number; pitch?: number; pan?: number }): void } | null;
  readonly ui: {
    notify(text: string, kind?: NotifyKind): void;
    floatText(text: string, kind: 'damage' | 'heal' | 'info' | 'xp', screen: { x: number; y: number }): void;
  };
  /** Bildschirmposition (px) eines Weltpunkts oder null (hinter der Kamera) */
  screenOf(p: THREE.Vector3): { x: number; y: number } | null;
  /** Schleichen (Taste X) */
  sneaking(): boolean;
  /** Spielfigur rennt gerade */
  running(): boolean;
  /** Spielfigur unsichtbar (z. B. Tarnmantel – wird ohnehin aus buffs() abgeleitet) */
  playerInvisible(): boolean;
  /** Spielfigur gerade nicht im Spiel (Dialog, Ohnmacht, Übergang, Menü) → niemand bemerkt oder berührt */
  playerHidden?(): boolean;
  /** Spielfigur steht im Wald (Waldgänger) */
  inForest?(): boolean;
  /** Lichtquelle in der Hand (Standard: aus der Ausrüstung abgeleitet – Fackel/Laterne) */
  heldLight?(): 'torch' | 'lantern' | null;
  /** Laufende Wirkungen der Fähigkeiten (AbilitySystem.buffs()) */
  buffs?(): CreatureBuffs | null;
  /** Berührung: das Spiel zieht `amount` Leben ab (und prüft Ohnmacht). Die Schadenszahl zeigt das System selbst. */
  playerDamaged(amount: number, sourceName: string): void;
  /** Spielfigur um (dx, dz) Meter zurückstoßen (mit Kollision) */
  pushPlayer(dx: number, dz: number): void;
  /** Gruppe friedlich gelöst → Spiel verbucht (applyEffects [{type:'resolveGroup', encounter, how}] + groupOutcomeEffects) */
  groupResolved(encounterId: string, how: ResolveHow): void;
  /** Unterhandlung beginnt (Dialog EncounterDef.parley.dialog öffnen) */
  startParley(encounterId: string): void;
  /** Gemeinsame Effekte (sonst eigene Instanz) */
  readonly fx?: CombatFx | null;
  /** Aktive Gruppen eines Bereichs (Standard: rules/groups activeGroups – Testbühne liefert eigene) */
  groups?(areaId: string, state: GameState): EncounterDef[];
}

export interface CreatureDebugInfo {
  uid: string;
  name: string;
  creature: string;
  mode: string;
  marker: CreatureMarker;
  pose: CreaturePose;
  x: number;
  z: number;
  dist: number;
  visible: boolean;
}

// ───────────────────────────── Darstellung je Kreatur ─────────────────────────────

interface View {
  sc: SimCreature;
  model: CreatureModel;
  marker: THREE.Sprite;
  markerKind: CreatureMarker;
  markerPop: number;
  pose: CreaturePose;
  /** Ausblenden nach „gone“ (1 → 0), null = nicht am Ausblenden */
  fade: number | null;
  idleT: number;
  moveT: number;
  lodAcc: number;
  lodFrame: number;
  busyUntil: number;
  /** Detailstufe: Modell gezeigt / im Bild (für sofortige Aktualisierung beim Auftauchen) */
  shown: boolean;
  inView: boolean;
  /** Verteilung der LOD-Bilder über die Kreaturen */
  slot: number;
  /** Phasenversatz des Markierungs-Wippens (aus der UID, einmal berechnet) */
  bobPhase: number;
}

interface WebView {
  id: string;
  obj: THREE.Group;
  burn: number | null;
}

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _right = new THREE.Vector3();
const _look = new THREE.Vector3();
const _frustum = new THREE.Frustum();
const _pm = new THREE.Matrix4();
const _sphere = new THREE.Sphere();
const _lod: FigureLod = { visible: false, interval: 0, castShadow: false, face: false };

/**
 * Detailstufen der Modelle (Figuren-LOD aus character/lod.ts, Entfernung zur Kamera, Budgets aus quality.ts):
 * nah jedes Bild, sonst seltener, außerhalb des Bildes und fern gar nicht, jenseits der Sichtweite ausgeblendet,
 * Schatten nur nah. Schnelle Kreaturen (rennen, jagen) bleiben innerhalb der Animationsgrenze bei voller Rate.
 * Die Simulation (sim.ts) läuft davon unberührt in jedem Bild.
 */
const FAST_SPEED = 2;

// ───────────────────────────── System ─────────────────────────────

export class CreatureSystem {
  /** Verhaltensautomat des aktuellen Bereichs (null = kein Bereich) */
  sim: CreatureSim | null = null;
  private areaId = '';
  private area: CreatureAreaLike | null = null;
  private readonly root = new THREE.Group();
  private views = new Map<string, View>();
  private webs = new Map<string, WebView>();
  private readonly fx: CombatFx;
  private readonly ownFx: boolean;
  private ctx: NoticeContext = {};
  private time = 0;
  private syncT = 0;
  private heartT = 0;
  private wasNoticed = false;
  private stingAt = -99;
  private calmSoundAt = -99;
  private slowNoteAt = -99;
  /** Gruppen, die in diesem Bereich schon einmal einen Hinterhalt gelegt haben */
  private ambushed = new Set<string>();
  /** In diesem Besuch gelöste Gruppen (nicht neu erscheinen lassen, bis der Bereich wechselt) */
  private departed = new Set<string>();
  /** Gruppen, deren erstes Bemerken gerade lief (Brüllen nur einmal) */
  private roaredAt = new Map<string, number>();
  private rng = seededRandom(0x5eed);
  private disposed = false;
  private frame = 0;
  private slotSeq = 0;
  private budgetQ = '';
  private budget = figureBudget(qualityProfile('high'));
  /** Feinste Kreaturenstufe bis (m), aus dem Qualitätsprofil */
  private detailNear = qualityProfile('high').characterDetailDistance;
  /** Höchstens so viele Kreaturen gleichzeitig fein (die nächsten; Unterhandlungspartner zusätzlich) */
  private maxFine = qualityProfile('high').characterDetailMax;
  private fineD = new Float64Array(64);

  constructor(private readonly host: CreatureHost) {
    this.root.name = 'creatures';
    skipHiddenChildMatrices(this.root);
    host.scene.add(this.root);
    if (host.fx) {
      this.fx = host.fx;
      this.ownFx = false;
    } else {
      this.fx = new CombatFx(host.scene, { quality: host.getSettings().quality ?? 'medium' });
      this.ownFx = true;
    }
  }

  // ───────────── Bereich ─────────────

  /** Bereich wechseln: alle Kreaturen entfernen, Gruppen des neuen Bereichs (rules/groups activeGroups) setzen */
  setArea(areaId: string): void {
    this.clearViews();
    // Jede Region hat ihre eigene Szene: Wurzel (und eigene Effekte) in die aktuelle Szene hängen
    if (this.root.parent !== this.host.scene) this.host.scene.add(this.root);
    if (this.ownFx && this.fx.group.parent !== this.host.scene) this.host.scene.add(this.fx.group);
    // Schatten der Modelle kommen von Stellvertretern: Schattenkamera(s) der Szene müssen deren Ebene sehen
    for (const o of this.host.scene.children) if ((o as THREE.DirectionalLight).isDirectionalLight && (o as THREE.DirectionalLight).castShadow) enableShadowProxies(o as THREE.DirectionalLight);
    this.areaId = areaId;
    this.area = this.host.area(areaId);
    this.departed.clear();
    this.roaredAt.clear();
    this.wasNoticed = false;
    if (!this.area) {
      this.sim = null;
      return;
    }
    const area = this.area;
    this.fx.setGround((x, z) => area.groundAt(x, z));
    this.sim = new CreatureSim(this.makeEnv(area));
    this.rng = seededRandom(hashString(areaId) ^ 0x5eed);
    this.syncGroups(true);
    this.syncT = 0.5;
  }

  get currentArea(): string {
    return this.areaId;
  }

  private makeEnv(area: CreatureAreaLike): SimEnv {
    return createSimEnv(area, { getState: () => this.host.getState(), context: () => this.ctx, random: () => this.rng() });
  }

  /** Gruppen mit dem Spielstand abgleichen: neue erscheinen, nicht mehr aktive ziehen ab bzw. werden gelöst */
  private syncGroups(entering = false): void {
    const sim = this.sim;
    const state = this.host.getState();
    if (!sim || !state || !this.areaId) return;
    const active = this.host.groups ? this.host.groups(this.areaId, state) : activeGroups(state, this.areaId);
    const ids = new Set(active.map((d) => d.id));
    const p = this.host.player.position;
    for (const def of active) {
      if (sim.group(def.id) || this.departed.has(def.id)) continue;
      const kinds = new Set<CreatureKind>();
      for (const m of def.monsters) {
        const k = CREATURE_KIND[m.monster];
        if (k) kinds.add(k);
      }
      const ambush = !entering && !!def.ambushFlag && !this.ambushed.has(def.id);
      if (def.ambushFlag) this.ambushed.add(def.id);
      const emerge = !entering && !ambush && kinds.has('undead');
      const arrive = !entering && !ambush && !emerge ? { x: p.x, z: p.z } : null;
      sim.addGroup(def, {
        ambush,
        emerge,
        arrive,
        parleyDone: !!state.world.encounters[def.id]?.parleyDone,
      });
      if (ambush) this.sound('rise', def.center[0], def.center[1], 1.2, 1, 40);
    }
    for (const g of [...sim.groups]) {
      if (ids.has(g.id) || g.resolved || g.dismissed) continue;
      const es = state.world.encounters[g.id];
      if (es?.done && es.outcome) {
        sim.resolveGroup(g.id, es.outcome);
        this.departed.add(g.id);
      } else sim.dismissGroup(g.id);
    }
  }

  // ───────────── Bild ─────────────

  update(dt: number): void {
    if (this.disposed) return;
    dt = Math.min(Math.max(dt, 0), 0.1);
    this.time += dt;
    const sim = this.sim;
    const state = this.host.getState();
    if (this.ownFx) this.fx.update(dt);
    if (!sim || !state) return;
    this.syncT -= dt;
    if (this.syncT <= 0) {
      this.syncT = 0.5;
      this.syncGroups(false);
    }
    const h = this.host;
    const buffs = h.buffs?.() ?? {};
    const running = !!h.running();
    const hidden = !!h.playerHidden?.();
    const held = h.heldLight ? h.heldLight() : heldLightOf(state);
    const camo = !!buffs.camouflage && !running;
    this.ctx = noticeContextFor(state, {
      sneaking: !!h.sneaking(),
      running,
      inForest: !!h.inForest?.(),
      itemLight: !!held,
      lightSpell: !!buffs.light,
      shadow: !!buffs.shadow,
      camouflaged: !!buffs.camouflage,
      difficulty: h.getSettings().difficulty ?? 'normal',
    });
    const pp = h.player.position;
    const player: SimPlayer = {
      x: pp.x,
      z: pp.z,
      radius: h.player.radius ?? 0.35,
      present: !hidden,
      running,
      invisible: !!h.playerInvisible() || camo,
      sanctuary: !!buffs.sanctuary,
      unstoppable: !!buffs.unstoppable,
      lightAvoid: buffs.lightAvoid ?? 0,
      fireAvoid: held === 'torch' ? 5 : 0,
      burnsWebs: burnsWebs(state),
    };
    sim.update(dt, player);
    for (const e of sim.drain()) this.onEvent(e);
    this.syncViews(dt);
    this.updateWebViews(dt);
    // Bedrohung: Bemerkt-Klang und Herzschlag
    const th = sim.threat();
    if (th.noticed && !this.wasNoticed && this.time - this.stingAt > 8) {
      this.stingAt = this.time;
      h.audio?.creatureSfx?.('notice', { volume: 0.9 });
    }
    this.wasNoticed = th.noticed;
    if (th.noticed && th.danger > 0.3 && !hidden) {
      this.heartT -= dt;
      if (this.heartT <= 0) {
        this.heartT = Math.max(0.48, 1.15 - th.danger * 0.65);
        h.audio?.creatureSfx?.('heartbeat', { volume: 0.35 + th.danger * 0.5 });
      }
    } else this.heartT = 0;
  }

  // ───────────── Ereignisse ─────────────

  private onEvent(e: SimEvent): void {
    const sim = this.sim!;
    switch (e.type) {
      case 'notice': {
        const v = this.views.get(e.uid);
        if (!v) break;
        const last = this.roaredAt.get(e.group) ?? -99;
        const first = this.time - last > 6;
        this.roaredAt.set(e.group, this.time);
        const voice = CREATURE_VOICE[v.sc.def.model];
        this.creatureSound(v, voice.notice, first ? 1.1 : 0.55);
        if (first && this.time >= v.busyUntil && v.sc.mode !== 'rise') {
          v.busyUntil = this.time + v.model.play('roar');
        }
        break;
      }
      case 'alarm': {
        const v = this.views.get(e.uid);
        if (!v) break;
        const text = v.sc.def.alertText;
        this.creatureSound(v, 'goblin_shout', 1.3);
        if (text) this.floatAbove(v, text);
        break;
      }
      case 'touch': {
        const v = this.views.get(e.uid);
        const apply = () => this.applyTouch(e);
        if (v) {
          this.creatureSound(v, CREATURE_VOICE[v.sc.def.model].touch, 1);
          v.busyUntil = this.time + v.model.play('attack', { onImpact: apply });
        } else apply();
        break;
      }
      case 'bounce': {
        const v = this.views.get(e.uid);
        if (!v) break;
        _v.set(v.sc.x, this.groundAt(v.sc.x, v.sc.z) + v.model.dims.height * 0.55, v.sc.z);
        this.fx.impact(_v, 'radiant');
        this.creatureSound(v, 'bounce', 0.9);
        if (this.time >= v.busyUntil) v.busyUntil = this.time + v.model.play('hit');
        break;
      }
      case 'lost': {
        const v = this.views.get(e.uid);
        if (v) this.creatureSound(v, 'lost', 0.6);
        break;
      }
      case 'flee': {
        const v = this.views.get(e.uid);
        if (v) this.creatureSound(v, CREATURE_VOICE[v.sc.def.model].flee, 0.9);
        break;
      }
      case 'calm':
      case 'eat': {
        if (this.time - this.calmSoundAt > 0.8) {
          this.calmSoundAt = this.time;
          const v = this.views.get(e.uid);
          if (v) this.creatureSound(v, 'calm', 0.8);
        }
        break;
      }
      case 'banish': {
        const v = this.views.get(e.uid);
        if (v) {
          this.creatureSound(v, 'bone_rattle', 0.5);
          if (this.time >= v.busyUntil) v.busyUntil = this.time + v.model.play('hit');
        }
        break;
      }
      case 'dodge': {
        const v = this.views.get(e.uid);
        if (v && this.time >= v.busyUntil) v.busyUntil = this.time + v.model.play('dodge');
        break;
      }
      case 'rise': {
        const v = this.views.get(e.uid);
        if (!v) break;
        v.model.setDead(false);
        v.pose = 'stand';
        v.busyUntil = this.time + v.model.play('roar');
        this.creatureSound(v, 'rise', 0.9);
        _v.set(v.sc.x, this.groundAt(v.sc.x, v.sc.z) + 0.2, v.sc.z);
        this.fx.burst(_v, 1.2, '#5a5040');
        break;
      }
      case 'collapse': {
        const v = this.views.get(e.uid);
        if (v) this.creatureSound(v, 'bone_rattle', 1);
        break;
      }
      case 'leave': {
        const v = this.views.get(e.uid);
        if (v && v.sc.def.kind === 'beast') this.creatureSound(v, CREATURE_VOICE[v.sc.def.model].flee, 0.7);
        break;
      }
      case 'gone': {
        const v = this.views.get(e.uid);
        if (!v) break;
        if (e.vanish) {
          v.fade = 1;
          _v.set(v.sc.x, this.groundAt(v.sc.x, v.sc.z) + 0.4, v.sc.z);
          this.fx.burst(_v, 0.9, v.sc.def.kind === 'undead' ? '#c8c0a8' : '#7a8a6a');
        } else if (v.sc.mode === 'collapsed') v.fade = 1;
        else this.removeView(v);
        break;
      }
      case 'parley': {
        sim.parleyStarted(e.group);
        this.sound('parley', this.host.player.position.x, this.host.player.position.z, 0.8);
        this.host.startParley(e.group);
        break;
      }
      case 'webShot': {
        const v = this.views.get(e.uid);
        if (!v) break;
        v.busyUntil = this.time + v.model.play('web');
        this.creatureSound(v, 'web_shot', 1);
        const from = v.model.getMuzzleWorldPos(new THREE.Vector3());
        const to = new THREE.Vector3(e.x, this.groundAt(e.x, e.z) + 0.3, e.z);
        const areaAtShot = this.areaId;
        void this.fx.projectile('web', from, to, { speed: 13 }).then(() => {
          if (this.disposed || this.areaId !== areaAtShot || !this.sim) return;
          this.sim.addWeb(e.x, e.z, 0.95, 30);
        });
        break;
      }
      case 'webAdded': {
        if (this.webs.has(e.id)) break;
        const obj = createWebMesh(e.r, (hashString(e.id) % 1000) / 1000);
        obj.position.set(e.x, this.groundAt(e.x, e.z), e.z);
        this.root.add(obj);
        this.webs.set(e.id, { id: e.id, obj, burn: null });
        break;
      }
      case 'webBurned': {
        const w = this.webs.get(e.id);
        if (!w || w.burn !== null) break;
        w.burn = 0;
        _v.set(e.x, this.groundAt(e.x, e.z) + 0.6, e.z);
        this.fx.impact(_v, 'fire');
        this.sound('web_burn', e.x, e.z, 0.9);
        break;
      }
      case 'wary':
      case 'investigate':
      case 'resolved':
      case 'home':
        break;
    }
  }

  private applyTouch(e: Extract<SimEvent, { type: 'touch' }>): void {
    const state = this.host.getState();
    if (!state || this.disposed) return;
    const buffs = this.host.buffs?.() ?? {};
    if (buffs.sanctuary || this.host.playerHidden?.()) return;
    const stalwart = !!buffs.stalwart;
    const dmg = touchDamageFor(state, e.creature, this.host.getSettings().difficulty ?? 'normal', stalwart);
    const pp = this.host.player.position;
    _v.set(pp.x, pp.y + 1.2, pp.z);
    this.fx.impact(_v, 'hit');
    this.host.audio?.creatureSfx?.('touch', { volume: 1 });
    const scr = this.host.screenOf(_v.set(pp.x, pp.y + 2.0, pp.z));
    if (dmg > 0) {
      if (scr) this.host.ui.floatText(`−${dmg}`, 'damage', scr);
      this.host.playerDamaged(dmg, e.name);
    }
    if (!stalwart) this.host.pushPlayer(e.pushX, e.pushZ);
    if (e.slow > 0 && this.time - this.slowNoteAt > 6) {
      this.slowNoteAt = this.time;
      const s2 = this.host.screenOf(_v.set(pp.x, pp.y + 2.3, pp.z));
      if (s2) this.host.ui.floatText(e.poison ? 'Gift – du wirst langsamer' : 'Verlangsamt', 'info', s2);
    }
  }

  // ───────────── Modelle ─────────────

  /** Distanzgrenze der feinen Stufe in diesem Bild (höchstens `maxFine` sichtbare Kreaturen, die nächsten zuerst) */
  private fineCut(camX: number, camZ: number): number {
    if (this.maxFine <= 0) return -Infinity;
    const lim = this.detailNear + CREATURE_TIER_HYSTERESIS;
    const buf = this.fineD;
    let n = 0;
    for (const v of this.views.values()) {
      if (!v.shown || v.sc.removed || v.sc.marker === 'parley') continue;
      const d = Math.hypot(v.sc.x - camX, v.sc.z - camZ);
      if (d >= lim || n >= buf.length) continue;
      buf[n++] = (v.model.detailTier ?? 1) === 2 ? d * FINE_RANK_BONUS : d;
    }
    return fineDetailCut(buf, n, this.maxFine);
  }

  private syncViews(dt: number): void {
    const sim = this.sim!;
    const cam = this.host.camera;
    cam.getWorldPosition(_v2);
    const camX = _v2.x, camZ = _v2.z;
    cam.updateMatrixWorld();
    _frustum.setFromProjectionMatrix(_pm.multiplyMatrices((cam as THREE.PerspectiveCamera).projectionMatrix, cam.matrixWorldInverse));
    const q = this.host.getSettings().quality ?? 'high';
    if (q !== this.budgetQ) {
      this.budgetQ = q;
      this.budget = figureBudget(qualityProfile(q));
      this.detailNear = qualityProfile(q).characterDetailDistance;
      this.maxFine = qualityProfile(q).characterDetailMax;
    }
    const budget = this.budget;
    let tierSwitches = 0;
    const fineCut = this.fineCut(camX, camZ);
    const pp = this.host.player.position;
    this.frame++;
    // ohne Zwischenarray (sim.creatures legt in jedem Aufruf eines an)
    for (const g of sim.groups) {
      for (const c of g.members) if (!c.removed && !this.views.has(c.uid)) this.createView(c);
    }
    // Map-Iteration verträgt das Entfernen des aktuellen Eintrags (removeView)
    for (const v of this.views.values()) {
      const c = v.sc;
      if (c.removed && v.fade === null) {
        this.removeView(v);
        continue;
      }
      const y0 = this.groundAt(c.x, c.z);
      let sinkY = 0;
      if (v.fade !== null) {
        v.fade -= dt / 1.1;
        if (v.fade <= 0) {
          this.removeView(v);
          continue;
        }
        const k = v.fade;
        v.model.root.scale.setScalar(0.25 + 0.75 * k);
        sinkY = -(1 - k) * 0.5;
      }
      if (c.mode === 'collapsed') sinkY -= c.sink * 0.55;
      // Haltung
      if (c.pose !== v.pose) {
        if (c.pose === 'down') {
          if (c.mode === 'collapsed') v.busyUntil = this.time + v.model.play('death');
          else v.model.setDead(true);
        } else {
          if (v.pose === 'down') v.model.setDead(false);
          v.model.setStatus(c.pose === 'lie' ? 'asleep' : c.pose === 'cower' ? 'frightened' : 'none');
        }
        v.pose = c.pose;
      }
      // Detailstufe nach Entfernung zur Kamera und Sichtkegel
      const d = Math.hypot(c.x - camX, c.z - camZ);
      _sphere.center.set(c.x, y0 + v.model.dims.height * 0.5, c.z);
      _sphere.radius = v.model.dims.height + 3;
      const inView = _frustum.intersectsSphere(_sphere);
      const engaged = v.fade !== null || (c.speed > FAST_SPEED && d < budget.animDistance) || this.time < v.busyUntil;
      const lod = figureLod(d, inView, engaged, budget, _lod);
      const visible = lod.visible;
      if (visible !== v.shown) {
        v.shown = visible;
        v.model.root.visible = visible;
      }
      if (visible) {
        // Detailstufe der Geometrie (LOOK/K): Fein nah bzw. in der Unterhandlung, Fern ab 35 m, mit Hysterese.
        // Höchstens ein Wechsel nach oben je Bild – der erste Wechsel einer Art baut deren Geometrie (einmalig).
        if (v.model.setDetailTier) {
          const cur = v.model.detailTier ?? 1;
          const parley = c.marker === 'parley';
          let want = creatureDetailTier(d, cur, this.detailNear, parley);
          // Feinstufen-Budget: nur die nächsten `characterDetailMax` Kreaturen
          if (want === 2 && !parley && (cur === 2 ? d * FINE_RANK_BONUS : d) > fineCut) want = 1;
          if (want !== cur && (want < cur || tierSwitches++ < 1)) v.model.setDetailTier(want);
        }
        v.model.setShadow?.(lod.castShadow);
        v.lodAcc += dt;
        v.lodFrame++;
        const appear = inView && !v.inView;
        v.inView = inView;
        if (appear || v.lodFrame === 1 || lodDue(this.frame, v.slot, lod.interval)) {
          // Wurzel nur in Aktualisierungsbildern versetzen: dazwischen bleibt das Modell eingefroren
          v.model.root.position.set(c.x, y0 + sinkY, c.z);
          v.model.root.rotation.y = c.yaw;
          let lookAt: THREE.Vector3 | null = null;
          if (c.look === 'player') lookAt = _look.set(pp.x, pp.y + 1.4, pp.z);
          else if (c.look === 'point') lookAt = _look.set(c.lookX, this.groundAt(c.lookX, c.lookZ) + 0.3, c.lookZ);
          v.model.update(Math.min(v.lodAcc, 0.25), { speed: c.speed, running: c.running, combat: c.tense, lookAt });
          v.lodAcc = 0;
        }
      } else v.inView = false;
      // Zeichen über dem Kopf (folgt der Simulation in jedem Bild)
      this.syncMarker(v, dt, y0 + sinkY, visible);
      // Laute: Leerlauf, Schlurfen
      const pd = Math.hypot(c.x - pp.x, c.z - pp.z);
      v.idleT -= dt;
      if (v.idleT <= 0) {
        v.idleT = 7 + this.rng() * 12;
        if (pd < 26 && (c.mode === 'rest' || c.mode === 'calm' || c.mode === 'wary') && c.pose !== 'lie') {
          const voice = CREATURE_VOICE[c.def.model];
          const howl = c.def.traits.includes('howls') && this.rng() < 0.18 && this.isNight();
          this.creatureSound(v, howl ? 'howl' : voice.idle[Math.floor(this.rng() * voice.idle.length)], howl ? 0.9 : 0.45, howl ? 70 : 26);
        }
      }
      const move = CREATURE_VOICE[c.def.model].move;
      if (move && c.speed > 0.6 && pd < 18) {
        v.moveT -= dt;
        if (v.moveT <= 0) {
          v.moveT = c.running ? 0.42 : 0.7;
          this.creatureSound(v, move, c.running ? 0.35 : 0.22, 18);
        }
      }
    }
  }

  private syncMarker(v: View, dt: number, baseY: number, visible: boolean): void {
    const c = v.sc;
    const kind = c.removed || c.mode === 'collapsed' ? 'none' : c.marker;
    if (kind !== v.markerKind) {
      v.markerKind = kind;
      if (kind !== 'none') {
        v.marker.material = markerMaterial(kind);
        v.markerPop = 0;
      }
    }
    v.marker.visible = visible && kind !== 'none';
    if (!v.marker.visible) return;
    v.markerPop = Math.min(1, v.markerPop + dt * 4.5);
    const t = v.markerPop;
    const pop = t < 0.6 ? (t / 0.6) * 1.25 : 1.25 - ((t - 0.6) / 0.4) * 0.25;
    const bob = Math.sin(this.time * 3 + v.bobPhase) * 0.04;
    v.marker.position.set(c.x, baseY + v.model.dims.height + 0.42 + bob, c.z);
    // Aus der Nähe nicht größer werden lassen: sonst verdeckt das Zeichen in engen Gängen das halbe Bild
    const s = 0.34 * pop * Math.min(1, Math.max(0.2, v.marker.position.distanceTo(this.host.camera.position) / 5));
    v.marker.scale.set(s, s, s);
  }

  private createView(c: SimCreature): void {
    const seed = (hashString(c.uid) % 997) / 997;
    const model = createCreatureModel(c.def.model, { seed, shadowProxy: true });
    model.root.position.set(c.x, this.groundAt(c.x, c.z), c.z);
    model.root.rotation.y = c.yaw;
    this.root.add(model.root);
    const marker = createMarkerSprite();
    this.root.add(marker);
    const v: View = {
      sc: c, model, marker, markerKind: 'none', markerPop: 1, pose: 'stand', fade: null,
      idleT: 2 + this.rng() * 10, moveT: 0, lodAcc: 0, lodFrame: 0, busyUntil: 0,
      shown: true, inView: false, slot: this.slotSeq++, bobPhase: hashString(c.uid) % 7,
    };
    if (c.pose === 'down') {
      model.setDead(true);
      v.pose = 'down';
    } else if (c.pose !== 'stand') {
      model.setStatus(c.pose === 'lie' ? 'asleep' : 'frightened');
      v.pose = c.pose;
    }
    model.update(0.016, { speed: 0, running: false, combat: false });
    this.views.set(c.uid, v);
  }

  private removeView(v: View): void {
    this.views.delete(v.sc.uid);
    this.root.remove(v.marker);
    v.model.dispose();
    if (v.model.root.parent) v.model.root.parent.remove(v.model.root);
  }

  private updateWebViews(dt: number): void {
    for (const w of this.webs.values()) {
      if (w.burn === null) continue;
      w.burn += dt;
      const k = Math.max(0, 1 - w.burn / 0.8);
      w.obj.scale.set(k, k * 0.6 + 0.4 * k * k, k);
      if (w.burn >= 0.8) {
        this.root.remove(w.obj);
        disposeWebMesh(w.obj);
        this.webs.delete(w.id);
      }
    }
  }

  private clearViews(): void {
    for (const v of [...this.views.values()]) this.removeView(v);
    for (const w of this.webs.values()) {
      this.root.remove(w.obj);
      disposeWebMesh(w.obj);
    }
    this.webs.clear();
    this.sim?.clear();
  }

  // ───────────── Laute ─────────────

  private creatureSound(v: View, id: CreatureSfxId, volume: number, range = 30): void {
    const voice = CREATURE_VOICE[v.sc.def.model];
    this.sound(id, v.sc.x, v.sc.z, volume * voice.gain, voice.pitch, range);
  }

  /** Positionslaut: Lautstärke nach Entfernung zur Spielfigur, Stereo nach Kamerablick */
  private sound(id: CreatureSfxId, x: number, z: number, volume: number, pitch = 1, range = 30): void {
    const a = this.host.audio;
    if (!a?.creatureSfx) return;
    const pp = this.host.player.position;
    const d = Math.hypot(x - pp.x, z - pp.z);
    const k = Math.max(0, 1 - d / range);
    if (k <= 0.01) return;
    let pan = 0;
    if (d > 0.5) {
      _right.set(1, 0, 0).applyQuaternion(this.host.camera.quaternion);
      _right.y = 0;
      const rl = _right.length() || 1;
      pan = ((x - pp.x) * _right.x + (z - pp.z) * _right.z) / (d * rl);
      pan *= 0.75;
    }
    a.creatureSfx(id, { volume: volume * Math.pow(k, 1.3), pitch, pan });
  }

  private floatAbove(v: View, text: string): void {
    _v.set(v.sc.x, this.groundAt(v.sc.x, v.sc.z) + v.model.dims.height + 0.9, v.sc.z);
    const s = this.host.screenOf(_v);
    if (s) this.host.ui.floatText(text, 'info', s);
  }

  private groundAt(x: number, z: number): number {
    return this.area ? this.area.groundAt(x, z) : 0;
  }

  private isNight(): boolean {
    const s = this.host.getState();
    return s ? isNight(s) : false;
  }

  // ───────────── Schnittstelle fürs Spiel ─────────────

  /** Gefahr 0..1 (nächste jagende Kreatur) und ob die Spielfigur bemerkt/gejagt wird – für HUD, Rast, Stufenaufstieg */
  nearbyThreat(): { danger: number; noticed: boolean } {
    return this.sim ? this.sim.threat() : { danger: 0, noticed: false };
  }

  /** Jagt oder beobachtet eine Kreatur in diesem Umkreis die Spielfigur? (Schlafen/Speichern/Reisen sperren) */
  hostileNear(radius: number): boolean {
    return this.sim ? this.sim.hostileNear(radius) : false;
  }

  /**
   * Wirkung einer Fähigkeit/eines Gegenstands auf Kreaturen. Löst sie eine Gruppe am Bau (SPEC_WELT §4.3),
   * meldet das System `host.groupResolved(encounter, how)` und gibt die Lösung zurück.
   */
  applyEffect(e: CreatureEffect): { affected: number; resolved?: { encounter: string; how: ResolveHow }; burnedWebs: number } {
    if (!this.sim) return { affected: 0, burnedWebs: 0 };
    const out: EffectOutcome = this.sim.applyEffect({ ...e, origin: { x: e.origin.x, z: e.origin.z }, point: e.point ? { x: e.point.x, z: e.point.z } : undefined });
    for (const ev of this.sim.drain()) this.onEvent(ev);
    if (out.resolved) {
      this.departed.add(out.resolved.encounter);
      this.host.groupResolved(out.resolved.encounter, out.resolved.how);
    }
    return { affected: out.affected, resolved: out.resolved, burnedWebs: out.burnedWebs };
  }

  /** Gruppe wurde vom Spiel gelöst (Dialog, Ritus, Unterhandlung) → Abgang bzw. Zusammensinken */
  groupResolved(encounterId: string, how: ResolveHow): void {
    if (!this.sim) return;
    if (this.sim.resolveGroup(encounterId, how)) this.departed.add(encounterId);
  }

  /** Gruppe jagt sofort (Dialog-Effekt alertEncounter, Glockenfalle, gescheiterte Unterhandlung) */
  alertGroup(encounterId: string): boolean {
    return this.sim ? this.sim.alertGroup(encounterId) : false;
  }

  /** Unterhandlungs-Dialog wurde ohne Lösung/Alarm beendet (Gruppe wartet, ansprechbar über parleyTarget) */
  parleyEnded(encounterId: string): void {
    this.sim?.parleyEnded(encounterId);
  }

  /** Ansprechbarer Anführer einer wartenden Unterhandlung in Reichweite (Interaktion „Mit Krummzahn sprechen“) */
  parleyTarget(maxDist = 4.5): { encounter: string; name: string; x: number; z: number } | null {
    const t = this.sim?.parleyTarget(maxDist) ?? null;
    return t ? { encounter: t.encounter, name: t.name, x: t.x, z: t.z } : null;
  }

  /** Unterhandlung auf Wunsch der Spielfigur beginnen (Interaktion) */
  talkTo(encounterId: string): void {
    if (!this.sim?.group(encounterId)) return;
    this.sim.parleyStarted(encounterId);
    this.host.startParley(encounterId);
  }

  /** Tempo-Faktor der Spielfigur (Netz 0,45, Spinnenbiss 0,6) – das Spiel multipliziert seine Geschwindigkeit damit */
  playerSpeedFactor(): number {
    return this.sim ? this.sim.playerSpeedFactor() : 1;
  }

  /** Kreaturen als Hindernisse für die Spielfigur (PlayerEnvironment.obstacles) */
  obstacles(): { x: number; z: number; r: number }[] {
    return this.sim ? this.sim.obstacles() : [];
  }

  /** Ohnmacht: alle Gruppen kehren sofort heim, nichts jagt mehr */
  onPlayerFainted(): void {
    this.sim?.reset();
    this.wasNoticed = false;
    this.heartT = 0;
  }

  /** Kreaturen nahe einem Punkt (z. B. Ritus unterbrechen, Fährtensicht) */
  creaturesNear(x: number, z: number, radius: number): { uid: string; creature: string; mode: string; dist: number }[] {
    if (!this.sim) return [];
    const out: { uid: string; creature: string; mode: string; dist: number }[] = [];
    for (const c of this.sim.creatures) {
      const d = Math.hypot(c.x - x, c.z - z);
      if (d <= radius) out.push({ uid: c.uid, creature: c.def.id, mode: c.mode, dist: d });
    }
    return out.sort((a, b) => a.dist - b.dist);
  }

  /** Mittelpunkte der Gruppen im Bereich (Fährtensicht: nächster Bau/Lager) */
  groupCenters(): { id: string; name: string; x: number; z: number }[] {
    return this.sim ? this.sim.groups.filter((g) => !g.resolved && !g.dismissed).map((g) => ({ id: g.id, name: g.def.name, x: g.cx, z: g.cz })) : [];
  }

  /** Ablenkendes Echo: wandernde Klangpunkte (Darstellung im AbilitySystem) */
  echoPoints(): readonly SimPoint[] {
    return this.sim ? this.sim.echoPoints() : [];
  }

  /** Zustand für Testbühne/Fehlersuche */
  debugList(): CreatureDebugInfo[] {
    if (!this.sim) return [];
    const pp = this.host.player.position;
    return this.sim.creatures.map((c) => ({
      uid: c.uid,
      name: c.name,
      creature: c.def.id,
      mode: c.mode,
      marker: c.marker,
      pose: c.pose,
      x: Math.round(c.x * 100) / 100,
      z: Math.round(c.z * 100) / 100,
      dist: Math.round(Math.hypot(c.x - pp.x, c.z - pp.z) * 100) / 100,
      visible: this.views.get(c.uid)?.model.root.visible ?? false,
    }));
  }

  /** Zahl der Modelle in der Szene */
  get modelCount(): number {
    return this.views.size;
  }

  /** Jagende Kreaturen (für Musik/Stimmung) */
  huntingCount(): number {
    return this.sim ? this.sim.creatures.filter((c) => HUNTING_MODES.includes(c.mode)).length : 0;
  }

  dispose(): void {
    if (this.disposed) return;
    this.clearViews();
    this.sim = null;
    this.disposed = true;
    this.root.parent?.remove(this.root);
    if (this.ownFx) this.fx.dispose();
  }
}

// ───────────────────────────── Hilfen ─────────────────────────────

const CREATURE_KIND: Record<string, CreatureKind> = Object.fromEntries(Object.values(CREATURE_MAP).map((c) => [c.id, c.kind]));

/** Lichtquelle in der Hand aus der Ausrüstung (Fackel in der Nebenhand bzw. Licht > 0) */
export function heldLightOf(state: GameState): 'torch' | 'lantern' | null {
  const eq = state.inventory.equipment;
  if (eq.offHand === 'torch') return 'torch';
  return equipmentTotals(eq).light > 0 ? 'lantern' : null;
}
