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
  dungeonSupports,
  inwardNormal,
  parseDungeon,
  wallDistanceAt,
  type DungeonGrid,
} from '../../world/dungeon';
import type { BuiltArea } from '../types';
import { addFire, addFlame, flushFx, useEmbers } from './b2_fx';
import { GEO, Kit, boxCol, circleCol, lp, rngFor, rockGeo, shade, WOOD } from './b2_kit';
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
  /** Aussparungen im Boden (Fallgruben): Mitte und halbe Kantenlänge */
  holes: { x: number; z: number; r: number }[];
}

const ROCK = '#a09888';
const DIRT = '#9a8670';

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
    floorAt: (x, z) => sharedNoise.noise2(x * 0.9, z * 0.9) * 0.025 + 0.12 * (1 - smoothstep(0, 0.75, wd(x, z))),
    torches: [],
    raw: new Map(),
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

  const built = finalizeBuildContext(ctx, cell);
  built.root.name = `dungeon:${def.id}`;
  return built;
}

// ───────────────────────────── Hilfen ─────────────────────────────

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

function buildFloor(e: Env): void {
  const { grid } = e;
  const Q = 3;
  const dirt = { pos: [] as number[], col: [] as number[], uv: [] as number[], idx: [] as number[] };
  const stone = { pos: [] as number[], col: [] as number[], uv: [] as number[], idx: [] as number[] };
  const base = colorOf(DIRT);
  const gravel = colorOf('#7a7468');
  const flag = colorOf('#b8b0a2');
  const c = new THREE.Color();
  for (let r = 0; r < grid.rows; r++) {
    for (let cc = 0; cc < grid.cols; cc++) {
      if (!cellIncluded(grid, cc, r, false)) continue;
      const ch = grid.at(cc, r);
      const worked = ch === 's' || ch === 'W';
      const buf = worked ? stone : dirt;
      const [x0, z0] = grid.center(cc, r);
      const start = buf.pos.length / 3;
      for (let j = 0; j <= Q; j++) {
        for (let i = 0; i <= Q; i++) {
          const x = x0 - grid.cell / 2 + (grid.cell * i) / Q;
          const z = z0 - grid.cell / 2 + (grid.cell * j) / Q;
          const y = worked ? 0.004 : e.floorAt(x, z);
          buf.pos.push(x, y, z);
          buf.uv.push(x / 2.2, z / 2.2);
          if (worked) {
            c.copy(flag).multiplyScalar(0.85 + 0.2 * sharedNoise.noise2(x * 0.5, z * 0.5));
          } else {
            const n = sharedNoise.noise2(x * 0.45 + 3, z * 0.45) * 0.5 + sharedNoise.noise2(x * 1.7, z * 1.7 - 5) * 0.25;
            c.copy(base).multiplyScalar(0.78 + n * 0.35);
            if (ch === '=' || ch === 'H' || ch === 'E') c.lerp(gravel, 0.35);
            if (ch === 'g') c.multiplyScalar(0.8);
            c.multiplyScalar(0.75 + 0.25 * smoothstep(0, 1.2, e.wd(x, z)));
          }
          buf.col.push(c.r, c.g, c.b);
        }
      }
      for (let j = 0; j < Q; j++) {
        for (let i = 0; i < Q; i++) {
          // Fallgruben: Boden aussparen (die Grube und ihre Abdeckung baut dndObjects.ts)
          const qx = x0 - grid.cell / 2 + (grid.cell * (i + 0.5)) / Q;
          const qz = z0 - grid.cell / 2 + (grid.cell * (j + 0.5)) / Q;
          if (e.holes.some((h) => Math.abs(qx - h.x) < h.r && Math.abs(qz - h.z) < h.r)) continue;
          const a = start + j * (Q + 1) + i;
          buf.idx.push(a, a + Q + 1, a + 1, a + 1, a + Q + 1, a + Q + 2);
        }
      }
    }
  }
  addRaw(e, geometryFrom(dirt.pos, dirt.col, dirt.uv, dirt.idx), e.b2.rockVC);
  if (stone.idx.length) addRaw(e, geometryFrom(stone.pos, stone.col, stone.uv, stone.idx), floorFlagVC(e));
}

let flagVC: THREE.MeshStandardMaterial | null = null;
function floorFlagVC(e: Env): THREE.Material {
  if (!flagVC) flagVC = new THREE.MeshStandardMaterial({ vertexColors: true, map: e.mats.flagstone.map ?? null, bumpMap: e.mats.flagstone.bumpMap ?? null, bumpScale: 1.0, roughness: 0.9 });
  return flagVC;
}

function buildCeiling(e: Env): void {
  const { grid } = e;
  const Q = 3;
  const pos: number[] = [];
  const col: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const base = colorOf('#77705f');
  const c = new THREE.Color();
  for (let r = 0; r < grid.rows; r++) {
    for (let cc = 0; cc < grid.cols; cc++) {
      if (!cellIncluded(grid, cc, r, true)) continue;
      const [x0, z0] = grid.center(cc, r);
      const start = pos.length / 3;
      for (let j = 0; j <= Q; j++) {
        for (let i = 0; i <= Q; i++) {
          const x = x0 - grid.cell / 2 + (grid.cell * i) / Q;
          const z = z0 - grid.cell / 2 + (grid.cell * j) / Q;
          pos.push(x, e.ceilAt(x, z), z);
          uv.push(x / 2.4, z / 2.4);
          c.copy(base).multiplyScalar(0.7 + 0.35 * (sharedNoise.noise2(x * 0.6 - 9, z * 0.6) * 0.5 + 0.5));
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
  addRaw(e, geometryFrom(pos, col, uv, idx), e.b2.rockVC);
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
  const mason = { idx: [] as number[] };
  const J = o.shaft ? 7 : 8;
  const cRock = colorOf(ROCK);
  const cOchre = colorOf('#9a7448');
  const cSilver = colorOf('#c4c8cc');
  const cAshlar = colorOf('#b6ae9e');
  const c = new THREE.Color();
  // LOOK: Kandidaten für Silberadern (Wandpunkte mit hohem „Silber“-Rauschen)
  const veins: { x: number; y: number; z: number; nx: number; nz: number; s: number }[] = [];
  for (const raw of loops) {
    const loop = resampleLoop(chaikinLoop(raw, 1), 0.5);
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
      const ch = e.grid.at(...e.grid.cellOf(p[0] + nn[0] * 0.7, p[1] + nn[1] * 0.7));
      masonry.push(!o.shaft && (ch === 's' || ch === 'W') ? 1 : 0);
    }
    // Mauerwerk-Gewicht weich verteilen
    const mw = masonry.map((_, i) => (masonry[(i + n - 1) % n] + 2 * masonry[i] + masonry[(i + 1) % n]) / 4);
    const start = rock.pos.length / 3;
    let s = 0;
    for (let i = 0; i <= n; i++) {
      const ii = i % n;
      if (i > 0) s += Math.hypot(loop[ii][0] - loop[i - 1][0], loop[ii][1] - loop[i - 1][1]);
      const [px, pz] = loop[ii];
      const [nx, nz] = normals[ii];
      const top = o.top(px, pz);
      const m = mw[ii];
      const amp = o.amp * (1 - m) + 0.015 * m;
      for (let j = 0; j <= J; j++) {
        const y = o.y0 + ((top - o.y0) * j) / J;
        const n1 = sharedNoise.noise2(s * 0.55 + o.seed, y * 0.5);
        const n2 = sharedNoise.noise2(s * 1.7 - o.seed, y * 1.6 + 3);
        let d = 0.07 * (1 - m) + amp * (0.62 * n1 + 0.38 * n2);
        if (!o.shaft) {
          if (y < 0.35) d -= (0.35 - y) * 0.4 * (1 - m);
          const t = (y - (top - 0.8)) / 0.8;
          if (t > 0) d -= t * t * 0.26 * (1 - m);
        } else {
          d += (1 - smoothstep(o.y0, 0, y)) * 0.6; // Schacht weitet sich nach unten
        }
        d = clamp(d, -0.2, 0.9);
        rock.pos.push(px - nx * d, y, pz - nz * d);
        rock.uv.push(s / 2.2, y / 2.2);
        // Farbe
        const v = 0.8 + 0.3 * sharedNoise.noise2(s * 0.28 + o.seed, y * 0.35);
        c.copy(cRock).multiplyScalar(v);
        if (sharedNoise.noise2(s * 0.9 + 50, y * 2.2) > 0.55) c.lerp(cOchre, 0.45);
        const sil = sharedNoise.noise2(s * 1.4 - 20, y * 0.9 + 7);
        if (sil > 0.66) c.lerp(cSilver, 0.5);
        if (!o.shaft && m < 0.3 && sil > 0.6 && y > 0.5 && y < top - 0.7) veins.push({ x: px - nx * d, y, z: pz - nz * d, nx, nz, s });
        c.lerp(cAshlar, m);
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
        const masonCol = (mw[ii] + mw[(ii + 1) % n]) / 2 > 0.5;
        for (let j = 0; j < J; j++) {
          const a = start + i * (J + 1) + j;
          const b = a + J + 1;
          // Vorderseite zeigt in den Raum
          const tri = [a, a + 1, b, b, a + 1, b + 1];
          (masonCol ? mason.idx : rock.idx).push(...tri);
        }
      }
    }
  }
  const all = geometryFrom(rock.pos, rock.col, rock.uv, [...rock.idx, ...mason.idx]);
  // Orientierung prüfen: Normale soll zur offenen Seite zeigen; die Konturen sind so orientiert,
  // dass (dz, −dx) in den Raum zeigt – das Dreieck (a, a+1, b) hat dann die Normale in Raumrichtung.
  const split = (ids: number[]) => {
    const g = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'color', 'uv']) g.setAttribute(k, all.getAttribute(k));
    g.setIndex(ids);
    return g;
  };
  if (rock.idx.length) addRaw(e, split(rock.idx), e.b2.rockVC);
  if (mason.idx.length) addRaw(e, split(mason.idx), e.b2.ashlarVC);
  oreVeins(e, veins);
}

/**
 * LOOK: Silberadern – kurze, glänzende Erzbänder auf der Felswand (nahe Detailstufe) mit winzigen Glanzpunkten
 * (Feinteile, unbeleuchtet hell → funkeln auch im Fackelschatten). Gemeinsame Materialien, keine Collider.
 */
function oreVeins(e: Env, veins: { x: number; y: number; z: number; nx: number; nz: number; s: number }[]): void {
  const k = new Kit(e.ctx.sink, undefined, 'detail');
  const silver = ['#7e848c', '#6e747c', '#8e949a'];
  for (const v of veins) {
    const h = Math.abs(Math.sin(v.s * 12.9898 + v.y * 78.233) * 43758.5453) % 1;
    if (h > 0.22) continue;
    const yaw = Math.atan2(v.nx, v.nz);
    const th = (h * 7.3) % Math.PI;
    const kk = k.at(v.x + v.nx * 0.004, v.y, v.z + v.nz * 0.004, yaw).anchored();
    const n = 3 + (Math.floor(h * 20) % 2);
    for (let i = 0; i < n; i++) {
      const t = (i - (n - 1) / 2) * 0.075;
      const wob = Math.sin(i * 2.3 + h * 9) * 0.018;
      const w = 0.05 + ((h * 31 + i * 0.37) % 1) * 0.035;
      kk.part(GEO.ico(0), e.b2.gloss, Math.cos(th) * t - Math.sin(th) * wob, Math.sin(th) * t + Math.cos(th) * wob, 0, w, 0.012, 0.01, { rz: th + (i % 2 ? 0.12 : -0.1), color: silver[i % 3], cast: false });
    }
    // Glanzpunkte
    const fk = kk.withDetail('fine');
    for (let i = 0; i < 1; i++) {
      const t = ((h * 17 + i * 0.5) % 1 - 0.5) * 0.2;
      fk.part(GEO.ico(0), e.b2.unlit, Math.cos(th) * t, Math.sin(th) * t, 0.012, 0.009, 0.009, 0.009, { color: '#dfe8f8', cast: false });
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
    // Tageslicht am Ende des kurzen Stollens
    const k = new Kit(ctx.sink).at(gx, 0, gz, yaw);
    const sky = new THREE.Group();
    sky.name = 'mine.daylight';
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(grid.cell + 0.6, 3.4), e.b2.outside);
    quad.position.set(gx + dir[0] * (grid.cell - 0.35), 1.6, gz + dir[1] * (grid.cell - 0.35));
    quad.rotation.y = yaw + Math.PI;
    sky.add(quad);
    ctx.root.add(sky);
    ctx.handles['mine.daylight'] = sky;
    ctx.lights.push({ pos: new THREE.Vector3(gx + dir[0] * 0.6, 2.0, gz + dir[1] * 0.6), color: 0xcfe0ff, intensity: 2.2, distance: 9, kind: 'window', handle: 'mine.daylight' });
    // Holzrahmen des Mundlochs (innen) und Schwelle
    const W = grid.cell;
    for (const sx of [-1, 1]) k.boxB(e.W, 0.26, 2.9, 0.26, sx * (W / 2 - 0.1), 0, 0.1, { color: '#5a4430' });
    k.boxB(e.W, W + 0.4, 0.28, 0.3, 0, 2.86, 0.1, { color: '#4e3a28' });
    k.boxB(e.W, W - 0.2, 0.1, 0.3, 0, -0.05, 0.1, { color: WOOD.dark });
    entranceGate(e, gx, gz, yaw, W - 0.5);
    ctx.updaters.push((_dt, u) => {
      e.b2.outside.color.setRGB(0.91, 0.93, 0.94).lerp(new THREE.Color('#0c1220'), u.nightFactor);
      sky.visible = u.nightFactor < 0.85;
    });
  }
}

/** Rostiges Gittertor; Scharnier links, öffnet zum Raum hin. Rahmen: lokal +Z zeigt hinaus. */
function entranceGate(e: Env, x: number, z: number, yaw: number, w: number): void {
  const sink = new GeometrySink();
  const lk = new Kit(sink);
  const M = e.b2.metal;
  const rust = '#5a4232';
  const h = 2.6;
  lk.boxB(M, w, 0.07, 0.06, w / 2, 0.05, 0, { color: rust });
  lk.boxB(M, w, 0.07, 0.06, w / 2, h - 0.07, 0, { color: rust });
  lk.boxB(M, w, 0.05, 0.05, w / 2, h * 0.45, 0, { color: rust });
  for (const xx of [0.03, w - 0.03]) lk.boxB(M, 0.07, h, 0.07, xx, 0, 0, { color: rust });
  const bars = Math.round(w / 0.14);
  for (let i = 1; i < bars; i++) {
    const xx = (i * w) / bars;
    lk.cylB(M, 0.017, h, xx, 0, 0, { seg: 5, color: shade(rust, 0.9 + (i % 3) * 0.08) });
  }
  lk.boxB(M, 0.14, 0.2, 0.08, w - 0.12, 1.05, 0.03, { color: '#3a3430' });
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
    const tint = () => shade('#6a5038', 0.85 + rnd() * 0.25);
    if (s.axis === 'single') {
      const [x, z] = s.posts[0];
      const top = e.ceilAt(x, z) - 0.05;
      k.geo(rockGeo(31, 0, 0.3), e.b2.rockVC, x, 0.05, z, 0.32, 0.14, 0.32, { color: '#6a6660' });
      k.boxB(e.W, 0.24, top - 0.26, 0.24, x, 0, z, { color: tint(), ry: rnd() * 0.3 });
      const kk = k.at(x, top - 0.26, z, rnd() * Math.PI);
      kk.boxB(e.W, 1.8, 0.24, 0.26, 0, 0, 0, { color: tint() });
      for (const sx of [-1, 1]) kk.rod(e.W, 0, -0.85, 0, sx * 0.62, 0.02, 0, 0.11, { d: 0.1, color: tint() });
      continue;
    }
    const [a, b] = s.posts;
    const top = Math.min(e.ceilAt(a[0], a[1]), e.ceilAt(b[0], b[1]), e.ceilAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) - 0.04;
    const capH = 0.26;
    for (const p of [a, b]) {
      k.boxB(e.W, 0.24, top - capH, 0.24, p[0], -0.05, p[1], { color: tint(), ry: (rnd() - 0.5) * 0.12 });
    }
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
    const ck = k.at((a[0] + b[0]) / 2, top - capH, (a[1] + b[1]) / 2, yaw);
    ck.boxB(e.W, 0.26, capH, len + 0.5, 0, 0, 0, { color: tint() });
    // Verzug: Bretter quer über der Kappe
    for (let i = -2; i <= 2; i++) ck.boxB(e.W, 1.1, 0.04, 0.2, 0, capH, i * 0.42, { color: tint() });
    // Keile
    for (const sz of [-1, 1]) ck.boxB(e.W, 0.2, 0.08, 0.12, 0, -0.08, sz * (len / 2), { color: WOOD.dark });
    // LOOK: Eisenklammern am Stoß Kappe/Stempel, Bauklammern-Nägel, Laufmarke (Feinteile)
    const fk = ck.withDetail('fine');
    for (const sz of [-1, 1]) {
      const z = sz * (len / 2);
      for (const sx of [-1, 1]) fk.boxB(e.b2.metal, 0.012, 0.42, 0.06, sx * 0.132, -0.3, z, { color: '#3a3836', cast: false });
      fk.boxB(e.b2.metal, 0.27, 0.012, 0.06, 0, capH + 0.005, z, { color: '#3a3836', cast: false });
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
    for (let it = 0; it < 2; it++) {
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
          for (let i = 0; i < 3; i++) kk.box(e.b2.fabricVC, 0.3 + rnd() * 0.2, 0.012, 0.2 + rnd() * 0.15, (rnd() - 0.5) * 0.9, 0.01, (rnd() - 0.5) * 0.9, { color: shade('#5a4a3a', 0.8 + rnd() * 0.4), ry: rnd() * 3 });
          for (let i = 0; i < 4; i++) kk.box(e.b2.gloss, 0.1, 0.02, 0.07, (rnd() - 0.5) * 1.0, 0.012, (rnd() - 0.5) * 1.0, { color: '#8a5a3a', ry: rnd() * 3, rx: rnd() * 0.4 });
          break;
        }
        case '~': {
          const kk = k.at(x + (rnd() - 0.5) * 0.4, 0.03, z + (rnd() - 0.5) * 0.4, rnd() * 3);
          kk.part(GEO.circle(18), e.b2.waterStill, 0, 0, 0, 0.75, 0.5, 1, { rx: -Math.PI / 2, cast: false });
          kk.part(GEO.circle(14), e.b2.waterStill, 0.5, 0, 0.25, 0.4, 0.3, 1, { rx: -Math.PI / 2, cast: false });
          break;
        }
        default:
          break;
      }
    }
  }
}

function brazier(e: Env, k: Kit): void {
  const M = e.b2.metal;
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    k.rod(M, Math.cos(a) * 0.34, 0, Math.sin(a) * 0.34, Math.cos(a) * 0.18, 0.75, Math.sin(a) * 0.18, 0.03, { seg: 5, color: '#2e2a28' });
  }
  k.part(GEO.torus(0.08, 4, 14), M, 0, 0.4, 0, 0.24, 0.24, 0.24, { rx: Math.PI / 2, color: '#2e2a28' });
  k.geo(GEO.lathe('mineBrazier', lp(0, 0, 0.14, 0, 0.3, 0.1, 0.36, 0.24, 0.34, 0.25, 0.27, 0.13, 0, 0.11), 12), M, 0, 0.7, 0, 1, 1, 1, { color: '#2e2a28' });
  k.part(GEO.hemi(10, 3), e.b2.ember('#ff8a3a', 2.4), 0, 0.86, 0, 0.29, 0.07, 0.29, {});
  for (let i = 0; i < 8; i++) k.geo(rockGeo(210 + i, 0, 0.3), e.b2.soot, Math.cos(i * 2.1) * 0.16, 0.9, Math.sin(i * 2.1) * 0.16, 0.07, 0.05, 0.07);
  useEmbers(e.ctx);
  addFire(e.ctx, k.point(0, 0.9, 0), 0.55, '#ff8a2a', 0.85, 77);
}

function mushrooms(e: Env, k: Kit, rnd: () => number): void {
  if (!mushroomGlow) mushroomGlow = new THREE.MeshStandardMaterial({ color: '#7ff0d8', emissive: new THREE.Color('#3fd8b8'), emissiveIntensity: 1.9, roughness: 0.6 });
  const n = 7 + Math.floor(rnd() * 5);
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2;
    const d = rnd() * 0.45;
    const h = 0.06 + rnd() * 0.16;
    const r = 0.03 + rnd() * 0.06;
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    k.cylB(e.VC, r * 0.3, h, x, 0, z, { seg: 5, color: '#c8d8d0' });
    k.part(GEO.hemi(8, 3), mushroomGlow, x, h, z, r, r * 0.7, r, {});
  }
  k.part(GEO.hemi(8, 3), e.b2.leaf, 0, 0, 0, 0.5, 0.05, 0.4, { color: '#2e4a3a' });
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
      const S = e.b2.ashlarVC;
      k.boxB(S, 0.9, 0.3, 0.9, 0, 0, 0, { color: '#a8a090' });
      k.boxB(S, 0.62, top - 0.6, 0.62, 0, 0.3, 0, { color: '#b8b0a0' });
      k.boxB(S, 0.86, 0.3, 0.86, 0, top - 0.3, 0, { color: '#a8a090' });
      for (let i = 0; i < 3; i++) k.box(e.b2.unlit, 0.02, 0.12, 0.004, -0.12 + i * 0.12, 1.5, 0.312, { color: '#3a3428' });
      col(0, 0, 0.36, 0.36, top);
      break;
    }
    case 'dwarf_statue': {
      const S = e.b2.ashlarVC;
      const stone = v === 2 ? '#9a9488' : '#aaa496';
      k.boxB(S, 1.0, 0.4, 1.0, 0, 0, 0, { color: shade(stone, 0.85) });
      const kk = k.at(0, 0.4, 0, 0, v === 2 ? 0.8 : 1);
      // gedrungener Zwerg mit Kettenhemd, langem Bart und Hammer
      kk.cylB(S, 0.42, 0.75, 0, 0, 0, { seg: 8, top: 0.85, color: stone });
      kk.sphere(S, 0.4, 0.38, 0.34, 0, 0.95, 0, { color: stone });
      kk.sphere(S, 0.2, 0.22, 0.2, 0, 1.42, 0.02, { color: shade(stone, 1.04) });
      kk.part(GEO.cone(8), S, 0, 1.12, 0.18, 0.2, 0.55, 0.12, { rx: Math.PI + 0.25, color: shade(stone, 0.95) });
      kk.cylB(S, 0.24, 0.12, 0, 1.55, 0, { seg: 8, color: shade(stone, 0.9) });
      kk.part(GEO.hemi(8, 3), S, 0, 1.64, 0, 0.22, 0.14, 0.22, { color: shade(stone, 0.9) });
      for (const sx of [-1, 1]) kk.rod(S, sx * 0.4, 1.15, 0, sx * 0.3, 0.7, 0.2, 0.12, { seg: 6, color: stone });
      kk.rod(S, 0.05, 0.4, 0.32, 0.05, 1.3, 0.32, 0.06, { seg: 6, color: shade(stone, 0.9) });
      kk.boxB(S, 0.34, 0.2, 0.2, 0.05, 1.25, 0.32, { color: shade(stone, 0.92) });
      for (let i = 0; i < 3; i++) kk.box(e.b2.unlit, 0.18, 0.02, 0.004, 0, 0.12 + i * 0.07, 0.505, { color: '#2a261e' });
      ccol(0.55, 2.4);
      break;
    }
    case 'throne': {
      const Wd = 1.3;
      k.boxB(e.b2.rockVC, Wd + 0.3, 0.25, 1.3, 0, 0, 0, { color: '#6a645a' });
      k.boxB(e.W, Wd, 0.5, 0.9, 0, 0.25, 0.05, { color: '#5a4430' });
      k.boxB(e.W, Wd + 0.1, 1.9, 0.18, 0, 0.25, -0.42, { color: '#4e3a28' });
      for (const sx of [-1, 1]) {
        k.boxB(e.W, 0.14, 0.45, 0.85, sx * (Wd / 2 - 0.05), 0.75, 0.05, { color: '#4e3a28' });
        k.cone(e.VC, 0.05, 0.22, sx * (Wd / 2 - 0.05), 2.28, -0.42, { seg: 5, color: '#d8ccb0' });
      }
      for (let i = 0; i < 5; i++) k.boxB(e.W, 0.2, 0.3 + (i % 2) * 0.25, 0.06, -0.5 + i * 0.25, 2.12, -0.42, { color: shade('#5a4430', 0.85 + (i % 3) * 0.1) });
      k.part(GEO.sphere(10, 5), e.b2.fabricVC, 0, 0.78, 0.05, 0.55, 0.08, 0.45, { color: '#6a5a48' });
      k.part(GEO.sphere(10, 5), e.b2.fabricVC, 0, 1.2, -0.3, 0.55, 0.4, 0.06, { color: '#5a4e40' });
      k.sphere(e.VC, 0.12, 0.11, 0.13, 0, 2.35, -0.42, { color: '#d8ccb0' });
      for (const sx of [-1, 1]) k.sphere(e.b2.void, 0.026, 0.026, 0.014, sx * 0.045, 2.37, -0.3, {});
      bonesScatter(k.at(0.3, 0.25, 0.75), e, rnd, 4, 0.4, false);
      col(0, -0.05, 0.75, 0.6, 2.2);
      break;
    }
    case 'loot_pile': {
      const gold = v === 2;
      const coin = gold ? '#e0b848' : '#c8a050';
      k.part(GEO.hemi(12, 4), e.b2.metal, 0, 0, 0, 0.7, gold ? 0.32 : 0.22, 0.6, { color: shade(coin, 0.8) });
      for (let i = 0; i < (gold ? 40 : 22); i++) {
        const a = rnd() * Math.PI * 2;
        const d = Math.sqrt(rnd()) * 0.75;
        const yy = Math.max(0, (gold ? 0.3 : 0.2) * (1 - d * d / 0.6)) + 0.01;
        k.cyl(e.b2.metal, 0.05, 0.012, Math.cos(a) * d, yy, Math.sin(a) * d, { seg: 8, color: shade(coin, 0.9 + rnd() * 0.25), rx: (rnd() - 0.5) * 0.8, rz: (rnd() - 0.5) * 0.8 });
      }
      // Kelch, Schild, Sack
      k.geo(GEO.lathe('goblet', lp(0, 0, 0.06, 0, 0.02, 0.03, 0.02, 0.12, 0.06, 0.2, 0.05, 0.22, 0, 0.18), 10), e.b2.metal, 0.35, gold ? 0.2 : 0.1, 0.1, 1, 1, 1, { color: gold ? '#e8c050' : '#a0a4a8' });
      if (!gold) {
        const sk = k.at(-0.45, 0.25, -0.2, 0.4, 1, -1.1);
        sk.cylB(e.W, 0.3, 0.04, 0, 0, 0, { seg: 14, color: '#6a3a28' });
        sk.cylB(e.b2.metal, 0.08, 0.05, 0, 0.02, 0, { seg: 8, color: '#8a8c90' });
        k.geo(GEO.lathe('lootSack', lp(0, 0, 0.2, 0.02, 0.24, 0.14, 0.18, 0.32, 0.08, 0.38, 0, 0.4), 9), e.b2.fabricVC, 0.5, 0, -0.35, 1, 1, 1, { color: '#a08a60' });
      } else {
        for (let i = 0; i < 3; i++) k.boxB(e.b2.metal, 0.22, 0.08, 0.1, -0.35 + i * 0.05, 0.02 + i * 0.08, 0.35, { color: '#d8dce0', ry: i * 0.4 });
      }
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
      // liegendes Skelett in vermoderter Kleidung, Helm daneben
      const cloth = v ? '#4a4038' : '#5a4a36';
      k.part(GEO.sphere(10, 5), e.b2.fabricVC, 0, 0.1, 0, 0.26, 0.11, 0.42, { color: cloth });
      k.part(GEO.sphere(8, 4), e.b2.fabricVC, 0, 0.07, 0.62, 0.2, 0.07, 0.32, { color: shade(cloth, 0.85) });
      k.sphere(e.VC, 0.1, 0.09, 0.12, 0, 0.1, -0.56, { color: '#d0c4a8' });
      for (const sx of [-1, 1]) {
        k.sphere(e.b2.void, 0.024, 0.024, 0.014, sx * 0.04, 0.17, -0.6, {});
        k.rod(e.VC, sx * 0.24, 0.07, -0.25, sx * 0.42, 0.04, 0.1, 0.022, { seg: 4, color: '#d0c4a8' });
        k.rod(e.VC, sx * 0.1, 0.05, 0.85, sx * 0.14, 0.04, 1.2, 0.024, { seg: 4, color: '#d0c4a8' });
      }
      const hk = k.at(0.42, 0, -0.75, 0.8, 1, 0, 1.4);
      hk.part(GEO.hemi(10, 4), e.b2.metal, 0, 0, 0, 0.15, 0.12, 0.17, { color: '#6a5a40' });
      hk.cylB(e.b2.metal, 0.03, 0.06, 0, 0.11, 0.1, { seg: 6, color: '#8a7040' });
      bonesScatter(k.at(-0.4, 0, 0.3), e, rnd, 3, 0.3, false);
      break;
    }
    case 'web_cocoon':
      webCocoon(k, e, rnd, v === 1, e.ceilAt(x, z));
      break;
    case 'pickaxe': {
      const kk = k.at(0, 0.03, 0, 0, 1, 0, Math.PI / 2);
      kk.cyl(e.W, 0.022, 0.85, 0, 0, 0, { seg: 6, color: '#6a4a30' });
      kk.part(GEO.cone(6), e.b2.metal, 0, 0.42, 0.18, 0.03, 0.34, 0.04, { rx: Math.PI / 2 - 0.25, color: '#5a5654' });
      kk.part(GEO.cone(6), e.b2.metal, 0, 0.42, -0.14, 0.03, 0.26, 0.04, { rx: -Math.PI / 2 + 0.25, color: '#5a5654' });
      break;
    }
    case 'lantern_broken': {
      const kk = k.at(0, 0.12, 0, 0, 1, 0, Math.PI / 2 - 0.1);
      kk.cylB(e.b2.metal, 0.1, 0.05, 0, -0.14, 0, { seg: 4, color: '#2e2e30' });
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) kk.boxB(e.b2.metal, 0.02, 0.26, 0.02, sx * 0.07, -0.12, sz * 0.07, { color: '#2e2e30' });
      kk.cylB(e.b2.metal, 0.13, 0.12, 0, 0.13, 0, { seg: 4, top: 0.2, color: '#2e2e30' });
      for (let i = 0; i < 5; i++) k.box(e.b2.gloss, 0.05, 0.004, 0.04, (rnd() - 0.5) * 0.5, 0.005, (rnd() - 0.5) * 0.5, { color: '#c8d0c0', ry: rnd() * 3 });
      break;
    }
    case 'sleeping_fur':
      sleepingFur(k, e, rnd, v);
      break;
    case 'chains': {
      const M = e.b2.metal;
      k.part(GEO.torus(0.2, 4, 10), M, 0, 1.75, 0.03, 0.07, 0.07, 0.07, { color: '#3a3836' });
      k.boxB(M, 0.08, 0.12, 0.04, 0, 1.7, 0.0, { color: '#3a3836' });
      const n = v ? 7 : 9;
      for (let i = 0; i < n; i++) k.part(GEO.torus(0.3, 3, 8), M, 0, 1.66 - i * 0.075, 0.05, 0.04, 0.05, 0.04, { ry: (i % 2) * (Math.PI / 2), color: '#4a4846' });
      k.part(GEO.torus(0.22, 4, 12), M, 0, 1.66 - n * 0.075 - 0.08, 0.05, 0.08, 0.08, 0.08, { color: '#4a4846' });
      break;
    }
    case 'bucket': {
      k.geo(GEO.lathe('bucket', lp(0, 0, 0.14, 0, 0.17, 0.3, 0.16, 0.3, 0.13, 0.03, 0, 0.03), 12), e.W, 0, 0, 0, 1, 1, 1, { color: '#7a5a3a' });
      for (const y of [0.06, 0.24]) k.cyl(e.b2.metal, 0.15 + y * 0.09, 0.025, 0, y, 0, { seg: 12, open: true, color: '#3e3c3a' });
      k.part(GEO.torus(0.04, 3, 12, Math.PI), e.b2.metal, 0, 0.3, 0, 0.17, 0.17, 0.17, { color: '#3e3c3a' });
      break;
    }
    default:
      break;
  }
}
