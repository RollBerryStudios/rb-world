import * as THREE from 'three';
import { mulberry32 } from '../../core/math';
import { AnimalRig } from '../animals/rig';
import { Kit, rockGeo, shade } from './b2_kit';
import type { PartEnv } from './dnd_parts';
import { featherGeo } from './dungeon_parts';
import { cached, Mesh, mixc, mul, rgb, smooth, smoothProfile, tubeGeo, turnedGeo, type RGB, type V3 } from './goods';
import { billetGeo, charLogGeo, poleGeo } from './outdoor_parts';
import { cragGeo } from './rock_parts';

/**
 * Fundstücke und Spuren in der Wildnis (Version 3.2): Baumstümpfe, Farne, Kohlenmeiler, Planwagen, Kristalle, Seile,
 * Pfeile, Vorhängeschlösser. Maße in Metern, Farben eingebacken.
 */

const TAU = Math.PI * 2;
const { abs, cos, exp, floor, hypot, max, min, PI, sin, sqrt } = Math;
const KC = { keepColors: true } as const;

/** Vorhängeschloss: herzförmiger Körper mit Bügel, Nieten und Schlüsselloch; Bügel hängt bei y + 0,11 */
export function padlockAt(k: Kit, e: PartEnv, x: number, y: number, z: number, s = 1): void {
  const q = k.at(x, y, z, 0, s), M = e.b2.metal;
  q.geo(cached('padlock', () => {
    const m = new Mesh(), C = rgb('#5d544c'), D = rgb('#3c3631');
    const R = (a: number): number => 0.052 * (1 + 0.12 * cos(2 * a) + 0.1 * max(0, -sin(a)) ** 3);
    m.grid(28, 5, true, (u, _v, _i, j) => { const a = u * TAU, r = R(a) * [0, 0.86, 1, 1, 0.86, 0][j], zz = [0.02, 0.02, 0.012, -0.012, -0.02, -0.02][j]; return [cos(a) * r, sin(a) * r, zz]; }, (_u, v) => (v > 0.3 && v < 0.7 ? D : C), true);
    m.tube(Array.from({ length: 11 }, (_, i) => { const a = (i / 10) * PI; return [cos(a) * 0.032, 0.045 + (i === 0 || i === 10 ? -0.01 : 0.022) + sin(a) * 0.04, 0] as V3; }), 0.0085, 7, rgb('#7d766e'));
    return m.build();
  }), M, 0, 0, 0, 1, 1, 1, KC);
  q.cyl(M, 0.021, 0.004, 0, -0.004, 0.021, { rx: PI / 2, seg: 14, color: '#8a7a58' });
  q.cyl(e.b2.unlit, 0.0055, 0.003, 0, 0.0, 0.0235, { rx: PI / 2, seg: 8, color: '#0c0806' });
  q.boxB(e.b2.unlit, 0.005, 0.016, 0.002, 0, -0.017, 0.0238, { color: '#0c0806' });
}

/** Baumstumpf (Radius ≈ r, Höhe h) mit Wurzelanläufen, rissiger Borke, Jahresringen und ausgefaserter Bruchkante; `hollow` = hohl */
export function stumpGeo(r: number, h: number, seed: number, hollow = false): THREE.BufferGeometry {
  return cached(`stump:${r}|${h}|${seed}|${hollow}`, () => {
    const m = new Mesh(), ph = seed * 1.7, B = rgb('#6a5440'), D = rgb('#33271c'), W = rgb('#c19a68'), W2 = rgb('#8a6640'), M = rgb('#6c7f3e'), nu = 60;
    const root = (a: number): number => { const q = abs(sin(a * 2.5 + ph)); return q ** 3; };
    const top = (a: number): number => h * (1 + 0.05 * sin(a * 2 + ph)) + (hollow ? 0.06 * abs(sin(a * 5.5 + ph)) : 0.012 * sin(a * 9));
    const rad = (a: number, t: number): number => r * (1 + 0.55 * root(a) * (1 - t) ** 4 + 0.16 * (1 - t) ** 2 + 0.035 * sin(a * 3 + ph)) * (1 - 0.05 * abs(sin(a * 11 + sin(t * 6 + a * 3) * 0.7)) ** 0.6);
    m.grid(nu, 10, true, (u, v) => { const a = u * TAU, q = rad(a, v); return [sin(a) * q, v * top(a) - 0.12 * (1 - v) ** 3, cos(a) * q]; },
      (u, v) => { const a = u * TAU, cr = abs(sin(a * 11 + sin(v * 6 + a * 3) * 0.7)); return mixc(mixc(D, B, smooth(0.05, 0.5, cr) * (0.75 + 0.25 * v)), M, 0.75 * smooth(0.45, 0.95, sin(a + ph) * 0.6 + 0.5 - v * 0.55 + 0.25 * sin(a * 7 + v * 9))); });
    const rings = hollow ? [1, 0.9, 0.72, 0.68, 0.62] : [1, 0.93, 0.8, 0.62, 0.45, 0.3, 0.15, 0];
    m.grid(nu, rings.length - 1, true, (u, _v, _i, j) => { const a = u * TAU, q = rad(a, 1) * rings[j], y = hollow ? (j < 3 ? top(a) - j * 0.01 : j === 3 ? h * 0.55 : h * 0.2) : top(a) - 0.004 * j; return [sin(a) * q, y, cos(a) * q]; },
      (u, v) => { const t = 1 - v, j = v * (rings.length - 1); if (hollow) return j < 0.5 ? B : j < 2.5 ? mixc(W, W2, 0.4 + 0.3 * sin(u * 80)) : mul(D, 0.5); return t > 0.96 ? B : mixc(W, W2, 0.35 + 0.35 * sin(j * 17 + sin(u * TAU * 2 + ph)) + (abs(sin(u * TAU * 3.5 + ph)) < 0.05 ? 0.5 : 0)); });
    return m.build();
  });
}

/** Farnstaude (Radius ≈ 0,55, Höhe ≈ 0,4): gebogene Wedel mit Fiedern */
export function fernGeo(seed: number): THREE.BufferGeometry {
  return cached(`fern:${seed}`, () => {
    const m = new Mesh(), rnd = mulberry32(seed * 61 + 5), A = rgb('#3f6b30'), B = rgb('#7f9f4a'), S = rgb('#6a5a34'), up: V3 = [0, 1, 0];
    for (let f = 0; f < 8; f++) {
      const a = (f / 8) * TAU + rnd() * 0.5, L = 0.42 + rnd() * 0.22, H = 0.26 + rnd() * 0.16, ca = cos(a), sa = sin(a), tone = 0.75 + rnd() * 0.4;
      const P = (t: number): V3 => { const r = L * t; return [ca * r, H * (1.9 * t - 1.75 * t * t) + 0.02, sa * r]; };
      m.tube([P(0), P(0.3), P(0.6), P(0.85), P(1)], [0.006, 0.005, 0.004, 0.003, 0.001], 3, S);
      for (let i = 2; i < 15; i++) {
        const t = i / 15, p = P(t), n = P(t + 0.05), w = 0.13 * sin(PI * (0.12 + t * 0.86)) ** 0.8;
        for (const s of [-1, 1]) {
          const tip: V3 = [p[0] - sa * s * w + ca * w * 0.35, p[1] - w * 0.22, p[2] + ca * s * w + sa * w * 0.35], c = mul(mixc(A, B, t), tone), q = [p, tip, n].map((v, l) => m.vert(v, l === 1 ? mul(c, 1.15) : c));
          m.face(q[0], q[1], q[2]);
          for (const v of q) m.nor.splice(v * 3, 3, ...up);
          m.face(q[0], q[2], q[1]);
        }
      }
    }
    for (let i = 0; i < m.nor.length; i += 3) if (hypot(m.nor[i], m.nor[i + 1], m.nor[i + 2]) < 0.2 || m.nor[i + 1] < 0) { m.nor[i] = 0; m.nor[i + 1] = 1; m.nor[i + 2] = 0; }
    return m.build();
  });
}

/** Seil entlang von Punkten mit Knoten: gedrehte Oberfläche als hell-dunkle Streifen */
export function ropeGeo(key: string, pts: V3[], r: number, knots: V3[] = [], color = '#b89a68'): THREE.BufferGeometry {
  return cached(`rope:${key}`, () => {
    const m = new Mesh(), C = rgb(color), D = mul(C, 0.62);
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'centripetal'), n = Math.max(4, Math.round(curve.getLength() / 0.07)), P = curve.getSpacedPoints(n).map((v) => [v.x, v.y, v.z] as V3);
    m.tube(P, r, 6, (t) => mixc(D, C, 0.5 + 0.5 * sin(t * n * 2.4)));
    for (const [x, y, z] of knots) m.tube(Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * TAU * 1.6; return [x + cos(a) * r * 1.25, y + ((i / 12) - 0.5) * r * 2.4, z + sin(a) * r * 1.25] as V3; }), r * 0.95, 5, (t) => mixc(D, C, 0.5 + 0.5 * sin(t * 22)));
    return m.build();
  });
}

/** Pfeil der Goblins (Spitze bei y = 0, Schaft nach +Y, Länge 0,58): schwarze Befiederung */
export function arrowAt(k: Kit, e: PartEnv, x: number, y: number, z: number, ry: number, rx: number, len = 0.58): void {
  const q = k.at(x, y, z, ry, 1, rx);
  q.geo(turnedGeo([[0.001, 0], [0.014, 0.028], [0.006, 0.05], [0.0065, 0.06], [0.0065, 0.06], [0.0065, len], [0, len]], 6, '#6a5238', 1), e.W, 0, 0, 0, 1, 1, 1, KC);
  for (let i = 0; i < 3; i++) q.geo(featherGeo(0.13, '#231d1a', '#3a302a'), e.b2.fabricVC, 0, len - 0.16, 0, 0.8, 1, 0.8, { ...KC, ry: (i / 3) * TAU, rx: 0.02 });
}

/** Kristallsäule: sechskantig, Fuß bei y = 0, Höhe 1, Radius 1, schräge Spitze; flach schattiert */
export function crystalGeo(seed: number): THREE.BufferGeometry {
  return cached(`crystal:${seed}`, () => {
    const m = new Mesh(), rnd = mulberry32(seed * 17 + 9), A = rgb('#6f8fc0'), B = rgb('#dcecff'), n = 6;
    const R = Array.from({ length: n }, () => 0.86 + rnd() * 0.28), T = Array.from({ length: n }, () => 0.62 + rnd() * 0.16), tip: V3 = [(rnd() - 0.5) * 0.5, 1, (rnd() - 0.5) * 0.5];
    const P = (i: number, y: number, s: number): V3 => { const a = (i / n) * TAU, r = R[i % n] * s; return [cos(a) * r, y, sin(a) * r]; };
    for (let i = 0; i < n; i++) {
      const c = 0.72 + rnd() * 0.5, i1 = (i + 1) % n, lo = mul(A, c * 0.7), hi = mul(mixc(A, B, 0.6), c);
      m.tri(P(i, 0, 1), P(i, T[i], 0.92), P(i1, 0, 1), lo, hi, lo);
      m.tri(P(i1, 0, 1), P(i, T[i], 0.92), P(i1, T[i1], 0.92), lo, hi, hi);
      m.tri(P(i, T[i], 0.92), tip, P(i1, T[i1], 0.92), hi, B, hi);
    }
    return m.build();
  });
}

let crystalLive: THREE.MeshStandardMaterial | null = null, crystalDull: THREE.MeshStandardMaterial | null = null;
/** Kristallmaterial: leuchtend (Sternenherz wach) oder matt */
export function crystalMaterial(live: boolean): THREE.MeshStandardMaterial {
  if (live) return (crystalLive ??= new THREE.MeshStandardMaterial({ vertexColors: true, emissive: new THREE.Color('#3f86ff'), emissiveIntensity: 1.25, roughness: 0.12, metalness: 0.1 }));
  return (crystalDull ??= new THREE.MeshStandardMaterial({ vertexColors: true, color: '#aab2be', emissive: new THREE.Color('#27303c'), emissiveIntensity: 0.4, roughness: 0.3 }));
}

/** Kohlenmeiler (Fuß Ø 3 m, Höhe 1,6): Soden, Erddecke mit Rissen und Asche, Haube; Scheite schauen am Fuß heraus */
export function kilnGeo(): THREE.BufferGeometry {
  return cached('kiln', () => {
    const m = new Mesh(), sod = rgb('#5f6e3a'), dry = rgb('#8a7f4c'), earth = rgb('#54463a'), ash = rgb('#8d877e'), soot = rgb('#1d1916');
    const prof = smoothProfile([[1.5, -0.06], [1.47, 0.14], [1.38, 0.42], [1.2, 0.8], [0.93, 1.14], [0.6, 1.38], [0.34, 1.5], [0.26, 1.58], [0.2, 1.6], [0.17, 1.48], [0, 1.4]], 3), n = prof.length - 1;
    const bump = (a: number, y: number): number => 0.05 * sin(a * 3 + y * 2) + 0.035 * sin(a * 8 - y * 7) + 0.02 * sin(a * 19 + y * 23) + 0.018 * sin(a * 31 - y * 11);
    m.grid(56, n, true, (u, _v, _i, j) => { const [r, y] = prof[j], a = u * TAU, row = floor(y / 0.17), step = y < 0.62 ? 0.045 * (1 - ((y / 0.17) % 1)) + 0.02 * (abs(sin(a * 9 + row * 1.6)) < 0.14 ? -1 : 0) : 0, q = r + (r > 0.25 ? bump(a, y) + step : 0); return [sin(a) * q, y + (r < 0.3 ? 0 : 0.02 * sin(a * 5)), cos(a) * q]; },
      (u, _v, p) => {
        const a = u * TAU, y = p[1], r = hypot(p[0], p[2]), row = floor(y / 0.17), joint = abs(sin(a * 9 + row * 1.6)) < 0.16 ? 0.62 : 1;
        if (r < 0.24) return soot;
        const grass = mul(mixc(sod, dry, 0.5 + 0.5 * sin(a * 7 + row * 3)), joint * (0.75 + 0.35 * ((y / 0.17) % 1)));
        let c = mixc(grass, mul(earth, 0.85 + 0.3 * sin(a * 13 + y * 9)), smooth(0.5, 0.74, y + 0.09 * sin(a * 6)));
        c = mixc(c, ash, 0.6 * smooth(0.35, 0.9, sin(a * 4 + y * 6) * sin(a * 9 - y * 5)) * smooth(0.6, 1, y));
        const crack = abs(sin(a * 6 + 1.4 * sin(y * 7) + 0.5 * sin(y * 19)));
        return mul(mixc(c, soot, smooth(1.3, 1.56, y) * 0.85), y > 0.7 && crack < 0.07 ? 0.35 : 1);
      });
    return m.build();
  });
}

export function charcoalKiln(k: Kit, e: PartEnv): void {
  k.geo(kilnGeo(), e.b2.earthVC, 0, 0, 0, 1, 1, 1, { ...KC, uvScale: 1.2 });
  // Fußscheite rundum, an der Zündöffnung angekohlt
  for (let i = 0; i < 30; i++) { const a = (i / 30) * TAU + sin(i * 5) * 0.05, open = abs(((a - 1.38 + 9.42) % TAU) - PI) < 0.28, r = 1.36; k.geo(open ? charLogGeo(i % 3) : billetGeo((i % 3) as 0 | 1 | 2, i % 5), open ? e.b2.soot : e.W, sin(a) * r, 0.07 + (i % 2) * 0.04, cos(a) * r, 0.075, 0.075, 0.52, { ...KC, ry: a, rx: -0.08 }); }
  const mouth = k.at(sin(1.38) * 1.38, 0, cos(1.38) * 1.38, 1.38);
  mouth.sphere(e.b2.void, 0.17, 0.2, 0.08, 0, 0.2, 0.05, { w: 12, h: 8 });
  for (const [x, z, s] of [[-0.25, 0.12, 0.13], [0.26, 0.1, 0.15], [0.05, 0.26, 0.09]] as const) mouth.geo(rockGeo(955, 1, 0.42), e.b2.rockVC, x, s * 0.5, z, s * 1.2, s, s, { color: '#6c655c', ry: x * 9 });
  mouth.geo(cached('kilnash', () => { const m = new Mesh(); m.grid(18, 3, true, (u, v) => { const a = u * TAU, r = v * (0.42 + 0.08 * sin(a * 3)); return [cos(a) * r, 0.035 * (1 - v * v), sin(a) * r * 0.8]; }, (u, v) => mul(rgb('#7d776f'), 0.5 + 0.5 * v + 0.1 * sin(u * 40)), true); return m.build(); }), e.b2.earthVC, 0, 0.004, 0.42, 1, 1, 1, { ...KC, cast: false });
  // Trittleiter aus zwei Stangen mit eingeschlagenen Sprossen
  const lk = k.at(-1.02, 0, 0.9, -0.85);
  for (const s of [-1, 1]) lk.geo(poleGeo([[s * 0.2, 0.02, 0.62], [s * 0.18, 0.75, 0.12], [s * 0.15, 1.42, -0.5]], 0.034, 0.028, 3 + s, '#7a6248'), e.W, 0, 0, 0, 1, 1, 1, KC);
  for (let i = 0; i < 5; i++) { const t = 0.14 + i * 0.18; lk.rod(e.W, -0.24, 0.05 + t * 1.42, 0.64 - t * 1.16, 0.24, 0.06 + t * 1.42, 0.64 - t * 1.16, 0.019, { seg: 7, color: '#94754e' }); }
  // aufgesetzter Holzstapel zwischen zwei Pfosten
  const sk = k.at(2.1, 0, 0);
  for (const z of [-0.78, 0.78]) sk.geo(poleGeo([[0, -0.1, z], [0.02, 0.5, z], [0, 0.95, z * 1.02]], 0.035, 0.03, 4, '#6a5238'), e.W, 0, 0, 0, 1, 1, 1, KC);
  const rnd = mulberry32(88);
  for (let row = 0; row < 5; row++) for (let i = 0; i < 7 - (row === 4 ? 2 : 0); i++) sk.geo(billetGeo(floor(rnd() * 3) as 0 | 1 | 2, floor(rnd() * 6)), e.W, (rnd() - 0.5) * 0.06, 0.09 + row * 0.165, -0.63 + i * 0.21 + (row % 2) * 0.05, 0.1, 0.09, 0.95 + rnd() * 0.1, { ...KC, ry: PI / 2 + (rnd() - 0.5) * 0.06, rz: rnd() * 6 });
}

/** Plane über Säcken (Breite 1,5, Länge 2,9): Fuß an der Bordwand bei y = 0, hinten rechts zurückgeschlagen */
export function tarpGeo(color: string): THREE.BufferGeometry {
  return cached(`tarp:${color}`, () => {
    const m = new Mesh(), C = rgb(color), D = mul(C, 0.6), seam = rgb('#8a7a5c'), nu = 34, nv = 34;
    const load = (x: number, z: number): number => [[-0.3, -0.95, 0.4], [0.34, -0.8, 0.44], [0, -0.3, 0.52], [-0.36, 0.25, 0.44], [0.32, 0.35, 0.47], [0, 0.95, 0.36]].reduce((s, [a, b, h]) => max(s, h * exp(-(((x - a) / 0.36) ** 2) - ((z - b) / 0.42) ** 2)), 0.1);
    const hat = (u: number, v: number): V3 => {
      const x = (u - 0.5) * 1.98, z = (v - 0.5) * 3.22, ex = max(0, abs(x) - 0.79), ez = max(0, abs(z) - 1.49), q = min(abs(x), 0.8) * Math.sign(x), w = min(abs(z), 1.5) * Math.sign(z);
      const sag = 0.25 * load(q, w) + 0.75 * load(q * 0.96, w) * smooth(0.82, 0.5, abs(q)), fold = 0.018 * sin(z * 13) * smooth(0.6, 0.95, abs(x)) + 0.018 * sin(x * 17) * smooth(1.2, 1.55, abs(z));
      return [q + Math.sign(x) * (0.01 + ex * 0.08 + fold), 0.02 + sag * (abs(w) > 1.44 ? 0.4 : 1) - ex * 0.95 - ez * 0.95 + 0.006 * sin(x * 23 + z * 17), w + Math.sign(z) * (0.01 + ez * 0.08 + fold)];
    };
    for (const s of [1, -1]) m.grid(nu, nv, false, (u, v) => { const p = hat(u, v); return s > 0 ? p : [p[0] * 0.995, p[1] - 0.006, p[2] * 0.995]; }, (u, v, p) => { const st = abs(u - 0.33) < 0.012 || abs(u - 0.67) < 0.012; return mul(st ? seam : mixc(D, C, 0.45 + 0.9 * p[1] + 0.12 * sin(u * 31 + v * 23)), s > 0 ? 1 : 0.55); }, s > 0);
    return m.build();
  });
}

/** Büschel Schafwolle, liegt auf y = 0 (≈ 0,16 breit) */
export function woolTuftGeo(seed: number, color = '#e9e2d2'): THREE.BufferGeometry {
  return cached(`wool:${seed}|${color}`, () => { const m = new Mesh(), rnd = mulberry32(seed * 7 + 1), C = rgb(color); for (let i = 0; i < 9; i++) { const a = rnd() * TAU, r = rnd() * 0.05, c = mul(C, 0.75 + rnd() * 0.3), k = 0.02 + rnd() * 0.018; m.tube(Array.from({ length: 7 }, (_, j) => { const t = j / 6, b = a + t * 4.5; return [cos(a) * r + cos(b) * k * (1 + t), 0.014 + 0.02 * sin(t * PI), sin(a) * r + sin(b) * k * (1 + t)] as V3; }), [0.004, 0.009, 0.011, 0.011, 0.009, 0.006, 0.001], 5, c); } return m.build(); });
}

let foxGeo: THREE.BufferGeometry | null = null;
/** geduckt sitzende Füchsin aus dem Tiermodell (Blick +Z), als feste Geometrie */
export function crouchedFoxGeo(): THREE.BufferGeometry {
  if (foxGeo) return foxGeo;
  const rig = new AnimalRig('fox', 0);
  rig.pose({ way: 0, walk: 0, graze: 0.28, look: 0.35, time: 0.4 });
  const bone = (n: string): THREE.Object3D | undefined => rig.root.getObjectByName(n);
  rig.root.traverse((o) => { if (/^(hind|fore)[LR]$/.test(o.name)) o.rotation.x += o.name.startsWith('hind') ? -0.95 : 0.75; if (/^(hind|fore)Low[LR]$/.test(o.name)) o.rotation.x += o.name.startsWith('hind') ? 1.7 : -1.35; });
  const tail = bone('tail');
  if (tail) tail.rotation.y += 0.7;
  rig.root.updateMatrixWorld(true);
  const src = rig.mesh.geometry, p = src.getAttribute('position'), g = new THREE.BufferGeometry(), out = new Float32Array(p.count * 3), v = new THREE.Vector3();
  let low = 9;
  for (let i = 0; i < p.count; i++) { rig.mesh.getVertexPosition(i, v).applyMatrix4(rig.mesh.matrixWorld); v.toArray(out, i * 3); low = min(low, v.y); }
  for (let i = 1; i < out.length; i += 3) out[i] -= low;
  g.setAttribute('position', new THREE.BufferAttribute(out, 3));
  g.setAttribute('color', src.getAttribute('color').clone());
  g.setIndex(src.index!.clone());
  g.computeVertexNormals();
  return (foxGeo = g);
}

/** Handglocke am Bügel (Mitte Krone bei y = 0, hängt nach unten; Ø 0,26) */
export function alarmBellGeo(): THREE.BufferGeometry {
  return turnedGeo([[0, 0], [0.03, -0.002], [0.05, -0.02], [0.062, -0.07], [0.078, -0.13], [0.105, -0.185], [0.13, -0.215], [0.132, -0.228], [0.12, -0.228], [0.095, -0.18], [0.06, -0.08], [0, -0.04]], 26, '#b08c42', 3);
}

/** Findling-Gruppe: ein großer Brocken mit zwei Begleitern (Sitzplätze, Wegmarken) */
export function cragCluster(k: Kit, e: PartEnv, seed: number, s: number, tone: string, moss = 1): void {
  k.geo(cragGeo(seed, s, s * 0.7, s * 0.85, tone, moss, 7, s * 0.8), e.b2.rockVC, 0, s * 0.4, 0, 1, 1, 1, { ...KC, uvScale: 1.6 });
  k.geo(cragGeo(seed + 1, s * 0.45, s * 0.32, s * 0.4, shade(tone, 0.92), moss, 4, s * 0.5), e.b2.rockVC, s * 0.95, s * 0.14, s * 0.35, 1, 1, 1, { ...KC, uvScale: 1.6 });
}
export type { RGB };
void sqrt;
