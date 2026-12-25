import * as THREE from 'three';
import { G_MATTE, G_METAL, MeshBuilder, SURF, hash3, mix, scaleRGB, v3, type ColorFn, type RGB, type SkinW } from './meshBuilder';

/**
 * Schmiedeteile (Version 3.2): Klingen mit geschliffenen Flächen und Hohlkehle, geschlossene Axtblätter, geschmiedete
 * Hammerköpfe, Parierstangen, Knäufe und gedrehte Teile. Alle Teile folgen `mb.detail` (0 Fern, 1 Mittel, 2 Fein) und
 * liegen in der Metallgruppe, wenn nichts anderes angegeben ist.
 */

const PI = Math.PI, TAU = PI * 2;
const { sin, cos, max, min, abs } = Math;
const WHITE: RGB = [1, 1, 1];

export interface BladeSpec {
  /** Klingenmitte bei t (0 Heft … 1 Ort) und Breitenrichtung (Einheitsvektor, zeigt bei einschneidigen Klingen zur Schneide) */
  path: (t: number, p: THREE.Vector3, d: THREE.Vector3) => void;
  /** halbe Breite bei t */
  w: (t: number) => number;
  /** halbe Dicke am Heft */
  th: number;
  col: RGB;
  /** Hohlkehle: halbe Breite (Anteil der Klingenbreite) und Ende (Anteil der Länge) */
  fuller?: [number, number];
  /** einschneidig: Rücken bei −d */
  single?: boolean;
  /** Reihen je Stufe [Fern, Mittel, Fein] */
  rows?: [number, number, number];
  /** Anteil der Klinge, der ungeschliffen bleibt (Fehlschärfe) */
  ricasso?: number;
}

/** Klinge aus einzelnen Schliffflächen: harte Grate, helle Schneiden, vertiefte Hohlkehle */
export function forgedBlade(mb: MeshBuilder, s: BladeSpec, sk: SkinW): void {
  const prev = mb.surface, D = mb.detail;
  mb.surface = SURF.metal;
  const N = (s.rows ?? [3, 5, 14])[D];
  // zur Spitze hin dichter
  const ts = Array.from({ length: N + 1 }, (_, i) => 1 - (1 - i / N) ** 1.35);
  const P = new THREE.Vector3(), Q = new THREE.Vector3(), E = new THREE.Vector3(), F = new THREE.Vector3();
  const frames = ts.map((t) => {
    s.path(max(0, t - 0.01), P, F);
    s.path(min(1, t + 0.01), Q, F);
    s.path(t, E, F);
    const p = E.clone(), d = F.clone(), n = Q.clone().sub(P).cross(d).normalize();
    return { p, d, n, w: max(0.0003, s.w(t)), th: s.th * (1 - 0.5 * t) * min(1, 0.25 + s.w(t) / (s.w(0) * 0.6)) };
  });
  const fw = s.fuller?.[0] ?? 0, fe = s.fuller?.[1] ?? 0, ric = s.ricasso ?? 0;
  const edge = mix(s.col, WHITE, 0.5), bevel = mix(s.col, WHITE, 0.2), flat = scaleRGB(s.col, 0.9), deep = scaleRGB(s.col, 0.62);
  // Querschnitt: Stützstellen quer [−1 … 1], Höhe (0 Schneide … 1 volle Dicke)
  const b = s.single ? 0.35 : 0.52;
  const height = (q: number, i: number): number => {
    const t = ts[i], a = abs(q);
    let h: number;
    if (s.single) h = q < b ? 1 : (1 - q) / (1 - b);
    else h = a < b ? 1 : (1 - a) / (1 - b);
    if (t < ric) h = max(h, 0.8);
    else if (D === 0 || (!fw && !s.single)) h = 1 - a * (s.single ? 0 : 1);
    if (fw && a < fw + 1e-6 && t < fe) h -= 0.62 * (1 - (a / fw) ** 2) * min(1, (fe - t) * 14);
    return h;
  };
  type Strip = { q: number[]; c: (k: number, i: number) => RGB };
  const strips: Strip[] = [];
  if (s.single) {
    strips.push({ q: D === 2 ? [-1, -0.3, b] : [-1, b], c: () => flat }, { q: [b, 1], c: (k) => (k ? edge : bevel) });
  } else if (D === 0 || !fw) {
    strips.push({ q: [-1, 0], c: (k) => (k ? flat : edge) }, { q: [0, 1], c: (k) => (k ? edge : flat) });
  } else {
    const F2 = D === 2 ? [-fw, -fw * 0.6, 0, fw * 0.6, fw] : [-fw, 0, fw];
    const dark = (k: number, i: number): RGB => (ts[i] < fe && k > 0 && k < F2.length - 1 ? deep : flat);
    strips.push({ q: [-1, -b], c: (k) => (k ? bevel : edge) }, { q: [-b, ...F2, b], c: (k, i) => (k === 0 || k === F2.length + 1 ? bevel : dark(k - 1, i)) }, { q: [b, 1], c: (k) => (k ? edge : bevel) });
  }
  const mid = frames[N >> 1].n;
  for (const side of [1, -1]) {
    for (const st of strips) {
      mb.grid(N + 1, st.q.length, false, (i, j, out) => {
        const f = frames[i], q = st.q[j];
        return void out.copy(f.p).addScaledVector(f.d, q * f.w).addScaledVector(f.n, side * f.th * height(q, i));
      }, {
        group: G_METAL,
        skin: sk,
        facing: mid.clone().multiplyScalar(side),
        color: (i, j, x, y, z, out) => {
          const c = st.c(j, i), k = D === 2 ? 0.94 + 0.09 * hash3(Math.round(y * 90), Math.round(z * 160), Math.round(x * 90)) : 1;
          out[0] = c[0] * k; out[1] = c[1] * k; out[2] = c[2] * k;
        },
      });
    }
  }
  // Klingenrücken bzw. Fehlschärfe schließen
  if (s.single) {
    mb.grid(N + 1, 2, false, (i, j, out) => {
      const f = frames[i];
      out.copy(f.p).addScaledVector(f.d, -f.w).addScaledVector(f.n, (j ? 1 : -1) * f.th);
    }, { group: G_METAL, skin: sk, color: scaleRGB(s.col, 0.8), facing: frames[N >> 1].d.clone().negate() });
  }
  mb.surface = prev;
}

/** gerade Klinge entlang +Y ab y0 (Breite entlang Z) */
export function straightPath(o: THREE.Vector3, y0: number, len: number): BladeSpec['path'] {
  return (t, p, d) => { p.set(o.x, o.y + y0 + len * t, o.z); d.set(0, 0, 1); };
}

/** halbe Klingenbreite: leicht verjüngt, ab `tip` in geschwungenem Bogen zur Spitze */
export function taper(w: number, by: number, tip: number): (t: number) => number {
  return (t) => w * (1 - by * min(t, 1 - tip) / (1 - tip)) * (t < 1 - tip ? 1 : max(0, 1 - ((t - 1 + tip) / tip) ** 1.6));
}

/** gedrehtes Teil um eine Achse durch c (Vorgabe Y): Profil [Radius, Lage entlang der Achse] */
export function lathe(mb: MeshBuilder, c: THREE.Vector3, prof: [number, number][], seg: number, col: RGB | ColorFn, sk: SkinW, group = G_METAL, axis?: THREE.Vector3): void {
  const a = axis ?? v3(0, 1, 0), u = abs(a.y) > 0.9 ? v3(1, 0, 0) : v3(0, 1, 0).addScaledVector(a, -a.y).normalize(), v = u.clone().cross(a).normalize();
  mb.tube(prof.map(([r, y]) => ({ c: c.clone().addScaledVector(a, y), u, v, ru: r, rv: r })), seg, { group, color: col, skin: sk });
}

const segs = (mb: MeshBuilder, a: number, b: number, c: number): number => [a, b, c][mb.detail];

/** Parierstange quer (entlang Z) bei c: `drop` hebt die Enden an (+) oder senkt sie, `flare` verbreitert sie */
export function crossGuard(mb: MeshBuilder, c: THREE.Vector3, len: number, h: number, d: number, col: RGB, sk: SkinW, drop = 0, flare = 1.25, knobs = true): void {
  const prev = mb.surface;
  mb.surface = SURF.metal;
  const L = len / 2, D = mb.detail, n = [2, 3, 6][D];
  const pts: THREE.Vector3[] = [], r: [number, number][] = [];
  for (let i = -n; i <= n; i++) {
    const t = i / n, a = abs(t), k = 0.72 + 0.5 * (1 - a) ** 3 + (flare - 0.72) * a ** 3;
    pts.push(v3(c.x, c.y + drop * a * a, c.z + L * t));
    r.push([d * 0.5 * (0.8 + 0.3 * (1 - a) ** 2), h * 0.5 * k]);
  }
  mb.sweep(pts, r, segs(mb, 4, 5, 10), { group: G_METAL, color: col, skin: sk, up: v3(1, 0, 0), n: 2.6, capStart: true, capEnd: true });
  if (D === 2 && knobs) for (const e of [-1, 1]) mb.ellipsoid(v3(c.x, c.y + drop, c.z + e * L), d * 0.5, h * 0.72, h * 0.62, 5, 8, { group: G_METAL, color: mix(col, WHITE, 0.12), skin: sk });
  // Mittelstück mit Grat
  if (D === 2) mb.sweep([v3(c.x, c.y - h * 0.75, c.z), v3(c.x, c.y, c.z), v3(c.x, c.y + h * 1.25, c.z)], [[d * 0.42, h * 0.55], [d * 0.66, h * 1.0], [d * 0.3, h * 0.35]], 8, { group: G_METAL, color: scaleRGB(col, 0.92), skin: sk, up: v3(1, 0, 0), n: 3, capStart: true, capEnd: true });
  mb.surface = prev;
}

export type PommelStyle = 'wheel' | 'pear' | 'ball' | 'crown';

/** Knauf unter dem Griff (Mitte c, Radius r); 'wheel' ist eine Scheibe quer zur Klinge */
export function pommelAt(mb: MeshBuilder, c: THREE.Vector3, r: number, style: PommelStyle, col: RGB, sk: SkinW, inlay?: RGB): void {
  const prev = mb.surface, D = mb.detail, X = v3(1, 0, 0);
  mb.surface = SURF.metal;
  const hi = mix(col, WHITE, 0.18), lo = scaleRGB(col, 0.72);
  if (style === 'wheel') {
    const t = r * 0.62;
    const prof: [number, number][] = D === 0 ? [[0, -t], [r * 0.8, -t], [r, 0], [r * 0.8, t], [0, t]] : D === 1 ? [[0, -t * 0.72], [r * 0.5, -t * 0.72], [r * 0.6, -t], [r, -t * 0.35], [r, t * 0.35], [r * 0.6, t], [r * 0.5, t * 0.72], [0, t * 0.72]]
      : [[0, -t * 0.72], [r * 0.45, -t * 0.72], [r * 0.52, -t], [r * 0.7, -t], [r, -t * 0.4], [r, t * 0.4], [r * 0.7, t], [r * 0.52, t], [r * 0.45, t * 0.72], [0, t * 0.72]];
    const face = inlay ?? lo;
    lathe(mb, c, prof, segs(mb, 6, 8, 18), (i, _j, _x, _y, _z, out) => { const q = D === 0 ? col : i < 2 || i > prof.length - 3 ? face : i === (prof.length >> 1) || i === (prof.length >> 1) - 1 ? col : hi; out[0] = q[0]; out[1] = q[1]; out[2] = q[2]; }, sk, G_METAL, X);
    if (D === 2) lathe(mb, c, [[0, r * 1.24], [r * 0.2, r * 1.2], [r * 0.24, r * 1.0], [r * 0.3, r * 0.8]].map(([a, y]) => [a, -y] as [number, number]), segs(mb, 4, 5, 8), hi, sk);
  } else {
    const P: Record<Exclude<PommelStyle, 'wheel'>, [number, number][]> = {
      pear: [[0, -1.5], [0.35, -1.46], [0.5, -1.3], [0.44, -1.16], [0.86, -0.8], [1, -0.35], [0.86, 0.15], [0.6, 0.55], [0.55, 0.75], [0.72, 0.85], [0.7, 1]],
      ball: [[0, -1.32], [0.28, -1.28], [0.34, -1.1], [0.3, -0.98], [0.66, -0.76], [0.96, -0.3], [1, 0.05], [0.84, 0.5], [0.55, 0.82], [0.7, 0.9], [0.68, 1.02]],
      crown: [[0, -1.1], [0.5, -1.06], [0.92, -0.86], [1.06, -0.5], [0.92, -0.3], [0.98, -0.12], [0.76, 0.3], [0.6, 0.7], [0.74, 0.82], [0.7, 1]],
    };
    const full = P[style], prof = D === 2 ? full : full.filter((_, i) => [0, 2, 5, 7, full.length - 1].includes(i));
    lathe(mb, c, prof.map(([a, y]) => [a * r, y * r]), segs(mb, 5, 7, 14), (i, _j, _x, _y, _z, out) => { const q = i === prof.length - 1 || i < 2 ? hi : col; out[0] = q[0]; out[1] = q[1]; out[2] = q[2]; }, sk);
  }
  mb.surface = prev;
}

/**
 * Griff mit Lederwicklung entlang Y: überlappende Bahnen, die schräg um den Kern laufen (das Netz folgt der Windung,
 * die Kanten bleiben dadurch scharf). `wire` färbt die Fuge (Draht), `oval` streckt den Querschnitt entlang Z.
 */
export function boundGrip(mb: MeshBuilder, o: THREE.Vector3, y0: number, y1: number, r: number, col: RGB, sk: SkinW, wire?: RGB, waist = 0.12, oval = 1): void {
  const prev = mb.surface, D = mb.detail, H = y1 - y0;
  mb.surface = SURF.leather;
  const ring = (q: number, y: number): Parameters<MeshBuilder['tube']>[0][number] => ({ c: v3(o.x, o.y + y, o.z), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: q, rv: q * oval });
  if (D === 0) mb.tube([ring(0, y0), ring(r, y0), ring(r, y1), ring(0, y1)], 5, { color: col, skin: sk });
  else {
    const n = max(3, Math.round(H / (r * (D === 2 ? 1.5 : 3)))), cols = D === 2 ? 10 : 5;
    // Querschnitt einer Bahn: [Lage in der Bahn, Radius, Helligkeit]
    const P: [number, number, number][] = D === 2 ? [[0, 0.93, 0.45], [0.1, 1.075, 1.05], [0.94, 0.985, 0.74]] : [[0, 0.92, 0.5], [0.2, 1.07, 1.02]];
    const m = P.length, rows = (n + 1) * m + 1, groove = wire ? (D === 2 ? scaleRGB(wire, 0.75) : mix(scaleRGB(col, 0.6), wire, 0.3)) : null;
    mb.grid(rows, cols + 1, false, (i, j, out) => {
      const k = i - m, [f, q] = P[((k % m) + m) % m], t = min(1, max(0, (Math.floor(k / m) + f + j / cols) / n)), a = (j / cols) * TAU, rr = r * q * (1 + waist * (sin(t * PI) - 0.35));
      out.set(o.x + cos(a) * rr, o.y + y0 + H * t, o.z + sin(a) * rr * oval);
    }, {
      skin: sk,
      color: (i, j, _x, _y, _z, out) => { const q = i % m, c = q === 0 && groove ? groove : col, f = q === 0 && groove ? 1 : P[q][2] * (0.95 + 0.07 * hash3(i, j, 4)); out[0] = c[0] * f; out[1] = c[1] * f; out[2] = c[2] * f; },
    });
    if (D === 2) for (const y of [y0, y1]) mb.tube([ring(r * 0.8, y - r * 0.13), ring(r * 1.12, y), ring(r * 0.8, y + r * 0.13)], 10, { color: scaleRGB(col, 0.7), skin: sk });
  }
  mb.surface = prev;
}

/** Zwinge/Ring um eine Achse entlang Y */
export function ferrule(mb: MeshBuilder, o: THREE.Vector3, y0: number, y1: number, r: number, col: RGB, sk: SkinW): void {
  const prev = mb.surface, h = y1 - y0;
  mb.surface = SURF.metal;
  const prof: [number, number][] = mb.detail === 2 ? [[r * 0.9, y0], [r * 1.12, y0 + h * 0.08], [r * 1.12, y0 + h * 0.26], [r, y0 + h * 0.36], [r, y0 + h * 0.64], [r * 1.12, y0 + h * 0.74], [r * 1.12, y0 + h * 0.92], [r * 0.9, y1]] : [[r * 0.9, y0], [r * 1.08, y0 + h * 0.15], [r * 1.08, y0 + h * 0.85], [r * 0.9, y1]];
  lathe(mb, o, prof, segs(mb, 5, 7, 12), col, sk);
  mb.surface = prev;
}

export interface AxeSpec {
  /** Reichweite vom Stiel zur Schneide */
  reach: number;
  /** Ober- und Unterkante bei u (0 Öhr … 1 Schneide), relativ zur Kopfmitte */
  top: (u: number) => number;
  bot: (u: number) => number;
  /** Bauch der Schneide */
  belly: number;
  /** halbe Dicke am Öhr */
  th: number;
  col: RGB;
}

/** Axtblatt in Richtung `dir` (±Z) ab der Mitte c: Wangen, geschliffene Schneide, geschlossene Kanten */
export function axeBlade(mb: MeshBuilder, c: THREE.Vector3, s: AxeSpec, dir: 1 | -1, sk: SkinW): void {
  const prev = mb.surface, D = mb.detail;
  mb.surface = SURF.metal;
  const rows = [3, 6, 11][D], us = [[0, 0.8, 1], [0, 0.3, 0.78, 1], [0, 0.12, 0.3, 0.55, 0.8, 1]][D];
  const at = (u: number, v: number, h: number, out: THREE.Vector3): void => {
    const y = s.top(u) + (s.bot(u) - s.top(u)) * v;
    out.set(c.x + h * s.th * (u < 0.8 ? 1 - u * 0.62 : (0.504 * (1 - u)) / 0.2), c.y + y, c.z + dir * (u * s.reach + sin(v * PI) * s.belly * u * u));
  };
  const edge = mix(s.col, WHITE, 0.55), bev = mix(s.col, WHITE, 0.24);
  const cheek = us.slice(0, -1), last = us.length - 2;
  for (const h of [1, -1]) {
    // Wange (Fein: gehämmert, mit eingeschlagener Zierlinie)
    mb.grid(rows, cheek.length, false, (i, j, out) => at(cheek[j], i / (rows - 1), h, out), {
      group: G_METAL, skin: sk, facing: v3(h, 0, 0),
      color: (i, j, _x, y, z, out) => { const k = D === 2 ? (j === last ? 0.72 : 0.84 + 0.12 * hash3(Math.round(y * 60), Math.round(z * 60), 3)) : 0.9; void i; out[0] = s.col[0] * k; out[1] = s.col[1] * k; out[2] = s.col[2] * k; },
    });
    mb.grid(rows, 2, false, (i, j, out) => at(us[last + j], i / (rows - 1), h, out), { group: G_METAL, skin: sk, facing: v3(h, 0, 0), color: (_i, j, _x, _y, _z, out) => { const q = j ? edge : bev; out[0] = q[0]; out[1] = q[1]; out[2] = q[2]; } });
  }
  for (const v of [0, 1]) mb.grid(us.length, 2, false, (i, j, out) => at(us[i], v, j ? 1 : -1, out), { group: G_METAL, skin: sk, facing: v3(0, v ? -1 : 1, 0), color: scaleRGB(s.col, 0.86) });
  mb.surface = prev;
}

/** Öhr: gerundeter Block um den Stiel */
export function axeEye(mb: MeshBuilder, c: THREE.Vector3, h: number, rx: number, rz: number, col: RGB, sk: SkinW): void {
  const prev = mb.surface;
  mb.surface = SURF.metal;
  const D = mb.detail, k = D === 2 ? [[-0.5, 0.86], [-0.42, 1], [0.42, 1], [0.5, 0.86]] : [[-0.5, 1], [0.5, 1]];
  mb.sweep(k.map(([y]) => v3(c.x, c.y + y * h, c.z)), k.map(([, r]) => [rx * r, rz * r] as [number, number]), segs(mb, 4, 6, 12), { group: G_METAL, color: scaleRGB(col, 0.78), skin: sk, n: 3, capStart: true, capEnd: true });
  mb.surface = prev;
}

/**
 * Geschmiedeter Block entlang Z durch c: Querschnitte [Lage z, halbe Breite, halbe Höhe, Versatz y], abgerundet
 * quadratisch; `face` färbt die letzte Fläche (blanke Schlagfläche).
 */
export function forgedBar(mb: MeshBuilder, c: THREE.Vector3, prof: [number, number, number, number?][], col: RGB, sk: SkinW, face?: RGB, n = 4.5): void {
  const prev = mb.surface;
  mb.surface = SURF.metal;
  const seg = segs(mb, 4, 8, 16), X = v3(1, 0, 0), Y = v3(0, 1, 0);
  const rings = [prof[0], ...prof, prof[prof.length - 1]].map(([z, w, h, dy = 0], i, a) => ({ c: v3(c.x, c.y + dy, c.z + z), u: X, v: Y, ru: i === 0 || i === a.length - 1 ? 0 : w, rv: i === 0 || i === a.length - 1 ? 0 : h, n }));
  mb.tube(rings, seg, { group: G_METAL, color: scaleRGB(col, 0.95), skin: sk });
  if (face) {
    const [z, w, h, dy = 0] = prof[prof.length - 1], e = Math.sign(z) * 0.0006;
    mb.tube([{ c: v3(c.x, c.y + dy, c.z + z + e), u: X, v: Y, ru: w * 0.98, rv: h * 0.98, n }, { c: v3(c.x, c.y + dy, c.z + z + e * 1.5), u: X, v: Y, ru: 0, rv: 0, n }], seg, { group: G_METAL, color: face, skin: sk });
  }
  mb.surface = prev;
}

/** Schlagblatt eines Streitkolbens: Umriss [Höhe, Reichweite], keilförmig nach außen, um die Y-Achse gedreht */
export function flange(mb: MeshBuilder, c: THREE.Vector3, a: number, outline: [number, number][], r0: number, th: number, col: RGB, sk: SkinW): void {
  const d = v3(cos(a), 0, sin(a)), n = v3(-sin(a), 0, cos(a)), hi = mix(col, WHITE, 0.4);
  for (const h of [1, -1]) {
    mb.grid(outline.length, 3, false, (i, j, out) => {
      const [y, r] = outline[i], q = [r0, r0 + (r - r0) * 0.72, r][j];
      out.copy(c).addScaledVector(d, q).addScaledVector(n, h * th * [1, 0.72, 0.08][j]);
      out.y += y;
    }, { group: G_METAL, skin: sk, facing: n.clone().multiplyScalar(h), color: (_i, j, _x, _y, _z, out) => { const q = j === 2 ? hi : col; out[0] = q[0]; out[1] = q[1]; out[2] = q[2]; } });
  }
}

/** Relief mit sternförmigem Umriss [z, y] auf einer Fläche mit Normale ±X: flach gewölbt, Rand geschlossen */
export function relief(mb: MeshBuilder, c: THREE.Vector3, side: number, outline: [number, number][], h: number, surf: (z: number, y: number) => number, col: RGB, sk: SkinW, group = G_MATTE): void {
  const n = outline.length, K = mb.detail === 2 ? [0, 0.55, 0.9, 1] : [0, 0.86, 1], H = mb.detail === 2 ? [1, 0.92, 0.7, -0.2] : [1, 0.75, -0.2], top = K.length - 1;
  mb.grid(K.length, n, true, (i, j, out) => {
    const z = outline[j][0] * K[i], y = outline[j][1] * K[i];
    out.set(c.x + side * (surf(z, y) + h * H[i]), c.y + y, c.z + z);
  }, { group, skin: sk, facing: v3(side, 0, 0), color: (i, _j, _x, _y, _z, out) => { const k = i === top ? 0.62 : i === top - 1 ? 0.88 : 1; out[0] = col[0] * k; out[1] = col[1] * k; out[2] = col[2] * k; } });
}

/** Holzmaserung entlang Y; Fern und Mittel schlicht */
export function wood(mb: MeshBuilder, col: RGB, k = 1): RGB | ColorFn {
  if (mb.detail < 2) return col;
  return (_i, _j, x, y, z, out) => {
    const g = sin(Math.atan2(z, x) * 5 + y * 37 + sin(y * 9) * 2) * 0.5 + 0.5, f = 1 - 0.16 * k * g - 0.07 * k * hash3(Math.round(x * 400), Math.round(y * 60), Math.round(z * 400));
    out[0] = col[0] * f; out[1] = col[1] * f; out[2] = col[2] * f;
  };
}

/** Schaft aus Holz: Stützstellen [Höhe, halbe Dicke x, halbe Breite z], gerundet, Enden geschlossen */
export function haft(mb: MeshBuilder, o: THREE.Vector3, prof: [number, number, number][], col: RGB, sk: SkinW, seg = 0, bend?: (y: number) => number): void {
  const prev = mb.surface;
  mb.surface = SURF.wood;
  mb.sweep(prof.map(([y]) => v3(o.x, o.y + y, o.z + (bend?.(y) ?? 0))), prof.map(([, a, b]) => [a, b] as [number, number]), seg || segs(mb, 5, 7, 11), { color: wood(mb, col, 1.2), skin: sk, up: v3(1, 0, 0), capStart: true, capEnd: true });
  mb.surface = prev;
}
