import * as THREE from 'three';
import { G_MATTE, G_METAL, G_SCALES, MeshBuilder, SURF, hash3, mix, type RGB, type SkinW } from '../character/meshBuilder';

/**
 * Geometrie-Helfer für Kreaturen: „Loft“ entlang eines Pfades mit asymmetrischem Querschnitt
 * (Rücken-/Bauchradius), Farbverlauf nach Umfangswinkel und optionaler Fellzottelung.
 */

export interface Section {
  c: THREE.Vector3;
  /** halbe Breite */
  ru: number;
  /** Radius nach oben (Richtung up) */
  up: number;
  /** Radius nach unten */
  down: number;
  skin: SkinW;
}

export interface LoftOpts {
  group?: number;
  uvTile?: number;
  /** Bezugsrichtung „oben“ für die Querschnitte (Standard +Y; Beine: +Z = vorn) */
  up?: THREE.Vector3;
  /** Farbe je Zeile i und Umfangswinkel a (0 = +Seite, π/2 = oben) */
  color: (i: number, a: number, out: RGB) => void;
  /** Radiusfaktor je Zeile/Winkel (Fellzotteln, Rippen …) */
  radius?: (i: number, a: number) => number;
  /** Superellipsen-Exponent (2 = Ellipse) */
  n?: number;
  jitter?: number;
  shadeBottom?: number;
}

const _T = new THREE.Vector3();
const _U = new THREE.Vector3();
const _V = new THREE.Vector3();

interface Frame {
  u: THREE.Vector3;
  v: THREE.Vector3;
  t: THREE.Vector3;
}

/** Querschnittsrahmen je Zeile (u = Seite, v = „oben“, t = Längsrichtung) */
function loftFrames(secs: Section[], up: THREE.Vector3): Frame[] {
  const frames: Frame[] = [];
  const N = secs.length;
  for (let i = 0; i < N; i++) {
    if (i === 0) _T.subVectors(secs[1].c, secs[0].c);
    else if (i === N - 1) _T.subVectors(secs[i].c, secs[i - 1].c);
    else _T.subVectors(secs[i + 1].c, secs[i - 1].c);
    if (_T.lengthSq() < 1e-12) _T.set(0, 0, 1);
    _T.normalize();
    _V.copy(up).addScaledVector(_T, -up.dot(_T));
    if (_V.lengthSq() < 1e-8) _V.set(1, 0, 0).addScaledVector(_T, -_T.x);
    _V.normalize();
    _U.crossVectors(_V, _T).normalize();
    frames.push({ u: _U.clone(), v: _V.clone(), t: _T.clone() });
  }
  return frames;
}

export function loft(mb: MeshBuilder, secs: Section[], seg: number, o: LoftOpts): void {
  const up = o.up ?? new THREE.Vector3(0, 1, 0);
  const frames = loftFrames(secs, up);
  const N = secs.length;
  void N;
  const ex = o.n && o.n !== 2 ? 2 / o.n : 1;
  mb.grid(
    N,
    seg,
    true,
    (i, j, out) => {
      const s = secs[i];
      const a = (j / seg) * Math.PI * 2;
      let ca = Math.cos(a), sa = Math.sin(a);
      if (ex !== 1) {
        ca = Math.sign(ca) * Math.pow(Math.abs(ca), ex);
        sa = Math.sign(sa) * Math.pow(Math.abs(sa), ex);
      }
      const k = o.radius ? o.radius(i, a) : 1;
      const f = frames[i];
      out.copy(s.c).addScaledVector(f.u, ca * s.ru * k).addScaledVector(f.v, sa * (sa >= 0 ? s.up : s.down) * k);
    },
    {
      group: o.group ?? G_MATTE,
      uvTile: o.uvTile ?? 0,
      jitter: o.jitter ?? 0,
      shadeBottom: o.shadeBottom,
      skin: (i) => secs[i].skin,
      color: (i, j, _x, _y, _z, out) => o.color(i, (j / seg) * Math.PI * 2, out),
    },
  );
}

/** Zottelfaktor für Fell (deterministisches Rauschen) */
export function shag(amount: number, i: number, a: number, salt = 0): number {
  const h = hash3(i * 3.1 + salt, salt * 1.7, salt * 0.37) * 6.28;
  return 1 + amount * (0.5 * Math.sin(a * 7 + i * 1.7 + h) + 0.3 * Math.sin(a * 13 - i * 2.3 + h * 2) + 0.2 * Math.sin(a * 4 + i + salt));
}

/** Farbverlauf Bauch → Flanke → Rücken nach Umfangswinkel */
export function dorsal(a: number, back: RGB, side: RGB, belly: RGB, out: RGB): void {
  const sv = Math.sin(a);
  const t = (sv + 1) / 2;
  let c: RGB;
  if (t < 0.45) c = mix(belly, side, Math.min(1, Math.max(0, (t - 0.12) / 0.33)));
  else c = mix(side, back, Math.min(1, Math.max(0, (t - 0.55) / 0.35)));
  out[0] = c[0];
  out[1] = c[1];
  out[2] = c[2];
}

export function mixInto(out: RGB, c: RGB, t: number): void {
  if (t <= 0) return;
  out[0] += (c[0] - out[0]) * t;
  out[1] += (c[1] - out[1]) * t;
  out[2] += (c[2] - out[2]) * t;
}

export function scaleInto(out: RGB, k: number): void {
  out[0] *= k;
  out[1] *= k;
  out[2] *= k;
}

export function setRGB(out: RGB, c: RGB): void {
  out[0] = c[0];
  out[1] = c[1];
  out[2] = c[2];
}

// ───────────────────────────── Feinstufe: Abtaster, Zeilen, Fellsträhnen ─────────────────────────────

/**
 * Abtaster einer Loft-Oberfläche: Punkt und Normale bei kontinuierlicher Zeile t (0 … N−1) und Umfangswinkel a
 * (0 = +Seite, π/2 = oben). Für Fellsträhnen, Stacheln und Muster, die auf dem Körper sitzen sollen.
 */
export class LoftSampler {
  readonly secs: Section[];
  private frames: Frame[];
  private radius?: (i: number, a: number) => number;
  /**
   * @param radius derselbe Radiusfaktor wie beim Loft (Zotteln) – sonst liegen Strähnen teils im Körper
   */
  constructor(secs: Section[], up = new THREE.Vector3(0, 1, 0), radius?: (i: number, a: number) => number) {
    this.secs = secs;
    this.frames = loftFrames(secs, up);
    this.radius = radius;
  }
  get rows(): number {
    return this.secs.length;
  }
  /** Punkt auf der Oberfläche (k = Radiusfaktor) */
  point(t: number, a: number, out: THREE.Vector3, k = 1): THREE.Vector3 {
    const N = this.secs.length;
    t = Math.min(N - 1, Math.max(0, t));
    const i = Math.min(N - 2, Math.floor(t));
    const f = t - i;
    const A = this.secs[i], B = this.secs[i + 1];
    const FA = this.frames[i], FB = this.frames[i + 1];
    const ca = Math.cos(a), sa = Math.sin(a);
    if (this.radius) k *= this.radius(i, a) * (1 - f) + this.radius(i + 1, a) * f;
    const ru = (A.ru + (B.ru - A.ru) * f) * k;
    const rv = (sa >= 0 ? A.up + (B.up - A.up) * f : A.down + (B.down - A.down) * f) * k;
    _U.copy(FA.u).lerp(FB.u, f).normalize();
    _V.copy(FA.v).lerp(FB.v, f).normalize();
    return out.copy(A.c).lerp(B.c, f).addScaledVector(_U, ca * ru).addScaledVector(_V, sa * rv);
  }
  /** Punkt (outP), Außennormale (outN, aus der echten Oberfläche) und Längsrichtung (outT, zur nächsten Zeile) */
  sample(t: number, a: number, outP: THREE.Vector3, outN: THREE.Vector3, outT?: THREE.Vector3, k = 1): void {
    const N = this.secs.length;
    const dt = 0.25, da = 0.06;
    const t0 = Math.max(0, t - dt), t1 = Math.min(N - 1, t + dt);
    this.point(t1, a, _sA);
    this.point(t0, a, _sB);
    _sT.subVectors(_sA, _sB);
    this.point(t, a + da, _sA);
    this.point(t, a - da, _sB);
    _sS.subVectors(_sA, _sB);
    this.point(t, a, outP, k);
    outN.crossVectors(_sS, _sT);
    // nach außen (weg von der Mittellinie)
    const i = Math.min(N - 1, Math.max(0, Math.round(t)));
    _sA.subVectors(outP, this.secs[i].c);
    if (outN.dot(_sA) < 0) outN.negate();
    if (outN.lengthSq() < 1e-14) outN.copy(_sA);
    outN.normalize();
    if (outT) outT.copy(_sT).normalize();
  }
  /** Skin-Bindung der nächstgelegenen Zeile */
  skin(t: number): SkinW {
    const i = Math.min(this.secs.length - 1, Math.max(0, Math.round(t)));
    return this.secs[i].skin;
  }
}
const _sA = new THREE.Vector3();
const _sB = new THREE.Vector3();
const _sT = new THREE.Vector3();
const _sS = new THREE.Vector3();

/** Catmull-Rom-Verfeinerung einer Zahlentabelle (Zeilen) um den Faktor k (k = 1 → unverändert) */
export function refineRows<T extends number[]>(rows: T[], k: number): T[] {
  if (k <= 1) return rows.map((r) => r.slice() as T);
  const out: T[] = [];
  const n = rows.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = rows[Math.max(0, i - 1)], p1 = rows[i], p2 = rows[i + 1], p3 = rows[Math.min(n - 1, i + 2)];
    for (let s = 0; s < k; s++) {
      const t = s / k;
      const t2 = t * t, t3 = t2 * t;
      const r = p1.map((_, c) => 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3)) as T;
      out.push(r);
    }
  }
  out.push(rows[n - 1].slice() as T);
  return out;
}

/** Jede zweite Zeile weglassen (Enden bleiben) – Fernstufe */
export function coarsenRows<T>(rows: T[]): T[] {
  const out: T[] = [];
  for (let i = 0; i < rows.length; i++) if (i % 2 === 0 || i === rows.length - 1) out.push(rows[i]);
  return out;
}

const _tp = new THREE.Vector3();
const _ts = new THREE.Vector3();

export interface TuftStyle {
  base: RGB;
  tip: RGB;
  skin: SkinW;
  group?: number;
  /** Abheben von der Oberfläche (Anteil der Länge) */
  lift?: number;
  /** Oberflächenkanal (Standard Fell) */
  surface?: number;
  /** Texturmaßstab (m je Kachel) wie der Untergrund */
  uvTile?: number;
  /** feste Texturkoordinaten für die ganze Strähne (Strichrichtung des geformten Fells, materials.ts) */
  uv?: [number, number];
  /** nur ein Dreieck je Seite (kurze, dichte Lagen) */
  flat?: boolean;
}

/**
 * Fellsträhne: gebogenes, spitz zulaufendes Kärtchen (5 Ecken, beidseitig 6 Dreiecke).
 * Schattiert mit der Normale des Untergrunds (N), dadurch fügt es sich ohne Glitzern ins Fell; die Rückseite nutzt
 * dieselben Ecken mit umgekehrter Windung (kein doppelseitiges Material nötig).
 * @param dir Wuchsrichtung (Einheitsvektor, tangential), N Oberflächennormale, len Länge, w Breite an der Wurzel
 */
export function tuft(mb: MeshBuilder, root: THREE.Vector3, dir: THREE.Vector3, N: THREE.Vector3, len: number, w: number, st: TuftStyle): void {
  const lift = st.lift ?? 0.22;
  _ts.crossVectors(N, dir);
  if (_ts.lengthSq() < 1e-10) _ts.set(1, 0, 0);
  _ts.normalize();
  const prev = mb.surface;
  mb.surface = st.surface ?? SURF.fur;
  const nx = N.x, ny = N.y, nz = N.z;
  const mid = mix(st.base, st.tip, 0.55);
  const tile = st.uvTile ?? 0.05;
  const at = (s: number, side: number, col: RGB) => {
    const ww = s === 0 ? w * 0.5 : s < 1 ? w * 0.34 : 0;
    _tp.copy(root).addScaledVector(dir, len * s).addScaledVector(N, len * lift * s * (1.15 - s)).addScaledVector(_ts, side * ww);
    return mb.vertex(_tp.x, _tp.y, _tp.z, nx, ny, nz, col, st.uv ? st.uv[0] : (side * ww) / tile, st.uv ? st.uv[1] : (s * len) / tile, st.skin);
  };
  const a = at(0, -1, st.base), b = at(0, 1, st.base);
  if (st.flat) {
    const t = at(1, 0, st.tip), gf = st.group ?? G_MATTE;
    mb.tri(gf, a, b, t);
    mb.tri(gf, a, t, b);
    mb.surface = prev;
    return;
  }
  const c = at(0.5, -1, mid), d = at(0.5, 1, mid);
  const e = at(1, 0, st.tip);
  const g = st.group ?? G_MATTE;
  mb.tri(g, a, b, d);
  mb.tri(g, a, d, c);
  mb.tri(g, c, d, e);
  mb.tri(g, a, d, b);
  mb.tri(g, a, c, d);
  mb.tri(g, c, e, d);
  mb.surface = prev;
}

const _fp = new THREE.Vector3();
const _fn = new THREE.Vector3();
const _ft = new THREE.Vector3();
const _fd = new THREE.Vector3();
const _down = new THREE.Vector3(0, -1, 0);

export interface FurPatch {
  /** Zeilenbereich (kontinuierlich) */
  t0: number;
  t1: number;
  /** Winkelbereich (Bogenmaß; 0 = +Seite, π/2 = oben); a0 > a1 erlaubt Umlauf */
  a0: number;
  a1: number;
  /** Anzahl Strähnen */
  count: number;
  /** Länge und Breite (m) */
  len: number;
  w: number;
  /** Wuchsrichtung: −1 = zur Zeile 0 hin, +1 = zur letzten Zeile hin */
  flow: number;
  /** Anteil „nach unten hängen“ (0 … 1) */
  droop?: number;
  lift?: number;
  uvTile?: number;
  base: RGB | ((t: number, a: number) => RGB);
  tip: RGB | ((t: number, a: number) => RGB);
  /** Längenfaktor je Lage (z. B. kürzer zu den Rändern) */
  lenFn?: (t: number, a: number) => number;
  salt?: number;
  group?: number;
}

/**
 * Fellstück: `count` Strähnen gleichmäßig zufällig (deterministisch) über einen Bereich der Loft-Oberfläche verteilt,
 * Wurzel leicht im Körper, Wuchsrichtung entlang des Körpers mit Hang nach unten.
 */
export function furPatch(mb: MeshBuilder, smp: LoftSampler, p: FurPatch): void {
  const salt = p.salt ?? 1;
  let span = p.a1 - p.a0;
  if (span < 0) span += Math.PI * 2;
  for (let q = 0; q < p.count; q++) {
    // geschichtete Zufallsverteilung (Halton-artig) – gleichmäßig ohne Klumpen
    const h1 = (q + 0.5) / p.count;
    const h2 = hash3(q * 1.37 + salt, salt * 3.1, q * 0.71);
    const h3 = hash3(q * 2.11, salt * 1.9 + 4, q * 1.13);
    const t = p.t0 + (p.t1 - p.t0) * ((h1 + 0.35 * (h3 - 0.5) / p.count + 1) % 1);
    const a = p.a0 + span * h2;
    smp.sample(t, a, _fp, _fn, _ft, 0.995);
    // Wuchsrichtung: längs, mit Hang nach unten (tangential projiziert)
    _fd.copy(_ft).multiplyScalar(p.flow);
    const droop = p.droop ?? 0.35;
    if (droop > 0) {
      _tp.copy(_down).addScaledVector(_fn, -_down.dot(_fn));
      _fd.addScaledVector(_tp, droop);
    }
    _fd.addScaledVector(_fn, -_fd.dot(_fn));
    if (_fd.lengthSq() < 1e-8) _fd.copy(_ft);
    _fd.normalize();
    const lk = (p.lenFn ? p.lenFn(t, a) : 1) * (0.75 + 0.5 * hash3(q * 0.37, salt, 2.7));
    if (lk <= 0.02) continue;
    const base = typeof p.base === 'function' ? p.base(t, a) : p.base;
    const tip = typeof p.tip === 'function' ? p.tip(t, a) : p.tip;
    tuft(mb, _fp, _fd, _fn, p.len * lk, p.w * (0.8 + 0.4 * h3), { base, tip, skin: smp.skin(t), lift: p.lift, group: p.group, uvTile: p.uvTile });
  }
}

/**
 * Fernstufe: glänzende und Haut-/Chitin-Gruppe in die matte Gruppe legen (Rauheit regelt dort der
 * Oberflächenkanal) → nur noch zwei Drawcalls (matt + leuchtend) statt vier.
 */
export function mergeFarGroups(mb: MeshBuilder): void {
  for (const g of [G_METAL, G_SCALES]) {
    const src = mb.idx[g];
    const dst = mb.idx[G_MATTE];
    for (let i = 0; i < src.length; i++) dst.push(src[i]);
    src.length = 0;
  }
}
