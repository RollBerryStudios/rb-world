import type { Condition, QuestStatus } from '../data/types';
import { hasAbility, hasTalent, levelOf, statOf } from '../rules/hero';
import { ownedCount } from './inventory';
import type { GameState } from './state';
import { computeStats } from './stats';

export type FlagValue = string | number | boolean;

/**
 * Ort des aktuellen Gesprächspartners (Navigationsknoten, an dem er steht) für die Bedingung `npcAt`. Das Spiel setzt
 * ihn beim Ansprechen und löscht ihn am Ende des Gesprächs; unterwegs (`null`) trifft keine Ortsbedingung zu.
 */
let dialogPlace: string | null = null;
/** Figuren, die beim Gesprächspartner stehen (Bedingung `withNpcs`) */
let dialogNear: ReadonlySet<string> = new Set();
export function setDialogScene(scene: { place: string | null; near?: Iterable<string> } | null): void {
  dialogPlace = scene?.place ?? null;
  dialogNear = new Set(scene?.near ?? []);
}

/** Ortsmuster (`npcAt`, `BarkDef.at`): Knoten-ID oder Präfix mit `*` (`camp.f*`); ohne Ort (unterwegs) passt nichts. */
export function placeMatches(patterns: string | readonly string[], place: string | null | undefined): boolean {
  if (!place) return false;
  for (const p of typeof patterns === 'string' ? [patterns] : patterns) {
    if (p.endsWith('*') ? place.startsWith(p.slice(0, -1)) : p === place) return true;
  }
  return false;
}

/** Stunde des Tages in [a, b) – über Mitternacht, wenn a > b; a === b heißt „immer“. */
export function hourIn(minute: number, [a, b]: readonly [number, number]): boolean {
  const h = (((minute % 1440) + 1440) % 1440) / 60;
  if (a === b) return true;
  return a < b ? h >= a && h < b : h >= a || h < b;
}

export function getFlag(state: GameState, f: string): FlagValue | undefined {
  const flags = state.world.flags;
  return Object.prototype.hasOwnProperty.call(flags, f) ? flags[f] : undefined;
}

/** Gesetzt und „wahr“ (nicht false/0/''). */
export function isFlagSet(state: GameState, f: string): boolean {
  const v = getFlag(state, f);
  return v !== undefined && v !== false && v !== 0 && v !== '';
}

export function setFlag(state: GameState, f: string, v: FlagValue = true): void {
  state.world.flags[f] = v;
}

export function clearFlag(state: GameState, f: string): void {
  delete state.world.flags[f];
}

/** Kanonisches Entdeckungs-Flag eines Ortes (`loc.<id>`; IDs mit Präfix `loc.` bleiben unverändert). */
export function locationFlag(locationId: string): string {
  return locationId.startsWith('loc.') ? locationId : `loc.${locationId}`;
}

function questStatusOf(state: GameState, questId: string): QuestStatus {
  return state.quests[questId]?.status ?? 'notStarted';
}

const asArray = <T>(v: T | T[]): T[] => (Array.isArray(v) ? v : [v]);

/**
 * Wertet eine Bedingung aus. Semantik:
 * - `{flag}` ohne value: Flag gesetzt und wahr; mit value: exakter Vergleich.
 * - `{quest, stage}`: nur wahr, solange die Quest aktiv ist und in einer der Stufen steht.
 * - `{hasItem, count}`/`{notItem}`: Rucksack + Ausgerüstetes.
 * - `{hour:[a,b]}`: a ≤ Stunde < b (über Mitternacht, wenn a > b).
 * - Held (SPEC_WELT §5.1): `{class}`, `{level}` (Stufe ≥), `{background}`, `{talent}` (Klasse ∪ Volk ∪ Hintergrund ∪ Bonustalent),
 *   `{stat, min}` (Endwert ≥ min), `{hasAbility}` (freigeschaltet, auch über gleiche Wirkung), `{encounterDone}` (Gruppe gelöst),
 *   `{check, result?}` (gespeicherter Erfolg einer Talent-Aktion).
 * Unbekannte Bedingungen gelten als nicht erfüllt.
 */
export function evalCondition(state: GameState, c: Condition): boolean {
  if (!c || typeof c !== 'object') return false;
  if ('flag' in c) {
    if (c.value === undefined) return isFlagSet(state, c.flag);
    return getFlag(state, c.flag) === c.value;
  }
  if ('notFlag' in c) return !isFlagSet(state, c.notFlag);
  if ('quest' in c) {
    if ('status' in c) return asArray(c.status).includes(questStatusOf(state, c.quest));
    if ('stage' in c) {
      const q = state.quests[c.quest];
      return !!q && q.status === 'active' && asArray(c.stage).includes(q.stage);
    }
    return false;
  }
  if ('hasItem' in c) return ownedCount(state.inventory, c.hasItem) >= (c.count ?? 1);
  if ('notItem' in c) return ownedCount(state.inventory, c.notItem) === 0;
  if ('gold' in c) return state.inventory.gold >= c.gold;
  if ('race' in c) return asArray(c.race).includes(state.character.appearance.race);
  if ('hour' in c) return hourIn(state.world.minute, c.hour);
  if ('npcAt' in c) return placeMatches(c.npcAt, dialogPlace);
  if ('withNpcs' in c) return c.withNpcs.every((id) => dialogNear.has(id));
  if ('visited' in c) return state.dialog.visited.includes(c.visited);
  if ('notVisited' in c) return !state.dialog.visited.includes(c.notVisited);
  if ('hpBelowMax' in c) return state.player.hp < computeStats(state).maxHp;
  if ('cursed' in c) return state.player.cursed === c.cursed;
  // ── Heldensystem ──
  if ('class' in c) return asArray(c.class).includes(state.character.hero.classId);
  if ('level' in c) return levelOf(state) >= c.level;
  if ('background' in c) return asArray(c.background).includes(state.character.hero.background);
  if ('talent' in c) return hasTalent(state, c.talent);
  if ('stat' in c) return statOf(state, c.stat) >= c.min;
  if ('hasAbility' in c) return hasAbility(state, c.hasAbility);
  if ('encounterDone' in c) return state.world.encounters[c.encounterDone]?.done === true;
  if ('check' in c) {
    const rec = state.world.checks[c.check];
    return !!rec && (c.result === undefined || rec.result === c.result);
  }
  if ('not' in c) return !evalCondition(state, c.not);
  if ('any' in c) return c.any.some((x) => evalCondition(state, x));
  if ('all' in c) return c.all.every((x) => evalCondition(state, x));
  return false;
}

export function evalAll(state: GameState, cs?: Condition[]): boolean {
  if (!cs || cs.length === 0) return true;
  return cs.every((c) => evalCondition(state, c));
}
