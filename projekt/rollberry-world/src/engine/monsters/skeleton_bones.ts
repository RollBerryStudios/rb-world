import * as THREE from 'three';
import { Field, type Shape, type SkinData } from '../animals/implicit';
import { sectionAt, sectionPoint, torsoSkin, torsoStations } from '../character/body';
import { G_GLOW, G_MATTE, SURF, hash3, lerp, mix, rgb, scaleRGB, skin1, skin2, smoothstep, v3, type MeshBuilder, type RGB, type SkinW } from '../character/meshBuilder';
import type { BodySpec } from '../character/proportions';
import { B, HAND_BONES } from '../character/rig';
import type { DetailTier } from './detail';
import { setRGB } from './geom';
import { stripe, world, type HeadSurface } from './head_tools';
import { LimbSet, addSkin, sculptStep, takeSculpt, type P4, type SculptPart, type SkinPoint } from './sculpt';

/**
 * Geformtes Gerippe (Version 3.1): Schädel, Kiefer, Wirbelsäule, Schulterblätter, Becken und Röhrenknochen aus weich
 * verschmolzenen Gliedern (sculpt.ts) mit Gelenkköpfen, Fortsätzen, Höhlen und Umgebungsverdeckung; Rippen als
 * flache, geneigte Bögen mit Rippenknorpel. Bis 3.0.0 waren es Stäbe mit Knöpfen und lose schwebende Wirbel.
 *
 * Paarige Knochen werden links geformt und rechts gespiegelt. Die Fernstufe nutzt weiterhin einfache Stäbe
 * (skeleton.ts).
 */

const PI = Math.PI;
const SH = skin1(B.HEAD);
const SJ = skin1(B.JAW);

export const BONE: RGB = rgb('#cfc2a2');
const BONE_LIGHT: RGB = rgb('#e6dcc3');
const STAIN: RGB = rgb('#7d6a45');
const EARTH: RGB = rgb('#4b3d28');
const HOLLOW: RGB = rgb('#17110c');

// ───────────────────────────── Schädel (Kopfmaß) ─────────────────────────────

/** Augenhöhle (Mitte) und Zahnbogen */
const ORBIT = { x: 0.0315, y: -0.001, z: 0.064 };
const archX = (a: number): number => 0.0305 * Math.sin(a);
const archZ = (a: number): number => 0.041 + 0.0415 * Math.cos(a);

function skullShape(minR: number): Shape {
  const L = new LimbSet(1, undefined, minR);
  // Hirnschale
  L.chain([[0, 0.037, -0.02, 0.0685]], 0, 'bone', { sx: 0.99, k: 0.03 });
  L.chain([[0, 0.027, -0.058, 0.0545]], 0, 'bone', { sx: 1.08, k: 0.03 });
  L.chain([[0, 0.049, 0.018, 0.05]], 0, 'bone', { sx: 1.1, k: 0.03 });
  L.chain([[0, -0.016, -0.036, 0.039], [0, -0.022, 0.0, 0.03]], 0, 'bone', { sx: 1.1, k: 0.025 });
  // Brauenbögen, seitlicher Augenhöhlenrand
  L.pair([[0.006, 0.0165, 0.0805, 0.0085], [0.03, 0.022, 0.0775, 0.0092], [0.0515, 0.0125, 0.058, 0.0078], [0.054, -0.007, 0.0525, 0.0068]], 0, 0, 'bone', { k: 0.01 });
  // Jochbein und abstehender Jochbogen
  L.pair([[0.0535, -0.014, 0.0535, 0.0082], [0.0435, -0.0275, 0.0625, 0.0095], [0.029, -0.031, 0.0685, 0.0085]], 0, 0, 'bone', { k: 0.009 });
  L.pair([[0.0545, -0.0185, 0.05, 0.0068], [0.0685, -0.018, 0.022, 0.0046], [0.066, -0.0135, -0.012, 0.0058]], 0, 0, 'bone', { sx: 0.8, k: 0.006 });
  // Seitenwand der Augenhöhle (Keilbein): schließt die Höhle zur Schläfe
  L.pair([[0.044, 0.003, 0.043, 0.0135], [0.041, -0.014, 0.041, 0.0125]], 0, 0, 'bone', { k: 0.008 });
  // Warzenfortsatz
  L.pair([[0.0525, -0.028, -0.026, 0.0125], [0.049, -0.0425, -0.02, 0.0075]], 0, 0, 'bone', { k: 0.012 });
  // Oberkiefer mit Zahnfächern, Nasenbein
  L.chain([[0, -0.033, 0.0545, 0.0225]], 0, 'bone', { sx: 1.12, k: 0.018 });
  for (let i = 0; i < 4; i++) {
    const a0 = i * 0.42, a1 = (i + 1) * 0.42;
    L.pair([[archX(a0) * 0.94, -0.0515, archZ(a0) - 0.0095, 0.0092], [archX(a1) * 0.94, -0.0505, archZ(a1) - 0.0095, 0.009]], 0, 0, 'bone', { k: 0.009 });
  }
  L.chain([[0, 0.0135, 0.0775, 0.0066], [0, -0.0095, 0.0885, 0.0052]], 0, 'bone', { sx: 1.15, k: 0.007 });
  // Höhlen: Augen (nach innen verjüngt), birnenförmige Nase, Schläfen, Gaumen, Grube unter dem Jochbein
  L.cut([[ORBIT.x + 0.001, ORBIT.y, ORBIT.z + 0.014, 0.0185], [ORBIT.x - 0.003, ORBIT.y - 0.001, ORBIT.z - 0.012, 0.0145]], { k: 0.0045, sx: 1.08, both: true });
  L.cut([[0, -0.0165, 0.0905, 0.0052], [0, -0.0165, 0.066, 0.004]], { k: 0.003 });
  L.cut([[0.0062, -0.0315, 0.0865, 0.0078], [0.0055, -0.0295, 0.058, 0.006]], { k: 0.003, both: true });
  L.cut([[0.0755, 0.004, 0.022, 0.0165]], { k: 0.014, both: true });
  L.cut([[0.058, -0.024, 0.016, 0.0085], [0.056, -0.046, 0.02, 0.012]], { k: 0.007, both: true });
  L.cut([[0, -0.066, 0.05, 0.0145], [0, -0.066, 0.02, 0.019]], { k: 0.006 });
  L.cut([[0.0405, -0.045, 0.064, 0.007]], { k: 0.012, both: true });
  return L.shape({
    ao: 0.028,
    relief: (x, y, z) => {
      const r = 0.0006 * Math.sin(x * 121 + 0.7) * Math.sin(y * 133) * Math.sin(z * 117 + 1.9);
      if (y < 0.05) return r;
      // Schädelnähte: feine Rinnen als Zickzack längs und quer
      const sag = Math.abs(x - 0.0022 * Math.sin(z * 620)), cor = Math.abs(z - 0.014 - 0.0024 * Math.sin(x * 560));
      return r - 0.0011 * Math.exp(-Math.pow(Math.min(z < 0.014 ? sag : 1, cor) / 0.0022, 2)) * smoothstep(0.05, 0.066, y);
    },
  });
}

function jawShape(minR: number): Shape {
  const L = new LimbSet(1, undefined, minR);
  // Unterkieferkörper, Kinn, Winkel, aufsteigender Ast mit Gelenk- und Kronenfortsatz
  L.pair([[0, -0.1015, 0.0735, 0.0108], [0.0195, -0.1, 0.0625, 0.0102], [0.0375, -0.0915, 0.0325, 0.0092], [0.0495, -0.079, 0.0015, 0.0088]], 0, 0, 'bone', { sx: 0.9, k: 0.012 });
  L.chain([[0, -0.1075, 0.079, 0.0082]], 0, 'bone', { sx: 1.7, k: 0.012 });
  for (let i = 0; i < 3; i++) {
    const a0 = i * 0.45, a1 = (i + 1) * 0.45;
    L.pair([[archX(a0) * 0.91, -0.0925, archZ(a0) - 0.0105, 0.0068], [archX(a1) * 0.93, -0.0905, archZ(a1) - 0.0105, 0.0068]], 0, 0, 'bone', { k: 0.008 });
  }
  L.pair([[0.0495, -0.079, 0.0015, 0.009], [0.0545, -0.05, -0.0075, 0.0088], [0.0565, -0.0275, -0.012, 0.0068]], 0, 0, 'bone', { sx: 0.7, k: 0.009 });
  L.pair([[0.0525, -0.055, 0.002, 0.0075], [0.0535, -0.0335, 0.0085, 0.0045]], 0, 0, 'bone', { sx: 0.7, k: 0.008 });
  L.pair([[0.0565, -0.0245, -0.0125, 0.0068]], 0, 0, 'bone', { sx: 1.2, k: 0.005 });
  return L.shape({ ao: 0.02 });
}

// ───────────────────────────── Rumpf und Gliedmaßen (Figurenraum) ─────────────────────────────

/** Mittellinie der Wirbelsäule in Höhe y (Tiefe z) */
function spineZ(bs: BodySpec, y: number): number {
  const s = bs.s;
  const st = torsoStations(bs);
  const back = -sectionAt(st, Math.min(y, bs.shoulderY - 0.03 * s)).zb * 0.62;
  const top = bs.bones[B.HEAD].z - 0.01 * s;
  return lerp(back, top, smoothstep(bs.shoulderY - 0.05 * s, bs.bones[B.HEAD].y, y));
}

const boneAt = (bs: BodySpec, y: number): number => (y < (bs.bones[B.HIPS].y + bs.bones[B.SPINE].y) / 2 ? B.HIPS : y < bs.bones[B.CHEST].y ? B.SPINE : y < bs.shoulderY ? B.CHEST : y < bs.bones[B.HEAD].y - 0.02 * bs.s ? B.NECK : B.HEAD);

function vertebra(L: LimbSet, bs: BodySpec, y: number, r: number, h: number, back: number, drop: number, wide: number): void {
  const s = bs.s, z = spineZ(bs, y), b = boneAt(bs, y);
  L.chain([[0, y - h * 0.24, z, r], [0, y + h * 0.24, z, r]], b, 'bone', { sx: 1.18, k: 0.006 * s });
  // Wirbelbogen und Dornfortsatz, Querfortsätze
  L.chain([[0, y - 0.1 * h, z - r * 0.9, 0.0072 * s], [0, y - drop, z - back, 0.0056 * s]], b, 'bone', { sx: 0.75, k: 0.005 * s });
  L.pair([[r * 0.7, y + 0.12 * h, z - r * 0.55, 0.0062 * s], [wide, y + 0.2 * h, z - r * 1.15, 0.0054 * s]], b, b, 'bone', { k: 0.005 * s });
}

/** Hals (7 Wirbel) */
function neckShape(bs: BodySpec, minR: number): Shape {
  const s = bs.s;
  const L = new LimbSet(1, undefined, minR);
  const y0 = bs.shoulderY - 0.012 * s, y1 = bs.bones[B.HEAD].y + 0.022 * s;
  const n = 6, h = (y1 - y0) / n;
  L.chain(Array.from({ length: 5 }, (_, i) => [0, lerp(y0, y1, i / 4), spineZ(bs, lerp(y0, y1, i / 4)), 0.0092 * s] as P4), [B.CHEST, B.NECK, B.NECK, B.HEAD], 'gap', { k: 0.004 * s });
  for (let i = 0; i < n; i++) vertebra(L, bs, y0 + (i + 0.5) * h, 0.0134 * s, h, (i === 0 ? 0.036 : 0.026) * s, 0.012 * s, 0.024 * s);
  return L.shape({ ao: 0.02 * s });
}

/** Brust- und Lendenwirbel (12 + 5) */
export const THORAX = 12;
export function ribY(bs: BodySpec, i: number): number {
  const s = bs.s;
  return lerp(bs.shoulderY - 0.024 * s, bs.hipY + 0.205 * s, i / (THORAX - 1));
}
function spineShape(bs: BodySpec, minR: number): Shape {
  const s = bs.s;
  const L = new LimbSet(1, undefined, minR);
  const y0 = bs.hipY + 0.05 * s, yT = ribY(bs, THORAX - 1), y1 = bs.shoulderY;
  const pts: P4[] = [], bones: number[] = [];
  for (let i = 0; i <= 10; i++) {
    const y = lerp(y0, y1, i / 10);
    pts.push([0, y, spineZ(bs, y), 0.0125 * s]);
    bones.push(boneAt(bs, y));
  }
  L.chain(pts, bones, 'gap', { sx: 1.15, k: 0.004 * s });
  const nl = 5, hl = (yT - y0) / nl;
  for (let i = 0; i < nl; i++) vertebra(L, bs, y0 + (i + 0.45) * hl, 0.0195 * s, hl, 0.05 * s, 0.006 * s, 0.043 * s);
  const ht = (ribY(bs, 0) - yT) / (THORAX - 1);
  for (let i = 0; i < THORAX; i++) vertebra(L, bs, ribY(bs, i), lerp(0.0142, 0.0172, i / 11) * s, ht, 0.043 * s, 0.024 * s, 0.03 * s);
  return L.shape({ ao: 0.026 * s });
}

function pelvisShape(bs: BodySpec, minR: number): Shape {
  const s = bs.s, y = bs.hipY, hx = bs.hipX;
  const L = new LimbSet(s, undefined, minR / s);
  const p = (x: number, dy: number, z: number, r: number): P4 => [x, y / s + dy, z, r];
  const X = hx / s;
  const H = B.HIPS;
  const zs = spineZ(bs, y + 0.05 * s) / s;
  // Kreuzbein, Steißbein
  L.chain([p(0, 0.05, zs, 0.0235), p(0, 0.012, zs - 0.016, 0.02), p(0, -0.03, zs - 0.016, 0.0135), p(0, -0.062, zs + 0.002, 0.0072)], H, 'bone', { sx: 1.55, k: 0.014 });
  for (const q of [0.03, 0.005, -0.02]) L.chain([p(0, q, zs - 0.03, 0.0062)], H, 'bone', { k: 0.006 });
  // Darmbeinschaufel: Fächer von der Pfanne zum Kamm
  const A = p(X * 0.98, 0.006, 0.002, 0.0245);
  const crest: P4[] = [p(0.034, 0.05, zs - 0.004, 0.0095), p(0.062, 0.088, zs + 0.012, 0.0085), p(0.097, 0.108, -0.024, 0.0082), p(0.124, 0.102, 0.012, 0.0088), p(0.133, 0.074, 0.044, 0.0098), p(0.122, 0.052, 0.051, 0.0085)];
  L.pair([A, [A[0] - 0.004, A[1], A[2], 0.021]], H, H, 'bone', { k: 0.012 });
  L.pair(crest, H, H, 'bone', { k: 0.01 });
  for (let i = 0; i < crest.length - 1; i++)
    for (const t of [0, 0.5]) {
      const a = crest[i], b = crest[i + 1];
      const c: P4 = [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t), 0.0068];
      L.pair([[A[0] - 0.002, A[1] + 0.014, A[2] - 0.006, 0.0095], [lerp(A[0], c[0], 0.5) - 0.006, lerp(A[1], c[1], 0.5), lerp(A[2], c[2], 0.5) - 0.004, 0.0064], c], H, H, 'bone', { k: 0.012 });
    }
  // Schambein, Sitzbein mit Hüftloch
  L.pair([p(X * 0.86, -0.006, 0.018, 0.012), p(0.034, -0.022, 0.05, 0.0088), p(0.0075, -0.034, 0.053, 0.0112)], H, H, 'bone', { k: 0.009 });
  L.pair([p(X * 0.9, -0.016, -0.012, 0.0145), p(0.062, -0.058, -0.022, 0.0125), p(0.052, -0.08, -0.008, 0.0128), p(0.03, -0.066, 0.026, 0.0072), p(0.0095, -0.044, 0.047, 0.0085)], H, H, 'bone', { k: 0.009 });
  L.cut([[A[0] + 0.0215, A[1] - 0.003, A[2], 0.0205]], { k: 0.004, both: true });
  return L.shape({ ao: 0.03 * s });
}

/** linkes Schulterblatt mit Gräte, Schulterhöhe und Rabenschnabelfortsatz */
function scapulaShape(bs: BodySpec, minR: number): Shape {
  const s = bs.s;
  const L = new LimbSet(s, undefined, minR / s);
  const y = bs.shoulderY / s, X = bs.shoulderX / s;
  const st = torsoStations(bs);
  const zb = (h: number): number => -sectionAt(st, bs.shoulderY + h * s).zb / s - 0.004;
  const C = B.CHEST, S = B.L_SHO;
  const low: P4 = [0.078, y - 0.172, zb(-0.172), 0.0072];
  const top: P4 = [0.052, y - 0.028, zb(-0.04) + 0.012, 0.0066];
  const gl: P4 = [X - 0.026, y - 0.026, -0.03, 0.0135];
  const upper = (t: number): P4 => [lerp(top[0], gl[0] - 0.01, t), lerp(top[1], gl[1] - 0.012, t), lerp(top[2], gl[2] - 0.01, t), 0.0062];
  for (let i = 0; i <= 5; i++) L.chain([low, [lerp(low[0], upper(i / 5)[0], 0.5), lerp(low[1], upper(i / 5)[1], 0.5), lerp(low[2], upper(i / 5)[2], 0.5) - 0.002, 0.0056], upper(i / 5)], [C, i > 2 ? S : C], 'bone', { k: 0.012 });
  L.chain([low, [0.053, y - 0.1, zb(-0.1), 0.0064], top, [0.085, y - 0.014, -0.058, 0.0056], gl], [C, C, S, S], 'bone', { k: 0.007 });
  L.chain([low, [0.108, y - 0.09, zb(-0.09) + 0.03, 0.0074], gl], [C, S], 'bone', { k: 0.007 });
  // Gräte → Schulterhöhe
  L.chain([[0.056, y - 0.062, zb(-0.06) - 0.004, 0.0052], [0.095, y - 0.032, -0.082, 0.0066], [X - 0.012, y + 0.012, -0.05, 0.0082], [X + 0.002, y + 0.02, -0.022, 0.0082]], [C, S, S], 'bone', { k: 0.007 });
  L.chain([gl, [X - 0.032, y + 0.0, -0.002, 0.0066]], S, 'bone', { k: 0.007 });
  return L.shape({ ao: 0.022 * s });
}

type P = { x: number; y: number; z: number };
const off = (p: P, s: number, x: number, y: number, z: number, r: number): P4 => [p.x + x * s, p.y + y * s, p.z + z * s, r * s];

function humerusShape(bs: BodySpec, minR: number): Shape {
  const s = bs.s, sh = bs.bones[B.L_UARM], el = bs.bones[B.L_FARM], U = B.L_UARM;
  const L = new LimbSet(1, undefined, minR);
  L.chain([off(sh, s, -0.009, -0.002, -0.004, 0.0215)], U, 'bone', { k: 0.008 * s });
  L.chain([off(sh, s, 0.0115, -0.012, 0.006, 0.0125)], U, 'bone', { k: 0.01 * s });
  L.chain([off(sh, s, 0.002, -0.02, 0, 0.0165), off(sh, s, 0.004, -0.06, 0, 0.0118), off(sh, s, 0.004, (el.y - sh.y) / s * 0.5, 0.002, 0.0098), off(el, s, 0, 0.05, 0, 0.0104), off(el, s, 0, 0.022, 0, 0.0118)], U, 'bone', { k: 0.01 * s });
  L.chain([off(sh, s, 0.0135, -0.09, 0.002, 0.0062)], U, 'bone', { k: 0.012 * s });
  L.chain([off(el, s, -0.021, 0.018, -0.002, 0.0088), off(el, s, 0.019, 0.016, -0.002, 0.0082)], U, 'bone', { k: 0.008 * s });
  L.chain([off(el, s, -0.0125, 0.0045, 0.003, 0.0108), off(el, s, 0.0125, 0.0045, 0.004, 0.0102)], U, 'bone', { k: 0.005 * s });
  L.cut([off(el, s, 0, 0.02, -0.0165, 0.0085)], { k: 0.004 * s });
  return L.shape({ ao: 0.018 * s });
}

function forearmShape(bs: BodySpec, minR: number): Shape {
  const s = bs.s, el = bs.bones[B.L_FARM], wr = bs.bones[B.L_HAND], F = B.L_FARM;
  const L = new LimbSet(1, undefined, minR);
  const m = (wr.y - el.y) / s;
  // Elle (Kleinfingerseite) mit Ellenbogenhaken
  L.chain([off(el, s, 0.002, 0.012, -0.0205, 0.0092), off(el, s, 0.002, -0.012, -0.0155, 0.0112), off(el, s, 0.002, -0.05, -0.0125, 0.0078), off(el, s, 0.001, m * 0.55, -0.0155, 0.0062), off(wr, s, 0, 0.03, -0.0135, 0.0058), off(wr, s, 0, 0.009, -0.0125, 0.0076)], F, 'bone', { k: 0.006 * s });
  // Speiche (Daumenseite), leicht gebogen
  L.chain([off(el, s, -0.002, -0.013, 0.0085, 0.0098), off(el, s, -0.002, -0.03, 0.0085, 0.0062), off(el, s, -0.001, -0.046, 0.0085, 0.0082), off(el, s, 0, m * 0.5, 0.0145, 0.0068), off(wr, s, 0, 0.035, 0.0095, 0.0078), off(wr, s, 0, 0.0095, 0.0065, 0.0112)], F, 'bone', { k: 0.005 * s });
  return L.shape({ ao: 0.016 * s });
}

export const RAYS = [
  { z: 0.36, len: 0.5, fan: 0.075, r: 1, up: 0 },
  { z: 0.12, len: 0.56, fan: 0.02, r: 1.04, up: 0 },
  { z: -0.13, len: 0.52, fan: -0.035, r: 0.98, up: 0 },
  { z: -0.37, len: 0.43, fan: -0.095, r: 0.88, up: 0 },
] as const;
/** Hand im Handraum (character/hands.ts): Handwurzel, Mittelhand, Fingerglieder an den Fingerknochen */
function handShape(bs: BodySpec, minR: number): Shape {
  const { hl, hw, mcp, pip, thumb } = bs.hand;
  const L = new LimbSet(1, undefined, minR);
  const H = B.L_HAND;
  const r = hw * 0.066;
  for (const [y, z, k] of [[-0.07, 0.2, 1.25], [-0.075, -0.02, 1.3], [-0.065, -0.22, 1.15], [-0.15, 0.26, 1.2], [-0.16, 0.05, 1.3], [-0.155, -0.18, 1.2]] as const) L.chain([[0, y * hl, z * hw, r * k]], H, 'bone', { k: 0.05 * hw });
  for (const [i, f] of RAYS.entries()) {
    const F = B.L_FING + i * 3;
    const z = (y: number): number => f.z * hw + f.fan * Math.max(0, -mcp - y);
    const q = r * f.r;
    const bone = (y0: number, y1: number, b: number, k0: number, k1: number, x0 = 0, x1 = 0): void => {
      const d = y1 - y0;
      L.chain([[x0, y0, z(y0), q * k0], [lerp(x0, x1, 0.2), y0 + d * 0.2, z(y0 + d * 0.2), q * 0.8 * k0], [lerp(x0, x1, 0.75), y0 + d * 0.75, z(y0 + d * 0.75), q * 0.72 * k1], [x1, y1, z(y1), q * 1.12 * k1]], b, 'bone', { k: 0.02 * hw });
    };
    // Mittelhand läuft zur Handwurzel zusammen
    L.chain([[0, -0.19 * hl, f.z * hw * 0.72, q * 1.15], [-0.002 * bs.s, -0.32 * hl, f.z * hw * 0.88, q * 0.82], [0, -mcp + 0.01 * hl, f.z * hw, q * 1.28]], H, 'bone', { k: 0.025 * hw });
    bone(-mcp - 0.035 * hl, -pip + 0.012 * hl, F, 1.05, 0.98);
    const yT = -mcp - hl * f.len, yD = lerp(-pip, yT, 0.55);
    bone(-pip - 0.022 * hl, yD + 0.01 * hl, F + 1, 0.95, 0.88, 0, 0.15 * q);
    L.chain([[0.2 * q, yD - 0.02 * hl, z(yD), q * 0.82], [0.8 * q, yT, z(yT), q * 0.42]], F + 2, 'bone', { k: 0.02 * hw });
  }
  const d = v3(0.15, -0.9, 0.36).normalize(), tl = hl * 0.52;
  const T = (u: number, k: number): P4 => [thumb[0] * 0.5 + d.x * tl * u, thumb[1] + d.y * tl * u, thumb[2] * 0.85 + d.z * tl * u, r * k];
  L.chain([T(-0.08, 1.15), T(0.15, 0.84), T(0.3, 1.2)], [H, B.L_THUMB], 'bone', { k: 0.02 * hw });
  L.chain([T(0.37, 1.05), T(0.52, 0.76), T(0.63, 1.02)], B.L_THUMB, 'bone', { k: 0.02 * hw });
  L.chain([T(0.7, 0.92), T(0.95, 0.42)], B.L_THUMB2, 'bone', { k: 0.02 * hw });
  return L.shape({ ao: 0.012 * bs.s });
}

function femurShape(bs: BodySpec, minR: number): Shape {
  const s = bs.s, hip = bs.bones[B.L_THIGH], kn = bs.bones[B.L_SHIN], T = B.L_THIGH;
  const L = new LimbSet(1, undefined, minR);
  L.chain([off(hip, s, 0.004, 0.005, 0, 0.0222)], T, 'bone', { k: 0.004 * s });
  L.chain([off(hip, s, 0.012, -0.002, 0, 0.0128), off(hip, s, 0.036, -0.026, -0.002, 0.0152)], T, 'bone', { k: 0.01 * s });
  L.chain([off(hip, s, 0.041, -0.008, -0.006, 0.0132), off(hip, s, 0.0425, -0.03, -0.004, 0.0142)], T, 'bone', { k: 0.012 * s });
  L.chain([off(hip, s, 0.02, -0.056, -0.012, 0.0082)], T, 'bone', { k: 0.012 * s });
  const m = (kn.y - hip.y) / s;
  L.chain([off(hip, s, 0.035, -0.04, 0, 0.0158), off(hip, s, 0.031, m * 0.28, 0.006, 0.0128), off(hip, s, 0.02, m * 0.6, 0.009, 0.0122), off(kn, s, 0.004, 0.065, 0.004, 0.0142), off(kn, s, 0, 0.035, 0.002, 0.0188)], T, 'bone', { k: 0.012 * s });
  L.pair([[0.0172 * s, kn.y + 0.0185 * s, kn.z - 0.006 * s, 0.0168 * s]], T, T, 'bone', { k: 0.008 * s });
  // Gelenkknorren sitzen am Knie, nicht an der Körpermitte
  const pair = L.limbs.splice(-2, 2);
  for (const l of pair) {
    l.a[0] += kn.x;
    l.b[0] += kn.x;
    L.limbs.push(l);
  }
  L.cut([off(kn, s, 0, 0.006, -0.02, 0.0085)], { k: 0.005 * s });
  L.cut([off(kn, s, 0, 0.026, 0.0245, 0.0065)], { k: 0.007 * s });
  return L.shape({ ao: 0.022 * s });
}

function shinShape(bs: BodySpec, minR: number): Shape {
  const s = bs.s, kn = bs.bones[B.L_SHIN], an = bs.bones[B.L_FOOT], S = B.L_SHIN;
  const L = new LimbSet(1, undefined, minR);
  const m = (an.y - kn.y) / s;
  // Schienbein: Plateau, Höcker, dreikantiger Schaft, Innenknöchel
  L.chain([off(kn, s, -0.0135, -0.012, -0.002, 0.0148), off(kn, s, 0.0135, -0.012, -0.002, 0.0148)], S, 'bone', { k: 0.008 * s });
  L.chain([off(kn, s, 0, -0.02, 0, 0.0175), off(kn, s, -0.002, -0.06, 0.002, 0.0142), off(kn, s, -0.003, m * 0.4, 0.004, 0.0118), off(kn, s, -0.002, m * 0.72, 0.001, 0.0098), off(an, s, -0.002, 0.035, 0, 0.0112), off(an, s, -0.001, 0.015, 0, 0.0142)], S, 'bone', { k: 0.012 * s });
  L.chain([off(kn, s, 0, -0.038, 0.0165, 0.0082), off(kn, s, -0.002, m * 0.45, 0.0125, 0.0052)], S, 'bone', { k: 0.01 * s });
  L.chain([off(an, s, -0.0145, 0.006, 0.002, 0.0088)], S, 'bone', { k: 0.008 * s });
  // Wadenbein außen
  L.chain([off(kn, s, 0.0265, -0.027, -0.012, 0.0092), off(kn, s, 0.0255, -0.05, -0.012, 0.0068), off(kn, s, 0.023, m * 0.6, -0.009, 0.0066), off(an, s, 0.0195, 0.03, -0.006, 0.0072), off(an, s, 0.0195, 0.002, -0.004, 0.0092)], S, 'bone', { k: 0.005 * s });
  // Kniescheibe
  L.chain([off(kn, s, 0, 0.012, 0.0275, 0.0115), off(kn, s, 0, 0.0, 0.0285, 0.0085)], S, 'bone', { sx: 1.25, k: 0.003 * s });
  return L.shape({ ao: 0.02 * s });
}

function footShape(bs: BodySpec, minR: number): Shape {
  const s = bs.s, F = B.L_FOOT, fl = bs.footLen;
  const L = new LimbSet(1, undefined, minR);
  const h = bs.ankleY;
  L.chain([[0, h - 0.008 * s, 0, 0.0155 * s], [0, h - 0.018 * s, 0.022 * s, 0.013 * s]], F, 'bone', { sx: 1.15, k: 0.007 * s });
  L.chain([[0, 0.0185 * s, -0.048 * s, 0.0165 * s], [0.004 * s, 0.031 * s, -0.012 * s, 0.0145 * s], [0.012 * s, 0.026 * s, 0.03 * s, 0.0105 * s]], F, 'bone', { sx: 0.95, k: 0.008 * s });
  for (let q = 0; q < 5; q++) {
    const u = q / 4;
    const x0 = lerp(-0.013, 0.021, u) * s, x1 = lerp(-0.024, 0.036, u) * s;
    const k = q === 0 ? 1.4 : 1 - 0.08 * u;
    const z0 = lerp(0.048, 0.036, u) * s, zb = lerp(0.52, 0.42, u) * fl, zt = lerp(0.76, 0.58, u * u) * fl;
    L.chain([[x0, lerp(0.042, 0.02, u) * s, z0 - 0.012 * s, 0.0098 * s]], F, 'bone', { k: 0.007 * s });
    L.chain([[x0, lerp(0.041, 0.02, u) * s, z0, 0.0074 * s * k], [lerp(x0, x1, 0.5), lerp(0.027, 0.0145, u) * s, lerp(z0, zb, 0.5), 0.0052 * s * k], [x1, 0.0092 * s * k, zb, 0.0074 * s * k]], F, 'bone', { k: 0.004 * s });
    const za = zb + 0.016 * s;
    L.chain([[x1, 0.0085 * s * k, za, 0.0058 * s * k], [x1, 0.0095 * s, lerp(za, zt, 0.45), 0.0044 * s * k], [x1, 0.0072 * s * k, lerp(za, zt, 0.62), 0.0058 * s * k], [x1, 0.0058 * s, zt, 0.0034 * s * k]], F, 'bone', { k: 0.003 * s });
  }
  return L.shape({ ao: 0.014 * s, floor: 0.0008 });
}

// ───────────────────────────── Teile, Vorrat ─────────────────────────────

/** Kantenlänge (m bei Körpergröße s = 1) je Teil: [Mittel, Fein] */
const CELLS: Record<string, [number, number]> = {
  skull: [0.0142, 0.0068], jaw: [0.012, 0.0061], neck: [0.0145, 0.0078], spine: [0.0205, 0.0102], pelvis: [0.021, 0.0108], scapula: [0.021, 0.01],
  humerus: [0.0165, 0.0088], forearm: [0.0155, 0.0082], hand: [0.0135, 0.0064], femur: [0.0185, 0.01], shin: [0.0175, 0.0093], foot: [0.0158, 0.0082],
};
const FAR_SKULL = 0.027;

function partsOf(bs: BodySpec, trunk: boolean, tier: DetailTier): SculptPart[] {
  const s = bs.s;
  const mk = (name: string, shape: (r: number) => Shape, scale: number, soft: number): SculptPart => {
    const cell = (tier === 0 ? FAR_SKULL : CELLS[name][tier - 1]) * scale;
    // dünne Teile mindestens so dick, dass das Gitter sie sicher trifft
    return { name, shape: shape(cell * (tier === 2 ? 0.68 : 0.62)), cell, soft };
  };
  const head = [mk('skull', skullShape, 1, 0.01)];
  if (tier === 0) return head;
  head.push(mk('jaw', jawShape, 1, 0.01));
  const list: [string, (b: BodySpec, r: number) => Shape][] = [['neck', neckShape], ['pelvis', pelvisShape], ['humerus', humerusShape], ['forearm', forearmShape], ['hand', handShape], ['femur', femurShape], ['shin', shinShape], ['foot', footShape]];
  if (trunk) list.push(['spine', spineShape], ['scapula', scapulaShape]);
  return [...head, ...list.map(([n, f]) => mk(n, (r) => f(bs, r), s, (n === 'spine' || n === 'neck' ? 0.03 : 0.012) * s))];
}

const store = new Map<string, Map<string, SkinData>>();
const keyOf = (bs: BodySpec, trunk: boolean, tier: DetailTier): string => `skeleton:${bs.H.toFixed(3)}:${trunk}:${tier}`;
export function prepBones(bs: BodySpec, trunk: boolean, tier: DetailTier, ms: number): boolean {
  const key = keyOf(bs, trunk, tier);
  return store.has(key) || sculptStep(key, () => partsOf(bs, trunk, tier), ms);
}
function bonesOf(bs: BodySpec, trunk: boolean, tier: DetailTier): Map<string, SkinData> {
  const key = keyOf(bs, trunk, tier);
  let m = store.get(key);
  if (!m) store.set(key, (m = takeSculpt(key, () => partsOf(bs, trunk, tier)).skins));
  return m;
}

let skullField: Field | null = null;
export function skullSurface(bs: BodySpec): HeadSurface {
  skullField ??= new Field(skullShape(0));
  const k = bs.headH / 0.235;
  return { c: bs.head.c.clone().add(v3(0, 0, -0.004 * k)), k, field: skullField };
}

// ───────────────────────────── Farbe ─────────────────────────────

/** gealterter Knochen: helle Kanten, Flecken, Erde in Vertiefungen; `m` = Maßstab der Flecken */
function boneColor(p: SkinPoint, m: number, out: RGB): void {
  const x = p.x * m, y = p.y * m, z = p.z * m;
  const n1 = Math.sin(x * 29 + 1.2) * Math.sin(y * 23 + 0.4) * Math.sin(z * 31 + 2);
  const n2 = Math.sin(x * 97 + y * 41) * Math.sin(y * 83 - z * 37) * Math.sin(z * 91 + x * 47);
  let c = mix(BONE, BONE_LIGHT, 0.55 * smoothstep(0.75, 1, p.ao));
  c = mix(c, STAIN, Math.min(0.55, Math.max(0, 0.12 + 0.55 * n1 + 0.35 * n2)));
  c = mix(c, EARTH, 0.85 * Math.pow(1 - p.ao, 0.85) + 0.14 * Math.max(0, -p.ny));
  if ((p.mats.get('gap') ?? 0) > 0.5) c = mix(c, EARTH, 0.55);
  setRGB(out, scaleRGB(c, 0.42 + 0.58 * Math.pow(p.ao, 0.7)));
}

// ───────────────────────────── Aufbau ─────────────────────────────

const RIGHT = new Map<number, number>([
  [B.L_SHO, B.R_SHO], [B.L_UARM, B.R_UARM], [B.L_FARM, B.R_FARM], [B.L_HAND, B.R_HAND],
  ...Array.from({ length: HAND_BONES }, (_, i): [number, number] => [B.L_FING + i, B.R_FING + i]),
  [B.L_THIGH, B.R_THIGH], [B.L_SHIN, B.R_SHIN], [B.L_FOOT, B.R_FOOT],
]);

export function buildSkull(mb: MeshBuilder, bs: BodySpec, glow: RGB, tier: DetailTier, trunk: boolean): { L: HeadSurface; mouth: THREE.Vector3 } {
  const H = skullSurface(bs);
  const { k } = H;
  const fine = tier === 2, far = tier === 0;
  const m = bonesOf(bs, trunk, tier);
  const place = (d: SkinData, sk: SkinW, hollow: boolean): void => {
    const base = mb.vcount;
    const c: RGB = [1, 1, 1];
    const p = { x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, mats: d.mats[0], ao: 1 };
    for (let i = 0; i < d.pos.length / 3; i++) {
      p.x = d.pos[i * 3];
      p.y = d.pos[i * 3 + 1];
      p.z = d.pos[i * 3 + 2];
      p.nx = d.nor[i * 3];
      p.ny = d.nor[i * 3 + 1];
      p.nz = d.nor[i * 3 + 2];
      p.mats = d.mats[i];
      p.ao = d.ao ? d.ao[i] : 1;
      boneColor(p, 1.6, c);
      if (hollow) {
        // Augenhöhlen und Nase: nach innen schwarz
        const ax = Math.abs(p.x);
        const e = Math.hypot((ax - ORBIT.x) / 1.05, p.y - ORBIT.y) / 0.0185, q = Math.hypot((ax - 0.004) * 1.25, (p.y + 0.027) * 0.72) / 0.0095;
        const dz = smoothstep(0.076, 0.056, p.z), dn = smoothstep(0.082, 0.07, p.z);
        const hole = Math.max(p.z > 0.02 ? smoothstep(1.12, 0.85, e) * dz : 0, p.z > 0.04 ? smoothstep(1.3, 0.95, q) * dn : 0);
        c[0] += (HOLLOW[0] - c[0]) * hole;
        c[1] += (HOLLOW[1] - c[1]) * hole;
        c[2] += (HOLLOW[2] - c[2]) * hole;
      }
      mb.vertex(H.c.x + p.x * k, H.c.y + p.y * k, H.c.z + p.z * k, p.nx, p.ny, p.nz, c, (Math.atan2(p.x, p.z) * 0.08) / 0.06, p.y / 0.06, sk);
    }
    for (const i of d.idx) mb.idx[G_MATTE].push(base + i);
  };
  mb.surface = SURF.bone;
  place(m.get('skull')!, SH, true);
  if (far) {
    // Kiefer und Augenhöhlen als einfache Formen
    for (const sx of [1, -1]) mb.sweep([world(H, [sx * 0.05, -0.04, -0.005]), world(H, [sx * 0.045, -0.085, 0.01]), world(H, [0, -0.098, 0.07])], [[0.012 * k, 0.012 * k]], 3, { color: BONE, skin: SJ });
  } else {
    place(m.get('jaw')!, SJ, false);
    teeth(mb, H, tier);
  }
  // Glut in den Höhlen: kleiner heißer Kern, schwacher Hof auf der Rückwand
  mb.surface = SURF.eye;
  const hot: RGB = [Math.min(1.7, glow[0] * 1.5 + 0.3), Math.min(1.7, glow[1] * 1.5 + 0.3), Math.min(1.7, glow[2] * 1.5 + 0.3)];
  for (const sx of [1, -1]) {
    const e = world(H, [sx * (ORBIT.x - 0.002), ORBIT.y - 0.001, ORBIT.z - (far ? -0.004 : 0.011)]);
    if (far) {
      mb.ellipsoid(e, 0.013 * k, 0.013 * k, 0.008 * k, 2, 5, { group: G_GLOW, color: hot, skin: SH });
      continue;
    }
    mb.ellipsoid(e, 0.0052 * k, 0.0052 * k, 0.0052 * k, fine ? 7 : 4, fine ? 12 : 7, { group: G_GLOW, color: hot, skin: SH });
    mb.ellipsoid(e.clone().add(v3(0, 0, -0.006 * k)), 0.0128 * k, 0.0122 * k, 0.0035 * k, fine ? 5 : 3, fine ? 14 : 8, {
      group: G_GLOW, skin: SH,
      color: (_i, _j, x, y, _z, o) => setRGB(o, scaleRGB(glow, 0.42 * Math.pow(Math.max(0, 1 - Math.hypot(x - e.x, y - e.y) / (0.0126 * k)), 2.2))),
    });
  }
  mb.surface = SURF.bone;
  if (fine) {
    // Sprünge: dunkle, gezackte Risse über Stirn und Schläfe
    const crack = rgb('#2b2015');
    stripe(mb, H, [[0.42, 0.95, 0.42], [0.36, 0.72, 0.62], [0.5, 0.56, 0.7], [0.46, 0.36, 0.84]], 0.0011, crack, SH, 9, 0.0004);
    stripe(mb, H, [[0.5, 0.56, 0.7], [0.68, 0.52, 0.55], [0.74, 0.62, 0.34]], 0.0009, crack, SH, 6, 0.0004);
    stripe(mb, H, [[-0.72, 0.86, 0.06], [-0.84, 0.6, 0.12], [-0.9, 0.46, -0.08]], 0.001, crack, SH, 7, 0.0004);
  }
  return { L: H, mouth: world(H, [0, -0.079, 0.082]) };
}

function teeth(mb: MeshBuilder, H: HeadSurface, tier: DetailTier): void {
  const { k } = H;
  const fine = tier === 2;
  const enamel = rgb('#d8ca9f'), root = rgb('#8a7142');
  const n = fine ? 14 : 8;
  const tooth = (a: number, up: boolean, q: number): void => {
    const molar = Math.abs(a) > 0.85;
    const w = (molar ? 0.0054 : 0.004) * (fine ? 1 : 1.55), t = molar ? 0.0045 : 0.0026;
    const x = archX(a) * (up ? 0.98 : 0.93), z = archZ(a) - (up ? 0.0045 : 0.0068);
    const len = (molar ? 0.0135 : Math.abs(Math.abs(a) - 0.52) < 0.12 ? 0.0188 : 0.0172) * (0.93 + 0.12 * hash3(q, up ? 1 : 2, 4));
    const y0 = up ? -0.0575 : -0.0935, dir = up ? -1 : 1;
    const lean = (hash3(q, up ? 5 : 6, 1) - 0.5) * 0.0018;
    const c = mix(enamel, root, 0.55 * hash3(q, up ? 3 : 7, 9));
    mb.sweep(
      [world(H, [x, y0, z]), world(H, [x + lean * 0.5, y0 + dir * len * 0.55, z + 0.001]), world(H, [x + lean, y0 + dir * len * 0.94, z + 0.0006]), world(H, [x + lean, y0 + dir * len, z])],
      [[w * 0.86 * k, t * k], [w * k, t * 1.05 * k], [w * 0.95 * k, t * 0.72 * k], [w * 0.62 * k, t * 0.35 * k]],
      fine ? 6 : 4,
      { cols: [mix(c, root, 0.7), c, mix(c, [1, 1, 1], 0.1), c], skin: up ? SH : SJ, up: v3(Math.cos(a), 0, -Math.sin(a)), capEnd: true },
    );
  };
  for (let q = 0; q < n; q++) {
    const a = (q / (n - 1) - 0.5) * 2 * 1.42;
    if (!(fine && q === 9)) tooth(a, true, q);
    if (!(fine && (q === 3 || q === 10))) tooth(a * 0.96, false, q);
  }
}

/** alle übrigen Knochen (Mittel und Fein); `trunk` = Brustkorb und Wirbelsäule sichtbar */
export function buildBones(mb: MeshBuilder, bs: BodySpec, tier: DetailTier, trunk: boolean): void {
  const s = bs.s;
  const m = bonesOf(bs, trunk, tier);
  const style = {
    group: G_MATTE,
    surface: () => SURF.bone,
    color: (p: SkinPoint, out: RGB): void => boneColor(p, 1 / s, out),
    uv: (p: SkinPoint): [number, number] => [(p.x + p.z) / 0.08, p.y / 0.08],
  };
  const right = (b: number): number => RIGHT.get(b) ?? b;
  const O = v3(0, 0, 0);
  addSkin(mb, m.get('neck')!, style);
  addSkin(mb, m.get('pelvis')!, style);
  if (trunk) addSkin(mb, m.get('spine')!, style);
  for (const side of [1, -1]) {
    const mirror = side < 0;
    const place = { o: O, mirror, bone: mirror ? right : undefined };
    for (const n of ['humerus', 'forearm', 'femur', 'shin', ...(trunk ? ['scapula'] : [])]) addSkin(mb, m.get(n)!, { ...style, place });
    const an = bs.bones[side > 0 ? B.L_FOOT : B.R_FOOT];
    addSkin(mb, m.get('foot')!, { ...style, place: { ...place, o: v3(an.x, 0, an.z) } });
    // Hand: +x zeigt in die Handfläche, links also nach −X
    const wr = bs.bones[side > 0 ? B.L_HAND : B.R_HAND];
    addSkin(mb, m.get('hand')!, { ...style, place: { o: v3(wr.x, wr.y, wr.z + bs.hand.z0), mirror: side > 0, bone: mirror ? right : undefined } });
  }
  if (trunk) ribcage(mb, bs, tier);
}

/** Rippen, Rippenknorpel, Brustbein und Schlüsselbeine */
function ribcage(mb: MeshBuilder, bs: BodySpec, tier: DetailTier): void {
  const s = bs.s;
  const fine = tier === 2;
  const st = torsoStations(bs);
  const seg = fine ? 6 : 4, n = fine ? 13 : 8;
  const cart = mix(BONE, rgb('#9a8558'), 0.6);
  mb.surface = SURF.bone;
  // Brustbeinpunkte: oben Griff, unten Schwertfortsatz
  const sTop = bs.shoulderY - 0.045 * s, sBot = ribY(bs, 7) - 0.028 * s;
  const front = (y: number): THREE.Vector3 => sectionPoint(sectionAt(st, y), 0, -0.012 * s, new THREE.Vector3());
  const tone = (q: number, t: number): RGB => {
    const h = hash3(q, Math.floor(t * 6), 3);
    return scaleRGB(mix(mix(BONE, BONE_LIGHT, 0.4), STAIN, 0.12 + 0.35 * h), 0.72 + 0.28 * Math.sin(Math.min(1, t * 1.1) * PI * 0.9 + 0.2));
  };
  const margin: (THREE.Vector3 | null)[] = [null, null];
  for (let i = 0; i < THORAX; i++) {
    const y0 = ribY(bs, i);
    const floating = i >= 10;
    // vorderes Ende: 1–7 am Brustbein, 8–10 am Knorpel darüber, 11–12 frei
    const ys = lerp(sTop - 0.012 * s, sBot + 0.022 * s, Math.min(1, i / 6.5));
    const drop = (floating ? 0.05 - 0.015 * (i - 10) : 0.05 + 0.0062 * i) * s;
    for (const side of [1, -1]) {
      const broken = side < 0 && i === 6;
      const a0 = 2.86, a1 = floating ? (i === 10 ? 1.55 : 2.05) : broken ? 1.05 : 0.5 + 0.17 * Math.max(0, i - 6);
      const pts: THREE.Vector3[] = [], rad: [number, number][] = [], cols: RGB[] = [], sk: SkinW[] = [];
      const add = (p: THREE.Vector3, w: number, t: number, c: RGB): void => {
        pts.push(v3(p.x * side, p.y, p.z));
        rad.push([w * s, t * s]);
        cols.push(c);
        sk.push(torsoSkin(bs, p.y));
      };
      // Köpfchen am Wirbel
      add(v3(0.014 * s, y0 + 0.004 * s, spineZ(bs, y0) - 0.008 * s), 0.0052, 0.005, scaleRGB(BONE, 0.6));
      for (let q = 0; q < n; q++) {
        const t = q / (n - 1);
        const a = lerp(a0, a1, t);
        // erst steil nach hinten außen, dann im Bogen nach vorn unten
        const y = y0 - drop * smoothstep(0.02, 0.95, t) - 0.006 * s * Math.sin(t * PI);
        const p = sectionPoint(sectionAt(st, y), a, -0.013 * s, new THREE.Vector3());
        const w = lerp(0.0068, 0.0082, smoothstep(0.1, 0.7, t)) * (floating || broken ? 1 - 0.35 * smoothstep(0.75, 1, t) : 1);
        add(p, w, 0.0038, tone(i * 2 + side, t));
      }
      if (!floating && !broken) {
        // Knorpel steigt zum Brustbein an
        const e = pts[pts.length - 1].clone();
        e.x *= side;
        // 1–7 zum Brustbein, 8–10 an den Knorpel darüber: gemeinsamer Rippenbogen
        const above = margin[side > 0 ? 0 : 1];
        const goal = i < 7 || !above ? front(ys).add(v3(0.013 * s, 0, -0.002 * s)) : above.clone().add(v3(0, -0.007 * s, -0.002 * s));
        const mid = e.clone().lerp(goal, 0.45);
        mid.y -= 0.008 * s;
        mid.z += 0.003 * s;
        margin[side > 0 ? 0 : 1] = mid.clone();
        add(mid, 0.0072, 0.0036, cart);
        add(goal, 0.0064, 0.0036, cart);
      }
      mb.sweep(pts, rad, seg, { cols, skins: sk, up: v3(0, 1, 0), capStart: true, capEnd: true, uvTile: 0.05 });
    }
  }
  // Brustbein
  const by: [number, number][] = [[0, 0.02], [0.08, 0.026], [0.2, 0.021], [0.26, 0.0145], [0.45, 0.0175], [0.7, 0.0185], [0.85, 0.013], [1, 0.0055]];
  mb.sweep(by.map(([t]) => front(lerp(sTop + 0.012 * s, sBot - 0.014 * s, t)).add(v3(0, 0, 0.003 * s * Math.sin(t * PI)))), by.map(([, w]) => [w * s, 0.0062 * s] as [number, number]), fine ? 9 : 6, {
    cols: by.map(([t]) => mix(BONE, STAIN, 0.15 + 0.3 * t)), skin: skin1(B.CHEST), up: v3(1, 0, 0), capStart: true, capEnd: true, uvTile: 0.05,
  });
  // Schlüsselbeine: S-förmig vom Brustbein zur Schulterhöhe
  for (const side of [1, -1]) {
    const a = front(sTop + 0.004 * s).add(v3(0.02 * s, 0.004 * s, -0.002 * s));
    const b = v3(bs.shoulderX - 0.002 * s, bs.shoulderY + 0.018 * s, -0.018 * s);
    const P = [a, a.clone().lerp(b, 0.28).add(v3(0, 0.004 * s, 0.012 * s)), a.clone().lerp(b, 0.6).add(v3(0, 0.006 * s, 0.002 * s)), a.clone().lerp(b, 0.85).add(v3(0, 0.003 * s, -0.008 * s)), b];
    const curve = new THREE.CatmullRomCurve3(P).getPoints(fine ? 10 : 5).map((p) => v3(p.x * side, p.y, p.z));
    const last = curve.length - 1;
    mb.sweep(curve, curve.map((_, q) => { const t = q / last; const w = 0.0066 + 0.0045 * Math.pow(Math.abs(t - 0.45) / 0.55, 2); return [w * s, w * s * 0.92] as [number, number]; }), seg, {
      cols: curve.map((_, q) => mix(BONE, STAIN, 0.1 + 0.3 * hash3(q, side, 8))), skins: curve.map((_, q) => (q / last < 0.4 ? skin1(B.CHEST) : skin2(B.CHEST, side > 0 ? B.L_SHO : B.R_SHO, (q / last - 0.4) * 1.4))), capStart: true, capEnd: true, uvTile: 0.05,
    });
  }
}
