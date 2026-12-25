import * as THREE from 'three';
import { G_GLOW, G_MATTE, G_METAL, MeshBuilder, SURF, hash3, lum, mix, rgb, scaleRGB, skin1, skin2, v3, type ColorFn, type RGB, type SkinW } from './meshBuilder';
import { GRIP_Y, type BodySpec } from './proportions';
import { axeBlade, axeEye, boundGrip, crossGuard, ferrule, flange, forgedBar, forgedBlade, haft, lathe, pommelAt, straightPath, taper, wood, type BladeSpec } from './forge';
import type { VisualPart } from './outfit';
import { B } from './rig';

/**
 * Waffen und Gegenstände der D&D-Erweiterung (VisualSpec-kinds aus docs/SPEC_WELT.md).
 * Konvention wie in props.ts: Ursprung = Griffpunkt in der Hand, Waffe entlang +Y,
 * Klingenbreite / Schneide entlang Z, Dicke entlang X.
 * Fernwaffen: Bogen senkrecht (Y), Bauch nach +Z, Sehne bei −Z; Armbrust: Schaft entlang +Y (Schussrichtung), Oberseite +Z.
 */

const PI = Math.PI;

export interface WeaponBuildInfo {
  /** Bogen: Abstand Griff → Sehnenmitte (Ruhelage, entlang −Z des Griffs); Sehnenmitte hängt am Knochen LINE */
  bowString?: number;
  /** Mündung/Spitze relativ zum Griff (Requisitenraum) – Ursprung für Geschosse und Zaubereffekte */
  muzzle?: THREE.Vector3;
}

const STRING: RGB = rgb('#e6dcc2');
const LEATHER: RGB = rgb('#4a2c1a');

/** Segmentzahl je Stufe (Mittel = Vorgabe) */
function segOf(mb: MeshBuilder, mid: number): number {
  return mb.detail === 0 ? Math.max(4, Math.round(mid * 0.7)) : mb.detail === 2 ? Math.round(mid * 1.5) : mid;
}

/** Holzmaserung (Fein) */
function grain(col: RGB): ColorFn {
  return (_i, _j, x, y, z, out) => {
    const g = Math.sin(Math.atan2(z, x) * 5 + y * 37 + Math.sin(y * 9) * 2) * 0.5 + 0.5;
    const n = hash3(Math.round(x * 400), Math.round(y * 60), Math.round(z * 400));
    const f = 1 - 0.13 * g - 0.06 * n;
    out[0] = col[0] * f;
    out[1] = col[1] * f;
    out[2] = col[2] * f;
  };
}

/** Stab/Schaft: Holz (matt, Fein mit Maserung) bzw. Metall */
function rod(mb: MeshBuilder, a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, col: RGB, sk: SkinW, group = G_MATTE, seg = 7, cap = true): void {
  const prev = mb.surface;
  mb.surface = group === G_METAL ? SURF.metal : SURF.wood;
  const fine = mb.detail === 2 && group !== G_METAL;
  mb.sweep([a, b], [[r0, r0], [r1, r1]], segOf(mb, seg), { group, color: fine ? grain(col) : col, skin: sk, capStart: cap, capEnd: cap });
  mb.surface = prev;
}

/**
 * Waffe bauen. Oberflächen: Metallteile in der Metallgruppe ohne eigenen Kanal (→ Metall), Holz, Leder und Sehnen
 * werden in den Fällen bzw. Hilfen gesetzt; der vorige Kanal wird wiederhergestellt.
 */
export function buildWeapon(mb: MeshBuilder, it: VisualPart, bs: BodySpec, o: THREE.Vector3, sk: SkinW): WeaponBuildInfo | null {
  const prev = mb.surface;
  mb.surface = SURF.cloth;
  try {
    return buildWeaponInner(mb, it, bs, o, sk);
  } finally {
    mb.surface = prev;
  }
}

function buildWeaponInner(mb: MeshBuilder, it: VisualPart, bs: BodySpec, o: THREE.Vector3, sk: SkinW): WeaponBuildInfo | null {
  const ws = Math.pow(bs.s, 0.6);
  const info: WeaponBuildInfo = {};
  const metal = it.c1;
  const D = mb.detail, fine = D === 2, leather = (c: RGB): RGB => mix(scaleRGB(c, 0.5), LEATHER, 0.45);
  const at = (y: number, z = 0, x = 0): THREE.Vector3 => v3(o.x + x * ws, o.y + y * ws, o.z + z * ws);
  switch (it.kind) {
    case 'sword':
    case 'longsword':
    case 'dagger': {
      const long = it.kind === 'longsword', dag = it.kind === 'dagger';
      const g0 = (long ? -0.17 : -0.06) * ws, g1 = 0.05 * ws, moon = lum(metal) > 0.72 && metal[2] > metal[0] * 1.08;
      const hilt = dag ? scaleRGB(metal, 0.72) : it.c3;
      boundGrip(mb, o, g0, g1, 0.0145 * ws, it.c2, sk, dag ? undefined : mix(hilt, [1, 1, 1], 0.1));
      pommelAt(mb, v3(o.x, o.y + g0 - (dag ? 0.012 : 0.017) * ws, o.z), (dag ? 0.0165 : long ? 0.0235 : 0.022) * ws, dag ? 'ball' : moon ? 'crown' : 'wheel', hilt, sk, long ? (moon ? it.c2 : rgb('#6e1c1c')) : undefined);
      crossGuard(mb, v3(o.x, o.y + g1 + 0.009 * ws, o.z), (dag ? 0.088 : long ? 0.225 : 0.17) * ws, (dag ? 0.012 : 0.0155) * ws, 0.024 * ws, hilt, sk, (dag ? 0.006 : long ? 0.02 : 0.012) * ws, dag ? 1 : 1.3);
      const len = (dag ? 0.21 : long ? 0.86 : 0.6) * ws, w = (dag ? 0.019 : long ? 0.0265 : 0.0255) * ws, y0 = g1 + 0.012 * ws;
      forgedBlade(mb, { path: straightPath(o, y0, len), w: taper(w, dag ? 0.25 : long ? 0.38 : 0.22, dag ? 0.55 : long ? 0.16 : 0.2), th: (dag ? 0.0048 : 0.0056) * ws, col: metal, fuller: dag ? undefined : [0.24, long ? 0.5 : 0.7] }, sk);
      if (moon && D > 0) {
        // Mondsilber: Runen in der Hohlkehle, von innen erhellt
        for (const sx of [1, -1]) for (let q = 0; q < 6; q++) {
          const y = y0 / ws + 0.07 + q * 0.055, h = 0.013;
          const dash = (ya: number, za: number, yb: number, zb: number): void => mb.sweep([at(ya, za, sx * 0.0036), at(yb, zb, sx * 0.0036)], [[0.0009 * ws, 0.0015 * ws]], 3, { group: G_GLOW, color: [0.12, 0.45, 1], skin: sk });
          dash(y - h, 0, y + h, 0);
          dash(y + (q % 2 ? h : 0), 0, y + (q % 3 ? -0.2 : 0.5) * h, 0.0055 * (q % 2 ? 1 : -1));
          if (fine && q % 3) dash(y - (q % 2 ? 0 : h * 0.4), 0, y - h * 0.9, 0.0055 * (q % 2 ? -1 : 1));
        }
      }
      return info;
    }
    case 'axe': {
      const bend = (y: number): number => 0.012 * ws * (Math.sin((y / ws + 0.06) * 6.2) - Math.sin(0.06 * 6.2));
      haft(mb, o, fine ? [[-0.108, 0.0125, 0.02], [-0.1, 0.0155, 0.0255], [-0.075, 0.0145, 0.02], [-0.03, 0.014, 0.0165], [0.06, 0.0145, 0.0165], [0.2, 0.0135, 0.0165], [0.34, 0.0125, 0.017], [0.44, 0.0125, 0.0175], [0.452, 0.0105, 0.015]].map((r) => r.map((q) => q * ws) as [number, number, number]) : [[-0.105, 0.015, 0.024], [-0.05, 0.0145, 0.0175], [0.15, 0.0142, 0.0165], [0.45, 0.0125, 0.0175]].map((r) => r.map((q) => q * ws) as [number, number, number]), it.c2, sk, 0, bend);
      const hc = v3(o.x, o.y + 0.4 * ws, o.z + bend(0.4 * ws));
      axeEye(mb, hc, 0.07 * ws, 0.021 * ws, 0.028 * ws, metal, sk);
      axeBlade(mb, hc.clone().add(v3(0, 0, 0.018 * ws)), { reach: 0.108 * ws, top: (u) => (0.031 + 0.02 * u * u) * ws, bot: (u) => (-0.031 - 0.058 * u ** 1.9) * ws, belly: 0.014 * ws, th: 0.0145 * ws, col: metal }, 1, sk);
      forgedBar(mb, hc, [[-0.022, 0.017, 0.024], [-0.04, 0.015, 0.022], [-0.044, 0.0125, 0.019]].map((r) => r.map((q) => q * ws) as [number, number, number]), metal, sk, mix(metal, [1, 1, 1], 0.3));
      if (fine) {
        mb.box(v3(hc.x, hc.y + 0.052 * ws, hc.z), 0.007 * ws, 0.004 * ws, 0.022 * ws, { group: G_METAL, color: scaleRGB(metal, 0.7), skin: sk });
        boundGrip(mb, o, -0.07 * ws, 0.045 * ws, 0.0172 * ws, leather(it.c2), sk, undefined, 0, 1.2);
      }
      return info;
    }
    case 'hammer': {
      haft(mb, o, [[-0.078, 0.013, 0.016], [-0.07, 0.0165, 0.0205], [-0.02, 0.0145, 0.018], [0.1, 0.013, 0.016], [0.24, 0.0145, 0.018], [0.355, 0.0145, 0.019]].map((r) => r.map((q) => q * ws) as [number, number, number]), it.c2, sk);
      const hc = at(0.33, 0.012);
      // Finne hinten, achtkantiger Hals, blanke Bahn vorn
      forgedBar(mb, hc, (fine ? [[-0.082, 0.026, 0.0045], [-0.078, 0.027, 0.007], [-0.045, 0.027, 0.021], [-0.03, 0.0285, 0.0275], [0.028, 0.0285, 0.0275], [0.038, 0.0245, 0.0245], [0.05, 0.0245, 0.0245], [0.06, 0.031, 0.031], [0.076, 0.0315, 0.0315], [0.081, 0.029, 0.029]] : [[-0.08, 0.026, 0.007], [-0.032, 0.0285, 0.0275], [0.03, 0.0285, 0.0275], [0.045, 0.0245, 0.0245], [0.06, 0.0315, 0.0315], [0.08, 0.0295, 0.0295]]).map((r) => r.map((q) => q * ws) as [number, number, number]), metal, sk, mix(metal, [1, 1, 1], 0.42));
      if (fine) {
        mb.box(at(0.359), 0.008 * ws, 0.004 * ws, 0.024 * ws, { group: G_METAL, color: scaleRGB(metal, 0.8), skin: sk });
        boundGrip(mb, o, -0.06 * ws, 0.06 * ws, 0.0172 * ws, leather(it.c2), sk, undefined, 0, 1.22);
      }
      return info;
    }
    case 'staff': {
      const below = bs.shoulderY - bs.uArm - bs.fArm - bs.handLen * GRIP_Y + 0.02, H = below + bs.H * 0.3, N = [5, 10, 26][D];
      const pts: THREE.Vector3[] = [], rad: [number, number][] = [];
      for (let q = 0; q <= N; q++) {
        const t = q / N, knot = fine ? 0.0035 * Math.max(0, Math.sin(t * 37)) ** 6 : 0;
        pts.push(v3(o.x + (Math.sin(t * 5) + 0.35 * Math.sin(t * 13)) * 0.008, o.y - below + H * t, o.z + (Math.sin(t * 3 + 1) + 0.4 * Math.sin(t * 11)) * 0.007));
        rad.push([(0.0145 + 0.0035 * t + knot) * ws, (0.0145 + 0.0035 * t + knot * 0.6) * ws]);
      }
      mb.surface = SURF.wood;
      mb.sweep(pts, rad, segOf(mb, 7), { color: wood(mb, it.c1, 1.5), skin: sk, jitter: 0.06, capStart: true, capEnd: true });
      const top = pts[N], rune = lum(it.c2) > 0.42, bark = rune ? scaleRGB(it.c1, 1.25) : it.c1, S = D === 0 ? 0 : fine ? 5 : 4;
      if (D > 0) ferrule(mb, pts[0], 0, 0.05 * ws, 0.0165 * ws, rgb('#6e6a64'), sk);
      // Kopf: Wurzelfinger, die sich um Kristall bzw. Maserknolle winden
      for (let k = 0; k < S; k++) {
        const a0 = (k / S) * PI * 2, M = fine ? 12 : 6, P: THREE.Vector3[] = [], R: [number, number][] = [];
        for (let q = 0; q <= M; q++) {
          const t = q / M, a = a0 + t * (rune ? 1.1 : 2.2), r = (0.012 + (rune ? 0.03 : 0.024) * Math.sin(PI * Math.min(1, t * (rune ? 0.86 : 1.02))) ** 0.8) * ws, e = (0.0095 * (1 - t * 0.68)) * ws;
          P.push(v3(top.x + Math.cos(a) * r, top.y + (-0.04 + t * (rune ? 0.155 : 0.13)) * ws, top.z + Math.sin(a) * r));
          R.push([e, e]);
        }
        mb.sweep(P, R, fine ? 7 : 5, { color: wood(mb, bark, 1.5), skin: sk, capEnd: true, jitter: 0.06 });
      }
      if (rune) {
        // sechseckiger Kristall, von innen leuchtend
        const c = top.clone().add(v3(0, 0.055 * ws, 0));
        lathe(mb, c, [[0, -0.05], [0.013, -0.03], [0.02, 0.0], [0.0175, 0.035], [0, 0.072]].map(([r, y]) => [r * ws, y * ws] as [number, number]), 6, (i, j, _x, _y, _z, out) => { const k = (j % 2 ? 0.62 : 1) * (0.75 + i * 0.09); out[0] = it.c2[0] * k * 0.8; out[1] = it.c2[1] * k; out[2] = Math.min(1.2, it.c2[2] * k * 1.25); }, sk, G_GLOW);
        const axisAt = (y: number): THREE.Vector3 => { const f = Math.min(N - 1e-4, Math.max(0, ((y + below) / H) * N)), i = Math.floor(f); return pts[i].clone().lerp(pts[i + 1], f - i); };
        // eingeritzte, schwach leuchtende Runen auf vier Seiten
        if (D > 0) for (let q = 0; q < 12; q++) {
          const y = (0.13 + q * 0.028) * ws, a = q * 1.57 + 0.4, e = 0.0168 * ws, dash = (y0: number, t0: number, y1: number, t1: number): void => mb.sweep([[y0, t0], [y1, t1]].map(([dy, dt]) => axisAt(y + dy * ws).add(v3(Math.cos(a + dt) * e, 0, Math.sin(a + dt) * e))), [[0.0014 * ws, 0.0014 * ws]], 3, { group: G_GLOW, color: [0.3, 0.62, 0.95], skin: sk });
          dash(-0.011, 0, 0.011, 0);
          dash(q % 2 ? 0.011 : 0, 0, q % 3 ? 0.002 : 0.009, q % 2 ? 0.45 : -0.45);
        }
      } else mb.ellipsoid(top.clone().add(v3(0, 0.03 * ws, 0)), 0.027 * ws, 0.043 * ws, 0.026 * ws, fine ? 9 : 5, fine ? 14 : 7, { color: wood(mb, it.c2, 1.8), skin: sk, jitter: 0.12 });
      boundGrip(mb, o, -0.07 * ws, 0.09 * ws, 0.0195 * ws, leather(it.c1), sk, undefined, 0);
      if (fine) for (const y of [-0.076, 0.09]) ferrule(mb, o, y * ws, (y + 0.012) * ws, 0.0185 * ws, rune ? rgb('#aab4c4') : rgb('#a8905c'), sk);
      return info;
    }
    case 'sickle': {
      haft(mb, o, [[-0.082, 0.012, 0.012], [-0.074, 0.0175, 0.0175], [-0.05, 0.0155, 0.0155], [0, 0.0165, 0.0165], [0.05, 0.014, 0.014], [0.078, 0.0125, 0.0125]].map((r) => r.map((q) => q * ws) as [number, number, number]), it.c2, sk);
      ferrule(mb, o, 0.066 * ws, 0.09 * ws, 0.0135 * ws, scaleRGB(metal, 0.6), sk);
      // Blatt: Kreisbogen, Schneide innen
      const R = 0.088 * ws, c0 = v3(o.x, o.y + 0.112 * ws, o.z + 0.078 * ws), path: BladeSpec['path'] = (t, p, d) => {
        const a = PI * (1.08 - 1.16 * t), k = t < 0.06 ? 1 - (1 - t / 0.06) * 0.1 : 1;
        d.set(0, -Math.sin(a), -Math.cos(a));
        p.set(c0.x, c0.y + Math.sin(a) * R * k, c0.z + Math.cos(a) * R * k);
      };
      mb.sweep([at(0.08), at(0.092, -0.004), at(0.108, -0.01)], [[0.005 * ws, 0.007 * ws]], 6, { group: G_METAL, color: scaleRGB(metal, 0.75), skin: sk });
      forgedBlade(mb, { path, w: (t) => (0.0125 * Math.min(1, 0.55 + t * 3) * (1 - t ** 2.2) + 0.0006) * ws, th: 0.0028 * ws, col: metal, single: true, rows: [6, 13, 26] }, sk);
      return info;
    }
    case 'hoe': {
      const sz = Math.min(1, Math.pow(bs.s, 0.7));
      haft(mb, o, [[-0.12 * sz, 0.013 * ws, 0.013 * ws], [-0.11 * sz, 0.0165 * ws, 0.0165 * ws], [0.3 * sz, 0.0155 * ws, 0.0155 * ws], [1.06 * sz, 0.014 * ws, 0.014 * ws], [1.07 * sz, 0.012 * ws, 0.012 * ws]], it.c2, sk);
      const top = v3(o.x, o.y + 1.08 * sz, o.z), T = (y: number, z: number): THREE.Vector3 => top.clone().add(v3(0, y * sz, z * sz));
      ferrule(mb, top, -0.075 * sz, -0.02 * sz, 0.0155 * ws, scaleRGB(metal, 0.75), sk);
      mb.surface = SURF.metal;
      // Schwanenhals und trapezförmiges Blatt mit geschliffener Kante
      mb.sweep([T(-0.05, 0.008), T(0.0, 0.016), T(0.022, 0.042), T(0.012, 0.068), T(-0.016, 0.078)], [[0.0075 * ws, 0.0075 * ws], [0.0068 * ws, 0.0068 * ws], [0.0062 * ws, 0.0062 * ws], [0.008 * ws, 0.006 * ws], [0.02 * ws, 0.005 * ws]], segOf(mb, 6), { group: G_METAL, color: scaleRGB(metal, 0.85), skin: sk, up: v3(1, 0, 0) });
      const blade: [number, number, number, number][] = [[-0.012, 0.079, 0.024, 0.0045], [-0.028, 0.08, 0.05, 0.004], [-0.115, 0.066, 0.062, 0.003], [-0.138, 0.06, 0.064, 0.0004]];
      for (const h of [1, -1]) mb.grid(blade.length, 5, false, (i, j, out) => { const [y, z, w, t] = blade[i], u = j / 2 - 1; out.set(top.x + u * w * ws, top.y + y * sz - (1 - u * u) * 0.004 * sz, top.z + (z - u * u * 0.008) * sz + h * t * ws); }, { group: G_METAL, skin: sk, facing: v3(0, 0, h), color: (i, _j, _x, _y, _z, out) => { const k = i === 3 ? mix(metal, [1, 1, 1], 0.45) : scaleRGB(metal, i === 2 ? 0.95 : 0.78); out[0] = k[0]; out[1] = k[1]; out[2] = k[2]; } });
      return info;
    }
    case 'mace': {
      boundGrip(mb, o, -0.08 * ws, 0.1 * ws, 0.0155 * ws, leather(it.c2), sk, scaleRGB(metal, 0.9));
      pommelAt(mb, at(-0.098), 0.0205 * ws, 'ball', scaleRGB(metal, 0.85), sk);
      ferrule(mb, o, 0.098 * ws, 0.114 * ws, 0.0165 * ws, metal, sk);
      mb.surface = SURF.metal;
      const hy = 0.47, prof: [number, number][] = fine
        ? [[0.0115, 0.11], [0.0105, 0.24], [0.0145, 0.25], [0.0145, 0.262], [0.0105, 0.272], [0.011, 0.385], [0.018, 0.395], [0.018, 0.407], [0.0225, 0.42], [0.0235, 0.47], [0.0225, 0.52], [0.017, 0.532], [0.0185, 0.542], [0.011, 0.555], [0.0135, 0.566], [0.007, 0.584], [0, 0.592]]
        : [[0.0115, 0.11], [0.0105, 0.38], [0.018, 0.4], [0.0235, 0.43], [0.0235, 0.515], [0.0165, 0.538], [0.0125, 0.565], [0, 0.592]];
      lathe(mb, o, prof.map(([r, y]) => [r * ws, y * ws] as [number, number]), segOf(mb, 8), scaleRGB(metal, 0.78), sk);
      const outline: [number, number][] = (fine ? [[-0.062, 0.02], [-0.052, 0.036], [-0.03, 0.05], [-0.01, 0.0605], [0.004, 0.0625], [0.018, 0.0595], [0.04, 0.046], [0.054, 0.032], [0.062, 0.018]] : [[-0.06, 0.02], [-0.03, 0.05], [0.004, 0.0625], [0.038, 0.048], [0.06, 0.019]]).map(([y, r]) => [y * ws, r * ws]);
      const n = fine ? 7 : D ? 6 : 4;
      for (let q = 0; q < n; q++) flange(mb, at(hy), (q / n) * PI * 2, outline, 0.018 * ws, 0.0068 * ws, metal, sk);
      info.muzzle = v3(0, 0.5 * ws, 0);
      return info;
    }
    case 'rapier': {
      const hilt = it.c3;
      boundGrip(mb, o, -0.09 * ws, 0.03 * ws, 0.0122 * ws, it.c2, sk, mix(hilt, [1, 1, 1], 0.15));
      pommelAt(mb, at(-0.108), 0.0185 * ws, 'pear', hilt, sk);
      crossGuard(mb, at(0.036), 0.2 * ws, 0.0095 * ws, 0.012 * ws, hilt, sk, 0.012 * ws, 0.9);
      mb.surface = SURF.metal;
      // Muschel aus getriebenem Blech, Fingerbügel, Seitenringe
      const dish: [number, number][] = [[0.009, 0.036], [0.026, 0.0375], [0.041, 0.046], [0.0475, 0.057], [0.049, 0.0585], [0.0465, 0.06], [0.039, 0.0495], [0.025, 0.0415], [0.009, 0.0405]];
      lathe(mb, o, (fine ? dish : dish.filter((_, i) => i % 2 === 0)).map(([r, y]) => [r * ws, y * ws] as [number, number]), segOf(mb, 12), fine ? (i, j, _x, _y, _z, out) => { const k = i === 4 ? 1.15 : i < 4 && j % 3 === 0 ? 0.6 : 0.92; out[0] = Math.min(1, hilt[0] * k); out[1] = Math.min(1, hilt[1] * k); out[2] = Math.min(1, hilt[2] * k); } : hilt, sk);
      const bow = (dx: number, dz: number, y1: number, r: number): void => {
        const P: THREE.Vector3[] = [], n = fine ? 16 : 7;
        for (let q = 0; q <= n; q++) { const a = (q / n) * PI; P.push(at(0.04 - (1 - Math.cos(a)) * 0.5 * y1, dz * Math.sin(a) ** 0.8, -dx * Math.sin(a) ** 0.8)); }
        mb.sweep(P, P.map((_, q) => { const k = (0.75 + 0.45 * Math.sin((q / n) * PI)) * r * ws; return [k, k] as [number, number]; }), fine ? 7 : 4, { group: G_METAL, color: hilt, skin: sk });
      };
      bow(0.056, 0.028, 0.132, 0.0046);
      if (fine) { bow(0.05, 0.05, 0.075, 0.0034); mb.ellipsoid(at(-0.026, 0.028, -0.056), 0.0075 * ws, 0.009 * ws, 0.0075 * ws, 6, 9, { group: G_METAL, color: mix(hilt, [1, 1, 1], 0.15), skin: sk }); }
      forgedBlade(mb, { path: straightPath(o, 0.04 * ws, 0.89 * ws), w: taper(0.0112 * ws, 0.5, 0.1), th: 0.0052 * ws, col: metal, fuller: [0.26, 0.32], ricasso: 0.05 }, sk);
      info.muzzle = v3(0, 0.93 * ws, 0);
      return info;
    }
    case 'scimitar': {
      boundGrip(mb, o, -0.08 * ws, 0.04 * ws, 0.0135 * ws, it.c2, sk, undefined, 0.2);
      // Vogelkopfknauf, nach vorn gebogen
      mb.surface = SURF.metal;
      mb.sweep([at(-0.074), at(-0.094, 0.004), at(-0.108, 0.014), at(-0.113, 0.028)], [[0.0125 * ws, 0.013 * ws], [0.0155 * ws, 0.0175 * ws], [0.013 * ws, 0.014 * ws], [0.005 * ws, 0.005 * ws]], segOf(mb, 7), { group: G_METAL, color: it.c3, skin: sk, up: v3(1, 0, 0), capEnd: true });
      crossGuard(mb, at(0.049), 0.132 * ws, 0.0135 * ws, 0.02 * ws, it.c3, sk, -0.004 * ws, 0.95);
      if (D > 0) for (const sx of [1, -1]) mb.sweep([at(0.05, 0, sx * 0.0085), at(0.085, 0, sx * 0.007)], [[0.0022 * ws, 0.0085 * ws], [0.001 * ws, 0.002 * ws]], 5, { group: G_METAL, color: it.c3, skin: sk, up: v3(1, 0, 0), capEnd: true });
      const len = 0.66 * ws, B0 = (t: number): number => t ** 1.7 * 0.13 * ws;
      const path: BladeSpec['path'] = (t, p, d) => {
        const b = B0(t), db = 1.7 * Math.max(t, 1e-4) ** 0.7 * 0.13 * ws;
        p.set(o.x, o.y + 0.057 * ws + len * t - b * 0.25, o.z - b);
        d.set(0, db, len - db * 0.25).normalize();
      };
      forgedBlade(mb, { path, w: (t) => (0.0175 + 0.0145 * Math.sin(Math.min(1, t / 0.82) * PI * 0.55)) * ws * (t < 0.84 ? 1 : Math.max(0, 1 - ((t - 0.84) / 0.16) ** 1.7)), th: 0.0046 * ws, col: metal, single: true, rows: [5, 11, 22] }, sk);
      info.muzzle = v3(0, 0.65 * ws, -0.1 * ws);
      return info;
    }
    case 'spear': {
      // Wie der Stab: unteres Ende am Boden, Spitze über dem Kopf
      const below = bs.shoulderY - bs.uArm - bs.fArm - bs.handLen * GRIP_Y + 0.02, top = bs.H * 0.62, r = 0.0132 * ws;
      haft(mb, o, fine ? [[-below, r * 0.9, r * 0.9], [-below * 0.5, r * 1.05, r * 1.05], [0, r * 1.06, r * 1.06], [top * 0.5, r, r], [top, r * 0.9, r * 0.9]] : [[-below, r, r], [0, r * 1.05, r * 1.05], [top, r * 0.92, r * 0.92]], it.c2, sk);
      const foot = v3(o.x, o.y - below, o.z);
      ferrule(mb, foot, -0.004 * ws, 0.06 * ws, r * 1.08, scaleRGB(metal, 0.6), sk);
      boundGrip(mb, o, -0.12 * ws, 0.12 * ws, 0.0162 * ws, leather(it.c2), sk, undefined, 0);
      const T = v3(o.x, o.y + top, o.z);
      // Tülle mit Ringen, Flügel, Blatt mit Mittelgrat
      mb.surface = SURF.metal;
      lathe(mb, T, ([[r / ws + 0.0005, -0.06], [0.0168, -0.058], [0.0168, -0.046], [0.0145, -0.042], [0.0125, 0.03], [0.0095, 0.075], [0.006, 0.12]] as [number, number][]).map(([a, y]) => [a * ws, y * ws]), segOf(mb, 7), scaleRGB(metal, 0.74), sk);
      if (D > 0) for (const e of [1, -1]) mb.sweep([v3(T.x, T.y + 0.02 * ws, T.z + e * 0.008 * ws), v3(T.x, T.y + 0.03 * ws, T.z + e * 0.03 * ws), v3(T.x, T.y + 0.046 * ws, T.z + e * 0.043 * ws)], [[0.0045 * ws, 0.009 * ws], [0.0035 * ws, 0.0065 * ws], [0.0012 * ws, 0.0015 * ws]], fine ? 7 : 4, { group: G_METAL, color: scaleRGB(metal, 0.85), skin: sk, up: v3(1, 0, 0), capEnd: true });
      forgedBlade(mb, { path: straightPath(T, 0.055 * ws, 0.255 * ws), w: (t) => 0.034 * ws * Math.sin(PI * Math.min(1, t * 0.94 + 0.06) ** 0.6), th: 0.0075 * ws, col: metal, rows: [4, 8, 16] }, sk);
      if (fine) for (const y of [-0.075, -0.09]) ferrule(mb, T, (y - 0.012) * ws, y * ws, r * 1.04, rgb('#8a3024'), sk);
      info.muzzle = v3(0, top + 0.3 * ws, 0);
      return info;
    }
    case 'warhammer': {
      haft(mb, o, [[-0.112, 0.013, 0.013], [-0.1, 0.0175, 0.0175], [-0.085, 0.015, 0.016], [0.13, 0.0145, 0.0155], [0.4, 0.0135, 0.0155], [0.6, 0.0135, 0.0155]].map((q) => q.map((e) => e * ws) as [number, number, number]), it.c2, sk);
      boundGrip(mb, o, -0.09 * ws, 0.12 * ws, 0.0178 * ws, leather(it.c2), sk, undefined, 0, 1.08);
      ferrule(mb, o, -0.118 * ws, -0.092 * ws, 0.0165 * ws, scaleRGB(metal, 0.8), sk);
      const hc = at(0.56);
      // Schienen am Schaft, Kopf mit Krone, Schnabel, Stoßdorn
      for (const sx of [1, -1]) {
        mb.sweep([at(0.31, 0, sx * 0.0145), at(0.34, 0, sx * 0.0152), at(0.54, 0, sx * 0.0156)], [[0.0012 * ws, 0.002 * ws], [0.0022 * ws, 0.0072 * ws], [0.0024 * ws, 0.0085 * ws]], 4, { group: G_METAL, color: scaleRGB(metal, 0.82), skin: sk, up: v3(1, 0, 0), capStart: true });
        if (fine) for (const y of [0.36, 0.43, 0.5]) mb.ellipsoid(at(y, 0, sx * 0.0178), 0.0022 * ws, 0.0036 * ws, 0.0036 * ws, 4, 7, { group: G_METAL, color: mix(metal, [1, 1, 1], 0.2), skin: sk });
      }
      const Z = (r: number[][]): [number, number, number, number?][] => r.map((q) => q.map((e) => e * ws) as [number, number, number, number?]);
      forgedBar(mb, hc, Z(fine ? [[-0.022, 0.0215, 0.026], [-0.018, 0.0235, 0.029], [0.022, 0.0235, 0.029], [0.034, 0.0175, 0.0195], [0.058, 0.0175, 0.0195], [0.07, 0.027, 0.029], [0.094, 0.03, 0.032], [0.1, 0.0275, 0.0295]] : [[-0.022, 0.0235, 0.029], [0.022, 0.0235, 0.029], [0.036, 0.0175, 0.0195], [0.056, 0.0175, 0.0195], [0.07, 0.028, 0.03], [0.1, 0.0295, 0.0315]]), metal, sk, mix(metal, [1, 1, 1], 0.35));
      if (D > 0) for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) lathe(mb, hc.clone().add(v3(x * 0.0135 * ws, y * 0.0145 * ws, 0.099 * ws)), [[0.0085 * ws, 0], [0, 0.017 * ws]], 4, mix(metal, [1, 1, 1], 0.2), sk, G_METAL, v3(0, 0, 1));
      forgedBar(mb, hc, Z([[-0.02, 0.0185, 0.022], [-0.05, 0.0125, 0.0175, -0.002], [-0.09, 0.0085, 0.0125, -0.011], [-0.125, 0.0045, 0.0065, -0.027], [-0.147, 0.0006, 0.0008, -0.043]]), metal, sk, undefined, 3);
      lathe(mb, hc, ([[0.0155, 0.028], [0.0165, 0.036], [0.0105, 0.046], [0.0105, 0.05], [0, 0.125]] as [number, number][]).map(([r, y]) => [r * ws, y * ws]), fine ? 8 : 4, metal, sk);
      info.muzzle = v3(0, 0.56 * ws, 0.1 * ws);
      return info;
    }
    case 'battleaxe': {
      haft(mb, o, [[-0.13, 0.013, 0.016], [-0.12, 0.0165, 0.023], [-0.1, 0.0155, 0.0185], [0.1, 0.015, 0.0168], [0.4, 0.0138, 0.0165], [0.63, 0.0135, 0.0165], [0.64, 0.011, 0.014]].map((q) => q.map((e) => e * ws) as [number, number, number]), it.c2, sk);
      boundGrip(mb, o, -0.095 * ws, 0.1 * ws, 0.0182 * ws, leather(it.c2), sk, undefined, 0, 1.14);
      const hc = at(0.54);
      axeEye(mb, hc, 0.105 * ws, 0.0225 * ws, 0.029 * ws, metal, sk);
      // Halbmond: oben und unten weit ausgezogen, Hals eingeschnürt
      const horn = (u: number): number => (0.044 - 0.012 * Math.sin(u * PI) + 0.125 * u ** 2.3) * ws;
      axeBlade(mb, hc.clone().add(v3(0, 0, 0.018 * ws)), { reach: 0.142 * ws, top: horn, bot: (u) => -horn(u) - 0.02 * u * u * ws, belly: 0.034 * ws, th: 0.0155 * ws, col: metal }, 1, sk);
      forgedBar(mb, hc, [[-0.022, 0.0175, 0.03], [-0.04, 0.012, 0.02, 0.001], [-0.075, 0.007, 0.0105, -0.003], [-0.104, 0.0006, 0.0008, -0.012]].map((q) => q.map((e) => e * ws) as [number, number, number, number?]), metal, sk, undefined, 3);
      if (D > 0) for (const sx of [1, -1]) mb.sweep([at(0.4, 0, sx * 0.0145), at(0.42, 0, sx * 0.0154), at(0.5, 0, sx * 0.0158)], [[0.0012 * ws, 0.002 * ws], [0.002 * ws, 0.0068 * ws], [0.0022 * ws, 0.008 * ws]], 4, { group: G_METAL, color: scaleRGB(metal, 0.8), skin: sk, up: v3(1, 0, 0), capStart: true });
      if (fine) {
        // eingelegte Bronzescheibe auf den Wangen, Keil im Stiel
        for (const sx of [1, -1]) lathe(mb, at(0.54, 0.066), ([[0.0115, 0], [0.0115, 0.0135], [0.009, 0.0148], [0.0075, 0.0132], [0.0035, 0.0132], [0, 0.015]] as [number, number][]).map(([r, y]) => [r * ws, y * ws]), 14, rgb('#a8803c'), sk, G_METAL, v3(sx, 0, 0));
        // Runen am Blatt (Beschreibung des Gegenstands)
        for (const sx of [1, -1]) for (let q = 0; q < 5; q++) {
          const y = 0.54 + (q - 2) * 0.034, z = 0.108 + (2 - Math.abs(q - 2)) * 0.003, h = 0.0105;
          const cut = (ya: number, za: number, yb: number, zb: number): void => mb.sweep([at(ya, za, sx * 0.0094), at(yb, zb, sx * 0.0094)], [[0.0009 * ws, 0.0013 * ws]], 3, { group: G_METAL, color: scaleRGB(metal, 0.3), skin: sk });
          cut(y - h, z, y + h, z);
          cut(y + (q % 2 ? h : 0), z, y + (q % 3 ? -0.1 : 0.5) * h, z + (q % 2 ? 0.0085 : -0.0085));
          if (q !== 2) cut(y - h * 0.2, z, y - h * 0.9, z + (q % 2 ? -0.0085 : 0.0085));
        }
        mb.box(at(0.642), 0.007 * ws, 0.005 * ws, 0.02 * ws, { group: G_METAL, color: scaleRGB(metal, 0.7), skin: sk });
      }
      info.muzzle = v3(0, 0.54 * ws, 0.17 * ws);
      return info;
    }
    case 'greatsword': {
      const hilt = it.c3;
      boundGrip(mb, o, -0.27 * ws, -0.075 * ws, 0.0152 * ws, it.c2, sk, mix(hilt, [1, 1, 1], 0.2));
      boundGrip(mb, o, -0.063 * ws, 0.04 * ws, 0.0158 * ws, it.c2, sk, mix(hilt, [1, 1, 1], 0.2));
      ferrule(mb, o, -0.079 * ws, -0.059 * ws, 0.016 * ws, hilt, sk);
      pommelAt(mb, at(-0.298), 0.0275 * ws, 'pear', hilt, sk);
      crossGuard(mb, at(0.05), 0.35 * ws, 0.0205 * ws, 0.028 * ws, hilt, sk, 0.026 * ws, 1.2);
      mb.surface = SURF.metal;
      if (D > 0) for (const sx of [1, -1]) {
        const P: THREE.Vector3[] = [], n = fine ? 14 : 7;
        for (let q = 0; q <= n; q++) { const a = (q / n) * PI; P.push(at(0.052 + 0.006 * Math.sin(a), Math.cos(a) * 0.046, sx * (0.006 + Math.sin(a) * 0.036))); }
        mb.sweep(P, [[0.0042 * ws, 0.0042 * ws]], fine ? 7 : 4, { group: G_METAL, color: hilt, skin: sk });
      }
      // Fehlschärfe mit Parierhaken, dann die lange Klinge mit Hohlkehle
      forgedBlade(mb, { path: straightPath(o, 0.056 * ws, 0.1 * ws), w: () => 0.0235 * ws, th: 0.0068 * ws, col: scaleRGB(metal, 0.86), ricasso: 1.1, fuller: [0.3, 1.2], rows: [1, 2, 3] }, sk);
      for (const e of [1, -1]) mb.sweep([at(0.132, e * 0.02), at(0.142, e * 0.044), at(0.16, e * 0.06)], [[0.0062 * ws, 0.012 * ws], [0.0045 * ws, 0.0075 * ws], [0.0008 * ws, 0.001 * ws]], fine ? 7 : 4, { group: G_METAL, color: scaleRGB(metal, 0.9), skin: sk, up: v3(1, 0, 0), capEnd: true });
      forgedBlade(mb, { path: straightPath(o, 0.15 * ws, 1.0 * ws), w: taper(0.0315 * ws, 0.3, 0.12), th: 0.0068 * ws, col: metal, fuller: [0.22, 0.42], rows: [3, 8, 18] }, sk);
      info.muzzle = v3(0, 1.15 * ws, 0);
      return info;
    }
    case 'bow_short':
    case 'bow_long': {
      const long = it.kind === 'bow_long';
      const half = (long ? 0.8 : 0.52) * Math.min(1.05, Math.pow(bs.s, 0.75));
      const brace = (long ? 0.13 : 0.11) * ws;
      const limb = it.c1, tips: THREE.Vector3[] = [], back = mix(limb, [0.86, 0.68, 0.42], 0.35);
      for (const dir of [1, -1]) {
        const pts: THREE.Vector3[] = [], radii: [number, number][] = [], N = fine ? 18 : 7;
        for (let q = 0; q <= N; q++) {
          const t = q / N, y = dir * (0.05 * ws + t * (half - 0.05 * ws));
          // Biegung zur Sehne hin (−Z); der Kurzbogen biegt die Enden zurück
          let z = -brace * Math.pow(t, 1.55);
          if (!long) z += Math.pow(Math.max(0, t - 0.74) / 0.26, 2) * 0.045 * ws;
          pts.push(v3(o.x, o.y + y, o.z + z + 0.012 * ws));
          radii.push([((long ? 0.0155 : 0.0195) * (1 - 0.62 * t ** 1.3) + 0.0025) * ws, ((long ? 0.0155 : 0.0105) * (1 - 0.55 * t) + 0.0028) * ws]);
        }
        mb.surface = SURF.wood;
        // Rücken aus hellem Splint, Bauch aus dunklem Kernholz
        const g = wood(mb, [1, 1, 1], 1.3), tmp: RGB = [1, 1, 1];
        mb.sweep(pts, radii, segOf(mb, 7), {
          skin: sk, up: v3(1, 0, 0), capEnd: true, n: long ? 2.2 : 3,
          color: (i, j, x, y, z, out) => { const t = Math.min(1, Math.max(0, (Math.abs(y - o.y) - 0.05 * ws) / (half - 0.05 * ws))), zc = pts[Math.round(t * N)].z, f = z > zc ? back : limb; if (typeof g === 'function') g(i, j, x, y, z, tmp); for (let q = 0; q < 3; q++) out[q] = f[q] * tmp[q]; },
        });
        mb.surface = SURF.horn;
        const tip = pts[N];
        tips.push(tip);
        const T = tip.clone().sub(pts[N - 1]).normalize();
        mb.sweep([tip.clone().addScaledVector(T, -0.02 * ws), tip, tip.clone().addScaledVector(T, 0.014 * ws), tip.clone().addScaledVector(T, 0.03 * ws).add(v3(0, 0, 0.006 * ws))], [[0.0075 * ws, 0.0075 * ws], [0.0088 * ws, 0.0088 * ws], [0.0055 * ws, 0.0055 * ws], [0.0015 * ws, 0.0015 * ws]], fine ? 8 : 5, { color: rgb('#d8c9a2'), skin: sk, capStart: true, capEnd: true });
        // Wicklungen
        if (D > 0) for (const t of long ? [0.05] : [0.05, 0.42, 0.78]) {
          const q = Math.min(N - 1, Math.round(t * N)), a = pts[q], b = pts[q].clone().lerp(pts[q + 1], fine ? 0.6 : 0.35), [ra, rb] = radii[q];
          mb.sweep([a, b], [[ra * 1.1 + 0.001 * ws, rb * 1.12 + 0.001 * ws]], segOf(mb, 7), { color: it.c2, skin: sk, up: v3(1, 0, 0), capStart: fine, capEnd: fine });
        }
      }
      boundGrip(mb, v3(o.x, o.y, o.z + 0.012 * ws), -0.066 * ws, 0.066 * ws, 0.0195 * ws, it.c2, sk, undefined, 0.18);
      mb.surface = SURF.cloth;
      // Sehne: Mitte hängt am Knochen LINE (wird beim Spannen nach hinten gezogen)
      const top = tips[0], bot = tips[1], mid = v3(o.x, o.y, o.z - brace + 0.012 * ws + 0.002 * ws), N = fine ? 8 : 4, pts: THREE.Vector3[] = [], skins: SkinW[] = [];
      for (let q = 0; q <= N; q++) {
        const t = q / N, p = t <= 0.5 ? top.clone().lerp(mid, t * 2) : mid.clone().lerp(bot, (t - 0.5) * 2);
        pts.push(p);
        skins.push(skin2(sk.b0, B.LINE, 1 - Math.abs(t * 2 - 1)));
      }
      mb.sweep(pts, pts.map((_, q) => { const r = (q === N / 2 ? 0.0034 : 0.0021) * ws; return [r, r] as [number, number]; }), fine ? 5 : 3, { color: STRING, skins });
      info.bowString = brace - 0.002 * ws;
      info.muzzle = v3(0, 0.03 * ws, 0.03 * ws);
      return info;
    }
    case 'crossbow': {
      const stock = it.c1, iron = it.c3, steel = it.c2;
      // Säule entlang +Y mit geschwungenem Kolben
      mb.surface = SURF.wood;
      const body: [number, number, number, number][] = [[-0.25, -0.05, 0.0165, 0.036], [-0.235, -0.046, 0.0205, 0.043], [-0.17, -0.03, 0.0195, 0.034], [-0.1, -0.012, 0.0175, 0.0235], [-0.03, -0.004, 0.0185, 0.0225], [0.06, 0, 0.0205, 0.0245], [0.2, 0.001, 0.0195, 0.0215], [0.36, 0.003, 0.0185, 0.0195], [0.42, 0.004, 0.0165, 0.0165], [0.428, 0.004, 0.0135, 0.0135]];
      const use = fine ? body : body.filter((_, i) => i !== 0 && i !== 4 && i !== 6 && i !== 9);
      mb.sweep(use.map(([y, z]) => at(y, z)), use.map(([, , a, b]) => [a * ws, b * ws] as [number, number]), segOf(mb, 8), { color: wood(mb, stock, 1.3), skin: sk, up: v3(1, 0, 0), capStart: true, capEnd: true, n: 3.2 });
      mb.surface = SURF.metal;
      // Pfeilrinne, Nuss, Abzug
      mb.sweep([at(0.1, 0.0245), at(0.415, 0.0205)], [[0.0045 * ws, 0.0014 * ws]], 4, { group: G_METAL, color: scaleRGB(steel, 0.55), skin: sk, up: v3(1, 0, 0), capStart: true, capEnd: true });
      lathe(mb, at(0.084, 0.018, -0.0105), ([[0, 0], [0.0165, 0], [0.0165, 0.021], [0, 0.021]] as [number, number][]).map(([r, y]) => [r * ws, y * ws]), fine ? 14 : 7, rgb('#cfc3a4'), sk, G_METAL, v3(1, 0, 0));
      mb.sweep([at(0.06, -0.02), at(0.02, -0.043), at(-0.05, -0.05), at(-0.115, -0.044), at(-0.13, -0.036)], [[0.0042 * ws, 0.0034 * ws]], fine ? 7 : 4, { group: G_METAL, color: iron, skin: sk, capEnd: true });
      // Stahlbogen, in Schnur gebunden
      const py = 0.385, span = 0.275, tipsC: THREE.Vector3[] = [];
      for (const sx of [1, -1]) {
        const P: THREE.Vector3[] = [], R: [number, number][] = [], n = fine ? 12 : 6;
        for (let q = 0; q <= n; q++) { const t = q / n; P.push(at(py - t ** 1.9 * 0.066 + Math.max(0, t - 0.86) * 0.12, 0.013, sx * span * t)); R.push([(0.0052 - 0.002 * t) * ws, (0.0145 - 0.0075 * t) * ws]); }
        mb.sweep(P, R, fine ? 8 : 5, { group: G_METAL, color: steel, skin: sk, up: v3(0, 1, 0), capEnd: true, n: 3 });
        tipsC.push(P[Math.round(n * 0.92)]);
        mb.surface = SURF.cloth;
        for (const e of fine ? [0.008, 0.0145, 0.021] : [0.014]) mb.sweep([at(py - 0.026, 0.024, sx * e), at(py, 0.031, sx * e * 1.25), at(py + 0.026, 0.024, sx * e), at(py + 0.026, -0.012, sx * e), at(py, -0.02, sx * e), at(py - 0.026, -0.012, sx * e), at(py - 0.026, 0.024, sx * e)], [[0.0034 * ws, 0.0034 * ws]], 4, { color: STRING, skin: sk });
        mb.surface = SURF.metal;
      }
      const nut = at(0.093, 0.03);
      mb.surface = SURF.cloth;
      for (const tp of tipsC) mb.sweep([tp, nut], [[0.0026 * ws, 0.0026 * ws]], fine ? 5 : 3, { color: STRING, skin: sk });
      // eingelegter Bolzen mit Befiederung
      rod(mb, at(0.1, 0.0305), at(0.43, 0.0305), 0.0046 * ws, 0.0046 * ws, rgb('#a07a48'), sk, G_MATTE, 6);
      mb.surface = SURF.metal;
      lathe(mb, at(0.428, 0.0305), ([[0.0052, 0], [0.0085, 0.012], [0, 0.052]] as [number, number][]).map(([r, y]) => [r * ws, y * ws]), 4, steel, sk);
      mb.surface = SURF.cloth;
      if (D > 0) for (const a of [0.5, 2.6, 4.7]) mb.sweep([at(0.108, 0.0305 + Math.sin(a) * 0.006, Math.cos(a) * 0.006), at(0.13, 0.0305 + Math.sin(a) * 0.012, Math.cos(a) * 0.012), at(0.17, 0.0305 + Math.sin(a) * 0.005, Math.cos(a) * 0.005)], [[0.0006 * ws, 0.0025 * ws], [0.0006 * ws, 0.0075 * ws], [0.0005 * ws, 0.0008 * ws]], 3, { color: a < 1 ? rgb('#a8392c') : rgb('#e2dbc8'), skin: sk, up: v3(-Math.sin(a), 0, Math.cos(a)) });
      // Steigbügel
      mb.surface = SURF.metal;
      const st: THREE.Vector3[] = [], n = fine ? 16 : 7;
      for (let q = 0; q <= n; q++) { const a = (q / n) * PI; st.push(at(0.41 + Math.sin(a) ** 0.6 * 0.075, 0.002, Math.cos(a) * 0.036)); }
      mb.sweep(st, [[0.0042 * ws, 0.0042 * ws]], fine ? 7 : 4, { group: G_METAL, color: iron, skin: sk });
      info.muzzle = v3(0, 0.48 * ws, 0.034 * ws);
      return info;
    }
  }
  return null;
}

/** Laute am Rücken (diagonal, Hals über der linken Schulter) – starr am Brustknochen */
export function buildLute(mb: MeshBuilder, it: VisualPart, bs: BodySpec): void {
  const prev = mb.surface;
  mb.surface = SURF.wood;
  buildLuteInner(mb, it, bs);
  mb.surface = prev;
}

function buildLuteInner(mb: MeshBuilder, it: VisualPart, bs: BodySpec): void {
  const s = bs.s;
  // Instrumentengröße wächst langsamer als die Figur (Halblinge tragen keine Puppenlaute)
  const k = Math.pow(s, 0.75);
  const sk = skin1(B.CHEST);
  const back = -(bs.dChestB + 0.05 * s);
  const c = v3(-0.05 * s, bs.waistY + 0.02 * s, back - 0.05 * k);
  // Ausrichtung: Längsachse schräg (unten rechts → oben links), Decke zeigt nach hinten (−Z)
  const axis = v3(0.55, 1, 0).normalize();
  const side = v3(1, -0.55, 0).normalize();
  const out = v3(0, 0, -1);
  const P = (a: number, b: number, d: number) => c.clone().addScaledVector(axis, a).addScaledVector(side, b).addScaledVector(out, d);
  const L = 0.42 * k;
  const W = 0.3 * k;
  // Korpus (gewölbte Muschel, birnenförmig): Rückseite zum Körper, Decke flach
  const prof = (t: number) => W * Math.sin(Math.min(1, t) * PI) * (t < 0.5 ? 1 : 1 - (t - 0.5) * 0.7);
  mb.grid(
    8,
    10,
    true,
    (i, j, o) => {
      const t = i / 7;
      const a = (j / 10) * PI * 2;
      const r = prof(t) * 0.5 + 0.002 * s;
      const depth = Math.sin(a) > 0 ? Math.sin(a) * r * 0.25 : Math.sin(a) * r * 0.9;
      o.copy(P((t - 0.45) * L, Math.cos(a) * r, -depth));
    },
    { color: it.c1, skin: sk, jitter: 0.05 },
  );
  // Rosette (Schallloch)
  const ros = P(0.04 * L, 0, prof(0.5) * 0.12 + 0.003 * k);
  const q = new THREE.Quaternion().setFromUnitVectors(v3(0, 0, 1), out);
  mb.ellipsoid(ros, 0.04 * k, 0.04 * k, 0.002 * k, 2, 10, { color: rgb('#1a120c'), skin: sk }, q);
  // Steg
  mb.box(P(-0.28 * L, 0, prof(0.2) * 0.12 + 0.006 * k), 0.012 * k, 0.012 * k, 0.07 * k, { color: scaleRGB(it.c2, 0.8), skin: sk, q: new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), axis) });
  // Hals + abgewinkelter Wirbelkasten
  const n0 = P(0.5 * L, 0, 0.012 * k), n1 = P(0.5 * L + 0.3 * k, 0, 0.014 * k);
  mb.sweep([n0, n1], [[0.026 * k, 0.012 * k], [0.02 * k, 0.011 * k]], 5, { color: it.c2, skin: sk, up: side, capEnd: true });
  const pb = n1.clone().addScaledVector(axis, 0.09 * k).addScaledVector(out, -0.07 * k);
  mb.sweep([n1, pb], [[0.02 * k, 0.01 * k], [0.016 * k, 0.008 * k]], 5, { color: it.c2, skin: sk, up: side, capEnd: true });
  // Saiten
  for (const d of [-0.012, -0.004, 0.004, 0.012]) mb.sweep([P(-0.28 * L, d * k, prof(0.2) * 0.12 + 0.01 * k), n1.clone().addScaledVector(side, d * k * 0.8).addScaledVector(out, 0.016 * k)], [[0.0013 * k, 0.0013 * k]], 3, { color: STRING, skin: sk });
  // Tragriemen quer über die Brust
  const sTop = v3(bs.shoulderX * 0.55, bs.shoulderY + 0.025 * s, -0.01 * s);
  const sFront = v3(-0.02 * s, bs.chestY - 0.03 * s, bs.dChestF + bs.bust + 0.012 * s);
  const sHip = v3(-bs.waistW - 0.01 * s, bs.waistY - 0.02 * s, 0.0);
  const sBack = v3(-0.02 * s, bs.chestY - 0.06 * s, -bs.dChestB - 0.014 * s);
  mb.sweep([sTop, sFront.clone().lerp(sTop, 0.4).add(v3(0, 0, 0.012 * s)), sFront, sHip], [[0.003 * s, 0.012 * s]], 4, { color: it.c3, skin: sk, up: v3(0, 0, 1) });
  mb.sweep([sTop, sBack, sHip], [[0.003 * s, 0.012 * s]], 4, { color: it.c3, skin: sk, up: v3(0, 0, -1) });
}

// ───────────────────────────── temporäre Requisiten (Kampf) ─────────────────────────────

/** Pfeil in der Zughand: Nocke am Ursprung, Spitze entlang +Y */
export function buildArrowProp(mb: MeshBuilder, ws: number, sk: SkinW): void {
  const len = 0.68 * ws;
  rod(mb, v3(0, 0, 0), v3(0, len, 0), 0.004 * ws, 0.004 * ws, rgb('#a07a4a'), sk, G_MATTE, 5);
  mb.sweep([v3(0, len, 0), v3(0, len + 0.05 * ws, 0)], [[0.009 * ws, 0.003 * ws], [0.0005 * ws, 0.0005 * ws]], 4, { group: G_METAL, color: rgb('#8a8e94'), skin: sk, up: v3(1, 0, 0) });
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * PI * 2;
    const d = v3(Math.cos(a), 0, Math.sin(a));
    mb.sweep([v3(0, 0.02 * ws, 0).addScaledVector(d, 0.004 * ws), v3(0, 0.1 * ws, 0).addScaledVector(d, 0.004 * ws)], [[0.0012 * ws, 0.012 * ws], [0.0012 * ws, 0.004 * ws]], 3, {
      color: k === 0 ? rgb('#b8382a') : rgb('#e8e2d0'),
      skin: sk,
      up: d,
    });
  }
}

/** Heiltrank (rote Flasche) bzw. Phiole (Weihwasser) */
export function buildFlaskProp(mb: MeshBuilder, ws: number, sk: SkinW, kind: 'potion' | 'vial'): void {
  if (kind === 'potion') {
    const c = v3(0, 0.02 * ws, 0.035 * ws);
    mb.ellipsoid(c, 0.032 * ws, 0.036 * ws, 0.032 * ws, 5, 9, { group: G_METAL, color: [0.42, 0.04, 0.05], skin: sk });
    mb.ellipsoid(c.clone().add(v3(-0.011 * ws, 0.016 * ws, 0.02 * ws)), 0.007 * ws, 0.01 * ws, 0.004 * ws, 2, 5, { group: G_GLOW, color: [0.95, 0.75, 0.72], skin: sk });
    rod(mb, c.clone().add(v3(0, 0.035 * ws, 0)), c.clone().add(v3(0, 0.075 * ws, 0)), 0.013 * ws, 0.011 * ws, rgb('#c8d8d4'), sk, G_METAL, 6);
    rod(mb, c.clone().add(v3(0, 0.072 * ws, 0)), c.clone().add(v3(0, 0.092 * ws, 0)), 0.012 * ws, 0.013 * ws, rgb('#8a6440'), sk, G_MATTE, 6);
  } else {
    const c = v3(0, 0.03 * ws, 0.03 * ws);
    rod(mb, c.clone().add(v3(0, -0.04 * ws, 0)), c.clone().add(v3(0, 0.04 * ws, 0)), 0.018 * ws, 0.016 * ws, [0.55, 0.75, 0.95], sk, G_GLOW, 7);
    rod(mb, c.clone().add(v3(0, 0.04 * ws, 0)), c.clone().add(v3(0, 0.065 * ws, 0)), 0.008 * ws, 0.009 * ws, rgb('#c8d0d8'), sk, G_METAL, 6);
    rod(mb, c.clone().add(v3(0, 0.062 * ws, 0)), c.clone().add(v3(0, 0.08 * ws, 0)), 0.009 * ws, 0.01 * ws, rgb('#8a6440'), sk, G_MATTE, 6);
  }
}
