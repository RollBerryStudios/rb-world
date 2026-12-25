import * as THREE from 'three';
import { clamp, smoothstep } from '../../core/math';
import { SimplexNoise } from '../../core/noise';
import type { Heightfield } from '../../world/heightfield';
import type { Collider } from '../types';

/**
 * Vorberechnete Bodeninformationen auf dem Raster des Höhenfelds (ein Wert pro Terrain-Vertex).
 * Liefert die Vertexfarben des Terrains, Gras-Dichte und Gewichte für die Streuung von Pflanzen.
 */
export interface GroundInfo {
  readonly hf: Heightfield;
  readonly res: number;
  readonly cell: number;
  readonly half: number;
  /** lineare RGB-Farbe je Vertex */
  readonly color: Float32Array;
  /** 0 = Erde/Fels-Detailmuster, 1 = Gras-Detailmuster */
  readonly detail: Float32Array;
  /** Dichte für Grasbüschel 0..1 */
  readonly grass: Float32Array;
  /** Blütenflecken 0..1 (feine Blütentupfer im Geländeshader, nur „Hoch“ und nah) */
  readonly flora: Float32Array;
  /** Gewichte 0..1 */
  readonly forest: Float32Array;
  readonly meadow: Float32Array;
  readonly rock: Float32Array;
  readonly field: Float32Array;
  readonly slope: Float32Array;
  readonly roadDist: Float32Array;
  readonly riverDist: Float32Array;
  sample(arr: Float32Array, x: number, z: number): number;
  sampleColor(x: number, z: number, out: THREE.Color): THREE.Color;
}

const infoCache = new WeakMap<Heightfield, GroundInfo>();

const C = (hex: string) => new THREE.Color(hex);
/**
 * Bodenpalette (LOOK N2): natürlicheres, weniger grelles Grün mit mehreren Bodenarten – satte und trockene
 * Grasflecken, Blumenwiese (Butterblumen-Gelb, Klee-Weiß, Lila), Erdflecken, Kies an Wegrändern, Moos an Hängen
 * und im Wald, Nadelstreu, Fels mit Flechten. Alles steckt in den Vertexfarben (keine Kosten je Pixel).
 */
export const GROUND_COLORS = {
  grassA: C('#4a6e31'),
  grassB: C('#63853d'),
  lush: C('#3d6232'),
  dry: C('#868a4c'),
  clover: C('#52764a'),
  meadowA: C('#789245'),
  meadowB: C('#8c9c50'),
  bloomYellow: C('#a59f4c'),
  bloomWhite: C('#9aa47e'),
  bloomViolet: C('#7d7a5e'),
  mountain: C('#737a54'),
  forest: C('#3d4926'),
  litter: C('#5a4730'),
  needles: C('#5d3f29'),
  moss: C('#4a6428'),
  clearing: C('#5a843e'),
  dirt: C('#6d583c'),
  gravel: C('#8b8370'),
  sand: C('#a08c6c'),
  mud: C('#5a4f3c'),
  bed: C('#463f30'),
  rockA: C('#76716a'),
  rockB: C('#8f8879'),
  lichen: C('#8c8d5c'),
  snow: C('#e4e8ec'),
  road: C('#8f7a58'),
  plaza: C('#6e665a'),
  soil: C('#5e4530'),
  soilLight: C('#8a7046'),
  trampled: C('#74804c'),
};

const CROP_SOIL: Record<string, THREE.Color | null> = {
  wheat: C('#8c7448'),
  cabbage: C('#5a412c'),
  vegetables: C('#563f2b'),
  soil: C('#634831'),
  herbs: C('#4e3926'),
  pasture: null,
};

export function getGroundInfo(hf: Heightfield): GroundInfo {
  const cached = infoCache.get(hf);
  if (cached) return cached;
  const info = computeGroundInfo(hf);
  infoCache.set(hf, info);
  return info;
}

function blur(src: Float32Array, res: number, passes: number): Float32Array {
  let a: Float32Array = src;
  let b: Float32Array = new Float32Array(src.length);
  for (let p = 0; p < passes; p++) {
    for (let z = 0; z < res; z++) {
      for (let x = 0; x < res; x++) {
        let s = 0, n = 0;
        for (let dz = -1; dz <= 1; dz++) {
          const zz = z + dz;
          if (zz < 0 || zz >= res) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= res) continue;
            s += a[zz * res + xx];
            n++;
          }
        }
        b[z * res + x] = s / n;
      }
    }
    const t = a === src ? new Float32Array(src.length) : a;
    a = b;
    b = t;
  }
  return a;
}

function computeGroundInfo(hf: Heightfield): GroundInfo {
  const L = hf.layout;
  const res = hf.res;
  const cell = hf.cell;
  const half = hf.size / 2;
  const N = res * res;
  const H = hf.heights;
  const hw = L.river.width / 2;
  const meadowNoise = new SimplexNoise(4242); // identisch zu heightfield.groundAt
  const nz = new SimplexNoise(9001);

  const slope = new Float32Array(N);
  const roadDist = new Float32Array(N);
  const riverDist = new Float32Array(N);
  const forestRaw = new Float32Array(N);
  const fieldRaw = new Float32Array(N);
  const cropIdx = new Int16Array(N).fill(-1);
  const meadow = new Float32Array(N);
  const clearingW = new Float32Array(N);

  const hAt = (ix: number, iz: number) => H[clamp(iz, 0, res - 1) * res + clamp(ix, 0, res - 1)];

  for (let iz = 0; iz < res; iz++) {
    for (let ix = 0; ix < res; ix++) {
      const i = iz * res + ix;
      const x = -half + ix * cell;
      const z = -half + iz * cell;
      const dx = hAt(ix + 1, iz) - hAt(ix - 1, iz);
      const dz = hAt(ix, iz + 1) - hAt(ix, iz - 1);
      slope[i] = (2 * cell) / Math.hypot(dx, dz, 2 * cell);
      roadDist[i] = hf.roadDistance(x, z);
      riverDist[i] = hf.riverDistance(x, z);
      forestRaw[i] = hf.inForest(x, z) ? 1 : 0;
      const f = hf.inField(x, z);
      if (f) {
        const ci = L.fields.indexOf(f);
        cropIdx[i] = ci;
        fieldRaw[i] = f.crop === 'pasture' ? 0 : 1;
      }
      meadow[i] = smoothstep(0.18, 0.5, meadowNoise.noise2(x * 0.03, z * 0.03));
      let cw = 0;
      for (const c of L.clearings) {
        const d = Math.hypot(x - c.pos[0], z - c.pos[1]);
        cw = Math.max(cw, 1 - smoothstep(c.radius - 5, c.radius + 1, d));
      }
      clearingW[i] = cw;
    }
  }
  const forestB = blur(forestRaw, res, 2);
  const fieldB = blur(fieldRaw, res, 1);
  const forest = new Float32Array(N);
  for (let i = 0; i < N; i++) forest[i] = forestB[i] * (1 - clearingW[i]);

  const color = new Float32Array(N * 3);
  const detail = new Float32Array(N);
  const grass = new Float32Array(N);
  const flora = new Float32Array(N);
  const rock = new Float32Array(N);
  const tmp = new THREE.Color();
  const tmp2 = new THREE.Color();
  const G = GROUND_COLORS;

  for (let iz = 0; iz < res; iz++) {
    for (let ix = 0; ix < res; ix++) {
      const i = iz * res + ix;
      const x = -half + ix * cell;
      const z = -half + iz * cell;
      const h = H[i];
      const n1 = nz.fbm(x * 0.018, z * 0.018, 3) * 0.5 + 0.5;
      const n2 = nz.noise2(x * 0.13 + 50, z * 0.13 - 20);
      const n3 = nz.noise2(x * 0.06 - 31, z * 0.06 + 17) * 0.5 + 0.5;

      // Grundgras: sattes und helleres Grün, dazu satte Senken (feucht) und trockene Kuppen
      const n4 = nz.noise2(x * 0.045 + 13, z * 0.045 - 7);
      const n5 = nz.noise2(x * 0.11 - 71, z * 0.11 + 33);
      const c = tmp.copy(G.grassA).lerp(G.grassB, clamp(n1 * 1.2 - 0.1, 0, 1));
      c.lerp(G.clover, smoothstep(0.25, 0.7, n5) * 0.35);
      const hx = hAt(ix + 2, iz) + hAt(ix - 2, iz) + hAt(ix, iz + 2) + hAt(ix, iz - 2) - 4 * h; // > 0: Senke
      c.lerp(G.lush, clamp(smoothstep(0.1, 0.9, hx) * 0.55 + smoothstep(hw + 12, hw + 3, riverDist[i]) * 0.45, 0, 0.6));
      const dryW = smoothstep(0.2, 0.75, n4) * (0.45 + 0.55 * smoothstep(-0.3, -1.2, hx)) * 0.55;
      c.lerp(G.dry, dryW);
      // Wiese (heller, gelbgrüner) mit Blütenflecken (aus der Ferne als Farbschimmer)
      c.lerp(tmp2.copy(G.meadowA).lerp(G.meadowB, n3), meadow[i] * 0.7);
      const bloom = meadow[i] * smoothstep(0.15, 0.65, n5) * (1 - dryW);
      const bloomC = n4 > 0.25 ? G.bloomYellow : n4 < -0.3 ? G.bloomViolet : G.bloomWhite;
      c.lerp(bloomC, bloom * 0.42);
      // Höhenlagen trockener
      c.lerp(G.mountain, smoothstep(5, 22, h) * 0.8);
      // Lichtung: sattes Grün
      c.lerp(G.clearing, clearingW[i] * 0.55);
      // Waldboden: Laubstreu, Nadelstreu und Moospolster
      const fw = forest[i];
      tmp2.copy(G.forest).lerp(G.litter, smoothstep(0.35, 0.75, n3) * 0.75);
      tmp2.lerp(G.needles, smoothstep(0.3, 0.8, n4) * 0.45);
      tmp2.lerp(G.moss, smoothstep(0.2, 0.7, n5) * 0.55);
      c.lerp(tmp2, fw * 0.92);
      // Felder
      let fieldW = 0;
      const ci = cropIdx[i];
      if (ci >= 0) {
        const soil = CROP_SOIL[L.fields[ci].crop];
        if (soil) {
          fieldW = smoothstep(0.2, 0.8, fieldB[i]);
          c.lerp(soil, fieldW);
        }
      } else if (fieldB[i] > 0) {
        fieldW = fieldB[i] * 0.5;
        c.lerp(G.soil, fieldW * 0.6);
      }
      // Moos an Hängen (Übergang Gras → Fels), dann Fels mit Flechten
      const mossW = smoothstep(0.93, 0.84, slope[i] + n2 * 0.025) * (1 - smoothstep(0.8, 0.7, slope[i]));
      c.lerp(G.moss, mossW * 0.6);
      const rw = smoothstep(0.88, 0.74, slope[i] + n2 * 0.03);
      rock[i] = rw;
      tmp2.copy(G.rockA).lerp(G.rockB, n3);
      // Gesteinsschichten und Rinnen
      tmp2.multiplyScalar(0.84 + 0.2 * (0.5 + 0.5 * Math.sin(h * 0.85 + n2 * 2.2 + x * 0.02)) + nz.noise2(x * 0.11, z * 0.11) * 0.08);
      tmp2.lerp(G.lichen, smoothstep(0.35, 0.8, n5) * 0.3);
      tmp2.lerp(G.moss, smoothstep(0.45, 0.9, n4) * smoothstep(0.55, 0.72, slope[i]) * 0.4);
      c.lerp(tmp2, rw);
      // Schnee auf den Gipfeln
      const sw = smoothstep(46, 58, h + n2 * 5) * smoothstep(0.55, 0.8, slope[i]);
      c.lerp(G.snow, sw);
      // Ufer: sattes Ufergras, Sand/Kies, Schlamm, Flussbett
      const rd = riverDist[i];
      const sandW = 1 - smoothstep(hw + 0.2, hw + 1.9 + n2 * 0.7, rd);
      c.lerp(n5 > 0.2 ? G.gravel : G.sand, sandW * 0.75);
      c.lerp(G.mud, 1 - smoothstep(hw - 0.8, hw + 0.6, rd));
      if (h < L.waterLevel) c.lerp(G.bed, smoothstep(0, 1.2, L.waterLevel - h));
      // Wege (unter den Wegbändern etwas Erde → weicher Übergang) und Kies-/Erdsaum am Rand
      const rdist = roadDist[i];
      let inPlaza = false;
      for (const p of L.plazas) if (Math.hypot(x - p.pos[0], z - p.pos[1]) < p.radius + 1.5) inPlaza = true;
      const roadW = 1 - smoothstep(-0.6, 1.1, rdist);
      const rimW = smoothstep(-0.4, 0.6, rdist) * (1 - smoothstep(0.9, 2.6 + n5 * 0.8, rdist)) * (inPlaza ? 0.3 : 0.5);
      c.lerp(n2 > 0 ? G.gravel : G.dirt, rimW * (1 - fw * 0.5));
      c.lerp(inPlaza ? G.plaza : G.road, roadW * 0.8);
      // kleine Erdflecken (Maulwurfshügel, ausgetretene Stellen) außerhalb von Wald und Feldern
      const dirtW = smoothstep(0.62, 0.8, n5 * 0.6 + n4 * 0.5) * (1 - fw) * (1 - fieldW) * (1 - rw) * 0.6;
      c.lerp(G.dirt, dirtW);
      // Dorfboden leicht ausgetreten
      const vd = Math.hypot(x, z + 5);
      c.lerp(G.trampled, (1 - smoothstep(30, 62, vd)) * 0.22 * (0.5 + 0.5 * n3));
      // Helligkeitsvariation
      c.multiplyScalar(0.94 + n2 * 0.07);

      color[i * 3] = c.r;
      color[i * 3 + 1] = c.g;
      color[i * 3 + 2] = c.b;

      const grassiness = (1 - roadW) * (1 - sandW) * (1 - rw) * (1 - fieldW) * (1 - sw) * (1 - dirtW * 0.8) * (1 - rimW * 0.6);
      detail[i] = clamp(grassiness * (1 - fw * 0.55), 0, 1);
      let g = smoothstep(0.3, 1.4, rdist);
      g *= smoothstep(hw + 1.6, hw + 3.2, rd);
      g *= 1 - rw;
      g *= 1 - smoothstep(0.1, 0.5, fieldB[i] * (ci >= 0 && L.fields[ci].crop === 'pasture' ? 0 : 1));
      g *= 1 - fw * 0.55;
      g *= 1 - sw;
      g *= 1 - smoothstep(14, 30, h);
      g *= 1 - dirtW;
      if (h < L.waterLevel + 0.15) g = 0;
      flora[i] = clamp((bloom * 1.6 + clearingW[i] * 0.45 + meadow[i] * 0.12) * grassiness * (1 - fw), 0, 1);
      grass[i] = clamp(g * (0.75 + 0.35 * meadow[i]), 0, 1);
    }
  }

  const sample = (arr: Float32Array, x: number, z: number) => {
    const fx = clamp((x + half) / cell, 0, res - 1.001);
    const fz = clamp((z + half) / cell, 0, res - 1.001);
    const ix = Math.floor(fx), iz = Math.floor(fz);
    const u = fx - ix, v = fz - iz;
    const i = iz * res + ix;
    const a = arr[i], b = arr[i + 1], c = arr[i + res], d = arr[i + res + 1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const sampleColor = (x: number, z: number, out: THREE.Color) => {
    const fx = clamp((x + half) / cell, 0, res - 1.001);
    const fz = clamp((z + half) / cell, 0, res - 1.001);
    const ix = Math.floor(fx), iz = Math.floor(fz);
    const u = fx - ix, v = fz - iz;
    const i = iz * res + ix;
    const w = [(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v];
    const idx = [i, i + 1, i + res, i + res + 1];
    let r = 0, g = 0, b = 0;
    for (let k = 0; k < 4; k++) {
      r += color[idx[k] * 3] * w[k];
      g += color[idx[k] * 3 + 1] * w[k];
      b += color[idx[k] * 3 + 2] * w[k];
    }
    return out.setRGB(r, g, b);
  };

  return { hf, res, cell, half, color, detail, grass, flora, forest, meadow, rock, field: fieldB, slope, roadDist, riverDist, sample, sampleColor };
}

/** Räumlicher Index über die Kollisionskörper anderer Builder (für Ausweichprüfungen beim Streuen). */
export class ColliderIndex {
  private cells = new Map<number, Collider[]>();
  constructor(colliders: Collider[], private cellSize = 8, private maxMargin = 4) {
    for (const c of colliders) {
      let ext: number;
      if (c.kind === 'circle') ext = c.r;
      else ext = Math.hypot(c.hw, c.hd);
      ext += maxMargin;
      const x0 = Math.floor((c.x - ext) / cellSize), x1 = Math.floor((c.x + ext) / cellSize);
      const z0 = Math.floor((c.z - ext) / cellSize), z1 = Math.floor((c.z + ext) / cellSize);
      for (let zz = z0; zz <= z1; zz++) {
        for (let xx = x0; xx <= x1; xx++) {
          const k = this.key(xx, zz);
          let arr = this.cells.get(k);
          if (!arr) this.cells.set(k, (arr = []));
          arr.push(c);
        }
      }
    }
  }
  private key(x: number, z: number) {
    return (x + 4096) * 8192 + (z + 4096);
  }
  /** true, wenn (x,z) innerhalb eines Colliders (+margin) liegt */
  blocked(x: number, z: number, margin: number): boolean {
    const arr = this.cells.get(this.key(Math.floor(x / this.cellSize), Math.floor(z / this.cellSize)));
    if (!arr) return false;
    const m = Math.min(margin, this.maxMargin);
    for (const c of arr) {
      const dx = x - c.x, dz = z - c.z;
      if (c.kind === 'circle') {
        const r = c.r + m;
        if (dx * dx + dz * dz < r * r) return true;
      } else {
        const cs = Math.cos(c.rot), sn = Math.sin(c.rot);
        const lx = dx * cs - dz * sn;
        const lz = dx * sn + dz * cs;
        if (Math.abs(lx) < c.hw + m && Math.abs(lz) < c.hd + m) return true;
      }
    }
    return false;
  }
}
