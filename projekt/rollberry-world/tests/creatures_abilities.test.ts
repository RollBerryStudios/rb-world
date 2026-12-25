import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../src/core/math';
import { defaultAppearance } from '../src/data/races';
import type { ClassId, EncounterDef, RaceId } from '../src/data/types';
import {
  ActiveEffects,
  abilitySlots,
  buffsOf,
  Cooldowns,
  creatureEffectFor,
  idForKey,
  ITEM_LOCKOUT,
  planUse,
  resolveAbilityId,
  throwRange,
} from '../src/engine/abilities/logic';
import { CreatureSim, type SimEnv, type SimPlayer } from '../src/engine/creatures/sim';
import { abilityStats, maxHpOf } from '../src/rules/hero';
import { addItem } from '../src/systems/inventory';
import { createNewGame } from '../src/systems/newgame';
import type { GameState } from '../src/systems/state';

/**
 * Fähigkeiten – reine Logik (docs/SPEC_WELT.md §3): Prüfung vor dem Einsatz, Abklingzeiten, Leiste,
 * Wirkungen auf Kreaturen (und deren Zusammenspiel mit dem Verhaltensautomaten), Spawn-Varianten der Gruppen.
 */

const game = (race: RaceId = 'human', classId: ClassId = 'fighter', level = 1): GameState => {
  const s = createNewGame({ name: 'Wanderer', appearance: defaultAppearance(race, 'f'), outfitId: 'peasant', id: 'ab', hero: { classId, background: 'sage', bonusTalent: race === 'human' ? 'natur' : undefined } });
  s.character.hero.level = level;
  return s;
};

const env = (walkable: (x: number, z: number) => boolean = () => true): SimEnv => ({
  noticeRadius: (c, g) => g ?? c.noticeRadius,
  lineOfSight: () => true,
  slide: (_fx, _fz, tx, tz) => ({ x: tx, z: tz }),
  preferPaths: false,
  walkable: (x, z) => walkable(x, z),
  random: mulberry32(11),
});

const player = (x: number, z: number, extra: Partial<SimPlayer> = {}): SimPlayer => ({
  x, z, radius: 0.35, present: true, running: false, invisible: false, sanctuary: false, unstoppable: false, lightAvoid: 0, fireAvoid: 0, burnsWebs: false, ...extra,
});

const DEN: EncounterDef = {
  id: 'enc.den', name: 'Wolfsbau', area: 'a', center: [0, 0], leashRadius: 40, homeRadius: 12, resolvedBy: ['scare', 'calm'], xp: 100,
  monsters: [
    { id: 'w1', monster: 'wolf', pos: [2, 0] },
    { id: 'w2', monster: 'wolf', pos: [-2, 0] },
    { id: 'alpha', monster: 'dire_wolf', pos: [0, -2] },
  ],
};
const NIGHT: EncounterDef = {
  id: 'enc.night', name: 'Nachtwölfe', area: 'a', center: [0, 0], leashRadius: 35,
  monsters: [{ id: 'w1', monster: 'wolf', pos: [1, 0] }, { id: 'w2', monster: 'wolf', pos: [-1, 0] }],
};
const RUIN: EncounterDef = {
  id: 'enc.ruin', name: 'Gebeine', area: 'a', center: [0, 0], leashRadius: 40, resolvedBy: ['rite'],
  monsters: [{ id: 's1', monster: 'skeleton', pos: [1, 0] }, { id: 'cap', monster: 'skeleton_captain', pos: [-1, 0] }],
};

describe('Abklingzeiten und Wirkungen', () => {
  it('Abklingzeit läuft in Echtzeit ab; Anteil 1 → 0', () => {
    const cd = new Cooldowns();
    cd.start('light', 20);
    expect(cd.ready('light')).toBe(false);
    expect(cd.fraction('light')).toBeCloseTo(1, 5);
    cd.tick(5);
    expect(cd.remaining('light')).toBeCloseTo(15, 5);
    expect(cd.fraction('light')).toBeCloseTo(0.75, 5);
    cd.tick(15.01);
    expect(cd.ready('light')).toBe(true);
    expect(cd.fraction('light')).toBe(0);
  });

  it('Wirkungen enden nach ihrer Dauer und melden sich ab; Liste für das HUD', () => {
    const a = new ActiveEffects();
    a.add('shadow', 25);
    a.add('light', 180);
    expect(a.list().map((e) => e.label).sort()).toEqual(['Licht', 'Schatten']);
    expect(a.tick(24)).toEqual([]);
    expect(a.tick(2)).toEqual(['shadow']);
    expect(a.has('shadow')).toBe(false);
    expect(a.has('light')).toBe(true);
    expect(a.list()[0].remaining).toBe(154);
  });

  it('buffsOf: Meidradius nur mit aktivem Licht, Tempo-Bonus mit Inspiration', () => {
    const a = new ActiveEffects();
    expect(buffsOf(a, 6).lightAvoid).toBe(0);
    a.add('light', 10);
    a.add('inspiration', 10);
    const b = buffsOf(a, 6.6, 0.25);
    expect(b.light).toBe(true);
    expect(b.lightAvoid).toBeCloseTo(6.6);
    expect(b.speedMul).toBeCloseTo(1.25);
    expect(b.camouflage).toBe(false);
  });
});

describe('Einsatz prüfen (planUse)', () => {
  it('unbekannt, fremde Klasse, zu niedrige Stufe, Abklingzeit, gesperrt', () => {
    const s = game('human', 'wizard', 1);
    const cd = new Cooldowns();
    expect(planUse(s, 'gibts_nicht', cd)).toMatchObject({ ok: false });
    expect(planUse(s, 'battle_cry', cd)).toEqual({ ok: false, reason: 'Kampfschrei gehört nicht zu deinen Fähigkeiten.' });
    expect(planUse(s, 'misty_step', cd)).toEqual({ ok: false, reason: 'Nebelschritt lernst du auf Stufe 5.' });
    const okLight = planUse(s, 'light', cd);
    expect(okLight.ok).toBe(true);
    cd.start('light', 20);
    const later = planUse(s, 'light', cd);
    expect(later.ok).toBe(false);
    if (!later.ok) expect(later.reason).toMatch(/erst in 20 s/);
    expect(planUse(s, 'light', new Cooldowns(), { blocked: 'Gerade nicht möglich.' })).toEqual({ ok: false, reason: 'Gerade nicht möglich.' });
  });

  it('Heilendes Licht nur bei Verletzung; Fährtensicht braucht ein Ziel', () => {
    const cleric = game('dwarf', 'cleric', 1);
    cleric.player.hp = maxHpOf(cleric);
    const r = planUse(cleric, 'healing_light', new Cooldowns());
    expect(r.ok).toBe(false);
    cleric.player.hp = 5;
    const ok = planUse(cleric, 'healing_light', new Cooldowns());
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.stats.heal).toBe(10 + 2 * 3);
    const ranger = game('wood_elf', 'ranger', 1);
    expect(planUse(ranger, 'track_sight', new Cooldowns(), { hasTrackTarget: false }).ok).toBe(false);
    expect(planUse(ranger, 'track_sight', new Cooldowns(), { hasTrackTarget: true }).ok).toBe(true);
  });

  it('Gegenstände: Item-ID oder Wirkungs-ID; ohne Vorrat kein Einsatz', () => {
    const s = game('halfling', 'rogue', 1);
    expect(resolveAbilityId('holy_water')).toEqual({ kind: 'item', id: 'holy_water', item: 'holy_water' });
    expect(resolveAbilityId('bait_meat')).toMatchObject({ kind: 'item', id: 'bait_meat' });
    expect(planUse(s, 'holy_water', new Cooldowns())).toEqual({ ok: false, reason: 'Weihwasser: nichts mehr im Rucksack.' });
    addItem(s.inventory, 'holy_water', 2, 99, { force: true });
    const ok = planUse(s, 'holy_water', new Cooldowns());
    expect(ok).toMatchObject({ ok: true, kind: 'item', item: 'holy_water' });
    if (ok.ok) {
      expect(ok.stats.radius).toBe(8);
      expect(ok.stats.duration).toBe(25);
    }
  });
});

describe('Leiste (AbilitySlotUI)', () => {
  it('Taste 1–4 in Freischaltreihenfolge, Gegenstände ab Taste 5; Abklingring und Wirkungsbalken', () => {
    const s = game('dragonborn', 'wizard', 3);
    addItem(s.inventory, 'smoke_ball', 3, 99, { force: true });
    const cd = new Cooldowns();
    const act = new ActiveEffects();
    let slots = abilitySlots(s, cd, act);
    expect(slots.filter((x) => x.kind === 'ability').map((x) => [x.key, x.id])).toEqual([['1', 'light'], ['2', 'dragon_breath'], ['3', 'sparks']]);
    const item = slots.find((x) => x.kind === 'item')!;
    expect(item).toMatchObject({ key: '5', id: 'smoke_ball', qty: 3, enabled: true });
    expect(idForKey(s, '2')).toBe('dragon_breath');
    expect(idForKey(s, '5')).toBe('smoke_ball');
    cd.start('light', 20);
    act.add('light', 180);
    cd.tick(5);
    slots = abilitySlots(s, cd, act);
    const light = slots.find((x) => x.id === 'light')!;
    expect(light.enabled).toBe(false);
    expect(light.cooldown).toBeCloseTo(0.75, 2);
    expect(light.remaining).toBe(15);
    expect(light.active).toBeGreaterThan(0.99);
    expect(light.reason).toMatch(/15 s/);
    expect(abilitySlots(s, new Cooldowns(), act, 'Im Gespräch').every((x) => !x.enabled && x.reason === 'Im Gespräch')).toBe(true);
  });

  it('Gegenstandssperre ist kurz', () => {
    expect(ITEM_LOCKOUT).toBeLessThanOrEqual(2);
  });
});

describe('Wirkung auf Kreaturen (creatureEffectFor)', () => {
  const o = { x: 0, z: 0 };
  const dir = { x: 0, z: 1 };
  it('übersetzt jede Fähigkeit in die passende Kreatur-Wirkung', () => {
    const fighter = game('orc', 'fighter', 5);
    const cry = creatureEffectFor(abilityStats(fighter, 'battle_cry')!, o, dir)!;
    expect(cry).toMatchObject({ kind: 'scare', exceptBoss: true, affects: ['beast', 'humanoid'], resolves: 'scare' });
    // Orks (Furchteinflößend): längere Flucht
    expect(cry.duration).toBeGreaterThan(12);
    expect(creatureEffectFor(abilityStats(fighter, 'stalwart')!, o, dir)).toBeNull();
    const wiz = game('high_elf', 'wizard', 3);
    const sp = creatureEffectFor(abilityStats(wiz, 'sparks')!, o, dir)!;
    expect(sp).toMatchObject({ kind: 'fire', radius: 8, dir: { x: 0, z: 1 } });
    const rogue = game('halfling', 'rogue', 5);
    expect(creatureEffectFor(abilityStats(rogue, 'smoke_bomb')!, o, dir)).toMatchObject({ kind: 'smoke', radius: 8 });
    const dis = creatureEffectFor(abilityStats(rogue, 'distraction')!, o, dir, { x: 0, z: 15 })!;
    expect(dis).toMatchObject({ kind: 'distract', point: { x: 0, z: 15 }, radius: 15 });
    expect(throwRange(abilityStats(rogue, 'distraction')!)).toBe(15);
    const bard = game('half_elf', 'bard', 5);
    expect(creatureEffectFor(abilityStats(bard, 'echo')!, o, dir, { x: 0, z: 15 })).toMatchObject({ kind: 'distract', follow: true });
    expect(creatureEffectFor(abilityStats(bard, 'calming_song')!, o, dir)).toMatchObject({ kind: 'calm', resolves: 'calm', affects: ['beast', 'humanoid'] });
    const cleric = game('human', 'cleric', 5);
    expect(creatureEffectFor(abilityStats(cleric, 'turn_undead')!, o, dir)).toMatchObject({ kind: 'ward', affects: ['undead'], resolves: 'ward' });
    expect(creatureEffectFor(abilityStats(cleric, 'sanctuary')!, o, dir)).toMatchObject({ kind: 'sanctuary' });
    const bait = creatureEffectFor(abilityStats(cleric, 'bait_meat')!, o, dir, { x: 0, z: 4 })!;
    expect(bait).toMatchObject({ kind: 'bait', point: { x: 0, z: 4 }, radius: 15, duration: 40, affects: ['beast'] });
  });

  it('Kampfschrei am Wolfsbau löst die Gruppe („scare“), Melodie anderswo nur friedlich', () => {
    const fighter = game('human', 'fighter', 1);
    const sim = new CreatureSim(env());
    sim.addGroup(DEN);
    const out = sim.applyEffect(creatureEffectFor(abilityStats(fighter, 'battle_cry')!, { x: 0, z: 5 }, dir)!);
    expect(out.affected).toBe(3);
    expect(out.resolved).toEqual({ encounter: 'enc.den', how: 'scare' });
    const bard = game('human', 'bard', 1);
    const sim2 = new CreatureSim(env());
    sim2.addGroup({ ...DEN, center: [40, 40], monsters: DEN.monsters.map((m) => ({ ...m, pos: [m.pos[0] + 40, m.pos[1] + 40] as [number, number] })) });
    const song = creatureEffectFor(abilityStats(bard, 'calming_song')!, { x: 46, z: 40 }, dir)!;
    // weit vom Bau (Radius 12 + 1 vom Mittelpunkt): nur friedlich, keine Lösung
    const far = sim2.applyEffect({ ...song, origin: { x: 54, z: 40 }, radius: 20 });
    expect(far.affected).toBe(3);
    expect(far.resolved).toBeUndefined();
    expect(sim2.creatures.every((c) => c.mode === 'calm')).toBe(true);
  });

  it('Schutzsegen und Tarnmantel: keine Berührung bzw. Spur verloren', () => {
    const sim = new CreatureSim(env());
    sim.addGroup(NIGHT);
    // jagen lassen
    for (let t = 0; t < 3; t += 0.05) sim.update(0.05, player(6, 0));
    expect(sim.creatures.some((c) => c.mode === 'chase' || c.mode === 'touch')).toBe(true);
    sim.drain();
    let touches = 0;
    for (let t = 0; t < 4; t += 0.05) {
      sim.update(0.05, player(3, 0, { sanctuary: true }));
      touches += sim.drain().filter((e) => e.type === 'touch').length;
    }
    expect(touches).toBe(0);
    for (let t = 0; t < 1; t += 0.05) sim.update(0.05, player(3, 0, { invisible: true }));
    expect(sim.creatures.every((c) => c.mode === 'search' || c.mode === 'return' || c.mode === 'touch')).toBe(true);
  });
});

describe('Erscheinen der Gruppen', () => {
  it('Untote erheben sich bei Nacht aus dem Boden, ohne gleich zu jagen', () => {
    const sim = new CreatureSim(env());
    sim.addGroup(RUIN, { emerge: true });
    expect(sim.creatures.every((c) => c.mode === 'rise' && c.pose === 'down')).toBe(true);
    const ev: string[] = [];
    for (let t = 0; t < 3; t += 0.05) {
      sim.update(0.05, player(60, 60));
      ev.push(...sim.drain().map((e) => e.type));
    }
    expect(ev.filter((e) => e === 'rise')).toHaveLength(2);
    expect(ev).not.toContain('notice');
    expect(sim.creatures.every((c) => c.mode === 'rest')).toBe(true);
  });

  it('Hinterhalt: erheben sich und jagen sofort', () => {
    const sim = new CreatureSim(env());
    sim.addGroup(RUIN, { ambush: true });
    for (let t = 0; t < 2.6; t += 0.05) sim.update(0.05, player(8, 0));
    expect(sim.creatures.some((c) => c.mode === 'chase' || c.mode === 'alert' || c.mode === 'touch')).toBe(true);
  });

  it('Wölfe kommen aus der Ferne (weg von der Spielfigur) und kehren zum Heimatpunkt', () => {
    const sim = new CreatureSim(env());
    sim.addGroup(NIGHT, { arrive: { x: -40, z: 0 } });
    for (const c of sim.creatures) {
      expect(c.mode).toBe('return');
      expect(c.x).toBeGreaterThan(c.homeX + 5);
    }
    for (let t = 0; t < 30; t += 0.05) sim.update(0.05, player(-40, 0));
    for (const c of sim.creatures) expect(Math.hypot(c.x - c.homeX, c.z - c.homeZ)).toBeLessThan(6.5);
  });
});
