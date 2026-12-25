import { clamp, lerp, pointSegment, polylineBounds, polylineDistance, smoothstep } from '../core/math';
import { SimplexNoise } from '../core/noise';
import type { GroundKind, TerrainLayout, Vec2 } from '../data/types';

/**
 * Reines (three.js-freies) Höhenfeld des Außenbereichs.
 * Es ist die einzige Wahrheit für Bodenhöhe, Wassertiefe und Untergrundart.
 * Das gerenderte Terrain-Mesh MUSS mit `triangulation()` erzeugt werden, damit
 * `heightAt` exakt mit der sichtbaren Oberfläche übereinstimmt.
 */
export interface Heightfield {
  readonly layout: TerrainLayout;
  readonly size: number;
  readonly res: number;
  readonly cell: number;
  /** Rasterhöhen, Index = iz * res + ix; Welt x = -size/2 + ix*cell, z = -size/2 + iz*cell */
  readonly heights: Float32Array;
  /** Höhe der Terrain-Oberfläche (identisch zur Dreiecksinterpolation des Meshes) */
  heightAt(x: number, z: number): number;
  /** Höhe, auf der man steht (berücksichtigt Brücken/Stege) */
  walkHeightAt(x: number, z: number): number;
  /** Deckhöhe einer Brücke/eines Stegs oder null */
  deckAt(x: number, z: number): { y: number; id: string } | null;
  normalAt(x: number, z: number): [number, number, number];
  groundAt(x: number, z: number): GroundKind;
  /** Wassertiefe (> 0 nur im Fluss) */
  waterDepthAt(x: number, z: number): number;
  /** Abstand zur Flussmitte */
  riverDistance(x: number, z: number): number;
  /** Abstand zur nächsten Straße/Weg (Mittellinie minus halbe Breite; < 0 = auf dem Weg) */
  roadDistance(x: number, z: number): number;
  inForest(x: number, z: number): string | null;
  inField(x: number, z: number): TerrainLayout['fields'][number] | null;
  inClearing(x: number, z: number): boolean;
  /** Liefert Positions- und Indexdaten für das Terrain-Mesh (y-up, Dreiecksaufteilung wie heightAt) */
  triangulation(): { positions: Float32Array; indices: Uint32Array };
}

export function pointInPolygon(x: number, z: number, poly: readonly Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1];
    const xj = poly[j][0], zj = poly[j][1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi) inside = !inside;
  }
  return inside;
}

function polygonBounds(poly: readonly Vec2[]) {
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (const [x, z] of poly) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  }
  return { minX, minZ, maxX, maxZ };
}

const cache = new Map<TerrainLayout, Heightfield>();

export function createHeightfield(layout: TerrainLayout): Heightfield {
  const cached = cache.get(layout);
  if (cached) return cached;
  const hf = buildHeightfield(layout);
  cache.set(layout, hf);
  return hf;
}

function buildHeightfield(L: TerrainLayout): Heightfield {
  const noise = new SimplexNoise(4242);
  const size = L.size;
  const res = L.resolution;
  const cell = size / (res - 1);
  const half = size / 2;
  const hw = L.river.width / 2;
  const forestBounds = L.forests.map((f) => ({ f, b: polygonBounds(f.polygon) }));
  const fieldBounds = L.fields.map((f) => ({ f, b: polygonBounds(f.polygon) }));

  function rawHeight(x: number, z: number): number {
    let h = L.baseHeight + noise.fbm(x * 0.0075, z * 0.0075, 4) * 3.2 + noise.fbm(x * 0.035 + 11, z * 0.035 - 7, 2) * 0.45;
    // Randgebirge
    const edge = Math.max(Math.abs(x), Math.abs(z)) - (L.playExtent - 18);
    if (edge > 0) {
      const t = edge / 40;
      // jenseits des begehbaren Bereichs (t > 0,45) nur noch Vorberge; die Gipfel baut die Fernkulisse (mountains.ts)
      const rise = t <= 0.45 ? Math.pow(t, 1.6) * 20 : 5.57 + 15 * (t - 0.45) + 5 * smoothstep(0.6, 1.9, t) * noise.fbm(x * 0.018 + 5, z * 0.018, 3);
      h += rise * (0.75 + 0.5 * (noise.noise2(x * 0.02, z * 0.02) * 0.5 + 0.5));
    }
    // Hügel
    for (const hl of L.hills) {
      const d = Math.hypot(x - hl.pos[0], z - hl.pos[1]);
      if (d < hl.radius) {
        const top = hl.flatTop ?? 0;
        const t = 1 - smoothstep(top, hl.radius, d);
        h += hl.height * t;
      }
    }
    // Ebene Flächen (Dorf, Hof …)
    for (const f of L.flats) {
      const d = Math.hypot(x - f.pos[0], z - f.pos[1]);
      if (d < f.radius + f.falloff) {
        const w = 1 - smoothstep(f.radius, f.radius + f.falloff, d);
        const target = L.baseHeight + (f.height ?? 0) + noise.noise2(x * 0.05, z * 0.05) * 0.12;
        h = lerp(h, target, w);
      }
    }
    // Fluss einschneiden
    const rd = polylineDistance(x, z, L.river.points);
    if (rd < hw + 14) {
      let riverH: number;
      if (rd < hw) {
        const u = rd / hw;
        riverH = L.waterLevel - 0.05 - L.river.depth * (1 - u * u);
      } else {
        riverH = L.waterLevel + 0.12 + (rd - hw) * 0.38;
      }
      h = Math.min(h, riverH);
    }
    // Talausgang: am Rand läuft das Ufer sanft in die Vorberge aus (keine senkrechten Wände neben dem Fluss)
    if (edge > 0 && rd < hw + 90) {
      const free = (1 - smoothstep(0, 24, edge)) * 40;
      h = Math.min(h, L.waterLevel + 5.4 + Math.max(0, rd - hw - 14) * 0.42 + free);
    }
    return h;
  }

  const heights = new Float32Array(res * res);
  for (let iz = 0; iz < res; iz++) {
    for (let ix = 0; ix < res; ix++) {
      heights[iz * res + ix] = rawHeight(-half + ix * cell, -half + iz * cell);
    }
  }

  const H = (ix: number, iz: number) => heights[clamp(iz, 0, res - 1) * res + clamp(ix, 0, res - 1)];

  // Dreiecksaufteilung je Zelle: Diagonale von (ix+1, iz) nach (ix, iz+1)
  function heightAt(x: number, z: number): number {
    const fx = (x + half) / cell;
    const fz = (z + half) / cell;
    let ix = Math.floor(fx);
    let iz = Math.floor(fz);
    ix = clamp(ix, 0, res - 2);
    iz = clamp(iz, 0, res - 2);
    const u = clamp(fx - ix, 0, 1);
    const v = clamp(fz - iz, 0, 1);
    const h00 = H(ix, iz), h10 = H(ix + 1, iz), h01 = H(ix, iz + 1), h11 = H(ix + 1, iz + 1);
    if (u + v <= 1) return h00 + (h10 - h00) * u + (h01 - h00) * v;
    return h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v);
  }

  function deckAt(x: number, z: number): { y: number; id: string } | null {
    for (const d of L.decks) {
      const r = pointSegment(x, z, d.a[0], d.a[1], d.b[0], d.b[1]);
      const len = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]);
      // t ungeklemmt, damit die Enden sauber abgeschnitten werden
      const tRaw = ((x - d.a[0]) * (d.b[0] - d.a[0]) + (z - d.a[1]) * (d.b[1] - d.a[1])) / (len * len);
      if (tRaw < 0 || tRaw > 1 || r.d > d.width / 2) continue;
      return { y: deckHeight(d, tRaw), id: d.id };
    }
    return null;
  }

  function deckHeight(d: TerrainLayout['decks'][number], t: number): number {
    const ya = Math.max(heightAt(d.a[0], d.a[1]), L.waterLevel + 0.3) + d.lift;
    const yb = d.flat ? ya : Math.max(heightAt(d.b[0], d.b[1]), L.waterLevel + 0.3) + d.lift;
    return lerp(ya, yb, t) + d.hump * Math.sin(Math.PI * t);
  }

  function riverDistance(x: number, z: number) {
    return polylineDistance(x, z, L.river.points);
  }

  // Straßen mit Box: Straßen, deren Box schon weiter weg ist als der bisher beste Abstand, entfallen
  const roadBoxes = L.roads.map((r) => ({ r, b: polylineBounds(r.points), hw: r.width / 2 }));

  function roadDistance(x: number, z: number) {
    let best = Infinity;
    for (const { r, b, hw: rw } of roadBoxes) {
      const ox = x < b.minX ? b.minX - x : x > b.maxX ? x - b.maxX : 0;
      const oz = z < b.minZ ? b.minZ - z : z > b.maxZ ? z - b.maxZ : 0;
      if (Math.sqrt(ox * ox + oz * oz) - rw >= best) continue;
      const d = polylineDistance(x, z, r.points) - rw;
      if (d < best) best = d;
    }
    for (const p of L.plazas) {
      const d = Math.hypot(x - p.pos[0], z - p.pos[1]) - p.radius;
      if (d < best) best = d;
    }
    return best;
  }

  function inForest(x: number, z: number): string | null {
    for (const { f, b } of forestBounds) {
      if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
      if (pointInPolygon(x, z, f.polygon)) return f.id;
    }
    return null;
  }

  function inField(x: number, z: number) {
    for (const { f, b } of fieldBounds) {
      if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
      if (pointInPolygon(x, z, f.polygon)) return f;
    }
    return null;
  }

  function inClearing(x: number, z: number) {
    return L.clearings.some((c) => Math.hypot(x - c.pos[0], z - c.pos[1]) < c.radius);
  }

  function normalAt(x: number, z: number): [number, number, number] {
    const e = cell * 0.5;
    const dx = heightAt(x + e, z) - heightAt(x - e, z);
    const dz = heightAt(x, z + e) - heightAt(x, z - e);
    const nx = -dx, ny = 2 * e, nz = -dz;
    const l = Math.hypot(nx, ny, nz);
    return [nx / l, ny / l, nz / l];
  }

  function groundAt(x: number, z: number): GroundKind {
    const rd = riverDistance(x, z);
    if (rd < hw - 0.4) return 'water';
    for (const p of L.plazas) if (Math.hypot(x - p.pos[0], z - p.pos[1]) < p.radius) return 'cobble';
    for (const { r, b, hw: rw } of roadBoxes) {
      if (x < b.minX - rw || x > b.maxX + rw || z < b.minZ - rw || z > b.maxZ + rw) continue;
      if (polylineDistance(x, z, r.points) < rw) return r.kind === 'road' ? 'road' : 'path';
    }
    if (rd < hw + 1.6) return 'sand';
    const f = inField(x, z);
    if (f) return f.crop === 'pasture' ? 'meadow' : 'field';
    const n = normalAt(x, z);
    if (n[1] < 0.82) return 'rock';
    if (inForest(x, z) && !inClearing(x, z)) return 'forest';
    return noise.noise2(x * 0.03, z * 0.03) > 0.35 ? 'meadow' : 'grass';
  }

  function waterDepthAt(x: number, z: number) {
    const rd = riverDistance(x, z);
    if (rd > hw + 1) return 0;
    return Math.max(0, L.waterLevel - heightAt(x, z));
  }

  function triangulation() {
    const positions = new Float32Array(res * res * 3);
    for (let iz = 0; iz < res; iz++) {
      for (let ix = 0; ix < res; ix++) {
        const i = iz * res + ix;
        positions[i * 3] = -half + ix * cell;
        positions[i * 3 + 1] = heights[i];
        positions[i * 3 + 2] = -half + iz * cell;
      }
    }
    const indices = new Uint32Array((res - 1) * (res - 1) * 6);
    let k = 0;
    for (let iz = 0; iz < res - 1; iz++) {
      for (let ix = 0; ix < res - 1; ix++) {
        const a = iz * res + ix; // (ix, iz)
        const b = a + 1; // (ix+1, iz)
        const c = a + res; // (ix, iz+1)
        const d = c + 1; // (ix+1, iz+1)
        // Gegen den Uhrzeigersinn von oben (+y) gesehen → Normale zeigt nach oben
        indices[k++] = a; indices[k++] = c; indices[k++] = b;
        indices[k++] = b; indices[k++] = c; indices[k++] = d;
      }
    }
    return { positions, indices };
  }

  return {
    layout: L,
    size,
    res,
    cell,
    heights,
    heightAt,
    walkHeightAt: (x, z) => deckAt(x, z)?.y ?? heightAt(x, z),
    deckAt,
    normalAt,
    groundAt,
    waterDepthAt,
    riverDistance,
    roadDistance,
    inForest,
    inField,
    inClearing,
    triangulation,
  };
}

/** Deckhöhe entlang eines Stegs/Brücke an Parameter t (für das Rendering der Brücke) */
export function deckHeightAt(hf: Heightfield, deckId: string, t: number): number {
  const d = hf.layout.decks.find((x) => x.id === deckId);
  if (!d) throw new Error(`Deck ${deckId} unbekannt`);
  const ya = Math.max(hf.heightAt(d.a[0], d.a[1]), hf.layout.waterLevel + 0.3) + d.lift;
  const yb = d.flat ? ya : Math.max(hf.heightAt(d.b[0], d.b[1]), hf.layout.waterLevel + 0.3) + d.lift;
  return lerp(ya, yb, t) + d.hump * Math.sin(Math.PI * t);
}
