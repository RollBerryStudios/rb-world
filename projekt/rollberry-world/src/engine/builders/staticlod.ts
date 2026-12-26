import * as THREE from 'three';
import type { GraphicsQuality } from '../graphics';
import { qualityProfile } from '../quality';
import type { StaticDetailControl } from '../types';

/**
 * Leistungs-Überarbeitung PERF2 (Rolle B) – Detailstufen und Mehrfach-Zeichnen für statische Geometrie.
 *
 * Alle statischen Teile eines Bereichs (Gebäude, Requisiten …) werden je Material zu EINER indizierten Geometrie
 * zusammengeführt (`StaticBatch`). Innerhalb dieser Geometrie liegen die Dreiecke nach Zellen (räumliches Raster,
 * Z-Ordnung) und Detailklassen sortiert. Pro Durchgang (Hauptbild, Sonnenschatten) wählt die Charge die sichtbaren
 * Abschnitte aus – Zellen außerhalb des Sichtkegels und Details außerhalb ihrer Reichweite entfallen – und zeichnet
 * sie mit EINEM Mehrfach-Zeichenaufruf (`WEBGL_multi_draw`, über den BatchedMesh-Zeichenweg von three.js).
 * Ohne die Erweiterung zeichnet three die Abschnitte einzeln (dann gröbere Zellen wählen, siehe `World`).
 *
 * Detailstufen (je Zelle nach Abstand Kamera ↔ Zellen-Bounding-Box, mit Hysterese):
 *  - 'core'   Grundform (Wände, Dächer, Glas, Schornsteine, große Requisiten) – immer sichtbar, wirft Schatten
 *  - 'near'   kleinere Kernteile (< 1,2 m: Fässer, Steine, Kleinbauten) – bis `buildingLodDistance`; jenseits
 *             bleibt die vereinfachte Fernform aus großen Teilen (Wände, Dächer, Glas) übrig
 *  - 'detail' Fensterrahmen, Läden, Fachwerk, Kleinkram-Requisiten … – bis `detailDistance`; Schatten nur nah
 *  - 'fine'   Winziges (Blumen, Beschläge, Obst …) – bis `fineDistance`; nie Schatten
 * Dazu zwei Austausch-Klassen (Gebäude): Teile, die es in der Nähe in einer ausmodellierten Fassung ('detail') gibt.
 *  - 'far'    einfache Fassung (Wandquader, Dachplatte): im Bild nur jenseits von `detailDistance`, wirft aber in JEDER
 *             Entfernung den Schatten – die Nahfassung wirft dafür keinen (das Schattenbild bleibt billig)
 *  - 'mid'    einfache Fassung nur zwischen `detailDistance` und `buildingLodDistance` (Fachwerk); nie Schatten
 *
 * Reihenfolge der Klassen in einer Zelle: [Kern o. S. | Kern | Nah | Detail | Nah o. S. | Detail o. S. | Fein]
 * (werfende Klassen hintereinander). Hauptbild nah (Stufe ≥ 2) und Schattenbild sind so je Zelle EIN Abschnitt;
 * nur Zellen der Stufe 1 (90–140 m) brauchen zwei.
 */

export type SinkDetail = 'core' | 'near' | 'detail' | 'fine' | 'far' | 'mid';

export const CLS_CORE_NOCAST = 0;
export const CLS_CORE = 1;
export const CLS_NEAR_CAST = 2;
export const CLS_DETAIL_CAST = 3;
export const CLS_NEAR = 4;
export const CLS_DETAIL = 5;
export const CLS_FINE = 6;
export const CLS_FAR = 7;
export const CLS_MID = 8;
export const CLASS_COUNT = 9;
/**
 * Formbits (3.2, siehe plainform.ts): Kleine, feine Teile liegen in bis zu drei Formen vor. Die Bits 4–6 der Klasse
 * sagen, in welcher Formstufe der Zelle (`StaticLod.form`) ein Abschnitt gilt; ohne Formbits gilt er immer.
 * 0 = grobe Fernform (auch fürs Schattenbild), 1 = genaue einfache Form („Niedrig“ in der Nähe), 2 = volle Form.
 */
export const CLS_BASE = 15;
export const FORM_FAR = 16;
export const FORM_NEAR = 32;
export const FORM_FULL = 64;

/** Rangfolge der Stufen (gröber → feiner) */
export const DETAIL_RANK: Record<SinkDetail, number> = { core: 0, far: 0, near: 1, mid: 1, detail: 2, fine: 3 };

/** Klasse eines Teils aus Detailstufe und Schattenwurf (Feinteile werfen nie Schatten) */
export function detailClass(d: SinkDetail, cast: boolean): number {
  if (d === 'fine') return CLS_FINE;
  if (d === 'far') return CLS_FAR;
  if (d === 'mid') return CLS_MID;
  if (d === 'detail') return cast ? CLS_DETAIL_CAST : CLS_DETAIL;
  if (d === 'near') return cast ? CLS_NEAR_CAST : CLS_NEAR;
  return cast ? CLS_CORE : CLS_CORE_NOCAST;
}

/** Größte Ausdehnung (m), bis zu der ein Teil ohne ausdrückliche Stufe automatisch als Feinteil gilt */
export const FINE_MAX_SIZE = 0.3;
/** … bzw. als 'near' (nur bis zur Gebäude-Fernform sichtbar), wenn als 'core' angefordert */
export const NEAR_MAX_SIZE = 1.2;

/** Automatische Einstufung nach Größe: winzig → 'fine', klein → 'near' (nur aus 'core'); sonst unverändert */
export function autoDetail(d: SinkDetail, size: number): SinkDetail {
  if (size < FINE_MAX_SIZE) return 'fine';
  if (d === 'core' && size < NEAR_MAX_SIZE) return 'near';
  return d;
}

/**
 * Reichweiten (m). `fine` und `detailShadow` sind (noch) keine Felder von `QualityProfile` → lokal abgeleitet
 * (Vorschlag an Rolle G: `fineDistance`, `detailShadowDistance`).
 */
export interface LodRanges {
  /** volle Form (inkl. 'near') bis … (= buildingLodDistance) */
  near: number;
  detail: number;
  fine: number;
  /** gute Form kleiner Teile statt der groben Fernform bis … */
  form: number;
  /** … und zwar die volle (2) oder die einfache (1), siehe FORM_* */
  best: number;
  /** Kernteile werfen Schatten bis … */
  shadow: number;
  /** Details werfen Schatten bis … */
  detailShadow: number;
}

/**
 * Feinteil-Reichweite als Anteil von `detailDistance`. LOOK (Rolle W): Mittel/Niedrig etwas kürzer – Budget-Ausgleich
 * für die neuen Feinteile (Beschläge, Nägel, Rinnhaken …), damit die Bildzeit dort nicht steigt; Hoch unverändert.
 */
const FINE_FACTOR: Partial<Record<GraphicsQuality, number>> = { high: 0.45, medium: 0.36, low: 0.34 };
const DETAIL_SHADOW_FACTOR = 0.5;
/** Reichweite der guten Form kleiner Teile (m, Abstand zur Zelle) */
const FORM_RANGE: Partial<Record<GraphicsQuality, number>> = { high: 26, medium: 9, low: 7 };
/**
 * Detail-Reichweite der Gebäude als Anteil von `detailDistance`. Seit 3.1.0 hängt daran die ausgearbeitete Nahform
 * (behauene Balken, gedeckte Dächer). Auf „Mittel“ und „Niedrig“ beginnt sie später – dort zählt jedes Dreieck, und in
 * der Entfernung unterscheidet sie sich wenig von der einfachen Form. Gilt auch für Kleinkram-Requisiten, nicht für Gras.
 */
const DETAIL_FACTOR: Partial<Record<GraphicsQuality, number>> = { medium: 0.8, low: 0.7 };

export function lodRanges(q: GraphicsQuality): LodRanges {
  const p = qualityProfile(q);
  return {
    near: p.buildingLodDistance,
    detail: Math.round(p.detailDistance * (DETAIL_FACTOR[q] ?? 1)),
    fine: Math.round(p.detailDistance * (FINE_FACTOR[q] ?? 0.45)),
    form: FORM_RANGE[q] ?? 26,
    best: q === 'low' ? 1 : 2,
    shadow: p.shadowDistance,
    detailShadow: Math.round(p.shadowDistance * DETAIL_SHADOW_FACTOR),
  };
}

/** Schalter mit Hysterese: an unter `t`, aus erst über `t + h` */
function band(d: number, on: boolean, t: number, h: number): boolean {
  return on ? d <= t + h : d < t;
}

/** Stufe einer Zelle: 0 = Fernform (nur Kern), 1 = + Nah, 2 = + Details, 3 = + Feinteile (mit Hysterese `h`) */
export function cellLevel(d: number, prev: number, r: LodRanges, h: number): number {
  if (!band(d, prev >= 1, r.near, h)) return 0;
  if (!band(d, prev >= 2, r.detail, h)) return 1;
  if (!band(d, prev >= 3, r.fine, h)) return 2;
  return 3;
}

/** Schatten-Bits einer Zelle: 1 = Kern wirft, 2 = Details werfen (mit Hysterese) */
export function cellShadow(d: number, prev: number, r: LodRanges, h: number): number {
  const core = band(d, (prev & 1) !== 0, r.shadow, h);
  const det = core && band(d, (prev & 2) !== 0, r.detailShadow, h);
  return (core ? 1 : 0) | (det ? 2 : 0);
}

/** Ist ein Abschnitt der Klasse `cls` bei Stufe `level` bzw. Schatten-Bits `sh` zu zeichnen? */
export function classVisible(cls: number, level: number, sh: number, shadowPass: boolean, form = 2): boolean {
  if (cls > CLS_BASE) {
    if ((cls & (FORM_FAR << (shadowPass ? 0 : form))) === 0) return false;
    cls &= CLS_BASE;
  }
  if (shadowPass) {
    if (cls === CLS_CORE || cls === CLS_FAR) return (sh & 1) !== 0;
    if (cls === CLS_NEAR_CAST) return (sh & 1) !== 0 && level >= 1;
    if (cls === CLS_DETAIL_CAST) return (sh & 2) !== 0 && level >= 2;
    return false;
  }
  switch (cls) {
    case CLS_CORE_NOCAST:
    case CLS_CORE:
      return true;
    case CLS_NEAR_CAST:
    case CLS_NEAR:
      return level >= 1;
    case CLS_DETAIL_CAST:
    case CLS_DETAIL:
      return level >= 2;
    case CLS_FAR:
      return level <= 1;
    case CLS_MID:
      return level === 1;
    default:
      return level >= 3;
  }
}

/** Morton-Code (Z-Ordnung) zweier 16-Bit-Zellkoordinaten – benachbarte Zellen liegen meist nah beieinander */
export function morton2(x: number, y: number): number {
  const spread = (v: number) => {
    v &= 0xffff;
    v = (v | (v << 8)) & 0x00ff00ff;
    v = (v | (v << 4)) & 0x0f0f0f0f;
    v = (v | (v << 2)) & 0x33333333;
    v = (v | (v << 1)) & 0x55555555;
    return v >>> 0;
  };
  return (spread(x) | (spread(y) << 1)) >>> 0;
}

// ───────────────────────── Indizieren ─────────────────────────

export interface IndexedArrays {
  /** eindeutige Vertices je Attribut */
  attrs: Float32Array[];
  index: Uint16Array | Uint32Array;
  vertexCount: number;
}

let weldTable = new Int32Array(0);

/**
 * Kern des Indizierens: schreibt je Vertex die Nummer seines eindeutigen Vertex (+ `base`) nach `out` ab `at` und
 * liefert zu jedem eindeutigen Vertex den ersten Fundort. Kleine Stücke nacheinander sind deutlich schneller als ein
 * großes: Die Tabelle bleibt im Prozessor-Zwischenspeicher.
 */
export function weld(src: Float32Array[], sizes: number[], count: number, out: Uint32Array, at = 0, base = 0): Uint32Array {
  const bits = src.map((a) => new Uint32Array(a.buffer, a.byteOffset, a.length));
  let cap = 16;
  while (cap < count * 2) cap <<= 1;
  // Tabelle zwischen den Aufrufen behalten (nur bis 1 MB, damit nach dem Laden nichts Großes liegen bleibt)
  let table: Int32Array;
  if (cap > 1 << 18) table = new Int32Array(cap);
  else {
    if (weldTable.length < cap) weldTable = new Int32Array(cap);
    table = weldTable;
  }
  table.fill(-1, 0, cap);
  const mask = cap - 1;
  const firstOf = new Uint32Array(count);
  let n = 0;
  // Hash nur über die ersten drei Attribute (Position, Normale, UV) – sie unterscheiden Vertices fast immer; der
  // Vergleich prüft trotzdem alle. Ohne Zwischenpuffer (Ladezeit: heißer Pfad beim Zusammenführen ganzer Bereiche)
  const hashParts = Math.min(3, bits.length);
  const nb = bits.length;
  // Üblicher Fall Position/Normale/UV (+ Farbe): dieselbe Rechnung ausgeschrieben – halbiert die Zeit
  if (nb >= 3 && nb <= 4 && sizes[0] === 3 && sizes[1] === 3 && sizes[2] === 2 && (nb === 3 || sizes[3] === 3)) {
    const P = bits[0], N = bits[1], U = bits[2], C = nb === 4 ? bits[3] : null;
    for (let v = 0; v < count; v++) {
      const a = v * 3, b = v * 2;
      const p0 = P[a], p1 = P[a + 1], p2 = P[a + 2], n0 = N[a], n1 = N[a + 1], n2 = N[a + 2], u0 = U[b], u1 = U[b + 1];
      let h = Math.imul(p0 ^ 2166136261, 16777619);
      h = Math.imul(h ^ p1, 16777619);
      h = Math.imul(h ^ p2, 16777619);
      h = Math.imul(h ^ n0, 16777619);
      h = Math.imul(h ^ n1, 16777619);
      h = Math.imul(h ^ n2, 16777619);
      h = Math.imul(h ^ u0, 16777619);
      h = Math.imul(h ^ u1, 16777619);
      let slot = (h ^ (h >>> 15)) & mask;
      for (;;) {
        const e = table[slot];
        if (e < 0) {
          table[slot] = n;
          out[at + v] = base + n;
          firstOf[n++] = v;
          break;
        }
        const c = firstOf[e] * 3, d = firstOf[e] * 2;
        if (P[c] === p0 && P[c + 1] === p1 && P[c + 2] === p2 && N[c] === n0 && N[c + 1] === n1 && N[c + 2] === n2 && U[d] === u0 && U[d + 1] === u1
          && (!C || (C[c] === C[a] && C[c + 1] === C[a + 1] && C[c + 2] === C[a + 2]))) {
          out[at + v] = base + e;
          break;
        }
        slot = (slot + 1) & mask;
      }
    }
    return firstOf.slice(0, n);
  }
  for (let v = 0; v < count; v++) {
    let h = 2166136261;
    for (let k = 0; k < hashParts; k++) {
      const s = sizes[k];
      const b = bits[k];
      for (let j = 0, o = v * s; j < s; j++) h = Math.imul(h ^ b[o + j], 16777619);
    }
    h ^= h >>> 15;
    let slot = h & mask;
    for (;;) {
      const e = table[slot];
      if (e < 0) {
        table[slot] = n;
        out[at + v] = base + n;
        firstOf[n++] = v;
        break;
      }
      const u = firstOf[e];
      let same = true;
      for (let k = 0; k < nb && same; k++) {
        const s = sizes[k];
        const b = bits[k];
        for (let j = 0, ou = u * s, ov = v * s; j < s; j++) {
          if (b[ou + j] !== b[ov + j]) {
            same = false;
            break;
          }
        }
      }
      if (same) {
        out[at + v] = base + e;
        break;
      }
      slot = (slot + 1) & mask;
    }
  }
  return firstOf.slice(0, n);
}

/**
 * Macht aus nicht-indizierten Attributen (je Vertex `sizes[k]` Floats) eine indizierte Form: bitgleiche Vertices
 * (alle Attribute identisch) werden zusammengelegt, die Reihenfolge der Dreiecke bleibt erhalten.
 * Offene Adressierung über die Bitmuster – O(n), keine Zeichenketten.
 */
export function indexArrays(src: Float32Array[], sizes: number[], count: number): IndexedArrays {
  const remap = new Uint32Array(count);
  const firstOf = weld(src, sizes, count, remap);
  const n = firstOf.length;
  const attrs = src.map((a, k) => {
    const s = sizes[k];
    const out = new Float32Array(n * s);
    for (let i = 0; i < n; i++) {
      const o = firstOf[i] * s;
      for (let j = 0; j < s; j++) out[i * s + j] = a[o + j];
    }
    return out;
  });
  const index = n <= 65535 ? new Uint16Array(count) : new Uint32Array(count);
  index.set(remap);
  return { attrs, index, vertexCount: n };
}

/** Indizierte Fassung einer nicht-indizierten Geometrie (Attribute position/normal/uv/color, soweit vorhanden) */
export function indexGeometry(g: THREE.BufferGeometry): THREE.BufferGeometry {
  if (g.index) return g;
  const names = ['position', 'normal', 'uv', 'color', 'atlasLayer', 'atlasSurf'].filter((n) => g.getAttribute(n));
  const count = g.getAttribute('position').count;
  const src = names.map((n) => {
    const a = g.getAttribute(n) as THREE.BufferAttribute;
    return a.array instanceof Float32Array ? a.array : new Float32Array(a.array as ArrayLike<number>);
  });
  const sizes = names.map((n) => g.getAttribute(n).itemSize);
  const r = indexArrays(src, sizes, count);
  const out = new THREE.BufferGeometry();
  names.forEach((n, k) => out.setAttribute(n, new THREE.BufferAttribute(r.attrs[k], sizes[k])));
  out.setIndex(new THREE.BufferAttribute(r.index, 1));
  return out;
}

// ───────────────────────── Zellen + Detailsteuerung ─────────────────────────

const _pv = new THREE.Matrix4();
const _frustum = new THREE.Frustum();
const _box = new THREE.Box3();

interface VisSlot {
  cam: THREE.Camera;
  m: Float64Array;
  vis: Uint8Array;
  /** sichtbare Zellen, nach Abstand zur Kamera sortiert (vorn → hinten: weniger Überzeichnung) */
  order: Uint32Array;
  orderLen: number;
  dist: Float32Array;
}

/** Sichtbarkeit einer Kamera (geteilt von allen Chargen eines Durchgangs) */
export interface CellVisibility {
  vis: Uint8Array;
  order: Uint32Array;
  orderLen: number;
}

/**
 * Zellen eines Bereichs mit Bounding-Boxen, aktueller Detailstufe und Schatten-Bits sowie zwischengespeicherter
 * Sichtbarkeit je Kamera (wird von allen Chargen eines Durchgangs geteilt).
 */
export class StaticLod implements StaticDetailControl {
  readonly count: number;
  /** je Zelle minX, minY, minZ, maxX, maxY, maxZ */
  readonly boxes: Float32Array;
  /** 0 = Fernform, 1 = + Nah, 2 = + Details, 3 = + Feinteile */
  readonly level: Uint8Array;
  /** Bit 1: Kern wirft Schatten, Bit 2: Details werfen Schatten */
  readonly shadow: Uint8Array;
  /** Formstufe kleiner Teile je Zelle: 0 grob, 1 einfach, 2 voll (siehe FORM_*) */
  readonly form: Uint8Array;
  readonly batches: StaticBatch[] = [];
  onShadowCastersChanged: (() => void) | null = null;
  /**
   * Hauptbild vorn → hinten zeichnen (je sichtbarer Zelle ein Abschnitt). Ohne Mehrfach-Zeichnen (grobe Zellen)
   * aus: dann Indexreihenfolge, benachbarte Zellen verschmelzen → weniger Einzelzeichnungen.
   */
  frontToBack = true;
  /** Je Zelle: von der Kamera aus einsehbar? (nur mit `sight`, sonst durchgehend 1) */
  readonly seen: Uint8Array;
  /** Sichtlinien eines Bereichs mit Raster (Stollen): trägt für einen Kamerapunkt einsehbare Zellen in `seen` ein */
  sight: ((x: number, z: number, boxes: Float32Array, seen: Uint8Array) => void) | null = null;
  private ranges: LodRanges = lodRanges('high');
  private hyst = 4;
  private lastX = NaN;
  private lastY = 0;
  private lastZ = 0;
  private lastFX = NaN;
  private lastFZ = 0;
  private dirty = true;
  private slots: VisSlot[] = [];
  /** Messung: Zahl der LOD-Neuberechnungen */
  updates = 0;

  constructor(boxes: Float32Array) {
    this.count = boxes.length / 6;
    this.boxes = boxes;
    // ohne Aktualisierung (z. B. Dev-Seiten) ist alles sichtbar und wirft Schatten – wie früher
    this.level = new Uint8Array(this.count).fill(3);
    this.shadow = new Uint8Array(this.count).fill(3);
    this.form = new Uint8Array(this.count).fill(2);
    this.seen = new Uint8Array(this.count).fill(1);
  }

  setQuality(q: GraphicsQuality): void {
    this.ranges = lodRanges(q);
    this.hyst = Math.max(3, this.ranges.detail * 0.04);
    this.dirty = true;
  }

  /**
   * `draw` ohne Feinteile und mit den einfachen Zweitformen ausführen (Höhenabtastung von oben): Dächer und Mauern
   * stehen an derselben Stelle, es sind aber nur gut ein Drittel der Dreiecke.
   */
  withoutFine<T>(draw: () => T): T {
    const level = this.level.slice(), form = this.form.slice();
    this.level.fill(2);
    this.form.fill(0);
    try {
      return draw();
    } finally {
      this.level.set(level);
      this.form.set(form);
    }
  }

  get currentRanges(): LodRanges {
    return this.ranges;
  }

  /**
   * Detailstufen nach Kameraposition, Schattenwurf nach dem Schattenfokus (Mitte der Sonnen-Schattenkarte =
   * Spielfigur; im Menü-Überflug weit von der Kamera entfernt). Rechnet nur bei merklicher Bewegung (> 1 m)
   * oder nach einem Qualitätswechsel.
   */
  update(cam: THREE.Vector3, focus: THREE.Vector3 = cam): void {
    if (
      !this.dirty &&
      (cam.x - this.lastX) ** 2 + (cam.y - this.lastY) ** 2 + (cam.z - this.lastZ) ** 2 < 1 &&
      (focus.x - this.lastFX) ** 2 + (focus.z - this.lastFZ) ** 2 < 1
    ) return;
    this.dirty = false;
    this.lastX = cam.x;
    this.lastY = cam.y;
    this.lastZ = cam.z;
    this.lastFX = focus.x;
    this.lastFZ = focus.z;
    this.updates++;
    if (this.sight) {
      this.sight(cam.x, cam.z, this.boxes, this.seen);
      for (const sl of this.slots) sl.m.fill(NaN);
    }
    const b = this.boxes;
    const r = this.ranges;
    const h = this.hyst;
    let shadowChanged = false;
    for (let c = 0; c < this.count; c++) {
      const o = c * 6;
      const dx = Math.max(b[o] - cam.x, 0, cam.x - b[o + 3]);
      const dy = Math.max(b[o + 1] - cam.y, 0, cam.y - b[o + 4]);
      const dz = Math.max(b[o + 2] - cam.z, 0, cam.z - b[o + 5]);
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const lv = cellLevel(d, this.level[c], r, h);
      // Stufenwechsel ändert auch die Schattenwerfer (Nah-/Detailteile werfen nur bei sichtbarer Stufe)
      if (lv !== this.level[c] && this.shadow[c] !== 0 && Math.min(lv, this.level[c]) < 2) shadowChanged = true;
      this.level[c] = lv;
      this.form[c] = band(d, this.form[c] !== 0, r.form, 2) ? r.best : 0;
      // Schatten: waagerechter Abstand zum Fokus (die Schattenkarte liegt um die Spielfigur)
      const fx = Math.max(b[o] - focus.x, 0, focus.x - b[o + 3]);
      const fz = Math.max(b[o + 2] - focus.z, 0, focus.z - b[o + 5]);
      const s = cellShadow(Math.sqrt(fx * fx + fz * fz), this.shadow[c], r, h);
      if (s !== this.shadow[c]) {
        this.shadow[c] = s;
        shadowChanged = true;
      }
    }
    if (shadowChanged) this.onShadowCastersChanged?.();
  }

  /** Sichtbarkeit der Zellen für eine Kamera (zwischengespeichert, solange sich deren Matrizen nicht ändern) */
  visible(camera: THREE.Camera): Uint8Array {
    return this.visibility(camera).vis;
  }

  /** Sichtbare Zellen samt Reihenfolge vorn → hinten (zwischengespeichert, solange sich die Kamera nicht ändert) */
  visibility(camera: THREE.Camera): CellVisibility {
    _pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const e = _pv.elements;
    let slot: VisSlot | undefined;
    for (const s of this.slots) if (s.cam === camera) slot = s;
    if (!slot) {
      if (this.slots.length >= 6) this.slots.shift();
      slot = {
        cam: camera, m: new Float64Array(16).fill(NaN), vis: new Uint8Array(this.count),
        order: new Uint32Array(this.count), orderLen: 0, dist: new Float32Array(this.count),
      };
      this.slots.push(slot);
    }
    let same = true;
    for (let i = 0; i < 16; i++) {
      if (slot.m[i] !== e[i]) {
        same = false;
        break;
      }
    }
    if (same) return slot;
    for (let i = 0; i < 16; i++) slot.m[i] = e[i];
    _frustum.setFromProjectionMatrix(_pv, camera.coordinateSystem, camera.reversedDepth);
    const b = this.boxes;
    const cw = camera.matrixWorld.elements;
    const px = cw[12], py = cw[13], pz = cw[14];
    const { order, dist } = slot;
    let n = 0;
    for (let c = 0; c < this.count; c++) {
      const o = c * 6;
      _box.min.set(b[o], b[o + 1], b[o + 2]);
      _box.max.set(b[o + 3], b[o + 4], b[o + 5]);
      const v = this.seen[c] !== 0 && _frustum.intersectsBox(_box);
      slot.vis[c] = v ? 1 : 0;
      if (!v) continue;
      const dx = Math.max(b[o] - px, 0, px - b[o + 3]);
      const dy = Math.max(b[o + 1] - py, 0, py - b[o + 4]);
      const dz = Math.max(b[o + 2] - pz, 0, pz - b[o + 5]);
      const d = dx * dx + dy * dy + dz * dz;
      // Einfügesortierung (wenige Dutzend Zellen, ohne Allokation)
      let j = n++;
      while (j > 0 && dist[j - 1] > d) {
        dist[j] = dist[j - 1];
        order[j] = order[j - 1];
        j--;
      }
      dist[j] = d;
      order[j] = c;
    }
    slot.orderLen = n;
    return slot;
  }

  /** Statistik (Messung/Tests): gezeichnete Dreiecke und Abschnitte des letzten Durchgangs je Art */
  stats(): { mainTris: number; shadowTris: number; mainRanges: number; shadowRanges: number; batches: number; mainByClass: number[] } {
    let mainTris = 0, shadowTris = 0, mainRanges = 0, shadowRanges = 0;
    const mainByClass = new Array<number>(CLASS_COUNT).fill(0);
    for (const b of this.batches) {
      for (let k = 0; k < CLASS_COUNT; k++) mainByClass[k] += Math.round(b.lastMainByClass[k] / 3);
      mainTris += b.lastMainTris;
      shadowTris += b.lastShadowTris;
      mainRanges += b.lastMainRanges;
      shadowRanges += b.lastShadowRanges;
    }
    return { mainTris, shadowTris, mainRanges, shadowRanges, batches: this.batches.length, mainByClass };
  }

  /** Statistik: Dreiecke je Klasse über alle Chargen (Reihenfolge wie CLS_*) */
  classTotals(): number[] {
    const t = new Array<number>(CLASS_COUNT).fill(0);
    for (const b of this.batches) {
      const { cls, count } = b.entries;
      for (let i = 0; i < cls.length; i++) t[cls[i] & CLS_BASE] += count[i] / 3;
    }
    return t;
  }

  dispose(): void {
    for (const b of this.batches) {
      b.dispose();
      b.material.dispose();
    }
    this.batches.length = 0;
  }
}

// ───────────────────────── Charge (ein Material) ─────────────────────────

/** Interne Felder von THREE.BatchedMesh, die der Mehrfach-Zeichenweg des Renderers liest */
interface BatchInternals {
  _multiDrawStarts: Int32Array;
  _multiDrawCounts: Int32Array;
  _multiDrawCount: number;
  _matricesTexture: THREE.DataTexture;
  _indirectTexture: THREE.DataTexture;
}

/** Abschnitt einer Charge: Zelle, Klasse, Start/Anzahl im Indexpuffer */
export interface BatchEntries {
  cell: Uint16Array | Uint32Array;
  cls: Uint8Array;
  start: Uint32Array;
  count: Uint32Array;
}

/** Laufzeit-Eigenschaften des Quellmaterials auf die Kopie übertragen (Fensterglas nachts, Glut …) */
function syncMaterial(dst: THREE.Material, src: THREE.Material): void {
  const s = src as THREE.MeshStandardMaterial;
  const d = dst as THREE.MeshStandardMaterial;
  if (d.opacity !== s.opacity) d.opacity = s.opacity;
  if (d.visible !== s.visible) d.visible = s.visible;
  if (s.color && d.color && !d.color.equals(s.color)) d.color.copy(s.color);
  if (s.emissive && d.emissive) {
    if (!d.emissive.equals(s.emissive)) d.emissive.copy(s.emissive);
    if (d.emissiveIntensity !== s.emissiveIntensity) d.emissiveIntensity = s.emissiveIntensity;
  }
}

/** Eigene Materialkopie je Charge: sonst wechselte three das Programm, sobald dasselbe Material abwechselnd mit
 * und ohne Batching gezeichnet wird. Gleiche Parameter ⇒ gleiches Shaderprogramm (Cache). */
export function batchMaterial(src: THREE.Material): THREE.Material {
  const m = src.clone();
  m.name = src.name ? `${src.name}·batch` : 'batch';
  if (src.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) {
    m.onBeforeCompile = src.onBeforeCompile;
    m.customProgramCacheKey = src.customProgramCacheKey;
  }
  return m;
}

/**
 * Eine Charge = ein Material, eine indizierte Geometrie, viele Abschnitte. Nutzt den Mehrfach-Zeichenweg von
 * `THREE.BatchedMesh` ohne dessen Instanzverwaltung: alle Abschnitte verwenden Instanz 0 (Einheitsmatrix), die
 * Geometrie liegt bereits in Weltkoordinaten. Die Abschnittsauswahl je Durchgang ersetzt `_updateDrawParameters`.
 */
export class StaticBatch extends THREE.BatchedMesh {
  readonly lod: StaticLod;
  readonly entries: BatchEntries;
  readonly source: THREE.Material;
  private bpe: number;
  /** je Zelle erster bzw. hinter letztem Abschnitt dieser Charge (−1 = keine Teile in der Zelle) */
  private cellFirst: Int32Array;
  private cellEnd: Int32Array;
  lastMainTris = 0;
  lastShadowTris = 0;
  lastMainRanges = 0;
  lastShadowRanges = 0;
  /** Messung: gezeichnete Indizes je Klasse im letzten Hauptdurchgang */
  readonly lastMainByClass = new Float64Array(CLASS_COUNT);

  constructor(lod: StaticLod, geometry: THREE.BufferGeometry, source: THREE.Material, entries: BatchEntries, castShadow: boolean, receiveShadow: boolean) {
    const n = Math.max(1, entries.cls.length);
    super(n, 0, 0, batchMaterial(source));
    this.lod = lod;
    this.entries = entries;
    this.source = source;
    this.geometry.dispose();
    this.geometry = geometry;
    this.bpe = geometry.index ? (geometry.index.array as Uint16Array | Uint32Array).BYTES_PER_ELEMENT : 1;
    this.cellFirst = new Int32Array(lod.count).fill(-1);
    this.cellEnd = new Int32Array(lod.count).fill(-1);
    for (let i = 0; i < entries.cell.length; i++) {
      const c = entries.cell[i];
      if (this.cellFirst[c] < 0) this.cellFirst[c] = i;
      this.cellEnd[c] = i + 1;
    }
    const internals = this as unknown as BatchInternals;
    // Instanz 0 = Einheitsmatrix; Indirektionstabelle bleibt 0 (jeder Abschnitt → Instanz 0)
    const mt = internals._matricesTexture;
    (mt.image.data as Float32Array).set(new THREE.Matrix4().elements, 0);
    mt.needsUpdate = true;
    internals._indirectTexture.needsUpdate = true;
    internals._multiDrawCount = 0;
    this.perObjectFrustumCulled = false;
    this.sortObjects = false;
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    this.boundingSphere = geometry.boundingSphere!.clone();
    this.boundingBox = geometry.boundingBox!.clone();
    this.castShadow = castShadow;
    this.receiveShadow = receiveShadow;
    this.matrixAutoUpdate = false;
    this.matrixWorldAutoUpdate = false;
    lod.batches.push(this);
  }

  /** Sichtbare Abschnitte für `camera` in die Mehrfach-Zeichenlisten schreiben (zusammenhängende verschmelzen) */
  select(camera: THREE.Camera, shadowPass: boolean): void {
    const lod = this.lod;
    const sv = lod.visibility(camera);
    const vis = sv.vis;
    const level = lod.level;
    const sh = lod.shadow, form = lod.form;
    const { cell, cls, start, count } = this.entries;
    const it = this as unknown as BatchInternals;
    const starts = it._multiDrawStarts;
    const counts = it._multiDrawCounts;
    const bpe = this.bpe;
    let n = 0;
    let prevEnd = -1;
    let tris = 0;
    const byClass = this.lastMainByClass;
    if (shadowPass || !lod.frontToBack) {
      // Tiefenbild (bzw. ohne Mehrfach-Zeichnen): Indexreihenfolge (Z-Ordnung, wenige zusammenhängende Abschnitte)
      if (!shadowPass) byClass.fill(0);
      for (let i = 0, l = cls.length; i < l; i++) {
        const c = cell[i];
        if (vis[c] === 0 || !classVisible(cls[i], level[c], sh[c], shadowPass, form[c])) continue;
        if (!shadowPass) byClass[cls[i] & CLS_BASE] += count[i];
        const s0 = start[i], k = count[i];
        if (s0 === prevEnd) counts[n - 1] += k;
        else {
          starts[n] = s0 * bpe;
          counts[n] = k;
          n++;
        }
        prevEnd = s0 + k;
        tris += k;
      }
    } else {
      // Hauptbild: Zellen vorn → hinten (frühe Tiefenprüfung spart Pixelarbeit)
      byClass.fill(0);
      const { order, orderLen } = sv;
      const first = this.cellFirst, end = this.cellEnd;
      for (let j = 0; j < orderLen; j++) {
        const c = order[j];
        const i0 = first[c];
        if (i0 < 0) continue;
        const lv = level[c], shc = sh[c], fo = form[c];
        for (let i = i0, i1 = end[c]; i < i1; i++) {
          if (!classVisible(cls[i], lv, shc, false, fo)) continue;
          const s0 = start[i], k = count[i];
          byClass[cls[i] & CLS_BASE] += k;
          if (s0 === prevEnd) counts[n - 1] += k;
          else {
            starts[n] = s0 * bpe;
            counts[n] = k;
            n++;
          }
          prevEnd = s0 + k;
          tris += k;
        }
      }
    }
    it._multiDrawCount = n;
    if (shadowPass) {
      this.lastShadowTris = tris / 3;
      this.lastShadowRanges = n;
    } else {
      this.lastMainTris = tris / 3;
      this.lastMainRanges = n;
    }
  }

  override onBeforeRender(_r: THREE.WebGLRenderer, _s: THREE.Scene, camera: THREE.Camera): void {
    syncMaterial(this.material as THREE.Material, this.source);
    this.select(camera, false);
  }

  override onBeforeShadow(_r: THREE.WebGLRenderer, _s: THREE.Scene, _c: THREE.Camera, shadowCamera: THREE.Camera): void {
    this.select(shadowCamera, true);
  }
}
