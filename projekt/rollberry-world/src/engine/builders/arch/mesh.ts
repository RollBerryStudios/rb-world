import * as THREE from 'three';
import type { BuildContext } from '../sink';
import { DETAIL_RANK, autoDetail, indexGeometry, type SinkDetail } from '../staticlod';
import type { WalkBox } from '../../../world/walk';

const _walkM = new THREE.Matrix4();
const _walkC = new THREE.Vector3();
const _walkA = new THREE.Vector3();
const _walkO = new THREE.Vector3();
const _walkE = new THREE.Vector3();

/**
 * Teil B1 – Geometrie-Sammler für prozedurale Architektur.
 *
 * Alle Teile werden in einem lokalen Rahmen (z. B. Gebäudekoordinaten) erzeugt, pro
 * (Material, Vertex-Farbe) gesammelt und am Ende als wenige große Geometrien an
 * `ctx.sink` übergeben (der sie pro Material weiter zusammenführt).
 * UV-Modi:
 *  - 'world': Box-Projektion im Rahmen des Sammlers (Gebäudekoordinaten → Texturen laufen über Bauteile hinweg)
 *  - 'face' : Box-Projektion in den Koordinaten des Primitivs (vor der Platzierung)
 *  - 'beam' : wie 'face', aber v läuft entlang der längsten Achse (Holzmaserung längs des Balkens)
 *  - 'keep' : vorgegebene UVs verwenden
 */
export type UVMode = 'world' | 'beam' | 'face' | 'keep';

export interface PO {
  /** Vertex-Farbe (nur wirksam bei Materialien mit vertexColors) */
  color?: THREE.ColorRepresentation;
  uv?: UVMode;
  /** Meter pro Texturwiederholung (Standard 2) */
  s?: number;
  cast?: boolean;
  recv?: boolean;
  /** Box: Flächen auslassen (Bitmaske SKIP_*) */
  skip?: number;
  /** Detailstufe genau dieses Teils (sonst Stufe des Sammlers bzw. automatisch nach Größe) */
  detail?: SinkDetail;
  /**
   * LOOK: Verfärbung nach Höhe (nur Vertex-Farb-Materialien): Faktor `f` bis Rahmenhöhe y0, voll bei y1, linear
   * dazwischen (je Vertex) – Spritzwasser/Schmutz am Sockel. Das Teil braucht Vertices bei y0 und y1 (siehe `grimeBoxY`).
   */
  grime?: Grime;
  /** Farbfaktoren je Vertex (r, g, b; nur Vertex-Farb-Materialien), multipliziert mit `color` */
  vcol?: ArrayLike<number>;
}

/** Farbfaktor nach Lage im Rahmen des Sammlers (eingebackene Verschattung, siehe `Acc.tone`) */
export type Tone = (x: number, y: number, z: number) => number;

export interface Grime {
  y0: number;
  y1: number;
  f: number;
}

export const SKIP_PX = 1, SKIP_NX = 2, SKIP_PY = 4, SKIP_NY = 8, SKIP_PZ = 16, SKIP_NZ = 32;

interface Bucket {
  mat: THREE.Material;
  color: THREE.Color | null;
  cast: boolean;
  recv: boolean;
  detail: SinkDetail;
  pos: FloatList;
  nor: FloatList;
  uv: FloatList;
  /** je Vertex (nur Vertex-Farb-Materialien) */
  col: FloatList | null;
}

/** Wachsendes Float32-Feld: beim Laden kommen über eine Million Ecken zusammen, gewöhnliche Felder kosten dort Zeit */
class FloatList {
  a = new Float32Array(288);
  length = 0;

  /** Platz für `n` weitere Werte */
  reserve(n: number): void {
    const need = this.length + n;
    if (need <= this.a.length) return;
    const b = new Float32Array(Math.max(need, this.a.length * 2));
    b.set(this.a.subarray(0, this.length));
    this.a = b;
  }

  view(): Float32Array {
    return this.a.subarray(0, this.length);
  }
}

export type V3 = [number, number, number];

// ───────────────────────── Einheitswürfel ─────────────────────────
// Flächenreihenfolge: +x, -x, +y, -y, +z, -z (je 2 Dreiecke, 6 Ecken), UVs so, dass jede Fläche von außen lesbar ist.
const BOX_P = new Float32Array(108);
const BOX_N = new Float32Array(108);
const BOX_UV = new Float32Array(72);
{
  // je Fläche: Normale, rechts-Vektor (u), oben-Vektor (v)
  const faces: [V3, V3, V3][] = [
    [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
    [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
    [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
    [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
  ];
  let k = 0;
  let t = 0;
  for (const [n, r, u] of faces) {
    const corner = (a: number, b: number): V3 => [
      n[0] * 0.5 + r[0] * a * 0.5 + u[0] * b * 0.5,
      n[1] * 0.5 + r[1] * a * 0.5 + u[1] * b * 0.5,
      n[2] * 0.5 + r[2] * a * 0.5 + u[2] * b * 0.5,
    ];
    const quad: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
    for (const [a, b] of quad) {
      const c = corner(a, b);
      BOX_P[k] = c[0]; BOX_P[k + 1] = c[1]; BOX_P[k + 2] = c[2];
      BOX_N[k] = n[0]; BOX_N[k + 1] = n[1]; BOX_N[k + 2] = n[2];
      k += 3;
      BOX_UV[t++] = (a + 1) / 2;
      BOX_UV[t++] = (b + 1) / 2;
    }
  }
}
export const UNIT_BOX = { P: BOX_P, N: BOX_N, UV: BOX_UV };

const _T = new THREE.Matrix4();
const _NM = new THREE.Matrix3();
const _scratch = new Float32Array(108);
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _q = new THREE.Quaternion();
const _one = new THREE.Vector3(1, 1, 1);
const _pv = new THREE.Vector3();

/** Platzierungsmatrix: Translation · Ry · Rx · Rz */
export function P(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0): THREE.Matrix4 {
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(_pv.set(x, y, z), _q, _one);
}

/** Matrix mit Skalierung */
export function PS(x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0, rx = 0, rz = 0): THREE.Matrix4 {
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(_pv.set(x, y, z), _q, new THREE.Vector3(sx, sy, sz));
}

/** Orthonormale Basis mit lokaler X-Achse entlang a→b (für Balken im Raum) */
export function basisBetween(a: V3, b: V3, up: V3 = [0, 1, 0]): { m: THREE.Matrix4; len: number } {
  const X = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = X.length();
  X.divideScalar(len || 1);
  let U = new THREE.Vector3(...up);
  if (Math.abs(U.dot(X)) > 0.98) U = Math.abs(X.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1);
  const Z = new THREE.Vector3().crossVectors(X, U).normalize();
  const Y = new THREE.Vector3().crossVectors(Z, X).normalize();
  const m = new THREE.Matrix4().makeBasis(X, Y, Z);
  m.setPosition((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return { m, len };
}

const geoCache = new WeakMap<THREE.BufferGeometry, { P: Float32Array; N: Float32Array; UV: Float32Array | null }>();
function geoArrays(g: THREE.BufferGeometry) {
  let r = geoCache.get(g);
  if (!r) {
    const ng = g.index ? g.toNonIndexed() : g;
    if (!ng.getAttribute('normal')) ng.computeVertexNormals();
    const uv = ng.getAttribute('uv');
    r = {
      P: new Float32Array(ng.getAttribute('position').array),
      N: new Float32Array(ng.getAttribute('normal').array),
      UV: uv ? new Float32Array(uv.array) : null,
    };
    geoCache.set(g, r);
  }
  return r;
}

const cylCache = new Map<string, THREE.BufferGeometry>();
export function cylGeo(rTop: number, rBot: number, h: number, seg: number, open = false, thetaLen = Math.PI * 2, thetaStart = 0): THREE.BufferGeometry {
  const key = `${rTop}|${rBot}|${h}|${seg}|${open}|${thetaLen}|${thetaStart}`;
  let g = cylCache.get(key);
  if (!g) {
    g = new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, open, thetaStart, thetaLen);
    cylCache.set(key, g);
  }
  return g;
}

const sphCache = new Map<string, THREE.BufferGeometry>();
export function sphereGeo(r: number, ws = 8, hs = 6): THREE.BufferGeometry {
  const key = `${r}|${ws}|${hs}`;
  let g = sphCache.get(key);
  if (!g) {
    g = new THREE.SphereGeometry(r, ws, hs);
    sphCache.set(key, g);
  }
  return g;
}

const icoCache = new Map<string, THREE.BufferGeometry>();
export function icoGeo(r: number, detail = 0): THREE.BufferGeometry {
  const key = `${r}|${detail}`;
  let g = icoCache.get(key);
  if (!g) {
    g = new THREE.IcosahedronGeometry(r, detail);
    icoCache.set(key, g);
  }
  return g;
}

/** Leuchtende/unbeleuchtete Materialien (Glas, Glut) bleiben auch als Kleinteil sichtbar */
function glows(mat: THREE.Material): boolean {
  if ((mat as THREE.MeshBasicMaterial).isMeshBasicMaterial) return true;
  const e = (mat as THREE.MeshStandardMaterial).emissive;
  return !!e && e.r + e.g + e.b > 0.001;
}

const aliases = new WeakMap<THREE.Material, { mat: THREE.Material; color?: string }>();
/** Material „alias“ wird beim Sammeln durch „target“ ersetzt (optional mit fester Vertex-Farbe) → weniger Drawcalls */
export function aliasMaterial(alias: THREE.Material, target: THREE.Material, color?: string): void {
  aliases.set(alias, { mat: target, color });
}

export class Acc {
  frame = new THREE.Matrix4();
  private stack: THREE.Matrix4[] = [];
  private buckets = new Map<string, Bucket>();
  triCount = 0;
  /** Standard für Schattenwurf/-empfang, falls PO nichts angibt */
  castDefault = true;
  recvDefault = true;
  /**
   * Detailstufe der folgenden Teile (PERF2, siehe staticlod.ts): 'core' = Grundform, 'near' = kleinere Kernteile,
   * 'detail' = bis detailDistance, 'fine' = Winziges. Automatisch nach Größe: < 0,3 m → 'fine', 'core' < 1,2 m →
   * 'near' (außer bei leuchtenden Materialien).
   */
  detail: SinkDetail = 'core';
  /** Bezugspunkt (Welt) für die Zellzuordnung beim nächsten flush (null = Mitte der Bounding-Box) */
  anchor: THREE.Vector3 | null = null;
  /**
   * Eingebackene Verschattung: Faktor je Vertex nach Lage (Gebäudekoordinaten) für alle folgenden Teile mit
   * Vertex-Farbe – unter Traufe und Auskragung dunkler, am Boden erdiger. Gilt für Wand UND Anbauteile gleich.
   */
  tone: Tone | null = null;
  /** automatische Einstufung nach Größe (aus z. B. für Fernkulissen, die nur aus der Ferne gesehen werden) */
  auto = true;

  /** Basis (z. B. Gebäude → Welt): wird auf Positionen/Normalen angewandt, NICHT auf 'world'-UVs */
  readonly base = new THREE.Matrix4();
  private baseId = true;
  private baseN = new THREE.Matrix3();

  constructor(readonly ctx: BuildContext | null, M: THREE.Matrix4 | null = null) {
    if (M) this.setBase(M);
  }

  /** Neue Basis setzen (Rahmenstapel wird zurückgesetzt) */
  setBase(M: THREE.Matrix4): void {
    this.base.copy(M);
    this.baseId = M.equals(new THREE.Matrix4());
    this.baseN.getNormalMatrix(M);
    this.frame = new THREE.Matrix4();
    this.stack = [];
  }

  push(m: THREE.Matrix4): void {
    this.stack.push(this.frame);
    this.frame = this.frame.clone().multiply(m);
  }
  pop(): void {
    const f = this.stack.pop();
    if (f) this.frame = f;
  }
  in(m: THREE.Matrix4, fn: () => void): void {
    this.push(m);
    try {
      fn();
    } finally {
      this.pop();
    }
  }

  /**
   * Teile in `fn` mit Detailstufe `d` sammeln (verschachtelt nur feiner, nie gröber). `cast` setzt den
   * Standard-Schattenwurf für diese Teile (z. B. false für flach anliegende Fassadendetails).
   */
  lvl(d: SinkDetail, fn: () => void, cast?: boolean): void {
    const pd = this.detail, pc = this.castDefault;
    if (DETAIL_RANK[d] > DETAIL_RANK[pd]) this.detail = d;
    if (cast !== undefined) this.castDefault = cast;
    try {
      fn();
    } finally {
      this.detail = pd;
      this.castDefault = pc;
    }
  }

  /**
   * Begehbare Fläche (Stufe, Podest, Rampe) im aktuellen Rahmen registrieren: lokales Rechteck x0..x1 × z0..z1
   * mit Oberkante `top` (Rampe: `top` bei z0, `top1` bei z1). Ohne Bauzusammenhang (`ctx` null) wird nichts
   * registriert – dann muss der Aufrufer die Fläche selbst anmelden.
   */
  walk(x0: number, x1: number, z0: number, z1: number, top: number, opts: { top1?: number; tag?: WalkBox['tag']; group?: string; handle?: string; below?: boolean } = {}): void {
    if (!this.ctx) return;
    const M = _walkM.multiplyMatrices(this.base, this.frame);
    const c = _walkC.set((x0 + x1) / 2, top, (z0 + z1) / 2).applyMatrix4(M);
    const a = _walkA.set((x0 + x1) / 2, opts.top1 ?? top, z1).applyMatrix4(M);
    const o = _walkO.set(0, 0, 0).applyMatrix4(M);
    const ez = _walkE.set(0, 0, 1).applyMatrix4(M).sub(o);
    const rot = Math.atan2(ez.x, ez.z);
    const sx = _walkE.set(1, 0, 0).applyMatrix4(M).sub(o).length();
    const sz = Math.hypot(ez.x, ez.z);
    const wb: WalkBox = {
      x: c.x,
      z: c.z,
      hw: (Math.abs(x1 - x0) / 2) * sx,
      hd: (Math.abs(z1 - z0) / 2) * sz,
      rot,
      top: c.y,
      tag: opts.tag,
      group: opts.group,
      handle: opts.handle,
      below: opts.below,
    };
    if (opts.top1 !== undefined) {
      // Rampe: Höhe an z0 (lokal −hd) bzw. z1 (+hd); z1 > z0 vorausgesetzt
      const lo = Math.min(z0, z1);
      wb.top = _walkC.set((x0 + x1) / 2, top, lo).applyMatrix4(M).y;
      wb.top1 = a.y;
    }
    this.ctx.walk.push(wb);
  }

  /** leere Felder früherer Gebäude weiterverwenden (`flush` übergibt Kopien) */
  private readonly spare: FloatList[] = [];
  private list(): FloatList {
    return this.spare.pop() ?? new FloatList();
  }

  private bucket(mat0: THREE.Material, o: PO, size: number): Bucket {
    let mat = mat0;
    const al = aliases.get(mat0);
    if (al) {
      mat = al.mat;
      if (al.color && o.color === undefined) o = { ...o, color: al.color };
    }
    const vc = (mat as THREE.MeshStandardMaterial).vertexColors === true;
    const col = vc ? new THREE.Color(o.color ?? '#ffffff') : null;
    let detail: SinkDetail = o.detail ?? this.detail;
    if (o.detail === undefined && this.ctx && this.auto && !glows(mat)) detail = autoDetail(detail, size);
    const cast = detail === 'fine' || detail === 'mid' ? false : o.cast ?? this.castDefault;
    const recv = o.recv ?? this.recvDefault;
    const key = `${mat.uuid}|${col ? col.getHexString() : ''}|${cast ? 1 : 0}${recv ? 1 : 0}|${detail}`;
    let b = this.buckets.get(key);
    if (!b) {
      b = { mat, color: col, cast, recv, detail, pos: this.list(), nor: this.list(), uv: this.list(), col: col ? this.list() : null };
      this.buckets.set(key, b);
    }
    return b;
  }

  /** Kern: Dreiecksliste (nicht indiziert) im Primitiv-Raum, platziert mit m im aktuellen Rahmen */
  tris(mat: THREE.Material, Pa: ArrayLike<number>, Na: ArrayLike<number> | null, UVa: ArrayLike<number> | null, m: THREE.Matrix4 | null, o: PO = {}): void {
    const T = m ? _T.multiplyMatrices(this.frame, m) : _T.copy(this.frame);
    _NM.getNormalMatrix(T);
    const e = T.elements;
    const nm = _NM.elements;
    const mode: UVMode = o.uv ?? 'world';
    const s = o.s ?? 2;
    const n = Math.floor(Pa.length / 3);
    // Größe des Teils (lokale Bounding-Box × Skalierung) → automatische Einstufung (winzig → fein, klein → nah)
    let size = Infinity;
    if (this.ctx && this.auto && this.detail !== 'fine' && o.detail === undefined && n > 0) {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let i = 0; i < n; i++) {
        const x = Pa[i * 3], y = Pa[i * 3 + 1], z = Pa[i * 3 + 2];
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
      const sx = Math.hypot(e[0], e[1], e[2]), sy = Math.hypot(e[4], e[5], e[6]), sz = Math.hypot(e[8], e[9], e[10]);
      size = Math.max((x1 - x0) * sx, (y1 - y0) * sy, (z1 - z0) * sz);
    }
    const b = this.bucket(mat, o, size);
    let long = 1;
    if (mode === 'beam') {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let i = 0; i < n; i++) {
        const x = Pa[i * 3], y = Pa[i * 3 + 1], z = Pa[i * 3 + 2];
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
      const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
      long = dx >= dy && dx >= dz ? 0 : dy >= dz ? 1 : 2;
    }
    const cap = Math.floor(n / 3) * 9;
    b.pos.reserve(cap);
    b.nor.reserve(cap);
    b.uv.reserve((cap / 3) * 2);
    b.col?.reserve(cap);
    const pos = b.pos.a, nor = b.nor.a, uvs = b.uv.a, cols = b.col ? b.col.a : null;
    let ip = b.pos.length, iu = b.uv.length;
    const be = this.base.elements, bn = this.baseN.elements;
    const bc = b.color;
    const gr = o.grime;
    const vcol = o.vcol;
    const tone = this.tone;
    const lp = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    const wp = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i + 2 < n; i += 3) {
      for (let k = 0; k < 3; k++) {
        const j = (i + k) * 3;
        const x = Pa[j], y = Pa[j + 1], z = Pa[j + 2];
        lp[k * 3] = x; lp[k * 3 + 1] = y; lp[k * 3 + 2] = z;
        wp[k * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
        wp[k * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
        wp[k * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      }
      // Flächennormale (lokal)
      const ux = lp[3] - lp[0], uy = lp[4] - lp[1], uz = lp[5] - lp[2];
      const vx = lp[6] - lp[0], vy = lp[7] - lp[1], vz = lp[8] - lp[2];
      let lnx = uy * vz - uz * vy, lny = uz * vx - ux * vz, lnz = ux * vy - uy * vx;
      // transformiert
      let wnx = nm[0] * lnx + nm[3] * lny + nm[6] * lnz;
      let wny = nm[1] * lnx + nm[4] * lny + nm[7] * lnz;
      let wnz = nm[2] * lnx + nm[5] * lny + nm[8] * lnz;
      const wl = Math.sqrt(wnx * wnx + wny * wny + wnz * wnz);
      if (wl < 1e-12) continue; // entartet
      wnx /= wl; wny /= wl; wnz /= wl;
      const ll = Math.sqrt(lnx * lnx + lny * lny + lnz * lnz) || 1;
      lnx /= ll; lny /= ll; lnz /= ll;
      for (let k = 0; k < 3; k++) {
        let qx = wnx, qy = wny, qz = wnz;
        if (Na) {
          const j = (i + k) * 3;
          const ax = Na[j], ay = Na[j + 1], az = Na[j + 2];
          qx = nm[0] * ax + nm[3] * ay + nm[6] * az;
          qy = nm[1] * ax + nm[4] * ay + nm[7] * az;
          qz = nm[2] * ax + nm[5] * ay + nm[8] * az;
          const ql = Math.sqrt(qx * qx + qy * qy + qz * qz) || 1;
          qx /= ql; qy /= ql; qz /= ql;
        }
        if (this.baseId) {
          pos[ip] = wp[k * 3]; pos[ip + 1] = wp[k * 3 + 1]; pos[ip + 2] = wp[k * 3 + 2];
          nor[ip] = qx; nor[ip + 1] = qy; nor[ip + 2] = qz;
        } else {
          const x = wp[k * 3], y = wp[k * 3 + 1], z = wp[k * 3 + 2];
          pos[ip] = be[0] * x + be[4] * y + be[8] * z + be[12];
          pos[ip + 1] = be[1] * x + be[5] * y + be[9] * z + be[13];
          pos[ip + 2] = be[2] * x + be[6] * y + be[10] * z + be[14];
          nor[ip] = bn[0] * qx + bn[3] * qy + bn[6] * qz;
          nor[ip + 1] = bn[1] * qx + bn[4] * qy + bn[7] * qz;
          nor[ip + 2] = bn[2] * qx + bn[5] * qy + bn[8] * qz;
        }
        let u = 0, v = 0;
        if (mode === 'keep' && UVa) {
          u = UVa[(i + k) * 2];
          v = UVa[(i + k) * 2 + 1];
        } else if (mode === 'world' || (mode === 'keep' && !UVa)) {
          boxProj(wp[k * 3], wp[k * 3 + 1], wp[k * 3 + 2], wnx, wny, wnz);
          u = bpU / s; v = bpV / s;
        } else if (mode === 'face') {
          boxProj(lp[k * 3], lp[k * 3 + 1], lp[k * 3 + 2], lnx, lny, lnz);
          u = bpU / s; v = bpV / s;
        } else {
          // beam
          const ax = Math.abs(lnx), ay = Math.abs(lny), az = Math.abs(lnz);
          const dom = ay >= ax && ay >= az ? 1 : ax >= az ? 0 : 2;
          if (dom === long) {
            boxProj(lp[k * 3], lp[k * 3 + 1], lp[k * 3 + 2], lnx, lny, lnz);
            u = bpU;
            v = bpV;
          } else {
            const other = 3 - dom - long;
            u = lp[k * 3 + other];
            v = lp[k * 3 + long];
          }
          u /= s; v /= s;
        }
        uvs[iu++] = u;
        uvs[iu++] = v;
        if (cols && bc) {
          if (vcol || tone) {
            const j = (i + k) * 3;
            const f = tone ? tone(wp[k * 3], wp[k * 3 + 1], wp[k * 3 + 2]) : 1;
            // Verschattetes wird eine Spur wärmer (Streulicht vom Boden) statt nur grau
            const w = 1 - f;
            const r = vcol ? vcol[j] : 1, g = vcol ? vcol[j + 1] : 1, bl = vcol ? vcol[j + 2] : 1;
            cols[ip] = bc.r * r * (f + w * 0.03); cols[ip + 1] = bc.g * g * f; cols[ip + 2] = bc.b * bl * (f - w * 0.03);
          } else if (gr) {
            // Verfärbung nach Rahmenhöhe: dunkler, etwas wärmer/erdiger
            const t = Math.min(1, Math.max(0, (wp[k * 3 + 1] - gr.y0) / Math.max(1e-4, gr.y1 - gr.y0)));
            const f = gr.f + (1 - gr.f) * t;
            cols[ip] = bc.r * f; cols[ip + 1] = bc.g * (f * 0.97 + 0.03 * t); cols[ip + 2] = bc.b * (f * 0.9 + 0.1 * t);
          } else {
            cols[ip] = bc.r; cols[ip + 1] = bc.g; cols[ip + 2] = bc.b;
          }
        }
        ip += 3;
      }
      this.triCount++;
    }
    b.pos.length = b.nor.length = ip;
    b.uv.length = iu;
    if (b.col) b.col.length = ip;
  }

  box(mat: THREE.Material, w: number, h: number, d: number, m: THREE.Matrix4 | null, o: PO = {}): void {
    let cnt = 36;
    if (o.skip) {
      cnt = 0;
      for (let f = 0; f < 6; f++) {
        if (o.skip & (1 << f)) continue;
        for (let k = 0; k < 18; k++) {
          const src = f * 18 + k;
          const s = src % 3;
          _scratch[cnt * 3 + k] = BOX_P[src] * (s === 0 ? w : s === 1 ? h : d);
        }
        cnt += 6;
      }
      // Normalen/UVs passend filtern
      const N = new Float32Array(cnt * 3);
      const UV = new Float32Array(cnt * 2);
      let c = 0;
      for (let f = 0; f < 6; f++) {
        if (o.skip & (1 << f)) continue;
        N.set(BOX_N.subarray(f * 18, f * 18 + 18), c * 3);
        UV.set(BOX_UV.subarray(f * 12, f * 12 + 12), c * 2);
        c += 6;
      }
      this.tris(mat, _scratch.subarray(0, cnt * 3), N, UV, m, o);
      return;
    }
    for (let i = 0; i < 108; i += 3) {
      _scratch[i] = BOX_P[i] * w;
      _scratch[i + 1] = BOX_P[i + 1] * h;
      _scratch[i + 2] = BOX_P[i + 2] * d;
    }
    this.tris(mat, _scratch, BOX_N, BOX_UV, m, o);
  }

  /** Quader mit Mittelpunkt (x,y,z) */
  boxAt(mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, o: PO = {}, ry = 0, rx = 0, rz = 0): void {
    this.box(mat, w, h, d, P(x, y, z, ry, rx, rz), o);
  }

  /** Quader zwischen y0 und y1 (Grundfläche zentriert in x,z) */
  boxY(mat: THREE.Material, x: number, y0: number, y1: number, z: number, w: number, d: number, o: PO = {}, ry = 0): void {
    if (y1 - y0 <= 1e-4) return;
    this.box(mat, w, y1 - y0, d, P(x, (y0 + y1) / 2, z, ry), o);
  }

  /**
   * LOOK: Wandkörper zwischen y0 und y1 mit Sockelverfärbung – unteres Band (Höhe `band`) verläuft von Faktor `f`
   * zu voller Farbe, darüber normal. Gleiche Außenform wie `boxY` (die innere Trennfläche entfällt).
   */
  grimeBoxY(mat: THREE.Material, x: number, y0: number, y1: number, z: number, w: number, d: number, o: PO, band = 0.7, f = 0.72, ry = 0): void {
    const ym = Math.min(y1, y0 + band);
    const sk = o.skip ?? 0;
    if (y1 - ym > 0.02) {
      this.boxY(mat, x, y0, ym, z, w, d, { ...o, skip: sk | SKIP_PY, grime: { y0, y1: ym, f } }, ry);
      this.boxY(mat, x, ym, y1, z, w, d, { ...o, skip: sk | SKIP_NY }, ry);
    } else this.boxY(mat, x, y0, y1, z, w, d, { ...o, grime: { y0, y1: y0 + band, f } }, ry);
  }

  /** Balken zwischen zwei Punkten (Querschnitt w × h; h entlang 'up') */
  beam(mat: THREE.Material, a: V3, b: V3, w: number, h: number, o: PO = {}, up: V3 = [0, 1, 0]): void {
    const { m, len } = basisBetween(a, b, up);
    if (len < 1e-4) return;
    this.box(mat, len, h, w, m, { uv: 'beam', s: 1, ...o });
  }

  /** beliebige Geometrie */
  geo(mat: THREE.Material, g: THREE.BufferGeometry, m: THREE.Matrix4 | null, o: PO = {}): void {
    const a = geoArrays(g);
    this.tris(mat, a.P, a.N, a.UV, m, o);
  }

  /** Zylinder zwischen zwei Punkten */
  cylBetween(mat: THREE.Material, a: V3, b: V3, r: number, seg = 8, o: PO = {}, r2 = r, open = false): void {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return;
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx / len, dy / len, dz / len));
    const m = new THREE.Matrix4().compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), q, _one);
    this.geo(mat, cylGeo(r2, r, len, seg, open), m, o);
  }

  /** konvexes Polygon (Fächer). hint: ungefähre Außenrichtung → Umlaufsinn wird angepasst */
  poly(mat: THREE.Material, pts: V3[], o: PO = {}, uvs?: [number, number][], hint?: V3): void {
    if (pts.length < 3) return;
    // Newell-Normale
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      nx += (a[1] - b[1]) * (a[2] + b[2]);
      ny += (a[2] - b[2]) * (a[0] + b[0]);
      nz += (a[0] - b[0]) * (a[1] + b[1]);
    }
    let order = pts.map((_, i) => i);
    if (hint && nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) order = order.reverse();
    const tp: number[] = [];
    const tu: number[] = [];
    for (let i = 1; i + 1 < order.length; i++) {
      for (const k of [order[0], order[i], order[i + 1]]) {
        tp.push(pts[k][0], pts[k][1], pts[k][2]);
        if (uvs) tu.push(uvs[k][0], uvs[k][1]);
      }
    }
    this.tris(mat, tp, null, uvs ? tu : null, null, uvs ? { ...o, uv: 'keep' } : o);
  }

  isEmpty(): boolean {
    for (const b of this.buckets.values()) if (b.pos.length) return false;
    return true;
  }

  /**
   * Alles an ctx.sink übergeben (statische Geometrie). Alle Eimer dieses Sammlers bekommen denselben Bezugspunkt
   * (`anchor` bzw. Mitte der Gesamt-Bounding-Box), damit ein Gebäude geschlossen in EINER Detailzelle landet.
   */
  flush(): void {
    if (!this.ctx) throw new Error('Acc ohne BuildContext');
    let anchor: { x: number; z: number } | undefined = this.anchor ?? undefined;
    if (!anchor) {
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (const b of this.buckets.values()) {
        const p = b.pos.a;
        for (let i = 0; i < b.pos.length; i += 3) {
          if (p[i] < x0) x0 = p[i]; if (p[i] > x1) x1 = p[i];
          if (p[i + 2] < z0) z0 = p[i + 2]; if (p[i + 2] > z1) z1 = p[i + 2];
        }
      }
      if (x0 <= x1) anchor = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
    }
    for (const b of this.buckets.values()) {
      if (!b.pos.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(b.pos.view(), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(b.nor.view(), 3));
      g.setAttribute('uv', new THREE.BufferAttribute(b.uv.view(), 2));
      if (b.col) g.setAttribute('color', new THREE.BufferAttribute(b.col.view(), 3));
      this.ctx.sink.add(g, b.mat, undefined, {
        uv: 'keep',
        keepColors: !!b.col,
        color: b.color ? `#${b.color.getHexString()}` : undefined,
        castShadow: b.cast,
        receiveShadow: b.recv,
        detail: b.detail,
        exactDetail: true,
        anchor,
      });
      g.dispose();
    }
    for (const b of this.buckets.values()) for (const l of [b.pos, b.nor, b.uv, b.col]) if (l) {
      l.length = 0;
      this.spare.push(l);
    }
    this.buckets.clear();
  }

  /** Als eigenständige Meshes (bewegliche Objekte): pro Material ein Mesh, Vertex-Farben je Eimer */
  toGroup(name = ''): THREE.Group {
    const group = new THREE.Group();
    group.name = name;
    const byMat = new Map<THREE.Material, Bucket[]>();
    for (const b of this.buckets.values()) {
      if (!b.pos.length) continue;
      let arr = byMat.get(b.mat);
      if (!arr) byMat.set(b.mat, (arr = []));
      arr.push(b);
    }
    for (const [mat, list] of byMat) {
      const n = list.reduce((s, b) => s + b.pos.length, 0);
      const pos = new Float32Array(n);
      const nor = new Float32Array(n);
      const uv = new Float32Array((n / 3) * 2);
      const vc = (mat as THREE.MeshStandardMaterial).vertexColors === true;
      const col = vc ? new Float32Array(n) : null;
      let o = 0;
      let cast = false, recv = false;
      for (const b of list) {
        pos.set(b.pos.view(), o);
        nor.set(b.nor.view(), o);
        uv.set(b.uv.view(), (o / 3) * 2);
        if (col && b.col) col.set(b.col.view(), o);
        else if (col && b.color) for (let i = 0; i < b.pos.length; i += 3) {
          col[o + i] = b.color.r; col[o + i + 1] = b.color.g; col[o + i + 2] = b.color.b;
        }
        o += b.pos.length;
        cast ||= b.cast;
        recv ||= b.recv;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const ig = indexGeometry(g);
      ig.computeBoundingSphere();
      const mesh = new THREE.Mesh(ig, mat);
      mesh.castShadow = cast;
      mesh.receiveShadow = recv;
      group.add(mesh);
    }
    this.buckets.clear();
    return group;
  }
}

let bpU = 0, bpV = 0;
/** Box-Projektion (dominante Normalenachse), seitenrichtig von außen; Ergebnis in `bpU`/`bpV` (kein Feld je Ecke) */
function boxProj(x: number, y: number, z: number, nx: number, ny: number, nz: number): void {
  const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
  if (ay >= ax && ay >= az) {
    bpU = x;
    bpV = ny >= 0 ? -z : z;
  } else if (ax >= az) {
    bpU = nx >= 0 ? -z : z;
    bpV = y;
  } else {
    bpU = nz >= 0 ? x : -x;
    bpV = y;
  }
}

// ───────────────────────── Farbe ─────────────────────────
const _c1 = new THREE.Color();
const _c2 = new THREE.Color();
export function shade(hex: THREE.ColorRepresentation, f: number): string {
  _c1.set(hex).multiplyScalar(f);
  _c1.r = Math.min(1, _c1.r); _c1.g = Math.min(1, _c1.g); _c1.b = Math.min(1, _c1.b);
  return `#${_c1.getHexString()}`;
}
export function mix(a: THREE.ColorRepresentation, b: THREE.ColorRepresentation, t: number): string {
  _c1.set(a);
  _c2.set(b);
  _c1.lerp(_c2, t);
  return `#${_c1.getHexString()}`;
}
export function pick<T>(rnd: () => number, arr: readonly T[]): T {
  return arr[Math.floor(rnd() * arr.length) % arr.length];
}
