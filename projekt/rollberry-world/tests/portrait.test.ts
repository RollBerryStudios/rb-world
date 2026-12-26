import { describe, expect, it } from 'vitest';
import { defaultAppearance } from '../src/data/races';
import type { RaceId } from '../src/data/types';
import { computeBody } from '../src/engine/character/proportions';
import { applyMatte, portraitCamera, portraitCrop } from '../src/engine/creatorStudio';

/** Heldenvorschau (Version 2.6): Kamera und Ausschnitt der Standbilder für Inventar, Held und Völkerwahl, Freistellen der Figur (3.5) */

const RACES: RaceId[] = ['human', 'high_elf', 'wood_elf', 'dwarf', 'halfling', 'gnome', 'half_elf', 'orc', 'tiefling', 'dragonborn'];

describe('Heldenvorschau', () => {
  it('ganze Figur: jedes Volk passt von Kopf bis Fuß ins Bild, mit Rand, aber nicht verloren', () => {
    for (const race of RACES) {
      const h = computeBody(defaultAppearance(race, 'm')).H;
      const c = portraitCamera('body', h, h * 0.93);
      const visible = 2 * c.distance * Math.tan((c.fov * Math.PI) / 360);
      expect(visible, race).toBeCloseTo(c.extent, 6);
      expect(visible, race).toBeGreaterThan(h * 1.08);
      expect(visible, race).toBeLessThan(h * 1.35);
      // Blickhöhe in der Körpermitte: oben und unten bleibt gleich viel Rand
      expect(c.targetY, race).toBeCloseTo(h / 2, 6);
    }
  });

  it('Freistellen: Hintergrund wird durchsichtig, die Figur deckt, Kanten liegen dazwischen', () => {
    // vier Bildpunkte: Hintergrund, Figur, halb gedeckte Kante, dunkle Figur
    const dark = new Uint8ClampedArray([0, 0, 0, 255, 200, 120, 60, 255, 100, 60, 30, 255, 4, 4, 4, 255]);
    const light = new Uint8ClampedArray([150, 150, 150, 255, 200, 120, 60, 255, 175, 135, 105, 255, 4, 4, 4, 255]);
    applyMatte(dark, light);
    expect(dark[3]).toBe(0);
    expect([...dark.slice(4, 8)]).toEqual([200, 120, 60, 255]);
    expect([...dark.slice(8, 11)]).toEqual([200, 120, 60]);
    expect(dark[11]).toBeGreaterThan(125);
    expect(dark[11]).toBeLessThan(130);
    expect(dark[15]).toBe(255);
  });

  it('Ausschnitt: volle Höhe, mittig, nie breiter als das Bild', () => {
    expect(portraitCrop(1280, 720, 300, 600)).toEqual([460, 0, 360, 720]);
    expect(portraitCrop(1280, 720, 128, 128)).toEqual([280, 0, 720, 720]);
    // sehr schmales Fenster: Ausschnitt wird auf die Bildbreite begrenzt
    const [x, y, w, h] = portraitCrop(300, 720, 128, 128);
    expect([x, y, w, h]).toEqual([0, 0, 300, 720]);
  });
});
