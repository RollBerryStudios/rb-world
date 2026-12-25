import type { NavNodeDef, RegionDef } from '../data/types';
import type { Collider } from '../engine/types';
import type { CollisionWorld } from './collision';

/** Unsichtbarer Bereich für „Zuhause“-Knoten (entspricht `OFFSTAGE_AREA` in src/data/world). */
export const NAV_OFFSTAGE_AREA = 'offstage';

export interface NavGraphOptions {
  /** Maximale Länge automatischer Kanten innerhalb eines Bereichs (Standard 26 m) */
  maxLink?: number;
  /** Radius des überstrichenen Kreises für die Freiheitsprüfung (Standard 0.35 m) */
  radius?: number;
}

export interface NavEdge {
  to: string;
  cost: number;
  /** true = aus `links` (Tür/offstage), false = automatisch */
  explicit: boolean;
}

/** Collider, die einen Knoten selbst überlappen (Sitz am Tisch, Schlafplatz im Bett …), werden für
 *  dessen Kanten ignoriert – außer Gebäude und Wände (solche Knoten sind Datenfehler). */
const HARD_TAGS = new Set(['building', 'wall']);

/**
 * Navigationsgraph über alle Bereiche einer Region.
 * - Automatische Kanten innerhalb eines Bereichs, wenn Abstand ≤ maxLink und `segmentClear` (Kosten = Länge).
 * - Explizite `links` verbinden Bereiche (Türen, offstage) mit Kosten 1
 *   (liegen beide Knoten im selben, nicht-offstage Bereich: Kosten = Länge).
 * - Knoten im Bereich 'offstage' werden nur explizit verbunden.
 * Der Graph ist nach dem Konstruieren unveränderlich.
 */
export class NavGraph {
  readonly nodes: readonly NavNodeDef[];
  private readonly index = new Map<string, number>();
  private readonly adj: { to: number; cost: number; explicit: boolean }[][];
  private readonly byArea = new Map<string, number[]>();
  private readonly collisionByArea: (area: string) => CollisionWorld | null;
  private readonly radius: number;
  private readonly maxLink: number;
  /** Collider, die den jeweiligen Knoten überlappen (für Kanten ignoriert) */
  private readonly homeIgnore: (Set<Collider> | null)[];
  private comp: Int32Array | null = null;
  // A*-Arbeitsspeicher
  private readonly g: Float64Array;
  private readonly f: Float64Array;
  private readonly from: Int32Array;
  private readonly seen: Uint32Array;
  private readonly closed: Uint32Array;
  private gen = 0;
  private readonly heap: number[] = [];
  private readonly heapKeys: number[] = [];

  constructor(
    nodes: readonly NavNodeDef[],
    links: readonly (readonly [string, string])[],
    collisionByArea: (area: string) => CollisionWorld | null,
    opts?: NavGraphOptions,
  ) {
    this.collisionByArea = collisionByArea;
    this.maxLink = opts?.maxLink ?? 26;
    this.radius = opts?.radius ?? 0.35;
    const list: NavNodeDef[] = [];
    for (const n of nodes) {
      if (this.index.has(n.id)) continue; // doppelte IDs: erster gewinnt
      this.index.set(n.id, list.length);
      list.push(n);
    }
    this.nodes = list;
    const N = list.length;
    this.adj = Array.from({ length: N }, () => []);
    this.g = new Float64Array(N);
    this.f = new Float64Array(N);
    this.from = new Int32Array(N);
    this.seen = new Uint32Array(N);
    this.closed = new Uint32Array(N);
    this.homeIgnore = new Array(N).fill(null);

    for (let i = 0; i < N; i++) {
      const a = list[i].area;
      let arr = this.byArea.get(a);
      if (!arr) {
        arr = [];
        this.byArea.set(a, arr);
      }
      arr.push(i);
    }

    // automatische Kanten je Bereich
    const maxL2 = this.maxLink * this.maxLink;
    for (const [area, ids] of this.byArea) {
      if (area === NAV_OFFSTAGE_AREA) continue;
      const world = collisionByArea(area);
      if (world) for (const i of ids) this.homeIgnore[i] = this.overlapSet(world, list[i].pos[0], list[i].pos[1]);
      for (let p = 0; p < ids.length; p++) {
        const i = ids[p];
        const [ax, az] = list[i].pos;
        for (let q = p + 1; q < ids.length; q++) {
          const j = ids[q];
          const [bx, bz] = list[j].pos;
          const dx = bx - ax;
          const dz = bz - az;
          const d2 = dx * dx + dz * dz;
          if (d2 > maxL2) continue;
          if (world && !this.clearBetween(world, ax, az, bx, bz, this.homeIgnore[i], this.homeIgnore[j])) continue;
          const d = Math.sqrt(d2);
          this.addEdge(i, j, d, false);
        }
      }
    }

    // explizite Kanten
    for (const [a, b] of links) {
      const i = this.index.get(a);
      const j = this.index.get(b);
      if (i === undefined || j === undefined || i === j) continue;
      const na = list[i];
      const nb = list[j];
      const same = na.area === nb.area && na.area !== NAV_OFFSTAGE_AREA;
      const cost = same ? Math.max(1e-3, Math.hypot(nb.pos[0] - na.pos[0], nb.pos[1] - na.pos[1])) : 1;
      this.addEdge(i, j, cost, true);
    }
  }

  private overlapSet(world: CollisionWorld, x: number, z: number): Set<Collider> | null {
    let s: Set<Collider> | null = null;
    for (const c of world.query(x, z, this.radius - 1e-6)) {
      if (c.tag !== undefined && HARD_TAGS.has(c.tag)) continue;
      (s ??= new Set()).add(c);
    }
    return s;
  }

  /**
   * Freie Verbindung? Collider, die genau EINEN Endpunkt überlappen, werden ignoriert: bei konvexen Formen ist
   * die Überlappung entlang der Strecke ein einziges Intervall – die Strecke verlässt das Möbel und kehrt nie
   * zurück. Überlappen beide Endpunkte denselben Collider, liefe die Strecke durch ihn hindurch → blockiert.
   */
  private clearBetween(world: CollisionWorld, ax: number, az: number, bx: number, bz: number, ia: Set<Collider> | null, ib: Set<Collider> | null): boolean {
    let ignore: Set<Collider> | undefined;
    if (ia && ib) {
      ignore = new Set();
      for (const c of ia) if (!ib.has(c)) ignore.add(c);
      for (const c of ib) if (!ia.has(c)) ignore.add(c);
    } else ignore = ia ?? ib ?? undefined;
    return world.segmentClear(ax, az, bx, bz, this.radius, ignore && ignore.size ? { ignore } : undefined);
  }

  private addEdge(i: number, j: number, cost: number, explicit: boolean): void {
    const ai = this.adj[i];
    const existing = ai.find((e) => e.to === j);
    if (existing) {
      if (cost < existing.cost) {
        existing.cost = cost;
        const back = this.adj[j].find((e) => e.to === i);
        if (back) back.cost = cost;
      }
      existing.explicit ||= explicit;
      return;
    }
    ai.push({ to: j, cost, explicit });
    this.adj[j].push({ to: i, cost, explicit });
  }

  node(id: string): NavNodeDef | undefined {
    const i = this.index.get(id);
    return i === undefined ? undefined : this.nodes[i];
  }

  has(id: string): boolean {
    return this.index.has(id);
  }

  /** Nachbarn eines Knotens (leer bei unbekannter ID) */
  neighbors(id: string): NavEdge[] {
    const i = this.index.get(id);
    if (i === undefined) return [];
    return this.adj[i].map((e) => ({ to: this.nodes[e.to].id, cost: e.cost, explicit: e.explicit }));
  }

  /** Alle Kanten (jede einmal, a < b nach Index) */
  edges(): { a: string; b: string; cost: number; explicit: boolean }[] {
    const out: { a: string; b: string; cost: number; explicit: boolean }[] = [];
    for (let i = 0; i < this.adj.length; i++) {
      for (const e of this.adj[i]) if (e.to > i) out.push({ a: this.nodes[i].id, b: this.nodes[e.to].id, cost: e.cost, explicit: e.explicit });
    }
    return out;
  }

  /** Knoten eines Bereichs */
  nodesInArea(area: string): NavNodeDef[] {
    return (this.byArea.get(area) ?? []).map((i) => this.nodes[i]);
  }

  /**
   * Nächster Knoten im Bereich, zu dem eine freie Verbindung besteht (segmentClear mit `radius`);
   * gibt es keinen solchen unter den nächsten Kandidaten, den schlicht nächstgelegenen.
   */
  nearestNode(area: string, x: number, z: number): NavNodeDef | null {
    const ids = this.byArea.get(area);
    if (!ids || ids.length === 0) return null;
    const sorted = ids
      .map((i) => {
        const dx = this.nodes[i].pos[0] - x;
        const dz = this.nodes[i].pos[1] - z;
        return { i, d2: dx * dx + dz * dz };
      })
      .sort((a, b) => a.d2 - b.d2);
    const world = area === NAV_OFFSTAGE_AREA ? null : this.collisionByArea(area);
    if (!world) return this.nodes[sorted[0].i];
    const startIgnore = this.overlapSet(world, x, z);
    const limit = Math.min(sorted.length, 16);
    for (let k = 0; k < limit; k++) {
      const i = sorted[k].i;
      const n = this.nodes[i];
      if (this.clearBetween(world, x, z, n.pos[0], n.pos[1], startIgnore, this.homeIgnore[i])) return n;
    }
    return this.nodes[sorted[0].i];
  }

  /** Kürzester Pfad (A*) als Liste von Knoten-IDs inkl. Start und Ziel, oder null. */
  findPath(fromId: string, toId: string): string[] | null {
    const s = this.index.get(fromId);
    const t = this.index.get(toId);
    if (s === undefined || t === undefined) return null;
    if (s === t) return [fromId];
    const comp = this.components();
    if (comp[s] !== comp[t]) return null;

    const gen = ++this.gen;
    const nodes = this.nodes;
    const target = nodes[t];
    const tx = target.pos[0];
    const tz = target.pos[1];
    const tArea = target.area;
    const h = (i: number) => {
      const n = nodes[i];
      if (n.area !== tArea || tArea === NAV_OFFSTAGE_AREA) return 0;
      const dx = n.pos[0] - tx;
      const dz = n.pos[1] - tz;
      return Math.sqrt(dx * dx + dz * dz);
    };
    const g = this.g;
    const f = this.f;
    const from = this.from;
    const seen = this.seen;
    const closed = this.closed;
    const heap = this.heap;
    heap.length = 0;
    this.heapKeys.length = 0;

    seen[s] = gen;
    g[s] = 0;
    f[s] = h(s);
    from[s] = -1;
    this.push(s, f[s]);
    while (heap.length > 0) {
      const u = this.pop();
      if (closed[u] === gen) continue;
      closed[u] = gen;
      if (u === t) break;
      const gu = g[u];
      const edges = this.adj[u];
      for (let k = 0; k < edges.length; k++) {
        const e = edges[k];
        const v = e.to;
        const ng = gu + e.cost;
        if (seen[v] !== gen || ng < g[v] - 1e-12) {
          // Wiedereröffnen erlaubt: die Heuristik ist über Bereichsgrenzen (h = 0) nicht konsistent
          seen[v] = gen;
          closed[v] = 0;
          g[v] = ng;
          f[v] = ng + h(v);
          from[v] = u;
          this.push(v, f[v]);
        }
      }
    }
    if (closed[t] !== gen) return null;
    const path: string[] = [];
    for (let v = t; v !== -1; v = from[v]) path.push(nodes[v].id);
    path.reverse();
    return path;
  }

  /** Länge (Summe der Kantenkosten) eines Pfads; Infinity, wenn zwei Knoten nicht benachbart sind. */
  pathCost(path: readonly string[]): number {
    let sum = 0;
    for (let k = 0; k + 1 < path.length; k++) {
      const i = this.index.get(path[k]);
      const j = this.index.get(path[k + 1]);
      if (i === undefined || j === undefined) return Infinity;
      const e = this.adj[i].find((x) => x.to === j);
      if (!e) return Infinity;
      sum += e.cost;
    }
    return sum;
  }

  isConnected(a: string, b: string): boolean {
    const i = this.index.get(a);
    const j = this.index.get(b);
    if (i === undefined || j === undefined) return false;
    const comp = this.components();
    return comp[i] === comp[j];
  }

  /** Zusammenhangskomponente eines Knotens (−1 bei unbekannter ID) */
  componentOf(id: string): number {
    const i = this.index.get(id);
    return i === undefined ? -1 : this.components()[i];
  }

  private components(): Int32Array {
    if (this.comp) return this.comp;
    const N = this.nodes.length;
    const comp = new Int32Array(N).fill(-1);
    let c = 0;
    const stack: number[] = [];
    for (let i = 0; i < N; i++) {
      if (comp[i] !== -1) continue;
      comp[i] = c;
      stack.push(i);
      while (stack.length) {
        const u = stack.pop()!;
        for (const e of this.adj[u]) {
          if (comp[e.to] === -1) {
            comp[e.to] = c;
            stack.push(e.to);
          }
        }
      }
      c++;
    }
    this.comp = comp;
    return comp;
  }

  // ── binärer Min-Heap (Schlüssel beim Einfügen gespeichert; veraltete Einträge werden übersprungen) ──
  private push(i: number, key: number): void {
    const heap = this.heap;
    const keys = this.heapKeys;
    let k = heap.length;
    heap.push(i);
    keys.push(key);
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (keys[p] <= key) break;
      heap[k] = heap[p];
      keys[k] = keys[p];
      k = p;
    }
    heap[k] = i;
    keys[k] = key;
  }

  private pop(): number {
    const heap = this.heap;
    const keys = this.heapKeys;
    const top = heap[0];
    const last = heap.pop()!;
    const lastKey = keys.pop()!;
    const n = heap.length;
    if (n > 0) {
      let k = 0;
      for (;;) {
        let c = 2 * k + 1;
        if (c >= n) break;
        if (c + 1 < n && keys[c + 1] < keys[c]) c++;
        if (keys[c] >= lastKey) break;
        heap[k] = heap[c];
        keys[k] = keys[c];
        k = c;
      }
      heap[k] = last;
      keys[k] = lastKey;
    }
    return top;
  }
}

/** Komfort: Navigationsgraph einer Region (Knoten + explizite Links der Region). */
export function buildRegionNavGraph(region: RegionDef, collisionByArea: (area: string) => CollisionWorld | null, opts?: NavGraphOptions): NavGraph {
  return new NavGraph(region.navNodes, region.navLinks ?? [], collisionByArea, opts);
}
