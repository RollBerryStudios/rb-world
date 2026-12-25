import { ITEM_MAP } from '../data/items';
import { QUEST_MAP } from '../data/quests';
import type { ObjectiveDef, QuestDef, QuestReward, QuestStageDef, QuestStatus } from '../data/types';
import { grantXp } from '../rules/hero';
import { isFlagSet, locationFlag, setFlag } from './conditions';
import { addItem, ownedCount } from './inventory';
import type { GameState, QuestState } from './state';
import { capacityOf } from './stats';

export interface QuestEvent {
  type: 'started' | 'updated' | 'completed' | 'failed';
  quest: string;
  /** Titel der Quest */
  title: string;
  /** Tagebuchtext der neuen Stufe bzw. des Endes */
  text: string;
  /** Nur bei completed/failed: vergebene Belohnung (Gold/Gegenstände/Flags/EP) */
  reward?: QuestReward;
  /** Nur bei completed/failed: tatsächlich vergebene Erfahrungspunkte */
  xp?: number;
  /** Durch diese Belohnung ist ein Stufenaufstieg bereit geworden */
  levelUpReady?: boolean;
}

const MAX_CASCADE = 64;

function stageDef(def: QuestDef, stageId: string): QuestStageDef | undefined {
  return def.stages.find((s) => s.id === stageId);
}

function stageIndex(def: QuestDef, stageId: string): number {
  return def.stages.findIndex((s) => s.id === stageId);
}

function journal(state: GameState, qs: QuestState, stage: string, text: string) {
  qs.journal.push({ stage, text, day: state.world.day, minute: state.world.minute });
}

export function questStatus(state: GameState, questId: string): QuestStatus {
  return state.quests[questId]?.status ?? 'notStarted';
}

function objectiveDone(state: GameState, o: ObjectiveDef): boolean {
  switch (o.type) {
    case 'flag':
      return isFlagSet(state, o.flag);
    case 'item':
      return ownedCount(state.inventory, o.item) >= o.count;
    case 'location': {
      const f = locationFlag(o.location);
      return isFlagSet(state, f) || (f !== `loc.${o.location}` && isFlagSet(state, `loc.${o.location}`));
    }
    case 'encounter':
      return state.world.encounters[o.encounter]?.done === true;
    default:
      return false;
  }
}

/** Startet eine Quest (ignoriert, wenn bereits gestartet). Journal + Kaskade. */
export function startQuest(state: GameState, questId: string): QuestEvent[] {
  const def = QUEST_MAP[questId];
  if (!def || def.stages.length === 0) return [];
  const existing = state.quests[questId];
  if (existing && existing.status !== 'notStarted') return [];
  const first = def.stages[0];
  const qs: QuestState = { status: 'active', stage: first.id, journal: [], rewardGranted: false, startedDay: state.world.day };
  journal(state, qs, first.id, first.journal);
  state.quests[questId] = qs;
  const events: QuestEvent[] = [{ type: 'started', quest: questId, title: def.title, text: first.journal }];
  return events.concat(updateQuests(state));
}

/**
 * Setzt die Stufe einer Quest (startet sie bei Bedarf). Abgeschlossene/gescheiterte Quests bleiben
 * unverändert; dieselbe Stufe erneut setzen ist wirkungslos. Danach Kaskade.
 */
export function setQuestStage(state: GameState, questId: string, stage: string): QuestEvent[] {
  const def = QUEST_MAP[questId];
  if (!def) return [];
  const sd = stageDef(def, stage);
  if (!sd) return [];
  const qs = state.quests[questId];
  if (qs && (qs.status === 'completed' || qs.status === 'failed')) return [];
  const events: QuestEvent[] = [];
  if (!qs || qs.status === 'notStarted') {
    const nq: QuestState = { status: 'active', stage: sd.id, journal: [], rewardGranted: false, startedDay: state.world.day };
    journal(state, nq, sd.id, sd.journal);
    state.quests[questId] = nq;
    events.push({ type: 'started', quest: questId, title: def.title, text: sd.journal });
  } else {
    if (qs.stage === sd.id) return [];
    qs.stage = sd.id;
    journal(state, qs, sd.id, sd.journal);
    events.push({ type: 'updated', quest: questId, title: def.title, text: sd.journal });
  }
  return events.concat(updateQuests(state));
}

/**
 * Schließt eine Quest mit einem Ende ab: Status aus dem Ende, Belohnung genau einmal
 * (Gegenstände notfalls mit Überladung, Erfahrungspunkte über grantXp). Weitere Aufrufe sind wirkungslos.
 */
export function completeQuest(state: GameState, questId: string, ending = 'default'): QuestEvent[] {
  const def = QUEST_MAP[questId];
  if (!def) return [];
  const end = def.endings[ending];
  if (!end) return [];
  const existing = state.quests[questId];
  if (existing && (existing.rewardGranted || existing.status === 'completed' || existing.status === 'failed')) return [];
  const qs: QuestState = existing ?? {
    status: 'notStarted',
    stage: def.stages[0]?.id ?? '',
    journal: [],
    rewardGranted: false,
    startedDay: state.world.day,
  };
  qs.status = end.status;
  qs.ending = ending;
  qs.rewardGranted = true;
  journal(state, qs, `end:${ending}`, end.journal);
  state.quests[questId] = qs;

  const r = end.reward;
  if (r) {
    if (r.gold && Number.isFinite(r.gold) && r.gold > 0) state.inventory.gold += Math.floor(r.gold);
    const cap = capacityOf(state);
    for (const it of r.items ?? []) {
      if (ITEM_MAP[it.id]) addItem(state.inventory, it.id, it.qty, cap, { force: true });
    }
    for (const f of r.flags ?? []) setFlag(state, f, true);
  }
  const ev: QuestEvent = { type: end.status === 'failed' ? 'failed' : 'completed', quest: questId, title: def.title, text: end.journal, reward: r };
  if (r?.xp && Number.isFinite(r.xp) && r.xp > 0) {
    const g = grantXp(state, r.xp, `Quest: ${def.title}`);
    ev.xp = g.gained;
    if (g.becameReady) ev.levelUpReady = true;
  }
  return [ev].concat(updateQuests(state));
}

/** Auto-Fortschritt aller aktiven Quests (Stufen mit next, deren Ziele erfüllt sind), kaskadierend. */
export function updateQuests(state: GameState): QuestEvent[] {
  const events: QuestEvent[] = [];
  for (let guard = 0; guard < MAX_CASCADE; guard++) {
    let changed = false;
    for (const questId of Object.keys(state.quests)) {
      const qs = state.quests[questId];
      if (qs.status !== 'active') continue;
      const def = QUEST_MAP[questId];
      if (!def) continue;
      const sd = stageDef(def, qs.stage);
      if (!sd) continue;
      if (!sd.next) {
        // letzte Stufe erfüllt → selbsttätiger Abschluss (falls vorgesehen)
        if (def.autoEnding && def.endings[def.autoEnding] && sd.objectives.every((o) => objectiveDone(state, o))) {
          events.push(...completeQuest(state, questId, def.autoEnding));
          changed = true;
        }
        continue;
      }
      const next = stageDef(def, sd.next);
      if (!next) continue;
      if (!sd.objectives.every((o) => objectiveDone(state, o))) continue;
      qs.stage = next.id;
      journal(state, qs, next.id, next.journal);
      events.push({ type: 'updated', quest: questId, title: def.title, text: next.journal });
      changed = true;
    }
    if (!changed) break;
  }
  return events;
}

/** Ziele der aktuellen Stufe mit Erfüllungsstand (Item-Ziele mit current/target). */
export function objectiveProgress(
  state: GameState,
  questId: string,
): { id: string; text: string; done: boolean; current?: number; target?: number }[] {
  const def = QUEST_MAP[questId];
  const qs = state.quests[questId];
  if (!def || !qs || qs.status === 'notStarted') return [];
  const sd = stageDef(def, qs.stage);
  if (!sd) return [];
  const finished = qs.status === 'completed';
  return sd.objectives.map((o) => {
    const done = finished || objectiveDone(state, o);
    if (o.type === 'item') {
      const have = ownedCount(state.inventory, o.item);
      return { id: o.id, text: o.text, done, current: finished ? o.count : Math.min(have, o.count), target: o.count };
    }
    return { id: o.id, text: o.text, done };
  });
}

/**
 * Titel der aktiven Quest, die den Gegenstand als Sammelziel hat. Gesperrt wird für die gesamte Dauer der
 * aktiven Quest (auch in späteren Stufen wie „abgeben“), damit die Aufgabe nicht versehentlich blockiert wird.
 */
export function questLockingItem(state: GameState, itemId: string): string | null {
  for (const questId of Object.keys(state.quests)) {
    const qs = state.quests[questId];
    if (qs.status !== 'active') continue;
    const def = QUEST_MAP[questId];
    if (!def) continue;
    if (stageIndex(def, qs.stage) < 0) continue;
    for (let i = 0; i < def.stages.length; i++) {
      if (def.stages[i].objectives.some((o) => o.type === 'item' && o.item === itemId)) return def.title;
    }
  }
  return null;
}

export function isItemQuestLocked(state: GameState, itemId: string): boolean {
  return questLockingItem(state, itemId) !== null;
}
