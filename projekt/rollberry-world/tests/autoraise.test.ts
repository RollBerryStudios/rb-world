import { describe, expect, it } from 'vitest';
import { AutoRaise } from '../src/engine/perf/autoRaise';
import { higherQuality, lowerQuality, qualityRank } from '../src/engine/quality';

/**
 * Automatische Anhebung: nur bei gemessener GPU-Reserve, erst nach längerer Zeit am Stück, Rücknahme bei
 * Misserfolg, danach gesperrt.
 */

/** `sec` Sekunden mit 60 Bildern/s; je Bild eine GPU-Zeit */
function run(a: AutoRaise, sec: number, gpuMs: number | null, opts: { cpu?: number; scale?: number; can?: boolean; dt?: number } = {}): string[] {
  const dt = opts.dt ?? 1 / 60;
  const out: string[] = [];
  for (let t = 0; t < sec; t += dt) {
    const v = a.sample(dt, opts.cpu ?? 4, gpuMs === null ? [] : [gpuMs], opts.scale ?? 1, opts.can ?? true);
    if (v !== 'none') out.push(v);
  }
  return out;
}

describe('Automatische Anhebung', () => {
  it('hebt nach 30 s mit viel Reserve genau einmal an', () => {
    const a = new AutoRaise();
    expect(run(a, 25, 3)).toEqual([]);
    expect(run(a, 8, 3)).toEqual(['raise']);
    expect(a.probation).toBeGreaterThan(0);
  });

  it('ohne GPU-Zeitmessung, bei knapper Reserve, hoher CPU-Last oder reduzierter Auflösung: nie', () => {
    expect(run(new AutoRaise(), 120, null)).toEqual([]);
    expect(run(new AutoRaise(), 120, 9)).toEqual([]);
    expect(run(new AutoRaise(), 120, 3, { cpu: 12 })).toEqual([]);
    expect(run(new AutoRaise(), 120, 3, { scale: 0.9 })).toEqual([]);
    expect(run(new AutoRaise(), 120, 3, { can: false })).toEqual([]);
    // 30 Bilder/s trotz kleiner GPU-Zeit (z. B. CPU- oder Treiber-gebunden)
    expect(run(new AutoRaise(), 120, 3, { dt: 1 / 30 })).toEqual([]);
  });

  it('eine kurze Lastspitze setzt die Zählung zurück', () => {
    const a = new AutoRaise();
    expect(run(a, 20, 3)).toEqual([]);
    expect(run(a, 2.5, 12)).toEqual([]);
    expect(a.okSec).toBe(0);
    expect(run(a, 20, 3)).toEqual([]);
    expect(run(a, 12, 3)).toEqual(['raise']);
  });

  it('besteht die angehobene Stufe die Bewährung nicht, geht es zurück – danach gesperrt', () => {
    const a = new AutoRaise();
    expect(run(a, 33, 3)).toEqual(['raise']);
    expect(run(a, 3, 3, { scale: 0.8 })).toEqual(['revert']);
    expect(a.locked).toBe(true);
    expect(run(a, 120, 2)).toEqual([]);
  });

  it('nach bestandener Bewährung bleibt es bei der neuen Stufe', () => {
    const a = new AutoRaise();
    expect(run(a, 33, 3)).toEqual(['raise']);
    expect(run(a, 30, 8, { can: false })).toEqual([]);
    expect(a.probation).toBeLessThanOrEqual(0);
    expect(a.locked).toBe(false);
  });

  it('Stufenfolge', () => {
    expect(higherQuality('low')).toBe('medium');
    expect(higherQuality('medium')).toBe('high');
    expect(higherQuality('high')).toBe('high');
    expect(lowerQuality(higherQuality('medium'))).toBe('medium');
    expect(qualityRank('low')).toBeLessThan(qualityRank('medium'));
    expect(qualityRank('medium')).toBeLessThan(qualityRank('high'));
  });
});
