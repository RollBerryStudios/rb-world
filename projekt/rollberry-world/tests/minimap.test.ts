import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../src/settings';
import { MINIMAP_RANGE, minimapOffset } from '../src/ui/minimap';

/** Übersichtskarte im HUD (Version 2.5): Blickrichtung oben, Einstellung zum Abschalten */

describe('Übersichtskarte', () => {
  it('Blick nach Norden: Norden oben, Osten rechts', () => {
    const north = minimapOffset(0, -10, Math.PI, 2);
    expect(north[0]).toBeCloseTo(0, 6);
    expect(north[1]).toBeCloseTo(-20, 6);
    const east = minimapOffset(10, 0, Math.PI, 2);
    expect(east[0]).toBeCloseTo(20, 6);
    expect(east[1]).toBeCloseTo(0, 6);
  });

  it('Blick nach Süden bzw. Osten: was vor der Kamera liegt, steht oben', () => {
    // heading 0 = Süden (+z)
    const south = minimapOffset(0, 10, 0, 1);
    expect(south[0]).toBeCloseTo(0, 6);
    expect(south[1]).toBeCloseTo(-10, 6);
    // heading π/2 = Osten (+x): Osten oben, Süden rechts
    const east = minimapOffset(10, 0, Math.PI / 2, 1);
    expect(east[0]).toBeCloseTo(0, 6);
    expect(east[1]).toBeCloseTo(-10, 6);
    const southOfEast = minimapOffset(0, 10, Math.PI / 2, 1);
    expect(southOfEast[0]).toBeCloseTo(10, 6);
    expect(southOfEast[1]).toBeCloseTo(0, 6);
  });

  it('Abstände bleiben erhalten (reine Drehung), Sichtweite ist sinnvoll', () => {
    for (const h of [0, 0.7, 2.1, 4.4]) {
      const [x, y] = minimapOffset(3, -4, h, 1.5);
      expect(Math.hypot(x, y)).toBeCloseTo(7.5, 6);
    }
    expect(MINIMAP_RANGE).toBeGreaterThanOrEqual(30);
    expect(MINIMAP_RANGE).toBeLessThanOrEqual(60);
  });

  it('Einstellung: standardmäßig an, bleibt ausgeschaltet, alte Stände ohne den Eintrag bekommen sie', () => {
    expect(DEFAULT_SETTINGS.showMinimap).toBe(true);
    expect(sanitizeSettings({ ...DEFAULT_SETTINGS, showMinimap: false }).showMinimap).toBe(false);
    const old = { ...DEFAULT_SETTINGS } as Record<string, unknown>;
    delete old.showMinimap;
    expect(sanitizeSettings(old).showMinimap).toBe(true);
  });
});
