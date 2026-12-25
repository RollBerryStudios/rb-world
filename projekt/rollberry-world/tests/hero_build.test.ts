import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { BACKGROUNDS, CLASSES, RACE_HERO, TALENTS } from '../src/data/hero';
import { ITEM_MAP, OUTFITS, START_ITEMS } from '../src/data/items';
import { RACES, defaultAppearance } from '../src/data/races';
import type { AbilityId, ClassId, RaceId, StatId, TalentId } from '../src/data/types';
import {
  abilitiesFor,
  applySetup,
  createHeroState,
  heroPreview,
  heroSheet,
  maxHpOf,
  statsOf,
  talentsOf,
  unlockedAbilities,
  validateHero,
} from '../src/rules/hero';
import { countItem, isOverloaded, ownedCount } from '../src/systems/inventory';
import { createNewGame } from '../src/systems/newgame';
import { deserializeSave, serializeSave } from '../src/systems/save';
import type { GameState } from '../src/systems/state';
import { computeStats } from '../src/systems/stats';
import type { NewCharacterHero } from '../src/ui/api';

// ── Erwartungen direkt aus docs/SPEC_WELT.md §2 (unabhängig von den Daten abgeschrieben) ──
const CLASS_STATS: Record<ClassId, [number, number, number, number]> = {
  // Kraft, Geschick, Magie, Leben-Bonus
  fighter: [3, 2, 1, 8],
  wizard: [1, 2, 3, 2],
  rogue: [1, 4, 1, 4],
  cleric: [2, 1, 3, 6],
  ranger: [2, 3, 1, 6],
  bard: [1, 3, 2, 4],
};
const CLASS_TALENTS: Record<ClassId, TalentId[]> = {
  fighter: ['einschuechtern', 'geschichte'],
  wizard: ['arkanes', 'geschichte'],
  rogue: ['schloesser', 'fallen', 'schleichen', 'taeuschen'],
  cleric: ['glaube', 'heilkunde', 'menschenkenntnis'],
  ranger: ['faehrten', 'tiere', 'natur', 'schleichen'],
  bard: ['ueberreden', 'auftreten', 'taeuschen', 'menschenkenntnis'],
};
const CLASS_ABILITIES: Record<ClassId, [AbilityId, AbilityId, AbilityId]> = {
  fighter: ['battle_cry', 'stalwart', 'unstoppable'],
  wizard: ['light', 'sparks', 'misty_step'],
  rogue: ['shadow', 'distraction', 'smoke_bomb'],
  cleric: ['healing_light', 'turn_undead', 'sanctuary'],
  ranger: ['track_sight', 'soothe_beasts', 'camouflage'],
  bard: ['calming_song', 'inspiration', 'echo'],
};
const BG_TALENTS: Record<string, TalentId[]> = {
  acolyte: ['glaube', 'menschenkenntnis'],
  folk_hero: ['tiere', 'natur'],
  criminal: ['schloesser', 'schleichen'],
  sage: ['arkanes', 'geschichte'],
  soldier: ['einschuechtern', 'heilkunde'],
  entertainer: ['auftreten', 'taeuschen'],
};
const RACE_BONUS: Record<RaceId, [StatId, TalentId[]]> = {
  human: ['kraft', []],
  high_elf: ['magie', ['arkanes']],
  wood_elf: ['geschick', ['natur', 'spuersinn']],
  dwarf: ['kraft', ['steinkunde']],
  halfling: ['geschick', ['schleichen']],
  gnome: ['magie', ['fallen']],
  half_elf: ['geschick', ['ueberreden']],
  orc: ['kraft', ['einschuechtern']],
  tiefling: ['magie', ['taeuschen']],
  dragonborn: ['kraft', ['einschuechtern']],
};
const CLASS_IDS = Object.keys(CLASS_STATS) as ClassId[];
const BG_IDS = Object.keys(BG_TALENTS);
const RACE_IDS = Object.keys(RACE_BONUS) as RaceId[];

/** Bonustalent für Menschen: das erste Talent, das die Kombination noch nicht hat */
function bonusFor(cls: ClassId, bg: string): TalentId {
  const owned = new Set([...CLASS_TALENTS[cls], ...BG_TALENTS[bg]]);
  return TALENTS.map((t) => t.id).find((t) => !owned.has(t))!;
}

function selection(race: RaceId, cls: ClassId, bg: string): NewCharacterHero {
  return race === 'human' ? { classId: cls, background: bg, bonusTalent: bonusFor(cls, bg) } : { classId: cls, background: bg };
}

function game(race: RaceId, cls: ClassId, bg: string, outfitId = 'traveler'): GameState {
  return createNewGame({ name: 'Held', appearance: defaultAppearance(race, 'f'), outfitId, id: `h-${race}-${cls}-${bg}`, now: '2026-01-01T00:00:00.000Z', hero: selection(race, cls, bg) });
}

describe('Daten nach SPEC_WELT §2', () => {
  it('6 Klassen, 6 Hintergründe, 10 Völker, 17 Talente mit Texten, Farben und Symbolen', () => {
    expect(CLASSES.map((c) => c.id)).toEqual(CLASS_IDS);
    expect(BACKGROUNDS.map((b) => b.id)).toEqual(BG_IDS);
    expect(Object.keys(RACE_HERO).sort()).toEqual([...RACE_IDS].sort());
    expect(RACES.every((r) => RACE_HERO[r.id])).toBe(true);
    expect(TALENTS.length).toBe(17);
    for (const t of TALENTS) {
      expect(t.name.length, t.id).toBeGreaterThan(2);
      expect(t.description.length, t.id).toBeGreaterThan(30);
      expect(t.color).toMatch(/^#[0-9a-f]{6}$/i);
    }
    for (const c of CLASSES) {
      expect([c.stats.kraft, c.stats.geschick, c.stats.magie, c.hpBonus], c.id).toEqual(CLASS_STATS[c.id]);
      expect(c.talents, c.id).toEqual(CLASS_TALENTS[c.id]);
      expect(c.abilities, c.id).toEqual(CLASS_ABILITIES[c.id]);
      expect(c.description.length).toBeGreaterThan(40);
      expect(c.color).toMatch(/^#[0-9a-f]{6}$/i);
      for (const [slot, id] of Object.entries(c.kit.equipment)) expect(ITEM_MAP[id!]?.slot, `${c.id}.${slot}`).toBe(slot);
      for (const it of c.kit.items) expect(ITEM_MAP[it.id], `${c.id}: ${it.id}`).toBeDefined();
    }
    for (const b of BACKGROUNDS) {
      expect(b.talents, b.id).toEqual(BG_TALENTS[b.id]);
      expect(b.feature.name.length).toBeGreaterThan(3);
      for (const it of b.items) expect(ITEM_MAP[it.id], `${b.id}: ${it.id}`).toBeDefined();
    }
    for (const r of RACE_IDS) {
      const rh = RACE_HERO[r];
      expect(Object.entries(rh.statBonus), r).toEqual([[RACE_BONUS[r][0], 1]]);
      expect(rh.talents, r).toEqual(RACE_BONUS[r][1]);
      expect(rh.passive.description.length).toBeGreaterThan(20);
    }
    expect(RACE_HERO.human.bonusTalent).toBe(true);
    expect(RACE_HERO.dwarf.hpBonus).toBe(4);
    expect(RACE_HERO.dragonborn.ability).toBe('dragon_breath');
  });

  it('Startausrüstung der Klassen (Optik) wie in der Tabelle', () => {
    const eq = (c: ClassId) => Object.values(CLASSES.find((x) => x.id === c)!.kit.equipment).sort();
    expect(eq('fighter')).toEqual(['chain_mail_heavy', 'shield_round', 'sword_long']);
    expect(eq('wizard')).toEqual(['robe_scholar', 'spellbook', 'staff_oak']);
    expect(eq('rogue')).toEqual(['leather_armor', 'rapier']);
    expect(CLASSES.find((x) => x.id === 'rogue')!.kit.items).toContainEqual({ id: 'thieves_tools', qty: 1 });
    expect(eq('cleric')).toEqual(['holy_symbol', 'mace', 'scale_mail', 'shield_heater']);
    expect(eq('ranger')).toEqual(['bow_long', 'leather_armor']);
    expect(eq('bard')).toEqual(['leather_armor', 'lute', 'rapier']);
  });
});

describe('Alle Kombinationen Volk × Klasse × Hintergrund', () => {
  it('Werte, Leben, Talente, Fähigkeiten, Startausrüstung, Gold, Flags (360 Helden)', () => {
    let n = 0;
    for (const race of RACE_IDS) {
      for (const cls of CLASS_IDS) {
        for (const bg of BG_IDS) {
          const tag = `${race}/${cls}/${bg}`;
          expect(validateHero(selection(race, cls, bg), race), tag).toEqual({ ok: true });
          const s = game(race, cls, bg);
          // Werte
          const [k, g, m, hpBonus] = CLASS_STATS[cls];
          const bonus = RACE_BONUS[race][0];
          const want = { kraft: k + (bonus === 'kraft' ? 1 : 0), geschick: g + (bonus === 'geschick' ? 1 : 0), magie: m + (bonus === 'magie' ? 1 : 0) };
          expect(statsOf(s), tag).toEqual(want);
          // Leben = 20 + Klassenbonus + 2 × Kraft (+4 Zwerge)
          const hp = 20 + hpBonus + 2 * want.kraft + (race === 'dwarf' ? 4 : 0);
          const eqHp = Object.values(s.inventory.equipment).reduce((a, id) => a + (ITEM_MAP[id!]?.stats?.maxHp ?? 0), 0);
          expect(maxHpOf(s), tag).toBe(hp + eqHp);
          expect(s.player.hp, tag).toBe(computeStats(s).maxHp);
          // Talente = Klasse ∪ Hintergrund ∪ Volk ∪ Bonustalent
          const talents = new Set<TalentId>([...CLASS_TALENTS[cls], ...BG_TALENTS[bg], ...RACE_BONUS[race][1]]);
          if (race === 'human') talents.add(bonusFor(cls, bg));
          expect(new Set(talentsOf(s)), tag).toEqual(talents);
          // Fähigkeiten Stufe 1
          const ab: AbilityId[] = [CLASS_ABILITIES[cls][0]];
          if (race === 'dragonborn') ab.push('dragon_breath');
          expect(unlockedAbilities(s), tag).toEqual(ab);
          // Startausrüstung: Klassenausrüstung angelegt, Zweihänder ohne Nebenhand
          const kit = CLASSES.find((c) => c.id === cls)!.kit;
          for (const [slot, id] of Object.entries(kit.equipment)) expect(s.inventory.equipment[slot as keyof typeof kit.equipment], `${tag} ${slot}`).toBe(id);
          if (ITEM_MAP[s.inventory.equipment.mainHand ?? '']?.twoHanded) expect(s.inventory.equipment.offHand, tag).toBeUndefined();
          // Gegenstände: Startgegenstände + Klassen-Kit + Hintergrund; Diebeswerkzeug höchstens einmal
          for (const it of START_ITEMS) expect(countItem(s.inventory, it.id), `${tag} ${it.id}`).toBeGreaterThanOrEqual(it.qty);
          for (const it of [...kit.items, ...BACKGROUNDS.find((b) => b.id === bg)!.items]) expect(ownedCount(s.inventory, it.id), `${tag} ${it.id}`).toBeGreaterThanOrEqual(ITEM_MAP[it.id].tool ? 1 : it.qty);
          expect(countItem(s.inventory, 'thieves_tools'), tag).toBeLessThanOrEqual(1);
          expect(isOverloaded(s), tag).toBe(false);
          // Gold und Flags
          expect(s.inventory.gold, tag).toBe(CONFIG.startGold + BACKGROUNDS.find((b) => b.id === bg)!.gold);
          expect(s.world.flags[`bg.${bg}`], tag).toBe(true);
          expect(s.world.flags[`class.${cls}`], tag).toBe(true);
          expect(Object.keys(s.world.flags).filter((f) => f.startsWith('bg.') || f.startsWith('class.')).length, tag).toBe(2);
          // Heldenbogen und Vorschau stimmen überein
          const sheet = heroSheet(s);
          const prev = heroPreview(selection(race, cls, bg), s.character.appearance, 'traveler');
          expect(prev.stats, tag).toEqual(sheet.stats);
          expect(prev.maxHp, tag).toBe(sheet.maxHp);
          expect(prev.talents, tag).toEqual(sheet.talents);
          expect(prev.abilities, tag).toEqual(sheet.abilities);
          expect(prev.protection, tag).toBe(sheet.protection);
          n++;
        }
      }
    }
    expect(n).toBe(360);
  });

  it('Fähigkeiten-Freischaltung über die Stufen (Tasten 1–4 in Reihenfolge)', () => {
    for (const race of RACE_IDS) {
      for (const cls of CLASS_IDS) {
        const hero = createHeroState(selection(race, cls, 'sage'), race);
        const [a1, a3, a5] = CLASS_ABILITIES[cls];
        const extra: AbilityId[] = race === 'dragonborn' ? ['dragon_breath'] : [];
        const at = (level: number) => abilitiesFor({ hero: { ...hero, level }, race });
        expect(at(1)).toEqual([a1, ...extra]);
        expect(at(2)).toEqual([a1, ...extra]);
        expect(at(3)).toEqual([a1, ...extra, a3]);
        expect(at(4)).toEqual([a1, ...extra, a3]);
        expect(at(5)).toEqual([a1, ...extra, a3, a5]);
      }
    }
  });

  it('Heldenbogen: Aufschlüsselung, Herkunft der Talente, Besonderheiten, gesperrte Fähigkeiten', () => {
    const s = game('human', 'rogue', 'criminal');
    const sheet = heroSheet(s);
    expect(sheet).toMatchObject({ className: 'Schurkin', classId: 'rogue', backgroundName: 'Kriminelle', raceName: 'Mensch', level: 1, xp: 0, xpPrev: 0, xpNext: 250, levelUpReady: false, needsSetup: false });
    expect(sheet.stats.map((x) => [x.id, x.value, x.fromClass, x.fromRace, x.fromLevels])).toEqual([
      ['kraft', 2, 1, 1, 0],
      ['geschick', 4, 4, 0, 0],
      ['magie', 1, 1, 0, 0],
    ]);
    const sch = sheet.talents.find((t) => t.id === 'schloesser')!;
    expect(sch.sources).toEqual(['Klasse', 'Hintergrund']);
    expect(sheet.talents.find((t) => t.sources.includes('Eigene Wahl'))).toBeDefined();
    expect(sheet.passives.map((p) => p.name)).toEqual(['Weltgewandt', 'Kontakte in der Unterwelt']);
    expect(sheet.abilities.map((a) => [a.id, a.key, a.unlocked, a.level])).toEqual([
      ['shadow', '1', true, 1],
      ['distraction', null, false, 3],
      ['smoke_bomb', null, false, 5],
    ]);
    expect(sheet.protection).toBe(1); // Lederrüstung
    expect(sheet.maxHp).toBe(20 + 4 + 2 * 2);
  });
});

describe('Auswahl prüfen', () => {
  it('validateHero: Klasse, Hintergrund, Bonustalent nur für Menschen und nicht doppelt', () => {
    expect(validateHero({ classId: 'nope' as ClassId, background: 'sage' }, 'dwarf').ok).toBe(false);
    expect(validateHero({ classId: 'wizard', background: 'pirate' }, 'dwarf').ok).toBe(false);
    expect(validateHero({ classId: 'wizard', background: 'sage' }, 'dwarf').ok).toBe(true);
    const missing = validateHero({ classId: 'wizard', background: 'sage' }, 'human');
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.reason).toMatch(/Talent/);
    const dup = validateHero({ classId: 'wizard', background: 'sage', bonusTalent: 'arkanes' }, 'human');
    expect(dup.ok).toBe(false);
    if (!dup.ok) expect(dup.reason).toContain('Arkanes Wissen');
    expect(validateHero({ classId: 'wizard', background: 'sage', bonusTalent: 'fliegen' as TalentId }, 'human').ok).toBe(false);
    expect(validateHero({ classId: 'wizard', background: 'sage', bonusTalent: 'schleichen' }, 'human').ok).toBe(true);
    // andere Völker: Bonustalent wird ignoriert
    expect(validateHero({ classId: 'wizard', background: 'sage', bonusTalent: 'schleichen' }, 'gnome').ok).toBe(true);
    expect(createHeroState({ classId: 'wizard', background: 'sage', bonusTalent: 'schleichen' }, 'gnome').bonusTalent).toBeUndefined();
  });

  it('Klassen-Ausrüstung verdrängt Outfit-Teile in den Rucksack; Zweihänder macht die Nebenhand frei', () => {
    const s = createNewGame({ name: 'W', appearance: defaultAppearance('wood_elf', 'm'), outfitId: 'scholar', hero: { classId: 'ranger', background: 'folk_hero' } });
    expect(s.inventory.equipment.mainHand).toBe('bow_long');
    expect(s.inventory.equipment.offHand).toBeUndefined();
    expect(countItem(s.inventory, 'lantern')).toBe(1); // Laterne der Gelehrtenkleidung
    expect(countItem(s.inventory, 'robe_scholar')).toBe(1);
    expect(s.inventory.equipment.body).toBe('leather_armor');
    for (const o of OUTFITS) {
      const g = createNewGame({ name: 'X', appearance: defaultAppearance('orc', 'f'), outfitId: o.id, hero: { classId: 'fighter', background: 'soldier' } });
      expect(isOverloaded(g), o.id).toBe(false);
      expect(g.inventory.equipment.body).toBe('chain_mail_heavy');
    }
  });
});

describe('Einrichtung alter Spielstände (applySetup)', () => {
  it('setzt Klasse/Hintergrund/Talent, behält Stufe und EP, gibt Kit-Gegenstände, setzt Flags, volles Leben', () => {
    const s = game('halfling', 'fighter', 'folk_hero');
    s.character.hero.needsSetup = true;
    s.character.hero.xp = 300;
    s.player.hp = 3;
    expect(applySetup(s, { classId: 'nope' as ClassId, background: 'sage' }).ok).toBe(false);
    expect(s.character.hero.classId).toBe('fighter');
    const r = applySetup(s, { classId: 'rogue', background: 'criminal' });
    expect(r.ok).toBe(true);
    expect(s.character.hero).toEqual({ classId: 'rogue', background: 'criminal', level: 1, xp: 300, statUps: {} });
    expect(countItem(s.inventory, 'thieves_tools')).toBe(1);
    expect(s.world.flags['class.rogue']).toBe(true);
    expect(s.world.flags['class.fighter']).toBeUndefined();
    expect(s.world.flags['bg.criminal']).toBe(true);
    expect(s.player.hp).toBe(maxHpOf(s));
    expect(applySetup(s, { classId: 'bard', background: 'sage' }).ok).toBe(false); // schon eingerichtet
  });

  it('Speichern/Laden-Rundlauf für jede Klasse und jeden Hintergrund', () => {
    for (const cls of CLASS_IDS) {
      for (const bg of BG_IDS) {
        const s = game('human', cls, bg);
        s.character.hero.xp = 700;
        s.character.hero.level = 3;
        s.character.hero.statUps = { magie: 1, geschick: 1 };
        s.world.encounters['enc.wolves_den'] = { done: true, outcome: 'calm', day: 1 };
        s.world.traps['trap.mine_darts'] = 'spotted';
        const r = deserializeSave(serializeSave(s));
        expect(r.ok, `${cls}/${bg}`).toBe(true);
        if (r.ok) {
          expect(r.warnings, `${cls}/${bg}`).toEqual([]);
          expect(r.state, `${cls}/${bg}`).toEqual(s);
        }
      }
    }
  });
});
