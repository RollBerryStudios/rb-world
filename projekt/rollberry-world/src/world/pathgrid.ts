import type { Vec2 } from '../data/types';

/**
 * Raster-A* mit Glättung (reine Logik, ohne three.js) für die Wegsuche von Kreaturen in einem Bereich.
 * Begehbarkeit der Rasterpunkte und Freiheit der Kanten werden erst bei Bedarf ausgewertet und für
 * spätere Suchen zwischengespeichert (eine Instanz je Kreaturradius und Kollisionsstand verwenden).
 */
export interface GridPathOptions {
  /** Rasterausschnitt (Weltmeter); Rasterpunkte liegen bei minX + (i + 0.5)·step */
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
  /** Rasterabstand in Metern */
  step: number;
  /** Ist ein Kreis an (x, z) frei (begehbar, keine Kollision)? */
  free(x: number, z: number): boolean;
  /** Ist die gerade Strecke a→b frei? (Kanten des Rasters und Glättung) */
  clear(ax: number, az: number, bx: number, bz: number): boolean;
}

export interface FindPathOptions {
  /** Abbruch nach so vielen expandierten Knoten (Standard 40 000) */
  maxExpand?: number;
  /** Suchradius (m), falls Start oder Ziel blockiert sind (Standard 3) */
  snapRadius?: number;
}

const DIRS: readonly [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
/** Gegenrichtung je Richtungsindex */
const OPP = [1, 0, 3, 2, 5, 4, 7, 6];

export class GridPathfinder {
  readonly nx: number;
  readonly nz: number;
  private readonly state: Int8Array; // 0 unbekannt, 1 frei, 2 blockiert
  /** je Knoten: Bit d = Kante in Richtung d geprüft, Bit d+8 = Kante frei */
  private readonly edges: Uint16Array;
  private g: Float32Array;
  private came: Int32Array;
  private seen: Uint32Array;
  private closed: Uint32Array;
  private gen = 0;

  constructor(readonly o: GridPathOptions) {
    this.nx = Math.max(1, Math.ceil((o.maxX - o.minX) / o.step));
    this.nz = Math.max(1, Math.ceil((o.maxZ - o.minZ) / o.step));
    const N = this.nx * this.nz;
    this.state = new Int8Array(N);
    this.edges = new Uint16Array(N);
    this.g = new Float32Array(N);
    this.came = new Int32Array(N);
    this.seen = new Uint32Array(N);
    this.closed = new Uint32Array(N);
  }

  private cx(i: number): number {
    return this.o.minX + ((i % this.nx) + 0.5) * this.o.step;
  }

  private cz(i: number): number {
    return this.o.minZ + (Math.floor(i / this.nx) + 0.5) * this.o.step;
  }

  private isFree(i: number): boolean {
    let s = this.state[i];
    if (s === 0) {
      s = this.o.free(this.cx(i), this.cz(i)) ? 1 : 2;
      this.state[i] = s;
    }
    return s === 1;
  }

  private edgeClear(i: number, d: number, j: number): boolean {
    const e = this.edges[i];
    if (e & (1 << d)) return (e & (1 << (d + 8))) !== 0;
    const ok = this.o.clear(this.cx(i), this.cz(i), this.cx(j), this.cz(j));
    const bits = (1 << d) | (ok ? 1 << (d + 8) : 0);
    this.edges[i] |= bits;
    const od = OPP[d];
    this.edges[j] |= (1 << od) | (ok ? 1 << (od + 8) : 0);
    return ok;
  }

  private indexOf(x: number, z: number): number {
    const ix = Math.floor((x - this.o.minX) / this.o.step);
    const iz = Math.floor((z - this.o.minZ) / this.o.step);
    if (ix < 0 || iz < 0 || ix >= this.nx || iz >= this.nz) return -1;
    return iz * this.nx + ix;
  }

  /** Nächster freier Rasterpunkt zu (x, z) innerhalb von `radius` Metern (−1, falls keiner) */
  private snap(x: number, z: number, radius: number): number {
    const i0 = this.indexOf(x, z);
    if (i0 >= 0 && this.isFree(i0)) return i0;
    const step = this.o.step;
    const rMax = Math.ceil(radius / step);
    const ix0 = Math.floor((x - this.o.minX) / step);
    const iz0 = Math.floor((z - this.o.minZ) / step);
    let best = -1;
    let bestD = Infinity;
    for (let rr = 1; rr <= rMax && best < 0; rr++) {
      for (let dz = -rr; dz <= rr; dz++) {
        for (let dx = -rr; dx <= rr; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== rr) continue;
          const ix = ix0 + dx;
          const iz = iz0 + dz;
          if (ix < 0 || iz < 0 || ix >= this.nx || iz >= this.nz) continue;
          const i = iz * this.nx + ix;
          if (!this.isFree(i)) continue;
          const d = Math.hypot(this.cx(i) - x, this.cz(i) - z);
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        }
      }
    }
    return best;
  }

  /**
   * Weg von `from` nach `to`. Ergebnis: Wegpunkte OHNE Startpunkt; letzter Punkt = Ziel bzw. der nächste
   * freie Rasterpunkt am Ziel, falls das Ziel selbst blockiert ist. `null`, wenn es keinen Weg gibt.
   * Start = Ziel → [].
   */
  find(from: Vec2, to: Vec2, opts: FindPathOptions = {}): Vec2[] | null {
    if (Math.hypot(to[0] - from[0], to[1] - from[1]) < 1e-6) return [];
    const snapR = opts.snapRadius ?? 3;
    // direkte Linie zuerst (häufiger Fall im offenen Gelände)
    const tExact = this.indexOf(to[0], to[1]);
    const exactFree = tExact >= 0 && this.isFree(tExact) && this.o.free(to[0], to[1]);
    if (exactFree && this.o.clear(from[0], from[1], to[0], to[1])) return [[to[0], to[1]]];
    const s = this.snap(from[0], from[1], snapR);
    const t = exactFree ? tExact : this.snap(to[0], to[1], snapR);
    if (s < 0 || t < 0) return null;
    const cells = this.search(s, t, opts.maxExpand ?? 40000);
    if (!cells) return null;
    const pts: Vec2[] = cells.map((i) => [this.cx(i), this.cz(i)]);
    // Start = echte Position (falls sie frei ist), Ziel = echtes Ziel (falls frei)
    if (this.o.free(from[0], from[1]) && (pts.length < 2 || this.o.clear(from[0], from[1], pts[1][0], pts[1][1]))) pts[0] = [from[0], from[1]];
    else pts.unshift([from[0], from[1]]);
    if (exactFree) {
      const last = pts[pts.length - 1];
      if (this.o.clear(last[0], last[1], to[0], to[1])) pts[pts.length - 1] = [to[0], to[1]];
      else pts.push([to[0], to[1]]);
    }
    // Glättung: von jedem Ankerpunkt so weit wie möglich geradeaus
    const out: Vec2[] = [];
    let a = 0;
    while (a < pts.length - 1) {
      let b = pts.length - 1;
      while (b > a + 1 && !this.o.clear(pts[a][0], pts[a][1], pts[b][0], pts[b][1])) b--;
      out.push(pts[b]);
      a = b;
    }
    return out;
  }

  private search(s: number, t: number, maxExpand: number): number[] | null {
    if (s === t) return [s];
    const gen = ++this.gen;
    const { g, came, seen, closed } = this;
    const heap: number[] = [];
    const keys: number[] = [];
    const tx = this.cx(t);
    const tz = this.cz(t);
    const h = (i: number) => {
      const dx = Math.abs(this.cx(i) - tx);
      const dz = Math.abs(this.cz(i) - tz);
      return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
    };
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
    const pop = () => {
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
    seen[s] = gen;
    g[s] = 0;
    came[s] = -1;
    push(s, h(s));
    const step = this.o.step;
    const D = step * Math.SQRT2;
    let expanded = 0;
    while (heap.length) {
      const i = pop();
      if (closed[i] === gen) continue;
      closed[i] = gen;
      if (i === t) {
        const out: number[] = [];
        for (let k = t; k >= 0; k = came[k]) out.push(k);
        return out.reverse();
      }
      if (++expanded > maxExpand) return null;
      const ix = i % this.nx;
      const iz = (i - ix) / this.nx;
      for (let d = 0; d < 8; d++) {
        const [dx, dz] = DIRS[d];
        const jx = ix + dx;
        const jz = iz + dz;
        if (jx < 0 || jz < 0 || jx >= this.nx || jz >= this.nz) continue;
        const j = jz * this.nx + jx;
        if (closed[j] === gen || !this.isFree(j)) continue;
        if (dx && dz && (!this.isFree(iz * this.nx + jx) || !this.isFree(jz * this.nx + ix))) continue;
        if (!this.edgeClear(i, d, j)) continue;
        const ng = g[i] + (dx && dz ? D : step);
        if (seen[j] !== gen || ng < g[j]) {
          seen[j] = gen;
          g[j] = ng;
          came[j] = i;
          push(j, ng + h(j));
        }
      }
    }
    return null;
  }
}

/** Einmalige Wegsuche ohne Zwischenspeicher (siehe `GridPathfinder.find`) */
export function findGridPath(from: Vec2, to: Vec2, o: GridPathOptions, opts?: FindPathOptions): Vec2[] | null {
  return new GridPathfinder(o).find(from, to, opts);
}

/** Weglänge (Meter) eines Ergebnisses von `findGridPath` ab `from` */
export function pathLength(from: Vec2, path: readonly Vec2[]): number {
  let len = 0;
  let p = from;
  for (const q of path) {
    len += Math.hypot(q[0] - p[0], q[1] - p[1]);
    p = q;
  }
  return len;
}
