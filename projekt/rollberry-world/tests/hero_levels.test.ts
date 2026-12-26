import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { ABILITIES, ITEM_ABILITIES } from '../src/data/hero';
import { ITEM_MAP } from '../src/data/items';
import { defaultAppearance } from '../src/data/races';
import type { ClassId, RaceId } from '../src/data/types';
import {
  abilityStats,
  applyLevelUp,
  grantXp,
  hasAbility,
  heroSheet,
  itemAbilitySlots,
  levelForXp,
  levelUpPreview,
  levelUpReady,
  luckyCoins,
  maxHpOf,
  statOf,
  unlockedAbilities,
  xpBounds,
} from '../src/rules/hero';
import { addItem } from '../src/systems/inventory';
import { createNewGame } from '../src/systems/newgame';
import type { GameState } from '../src/systems/state';
import { capacityOf } from '../src/systems/stats';

const game = (race: RaceId, classId: ClassId, background = 'sage'): GameState =>
  createNewGame({ name: 'Stufe', appearance: defaultAppearance(race, 'm'), outfitId: 'traveler', id: 'lv', hero: { classId, background, bonusTalent: race === 'human' ? 'spuersinn' : undefined } });

const snap = (s: GameState) => JSON.stringify(s);

describe('Erfahrung & Stufen', () => {
  it('EP-Tabelle 0/250/650/1200/2000, Höchststufe 5', () => {
    expect(CONFIG.hero.xpTable).toEqual([0, 250, 650, 1200, 2000]);
    expect(xpBounds(1)).toEqual({ prev: 0, next: 250 });
    expect(xpBounds(4)).toEqual({ prev: 1200, next: 2000 });
    expect(xpBounds(5)).toEqual({ prev: 2000, next: null });
    expect([0, 249, 250, 649, 650, 1199, 1200, 1999, 2000, 99999].map(levelForXp)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
  });

  it('grantXp: ganzzahlig, ≥ 0; becameReady genau beim Überschreiten', () => {
    const s = game('dwarf', 'fighter');
    expect(grantXp(s, 100.9, 'x')).toEqual({ gained: 100, levelUpReady: false, becameReady: false, reason: 'x' });
    expect(grantXp(s, -5).gained).toBe(0);
    expect(grantXp(s, NaN).gained).toBe(0);
    expect(grantXp(s, 150)).toMatchObject({ gained: 150, levelUpReady: true, becameReady: true });
    expect(grantXp(s, 10)).toMatchObject({ levelUpReady: true, becameReady: false });
    expect(s.character.hero.xp).toBe(260);
    expect(s.character.hero.level).toBe(1); // Aufstieg nur über das Fenster
  });

  it('Aufstieg 1 → 5: +4 Leben je Stufe (+2 bei Kraft), +1 Wert, neue Fähigkeiten auf 3 und 5', () => {
    const s = game('dwarf', 'fighter');
    expect(levelUpPreview(s)).toBeNull();
    expect(applyLevelUp(s, { stat: 'kraft' }).ok).toBe(false);
    grantXp(s, 2000);
    const hp1 = maxHpOf(s);
    const p = levelUpPreview(s)!;
    expect(p).toMatchObject({ from: 1, to: 2, className: 'Kämpfer', hpGain: 4 });
    expect(p.stats.map((x) => [x.id, x.value, x.max])).toEqual([['kraft', 4, 6], ['geschick', 2, 6], ['magie', 1, 6]]);
    expect(p.newAbility).toBeUndefined();
    expect(p.upgrades).toEqual(['Kampfschrei: Abklingzeit 32 s statt 40 s, Dauer +25 %']);
    s.player.hp = 10;
    const r = applyLevelUp(s, { stat: 'geschick' });
    expect(r.ok).toBe(true);
    expect(s.character.hero).toMatchObject({ level: 2, statUps: { geschick: 1 } });
    expect(maxHpOf(s)).toBe(hp1 + 4);
    expect(s.player.hp).toBe(14); // Zuwachs kommt auch dem aktuellen Leben zugute

    const p3 = levelUpPreview(s)!;
    expect(p3.newAbility?.name).toBe('Standhaft');
    expect(p3.upgrades).toEqual([]);
    expect(applyLevelUp(s, { stat: 'kraft' }).ok).toBe(true);
    expect(maxHpOf(s)).toBe(hp1 + 4 + 4 + 2);
    expect(unlockedAbilities(s)).toEqual(['battle_cry', 'stalwart']);

    const p4 = levelUpPreview(s)!;
    expect(p4.upgrades.length).toBe(2);
    expect(applyLevelUp(s, { stat: 'kraft' }).ok).toBe(true);
    expect(statOf(s, 'kraft')).toBe(6);
    const p5 = levelUpPreview(s)!;
    expect(p5.newAbility?.name).toBe('Unaufhaltsam');
    const before = snap(s);
    const full = applyLevelUp(s, { stat: 'kraft' });
    expect(full.ok).toBe(false);
    if (!full.ok) expect(full.reason).toMatch(/Höchstwert 6/);
    expect(snap(s)).toBe(before);
    expect(applyLevelUp(s, { stat: 'mut' as never }).ok).toBe(false);
    expect(applyLevelUp(s, { stat: 'magie' }).ok).toBe(true);
    expect(s.character.hero.level).toBe(5);
    expect(unlockedAbilities(s)).toEqual(['battle_cry', 'stalwart', 'unstoppable']);
    expect(levelUpReady(s)).toBe(false);
    expect(levelUpPreview(s)).toBeNull();
    const top = applyLevelUp(s, { stat: 'magie' });
    expect(top.ok).toBe(false);
    if (!top.ok) expect(top.reason).toMatch(/höchste Stufe/);
    expect(heroSheet(s)).toMatchObject({ level: 5, xpNext: null, levelUpReady: false });
  });

  it('kein Aufstieg, solange die Einrichtung fehlt', () => {
    const s = game('half_elf', 'bard');
    s.character.hero.needsSetup = true;
    grantXp(s, 300);
    expect(levelUpReady(s)).toBe(false);
    expect(applyLevelUp(s, { stat: 'magie' }).ok).toBe(false);
  });
});

describe('Besonderheiten', () => {
  it('Glückspilz: manche Behälter enthalten 2–6 Münzen mehr, fest je Durchlauf; andere Völker nie', () => {
    const h = game('halfling', 'rogue');
    const ids = Array.from({ length: 60 }, (_, i) => `chest.test_${i}`);
    const coins = ids.map((id) => luckyCoins(h, id));
    expect(coins.every((c) => c === 0 || (c >= 2 && c <= 6))).toBe(true);
    const lucky = coins.filter((c) => c > 0).length;
    expect(lucky).toBeGreaterThan(8);
    expect(lucky).toBeLessThan(35);
    expect(ids.map((id) => luckyCoins(h, id))).toEqual(coins);
    expect(ids.every((id) => luckyCoins(game('gnome', 'rogue'), id) === 0)).toBe(true);
  });
});

describe('Fähigkeiten: Werte nach Magie und Stufe', () => {
  it('Grundwerte aus der Tabelle (Abklingzeit, Dauer, Radius)', () => {
    const want: Record<string, [number, number?, number?]> = {
      battle_cry: [40, 12, 10], stalwart: [60, 15], unstoppable: [90, 15], light: [20, 180, 6], sparks: [35, 15], misty_step: [25],
      shadow: [45, 25], distraction: [30, 10, 15], smoke_bomb: [60, undefined, 8], healing_light: [30], turn_undead: [40, 20, 12],
      sanctuary: [90, 12], track_sight: [20, 30], soothe_beasts: [40, 30, 12], camouflage: [60, 30], calming_song: [35, 20, 10],
      inspiration: [60, 20], echo: [30, 15, 15], dragon_breath: [35, 15],
    };
    expect(ABILITIES.map((a) => a.id).sort()).toEqual(Object.keys(want).sort());
    for (const a of ABILITIES) {
      const [cd, dur, rad] = want[a.id];
      expect(a.cooldown, a.id).toBe(cd);
      if (dur !== undefined) expect(a.duration, a.id).toBe(dur);
      if (rad !== undefined) expect(a.radius, a.id).toBe(rad);
      expect(a.description.length, a.id).toBeGreaterThan(30);
    }
    const byId = Object.fromEntries(ABILITIES.map((a) => [a.id, a]));
    expect(byId.sparks.range).toBe(8);
    expect(byId.misty_step.range).toBe(8);
    expect(byId.distraction.range).toBe(15);
    expect(byId.light.light).toBe(10);
    expect(byId.dragon_breath.effect).toBe('sparks');
    expect(byId.battle_cry.resolves).toBe('scare');
    expect(byId.soothe_beasts.resolves).toBe('calm');
    expect(byId.calming_song.resolves).toBe('calm');
    expect(byId.turn_undead.resolves).toBe('ward');
  });

  it('Magie über 2 verlängert Dauer/Radius um 10 % je Punkt; Stufe 2/4: Abklingzeit −20 %, Wirkung +25 %', () => {
    const w = game('high_elf', 'wizard'); // Magie 3 + 1 = 4 → +20 %
    expect(abilityStats(w, 'light')).toMatchObject({ cooldown: 20, duration: 216, radius: 7.2, light: 10, upgrades: 0 });
    grantXp(w, 2000);
    applyLevelUp(w, { stat: 'magie' }); // Stufe 2, Magie 5 → +30 %
    expect(abilityStats(w, 'light')).toMatchObject({ cooldown: 16, duration: 292.5, radius: 7.8, upgrades: 1 });
    applyLevelUp(w, { stat: 'geschick' }); // 3
    expect(abilityStats(w, 'sparks')).toMatchObject({ cooldown: 35, duration: 19.5, range: 8, upgrades: 0 });
    applyLevelUp(w, { stat: 'geschick' }); // 4
    expect(abilityStats(w, 'light')).toMatchObject({ cooldown: 12.8, upgrades: 2 });
    expect(abilityStats(w, 'sparks')).toMatchObject({ cooldown: 28, upgrades: 1 });
    applyLevelUp(w, { stat: 'geschick' }); // 5
    expect(abilityStats(w, 'misty_step')).toMatchObject({ cooldown: 25, upgrades: 0 });
  });

  it('Heilendes Licht: 10 + 2 × Magie, mit Stärkung', () => {
    const c = game('gnome', 'cleric'); // Magie 4
    expect(abilityStats(c, 'healing_light')!.heal).toBe(18);
    grantXp(c, 250);
    applyLevelUp(c, { stat: 'magie' }); // Magie 5, ×1,25
    expect(abilityStats(c, 'healing_light')!.heal).toBe(Math.round(20 * 1.25));
  });

  it('Furchteinflößend (Orks): Kampfschrei-Flucht × 1,5', () => {
    expect(abilityStats(game('orc', 'fighter'), 'battle_cry')!.duration).toBe(18);
    expect(abilityStats(game('dwarf', 'fighter'), 'battle_cry')!.duration).toBe(12);
  });

  it('Drachenodem für Drachengeborene ab Stufe 1; zählt als Funkenflug', () => {
    const d = game('dragonborn', 'bard');
    expect(unlockedAbilities(d)).toEqual(['calming_song', 'dragon_breath']);
    expect(hasAbility(d, 'dragon_breath')).toBe(true);
    expect(hasAbility(d, 'sparks')).toBe(true);
    expect(hasAbility(game('human', 'bard'), 'sparks')).toBe(false);
    expect(heroSheet(d).abilities.map((a) => a.key)).toEqual(['1', '2', null, null]);
  });

  it('Gegenstände mit Wirkung: feste Werte, Leiste zeigt Bestand', () => {
    const s = game('halfling', 'rogue');
    expect(itemAbilitySlots(s)).toEqual([]);
    addItem(s.inventory, 'bait_meat', 2, capacityOf(s));
    addItem(s.inventory, 'holy_water', 1, capacityOf(s));
    expect(itemAbilitySlots(s).map((x) => [x.item, x.qty])).toEqual([['holy_water', 1], ['bait_meat', 2]]);
    expect(abilityStats(s, 'holy_water')).toMatchObject({ effect: 'turn_undead', radius: 8, duration: 25, resolves: 'ward', cooldown: 0 });
    expect(abilityStats(s, 'spark_powder')).toMatchObject({ effect: 'sparks', range: 6, duration: 15 });
    expect(abilityStats(s, 'bait_meat')).toMatchObject({ effect: 'bait', radius: 15, duration: 40, resolves: 'calm' });
    expect(abilityStats(s, 'smoke_ball')).toMatchObject({ effect: 'smoke_bomb', radius: 8 });
    for (const ia of ITEM_ABILITIES) expect(ITEM_MAP[ia.item]?.use?.ability, ia.id).toBe(ia.id);
    expect(ITEM_MAP.torch).toMatchObject({ slot: 'offHand', stats: { light: 7 } });
  });
});
