import { describe, expect, it } from 'vitest';
import { CREATURE_FAR_DISTANCE, CREATURE_GROUP_LIMIT, CREATURE_TRI_BUDGET, creatureDetailTier, type DetailTier } from '../src/engine/monsters/detail';
import { creatureGeometry } from '../src/engine/monsters/budget';
import type { MonsterModelKind } from '../src/data/types';

/**
 * LOOK, Rolle K (Kreaturen): Detailstufen-Wahl (Hysterese) und Budgets je Art und Stufe
 * (Dreiecke, Materialgruppen = Drawcalls) – die Geometrie wird ohne Materialien gebaut.
 */

const KINDS: MonsterModelKind[] = ['wolf', 'dire_wolf', 'worg', 'rat', 'spider_small', 'spider', 'goblin', 'goblin_archer', 'goblin_boss', 'skeleton', 'skeleton_archer', 'skeleton_captain'];

describe('creatureDetailTier', () => {
  it('wählt Fein nah, Mittel dazwischen, Fern weit weg', () => {
    expect(creatureDetailTier(5, 1, 14)).toBe(2);
    expect(creatureDetailTier(20, 1, 14)).toBe(1);
    expect(creatureDetailTier(CREATURE_FAR_DISTANCE + 1, 1, 14)).toBe(0);
  });
  it('Niedrig (Abstand 0): nie Fein, außer im Gespräch', () => {
    expect(creatureDetailTier(1, 1, 0)).toBe(1);
    expect(creatureDetailTier(1, 1, 0, true)).toBe(2);
    expect(creatureDetailTier(60, 0, 0, true)).toBe(2);
  });
  it('hat Hysterese an beiden Grenzen (kein Flackern)', () => {
    // Fein bleibt etwas über die Grenze hinaus
    expect(creatureDetailTier(14.5, 2, 14)).toBe(2);
    expect(creatureDetailTier(14.5, 1, 14)).toBe(1);
    expect(creatureDetailTier(17, 2, 14)).toBe(1);
    // Fern bleibt etwas unter der Grenze
    expect(creatureDetailTier(CREATURE_FAR_DISTANCE - 1, 0, 14)).toBe(0);
    expect(creatureDetailTier(CREATURE_FAR_DISTANCE - 1, 1, 14)).toBe(1);
    expect(creatureDetailTier(CREATURE_FAR_DISTANCE - 3, 0, 14)).toBe(1);
  });
  it('wandert schrittweise ohne Pendeln', () => {
    let t: DetailTier = 1;
    const seen: DetailTier[] = [];
    for (let d = 60; d >= 0; d -= 0.25) {
      const n = creatureDetailTier(d, t, 9);
      if (n !== t) seen.push(n);
      t = n;
    }
    expect(seen).toEqual([0, 1, 2]);
  });
});

describe('Kreaturen-Geometrie je Detailstufe', () => {
  for (const kind of KINDS) {
    it(`${kind}: Budget und Drawcalls je Stufe`, () => {
      const [b0, b1, b2] = CREATURE_TRI_BUDGET[kind];
      const tris: number[] = [];
      for (const tier of [0, 1, 2] as DetailTier[]) {
        const g = creatureGeometry(kind, tier);
        const n = g.index ? g.index.count / 3 : 0;
        tris.push(n);
        expect(g.groups.length).toBeLessThanOrEqual(CREATURE_GROUP_LIMIT[kind]);
        expect(g.getAttribute('surface')).toBeTruthy();
        g.dispose();
      }
      // eslint-disable-next-line no-console
      console.log(`${kind}: Fern ${tris[0]} · Mittel ${tris[1]} · Fein ${tris[2]}`);
      expect(tris[0]).toBeLessThanOrEqual(b0);
      expect(tris[1]).toBeLessThanOrEqual(b1);
      expect(tris[2]).toBeLessThanOrEqual(b2);
      expect(tris[0]).toBeLessThan(tris[1]);
      expect(tris[1]).toBeLessThan(tris[2]);
    });
  }
});
