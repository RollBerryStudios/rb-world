/**
 * Begehbare Flächen: Stufen, Treppen, Podeste, Einfassungen, Rampen.
 *
 * Der Boden unter einer Figur ist sonst nur das Gelände (außen) bzw. 0 (innen). Alles, was gebaut aussieht wie eine
 * Stufe oder ein Podest, wird hier als **begehbare Fläche** registriert, damit Füße darauf stehen statt
 * hindurchzugehen. Die Bodenhöhe ist dann `max(Grund, Flächen)`. Flächen mit `below` dürfen tiefer als der Grund
 * liegen (Treppenschacht nach unten); liegt die Figur über einer solchen Fläche, ersetzt sie den Grund.
 *
 * Form: gedrehtes Rechteck (Drehkonvention wie `Object3D.rotation.y`, wie bei den Collidern) oder Kreisscheibe.
 * Rampen: Höhe steigt linear von lokal −hd (`top`) nach +hd (`top1`).
 *
 * Rein und ohne three.js – testbar.
 */

export interface WalkBox {
  /** Mittelpunkt (Welt) */
  x: number;
  z: number;
  /** halbe Ausdehnung lokal X / Z; bei `r` (Scheibe) ignoriert */
  hw: number;
  hd: number;
  rot: number;
  /** Radius statt Rechteck (Scheibe) */
  r?: number;
  /** Oberkante (bei Rampen: an lokal −hd) */
  top: number;
  /** Rampe: Oberkante an lokal +hd */
  top1?: number;
  /** darf unter dem Grund liegen (ersetzt dann den Grund) */
  below?: boolean;
  /** nur aktiv, solange dieses Handle sichtbar ist (mit Präfix '!' : solange unsichtbar) */
  handle?: string;
  /** Art (Prüfungen, Fehlersuche) */
  tag?: 'step' | 'stairs' | 'platform' | 'curb' | 'ramp' | 'shaft';
  /** Gruppe zusammengehöriger Flächen, z. B. eine Treppe (für den Treppentest) */
  group?: string;
}

/** Abmessungen einer Innenraumtreppe der Höhe H (gemeinsam für Builder, Daten und Tests) */
export function stairsDims(H: number): { n: number; rise: number; run: number; len: number; width: number } {
  const n = Math.max(8, Math.round(H / 0.2));
  const run = 0.23;
  return { n, rise: H / n, run, len: run * n, width: 1.05 };
}

/** Welt → lokal (Inverse der Drehung) */
export function toLocal(b: { x: number; z: number; rot: number }, x: number, z: number): [number, number] {
  const dx = x - b.x;
  const dz = z - b.z;
  const c = Math.cos(b.rot);
  const s = Math.sin(b.rot);
  return [dx * c - dz * s, dx * s + dz * c];
}

/** lokal → Welt (wie `rotXZ` der Builder) */
export function toWorld(px: number, pz: number, rot: number, lx: number, lz: number): [number, number] {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  return [px + lx * c + lz * s, pz - lx * s + lz * c];
}

/** Oberkante der Fläche bei (x,z) oder NaN, wenn außerhalb */
export function walkTopAt(b: WalkBox, x: number, z: number): number {
  if (b.r !== undefined) {
    const dx = x - b.x;
    const dz = z - b.z;
    return dx * dx + dz * dz <= b.r * b.r ? b.top : NaN;
  }
  const [lx, lz] = toLocal(b, x, z);
  if (Math.abs(lx) > b.hw || Math.abs(lz) > b.hd) return NaN;
  if (b.top1 === undefined || b.hd <= 0) return b.top;
  const t = (lz + b.hd) / (2 * b.hd);
  return b.top + (b.top1 - b.top) * t;
}

export type HandleQuery = (handle: string) => boolean;

/** Räumlicher Index über begehbare Flächen */
export class WalkSurfaces {
  private cells = new Map<number, WalkBox[]>();
  private readonly list: WalkBox[];

  constructor(boxes: readonly WalkBox[], private readonly cell = 4) {
    this.list = [...boxes];
    for (const b of this.list) {
      const ext = b.r !== undefined ? b.r : Math.hypot(b.hw, b.hd);
      const x0 = Math.floor((b.x - ext) / cell);
      const x1 = Math.floor((b.x + ext) / cell);
      const z0 = Math.floor((b.z - ext) / cell);
      const z1 = Math.floor((b.z + ext) / cell);
      for (let ix = x0; ix <= x1; ix++) {
        for (let iz = z0; iz <= z1; iz++) {
          const k = key(ix, iz);
          let arr = this.cells.get(k);
          if (!arr) this.cells.set(k, (arr = []));
          arr.push(b);
        }
      }
    }
  }

  get count(): number {
    return this.list.length;
  }

  boxes(): readonly WalkBox[] {
    return this.list;
  }

  /**
   * Bodenhöhe bei (x,z): höchste aktive Fläche über dem Grund; Schachtflächen (`below`) ersetzen den Grund.
   * Ohne Flächen an dieser Stelle: `base`.
   */
  heightAt(x: number, z: number, base: number, handles?: HandleQuery): number {
    const arr = this.cells.get(key(Math.floor(x / this.cell), Math.floor(z / this.cell)));
    if (!arr) return base;
    let over = -Infinity;
    let below = -Infinity;
    for (const b of arr) {
      if (b.handle && !handleActive(b.handle, handles)) continue;
      const t = walkTopAt(b, x, z);
      if (Number.isNaN(t)) continue;
      if (b.below) below = Math.max(below, t);
      else over = Math.max(over, t);
    }
    if (below > -Infinity) return Math.max(below, over);
    return over > base ? over : base;
  }
}

function handleActive(h: string, q?: HandleQuery): boolean {
  if (!q) return h.startsWith('!') ? false : true;
  return h.startsWith('!') ? !q(h.slice(1)) : q(h);
}

function key(ix: number, iz: number): number {
  return (ix + 32768) * 65536 + (iz + 32768);
}
