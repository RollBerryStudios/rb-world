import { describe, expect, it } from 'vitest';
import { BARKS } from '../src/data/barks';
import { NPCS } from '../src/data/npcs';
import { defaultAppearance } from '../src/data/races';
import { BarkSystem, barkTime, type BarkContext, type BarkNpc } from '../src/engine/ambient/barks';
import { evalAll } from '../src/systems/conditions';
import { createNewGame } from '../src/systems/newgame';
import type { GameState } from '../src/systems/state';

function game(race: Parameters<typeof defaultAppearance>[0] = 'human', classId: 'fighter' | 'wizard' | 'rogue' | 'cleric' | 'ranger' | 'bard' = 'fighter', background = 'folk_hero'): GameState {
  return createNewGame({ name: 'Test', appearance: defaultAppearance(race), outfitId: 'traveler', id: 't', now: '2026-01-01T00:00:00.000Z', hero: { classId, background, bonusTalent: race === 'human' ? 'ueberreden' : undefined } });
}

function ctx(state: GameState, over: Partial<BarkContext> = {}): BarkContext {
  return { state, playerArea: 'eichenfurt.exterior', playerPos: { x: 0, y: 0, z: 0 }, minute: 12 * 60, weather: 'clear', inside: false, danger: false, blocked: false, ...over };
}

function npc(id: string, over: Partial<BarkNpc> = {}): BarkNpc {
  return { id, area: 'eichenfurt.exterior', x: 20, y: 0, z: 0, activity: 'idle', talking: false, voice: 1, ...over };
}

/** Spieler läuft am Bewohner vorbei: von weit weg heran */
function approach(sys: BarkSystem, n: BarkNpc, c: BarkContext, steps = 40) {
  let ev = null;
  for (let i = 0; i <= steps; i++) {
    const pos = { x: n.x - 20 + (20 * i) / steps, y: 0, z: n.z };
    ev = sys.update(0.1, [n], { ...c, playerPos: pos }) ?? ev;
  }
  return ev;
}

function leave(sys: BarkSystem, n: BarkNpc, c: BarkContext, seconds: number) {
  for (let t = 0; t < seconds; t += 0.5) sys.update(0.5, [n], { ...c, playerPos: { x: n.x + 40, y: 0, z: n.z } });
}

describe('Zurufe – Daten', () => {
  it('eindeutige IDs, Texte deutsch und kurz', () => {
    const ids = new Set<string>();
    for (const b of BARKS) {
      expect(ids.has(b.id)).toBe(false);
      ids.add(b.id);
      expect(b.text.length).toBeGreaterThan(1);
      expect(b.text.length).toBeLessThan(110);
    }
  });

  it('jeder wichtige Bewohner hat mindestens 6 Zurufe', () => {
    for (const n of NPCS) {
      if (n.id === 'till_captive') continue;
      const own = BARKS.filter((b) => b.npc === n.id);
      expect(own.length, n.id).toBeGreaterThanOrEqual(6);
    }
    for (const b of BARKS) if (b.npc !== '*') expect(NPCS.some((n) => n.id === b.npc), b.npc).toBe(true);
  });

  it('alle Bedingungen sind auswertbar', () => {
    const s = game();
    for (const b of BARKS) expect(() => evalAll(s, b.when)).not.toThrow();
  });
});

describe('BarkSystem', () => {
  it('Tageszeiten', () => {
    expect(barkTime(6 * 60)).toBe('morning');
    expect(barkTime(12 * 60)).toBe('day');
    expect(barkTime(19 * 60)).toBe('evening');
    expect(barkTime(23 * 60)).toBe('night');
    expect(barkTime(2 * 60)).toBe('night');
  });

  it('ruft beim Vorbeigehen, nicht im Dialog, mit Abklingzeiten', () => {
    const s = game();
    const sys = new BarkSystem(undefined, { random: () => 0.1 });
    const n = npc('pip');
    expect(approach(sys, n, ctx(s, { blocked: true }))).toBeNull();
    leave(sys, n, ctx(s), 20);
    const ev = approach(sys, n, ctx(s));
    expect(ev?.npc).toBe('pip');
    expect(ev!.duration).toBeGreaterThan(2);
    // sofort wieder vorbei: Abklingzeit des Bewohners
    leave(sys, n, ctx(s), 12);
    expect(approach(sys, n, ctx(s))).toBeNull();
    leave(sys, n, ctx(s), 60);
    expect(approach(sys, n, ctx(s))?.npc).toBe('pip');
  });

  it('globale Abklingzeit verhindert Zurufe im Sekundentakt', () => {
    const s = game();
    const sys = new BarkSystem(undefined, { random: () => 0.1 });
    const a = npc('pip', { x: 0 });
    const b = npc('rosa', { x: 2 });
    let count = 0;
    for (let i = 0; i < 40; i++) {
      const pos = { x: -20 + i, y: 0, z: 0 };
      if (sys.update(0.1, [a, b], ctx(s, { playerPos: pos }))) count++;
    }
    expect(count).toBe(1);
  });

  it('passt zu Spielstand, Volk, Wetter und Tätigkeit', () => {
    const s = game('dwarf', 'fighter', 'soldier');
    const sys = new BarkSystem(undefined, { random: () => 0.5 });
    const texts = (id: string, c: Partial<BarkContext> = {}, act: BarkNpc['activity'] = 'idle') => sys.candidates(npc(id, { activity: act }), ctx(s, c)).map((b) => b.text);
    expect(texts('thorgrim').some((t) => t.includes('Kind der Berge'))).toBe(true);
    expect(texts('rhogar').some((t) => t.includes('gedient'))).toBe(true);
    expect(texts('tilda', { weather: 'rain' }).some((t) => t.includes('Regen! Endlich'))).toBe(true);
    expect(texts('tilda', { weather: 'clear' }).some((t) => t.includes('Regen! Endlich'))).toBe(false);
    // Schlafende murmeln höchstens
    const sleeping = texts('berthold', {}, 'sleep');
    expect(sleeping.length).toBeGreaterThan(0);
    expect(sleeping.every((t) => t.includes('…'))).toBe(true);
    // Quest-abhängig
    expect(texts('oswin').some((t) => t.includes('Till'))).toBe(false);
    s.quests.q_prisoner = { ...(s.quests.q_prisoner ?? {}), status: 'active', stage: 'search' } as GameState['quests'][string];
    expect(texts('oswin').some((t) => t.includes('Till gehört'))).toBe(true);
  });

  it('bei Gefahr werden Warnungen bevorzugt', () => {
    const s = game();
    let hits = 0;
    for (let i = 0; i < 20; i++) {
      const sys = new BarkSystem(undefined, { random: () => (i + 0.5) / 20 });
      const ev = approach(sys, npc('rhogar'), ctx(s, { danger: true }));
      if (ev?.text.includes('Achtung')) hits++;
    }
    expect(hits).toBeGreaterThan(8);
  });
});
