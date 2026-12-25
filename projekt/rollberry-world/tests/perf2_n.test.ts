import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ambientCounts } from '../src/engine/ambient';
import { qualityProfile } from '../src/engine/quality';
import { decalFar, treeFar, treeShadowNear } from '../src/engine/nature/build';
import { ShadowCull } from '../src/engine/nature/cull';
import { grassDensityAt, grassKeep, grassParams } from '../src/engine/nature/grass';
import { buildImpostorAtlas, rasterImpostor } from '../src/engine/nature/impostor';
import { ScatterLayer, type ScatterItem } from '../src/engine/nature/scatter';
import { cloudBudget, shadowExtent, shadowSector } from '../src/engine/nature/sky';
import { terrainTileIndices } from '../src/engine/nature/terrain';
import type { Quality } from '../src/engine/nature/uniforms';

const QS: Quality[] = ['high', 'medium', 'low'];

describe('Terrain-Kacheln', () => {
  it('Kacheln decken das Raster lückenlos und überschneidungsfrei ab (Normale nach oben)', () => {
    const res = 13; // 12 Zellen, 3×3 Kacheln à 4 Zellen
    const seen = new Map<string, number>();
    let tris = 0;
    for (let tz = 0; tz < 3; tz++) {
      for (let tx = 0; tx < 3; tx++) {
        const idx = terrainTileIndices(res, tx * 4, tz * 4, 4);
        for (let t = 0; t < idx.length; t += 3) {
          const p = [idx[t], idx[t + 1], idx[t + 2]].map((i) => [i % res, Math.floor(i / res)]);
          const y = (p[1][1] - p[0][1]) * (p[2][0] - p[0][0]) - (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]);
          expect(y).toBeGreaterThan(0);
          const key = [idx[t], idx[t + 1], idx[t + 2]].sort((a, b) => a - b).join(',');
          seen.set(key, (seen.get(key) ?? 0) + 1);
          tris++;
        }
      }
    }
    expect(tris).toBe(12 * 12 * 2);
    expect([...seen.values()].every((n) => n === 1)).toBe(true);
  });
});

describe('Gras: Reichweite, Dichte, Ausdünnung', () => {
  it('folgt dem Profil und dünnt nach außen aus', () => {
    for (const q of QS) {
      const g = grassParams(q);
      const p = qualityProfile(q);
      expect(g.radius).toBe(p.grassDistance);
      expect(g.near).toBeLessThan(g.radius);
      expect(grassDensityAt(g.near * 0.5, g.near)).toBe(1);
      expect(grassDensityAt(g.near * 2, g.near)).toBeCloseTo(0.25, 5);
      // jenseits Reichweite + Rand nie gezeichnet, nah immer
      expect(grassKeep(g.radius + 3.5, 0, g)).toBe(false);
      expect(grassKeep(1, 0.99, g)).toBe(true);
    }
    expect(grassParams('low').spacing).toBeGreaterThan(grassParams('medium').spacing);
    expect(grassParams('medium').spacing).toBeGreaterThan(grassParams('high').spacing);
  });

  it('hält die Büschelbudgets je Stufe (Mittel: Onboard-Grafik, Hoch: eigenständige Grafikkarte)', () => {
    // Büschel im Vollkreis beim tatsächlichen Abstand der Stufe (im Blickfeld ist es etwa die Hälfte)
    const count = (q: (typeof QS)[number]): number => {
      const g = grassParams(q);
      let n = 0;
      const step = g.spacing;
      for (let x = -g.radius - 4; x <= g.radius + 4; x += step) {
        for (let z = -g.radius - 4; z <= g.radius + 4; z += step) {
          const r = ((Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1 + 1) % 1;
          if (grassKeep(Math.hypot(x, z), r, g)) n++;
        }
      }
      return n;
    };
    // Vor PERF2: alle Büschel bis 26 m + Chunkrand (≈ 32 m) bei 0,45 m Abstand
    const before = (Math.PI * 32 * 32) / (0.45 * 0.45);
    // Onboard-Stufe (Mittel) bleibt deutlich unter dem alten Stand
    expect(count('medium')).toBeLessThan(before * 0.75);
    expect(count('low')).toBeLessThan(count('medium'));
    // Hoch (NATUR 1): dichte Wiese für eigenständige Grafikkarten, aber gedeckelt
    expect(count('high')).toBeGreaterThan(count('medium') * 2);
    expect(count('high')).toBeLessThan(34000);
  });
});

describe('Schattenkamera und Wolken', () => {
  it('Ausdehnung aus shadowDistance, Sektor mit Hysterese', () => {
    expect(shadowExtent('high')).toBeCloseTo(qualityProfile('high').shadowDistance * 0.6, 5);
    expect(shadowExtent('medium')).toBeLessThan(shadowExtent('high'));
    const s0 = shadowSector(1, 0, -1);
    // kleine Drehung (≈ 10°) behält den Sektor, große (≈ 30°) wechselt
    expect(shadowSector(Math.cos(0.17), Math.sin(0.17), s0)).toBe(s0);
    expect(shadowSector(Math.cos(0.52), Math.sin(0.52), s0)).not.toBe(s0);
    // zurück kurz hinter die Grenze: kein Pendeln
    const s1 = shadowSector(Math.cos(0.52), Math.sin(0.52), s0);
    expect(shadowSector(Math.cos(0.36), Math.sin(0.36), s1)).toBe(s1);
  });

  it('Wolkenbudget nach Partikelbudget', () => {
    expect(cloudBudget('high')).toEqual({ count: 15, detail: 2 });
    expect(cloudBudget('medium').detail).toBe(1);
    expect(cloudBudget('low').count).toBeLessThanOrEqual(cloudBudget('medium').count);
  });
});

describe('Baum-Stufen und Impostoren', () => {
  it('Reichweiten aus dem Profil', () => {
    for (const q of QS) {
      const p = qualityProfile(q);
      expect(treeFar(p)).toBeGreaterThan(p.treeLod1);
      expect(treeFar(p)).toBeLessThanOrEqual(Math.min(400, p.drawDistance));
      expect(treeShadowNear(p)).toBeLessThan(p.treeLod0);
      expect(decalFar(p)).toBeGreaterThan(p.detailDistance);
    }
  });

  it('Rasterbild deckt die Silhouette ab, Normalen zur Kamera', () => {
    const box = new THREE.BoxGeometry(2, 4, 2).translate(0, 2, 0);
    const n = box.getAttribute('position').count;
    box.setAttribute('color', new THREE.Float32BufferAttribute(new Array(n * 3).fill(0.5), 3));
    box.setAttribute('aVeg', new THREE.Float32BufferAttribute(new Array(n * 2).fill(1), 2));
    const cell = rasterImpostor(box, 32, 64);
    let covered = 0;
    let nz = 0;
    for (let i = 0; i < 32 * 64; i++) {
      covered += cell.cov[i];
      if (cell.cov[i] > 0.99) nz += cell.nrm[i * 3 + 2];
    }
    // Quader 2 × 4 m im Zellbereich (x1 − x0) × (y1 − y0)
    const expected = ((2 * 4) / ((cell.x1 - cell.x0) * (cell.y1 - cell.y0))) * 32 * 64;
    expect(covered).toBeGreaterThan(expected * 0.9);
    expect(covered).toBeLessThan(expected * 1.1);
    expect(nz).toBeGreaterThan(0);
    const atlas = buildImpostorAtlas([box, box.clone()], 16, 32, 2);
    expect(atlas.geometries.length).toBe(2);
    const uv = atlas.geometries[1].getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      expect(uv.getX(i)).toBeGreaterThanOrEqual(0);
      expect(uv.getX(i)).toBeLessThanOrEqual(1);
    }
    expect(atlas.width).toBe(32);
  });

  it('verteilt auf drei Stufen, Schatten fein nah / vereinfacht fern, nichts jenseits der Schattenreichweite', () => {
    const geo = new THREE.BoxGeometry(1, 4, 1).translate(0, 2, 0);
    const geo1 = new THREE.BoxGeometry(1, 4, 1).translate(0, 2, 0);
    const quad = new THREE.PlaneGeometry(1, 4);
    const mats = { material: new THREE.MeshLambertMaterial(), depth: new THREE.MeshDepthMaterial() };
    const items: ScatterItem[] = [];
    for (let x = -200; x <= 200; x += 5) for (let z = -200; z <= 200; z += 5) items.push({ x, y: 0, z, rot: 0, s: 1 });
    const layer = new ScatterLayer(
      't',
      items,
      [
        { geometry: geo, maxDist: 40, castShadow: true },
        { geometry: geo1, maxDist: 120, castShadow: true, receiveShadow: false },
        { geometry: quad, maxDist: 300, castShadow: false, material: new THREE.MeshBasicMaterial(), receiveShadow: false },
      ],
      mats,
      { jitter: 0.07, shadowDistance: 60, shadowNear: 25, shadowFarGeometry: geo1 },
    );
    layer.update(0, 0, true);
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const dists = (mesh: THREE.InstancedMesh) => {
      const out: number[] = [];
      for (let i = 0; i < mesh.count; i++) {
        m.fromArray(mesh.instanceMatrix.array, i * 16);
        p.setFromMatrixPosition(m);
        out.push(Math.hypot(p.x, p.z));
      }
      return out;
    };
    const [d0, d1, d2] = layer.meshes.map(dists);
    expect(Math.max(...d0)).toBeLessThanOrEqual(40 * 1.071);
    expect(Math.min(...d1)).toBeGreaterThanOrEqual(40 * 0.929);
    expect(Math.max(...d1)).toBeLessThanOrEqual(120 * 1.071);
    expect(Math.min(...d2)).toBeGreaterThanOrEqual(120 * 0.929);
    expect(layer.meshes[1].receiveShadow).toBe(false);
    expect(layer.meshes[2].material).not.toBe(mats.material);
    // gestreute Grenze: Instanzen knapp innerhalb 40 m liegen teils schon in Stufe 1
    expect(d1.some((d) => d < 40)).toBe(true);

    const sun = new THREE.DirectionalLight();
    sun.castShadow = true;
    const ext = 80;
    Object.assign(sun.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far: 400 });
    sun.position.set(60, 120, 30);
    sun.target.position.set(0, 0, 0);
    sun.updateMatrixWorld();
    const sc = new ShadowCull();
    sc.update(sun);
    layer.updateShadow(0, 0, sc);
    const sn = dists(layer.shadowMesh!);
    const sf = dists(layer.shadowMeshFar!);
    expect(sn.length).toBeGreaterThan(0);
    expect(sf.length).toBeGreaterThan(0);
    expect(Math.max(...sn)).toBeLessThanOrEqual(25.01);
    expect(Math.min(...sf)).toBeGreaterThan(25);
    expect(Math.max(...sf)).toBeLessThanOrEqual(60.01);
    expect(layer.shadowMeshFar!.geometry).toBe(geo1);
  });
});

describe('Ambient-Budgets', () => {
  it('Teilchen folgen dem Partikelbudget, Fauna bleibt', () => {
    const h = ambientCounts('high'), l = ambientCounts('low');
    expect(h.rain).toBeGreaterThan(l.rain);
    expect(h.insects.fireflies).toBeGreaterThan(l.insects.fireflies);
    expect(h.birds.flocks).toBeGreaterThanOrEqual(l.birds.flocks);
    expect(h.rain).toBe(Math.round(2800 * qualityProfile('high').particles));
  });
});
