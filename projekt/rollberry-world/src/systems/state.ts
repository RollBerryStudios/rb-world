import type { Appearance, ClassId, EquipmentMap, ItemStack, QuestStatus, ResolveHow, StatId, TalentId } from '../data/types';

/**
 * Vollständiger, serialisierbarer Spielzustand (= Inhalt eines Spielstands).
 * Enthält ausschließlich JSON-taugliche Daten und stabile IDs.
 */
export interface PlayerState {
  areaId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  stamina: number;
  cursed: boolean;
}

export interface InventoryState {
  gold: number;
  /** Rucksackinhalt in Anzeige-Reihenfolge. Stapel ≤ maxStack; Questgegenstände belegen keine Plätze. */
  stacks: ItemStack[];
  equipment: EquipmentMap;
}

export interface JournalEntry {
  stage: string;
  text: string;
  day: number;
  minute: number;
}

export interface QuestState {
  status: QuestStatus;
  stage: string;
  journal: JournalEntry[];
  ending?: string;
  /** Belohnung bereits vergeben (verhindert Doppelvergabe) */
  rewardGranted: boolean;
  startedDay: number;
}

export interface MerchantState {
  /** Bestand je Gegenstands-ID (0-Einträge dürfen fehlen) */
  stock: Record<string, number>;
  gold: number;
  lastRestockDay: number;
}

/** Vom Spieler abgelegter Gegenstand, der in der Welt liegt */
export interface DroppedItem {
  uid: string;
  item: string;
  qty: number;
  area: string;
  x: number;
  y: number;
  z: number;
}

export interface WorldState {
  day: number;
  /** Minute des Tages 0..1439.999 */
  minute: number;
  /** IDs aufgenommener Aufsammelobjekte */
  pickupsTaken: string[];
  /** Aktueller Inhalt bereits geöffneter/veränderter Truhen (fehlt = Ursprungsinhalt) */
  chests: Record<string, ItemStack[]>;
  /** Bereits geöffnete Truhen (für Deckelzustand/Statistik) */
  chestsOpened: string[];
  dropped: DroppedItem[];
  /** Welt- und Dialogflags */
  flags: Record<string, string | number | boolean>;
  // ── Heldensystem (ab Version 2, docs/SPEC_WELT.md §8) ──
  /** Zustand der Kreaturengruppen (fehlt = unberührt) */
  encounters: Record<string, EncounterState>;
  /** Fallenzustand: entdeckt, entschärft oder ausgelöst */
  traps: Record<string, 'spotted' | 'disarmed' | 'triggered'>;
  /** Geöffnete Schlösser (Truhen-/Portal-/Käfig-IDs) */
  unlocked: string[];
  /** Entdeckte Verstecke (Truhen-/Aufsammel-IDs mit hidden) */
  found: string[];
  /** Erfolge von Talent-Aktionen (Dialog und Welt) */
  checks: Record<string, CheckRecord>;
}

export interface CheckRecord {
  /** Ohne Würfel immer 'success'; 'failure' nur aus alten Spielständen */
  result: 'success' | 'failure';
  day: number;
}

export interface EncounterState {
  /** Gruppe gelöst (erscheint nicht mehr, außer respawnDays) */
  done: boolean;
  /** Wie sie gelöst wurde */
  outcome?: ResolveHow;
  /** Tag der Lösung (für respawnDays) */
  day?: number;
  /** Unterhandlung bereits geführt (nicht erneut beim Betreten) */
  parleyDone?: boolean;
}

/** Heldenwerte (Volk kommt aus dem Aussehen) */
export interface HeroState {
  classId: ClassId;
  /** Hintergrund-ID (src/data/hero/backgrounds.ts) */
  background: string;
  /** Nur Menschen: frei gewähltes Talent */
  bonusTalent?: TalentId;
  /** Stufe 1–5 */
  level: number;
  xp: number;
  /** Erhöhungen aus Stufenaufstiegen (+1 je Stufe) */
  statUps: Partial<Record<StatId, number>>;
  /** Alter Spielstand: Klasse/Hintergrund müssen noch gewählt werden (Setup-Fenster) */
  needsSetup?: boolean;
}

export interface GameState {
  version: number;
  /** Eindeutige Kennung dieses Spieldurchlaufs */
  id: string;
  created: string;
  /** gespielte Sekunden */
  playTime: number;
  character: {
    name: string;
    appearance: Appearance;
    outfit: string;
    /** Heldenwerte (ab Spielstandversion 2) */
    hero: HeroState;
  };
  player: PlayerState;
  inventory: InventoryState;
  quests: Record<string, QuestState>;
  dialog: {
    /** besuchte Knoten "<dialogId>.<nodeId>" */
    visited: string[];
    /** einmalige Optionen "<dialogId>.<nodeId>#<optionIndex>" */
    chosen: string[];
  };
  merchants: Record<string, MerchantState>;
  world: WorldState;
}

/** Ergebnis einer Aktion mit verständlicher Fehlermeldung (Deutsch) */
export type ActionResult = { ok: true; message?: string } | { ok: false; reason: string };

/** Abgeleitete Werte aus Volk, Klasse, Werten, Stufe und Ausrüstung */
export interface DerivedStats {
  /** Leben (SPEC_WELT §2.1) */
  maxHp: number;
  maxStamina: number;
  /** Schutz 0–6 aus der Ausrüstung (Schaden durch Kreaturen × (1 − 0,08 × Schutz)) */
  protection: number;
  /** Multiplikator auf Gehgeschwindigkeit */
  speedMul: number;
  staminaRegen: number;
  /** Rucksackplätze */
  capacity: number;
  /** Lichtradius (Laterne, Fackel) */
  light: number;
  /** Schleich-Bonus der Ausrüstung 0..1 (Bemerk-Radius × (1 − stealth)) */
  stealth: number;
}
