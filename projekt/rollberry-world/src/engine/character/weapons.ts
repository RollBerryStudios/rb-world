import * as THREE from 'three';
import { G_GLOW, G_MATTE, G_METAL, MeshBuilder, SURF, hash3, mix, rgb, scaleRGB, skin1, skin2, v3, type ColorFn, type RGB, type SkinW } from './meshBuilder';
import { GRIP_Y, type BodySpec } from './proportions';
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

function ring(mb: MeshBuilder, c: THREE.Vector3, r: number, th: number, col: RGB, sk: SkinW, group = G_METAL, seg = 8): void {
  const pts: THREE.Vector3[] = [];
  const n = mb.detail === 2 ? 20 : 12;
  for (let q = 0; q <= n; q++) {
    const a = (q / n) * PI * 2;
    pts.push(v3(c.x + Math.cos(a) * r, c.y, c.z + Math.sin(a) * r));
  }
  const prev = mb.surface;
  mb.surface = SURF.metal;
  mb.sweep(pts, [[th, th]], Math.max(3, Math.min(seg, mb.detail === 2 ? 6 : 5)), { group, color: col, skin: sk });
  mb.surface = prev;
}

/** Gerade, zweischneidige Klinge (wie props.ts, aber parametrierbar) */
function straightBlade(mb: MeshBuilder, o: THREE.Vector3, y0: number, len: number, w: number, th: number, col: RGB, sk: SkinW, tipFrac = 0.2): void {
  const fine = mb.detail === 2;
  const pts: THREE.Vector3[] = [];
  const radii: [number, number][] = [];
  const N = fine ? 10 : 6;
  for (let q = 0; q <= N; q++) {
    const t = q / N;
    pts.push(v3(o.x, o.y + y0 + len * t, o.z));
    const ww = t < 1 - tipFrac ? w * (1 - t * 0.15) : w * 0.85 * Math.max(0.03, (1 - t) / tipFrac);
    radii.push([th, ww]);
  }
  const prev = mb.surface;
  mb.surface = SURF.metal;
  // Fein: Linsenquerschnitt mit geschliffener, heller Schneide
  mb.sweep(pts, radii, fine ? 8 : 4, {
    group: G_METAL,
    color: fine
      ? (_i, _j, _x, _y, z, out) => {
          const e = Math.min(1, Math.abs(z - o.z) / w);
          const c2 = mix(scaleRGB(col, 0.92), mix(col, [1, 1, 1], 0.35), e * e);
          out[0] = c2[0];
          out[1] = c2[1];
          out[2] = c2[2];
        }
      : col,
    skin: sk,
    up: v3(1, 0, 0),
    n: fine ? 1.5 : 2,
    capEnd: true,
    capStart: true,
  });
  if (mb.detail > 0) {
    for (const sx of fine ? [1, -1] : [0]) {
      mb.sweep([v3(o.x + sx * th * 0.55, o.y + y0 + len * 0.02, o.z), v3(o.x + sx * th * 0.55, o.y + y0 + len * 0.72, o.z)], [[fine ? th * 0.5 : th * 1.08, w * 0.16]], 4, {
        group: G_METAL,
        color: scaleRGB(col, 0.72),
        skin: sk,
        up: v3(1, 0, 0),
        capEnd: fine,
      });
    }
  }
  mb.surface = prev;
}

function grip(mb: MeshBuilder, o: THREE.Vector3, y0: number, y1: number, r: number, col: RGB, sk: SkinW): void {
  const prev = mb.surface;
  mb.surface = SURF.leather;
  if (mb.detail === 2) {
    // Fein: Kern + schraubenförmig gewickelter Lederriemen
    mb.sweep([v3(o.x, o.y + y0, o.z), v3(o.x, o.y + y1, o.z)], [[r * 0.9, r * 0.9]], 8, { color: scaleRGB(col, 0.7), skin: sk, capStart: true, capEnd: true });
    const n = Math.max(4, Math.round((y1 - y0) / (r * 1.6)));
    const NN = n * 8;
    const pts: THREE.Vector3[] = [];
    const cols: RGB[] = [];
    for (let q = 0; q <= NN; q++) {
      const t = q / NN;
      const a = t * n * PI * 2;
      pts.push(v3(o.x + Math.cos(a) * r * 0.92, o.y + y0 + (y1 - y0) * t, o.z + Math.sin(a) * r * 0.92));
      cols.push(q % 8 < 4 ? col : scaleRGB(col, 0.86));
    }
    mb.sweep(pts, [[r * 0.55, r * 0.14]], 3, { color: col, cols, skin: sk, up: v3(0, 1, 0) });
    mb.surface = prev;
    return;
  }
  // Griff mit Wicklung (abwechselnd dunkler)
  const N = 6;
  const pts: THREE.Vector3[] = [];
  const cols: RGB[] = [];
  for (let q = 0; q <= N; q++) {
    pts.push(v3(o.x, o.y + y0 + ((y1 - y0) * q) / N, o.z));
    cols.push(q % 2 ? scaleRGB(col, 0.78) : col);
  }
  mb.sweep(pts, [[r, r]], segOf(mb, 6), { color: col, cols, skin: sk, capStart: true, capEnd: true });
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
  switch (it.kind) {
    case 'mace': {
      const shaftCol = it.c2;
      grip(mb, o, -0.08 * ws, 0.1 * ws, 0.015 * ws, shaftCol, sk);
      rod(mb, v3(o.x, o.y + 0.1 * ws, o.z), v3(o.x, o.y + 0.42 * ws, o.z), 0.013 * ws, 0.012 * ws, scaleRGB(metal, 0.7), sk, G_METAL, 6);
      mb.ellipsoid(v3(o.x, o.y - 0.09 * ws, o.z), 0.019 * ws, 0.016 * ws, 0.019 * ws, 3, 6, { group: G_METAL, color: it.c3, skin: sk });
      const hc = v3(o.x, o.y + 0.47 * ws, o.z);
      mb.ellipsoid(hc, 0.032 * ws, 0.055 * ws, 0.032 * ws, 4, 8, { group: G_METAL, color: scaleRGB(metal, 0.85), skin: sk });
      // Schlagblätter (Flansche)
      for (let q = 0; q < 6; q++) {
        const a = (q / 6) * PI * 2;
        const d = v3(Math.cos(a), 0, Math.sin(a));
        const q4 = new THREE.Quaternion().setFromAxisAngle(v3(0, 1, 0), -a);
        mb.box(hc.clone().addScaledVector(d, 0.04 * ws), 0.042 * ws, 0.1 * ws, 0.008 * ws, { group: G_METAL, color: metal, skin: sk, q: q4 });
      }
      mb.ellipsoid(hc.clone().add(v3(0, 0.06 * ws, 0)), 0.012 * ws, 0.02 * ws, 0.012 * ws, 3, 6, { group: G_METAL, color: metal, skin: sk });
      info.muzzle = v3(0, 0.5 * ws, 0);
      return info;
    }
    case 'rapier': {
      grip(mb, o, -0.09 * ws, 0.03 * ws, 0.012 * ws, it.c2, sk);
      mb.ellipsoid(v3(o.x, o.y - 0.105 * ws, o.z), 0.02 * ws, 0.02 * ws, 0.02 * ws, 4, 7, { group: G_METAL, color: it.c3, skin: sk });
      // Parierstange
      mb.box(v3(o.x, o.y + 0.04 * ws, o.z), 0.012 * ws, 0.012 * ws, 0.2 * ws, { group: G_METAL, color: it.c3, skin: sk });
      // Korbbügel (Handschutz) als Bogen über die Finger
      const guard: THREE.Vector3[] = [];
      for (let q = 0; q <= 8; q++) {
        const a = (q / 8) * PI;
        guard.push(v3(o.x - Math.sin(a) * 0.055 * ws, o.y + 0.04 * ws - (1 - Math.cos(a)) * 0.062 * ws, o.z + 0.03 * ws * Math.sin(a)));
      }
      mb.sweep(guard, [[0.0045 * ws, 0.0045 * ws]], 4, { group: G_METAL, color: it.c3, skin: sk });
      const cup: THREE.Vector3[] = [];
      for (let q = 0; q <= 10; q++) {
        const a = (q / 10) * PI * 2;
        cup.push(v3(o.x + Math.cos(a) * 0.028 * ws, o.y + 0.05 * ws, o.z + Math.sin(a) * 0.028 * ws));
      }
      mb.sweep(cup, [[0.004 * ws, 0.004 * ws]], 4, { group: G_METAL, color: it.c3, skin: sk });
      straightBlade(mb, o, 0.05 * ws, 0.88 * ws, 0.011 * ws, 0.0045 * ws, metal, sk, 0.35);
      info.muzzle = v3(0, 0.93 * ws, 0);
      return info;
    }
    case 'scimitar': {
      grip(mb, o, -0.08 * ws, 0.04 * ws, 0.013 * ws, it.c2, sk);
      mb.ellipsoid(v3(o.x, o.y - 0.095 * ws, o.z - 0.006 * ws), 0.016 * ws, 0.022 * ws, 0.02 * ws, 3, 6, { group: G_METAL, color: it.c3, skin: sk });
      mb.box(v3(o.x, o.y + 0.05 * ws, o.z), 0.016 * ws, 0.014 * ws, 0.13 * ws, { group: G_METAL, color: it.c3, skin: sk });
      // gebogene, zur Spitze breiter werdende Klinge; Rücken bei −Z, Schneide bei +Z
      const pts: THREE.Vector3[] = [];
      const radii: [number, number][] = [];
      const N = 9;
      const len = 0.66 * ws;
      for (let q = 0; q <= N; q++) {
        const t = q / N;
        const bend = Math.pow(t, 1.7) * 0.13 * ws;
        pts.push(v3(o.x, o.y + 0.057 * ws + len * t - bend * 0.25, o.z - bend));
        const w = (0.018 + 0.016 * Math.sin(Math.min(1, t / 0.85) * PI * 0.55)) * ws * (t > 0.85 ? Math.max(0.04, (1 - t) / 0.15) : 1);
        radii.push([0.004 * ws, w]);
      }
      mb.sweep(pts, radii, 4, { group: G_METAL, color: metal, skin: sk, up: v3(1, 0, 0), capStart: true, capEnd: true });
      info.muzzle = v3(0, 0.65 * ws, -0.1 * ws);
      return info;
    }
    case 'spear': {
      // Wie der Stab: untere Spitze am Boden, Spitze über dem Kopf
      const below = bs.shoulderY - bs.uArm - bs.fArm - bs.handLen * GRIP_Y + 0.02;
      const top = bs.H * 0.62;
      const shaft = it.c2;
      mb.surface = SURF.wood;
      mb.sweep([v3(o.x, o.y - below, o.z), v3(o.x, o.y + top, o.z)], [[0.014 * ws, 0.014 * ws], [0.012 * ws, 0.012 * ws]], segOf(mb, 7), { color: mb.detail === 2 ? grain(shaft) : shaft, skin: sk, capStart: true, jitter: 0.05 });
      mb.surface = SURF.cloth;
      // Lederwicklung am Griff
      rod(mb, v3(o.x, o.y - 0.12 * ws, o.z), v3(o.x, o.y + 0.12 * ws, o.z), 0.0165 * ws, 0.0165 * ws, scaleRGB(it.c3, 0.6), sk, G_MATTE, 7, false);
      // Tülle + blattförmige Spitze
      const ty = o.y + top;
      rod(mb, v3(o.x, ty - 0.01 * ws, o.z), v3(o.x, ty + 0.07 * ws, o.z), 0.016 * ws, 0.011 * ws, scaleRGB(metal, 0.75), sk, G_METAL, 6);
      const pts: THREE.Vector3[] = [];
      const radii: [number, number][] = [];
      for (let q = 0; q <= 6; q++) {
        const t = q / 6;
        pts.push(v3(o.x, ty + 0.07 * ws + t * 0.24 * ws, o.z));
        radii.push([0.006 * ws * (1 - t * 0.7), 0.035 * ws * Math.sin(Math.max(0.05, Math.min(1, t * 1.25)) * PI * 0.92) + 0.002 * ws]);
      }
      mb.sweep(pts, radii, 4, { group: G_METAL, color: metal, skin: sk, up: v3(1, 0, 0), capEnd: true });
      ring(mb, v3(o.x, ty - 0.012 * ws, o.z), 0.017 * ws, 0.004 * ws, scaleRGB(metal, 0.6), sk);
      info.muzzle = v3(0, top + 0.3 * ws, 0);
      return info;
    }
    case 'warhammer': {
      grip(mb, o, -0.09 * ws, 0.12 * ws, 0.016 * ws, it.c2, sk);
      rod(mb, v3(o.x, o.y + 0.12 * ws, o.z), v3(o.x, o.y + 0.55 * ws, o.z), 0.015 * ws, 0.014 * ws, scaleRGB(it.c2, 1.1), sk, G_MATTE, 7);
      // Langets (Metallschienen am Schaft)
      for (const sx of [1, -1]) mb.box(v3(o.x + sx * 0.015 * ws, o.y + 0.47 * ws, o.z), 0.004 * ws, 0.14 * ws, 0.012 * ws, { group: G_METAL, color: scaleRGB(metal, 0.8), skin: sk });
      const hy = o.y + 0.56 * ws;
      // Hammerkopf (vorn), Dorn (hinten)
      mb.box(v3(o.x, hy, o.z + 0.045 * ws), 0.05 * ws, 0.055 * ws, 0.1 * ws, { group: G_METAL, color: metal, skin: sk });
      mb.box(v3(o.x, hy, o.z + 0.1 * ws), 0.058 * ws, 0.062 * ws, 0.014 * ws, { group: G_METAL, color: scaleRGB(metal, 1.15), skin: sk });
      mb.sweep([v3(o.x, hy, o.z - 0.01 * ws), v3(o.x, hy - 0.02 * ws, o.z - 0.1 * ws), v3(o.x, hy - 0.05 * ws, o.z - 0.14 * ws)], [[0.018 * ws, 0.02 * ws], [0.01 * ws, 0.012 * ws], [0.002 * ws, 0.002 * ws]], 5, { group: G_METAL, color: metal, skin: sk, capStart: true });
      mb.sweep([v3(o.x, hy + 0.025 * ws, o.z), v3(o.x, hy + 0.1 * ws, o.z)], [[0.012 * ws, 0.012 * ws], [0.002 * ws, 0.002 * ws]], 5, { group: G_METAL, color: metal, skin: sk });
      info.muzzle = v3(0, 0.56 * ws, 0.1 * ws);
      return info;
    }
    case 'battleaxe': {
      grip(mb, o, -0.11 * ws, 0.1 * ws, 0.016 * ws, it.c2, sk);
      rod(mb, v3(o.x, o.y + 0.1 * ws, o.z), v3(o.x, o.y + 0.64 * ws, o.z), 0.016 * ws, 0.014 * ws, scaleRGB(it.c2, 1.12), sk, G_MATTE, 7);
      const hy = o.y + 0.54 * ws;
      // Halbmondklinge: Reihen von Bart (unten) über Schneide bis Spitze (oben)
      const rows = 7;
      mb.grid(
        rows,
        5,
        false,
        (i, j, out) => {
          const v = i / (rows - 1); // 0 unten … 1 oben
          const u = j / 4; // 0 am Schaft … 1 Schneide
          const edge = 0.15 * ws + 0.03 * ws * Math.sin(v * PI);
          const ylen = 0.1 * ws + u * 0.11 * ws;
          const y = hy + (v - 0.5) * 2 * ylen + u * u * 0.01 * ws;
          const z = 0.015 * ws + u * edge;
          const th = (0.012 * (1 - u) + 0.0018) * ws;
          out.set(o.x + th * (j === 0 || j === 4 ? 0 : 1), y, o.z + z);
        },
        { group: G_METAL, color: metal, skin: sk },
      );
      // Rückseite der Klinge (gespiegelt in X) für Dicke
      mb.grid(
        rows,
        5,
        false,
        (i, j, out) => {
          const v = i / (rows - 1);
          const u = j / 4;
          const edge = 0.15 * ws + 0.03 * ws * Math.sin(v * PI);
          const ylen = 0.1 * ws + u * 0.11 * ws;
          const y = hy + (v - 0.5) * 2 * ylen + u * u * 0.01 * ws;
          const z = 0.015 * ws + u * edge;
          const th = (0.012 * (1 - u) + 0.0018) * ws;
          out.set(o.x - th * (j === 0 || j === 4 ? 0 : 1), y, o.z + z);
        },
        { group: G_METAL, color: scaleRGB(metal, 0.9), skin: sk, orient: -1 },
      );
      // Schneidenglanz
      const edgePts: THREE.Vector3[] = [];
      for (let q = 0; q <= 8; q++) {
        const v = q / 8;
        const edge = 0.15 * ws + 0.03 * ws * Math.sin(v * PI);
        edgePts.push(v3(o.x, hy + (v - 0.5) * 2 * 0.21 * ws + 0.01 * ws, o.z + 0.015 * ws + edge));
      }
      mb.sweep(edgePts, [[0.0022 * ws, 0.006 * ws]], 4, { group: G_METAL, color: mix(metal, [1, 1, 1], 0.35), skin: sk, up: v3(1, 0, 0) });
      // Haftung + Rückendorn
      mb.box(v3(o.x, hy, o.z), 0.036 * ws, 0.1 * ws, 0.04 * ws, { group: G_METAL, color: scaleRGB(metal, 0.7), skin: sk });
      mb.sweep([v3(o.x, hy, o.z - 0.015 * ws), v3(o.x, hy - 0.01 * ws, o.z - 0.08 * ws)], [[0.012 * ws, 0.014 * ws], [0.002 * ws, 0.002 * ws]], 4, { group: G_METAL, color: metal, skin: sk, capStart: true });
      info.muzzle = v3(0, 0.54 * ws, 0.17 * ws);
      return info;
    }
    case 'greatsword': {
      grip(mb, o, -0.27 * ws, 0.04 * ws, 0.015 * ws, it.c2, sk);
      mb.ellipsoid(v3(o.x, o.y - 0.295 * ws, o.z), 0.026 * ws, 0.03 * ws, 0.026 * ws, 4, 8, { group: G_METAL, color: it.c3, skin: sk });
      // breite Parierstange mit abgewinkelten Enden
      mb.sweep(
        [v3(o.x, o.y + 0.07 * ws, o.z - 0.17 * ws), v3(o.x, o.y + 0.05 * ws, o.z - 0.1 * ws), v3(o.x, o.y + 0.05 * ws, o.z + 0.1 * ws), v3(o.x, o.y + 0.07 * ws, o.z + 0.17 * ws)],
        [[0.012 * ws, 0.012 * ws], [0.014 * ws, 0.016 * ws], [0.014 * ws, 0.016 * ws], [0.012 * ws, 0.012 * ws]],
        5,
        { group: G_METAL, color: it.c3, skin: sk, capStart: true, capEnd: true },
      );
      // Fehlschärfe (Ricasso) + Parierhaken
      mb.box(v3(o.x, o.y + 0.11 * ws, o.z), 0.008 * ws, 0.08 * ws, 0.05 * ws, { group: G_METAL, color: scaleRGB(metal, 0.85), skin: sk });
      for (const sz2 of [1, -1]) mb.sweep([v3(o.x, o.y + 0.15 * ws, o.z + sz2 * 0.025 * ws), v3(o.x, o.y + 0.16 * ws, o.z + sz2 * 0.05 * ws)], [[0.005 * ws, 0.006 * ws], [0.002 * ws, 0.002 * ws]], 4, { group: G_METAL, color: it.c3, skin: sk });
      straightBlade(mb, o, 0.15 * ws, 1.0 * ws, 0.032 * ws, 0.0055 * ws, metal, sk, 0.14);
      info.muzzle = v3(0, 1.15 * ws, 0);
      return info;
    }
    case 'bow_short':
    case 'bow_long': {
      const long = it.kind === 'bow_long';
      const half = (long ? 0.8 : 0.52) * Math.min(1.05, Math.pow(bs.s, 0.75));
      const brace = (long ? 0.13 : 0.11) * ws;
      const wood = it.c1;
      const tips: THREE.Vector3[] = [];
      for (const dir of [1, -1]) {
        const pts: THREE.Vector3[] = [];
        const radii: [number, number][] = [];
        const N = 8;
        for (let q = 0; q <= N; q++) {
          const t = q / N;
          const y = dir * (0.055 * ws + t * (half - 0.055 * ws));
          // Biegung zur Sehne hin (−Z); Kurzbogen mit Rückbiegung (Reflex) an den Enden
          let z = -brace * Math.pow(t, 1.55);
          if (!long) z += Math.pow(Math.max(0, t - 0.78) / 0.22, 2) * 0.035 * ws;
          pts.push(v3(o.x, o.y + y, o.z + z + 0.012 * ws));
          const w = (long ? 0.016 : 0.018) * ws * (1 - 0.55 * t) + 0.004 * ws;
          const th = (long ? 0.016 : 0.012) * ws * (1 - 0.5 * t) + 0.003 * ws;
          radii.push([w, th]);
        }
        mb.surface = SURF.wood;
        mb.sweep(pts, radii, segOf(mb, 6), { color: mb.detail === 2 ? grain(wood) : wood, skin: sk, up: v3(1, 0, 0), capEnd: true, jitter: 0.04 });
        mb.surface = SURF.horn;
        tips.push(pts[N]);
        // Hornnocke
        mb.ellipsoid(pts[N].clone(), 0.007 * ws, 0.012 * ws, 0.007 * ws, 3, 5, { color: rgb('#e0d4b4'), skin: sk });
      }
      // Griff mit Lederwicklung
      grip(mb, v3(o.x, o.y, o.z + 0.012 * ws), -0.065 * ws, 0.065 * ws, 0.02 * ws, it.c2, sk);
      mb.surface = SURF.cloth;
      // Sehne: Mitte hängt am Knochen LINE (wird beim Spannen nach hinten gezogen)
      const top = tips[0], bot = tips[1];
      const mid = v3(o.x, o.y, o.z - brace + 0.012 * ws + 0.002 * ws);
      const N = 8;
      const pts: THREE.Vector3[] = [];
      const skins: SkinW[] = [];
      for (let q = 0; q <= N; q++) {
        const t = q / N;
        const p = t <= 0.5 ? top.clone().lerp(mid, t * 2) : mid.clone().lerp(bot, (t - 0.5) * 2);
        pts.push(p);
        const w = 1 - Math.abs(t * 2 - 1);
        skins.push(skin2(sk.b0, B.LINE, w));
      }
      mb.sweep(pts, [[0.0022 * ws, 0.0022 * ws]], 3, { color: STRING, skins });
      info.bowString = brace - 0.002 * ws;
      info.muzzle = v3(0, 0.03 * ws, 0.03 * ws);
      return info;
    }
    case 'crossbow': {
      const wood = it.c1;
      const iron = it.c3;
      // Schaft (Säule entlang +Y), Kolben hinten
      mb.surface = SURF.wood;
      mb.sweep(
        [v3(o.x, o.y - 0.24 * ws, o.z - 0.025 * ws), v3(o.x, o.y - 0.12 * ws, o.z - 0.012 * ws), v3(o.x, o.y + 0.02 * ws, o.z), v3(o.x, o.y + 0.42 * ws, o.z + 0.004 * ws)],
        [[0.022 * ws, 0.04 * ws], [0.02 * ws, 0.03 * ws], [0.019 * ws, 0.022 * ws], [0.016 * ws, 0.018 * ws]],
        segOf(mb, 6),
        { color: mb.detail === 2 ? grain(wood) : wood, skin: sk, up: v3(1, 0, 0), capStart: true, capEnd: true, jitter: 0.05 },
      );
      mb.surface = SURF.cloth;
      // Abzugsbügel
      mb.sweep([v3(o.x, o.y + 0.03 * ws, o.z - 0.02 * ws), v3(o.x, o.y - 0.03 * ws, o.z - 0.07 * ws), v3(o.x, o.y - 0.08 * ws, o.z - 0.075 * ws)], [[0.004 * ws, 0.004 * ws]], 4, { group: G_METAL, color: iron, skin: sk });
      // Bolzennut / Nuss
      mb.box(v3(o.x, o.y + 0.08 * ws, o.z + 0.022 * ws), 0.022 * ws, 0.03 * ws, 0.016 * ws, { group: G_METAL, color: iron, skin: sk });
      // Bogen (Querteil) vorn, Spitzen leicht nach hinten
      const py = o.y + 0.39 * ws;
      const span = 0.27 * ws;
      const prodTips: THREE.Vector3[] = [];
      for (const sx of [1, -1]) {
        const pts: THREE.Vector3[] = [];
        for (let q = 0; q <= 5; q++) {
          const t = q / 5;
          pts.push(v3(o.x + sx * span * t, py - Math.pow(t, 1.8) * 0.06 * ws, o.z + 0.012 * ws));
        }
        mb.sweep(pts, [[0.012 * ws, 0.007 * ws], [0.005 * ws, 0.004 * ws]], 5, { group: G_METAL, color: it.c2, skin: sk, up: v3(0, 0, 1), capEnd: true });
        prodTips.push(pts[5]);
      }
      mb.box(v3(o.x, py, o.z + 0.012 * ws), 0.05 * ws, 0.03 * ws, 0.03 * ws, { group: G_METAL, color: iron, skin: sk });
      // gespannte Sehne zur Nuss
      const nut = v3(o.x, o.y + 0.09 * ws, o.z + 0.026 * ws);
      for (const tp of prodTips) mb.sweep([tp, nut], [[0.0022 * ws, 0.0022 * ws]], 3, { color: STRING, skin: sk });
      // eingelegter Bolzen
      rod(mb, v3(o.x, o.y + 0.09 * ws, o.z + 0.034 * ws), v3(o.x, o.y + 0.44 * ws, o.z + 0.034 * ws), 0.0045 * ws, 0.0045 * ws, rgb('#8a6a42'), sk, G_MATTE, 5);
      mb.sweep([v3(o.x, o.y + 0.44 * ws, o.z + 0.034 * ws), v3(o.x, o.y + 0.48 * ws, o.z + 0.034 * ws)], [[0.008 * ws, 0.008 * ws], [0.001 * ws, 0.001 * ws]], 4, { group: G_METAL, color: iron, skin: sk });
      // Spannbügel vorn
      mb.sweep([v3(o.x - 0.025 * ws, o.y + 0.42 * ws, o.z), v3(o.x, o.y + 0.47 * ws, o.z), v3(o.x + 0.025 * ws, o.y + 0.42 * ws, o.z)], [[0.004 * ws, 0.004 * ws]], 4, { group: G_METAL, color: iron, skin: sk });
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
