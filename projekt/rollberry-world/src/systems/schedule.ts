import type { NpcDef, ScheduleEntry } from '../data/types';

export const MINUTES_PER_DAY = 1440;

/** Minute auf [0, 1440) normalisieren (auch negative / > 1 Tag / Bruchteile). */
export function normalizeMinute(minute: number): number {
  if (!Number.isFinite(minute)) return 0;
  const m = minute % MINUTES_PER_DAY;
  return m < 0 ? m + MINUTES_PER_DAY : m;
}

/** Indizes der Einträge, stabil nach `at` sortiert (Tagesplan muss in den Daten nicht sortiert sein). */
function sortedIndices(schedule: readonly ScheduleEntry[]): number[] {
  return schedule.map((_, i) => i).sort((a, b) => schedule[a].at - schedule[b].at || a - b);
}

/**
 * Aktiver Tagesplan-Eintrag: letzter Eintrag mit `at ≤ minute` (zyklisch – vor dem ersten Eintrag des Tages
 * gilt der letzte des Vortags). Bei gleichem `at` gewinnt der spätere Eintrag. `index` bezieht sich auf
 * `npc.schedule`.
 *
 * Einträge mit Bedingung (`when`) zählen nur, wenn `applies` sie zulässt – ohne Angabe gilt allein der feste
 * Tagesplan. Die Engine übergibt die Auswertung gegen den Spielstand.
 */
export function activeEntry(
  npc: NpcDef,
  minuteOfDay: number,
  applies: (e: ScheduleEntry) => boolean = (e) => !e.when,
): { entry: ScheduleEntry; index: number } {
  const sch = npc.schedule;
  if (sch.length === 0) throw new Error(`NPC ${npc.id} hat keinen Tagesplan`);
  const m = normalizeMinute(minuteOfDay);
  let order = sortedIndices(sch).filter((i) => applies(sch[i]));
  // ein Tagesplan nur aus bedingten Einträgen, von denen keiner gilt: auf alle Einträge zurückfallen
  if (order.length === 0) order = sortedIndices(sch);
  let idx = order[order.length - 1];
  for (const i of order) {
    if (normalizeMinute(sch[i].at) <= m) idx = i;
    else break;
  }
  return { entry: sch[idx], index: idx };
}

/**
 * Minute des Tages [0, 1440), zu der der nächste Eintrag beginnt (streng nach `minute`, zyklisch).
 * Bei nur einem Eintrag ist das dessen eigener Beginn (am nächsten Tag).
 */
export function nextChangeMinute(npc: NpcDef, minute: number): number {
  const sch = npc.schedule;
  if (sch.length === 0) throw new Error(`NPC ${npc.id} hat keinen Tagesplan`);
  const m = normalizeMinute(minute);
  let best = Infinity;
  let first = Infinity;
  for (const e of sch) {
    const at = normalizeMinute(e.at);
    if (at > m && at < best) best = at;
    if (at < first) first = at;
  }
  return best !== Infinity ? best : first;
}

/** Minuten bis zum nächsten Wechsel (0 < x ≤ 1440). */
export function minutesUntilNextChange(npc: NpcDef, minute: number): number {
  const m = normalizeMinute(minute);
  const next = nextChangeMinute(npc, m);
  const d = next - m;
  return d > 0 ? d : d + MINUTES_PER_DAY;
}

/** Alle in einem Tagesplan referenzierten Navigationsknoten (inkl. `wander`), ohne Duplikate. */
export function scheduleNodeIds(npc: NpcDef): string[] {
  const out = new Set<string>();
  for (const e of npc.schedule) {
    out.add(e.node);
    for (const w of e.wander ?? []) out.add(w);
  }
  return [...out];
}
