import * as THREE from 'three';
import { clamp, lerp, skin1, smoothstep, type MeshBuilder, type RGB, type SkinW } from './meshBuilder';
import type { BodySpec } from './proportions';
import { B } from './rig';

/**
 * Gemeinsame Grundlagen des Kopfaufbaus: analytische Kopfform (Schädel + Gesichtsmodellierung), Hautgewichte der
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

/** Analytische Kopfform (modelliertes Ellipsoid). θ: Azimut ab +Z Richtung +X, φ: Polarwinkel ab +Y. */
export class HeadShape {
  c: THREE.Vector3;
  hw: number;
  hh: number;
  hd: number;
  /** Maßstab relativ zum Menschenkopf */
  k: number;
  jawW: number;
  cheek: number;
  brow: number;
  chin: number;
  socket: number;
  /** Verjüngung des Unterkiefers zum Kinn (1,05 = breit wie bis 2.7) */
  jawTaper: number;
  eyeTh: number;
  eyePh: number;
  dragon: boolean;
  female: boolean;
  race: string;
  /** Wangenknochen (hoch und markant bei Elfen) */
  cheekbone: number;
  /** volle, runde Wangen (Halblinge, Gnome) */
  cheekFull: number;
  /** Mulde unter dem Wangenknochen (hagere Gesichter) */
  hollow: number;
  /** ausgeprägter Kieferwinkel */
  jawAngle: number;
  /** Vorwölbung der Mundpartie (Orks) */
  muzzle: number;
  /** Kinnbreite (rundes/eckiges statt spitzes Kinn) */
  chinWide: number;
  /** Mundlinie (Polarwinkel) und halbe Mundbreite (Azimut) */
  mouthPh: number;
  mouthW: number;
  private ex: number;
  private ey: number;
  private mouthDy: number;
  /** vorübergehend: Form ohne Augenhöhle (Lage der Augäpfel) */
  private noSocket = false;

  constructor(bs: BodySpec) {
    const h = bs.head;
    this.c = h.c.clone();
    this.hw = h.hw;
    this.hh = h.hh;
    this.hd = h.hd;
    this.k = bs.headH / 0.235;
    const f = bs.face;
    const race = bs.race.id;
    this.race = race;
    this.female = bs.female;
    this.dragon = race === 'dragonborn';
    const fem = bs.female;
    this.jawW = clamp(bs.style.jaw * (0.9 + 0.3 * (f.jaw - 0.5)) * (fem ? 0.94 : 1), 0.62, 1.08);
    this.cheek = 0.015 + 0.045 * f.cheek;
    this.brow = (0.008 + 0.03 * f.brow) * bs.style.brow * (fem ? 0.7 : 1);
    this.chin = (0.02 + 0.05 * f.jaw) * bs.style.chin * (fem ? 0.8 : 1);
    this.socket = 0.058;
    this.eyeTh = this.dragon ? 0.82 : 0.385 + 0.14 * (f.eyeSpacing - 0.5);
    this.eyePh = this.dragon ? 1.5 : PI / 2 + 0.085;
    const elf = race === 'high_elf' || race === 'wood_elf';
    const small = race === 'halfling' || race === 'gnome';
    this.cheekbone = (0.012 + 0.03 * f.cheek) * (elf ? 1.5 : race === 'half_elf' || race === 'tiefling' ? 1.2 : small ? 0.6 : 1);
    this.cheekFull = (small ? 0.04 : race === 'dwarf' ? 0.022 : 0.008) + (fem ? 0.008 : 0) + (race === 'halfling' ? 0.03 * bs.opt('cheeks', 0.5) : 0);
    this.hollow = small ? 0 : (elf ? 0.016 : 0.008) * (1.2 - f.cheek * 0.4) * (fem ? 0.6 : 1);
    this.jawAngle = clamp((f.jaw - 0.3) * 0.08, 0, 0.05) * (fem ? 0.45 : 1) * (race === 'orc' || race === 'dwarf' ? 1.5 : small ? 0.4 : 1);
    this.muzzle = race === 'orc' ? 0.05 : race === 'tiefling' ? 0.012 : 0.016;
    // Kinn (Version 2.8): bei Menschen, Elfen und den Kleinen schmaler – das Gesicht läuft nach unten zu, statt als
    // Ei gleich breit zu bleiben; Orks und Zwerge behalten das breite Kinn
    this.chinWide = (race === 'orc' || race === 'dwarf' ? 0.42 : small ? 0.3 : elf ? 0.15 : 0.21) * (fem ? 0.85 : 1) + 0.15 * (f.jaw - 0.5);
    this.jawTaper = race === 'orc' || race === 'dwarf' ? 1.05 : 1.22;
    this.mouthPh = 2.13;
    this.mouthW = lerp(0.24, 0.36, f.mouthWidth) * (race === 'orc' ? 1.15 : 1);
    this.ex = Math.sin(this.eyeTh);
    this.ey = Math.cos(this.eyePh);
    this.mouthDy = Math.cos(this.mouthPh);
  }

  /** Radialfaktor und Verformung in Einheitsrichtung (dx,dy,dz) → out (relativ, ungeskaliert) */
  private shape(dx: number, dy: number, dz: number, out: THREE.Vector3): void {
    let x = dx, y = dy, z = dz;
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
    if (this.dragon) {
      r += this.cheek * (gauss(dx - 0.6, dy + 0.32, dz - 0.7, 0.4) + gauss(dx + 0.6, dy + 0.32, dz - 0.7, 0.4));
      if (dz > 0) r += this.brow * Math.exp(-Math.pow((dy - ey - 0.25) / 0.11, 2)) * smoothstep(0.55, 0.85, dz) * (1 - 0.6 * ax);
      r -= this.socket * (gauss(dx - ex, dy - ey, dz - 0.9, 0.17) + gauss(dx + ex, dy - ey, dz - 0.9, 0.17));
      r += this.chin * gauss(dx, dy + 0.85, dz - 0.5, 0.3);
      if (dz > 0.3) z *= 1 - 0.07 * smoothstep(0.3, 1, dz) * (1 - Math.abs(dy));
      out.set(x * r, y * r, z * r);
      return;
    }
    const front = smoothstep(0.15, 0.75, dz);
    // Unterkiefer: Breite bis unter die Wangenknochen halten, dann zum Kinn verjüngen (statt Eiform)
    x = dx * (1 - smoothstep(-0.15, -0.95, dy) * (1 - this.jawW) * this.jawTaper);
    // Kieferunterkante: Unterseite vorn leicht abflachen (Kinnlinie statt runder Unterseite)
    if (dz > -0.3) y *= 1 - 0.09 * smoothstep(-0.55, -0.95, dy) * smoothstep(-0.3, 0.3, dz);
    // Kinn unten breiter (U- statt V-Form)
    x *= 1 + this.chinWide * smoothstep(-0.5, -0.92, dy) * smoothstep(0.05, 0.6, dz);
    // Wangen (Gesichtsvorlage) und Wangenknochen
    r += this.cheek * 0.55 * (gauss(ax - 0.6, dy + 0.32, dz - 0.7, 0.4));
    r += this.cheekbone * 1.75 * gauss(ax - 0.7, dy + 0.1, dz - 0.62, 0.19);
    r += this.cheekFull * gauss(ax - 0.52, dy + 0.4, dz - 0.74, 0.3);
    r -= this.hollow * 1.3 * gauss(ax - 0.68, dy + 0.46, dz - 0.52, 0.2);
    // Schläfen leicht eingezogen
    r -= 0.034 * gauss(ax - 0.88, dy - 0.2, dz - 0.38, 0.26);
    // Brauenwulst
    if (dz > 0) r += this.brow * Math.exp(-Math.pow((dy - ey - 0.25) / 0.11, 2)) * smoothstep(0.55, 0.85, dz) * (1 - 0.6 * ax);
    // Augenhöhlen: breit und tief über/neben dem Augapfel, unter dem Auge flach (dort liegt das Unterlid auf)
    if (!this.noSocket) {
      const ddy = dy - ey - 0.005;
      const sy = ddy > 0 ? 0.12 : 0.042;
      r -= this.socket * Math.exp(-Math.pow((ax - ex) / 0.2, 2) - Math.pow(ddy / sy, 2)) * smoothstep(0.55, 0.85, dz);
    }
    // Nasenwurzel füllt zwischen den Augen auf
    r += 0.014 * gauss(dx * 1.6, dy - ey + 0.03, dz - 0.97, 0.12);
    // Mundpartie (leichte Vorwölbung, bei Orks deutlich)
    r += this.muzzle * gauss(dx * 0.85, dy - this.mouthDy + 0.02, dz - 0.84, 0.26);
    // Nasolabialfalte (weich) und Lippen-Kinn-Furche
    r -= 0.006 * gauss(ax - 0.36, dy - this.mouthDy - 0.12, dz - 0.86, 0.1);
    r -= 0.012 * gauss(dx * 0.8, dy - this.mouthDy + 0.2, dz - 0.86, 0.1);
    // Kinn
    r += this.chin * gauss(dx * (this.female ? 1.1 : 0.9), dy + 0.85, dz - 0.5, 0.3);
    // Kieferwinkel
    r += this.jawAngle * gauss(ax - 0.78, dy + 0.62, dz - 0.05, 0.24);
    // Gesicht abflachen und vorn etwas verbreitern (weniger kugelig)
    if (dz > 0.3) z *= 1 - 0.1 * smoothstep(0.3, 1, dz) * (1 - Math.abs(dy));
    x *= 1 + 0.05 * front * (1 - smoothstep(0.1, 0.9, Math.abs(dy + 0.05)));
    // Scheitel etwas flacher, Seiten des Schädels flacher, Hinterkopf voller
    if (dy > 0.7) y *= 1 - 0.035 * smoothstep(0.7, 1, dy);
    if (dy > -0.2) x *= 1 - 0.03 * smoothstep(0.6, 0.95, ax) * smoothstep(-0.2, 0.3, dy);
    r += 0.03 * gauss(dx, dy - 0.1, dz + 0.9, 0.5);
    out.set(x * r, y * r, z * r);
  }

  point(th: number, ph: number, out: THREE.Vector3): THREE.Vector3 {
    const sp = Math.sin(ph);
    this.shape(sp * Math.sin(th), Math.cos(ph), sp * Math.cos(th), out);
    out.set(this.c.x + out.x * this.hw, this.c.y + out.y * this.hh, this.c.z + out.z * this.hd);
    return out;
  }

  /** Punkt der Form ohne Augenhöhle (für die Lage der Augäpfel) */
  pointNoSocket(th: number, ph: number, out: THREE.Vector3): THREE.Vector3 {
    this.noSocket = true;
    this.point(th, ph, out);
    this.noSocket = false;
    return out;
  }

  normalNoSocket(th: number, ph: number, out: THREE.Vector3): THREE.Vector3 {
    this.noSocket = true;
    this.normal(th, ph, out);
    this.noSocket = false;
    return out;
  }

  normal(th: number, ph: number, out: THREE.Vector3): THREE.Vector3 {
    const e = 0.01;
    ph = clamp(ph, 0.02, PI - 0.02);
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
    const by = this.ey + 0.3;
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
