import * as THREE from 'three';

/**
 * Einfache Zweitform für kleine, fein modellierte Teile (Version 3.2.0).
 *
 * Krüge, Mauersteine, Räder oder Pilze haben seit 3.2 leicht 100 bis 1 000 Dreiecke. Aus der Entfernung, im
 * Schattenbild und auf „Niedrig“ sieht man davon nichts. `plainForm` fasst die Eckpunkte eines Teils in einem groben
 * Raster zusammen (je Rasterzelle bleibt der äußerste Punkt, die Umrisse bleiben also stehen) und nimmt das gröbste
 * Raster, dessen Abweichung unter der Fehlergrenze bleibt: Ein gefaster Stein wird zum Quader, ein Krug zum Achtkant.
 * Farben und Texturlage kommen unverändert von einem Eckpunkt der alten Form. Teile, die sich so nicht vereinfachen
 * lassen (Blätter, dünne schräge Stäbe, fein gemusterte Farben), behalten ihre Form.
 */

/** erst ab so vielen Dreiecken lohnt eine Zweitform */
export const PLAIN_MIN_TRIS = 40;
/** darüber sind es zusammengefasste Netze, keine Einzelteile */
export const PLAIN_MAX_TRIS = 12000;
/** größte Ausdehnung (m); Wände, Dächer und Gelände haben eigene Fernformen */
export const PLAIN_MAX_SIZE = 3.2;

/** Zweitformen eines Teils; null = die alte Form (bzw. `near` auch in der Ferne) behalten */
export interface PlainForms {
  /** aus der Nähe nicht zu unterscheiden (Abweichung im Mittel höchstens 1,3 cm, bei Kleinem viel weniger) – für „Niedrig“ */
  near: THREE.BufferGeometry | null;
  /** für Entfernung und Schattenbild (im Mittel höchstens 2,5 cm) */
  far: THREE.BufferGeometry | null;
}

const NONE: PlainForms = { near: null, far: null };
const cache = new WeakMap<THREE.BufferGeometry, Map<string, PlainForms>>();

/** Zweitformen zu `geo` in der Größe, die es mit der Skalierung sx/sy/sz hat */
export function plainForm(geo: THREE.BufferGeometry, sx = 1, sy = 1, sz = 1): PlainForms {
  if (!geo.boundingBox) geo.computeBoundingBox();
  const bb = geo.boundingBox!, dx = (bb.max.x - bb.min.x) * sx, dy = (bb.max.y - bb.min.y) * sy, dz = (bb.max.z - bb.min.z) * sz;
  const D = Math.max(dx, dy, dz, 1e-6);
  // Proportion auf Viertel runden: gleiche Bausteine in leicht verschiedener Größe teilen sich die Form
  const q = (v: number): number => Math.max(1, Math.round((v / D) * 4));
  const key = `${q(dx)},${q(dy)},${q(dz)},${Math.round(Math.log2(D) * 2)}`;
  let m = cache.get(geo);
  if (!m) cache.set(geo, (m = new Map()));
  let g = m.get(key);
  if (g === undefined) {
    // Fehlergrenze in Einheiten des Netzes: Bausteine mit Kantenlänge 1 werden erst durch die Matrix groß oder klein
    m.set(key, (g = simplify(geo, q(dx) / 4, q(dy) / 4, q(dz) / 4, D, [dx / Math.max(1e-6, bb.max.x - bb.min.x), dy / Math.max(1e-6, bb.max.y - bb.min.y), dz / Math.max(1e-6, bb.max.z - bb.min.z)])));
  }
  return g;
}

/** Rasterfeinheit entlang der längsten Seite, grob → fein */
const STEPS = [2, 3, 4, 5, 8, 12];

function simplify(geo: THREE.BufferGeometry, rx: number, ry: number, rz: number, size: number, scale: number[]): PlainForms {
  const P = geo.getAttribute('position'), idx = geo.index, corners = idx ? idx.count : P.count, tris = Math.floor(corners / 3);
  if (!geo.getAttribute('normal')) return NONE;
  // erlaubte Abweichung in Metern, nach Größe
  const strict = Math.max(0.006, Math.min(0.025, size * 0.045)), loose = Math.max(0.01, Math.min(0.05, size * 0.09));
  let far: THREE.BufferGeometry | null = null;
  for (const n of STEPS) {
    if (n > 5 && tris < 600) break; // feinere Raster nur für große Netze (Liegefiguren, Haufen)
    const cells = (r: number): number => Math.max(2, Math.min(n, Math.ceil(r * n - 0.01)));
    const r = cluster(geo, cells(rx), cells(ry), cells(rz), corners);
    if (r.tris > tris * 0.6) break; // feiner wird es nicht mehr lohnend
    if (r.fit < 0.7 || r.tone > 0.1) continue;
    if (r.fit >= 0.8 && r.tone <= 0.05 && r.near(strict, scale)) {
      const near = r.build();
      return { near, far: far ?? near };
    }
    if (!far && r.near(loose, scale)) far = r.build();
  }
  return far ? { near: null, far } : NONE;
}

/** Attribut als dichtes Feld (ohne Kopie, wenn es schon eines ist) */
function flat(geo: THREE.BufferGeometry, name: string): Float32Array | null {
  const a = geo.getAttribute(name);
  if (!a) return null;
  if (a.array instanceof Float32Array && !(a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) return a.array;
  return Float32Array.from({ length: a.count * a.itemSize }, (_, i) => a.getComponent(Math.floor(i / a.itemSize), i % a.itemSize));
}

interface Coarse {
  tris: number;
  /** erhaltener Anteil der Oberfläche */
  fit: number;
  /** mittlere Farbabweichung zur alten Form */
  tone: number;
  /** liegen die alten Eckpunkte (Stichprobe) im Mittel höchstens `tol`/2 m, keiner mehr als 1,5 × `tol` neben der neuen Fläche? */
  near(tol: number, scale: number[]): boolean;
  build(): THREE.BufferGeometry;
}

/** ein Durchgang mit festem Raster */
function cluster(geo: THREE.BufferGeometry, nx: number, ny: number, nz: number, corners: number): Coarse {
  const P = flat(geo, 'position')!, N = flat(geo, 'normal')!, U = flat(geo, 'uv'), C = geo.getAttribute('color')?.itemSize === 3 ? flat(geo, 'color') : null, idx = geo.index?.array;
  const bb = geo.boundingBox!, lo = bb.min, wx = Math.max(1e-6, bb.max.x - lo.x), wy = Math.max(1e-6, bb.max.y - lo.y), wz = Math.max(1e-6, bb.max.z - lo.z);
  const total = nx * ny * nz, vc = P.length / 3, cellOf = new Int32Array(vc), rep = new Int32Array(total).fill(-1), far = new Float32Array(total).fill(-1);
  for (let i = 0; i < vc; i++) {
    const x = (P[i * 3] - lo.x) / wx, y = (P[i * 3 + 1] - lo.y) / wy, z = (P[i * 3 + 2] - lo.z) / wz;
    const c = Math.min(nx - 1, (x * nx) | 0) + nx * (Math.min(ny - 1, (y * ny) | 0) + ny * Math.min(nz - 1, (z * nz) | 0));
    cellOf[i] = c;
    const d = (x - 0.5) ** 2 + (y - 0.5) ** 2 + (z - 0.5) ** 2;
    if (d > far[c]) { far[c] = d; rep[c] = i; }
  }
  // Lage des bleibenden Punkts je Zelle. Beim gröbsten Raster (acht Ecken) zählt je Achse der äußerste Wert: Ein gefaster
  // Balken wird so zum Quader voller Länge. Mit einem Punkt der Fase wäre er bis 2 cm zu kurz, und am Stoß zweier Hölzer
  // blitzte die Wand dahinter durch.
  const at = new Float32Array(total * 3);
  for (let c = 0; c < total; c++) if (rep[c] >= 0) for (let k = 0; k < 3; k++) at[c * 3 + k] = P[rep[c] * 3 + k];
  if (total === 8) {
    for (let i = 0; i < vc; i++) {
      const c = cellOf[i];
      for (let k = 0; k < 3; k++) {
        const v = P[i * 3 + k], hi = (c >> k) & 1;
        if (hi ? v > at[c * 3 + k] : v < at[c * 3 + k]) at[c * 3 + k] = v;
      }
    }
  }
  // je Zelle Gruppen ähnlicher Normalen: Kanten bleiben hart, Rundungen weich
  const groupOf = new Int32Array(vc), gCell: number[] = [], acc: number[][] = [], pick: number[] = [], ofCell: number[][] = [];
  for (let i = 0; i < vc; i++) {
    const c = cellOf[i], x = N[i * 3], y = N[i * 3 + 1], z = N[i * 3 + 2], list = (ofCell[c] ??= []);
    let g = -1;
    for (const k of list) { const a = acc[k]; if (a[0] * x + a[1] * y + a[2] * z > 0.78 * Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2])) { g = k; break; } }
    if (g < 0) { g = acc.length; acc.push([0, 0, 0]); gCell.push(c); list.push(g); pick.push(i); }
    const a = acc[g];
    a[0] += x; a[1] += y; a[2] += z;
    // Vertreter der Gruppe: der Eckpunkt, der dem bleibenden Punkt am nächsten liegt – er gibt Farbe und Texturlage
    const v = rep[c], w = pick[g];
    if ((P[i * 3] - P[v * 3]) ** 2 + (P[i * 3 + 1] - P[v * 3 + 1]) ** 2 + (P[i * 3 + 2] - P[v * 3 + 2]) ** 2 < (P[w * 3] - P[v * 3]) ** 2 + (P[w * 3 + 1] - P[v * 3 + 1]) ** 2 + (P[w * 3 + 2] - P[v * 3 + 2]) ** 2) pick[g] = i;
    groupOf[i] = g;
  }
  let tone = 0;
  if (C) {
    for (let i = 0; i < vc; i++) { const w = pick[groupOf[i]]; tone += Math.abs(C[i * 3] - C[w * 3]) + Math.abs(C[i * 3 + 1] - C[w * 3 + 1]) + Math.abs(C[i * 3 + 2] - C[w * 3 + 2]); }
    tone /= vc * 3;
  }
  const seen = new Set<number>(), out: number[] = [];
  let before = 0, after = 0;
  const cross = (S: Float32Array, a: number, b: number, c: number, r: Float64Array): number => {
    a *= 3; b *= 3; c *= 3;
    const x = S[a], y = S[a + 1], z = S[a + 2], ux = S[b] - x, uy = S[b + 1] - y, uz = S[b + 2] - z, vx = S[c] - x, vy = S[c + 1] - y, vz = S[c + 2] - z;
    r[0] = uy * vz - uz * vy; r[1] = uz * vx - ux * vz; r[2] = ux * vy - uy * vx;
    return Math.sqrt(r[0] * r[0] + r[1] * r[1] + r[2] * r[2]) / 2;
  };
  const r0 = new Float64Array(3), r1 = new Float64Array(3);
  for (let t = 0; t + 2 < corners; t += 3) {
    const a = idx ? idx[t] : t, b = idx ? idx[t + 1] : t + 1, c = idx ? idx[t + 2] : t + 2;
    before += cross(P, a, b, c, r0);
    const A = cellOf[a], B = cellOf[b], K = cellOf[c];
    if (A === B || B === K || A === K) continue;
    // gleiche Zellen in gleicher Umlaufrichtung nur einmal
    const s = A < B && A < K ? [A, B, K] : B < K ? [B, K, A] : [K, A, B], key = (s[0] * total + s[1]) * total + s[2];
    if (seen.has(key)) continue;
    const area = cross(at, A, B, K, r1);
    if (area < 1e-9 || r0[0] * r1[0] + r0[1] * r1[1] + r0[2] * r1[2] <= 0) continue; // umgeklappt oder entartet
    seen.add(key);
    after += area;
    out.push(groupOf[a], groupOf[b], groupOf[c]);
  }
  return {
    tris: out.length / 3,
    fit: before > 0 ? Math.min(after, before * before / Math.max(after, 1e-9)) / before : 0,
    tone,
    near: (tol, [kx, ky, kz]) => {
      const t: number[] = [];
      for (let i = 0; i < out.length; i++) { const v = gCell[out[i]] * 3; t.push(at[v] * kx, at[v + 1] * ky, at[v + 2] * kz); }
      const step = Math.max(1, Math.floor(vc / 48));
      let sum = 0, count = 0;
      for (let i = 0; i < vc; i += step, count++) {
        const d = surfaceDistance(P[i * 3] * kx, P[i * 3 + 1] * ky, P[i * 3 + 2] * kz, t, tol * 0.25);
        if (d > tol * 1.5) return false;
        sum += d;
      }
      return sum / count <= tol * 0.5;
    },
    build: () => {
      const n = out.length, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = C ? new Float32Array(n * 3) : null;
      for (let i = 0; i < n; i++) {
        const g = out[i], a = acc[g], v = gCell[g], l = Math.hypot(a[0], a[1], a[2]) || 1;
        pos[i * 3] = at[v * 3]; pos[i * 3 + 1] = at[v * 3 + 1]; pos[i * 3 + 2] = at[v * 3 + 2];
        nor[i * 3] = a[0] / l; nor[i * 3 + 1] = a[1] / l; nor[i * 3 + 2] = a[2] / l;
        if (U) { uv[i * 2] = U[pick[g] * 2]; uv[i * 2 + 1] = U[pick[g] * 2 + 1]; }
        if (col && C) { col[i * 3] = C[pick[g] * 3]; col[i * 3 + 1] = C[pick[g] * 3 + 1]; col[i * 3 + 2] = C[pick[g] * 3 + 2]; }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      return g;
    },
  };
}

const _t = new THREE.Triangle(), _p = new THREE.Vector3(), _c = new THREE.Vector3();

/** Abstand eines Punkts zur Dreiecksliste `t` (9 Zahlen je Dreieck); unter `enough` wird nicht weiter gesucht */
function surfaceDistance(x: number, y: number, z: number, t: number[], enough: number): number {
  _p.set(x, y, z);
  let best = Infinity;
  for (let i = 0; i < t.length && best > enough; i += 9) {
    _t.a.set(t[i], t[i + 1], t[i + 2]);
    _t.b.set(t[i + 3], t[i + 4], t[i + 5]);
    _t.c.set(t[i + 6], t[i + 7], t[i + 8]);
    best = Math.min(best, _t.closestPointToPoint(_p, _c).distanceTo(_p));
  }
  return best;
}
