import * as THREE from 'three';

/**
 * Geformte Körper aus weich verschmolzenen Gliedern (Version 3.0, für die Tiere).
 *
 * Ein Körper ist eine Liste von Gliedern: kegelige Kapseln zwischen zwei Punkten, jedes einem Knochen und einem Stoff
 * (Fell, Horn, Wolle …) zugeordnet. Ihre Abstandsfelder werden weich vereinigt – so geht die Schulter ohne Naht in den
 * Rumpf über. Die Oberfläche wird auf einem Gitter abgetastet („Surface Nets“), auf das Feld gezogen und bekommt dessen
 * Gradienten als Normalen. Aus den Abständen zu den Gliedern folgen auch Knochengewichte und Farbmischung.
 */
export type P3 = [number, number, number];

export interface Limb {
  a: P3;
  b: P3;
  /** Radius an a und b */
  ra: number;
  rb: number;
  bone: number;
  /** Stoffkennung für die Färbung */
  mat: string;
  /** Streckung quer (x) zur Breite des Glieds: < 1 schmaler */
  sx?: number;
  /** Weichheit der Verschmelzung mit dem Rest (m) */
  k?: number;
}

export interface Shape {
  limbs: Limb[];
  /** Aushöhlungen (Augenhöhlen, Maulspalte, Nasenloch): werden weich abgezogen, tragen weder Knochen noch Stoff */
  cuts?: Omit<Limb, 'bone' | 'mat'>[];
  /** Verschiebung der Oberfläche (m), z. B. Wollbüschel */
  relief?: (x: number, y: number, z: number, mat: string) => number;
  /** nichts unter dieser Höhe (flache Hufe) */
  floor?: number;
  /** Reichweite (m) der Umgebungsverdeckung je Ecke; ohne Angabe wird sie nicht berechnet */
  ao?: number;
}

export interface SkinData {
  pos: number[];
  nor: number[];
  idx: number[];
  /** je Ecke vier Knochen und Gewichte */
  si: number[];
  sw: number[];
  /** je Ecke Stoffanteile */
  mats: Map<string, number>[];
  /** je Ecke Offenheit 0 (tief in einer Höhle) … 1 (frei), nur mit `Shape.ao` */
  ao?: number[];
}

/** Glied mit vorgerechneten Größen (das Feld wird je Tier rund eine Million Mal abgefragt) */
class Seg {
  readonly ix: number;
  readonly dx: number;
  readonly dy: number;
  readonly dz: number;
  readonly inv: number;
  readonly ra: number;
  readonly dr: number;
  readonly q: number;
  readonly k: number;
  readonly ax: number;
  readonly ay: number;
  readonly az: number;
  readonly mat: string;
  readonly bone: number;
  constructor(l: Limb) {
    const sx = l.sx ?? 1;
    this.ix = 1 / sx;
    [this.ax, this.ay, this.az] = l.a;
    this.dx = (l.b[0] - l.a[0]) / sx;
    this.dy = l.b[1] - l.a[1];
    this.dz = l.b[2] - l.a[2];
    const len2 = this.dx * this.dx + this.dy * this.dy + this.dz * this.dz;
    this.inv = len2 > 1e-12 ? 1 / len2 : 0;
    this.ra = l.ra;
    this.dr = l.rb - l.ra;
    this.q = Math.min(1, sx * 0.5 + 0.5);
    this.k = l.k ?? 0.05;
    this.mat = l.mat;
    this.bone = l.bone;
  }
}

function limbDist(l: Seg, x: number, y: number, z: number): number {
  const px = (x - l.ax) * l.ix, py = y - l.ay, pz = z - l.az;
  let t = (px * l.dx + py * l.dy + pz * l.dz) * l.inv;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const qx = px - l.dx * t, qy = py - l.dy * t, qz = pz - l.dz * t;
  return (Math.sqrt(qx * qx + qy * qy + qz * qz) - l.ra - l.dr * t) * l.q;
}

export class Field {
  private d: Float64Array;
  /** Glieder, die gerade ausgewertet werden (blockweise eingeschränkt – der Rest ist zu weit weg, um mitzuwirken) */
  active: Seg[];
  readonly all: Seg[];
  private cuts: Seg[];
  constructor(readonly shape: Shape) {
    this.d = new Float64Array(shape.limbs.length);
    this.cuts = (shape.cuts ?? []).map((l) => new Seg({ ...l, bone: 0, mat: '' }));
    this.active = this.all = shape.limbs.map((l) => new Seg(l));
  }

  /** Glieder, die im Umkreis `r` um den Punkt die Oberfläche mitformen können */
  reaching(x: number, y: number, z: number, r: number): Seg[] {
    const limbs = this.all;
    let min = 1e9;
    for (let i = 0; i < limbs.length; i++) min = Math.min(min, (this.d[i] = limbDist(limbs[i], x, y, z)));
    // Dehnung quer (sx) und weiche Verschmelzung einrechnen
    return limbs.filter((l, i) => this.d[i] < min + 2.4 * r + l.k * 1.6);
  }

  at(x: number, y: number, z: number): number {
    const { relief, floor } = this.shape;
    let m = 1e9, near = 1e9, mat = '';
    for (const l of this.active) {
      const d = limbDist(l, x, y, z);
      if (d < near) {
        near = d;
        mat = l.mat;
      }
      const e = m - d, h = l.k - (e < 0 ? -e : e);
      if (e > 0) m = d;
      if (h > 0) m -= (h * h * 0.25) / l.k;
    }
    for (const l of this.cuts) {
      const d = -limbDist(l, x, y, z);
      const e = m - d, h = l.k - (e < 0 ? -e : e);
      if (e < 0) m = d;
      if (h > 0) m += (h * h * 0.25) / l.k;
    }
    if (relief && m < 0.12 && m > -0.12) m -= relief(x, y, z, mat);
    if (floor !== undefined) m = Math.max(m, floor - y);
    return m;
  }

  /** erster Treffer der Oberfläche vom Punkt `o` in Richtung `d` (Einheitsvektor) – zum Aufsetzen von Augen, Warzen, Nieten */
  hit(o: P3, d: P3, max = 1): P3 {
    this.active = this.all;
    let t = 0;
    for (let i = 0; i < 90 && t < max; i++) {
      const v = this.at(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t);
      if (v < 1e-4) break;
      t += v * 0.7;
    }
    return [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
  }

  normal(x: number, y: number, z: number, e: number, out: P3): P3 {
    const nx = this.at(x + e, y, z) - this.at(x - e, y, z);
    const ny = this.at(x, y + e, z) - this.at(x, y - e, z);
    const nz = this.at(x, y, z + e) - this.at(x, y, z - e);
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) return (out[0] = 0), (out[1] = 1), (out[2] = 0), out;
    out[0] = nx / l;
    out[1] = ny / l;
    out[2] = nz / l;
    return out;
  }

  /** Knochengewichte (vier stärkste) und Stoffanteile aus den Abständen zu den Gliedern */
  weights(x: number, y: number, z: number, soft: number): { si: number[]; sw: number[]; mats: Map<string, number> } {
    const limbs = this.all;
    let min = 1e9;
    for (let i = 0; i < limbs.length; i++) min = Math.min(min, (this.d[i] = limbDist(limbs[i], x, y, z)));
    const bones = new Map<number, number>();
    const mats = new Map<string, number>();
    for (let i = 0; i < limbs.length; i++) {
      const e = this.d[i] - min;
      if (e > soft * 4) continue; // unter der Schwelle für Knochen (2 %) und erst recht für den Stoff
      // größter Einfluss je Knochen/Stoff statt Summe: viele kurze Glieder eines Knochens ziehen nicht stärker
      const w = Math.exp(-e / soft), wm = Math.exp(-e / (soft * 0.35));
      const l = limbs[i];
      if (w > (bones.get(l.bone) ?? 0)) bones.set(l.bone, w);
      if (wm > (mats.get(l.mat) ?? 0)) mats.set(l.mat, wm);
    }
    const top = [...bones].sort((a, b) => b[1] - a[1]).slice(0, 4).filter((e) => e[1] > 0.02);
    const sum = top.reduce((s, e) => s + e[1], 0);
    const si = [0, 0, 0, 0], sw = [0, 0, 0, 0];
    top.forEach((e, i) => ((si[i] = e[0]), (sw[i] = e[1] / sum)));
    let ms = 0;
    for (const v of mats.values()) ms += v;
    for (const [k, v] of mats) mats.set(k, v / ms);
    return { si, sw, mats };
  }
}

/** Oberfläche des Feldes als Netz mit Kantenlänge ≈ `cell`; `soft` = Übergangsbreite der Knochengewichte (m) */
export function skinShape(shape: Shape, cell: number, soft: number): SkinData {
  const it = skinShapeSteps(shape, cell, soft);
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
  }
}

/** dasselbe in Teilschritten (je Gitterschicht einer), damit sich die Arbeit über mehrere Bilder verteilen lässt */
export function* skinShapeSteps(shape: Shape, cell: number, soft: number): Generator<void, SkinData, void> {
  const f = new Field(shape);
  const lo: P3 = [1e9, 1e9, 1e9], hi: P3 = [-1e9, -1e9, -1e9];
  // Rand: Verschmelzung und Relief tragen auf, dazu zwei Zellen Luft
  const pad = 0.05 + cell * 2 + Math.max(...shape.limbs.map((l) => l.k ?? 0.05)) * 0.6;
  for (const l of shape.limbs) {
    for (const [p, r] of [[l.a, l.ra], [l.b, l.rb]] as const) {
      for (let i = 0; i < 3; i++) {
        lo[i] = Math.min(lo[i], p[i] - r - pad);
        hi[i] = Math.max(hi[i], p[i] + r + pad);
      }
    }
  }
  const B = 4; // Blockkante: weit entfernte Blöcke werden übersprungen
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / cell / B) * B + 1);
  const [nx, ny, nz] = n;
  const val = new Float32Array(nx * ny * nz).fill(1);
  const at = (i: number, j: number, k: number): number => i + nx * (j + ny * k);
  const done = new Uint8Array(nx * ny * nz);
  const blocks: Seg[][] = [];
  const block = (i: number, j: number, k: number): number => Math.floor(i / B) + nx * (Math.floor(j / B) + ny * Math.floor(k / B));
  const reach = cell * B * 0.87 * 1.5 + 0.06;
  for (let k = 0; k < nz - 1; k += B) {
    for (let j = 0; j < ny - 1; j += B)
      for (let i = 0; i < nx - 1; i += B) {
        const cx = lo[0] + (i + B / 2) * cell, cy = lo[1] + (j + B / 2) * cell, cz = lo[2] + (k + B / 2) * cell;
        f.active = f.all;
        const c = f.at(cx, cy, cz);
        const far = Math.abs(c) > reach;
        if (!far) f.active = blocks[block(i, j, k)] = f.reaching(cx, cy, cz, B * cell * 0.87);
        for (let c2 = k; c2 <= k + B; c2++)
          for (let b = j; b <= j + B; b++)
            for (let a = i; a <= i + B; a++) {
              const q = at(a, b, c2);
              if (done[q]) continue;
              if (far) val[q] = c;
              else {
                val[q] = f.at(lo[0] + a * cell, lo[1] + b * cell, lo[2] + c2 * cell);
                done[q] = 1;
              }
            }
      }
    yield;
  }
  const out: SkinData = { pos: [], nor: [], idx: [], si: [], sw: [], mats: [], ao: shape.ao ? [] : undefined };
  const vid = new Int32Array(nx * ny * nz).fill(-1);
  const nn: P3 = [0, 1, 0];
  const E = [0, 1, 2, 3, 4, 5, 6, 7];
  const corner = new Float64Array(8);
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let inside = 0;
        for (const e of E) {
          corner[e] = val[at(i + (e & 1), j + ((e >> 1) & 1), k + (e >> 2))];
          if (corner[e] < 0) inside++;
        }
        if (inside === 0 || inside === 8) continue;
        f.active = blocks[block(i, j, k)] ?? f.all;
        let sx = 0, sy = 0, sz = 0, cnt = 0;
        for (const e of E)
          for (const bit of [1, 2, 4]) {
            const g = e | bit;
            if (g === e || corner[e] < 0 === corner[g] < 0) continue;
            const t = corner[e] / (corner[e] - corner[g]);
            sx += (e & 1) + (bit === 1 ? t : 0);
            sy += ((e >> 1) & 1) + (bit === 2 ? t : 0);
            sz += (e >> 2) + (bit === 4 ? t : 0);
            cnt++;
          }
        let x = lo[0] + (i + sx / cnt) * cell, y = lo[1] + (j + sy / cnt) * cell, z = lo[2] + (k + sz / cnt) * cell;
        for (let it = 0; it < 2; it++) {
          const d = f.at(x, y, z), e = cell * 0.25;
          const gx = f.at(x + e, y, z) - d, gy = f.at(x, y + e, z) - d, gz = f.at(x, y, z + e) - d;
          const s = Math.max(-cell * 0.6, Math.min(cell * 0.6, d)) / Math.max(Math.hypot(gx, gy, gz), 1e-9);
          x -= gx * s;
          y -= gy * s;
          z -= gz * s;
        }
        f.normal(x, y, z, cell * 0.35, nn);
        vid[at(i, j, k)] = out.pos.length / 3;
        out.pos.push(x, y, z);
        out.nor.push(nn[0], nn[1], nn[2]);
        const w = f.weights(x, y, z, soft);
        out.si.push(...w.si);
        out.sw.push(...w.sw);
        out.mats.push(w.mats);
        if (out.ao) {
          // Abstand zur nächsten Fläche entlang der Normale, in zwei Reichweiten
          const a = shape.ao!, h = a * 0.4;
          f.active = f.all;
          const near = f.at(x + nn[0] * h, y + nn[1] * h, z + nn[2] * h) / h, far = f.at(x + nn[0] * a, y + nn[1] * a, z + nn[2] * a) / a;
          out.ao.push(Math.max(0, Math.min(1, 0.45 * near + 0.55 * far)));
        }
      }
    yield;
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean): void => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) out.idx.push(a, c, b, a, d, c);
    else out.idx.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const v = val[at(i, j, k)] < 0;
        if (v !== val[at(i + 1, j, k)] < 0) quad(vid[at(i, j - 1, k - 1)], vid[at(i, j, k - 1)], vid[at(i, j, k)], vid[at(i, j - 1, k)], !v);
        if (v !== val[at(i, j + 1, k)] < 0) quad(vid[at(i - 1, j, k - 1)], vid[at(i - 1, j, k)], vid[at(i, j, k)], vid[at(i, j, k - 1)], !v);
        if (v !== val[at(i, j, k + 1)] < 0) quad(vid[at(i - 1, j - 1, k)], vid[at(i, j - 1, k)], vid[at(i, j, k)], vid[at(i - 1, j, k)], !v);
      }
  return out;
}

/** Schlauch entlang von Punkten (Mähnenlocke, Schweif, Zehe, Horn) – ans Netz angehängt, Gewichte wie die Umgebung oder fest */
export function addTube(out: SkinData, pts: P3[], radii: number[], radial: number, mat: string, bone: number | ((p: P3) => { si: number[]; sw: number[] }), flat = 1): void {
  const base = out.pos.length / 3;
  const v = pts.map((p) => new THREE.Vector3(...p));
  const t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), ref = new THREE.Vector3(1, 0, 0), q = new THREE.Vector3();
  for (let i = 0; i < v.length; i++) {
    t.subVectors(v[Math.min(v.length - 1, i + 1)], v[Math.max(0, i - 1)]).normalize();
    if (Math.abs(t.x) > 0.94) ref.set(0, 0, 1);
    a.crossVectors(t, ref).normalize();
    b.crossVectors(t, a).normalize();
    for (let j = 0; j < radial; j++) {
      const w = (j / radial) * Math.PI * 2;
      const ca = Math.cos(w), sb = Math.sin(w);
      q.copy(v[i]).addScaledVector(a, ca * radii[i]).addScaledVector(b, sb * radii[i] * flat);
      out.pos.push(q.x, q.y, q.z);
      const nrm = new THREE.Vector3().addScaledVector(a, ca * flat).addScaledVector(b, sb).normalize();
      out.nor.push(nrm.x, nrm.y, nrm.z);
      const s = typeof bone === 'number' ? { si: [bone, 0, 0, 0], sw: [1, 0, 0, 0] } : bone(pts[i]);
      out.si.push(...s.si);
      out.sw.push(...s.sw);
      out.mats.push(new Map([[mat, 1]]));
    }
  }
  for (let i = 0; i < v.length - 1; i++)
    for (let j = 0; j < radial; j++) {
      const j2 = (j + 1) % radial;
      const p = base + i * radial, r = p + radial;
      out.idx.push(p + j, p + j2, r + j, r + j, p + j2, r + j2);
    }
}

/** Ellipsoid (Auge, Nase) */
export function addBall(out: SkinData, c: P3, r: P3, mat: string, bone: number, w = 8, h = 6): void {
  const g = new THREE.SphereGeometry(1, w, h);
  const base = out.pos.length / 3;
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    out.pos.push(c[0] + x * r[0], c[1] + y * r[1], c[2] + z * r[2]);
    const l = Math.hypot(x / r[0], y / r[1], z / r[2]);
    out.nor.push(x / r[0] / l, y / r[1] / l, z / r[2] / l);
    out.si.push(bone, 0, 0, 0);
    out.sw.push(1, 0, 0, 0);
    out.mats.push(new Map([[mat, 1]]));
  }
  for (const i of g.index!.array) out.idx.push(base + i);
  g.dispose();
}
