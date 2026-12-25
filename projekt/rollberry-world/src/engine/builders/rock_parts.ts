import * as THREE from 'three';
import { mulberry32 } from '../../core/math';
import { cached, Mesh, mixc, mul, rgb, smooth, type RGB, type V3 } from './goods';

/**
 * Gebrochener Fels (Version 3.2): ein räumliches Bruchfeld, mit dem Stollenwände, Decken und große Findlinge dieselbe
 * kantige Oberfläche bekommen, dazu Profile, die einem Weg folgen (Schienen), und verwitterte Werksteine.
 */

const TAU = Math.PI * 2;
const { abs, cos, floor, hypot, max, min, sin } = Math;

const hash = (x: number, y: number, z: number, s: number): number => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177) + Math.imul(s, 1103515245)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

export interface Facet {
  /** Höhe der Bruchfläche (etwa −0,2 … 0,6) */
  h: number;
  /** 0 = in der Kerbe zwischen zwei Brocken, 1 = auf der Fläche */
  edge: number;
  /** Kennzahl des Brockens (0…1) */
  id: number;
}

/** Bruchkanten schärfen: jede Dreiecksfläche bekommt überwiegend ihre eigene Normale und einen einheitlicheren Ton */
export function chiselled(g: THREE.BufferGeometry, k: number): THREE.BufferGeometry {
  const q = g.toNonIndexed(), p = q.getAttribute('position').array, n = q.getAttribute('normal').array as Float32Array, c = q.getAttribute('color').array as Float32Array;
  for (let i = 0; i < p.length; i += 9) {
    const ax = p[i + 3] - p[i], ay = p[i + 4] - p[i + 1], az = p[i + 5] - p[i + 2], bx = p[i + 6] - p[i], by = p[i + 7] - p[i + 1], bz = p[i + 8] - p[i + 2];
    let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx;
    const l = hypot(x, y, z) || 1;
    x /= l; y /= l; z /= l;
    for (let v = i; v < i + 9; v += 3) {
      const X = n[v] * (1 - k) + x * k, Y = n[v + 1] * (1 - k) + y * k, Z = n[v + 2] * (1 - k) + z * k, L = hypot(X, Y, Z) || 1;
      n[v] = X / L; n[v + 1] = Y / L; n[v + 2] = Z / L;
    }
    for (let a = 0; a < 3; a++) { const m = (c[i + a] + c[i + 3 + a] + c[i + 6 + a]) / 3; for (let v = i + a; v < i + 9; v += 3) c[v] += (m - c[v]) * k * 0.4; }
  }
  g.dispose();
  return q;
}

const F: Facet = { h: 0, edge: 0, id: 0 };

/**
 * Bruchfeld: jeder Raumpunkt gehört zu einem Brocken mit leicht gekippter Fläche, der am weitesten vorsteht. Benachbarte
 * Flächen treffen sich ohne Sprung in einer Kerbe. `size` = Brockengröße (m). Das Ergebnis wird wiederverwendet.
 */
export function facetAt(x: number, y: number, z: number, size: number, seed: number): Facet {
  const u = x / size, v = y / (size * 0.72), w = z / size, X = floor(u), Y = floor(v), Z = floor(w);
  let best = -9, second = -9, id = 0;
  for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = X + i, cy = Y + j, cz = Z + k;
    const dx = u - cx - hash(cx, cy, cz, seed), dy = v - cy - hash(cx, cy, cz, seed + 1), dz = w - cz - hash(cx, cy, cz, seed + 2);
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > 2.2) continue;
    const a = hash(cx, cy, cz, seed + 3), b = hash(cx, cy, cz, seed + 4), c = hash(cx, cy, cz, seed + 5);
    const q = 0.4 * a + (b - 0.5) * 0.75 * dx + (c - 0.5) * 0.75 * dz + (a - 0.5) * 0.5 * dy - 0.3 * d2;
    if (q > best) { second = best; best = q; id = b; } else if (q > second) second = q;
  }
  F.h = best;
  F.edge = min(1, (best - second) * 7);
  F.id = id;
  return F;
}

/**
 * Großer Felsbrocken in Metern: halbe Maße sx × sy × sz, von Bruchebenen gekappt, mit Kerben und Bänken; Moos auf den
 * oberen Flächen. `res` = Unterteilung (8 → 1620 Dreiecke).
 */
export function cragGeo(seed: number, sx: number, sy: number, sz: number, tone: string, moss = 1, res = 9, size = 0.95): THREE.BufferGeometry {
  return cached(`crag:${seed}|${sx}|${sy}|${sz}|${tone}|${moss}|${res}|${size}`, () => {
    const rnd = mulberry32(seed * 733 + 29);
    const cuts = Array.from({ length: 9 }, () => { const a = rnd() * TAU, e = (rnd() - 0.3) * 1.5; return { n: new THREE.Vector3(cos(a) * cos(e), sin(e), sin(a) * cos(e)), o: 0.74 + rnd() * 0.2 }; });
    const R = min(sx, sy, sz), amp = min(0.34, R * 0.3), p = new THREE.Vector3(), ph = seed * 1.7;
    const C = rgb(tone), M = rgb('#6d8644'), M2 = rgb('#8a9a52'), warm = rgb('#a58c6c');
    const edge = new Map<number, number>(), ids = new Map<number, number>(), idx = new Map<string, number>();
    const m = new Mesh(), ico = new THREE.IcosahedronGeometry(1, res).getAttribute('position');
    const tri: number[] = [];
    for (let i = 0; i < ico.count; i++) {
      p.fromBufferAttribute(ico, i).normalize();
      const key = `${p.x.toFixed(3)},${p.y.toFixed(3)},${p.z.toFixed(3)}`;
      let q = idx.get(key);
      if (q === undefined) {
        const nx = p.x, ny = p.y, nz = p.z;
        p.multiplyScalar(1 + 0.09 * sin(nx * 2.3 + ph) + 0.07 * sin(nz * 3.1 - ph) + 0.05 * sin(ny * 4 + nx * 2));
        for (const c of cuts) { const k = p.dot(c.n) - c.o; if (k > -0.05) p.addScaledVector(c.n, -(k > 0.05 ? k : ((k + 0.05) * (k + 0.05)) / 0.2) * 0.92); }
        const f = facetAt(p.x * sx + seed * 3.1, p.y * sy, p.z * sz - seed * 1.9, size, 40 + (seed % 7));
        const d = (f.h - 0.08) * amp * 1.5 + 0.02 * sin(p.y * sy * 7 + sin(p.x * sx * 1.7) * 2) * min(1, R);
        q = m.vert([p.x * sx + nx * d, p.y * sy + ny * d, p.z * sz + nz * d], C);
        idx.set(key, q);
        edge.set(q, f.edge);
        ids.set(q, f.id);
      }
      tri.push(q);
    }
    for (let i = 0; i < tri.length; i += 3) m.face(tri[i], tri[i + 1], tri[i + 2]);
    for (const q of idx.values()) {
      const l = hypot(m.nor[q * 3], m.nor[q * 3 + 1], m.nor[q * 3 + 2]) || 1, up = m.nor[q * 3 + 1] / l, x = m.pos[q * 3], y = m.pos[q * 3 + 1], z = m.pos[q * 3 + 2];
      const e = edge.get(q)!, id = ids.get(q)!;
      let c = mul(mixc(C, warm, 0.35 * smooth(0.55, 1, id)), (0.8 + 0.3 * id) * (0.58 + 0.42 * smooth(0, 0.5, e)) * (0.8 + 0.2 * smooth(-0.6, 0.4, up)));
      const wob = sin(x * 2.7 + z * 1.9 + ph) * 0.5 + sin(z * 4.7 - x * 3.1 + y * 2) * 0.35 + sin(x * 11 + z * 9) * 0.15;
      const t = moss * smooth(0.5, 0.85, up + wob * 0.2 + (1 - e) * 0.16);
      c = mixc(c, mixc(M, M2, 0.5 + 0.5 * wob), t * 0.9);
      m.col.splice(q * 3, 3, ...c);
    }
    return chiselled(m.build(), 0.7);
  });
}

/** Profil [x, y] (offene Kette, Außenseite links der Laufrichtung) entlang eines Weges; `off` verschiebt es seitlich */
export function sweepGeo(path: THREE.Vector3[], off: number, profile: [number, number][], colors: RGB[], caps = true): THREE.BufferGeometry {
  const m = new Mesh(), n = path.length;
  const side = path.map((_, i) => {
    const a = path[max(0, i - 1)], b = path[min(n - 1, i + 1)], c = path[i], l = hypot(b.x - a.x, b.z - a.z) || 1;
    let nx = (b.z - a.z) / l, nz = -(b.x - a.x) / l;
    // Gehrung: an Knicken weiter ausholen, damit das Profil seine Breite behält
    if (i > 0 && i < n - 1) { const q = hypot(b.x - c.x, b.z - c.z) || 1, k = nx * ((b.z - c.z) / q) - nz * ((b.x - c.x) / q); const f = 1 / max(0.6, abs(k)); nx *= f; nz *= f; }
    return [nx, nz] as const;
  });
  const at = (i: number, k: number): V3 => { const p = path[i], [nx, nz] = side[i], [x, y] = profile[k]; return [p.x + nx * (off + x), p.y + y, p.z + nz * (off + x)]; };
  for (let k = 0; k + 1 < profile.length; k++) m.grid(n - 1, 1, false, (_u, _v, i, j) => at(i, k + j), () => colors[k % colors.length]);
  if (caps) for (const e of [0, n - 1]) {
    const c = m.vert([0, 1, 2].map((q) => profile.reduce((s, _p, k) => s + at(e, k)[q], 0) / profile.length) as V3, colors[0]);
    const r = profile.map((_, k) => m.vert(at(e, k), colors[0]));
    for (let k = 0; k + 1 < r.length; k++) m.face(c, r[k], r[k + 1], e !== 0);
  }
  return m.build();
}

/**
 * Verwitterter Werkstein w × h × d (Mitte im Ursprung): bestoßene Kanten, leicht gewölbte Flächen, dunkle Fugenkante.
 * `wear` 0…1 = Grad der Verwitterung, `moss` = Bewuchs auf der Oberseite.
 */
export function blockGeo(w: number, h: number, d: number, seed: number, tone: string, wear = 0.5, moss = 0, n = 2): THREE.BufferGeometry {
  const q = (v: number): number => Math.round(v * 25) / 25;
  const W = q(w), H = q(h), D = q(d);
  return cached(`block:${W}|${H}|${D}|${seed}|${tone}|${wear}|${moss}|${n}`, () => {
    const m = new Mesh(), C = rgb(tone), M = rgb('#6f8646'), ph = seed * 1.37, half = [W / 2, H / 2, D / 2], b = min(0.045, min(W, H, D) * 0.16) * (0.5 + wear);
    // Würfelflächen mit gemeinsamem Rand: Lage auf der Fläche (−1…1) nach außen gedrängt, dann Kanten gerundet
    const lat = [-1, ...Array.from({ length: n + 1 }, (_, i) => -0.86 + (1.72 * i) / n), 1];
    const ids = new Map<string, number>();
    const vert = (x: number, y: number, z: number): number => {
      const key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
      let i = ids.get(key);
      if (i !== undefined) return i;
      const P: V3 = [x * half[0], y * half[1], z * half[2]], inner = half.map((v) => v - b), c = P.map((v, k) => max(-inner[k], min(inner[k], v))) as V3;
      const e: V3 = [P[0] - c[0], P[1] - c[1], P[2] - c[2]], l = hypot(...e) || 1, r = min(l, b);
      const chip = wear * 0.02 * (sin(x * 5 + ph) + sin(y * 6 - ph * 2) + sin(z * 5 + ph * 3)) + wear * 0.05 * max(0, sin(ph * 5 + x * 2 + y * 3 + z * 4) - 0.6) * (abs(x) > 0.9 ? 1 : 0) * (abs(y) > 0.9 ? 1 : 0);
      const s = 1 - min(0.3, abs(chip)) * 0.6;
      const o: V3 = [(c[0] + (e[0] / l) * r) * s, (c[1] + (e[1] / l) * r) * s, (c[2] + (e[2] / l) * r) * s];
      const rim = [abs(x), abs(y), abs(z)].filter((v) => v > 0.95).length > 1;
      const mossy = moss * smooth(0.5, 1, y) * smooth(-0.4, 0.5, sin(x * 3 + ph) + sin(z * 4 - ph));
      i = m.vert(o, mixc(mul(C, (rim ? 0.62 : 0.93 + 0.1 * sin(ph + x * 2 + y * 3 + z)) * (0.94 + 0.06 * y)), M, mossy * 0.85));
      ids.set(key, i);
      return i;
    };
    for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) for (let i = 0; i < lat.length - 1; i++) for (let j = 0; j < lat.length - 1; j++) {
      const p = (a: number, c: number): number => { const v: V3 = [0, 0, 0]; v[ax] = s; v[(ax + 1) % 3] = a; v[(ax + 2) % 3] = c; return vert(...v); };
      const A = p(lat[i], lat[j]), B = p(lat[i + 1], lat[j]), Q = p(lat[i + 1], lat[j + 1]), R = p(lat[i], lat[j + 1]);
      m.face(A, B, Q, s < 0);
      m.face(A, Q, R, s < 0);
    }
    return m.build();
  });
}

/** Säulentrommel (Fuß bei y = 0): Radius unten/oben, Höhe, flache Kannelur, ausgebrochene Kanten; `broken` = schräger Bruch oben */
export function drumGeo(r0: number, r1: number, h: number, seed: number, tone: string, broken = false, moss = 0): THREE.BufferGeometry {
  return cached(`drum:${r0.toFixed(3)}|${r1.toFixed(3)}|${h.toFixed(2)}|${seed}|${tone}|${broken}|${moss}`, () => {
    const m = new Mesh(), C = rgb(tone), M = rgb('#6f8646'), nu = 36, fl = 12, ph = seed * 2.3, ts = [0, 0.05, 0.5, 0.95, 1];
    const chip = (a: number, t: number): number => 0.045 * max(0, sin(a * 2 + ph) * sin(a * 5 - ph * 2) - 0.35) * (t < 0.1 || t > 0.9 ? 1 : 0.2);
    const top = (a: number, r: number): number => (broken ? h * (0.72 + 0.28 * sin(a + ph) * r + 0.1 * sin(a * 4 + ph) * r + 0.06 * sin(a * 9)) : h);
    const rad = (u: number, t: number): number => { const g = abs(sin(u * TAU * fl / 2)); return (r0 + (r1 - r0) * t) * (1 - 0.05 * g ** 0.7) * (t < 0.01 || t > 0.99 ? 0.96 : 1) - chip(u * TAU, t) * r0 * 2; };
    const P = (u: number, t: number): V3 => { const a = u * TAU, r = rad(u, t); return [sin(a) * r, t * top(a, 1), cos(a) * r]; };
    m.grid(nu, ts.length - 1, true, (u, _v, _i, j) => P(u, ts[j]), (u, _v) => mul(C, 0.92 - 0.2 * abs(sin(u * TAU * fl / 2)) ** 0.8 + 0.06 * sin(u * 9 + ph)));
    const rings = [1, 0.7, 0.35, 0];
    m.grid(nu, 3, true, (u, _v, _i, j) => { const a = u * TAU, r = rad(u, 1) * rings[j]; return [sin(a) * r, broken ? top(a, rings[j]) + 0.02 * sin(a * 7 + j) * rings[j] : h, cos(a) * r]; }, (u, v) => mixc(mul(C, broken ? 0.8 + 0.25 * v : 0.95), M, moss * smooth(-0.2, 0.6, sin(u * 7 + ph) + v)));
    m.grid(nu, 1, true, (u, v) => { const a = u * TAU, r = rad(u, 0) * v; return [sin(a) * r, 0, cos(a) * r]; }, () => mul(C, 0.6));
    return m.build();
  });
}

/** Bodenplatte w × d, Dicke t (Oberseite bei y = 0): bestoßene Ecken, ausgetretene Mitte; `crack` = durchgehender Sprung */
export function slabGeo(w: number, d: number, t: number, seed: number, tone: string, crack = false): THREE.BufferGeometry {
  return cached(`slab:${w}|${d}|${t}|${seed}|${tone}|${crack}`, () => {
    const rnd = mulberry32(seed * 97 + 13), m = new Mesh(), C = rgb(tone), M = rgb('#74864a'), ph = seed * 1.9, o: [number, number][] = [];
    // Umriss: vier Kanten mit leichten Wellen, eine oder zwei Ecken abgebrochen
    const chips = [0, 1, 2, 3].map(() => (rnd() < 0.3 ? 0.03 + rnd() * 0.07 : 0.012));
    const cor: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let e = 0; e < 4; e++) {
      const [ax, az] = cor[e], [bx, bz] = cor[(e + 1) % 4], c0 = chips[e], c1 = chips[(e + 1) % 4], L = e % 2 ? d : w;
      for (let i = 0; i <= 3; i++) { const s = c0 / L + (1 - (c0 + c1) / L) * (i / 3), k = (rnd() - 0.5) * 0.025; o.push([(ax + (bx - ax) * s) * w * 0.5 + (e % 2 ? k : 0), (az + (bz - az) * s) * d * 0.5 + (e % 2 ? 0 : k)]); }
    }
    const N = o.length, halves = crack ? [-1, 1] : [0];
    for (const s of halves) {
      // Sprung: Zickzacklinie quer durch die Platte, jede Hälfte leicht gekippt
      const line = (z: number): number => 0.09 * sin(z * 9 + ph) + 0.05 * sin(z * 23 + ph) + 0.12 * z;
      const cut = ([x, z]: [number, number]): [number, number] => (s === 0 ? [x, z] : s < 0 ? [min(x, line(z) - 0.012), z] : [max(x, line(z) + 0.012), z]);
      const y = (x: number, z: number, r: number): number => -0.012 * (1 - r * r) + (s ? s * x * 0.045 - 0.015 : 0) + 0.004 * sin(x * 11 + z * 9 + ph);
      const cx = s * w * 0.25, rr = [1, 0.955, 0.6, 0];
      const at = (i: number, j: number): V3 => { const q = rr[j], [x, z] = cut([cx + (o[i % N][0] - cx) * q, o[i % N][1] * q]); return [x, j === 0 ? y(x, z, 1) - 0.014 : y(x, z, q), z]; };
      const col = (u: number, _v: number, p: V3): RGB => mixc(mul(C, 0.9 + 0.12 * sin(p[0] * 5 + ph) * sin(p[2] * 6)), M, 0.4 * max(0, sin(u * 13 + ph)) * smooth(0.6, 1, hypot(p[0] / w, p[2] / d) * 2));
      m.grid(N, 3, true, (_u, _v, i, j) => at(i, j), (u, v, p) => (v < 0.1 ? mul(C, 0.6) : col(u, v, p)), true);
      m.grid(N, 1, true, (_u, _v, i, j) => { const p = at(i, 0); return j ? [p[0] * 0.99, -t, p[2] * 0.99] : p; }, (_u, v) => mul(C, 0.62 - 0.2 * v));
    }
    return m.build();
  });
}

/** Rostiger Stab längs Y (Länge 1, Radius 1) mit einer Drehung in der Mitte */
export function twistedBarGeo(color: string): THREE.BufferGeometry {
  return cached(`twist:${color}`, () => {
    const m = new Mesh(), C = rgb(color), R = rgb('#7a4a2c'), N = 14;
    m.grid(4, N, true, (u, _v, _i, j) => { const t = j / N, tw = smooth(0.32, 0.68, t) * TAU * 1.5, a = u * TAU + tw + 0.785; return [cos(a) * 1.15, t, sin(a) * 1.15]; }, (u, v) => mixc(mul(C, 0.85 + 0.25 * sin(u * TAU)), R, 0.45 * max(0, sin(v * 17 + u * 5))), true);
    return m.build();
  });
}
