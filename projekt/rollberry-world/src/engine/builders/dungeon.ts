import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { InteriorDef, InteriorFurniture, RegionDef, Vec2 } from '../../data/types';
import { clamp, smoothstep } from '../../core/math';
import { sharedNoise } from '../../core/noise';
import {
  DUNGEON_CHASM,
  cellsOf,
  dungeonColliders,
  dungeonContours,
  dungeonSight,
  dungeonSupports,
  inwardNormal,
  parseDungeon,
  wallDistanceAt,
  type DungeonGrid,
} from '../../world/dungeon';
import type { BuiltArea } from '../types';
import { addFire, addFlame, flushFx, useEmbers } from './b2_fx';
import { GEO, Kit, boxCol, circleCol, lp, rngFor, rockGeo, shade, WOOD } from './b2_kit';
import { cached, Mesh, mixc, mul, rgb, tubeGeo, turnedGeo } from './goods';
import { blockGeo, chiselled, facetAt, slabGeo } from './rock_parts';
import { mineBackdropTexture } from './b2_tex';
import { bootGeo, chainGeo, chaliceGeo, coinHeapGeo, crownGeo, crudeStakeGeo, dwarfGuardian, featherGeo, gemGeo, hideGeo, ironGate, lashingGeo, minePost, puddleGeo, ragGeo, runeStrokes, skeletonAt, skullAt, vesselVein, type WallPoint } from './dungeon_parts';
import { armsAt, bucketAt, coalBed, ingotGeo, roundShield } from './furniture_parts';
import { shardGeo } from './furniture_extras';
import { lanternAt, plankBox, sackAt } from './outdoor_build';
import { poleGeo } from './outdoor_parts';
import { bonesScatter, goblinBanner, mineCart, partEnv, railTrack, rubbleCluster, skullTotem, sleepingFur, wallTorch, webCocoon, webTriangle, type PartEnv } from './dnd_parts';
import { buildFurniture, furnitureOrder, type FurnEnv } from './furniture';
import type { MaterialLibrary } from './materials';
import { createBuildContext, finalizeBuildContext, GeometrySink, type BuildContext } from './sink';
import { buildWorldObjects } from './worldObjects';

/**
 * Dungeon-Builder: baut einen Innenraum mit `InteriorDef.dungeon` (ASCII-Karte) – Boden mit Variation,
 * Felswände entlang der Kontur (unregelmäßig, mit Schuttfuß und Deckenwölbung), gewölbte Decke,
 * Abgründe, Türstöcke, Gleise, Lichtanker (Fackeln, Kohlebecken, Leuchtpilze), Spinnweben, Geröll,
 * Goblin-Unrat, Pfützen, Werksteinboden, Eingangstor (`doors.exit`) und Tageslicht am Ausgang.
 * Dekor aus `InteriorDef.furniture` (eigene Typen hier, übrige über furniture.ts), Weltobjekte über
 * `buildWorldObjects`. Kollider kommen aus `dungeonColliders` (rein, mit Navigation/Tests geteilt).
 */

interface Env extends PartEnv {
  ctx: BuildContext;
  grid: DungeonGrid;
  def: InteriorDef;
  H: number;
  ceilAt(x: number, z: number): number;
  floorAt(x: number, z: number): number;
  wd(x: number, z: number): number;
  /** Fackelpositionen (für Rußflecken an den Wänden) */
  torches: THREE.Vector3[];
  /** Geometrien mit eigenen Vertex-Farben je Material (werden am Ende zusammengeführt) */
  raw: Map<THREE.Material, THREE.BufferGeometry[]>;
  /** Zwergenarbeit: Zelle mit Werksteinboden (auch Felsränder und einzelne Pilzzellen darin) */
  worked(c: number, r: number): boolean;
  /** Aussparungen im Boden (Fallgruben): Mitte und halbe Kantenlänge */
  holes: { x: number; z: number; r: number }[];
}

const ROCK = '#aca394';
const DIRT = '#94806a';

export function buildDungeonArea(region: RegionDef, areaId: string, mats: MaterialLibrary, cell = 16): BuiltArea {
  const def = region.areas.find((a) => a.id === areaId)?.interior;
  if (!def?.dungeon) throw new Error(`Bereich ${areaId} ist kein Dungeon`);
  const grid = parseDungeon(def.dungeon);
  const ctx = createBuildContext(mats);
  ctx.groundAt = () => 0;
  const H = def.dungeon.ceiling;
  const wd = (x: number, z: number) => wallDistanceAt(grid, x, z);
  const e: Env = {
    ...partEnv(mats),
    ctx,
    grid,
    def,
    H,
    wd,
    ceilAt: (x, z) => {
      const d = wd(x, z);
      return H + clamp(d - 0.9, 0, 3.2) * 0.38 + sharedNoise.noise2(x * 0.35 + 7, z * 0.35) * 0.22 * smoothstep(0.4, 1.6, d);
    },
    floorAt: (x, z) => sharedNoise.noise2(x * 0.9, z * 0.9) * 0.022 + sharedNoise.noise2(x * 2.7, z * 2.7) * 0.01 - 0.012 + 0.14 * (1 - smoothstep(0, 0.75, wd(x, z))),
    torches: [],
    raw: new Map(),
    worked: workedCells(grid),
    holes: (region.traps ?? []).filter((t) => t.area === areaId && t.kind === 'pit').map((t) => ({ x: t.pos[0], z: t.pos[1], r: t.radius })),
  };

  // Kollider (rein, identisch mit der Navigation)
  ctx.colliders.push(...dungeonColliders(def));

  collectTorches(e);
  buildFloor(e);
  buildCeiling(e);
  buildWalls(e);
  buildChasm(e);
  buildExit(e);
  buildSupports(e);
  buildRails(e);
  buildCellFeatures(e);
  buildDecor(e, region, areaId);

  for (const l of def.lights) {
    ctx.lights.push({ pos: new THREE.Vector3(...l.pos), color: new THREE.Color(l.color).getHex(), intensity: l.intensity, distance: l.distance, kind: 'fire', flicker: !!l.flicker });
  }

  buildWorldObjects(region, areaId, ctx);
  flushFx(ctx);
  flushRaw(e);

  // feinere Zellen als draußen: Hinter jeder Biegung liegt Unsichtbares, das gar nicht erst gezeichnet wird
  const built = finalizeBuildContext(ctx, cell <= 16 ? 8 : cell);
  built.root.name = `dungeon:${def.id}`;
  if (built.lod) built.lod.sight = lineOfSight(grid);
  return built;
}

// ───────────────────────────── Hilfen ─────────────────────────────

/** Sichtlinien für die Detailsteuerung: Eine Zelle zählt, wenn ihre Hülle eine einsehbare Rasterzelle berührt */
function lineOfSight(grid: DungeonGrid): (x: number, z: number, boxes: Float32Array, seen: Uint8Array) => void {
  const tiles = new Uint8Array(grid.cols * grid.rows), cell = grid.layout.cell;
  return (x, z, b, seen) => {
    if (!dungeonSight(grid, x, z, tiles)) return void seen.fill(1);
    for (let i = 0; i < seen.length; i++) {
      const o = i * 6, idx = (v: number, half: number, n: number): number => Math.min(n - 1, Math.max(0, Math.floor((v + half) / cell)));
      const c0 = idx(b[o], grid.width / 2, grid.cols), c1 = idx(b[o + 3], grid.width / 2, grid.cols), r0 = idx(b[o + 2], grid.depth / 2, grid.rows), r1 = idx(b[o + 5], grid.depth / 2, grid.rows);
      let hit = 0;
      for (let r = r0; r <= r1 && !hit; r++) for (let c = c0; c <= c1; c++) if (tiles[r * grid.cols + c]) { hit = 1; break; }
      seen[i] = hit;
    }
  };
}

/** Chaikin-Glättung einer geschlossenen Schleife */
function chaikinLoop(pts: Vec2[], iter: number): Vec2[] {
  let p = pts;
  for (let k = 0; k < iter; k++) {
    const out: Vec2[] = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i];
      const b = p[(i + 1) % p.length];
      out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    p = out;
  }
  return p;
}

/** Gleichmäßig neu abtasten (geschlossene Schleife) */
function resampleLoop(pts: Vec2[], step: number): Vec2[] {
  const n = pts.length;
  let total = 0;
  for (let i = 0; i < n; i++) total += Math.hypot(pts[(i + 1) % n][0] - pts[i][0], pts[(i + 1) % n][1] - pts[i][1]);
  const count = Math.max(3, Math.round(total / step));
  const ds = total / count;
  const out: Vec2[] = [];
  let seg = 0;
  let segStart = 0;
  let segLen = Math.hypot(pts[1 % n][0] - pts[0][0], pts[1 % n][1] - pts[0][1]);
  for (let k = 0; k < count; k++) {
    const s = k * ds;
    while (s > segStart + segLen && seg < n - 1) {
      segStart += segLen;
      seg++;
      segLen = Math.hypot(pts[(seg + 1) % n][0] - pts[seg][0], pts[(seg + 1) % n][1] - pts[seg][1]);
    }
    const t = segLen > 0 ? (s - segStart) / segLen : 0;
    const a = pts[seg];
    const b = pts[(seg + 1) % n];
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return out;
}

function geometryFrom(pos: number[], col: number[], uv: number[], idx: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** gleichbleibender Zufallswert −0,5 … 0,5 je Gitterpunkt */
const jit = (i: number, j: number, s: number): number => { const v = Math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v) - 0.5; };

/**
 * Geometrie mit eigenen Vertex-Farben/UVs vormerken. (Die GeometrySink setzt je Teil eine Einheitsfarbe –
 * Boden, Decke und Wände brauchen aber Farbverläufe; sie werden am Ende je Material zu einem Mesh vereint.)
 */
function addRaw(e: Env, g: THREE.BufferGeometry, mat: THREE.Material): void {
  let list = e.raw.get(mat);
  if (!list) e.raw.set(mat, (list = []));
  list.push(g.index ? g.toNonIndexed() : g);
}

/**
 * Stollenhülle (Boden, Decke, Wände) in die statischen Chargen geben (PERF2): je Material in Stücke nach Zelle
 * (Dreiecksmitte, Raster SHELL_CELL m) zerlegt → Sichtkegel-Test je Zelle, indiziert, ein Drawcall je Material.
 */
const SHELL_CELL = 16;

function flushRaw(e: Env): void {
  for (const [mat, list] of e.raw) {
    const merged = list.length === 1 ? list[0] : mergeGeometries(list, false);
    if (!merged) continue;
    for (const chunk of splitByCell(merged, SHELL_CELL)) {
      e.ctx.sink.add(chunk, mat, undefined, { uv: 'keep', keepColors: true, castShadow: false, receiveShadow: true, detail: 'core', exactDetail: true });
      chunk.dispose();
    }
    merged.dispose();
  }
  e.raw.clear();
}

/** Nicht-indizierte Geometrie (position/normal/uv/color) nach Zelle der Dreiecksmitte in Stücke teilen */
function splitByCell(g: THREE.BufferGeometry, cell: number): THREE.BufferGeometry[] {
  const names = ['position', 'normal', 'uv', 'color'].filter((n) => g.getAttribute(n));
  const pos = g.getAttribute('position');
  const tris = Math.floor(pos.count / 3);
  const byCell = new Map<string, number[]>();
  for (let t = 0; t < tris; t++) {
    const cx = (pos.getX(t * 3) + pos.getX(t * 3 + 1) + pos.getX(t * 3 + 2)) / 3;
    const cz = (pos.getZ(t * 3) + pos.getZ(t * 3 + 1) + pos.getZ(t * 3 + 2)) / 3;
    const key = `${Math.floor(cx / cell)},${Math.floor(cz / cell)}`;
    let arr = byCell.get(key);
    if (!arr) byCell.set(key, (arr = []));
    arr.push(t);
  }
  const out: THREE.BufferGeometry[] = [];
  for (const list of byCell.values()) {
    const part = new THREE.BufferGeometry();
    for (const n of names) {
      const a = g.getAttribute(n);
      const size = a.itemSize;
      const arr = new Float32Array(list.length * 3 * size);
      let o = 0;
      for (const t of list) {
        for (let k = 0; k < 3; k++) {
          const v = t * 3 + k;
          for (let j = 0; j < size; j++) arr[o++] = a.getComponent(v, j);
        }
      }
      part.setAttribute(n, new THREE.BufferAttribute(arr, size));
    }
    out.push(part);
  }
  return out;
}

const colorOf = (hex: string) => new THREE.Color(hex);

// ───────────────────────────── Boden & Decke ─────────────────────────────

function cellIncluded(grid: DungeonGrid, c: number, r: number, withChasm: boolean): boolean {
  const k = grid.kind(c, r);
  if (k === 'floor' || k === 'exit') return true;
  if (k === 'chasm') return withChasm;
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const kk = grid.kind(c + dc, r + dr);
      if (kk === 'floor' || kk === 'exit') {
        if (!withChasm) {
          // Felszellen am Abgrund bekommen keinen Boden (sonst ragt er über die Kante)
          for (let er = -1; er <= 1; er++) for (let ec = -1; ec <= 1; ec++) if (grid.kind(c + ec, r + er) === 'chasm') return false;
        }
        return true;
      }
      if (withChasm && kk === 'chasm') return true;
    }
  }
  return false;
}

/** Zellen mit Zwergenarbeit: `s`/`W`, dazu Zellen, deren Nachbarn überwiegend Werkstein sind (Pilze, Felsrand) */
function workedCells(grid: DungeonGrid): (c: number, r: number) => boolean {
  const own = (c: number, r: number): boolean => 'sW'.includes(grid.at(c, r));
  const memo = new Map<number, boolean>();
  return (c, r) => {
    const key = r * 4096 + c;
    let w = memo.get(key);
    if (w === undefined) {
      let a = 0, b = 0;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        if (own(c + dc, r + dr)) a++;
        else if (grid.kind(c + dc, r + dr) === 'floor') b++;
      }
      w = own(c, r) || (a > 0 && a >= b);
      memo.set(key, w);
    }
    return w;
  };
}

/** Steinfarbe an einem Punkt: Bruchfeld plus Flecken; `k` dunkelt die Kerben ab */
function rockTone(c: THREE.Color, f: { edge: number; id: number }, k: number): void {
  c.multiplyScalar((1 - k + k * smoothstep(0, 0.55, f.edge)) * (0.84 + 0.26 * f.id));
}

function buildFloor(e: Env): void {
  const { grid } = e;
  const Q = 6;
  const dirt = { pos: [] as number[], col: [] as number[], uv: [] as number[], idx: [] as number[] };
  const bed = { pos: [] as number[], col: [] as number[], uv: [] as number[], idx: [] as number[] };
  const base = colorOf(DIRT);
  const gravel = colorOf('#8a8478');
  const damp = colorOf('#5a4a3a');
  const c = new THREE.Color();
  for (let r = 0; r < grid.rows; r++) {
    for (let cc = 0; cc < grid.cols; cc++) {
      if (!cellIncluded(grid, cc, r, false)) continue;
      const ch = grid.at(cc, r);
      const worked = e.worked(cc, r);
      const buf = worked ? bed : dirt;
      const q = worked ? 1 : Q;
      const [x0, z0] = grid.center(cc, r);
      const start = buf.pos.length / 3;
      for (let j = 0; j <= q; j++) {
        for (let i = 0; i <= q; i++) {
          const x = x0 - grid.cell / 2 + (grid.cell * i) / q;
          const z = z0 - grid.cell / 2 + (grid.cell * j) / q;
          buf.pos.push(x, worked ? -0.035 : e.floorAt(x, z), z);
          buf.uv.push(x / 1.7, z / 1.7);
          if (worked) c.set('#3a352e');
          else {
            const n = sharedNoise.noise2(x * 0.45 + 3, z * 0.45) * 0.5 + sharedNoise.noise2(x * 1.7, z * 1.7 - 5) * 0.25;
            c.copy(base).multiplyScalar(0.86 + n * 0.34);
            if (ch === '=' || ch === 'H' || ch === 'E' || ch === 'r') c.lerp(gravel, 0.4);
            if (ch === 'g') c.multiplyScalar(0.8);
            if (ch === '~') c.lerp(damp, 0.55);
            c.multiplyScalar(0.62 + 0.38 * smoothstep(0, 1.1, e.wd(x, z)));
          }
          buf.col.push(c.r, c.g, c.b);
        }
      }
      for (let j = 0; j < q; j++) {
        for (let i = 0; i < q; i++) {
          // Fallgruben: Boden aussparen (die Grube und ihre Abdeckung baut dndObjects.ts)
          const qx = x0 - grid.cell / 2 + (grid.cell * (i + 0.5)) / q;
          const qz = z0 - grid.cell / 2 + (grid.cell * (j + 0.5)) / q;
          if (e.holes.some((h) => Math.abs(qx - h.x) < h.r && Math.abs(qz - h.z) < h.r)) continue;
          const a = start + j * (q + 1) + i;
          buf.idx.push(a, a + q + 1, a + 1, a + 1, a + q + 1, a + q + 2);
        }
      }
    }
  }
  addRaw(e, geometryFrom(dirt.pos, dirt.col, dirt.uv, dirt.idx), e.b2.earthVC);
  if (bed.idx.length) addRaw(e, geometryFrom(bed.pos, bed.col, bed.uv, bed.idx), e.b2.earthVC);
  dwarfPaving(e);
  footStones(e);
}

/** Werksteinboden der Zwerge: einzeln verlegte Platten im Wechselverband, dazwischen dunkle Fugen */
function dwarfPaving(e: Env): void {
  const { grid } = e, half = grid.cell / 2;
  const tones = ['#a9a191', '#b4ac9b', '#9d9688', '#a8a69c'];
  for (let r = 0; r < grid.rows; r++) for (let cc = 0; cc < grid.cols; cc++) {
    if (!cellIncluded(grid, cc, r, false) || !e.worked(cc, r)) continue;
    const [x, z] = grid.center(cc, r), rnd = rngFor(`flag|${cc}|${r}`);
    const k = new Kit(e.ctx.sink, undefined, 'core', { x, z });
    // Verband aus einer großen, zwei mittleren und zwei kleinen Platten, je Zelle gedreht
    const plan: [number, number, number, number][] = [[-0.33, -0.33, 1.34, 1.34], [0.67, -0.5, 0.66, 1.0], [0.67, 0.34, 0.66, 0.68], [-0.33, 0.67, 1.34, 0.66], [0.67, 0.84, 0.66, 0.32]];
    const turn = (cc + r * 2) % 4;
    for (const [i, [px, pz, w, d]] of plan.entries()) {
      const g = 0.022, [lx, lz] = [[px, pz], [-pz, px], [-px, -pz], [pz, -px]][turn];
      const s = slabGeo(w - g, d - g, 0.06, i * 4 + Math.floor(rnd() * 4), tones[Math.floor(rnd() * 4)], i === 0 && rnd() < 0.2);
      k.geo(s, e.b2.rockVC, x + lx * half, 0.006 + rnd() * 0.008, z + lz * half, 1, 1, 1, { ry: -turn * Math.PI / 2, keepColors: true, uvScale: 1.3, cast: false });
    }
  }
}

/** Abgeplatzte Brocken und Steinchen am Wandfuß und verstreut auf dem Boden (Detailstufe) */
function footStones(e: Env): void {
  const { grid } = e;
  for (let r = 0; r < grid.rows; r++) for (let cc = 0; cc < grid.cols; cc++) {
    if (grid.kind(cc, r) !== 'floor' || e.worked(cc, r)) continue;
    const [x, z] = grid.center(cc, r), rnd = rngFor(`foot|${cc}|${r}`), k = new Kit(e.ctx.sink, undefined, 'detail', { x, z });
    const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dc, dr]) => grid.kind(cc + dc, r + dr) === 'rock');
    for (const [dc, dr] of near) for (let i = 0; i < 3; i++) {
      const t = (rnd() - 0.5) * 1.8, o = 0.8 + rnd() * 0.16, s = 0.05 + rnd() * rnd() * 0.17, px = x + dc * o + dr * t, pz = z + dr * o + dc * t;
      if (e.holes.some((h) => Math.abs(px - h.x) < h.r + 0.2 && Math.abs(pz - h.z) < h.r + 0.2)) continue;
      k.geo(rockGeo(950 + Math.floor(rnd() * 11), 0, 0.42), e.b2.rockVC, px, e.floorAt(px, pz) + s * 0.25, pz, s * 1.3, s * 0.8, s, { color: shade(ROCK, 0.62 + rnd() * 0.32), ry: rnd() * 6, cast: false });
    }
    for (let i = 0; i < 2; i++) { const px = x + (rnd() - 0.5) * 1.7, pz = z + (rnd() - 0.5) * 1.7, s = 0.02 + rnd() * 0.03; k.geo(rockGeo(950 + i, 0, 0.42), e.b2.rockVC, px, e.floorAt(px, pz) + s * 0.3, pz, s * 1.4, s * 0.8, s, { color: shade(ROCK, 0.6 + rnd() * 0.3), ry: rnd() * 6, cast: false }); }
  }
}

function buildCeiling(e: Env): void {
  const { grid } = e;
  const Q = 5;
  const pos: number[] = [];
  const col: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const base = colorOf('#8a8170');
  const c = new THREE.Color();
  for (let r = 0; r < grid.rows; r++) {
    for (let cc = 0; cc < grid.cols; cc++) {
      if (!cellIncluded(grid, cc, r, true)) continue;
      const [x0, z0] = grid.center(cc, r);
      const start = pos.length / 3;
      for (let j = 0; j <= Q; j++) {
        for (let i = 0; i <= Q; i++) {
          const gi = cc * Q + i, gj = r * Q + j;
          const x = x0 - grid.cell / 2 + (grid.cell * (i + 0.62 * jit(gi, gj, 1))) / Q;
          const z = z0 - grid.cell / 2 + (grid.cell * (j + 0.62 * jit(gi, gj, 2))) / Q;
          const y = e.ceilAt(x, z), f = facetAt(x, y, z, 1.15, 5);
          // Brocken wölben sich nach oben in den Fels: die Durchgangshöhe bleibt
          pos.push(x, y + 0.02 + (0.42 - f.h) * 0.42, z);
          uv.push(x / 2.4, z / 2.4);
          c.copy(base).multiplyScalar(0.8 + 0.3 * (sharedNoise.noise2(x * 0.6 - 9, z * 0.6) * 0.5 + 0.5));
          rockTone(c, f, 0.22);
          col.push(c.r, c.g, c.b);
        }
      }
      for (let j = 0; j < Q; j++) {
        for (let i = 0; i < Q; i++) {
          const a = start + j * (Q + 1) + i;
          // Normale nach unten
          idx.push(a, a + 1, a + Q + 1, a + 1, a + Q + 2, a + Q + 1);
        }
      }
    }
  }
  addRaw(e, chiselled(geometryFrom(pos, col, uv, idx), 0.7), e.b2.rockVC);
}

// ───────────────────────────── Wände ─────────────────────────────

interface StripOpts {
  y0: number;
  top(x: number, z: number): number;
  amp: number;
  /** Abwärts gerichtete Schlucht (keine Deckenwölbung, kein Schuttfuß) */
  shaft?: boolean;
  seed: number;
}

/** Wandstreifen entlang geschlossener Konturschleifen (Innennormale zeigt in den offenen Raum) */
function wallStrips(e: Env, loops: Vec2[][], o: StripOpts): void {
  const rock = { pos: [] as number[], col: [] as number[], uv: [] as number[], idx: [] as number[] };
  const J = o.shaft ? 12 : 15;
  const cRock = colorOf(ROCK);
  const cOchre = colorOf('#9a7448');
  const cMortar = colorOf('#4a443a');
  const c = new THREE.Color();
  for (const raw of loops) {
    const loop = resampleLoop(chaikinLoop(raw, 1), 0.3);
    const n = loop.length;
    const normals: Vec2[] = [];
    const masonry: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = loop[(i + n - 1) % n];
      const b = loop[(i + 1) % n];
      normals.push(inwardNormal(a, b));
    }
    for (let i = 0; i < n; i++) {
      const p = loop[i];
      const nn = normals[i];
      masonry.push(!o.shaft && e.worked(...e.grid.cellOf(p[0] + nn[0] * 0.7, p[1] + nn[1] * 0.7)) ? 1 : 0);
    }
    // Mauerwerk-Gewicht weich verteilen
    const mw = masonry.map((_, i) => (masonry[(i + n - 1) % n] + 2 * masonry[i] + masonry[(i + 1) % n]) / 4);
    const start = rock.pos.length / 3;
    let s = 0;
    for (let i = 0; i <= n; i++) {
      const ii = i % n;
      if (i > 0) s += Math.hypot(loop[ii][0] - loop[i - 1][0], loop[ii][1] - loop[i - 1][1]);
      const [lx, lz] = loop[ii];
      const [nx, nz] = normals[ii];
      const top = o.top(lx, lz);
      const m = mw[ii];
      const amp = o.amp * (1 - m) + 0.015 * m;
      for (let j = 0; j <= J; j++) {
        // Gitterpunkte verrücken, damit die Bruchflächen kein Raster bilden
        const jt = j > 0 && j < J ? 0.7 * (1 - m) : 0, slide = 0.3 * jt * jit(ii, j, 3 + o.seed), px = lx - nz * slide, pz = lz + nx * slide;
        const y = o.y0 + ((top - o.y0) * (j + jt * jit(ii, j, 4 + o.seed))) / J;
        const n1 = sharedNoise.noise2(s * 0.4 + o.seed, y * 0.35);
        // gebrochener Fels: große Brocken mit Kerben, dazu eine flache Bankung
        const f = facetAt(px, y, pz, 0.95, 11);
        const beds = 0.018 * Math.sin(y * 9 + sharedNoise.noise2(s * 0.3, 2) * 4);
        let d = 0.1 * (1 - m) + amp * 0.5 * n1 + (amp * 2.1 * (0.3 - f.h) + beds) * (1 - m);
        // hinter Fackeln bleibt die Wand eben, sonst schwebt der Halter
        for (const t of o.shaft ? [] : e.torches) { const h = Math.hypot(t.x - px, t.z - pz); if (h < 0.8 && y > 0.9 && y < 2.4) d += (0.04 - d) * (1 - smoothstep(0.3, 0.8, h)); }
        if (!o.shaft) {
          if (y < 0.35) d -= (0.35 - y) * 0.4 * (1 - m);
          const t = (y - (top - 0.8)) / 0.8;
          if (t > 0) d -= t * t * 0.26 * (1 - m);
        } else {
          d += (1 - smoothstep(o.y0, 0, y)) * 0.6; // Schacht weitet sich nach unten
        }
        d = clamp(d, -0.2, 0.9);
        rock.pos.push(px - nx * d, y, pz - nz * d);
        rock.uv.push(s / 1.7, y / 1.7);
        // Farbe
        c.copy(cRock).multiplyScalar(0.9 + 0.22 * sharedNoise.noise2(s * 0.28 + o.seed, y * 0.35));
        c.lerp(cOchre, 0.5 * smoothstep(0.25, 0.75, sharedNoise.noise2(s * 0.35 + 50, y * 1.5)));
        rockTone(c, f, 0.24);
        c.lerp(cMortar, m);
        if (o.shaft) c.multiplyScalar(0.25 + 0.75 * smoothstep(o.y0, 0.2, y));
        else {
          if (y < 0.8) c.multiplyScalar(0.7 + 0.3 * (Math.max(0, y) / 0.8));
          if (y > top - 0.9) c.multiplyScalar(0.85);
          for (const t of e.torches) {
            const dx = t.x - px;
            const dz = t.z - pz;
            const h = Math.hypot(dx, dz);
            if (h < 1.3 && y > t.y - 0.3) c.multiplyScalar(0.45 + 0.55 * smoothstep(0.3, 1.3, h + Math.max(0, 2.6 - (y - t.y)) * 0.2));
          }
        }
        rock.col.push(c.r, c.g, c.b);
      }
      if (i < n) {
        for (let j = 0; j < J; j++) {
          const a = start + i * (J + 1) + j;
          const b = a + J + 1;
          // Vorderseite zeigt in den Raum
          const tri = [a, a + 1, b, b, a + 1, b + 1];
          rock.idx.push(...tri);
        }
      }
    }
    if (!o.shaft) {
      const P = rock.pos, at = (fi: number, fj: number): WallPoint => {
        const i0 = Math.floor(fi), j0 = Math.floor(fj), u = fi - i0, v = fj - j0;
        const q = (i: number, j: number, a: number): number => P[(start + ((i % n) + n) % n * (J + 1) + clamp(j, 0, J)) * 3 + a];
        const g = (a: number): number => (q(i0, j0, a) * (1 - u) + q(i0 + 1, j0, a) * u) * (1 - v) + (q(i0, j0 + 1, a) * (1 - u) + q(i0 + 1, j0 + 1, a) * u) * v;
        const nn = normals[((i0 % n) + n) % n];
        return { x: g(0), y: g(1), z: g(2), nx: nn[0], nz: nn[1] };
      };
      oreVeins(e, n, J, at, (i) => mw[((i % n) + n) % n] < 0.1, Math.round(loop[0][0] * 10));
      dwarfMasonry(e, loop, normals, mw, o.top);
    }
  }
  if (rock.idx.length) addRaw(e, chiselled(geometryFrom(rock.pos, rock.col, rock.uv, rock.idx), 0.55), e.b2.rockVC);
}

/**
 * Silberadern: unregelmäßige Erzbänder, die der gebrochenen Wand folgen – sie werden auf den fertigen Wandpunkten
 * verlegt (`at`), mit Seitenzweigen und einzelnen Glanzpunkten.
 */
function oreVeins(e: Env, n: number, J: number, at: (i: number, j: number) => WallPoint, free: (i: number) => boolean, seed: number): void {
  const rnd = rngFor(`veins|${seed}`);
  for (let i = 5 + Math.floor(rnd() * 8); i < n - 6; i += 9 + Math.floor(rnd() * 16)) {
    if (rnd() < 0.2 || ![-7, -3, 0, 3, 7].every((q) => free(i + q))) continue;
    const p = at(i, J / 3);
    if (e.torches.some((t) => Math.hypot(t.x - p.x, t.z - p.z) < 1.1)) continue;
    vesselVein(new Kit(e.ctx.sink, undefined, 'detail', { x: p.x, z: p.z }), e, at, i, rnd, J);
  }
}

/** Mauerwerk der Zwerge vor dem Mörtelgrund: große Quader im Verband, ein vorspringendes Band mit Rautenfries */
function dwarfMasonry(e: Env, loop: Vec2[], normals: Vec2[], mw: number[], top: (x: number, z: number) => number): void {
  const n = loop.length, H = 0.4, tones = ['#aaa293', '#b5ad9c', '#9c9588', '#a7a599'];
  // zusammenhängende gemauerte Abschnitte (auch über den Anfang der Schleife hinweg)
  const on = (i: number): boolean => mw[((i % n) + n) % n] > 0.5;
  if (!mw.some((v) => v > 0.5)) return;
  let s0 = 0;
  while (on(s0) && s0 < n) s0++;
  for (let i = s0; i < s0 + n; i++) {
    if (!on(i) || on(i - 1)) continue;
    let j = i;
    while (on(j + 1) && j - i < n) j++;
    const pts = Array.from({ length: j - i + 1 }, (_, q) => (i + q) % n), len = [0];
    for (let q = 1; q < pts.length; q++) len.push(len[q - 1] + Math.hypot(loop[pts[q]][0] - loop[pts[q - 1]][0], loop[pts[q]][1] - loop[pts[q - 1]][1]));
    const L = len[len.length - 1];
    if (L < 0.4) continue;
    const at = (s: number): { x: number; z: number; nx: number; nz: number } => {
      let q = 0;
      while (q + 2 < len.length && len[q + 1] < s) q++;
      const t = clamp((s - len[q]) / Math.max(1e-4, len[q + 1] - len[q]), 0, 1), a = pts[q], b = pts[Math.min(q + 1, pts.length - 1)];
      return { x: loop[a][0] + (loop[b][0] - loop[a][0]) * t, z: loop[a][1] + (loop[b][1] - loop[a][1]) * t, nx: normals[a][0] + (normals[b][0] - normals[a][0]) * t, nz: normals[a][1] + (normals[b][1] - normals[a][1]) * t };
    };
    const rnd = rngFor(`mason|${i}|${Math.round(L * 10)}`);
    const maxTop = Math.max(...pts.map((q) => top(loop[q][0], loop[q][1]))) + 0.1;
    for (let row = 0, y = 0; y < maxTop; row++) {
      const band = row === 4, h = band ? 0.24 : H;
      let s = row % 2 ? -0.35 : 0;
      while (s < L - 0.02) {
        let l = band ? 0.8 : 0.62 + rnd() * 0.42;
        if (L - s - l < 0.35) l = L - s;
        // an Ecken kürzere Steine, sonst schneidet der gerade Quader die Rundung ab
        for (let q = 0; q < 2; q++) { const p = at(clamp(s, 0, L)), r = at(Math.min(L, s + l)), m = at(clamp(s + l / 2, 0, L)); if (Math.hypot(m.x - (p.x + r.x) / 2, m.z - (p.z + r.z) / 2) > 0.045) l = Math.max(0.24, l * 0.55); }
        const a = at(Math.max(0, s)), b = at(Math.min(L, s + l)), w = Math.hypot(b.x - a.x, b.z - a.z);
        s += l;
        if (w < 0.08) continue;
        const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, yaw = Math.atan2(-(b.z - a.z), b.x - a.x), nl = Math.hypot(a.nx + b.nx, a.nz + b.nz) || 1, nx = (a.nx + b.nx) / nl, nz = (a.nz + b.nz) / nl;
        const flip = Math.sin(yaw) * nx + Math.cos(yaw) * nz < 0 ? Math.PI : 0, out = band ? 0.03 : -0.02 + rnd() * 0.012;
        const k = new Kit(e.ctx.sink, undefined, 'core', { x: mx, z: mz }).at(mx + nx * out, y + h / 2, mz + nz * out, yaw + flip);
        k.geo(blockGeo(w - 0.014, h - 0.014, band ? 0.2 : 0.17, Math.floor(rnd() * 5), tones[Math.floor(rnd() * 4)], 0.4, 0, 1), e.b2.rockVC, 0, 0, 0, 1, 1, 1, { keepColors: true, uvScale: 1.5, cast: false });
        if (band && w > 0.5) {
          const dk = k.withDetail('detail');
          for (const q of [-0.25, 0.25]) for (const [sz, col] of [[0.075, '#4a4438'], [0.045, '#b9bfc4']] as const) dk.box(col === '#b9bfc4' ? e.b2.gloss : e.VC, sz * 1.9, sz * 1.9, 0.006, q * w, 0, 0.1 + (sz < 0.06 ? 0.004 : 0), { rz: Math.PI / 4, color: col, cast: false, sharp: true });
          dk.box(e.VC, w - 0.03, 0.012, 0.006, 0, 0.092, 0.1, { color: '#4a4438', cast: false, sharp: true });
          dk.box(e.VC, w - 0.03, 0.012, 0.006, 0, -0.092, 0.1, { color: '#4a4438', cast: false, sharp: true });
        }
      }
      y += h;
    }
  }
}

function buildWalls(e: Env): void {
  const loops = dungeonContours(e.grid, (ch) => ch !== '#');
  wallStrips(e, loops, { y0: -0.3, top: (x, z) => e.ceilAt(x, z) + 0.45, amp: 0.26, seed: 11 });
}

function buildChasm(e: Env): void {
  const loops = dungeonContours(e.grid, (ch) => DUNGEON_CHASM.includes(ch));
  if (!loops.length) return;
  const depth = -9;
  wallStrips(e, loops, { y0: depth, top: () => 0.05, amp: 0.3, shaft: true, seed: 37 });
  // Grund der Schlucht (kaum sichtbar) und Balken über den Abgrund
  const k = new Kit(e.ctx.sink);
  for (const ch of [...cellsOf(e.grid, '^'), ...cellsOf(e.grid, '-')]) {
    k.boxB(e.b2.rockVC, e.grid.cell + 1.2, 0.2, e.grid.cell + 1.2, ch.pos[0], depth + 0.4, ch.pos[1], { color: '#2a2622', cast: false });
  }
  const beams = cellsOf(e.grid, '-');
  if (beams.length) {
    const xs = beams.map((b) => b.pos[0]);
    const zs = beams.map((b) => b.pos[1]);
    const alongX = Math.max(...xs) - Math.min(...xs) >= Math.max(...zs) - Math.min(...zs);
    const half = e.grid.cell / 2 + 0.9;
    const a: Vec2 = alongX ? [Math.min(...xs) - half, zs[0]] : [xs[0], Math.min(...zs) - half];
    const b: Vec2 = alongX ? [Math.max(...xs) + half, zs[0]] : [xs[0], Math.max(...zs) + half];
    const rnd = rngFor('beam');
    // morscher Balken mit Riss und alten Gleisresten, leicht durchhängend
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
    const bk = k.at((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, yaw);
    const segs = 6;
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs - 0.5;
      const t1 = (i + 1) / segs - 0.5;
      const sag = (t: number) => -0.06 * (1 - 4 * t * t);
      bk.rod(e.W, 0, sag(t0) + 0.02, t0 * len, 0, sag(t1) + 0.02, t1 * len, 0.28, { d: 0.22, color: shade('#6a5038', 0.9 + rnd() * 0.15) });
    }
    bk.rod(e.b2.metal, -0.36, 0.13, -len / 2 + 0.4, -0.36, 0.04, -0.2, 0.05, { d: 0.07, color: '#4a4440' });
    bk.boxB(e.W, 0.5, 0.05, 0.4, 0, -0.04, -len / 2 + 0.3, { color: WOOD.dark });
    bk.boxB(e.W, 0.5, 0.05, 0.4, 0, -0.04, len / 2 - 0.3, { color: WOOD.dark });
  }
}

// ───────────────────────────── Ausgang, Tor ─────────────────────────────

let backdrop: THREE.MeshBasicMaterial | null = null;
const backdropNight = new THREE.Color('#0d1424');

function buildExit(e: Env): void {
  const { grid, ctx } = e;
  const exits = cellsOf(grid, '>');
  for (const ex of exits) {
    // Richtung von der begehbaren Nachbarzelle zum Ausgang
    let dir: Vec2 = [0, 1];
    for (const [dc, dr] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
      if (grid.walkable(ex.c - dc, ex.r - dr)) dir = [dc, dr];
    }
    const yaw = Math.atan2(dir[0], dir[1]); // lokal +Z zeigt hinaus
    const gx = ex.pos[0] - dir[0] * (grid.cell / 2);
    const gz = ex.pos[1] - dir[1] * (grid.cell / 2);
    // Blick ins Freie am Ende des kurzen Stollens: gewölbte Kulisse vor der Abschlusswand
    const k = new Kit(ctx.sink).at(gx, 0, gz, yaw);
    const sky = new THREE.Group();
    sky.name = 'mine.daylight';
    const view = new THREE.CylinderGeometry(2.2, 2.2, 3.6, 12, 1, true, -0.62, 1.24).translate(0, 0, -2.2);
    const quad = new THREE.Mesh(view, (backdrop ??= new THREE.MeshBasicMaterial({ map: mineBackdropTexture(), side: THREE.DoubleSide, toneMapped: true })));
    quad.position.set(gx + dir[0] * (grid.cell - 0.62), 1.72, gz + dir[1] * (grid.cell - 0.62));
    quad.rotation.y = yaw + Math.PI;
    quad.scale.set(-1, 1, -1);
    sky.add(quad);
    ctx.root.add(sky);
    ctx.handles['mine.daylight'] = sky;
    ctx.lights.push({ pos: new THREE.Vector3(gx + dir[0] * 0.6, 2.0, gz + dir[1] * 0.6), color: 0xcfe0ff, intensity: 2.2, distance: 9, kind: 'window', handle: 'mine.daylight' });
    // Türstock des Mundlochs (innen): Rundholzstempel, behauene Kappe mit Keilen, Schwelle
    const W = grid.cell, fk = k.withDetail('fine');
    for (const sx of [-1, 1]) {
      minePost(k.at(sx * (W / 2 - 0.1), 0, 0.1), e, 2.88, 0.15, sx + 3, '#6e553c');
      k.boxB(e.W, 0.34, 0.07, 0.2, sx * (W / 2 - 0.1), 2.82, 0.1, { color: '#8a6c4a', rz: sx * 0.05 });
      for (const zz of [-0.075, 0.275]) fk.boxB(e.b2.metal, 0.05, 0.4, 0.014, sx * (W / 2 - 0.12), 2.62, zz, { color: '#45403c', rz: sx * 0.3 });
    }
    k.boxB(e.W, W + 0.4, 0.28, 0.3, 0, 2.87, 0.1, { color: '#6a5038' });
    k.boxB(e.W, W - 0.2, 0.1, 0.3, 0, -0.05, 0.1, { color: '#5a4632' });
    entranceGate(e, gx, gz, yaw, W - 0.5);
    ctx.updaters.push((_dt, u) => {
      backdrop?.color.setRGB(0.86, 0.85, 0.83).lerp(backdropNight, u.nightFactor);
      sky.visible = u.nightFactor < 0.85;
    });
  }
}

/** Rostiges Gittertor; Scharnier links, öffnet zum Raum hin. Rahmen: lokal +Z zeigt hinaus. */
function entranceGate(e: Env, x: number, z: number, yaw: number, w: number): void {
  const sink = new GeometrySink();
  const lk = new Kit(sink);
  ironGate(lk, e, w, 2.6, Math.round(w / 0.15), false, '#5b4538');
  const leaf = sink.build();
  const pivot = new THREE.Group();
  pivot.name = 'door.exit';
  // Scharnier an der linken Seite (vom Raum aus gesehen), Blatt in lokal +X
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const lx = -w / 2;
  pivot.position.set(x + lx * c, 0, z - lx * s);
  pivot.rotation.y = yaw;
  const inner = new THREE.Group();
  inner.add(leaf);
  pivot.add(inner);
  e.ctx.root.add(pivot);
  e.ctx.doors.exit = { pivot: inner, openAngle: -1.7 };
  e.ctx.handles['door.exit'] = inner;
}

// ───────────────────────────── Türstöcke, Gleise ─────────────────────────────

function buildSupports(e: Env): void {
  const k = new Kit(e.ctx.sink);
  const rnd = rngFor('supports');
  for (const s of dungeonSupports(e.grid)) {
    const log = () => shade('#7d6347', 0.86 + rnd() * 0.24);
    const hewn = () => shade('#7a5f43', 0.85 + rnd() * 0.25);
    if (s.axis === 'single') {
      const [x, z] = s.posts[0];
      const top = e.ceilAt(x, z) - 0.05;
      k.geo(blockGeo(0.62, 0.22, 0.6, 2, '#8a8478', 0.8), e.b2.rockVC, x, 0.03, z, 1, 1, 1, { ry: rnd(), keepColors: true });
      minePost(k.at(x, 0, z), e, top - 0.24, 0.145, Math.floor(rnd() * 40), log());
      const kk = k.at(x, top - 0.26, z, rnd() * Math.PI);
      kk.boxB(e.W, 1.8, 0.24, 0.26, 0, 0, 0, { color: hewn() });
      for (const sx of [-1, 1]) {
        kk.rod(e.W, sx * 0.08, -0.85, 0, sx * 0.62, 0.04, 0, 0.12, { d: 0.11, color: hewn() });
        for (const zz of [-0.06, 0.06]) kk.withDetail('fine').sphere(e.b2.metal, 0.016, 0.016, 0.01, sx * 0.13, -0.74, zz, { color: '#6b655e', w: 6, h: 4, cast: false });
      }
      kk.geo(lashingGeo(0.15, 5, '#8c7650'), e.VC, 0, -0.95, 0, 1, 1, 1, { keepColors: true });
      continue;
    }
    const [a, b] = s.posts;
    const top = Math.min(e.ceilAt(a[0], a[1]), e.ceilAt(b[0], b[1]), e.ceilAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) - 0.04;
    const capH = 0.26;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
    for (const p of [a, b]) {
      minePost(k.at(p[0], 0, p[1], rnd() * 6), e, top - capH + 0.01, 0.135, Math.floor(rnd() * 40), log());
      k.geo(blockGeo(0.42, 0.16, 0.42, 1, '#8a8478', 0.8, 0, 1), e.b2.rockVC, p[0], 0.0, p[1], 1, 1, 1, { ry: yaw + rnd() * 0.4, keepColors: true });
    }
    const ck = k.at((a[0] + b[0]) / 2, top - capH, (a[1] + b[1]) / 2, yaw);
    ck.boxB(e.W, 0.27, capH, len + 0.5, 0, 0, 0, { color: hewn() });
    // Verzug: Schwarten quer über der Kappe, ungleich lang
    for (let i = -2; i <= 2; i++) ck.boxB(e.W, 1.0 + rnd() * 0.3, 0.045, 0.24 + rnd() * 0.08, (rnd() - 0.5) * 0.1, capH, i * 0.42 + (rnd() - 0.5) * 0.05, { color: shade('#8a6f50', 0.72 + rnd() * 0.36), ry: (rnd() - 0.5) * 0.1 });
    const fk = ck.withDetail('fine');
    for (const sz of [-1, 1]) {
      const z = sz * (len / 2);
      // Keile zwischen Stempel und Kappe, Eisenklammern über den Stoß, Kopfbänder
      for (const sx of [-1, 1]) {
        ck.boxB(e.W, 0.17, 0.05, 0.1, sx * 0.09, -0.035, z, { color: '#a98a60', rz: sx * 0.16 });
        fk.rod(e.b2.metal, sx * 0.142, 0.1, z - 0.1, sx * 0.142, -0.24, z + 0.02, 0.011, { seg: 5, color: '#4a4541', cast: false });
        for (const [yy, zz] of [[0.1, -0.1], [-0.24, 0.02]]) fk.rod(e.b2.metal, sx * 0.142, yy, z + zz, sx * 0.1, yy, z + zz, 0.011, { seg: 5, color: '#4a4541', cast: false });
      }
      ck.rod(e.W, 0, -0.42, z - sz * 0.1, 0, 0.03, z - sz * 0.5, 0.1, { d: 0.1, color: hewn() });
    }
  }
}

function buildRails(e: Env): void {
  const { grid } = e;
  const isRail = (c: number, r: number): boolean => {
    const ch = grid.at(c, r);
    if (ch === '=' || ch === 'H') return true;
    if (ch === 'E') return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dc, dr]) => '=H'.includes(grid.at(c + dc, r + dr)));
    return false;
  };
  const key = (c: number, r: number) => r * grid.cols + c;
  const cells: [number, number][] = [];
  for (let r = 0; r < grid.rows; r++) for (let c = 0; c < grid.cols; c++) if (isRail(c, r)) cells.push([c, r]);
  const nb = (c: number, r: number) => ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).map(([dc, dr]) => [c + dc, r + dr] as [number, number]).filter(([x, y]) => isRail(x, y));
  const usedEdge = new Set<string>();
  const ekey = (a: [number, number], b: [number, number]) => {
    const ka = key(...a);
    const kb = key(...b);
    return ka < kb ? `${ka}-${kb}` : `${kb}-${ka}`;
  };
  const chains: [number, number][][] = [];
  const starts = cells.filter(([c, r]) => nb(c, r).length !== 2);
  for (const s of starts.length ? starts : cells.slice(0, 1)) {
    for (const first of nb(...s)) {
      if (usedEdge.has(ekey(s, first))) continue;
      const chain: [number, number][] = [s, first];
      usedEdge.add(ekey(s, first));
      let prev = s;
      let cur = first;
      for (;;) {
        const nexts = nb(...cur).filter((q) => !(q[0] === prev[0] && q[1] === prev[1]));
        if (nb(...cur).length !== 2 || !nexts.length || usedEdge.has(ekey(cur, nexts[0]))) break;
        usedEdge.add(ekey(cur, nexts[0]));
        chain.push(nexts[0]);
        prev = cur;
        cur = nexts[0];
      }
      chains.push(chain);
    }
    if (!nb(...s).length) chains.push([s]);
  }
  const k = new Kit(e.ctx.sink);
  const rnd = rngFor('rails');
  for (const chain of chains) {
    let pts: Vec2[] = chain.map(([c, r]) => grid.center(c, r));
    // Enden verlängern: zum Tor bzw. an die Abbruchkante; Einzelstücke als kurzes Stück
    const extend = (end: [number, number], from: [number, number] | undefined, atStart: boolean) => {
      const p = grid.center(...end);
      let d: Vec2 | null = from ? [end[0] - from[0], end[1] - from[1]] : null;
      if (!d) d = [1, 0];
      const ahead = grid.kind(end[0] + d[0], end[1] + d[1]);
      const len = ahead === 'exit' || ahead === 'chasm' ? grid.cell / 2 + 0.05 : grid.cell * 0.35;
      const q: Vec2 = [p[0] + d[0] * len, p[1] + d[1] * len];
      if (atStart) pts.unshift(q);
      else pts.push(q);
    };
    extend(chain[0], chain[1], true);
    extend(chain[chain.length - 1], chain[chain.length - 2], false);
    // Ecken runden
    for (let it = 0; it < 3; it++) {
      const out: Vec2[] = [pts[0]];
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      }
      out.push(pts[pts.length - 1]);
      pts = out;
    }
    const v3 = pts.map(([x, z]) => new THREE.Vector3(x, 0.02, z));
    const broken = chain.some(([c, r]) => grid.at(c, r) === 'r' || grid.at(c, r) === 'O') ? 0.25 : 0;
    railTrack(k, e, v3, rnd, { broken });
  }
}

// ───────────────────────────── Zelleninhalte (Lichter, Netze, Geröll …) ─────────────────────────────

function wallDirs(grid: DungeonGrid, c: number, r: number): [number, number][] {
  return ([[0, -1], [1, 0], [0, 1], [-1, 0]] as [number, number][]).filter(([dc, dr]) => grid.kind(c + dc, r + dr) === 'rock');
}

function collectTorches(e: Env): void {
  for (const t of cellsOf(e.grid, 'T')) {
    const dirs = wallDirs(e.grid, t.c, t.r);
    const d = dirs[0] ?? [0, -1];
    e.torches.push(new THREE.Vector3(t.pos[0] + d[0] * (e.grid.cell / 2 - 0.2), 1.98, t.pos[1] + d[1] * (e.grid.cell / 2 - 0.2)));
  }
}

let mushroomGlow: THREE.MeshStandardMaterial | null = null;

function buildCellFeatures(e: Env): void {
  const { grid, ctx } = e;
  const k = new Kit(ctx.sink);
  const half = grid.cell / 2;
  for (let r = 0; r < grid.rows; r++) {
    for (let c = 0; c < grid.cols; c++) {
      const ch = grid.at(c, r);
      const [x, z] = grid.center(c, r);
      const rnd = rngFor(`cell|${c}|${r}`);
      const dirs = wallDirs(grid, c, r);
      const wall = dirs[0];
      switch (ch) {
        case 'T': {
          const d = wall ?? [0, -1];
          const yaw = Math.atan2(-d[0], -d[1]);
          const wx = x + d[0] * (half - 0.04);
          const wz = z + d[1] * (half - 0.04);
          const fk = k.at(wx, 0, wz, yaw);
          const tl = wallTorch(fk, e);
          const fl = fk.point(tl.x, tl.y, tl.z);
          addFlame(ctx, fl.clone().setY(fl.y - 0.02), 0.26, '#ff9a3a', 1.3, 0.07);
          useEmbers(ctx);
          ctx.lights.push({ pos: new THREE.Vector3(fl.x - d[0] * 0.3, fl.y + 0.1, fl.z - d[1] * 0.3), color: 0xffa452, intensity: 6, distance: 12, kind: 'fire', flicker: true });
          break;
        }
        case 'B': {
          brazier(e, k.at(x, 0, z, rnd() * 3));
          ctx.lights.push({ pos: new THREE.Vector3(x, 1.25, z), color: 0xff8a3a, intensity: 7, distance: 14, kind: 'fire', flicker: true });
          break;
        }
        case 'm': {
          const d = wall ?? [0, 0];
          const mx = x + d[0] * (half - 0.35);
          const mz = z + d[1] * (half - 0.35);
          mushrooms(e, k.at(mx, 0, mz, rnd() * 6), rnd);
          ctx.lights.push({ pos: new THREE.Vector3(mx - d[0] * 0.4, 0.55, mz - d[1] * 0.4), color: 0x5fe8c8, intensity: 3.0, distance: 9, kind: 'magic', flicker: false });
          break;
        }
        case 'w': {
          for (const d of dirs.length ? dirs : [[0, -1] as [number, number]]) {
            const wx = x + d[0] * (half - 0.05);
            const wz = z + d[1] * (half - 0.05);
            const side: Vec2 = [-d[1], d[0]];
            const top = e.ceilAt(wx, wz) - 0.15;
            const sp = 0.7 + rnd() * 0.5;
            webTriangle(k, e, new THREE.Vector3(wx + side[0] * sp, top, wz + side[1] * sp), new THREE.Vector3(wx - side[0] * sp, top, wz - side[1] * sp), new THREE.Vector3(wx - d[0] * (0.9 + rnd() * 0.5), top - 1.0 - rnd() * 0.8, wz - d[1] * (0.9 + rnd() * 0.5)));
          }
          // Netz quer unter der Decke
          const a = rnd() * Math.PI;
          const ca = Math.cos(a);
          const sa = Math.sin(a);
          const y = e.ceilAt(x, z) - 0.25;
          webTriangle(k, e, new THREE.Vector3(x + ca * 1.1, y + 0.1, z + sa * 1.1), new THREE.Vector3(x - ca * 1.1, y + 0.1, z - sa * 1.1), new THREE.Vector3(x - sa * 0.6, y - 0.5, z + ca * 0.6));
          break;
        }
        case 'r': {
          const d = wall ?? [0, 0];
          rubbleCluster(k.at(x + d[0] * 0.5, 0, z + d[1] * 0.5), e, rnd, 16, 0.7, '#7d776e', 0.24);
          break;
        }
        case 'g': {
          const kk = k.at(x + (rnd() - 0.5) * 0.6, 0, z + (rnd() - 0.5) * 0.6, rnd() * 6);
          bonesScatter(kk, e, rnd, 5, 0.5, rnd() < 0.5);
          // Unrat der Goblins: Lumpen, Topfscherben, ein angenagter Knochen, ein kaputter Stiefel
          for (let i = 0; i < 2; i++) kk.geo(ragGeo(i, ['#6e5a44', '#5a5548', '#7a4a38'][Math.floor(rnd() * 3)]), e.b2.fabricVC, (rnd() - 0.5) * 0.9, 0.004, (rnd() - 0.5) * 0.9, 1 + rnd() * 0.4, 1, 1, { keepColors: true, ry: rnd() * 6, cast: false });
          for (let i = 0; i < 5; i++) kk.geo(shardGeo(i % 4), e.b2.gloss, (rnd() - 0.5) * 1.0, 0.004, (rnd() - 0.5) * 1.0, 1, 1, 1, { color: shade('#9a6240', 0.8 + rnd() * 0.4), ry: rnd() * 6 });
          if (rnd() < 0.4) kk.geo(bootGeo(), e.VC, 0.3, 0, -0.35, 1, 1, 1, { ry: rnd() * 6, keepColors: true });
          break;
        }
        case '~': {
          const kk = k.at(x + (rnd() - 0.5) * 0.4, 0.024, z + (rnd() - 0.5) * 0.4, rnd() * 3);
          kk.geo(puddleGeo(c % 3), e.b2.waterStill, 0, 0, 0, 1, 1, 1, { cast: false });
          kk.geo(puddleGeo((c + 1) % 3), e.b2.waterStill, 0.85, -0.004, 0.45, 0.42, 1, 0.42, { cast: false });
          break;
        }
        default:
          break;
      }
    }
  }
}

function brazier(e: Env, k: Kit): void {
  const M = e.b2.metal, c = '#3a3532', KC = { keepColors: true } as const;
  // Dreibein aus geschwungenen Stäben mit Pratzen, Ring, genietete Pfanne mit Rand
  for (let i = 0; i < 3; i++) k.geo(tubeGeo([[0.36, 0.015, 0], [0.3, 0.03, 0], [0.2, 0.24, 0], [0.17, 0.45, 0], [0.24, 0.72, 0], [0.33, 0.9, 0]], [0.02, 0.024, 0.021, 0.02, 0.02, 0.012], 7, c, 3), M, 0, 0, 0, 1, 1, 1, { ...KC, ry: (i / 3) * Math.PI * 2 });
  k.part(GEO.torus(0.09, 5, 20), M, 0, 0.42, 0, 0.185, 0.185, 0.2, { rx: Math.PI / 2, color: '#4a4541' });
  k.geo(turnedGeo([[0, 0], [0.13, 0.005], [0.27, 0.08], [0.33, 0.2], [0.335, 0.235], [0.335, 0.235], [0.365, 0.24], [0.365, 0.262], [0.365, 0.262], [0.315, 0.258], [0.3, 0.2], [0.24, 0.1], [0, 0.05]], 26, c, 2), M, 0, 0.68, 0, 1, 1, 1, KC);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; k.withDetail('fine').sphere(M, 0.012, 0.012, 0.012, Math.cos(a) * 0.338, 0.895, Math.sin(a) * 0.338, { color: '#6a635c', w: 6, h: 4, cast: false }); }
  coalBed(k, e.b2, 0.52, 0.52, 0, 0.86, 0, rngFor('brazier'), 22, 210);
  k.part(GEO.hemi(10, 3), e.b2.ember('#ff8a3a', 2.4), 0, 0.855, 0, 0.26, 0.05, 0.26, {});
  useEmbers(e.ctx);
  addFire(e.ctx, k.point(0, 0.9, 0), 0.55, '#ff8a2a', 0.85, 77);
}

/** Leuchtpilze: Büschel mit gewölbten Hüten, hellen Lamellen und Punkten, auf bemoostem Stein */
function mushrooms(e: Env, k: Kit, rnd: () => number): void {
  if (!mushroomGlow) mushroomGlow = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: new THREE.Color('#39c9ae'), emissiveIntensity: 0.3, roughness: 0.5 });
  const n = 9 + Math.floor(rnd() * 5);
  for (let i = 0; i < 3; i++) k.geo(rockGeo(955 + i, 1, 0.42), e.b2.rockVC, (rnd() - 0.5) * 0.6, 0.01, (rnd() - 0.5) * 0.6, 0.26 - i * 0.05, 0.12, 0.2, { color: '#5d6a58', ry: rnd() * 6 });
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + rnd() * 0.5, d = 0.1 + Math.sqrt(i / n) * 0.42, s = (i < 3 ? 2.1 : 1) * (0.9 + rnd() * 0.9);
    k.geo(glowcapGeo(i % 3), mushroomGlow, Math.cos(a) * d, 0.0, Math.sin(a) * d, s, s * (0.85 + rnd() * 0.4), s, { keepColors: true, ry: rnd() * 6, rx: (rnd() - 0.5) * 0.4, rz: -Math.cos(a) * 0.22, cast: false });
  }
  k.geo(mossPatch(), e.b2.leaf, 0, 0.012, 0, 1, 1, 1, { keepColors: true, ry: rnd() * 6, cast: false });
}

/** Moospolster (Radius ≈ 0,55): flacher, unregelmäßiger Fleck mit kleinen Buckeln */
function mossPatch(): THREE.BufferGeometry {
  return cached('mosspatch', () => {
    const m = new Mesh(), A = rgb('#3c5a3e'), B = rgb('#5b7a4a');
    m.grid(28, 6, true, (u, v) => { const a = u * Math.PI * 2, r = v * 0.55 * (1 + 0.22 * Math.sin(a * 3) + 0.12 * Math.sin(a * 7 + 1)); return [Math.cos(a) * r, 0.045 * (1 - v ** 3) * (0.7 + 0.3 * Math.sin(a * 5 + v * 9)), Math.sin(a) * r]; }, (u, v) => mixc(A, B, 0.5 + 0.5 * Math.sin(u * 40) * Math.sin(v * 13)), true);
    return m.build();
  });
}

// ───────────────────────────── Dekor (InteriorDef.furniture) ─────────────────────────────

const OWN_TYPES = new Set([
  'mine_cart', 'throne', 'loot_pile', 'goblin_banner', 'goblin_totem', 'dwarf_statue', 'dead_miner', 'web_cocoon',
  'pickaxe', 'lantern_broken', 'sleeping_fur', 'chains', 'bucket', 'pillar_square',
]);

function buildDecor(e: Env, region: RegionDef, areaId: string): void {
  const env: FurnEnv = { ctx: e.ctx, mats: e.mats, b2: e.b2, def: e.def, region, areaId, W: e.W, VC: e.VC, spring: e.H };
  const chests = region.chests.filter((c) => c.area === areaId);
  const list = [...e.def.furniture].sort((a, b) => furnitureOrder(a.type) - furnitureOrder(b.type));
  for (const f of list) {
    if (['crate', 'barrel'].includes(f.type) && chests.some((c) => Math.hypot(c.pos[0] - f.pos[0], c.pos[1] - f.pos[1]) < 0.35)) continue;
    if (OWN_TYPES.has(f.type)) ownDecor(e, f);
    else buildFurniture(f, env);
  }
}

function ownDecor(e: Env, f: InteriorFurniture): void {
  const [x, z] = f.pos;
  const rot = f.rot ?? 0;
  const s = f.scale ?? 1;
  const v = f.variant ?? 0;
  const k = new Kit(e.ctx.sink, undefined, undefined, { x, z }).at(x, f.y ?? 0, z, rot, s);
  const rnd = rngFor(`${f.type}|${x}|${z}`);
  const col = (lx: number, lz: number, hw: number, hd: number, h: number, tag = 'furniture', view = true) => {
    const c = Math.cos(rot);
    const sn = Math.sin(rot);
    e.ctx.colliders.push(boxCol(x + lx * c + lz * sn, z - lx * sn + lz * c, hw * s, hd * s, rot, 0, h * s, tag, undefined, view ? undefined : false));
  };
  const ccol = (r: number, h: number, view = true) => e.ctx.colliders.push(circleCol(x, z, r * s, 0, h * s, 'furniture', undefined, view ? undefined : false));
  switch (f.type) {
    case 'mine_cart':
      mineCart(k, e, v, rnd);
      col(v === 1 ? 0.15 : 0, 0, 0.5, 0.75, 1.1);
      break;
    case 'pillar_square': {
      const top = e.ceilAt(x, z) + 0.15;
      dwarfPillar(e, k, top);
      col(0, 0, 0.36, 0.36, top);
      break;
    }
    case 'dwarf_statue': {
      const stone = v === 2 ? '#a49d90' : '#b3ab9b';
      // zweistufiger Sockel mit Runentafel, darauf der Wächter
      k.geo(blockGeo(1.08, 0.2, 1.08, 1, shade(stone, 0.82), 0.5, 0, 2), e.b2.rockVC, 0, 0.09, 0, 1, 1, 1, { keepColors: true });
      k.geo(blockGeo(0.94, 0.24, 0.94, 2, shade(stone, 0.9), 0.4, 0, 2), e.b2.rockVC, 0, 0.29, 0, 1, 1, 1, { keepColors: true });
      for (let i = 0; i < 3; i++) runeStrokes(k.withDetail('fine'), e.b2.unlit, v * 3 + i, -0.2 + i * 0.2, 0.21, 0.472, 0.15, '#2f2a22');
      dwarfGuardian(k.at(0, 0.4, 0, 0, v === 2 ? 0.92 : 1), e, stone, v === 2);
      if (v === 2) for (let i = 0; i < 4; i++) k.geo(rockGeo(960 + i, 1, 0.42), e.b2.rockVC, 0.5 + i * 0.09, 0.05, 0.45 - i * 0.2, 0.13 - i * 0.02, 0.1 - i * 0.012, 0.12 - i * 0.02, { color: stone, ry: i });
      ccol(0.55, 2.4);
      break;
    }
    case 'throne': {
      goblinThrone(e, k, rnd);
      col(0, -0.05, 0.75, 0.6, 2.2);
      break;
    }
    case 'loot_pile': {
      lootHeap(e, k, v, rnd);
      ccol(0.75, 0.7, false);
      break;
    }
    case 'goblin_banner':
      goblinBanner(k, e, rnd, v);
      ccol(0.15, 2.6);
      break;
    case 'goblin_totem':
      skullTotem(k, e, rnd, 2.0);
      ccol(0.25, 2.0);
      break;
    case 'dead_miner': {
      // liegendes Skelett in vermoderter Kleidung, daneben Lederhelm mit Grubenlicht und ein zerbrochener Krug
      skeletonAt(k, e, rnd, v ? '#5c5146' : '#6e5a40');
      const hk = k.at(0.46, 0.06, -0.72, 0.8, 1, 0, 1.2);
      hk.geo(turnedGeo([[0.2, 0], [0.205, 0.008], [0.15, 0.018], [0.15, 0.018], [0.145, 0.07], [0.105, 0.125], [0.04, 0.15], [0, 0.153]], 20, '#6b4d30', 2), e.b2.gloss, 0, 0, 0, 1, 1, 1, { keepColors: true });
      hk.geo(turnedGeo([[0.035, 0], [0.038, 0.045], [0.02, 0.055], [0.012, 0.085], [0, 0.088]], 10, '#a8823c', 1), e.b2.metal, 0, 0.09, 0.115, 1, 1, 1, { keepColors: true });
      for (let i = 0; i < 4; i++) k.geo(shardGeo(i % 4), e.b2.gloss, -0.45 - (i % 2) * 0.12, 0.004, -0.45 + i * 0.1, 1.2, 1.2, 1.2, { color: '#8a6a4c', ry: i * 1.7 });
      break;
    }
    case 'web_cocoon':
      webCocoon(k, e, rnd, v === 1, e.ceilAt(x, z));
      break;
    case 'pickaxe': {
      // Kreuzhacke, flach am Boden: geschwungener Kopf mit Spitze und Breithaue, Eschenstiel
      k.geo(tubeGeo([[-0.42, 0.02, 0], [-0.1, 0.028, 0.012], [0.2, 0.026, -0.006], [0.43, 0.03, 0]], [0.021, 0.017, 0.017, 0.023], 9, '#8a6a46', 3), e.W, 0, 0, 0, 1, 1, 1, { keepColors: true });
      k.geo(pickHeadGeo(), e.b2.metal, 0.4, 0.035, 0, 1, 1, 1, { keepColors: true });
      break;
    }
    case 'lantern_broken': {
      // Laterne auf der Seite, Glas zersprungen
      lanternAt(e, k.at(0, 0.115, 0, 0, 1, 0, Math.PI / 2 - 0.14), e.b2.void, 0.2, 0, 0, 1.15, 0.3);
      for (let i = 0; i < 9; i++) k.geo(shardGeo(i % 4), e.b2.gloss, (rnd() - 0.5) * 0.55, 0.004, (rnd() - 0.5) * 0.55, 0.7, 0.5, 0.8, { color: '#b8ccc0', ry: rnd() * 6, cast: false });
      break;
    }
    case 'sleeping_fur':
      sleepingFur(k, e, rnd, v);
      break;
    case 'chains': {
      // Mauerring mit Ankerplatte, Kette, aufgeklappte Handschelle
      const M = e.b2.metal, n = v ? 10 : 13, y = 1.7 - n * 0.049;
      k.geo(blockGeo(0.16, 0.2, 0.05, 1, '#4b443f', 0.6, 0, 1), M, 0, 1.76, 0.01, 1, 1, 1, { keepColors: true });
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) k.withDetail('fine').sphere(M, 0.012, 0.012, 0.01, sx * 0.055, 1.76 + sy * 0.07, 0.04, { color: '#6b655e', w: 6, h: 4, cast: false });
      k.part(GEO.torus(0.2, 6, 16), M, 0, 1.71, 0.06, 0.055, 0.06, 0.055, { ry: 0.4, color: '#544e49' });
      k.geo(chainGeo(n), M, 0, 1.68, 0.06, 1, 1, 1, { keepColors: true });
      for (const [q, r] of [[-1, 0.35], [1, -0.9]] as const) k.part(GEO.torus(0.2, 5, 10, Math.PI), M, q * 0.012, y - 0.055, 0.06, 0.06, 0.06, 0.09, { rz: q > 0 ? r - Math.PI / 2 : Math.PI / 2 + r, color: '#5a534d' });
      break;
    }
    case 'bucket': {
      bucketAt(e, k, 0, 0, 0, false, 1.1);
      break;
    }
    default:
      break;
  }
}

/** Vierkantpfeiler der Zwerge: Trommelquader mit Eckfasen, Runenband, gestuftes Kapitell und Sockel */
function dwarfPillar(e: Env, k: Kit, top: number): void {
  const S = e.b2.rockVC, KC = { keepColors: true } as const, stone = '#b0a898';
  k.geo(blockGeo(0.92, 0.2, 0.92, 1, shade(stone, 0.82), 0.6, 0, 2), S, 0, 0.09, 0, 1, 1, 1, KC);
  k.geo(blockGeo(0.78, 0.16, 0.78, 2, shade(stone, 0.92), 0.4, 0, 2), S, 0, 0.26, 0, 1, 1, 1, KC);
  const y0 = 0.34, y1 = top - 0.44, n = Math.max(3, Math.round((y1 - y0) / 0.52)), h = (y1 - y0) / n;
  for (let i = 0; i < n; i++) {
    const band = i === Math.floor(n / 2);
    k.geo(blockGeo(band ? 0.68 : 0.6, h - 0.012, band ? 0.68 : 0.6, i % 4, shade(stone, band ? 0.96 : 0.98 + (i % 2) * 0.05), 0.35, 0, 2), S, 0, y0 + (i + 0.5) * h, 0, 1, 1, 1, KC);
    if (!band) continue;
    const fk = k.withDetail('detail');
    for (let f = 0; f < 4; f++) { const q = fk.at(0, y0 + (i + 0.5) * h, 0, (f * Math.PI) / 2); for (let r = 0; r < 3; r++) runeStrokes(q, e.b2.unlit, f * 3 + r, -0.19 + r * 0.19, -h * 0.27, 0.342, h * 0.54, '#2f2a22'); }
  }
  k.geo(blockGeo(0.74, 0.16, 0.74, 3, shade(stone, 0.94), 0.4, 0, 2), S, 0, top - 0.36, 0, 1, 1, 1, KC);
  k.geo(blockGeo(0.94, 0.3, 0.94, 4, shade(stone, 0.88), 0.5, 0, 2), S, 0, top - 0.14, 0, 1, 1, 1, KC);
}

/** Thron des Goblinhäuptlings: Wagenbretter und Felsblöcke, Lehne aus Pfählen, Felle, Schädel mit Hörnern */
function goblinThrone(e: Env, k: Kit, rnd: () => number): void {
  const Wd = 1.3, KC = { keepColors: true } as const, wood = '#7b5e42';
  // Podest aus Bruchstein und Brettern
  k.geo(blockGeo(0.82, 0.24, 1.24, 1, '#857d70', 0.9, 0, 2), e.b2.rockVC, -0.4, 0.11, 0, 1, 1, 1, KC);
  k.geo(blockGeo(0.8, 0.24, 1.2, 3, '#7c7468', 0.9, 0, 2), e.b2.rockVC, 0.42, 0.1, 0.03, 1, 1, 1, { ...KC, ry: 0.04 });
  // Sitzkasten aus Planken, Armlehnen aus Stammholz mit Schädelknäufen
  plankBox(e, k, Wd - 0.12, 0.44, 0.84, 0, 0.23, 0.04, wood, 0, 3);
  for (let i = 0; i < 4; i++) k.boxB(e.W, Wd - 0.04 + rnd() * 0.06, 0.05, 0.2, 0, 0.66, -0.29 + i * 0.215, { color: shade(wood, 0.85 + rnd() * 0.3), ry: (rnd() - 0.5) * 0.03 });
  for (const sx of [-1, 1]) {
    const x = sx * (Wd / 2 - 0.05);
    k.geo(poleGeo([[x, 1.12, -0.44], [x + sx * 0.02, 1.16, 0.0], [x, 1.12, 0.52]], 0.062, 0.055, 2 + sx, '#7d6347', 9), e.W, 0, 0, 0, 1, 1, 1, KC);
    k.geo(poleGeo([[x, 0.1, 0.44], [x + sx * 0.015, 0.6, 0.45], [x, 1.12, 0.44]], 0.06, 0.055, 5 + sx, '#6e553c', 9), e.W, 0, 0, 0, 1, 1, 1, KC);
    k.geo(lashingGeo(0.062, 5), e.VC, x, 1.08, 0.445, 1, 1, 1, KC);
    skullAt(k, e, x, 1.15, 0.5, sx * 0.18, 1.05);
  }
  // Lehne: ungleiche, angespitzte Pfähle mit zwei Querhölzern
  for (let i = 0; i < 7; i++) {
    const t = i / 6 - 0.5, h = 1.95 + (1 - Math.abs(t) * 2) * 0.5 + (i % 2) * 0.12;
    k.geo(crudeStakeGeo(h, 0.088, i, shade('#6e573f', 0.86 + (i % 3) * 0.12)), e.W, t * (Wd - 0.02), 0.2, -0.45, 1, 1, 1, { ...KC, rz: -t * 0.16 });
  }
  for (const y of [1.0, 1.72]) k.geo(poleGeo([[-0.72, y - 0.03, -0.34], [0, y + 0.02, -0.33], [0.72, y, -0.34]], 0.042, 0.038, 7, '#5f4a34', 8), e.W, 0, 0, 0, 1, 1, 1, KC);
  for (const y of [1.0, 1.72]) for (const x of [-0.52, 0, 0.52]) k.geo(lashingGeo(0.055, 4), e.VC, x, y, -0.345, 1, 1, 1, { ...KC, rz: Math.PI / 2 });
  // Felle über Lehne und Sitz, großer gehörnter Schädel als Krone, Standartenlappen an den Seiten
  k.geo(hideGeo(2, '#6d5a46'), e.b2.fabricVC, 0, 1.28, -0.315, 0.78, 1.4, 0.86, { ...KC, rx: Math.PI / 2 - 0.05, ry: 0 });
  k.geo(hideGeo(5, '#8a7156'), e.b2.fabricVC, 0, 0.71, 0.06, 0.66, 1.2, 0.72, { ...KC, ry: Math.PI / 2 });
  skullAt(k, e, 0, 2.28, -0.33, 0, 1.75, true, 0.08);
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) k.geo(featherGeo(0.34, i % 2 ? '#8a2a1a' : '#2a2420', '#d8c8a0'), e.b2.fabricVC, sx * (0.2 + i * 0.05), 2.36, -0.4, 1, 1, 1, { ...KC, rz: -sx * (0.5 + i * 0.28) });
  bonesScatter(k.at(0.3, 0.22, 0.75), e, rnd, 4, 0.4, false);
}

/** Beutehaufen: 0/1 = Diebesgut der Goblins, 2 = Hortgold der Zwerge */
function lootHeap(e: Env, k: Kit, v: number, rnd: () => number): void {
  const gold = v === 2, coin = gold ? '#e2b544' : '#c39a4a', KC = { keepColors: true } as const, M = e.b2.metal, fk = k.withDetail('detail');
  k.geo(coinHeapGeo(gold ? 0.34 : 0.22, coin, v), M, 0, 0, 0, 1, 1, 0.9, KC);
  const gem = (x: number, y: number, z: number, s: number, c: string): void => fk.geo(gemGeo(c), e.b2.gloss, x, y, z, s, s, s, { ...KC, ry: rnd() * 6, rx: (rnd() - 0.5) * 1.4 });
  for (let i = 0; i < (gold ? 9 : 4); i++) { const a = rnd() * 6.28, d = 0.12 + rnd() * 0.5; gem(Math.cos(a) * d, (gold ? 0.34 : 0.22) * (1 - (d / 0.74) ** 2) + 0.025, Math.sin(a) * d * 0.9, 0.024 + rnd() * 0.014, ['#b01e30', '#1f5fb0', '#1c8a54', '#8a3ab0'][i % 4]); }
  k.geo(chaliceGeo(gold ? '#e8bf4c' : '#a8acb2'), M, 0.32, gold ? 0.2 : 0.1, 0.16, 1.15, 1.15, 1.15, { ...KC, rz: -0.35 });
  if (gold) {
    k.geo(crownGeo('#ecc24e'), M, -0.06, 0.325, 0.04, 1.25, 1.25, 1.25, { ...KC, rx: 0.16, rz: 0.1 });
    // Silberbarren im Verband, eine Schatulle, eine Amphore
    for (let i = 0; i < 6; i++) k.geo(ingotGeo(), M, -0.52 + (i % 3) * 0.1 + (i > 2 ? 0.05 : 0), 0.01 + (i > 2 ? 0.05 : 0), 0.46 - (i % 3) * 0.03, 1.15, 1.15, 1.15, { color: '#cfd4da', ry: 0.25 });
    k.geo(turnedGeo([[0, 0], [0.05, 0.005], [0.12, 0.14], [0.14, 0.27], [0.1, 0.36], [0.045, 0.4], [0.04, 0.45], [0.06, 0.48], [0.045, 0.48], [0.03, 0.44]], 22, '#a5623c', 3), e.b2.gloss, 0.56, 0.02, -0.34, 1, 1, 1, { ...KC, rz: -0.3 });
  } else {
    roundShield(e, k.at(-0.46, 0.27, -0.24, 0.35, 1, -0.55), 0.3, '#7a3324', '#c8b48a');
    sackAt(e, k, 0.5, 0, -0.34, '#a08a60', 0.6, 0.95, false, true);
    k.geo(copperTray(), M, 0.12, 0.14, -0.4, 1, 1, 1, { ...KC, rx: 0.5 });
    if (v === 1) { armsAt(e, k, 'sword', -0.12, 0.16, 0.42, { rz: 1.35, ry: 0.3 }); } else k.geo(candelabrum(), M, -0.12, 0.05, 0.42, 1, 1, 1, { ...KC, rz: 1.25, ry: 0.5 });
  }
}

function copperTray(): THREE.BufferGeometry {
  return turnedGeo([[0, 0], [0.15, 0.002], [0.18, 0.018], [0.2, 0.022], [0.2, 0.028], [0.17, 0.022], [0.14, 0.008], [0, 0.006]], 26, '#b06a42', 1);
}
function candelabrum(): THREE.BufferGeometry {
  return turnedGeo([[0, 0], [0.09, 0], [0.09, 0.012], [0.03, 0.03], [0.014, 0.05], [0.026, 0.07], [0.013, 0.1], [0.018, 0.2], [0.03, 0.22], [0.016, 0.25], [0.045, 0.28], [0.045, 0.29], [0.02, 0.29], [0.02, 0.33], [0, 0.33]], 18, '#b8bcc2', 2);
}

/** Kopf der Kreuzhacke, flach in der XZ-Ebene, Auge im Ursprung: vorn Spitze (+Z), hinten Breithaue (−Z) */
function pickHeadGeo(): THREE.BufferGeometry {
  return cached('pickhead', () => {
    const m = new Mesh(), C = rgb('#6d6a68'), E = rgb('#a9aaab');
    m.grid(8, 16, true, (u, v) => {
      const a = u * Math.PI * 2 + Math.PI / 4, t = v * 2 - 1, q = Math.abs(t), bow = -0.1 * t * t;
      const w = t > 0 ? 0.026 * (1 - q ** 2.4) + 0.001 : 0.026 * (1 - q) + 0.008, h = t > 0 ? 0.024 * (1 - q ** 2.4) + 0.001 : 0.024 + 0.022 * q ** 2;
      const s = Math.SQRT2 * (q < 0.12 ? 1.35 : 1), cx = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.6, cy = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.6;
      return [bow + cx * w * s * 0.8, cy * h * s * 0.8, t * 0.3];
    }, (_u, v) => { const q = Math.abs(v * 2 - 1); return q > 0.86 ? E : mul(C, q < 0.12 ? 0.85 : 1); }, false);
    return m.build();
  });
}

/** Leuchtpilz (Höhe ≈ 0,1): Stiel, Glockenhut mit Punkten, Lamellen darunter */
function glowcapGeo(kind: number): THREE.BufferGeometry {
  return cached(`glowcap:${kind}`, () => {
    const m = new Mesh(), H = 0.075 + kind * 0.014, R = 0.034 + kind * 0.007, cap = [rgb('#1f6a60'), rgb('#2c7f74'), rgb('#1d5d72')][kind], stem = rgb('#7c9c90'), dot = rgb('#b8f0dc'), gill = rgb('#79c4b0');
    m.grid(7, 4, true, (u, v) => { const a = u * Math.PI * 2, r = 0.0085 * (1.3 - 0.5 * v); return [Math.cos(a) * r + 0.008 * Math.sin(v * 3), v * H, Math.sin(a) * r]; }, (_u, v) => mul(stem, 0.45 + 0.35 * v), true);
    m.grid(16, 6, true, (u, v) => { const a = u * Math.PI * 2, b = v * Math.PI * 0.5, r = Math.sin(b) * R * (1 + 0.05 * Math.sin(a * 4) * v); return [Math.cos(a) * r, H - 0.012 + Math.cos(b) * R * (0.75 + kind * 0.14), Math.sin(a) * r]; }, (u, v) => (Math.sin(u * 44 + v * 9) * Math.sin(v * 15) > 0.72 ? dot : mul(cap, 0.75 + 0.5 * v)), true);
    m.grid(16, 2, true, (u, v) => { const a = u * Math.PI * 2, r = R * (1 - v * 0.85); return [Math.cos(a) * r, H - 0.012 + 0.006 * v, Math.sin(a) * r]; }, (u, v) => mul(gill, 0.7 + 0.3 * Math.sin(u * 100) + 0.1 * v), true);
    return m.build();
  });
}
