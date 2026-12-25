import { CONFIG } from '../config';
import { ABILITY_MAP } from '../data/hero/abilities';
import { CREATURE_MAP } from '../data/hero/creatures';
import { REGIONS } from '../data/world';
import type { CreatureDef, Effect, EncounterDef, ResolveHow } from '../data/types';
import { evalAll, isFlagSet } from '../systems/conditions';
import type { GameState } from '../systems/state';
import { equipmentTotals, grantXp, hasPassive, hasTalent, protectionOf, type XpGrant } from './hero';

/**
 * Kreaturengruppen (docs/SPEC_WELT.md §4): Anwesenheit, friedliches Lösen, Schaden durch Berührung,
 * Bemerk-Radius. Die Laufzeit (Verhalten) liegt bei A (src/engine/creatures); hier wird nur verbucht und gerechnet.
 */

const H = CONFIG.hero;
export type Difficulty = keyof typeof H.difficulty;

/** Flags, mit denen die Goblins nach erfolgreicher Unterhandlung abziehen */
export const GOBLIN_GONE_FLAGS = ['goblins.parley_fled', 'goblins.parley_paid'] as const;

/** Alle Gruppen aller Regionen */
export function allGroups(): EncounterDef[] {
  return REGIONS.flatMap((r) => r.encounters ?? []);
}

export function groupDef(id: string): EncounterDef | undefined {
  for (const r of REGIONS) {
    const d = r.encounters?.find((e) => e.id === id);
    if (d) return d;
  }
  return undefined;
}

/** Gruppe mit Goblins (Lager, Wachstube, Bau, Krummzahns Halle) */
export function isGoblinGroup(def: EncounterDef): boolean {
  return def.monsters.some((m) => (CREATURE_MAP[m.monster]?.model ?? m.monster).startsWith('goblin'));
}

/** Die Goblins sind nach erfolgreicher Unterhandlung abgezogen */
export function goblinsGone(state: GameState): boolean {
  return GOBLIN_GONE_FLAGS.some((f) => isFlagSet(state, f));
}

/** Bereich des Baus/Lagers (m) */
export function homeRadiusOf(def: EncounterDef): number {
  return def.homeRadius ?? H.defaultHomeRadius;
}

/** Kann die Gruppe auf diese Weise gelöst werden? */
export function groupResolvableBy(def: EncounterDef, how: ResolveHow): boolean {
  return !!def.resolvedBy?.includes(how);
}

/** Gelöst und (noch) nicht wiedergekehrt */
export function groupDone(state: GameState, def: EncounterDef): boolean {
  const es = state.world.encounters[def.id];
  if (!es?.done) return false;
  if (def.respawnDays && es.day !== undefined && state.world.day - es.day >= def.respawnDays) return false;
  return true;
}

/**
 * Ist die Gruppe gerade in der Welt? Hinterhalt-Flag gesetzt, `when` erfüllt, nicht gelöst (außer `respawnDays`
 * sind vergangen), Goblin-Gruppen nicht nach erfolgreicher Unterhandlung (goblins.parley_fled / _paid).
 */
export function groupActive(state: GameState, def: EncounterDef): boolean {
  if (def.ambushFlag && !isFlagSet(state, def.ambushFlag)) return false;
  if (!evalAll(state, def.when)) return false;
  if (isGoblinGroup(def) && goblinsGone(state)) return false;
  return !groupDone(state, def);
}

/** Aktive Gruppen eines Bereichs */
export function activeGroups(state: GameState, areaId?: string): EncounterDef[] {
  return allGroups().filter((d) => (areaId === undefined || d.area === areaId) && groupActive(state, d));
}

/** Wiederkehrende Gruppen, deren Frist abgelaufen ist, wieder freigeben (z. B. beim Tageswechsel) */
export function refreshRespawns(state: GameState): string[] {
  const out: string[] = [];
  for (const def of allGroups()) {
    const es = state.world.encounters[def.id];
    if (es?.done && def.respawnDays && es.day !== undefined && state.world.day - es.day >= def.respawnDays) {
      state.world.encounters[def.id] = { done: false };
      out.push(def.id);
    }
  }
  return out;
}

/** Unterhandlung geführt (Dialog startet beim Betreten nicht erneut von selbst) */
export function markParley(state: GameState, id: string): void {
  const prev = state.world.encounters[id];
  state.world.encounters[id] = { ...(prev ?? { done: false }), parleyDone: true };
}

export type ResolveResult =
  | { ok: true; def: EncounterDef; how: ResolveHow; xp: XpGrant | null; effects: Effect[]; alsoResolved: string[] }
  | { ok: false; reason: string };

/**
 * Gruppe friedlich gelöst (SPEC_WELT §4.3): `world.encounters[id] = { done, outcome, day }`, EP (`xp` oder
 * EncounterDef.xp oder CONFIG.hero.xp.group), Effekte `onResolve` werden ZURÜCKGEGEBEN (Aufrufer führt sie aus –
 * applyEffects in src/systems/dialog.ts macht das für den Effekt 'resolveGroup' selbst).
 * Unterhandlung mit Goblins: alle übrigen Goblin-Gruppen gelten ebenfalls als gelöst (ohne EP/Effekte).
 */
export function resolveGroup(state: GameState, id: string, how: ResolveHow, xp?: number): ResolveResult {
  const def = groupDef(id);
  if (!def) return { ok: false, reason: `Unbekannte Gruppe: ${id}` };
  if (groupDone(state, def)) return { ok: false, reason: 'Diese Gefahr ist bereits gebannt.' };
  const prev = state.world.encounters[id];
  state.world.encounters[id] = { ...(prev?.parleyDone ? { parleyDone: true } : {}), done: true, outcome: how, day: state.world.day };
  const amount = xp ?? def.xp ?? H.xp.group;
  const grant = amount > 0 ? grantXp(state, amount, `${def.name}: ${HOW_LABEL[how]}`) : null;
  const alsoResolved: string[] = [];
  if (how === 'parley' && isGoblinGroup(def)) {
    for (const other of allGroups()) {
      if (other.id === id || !isGoblinGroup(other) || groupDone(state, other)) continue;
      state.world.encounters[other.id] = { ...(state.world.encounters[other.id] ?? {}), done: true, outcome: 'parley', day: state.world.day };
      alsoResolved.push(other.id);
    }
  }
  return { ok: true, def, how, xp: grant, effects: [...(def.onResolve ?? [])], alsoResolved };
}

/** Anzeige: wie eine Gruppe gelöst wurde */
export const HOW_LABEL: Record<ResolveHow, string> = {
  scare: 'vertrieben',
  calm: 'beruhigt',
  ward: 'gebannt',
  parley: 'Unterhandlung',
  rite: 'zur Ruhe gebettet',
};

// ───────────────────────────── Schaden & Bemerken ─────────────────────────────

/**
 * Leben, die eine Berührung kostet: touchDamage × Schwierigkeit × (1 − 0,08 × Schutz) × factor
 * (z. B. Standhaft 0,5) × Gift-Faktor (Zwerge 0,5 bei Spinnen). Mindestens 1 (außer Grundschaden 0).
 */
export function creatureDamage(state: GameState, creatureId: string, difficulty: Difficulty = 'normal', factor = 1): number {
  const c = CREATURE_MAP[creatureId];
  if (!c || c.touchDamage <= 0) return 0;
  let d = c.touchDamage * (H.difficulty[difficulty]?.damage ?? 1);
  d *= Math.max(0, 1 - H.protectionFactor * protectionOf(state));
  d *= Math.max(0, factor);
  if (c.touchEffect?.poison && hasPassive(state, 'dwarven_tough')) d *= H.dwarfPoisonFactor;
  return Math.max(1, Math.round(d));
}

/** Schadensfaktor der Fähigkeit Standhaft (für creatureDamage) */
export const STALWART_FACTOR: number = ABILITY_MAP.stalwart.power ?? 0.5;

export interface NoticeContext {
  sneaking?: boolean;
  running?: boolean;
  /** Nacht (wirkt nicht auf Untote) */
  night?: boolean;
  /** Spieler steht im Wald (Waldgänger) */
  inForest?: boolean;
  /** Lichtquelle an: Gegenstand (Laterne/Fackel → leichter zu sehen) oder Zauber „Licht“ (kein Aufschlag) */
  light?: 'item' | 'spell' | null;
  /** Fähigkeit Schatten aktiv */
  shadow?: boolean;
  /** Tarnmantel aktiv (und nicht rennend) → unsichtbar */
  camouflaged?: boolean;
  difficulty?: Difficulty;
  /** Bemerk-Radius der Gruppe (EncounterDef.noticeRadius) statt dem der Kreatur */
  groupRadius?: number;
}

/** Bemerk-Radius einer Kreatur für die Spielfigur (SPEC_WELT §4.1); 0 = unsichtbar */
export function noticeRadiusFor(state: GameState, creature: CreatureDef | string, ctx: NoticeContext = {}): number {
  const c = typeof creature === 'string' ? CREATURE_MAP[creature] : creature;
  if (!c) return 0;
  if (ctx.camouflaged && !ctx.running) return 0;
  const N = H.notice;
  let r = (ctx.groupRadius ?? c.noticeRadius) * (H.difficulty[ctx.difficulty ?? 'normal']?.notice ?? 1);
  if (ctx.sneaking) {
    let f: number = hasTalent(state, 'schleichen') ? N.sneakTalent : N.sneak;
    if (ctx.inForest && hasPassive(state, 'woodwalker')) f = Math.min(f, N.sneakWoodwalker);
    r *= f * (1 - equipmentTotals(state.inventory.equipment).stealth);
  }
  if (ctx.running) r *= N.run;
  if (ctx.night && c.kind !== 'undead') r *= N.night;
  if (hasPassive(state, 'keen_elf')) r *= N.keenElf;
  if (ctx.light === 'item') r *= N.light;
  if (ctx.shadow) r *= ABILITY_MAP.shadow.power ?? 0.2;
  return Math.max(0, Math.round(r * 100) / 100);
}

/** Name aus SPEC_WELT §4.3 – identisch mit resolveGroup */
export const resolveEncounter = resolveGroup;
