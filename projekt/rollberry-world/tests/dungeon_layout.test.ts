import { describe, expect, it } from 'vitest';
import type { Vec2 } from '../src/data/types';
import { MINE, mineCell } from '../src/data/world/eichenfurt/mine';
import { CollisionWorld } from '../src/world/collision';
import {
  DUNGEON_CHASM,
  DUNGEON_EXIT,
  DUNGEON_WALKABLE,
  cellsOf,
  dungeonColliders,
  dungeonContours,
  dungeonSupports,
  geodesicDistances,
  nearestFloorCell,
  parseDungeon,
  spanAcross,
  walkableComponents,
} from '../src/world/dungeon';
import { findGridPath, pathLength } from '../src/world/pathgrid';
import { dungeonPathOptions } from '../src/world/dungeon';
import { interiorColliders } from '../src/world/footprints';

const layout = MINE.dungeon!;
const grid = parseDungeon(layout);
const walls = new CollisionWorld(dungeonColliders(MINE));
const LEGEND = DUNGEON_WALKABLE + DUNGEON_CHASM + DUNGEON_EXIT + '#';

/** Wegsuche wie im Spiel (AreaRuntime.findPath): begehbare Zelle + kreisfreier Punkt, gerade Strecken per segmentClear */
function pathIn(world: CollisionWorld, from: Vec2, to: Vec2, r = 0.35): Vec2[] | null {
  return findGridPath(from, to, dungeonPathOptions(grid, world, r));
}

describe('Silberstollen – ASCII-Karte', () => {
  it('hat die Spezifikationsgröße (Zelle 2 m, ca. 70 × 50 m) und nur Zeichen der Legende', () => {
    expect(layout.cell).toBe(2);
    expect(grid.cols).toBe(35);
    expect(grid.rows).toBe(25);
    expect(MINE.size).toEqual([grid.width, grid.depth]);
    expect(MINE.walls).toBe('cave');
    expect(MINE.floor).toBe('dirt');
    expect(MINE.ambient).toBe('mine');
    expect(layout.ceiling).toBeCloseTo(3.2, 5);
    for (const row of layout.map) {
      expect(row.length).toBe(grid.cols);
      for (const ch of row) expect(LEGEND.includes(ch), `Zeichen ${ch}`).toBe(true);
    }
  });

  it('Rand der Karte ist geschlossen (außer dem Ausgang hinter dem Tor)', () => {
    for (let c = 0; c < grid.cols; c++) {
      expect(grid.walkable(c, 0)).toBe(false);
      expect(grid.walkable(c, grid.rows - 1)).toBe(false);
    }
    for (let r = 0; r < grid.rows; r++) {
      expect(grid.walkable(0, r) && grid.at(0, r) !== 'm').toBe(false);
      expect(grid.walkable(grid.cols - 1, r)).toBe(false);
    }
    const exits = cellsOf(grid, '>');
    expect(exits.length).toBe(1);
    const e = cellsOf(grid, 'E');
    expect(e.length).toBe(1);
    expect(Math.abs(e[0].c - exits[0].c) + Math.abs(e[0].r - exits[0].r)).toBe(1);
  });

  it('alle begehbaren Zellen hängen zusammen (4er-Nachbarschaft), keine reinen Diagonalkontakte', () => {
    const { count } = walkableComponents(grid);
    expect(count).toBe(1);
    const diag: string[] = [];
    for (let r = 0; r < grid.rows - 1; r++) {
      for (let c = 0; c < grid.cols - 1; c++) {
        const a = grid.walkable(c, r), b = grid.walkable(c + 1, r), d = grid.walkable(c, r + 1), e = grid.walkable(c + 1, r + 1);
        if ((a && e && !b && !d) || (b && d && !a && !e)) diag.push(`${c},${r}`);
      }
    }
    expect(diag).toEqual([]);
  });

  it('elf Zonen aus der Spezifikation, jede mit begehbaren Zellen', () => {
    const names = (layout.zones ?? []).map((z) => z.name);
    expect(names).toEqual([
      'Eingangsstollen', 'Kreuzung', 'Spinnenhöhle', 'Schmaler Grat', 'Wachstube', 'Gefangenenzellen', 'Goblinbau',
      'Eingestürzter Stollen', 'Schatzkammer der Zwerge', 'Krummzahns Halle', 'Brüchiger Gang',
    ]);
    for (const z of layout.zones ?? []) {
      const [x0, z0, x1, z1] = z.rect;
      expect(x0 >= 0 && z0 >= 0 && x1 < grid.cols && z1 < grid.rows && x0 <= x1 && z0 <= z1, z.name).toBe(true);
      let n = 0;
      for (let r = z0; r <= z1; r++) for (let c = x0; c <= x1; c++) if (grid.walkable(c, r)) n++;
      expect(n, z.name).toBeGreaterThan(1);
    }
  });

  it('glaubwürdige Höhle: Kammern unterschiedlicher Größe, unregelmäßige Ränder, Pfeiler', () => {
    // viele Konturknicke (keine Rechteckräume) und mehrere freistehende Felspfeiler
    const loops = dungeonContours(grid, (ch) => ch !== '#');
    const corners = loops.reduce((n, l) => n + l.length, 0);
    expect(corners).toBeGreaterThan(300);
    expect(loops.length).toBeGreaterThanOrEqual(4); // Außenkontur + Pfeiler
    // Zonen unterschiedlich groß
    const sizes = (layout.zones ?? []).map((z) => {
      const [x0, z0, x1, z1] = z.rect;
      let n = 0;
      for (let r = z0; r <= z1; r++) for (let c = x0; c <= x1; c++) if (grid.walkable(c, r)) n++;
      return n;
    });
    expect(Math.max(...sizes)).toBeGreaterThan(Math.min(...sizes) * 5);
    // Stützbalken in Gängen, Lichtanker verteilt
    expect(dungeonSupports(grid).length).toBeGreaterThanOrEqual(5);
    expect(cellsOf(grid, 'T').length + cellsOf(grid, 'B').length + cellsOf(grid, 'm').length).toBeGreaterThanOrEqual(20);
  });
});

describe('Silberstollen – Kollider aus der Karte', () => {
  it('Konturen sind geschlossen und abgeschrägt (45°-Ecken)', () => {
    const loops = dungeonContours(grid, (ch) => ch !== '#');
    let diagonal = 0;
    for (const l of loops) {
      for (let i = 0; i < l.length; i++) {
        const a = l[i];
        const b = l[(i + 1) % l.length];
        const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
        // Kantenmitte → Kantenmitte: gerade 1 Zelle (2 m) oder Abschrägung (√2 m)
        expect(Math.abs(d - grid.cell) < 1e-6 || Math.abs(d - grid.cell / Math.SQRT2) < 1e-6, `${d}`).toBe(true);
        if (Math.abs(b[0] - a[0]) > 1e-6 && Math.abs(b[1] - a[1]) > 1e-6) diagonal++;
      }
    }
    expect(diagonal).toBeGreaterThan(40);
  });

  it('Zellmitten aller begehbaren Zellen sind frei (r = 0.5), Mitten angrenzender Felszellen blockiert', () => {
    const blocked: string[] = [];
    for (let r = 0; r < grid.rows; r++) {
      for (let c = 0; c < grid.cols; c++) {
        const [x, z] = grid.center(c, r);
        const ch = grid.at(c, r);
        if (grid.walkable(c, r)) {
          if (ch === 'B' || (ch === '+' && dungeonSupports(grid).some((s) => s.axis === 'single' && Math.hypot(s.posts[0][0] - x, s.posts[0][1] - z) < 0.1))) continue;
          if (walls.circleOverlaps(x, z, 0.5)) blocked.push(`${c},${r} ${ch}`);
        } else if (ch === '#' || DUNGEON_CHASM.includes(ch)) {
          // 0.3 m hinter der Kante zu jeder begehbaren Nachbarzelle liegt ein Kollider
          for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            if (!grid.walkable(c + dc, r + dr)) continue;
            const px = x + dc * (grid.cell / 2 - 0.3);
            const pz = z + dr * (grid.cell / 2 - 0.3);
            expect(walls.circleOverlaps(px, pz, 0.05), `${c},${r} ${ch}`).toBe(true);
          }
        }
      }
    }
    expect(blocked).toEqual([]);
  });

  it('Felswände blockieren die Sicht, Abgrundkanten nicht; Tor-Linie vor dem Ausgang blockiert', () => {
    const wallCols = walls.colliders.filter((c) => c.tag === 'wall');
    const chasm = walls.colliders.filter((c) => c.tag === 'chasm');
    expect(wallCols.length).toBeGreaterThan(60);
    expect(wallCols.length).toBeLessThan(600); // zusammengefasste Strecken statt Zellwürfel
    expect(chasm.length).toBeGreaterThan(4);
    expect(chasm.every((c) => c.blocksView === false)).toBe(true);
    // Blick von der Kreuzung nach Norden in den Fels
    const [jx, jz] = mineCell(12, 12);
    expect(walls.raycast([jx, 1.5, jz], [0, 0, -1], 10)).toBeCloseTo(grid.cell / 2, 5);
    // Blick über den Abgrund frei (Landung → Sims)
    const [lx, lz] = mineCell(19, 13);
    expect(walls.raycast([lx, 1.5, lz], [1, 0, 0], 6)).toBe(Infinity);
    // aber nicht begehbar
    expect(walls.segmentClear(lx, lz, lx + 6, lz, 0.3)).toBe(false);
    // Tor: vom Eingang nach Süden blockiert
    const e = cellsOf(grid, 'E')[0].pos;
    expect(walls.segmentClear(e[0], e[1], e[0], e[1] + 3, 0.3)).toBe(false);
  });

  it('spanAcross findet die Gangbreite an Engstellen', () => {
    const s = spanAcross(grid, ...mineCell(9, 13, 1, 0));
    expect(s.axis).toBe('z');
    expect(Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1])).toBeCloseTo(2, 5);
  });
});

describe('Silberstollen – Wegsuche (Raster-A*)', () => {
  const world = new CollisionWorld(interiorColliders(MINE));
  const entry = cellsOf(grid, 'E')[0].pos;

  it('vom Eingang zur Halle: Weg existiert, Wegpunkte sind gerade freie Strecken', () => {
    const hall = mineCell(30, 13);
    const p = pathIn(world, entry, hall);
    expect(p).not.toBeNull();
    let prev = entry;
    for (const q of p!) {
      expect(world.segmentClear(prev[0], prev[1], q[0], q[1], 0.35), `${prev} → ${q}`).toBe(true);
      prev = q;
    }
    expect(p![p!.length - 1]).toEqual(hall);
    const len = pathLength(entry, p!);
    expect(len).toBeGreaterThan(Math.hypot(hall[0] - entry[0], hall[1] - entry[1]));
    expect(p!.length).toBeLessThan(40); // geglättet
  });

  it('der Abgrund zwingt zum Umweg (Balken ist nur eine Abkürzung per Probe)', () => {
    const near = mineCell(19, 13);
    const far = mineCell(22, 13);
    const p = pathIn(world, near, far);
    expect(p).not.toBeNull();
    expect(pathLength(near, p!)).toBeGreaterThan(40);
  });

  it('große Kreaturen (r = 0.9) kommen in die Halle, aber Durchgänge bleiben für r = 0.35 offen', () => {
    expect(pathIn(world, mineCell(27, 13), mineCell(31, 11), 0.9)).not.toBeNull();
    expect(pathIn(world, mineCell(4, 12), mineCell(5, 16), 0.9)).not.toBeNull();
    expect(pathIn(world, entry, mineCell(4, 3), 0.35)).not.toBeNull();
  });

  it('schaltbare Hindernisse (Felsbrocken, Mauer) sperren die Schatzkammer, bis sie entfernt sind', () => {
    const blockers = new CollisionWorld([
      ...interiorColliders(MINE),
      { kind: 'box', x: mineCell(18, 20)[0], z: mineCell(18, 20)[1], hw: 0.9, hd: 1.2, rot: 0, y0: 0, y1: 2, id: 'chk.mine_boulder' },
      { kind: 'box', x: mineCell(27, 20)[0], z: mineCell(27, 20)[1], hw: 0.3, hd: 1.3, rot: 0, y0: 0, y1: 3, id: 'chk.mine_loose_stones' },
    ]);
    const vault = mineCell(30, 20);
    expect(pathIn(blockers, entry, vault)).toBeNull();
    blockers.setEnabled('chk.mine_boulder', false);
    expect(pathIn(blockers, entry, mineCell(24, 20))).not.toBeNull();
    expect(pathIn(blockers, entry, vault)).toBeNull();
    blockers.setEnabled('chk.mine_loose_stones', false);
    expect(pathIn(blockers, entry, vault)).not.toBeNull();
    blockers.setEnabled('chk.mine_boulder', true);
    expect(pathIn(blockers, entry, vault)).toBeNull();
  });

  it('Ziel blockiert → nächster freier Punkt; Start = Ziel → leerer Weg; schnell', () => {
    const rock = mineCell(10, 10); // Fels
    const p = pathIn(world, entry, rock);
    expect(p === null || grid.walkableAt(...p[p.length - 1])).toBe(true);
    expect(pathIn(world, entry, entry)).toEqual([]);
    const t0 = performance.now();
    for (let i = 0; i < 20; i++) pathIn(world, entry, mineCell(30, 13));
    expect((performance.now() - t0) / 20).toBeLessThan(25);
  });

  it('geodätische Abstände: Licht hinter dem Fels ist „weit weg“', () => {
    const [c, r] = [14, 13];
    const d = geodesicDistances(grid, c, r);
    // Spinnenhöhle (direkt erreichbar) vs. Wachstube (hinter Fels, aber nah)
    const guard = d[3 * grid.cols + 14];
    const euclid = Math.hypot(...([0, 10 * grid.cell] as const));
    expect(guard).toBeGreaterThanOrEqual(euclid - 1e-6);
    expect(d[13 * grid.cols + 10]).toBeCloseTo(4 * grid.cell, 5);
    expect(d[0]).toBe(Infinity);
  });

  it('nächste begehbare Zelle für Punkte im Fels (Lichtfilter, Kamera)', () => {
    const [x, z] = mineCell(14, 13);
    expect(nearestFloorCell(grid, x, z)).toEqual([14, 13]);
    // Schatzkammer: Punkt in der Felswand östlich (Zelle 33,20) → Kammerboden (32,20)
    const [wx, wz] = mineCell(33, 20, -0.6, 0);
    expect(nearestFloorCell(grid, wx, wz)).toEqual([32, 20]);
    expect(nearestFloorCell(grid, ...mineCell(0, 0), 1)).toBeNull();
  });
});
