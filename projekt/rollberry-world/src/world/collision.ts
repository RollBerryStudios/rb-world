import type { Collider } from '../engine/types';

/**
 * Reine 2D-Kollisionswelt (XZ-Ebene) mit Höhenbereichen für Sichtstrahlen.
 *
 * - Collider sind vertikal extrudierte, gedrehte Rechtecke (`ColliderBox`) oder Kreise (`ColliderCircle`).
 *   Drehkonvention wie `Object3D.rotation.y`: lokale +X → Welt (cos r, −sin r), lokale +Z → Welt (sin r, cos r).
 * - Räumliches Hash-Gitter (Standard 8 m Zellen). Sehr große Collider (> MAX_CELLS Zellen) landen in einer
 *   separaten Liste, die immer geprüft wird.
 * - Collider-Werte werden beim Einfügen kopiert. Wer einen Collider nachträglich verändert, muss ihn per
 *   `remove(id)` + `add(c)` neu eintragen.
 */

/** Höhe, die beim Gehen „überstiegen“ wird (nur relevant mit `footY`). */
export const STEP_HEIGHT = 0.3;
/** Körperhöhe: Collider, deren Unterkante darüber liegt, behindern nicht (nur mit `footY`). */
export const BODY_HEIGHT = 1.75;

const MAX_CELLS = 4096;
const OFFSET = 32768;
const STRIDE = 65536;
const MAX_ITER = 16;
const SKIN = 1e-6;

interface Entry {
  c: Collider;
  box: boolean;
  x: number;
  z: number;
  hw: number;
  hd: number;
  r: number;
  cos: number;
  sin: number;
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
  y0: number;
  y1: number;
  view: boolean;
  id: string | undefined;
  /** Gitterschlüssel, in denen der Eintrag liegt; null → in der Liste „big“ */
  keys: number[] | null;
  mark: number;
}

export interface ResolveOptions {
  /** Collider mit dieser ID ignorieren */
  ignoreId?: string;
  /**
   * Weltfußhöhe des Kreises. Wenn gesetzt, werden Collider ignoriert, die vollständig unter
   * `footY + STEP_HEIGHT` liegen (übersprungen) oder deren Unterkante über `footY + BODY_HEIGHT` liegt.
   */
  footY?: number;
  /**
   * Optional (Erweiterung): Position vor der Bewegung. Ist sie gesetzt, wird die Bewegung in Teilschritten
   * (≤ r/2) aufgelöst – damit kann ein schneller Körper auch dünne Wände nicht durchtunneln.
   */
  fromX?: number;
  fromZ?: number;
}

export interface SegmentOptions {
  /** Diese Collider-Objekte ignorieren (Identität) */
  ignore?: ReadonlySet<Collider>;
  /** Collider mit diesen IDs ignorieren */
  ignoreIds?: readonly string[];
}

// Ausgabe-Register für penetrate() (vermeidet Allokationen in der heißen Schleife)
let pX = 0;
let pZ = 0;
let pDepth = 0;

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

function makeEntry(c: Collider): Entry {
  const view = c.blocksView !== false;
  if (c.kind === 'box') {
    const cos = Math.cos(c.rot);
    const sin = Math.sin(c.rot);
    const hw = Math.abs(c.hw);
    const hd = Math.abs(c.hd);
    // Halbausdehnung der gedrehten Box in Welt-X/Z
    const ex = Math.abs(cos) * hw + Math.abs(sin) * hd;
    const ez = Math.abs(sin) * hw + Math.abs(cos) * hd;
    return {
      c, box: true, x: c.x, z: c.z, hw, hd, r: 0, cos, sin,
      minX: c.x - ex, maxX: c.x + ex, minZ: c.z - ez, maxZ: c.z + ez,
      y0: c.y0, y1: c.y1, view, id: c.id, keys: null, mark: 0,
    };
  }
  const r = Math.abs(c.r);
  return {
    c, box: false, x: c.x, z: c.z, hw: 0, hd: 0, r, cos: 1, sin: 0,
    minX: c.x - r, maxX: c.x + r, minZ: c.z - r, maxZ: c.z + r,
    y0: c.y0, y1: c.y1, view, id: c.id, keys: null, mark: 0,
  };
}

/**
 * Eindringen eines Kreises (x, z, r) in den Collider. Liefert false ohne Überlappung,
 * sonst Schieberichtung (pX, pZ, Einheitsvektor in Welt) und Tiefe (pDepth).
 */
function penetrate(e: Entry, x: number, z: number, r: number): boolean {
  const dx = x - e.x;
  const dz = z - e.z;
  if (e.box) {
    const cos = e.cos;
    const sin = e.sin;
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    const hw = e.hw;
    const hd = e.hd;
    const qx = lx - clamp(lx, -hw, hw);
    const qz = lz - clamp(lz, -hd, hd);
    const d2 = qx * qx + qz * qz;
    let nx: number;
    let nz: number;
    if (d2 > 1e-20) {
      if (d2 >= r * r) return false;
      const d = Math.sqrt(d2);
      nx = qx / d;
      nz = qz / d;
      pDepth = r - d;
    } else {
      // Mittelpunkt in der Box → über die nächstgelegene Seite hinaus
      const ex = hw - Math.abs(lx);
      const ez = hd - Math.abs(lz);
      if (ex <= ez) {
        nx = lx >= 0 ? 1 : -1;
        nz = 0;
        pDepth = ex + r;
      } else {
        nx = 0;
        nz = lz >= 0 ? 1 : -1;
        pDepth = ez + r;
      }
    }
    // lokal → Welt
    pX = nx * cos + nz * sin;
    pZ = -nx * sin + nz * cos;
    return true;
  }
  const rr = r + e.r;
  const d2 = dx * dx + dz * dz;
  if (d2 >= rr * rr) return false;
  const d = Math.sqrt(d2);
  if (d > 1e-9) {
    pX = dx / d;
    pZ = dz / d;
  } else {
    pX = 1;
    pZ = 0;
  }
  pDepth = rr - d;
  return true;
}

/** Abstand Punkt → Collider-Form (0, wenn innen). */
function pointDistance(e: Entry, x: number, z: number): number {
  const dx = x - e.x;
  const dz = z - e.z;
  if (e.box) {
    const lx = dx * e.cos - dz * e.sin;
    const lz = dx * e.sin + dz * e.cos;
    const qx = Math.abs(lx) - e.hw;
    const qz = Math.abs(lz) - e.hd;
    const ox = qx > 0 ? qx : 0;
    const oz = qz > 0 ? qz : 0;
    return Math.sqrt(ox * ox + oz * oz);
  }
  const d = Math.sqrt(dx * dx + dz * dz) - e.r;
  return d > 0 ? d : 0;
}

function pointSegDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax;
  const vz = bz - az;
  const l2 = vx * vx + vz * vz;
  let t = l2 > 0 ? ((px - ax) * vx + (pz - az) * vz) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const x = ax + vx * t - px;
  const z = az + vz * t - pz;
  return Math.sqrt(x * x + z * z);
}

function pointAabbDist(px: number, pz: number, hw: number, hd: number): number {
  const qx = Math.abs(px) - hw;
  const qz = Math.abs(pz) - hd;
  const ox = qx > 0 ? qx : 0;
  const oz = qz > 0 ? qz : 0;
  return Math.sqrt(ox * ox + oz * oz);
}

/** Schneidet die Strecke a→b das achsparallele Rechteck [−hw,hw]×[−hd,hd]? (Liang–Barsky) */
function segHitsAabb(ax: number, az: number, bx: number, bz: number, hw: number, hd: number): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dz = bz - az;
  if (Math.abs(dx) < 1e-12) {
    if (ax < -hw || ax > hw) return false;
  } else {
    let ta = (-hw - ax) / dx;
    let tb = (hw - ax) / dx;
    if (ta > tb) { const t = ta; ta = tb; tb = t; }
    if (ta > t0) t0 = ta;
    if (tb < t1) t1 = tb;
    if (t0 > t1) return false;
  }
  if (Math.abs(dz) < 1e-12) {
    if (az < -hd || az > hd) return false;
  } else {
    let ta = (-hd - az) / dz;
    let tb = (hd - az) / dz;
    if (ta > tb) { const t = ta; ta = tb; tb = t; }
    if (ta > t0) t0 = ta;
    if (tb < t1) t1 = tb;
    if (t0 > t1) return false;
  }
  return true;
}

/** Kleinster Abstand der Strecke a→b zur Collider-Form (0 bei Schnitt). */
function segmentDistance(e: Entry, ax: number, az: number, bx: number, bz: number): number {
  if (!e.box) {
    const d = pointSegDist(e.x, e.z, ax, az, bx, bz) - e.r;
    return d > 0 ? d : 0;
  }
  const cos = e.cos;
  const sin = e.sin;
  const adx = ax - e.x;
  const adz = az - e.z;
  const bdx = bx - e.x;
  const bdz = bz - e.z;
  const lax = adx * cos - adz * sin;
  const laz = adx * sin + adz * cos;
  const lbx = bdx * cos - bdz * sin;
  const lbz = bdx * sin + bdz * cos;
  const hw = e.hw;
  const hd = e.hd;
  if (segHitsAabb(lax, laz, lbx, lbz, hw, hd)) return 0;
  // Ohne Schnitt liegt das Minimum an einem Streckenendpunkt oder an einer Rechteckecke.
  let d = pointAabbDist(lax, laz, hw, hd);
  const db = pointAabbDist(lbx, lbz, hw, hd);
  if (db < d) d = db;
  let dc = pointSegDist(hw, hd, lax, laz, lbx, lbz);
  if (dc < d) d = dc;
  dc = pointSegDist(-hw, hd, lax, laz, lbx, lbz);
  if (dc < d) d = dc;
  dc = pointSegDist(hw, -hd, lax, laz, lbx, lbz);
  if (dc < d) d = dc;
  dc = pointSegDist(-hw, -hd, lax, laz, lbx, lbz);
  if (dc < d) d = dc;
  return d;
}

/** Strahlparameter des Eintritts in den Collider (≥ 0) oder Infinity. Ursprung im Collider → Infinity. */
function rayEntry(e: Entry, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): number {
  let t0 = -Infinity;
  let t1 = Infinity;
  const rx = ox - e.x;
  const rz = oz - e.z;
  if (e.box) {
    const cos = e.cos;
    const sin = e.sin;
    const lox = rx * cos - rz * sin;
    const loz = rx * sin + rz * cos;
    const ldx = dx * cos - dz * sin;
    const ldz = dx * sin + dz * cos;
    // Slab X
    if (Math.abs(ldx) < 1e-12) {
      if (lox < -e.hw || lox > e.hw) return Infinity;
    } else {
      let ta = (-e.hw - lox) / ldx;
      let tb = (e.hw - lox) / ldx;
      if (ta > tb) { const t = ta; ta = tb; tb = t; }
      if (ta > t0) t0 = ta;
      if (tb < t1) t1 = tb;
    }
    // Slab Z
    if (Math.abs(ldz) < 1e-12) {
      if (loz < -e.hd || loz > e.hd) return Infinity;
    } else {
      let ta = (-e.hd - loz) / ldz;
      let tb = (e.hd - loz) / ldz;
      if (ta > tb) { const t = ta; ta = tb; tb = t; }
      if (ta > t0) t0 = ta;
      if (tb < t1) t1 = tb;
    }
  } else {
    const a = dx * dx + dz * dz;
    const c = rx * rx + rz * rz - e.r * e.r;
    if (a < 1e-12) {
      if (c > 0) return Infinity;
    } else {
      const b = rx * dx + rz * dz;
      const disc = b * b - a * c;
      if (disc < 0) return Infinity;
      const s = Math.sqrt(disc);
      t0 = (-b - s) / a;
      t1 = (-b + s) / a;
    }
  }
  // Slab Y
  if (Math.abs(dy) < 1e-12) {
    if (oy < e.y0 || oy > e.y1) return Infinity;
  } else {
    let ta = (e.y0 - oy) / dy;
    let tb = (e.y1 - oy) / dy;
    if (ta > tb) { const t = ta; ta = tb; tb = t; }
    if (ta > t0) t0 = ta;
    if (tb < t1) t1 = tb;
  }
  if (t0 > t1 || t1 < 0) return Infinity;
  if (t0 < 0) return Infinity; // Ursprung liegt im Collider → ignorieren
  return t0;
}

export class CollisionWorld {
  readonly cellSize: number;
  private readonly inv: number;
  private readonly cells = new Map<number, Entry[]>();
  private readonly big: Entry[] = [];
  private readonly entries: Entry[] = [];
  private stamp = 0;
  /** wiederverwendeter Kandidatenpuffer */
  private readonly scratch: Entry[] = [];
  /** Abgeschaltete Collider je ID (siehe `setEnabled`) */
  private readonly disabled = new Map<string, Collider[]>();
  private rev = 0;

  constructor(colliders: readonly Collider[] = [], cellSize = 8) {
    this.cellSize = cellSize > 0 ? cellSize : 8;
    this.inv = 1 / this.cellSize;
    for (const c of colliders) this.add(c);
  }

  /** Alle eingetragenen Collider (Reihenfolge des Einfügens) */
  get colliders(): Collider[] {
    return this.entries.map((e) => e.c);
  }

  get size(): number {
    return this.entries.length;
  }

  /** Änderungszähler: erhöht sich bei jedem add/remove/setEnabled (z. B. für zwischengespeicherte Wegsuche) */
  get revision(): number {
    return this.rev;
  }

  /**
   * Schaltet alle Collider mit dieser ID aus bzw. wieder ein (z. B. weggeräumter Felsbrocken, geöffnete Tür).
   * Ausgeschaltete Collider werden aufbewahrt; erneutes Einschalten trägt dieselben Collider wieder ein.
   * Rückgabe: true, wenn sich etwas geändert hat.
   */
  setEnabled(id: string, on: boolean): boolean {
    if (on) {
      const list = this.disabled.get(id);
      if (!list) return false;
      this.disabled.delete(id);
      for (const c of list) this.add(c);
      return true;
    }
    const list = this.entries.filter((e) => e.id === id).map((e) => e.c);
    if (!list.length) return false;
    this.removeEntries(id);
    this.disabled.set(id, [...(this.disabled.get(id) ?? []), ...list]);
    return true;
  }

  /** true, wenn Collider dieser ID eingetragen (und nicht ausgeschaltet) sind */
  isEnabled(id: string): boolean {
    return this.entries.some((e) => e.id === id);
  }

  add(c: Collider): void {
    this.rev++;
    const e = makeEntry(c);
    this.entries.push(e);
    const inv = this.inv;
    const ix0 = Math.floor(e.minX * inv);
    const ix1 = Math.floor(e.maxX * inv);
    const iz0 = Math.floor(e.minZ * inv);
    const iz1 = Math.floor(e.maxZ * inv);
    const count = (ix1 - ix0 + 1) * (iz1 - iz0 + 1);
    if (!Number.isFinite(count) || count > MAX_CELLS || Math.abs(ix0) >= OFFSET || Math.abs(ix1) >= OFFSET || Math.abs(iz0) >= OFFSET || Math.abs(iz1) >= OFFSET) {
      this.big.push(e);
      return;
    }
    const keys: number[] = [];
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        const k = (ix + OFFSET) * STRIDE + (iz + OFFSET);
        let b = this.cells.get(k);
        if (!b) {
          b = [];
          this.cells.set(k, b);
        }
        b.push(e);
        keys.push(k);
      }
    }
    e.keys = keys;
  }

  /** Entfernt alle Collider mit dieser ID (auch ausgeschaltete). */
  remove(id: string): void {
    this.disabled.delete(id);
    this.removeEntries(id);
  }

  private removeEntries(id: string): void {
    this.rev++;
    for (let i = this.entries.length - 1; i >= 0; i--) {
      const e = this.entries[i];
      if (e.id !== id) continue;
      this.entries.splice(i, 1);
      if (e.keys) {
        for (const k of e.keys) {
          const b = this.cells.get(k);
          if (!b) continue;
          const j = b.indexOf(e);
          if (j >= 0) b.splice(j, 1);
          if (b.length === 0) this.cells.delete(k);
        }
      } else {
        const j = this.big.indexOf(e);
        if (j >= 0) this.big.splice(j, 1);
      }
    }
  }

  /** Sammelt Einträge, deren AABB das Rechteck schneidet, in `this.scratch` (ohne Duplikate). */
  private gather(minX: number, minZ: number, maxX: number, maxZ: number): Entry[] {
    const out = this.scratch;
    out.length = 0;
    const m = ++this.stamp;
    for (const e of this.big) {
      if (e.maxX < minX || e.minX > maxX || e.maxZ < minZ || e.minZ > maxZ) continue;
      e.mark = m;
      out.push(e);
    }
    const inv = this.inv;
    const ix0 = Math.floor(minX * inv);
    const ix1 = Math.floor(maxX * inv);
    const iz0 = Math.floor(minZ * inv);
    const iz1 = Math.floor(maxZ * inv);
    if ((ix1 - ix0 + 1) * (iz1 - iz0 + 1) > this.cells.size * 2 + 16) {
      // sehr großer Bereich: alle Einträge linear prüfen
      for (const e of this.entries) {
        if (e.mark === m) continue;
        if (e.maxX < minX || e.minX > maxX || e.maxZ < minZ || e.minZ > maxZ) continue;
        e.mark = m;
        out.push(e);
      }
      return out;
    }
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        const b = this.cells.get((ix + OFFSET) * STRIDE + (iz + OFFSET));
        if (!b) continue;
        for (let i = 0; i < b.length; i++) {
          const e = b[i];
          if (e.mark === m) continue;
          e.mark = m;
          if (e.maxX < minX || e.minX > maxX || e.maxZ < minZ || e.minZ > maxZ) continue;
          out.push(e);
        }
      }
    }
    return out;
  }

  /** Alle Collider, deren Form den Kreis (x, z, r) berührt oder schneidet (Abstand ≤ r). */
  query(x: number, z: number, r: number): Collider[] {
    const rr = Math.max(0, r);
    const cand = this.gather(x - rr, z - rr, x + rr, z + rr);
    const out: Collider[] = [];
    for (const e of cand) if (pointDistance(e, x, z) <= rr) out.push(e.c);
    return out;
  }

  /** true, wenn der Kreis (x, z, r) einen Collider echt überlappt. */
  circleOverlaps(x: number, z: number, r: number, opts?: ResolveOptions): boolean {
    const cand = this.gather(x - r, z - r, x + r, z + r);
    for (const e of cand) {
      if (this.skip(e, opts)) continue;
      if (pointDistance(e, x, z) < r - 1e-9) return true;
    }
    return false;
  }

  private skip(e: Entry, opts: ResolveOptions | undefined): boolean {
    if (!opts) return false;
    if (opts.ignoreId !== undefined && e.id === opts.ignoreId) return true;
    const fy = opts.footY;
    if (fy !== undefined && (e.y1 <= fy + STEP_HEIGHT || e.y0 >= fy + BODY_HEIGHT)) return true;
    return false;
  }

  /**
   * Kreis (Spieler/NPC) aus allen Collidern herausschieben (mehrere Gauß-Seidel-Iterationen, robust in Ecken).
   * Mit `fromX/fromZ` wird die Bewegung in Teilschritten aufgelöst (kein Tunneln durch dünne Wände).
   */
  resolveCircle(x: number, z: number, r: number, opts?: ResolveOptions): { x: number; z: number; hit: boolean } {
    const fx = opts?.fromX;
    const fz = opts?.fromZ;
    if (fx !== undefined && fz !== undefined && Number.isFinite(fx) && Number.isFinite(fz)) {
      const mx = x - fx;
      const mz = z - fz;
      const len = Math.sqrt(mx * mx + mz * mz);
      const step = Math.max(r * 0.5, 0.02);
      if (len > step) {
        const n = Math.min(Math.ceil(len / step), 512);
        const sx = mx / n;
        const sz = mz / n;
        let px = fx;
        let pz = fz;
        let hit = false;
        for (let i = 0; i < n; i++) {
          const res = this.resolveStatic(px + sx, pz + sz, r, opts, false);
          if (res.hit) hit = true;
          if (!res.ok) return { x: px, z: pz, hit: true }; // eingeklemmt → letzte gültige Position
          px = res.x;
          pz = res.z;
        }
        return { x: px, z: pz, hit };
      }
    }
    const res = this.resolveStatic(x, z, r, opts, true);
    return { x: res.x, z: res.z, hit: res.hit };
  }

  /**
   * Gauß-Seidel-Auflösung an einer Position. Konvergiert sie nicht (spitze Keile, Spalt < 2r), sucht
   * `search` ringförmig die nächstgelegene freie Position.
   */
  private resolveStatic(x0: number, z0: number, r: number, opts: ResolveOptions | undefined, search: boolean): { x: number; z: number; hit: boolean; ok: boolean } {
    const res = this.relax(x0, z0, r, opts);
    if (res.ok || !search) return res;
    const free = this.findFree(x0, z0, r, opts);
    if (free) return { x: free[0], z: free[1], hit: true, ok: true };
    return res;
  }

  /** Nächste freie Position auf Ringen wachsenden Radius (nur Rückfallebene, selten). */
  private findFree(x: number, z: number, r: number, opts: ResolveOptions | undefined): [number, number] | null {
    const DIRS = 24;
    let d = 0.04;
    for (let k = 0; k < 30 && d < 10; k++, d *= 1.2) {
      const off = (k & 1) * 0.5;
      for (let i = 0; i < DIRS; i++) {
        const a = ((i + off) / DIRS) * Math.PI * 2;
        const px = x + Math.cos(a) * d;
        const pz = z + Math.sin(a) * d;
        if (!this.circleOverlaps(px, pz, r, opts)) return [px, pz];
      }
    }
    return null;
  }

  private relax(x: number, z: number, r: number, opts: ResolveOptions | undefined): { x: number; z: number; hit: boolean; ok: boolean } {
    const margin = r + 0.5;
    let qx = x;
    let qz = z;
    let cand = this.gather(x - margin, z - margin, x + margin, z + margin);
    let hit = false;
    for (let it = 0; it < MAX_ITER; it++) {
      if (Math.abs(x - qx) > 0.5 - 1e-9 || Math.abs(z - qz) > 0.5 - 1e-9) {
        qx = x;
        qz = z;
        cand = this.gather(x - margin, z - margin, x + margin, z + margin);
      }
      let moved = false;
      for (let i = 0; i < cand.length; i++) {
        const e = cand[i];
        if (opts && this.skip(e, opts)) continue;
        if (!penetrate(e, x, z, r)) continue;
        if (pDepth <= 1e-9) continue;
        x += pX * (pDepth + SKIN);
        z += pZ * (pDepth + SKIN);
        moved = true;
        hit = true;
      }
      if (!moved) return { x, z, hit, ok: true };
    }
    // Nicht konvergiert (z. B. Spalt schmaler als 2r) – prüfen, ob trotzdem frei
    cand = this.gather(x - margin, z - margin, x + margin, z + margin);
    for (const e of cand) {
      if (opts && this.skip(e, opts)) continue;
      if (penetrate(e, x, z, r) && pDepth > 1e-4) return { x, z, hit: true, ok: false };
    }
    return { x, z, hit, ok: true };
  }

  /**
   * Strahl gegen alle Collider mit `blocksView !== false`, jeweils vertikal extrudiert über [y0, y1].
   * Liefert den Abstand (in Einheiten der normierten Richtung) des ersten Treffers ≤ maxDist, sonst Infinity.
   * Collider, in denen der Ursprung liegt, werden ignoriert.
   */
  raycast(origin: readonly [number, number, number], dir: readonly [number, number, number], maxDist: number, opts?: { ignoreIds?: readonly string[] }): number {
    const ox = origin[0];
    const oy = origin[1];
    const oz = origin[2];
    let dx = dir[0];
    let dy = dir[1];
    let dz = dir[2];
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (!(len > 0) || !(maxDist > 0) || !Number.isFinite(ox + oy + oz)) return Infinity;
    dx /= len;
    dy /= len;
    dz /= len;
    const ignore = opts?.ignoreIds && opts.ignoreIds.length > 0 ? opts.ignoreIds : null;
    const m = ++this.stamp;
    let best = Infinity;
    const test = (e: Entry) => {
      e.mark = m;
      if (!e.view) return;
      if (ignore && e.id !== undefined && ignore.includes(e.id)) return;
      const t = rayEntry(e, ox, oy, oz, dx, dy, dz);
      if (t < best && t <= maxDist) best = t;
    };
    for (const e of this.big) test(e);

    // DDA durch das Gitter (XZ)
    const cs = this.cellSize;
    let ix = Math.floor(ox * this.inv);
    let iz = Math.floor(oz * this.inv);
    const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
    const stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;
    let tMaxX = stepX > 0 ? ((ix + 1) * cs - ox) / dx : stepX < 0 ? (ix * cs - ox) / dx : Infinity;
    let tMaxZ = stepZ > 0 ? ((iz + 1) * cs - oz) / dz : stepZ < 0 ? (iz * cs - oz) / dz : Infinity;
    const tDeltaX = stepX !== 0 ? cs / Math.abs(dx) : Infinity;
    const tDeltaZ = stepZ !== 0 ? cs / Math.abs(dz) : Infinity;
    for (let guard = 0; guard < 100000; guard++) {
      if (Math.abs(ix) < OFFSET && Math.abs(iz) < OFFSET) {
        const b = this.cells.get((ix + OFFSET) * STRIDE + (iz + OFFSET));
        if (b) {
          for (let i = 0; i < b.length; i++) {
            const e = b[i];
            if (e.mark !== m) test(e);
          }
        }
      }
      const tExit = tMaxX < tMaxZ ? tMaxX : tMaxZ;
      if (best <= tExit || tExit > maxDist) break;
      if (tMaxX < tMaxZ) {
        ix += stepX;
        tMaxX += tDeltaX;
      } else {
        iz += stepZ;
        tMaxZ += tDeltaZ;
      }
    }
    return best;
  }

  /**
   * Ist die Strecke a→b für einen Kreis mit Radius `radius` frei (überstrichene Kapsel, Höhe egal)?
   * Berührung (Abstand = radius) gilt als frei.
   */
  segmentClear(ax: number, az: number, bx: number, bz: number, radius: number, opts?: SegmentOptions): boolean {
    const r = Math.max(0, radius);
    const cand = this.gather(Math.min(ax, bx) - r, Math.min(az, bz) - r, Math.max(ax, bx) + r, Math.max(az, bz) + r);
    const ignore = opts?.ignore;
    const ignoreIds = opts?.ignoreIds && opts.ignoreIds.length > 0 ? opts.ignoreIds : null;
    for (let i = 0; i < cand.length; i++) {
      const e = cand[i];
      if (ignore && ignore.has(e.c)) continue;
      if (ignoreIds && e.id !== undefined && ignoreIds.includes(e.id)) continue;
      const d = segmentDistance(e, ax, az, bx, bz);
      if (r > 0 ? d < r - 1e-9 : d <= 0) return false;
    }
    return true;
  }
}

/** Einzeltest ohne Welt: überlappt der Kreis den Collider? (praktisch für Tests/Werkzeuge) */
export function circleOverlapsCollider(c: Collider, x: number, z: number, r: number): boolean {
  return pointDistance(makeEntry(c), x, z) < r - 1e-9;
}

/** Abstand eines Punktes zur Form eines Colliders (0 = innen). */
export function colliderDistance(c: Collider, x: number, z: number): number {
  return pointDistance(makeEntry(c), x, z);
}
