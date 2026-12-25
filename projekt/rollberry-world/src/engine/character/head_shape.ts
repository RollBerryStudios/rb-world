import * as THREE from 'three';
import { clamp, lerp, skin1, smoothstep, type MeshBuilder, type RGB, type SkinW } from './meshBuilder';
import { FIGURE_STYLE, type BodySpec } from './proportions';
import { REF_D, REF_H, REF_W, sculptGrid, sculptParams, type SculptGrid, type SculptParams } from './head_sculpt';
import { B } from './rig';

/**
 * Gemeinsame Grundlagen des Kopfaufbaus: Kopfform (Skulptur bzw. Drachenschädel), Hautgewichte der
 * Mimik (Kiefer, Mundwinkel, Brauen) und kleine Helfer für die Detailstufen.
 *
 * Alle Gesichtsknoten (Augen, Lider, Brauen, Mundwinkel) werden NUR aus der analytischen Form bestimmt und hängen nicht
 * von der Detailstufe ab – so passen alle Stufen auf dasselbe Skelett.
 */

export const PI = Math.PI;

export function gauss(dx: number, dy: number, dz: number, s: number): number {
  return Math.exp(-(dx * dx + dy * dy + dz * dz) / (s * s));
}

/** Wert je Detailstufe (0 Fern, 1 Mittel, 2 Fein) */
export function lod<T>(mb: MeshBuilder, far: T, mid: T, fine: T): T {
  return mb.detail === 0 ? far : mb.detail === 2 ? fine : mid;
}

export const SKIN_HEAD = skin1(B.HEAD);
export const SKIN_JAW = skin1(B.JAW);
export const SKIN_LIDS = skin1(B.LIDS);
export const SKIN_EYE = (side: number): SkinW => skin1(side > 0 ? B.EYE_L : B.EYE_R);
export const SKIN_BROW = (side: number): SkinW => skin1(side > 0 ? B.BROW_L : B.BROW_R);
export const mouthBone = (side: number): number => (side > 0 ? B.MOUTH_L : B.MOUTH_R);
export const browBone = (side: number): number => (side > 0 ? B.BROW_L : B.BROW_R);

/** Vier-Knochen-Bindung aus Kopf + bis zu drei Gesichtsknochen (Gewichte werden auf ≤ 1 begrenzt) */
export function faceSkin(b1: number, w1: number, b2: number, w2: number, b3: number, w3: number): SkinW {
  w1 = clamp(w1, 0, 1);
  w2 = clamp(w2, 0, 1 - w1);
  w3 = clamp(w3, 0, 1 - w1 - w2);
  return { b0: B.HEAD, b1, w1, b2, w2, b3, w3 };
}

export function setRGB(out: RGB, c: RGB): void {
  out[0] = c[0];
  out[1] = c[1];
  out[2] = c[2];
}

const tA = new THREE.Vector3();
const tB = new THREE.Vector3();
const tC = new THREE.Vector3();
const tN = new THREE.Vector3();

/**
 * Kopfform. Alle Völker außer den Drachengeborenen kommen aus der Skulptur (head_sculpt.ts); der Drachenschädel bleibt
 * ein verformtes Ellipsoid, auf dem Schnauze und Platten sitzen (head_race.ts).
 * θ: Azimut ab +Z Richtung +X, φ: Polarwinkel ab +Y.
 */
export class HeadShape {
  c: THREE.Vector3;
  hw: number;
  hh: number;
  hd: number;
  /** Maßstab relativ zum Menschenkopf */
  k: number;
  eyeTh: number;
  eyePh: number;
  dragon: boolean;
  female: boolean;
  race: string;
  /** Mundlinie (Polarwinkel) und halbe Mundbreite (Azimut) */
  mouthPh: number;
  mouthW: number;
  /** Brauenlinie (Polarwinkel) */
  browPh: number;
  /** Skulptur (nicht bei Drachengeborenen) */
  readonly sculpt: SculptParams | null = null;
  private grid: SculptGrid | null = null;
  // Drachenschädel
  private jawW: number;
  private cheek: number;
  private brow: number;
  private chin: number;
  private ex: number;
  private ey: number;
  private mouthDy: number;

  constructor(bs: BodySpec) {
    const h = bs.head;
    this.c = h.c.clone();
    this.hw = h.hw;
    this.hh = h.hh;
    this.hd = h.hd;
    this.k = bs.headH / 0.235;
    const f = bs.face;
    this.race = bs.race.id;
    this.female = bs.female;
    this.dragon = this.race === 'dragonborn';
    this.jawW = clamp(bs.style.jaw * (0.9 + 0.3 * (f.jaw - 0.5)) * (bs.female ? 0.94 : 1), 0.62, 1.08);
    this.cheek = 0.015 + 0.045 * f.cheek;
    this.brow = (0.008 + 0.03 * f.brow) * bs.style.brow * (bs.female ? 0.7 : 1);
    this.chin = (0.02 + 0.05 * f.jaw) * bs.style.chin * (bs.female ? 0.8 : 1);
    if (this.dragon) {
      this.eyeTh = 0.82;
      this.eyePh = 1.5;
      this.mouthPh = 2.13;
      this.mouthW = lerp(0.24, 0.36, f.mouthWidth);
      this.browPh = 1.16;
    } else {
      const s = (this.sculpt = sculptParams(bs, FIGURE_STYLE.eyes));
      this.grid = sculptGrid(s);
      const eye = this.anglesTo(s.ex, s.ey, s.ez + s.er / s.sz);
      this.eyeTh = eye.th;
      this.eyePh = eye.ph;
      this.browPh = this.anglesAt(s.ex, s.browY + 0.0045).ph;
      this.mouthPh = this.anglesAt(0, s.mouthY).ph;
      this.mouthW = this.anglesAt(s.mouthW, s.mouthY + 0.0012).th;
    }
    this.ex = Math.sin(this.eyeTh);
    this.ey = Math.cos(this.eyePh);
    this.mouthDy = Math.cos(this.mouthPh);
  }

  /** Winkel eines Punkts im Maß des Menschenkopfs (Meter ab Kopfmitte) */
  anglesTo(x: number, y: number, z: number): { th: number; ph: number } {
    const dx = x / REF_W, dy = y / REF_H, dz = z / REF_D;
    return { th: Math.atan2(dx, dz), ph: Math.acos(clamp(dy / Math.hypot(dx, dy, dz), -1, 1)) };
  }

  /** Winkel der Oberflächenstelle, die von vorn gesehen bei (x, y) liegt (Maß des Menschenkopfs) */
  anglesAt(x: number, y: number): { th: number; ph: number } {
    let z = 0.08;
    let a = this.anglesTo(x, y, z);
    for (let q = 0; q < 14; q++) {
      const r = this.grid!.radius(a.th, a.ph);
      z = lerp(z, Math.sin(a.ph) * Math.cos(a.th) * r * REF_D, 0.8);
      a = this.anglesTo(x, y, z);
    }
    return a;
  }

  /** Punkt (Winkel) im Maß des Menschenkopfs, Meter ab Kopfmitte – für Farbverläufe nach Gesichtsstellen */
  refPoint(th: number, ph: number, out: THREE.Vector3): THREE.Vector3 {
    const sp = Math.sin(ph);
    const r = this.grid ? this.grid.radius(th, ph) : 1;
    return out.set(sp * Math.sin(th) * r * REF_W, Math.cos(ph) * r * REF_H, sp * Math.cos(th) * r * REF_D);
  }

  /** Radialfaktor und Verformung des Drachenschädels in Einheitsrichtung (dx,dy,dz) → out (relativ, ungeskaliert) */
  private shape(dx: number, dy: number, dz: number, out: THREE.Vector3): void {
    let x = dx, z = dz;
    const ax = Math.abs(dx);
    const low = smoothstep(0.0, -0.95, dy);
    // Kiefer zum Kinn hin schmaler, Kieferwinkel erhalten
    x *= 1 - low * (1 - this.jawW);
    if (dz < 0) z *= 1 - low * 0.36;
    else z *= 1 - low * 0.04;
    // Hinterkopf
    if (dz < 0 && dy > -0.3) z *= 1 + 0.05 * smoothstep(-0.3, 0.3, dy);
    let r = 1;
    const ex = this.ex, ey = this.ey;
    r += this.cheek * (gauss(dx - 0.6, dy + 0.32, dz - 0.7, 0.4) + gauss(dx + 0.6, dy + 0.32, dz - 0.7, 0.4));
    if (dz > 0) r += this.brow * Math.exp(-Math.pow((dy - ey - 0.25) / 0.11, 2)) * smoothstep(0.55, 0.85, dz) * (1 - 0.6 * ax);
    r -= 0.058 * (gauss(dx - ex, dy - ey, dz - 0.9, 0.17) + gauss(dx + ex, dy - ey, dz - 0.9, 0.17));
    r += this.chin * gauss(dx, dy + 0.85, dz - 0.5, 0.3);
    if (dz > 0.3) z *= 1 - 0.07 * smoothstep(0.3, 1, dz) * (1 - Math.abs(dy));
    out.set(x * r, dy * r, z * r);
  }

  point(th: number, ph: number, out: THREE.Vector3): THREE.Vector3 {
    const sp = Math.sin(ph);
    if (this.grid) {
      const r = this.grid.radius(th, ph);
      return out.set(this.c.x + sp * Math.sin(th) * r * this.hw, this.c.y + Math.cos(ph) * r * this.hh, this.c.z + sp * Math.cos(th) * r * this.hd);
    }
    this.shape(sp * Math.sin(th), Math.cos(ph), sp * Math.cos(th), out);
    out.set(this.c.x + out.x * this.hw, this.c.y + out.y * this.hh, this.c.z + out.z * this.hd);
    return out;
  }

  private crownN: THREE.Vector3 | null = null;

  normal(th: number, ph: number, out: THREE.Vector3): THREE.Vector3 {
    // Scheitelpunkt: alle Längen laufen zusammen, also auch in einer Normalen – sonst klafft dort ein Loch in Haar und Tuch
    if (ph < 0.2) {
      if (!this.crownN) {
        const n = new THREE.Vector3(), sum = new THREE.Vector3();
        for (let q = 0; q < 8; q++) sum.add(this.rawNormal((q / 8) * PI * 2, 0.2, n));
        this.crownN = sum.normalize();
      }
      return this.rawNormal(th, Math.max(ph, 0.05), out).lerp(this.crownN, 1 - smoothstep(0.03, 0.2, ph)).normalize();
    }
    return this.rawNormal(th, ph, out);
  }

  private rawNormal(th: number, ph: number, out: THREE.Vector3): THREE.Vector3 {
    const e = 0.012;
    ph = clamp(ph, 0.03, PI - 0.03);
    this.point(th + e, ph, tA);
    this.point(th - e, ph, tB);
    tA.sub(tB);
    this.point(th, ph + e, tB);
    this.point(th, ph - e, tC);
    tB.sub(tC);
    out.crossVectors(tA, tB).normalize();
    // nach außen
    this.point(th, ph, tC).sub(this.c);
    if (out.dot(tC) < 0) out.negate();
    return out;
  }

  surf(th: number, ph: number, off: number, out: THREE.Vector3): THREE.Vector3 {
    this.normal(th, ph, tN);
    this.point(th, ph, out);
    return out.addScaledVector(tN, off);
  }

  /** Einheitsrichtung (dx,dy,dz) eines Punktes in Winkeln */
  static dir(th: number, ph: number, out: THREE.Vector3): THREE.Vector3 {
    const sp = Math.sin(ph);
    return out.set(sp * Math.sin(th), Math.cos(ph), sp * Math.cos(th));
  }

  /**
   * Hautbindung der Gesichtsoberfläche: Kinn/Unterlippe am Kiefer, Haut um die Mundwinkel an den Mundwinkelknochen,
   * Stirnhaut über den Brauen anteilig an den Brauenknochen. Eingabe: Einheitsrichtung.
   */
  skinAt(dx: number, dy: number, dz: number): SkinW {
    if (this.dragon) return SKIN_HEAD;
    const ax = Math.abs(dx);
    // Kiefer: Übergangslinie knapp unter der Mundlinie, zu den Seiten tiefer und weicher
    const lineY = this.mouthDy - 0.015 - 0.28 * smoothstep(0.3, 0.85, ax);
    const soft = 0.045 + 0.13 * smoothstep(0.2, 0.8, ax);
    const jw = smoothstep(lineY, lineY - soft, dy) * smoothstep(-0.25, 0.3, dz);
    // Mundwinkel
    const side = dx >= 0 ? 1 : -1;
    const mx = Math.sin(this.mouthW) * 0.95;
    const mw = 0.75 * Math.exp(-(Math.pow((ax - mx) / 0.17, 2) + Math.pow((dy - this.mouthDy) / 0.13, 2))) * smoothstep(0.3, 0.7, dz);
    // Brauen
    const by = Math.cos(this.browPh);
    const bw = 0.42 * Math.exp(-(Math.pow((ax - this.ex) / 0.22, 2) + Math.pow((dy - by) / 0.14, 2))) * smoothstep(0.4, 0.8, dz);
    if (jw < 0.003 && mw < 0.01 && bw < 0.01) return SKIN_HEAD;
    return faceSkin(B.JAW, jw, mouthBone(side), mw * (1 - jw * 0.6), browBone(side), bw);
  }

  /** Bindung für einen Punkt in Winkelkoordinaten */
  skinAtAngles(th: number, ph: number): SkinW {
    const sp = Math.sin(ph);
    return this.skinAt(sp * Math.sin(th), Math.cos(ph), sp * Math.cos(th));
  }

  /** Bindung für einen Punkt im Figurenraum (über die Richtung vom Kopfmittelpunkt) */
  skinAtPoint(p: THREE.Vector3): SkinW {
    let dx = (p.x - this.c.x) / this.hw, dy = (p.y - this.c.y) / this.hh, dz = (p.z - this.c.z) / this.hd;
    const l = Math.hypot(dx, dy, dz) || 1;
    dx /= l;
    dy /= l;
    dz /= l;
    return this.skinAt(dx, dy, dz);
  }

  /** Kiefergewicht (0..1) für einen Punkt in Winkelkoordinaten */
  jawWeight(th: number, ph: number): number {
    const s = this.skinAtAngles(th, ph);
    return s.b1 === B.JAW ? s.w1 : 0;
  }
}

/**
 * Ungleichmäßige Abtastung 0..1 → Winkel: dichter, wo `dens` groß ist (Gesicht), damit die feine Stufe dort
 * Auflösung hat, ohne den Hinterkopf zu überladen. Ergebnis: n+1 Stützwerte von a0 bis a1.
 */
export function warpedSamples(n: number, a0: number, a1: number, dens: (a: number) => number): number[] {
  const M = 400;
  const cdf: number[] = [0];
  let acc = 0;
  for (let q = 1; q <= M; q++) {
    const a = lerp(a0, a1, (q - 0.5) / M);
    acc += dens(a);
    cdf.push(acc);
  }
  const out: number[] = [];
  let m = 0;
  for (let i = 0; i <= n; i++) {
    const target = (i / n) * acc;
    while (m < M && cdf[m + 1] < target) m++;
    const seg = cdf[m + 1] - cdf[m] || 1;
    const t = (m + (target - cdf[m]) / seg) / M;
    out.push(lerp(a0, a1, clamp(t, 0, 1)));
  }
  out[0] = a0;
  out[n] = a1;
  return out;
}
