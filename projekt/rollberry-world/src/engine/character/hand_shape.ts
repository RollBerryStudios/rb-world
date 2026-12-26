/**
 * Handform (Version 3.2): die Hand ist EINE durchgehende Oberfläche – Mittelhandknochen, Ballen, Fingerglieder und
 * Daumen als weich verschmolzene Rundkegel. Handteller, Finger und Daumen werden als eigene Netze auf diese Fläche
 * gelegt und übernehmen ihre Normalen von ihr; an den Übergängen gibt es deshalb weder Kanten noch Nähte.
 * Alles in Handmaßen (hl = 1): Ursprung Handgelenk, x in die Handfläche, y nach oben, z zur Daumenseite. Die Form
 * hängt nur von den Verhältnissen der Hand ab und wird je Verhältnis einmal berechnet.
 */

export interface HandRatios {
  /** Breite, halbe Dicke, Fingerradius, Knöchellinie, Mittelgelenke (alles Anteil der Handlänge) */
  hw: number;
  th: number;
  fr: number;
  mcp: number;
  pip: number;
  z0: number;
  /** Handgelenkring des Unterarms: Radius (x) und Streckung (z) */
  rw: number;
  rz: number;
  thumb: readonly [number, number, number];
  claws: boolean;
}

/** Vorlage einer Hand: je Punkt Lage, Normale, Färbung und Knochengewichte */
export interface HandMesh {
  pos: number[];
  nor: number[];
  /** je Punkt: Handfläche 0…1, Röte 0…1, Helligkeit, Nagel (0 Haut, 1 Bett, 2 Halbmond, 3 freier Rand) */
  tint: number[];
  /** je Punkt drei Fingerknochen (Finger × 3 + Glied, 12/13 Daumen) und ihre Gewichte; der Rest gehört der Hand */
  bone: number[];
  w: number[];
  idx: number[];
  /** ab diesem Punkt: Nägel */
  nailFrom: number;
}

type V = [number, number, number];
const { abs, cos, exp, hypot, max, min, PI, sin, sqrt } = Math;
const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a: number, b: number, x: number): number => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const smin = (a: number, b: number, k: number): number => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };

/** Rundkegel zwischen a (Radius ra) und b (Radius rb) */
interface Cone { a: V; ra: number; rb: number; bx: number; by: number; bz: number; l2: number; rr: number; a2: number; il2: number }
function cone(a: V, b: V, ra: number, rb: number): Cone {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], l2 = bx * bx + by * by + bz * bz, rr = ra - rb;
  return { a, ra, rb, bx, by, bz, l2, rr, a2: l2 - rr * rr, il2: 1 / l2 };
}
function coneD(c: Cone, x: number, y: number, z: number): number {
  const px = x - c.a[0], py = y - c.a[1], pz = z - c.a[2];
  const yy = px * c.bx + py * c.by + pz * c.bz, zz = yy - c.l2;
  const qx = px * c.l2 - c.bx * yy, qy = py * c.l2 - c.by * yy, qz = pz * c.l2 - c.bz * yy;
  const x2 = qx * qx + qy * qy + qz * qz, y2 = yy * yy * c.l2, z2 = zz * zz * c.l2;
  const k = Math.sign(c.rr) * c.rr * c.rr * x2;
  if (Math.sign(zz) * c.a2 * z2 > k) return sqrt(x2 + z2) * c.il2 - c.rb;
  if (Math.sign(yy) * c.a2 * y2 < k) return sqrt(x2 + y2) * c.il2 - c.ra;
  return (sqrt(x2 * c.a2 * c.il2) + yy * c.rr) * c.il2 - c.ra;
}

/** Finger: Lage quer (Anteil der Handbreite), Radius, Länge ab Grundgelenk, Spreizung, Versatz des Knöchels */
export interface FingerSpec { z: number; r: number; len: number; fan: number; up: number }
export const FINGER_SHAPE: readonly FingerSpec[] = [
  { z: 0.35, r: 0.98, len: 0.44, fan: 0.06, up: 0.0 },
  { z: 0.12, r: 1.02, len: 0.485, fan: 0.015, up: -0.012 },
  { z: -0.12, r: 0.97, len: 0.45, fan: -0.03, up: 0.0 },
  { z: -0.345, r: 0.85, len: 0.365, fan: -0.075, up: 0.022 },
];

/** Endgelenk: Anteil des Fingers unterhalb des Mittelgelenks */
export const DIP_AT = 0.53;
/** Daumen: Richtung und Länge ab Sattelgelenk (Handlängen), Endgelenk als Anteil */
export const THUMB_LEN = 0.46;
export const THUMB_JOINT = 0.66;
export const THUMB_DIR: readonly [number, number, number] = ((): [number, number, number] => { const l = hypot(0.14, 0.93, 0.3); return [0.14 / l, -0.93 / l, 0.3 / l]; })();
/** Rückseite des Daumens (Nagelseite); er beugt sich zur Gegenseite */
export const THUMB_BACK: readonly [number, number, number] = ((): [number, number, number] => {
  const dot = -0.72 * THUMB_DIR[0] + 0.69 * THUMB_DIR[2], v = [-0.72 - THUMB_DIR[0] * dot, -THUMB_DIR[1] * dot, 0.69 - THUMB_DIR[2] * dot], l = hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
})();

type Sdf = (x: number, y: number, z: number) => number;

interface Digit {
  /** Achse bei Strecke s (0 = Grundgelenk … L = Spitze) */
  at: (s: number) => V;
  dir: (s: number) => V;
  L: number;
  r: number;
  /** Rückenrichtung (vom Handteller weg) */
  back: V;
  sdf: Sdf;
  joints: number[];
}

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (a: V): V => { const l = hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mad = (a: V, b: V, s: number): V => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];

/** Glied aus Knoten [Strecke, Radius] mit Kuppe, Beugefalten und Polstern auf der Innenseite */
function digit(at: (s: number) => V, L: number, r: number, back: V, joints: number[], nodes: [number, number][]): Digit {
  const dir = (s: number): V => norm(sub(at(s + L * 0.01), at(s - L * 0.01)));
  const inner = (s: number, o: number): V => mad(at(s), back, -o * r);
  const cones: Cone[] = [];
  for (let i = 0; i + 1 < nodes.length; i++) cones.push(cone(at(nodes[i][0]), at(nodes[i + 1][0]), nodes[i][1] * r, nodes[i + 1][1] * r));
  // Polster: je Glied eines, an der Kuppe voller
  const lim = [0.1 * L, ...joints, L];
  const pads: Cone[] = [];
  for (let i = 1; i + 1 < lim.length; i++) {
    const a = lim[i], b = lim[i + 1], last = i + 2 === lim.length;
    pads.push(last ? cone(inner(a + (b - a) * 0.36, 0.14), inner(b - r * 0.92, 0.12), 0.78 * r, 0.75 * r) : cone(inner(a + (b - a) * 0.32, 0.2), inner(a + (b - a) * 0.68, 0.18), 0.8 * r, 0.77 * r));
  }
  const bumps = joints.map((s) => { const c = mad(at(s), back, 0.16 * r); return cone(mad(c, dir(s), -0.16 * r), mad(c, dir(s), 0.16 * r), 0.86 * r, 0.84 * r); });
  const J = joints.map((s) => ({ c: at(s), d: dir(s) }));
  const sdf: Sdf = (x, y, z) => {
    let d = 1;
    for (const c of cones) d = smin(d, coneD(c, x, y, z), 0.22 * r);
    for (const c of pads) d = smin(d, coneD(c, x, y, z), 0.3 * r);
    for (const c of bumps) d = smin(d, coneD(c, x, y, z), 0.3 * r);
    if (d < r) for (const j of J) {
      const px = x - j.c[0], py = y - j.c[1], pz = z - j.c[2];
      const along = (px * j.d[0] + py * j.d[1] + pz * j.d[2]) / (0.17 * r), bk = (px * back[0] + py * back[1] + pz * back[2]) / r;
      if (along * along < 6) d += 0.1 * r * exp(-along * along) * smooth(0.1, -0.7, bk);
    }
    return d;
  };
  return { at, dir, L, r, back, sdf, joints };
}

export interface HandShape { full: Sdf; palm: Sdf; fingers: Digit[]; thumb: Digit }

export function handShape(h: HandRatios): HandShape {
  const { hw, th, fr, mcp, pip } = h;
  const fingers = FINGER_SHAPE.map((f): Digit => {
    const r = fr * f.r, prox = pip - mcp, dist = f.len - prox, y0 = -mcp + f.up, L = f.len + f.up;
    // Mittelgelenk auf der gemeinsamen Beugeachse
    const sP = y0 + pip, sD = sP + dist * DIP_AT;
    const at = (s: number): V => {
      const below = max(0, s - sD);
      return [-0.05 * r + 0.12 * below, y0 - s, f.z * hw + f.fan * max(0, s)];
    };
    return digit(at, L, r, [-1, 0, 0], [sP, sD], [[-0.06, 1.1], [0, 1.16], [sP * 0.28, 1.05], [sP * 0.55, 0.95], [sP, 0.97], [(sP + sD) / 2, 0.89], [sD, 0.87], [L - r * 0.8, 0.76]]);
  });
  // Daumen: Mittelhand, Grund- und Endglied
  const T0 = h.thumb, td: V = [...THUMB_DIR], tl = THUMB_LEN, rt = fr * 1.16;
  const tAt = (s: number): V => {
    const p = mad([T0[0], T0[1], T0[2]], td, s), a = max(0, s - 0.62 * tl);
    // Endglied leicht überstreckt nach außen, wie ein entspannter Daumen
    return [p[0] + 0.1 * a, p[1], p[2] - 0.06 * a];
  };
  const thumb = digit(tAt, tl, rt, [...THUMB_BACK], [0.36 * tl, THUMB_JOINT * tl], [[0, 1.08], [0.2 * tl, 1.02], [0.36 * tl, 1.04], [0.52 * tl, 0.92], [0.66 * tl, 0.98], [tl - rt * 0.84, 0.8]]);

  // Handteller: Mittelhandknochen, Ballen, Schwimmhaut zum Daumen, Strecksehnen, Knöchel
  const prims: [Cone, number][] = [];
  FINGER_SHAPE.forEach((f, i) => {
    const kn: V = [-0.08 * th, -mcp + f.up + 0.012, f.z * hw * 0.99];
    prims.push([cone([0, -0.05, f.z * hw * 0.52], kn, th * 0.94, th * [0.8, 0.85, 0.79, 0.7][i]), th * 0.9]);
  });
  prims.push([cone([0.42 * th, -0.1, 0.2 * hw], [0.5 * th, -0.33, 0.33 * hw], 0.86 * th, 0.72 * th), th * 1.1]);
  prims.push([cone([0.3 * th, -0.13, -0.27 * hw], [0.3 * th, -0.35, -0.345 * hw], 0.78 * th, 0.66 * th), th * 1.0]);
  prims.push([cone([0.12 * th, -0.2, 0.38 * hw], [0.05 * th, -0.37, 0.42 * hw], 0.5 * th, 0.42 * th), th * 1.2]);
  FINGER_SHAPE.forEach((f) => {
    const y = -mcp + f.up;
    prims.push([cone([-0.62 * th, -0.2, f.z * hw * 0.66], [-0.66 * th, y + 0.03, f.z * hw * 0.97], 0.3 * th, 0.32 * th), th * 0.5]);
    prims.push([cone([-0.42 * th, y + 0.008, f.z * hw], [-0.42 * th, y - 0.012, f.z * hw], 0.62 * th, 0.6 * th), th * 0.45]);
  });
  const palm: Sdf = (x, y, z) => {
    let d = 1;
    for (const [c, k] of prims) d = smin(d, coneD(c, x, y, z), k);
    // hohle Hand zwischen den Ballen
    const hy = (y + 0.29) / 0.1, hz = (z + 0.02 * hw) / (0.17 * hw);
    if (x > 0) d += 0.2 * th * exp(-hy * hy - hz * hz) * smooth(0, 0.6 * th, x);
    return d;
  };
  const full: Sdf = (x, y, z) => {
    const p = smin(palm(x, y, z), thumb.sdf(x, y, z), fr * 1.1);
    let d = p;
    if (y < -mcp * 0.72) for (const f of fingers) d = min(d, smin(p, f.sdf(x, y, z), fr * 1.15));
    return d;
  };
  return { full, palm, fingers, thumb };
}

/** Rückwärts aus dem Inneren zur Oberfläche */
function cast(f: Sdf, o: V, d: V, far: number): number {
  let t = 0;
  for (let i = 0; i < 40; i++) {
    const v = -f(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t);
    if (v < 1e-4) break;
    t += v;
    if (t > far) return far;
  }
  return t;
}
function gradient(f: Sdf, p: V, e: number): V {
  const [x, y, z] = p;
  // Tetraeder-Stützstellen: vier statt sechs Auswertungen
  const a = f(x + e, y - e, z - e), b = f(x - e, y - e, z + e), c = f(x - e, y + e, z - e), d = f(x + e, y + e, z + e);
  return norm([a - b - c + d, -a - b + c + d, -a + b - c + d]);
}

const cache = new Map<string, HandMesh>();

/** Hand als Netz; `fine` = Nahstufe mit Nägeln, sonst Mittelstufe. Handgelenkring = Ring des Unterarms (cols Punkte) */
export function handMesh(h: HandRatios, fine: boolean, cols: number): HandMesh {
  const key = `${[h.hw, h.th, h.fr, h.mcp, h.pip, h.z0, h.rw, h.rz, ...h.thumb].map((v) => v.toFixed(4)).join('|')}|${fine}|${cols}|${h.claws}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const S = handShape(h), { hw, th, fr, mcp, pip } = h;
  const m: HandMesh = { pos: [], nor: [], tint: [], bone: [], w: [], idx: [], nailFrom: 0 };
  const e = fr * 0.12;

  type Skin = [number, number, number, number, number, number];
  const RIGID: Skin = [0, 0, 0, 0, 0, 0];
  const thumbFollow = (s: number): number => 0.12 + 0.88 * smooth(-0.03 * S.thumb.L, 0.36 * S.thumb.L, s);
  /** Handteller: unten folgt er anteilig den beiden nächsten Grundgliedern, seitlich dem Daumen */
  const palmSkin = (p: V, onThumb: number): Skin => {
    if (onThumb > 0) return [12, 0, 0, onThumb, 0, 0];
    // der Knöchel selbst gehört der Hand: auf dem Handrücken setzt die Beugung tiefer an als in der Handfläche
    const low = 0.055 * smooth(0.3 * th, -0.7 * th, p[0]), g = smooth(-mcp + 0.045 - low, -mcp - 0.035 - low, p[1]), z = p[2] / hw;
    let i = 0;
    while (i < FINGER_SHAPE.length - 2 && z < FINGER_SHAPE[i + 1].z) i++;
    const k = smooth(0.3, 0.7, (z - FINGER_SHAPE[i + 1].z) / (FINGER_SHAPE[i].z - FINGER_SHAPE[i + 1].z));
    return [i * 3, i * 3 + 3, 0, g * k, g * (1 - k), 0];
  };
  /** Finger f (4 = Daumen) an der Stelle s ab dem Grundgelenk */
  const digitSkin = (f: number, dg: Digit, s: number, bk = 0): Skin => {
    if (f === 4) {
      const g = thumbFollow(s), t = smooth(dg.joints[1] - 0.034, dg.joints[1] + 0.034, s);
      return [12, 13, 0, g * (1 - t), g * t, 0];
    }
    const [a, b] = dg.joints, o = smooth(-0.4, 0.8, bk), g = smooth(-0.045 + 0.055 * o, 0.035 + 0.055 * o, s);
    const mid = smooth(a - 0.036 + 0.02 * o, a + 0.026 + 0.012 * o, s), end = smooth(b - 0.03 + 0.016 * o, b + 0.022 + 0.01 * o, s);
    return [f * 3, f * 3 + 1, f * 3 + 2, g * (1 - mid), g * mid * (1 - end), g * mid * end];
  };
  const put = (p: V, n: V, tint: [number, number, number, number], k: Skin): number => {
    m.pos.push(...p); m.nor.push(...n); m.tint.push(...tint); m.bone.push(k[0], k[1], k[2]); m.w.push(k[3], k[4], k[5]);
    return m.pos.length / 3 - 1;
  };
  /** Färbung aus Lage und Normale */
  const tintAt = (p: V, n: V, dg: Digit | null, s: number, back: number): [number, number, number, number] => {
    const pal = smooth(-0.35, 0.45, dg ? -back : n[0]);
    let red = 0, dark = 1;
    // Verschattung: wie viel Luft ist vor der Haut?
    if (fine) for (const [q, k] of [[0.6 * fr, 0.2], [1.5 * fr, 0.14]]) dark -= k * (1 - clamp01(S.full(p[0] + n[0] * q, p[1] + n[1] * q, p[2] + n[2] * q) / q));
    if (dg) {
      for (const j of dg.joints) {
        const u = (s - j) / dg.r, dorsal = smooth(0.1, 0.8, back);
        red = max(red, 0.75 * exp(-((u / 0.75) ** 2)) * dorsal);
        dark -= exp(-((u / 0.2) ** 2)) * (0.13 * (1 - dorsal) + 0.07 * dorsal);
      }
      red = max(red, 0.65 * smooth(dg.L - 1.7 * dg.r, dg.L - 0.5 * dg.r, s));
    } else {
      for (const f of FINGER_SHAPE) red = max(red, 0.8 * exp(-(((p[1] + mcp - f.up) / (0.55 * th)) ** 2) - (((p[2] - f.z * hw) / (0.5 * fr)) ** 2)) * smooth(0.1, -0.6, n[0]));
      if (fine && n[0] > 0.3) {
        // Handlinien: Lebenslinie um den Daumenballen, Kopf- und Herzlinie
        const zz = p[2] / hw, life = abs(hypot((zz - 0.44) / 0.4, (p[1] + 0.17) / 0.21) - 1), head = abs(p[1] + 0.315 - 0.1 * zz) / 0.21, heart = abs(p[1] + 0.4 + 0.07 * smooth(-0.4, 0.3, zz)) / 0.21;
        dark -= 0.1 * exp(-((life / 0.07) ** 2)) * smooth(-0.44, -0.3, p[1]) + 0.07 * (exp(-((head / 0.05) ** 2)) + exp(-((heart / 0.05) ** 2))) * smooth(0.36, 0.2, zz);
        red = max(red, 0.35 * exp(-(((zz - 0.3) / 0.16) ** 2) - (((p[1] + 0.22) / 0.12) ** 2)), 0.3 * exp(-(((zz + 0.32) / 0.1) ** 2) - (((p[1] + 0.27) / 0.12) ** 2)));
      }
    }
    return [pal, red, max(0.55, dark), 0];
  };
  /** Punkt auf die verschmolzene Fläche ziehen (höchstens `lim` weit – Punkte tief im Nachbarteil bleiben verdeckt) */
  const settle = (p: V, lim: number): V => {
    let q = p, moved = 0;
    for (let i = 0; i < 4; i++) {
      const d = S.full(q[0], q[1], q[2]);
      if (abs(d) < 2e-4) break;
      const st = max(-(lim - moved), min(lim - moved, -d));
      q = mad(q, gradient(S.full, q, e), st);
      moved += abs(st);
      if (moved >= lim) break;
    }
    return q;
  };
  /** Reihen verbinden; verschieden geteilte Reihen werden der Länge nach verzahnt */
  const stitch = (rows: number[][], wrap: boolean): void => {
    for (let i = 0; i + 1 < rows.length; i++) {
      const A = rows[i], B = rows[i + 1], na = A.length === 1 ? 0 : wrap ? A.length : A.length - 1, nb = B.length === 1 ? 0 : wrap ? B.length : B.length - 1;
      let ia = 0, ib = 0;
      while (ia < na || ib < nb) {
        const a = A[ia % A.length], b = B[ib % B.length];
        if (ib >= nb || (ia < na && (ia + 0.5) / na <= (ib + 0.5) / nb)) { ia++; m.idx.push(a, A[ia % A.length], b); }
        else { ib++; m.idx.push(a, B[ib % B.length], b); }
      }
    }
  };

  // ── Handteller
  {
    const ring = (j: number, y: number, n: number): V => { const a = (j / n) * 2 * PI; return [-cos(a) * h.rw, y, sin(a) * h.rz - h.z0]; };
    const ys = fine ? [0, 0.07, 0.155, 0.235, 0.31, 0.37, 0.41, 0.45, mcp] : [0, 0.07, 0.2, 0.36, mcp - 0.01];
    const tilt = fine ? [30, 60, 90] : [42, 90];
    // ab der zweiten Reihe weniger Spalten (der Handgelenkring muss auf den Unterarm passen)
    const inner = fine ? 20 : cols;
    const rows: number[][] = [];
    for (const y0 of ys) {
      const row: number[] = [], t = smooth(0, 0.16, y0);
      const nCol = y0 === 0 ? cols : inner;
      for (let j = 0; j < nCol; j++) {
        const a = (j / nCol) * 2 * PI;
        const R = ring(j, -y0, nCol);
        let p = R, n: V = norm([-cos(a), 0, sin(a) * (h.rw / h.rz)]);
        if (y0 > 0) {
          const far = th * 4;
          // breite, flache Hand: Strahlen zur Seite fächern, damit die Kanten genug Punkte bekommen
          const d = norm([-cos(a) * 0.75, 0, sin(a) * 1.1]), k = cast(S.palm, [0, -y0, 0], d, far);
          const q = settle([d[0] * k, -y0, d[2] * k], fr * 0.5);
          p = [R[0] + (q[0] - R[0]) * t, q[1], R[2] + (q[2] - R[2]) * t];
          const g = gradient(S.full, q, e);
          n = norm([n[0] * (1 - t) + g[0] * t, g[1] * t, n[2] * (1 - t) + g[2] * t]);
        }
        const sT = -(p[1] - h.thumb[1]) / 0.93, near = 1 - smooth(-0.25 * S.thumb.r, 1.5 * S.thumb.r, S.thumb.sdf(p[0], p[1], p[2]));
        const w = palmSkin(p, near > 0.01 && y0 > 0.04 ? near * thumbFollow(max(0, sT)) : 0);
        row.push(put(p, n, tintAt(p, n, null, 0, 0), y0 === 0 ? RIGID : w));
      }
      rows.push(row);
    }
    for (const deg of tilt) {
      const ph = (deg * PI) / 180, row: number[] = [];
      for (let j = 0; j < (deg === 90 ? 1 : inner); j++) {
        // Abschluss zwischen den Fingern: Strahlen neigen sich nach unten; Mitte entlang der Knöchelreihe verteilt
        const a = (j / inner) * 2 * PI, c: V = [0, -mcp + 0.02, sin(a) * hw * 0.34 * cos(ph)], d = norm([-cos(a) * cos(ph), -sin(ph), sin(a) * cos(ph) * 0.5]);
        // unterhalb der Knöchel übernehmen die Fingernetze die Oberfläche; der Abschluss liegt knapp darunter
        const k = cast(S.palm, c, d, th * 3), q = settle(mad(c, d, k), fr * 0.75), n = gradient(S.full, q, e), p = mad(q, n, -fr * (deg < 45 ? 0.12 : 0.55));
        row.push(put(p, n, tintAt(p, n, null, 0, 0), palmSkin(p, 0)));
      }
      rows.push(row);
    }
    stitch(rows, true);
  }

  // ── Finger und Daumen
  const nc = fine ? 10 : 6;
  const limb = (dg: Digit, f: number): void => {
    const isThumb = f === 4;
    const [j0, j1] = dg.joints, r = dg.r, end = dg.L - r * 0.8;
    const ss = fine
      ? isThumb
        ? [0.02, 0.15 * dg.L, j0, (j0 + j1) / 2, j1 - 0.35 * r, j1, j1 + 0.35 * r, (j1 + end) / 2, end]
        : [-0.03, 0.03, 0.075, j0 - 0.42 * r, j0, j0 + 0.42 * r, (j0 + j1) / 2, j1 - 0.36 * r, j1, j1 + 0.36 * r, end]
      : isThumb ? [0.02, 0.15 * dg.L, j0, j1, end] : [-0.03, j0, j1, end];
    const rows: number[][] = [];
    const side = (s: number): V => cross(dg.dir(s), dg.back);
    const add = (s: number, ph: number, single = false): void => {
      const c = dg.at(s), t = dg.dir(s), v = side(s), row: number[] = [];
      for (let j = 0; j < (single ? 1 : nc); j++) {
        const a = (j / nc) * 2 * PI, ca = cos(a), sa = sin(a);
        let d: V = [dg.back[0] * ca + v[0] * sa, dg.back[1] * ca + v[1] * sa, dg.back[2] * ca + v[2] * sa];
        d = norm([d[0] * cos(ph) + t[0] * sin(ph), d[1] * cos(ph) + t[1] * sin(ph), d[2] * cos(ph) + t[2] * sin(ph)]);
        // Ansatzring im Fleisch versenken: sein offener Rand bleibt in jeder Beugung verdeckt
        const root = rows.length === 0, k = cast(dg.sdf, c, d, 2 * r) * (root ? 0.55 : 1), p = root ? mad(c, d, k) : settle(mad(c, d, k), (!isThumb && s > -0.01 && s < 0.08 ? 0.75 : 0.35) * r), n = gradient(S.full, p, e);
        const sp = s + k * sin(ph), bk = n[0] * dg.back[0] + n[1] * dg.back[1] + n[2] * dg.back[2];
        row.push(put(p, n, tintAt(p, n, dg, sp, bk), digitSkin(f, dg, s, bk)));
      }
      rows.push(row);
    };
    for (const s of ss) add(s, 0);
    for (const deg of fine ? [28, 52, 72] : [48]) add(end, (deg * PI) / 180);
    add(end, PI / 2, true);
    stitch(rows, true);
  };
  S.fingers.forEach(limb);
  limb(S.thumb, 4);

  // ── Nägel: gewölbte Plättchen, an den Seiten und an der Wurzel in die Haut versenkt, vorn knapp frei
  m.nailFrom = m.pos.length / 3;
  if (fine && !h.claws) for (const [f, dg] of [...S.fingers, S.thumb].entries()) {
    const r = dg.r, isThumb = f === 4, t = dg.dir(dg.L), v = cross(t, dg.back), rows: number[][] = [];
    const c = dg.at(dg.L - 0.8 * r), len = (isThumb ? 1.5 : 1.38) * r, wid = (isThumb ? 0.82 : 0.76) * r;
    const NR = 4, NC = 6;
    for (let i = 0; i <= NR + 1; i++) {
      const row: number[] = [], u = min(1, i / NR);
      for (let j = 0; j <= NC; j++) {
        const q = (j / NC) * 2 - 1;
        // Umriss: Wurzel und freier Rand gerundet
        const uu = u + 0.13 * q * q * (1 - 2 * u), w = wid * (1 - 0.1 * (1 - smooth(0, 0.3, u)));
        const base = mad(mad(c, t, -0.86 * r + uu * len), v, q * w);
        const k = cast(S.full, mad(base, dg.back, -0.1 * r), dg.back, 2 * r) - 0.1 * r;
        const foot = mad(base, dg.back, k), g = gradient(S.full, foot, e);
        // Rand unter die Haut, Mitte knapp darüber; vorn hebt sich die Platte von der Kuppe ab
        const rim = smooth(0, 0.33, 1 - abs(q)) * smooth(0, 0.2, u);
        let up = -0.2 * r + (isThumb ? 0.27 : 0.24) * r * rim;
        if (u > 0.6) up += (u - 0.6) * (u - 0.6) * 0.55 * r * (1 - 0.5 * q * q);
        let p = mad(foot, dg.back, up);
        if (i === NR + 1) p = mad(mad(p, dg.back, -0.1 * r), t, -0.05 * r);
        const n = norm([g[0] * 0.5 + dg.back[0] * 0.6 + v[0] * q * 0.25, g[1] * 0.5 + dg.back[1] * 0.6 + v[1] * q * 0.25, g[2] * 0.5 + dg.back[2] * 0.6 + v[2] * q * 0.25]);
        const kind = u > 0.9 ? 3 : u < 0.24 && abs(q) < 0.62 ? 2 : 1;
        row.push(put(p, i === NR + 1 ? norm(mad(t, dg.back, 0.2)) : n, [0, 0, 0.8 + 0.2 * rim, kind], [isThumb ? 13 : f * 3 + 2, 0, 0, 1, 0, 0]));
      }
      rows.push(row);
    }
    stitch(rows, false);
  }
  orient(m);
  cache.set(key, m);
  return m;
}

/** Dreiecke so drehen, dass sie zur Normalen passen */
function orient(m: HandMesh): void {
  const { pos: P, nor: N, idx: I } = m;
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
    const n = cross([P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]]);
    if (n[0] * (N[a] + N[b] + N[c]) + n[1] * (N[a + 1] + N[b + 1] + N[c + 1]) + n[2] * (N[a + 2] + N[b + 2] + N[c + 2]) < 0) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; }
  }
}
