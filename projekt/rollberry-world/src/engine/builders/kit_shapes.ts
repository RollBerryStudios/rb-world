import * as THREE from 'three';

/**
 * Grundformen des Baukastens B2 in fertiger Größe (Version 3.2): Quader mit gerundeten Kanten und Rundhölzer mit
 * Maserung in Längsrichtung. Früher waren alle Möbel und Requisiten Einheitswürfel mit Box-Projektion – die Maserung
 * lief quer durch waagrechte Balken, und keine Kante fing Licht.
 */

export interface ShapeLook {
  /** Holz: Texturkoordinaten längs der längsten Achse (Meter je Wiederholung) statt Box-Projektion */
  grain?: number;
  /** Verschiebung des Texturausschnitts und Tonwert dieses Teils (0…1) */
  seed: number;
  /** Grundfarbe: Vertex-Farben mit hellen, abgegriffenen Kanten und dunklerem Hirnholz */
  color?: THREE.Color;
  /** Aufhellung der Kanten (1 = keine) */
  wear?: number;
}

/** kleinste Kantenlänge, ab der eine Fase sichtbar ist */
export const MIN_BEVEL_SIDE = 0.012;

/** Fasenbreite für einen Quader dieser Größe */
export function bevelFor(w: number, h: number, d: number): number {
  return Math.min(0.016, Math.min(w, h, d) * 0.17);
}

/** Tonwert eines Teils: ±7 % um 1, aus dem Zufallswert */
const toneOf = (seed: number): number => 0.93 + ((seed * 7.31) % 1) * 0.14;

/**
 * Quader w × h × d um den Ursprung mit Fase `b` (0 = scharfe Kanten). Die Normalen der Flächen laufen über die Fase
 * weich ineinander, sie wirkt daher rund. Nicht indiziert: 44 Dreiecke mit Fase, 12 ohne.
 */
export function boxShape(w: number, h: number, d: number, b: number, look: ShapeLook): THREE.BufferGeometry {
  const size = [w, h, d];
  // Längsachse G; A, B ergänzen rechtshändig (A × B = G)
  const G = d > w && d > h ? 2 : w > h ? 0 : 1;
  const A = (G + 1) % 3, B = (G + 2) % 3;
  const ha = size[A] / 2, hb = size[B] / 2, hg = size[G] / 2;
  const quads = b > 0;
  const n = quads ? 44 * 3 : 12 * 3;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = look.grain ? new Float32Array(n * 2) : null;
  const col = look.color ? new Float32Array(n * 3) : null;
  const tone = toneOf(look.seed);
  const wear = tone * (look.wear ?? 1.16), endTone = tone * (look.grain ? 0.84 : 0.97);
  const du = (look.seed * 13.7) % 1, dv = (look.seed * 5.3) % 1, sc = look.grain ?? 1;
  let i = 0;
  // Ecke: Lage (a, b, g), Normalenachse, Vorzeichen, Umfangsmaß s (für u)
  type V = [a: number, b: number, g: number, axis: 0 | 1 | 2, sign: number, s: number];
  const put = (v: V, f: number, end: boolean): void => {
    pos[i * 3 + A] = v[0];
    pos[i * 3 + B] = v[1];
    pos[i * 3 + G] = v[2];
    nor[i * 3 + (v[3] === 0 ? A : v[3] === 1 ? B : G)] = v[4];
    if (uv) {
      // Mantel: u um den Umfang, v längs; Hirnholz: gestauchte Fasern
      uv[i * 2] = du + (end ? v[0] : v[5]) / sc;
      uv[i * 2 + 1] = dv + (end ? v[1] * 0.22 : v[2]) / sc;
    }
    if (col && look.color) {
      col[i * 3] = Math.min(1, look.color.r * f);
      col[i * 3 + 1] = Math.min(1, look.color.g * f);
      col[i * 3 + 2] = Math.min(1, look.color.b * f);
    }
    i++;
  };
  const tri = (p: V, q: V, r: V, f: number, end = false): void => {
    put(p, f, end);
    put(q, f, end);
    put(r, f, end);
  };
  const quad = (p: V, q: V, r: V, s: V, f: number, end = false): void => {
    tri(p, q, r, f, end);
    tri(p, r, s, f, end);
  };
  // Querschnitt gegen den Uhrzeigersinn: [a, b, Achse, Vorzeichen]
  const sec: [number, number, 0 | 1, number][] = quads
    ? [[ha, b - hb, 0, 1], [ha, hb - b, 0, 1], [ha - b, hb, 1, 1], [b - ha, hb, 1, 1], [-ha, hb - b, 0, -1], [-ha, b - hb, 0, -1], [b - ha, -hb, 1, -1], [ha - b, -hb, 1, -1]]
    : [[ha, -hb, 0, 1], [ha, hb, 0, 1], [ha, hb, 1, 1], [-ha, hb, 1, 1], [-ha, hb, 0, -1], [-ha, -hb, 0, -1], [-ha, -hb, 1, -1], [ha, -hb, 1, -1]];
  const s: number[] = [0];
  for (let k = 0; k < 8; k++) s.push(s[k] + Math.hypot(sec[(k + 1) % 8][0] - sec[k][0], sec[(k + 1) % 8][1] - sec[k][1]));
  const g1 = hg - b;
  const side = (k: number, g: number, at = s[k]): V => [sec[k % 8][0], sec[k % 8][1], g, sec[k % 8][2], sec[k % 8][3], at];
  for (let k = 0; k < 8; k++) {
    if (k % 2 && !quads) continue;
    quad(side(k, -g1), side(k + 1, -g1, s[k + 1]), side(k + 1, g1, s[k + 1]), side(k, g1), k % 2 ? wear : tone);
  }
  // Stirnflächen
  const ca = ha - b, cb = hb - b;
  const corner: [number, number][] = [[ca, -cb], [ca, cb], [-ca, cb], [-ca, -cb]];
  for (const e of [1, -1]) {
    const cap = (k: number): V => [corner[k % 4][0], corner[k % 4][1], e * hg, 2, e, s[(k * 2) % 8]];
    if (quads) {
      for (let k = 0; k < 4; k++) {
        const p = side(k * 2, e * g1), q = side(k * 2 + 1, e * g1), r = side(k * 2 + 2, e * g1, s[k * 2 + 2]);
        const c0 = cap(k), c1 = cap(k + 1);
        c0[5] = p[5];
        c1[5] = q[5];
        if (e > 0) {
          quad(p, q, c1, c0, wear);
          tri(q, r, c1, wear);
        } else {
          quad(q, p, c0, c1, wear);
          tri(r, q, c1, wear);
        }
      }
    }
    if (e > 0) quad(cap(0), cap(1), cap(2), cap(3), endTone, true);
    else quad(cap(3), cap(2), cap(1), cap(0), endTone, true);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/**
 * Rundholz aus einem Einheitszylinder (`GEO.cyl`: Radius 1, Höhe 1): Maserung um den Umfang abgerollt und längs der
 * Achse, Stirnflächen mit gestauchter Faser. `r`/`h` = spätere Skalierung in Metern.
 */
export function logShape(src: THREE.BufferGeometry, r: number, h: number, look: ShapeLook): THREE.BufferGeometry {
  const g = src.index ? src.toNonIndexed() : src.clone();
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), t = g.getAttribute('uv') as THREE.BufferAttribute;
  const sc = look.grain ?? 2, du = (look.seed * 13.7) % 1, dv = (look.seed * 5.3) % 1, around = Math.PI * 2 * r;
  const col = look.color ? new Float32Array(p.count * 3) : null;
  const tone = toneOf(look.seed);
  for (let i = 0; i < p.count; i++) {
    const end = Math.abs(n.getY(i)) > 0.95;
    if (end) t.setXY(i, du + (p.getX(i) * r) / sc, dv + (p.getZ(i) * r * 0.22) / sc);
    else t.setXY(i, du + (t.getX(i) * around) / sc, dv + (p.getY(i) * h) / sc);
    if (col && look.color) {
      const f = tone * (end ? 0.9 : 1);
      col[i * 3] = Math.min(1, look.color.r * f);
      col[i * 3 + 1] = Math.min(1, look.color.g * f);
      col[i * 3 + 2] = Math.min(1, look.color.b * f);
    }
  }
  if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
