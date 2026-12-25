import * as THREE from 'three';
import { mulberry32 } from '../../core/math';
import { cached, leaf, Mesh, mixc, mul, rgb, smooth, smoothProfile, type RGB, type V3 } from './goods';

/**
 * Geformte Teile der Requisiten im Freien (Version 3.2): Markisen, Scheitholz, Heu, Bienenkörbe, Wäsche, Grabsteine,
 * Grabhügel, Beete, Zelte, Boote, Netze. Maße in Metern, Vertex-Farben eingebacken (`keepColors`); gleiche Angaben
 * liefern dieselbe geteilte Geometrie.
 */

const TAU = Math.PI * 2;
const { abs, cos, exp, hypot, max, min, PI, sign, sin, sqrt } = Math;

/** beidseitig sichtbares Dreieck (Halme, Gras) */
function tri2(m: Mesh, a: V3, b: V3, c: V3, ca: RGB, cb: RGB, cc: RGB): void {
  const n = m.nor.length;
  m.tri(a, b, c, ca, cb, cc);
  m.tri(a, c, b, ca, cc, cb);
  // wie die Grasnarbe beleuchtet: Normale nach oben
  for (let i = n; i < m.nor.length; i += 3) m.nor[i + 1] = 1;
}

// ───────────────────────────── Stoffe ─────────────────────────────

/** Bogenkante: Länge des Behangs an der Stelle u (0…1) bei n Bögen */
const scallop = (u: number, n: number): number => sqrt(max(0, 1 - (((u * n) % 1) * 2 - 1) ** 2));

/**
 * Markise eines Marktstands: gestreiftes Tuch über zwei Balken (z0/y0 hinten, z1/y1 vorn), hängt dazwischen durch und
 * fällt vorn und seitlich mit Bogenkante herab. Mitte in x = 0.
 */
export function awningGeo(w: number, back: [number, number], front: [number, number], over: number, a: string, b: string, stripes: number): THREE.BufferGeometry {
  return cached(`awning:${w}|${back}|${front}|${over}|${a}|${b}|${stripes}`, () => {
    const A = rgb(a), B = rgb(b), m = new Mesh();
    const [z0, y0] = back, [z1, y1] = front, slope = (y1 - y0) / (z1 - z0);
    /** Dachfläche bei x, z */
    const roof = (x: number, z: number): number => {
      const t = (z - z0) / (z1 - z0), e = 1 - (abs(x) / (w / 2)) ** 4;
      const belly = t > 0 && t < 1 ? sin(t * PI) * 0.075 * (0.55 + 0.45 * e) : 0;
      const wind = 0.012 * sin(x * 5.1 + z * 2.3) * sin(PI * min(1, max(0, t)));
      return y0 + slope * (z - z0) - belly + wind - (t > 1 ? (t - 1) ** 2 * 0.5 : 0) - (t < 0 ? 0.04 * t * t : 0);
    };
    const zA = z0 - over * 0.5, zB = z1 + over, drop = 0.13, arc = 0.085;
    const per = 4, rows = 11;
    for (let s = 0; s < stripes; s++) {
      const C = s % 2 ? B : A, x0 = -w / 2 + (s / stripes) * w, dx = w / stripes;
      m.grid(per, rows + 4, false, (u, _v, _i, j) => {
        const x = x0 + u * dx;
        if (j <= rows) { const z = zA + (j / rows) * (zB - zA); return [x, roof(x, z), z]; }
        const q = (j - rows) / 4, len = drop + arc * sqrt(max(0, 1 - (u * 2 - 1) ** 2));
        return [x, roof(x, zB) - q * len, zB + 0.012 + 0.014 * sin(q * 2.4) * (1 + sin(x * 7 + 1)) - 0.02 * q * q];
      }, (u, _v, p) => {
        const z = p[2], t = (z - z0) / (z1 - z0), y = roof(p[0], min(z, zB));
        const hem = p[1] < y - drop * 0.95 ? 0.62 : 1;
        const pole = 1 - 0.18 * (exp(-((t / 0.03) ** 2)) + exp(-(((t - 1) / 0.03) ** 2)));
        const seam = u < 0.01 || u > 0.99 ? 0.86 : 1;
        return mul(C, hem * pole * seam * (0.92 + 0.08 * sin(p[0] * 9 + z * 6)) * (1 - 0.1 * sin(max(0, min(1, t)) * PI)));
      });
    }
    // Seitenbehang
    for (const s of [-1, 1]) {
      const n = 7;
      m.grid(n * 4, 3, false, (u, _v, _i, j) => {
        const z = zA + u * (zB - zA), x = (s * w) / 2, q = j / 3;
        return [x + s * (0.006 + 0.014 * q * (1 + sin(z * 8))), roof(x, z) - q * (0.09 + 0.075 * scallop(min(u, 0.9999), n)), z];
      }, (u, v) => mul(Math.floor(min(u, 0.9999) * n) % 2 ? B : A, v > 0.95 ? 0.62 : 0.86 + 0.1 * (1 - v)), s > 0);
    }
    return m.build();
  });
}

/** Behang mit Bogenkante: Breite w, gerader Teil h, Bögen arc; oben y = 0, Schauseite +Z, Farben je Bogen im Wechsel */
export function valanceGeo(w: number, h: number, arc: number, n: number, a: string, b: string, trim: string): THREE.BufferGeometry {
  return cached(`valance:${w}|${h}|${arc}|${n}|${a}|${b}|${trim}`, () => {
    const A = rgb(a), B = rgb(b), T = rgb(trim), m = new Mesh();
    for (let s = 0; s < n; s++) {
      m.grid(5, 6, false, (u, v) => {
        const x = -w / 2 + ((s + u) / n) * w, len = h + arc * sqrt(max(0, 1 - (u * 2 - 1) ** 2));
        return [x, -v * len, 0.012 + 0.016 * v * sin(x * 9 + v * 2) + 0.01 * v * sin(x * 23)];
      }, (u, v, p) => {
        const c = v > 0.82 ? T : s % 2 ? B : A;
        return mul(c, (0.84 + 0.16 * sin(p[0] * 9 + v * 2 + 0.7)) * (u < 0.01 || u > 0.99 ? 0.85 : 1));
      }, true);
    }
    return m.build();
  });
}

export type Garment = 'sheet' | 'shirt' | 'trousers' | 'towel' | 'smock' | 'socks';

/** Wäschestück an der Leine (Leine bei y = 0 längs X); Körper leicht aufgebläht, Wind drückt nach +Z */
export function laundryGeo(kind: Garment, w: number, h: number, color: string, trim: string, seed: number): THREE.BufferGeometry {
  return cached(`laundry:${kind}|${w}|${h}|${color}|${trim}|${seed}`, () => {
    const C = rgb(color), T = rgb(trim), m = new Mesh(), ph = seed * 1.7;
    const wind = (x: number, d: number): number => d * d * 0.16 + 0.035 * d * sin(x * 11 + d * 4 + ph) + 0.012 * sin(x * 23 + ph) * d;
    const tone = (x: number, d: number): number => 0.9 + 0.12 * sin(x * 11 + d * 4 + ph + 0.8) + 0.04 * sin(x * 23 + ph);
    if (kind === 'sheet' || kind === 'towel') {
      // über die Leine geschlagen: vorn lang, hinten kurz
      const back = kind === 'sheet' ? h * 0.35 : h * 0.6, nv = 14;
      m.grid(14, nv, false, (u, v) => {
        const x = (u - 0.5) * w * (1 - 0.03 * v), s = -back + v * (h + back);
        const d = abs(s), bow = 0.012 * (1 - (2 * u - 1) ** 2);
        return [x, 0.012 - d - bow * (s > 0 ? 1 : 0.6), (s > 0 ? 0.012 : -0.012) + wind(x, d) * (s > 0 ? 1 : 0.75)];
      }, (u, v, p) => {
        const s = -back + v * (h + back), d = abs(s), edge = min(u, 1 - u) * w;
        const band = kind === 'towel' ? d > (s > 0 ? h : back) - 0.09 && d < (s > 0 ? h : back) - 0.04 : edge < 0.02 || v < 0.03 || v > 0.97;
        return mul(band ? T : C, tone(p[0], d));
      }, true);
      return m.build();
    }
    if (kind === 'socks') {
      for (const s of [-1, 1]) {
        const pts: V3[] = [[s * w * 0.25, 0.01, 0], [s * w * 0.25, -h * 0.35, 0.01], [s * w * 0.25, -h * 0.68, 0.02], [s * w * 0.25 + 0.015, -h * 0.86, 0.05], [s * w * 0.25 + 0.02, -h * 0.95, 0.12], [s * w * 0.25 + 0.02, -h * 0.93, 0.17]];
        m.tube(pts, [0.05, 0.047, 0.042, 0.045, 0.038, 0.012], 9, (t) => mul(t < 0.12 || t > 0.72 ? T : C, 0.9 + 0.12 * sin(t * 40)));
      }
      return m.build();
    }
    /** Hohlkörper aus Ovalen: Mitte, halbe Breite, halbe Tiefe je Höhe */
    const loft = (rows: { x: number; y: number; z: number; rx: number; rz: number; c?: RGB }[], nu: number, tilt = 0): void => {
      m.grid(nu, rows.length - 1, true, (u, _v, _i, j) => {
        const a = u * TAU, r = rows[j], f = 1 + 0.05 * sin(a * 3 + j * 0.8 + ph) * min(1, j * 0.3);
        const lx = sin(a) * r.rx * f, lz = cos(a) * r.rz * f;
        return [r.x + lx * cos(tilt), r.y + lx * sin(tilt), r.z + lz];
      }, (u, v) => { const j = Math.round(v * (rows.length - 1)); return mul(rows[j].c ?? C, 0.82 + 0.18 * sin(u * TAU * 3 + j * 0.8 + ph) * sin(u * TAU) + 0.06 * cos(u * TAU)); }, true);
    };
    if (kind === 'trousers') {
      const legs = h * 0.72, hip = h - legs;
      loft([0, 0.12, 0.6, 1].map((t) => ({ x: 0, y: 0.01 - t * hip, z: 0.02 + wind(0, t * hip) * 0.5, rx: (w / 2) * (0.92 + 0.1 * t), rz: 0.04 + 0.05 * t, c: t < 0.1 ? T : C })), 16);
      for (const s of [-1, 1]) {
        loft(Array.from({ length: 8 }, (_, j) => { const t = j / 7, d = hip + t * legs; return { x: s * w * (0.26 + 0.05 * t), y: -d + 0.02, z: 0.02 + wind(s * 0.2, d) * 0.8, rx: w * (0.25 - 0.07 * t) + (t > 0.95 ? 0.006 : 0), rz: 0.085 - 0.03 * t }; }), 12);
      }
      return m.build();
    }
    // Hemd bzw. Kittel: an den Schultern geklammert, Ärmel hängen
    const flare = kind === 'smock' ? 1.45 : 1.08;
    loft(Array.from({ length: 11 }, (_, j) => {
      const t = j / 10, d = t * h, sh = smooth(0, 0.14, t);
      return { x: 0, y: 0.005 - d, z: 0.02 + wind(0, d) * 0.8, rx: (w / 2) * (t < 0.01 ? 0.86 : (0.92 + 0.08 * sh) * (1 + (flare - 1) * t) * (kind === 'smock' ? 1 - 0.14 * exp(-(((t - 0.42) / 0.12) ** 2)) : 1)), rz: 0.02 + 0.085 * sh * (1 + 0.5 * (flare - 1) * t), c: t > 0.97 || (kind === 'smock' && abs(t - 0.4) < 0.03) ? T : C };
    }), 18);
    // Halsausschnitt: dunkles Oval mit Borte
    m.grid(12, 1, true, (u, v) => { const a = u * TAU, r = 1 - v * 0.24; return [sin(a) * w * 0.2 * r, 0.012 - (cos(a) > 0 ? 0.045 : 0.008) * abs(cos(a)) * r, 0.022 + cos(a) * 0.045 * r]; }, (_u, v) => mul(v ? C : T, v ? 0.35 : 1), true);
    for (const s of [-1, 1]) {
      const L = kind === 'smock' ? h * 0.42 : h * 0.62;
      const pts: V3[] = [], rr: number[] = [], n = 7;
      for (let i = 0; i <= n; i++) { const t = i / n; pts.push([s * (w * 0.44 + 0.07 * sin(t * 1.5) + 0.02 * t), -0.055 - t * L, 0.03 + wind(s * 0.4, t * L) * 1.1]); rr.push(0.066 - 0.02 * t + (i === n ? 0.006 : 0)); }
      m.tube(pts, rr, 10, (t) => mul(t > 0.93 ? T : C, 0.84 + 0.14 * sin(t * 19 + ph)));
    }
    return m.build();
  });
}

/** Zeltbahn eines Firstzelts (eine Seite): vom First herab, hängt durch, am Boden mit Saum; `s` = Seite ±1 */
export function tentSideGeo(hw: number, hd: number, h: number, s: number, color: string, trim: string): THREE.BufferGeometry {
  return cached(`tentside:${hw}|${hd}|${h}|${s}|${color}|${trim}`, () => {
    const C = rgb(color), T = rgb(trim), m = new Mesh();
    m.grid(18, 10, false, (u, v) => {
      const z = (u * 2 - 1) * (hd + 0.06), sagZ = 1 - (2 * u - 1) ** 2;
      const belly = sin(v * PI) * (0.05 + 0.05 * sagZ), ridge = (1 - v) * 0.045 * sagZ;
      const x = v * hw - belly * (h / hypot(hw, h)) + 0.01 * sin(z * 9 + v * 3), y = h * (1 - v) - belly * (hw / hypot(hw, h)) * 1.1 - ridge;
      return [s * x, max(0.01, y + 0.012 * sin(z * 6.3) * v), z];
    }, (u, v, p) => {
      const seam = abs(((u * 4 + 0.5) % 1) - 0.5) < 0.03 ? 0.78 : 1;
      return mul(v > 0.9 ? T : C, seam * (0.86 + 0.12 * (1 - v) + 0.05 * sin(p[2] * 9 + v * 6)));
    }, s < 0);
    return m.build();
  });
}

/** Giebeltuch eines Zelts: geschlossen (Rückseite) oder als seitlich gerafftes Eingangstuch (`flap` ±1) */
export function tentEndGeo(hw: number, h: number, flap: -1 | 0 | 1, color: string): THREE.BufferGeometry {
  return cached(`tentend:${hw}|${h}|${flap}|${color}`, () => {
    const C = rgb(color), m = new Mesh();
    if (!flap) {
      m.grid(12, 8, false, (u, v) => { const x = (u * 2 - 1) * hw * v; return [x, h * (1 - v), 0.03 * sin(v * PI) * cos(x * 2) + 0.008 * sin(x * 14)]; }, (u, v) => mul(C, 0.8 + 0.12 * v + 0.05 * sin(u * 40)));
      return m.build();
    }
    // zurückgeschlagen und auf halber Höhe zur Seite gebunden
    m.grid(10, 12, false, (u, v) => {
      const outer = hw * v, tie = exp(-(((v - 0.6) / 0.16) ** 2)), inner = outer * (0.12 + 0.6 * tie + (v > 0.6 ? 0.42 * (1 - tie) : 0));
      const x = inner + (outer - inner) * u;
      return [flap * x, max(0.01, h * (1 - v)), 0.02 + 0.035 * sin(u * 13 + v * 2) * v + 0.05 * tie * (1 - u)];
    }, (u, v) => mul(C, (abs(v - 0.6) < 0.05 ? 0.55 : 1) * (0.84 + 0.14 * sin(u * 13 + v * 2))), flap < 0);
    return m.build();
  });
}

// ───────────────────────────── Holz ─────────────────────────────

/** Holzscheit längs Z, Länge 1, Radius 1: 0 = rund, 1 = halbiert, 2 = geviertelt; Rinde außen, helles Holz an Bruch und Stirn */
export function billetGeo(cut: 0 | 1 | 2, seed: number): THREE.BufferGeometry {
  return cached(`billet:${cut}|${seed}`, () => {
    const rnd = mulberry32(seed * 71 + cut * 7 + 3), m = new Mesh();
    const bark = rgb(['#6e563f', '#7c6a56', '#5c4936'][seed % 3], 0.9 + rnd() * 0.2), wood = rgb('#c8a270', 0.9 + rnd() * 0.18), core = rgb('#a87c4c');
    const sweep = cut === 0 ? TAU : cut === 1 ? PI : PI / 2, n = cut === 0 ? 9 : cut === 1 ? 6 : 4, ph = rnd() * 6;
    // Querschnitt um die Mitte des Scheits, damit Stapel dicht liegen
    const off: [number, number] = cut === 0 ? [0, 0] : cut === 1 ? [0, -0.4] : [-0.48, -0.48];
    const rim = (i: number, z: number): [number, number] => { const a = (i / n) * sweep, r = 1 + 0.09 * sin(a * 3 + ph) + 0.05 * sin(a * 7 + z * 3 + ph); return [cos(a) * r + off[0], sin(a) * r + off[1]]; };
    m.grid(n, 1, cut === 0, (_u, _v, i, j) => { const [x, y] = rim(i, j); return [x, y, j - 0.5]; }, (u, v) => mul(bark, 0.85 + 0.25 * sin(u * 31 + v * 3 + ph) ** 2), false);
    if (cut) for (const e of [0, 1]) {
      // Spaltflächen
      const [ex, ey] = rim(e ? n : 0, 0);
      m.grid(1, 2, false, (u, _v, _i, j) => [off[0] + (ex - off[0]) * u, off[1] + (ey - off[1]) * u + (u > 0 && j === 1 ? 0.05 : 0), j / 2 - 0.5], (u) => mul(wood, 0.95 - 0.12 * u), e === 0);
    }
    for (const s of [-1, 1]) {
      const c = m.vert([off[0], off[1], s * 0.5], cut === 0 ? core : mul(core, 1.05));
      const mid: number[] = [], out: number[] = [], cols = cut === 0 ? n : n + 1;
      for (let i = 0; i < cols; i++) {
        const [x, y] = rim(i, s > 0 ? 1 : 0);
        mid.push(m.vert([off[0] + (x - off[0]) * 0.86, off[1] + (y - off[1]) * 0.86, s * 0.5], wood));
        out.push(m.vert([x, y, s * 0.5], bark));
      }
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % cols;
        m.face(c, mid[i], mid[j], s < 0);
        m.face(mid[i], out[i], out[j], s < 0);
        m.face(mid[i], out[j], mid[j], s < 0);
      }
    }
    return m.build();
  });
}

/** dicker Stamm längs Z, Länge 1, Radius 1 (Hackklotz, Sitzstamm): rissige Borke, Jahresringe an den Stirnseiten */
export function logGeo(seed: number, long = 6): THREE.BufferGeometry {
  return cached(`log:${seed}|${long}`, () => {
    const m = new Mesh(), n = 30, ph = seed * 2.1, B = rgb('#75604a'), D = rgb('#3c2e22'), W = rgb('#cfa874'), R = rgb('#9a6e40'), moss = rgb('#6a7a40');
    const furrow = (a: number, t: number): number => max(0, sin(a * 11 + 1.6 * sin(t * 9 + a * 2 + ph))) ** 0.6 * (0.7 + 0.3 * sin(t * 17 + a * 5));
    const rim = (u: number, t: number): number => { const a = u * TAU; return (1 + 0.05 * sin(a * 2 + ph) + 0.03 * sin(a * 5 + t * 3)) * (0.955 + 0.05 * furrow(a, t)) * (1 - 0.03 * (exp(-t * 30) + exp(-(1 - t) * 30))); };
    m.grid(n, long, true, (u, _v, _i, j) => { const t = j / long, a = u * TAU, r = rim(u, t); return [cos(a) * r, sin(a) * r, t - 0.5]; }, (u, v) => mixc(mixc(D, B, furrow(u * TAU, v)), moss, 0.35 * smooth(0.5, 1, sin(u * TAU + ph) * sin(v * 5 + ph))));
    const rings = [1, 0.94, 0.925, 0.8, 0.78, 0.62, 0.6, 0.42, 0.4, 0.2, 0.18, 0];
    for (const s of [-1, 1]) m.grid(n, rings.length - 1, true, (u, _v, _i, j) => { const a = u * TAU, t = s > 0 ? 1 : 0, r = rim(u, t) * rings[j]; return [cos(a) * r, sin(a) * r, s * (0.5 + (j > 1 ? 0.004 : 0))]; }, (u, v) => { const j = Math.round(v * (rings.length - 1)), crack = exp(-((((u + 0.07 * seed) % 1) - 0.3) / 0.008 * ((((u + 0.07 * seed) % 1) - 0.3) / 0.008))) * smooth(1, 0.5, 1 - v); return j < 2 ? D : mixc(mul(j % 2 ? W : mixc(W, R, 0.55), 0.94 + 0.06 * sin(u * 30)), D, crack * 0.7); }, s < 0);
    return m.build();
  });
}

/** Zaunlatte: Breite w, Höhe h bis zur Schulter, Spitze darüber, Dicke d; leicht krumm */
export function picketGeo(w: number, h: number, d: number, seed: number): THREE.BufferGeometry {
  return cached(`picket:${w}|${h}|${d}|${seed}`, () => {
    const rnd = mulberry32(seed * 19 + 1), m = new Mesh(), C = rgb('#c8a878', 0.86 + rnd() * 0.24), top = h + 0.06 + rnd() * 0.02, bend = (rnd() - 0.5) * 0.02, tw = (rnd() - 0.5) * 0.01;
    const o: [number, number][] = [[-w / 2, 0], [w / 2, 0], [w / 2 + tw, h], [bend * 0.3, top], [-w / 2 + tw, h]];
    const c = (y: number): RGB => mul(C, 0.62 + 0.38 * smooth(0, 0.35, y) + 0.06 * smooth(h - 0.1, top, y));
    const ring = (z: number, inset: number): number[] => o.map(([x, y]) => m.vert([x * (1 - inset * 2 / w), y - (y > h * 0.9 ? inset * 0.7 : 0), z], c(y)));
    const tri = (q: number[], flip: boolean): void => { m.face(q[0], q[1], q[2], flip); m.face(q[0], q[2], q[4], flip); m.face(q[4], q[2], q[3], flip); };
    const b = min(0.006, d * 0.3), F = ring(d / 2, b), f1 = ring(d / 2 - b, 0), b1 = ring(-d / 2 + b, 0), B = ring(-d / 2, b);
    tri(F, false);
    tri(B, true);
    for (const [p, q] of [[F, f1], [f1, b1], [b1, B]]) for (let i = 0; i < 5; i++) { const j = (i + 1) % 5; if (i === 0) continue; m.face(p[i], q[i], q[j]); m.face(p[i], q[j], p[j]); }
    return m.build();
  });
}

/** Rundholz (Pfahl, Stange, Astgabel) zwischen Punkten mit Astknoten; Enden mit hellem Hirnholz */
export function poleGeo(pts: V3[], r0: number, r1: number, seed: number, color = '#7a6248', seg = 7): THREE.BufferGeometry {
  return cached(`pole:${pts.join(';')}|${r0}|${r1}|${seed}|${color}|${seg}`, () => {
    const rnd = mulberry32(seed * 41 + 9), C = rgb(color), m = new Mesh(), end = rgb('#c2a276'), ph = rnd() * 6;
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), n = max(3, (pts.length - 1) * 3);
    const at: V3[] = [], rr: number[] = [];
    const knots = [rnd() * 0.8 + 0.1, rnd() * 0.8 + 0.1];
    for (let i = 0; i <= n; i++) {
      const t = i / n, v = curve.getPoint(t);
      at.push([v.x, v.y, v.z]);
      rr.push((r0 + (r1 - r0) * t) * (1 + 0.05 * sin(t * 13 + ph) + 0.13 * max(...knots.map((k) => exp(-(((t - k) / 0.05) ** 2))))));
    }
    m.tube(at, rr, seg, (t) => mul(C, 0.86 + 0.2 * sin(t * 23 + ph) * sin(t * 7) + 0.06));
    for (const e of [0, n]) { const c = m.vert(at[e], end), base = e * seg, ring = Array.from({ length: seg }, (_, i) => m.vert([m.pos[(base + i) * 3], m.pos[(base + i) * 3 + 1], m.pos[(base + i) * 3 + 2]], mul(end, 0.8))); for (let i = 0; i < seg; i++) m.face(c, ring[(i + 1) % seg], ring[i], e === n); }
    return m.build();
  });
}

/** Pfeilförmiges Wegweiserbrett (Spitze nach +Z, Mitte bei z = 0,5); UV für die Beschriftung auf beiden Seiten */
export function arrowBoardGeo(): THREE.BufferGeometry {
  return cached('arrowboard', () => {
    const o: [number, number][] = [[0.06, -0.11], [0.88, -0.112], [1.03, 0.0], [0.88, 0.115], [0.06, 0.11], [0.085, 0.02]];
    const s = new THREE.Shape(o.map(([z, y]) => new THREE.Vector2(z, y)));
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.032, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 1 });
    g.translate(0, 0, -0.016);
    const p = g.getAttribute('position'), nor = g.getAttribute('normal'), uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      const u = (p.getX(i) - 0.05) / 0.95;
      // Rückseite spiegeln, damit die Schrift lesbar bleibt
      uv.set([nor.getZ(i) >= 0 ? u : 1 - u, (p.getY(i) + 0.12) / 0.24], i * 2);
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    // Brettebene xy → yz
    g.rotateY(-PI / 2);
    return g;
  });
}

// ───────────────────────────── Heu und Stroh ─────────────────────────────

/** einzelner Halm als schmales Dreieck */
function straw(m: Mesh, p: V3, d: V3, len: number, w: number, c: RGB): void {
  const l = hypot(d[0], d[1], d[2]) || 1, D: V3 = [(d[0] / l) * len, (d[1] / l) * len, (d[2] / l) * len];
  let S: V3 = [-D[2], 0, D[0]];
  const sl = hypot(S[0], S[1], S[2]);
  S = sl < 1e-4 ? [w, 0, 0] : [(S[0] / sl) * w, 0, (S[2] / sl) * w];
  m.tri([p[0] - S[0], p[1], p[2] - S[2]], [p[0] + S[0], p[1], p[2] + S[2]], [p[0] + D[0], p[1] + D[1], p[2] + D[2]], mul(c, 0.8), mul(c, 0.8), c);
}

/** Strohballen 1,1 × 0,5 × 0,6 (Unterkante y = 0): gerundet, in zwei Schnüre gedrückt, mit abstehenden Halmen */
export function baleGeo(seed: number): THREE.BufferGeometry {
  return cached(`bale:${seed}`, () => {
    const rnd = mulberry32(seed * 91 + 17), m = new Mesh(), C = rgb('#dcc078', 0.92 + rnd() * 0.12), hx = 0.55, hy = 0.25, hz = 0.3, ph = rnd() * 6;
    const tie = (x: number): number => exp(-(((abs(x) - 0.28) / 0.028) ** 2));
    const surf = (x: number, a: number): V3 => {
      const e = 1 - 0.13 * smooth(0.86, 1, abs(x) / hx), ca = cos(a), sa = sin(a);
      const k = (abs(ca) ** 6 + abs(sa) ** 6) ** (-1 / 6) * e * (1 - 0.075 * tie(x)) * (1 + 0.018 * sin(a * 5 + x * 11 + ph) + 0.014 * sin(x * 31 + a * 3));
      return [x, hy + sa * k * hy, ca * k * hz];
    };
    m.grid(20, 22, true, (u, v) => surf((v * 2 - 1) * hx, u * TAU), (u, v, p) => mul(C, (0.72 + 0.3 * smooth(0, 0.5, p[1])) * (0.88 + 0.16 * sin(p[0] * 47 + p[1] * 90 + p[2] * 60)) * (1 - 0.3 * tie((v * 2 - 1) * hx))), true);
    for (const s of [-1, 1]) m.grid(20, 2, true, (u, v) => { const q = surf(s * hx, u * TAU), f = 1 - v; return [q[0] + s * 0.02 * sin(v * 1.6), hy + (q[1] - hy) * f, q[2] * f]; }, (u, v) => mul(C, 0.78 + 0.2 * sin(u * 60 + v * 20)), s > 0);
    // Schnüre
    for (const s of [-0.28, 0.28]) {
      const pts: V3[] = [];
      for (let i = 0; i <= 20; i++) { const q = surf(s, (i / 20) * TAU); pts.push([s + 0.004 * sin(i * 2), q[1] + (q[1] - hy) * 0.02, q[2] * 1.02]); }
      m.tube(pts, 0.007, 4, rgb('#8a6838'));
    }
    for (let i = 0; i < 70; i++) {
      const x = (rnd() * 2 - 1) * hx, q = surf(x, rnd() * TAU), out: V3 = [(rnd() - 0.5) * 2.4, (q[1] - hy) * 2 + rnd() * 0.3, q[2] * 1.6];
      straw(m, q, out, 0.05 + rnd() * 0.07, 0.0035, mul(C, 0.85 + rnd() * 0.35));
    }
    return m.build();
  });
}

/** Heuhaufen (Radius ≈ 1,05, Höhe ≈ 1,7) mit hängenden Halmlagen */
export function haystackGeo(seed: number): THREE.BufferGeometry {
  return cached(`haystack:${seed}`, () => {
    const rnd = mulberry32(seed * 57 + 29), m = new Mesh(), C = rgb('#d8bc6c'), ph = rnd() * 6;
    const prof = smoothProfile([[1.14, 0], [1.1, 0.18], [1.04, 0.5], [0.94, 0.85], [0.72, 1.2], [0.42, 1.5], [0.17, 1.66], [0, 1.7]], 2);
    const R = (a: number, y: number): number => 1 + 0.045 * sin(a * 3 + ph) + 0.03 * sin(a * 7 + y * 4 + ph) + 0.02 * sin(a * 17 + y * 9);
    m.grid(28, prof.length - 1, true, (u, _v, _i, j) => { const a = u * TAU, [r, y] = prof[j], k = r * R(a, y); return [k * sin(a), y - 0.03 + 0.03 * sin(a * 9 + y * 6), k * cos(a)]; }, (u, _v, p) => mul(C, (0.62 + 0.36 * smooth(0, 1.1, p[1])) * (0.9 + 0.14 * sin(u * TAU * 23 + p[1] * 31))));
    for (let i = 0; i < 260; i++) {
      const a = rnd() * TAU, f = rnd() * (prof.length - 1), j = Math.floor(f), [r0, y0] = prof[j], [r1, y1] = prof[min(prof.length - 1, j + 1)];
      const r = (r0 + (r1 - r0) * (f - j)) * R(a, y0) * 1.004, y = y0 + (y1 - y0) * (f - j), b = a + (rnd() - 0.5) * 0.6;
      straw(m, [r * sin(a), y, r * cos(a)], [sin(b) * 0.55, -0.55 - rnd() * 0.6, cos(b) * 0.55], 0.1 + rnd() * 0.16, 0.006, mul(C, 0.75 + rnd() * 0.5));
    }
    return m.build();
  });
}

/** loses Heu am Boden: Radius ≈ 1 (Höhe 0,06), innen dicht, außen einzelne Halme */
export function strawLitterGeo(seed: number): THREE.BufferGeometry {
  return cached(`litter:${seed}`, () => {
    const rnd = mulberry32(seed * 23 + 5), m = new Mesh(), C = rgb('#d0b468');
    m.grid(20, 3, true, (u, v) => { const a = u * TAU, r = (1 - v) * (0.42 + 0.07 * sin(a * 2 + seed) + 0.05 * sin(a * 3 + 1)); return [r * sin(a), 0.045 * sin(v * 1.57) - 0.012, r * cos(a)]; }, (u, v) => mul(C, 0.62 + 0.2 * v + 0.1 * sin(u * 90)));
    for (let i = 0; i < 230; i++) {
      const a = rnd() * TAU, r = rnd() ** 0.75 * 0.98, b = rnd() * TAU, y = 0.008 + 0.034 * max(0, 1 - r * 1.6) + rnd() * 0.012;
      const len = 0.12 + rnd() * 0.16, w = 0.0055, c = mul(C, 0.72 + rnd() * 0.5), dx = sin(b), dz = cos(b), p: V3 = [r * sin(a) - dx * len / 2, y, r * cos(a) - dz * len / 2], q: V3 = [p[0] + dx * len, y + (rnd() - 0.35) * 0.05, p[2] + dz * len];
      m.tri([p[0] - dz * w, p[1], p[2] + dx * w], [p[0] + dz * w, p[1], p[2] - dx * w], q, c);
      m.tri([p[0] + dz * w, p[1], p[2] - dx * w], [q[0] + dz * w, q[1], q[2] - dx * w], q, c);
    }
    return m.build();
  });
}

/** Bienenkorb aus Strohwülsten (Radius 0,29, Höhe 0,56), Flugloch nach +Z */
export function skepGeo(): THREE.BufferGeometry {
  return cached('skep', () => {
    const m = new Mesh(), C = rgb('#d4ae60'), cord = rgb('#8a6630'), coils = 11, nu = 22, per = 4;
    const env = (t: number): [number, number] => { const a = t * 1.52; return [0.285 * cos(a) ** 0.62 + 0.012 * sin(t * 3), 0.53 * sin(a) / sin(1.52)]; };
    m.grid(nu, coils * per, true, (u, v) => {
      // Wulst steigt als Spirale
      const s = v * coils + u - 0.5, f = s - Math.floor(s), t = min(1, max(0, s / coils)), [r, y] = env(t);
      const bulge = 0.016 * sqrt(max(0, 1 - (2 * f - 1) ** 2)) - 0.005, a = u * TAU, door = exp(-(((a > PI ? a - TAU : a) / 0.2) ** 4)) * smooth(0.13, 0.1, y) * smooth(0.0, 0.02, y);
      const k = max(0.001, (r + bulge) * (1 - 0.12 * door));
      return [k * sin(a), y, k * cos(a)];
    }, (u, v, p) => {
      const s = v * coils + u - 0.5, f = s - Math.floor(s), a = u * TAU, da = a > PI ? a - TAU : a;
      if (abs(da) < 0.24 && p[1] > 0.012 && p[1] < 0.105) return rgb('#1a120a');
      const stitch = sin(a * nu * 1.5 + Math.floor(s) * 1.2) > 0.55 ? 1 : 0;
      return mixc(mul(C, (0.52 + 0.52 * sqrt(max(0, 1 - (2 * f - 1) ** 2))) * (0.92 + 0.1 * sin(a * 13 + s * 5))), cord, stitch * 0.55);
    });
    return m.build();
  });
}

// ───────────────────────────── Stein und Erde ─────────────────────────────

export type Headstone = 'round' | 'cross' | 'broken' | 'tablet';

/** Grabstein, Fuß bei y = −0,1, Schauseite +Z (ebene Fläche bei z = d/2); verwittert, oben bemoost */
export function headstoneGeo(kind: Headstone, tone: string): THREE.BufferGeometry {
  return cached(`headstone:${kind}|${tone}`, () => {
    const s = new THREE.Shape();
    let d = 0.16;
    if (kind === 'round') {
      s.moveTo(-0.3, -0.1); s.lineTo(0.3, -0.1); s.lineTo(0.29, 0.58); s.lineTo(0.245, 0.6); s.absarc(0, 0.6, 0.245, 0, PI, false); s.lineTo(-0.29, 0.58);
    } else if (kind === 'tablet') {
      d = 0.2;
      s.moveTo(-0.44, 0.08); s.lineTo(0.44, 0.08); s.lineTo(0.42, 1.08); s.quadraticCurveTo(0.42, 1.17, 0.33, 1.17); s.quadraticCurveTo(0.31, 1.52, 0, 1.56); s.quadraticCurveTo(-0.31, 1.52, -0.33, 1.17); s.quadraticCurveTo(-0.42, 1.17, -0.42, 1.08);
    } else if (kind === 'broken') {
      d = 0.14;
      s.moveTo(-0.28, -0.15); s.lineTo(0.28, -0.15); s.lineTo(0.27, 0.3); s.lineTo(0.17, 0.36); s.lineTo(0.1, 0.31); s.lineTo(-0.02, 0.45); s.lineTo(-0.12, 0.42); s.lineTo(-0.2, 0.52); s.lineTo(-0.27, 0.5);
    } else {
      // Radkreuz: Schaft, geschweifte Arme; der Ring kommt als eigenes Teil dazu
      const w = 0.075;
      s.moveTo(-0.11, 0.08); s.lineTo(0.11, 0.08); s.lineTo(w, 0.7); s.quadraticCurveTo(w, 0.755, 0.14, 0.76); s.lineTo(0.31, 0.735); s.lineTo(0.31, 0.915); s.lineTo(0.14, 0.89); s.quadraticCurveTo(w, 0.895, w, 0.96); s.lineTo(0.095, 1.2); s.lineTo(-0.095, 1.2);
      s.lineTo(-w, 0.96); s.quadraticCurveTo(-w, 0.895, -0.14, 0.89); s.lineTo(-0.31, 0.915); s.lineTo(-0.31, 0.735); s.lineTo(-0.14, 0.76); s.quadraticCurveTo(-w, 0.755, -w, 0.7);
      d = 0.13;
    }
    s.closePath();
    const b = kind === 'broken' ? 0.012 : 0.018;
    const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 2, curveSegments: 10 });
    g.translate(0, 0, -d / 2 + b);
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), col = new Float32Array(p.count * 3), base = rgb(tone), moss = rgb('#7a8a50'), lichen = rgb('#c8b878');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), up = n.getY(i);
      let c = mul(base, 0.66 + 0.34 * smooth(-0.05, 0.4, y));
      const streak = 0.5 + 0.5 * sin(x * 29 + z * 7) * sin(x * 13 + 2);
      c = mul(c, 0.94 + 0.08 * streak);
      c = mixc(c, moss, smooth(0.25, 0.9, up) * 0.75 + 0.35 * smooth(0.18, -0.02, y) * streak);
      c = mixc(c, lichen, 0.3 * smooth(0.75, 1, sin(x * 17 + y * 11 + 1) * sin(y * 23 + x * 5)));
      col.set(c, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  });
}

/** Ring des Radkreuzes (Mitte im Ursprung, Achse Z) */
export function wheelCrossRing(tone: string): THREE.BufferGeometry {
  return cached(`crossring:${tone}`, () => {
    const C = rgb(tone), m = new Mesh(), sec: [number, number][] = [[0.165, -0.035], [0.215, -0.035], [0.222, 0], [0.215, 0.035], [0.165, 0.035], [0.158, 0]];
    m.grid(28, 6, true, (u, _v, _i, j) => { const a = u * TAU, [r, z] = sec[j % 6]; return [r * cos(a), r * sin(a), z]; }, (u, v) => mul(C, 0.82 + 0.16 * sin(u * TAU) + 0.04 * sin(v * 6)));
    return m.build();
  });
}

/** Erdhügel mit Grasnarbe: halbe Breite w, halbe Länge l, Höhe h; Rand läuft unter die Erde aus; `grass` = Anteil Bewuchs */
export function moundGeo(w: number, l: number, h: number, grass: number, seed: number): THREE.BufferGeometry {
  return cached(`mound:${w}|${l}|${h}|${grass}|${seed}`, () => {
    const rnd = mulberry32(seed * 37 + 3), m = new Mesh(), G = rgb('#4a6430'), G2 = rgb('#6d8440'), E = rgb('#54422f'), ph = rnd() * 6;
    const bump = (x: number, z: number): number => 0.5 + 0.25 * sin(x * 9 + ph) * sin(z * 7 + ph * 2) + 0.25 * sin(x * 23 + z * 11 + ph) * sin(z * 19 - x * 5);
    const at = (u: number, v: number): V3 => {
      const a = u * TAU, r = (1 - v) * (1 + 0.05 * sin(a * 2 + ph) + 0.04 * sin(a * 3 + ph) + 0.025 * sin(a * 7)), ca = cos(a), sa = sin(a), k = (abs(ca) ** 2.6 + abs(sa) ** 2.6) ** (-1 / 2.6);
      const x = sa * k * r * w, z = ca * k * r * l, q = min(1, r);
      return [x, h * (1 - q * q) ** 1.15 * (0.8 + 0.35 * bump(x, z)) - 0.045 * smooth(0.8, 1, q), z];
    };
    m.grid(28, 8, true, at, (_u, v, p) => { const b = bump(p[0] * 1.7, p[2] * 1.3); return mul(mixc(E, mixc(G, G2, b), smooth(1 - grass - 0.25, 1 - grass + 0.15, b * (0.55 + 0.45 * v) + 0.2 * v)), 0.7 + 0.3 * b); });
    // Grasnarbe: Halme über den ganzen Hügel, am Rand dichter – verdeckt den Übergang zum Boden
    const blades = Math.round((h > 0.08 ? 620 : 420) * grass * sqrt(w * l) + 30);
    for (let i = 0; i < blades; i++) {
      const u = rnd(), rim = i % 2 === 0, v = rim ? 0.01 + rnd() * 0.16 : 1 - sqrt(rnd()) * 0.92;
      if (!rim && h <= 0.05) continue;
      const p = at(u, v), a = rnd() * TAU, len = (0.05 + rnd() * 0.075) * (rim ? 1.3 : 0.85), c = mul(mixc(G, G2, rnd()), 0.85 + rnd() * 0.55), bw = 0.004 + rnd() * 0.0035;
      const dx = cos(a), dz = sin(a), lean = 0.3 + rnd() * 0.6, y0 = max(-0.03, p[1] - 0.015), dark = mul(c, 0.62);
      tri2(m, [p[0] - dz * bw, y0, p[2] + dx * bw], [p[0] + dz * bw, y0, p[2] - dx * bw], [p[0] + dx * len * lean, p[1] + len, p[2] + dz * len * lean], dark, dark, c);
    }
    return m.build();
  });
}

/** Quaderring (Brunnen): einzeln gesetzte, gewölbte Steine; Radius innen/außen, Höhe, Lagen */
export function ringWallGeo(ri: number, ro: number, h: number, rows: number, n: number, tone: string, seed: number): THREE.BufferGeometry {
  return cached(`ringwall:${ri}|${ro}|${h}|${rows}|${n}|${tone}|${seed}`, () => {
    const rnd = mulberry32(seed * 47 + 11), C = rgb(tone), m = new Mesh(), moss = rgb('#71834a'), rh = h / rows;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * 0.5 + rnd() * 0.2;
      const cuts = Array.from({ length: n }, (_, i) => i + off + (rnd() - 0.5) * 0.28);
      for (let i = 0; i < n; i++) {
        const a0 = (cuts[i] / n) * TAU, a1 = ((i + 1 < n ? cuts[i + 1] : cuts[0] + n) / n) * TAU, g = 0.008 / ro, y0 = r * rh + 0.004, y1 = (r + 1) * rh - 0.004;
        const c = mixc(mul(C, 0.78 + rnd() * 0.34), moss, (r === 0 ? 0.4 : 0.12) * rnd()), out = 0.012 + rnd() * 0.022;
        // gewölbte Außenfläche, Fase ringsum
        m.grid(4, 4, false, (u, v) => {
          const e = sqrt(min(1, 6 * min(u, 1 - u))) * sqrt(min(1, 6 * min(v, 1 - v))), a = a0 + g + (a1 - a0 - 2 * g) * u, q = ro - 0.022 + (0.022 + out) * e;
          return [q * sin(a), y0 + (y1 - y0) * v, q * cos(a)];
        }, (u, v) => mul(c, min(u, 1 - u) < 0.01 || min(v, 1 - v) < 0.01 ? 0.42 : 0.96 + 0.08 * v));
        m.grid(2, 1, false, (u, v) => { const a = a0 + g + (a1 - a0 - 2 * g) * u; return [ri * sin(a), y1 - (y1 - y0) * v, ri * cos(a)]; }, () => mul(c, 0.55 + 0.1 * r));
      }
    }
    // Mörtelkern hinter den Fugen, beidseitig
    m.grid(n * 2, 1, true, (u, v) => { const a = u * TAU, q = ri + 0.012; return [q * sin(a), v * h, q * cos(a)]; }, () => mul(C, 0.3), true);
    m.grid(n * 2, 1, true, (u, v) => { const a = u * TAU, q = ro - 0.024; return [q * sin(a), v * h, q * cos(a)]; }, () => mul(C, 0.36));
    return m.build();
  });
}

// ───────────────────────────── Pflanzen ─────────────────────────────

export type Bloom = 'daisy' | 'tulip' | 'lupin' | 'marigold' | 'bluebell' | 'poppy';
export const BLOOMS: readonly Bloom[] = ['daisy', 'tulip', 'lupin', 'marigold', 'bluebell', 'poppy'];

/** Blumenhorst (Höhe ≈ 0,25–0,5): Blattrosette und mehrere Stiele mit ausgeformten Blüten */
export function bloomGeo(kind: Bloom, seed: number): THREE.BufferGeometry {
  return cached(`bloom:${kind}|${seed}`, () => {
    const rnd = mulberry32(seed * 131 + kind.length * 17), m = new Mesh();
    const G = rgb('#4f7a34', 0.9 + rnd() * 0.2), up = new THREE.Vector3(), dir = new THREE.Vector3();
    const [h0, stems] = ({ daisy: [0.26, 5], tulip: [0.32, 4], lupin: [0.46, 3], marigold: [0.24, 5], bluebell: [0.3, 4], poppy: [0.38, 4] } as Record<Bloom, [number, number]>)[kind];
    const heads: Record<Bloom, string[]> = { daisy: ['#f0ece0'], tulip: ['#c8323a', '#e0b030', '#c85a8a'], lupin: ['#6a42c4', '#cc4f92', '#4456cc'], marigold: ['#e88a20', '#e8b828'], bluebell: ['#5a6cc8', '#7a7ad8'], poppy: ['#d03a28'] };
    const P = rgb(heads[kind][seed % heads[kind].length]), heart = rgb(kind === 'poppy' ? '#1c1614' : '#d8a428');
    // Blätter
    const nl = kind === 'tulip' ? 6 : 11, ll = kind === 'tulip' ? 0.24 : kind === 'lupin' ? 0.17 : 0.13, lw = kind === 'tulip' ? 0.03 : 0.036;
    for (let i = 0; i < nl; i++) {
      const a = i * 2.4 + rnd(), t = 0.7 + rnd() * 0.5;
      dir.set(cos(a), kind === 'tulip' ? 1.6 : 0.55 + rnd() * 0.5, sin(a)).normalize();
      up.set(-cos(a) * 0.5, 1, -sin(a) * 0.5);
      leaf(m, [cos(a) * 0.02, 0, sin(a) * 0.02], dir.clone(), up.clone(), ll * t, lw, mul(G, 0.7 + rnd() * 0.5));
    }
    /** Blütenblätter im Kranz: Länge, Breite, Öffnung (0 = steil, 1 = flach) */
    const crown = (c: V3, n: number, len: number, wide: number, open: number, col: RGB, twist = 0): void => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + twist, dx = cos(a), dz = sin(a), k = col, el = 1 - open;
        const mid: V3 = [c[0] + dx * len * (0.35 + 0.25 * open), c[1] + len * (0.5 * el + 0.12), c[2] + dz * len * (0.35 + 0.25 * open)];
        const tip: V3 = [c[0] + dx * len * (0.3 + 0.7 * open), c[1] + len * el, c[2] + dz * len * (0.3 + 0.7 * open)];
        const sx = -dz * wide, sz = dx * wide, sh = 0.86 + 0.14 * ((i * 3) % 4) / 3;
        m.tri(c, [mid[0] + sx, mid[1], mid[2] + sz], tip, mul(k, 0.62), mul(k, sh), mul(k, 1.08 * sh));
        m.tri(c, tip, [mid[0] - sx, mid[1], mid[2] - sz], mul(k, 0.62), mul(k, 1.08 * sh), mul(k, sh * 0.94));
      }
    };
    for (let s = 0; s < stems; s++) {
      const a = s * 2.4 + rnd(), q = 0.03 + 0.055 * sqrt(s / stems), h = h0 * (0.8 + rnd() * 0.35), lean = 0.05 + rnd() * 0.05;
      const top: V3 = [cos(a) * (q + lean), h, sin(a) * (q + lean)];
      m.tube([[cos(a) * q * 0.4, 0, sin(a) * q * 0.4], [cos(a) * (q + lean * 0.3), h * 0.5, sin(a) * (q + lean * 0.3)], top], [0.0045, 0.0038, 0.003], 3, mul(G, 0.9));
      if (kind === 'daisy') { crown(top, 9, 0.034, 0.0065, 0.92, P, rnd()); m.grid(6, 1, true, (u, v) => { const b = u * TAU, r = 0.012 * (1 - v); return [top[0] + r * cos(b), top[1] + 0.004 + 0.007 * v, top[2] + r * sin(b)]; }, () => heart, true); }
      else if (kind === 'marigold') { crown(top, 9, 0.033, 0.009, 0.85, P, 0); crown([top[0], top[1] + 0.004, top[2]], 7, 0.024, 0.008, 0.6, mul(P, 1.12), 0.3); crown([top[0], top[1] + 0.007, top[2]], 5, 0.014, 0.006, 0.35, mul(P, 0.85), 0.1); }
      else if (kind === 'poppy') { crown(top, 4, 0.052, 0.034, 0.7, P, rnd()); crown([top[0], top[1] + 0.004, top[2]], 6, 0.016, 0.006, 0.7, heart, 0); }
      else if (kind === 'tulip') { crown(top, 3, 0.062, 0.022, 0.12, P, 0); crown(top, 3, 0.06, 0.022, 0.18, mul(P, 0.9), 1.05); }
      else if (kind === 'bluebell') for (let j = 0; j < 5; j++) { const y = h * (0.6 + 0.1 * j), b = a + j * 1.9, r = 0.024; crown([top[0] * (0.7 + 0.07 * j) + cos(b) * r, y, top[2] * (0.7 + 0.07 * j) + sin(b) * r], 5, -0.024, 0.007, 0.45, P, j); }
      else for (let j = 0; j < 11; j++) { const t = j / 11, y = h * (0.45 + 0.55 * t); crown([top[0] * (0.62 + 0.38 * t), y, top[2] * (0.62 + 0.38 * t)], 6, 0.036 * (1.15 - t * 0.75), 0.014 * (1.1 - 0.6 * t), 0.62, mixc(P, rgb('#f0e0f0'), 0.25 * (1 - t)), j * 0.7); }
    }
    return m.build();
  });
}

// ───────────────────────────── Tiere als Beiwerk ─────────────────────────────

/** Krähe, sitzt bei y = 0, blickt nach +Z */
export function crowGeo(): THREE.BufferGeometry {
  return cached('crow', () => {
    const m = new Mesh(), C = rgb('#1c1d24'), sheen = rgb('#39425c');
    const body: [number, number, number, number][] = [[-0.21, 0.05, 0.003, 0.004], [-0.13, 0.058, 0.02, 0.014], [-0.07, 0.066, 0.042, 0.04], [0, 0.08, 0.052, 0.054], [0.055, 0.11, 0.045, 0.05], [0.085, 0.145, 0.034, 0.037], [0.11, 0.165, 0.031, 0.031], [0.138, 0.165, 0.018, 0.019], [0.15, 0.162, 0.008, 0.01]];
    m.grid(10, body.length - 1, true, (u, _v, _i, j) => { const a = u * TAU, [z, y, rx, ry] = body[j]; return [sin(a) * rx, y + cos(a) * ry, z]; }, (u, v) => mixc(C, sheen, 0.5 * max(0, cos(u * TAU)) * (0.5 + 0.5 * sin(v * 40))), true);
    m.tube([[0, 0.162, 0.146], [0, 0.158, 0.175], [0, 0.148, 0.2]], [0.01, 0.0075, 0.001], 6, rgb('#2c2c30'));
    for (const s of [-1, 1]) {
      m.grid(6, 3, false, (u, v) => { const z = 0.05 - u * 0.24, y = 0.115 - v * 0.06 - u * 0.035; return [s * (0.05 * (1 - u * 0.75) + 0.008 * sin(v * 3)), y, z]; }, (u, v) => mul(mixc(C, sheen, 0.35 * (1 - v)), 0.75 + 0.35 * ((Math.round(u * 6) + Math.round(v * 3)) % 2)), s > 0);
      m.tube([[s * 0.018, 0.035, 0.01], [s * 0.02, 0.0, 0.02]], 0.004, 4, rgb('#26262a'));
      m.tri([s * 0.0268, 0.178, 0.116], [s * 0.0268, 0.172, 0.122], [s * 0.0275, 0.171, 0.113], rgb('#d8d2c0'));
    }
    return m.build();
  });
}

// ───────────────────────────── Boot und Fischerei ─────────────────────────────

/** Bootsrumpf im Klinkerbau (Länge 3,2 längs Z, Bug +Z): überlappende Planken, Innenhaut, Spanten */
export function hullGeo(color: string): THREE.BufferGeometry {
  return cached(`hull:${color}`, () => {
    const m = new Mesh(), C = rgb(color), L = 3.2, N = 18, strakes = 6;
    const half = (u: number): number => 0.6 * max(0.02, sin(PI * min(0.985, 0.1 + u * 0.9))) ** 0.62;
    const sheer = (u: number): number => 0.52 + 0.2 * (2 * u - 1) ** 2 + (u > 0.5 ? 0.08 * (2 * u - 1) ** 3 : 0);
    const keel = (u: number): number => 0.07 + 0.24 * max(0, abs(2 * u - 1) - 0.55) ** 1.6 * 2.2;
    /** Rumpfpunkt: q 0 = Kiel … 1 = Dollbord */
    const at = (u: number, q: number, out: number, s: number): V3 => {
      const a = q * 1.5, w = half(u), y0 = keel(u), y1 = sheer(u), bilge = sin(a) / sin(1.5);
      return [s * (w * bilge ** 0.8 + out), y0 + (y1 - y0) * (1 - cos(a)) / (1 - cos(1.5)), (u - 0.5) * L + (u > 0.9 ? (u - 0.9) * q * 0.9 : 0)];
    };
    for (const s of [-1, 1]) {
      for (let k = 0; k < strakes; k++) {
        const tone = 0.84 + ((k * 7 + (s > 0 ? 3 : 0)) % 5) * 0.07;
        m.grid(N, 3, false, (u, _v, _i, j) => at(u, (k + [0, 0.04, 0.96, 1.08][j]) / strakes * (k === strakes - 1 && j === 3 ? 0.985 : 1), [0.0, 0.016, 0.006, 0.002][j], s), (u, _v, p) => mul(C, tone * (p[1] < 0.24 ? 0.62 : 1) * (0.93 + 0.08 * sin(u * 60 + k * 5))), s > 0);
      }
      // Innenhaut
      m.grid(N, 6, false, (u, v) => { const p = at(u, v * 0.99, -0.018, s); return [s * max(0, abs(p[0])), p[1] + 0.012 * (1 - v), p[2]]; }, (u, v) => mul(C, (0.52 + 0.3 * v) * (Math.round(v * 6) % 2 ? 0.93 : 1.04) * (0.95 + 0.06 * sin(u * 50))), s < 0);
      // Dollbord
      const rail: V3[] = [];
      for (let i = 0; i <= N; i++) { const p = at(i / N, 1, 0.004, s); rail.push([p[0], p[1] + 0.012, p[2]]); }
      m.tube(rail, 0.026, 6, mul(C, 0.55));
      // Spanten
      for (let i = 0; i < 5; i++) { const u = 0.2 + i * 0.15, pts: V3[] = []; for (let j = 0; j <= 6; j++) { const p = at(u, 0.05 + j * 0.155, -0.03, s); pts.push([s * max(0.0, abs(p[0])), p[1] + 0.012, p[2]]); } m.tube(pts, 0.017, 5, mul(C, 0.6)); }
    }
    // Vor- und Achtersteven
    const stem = (u: number, up: number): V3[] => Array.from({ length: 6 }, (_, j) => { const p = at(u, j / 5, 0, 1); return [0, p[1] + (j === 5 ? up : 0), p[2] + (u > 0.5 ? 0.012 : -0.012)] as V3; });
    m.tube(stem(1, 0.1), 0.032, 6, mul(C, 0.5));
    m.tube(stem(0, 0.05), 0.032, 6, mul(C, 0.5));
    return m.build();
  });
}

/** Ruder, 2 m lang längs Z (Blatt bei +Z), Mitte im Ursprung */
export function oarGeo(): THREE.BufferGeometry {
  return cached('oar', () => {
    const C = rgb('#b8925c'), m = new Mesh(), sec: [number, number, number][] = [[-1, 0.012, 0.012], [-0.97, 0.018, 0.018], [-0.8, 0.018, 0.018], [-0.78, 0.024, 0.024], [0.4, 0.022, 0.022], [0.52, 0.03, 0.018], [0.62, 0.066, 0.012], [0.9, 0.078, 0.009], [0.98, 0.07, 0.006], [1, 0.02, 0.003]];
    m.grid(8, sec.length - 1, true, (u, _v, _i, j) => { const a = u * TAU, [z, x, y] = sec[j]; return [sin(a) * x, cos(a) * y, z]; }, (u, v, p) => mul(C, (p[2] > 0.5 ? 0.82 : 1) * (0.92 + 0.1 * sin(p[0] * 120 + v * 3))), true);
    return m.build();
  });
}

/** Fischernetz als Tuch aus Fäden: nu × nv Maschen, w × h, oben bei y = 0, hängt durch */
export function netGeo(w: number, h: number, nu: number, nv: number): THREE.BufferGeometry {
  return cached(`net:${w}|${h}|${nu}|${nv}`, () => {
    const m = new Mesh(), C = rgb('#8a7a58'), t = 0.004;
    const at = (i: number, j: number): V3 => { const u = i / nu, v = j / nv; return [(u - 0.5) * w * (1 - 0.12 * v), -v * h * (0.86 + 0.14 * sin(u * PI)) - 0.05 * sin(u * PI * 3) ** 2 * (1 - v), 0.09 * sin(u * 8 + v * 2) * v + 0.05 * v]; };
    const line = (a: V3, b: V3): void => {
      const c = mul(C, 0.85 + 0.3 * ((abs(a[0] * 31 + a[1] * 17)) % 1));
      m.tri([a[0] - t, a[1], a[2]], [a[0] + t, a[1], a[2]], b, c);
      m.tri([a[0], a[1], a[2] - t], [a[0], a[1], a[2] + t], b, c);
    };
    // Rautenmaschen
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { if ((i + j) % 2) line(at(i + 1, j), at(i, j + 1)); else line(at(i, j), at(i + 1, j + 1)); }
    for (let i = 0; i <= nu; i += 2) { const p = at(i, nv); m.tri([p[0] - 0.018, p[1] - 0.02, p[2]], [p[0] + 0.018, p[1] - 0.02, p[2]], [p[0], p[1] + 0.02, p[2]], rgb('#b06a3a')); m.tri([p[0], p[1] - 0.02, p[2] - 0.018], [p[0], p[1] - 0.02, p[2] + 0.018], [p[0], p[1] + 0.02, p[2]], rgb('#b06a3a')); }
    m.tube(Array.from({ length: nu + 1 }, (_, i) => at(i, 0)), 0.008, 5, mul(C, 0.8));
    return m.build();
  });
}

/** Papierblatt am Brett, unten abstehend (UV 0…1); Mitte im Ursprung, Schauseite +Z */
export function noteGeo(w: number, h: number, seed: number): THREE.BufferGeometry {
  return cached(`note:${w}|${h}|${seed}`, () => {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [], nu = 5, nv = 6, k = 0.4 + ((seed * 7) % 5) * 0.16, s = seed % 2 ? 1 : -1;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, curl = max(0, v - 0.55) ** 2 * k * (0.55 + 0.45 * s * (2 * u - 1)) + max(0, abs(2 * u - 1) - 0.7) ** 2 * 0.09;
      pos.push((u - 0.5) * w, (0.5 - v) * h + curl * 0.1, 0.003 + curl);
      uv.push(u, 1 - v);
      if (i < nu && j < nv) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
}

/** Amboss: Fuß bei y = 0, Horn nach +X, Bahn bei y = 0,32 */
export function anvilGeo(): THREE.BufferGeometry {
  return cached('anvil', () => {
    const m = new Mesh(), C = rgb('#3c3c42'), face = rgb('#8a8c94');
    // Querschnitte von unten nach oben: [y, halbe Länge x, halbe Tiefe z]
    const sec: [number, number, number][] = [[0, 0.21, 0.135], [0.035, 0.21, 0.135], [0.06, 0.18, 0.11], [0.1, 0.105, 0.072], [0.155, 0.092, 0.062], [0.19, 0.115, 0.07], [0.215, 0.2, 0.082], [0.232, 0.225, 0.085], [0.312, 0.226, 0.086], [0.32, 0.22, 0.08]];
    const sq = (a: number): number => (abs(cos(a)) ** 8 + abs(sin(a)) ** 8) ** (-1 / 8);
    m.grid(24, sec.length - 1, true, (u, _v, _i, j) => { const a = u * TAU + PI / 24, k = sq(a), [y, x, z] = sec[j]; return [sin(a) * k * x - 0.03, y, cos(a) * k * z]; }, (_u, v) => (v > 0.95 ? face : mul(C, 0.8 + 0.3 * v)));
    m.grid(24, 1, true, (u, v) => { const a = u * TAU + PI / 24, k = sq(a) * (1 - v); return [sin(a) * k * 0.22 - 0.03, 0.32, cos(a) * k * 0.08]; }, () => face);
    // Horn: rund zulaufend, leicht nach oben gebogen
    const pts: V3[] = [], rr: number[] = [];
    for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push([0.16 + t * 0.27, 0.262 + 0.03 * t * t + 0.012 * t, 0]); rr.push(0.066 * (1 - t ** 1.7) + 0.005); }
    m.tube(pts, rr, 10, (t) => mixc(C, face, 0.3 + 0.4 * t));
    return m.build();
  });
}

// ───────────────────────────── Vogelscheuche ─────────────────────────────

/** Kittel der Vogelscheuche: Rumpf mit Gürtelschnur, Ärmel über dem Querstock (Bauteil in Weltmaß der Requisite) */
export function scareShirtGeo(): THREE.BufferGeometry {
  return cached('scareshirt', () => {
    const m = new Mesh(), C = rgb('#8a6a44'), D = rgb('#5f4630');
    const rows: [number, number, number, number][] = [[1.6, 0.075, 0.07, 0], [1.585, 0.13, 0.085, 0.002], [1.54, 0.235, 0.105, 0.004], [1.46, 0.262, 0.13, 0.008], [1.32, 0.24, 0.15, 0.014], [1.16, 0.2, 0.135, 0.012], [1.08, 0.165, 0.112, 0.008], [1.055, 0.16, 0.108, 0.004], [1.03, 0.17, 0.115, 0.008], [0.94, 0.225, 0.16, 0.022], [0.82, 0.27, 0.2, 0.032], [0.76, 0.285, 0.21, 0.036]];
    m.grid(30, rows.length - 1, true, (u, _v, _i, j) => {
      const a = u * TAU, [y, rx, rz, f] = rows[j], w = sin(a * 7 + j * 0.35) * f, rag = j === rows.length - 1 ? 0.045 * abs(sin(a * 9.5)) + 0.02 * sin(a * 4) : 0;
      return [sin(a) * (rx + w), y - rag, cos(a) * (rz + w)];
    }, (u, v) => { const j = Math.round(v * (rows.length - 1)); return j === 7 ? rgb('#c2a468') : mul(j > 9 ? mixc(C, D, 0.3) : C, 0.84 + 0.18 * sin(u * TAU * 7 + j * 0.35) * min(1, rows[j][3] * 60)); }, true);
    for (const s of [-1, 1]) {
      const pts: V3[] = [], rr: number[] = [], n = 9;
      for (let i = 0; i <= n; i++) { const t = i / n; pts.push([s * (0.17 + 0.55 * t), 1.5 - 0.025 * sin(t * PI) - 0.012 * t, 0.012]); rr.push(0.088 - 0.012 * t + 0.008 * sin(t * 17) + (i === n ? 0.012 : 0)); }
      // Ärmel hängt unten durch
      m.grid(14, n, true, (u, _v, _i, j) => { const a = u * TAU, [x, y, z] = pts[j], r = rr[j], drop = max(0, -cos(a)) * (0.05 * sin((j / n) * PI) + 0.03); return [x + (j === n ? s * 0.02 * sin(a * 6) : 0), y + cos(a) * r - drop, z + sin(a) * r * 0.86]; }, (u, v) => mul(v > 0.95 ? D : C, 0.82 + 0.16 * sin(v * 21 + u * 9) + 0.06 * cos(u * TAU)), s > 0);
    }
    return m.build();
  });
}

/** Büschel Stroh, steht auf y = 0 und fächert nach oben (Höhe ≈ 0,18) */
export function strawTuftGeo(seed: number): THREE.BufferGeometry {
  return cached(`strawtuft:${seed}`, () => {
    const rnd = mulberry32(seed * 77 + 3), m = new Mesh(), C = rgb('#dcc078');
    for (let i = 0; i < 46; i++) {
      const a = rnd() * TAU, r = sqrt(rnd()) * 0.045, sp = 0.2 + rnd() * 0.55, l = 0.12 + rnd() * 0.1, b = a + (rnd() - 0.5);
      const p: V3 = [cos(a) * r, 0, sin(a) * r], d: V3 = [cos(b) * sp, 1, sin(b) * sp], c = mul(C, 0.7 + rnd() * 0.5);
      straw(m, p, d, l, 0.0045, c);
      straw(m, [p[0], 0, p[2]], [d[0], d[1], d[2]], l * 0.96, -0.0045, mul(c, 0.9));
    }
    return m.build();
  });
}

/** Strohhut (Krempe Radius 0,31): geflochtene Ringe, wellige und ausgefranste Krempe, Band */
export function strawHatGeo(): THREE.BufferGeometry {
  return cached('strawhat', () => {
    const m = new Mesh(), C = rgb('#d8b060'), band = rgb('#7a2e24');
    const prof: [number, number][] = [[0, 0.17], [0.05, 0.172], [0.095, 0.155], [0.12, 0.115], [0.138, 0.06], [0.146, 0.03], [0.15, 0.008], [0.2, -0.002], [0.255, -0.012], [0.31, -0.02], [0.31, -0.028], [0.25, -0.021], [0.15, -0.004], [0.1, 0.0]];
    m.grid(32, prof.length - 1, true, (u, _v, _i, j) => {
      const a = u * TAU, [r, y] = prof[j], k = smooth(0.15, 0.31, r), w = k * (0.028 * sin(a * 2 + 0.6) + 0.014 * sin(a * 5)), rag = r > 0.3 ? 0.012 * sin(a * 21) : 0;
      return [sin(a) * (r + rag), y + w, cos(a) * (r + rag)];
    }, (u, v) => { const j = Math.round(v * (prof.length - 1)); return j === 4 || j === 5 ? band : mul(C, (j > 9 ? 0.6 : 0.92) * (0.88 + 0.14 * sin(u * TAU * 16 + j * 1.57))); }, true);
    return m.build();
  });
}

// ───────────────────────────── Bildstock ─────────────────────────────

/** Rundbogen vor der Nische des Bildstocks (Breite 0,46, Kämpfer bei 0,38, Scheitel 0,56) mit profiliertem Rand */
export function nicheArchGeo(tone: string): THREE.BufferGeometry {
  return cached(`nichearch:${tone}`, () => {
    const s = new THREE.Shape(), r = 0.205;
    s.moveTo(-0.29, 0.38); s.lineTo(-r, 0.38);
    for (let i = 0; i <= 14; i++) { const a = PI - (i / 14) * PI; s.lineTo(cos(a) * r, 0.38 + sin(a) * r); }
    s.lineTo(0.29, 0.38); s.lineTo(0.29, 0.66); s.lineTo(-0.29, 0.66); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelOffset: -0.012, bevelSegments: 2 });
    g.translate(0, 0, -0.03);
    const p = g.getAttribute('position'), C = rgb(tone), col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) col.set(mul(C, 0.88 + 0.12 * smooth(0, 0.03, p.getZ(i))), i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  });
}

/** Giebeldreieck (Breite w, Höhe h, Dicke 0,03), Fuß bei y = 0 */
export function gableGeo(w: number, h: number): THREE.BufferGeometry {
  return cached(`gable:${w}|${h}`, () => {
    const s = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.005, bevelSegments: 1 });
    g.translate(0, 0, -0.01);
    return g;
  });
}

/** Marmorfigur (Höhe 0,53): Faltenkleid, Mantel, Schleier, gefaltete Hände; blickt nach +Z */
export function figurineGeo(): THREE.BufferGeometry {
  return cached('figurine', () => {
    const m = new Mesh(), S = rgb('#ece6da');
    // Kleid mit Falten
    const rows: [number, number, number, number][] = [[0, 0.098, 0.08, 0.008], [0.02, 0.095, 0.078, 0.009], [0.12, 0.08, 0.066, 0.008], [0.22, 0.066, 0.053, 0.006], [0.27, 0.058, 0.045, 0.003], [0.33, 0.066, 0.052, 0.003], [0.38, 0.072, 0.047, 0.002], [0.405, 0.05, 0.036, 0], [0.42, 0.022, 0.021, 0]];
    m.grid(40, 16, true, (u, v) => {
      const f = v * (rows.length - 1), i = min(rows.length - 2, Math.floor(f)), t = f - i, q = [0, 1, 2, 3].map((k) => rows[i][k] + (rows[i + 1][k] - rows[i][k]) * t), a = u * TAU, w = sin(a * 9 + q[0] * 4) * q[3];
      return [sin(a) * (q[1] + w), q[0], cos(a) * (q[2] + w)];
    }, (u, _v, p) => mul(S, 0.86 + 0.13 * sin(u * TAU * 9 + p[1] * 4)));
    // Schleier und Mantel: offen nach vorn
    m.grid(26, 14, false, (u, v) => {
      const a = (0.17 + u * 0.66) * TAU, y = 0.535 - v * 0.5, k = smooth(0, 0.18, v), neck = exp(-(((y - 0.425) / 0.03) ** 2));
      const rx = v < 0.02 ? 0.012 : 0.047 + 0.045 * smooth(0.44, 0.37, y) + 0.03 * smooth(0.36, 0, y) - 0.004 * neck, rz = v < 0.02 ? 0.012 : 0.046 + 0.02 * smooth(0.44, 0.37, y) + 0.028 * smooth(0.36, 0, y);
      const w = sin(u * 40) * 0.006 * k * smooth(0.42, 0.2, y);
      return [sin(a) * (rx + w), y, cos(a) * (rz + w) - 0.004];
    }, (u, v) => mul(S, 0.9 + 0.1 * sin(u * 40) * v));
    m.grid(26, 14, false, (u, v) => { const a = (0.17 + u * 0.66) * TAU, y = 0.53 - v * 0.49, rx = v < 0.02 ? 0.006 : 0.041 + 0.045 * smooth(0.44, 0.37, y) + 0.03 * smooth(0.36, 0, y), rz = v < 0.02 ? 0.006 : 0.04 + 0.02 * smooth(0.44, 0.37, y) + 0.028 * smooth(0.36, 0, y); return [sin(a) * rx, y, cos(a) * rz - 0.004]; }, () => mul(S, 0.6), true);
    // Gesicht: Oval mit Nase, Brauen und Kinn
    m.grid(18, 16, true, (u, v) => {
      const a = u * TAU, b = v * PI, y = -cos(b), r = sin(b), fz = cos(a), x = sin(a) * r * 0.031 * (1 - 0.16 * max(0, -y)), yy = 0.468 + y * 0.041;
      let z = fz * r * 0.034;
      if (fz > 0) z += 0.0085 * exp(-((x / 0.005) ** 2) - (((y + 0.02) / 0.2) ** 2)) - 0.0035 * (exp(-(((x - 0.012) / 0.006) ** 2)) + exp(-(((x + 0.012) / 0.006) ** 2))) * exp(-(((y - 0.18) / 0.13) ** 2)) + 0.003 * exp(-((x / 0.009) ** 2) - (((y + 0.42) / 0.07) ** 2));
      return [x, yy, z + 0.004];
    }, () => S);
    // Arme und gefaltete Hände
    for (const s of [-1, 1]) {
      m.tube([[s * 0.062, 0.375, 0.008], [s * 0.074, 0.315, 0.028], [s * 0.046, 0.292, 0.062], [s * 0.01, 0.322, 0.078]], [0.022, 0.024, 0.021, 0.014], 10, (t) => mul(S, 0.92 - 0.1 * t));
      m.tube([[s * 0.006, 0.312, 0.074], [s * 0.005, 0.337, 0.081], [s * 0.003, 0.366, 0.08]], [0.0085, 0.0075, 0.003], 7, S);
    }
    return m.build();
  });
}

// ───────────────────────────── Feuerstelle, Steine ─────────────────────────────

/** verkohltes Scheit längs Z (Länge 1, Radius 1): schuppig, Enden grau verascht */
export function charLogGeo(seed: number): THREE.BufferGeometry {
  return cached(`charlog:${seed}`, () => {
    const m = new Mesh(), ph = seed * 1.9, B = rgb('#211c19'), W = rgb('#6a5440'), A = rgb('#8a847c');
    const at = (u: number, t: number): V3 => { const a = u * TAU, r = (1 + 0.1 * sin(a * 3 + ph) + 0.08 * sin(a * 7 + t * 21) * sin(t * 33 + a * 2)) * (1 - 0.35 * smooth(0.75, 1, t)); return [cos(a) * r, sin(a) * r, t - 0.5]; };
    const c = (u: number, t: number): RGB => mixc(mixc(W, B, smooth(0.12, 0.42, t)), A, smooth(0.62, 0.95, t) * (0.45 + 0.4 * sin(u * 40 + t * 50)));
    m.grid(9, 9, true, (u, v) => at(u, v), (u, v) => c(u, v), false);
    for (const e of [0, 1]) { const q = m.vert([0, 0, e - 0.5 + (e ? 0.04 : 0)], e ? A : rgb('#b08a5a')); const ring = Array.from({ length: 9 }, (_, i) => m.vert(at(i / 9, e), c(i / 9, e))); for (let i = 0; i < 9; i++) m.face(q, ring[i], ring[(i + 1) % 9], !e); }
    return m.build();
  });
}

/** eingehauene Spirale mit zwei Näpfchen (Ebene XY, Radius ≈ 1, Tiefe flach): dunkle Rille mit heller Kante */
export function spiralGeo(): THREE.BufferGeometry {
  return cached('spiral', () => {
    const m = new Mesh(), n = 60, C = rgb('#4e4a42');
    const pts: V3[] = Array.from({ length: n + 1 }, (_, i) => { const t = i / n, a = t * TAU * 2.6, r = 0.1 + 0.9 * t; return [cos(a) * r, sin(a) * r, 0]; });
    m.tube(pts, pts.map((_, i) => 0.055 * smooth(0, 5, i) * smooth(0, 5, n - i) + 0.006), 5, C);
    return m.build();
  });
}

/** Brunnenschale (Radius 1, Höhe 0,41): achtpassiger, gekehlter Rand; `y` läuft von 0 bis 0,41 */
export function lobedBowlGeo(tone: string): THREE.BufferGeometry {
  return cached(`lobedbowl:${tone}`, () => {
    const m = new Mesh(), C = rgb(tone), wet = rgb('#7d8066'), nu = 96;
    const prof = smoothProfile([[0.24, 0], [0.34, 0.02], [0.52, 0.06], [0.72, 0.14], [0.87, 0.24], [0.93, 0.31], [0.93, 0.315], [1.0, 0.33], [1.02, 0.365], [1.0, 0.4], [0.95, 0.412], [0.91, 0.4], [0.89, 0.38], [0.84, 0.3], [0.6, 0.25], [0, 0.24]], 2);
    m.grid(nu, prof.length - 1, true, (u, _v, _i, j) => {
      const a = u * TAU, [r, y] = prof[j], q = abs(sin(a * 8)) ** 0.7, outer = j < prof.length * 0.42 ? 1 : 0, k = 1 + outer * 0.045 * (q - 0.6) * smooth(0.02, 0.1, y) * smooth(0.32, 0.27, y);
      return [sin(a) * r * k, y, cos(a) * r * k];
    }, (u, v, p) => {
      const a = u * TAU, q = abs(sin(a * 8)) ** 0.7, outer = v < 0.42;
      const c = mul(C, outer ? 0.78 + 0.22 * q * smooth(0, 0.3, p[1]) + 0.02 : v > 0.7 ? 0.62 : 1);
      // Wasserläufe unter dem Rand
      return mixc(c, wet, outer ? 0.42 * smooth(0.35, 0.95, sin(a * 5 + 1) * sin(a * 13)) * smooth(0.05, 0.3, p[1]) : v > 0.62 ? 0.5 : 0);
    });
    return m.build();
  });
}

/** Mauerstein für die Ansicht einer Trockenmauer: gewölbtes Kissen 1 × 1 (Ebene XY, Schauseite +Z, Tiefe ≈ 1 → skalieren) */
export function wallStoneGeo(seed: number, tone: string): THREE.BufferGeometry {
  return cached(`wallstone:${seed}|${tone}`, () => {
    const rnd = mulberry32(seed * 61 + 7), m = new Mesh(), C = rgb(tone), moss = rgb('#74824e'), n = 4;
    const jx = Array.from({ length: 8 }, () => (rnd() - 0.5) * 0.13), tilt = (rnd() - 0.5) * 0.35, ph = rnd() * 6;
    m.grid(n, n, false, (u, v) => {
      const e = min(1, 7 * min(u, 1 - u)) * min(1, 7 * min(v, 1 - v));
      // Zwischenreihen nach außen gerückt: breite Fläche, schmale Fase
      const sx = sign(2 * u - 1) * abs(2 * u - 1) ** 0.45, sy = sign(2 * v - 1) * abs(2 * v - 1) ** 0.45;
      // Ecken abgerundet, Kanten ungleich
      const round = 1 - 0.13 * (abs(sx) ** 4) * (abs(sy) ** 4), kx = jx[sy > 0 ? 0 : 1] * sx * abs(sy) + jx[2] * sy * sy * 0.5, ky = jx[sx > 0 ? 3 : 4] * sy * abs(sx) + jx[5] * sx * sx * 0.4;
      return [(sx * 0.5 + kx * 0.5) * round, (sy * 0.5 + ky * 0.5) * round, e ** 0.6 * (0.8 + tilt * sx * 0.4 + 0.16 * sin(u * 5 + ph) * sin(v * 4 + ph))];
    }, (u, v) => { const e = min(1, 7 * min(u, 1 - u)) * min(1, 7 * min(v, 1 - v)); return mixc(mul(C, e < 0.5 ? 0.42 : 0.84 + 0.16 * v), moss, e < 0.5 ? 0.3 : 0.22 * max(0, sin(u * 6 + ph) * sin(v * 5 + seed))); });
    return m.build();
  });
}

/** krumme Zaunstange längs X, Länge 2,7, Mitte im Ursprung */
export function railGeo(seed: number): THREE.BufferGeometry {
  const r = mulberry32(seed * 13 + 5), q = (): number => (r() - 0.5) * 0.07;
  return poleGeo([[-1.35, 0, 0], [-0.7, q(), q()], [0.05, q() - 0.01, q()], [0.7, q(), q()], [1.35, 0, 0]], 0.044, 0.034, seed + 10, '#94826a', 6);
}

/** kleiner Blütenstand der Hecke (Ebene XZ, Blüten nach +Y) */
export function hedgeBlossomGeo(): THREE.BufferGeometry {
  return cached('hedgeblossom', () => {
    const m = new Mesh(), W = rgb('#f2efe6'), Y = rgb('#d8b850');
    for (let i = 0; i < 4; i++) {
      const cx = cos(i * 1.9) * 0.035 * (i ? 1 : 0), cz = sin(i * 1.9) * 0.035 * (i ? 1 : 0), cy = 0.02 + (i % 2) * 0.012;
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * TAU + i, b = a + 0.62, c = a - 0.62, r = 0.022;
        m.tri([cx, cy, cz], [cx + cos(c) * r * 0.7, cy + 0.006, cz + sin(c) * r * 0.7], [cx + cos(a) * r, cy + 0.004, cz + sin(a) * r], Y, W, W);
        m.tri([cx, cy, cz], [cx + cos(a) * r, cy + 0.004, cz + sin(a) * r], [cx + cos(b) * r * 0.7, cy + 0.006, cz + sin(b) * r * 0.7], Y, W, W);
      }
    }
    return m.build();
  });
}

/** kannelierter Säulenschaft: Radius unten/oben, Höhe, n Rillen; Fuß bei y = 0 */
export function flutedGeo(r0: number, r1: number, h: number, n: number, tone: string): THREE.BufferGeometry {
  return cached(`fluted:${r0}|${r1}|${h}|${n}|${tone}`, () => {
    const m = new Mesh(), C = rgb(tone), nu = n * 6, rows = [0, 0.05, 0.1, 0.4, 0.7, 0.92, 0.96, 1];
    m.grid(nu, rows.length - 1, true, (u, _v, _i, j) => {
      const t = rows[j], q = abs(sin((u * TAU * n) / 2)), k = smooth(0.04, 0.12, t) * smooth(0.97, 0.9, t), r = (r0 + (r1 - r0) * t) * (1 - 0.075 * q ** 0.6 * k);
      return [sin(u * TAU) * r, t * h, cos(u * TAU) * r];
    }, (u, v) => { const t = rows[Math.round(v * (rows.length - 1))], q = abs(sin((u * TAU * n) / 2)); return mul(C, 1 - 0.24 * q ** 0.8 * smooth(0.04, 0.12, t) * smooth(0.97, 0.9, t)); });
    return m.build();
  });
}
