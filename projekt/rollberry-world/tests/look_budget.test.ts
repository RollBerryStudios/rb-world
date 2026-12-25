import { describe, expect, it } from 'vitest';
import { FINE_RANK_BONUS, fineDetailCut } from '../src/engine/character/lod';
import { qualityProfile } from '../src/engine/quality';

describe('Feinstufen-Budget (höchstens n Figuren gleichzeitig fein)', () => {
  it('liefert den k-kleinsten Abstand; alle passen → Infinity; Budget 0 → keine', () => {
    const d = [9, 3, 12, 5, 7, 1];
    expect(fineDetailCut(d, d.length, 3)).toBe(5);
    expect(fineDetailCut(d, d.length, 1)).toBe(1);
    expect(fineDetailCut(d, 3, 3)).toBe(Infinity);
    expect(fineDetailCut(d, d.length, 0)).toBe(-Infinity);
    // genau `max` Kandidaten liegen innerhalb der Grenze
    for (const k of [1, 2, 3, 4, 5]) expect(d.filter((x) => x <= fineDetailCut(d, d.length, k)).length).toBe(k);
  });

  it('bereits feine Figuren behalten ihren Platz bei fast gleichem Abstand (Rangbonus)', () => {
    // A ist fein bei 10 m, B kommt auf 9,5 m heran: A bleibt (10 · Bonus < 9,5)
    const a = 10 * FINE_RANK_BONUS;
    const b = 9.5;
    const cut = fineDetailCut([a, b], 2, 1);
    expect(a <= cut).toBe(true);
    expect(b <= cut).toBe(false);
  });

  it('Profile: Hoch erlaubt mehr feine Bewohner als Mittel, Niedrig keine (Gesprächspartner immer)', () => {
    const h = qualityProfile('high').characterDetailMax;
    const m = qualityProfile('medium').characterDetailMax;
    const l = qualityProfile('low').characterDetailMax;
    expect(h).toBeGreaterThan(m);
    expect(m).toBeGreaterThanOrEqual(0);
    expect(l).toBe(0);
  });
});
