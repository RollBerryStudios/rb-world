import type { HandLayout } from './proportions';
import { DIP_AT, THUMB_BACK, THUMB_DIR, THUMB_JOINT, THUMB_LEN } from './hand_shape';

/**
 * Griffberechnung (Version 3.3): schließt eine Hand Glied für Glied um einen runden Stiel, bis die Haut ihn berührt,
 * und legt den Daumen über die Finger. Gerechnet wird im Handraum (wie hand_shape.ts): Ursprung Handgelenk, x in die
 * Handfläche, y nach oben, z zur Daumenseite, alles in Handlängen – das entspricht der rechten Hand, die linke ist
 * gespiegelt. Ergebnis sind Gelenkwinkel (HAND_PARAMS), keine Quaternionen; hands_pose.ts mischt und überträgt sie.
 */

/**
 * Winkel einer Hand: je Finger (Zeige- … Kleinfinger) Grund-, Mittel-, Endgelenk und seitliche Neigung (+ = zur
 * Daumenseite), danach der Daumen: Drehvektor des Sattelgelenks (3) und Beugung des Endglieds.
 */
export const HAND_PARAMS = 20;
export const THUMB_AT = 16;

type V = [number, number, number];
const { abs, acos, cos, hypot, max, min, PI, sin, sqrt } = Math;
const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V): V => { const l = hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mad = (a: V, b: V, s: number): V => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];

/** Größte Beugung von Grund-, Mittel- und Endgelenk */
export const FINGER_MAX: readonly [number, number, number] = [1.6, 1.92, 1.25];

/** Griffmaße einer Hand in Handlängen */
export interface GripGeo {
  /** je Finger: Grundgelenk (y, z), Radius, Fächerung, Länge der drei Glieder (bis Mitte der Kuppe) */
  f: { y: number; z: number; r: number; fan: number; l: V }[];
  thumb: V;
  rt: number;
  /** Haut der Handfläche an der Griffstelle */
  palm: number;
  mcp: number;
}

const geoCache = new WeakMap<HandLayout, GripGeo>();
export function gripGeo(h: HandLayout): GripGeo {
  let g = geoCache.get(h);
  if (!g) {
    const u = 1 / h.hl, fr = h.fr * u * h.flesh, mcp = h.mcp * u, pip = h.pip * u;
    g = {
      f: h.digits.map((d) => {
        const r = fr * d.r, rest = d.len - (pip - mcp);
        return { y: -mcp + d.up, z: d.z * h.hw * u, r, fan: d.fan, l: [pip - mcp + d.up, rest * DIP_AT, max(0.02, rest * (1 - DIP_AT) - r * 0.8)] as V };
      }),
      thumb: [h.thumb[0] * u, h.thumb[1] * u, h.thumb[2] * u],
      rt: fr * 1.12,
      palm: h.th * u * 0.84 * h.flesh,
      mcp,
    };
    geoCache.set(h, g);
  }
  return g;
}

/** Punkt auf Finger f: Glied seg (0…2) an der Stelle t (0…1), Winkel aus p */
export function fingerPoint(g: GripGeo, p: ArrayLike<number>, f: number, seg: number, t: number): V {
  const d = g.f[f], o = f * 4, sp = p[o + 3];
  let a = 0, x = 0, y = 0, s = 0;
  for (let i = 0; i <= seg; i++) {
    a += p[o + i];
    const l = d.l[i] * (i === seg ? t : 1);
    x += sin(a) * l;
    y -= cos(a) * l;
    s += l;
  }
  const z = d.fan * s;
  return [x, d.y + y * cos(sp) + z * sin(sp), d.z - y * sin(sp) + z * cos(sp)];
}

// ───────────────────────────── Daumen ─────────────────────────────

const T1 = THUMB_LEN * THUMB_JOINT;
const PAD: V = [-THUMB_BACK[0], -THUMB_BACK[1], -THUMB_BACK[2]];

/** Quaternion [x,y,z,w] → Drehvektor */
function toRot(q: [number, number, number, number], out: { [i: number]: number }, o: number): void {
  const s = q[3] < 0 ? -1 : 1, l = hypot(q[0], q[1], q[2]), k = l < 1e-6 ? 2 : (2 * Math.atan2(l, abs(q[3]))) / l;
  for (let i = 0; i < 3; i++) out[o + i] = q[i] * s * k;
}
function rotate(q: [number, number, number, number], v: V): V {
  const u: V = [q[0], q[1], q[2]], t = cross(u, v).map((x) => 2 * x) as V, c = cross(u, t);
  return [v[0] + q[3] * t[0] + c[0], v[1] + q[3] * t[1] + c[1], v[2] + q[3] * t[2] + c[2]];
}
function mul(a: [number, number, number, number], b: [number, number, number, number]): [number, number, number, number] {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}
/** Lage der Daumenkuppe bei gestrecktem Sattelgelenk und Beugung `tip` */
function thumbVec(g: GripGeo, tip: number): V {
  const l2 = THUMB_LEN - T1 - g.rt * 0.8;
  return mad(mad([0, 0, 0], THUMB_DIR as V, T1 + l2 * cos(tip)), PAD, l2 * sin(tip));
}

/**
 * Daumen so stellen, dass seine Kuppe bei `target` liegt (Handraum); `face` = Richtung, in die die Daumenbeere zeigen
 * soll. Der Daumen dreht sich dafür höchstens um `twist` um seine Längsachse. Liefert den Rest-Abstand.
 */
export function thumbReach(g: GripGeo, target: V, face: V, out: { [i: number]: number }, twist = 1.1, tipMin = 0.12, tipMax = 1.15): number {
  const to: V = [target[0] - g.thumb[0], target[1] - g.thumb[1], target[2] - g.thumb[2]], D = hypot(to[0], to[1], to[2]);
  const l2 = THUMB_LEN - T1 - g.rt * 0.8;
  const tip = clamp(PI - acos(clamp((T1 * T1 + l2 * l2 - D * D) / (2 * T1 * l2), -1, 1)), tipMin, tipMax);
  const v = thumbVec(g, tip), a = norm(v), b = norm(to);
  // kleinste Drehung a → b
  const c = cross(a, b), w = 1 + dot(a, b), l = hypot(c[0], c[1], c[2], w) || 1;
  let q: [number, number, number, number] = [c[0] / l, c[1] / l, c[2] / l, w / l];
  // um die Zielrichtung drehen, bis die Beere zum Gegenüber zeigt
  const flat = (x: V): V => norm(mad(x, b, -dot(x, b)));
  const p0 = flat(rotate(q, PAD)), p1 = flat(face);
  let tw = Math.atan2(dot(cross(p0, p1), b), dot(p0, p1));
  tw = clamp(tw, -twist, twist) / 2;
  q = mul([b[0] * sin(tw), b[1] * sin(tw), b[2] * sin(tw), cos(tw)], q);
  toRot(q, out, THUMB_AT);
  out[THUMB_AT + 3] = tip;
  return abs(hypot(v[0], v[1], v[2]) - D);
}

// ───────────────────────────── Finger ─────────────────────────────

/** Griffstelle: Achse des Stiels im Handraum (Handlängen). Dünne Stiele liegen näher an der Fingerwurzel. */
export function gripCenter(g: GripGeo, R: number): V {
  return [g.palm + R, -0.375 - clamp(0.075 - R, 0, 0.045), 0.01];
}

/** Luft zwischen Glied (Kapsel p–q, Radius r) und Stiel bzw. Handfläche */
function clearance(g: GripGeo, px: number, py: number, qx: number, qy: number, r: number, c: V | null, R: number, palm: boolean): number {
  let d = 1;
  for (let i = 0; i <= 6; i++) {
    const t = i / 6, x = px + (qx - px) * t, y = py + (qy - py) * t;
    if (c) d = min(d, hypot(x - c[0], y - c[1]) - R - r);
    if (palm && y > -g.mcp - 0.01) d = min(d, x - g.palm - r);
  }
  return d;
}

/** Finger f um den Stiel schließen (R = 0: Faust) und Winkel in out eintragen */
function closeFinger(g: GripGeo, f: number, R: number, out: { [i: number]: number }): void {
  const d = g.f[f], c = R > 0 ? gripCenter(g, R) : null, o = f * 4;
  const rs = [d.r * 0.97, d.r * 0.88, d.r * 0.8], tuck = c ? 0.2 : 0.6;
  let a = 0, px = 0, py = d.y;
  for (let i = 0; i < 3; i++) {
    const lim = i === 0 && !c ? 1.5 : FINGER_MAX[i];
    const free = (b: number): number => {
      const qx = px + sin(a + b) * d.l[i], qy = py - cos(a + b) * d.l[i];
      let e = clearance(g, px, py, qx, qy, rs[i], c, R, i > 0);
      // das nächste, noch gestreckte Glied darf nicht in die Handfläche stoßen
      if (i === 1) e = min(e, clearance(g, qx, qy, qx + sin(a + b + tuck) * d.l[2], qy - cos(a + b + tuck) * d.l[2], rs[2], c, R, true));
      return e;
    };
    let b = i === 0 ? -0.15 : 0;
    // erste Berührung suchen, dann einschachteln
    while (b < lim && free(b + 0.06) > 0) b += 0.06;
    if (b < lim) {
      let lo = b, hi = b + 0.06;
      for (let k = 0; k < 7; k++) { const m = (lo + hi) / 2; if (free(m) > 0) lo = m; else hi = m; }
      b = lo;
    }
    b = min(b, lim);
    out[o + i] = b;
    a += b;
    px += sin(a) * d.l[i];
    py -= cos(a) * d.l[i];
  }
  // gebeugte Finger laufen auf den Daumenballen zu
  out[o + 3] = [0.05, 0.0, -0.05, -0.1][f];
}

const gripCache = new WeakMap<HandLayout, Map<number, Float32Array>>();

/** Griff um einen runden Stiel mit Radius `radius` (Meter; 0 = Faust). Ergebnis nicht verändern (Zwischenspeicher). */
export function solveGrip(h: HandLayout, radius: number): Float32Array {
  let m = gripCache.get(h);
  if (!m) gripCache.set(h, (m = new Map()));
  const key = Math.round(radius * 4000);
  let p = m.get(key);
  if (p) return p;
  p = new Float32Array(HAND_PARAMS);
  const g = gripGeo(h), R = key / 4000 / h.hl;
  for (let f = 0; f < 4; f++) closeFinger(g, f, R, p);
  thumbOver(g, p, R);
  m.set(key, p);
  return p;
}

/** Daumen über Zeige- und Mittelfinger legen; reicht er dort nicht hin, liegt er auf dem Stiel */
function thumbOver(g: GripGeo, p: Float32Array, R: number): void {
  const c: V = R > 0 ? gripCenter(g, R) : [g.palm + g.f[0].r * 1.4, g.f[0].y + 0.07, 0];
  let best: Float32Array | null = null, bestE = 1e9;
  for (const [f, seg, t] of [[0, 1, 0.75], [0, 1, 0.4], [0, 2, 0.2], [1, 1, 0.8]] as const) {
    const a = fingerPoint(g, p, f, seg, t), n = norm([a[0] - c[0], a[1] - c[1], 0]);
    const target = mad([a[0], a[1], a[2] - (f === 0 ? 0.03 : -0.02)], n, g.f[f].r * 0.86 + g.rt * 0.72);
    const q = new Float32Array(HAND_PARAMS), miss = thumbReach(g, target, [-n[0], -n[1], -0.2], q);
    // Umweg vermeiden: der Daumen soll nicht durch den Stiel laufen
    const mid = thumbPoint(g, q, 0, 1), dip = R > 0 ? max(0, R + g.rt * 0.8 - hypot(mid[0] - c[0], mid[1] - c[1])) : 0;
    const e = miss + dip * 1.2 + (f === 1 ? 0.01 : 0);
    if (e < bestE) { bestE = e; best = q; }
  }
  // dicker Stiel: Daumen von der anderen Seite anlegen
  if (R > 0.1) {
    const q = new Float32Array(HAND_PARAMS);
    for (let a = 1.5; a > 0.1; a -= 0.1) {
      const target: V = [c[0] + sin(a) * (R + g.rt * 0.95), c[1] + cos(a) * (R + g.rt * 0.95), g.thumb[2] * 0.75];
      const e = thumbReach(g, target, [c[0] - target[0], c[1] - target[1], 0], q) + 0.02;
      if (e < bestE - 0.002) { bestE = e; best = q.slice(); }
    }
  }
  p.set(best!.subarray(THUMB_AT), THUMB_AT);
}

/** Punkt auf dem Daumen: Glied seg (0, 1) an der Stelle t */
export function thumbPoint(g: GripGeo, p: ArrayLike<number>, seg: number, t: number): V {
  const o = THUMB_AT, rx = p[o], ry = p[o + 1], rz = p[o + 2], a = hypot(rx, ry, rz), k = a < 1e-6 ? 0.5 : sin(a / 2) / a;
  const q: [number, number, number, number] = [rx * k, ry * k, rz * k, cos(a / 2)], l2 = THUMB_LEN - T1 - g.rt * 0.8, tip = p[o + 3];
  const v = seg === 0 ? mad([0, 0, 0], THUMB_DIR as V, T1 * t) : mad(mad([0, 0, 0], THUMB_DIR as V, T1 + l2 * t * cos(tip)), PAD, l2 * t * sin(tip));
  const r = rotate(q, v);
  return [g.thumb[0] + r[0], g.thumb[1] + r[1], g.thumb[2] + r[2]];
}

/** Daumenkuppe an die Kuppe von Finger f legen (Pinzettengriff); gap = Abstand der Kuppenmitten */
export function thumbToFinger(g: GripGeo, p: Float32Array, f: number, gap: number): number {
  const a = fingerPoint(g, p, f, 2, 0.75), b = fingerPoint(g, p, f, 2, 0.2);
  const d = norm([a[0] - b[0], a[1] - b[1], a[2] - b[2]]), in2: V = norm(cross(d, [0, 0, -1]));
  const n = norm([in2[0], in2[1], 0.35]);
  return thumbReach(g, mad(a, n, gap), [-n[0], -n[1], -n[2]], p, 1.0, 0.05, 0.9);
}

// ───────────────────────────── Griffstärke eines Gegenstands ─────────────────────────────

/**
 * Halber Durchmesser eines Gegenstands an der Griffstelle: Schnitt der Dreiecke mit drei Ebenen quer zur Griffachse
 * (axis 1 = y, 2 = z) um `o`. Liefert 0, wenn dort nichts ist.
 */
export function measureGrip(pos: ArrayLike<number>, idx: Iterable<ArrayLike<number>>, o: { x: number; y: number; z: number }, axis: 1 | 2, starts?: number[], reach = 0.042): number {
  const O = [o.x, o.y, o.z], u = 0, v = axis === 1 ? 2 : 1, found: number[] = [];
  const box = [-0.018, 0.002, 0.02].map((h) => ({ h, a: 1, b: -1, c: 1, d: -1 }));
  let gi = 0;
  for (const I of idx) {
    for (let i = starts?.[gi] ?? 0; i + 2 < I.length; i += 3) {
      for (let e = 0; e < 3; e++) {
        const p = I[i + e] * 3, q = I[i + ((e + 1) % 3)] * 3, hp = pos[p + axis] - O[axis], hq = pos[q + axis] - O[axis];
        if (hp === hq) continue;
        for (const s of box) {
          if ((hp - s.h) * (hq - s.h) > 0) continue;
          const t = (s.h - hp) / (hq - hp), x = pos[p + u] + (pos[q + u] - pos[p + u]) * t - O[u], y = pos[p + v] + (pos[q + v] - pos[p + v]) * t - O[v];
          if (hypot(x, y) > reach) continue;
          s.a = min(s.a, x); s.b = max(s.b, x); s.c = min(s.c, y); s.d = max(s.d, y);
        }
      }
    }
    gi++;
  }
  for (const s of box) if (s.b > s.a && s.d > s.c) found.push(sqrt(((s.b - s.a) / 2) * ((s.d - s.c) / 2)));
  return found.length ? found.sort((a, b) => a - b)[found.length >> 1] : 0;
}
