import { CONFIG } from '../config';
import { isBackgroundId } from '../data/hero/backgrounds';
import { CLASS_MAP, isClassId } from '../data/hero/classes';
import { raceHeroOf } from '../data/hero/races';
import { isStatId, isTalentId } from '../data/hero/talents';
import { ITEM_MAP } from '../data/items';
import { MERCHANTS, MERCHANT_MAP } from '../data/merchants';
import { QUEST_MAP, QUESTS, START_QUEST } from '../data/quests';
import { RACE_MAP, raceLabel, sanitizeAppearance } from '../data/races';
import { STAT_IDS, type Appearance, type ClassId, type ItemStack, type QuestStatus, type RaceId, type ResolveHow, type StatId } from '../data/types';
import { REGIONS, START_REGION, findArea } from '../data/world';
import { levelForXp, setIdentityFlags, statParts } from '../rules/hero';
import { findChest, normalizeInventory } from './inventory';
import { generateId, sanitizeName } from './newgame';
import type { ActionResult, CheckRecord, DroppedItem, EncounterState, GameState, HeroState, JournalEntry, MerchantState, QuestState } from './state';
import { computeStats } from './stats';
import { ensureMerchant } from './trade';

export const SAVE_FORMAT = 'eichenfurt-save';

export type SlotId = 'auto' | 'quick' | 'slot1' | 'slot2' | 'slot3' | 'slot4' | 'slot5';
export const SLOT_IDS: SlotId[] = ['auto', 'quick', 'slot1', 'slot2', 'slot3', 'slot4', 'slot5'];
export const SLOT_LABELS: Record<SlotId, string> = {
  auto: 'Automatischer Spielstand',
  quick: 'Schnellspeicherung',
  slot1: 'Spielstand 1',
  slot2: 'Spielstand 2',
  slot3: 'Spielstand 3',
  slot4: 'Spielstand 4',
  slot5: 'Spielstand 5',
};

export interface SaveMeta {
  name: string;
  /** RaceId */
  race: string;
  /** Anzeigename der Rasse */
  raceName: string;
  /** Bereichs-ID */
  area: string;
  day: number;
  minute: number;
  playTime: number;
  /** Lesbarer Ortsname (benannter Ort im Außenbereich bzw. Name des Innenraums) */
  location: string;
  savedAt: string;
  /** Abgeschlossene (auch gescheiterte) Aufträge ohne den Einstieg / Zahl aller Aufträge – fehlt bei alten Ständen */
  questsDone?: number;
  questsTotal?: number;
  /** Heldenstufe */
  level?: number;
}

/** Fortschritt für die Spielstand-Anzeige: erledigte Aufträge (ohne Einstieg) */
export function questProgress(state: GameState): { done: number; total: number } {
  const list = QUESTS.filter((q) => q.id !== START_QUEST);
  const done = list.filter((q) => {
    const st = state.quests[q.id]?.status;
    return st === 'completed' || st === 'failed';
  }).length;
  return { done, total: list.length };
}

export interface SaveFile {
  format: typeof SAVE_FORMAT;
  version: number;
  savedAt: string;
  checksum: string;
  meta: SaveMeta;
  data: GameState;
}

export type DeserializeResult = { ok: true; state: GameState; warnings: string[] } | { ok: false; error: string };

// ───────────────────────────── Prüfsumme ─────────────────────────────

/** JSON mit rekursiv sortierten Schlüsseln (wie JSON.stringify: undefined/Funktionen entfallen, NaN → null) */
export function canonicalJson(v: unknown): string {
  if (v === null || typeof v !== 'object') {
    const s = JSON.stringify(v);
    return s === undefined ? 'null' : s;
  }
  if (Array.isArray(v)) {
    return `[${v.map((x) => (x === undefined || typeof x === 'function' || typeof x === 'symbol' ? 'null' : canonicalJson(x))).join(',')}]`;
  }
  const obj = v as Record<string, unknown>;
  const parts: string[] = [];
  for (const k of Object.keys(obj).sort()) {
    const x = obj[k];
    if (x === undefined || typeof x === 'function' || typeof x === 'symbol') continue;
    parts.push(`${JSON.stringify(k)}:${canonicalJson(x)}`);
  }
  return `{${parts.join(',')}}`;
}

/** cyrb53 – schneller, deterministischer 53-Bit-String-Hash (kein Kryptoverfahren) */
export function cyrb53(str: string, seed = 0): number {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

export function checksumOf(data: unknown): string {
  return cyrb53(canonicalJson(data)).toString(16).padStart(14, '0');
}

// ───────────────────────────── Serialisieren ─────────────────────────────

function locationName(state: GameState): string {
  const found = findArea(state.player.areaId);
  if (!found) return 'Unbekannter Ort';
  if (found.area.kind !== 'exterior') return found.area.name;
  let best: { name: string; radius: number } | null = null;
  for (const l of found.region.locations) {
    if (l.area !== found.area.id) continue;
    const d = Math.hypot(state.player.x - l.pos[0], state.player.z - l.pos[1]);
    if (d <= l.radius && (!best || l.radius < best.radius)) best = l;
  }
  return best?.name ?? found.area.name;
}

export function buildMeta(state: GameState, savedAt: string): SaveMeta {
  const race = state.character.appearance.race;
  return {
    name: state.character.name,
    race,
    raceName: raceLabel(race, state.character.appearance.bodyType),
    area: state.player.areaId,
    day: state.world.day,
    minute: state.world.minute,
    playTime: state.playTime,
    location: locationName(state),
    savedAt,
    questsDone: questProgress(state).done,
    questsTotal: questProgress(state).total,
    level: state.character.hero?.level,
  };
}

/** { format, version, savedAt, checksum, meta, data } – checksum = cyrb53 über kanonisches JSON von data */
export function serializeSave(state: GameState, now?: Date | string): string {
  const savedAt = typeof now === 'string' ? now : (now ?? new Date()).toISOString();
  const data = JSON.parse(JSON.stringify(state)) as GameState;
  data.version = CONFIG.saveVersion;
  const file: SaveFile = {
    format: SAVE_FORMAT,
    version: CONFIG.saveVersion,
    savedAt,
    checksum: checksumOf(data),
    meta: buildMeta(data, savedAt),
    data,
  };
  return JSON.stringify(file);
}

// ───────────────────────────── Migrationen ─────────────────────────────

const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * Migrationen v → v+1 (auf einer Kopie der Spieldaten).
 * Version 0 = Prototyp-Format: Rucksack als `inventory.items: {id: menge}`, Flags evtl. als Liste,
 * fehlende Strukturen (dialog, merchants, quests, world.dropped/chests/chestsOpened/pickupsTaken, player.cursed).
 * Spielstände der Version 0 tragen keine Prüfsumme (ist eine vorhanden, wird sie geprüft).
 */
export const MIGRATIONS: Record<number, (data: any) => any> = {
  0: (d: any) => {
    if (!isObj(d)) return d;
    if (isObj(d.inventory)) {
      const inv = d.inventory;
      if (!Array.isArray(inv.stacks)) {
        const stacks: ItemStack[] = [];
        if (isObj(inv.items)) for (const [id, qty] of Object.entries(inv.items)) stacks.push({ id, qty: Number(qty) });
        inv.stacks = stacks;
      }
      delete inv.items;
      if (!isObj(inv.equipment)) inv.equipment = {};
      if (typeof inv.gold !== 'number') inv.gold = 0;
    }
    if (isObj(d.world)) {
      const w = d.world;
      if (Array.isArray(w.flags)) {
        const flags: Record<string, boolean> = {};
        for (const f of w.flags) if (typeof f === 'string') flags[f] = true;
        w.flags = flags;
      }
      if (!isObj(w.flags)) w.flags = {};
      if (!Array.isArray(w.pickupsTaken)) w.pickupsTaken = [];
      if (!isObj(w.chests)) w.chests = {};
      if (!Array.isArray(w.chestsOpened)) w.chestsOpened = [];
      if (!Array.isArray(w.dropped)) w.dropped = [];
    }
    if (isObj(d.player) && typeof d.player.cursed !== 'boolean') d.player.cursed = false;
    if (!isObj(d.dialog)) d.dialog = { visited: [], chosen: [] };
    if (!isObj(d.quests)) d.quests = {};
    if (!isObj(d.merchants)) d.merchants = {};
    d.version = 1;
    return d;
  },
  /**
   * Version 1 → 2 (Heldensystem, docs/SPEC_WELT.md §8): Heldenstand mit `needsSetup` (Klasse aus der Startkleidung
   * geraten: Waldläufer → Waldläufer, Gelehrte → Magier, sonst Kämpfer; Hintergrund Volksheld), EP = Summe der
   * Quest-EP abgeschlossener bzw. beendeter Quests, Stufe 1 (Aufstieg über das Fenster), volles Leben nach den neuen
   * Regeln, leere Gruppen/Fallen/Schlösser/Verstecke/Aktionen.
   */
  1: (d: any) => {
    if (!isObj(d)) return d;
    if (isObj(d.character)) {
      const hero: HeroState = {
        classId: guessClassFromOutfit(d.character.outfit),
        background: 'folk_hero',
        level: 1,
        xp: questXpOf(d.quests),
        statUps: {},
        needsSetup: true,
      };
      d.character.hero = hero;
      delete d.character.dnd;
    }
    // Alte Lebenspunkte (Basis 100) passen nicht zum Heldenleben → beim Laden volles Leben
    if (isObj(d.player)) delete d.player.hp;
    if (isObj(d.world)) {
      d.world.encounters = {};
      d.world.traps = {};
      d.world.unlocked = [];
      d.world.found = [];
      d.world.checks = {};
    }
    d.version = 2;
    return d;
  },
};

/** Wendet MIGRATIONS[from] … MIGRATIONS[to-1] schrittweise auf eine Kopie an. */
export function migrateSaveData(
  data: unknown,
  from: number,
  to: number = CONFIG.saveVersion,
): { ok: true; data: any } | { ok: false; error: string } {
  let d: any;
  try {
    d = JSON.parse(JSON.stringify(data));
  } catch {
    return { ok: false, error: 'Der Spielstand konnte nicht kopiert werden.' };
  }
  for (let v = from; v < to; v++) {
    const fn = MIGRATIONS[v];
    if (!fn) return { ok: false, error: `Spielstände der Version ${v} können nicht aktualisiert werden (keine Migration vorhanden).` };
    try {
      const out = fn(d);
      if (out !== undefined) d = out;
    } catch (e) {
      return { ok: false, error: `Die Aktualisierung des Spielstands (Version ${v} → ${v + 1}) ist fehlgeschlagen.` };
    }
  }
  return { ok: true, data: d };
}

// ───────────────────────────── Prüfen & Reparieren ─────────────────────────────

const REQUIRED: [string, (d: any) => boolean][] = [
  ['character', (d) => isObj(d.character)],
  ['character.name', (d) => typeof d.character?.name === 'string'],
  ['character.appearance', (d) => isObj(d.character?.appearance)],
  ['player', (d) => isObj(d.player)],
  ['inventory', (d) => isObj(d.inventory)],
  ['inventory.stacks', (d) => Array.isArray(d.inventory?.stacks)],
  ['world', (d) => isObj(d.world)],
  ['world.day', (d) => typeof d.world?.day === 'number'],
  ['world.minute', (d) => typeof d.world?.minute === 'number'],
];

export function missingFields(d: unknown): string[] {
  if (!isObj(d)) return ['data'];
  return REQUIRED.filter(([, ok]) => !ok(d)).map(([name]) => name);
}

const finite = (v: unknown, def: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : def);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const QUEST_STATUSES: QuestStatus[] = ['notStarted', 'active', 'completed', 'failed'];

function uniqueStrings(v: unknown, what: string, warnings: string[]): string[] {
  if (!Array.isArray(v)) {
    if (v !== undefined) warnings.push(`${what} war ungültig und wurde zurückgesetzt.`);
    return [];
  }
  const out: string[] = [];
  let dup = false;
  for (const x of v) {
    if (typeof x !== 'string') continue;
    if (out.includes(x)) dup = true;
    else out.push(x);
  }
  if (dup) warnings.push(`Doppelte Einträge in ${what} entfernt.`);
  return out;
}

function cleanStacks(v: unknown, where: string, warnings: string[]): ItemStack[] {
  if (!Array.isArray(v)) return [];
  const out: ItemStack[] = [];
  for (const s of v) {
    if (!isObj(s) || typeof s.id !== 'string' || !ITEM_MAP[s.id]) {
      warnings.push(`Unbekannter Gegenstand „${isObj(s) ? String(s.id) : '?'}“ in ${where} entfernt.`);
      continue;
    }
    const qty = Math.floor(finite(s.qty, 0));
    if (qty > 0) out.push({ id: s.id, qty });
  }
  return out;
}

// ───────────────────────────── Heldenwerte prüfen ─────────────────────────────

const int = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : null);

/** Klasse eines alten Spielstands aus der Startkleidung raten (Waldläufer → Waldläufer, Gelehrte → Magier, sonst Kämpfer) */
export function guessClassFromOutfit(outfit: unknown): ClassId {
  return outfit === 'ranger' ? 'ranger' : outfit === 'scholar' ? 'wizard' : 'fighter';
}

/** Summe der Quest-EP abgeschlossener bzw. beendeter Quests (Ende aus dem Spielstand, sonst 'default') */
export function questXpOf(quests: unknown): number {
  let xp = 0;
  if (!isObj(quests)) return 0;
  for (const [id, q] of Object.entries(quests as Record<string, any>)) {
    if (!isObj(q) || (q.status !== 'completed' && q.status !== 'failed')) continue;
    const def = QUEST_MAP[id];
    const ending = typeof q.ending === 'string' && def?.endings[q.ending] ? q.ending : 'default';
    const gain = def?.endings[ending]?.reward?.xp;
    if (typeof gain === 'number' && Number.isFinite(gain) && gain > 0) xp += Math.floor(gain);
  }
  return xp;
}

/**
 * Prüft `character.hero` streng (SPEC_WELT §8): Klasse, Hintergrund, Bonustalent (nur Menschen), Stufe 1–5 passend
 * zu den EP, EP ≥ 0, Werterhöhungen (genau eine je Stufe über 1, kein Wert über 6). Fehlt Wesentliches, wird die
 * Einrichtung nachgeholt (`needsSetup`).
 */
function sanitizeHero(raw: unknown, race: RaceId, warnings: string[]): HeroState {
  if (!isObj(raw)) {
    warnings.push('Die Heldenwerte fehlten – bitte Klasse und Hintergrund festlegen.');
    return { classId: 'fighter', background: 'folk_hero', level: 1, xp: 0, statUps: {}, needsSetup: true };
  }
  let needsSetup = raw.needsSetup === true;
  let classId: ClassId = 'fighter';
  if (isClassId(raw.classId)) classId = raw.classId;
  else {
    warnings.push(`Unbekannte Klasse „${String(raw.classId)}“ – bitte Klasse und Hintergrund neu festlegen.`);
    needsSetup = true;
  }
  let background = 'folk_hero';
  if (isBackgroundId(raw.background)) background = raw.background;
  else {
    warnings.push(`Unbekannter Hintergrund „${String(raw.background)}“ – bitte Klasse und Hintergrund neu festlegen.`);
    needsSetup = true;
  }
  const h: HeroState = { classId, background, level: 1, xp: 0, statUps: {} };

  if (raceHeroOf(race).bonusTalent) {
    if (isTalentId(raw.bonusTalent)) h.bonusTalent = raw.bonusTalent;
    else {
      if (raw.bonusTalent !== undefined) warnings.push(`Unbekanntes Talent „${String(raw.bonusTalent)}“ entfernt.`);
      if (!needsSetup) warnings.push('Dein frei wählbares Talent fehlt – bitte Klasse, Hintergrund und Talent festlegen.');
      needsSetup = true;
    }
  } else if (raw.bonusTalent !== undefined) {
    warnings.push('Ein frei gewähltes Talent passt nicht zu deinem Volk und wurde entfernt.');
  }

  let xp = int(raw.xp) ?? 0;
  if (xp < 0 || xp !== raw.xp) {
    warnings.push('Ungültige Erfahrungspunkte korrigiert.');
    xp = Math.max(0, xp);
  }
  h.xp = xp;
  let level = int(raw.level) ?? 1;
  if (level < 1 || level > CONFIG.hero.maxLevel || level !== raw.level) {
    warnings.push(`Ungültige Stufe (${String(raw.level)}) korrigiert.`);
    level = Math.min(CONFIG.hero.maxLevel, Math.max(1, level));
  }
  const maxByXp = levelForXp(xp);
  if (level > maxByXp) {
    warnings.push(`Stufe ${level} passt nicht zu ${xp} EP – auf Stufe ${maxByXp} korrigiert.`);
    level = maxByXp;
  }
  h.level = level;

  // Werterhöhungen: eine je Stufe über 1, kein Wert über dem Höchstwert
  const ups: Partial<Record<StatId, number>> = {};
  let bad = raw.statUps !== undefined && !isObj(raw.statUps);
  for (const [k, v] of Object.entries(isObj(raw.statUps) ? raw.statUps : {})) {
    const n = int(v);
    if (!isStatId(k) || n === null || n < 0 || n !== v) {
      bad = true;
      continue;
    }
    if (n > 0) ups[k] = n;
  }
  const budget = level - 1;
  const ref = { hero: { ...h, statUps: {} }, race };
  const room = (s: StatId) => CONFIG.hero.statMax - statParts(ref, s).value;
  let sum = 0;
  for (const s of STAT_IDS) {
    let n = ups[s] ?? 0;
    const cap = Math.min(room(s), budget - sum);
    if (n > cap) {
      bad = true;
      n = Math.max(0, cap);
    }
    if (n > 0) ups[s] = n;
    else delete ups[s];
    sum += n;
  }
  if (sum < budget) {
    // fehlende Erhöhungen dem höchsten noch steigerbaren Klassenwert geben
    const order = [...STAT_IDS].sort((a, b) => (CLASS_MAP[classId].stats[b] ?? 0) - (CLASS_MAP[classId].stats[a] ?? 0));
    for (const s of order) {
      while (sum < budget && (ups[s] ?? 0) < room(s)) {
        ups[s] = (ups[s] ?? 0) + 1;
        sum++;
      }
    }
    bad = true;
  }
  if (bad) warnings.push('Werterhöhungen an Stufe und Höchstwerte angepasst.');
  h.statUps = ups;
  if (needsSetup) h.needsSetup = true;
  return h;
}

/** Alle Gruppen-IDs der Regionen */
function knownEncounters(): Set<string> {
  const s = new Set<string>();
  for (const r of REGIONS) for (const e of r.encounters ?? []) s.add(e.id);
  return s;
}

function knownTraps(): Set<string> {
  const s = new Set<string>();
  for (const r of REGIONS) for (const t of r.traps ?? []) s.add(t.id);
  return s;
}

/** Alle IDs von Talent-Aktionen (Welt-Aktionen der Sonderobjekte) */
function knownChecks(): Set<string> {
  const s = new Set<string>();
  for (const r of REGIONS) for (const sp of r.specials) if (sp.action) s.add(sp.action.id);
  return s;
}

/** IDs mit Schloss (Truhen, Portale, Käfige) */
function knownLockables(): Set<string> {
  const s = new Set<string>();
  for (const r of REGIONS) {
    for (const c of r.chests) if (c.lock || c.key) s.add(c.id);
    for (const p of r.portals) if (p.lock) s.add(p.id);
    for (const sp of r.specials) if (sp.lock) s.add(sp.id);
  }
  return s;
}

/** IDs von Verstecken (Aufsammelobjekte, Truhen) */
function knownHidden(): Set<string> {
  const s = new Set<string>();
  for (const r of REGIONS) {
    for (const p of r.pickups) if (p.hidden) s.add(p.id);
    for (const c of r.chests) if (c.hidden) s.add(c.id);
  }
  return s;
}

const RESOLVE_HOWS: ResolveHow[] = ['scare', 'calm', 'ward', 'parley', 'rite'];

function knownStrings(v: unknown, known: Set<string>, what: string, warnings: string[]): string[] {
  const list = uniqueStrings(v, what, warnings);
  const out = list.filter((id) => known.has(id));
  if (out.length < list.length) warnings.push(`Unbekannte Einträge in ${what} entfernt.`);
  return out;
}

/** world.encounters/traps/unlocked/found/checks prüfen (unbekannte Gruppen/Fallen/Aktionen/Schlösser/Verstecke entfernen) */
function sanitizeHeroWorld(w: Record<string, any>, day: number, warnings: string[]): Pick<GameState['world'], 'encounters' | 'traps' | 'unlocked' | 'found' | 'checks'> {
  const encIds = knownEncounters();
  const encounters: Record<string, EncounterState> = {};
  if (isObj(w.encounters)) {
    for (const [id, e] of Object.entries(w.encounters as Record<string, any>)) {
      if (!encIds.has(id)) {
        warnings.push(`Unbekannte Gruppe „${id}“ entfernt.`);
        continue;
      }
      if (!isObj(e)) {
        warnings.push(`Ungültiger Zustand der Gruppe „${id}“ entfernt.`);
        continue;
      }
      const es: EncounterState = { done: e.done === true };
      if (RESOLVE_HOWS.includes(e.outcome)) es.outcome = e.outcome;
      else if (e.outcome !== undefined) warnings.push(`Ungültiger Ausgang der Gruppe „${id}“ entfernt.`);
      const dd = int(e.day);
      if (dd !== null) es.day = Math.min(day, Math.max(1, dd));
      if (e.parleyDone === true) es.parleyDone = true;
      encounters[id] = es;
    }
  } else if (w.encounters !== undefined) warnings.push('Gruppen waren ungültig und wurden zurückgesetzt.');

  const trapIds = knownTraps();
  const traps: GameState['world']['traps'] = {};
  if (isObj(w.traps)) {
    for (const [id, v] of Object.entries(w.traps)) {
      if (!trapIds.has(id) || (v !== 'spotted' && v !== 'disarmed' && v !== 'triggered')) {
        warnings.push(`Unbekannte Falle „${id}“ entfernt.`);
        continue;
      }
      traps[id] = v;
    }
  } else if (w.traps !== undefined) warnings.push('Fallen waren ungültig und wurden zurückgesetzt.');

  const checkIds = knownChecks();
  const checks: Record<string, CheckRecord> = {};
  if (isObj(w.checks)) {
    for (const [id, c] of Object.entries(w.checks as Record<string, any>)) {
      if (!checkIds.has(id) || !isObj(c) || (c.result !== 'success' && c.result !== 'failure')) {
        warnings.push(`Unbekannte Aktion „${id}“ entfernt.`);
        continue;
      }
      checks[id] = { result: c.result, day: Math.min(day, Math.max(1, int(c.day) ?? day)) };
    }
  } else if (w.checks !== undefined) warnings.push('Ergebnisse von Talent-Aktionen waren ungültig und wurden zurückgesetzt.');

  return {
    encounters,
    traps,
    unlocked: knownStrings(w.unlocked, knownLockables(), 'geöffneten Schlössern', warnings),
    found: knownStrings(w.found, knownHidden(), 'entdeckten Verstecken', warnings),
    checks,
  };
}

/**
 * Repariert Spieldaten (aktuelle Version) zu einem gültigen GameState. Unbekannte Gegenstände,
 * Händler, Quests, Truhen werden entfernt (Warnung), Werte geklemmt, Duplikate entfernt.
 * Heldenwerte werden streng geprüft (Klasse, Hintergrund, Talent, Stufe/EP, Werterhöhungen, Gruppen,
 * Fallen, Aktionen, Schlösser, Verstecke).
 */
export function sanitizeState(raw: any): { state: GameState; warnings: string[] } {
  const warnings: string[] = [];
  const spawn = START_REGION.spawns.find((s) => s.id === START_REGION.startSpawn) ?? START_REGION.spawns[0];

  // Charakter
  const ch = raw.character;
  const appIn = ch.appearance as Appearance;
  if (!RACE_MAP[appIn.race]) warnings.push('Unbekannte Rasse – das Aussehen wurde zurückgesetzt.');
  const appearance = sanitizeAppearance(appIn);
  const outfit = typeof ch.outfit === 'string' ? ch.outfit : 'traveler';
  const hero = sanitizeHero(ch.hero, appearance.race, warnings);

  // Welt
  const w = isObj(raw.world) ? raw.world : {};
  let day = Math.floor(finite(w.day, CONFIG.time.startDay));
  if (day < 1) day = 1;
  let minute = finite(w.minute, CONFIG.time.startMinute);
  minute = ((minute % 1440) + 1440) % 1440;
  const flags: Record<string, string | number | boolean> = {};
  if (isObj(w.flags)) {
    for (const [k, v] of Object.entries(w.flags)) {
      if (typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) flags[k] = v;
      else warnings.push(`Ungültiges Flag „${k}“ entfernt.`);
    }
  } else if (w.flags !== undefined) warnings.push('Weltflags waren ungültig und wurden zurückgesetzt.');
  // Altlast der ersten Welle (Kampfzustand) entfernen
  delete flags['sys.in_combat'];
  const chests: Record<string, ItemStack[]> = {};
  if (isObj(w.chests)) {
    for (const [id, contents] of Object.entries(w.chests)) {
      if (!findChest(id)) {
        warnings.push(`Unbekannte Truhe „${id}“ entfernt.`);
        continue;
      }
      chests[id] = cleanStacks(contents, `Truhe „${id}“`, warnings);
    }
  }
  const dropped: DroppedItem[] = [];
  if (Array.isArray(w.dropped)) {
    for (const d of w.dropped) {
      const valid =
        isObj(d) &&
        typeof d.uid === 'string' &&
        typeof d.item === 'string' &&
        typeof d.area === 'string' &&
        [d.x, d.y, d.z].every((n) => typeof n === 'number' && Number.isFinite(n));
      if (!valid || !ITEM_MAP[d.item] || dropped.some((x) => x.uid === d.uid)) {
        warnings.push(`Ungültiger abgelegter Gegenstand „${isObj(d) ? String(d.item) : '?'}“ entfernt.`);
        continue;
      }
      const qty = Math.floor(finite(d.qty, 0));
      if (qty <= 0) continue;
      dropped.push({ uid: d.uid, item: d.item, qty, area: d.area, x: d.x, y: d.y, z: d.z });
    }
  }

  // Inventar
  const invIn = raw.inventory;
  const inventory = { gold: invIn.gold, stacks: invIn.stacks, equipment: invIn.equipment } as GameState['inventory'];
  warnings.push(...normalizeInventory(inventory));

  // Quests
  const quests: Record<string, QuestState> = {};
  if (isObj(raw.quests)) {
    for (const [id, q] of Object.entries(raw.quests as Record<string, any>)) {
      const def = QUEST_MAP[id];
      if (!def || def.stages.length === 0) {
        warnings.push(`Unbekannte Quest „${id}“ entfernt.`);
        continue;
      }
      if (!isObj(q)) continue;
      const status: QuestStatus = QUEST_STATUSES.includes(q.status) ? q.status : 'active';
      let stage: string = typeof q.stage === 'string' ? q.stage : '';
      if (!def.stages.some((s) => s.id === stage)) {
        warnings.push(`Unbekannte Stufe „${stage}“ der Quest „${def.title}“ zurückgesetzt.`);
        stage = def.stages[0].id;
      }
      const journal: JournalEntry[] = Array.isArray(q.journal)
        ? q.journal
            .filter((j: any) => isObj(j) && typeof j.text === 'string')
            .map((j: any) => ({ stage: String(j.stage ?? ''), text: j.text, day: finite(j.day, 1), minute: finite(j.minute, 0) }))
        : [];
      const qs: QuestState = {
        status,
        stage,
        journal,
        rewardGranted: q.rewardGranted === true,
        startedDay: finite(q.startedDay, day),
      };
      if (typeof q.ending === 'string' && def.endings[q.ending]) qs.ending = q.ending;
      if ((status === 'completed' || status === 'failed') && !qs.rewardGranted) {
        // abgeschlossene Quests vergeben keine Belohnung mehr
        qs.rewardGranted = true;
      }
      quests[id] = qs;
    }
  }

  // Händler
  const merchants: Record<string, MerchantState> = {};
  if (isObj(raw.merchants)) {
    for (const [id, m] of Object.entries(raw.merchants as Record<string, any>)) {
      if (!MERCHANT_MAP[id]) {
        warnings.push(`Unbekannter Händler „${id}“ entfernt.`);
        continue;
      }
      if (!isObj(m)) continue;
      const stock: Record<string, number> = {};
      if (isObj(m.stock)) {
        for (const [item, qty] of Object.entries(m.stock)) {
          if (!ITEM_MAP[item]) {
            warnings.push(`Unbekannter Gegenstand „${item}“ im Sortiment von ${MERCHANT_MAP[id].name} entfernt.`);
            continue;
          }
          stock[item] = Math.max(0, Math.floor(finite(qty, 0)));
        }
      }
      merchants[id] = {
        stock,
        gold: Math.max(0, Math.floor(finite(m.gold, MERCHANT_MAP[id].gold))),
        lastRestockDay: Math.min(day, Math.floor(finite(m.lastRestockDay, day))),
      };
    }
  }

  // Spieler
  const p = isObj(raw.player) ? raw.player : {};
  let areaId: string = typeof p.areaId === 'string' ? p.areaId : '';
  let x = finite(p.x, NaN);
  let y = finite(p.y, NaN);
  let z = finite(p.z, NaN);
  let yaw = finite(p.yaw, 0);
  if (!findArea(areaId) || !Number.isFinite(x) || !Number.isFinite(z)) {
    warnings.push('Ungültige Position – du erwachst am Startpunkt.');
    areaId = spawn.area;
    x = spawn.pos[0];
    y = 0;
    z = spawn.pos[1];
    yaw = spawn.yaw;
  }
  if (!Number.isFinite(y)) y = 0;

  const state: GameState = {
    version: CONFIG.saveVersion,
    id: typeof raw.id === 'string' && raw.id ? raw.id : generateId(),
    created: typeof raw.created === 'string' ? raw.created : new Date().toISOString(),
    playTime: Math.max(0, finite(raw.playTime, 0)),
    character: { name: sanitizeName(ch.name), appearance, outfit, hero },
    player: { areaId, x, y, z, yaw, hp: 0, stamina: 0, cursed: p.cursed === true },
    inventory,
    quests,
    dialog: {
      visited: uniqueStrings(raw.dialog?.visited, 'besuchten Gesprächsknoten', warnings),
      chosen: uniqueStrings(raw.dialog?.chosen, 'gewählten Gesprächsoptionen', warnings),
    },
    merchants,
    world: {
      day,
      minute,
      pickupsTaken: uniqueStrings(w.pickupsTaken, 'aufgesammelten Objekten', warnings),
      chests,
      chestsOpened: uniqueStrings(w.chestsOpened, 'geöffneten Truhen', warnings),
      dropped,
      flags,
      ...sanitizeHeroWorld(w, day, warnings),
    },
  };
  if (!hero.needsSetup) setIdentityFlags(state);
  for (const m of MERCHANTS) ensureMerchant(state, m.id);
  const stats = computeStats(state);
  state.player.hp = clamp(finite(p.hp, stats.maxHp), 1, stats.maxHp);
  state.player.stamina = clamp(finite(p.stamina, stats.maxStamina), 0, stats.maxStamina);
  return { state, warnings };
}

/**
 * Liest einen Spielstand. Fehler (kein JSON, falsches Format, neuere Version, Prüfsumme, fehlende
 * Pflichtfelder) → ok:false mit deutscher Meldung. Ältere Versionen → MIGRATIONS; danach sanitizeState.
 */
export function deserializeSave(text: string): DeserializeResult {
  const err = (error: string): DeserializeResult => ({ ok: false, error });
  if (typeof text !== 'string' || text.trim() === '') return err('Der Spielstand ist leer.');
  let file: any;
  try {
    file = JSON.parse(text);
  } catch {
    return err('Der Spielstand ist beschädigt und kann nicht gelesen werden (kein gültiges JSON).');
  }
  if (!isObj(file) || file.format !== SAVE_FORMAT) {
    return err('Diese Datei ist kein Spielstand von „RollBerry World“ (falsches Format).');
  }
  const version = file.version;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 0) {
    return err('Der Spielstand hat eine ungültige Versionsangabe.');
  }
  if (version > CONFIG.saveVersion) {
    return err(
      `Dieser Spielstand stammt aus einer neueren Spielversion (Speicherformat ${version}) und kann mit dieser Version (Speicherformat ${CONFIG.saveVersion}) nicht geladen werden.`,
    );
  }
  if (!isObj(file.data)) return err('Der Spielstand ist unvollständig: Die Spieldaten fehlen.');
  if (version >= 1 || file.checksum !== undefined) {
    if (typeof file.checksum !== 'string' || file.checksum !== checksumOf(file.data)) {
      return err('Der Spielstand ist beschädigt (Prüfsumme stimmt nicht) und kann nicht geladen werden.');
    }
  }
  const mig = migrateSaveData(file.data, version);
  if (!mig.ok) return err(mig.error);
  const missing = missingFields(mig.data);
  if (missing.length) return err(`Der Spielstand ist unvollständig (es fehlen: ${missing.join(', ')}).`);
  try {
    const { state, warnings } = sanitizeState(mig.data);
    if (version < CONFIG.saveVersion) warnings.unshift(`Spielstand von Version ${version} auf Version ${CONFIG.saveVersion} aktualisiert.`);
    return { ok: true, state, warnings };
  } catch {
    return err('Der Spielstand ist fehlerhaft und konnte nicht geladen werden.');
  }
}

// ───────────────────────────── Speicherplätze ─────────────────────────────

export interface KeyValueStorage {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

/** Einfacher In-Memory-Speicher (Tests, Fallback ohne localStorage) */
export class MemoryStorage implements KeyValueStorage {
  private map = new Map<string, string>();
  getItem(k: string): string | null {
    return this.map.has(k) ? this.map.get(k)! : null;
  }
  setItem(k: string, v: string): void {
    this.map.set(k, String(v));
  }
  removeItem(k: string): void {
    this.map.delete(k);
  }
}

const STORAGE_UNAVAILABLE = 'Der Speicher des Browsers ist nicht verfügbar.';

export class SaveStore {
  private readonly storage: KeyValueStorage;
  private readonly prefix: string;
  private readonly now: () => Date;

  constructor(storage: KeyValueStorage, prefix = 'eichenfurt.', opts?: { now?: () => Date }) {
    this.storage = storage;
    this.prefix = prefix;
    this.now = opts?.now ?? (() => new Date());
  }

  key(slot: SlotId): string {
    return `${this.prefix}save.${slot}`;
  }

  private inspect(slot: SlotId): { raw: string | null; error?: string; result?: DeserializeResult; savedAt?: string; rawMeta?: any } {
    let raw: string | null;
    try {
      raw = this.storage.getItem(this.key(slot));
    } catch {
      return { raw: null, error: STORAGE_UNAVAILABLE };
    }
    if (raw === null || raw === undefined) return { raw: null };
    const result = deserializeSave(raw);
    let savedAt: string | undefined;
    let rawMeta: any;
    try {
      const f = JSON.parse(raw);
      if (isObj(f)) {
        if (typeof f.savedAt === 'string') savedAt = f.savedAt;
        if (isObj(f.meta)) rawMeta = f.meta;
      }
    } catch {
      /* bereits in result gemeldet */
    }
    return { raw, result, savedAt, rawMeta };
  }

  /** Alle Speicherplätze mit Metadaten; fehlerhafte Stände mit Fehlermeldung (meta soweit lesbar). */
  slots(): { id: SlotId; label: string; meta: SaveMeta | null; error?: string }[] {
    return SLOT_IDS.map((id) => {
      const label = SLOT_LABELS[id];
      const info = this.inspect(id);
      if (info.error) return { id, label, meta: null, error: info.error };
      if (info.raw === null || !info.result) return { id, label, meta: null };
      if (info.result.ok) return { id, label, meta: buildMeta(info.result.state, info.savedAt ?? '') };
      const m = info.rawMeta;
      const meta: SaveMeta | null =
        m && typeof m.name === 'string'
          ? {
              name: m.name,
              race: String(m.race ?? ''),
              raceName: String(m.raceName ?? m.race ?? ''),
              area: String(m.area ?? ''),
              day: finite(m.day, 0),
              minute: finite(m.minute, 0),
              playTime: finite(m.playTime, 0),
              location: String(m.location ?? ''),
              savedAt: info.savedAt ?? '',
            }
          : null;
      return { id, label, meta, error: info.result.error };
    });
  }

  save(slot: SlotId, state: GameState): ActionResult {
    if (!SLOT_IDS.includes(slot)) return { ok: false, reason: 'Unbekannter Speicherplatz.' };
    let text: string;
    try {
      text = serializeSave(state, this.now());
    } catch {
      return { ok: false, reason: 'Der Spielstand konnte nicht erstellt werden.' };
    }
    try {
      this.storage.setItem(this.key(slot), text);
    } catch {
      return { ok: false, reason: 'Speichern fehlgeschlagen: Der Speicher des Browsers ist voll oder nicht verfügbar.' };
    }
    return { ok: true, message: `Gespeichert: ${SLOT_LABELS[slot]}.` };
  }

  load(slot: SlotId): DeserializeResult {
    if (!SLOT_IDS.includes(slot)) return { ok: false, error: 'Unbekannter Speicherplatz.' };
    const info = this.inspect(slot);
    if (info.error) return { ok: false, error: info.error };
    if (info.raw === null || !info.result) return { ok: false, error: 'Dieser Speicherplatz ist leer.' };
    return info.result;
  }

  remove(slot: SlotId): void {
    if (!SLOT_IDS.includes(slot)) return;
    try {
      this.storage.removeItem(this.key(slot));
      this.storage.removeItem(this.thumbKey(slot));
    } catch {
      /* ignorieren */
    }
  }

  // ───────────── Vorschaubilder (getrennt vom Spielstand: Prüfsumme und Export bleiben unberührt) ─────────────

  thumbKey(slot: SlotId): string {
    return `${this.prefix}thumb.${slot}`;
  }

  /** kleines Bild (data:-URL, JPEG) zum Spielstand ablegen; zu groß oder Speicher voll → ohne Bild */
  setThumb(slot: SlotId, dataUrl: string): void {
    if (!SLOT_IDS.includes(slot) || !dataUrl.startsWith('data:image/') || dataUrl.length > 60_000) return;
    try {
      this.storage.setItem(this.thumbKey(slot), dataUrl);
    } catch {
      /* Speicher voll – das Bild ist entbehrlich */
    }
  }

  thumb(slot: SlotId): string | null {
    try {
      const v = this.storage.getItem(this.thumbKey(slot));
      return v && v.startsWith('data:image/') ? v : null;
    } catch {
      return null;
    }
  }

  /** Jüngster gültiger Spielstand (für „Fortsetzen“) */
  latest(): SlotId | null {
    let best: SlotId | null = null;
    let bestT = -Infinity;
    for (const id of SLOT_IDS) {
      const info = this.inspect(id);
      if (!info.result?.ok) continue;
      const t = info.savedAt ? Date.parse(info.savedAt) : NaN;
      const tt = Number.isFinite(t) ? t : -1e15;
      if (best === null || tt > bestT) {
        best = id;
        bestT = tt;
      }
    }
    return best;
  }
}
