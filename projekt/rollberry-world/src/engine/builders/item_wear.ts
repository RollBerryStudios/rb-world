import * as THREE from 'three';
import { mulberry32 } from '../../core/math';
import { Mesh, cached, leaf, mixc, mul, rgb, smooth, type RGB, type V3 } from './goods';

/**
 * Geformte Gegenstandsmodelle, Teil 1 (seit 3.2.0): Kleidung (ausgebreitet auf dem Boden), Schuhe, Kopfbedeckungen und
 * Schmuck. Maße in Metern, Unterseite bei y = 0, eigene Vertex-Farben.
 */

const { sin, cos, abs, max, min, sqrt, exp, floor, hypot, PI } = Math;
const TAU = PI * 2;

/** Stützstelle eines liegenden Stoffstücks: Mitte (x, z), halbe Breite, Bauschhöhe */
type Row = [number, number, number, number];

const lerpRows = (rows: Row[], t: number): Row => {
  const f = min(rows.length - 1.0001, max(0, t * (rows.length - 1))), i = floor(f), q = f - i, s = q * q * (3 - 2 * q);
  return [0, 1, 2, 3].map((k) => rows[i][k] + (rows[i + 1][k] - rows[i][k]) * (k < 2 ? q : s)) as unknown as Row;
};

interface Cloth {
  nu?: number;
  nv?: number;
  /** Faltenhöhe (Anteil der Bauschhöhe) */
  wr?: number;
  seed?: number;
  /** Grundhöhe (liegt auf einem anderen Stück) */
  y0?: number;
  /** Zusatzhöhe an (u −1…1, v 0…1) */
  bump?: (u: number, v: number) => number;
  /** Verschiebung entlang der Mittellinie (z. B. ausgeschnittener Hals, gewellter Saum) */
  shift?: (u: number, v: number) => number;
}

/** Liegendes Stoffstück als gebauschte Fläche entlang einer Mittellinie; Farbe aus (u, v) */
function cloth(m: Mesh, rows: Row[], paint: (u: number, v: number) => RGB, o: Cloth = {}): void {
  const nu = o.nu ?? 12, nv = o.nv ?? 14, wr = o.wr ?? 0.22, ph = (o.seed ?? 1) * 2.3, y0 = o.y0 ?? 0;
  const at = (u: number, v: number): V3 => {
    const [x, z, w, th] = lerpRows(rows, v), a = lerpRows(rows, v - 0.02), b = lerpRows(rows, v + 0.02);
    let tx = b[0] - a[0], tz = b[1] - a[1];
    const l = hypot(tx, tz) || 1;
    tx /= l;
    tz /= l;
    const puff = max(0, 1 - abs(u) ** 2.8) ** 0.55;
    const fold = wr * (0.6 * sin(u * 5.2 + v * 7 + ph) + 0.4 * sin(u * 11 - v * 13 + ph * 1.7)) * puff;
    const s = o.shift?.(u, v) ?? 0;
    return [x - tz * w * u + tx * s, y0 + th * (puff + fold) + (o.bump?.(u, v) ?? 0) * puff + 0.001, z + tx * w * u + tz * s];
  };
  m.grid(nu, nv, false, (u, v) => at(u * 2 - 1, v), (u, v) => {
    const q = u * 2 - 1, f = sin(q * 5.2 + v * 7 + ph) * 0.6 + sin(q * 11 - v * 13 + ph * 1.7) * 0.4;
    return mul(paint(q, v), (0.62 + 0.4 * sqrt(max(0, 1 - abs(q) ** 3))) * (1 + 0.13 * f * min(1, wr * 5)));
  });
}

export type Weave = 'cloth' | 'quilt' | 'mail' | 'scale' | 'leather' | 'studs';

export interface GarmentSpec {
  c: string;
  c2: string;
  c3: string;
  weave: Weave;
  /** Ärmel: 0 keine … 1 lang */
  sleeve: number;
  /** Ärmelweite am Bund */
  cuff: number;
  /** Rocklänge unterhalb des Gürtels und Saumbreite */
  skirt: number;
  hem: number;
  belt: boolean;
  collar: 'round' | 'high' | 'open' | 'lace';
  front: 'none' | 'buttons' | 'lace' | 'trim' | 'stole' | 'apron' | 'flaps';
  sleeveColor?: string;
}

const base: Omit<GarmentSpec, 'c' | 'c2' | 'c3'> = { weave: 'cloth', sleeve: 0.9, cuff: 0.034, skirt: 0.2, hem: 0.17, belt: true, collar: 'round', front: 'none' };

/** Schnitt je Kleidungsart (Kennung wie in ItemVisual.kind) */
export function garmentSpec(kind: string, c: string, c2: string, c3: string): GarmentSpec {
  const s = { ...base, c, c2, c3 };
  switch (kind) {
    case 'shirt': return { ...s, skirt: 0.16, hem: 0.15, belt: false, collar: 'open', front: 'lace' };
    case 'apron': return { ...s, front: 'apron', skirt: 0.17 };
    case 'jerkin': return { ...s, weave: 'leather', sleeve: 0.2, cuff: 0.05, skirt: 0.13, hem: 0.15, collar: 'open', front: 'lace', sleeveColor: c2 };
    case 'doublet': return { ...s, skirt: 0.1, hem: 0.145, collar: 'high', front: 'buttons' };
    case 'gambeson': return { ...s, weave: 'quilt', skirt: 0.17, cuff: 0.038, collar: 'high', front: 'buttons' };
    case 'leather_armor': return { ...s, weave: 'leather', sleeve: 0.24, cuff: 0.058, skirt: 0.14, front: 'flaps' };
    case 'studded_leather': return { ...s, weave: 'studs', sleeve: 0.24, cuff: 0.058, skirt: 0.14, front: 'flaps' };
    case 'chainmail': return { ...s, weave: 'mail', sleeve: 0.55, cuff: 0.05, skirt: 0.17 };
    case 'chain_mail_heavy': return { ...s, weave: 'mail', sleeve: 0.9, cuff: 0.042, skirt: 0.2, front: 'stole', collar: 'high' };
    case 'scale_mail': return { ...s, weave: 'scale', sleeve: 0.35, cuff: 0.06, skirt: 0.15 };
    case 'robe': return { ...s, skirt: 0.32, hem: 0.22, cuff: 0.065, front: 'trim', collar: 'high' };
    case 'vestment': return { ...s, skirt: 0.32, hem: 0.21, cuff: 0.07, front: 'stole' };
    case 'dress': return { ...s, skirt: 0.33, hem: 0.24, sleeve: 0.8, cuff: 0.036, collar: 'lace', front: 'lace' };
    default: return s;
  }
}

const weavePaint = (w: Weave, C: RGB, D: RGB): ((u: number, v: number, nu: number, nv: number) => RGB) => {
  switch (w) {
    case 'mail': return (u, v, nu, nv) => { const i = Math.round(((u + 1) / 2) * nu), j = Math.round(v * nv); return mul(C, (i + j) % 2 ? 0.5 : 1.15); };
    case 'scale': return (_u, v, _nu, nv) => { const j = Math.round(v * nv); return mul(C, j % 2 ? 0.58 : 1.18); };
    case 'quilt': return (u, _v, nu) => mul(C, Math.round(((u + 1) / 2) * nu) % 2 ? 1.08 : 0.68);
    case 'leather': return (u, v) => mul(C, (abs(abs(u) - 0.52) < 0.05 ? 0.6 : 1) * (0.94 + 0.08 * sin(u * 9 + v * 11)));
    case 'studs': return (u) => mul(C, abs(abs(u) - 0.52) < 0.05 ? 0.65 : 1);
    default: void D; return () => C;
  }
};

/** Ausgebreitetes Kleidungsstück; Kragen bei −Z, Saum bei +Z. Zwei Netze: Stoff/Leder/Geflecht und Beschläge */
export function garmentGeo(s: GarmentSpec): { main: THREE.BufferGeometry; trim: THREE.BufferGeometry } {
  const key = `garment:${JSON.stringify(s)}`, m = new Mesh(), t = new Mesh();
  const main = cached(key, () => {
    const C = rgb(s.c), C2 = rgb(s.c2), fine = s.weave !== 'cloth' && s.weave !== 'leather' && s.weave !== 'studs';
    const nu = fine ? 26 : 16, nv = s.weave === 'quilt' ? 18 : fine ? 40 : 24, P = weavePaint(s.weave, C, C2);
    const top = -0.24, waist = top + 0.25, end = waist + s.skirt, L = end - top, vw = s.skirt / L, wr = s.weave === 'cloth' ? 0.2 : 0.08;
    const long = s.skirt > 0.25;
    const rows: Row[] = [];
    for (let i = 0; i <= 8; i++) {
      const v = i / 8, z = end - v * L;
      // Saum → Gürtel → Brust → Schulter
      const w = v < vw ? 0.118 + (s.hem - 0.118) * (1 - v / vw) ** 1.1 : v < 0.86 ? 0.118 + 0.03 * smooth(vw, 0.86, v) : 0.148 - 0.052 * ((v - 0.86) / 0.14) ** 1.4;
      rows.push([0, z, w, 0.036 * (v < vw ? 0.75 + 0.25 * (v / vw) : 1 - 0.35 * smooth(0.85, 1, v))]);
    }
    const hemWave = (u: number, v: number): number => (v < 0.12 ? (0.006 + (long ? 0.006 : 0)) * sin(u * 13) * (1 - v / 0.12) : 0) + (v > 0.86 ? -0.028 * (1 - min(1, abs(u) / 0.5) ** 2) * smooth(0.86, 1, v) : 0);
    const ridge = (u: number, v: number): number => {
      const pleat = v < vw ? 0.013 * (long ? 1.2 : 0.7) * (1 - v / vw) ** 0.6 * sin(u * (long ? 15 : 11) + 0.6) : 0;
      if (s.weave === 'quilt') return pleat * 0.3 + (Math.round(((u + 1) / 2) * nu) % 2 ? 0.0045 : -0.003);
      if (s.weave === 'scale') return (Math.round(v * nv) % 2 ? -0.002 : 0.0028) + 0.0022 * cos(u * 26 + (Math.round(v * nv) >> 1) * PI);
      return pleat;
    };
    const hemCol = s.weave === 'cloth' || s.weave === 'leather';
    // Ärmel zuerst (liegen unter dem Rumpf)
    if (s.sleeve > 0) for (const sd of [1, -1]) {
      const S = s.sleeveColor ? rgb(s.sleeveColor) : C, SP = s.sleeveColor ? weavePaint('cloth', S, C2) : P;
      const x0 = 0.105, z0 = top + 0.055, x1 = x0 + 0.17 * s.sleeve, z1 = z0 + 0.25 * s.sleeve, sn = fine ? 14 : 9, sv = max(4, Math.round((fine ? 24 : 13) * s.sleeve));
      const row: Row[] = [[x1 * sd, z1, s.cuff, 0.024], [(x0 + (x1 - x0) * 0.55) * sd, z0 + (z1 - z0) * 0.52, 0.04 + (s.cuff - 0.036) * 0.4, 0.029], [x0 * sd, z0, 0.052, 0.031]];
      cloth(m, row, (u, v) => (v < 0.12 && hemCol ? C2 : SP(u, v, sn, sv)), { nu: sn, nv: sv, wr: s.weave === 'cloth' ? 0.24 : 0.08, seed: sd + 3 });
    }
    cloth(m, rows, (u, v) => {
      if (hemCol && v < 0.045) return C2;
      if (s.front === 'trim' && abs(u) < 0.1) return abs(u) < 0.03 ? mul(C, 0.45) : C2;
      if (s.front === 'stole' && s.weave === 'mail' && abs(u) < 0.62 && v < 0.93) return abs(u) > 0.55 || v < 0.05 ? mul(C2, 1.35) : C2;
      return P(u, v, nu, nv);
    }, { nu, nv, wr, seed: 7, bump: ridge, shift: hemWave });
    const flat = (z0: number, z1: number, w0: number, w1: number, c: RGB, y0: number, n = 8, o: Cloth = {}): void => cloth(m, [[0, z0, w0, 0.006], [0, z1, w1, 0.006]], () => c, { nu: 10, nv: n, wr: 0.05, y0, ...o });
    if (s.front === 'apron') {
      // Schürze: Latz und Schoß, Band um den Nacken
      cloth(m, [[0, end - 0.012, 0.125, 0.012], [0, waist, 0.098, 0.012], [0, waist - 0.02, 0.078, 0.012], [0, top + 0.085, 0.066, 0.012]], (u, v) => mul(C2, abs(u) > 0.88 || v < 0.05 ? 0.72 : 1), { nu: 12, nv: 14, y0: 0.031, wr: 0.2, seed: 11 });
      for (const sd of [1, -1]) m.tube([[sd * 0.058, 0.046, top + 0.09], [sd * 0.062, 0.043, top + 0.04], [sd * 0.05, 0.03, top + 0.005]], 0.0045, 5, mul(C2, 0.8));
      flat(end - 0.05, end - 0.115, 0.05, 0.05, mul(C2, 0.88), 0.04, 4);
    }
    if (s.front === 'stole' && s.weave !== 'mail') for (const sd of [1, -1]) cloth(m, [[sd * 0.05, end - 0.05, 0.021, 0.008], [sd * 0.042, waist, 0.02, 0.008], [sd * 0.048, top + 0.05, 0.02, 0.008], [sd * 0.03, top + 0.005, 0.018, 0.008]], (_u, v) => (v < 0.09 || (v > 0.16 && v < 0.19) ? rgb(s.c3) : C2), { nu: 5, nv: 22, y0: 0.032, wr: 0.05 });
    if (s.front === 'flaps') {
      // Lederplatte über der Brust, Schoßlaschen
      cloth(m, [[0, waist - 0.01, 0.092, 0.013], [0, top + 0.12, 0.108, 0.016], [0, top + 0.06, 0.082, 0.013]], (u, v) => mul(C, abs(u) > 0.86 || v < 0.06 || v > 0.93 ? 0.62 : 1.12), { nu: 12, nv: 10, y0: 0.029, wr: 0.03 });
      for (let i = -2; i <= 2; i++) cloth(m, [[i * 0.058, end + 0.008, 0.026, 0.009], [i * 0.05, waist + 0.01, 0.026, 0.009]], (u, v) => mul(C, abs(u) > 0.75 || v < 0.1 ? 0.6 : 1.05), { nu: 5, nv: 6, y0: 0.026, wr: 0.02 });
      for (const sd of [1, -1]) cloth(m, [[sd * 0.168, top + 0.125, 0.052, 0.018], [sd * 0.13, top + 0.06, 0.056, 0.026], [sd * 0.1, top + 0.02, 0.04, 0.012]], (u, v) => mul(C, abs(u) > 0.84 || v < 0.1 ? 0.58 : 1.1), { nu: 9, nv: 8, y0: 0.022, wr: 0.02 });
    }
    // Halsausschnitt: dunkles Inneres, darüber Kragen
    m.grid(18, 2, true, (u, v) => { const a = u * TAU, r = 1 - v; return [cos(a) * 0.046 * r, 0.033 + 0.001 * v, top + 0.026 + sin(a) * 0.028 * r]; }, () => mul(C, 0.2), true);
    const CC = s.collar === 'lace' ? rgb('#efe8d8') : s.weave === 'cloth' || s.weave === 'quilt' ? C2 : mul(C, 0.8), ch = s.collar === 'high' ? 0.022 : 0.009;
    m.grid(22, 4, true, (u, v) => { const a = u * TAU, q = [1.0, 1.16, 1.24, 1.12, 0.96][Math.round(v * 4)], y = [0, 0.4, 0.9, 1, 0.55][Math.round(v * 4)], gap = s.collar === 'open' || s.collar === 'high' ? 1 - 0.75 * exp(-(((a - PI / 2) / 0.4) ** 2)) : 1; return [cos(a) * 0.05 * q, 0.03 + ch * y * gap, top + 0.026 + sin(a) * 0.032 * q]; }, (_u, v) => mul(CC, 0.75 + 0.35 * v), true);
    if (s.front === 'lace') {
      const zA = top + 0.055, n = s.collar === 'lace' ? 6 : 4;
      m.grid(2, 6, false, (u, v) => [(u - 0.5) * 0.02 * (1 - v * 0.4) * (0.4 + v), 0.0415 - 0.004 * v * v, zA + (1 - v) * n * 0.021], () => mul(C, 0.3));
      for (let i = 0; i < n; i++) for (const sd of [1, -1]) m.tube([[-0.013 * sd, 0.043, zA + i * 0.021], [0, 0.0455, zA + (i + 0.5) * 0.021], [0.013 * sd, 0.043, zA + (i + 1) * 0.021]], 0.0017, 4, s.collar === 'lace' ? rgb('#efe8d8') : rgb('#caa56a'));
    }
    if (s.belt) {
      const B = rgb(s.c3);
      m.grid(14, 3, false, (u, v) => { const q = u * 2 - 1, y = 0.036 * max(0, 1 - abs(q) ** 2.8) ** 0.55 * 1.02; return [q * 0.122, y + (s.front === 'apron' ? 0.014 * (abs(q) < 0.82 ? 1 : 0) : 0) + [0, 0.0055, 0.0055, 0][Math.round(v * 3)] + 0.002, waist + [0.0125, 0.011, -0.011, -0.0125][Math.round(v * 3)]]; }, (_u, v) => mul(s.front === 'trim' || s.front === 'stole' ? C2 : B, v < 0.1 || v > 0.9 ? 0.6 : 1));
      // herabhängendes Gürtelende
      cloth(m, [[0.048, waist + 0.1, 0.0085, 0.003], [0.04, waist + 0.05, 0.0095, 0.003], [0.026, waist, 0.0095, 0.003]], () => mul(s.front === 'trim' || s.front === 'stole' ? C2 : B, 0.92), { nu: 3, nv: 8, y0: 0.034, wr: 0.05 });
    }
    return m.build();
  });
  const trim = cached(`${key}:trim`, () => {
    const top = -0.24, waist = top + 0.25, end = waist + s.skirt, G = rgb(s.front === 'flaps' || s.weave === 'mail' ? '#b8bcc4' : '#d0a848');
    const knob = (x: number, y: number, z: number, r: number, c = G): void => { t.grid(7, 3, true, (u, v) => { const a = u * TAU, b = v * 1.57; return [x + cos(a) * cos(b) * r, y + sin(b) * r * 0.7, z + sin(a) * cos(b) * r]; }, (_u, v) => mul(c, 0.8 + 0.4 * v), true); };
    if (s.belt) for (const [w, h] of [[0.021, 0.018]]) t.tube([[-w, 0.045, waist - h], [w, 0.045, waist - h], [w, 0.045, waist + h], [-w, 0.045, waist + h], [-w, 0.045, waist - h]].map(([x, y, z]) => [x, y + (s.front === 'apron' ? 0.013 : 0), z] as V3), 0.0032, 5, G);
    if (s.front === 'buttons') for (let i = 0; i < 7; i++) { const z = top + 0.07 + i * 0.026; if (abs(z - waist) > 0.02) knob(0, 0.037, z, 0.0062); }
    if (s.weave === 'studs') for (let j = 0; j < 9; j++) for (let i = -2; i <= 2; i++) { const z = top + 0.09 + j * 0.036; if (z < end - 0.02 && abs(z - waist) > 0.02) knob((i + (j % 2 ? 0.5 : 0)) * 0.036, z < waist ? 0.042 : 0.034, z, 0.0052); }
    if (s.front === 'flaps') for (const sd of [1, -1]) { knob(sd * 0.078, 0.038, top + 0.09, 0.006); knob(sd * 0.075, 0.038, waist - 0.03, 0.006); knob(sd * 0.13, 0.045, top + 0.1, 0.006); }
    if (t.pos.length === 0) knob(0, 0.01, 0, 0.0005);
    return t.build();
  });
  return { main, trim };
}

export function trousersGeo(color: string, tight: boolean): THREE.BufferGeometry {
  return cached(`trousers:${color}|${tight}`, () => {
    const m = new Mesh(), C = rgb(color), D = mul(C, 0.62), w = tight ? 0.034 : 0.048;
    for (const sd of [1, -1]) cloth(m, [[sd * 0.082, 0.26, w * 0.86, 0.024], [sd * 0.074, 0.1, w, 0.028], [sd * 0.058, -0.06, 0.06, 0.032], [sd * 0.05, -0.14, 0.062, 0.03]], (u, v) => (v < 0.045 ? D : mul(C, abs(u - sd * 0.1) < 0.04 ? 0.82 : 1)), { nu: 10, nv: 22, seed: sd + 5, wr: 0.26, bump: (u, v) => (v > 0.42 && v < 0.6 ? 0.004 * sin(v * 60) * (1 - abs(u)) : 0) });
    cloth(m, [[0, -0.05, 0.108, 0.034], [0, -0.13, 0.112, 0.036], [0, -0.205, 0.094, 0.028]], (u, v) => mul(C, abs(u) < 0.03 && v < 0.8 ? 0.55 : 1), { nu: 14, nv: 10, wr: 0.18, seed: 9 });
    // Bund mit Öffnung und Schnürung
    m.grid(20, 3, true, (u, v) => { const a = u * TAU, q = [1, 1.05, 1.0, 0.86][Math.round(v * 3)]; return [cos(a) * 0.096 * q, 0.014 + [0, 0.018, 0.026, 0.02][Math.round(v * 3)] * (1 + 0.1 * sin(a * 3)), -0.205 + sin(a) * 0.026 * q]; }, (_u, v) => mul(D, 0.9 + 0.4 * v), true);
    m.grid(16, 1, true, (u, v) => { const a = u * TAU, r = 1 - v; return [cos(a) * 0.084 * r, 0.032, -0.205 + sin(a) * 0.021 * r]; }, () => mul(C, 0.22), true);
    for (const sd of [1, -1]) m.tube([[0, 0.044, -0.176], [sd * 0.014, 0.045, -0.155], [sd * 0.02, 0.041, -0.12]], 0.0024, 4, rgb('#d8c49a'));
    return m.build();
  });
}

export function cloakGeo(color: string, lining: string, trim: string): THREE.BufferGeometry {
  return cached(`cloak:${color}|${lining}|${trim}`, () => {
    const m = new Mesh(), C = rgb(color), L = rgb(lining), T = rgb(trim);
    cloth(m, [[0, 0.27, 0.29, 0.03], [0, 0.13, 0.235, 0.034], [0, -0.03, 0.17, 0.036], [0, -0.16, 0.105, 0.036], [0, -0.215, 0.075, 0.03]], (u, v) => (v < 0.05 ? T : abs(u) < 0.045 ? mul(L, 0.8) : C), {
      nu: 40, nv: 20, wr: 0.06, seed: 3,
      bump: (u, v) => 0.021 * (1 - v) ** 0.55 * sin(u * 17 + 0.5 * sin(v * 4)) + (abs(u) < 0.05 ? -0.018 : 0),
      shift: (u, v) => (0.012 * sin(u * 17) - 0.05 * u * u) * (1 - v) ** 2,
    });
    // umgeschlagene Vorderkante zeigt das Futter
    for (const sd of [1, -1]) cloth(m, [[sd * 0.036, 0.262, 0.026, 0.012], [sd * 0.028, 0.06, 0.02, 0.012], [sd * 0.022, -0.14, 0.013, 0.011]], () => L, { nu: 5, nv: 12, y0: 0.031, wr: 0.25, seed: sd + 2 });
    // Kapuze, flach gefaltet, mit dunkler Öffnung
    cloth(m, [[0, -0.12, 0.098, 0.026], [0, -0.2, 0.106, 0.036], [0, -0.275, 0.066, 0.026], [0.008, -0.305, 0.016, 0.01]], (u, v) => mul(C, v < 0.08 ? 0.7 : 1.05), { nu: 16, nv: 12, y0: 0.022, wr: 0.22, seed: 12 });
    m.grid(18, 2, true, (u, v) => { const a = u * TAU, r = 1 - v; return [cos(a) * 0.064 * r, 0.054 - 0.004 * v, -0.165 + sin(a) * 0.03 * r]; }, (_u, v) => mul(L, 0.45 - 0.2 * v), true);
    m.tube(Array.from({ length: 19 }, (_, i) => { const a = (i / 18) * TAU; return [cos(a) * 0.066, 0.055, -0.165 + sin(a) * 0.031] as V3; }), 0.0055, 5, mul(C, 1.12));
    return m.build();
  });
}

/** Stiefel (oder flacher Schuh), Spitze nach +Z */
export function footwearGeo(kind: 'boots' | 'shoes' | 'iron_boots', color: string, second: string): THREE.BufferGeometry {
  return cached(`footwear:${kind}|${color}|${second}`, () => {
    const m = new Mesh(), C = rgb(color), S = rgb(second), low = kind === 'shoes', sole = rgb('#2c2018'), iron = kind === 'iron_boots';
    // [y, z, halbe Breite, halbe Höhe, Neigung]
    const R: number[][] = [[0.02, 0.152, 0.002, 0.002, 0], [0.024, 0.149, 0.018, 0.012, 0], [0.028, 0.138, 0.03, 0.019, 0], [0.032, 0.11, 0.038, 0.025, 0.02], [0.036, 0.075, 0.039, 0.031, 0.1], [0.044, 0.035, 0.0355, 0.041, 0.35], [0.058, 0.0, 0.033, 0.05, 0.75], [0.082, -0.022, 0.0325, 0.048, 1.15], [0.106, -0.031, 0.034, 0.043, 1.45], [0.135, -0.034, 0.037, 0.042, 1.57], [0.17, -0.036, 0.0405, 0.045, 1.57], [0.205, -0.038, 0.044, 0.048, 1.57], [0.24, -0.04, 0.047, 0.051, 1.57]];
    const rows = low ? R.slice(0, 9) : R, n = rows.length - 1;
    m.grid(18, n, true, (u, _v, _i, j) => {
      const [y, z, w, h, th] = rows[j], a = u * TAU, k = 1 + (j > 6 && j < 11 ? 0.035 * sin(j * 2.4 + a * 2) : 0);
      const b = sin(a) * h * k;
      return [cos(a) * w * k, max(0.01, y + cos(th) * b), z + sin(th) * b];
    }, (u, _v, p) => {
      const j = rows.findIndex((r) => abs(r[1] - p[2]) < 0.2 && r[0] >= p[1] - 0.06), a = u * TAU;
      void j;
      const cap = p[2] > 0.105, seam = abs(sin(a * 0.5 + PI / 4)) < 0.1;
      return iron && cap ? S : mul(cap && !low ? mul(C, 0.84) : C, (seam ? 0.7 : 1) * (0.82 + 0.22 * smooth(0, 0.07, p[1]) + 0.06 * sin(p[1] * 90 + a * 3)));
    }, true);
    // Sohle und Absatz
    const so = (a: number, q: number): [number, number] => { const s = sin(a), z = 0.036 + s * 0.121 * q; return [cos(a) * (0.04 - 0.006 * (s < 0 ? 1 : 0)) * q * (1 - 0.25 * max(0, s) ** 4), z]; };
    m.grid(22, 3, true, (u, _v, _i, j) => { const [x, z] = so(u * TAU, [1, 1.03, 1.03, 0.9][j]); return [x, [0, 0.001, 0.012, 0.014][j], z]; }, (_u, v) => mul(sole, 0.8 + v * 0.6), true);
    if (!low) m.grid(14, 2, true, (u, _v, _i, j) => { const a = u * TAU; return [cos(a) * 0.034, [0, 0.022, 0.024][j], -0.048 + sin(a) * 0.036 * [1, 1, 0.9][j]]; }, () => sole, true);
    // Stulpe bzw. Schaftrand mit dunklem Innenraum
    const T = rows[n], cx = T[1], top = T[0], cu = low ? 0.012 : 0.034;
    m.grid(18, 5, true, (u, _v, _i, j) => { const a = u * TAU, q = [1.02, 1.12, 1.16, 1.12, 0.98, 0.9][j], y = [-cu, -cu, -cu * 0.4, 0.004, 0.006, -0.004][j]; return [cos(a) * T[2] * q, top + y + (low ? 0.012 * max(0, -sin(a)) : 0.006 * sin(a)), cx + sin(a) * T[3] * q]; }, (_u, v) => (iron ? mul(C, 0.8) : mul(low ? mul(C, 0.8) : S, 0.8 + 0.35 * v)), true);
    m.grid(16, 2, true, (u, v) => { const a = u * TAU, r = 0.93 * (1 - v); return [cos(a) * T[2] * r, top - 0.006 - 0.05 * v ** 0.6, cx + sin(a) * T[3] * r]; }, (_u, v) => mul(C, 0.3 - 0.2 * v), true);
    // Schnürung am Spann, bei Stiefeln Riemen am Knöchel
    const lace = low ? rgb('#cbb287') : mul(S, 0.9);
    for (let i = 0; i < (low ? 3 : 5); i++) {
      const f = low ? 4.6 + i * 0.75 : 5.4 + i * 1.0, j = floor(f), q = f - j, [y, z, w, h, th] = rows[min(n - 1, j)].map((x, k) => x + (rows[min(n, j + 1)][k] - x) * q);
      const pt = (a: number): V3 => [cos(a) * w * 1.03, y + cos(th) * sin(a) * h * 1.045, z + sin(th) * sin(a) * h * 1.045];
      m.tube([pt(0.95), pt(1.3), pt(1.57), pt(1.84), pt(2.2)], 0.0022, 4, lace);
    }
    if (iron) for (const [y, z, w, h, th] of [rows[6], rows[9], rows[11]]) m.grid(18, 3, true, (u, _v, _i, j) => { const a = u * TAU, q = [1.02, 1.09, 1.09, 1.02][j], o = [-0.011, -0.009, 0.009, 0.011][j], b = sin(a) * h * q; return [cos(a) * w * q, max(0.012, y + cos(th) * b + sin(th) * o), z + sin(th) * b - cos(th) * o]; }, () => S, true);
    else if (!low) m.grid(18, 3, true, (u, _v, _i, j) => { const [y, z, w, h, th] = rows[7], a = u * TAU, q = [1.02, 1.08, 1.08, 1.02][j], o = [-0.008, -0.007, 0.007, 0.008][j], b = sin(a) * h * q; return [cos(a) * w * q, max(0.012, y + cos(th) * b + sin(th) * o), z + sin(th) * b - cos(th) * o]; }, () => mul(C, 0.62), true);
    return m.build();
  });
}

/** Beidseitig sichtbare Fläche: Netz und gewendete Kopie, leicht versetzt */
function sheet(m: Mesh, nu: number, nv: number, closed: boolean, at: (u: number, v: number) => V3, color: (u: number, v: number, p: V3) => RGB, under: (u: number, v: number, p: V3) => RGB, th = 0.003): void {
  m.grid(nu, nv, closed, at, color);
  m.grid(nu, nv, closed, (u, v) => { const p = at(u, v); return [p[0], p[1] - th, p[2]]; }, under, true);
}

export function hatGeo(kind: string, color: string, second: string, third: string): THREE.BufferGeometry {
  return cached(`hat:${kind}|${color}|${second}|${third}`, () => {
    const m = new Mesh(), C = rgb(color), S = rgb(second), T = rgb(third);
    switch (kind) {
      case 'hat_feather': {
        // breite, seitlich aufgeschlagene Krempe, eingedrückte Krone, Band
        sheet(m, 40, 6, true, (u, v) => { const a = -u * TAU, r = 0.082 + 0.108 * v, side = abs(cos(a)) ** 3; return [cos(a) * r * (0.94 - 0.1 * side * v), 0.012 + (0.052 * side - 0.006 * (1 - side)) * v * v + 0.002 * sin(a * 5), sin(a) * r * 1.08]; }, (_u, v) => mul(C, v > 0.94 ? 0.62 : 0.86 + 0.16 * v), (_u, v) => mul(C, 0.55 + 0.1 * v), 0.004);
        m.grid(36, 12, true, (u, v) => { const a = u * TAU, t = min(1, v / 0.72), top = max(0, (v - 0.72) / 0.28), dent = exp(-((sin(a) / 0.42) ** 2)) * (1 - top) + top; const r = (0.088 - 0.018 * t ** 1.4) * (1 - top ** 1.6); return [cos(a) * r * 0.93, 0.012 + 0.098 * sin(t * 1.57) + 0.006 * sin(top * PI) - 0.03 * top * dent * exp(-((cos(a) * r / 0.03) ** 2)), sin(a) * r * 1.1]; }, (_u, v) => mul(C, 0.78 + 0.3 * v), true);
        m.grid(36, 3, true, (u, _v, _i, j) => { const a = u * TAU, q = [0.0885, 0.092, 0.0905, 0.086][j]; return [cos(a) * q * 0.93, [0.012, 0.014, 0.033, 0.035][j], sin(a) * q * 1.1]; }, (_u, v) => mul(S, v > 0.2 && v < 0.8 ? 1.05 : 0.7), true);
        break;
      }
      case 'hood': {
        // Schulterkragen und hochstehende Kapuze mit Öffnung nach +Z
        sheet(m, 44, 7, true, (u, v) => { const a = -u * TAU, r = 0.082 + 0.09 * v; return [cos(a) * r * 1.12, 0.062 * (1 - v ** 1.5) + 0.0035 + 0.007 * v * sin(a * 11), sin(a) * r * 0.92 + 0.004 * v * sin(a * 11)]; }, (_u, v) => (v > 0.93 ? mul(S, 1.4) : mul(C, 0.8 + 0.2 * v)), () => mul(S, 0.8));
        m.grid(32, 14, true, (u, v) => { const a = u * TAU, b = v * 1.57 * 1.02, front = max(0, sin(a)); const r = cos(min(1.57, b)) ** 0.62; return [cos(a) * 0.088 * r, 0.055 + 0.165 * sin(b) - 0.012 * front * v, sin(a) * 0.092 * r - 0.03 * v ** 2 - 0.012 * front * sin(v * PI)]; }, (u, v) => mul(C, 0.82 + 0.16 * v + 0.07 * sin(u * TAU * 7 + v * 5)), true);
        m.grid(26, 5, true, (u, v) => { const a = u * TAU, r = 1 - v; return [cos(a) * 0.05 * r, 0.118 + sin(a) * 0.06 * r, 0.0785 - 0.018 * max(0, sin(a)) * r - 0.004 * v - 0.02 * (1 - r * r) * 0.1]; }, (_u, v) => mul(S, 0.3 - 0.22 * v));
        m.tube(Array.from({ length: 27 }, (_, i) => { const a = (i / 26) * TAU; return [cos(a) * 0.055, 0.118 + sin(a) * 0.065, 0.0765 - 0.022 * max(0, sin(a))] as V3; }), 0.0085, 6, mul(C, 1.15));
        for (const sd of [1, -1]) m.tube([[sd * 0.012, 0.055, 0.093], [sd * 0.02, 0.04, 0.115], [sd * 0.028, 0.016, 0.15]], 0.0026, 4, rgb('#c8b080'));
        break;
      }
      case 'kerchief': {
        // zum Dreieck gelegtes Tuch mit Knoten
        cloth(m, [[0, 0.13, 0.012, 0.01], [0, 0.03, 0.11, 0.022], [0, -0.07, 0.185, 0.026], [0, -0.095, 0.17, 0.02]], (u, v) => (abs(u) > 0.9 || v > 0.94 ? mul(C, 0.8) : (floor((u + 1) * 7) + floor(v * 8)) % 2 ? C : mul(mixc(C, rgb('#a83a2a'), 0.55), 1)), { nu: 28, nv: 16, wr: 0.35, seed: 4 });
        for (const sd of [1, -1]) cloth(m, [[sd * 0.255, -0.03 - sd * 0.02, 0.022, 0.009], [sd * 0.2, -0.075, 0.014, 0.012], [sd * 0.13, -0.085, 0.022, 0.016]], () => mul(C, 0.93), { nu: 6, nv: 9, y0: 0.004, wr: 0.4, seed: sd + 6 });
        break;
      }
      default: {
        // Wollmütze: gerippter Strick, umgeschlagener Rand, kleine Quaste
        m.grid(48, 12, true, (u, v) => { const a = u * TAU, b = v * 1.57, rib = 1 + 0.028 * (floor(u * 48) % 2 ? 1 : -1), r = cos(b) ** 0.55 * 0.104 * rib; return [cos(a) * r + 0.012 * v ** 3, 0.03 + 0.1 * sin(b) * (1 - 0.06 * sin(a)), sin(a) * r * 1.04 - 0.014 * v ** 3]; }, (u, v) => mul(C, (floor(u * 48) % 2 ? 1.1 : 0.72) * (0.88 + 0.12 * v)), true);
        m.grid(48, 6, true, (u, v) => { const a = u * TAU, b = -1.4 + v * 3.3, rib = floor(u * 48) % 2 ? 0.003 : -0.002, r = 0.104 + (0.013 + rib) * cos(b); return [cos(a) * r, 0.024 + 0.022 * sin(b), sin(a) * r * 1.04]; }, (u) => mul(S, floor(u * 48) % 2 ? 1.25 : 0.8), true);
        for (let i = 0; i < 12; i++) { const a = i * 2.4, r = 0.02; m.tube([[0.012, 0.128, -0.014], [0.012 + cos(a) * r * 0.7, 0.146, -0.014 + sin(a) * r * 0.7], [0.012 + cos(a) * r * 1.2, 0.138 + 0.008 * (i % 3), -0.014 + sin(a) * r * 1.2]], [0.003, 0.0045, 0.002], 4, mul(T, 0.8 + 0.4 * ((i * 7) % 5) / 5)); }
      }
    }
    return m.build();
  });
}

/** Stirnreif: `leaves` setzt Blattwerk auf */
export function circletGeo(metal: string, leaves: string): THREE.BufferGeometry {
  return cached(`circlet:${metal}|${leaves}`, () => {
    const m = new Mesh(), C = rgb(metal);
    const pt = (a: number, lift = 0): V3 => { const f = exp(-(((((a - PI / 2 + PI + TAU) % TAU) - PI) / 0.42) ** 2)); return [cos(a) * 0.092, 0.013 + 0.026 * f + lift, sin(a) * 0.105 + 0.006 * f]; };
    for (const [h, r] of [[0, 0.0042], [0.0085, 0.0026], [-0.0085, 0.0026]] as [number, number][]) m.tube(Array.from({ length: 49 }, (_, i) => pt((i / 48) * TAU, h)), r, 6, (t) => mul(C, 0.9 + 0.2 * sin(t * 60)));
    if (leaves) for (let i = 0; i < 9; i++) for (const sd of [1, -1]) {
      const a = PI / 2 + sd * (0.24 + i * 0.26), p = pt(a, 0.004), d = new THREE.Vector3(-sin(a) * sd, 0.5, cos(a) * sd).normalize();
      leaf(m, p, d, new THREE.Vector3(cos(a), 0.3, sin(a)), 0.03 - i * 0.0012, 0.013, i % 2 ? rgb(leaves) : mul(C, 1.05));
    } else for (const sd of [1, -1]) m.tube(Array.from({ length: 12 }, (_, i) => { const q = i / 11, a = PI / 2 + sd * (0.1 + 0.32 * q); const p = pt(a, 0.014 * sin(q * PI) + 0.004); return [p[0], p[1], p[2] + 0.002] as V3; }), 0.002, 4, mul(C, 1.1));
    return m.build();
  });
}

// ───────────────────────────── Schmuck ─────────────────────────────

export type Outline = [number, number][];

/** Flaches Schmuckstück mit gefaster Kante aus einem Umriss (x, z); liegt auf y = 0 */
export function plate(m: Mesh, o: Outline, h: number, c: RGB, x = 0, y = 0, z = 0, dome = 0, s = 1): void {
  // Umlaufsinn vereinheitlichen, damit die Oberseite nach oben zeigt
  if (o.reduce((a, p, i) => { const q = o[(i + 1) % o.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) < 0) o = o.slice().reverse();
  const n = o.length, K = [1, 1, 0.9, 0.5, 0], H = [0, 0.6, 1, 1 + dome * 0.75, 1 + dome];
  m.grid(n, 4, true, (_u, _v, i, j) => [x + o[i % n][0] * K[j] * s, y + H[j] * h, z + o[i % n][1] * K[j] * s], (_u, v) => mul(c, [0.6, 0.8, 1.2, 1, 1.02][Math.round(v * 4)]), true);
}

/** Ausgesägte Platte mit gerundeter Kante für Umrisse, die nicht sternförmig sind */
function fret(m: Mesh, o: Outline, h: number, c: RGB, x: number, y: number, z: number): void {
  const v = o.map(([a, b]) => new THREE.Vector2(a, b));
  if (THREE.ShapeUtils.isClockWise(v)) v.reverse();
  const n = v.length;
  m.grid(n, 1, true, (_u, q, i) => [x + v[i % n].x, y + q * h, z + v[i % n].y], (_u, q) => mul(c, 0.62 + 0.3 * q), true);
  for (const [a, b, d] of THREE.ShapeUtils.triangulateShape(v, [])) m.tri([x + v[a].x, y + h, z + v[a].y], [x + v[d].x, y + h, z + v[d].y], [x + v[b].x, y + h, z + v[b].y], c);
  m.tube([...v, v[0]].map((p) => [x + p.x * 0.975, y + h - 0.0006, z + p.y * 0.975] as V3), 0.0013, 5, mul(c, 1.08));
}

const polar = (n: number, r: (a: number) => number): Outline => Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU; return [cos(a) * r(a), sin(a) * r(a)]; });

/** Eichenblatt, Spitze nach +Z */
export function oakLeaf(len: number): Outline {
  const N = 30, o: Outline = [];
  for (let i = 0; i < N * 2; i++) {
    const down = i < N, u = down ? i / N : (2 * N - i) / N, w = (down ? 1 : -1) * len * 0.31 * sin(min(1, u * 0.97 + 0.03) * PI) ** 0.6 * (1 + 0.27 * cos(u * PI * 7 + 0.5));
    o.push([-w, (u - 0.5) * len]);
  }
  return o;
}

function veins(m: Mesh, len: number, y: number, z: number, c: RGB): void {
  m.tube([[0, y, z - len * 0.62], [0, y + 0.0004, z], [0, y, z + len * 0.42]], [len * 0.022, len * 0.018, len * 0.006], 4, c);
  for (let i = 0; i < 4; i++) for (const s of [1, -1]) { const q = z + (-0.28 + i * 0.17) * len; m.tube([[0, y, q], [s * len * 0.2, y, q + len * 0.1]], [len * 0.012, len * 0.005], 3, c); }
}

export type Pendant = 'fangs' | 'leaf' | 'fox' | 'company' | 'star' | 'oak' | 'sun' | 'ward' | 'dawn';

/** Anhänger samt Kordel bzw. Kette, liegt flach; Stein sitzt gesondert bei `gem` (Mitte, Radius) */
export function amuletGeo(kind: Pendant, metal: string, cord: string): THREE.BufferGeometry {
  return cached(`amulet:${kind}|${metal}|${cord}`, () => {
    const m = new Mesh(), C = rgb(metal), K = rgb(cord), chain = ['star', 'sun', 'ward', 'dawn', 'oak'].includes(kind), z = 0.052;
    // Schlaufe: fällt locker, kreuzt sich hinten
    const loop: V3[] = [];
    for (let i = 0; i <= 60; i++) { const t = i / 60, a = -PI * 1.5 + t * TAU, w = 0.078 * (1 + 0.1 * sin(a * 3)); loop.push([sin(t * TAU) * w * (1 - 0.25 * cos(t * TAU)) * 0.95, 0.0035 + 0.002 * abs(sin(t * 21)), 0.012 - 0.085 * (1 - cos(t * TAU))]); void a; }
    m.tube(loop, loop.map((_, i) => (chain ? (i % 2 ? 0.0032 : 0.0018) : 0.0024)), 5, (t) => (chain ? mul(K, floor(t * 60) % 2 ? 1.15 : 0.7) : mul(K, 0.85 + 0.25 * (floor(t * 120) % 2))));
    // Öse
    if (kind !== 'fangs') m.tube(Array.from({ length: 11 }, (_, i) => { const a = (i / 10) * TAU; return [0, 0.0065 + sin(a) * 0.005, 0.016 + cos(a) * 0.006] as V3; }), 0.0018, 4, chain ? mul(C, 0.9) : rgb('#b8925a'));
    const D = mul(C, 0.5);
    switch (kind) {
      case 'fangs':
        for (const [x, l, r] of [[0, 0.075, 0.0095], [0.021, 0.05, 0.0075], [-0.021, 0.05, 0.0075]]) {
          const pts: V3[] = [], rr: number[] = [];
          for (let i = 0; i <= 9; i++) { const t = i / 9; pts.push([x * (1 + 0.35 * t) + 0.009 * t * t, 0.0085 - 0.003 * t, 0.014 + l * t]); rr.push(r * (1 - t ** 1.7) + 0.0006); }
          m.tube(pts, rr, 9, (t) => mixc(rgb('#c8a878'), C, smooth(0, 0.35, t)));
          m.tube([0, 1, 2, 3].map((i) => [x * 1.03, 0.0085, 0.013 + i * 0.0025] as V3), r * 1.13, 8, (t) => mul(K, 0.8 + 0.4 * (Math.round(t * 3) % 2)));
        }
        for (const x of [0.0105, -0.0105, 0.034, -0.034]) m.grid(8, 5, true, (u, v) => { const a = u * TAU, b = (v - 0.5) * PI, r = 0.0055; return [x + cos(a) * cos(b) * r, 0.006 + sin(b) * r, 0.01 + sin(a) * cos(b) * r]; }, () => rgb('#8a3a24'), true);
        break;
      case 'leaf':
        plate(m, oakLeaf(0.082), 0.0052, C, 0, 0, z + 0.004, 0.25);
        veins(m, 0.082, 0.0068, z + 0.004, D);
        // geschnitzte Krone über dem Blatt
        for (let i = -1; i <= 1; i++) m.tube([[i * 0.009, 0.0068, 0.028], [i * 0.0125, 0.0072, 0.019]], [0.0032, 0.0008], 4, mul(C, 1.05));
        break;
      case 'fox': {
        // geschnitzter, sitzender Fuchs aus Eschenholz (von der Seite), mit Kerben für Keule, Rute und Fell
        const f = 0.00115, L = mixc(C, [1, 1, 1], 0.3);
        const fox: Outline = ([[22, -12.5], [13, -19], [12, -31], [7, -23], [2, -30], [-1, -18], [-6, -8], [-13, 3], [-16.5, 11], [-18, 19], [-23.5, 13], [-26, -2], [-34, 5], [-37.5, 15], [-33, 26], [-26, 30.5], [-18, 31], [14, 31], [13, 26.4], [9, 25.6], [8.4, 12], [10.6, 5], [9, -5], [16, -8]] as Outline).map(([a, b]) => [a * f, b * f]);
        fret(m, fox, 0.0072, C, 0, 0, z);
        const cut = (pts: [number, number][], r: number, c: RGB): void => { m.tube(pts.map(([a, b]) => [a * f, 0.0074, z + b * f] as V3), r, 4, c); };
        cut([[-14, 28], [-14.5, 20], [-10, 14.5], [-3, 13.6], [2.4, 17], [2.6, 23], [0, 28]], 0.0009, D);
        cut([[3.6, 14], [4.4, 20], [6, 27]], 0.0008, D);
        cut([[-20, 20], [-26, 18.6], [-32, 24]], 0.0009, D);
        cut([[10.8, -27], [9.6, -20.5]], 0.0008, D);
        for (const [a, b, c, e] of [[-8, 0, -11.5, 12], [-3, -5, -6, 8], [-26.6, 4, -30, 14], [2, -12, 0, 2]]) cut([[a, b], [(a + c) / 2 + 0.6, (b + e) / 2], [c, e]], 0.0006, mul(C, 0.7));
        cut([[8, 0], [6.4, 6], [7, 12]], 0.0022, L);
        cut([[-27, 0], [-31.6, 8], [-34, 15]], 0.0018, L);
        for (const [a, b, r] of [[11.4, -14.6, 0.0019], [21, -12.4, 0.0021]]) plate(m, polar(8, () => r), 0.0018, rgb('#1c120c'), a * f, 0.0066, z + b * f, 0.5);
        break;
      }
      case 'company': {
        // gelochte Kupfermünze: sieben Kerben, an der achten Stelle sitzt das Loch für das Band
        plate(m, polar(36, () => 0.033), 0.0042, C, 0, 0, z);
        m.tube(Array.from({ length: 37 }, (_, i) => { const a = (i / 36) * TAU; return [cos(a) * 0.0312, 0.0046, z + sin(a) * 0.0312] as V3; }), 0.0016, 4, mul(C, 1.2));
        m.tube(Array.from({ length: 21 }, (_, i) => { const a = (i / 20) * TAU; return [cos(a) * 0.01, 0.0044, z + sin(a) * 0.01] as V3; }), 0.0009, 4, mul(C, 0.75));
        for (let i = 1; i < 8; i++) { const a = -PI / 2 + (i / 8) * TAU, P = (r: number, q: number, y: number): V3 => [cos(a) * r - sin(a) * q, y, z + sin(a) * r + cos(a) * q]; m.tube([P(0.0145, 0, 0.0043), P(0.02, 0, 0.0046), P(0.0265, 0, 0.0043)], [0.0006, 0.0017, 0.0006], 5, mul(C, 0.28)); m.tube([P(0.0145, 0.0019, 0.0044), P(0.0265, 0.0019, 0.0044)], 0.0006, 3, mul(C, 1.3)); }
        plate(m, polar(12, () => 0.0052), 0.0012, rgb('#1a100a'), 0, 0.0042, z - 0.0215, 0.2);
        m.tube([[0, 0.0068, 0.014], [0, 0.0105, z - 0.03], [0, 0.0058, z - 0.0205]], 0.002, 5, K);
        break;
      }
      case 'star':
        plate(m, polar(48, (a) => { const q = abs(((a * 8) / TAU + 100.5) % 1 - 0.5) * 2, big = Math.round((a * 8) / TAU) % 2 === 0; return 0.017 + (big ? 0.03 : 0.017) * (1 - q) ** 1.3; }), 0.0055, C, 0, 0, z, 0.3);
        m.tube(Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * TAU; return [cos(a) * 0.0155, 0.0078, z + sin(a) * 0.0155] as V3; }), 0.0024, 5, mul(C, 1.15));
        for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + PI / 4; m.tube([[cos(a) * 0.0165, 0.0075, z + sin(a) * 0.0165], [cos(a) * 0.0105, 0.0125, z + sin(a) * 0.0105]], [0.0024, 0.0012], 4, mul(C, 1.2)); }
        break;
      case 'oak': {
        plate(m, oakLeaf(0.074), 0.0042, C, -0.008, 0, z + 0.002, 0.3);
        m.tube([[-0.008, 0.0058, z - 0.04], [-0.008, 0.0062, z], [-0.008, 0.0056, z + 0.032]], [0.0017, 0.0014, 0.0005], 4, D);
        for (let i = 0; i < 3; i++) for (const s of [1, -1]) m.tube([[-0.008, 0.006, z - 0.02 + i * 0.014], [-0.008 + s * 0.015, 0.0054, z - 0.012 + i * 0.014]], [0.001, 0.0005], 3, D);
        // Eichel
        m.grid(12, 8, true, (u, v) => { const a = u * TAU, b = (v - 0.5) * PI, r = cos(b) * 0.0092; return [0.021 + cos(a) * r, 0.0092 + sin(a) * r, z - 0.012 + 0.015 * sin(b)]; }, () => rgb(cord, 1.4));
        m.grid(12, 5, true, (u, v) => { const a = u * TAU, r = 0.0108 * sin(0.25 + v * 1.4); return [0.021 + cos(a) * r, 0.0092 + sin(a) * r, z - 0.028 + v * 0.013]; }, (u, v) => mul(C, (Math.round(u * 12) + Math.round(v * 5)) % 2 ? 0.7 : 1.1));
        break;
      }
      case 'sun':
      case 'dawn': {
        const half = kind === 'dawn';
        plate(m, polar(30, () => (half ? 0.034 : 0.0225)), 0.0044, half ? mul(C, 0.78) : C, 0, 0, z, half ? 0 : 0.6);
        if (half) m.tube(Array.from({ length: 31 }, (_, i) => { const a = (i / 30) * TAU; return [cos(a) * 0.0325, 0.0045, z + sin(a) * 0.0325] as V3; }), 0.0022, 5, mul(C, 1.15));
        const n = half ? 7 : 12;
        for (let i = 0; i < n; i++) {
          const a = half ? PI + (i + 0.5) * (PI / n) : (i / n) * TAU, r0 = half ? 0.0135 : 0.0235, r1 = half ? 0.0265 : i % 2 ? 0.033 : 0.041, y = half ? 0.0055 : 0.003, zz = half ? z + 0.007 : z;
          m.tube([[cos(a) * r0, y, zz + sin(a) * r0], [cos(a) * r1, y, zz + sin(a) * r1]], [half ? 0.0026 : 0.0046, 0.0008], 5, half ? K : mul(C, 1.1));
        }
        if (half) {
          m.grid(14, 5, true, (u, v) => { const a = u * TAU, b = v * 1.57, r = cos(b) * 0.0125; return [cos(a) * r, 0.0044 + sin(b) * 0.005, z + 0.007 + min(0.0005, sin(a) * r)]; }, () => K, true);
          for (let i = 0; i < 3; i++) m.tube(Array.from({ length: 9 }, (_, j) => { const q = (j / 8 - 0.5) * 2, w = 0.027 - i * 0.004; return [q * w, 0.0052, z + 0.0105 + i * 0.0058 + 0.0012 * sin(q * 7 + i)] as V3; }), 0.0012, 4, mul(C, 1.2));
        } else {
          m.tube(Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * TAU; return [cos(a) * 0.0205, 0.0052, z + sin(a) * 0.0205] as V3; }), 0.0018, 4, K);
          for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; m.tube([[cos(a) * 0.004, 0.0074, z + sin(a) * 0.004], [cos(a) * 0.0145, 0.0062, z + sin(a) * 0.0145]], [0.0018, 0.0006], 4, K); }
        }
        break;
      }
      case 'ward': {
        const sh: Outline = [];
        for (let i = 0; i <= 8; i++) { const v = i / 8, w = v < 0.35 ? 1 : max(0, 1 - ((v - 0.35) / 0.65) ** 2); sh.push([-0.029 * w, -0.03 + v * 0.068]); }
        for (let i = 7; i >= 0; i--) { const v = i / 8, w = v < 0.35 ? 1 : max(0, 1 - ((v - 0.35) / 0.65) ** 2); sh.push([0.029 * w, -0.03 + v * 0.068]); }
        sh.push([0.015, -0.0325], [0, -0.034], [-0.015, -0.0325]);
        plate(m, sh, 0.005, C, 0, 0, z, 0.25);
        plate(m, sh, 0.0014, mul(C, 0.6), 0, 0.0052, z, 0, 0.72);
        m.tube(Array.from({ length: 19 }, (_, i) => { const a = (i / 18) * TAU; return [cos(a) * 0.0098, 0.0082, z - 0.004 + sin(a) * 0.0098] as V3; }), 0.0018, 4, mul(C, 1.25));
        break;
      }
    }
    return m.build();
  });
}

/** Verstreutes Garn, Haar oder Fell: Büschel aus gebogenen Strähnen, mit Band gebunden */
export function furTuftGeo(color: string, dark: string, band: string): THREE.BufferGeometry {
  return cached(`tuft:${color}|${dark}|${band}`, () => {
    const m = new Mesh(), rnd = mulberry32(17), C = rgb(color), D = rgb(dark);
    for (let i = 0; i < 95; i++) {
      const a = (rnd() - 0.5) * 1.5, l = 0.1 + rnd() * 0.075, y = rnd() * 0.03, x0 = (rnd() - 0.5) * 0.02, c = mixc(D, C, rnd());
      m.tube([[x0 * 0.6, 0.012 + y * 0.5, -0.02], [x0 + sin(a) * l * 0.45, 0.018 + y, -0.02 + cos(a) * l * 0.45], [x0 + sin(a) * l * 0.95, 0.006 + y * 0.35, -0.02 + cos(a) * l]], [0.0028, 0.0036, 0.0004], 3, (t) => mixc(mul(c, 0.75), mul(C, 1.1), t));
      if (i % 3 === 0) m.tube([[x0 * 0.6, 0.012 + y * 0.5, -0.022], [x0 * 1.6, 0.012 + y * 0.6, -0.055 - rnd() * 0.02]], [0.0028, 0.0008], 3, mul(c, 0.8));
    }
    m.tube([0, 1, 2, 3, 4].map((i) => [0, 0.0185, -0.028 + i * 0.0035] as V3), [0.0155, 0.019, 0.0165, 0.019, 0.0155], 10, rgb(band));
    return m.build();
  });
}
