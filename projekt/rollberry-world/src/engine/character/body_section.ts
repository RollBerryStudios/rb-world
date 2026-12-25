import * as THREE from 'three';
import { clamp, lerp, skin1, skin2, smoothstep, type SkinW } from './meshBuilder';
import type { BodySpec } from './proportions';
import type { BodyBuildCtx } from './body';
import { B } from './rig';

/**
 * Rumpfquerschnitte (Superellipsen je Höhe), Punkte auf der Rumpfoberfläche, Skin-Gewichte am Rumpf und am Rock.
 * Gemeinsame Grundlage für Körper, Kleidung, Rüstungen (auch Skelette/Goblins); unabhängig von der Detailstufe.
 */

// ───────────────────────────── Rumpfquerschnitt ─────────────────────────────

export interface Section {
  y: number;
  rx: number;
  zf: number;
  zb: number;
  n: number;
  bust: number;
}

export function torsoStations(bs: BodySpec): Section[] {
  const s = bs.s;
  const T = bs.shoulderY - bs.hipY;
  const st: Section[] = [
    { y: bs.crotchY - 0.014 * s, rx: 0, zf: 0, zb: 0, n: 2.2, bust: 0 },
    { y: bs.crotchY, rx: bs.hipW * 0.6, zf: bs.dHipF * 0.55, zb: bs.dHipB * 0.75, n: 2.2, bust: 0 },
    { y: bs.crotchY + 0.4 * (bs.hipY - bs.crotchY), rx: bs.hipW * 0.84, zf: bs.dHipF * 0.82, zb: bs.dHipB * 0.97, n: 2.2, bust: 0 },
    { y: bs.hipY, rx: bs.hipW * 0.97, zf: bs.dHipF * 0.95, zb: bs.dHipB, n: 2.3, bust: 0 },
    { y: bs.hipY + 0.13 * T, rx: bs.hipW, zf: bs.dHipF, zb: bs.dHipB * 0.86, n: 2.3, bust: 0 },
    { y: bs.waistY, rx: bs.waistW, zf: bs.dWaistF, zb: bs.dWaistB, n: 2.3, bust: 0 },
    { y: bs.hipY + 0.56 * T, rx: lerp(bs.waistW, bs.chestW, 0.6), zf: lerp(bs.dWaistF, bs.dChestF, 0.65), zb: lerp(bs.dWaistB, bs.dChestB, 0.75), n: 2.3, bust: bs.bust * 0.3 },
    // FIGUREN 2 (Version 2.5): rundere Brust (n 2,35 statt 2,5) und eine abfallende Schulterlinie. Die breiteste
    // Stelle liegt etwas unter dem Gelenk; darüber steigt der Rumpf über zwei Stufen zum Hals an (Trapezmuskel),
    // statt als flache Kante vom Hals bis zur Schulter zu laufen.
    { y: bs.chestY, rx: bs.chestW, zf: bs.dChestF, zb: bs.dChestB, n: 2.35, bust: bs.bust },
    { y: bs.hipY + 0.885 * T, rx: lerp(bs.chestW, bs.shoulderX, 0.65), zf: bs.dChestF * 0.92, zb: bs.dChestB * 0.98, n: 2.3, bust: bs.bust * 0.35 },
    { y: bs.shoulderY - 0.03 * s, rx: bs.shoulderX * 0.955, zf: bs.dChestF * 0.8, zb: bs.dChestB * 0.92, n: 2.25, bust: 0 },
    { y: bs.shoulderY - 0.004 * s, rx: lerp(bs.shoulderX * 0.955, bs.rNeck * 1.3, 0.24), zf: bs.dChestF * 0.68, zb: bs.dChestB * 0.8, n: 2.15, bust: 0 },
    { y: bs.shoulderY + 0.024 * s, rx: lerp(bs.shoulderX * 0.955, bs.rNeck * 1.3, 0.66), zf: bs.dChestF * 0.52, zb: bs.dChestB * 0.62, n: 2.1, bust: 0 },
    { y: bs.shoulderY + 0.042 * s, rx: bs.rNeck * 1.22, zf: bs.rNeck * 1.0, zb: bs.rNeck * 1.12, n: 2.1, bust: 0 },
    { y: bs.shoulderY + 0.055 * s, rx: bs.rNeck * 1.02, zf: bs.rNeck * 0.9, zb: bs.rNeck * 1.02, n: 2, bust: 0 },
  ];
  return st;
}

export function sectionAt(st: Section[], y: number, out?: Section): Section {
  const o = out ?? { y, rx: 0, zf: 0, zb: 0, n: 2, bust: 0 };
  o.y = y;
  if (y <= st[1].y) {
    const a = st[1];
    o.rx = a.rx; o.zf = a.zf; o.zb = a.zb; o.n = a.n; o.bust = a.bust;
    return o;
  }
  for (let i = 1; i < st.length - 1; i++) {
    const a = st[i], b = st[i + 1];
    if (y <= b.y) {
      const t = (y - a.y) / (b.y - a.y);
      const tt = t * t * (3 - 2 * t) * 0.35 + t * 0.65;
      o.rx = lerp(a.rx, b.rx, tt);
      o.zf = lerp(a.zf, b.zf, tt);
      o.zb = lerp(a.zb, b.zb, tt);
      o.n = lerp(a.n, b.n, tt);
      o.bust = lerp(a.bust, b.bust, tt);
      return o;
    }
  }
  const z = st[st.length - 1];
  o.rx = z.rx; o.zf = z.zf; o.zb = z.zb; o.n = z.n; o.bust = z.bust;
  return o;
}

/** Punkt auf dem Querschnitt; a = 0 vorne (+Z), π/2 = links (+X) */
export function sectionPoint(sec: Section, a: number, off: number, out: THREE.Vector3): THREE.Vector3 {
  const sa = Math.sin(a), ca = Math.cos(a);
  const ex = 2 / sec.n;
  const px = Math.sign(sa) * Math.pow(Math.abs(sa), ex);
  const pz = Math.sign(ca) * Math.pow(Math.abs(ca), ex);
  const rx = sec.rx + off;
  let z = pz >= 0 ? pz * (sec.zf + off) : pz * (sec.zb + off);
  const x = px * rx;
  if (sec.bust > 0 && ca > 0 && sec.rx > 0) {
    const u = Math.abs(x) / sec.rx;
    z += sec.bust * Math.exp(-Math.pow((u - 0.45) / 0.3, 2)) * ca;
  }
  out.set(x, sec.y, z);
  return out;
}

/** Skin-Gewichte am Rumpf nach Höhe (Becken → Wirbelsäule → Brust) */
export function torsoSkin(bs: BodySpec, y: number): SkinW {
  const T = bs.shoulderY - bs.hipY;
  const t = (y - bs.hipY) / T;
  if (t < 0.12) return skin1(B.HIPS);
  if (t < 0.38) return skin2(B.HIPS, B.SPINE, smoothstep(0.12, 0.38, t));
  if (t < 0.5) return skin1(B.SPINE);
  if (t < 0.74) return skin2(B.SPINE, B.CHEST, smoothstep(0.5, 0.74, t));
  if (y > bs.shoulderY + 0.03 * bs.s) return skin2(B.CHEST, B.NECK, 0.25);
  return skin1(B.CHEST);
}


// ───────────────────────────── Überwurf auf den Schultern ─────────────────────────────

/** Schulterkugel: Mitte und Radius des Schulterbogens (gemeinsam mit body_arms.armGeom) */
export function shoulderArc(bs: BodySpec): { rD: number; rb: number; dBend: number; cy: number } {
  const rD = bs.rUArm * 1.2;
  const rb = rD * 0.62;
  const dBend = rb + rD - 0.004 * bs.s;
  return { rD, rb, dBend, cy: bs.shoulderY - dBend };
}

/**
 * Hülle für Stoff, der auf den Schultern liegt (Umhangkragen, Gugel): Abstand von der Halsachse in Richtung a
 * (0 = vorn, π/2 = links) auf Höhe y. Die Hülle ist die konvexe Hülle aus Rumpf und beiden Schultern und wird nach
 * unten nie enger – Stoff spannt sich über Mulden und fällt an der Schulter senkrecht.
 */
export function shoulderDrape(bs: BodySpec, st: Section[], off: number): (y: number, a: number) => number {
  const { rD, rb, cy } = shoulderArc(bs);
  const K = 40;
  const R = rb + rD + off, Rz = rD * 1.12 + off, x0 = bs.shoulderX - rb;
  const sec: Section = { y: 0, rx: 0, zf: 0, zb: 0, n: 2, bust: 0 };
  const cache = new Map<number, Float64Array>();
  const support = (y: number): Float64Array => {
    const key = Math.round(y * 1e5);
    let h = cache.get(key);
    if (h) return h;
    h = new Float64Array(K);
    sectionAt(st, y, sec);
    const u = (y - cy) / R;
    const w = u >= 1 ? -1 : u <= 0 ? 1 : Math.sqrt(1 - u * u);
    for (let k = 0; k < K; k++) {
      const p = (k / K) * Math.PI * 2;
      const sa = Math.sin(p), ca = Math.cos(p);
      const zr = ca >= 0 ? sec.zf + off : sec.zb + off;
      const torso = Math.hypot((sec.rx + off) * sa, zr * ca);
      const arm = w < 0 ? 0 : Math.abs(sa) * x0 + w * Math.hypot(R * sa, Rz * ca) - 0.006 * bs.s * ca;
      h[k] = Math.max(torso, arm);
    }
    cache.set(key, h);
    return h;
  };
  const radius = (y: number, a: number): number => {
    const h = support(y);
    let r = Infinity;
    for (let k = 0; k < K; k++) {
      const c = Math.cos(a - (k / K) * Math.PI * 2);
      if (c > 0.05) r = Math.min(r, h[k] / c);
    }
    return r;
  };
  // nach unten nie enger: gröbste Stelle darüber zählt
  const yTop = bs.shoulderY + 0.05 * bs.s;
  return (y, a) => {
    let r = 0;
    for (let q = 0; q <= 5; q++) r = Math.max(r, radius(lerp(y, Math.max(y, yTop), q / 5), a));
    return r;
  };
}

/** Anteil des Oberarms an der Bewegung in der Strecke d des Schulterbogens (Ärmel und Stoff darüber gleich) */
export function shoulderFollow(rD: number, dBend: number, d: number): number {
  return smoothstep(-0.5 * rD, dBend * 0.85, d);
}

/**
 * Skin-Gewichte für Stoff auf den Schultern (Umhangkragen, Gugel): über dem Arm geht er so weit mit wie der Ärmel
 * darunter – sonst sticht der Ärmel beim Heben des Arms durch –, über Brust und Rücken bleibt er am Rumpf.
 */
export function drapeSkin(bs: BodySpec, x: number, y: number): SkinW {
  const { rD, rb, dBend, cy } = shoulderArc(bs);
  const ax = Math.abs(x);
  const over = smoothstep(bs.shoulderX - 1.9 * rD, bs.shoulderX - 0.55 * rD, ax);
  if (over <= 0) return skin1(B.CHEST);
  // Strecke entlang des Arms: über dem Bogen aus dem Winkel um dessen Mitte, darunter senkrecht
  const phi = y > cy ? Math.atan2(y - cy, Math.max(1e-4, ax - (bs.shoulderX - rb))) : 0;
  const d = y > cy ? dBend * (1 - phi / (Math.PI / 2)) : bs.shoulderY - y;
  const w = over * shoulderFollow(rD, dBend, d);
  return w > 0.01 ? skin2(B.CHEST, x > 0 ? B.L_UARM : B.R_UARM, w) : skin1(B.CHEST);
}

// ───────────────────────────── Röcke, Säume ─────────────────────────────


export function legEnvelope(bs: BodySpec, y: number): number {
  // halbe Breite beider Beine zusammen
  const t = clamp((bs.hipY - y) / (bs.hipY - bs.ankleY), 0, 1);
  const r = t < 0.47 ? lerp(bs.rThigh, bs.rKnee, t / 0.47) : lerp(bs.rCalf, bs.rAnkle, (t - 0.47) / 0.53);
  return bs.hipX + r * 1.05;
}

const _skSec: Section = { y: 0, rx: 0, zf: 0, zb: 0, n: 2.2, bust: 0 };
/** Hüllquerschnitt des Rocks auf Höhe y (Rumpf, Beine samt Hose, Ausstellung) */
export function skirtSection(c: BodyBuildCtx, y: number): { rx: number; zf: number; zb: number } {
  const { bs, g } = c;
  const sk = g.skirt!;
  const s = bs.s;
  const top = sk.top;
  const d = Math.max(0, top - y);
  const sec = sectionAt(c.st, Math.max(y, bs.crotchY + 0.005 * s), _skSec);
  const tFromTop = smoothstep(top, top - 0.08 * s, y);
  const extra = g.off * (0.94 + 0.06 * tFromTop) + sk.flare * d * 0.55 * smoothstep(top, bs.crotchY, y);
  const t = clamp((bs.hipY - y) / (bs.hipY - bs.ankleY), 0, 1);
  let legR: number;
  const rT = bs.rThigh * 1.02;
  if (y > bs.hipY) {
    const dy = y - bs.hipY;
    legR = Math.sqrt(Math.max(0, rT * rT - dy * dy));
  } else legR = t < 0.47 ? lerp(rT, bs.rKnee, t / 0.47) : lerp(bs.rCalf * 1.2, bs.rAnkle, (t - 0.47) / 0.53);
  // lange Gewänder fallen ab der Hüfte in einer Linie (kein Knick am Knie, keine Taille an der Wade)
  if (y <= bs.hipY && sk.hem < bs.kneeY - 0.1 * s) legR = Math.max(legR, lerp(rT, bs.rCalf * 1.3, t));
  const has = legR > 0 ? 1 : 0;
  legR += c.legs.off;
  const clear = 0.021 * s;
  const legX = (bs.hipX + legR + clear) * has;
  const legZf = (legR + clear + 0.03 * s * smoothstep(bs.crotchY, bs.crotchY - 0.1 * s, y)) * has;
  const legZb = (legR * 1.05 + clear) * has;
  const above = y > bs.crotchY;
  const rx = Math.max(above ? sec.rx : 0, legX) + extra;
  const zf = Math.max(above ? sec.zf : 0, legZf) + extra * 0.9;
  const zb = Math.max(above ? sec.zb : 0, legZb) + extra * 1.0;
  return { rx, zf, zb };
}

/**
 * Skin-Gewichte für Rock/Schürze: oben am Becken, darunter zunehmend an den Oberschenkeln
 * (Seite nach x), unterhalb des Knies bei langen Röcken an den Schienbeinen (fällt im Sitzen herab).
 */
export function skirtSkin(c: BodyBuildCtx, x: number, y: number, hem: number): SkinW {
  const { bs } = c;
  const s = bs.s;
  const t = (bs.hipY - y) / (bs.hipY - hem);
  const long = hem < bs.kneeY;
  const wl = smoothstep(-0.04, 0.4, t) * (long ? 1 : 0.86);
  const r = c.g.skirt ? skirtSection(c, y).rx : bs.hipW + 0.05 * s;
  const a = smoothstep(-0.55, 0.55, x / r);
  const fsh = long ? smoothstep(bs.kneeY + 0.04 * s, bs.kneeY - 0.12 * s, y) * 0.85 : 0;
  if (fsh > 0.001) {
    return { b0: B.L_THIGH, b1: B.L_SHIN, w1: a * fsh, b2: B.R_THIGH, w2: (1 - a) * (1 - fsh), b3: B.R_SHIN, w3: (1 - a) * fsh };
  }
  return { b0: B.HIPS, b1: B.L_THIGH, w1: wl * a, b2: B.R_THIGH, w2: wl * (1 - a), b3: 0, w3: 0 };
}

