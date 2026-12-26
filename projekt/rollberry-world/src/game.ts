import * as THREE from 'three';
import { CONFIG } from './config';
import { clamp, formatTime } from './core/math';
import { DIALOG_MAP } from './data/dialogs';
import { getItem, ITEM_MAP, OUTFITS } from './data/items';
import { MERCHANT_MAP } from './data/merchants';
import { NPC_MAP, NPCS } from './data/npcs';
import { QUEST_MAP, QUESTS, START_QUEST } from './data/quests';
import { defaultAppearance, RACE_MAP, raceLabel } from './data/races';
import type { Appearance, BuildingDef, EquipSlot, EquipmentMap, ItemStack, LockDef, PortalDef, RaceId, ServiceKind, SpecialDef, TrapDef, WalkTrigger } from './data/types';
import { toLocal as walkLocal } from './world/walk';
import { OFFSTAGE_AREA, REGIONS, regionOfArea, START_REGION } from './data/world';
import { EXTERIOR } from './data/world/eichenfurt/exterior';
import { FAINT_SPAWN, TAVERN_BED_SPAWN } from './data/world/eichenfurt/interiors';
import { doorPoint } from './data/world/geometry';
import { AudioEngine, type MusicMood, type SfxId } from './engine/audio';
import { ThirdPersonCamera } from './engine/camera';
import { CreatorStudio } from './engine/creatorStudio';
import { GamepadInput } from './engine/gamepad';
import { Graphics, type RenderDemand } from './engine/graphics';
import { Input } from './engine/input';
import { InteractionSystem, type Interactable } from './engine/interaction';
import { NpcManager, type NpcRuntime } from './engine/npcs';
import { PlayerController } from './engine/player';
import type { LightAnchor } from './engine/types';
import { World, type AreaRuntime } from './engine/world';
import { playerDetailTier } from './engine/character/lod';
import { setCharacterAmbient, setCharacterFill, setCharacterGlintLight } from './engine/character/materials';
import { setFigureWind } from './engine/character/swing';
import { faceKeyIntensity } from './engine/faceLight';
import { lowerQuality, qualityProfile, QUALITY_NAME } from './engine/quality';
import { autoQualityInfo, loadSettings, saveSettings, DEFAULT_SETTINGS, sanitizeSettings, setAutoQuality } from './settings';
import { evalAll, getFlag, isFlagSet, locationFlag, setDialogScene, setFlag } from './systems/conditions';
import { applyEffects, chooseOption, genderForm, performService, startDialog, type DialogServices, type DialogView } from './systems/dialog';
import {
  canDropOrSell,
  chestContents,
  countItem,
  dropItem,
  equipItem,
  isOverloaded,
  openChest,
  hasTool,
  ownedCount,
  pickUpDropped,
  removeItem,
  takeAllFromChest,
  takeFromChest,
  takePickup,
  unequipSlot,
  usedSlots,
  useItem,
} from './systems/inventory';
import { createNewGame, DEFAULT_HERO, generateId } from './systems/newgame';
import { formatBenchReport, GpuTimer, msStats, runBenchScenes, type BenchHost, type BenchOptions, type BenchReport, type BenchToggle, type Measurement } from './engine/perf/benchmark';
import { probeGpu } from './engine/perf/gpu';
import { HINT_GAP_SEC, nextHint, type HintContext } from './systems/hints';
import { compassLocations, nearFade } from './systems/hudLogic';
import { InstanceGuard } from './instanceGuard';
import { sections } from './engine/perf/sections';
import { objectiveProgress, startQuest, updateQuests, type QuestEvent } from './systems/quests';
import { deserializeSave, SaveStore, serializeSave, type KeyValueStorage, type SlotId } from './systems/save';
import type { ActionResult, GameState } from './systems/state';
import { capacityOf, computeStats } from './systems/stats';
import { advanceTime, nightFactorAt, sleepUntil } from './systems/time';
import { clearDailyFlags } from './data/dialogs/hurdles';
import { groupOutcomeEffects } from './data/world/eichenfurt/encounters';
import { resolveQuestMarker } from './data/questMarkers';
import {
  applyLevelUp,
  applySetup,
  classNameOf,
  heroPreview,
  heroSheet,
  levelUpPreview,
  levelUpReady,
  luckyCoins,
  maxHpOf,
  protectionOf,
  validateHero,
  xpBounds,
} from './rules/hero';
import {
  areaKindOf,
  canDisarmTrap,
  canFindHidden,
  chestLock,
  completeWorldAction,
  disarmTrap,
  hiddenRevealed,
  isUnlocked,
  lockOptions,
  markFound,
  openLock,
  spotTrap,
  trapDetects,
  triggerTrap,
  worldAction,
} from './rules/requirements';
import { groupDef, markParley, refreshRespawns } from './rules/groups';
import { CreatureSystem, type CreatureHost } from './engine/creatures';
import { AbilitySystem, type AbilityHost } from './engine/abilities';
import { CombatFx } from './engine/fx';
import { DialogDirector, dialogViewHints } from './engine/dialogCamera';
import { CHRONICLE_READABLE, MAIN_QUEST, chronicleText, chronicleWritten } from './systems/chronicle';
import { actionForCode, activeKeymap, keyOf, setActiveKeymap, setKeyLayout } from './systems/keymap';
import { setDialogPhaseListener, type DialogViewCine } from './ui/dialog';
import { groundWet } from './engine/nature/ground_decals';
import { AmbientLife, BarkSystem, WeatherLook, WeatherSystem, WetSurfaces, breathChill, weatherSeed } from './engine/ambient';
import { natureUniforms } from './engine/nature/uniforms';
import { BarkLayer } from './ui/barks';
import type { ResolveHow } from './data/types';
import { PerfProbe } from './engine/perf';
import { buy as tradeBuy, ensureMerchant, markupModifiers, merchantOffers, sell as tradeSell, sellableItems } from './systems/trade';
import type { DialogViewUI, HeroSheetUI, HudData, LevelUpChoice, LevelUpUI, MapInfo, NewCharacterHero, PersonUI, QuestUI, Settings, UIController, UIGameApi } from './ui/api';

type Mode = 'loading' | 'menu' | 'creator' | 'playing';

const BLADES = new Set(['dagger', 'sword_short', 'sword_long', 'axe_hand', 'sickle']);
const RUNE_ORDER = ['moon', 'river', 'oak'];
const ok = (message?: string): ActionResult => ({ ok: true, message });
const fail = (reason: string): ActionResult => ({ ok: false, reason });
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Portale mit begehbarem Übergang (Treppen, Schächte) */
const WALK_PORTALS: PortalDef[] = REGIONS.flatMap((r) => r.portals).filter((p) => !!p.walk);

function safeStorage(): KeyValueStorage {
  try {
    const k = '__eichenfurt_test__';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return localStorage;
  } catch {
    const m = new Map<string, string>();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
  }
}

/**
 * Hauptklasse: verbindet Darstellung, Eingabe, Spielfigur, Kamera, Welt, Bewohner, Interaktionen,
 * Spiellogik (Inventar, Handel, Dialoge, Quests, Zeit) und Speicherung. Implementiert die UI-Schnittstelle.
 */
/** Umkreis (m²), in dem Interaktionsziele je Bild geprüft werden (Hover-Strahl 30 m ab Kamera, Kamera ≤ 8 m hinter der Figur) */
/** Kurznamen der Anlaufstellen auf der Karte (immer sichtbar, nicht nur beim Überfahren) */
const MAP_SERVICE_LABEL: Record<string, string> = {
  tavern: 'Taverne',
  store: 'Laden',
  smithy: 'Schmiede',
  herbalist: 'Kräuterstube',
  temple: 'Tempel',
  townhall: 'Rathaus',
  mill: 'Mühle',
};

const INTERACT_SCAN_R2 = 40 * 40;

/** Völker, deren Gesicht in der Völkerwahl eine Frau zeigt (gemischtes Bild) */
const RACE_FACE_F: ReadonlySet<RaceId> = new Set<RaceId>(['high_elf', 'halfling', 'half_elf', 'tiefling']);

/** Leistungstest „Markt“: am Südrand des Marktplatzes, Blick über Brunnen und Stände nach Norden (x, z, Blickrichtung) */
const MARKET_VIEW: [number, number, number] = [-3, 11, Math.PI * 0.94];

/**
 * Leistungstest: `renderBufferDirect` (ein Zeichenaufruf samt Programm-/Uniform-Wechsel) zeitlich aufschlüsseln –
 * nach Materialwechsel ja/nein, Schattenkarte ja/nein. Ergebnis über `sections` (ms je Bild, Zähler als „#…“).
 */
function wrapDrawProfiler(renderer: THREE.WebGLRenderer): () => void {
  const r = renderer as unknown as { renderBufferDirect: (...a: unknown[]) => void };
  const orig = r.renderBufferDirect;
  let lastMat: unknown = null;
  r.renderBufferDirect = function (this: unknown, ...a: unknown[]) {
    const cam = a[0] as THREE.Camera;
    const mat = a[3];
    // Schattenkarten-Ziele benennt three „<Licht>.shadowMap“
    const rt = renderer.getRenderTarget();
    const shadow = !!rt && !!(cam as THREE.OrthographicCamera).isOrthographicCamera && /shadowMap$/.test(rt.texture?.name ?? '');
    const sw = mat !== lastMat;
    lastMat = mat;
    const t = performance.now();
    orig.apply(this, a);
    const k = `${shadow ? 'aufruf.schatten' : 'aufruf'}${sw ? '.wechsel' : '.gleich'}`;
    sections.add(k, performance.now() - t);
    sections.add(`#${k}`, 1);
  };
  return () => {
    r.renderBufferDirect = orig;
  };
}

/** Porträtlicht im Gespräch („Ultra“): Grundstärke des Seitenlichts und Abzug am Grundlicht der Figuren */
const PORTRAIT_KEY = 2.8;
const PORTRAIT_SHADE = 0.68;

export class Game implements UIGameApi {
  readonly version = '3.5.0';
  private graphics: Graphics;
  private input: Input;
  private audio = new AudioEngine();
  private world!: World;
  private npcs!: NpcManager;
  /** Geladene Regionen (jede mit eigener Szene, Welt und Bewohnern) */
  private regions = new Map<string, { world: World; npcs: NpcManager }>();
  private interaction: InteractionSystem;
  private cam: ThirdPersonCamera;
  private studio = new CreatorStudio();
  /** Controller: sendet Tastendrücke, der rechte Stick dreht die Kamera */
  private pad = new GamepadInput();
  private padClock = 0;
  private padLook = { dx: 0, dy: 0 };
  /** Standbild der Spielfigur für die Oberfläche (Inventar und Held: ganze Figur, freigestellt) */
  private portraitBody: HTMLCanvasElement | null = null;
  /** Standbilder neu aufnehmen (nach Laden, Ausrüsten, Ablegen) */
  private portraitDirty = true;
  private player: PlayerController | null = null;
  private state: GameState | null = null;
  /** Hintergrundzustand für das Hauptmenü (wird nie gespeichert) */
  private menuState: GameState;
  private settings: Settings;
  private store = new SaveStore(safeStorage());
  private mode: Mode = 'loading';
  private clock = performance.now();
  private elapsed = 0;

  // Spielablauf
  private dialog: DialogView | null = null;
  private pendingAfterDialog: (() => void) | null = null;
  /** Gruppe, die nach dem Dialog jagt */
  private pendingAlert: string | null = null;
  /** Zeitpunkt des letzten Schadens (Treffer-Effekte) */
  private lastHurt = -99;
  /** Sprecher einer Unterhandlung (kein NPC) */
  private parley: { encounter: string; speaker: string; title: string } | null = null;
  private tradeMerchant: string | null = null;
  private containerOpen = false;
  private modalOpen = false;
  private transitioning = false;
  private runeProgress: string[] = [];
  private tracked: string | null = null;
  private exhausted = false;
  private jumpQueued = false;
  private autosaveTimer = 0;
  private lastAutosave = -999;
  /** Leistungstest läuft (kein Speichern, Figuren/Kamera steuerbar) */
  private benchRunning = false;
  private benchMotion = false;
  private benchHideFigures = false;
  /** Zeitpunkt (ms seit Seitenstart), zu dem das Hauptmenü bereit war */
  private menuReadyMs: number | null = null;
  /** Zeitpunkte der Ladeabschnitte (ms seit Seitenstart) */
  private readonly loadTrace: { t: number; label: string }[] = [];
  /** Begründung, falls dieser Start abgesichert läuft (siehe launchGuard.ts), sonst null */
  safeStart: string | null = null;
  /** Hauptmenü erstmals bereit (Startmarkierung) */
  onMenuReady: (() => void) | null = null;
  /** nur ein spielender Tab (siehe instanceGuard.ts) */
  private readonly instance = new InstanceGuard();
  /** ein anderer Tab spielt – hier wird nichts mehr automatisch gespeichert */
  private yielded = false;
  private lastErrorNote = -Infinity;
  private hudTimer = 0;
  private discoverTimer = 0;
  /** Hinweise beim ersten Mal (systems/hints.ts) */
  private hintTimer = 0;
  /** Spielstand, zu dem beim nächsten gezeichneten Bild ein Vorschaubild entsteht */
  private thumbPending: SlotId | null = null;
  /** Rennen eingeschaltet (nur mit Einstellung „Rennen umschalten“) */
  private runToggled = false;
  private lastHintAt = -Infinity;
  private worldEnteredAt = 0;
  private promptState: { visible: boolean; locked: boolean } = { visible: false, locked: false };
  private ambienceTimer = 0;
  private edgeNoticeTimer = 0;
  private fpsAcc = { frames: 0, time: 0, fps: 60 };
  /** Sperrzeit nach einem Übergang (kein sofortiges Zurückwechseln) */
  private walkCooldown = 0;
  /** Messsonde (nur Zahlen, keine Wirkung): Bildabstand, Update- und Renderzeit der letzten Bilder */
  private perfProbe = new PerfProbe(600);
  private interactables: Interactable[] = [];
  private interactablesArea = '';
  private menuCamAngle = 0;
  private ambience = { forest: 0, river: 0 };
  /** Kreaturen und Fähigkeiten (Laufzeit) */
  private creatures: CreatureSystem | null = null;
  private abilities: AbilitySystem | null = null;
  private fx: CombatFx | null = null;
  /** Zurückstoßen der Spielfigur durch Kreaturen (weich über kurze Zeit) */
  private push = { x: 0, z: 0, t: 0 };
  private lastHurtNotice = -99;
  private playerRunning = false;
  /** Filmische Gesprächsregie (Kamera, Mimik, Gesten) */
  private director = new DialogDirector({ cinematic: true });
  /** Figur, auf die die Gesprächskamera gerade gerichtet ist (wechselt in Szenen mit mehreren Sprechern) */
  private dialogCamNpc: string | null = null;
  /** Lebendige Welt: Wetter, Tierleben, Zurufe */
  private weather = new WeatherSystem();
  private ambientLife: AmbientLife | null = null;
  private wLook: WeatherLook | null = null;
  private wet: WetSurfaces | null = null;
  private barks = new BarkSystem();
  private barkLayer: BarkLayer | null = null;
  private readonly tmpHead = new THREE.Vector3();
  private lastTalkNpc: string | null = null;
  private readonly tmpProj = new THREE.Vector3();
  private readonly tmpLantern = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpKey = new THREE.Vector3();
  private canvasRect: DOMRect | null = null;
  private canvasRectAt = -1;
  /** Schleichen (Taste X) */
  private sneaking = false;
  private heroTimer = 0;
  /** Laufende asynchrone Probe (sperrt Eingaben) */
  private busy = false;

  constructor(private canvas: HTMLCanvasElement, private uiRoot: HTMLElement, private ui: UIController) {
    this.graphics = new Graphics(canvas);
    this.settings = loadSettings();
    // Automatische Qualität: Graphics meldet eine niedrigere Stufe, wenn selbst die kleinste Auflösung nicht reicht
    // bzw. eine höhere, wenn die Grafikkarte nachweislich viel Reserve hat (nur mit GPU-Zeitmessung, bis zur Obergrenze)
    this.graphics.autoCeiling = autoQualityInfo()?.ceiling ?? 'high';
    this.graphics.onAutoQuality = (q, dir) => {
      setAutoQuality(q, dir === 'up' ? 'Genug Leistungsreserve gemessen – automatisch angehoben' : 'Bildrate zu niedrig – automatisch gesenkt');
      if (!this.settings.autoQuality) return;
      this.updateSettings({ quality: q });
      const name = QUALITY_NAME[q];
      this.ui.notify(dir === 'up' ? `Grafik automatisch auf „${name}“ angehoben.` : `Grafik automatisch auf „${name}“ gesenkt.`, 'info');
    };
    this.installRobustness();
    this.input = new Input(canvas, { keydown: (e) => this.onKey(e), click: () => this.onClick() });
    this.interaction = new InteractionSystem(new THREE.Scene());
    this.cam = new ThirdPersonCamera(this.graphics.camera);
    this.menuState = createNewGame({ name: 'Menü', appearance: defaultAppearance('human'), outfitId: 'traveler', id: 'menu' });
    this.menuState.world.minute = 17.6 * 60;
    const unlock = () => {
      this.audio.init();
      this.applyAudioSettings();
    };
    window.addEventListener('pointerdown', unlock, { capture: true });
    window.addEventListener('keydown', unlock, { capture: true });
    document.addEventListener('visibilitychange', () => (document.hidden ? this.audio.suspend() : this.audio.resume()));
    (window as unknown as { __game: Game }).__game = this;
    setDialogPhaseListener((ph) => this.director.onPhase(ph));
  }

  // ───────────────────────────── Start ─────────────────────────────

  async start(): Promise<void> {
    this.listenForBenchRequests();
    this.ui.mount(this.uiRoot, this);
    // Ladeabschnitte mitschreiben (Leistungstest: wohin geht die Ladezeit auf fremder Hardware?)
    const mark = (t: string) => this.loadTrace.push({ t: Math.round(performance.now()), label: t });
    mark('Start');
    this.ui.showLoading(0.02, 'Das Tal von Eichenfurt erwacht …');
    let safeNote: string | null = null;
    if (this.safeStart) {
      // abgesichert: eine Stufe niedriger, ohne MSAA, dynamische Auflösung an (dauerhaft – in den Einstellungen änderbar)
      const q = lowerQuality(this.settings.quality);
      if (this.settings.autoQuality) setAutoQuality(q, 'Sicherer Start nach unerwartetem Ende', q);
      this.settings = sanitizeSettings({ ...this.settings, quality: q, msaa: false, adaptiveResolution: true });
      saveSettings(this.settings);
      const name = QUALITY_NAME[q];
      safeNote = `${this.safeStart}. Die Grafik startet vorsichtshalber auf „${name}“ – unter Einstellungen änderbar.`;
    }
    this.applyGraphicsSettings();
    // Tastaturlayout für die Beschriftung der Tasten (soweit der Browser es verrät): z. B. KeyY → „Z“ auf QWERTZ
    try {
      const kb = (navigator as Navigator & { keyboard?: { getLayoutMap?: () => Promise<Iterable<[string, string]>> } }).keyboard;
      void kb?.getLayoutMap?.().then((m) => setKeyLayout(Object.fromEntries(m))).catch(() => undefined);
    } catch {
      /* ohne Layout-Karte gelten die Standardbeschriftungen */
    }
    await this.switchRegion(START_REGION.id, (p, t) => {
      mark(t);
      this.ui.showLoading(p, t);
    });
    mark('Welt bereit');
    this.world.syncState(this.menuState);
    this.npcs.snapAll(this.menuState);
    this.createHeroRuntime();
    this.createAmbient();
    mark('Umgebung');
    this.ui.showLoading(1, 'Bereit.');
    this.mode = 'menu';
    this.ui.hideLoading();
    this.ui.showMainMenu();
    this.menuReadyMs = performance.now();
    this.onMenuReady?.();
    if (safeNote) this.ui.notify(safeNote, 'warning');
    this.audio.setMusic('menu');
    this.loop();
  }

  /**
   * Aktiviert eine Region; baut sie beim ersten Betreten (mit Ladeanzeige).
   * Spielfigur, Interaktionsmarkierung und Laternenlicht wandern in die Szene der Region.
   */
  private async switchRegion(regionId: string, progress?: (p: number, t: string) => void): Promise<void> {
    let entry = this.regions.get(regionId);
    if (!entry) {
      const region = REGIONS.find((r) => r.id === regionId);
      if (!region) throw new Error(`Unbekannte Region ${regionId}`);
      const showOwn = !progress;
      const report = progress ?? ((p: number, t: string) => this.ui.showLoading(p, t));
      if (showOwn) report(0.02, `Reise nach ${region.name} …`);
      const world = new World(this.graphics.renderer, region, this.settings.quality);
      await world.build(report);
      const npcs = new NpcManager(world);
      npcs.setQuality(this.settings.quality);
      npcs.onDoorPass = (from, to, n) => this.npcDoorPass(world, from, to, n);
      npcs.prewarm();
      world.setActiveArea(world.exteriorId);
      // Shader vorkompilieren (vermeidet Ruckler beim ersten Bild und bei Tag/Nacht-/Raumwechseln)
      report(0.95, 'Die Lichter werden entzündet …');
      // beide Materialvarianten der Figuren (fein und vereinfacht) übersetzen: kein Ruckler beim ersten Stufenwechsel
      const warm = npcs.warmupMesh();
      const extra: THREE.Object3D[] = this.player ? [this.player.model.root] : [];
      if (warm) extra.push(warm);
      await world.precompile(this.graphics.renderer, this.graphics.camera, extra, this.graphics.post.compileTarget());
      if (warm) warm.removeFromParent();
      this.graphics.post.compile();
      entry = { world, npcs };
      this.regions.set(regionId, entry);
      if (showOwn) this.ui.hideLoading();
    }
    this.world = entry.world;
    this.graphics.sceneChanged();
    this.npcs = entry.npcs;
    this.interaction.attach(this.world.scene);
    if (this.player) {
      this.world.scene.add(this.player.model.root);
      this.world.trackShadowCaster(this.player.model.root);
    }
    this.interactablesArea = '';
  }

  /** Bewohner geht durch eine Tür: Tür kurz öffnen und – wenn der Spieler nahe ist – Türgeräusch */
  private npcDoorPass(world: World, from: string, to: string, n: NpcRuntime): void {
    const outNode = [from, to].find((id) => id.startsWith('door.') && id.endsWith('.out'));
    const inNode = [from, to].find((id) => id.startsWith('door.') && id.endsWith('.in'));
    const buildingId = outNode?.slice(5, -4);
    if (buildingId && world.peekArea(world.exteriorId)?.built.doors[buildingId]) {
      void world.animateDoor(world.exteriorId, buildingId, true).then(() => setTimeout(() => void world.animateDoor(world.exteriorId, buildingId, false), 900));
    }
    if (inNode) {
      const interiorArea = world.region.navNodes.find((x) => x.id === inNode)?.area;
      if (interiorArea && world.peekArea(interiorArea)?.built.doors.exit) {
        void world.animateDoor(interiorArea, 'exit', true).then(() => setTimeout(() => void world.animateDoor(interiorArea, 'exit', false), 900));
      }
    }
    const p = this.player;
    if (p && this.world === world && (world.activeId === n.area || [from, to].some((id) => world.nav.node(id)?.area === world.activeId))) {
      const node = world.nav.node(world.activeId === world.exteriorId ? (outNode ?? from) : (inNode ?? to));
      if (node && Math.hypot(node.pos[0] - p.position.x, node.pos[1] - p.position.z) < 14) this.audio.play('door_open', { volume: 0.45 });
    }
  }

  /** Teleportiert die Figur – auch in einen Bereich einer anderen Region */
  private async teleportTo(areaId: string, x: number, z: number, yaw: number): Promise<void> {
    const region = regionOfArea(areaId);
    if (region && region.id !== this.world.region.id) {
      await this.switchRegion(region.id);
      if (this.state) this.npcs.snapAll(this.state);
    }
    this.placePlayerAtSpawn(areaId, x, z, yaw);
  }

  private findSpawn(id: string) {
    for (const r of REGIONS) {
      const sp = r.spawns.find((x) => x.id === id);
      if (sp) return sp;
    }
    return undefined;
  }

  private loop = () => {
    requestAnimationFrame(this.loop);
    const now = performance.now();
    // Controller bei jedem Bildschirmtakt abfragen, auch wenn Fenster und Menüs nur selten neu zeichnen – sonst gehen
    // kurze Tastendrücke zwischen zwei Bildern verloren
    const look = this.pad.poll((now - this.padClock) / 1000);
    this.padClock = now;
    this.padLook.dx += look.dx;
    this.padLook.dy += look.dy;
    // Rendern nur bei Bedarf: Hauptmenü gedrosselt, bildschirmfüllende Fenster fast angehalten, Tab unsichtbar → nichts
    this.graphics.setDemand(this.renderDemand());
    if (!this.graphics.frameDue(now)) return;
    let dt = (now - this.clock) / 1000;
    this.clock = now;
    dt = Math.min(dt, 0.1);
    this.elapsed += dt;
    this.fpsAcc.frames++;
    this.fpsAcc.time += dt;
    if (this.fpsAcc.time >= 0.5) {
      this.fpsAcc.fps = this.fpsAcc.frames / this.fpsAcc.time;
      this.fpsAcc.frames = 0;
      this.fpsAcc.time = 0;
    }
    this.graphics.frameStart(dt);
    const tU = performance.now();
    sections.frame();
    sections.mark('spiel');
    try {
      this.update(dt);
    } catch (err) {
      console.error(err);
      // nicht stumm weiterlaufen: einmal je Minute melden (der Spielstand vom letzten Speichern bleibt unberührt)
      if (this.elapsed - this.lastErrorNote > 60) {
        this.lastErrorNote = this.elapsed;
        this.ui.notify('Ein unerwarteter Fehler ist aufgetreten. Falls etwas hakt: den letzten Spielstand laden.', 'error');
      }
    }
    // rechter Stick dreht in der Heldenerschaffung die Figur
    if (this.mode === 'creator' && this.padLook.dx) this.preview.rotateBy(this.padLook.dx * 0.005);
    this.padLook = { dx: 0, dy: 0 };
    sections.mark('klang');
    this.audio.update(dt);
    sections.mark('rendern');
    const tR = performance.now();
    if (this.mode === 'creator') {
      setCharacterGlintLight(1); // Studiolicht: volle Glanzlichter
      setCharacterFill(0, 0, 0);
      this.captureRaceFace();
      this.graphics.render(this.studio.scene, this.graphics.camera, { post: false });
    } else {
      // Heldenvorschau: vor dem eigentlichen Bild aufnehmen, das den Puffer sofort wieder überschreibt
      if (this.portraitDirty && this.mode === 'playing' && this.state && this.graphics.willDraw) this.capturePortraits();
      this.graphics.post.setInterior(this.world.active.kind === 'interior');
      this.graphics.post.setTimeOfDay(this.world.sky.nightFactor);
      if (this.graphics.willDraw) this.world.updateEnvironment(this.state?.world.minute ?? 720, this.player?.position ?? this.graphics.camera.position);
      this.graphics.post.shaftLight = this.world.sky.shaftLight();
      if (this.player) this.graphics.post.setFigure(this.player.position);
      this.world.sky.near.color.r = this.graphics.post.phase;
      this.graphics.render(this.world.scene, this.graphics.camera);
      // Vorschaubild eines eben gespeicherten Standes: direkt nach dem Zeichnen (der Zeichenpuffer ist nur bis zum
      // Ende dieses Bildes gültig)
      if (this.thumbPending && this.mode === 'playing' && !this.dialog && !this.transitioning) {
        this.captureThumb(this.thumbPending);
        this.thumbPending = null;
      }
    }
    sections.end();
    this.perfProbe.add(now, tR - tU, performance.now() - tR);
  };

  /** Bildbedarf: Hauptmenü gedrosselt, bildschirmfüllende Fenster (nicht im Gespräch) fast angehalten */
  private renderDemand(): RenderDemand {
    if (this.mode === 'menu') return 'menu';
    if (this.mode === 'playing' && !this.dialog && !this.transitioning && (this.modalOpen || this.ui.isBlockingInput())) return 'covered';
    return 'full';
  }

  private update(dt: number): void {
    switch (this.mode) {
      case 'menu':
        this.updateMenu(dt);
        break;
      case 'creator':
        this.figureWind(false);
        this.studio.update(dt, this.graphics.camera);
        break;
      case 'playing':
        this.updatePlaying(dt);
        break;
      default:
        break;
    }
  }

  // ───────────────────────────── Hauptmenü-Hintergrund ─────────────────────────────

  private updateMenu(dt: number): void {
    const s = this.menuState;
    advanceTime(s, dt * 0.6);
    this.menuCamAngle += dt * 0.035;
    const cam = this.graphics.camera;
    const a = this.menuCamAngle;
    const focus = new THREE.Vector3(2, 4, -6);
    cam.position.set(focus.x + Math.sin(a) * 62, 24 + Math.sin(a * 0.7) * 4, focus.z + Math.cos(a) * 62);
    cam.lookAt(focus);
    this.npcs.update(dt, s, this.world.exteriorId, focus, true, this.graphics.camera);
    this.weather.update(dt, s.world.day, s.world.minute);
    this.world.update(dt, this.areaCtx(s, focus), (an, area) => this.anchorWeight(an, area, s));
    this.figureWind(true);
    this.updateAmbientWorld(dt, s, focus, { inside: false, underground: false, running: false });
  }

  /** Umhänge und Haare spüren denselben Wind wie Bäume und Gras; in Räumen und unter Tage ist es still */
  private figureWind(outside: boolean): void {
    const d = natureUniforms.uWindDir.value;
    setFigureWind(d.x, d.y, outside ? natureUniforms.uWind.value * 4.5 : 0);
  }

  private areaCtx(s: GameState, playerPos: THREE.Vector3) {
    return {
      time: this.elapsed,
      minuteOfDay: s.world.minute,
      nightFactor: this.world.sky?.nightFactor ?? nightFactorAt(s.world.minute),
      wind: 0.25 + 0.75 * this.weather.state.windStrength,
      camera: this.graphics.camera,
      playerPos,
    };
  }

  private anchorWeight(a: LightAnchor, area: AreaRuntime, s: GameState): number {
    if (a.handle) {
      const h = area.built.handles[a.handle];
      if (!h || !h.visible) return 0;
    }
    const night = this.world.sky.nightFactor;
    if (a.nightOnly) return night > 0.05 ? night : 0;
    if (area.kind === 'exterior' && a.kind === 'magic') return 0.4 + night * 0.6;
    void s;
    return 1;
  }

  // ───────────────────────────── Spielschleife ─────────────────────────────

  private updatePlaying(dt: number): void {
    const s = this.state;
    const p = this.player;
    if (!s || !p) return;
    const blocking = this.ui.isBlockingInput() || this.modalOpen;
    const frozen = blocking || this.transitioning || !!this.dialog;
    this.input.enabled = !frozen;
    const area = this.world.active;
    const stats = computeStats(s);

    // Zeit läuft nur, wenn kein Menü offen ist
    if (!blocking && !this.transitioning) {
      const before = s.world.day;
      const mins = dt * CONFIG.time.gameMinutesPerSecond;
      advanceTime(s, mins);
      s.playTime += dt;
      if (s.world.day !== before) this.onNewDay();
      this.applyCurse(mins, stats.maxHp);
    }
    const inside = area.kind === 'interior';
    const underground = area.id === 'eichenfurt.mine' || area.id === 'eichenfurt.crypt';
    sections.mark('wetter');
    for (const e of this.weather.update(dt, s.world.day, s.world.minute)) {
      if (e.kind !== 'thunder') continue;
      this.audio.thunder(e.distance, e.intensity, Math.sin(e.bearing - this.cam.yaw), inside);
      if (!inside && e.distance < 900) this.cam.shake(0.035 * e.intensity, 0.8);
    }

    // Kamera
    const md = this.input.consumeMouse();
    if (!frozen) {
      this.cam.rotate(md.dx + this.padLook.dx, md.dy + this.padLook.dy);
      const w = this.input.consumeWheel();
      if (w) this.cam.zoom(w);
    } else this.input.consumeWheel();

    // Bewegung
    // Bewegung: gewählte Tasten (systems/keymap.ts), Pfeiltasten bleiben als zweite Belegung
    const km = activeKeymap();
    const fwd = (this.input.any(km.forward, 'ArrowUp') ? 1 : 0) - (this.input.any(km.back, 'ArrowDown') ? 1 : 0);
    const str = (this.input.any(km.right, 'ArrowRight') ? 1 : 0) - (this.input.any(km.left, 'ArrowLeft') ? 1 : 0);
    // Rennen: Umschalt halten – oder (Einstellung „Rennen umschalten“) einmal drücken zum An-/Ausschalten
    const wantRun = this.settings.runToggle ? this.runToggled : this.input.any(km.run, km.run === 'ShiftLeft' ? 'ShiftRight' : km.run);
    const overloaded = isOverloaded(s);
    if (s.player.stamina <= 0.5) this.exhausted = true;
    if (this.exhausted && s.player.stamina >= CONFIG.player.exhaustedThreshold) this.exhausted = false;
    const buffs = this.abilities?.buffs();
    const canRun = !overloaded && !this.sneaking && (!!buffs?.unstoppable || (!this.exhausted && s.player.stamina > 0));
    sections.mark('spielfigur');
    const obstacles = this.npcs.inArea(area.id).map((n) => ({ x: n.x, z: n.z, r: 0.32 }));
    if (area.kind === 'exterior') obstacles.push(...this.world.animals.obstacles());
    if (this.creatures) obstacles.push(...this.creatures.obstacles());
    const heroSpeed = (buffs?.speedMul ?? 1) * (this.creatures?.playerSpeedFactor() ?? 1);
    const res = p.update(
      dt,
      { forward: fwd, strafe: str, run: wantRun, jump: this.jumpQueued && !frozen, cameraYaw: this.cam.yaw },
      {
        collision: area.collision,
        groundAt: area.groundAt,
        hf: area.kind === 'exterior' ? this.world.hf : null,
        interiorFloor: area.interior?.floor ?? null,
        extent: area.kind === 'exterior' ? this.world.region.terrain.playExtent : null,
        obstacles,
      },
      { speedMul: stats.speedMul * (overloaded ? CONFIG.player.overloadedSpeed : 1) * (this.sneaking ? 0.55 : 1) * heroSpeed, canRun, frozen },
    );
    this.jumpQueued = false;
    this.playerRunning = res.running && res.moved > 0;
    if (!frozen) this.checkWalkPortals(dt);
    if (this.push.t > 0) {
      const k = Math.min(1, dt / this.push.t);
      const r = area.collision.resolveCircle(p.position.x + this.push.x * k, p.position.z + this.push.z * k, p.radius, { fromX: p.position.x, fromZ: p.position.z });
      this.push.x *= 1 - k;
      this.push.z *= 1 - k;
      this.push.t -= dt;
      p.teleport(r.x, area.groundAt(r.x, r.z), r.z, p.yaw);
    }
    if (res.running && res.moved > 0 && !buffs?.unstoppable) s.player.stamina = Math.max(0, s.player.stamina - CONFIG.player.staminaDrain * dt);
    else {
      const regen = stats.staminaRegen * (s.player.cursed ? CONFIG.curse.staminaRegenFactor : 1);
      s.player.stamina = Math.min(stats.maxStamina, s.player.stamina + regen * dt * (res.moved > 0 ? 0.6 : 1));
    }
    if (res.footstep) {
      this.audio.footstep(res.footstep, res.running);
      this.ambientLife?.steps.step(p.position, res.footstep, res.running, inside ? 0 : this.weather.state.wetness, 1 - 0.6 * this.world.sky.nightFactor);
    }
    this.cam.setMotion({ speed: res.moved / Math.max(dt, 1e-3), running: res.running, grounded: !res.jumped });
    if (res.landed) this.cam.bump(1.2);
    if (res.jumped) this.audio.play('jump', { volume: 0.5 });
    if (res.landed) this.audio.play('land', { volume: 0.6 });
    if (res.fallDamage > 0) this.damage(Math.max(1, Math.round(res.fallDamage / 6)), 'Du bist unsanft gelandet.');
    if (res.blockedByEdge) {
      this.edgeNoticeTimer -= dt;
      if (this.edgeNoticeTimer <= 0) {
        this.ui.notify('Hier endet das Tal von Eichenfurt. Die Wege nach Westen und Südosten sind derzeit gesperrt.', 'info');
        this.edgeNoticeTimer = 6;
      }
    }
    if (res.blockedByWater) {
      this.edgeNoticeTimer -= dt;
      if (this.edgeNoticeTimer <= 0) {
        this.ui.notify('Der Silberlauf ist hier zu tief und reißend. Nutze die Brücke.', 'info');
        this.edgeNoticeTimer = 6;
      }
    }
    s.player.x = p.position.x;
    s.player.y = p.position.y;
    s.player.z = p.position.z;
    s.player.yaw = p.yaw;
    s.player.areaId = area.id;

    // Kamera nachführen
    sections.mark('kamera');
    this.cam.update(dt, p.position, p.eyeHeight, area.collision, area.groundAt);
    this.director.update(dt, this.graphics.camera);
    // Gesichtslicht im Gespräch (ein Platz des Punktlicht-Pools, keine Zusatzkosten): innen und nachts kräftiger
    {
      // „Ultra“: Porträtlicht von der Seite, das selbst Schatten wirft; dafür weniger Grundlicht auf den Figuren
      const film = this.settings.quality === 'ultra', pool = this.world.lightPool, pt = this.world.sky.portrait;
      const k = this.director.keyLight(dt, this.graphics.camera, this.tmpKey, film ? (h, sx, sz) => pool.brighterSide(h, sx, sz) : undefined);
      const dark = area.kind === 'interior' || s.world.minute < 6 * 60 + 30 || s.world.minute > 19 * 60 + 30;
      // nur auffüllen, was am Gesicht fehlt – in hellen Räumen überstrahlte ein festes Gesichtslicht die Haut
      let want = dark && k > 0 ? faceKeyIntensity(pool.levelAt(this.tmpKey, this.world.sky.hemi, this.world.sky.sun)) : 0.9;
      if (film) want = dark ? PORTRAIT_KEY + 0.6 * want : 1.7;
      pool.setKey(this.tmpKey, k * want);
      pt.weight = film ? k : 0;
      pt.key = dark;
      pt.head.copy(this.director.keyHead);
      pt.from.copy(this.tmpKey);
      setCharacterAmbient(film && dark ? 1 - PORTRAIT_SHADE * k : 1, this.director.focusDistance);
      // Schärfentiefe im filmischen Gespräch: scharf auf das Gesicht in der Bildmitte (nur Stufen mit `dof`)
      this.graphics.post.setFocus(this.director.focusDistance, k);
      // Augen-Glanzlichter folgen dem Umgebungslicht (sonst leuchten sie in dunklen Räumen); das Gesichtslicht im
      // Gespräch erzeugt einen echten Glanz
      const base = area.dungeon ? 0.3 : area.kind === 'interior' ? 0.5 : 1 - 0.7 * this.world.sky.nightFactor;
      setCharacterGlintLight(Math.max(base, 0.85 * k));
      // Aufhellung der Figuren: innen warm (Lampenlicht von vorn, Rückseiten sonst schwarz), nachts mondkühl
      const fill = film && dark ? 1 - 0.6 * k : 1;
      if (area.kind === 'interior') setCharacterFill(0.1 * fill, 0.075 * fill, 0.05 * fill);
      else {
        const nf = this.world.sky.nightFactor;
        setCharacterFill(0.012 * nf, 0.016 * nf, 0.024 * nf);
      }
    }
    p.model.root.visible = this.cam.currentDistance > 0.7 && !this.benchHideFigures;
    // nahe Kamera (Innenräume, Wände): Figur gerastert durchscheinend statt die halbe Sicht zu verdecken; ab 1,35 m
    // (kleinster frei wählbarer Abstand) wieder voll sichtbar, im Gespräch immer
    p.model.setFade(this.dialog ? 1 : nearFade(this.cam.currentDistance, this.cam.constrained));
    if (this.benchMotion) this.cam.yaw += dt * 0.45;
    // Detailstufe der Spielfigur (character/lod.ts): fein bei naher Kamera bzw. im Gespräch, auf Niedrig höchstens Mittel
    p.model.setDetailTier(playerDetailTier(this.cam.currentDistance, p.model.detailTier, qualityProfile(this.settings.quality), !!this.dialog, p.model.root.visible));

    // Bewohner
    sections.mark('bewohner');
    this.npcs.playerEye = p.eyeHeight;
    this.npcs.update(dt, s, area.id, p.position, !blocking || !!this.dialog || !!this.tradeMerchant, this.graphics.camera);
    this.graphics.post.setDanger(Math.max(0, (0.4 - s.player.hp / Math.max(1, stats.maxHp)) / 0.4, (this.creatures?.nearbyThreat().danger ?? 0) * 0.6));

    // Kreaturen, Fähigkeiten, Effekte
    sections.mark('kreaturen');
    this.creatures?.update(dt);
    sections.mark('effekte');
    this.abilities?.update(dt);
    this.fx?.update(dt);

    // Welt
    this.world.update(dt, this.areaCtx(s, p.position), (an, ar) => this.anchorWeight(an, ar, s));
    this.figureWind(area.kind === 'exterior');
    sections.mark('umgebung');
    this.updateAmbientWorld(dt, s, p.position, { inside, underground, running: this.playerRunning });
    if (!inside) {
      const head = this.tmpHead.copy(p.position);
      head.y += p.eyeHeight;
      this.ambientLife?.steps.breathe(dt, head, Math.sin(p.yaw), Math.cos(p.yaw), breathChill(this.weather.state, this.world.sky.nightFactor, s.world.minute), res.running);
    }
    // Zurufe der Bewohner
    sections.mark('zurufe');
    const threat = this.creatures?.nearbyThreat();
    const ev = this.barks.update(
      dt,
      this.npcs.inArea(area.id).map((n) => ({ id: n.def.id, area: n.area, x: n.x, y: n.y, z: n.z, activity: n.activity, talking: n.talking, voice: n.def.voice, place: this.npcs.placeOf(n), walking: n.walking })),
      { state: s, playerArea: area.id, playerPos: p.position, minute: s.world.minute, weather: this.weather.state.kind, inside, danger: !!threat?.noticed, blocked: blocking || !!this.dialog || !!this.tradeMerchant || this.transitioning },
    );
    if (ev) {
      this.barkLayer?.show(ev.npc, genderForm(ev.text, s.character.appearance.bodyType === 'f'), { duration: ev.duration, name: this.npcs.get(ev.npc)?.def.name.split(' ')[0] });
      this.audio.voice(ev.voice, ev.syllables);
    }
    this.barkLayer?.update(dt, (id) => (this.dialog ? null : this.barkAnchor(id)));
    this.updateLantern(stats.light);

    // Interaktion
    sections.mark('interaktion');
    if (!frozen) {
      if (this.interactablesArea !== area.id) this.rebuildInteractables();
      // erst der billige Abstand, dann die Verfügbarkeit (prüft Flags, Aufträge, Hürden – im Stollen ≈ 1 ms je Bild
      // für alle Objekte des Bereichs); Auswahl und Maus-Hover reichen ohnehin nur ≈ 30 m weit
      const px = p.position.x, pz = p.position.z;
      const list = this.interactables
        .filter((it) => (it.pos.x - px) * (it.pos.x - px) + (it.pos.z - pz) * (it.pos.z - pz) < INTERACT_SCAN_R2 && this.isAvailable(it))
        .concat(this.dynamicInteractables(area.id));
      const mouseActive = this.input.pointerOverCanvas && !this.input.dragging;
      const sel = this.interaction.update(dt, list, { pos: p.position, eye: p.eyeHeight, yaw: p.yaw }, this.graphics.camera, { x: this.input.mouseX, y: this.input.mouseY, active: mouseActive }, area.collision);
      this.npcs.setHighlight(sel && sel.target.kind === 'npc' && sel.inRange ? sel.target.id.replace('npc:', '') : null);
      if (sel) {
        const blocked = sel.target.blocked?.() ?? null;
        const enabled = sel.inRange && sel.visible && !blocked;
        this.ui.setPrompt({
          text: sel.target.label(),
          key: keyOf('interact'),
          enabled,
          hint: !sel.inRange ? 'Zu weit entfernt' : !sel.visible ? 'Keine freie Sicht' : blocked ?? undefined,
          sub: sel.target.sub?.(),
        });
        this.promptState.visible = sel.inRange && sel.visible;
        this.promptState.locked = sel.inRange && sel.visible && !!blocked;
      } else {
        this.ui.setPrompt(null);
        this.promptState.visible = this.promptState.locked = false;
      }
    } else {
      this.interaction.hideMarker();
      this.ui.setPrompt(null);
      this.promptState.visible = this.promptState.locked = false;
    }

    // Periodische Aufgaben
    sections.mark('hud+periodisch');
    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.1;
      this.ui.updateHud(this.hudData(stats));
    }
    this.hintTimer -= dt;
    if (this.hintTimer <= 0) {
      this.hintTimer = 0.5;
      if (!blocking && !this.dialog && !this.transitioning) this.updateHints(stats);
      if (this.pendingChronicle && !blocking && !this.dialog && !this.transitioning) this.showChronicle();
    }
    this.discoverTimer -= dt;
    if (this.discoverTimer <= 0 && !this.transitioning) {
      this.discoverTimer = 0.5;
      this.checkLocations();
    }
    this.heroTimer -= dt;
    if (this.heroTimer <= 0) {
      this.heroTimer = 0.25;
      this.updateHeroWorld();
    }
    this.ambienceTimer -= dt;
    if (this.ambienceTimer <= 0) {
      this.ambienceTimer = 0.25;
      this.updateAmbience();
    }
    if (!blocking && !this.transitioning) {
      this.autosaveTimer += dt;
      if (this.autosaveTimer >= CONFIG.autosaveIntervalSec) this.autosave();
    }
  }

  /**
   * Laterne der Spielfigur und Lichtkugel (Fähigkeit) – beide als Plätze im Punktlicht-Pool der Welt statt eigener
   * Lichter: die Lichterzahl im Shader bleibt fest (kein zweiter Satz Programme, kein Übersetzen beim Einschalten).
   */
  private updateLantern(light: number): void {
    const pool = this.world.lightPool;
    const orb = this.abilities?.visuals.orbLightState();
    pool.setOverride('orb', orb && orb.intensity > 0 ? orb.pos : null, orb?.intensity ?? 0, undefined, orb?.distance);
    const p = this.player;
    const pos = p && light > 0 ? p.model.getLanternWorldPos(this.tmpLantern) : null;
    if (!pos) {
      pool.setOverride('lantern', null, 0);
      return;
    }
    const night = this.world.sky.nightFactor;
    const interior = this.world.active.kind === 'interior';
    pool.setOverride('lantern', pos, (interior ? 1.5 : 1.2 + night * 5) * (0.92 + Math.sin(this.elapsed * 11) * 0.05), undefined, light * 1.4);
  }

  // ───────────────────────────── Zustandsereignisse ─────────────────────────────

  private applyCurse(minutes: number, maxHp: number): void {
    const s = this.state!;
    if (!s.player.cursed) return;
    const floor = maxHp * CONFIG.curse.floor;
    if (s.player.hp > floor) s.player.hp = Math.max(floor, s.player.hp - CONFIG.curse.hpFractionPerMinute * maxHp * minutes);
  }

  private onNewDay(): void {
    const s = this.state!;
    clearDailyFlags(s.world.flags);
    if (refreshRespawns(s).length) this.creatures?.setArea(this.world.activeId);
    this.ui.notify(`Ein neuer Tag bricht an – Tag ${s.world.day}. Die Händler haben ihre Waren aufgefüllt.`, 'info');
    if (isFlagSet(s, 'vex.departed') && !isFlagSet(s, 'vex.departure_noted')) {
      setFlag(s, 'vex.departure_noted');
      this.ui.notify('Vex hat Eichenfurt im Morgengrauen verlassen.', 'info');
    }
  }

  /** Schaden (Sturz, Falle, Runen, Kreaturen) */
  damage(amount: number, text: string): number {
    const s = this.state;
    if (!s) return 0;
    const dmg = Math.max(1, Math.round(amount));
    s.player.hp -= dmg;
    this.afterDamage(dmg, text);
    return dmg;
  }

  /** Nach erlittenem Schaden: Anzeige, Trefferzahl, ggf. Ohnmacht */
  private afterDamage(dmg: number, text: string): void {
    const s = this.state;
    const p = this.player;
    if (!s) return;
    this.ui.notify(`${text} (−${dmg} Leben)`, 'warning');
    this.graphics.post.pulseHit(Math.min(1, 0.35 + (dmg / Math.max(1, maxHpOf(s))) * 2));
    if (p) {
      const sc = this.screenOf(p.position.clone().setY(p.position.y + p.eyeHeight));
      if (sc) this.ui.floatText(`−${dmg}`, 'damage', sc);
    }
    this.audio.play('land', { volume: 0.7 });
    this.lastHurt = this.elapsed;
    if (s.player.hp <= 0) void this.faint();
  }

  private async faint(): Promise<void> {
    const s = this.state;
    if (!s || this.transitioning) return;
    this.transitioning = true;
    this.creatures?.onPlayerFainted();
    this.abilities?.onPlayerFainted();
    this.audio.play('faint');
    await this.ui.fade(true, 900);
    const lost = Math.floor(s.inventory.gold * CONFIG.faint.goldLossFraction);
    s.inventory.gold -= lost;
    advanceTime(s, CONFIG.faint.hoursPassed * 60);
    this.weather.resetClock();
    s.player.hp = Math.max(1, Math.round(computeStats(s).maxHp * CONFIG.faint.hpAfterFraction));
    s.player.stamina = computeStats(s).maxStamina * 0.5;
    await this.teleportTo(FAINT_SPAWN.area, FAINT_SPAWN.pos[0], FAINT_SPAWN.pos[1], FAINT_SPAWN.yaw);
    this.npcs.snapAll(s);
    this.ui.notify(`Dir wurde schwarz vor Augen … Du erwachst im Tempel. Schwester Elinor hat dich versorgt.${lost ? ` (Unterwegs hast du ${lost} Gold verloren.)` : ''}`, 'warning');
    await this.ui.fade(false, 900);
    this.transitioning = false;
    this.ui.refresh();
  }

  private handleQuestEvents(events: QuestEvent[]): void {
    if (!events.length) return;
    let completed = false;
    for (const e of events) {
      this.ui.questEvent(e);
      // Klänge zu Quest-Ereignissen spielt die UI (Quest-Hinweis)
      if (e.type === 'started') {
        if (!this.tracked) this.tracked = e.quest;
      } else if (e.type !== 'updated') {
        completed = true;
        if (this.tracked === e.quest) this.tracked = this.firstActiveQuest();
        // Epilog: Nach dem Bericht der Hauptgeschichte zeigt das Spiel das neue Kapitel der Chronik
        if (e.quest === MAIN_QUEST && e.type === 'completed') this.pendingChronicle = true;
      }
    }
    this.ui.refresh();
    if (completed) setTimeout(() => this.autosave(true), 600);
  }

  /** Canvas eines Standbilds der Spielfigur; wird bei jeder Aufnahme an Ort und Stelle neu gefüllt */
  heroPortrait(): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    if (!this.portraitBody) {
      this.portraitBody = document.createElement('canvas');
      this.portraitBody.width = 620;
      this.portraitBody.height = 960;
    }
    return this.portraitBody;
  }

  /** Gesichter der Völkerwahl: werden in der Charaktererstellung nacheinander aufgenommen, eines je paar Bilder */
  private raceFaces = new Map<RaceId, HTMLCanvasElement>();
  private raceQueue: RaceId[] = [];
  private raceWait = 0;

  racePortrait(race: RaceId): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    let c = this.raceFaces.get(race);
    if (!c) {
      c = document.createElement('canvas');
      c.width = c.height = 112;
      this.raceFaces.set(race, c);
      this.raceQueue.push(race);
    }
    return c;
  }

  /** ein Gesicht aufnehmen (direkt vor dem eigentlichen Bild, das den Puffer überschreibt) */
  private captureRaceFace(): void {
    if (!this.raceQueue.length || !this.graphics.willDraw || ++this.raceWait < 4) return;
    this.raceWait = 0;
    const race = this.raceQueue.shift()!;
    const out = this.raceFaces.get(race);
    if (!out) return;
    try {
      const a = defaultAppearance(race, RACE_FACE_F.has(race) ? 'f' : 'm');
      const src = this.graphics.renderer.domElement;
      this.studio.snapshotOther(a, {}, src, (scene, cam) => this.graphics.renderAside(scene, cam), out);
    } catch {
      /* ohne Bild bleibt der Anfangsbuchstabe stehen */
    }
  }

  /** Standbild der Spielfigur auf der Studiobühne aufnehmen (einmal je Änderung von Aussehen oder Ausrüstung) */
  private capturePortraits(): void {
    const s = this.state;
    const body = this.heroPortrait();
    this.portraitDirty = false;
    if (!s || !body) return;
    try {
      this.studio.setCharacter(s.character.appearance, s.inventory.equipment);
      setCharacterGlintLight(1);
      setCharacterFill(0, 0, 0);
      const src = this.graphics.renderer.domElement;
      const draw = (scene: THREE.Scene, cam: THREE.PerspectiveCamera): void => this.graphics.renderAside(scene, cam);
      this.studio.snapshot('body', src, draw, body);
    } catch {
      /* Vorschau ist entbehrlich */
    }
  }

  /** Vorschaubild (192×108, JPEG) des aktuellen Bildes zum Spielstand ablegen */
  private captureThumb(slot: SlotId): void {
    try {
      const src = this.graphics.renderer.domElement;
      const w = 192;
      const h = 108;
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const g = c.getContext('2d');
      if (!g || !src.width || !src.height) return;
      // 16:9-Ausschnitt aus der Bildmitte
      let cw = src.width;
      let ch = cw / (w / h);
      if (ch > src.height) {
        ch = src.height;
        cw = ch * (w / h);
      }
      g.drawImage(src, (src.width - cw) / 2, (src.height - ch) / 2, cw, ch, 0, 0, w, h);
      this.store.setThumb(slot, c.toDataURL('image/jpeg', 0.72));
    } catch {
      /* Vorschaubild ist entbehrlich */
    }
  }

  /** Hinweis beim ersten Mal zeigen, sofern fällig (höchstens einer je HINT_GAP_SEC) */
  private updateHints(stats: ReturnType<typeof computeStats>): void {
    const s = this.state;
    if (!s || this.settings.showHints === false || this.benchRunning) return;
    if (this.elapsed - this.lastHintAt < HINT_GAP_SEC) return;
    const threat = this.creatures?.nearbyThreat();
    const c: HintContext = {
      playSeconds: this.elapsed - this.worldEnteredAt,
      prompt: this.promptState.visible,
      promptLocked: this.promptState.locked,
      noticed: !!threat?.noticed,
      hpFraction: s.player.hp / Math.max(1, stats.maxHp),
      hasPotion: ['potion_heal_small', 'potion_heal'].some((x) => countItem(s.inventory, x) > 0),
      levelUpReady: levelUpReady(s),
      overloaded: isOverloaded(s),
      cursed: !!s.player.cursed,
      night: (this.world.sky?.nightFactor ?? nightFactorAt(s.world.minute)) > 0.6,
      exterior: this.world.active.kind === 'exterior',
      activeQuests: Object.entries(s.quests).filter(([id, q]) => q.status === 'active' && id !== START_QUEST).length,
    };
    const h = nextHint((id) => isFlagSet(s, `hint.${id}`), c);
    if (!h) return;
    setFlag(s, `hint.${h.id}`);
    this.lastHintAt = this.elapsed;
    this.ui.notify(h.text(c), 'hint');
  }

  private firstActiveQuest(): string | null {
    const s = this.state;
    if (!s) return null;
    return QUESTS.find((q) => s.quests[q.id]?.status === 'active')?.id ?? null;
  }

  /** Reaktionen der Welt auf erhaltene Gegenstände (z. B. Fluch des Sternenamuletts) */
  private onItemsGained(item: string, qty: number, announce = true): void {
    const s = this.state!;
    const def = ITEM_MAP[item];
    if (announce && def) this.ui.notify(`Erhalten: ${qty > 1 ? `${qty}× ` : ''}${def.name}`, 'item');
    if (item === 'amulet_star' && !isFlagSet(s, 'ruin.amulet_taken')) {
      setFlag(s, 'ruin.amulet_taken');
      s.player.cursed = true;
      this.audio.play('curse');
      this.world.syncState(s);
      setTimeout(() => this.ui.notify('Eisige Kälte kriecht dir in die Knochen. Die blauen Lichter erlöschen – doch ein Fluch lastet nun auf dir!', 'warning'), 500);
    }
  }

  private checkLocations(): void {
    const s = this.state!;
    const p = this.player!;
    let events: QuestEvent[] = [];
    for (const loc of this.world.region.locations) {
      if (loc.area !== s.player.areaId) continue;
      const flag = locationFlag(loc.id);
      if (isFlagSet(s, flag)) continue;
      if (Math.hypot(p.position.x - loc.pos[0], p.position.z - loc.pos[1]) <= loc.radius) {
        setFlag(s, flag);
        if (loc.mapLabel) {
          this.ui.banner(loc.name, 'Ort entdeckt');
          this.audio.play('discover');
        }
        events = events.concat(updateQuests(s));
      }
    }
    this.handleQuestEvents(events);
  }

  private updateAmbience(): void {
    const s = this.state!;
    const p = this.player!;
    const a = this.world.active;
    const night = this.world.sky.nightFactor;
    let mood: MusicMood = night > 0.6 ? 'night' : 'village';
    if (a.kind === 'interior') {
      const amb = a.interior!.ambient;
      this.audio.setAmbience({ interior: amb, nightFactor: night, river: 0, forest: 0, village: 0, fire: amb === 'tavern' || amb === 'home' || amb === 'hall' ? 0.6 : 0.2, forge: amb === 'forge' ? 1 : 0 });
      mood = amb === 'tavern' ? 'tavern' : amb === 'temple' ? 'temple' : amb === 'crypt' ? 'crypt' : night > 0.6 ? 'night' : 'village';
    } else {
      const hf = this.world.hf;
      const river = clamp(1 - hf.riverDistance(p.position.x, p.position.z) / 45, 0, 1);
      const forestId = hf.inForest(p.position.x, p.position.z);
      this.ambience.forest += ((forestId && !hf.inClearing(p.position.x, p.position.z) ? 1 : 0.15) - this.ambience.forest) * 0.2;
      const village = clamp(1 - Math.hypot(p.position.x, p.position.z + 5) / 90, 0, 1);
      const forge = clamp(1 - Math.hypot(p.position.x - 22, p.position.z - 16) / 22, 0, 1) * (s.world.minute > 6.5 * 60 && s.world.minute < 19 * 60 ? 1 : 0);
      const rainDamp = 1 - 0.6 * this.weather.state.rain;
      this.audio.setAmbience({ interior: null, nightFactor: night, river, forest: this.ambience.forest * rainDamp, village: village * rainDamp, fire: 0, forge });
      const ruinD = Math.hypot(p.position.x - 128, p.position.z + 140);
      if (ruinD < 45) mood = 'ruin';
      else if (forestId && night < 0.6) mood = 'forest';
    }
    this.audio.setMusic(mood);
  }

  // ───────────────────────────── Eingabe ─────────────────────────────

  private onKey(e: KeyboardEvent): void {
    if (this.mode === 'loading') return;
    if (this.ui.handleKey(e)) return;
    if (this.mode !== 'playing' || this.transitioning || this.dialog) return;
    if (this.ui.isBlockingInput()) return;
    // gewählte Tasten zuerst (systems/keymap.ts); Eingabe und rechte Umschalttaste bleiben zweite Belegungen
    const km = activeKeymap();
    const action = actionForCode(km, e.code) ?? (e.code === 'Enter' ? 'interact' : e.code === 'ShiftRight' && km.run === 'ShiftLeft' ? 'run' : null);
    if (e.repeat && action !== 'jump') return;
    switch (action) {
      case 'interact':
        this.interact();
        return;
      case 'jump':
        this.jumpQueued = true;
        return;
      case 'heal':
        this.quickHeal();
        return;
      case 'run':
        if (this.settings.runToggle) {
          this.runToggled = !this.runToggled;
          if (this.runToggled) this.sneaking = false;
        }
        return;
      case 'sneak':
        this.sneaking = !this.sneaking;
        if (this.sneaking) this.runToggled = false;
        this.ui.notify(this.sneaking ? 'Du schleichst – Kreaturen bemerken dich später.' : 'Du gehst wieder normal.', 'info');
        this.hudTimer = 0;
        return;
      default:
        break;
    }
    switch (e.code) {
      case 'Digit1':
      case 'Digit2':
      case 'Digit3':
      case 'Digit4':
      case 'Digit5':
      case 'Digit6':
      case 'Digit7':
      case 'Digit8': {
        const slot = this.abilities?.slots().find((x) => x.key === e.code.slice(5));
        if (slot) {
          const r = this.useAbility(slot.id);
          if (!r.ok) this.ui.notify(r.reason, 'info');
        }
        break;
      }
      case 'F5':
        e.preventDefault();
        this.quickSave();
        break;
      case 'F9':
        e.preventDefault();
        void this.quickLoad();
        break;
      default:
        break;
    }
  }

  private onClick(): void {
    if (this.mode !== 'playing' || this.transitioning || this.dialog || this.ui.isBlockingInput()) return;
    const sel = this.interaction.current;
    if (sel && sel.hovered) this.interact();
  }

  private interact(): void {
    const sel = this.interaction.current;
    if (!sel) return;
    if (!sel.inRange) {
      this.ui.notify('Das ist zu weit entfernt.', 'info');
      return;
    }
    if (!sel.visible) {
      this.ui.notify('Du kommst von hier aus nicht heran.', 'info');
      return;
    }
    const blocked = sel.target.blocked?.();
    if (blocked) {
      this.ui.notify(blocked, 'info');
      this.audio.play('ui_error', { volume: 0.4 });
      return;
    }
    sel.target.action();
  }

  private quickHeal(): void {
    const s = this.state!;
    const max = computeStats(s).maxHp;
    if (s.player.hp >= max) {
      this.ui.notify('Du bist unverletzt.', 'info');
      return;
    }
    const id = ['potion_heal_small', 'potion_heal'].find((x) => countItem(s.inventory, x) > 0);
    if (!id) {
      this.ui.notify('Du hast keinen Heiltrank dabei.', 'info');
      return;
    }
    const r = this.useItem(id);
    if (!r.ok) this.ui.notify(r.reason, 'error');
    else this.audio.play('drink');
  }

  // ───────────────────────────── Bereiche & Teleport ─────────────────────────────

  private placePlayerAtSpawn(areaId: string, x: number, z: number, yaw: number): void {
    const s = this.state!;
    const a = this.world.setActiveArea(areaId);
    this.graphics.sceneChanged();
    // frisch gebaute Innenräume an den Spielzustand angleichen (Truhen, Aufgesammeltes, Weltobjekte)
    this.world.syncState(s);
    this.cam.setMaxDistance(a.kind === 'interior' ? CONFIG.camera.interiorMaxDistance : CONFIG.camera.maxDistance);
    this.cam.ceiling = a.kind === 'interior' ? (a.interior!.dungeon ? Math.min(2.8, a.interior!.height - 0.3) : a.interior!.height) : null;
    if (a.kind === 'interior' && !a.interior!.dungeon) {
      const [w, d] = a.interior!.size;
      const m = 0.45;
      this.cam.bounds = { minX: -w / 2 + m, maxX: w / 2 - m, minZ: -d / 2 + m, maxZ: d / 2 - m };
    } else this.cam.bounds = null;
    const pos = this.findFreeSpot(a, x, z);
    const y = a.groundAt(pos.x, pos.z);
    this.player!.teleport(pos.x, y, pos.z, yaw);
    this.cam.snapBehind(yaw);
    s.player.areaId = areaId;
    s.player.x = pos.x;
    s.player.y = y;
    s.player.z = pos.z;
    s.player.yaw = yaw;
    this.interactablesArea = '';
    this.interaction.hideMarker();
    this.push.t = 0;
    this.director.cancel(this.graphics.camera);
    this.barks.reset();
    this.barkLayer?.clear();
    this.creatures?.setArea(areaId);
    this.abilities?.onAreaChanged();
  }

  /** Sucht in der Nähe eine kollisionsfreie, begehbare Position */
  private findFreeSpot(a: AreaRuntime, x: number, z: number): { x: number; z: number } {
    const r = this.player?.radius ?? 0.35;
    const okAt = (px: number, pz: number) => {
      if (a.collision.circleOverlaps(px, pz, r, { footY: a.groundAt(px, pz) })) return false;
      if (a.kind === 'exterior' && !this.world.hf.deckAt(px, pz) && this.world.hf.waterDepthAt(px, pz) > 0.8) return false;
      return true;
    };
    if (okAt(x, z)) return { x, z };
    for (let ring = 1; ring <= 12; ring++) {
      for (let k = 0; k < 12; k++) {
        const ang = (k / 12) * Math.PI * 2;
        const px = x + Math.cos(ang) * ring * 0.4, pz = z + Math.sin(ang) * ring * 0.4;
        if (okAt(px, pz)) return { x: px, z: pz };
      }
    }
    return { x, z };
  }

  private buildingForInterior(interiorId: string): BuildingDef | undefined {
    return this.world.region.buildings.find((b) => b.door.interior === interiorId);
  }

  private async usePortal(portal: PortalDef, fromSide: 'a' | 'b'): Promise<void> {
    const s = this.state!;
    if (this.transitioning) return;
    if (portal.requiresFlag && (fromSide === 'a' || portal.climb) && !isFlagSet(s, portal.requiresFlag)) {
      this.ui.notify(portal.lockedText ?? 'Verschlossen.', 'info');
      this.audio.play('door_locked');
      return;
    }
    this.transitioning = true;
    const from = fromSide === 'a' ? portal.a : portal.b;
    const to = fromSide === 'a' ? portal.b : portal.a;
    const interiorId = portal.id.replace('portal.', '');
    const stairs = isStairsPortal(portal) || !!portal.climb;
    if (stairs) {
      // Treppe: keine Tür – Schritte und eine kurze Abblende
      this.audio.footstep('wood', false);
      await this.ui.fade(true, 200);
    } else {
      const doorKey = from.area === this.world.exteriorId ? this.buildingForInterior(interiorId)?.id ?? '' : 'exit';
      this.audio.play(interiorId === 'crypt' && fromSide === 'a' ? 'seal_open' : 'door_open', { volume: interiorId === 'crypt' ? 0.4 : 0.8 });
      const doorAnim = this.world.animateDoor(from.area, doorKey, true);
      await Promise.race([doorAnim, sleep(400)]);
      await this.ui.fade(true, 260);
    }
    const spawn = this.findSpawn(to.spawn);
    const x = spawn?.pos[0] ?? to.pos[0];
    const z = spawn?.pos[1] ?? to.pos[1];
    const yaw = spawn?.yaw ?? to.yaw;
    await this.teleportTo(to.area, x, z, yaw);
    this.world.closeAllDoors();
    this.updateAmbience();
    if (!stairs) this.audio.play('door_close', { volume: 0.6 });
    await this.ui.fade(false, stairs ? 240 : 320);
    this.transitioning = false;
    this.walkCooldown = 0.6;
    if (this.elapsed - this.lastAutosave > 45) this.autosave();
    void s;
  }

  // ───────────────────────────── Interaktionsziele ─────────────────────────────

  private isAvailable(it: Interactable & { available?: () => boolean }): boolean {
    return it.available ? it.available() : true;
  }

  private rebuildInteractables(): void {
    const s = this.state!;
    const region = this.world.region;
    const a = this.world.active;
    const areaId = a.id;
    const list: (Interactable & { available?: () => boolean })[] = [];
    const ground = (x: number, z: number) => a.groundAt(x, z);
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

    // Türen (Portale) – regionenübergreifend gesucht, damit Übergänge in andere Regionen möglich sind
    for (const portal of REGIONS.flatMap((r) => r.portals)) {
      for (const side of ['a', 'b'] as const) {
        const end = portal[side];
        if (end.area !== areaId) continue;
        const interiorId = portal.id.replace('portal.', '');
        const isCrypt = interiorId === 'crypt';
        const building = this.buildingForInterior(interiorId);
        const stairs = isStairsPortal(portal);
        const label = portal.climb
          ? portal.climb[side]
          : stairs
          ? side === 'a' ? `Treppe hinauf: ${portal.label}` : 'Treppe hinab'
          : side === 'a' ? (isCrypt ? 'In die Gruft hinabsteigen' : `${portal.label} betreten`) : isCrypt ? 'Die Treppe hinaufsteigen' : 'Hinausgehen';
        list.push({
          id: `door:${portal.id}:${side}`,
          kind: 'door',
          pos: V(end.pos[0], ground(end.pos[0], end.pos[1]) + (isCrypt && side === 'a' ? 0.3 : 1.2), end.pos[1]),
          radius: isCrypt && side === 'a' ? 1.0 : 0.6,
          ignoreIds: building ? [building.id] : ['ruin.seal'],
          label: () =>
            isCrypt && side === 'a' && !isFlagSet(s, 'ruin.seal_open')
              ? 'Steinsiegel untersuchen'
              : portal.lock && side === 'a' && !s.world.unlocked.includes(portal.id)
                ? `${portal.lockedText ?? portal.label} untersuchen`
                : label,
          sub: () => (portal.climb ? 'Seil' : portal.lock && side === 'a' && !s.world.unlocked.includes(portal.id) ? 'Verschlossen' : stairs ? 'Treppe' : side === 'a' && !isCrypt ? 'Tür' : undefined),
          // Kletterübergang: erst vorhanden, wenn das Seil hängt
          available: () => !portal.climb || !portal.requiresFlag || isFlagSet(s, portal.requiresFlag),
          action: () => void this.tryPortal(portal, side),
        });
      }
    }
    // Verschlossene Häuser
    if (a.kind === 'exterior') {
      for (const b of region.buildings) {
        if (b.door.interior) continue;
        const p = doorPoint(b, 0.2);
        list.push({
          id: `locked:${b.id}`,
          kind: 'locked',
          pos: V(p[0], ground(p[0], p[1]) + 1.1, p[1]),
          radius: 0.5,
          ignoreIds: [b.id],
          label: () => `${b.name}: Tür`,
          action: () => {
            this.audio.play('door_locked');
            this.ui.notify(b.door.lockedText ?? 'Die Tür ist verschlossen.', 'info');
          },
        });
      }
    }
    // Aufsammelbares
    for (const pk of region.pickups) {
      if (pk.area !== areaId) continue;
      const def = ITEM_MAP[pk.item];
      if (!def) continue;
      list.push({
        id: `pickup:${pk.id}`,
        kind: 'pickup',
        pos: V(pk.pos[0], ground(pk.pos[0], pk.pos[1]) + (pk.y ?? 0) + 0.2, pk.pos[1]),
        radius: 0.3,
        available: () => !s.world.pickupsTaken.includes(pk.id) && hiddenRevealed(s, pk),
        label: () => `${def.name}${pk.qty > 1 ? ` (${pk.qty})` : ''} aufnehmen`,
        action: () => this.doPickup(pk.id, pk.item),
      });
    }
    // Truhen
    for (const c of region.chests) {
      if (c.area !== areaId) continue;
      list.push({
        id: `chest:${c.id}`,
        kind: 'chest',
        pos: V(c.pos[0], ground(c.pos[0], c.pos[1]) + (c.y ?? 0) + 0.5, c.pos[1]),
        radius: 0.5,
        ignoreIds: [c.id],
        available: () => hiddenRevealed(s, c),
        label: () => (c.ownerText ? `${c.name}` : `${c.name} durchsuchen`),
        sub: () =>
          c.ownerText
            ? 'Gehört jemand anderem'
            : chestLock(c) && !isUnlocked(s, c.id)
              ? 'Verschlossen'
              : chestContents(s, c.id).length
                ? undefined
                : 'leer',
        action: () => void this.doChest(c.id),
      });
    }
    // Lesbares
    for (const r of region.readables) {
      if (r.area !== areaId) continue;
      const kindLabel = r.kind === 'book' ? 'lesen' : r.kind === 'board' ? 'lesen' : r.kind === 'tablet' ? 'untersuchen' : 'lesen';
      list.push({
        id: `read:${r.id}`,
        kind: 'read',
        pos: V(r.pos[0], ground(r.pos[0], r.pos[1]) + (r.y ?? (r.kind === 'tablet' ? 0.9 : 1.4)), r.pos[1]),
        radius: 0.5,
        ignoreIds: [r.id, 'market.board', 'market.fountain'],
        label: () => `${r.title} ${kindLabel}`,
        action: () => this.doRead(r.id),
      });
    }
    // Sonderobjekte
    for (const sp of region.specials) {
      if (sp.area !== areaId) continue;
      const y = ground(sp.pos[0], sp.pos[1]) + (sp.y ?? (sp.kind === 'rune_stone' ? 1.2 : sp.kind === 'brambles' ? 0.9 : 1.0));
      list.push({
        id: `special:${sp.id}`,
        kind: 'special',
        pos: V(sp.pos[0], y, sp.pos[1]),
        radius: sp.kind === 'fountain' ? 2.2 : sp.kind === 'brambles' ? 1.2 : 0.6,
        ignoreIds: [sp.id, 'market.fountain', 'temple.pedestal'],
        available: () => this.specialAvailable(sp),
        label: () =>
          sp.kind === 'brambles'
            ? 'Dornenranken durchschneiden'
            : sp.action
              ? sp.action.prompt
              : sp.kind === 'cage' && sp.lock && !s.world.unlocked.includes(sp.id)
                ? `${sp.label} öffnen`
                : sp.label,
        sub: () => (sp.action ? this.actionSub(sp) : undefined),
        action: () => this.doSpecial(sp.id, sp.kind, sp.variant),
      });
    }
    // Betten
    for (const b of region.beds) {
      if (b.area !== areaId) continue;
      list.push({
        id: `bed:${b.id}`,
        kind: 'bed',
        pos: V(b.pos[0], 0.7, b.pos[1]),
        radius: 0.8,
        ignoreIds: [b.id],
        label: () => 'Schlafen bis zum Morgen',
        blocked: () => (b.requiresFlag && !isFlagSet(s, b.requiresFlag) ? b.deniedText : this.creatures?.hostileNear(15) ? 'Unmöglich – Gefahr ist in der Nähe.' : null),
        action: () => void this.sleepSequence(false),
      });
    }
    // Entdeckte Fallen (entschärfen)
    for (const t of region.traps ?? []) {
      if (t.area !== areaId) continue;
      list.push({
        id: `trap:${t.id}`,
        kind: 'special',
        pos: V(t.pos[0], ground(t.pos[0], t.pos[1]) + 0.25, t.pos[1]),
        radius: Math.max(0.5, t.radius * 0.6),
        available: () => s.world.traps[t.id] === 'spotted',
        label: () => `${t.name} entschärfen [Fallenkunde]`,
        sub: () => 'Falle',
        blocked: () => {
          const c = canDisarmTrap(s);
          return c.ok ? null : c.reason;
        },
        action: () => this.disarm(t),
      });
    }
    this.interactables = list;
    this.interactablesArea = areaId;
  }

  // ───────────────────────────── Held: Welt-Aktionen, Schlösser, Fallen, Verstecke ─────────────────────────────

  private specialAvailable(sp: SpecialDef): boolean {
    const s = this.state!;
    if (sp.kind === 'brambles' && isFlagSet(s, 'ruin.brambles_cut')) return false;
    if (sp.when && !evalAll(s, sp.when)) return false;
    if (sp.action && !worldAction(s, sp.action).visible) return false;
    if (sp.kind === 'cage' && s.world.unlocked.includes(sp.id)) return false;
    return true;
  }

  private actionSub(sp: SpecialDef): string | undefined {
    const s = this.state!;
    const v = worldAction(s, sp.action!);
    if (v.done) return 'erledigt';
    if (!v.ways.length) return undefined;
    return v.ways.map((w) => `${w.open ? '✔' : '✖'} ${w.label}`).join('  ');
  }

  /** Auswahl unter mehreren Wegen (Schlüssel/Talent/Kraft …); liefert den Index oder −1 */
  private async chooseWay(title: string, text: string, ways: { label: string; open: boolean; reason?: string }[]): Promise<number> {
    const open = ways.map((w, i) => ({ w, i })).filter((x) => x.w.open);
    if (open.length === 0) return -1;
    if (open.length === 1) return open[0].i;
    const closed = ways.filter((w) => !w.open).map((w) => `${w.label}: ${w.reason ?? 'nicht möglich'}`);
    const idx = await this.ui.confirm(title, [text, ...closed].filter(Boolean).join('\n'), [...open.map((x) => x.w.label), 'Abbrechen']);
    return open[idx]?.i ?? -1;
  }

  private async doWorldAction(sp: SpecialDef): Promise<void> {
    const s = this.state!;
    const def = sp.action!;
    const view = worldAction(s, def);
    if (view.done) {
      this.ui.notify(def.successText, 'info');
      return;
    }
    if (!view.open) {
      const reasons = view.ways.map((w) => `${w.label} – ${w.reason ?? ''}`).join('; ');
      this.ui.notify(`${def.blockedText}${reasons ? ` (${reasons})` : ''}`, 'info');
      this.audio.play('ui_error', { volume: 0.35 });
      return;
    }
    if (this.busy) return;
    this.busy = true;
    try {
      const idx = view.ways.length ? await this.chooseWay(def.prompt, '', view.ways) : undefined;
      if (idx === -1 || this.state !== s) return;
      if (sp.kind === 'bones' || def.channel) {
        const ok = await this.channel(def.channel?.seconds ?? 6, def.channel?.text ?? 'Der Ritus beginnt …');
        if (!ok || this.state !== s) return;
      }
      const r = completeWorldAction(s, def, idx);
      if (!r.ok) {
        this.ui.notify(r.reason, 'info');
        return;
      }
      if (r.xp?.gained) this.announceXp(r.xp.gained, def.prompt);
      this.ui.notify(r.text, 'success');
      this.audio.play('discover', { volume: 0.45 });
      if (r.effects.length) applyEffects(s, r.effects, this.dialogServices(), '');
      if (def.id === 'chk.mine_beam') this.crossBeam();
      this.world.syncState(s);
      this.interactablesArea = '';
      this.handleQuestEvents(updateQuests(s));
      this.ui.refresh();
    } finally {
      this.busy = false;
    }
  }

  /** Eine Handlung über mehrere Sekunden (Ritus); Berührung durch Kreaturen unterbricht */
  private async channel(seconds: number, text: string): Promise<boolean> {
    const s = this.state!;
    this.ui.notify(text, 'info');
    const hpStart = s.player.hp;
    const p = this.player!;
    const x0 = p.position.x;
    const z0 = p.position.z;
    (p.model as unknown as { playAction?: (a: string) => number }).playAction?.('cast_heal');
    for (let t = 0; t < seconds; t += 0.25) {
      await sleep(250);
      if (this.state !== s) return false;
      if (s.player.hp < hpStart || Math.hypot(p.position.x - x0, p.position.z - z0) > 1.5) {
        this.ui.notify('Du wurdest unterbrochen.', 'warning');
        return false;
      }
    }
    return true;
  }

  /** Schmaler Grat im Stollen: auf die jeweils andere Seite wechseln */
  private crossBeam(): void {
    const p = this.player!;
    const far = this.findSpawn('spawn.mine_beam_far');
    const near = this.findSpawn('spawn.mine_beam_near');
    if (!far || !near) return;
    const dFar = Math.hypot(p.position.x - far.pos[0], p.position.z - far.pos[1]);
    const dNear = Math.hypot(p.position.x - near.pos[0], p.position.z - near.pos[1]);
    const to = dNear <= dFar ? far : near;
    this.placePlayerAtSpawn(to.area, to.pos[0], to.pos[1], to.yaw);
  }

  /** Schloss öffnen (Schlüssel, Talent + Werkzeug, Tüftler, Kraft). true = jetzt offen */
  private async tryLock(id: string, name: string, lock: LockDef): Promise<boolean> {
    const s = this.state!;
    if (isUnlocked(s, id)) return true;
    const opts = lockOptions(s, lock);
    if (!opts.open) {
      this.audio.play('door_locked');
      this.ui.notify(`${name} ist verschlossen. Möglich wären: ${opts.ways.map((w) => `${w.label} (${w.reason ?? ''})`).join(', ')}.`, 'info');
      return false;
    }
    if (this.busy) return false;
    this.busy = true;
    try {
      const idx = await this.chooseWay(name, `${name} ist verschlossen.`, opts.ways);
      const way = opts.ways[idx];
      if (!way || this.state !== s) return false;
      const r = openLock(s, id, lock, way.id);
      if (!r.ok) {
        this.ui.notify(r.reason, 'info');
        return false;
      }
      if (r.xp?.gained) this.announceXp(r.xp.gained, 'Schloss geöffnet');
      this.audio.play(r.way === 'break' ? 'cut' : 'chest_open');
      this.ui.notify(r.message, 'success');
      this.world.syncState(s);
      this.interactablesArea = '';
      return true;
    } finally {
      this.busy = false;
    }
  }

  private debugWalkTo(tx: number, tz: number, maxSteps: number) {
    const p = this.player;
    const s = this.state;
    if (!p || !s) return null;
    const area = this.world.active;
    const dt = 1 / 60;
    let maxY = p.position.y;
    let minY = p.position.y;
    let trigger: string | null = null;
    let steps = 0;
    let still = 0;
    for (; steps < maxSteps; steps++) {
      const dx = tx - p.position.x;
      const dz = tz - p.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.25) break;
      // Blickrichtung der Kamera = Laufrichtung (vorwärts)
      const yaw = Math.atan2(dx, dz);
      const before = p.position.clone();
      p.update(
        dt,
        { forward: 1, strafe: 0, run: false, jump: false, cameraYaw: yaw },
        { collision: area.collision, groundAt: area.groundAt, hf: area.kind === 'exterior' ? this.world.hf : null, interiorFloor: area.interior?.floor ?? null, extent: area.kind === 'exterior' ? this.world.region.terrain.playExtent : null, obstacles: [] },
        { speedMul: 1, canRun: false, frozen: false },
      );
      maxY = Math.max(maxY, p.position.y);
      minY = Math.min(minY, p.position.y);
      if (!trigger) {
        for (const portal of WALK_PORTALS) {
          for (const side of ['a', 'b'] as const) {
            const t = portal.walk![side];
            if (!t || portal[side].area !== area.id) continue;
            if (portal.requiresFlag && side === 'a' && !isFlagSet(s, portal.requiresFlag)) continue;
            if (t.minY !== undefined && p.position.y < t.minY) continue;
            if (t.maxY !== undefined && p.position.y > t.maxY) continue;
            if (insideWalkTrigger(t, p.position.x, p.position.z)) trigger = `${portal.id}:${side}`;
          }
        }
        if (trigger) break;
      }
      if (p.position.distanceTo(before) < 1e-4) {
        if (++still > 30) break;
      } else still = 0;
    }
    // Füße zur Ruhe kommen lassen (Höhen-Dämpfung)
    for (let i = 0; i < 30; i++) p.update(dt, { forward: 0, strafe: 0, run: false, jump: false, cameraYaw: 0 }, { collision: area.collision, groundAt: area.groundAt, hf: area.kind === 'exterior' ? this.world.hf : null, interiorFloor: area.interior?.floor ?? null, extent: null, obstacles: [] }, { speedMul: 1, canRun: false, frozen: false });
    const ground = area.groundAt(p.position.x, p.position.z);
    // Prüfgang löst keine echten Übergänge aus (die Prüfung setzt die Figur gleich wieder um)
    this.walkCooldown = 2;
    return { x: p.position.x, y: p.position.y, z: p.position.z, ground, maxY, minY, steps, trigger, dist: Math.hypot(tx - p.position.x, tz - p.position.z), stuck: still > 30 };
  }

  /**
   * Begehbare Übergänge (Treppen, Schächte): Betritt die Spielfigur das Auslöse-Rechteck einer Seite mit passender
   * Fußhöhe, wechselt sie ohne Tastendruck. Verschlossenes/Versiegeltes löst nichts aus (dort hilft E).
   */
  private checkWalkPortals(dt: number): void {
    if (this.walkCooldown > 0) {
      this.walkCooldown -= dt;
      return;
    }
    if (this.transitioning || this.busy || this.dialog) return;
    const s = this.state!;
    const p = this.player!;
    const areaId = this.world.activeId;
    const foot = p.position.y;
    for (const portal of WALK_PORTALS) {
      for (const side of ['a', 'b'] as const) {
        const t = portal.walk![side];
        if (!t || portal[side].area !== areaId) continue;
        if (portal.requiresFlag && side === 'a' && !isFlagSet(s, portal.requiresFlag)) continue;
        if (portal.lock && side === 'a' && !isUnlocked(s, portal.id)) continue;
        if (t.minY !== undefined && foot < t.minY) continue;
        if (t.maxY !== undefined && foot > t.maxY) continue;
        if (!insideWalkTrigger(t, p.position.x, p.position.z)) continue;
        void this.usePortal(portal, side);
        return;
      }
    }
  }

  private async tryPortal(portal: PortalDef, side: 'a' | 'b'): Promise<void> {
    const s = this.state!;
    if (portal.lock && side === 'a' && !isUnlocked(s, portal.id)) {
      const opened = await this.tryLock(portal.id, portal.lockedText ?? portal.label, portal.lock);
      if (!opened) return;
    }
    await this.usePortal(portal, side);
  }

  /** Fallen und Verstecke in der Nähe (alle 0,25 s) */
  private updateHeroWorld(): void {
    const s = this.state!;
    const p = this.player!;
    if (this.busy || this.transitioning || this.dialog) return;
    const areaId = this.world.activeId;
    const region = this.world.region;
    const kind = areaKindOf(areaId);
    let changed = false;
    if (canFindHidden(s, kind)) {
      const hidden: { id: string; name: string; pos: [number, number] }[] = [];
      for (const c of region.chests) if (c.area === areaId && c.hidden && !s.world.found.includes(c.id)) hidden.push({ id: c.id, name: c.name, pos: c.pos });
      for (const pk of region.pickups)
        if (pk.area === areaId && pk.hidden && !s.world.found.includes(pk.id) && !s.world.pickupsTaken.includes(pk.id))
          hidden.push({ id: pk.id, name: ITEM_MAP[pk.item]?.name ?? 'etwas', pos: pk.pos });
      for (const h of hidden) {
        if (Math.hypot(p.position.x - h.pos[0], p.position.z - h.pos[1]) > 6) continue;
        const xp = markFound(s, h.id);
        changed = true;
        this.audio.play('discover', { volume: 0.5 });
        this.ui.notify(`Dein Spürsinn schlägt an: Hier ist etwas versteckt – ${h.name}.`, 'discover');
        if (xp?.gained) this.announceXp(xp.gained, 'Versteck gefunden');
      }
    }
    for (const t of region.traps ?? []) {
      if (t.area !== areaId || s.world.traps[t.id]) continue;
      const d = Math.hypot(p.position.x - t.pos[0], p.position.z - t.pos[1]);
      if (d <= Math.max(5, t.radius + 3) && trapDetects(s, t, kind)) {
        spotTrap(s, t.id);
        changed = true;
        this.audio.play('discover', { volume: 0.5 });
        this.ui.notify(`Vorsicht – ${t.name}! Du erkennst die Falle und umgehst die Stelle.`, 'warning');
      } else if (d <= t.radius) {
        this.springTrap(t);
        return;
      }
    }
    if (changed) {
      this.world.syncState(s);
      this.interactablesArea = '';
    }
  }

  private springTrap(t: TrapDef): void {
    const s = this.state!;
    const r = triggerTrap(s, t, this.settings.difficulty);
    if (!r) return;
    this.world.syncState(s);
    this.interactablesArea = '';
    this.audio.play(t.kind === 'bell' ? 'bell' : 'rune_fail');
    if (r.damage > 0) {
      s.player.hp -= r.damage;
      this.afterDamage(r.damage, r.halved ? `${t.name} – du entgehst dem Schlimmsten` : `${t.name}!`);
    } else this.ui.notify(t.kind === 'bell' ? `Ein Stolperdraht! Irgendwo klirren Glöckchen – ${t.name}.` : `${t.name}!`, 'warning');
    if (r.effects.length) applyEffects(s, r.effects, this.dialogServices(), '');
    this.ui.refresh();
  }

  private disarm(t: TrapDef): void {
    const s = this.state!;
    const r = disarmTrap(s, t);
    if (!r.ok) {
      this.ui.notify(r.reason, 'info');
      return;
    }
    if (r.xp?.gained) this.announceXp(r.xp.gained, 'Falle entschärft');
    this.audio.play('chest_close', { volume: 0.6 });
    this.ui.notify(r.message, 'success');
    this.world.syncState(s);
    this.interactablesArea = '';
  }

  private dynamicInteractables(areaId: string): Interactable[] {
    const s = this.state!;
    const list: Interactable[] = [];
    for (const n of this.npcs.inArea(areaId)) {
      if (n.area === OFFSTAGE_AREA) continue;
      const head = this.npcs.headPosition(n, new THREE.Vector3());
      head.y -= 0.35;
      const asleep = n.activity === 'sleep' && !n.walking;
      list.push({
        id: `npc:${n.def.id}`,
        kind: 'npc',
        pos: head,
        radius: 0.45,
        range: CONFIG.interaction.npcRange,
        // Der Name steht immer da – auch vor dem ersten Gespräch (vorher nur „Ansprechen“ mit Volk und Beruf)
        label: () => `Mit ${n.def.name.split(' ')[0]} sprechen`,
        sub: () => `${n.def.title}, ${raceLabel(n.def.appearance.race, n.def.appearance.bodyType)}`,
        blocked: () => (asleep ? `${n.def.name.split(' ')[0]} schläft tief und fest.` : null),
        action: () => this.talkTo(n),
      });
    }
    const pt = this.creatures?.parleyTarget();
    if (pt) {
      list.push({
        id: `parley:${pt.encounter}`,
        kind: 'npc',
        pos: new THREE.Vector3(pt.x, this.world.active.groundAt(pt.x, pt.z) + 1.0, pt.z),
        radius: 0.6,
        range: 4.5,
        label: () => `Mit ${pt.name} sprechen`,
        sub: () => 'Unterhandlung',
        action: () => this.creatures?.talkTo(pt.encounter),
      });
    }
    for (const d of s.world.dropped) {
      if (d.area !== areaId) continue;
      const def = ITEM_MAP[d.item];
      if (!def) continue;
      list.push({
        id: `dropped:${d.uid}`,
        kind: 'dropped',
        pos: new THREE.Vector3(d.x, d.y + 0.2, d.z),
        radius: 0.3,
        label: () => `${def.name}${d.qty > 1 ? ` (${d.qty})` : ''} aufheben`,
        action: () => {
          const r = pickUpDropped(s, d.uid);
          if (!r.ok) {
            this.ui.notify(r.reason, 'error');
            return;
          }
          this.audio.play('pickup');
          this.ui.notify(r.message ?? `${def.name} aufgehoben.`, 'item');
          this.world.syncState(s);
          this.handleQuestEvents(updateQuests(s));
          this.ui.refresh();
        },
      });
    }
    return list;
  }

  // ───────────────────────────── Aktionen ─────────────────────────────

  private doPickup(pickupId: string, item: string): void {
    const s = this.state!;
    const r = takePickup(s, pickupId);
    if (!r.ok) {
      this.ui.notify(r.reason, 'error');
      this.audio.play('ui_error', { volume: 0.4 });
      return;
    }
    this.audio.play('pickup');
    this.ui.notify(r.message ?? `${ITEM_MAP[item]?.name} aufgenommen.`, 'item');
    this.world.syncState(s);
    this.onItemsGained(item, 0, false);
    this.handleQuestEvents(updateQuests(s));
    this.ui.refresh();
  }

  private async doChest(chestId: string): Promise<void> {
    const s = this.state!;
    const c = this.world.region.chests.find((x) => x.id === chestId)!;
    if (c.ownerText) {
      this.ui.notify(c.ownerText, 'info');
      return;
    }
    const lock = chestLock(c);
    if (lock && !isUnlocked(s, c.id)) {
      const opened = await this.tryLock(c.id, c.name, lock);
      if (!opened || this.state !== s) return;
    }
    const firstOpen = !s.world.chestsOpened.includes(chestId);
    const r = openChest(s, chestId);
    if (r.ok && firstOpen) {
      const coins = luckyCoins(s, chestId);
      if (coins > 0) {
        s.inventory.gold += coins;
        this.ui.notify(`Glückspilz! Zwischen den Brettern findest du ${coins} Gold.`, 'gold');
      }
    }
    if (!r.ok) {
      this.ui.notify(r.reason, 'error');
      return;
    }
    this.audio.play('chest_open');
    this.world.animateChest(this.world.activeId, chestId, true);
    this.containerOpen = true;
    this.ui.openContainer(chestId, c.name);
  }

  /** Epilog (Hauptgeschichte): das Kapitel „Das Jahr des Sterns“ einmal nach dem Bericht bei Aldric zeigen */
  private pendingChronicle = false;

  private showChronicle(): void {
    this.pendingChronicle = false;
    const s = this.state;
    if (!s || !chronicleWritten(s)) return;
    this.audio.play('page');
    this.ui.openDocument('Chronik von Eichenfurt', chronicleText(s), 'book');
  }

  private doRead(readId: string): void {
    const s = this.state!;
    const r = this.world.region.readables.find((x) => x.id === readId)!;
    // Die Chronik im Rathaus endet nach der Hauptgeschichte mit dem Kapitel dieses Spielstands
    const text = r.id === CHRONICLE_READABLE && chronicleWritten(s) ? `${r.text}\n\n${chronicleText(s)}` : r.text;
    this.ui.openDocument(r.title, text, r.kind);
    if (r.effects?.length) applyEffects(s, r.effects, this.dialogServices(), '');
  }

  private doSpecial(id: string, kind: string, variant?: string): void {
    const s = this.state!;
    const stats = computeStats(s);
    const sp = this.world.region.specials.find((x) => x.id === id);
    if (sp?.action) {
      void this.doWorldAction(sp);
      return;
    }
    if (sp && kind === 'cage' && sp.lock) {
      void this.tryLock(sp.id, sp.label, sp.lock).then((opened) => {
        if (!opened || this.state !== s) return;
        if (sp.effects?.length) applyEffects(s, sp.effects, this.dialogServices(), '');
        this.world.syncState(s);
        this.interactablesArea = '';
        this.handleQuestEvents(updateQuests(s));
        this.ui.refresh();
      });
      return;
    }
    switch (kind) {
      case 'fountain':
      case 'well':
        s.player.stamina = stats.maxStamina;
        s.player.hp = Math.min(stats.maxHp, s.player.hp + 3);
        this.audio.play('drink');
        this.ui.notify('Du trinkst vom kühlen, klaren Wasser. Erfrischend!', 'success');
        break;
      case 'shrine':
        s.player.stamina = stats.maxStamina;
        this.audio.play('heal', { volume: 0.5 });
        this.ui.notify(id === 'temple.altar' ? 'Du verharrst einen Moment im Gebet. Warmes Licht scheint dich zu umfangen.' : 'Du sprichst ein kurzes Gebet für eine sichere Reise. Deine Müdigkeit verfliegt.', 'success');
        break;
      case 'pedestal':
        this.ui.notify(
          isFlagSet(s, 'amulet.temple')
            ? 'Das Sternenamulett ruht in sanftem Licht auf dem Podest – sicher im Licht des Morgens.'
            : 'Ein leeres Steinpodest. Eine Inschrift: „Für das Licht, das in der Dunkelheit wacht.“',
          'info',
        );
        break;
      case 'brambles': {
        const main = s.inventory.equipment.mainHand;
        if (!main || !BLADES.has(main)) {
          this.ui.notify('Die Dornenranken sind zu dicht. Mit einer Klinge – Dolch, Schwert, Beil oder Sichel – könntest du sie durchschneiden.', 'info');
          this.audio.play('ui_error', { volume: 0.4 });
          return;
        }
        setFlag(s, 'ruin.brambles_cut');
        this.audio.play('cut');
        this.world.syncState(s);
        this.ui.notify(`Mit ${getItem(main).name} schneidest du dir einen Weg durch die Ranken.`, 'success');
        this.handleQuestEvents(updateQuests(s));
        break;
      }
      case 'rune_stone':
        this.touchRune(variant ?? '', id);
        break;
      default:
        break;
    }
    this.ui.refresh();
  }

  private touchRune(variant: string, id: string): void {
    const s = this.state!;
    if (isFlagSet(s, 'ruin.seal_open')) {
      this.ui.notify('Die Rune leuchtet ruhig. Das Siegel ist bereits gelöst.', 'info');
      return;
    }
    if (this.runeProgress.includes(variant)) {
      this.ui.notify('Diese Rune leuchtet bereits.', 'info');
      return;
    }
    const expected = RUNE_ORDER[this.runeProgress.length];
    if (variant === expected) {
      this.runeProgress.push(variant);
      this.world.setRuneGlow(id, true);
      this.audio.play('rune');
      if (this.runeProgress.length === RUNE_ORDER.length) {
        setFlag(s, 'ruin.seal_open');
        this.runeProgress = [];
        this.audio.play('seal_open');
        this.world.syncState(s);
        this.ui.banner('Das Siegel ist gelöst', 'Eine Treppe führt hinab in die Gruft');
        this.handleQuestEvents(updateQuests(s));
      } else {
        this.ui.notify('Die Rune beginnt blau zu glühen …', 'info');
      }
    } else {
      this.runeProgress = [];
      for (const r of ['rune.moon', 'rune.river', 'rune.oak']) this.world.setRuneGlow(r, false);
      this.audio.play('rune_fail');
      this.damage(2, isFlagSet(s, 'ruin.tablet_read') ? 'Die Runen verlöschen mit einem dumpfen Schlag. Die Reihenfolge war falsch.' : 'Die Runen verlöschen mit einem dumpfen Schlag. Vielleicht verrät eine Inschrift die richtige Reihenfolge?');
    }
  }

  // ───────────────────────────── Dialog ─────────────────────────────

  private dialogServices(): DialogServices {
    return {
      openTrade: (merchantId) => {
        this.pendingAfterDialog = () => this.openTrade(merchantId);
      },
      service: (kind: ServiceKind, cost: number) => this.runService(kind, cost),
      notify: (text) => this.ui.notify(text, 'info'),
      sound: (id) => this.audio.play(id as SfxId),
      questEvents: (events) => this.handleQuestEvents(events),
      itemsGained: (item, qty) => this.onItemsGained(item, qty),
      xpGained: (amount, reason) => this.announceXp(amount, reason),
      levelUpReady: () => this.checkLevelUpReady(),
      groupResolved: (enc, how) => this.onGroupResolved(enc, how),
      alertEncounter: (enc) => {
        if (this.dialog) this.pendingAlert = enc;
        else this.creaturesAlert(enc);
      },
      damaged: (amount, text) => this.afterDamage(amount, text),
    };
  }

  private runService(kind: ServiceKind, cost: number): void {
    const s = this.state!;
    if (cost > 0) {
      this.audio.play('coin');
      this.ui.notify(`−${cost} Gold`, 'gold');
    }
    if (kind === 'rest') {
      this.pendingAfterDialog = () => void this.sleepSequence(true);
      return;
    }
    performService(s, kind);
    this.audio.play('heal');
    this.ui.notify(kind === 'heal' ? 'Deine Wunden sind geheilt.' : 'Der Fluch ist von dir genommen. Die Kälte weicht aus deinen Gliedern.', 'success');
    this.ui.refresh();
  }

  private talkTo(n: NpcRuntime): void {
    const s = this.state!;
    if (!DIALOG_MAP[n.def.dialog]) {
      this.ui.notify(`${n.def.name} nickt dir freundlich zu.`, 'info');
      return;
    }
    const svc = this.dialogServices();
    // Ort des Gesprächspartners (Bedingung `npcAt`; unterwegs keiner) und wer bei ihm steht (Bedingung `withNpcs`):
    // Begrüßungen und Szenen setzen nur voraus, was im Bild auch zu sehen ist
    setDialogScene({
      place: this.npcs.placeOf(n),
      near: this.npcs
        .inArea(n.area)
        .filter((o) => o !== n && o.present !== false && !o.walking && o.activity !== 'sleep' && Math.hypot(o.x - n.x, o.z - n.z) <= 9)
        .map((o) => o.def.id),
    });
    const view = startDialog(s, n.def.dialog, svc);
    // erstes Gespräch setzt `met.<npc>` – Ziele wie „Sprich mit …“ sofort werten
    this.handleQuestEvents(updateQuests(s));
    if (view.ended) return;
    this.dialog = view;
    this.lastTalkNpc = n.def.id;
    this.npcs.beginTalk(n.def.id, this.player!.position);
    const p = this.player!;
    p.yaw = Math.atan2(n.x - p.position.x, n.z - p.position.z);
    p.activity = 'talk';
    this.aimDialogAt(n);
    // spricht im ersten Knoten bereits eine andere Figur, folgt die Kamera ihr
    this.followSpeaker(view);
    this.input.clear();
    this.ui.setPrompt(null);
    this.ui.openDialog(this.dialogUI(view));
    this.audio.voice((NPC_MAP[this.speakerOf(view)] ?? n.def).voice, Math.min(12, Math.ceil(view.text.length / 14)));
  }

  /** Wer in diesem Knoten spricht: die im Knoten genannte Figur, sonst der Gesprächspartner */
  private speakerOf(v: DialogView): string {
    return DIALOG_MAP[v.dialogId]?.nodes[v.nodeId]?.speaker ?? v.npcId;
  }

  /** Blick der Spielfigur und Gesprächskamera auf diese Figur richten */
  private aimDialogAt(n: NpcRuntime): void {
    const p = this.player!;
    const head = this.npcs.headPosition(n, new THREE.Vector3());
    p.lookAt = head.clone();
    this.cam.setFocus(head);
    this.dialogCamNpc = n.def.id;
    const area = this.world.active;
    if (!n.model) return;
    // Umstehende Figuren und Tiere im Umkreis: Die Gesprächskamera weicht ihnen aus. Die Liste wird während des
    // Gesprächs aufgefrischt (weidende Pferde wandern weiter).
    let list: { x: number; y: number; z: number; r?: number }[] = [];
    let fresh = -1;
    const around = (): typeof list => {
      const now = performance.now();
      if (fresh >= 0 && now - fresh < 400) return list;
      fresh = now;
      list = area.kind === 'exterior' ? this.world.animals.bulky(n.x, n.z, 6) : [];
      for (const o of this.npcs.inArea(n.area)) {
        if (o === n || !o.model || Math.hypot(o.x - n.x, o.z - n.z) > 6) continue;
        const h = this.npcs.headPosition(o, new THREE.Vector3());
        list.push({ x: h.x, y: h.y, z: h.z });
      }
      return list;
    };
    const stage = {
      collision: area.collision,
      groundAt: (x: number, z: number) => area.groundAt(x, z),
      ceiling: this.cam.ceiling ?? undefined,
      get bystanders() {
        return around();
      },
    };
    this.director.begin(p.model, n.model, stage, { cinematic: this.settings.cinematicDialog });
  }

  /**
   * Szenen mit mehreren Figuren: Spricht eine andere als bisher, wendet sich die Kamera ihr zu – sofern sie im
   * selben Bereich in Rufweite steht. Sonst bleibt das Bild, wo es ist; das Namensschild wechselt in jedem Fall.
   */
  private followSpeaker(v: DialogView): void {
    const id = this.speakerOf(v);
    if (id === this.dialogCamNpc || !this.player) return;
    const n = this.npcs.get(id);
    if (!n || !n.model || n.area !== this.world.activeId) return;
    const p = this.player.position;
    if (Math.hypot(n.x - p.x, n.z - p.z) > 9) return;
    // wer spricht, sieht die Spielfigur an
    this.npcs.turnTo(id, p);
    this.aimDialogAt(n);
  }

  private dialogUI(v: DialogView): DialogViewUI {
    const s = this.state!;
    // Namensschild, Lippen und Stimmung gehören der Figur, die in diesem Knoten spricht
    const speaker = this.speakerOf(v);
    const npc = NPC_MAP[speaker];
    const def = DIALOG_MAP[v.dialogId];
    const hints = def ? dialogViewHints(def, v.nodeId, v.text, v.options, s.dialog.visited) : null;
    const options = v.options.map((o, i) => ({ ...o, ...(hints?.options[i] ?? {}) }));
    const base = !npc && this.parley
      ? { npcId: v.npcId, npcName: this.parley.speaker, npcTitle: this.parley.title, npcRace: 'Goblin' }
      : { npcId: npc ? speaker : v.npcId, npcName: npc?.name ?? v.npcId, npcTitle: npc?.title ?? '', npcRace: npc ? raceLabel(npc.appearance.race, npc.appearance.bodyType) : undefined };
    const view: DialogViewCine = { ...base, text: v.text, mood: hints?.mood, playerName: s.character.name, options };
    return view;
  }

  chooseDialogOption(index: number): void {
    const s = this.state;
    if (!s || !this.dialog || this.busy) return;
    const view = chooseOption(s, this.dialog, index, this.dialogServices());
    this.applyDialogView(view);
  }

  private applyDialogView(view: DialogView): void {
    if (view.ended) {
      this.finishDialog();
      return;
    }
    this.dialog = view;
    this.followSpeaker(view);
    this.ui.updateDialog(this.dialogUI(view));
    this.audio.voice(NPC_MAP[this.speakerOf(view)]?.voice ?? 1, Math.min(12, Math.ceil(view.text.length / 14)));
    this.ui.refresh();
  }

  endDialog(): void {
    if (!this.dialog) return;
    this.pendingAfterDialog = null;
    this.finishDialog();
  }

  private finishDialog(): void {
    this.dialog = null;
    this.dialogCamNpc = null;
    setDialogScene(null);
    this.ui.closeDialog();
    void this.director.end();
    const p = this.player;
    if (p) {
      p.activity = 'none';
      p.lookAt = null;
    }
    const after = this.pendingAfterDialog;
    this.pendingAfterDialog = null;
    if (after) after();
    const parley = this.parley;
    this.parley = null;
    const alert = this.pendingAlert;
    this.pendingAlert = null;
    if (alert) this.creaturesAlert(alert);
    else if (parley && !this.state?.world.encounters[parley.encounter]?.done) this.creatures?.parleyEnded(parley.encounter);
    if (this.lastTalkNpc) this.barks.hush(this.lastTalkNpc);
    if (!this.tradeMerchant) {
      this.npcs.endTalk();
      this.cam.setFocus(null);
    }
    this.input.clear();
    this.ui.refresh();
  }

  // ───────────────────────────── Handel ─────────────────────────────

  private openTrade(merchantId: string): void {
    if (!MERCHANT_MAP[merchantId]) return;
    ensureMerchant(this.state!, merchantId);
    this.tradeMerchant = merchantId;
    this.ui.openTrade(merchantId);
  }

  closeTrade(): void {
    this.tradeMerchant = null;
    this.npcs.endTalk();
    this.cam.setFocus(null);
    this.input.clear();
  }

  merchantInfo(merchantId: string) {
    const s = this.state!;
    const def = MERCHANT_MAP[merchantId];
    const st = ensureMerchant(s, merchantId);
    const modifiers = markupModifiers(s, merchantId);
    return { name: def.name, npcName: NPC_MAP[def.npc]?.name ?? '', gold: st.gold, modifiers };
  }

  merchantOffers(merchantId: string) {
    return this.state ? merchantOffers(this.state, merchantId) : [];
  }

  sellableItems(merchantId: string) {
    return this.state ? sellableItems(this.state, merchantId) : [];
  }

  buy(merchantId: string, itemId: string, qty: number): ActionResult {
    const s = this.state;
    if (!s || this.tradeMerchant !== merchantId) return fail('Der Handel ist nicht geöffnet.');
    const r = tradeBuy(s, merchantId, itemId, qty);
    if (r.ok) {
      this.onItemsGained(itemId, qty, false);
      this.handleQuestEvents(updateQuests(s));
    }
    return r;
  }

  sell(merchantId: string, itemId: string, qty: number): ActionResult {
    const s = this.state;
    if (!s || this.tradeMerchant !== merchantId) return fail('Der Handel ist nicht geöffnet.');
    const r = tradeSell(s, merchantId, itemId, qty);
    if (r.ok) {
      const eq = s.inventory.equipment;
      this.player?.setEquipment(eq);
      this.portraitDirty = true;
      this.handleQuestEvents(updateQuests(s));
    }
    return r;
  }

  // ───────────────────────────── Schlafen ─────────────────────────────

  private async sleepSequence(fromService: boolean): Promise<void> {
    const s = this.state!;
    if (this.transitioning) return;
    this.transitioning = true;
    await this.ui.fade(true, 700);
    this.audio.play('sleep');
    performService(s, 'rest');
    this.weather.resetClock();
    if (fromService || this.world.activeId === TAVERN_BED_SPAWN.area) {
      await this.teleportTo(TAVERN_BED_SPAWN.area, TAVERN_BED_SPAWN.pos[0], TAVERN_BED_SPAWN.pos[1], TAVERN_BED_SPAWN.yaw);
    }
    this.npcs.snapAll(s);
    this.world.syncState(s);
    await sleep(900);
    this.ui.notify(`Du hast tief und fest geschlafen. Tag ${s.world.day}, ${formatTime(s.world.minute)} – du bist vollständig erholt.`, 'success');
    await this.ui.fade(false, 900);
    this.transitioning = false;
    this.autosave(true);
    this.ui.refresh();
  }

  // ───────────────────────────── Spiel starten / laden ─────────────────────────────

  private async enterWorld(state: GameState, warnings: string[] = []): Promise<void> {
    this.state = state;
    // Hinweise frühestens einige Sekunden nach dem Betreten
    this.worldEnteredAt = this.elapsed;
    this.lastHintAt = this.elapsed - HINT_GAP_SEC + 6;
    this.dialog = null;
    this.tradeMerchant = null;
    this.runeProgress = [];
    this.exhausted = false;
    this.autosaveTimer = 0;
    this.tracked = this.firstActiveQuest();
    const eq = state.inventory.equipment;
    if (!this.player) this.player = new PlayerController(state.character.appearance, eq, qualityProfile(this.settings.quality).characterDetailDistance > 0 ? 2 : 1);
    else this.player.rebuild(state.character.appearance, eq);
    this.world.scene.add(this.player.model.root);
    this.world.trackShadowCaster(this.player.model.root);
    this.player.model.root.visible = true;
    // Ausblend-Materialien der Spielfigur vorab übersetzen (kein Ruckler beim ersten Gang dicht an eine Wand)
    await this.world.precompile(this.graphics.renderer, this.graphics.camera, this.player.model.fadeWarmupMeshes(), this.graphics.post.compileTarget()).catch(() => undefined);
    for (const r of ['rune.moon', 'rune.river', 'rune.oak']) this.world.setRuneGlow(r, false);
    let area = state.player.areaId;
    if (!regionOfArea(area)) {
      warnings.push('Der gespeicherte Aufenthaltsort existiert nicht mehr – du startest am Dorfeingang.');
      const sp = this.findSpawn(START_REGION.startSpawn)!;
      area = sp.area;
      state.player.x = sp.pos[0];
      state.player.z = sp.pos[1];
      state.player.yaw = sp.yaw;
    }
    await this.teleportTo(area, state.player.x, state.player.z, state.player.yaw);
    this.npcs.endTalk();
    this.npcs.snapAll(state);
    this.world.closeAllDoors();
    this.world.syncState(state);
    this.cam.setFocus(null);
    this.graphics.setStudio(false);
    this.mode = 'playing';
    this.input.clear();
    this.portraitDirty = true;
    // Karte vorab zeichnen (einmalig) – sonst stockt das erste Bild mit der Übersichtskarte
    this.world.mapImage(this.world.region.terrain.playExtent * 2 + 10);
    this.ui.enterGame();
    this.updateAmbience();
    for (const w of warnings) this.ui.notify(w, 'warning');
    this.sneaking = false;
    this.levelUpAnnounced = false;
    this.weather.seed = weatherSeed(state.id);
    this.weather.resetClock();
    this.barks.reset();
    this.barkLayer?.clear();
    this.abilities?.reset();
    this.creatures?.setArea(this.world.activeId);
    this.ui.refresh();
    if (state.character.hero.needsSetup) setTimeout(() => this.state === state && this.ui.openPanel('setup'), 800);
    else this.checkLevelUpReady();
  }

  async startNewGame(opts: { name: string; appearance: Appearance; outfitId: string; hero: NewCharacterHero }): Promise<ActionResult> {
    await this.takeOver();
    const name = opts.name.trim();
    if (!name) return fail('Bitte gib deiner Figur einen Namen.');
    if (!RACE_MAP[opts.appearance.race]) return fail('Unbekannte Rasse.');
    if (!OUTFITS.some((o) => o.id === opts.outfitId)) return fail('Unbekannte Startkleidung.');
    const v = validateHero(opts.hero, opts.appearance.race);
    if (!v.ok) return v;
    let st: GameState;
    try {
      st = createNewGame({ name, appearance: opts.appearance, outfitId: opts.outfitId, hero: opts.hero });
    } catch (e) {
      return fail(`Das Spiel konnte nicht erstellt werden: ${(e as Error).message}`);
    }
    await this.ui.fade(true, 500);
    this.graphics.setViewOffset(0);
    await this.enterWorld(st);
    await sleep(150);
    await this.ui.fade(false, 900);
    this.ui.banner('Eichenfurt', 'Ein Dorf an der Furt des Silberlaufs');
    // Einstiegsauftrag: ein klares erstes Ziel (Übersichtskarte, Karte, Tagebuch) statt nur eines Hinweises
    this.handleQuestEvents(startQuest(st, START_QUEST));
    this.tracked = START_QUEST;
    this.autosave(true);
    return ok();
  }

  hasContinue(): boolean {
    return this.store.latest() !== null;
  }

  async continueGame(): Promise<ActionResult> {
    await this.takeOver();
    const slot = this.store.latest();
    if (!slot) return fail('Es gibt noch keinen Spielstand.');
    return this.loadFrom(slot);
  }

  listSaves() {
    return this.store.slots().map((x) => ({ ...x, thumb: x.meta ? (this.store.thumb(x.id) ?? undefined) : undefined }));
  }

  saveTo(slot: SlotId): ActionResult {
    const s = this.state;
    if (!s || this.mode !== 'playing') return fail('Speichern ist nur im laufenden Spiel möglich.');
    if (this.transitioning) return fail('Bitte warte einen Moment.');
    if (this.creatures?.hostileNear(15)) return fail('Nicht jetzt – Kreaturen sind dir auf den Fersen.');
    const r = this.store.save(slot, s);
    if (r.ok) this.thumbPending = slot;
    return r;
  }

  private autosave(force = false, quiet = false): void {
    if (!this.state || this.mode !== 'playing' || this.benchRunning || this.yielded) return;
    if (!force && (this.dialog || this.transitioning || this.creatures?.nearbyThreat().noticed)) return;
    this.autosaveTimer = 0;
    this.lastAutosave = this.elapsed;
    const r = this.store.save('auto', this.state);
    if (r.ok) this.thumbPending = 'auto';
    if (r.ok && !quiet) this.ui.notify('Automatisch gespeichert', 'save');
    if (r.ok) this.requestPersistentStorage();
  }

  private persistAsked = false;

  /**
   * Spielstände vor dem Aufräumen des Browsers schützen (Speicherdruck, Safari löscht Seitendaten nach einigen Tagen
   * ohne Besuch): einmal dauerhaften Speicher erbitten. Chrome und Safari entscheiden still, Firefox fragt nach.
   */
  private requestPersistentStorage(): void {
    if (this.persistAsked) return;
    this.persistAsked = true;
    const st = typeof navigator !== 'undefined' ? navigator.storage : undefined;
    if (!st?.persist || !st.persisted) return;
    void st
      .persisted()
      .then((p) => (p ? true : st.persist()))
      .catch(() => false);
  }

  /** Spiel in diesem Tab übernehmen, bevor Spielstände gelesen oder geschrieben werden */
  private async takeOver(): Promise<void> {
    this.yielded = false;
    await this.instance.claim();
  }

  /** Ein anderer Tab hat übernommen: Stand sichern, hier ruhen */
  private yieldToOtherTab(): void {
    if (this.mode !== 'playing' || this.yielded || this.benchRunning) return;
    this.autosave(true, true);
    this.yielded = true;
    if (!this.modalOpen) this.ui.openPanel('pause');
    void this.ui
      .confirm(
        'In einem anderen Tab geöffnet',
        'RollBerry World läuft jetzt in einem anderen Tab oder Fenster. Damit sich die Spielstände nicht gegenseitig überschreiben, ruht das Spiel hier – dein Fortschritt ist gesichert.',
        ['Hier weiterspielen'],
      )
      .then(() => location.reload());
  }

  private quickSave(): void {
    if (this.benchRunning) return;
    const r = this.saveTo('quick');
    if (r.ok) this.audio.play('save');
    this.ui.notify(r.ok ? 'Schnellspeicherung erstellt (F9 lädt sie).' : r.reason, r.ok ? 'save' : 'error');
  }

  private async quickLoad(): Promise<void> {
    const r = await this.loadFrom('quick');
    if (!r.ok) this.ui.notify(r.reason, 'error');
    else this.ui.notify('Schnellspeicherung geladen.', 'save');
  }

  async loadFrom(slot: SlotId): Promise<ActionResult> {
    await this.takeOver();
    const r = this.store.load(slot);
    if (!r.ok) return fail(r.error);
    await this.ui.fade(true, 350);
    this.ui.closeAll();
    this.ui.hideMainMenu();
    this.graphics.setViewOffset(0);
    await this.enterWorld(r.state, r.warnings);
    await this.ui.fade(false, 500);
    return ok('Spielstand geladen.');
  }

  deleteSave(slot: SlotId): void {
    this.store.remove(slot);
  }

  exportSave(): { filename: string; content: string } | null {
    const s = this.state;
    if (!s) return null;
    const safe = s.character.name.replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 24) || 'held';
    return { filename: `rollberry_${safe}_tag${s.world.day}.json`, content: serializeSave(s) };
  }

  async importSave(text: string): Promise<ActionResult> {
    const r = deserializeSave(text);
    if (!r.ok) return fail(r.error);
    await this.takeOver();
    await this.ui.fade(true, 350);
    this.ui.closeAll();
    this.ui.hideMainMenu();
    this.graphics.setViewOffset(0);
    await this.enterWorld(r.state, r.warnings);
    await this.ui.fade(false, 500);
    return ok('Spielstand importiert und geladen.');
  }

  // ───────────────────────────── Leistungstest ─────────────────────────────

  /** Leistungstest für die Oberfläche (Einstellungen im Hauptmenü): Zusammenfassung + Bericht */
  /**
   * Eingebettet (Artefakt-Seite): Die einbettende Seite kann den Leistungstest per Nachricht starten
   * (`{ type: 'rollberry-bench-run', opts }`) – Messungen auf fremder Hardware ohne Bedienung im Rahmen. Nur aus dem
   * Hauptmenü; das Ergebnis kommt als `rollberry-bench` zurück (siehe `runBenchmark`).
   */
  private listenForBenchRequests(): void {
    if (typeof window === 'undefined' || window.parent === window) return;
    window.addEventListener('message', (e: MessageEvent) => {
      const d = e.data as { type?: string; opts?: BenchOptions } | null;
      if (e.source !== window.parent || !d || d.type !== 'rollberry-bench-run') return;
      const o = d.opts ?? {};
      const q = o.quality === 'low' || o.quality === 'medium' || o.quality === 'high' || o.quality === 'ultra' ? o.quality : undefined;
      const fl = o.frameLimit === 'auto' || o.frameLimit === '30' || o.frameLimit === '60' ? o.frameLimit : undefined;
      const opts: BenchOptions = { split: !!o.split, gpuTimer: o.gpuTimer !== false, parts: o.parts !== false, quality: q, adaptive: !!o.adaptive, frameLimit: fl, sampleMs: typeof o.sampleMs === 'number' ? Math.min(20000, Math.max(1000, o.sampleMs)) : undefined };
      this.runBenchmark(opts).catch((err: unknown) => {
        try {
          window.parent.postMessage({ type: 'rollberry-bench', error: String((err as Error)?.message ?? err) }, '*');
        } catch {
          /* nichts */
        }
      });
    });
  }

  async runBenchmarkReport(): Promise<{ summary: string; text: string }> {
    const { report, text } = await this.runBenchmark({ split: true });
    const worst = report.scenes.reduce((a, b) => (b.msMed > a.msMed ? b : a), report.scenes[0]);
    const avgFps = report.scenes.reduce((a, s) => a + s.fps, 0) / Math.max(1, report.scenes.length);
    const gpu = report.gpu ? `${report.gpu}\n` : '';
    const summary =
      `${gpu}Qualität ${report.quality}, ${report.resolution[0]}×${report.resolution[1]}: im Mittel ${avgFps.toFixed(0)} Bilder/s, ` +
      `am langsamsten „${worst.label}“ mit ${worst.fps} Bildern/s.`;
    return { summary, text };
  }

  /**
   * Leistungstest (nur aus dem Hauptmenü): Wegwerf-Spielstand ohne Speichern, feste Zeichenfläche (Standard
   * 1920×1080, wie ein Laptop-Bildschirm), dynamische Auflösung aus; misst Standardszenen und optional die
   * Kostenaufteilung. Danach zurück ins Hauptmenü, alle Einstellungen unverändert.
   */
  async runBenchmark(opts: BenchOptions & { size?: [number, number] | null } = {}): Promise<{ report: BenchReport; text: string }> {
    if (this.benchRunning) throw new Error('Der Leistungstest läuft bereits.');
    if (this.mode !== 'menu') throw new Error('Der Leistungstest startet aus dem Hauptmenü.');
    this.benchRunning = true;
    const g = this.graphics;
    this.benchFrameLimit = opts.frameLimit ?? 'off';
    g.setFrameLimit(this.benchFrameLimit);
    // Qualität nur für diesen Lauf
    const prevQuality = opts.quality && opts.quality !== this.settings.quality ? { quality: this.settings.quality, autoQuality: this.settings.autoQuality } : null;
    if (prevQuality) this.updateSettings({ quality: opts.quality, autoQuality: false });
    const size = opts.size === undefined ? ([1920, 1080] as [number, number]) : opts.size;
    const lightShadow: THREE.Light[] = [];
    const hidden: THREE.Object3D[] = [];
    let timer: GpuTimer | null = null;
    try {
      g.setAdaptive(!!opts.adaptive && this.settings.adaptiveResolution);
      g.setAutoQuality(false);
      g.setFixedSize(size);
      timer = opts.gpuTimer === false ? null : GpuTimer.create(g.renderer.getContext());
      g.gpuTimer = timer;
      this.ui.hideMainMenu();
      const t0 = performance.now();
      const st = createNewGame({ name: 'Leistungstest', appearance: defaultAppearance('human', 'm'), outfitId: OUTFITS[0].id, hero: DEFAULT_HERO });
      await this.enterWorld(st);
      const startGameMs = performance.now() - t0;
      const self = this;
      const sp = (portal: string) => {
        const r = this.world.region;
        const p = r.portals.find((x) => x.id === portal);
        return p ? r.spawns.find((x) => x.id === p.b.spawn) ?? null : null;
      };
      const setWeather = (kind: 'storm' | null, minute: number) => {
        const s = this.state!;
        this.weather.force(kind, s.world.day, minute, 240);
      };
      const host: BenchHost = {
        async scene(id) {
          self.benchMotion = false;
          const s = self.state!;
          const at = (minute: number) => self.debug.setTime(minute);
          if (id === 'markt_tag' || id === 'markt_dreh') {
            at(12 * 60);
            setWeather(null, 12 * 60);
            self.debug.teleport(self.world.exteriorId, MARKET_VIEW[0], MARKET_VIEW[1], MARKET_VIEW[2]);
          } else if (id === 'markt_nacht') {
            at(22 * 60 + 30);
            self.debug.teleport(self.world.exteriorId, MARKET_VIEW[0], MARKET_VIEW[1], MARKET_VIEW[2]);
            setWeather('storm', 22 * 60 + 30);
          } else if (id === 'wolfsbau') {
            at(17 * 60);
            setWeather(null, 17 * 60);
            const enc = self.world.region.encounters?.find((e) => e.id === 'enc.wolves_den');
            const c = enc?.center ?? [0, 0];
            let pos: [number, number] = [c[0], c[1] + 14];
            for (let k = 0; k < 16; k++) {
              const a = (k * Math.PI) / 8;
              const x = c[0] + Math.sin(a) * 14, z = c[1] + Math.cos(a) * 14;
              if (!self.world.active.collision.circleOverlaps(x, z, 0.5) && self.world.hf.waterDepthAt(x, z) < 0.3) {
                pos = [x, z];
                break;
              }
            }
            self.debug.teleport(self.world.exteriorId, pos[0], pos[1], Math.atan2(c[0] - pos[0], c[1] - pos[1]));
            self.sneaking = true;
          } else if (id === 'taverne') {
            at(20 * 60 + 30);
            setWeather(null, 20 * 60 + 30);
            const t = sp('portal.tavern');
            if (t) self.debug.teleport(t.area, t.pos[0], t.pos[1], t.yaw);
          } else if (id === 'stollen') {
            const t = sp('portal.mine');
            if (t) self.debug.teleport(t.area, t.pos[0], t.pos[1], t.yaw);
          }
          if (id !== 'wolfsbau') self.sneaking = false;
          if (self.player) self.cam.yaw = self.player.yaw;
          s.player.stamina = Math.max(s.player.stamina, 50);
          await sleep(400);
        },
        setMotion(on) {
          self.benchMotion = on;
        },
        toggle(t: BenchToggle, on: boolean) {
          const w = self.world;
          switch (t) {
            case 'halfRes':
              g.setRenderScale(on ? 0.5 * self.settings.renderScale : self.settings.renderScale);
              break;
            case 'noPost':
              g.debugNoPost = on;
              break;
            case 'noShadows':
              if (on) {
                w.scene.traverse((o) => {
                  const l = o as THREE.Light;
                  if (l.isLight && l.castShadow) {
                    l.castShadow = false;
                    lightShadow.push(l);
                  }
                });
              } else {
                for (const l of lightShadow) l.castShadow = true;
                lightShadow.length = 0;
              }
              break;
            case 'noFigures':
              self.benchHideFigures = on;
              if (on) {
                w.scene.traverse((o) => {
                  if ((o.name === 'character' || o.name === 'creature' || o.userData.creatureModel) && o.visible) {
                    o.visible = false;
                    hidden.push(o);
                  }
                });
              } else {
                for (const o of hidden) o.visible = true;
                hidden.length = 0;
              }
              break;
            case 'noNature':
              w.nature.root.visible = !on;
              break;
            case 'oneLight':
              w.lightPool.setMax(on ? 1 : qualityProfile(self.settings.quality).pointLights);
              break;
          }
        },
        async measure(ms, parts) {
          self.perfProbe.reset();
          timer?.reset();
          sections.reset();
          sections.enabled = !!parts;
          // Werkzeug-Haken (Profiler im Messlauf): optional, sonst wirkungslos
          const hook = (globalThis as { __benchPhase?: (phase: 'start' | 'end') => Promise<void> | void }).__benchPhase;
          // Zeichenaufrufe aufschlüsseln: mit Materialwechsel (alle Uniforms neu) bzw. gleiches Material
          const unwrap = parts ? wrapDrawProfiler(g.renderer) : null;
          await hook?.('start');
          const rz0 = g.resizeCount;
          await sleep(ms);
          const resizes = g.resizeCount - rz0;
          await hook?.('end');
          unwrap?.();
          sections.enabled = false;
          const r = self.perfProbe.summary(g.renderer);
          const gpu = timer ? msStats(timer.samples) : null;
          return {
            frames: r.frames,
            msMed: r.intervalMed,
            msP95: r.intervalP95,
            fps: r.fpsMedian,
            gpuMs: gpu?.med ?? null,
            gpuP95: gpu?.p95 ?? null,
            cpuMs: Math.round((r.updateMed + r.renderMed) * 10) / 10,
            updateMs: Math.round(r.updateMed * 10) / 10,
            renderMs: Math.round(r.renderMed * 10) / 10,
            calls: r.calls,
            triangles: r.triangles,
            ...(parts ? { parts: sections.report() } : {}),
            ...(opts.adaptive ? { scale: g.stats().adaptiveScale, resizes } : {}),
          };
        },
        wait: (ms) => sleep(ms),
        progress: (text) => this.ui.notify(text, 'info'),
      };
      const res = await runBenchScenes(host, opts);
      const info = probeGpu();
      const auto = this.settings.autoQuality ? `Automatisch: ${autoQualityInfo()?.reason ?? 'ohne Erkennung'}` : 'manuell gewählt';
      const report: BenchReport = {
        version: 1,
        date: new Date().toISOString(),
        gpu: info?.renderer ?? '',
        vendor: info?.vendor ?? '',
        browser: typeof navigator !== 'undefined' ? navigator.userAgent : '',
        quality: this.settings.quality,
        autoQuality: auto,
        resolution: g.drawingSize,
        pixelRatio: Math.round(g.pixelRatio * 100) / 100,
        devicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
        gpuTimer: !!timer,
        menuReadyMs: this.menuReadyMs !== null ? Math.round(this.menuReadyMs) : null,
        startGameMs: Math.round(startGameMs),
        programs: g.renderer.info.programs?.length ?? 0,
        // aufeinanderfolgende Abschnitte mit gleicher Anzeige (Zeitscheiben) zusammengefasst
        loadPhases: this.loadTrace
          .map((p, i, a) => ({ label: p.label, ms: (a[i + 1]?.t ?? (this.menuReadyMs !== null ? Math.round(this.menuReadyMs) : p.t)) - p.t }))
          .reduce<{ label: string; ms: number }[]>((acc, p) => {
            const last = acc[acc.length - 1];
            if (last && last.label === p.label) last.ms += p.ms;
            else acc.push({ ...p });
            return acc;
          }, []),
        scenes: res.scenes,
        split: res.split,
      };
      const text = formatBenchReport(report);
      // eingebettet (z. B. als Artefakt): Bericht an die einbettende Seite melden – Messung ohne Zugriff auf den Rahmen
      try {
        if (typeof window !== 'undefined' && window.parent && window.parent !== window) window.parent.postMessage({ type: 'rollberry-bench', text, report }, '*');
      } catch {
        /* einbettende Seite nimmt nichts an */
      }
      return { report, text };
    } finally {
      sections.enabled = false;
      this.benchMotion = false;
      this.benchHideFigures = false;
      for (const l of lightShadow) l.castShadow = true;
      for (const o of hidden) o.visible = true;
      g.debugNoPost = false;
      if (this.world) {
        this.world.nature.root.visible = true;
        this.world.lightPool.setMax(qualityProfile(this.settings.quality).pointLights);
      }
      g.gpuTimer = null;
      timer?.dispose();
      g.setFixedSize(null);
      g.setRenderScale(this.settings.renderScale);
      g.setAdaptive(this.settings.adaptiveResolution);
      g.setAutoQuality(!!this.settings.autoQuality);
      g.setFrameLimit(this.settings.frameLimit ?? 'auto');
      if (this.state) this.weather.force(null, this.state.world.day, this.state.world.minute);
      this.sneaking = false;
      if (this.mode !== 'menu') this.quitToMenu();
      this.benchRunning = false;
      if (prevQuality) this.updateSettings(prevQuality);
      g.setFrameLimit(this.settings.frameLimit ?? 'auto');
    }
  }

  quitToMenu(): void {
    this.director.cancel(this.graphics.camera);
    this.state = null;
    this.dialog = null;
    this.tradeMerchant = null;
    this.transitioning = false;
    if (this.player) this.player.model.root.visible = false;
    this.interaction.hideMarker();
    this.world.lightPool.setOverride('lantern', null, 0);
    this.world.lightPool.setOverride('orb', null, 0);
    this.npcs.endTalk();
    this.cam.setFocus(null);
    void this.switchRegion(START_REGION.id);
    this.world.setActiveArea(this.world.exteriorId);
    this.world.syncState(this.menuState);
    this.npcs.snapAll(this.menuState);
    this.mode = 'menu';
    this.ui.leaveGame();
    this.ui.showMainMenu();
    this.audio.setMusic('menu');
    this.audio.setAmbience({ interior: null, nightFactor: 0.3, river: 0.2, forest: 0.3, village: 0.6, fire: 0, forge: 0 });
  }

  isInGame(): boolean {
    return this.mode === 'playing' && !!this.state;
  }

  // ───────────────────────────── Charaktererstellung ─────────────────────────────

  readonly preview = {
    setCharacter: (a: Appearance, eq: EquipmentMap) => this.studio.setCharacter(a, eq),
    rotateBy: (r: number) => this.studio.rotateBy(r),
    zoomBy: (d: number) => this.studio.zoomBy(d),
    focus: (t: 'body' | 'face') => this.studio.focus(t),
    setAnimation: (a: 'idle' | 'walk' | 'run' | 'talk') => this.studio.setAnimation(a),
  };

  enterCreator(): void {
    this.mode = 'creator';
    this.graphics.setStudio(true);
    this.graphics.setViewOffset(0.17);
    this.audio.setMusic('menu');
  }

  leaveCreator(): void {
    this.graphics.setStudio(false);
    this.graphics.setViewOffset(0);
    if (this.mode === 'creator') this.mode = 'menu';
  }

  // ───────────────────────────── Zustand für die UI ─────────────────────────────

  getState(): GameState | null {
    return this.state;
  }

  getStats() {
    return this.state ? computeStats(this.state) : null;
  }

  getCapacity() {
    return this.state ? { used: usedSlots(this.state.inventory), capacity: capacityOf(this.state) } : null;
  }

  // Einstellungen
  getSettings(): Settings {
    return { ...this.settings };
  }

  updateSettings(partial: Partial<Settings>): void {
    const prev = this.settings;
    this.settings = sanitizeSettings({ ...this.settings, ...partial });
    saveSettings(this.settings);
    this.applyAudioSettings();
    if (prev.quality !== this.settings.quality && this.world) {
      this.world.setQuality(this.settings.quality);
      this.ambientLife?.setQuality(this.settings.quality);
    }
    this.applyGraphicsSettings();
    // neue Stufe → andere Shader (Lichterzahl, Schatten, HDR-Ziel): vorab übersetzen statt mitten im Bild zu ruckeln
    if (prev.quality !== this.settings.quality && this.world && !this.benchRunning) void this.warmShaders('Grafik wird angepasst …');
  }

  /**
   * Shader der aktuellen Welt vorab übersetzen (parallel, falls der Browser es kann) und solange keine Bilder
   * zeichnen – das letzte Bild bleibt stehen. Dauert es länger als einen Augenblick, erscheint die Ladeanzeige.
   */
  private async warmShaders(text: string): Promise<void> {
    if (this.warming || !this.world) return;
    this.warming = true;
    const g = this.graphics;
    g.hold = true;
    let overlay = false;
    const shown = setTimeout(() => {
      overlay = true;
      this.ui.showLoading(0.6, text);
    }, 250);
    try {
      const extra: THREE.Object3D[] = this.player ? [this.player.model.root, ...this.player.model.fadeWarmupMeshes()] : [];
      const warm = this.npcs?.warmupMesh();
      if (warm) extra.push(warm);
      await this.world.precompile(g.renderer, g.camera, extra, g.post.compileTarget());
      warm?.removeFromParent();
      g.post.compile();
    } catch (err) {
      console.warn('Shader-Vorbereitung fehlgeschlagen', err);
    } finally {
      clearTimeout(shown);
      if (overlay) this.ui.hideLoading();
      g.hold = false;
      g.pacer.force();
      this.warming = false;
    }
  }

  private warming = false;
  /** Bildratenbegrenzung während des Leistungstests (Standard ungebremst) */
  private benchFrameLimit: 'auto' | '30' | '60' | 'off' = 'off';

  /**
   * Robustheit nach gängiger Praxis für Browserspiele: Grafikkontext-Verlust überstehen, Akkubetrieb erkennen,
   * Bildraten-Wechsel melden, bei Fensterwechsel pausieren.
   */
  private installRobustness(): void {
    const g = this.graphics;
    let lostTimer = 0;
    g.onContextLost = () => {
      // Spielstand sichern: kommt der Kontext nicht zurück, bleibt nur das Neuladen
      this.autosave(true);
      this.ui.showLoading(0.5, 'Die Grafik wird wiederhergestellt …');
      lostTimer = window.setTimeout(() => {
        if (!g.contextLost) return;
        void this.ui
          .confirm('Grafik zurückgesetzt', 'Der Browser hat die Grafik zurückgesetzt und gibt sie nicht wieder frei (z. B. nach einem Treiber-Neustart). Dein Spiel wurde gespeichert – nach dem Neuladen geht es dort weiter.', ['Neu laden'])
          .then(() => location.reload());
      }, 8000);
    };
    g.onContextRestored = () => {
      clearTimeout(lostTimer);
      this.ui.hideLoading();
      this.world.resetEnvironment();
      void this.warmShaders('Die Grafik wird wiederhergestellt …');
    };
    g.onFrameCap = (cap, reason) => {
      if (this.mode !== 'playing') return;
      if (reason === 'battery') this.ui.notify('Akkubetrieb: Bildrate auf 30 begrenzt, um Strom zu sparen.', 'info');
      else if (reason === 'steady' && cap === 30) this.ui.notify('Bildrate auf gleichmäßige 30 Bilder/s gestellt – das läuft ruhiger als schwankende Werte (Einstellungen → Grafik → Bildrate).', 'info');
    };
    // Akkubetrieb (Battery Status API, wo vorhanden)
    const nav = navigator as Navigator & { getBattery?: () => Promise<EventTarget & { charging: boolean }> };
    nav
      .getBattery?.()
      .then((b) => {
        const upd = () => g.setOnBattery(!b.charging);
        upd();
        b.addEventListener('chargingchange', upd);
      })
      .catch(() => undefined);
    // Fensterwechsel: Spiel pausieren (Pausenmenü), damit im Hintergrund nichts passiert
    const pause = () => {
      if (this.settings.pauseOnBlur === false || this.benchRunning) return;
      if (this.mode !== 'playing' || this.dialog || this.transitioning || this.modalOpen || this.ui.isBlockingInput()) return;
      this.ui.openPanel('pause');
    };
    window.addEventListener('blur', pause);
    document.addEventListener('visibilitychange', () => document.hidden && pause());
    // Tab verlassen oder schließen: sofort sichern – sonst gehen bis zu drei Minuten Fortschritt verloren. Auf
    // Mobilgeräten ist „hidden“ das letzte verlässliche Ereignis, bevor der Browser einen Tab verwirft.
    const saveOnLeave = () => {
      if (!this.transitioning) this.autosave(true, true);
    };
    document.addEventListener('visibilitychange', () => document.hidden && saveOnLeave());
    window.addEventListener('pagehide', () => {
      saveOnLeave();
      this.instance.leave();
    });
    window.addEventListener('pageshow', (e) => e.persisted && this.instance.rejoin());
    // nur ein spielender Tab
    this.instance.onTakenOver = () => this.yieldToOtherTab();
  }

  resetSettings(): void {
    this.updateSettings({ ...DEFAULT_SETTINGS });
  }

  private applyAudioSettings(): void {
    const s = this.settings;
    this.audio.setVolumes({ master: s.masterVolume, music: s.musicVolume, ambient: s.ambientVolume, effects: s.effectsVolume });
  }

  private applyGraphicsSettings(): void {
    const s = this.settings;
    this.graphics.setQuality(s.quality);
    this.graphics.setAdaptive(s.adaptiveResolution);
    this.graphics.setMsaa(!!s.msaa);
    this.graphics.setAo(s.ambientOcclusion !== false);
    setActiveKeymap(s.keys);
    this.graphics.setRenderScale(s.renderScale);
    this.graphics.setFov(s.fov);
    this.graphics.setAutoQuality(!!s.autoQuality);
    // Leistungstest misst ungebremst
    this.graphics.setFrameLimit(this.benchRunning ? this.benchFrameLimit : (s.frameLimit ?? 'auto'));
    for (const r of this.regions.values()) r.npcs.setQuality(s.quality);
    this.cam.setBaseFov(s.fov);
    this.weather.flashScale = s.reduceFlashes ? 0.2 : 1;
    if (!s.runToggle) this.runToggled = false;
    // Oberflächengröße: Faktor auf die automatische Größe (CSS-zoom der Oberfläche)
    this.uiRoot.style.setProperty('--ui-user', String(s.uiScale ?? 1));
    this.cam.sensitivity = s.mouseSensitivity;
    this.cam.invertY = s.invertY;
  }

  // Inventar
  equip(itemId: string): ActionResult {
    const s = this.state;
    if (!s) return fail('Kein Spiel geladen.');
    const r = equipItem(s, itemId);
    if (r.ok) {
      this.player?.setEquipment(s.inventory.equipment);
      this.portraitDirty = true;
      this.ui.refresh();
    }
    return r;
  }

  unequip(slot: EquipSlot): ActionResult {
    const s = this.state;
    if (!s) return fail('Kein Spiel geladen.');
    const r = unequipSlot(s, slot);
    if (r.ok) {
      this.player?.setEquipment(s.inventory.equipment);
      this.portraitDirty = true;
      this.ui.refresh();
    }
    return r;
  }

  useItem(itemId: string): ActionResult {
    const s = this.state;
    if (!s) return fail('Kein Spiel geladen.');
    const def = ITEM_MAP[itemId];
    if (def?.use?.ability) {
      if (!this.abilities) return fail('Gerade nicht möglich.');
      this.ui.closeAll();
      const r = this.abilities.use(itemId);
      this.ui.refresh();
      return r;
    }
    const r = useItem(s, itemId);
    if (r.ok) {
      if (def?.use?.hp) this.audio.play('heal', { volume: 0.35 });
      if (r.message) this.ui.notify(r.message, 'success');
      this.handleQuestEvents(updateQuests(s));
      this.ui.refresh();
    }
    return r;
  }

  dropItem(itemId: string, qty: number): ActionResult {
    const s = this.state;
    const p = this.player;
    if (!s || !p) return fail('Kein Spiel geladen.');
    const a = this.world.active;
    const fx = p.position.x + Math.sin(p.yaw) * 0.8;
    const fz = p.position.z + Math.cos(p.yaw) * 0.8;
    const spot = a.collision.circleOverlaps(fx, fz, 0.2) ? { x: p.position.x, z: p.position.z } : { x: fx, z: fz };
    const r = dropItem(s, itemId, qty, { area: a.id, x: spot.x, y: a.groundAt(spot.x, spot.z), z: spot.z }, generateId('drop'));
    if (r.ok) {
      this.world.syncState(s);
      this.audio.play('pickup', { volume: 0.5, pitch: 0.8 });
      this.handleQuestEvents(updateQuests(s));
      this.ui.refresh();
    }
    return r;
  }

  canDropOrSell(itemId: string): ActionResult {
    return this.state ? canDropOrSell(this.state, itemId) : fail('Kein Spiel geladen.');
  }

  // Behälter
  containerContents(chestId: string): ItemStack[] {
    return this.state ? chestContents(this.state, chestId) : [];
  }

  takeFromContainer(chestId: string, itemId: string, qty: number): ActionResult {
    const s = this.state;
    if (!s) return fail('Kein Spiel geladen.');
    const r = takeFromChest(s, chestId, itemId, qty);
    if (r.ok) {
      this.onItemsGained(itemId, qty, false);
      this.handleQuestEvents(updateQuests(s));
      this.ui.refresh();
    }
    return r;
  }

  takeAllFromContainer(chestId: string): ActionResult {
    const s = this.state;
    if (!s) return fail('Kein Spiel geladen.');
    const before = chestContents(s, chestId).map((x) => x.id);
    const r = takeAllFromChest(s, chestId);
    if (r.ok) {
      const after = new Set(chestContents(s, chestId).map((x) => x.id));
      for (const id of before) if (!after.has(id)) this.onItemsGained(id, 0, false);
      this.handleQuestEvents(updateQuests(s));
      this.ui.refresh();
    }
    return r;
  }

  closeContainer(): void {
    if (this.containerOpen) this.audio.play('chest_close', { volume: 0.6 });
    this.containerOpen = false;
    this.input.clear();
  }

  closeDocument(): void {
    this.input.clear();
    if (this.state) this.handleQuestEvents(updateQuests(this.state));
  }

  // Tagebuch
  quests(): QuestUI[] {
    const s = this.state;
    if (!s) return [];
    const out: QuestUI[] = [];
    for (const q of QUESTS) {
      const qs = s.quests[q.id];
      if (!qs || qs.status === 'notStarted') continue;
      const ending = qs.ending ? q.endings[qs.ending] : undefined;
      out.push({
        id: q.id,
        title: q.title,
        giver: NPC_MAP[q.giver]?.name ?? q.giver,
        summary: q.summary,
        status: qs.status as 'active' | 'completed' | 'failed',
        endingTitle: ending?.title,
        objectives: qs.status === 'active' ? objectiveProgress(s, q.id) : [],
        journal: qs.journal,
      });
    }
    return out;
  }

  people(): PersonUI[] {
    const s = this.state;
    if (!s) return [];
    return NPCS.filter((n) => isFlagSet(s, `met.${n.id}`)).map((n) => ({
      id: n.id,
      name: n.name,
      title: n.title,
      raceName: raceLabel(n.appearance.race, n.appearance.bodyType),
      bio: n.bio,
      relations: n.relations,
    }));
  }

  trackedQuest(): string | null {
    return this.tracked;
  }

  setTrackedQuest(id: string | null): void {
    this.tracked = id && QUEST_MAP[id] ? id : null;
    this.hudTimer = 0;
  }

  /** Weltposition (Außenbereich), an der sich ein Bereich bzw. Knoten befindet */
  private areaAnchor(area: string, nodeId?: string, via: string[] = []): [number, number] | null {
    const region = this.world.region;
    if (area === this.world.exteriorId) return null;
    if (area === OFFSTAGE_AREA && nodeId) {
      const link = region.navLinks?.find((l) => l[0] === nodeId || l[1] === nodeId);
      const other = link ? (link[0] === nodeId ? link[1] : link[0]) : null;
      const node = other ? region.navNodes.find((n) => n.id === other) : null;
      if (node) return node.area === this.world.exteriorId ? node.pos : this.areaAnchor(node.area);
      return null;
    }
    const interiorId = area.replace(/^eichenfurt\./, '');
    if (interiorId === 'crypt') return [128, -141];
    const b = this.buildingForInterior(interiorId);
    if (b) return doorPoint(b, 1);
    // Obergeschosse, Stollen: den Ausgängen folgen, bis einer ins Freie führt (früher galt hier die Mitte des Tals)
    if (via.includes(area)) return null;
    let on: [number, number] | null = null;
    for (const p of region.portals) {
      const to = p.a.area === area ? p.b : p.b.area === area ? p.a : null;
      if (!to) continue;
      if (to.area === this.world.exteriorId) return [to.pos[0], to.pos[1]];
      on ??= this.areaAnchor(to.area, undefined, [...via, area]);
    }
    return on;
  }

  private questTarget(): { x: number; z: number; label: string } | null {
    const s = this.state;
    if (!s || !this.tracked) return null;
    const qs = s.quests[this.tracked];
    if (!qs || qs.status !== 'active') return null;
    const m = resolveQuestMarker(this.tracked, qs.stage, (conds) => evalAll(s, conds));
    if (!m) return null;
    const label = m.label ?? QUEST_MAP[this.tracked].title;
    if (m.pos) return { x: m.pos[0], z: m.pos[1], label };
    if (m.location) {
      const loc = this.world.region.locations.find((l) => l.id === m.location);
      if (loc) return { x: loc.pos[0], z: loc.pos[1], label };
    }
    if (m.npc) {
      const n = this.npcs.get(m.npc);
      if (n && n.present) {
        if (n.area === this.world.exteriorId) return { x: n.x, z: n.z, label };
        const anchor = this.areaAnchor(n.area, n.node);
        if (anchor) return { x: anchor[0], z: anchor[1], label };
      }
    }
    return null;
  }

  mapInfo(): MapInfo {
    const extent = this.world.region.terrain.playExtent * 2 + 10;
    const s = this.state;
    const region = this.world.region;
    const p = this.player;
    const inInterior = this.world.active.kind === 'interior';
    let interior: MapInfo['interior'] = null;
    if (inInterior) {
      const anchor = this.areaAnchor(this.world.activeId);
      interior = { name: this.world.active.name, x: anchor?.[0] ?? 0, z: anchor?.[1] ?? 0 };
    }
    const target = this.questTarget();
    return {
      extent,
      image: this.world.mapImage(extent),
      locations: region.locations
        .filter((l) => l.mapLabel && l.area === EXTERIOR)
        .map((l) => ({ id: l.id, name: l.name, x: l.pos[0], z: l.pos[1], discovered: !!s && isFlagSet(s, locationFlag(l.id)) })),
      buildings: region.buildings.map((b) => ({ id: b.id, name: b.name, x: b.pos[0], z: b.pos[1], w: b.size[0], d: b.size[1], rot: b.rot, enterable: !!b.door.interior, label: MAP_SERVICE_LABEL[b.id] })),
      player: p && !inInterior ? { x: p.position.x, z: p.position.z, yaw: p.yaw } : interior ? { x: interior.x, z: interior.z, yaw: p?.yaw ?? 0 } : null,
      interior,
      questMarkers: target ? [target] : [],
    };
  }

  playSound(id: SfxId): void {
    this.audio.play(id);
  }

  onModalChanged(open: boolean): void {
    this.modalOpen = open;
    this.input.clear();
    if (open) {
      this.interaction.hideMarker();
      this.ui.setPrompt(null);
    }
  }

  // ───────────────────────────── HUD ─────────────────────────────

  private hudData(stats: ReturnType<typeof computeStats>): HudData {
    const s = this.state!;
    const threat = this.creatures?.nearbyThreat() ?? { danger: 0, noticed: false };
    const p = this.player!;
    const area = this.world.active;
    let place = area.name;
    if (area.kind === 'exterior') {
      const loc = this.world.region.locations
        .filter((l) => l.area === area.id && Math.hypot(p.position.x - l.pos[0], p.position.z - l.pos[1]) <= l.radius)
        .sort((a, b) => a.radius - b.radius)[0];
      place = loc ? loc.name : 'Tal von Eichenfurt';
    }
    const compass: HudData['compass'] = [];
    let origin = { x: p.position.x, z: p.position.z };
    if (area.kind === 'interior') {
      const anchor = this.areaAnchor(area.id);
      if (anchor) origin = { x: anchor[0], z: anchor[1] };
    }
    const target = this.questTarget();
    const questYaw = target ? Math.atan2(target.x - origin.x, target.z - origin.z) : NaN;
    if (target) compass.push({ yaw: questYaw, label: target.label, kind: 'quest', dist: Math.hypot(target.x - origin.x, target.z - origin.z) });
    if (area.kind === 'exterior') compass.push(...compassLocations(this.world.region.locations.filter((l) => l.mapLabel && isFlagSet(s, locationFlag(l.id))), origin, questYaw));
    let tracked: HudData['tracked'] = null;
    if (this.tracked && s.quests[this.tracked]?.status === 'active') {
      tracked = {
        title: QUEST_MAP[this.tracked].title,
        objectives: objectiveProgress(s, this.tracked).map((o) => ({
          text: o.text,
          done: o.done,
          progress: o.target !== undefined && o.target > 1 ? `${Math.min(o.current ?? 0, o.target)}/${o.target}` : undefined,
        })),
      };
    }
    return {
      hp: s.player.hp,
      maxHp: stats.maxHp,
      stamina: s.player.stamina,
      maxStamina: stats.maxStamina,
      gold: s.inventory.gold,
      day: s.world.day,
      minute: s.world.minute,
      place,
      cursed: s.player.cursed,
      overloaded: isOverloaded(s),
      exhausted: this.exhausted,
      heading: this.cam.yaw,
      pos: { x: origin.x, z: origin.z, yaw: p.yaw },
      compass,
      tracked,
      isInterior: area.kind === 'interior',
      fps: this.settings.showFps ? Math.round(this.fpsAcc.fps) : undefined,
      fpsCap: this.settings.showFps ? this.graphics.frameCap : undefined,
      level: s.character.hero.level,
      xp: s.character.hero.xp,
      xpPrev: xpBounds(s.character.hero.level).prev,
      xpNext: xpBounds(s.character.hero.level).next,
      levelUpReady: levelUpReady(s),
      className: classNameOf(s),
      protection: protectionOf(s),
      sneaking: this.sneaking,
      noticed: threat.noticed,
      danger: threat.danger,
      abilities: this.abilities?.slots() ?? [],
      heroName: s.character.name,
      effects: this.abilities?.activeEffects() ?? [],
    };
  }

  // ───────────────────────────── Held ─────────────────────────────

  validateHero(hero: NewCharacterHero, race: Appearance['race']): ActionResult {
    return validateHero(hero, race);
  }

  heroPreview(hero: NewCharacterHero, appearance: Appearance, outfitId: string): HeroSheetUI {
    return heroPreview(hero, appearance, outfitId);
  }

  heroSheet(): HeroSheetUI | null {
    return this.state ? heroSheet(this.state) : null;
  }

  completeSetup(hero: NewCharacterHero): ActionResult {
    const s = this.state;
    if (!s) return fail('Kein Spiel geladen.');
    const r = applySetup(s, hero, (items) => {
      for (const it of items) this.onItemsGained(it.id, it.qty, true);
    });
    if (!r.ok) return r;
    this.player?.setEquipment(s.inventory.equipment);
    this.portraitDirty = true;
    this.abilities?.reset();
    this.ui.notify(`Dein Weg ist bestimmt: ${classNameOf(s)}.`, 'success');
    this.autosave(true);
    this.ui.refresh();
    return ok();
  }

  levelUpPreview(): LevelUpUI | null {
    return this.state ? levelUpPreview(this.state) : null;
  }

  levelUp(choice: LevelUpChoice): ActionResult {
    const s = this.state;
    if (!s) return fail('Kein Spiel geladen.');
    if (this.creatures?.nearbyThreat().noticed) return fail('Nicht jetzt – du wirst verfolgt!');
    const before = s.character.hero.level;
    const r = applyLevelUp(s, choice);
    if (!r.ok) return r;
    this.audio.play('quest_complete');
    this.ui.banner(`Stufe ${s.character.hero.level}`, `${classNameOf(s)}, ${maxHpOf(s)} Leben`);
    if (before !== s.character.hero.level) this.levelUpAnnounced = false;
    this.checkLevelUpReady();
    this.autosave(true);
    this.ui.refresh();
    return r;
  }

  useAbility(id: string): ActionResult {
    const s = this.state;
    if (!s || this.mode !== 'playing') return fail('Gerade nicht möglich.');
    if (this.dialog || this.transitioning) return fail('Gerade nicht möglich.');
    if (!this.abilities) return fail('Fähigkeiten sind noch nicht bereit.');
    const r = this.abilities.use(id);
    if (!r.ok) this.audio.play('ui_error', { volume: 0.35 });
    this.ui.refresh();
    return r;
  }

  // ───────────────────────────── Lebendige Welt ─────────────────────────────

  private createAmbient(): void {
    const w = this.world;
    this.ambientLife = new AmbientLife(w.scene, w.region, w.hf, this.settings.quality, { audio: this.audio });
    this.ambientLife.setLanterns(w.settlement.lights.filter((a) => a.nightOnly));
    void this.ambientLife.probeSettlement(this.graphics.renderer, w.settlement.root);
    this.wLook = new WeatherLook(w.sky, w.scene, this.graphics.renderer, natureUniforms);
    this.wet = new WetSurfaces([w.settlement.root, w.nature.root]);
    this.barkLayer = new BarkLayer(document.body);
  }

  /** Wetter, Tierleben und Klang für ein Bild (Spiel und Hauptmenü) */
  private updateAmbientWorld(dt: number, s: GameState, focus: THREE.Vector3, opts: { inside: boolean; underground: boolean; running: boolean }): void {
    const w = this.weather.state;
    if (!opts.inside) {
      this.wLook?.apply(w, this.world.sky.nightFactor, false);
      this.wet?.apply(w.wetness);
      groundWet.value = w.wetness;
    }
    this.ambientLife?.update({
      dt,
      time: this.elapsed,
      day: s.world.day,
      minute: s.world.minute,
      nightFactor: this.world.sky.nightFactor,
      playerPos: focus,
      playerRunning: opts.running,
      camera: this.graphics.camera,
      isInterior: opts.inside,
      weather: w,
    });
    this.audio.setWeather({ rain: w.rain, wind: w.windStrength, gust: w.gust, storm: w.storm, interior: opts.inside, underground: opts.underground });
  }

  /** Bildschirmanker einer Sprechblase (Kopf + 0,55 m), Verdeckung per Kollisionsstrahl */
  private barkAnchor(id: string): { x: number; y: number; dist: number; occluded?: boolean } | null {
    const n = this.npcs.get(id);
    if (!n || !n.present || n.area !== this.world.activeId) return null;
    const head = this.npcs.headPosition(n, this.tmpHead);
    head.y += 0.55;
    const cam = this.graphics.camera;
    const pr = this.tmpProj.copy(head).project(cam);
    if (pr.z > 1 || pr.z < -1) return null;
    const dist = cam.position.distanceTo(head);
    const dir = this.tmpDir.copy(head).sub(cam.position).normalize();
    const hit = this.world.active.collision.raycast([cam.position.x, cam.position.y, cam.position.z], [dir.x, dir.y, dir.z], dist);
    // Canvas-Rechteck höchstens alle 0,5 s lesen (kein Layout-Lesen je Bild und Blase)
    if (!this.canvasRect || this.elapsed - this.canvasRectAt > 0.5) {
      this.canvasRect = this.canvas.getBoundingClientRect();
      this.canvasRectAt = this.elapsed;
    }
    const rect = this.canvasRect;
    return { x: rect.left + (pr.x * 0.5 + 0.5) * rect.width, y: rect.top + (-pr.y * 0.5 + 0.5) * rect.height, dist, occluded: hit < dist - 0.6 };
  }

  // ───────────────────────────── Kreaturen & Fähigkeiten ─────────────────────────────

  private createHeroRuntime(): void {
    const game = this;
    this.fx = new CombatFx(this.world.scene, { groundAt: (x, z) => this.world.active.groundAt(x, z), quality: this.settings.quality });
    const areaLike = (id: string) => {
      const a = this.world.area(id);
      if (!a) return null;
      if (a.kind !== 'exterior') return a;
      const ext = this.world.region.terrain.playExtent;
      const hf = this.world.hf;
      return Object.assign(Object.create(a), { walkable: (x: number, z: number) => Math.abs(x) < ext && Math.abs(z) < ext && (!!hf.deckAt(x, z) || hf.waterDepthAt(x, z) < 0.35) });
    };
    const hidden = () => !this.state || this.mode !== 'playing' || !!this.dialog || this.transitioning || !!this.tradeMerchant || this.ui.isBlockingInput();
    const creatureHost: CreatureHost = {
      getState: () => (this.mode === 'playing' ? this.state : null),
      getSettings: () => ({ difficulty: this.settings.difficulty, quality: this.settings.quality }),
      get scene() {
        return game.world.scene;
      },
      camera: this.graphics.camera,
      area: (id) => areaLike(id),
      player: {
        get position() {
          return game.player?.position ?? new THREE.Vector3();
        },
        get radius() {
          return game.player?.radius ?? 0.35;
        },
      },
      audio: this.audio,
      ui: this.ui,
      screenOf: (p) => this.screenOf(p),
      sneaking: () => this.sneaking,
      running: () => this.playerRunning,
      playerInvisible: () => false,
      playerHidden: hidden,
      inForest: () => {
        const p = this.player;
        return !!p && this.world.active.kind === 'exterior' && !!this.world.hf.inForest(p.position.x, p.position.z) && !this.world.hf.inClearing(p.position.x, p.position.z);
      },
      buffs: () => this.abilities?.buffs() ?? null,
      playerDamaged: (amount, name) => this.creatureHurt(amount, name),
      pushPlayer: (dx, dz) => {
        this.push = { x: dx, z: dz, t: 0.15 };
      },
      groupResolved: (enc, how) => this.onCreatureGroupResolved(enc, how),
      startParley: (enc) => this.startParley(enc),
      fx: this.fx,
    };
    this.creatures = new CreatureSystem(creatureHost);
    const abilityHost: AbilityHost = {
      getState: () => (this.mode === 'playing' ? this.state : null),
      getSettings: () => ({ quality: this.settings.quality }),
      get scene() {
        return game.world.scene;
      },
      camera: this.graphics.camera,
      player: {
        get position() {
          return game.player?.position ?? new THREE.Vector3();
        },
        get yaw() {
          return game.player?.yaw ?? 0;
        },
        get radius() {
          return game.player?.radius ?? 0.35;
        },
        get model() {
          return (game.player?.model ?? null) as AbilityHost['player']['model'];
        },
      },
      area: () => areaLike(this.world.activeId),
      creatures: () => this.creatures,
      audio: this.audio,
      ui: this.ui,
      screenOf: (p) => this.screenOf(p),
      running: () => this.playerRunning,
      blocked: () => (hidden() ? 'Gerade nicht möglich.' : null),
      healPlayer: (n) => {
        const st = this.state;
        if (!st) return 0;
        const before = st.player.hp;
        st.player.hp = Math.min(maxHpOf(st), st.player.hp + n);
        return st.player.hp - before;
      },
      teleportPlayer: (x, z) => {
        const p = this.player;
        if (!p) return;
        p.teleport(x, this.world.active.groundAt(x, z), z, p.yaw);
      },
      refillStamina: () => {
        if (this.state) this.state.player.stamina = computeStats(this.state).maxStamina;
      },
      consumeItem: (id) => {
        const st = this.state;
        if (!st || countItem(st.inventory, id) < 1) return false;
        removeItem(st.inventory, id, 1);
        this.ui.refresh();
        return true;
      },
      trackTarget: () => (this.world.active.kind === 'exterior' ? this.questTarget() : null),
      hiddenSpots: () => this.hiddenSpots().map((h) => ({ x: h.pos[0], z: h.pos[1] })),
      onTrackSight: (active) => {
        if (!active || !this.state) return;
        let any = false;
        for (const h of this.hiddenSpots()) {
          const p = this.player!;
          if (Math.hypot(p.position.x - h.pos[0], p.position.z - h.pos[1]) > 30) continue;
          const xp = markFound(this.state, h.id);
          any = true;
          if (xp?.gained) this.announceXp(xp.gained, 'Versteck gefunden');
        }
        if (any) {
          this.ui.notify('Die Fährtensicht zeigt dir ein Versteck.', 'discover');
          this.world.syncState(this.state);
          this.interactablesArea = '';
        }
      },
      onFire: (origin, dir, range) => this.burnWebs(origin, dir, range),
      fx: this.fx,
    };
    this.abilities = new AbilitySystem(abilityHost);
  }

  /** Noch nicht gefundene Verstecke im aktiven Bereich */
  private hiddenSpots(): { id: string; name: string; pos: [number, number] }[] {
    const s = this.state;
    if (!s) return [];
    const areaId = this.world.activeId;
    const region = this.world.region;
    const out: { id: string; name: string; pos: [number, number] }[] = [];
    for (const c of region.chests) if (c.area === areaId && c.hidden && !s.world.found.includes(c.id)) out.push({ id: c.id, name: c.name, pos: c.pos });
    for (const pk of region.pickups)
      if (pk.area === areaId && pk.hidden && !s.world.found.includes(pk.id) && !s.world.pickupsTaken.includes(pk.id))
        out.push({ id: pk.id, name: ITEM_MAP[pk.item]?.name ?? 'etwas', pos: pk.pos });
    return out;
  }

  /** Feuer (Funkenflug, Drachenodem, Funkenpulver) verbrennt Spinnennetze in Reichweite */
  private burnWebs(origin: { x: number; z: number }, dir: { x: number; z: number }, range: number): void {
    const s = this.state;
    if (!s || isFlagSet(s, 'mine.webs_burned')) return;
    for (const sp of this.world.region.specials) {
      if (sp.id !== 'mine.webs' || sp.area !== this.world.activeId) continue;
      const dx = sp.pos[0] - origin.x;
      const dz = sp.pos[1] - origin.z;
      const d = Math.hypot(dx, dz);
      const dl = Math.hypot(dir.x, dir.z) || 1;
      const cos = d > 0.01 ? (dx * dir.x + dz * dir.z) / (d * dl) : 1;
      if (d > range + 2.5 || cos < 0.4) continue;
      setFlag(s, 'mine.webs_burned');
      if (sp.action) s.world.checks[sp.action.id] = { result: 'success', day: s.world.day };
      this.audio.play('cut');
      this.ui.notify('Die Spinnennetze fangen Feuer und verglühen knisternd.', 'success');
      this.world.syncState(s);
      this.interactablesArea = '';
      this.handleQuestEvents(updateQuests(s));
    }
  }

  /** Berührung durch eine Kreatur */
  private creatureHurt(amount: number, name: string): void {
    const s = this.state;
    if (!s || amount <= 0) return;
    s.player.hp -= amount;
    this.lastHurt = this.elapsed;
    this.graphics.post.pulseHit(Math.min(1, 0.35 + (amount / Math.max(1, maxHpOf(s))) * 2));
    if (this.elapsed - this.lastHurtNotice > 4) {
      this.lastHurtNotice = this.elapsed;
      this.ui.notify(`${name} erwischt dich! Lauf, versteck dich oder verscheuche es.`, 'warning');
    }
    if (s.player.hp <= 0) void this.faint();
  }

  /** Die Kreaturen-Laufzeit meldet eine friedlich gelöste Gruppe (Bau verscheucht/beruhigt, Ritus …) */
  private onCreatureGroupResolved(enc: string, how: ResolveHow): void {
    const s = this.state;
    if (!s) return;
    applyEffects(s, [{ type: 'resolveGroup', encounter: enc, how }, ...groupOutcomeEffects(enc, how)], this.dialogServices(), '');
    const def = groupDef(enc);
    this.ui.banner(def?.name ?? 'Gefahr gebannt', how === 'scare' ? 'Vertrieben' : how === 'calm' ? 'Beruhigt' : how === 'rite' || how === 'ward' ? 'Zur Ruhe gebettet' : 'Gelöst');
    this.world.syncState(s);
    this.handleQuestEvents(updateQuests(s));
    this.ui.refresh();
  }

  /** Unterhandlung mit dem Anführer einer Gruppe (z. B. Krummzahn) */
  private startParley(enc: string): void {
    const s = this.state;
    const def = groupDef(enc);
    if (!s || !def?.parley || this.dialog) return;
    markParley(s, enc);
    this.parley = { encounter: enc, speaker: def.parley.speaker, title: def.parley.title };
    const view = startDialog(s, def.parley.dialog, this.dialogServices());
    if (view.ended) {
      this.parley = null;
      this.creatures?.parleyEnded(enc);
      return;
    }
    this.dialog = view;
    const p = this.player!;
    p.activity = 'talk';
    this.input.clear();
    this.ui.setPrompt(null);
    this.ui.openDialog(this.dialogUI(view));
    this.audio.voice(0.7, Math.min(12, Math.ceil(view.text.length / 14)));
  }

  // ───────────────────────────── Held: Hilfen ─────────────────────────────

  /** Eine Gruppe wurde im Dialog friedlich gelöst (Effekt resolveGroup bereits verbucht) */
  private onGroupResolved(enc: string, how: ResolveHow): void {
    const s = this.state;
    if (!s) return;
    this.creatures?.groupResolved(enc, how);
    this.world.syncState(s);
  }

  /** Eine Gruppe jagt den Spieler sofort */
  private creaturesAlert(enc: string): void {
    this.creatures?.alertGroup(enc);
  }

  /** EP-Vergabe mit Anzeige */
  private announceXp(amount: number, reason: string): void {
    if (!(amount > 0)) return;
    this.ui.notify(`+${amount} EP – ${reason}`, 'success');
    const p = this.player;
    if (p) {
      const sc = this.screenOf(p.position.clone().setY(p.position.y + p.eyeHeight + 0.4));
      if (sc) this.ui.floatText(`+${amount} EP`, 'xp', sc);
    }
    this.checkLevelUpReady();
  }

  private levelUpAnnounced = false;
  private checkLevelUpReady(): void {
    const s = this.state;
    if (!s) return;
    const ready = levelUpReady(s);
    if (ready && !this.levelUpAnnounced) {
      this.levelUpAnnounced = true;
      this.audio.play('discover');
      this.ui.notify('Stufenaufstieg bereit! Drücke L, um aufzusteigen.', 'quest');
    }
    if (!ready) this.levelUpAnnounced = false;
  }

  /** Projiziert einen Weltpunkt auf den Bildschirm (CSS-Pixel), null wenn hinter der Kamera */
  private screenOf(p: THREE.Vector3): { x: number; y: number } | null {
    const v = p.clone().project(this.graphics.camera);
    if (v.z > 1 || v.z < -1) return null;
    const rect = this.canvas.getBoundingClientRect();
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
  }

  // ───────────────────────────── Test-/Debug-Hilfen ─────────────────────────────

  /** Für automatisierte Browsertests (window.__game.debug) */
  readonly debug = {
    state: () => this.state,
    mode: () => this.mode,
    player: () => (this.player ? { x: this.player.position.x, y: this.player.position.y, z: this.player.position.z, yaw: this.player.yaw, area: this.world.activeId } : null),
    teleport: (area: string, x: number, z: number, yaw = 0) => this.placePlayerAtSpawn(area, x, z, yaw),
    /** Grafikkontext verlieren und nach `restoreMs` zurückholen (WEBGL_lose_context) – prüft die Wiederherstellung */
    loseContext: (restoreMs = 1500) => {
      const ext = this.graphics.renderer.getContext().getExtension('WEBGL_lose_context');
      if (!ext) return false;
      ext.loseContext();
      if (restoreMs >= 0) setTimeout(() => ext.restoreContext(), restoreMs);
      return true;
    },
    frameCap: () => ({ cap: this.graphics.frameCap, reason: this.graphics.limiter.reason }),
    setTime: (minute: number) => {
      if (this.state) {
        this.state.world.minute = minute;
        this.npcs.snapAll(this.state);
      }
    },
    selection: () => {
      const c = this.interaction.current;
      return c ? { id: c.target.id, label: c.target.label(), inRange: c.inRange, visible: c.visible, blocked: c.target.blocked?.() ?? null } : null;
    },
    interact: () => this.interact(),
    dialog: () => (this.dialog ? { npc: this.dialog.npcId, node: this.dialog.nodeId, text: this.dialog.text, options: this.dialog.options } : null),
    npc: (id: string) => {
      const n = this.npcs.get(id);
      return n ? { area: n.area, x: n.x, z: n.z, node: n.node, target: n.targetNode, walking: n.walking, activity: n.activity, present: n.present, place: this.npcs.placeOf(n) } : null;
    },
    faceTowards: (x: number, z: number) => {
      if (this.player) this.player.yaw = Math.atan2(x - this.player.position.x, z - this.player.position.z);
    },
    /** Blickrichtung der Verfolgerkamera setzen (Bildvergleiche), Neigung > 0 = von oben */
    look: (yaw: number, pitch = 0.32) => {
      this.cam.yaw = yaw;
      this.cam.pitch = pitch;
    },
    /**
     * Prüfgang: läuft die Spielfigur mit der echten Bewegungs-, Kollisions- und Bodenlogik (60 Hz, ohne Rendern)
     * geradewegs auf (x,z) zu. Liefert die Endlage, die höchste/tiefste Fußhöhe und den ersten begehbaren
     * Übergang, der ausgelöst würde (ohne ihn auszuführen).
     */
    walkTo: (x: number, z: number, maxSteps = 900) => this.debugWalkTo(x, z, maxSteps),
    /** Begehbare Flächen des aktiven Bereichs (für Prüfungen) */
    walkSurfaces: () => this.world.active.walk.boxes().map((b) => ({ ...b })),
    flag: (f: string) => (this.state ? getFlag(this.state, f) : undefined),
    info: () => this.graphics.renderer.info.render,
    /** Leistungstest (aus dem Hauptmenü): Szenen messen, optional Kostenaufteilung; liefert Bericht + Text */
    benchmark: (opts?: BenchOptions & { size?: [number, number] | null }) => this.runBenchmark(opts),
    /** Leistungsmessung: Zusammenfassung seit dem letzten Zurücksetzen */
    perf: (reset = false) => {
      const r = { ...this.perfProbe.summary(this.graphics.renderer), graphics: this.graphics.stats() };
      if (reset) this.perfProbe.reset();
      return r;
    },
    evalAll,
  };
}

/** Übergang über eine Treppe (statt Tür) */
function isStairsPortal(p: PortalDef): boolean {
  return p.stairs === true;
}

/** Liegt (x,z) im Auslöse-Rechteck eines begehbaren Übergangs? */
function insideWalkTrigger(t: WalkTrigger, x: number, z: number): boolean {
  const [lx, lz] = walkLocal({ x: t.pos[0], z: t.pos[1], rot: t.rot }, x, z);
  return Math.abs(lx) <= t.hw && Math.abs(lz) <= t.hd;
}
