import { afterEach, describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { ITEMS, ITEM_MAP } from '../src/data/items';
import { MERCHANTS, MERCHANT_MAP } from '../src/data/merchants';
import { QUEST_MAP } from '../src/data/quests';
import { defaultAppearance } from '../src/data/races';
import type { QuestDef } from '../src/data/types';
import { addItem, countItem, usedSlots } from '../src/systems/inventory';
import { createNewGame } from '../src/systems/newgame';
import { startQuest } from '../src/systems/quests';
import type { GameState } from '../src/systems/state';
import { capacityOf } from '../src/systems/stats';
import {
  buy,
  effectiveMarkup,
  ensureMerchant,
  markupModifiers,
  merchantOffers,
  priceToBuy,
  priceToSell,
  restockMerchants,
  sell,
  sellableItems,
} from '../src/systems/trade';

/** Halbelfin: kein Volksrabatt (Weltgewandt der Menschen wird eigens geprüft) */
const newGame = (race: Parameters<typeof defaultAppearance>[0] = 'half_elf'): GameState =>
  createNewGame({ name: 'Händlerin', appearance: defaultAppearance(race, 'f'), outfitId: 'traveler', id: 't', now: '2026-01-01T00:00:00.000Z' });
const snap = (s: GameState) => JSON.stringify(s);

function fillBag(s: GameState, free: number) {
  const n = capacityOf(s) - usedSlots(s.inventory) - free;
  if (n > 0) addItem(s.inventory, 'shirt_plain', n, Infinity, { force: true });
}

const ALL_FLAGS = [...new Set(MERCHANTS.flatMap((m) => (m.flagModifiers ?? []).map((f) => f.flag)))];
function* flagCombos(flags: string[] = ALL_FLAGS): Generator<string[]> {
  for (let mask = 0; mask < 1 << flags.length; mask++) yield flags.filter((_, i) => mask & (1 << i));
}
/**
 * Preise eines Händlers hängen nur von seinen eigenen Flag-Modifikatoren ab – je Händler genügen daher dessen
 * Flag-Kombinationen (statt aller Kombinationen aller Händler, die mit jedem neuen Modifikator exponentiell wachsen).
 */
const merchantFlags = (m: (typeof MERCHANTS)[number]) => [...new Set((m.flagModifiers ?? []).map((f) => f.flag))];
function withFlags(flags: string[]): GameState {
  const s = newGame();
  for (const f of flags) s.world.flags[f] = true;
  return s;
}

const fixtures: string[] = [];
afterEach(() => {
  for (const id of fixtures.splice(0)) delete QUEST_MAP[id];
});

describe('Preise', () => {
  it('effectiveMarkup: Flags multiplizieren, nie unter minSellFactor', () => {
    const s = newGame();
    expect(effectiveMarkup(s, 'merchant.tavern')).toBeCloseTo(1.2);
    s.world.flags['tavern.regular'] = true;
    expect(effectiveMarkup(s, 'merchant.tavern')).toBeCloseTo(1.02);
    s.world.flags['berthold.angry'] = true;
    expect(effectiveMarkup(s, 'merchant.tavern')).toBeCloseTo(1.2 * 0.85 * 1.3);
    delete s.world.flags['tavern.regular'];
    expect(effectiveMarkup(s, 'merchant.tavern')).toBeCloseTo(1.56);
    s.world.flags['thorgrim.friend'] = true;
    expect(effectiveMarkup(s, 'merchant.smith')).toBeCloseTo(1.17);
    s.world.flags['thorgrim.friend'] = false; // falsch gesetzt = nicht gesetzt
    expect(effectiveMarkup(s, 'merchant.smith')).toBeCloseTo(1.3);
    for (const combo of flagCombos()) {
      const st = withFlags(combo);
      for (const m of MERCHANTS) expect(effectiveMarkup(st, m.id)).toBeGreaterThanOrEqual(CONFIG.trade.minSellFactor);
    }
  });

  it('Weltgewandt (Menschen): 5 % Rabatt bei allen Händlern, nie unter dem Grundwert, als Hinweis sichtbar', () => {
    const s = newGame();
    const h = newGame('human');
    for (const m of MERCHANTS) {
      expect(effectiveMarkup(h, m.id)).toBeCloseTo(Math.max(1, effectiveMarkup(s, m.id) * 0.95));
      expect(markupModifiers(h, m.id)).toContain('Weltgewandt (−5 %)');
      expect(markupModifiers(s, m.id)).not.toContain('Weltgewandt (−5 %)');
      for (const it of ITEMS) {
        expect(priceToBuy(h, m.id, it.id)).toBeLessThanOrEqual(priceToBuy(s, m.id, it.id));
        expect(priceToBuy(h, m.id, it.id)).toBeGreaterThanOrEqual(Math.max(1, it.value));
        expect(priceToSell(h, m.id, it.id)).toBeLessThanOrEqual(priceToBuy(h, m.id, it.id));
      }
    }
  });

  it('Formel: max(Wert, ceil(Wert × Aufschlag)) ohne Gleitkomma-Ausreißer, mindestens 1', () => {
    for (const m of MERCHANTS) {
      for (const combo of flagCombos(merchantFlags(m))) {
        const s = withFlags(combo);
        const mk = effectiveMarkup(s, m.id);
        for (const it of ITEMS) {
          const exact = Math.ceil(Math.round(it.value * mk * 1e6) / 1e6);
          expect(priceToBuy(s, m.id, it.id), `${m.id}/${it.id}`).toBe(Math.max(1, it.value, exact));
          const sellExact = Math.min(Math.floor(Math.round(it.value * m.buyRate * 1e6) / 1e6), Math.floor(it.value * 0.5));
          expect(priceToSell(s, m.id, it.id), `${m.id}/${it.id}`).toBe(Math.max(0, sellExact));
        }
      }
    }
  });

  it('Invariante: kein Gewinn durch Kauf bei A und Verkauf bei B – für alle Gegenstände, Händlerpaare und Flag-Kombinationen', () => {
    let checked = 0;
    let expected = 0;
    // Ankaufspreise hängen nicht von Flags ab
    const base = newGame();
    for (const combo of flagCombos(ALL_FLAGS.slice(0, 4))) {
      const s = withFlags(combo);
      for (const it of ITEMS) for (const b of MERCHANTS) expect(priceToSell(s, b.id, it.id)).toBe(priceToSell(base, b.id, it.id));
    }
    for (const a of MERCHANTS) {
      // Fremde Flags ändern die Preise dieses Händlers nicht (Grundlage der Reduktion)
      const foreign = ALL_FLAGS.filter((f) => !merchantFlags(a).includes(f));
      expect(effectiveMarkup(withFlags(foreign), a.id)).toBe(effectiveMarkup(base, a.id));
      const combos = [...flagCombos(merchantFlags(a))];
      expected += combos.length * ITEMS.length * MERCHANTS.length;
      for (const combo of combos) {
        const s = withFlags(combo);
        for (const it of ITEMS) {
          const pb = priceToBuy(s, a.id, it.id);
          expect(pb).toBeGreaterThanOrEqual(it.value);
          expect(pb).toBeGreaterThanOrEqual(1);
          expect(Number.isInteger(pb)).toBe(true);
          for (const b of MERCHANTS) {
            const ps = priceToSell(s, b.id, it.id);
            expect(Number.isInteger(ps)).toBe(true);
            expect(ps).toBeGreaterThanOrEqual(0);
            expect(ps).toBeLessThanOrEqual(Math.floor(it.value * CONFIG.trade.maxBuyFactor));
            expect(ps, `${it.id}: kaufen bei ${a.id}, verkaufen bei ${b.id}, Flags ${combo.join('+')}`).toBeLessThanOrEqual(pb);
            checked++;
          }
        }
      }
    }
    expect(checked).toBe(expected);
  });

  it('unbekannte Händler/Gegenstände', () => {
    const s = newGame();
    expect(priceToSell(s, 'merchant.nope', 'bread')).toBe(0);
    expect(priceToSell(s, 'merchant.general', 'nope')).toBe(0);
    expect(priceToBuy(s, 'merchant.general', 'nope')).toBe(Infinity);
    expect(merchantOffers(s, 'merchant.nope')).toEqual([]);
    expect(sellableItems(s, 'merchant.nope')).toEqual([]);
    expect(() => ensureMerchant(s, 'merchant.nope')).toThrow();
  });
});

describe('Kaufen', () => {
  it('ändert Gold, Händlergold, Bestand und Inventar gemeinsam', () => {
    const s = newGame();
    const price = priceToBuy(s, 'merchant.general', 'bread');
    const mg = s.merchants['merchant.general'].gold;
    const r = buy(s, 'merchant.general', 'bread', 3);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.message).toContain(`${3 * price} Gold`);
    expect(s.inventory.gold).toBe(CONFIG.startGold - 3 * price);
    expect(s.merchants['merchant.general'].gold).toBe(mg + 3 * price);
    expect(s.merchants['merchant.general'].stock.bread).toBe(5);
    expect(countItem(s.inventory, 'bread')).toBe(5);
  });

  it('Fehlerfälle ändern nichts', () => {
    const s = newGame();
    const before = snap(s);
    const cases: [string, string, number, RegExp][] = [
      ['merchant.general', 'bread', 0, /Menge/],
      ['merchant.general', 'bread', -2, /Menge/],
      ['merchant.general', 'bread', 1.5, /Menge/],
      ['merchant.general', 'bread', NaN, /Menge/],
      ['merchant.general', 'bread', Infinity, /Menge/],
      ['merchant.general', 'bread', 9, /nur noch 8/],
      ['merchant.general', 'sword_long', 1, /nicht vorrätig/],
      ['merchant.general', 'unknown', 1, /Unbekannt/],
      ['merchant.nope', 'bread', 1, /Unbekannt/],
      ['merchant.smith', 'chainmail', 1, /Gold/],
      ['merchant.herbalist', 'potion_cleanse', 1, /nicht vorrätig/], // requiresFlag
    ];
    for (const [m, i, q, re] of cases) {
      const r = buy(s, m, i, q);
      expect(r.ok, `${m}/${i}/${q}`).toBe(false);
      if (!r.ok) expect(r.reason).toMatch(re);
      expect(snap(s)).toBe(before);
    }
  });

  it('voller Rucksack verhindert den Kauf', () => {
    const s = newGame();
    fillBag(s, 0);
    const before = snap(s);
    const r = buy(s, 'merchant.general', 'lantern', 1);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/Platz/);
    expect(snap(s)).toBe(before);
    // aufstockbarer Teilstapel passt noch
    expect(buy(s, 'merchant.general', 'bread', 2).ok).toBe(true);
  });

  it('Doppelklick: Wiederholungen gelingen nur, solange Bestand und Gold reichen', () => {
    const s = newGame();
    s.inventory.gold = 10_000;
    let ok = 0;
    for (let i = 0; i < 20; i++) if (buy(s, 'merchant.general', 'lantern', 1).ok) ok++;
    expect(ok).toBe(2);
    expect(countItem(s.inventory, 'lantern')).toBe(2);
    expect(s.merchants['merchant.general'].stock.lantern ?? 0).toBe(0);

    const t = newGame();
    const p = priceToBuy(t, 'merchant.tavern', 'ale');
    t.inventory.gold = p * 3 + (p - 1);
    let n = 0;
    for (let i = 0; i < 10; i++) if (buy(t, 'merchant.tavern', 'ale', 1).ok) n++;
    expect(n).toBe(3);
    expect(t.inventory.gold).toBe(p - 1);
  });

  it('fehlschlagender Kauf legt keinen Händlerzustand an', () => {
    const s = newGame();
    delete s.merchants['merchant.farm'];
    expect(buy(s, 'merchant.farm', 'hoe', 5).ok).toBe(false);
    expect(s.merchants['merchant.farm']).toBeUndefined();
    expect(buy(s, 'merchant.farm', 'hoe', 1).ok).toBe(true);
    expect(s.merchants['merchant.farm'].stock.hoe ?? 0).toBe(0);
  });

  it('requiresFlag: Ware erscheint erst mit gesetztem Flag', () => {
    const s = newGame();
    s.inventory.gold = 500;
    expect(merchantOffers(s, 'merchant.herbalist').some((o) => o.item === 'potion_cleanse')).toBe(false);
    s.world.flags['mirella.cleanse_unlocked'] = true;
    const offer = merchantOffers(s, 'merchant.herbalist').find((o) => o.item === 'potion_cleanse');
    expect(offer).toEqual({ item: 'potion_cleanse', qty: 2, price: priceToBuy(s, 'merchant.herbalist', 'potion_cleanse') });
    expect(buy(s, 'merchant.herbalist', 'potion_cleanse', 2).ok).toBe(true);
    expect(merchantOffers(s, 'merchant.herbalist').some((o) => o.item === 'potion_cleanse')).toBe(false); // qty 0
  });
});

describe('Verkaufen', () => {
  it('ändert alles gemeinsam; verkaufte Ware ist zurückkaufbar (teurer)', () => {
    const s = newGame();
    addItem(s.inventory, 'river_pearl', 2, capacityOf(s));
    const ps = priceToSell(s, 'merchant.general', 'river_pearl');
    expect(ps).toBe(13);
    const mg = s.merchants['merchant.general'].gold;
    const r = sell(s, 'merchant.general', 'river_pearl', 2);
    expect(r.ok).toBe(true);
    expect(s.inventory.gold).toBe(CONFIG.startGold + 26);
    expect(s.merchants['merchant.general'].gold).toBe(mg - 26);
    expect(s.merchants['merchant.general'].stock.river_pearl).toBe(2);
    expect(countItem(s.inventory, 'river_pearl')).toBe(0);
    const offer = merchantOffers(s, 'merchant.general').find((o) => o.item === 'river_pearl');
    expect(offer?.qty).toBe(2);
    expect(offer!.price).toBeGreaterThanOrEqual(30);
    expect(buy(s, 'merchant.general', 'river_pearl', 1).ok).toBe(true);
    expect(s.inventory.gold).toBe(CONFIG.startGold + 26 - offer!.price);
  });

  it('Fehlerfälle ändern nichts (Besitz, Kategorie, Ablehnung, Quest, noSell, Händlergold, wertlos, Menge)', () => {
    const s = newGame();
    for (const id of ['robe_scholar', 'wheel_fitting', 'amulet_star_bound', 'apple', 'sword_long', 'iron_ingot']) addItem(s.inventory, id, 1, capacityOf(s));
    s.merchants['merchant.smith'].gold = 2;
    const before = snap(s);
    const cases: [string, string, number, RegExp][] = [
      ['merchant.general', 'lantern', 1, /nicht in deinem Rucksack/],
      ['merchant.general', 'bread', 3, /nur 2/],
      ['merchant.general', 'bread', 0, /Menge/],
      ['merchant.general', 'bread', -1, /Menge/],
      ['merchant.general', 'bread', 0.5, /Menge/],
      ['merchant.general', 'bread', NaN, /Menge/],
      ['merchant.tavern', 'sword_long', 1, /kauft so etwas nicht/],
      ['merchant.smith', 'robe_scholar', 1, /kauft so etwas nicht/],
      ['merchant.herbalist', 'iron_ingot', 1, /kauft so etwas nicht/],
      ['merchant.general', 'wheel_fitting', 1, /Questgegenstand/],
      ['merchant.smith', 'amulet_star_bound', 1, /nicht weggeben/],
      ['merchant.general', 'apple', 1, /kein Gold wert/],
      ['merchant.smith', 'iron_ingot', 1, /nicht genug Gold/],
      ['merchant.nope', 'bread', 1, /Unbekannt/],
    ];
    for (const [m, i, q, re] of cases) {
      const r = sell(s, m, i, q);
      expect(r.ok, `${m}/${i}/${q}`).toBe(false);
      if (!r.ok) expect(r.reason, `${m}/${i}`).toMatch(re);
      expect(snap(s)).toBe(before);
    }
  });

  it('Quest-gesperrte Gegenstände sind nicht verkäuflich', () => {
    const q: QuestDef = {
      id: 'test_trade_lock',
      title: 'Perlenjagd',
      giver: 'jasper',
      summary: '',
      stages: [
        { id: 'a', journal: 'A', objectives: [{ id: 'f', text: 'f', type: 'flag', flag: 'test.never' }], next: 'b' },
        { id: 'b', journal: 'B', objectives: [{ id: 'p', text: 'Perlen', type: 'item', item: 'river_pearl', count: 9 }] },
      ],
      endings: { default: { title: 'x', journal: 'x', status: 'completed' } },
    };
    QUEST_MAP[q.id] = q;
    fixtures.push(q.id);
    const s = newGame();
    addItem(s.inventory, 'river_pearl', 1, capacityOf(s));
    expect(sell(s, 'merchant.general', 'river_pearl', 1).ok).toBe(true);
    addItem(s.inventory, 'river_pearl', 1, capacityOf(s));
    startQuest(s, q.id); // Perlen in späterer Stufe → gesperrt
    const r = sell(s, 'merchant.general', 'river_pearl', 1);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain('Perlenjagd');
    const row = sellableItems(s, 'merchant.general').find((x) => x.item === 'river_pearl');
    expect(row?.allowed).toBe(false);
  });

  it('Doppelklick beim Verkauf: nur solange Besitz und Händlergold reichen', () => {
    const s = newGame();
    addItem(s.inventory, 'river_pearl', 5, capacityOf(s));
    s.merchants['merchant.general'].gold = 13 * 3 + 5;
    let n = 0;
    for (let i = 0; i < 10; i++) if (sell(s, 'merchant.general', 'river_pearl', 1).ok) n++;
    expect(n).toBe(3);
    expect(countItem(s.inventory, 'river_pearl')).toBe(2);
    expect(s.merchants['merchant.general'].gold).toBe(5);
  });

  it('sellableItems listet je Gegenstand eine Zeile mit Grund', () => {
    const s = newGame();
    addItem(s.inventory, 'bread', 25, capacityOf(s));
    addItem(s.inventory, 'letter_elder', 1, capacityOf(s));
    const rows = sellableItems(s, 'merchant.tavern');
    expect(rows.map((r) => r.item)).toEqual(['bread', 'potion_heal_small', 'letter_elder']);
    const bread = rows[0];
    expect(bread).toEqual({ item: 'bread', qty: 27, price: priceToSell(s, 'merchant.tavern', 'bread'), allowed: true });
    expect(rows[1].allowed).toBe(false);
    expect(rows[1].reason).toBeTruthy();
    expect(rows[2].allowed).toBe(false);
  });
});

describe('Auffüllen', () => {
  it('füllt restock-Ware auf, reduziert nie, Gold erholt sich bis zum Grundbetrag, einmal pro Tag', () => {
    const s = newGame();
    s.inventory.gold = 5000;
    const g = s.merchants['merchant.general'];
    expect(buy(s, 'merchant.general', 'bread', 8).ok).toBe(true);
    expect(buy(s, 'merchant.general', 'hat_feather', 1).ok).toBe(true); // restock: false
    addItem(s.inventory, 'cheese', 6, capacityOf(s));
    expect(sell(s, 'merchant.general', 'cheese', 6).ok).toBe(true);
    expect(g.stock.cheese).toBe(10);
    g.gold = 10;

    restockMerchants(s); // gleicher Tag → nichts
    expect(g.stock.bread ?? 0).toBe(0);
    expect(g.gold).toBe(10);

    s.world.day += 1;
    restockMerchants(s);
    expect(g.stock.bread).toBe(8);
    expect(g.stock.cheese).toBe(10); // nie reduzieren
    expect(g.stock.hat_feather ?? 0).toBe(0);
    expect(g.gold).toBe(10 + Math.ceil(0.5 * 420));
    expect(g.lastRestockDay).toBe(s.world.day);

    restockMerchants(s);
    expect(g.gold).toBe(10 + Math.ceil(0.5 * 420));

    s.world.day += 1;
    restockMerchants(s);
    expect(g.gold).toBe(420);

    g.gold = 900; // über Grundgold → bleibt
    s.world.day += 1;
    restockMerchants(s);
    expect(g.gold).toBe(900);
  });

  it('mehrere vergangene Tage erholen Gold entsprechend', () => {
    const s = newGame();
    const t = s.merchants['merchant.tavern'];
    t.gold = 0;
    s.world.day += 1;
    restockMerchants(s);
    expect(t.gold).toBe(110);
    t.gold = 0;
    s.world.day += 3;
    restockMerchants(s);
    expect(t.gold).toBe(MERCHANT_MAP['merchant.tavern'].gold);
  });

  it('ensureMerchant legt Zustand aus der Definition an (auch requiresFlag-Ware)', () => {
    const s = newGame();
    delete s.merchants['merchant.herbalist'];
    const m = ensureMerchant(s, 'merchant.herbalist');
    expect(m.gold).toBe(320);
    expect(m.stock.potion_cleanse).toBe(2);
    expect(m.lastRestockDay).toBe(s.world.day);
    expect(ensureMerchant(s, 'merchant.herbalist')).toBe(m);
  });

  it('alle Händlerwaren existieren', () => {
    for (const m of MERCHANTS) for (const e of m.stock) expect(ITEM_MAP[e.item], `${m.id}:${e.item}`).toBeDefined();
  });
});
