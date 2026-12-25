import { describe, expect, it } from 'vitest';
import { defaultAppearance } from '../src/data/races';
import type { RaceId } from '../src/data/types';
import { computeBody } from '../src/engine/character/proportions';
import { portraitCamera, portraitCrop } from '../src/engine/creatorStudio';

/** Heldenvorschau (Version 2.6): Kamera und Ausschnitt der Standbilder für Inventar, Heldenbogen und HUD */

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

  it('Brustbild: Kopf und Schultern auf Augenhöhe, bei kleinen Völkern enger', () => {
    const human = portraitCamera('bust', 1.78, 1.65);
    const halfling = portraitCamera('bust', 1.05, 0.95);
    expect(human.extent).toBeGreaterThan(0.45);
    expect(human.extent).toBeLessThan(0.75);
    expect(halfling.extent).toBeLessThan(human.extent);
    expect(human.targetY).toBeGreaterThan(1.55);
    expect(human.targetY).toBeLessThan(1.65);
    expect(human.distance).toBeLessThan(portraitCamera('body', 1.78, 1.65).distance);
  });

  it('Ausschnitt: volle Höhe, mittig, nie breiter als das Bild', () => {
    expect(portraitCrop(1280, 720, 300, 600)).toEqual([460, 0, 360, 720]);
    expect(portraitCrop(1280, 720, 128, 128)).toEqual([280, 0, 720, 720]);
    // sehr schmales Fenster: Ausschnitt wird auf die Bildbreite begrenzt
    const [x, y, w, h] = portraitCrop(300, 720, 128, 128);
    expect([x, y, w, h]).toEqual([0, 0, 300, 720]);
  });
});
