import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { cells, fbm, hash01, randTable } from '../src/engine/builders/texgen';
import { staveLatheGeo, lp } from '../src/engine/builders/b2_kit';
import { Acc, P } from '../src/engine/builders/arch/mesh';
import { createBuildContext } from '../src/engine/builders/sink';
import { gutter, wallLantern, type FC } from '../src/engine/builders/arch/parts';
import type { LocalMats } from '../src/engine/builders/arch/mats';
import type { MaterialLibrary } from '../src/engine/builders/materials';

/**
 * LOOK, Rolle W (Bauten & Innenräume): reine Logik der neuen Bausteine – kachelbares Rauschen, Zellrauschen,
 * Fass-Dauben, Sockelverfärbung per Vertex-Farbe und die neuen Fassadenteile (nur Optik: keine begehbaren
 * Flächen, keine Collider, nur nahe Detailstufen).
 */

describe('texgen', () => {
  it('hash01 ist deterministisch und liegt in [0, 1)', () => {
    for (let i = 0; i < 200; i++) {
      const v = hash01(i, i * 3 + 1, 7);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      expect(hash01(i, i * 3 + 1, 7)).toBe(v);
    }
    // keine Spaltenkorrelation (früherer Fehler: Werte hingen fast nur von x ab)
    const col0 = [0, 1, 2, 3, 4, 5, 6, 7].map((j) => hash01(1, j, 3));
    const spread = Math.max(...col0) - Math.min(...col0);
    expect(spread).toBeGreaterThan(0.4);
    expect(randTable(5, 1, 2)).toHaveLength(5);
  });

  it('fbm ist kachelbar (keine Naht) und normiert', () => {
    for (const [px, oct] of [[3, 4], [24, 2]] as [number, number][]) {
      const S = 128;
      const f = fbm(S, px, px, oct, 5);
      let maxSeam = 0, maxStep = 0;
      for (let y = 0; y < S; y++) {
        maxSeam = Math.max(maxSeam, Math.abs(f[y * S] - f[y * S + S - 1]));
        maxStep = Math.max(maxStep, Math.abs(f[y * S + 1] - f[y * S + 2]));
        for (let x = 0; x < S; x++) {
          expect(f[y * S + x]).toBeGreaterThanOrEqual(0);
          expect(f[y * S + x]).toBeLessThanOrEqual(1);
        }
      }
      // der Sprung über die Kachelkante ist nicht größer als ein gewöhnlicher Nachbarschritt (mit Spielraum)
      expect(maxSeam).toBeLessThan(Math.max(0.08, maxStep * 3));
    }
  });

  it('cells liefert gültige Zellen und nicht-negative Kantenabstände', () => {
    const S = 64;
    const c = cells(S, 6, 5, 0.8, 9, 1.4);
    expect(c.count).toBe(30);
    let minE = Infinity;
    const seen = new Set<number>();
    for (let i = 0; i < S * S; i++) {
      expect(c.id[i]).toBeGreaterThanOrEqual(0);
      expect(c.id[i]).toBeLessThan(30);
      minE = Math.min(minE, c.edge[i]);
      seen.add(c.id[i]);
    }
    expect(minE).toBeGreaterThan(-1e-3);
    expect(seen.size).toBeGreaterThan(20);
  });
});

describe('staveLatheGeo (Fassdauben)', () => {
  it('baut Dauben mit Fugen, Normalen nach außen und eingebackener Tönung', () => {
    const g = staveLatheGeo('test', lp(0, 0, 0.25, 0, 0.3, 0.45, 0.25, 0.9, 0, 0.9), '#a87448', 16);
    const pos = g.getAttribute('position'), nor = g.getAttribute('normal'), col = g.getAttribute('color');
    expect(pos.count % 3).toBe(0);
    expect(col.count).toBe(pos.count);
    // Boden + Deckel je 16 Dreiecke, Mantel 2 Abschnitte × 16 Dauben × (Fuge + Daube) × 2 Dreiecke
    expect(pos.count / 3).toBe(16 + 16 + 2 * 16 * 2 * 2);
    const v = new THREE.Vector3(), n = new THREE.Vector3();
    let dark = 0;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      n.fromBufferAttribute(nor, i);
      expect(Math.abs(n.length() - 1)).toBeLessThan(1e-4);
      const radial = Math.hypot(v.x, v.z);
      if (radial > 0.2 && v.y > 0.05 && v.y < 0.85) expect(n.x * v.x + n.z * v.z).toBeGreaterThan(0);
      if (col.getX(i) < 0.3) dark++;
    }
    expect(dark).toBeGreaterThan(0); // dunkle Fugen vorhanden
    // gecacht
    expect(staveLatheGeo('test', lp(0, 0, 0.25, 0, 0.3, 0.45, 0.25, 0.9, 0, 0.9), '#a87448', 16)).toBe(g);
  });
});

function fakeCtx() {
  return createBuildContext({} as unknown as MaterialLibrary);
}

function vcMat(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ vertexColors: true });
}

describe('Sockelverfärbung (Acc.grimeBoxY)', () => {
  it('gleiche Außenform wie boxY, unten dunkler, ab Bandhöhe volle Farbe', () => {
    const mat = vcMat();
    const a = new Acc(null);
    a.grimeBoxY(mat, 0, 1, 4, 0, 2, 3, { color: '#ffffff' }, 0.8, 0.7);
    const g = a.toGroup().children[0] as THREE.Mesh;
    g.geometry.computeBoundingBox();
    const bb = g.geometry.boundingBox!;
    expect(bb.min.y).toBeCloseTo(1, 5);
    expect(bb.max.y).toBeCloseTo(4, 5);
    expect(bb.max.x - bb.min.x).toBeCloseTo(2, 5);
    const pos = g.geometry.getAttribute('position'), col = g.geometry.getAttribute('color');
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (Math.abs(y - 1) < 1e-4) expect(col.getX(i)).toBeCloseTo(0.7, 4);
      if (y > 1.8 - 1e-4) expect(col.getX(i)).toBeCloseTo(1, 4);
    }
    const b = new Acc(null);
    b.boxY(mat, 0, 1, 4, 0, 2, 3, { color: '#ffffff' });
    const gb = (b.toGroup().children[0] as THREE.Mesh).geometry;
    gb.computeBoundingBox();
    expect(gb.boundingBox!.equals(bb)).toBe(true);
  });

  it('ohne Verfärbung bleiben Vertex-Farben einheitlich (wie bisher)', () => {
    const a = new Acc(null);
    a.boxY(vcMat(), 0, 0, 1, 0, 1, 1, { color: '#808080' });
    const col = (a.toGroup().children[0] as THREE.Mesh).geometry.getAttribute('color');
    const c = new THREE.Color('#808080');
    for (let i = 0; i < col.count; i++) expect(col.getX(i)).toBeCloseTo(c.r, 5);
  });
});

describe('neue Fassadenteile sind reine Optik in nahen Detailstufen', () => {
  const plain = vcMat();
  const lm = { wood: plain, metal: plain, stone: plain, plain, dark: plain, sign: new THREE.MeshStandardMaterial(), signCell: () => [0, 0, 1, 1] } as unknown as LocalMats;

  it('Regenrinne mit Fallrohr: keine Collider, keine begehbaren Flächen, nur detail/fine', () => {
    const ctx = fakeCtx();
    const acc = new Acc(ctx);
    acc.in(P(0, 0, 0), () => gutter(acc, lm, 5, 3, 4.5, 4, '#5e4028', 4.6, () => 0, { y: 2.6, z: 3.6 }));
    acc.flush();
    expect(ctx.colliders).toHaveLength(0);
    expect(ctx.walk).toHaveLength(0);
    const { group, lod } = ctx.sink.buildStatic(16);
    const totals = lod.classTotals();
    // Klassen 0/1/2 (Kern, Nah) leer – alles Detail (3, 5) oder Fein (6)
    expect(totals[0] + totals[1] + totals[2] + totals[4]).toBe(0);
    expect(totals[3] + totals[5] + totals[6]).toBeGreaterThan(0);
    expect(group.children.length).toBeGreaterThan(0);
    lod.dispose();
  });

  it('Wandlaterne: Glas leuchtet über das gemeinsame Laternenmaterial, Detailstufe', () => {
    const ctx = fakeCtx();
    const acc = new Acc(ctx);
    const glass = new THREE.MeshStandardMaterial({ emissive: new THREE.Color('#ffb850'), emissiveIntensity: 0.2 });
    const fc: FC = { acc, lm, glass: plain, timber: '#5e4028', frame: '#e6dcc8', shutter: '#3f6247', doorColor: '#7a5030', rnd: () => 0.5 };
    wallLantern(fc, glass, 0.8, 1.9);
    acc.flush();
    expect(ctx.colliders).toHaveLength(0);
    expect(ctx.walk).toHaveLength(0);
    const { lod } = ctx.sink.buildStatic(16);
    const totals = lod.classTotals();
    expect(totals[0] + totals[1] + totals[2] + totals[4]).toBe(0);
    expect(lod.batches.some((b) => b.source === glass)).toBe(true);
    lod.dispose();
  });
});
