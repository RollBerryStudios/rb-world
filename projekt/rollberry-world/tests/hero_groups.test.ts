import { describe, expect, it } from 'vitest';
import { CREATURES, CREATURE_MAP } from '../src/data/hero';
import { defaultAppearance } from '../src/data/races';
import type { ClassId, EncounterDef, RaceId } from '../src/data/types';
import { REGIONS } from '../src/data/world';
import {
  STALWART_FACTOR,
  activeGroups,
  allGroups,
  creatureDamage,
  groupActive,
  groupDef,
  groupDone,
  groupResolvableBy,
  homeRadiusOf,
  isGoblinGroup,
  markParley,
  noticeRadiusFor,
  refreshRespawns,
  resolveGroup,
} from '../src/rules/groups';
import { addItem, equipItem } from '../src/systems/inventory';
import { createNewGame } from '../src/systems/newgame';
import type { GameState } from '../src/systems/state';
import { capacityOf } from '../src/systems/stats';

const game = (race: RaceId, classId: ClassId, outfitId = 'peasant'): GameState =>
  createNewGame({ name: 'Gefahr', appearance: defaultAppearance(race, 'm'), outfitId, id: 'gr', hero: { classId, background: 'sage', bonusTalent: race === 'human' ? 'natur' : undefined } });

const base: EncounterDef = { id: 'enc.test', name: 'Test', area: 'eichenfurt.exterior', center: [0, 0], monsters: [{ id: 'w1', monster: 'wolf', pos: [0, 0] }], leashRadius: 30 };

describe('Kreaturen (SPEC_WELT §4.1)', () => {
  it('12 Kreaturen mit Bemerk-Radius, Tempo, Berührung, Reaktionen wie in der Tabelle', () => {
    const want: Record<string, [string, number, number, number, number, string[]]> = {
      wolf: ['beast', 15, 1.6, 6.0, 4, ['scare', 'calm', 'bait']],
      dire_wolf: ['beast', 18, 1.6, 6.2, 6, ['scare', 'calm', 'bait']],
      worg: ['beast', 16, 1.5, 6.0, 6, ['scare', 'calm', 'bait']],
      rat: ['beast', 6, 1.0, 4.0, 1, ['scare', 'calm', 'bait', 'light']],
      spider_small: ['beast', 8, 1.2, 5.0, 3, ['scare', 'light', 'fire']],
      spider: ['beast', 10, 1.0, 4.5, 5, ['fire', 'light']],
      goblin: ['humanoid', 14, 1.3, 5.2, 3, ['scare', 'calm', 'smoke']],
      goblin_archer: ['humanoid', 18, 1.3, 5.0, 2, ['scare', 'calm', 'smoke']],
      goblin_boss: ['humanoid', 14, 1.2, 4.8, 5, ['parley']],
      skeleton: ['undead', 12, 1.0, 4.2, 5, ['ward', 'light']],
      skeleton_archer: ['undead', 14, 1.0, 4.0, 4, ['ward', 'light']],
      skeleton_captain: ['undead', 14, 1.0, 4.6, 7, ['ward']],
    };
    expect(CREATURES.map((c) => c.id).sort()).toEqual(Object.keys(want).sort());
    for (const c of CREATURES) {
      expect([c.kind, c.noticeRadius, c.walkSpeed, c.chaseSpeed, c.touchDamage, c.reactsTo], c.id).toEqual(want[c.id]);
      expect(c.model, c.id).toBe(c.id); // Modell-ID = Kreatur-ID (src/engine/monsters)
      expect(c.description.length).toBeGreaterThan(30);
    }
    expect(CREATURE_MAP.dire_wolf.scareDuration).toBe(6);
    expect(CREATURE_MAP.skeleton_captain.wardDuration).toBe(8);
    expect(CREATURE_MAP.spider.touchEffect).toEqual({ slow: 3, poison: true });
    expect(CREATURE_MAP.goblin.alertText).toBe('Eindringling!');
  });

  it('alle Gruppen der Regionen verweisen auf bekannte Kreaturen', () => {
    for (const g of allGroups()) for (const m of g.monsters) expect(CREATURE_MAP[m.monster], `${g.id}/${m.id}: ${m.monster}`).toBeDefined();
    expect(allGroups().length).toBe(REGIONS.flatMap((r) => r.encounters ?? []).length);
  });
});

describe('Anwesenheit von Gruppen', () => {
  it('when, ambushFlag, gelöst, respawnDays', () => {
    const s = game('human', 'fighter');
    expect(groupActive(s, base)).toBe(true);
    const night = { ...base, when: [{ hour: [21, 5] as [number, number] }], respawnDays: 3 };
    s.world.minute = 12 * 60;
    expect(groupActive(s, night)).toBe(false);
    s.world.minute = 23 * 60;
    expect(groupActive(s, night)).toBe(true);
    const ambush = { ...base, ambushFlag: 'ruin.amulet_taken' };
    expect(groupActive(s, ambush)).toBe(false);
    s.world.flags['ruin.amulet_taken'] = true;
    expect(groupActive(s, ambush)).toBe(true);
    s.world.encounters['enc.test'] = { done: true, outcome: 'scare', day: s.world.day };
    expect(groupActive(s, base)).toBe(false);
    expect(groupActive(s, night)).toBe(false);
    s.world.day += 3;
    expect(groupDone(s, night)).toBe(false);
    expect(groupActive(s, night)).toBe(true);
    expect(groupActive(s, base)).toBe(false);
  });

  it('Goblin-Gruppen ziehen nach erfolgreicher Unterhandlung ab (goblins.parley_fled / _paid)', () => {
    const goblins = allGroups().filter(isGoblinGroup).map((g) => g.id).sort();
    expect(goblins).toEqual(['enc.goblin_camp', 'enc.mine_boss', 'enc.mine_guards', 'enc.mine_warren']);
    for (const flag of ['goblins.parley_fled', 'goblins.parley_paid']) {
      const s = game('human', 'bard');
      expect(activeGroups(s, 'eichenfurt.mine').map((g) => g.id)).toEqual(expect.arrayContaining(['enc.mine_guards', 'enc.mine_warren', 'enc.mine_boss']));
      s.world.flags[flag] = true;
      for (const id of goblins) expect(groupActive(s, groupDef(id)!), `${flag} ${id}`).toBe(false);
      expect(groupActive(s, groupDef('enc.wolves_den')!)).toBe(true);
    }
  });

  it('homeRadius (Standard 12), resolvedBy', () => {
    expect(homeRadiusOf(base)).toBe(12);
    expect(homeRadiusOf({ ...base, homeRadius: 9 })).toBe(9);
    expect(groupResolvableBy({ ...base, resolvedBy: ['scare', 'calm'] }, 'calm')).toBe(true);
    expect(groupResolvableBy({ ...base, resolvedBy: ['scare', 'calm'] }, 'ward')).toBe(false);
    expect(groupResolvableBy(base, 'scare')).toBe(false);
  });
});

describe('Gruppen lösen', () => {
  it('resolveGroup: Zustand, EP (Gruppe/Parameter/Standard), onResolve zurück, einmalig', () => {
    const s = game('human', 'ranger');
    const def = groupDef('enc.wolves_den')!;
    const r = resolveGroup(s, 'enc.wolves_den', 'calm');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(s.world.encounters['enc.wolves_den']).toEqual({ done: true, outcome: 'calm', day: s.world.day });
    expect(r.xp?.gained).toBe(def.xp ?? 100);
    expect(r.effects).toEqual(def.onResolve ?? def.onDefeat ?? []);
    expect(resolveGroup(s, 'enc.wolves_den', 'scare').ok).toBe(false);
    expect(resolveGroup(s, 'enc.nowhere', 'calm').ok).toBe(false);
    const s2 = game('human', 'ranger');
    expect(resolveGroup(s2, 'enc.wolves_den', 'scare', 0)).toMatchObject({ ok: true, xp: null });
    expect(s2.character.hero.xp).toBe(0);
  });

  it('Unterhandlung behält parleyDone und löst alle übrigen Goblin-Gruppen', () => {
    const s = game('orc', 'fighter');
    markParley(s, 'enc.mine_boss');
    expect(s.world.encounters['enc.mine_boss']).toEqual({ done: false, parleyDone: true });
    s.world.encounters['enc.goblin_camp'] = { done: true, outcome: 'scare', day: 1 };
    const r = resolveGroup(s, 'enc.mine_boss', 'parley', 150);
    expect(r.ok && r.alsoResolved.sort()).toEqual(['enc.mine_guards', 'enc.mine_warren']);
    expect(s.world.encounters['enc.mine_boss']).toEqual({ done: true, outcome: 'parley', day: s.world.day, parleyDone: true });
    expect(s.world.encounters['enc.goblin_camp'].outcome).toBe('scare');
    expect(s.world.encounters['enc.mine_guards']).toEqual({ done: true, outcome: 'parley', day: s.world.day });
    expect(s.character.hero.xp).toBe(150);
  });

  it('refreshRespawns gibt wiederkehrende Gruppen nach Ablauf frei', () => {
    const s = game('human', 'fighter');
    const rec = allGroups().find((g) => g.respawnDays);
    if (!rec) return; // keine wiederkehrende Gruppe in den Daten
    s.world.encounters[rec.id] = { done: true, outcome: 'scare', day: 1 };
    expect(refreshRespawns(s)).toEqual([]);
    s.world.day = 1 + rec.respawnDays!;
    expect(refreshRespawns(s)).toEqual([rec.id]);
    expect(s.world.encounters[rec.id]).toEqual({ done: false });
  });
});

describe('Schaden durch Berührung', () => {
  it('Schutz × 8 %, Schwierigkeit, Standhaft, Zwerge gegen Spinnengift, mindestens 1', () => {
    const bare = game('human', 'wizard'); // Landvolk: kein Schutz
    expect(creatureDamage(bare, 'wolf')).toBe(4);
    expect(creatureDamage(bare, 'wolf', 'story')).toBe(2);
    expect(creatureDamage(bare, 'wolf', 'hard')).toBe(5);
    expect(creatureDamage(bare, 'rat', 'story')).toBe(1);
    expect(creatureDamage(bare, 'unknown')).toBe(0);
    const knight = game('human', 'fighter'); // Kettenpanzer 3 + Rundschild 1 = Schutz 4
    expect(creatureDamage(knight, 'skeleton_captain')).toBe(Math.round(7 * (1 - 0.32)));
    expect(creatureDamage(knight, 'skeleton_captain', 'normal', STALWART_FACTOR)).toBe(Math.round(7 * 0.68 * 0.5));
    addItem(knight.inventory, 'helm_iron', 1, capacityOf(knight));
    addItem(knight.inventory, 'amulet_protection', 1, capacityOf(knight));
    equipItem(knight, 'helm_iron');
    equipItem(knight, 'amulet_protection');
    expect(creatureDamage(knight, 'wolf')).toBe(Math.round(4 * (1 - 0.48))); // Schutz 6
    const dwarf = game('dwarf', 'wizard');
    expect(creatureDamage(dwarf, 'spider')).toBe(Math.round(5 * 0.5));
    expect(creatureDamage(dwarf, 'wolf')).toBe(4);
    expect(creatureDamage(game('gnome', 'wizard'), 'spider')).toBe(5);
  });
});

describe('Bemerk-Radius', () => {
  it('Schleichen, Talent, Waldgänger, Rennen, Nacht, Elfensinne, Licht, Schatten, Tarnmantel, Stiefel, Schwierigkeit', () => {
    const h = game('human', 'fighter');
    expect(noticeRadiusFor(h, 'wolf')).toBe(15);
    expect(noticeRadiusFor(h, 'wolf', { sneaking: true })).toBe(7.5);
    expect(noticeRadiusFor(h, 'wolf', { running: true })).toBe(21);
    expect(noticeRadiusFor(h, 'wolf', { night: true })).toBe(12);
    expect(noticeRadiusFor(h, 'skeleton', { night: true })).toBe(12); // Untote sehen nachts gleich gut
    expect(noticeRadiusFor(h, 'wolf', { light: 'item' })).toBe(18);
    expect(noticeRadiusFor(h, 'wolf', { light: 'spell' })).toBe(15);
    expect(noticeRadiusFor(h, 'wolf', { shadow: true })).toBe(3);
    expect(noticeRadiusFor(h, 'wolf', { camouflaged: true })).toBe(0);
    expect(noticeRadiusFor(h, 'wolf', { camouflaged: true, running: true })).toBe(21);
    expect(noticeRadiusFor(h, 'wolf', { difficulty: 'story' })).toBe(12);
    expect(noticeRadiusFor(h, 'wolf', { difficulty: 'hard' })).toBe(17.25);
    expect(noticeRadiusFor(h, 'wolf', { groupRadius: 10 })).toBe(10);
    expect(noticeRadiusFor(game('human', 'rogue'), 'wolf', { sneaking: true })).toBe(5.25);
    expect(noticeRadiusFor(game('high_elf', 'wizard'), 'wolf')).toBe(12.75);
    const w = game('wood_elf', 'fighter');
    expect(noticeRadiusFor(w, 'wolf', { sneaking: true, inForest: true })).toBe(3.75);
    expect(noticeRadiusFor(w, 'wolf', { sneaking: true })).toBe(7.5);
    addItem(h.inventory, 'boots_elven', 1, capacityOf(h));
    equipItem(h, 'boots_elven');
    expect(noticeRadiusFor(h, 'wolf', { sneaking: true })).toBe(6);
    expect(noticeRadiusFor(h, 'wolf')).toBe(15);
  });
});
