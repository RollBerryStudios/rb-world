import * as THREE from 'three';
import { skipHiddenChildMatrices } from './matrixSkip';
import { mulberry32 } from '../core/math';
import { NPCS } from '../data/npcs';
import type { Activity, NavNodeDef, NpcDef } from '../data/types';
import { OFFSTAGE_AREA } from '../data/world';
import { evalAll } from '../systems/conditions';
import { activeEntry } from '../systems/schedule';
import type { GameState } from '../systems/state';
import { CharacterModel } from './character';
import { CHARACTER_TIER_HYSTERESIS, FINE_RANK_BONUS, characterDetailTier, figureBudget, figureLod, fineDetailCut, gateDetailTier, lodDue, type FigureLod, type FigureLodBudget } from './character/lod';
import { setCharacterSurfaceDetail } from './character/materials';
import { enableShadowProxies } from './character/shadowProxy';
import type { GraphicsQuality } from './graphics';
import { qualityProfile } from './quality';
import type { AnimActivity } from './types';
import type { World } from './world';

export interface NpcRuntime {
  def: NpcDef;
  area: string;
  x: number;
  z: number;
  y: number;
  yaw: number;
  /** zuletzt erreichter Navigationsknoten */
  node: string;
  path: string[];
  pathIndex: number;
  targetNode: string;
  activity: Activity;
  walking: boolean;
  /** NPC spricht mit dem Spieler */
  talking: boolean;
  wanderIdx: number;
  wanderTimer: number;
  /**
   * Auf einer Runde (Tagesplan-Eintrag mit `wander`): der zuletzt erreichte Punkt der Runde, sonst ''. Solange er
   * gesetzt ist, gilt die Figur auch unterwegs zwischen zwei Punkten als „auf ihrer Runde“ (siehe `placeOf`).
   */
  roundNode: string;
  waitTimer: number;
  present: boolean;
  model: CharacterModel | null;
  seatY: number;
  /** Animations-LOD: angesammelte Zeit seit der letzten Aktualisierung des Modells */
  animAcc: number;
  /** Bildzähler-Versatz, damit entfernte Figuren nicht alle im selben Bild aktualisiert werden */
  animSlot: number;
  /** Modell im letzten Bild gezeigt bzw. im Bild (für sofortige Aktualisierung beim Auftauchen) */
  shown: boolean;
  inView: boolean;
  /** Schattenwurf angemeldet (World.trackShadowCaster) */
  shadowTracked: boolean;
}

const _look = new THREE.Vector3();
const _camPos = new THREE.Vector3();

/** Vorbau feiner Stufen: Rechenzeit je Bild (ms) – der Aufbau verteilt sich über mehrere Bilder */
const PREBUILD_MS = 3;
/** Vorbau beginnt so viele Meter vor der Feinreichweite (Annäherung) */
const PREBUILD_MARGIN = 6;
/** Bewohner so nah an der Spielfigur bekommen die feine Stufe vorab (möglicher Gesprächspartner, jede Stufe) */
const TALK_PREBUILD_DIST = 4.5;
const _frustum = new THREE.Frustum();
const _pm = new THREE.Matrix4();
const _sphere = new THREE.Sphere();
const _lod: FigureLod = { visible: false, interval: 0, castShadow: false, face: false };

const WALK_SPEED = 1.35;

/**
 * Bewohner: Tagesablauf (Zeitplan → Zielknoten), Wegfindung über den Navigationsgraphen
 * inkl. Türen zwischen Bereichen, Darstellung nur im Bereich des Spielers.
 */
export class NpcManager {
  readonly list: NpcRuntime[] = [];
  private rnd = mulberry32(99);
  private group = new THREE.Group();
  talkingWith: string | null = null;
  /** Wird aufgerufen, wenn ein Bewohner einen Bereich über eine Tür wechselt (Knoten-IDs vorher/nachher) */
  onDoorPass: ((fromNode: string, toNode: string, npc: NpcRuntime) => void) | null = null;

  constructor(private world: World) {
    this.group.name = 'npcs';
    skipHiddenChildMatrices(this.group);
    world.scene.add(this.group);
    // Figuren werfen ihren Schatten über Stellvertreter (Ebene der Schattenkamera; die Welt setzt sie ebenfalls)
    enableShadowProxies((world as { sky?: { sun?: THREE.DirectionalLight } }).sky?.sun);
    // Nur Bewohner, deren Tagesablauf vollständig in dieser Region liegt
    const belongs = (def: NpcDef) => def.schedule.every((e) => !!world.nav.node(e.node) && (e.wander ?? []).every((w) => !!world.nav.node(w)));
    for (const def of NPCS.filter(belongs)) {
      this.list.push({
        def,
        area: OFFSTAGE_AREA,
        x: 0,
        z: 0,
        y: 0,
        yaw: 0,
        node: '',
        path: [],
        pathIndex: 0,
        targetNode: '',
        activity: 'idle',
        walking: false,
        talking: false,
        wanderIdx: 0,
        wanderTimer: 0,
        roundNode: '',
        waitTimer: 0,
        present: true,
        model: null,
        seatY: 0,
        animAcc: 0,
        animSlot: this.list.length,
        shown: false,
        inView: false,
        shadowTracked: false,
      });
    }
  }

  get(id: string): NpcRuntime | undefined {
    return this.list.find((n) => n.def.id === id);
  }

  /** Alle NPCs direkt an ihren aktuellen Planpositionen platzieren (Spielstart, Laden, nach dem Schlafen). */
  snapAll(state: GameState): void {
    for (const n of this.list) {
      n.present = evalAll(state, n.def.presentWhen);
      const { entry } = activeEntry(n.def, state.world.minute, (e) => !e.when || evalAll(state, e.when));
      // Runde: an einem freien Punkt der Runde beginnen (zwei Figuren stehen nie auf demselben Fleck)
      const free = entry.wander?.filter((w) => !this.occupied(w, n)) ?? [];
      const nodeId = entry.wander?.length ? (free.length ? free : entry.wander)[Math.floor(this.rnd() * (free.length || entry.wander.length))] : entry.node;
      const node = this.world.nav.node(nodeId) ?? this.world.nav.node(entry.node);
      if (!node) continue;
      this.placeAt(n, node);
      n.targetNode = entry.wander?.length ? node.id : entry.node;
      n.roundNode = entry.wander?.length ? node.id : '';
      n.activity = entry.activity;
      n.path = [];
      n.walking = false;
      n.talking = false;
      n.wanderTimer = 15 + this.rnd() * 25;
    }
  }

  private placeAt(n: NpcRuntime, node: NavNodeDef): void {
    n.area = node.area;
    n.x = node.pos[0];
    n.z = node.pos[1];
    n.node = node.id;
    n.yaw = node.yaw ?? n.yaw;
    n.seatY = node.y ?? 0;
    n.y = this.groundY(n.area, n.x, n.z) + n.seatY;
  }

  private groundY(area: string, x: number, z: number): number {
    if (area === OFFSTAGE_AREA) return 0;
    if (area === this.world.exteriorId) return this.world.hf.walkHeightAt(x, z);
    return 0;
  }

  private frame = 0;
  private view: THREE.Camera | null = null;
  private highlightId: string | null | undefined = undefined;
  private quality: GraphicsQuality | null = null;
  private budget: FigureLodBudget = figureBudget(qualityProfile('high'));
  /** Feine Geometrie (Finger, Strähnen, Säume …) bis (m) zur Kamera; 0 = nie (außer im Gespräch) */
  private detailNear = qualityProfile('high').characterDetailDistance;
  /** Aufbauten feiner Geometrie, die in diesem Bild noch erlaubt sind (höchstens einer je Bild) */
  private fineBudget = { left: 1 };
  /** Höchstens so viele Bewohner gleichzeitig fein (quality.ts) und die daraus folgende Distanzgrenze dieses Bilds */
  private maxFine = qualityProfile('high').characterDetailMax;
  private fineCut = Infinity;
  private fineD = new Float64Array(64);
  /** Bewohner, dessen feine Stufe gerade vorgebaut wird (Wunsch dieses Bilds) */
  private prebuildReq: NpcRuntime | null = null;
  private prebuildReqD = Infinity;

  /**
   * Qualitätsstufe für das Figuren-LOD (Sichtweite, Animationsrate, Schatten; aus quality.ts).
   * Ohne Aufruf gilt die Stufe der Welt.
   */
  setQuality(q: GraphicsQuality): void {
    this.quality = q;
    this.applyProfile(q);
  }

  /**
   * Budgets der Qualitätsstufe übernehmen. Auch die Reichweite der Oberflächen-Feinstruktur aller Figuren
   * (Poren, Gewebe, Narbung … in character/materials.ts) folgt ihr: Hoch voll, Mittel ≈ 2/3, Niedrig aus.
   */
  private applyProfile(q: GraphicsQuality): void {
    const p = qualityProfile(q);
    this.budget = figureBudget(p);
    this.detailNear = p.characterDetailDistance;
    this.maxFine = p.characterDetailMax;
    setCharacterSurfaceDetail(Math.min(1, p.characterDetailDistance / qualityProfile('high').characterDetailDistance));
  }

  private syncQuality(): void {
    if (this.quality) return;
    // Rückfall: Stufe der Welt (bis das Spiel setQuality aufruft)
    const q = (this.world as unknown as { quality?: GraphicsQuality }).quality;
    const want = q === 'low' || q === 'medium' || q === 'high' || q === 'ultra' ? q : 'high';
    if (this.budgetFor !== want) {
      this.budgetFor = want;
      this.applyProfile(want);
    }
  }
  private budgetFor: GraphicsQuality | null = null;

  /** Augenhöhe der Spielfigur über ihrem Standpunkt – dorthin schauen die Bewohner (Blickkontakt statt Blick auf die Brust) */
  playerEye = 1.5;

  /**
   * @param view Kamera für das Animations-LOD (Figuren außerhalb des Bildes seltener aktualisieren);
   *             ohne Kamera wird nur nach Entfernung abgestuft.
   */
  update(dt: number, state: GameState, playerArea: string, playerPos: THREE.Vector3, simulate: boolean, view?: THREE.Camera): void {
    const minute = state.world.minute;
    this.frame++;
    this.view = view ?? null;
    this.syncQuality();
    this.fineBudget.left = 1;
    if (view) {
      view.updateMatrixWorld();
      _frustum.setFromProjectionMatrix(_pm.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse));
      _camPos.setFromMatrixPosition(view.matrixWorld);
    }
    this.fineCut = this.computeFineCut(playerArea, playerPos);
    this.prebuildReq = null;
    this.prebuildReqD = Infinity;
    for (const n of this.list) {
      const wasPresent = n.present;
      n.present = evalAll(state, n.def.presentWhen);
      if (!n.present) {
        if (wasPresent && n.model) this.hideModel(n);
        continue;
      }
      if (simulate && !n.talking) this.think(n, dt, minute, playerArea, playerPos, state);
      this.render(n, dt, playerArea, playerPos);
    }
    this.runPrebuild(playerArea, playerPos);
  }

  /**
   * Feine Stufen vorbauen, verteilt über mehrere Bilder (höchstens `PREBUILD_MS` je Bild): zuerst für Bewohner, die
   * jetzt fein sein sollten, sonst für den nächsten, der es gleich wird (Annäherung) oder ein möglicher
   * Gesprächspartner ist. So schaltet die Stufe ohne Ruckler um.
   */
  private runPrebuild(playerArea: string, playerPos: THREE.Vector3): void {
    let target = this.prebuildReq;
    if (!target) {
      let best = Infinity;
      const near = this.maxFine > 0 ? this.detailNear * (1 + CHARACTER_TIER_HYSTERESIS) + PREBUILD_MARGIN : 0;
      // nur Bewohner, die nach dem Feinstufen-Budget auch fein würden
      const cut = this.fineCut === Infinity ? Infinity : this.fineCut * 1.15;
      for (const n of this.list) {
        const m = n.model;
        if (!m || !n.shown || !n.present || n.area !== playerArea || m.tierReady(2)) continue;
        const pd = Math.hypot(n.x - playerPos.x, n.z - playerPos.z);
        const d = this.tierDist(n, pd);
        // möglicher Gesprächspartner zählt vor allem anderen
        const score = pd < TALK_PREBUILD_DIST ? pd - 100 : d < near && d <= cut ? d : Infinity;
        if (score < best) {
          best = score;
          target = n;
        }
      }
    }
    target?.model?.prebuildStep(2, PREBUILD_MS);
  }

  private think(n: NpcRuntime, dt: number, minute: number, playerArea: string, playerPos: THREE.Vector3, state: GameState): void {
    // bedingte Einträge (Geschichte verändert den Tageslauf) gegen den Spielstand prüfen
    const { entry } = n.def.schedule.some((e) => e.when) ? activeEntry(n.def, minute, (e) => !e.when || evalAll(state, e.when)) : activeEntry(n.def, minute);
    let target = entry.node;
    // Runde: gilt ab dem ersten erreichten Punkt und endet mit dem Eintrag
    if (!entry.wander?.length || (n.roundNode && !entry.wander.includes(n.roundNode))) n.roundNode = '';
    if (entry.wander?.length && !n.walking && entry.wander.includes(n.node)) n.roundNode = n.node;
    if (entry.wander?.length) {
      const onRound = !!n.targetNode && entry.wander.includes(n.targetNode);
      // die Pause zählt erst am Punkt: Wer unterwegs ist, geht zu Ende (vorher wechselte das Ziel alle 20–50 s auch
      // mitten auf dem Weg – auf langen Runden wie Rhogars Nachtstreife kam nie jemand an)
      if (onRound && !n.walking) n.wanderTimer -= dt;
      if (onRound && (n.walking || n.wanderTimer > 0)) target = n.targetNode;
      else {
        // nächster Punkt: einer, an dem gerade niemand steht und zu dem niemand unterwegs ist
        const start = (n.wanderIdx + 1 + Math.floor(this.rnd() * Math.max(1, entry.wander.length - 1))) % entry.wander.length;
        let pick = -1;
        for (let i = 0; i < entry.wander.length && pick < 0; i++) {
          const j = (start + i) % entry.wander.length;
          if (entry.wander[j] !== n.targetNode && !this.occupied(entry.wander[j], n)) pick = j;
        }
        if (pick >= 0) {
          n.wanderIdx = pick;
          target = entry.wander[pick];
          n.wanderTimer = 20 + this.rnd() * 30;
        } else if (onRound) {
          target = n.targetNode; // alles besetzt: noch einen Augenblick bleiben
          n.wanderTimer = 6;
        } else {
          n.wanderIdx = start;
          target = entry.wander[start];
          n.wanderTimer = 20 + this.rnd() * 30;
        }
      }
    }
    if (target !== n.targetNode) {
      n.targetNode = target;
      const from = n.node || this.world.nav.nearestNode(n.area, n.x, n.z)?.id;
      const path = from ? this.world.nav.findPath(from, target) : null;
      if (path && path.length > 1) {
        n.path = path;
        n.pathIndex = 1;
        n.walking = true;
        n.seatY = 0;
      } else {
        const node = this.world.nav.node(target);
        if (node && (!path || path.length <= 1)) {
          if (path) this.placeAt(n, node); // bereits dort
          else this.placeAt(n, node); // kein Weg gefunden → direkt versetzen (robust)
        }
        n.walking = false;
        n.path = [];
      }
    }
    n.activity = n.walking ? 'idle' : entry.activity;
    if (!n.walking) return;

    // Ausweichen: Spieler direkt im Weg → kurz warten
    if (n.area === playerArea) {
      const dx = playerPos.x - n.x, dz = playerPos.z - n.z;
      const d = Math.hypot(dx, dz);
      const fwd = Math.sin(n.yaw) * dx + Math.cos(n.yaw) * dz;
      if (d < 1.1 && fwd > 0.2) {
        n.waitTimer += dt;
        if (n.waitTimer < 2.5) return;
      } else n.waitTimer = 0;
    }

    const nextId = n.path[n.pathIndex];
    const next = this.world.nav.node(nextId);
    if (!next) {
      n.walking = false;
      return;
    }
    if (next.area !== n.area) {
      // Bereichswechsel (Tür / Haus betreten)
      this.onDoorPass?.(n.node, next.id, n);
      this.placeAt(n, next);
      n.seatY = 0;
      n.y = this.groundY(n.area, n.x, n.z);
      this.advance(n);
      return;
    }
    const dx = next.pos[0] - n.x, dz = next.pos[1] - n.z;
    const dist = Math.hypot(dx, dz);
    const step = WALK_SPEED * dt;
    if (dist <= step + 0.05) {
      n.x = next.pos[0];
      n.z = next.pos[1];
      n.node = next.id;
      this.advance(n);
    } else {
      n.x += (dx / dist) * step;
      n.z += (dz / dist) * step;
      const want = Math.atan2(dx, dz);
      let d = want - n.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      n.yaw += d * Math.min(1, dt * 8);
    }
    n.y = this.groundY(n.area, n.x, n.z);
  }

  private advance(n: NpcRuntime): void {
    n.pathIndex++;
    if (n.pathIndex >= n.path.length) {
      n.walking = false;
      const node = this.world.nav.node(n.path[n.path.length - 1]);
      if (node) this.placeAt(n, node);
      n.path = [];
    }
  }

  /**
   * Darstellung mit Figuren-LOD (character/lod.ts): Nah (< 10 m) und im Gespräch jedes Bild, sonst seltener;
   * außerhalb des Bildes und fern gar nicht; jenseits der Sichtweite ausgeblendet; Schatten nur nah.
   * In übersprungenen Bildern bleiben Pose UND Wurzel stehen – das Modell ist dann eingefroren (keine Matrix-
   * und Knochenberechnung, siehe character/freeze.ts). Die Simulation (Position, Tagesablauf) läuft unabhängig weiter.
   */
  private render(n: NpcRuntime, dt: number, playerArea: string, playerPos: THREE.Vector3): void {
    const dist = Math.hypot(n.x - playerPos.x, n.z - playerPos.z);
    const inArea = n.area === playerArea && n.area !== OFFSTAGE_AREA;
    let inView = true;
    const castNow = n.model ? n.model.castsShadow : true;
    if (inArea && this.view) {
      // mit Schatten etwas großzügiger: auch der Schatten einer Figur knapp außerhalb des Bildes soll mitlaufen
      _sphere.center.set(n.x, n.y + 0.9, n.z);
      _sphere.radius = castNow ? 4 : 1.4;
      inView = _frustum.intersectsSphere(_sphere);
    }
    const lod = figureLod(dist, inView, n.talking, this.budget, _lod);
    if (!inArea || !lod.visible) {
      if (n.model) this.hideModel(n);
      return;
    }
    if (!n.model) this.createModel(n);
    const m = n.model!;
    n.animAcc += dt;
    // Gerade erst sichtbar geworden oder ins Bild gekommen → sofort aktualisieren
    const appear = !n.shown || (inView && !n.inView);
    n.inView = inView;
    if (!n.shown) {
      n.shown = true;
      m.root.visible = true;
    }
    this.setShadow(n, lod.castShadow);
    this.chooseTier(n, m, dist);
    if (!appear && !lodDue(this.frame, n.animSlot, lod.interval)) return;
    const every = Math.max(1, lod.interval);
    const step = Math.min(n.animAcc, every > 1 || appear ? 0.25 : 0.1);
    n.animAcc = 0;
    m.root.position.set(n.x, n.y, n.z);
    m.root.rotation.y = n.yaw;
    let activity: AnimActivity = n.walking ? 'idle' : n.activity;
    if (n.talking) activity = n.seatY > 0.2 ? n.activity : 'talk';
    m.seatHeight = n.seatY;
    m.faceDetail = lod.face;
    const look = dist < 4 && !n.walking && n.activity !== 'sleep' ? _look.set(playerPos.x, playerPos.y + this.playerEye, playerPos.z) : null;
    m.update(step, {
      speed: n.walking && n.waitTimer < 0.05 ? WALK_SPEED : 0,
      running: false,
      airborne: false,
      activity,
      lookAt: look,
    });
  }

  /**
   * Geometrie-Detailstufe (character/lod.ts): Fein bis `characterDetailDistance` zur Kamera, Fern ab ≈ 35 m, mit
   * Hysterese; der Gesprächspartner ist immer fein. Höchstens ein Aufbau einer feinen Stufe je Bild – weitere
   * Figuren wechseln in den folgenden Bildern (zwischengespeicherte feine Stufen tauschen sofort).
   */
  private chooseTier(n: NpcRuntime, m: CharacterModel, playerDist: number): void {
    const d = this.tierDist(n, playerDist);
    const cur = m.detailTier;
    // Feinstufen-Budget: nur die nächsten `characterDetailMax` Bewohner (der Gesprächspartner immer)
    const rankD = cur === 2 ? d * FINE_RANK_BONUS : d;
    const maxTier = n.talking || rankD <= this.fineCut ? 2 : 1;
    let want = characterDetailTier(d, cur, this.detailNear, n.talking ? 2 : null, maxTier);
    if (want === 2 && cur !== 2 && !n.talking && !m.tierReady(2)) {
      // erst vorbauen (über mehrere Bilder verteilt), dann ohne Ruckler umschalten; bis dahin mittlere Stufe
      if (d < this.prebuildReqD) {
        this.prebuildReq = n;
        this.prebuildReqD = d;
      }
      want = 1;
    }
    const t = gateDetailTier(want, cur, m.tierReady(2), n.talking, this.fineBudget);
    if (t !== cur) m.setDetailTier(t);
  }

  /** Abstand für die Stufenwahl: zur Kamera, ohne Kamera zur Spielfigur */
  private tierDist(n: NpcRuntime, playerDist: number): number {
    return this.view ? Math.hypot(n.x - _camPos.x, n.y + 1 - _camPos.y, n.z - _camPos.z) : playerDist;
  }

  /**
   * Distanzgrenze für die feine Stufe in diesem Bild: Kandidaten sind sichtbare Bewohner im Bereich der Spielfigur
   * innerhalb der Feinreichweite (ohne Gesprächspartner); bereits feine bekommen einen Rangbonus.
   */
  private computeFineCut(playerArea: string, playerPos: THREE.Vector3): number {
    if (this.maxFine <= 0) return -Infinity;
    const lim = this.detailNear * (1 + CHARACTER_TIER_HYSTERESIS);
    const buf = this.fineD;
    let c = 0;
    for (const n of this.list) {
      const m = n.model;
      if (!m || !n.shown || !n.present || n.talking || n.area !== playerArea) continue;
      const d = this.tierDist(n, Math.hypot(n.x - playerPos.x, n.z - playerPos.z));
      if (d >= lim || c >= buf.length) continue;
      buf[c++] = m.detailTier === 2 ? d * FINE_RANK_BONUS : d;
    }
    return fineDetailCut(buf, c, this.maxFine);
  }

  /** Modell ausblenden (Simulation läuft weiter); Schattenanmeldung lösen */
  private hideModel(n: NpcRuntime): void {
    const m = n.model;
    if (!m) return;
    if (n.shown) {
      n.shown = false;
      m.root.visible = false;
    }
    n.inView = false;
    this.setShadow(n, false);
  }

  /** Schattenwurf nach Detailstufe; nur schattenwerfende Figuren lösen das Neuzeichnen der Schattenkarte aus */
  private setShadow(n: NpcRuntime, on: boolean): void {
    const m = n.model;
    if (!m) return;
    m.setShadow(on);
    if (on !== n.shadowTracked) {
      n.shadowTracked = on;
      if (on) this.world.trackShadowCaster(m.root);
      else this.world.untrackShadowCaster(m.root);
    }
  }

  private createModel(n: NpcRuntime): void {
    n.model = new CharacterModel(n.def.appearance, n.def.equipment, { castShadow: true, shadowProxy: true });
    n.model.root.userData.npcId = n.def.id;
    n.model.root.visible = false;
    n.shown = false;
    n.inView = false;
    this.group.add(n.model.root);
    // Schatten werfen (und die Schattenkarte auffrischen) nur sichtbare, nahe Figuren – siehe setShadow
    n.model.setShadow(false);
    n.shadowTracked = false;
    if (this.highlightId) n.model.setHighlight(n.def.id === this.highlightId);
  }

  /**
   * Alle Bewohner-Modelle vorab bauen (beim Laden, vor `World.precompile`) – sonst entsteht das Modell erst,
   * wenn die Figur in Sichtweite kommt (Ruckler durch Aufbau + Shader).
   */
  prewarm(): void {
    for (const n of this.list) if (!n.model) this.createModel(n);
  }

  /** Hilfsnetz zum Vorkompilieren der anderen Materialvariante (siehe CharacterModel.warmupMesh) */
  warmupMesh(): THREE.SkinnedMesh | null {
    for (const n of this.list) if (n.model) return n.model.warmupMesh();
    return null;
  }

  /** Figuren, die sich im Sitzen jemandem zugewandt haben (drehen sich nach dem Gespräch zurück) */
  private turned = new Set<string>();

  /** Gespräch beginnen: NPC bleibt stehen und wendet sich dem Spieler zu */
  beginTalk(id: string, playerPos: THREE.Vector3): void {
    const n = this.get(id);
    if (!n) return;
    n.talking = true;
    this.talkingWith = id;
    // wer unterwegs angesprochen wird, bleibt stehen und dreht sich um (danach geht er weiter und blickt wieder
    // in Gehrichtung); `turnTo` lässt Gehende sonst in Ruhe, damit Vorübergehende sich in Szenen nicht mitdrehen
    if (n.walking) n.yaw = Math.atan2(playerPos.x - n.x, playerPos.z - n.z);
    else this.turnTo(id, playerPos);
  }

  /** Steht dort schon jemand – oder ist jemand dorthin unterwegs? (Runden weichen besetzten Punkten aus) */
  private occupied(nodeId: string, self: NpcRuntime): boolean {
    const node = this.world.nav.node(nodeId);
    if (!node) return false;
    for (const o of this.list) {
      if (o === self || !o.present || o.area !== node.area) continue;
      if (o.targetNode === nodeId) return true;
      if (!o.walking && Math.hypot(o.x - node.pos[0], o.z - node.pos[1]) < 0.9) return true;
    }
    return false;
  }

  /**
   * Ort einer Figur für Gesprächs- und Zurufbedingungen (`npcAt`, `BarkDef.at`): der Knoten, an dem sie steht. Unterwegs
   * `null` – außer auf einer Runde (`wander`): Dort zählt der zuletzt erreichte Punkt der Runde, denn „Ich drehe gerade
   * meine Runde über den Markt“ stimmt auch zwischen zwei Punkten.
   */
  placeOf(n: NpcRuntime): string | null {
    if (!n.walking) return n.node || null;
    return n.roundNode || null;
  }

  /**
   * Figur wendet sich jemandem zu (Gesprächsbeginn; Sprecher in Szenen mit mehreren). Schlafende nicht, Sitzende nur
   * auf Sitzen ohne Lehne (`swivel`, z. B. die Klötze am Lagerfeuer) – am Tisch bleibt man zum Tisch gewandt.
   */
  turnTo(id: string, pos: THREE.Vector3): void {
    const n = this.get(id);
    if (!n || n.activity === 'sleep' || n.walking) return;
    if (n.seatY >= 0.2 && !this.world.nav.node(n.node)?.swivel) return;
    n.yaw = Math.atan2(pos.x - n.x, pos.z - n.z);
    if (n.seatY >= 0.2) this.turned.add(id);
  }

  endTalk(): void {
    for (const n of this.list) n.talking = false;
    this.talkingWith = null;
    // wer sich im Sitzen umgedreht hat, wendet sich wieder dem Feuer zu
    for (const id of this.turned) {
      const n = this.get(id);
      const yaw = n && !n.walking ? this.world.nav.node(n.node)?.yaw : undefined;
      if (n && yaw !== undefined) n.yaw = yaw;
    }
    this.turned.clear();
  }

  /** NPCs im Bereich (für Interaktion/Kollision) */
  inArea(area: string): NpcRuntime[] {
    return this.list.filter((n) => n.present && n.area === area);
  }

  headPosition(n: NpcRuntime, out: THREE.Vector3): THREE.Vector3 {
    const h = n.model?.dims.eyeHeight ?? 1.6;
    return out.set(n.x, n.y + (n.activity === 'sleep' && !n.walking ? 0.3 : h), n.z);
  }

  setHighlight(id: string | null): void {
    // nur bei Änderung (wird vom Spiel in jedem Bild aufgerufen)
    if (id === this.highlightId) return;
    this.highlightId = id;
    for (const n of this.list) n.model?.setHighlight(n.def.id === id);
  }
}
