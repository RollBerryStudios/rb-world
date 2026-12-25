import type { BodySpec } from './proportions';
import { clamp, lerp } from './meshBuilder';

/**
 * Skulptur des Kopfes (Version 3.0): Schädel, Stirn, Jochbeine, Kiefer, Kinn, Nase, Augenhöhlen und Lidwulst als
 * weich verblendete Distanzfelder – aus EINEM Guss statt aufgesetzter Teile. Bis 2.24 war der Kopf ein verformtes
 * Ellipsoid, auf dem Nase und Wangen als Flicken lagen; er wirkte wie ein bemaltes Ei.
 *
 * Alle Maße stehen in Metern für einen Menschenkopf (Kopfhöhe 0,235 m), Ursprung ist die Mitte zwischen Kinn und
 * Scheitel, +Z nach vorn. Die Form ist von der Mitte aus sternförmig; `SculptGrid` tastet sie einmal ab und liefert
 * danach nur noch glatt interpolierte Radien – Haare, Bärte, Hüte und Bemalung können sie beliebig oft abfragen.
 */

/** halbe Kopfmaße, auf die sich die Richtungswinkel beziehen (Breite, Höhe, Tiefe) */
export const REF_W = 0.0785;
export const REF_H = 0.1175;
export const REF_D = 0.1;

export interface SculptParams {
  key: string;
  /** Augapfel: Mitte und Radius */
  ex: number;
  ey: number;
  ez: number;
  er: number;
  mouthY: number;
  /** halbe Mundbreite */
  mouthW: number;
  browY: number;
  jawW: number;
  jawDrop: number;
  chinW: number;
  chinZ: number;
  chinY: number;
  cheekbone: number;
  cheekFull: number;
  hollow: number;
  brow: number;
  forehead: number;
  muzzle: number;
  noseTipY: number;
  noseTipZ: number;
  noseTipR: number;
  noseW: number;
  bridge: number;
  hump: number;
  alaR: number;
  alaX: number;
  fold: number;
  /** Maßstab der Figur je Achse gegenüber dem Menschenkopf (der Augapfel bleibt eine Kugel) */
  sx: number;
  sy: number;
  sz: number;
}

/** Formwerte einer Figur aus Volk, Geschlecht und Gesichtsvorlage */
export function sculptParams(bs: BodySpec, eyeStyle: number): SculptParams {
  const f = bs.face;
  const race = bs.race.id;
  const fem = bs.female;
  const elf = race === 'high_elf' || race === 'wood_elf';
  const half = race === 'half_elf';
  const small = race === 'halfling' || race === 'gnome';
  const orc = race === 'orc';
  const dwarf = race === 'dwarf';
  const tief = race === 'tiefling';
  const cheeks = race === 'halfling' ? bs.opt('cheeks', 0.5) : 0;

  const k = bs.headH / 0.235;
  const er = 0.0165 * eyeStyle * bs.style.eye * lerp(0.92, 1.12, f.eyeSize) * (fem ? 1.05 : 1);
  const ex = 0.0297 + 0.006 * (f.eyeSpacing - 0.5) + (small ? 0.0015 : 0) + (orc ? 0.001 : 0);
  const ey = -0.006;
  const ez = 0.0795 - er + (small ? 0.002 : 0) - (orc ? 0.002 : 0);

  const len = lerp(-1, 1, f.noseLength);
  const size = lerp(0.86, 1.2, f.noseSize);
  let noseTipY = -0.0405 - 0.0034 * len;
  let noseTipZ = 0.1015 + 0.0028 * len + 0.003 * (size - 1);
  let noseTipR = 0.0082 * size;
  let noseW = 0.86 * size;
  let bridge = 1;
  let hump = 0;
  let alaR = 0.0058 * size;
  let alaX = 0.0108 * Math.sqrt(size);
  if (fem) {
    noseTipR *= 0.88;
    noseW *= 0.84;
    alaR *= 0.88;
    alaX *= 0.92;
    noseTipZ -= 0.0025;
    noseTipY += 0.0022;
    bridge = 0.85;
  }
  if (elf || half) {
    const e = elf ? 1 : 0.5;
    noseTipR *= 1 - 0.14 * e;
    noseW *= 1 - 0.16 * e;
    alaR *= 1 - 0.14 * e;
    alaX *= 1 - 0.1 * e;
  }
  if (tief) {
    noseW *= 0.9;
    hump = 0.0012;
  }
  if (race === 'human' && f.noseLength > 0.6) hump = 0.0022;
  if (orc) {
    noseTipZ -= 0.0085;
    noseTipY += 0.003;
    noseTipR *= 1.12;
    alaR *= 1.35;
    alaX *= 1.42;
    noseW *= 1.35;
    bridge = 1.25;
  }
  if (dwarf) {
    noseTipR *= 1.42;
    alaR *= 1.3;
    alaX *= 1.28;
    noseTipZ += 0.0045;
    noseW *= 1.25;
    hump = 0.0024;
  }
  if (race === 'halfling') {
    noseTipR *= 1.14;
    noseTipZ -= 0.003;
    noseTipY += 0.0025;
  }
  if (race === 'gnome') {
    const g = bs.opt('noseSize', 1.1);
    noseTipR *= 1.45 * g;
    noseTipZ += 0.007 * g;
    alaR *= 1.2 * g;
    alaX *= 1.25 * g;
    noseW *= 1.15;
  }

  const jaw = f.jaw;
  const s: Omit<SculptParams, 'key'> = {
    ex, ey, ez, er,
    mouthY: -0.0708 - 0.001 * len + (orc ? 0.001 : 0) + (small ? 0.001 : 0),
    mouthW: lerp(0.0195, 0.026, f.mouthWidth) * (orc ? 1.18 : fem ? 0.95 : 1),
    browY: 0.0185 + (fem ? 0.0015 : 0) - (orc || dwarf ? 0.002 : 0),
    jawW: clamp((orc ? 1.2 : dwarf ? 1.14 : small ? 0.98 : elf ? 0.88 : half || tief ? 0.93 : 1) * (0.9 + 0.22 * jaw) * (fem ? 0.84 : 1), 0.7, 1.36),
    jawDrop: (orc ? 0.004 : dwarf ? 0.003 : 0) + 0.004 * (jaw - 0.5) - (small ? 0.006 : 0) - (fem ? 0.004 : 0),
    chinW: clamp((orc ? 1.5 : dwarf ? 1.4 : small ? 1.12 : elf ? 0.84 : 1) * (0.82 + 0.4 * jaw) * (fem ? 0.78 : 1), 0.55, 1.8),
    chinZ: 0.0685 + 0.005 * (jaw - 0.5) + (tief ? 0.0025 : 0) + (orc ? 0.004 : 0) - (small ? 0.003 : 0) - (fem ? 0.002 : 0),
    chinY: -0.0995 + (small ? 0.002 : 0),
    cheekbone: (0.6 + 0.8 * f.cheek) * (elf ? 1.4 : half || tief ? 1.2 : small ? 0.6 : 1),
    cheekFull: (small ? 1 : dwarf ? 0.7 : fem ? 0.5 : 0.22) + cheeks * 0.7,
    hollow: small || dwarf ? 0 : clamp(1.1 - f.cheek, 0.1, 1) * (fem ? 0.35 : 1) * (elf || tief ? 1.2 : 0.8),
    brow: (0.35 + 1.1 * f.brow) * (orc ? 1.9 : dwarf ? 1.45 : elf ? 0.75 : 1) * (fem ? 0.42 : 1),
    forehead: orc ? -0.008 : dwarf ? -0.001 : fem ? 0.002 : small ? 0.003 : 0,
    muzzle: orc ? 1 : tief ? 0.15 : 0,
    noseTipY, noseTipZ, noseTipR, noseW, bridge, hump, alaR, alaX,
    fold: fem || small ? 0.35 : elf ? 0.3 : 0.6 + 0.6 * f.brow,
    sx: bs.head.hw / (REF_W * k),
    sy: bs.head.hh / (REF_H * k),
    sz: bs.head.hd / (REF_D * k),
  };
  const key = Object.values(s).map((v) => v.toFixed(5)).join('|');
  return { key, ...s };
}

function ell(px: number, py: number, pz: number, rx: number, ry: number, rz: number): number {
  const ax = px / rx, ay = py / ry, az = pz / rz;
  const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
  if (k0 < 1e-4) return -Math.min(rx, ry, rz);
  const bx = ax / rx, by = ay / ry, bz = az / rz;
  return (k0 * (k0 - 1)) / Math.sqrt(bx * bx + by * by + bz * bz);
}

/** Kapsel mit linear veränderlichem Radius */
function cone(px: number, py: number, pz: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, ra: number, rb: number): number {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const qx = px - ax, qy = py - ay, qz = pz - az;
  let t = (qx * dx + qy * dy + qz * dz) / (dx * dx + dy * dy + dz * dz);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const ex = qx - dx * t, ey = qy - dy * t, ez = qz - dz * t;
  return Math.sqrt(ex * ex + ey * ey + ez * ez) - (ra + (rb - ra) * t);
}

/** Glocke (Radius r) für flache Mulden und Rinnen */
function bell(dx: number, dy: number, dz: number, r: number): number {
  return Math.exp(-(dx * dx + dy * dy + dz * dz) / (r * r));
}

function smin(a: number, b: number, k: number): number {
  const h = k - Math.abs(a - b);
  const m = a < b ? a : b;
  return h > 0 ? m - (h * h) / (4 * k) : m;
}

function smax(a: number, b: number, k: number): number {
  return -smin(-a, -b, k);
}

/**
 * Nasenloch (rechte Seite, x > 0): Mitte an der Nasenunterseite und Halbachsen. Eine flache Mulde, die erst die dunkle
 * Farbe zum Loch macht: eine echte Höhle kann das Kugelnetz des Kopfes nicht abbilden, ihr Boden schaute hell hervor.
 */
export function nostrilAt(s: SculptParams): { x: number; y: number; z: number; rx: number; ry: number; rz: number } {
  const r = s.alaR;
  return { x: s.alaX * 0.56, y: s.noseTipY - 0.0042 - r * 0.86, z: s.noseTipZ - 0.0092, rx: r * 0.52, ry: r * 0.62, rz: r * 0.72 };
}

/** Nase, Nasenlöcher, Philtrum, Kinnfurche und Nasolabialfalte (nur nahe der Mitte aufgerufen) */
function noseAndMouth(s: SculptParams, d: number, x: number, y: number, z: number): number {
  const mz = s.muzzle;
  // ── Nase
  const nz = 0.0775 + 0.0015 * s.bridge;
  const tz = s.noseTipZ, ty = s.noseTipY, tr = s.noseTipR;
  const w0 = 0.0056 * s.noseW * (0.9 + 0.1 * s.bridge), w1 = Math.max(0.0068 * s.noseW, tr * 0.8);
  const my = ty + 0.022, mzn = lerp(nz, tz, 0.55) + s.hump;
  let n = cone(x, y, z, 0, 0.0075, nz, 0, my, mzn, w0, w1);
  n = smin(n, cone(x, y, z, 0, my, mzn, 0, ty, tz - tr * 0.25, w1, tr * 0.86), 0.012);
  n = smin(n, ell(x, y - ty, z - tz + tr * 0.1, tr, tr * 0.92, tr), 0.005);
  n = smin(n, ell(x - s.alaX, y - ty + 0.0042, z - tz + 0.0115, s.alaR, s.alaR * 0.86, s.alaR * 1.2), 0.0065);
  // Sockel der Spitze: Flanken fallen schräg ab (sternförmig, keine Überhänge bei Knollennasen)
  n = smin(n, cone(x, y, z, 0, ty + tr * 0.2, tz - tr * 0.6, 0, ty + 0.004, 0.078, tr * 0.92, tr * 1.3), 0.011);
  n = smin(n, ell(x, y - ty + tr * 0.85, z - tz + 0.0075, 0.0034, 0.0042, 0.0085), 0.004);
  d = smin(d, n, 0.0135);
  // Nasenlöcher
  const h = nostrilAt(s);
  const hq = ((x - h.x) / h.rx) ** 2 + ((y - h.y) / h.ry) ** 2 + ((z - h.z) / h.rz) ** 2;
  if (hq < 6) d += 0.2 * s.alaR * Math.exp(-hq * hq * 0.7);
  // Philtrum und Kinnfurche
  d += 0.0011 * Math.exp(-(x * x) / 0.0000068) * Math.exp(-Math.pow((y - (ty + s.mouthY) * 0.5 + 0.0015) / 0.0058, 2)) * (z > 0.07 ? 1 : 0);
  d = smax(d, -cone(x, y, z, 0, s.mouthY - 0.0148, 0.0925 + 0.003 * mz, 0.012, s.mouthY - 0.0142, 0.0885 + 0.003 * mz, 0.0042, 0.003), 0.0095);
  // Nasolabialfalte: flache Rinne vom Nasenflügel zum Mundwinkel
  if (s.fold > 0) {
    const fx = s.alaX + s.alaR + 0.002, fy = ty - 0.004;
    const q = (fy - y) / (fy - s.mouthY - 0.002);
    const line = fx + (0.029 - fx) * clamp(q, 0, 1.15);
    d += 0.0011 * s.fold * Math.exp(-Math.pow((x - line) / 0.0036, 2)) * Math.exp(-Math.pow((q - 0.5) / 0.42, 4)) * (z > 0.05 ? 1 : 0);
  }
  return d;
}

/** Distanz (m) zur Kopfoberfläche; symmetrisch zu x = 0 */
export function sculptDistance(s: SculptParams, xIn: number, y: number, z: number): number {
  const x = Math.abs(xIn);
  // ── Schädel
  let d = ell(x, y - 0.03, z + 0.013, 0.073, 0.0875, 0.0915);
  d = smin(d, ell(x, y - 0.014, z + 0.042, 0.06, 0.056, 0.052), 0.03);
  d = smin(d, ell(x, y - 0.04, z - 0.026 - s.forehead, 0.0605, 0.05, 0.0555), 0.03);
  // ── Gesicht (hinter der Ohrlinie ohne Wirkung; spart Rechenzeit am Hinterkopf)
  if (z < -0.045 && y > -0.03) return d;
  d = smin(d, ell(x, y + 0.032, z - 0.015, 0.0595, 0.062, 0.0635), 0.024);
  // Jochbein und volle Wange
  const cb = s.cheekbone;
  d = smin(d, ell(x - 0.0445, y + 0.0225, z - 0.0425, 0.0195 + 0.002 * cb, 0.0115 + 0.0015 * cb, 0.023 + 0.003 * cb), 0.022);
  const cf = s.cheekFull;
  if (cf > 0) d = smin(d, ell(x - 0.034, y + 0.045, z - 0.046, 0.0195 + 0.0045 * cf, 0.019 + 0.005 * cf, 0.0195 + 0.0055 * cf), 0.022);
  // Kiefer: Winkel → Kinn, Füllung darunter
  const jw = s.jawW;
  d = smin(d, cone(x, y, z, 0.0485 * jw, -0.06 - s.jawDrop, 0.002, 0.0185 * s.chinW, -0.0985, s.chinZ - 0.004, 0.0138, 0.0128), 0.026);
  d = smin(d, ell(x, y + 0.068, z - 0.028, 0.0455 * jw, 0.0435, 0.0465), 0.024);
  // Kinn
  d = smin(d, ell(x, y - s.chinY, z - s.chinZ, 0.0205 * s.chinW, 0.0165, 0.0185), 0.018);
  // Mundpartie
  const mz = s.muzzle;
  d = smin(d, ell(x, y - s.mouthY + 0.001, z - 0.0635 - 0.005 * mz, 0.0275 + 0.007 * mz, 0.0205 + 0.003 * mz, 0.02 + 0.003 * mz), 0.022);
  // Mulde unter dem Jochbein
  if (s.hollow > 0) d += 0.0034 * s.hollow * bell(x - 0.049, y + 0.052, z - 0.044, 0.017);
  // Brauenwulst
  const br = s.brow;
  d = smin(d, cone(x, y, z, 0.0105, s.browY - 0.001, 0.0765 + 0.0016 * br, 0.0455, s.browY - 0.003, 0.0545 + 0.0014 * br, 0.0062 + 0.0014 * br, 0.0056 + 0.0008 * br), 0.015);
  if (z < 0.02) return d;
  // ── Augenhöhle (nur in ihrer Nähe; weiter weg ohne Wirkung auf die Oberfläche)
  const eye = Math.abs(y - s.ey) < 0.034 && Math.abs(x - s.ex) < 0.042;
  if (eye) d = smax(d, -ell(x - s.ex, y - s.ey - 0.001, z - 0.0935, 0.0222, 0.0148, 0.0195), 0.012);
  if (x < 0.05) d = noseAndMouth(s, d, x, y, z);
  if (!eye) return d;
  // ── Lidwulst (Haut liegt auf dem Augapfel) und Lidspalte
  const dx = x - s.ex, dy = y - s.ey, dz = z - s.ez;
  const rx = s.er / s.sx, ry = s.er / s.sy, rz = s.er / s.sz;
  d = smin(d, ell(dx, dy, dz, rx * 0.965, ry * 0.965, rz * 0.965), 0.0055);
  d = smax(d, -ell(dx, dy - 0.0004, dz - rz, rx * 0.99, ry * 0.5, rz * 0.8), 0.0008);
  return d;
}

// ───────────────────────────── Abtastung ─────────────────────────────

const PI = Math.PI;
const NU = 113;
const NV = 113;
const LUT = 512;

/** Dichte Abtastung im Gesicht: Winkel ↔ Stützstelle über Tabellen */
function warp(n: number, a1: number, dens: (a: number) => number): { at: Float64Array; inv: Float64Array } {
  const M = 2048;
  const cdf = new Float64Array(M + 1);
  for (let q = 1; q <= M; q++) cdf[q] = cdf[q - 1] + dens(((q - 0.5) / M) * a1);
  const tot = cdf[M];
  const at = new Float64Array(n);
  let m = 0;
  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1)) * tot;
    while (m < M - 1 && cdf[m + 1] < t) m++;
    at[i] = ((m + (t - cdf[m]) / (cdf[m + 1] - cdf[m])) / M) * a1;
  }
  const inv = new Float64Array(LUT + 1);
  for (let q = 0; q <= LUT; q++) inv[q] = (cdf[Math.round((q / LUT) * M)] / tot) * (n - 1);
  return { at, inv };
}

export const WU = warp(NU, PI, (a) => 1 + 5 * Math.exp(-Math.pow(a / 0.3, 2)) + 1.6 * Math.exp(-Math.pow(a / 0.9, 2)));
export const WV = warp(NV, PI, (a) => 1 + 2.1 * Math.exp(-Math.pow((a - 1.92) / 0.42, 2)));

function lookup(t: Float64Array, x01: number): number {
  const q = x01 * LUT;
  const i = Math.min(LUT - 1, Math.floor(q));
  return t[i] + (t[i + 1] - t[i]) * (q - i);
}

export class SculptGrid {
  readonly r = new Float32Array(NU * NV);

  constructor(readonly s: SculptParams) {
    for (let j = 0; j < NV; j++) {
      const ph = WV.at[j];
      const sp = Math.sin(ph) || 1e-6, cp = Math.cos(ph);
      let prev = 1.5;
      for (let i = 0; i < NU; i++) {
        const th = WU.at[i];
        this.r[j * NU + i] = prev = this.trace(sp * Math.sin(th) * REF_W, cp * REF_H, sp * Math.cos(th) * REF_D, prev);
      }
    }
  }

  /**
   * Radius entlang der Richtung: von außen nach innen bis zur Oberfläche. Schrittweite aus der Steigung der letzten
   * beiden Abstände (Sekante), nach oben begrenzt – sonst sprängen die Schritte über Lidrand und Nasenflügel.
   */
  private trace(dx: number, dy: number, dz: number, hint: number): number {
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const s = this.s;
    let t = Math.min(1.75, hint + 0.05);
    let d = sculptDistance(s, dx * t, dy * t, dz * t);
    // Startpunkt sicher außerhalb
    if (d < 0.002) {
      t = Math.min(1.75, hint + 0.16);
      d = sculptDistance(s, dx * t, dy * t, dz * t);
      if (d < 0.004) d = sculptDistance(s, dx * (t = 1.75), dy * t, dz * t);
    }
    let last = t, dl = d;
    for (let it = 0; it < 40; it++) {
      if (d < 0.00004) {
        if (d >= -0.00004) return t;
        // überschritten → zwischen den beiden Punkten einschachteln
        let a = t, da = d, b = last, db = dl;
        for (let q = 0; q < 6; q++) {
          const m = q & 1 ? (a + b) / 2 : a + ((b - a) * da) / (da - db);
          const dm = sculptDistance(s, dx * m, dy * m, dz * m);
          if (Math.abs(dm) < 0.00004) return m;
          if (dm < 0) (a = m), (da = dm);
          else (b = m), (db = dm);
        }
        return a + ((b - a) * da) / (da - db);
      }
      const base = d / len;
      let step = base * 0.92;
      if (it > 0 && dl > d) step = Math.min(Math.max((d * (last - t)) / (dl - d), step), base * 2.2);
      last = t;
      dl = d;
      t -= step;
      if (t < 0.2) return 0.2;
      d = sculptDistance(s, dx * t, dy * t, dz * t);
    }
    return t;
  }

  /** glatt interpolierter Radius (Catmull-Rom) in Richtung θ (Azimut), φ (Polarwinkel) */
  radius(th: number, ph: number): number {
    let a = Math.abs(th) % (2 * PI);
    if (a > PI) a = 2 * PI - a;
    let p = ph;
    if (p < 0) p = -p;
    if (p > PI) p = 2 * PI - p;
    const u = lookup(WU.inv, a / PI), v = lookup(WV.inv, p / PI);
    const i = Math.min(NU - 2, Math.floor(u)), j = Math.min(NV - 2, Math.floor(v));
    const fu = u - i, fv = v - j;
    const r = this.r;
    let acc = 0;
    for (let q = -1; q <= 2; q++) {
      let jj = j + q;
      if (jj < 0) jj = -jj;
      else if (jj >= NV) jj = 2 * (NV - 1) - jj;
      const o = jj * NU;
      // Spiegelung an der Gesichtsmitte und am Hinterkopf
      const i0 = i === 0 ? 1 : i - 1;
      const i3 = i + 2 > NU - 1 ? NU - 2 : i + 2;
      const a0 = r[o + i0], a1 = r[o + i], a2 = r[o + i + 1], a3 = r[o + i3];
      const row = a1 + 0.5 * fu * (a2 - a0 + fu * (2 * a0 - 5 * a1 + 4 * a2 - a3 + fu * (3 * (a1 - a2) + a3 - a0)));
      const w = q === -1 ? 0.5 * fv * (-1 + fv * (2 - fv)) : q === 0 ? 1 + 0.5 * fv * fv * (-5 + 3 * fv) : q === 1 ? 0.5 * fv * (1 + fv * (4 - 3 * fv)) : 0.5 * fv * fv * (fv - 1);
      acc += row * w;
    }
    return acc;
  }
}

const cache = new Map<string, SculptGrid>();

/** Abtastung je Formwerten (gleiche Gesichter teilen sich das Ergebnis; höchstens 64 Köpfe im Speicher) */
export function sculptGrid(s: SculptParams): SculptGrid {
  let g = cache.get(s.key);
  if (g) {
    cache.delete(s.key);
    cache.set(s.key, g);
    return g;
  }
  g = new SculptGrid(s);
  cache.set(s.key, g);
  if (cache.size > 64) cache.delete(cache.keys().next().value!);
  return g;
}
