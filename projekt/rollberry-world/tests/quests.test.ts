import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ITEM_MAP } from '../src/data/items';
import { QUESTS, QUEST_MAP } from '../src/data/quests';
import { defaultAppearance } from '../src/data/races';
import type { ObjectiveDef, QuestDef } from '../src/data/types';
import { evalCondition, locationFlag } from '../src/systems/conditions';
import { addItem, countItem, isOverloaded, removeItem, usedSlots } from '../src/systems/inventory';
import { createNewGame } from '../src/systems/newgame';
import {
  completeQuest,
  isItemQuestLocked,
  objectiveProgress,
  questLockingItem,
  questStatus,
  setQuestStage,
  startQuest,
  updateQuests,
} from '../src/systems/quests';
import type { GameState } from '../src/systems/state';
import { capacityOf } from '../src/systems/stats';

const newGame = (): GameState =>
  createNewGame({ name: 'Quester', appearance: defaultAppearance('human', 'm'), outfitId: 'traveler', id: 'q', now: '2026-01-01T00:00:00.000Z' });
const snap = (s: GameState) => JSON.stringify(s);

const MAIN: QuestDef = {
  id: 'test_q_main',
  title: 'Die Testprobe',
  giver: 'aldric',
  summary: 'Eine Testquest.',
  stages: [
    { id: 'talk', journal: 'Sprich mit jemandem.', objectives: [{ id: 'o_talk', text: 'Reden', type: 'flag', flag: 'test.talked' }], next: 'gather' },
    { id: 'gather', journal: 'Sammle Mondkraut.', objectives: [{ id: 'o_herb', text: 'Mondkraut (3)', type: 'item', item: 'herb_moonwort', count: 3 }], next: 'visit' },
    { id: 'visit', journal: 'Besuche die Ruine.', objectives: [{ id: 'o_ruin', text: 'Alte Warte', type: 'location', location: 'loc.ruin' }], next: 'final' },
    { id: 'final', journal: 'Berichte.', objectives: [{ id: 'o_final', text: 'Bericht', type: 'flag', flag: 'test.final' }] },
  ],
  endings: {
    default: { title: 'Geschafft', journal: 'Alles erledigt.', status: 'completed', reward: { gold: 20, items: [{ id: 'potion_heal', qty: 2 }], flags: ['test.rewarded'] } },
    bad: { title: 'Versagt', journal: 'Leider gescheitert.', status: 'failed', reward: { gold: 5 } },
  },
};

const LOOP: QuestDef = {
  id: 'test_q_loop',
  title: 'Endlosschleife',
  giver: 'pip',
  summary: '',
  stages: [
    { id: 'a', journal: 'A', objectives: [], next: 'b' },
    { id: 'b', journal: 'B', objectives: [], next: 'a' },
  ],
  endings: { default: { title: 'x', journal: 'x', status: 'completed' } },
};

const PLAIN_LOC: QuestDef = {
  id: 'test_q_loc',
  title: 'Lichtung',
  giver: 'mirella',
  summary: '',
  stages: [
    { id: 'go', journal: 'Geh zur Lichtung.', objectives: [{ id: 'l', text: 'Lichtung', type: 'location', location: 'clearing' }], next: 'done' },
    { id: 'done', journal: 'Da.', objectives: [] },
  ],
  endings: { default: { title: 'x', journal: 'x', status: 'completed' } },
};

const added: string[] = [];
beforeEach(() => {
  for (const q of [MAIN, LOOP, PLAIN_LOC]) {
    QUEST_MAP[q.id] = q;
    added.push(q.id);
  }
});
afterEach(() => {
  for (const id of added.splice(0)) delete QUEST_MAP[id];
});

describe('startQuest', () => {
  it('startet mit erster Stufe, Journal mit Tag/Uhrzeit, Ereignis', () => {
    const s = newGame();
    s.world.day = 3;
    s.world.minute = 615;
    const ev = startQuest(s, MAIN.id);
    expect(ev).toEqual([{ type: 'started', quest: MAIN.id, title: 'Die Testprobe', text: 'Sprich mit jemandem.' }]);
    const q = s.quests[MAIN.id];
    expect(q).toMatchObject({ status: 'active', stage: 'talk', rewardGranted: false, startedDay: 3 });
    expect(q.journal).toEqual([{ stage: 'talk', text: 'Sprich mit jemandem.', day: 3, minute: 615 }]);
    expect(questStatus(s, MAIN.id)).toBe('active');
  });

  it('ist idempotent und ignoriert unbekannte Quests', () => {
    const s = newGame();
    startQuest(s, MAIN.id);
    const before = snap(s);
    expect(startQuest(s, MAIN.id)).toEqual([]);
    expect(startQuest(s, 'test_unknown')).toEqual([]);
    expect(snap(s)).toBe(before);
    completeQuest(s, MAIN.id);
    const after = snap(s);
    expect(startQuest(s, MAIN.id)).toEqual([]);
    expect(snap(s)).toBe(after);
  });

  it('Kaskade: vorher gesetzte Flags, gesammelte Gegenstände und besuchte Orte zählen sofort', () => {
    const s = newGame();
    s.world.flags['test.talked'] = true;
    s.world.flags['loc.ruin'] = true;
    addItem(s.inventory, 'herb_moonwort', 4, capacityOf(s));
    const ev = startQuest(s, MAIN.id);
    expect(ev.map((e) => e.type)).toEqual(['started', 'updated', 'updated', 'updated']);
    expect(ev.at(-1)!.text).toBe('Berichte.');
    expect(s.quests[MAIN.id].stage).toBe('final');
    expect(s.quests[MAIN.id].journal.map((j) => j.stage)).toEqual(['talk', 'gather', 'visit', 'final']);
  });

  it('Kaskade stoppt an der ersten unerfüllten Stufe', () => {
    const s = newGame();
    s.world.flags['test.talked'] = true;
    s.world.flags['loc.ruin'] = true;
    addItem(s.inventory, 'herb_moonwort', 2, capacityOf(s));
    startQuest(s, MAIN.id);
    expect(s.quests[MAIN.id].stage).toBe('gather');
    expect(objectiveProgress(s, MAIN.id)).toEqual([{ id: 'o_herb', text: 'Mondkraut (3)', done: false, current: 2, target: 3 }]);
    expect(updateQuests(s)).toEqual([]);
    addItem(s.inventory, 'herb_moonwort', 1, capacityOf(s));
    const ev = updateQuests(s);
    expect(ev.map((e) => [e.type, e.text])).toEqual([
      ['updated', 'Besuche die Ruine.'],
      ['updated', 'Berichte.'],
    ]);
  });
});

describe('Ziele & Fortschritt', () => {
  it('Item-Ziele: aktueller Bestand, current auf target begrenzt', () => {
    const s = newGame();
    startQuest(s, MAIN.id);
    expect(objectiveProgress(s, MAIN.id)).toEqual([{ id: 'o_talk', text: 'Reden', done: false }]);
    s.world.flags['test.talked'] = true;
    updateQuests(s);
    expect(objectiveProgress(s, MAIN.id)[0]).toMatchObject({ current: 0, target: 3, done: false });
    // Fortschritt hängt vom aktuellen Bestand ab (nicht von „jemals gefunden“)
    addItem(s.inventory, 'herb_moonwort', 2, capacityOf(s));
    expect(objectiveProgress(s, MAIN.id)[0]).toMatchObject({ current: 2, target: 3, done: false });
    removeItem(s.inventory, 'herb_moonwort', 1);
    expect(objectiveProgress(s, MAIN.id)[0]).toMatchObject({ current: 1 });
    expect(objectiveProgress(s, 'test_unknown')).toEqual([]);
    expect(objectiveProgress(newGame(), MAIN.id)).toEqual([]);
  });

  it('Orts-Ziele: loc.<id> bzw. ID mit Präfix', () => {
    expect(locationFlag('clearing')).toBe('loc.clearing');
    expect(locationFlag('loc.ruin')).toBe('loc.ruin');
    const s = newGame();
    startQuest(s, PLAIN_LOC.id);
    expect(s.quests[PLAIN_LOC.id].stage).toBe('go');
    s.world.flags['loc.clearing'] = true;
    updateQuests(s);
    expect(s.quests[PLAIN_LOC.id].stage).toBe('done');
    // Doppelpräfix wird ebenfalls akzeptiert (falls das Spiel loc.<LocationDef.id> wörtlich setzt)
    const t = newGame();
    t.world.flags['test.talked'] = true;
    addItem(t.inventory, 'herb_moonwort', 3, capacityOf(t));
    t.world.flags['loc.loc.ruin'] = true;
    startQuest(t, MAIN.id);
    expect(t.quests[MAIN.id].stage).toBe('final');
  });

  it('Kaskaden-Schutz gegen zyklische Stufen', () => {
    const s = newGame();
    const ev = startQuest(s, LOOP.id);
    expect(ev.length).toBeGreaterThan(1);
    expect(ev.length).toBeLessThan(200);
    expect(questStatus(s, LOOP.id)).toBe('active');
  });

  it('Bedingungen quest/status und quest/stage', () => {
    const s = newGame();
    expect(evalCondition(s, { quest: MAIN.id, status: 'notStarted' })).toBe(true);
    startQuest(s, MAIN.id);
    expect(evalCondition(s, { quest: MAIN.id, status: ['active', 'completed'] })).toBe(true);
    expect(evalCondition(s, { quest: MAIN.id, stage: 'talk' })).toBe(true);
    expect(evalCondition(s, { quest: MAIN.id, stage: ['gather', 'visit'] })).toBe(false);
    completeQuest(s, MAIN.id);
    expect(evalCondition(s, { quest: MAIN.id, stage: 'talk' })).toBe(false); // nur aktive Quests
    expect(evalCondition(s, { quest: MAIN.id, status: 'completed' })).toBe(true);
  });
});

describe('D&D: Begegnungsziele und Quest-EP', () => {
  const ENC: QuestDef = {
    id: 'test_q_enc',
    title: 'Wolfsjagd',
    giver: 'ida',
    summary: '',
    stages: [
      { id: 'hunt', journal: 'Jage die Wölfe.', objectives: [{ id: 'o_enc', text: 'Wölfe', type: 'encounter', encounter: 'enc.wolves_den' }], next: 'report' },
      { id: 'report', journal: 'Berichte.', objectives: [] },
    ],
    endings: {
      default: { title: 'Fertig', journal: 'Ida dankt dir.', status: 'completed', reward: { gold: 1, xp: 350 } },
      fail: { title: 'Nein', journal: 'Gescheitert.', status: 'failed', reward: { xp: 50 } },
    },
  };
  beforeEach(() => {
    QUEST_MAP[ENC.id] = ENC;
  });
  afterEach(() => {
    delete QUEST_MAP[ENC.id];
  });

  it('Gruppenziel ist erfüllt, sobald die Gruppe gelöst ist', () => {
    const s = newGame();
    startQuest(s, ENC.id);
    expect(objectiveProgress(s, ENC.id)[0].done).toBe(false);
    s.world.encounters['enc.wolves_den'] = { done: false };
    expect(updateQuests(s)).toEqual([]);
    s.world.encounters['enc.wolves_den'].done = true;
    expect(updateQuests(s).map((e) => e.type)).toEqual(['updated']);
    expect(s.quests[ENC.id].stage).toBe('report');
  });

  it('QuestReward.xp wird genau einmal vergeben und im Ereignis gemeldet (auch bei gescheitertem Ende)', () => {
    const s = newGame();
    const ev = completeQuest(s, ENC.id);
    expect(ev[0]).toMatchObject({ type: 'completed', xp: 350, levelUpReady: true });
    expect(s.character.hero.xp).toBe(350);
    expect(completeQuest(s, ENC.id)).toEqual([]);
    expect(s.character.hero.xp).toBe(350);
    const s2 = newGame();
    expect(completeQuest(s2, ENC.id, 'fail')[0]).toMatchObject({ type: 'failed', xp: 50 });
    expect(s2.character.hero.xp).toBe(50);
  });
});

describe('setQuestStage', () => {
  it('setzt Stufe mit Journal, startet bei Bedarf, ignoriert Ungültiges', () => {
    const s = newGame();
    const ev0 = setQuestStage(s, MAIN.id, 'visit');
    expect(ev0[0]).toMatchObject({ type: 'started', text: 'Besuche die Ruine.' });
    expect(s.quests[MAIN.id].stage).toBe('visit');
    expect(setQuestStage(s, MAIN.id, 'visit')).toEqual([]);
    expect(setQuestStage(s, MAIN.id, 'nonsense')).toEqual([]);
    expect(setQuestStage(s, 'test_unknown', 'x')).toEqual([]);
    const ev = setQuestStage(s, MAIN.id, 'talk');
    expect(ev).toEqual([{ type: 'updated', quest: MAIN.id, title: MAIN.title, text: 'Sprich mit jemandem.' }]);
    expect(s.quests[MAIN.id].journal.map((j) => j.stage)).toEqual(['visit', 'talk']);
    completeQuest(s, MAIN.id);
    const before = snap(s);
    expect(setQuestStage(s, MAIN.id, 'gather')).toEqual([]);
    expect(snap(s)).toBe(before);
  });

  it('setzt mit Kaskade fort', () => {
    const s = newGame();
    startQuest(s, MAIN.id);
    s.world.flags['loc.ruin'] = true;
    const ev = setQuestStage(s, MAIN.id, 'visit');
    expect(ev.map((e) => e.text)).toEqual(['Besuche die Ruine.', 'Berichte.']);
  });
});

describe('completeQuest', () => {
  it('vergibt die Belohnung genau einmal', () => {
    const s = newGame();
    startQuest(s, MAIN.id);
    const gold = s.inventory.gold;
    const ev = completeQuest(s, MAIN.id);
    expect(ev).toEqual([
      { type: 'completed', quest: MAIN.id, title: MAIN.title, text: 'Alles erledigt.', reward: MAIN.endings.default.reward },
    ]);
    expect(s.inventory.gold).toBe(gold + 20);
    expect(countItem(s.inventory, 'potion_heal')).toBe(2);
    expect(s.world.flags['test.rewarded']).toBe(true);
    expect(s.quests[MAIN.id]).toMatchObject({ status: 'completed', ending: 'default', rewardGranted: true });
    expect(s.quests[MAIN.id].journal.at(-1)).toMatchObject({ stage: 'end:default', text: 'Alles erledigt.' });
    const before = snap(s);
    expect(completeQuest(s, MAIN.id)).toEqual([]);
    expect(completeQuest(s, MAIN.id, 'bad')).toEqual([]);
    expect(snap(s)).toBe(before);
  });

  it('gescheitertes Ende setzt Status failed', () => {
    const s = newGame();
    startQuest(s, MAIN.id);
    const ev = completeQuest(s, MAIN.id, 'bad');
    expect(ev[0].type).toBe('failed');
    expect(questStatus(s, MAIN.id)).toBe('failed');
    expect(s.inventory.gold).toBe(65);
    expect(completeQuest(s, MAIN.id, 'default')).toEqual([]);
    expect(s.inventory.gold).toBe(65);
  });

  it('unbekanntes Ende / unbekannte Quest ändern nichts', () => {
    const s = newGame();
    startQuest(s, MAIN.id);
    const before = snap(s);
    expect(completeQuest(s, MAIN.id, 'weird')).toEqual([]);
    expect(completeQuest(s, 'test_unknown')).toEqual([]);
    expect(snap(s)).toBe(before);
  });

  it('Abschluss einer nicht gestarteten Quest ist möglich (Belohnung einmal)', () => {
    const s = newGame();
    completeQuest(s, MAIN.id);
    expect(questStatus(s, MAIN.id)).toBe('completed');
    expect(s.inventory.gold).toBe(80);
    completeQuest(s, MAIN.id);
    expect(s.inventory.gold).toBe(80);
  });

  it('Belohnungsgegenstände gehen nie verloren (Überladung)', () => {
    const s = newGame();
    addItem(s.inventory, 'shirt_plain', capacityOf(s) - usedSlots(s.inventory), Infinity, { force: true });
    startQuest(s, MAIN.id);
    completeQuest(s, MAIN.id);
    expect(countItem(s.inventory, 'potion_heal')).toBe(2);
    expect(isOverloaded(s)).toBe(true);
  });
});

describe('isItemQuestLocked', () => {
  it('gesperrt während der gesamten aktiven Quest (auch nach der Sammelstufe, z. B. beim Abgeben)', () => {
    const s = newGame();
    expect(isItemQuestLocked(s, 'herb_moonwort')).toBe(false);
    startQuest(s, MAIN.id); // Stufe talk – Mondkraut kommt später
    expect(isItemQuestLocked(s, 'herb_moonwort')).toBe(true);
    expect(questLockingItem(s, 'herb_moonwort')).toBe(MAIN.title);
    expect(isItemQuestLocked(s, 'bread')).toBe(false);
    setQuestStage(s, MAIN.id, 'visit'); // Sammelstufe liegt zurück – bleibt bis zum Abschluss gesperrt
    expect(isItemQuestLocked(s, 'herb_moonwort')).toBe(true);
    setQuestStage(s, MAIN.id, 'gather');
    expect(isItemQuestLocked(s, 'herb_moonwort')).toBe(true);
    completeQuest(s, MAIN.id);
    expect(isItemQuestLocked(s, 'herb_moonwort')).toBe(false);
  });
});

// ───────────────────────────── Echte Inhalte (falls vorhanden) ─────────────────────────────

const realQuests = () => QUESTS.filter((q) => !q.id.startsWith('test_'));

function satisfy(s: GameState, o: ObjectiveDef) {
  if (o.type === 'flag') s.world.flags[o.flag] = true;
  else if (o.type === 'location') s.world.flags[locationFlag(o.location)] = true;
  else if (o.type === 'item') {
    const have = countItem(s.inventory, o.item);
    if (have < o.count) addItem(s.inventory, o.item, o.count - have, Infinity, { force: true });
  }
}

describe('Echte Quests', () => {
  it.skipIf(realQuests().length === 0)('alle Quests: Struktur gültig, Stufen durchlaufbar, jedes Ende belohnt genau einmal', () => {
    for (const q of realQuests()) {
      expect(QUEST_MAP[q.id]).toBe(q);
      const ids = q.stages.map((st) => st.id);
      expect(new Set(ids).size, q.id).toBe(ids.length);
      for (const st of q.stages) {
        if (st.next) expect(ids, `${q.id}.${st.id}.next`).toContain(st.next);
        for (const o of st.objectives) if (o.type === 'item') expect(ITEM_MAP[o.item], `${q.id}:${o.item}`).toBeDefined();
      }
      for (const [key, end] of Object.entries(q.endings)) {
        for (const it of end.reward?.items ?? []) expect(ITEM_MAP[it.id], `${q.id}/${key}:${it.id}`).toBeDefined();
        const s = newGame();
        startQuest(s, q.id);
        // Stufen der Reihe nach erfüllen, solange es automatische Übergänge gibt
        for (let i = 0; i < q.stages.length; i++) {
          const cur = q.stages.find((st) => st.id === s.quests[q.id].stage)!;
          if (!cur.next) break;
          for (const o of cur.objectives) satisfy(s, o);
          updateQuests(s);
        }
        const gold = s.inventory.gold;
        const ev = completeQuest(s, q.id, key);
        expect(ev[0]?.type, `${q.id}/${key}`).toBe(end.status);
        expect(s.inventory.gold).toBe(gold + (end.reward?.gold ?? 0));
        for (const f of end.reward?.flags ?? []) expect(s.world.flags[f]).toBeTruthy();
        expect(completeQuest(s, q.id, key)).toEqual([]);
        expect(s.inventory.gold).toBe(gold + (end.reward?.gold ?? 0));
      }
    }
  });

  it.skipIf(!QUEST_MAP['q_mead'])('q_mead: Ablauf über Flags und Radbeschlag', () => {
    const q = QUEST_MAP['q_mead'];
    expect(q.stages.map((st) => st.id)).toEqual(['ask_ida', 'get_fitting', 'bring_fitting', 'deliver_barrel']);
    const s = newGame();
    startQuest(s, 'q_mead');
    expect(s.quests.q_mead.stage).toBe('ask_ida');
    s.world.flags['q_mead.ida_talked'] = true;
    updateQuests(s);
    expect(s.quests.q_mead.stage).toBe('get_fitting');
    expect(isItemQuestLocked(s, 'wheel_fitting')).toBe(true);
    addItem(s.inventory, 'wheel_fitting', 1, capacityOf(s));
    updateQuests(s);
    expect(s.quests.q_mead.stage).toBe('bring_fitting');
    s.world.flags['q_mead.fitting_delivered'] = true;
    updateQuests(s);
    expect(s.quests.q_mead.stage).toBe('deliver_barrel');
    const gold = s.inventory.gold;
    completeQuest(s, 'q_mead', 'delivered');
    expect(questStatus(s, 'q_mead')).toBe('completed');
    expect(s.inventory.gold).toBe(gold + 35);
    expect(s.world.flags['tavern.regular']).toBeTruthy();
  });

  it.skipIf(!QUEST_MAP['q_mead'] || !QUEST_MAP['q_mead'].endings.sold)('q_mead: Verkauf an Oswin scheitert die Quest', () => {
    const s = newGame();
    startQuest(s, 'q_mead');
    const gold = s.inventory.gold;
    completeQuest(s, 'q_mead', 'sold');
    expect(questStatus(s, 'q_mead')).toBe('failed');
    expect(s.inventory.gold).toBe(gold + 70);
    expect(s.world.flags['berthold.angry']).toBeTruthy();
  });

  it.skipIf(!QUEST_MAP['q_moonwort'])('q_moonwort: bereits gesammeltes Mondkraut zählt sofort; Kraut ist während des Sammelns gesperrt', () => {
    const s = newGame();
    addItem(s.inventory, 'herb_moonwort', 2, capacityOf(s));
    startQuest(s, 'q_moonwort');
    expect(s.quests.q_moonwort.stage).toBe('collect');
    expect(objectiveProgress(s, 'q_moonwort')[0]).toMatchObject({ current: 2, target: 5 });
    expect(isItemQuestLocked(s, 'herb_moonwort')).toBe(true);
    const t = newGame();
    addItem(t.inventory, 'herb_moonwort', 5, capacityOf(t));
    startQuest(t, 'q_moonwort');
    expect(t.quests.q_moonwort.stage).toBe('return');
  });

  it.skipIf(!QUEST_MAP['q_ruin'])('q_ruin: Amulett schon vor Questbeginn → springt zu decide', () => {
    const s = newGame();
    for (const f of ['loc.ruin', 'ruin.tablet_read', 'ruin.seal_open']) s.world.flags[f] = true;
    addItem(s.inventory, 'amulet_star', 1, capacityOf(s));
    startQuest(s, 'q_ruin');
    expect(s.quests.q_ruin.stage).toBe('decide');
  });
});
