import * as THREE from 'three';
import { clamp, lerp, smoothstep, type SkinW } from './meshBuilder';
import type { BodySpec } from './proportions';
import { B, BONE_COUNT, PARENT } from './rig';

/**
 * Bewegliches Tuch und Haar (3.3): Umhang, langes Haar, Zöpfe und Bärte hängen an eigenen Knochen, die eine kleine
 * Stoffsimulation führt.
 *
 * Aufbau (`SwingRig`, unveränderlich, je Körper): Jedes Teil ist ein Netz aus Spalten × Reihen von Knoten. Reihe 0 ist
 * am Körper befestigt, jede weitere Reihe bekommt je Knoten einen Knochen hinter dem festen Skelett. `swingSkin`
 * verteilt die Punkte der Geometrie auf die umliegenden vier Knoten.
 *
 * Bewegung (`SwingSim`, je Figur): Die Knoten sind Massenpunkte im Raum der Figur. Sie behalten ihre Geschwindigkeit in
 * der Welt (Anlaufen, Anhalten, Drehen und Springen wirken von selbst), pendeln um ihre modellierte Ruhelage, spüren
 * Fahrtwind und Wetter und gleiten an Rumpf, Kopf, Armen und Beinen entlang. In Ruhe steht genau die modellierte Form.
 */

const { abs, sqrt, sin, cos, max, min, hypot } = Math;

/** Obergrenze je Figur: 144 Knochen passen in eine Knochentextur von 24 × 24 Bildpunkten (bis 100 in 20 × 20) */
export const MAX_SWING_BONES = 144 - BONE_COUNT;

/** Was das Teil am Körper berührt: Umhang (hinter dem Körper), Haar im Rücken, Haar oder Bart vorn */
export type SwingKind = 'cloak' | 'back' | 'front';

export interface SwingDef {
  kind: SwingKind;
  cols: number;
  /** bewegliche Reihen (ohne die befestigte) */
  rows: number;
  /** Ruhelage je Knoten, Reihe 0 (befestigt) zuerst */
  rest: THREE.Vector3[];
  /** Körperknochen, denen die Ruhelage je Reihe folgt */
  follow: (row: number, col: number) => SkinW;
  /** Anteil, mit dem das Teil senkrecht hängt, statt sich mit dem Körper zu neigen */
  hang: number;
  /** Rückstellkraft (1 = freies Pendel) */
  stiff: number;
  /** Luftwiderstand (1 = Tuch) und innere Dämpfung (1/s) */
  air: number;
  damp: number;
  /** Abstand der Knoten zum Körper (Stoffdicke, Falten) */
  pad: number;
  /** größter Ausschlag aus der Ruhelage, gemessen an der Länge ab dem Ansatz */
  reach: number;
}

export interface SwingPatch extends Omit<SwingDef, 'rest' | 'follow'> {
  name: string;
  /** erster Knochen (Reihe 1, Spalte 0) */
  first: number;
  rest: Float64Array;
  follow: SkinW[];
}

/** Alle beweglichen Teile eines Körpers; die Bauteile melden sie beim Aufbau an (in jeder Detailstufe gleich) */
export class SwingRig {
  readonly patches: SwingPatch[] = [];
  /** Anzahl der zusätzlichen Knochen */
  count = 0;
  /** Körper als Hindernis */
  body: SwingBody | null = null;

  /** Teil anlegen oder das schon angelegte liefern; null, wenn keine Knochen mehr frei sind */
  patch(name: string, make: () => SwingDef): SwingPatch | null {
    const have = this.patches.find((p) => p.name === name);
    if (have) return have;
    const d = make();
    const n = d.cols * d.rows;
    if (this.count + n > MAX_SWING_BONES) return null;
    const rest = new Float64Array(d.rest.length * 3);
    d.rest.forEach((p, i) => p.toArray(rest, i * 3));
    const p: SwingPatch = {
      name, kind: d.kind, cols: d.cols, rows: d.rows, hang: d.hang, stiff: d.stiff, air: d.air, damp: d.damp, pad: d.pad, reach: d.reach,
      first: BONE_COUNT + this.count, rest, follow: d.rest.map((_, i) => d.follow(Math.floor(i / d.cols), i % d.cols)),
    };
    this.patches.push(p);
    this.count += n;
    return p;
  }
}

// ───────────────────────────── Bindung der Geometrie ─────────────────────────────

/** Reihe (0 … rows, gebrochen) zur Höhe y, für hängende Teile mit nach unten geordneten Reihen */
export function swingRow(p: SwingPatch, y: number): number {
  const yAt = (r: number): number => p.rest[(r * p.cols + (p.cols >> 1)) * 3 + 1];
  if (y >= yAt(0)) return 0;
  for (let r = 0; r < p.rows; r++) {
    const a = yAt(r), b = yAt(r + 1);
    if (y >= b) return r + (a - y) / max(1e-6, a - b);
  }
  return p.rows;
}

/** Spalte (0 … cols − 1, gebrochen) zur seitlichen Lage x in Reihe v */
export function swingCol(p: SwingPatch, x: number, v: number): number {
  const r = min(p.rows - 1, Math.floor(v)), f = v - r;
  const xAt = (c: number): number => lerp(p.rest[(r * p.cols + c) * 3], p.rest[((r + 1) * p.cols + c) * 3], f);
  const dir = p.cols > 1 && xAt(p.cols - 1) < xAt(0) ? -1 : 1;
  if ((x - xAt(0)) * dir <= 0) return 0;
  for (let c = 0; c < p.cols - 1; c++) if ((x - xAt(c + 1)) * dir <= 0) return c + (x - xAt(c)) / (xAt(c + 1) - xAt(c));
  return p.cols - 1;
}

/** Hautgewichte an der Stelle (Spalte u, Reihe v); `top` = Bindung oberhalb der ersten beweglichen Reihe */
export function swingSkin(p: SwingPatch, u: number, v: number, top: SkinW): SkinW {
  if (v <= 0) return top;
  const r = min(p.rows - 1, Math.floor(v)), c = clamp(Math.floor(u), 0, max(0, p.cols - 2));
  const fv = smoothstep(0, 1, v - r), fu = p.cols > 1 ? smoothstep(0, 1, u - c) : 0;
  const bs: number[] = [], ws: number[] = [];
  const add = (b: number, w: number): void => {
    if (w < 1e-4) return;
    const i = bs.indexOf(b);
    if (i >= 0) ws[i] += w;
    else {
      bs.push(b);
      ws.push(w);
    }
  };
  const node = (row: number, w: number): void => {
    if (row === 0) {
      add(top.b0, w * (1 - top.w1 - top.w2 - top.w3));
      add(top.b1, w * top.w1);
      add(top.b2, w * top.w2);
      add(top.b3, w * top.w3);
      return;
    }
    const b = p.first + (row - 1) * p.cols + c;
    add(b, w * (1 - fu));
    if (p.cols > 1) add(b + 1, w * fu);
  };
  node(r, 1 - fv);
  node(r + 1, fv);
  while (bs.length > 4) {
    let k = 0;
    for (let i = 1; i < ws.length; i++) if (ws[i] < ws[k]) k = i;
    bs.splice(k, 1);
    ws.splice(k, 1);
  }
  const sum = ws.reduce((a, b) => a + b, 0);
  return {
    b0: bs[0], b1: bs[1] ?? 0, w1: (ws[1] ?? 0) / sum, b2: bs[2] ?? 0, w2: (ws[2] ?? 0) / sum, b3: bs[3] ?? 0, w3: (ws[3] ?? 0) / sum,
  };
}

/** Hautgewichte nach der Lage eines Punkts: Reihe aus der Höhe, Spalte aus x (Vorhang, Bart, Strähnen) */
export function swingSkinAt(p: SwingPatch, x: number, y: number, top: SkinW): SkinW {
  const v = swingRow(p, y);
  return v <= 0 ? top : swingSkin(p, p.cols > 1 ? swingCol(p, x, v) : 0, v, top);
}

/** Punkt eines fallenden Linienzugs auf Höhe y (von unten gesucht) */
export function strandAt(pts: THREE.Vector3[], y: number): THREE.Vector3 {
  for (let i = pts.length - 1; i > 0; i--) {
    const a = pts[i - 1], b = pts[i];
    if (a.y >= y && b.y < y) return a.clone().lerp(b, (a.y - y) / (a.y - b.y));
  }
  const p = (y > pts[0].y ? pts[0] : pts[pts.length - 1]).clone();
  p.y = y;
  return p;
}

// ───────────────────────────── Körper als Hindernis ─────────────────────────────

export interface SwingLimb {
  a: number;
  b: number;
  ra: number;
  rb: number;
}

/** Vereinfachter bekleideter Körper: Rumpfquerschnitte (Ruhelage), Kopf, Arme und Beine */
export interface SwingBody {
  /** Rumpf und Schoß: Höhen von unten nach oben mit halber Breite und Tiefe vorn/hinten */
  y0: number;
  dy: number;
  rx: Float64Array;
  zf: Float64Array;
  zb: Float64Array;
  /** ab hier folgt der Rumpf der Brust, darunter dem Becken */
  waist: number;
  head: { c: THREE.Vector3; hw: number; hh: number; hd: number };
  limbs: SwingLimb[];
  /** Schwanz: Der Umhang liegt darüber wie über einer Stange (leer ohne Schwanz) */
  tail: SwingLimb[];
  /** halbe Breite, auf der der Schwanz den Stoff anhebt (m) */
  tent: number;
}

// ───────────────────────────── Wind ─────────────────────────────

const wind = { x: 0, z: 0 };
/** Wetter für alle Figuren: Windrichtung (Welt) und Stärke (m/s); in Räumen 0 */
export function setFigureWind(x: number, z: number, speed: number): void {
  const l = hypot(x, z);
  wind.x = l > 1e-6 ? (x / l) * speed : 0;
  wind.z = l > 1e-6 ? (z / l) * speed : 0;
}

// ───────────────────────────── Simulation ─────────────────────────────

/** fester Rechenschritt und Höchstzahl der Schritte je Aufruf */
const STEP = 1 / 60;
const MAX_STEPS = 4;
const G = 9.81;
/** Anteil eines Stoßes, den der Stoff schluckt */
const SOFT = 0.6;
/** Knochen, deren Lage für Befestigung und Hindernisse gebraucht wird */
const FK = B.TAIL3 + 1;

interface PatchState {
  p: SwingPatch;
  n: number;
  /** Ort, Geschwindigkeit (Welt, in Achsen der Figur), Ruhelage dieses und des letzten Aufrufs */
  x: Float64Array;
  v: Float64Array;
  goal: Float64Array;
  prev: Float64Array;
  /** 1 = Figur aufrecht, 0 = sie liegt: Der Stoff bleibt dann am Körper liegen, statt zu hängen */
  up: number;
  /** Normale des Tuchs und Querachse der Ruhelage */
  nrm: Float64Array;
  side: Float64Array;
  /** Ausgangsrahmen je Knoten (3 × 3) */
  frame: Float64Array;
  /** Rückstellkraft je Reihe (1/s²) und größter Ausschlag (m) */
  pull: Float64Array;
  far: Float64Array;
  /** Längen: nach oben, zur nächsten Spalte, beide Schrägen; `bend` = kürzester Abstand zur übernächsten Reihe */
  rise: Float64Array;
  across: Float64Array;
  dia: Float64Array;
  dib: Float64Array;
  bend: Float64Array;
  /**
   * Prüfpunkte für Hindernisse: alle freien Knoten und die Mitten der senkrechten Kanten (Knotenpaar a, b), dazu die
   * erlaubte Tiefe je Punkt und Hindernis – was in der Ruhelage anliegt, darf dort liegen
   */
  pa: Uint16Array;
  pb: Uint16Array;
  limb: Float64Array;
  torso: Float64Array;
  head: Float64Array;
  /** Verschiebung durch Hindernisse in diesem Schritt */
  push: Float64Array;
}

export class SwingSim {
  readonly bones: THREE.Bone[] = [];
  readonly inverses: THREE.Matrix4[] = [];
  private readonly parts: PatchState[];
  private readonly rq = new Float64Array(FK * 4);
  private readonly rp = new Float64Array(FK * 3);
  private readonly restB: THREE.Vector3[];
  private fresh = true;
  private time = 0;
  private readonly seed: number;
  // Bewegung der Figur (Achsen der Figur, geglättet)
  private vx = 0;
  private vy = 0;
  private vz = 0;
  private wy = 0;
  private lx = NaN;
  private ly = 0;
  private lz = 0;
  private lyaw = 0;
  private wxf = 0;
  private wzf = 0;
  private ground = 0;

  constructor(rig: SwingRig, bs: BodySpec, private readonly body: SwingBody, private readonly figure: THREE.Bone[]) {
    this.restB = bs.bones;
    this.seed = (bs.seed % 97) * 0.13;
    // Ruhelage des Skeletts für das Eichen der Hindernisse
    for (let i = 0; i < FK; i++) {
      this.rq[i * 4 + 3] = 1;
      bs.bones[i].toArray(this.rp, i * 3);
    }
    this.parts = rig.patches.map((p) => this.prepare(p));
    for (let i = 0; i < rig.count; i++) {
      const b = new THREE.Bone();
      b.name = 'swing' + i;
      b.matrixAutoUpdate = false;
      this.bones.push(b);
      this.inverses.push(new THREE.Matrix4());
    }
    for (const s of this.parts) {
      for (let i = s.p.cols; i < s.n; i++) {
        const k = s.p.first - BONE_COUNT + i - s.p.cols, r = s.p.rest;
        this.inverses[k].makeTranslation(-r[i * 3], -r[i * 3 + 1], -r[i * 3 + 2]);
      }
    }
  }

  private prepare(p: SwingPatch): PatchState {
    const { cols, rows, rest } = p, n = cols * (rows + 1);
    const f = (k: number): Float64Array => new Float64Array(n * k);
    const s: PatchState = {
      p, n, x: Float64Array.from(rest), v: f(3), goal: Float64Array.from(rest), prev: Float64Array.from(rest), up: 1, nrm: f(3), side: f(3), frame: f(9),
      pull: new Float64Array(rows + 1), far: new Float64Array(rows + 1), rise: f(1), across: f(1), dia: f(1), dib: f(1), bend: f(1),
      pa: new Uint16Array((n - cols) * 2), pb: new Uint16Array((n - cols) * 2),
      limb: new Float64Array((n - cols) * 2 * this.body.limbs.length), torso: f(4), head: f(2), push: f(3),
    };
    const dist = (a: number, b: number): number => hypot(rest[a * 3] - rest[b * 3], rest[a * 3 + 1] - rest[b * 3 + 1], rest[a * 3 + 2] - rest[b * 3 + 2]);
    for (let i = 0; i < n; i++) {
      s.side[i * 3] = 1;
      if (i >= cols) s.rise[i] = dist(i, i - cols);
      if (i % cols < cols - 1) {
        s.across[i] = dist(i, i + 1);
        if (i >= cols) {
          s.dia[i] = dist(i + 1, i - cols);
          s.dib[i] = dist(i, i - cols + 1);
        }
      }
    }
    // Knicke glätten – aber nie über die modellierte Biegung hinaus (Pferdeschwanz)
    for (let i = cols * 2; i < n; i++) s.bend[i] = min((s.rise[i] + s.rise[i - cols]) * (p.kind === 'cloak' ? 0.72 : 0.9), dist(i, i - cols * 2) * 0.98);
    let depth = 0;
    for (let r = 1; r <= rows; r++) {
      depth += s.rise[r * cols + (cols >> 1)];
      s.pull[r] = (p.stiff * G) / max(0.05, depth);
      s.far[r] = p.reach * depth;
    }
    for (let i = 0; i < n; i++) this.nodeFrame(s, i, s.frame, i * 9);
    // Hindernisse eichen: Was in der Ruhelage schon anliegt, darf dort liegen bleiben
    const L = this.body.limbs.length;
    for (let i = 0; i < s.pa.length; i++) {
      const mid = i >= n - cols, b = (mid ? i - n + cols : i) + cols, a = mid ? b - cols : b;
      s.pa[i] = a;
      s.pb[i] = b;
      const X = (rest[a * 3] + rest[b * 3]) / 2, Y = (rest[a * 3 + 1] + rest[b * 3 + 1]) / 2, Z = (rest[a * 3 + 2] + rest[b * 3 + 2]) / 2;
      for (let k = 0; k < L; k++) {
        this.closest(this.body.limbs[k], X, Y, Z);
        s.limb[i * L + k] = min(this.cr + p.pad, hypot(X - this.cx, Y - this.cy, Z - this.cz) - 0.001);
      }
      const front = p.kind === 'front';
      s.torso[i * 2] = s.torso[i * 2 + 1] = min(0, (front ? Z : -Z) - this.torsoDepth(X, Y, front) - p.pad - 0.001) + p.pad;
      s.head[i] = min(1, this.headDist(X, Y, Z) - 0.01);
    }
    return s;
  }

  // ───────────── Hindernisse ─────────────

  private cx = 0;
  private cy = 0;
  private cz = 0;
  private cr = 0;
  /** nächster Punkt auf einem Glied (Kegelstumpf mit runden Enden) */
  private closest(l: SwingLimb, x: number, y: number, z: number): void {
    const p = this.rp, a = l.a * 3, b = l.b * 3;
    const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2];
    const t = clamp(((x - p[a]) * dx + (y - p[a + 1]) * dy + (z - p[a + 2]) * dz) / max(1e-9, dx * dx + dy * dy + dz * dz), 0, 1);
    this.cx = p[a] + dx * t;
    this.cy = p[a + 1] + dy * t;
    this.cz = p[a + 2] + dz * t;
    this.cr = l.ra + (l.rb - l.ra) * t;
  }

  /** Tiefe des bekleideten Rumpfs an der Stelle (x, y) der Ruhelage; stark negativ neben oder über dem Rumpf */
  private torsoDepth(x: number, y: number, front: boolean): number {
    const b = this.body, n = b.rx.length;
    const q = (y - b.y0) / b.dy;
    if (q < 0 || q > n - 1) return -9;
    const i = min(n - 2, Math.floor(q)), f = q - i, z = front ? b.zf : b.zb;
    const ax = abs(x) / (b.rx[i] + (b.rx[i + 1] - b.rx[i]) * f);
    if (ax >= 1) return -9;
    return (z[i] + (z[i + 1] - z[i]) * f) * sqrt(1 - ax * ax * ax);
  }

  /** Abstandsmaß zum Schädel (1 = auf der Oberfläche) */
  private headDist(x: number, y: number, z: number): number {
    const h = this.body.head;
    return hypot((x - h.c.x) / h.hw, (y - h.c.y) / h.hh, (z - h.c.z) / h.hd);
  }

  private ox = 0;
  private oy = 0;
  private oz = 0;
  /** v mit dem Knochen b drehen (inv: zurück) */
  private turn(b: number, x: number, y: number, z: number, inv: boolean): void {
    const q = this.rq, o = b * 4, s = inv ? -1 : 1;
    const qx = q[o] * s, qy = q[o + 1] * s, qz = q[o + 2] * s, qw = q[o + 3];
    const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
    this.ox = x + qw * tx + qy * tz - qz * ty;
    this.oy = y + qw * ty + qz * tx - qx * tz;
    this.oz = z + qw * tz + qx * ty - qy * tx;
  }
  private toRest(b: number, x: number, y: number, z: number): void {
    const p = this.rp, r = this.restB[b];
    this.turn(b, x - p[b * 3], y - p[b * 3 + 1], z - p[b * 3 + 2], true);
    this.ox += r.x;
    this.oy += r.y;
    this.oz += r.z;
  }

  private readonly P = new Float64Array(3);
  /** Prüfpunkt i aus allen Hindernissen schieben und die Verschiebung auf seine Knoten verteilen */
  private collide(s: PatchState, i: number): void {
    const { p } = s, x = this.P, X = s.x, a = s.pa[i] * 3, b = s.pb[i] * 3, o = 0, front = p.kind === 'front', B0 = this.body;
    // liegend zählt nur der Boden (Rücken und Bauch weisen dann nach oben oder unten)
    const lying = s.up < 0.5;
    let soft = p.kind === 'cloak' ? SOFT : 1;
    const sx = (x[0] = (X[a] + X[b]) / 2), sy = (x[1] = (X[a + 1] + X[b + 1]) / 2), sz = (x[2] = (X[a + 2] + X[b + 2]) / 2);
    // Arme und Beine (Haar: nur Oberarme, damit es nicht in der Schulter verschwindet)
    const L = B0.limbs.length;
    for (let k = p.kind === 'cloak' && !lying ? 0 : L; k < L; k++) {
      this.closest(B0.limbs[k], x[o], x[o + 1], x[o + 2]);
      const R = min(this.cr + p.pad, s.limb[i * L + k]);
      if (R <= 0) continue;
      let dx = x[o] - this.cx, dy = x[o + 1] - this.cy, dz = x[o + 2] - this.cz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= R * R) continue;
      // immer nach hinten ausweichen, nie zwischen Bein und Körper
      const d = sqrt(d2) || 1e-6;
      dx /= d;
      dy /= d;
      dz = min(dz / d, -0.35);
      const m = R / hypot(dx, dy, dz);
      x[o] = this.cx + dx * m;
      x[o + 1] = this.cy + dy * m;
      x[o + 2] = this.cz + dz * m;
    }
    // Schwanz: Der Stoff liegt immer obenauf, neben dem Schwanz fällt er ab. Einseitig, damit er nie auf die Unterseite rutscht
    if (p.kind === 'cloak' && !lying) for (const l of B0.tail) {
      const q = this.rp, la = l.a * 3, lb = l.b * 3;
      let dx = q[lb] - q[la], dy = q[lb + 1] - q[la + 1], dz = q[lb + 2] - q[la + 2];
      const len = hypot(dx, dy, dz) || 1, flat = hypot(dx, dz) / len;
      if (flat < 0.2) continue;
      dx /= len; dy /= len; dz /= len;
      const ex = x[0] - q[la], ey = x[1] - q[la + 1], ez = x[2] - q[la + 2], t = (ex * dx + ey * dy + ez * dz) / len;
      if (t < 0 || t > 1) continue;
      // Achsen: quer (waagrecht) und obenauf
      const ux = dz / flat, uz = -dx / flat, nx = dy * uz, ny = dz * ux - dx * uz, nz = -dy * ux, up = ny < 0 ? -1 : 1;
      const u = (ex * ux + ez * uz) / B0.tent, u2 = u * u;
      if (u2 > 0.95) continue;
      const miss = l.ra + (l.rb - l.ra) * t + p.pad - (B0.tent * 0.55 * u2) / (1 - u2) - (ex * nx + ey * ny + ez * nz) * up;
      if (miss <= 0) continue;
      x[0] += nx * up * miss;
      x[1] += ny * up * miss;
      x[2] += nz * up * miss;
      soft = 1;
    }
    // Rumpf: Brust oben, Becken unten
    for (let k = lying ? 2 : 0; k < 2; k++) {
      const b = k ? B.HIPS : B.CHEST;
      this.toRest(b, x[o], x[o + 1], x[o + 2]);
      if (k ? this.oy > B0.waist + 0.03 : this.oy < B0.waist - 0.03) continue;
      const need = this.torsoDepth(this.ox, this.oy, front) + s.torso[i * 2 + k];
      const miss = need - (front ? this.oz : -this.oz);
      if (miss <= 0 || need < -1) continue; // neben dem Rumpf
      this.turn(b, 0, 0, front ? miss : -miss, false);
      x[o] += this.ox;
      x[o + 1] += this.oy;
      x[o + 2] += this.oz;
    }
    if (p.kind !== 'cloak' && !lying) {
      this.toRest(B.HEAD, x[o], x[o + 1], x[o + 2]);
      const h = B0.head.c, d = this.headDist(this.ox, this.oy, this.oz), lim = s.head[i];
      if (d < lim && d > 1e-4) {
        const m = lim / d - 1;
        this.turn(B.HEAD, (this.ox - h.x) * m, (this.oy - h.y) * m, (this.oz - h.z) * m, false);
        x[o] += this.ox;
        x[o + 1] += this.oy;
        x[o + 2] += this.oz;
      }
    }
    if (x[1] < this.ground) x[1] = this.ground;
    const mx = x[0] - sx, my = x[1] - sy, mz = x[2] - sz;
    if (mx === 0 && my === 0 && mz === 0) return;
    const C = p.cols * 3, W = s.push;
    // sitzt der obere Knoten fest, trägt der untere die ganze Verschiebung (gedämpft über die Durchläufe)
    const k = a < C ? 1.5 : 1;
    X[b] += mx * k; X[b + 1] += my * k; X[b + 2] += mz * k;
    // Hindernisse schieben, sie werfen nicht: Nur ein Teil des Stoßes wird zu Schwung
    const kw = k * soft;
    W[b] += mx * kw; W[b + 1] += my * kw; W[b + 2] += mz * kw;
    if (a !== b && a >= C) {
      X[a] += mx; X[a + 1] += my; X[a + 2] += mz;
      W[a] += mx * soft; W[a + 1] += my * soft; W[a + 2] += mz * soft;
    }
  }

  // ───────────── Rahmen der Knoten ─────────────

  /** Rahmen (längs, quer, senkrecht zum Tuch) aus den Nachbarn */
  private nodeFrame(s: PatchState, i: number, out: Float64Array, o: number): void {
    const { cols, rows } = s.p, x = s.x, r = Math.floor(i / cols), c = i % cols;
    const a = (r > 0 ? i - cols : i) * 3, b = (r < rows ? i + cols : i) * 3;
    let dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2];
    let l = 1 / (sqrt(dx * dx + dy * dy + dz * dz) || 1);
    dx *= l; dy *= l; dz *= l;
    let sx = s.side[i * 3], sy = s.side[i * 3 + 1], sz = s.side[i * 3 + 2];
    if (cols > 1) {
      const e = (c > 0 ? i - 1 : i) * 3, f = (c < cols - 1 ? i + 1 : i) * 3;
      sx = x[f] - x[e]; sy = x[f + 1] - x[e + 1]; sz = x[f + 2] - x[e + 2];
    }
    const k = sx * dx + sy * dy + sz * dz;
    sx -= k * dx; sy -= k * dy; sz -= k * dz;
    l = 1 / (sqrt(sx * sx + sy * sy + sz * sz) || 1);
    sx *= l; sy *= l; sz *= l;
    out[o] = dx; out[o + 1] = dy; out[o + 2] = dz;
    out[o + 3] = sx; out[o + 4] = sy; out[o + 5] = sz;
    out[o + 6] = dy * sz - dz * sy; out[o + 7] = dz * sx - dx * sz; out[o + 8] = dx * sy - dy * sx;
  }

  private readonly F = new Float64Array(9);
  private write(s: PatchState): void {
    const F = this.F, x = s.x;
    for (let i = s.p.cols; i < s.n; i++) {
      this.nodeFrame(s, i, F, 0);
      s.nrm[i * 3] = F[6]; s.nrm[i * 3 + 1] = F[7]; s.nrm[i * 3 + 2] = F[8];
      const R = s.frame, o = i * 9, e = this.bones[s.p.first - BONE_COUNT + i - s.p.cols].matrix.elements;
      // Drehung = Rahmen jetzt · Rahmen in Ruhe (transponiert)
      for (let c = 0; c < 3; c++) {
        const a = R[o + c], b = R[o + 3 + c], d = R[o + 6 + c];
        e[c * 4] = F[0] * a + F[3] * b + F[6] * d;
        e[c * 4 + 1] = F[1] * a + F[4] * b + F[7] * d;
        e[c * 4 + 2] = F[2] * a + F[5] * b + F[8] * d;
      }
      e[12] = x[i * 3]; e[13] = x[i * 3 + 1]; e[14] = x[i * 3 + 2];
    }
  }

  // ───────────── Ablauf ─────────────

  /** Lage der Körperknochen im Raum der Figur */
  private pose(): void {
    const { rq, rp, figure } = this;
    for (let i = 0; i < FK; i++) {
      const b = figure[i], q = b.quaternion, p = b.position, k = PARENT[i];
      if (k < 0) {
        rq[i * 4] = q.x; rq[i * 4 + 1] = q.y; rq[i * 4 + 2] = q.z; rq[i * 4 + 3] = q.w;
        rp[i * 3] = p.x; rp[i * 3 + 1] = p.y; rp[i * 3 + 2] = p.z;
        continue;
      }
      const ax = rq[k * 4], ay = rq[k * 4 + 1], az = rq[k * 4 + 2], aw = rq[k * 4 + 3];
      rq[i * 4] = aw * q.x + ax * q.w + ay * q.z - az * q.y;
      rq[i * 4 + 1] = aw * q.y - ax * q.z + ay * q.w + az * q.x;
      rq[i * 4 + 2] = aw * q.z + ax * q.y - ay * q.x + az * q.w;
      rq[i * 4 + 3] = aw * q.w - ax * q.x - ay * q.y - az * q.z;
      this.turn(k, p.x, p.y, p.z, false);
      rp[i * 3] = rp[k * 3] + this.ox;
      rp[i * 3 + 1] = rp[k * 3 + 1] + this.oy;
      rp[i * 3 + 2] = rp[k * 3 + 2] + this.oz;
    }
  }

  /** Ruhelage aller Knoten zur aktuellen Pose */
  private aim(s: PatchState): void {
    const { p, goal, side } = s, { cols, rest } = p, q = this.rq;
    s.prev.set(goal);
    for (let i = 0; i < s.n; i++) {
      const w = p.follow[i], o = i * 3;
      let gx = 0, gy = 0, gz = 0, sx = 0, sy = 0, sz = 0;
      for (let k = 0; k < 3; k++) {
        const b = k === 0 ? w.b0 : k === 1 ? w.b1 : w.b2, f = k === 0 ? 1 - w.w1 - w.w2 : k === 1 ? w.w1 : w.w2;
        if (f <= 0) continue;
        const r = this.restB[b];
        this.turn(b, rest[o] - r.x, rest[o + 1] - r.y, rest[o + 2] - r.z, false);
        gx += (this.ox + this.rp[b * 3]) * f;
        gy += (this.oy + this.rp[b * 3 + 1]) * f;
        gz += (this.oz + this.rp[b * 3 + 2]) * f;
        this.turn(b, 1, 0, 0, false);
        sx += this.ox * f; sy += this.oy * f; sz += this.oz * f;
      }
      side[o] = sx; side[o + 1] = sy; side[o + 2] = sz;
      const b = w.b0 * 4, x = q[b], y = q[b + 1], z = q[b + 2], ww = q[b + 3];
      if (i === 0) s.up = smoothstep(0.25, 0.7, 1 - 2 * (x * x + z * z));
      else if (i >= cols) {
        // frei hängend: vom Ansatz senkrecht hinab, nur mitgedreht
        const h = p.hang * s.up;
        if (h > 0) {
          let fx = 2 * (x * z + ww * y), fz = 1 - 2 * (x * x + y * y);
          const l = 1 / (hypot(fx, fz) || 1);
          fx *= l; fz *= l;
          const a = (i % cols) * 3, dx = rest[o] - rest[a], dz = rest[o + 2] - rest[a + 2];
          gx = lerp(gx, goal[a] + dx * fz + dz * fx, h);
          gy = lerp(gy, goal[a + 1] + rest[o + 1] - rest[a + 1], h);
          gz = lerp(gz, goal[a + 2] - dx * fx + dz * fz, h);
        }
      }
      goal[o] = gx; goal[o + 1] = gy; goal[o + 2] = gz;
    }
  }

  /** Geschwindigkeit der Figur in ihren eigenen Achsen */
  private track(dt: number, root: THREE.Object3D, speed: number): void {
    const e = root.matrixWorld.elements, yaw = Math.atan2(e[8], e[10]), sc = 1 / (hypot(e[8], e[9], e[10]) || 1);
    const s = sin(yaw), c = cos(yaw);
    if (dt > 0 && !Number.isNaN(this.lx)) {
      const dx = ((e[12] - this.lx) / dt) * sc, dy = ((e[13] - this.ly) / dt) * sc, dz = ((e[14] - this.lz) / dt) * sc;
      let tx = dx * c - dz * s, ty = dy, tz = dx * s + dz * c;
      let w = yaw - this.lyaw;
      if (w > Math.PI) w -= 2 * Math.PI;
      if (w < -Math.PI) w += 2 * Math.PI;
      w = clamp(w / dt, -9, 9);
      // Ortswechsel (Reisen, Hinsetzen) ist keine Bewegung; Laufen auf der Stelle (Charaktererstellung) schon
      if (hypot(tx, ty, tz) > 14) tx = ty = tz = 0;
      else if (hypot(tx, tz) < 0.05 && speed > 0.3) tz = speed;
      // geglättet und auf menschliche Beschleunigung begrenzt (die Spielfigur steht sonst von einem Bild aufs andere)
      const k = 1 - Math.exp(-dt / 0.06), lim = 24 * dt;
      this.vx += clamp((tx - this.vx) * k, -lim, lim);
      this.vy += clamp((clamp(ty, -8, 8) - this.vy) * k, -lim, lim);
      this.vz += clamp((tz - this.vz) * k, -lim, lim);
      this.wy += (w - this.wy) * k;
    }
    this.lx = e[12];
    this.ly = e[13];
    this.lz = e[14];
    this.lyaw = yaw;
    this.wxf = wind.x * c - wind.z * s;
    this.wzf = wind.x * s + wind.z * c;
  }

  /**
   * Nach dem Animator aufrufen (Weltmatrix der Wurzel ist dann aktuell).
   * @param live false: Stoff folgt nur der Pose (ferne Figuren)
   * @param ground Bodenhöhe im Raum der Figur (sitzend unter 0)
   */
  update(dt: number, root: THREE.Object3D, speed: number, live: boolean, ground: number): void {
    if (!this.parts.length) return;
    this.pose();
    this.track(dt, root, speed);
    this.ground = ground + 0.012;
    this.time += dt;
    const steps = min(MAX_STEPS, max(1, Math.round(dt / STEP))), h = min(dt / steps, 1.5 * STEP);
    for (const s of this.parts) {
      this.aim(s);
      if (this.fresh || !live || dt <= 0) {
        if (this.fresh || !live) this.settle(s);
      } else for (let k = 1; k <= steps; k++) this.step(s, h, k / steps);
      this.write(s);
    }
    this.fresh = false;
  }

  /** ohne Schwung in die Ruhelage */
  private settle(s: PatchState): void {
    s.x.set(s.goal);
    for (let i = 0; i < s.n; i++) {
      s.v[i * 3] = this.vx;
      s.v[i * 3 + 1] = this.vy;
      s.v[i * 3 + 2] = this.vz;
    }
    const { cols } = s.p;
    for (let it = 0; it < 3; it++) {
      for (let i = 0; i < s.pa.length; i++) this.collide(s, i);
      for (let i = cols; i < s.n; i++) this.link(s.x, i - cols, i, s.rise[i], 0, 1.01, 0);
    }
  }

  private step(s: PatchState, h: number, f: number): void {
    const { p, n, x, v, goal, prev, nrm } = s, { cols, rows } = p, T = this.T.length >= n * 3 ? this.T : (this.T = new Float64Array(n * 3));
    const { vx, vy, vz } = this, dr = -this.wy * h, c = cos(dr), sn = sin(dr);
    const gust = 0.72 + 0.28 * sin(this.time * 0.83 + this.seed) + 0.2 * sin(this.time * 2.1 + this.seed * 3);
    const stick = 1 + 7 * (1 - s.up), damp = p.damp + 9 * (1 - s.up);
    const wx = this.wxf * gust, wz = this.wzf * gust;
    for (let i = 0; i < n; i++) {
      const o = i * 3;
      const gx = prev[o] + (goal[o] - prev[o]) * f, gy = prev[o + 1] + (goal[o + 1] - prev[o + 1]) * f, gz = prev[o + 2] + (goal[o + 2] - prev[o + 2]) * f;
      if (i < cols) {
        x[o] = gx; x[o + 1] = gy; x[o + 2] = gz;
        continue;
      }
      // Die Figur dreht sich unter dem Stoff weg
      let X = x[o] * c + x[o + 2] * sn, Z = x[o + 2] * c - x[o] * sn, U = v[o] * c + v[o + 2] * sn, W = v[o + 2] * c - v[o] * sn;
      let Y = x[o + 1], V = v[o + 1];
      const r = Math.floor(i / cols), k = s.pull[r] * stick;
      // Luft: quer zum Tuch stark, längs schwach; dahinter löst sich der Strom in Wellen ab
      let ax = wx - U, ay = -V, az = wz - W;
      const sp = sqrt(ax * ax + ay * ay + az * az);
      const nx = nrm[o], ny = nrm[o + 1], nz = nrm[o + 2];
      const flutter = sp * 0.34 * sin(this.time * (3 + 1.9 * sp) - r * 1.25 + (i % cols) * 1.15 + this.seed);
      const an = ax * nx + ay * ny + az * nz + flutter, cw = p.air * (0.25 + 0.2 * sp), ct = cw * 0.3;
      const tn = an * (cw - ct);
      ax = ax * ct + nx * tn; ay = ay * ct + ny * tn; az = az * ct + nz * tn;
      U += (k * (gx - X) + ax - damp * (U - vx)) * h;
      V += (k * (gy - Y) + ay - damp * (V - vy)) * h;
      W += (k * (gz - Z) + az - damp * (W - vz)) * h;
      v[o] = U; v[o + 1] = V; v[o + 2] = W;
      T[o] = X; T[o + 1] = Y; T[o + 2] = Z;
      X += (U - vx) * h;
      Y += (V - vy) * h;
      Z += (W - vz) * h;
      const ex = X - gx, ey = Y - gy, ez = Z - gz, e = sqrt(ex * ex + ey * ey + ez * ez), m = s.far[r];
      // weicher Anschlag: je weiter draußen, desto weniger gibt der Stoff nach
      const q = e > m * 0.6 ? (m * (0.6 + 0.4 * Math.tanh((e / m - 0.6) / 0.4))) / e : 1;
      x[o] = gx + ex * q;
      x[o + 1] = gy + ey * q;
      x[o + 2] = gz + ez * q;
    }
    const hair = p.kind !== 'cloak', push = s.push;
    push.fill(0);
    for (let it = 0; it < (cols > 1 ? 3 : 1); it++) {
      for (let r = 1; r <= rows; r++) {
        for (let q = 0; q < cols; q++) {
          const i = r * cols + q;
          this.link(x, i - cols, i, s.rise[i], hair ? 0.94 : 0.8, 1, r === 1 ? 0 : 0.4);
          if (q === cols - 1) continue;
          this.link(x, i, i + 1, s.across[i], hair ? 0.7 : 0.62, 1.04, 0.5);
          this.link(x, i - cols, i + 1, s.dia[i], 0.72, 1.05, r === 1 ? 0 : 0.5);
          this.link(x, i - cols + 1, i, s.dib[i], 0.72, 1.05, r === 1 ? 0 : 0.5);
        }
      }
      // Knicke glätten: übernächste Reihe hält Abstand
      for (let i = cols * 2; i < n; i++) this.link(x, i - cols * 2, i, s.bend[i], 1, 9, i < cols * 3 ? 0 : 0.4);
      for (let i = 0; i < s.pa.length; i++) this.collide(s, i);
    }
    // Zum Schluss von oben nach unten: nichts wird länger als gewebt
    for (let i = cols; i < n; i++) this.link(x, i - cols, i, s.rise[i], 0, 1.01, 0);
    const lim = 15;
    for (let o = cols * 3; o < n * 3; o += 3) {
      v[o] = clamp((x[o] - T[o] - push[o]) / h, -lim, lim) + vx;
      v[o + 1] = clamp((x[o + 1] - T[o + 1] - push[o + 1]) / h, -lim, lim) + vy;
      v[o + 2] = clamp((x[o + 2] - T[o + 2] - push[o + 2]) / h, -lim, lim) + vz;
      if (!Number.isFinite(x[o] + x[o + 1] + x[o + 2])) {
        this.settle(s);
        return;
      }
    }
  }
  private T = new Float64Array(90);

  /** Abstand a–b zwischen lo und hi (Anteile von L) halten; `wa` = Anteil, den a übernimmt */
  private link(x: Float64Array, a: number, b: number, L: number, lo: number, hi: number, wa: number): void {
    a *= 3;
    b *= 3;
    const dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2];
    const d = sqrt(dx * dx + dy * dy + dz * dz);
    const want = d < L * lo ? L * lo : d > L * hi ? L * hi : d;
    if (want === d || d < 1e-7) return;
    const k = (d - want) / d, kb = k * (1 - wa), ka = k * wa;
    x[a] += dx * ka; x[a + 1] += dy * ka; x[a + 2] += dz * ka;
    x[b] -= dx * kb; x[b + 1] -= dy * kb; x[b + 2] -= dz * kb;
  }

  /** Ort eines Knotens im Raum der Figur (Prüfungen) */
  node(part: number, row: number, col: number, out: THREE.Vector3): THREE.Vector3 {
    const s = this.parts[part];
    return out.fromArray(s.x, (row * s.p.cols + col) * 3);
  }
  /** Ruhelage desselben Knotens zur aktuellen Pose */
  goalOf(part: number, row: number, col: number, out: THREE.Vector3): THREE.Vector3 {
    const s = this.parts[part];
    return out.fromArray(s.goal, (row * s.p.cols + col) * 3);
  }
}
