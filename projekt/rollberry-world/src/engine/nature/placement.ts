import * as THREE from 'three';
import { clamp, mulberry32, smoothstep } from '../../core/math';
import { SimplexNoise } from '../../core/noise';
import type { TerrainLayout } from '../../data/types';
import { pointInPolygon, type Heightfield } from '../../world/heightfield';
import type { Collider } from '../types';
import { chaikin, fieldAngle, polygonSignedDistance, resample } from './ground_decals';
import type { ColliderIndex, GroundInfo } from './ground';
import type { ScatterItem } from './scatter';

export type Species = 'oak' | 'fir' | 'birch';
export const TREE_VARIANTS = 3;

export interface TreeInfo {
  trunkRadius: number;
  height: number;
}

export interface PlacementResult {
  trees: Record<Species, ScatterItem[][]>;
  colliders: Collider[];
  bushes: ScatterItem[][];
  ferns: ScatterItem[];
  rocksBig: ScatterItem[][];
  rocksSmall: ScatterItem[];
  flowers: ScatterItem[];
  /** Blütenkerzen (Lupinen-artig), in eigenen Gruppen */
  flowerSpikes: ScatterItem[];
  mushrooms: ScatterItem[];
  reeds: ScatterItem[];
  stumps: ScatterItem[];
  wheat: ScatterItem[];
  cabbage: ScatterItem[];
  leafy: ScatterItem[];
  herbs: ScatterItem[];
}

const FLOWER_COLORS = ['#f4f1ea', '#f2d64a', '#b48ad8', '#6f8ee0', '#e0503e', '#f0a2c0', '#f6f0d8'].map((h) => new THREE.Color(h));
const SPIKE_COLORS = ['#8a6ad0', '#6a7ee0', '#e08ab8', '#f0ece0', '#c070c8', '#f0d050'].map((h) => new THREE.Color(h));
const HERB_COLORS = ['#9b7ed4', '#f2eedc', '#f0a838', '#e8d24a', '#8aa870', '#c88ad0'].map((h) => new THREE.Color(h));

export function placeNature(
  info: GroundInfo,
  cidx: ColliderIndex,
  treeInfo: Record<Species, TreeInfo[]>,
  rockFootprint: number[],
): PlacementResult {
  const hf: Heightfield = info.hf;
  const L: TerrainLayout = hf.layout;
  const hw = L.river.width / 2;
  const noise = new SimplexNoise(2024);
  const lim = hf.size / 2 - 4;
  const PE = L.playExtent;

  const res: PlacementResult = {
    trees: { oak: [[], [], []], fir: [[], [], []], birch: [[], [], []] },
    colliders: [],
    bushes: [[], []],
    ferns: [],
    rocksBig: [[], []],
    rocksSmall: [],
    flowers: [],
    flowerSpikes: [],
    mushrooms: [],
    reeds: [],
    stumps: [],
    wheat: [],
    cabbage: [],
    leafy: [],
    herbs: [],
  };

  // Belegungsgitter für Bäume/Felsen (verhindert Überlappung), Zelle 1 m
  const occN = Math.ceil(hf.size);
  const occ = new Uint8Array(occN * occN);
  const occIdx = (x: number, z: number) => {
    const ix = Math.floor(x + hf.size / 2), iz = Math.floor(z + hf.size / 2);
    if (ix < 0 || iz < 0 || ix >= occN || iz >= occN) return -1;
    return iz * occN + ix;
  };
  const isOcc = (x: number, z: number, r: number) => {
    for (let dz = -r; dz <= r; dz += 1) for (let dx = -r; dx <= r; dx += 1) {
      if (dx * dx + dz * dz > r * r) continue;
      const i = occIdx(x + dx, z + dz);
      if (i >= 0 && occ[i]) return true;
    }
    return false;
  };
  const mark = (x: number, z: number, r: number) => {
    for (let dz = -r; dz <= r; dz += 1) for (let dx = -r; dx <= r; dx += 1) {
      if (dx * dx + dz * dz > r * r) continue;
      const i = occIdx(x + dx, z + dz);
      if (i >= 0) occ[i] = 1;
    }
  };

  const inDeckZone = (x: number, z: number, m: number) => {
    for (const d of L.decks) {
      const vx = d.b[0] - d.a[0], vz = d.b[1] - d.a[1];
      const l2 = vx * vx + vz * vz;
      const t = clamp(((x - d.a[0]) * vx + (z - d.a[1]) * vz) / l2, 0, 1);
      if (Math.hypot(x - d.a[0] - vx * t, z - d.a[1] - vz * t) < d.width / 2 + m) return true;
    }
    return false;
  };

  const clearingDist = (x: number, z: number) => {
    let best = Infinity;
    for (const c of L.clearings) best = Math.min(best, Math.hypot(x - c.pos[0], z - c.pos[1]) - c.radius);
    return best;
  };

  /** Grundprüfung für große Objekte (Bäume, Felsen) */
  const freeForBig = (x: number, z: number, roadM: number, colM: number) => {
    if (Math.abs(x) > lim || Math.abs(z) > lim) return false;
    if (hf.roadDistance(x, z) < roadM) return false;
    if (hf.riverDistance(x, z) < hw + 2.2) return false;
    if (hf.inField(x, z)) return false;
    if (inDeckZone(x, z, 3)) return false;
    if (cidx.blocked(x, z, colM)) return false;
    return true;
  };

  const leafTint = (rnd: () => number, sp: Species) => {
    const v = 0.86 + rnd() * 0.26;
    const c = new THREE.Color(v * (0.93 + rnd() * 0.14), v * (0.96 + rnd() * 0.08), v * (0.82 + rnd() * 0.2));
    if (sp === 'birch' && rnd() < 0.07) c.setRGB(1.35, 1.08, 0.5); // einzelne gelbe Birken
    else if (sp === 'oak' && rnd() < 0.04) c.setRGB(1.25, 0.92, 0.55);
    return c;
  };

  const addTree = (sp: Species, x: number, z: number, scale: number, rnd: () => number, collider: boolean) => {
    const variant = Math.floor(rnd() * TREE_VARIANTS);
    const ti = treeInfo[sp][variant];
    const y = hf.heightAt(x, z);
    res.trees[sp][variant].push({
      x, y, z,
      rot: rnd() * Math.PI * 2,
      s: scale,
      sy: 0.92 + rnd() * 0.16,
      tiltX: (rnd() - 0.5) * 0.06,
      tiltZ: (rnd() - 0.5) * 0.06,
      tint: leafTint(rnd, sp),
    });
    mark(x, z, sp === 'oak' ? 2 : sp === 'fir' ? 1 : 1);
    if (collider) {
      res.colliders.push({ kind: 'circle', x, z, r: ti.trunkRadius * scale + 0.08, y0: y - 0.5, y1: y + ti.height * scale * 0.9, tag: 'tree' });
    }
  };

  // ───────────── Wälder ─────────────
  let seed = 1;
  for (const f of L.forests) {
    const rnd = mulberry32(1000 + seed++ * 7919);
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (const [x, z] of f.polygon) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
    }
    const sp = 4.3;
    for (let gz = minZ; gz <= maxZ; gz += sp) {
      for (let gx = minX; gx <= maxX; gx += sp) {
        const x = gx + (rnd() - 0.5) * sp * 0.95;
        const z = gz + (rnd() - 0.5) * sp * 0.95;
        const r1 = rnd(), r2 = rnd();
        if (!pointInPolygon(x, z, f.polygon)) continue;
        const clump = 0.6 + 0.6 * noise.noise2(x * 0.03, z * 0.03);
        const edge = polygonSignedDistance(x, z, f.polygon);
        let p = f.density * clamp(clump, 0.22, 1.05) * (0.45 + 0.55 * smoothstep(0, 9, edge));
        const cd = clearingDist(x, z);
        if (cd < 1.5) continue;
        p *= smoothstep(1.5, 7, cd) * 0.6 + 0.4;
        if (r1 > p) continue;
        if (info.sample(info.slope, x, z) < 0.68) continue;
        if (!freeForBig(x, z, 1.8, 1.6)) continue;
        if (isOcc(x, z, 1)) continue;
        const kn = clamp(0.5 + 0.55 * noise.noise2(x * 0.022 + seed * 13, z * 0.022) + (r2 - 0.5) * 0.45, 0, 0.999);
        const species = f.kinds[Math.floor(kn * f.kinds.length)];
        const sc = species === 'fir' ? 0.8 + rnd() * 0.45 : species === 'oak' ? 0.82 + rnd() * 0.4 : 0.85 + rnd() * 0.35;
        addTree(species, x, z, sc, rnd, true);
      }
    }
  }

  // ───────────── Einzelbäume auf Wiesen ─────────────
  {
    const rnd = mulberry32(4711);
    const placed: [number, number][] = [];
    let tries = 0;
    while (placed.length < L.meadowTrees && tries++ < 8000) {
      const x = (rnd() * 2 - 1) * (PE - 6);
      const z = (rnd() * 2 - 1) * (PE - 6);
      const r1 = rnd();
      if (Math.hypot(x, z + 5) < 52) continue;
      if (hf.inForest(x, z)) continue;
      if (clearingDist(x, z) < 3) continue;
      if (info.sample(info.slope, x, z) < 0.8) continue;
      if (!freeForBig(x, z, 3.2, 3.5)) continue;
      if (hf.riverDistance(x, z) < hw + 4) continue;
      // nicht direkt am Feldrand
      let nearField = false;
      for (const [ox, oz] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) if (hf.inField(x + ox, z + oz)) nearField = true;
      if (nearField) continue;
      if (placed.some(([px, pz]) => Math.hypot(px - x, pz - z) < 9)) continue;
      placed.push([x, z]);
      const species: Species = r1 < 0.62 ? 'oak' : r1 < 0.88 ? 'birch' : 'fir';
      const sc = species === 'oak' ? 1.05 + rnd() * 0.4 : 0.95 + rnd() * 0.3;
      addTree(species, x, z, sc, rnd, true);
      // Busch-Gesellschaft
      const nb = Math.floor(rnd() * 3);
      for (let k = 0; k < nb; k++) {
        const a = rnd() * Math.PI * 2, d = 2.2 + rnd() * 2.5;
        const bx = x + Math.cos(a) * d, bz = z + Math.sin(a) * d;
        if (hf.roadDistance(bx, bz) < 1 || cidx.blocked(bx, bz, 0.8)) continue;
        res.bushes[k % 2].push({ x: bx, y: hf.heightAt(bx, bz), z: bz, rot: rnd() * 6.3, s: 0.8 + rnd() * 0.6, sy: 0.8 + rnd() * 0.4, tint: bushTint(rnd) });
      }
    }
  }

  // ───────────── Bergwald (Kulisse am Rand) ─────────────
  {
    const rnd = mulberry32(5150);
    const sp = 6.5;
    const half = hf.size / 2 - 5;
    for (let gz = -half; gz <= half; gz += sp) {
      for (let gx = -half; gx <= half; gx += sp) {
        const x = gx + (rnd() - 0.5) * sp * 0.9;
        const z = gz + (rnd() - 0.5) * sp * 0.9;
        const r1 = rnd(), r2 = rnd();
        const edge = Math.max(Math.abs(x), Math.abs(z));
        if (edge < PE - 14) continue;
        if (hf.inForest(x, z)) continue;
        const h = hf.heightAt(x, z);
        const p = 0.55 * smoothstep(44, 28, h) * (0.55 + 0.45 * noise.noise2(x * 0.04, z * 0.04));
        if (r1 > p) continue;
        if (info.sample(info.slope, x, z) < 0.6) continue;
        if (!freeForBig(x, z, 2, 2)) continue;
        if (isOcc(x, z, 1)) continue;
        const species: Species = r2 < 0.74 ? 'fir' : r2 < 0.88 ? 'birch' : 'oak';
        addTree(species, x, z, 0.8 + rnd() * 0.45, rnd, edge < PE + 4);
      }
    }
  }

  // ───────────── Große Felsen ─────────────
  {
    const rnd = mulberry32(6006);
    const sp = 11;
    const half = hf.size / 2 - 5;
    for (let gz = -half; gz <= half; gz += sp) {
      for (let gx = -half; gx <= half; gx += sp) {
        const x = gx + (rnd() - 0.5) * sp;
        const z = gz + (rnd() - 0.5) * sp;
        const r1 = rnd(), r2 = rnd(), r3 = rnd();
        const edge = Math.max(Math.abs(x), Math.abs(z));
        const forest = info.sample(info.forest, x, z);
        const rock = info.sample(info.rock, x, z);
        if (edge > PE + 12) continue;
        const mountain = smoothstep(PE - 20, PE + 10, edge);
        let p = 0.008 + forest * 0.14 + rock * 0.2 + mountain * 0.06;
        if (Math.hypot(x, z + 5) < 60) p *= 0.15;
        if (r1 > p) continue;
        if (info.sample(info.slope, x, z) < 0.72) continue;
        if (clearingDist(x, z) < 1) continue;
        if (!freeForBig(x, z, 2.5, 2.5)) continue;
        if (isOcc(x, z, 2)) continue;
        const v = r2 < 0.5 ? 0 : 1;
        const s = (0.7 + r3 * 0.9) * (1 + mountain * 0.3);
        const y = hf.heightAt(x, z);
        res.rocksBig[v].push({ x, y, z, rot: rnd() * 6.3, s, sy: 0.8 + rnd() * 0.5, tiltX: (rnd() - 0.5) * 0.2, tiltZ: (rnd() - 0.5) * 0.2 });
        mark(x, z, 2);
        if (edge < PE + 4) {
          res.colliders.push({ kind: 'circle', x, z, r: rockFootprint[v] * s * 0.92, y0: y - 0.5, y1: y + s * 1.2, tag: 'rock' });
        }
      }
    }
  }

  // ───────────── Kleinzeug auf Rasterbasis ─────────────
  {
    const rnd = mulberry32(7007);
    const sp = 2.2;
    const half = Math.min(PE + 30, hf.size / 2 - 4);
    for (let gz = -half; gz <= half; gz += sp) {
      for (let gx = -half; gx <= half; gx += sp) {
        const x = gx + (rnd() - 0.5) * sp;
        const z = gz + (rnd() - 0.5) * sp;
        const rA = rnd(), rB = rnd(), rC = rnd(), rD = rnd(), rE = rnd();
        const road = info.sample(info.roadDist, x, z);
        if (road < 0.4) continue;
        const rd = info.sample(info.riverDist, x, z);
        if (rd < hw + 0.8) continue;
        const forest = info.sample(info.forest, x, z);
        const meadow = info.sample(info.meadow, x, z);
        const grass = info.sample(info.grass, x, z);
        const field = info.sample(info.field, x, z);
        const rock = info.sample(info.rock, x, z);
        if (field > 0.3) continue;
        const nearVillage = Math.hypot(x, z + 5) < 48;
        const cd = clearingDist(x, z);
        // Farne
        if (forest > 0.45 && road > 1.2) {
          const clump = smoothstep(-0.2, 0.5, noise.noise2(x * 0.09 + 3, z * 0.09));
          if (rA < 0.62 * clump * forest && !cidx.blocked(x, z, 0.5)) {
            res.ferns.push({ x, y: hf.heightAt(x, z), z, rot: rB * 6.3, s: 0.75 + rC * 0.6, sy: 0.85 + rD * 0.3, tint: new THREE.Color().setScalar(0.85 + rE * 0.3) });
            continue;
          }
        }
        // Büsche
        {
          const forestEdge = forest * (1 - forest) * 4; // Maximum am Waldrand
          let p = forest * 0.035 + forestEdge * 0.09 + (rd < hw + 7 ? 0.05 : 0) + (nearVillage ? 0.004 : 0.008);
          if (cd < -3) p = 0;
          if (rB < p && road > 1.0 && !cidx.blocked(x, z, 0.9) && !isOcc(x, z, 1)) {
            res.bushes[rC < 0.5 ? 0 : 1].push({ x, y: hf.heightAt(x, z), z, rot: rD * 6.3, s: 0.7 + rE * 0.75, sy: 0.75 + rA * 0.45, tint: bushTint(rnd) });
            continue;
          }
        }
        // kleine Steine
        {
          const sand = rd < hw + 3 ? 1 : 0;
          const p = 0.012 + forest * 0.035 + rock * 0.2 + sand * 0.12 + (road < 2 ? 0.03 : 0);
          if (rC < p && !cidx.blocked(x, z, 0.3)) {
            res.rocksSmall.push({ x, y: hf.heightAt(x, z), z, rot: rD * 6.3, s: 0.14 + rE * rE * 0.4, sy: 0.7 + rA * 0.6, tiltX: (rB - 0.5) * 0.4 });
            continue;
          }
        }
        // Baumstümpfe
        if (forest > 0.6 && rD < 0.006 && !cidx.blocked(x, z, 1) && !isOcc(x, z, 1)) {
          res.stumps.push({ x, y: hf.heightAt(x, z), z, rot: rE * 6.3, s: 0.8 + rA * 0.5 });
          continue;
        }
        // Blumen in Gruppen (LOOK N2): je Treffer ein Horst aus 3–6 Pflanzen gleicher Art und Farbe, dicht in der Mitte;
        // Art (Sternblüte/Blütenkerze) und Farbe wechseln fleckenweise
        if (grass > 0.2 && road > 0.9) {
          const patch = smoothstep(0.05, 0.6, noise.noise2(x * 0.06 - 40, z * 0.06 + 11));
          const p = (0.025 + 0.27 * meadow * patch + (cd < 0 ? 0.12 : 0)) * (nearVillage ? 0.45 : 1) * (1 - forest * 0.7);
          if (rE < p && !cidx.blocked(x, z, 0.3)) {
            const spike = noise.noise2(x * 0.05 + 91, z * 0.05 - 17) > 0.3;
            const pal = spike ? SPIKE_COLORS : FLOWER_COLORS;
            const ci = Math.floor(clamp((noise.noise2(x * 0.045 + 7, z * 0.045 - 3) * 0.5 + 0.5) * pal.length + (rA - 0.5) * 1.2, 0, pal.length - 0.001));
            const c = pal[ci].clone().multiplyScalar(0.9 + rB * 0.15);
            const k = 3 + Math.floor(rC * 5);
            for (let i = 0; i < k; i++) {
              const a = rnd() * Math.PI * 2;
              const d = Math.sqrt(rnd()) * (0.5 + k * 0.17);
              const fx = x + Math.cos(a) * d, fz = z + Math.sin(a) * d;
              if (info.sample(info.roadDist, fx, fz) < 0.7) continue;
              (spike ? res.flowerSpikes : res.flowers).push({ x: fx, y: hf.heightAt(fx, fz), z: fz, rot: rnd() * 6.3, s: (0.85 + rnd() * 0.45) * (1 - d * 0.12), sy: 0.8 + rnd() * 0.5, tint: c });
            }
          }
        }
      }
    }
  }

  // ───────────── Pilze ─────────────
  {
    const rnd = mulberry32(8118);
    const capTint = () => {
      const r = rnd();
      if (r < 0.45) return new THREE.Color('#d8382a').multiplyScalar(0.9 + rnd() * 0.2);
      if (r < 0.8) return new THREE.Color('#8a5a34').multiplyScalar(0.85 + rnd() * 0.3);
      return new THREE.Color('#c89a5a');
    };
    for (const sp of ['oak', 'birch', 'fir'] as Species[]) {
      for (const list of res.trees[sp]) {
        for (const t of list) {
          if (rnd() > 0.1 || info.sample(info.forest, t.x, t.z) < 0.4) continue;
          const a = rnd() * Math.PI * 2, d = 0.7 + rnd() * 1.2;
          const x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d;
          if (info.sample(info.roadDist, x, z) < 0.5) continue;
          res.mushrooms.push({ x, y: hf.heightAt(x, z), z, rot: rnd() * 6.3, s: 0.9 + rnd() * 0.7, tint: capTint() });
        }
      }
    }
    // Hexenring auf der ersten Lichtung
    const c = L.clearings[0];
    if (c) {
      const n = 26;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + rnd() * 0.1;
        const r = 5.4 + (rnd() - 0.5) * 0.5;
        const x = c.pos[0] + Math.cos(a) * r, z = c.pos[1] + Math.sin(a) * r;
        if (cidx.blocked(x, z, 0.2) || hf.roadDistance(x, z) < 0.3) continue;
        res.mushrooms.push({ x, y: hf.heightAt(x, z), z, rot: rnd() * 6.3, s: 0.9 + rnd() * 0.4, tint: new THREE.Color('#e8d8c0').multiplyScalar(0.9 + rnd() * 0.15) });
      }
    }
  }

  // ───────────── Schilf am Ufer ─────────────
  {
    const rnd = mulberry32(9119);
    const samples = resample(chaikin(L.river.points, 2), 1.1);
    for (const s of samples) {
      for (const side of [-1, 1]) {
        const off = hw + (rnd() * 2.1 - 1.0);
        const x = s.x - s.tz * off * side, z = s.z + s.tx * off * side;
        const r1 = rnd();
        if (Math.abs(x) > lim || Math.abs(z) > lim) continue;
        const clump = smoothstep(-0.3, 0.4, noise.noise2(x * 0.08, z * 0.08 + 9));
        if (r1 > 0.72 * clump) continue;
        if (hf.waterDepthAt(x, z) > 0.55) continue;
        if (inDeckZone(x, z, 4) || cidx.blocked(x, z, 1.2)) continue;
        if (info.sample(info.roadDist, x, z) < 1.2) continue;
        res.reeds.push({ x, y: hf.heightAt(x, z), z, rot: rnd() * 6.3, s: 0.75 + rnd() * 0.45, sy: 0.8 + rnd() * 0.4, tint: new THREE.Color().setScalar(0.9 + rnd() * 0.2) });
      }
    }
  }

  // ───────────── Felder ─────────────
  {
    const rnd = mulberry32(10_001);
    for (const f of L.fields) {
      if (f.crop === 'pasture' || f.crop === 'soil') continue;
      const ang = fieldAngle(f.polygon);
      const ca = Math.cos(ang), sa = Math.sin(ang);
      let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
      for (const [x, z] of f.polygon) {
        const u = x * ca + z * sa, v = -x * sa + z * ca;
        uMin = Math.min(uMin, u); uMax = Math.max(uMax, u);
        vMin = Math.min(vMin, v); vMax = Math.max(vMax, v);
      }
      const rowSp = f.crop === 'wheat' ? 0.5 : f.crop === 'herbs' ? 0.55 : 0.75;
      const colSp = f.crop === 'wheat' ? 0.42 : f.crop === 'herbs' ? 0.5 : 0.62;
      const margin = f.crop === 'wheat' ? 0.35 : 0.4;
      // Reihen liegen in den Furchen (Furchenabstand 0.5 m, Kachel 2 m)
      const v0 = Math.ceil(vMin / rowSp) * rowSp + rowSp * 0.5;
      let row = 0;
      for (let v = v0; v <= vMax; v += rowSp, row++) {
        for (let u = uMin + rnd() * colSp; u <= uMax; u += colSp) {
          const jit = f.crop === 'wheat' ? 0.12 : 0.06;
          const uu = u + (rnd() - 0.5) * jit, vv = v + (rnd() - 0.5) * jit;
          const x = uu * ca - vv * sa, z = uu * sa + vv * ca;
          const sd = polygonSignedDistance(x, z, f.polygon);
          if (sd < margin) continue;
          if (cidx.blocked(x, z, 0.35)) continue;
          if (hf.roadDistance(x, z) < 0.3) continue;
          const y = hf.heightAt(x, z);
          const edgeS = smoothstep(margin, margin + 1.2, sd);
          if (f.crop === 'wheat') {
            const g = 0.9 + rnd() * 0.18;
            res.wheat.push({ x, y, z, rot: ang + (rnd() - 0.5) * 0.9, s: 0.95 + rnd() * 0.2, sy: (0.85 + rnd() * 0.3) * (0.82 + 0.18 * edgeS), tint: new THREE.Color(g, g * (0.94 + rnd() * 0.08), g * (0.8 + rnd() * 0.2)) });
          } else if (f.crop === 'cabbage' || (f.crop === 'vegetables' && row % 3 !== 1)) {
            const small = f.crop === 'vegetables' ? (row % 3 === 2 ? 0.7 : 0.85) : 1;
            const tint = row % 3 === 2 && f.crop === 'vegetables' ? new THREE.Color(0.95, 1.12, 0.7) : new THREE.Color(0.92 + rnd() * 0.12, 0.95 + rnd() * 0.1, 0.9 + rnd() * 0.2);
            res.cabbage.push({ x, y, z, rot: rnd() * 6.3, s: (0.85 + rnd() * 0.35) * small, sy: 0.9 + rnd() * 0.2, tint });
          } else if (f.crop === 'vegetables') {
            res.leafy.push({ x, y, z, rot: rnd() * 6.3, s: 0.8 + rnd() * 0.4, sy: 0.8 + rnd() * 0.4, tint: new THREE.Color().setScalar(0.9 + rnd() * 0.2) });
          } else if (f.crop === 'herbs') {
            const bed = Math.floor((v - v0) / (rowSp * 2));
            const c = HERB_COLORS[(bed * 7 + Math.floor(rnd() * 1.3)) % HERB_COLORS.length].clone();
            res.herbs.push({ x, y, z, rot: rnd() * 6.3, s: 0.85 + rnd() * 0.4, sy: 0.85 + rnd() * 0.35, tint: c });
          }
        }
      }
    }
  }

  return res;
}

function bushTint(rnd: () => number): THREE.Color {
  const v = 0.82 + rnd() * 0.3;
  const c = new THREE.Color(v * (0.9 + rnd() * 0.18), v * (0.94 + rnd() * 0.1), v * (0.78 + rnd() * 0.25));
  if (rnd() < 0.08) c.setRGB(1.1, 0.75, 0.55); // Blutbuche/Herbstlaub
  return c;
}
