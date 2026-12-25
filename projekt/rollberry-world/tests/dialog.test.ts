import { atWork } from './helpers/scene';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { DIALOGS, DIALOG_MAP } from '../src/data/dialogs';
import { ITEM_MAP } from '../src/data/items';
import { MERCHANT_MAP } from '../src/data/merchants';
import { NPC_MAP } from '../src/data/npcs';
import { QUEST_MAP } from '../src/data/quests';
import { RACES, defaultAppearance } from '../src/data/races';
import type { Condition, DialogDef, Effect, QuestDef, RaceId, ServiceKind } from '../src/data/types';
import { evalCondition } from '../src/systems/conditions';
import {
  END_OPTION_INDEX,
  applyEffects,
  chooseOption,
  formatText,
  performService,
  startDialog,
  type DialogServices,
  type DialogView,
} from '../src/systems/dialog';
import { addItem, countItem, isOverloaded, usedSlots } from '../src/systems/inventory';
import { createNewGame } from '../src/systems/newgame';
import { updateQuests, type QuestEvent } from '../src/systems/quests';
import { advanceTime } from '../src/systems/time';
import { buy } from '../src/systems/trade';
import type { GameState } from '../src/systems/state';
import { capacityOf, computeStats } from '../src/systems/stats';
import { REGIONS } from '../src/data/world';

const newGame = (race: RaceId = 'human'): GameState =>
  createNewGame({ name: 'Alrik', appearance: defaultAppearance(race, 'm'), outfitId: 'traveler', id: 'd', now: '2026-01-01T00:00:00.000Z' });
const snap = (s: GameState) => JSON.stringify(s);

function mockSvc(state?: GameState) {
  const calls = {
    openTrade: [] as string[],
    service: [] as { kind: ServiceKind; cost: number; goldAtCall: number }[],
    notify: [] as string[],
    sound: [] as string[],
    questEvents: [] as QuestEvent[][],
    itemsGained: [] as [string, number][],
  };
  const svc: DialogServices = {
    openTrade: (m) => calls.openTrade.push(m),
    service: (kind, cost) => calls.service.push({ kind, cost, goldAtCall: state ? state.inventory.gold : NaN }),
    notify: (t) => calls.notify.push(t),
    sound: (id) => calls.sound.push(id),
    questEvents: (e) => calls.questEvents.push(e),
    itemsGained: (i, q) => calls.itemsGained.push([i, q]),
  };
  return { svc, calls };
}

const DQ: QuestDef = {
  id: 'test_dq',
  title: 'Der Beschlag',
  giver: 'berthold',
  summary: '',
  stages: [
    { id: 'fetch', journal: 'Hol den Beschlag.', objectives: [{ id: 'f', text: 'Beschlag', type: 'item', item: 'wheel_fitting', count: 1 }], next: 'bring' },
    { id: 'bring', journal: 'Bring ihn Berthold.', objectives: [{ id: 'b', text: 'Abgeben', type: 'flag', flag: 'test.dq_delivered' }] },
  ],
  endings: { default: { title: 'Erledigt', journal: 'Berthold ist zufrieden.', status: 'completed', reward: { gold: 10, items: [{ id: 'mead', qty: 1 }] } } },
};

const DLG: DialogDef = {
  id: 'test_dlg',
  npc: 'berthold',
  entries: [
    { when: [{ notFlag: 'met.berthold' }], node: 'first' },
    { when: [{ flag: 'test.angry' }], node: 'angry' },
    { node: 'greet' },
  ],
  nodes: {
    first: {
      text: [
        { when: [{ flag: 'met.berthold' }], text: 'FALSCH: schon bekannt' },
        { text: 'Willkommen, {player} ({race})! Ich bin {npc}. Du hast {gold} Gold.' },
      ],
      effects: [{ type: 'setFlag', flag: 'test.first_seen' }],
      options: [
        { text: 'Wer bist du, {npc}?', conditions: [{ notFlag: 'met.berthold' }], goto: 'greet' },
        { text: 'Tschüss.' },
      ],
    },
    greet: {
      text: [{ when: [{ visited: 'test_dlg.first' }], text: 'Schön, dich wiederzusehen.' }, { text: 'Hallo.' }],
      options: [
        { text: 'Gerücht', once: true, effects: [{ type: 'giveGold', amount: 5 }], goto: 'greet' },
        { text: 'Geheimnis', conditions: [{ flag: 'test.secret' }], goto: 'end' },
        {
          text: 'Zimmer (10 Gold)',
          requires: [{ cond: { gold: 10 }, reason: 'Nicht genug Gold' }],
          effects: [{ type: 'setFlag', flag: 'tavern.room_rented' }, { type: 'service', service: 'rest', cost: 10 }],
        },
        { text: 'Heilen (15 Gold)', requires: [{ cond: { gold: 15 }, reason: 'Nicht genug Gold' }], effects: [{ type: 'service', service: 'heal', cost: 15 }], goto: 'greet' },
        { text: 'Handeln', effects: [{ type: 'openTrade', merchant: 'merchant.tavern' }], goto: 'greet' },
        { text: 'Auftrag', conditions: [{ quest: 'test_dq', status: 'notStarted' }], effects: [{ type: 'startQuest', quest: 'test_dq' }], goto: 'greet' },
        {
          text: 'Beschlag abgeben',
          conditions: [{ quest: 'test_dq', stage: 'bring' }],
          requires: [{ cond: { hasItem: 'wheel_fitting' }, reason: 'Du hast den Beschlag nicht.' }],
          effects: [{ type: 'takeItem', item: 'wheel_fitting' }, { type: 'setFlag', flag: 'test.dq_delivered' }],
          goto: 'thanks',
        },
        { text: 'Zwergenrabatt?', conditions: [{ race: ['dwarf'] }], goto: 'end' },
        { text: 'Auf Wiedersehen.', goto: 'end' },
      ],
    },
    thanks: { text: 'Danke, {player}!', effects: [{ type: 'completeQuest', quest: 'test_dq' }], options: [{ text: 'Gern geschehen.' }] },
    angry: { text: 'Raus hier!', options: [] },
    tradeNode: { text: 'Hier.', effects: [{ type: 'openTrade', merchant: 'merchant.tavern' }], options: [{ text: 'x' }] },
  },
};

beforeEach(() => {
  QUEST_MAP[DQ.id] = DQ;
  DIALOG_MAP[DLG.id] = DLG;
});
afterEach(() => {
  delete QUEST_MAP[DQ.id];
  delete DIALOG_MAP[DLG.id];
});

const opt = (v: DialogView, text: string) => v.options.find((o) => o.text.startsWith(text));

describe('Einstieg & Text', () => {
  it('erstes Gespräch: Einstieg ohne met, Platzhalter, Knoten-Effekte, visited; met danach gesetzt', () => {
    const s = newGame('dwarf');
    const { svc } = mockSvc(s);
    const v = startDialog(s, 'test_dlg', svc);
    expect(v.nodeId).toBe('first');
    expect(v.npcId).toBe('berthold');
    expect(v.ended).toBe(false);
    expect(v.text).toBe(`Willkommen, Alrik (Zwerg)! Ich bin ${NPC_MAP.berthold.name}. Du hast ${CONFIG.startGold} Gold.`);
    expect(v.options.map((o) => o.text)).toEqual([`Wer bist du, ${NPC_MAP.berthold.name}?`, 'Tschüss.']);
    expect(s.world.flags['met.berthold']).toBe(true);
    expect(s.world.flags['test.first_seen']).toBe(true);
    expect(s.dialog.visited).toEqual(['test_dlg.first']);
    // Die im ersten Gespräch angebotene Option bleibt wählbar, obwohl met jetzt gesetzt ist
    const v2 = chooseOption(s, v, 0, svc);
    expect(v2.nodeId).toBe('greet');
    expect(v2.text).toBe('Schön, dich wiederzusehen.');
    expect(s.dialog.visited).toEqual(['test_dlg.first', 'test_dlg.greet']);
  });

  it('ungültige Wahl im ersten Gespräch ändert nichts und behält die Erstansicht', () => {
    const s = newGame();
    const { svc } = mockSvc(s);
    const v = startDialog(s, 'test_dlg', svc);
    expect(v.firstMeeting).toBe(true);
    const before = snap(s);
    const again = chooseOption(s, v, 7, svc);
    expect(snap(s)).toBe(before);
    expect(again.nodeId).toBe('first');
    expect(again.firstMeeting).toBe(true);
    expect(again.text).toBe(v.text);
    expect(again.options).toEqual(v.options);
    expect(chooseOption(s, again, 0, svc).nodeId).toBe('greet');
  });

  it('zweites Gespräch beginnt mit dem nächsten passenden Einstieg', () => {
    const s = newGame();
    const { svc } = mockSvc(s);
    chooseOption(s, startDialog(s, 'test_dlg', svc), 1, svc);
    const v = startDialog(s, 'test_dlg', svc);
    expect(v.nodeId).toBe('greet');
    s.world.flags['test.angry'] = true;
    expect(startDialog(s, 'test_dlg', svc).nodeId).toBe('angry');
  });

  it('Textvariante ohne passendes when → letzte Variante; formatText', () => {
    const s = newGame('high_elf');
    s.world.flags['met.berthold'] = true;
    const v = startDialog(s, 'test_dlg', mockSvc(s).svc);
    expect(v.text).toBe('Hallo.');
    expect(formatText(s, '{player}/{race}/{npc}/{gold}/{unknown}', 'mirella')).toBe(
      `Alrik/${RACES.find((r) => r.id === 'high_elf')!.name}/${NPC_MAP.mirella.name}/${CONFIG.startGold}/{unknown}`,
    );
    expect(formatText(s, '{npc}', 'nobody')).toBe('nobody');
  });

  it('unbekannter Dialog → beendete Ansicht', () => {
    const s = newGame();
    const v = startDialog(s, 'dlg.nobody', mockSvc(s).svc);
    expect(v.ended).toBe(true);
    expect(v.options).toEqual([]);
  });
});

describe('Optionen', () => {
  function atGreet(race: RaceId = 'human') {
    const s = newGame(race);
    s.world.flags['met.berthold'] = true;
    const m = mockSvc(s);
    const v = startDialog(s, 'test_dlg', m.svc);
    expect(v.nodeId).toBe('greet');
    return { s, v, ...m };
  }

  it('conditions verbergen, requires sperren mit Grund', () => {
    const { s, v } = atGreet();
    expect(opt(v, 'Geheimnis')).toBeUndefined();
    expect(opt(v, 'Zwergenrabatt')).toBeUndefined();
    expect(opt(v, 'Zimmer')).toMatchObject({ index: 2, enabled: true });
    s.inventory.gold = 12;
    const v2 = startDialog(s, 'test_dlg', mockSvc(s).svc);
    expect(opt(v2, 'Zimmer')).toMatchObject({ enabled: true });
    expect(opt(v2, 'Heilen')).toEqual({ index: 3, text: 'Heilen (15 Gold)', enabled: false, reason: 'Nicht genug Gold' });
    const { v: vd } = atGreet('dwarf');
    expect(opt(vd, 'Zwergenrabatt')).toBeDefined();
  });

  it('gesperrte oder verborgene Optionen können nicht gewählt werden (keine Änderung)', () => {
    const { s, v, svc, calls } = atGreet();
    s.inventory.gold = 3;
    const before = snap(s);
    const v1 = chooseOption(s, v, 3, svc); // Heilen – gesperrt
    expect(v1.nodeId).toBe('greet');
    expect(v1.ended).toBe(false);
    expect(calls.notify).toEqual(['Nicht genug Gold']);
    expect(calls.service).toEqual([]);
    expect(chooseOption(s, v, 1, svc).nodeId).toBe('greet'); // verborgen
    expect(chooseOption(s, v, 99, svc).nodeId).toBe('greet');
    expect(chooseOption(s, v, NaN, svc).nodeId).toBe('greet');
    expect(chooseOption(s, v, 1.5, svc).nodeId).toBe('greet');
    expect(snap(s)).toBe(before);
  });

  it('once-Optionen werden gemerkt und können nur einmal gewählt werden', () => {
    const { s, v, svc } = atGreet();
    const gold = s.inventory.gold;
    const v1 = chooseOption(s, v, 0, svc);
    expect(s.inventory.gold).toBe(gold + 5);
    expect(s.dialog.chosen).toEqual(['test_dlg.greet#0']);
    expect(opt(v1, 'Gerücht')).toBeUndefined();
    // Doppelklick mit der alten Ansicht
    chooseOption(s, v, 0, svc);
    expect(s.inventory.gold).toBe(gold + 5);
    expect(s.dialog.chosen).toEqual(['test_dlg.greet#0']);
    // auch in neuen Gesprächen verborgen
    expect(opt(startDialog(s, 'test_dlg', svc), 'Gerücht')).toBeUndefined();
  });

  it('service: Gold wird vor dem Aufruf abgezogen; fehlendes goto beendet', () => {
    const { s, v, svc, calls } = atGreet();
    const gold = s.inventory.gold;
    const v1 = chooseOption(s, v, 2, svc);
    expect(calls.service).toEqual([{ kind: 'rest', cost: 10, goldAtCall: gold - 10 }]);
    expect(s.inventory.gold).toBe(gold - 10);
    expect(s.world.flags['tavern.room_rented']).toBe(true);
    expect(v1.ended).toBe(true);
    const v2 = startDialog(s, 'test_dlg', svc);
    chooseOption(s, v2, 3, svc);
    expect(calls.service[1]).toEqual({ kind: 'heal', cost: 15, goldAtCall: gold - 25 });
  });

  it('openTrade beendet den Dialog und öffnet den Handel', () => {
    const { s, v, svc, calls } = atGreet();
    const v1 = chooseOption(s, v, 4, svc);
    expect(calls.openTrade).toEqual(['merchant.tavern']);
    expect(v1.ended).toBe(true);
  });

  it('Knoten ohne wählbare Option bekommt „Gespräch beenden“', () => {
    const s = newGame();
    s.world.flags['met.berthold'] = true;
    s.world.flags['test.angry'] = true;
    const { svc } = mockSvc(s);
    const v = startDialog(s, 'test_dlg', svc);
    expect(v.options).toEqual([{ index: END_OPTION_INDEX, text: '(Gespräch beenden)', enabled: true }]);
    const end = chooseOption(s, v, END_OPTION_INDEX, svc);
    expect(end.ended).toBe(true);
    expect(chooseOption(s, end, 0, svc)).toBe(end);
  });

  it('Quest-Ablauf im Dialog: Start, Abgabe (takeItem), Abschluss mit Belohnung, Ereignisse weitergereicht', () => {
    const { s, v, svc, calls } = atGreet();
    const v1 = chooseOption(s, v, 5, svc);
    expect(calls.questEvents).toEqual([[{ type: 'started', quest: 'test_dq', title: 'Der Beschlag', text: 'Hol den Beschlag.' }]]);
    expect(opt(v1, 'Auftrag')).toBeUndefined();
    expect(opt(v1, 'Beschlag abgeben')).toBeUndefined(); // noch Stufe fetch
    // Spieler findet den Beschlag (Spiel ruft updateQuests nach dem Aufheben)
    addItem(s.inventory, 'wheel_fitting', 1, capacityOf(s));
    applyEffects(s, [], svc);
    expect(calls.questEvents[1]).toEqual([{ type: 'updated', quest: 'test_dq', title: 'Der Beschlag', text: 'Bring ihn Berthold.' }]);
    const v2 = startDialog(s, 'test_dlg', svc);
    expect(opt(v2, 'Beschlag abgeben')).toMatchObject({ enabled: true });
    const gold = s.inventory.gold;
    const v3 = chooseOption(s, v2, 6, svc);
    expect(v3.nodeId).toBe('thanks');
    expect(v3.text).toBe('Danke, Alrik!');
    expect(countItem(s.inventory, 'wheel_fitting')).toBe(0);
    expect(s.quests.test_dq).toMatchObject({ status: 'completed', rewardGranted: true });
    expect(s.inventory.gold).toBe(gold + 10);
    expect(countItem(s.inventory, 'mead')).toBe(1);
    expect(calls.itemsGained).toContainEqual(['mead', 1]);
    expect(calls.questEvents.at(-1)![0]).toMatchObject({ type: 'completed', quest: 'test_dq' });
    // Knoten erneut betreten vergibt nichts doppelt
    chooseOption(s, { ...v3, nodeId: 'thanks' }, 0, svc);
    expect(s.inventory.gold).toBe(gold + 10);
  });

  it('Abgabe-Option ohne Gegenstand ist gesperrt', () => {
    const { s, svc } = atGreet();
    s.quests.test_dq = { status: 'active', stage: 'bring', journal: [], rewardGranted: false, startedDay: 1 };
    const v = startDialog(s, 'test_dlg', svc);
    expect(opt(v, 'Beschlag abgeben')).toMatchObject({ enabled: false, reason: 'Du hast den Beschlag nicht.' });
    const before = snap(s);
    chooseOption(s, v, 6, svc);
    expect(snap(s)).toBe(before);
  });

  it('openTrade als Knoten-Effekt beendet ebenfalls', () => {
    const s = newGame();
    const { svc, calls } = mockSvc(s);
    s.world.flags['met.berthold'] = true;
    const fake: DialogView = { dialogId: 'test_dlg', npcId: 'berthold', nodeId: 'greet', text: '', options: [], ended: false };
    DLG.nodes.greet.options.push({ text: 'Zum Handel', goto: 'tradeNode' });
    try {
      const v = chooseOption(s, fake, DLG.nodes.greet.options.length - 1, svc);
      expect(v.ended).toBe(true);
      expect(calls.openTrade).toEqual(['merchant.tavern']);
    } finally {
      DLG.nodes.greet.options.pop();
    }
  });
});

describe('applyEffects', () => {
  it('alle Effekttypen', () => {
    const s = newGame();
    const { svc, calls } = mockSvc(s);
    s.world.flags['old'] = 1;
    const effects: Effect[] = [
      { type: 'setFlag', flag: 'a' },
      { type: 'setFlag', flag: 'b', value: 'x' },
      { type: 'clearFlag', flag: 'old' },
      { type: 'giveItem', item: 'iron_ingot', qty: 3 },
      { type: 'giveItem', item: 'apple' },
      { type: 'takeItem', item: 'bread', qty: 2 },
      { type: 'giveGold', amount: 7 },
      { type: 'takeGold', amount: 2 },
      { type: 'notify', text: 'Hallo {player}' },
      { type: 'sound', id: 'bell' },
      { type: 'setCurse', value: true },
    ];
    applyEffects(s, effects, svc, 'berthold');
    expect(s.world.flags).toMatchObject({ a: true, b: 'x' });
    expect(s.world.flags.old).toBeUndefined();
    expect(countItem(s.inventory, 'iron_ingot')).toBe(3);
    expect(countItem(s.inventory, 'apple')).toBe(1);
    expect(countItem(s.inventory, 'bread')).toBe(0);
    expect(s.inventory.gold).toBe(CONFIG.startGold + 5);
    expect(s.player.cursed).toBe(true);
    expect(calls.itemsGained).toEqual([['iron_ingot', 3], ['apple', 1]]);
    expect(calls.notify).toContain('Hallo Alrik');
    expect(calls.sound).toContain('bell');
    applyEffects(s, [{ type: 'setCurse', value: false }], svc);
    expect(s.player.cursed).toBe(false);
  });

  it('takeGold/takeItem/service nur, wenn möglich', () => {
    const s = newGame();
    const { svc, calls } = mockSvc(s);
    s.inventory.gold = 5;
    const before = snap(s);
    applyEffects(s, [{ type: 'takeGold', amount: 6 }, { type: 'takeItem', item: 'sword_long' }, { type: 'takeItem', item: 'bread', qty: 3 }, { type: 'service', service: 'heal', cost: 6 }], svc);
    expect(snap(s)).toBe(before);
    expect(calls.service).toEqual([]);
    expect(calls.notify.length).toBe(4);
  });

  it('takeItem nimmt notfalls Ausgerüstetes', () => {
    const s = newGame();
    applyEffects(s, [{ type: 'takeItem', item: 'staff_oak' }], mockSvc(s).svc);
    expect(s.inventory.equipment.mainHand).toBeUndefined();
  });

  it('giveItem überlädt notfalls (Belohnungen gehen nie verloren)', () => {
    const s = newGame();
    addItem(s.inventory, 'shirt_plain', capacityOf(s) - usedSlots(s.inventory), Infinity, { force: true });
    applyEffects(s, [{ type: 'giveItem', item: 'sword_short' }], mockSvc(s).svc);
    expect(countItem(s.inventory, 'sword_short')).toBe(1);
    expect(isOverloaded(s)).toBe(true);
  });

  it('service mit Kosten 0 ist kostenlos', () => {
    const s = newGame();
    const { svc, calls } = mockSvc(s);
    s.inventory.gold = 0;
    applyEffects(s, [{ type: 'service', service: 'cure', cost: 0 }], svc);
    expect(calls.service).toEqual([{ kind: 'cure', cost: 0, goldAtCall: 0 }]);
  });

  it('updateQuests nach Effekten: Ereignisse gesammelt in einem Aufruf', () => {
    const s = newGame();
    const { svc, calls } = mockSvc(s);
    applyEffects(s, [{ type: 'giveItem', item: 'wheel_fitting' }, { type: 'startQuest', quest: 'test_dq' }], svc);
    expect(calls.questEvents.length).toBe(1);
    expect(calls.questEvents[0].map((e) => e.type)).toEqual(['started', 'updated']);
    applyEffects(s, [{ type: 'setStage', quest: 'test_dq', stage: 'fetch' }], svc);
    // fetch ist sofort wieder erfüllt → zurück zu bring
    expect(calls.questEvents[1].map((e) => e.text)).toEqual(['Hol den Beschlag.', 'Bring ihn Berthold.']);
    applyEffects(s, [{ type: 'completeQuest', quest: 'test_dq' }], svc);
    expect(s.quests.test_dq.status).toBe('completed');
    applyEffects(s, [], svc);
    expect(calls.questEvents.length).toBe(3);
  });

  it('performService: rest schläft bis 7:00 (volles Leben und Ausdauer), löscht Zimmerflag; heal/cure', () => {
    const s = newGame();
    s.player.hp = 3;
    s.player.stamina = 1;
    s.world.flags['tavern.room_rented'] = true;
    s.world.minute = 22 * 60;
    const r = performService(s, 'rest');
    expect(r.daysPassed).toBe(1);
    expect(s.world.minute).toBe(CONFIG.time.wakeMinute);
    const st = computeStats(s);
    expect(s.player.hp).toBe(st.maxHp);
    expect(s.player.stamina).toBe(st.maxStamina);
    expect(s.world.flags['tavern.room_rented']).toBeUndefined();
    s.player.hp = 1;
    performService(s, 'heal');
    expect(s.player.hp).toBe(st.maxHp);
    s.player.cursed = true;
    performService(s, 'cure');
    expect(s.player.cursed).toBe(false);
  });
});

describe('Bedingungen (über Dialoge sichtbar)', () => {
  it('hour, any/all/not, hpBelowMax, cursed, visited', () => {
    const s = newGame();
    s.world.minute = 23 * 60;
    expect(evalCondition(s, { hour: [22, 6] })).toBe(true);
    expect(evalCondition(s, { hour: [8, 20] })).toBe(false);
    s.world.minute = 8 * 60;
    expect(evalCondition(s, { hour: [8, 20] })).toBe(true);
    expect(evalCondition(s, { hour: [22, 6] })).toBe(false);
    expect(evalCondition(s, { any: [{ flag: 'x' }, { notFlag: 'x' }] })).toBe(true);
    expect(evalCondition(s, { all: [{ flag: 'x' }, { notFlag: 'x' }] })).toBe(false);
    expect(evalCondition(s, { not: { gold: 1000 } })).toBe(true);
    expect(evalCondition(s, { hpBelowMax: true })).toBe(false); // neues Spiel: volle TP
    s.player.hp = computeStats(s).maxHp - 1;
    expect(evalCondition(s, { hpBelowMax: true })).toBe(true);
    s.player.hp = computeStats(s).maxHp;
    expect(evalCondition(s, { hpBelowMax: true })).toBe(false);
    expect(evalCondition(s, { cursed: false })).toBe(true);
    expect(evalCondition(s, { hasItem: 'bread', count: 2 })).toBe(true);
    expect(evalCondition(s, { hasItem: 'bread', count: 3 })).toBe(false);
    expect(evalCondition(s, { hasItem: 'tunic_traveler' })).toBe(true); // ausgerüstet zählt
    expect(evalCondition(s, { notItem: 'lantern' })).toBe(true);
    s.world.flags.num = 3;
    expect(evalCondition(s, { flag: 'num', value: 3 })).toBe(true);
    expect(evalCondition(s, { flag: 'num', value: 4 })).toBe(false);
    expect(evalCondition(s, { visited: 'a.b' })).toBe(false);
    expect(evalCondition(s, { notVisited: 'a.b' })).toBe(true);
    expect(evalCondition(s, {} as Condition)).toBe(false);
  });
});

// ───────────────────────────── Echte Dialoge (falls vorhanden) ─────────────────────────────

const realDialogs = () => DIALOGS.filter((d) => !d.id.startsWith('test_'));

function collectConditions(c: Condition | undefined, out: Condition[]) {
  if (!c) return;
  out.push(c);
  if ('not' in c) collectConditions(c.not, out);
  if ('any' in c) c.any.forEach((x) => collectConditions(x, out));
  if ('all' in c) c.all.forEach((x) => collectConditions(x, out));
}

/** Unterhandlungs-Dialoge von Begegnungen (Sprecher ist kein NPC, SPEC §9.3) */
const parleyDialogs = () => new Set(REGIONS.flatMap((r) => (r.encounters ?? []).map((e) => e.parley?.dialog).filter((x): x is string => !!x)));

describe('Echte Dialoge', () => {
  it.skipIf(realDialogs().length === 0)('Struktur: IDs, Knoten, Ziele, Effekte und Bedingungen verweisen auf Existierendes', () => {
    const problems: string[] = [];
    const parley = parleyDialogs();
    for (const d of realDialogs()) {
      if (DIALOG_MAP[d.id] !== d) problems.push(`${d.id}: nicht in DIALOG_MAP`);
      if (!NPC_MAP[d.npc] && !parley.has(d.id)) problems.push(`${d.id}: unbekannter NPC ${d.npc}`);
      if (d.id !== `dlg.${d.npc}`) problems.push(`${d.id}: ID sollte dlg.${d.npc} sein`);
      for (const e of d.entries) if (!d.nodes[e.node]) problems.push(`${d.id}: Einstieg → fehlender Knoten ${e.node}`);
      const conds: Condition[] = [];
      const effs: Effect[] = [];
      for (const [nid, n] of Object.entries(d.nodes)) {
        effs.push(...(n.effects ?? []));
        if (Array.isArray(n.text)) n.text.forEach((t) => t.when?.forEach((c) => collectConditions(c, conds)));
        n.options.forEach((o, i) => {
          if (o.goto && o.goto !== 'end' && !d.nodes[o.goto]) problems.push(`${d.id}.${nid}#${i}: goto ${o.goto} fehlt`);
          effs.push(...(o.effects ?? []));
          o.conditions?.forEach((c) => collectConditions(c, conds));
          o.requires?.forEach((r) => collectConditions(r.cond, conds));
          for (const e of o.effects ?? []) {
            if (e.type === 'service' && e.cost > 0 && !(o.requires ?? []).some((r) => 'gold' in r.cond && r.cond.gold >= e.cost)) {
              problems.push(`${d.id}.${nid}#${i}: service mit Kosten ${e.cost} ohne requires gold`);
            }
          }
        });
      }
      d.entries.forEach((e) => e.when?.forEach((c) => collectConditions(c, conds)));
      for (const e of effs) {
        if ((e.type === 'giveItem' || e.type === 'takeItem') && !ITEM_MAP[e.item]) problems.push(`${d.id}: unbekannter Gegenstand ${e.item}`);
        if ((e.type === 'startQuest' || e.type === 'setStage' || e.type === 'completeQuest') && !QUEST_MAP[e.quest]) problems.push(`${d.id}: unbekannte Quest ${e.quest}`);
        if (e.type === 'setStage' && QUEST_MAP[e.quest] && !QUEST_MAP[e.quest].stages.some((st) => st.id === e.stage)) problems.push(`${d.id}: unbekannte Stufe ${e.quest}.${e.stage}`);
        if (e.type === 'completeQuest' && QUEST_MAP[e.quest] && !QUEST_MAP[e.quest].endings[e.ending ?? 'default']) problems.push(`${d.id}: unbekanntes Ende ${e.quest}/${e.ending ?? 'default'}`);
        if (e.type === 'openTrade' && !MERCHANT_MAP[e.merchant]) problems.push(`${d.id}: unbekannter Händler ${e.merchant}`);
      }
      for (const c of conds) {
        if ('quest' in c && !QUEST_MAP[c.quest]) problems.push(`${d.id}: Bedingung mit unbekannter Quest ${c.quest}`);
        if ('quest' in c && 'stage' in c && QUEST_MAP[c.quest]) {
          for (const st of [c.stage].flat()) if (!QUEST_MAP[c.quest].stages.some((x) => x.id === st)) problems.push(`${d.id}: Bedingung mit unbekannter Stufe ${c.quest}.${st}`);
        }
        if (('hasItem' in c && !ITEM_MAP[c.hasItem]) || ('notItem' in c && !ITEM_MAP[c.notItem])) problems.push(`${d.id}: Bedingung mit unbekanntem Gegenstand`);
      }
    }
    expect(problems).toEqual([]);
  });

  it.skipIf(realDialogs().length === 0)('Zufallsgespräche mit allen NPCs laufen fehlerfrei (Gold nie negativ, Ansicht konsistent)', () => {
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (const d of realDialogs()) {
      for (const race of ['human', 'dwarf', 'tiefling'] as RaceId[]) {
        const s = newGame(race);
        s.inventory.gold = 200;
        const { svc } = mockSvc(s);
        for (let conv = 0; conv < 6; conv++) {
          atWork(d.id); // Figur an ihrem Arbeitsplatz: Schmieden, Kochen usw. hängen seit 2.24 am Ort
          let v = startDialog(s, d.id, svc);
          expect(s.world.flags[`met.${d.npc}`]).toBe(true);
          for (let step = 0; step < 25 && !v.ended; step++) {
            expect(typeof v.text).toBe('string');
            expect(v.text).not.toMatch(/\{(player|race|npc|gold)\}/);
            const en = v.options.filter((o) => o.enabled);
            expect(en.length).toBeGreaterThan(0);
            v = chooseOption(s, v, en[Math.floor(rnd() * en.length)].index, svc);
            expect(s.inventory.gold).toBeGreaterThanOrEqual(0);
          }
        }
      }
    }
  });
});

describe('Echte Inhalte: Zufallsspiel über alle Dialoge', () => {
  const SPEC_QUESTS = ['q_mead', 'q_moonwort', 'q_ruin', 'q_letter'];
  it.skipIf(realDialogs().length === 0 || !SPEC_QUESTS.every((q) => QUEST_MAP[q]))(
    'alle Hauptquests sind über Dialoge abschließbar; Belohnungen genau einmal; Gold nie negativ',
    () => {
      const finishedSomewhere = new Set<string>();
      for (let seed = 1; seed <= 120; seed++) {
        let x = seed;
        const rnd = () => ((x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
        const s = newGame((['human', 'dwarf', 'gnome'] as RaceId[])[seed % 3]);
        s.inventory.gold = 400;
        let finishedEvents = 0;
        const svc: DialogServices = {
          openTrade: () => {},
          service: (k) => void performService(s, k),
          notify: () => {},
          sound: () => {},
          questEvents: (e) => (finishedEvents += e.filter((q) => q.type === 'completed' || q.type === 'failed').length),
          itemsGained: () => {},
        };
        for (let i = 0; i < 300; i++) {
          // Weltereignisse, die das Spiel selbst auslöst, grob simulieren
          const r = rnd();
          if (r < 0.03) s.world.flags['loc.ruin'] = true;
          else if (r < 0.05) s.world.flags['ruin.tablet_read'] = true;
          else if (r < 0.07) s.world.flags['ruin.seal_open'] = true;
          else if (r < 0.08 && s.world.flags['ruin.seal_open'] && !s.world.flags['ruin.amulet_taken']) {
            addItem(s.inventory, 'amulet_star', 1, capacityOf(s), { force: true });
            s.world.flags['ruin.amulet_taken'] = true;
            s.player.cursed = true;
          } else if (r < 0.12) addItem(s.inventory, 'herb_moonwort', 1, capacityOf(s), { force: true });
          else if (r < 0.13) buy(s, 'merchant.general', 'iron_ingot', 1);
          else if (r < 0.15) advanceTime(s, 300);
          updateQuests(s);
          const d = realDialogs()[Math.floor(rnd() * realDialogs().length)];
          atWork(d.id); // Figur an ihrem Arbeitsplatz: Schmieden, Kochen usw. hängen seit 2.24 am Ort
          let v = startDialog(s, d.id, svc);
          for (let k = 0; k < 15 && !v.ended; k++) {
            const en = v.options.filter((o) => o.enabled);
            v = chooseOption(s, v, en[Math.floor(rnd() * en.length)].index, svc);
          }
          expect(s.inventory.gold).toBeGreaterThanOrEqual(0);
        }
        const finished = Object.entries(s.quests).filter(([, q]) => q.status === 'completed' || q.status === 'failed');
        for (const [id, q] of finished) {
          finishedSomewhere.add(id);
          expect(q.rewardGranted).toBe(true);
          expect(q.ending && QUEST_MAP[id].endings[q.ending]).toBeTruthy();
        }
        expect(finishedEvents).toBe(finished.length);
      }
      for (const q of SPEC_QUESTS) expect(finishedSomewhere, q).toContain(q);
    },
  );
});

// ───────────────────────────── Heldensystem: Talent-Optionen & neue Effekte ─────────────────────────────

const TDLG: DialogDef = {
  id: 'test_talent',
  npc: 'berthold',
  entries: [{ node: 'hub' }],
  nodes: {
    hub: {
      text: 'Na?',
      options: [
        { text: 'Rabatt?', requires: [{ cond: { talent: 'ueberreden' }, reason: 'Benötigt Talent: Überreden' }], effects: [{ type: 'setFlag', flag: 'test.won' }, { type: 'giveXp', amount: 15, reason: 'Überredet' }], goto: 'won', once: true },
        { text: 'Lügen', requires: [{ cond: { talent: 'taeuschen' }, reason: 'Benötigt Talent: Täuschen' }], goto: 'won' },
        { text: 'Armdrücken', requires: [{ cond: { stat: 'kraft', min: 5 }, reason: 'Benötigt Kraft 5' }], goto: 'won' },
        { text: 'Zwergenwort', conditions: [{ race: 'dwarf' }], goto: 'won' },
        { text: 'Kamerad!', requires: [{ cond: { background: 'folk_hero' }, reason: 'Nur Volkshelden' }], goto: 'won' },
        { text: 'Spottlied', requires: [{ cond: { class: 'bard' }, reason: 'Nur Barden' }], goto: 'won' },
        { text: 'Eins von beiden', requires: [{ cond: { any: [{ talent: 'taeuschen' }, { talent: 'einschuechtern' }] }, reason: 'Benötigt Täuschen oder Einschüchtern' }], goto: 'won' },
        { text: 'Hetzen!', effects: [{ type: 'alertEncounter', encounter: 'enc.mine_boss' }], goto: 'hub' },
        { text: 'Tschüss', goto: 'end' },
      ],
    },
    won: { text: 'Gut.', options: [{ text: 'ok', goto: 'hub' }] },
  },
};

function heroSvc(s: GameState) {
  const m = mockSvc(s);
  const extra = {
    xp: [] as [number, string][],
    alerted: [] as string[],
    resolved: [] as [string, string][],
    damaged: [] as [number, string][],
    levelUp: 0,
  };
  const svc: DialogServices = {
    ...m.svc,
    xpGained: (a, r) => extra.xp.push([a, r]),
    alertEncounter: (e) => extra.alerted.push(e),
    groupResolved: (e, how) => extra.resolved.push([e, how]),
    damaged: (a, t) => extra.damaged.push([a, t]),
    levelUpReady: () => extra.levelUp++,
  };
  return { svc, calls: m.calls, extra };
}

describe('Dialoge im Heldensystem (Talente statt Würfel)', () => {
  beforeEach(() => {
    DIALOG_MAP[TDLG.id] = TDLG;
  });
  afterEach(() => {
    delete DIALOG_MAP[TDLG.id];
  });

  it('Etiketten aus requires/conditions; fehlende Talente sichtbar, aber deaktiviert mit Grund', () => {
    // Standardheld: Mensch-Kämpfer, Volksheld, Bonustalent Überreden → Kraft 4
    const s = newGame();
    const v = startDialog(s, 'test_talent', heroSvc(s).svc);
    const by = (t: string) => v.options.find((o) => o.text === t);
    expect(by('Rabatt?')).toMatchObject({ enabled: true, tag: { label: 'Überreden', kind: 'talent' } });
    expect(by('Rabatt?')!.text).toBe('Rabatt?');
    expect(by('Lügen')).toMatchObject({ enabled: false, reason: 'Benötigt Talent: Täuschen', tag: { label: 'Täuschen', kind: 'talent' } });
    expect(by('Armdrücken')).toMatchObject({ enabled: false, tag: { label: 'Kraft 5', kind: 'stat' } });
    expect(by('Zwergenwort')).toBeUndefined();
    expect(by('Kamerad!')).toMatchObject({ enabled: true, tag: { label: 'Volksheld', kind: 'background' } });
    expect(by('Spottlied')).toMatchObject({ enabled: false, tag: { label: 'Barde', kind: 'class' } });
    expect(by('Eins von beiden')).toMatchObject({ enabled: true, tag: { label: 'Täuschen / Einschüchtern', kind: 'talent' } });
    expect(by('Tschüss')!.tag).toBeUndefined();
    const d = newGame('dwarf');
    const vd = startDialog(d, 'test_talent', heroSvc(d).svc);
    expect(vd.options.find((o) => o.text === 'Zwergenwort')).toMatchObject({ enabled: true, tag: { label: 'Zwerg', kind: 'race' } });
  });

  it('Talent-Option gelingt sicher: Effekte, EP, goto; once blendet sie danach aus', () => {
    const s = newGame();
    const { svc, extra } = heroSvc(s);
    const v = startDialog(s, 'test_talent', svc);
    const won = chooseOption(s, v, 0, svc);
    expect(won.nodeId).toBe('won');
    expect(s.world.flags['test.won']).toBe(true);
    expect(s.character.hero.xp).toBe(15);
    expect(extra.xp).toEqual([[15, 'Überredet']]);
    const hub = chooseOption(s, won, 0, svc);
    expect(hub.options.some((o) => o.text === 'Rabatt?')).toBe(false);
  });

  it('deaktivierte Option ändert nichts und meldet den Grund', () => {
    const s = newGame();
    const { svc, calls } = heroSvc(s);
    const v = startDialog(s, 'test_talent', svc);
    const before = snap(s);
    const again = chooseOption(s, v, 1, svc);
    expect(snap(s)).toBe(before);
    expect(again.nodeId).toBe('hub');
    expect(calls.notify).toEqual(['Benötigt Talent: Täuschen']);
  });

  it('alertEncounter beendet das Gespräch und meldet die Gruppe', () => {
    const s = newGame();
    const { svc, extra } = heroSvc(s);
    const v = chooseOption(s, startDialog(s, 'test_talent', svc), 7, svc);
    expect(v.ended).toBe(true);
    expect(extra.alerted).toEqual(['enc.mine_boss']);
  });

  it('Effekte: giveXp (Aufstieg bereit), heal (fest/voll), damage', () => {
    const s = newGame();
    const { svc, extra } = heroSvc(s);
    applyEffects(s, [{ type: 'giveXp', amount: 249, reason: 'Fund' }], svc);
    expect(extra.levelUp).toBe(0);
    applyEffects(s, [{ type: 'giveXp', amount: 1 }], svc);
    expect(s.character.hero.xp).toBe(250);
    expect(extra.levelUp).toBe(1);
    expect(extra.xp[0]).toEqual([249, 'Fund']);

    const max = computeStats(s).maxHp;
    s.player.hp = 1;
    applyEffects(s, [{ type: 'heal', amount: 5 }], svc);
    expect(s.player.hp).toBe(6);
    applyEffects(s, [{ type: 'heal', amount: 'full' }], svc);
    expect(s.player.hp).toBe(max);
    applyEffects(s, [{ type: 'damage', amount: 4, text: 'Ein Stein trifft dich.' }], svc);
    expect(s.player.hp).toBe(max - 4);
    expect(extra.damaged).toEqual([[4, 'Ein Stein trifft dich.']]);
    applyEffects(s, [{ type: 'damage', amount: 999 }], svc);
    expect(s.player.hp).toBe(0);
  });

  it('resolveGroup: Zustand, EP der Gruppe, onResolve-Effekte, groupResolved; zweites Mal wirkungslos', () => {
    const s = newGame();
    const { svc, extra } = heroSvc(s);
    applyEffects(s, [{ type: 'resolveGroup', encounter: 'enc.wolves_den', how: 'calm', xp: 120 }], svc);
    expect(s.world.encounters['enc.wolves_den']).toEqual({ done: true, outcome: 'calm', day: s.world.day });
    expect(extra.resolved).toEqual([['enc.wolves_den', 'calm']]);
    expect(s.character.hero.xp).toBe(120);
    expect(evalCondition(s, { encounterDone: 'enc.wolves_den' })).toBe(true);
    applyEffects(s, [{ type: 'resolveGroup', encounter: 'enc.wolves_den', how: 'scare', xp: 120 }], svc);
    expect(s.character.hero.xp).toBe(120);
    expect(s.world.encounters['enc.wolves_den'].outcome).toBe('calm');
  });

  it('Unterhandlung mit Goblins löst alle Goblin-Gruppen (ohne Zusatz-EP)', () => {
    const s = newGame();
    const { svc, extra } = heroSvc(s);
    applyEffects(s, [{ type: 'resolveGroup', encounter: 'enc.mine_boss', how: 'parley', xp: 100 }], svc);
    expect(s.character.hero.xp).toBe(100);
    for (const id of ['enc.mine_boss', 'enc.goblin_camp', 'enc.mine_guards', 'enc.mine_warren']) {
      expect(s.world.encounters[id]?.done, id).toBe(true);
      expect(extra.resolved.map((r) => r[0])).toContain(id);
    }
    expect(s.world.encounters['enc.wolves_den']).toBeUndefined();
  });

  it('Quest-EP über completeQuest: QuestEvent.xp und xpGained', () => {
    const s = newGame();
    const { svc, extra, calls } = heroSvc(s);
    const q: QuestDef = { ...DQ, id: 'test_xpq', endings: { default: { title: 'x', journal: 'Ende', status: 'completed', reward: { xp: 150 } } } };
    QUEST_MAP[q.id] = q;
    try {
      applyEffects(s, [{ type: 'completeQuest', quest: 'test_xpq' }], svc);
      expect(s.character.hero.xp).toBe(150);
      expect(calls.questEvents[0][0].xp).toBe(150);
      expect(extra.xp).toEqual([[150, `Quest: ${q.title}`]]);
      applyEffects(s, [{ type: 'completeQuest', quest: 'test_xpq' }], svc);
      expect(s.character.hero.xp).toBe(150);
    } finally {
      delete QUEST_MAP[q.id];
    }
  });

  it('Heldenbedingungen: Klasse, Stufe, Hintergrund, Talent, Wert, Fähigkeit, Gruppe, Aktion', () => {
    const s = newGame();
    expect(evalCondition(s, { class: 'fighter' })).toBe(true);
    expect(evalCondition(s, { class: ['wizard', 'bard'] })).toBe(false);
    expect(evalCondition(s, { level: 1 })).toBe(true);
    expect(evalCondition(s, { level: 2 })).toBe(false);
    expect(evalCondition(s, { background: 'folk_hero' })).toBe(true);
    expect(evalCondition(s, { talent: 'einschuechtern' })).toBe(true);
    expect(evalCondition(s, { talent: 'ueberreden' })).toBe(true); // Bonustalent des Standardhelden
    expect(evalCondition(s, { talent: 'arkanes' })).toBe(false);
    expect(evalCondition(s, { stat: 'kraft', min: 4 })).toBe(true); // 3 + Mensch 1
    expect(evalCondition(s, { stat: 'kraft', min: 5 })).toBe(false);
    expect(evalCondition(s, { hasAbility: 'battle_cry' })).toBe(true);
    expect(evalCondition(s, { hasAbility: 'stalwart' })).toBe(false);
    expect(evalCondition(s, { encounterDone: 'enc.none' })).toBe(false);
    expect(evalCondition(s, { check: 'chk.none' })).toBe(false);
    s.world.checks['chk.x'] = { result: 'success', day: 1 };
    expect(evalCondition(s, { check: 'chk.x', result: 'success' })).toBe(true);
    expect(evalCondition(s, { check: 'chk.x', result: 'failure' })).toBe(false);
    // unbekannte Bedingungen gelten als nicht erfüllt
    expect(evalCondition(s, { proficient: 'athletics' } as never)).toBe(false);
  });
});
