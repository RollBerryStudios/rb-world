import { CREATURE_MAP } from '../../data/hero/creatures';
import type { CreatureDef, CreatureKind, CreatureReaction, EncounterDef, MonsterModelKind, ResolveHow } from '../../data/types';
import { homeRadiusOf } from '../../rules/groups';

/**
 * Verhaltensautomat der Kreaturen (docs/SPEC_WELT.md §4) – rein, ohne three.js, deterministisch mit eigenem Zufall.
 *
 * Monster sind Atmosphäre und Gefahr, keine Gegner: Sie ruhen an ihrem Heimatpunkt (Gruppen-Choreografie),
 * werden aufmerksam, jagen, berühren (kostet Leben – verbucht der Host), kehren heim, fliehen, werden friedlich,
 * gebannt oder sinken zusammen. Nichts wird getötet.
 *
 * Zustände je Kreatur:
 *  rest (ruhend) · wary (Fragezeichen: Spieler am Rand des Bemerk-Radius) · alert (aufmerksam: 1 s Zögern, Ausrufezeichen)
 *  · chase (jagen) · touch (Berührung: 1,5 s Pause) · search (Spur verloren) · return (heimkehren) · flee (fliehen)
 *  · calm (friedlich) · eat (Köder) · investigate (Ablenkung) · banished (gebannt) · dodge (weicht aus – Unaufhaltsam)
 *  · rise (Hinterhalt: erhebt sich) · collapsed (zusammengesunken) · leave (Gruppe gelöst: zieht ab) · watch (Unterhandlung)
 *
 * Gruppenlogik: Choreografie am Heimatpunkt, Alarm unter Gruppenmitgliedern (Späher alarmieren benachbarte Goblin-Gruppen),
 * Unterhandlung statt Jagd (`EncounterDef.parley`), Hinterhalt (`ambushFlag` → erhebt sich und jagt sofort),
 * Lösungsbedingungen §4.2/§4.3 (Wirkung am Bau, Anführer erfasst) → Ereignis 'resolved'.
 */

// ───────────────────────────── Typen ─────────────────────────────

export interface SimPoint {
  x: number;
  z: number;
}

export type CreatureMode =
  | 'rest' | 'wary' | 'alert' | 'chase' | 'touch' | 'search' | 'return' | 'flee' | 'calm' | 'eat' | 'investigate'
  | 'banished' | 'dodge' | 'rise' | 'collapsed' | 'leave' | 'watch';

/** Körperhaltung für die Darstellung */
export type CreaturePose = 'stand' | 'lie' | 'cower' | 'down';

/** Zeichen über dem Kopf */
export type CreatureMarker = 'none' | 'alert' | 'question' | 'calm' | 'parley';

/** Wirkungen auf Kreaturen (Fähigkeiten, Gegenstände, Weltereignisse) */
export type CreatureEffectKind = 'scare' | 'calm' | 'ward' | 'smoke' | 'light' | 'distract' | 'sanctuary' | 'fire' | 'bait';

export interface CreatureEffect {
  kind: CreatureEffectKind;
  /** Ursprung (meist die Spielfigur) */
  origin: SimPoint;
  /** Wirkradius in Metern (Kegel: Länge) */
  radius: number;
  /** Dauer der Wirkung in Sekunden */
  duration: number;
  /** Zielpunkt (Ablenkung, Köder); sonst origin */
  point?: SimPoint;
  /** Kegel (Funkenflug/Drachenodem/Funkenpulver): Richtung (XZ) … */
  dir?: SimPoint;
  /** … und Öffnungswinkel in Radiant (Standard 1,0) */
  angle?: number;
  /** Betroffene Arten (fehlt = alle) */
  affects?: CreatureKind[];
  /** Ablenkendes Echo: der Klang wandert vom Spieler weg, Kreaturen folgen */
  follow?: boolean;
  /** Anführer/Boss ausnehmen (Kampfschrei) */
  exceptBoss?: boolean;
  /** Als welche Lösung zählt die Wirkung am Bau (fehlt → aus kind: scare/fire → scare, calm/bait → calm, ward → ward) */
  resolves?: ResolveHow;
}

export interface EffectOutcome {
  /** Anzahl erfasster Kreaturen */
  affected: number;
  /** Gruppe am Bau gelöst (der Host verbucht über rules/groups.ts resolveGroup) */
  resolved?: { encounter: string; how: ResolveHow };
  /** verbrannte Netze */
  burnedWebs: number;
}

/** Spielfigur aus Sicht der Kreaturen (vom Host je Bild geliefert) */
export interface SimPlayer {
  x: number;
  z: number;
  radius: number;
  /** false: Spieler nicht im Spiel (Dialog, Ohnmacht, Menü) → niemand bemerkt oder berührt */
  present: boolean;
  running: boolean;
  /** unsichtbar (Tarnmantel ohne Rennen, Host) */
  invisible: boolean;
  /** Schutzsegen: Kreaturen prallen ab */
  sanctuary: boolean;
  /** Unaufhaltsam: Kreaturen weichen aus */
  unstoppable: boolean;
  /** Licht-Zauber: lichtscheue Kreaturen (reactsTo 'light') meiden diesen Abstand (0 = aus) */
  lightAvoid: number;
  /** Fackel: feuerscheue Kreaturen (reactsTo 'fire') meiden diesen Abstand (0 = aus) */
  fireAvoid: number;
  /** Feuerfest (Tiefling): Netze verbrennen bei Berührung */
  burnsWebs: boolean;
}

/** Umgebung (Kollision, Sicht, Wege, Bemerk-Radius) – im Spiel aus dem Bereich, in Tests als Attrappe */
export interface SimEnv {
  /** Bemerk-Radius einer Kreatur für die Spielfigur (Schleichen, Nacht, Licht, Schwierigkeit … – rules/groups.ts noticeRadiusFor) */
  noticeRadius(c: CreatureDef, groupRadius: number | undefined): number;
  /** Freie Sicht (Kollisions-Raycast) von der Kreatur zur Spielfigur */
  lineOfSight(ax: number, az: number, bx: number, bz: number): boolean;
  /** Bewegung mit Kollisionsgleiten */
  slide(fromX: number, fromZ: number, toX: number, toZ: number, radius: number): SimPoint;
  /** Wegsuche – Wegpunkte ohne Start, letzter = Ziel; null = kein Weg */
  findPath?(fromX: number, fromZ: number, toX: number, toZ: number, radius: number): SimPoint[] | null;
  /** Wege statt gerader Linie (Dungeon/Innenraum) */
  preferPaths: boolean;
  /** Begehbar (Wasser, Abgrund, Fels)? */
  walkable(x: number, z: number, radius: number): boolean;
  random(): number;
}

export interface SimCreature {
  /** `${Gruppe}/${Mitglied}` */
  readonly uid: string;
  readonly memberId: string;
  readonly group: SimGroup;
  readonly def: CreatureDef;
  readonly name: string;
  readonly radius: number;
  x: number;
  z: number;
  yaw: number;
  homeX: number;
  homeZ: number;
  homeYaw: number;
  mode: CreatureMode;
  /** Zeit im aktuellen Zustand */
  t: number;
  /** Dauer des Zustands (Flucht, Ruhe, Ablenkung …) */
  dur: number;
  /** tatsächliche Geschwindigkeit (m/s) für die Animation */
  speed: number;
  running: boolean;
  pose: CreaturePose;
  marker: CreatureMarker;
  /** Blickziel: Spieler, Punkt oder keins */
  look: 'player' | 'point' | null;
  lookX: number;
  lookZ: number;
  /** Kampfhaltung (jagt/aufmerksam) */
  tense: boolean;
  /** Spieler zuletzt gesehen */
  lastX: number;
  lastZ: number;
  /** Sekunden ohne Sicht beim Jagen */
  lostT: number;
  /** ignoriert den Spieler noch so lange (nach Heimkehr, Rauch) */
  ignoreT: number;
  /** wird entfernt (abgezogen/zerfallen) */
  removed: boolean;
  /** Absinken/Verschwinden 0..1 (Darstellung) */
  sink: number;
  /** letzte Sinneswerte */
  senseD: number;
  senseR: number;
  sees: boolean;
  // intern
  goalX: number;
  goalZ: number;
  hasGoal: boolean;
  path: SimPoint[] | null;
  pathGoalX: number;
  pathGoalZ: number;
  pathAge: number;
  forcePathT: number;
  stuckT: number;
  senseT: number;
  restT: number;
  restState: 'idle' | 'stroll' | 'lie' | 'back';
  fleeX: number;
  fleeZ: number;
  anchorX: number;
  anchorZ: number;
  effectId: number;
  webT: number;
  waryT: number;
  alertDelay: number;
  circleT: number;
  circleDir: number;
}

export interface SimGroup {
  readonly id: string;
  readonly def: EncounterDef;
  readonly cx: number;
  readonly cz: number;
  readonly homeRadius: number;
  readonly leashRadius: number;
  members: SimCreature[];
  /** alertEncounter / Hinterhalt: jagt ohne Bemerken */
  hostile: boolean;
  /** Unterhandlung beim Betreten (noch nicht geführt) */
  parleyPending: boolean;
  /** Unterhandlungs-Dialog läuft */
  parleyActive: boolean;
  /** gelöst (laufende Abgangsanimation) */
  resolved: ResolveHow | null;
  /** ohne Lösung verabschiedet (z. B. Morgengrauen: Nachtwölfe trotten davon) */
  dismissed: boolean;
  /** schon einmal Alarm geschlagen (für Rufe) */
  alarmed: boolean;
}

export type SimEvent =
  | { type: 'notice'; uid: string; group: string }
  | { type: 'wary'; uid: string }
  | { type: 'alarm'; uid: string; group: string }
  | { type: 'touch'; uid: string; creature: string; name: string; pushX: number; pushZ: number; slow: number; poison: boolean }
  | { type: 'bounce'; uid: string }
  | { type: 'lost'; uid: string }
  | { type: 'home'; uid: string }
  | { type: 'flee'; uid: string; cause: CreatureEffectKind }
  | { type: 'calm'; uid: string }
  | { type: 'eat'; uid: string }
  | { type: 'banish'; uid: string }
  | { type: 'investigate'; uid: string }
  | { type: 'dodge'; uid: string }
  | { type: 'rise'; uid: string }
  | { type: 'collapse'; uid: string }
  | { type: 'leave'; uid: string }
  | { type: 'gone'; uid: string; vanish: boolean }
  | { type: 'parley'; group: string }
  | { type: 'resolved'; group: string; how: ResolveHow }
  | { type: 'webShot'; uid: string; x: number; z: number }
  | { type: 'webAdded'; id: string; x: number; z: number; r: number }
  | { type: 'webBurned'; id: string; x: number; z: number };

export interface SimWeb {
  id: string;
  x: number;
  z: number;
  r: number;
  age: number;
  life: number;
}

// ───────────────────────────── Konstanten ─────────────────────────────

/** Kollisionsradius je Modell (falls der Host keinen liefert) */
export const CREATURE_RADIUS: Record<MonsterModelKind, number> = {
  wolf: 0.42, dire_wolf: 0.55, worg: 0.5, rat: 0.22, spider_small: 0.4, spider: 0.7,
  goblin: 0.32, goblin_archer: 0.32, goblin_boss: 0.42, skeleton: 0.33, skeleton_archer: 0.33, skeleton_captain: 0.38,
};

export const SIM = {
  /** Bemerken: Spieler im Radius × 1 mit Sicht → aufmerksam; bis × waryFactor → Fragezeichen */
  waryFactor: 1.35,
  /** so nah bemerken Kreaturen auch ohne Sichtlinie (Geruch, Geräusch) */
  closeSense: 2.2,
  /** Zögern vor der Jagd (s) */
  alertDelay: 1.0,
  /** Berührung (Abstand Mitte–Mitte, m) */
  touchDist: 1.1,
  /** Pause nach einer Berührung (s) */
  touchPause: 1.5,
  /** Zurückstoßen des Spielers (m) */
  push: 2.0,
  /** Schutzsegen: Abprallabstand (m) */
  sanctuaryDist: 1.7,
  /** Unaufhaltsam: Kreaturen weichen in diesem Abstand aus (m) */
  dodgeDist: 4.0,
  /** ohne Sicht so lange weiterjagen (s), dann suchen */
  loseSight: 4.0,
  /** Suche an der letzten bekannten Stelle (s) */
  searchTime: 3.0,
  /** nach Heimkehr/Rauch: Spieler so lange ignorieren (s) */
  ignoreAfterReturn: 3.0,
  /** Wieder-Bemerken nach Heimkehr nur, wenn der Spieler näher als leash × dieser Faktor am Bau ist */
  releashFactor: 0.85,
  /** Sinne prüfen (s) */
  senseInterval: 0.2,
  /** Netze: Verlangsamung im Netz / nach Spinnenbiss */
  webSlow: 0.45,
  biteSlow: 0.6,
  webRadius: 1.0,
  webLife: 90,
  /** Riesenspinne schießt Netze (s Abstand, m Reichweite) */
  webShotEvery: 9,
  webShotMin: 3,
  webShotMax: 9,
  /** Thron (Krummzahn) entfernt sich höchstens so weit vom Thron */
  throneLeash: 6,
  /** Abziehen: spätestens nach so vielen Sekunden verschwunden */
  leaveMax: 14,
  /** zusammengesunken: so lange liegen, dann zerfallen */
  collapseRest: 6,
} as const;

const REACTION: Partial<Record<CreatureEffectKind, CreatureReaction[]>> = {
  scare: ['scare'],
  fire: ['fire', 'scare'],
  calm: ['calm'],
  bait: ['bait'],
  ward: ['ward'],
  light: ['light'],
};

const DEFAULT_HOW: Partial<Record<CreatureEffectKind, ResolveHow>> = {
  scare: 'scare',
  fire: 'scare',
  calm: 'calm',
  bait: 'calm',
  ward: 'ward',
};

// ───────────────────────────── Hilfen ─────────────────────────────

const TAU = Math.PI * 2;
const dist = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);
const yawTo = (fx: number, fz: number, tx: number, tz: number) => Math.atan2(tx - fx, tz - fz);
function wrap(a: number): number {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
}
function turn(cur: number, target: number, rate: number, dt: number): number {
  const d = wrap(target - cur);
  const k = 1 - Math.exp(-rate * dt);
  return wrap(cur + d * k);
}
const has = (c: SimCreature, trait: CreatureDef['traits'][number]) => c.def.traits.includes(trait);

/** Kann der Zustand von Wirkungen erfasst werden? */
const AFFECTABLE = (m: CreatureMode) => m !== 'leave' && m !== 'collapsed' && m !== 'rise';
/** jagt / ist auf den Spieler fixiert */
export const HUNTING_MODES: readonly CreatureMode[] = ['alert', 'chase', 'touch', 'search'];

// ───────────────────────────── Simulation ─────────────────────────────

export class CreatureSim {
  readonly groups: SimGroup[] = [];
  readonly webs: SimWeb[] = [];
  /** Ereignisse seit dem letzten `drain()` */
  private events: SimEvent[] = [];
  private webSeq = 0;
  private effectSeq = 0;
  /** Ablenkendes Echo: wandernde Klangpunkte */
  private echoes: { id: number; x: number; z: number; vx: number; vz: number; t: number; dur: number }[] = [];
  /** Verlangsamung durch Biss */
  private slowT = 0;
  private player: SimPlayer = {
    x: 0, z: 0, radius: 0.35, present: false, running: false, invisible: false, sanctuary: false, unstoppable: false,
    lightAvoid: 0, fireAvoid: 0, burnsWebs: false,
  };
  private inWeb = false;

  constructor(readonly env: SimEnv) {}

  // ───────────── Gruppen ─────────────

  get creatures(): SimCreature[] {
    const out: SimCreature[] = [];
    for (const g of this.groups) for (const c of g.members) if (!c.removed) out.push(c);
    return out;
  }

  group(id: string): SimGroup | undefined {
    return this.groups.find((g) => g.id === id);
  }

  creature(uid: string): SimCreature | undefined {
    for (const g of this.groups) for (const c of g.members) if (c.uid === uid) return c;
    return undefined;
  }

  /**
   * Gruppe in die Welt setzen. ambush: erhebt sich und jagt sofort (Hinterhalt); parleyDone: Unterhandlung schon geführt.
   * emerge: erhebt sich aus dem Boden, ohne zu jagen (Untote bei Einbruch der Nacht);
   * arrive: kommt aus der Ferne zum Heimatpunkt (Wölfe bei Nacht) – `from` = Punkt, von dem sie sich fernhalten (Spielfigur).
   * radiusOf: Kollisionsradius je Modell (Host: Modellmaße).
   */
  addGroup(
    def: EncounterDef,
    opts: { ambush?: boolean; emerge?: boolean; arrive?: SimPoint | null; parleyDone?: boolean; radiusOf?: (model: MonsterModelKind) => number } = {},
  ): SimGroup {
    this.removeGroup(def.id);
    const g: SimGroup = {
      id: def.id,
      def,
      cx: def.center[0],
      cz: def.center[1],
      homeRadius: homeRadiusOf(def),
      leashRadius: def.leashRadius,
      members: [],
      hostile: false,
      parleyPending: !!def.parley && !opts.parleyDone,
      parleyActive: false,
      resolved: null,
      dismissed: false,
      alarmed: false,
    };
    for (const m of def.monsters) {
      const cd = CREATURE_MAP[m.monster];
      if (!cd) continue;
      const yaw = m.yaw ?? yawTo(m.pos[0], m.pos[1], g.cx, g.cz);
      const c: SimCreature = {
        uid: `${def.id}/${m.id}`,
        memberId: m.id,
        group: g,
        def: cd,
        name: m.name ?? cd.name,
        radius: opts.radiusOf?.(cd.model) ?? CREATURE_RADIUS[cd.model] ?? 0.4,
        x: m.pos[0], z: m.pos[1], yaw,
        homeX: m.pos[0], homeZ: m.pos[1], homeYaw: yaw,
        mode: 'rest', t: 0, dur: 0, speed: 0, running: false, pose: 'stand', marker: 'none',
        look: null, lookX: 0, lookZ: 0, tense: false,
        lastX: 0, lastZ: 0, lostT: 0, ignoreT: 0, removed: false, sink: 0,
        senseD: Infinity, senseR: 0, sees: false,
        goalX: m.pos[0], goalZ: m.pos[1], hasGoal: false, path: null, pathGoalX: 0, pathGoalZ: 0, pathAge: 0, forcePathT: 0, stuckT: 0,
        senseT: this.env.random() * SIM.senseInterval,
        restT: 2 + this.env.random() * 6, restState: 'idle',
        fleeX: 0, fleeZ: 0, anchorX: m.pos[0], anchorZ: m.pos[1], effectId: 0, webT: 2, waryT: 0, alertDelay: 0, circleT: 0, circleDir: 1,
      };
      // ruhende Wölfe liegen anfangs teils
      if (has(c, 'howls') && !has(c, 'pack_leader') && this.env.random() < 0.6) {
        c.restState = 'lie';
        c.pose = 'lie';
        c.restT = 6 + this.env.random() * 14;
      }
      g.members.push(c);
    }
    this.groups.push(g);
    // Netze rund um die Riesenspinne (Hindernis bis Feuer)
    for (const c of g.members) {
      if (!has(c, 'spins_webs')) continue;
      let placed = 0;
      for (let k = 0; k < 10 && placed < 2; k++) {
        const a = this.env.random() * TAU;
        const d = 2.6 + this.env.random() * 1.8;
        const x = c.homeX + Math.sin(a) * d, z = c.homeZ + Math.cos(a) * d;
        if (!this.env.walkable(x, z, SIM.webRadius * 0.6)) continue;
        if (this.webs.some((w) => dist(w.x, w.z, x, z) < 2)) continue;
        this.addWeb(x, z, SIM.webRadius, Infinity);
        placed++;
      }
    }
    if (opts.ambush || opts.emerge) {
      g.hostile = !!opts.ambush;
      for (const c of g.members) {
        c.pose = 'down';
        this.setMode(c, 'rise', 1.3 + this.env.random() * 0.6);
      }
    } else if (opts.arrive) {
      // aus der Ferne heimkehren (weg von der Spielfigur gesetzt)
      const from = opts.arrive;
      for (const c of g.members) {
        let dx = c.homeX - from.x, dz = c.homeZ - from.z;
        const l = Math.hypot(dx, dz) || 1;
        dx /= l;
        dz /= l;
        for (const k of [22, 16, 11, 7]) {
          const x = c.homeX + dx * k + (this.env.random() - 0.5) * 3, z = c.homeZ + dz * k + (this.env.random() - 0.5) * 3;
          if (!this.env.walkable(x, z, c.radius)) continue;
          c.x = x;
          c.z = z;
          c.yaw = yawTo(x, z, c.homeX, c.homeZ);
          break;
        }
        c.restState = 'idle';
        c.pose = 'stand';
        this.setMode(c, 'return', 0);
      }
    }
    return g;
  }

  /** Gruppe sofort entfernen (Bereichswechsel) */
  removeGroup(id: string): void {
    const i = this.groups.findIndex((g) => g.id === id);
    if (i >= 0) this.groups.splice(i, 1);
  }

  clear(): void {
    this.groups.length = 0;
    this.webs.length = 0;
    this.echoes.length = 0;
    this.events.length = 0;
    this.slowT = 0;
  }

  /** Gruppe jagt sofort (Dialog-Effekt alertEncounter, gescheiterte Unterhandlung, Glockenfalle) */
  alertGroup(id: string): boolean {
    const g = this.group(id);
    if (!g || g.resolved || g.dismissed) return false;
    g.hostile = true;
    g.parleyActive = false;
    for (const c of g.members) {
      if (c.removed || !AFFECTABLE(c.mode)) continue;
      c.ignoreT = 0;
      if (c.mode === 'flee' || c.mode === 'banished') continue;
      this.setMode(c, 'alert', 0.3 + this.env.random() * 0.4);
      this.emit({ type: 'notice', uid: c.uid, group: g.id });
    }
    return true;
  }

  /** Unterhandlung beendet (Dialog geschlossen, ohne Lösung/Alarm): Gruppe wartet wieder, startet nicht erneut von selbst */
  parleyEnded(id: string): void {
    const g = this.group(id);
    if (!g) return;
    g.parleyActive = false;
    g.parleyPending = false;
  }

  /**
   * Gruppe gelöst (vom Host nach resolveGroup oder von applyEffect): Abgang je nach Art –
   * scare/ward/parley → ziehen ab, calm → bleiben friedlich, rite → sinken zusammen.
   */
  resolveGroup(id: string, how: ResolveHow): boolean {
    const g = this.group(id);
    if (!g || g.resolved) return false;
    g.resolved = how;
    g.dismissed = false;
    g.hostile = false;
    g.parleyActive = false;
    g.parleyPending = false;
    for (const c of g.members) {
      if (c.removed) continue;
      c.marker = 'none';
      switch (how) {
        case 'calm':
          // fressende Tiere fressen erst zu Ende (danach dauerhaft friedlich)
          if (c.mode === 'eat') {
            c.marker = 'calm';
            break;
          }
          this.setMode(c, 'calm', Infinity);
          c.anchorX = c.x;
          c.anchorZ = c.z;
          c.marker = 'calm';
          this.emit({ type: 'calm', uid: c.uid });
          break;
        case 'rite':
          this.setMode(c, 'collapsed', SIM.collapseRest + this.env.random() * 1.5);
          c.pose = 'down';
          this.emit({ type: 'collapse', uid: c.uid });
          break;
        default: {
          const from = this.player.present ? this.player : { x: g.cx, z: g.cz };
          this.pickFleePoint(c, from.x, from.z, 26);
          this.setMode(c, 'leave', SIM.leaveMax);
          c.pose = how === 'parley' ? 'stand' : 'cower';
          this.emit({ type: 'leave', uid: c.uid });
        }
      }
    }
    return true;
  }

  /** Gruppe zieht ohne Lösung ab (Bedingung `when` nicht mehr erfüllt, z. B. Morgengrauen) */
  dismissGroup(id: string): boolean {
    const g = this.group(id);
    if (!g || g.resolved || g.dismissed) return false;
    g.dismissed = true;
    g.hostile = false;
    g.parleyActive = false;
    for (const c of g.members) {
      if (c.removed) continue;
      c.marker = 'none';
      this.pickFleePoint(c, this.player.present ? this.player.x : g.cx, this.player.present ? this.player.z : g.cz, 24);
      this.setMode(c, 'leave', SIM.leaveMax);
      this.emit({ type: 'leave', uid: c.uid });
    }
    return true;
  }

  /** Spieler ohnmächtig: alle kehren sofort heim, nichts jagt mehr */
  reset(): void {
    this.slowT = 0;
    this.echoes.length = 0;
    for (const g of this.groups) {
      g.hostile = false;
      g.parleyActive = false;
      for (const c of g.members) {
        if (c.removed || c.mode === 'collapsed' || c.mode === 'leave') continue;
        if (g.resolved === 'calm') continue;
        c.x = c.homeX;
        c.z = c.homeZ;
        c.yaw = c.homeYaw;
        c.path = null;
        c.marker = 'none';
        c.ignoreT = SIM.ignoreAfterReturn;
        this.setMode(c, 'rest', 0);
      }
    }
  }

  // ───────────── Netze ─────────────

  addWeb(x: number, z: number, r: number = SIM.webRadius, life: number = SIM.webLife): string {
    const id = `web${++this.webSeq}`;
    this.webs.push({ id, x, z, r, age: 0, life });
    this.emit({ type: 'webAdded', id, x, z, r });
    return id;
  }

  /** Netze im Kreis bzw. Kegel verbrennen → Anzahl */
  burnWebs(x: number, z: number, radius: number, dir?: SimPoint, angle = 1.0): number {
    let n = 0;
    for (let i = this.webs.length - 1; i >= 0; i--) {
      const w = this.webs[i];
      if (!inArea(w.x, w.z, x, z, radius + w.r * 0.5, dir, angle)) continue;
      this.webs.splice(i, 1);
      this.emit({ type: 'webBurned', id: w.id, x: w.x, z: w.z });
      n++;
    }
    return n;
  }

  /** Tempo-Faktor der Spielfigur (Netz, Spinnenbiss) – der Host multipliziert seine Geschwindigkeit damit */
  playerSpeedFactor(): number {
    let f = 1;
    if (this.inWeb) f = Math.min(f, SIM.webSlow);
    if (this.slowT > 0) f = Math.min(f, SIM.biteSlow);
    return f;
  }

  /** Steckt die Spielfigur gerade in einem Netz? */
  get playerInWeb(): boolean {
    return this.inWeb;
  }

  // ───────────── Bedrohung ─────────────

  /** Gefahr 0..1 (nächste jagende Kreatur) und ob die Spielfigur bemerkt wurde */
  threat(): { danger: number; noticed: boolean } {
    let danger = 0;
    let noticed = false;
    const p = this.player;
    for (const g of this.groups) {
      for (const c of g.members) {
        if (c.removed || !HUNTING_MODES.includes(c.mode)) continue;
        noticed = true;
        const d = dist(c.x, c.z, p.x, p.z);
        const reach = Math.max(8, c.senseR || c.def.noticeRadius);
        let k = 1 - Math.max(0, d - SIM.touchDist) / reach;
        if (c.mode === 'search') k *= 0.5;
        if (c.mode === 'alert') k *= 0.8;
        danger = Math.max(danger, Math.min(1, Math.max(0, k)));
      }
    }
    return { danger, noticed };
  }

  /** Jagt eine Kreatur in diesem Umkreis um die Spielfigur (oder ist aufmerksam)? */
  hostileNear(radius: number): boolean {
    const p = this.player;
    for (const g of this.groups) {
      for (const c of g.members) {
        if (c.removed || !HUNTING_MODES.includes(c.mode)) continue;
        if (dist(c.x, c.z, p.x, p.z) <= radius) return true;
      }
    }
    return false;
  }

  /** Hindernisse für die Spielfigur (Kreise) */
  obstacles(): { x: number; z: number; r: number }[] {
    const out: { x: number; z: number; r: number }[] = [];
    for (const c of this.creatures) if (c.mode !== 'collapsed' && c.mode !== 'leave' && c.mode !== 'rise') out.push({ x: c.x, z: c.z, r: c.radius * 0.8 });
    return out;
  }

  /** Ansprechpartner einer wartenden Unterhandlung in Reichweite (Interaktion „Mit Krummzahn sprechen“) */
  parleyTarget(maxDist = 4.5): { encounter: string; uid: string; name: string; x: number; z: number } | null {
    const p = this.player;
    for (const g of this.groups) {
      const pd = g.def.parley;
      if (!pd || g.resolved || g.hostile || g.parleyActive) continue;
      const c = g.members.find((m) => m.memberId === pd.monster && !m.removed);
      if (!c || c.mode === 'leave') continue;
      if (dist(c.x, c.z, p.x, p.z) <= maxDist) return { encounter: g.id, uid: c.uid, name: pd.speaker, x: c.x, z: c.z };
    }
    return null;
  }

  /** Unterhandlung wurde vom Host gestartet (Dialog offen) */
  parleyStarted(id: string): void {
    const g = this.group(id);
    if (!g) return;
    g.parleyActive = true;
    g.parleyPending = false;
    for (const c of g.members) {
      if (c.removed || c.mode === 'leave') continue;
      if (c.mode !== 'rest') this.setMode(c, 'rest', 0);
      c.marker = 'none';
    }
  }

  /** Ablenkendes Echo: aktuelle Klangpunkte (für Effekte) */
  echoPoints(): readonly { readonly x: number; readonly z: number; readonly t: number; readonly dur: number }[] {
    return this.echoes;
  }

  drain(): SimEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  private emit(e: SimEvent): void {
    this.events.push(e);
  }

  // ───────────── Wirkungen ─────────────

  applyEffect(e: CreatureEffect): EffectOutcome {
    const id = ++this.effectSeq;
    const at = e.point ?? e.origin;
    const out: EffectOutcome = { affected: 0, burnedWebs: 0 };
    if (e.kind === 'fire') out.burnedWebs = this.burnWebs(e.origin.x, e.origin.z, e.radius, e.dir, e.angle ?? 1.0);
    if (e.kind === 'distract' && e.follow) {
      const dx = at.x - e.origin.x, dz = at.z - e.origin.z;
      const l = Math.hypot(dx, dz) || 1;
      this.echoes.push({ id, x: at.x, z: at.z, vx: (dx / l) * 0.9, vz: (dz / l) * 0.9, t: 0, dur: e.duration });
    }
    const affectedBy = new Map<SimGroup, SimCreature[]>();
    for (const g of this.groups) {
      if (g.resolved || g.dismissed) continue;
      for (const c of g.members) {
        if (c.removed || !AFFECTABLE(c.mode)) continue;
        if (!this.reacts(c, e)) continue;
        const cx = e.kind === 'distract' || e.kind === 'bait' ? at.x : e.origin.x;
        const cz = e.kind === 'distract' || e.kind === 'bait' ? at.z : e.origin.z;
        if (!inArea(c.x, c.z, cx, cz, e.radius, e.kind === 'fire' ? e.dir : undefined, e.angle ?? 1.0)) continue;
        if (!this.affect(c, e, id)) continue;
        out.affected++;
        const list = affectedBy.get(g) ?? [];
        list.push(c);
        affectedBy.set(g, list);
      }
    }
    // Lösung am Bau (SPEC_WELT §4.3)
    const how = e.resolves ?? DEFAULT_HOW[e.kind];
    if (how) {
      for (const [g, list] of affectedBy) {
        if (g.resolved || !g.def.resolvedBy?.includes(how)) continue;
        const ref = e.kind === 'bait' ? at : e.origin;
        if (dist(ref.x, ref.z, g.cx, g.cz) > g.homeRadius + 1) continue;
        const leader = g.members.find((m) => !m.removed && has(m, 'pack_leader'));
        if (leader ? !list.includes(leader) : list.length === 0) continue;
        this.resolveGroup(g.id, how);
        this.emit({ type: 'resolved', group: g.id, how });
        if (!out.resolved) out.resolved = { encounter: g.id, how };
      }
    }
    return out;
  }

  private reacts(c: SimCreature, e: CreatureEffect): boolean {
    if (e.affects && !e.affects.includes(c.def.kind)) return false;
    if (e.exceptBoss && c.def.boss) return false;
    switch (e.kind) {
      case 'smoke':
      case 'sanctuary':
        return true;
      case 'distract':
        return !has(c, 'throne') && !c.group.parleyActive;
      default: {
        const r = REACTION[e.kind];
        return !!r && r.some((x) => c.def.reactsTo.includes(x));
      }
    }
  }

  /** Wirkung auf eine Kreatur anwenden → erfasst? */
  private affect(c: SimCreature, e: CreatureEffect, id: number): boolean {
    const p = this.player;
    switch (e.kind) {
      case 'scare':
      case 'fire':
      case 'light': {
        const d = Math.min(e.duration, c.def.scareDuration ?? Infinity);
        this.startFlee(c, e.origin.x, e.origin.z, d, 'flee');
        this.emit({ type: 'flee', uid: c.uid, cause: e.kind });
        return true;
      }
      case 'ward': {
        const d = Math.min(e.duration, c.def.wardDuration ?? Infinity);
        this.startFlee(c, e.origin.x, e.origin.z, d, 'banished');
        this.emit({ type: 'banish', uid: c.uid });
        return true;
      }
      case 'calm': {
        if (c.mode === 'calm' && c.dur === Infinity) return true;
        this.setMode(c, 'calm', e.duration);
        c.anchorX = c.x;
        c.anchorZ = c.z;
        c.marker = 'calm';
        this.emit({ type: 'calm', uid: c.uid });
        return true;
      }
      case 'bait': {
        const pt = e.point ?? e.origin;
        const a = this.env.random() * TAU;
        c.anchorX = pt.x + Math.sin(a) * (c.radius + 0.35);
        c.anchorZ = pt.z + Math.cos(a) * (c.radius + 0.35);
        c.lookX = pt.x;
        c.lookZ = pt.z;
        this.setMode(c, 'eat', e.duration);
        c.marker = 'calm';
        this.emit({ type: 'eat', uid: c.uid });
        return true;
      }
      case 'smoke': {
        c.ignoreT = Math.max(c.ignoreT, 4);
        if (c.def.reactsTo.includes('smoke')) {
          this.startFlee(c, e.origin.x, e.origin.z, Math.min(e.duration || 6, 8), 'flee');
          this.emit({ type: 'flee', uid: c.uid, cause: 'smoke' });
          return true;
        }
        if (HUNTING_MODES.includes(c.mode) || c.mode === 'wary' || c.mode === 'dodge') {
          c.marker = 'question';
          this.goHome(c);
          this.emit({ type: 'lost', uid: c.uid });
          return true;
        }
        return false;
      }
      case 'distract': {
        if (c.mode === 'chase' || c.mode === 'touch' || c.mode === 'flee' || c.mode === 'banished' || c.mode === 'calm' || c.mode === 'eat') return false;
        if (c.group.hostile) return false;
        const pt = e.point ?? e.origin;
        const a = this.env.random() * TAU;
        c.anchorX = pt.x + Math.sin(a) * (0.8 + c.radius);
        c.anchorZ = pt.z + Math.cos(a) * (0.8 + c.radius);
        c.lookX = pt.x;
        c.lookZ = pt.z;
        c.effectId = e.follow ? id : 0;
        this.setMode(c, 'investigate', e.duration);
        c.marker = 'question';
        this.emit({ type: 'investigate', uid: c.uid });
        return true;
      }
      case 'sanctuary': {
        const d = dist(c.x, c.z, p.x, p.z);
        if (d > e.radius) return false;
        this.bounce(c);
        return true;
      }
    }
  }

  // ───────────── Bild ─────────────

  update(dt: number, player: SimPlayer): void {
    dt = Math.min(Math.max(dt, 0), 0.1);
    this.player = player;
    if (this.slowT > 0) this.slowT = Math.max(0, this.slowT - dt);
    this.updateWebs(dt);
    for (let i = this.echoes.length - 1; i >= 0; i--) {
      const e = this.echoes[i];
      e.t += dt;
      const nx = e.x + e.vx * dt, nz = e.z + e.vz * dt;
      if (this.env.walkable(nx, nz, 0.3)) {
        e.x = nx;
        e.z = nz;
      }
      if (e.t >= e.dur) this.echoes.splice(i, 1);
    }
    for (const g of this.groups) {
      for (const c of g.members) {
        if (c.removed) continue;
        this.think(c, dt);
      }
      this.updateGroup(g);
    }
    this.separate();
    for (let i = this.groups.length - 1; i >= 0; i--) {
      const g = this.groups[i];
      if (g.members.every((c) => c.removed)) this.groups.splice(i, 1);
    }
  }

  private updateWebs(dt: number): void {
    const p = this.player;
    this.inWeb = false;
    for (let i = this.webs.length - 1; i >= 0; i--) {
      const w = this.webs[i];
      w.age += dt;
      if (w.age >= w.life) {
        this.webs.splice(i, 1);
        this.emit({ type: 'webBurned', id: w.id, x: w.x, z: w.z });
        continue;
      }
      if (!p.present || dist(w.x, w.z, p.x, p.z) > w.r + p.radius * 0.5) continue;
      if (p.burnsWebs) {
        this.webs.splice(i, 1);
        this.emit({ type: 'webBurned', id: w.id, x: w.x, z: w.z });
      } else this.inWeb = true;
    }
  }

  private updateGroup(g: SimGroup): void {
    // Feindselig (alertEncounter/Hinterhalt) endet, wenn niemand mehr jagt
    if (g.hostile && !g.members.some((c) => !c.removed && (HUNTING_MODES.includes(c.mode) || c.mode === 'rise'))) {
      g.hostile = false;
    }
  }

  /** Sinne: Abstand, Bemerk-Radius, Sicht */
  private sense(c: SimCreature, dt: number): void {
    c.senseT -= dt;
    if (c.senseT > 0) return;
    c.senseT = SIM.senseInterval;
    const p = this.player;
    c.senseD = dist(c.x, c.z, p.x, p.z);
    c.senseR = this.env.noticeRadius(c.def, c.group.def.noticeRadius);
    if (!p.present || p.invisible || c.senseR <= 0) {
      c.sees = false;
      return;
    }
    if (c.senseD > Math.max(c.senseR * SIM.waryFactor, SIM.closeSense) && !HUNTING_MODES.includes(c.mode)) {
      c.sees = false;
      return;
    }
    c.sees = c.senseD <= SIM.closeSense || this.env.lineOfSight(c.x, c.z, p.x, p.z);
  }

  private setMode(c: SimCreature, mode: CreatureMode, dur: number): void {
    c.mode = mode;
    c.t = 0;
    c.dur = dur;
    c.path = null;
    c.hasGoal = false;
    c.stuckT = 0;
    if (mode !== 'rest' && mode !== 'calm') c.restState = 'idle';
    if (mode !== 'rise' && mode !== 'collapsed' && !(mode === 'calm' && c.pose === 'lie')) c.pose = mode === 'flee' || mode === 'banished' ? 'cower' : 'stand';
    c.tense = mode === 'alert' || mode === 'chase' || mode === 'touch';
    if (mode === 'alert') c.circleT = 0;
  }

  /** Spieler in Reichweite und im Leinenradius → bemerken */
  private canNotice(c: SimCreature): 'notice' | 'wary' | null {
    const p = this.player;
    if (!p.present || p.invisible || c.ignoreT > 0 || !c.sees) return null;
    const g = c.group;
    if (dist(p.x, p.z, g.cx, g.cz) > g.leashRadius * SIM.releashFactor) return null;
    // Thron: der Anführer verlässt seinen Platz nur für Eindringlinge in seiner Nähe
    if (has(c, 'throne') && dist(p.x, p.z, c.homeX, c.homeZ) > SIM.throneLeash) return c.senseD <= c.senseR ? 'wary' : null;
    if (c.senseD <= c.senseR) return 'notice';
    if (c.senseD <= c.senseR * SIM.waryFactor) return 'wary';
    return null;
  }

  /** Bemerkt: Zögern, Ausrufezeichen, Gruppe alarmieren */
  private notice(c: SimCreature): void {
    const g = c.group;
    if (g.def.parley && !g.hostile) {
      // Unterhandlung statt Jagd
      if (g.parleyPending && !g.parleyActive) {
        g.parleyPending = false;
        g.parleyActive = true;
        this.emit({ type: 'parley', group: g.id });
      }
      if (c.mode !== 'watch') this.setMode(c, 'watch', 0);
      return;
    }
    this.setMode(c, 'alert', SIM.alertDelay);
    c.marker = 'alert';
    c.lastX = this.player.x;
    c.lastZ = this.player.z;
    this.emit({ type: 'notice', uid: c.uid, group: g.id });
    // ganze Gruppe alarmieren (gestaffelt)
    for (const o of g.members) {
      if (o === c || o.removed || !AFFECTABLE(o.mode)) continue;
      if (o.mode === 'flee' || o.mode === 'banished' || o.mode === 'calm' || o.mode === 'eat' || HUNTING_MODES.includes(o.mode)) continue;
      this.setMode(o, 'alert', SIM.alertDelay * 0.6 + 0.25 + this.env.random() * 0.5);
      o.marker = 'alert';
      o.lastX = this.player.x;
      o.lastZ = this.player.z;
      this.emit({ type: 'notice', uid: o.uid, group: g.id });
    }
    if (!g.alarmed && (has(c, 'alarm_call') || has(c, 'shouts'))) this.emit({ type: 'alarm', uid: c.uid, group: g.id });
    g.alarmed = true;
    // Späher: Alarmruf weckt benachbarte Gruppen derselben Art (Goblins)
    if (has(c, 'alarm_call')) {
      for (const o of this.groups) {
        if (o === g || o.resolved || o.def.parley) continue;
        if (dist(o.cx, o.cz, g.cx, g.cz) > 30) continue;
        if (!o.members.some((m) => m.def.kind === c.def.kind)) continue;
        for (const m of o.members) {
          if (m.removed || m.mode !== 'rest') continue;
          this.setMode(m, 'alert', SIM.alertDelay + this.env.random() * 0.8);
          m.marker = 'alert';
          m.lastX = this.player.x;
          m.lastZ = this.player.z;
          this.emit({ type: 'notice', uid: m.uid, group: o.id });
        }
      }
    }
  }

  private goHome(c: SimCreature): void {
    this.setMode(c, 'return', 0);
    c.ignoreT = Math.max(c.ignoreT, SIM.ignoreAfterReturn);
  }

  private startFlee(c: SimCreature, fromX: number, fromZ: number, duration: number, mode: 'flee' | 'banished'): void {
    this.pickFleePoint(c, fromX, fromZ, has(c, 'flees_fast') ? 18 : 14);
    this.setMode(c, mode, duration);
    c.marker = 'none';
    c.ignoreT = 0;
  }

  private pickFleePoint(c: SimCreature, fromX: number, fromZ: number, d: number): void {
    let dx = c.x - fromX, dz = c.z - fromZ;
    let l = Math.hypot(dx, dz);
    if (l < 1e-3) {
      const a = this.env.random() * TAU;
      dx = Math.sin(a);
      dz = Math.cos(a);
      l = 1;
    }
    dx /= l;
    dz /= l;
    for (const a of [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4]) {
      const ca = Math.cos(a), sa = Math.sin(a);
      const rx = dx * ca + dz * sa, rz = -dx * sa + dz * ca;
      for (const k of [1, 0.65, 0.4]) {
        const x = c.x + rx * d * k, z = c.z + rz * d * k;
        if (this.env.walkable(x, z, c.radius)) {
          c.fleeX = x;
          c.fleeZ = z;
          return;
        }
      }
    }
    // kein freier Fluchtpunkt: zum Heimatpunkt, falls der weiter weg liegt
    if (dist(c.homeX, c.homeZ, fromX, fromZ) > dist(c.x, c.z, fromX, fromZ)) {
      c.fleeX = c.homeX;
      c.fleeZ = c.homeZ;
    } else {
      c.fleeX = c.x;
      c.fleeZ = c.z;
    }
  }

  /** Schutzsegen: Kreatur prallt ab */
  private bounce(c: SimCreature): void {
    const p = this.player;
    let dx = c.x - p.x, dz = c.z - p.z;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    const to = this.env.slide(c.x, c.z, c.x + dx * 1.6, c.z + dz * 1.6, c.radius);
    if (this.env.walkable(to.x, to.z, c.radius)) {
      c.x = to.x;
      c.z = to.z;
    }
    this.setMode(c, 'touch', SIM.touchPause);
    c.lastX = p.x;
    c.lastZ = p.z;
    this.emit({ type: 'bounce', uid: c.uid });
  }

  /** Spieler innerhalb der Leine (Thron: nahe am Thron, sonst um den Bau) – extra = Zugabe in m */
  private withinLeash(c: SimCreature, extra: number): boolean {
    const p = this.player;
    if (has(c, 'throne')) return dist(p.x, p.z, c.homeX, c.homeZ) <= SIM.throneLeash + extra;
    return dist(p.x, p.z, c.group.cx, c.group.cz) <= c.group.leashRadius + extra;
  }

  /** Abstand, den diese Kreatur gerade zur Spielfigur hält (Licht/Fackel), 0 = keiner */
  private shyRadius(c: SimCreature): number {
    const p = this.player;
    let r = 0;
    if (p.lightAvoid > 0 && c.def.reactsTo.includes('light')) r = Math.max(r, p.lightAvoid);
    if (p.fireAvoid > 0 && c.def.reactsTo.includes('fire')) r = Math.max(r, p.fireAvoid);
    return r;
  }

  private think(c: SimCreature, dt: number): void {
    const p = this.player;
    const g = c.group;
    c.t += dt;
    if (c.ignoreT > 0) c.ignoreT = Math.max(0, c.ignoreT - dt);
    if (c.webT > 0) c.webT -= dt;
    this.sense(c, dt);
    const lookPlayer = () => {
      c.look = 'player';
      c.lookX = p.x;
      c.lookZ = p.z;
    };
    c.look = null;
    switch (c.mode) {
      // ── ruhend ──
      case 'rest': {
        if (c.marker !== 'calm') c.marker = 'none';
        if (g.hostile && p.present && c.ignoreT <= 0 && this.withinLeash(c, 2)) {
          this.setMode(c, 'alert', 0.3 + this.env.random() * 0.4);
          c.marker = 'alert';
          this.emit({ type: 'notice', uid: c.uid, group: g.id });
          break;
        }
        if (g.parleyActive) {
          this.stand(c, dt);
          if (p.present) lookPlayer();
          break;
        }
        const n = this.canNotice(c);
        if (n === 'notice') {
          this.notice(c);
          break;
        }
        if (n === 'wary' || (g.def.parley && c.sees && c.senseD <= c.senseR)) {
          this.setMode(c, g.def.parley ? 'watch' : 'wary', 0);
          if (!g.def.parley) {
            c.marker = 'question';
            this.emit({ type: 'wary', uid: c.uid });
          }
          break;
        }
        const shy = this.shyRadius(c);
        if (shy > 0 && p.present && c.senseD < shy) {
          this.keepAway(c, shy, dt, c.def.walkSpeed * 1.6);
          lookPlayer();
          break;
        }
        this.restBehavior(c, dt);
        break;
      }
      // ── Fragezeichen: Spieler am Rand ──
      case 'wary': {
        lookPlayer();
        this.faceTowards(c, p.x, p.z, dt, 4);
        this.stand(c, dt);
        const n = this.canNotice(c);
        if (n === 'notice' || g.hostile) {
          this.notice(c);
          break;
        }
        if (n === 'wary') c.waryT = 0;
        else c.waryT += dt;
        if (c.waryT > 1.6) {
          c.waryT = 0;
          c.marker = 'none';
          this.setMode(c, 'rest', 0);
        }
        break;
      }
      // ── Unterhandlung: beobachtet, jagt nicht ──
      case 'watch': {
        this.stand(c, dt);
        if (g.hostile && this.withinLeash(c, 2)) {
          this.notice(c);
          break;
        }
        if (p.present && c.sees && c.senseD <= c.senseR * SIM.waryFactor) {
          lookPlayer();
          this.faceTowards(c, p.x, p.z, dt, 2.5);
          c.marker = g.parleyActive ? 'none' : 'parley';
          c.waryT = 0;
        } else {
          c.waryT += dt;
          c.marker = 'none';
          if (c.waryT > 2) {
            c.waryT = 0;
            this.setMode(c, 'rest', 0);
          }
        }
        if (g.parleyPending && !g.parleyActive && this.canNotice(c) === 'notice') this.notice(c);
        break;
      }
      // ── aufmerksam: 1 s Zögern ──
      case 'alert': {
        lookPlayer();
        this.faceTowards(c, p.x, p.z, dt, 6);
        this.stand(c, dt);
        if (c.sees) {
          c.lastX = p.x;
          c.lastZ = p.z;
        }
        if (c.t < c.dur) break;
        if (!p.present) {
          this.goHome(c);
          break;
        }
        if (p.invisible) {
          this.setMode(c, 'search', SIM.searchTime);
          c.marker = 'question';
          this.emit({ type: 'lost', uid: c.uid });
          break;
        }
        this.setMode(c, 'chase', 0);
        c.marker = 'alert';
        c.lostT = 0;
        break;
      }
      // ── jagen ──
      case 'chase': {
        if (c.t > 1.2 && c.marker === 'alert') c.marker = 'none';
        if (!p.present) {
          this.goHome(c);
          break;
        }
        if (p.invisible) {
          this.setMode(c, 'search', SIM.searchTime);
          c.marker = 'question';
          this.emit({ type: 'lost', uid: c.uid });
          break;
        }
        if (!this.withinLeash(c, 0)) {
          c.marker = 'question';
          this.goHome(c);
          this.emit({ type: 'lost', uid: c.uid });
          break;
        }
        if (c.sees || g.hostile) {
          c.lastX = p.x;
          c.lastZ = p.z;
          c.lostT = 0;
        } else {
          c.lostT += dt;
          if (c.lostT > SIM.loseSight && c.senseD > 3) {
            this.setMode(c, 'search', SIM.searchTime);
            c.marker = 'question';
            this.emit({ type: 'lost', uid: c.uid });
            break;
          }
        }
        lookPlayer();
        const d = dist(c.x, c.z, p.x, p.z);
        // Unaufhaltsam: ausweichen
        if (p.unstoppable && d < SIM.dodgeDist) {
          const side = this.env.random() < 0.5 ? 1 : -1;
          const dx = c.x - p.x, dz = c.z - p.z;
          const l = Math.hypot(dx, dz) || 1;
          c.fleeX = c.x + (dx / l) * 2 + (-dz / l) * 3 * side;
          c.fleeZ = c.z + (dz / l) * 2 + (dx / l) * 3 * side;
          this.setMode(c, 'dodge', 2.2);
          this.emit({ type: 'dodge', uid: c.uid });
          break;
        }
        // Licht/Fackel: Abstand halten, nicht berühren
        const shy = this.shyRadius(c);
        if (shy > 0 && d < shy + 1.5) {
          this.keepAway(c, shy, dt, c.def.chaseSpeed * 0.7);
          break;
        }
        // Riesenspinne: Netz schießen
        if (has(c, 'spins_webs') && c.webT <= 0 && c.sees && d >= SIM.webShotMin && d <= SIM.webShotMax) {
          c.webT = SIM.webShotEvery;
          this.emit({ type: 'webShot', uid: c.uid, x: p.x, z: p.z });
        }
        const touchD = Math.max(SIM.touchDist, c.radius + p.radius + 0.15);
        if (p.sanctuary && d < Math.max(SIM.sanctuaryDist, touchD + 0.3)) {
          this.bounce(c);
          break;
        }
        // Wölfe umkreisen ihre Beute kurz, bevor sie zuschnappen
        if (has(c, 'circles') && c.circleT === 0 && d < 3.6 && d > touchD) {
          c.circleT = 1.2 + this.env.random() * 1.0;
          c.circleDir = this.env.random() < 0.5 ? 1 : -1;
        }
        if (c.circleT > 0) {
          c.circleT = Math.max(-1, c.circleT - dt);
          if (c.circleT > 0) {
            const a = yawTo(p.x, p.z, c.x, c.z) + c.circleDir * 1.1;
            this.step(c, p.x + Math.sin(a) * 2.6, p.z + Math.cos(a) * 2.6, c.def.chaseSpeed * 0.7, dt);
            c.running = true;
            break;
          }
        }
        if (d < touchD) {
          this.touch(c);
          break;
        }
        this.moveTo(c, c.lastX, c.lastZ, c.def.chaseSpeed, dt, touchD * 0.8, 0.5);
        c.running = true;
        break;
      }
      // ── Berührung: kurze Pause ──
      case 'touch': {
        lookPlayer();
        this.faceTowards(c, p.x, p.z, dt, 5);
        const d = dist(c.x, c.z, p.x, p.z);
        if (d < 1.6 && c.t < 0.8) {
          // etwas zurückweichen
          const dx = c.x - p.x, dz = c.z - p.z;
          const l = Math.hypot(dx, dz) || 1;
          this.step(c, c.x + (dx / l) * 0.8, c.z + (dz / l) * 0.8, c.def.walkSpeed, dt);
        } else this.stand(c, dt);
        if (c.t >= c.dur) {
          if (p.present && !p.invisible && (c.sees || g.hostile)) this.setMode(c, 'chase', 0);
          else this.goHome(c);
        }
        break;
      }
      // ── Spur verloren: an der letzten Stelle suchen ──
      case 'search': {
        c.marker = 'question';
        const n = this.canNotice(c);
        if (n === 'notice' && c.t > 0.6) {
          this.setMode(c, 'alert', 0.35);
          c.marker = 'alert';
          this.emit({ type: 'notice', uid: c.uid, group: g.id });
          break;
        }
        const arrived = this.moveTo(c, c.lastX, c.lastZ, c.def.walkSpeed * 1.6, dt, 0.6);
        if (arrived) {
          // umsehen
          c.yaw = wrap(c.yaw + Math.sin(c.t * 2.2) * dt * 1.6);
        }
        if ((arrived && c.t > c.dur) || c.t > c.dur + 6) {
          this.goHome(c);
        }
        break;
      }
      // ── heimkehren ──
      case 'return': {
        if (c.t > 1.5 && c.marker === 'question') c.marker = 'none';
        if (c.ignoreT <= 0) {
          const n = this.canNotice(c);
          if (n === 'notice') {
            this.notice(c);
            break;
          }
        }
        const arrived = this.moveTo(c, c.homeX, c.homeZ, c.def.walkSpeed * 1.5, dt, 0.35);
        if (arrived) {
          c.marker = 'none';
          this.setMode(c, 'rest', 0);
          c.restT = 3 + this.env.random() * 5;
          this.emit({ type: 'home', uid: c.uid });
        }
        break;
      }
      // ── fliehen / gebannt ──
      case 'flee':
      case 'banished': {
        const banished = c.mode === 'banished';
        const sp = banished ? c.def.walkSpeed * 2.2 : c.def.chaseSpeed * (has(c, 'flees_fast') ? 1.15 : 0.95);
        const arrived = this.moveTo(c, c.fleeX, c.fleeZ, sp, dt, 0.5);
        if (arrived) {
          this.stand(c, dt);
          if (p.present) {
            lookPlayer();
            if (dist(c.x, c.z, p.x, p.z) < 5 && c.t < c.dur - 1) this.pickFleePoint(c, p.x, p.z, 10);
          }
        } else c.running = !banished;
        if (c.t >= c.dur) {
          c.pose = 'stand';
          this.goHome(c);
          c.ignoreT = Math.max(c.ignoreT, 2.5);
        }
        break;
      }
      // ── weicht aus (Unaufhaltsam) ──
      case 'dodge': {
        this.moveTo(c, c.fleeX, c.fleeZ, c.def.chaseSpeed * 0.8, dt, 0.4);
        if (c.t >= c.dur) {
          if (p.present && !p.invisible && (c.sees || g.hostile)) this.setMode(c, 'chase', 0);
          else this.goHome(c);
        }
        break;
      }
      // ── friedlich ──
      case 'calm': {
        if (c.t > 3 && c.marker === 'calm' && c.dur !== Infinity) c.marker = 'none';
        if (c.t > 4 && c.marker === 'calm') c.marker = 'none';
        this.calmBehavior(c, dt);
        if (p.present && c.senseD < 4 && c.pose !== 'lie') {
          c.look = 'player';
          c.lookX = p.x;
          c.lookZ = p.z;
        }
        if (c.t >= c.dur) {
          c.ignoreT = 2;
          if (dist(c.x, c.z, c.homeX, c.homeZ) < 1) this.setMode(c, 'rest', 0);
          else this.goHome(c);
        }
        break;
      }
      // ── frisst den Köder ──
      case 'eat': {
        const arrived = this.moveTo(c, c.anchorX, c.anchorZ, c.def.walkSpeed * 1.8, dt, 0.25);
        c.look = 'point';
        if (arrived) {
          this.faceTowards(c, c.lookX, c.lookZ, dt, 4);
          this.stand(c, dt);
          if (c.t > 3 && c.marker === 'calm') c.marker = 'none';
        }
        if (c.t >= c.dur) {
          this.setMode(c, 'calm', g.resolved === 'calm' ? Infinity : 10);
          c.anchorX = c.x;
          c.anchorZ = c.z;
        }
        break;
      }
      // ── Ablenkung: nachsehen ──
      case 'investigate': {
        if (c.effectId) {
          const e = this.echoes.find((x) => x.id === c.effectId);
          if (e) {
            c.lookX = e.x;
            c.lookZ = e.z;
            c.anchorX = e.x;
            c.anchorZ = e.z;
          }
        }
        const n = this.canNotice(c);
        if (n === 'notice' && c.senseD < c.senseR * 0.6) {
          this.notice(c);
          break;
        }
        const arrived = this.moveTo(c, c.anchorX, c.anchorZ, c.def.walkSpeed * 1.5, dt, 0.5);
        c.look = 'point';
        if (arrived) {
          this.stand(c, dt);
          c.yaw = wrap(c.yaw + Math.sin(c.t * 1.7) * dt * 1.4);
        }
        if (c.t >= c.dur) {
          c.marker = 'none';
          this.goHome(c);
          c.ignoreT = 1.5;
        }
        break;
      }
      // ── Hinterhalt: erhebt sich ──
      case 'rise': {
        this.stand(c, dt);
        if (c.t > 0.15 && c.pose === 'down') {
          c.pose = 'stand';
          this.emit({ type: 'rise', uid: c.uid });
        }
        if (c.t >= c.dur) {
          if (g.hostile) {
            this.setMode(c, 'alert', 0.25);
            c.marker = 'alert';
            this.emit({ type: 'notice', uid: c.uid, group: g.id });
          } else {
            this.setMode(c, 'rest', 0);
            c.marker = 'none';
            c.restT = 2 + this.env.random() * 4;
          }
        }
        break;
      }
      // ── zusammengesunken (Ritus): liegt, zerfällt dann ──
      case 'collapsed': {
        this.stand(c, dt);
        c.pose = 'down';
        c.marker = 'none';
        if (c.t >= c.dur) {
          c.sink = Math.min(1, c.sink + dt / 3);
          if (c.sink >= 1) {
            c.removed = true;
            this.emit({ type: 'gone', uid: c.uid, vanish: false });
          }
        }
        break;
      }
      // ── zieht ab ──
      case 'leave': {
        const parley = g.resolved === 'parley' || g.dismissed;
        const arrived = this.moveTo(c, c.fleeX, c.fleeZ, parley ? c.def.walkSpeed * 1.4 : c.def.chaseSpeed * 0.85, dt, 0.8);
        c.running = !parley && !arrived;
        if (arrived) this.stand(c, dt);
        const out = c.t > 3.5 && (!p.present || c.senseD > 22 || !this.env.lineOfSight(c.x, c.z, p.x, p.z));
        if (out || c.t >= c.dur || (arrived && c.t > 6)) {
          c.removed = true;
          this.emit({ type: 'gone', uid: c.uid, vanish: !out });
        }
        break;
      }
    }
  }

  /** Berührung: Schaden (Host), Zurückstoßen, Pause */
  private touch(c: SimCreature): void {
    const p = this.player;
    let dx = p.x - c.x, dz = p.z - c.z;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    const slow = c.def.touchEffect?.slow ?? 0;
    if (slow > 0) this.slowT = Math.max(this.slowT, slow);
    this.setMode(c, 'touch', SIM.touchPause);
    c.circleT = 0;
    c.lastX = p.x;
    c.lastZ = p.z;
    this.emit({ type: 'touch', uid: c.uid, creature: c.def.id, name: c.name, pushX: dx * SIM.push, pushZ: dz * SIM.push, slow, poison: !!c.def.touchEffect?.poison });
  }

  // ───────────── Ruhe-Choreografie ─────────────

  private restBehavior(c: SimCreature, dt: number): void {
    const g = c.group;
    c.restT -= dt;
    const R = this.env.random;
    // zur Heimat zurück, falls abgedriftet
    if (c.restState === 'idle' && dist(c.x, c.z, c.homeX, c.homeZ) > 6) c.restState = 'back';
    switch (c.restState) {
      case 'lie':
        c.pose = 'lie';
        this.stand(c, dt);
        if (c.restT <= 0) {
          c.pose = 'stand';
          c.restState = 'idle';
          c.restT = 3 + R() * 4;
        }
        return;
      case 'back': {
        if (this.moveTo(c, c.homeX, c.homeZ, c.def.walkSpeed, dt, 0.3)) {
          c.restState = 'idle';
          c.restT = 2 + R() * 4;
        }
        return;
      }
      case 'stroll': {
        if (this.moveTo(c, c.anchorX, c.anchorZ, c.def.walkSpeed * (has(c, 'flees_fast') ? 1.6 : 0.8), dt, 0.3) || c.t > 25) {
          c.restState = 'idle';
          c.restT = has(c, 'flees_fast') ? 0.8 + R() * 2 : 3 + R() * 6;
          c.t = 0;
        }
        return;
      }
      case 'idle':
        break;
    }
    this.stand(c, dt);
    // Blickrichtung je Rolle
    let face = c.homeYaw;
    if (has(c, 'shouts')) face = yawTo(c.x, c.z, g.cx, g.cz); // Goblins schauen ans Feuer
    else if (has(c, 'alarm_call')) face = wrap(yawTo(g.cx, g.cz, c.x, c.z) + Math.sin(c.t * 0.25) * 0.7); // Späher schaut hinaus
    else if (has(c, 'pack_leader') || has(c, 'companion')) face = wrap(c.homeYaw + Math.sin(c.t * 0.18) * 0.9);
    else if (has(c, 'lurks_walls')) face = wrap(c.homeYaw + Math.sin(c.t * 0.9) * 0.15);
    this.faceTowards(c, Math.sin(face) + c.x, Math.cos(face) + c.z, dt, 1.5);
    if (c.restT > 0) return;
    // nächste Ruhehandlung
    if (has(c, 'throne') || has(c, 'shambles') || has(c, 'rests_at_rite')) {
      // starr; Skelette drehen sich selten ein wenig
      c.restT = 12 + R() * 18;
      if (has(c, 'shambles')) c.homeYaw = wrap(c.homeYaw + (R() - 0.5) * 0.8);
      c.t = 0;
      return;
    }
    let reach = 3.5;
    if (has(c, 'patrols')) reach = 5;
    else if (has(c, 'flees_fast')) reach = 2.5;
    else if (has(c, 'lurks_walls')) reach = 1.2;
    else if (has(c, 'shouts')) reach = 1.6;
    else if (has(c, 'alarm_call')) reach = 1.2;
    if (has(c, 'howls') && !has(c, 'pack_leader') && R() < 0.45) {
      c.restState = 'lie';
      c.pose = 'lie';
      c.restT = 10 + R() * 18;
      return;
    }
    if (has(c, 'pack_leader') && R() < 0.25) {
      c.restState = 'lie';
      c.pose = 'lie';
      c.restT = 8 + R() * 10;
      return;
    }
    for (let k = 0; k < 6; k++) {
      const a = R() * TAU;
      const d = reach * (0.4 + R() * 0.6);
      let x = c.homeX + Math.sin(a) * d, z = c.homeZ + Math.cos(a) * d;
      if (has(c, 'shouts')) {
        // um das Feuer herum
        const ring = Math.max(1.6, dist(c.homeX, c.homeZ, g.cx, g.cz));
        const ang = yawTo(g.cx, g.cz, c.homeX, c.homeZ) + (R() - 0.5) * 0.9;
        x = g.cx + Math.sin(ang) * ring;
        z = g.cz + Math.cos(ang) * ring;
      }
      if (!this.env.walkable(x, z, c.radius)) continue;
      c.anchorX = x;
      c.anchorZ = z;
      c.restState = 'stroll';
      c.t = 0;
      return;
    }
    c.restT = 4 + R() * 4;
  }

  private calmBehavior(c: SimCreature, dt: number): void {
    const R = this.env.random;
    c.restT -= dt;
    if (c.restState === 'lie') {
      c.pose = 'lie';
      this.stand(c, dt);
      if (c.restT <= 0) {
        c.restState = 'idle';
        c.pose = 'stand';
        c.restT = 3 + R() * 4;
      }
      return;
    }
    if (c.restState === 'stroll') {
      if (this.moveTo(c, c.goalX, c.goalZ, c.def.walkSpeed * 0.7, dt, 0.3) || c.restT < -12) {
        c.restState = 'idle';
        c.restT = 3 + R() * 5;
      }
      return;
    }
    this.stand(c, dt);
    if (c.restT > 0) return;
    if ((has(c, 'howls') || has(c, 'companion')) && R() < 0.55) {
      c.restState = 'lie';
      c.pose = 'lie';
      c.restT = 12 + R() * 20;
      return;
    }
    for (let k = 0; k < 4; k++) {
      const a = R() * TAU;
      const d = 0.8 + R() * 2;
      const x = c.anchorX + Math.sin(a) * d, z = c.anchorZ + Math.cos(a) * d;
      if (!this.env.walkable(x, z, c.radius)) continue;
      c.goalX = x;
      c.goalZ = z;
      c.restState = 'stroll';
      c.restT = 0;
      return;
    }
    c.restT = 3;
  }

  // ───────────── Bewegung ─────────────

  private stand(c: SimCreature, dt: number): void {
    c.speed = Math.max(0, c.speed - dt * 8);
    if (c.speed < 0.05) c.speed = 0;
    c.running = false;
  }

  private faceTowards(c: SimCreature, x: number, z: number, dt: number, rate: number): void {
    if (dist(c.x, c.z, x, z) < 1e-3) return;
    c.yaw = turn(c.yaw, yawTo(c.x, c.z, x, z), rate, dt);
  }

  /** Abstand zur Spielfigur halten (Licht/Fackel) */
  private keepAway(c: SimCreature, r: number, dt: number, speed: number): void {
    const p = this.player;
    const d = dist(c.x, c.z, p.x, p.z);
    if (d < r + 0.3) {
      const dx = c.x - p.x, dz = c.z - p.z;
      const l = Math.hypot(dx, dz) || 1;
      this.step(c, p.x + (dx / l) * (r + 0.8), p.z + (dz / l) * (r + 0.8), speed, dt);
      c.yaw = turn(c.yaw, yawTo(c.x, c.z, p.x, p.z), 6, dt);
    } else {
      this.stand(c, dt);
      this.faceTowards(c, p.x, p.z, dt, 4);
    }
    c.look = 'player';
    c.lookX = p.x;
    c.lookZ = p.z;
  }

  /**
   * Zum Ziel bewegen (Weg im Dungeon/Innenraum, sonst gerade Linie mit Kollisionsgleiten; festgefahren → Wegsuche).
   * Rückgabe: angekommen (Abstand ≤ arrive).
   */
  private moveTo(c: SimCreature, gx: number, gz: number, speed: number, dt: number, arrive: number, repath = 2): boolean {
    const d = dist(c.x, c.z, gx, gz);
    if (d <= arrive) {
      this.stand(c, dt);
      return true;
    }
    c.pathAge += dt;
    if (c.forcePathT > 0) c.forcePathT -= dt;
    const usePath = !!this.env.findPath && (this.env.preferPaths || c.forcePathT > 0);
    let tx = gx, tz = gz;
    if (usePath) {
      if (!c.path || c.pathAge > repath || dist(c.pathGoalX, c.pathGoalZ, gx, gz) > 1.0) {
        c.path = this.env.findPath!(c.x, c.z, gx, gz, c.radius) ?? [{ x: gx, z: gz }];
        c.pathGoalX = gx;
        c.pathGoalZ = gz;
        c.pathAge = 0;
      }
      while (c.path.length > 1 && dist(c.x, c.z, c.path[0].x, c.path[0].z) < 0.35) c.path.shift();
      if (c.path.length) {
        tx = c.path[0].x;
        tz = c.path[0].z;
      }
      // Ziel nicht erreichbar (Weg endet vor dem Ziel): dort stehen bleiben
      const last = c.path[c.path.length - 1];
      if (c.path.length === 1 && dist(c.x, c.z, last.x, last.z) < 0.3 && d > arrive) {
        this.stand(c, dt);
        this.faceTowards(c, gx, gz, dt, 4);
        return false;
      }
    }
    this.step(c, tx, tz, speed, dt);
    return dist(c.x, c.z, gx, gz) <= arrive;
  }

  /** Ein Bewegungsschritt Richtung (tx, tz) */
  private step(c: SimCreature, tx: number, tz: number, speed: number, dt: number): void {
    const d = dist(c.x, c.z, tx, tz);
    if (d < 1e-4) {
      this.stand(c, dt);
      return;
    }
    // weich beschleunigen
    const v = Math.min(speed, c.speed + Math.max(speed, 2) * dt * 3);
    const len = Math.min(d, v * dt);
    const nx = c.x + ((tx - c.x) / d) * len;
    const nz = c.z + ((tz - c.z) / d) * len;
    const dirYaw = yawTo(c.x, c.z, tx, tz);
    const res = this.env.slide(c.x, c.z, nx, nz, c.radius);
    let moved = 0;
    if (this.env.walkable(res.x, res.z, c.radius)) {
      moved = dist(c.x, c.z, res.x, res.z);
      c.x = res.x;
      c.z = res.z;
    }
    c.speed = dt > 0 ? Math.min(speed, moved / dt) : 0;
    c.running = c.speed > c.def.walkSpeed * 1.6;
    c.yaw = turn(c.yaw, dirYaw, 8, dt);
    // festgefahren → Wegsuche
    if (len > 1e-3 && moved < len * 0.25) {
      c.stuckT += dt;
      if (c.stuckT > 0.6 && this.env.findPath && c.forcePathT <= 0) {
        c.forcePathT = 3;
        c.path = null;
        c.stuckT = 0;
      }
    } else c.stuckT = Math.max(0, c.stuckT - dt);
  }

  /** Kreaturen schieben sich auseinander */
  private separate(): void {
    const list = this.creatures.filter((c) => c.mode !== 'collapsed' && c.mode !== 'rise');
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        const min = (a.radius + b.radius) * 0.9;
        const dx = b.x - a.x, dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d >= min || d < 1e-5) continue;
        const k = (min - d) / d / 2;
        const ax = a.x - dx * k, az = a.z - dz * k, bx = b.x + dx * k, bz = b.z + dz * k;
        if (this.env.walkable(ax, az, a.radius)) {
          const r = this.env.slide(a.x, a.z, ax, az, a.radius);
          a.x = r.x;
          a.z = r.z;
        }
        if (this.env.walkable(bx, bz, b.radius)) {
          const r = this.env.slide(b.x, b.z, bx, bz, b.radius);
          b.x = r.x;
          b.z = r.z;
        }
      }
    }
  }
}

/** Liegt (x, z) im Kreis um (cx, cz) bzw. im Kegel (dir, angle)? Ganz nah (≤ 1,5 m) zählt im Kegel immer. */
function inArea(x: number, z: number, cx: number, cz: number, radius: number, dir?: SimPoint, angle = 1.0): boolean {
  const d = dist(x, z, cx, cz);
  if (d > radius) return false;
  if (!dir || d < 1.5) return true;
  const l = Math.hypot(dir.x, dir.z);
  if (l < 1e-6) return true;
  const cos = ((x - cx) * dir.x + (z - cz) * dir.z) / (d * l);
  return cos >= Math.cos(angle / 2);
}
