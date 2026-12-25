import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { EICHENFURT } from '../src/data/world/eichenfurt/index';
import { treeFine } from '../src/engine/nature/build';
import { ColliderIndex, getGroundInfo } from '../src/engine/nature/ground';
import { placeNature } from '../src/engine/nature/placement';
import { birchTree, bushGeometry, firTree, flowerGeometry, flowerSpikeGeometry, oakTree } from '../src/engine/nature/plants';
import { ScatterLayer, type ScatterItem } from '../src/engine/nature/scatter';
import { gradeFor, type GradeInput } from '../src/engine/post/grade';
import { qualityProfile } from '../src/engine/quality';
import { createHeightfield } from '../src/world/heightfield';

const tris = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position').count) / 3;
const verts = (g: THREE.BufferGeometry) => g.getAttribute('position').count;

const base = (sunElev: number, extra: Partial<GradeInput> = {}): GradeInput => ({
  sunElev,
  morning: false,
  weatherSat: 1,
  weatherContrast: 1,
  weatherVignette: 0,
  flash: 0,
  overcast: 0,
  ...extra,
});

describe('LOOK N2: Farbabstimmung je Tageszeit, Wetter und Innenraum', () => {
  it('Tag fast neutral, goldene Stunde warm, blaue Stunde kühl, Nacht mit warmen Lichtern', () => {
    const day = gradeFor(base(0.7), false, 0.22);
    expect(Math.abs(day.high[0] - day.high[2])).toBeLessThan(0.08);
    expect(day.saturation).toBeGreaterThan(0.98);
    expect(day.saturation).toBeLessThan(1.12);
    const gold = gradeFor(base(0.12), false, 0.22);
    expect(gold.high[0]).toBeGreaterThan(gold.high[2] + 0.1);
    expect(gold.shadow[2]).toBeGreaterThan(gold.shadow[0]);
    const blue = gradeFor(base(-0.09), false, 0.22);
    expect(blue.shadow[2]).toBeGreaterThan(blue.shadow[0] + 0.2);
    const night = gradeFor(base(-0.6), false, 0.22);
    // Laternen/Fenster bleiben warm, Mondschatten kühl
    expect(night.high[0]).toBeGreaterThan(night.high[2]);
    expect(night.shadow[2]).toBeGreaterThan(night.shadow[0]);
    // keine Sprünge: kleine Änderung der Sonnenhöhe → kleine Änderung
    for (let e = -0.4; e < 0.6; e += 0.01) {
      const a = gradeFor(base(e), false, 0.2), b = gradeFor(base(e + 0.01), false, 0.2);
      expect(Math.abs(a.saturation - b.saturation)).toBeLessThan(0.02);
      for (let k = 0; k < 3; k++) {
        expect(Math.abs(a.shadow[k] - b.shadow[k])).toBeLessThan(0.02);
        expect(Math.abs(a.high[k] - b.high[k])).toBeLessThan(0.02);
      }
    }
  });

  it('Innenraum warm, Wetter dämpft Sättigung/Kontrast, Bedeckung neutralisiert die Tönung', () => {
    const inside = gradeFor(base(-0.6, { weatherSat: 0.5 }), true, 0.2);
    expect(inside.high[0]).toBeGreaterThan(inside.high[2]);
    expect(inside.saturation).toBeGreaterThan(1);
    const clear = gradeFor(base(0.12), false, 0.22);
    const grey = gradeFor(base(0.12, { overcast: 1, weatherSat: 0.7, weatherContrast: 0.85, weatherVignette: 0.1 }), false, 0.22);
    expect(grey.saturation).toBeLessThan(clear.saturation);
    expect(grey.contrast).toBeLessThan(clear.contrast);
    expect(grey.high[0] - grey.high[2]).toBeLessThan(clear.high[0] - clear.high[2]);
    expect(grey.vignette).toBeCloseTo(0.32, 5);
  });
});

describe('LOOK N2: Bäume, Büsche, Blumen', () => {
  it('Feinstufe nur bei „Hoch“ und nah; Schatten bleiben bei der vollen Form', () => {
    expect(treeFine(qualityProfile('high'))).toBeGreaterThan(15);
    expect(treeFine(qualityProfile('high'))).toBeLessThan(qualityProfile('high').treeLod0);
    expect(treeFine(qualityProfile('medium'))).toBe(0);
    expect(treeFine(qualityProfile('low'))).toBe(0);
  });

  it('Stufen: fein > voll > vereinfacht; volle Stufe sparsam an Ecken (indiziert), gleiche Silhouette', () => {
    for (const make of [oakTree, firTree, birchTree]) {
      for (let s = 1; s <= 3; s++) {
        const t = make(s);
        expect(tris(t.fine)).toBeGreaterThan(tris(t.lod0));
        expect(tris(t.lod0)).toBeGreaterThan(tris(t.lod1));
        // volle Stufe: höchstens ≈ 1200 Dreiecke und deutlich weniger Ecken als früher (≈ 2700 bei Eiche/Birke).
        // Version 3.0: 1000 → 1300 Ecken – das Laub besteht jetzt aus Blattkarten (4 Ecken je 2 Dreiecke, nicht mit den
        // Nachbarn geteilt) statt aus geschlossenen Ballen; die Zahl der Dreiecke bleibt unverändert begrenzt.
        expect(tris(t.lod0)).toBeLessThan(1250);
        expect(verts(t.lod0)).toBeLessThan(1300);
        // Feinstufe bleibt bezahlbar (Version 3.0: 3600 → 4000, dichteres Laub; nur die nächsten Bäume nutzen sie)
        expect(tris(t.fine)).toBeLessThan(4000);
        t.fine.computeBoundingBox();
        t.lod0.computeBoundingBox();
        const a = t.fine.boundingBox!, b = t.lod0.boundingBox!;
        const ha = a.max.y - a.min.y, hb = b.max.y - b.min.y;
        expect(Math.abs(ha - hb) / ha).toBeLessThan(0.12);
        const wa = a.max.x - a.min.x, wb = b.max.x - b.min.x;
        expect(Math.abs(wa - wb) / wa).toBeLessThan(0.15);
        // alle Attribute für Wind/Tönung vorhanden
        expect(t.lod0.getAttribute('aVeg')).toBeTruthy();
        expect(t.fine.getAttribute('color')).toBeTruthy();
      }
    }
    const bush = bushGeometry(1, 1);
    expect(verts(bush)).toBeLessThan(400);
    expect(tris(flowerGeometry(1))).toBeLessThan(120);
    expect(tris(flowerSpikeGeometry(1))).toBeLessThan(120);
  });

  it('Kronenfarben variieren je Art (Birke heller/gelblicher als Eiche, Tanne dunkler)', () => {
    const mean = (g: THREE.BufferGeometry) => {
      const c = g.getAttribute('color');
      const v = g.getAttribute('aVeg');
      let r = 0, gg = 0, b = 0, n = 0;
      for (let i = 0; i < c.count; i++) {
        if (v.getY(i) < 0.5) continue;
        r += c.getX(i);
        gg += c.getY(i);
        b += c.getZ(i);
        n++;
      }
      return [r / n, gg / n, b / n];
    };
    const oak = mean(oakTree(1).lod0), birch = mean(birchTree(1).lod0), fir = mean(firTree(1).lod0);
    expect(birch[0] + birch[1]).toBeGreaterThan(oak[0] + oak[1]);
    expect(fir[1]).toBeLessThan(oak[1]);
  });

  it('Feinstufe mit maxDist 0 bleibt leer, Schatten-Stellvertreter nutzt die volle Form', () => {
    const fine = new THREE.BoxGeometry(1, 4, 1, 4, 4, 4).translate(0, 2, 0);
    const full = new THREE.BoxGeometry(1, 4, 1).translate(0, 2, 0);
    const mats = { material: new THREE.MeshLambertMaterial(), depth: new THREE.MeshDepthMaterial() };
    const items: ScatterItem[] = [];
    for (let x = -60; x <= 60; x += 5) for (let z = -60; z <= 60; z += 5) items.push({ x, y: 0, z, rot: 0, s: 1 });
    const layer = new ScatterLayer(
      'n2',
      items,
      [
        { geometry: fine, maxDist: 0, castShadow: true },
        { geometry: full, maxDist: 40, castShadow: true },
      ],
      mats,
      { shadowGeometry: full },
    );
    layer.update(0, 0, true);
    expect(layer.meshes[0].count).toBe(0);
    expect(layer.meshes[0].visible).toBe(false);
    expect(layer.meshes[1].count).toBeGreaterThan(0);
    expect(layer.shadowMesh!.geometry).toBe(full);
    layer.setMaxDist(0, 12);
    layer.update(0, 0, true);
    expect(layer.meshes[0].count).toBeGreaterThan(0);
  });
});

describe('LOOK N2: Gelände und Streuung', () => {
  const hf = createHeightfield(EICHENFURT.terrain);
  const info = getGroundInfo(hf);

  it('Bodeninfo: Blütenflecken 0..1, nur auf Grasland; Farben endlich', () => {
    let maxF = 0, sum = 0;
    for (let i = 0; i < info.flora.length; i++) {
      const f = info.flora[i];
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThanOrEqual(1);
      maxF = Math.max(maxF, f);
      sum += f;
      if (info.forest[i] > 0.99) expect(f).toBeLessThan(0.01);
    }
    expect(maxF).toBeGreaterThan(0.3);
    expect(sum / info.flora.length).toBeLessThan(0.2);
    for (const v of info.color) expect(Number.isFinite(v)).toBe(true);
  });

  it('Blumen wachsen in Gruppen (Horste), beide Arten vorhanden; Kollisionskörper unverändert deterministisch', () => {
    const trees = {
      oak: [1, 2, 3].map((i) => oakTree(i)),
      fir: [1, 2, 3].map((i) => firTree(i)),
      birch: [1, 2, 3].map((i) => birchTree(i)),
    };
    const r = placeNature(info, new ColliderIndex([]), trees, [1.5, 1.5]);
    const r2 = placeNature(info, new ColliderIndex([]), trees, [1.5, 1.5]);
    expect(r.colliders).toEqual(r2.colliders);
    expect(r.flowers.length).toBeGreaterThan(500);
    expect(r.flowerSpikes.length).toBeGreaterThan(200);
    // Gruppierung: die meisten Blumen haben eine gleichfarbige Nachbarin in ≤ 1,5 m
    const all = r.flowers.slice(0, 600);
    let grouped = 0;
    for (const f of all) {
      if (all.some((o) => o !== f && (o.x - f.x) ** 2 + (o.z - f.z) ** 2 < 2.25 && o.tint === f.tint)) grouped++;
    }
    expect(grouped / all.length).toBeGreaterThan(0.75);
  });
});
