import type { DungeonLayout, InteriorDef, Vec2 } from '../data/types';
import type { Collider, ColliderBox, ColliderCircle } from '../engine/types';
import type { CollisionWorld } from './collision';
import type { GridPathOptions } from './pathgrid';

/**
 * Reine (three.js-freie) Logik für Dungeons aus ASCII-Karten (`InteriorDef.dungeon`).
 *
 * Koordinaten wie bei allen Innenräumen: Kartenmitte = (0, 0), x nach Osten, z nach Süden.
 * Zeile 0 der Karte liegt im Norden (−z). Zelle (c, r) hat den Mittelpunkt
 * x = −W/2 + (c + 0.5)·cell, z = −D/2 + (r + 0.5)·cell.
 *
 * Zeichenlegende:
 *  - `#` Fels (massiv)
 *  - `^` Abgrund (nicht begehbar, tiefer Schacht), `-` Abgrund mit querliegendem Balken
 *  - `>` Ausgang hinter dem Eingangstor (nicht begehbar; kurzer Stollen ins Tageslicht)
 *  - begehbar: `.` Boden, `=` Gleis, `+` Stützbalken (Türstock quer zum Gang), `H` Gleis mit Stützbalken, `T` Wandfackel,
 *    `B` Kohlebecken, `m` Leuchtpilze, `w` Spinnennetze, `r` Geröll, `g` Goblin-Unrat,
 *    `s` Werksteinboden (Zwergenarbeit), `~` Pfütze, `E` Eingang (Portal hinter dem Tor),
 *    `O` / `W` Platz eines beweglichen Hindernisses (Felsbrocken / Mauer – Modell und Kollider
 *    kommen vom Sonderobjekt an dieser Stelle und werden über den Spielzustand geschaltet)
 */

export const DUNGEON_WALKABLE = '.=+HTBmwrgs~EOW';
export const DUNGEON_CHASM = '^-';
export const DUNGEON_EXIT = '>';

export type DungeonCellKind = 'rock' | 'floor' | 'chasm' | 'exit';

export interface DungeonGrid {
  readonly layout: DungeonLayout;
  readonly cols: number;
  readonly rows: number;
  readonly cell: number;
  /** Ausdehnung in Metern (X × Z) */
  readonly width: number;
  readonly depth: number;
  /** Zeichen der Zelle (außerhalb: '#') */
  at(c: number, r: number): string;
  kind(c: number, r: number): DungeonCellKind;
  walkable(c: number, r: number): boolean;
  /** Mittelpunkt der Zelle in lokalen Metern */
  center(c: number, r: number): Vec2;
  /** Zelle zu einem Punkt (auch außerhalb der Karte → Werte außerhalb des Bereichs) */
  cellOf(x: number, z: number): [number, number];
  /** Ist der Punkt in einer begehbaren Zelle? */
  walkableAt(x: number, z: number): boolean;
  /** Abstand (in Zellen, 8er-Nachbarschaft) jeder Zelle zur nächsten Felszelle; Index r·cols + c */
  readonly rockDistance: Float32Array;
}

const gridCache = new WeakMap<DungeonLayout, DungeonGrid>();

/** Parst eine Dungeon-Karte (gecacht je Layout-Objekt). Zeilen werden mit '#' auf gleiche Länge gebracht. */
export function parseDungeon(layout: DungeonLayout): DungeonGrid {
  const cached = gridCache.get(layout);
  if (cached) return cached;
  const rows = layout.map.length;
  const cols = layout.map.reduce((m, l) => Math.max(m, l.length), 0);
  const cell = layout.cell;
  const width = cols * cell;
  const depth = rows * cell;
  const chars = layout.map.map((l) => l.padEnd(cols, '#'));
  const at = (c: number, r: number) => (c < 0 || r < 0 || c >= cols || r >= rows ? '#' : chars[r][c]);
  const kind = (c: number, r: number): DungeonCellKind => {
    const ch = at(c, r);
    if (DUNGEON_WALKABLE.includes(ch)) return 'floor';
    if (DUNGEON_CHASM.includes(ch)) return 'chasm';
    if (ch === DUNGEON_EXIT) return 'exit';
    return 'rock';
  };
  const walkable = (c: number, r: number) => kind(c, r) === 'floor';
  const center = (c: number, r: number): Vec2 => [-width / 2 + (c + 0.5) * cell, -depth / 2 + (r + 0.5) * cell];
  const cellOf = (x: number, z: number): [number, number] => [Math.floor((x + width / 2) / cell), Math.floor((z + depth / 2) / cell)];

  // Abstandsfeld zur nächsten Felszelle (Chamfer-Distanz, zwei Durchläufe)
  const rockDistance = new Float32Array(cols * rows);
  const INF = 1e6;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) rockDistance[r * cols + c] = kind(c, r) === 'rock' ? 0 : INF;
  const D = (c: number, r: number) => (c < 0 || r < 0 || c >= cols || r >= rows ? 0 : rockDistance[r * cols + c]);
  const S2 = Math.SQRT2;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (rockDistance[i] === 0) continue;
      rockDistance[i] = Math.min(rockDistance[i], D(c - 1, r) + 1, D(c, r - 1) + 1, D(c - 1, r - 1) + S2, D(c + 1, r - 1) + S2);
    }
  }
  for (let r = rows - 1; r >= 0; r--) {
    for (let c = cols - 1; c >= 0; c--) {
      const i = r * cols + c;
      if (rockDistance[i] === 0) continue;
      rockDistance[i] = Math.min(rockDistance[i], D(c + 1, r) + 1, D(c, r + 1) + 1, D(c + 1, r + 1) + S2, D(c - 1, r + 1) + S2);
    }
  }

  const grid: DungeonGrid = {
    layout,
    cols,
    rows,
    cell,
    width,
    depth,
    at,
    kind,
    walkable,
    center,
    cellOf,
    walkableAt(x, z) {
      const [c, r] = cellOf(x, z);
      return walkable(c, r);
    },
    rockDistance,
  };
  gridCache.set(layout, grid);
  return grid;
}

// ───────────────────────────── Konturen (Marching Squares) ─────────────────────────────

/**
 * Geschlossene Umrisslinien der Region `open` (Abtastpunkte = Zellmittelpunkte, Schwelle mittig).
 * Ecken werden dadurch um 45° abgeschrägt. Jede Schleife ist so orientiert, dass die offene Seite
 * in Richtung der „Innennormalen“ `n = (dz, −dx)` liegt (siehe `inwardNormal`).
 * Diagonal sich berührende offene Zellen bleiben getrennt.
 */
export function dungeonContours(grid: DungeonGrid, open: (ch: string) => boolean): Vec2[][] {
  const { cols, rows } = grid;
  const S = (c: number, r: number) => (open(grid.at(c, r)) ? 1 : 0);
  // Punkte in doppelten Abtastkoordinaten (Abtastpunkt (c, r) → (2c, 2r))
  type P = [number, number];
  const segs: [P, P][] = [];
  for (let r = -1; r < rows; r++) {
    for (let c = -1; c < cols; c++) {
      const tl = S(c, r), tr = S(c + 1, r), br = S(c + 1, r + 1), bl = S(c, r + 1);
      const idx = tl * 8 + tr * 4 + br * 2 + bl;
      if (idx === 0 || idx === 15) continue;
      const top: P = [2 * c + 1, 2 * r];
      const right: P = [2 * c + 2, 2 * r + 1];
      const bottom: P = [2 * c + 1, 2 * r + 2];
      const left: P = [2 * c, 2 * r + 1];
      const add = (a: P, b: P) => segs.push([a, b]);
      switch (idx) {
        case 1: case 14: add(left, bottom); break;
        case 2: case 13: add(bottom, right); break;
        case 3: case 12: add(left, right); break;
        case 4: case 11: add(top, right); break;
        case 6: case 9: add(top, bottom); break;
        case 7: case 8: add(top, left); break;
        case 5: add(top, right); add(left, bottom); break; // Sattel: offene Ecken getrennt
        case 10: add(top, left); add(bottom, right); break;
      }
    }
  }
  // Orientierung: offene Seite in Richtung n = (dz, −dx)
  const oriented: [P, P][] = segs.map(([a, b]) => {
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    const mx = (a[0] + b[0]) / 4; // Mittelpunkt in Abtastkoordinaten
    const mz = (a[1] + b[1]) / 4;
    const tx = Math.round(mx + (dz / len) * 0.5);
    const tz = Math.round(mz + (-dx / len) * 0.5);
    return S(tx, tz) ? [a, b] : [b, a];
  });
  const key = (p: P) => (p[0] + 8) * 100000 + (p[1] + 8);
  const byStart = new Map<number, number>();
  oriented.forEach((s, i) => byStart.set(key(s[0]), i));
  const used = new Uint8Array(oriented.length);
  const loops: Vec2[][] = [];
  const toM = (p: P): Vec2 => [-grid.width / 2 + (p[0] / 2 + 0.5) * grid.cell, -grid.depth / 2 + (p[1] / 2 + 0.5) * grid.cell];
  for (let i = 0; i < oriented.length; i++) {
    if (used[i]) continue;
    const loop: Vec2[] = [];
    let j = i;
    for (let guard = 0; guard < oriented.length + 1; guard++) {
      if (used[j]) break;
      used[j] = 1;
      loop.push(toM(oriented[j][0]));
      const nx = byStart.get(key(oriented[j][1]));
      if (nx === undefined) break;
      j = nx;
    }
    if (loop.length >= 3) loops.push(loop);
  }
  return loops;
}

/** Innennormale (zur offenen Seite) einer Strecke a→b einer Kontur */
export function inwardNormal(a: Vec2, b: Vec2): Vec2 {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const l = Math.hypot(dx, dz) || 1;
  return [dz / l, -dx / l];
}

/** Fasst aufeinanderfolgende kollineare Punkte einer geschlossenen Schleife zusammen */
export function simplifyLoop(loop: Vec2[]): Vec2[] {
  const n = loop.length;
  if (n < 4) return loop.slice();
  const out: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const p = loop[(i + n - 1) % n];
    const q = loop[i];
    const s = loop[(i + 1) % n];
    const cross = (q[0] - p[0]) * (s[1] - q[1]) - (q[1] - p[1]) * (s[0] - q[0]);
    if (Math.abs(cross) > 1e-6) out.push(q);
  }
  return out.length >= 3 ? out : loop.slice();
}

// ───────────────────────────── Kollider ─────────────────────────────

/** Dicke der Fels-Kollider (nach außen in den Fels) */
const WALL_T = 0.8;

function sideBox(a: Vec2, b: Vec2, t: number, y0: number, y1: number, tag: string, blocksView: boolean, id?: string): ColliderBox {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.hypot(dx, dz);
  const n = inwardNormal(a, b);
  // Box liegt auf der geschlossenen Seite, Innenfläche genau auf der Linie
  const cx = (a[0] + b[0]) / 2 - n[0] * (t / 2);
  const cz = (a[1] + b[1]) / 2 - n[1] * (t / 2);
  const c: ColliderBox = { kind: 'box', x: cx, z: cz, hw: len / 2, hd: t / 2, rot: Math.atan2(-dz / len, dx / len), y0, y1, tag };
  if (!blocksView) c.blocksView = false;
  if (id) c.id = id;
  return c;
}

/** Positionen der Türstöcke (`+`): zwei Stempel an den Gangwänden und eine Kappe */
export interface DungeonSupport {
  /** Stempel (lokale Meter) */
  posts: Vec2[];
  /** Kappe von posts[0] nach posts[1] (bei zwei Stempeln) */
  axis: 'x' | 'z' | 'single';
}

/** Freie Strecke von der Zellmitte bis zur nächsten nicht begehbaren Zelle in Richtung (dc, dr) in Metern */
export function freeRun(grid: DungeonGrid, c: number, r: number, dc: number, dr: number, max = 12): number {
  let k = 0;
  while (k < max && grid.walkable(c + dc * (k + 1), r + dr * (k + 1))) k++;
  return (k + 0.5) * grid.cell;
}

/** Querspannweite durch einen Punkt: Endpunkte an den Gangwänden entlang der schmaleren Achse */
export function spanAcross(grid: DungeonGrid, x: number, z: number): { a: Vec2; b: Vec2; axis: 'x' | 'z' } {
  const [c, r] = grid.cellOf(x, z);
  const [cx, cz] = grid.center(c, r);
  const w = freeRun(grid, c, r, -1, 0);
  const e = freeRun(grid, c, r, 1, 0);
  const n = freeRun(grid, c, r, 0, -1);
  const s = freeRun(grid, c, r, 0, 1);
  if (w + e <= n + s) return { a: [cx - w, z], b: [cx + e, z], axis: 'x' };
  return { a: [x, cz - n], b: [x, cz + s], axis: 'z' };
}

/**
 * Türstöcke aller `+`/`H`-Zellen: quer zur schmaleren Gangrichtung zwei Stempel an den Gangwänden
 * (Spannweite bis 2 Zellen), in weiten Kammern ein einzelner Stempel mit Kappe.
 */
export function dungeonSupports(grid: DungeonGrid): DungeonSupport[] {
  const out: DungeonSupport[] = [];
  const inset = 0.16;
  const maxSpan = grid.cell * 2 + 0.1;
  for (let r = 0; r < grid.rows; r++) {
    for (let c = 0; c < grid.cols; c++) {
      const ch = grid.at(c, r);
      if (ch !== '+' && ch !== 'H') continue;
      const [x, z] = grid.center(c, r);
      const w = freeRun(grid, c, r, -1, 0);
      const e = freeRun(grid, c, r, 1, 0);
      const n = freeRun(grid, c, r, 0, -1);
      const s = freeRun(grid, c, r, 0, 1);
      if (w + e <= n + s && w + e <= maxSpan) out.push({ posts: [[x - w + inset, z], [x + e - inset, z]], axis: 'x' });
      else if (n + s < w + e && n + s <= maxSpan) out.push({ posts: [[x, z - n + inset], [x, z + s - inset]], axis: 'z' });
      else out.push({ posts: [[x, z]], axis: 'single' });
    }
  }
  return out;
}

/** Zellen eines Zeichens (lokale Mittelpunkte) */
export function cellsOf(grid: DungeonGrid, ch: string): { c: number; r: number; pos: Vec2 }[] {
  const out: { c: number; r: number; pos: Vec2 }[] = [];
  for (let r = 0; r < grid.rows; r++) for (let c = 0; c < grid.cols; c++) if (grid.at(c, r) === ch) out.push({ c, r, pos: grid.center(c, r) });
  return out;
}

/**
 * Statische Kollider der Dungeon-Karte (rein, von Builder, Navigation und Tests gemeinsam genutzt):
 * Felswände entlang der Kontur (zusammengefasste Strecken, tag 'wall', blockieren Sicht),
 * Abgrundkanten (tag 'chasm', niedrig, ohne Sichtblockade), Tor-Linie vor dem Ausgang (tag 'wall'),
 * Stempel der Türstöcke und Kohlebecken (tag 'furniture').
 */
export function dungeonColliders(interior: InteriorDef): Collider[] {
  const layout = interior.dungeon;
  if (!layout) return [];
  const grid = parseDungeon(layout);
  const H = Math.max(interior.height, layout.ceiling) + 3;
  const out: Collider[] = [];
  for (const loop of dungeonContours(grid, (ch) => ch !== '#')) {
    const pts = simplifyLoop(loop);
    for (let i = 0; i < pts.length; i++) out.push(sideBox(pts[i], pts[(i + 1) % pts.length], WALL_T, -1, H, 'wall', true));
  }
  for (const loop of dungeonContours(grid, (ch) => DUNGEON_CHASM.includes(ch))) {
    const pts = simplifyLoop(loop);
    // Box liegt im Abgrund (offene Seite der Kontur = Abgrund) → Normale umkehren
    for (let i = 0; i < pts.length; i++) out.push(sideBox(pts[(i + 1) % pts.length], pts[i], WALL_T, -12, 1.1, 'chasm', false));
  }
  // Tor-Linie zwischen begehbarer Zelle und Ausgang
  const h = grid.cell / 2;
  for (let r = 0; r < grid.rows; r++) {
    for (let c = 0; c < grid.cols; c++) {
      if (grid.kind(c, r) !== 'exit') continue;
      const [x, z] = grid.center(c, r);
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        if (!grid.walkable(c + dc, r + dr)) continue;
        const ex = x + dc * h;
        const ez = z + dr * h;
        const along: Vec2 = dc !== 0 ? [0, 1] : [1, 0];
        const a: Vec2 = [ex - along[0] * h, ez - along[1] * h];
        const b: Vec2 = [ex + along[0] * h, ez + along[1] * h];
        // Box auf der Ausgangsseite (n zeigt von der Kante in die Ausgangszelle)
        const n: Vec2 = [-dc, -dr];
        const t = 0.6;
        out.push({ kind: 'box', x: (a[0] + b[0]) / 2 + n[0] * (t / 2), z: (a[1] + b[1]) / 2 + n[1] * (t / 2), hw: dc !== 0 ? t / 2 : h + 0.3, hd: dc !== 0 ? h + 0.3 : t / 2, rot: 0, y0: -1, y1: H, tag: 'wall' });
      }
    }
  }
  for (const s of dungeonSupports(grid)) {
    for (const p of s.posts) out.push(circle(p[0], p[1], s.axis === 'single' ? 0.2 : 0.14, -0.2, H, 'furniture'));
  }
  for (const b of cellsOf(grid, 'B')) out.push(circle(b.pos[0], b.pos[1], 0.32, 0, 1.0, 'furniture'));
  return out;
}

function circle(x: number, z: number, r: number, y0: number, y1: number, tag: string): ColliderCircle {
  return { kind: 'circle', x, z, r, y0, y1, tag };
}

// ───────────────────────────── Geodätische Abstände (Lichter) ─────────────────────────────

/**
 * Wegabstand (Meter, 8er-Nachbarschaft) von einer Zelle zu allen übrigen über nicht-felsige Zellen
 * (Licht reicht auch über Abgründe). Felszellen: Infinity.
 */
/** Nächste begehbare Zelle zu (x, z) innerhalb von `maxRing` Zellen (für Punkte in/an der Felswand), sonst null */
export function nearestFloorCell(grid: DungeonGrid, x: number, z: number, maxRing = 2): [number, number] | null {
  const [c0, r0] = grid.cellOf(x, z);
  if (grid.walkable(c0, r0)) return [c0, r0];
  let best: [number, number] | null = null;
  let bd = Infinity;
  for (let dr = -maxRing; dr <= maxRing; dr++) {
    for (let dc = -maxRing; dc <= maxRing; dc++) {
      const c = c0 + dc;
      const r = r0 + dr;
      if (!grid.walkable(c, r)) continue;
      const [cx, cz] = grid.center(c, r);
      const d = (cx - x) ** 2 + (cz - z) ** 2;
      if (d < bd) {
        bd = d;
        best = [c, r];
      }
    }
  }
  return best;
}

export function geodesicDistances(grid: DungeonGrid, c0: number, r0: number, out?: Float32Array): Float32Array {
  const { cols, rows, cell } = grid;
  const N = cols * rows;
  const dist = out && out.length === N ? out : new Float32Array(N);
  dist.fill(Infinity);
  if (c0 < 0 || r0 < 0 || c0 >= cols || r0 >= rows || grid.kind(c0, r0) === 'rock') return dist;
  // Dijkstra mit einfachem Binärheap
  const heap: number[] = [];
  const keys: number[] = [];
  const push = (i: number, k: number) => {
    heap.push(i);
    keys.push(k);
    let j = heap.length - 1;
    while (j > 0) {
      const p = (j - 1) >> 1;
      if (keys[p] <= keys[j]) break;
      [heap[p], heap[j]] = [heap[j], heap[p]];
      [keys[p], keys[j]] = [keys[j], keys[p]];
      j = p;
    }
  };
  const pop = (): number => {
    const top = heap[0];
    const li = heap.pop()!;
    const lk = keys.pop()!;
    if (heap.length) {
      heap[0] = li;
      keys[0] = lk;
      let j = 0;
      for (;;) {
        const a = 2 * j + 1;
        const b = a + 1;
        let m = j;
        if (a < heap.length && keys[a] < keys[m]) m = a;
        if (b < heap.length && keys[b] < keys[m]) m = b;
        if (m === j) break;
        [heap[m], heap[j]] = [heap[j], heap[m]];
        [keys[m], keys[j]] = [keys[j], keys[m]];
        j = m;
      }
    }
    return top;
  };
  const start = r0 * cols + c0;
  dist[start] = 0;
  push(start, 0);
  const S2 = Math.SQRT2 * cell;
  while (heap.length) {
    const i = pop();
    const d = dist[i];
    const c = i % cols;
    const r = (i - c) / cols;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (!dc && !dr) continue;
        const nc = c + dc;
        const nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
        if (grid.kind(nc, nr) === 'rock') continue;
        // keine Diagonale an Felsecken vorbei
        if (dc && dr && (grid.kind(c + dc, r) === 'rock' || grid.kind(c, r + dr) === 'rock')) continue;
        const nd = d + (dc && dr ? S2 : cell);
        const ni = nr * cols + nc;
        if (nd < dist[ni]) {
          dist[ni] = nd;
          push(ni, nd);
        }
      }
    }
  }
  return dist;
}

/** Zusammenhangskomponenten der begehbaren Zellen (4er-Nachbarschaft); −1 = nicht begehbar */
export function walkableComponents(grid: DungeonGrid): { labels: Int32Array; count: number } {
  const { cols, rows } = grid;
  const labels = new Int32Array(cols * rows).fill(-1);
  let count = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!grid.walkable(c, r) || labels[r * cols + c] >= 0) continue;
      const stack = [r * cols + c];
      labels[r * cols + c] = count;
      while (stack.length) {
        const i = stack.pop()!;
        const cc = i % cols;
        const rr = (i - cc) / cols;
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const nc = cc + dc;
          const nr = rr + dr;
          if (!grid.walkable(nc, nr)) continue;
          const ni = nr * cols + nc;
          if (labels[ni] >= 0) continue;
          labels[ni] = count;
          stack.push(ni);
        }
      }
      count++;
    }
  }
  return { labels, count };
}

// ───────────────────────────── Wegsuche ─────────────────────────────

/**
 * Rasteroptionen für `GridPathfinder` im Dungeon: Raster 1 m, so ausgerichtet, dass die Zellmitten
 * (Gangmitten) Rasterpunkte sind. Frei = begehbare Zelle und Kreis ohne Kollision.
 */
export function dungeonPathOptions(grid: DungeonGrid, world: CollisionWorld, radius: number): GridPathOptions {
  const step = grid.cell / 2;
  return {
    minX: -grid.width / 2 - step / 2,
    minZ: -grid.depth / 2 - step / 2,
    maxX: grid.width / 2 + step / 2,
    maxZ: grid.depth / 2 + step / 2,
    step,
    free: (x, z) => grid.walkableAt(x, z) && !world.circleOverlaps(x, z, radius),
    clear: (ax, az, bx, bz) => world.segmentClear(ax, az, bx, bz, radius),
  };
}

/**
 * Abstand (Meter) eines Punktes zur nächsten Felsoberfläche, bilinear aus dem Zell-Abstandsfeld
 * (0 an der Wandlinie, Gangmitte eines 1-Zellen-Gangs ≈ halbe Zellbreite). Für Deckenhöhe, Bodenrand u. Ä.
 */
export function wallDistanceAt(grid: DungeonGrid, x: number, z: number): number {
  const fx = (x + grid.width / 2) / grid.cell - 0.5;
  const fz = (z + grid.depth / 2) / grid.cell - 0.5;
  const c0 = Math.floor(fx);
  const r0 = Math.floor(fz);
  const tx = fx - c0;
  const tz = fz - r0;
  const D = (c: number, r: number) => (c < 0 || r < 0 || c >= grid.cols || r >= grid.rows ? 0 : grid.rockDistance[r * grid.cols + c]);
  const d = D(c0, r0) * (1 - tx) * (1 - tz) + D(c0 + 1, r0) * tx * (1 - tz) + D(c0, r0 + 1) * (1 - tx) * tz + D(c0 + 1, r0 + 1) * tx * tz;
  return Math.max(0, (d - 0.5) * grid.cell);
}

/** Name der Zone (DungeonLayout.zones) an einer lokalen Position oder null – für HUD/Karte */
export function dungeonZoneAt(layout: DungeonLayout, x: number, z: number): string | null {
  const grid = parseDungeon(layout);
  const [c, r] = grid.cellOf(x, z);
  for (const zone of layout.zones ?? []) {
    const [x0, z0, x1, z1] = zone.rect;
    if (c >= x0 && c <= x1 && r >= z0 && r <= z1) return zone.name;
  }
  return null;
}

/** Undurchsichtig-Karte im Viertelraster: Fels, der ringsum ≥ 0,3 Zellen tief ist (die Wände runden Ecken ab) */
const opaqueCache = new WeakMap<DungeonGrid, Uint8Array>();
function opaqueMap(grid: DungeonGrid): Uint8Array {
  let m = opaqueCache.get(grid);
  if (m) return m;
  const w = grid.cols * 4, h = grid.rows * 4, rock = (x: number, y: number): boolean => grid.kind(Math.floor(x), Math.floor(y)) === 'rock';
  m = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = (i + 0.5) / 4, y = (j + 0.5) / 4, d = 0.3;
    if (rock(x, y) && rock(x - d, y) && rock(x + d, y) && rock(x, y - d) && rock(x, y + d) && rock(x - d, y - d) && rock(x + d, y - d) && rock(x - d, y + d) && rock(x + d, y + d)) m[j * w + i] = 1;
  }
  opaqueCache.set(grid, m);
  return m;
}

/**
 * Welche Zellen sind von (x, z) aus einsehbar? Strahlen über das Raster, Fels hält sie auf. Bewusst großzügig:
 * Strahlen auch von vier Punkten 0,8 m um die Kamera (Bewegung bis zur nächsten Berechnung), abgerundete Ecken gelten
 * als offen, und jede getroffene Zelle zählt samt Nachbarn. Rückgabe false: Kamera steckt im Fels, keine Aussage möglich.
 */
export function dungeonSight(grid: DungeonGrid, x: number, z: number, out: Uint8Array): boolean {
  const { cols, rows } = grid, cell = grid.layout.cell, w = cols * 4, h = rows * 4, opaque = opaqueMap(grid), RAYS = 720;
  const hit = new Uint8Array(cols * rows);
  let any = false;
  for (let k = 0; k < 5; k++) {
    // Rasterkoordinaten in Viertelzellen
    const px = ((x + (k ? Math.cos(k * 1.5708) * 0.8 : 0) + grid.width / 2) / cell) * 4, pz = ((z + (k ? Math.sin(k * 1.5708) * 0.8 : 0) + grid.depth / 2) / cell) * 4;
    if (px < 0 || pz < 0 || px >= w || pz >= h || grid.kind(Math.floor(px / 4), Math.floor(pz / 4)) === 'rock') continue;
    any = true;
    for (let a = 0; a < RAYS; a++) {
      const dx = Math.cos((a / RAYS) * Math.PI * 2) * 0.9, dz = Math.sin((a / RAYS) * Math.PI * 2) * 0.9;
      for (let cx = px, cz = pz; cx >= 0 && cz >= 0 && cx < w && cz < h; cx += dx, cz += dz) {
        const i = cx | 0, j = cz | 0;
        if (opaque[j * w + i]) break;
        hit[(j >> 2) * cols + (i >> 2)] = 1;
      }
    }
  }
  out.fill(0);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (hit[r * cols + c]) {
    for (let j = Math.max(0, r - 1); j <= Math.min(rows - 1, r + 1); j++) for (let i = Math.max(0, c - 1); i <= Math.min(cols - 1, c + 1); i++) out[j * cols + i] = 1;
  }
  return any;
}
