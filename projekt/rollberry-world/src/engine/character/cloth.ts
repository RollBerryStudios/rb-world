import { clamp, lerp, smoothstep, type RGB } from './meshBuilder';
import type { BodyBuildCtx } from './body';

/**
 * Faltenwurf weicher Kleidung (Stufe Fein). Jede Funktion liefert eine Höhe h (0 = Faltental, 1 = Kamm) und eine
 * Hüllkurve e (wie stark die Falte hier ausgeprägt ist); die Bauteile verschieben damit ihre Fläche und dunkeln die
 * Täler ab. Falten haben runde Kämme und enge Täler (|sin|), Phase und Stärke wechseln je Figur und Stelle.
 *
 * Zubehör (Knöpfe, Nähte, Gürtel) sitzt auf `topOff`: Falten sind vorn in der Mitte (`Garment.flat`) ausgeblendet.
 */

export interface Fold {
  h: number;
  e: number;
}

const FOLD: Fold = { h: 1, e: 0 };

/** Faltenprofil: runder Kamm, enges Tal, Periode π */
export function ridge(x: number): number {
  const s = Math.sin(x);
  return Math.sqrt(s * s * 0.97 + 0.0009);
}

/** Farbfaktor für eine Falte: Täler dunkler, Kämme minimal heller */
export function foldShade(f: Fold, k = 0.46): number {
  const v = 1 - f.h;
  return 1 + f.e * (0.06 - k * v * v);
}

export function shaded(c: RGB, k: number, out: RGB): void {
  out[0] = c[0] * k;
  out[1] = c[1] * k;
  out[2] = c[2] * k;
}

/** Abstand des Oberteils vom Rumpf: Grundabstand und der über dem Gürtel aufgebauschte Stoff */
export function topOff(c: BodyBuildCtx, y: number): number {
  const { g, bs } = c;
  if (g.blouse <= 0 || y <= g.beltY) return g.off;
  const t = (y - g.beltY) / (0.1 * bs.s);
  return g.off + g.blouse * smoothstep(0, 0.34, t) * (1 - smoothstep(0.34, 1.7, t));
}

/** Falten am Rumpf: Raffung über dem Gürtel, Zugfalten von der Achsel, weiche Längsfalten */
export function torsoFold(c: BodyBuildCtx, y: number, a: number): Fold {
  const { g, bs } = c;
  const s = bs.s;
  const soft = g.soft;
  if (soft <= 0) return FOLD;
  const sd = bs.seed * 9.7;
  const aa = Math.abs(a > Math.PI ? a - Math.PI * 2 : a);
  const back = aa > 2;
  const calm = back ? 1 : smoothstep(g.flat * 0.55, g.flat, aa);
  // Raffung über dem Gürtel
  const t = (y - g.beltY) / (0.15 * s);
  const p = a * 9 + 0.9 * Math.sin(a * 2 + sd) + 0.5 * Math.sin(a * 5 + sd * 1.7);
  const e1 = t < 0 ? 0 : (0.55 + 0.45 * Math.sin(a * 3 + sd * 2.1)) * Math.pow(1 - clamp(t, 0, 1), 1.4) * calm;
  const h1 = ridge(p);
  // Zugfalten: strahlen von der Achsel schräg über Brust und Rücken
  const dx = (1.5 - aa) * 0.15;
  const dx2 = back ? (aa - 1.62) * 0.15 : dx;
  const dy = (bs.shoulderY - 0.075 * s - y) / s;
  const r = Math.hypot(dx2, dy);
  const th = Math.atan2(dx2, dy);
  const e2 = dx2 > -0.03 && dy > -0.02 ? smoothstep(0.015, 0.05, r) * (1 - smoothstep(0.07, 0.2, r)) * smoothstep(-0.2, 0.25, th) * (1 - smoothstep(1.25, 1.7, th)) * 0.8 : 0;
  const h2 = ridge(th * 5.2 + 0.6 + r * 6 + Math.sin(sd + (a > 0 ? 1 : 2)));
  // weiche Längsfalten in der Fläche
  const e3 = 0.4 * smoothstep(0.1, 0.6, dy / 0.25) * calm * (0.5 + 0.5 * Math.sin(a * 2.3 + sd * 3));
  const h3 = ridge(a * 5 + sd + 0.6 * Math.sin(y * 9 / s + sd));
  const e = Math.max(e1, e2 * calm, e3) * soft;
  if (e <= 0) return FOLD;
  const w = e1 + e2 * calm + e3 + 1e-6;
  return { h: (h1 * e1 + h2 * e2 * calm + h3 * e3) / w, e };
}

/**
 * Falten am Ärmel (d = Strecke unter dem Schulterpunkt, ang: 0 außen, π/2 vorn, π innen): Stauchfalten in der
 * Ellenbeuge, schräger Drall über Ober- und Unterarm, Raffung über der Manschette.
 */
export function sleeveFold(c: BodyBuildCtx, side: number, d: number, ang: number, end: number, gather: number): Fold {
  const { bs, g } = c;
  const s = bs.s;
  if (g.soft <= 0) return FOLD;
  const sd = bs.seed * 7.3 + (side > 0 ? 0 : 2.4);
  const el = bs.uArm;
  const front = 0.5 + 0.5 * Math.sin(ang);
  // Ellenbeuge: enge Querfalten, vorn stark, zum Ellbogen auslaufend
  const de = (d - el) / s;
  const e1 = Math.exp(-Math.pow(de / 0.06, 2)) * (0.25 + 0.75 * front);
  const h1 = ridge(de * 78 + 0.9 * Math.sin(ang + sd) + 0.6 * Math.cos(ang * 2 + sd));
  // Drall: lange schräge Falten
  const e2 = 0.55 * smoothstep(0.05, 0.12, d / s) * (1 - smoothstep(end - 0.05 * s, end - 0.01 * s, d)) * (0.55 + 0.45 * Math.sin(ang * 1 + d * 11 / s + sd * 2));
  const h2 = ridge(ang * 1.5 + (d / s) * 17 + sd + 0.5 * Math.sin((d / s) * 21 + sd));
  // Raffung über der Manschette
  const tc = (end - d) / (0.07 * s);
  const e3 = tc > 0 && tc < 1 ? gather * Math.pow(1 - tc, 1.2) : 0;
  const h3 = ridge(ang * 4.5 + sd + 0.4 * Math.sin(ang * 2 + sd));
  const w = e1 + e2 + e3 + 1e-6;
  return { h: (h1 * e1 + h2 * e2 + h3 * e3) / w, e: Math.min(1, Math.max(e1, e2, e3)) * g.soft };
}

/**
 * Falten am Hosenbein (dy = Höhe unter der Hüfte, ang wie am Ärmel): Kniekehle, Schrittfalten, Stau über dem Saum
 * bzw. dem Stiefelschaft.
 */
export function legFold(c: BodyBuildCtx, side: number, dy: number, ang: number, end: number): Fold {
  const { bs, legs } = c;
  const s = bs.s;
  if (legs.kind !== 'trousers') return FOLD;
  const sd = bs.seed * 5.9 + (side > 0 ? 0 : 1.9);
  const back = 0.5 - 0.5 * Math.sin(ang);
  const dk = (dy - bs.thigh) / s;
  const e1 = Math.exp(-Math.pow(dk / 0.075, 2)) * (0.35 + 0.65 * back);
  const h1 = ridge(dk * 58 + 1.0 * Math.cos(ang + sd) + 0.5 * Math.sin(ang * 2 + sd));
  const inner = 0.5 - 0.5 * Math.cos(ang);
  const e2 = 0.6 * (1 - smoothstep(0.02, 0.2, dy / s)) * (0.3 + 0.7 * inner);
  const h2 = ridge((dy / s) * 34 + ang * 1.4 + sd);
  const tc = (end - dy) / (0.1 * s);
  const e3 = tc > 0 && tc < 1 ? 0.9 * Math.pow(1 - tc, 0.8) : 0;
  const h3 = ridge((dy / s) * 66 + 0.8 * Math.sin(ang + sd * 2) + 0.7 * Math.sin(ang * 2 + sd));
  const e4 = 0.32 * (0.5 + 0.5 * Math.sin(ang * 2 + (dy / s) * 6 + sd));
  const h4 = ridge(ang * 1.5 + (dy / s) * 8 + sd);
  const w = e1 + e2 + e3 + e4;
  return { h: (h1 * e1 + h2 * e2 + h3 * e3 + h4 * e4) / w, e: Math.min(1, Math.max(e1, e2, e3, e4)) };
}

/** Anzahl der Halbwellen (Falten) am Rock, vom Gürtel bis zum Saum gleich */
export function skirtFold(seed: number, a: number, t: number, n: number): Fold {
  const sd = seed * 17;
  const p = a + 0.16 * Math.sin(a * 2 + sd) + 0.07 * Math.sin(a * 5 + sd * 1.9);
  // jede Falte beginnt in eigener Höhe und ist verschieden tief
  const k = 0.5 + 0.5 * Math.sin(p * n * 0.5 + sd * 0.7 + 1.3 * Math.sin(a * 3 + sd));
  const start = lerp(0.0, 0.4, k);
  const e = (0.3 + 0.7 * smoothstep(start, start + 0.55, t)) * lerp(1, 0.55, k) * smoothstep(0, 0.04, t);
  return { h: ridge(p * n * 0.5 + 0.12 * Math.sin(t * 7 + a * 3 + sd)), e };
}
