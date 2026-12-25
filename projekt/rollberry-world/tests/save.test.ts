import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { QUEST_MAP } from '../src/data/quests';
import { defaultAppearance } from '../src/data/races';
import type { QuestDef } from '../src/data/types';
import { START_REGION } from '../src/data/world';
import { addItem, dropItem, equipItem, takeFromChest, takePickup } from '../src/systems/inventory';
import { createNewGame } from '../src/systems/newgame';
import { completeQuest, startQuest } from '../src/systems/quests';
import {
  MIGRATIONS,
  MemoryStorage,
  SAVE_FORMAT,
  SLOT_IDS,
  SaveStore,
  canonicalJson,
  checksumOf,
  deserializeSave,
  migrateSaveData,
  serializeSave,
  type KeyValueStorage,
} from '../src/systems/save';
import type { GameState } from '../src/systems/state';
import { capacityOf, computeStats } from '../src/systems/stats';
import { advanceTime } from '../src/systems/time';
import { buy, sell } from '../src/systems/trade';

const newGame = (): GameState =>
  createNewGame({ name: 'Speicherina', appearance: defaultAppearance('gnome', 'f'), outfitId: 'scholar', id: 'save-test', now: '2026-01-01T00:00:00.000Z' });

const Q: QuestDef = {
  id: 'test_save_q',
  title: 'Speicherquest',
  giver: 'aldric',
  summary: '',
  stages: [
    { id: 's1', journal: 'Eins', objectives: [{ id: 'o', text: 'o', type: 'flag', flag: 'test.s1' }], next: 's2' },
    { id: 's2', journal: 'Zwei', objectives: [] },
  ],
  endings: { default: { title: 'x', journal: 'Ende', status: 'completed', reward: { gold: 3 } } },
};
/** Echte Migration v1 → v2 (Tests ersetzen MIGRATIONS[1] zeitweise) */
const MIGRATION_1 = MIGRATIONS[1];
beforeEach(() => {
  QUEST_MAP[Q.id] = Q;
});
afterEach(() => {
  delete QUEST_MAP[Q.id];
  MIGRATIONS[1] = MIGRATION_1;
});

/** Baut einen Spielstand-Text mit gültiger Prüfsumme um beliebige Daten */
function envelope(data: unknown, version: number = CONFIG.saveVersion, extra: Record<string, unknown> = {}): string {
  return JSON.stringify({ format: SAVE_FORMAT, version, savedAt: '2026-01-02T00:00:00.000Z', checksum: checksumOf(data), meta: {}, data, ...extra });
}

function playedState(): GameState {
  const s = newGame();
  s.inventory.gold = 300;
  buy(s, 'merchant.general', 'rope', 2);
  addItem(s.inventory, 'river_pearl', 1, capacityOf(s));
  sell(s, 'merchant.general', 'river_pearl', 1);
  takePickup(s, 'pk.moonwort.3');
  takeFromChest(s, 'chest.driftwood', 'iron_ingot', 1);
  dropItem(s, 'bread', 1, { area: 'eichenfurt.exterior', x: 1.5, y: 0.25, z: -2 }, 'drop-1');
  buy(s, 'merchant.general', 'hood_green', 1);
  equipItem(s, 'hood_green');
  startQuest(s, Q.id);
  s.world.flags['test.s1'] = true;
  s.world.flags['rumor.moonwort'] = 'ja';
  s.world.flags['count'] = 4;
  s.dialog.visited.push('dlg.berthold.greet');
  s.dialog.chosen.push('dlg.berthold.greet#2');
  advanceTime(s, 1000.5);
  s.player.hp = 13.25; // unter dem D&D-Maximum auf Stufe 1
  s.player.cursed = true;
  s.playTime = 1234.5;
  return s;
}

describe('Serialisieren & Laden', () => {
  it('Rundreise eines neuen Spiels ist verlustfrei', () => {
    const s = newGame();
    const r = deserializeSave(serializeSave(s));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.state).toEqual(s);
      expect(r.warnings).toEqual([]);
    }
  });

  it('Rundreise nach vielen Aktionen ist verlustfrei', () => {
    const s = playedState();
    const r = deserializeSave(serializeSave(s));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.warnings).toEqual([]);
      expect(r.state).toEqual(s);
      expect(JSON.parse(JSON.stringify(r.state))).toEqual(JSON.parse(JSON.stringify(s)));
    }
    completeQuest(s, Q.id);
    const r2 = deserializeSave(serializeSave(s));
    expect(r2.ok && r2.state).toEqual(s);
  });

  it('Hülle: Format, Version, Zeitpunkt, Prüfsumme, Metadaten', () => {
    const s = playedState();
    s.player.x = 0;
    s.player.z = 1;
    const f = JSON.parse(serializeSave(s, new Date('2026-03-04T05:06:07.000Z')));
    expect(f.format).toBe(SAVE_FORMAT);
    expect(f.version).toBe(CONFIG.saveVersion);
    expect(f.savedAt).toBe('2026-03-04T05:06:07.000Z');
    expect(f.checksum).toBe(checksumOf(f.data));
    expect(f.meta).toMatchObject({
      name: 'Speicherina',
      race: 'gnome',
      raceName: 'Gnomin',
      area: START_REGION.spawns.find((x) => x.id === START_REGION.startSpawn)!.area,
      day: s.world.day,
      minute: s.world.minute,
      playTime: 1234.5,
      location: 'Marktplatz',
    });
    s.player.areaId = 'eichenfurt.tavern';
    const f2 = JSON.parse(serializeSave(s));
    expect(f2.meta.location).toBe(START_REGION.areas.find((a) => a.id === 'eichenfurt.tavern')!.name);
    // serializeSave verändert den Zustand nicht
    expect(s.player.areaId).toBe('eichenfurt.tavern');
  });

  it('Prüfsumme: unabhängig von Schlüsselreihenfolge, empfindlich für Werte', () => {
    expect(canonicalJson({ b: 1, a: [1, { d: 2, c: undefined }] })).toBe('{"a":[1,{"d":2}],"b":1}');
    expect(checksumOf({ a: 1, b: 2 })).toBe(checksumOf({ b: 2, a: 1 }));
    expect(checksumOf({ a: 1, b: 2 })).not.toBe(checksumOf({ a: 1, b: 3 }));
    expect(checksumOf(newGame())).toMatch(/^[0-9a-f]{14}$/);
  });
});

describe('Fehlerhafte Spielstände', () => {
  const expectError = (text: string, re: RegExp) => {
    const r = deserializeSave(text);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(re);
  };

  it('kein JSON / leer / falsches Format', () => {
    expectError('{"format": "eichenfurt-save", ', /kein gültiges JSON/);
    expectError('', /leer/);
    expectError('null', /falsches Format/);
    expectError('[1,2]', /falsches Format/);
    expectError(JSON.stringify({ format: 'anderes-spiel', version: 1, data: {} }), /falsches Format/);
  });

  it('neuere Version', () => {
    expectError(envelope(newGame(), CONFIG.saveVersion + 1), /neueren Spielversion/);
  });

  it('ungültige Version', () => {
    expectError(envelope(newGame(), -1), /Version/);
    expectError(envelope(newGame(), 1.5 as number), /Version/);
    expectError(JSON.stringify({ format: SAVE_FORMAT, data: newGame() }), /Version/);
  });

  it('Prüfsumme falsch → beschädigt', () => {
    const text = serializeSave(newGame());
    const f = JSON.parse(text);
    f.data.inventory.gold = 99999;
    expectError(JSON.stringify(f), /beschädigt/);
    const g = JSON.parse(text);
    delete g.checksum;
    expectError(JSON.stringify(g), /beschädigt/);
  });

  it('Pflichtfelder fehlen', () => {
    const d = JSON.parse(JSON.stringify(newGame()));
    delete d.character;
    expectError(envelope(d), /unvollständig.*character/);
    const e = JSON.parse(JSON.stringify(newGame()));
    delete e.world.day;
    e.inventory.stacks = 'kaputt';
    expectError(envelope(e), /unvollständig.*inventory\.stacks.*world\.day/);
    expectError(JSON.stringify({ format: SAVE_FORMAT, version: 1, checksum: 'x' }), /unvollständig/);
  });
});

describe('Migrationen', () => {
  it('Version 0 (Prototyp-Format) wird auf die aktuelle Version gehoben', () => {
    const s = newGame();
    const legacy: any = JSON.parse(JSON.stringify(s));
    legacy.version = 0;
    legacy.inventory.items = { bread: 2, potion_heal_small: 1, apple: 25 };
    delete legacy.inventory.stacks;
    legacy.world.flags = ['rumor.moonwort', 'met.berthold'];
    delete legacy.world.dropped;
    delete legacy.world.chestsOpened;
    delete legacy.dialog;
    delete legacy.merchants;
    delete legacy.player.cursed;
    const r = deserializeSave(JSON.stringify({ format: SAVE_FORMAT, version: 0, savedAt: 'x', data: legacy }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.warnings[0]).toMatch(/Version 0 auf Version 2/);
    expect(r.state.character.hero.needsSetup).toBe(true);
    expect(r.state.version).toBe(CONFIG.saveVersion);
    expect(r.state.inventory.stacks).toEqual([
      { id: 'bread', qty: 2 },
      { id: 'potion_heal_small', qty: 1 },
      { id: 'apple', qty: 20 },
      { id: 'apple', qty: 5 },
    ]);
    expect(r.state.world.flags).toEqual({ 'rumor.moonwort': true, 'met.berthold': true });
    expect(r.state.world.dropped).toEqual([]);
    expect(r.state.dialog).toEqual({ visited: [], chosen: [] });
    expect(Object.keys(r.state.merchants).sort()).toEqual(Object.keys(s.merchants).sort());
    expect(r.state.player.cursed).toBe(false);
  });

  it('Version 0 mit Prüfsumme wird geprüft', () => {
    const legacy: any = JSON.parse(JSON.stringify(newGame()));
    const text = JSON.stringify({ format: SAVE_FORMAT, version: 0, checksum: 'falsch', data: legacy });
    expect(deserializeSave(text).ok).toBe(false);
  });

  it('migrateSaveData wendet registrierte Migrationen schrittweise an und meldet Lücken', () => {
    MIGRATIONS[1] = (d: any) => ({ ...d, version: 2, renamed: d.character.name.toUpperCase() });
    const input = { version: 1, character: { name: 'abc' } };
    const r = migrateSaveData(input, 1, 2);
    expect(r).toEqual({ ok: true, data: { version: 2, character: { name: 'abc' }, renamed: 'ABC' } });
    expect(input).toEqual({ version: 1, character: { name: 'abc' } }); // Eingabe unverändert
    // Kette 0 → 1 → 2
    const chain = migrateSaveData({ character: { name: 'x' }, inventory: { items: { bread: 1 } }, world: {} }, 0, 2);
    expect(chain.ok).toBe(true);
    if (chain.ok) expect(chain.data).toMatchObject({ version: 2, renamed: 'X', inventory: { stacks: [{ id: 'bread', qty: 1 }] } });
    // Migration wirft → verständlicher Fehler
    const thrown = migrateSaveData({ inventory: {} }, 0, 2);
    expect(thrown.ok).toBe(false);
    if (!thrown.ok) expect(thrown.error).toMatch(/1 → 2/);
    const gap = migrateSaveData({ character: { name: 'x' } }, 1, 3);
    expect(gap.ok).toBe(false);
    if (!gap.ok) expect(gap.error).toMatch(/Version 2/);
    delete MIGRATIONS[1];
    const none = migrateSaveData({}, 1, 2);
    expect(none.ok).toBe(false);
  });
});

describe('Migration v1 → v2 (Heldensystem)', () => {
  /** Spielstand im Format der Version 1 (ohne Heldenfelder) */
  function v1Data(outfitId = 'traveler'): any {
    const s = createNewGame({ name: 'Altspieler', appearance: defaultAppearance('human', 'm'), outfitId, id: 'old', now: '2026-01-01T00:00:00.000Z' });
    const d: any = JSON.parse(JSON.stringify(s));
    d.version = 1;
    delete d.character.hero;
    for (const k of ['encounters', 'traps', 'unlocked', 'found', 'checks']) delete d.world[k];
    delete d.world.flags['bg.folk_hero'];
    delete d.world.flags['class.fighter'];
    d.player.hp = 87; // alte Lebenspunkte (Basis 100)
    return d;
  }

  it('needsSetup, Klasse aus der Kleidung geraten, leere Weltdaten, volles Leben', () => {
    for (const [outfit, cls] of [['ranger', 'ranger'], ['scholar', 'wizard'], ['traveler', 'fighter'], ['peasant', 'fighter'], ['artisan', 'fighter']] as const) {
      const r = deserializeSave(envelope(v1Data(outfit), 1));
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      expect(r.warnings[0]).toMatch(/Version 1 auf Version 2/);
      expect(r.state.version).toBe(2);
      expect(r.state.character.hero).toEqual({ classId: cls, background: 'folk_hero', level: 1, xp: 0, statUps: {}, needsSetup: true });
      expect(r.state.world).toMatchObject({ encounters: {}, traps: {}, unlocked: [], found: [], checks: {} });
      expect(r.state.player.hp).toBe(computeStats(r.state).maxHp);
      // Identitäts-Flags erst nach der Einrichtung
      expect(r.state.world.flags['class.fighter']).toBeUndefined();
    }
  });

  it('EP = Summe der Quest-EP erledigter Quests (Ende aus dem Spielstand)', () => {
    const real = Object.values(QUEST_MAP).filter((q) => Object.values(q.endings).some((e) => (e.reward?.xp ?? 0) > 0));
    const d = v1Data();
    let expected = 0;
    for (const q of real.slice(0, 3)) {
      const [ending, def] = Object.entries(q.endings).find(([, e]) => (e.reward?.xp ?? 0) > 0)!;
      d.quests[q.id] = { status: def.status, stage: q.stages[0].id, journal: [], rewardGranted: true, startedDay: 1, ending };
      expected += def.reward!.xp!;
    }
    if (real[3]) d.quests[real[3].id] = { status: 'active', stage: real[3].stages[0].id, journal: [], rewardGranted: false, startedDay: 1 };
    d.quests[Q.id] = { status: 'completed', stage: 's2', journal: [], rewardGranted: true, startedDay: 1 }; // ohne EP
    const r = deserializeSave(envelope(d, 1));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.state.character.hero.xp).toBe(expected);
      expect(r.state.character.hero.level).toBe(1);
    }
  });

  it('Rundlauf: migrierter Stand → Einrichtung → Speichern → Laden ohne Warnungen', async () => {
    const { applySetup, heroSheet } = await import('../src/rules/hero');
    const r = deserializeSave(envelope(v1Data('ranger'), 1));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const s = r.state;
    const res = applySetup(s, { classId: 'ranger', background: 'soldier', bonusTalent: 'spuersinn' });
    expect(res.ok).toBe(true);
    expect(s.character.hero).toEqual({ classId: 'ranger', background: 'soldier', bonusTalent: 'spuersinn', level: 1, xp: 0, statUps: {} });
    expect(s.world.flags['bg.soldier']).toBe(true);
    expect(s.world.flags['class.ranger']).toBe(true);
    expect(heroSheet(s).needsSetup).toBe(false);
    const again = deserializeSave(serializeSave(s));
    expect(again.ok).toBe(true);
    if (again.ok) {
      expect(again.warnings).toEqual([]);
      expect(again.state).toEqual(s);
    }
  });
});

describe('Stabilität beim Laden', () => {
  it('Flags behalten Inhalt und Reihenfolge (Identitäts-Flags werden nicht neu einsortiert)', () => {
    const s = newGame();
    s.world.flags['q.after_identity'] = true;
    s.world.flags['mine.boulder_moved'] = true;
    const r = deserializeSave(serializeSave(s));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(Object.keys(r.state.world.flags)).toEqual(Object.keys(s.world.flags));
    expect(JSON.stringify(r.state)).toBe(JSON.stringify(s));
  });
});

describe('Bereinigung der Heldenwerte', () => {
  it('unbekannte Klasse/Hintergrund/Talent, Grenzen, Gruppen, Fallen, Aktionen, Schlösser, Verstecke', async () => {
    const { REGIONS } = await import('../src/data/world');
    const knownCheck = REGIONS.flatMap((r) => r.specials).map((sp) => sp.action?.id).find(Boolean)!;
    const lockable = REGIONS.flatMap((r) => r.portals).find((p) => p.lock)!.id;
    const hiddenPk = REGIONS.flatMap((r) => r.pickups).find((p) => p.hidden)!.id;
    const d: any = JSON.parse(JSON.stringify(newGame()));
    const h = d.character.hero;
    h.classId = 'necromancer';
    h.background = 'pirate';
    h.bonusTalent = 'fliegen';
    h.level = 9;
    h.xp = -40;
    h.statUps = { kraft: 7, charme: 2 };
    d.world.encounters = {
      'enc.wolves_den': { killed: ['w1'], done: true, outcome: 'calm', day: 1 },
      'enc.goblin_camp': { done: true, outcome: 'combat', day: 1 },
      'enc.nowhere': { done: true },
    };
    d.world.traps = { 'trap.mine_darts': 'spotted', 'trap.nope': 'disarmed' };
    d.world.unlocked = [lockable, lockable, 'chest.nirgends'];
    d.world.found = [hiddenPk, 'pk.x'];
    d.world.checks = { [knownCheck]: { result: 'success', day: 1 }, 'chk.unknown': { result: 'success', day: 1 }, 'chk.other': { result: 'maybe', day: 1 } };
    const r = deserializeSave(envelope(d));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const w = r.warnings.join('\n');
    for (const needle of ['necromancer', 'pirate', 'Talent', 'Stufe', 'Erfahrungspunkte', 'Werterhöhungen', 'enc.nowhere', 'goblin_camp', 'trap.nope', 'chk.unknown', 'chk.other', 'Doppelte', 'Unbekannte Einträge'])
      expect(w, needle).toContain(needle);
    const x = r.state.character.hero;
    // xp 0 → nur Stufe 1 möglich; Werterhöhungen verfallen
    expect(x).toEqual({ classId: 'fighter', background: 'folk_hero', level: 1, xp: 0, statUps: {}, needsSetup: true });
    expect(r.state.world.encounters).toEqual({ 'enc.wolves_den': { done: true, outcome: 'calm', day: 1 }, 'enc.goblin_camp': { done: true, day: 1 } });
    expect(r.state.world.traps).toEqual({ 'trap.mine_darts': 'spotted' });
    expect(r.state.world.unlocked).toEqual([lockable]);
    expect(r.state.world.found).toEqual([hiddenPk]);
    expect(r.state.world.checks).toEqual({ [knownCheck]: { result: 'success', day: 1 } });
  });

  it('Stufe passend zu EP, Werterhöhungen genau eine je Stufe und höchstens bis 6', () => {
    const d: any = JSON.parse(JSON.stringify(newGame()));
    d.character.hero = { classId: 'rogue', background: 'criminal', level: 4, xp: 700, statUps: { geschick: 5 } };
    const r = deserializeSave(envelope(d));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // 700 EP → höchstens Stufe 3; Gnom-Schurke: Geschick 4 → bis 6 nur +2
    expect(r.state.character.hero.level).toBe(3);
    expect(r.state.character.hero.statUps).toEqual({ geschick: 2 });
    expect(r.warnings.join('\n')).toMatch(/Stufe 4 passt nicht zu 700 EP/);
    const d2: any = JSON.parse(JSON.stringify(newGame()));
    d2.character.hero = { classId: 'wizard', background: 'sage', level: 3, xp: 700, statUps: {} };
    const r2 = deserializeSave(envelope(d2));
    expect(r2.ok).toBe(true);
    // fehlende Erhöhungen gehen an den höchsten Klassenwert (Magier: Magie)
    if (r2.ok) expect(r2.state.character.hero.statUps).toEqual({ magie: 2 });
  });

  it('Bonustalent nur für Menschen; fehlt es bei Menschen → Einrichtung nachholen', () => {
    const d: any = JSON.parse(JSON.stringify(newGame()));
    d.character.hero.bonusTalent = 'schleichen'; // Gnom
    const r = deserializeSave(envelope(d));
    expect(r.ok && r.state.character.hero.bonusTalent).toBeUndefined();
    const hum: any = JSON.parse(JSON.stringify(createNewGame({ name: 'M', appearance: defaultAppearance('human', 'm'), outfitId: 'traveler', id: 'h' })));
    delete hum.character.hero.bonusTalent;
    const r2 = deserializeSave(envelope(hum));
    expect(r2.ok && r2.state.character.hero.needsSetup).toBe(true);
  });

  it('fehlende Heldenwerte → vorläufiger Held mit needsSetup; gültige Werte bleiben unverändert', () => {
    const d: any = JSON.parse(JSON.stringify(newGame()));
    delete d.character.hero;
    const r = deserializeSave(envelope(d));
    expect(r.ok && r.state.character.hero.needsSetup).toBe(true);
    const s = newGame();
    s.character.hero = { classId: 'cleric', background: 'acolyte', level: 2, xp: 300, statUps: { magie: 1 } };
    s.world.flags = { 'bg.acolyte': true, 'class.cleric': true };
    s.world.encounters['enc.goblin_camp'] = { done: false, parleyDone: true };
    s.world.encounters['enc.wolves_den'] = { done: true, outcome: 'scare', day: 1 };
    s.world.traps['trap.mine_bell'] = 'disarmed';
    s.player.hp = 10;
    const r2 = deserializeSave(serializeSave(s));
    expect(r2.ok).toBe(true);
    if (r2.ok) {
      expect(r2.warnings).toEqual([]);
      expect(r2.state).toEqual(s);
    }
  });
});

describe('Bereinigung', () => {
  it('entfernt Unbekanntes mit Warnungen und klemmt Werte', () => {
    const d: any = JSON.parse(JSON.stringify(playedState()));
    d.inventory.stacks.push({ id: 'mystery_box', qty: 1 }, { id: 'bread', qty: 0 }, { id: 'candle', qty: 55 });
    d.inventory.gold = -10;
    d.inventory.equipment.feet = 'helm_iron'; // falscher Slot
    d.inventory.equipment.amulet = 'gone_item';
    d.world.chests['chest.driftwood'].push({ id: 'ghost', qty: 2 });
    d.world.chests['chest.removed'] = [{ id: 'apple', qty: 1 }];
    d.world.dropped.push({ uid: 'drop-x', item: 'nonexistent', qty: 1, area: 'a', x: 0, y: 0, z: 0 });
    d.world.dropped.push({ uid: 'drop-1', item: 'bread', qty: 1, area: 'a', x: 0, y: 0, z: 0 }); // doppelte uid
    d.world.pickupsTaken.push('pk.moonwort.3', 'pk.moonwort.3', 42);
    d.world.minute = 1440 * 2 + 30;
    d.world.day = 0;
    d.world.flags.bad = { nested: true };
    d.merchants['merchant.ghost'] = { stock: {}, gold: 1, lastRestockDay: 1 };
    d.merchants['merchant.general'].stock.phantom = 3;
    d.merchants['merchant.general'].gold = -5;
    delete d.merchants['merchant.farm'];
    d.quests.q_does_not_exist = { status: 'active', stage: 'x', journal: [], rewardGranted: false, startedDay: 1 };
    d.quests[Q.id].stage = 'nope';
    d.player.hp = 99999;
    d.player.stamina = -4;
    d.character.appearance.hairStyle = 'rainbow_spikes';
    d.dialog.visited.push('dlg.berthold.greet');
    const r = deserializeSave(envelope(d));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const s = r.state;
    const w = r.warnings.join('\n');
    for (const needle of ['mystery_box', 'ghost', 'chest.removed', 'nonexistent', 'merchant.ghost', 'phantom', 'q_does_not_exist', 'gone_item', 'Eisenhelm', 'nope', 'Doppelte'])
      expect(w).toContain(needle);
    expect(s.inventory.stacks.some((x) => x.id === 'mystery_box')).toBe(false);
    expect(s.inventory.stacks.filter((x) => x.id === 'candle').map((x) => x.qty)).toEqual([20, 20, 15]);
    expect(s.inventory.stacks.some((x) => x.id === 'helm_iron')).toBe(true);
    expect(s.inventory.equipment.feet).toBeUndefined();
    expect(s.inventory.equipment.amulet).toBeUndefined();
    expect(s.inventory.gold).toBe(0);
    expect(s.world.chests['chest.driftwood'].some((x) => x.id === 'ghost')).toBe(false);
    expect(s.world.chests['chest.removed']).toBeUndefined();
    expect(s.world.dropped.map((x) => x.uid)).toEqual(['drop-1']);
    expect(s.world.pickupsTaken).toEqual(['pk.moonwort.3']);
    expect(s.world.minute).toBe(30);
    expect(s.world.day).toBe(1);
    expect(s.world.flags.bad).toBeUndefined();
    expect(s.merchants['merchant.ghost']).toBeUndefined();
    expect(s.merchants['merchant.general'].stock.phantom).toBeUndefined();
    expect(s.merchants['merchant.general'].gold).toBe(0);
    expect(s.merchants['merchant.farm']).toBeDefined(); // neu initialisiert
    expect(s.quests.q_does_not_exist).toBeUndefined();
    expect(s.quests[Q.id].stage).toBe('s1');
    expect(s.player.hp).toBe(computeStats(s).maxHp);
    expect(s.player.stamina).toBe(0);
    expect(s.character.appearance.hairStyle).not.toBe('rainbow_spikes');
    expect(s.dialog.visited).toEqual(['dlg.berthold.greet']);
  });

  it('ungültige Position → Startpunkt; unbekannte Rasse → Standardaussehen', () => {
    const d: any = JSON.parse(JSON.stringify(newGame()));
    d.player.areaId = 'atlantis';
    d.character.appearance.race = 'kobold';
    d.player.hp = 0;
    const r = deserializeSave(envelope(d));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const sp = START_REGION.spawns.find((x) => x.id === START_REGION.startSpawn)!;
    expect(r.state.player).toMatchObject({ areaId: sp.area, x: sp.pos[0], z: sp.pos[1] });
    expect(r.state.character.appearance.race).toBe('human');
    expect(r.state.player.hp).toBe(1);
    expect(r.warnings.length).toBeGreaterThanOrEqual(2);
  });

  it('fehlende optionale Strukturen werden ergänzt', () => {
    const d: any = JSON.parse(JSON.stringify(newGame()));
    delete d.quests;
    delete d.dialog;
    delete d.merchants;
    delete d.world.flags;
    delete d.world.dropped;
    delete d.inventory.equipment;
    delete d.id;
    const r = deserializeSave(envelope(d));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.quests).toEqual({});
    expect(r.state.dialog).toEqual({ visited: [], chosen: [] });
    expect(Object.keys(r.state.merchants).length).toBe(7);
    // Identitäts-Flags werden aus dem Heldenstand wiederhergestellt
    expect(r.state.world.flags).toEqual({ 'bg.folk_hero': true, 'class.fighter': true });
    expect(r.state.inventory.equipment).toEqual({});
    expect(typeof r.state.id).toBe('string');
  });
});

describe('SaveStore', () => {
  function clock(start = Date.parse('2026-05-01T10:00:00.000Z')) {
    let t = start;
    return () => new Date((t += 60_000));
  }

  it('Plätze, Speichern, Laden, Entfernen, jüngster Stand', () => {
    const storage = new MemoryStorage();
    const store = new SaveStore(storage, 'eichenfurt.', { now: clock() });
    const slots0 = store.slots();
    expect(slots0.map((x) => x.id)).toEqual(SLOT_IDS);
    expect(slots0.every((x) => x.meta === null && x.error === undefined)).toBe(true);
    expect(store.latest()).toBeNull();
    expect(store.load('slot1')).toEqual({ ok: false, error: 'Dieser Speicherplatz ist leer.' });

    const s = playedState();
    expect(store.save('slot2', s)).toEqual({ ok: true, message: 'Gespeichert: Spielstand 2.' });
    s.playTime = 2000;
    expect(store.save('quick', s).ok).toBe(true);
    expect(storage.getItem('eichenfurt.save.quick')).not.toBeNull();
    const list = store.slots();
    expect(list.find((x) => x.id === 'slot2')!.meta).toMatchObject({ name: 'Speicherina', raceName: 'Gnomin', playTime: 1234.5 });
    expect(list.find((x) => x.id === 'quick')!.meta!.playTime).toBe(2000);
    expect(store.latest()).toBe('quick');

    const loaded = store.load('slot2');
    expect(loaded.ok).toBe(true);
    if (loaded.ok) expect(loaded.state.playTime).toBe(1234.5);

    store.save('auto', s);
    expect(store.latest()).toBe('auto');
    store.remove('auto');
    expect(store.latest()).toBe('quick');
    expect(store.slots().find((x) => x.id === 'auto')!.meta).toBeNull();
  });

  it('beschädigte Plätze zeigen Fehler (und soweit möglich Metadaten) und zählen nicht als jüngster Stand', () => {
    const storage = new MemoryStorage();
    const store = new SaveStore(storage, 'p.', { now: clock() });
    store.save('slot1', newGame());
    const text = storage.getItem('p.save.slot1')!;
    const f = JSON.parse(text);
    f.data.inventory.gold = 1e6;
    f.savedAt = '2099-01-01T00:00:00.000Z';
    storage.setItem('p.save.slot3', JSON.stringify(f));
    storage.setItem('p.save.slot4', 'kein json');
    const list = store.slots();
    const s3 = list.find((x) => x.id === 'slot3')!;
    expect(s3.error).toMatch(/beschädigt/);
    expect(s3.meta?.name).toBe('Speicherina');
    const s4 = list.find((x) => x.id === 'slot4')!;
    expect(s4.error).toMatch(/JSON/);
    expect(s4.meta).toBeNull();
    expect(list.find((x) => x.id === 'slot1')!.error).toBeUndefined();
    expect(store.latest()).toBe('slot1');
    expect(store.load('slot3').ok).toBe(false);
  });

  it('Speicherfehler werden gemeldet, nicht geworfen', () => {
    const broken: KeyValueStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {
        throw new Error('nope');
      },
    };
    const store = new SaveStore(broken);
    const r = store.save('slot1', newGame());
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/Speichern fehlgeschlagen/);
    expect(store.slots().every((x) => x.error)).toBe(true);
    expect(store.load('slot1').ok).toBe(false);
    expect(() => store.remove('slot1')).not.toThrow();
    expect(store.latest()).toBeNull();
    expect(store.save('slot9' as never, newGame()).ok).toBe(false);
  });

  it('Standardpräfix', () => {
    const storage = new MemoryStorage();
    new SaveStore(storage).save('auto', newGame());
    expect(storage.getItem('eichenfurt.save.auto')).toBeTruthy();
  });
});
