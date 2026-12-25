import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { ITEM_MAP, OUTFITS, START_ITEMS } from '../src/data/items';
import { MERCHANTS } from '../src/data/merchants';
import { RACES, defaultAppearance } from '../src/data/races';
import type { RaceId } from '../src/data/types';
import { START_REGION } from '../src/data/world';
import { addItem, countItem, equipItem, isOverloaded, ownedCount, usedSlots } from '../src/systems/inventory';
import { createNewGame, sanitizeName } from '../src/systems/newgame';
import { RACE_HERO } from '../src/data/hero';
import type { GameState } from '../src/systems/state';
import { capacityOf, computeStats } from '../src/systems/stats';
import { MINUTES_PER_DAY, advanceTime, formatClock, minutesUntil, nightFactorAt, sleepUntil } from '../src/systems/time';
import { buy } from '../src/systems/trade';

const newGame = (race: RaceId = 'human', outfitId = 'traveler'): GameState =>
  createNewGame({ name: 'Neu', appearance: defaultAppearance(race, 'm'), outfitId, id: 'ng', now: '2026-02-03T04:05:06.000Z' });

describe('createNewGame', () => {
  it('Startwerte aus CONFIG, Spawn, Zeit, Händler', () => {
    const s = newGame();
    const st = computeStats(s);
    expect(s.version).toBe(CONFIG.saveVersion);
    expect(s.id).toBe('ng');
    expect(s.created).toBe('2026-02-03T04:05:06.000Z');
    expect(s.playTime).toBe(0);
    expect(s.inventory.gold).toBe(CONFIG.startGold);
    expect(s.player.hp).toBe(computeStats(s).maxHp);
    expect(s.player.stamina).toBe(st.maxStamina);
    expect(s.player.cursed).toBe(false);
    const sp = START_REGION.spawns.find((x) => x.id === START_REGION.startSpawn)!;
    expect(s.player).toMatchObject({ areaId: sp.area, x: sp.pos[0], y: 0, z: sp.pos[1], yaw: sp.yaw });
    expect(s.world).toEqual({
      day: CONFIG.time.startDay,
      minute: CONFIG.time.startMinute,
      pickupsTaken: [],
      chests: {},
      chestsOpened: [],
      dropped: [],
      flags: { 'bg.folk_hero': true, 'class.fighter': true },
      encounters: {},
      traps: {},
      unlocked: [],
      found: [],
      checks: {},
    });
    expect(s.character.hero).toEqual({ classId: 'fighter', background: 'folk_hero', bonusTalent: 'ueberreden', level: 1, xp: 0, statUps: {} });
    expect(s.quests).toEqual({});
    expect(s.dialog).toEqual({ visited: [], chosen: [] });
    for (const m of MERCHANTS) {
      const ms = s.merchants[m.id];
      expect(ms.gold).toBe(m.gold);
      expect(ms.lastRestockDay).toBe(CONFIG.time.startDay);
      for (const e of m.stock) expect(ms.stock[e.item]).toBe(e.qty);
    }
    expect(Object.keys(s.merchants).length).toBe(MERCHANTS.length);
  });

  it('jede Startkleidung ist ausgerüstet, Startgegenstände + Extras im Rucksack (alle Rassen)', () => {
    for (const race of RACES.map((r) => r.id)) {
      for (const o of OUTFITS) {
        const s = newGame(race, o.id);
        expect(s.character.outfit).toBe(o.id);
        expect(s.inventory.equipment).toEqual(o.equipment);
        for (const id of Object.values(o.equipment)) expect(countItem(s.inventory, id!)).toBe(0);
        const expected: Record<string, number> = {};
        for (const it of [...START_ITEMS, ...(o.extraItems ?? [])]) expected[it.id] = (expected[it.id] ?? 0) + it.qty;
        for (const [id, n] of Object.entries(expected)) expect(countItem(s.inventory, id), `${race}/${o.id}/${id}`).toBe(n);
        expect(s.inventory.stacks.reduce((n, x) => n + x.qty, 0)).toBe(Object.values(expected).reduce((a, b) => a + b, 0));
        expect(isOverloaded(s)).toBe(false);
        expect(s.player.hp).toBeLessThanOrEqual(computeStats(s).maxHp);
        expect(s.player.stamina).toBe(computeStats(s).maxStamina);
        expect(s.character.appearance.race).toBe(race);
      }
    }
  });

  it('unbekannte Kleidung → erste Kleidung; Name und Aussehen werden bereinigt; IDs eindeutig', () => {
    const app = { ...defaultAppearance('orc', 'f'), hairStyle: 'nonsense', height: 7 };
    const s = createNewGame({ name: '   Grm    die  Starke   ', appearance: app, outfitId: 'astronaut' });
    expect(s.character.outfit).toBe(OUTFITS[0].id);
    expect(s.character.name).toBe('Grm die Starke');
    expect(s.character.appearance.hairStyle).not.toBe('nonsense');
    expect(s.character.appearance.height).toBe(1);
    expect(typeof s.id).toBe('string');
    expect(s.id).not.toBe(createNewGame({ name: 'x', appearance: app, outfitId: 'ranger' }).id);
    expect(Number.isNaN(Date.parse(s.created))).toBe(false);
    expect(sanitizeName('')).toBe('Namenlos');
    expect(sanitizeName('a'.repeat(100)).length).toBeLessThanOrEqual(24);
  });

  it('Startausstattung ist gültig', () => {
    for (const o of OUTFITS) for (const [slot, id] of Object.entries(o.equipment)) expect(ITEM_MAP[id!]?.slot, `${o.id}.${slot}`).toBe(slot);
    for (const it of START_ITEMS) expect(ITEM_MAP[it.id]).toBeDefined();
  });
});

describe('computeStats', () => {
  it('Mensch, Reisekleidung (Standardheld Kämpfer: Kraft 3 + 1)', () => {
    const s = newGame('human', 'traveler');
    expect(computeStats(s)).toEqual({
      maxHp: 20 + 8 + 2 * 4, // Grundwert + Kämpfer + 2 × Kraft
      maxStamina: CONFIG.player.baseMaxStamina,
      protection: 0, // Kleidung schützt nicht
      speedMul: 1,
      staminaRegen: CONFIG.player.staminaRegen + 6, // Eichenstab
      capacity: CONFIG.inventory.baseSlots + 2,
      light: 0,
      stealth: 0,
    });
  });

  it('Volksboni für alle Völker; Leben nach der Heldenformel (kein Rassen-Lebensbonus außer Zwergen)', () => {
    for (const r of RACES) {
      const s = newGame(r.id, 'peasant'); // Landvolk: keine Rüstung, keine Boni
      const st = computeStats(s);
      expect(st.capacity, r.id).toBe(CONFIG.inventory.baseSlots + (r.bonus.slots ?? 0));
      expect(capacityOf(s)).toBe(st.capacity);
      const kraft = 3 + (RACE_HERO[r.id].statBonus.kraft ?? 0);
      expect(st.maxHp, r.id).toBe(20 + 8 + 2 * kraft + (r.id === 'dwarf' ? 4 : 0));
      expect(st.maxStamina, r.id).toBe(CONFIG.player.baseMaxStamina + (r.bonus.maxStamina ?? 0));
      expect(st.speedMul, r.id).toBeCloseTo(r.bonus.speed ?? 1);
      expect(st.staminaRegen, r.id).toBe(CONFIG.player.staminaRegen + (r.bonus.staminaRegen ?? 0));
      expect(st.protection, r.id).toBe(0);
    }
  });

  it('Ausrüstung: Summen, Tempo-Multiplikator, Licht = Maximum, Schutz, negative Werte', () => {
    const s = newGame('wood_elf', 'scholar');
    expect(computeStats(s).light).toBe(9);
    expect(computeStats(s).maxStamina).toBe(CONFIG.player.baseMaxStamina + 5); // Robe
    s.inventory.gold = 1000;
    expect(buy(s, 'merchant.smith', 'chainmail', 1).ok).toBe(true);
    expect(buy(s, 'merchant.smith', 'boots_riding', 1).ok).toBe(true);
    equipItem(s, 'chainmail');
    equipItem(s, 'boots_riding');
    const st = computeStats(s);
    expect(st.speedMul).toBeCloseTo(1.08 * (1 + 0.05));
    expect(st.protection).toBe(2); // Kettenhemd: mittlere Rüstung
    const hpBefore = st.maxHp;
    addItem(s.inventory, 'amulet_star_bound', 1, capacityOf(s));
    equipItem(s, 'amulet_star_bound');
    const st2 = computeStats(s);
    expect(st2.maxHp).toBe(hpBefore - 1);
    expect(st2.maxStamina).toBe(CONFIG.player.baseMaxStamina + 25);
    expect(st2.staminaRegen).toBe(CONFIG.player.staminaRegen + 10 + 6);
  });

  it('Segen von Elinor: +5 Leben', () => {
    const s = newGame();
    const base = computeStats(s).maxHp;
    s.world.flags['blessing.elinor'] = true;
    expect(computeStats(s).maxHp).toBe(base + 5);
  });

  it('unbekannte Rasse fällt auf Mensch zurück', () => {
    const s = newGame();
    (s.character.appearance as { race: string }).race = 'kobold';
    expect(computeStats(s).capacity).toBe(CONFIG.inventory.baseSlots + 2);
  });
});

describe('Zeit', () => {
  it('advanceTime: Minuten, Tageswechsel, ungültige Werte', () => {
    const s = newGame();
    s.world.minute = 600;
    expect(advanceTime(s, 30)).toEqual({ daysPassed: 0 });
    expect(s.world.minute).toBe(630);
    expect(advanceTime(s, MINUTES_PER_DAY - 630 + 10)).toEqual({ daysPassed: 1 });
    expect(s.world).toMatchObject({ day: 2, minute: 10 });
    expect(advanceTime(s, 3 * MINUTES_PER_DAY)).toEqual({ daysPassed: 3 });
    expect(s.world.day).toBe(5);
    const before = JSON.stringify(s);
    for (const m of [0, -5, NaN, Infinity]) expect(advanceTime(s, m)).toEqual({ daysPassed: 0 });
    expect(JSON.stringify(s)).toBe(before);
    advanceTime(s, 0.25);
    expect(s.world.minute).toBeCloseTo(10.25);
  });

  it('Tageswechsel füllt Händler genau einmal pro Tag auf', () => {
    const s = newGame();
    s.inventory.gold = 1000;
    expect(buy(s, 'merchant.general', 'bread', 8).ok).toBe(true);
    s.world.minute = 23 * 60;
    advanceTime(s, 30);
    expect(s.merchants['merchant.general'].stock.bread ?? 0).toBe(0);
    advanceTime(s, 60); // Mitternacht überschritten
    expect(s.merchants['merchant.general'].stock.bread).toBe(8);
    expect(buy(s, 'merchant.general', 'bread', 8).ok).toBe(true);
    advanceTime(s, 600); // gleicher Tag
    expect(s.merchants['merchant.general'].stock.bread ?? 0).toBe(0);
    for (const m of Object.values(s.merchants)) expect(m.lastRestockDay).toBe(s.world.day);
  });

  it('vex.leaving → vex.departed beim nächsten Tageswechsel', () => {
    const s = newGame();
    s.world.flags['vex.leaving'] = true;
    advanceTime(s, 60);
    expect(s.world.flags['vex.departed']).toBeUndefined();
    advanceTime(s, MINUTES_PER_DAY);
    expect(s.world.flags['vex.departed']).toBe(true);
  });

  it('sleepUntil: über Mitternacht, am selben Tag, mindestens eine Stunde', () => {
    const s = newGame();
    s.world.day = 4;
    s.world.minute = 22 * 60 + 17.5;
    expect(sleepUntil(s, 7 * 60)).toEqual({ daysPassed: 1 });
    expect(s.world).toMatchObject({ day: 5, minute: 420 });
    s.world.minute = 3 * 60;
    expect(sleepUntil(s, 7 * 60)).toEqual({ daysPassed: 0 });
    expect(s.world).toMatchObject({ day: 5, minute: 420 });
    s.world.minute = 6 * 60 + 30;
    expect(sleepUntil(s, 7 * 60)).toEqual({ daysPassed: 1 });
    expect(s.world).toMatchObject({ day: 6, minute: 420 });
    expect(sleepUntil(s, 7 * 60)).toEqual({ daysPassed: 1 });
    expect(s.world).toMatchObject({ day: 7, minute: 420 });
    expect(minutesUntil(0, 7 * 60)).toBe(420);
    expect(minutesUntil(419, 7 * 60)).toBe(1441);
    expect(minutesUntil(100, -60)).toBe(1280); // -60 ≙ 23:00
  });

  it('sleepUntil löst das Auffüllen aus', () => {
    const s = newGame();
    s.inventory.gold = 500;
    buy(s, 'merchant.tavern', 'ale', 12);
    sleepUntil(s, CONFIG.time.wakeMinute);
    expect(s.merchants['merchant.tavern'].stock.ale).toBe(12);
  });

  it('nightFactorAt: 0 mittags, 1 um Mitternacht, weiche Dämmerung 5–7 und 19–21 Uhr', () => {
    expect(nightFactorAt(12 * 60)).toBe(0);
    expect(nightFactorAt(0)).toBe(1);
    expect(nightFactorAt(3 * 60)).toBe(1);
    expect(nightFactorAt(22 * 60)).toBe(1);
    for (const h of [7, 9, 12, 15, 19]) expect(nightFactorAt(h * 60)).toBe(0);
    expect(nightFactorAt(5 * 60)).toBe(1);
    expect(nightFactorAt(21 * 60)).toBe(1);
    expect(nightFactorAt(6 * 60)).toBeCloseTo(0.5);
    expect(nightFactorAt(20 * 60)).toBeCloseTo(0.5);
    expect(nightFactorAt(5.5 * 60)).toBeGreaterThan(0.5);
    expect(nightFactorAt(19.5 * 60)).toBeLessThan(0.5);
    // monoton in der Dämmerung, stetig über den ganzen Tag (inkl. Mitternacht)
    let prev = nightFactorAt(-1);
    for (let m = 0; m <= MINUTES_PER_DAY; m += 1) {
      const v = nightFactorAt(m);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
      expect(Math.abs(v - prev)).toBeLessThan(0.03);
      if (m > 300 && m <= 420) expect(v).toBeLessThanOrEqual(prev);
      if (m > 1140 && m <= 1260) expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
    expect(nightFactorAt(MINUTES_PER_DAY + 720)).toBe(0);
    expect(nightFactorAt(-720)).toBe(0);
  });

  it('formatClock', () => {
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(7 * 60 + 5.9)).toBe('07:05');
    expect(formatClock(23 * 60 + 59)).toBe('23:59');
    expect(formatClock(MINUTES_PER_DAY + 61)).toBe('01:01');
  });
});

describe('Zusammenspiel', () => {
  it('Startinventar: Plätze und Besitz', () => {
    const s = newGame('halfling', 'peasant');
    expect(usedSlots(s.inventory)).toBe(3);
    expect(ownedCount(s.inventory, 'sickle')).toBe(1);
    expect(capacityOf(s)).toBe(CONFIG.inventory.baseSlots - 2);
  });
});
