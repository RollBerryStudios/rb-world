import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { defaultAppearance } from '../src/data/races';
import type { EquipmentMap } from '../src/data/types';
import { CharacterModel } from '../src/engine/character';
import { createCharacterMaterials } from '../src/engine/character/materials';
import { SURF } from '../src/engine/character/meshBuilder';
import { createGrade, gradeFor, gradeInput } from '../src/engine/post/grade';
import { qualityProfile } from '../src/engine/quality';
import { setTextureUploadScale, plasterTexture } from '../src/engine/builders/textures';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../src/settings';

/**
 * Quick Wins nach der Verschönerung: FXAA statt MSAA auf Hoch, Vorbau feiner Figuren über mehrere Bilder,
 * vereinfachte Materialien für mittlere/ferne Figuren, Augen-Glanzlichter nach Umgebungslicht, Texturgröße nach
 * Stufe, wärmere Innenräume.
 */

/** Canvas-Ersatz für Node: merkt sich Breite/Höhe, liefert Pixelpuffer für ImageData */
function installCanvasStub(): void {
  const g = globalThis as unknown as { document?: unknown };
  if (g.document) return;
  const ctx = new Proxy(
    {},
    {
      get: (_t, k) => {
        if (k === 'createImageData') return (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
        if (k === 'getImageData') return (_x: number, _y: number, w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
        if (k === 'createRadialGradient' || k === 'createLinearGradient' || k === 'createPattern') return () => ({ addColorStop() {} });
        return () => undefined;
      },
      set: () => true,
    },
  );
  g.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
}

const EQ: EquipmentMap = { body: 'chainmail', legs: 'trousers_leather', feet: 'boots_iron', head: 'helm_iron', mainHand: 'sword_long', offHand: 'shield_heater', cloak: 'cloak_travel' };

function meshOf(m: CharacterModel): THREE.SkinnedMesh {
  let out: THREE.SkinnedMesh | null = null;
  m.root.traverse((o) => {
    if (!out && o instanceof THREE.SkinnedMesh && o.name === 'character-mesh') out = o;
  });
  return out!;
}

beforeAll(() => installCanvasStub());

describe('Kantenglättung', () => {
  it('Hoch glättet standardmäßig per FXAA; MSAA ist eine Einstellung (Standard aus)', () => {
    expect(qualityProfile('high').fxaa).toBe(true);
    expect(qualityProfile('high').msaa).toBeGreaterThan(0);
    expect(DEFAULT_SETTINGS.msaa).toBe(false);
    expect(sanitizeSettings({}).msaa).toBe(false);
    expect(sanitizeSettings({ msaa: true }).msaa).toBe(true);
    expect(sanitizeSettings({ msaa: 'ja' as unknown as boolean }).msaa).toBe(false);
  });
});

describe('Feine Figuren vorbauen', () => {
  it('baut die feine Stufe in mehreren Teilschritten; Ergebnis gleicht dem Aufbau am Stück', () => {
    const app = defaultAppearance('dwarf', 'm');
    const m = new CharacterModel(app, EQ, { detail: 1 });
    expect(m.tierReady(2)).toBe(false);
    let steps = 0;
    while (!m.prebuildStep(2, 0)) {
      steps++;
      expect(steps).toBeLessThan(30);
    }
    // mindestens Kopf, Rumpf, Hände/Beine, Kleidung, Gegenstände → mehrere Bilder
    expect(steps).toBeGreaterThanOrEqual(4);
    expect(m.tierReady(2)).toBe(true);
    const pre = m.tierStats(2)!;
    // Umschalten baut nichts mehr
    const geo = meshOf(m).geometry;
    m.setDetailTier(2);
    expect(meshOf(m).geometry).not.toBe(geo);
    expect(m.tierStats(2)!.buildMs).toBe(pre.buildMs);
    // gleiche Geometrie wie beim Aufbau am Stück
    const direct = new CharacterModel(app, EQ, { detail: 2 });
    expect(pre.triangles).toBe(direct.tierStats(2)!.triangles);
    expect(pre.vertices).toBe(direct.tierStats(2)!.vertices);
    m.dispose();
    direct.dispose();
  });

  it('ein Neuaufbau (Ausrüstung) verwirft einen angefangenen Vorbau', () => {
    const m = new CharacterModel(defaultAppearance('human', 'f'), EQ, { detail: 1 });
    expect(m.prebuildStep(2, 0)).toBe(false);
    m.setEquipment({ ...EQ, head: undefined });
    expect(m.tierReady(2)).toBe(false);
    while (!m.prebuildStep(2, 0));
    expect(m.tierReady(2)).toBe(true);
    m.dispose();
  });
});

describe('Materialien je Stufe', () => {
  it('mittlere und ferne Figuren nutzen die vereinfachte Variante, feine die volle (gleiche Reihenfolge)', () => {
    const simple = createCharacterMaterials(undefined, undefined, true);
    const full = createCharacterMaterials();
    expect(simple.list.map((x) => x.name)).toEqual(full.list.map((x) => x.name));
    const key = (x: THREE.Material) => x.customProgramCacheKey();
    expect(key(simple.matte)).toContain('simple');
    expect(key(full.matte)).not.toContain('simple');

    const m = new CharacterModel(defaultAppearance('high_elf', 'f'), EQ, { detail: 1 });
    const mats = () => meshOf(m).material as THREE.Material[];
    expect(key(mats()[0])).toContain('simple');
    m.setDetailTier(2);
    expect(key(mats()[0])).not.toContain('simple');
    m.setDetailTier(0);
    expect(key(mats()[0])).toContain('simple');
    // Hervorhebung (Randlicht) wirkt in beiden Varianten über dieselben Uniforms
    m.setHighlight(true);
    m.setDetailTier(1);
    expect(mats().length).toBe(4);
    const w = m.warmupMesh()!;
    expect(key((w.material as THREE.Material[])[0])).not.toContain('simple');
    m.dispose();
  });
});

describe('Augen-Glanzlichter', () => {
  it('sind als eigener Kanal markiert (werden mit dem Umgebungslicht abgedunkelt)', () => {
    expect(SURF.glint).toBe(13);
    const m = new CharacterModel(defaultAppearance('human', 'm'), {}, { detail: 2 });
    const surf = meshOf(m).geometry.getAttribute('surface');
    let glint = 0;
    for (let i = 0; i < surf.count; i++) if (surf.getX(i) === SURF.glint) glint++;
    expect(glint).toBeGreaterThan(0);
    m.dispose();
  });
});

describe('Innenräume und Texturen', () => {
  it('Innenraum-Farbabstimmung hebt die Schatten warm an statt sie abzudunkeln', () => {
    const g = gradeFor(gradeInput, true, 0.2, createGrade());
    expect(g.shadow[0]).toBeGreaterThanOrEqual(1);
    expect(g.shadow[0]).toBeGreaterThan(g.shadow[2]);
    expect(g.contrast).toBeLessThanOrEqual(1.03);
  });

  it('Bautexturen werden auf Mittel/Niedrig mit halber Kantenlänge hochgeladen', () => {
    setTextureUploadScale(1);
    const full = plasterTexture();
    setTextureUploadScale(0.5);
    const half = plasterTexture();
    setTextureUploadScale(1);
    const w = (t: THREE.Texture) => (t.image as { width: number }).width;
    expect(w(full.map)).toBe(512);
    expect(w(half.map)).toBe(256);
    expect(w(half.bump)).toBe(256);
  });
});
