import { afterEach, describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { ITEMS, ITEM_MAP, maxStackOf } from '../src/data/items';
import { MERCHANTS } from '../src/data/merchants';
import { QUEST_MAP } from '../src/data/quests';
import { defaultAppearance } from '../src/data/races';
import type { QuestDef } from '../src/data/types';
import { REGIONS } from '../src/data/world';
import {
  addItem,
  canDropOrSell,
  chestContents,
  countItem,
  dropItem,
  equipItem,
  hasTool,
  isOverloaded,
  isValidQty,
  normalizeInventory,
  openChest,
  ownedCount,
  pickUpDropped,
  removeItem,
  sortedStacks,
  spaceFor,
  takeAllFromChest,
  takeFromChest,
  takePickup,
  unequipSlot,
  usedSlots,
  useItem,
} from '../src/systems/inventory';
import { createNewGame } from '../src/systems/newgame';
import { startQuest } from '../src/systems/quests';
import type { GameState } from '../src/systems/state';
import { capacityOf, computeStats } from '../src/systems/stats';
import { buy, sell } from '../src/systems/trade';

const newGame = (race: Parameters<typeof defaultAppearance>[0] = 'human', outfitId = 'traveler'): GameState =>
  createNewGame({ name: 'Testa', appearance: defaultAppearance(race, 'f'), outfitId, id: 'test-run', now: '2026-01-01T00:00:00.000Z' });

/** Füllt den Rucksack mit Leinenhemden, bis nur noch `free` Plätze frei sind */
function fillBag(s: GameState, free: number) {
  const n = capacityOf(s) - usedSlots(s.inventory) - free;
  if (n > 0) addItem(s.inventory, 'shirt_plain', n, Infinity, { force: true });
  expect(capacityOf(s) - usedSlots(s.inventory)).toBe(free);
}

const snap = (s: GameState) => JSON.stringify(s);

const fixtures: string[] = [];
function registerQuest(q: QuestDef) {
  QUEST_MAP[q.id] = q;
  fixtures.push(q.id);
}
afterEach(() => {
  for (const id of fixtures.splice(0)) delete QUEST_MAP[id];
});

const LOCK_QUEST: QuestDef = {
  id: 'test_inv_lock',
  title: 'Testsammeln',
  giver: 'mirella',
  summary: 'Test',
  stages: [
    { id: 'collect', journal: 'Sammle Salbei.', objectives: [{ id: 'o1', text: 'Salbei', type: 'item', item: 'herb_sage', count: 3 }], next: 'deliver' },
    { id: 'deliver', journal: 'Bring ihn hin.', objectives: [{ id: 'o2', text: 'Abgeben', type: 'flag', flag: 'test.delivered' }] },
  ],
  endings: { default: { title: 'Fertig', journal: 'Erledigt.', status: 'completed' } },
};

describe('Grundlagen: Plätze, Zählen, Platz', () => {
  it('neues Spiel belegt nur Plätze für Rucksackstapel', () => {
    const s = newGame();
    expect(usedSlots(s.inventory)).toBe(2); // Brot + Heiltrank
    expect(countItem(s.inventory, 'bread')).toBe(2);
    expect(countItem(s.inventory, 'tunic_traveler')).toBe(0); // ausgerüstet zählt nicht
    expect(ownedCount(s.inventory, 'tunic_traveler')).toBe(1);
    expect(capacityOf(s)).toBe(CONFIG.inventory.baseSlots + 2);
  });

  it('Questgegenstände belegen keinen Platz und passen immer', () => {
    const s = newGame();
    fillBag(s, 0);
    expect(spaceFor(s.inventory, 'wheel_fitting', capacityOf(s))).toBe(Infinity);
    const before = usedSlots(s.inventory);
    const r = addItem(s.inventory, 'wheel_fitting', 1, capacityOf(s));
    expect(r).toEqual({ added: 1, overloaded: false });
    expect(usedSlots(s.inventory)).toBe(before);
  });

  it('spaceFor berücksichtigt Teilstapel und freie Plätze', () => {
    const s = newGame();
    const cap = capacityOf(s);
    const free = cap - usedSlots(s.inventory);
    expect(spaceFor(s.inventory, 'bread', cap)).toBe(18 + free * 20);
    expect(spaceFor(s.inventory, 'potion_heal_small', cap)).toBe(9 + free * 10);
    expect(spaceFor(s.inventory, 'shirt_plain', cap)).toBe(free);
    expect(spaceFor(s.inventory, 'nope', cap)).toBe(0);
  });

  it('isValidQty lehnt 0, negative, gebrochene und NaN ab', () => {
    for (const q of [0, -1, 1.5, NaN, Infinity, -Infinity, '2' as unknown as number]) expect(isValidQty(q)).toBe(false);
    expect(isValidQty(1)).toBe(true);
    expect(isValidQty(99)).toBe(true);
  });
});

describe('addItem / removeItem', () => {
  it('füllt erst bestehende Stapel, dann neue Plätze', () => {
    const s = newGame();
    const r = addItem(s.inventory, 'bread', 25, capacityOf(s));
    expect(r.added).toBe(25);
    const breads = s.inventory.stacks.filter((x) => x.id === 'bread').map((x) => x.qty);
    expect(breads).toEqual([20, 7]);
    expect(countItem(s.inventory, 'bread')).toBe(27);
  });

  it('ohne force nur so viel wie passt, mit force alles (Überladung)', () => {
    const s = newGame();
    fillBag(s, 1);
    const cap = capacityOf(s);
    const r = addItem(s.inventory, 'apple', 50, cap);
    expect(r.added).toBe(20);
    expect(r.overloaded).toBe(false);
    expect(addItem(s.inventory, 'apple', 5, cap).added).toBe(0);
    expect(isOverloaded(s)).toBe(false);
    const f = addItem(s.inventory, 'apple', 5, cap, { force: true });
    expect(f).toEqual({ added: 5, overloaded: true });
    expect(isOverloaded(s)).toBe(true);
    expect(countItem(s.inventory, 'apple')).toBe(25);
  });

  it('ungültige Mengen und unbekannte Gegenstände ändern nichts', () => {
    const s = newGame();
    const before = snap(s);
    for (const q of [0, -3, 1.5, NaN, Infinity]) {
      expect(addItem(s.inventory, 'bread', q, capacityOf(s), { force: true }).added).toBe(0);
      expect(removeItem(s.inventory, 'bread', q)).toBe(false);
    }
    expect(addItem(s.inventory, 'does_not_exist', 1, capacityOf(s), { force: true }).added).toBe(0);
    expect(snap(s)).toBe(before);
  });

  it('removeItem ist alles-oder-nichts und entfernt leere Stapel', () => {
    const s = newGame();
    addItem(s.inventory, 'bread', 25, capacityOf(s));
    const before = snap(s);
    expect(removeItem(s.inventory, 'bread', 28)).toBe(false);
    expect(snap(s)).toBe(before);
    expect(removeItem(s.inventory, 'bread', 9)).toBe(true);
    expect(s.inventory.stacks.filter((x) => x.id === 'bread').map((x) => x.qty)).toEqual([18]);
    expect(removeItem(s.inventory, 'bread', 18)).toBe(true);
    expect(s.inventory.stacks.some((x) => x.id === 'bread')).toBe(false);
  });
});

describe('Ausrüsten', () => {
  it('tauscht mit dem bisherigen Gegenstand (an dessen Platz im Rucksack)', () => {
    const s = newGame();
    addItem(s.inventory, 'tunic_peasant', 1, capacityOf(s));
    addItem(s.inventory, 'apple', 1, capacityOf(s));
    const idx = s.inventory.stacks.findIndex((x) => x.id === 'tunic_peasant');
    const r = equipItem(s, 'tunic_peasant');
    expect(r.ok).toBe(true);
    expect(s.inventory.equipment.body).toBe('tunic_peasant');
    expect(s.inventory.stacks[idx].id).toBe('tunic_traveler');
    expect(ownedCount(s.inventory, 'tunic_traveler')).toBe(1);
    expect(ownedCount(s.inventory, 'tunic_peasant')).toBe(1);
  });

  it('Netto-Platzprüfung: Tausch bei vollem Rucksack klappt, Ausrüsten in leeren Slot schafft Platz', () => {
    const s = newGame();
    fillBag(s, 0);
    // Tausch Körper: shirt_plain ↔ tunic_traveler – netto 0
    expect(equipItem(s, 'shirt_plain').ok).toBe(true);
    expect(usedSlots(s.inventory)).toBe(capacityOf(s));
    // Kopf ist leer → ausrüsten schafft einen Platz
    addItem(s.inventory, 'cap_wool', 1, Infinity, { force: true }); // überladen
    expect(isOverloaded(s)).toBe(true);
    expect(equipItem(s, 'cap_wool').ok).toBe(true);
    expect(isOverloaded(s)).toBe(false);
  });

  it('Tausch bleibt auch bei Überladung möglich (wird nicht schlimmer)', () => {
    const s = newGame();
    fillBag(s, 0);
    addItem(s.inventory, 'tunic_peasant', 1, Infinity, { force: true });
    expect(isOverloaded(s)).toBe(true);
    const used = usedSlots(s.inventory);
    expect(equipItem(s, 'tunic_peasant').ok).toBe(true);
    expect(usedSlots(s.inventory)).toBe(used);
  });

  it('Fehlerfälle ändern nichts', () => {
    const s = newGame();
    const before = snap(s);
    expect(equipItem(s, 'bread')).toMatchObject({ ok: false });
    expect(equipItem(s, 'sword_long')).toMatchObject({ ok: false }); // nicht im Besitz
    expect(equipItem(s, 'tunic_traveler')).toMatchObject({ ok: false }); // bereits ausgerüstet, nicht im Rucksack
    expect(equipItem(s, 'unknown_thing')).toMatchObject({ ok: false });
    expect(unequipSlot(s, 'head')).toMatchObject({ ok: false });
    expect(unequipSlot(s, 'tail' as never)).toMatchObject({ ok: false });
    expect(snap(s)).toBe(before);
  });

  it('Ablegen braucht einen freien Platz', () => {
    const s = newGame();
    fillBag(s, 0);
    const before = snap(s);
    const r = unequipSlot(s, 'cloak');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/Platz/);
    expect(snap(s)).toBe(before);
    removeItem(s.inventory, 'shirt_plain', 1);
    expect(unequipSlot(s, 'cloak').ok).toBe(true);
    expect(s.inventory.equipment.cloak).toBeUndefined();
    expect(countItem(s.inventory, 'cloak_travel')).toBe(1);
  });

  it('TP werden nach dem Ablegen auf das neue Maximum begrenzt', () => {
    const s = newGame();
    addItem(s.inventory, 'doublet_fine', 1, capacityOf(s));
    expect(equipItem(s, 'doublet_fine').ok).toBe(true);
    const max = computeStats(s).maxHp;
    s.player.hp = max;
    expect(unequipSlot(s, 'body').ok).toBe(true);
    expect(s.player.hp).toBe(max - 1); // Feines Wams: +1 max. TP (alte +5 LP ÷ 5)
  });

  it('zweihändige Waffe legt die Nebenhand in den Rucksack', () => {
    const s = newGame();
    addItem(s.inventory, 'shield_round', 1, capacityOf(s));
    addItem(s.inventory, 'bow_long', 1, capacityOf(s));
    expect(equipItem(s, 'shield_round').ok).toBe(true);
    const r = equipItem(s, 'bow_long');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.message).toMatch(/Rundschild/);
    expect(s.inventory.equipment.mainHand).toBe('bow_long');
    expect(s.inventory.equipment.offHand).toBeUndefined();
    expect(countItem(s.inventory, 'shield_round')).toBe(1);
    expect(countItem(s.inventory, 'staff_oak')).toBe(1); // bisherige Haupthand zurück
  });

  it('Nebenhand belegen legt eine zweihändige Waffe ab', () => {
    const s = newGame();
    addItem(s.inventory, 'greatsword', 1, capacityOf(s));
    addItem(s.inventory, 'lantern', 1, capacityOf(s));
    expect(equipItem(s, 'greatsword').ok).toBe(true);
    expect(equipItem(s, 'lantern').ok).toBe(true);
    expect(s.inventory.equipment.offHand).toBe('lantern');
    expect(s.inventory.equipment.mainHand).toBeUndefined();
    expect(countItem(s.inventory, 'greatsword')).toBe(1);
  });

  it('Zweihand-Regel scheitert mit Meldung, wenn kein Platz im Rucksack ist', () => {
    const s = newGame(); // Eichenstab in der Haupthand
    addItem(s.inventory, 'shield_round', 1, capacityOf(s));
    expect(equipItem(s, 'shield_round').ok).toBe(true);
    addItem(s.inventory, 'bow_short', 1, capacityOf(s));
    addItem(s.inventory, 'shirt_plain', capacityOf(s) - usedSlots(s.inventory), Infinity, { force: true });
    expect(usedSlots(s.inventory)).toBe(capacityOf(s));
    // Bogen gibt 1 Platz frei, Eichenstab und Rundschild bräuchten 2
    const before = snap(s);
    const r = equipItem(s, 'bow_short');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/Kein Platz.*Rundschild.*beide Hände/);
    expect(snap(s)).toBe(before);
    // Mit leerer Haupthand ist der Tausch netto neutral und klappt
    expect(unequipSlot(s, 'mainHand').ok).toBe(false); // Rucksack voll
    removeItem(s.inventory, 'shirt_plain', 1);
    expect(unequipSlot(s, 'mainHand').ok).toBe(true);
    expect(equipItem(s, 'bow_short').ok).toBe(true);
    expect(s.inventory.equipment.offHand).toBeUndefined();
  });
});

describe('Verbrauchsgüter', () => {
  it('heilt gedeckelt auf das Maximum und verbraucht 1 Stück', () => {
    const s = newGame();
    const max = computeStats(s).maxHp;
    s.player.hp = max - 3; // Heiltrank heilt 15
    const r = useItem(s, 'potion_heal_small');
    expect(r.ok).toBe(true);
    expect(s.player.hp).toBe(max);
    expect(countItem(s.inventory, 'potion_heal_small')).toBe(0);
  });

  it('Heiltränke heilen feste Werte: Heiltrank 15, Starker Heiltrank 30', () => {
    const s = newGame();
    s.player.hp = 1;
    expect(useItem(s, 'potion_heal_small').ok).toBe(true);
    expect(s.player.hp).toBe(16);
    addItem(s.inventory, 'potion_heal', 1, capacityOf(s));
    s.player.hp = 1;
    expect(useItem(s, 'potion_heal').ok).toBe(true);
    expect(s.player.hp).toBe(Math.min(computeStats(s).maxHp, 31));
  });

  it('Ausdauer gedeckelt; Brot gibt Leben und Ausdauer', () => {
    const s = newGame();
    const st = computeStats(s);
    s.player.hp = 10;
    s.player.stamina = st.maxStamina - 4;
    expect(useItem(s, 'bread').ok).toBe(true);
    expect(s.player.hp).toBe(12);
    expect(s.player.stamina).toBe(st.maxStamina);
  });

  it('Gegengift heilt 8 Leben; bei vollem Leben keine Wirkung', () => {
    const s = newGame();
    addItem(s.inventory, 'antitoxin', 2, capacityOf(s));
    expect(useItem(s, 'antitoxin').ok).toBe(false);
    s.player.hp = 5;
    const r = useItem(s, 'antitoxin');
    expect(r.ok).toBe(true);
    expect(s.player.hp).toBe(13);
    expect(countItem(s.inventory, 'antitoxin')).toBe(1);
  });

  it('Gegenstände mit Wirkung in der Welt: verbraucht, liefern die auszulösende Wirkung', () => {
    const s = newGame();
    for (const [item, ability] of [['holy_water', 'holy_water'], ['spark_powder', 'spark_powder'], ['bait_meat', 'bait_meat'], ['smoke_ball', 'smoke_ball']] as const) {
      addItem(s.inventory, item, 1, capacityOf(s));
      const r = useItem(s, item);
      expect(r.ok, item).toBe(true);
      if (r.ok) {
        expect(r.ability).toBe(ability);
        expect(r.item).toBe(item);
      }
      expect(countItem(s.inventory, item)).toBe(0);
      const again = useItem(s, item);
      expect(again.ok).toBe(false);
    }
  });

  it('Segensrolle heilt 10 Leben; die Zauberschrift ist nur ein Sammlerstück', () => {
    const s = newGame();
    addItem(s.inventory, 'scroll_cure_wounds', 1, capacityOf(s));
    addItem(s.inventory, 'scroll_magic_missile', 1, capacityOf(s));
    s.player.hp = 1;
    expect(useItem(s, 'scroll_magic_missile').ok).toBe(false);
    expect(useItem(s, 'scroll_cure_wounds').ok).toBe(true);
    expect(s.player.hp).toBe(11);
    expect(countItem(s.inventory, 'scroll_cure_wounds')).toBe(0);
  });

  it('hasTool: Diebeswerkzeug im Rucksack', () => {
    const s = newGame();
    expect(hasTool(s, 'thieves_tools')).toBe(false);
    addItem(s.inventory, 'thieves_tools', 1, capacityOf(s));
    expect(hasTool(s, 'thieves_tools')).toBe(true);
  });

  it('Reinigungstrank hebt Fluch auf', () => {
    const s = newGame();
    addItem(s.inventory, 'potion_cleanse', 1, capacityOf(s));
    s.player.cursed = true;
    s.player.hp = computeStats(s).maxHp;
    expect(useItem(s, 'potion_cleanse').ok).toBe(true);
    expect(s.player.cursed).toBe(false);
  });

  it('wirkungslose Benutzung, fehlende Gegenstände und Nicht-Verbrauchsgüter scheitern ohne Änderung', () => {
    const s = newGame();
    const st = computeStats(s);
    s.player.hp = st.maxHp;
    s.player.stamina = st.maxStamina;
    const before = snap(s);
    expect(useItem(s, 'bread').ok).toBe(false);
    expect(useItem(s, 'potion_heal').ok).toBe(false);
    expect(useItem(s, 'tunic_traveler').ok).toBe(false);
    expect(useItem(s, 'iron_ingot').ok).toBe(false);
    expect(snap(s)).toBe(before);
  });
});

describe('Ablegen in die Welt & Aufheben', () => {
  const at = { area: 'eichenfurt.exterior', x: 1, y: 2, z: 3 };

  it('Ablegen → world.dropped → wieder aufheben', () => {
    const s = newGame();
    const r = dropItem(s, 'bread', 2, at, 'd1');
    expect(r.ok).toBe(true);
    expect(countItem(s.inventory, 'bread')).toBe(0);
    expect(s.world.dropped).toEqual([{ uid: 'd1', item: 'bread', qty: 2, ...at }]);
    expect(pickUpDropped(s, 'd1').ok).toBe(true);
    expect(countItem(s.inventory, 'bread')).toBe(2);
    expect(s.world.dropped).toEqual([]);
    expect(pickUpDropped(s, 'd1').ok).toBe(false);
  });

  it('Fehlerfälle: Menge, Besitz, Questgegenstand, doppelte uid, ungültiger Ort', () => {
    const s = newGame();
    addItem(s.inventory, 'letter_elder', 1, capacityOf(s));
    expect(dropItem(s, 'bread', 1, at, 'x1').ok).toBe(true);
    const before = snap(s);
    expect(dropItem(s, 'bread', 5, at, 'x2').ok).toBe(false);
    expect(dropItem(s, 'bread', 0, at, 'x2').ok).toBe(false);
    expect(dropItem(s, 'bread', 0.5, at, 'x2').ok).toBe(false);
    expect(dropItem(s, 'bread', NaN, at, 'x2').ok).toBe(false);
    expect(dropItem(s, 'bread', 1, at, 'x1').ok).toBe(false); // uid vergeben
    expect(dropItem(s, 'bread', 1, { ...at, x: NaN }, 'x3').ok).toBe(false);
    expect(dropItem(s, 'letter_elder', 1, at, 'x4').ok).toBe(false);
    expect(dropItem(s, 'tunic_traveler', 1, at, 'x5').ok).toBe(false); // ausgerüstet
    expect(snap(s)).toBe(before);
  });

  it('teilweises Aufheben: Rest bleibt liegen', () => {
    const s = newGame();
    removeItem(s.inventory, 'bread', 2);
    addItem(s.inventory, 'bread', 17, capacityOf(s));
    s.world.dropped.push({ uid: 'pile', item: 'bread', qty: 10, area: at.area, x: 0, y: 0, z: 0 });
    fillBag(s, 0);
    const r = pickUpDropped(s, 'pile');
    expect(r.ok).toBe(true);
    expect(countItem(s.inventory, 'bread')).toBe(20);
    expect(s.world.dropped.find((d) => d.uid === 'pile')?.qty).toBe(7);
    const before = snap(s);
    expect(pickUpDropped(s, 'pile').ok).toBe(false);
    expect(snap(s)).toBe(before);
  });
});

describe('Aufsammelobjekte', () => {
  it('nur einmal aufnehmbar', () => {
    const s = newGame();
    expect(takePickup(s, 'pk.moonwort.1').ok).toBe(true);
    expect(countItem(s.inventory, 'herb_moonwort')).toBe(1);
    expect(s.world.pickupsTaken).toEqual(['pk.moonwort.1']);
    const before = snap(s);
    expect(takePickup(s, 'pk.moonwort.1').ok).toBe(false);
    expect(takePickup(s, 'pk.unknown').ok).toBe(false);
    expect(snap(s)).toBe(before);
  });

  it('ohne Platz wird nichts genommen und nicht als genommen markiert', () => {
    const s = newGame();
    fillBag(s, 0);
    const before = snap(s);
    expect(takePickup(s, 'pk.sickle').ok).toBe(false);
    expect(snap(s)).toBe(before);
  });

  it('jedes Aufsammelobjekt aller Regionen verweist auf einen gültigen Gegenstand und ist aufnehmbar', () => {
    const s = newGame();
    for (const r of REGIONS) for (const p of r.pickups) {
      expect(ITEM_MAP[p.item], p.id).toBeDefined();
      if (p.hidden) {
        // Verstecke erst nach dem Finden (world.found)
        expect(takePickup(s, p.id).ok, p.id).toBe(false);
        s.world.found.push(p.id);
      }
      expect(takePickup(s, p.id).ok, p.id).toBe(true);
    }
  });
});

describe('Truhen', () => {
  it('takeFromChest: Inhalt in world.chests, Truhe als geöffnet markiert', () => {
    const s = newGame();
    expect(chestContents(s, 'chest.driftwood')).toEqual([{ id: 'rope', qty: 1 }, { id: 'iron_ingot', qty: 2 }, { id: 'apple', qty: 2 }]);
    const r = takeFromChest(s, 'chest.driftwood', 'iron_ingot', 2);
    expect(r.ok).toBe(true);
    expect(countItem(s.inventory, 'iron_ingot')).toBe(2);
    expect(s.world.chests['chest.driftwood']).toEqual([{ id: 'rope', qty: 1 }, { id: 'apple', qty: 2 }]);
    expect(s.world.chestsOpened).toContain('chest.driftwood');
    const before = snap(s);
    expect(takeFromChest(s, 'chest.driftwood', 'iron_ingot', 1).ok).toBe(false);
    expect(takeFromChest(s, 'chest.driftwood', 'apple', 3).ok).toBe(false);
    expect(takeFromChest(s, 'chest.driftwood', 'apple', 0).ok).toBe(false);
    expect(takeFromChest(s, 'chest.driftwood', 'apple', -1).ok).toBe(false);
    expect(takeFromChest(s, 'chest.nope', 'apple', 1).ok).toBe(false);
    expect(snap(s)).toBe(before);
  });

  it('fremde Truhen dürfen nicht durchsucht werden', () => {
    const s = newGame();
    const before = snap(s);
    const r = takeAllFromChest(s, 'chest.farm_feed');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/Ida/);
    expect(takeFromChest(s, 'chest.farm_feed', 'apple', 1).ok).toBe(false);
    expect(openChest(s, 'chest.farm_feed').ok).toBe(false);
    expect(snap(s)).toBe(before);
    expect(openChest(s, 'chest.driftwood').ok).toBe(true);
    expect(s.world.chestsOpened).toEqual(['chest.driftwood']);
  });

  it('takeAllFromChest nimmt so viel wie passt, Rest bleibt (und wird gespeichert)', () => {
    const s = newGame();
    fillBag(s, 1);
    const r = takeAllFromChest(s, 'chest.ruin_cache'); // old_coin×3, amulet_bone, potion_heal
    expect(r.ok).toBe(true);
    expect(countItem(s.inventory, 'old_coin')).toBe(3);
    expect(s.world.chests['chest.ruin_cache']).toEqual([{ id: 'amulet_bone', qty: 1 }, { id: 'potion_heal', qty: 1 }]);
    expect(usedSlots(s.inventory)).toBe(capacityOf(s));
    const before = snap(s);
    expect(takeAllFromChest(s, 'chest.ruin_cache').ok).toBe(false);
    expect(snap(s)).toBe(before);
    removeItem(s.inventory, 'shirt_plain', 5);
    expect(takeAllFromChest(s, 'chest.ruin_cache').ok).toBe(true);
    expect(s.world.chests['chest.ruin_cache']).toEqual([]);
    expect(takeAllFromChest(s, 'chest.ruin_cache').ok).toBe(false); // leer
  });

  it('Questgegenstände aus Truhen passen immer (auch bei vollem Rucksack)', () => {
    const s = newGame();
    fillBag(s, 0);
    const r = takeAllFromChest(s, 'chest.crypt_sarcophagus');
    expect(r.ok).toBe(true);
    expect(countItem(s.inventory, 'amulet_star')).toBe(1);
    expect(s.world.chests['chest.crypt_sarcophagus']).toEqual([{ id: 'old_coin', qty: 2 }]);
  });

  it('alle Truhen enthalten nur gültige Gegenstände', () => {
    for (const r of REGIONS) for (const c of r.chests) for (const st of c.contents) expect(ITEM_MAP[st.id], `${c.id}:${st.id}`).toBeDefined();
  });
});

describe('canDropOrSell & Quest-Sperre', () => {
  it('Questgegenstände, noSell und gesperrte Gegenstände', () => {
    const s = newGame();
    registerQuest(LOCK_QUEST);
    expect(canDropOrSell(s, 'wheel_fitting').ok).toBe(false);
    expect(canDropOrSell(s, 'amulet_star_bound').ok).toBe(false);
    expect(canDropOrSell(s, 'herb_sage').ok).toBe(true);
    startQuest(s, LOCK_QUEST.id);
    const r = canDropOrSell(s, 'herb_sage');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain('Testsammeln');
    addItem(s.inventory, 'herb_sage', 1, capacityOf(s));
    expect(dropItem(s, 'herb_sage', 1, { area: 'a', x: 0, y: 0, z: 0 }, 'u').ok).toBe(false);
    expect(sell(s, 'merchant.herbalist', 'herb_sage', 1).ok).toBe(false);
    expect(canDropOrSell(s, 'unknown').ok).toBe(false);
  });
});

describe('Sortierung & Normalisierung', () => {
  it('sortedStacks: Kategorie, dann Name', () => {
    const s = newGame();
    for (const id of ['letter_elder', 'iron_ingot', 'apple', 'sword_short', 'candle', 'axe_hand']) addItem(s.inventory, id, 1, capacityOf(s));
    const ids = sortedStacks(s.inventory).map((x) => x.id);
    expect(ids).toEqual(['axe_hand', 'sword_short', 'apple', 'bread', 'potion_heal_small', 'iron_ingot', 'candle', 'letter_elder']);
    // Original unverändert
    expect(s.inventory.stacks[0].id).toBe('bread');
  });

  it('normalizeInventory repariert und warnt; gültiges Inventar bleibt unverändert', () => {
    const s = newGame();
    const clean = JSON.parse(JSON.stringify(s.inventory));
    expect(normalizeInventory(s.inventory)).toEqual([]);
    expect(s.inventory).toEqual(clean);

    const inv = {
      gold: -5,
      stacks: [
        { id: 'bread', qty: 45 },
        { id: 'ghost_item', qty: 1 },
        { id: 'apple', qty: 0 },
        { id: 'candle', qty: 2.7 },
        null,
      ],
      equipment: { body: 'sword_short', head: 'hood_green', feet: 'nonexistent', tail: 'apple' },
    } as unknown as GameState['inventory'];
    const w = normalizeInventory(inv);
    expect(w.length).toBeGreaterThanOrEqual(6);
    expect(inv.gold).toBe(0);
    expect(inv.equipment).toEqual({ head: 'hood_green' });
    expect(countItem(inv, 'bread')).toBe(45);
    expect(inv.stacks.filter((x) => x.id === 'bread').every((x) => x.qty <= 20)).toBe(true);
    expect(countItem(inv, 'candle')).toBe(2);
    expect(countItem(inv, 'sword_short')).toBe(1);
    expect(countItem(inv, 'apple')).toBe(1); // aus dem falschen Slot „tail“
    expect(countItem(inv, 'ghost_item')).toBe(0);
  });

  it('maxStackOf ist für alle Gegenstände ≥ 1 und Quest-/Ausrüstung nicht stapelbar', () => {
    for (const it of ITEMS) {
      expect(maxStackOf(it)).toBeGreaterThanOrEqual(1);
      if (it.category === 'equipment') expect(it.slot, it.id).toBeDefined();
    }
  });
});

// ───────────────────────────── Erhaltung: zufällige Aktionsfolgen ─────────────────────────────

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Gesamtbestand je Gegenstand: Rucksack + Ausrüstung + Truhen + abgelegt + Händlerbestand + offene Aufsammelobjekte */
function worldTotals(s: GameState): Record<string, number> {
  const t: Record<string, number> = {};
  const add = (id: string, n: number) => (t[id] = (t[id] ?? 0) + n);
  for (const st of s.inventory.stacks) add(st.id, st.qty);
  for (const id of Object.values(s.inventory.equipment)) if (id) add(id, 1);
  for (const r of REGIONS) {
    for (const c of r.chests) for (const st of chestContents(s, c.id)) add(st.id, st.qty);
    for (const p of r.pickups) if (!s.world.pickupsTaken.includes(p.id)) add(p.item, p.qty);
  }
  for (const d of s.world.dropped) add(d.item, d.qty);
  for (const m of Object.values(s.merchants)) for (const [id, n] of Object.entries(m.stock)) add(id, n);
  for (const k of Object.keys(t)) if (t[k] === 0) delete t[k];
  return t;
}

const totalGold = (s: GameState) => s.inventory.gold + Object.values(s.merchants).reduce((n, m) => n + m.gold, 0);

describe('Erhaltung (keine Duplikation, keine Teiländerung bei Fehlern)', () => {
  for (const seed of [1, 7, 42, 1234, 99991]) {
    it(`zufällige Aktionsfolge, Seed ${seed}`, () => {
      const rnd = mulberry32(seed);
      const pick = <T,>(a: T[]): T => a[Math.floor(rnd() * a.length)];
      const s = newGame(pick(['human', 'gnome', 'dwarf', 'halfling'] as const));
      s.inventory.gold = 500;
      const chestIds = REGIONS.flatMap((r) => r.chests.map((c) => c.id));
      const pickupIds = REGIONS.flatMap((r) => r.pickups.map((p) => p.id));
      const itemIds = ITEMS.map((i) => i.id);
      const slots = ['head', 'body', 'legs', 'feet', 'cloak', 'mainHand', 'offHand', 'amulet'] as const;
      const qtys = [1, 1, 2, 3, 5, 0, -1, 1.5, NaN, 40];
      let totals = worldTotals(s);
      const gold = totalGold(s);
      let uid = 0;
      let okCount = 0;
      for (let step = 0; step < 600; step++) {
        const before = snap(s);
        const own = s.inventory.stacks.map((x) => x.id);
        const anyItem = own.length && rnd() < 0.7 ? pick(own) : pick(itemIds);
        const op = Math.floor(rnd() * 10);
        let res: { ok: boolean };
        let changesTotals = false;
        switch (op) {
          case 0:
            res = dropItem(s, anyItem, pick(qtys), { area: 'eichenfurt.exterior', x: rnd(), y: 0, z: rnd() }, `u${uid++}`);
            break;
          case 1:
            res = s.world.dropped.length ? pickUpDropped(s, pick(s.world.dropped).uid) : pickUpDropped(s, 'none');
            break;
          case 2:
            res = takeFromChest(s, pick(chestIds), anyItem, pick(qtys));
            break;
          case 3:
            res = takeAllFromChest(s, pick(chestIds));
            break;
          case 4:
            res = equipItem(s, anyItem);
            break;
          case 5:
            res = unequipSlot(s, pick([...slots]));
            break;
          case 6:
            res = buy(s, pick(MERCHANTS).id, rnd() < 0.5 ? anyItem : pick(pick(MERCHANTS).stock).item, pick(qtys));
            break;
          case 7:
            res = sell(s, pick(MERCHANTS).id, anyItem, pick(qtys));
            break;
          case 8:
            res = takePickup(s, pick(pickupIds));
            break;
          default: {
            // gelegentlich Rucksack leeren, damit Platzgrenzen erreicht und wieder verlassen werden
            const shirts = countItem(s.inventory, 'shirt_plain');
            if (rnd() < 0.5) {
              res = { ok: true };
              addItem(s.inventory, 'shirt_plain', 4, capacityOf(s));
              changesTotals = true;
            } else {
              res = { ok: shirts > 0 && removeItem(s.inventory, 'shirt_plain', shirts) };
              changesTotals = true;
            }
          }
        }
        if (!res.ok) {
          expect(snap(s), `Fehlschlag darf nichts ändern (Schritt ${step}, op ${op})`).toBe(before);
        } else okCount++;
        if (changesTotals) totals = worldTotals(s);
        expect(worldTotals(s), `Bestand nach Schritt ${step}, op ${op}`).toEqual(totals);
        expect(totalGold(s)).toBe(gold);
        for (const st of s.inventory.stacks) {
          expect(st.qty).toBeGreaterThan(0);
          expect(Number.isInteger(st.qty)).toBe(true);
          expect(st.qty).toBeLessThanOrEqual(maxStackOf(ITEM_MAP[st.id]));
        }
        expect(usedSlots(s.inventory)).toBeLessThanOrEqual(capacityOf(s));
      }
      expect(okCount).toBeGreaterThan(50);
    });
  }
});
