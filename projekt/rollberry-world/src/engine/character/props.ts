import * as THREE from 'three';
import { G_GLOW, G_MATTE, G_METAL, MeshBuilder, SURF, bezier, hash3, mix, rgb, scaleRGB, skin1, v3, type ColorFn, type RGB, type SkinW } from './meshBuilder';
import { GRIP_Y, type BodySpec } from './proportions';
import type { VisualPart } from './outfit';
import { buildArrowProp, buildFlaskProp, buildLute, buildWeapon } from './weapons';

const PI = Math.PI;

export interface ItemBuildInfo {
  /** Laternenflamme relativ zum Laternenknochen (Ruhelage) */
  flame?: THREE.Vector3;
  /** Spitze der Angelrute relativ zum Griff */
  rodTip?: THREE.Vector3;
  /** Bogen: Abstand Griff → Sehnenmitte (Ruhelage) */
  bowString?: number;
  /** Mündung/Spitze relativ zum Griff (Requisitenraum) */
  muzzle?: THREE.Vector3;
}

/** Segmentzahl je Stufe (Mittel = Vorgabe) */
function segOf(mb: MeshBuilder, mid: number): number {
  return mb.detail === 0 ? Math.max(4, Math.round(mid * 0.7)) : mb.detail === 2 ? Math.round(mid * 1.5) : mid;
}

/** Holzmaserung (Fein): feine Längsstreifen und Astflecken über die Vertexfarbe */
export function woodGrain(col: RGB, k = 1): ColorFn {
  return (_i, _j, x, y, z, out) => {
    const a = Math.atan2(z, x);
    const g = Math.sin(a * 5 + y * 37 + Math.sin(y * 9) * 2) * 0.5 + 0.5;
    const n = hash3(Math.round(x * 400), Math.round(y * 60), Math.round(z * 400));
    const f = 1 - 0.13 * k * g - 0.06 * k * n;
    out[0] = col[0] * f;
    out[1] = col[1] * f;
    out[2] = col[2] * f;
  };
}

function cyl(mb: MeshBuilder, o: THREE.Vector3, y0: number, y1: number, r0: number, r1: number, col: RGB, sk: SkinW, group = G_MATTE, seg = 7): void {
  const fine = mb.detail === 2;
  // Fein: abgerundete Kanten (Fase) und Maserung bei Holz
  const bev = fine ? Math.min(r0, r1) * 0.18 : 0;
  const rings = [
    { c: v3(o.x, o.y + y0, o.z), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: 0, rv: 0 },
    ...(fine ? [{ c: v3(o.x, o.y + y0, o.z), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: r0 - bev, rv: r0 - bev }] : []),
    { c: v3(o.x, o.y + y0 + bev, o.z), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: r0, rv: r0 },
    { c: v3(o.x, o.y + y1 - bev, o.z), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: r1, rv: r1 },
    ...(fine ? [{ c: v3(o.x, o.y + y1, o.z), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: r1 - bev, rv: r1 - bev }] : []),
    { c: v3(o.x, o.y + y1, o.z), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: 0, rv: 0 },
  ];
  const wood = group === G_MATTE && mb.surface === SURF.wood && fine;
  mb.tube(rings, segOf(mb, seg), { group, color: wood ? woodGrain(col) : col, skin: sk });
}

/**
 * Griff mit Lederwicklung: Mittel/Fern glatt bzw. Ringe, Fein schraubenförmig gewickelter Riemen über dem Kern.
 */
export function wrappedGrip(mb: MeshBuilder, o: THREE.Vector3, y0: number, y1: number, r: number, col: RGB, sk: SkinW, turns = 0): void {
  const prev = mb.surface;
  mb.surface = SURF.leather;
  if (mb.detail < 2) {
    cyl(mb, o, y0, y1, r, r, col, sk);
  } else {
    cyl(mb, o, y0, y1, r * 0.9, r * 0.9, scaleRGB(col, 0.7), sk);
    const n = turns || Math.max(4, Math.round((y1 - y0) / (r * 1.6)));
    const N = n * 8;
    const pts: THREE.Vector3[] = [];
    const cols: RGB[] = [];
    for (let q = 0; q <= N; q++) {
      const t = q / N;
      const a = t * n * Math.PI * 2;
      pts.push(v3(o.x + Math.cos(a) * r * 0.92, o.y + y0 + (y1 - y0) * t, o.z + Math.sin(a) * r * 0.92));
      cols.push(q % 8 < 4 ? col : scaleRGB(col, 0.86));
    }
    mb.sweep(pts, [[r * 0.55, r * 0.14]], 3, { color: col, cols, skin: sk, up: v3(0, 1, 0) });
  }
  mb.surface = prev;
}

/** Klinge entlang +Y: Breite entlang Z, Dicke entlang X (Fein: Linsenquerschnitt mit Facetten, Schneidenglanz, Hohlkehle beidseitig) */
function blade(mb: MeshBuilder, o: THREE.Vector3, y0: number, len: number, w: number, th: number, col: RGB, sk: SkinW): void {
  const fine = mb.detail === 2;
  const pts: THREE.Vector3[] = [];
  const radii: [number, number][] = [];
  const N = fine ? 9 : 5;
  for (let q = 0; q <= N; q++) {
    const t = q / N;
    pts.push(v3(o.x, o.y + y0 + len * t, o.z));
    const ww = t < 0.8 ? w * (1 - t * 0.12) : w * 0.9 * Math.max(0.02, (1 - t) / 0.2);
    radii.push([th, ww]);
  }
  const prev = mb.surface;
  mb.surface = SURF.metal;
  mb.sweep(pts, radii, fine ? 8 : 4, {
    group: G_METAL,
    color: fine
      ? (_i, _j, x, _y, z, out) => {
          // Schneide heller (geschliffen), Mitte etwas dunkler
          const e = Math.min(1, Math.abs(z - o.z) / w);
          const c2 = mix(scaleRGB(col, 0.92), mix(col, [1, 1, 1], 0.35), e * e);
          out[0] = c2[0];
          out[1] = c2[1];
          out[2] = c2[2];
          void x;
        }
      : col,
    skin: sk,
    up: v3(1, 0, 0),
    n: fine ? 1.5 : 2,
    capEnd: true,
    capStart: true,
  });
  // Hohlkehle (Fern ohne)
  if (mb.detail > 0) {
    for (const sx of fine ? [1, -1] : [0]) {
      mb.sweep([v3(o.x + sx * th * 0.55, o.y + y0 + len * 0.02, o.z), v3(o.x + sx * th * 0.55, o.y + y0 + len * 0.7, o.z)], [[fine ? th * 0.5 : th * 1.08, w * 0.18]], 4, {
        group: G_METAL,
        color: scaleRGB(col, 0.7),
        skin: sk,
        up: v3(1, 0, 0),
        capEnd: fine,
      });
    }
  }
  mb.surface = prev;
}

/** Parierstange: Mittel/Fern Quader, Fein geschwungene Stange mit verdickten Enden */
function guard(mb: MeshBuilder, o: THREE.Vector3, y: number, len: number, h: number, d: number, col: RGB, sk: SkinW): void {
  const prev = mb.surface;
  mb.surface = SURF.metal;
  if (mb.detail < 2) mb.box(v3(o.x, o.y + y, o.z), d, h, len, { group: G_METAL, color: col, skin: sk });
  else {
    const L = len / 2;
    const pts = [v3(o.x, o.y + y + h * 0.5, o.z - L), v3(o.x, o.y + y, o.z - L * 0.55), v3(o.x, o.y + y, o.z + L * 0.55), v3(o.x, o.y + y + h * 0.5, o.z + L)];
    mb.sweep(pts, [[d * 0.5, h * 0.42], [d * 0.55, h * 0.5], [d * 0.55, h * 0.5], [d * 0.5, h * 0.42]], 6, { group: G_METAL, color: col, skin: sk, up: v3(1, 0, 0) });
    for (const e of [-1, 1]) mb.ellipsoid(v3(o.x, o.y + y + h * 0.55, o.z + e * L), d * 0.62, h * 0.62, d * 0.62, 3, 6, { group: G_METAL, color: scaleRGB(col, 1.08), skin: sk });
    // Mittelstück (Parierblatt) über der Klinge
    mb.box(v3(o.x, o.y + y + h * 0.55, o.z), d * 1.1, h * 0.8, h * 1.6, { group: G_METAL, color: scaleRGB(col, 0.9), skin: sk });
  }
  mb.surface = prev;
}

/** Knauf: Mittel Ellipsoid, Fein mit Ring und Niet */
function pommel(mb: MeshBuilder, c: THREE.Vector3, rx: number, ry: number, col: RGB, sk: SkinW): void {
  const prev = mb.surface;
  mb.surface = SURF.metal;
  const fine = mb.detail === 2;
  mb.ellipsoid(c, rx, ry, rx, fine ? 5 : 4, fine ? 10 : 7, { group: G_METAL, color: col, skin: sk });
  if (fine) {
    mb.ellipsoid(c.clone().add(v3(0, -ry * 0.95, 0)), rx * 0.45, ry * 0.3, rx * 0.45, 3, 8, { group: G_METAL, color: mix(col, [1, 1, 1], 0.2), skin: sk });
    const ring: THREE.Vector3[] = [];
    for (let q = 0; q <= 12; q++) {
      const a = (q / 12) * Math.PI * 2;
      ring.push(v3(c.x + Math.cos(a) * rx * 1.0, c.y + ry * 0.55, c.z + Math.sin(a) * rx * 1.0));
    }
    mb.sweep(ring, [[ry * 0.12, ry * 0.12]], 4, { group: G_METAL, color: scaleRGB(col, 0.85), skin: sk });
  }
  mb.surface = prev;
}

/** Nieten/Keile auf einer Metallfläche (Fein) */
function rivetsAt(mb: MeshBuilder, pts: THREE.Vector3[], n: THREE.Vector3, r: number, col: RGB, sk: SkinW): void {
  if (mb.detail < 2) return;
  const prev = mb.surface;
  mb.surface = SURF.metal;
  const q = new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), n);
  for (const p of pts) mb.ellipsoid(p, r, r * 0.55, r, 2, 6, { group: G_METAL, color: col, skin: sk }, q);
  mb.surface = prev;
}

export function buildMainItem(mb: MeshBuilder, it: VisualPart, bs: BodySpec, o: THREE.Vector3, sk: SkinW): ItemBuildInfo {
  const ws = Math.pow(bs.s, 0.6);
  const metalCol = it.c1;
  const info: ItemBuildInfo = {};
  const fine = mb.detail === 2;
  const prevSurf = mb.surface;
  const W = () => (mb.surface = SURF.wood);
  const M = () => (mb.surface = SURF.metal);
  switch (it.kind) {
    case 'sword':
    case 'longsword':
    case 'dagger': {
      const long = it.kind === 'longsword';
      const dag = it.kind === 'dagger';
      const g0 = (long ? -0.17 : -0.06) * ws;
      const g1 = 0.05 * ws;
      wrappedGrip(mb, o, g0, g1, 0.014 * ws, it.c2, sk);
      pommel(mb, v3(o.x, o.y + g0 - 0.012 * ws, o.z), 0.02 * ws, 0.018 * ws, dag ? it.c1 : it.c3, sk);
      guard(mb, o, g1 + 0.008 * ws, (dag ? 0.08 : long ? 0.22 : 0.17) * ws, 0.016 * ws, 0.024 * ws, dag ? scaleRGB(it.c1, 0.8) : it.c3, sk);
      const len = (dag ? 0.2 : long ? 0.86 : 0.6) * ws;
      blade(mb, o, g1 + 0.016 * ws, len, (dag ? 0.019 : long ? 0.027 : 0.025) * ws, 0.0045 * ws, metalCol, sk);
      break;
    }
    case 'axe': {
      W();
      cyl(mb, o, -0.09 * ws, 0.46 * ws, 0.016 * ws, 0.014 * ws, it.c2, sk);
      const hy = 0.4 * ws;
      M();
      if (!fine) {
        // Kopf
        const pts = [v3(o.x, o.y + hy, o.z - 0.025 * ws), v3(o.x, o.y + hy, o.z + 0.05 * ws), v3(o.x, o.y + hy - 0.01 * ws, o.z + 0.12 * ws)];
        mb.sweep(pts, [[0.016 * ws, 0.035 * ws], [0.008 * ws, 0.045 * ws], [0.002 * ws, 0.075 * ws]], 4, { group: G_METAL, color: it.c1, skin: sk, up: v3(1, 0, 0), capStart: true, capEnd: true });
      } else {
        // Bartaxt: Öhr um den Stiel, Blatt mit gebogener, heller Schneide
        mb.sweep([v3(o.x, o.y + hy - 0.035 * ws, o.z), v3(o.x, o.y + hy + 0.035 * ws, o.z)], [[0.022 * ws, 0.026 * ws]], 8, { group: G_METAL, color: scaleRGB(it.c1, 0.8), skin: sk, capStart: true, capEnd: true });
        const rows = 6, cols = 5;
        for (const sx of [1, -1]) {
          mb.grid(rows, cols, false, (i, j, out) => {
            const v = i / (rows - 1), u = j / (cols - 1);
            const top = 0.03 * ws + u * u * 0.02 * ws;
            const bot = -0.03 * ws - u * u * 0.045 * ws;
            const y = hy + top + (bot - top) * v;
            const z = 0.018 * ws + u * 0.1 * ws + Math.sin(v * Math.PI) * 0.012 * ws * u;
            const t = (0.011 * (1 - u) + 0.0015) * ws;
            return out.set(o.x + sx * t, o.y + y, o.z + z);
          }, {
            group: G_METAL,
            skin: sk,
            orient: sx > 0 ? 1 : -1,
            color: (_i, j, _x, _y, _z, out) => {
              const cc = j === cols - 1 ? mix(it.c1, [1, 1, 1], 0.4) : j === cols - 2 ? mix(it.c1, [1, 1, 1], 0.15) : it.c1;
              out[0] = cc[0];
              out[1] = cc[1];
              out[2] = cc[2];
            },
          });
        }
        // Schneide als Kante zusammengefasst
        const edge: THREE.Vector3[] = [];
        for (let q = 0; q <= 6; q++) {
          const v = q / 6;
          const y = hy + 0.05 * ws + (-0.075 * ws - 0.05 * ws) * v;
          edge.push(v3(o.x, o.y + y, o.z + 0.118 * ws + Math.sin(v * Math.PI) * 0.012 * ws));
        }
        mb.sweep(edge, [[0.0016 * ws, 0.003 * ws]], 3, { group: G_METAL, color: mix(it.c1, [1, 1, 1], 0.45), skin: sk, up: v3(1, 0, 0) });
        // Keil oben im Stiel
        mb.box(v3(o.x, o.y + hy + 0.037 * ws, o.z), 0.008 * ws, 0.006 * ws, 0.02 * ws, { group: G_METAL, color: scaleRGB(it.c1, 0.7), skin: sk });
        wrappedGrip(mb, o, -0.08 * ws, 0.04 * ws, 0.0165 * ws, scaleRGB(it.c2, 0.6), sk);
      }
      break;
    }
    case 'hammer': {
      W();
      cyl(mb, o, -0.07 * ws, 0.32 * ws, 0.015 * ws, 0.017 * ws, it.c2, sk);
      M();
      if (!fine) {
        mb.box(v3(o.x, o.y + 0.33 * ws, o.z + 0.015 * ws), 0.055 * ws, 0.055 * ws, 0.15 * ws, { group: G_METAL, color: it.c1, skin: sk });
        mb.box(v3(o.x, o.y + 0.33 * ws, o.z + 0.095 * ws), 0.06 * ws, 0.06 * ws, 0.012 * ws, { group: G_METAL, color: scaleRGB(it.c1, 1.2), skin: sk });
      } else {
        // Schmiedehammer: gefaster Kopf (Superellipse), blanke Schlagfläche, Finne, Keil
        const hc = v3(o.x, o.y + 0.33 * ws, o.z + 0.015 * ws);
        mb.sweep([hc.clone().add(v3(0, 0, -0.075 * ws)), hc.clone().add(v3(0, 0, -0.04 * ws)), hc.clone().add(v3(0, 0, 0.06 * ws)), hc.clone().add(v3(0, 0, 0.075 * ws))],
          [[0.02 * ws, 0.012 * ws], [0.027 * ws, 0.027 * ws], [0.028 * ws, 0.028 * ws], [0.03 * ws, 0.03 * ws]], 12, { group: G_METAL, color: it.c1, skin: sk, n: 4, up: v3(0, 1, 0), capStart: true });
        const face = hc.clone().add(v3(0, 0, 0.078 * ws));
        mb.tube([0, 1, 2].map((k) => ({ c: face.clone().add(v3(0, 0, k * 0.002 * ws)), u: v3(1, 0, 0), v: v3(0, 1, 0), ru: k === 2 ? 0 : 0.03 * ws * (k ? 0.95 : 1), rv: k === 2 ? 0 : 0.03 * ws * (k ? 0.95 : 1), n: 4 })), 12, { group: G_METAL, color: mix(it.c1, [1, 1, 1], 0.35), skin: sk });
        mb.box(v3(o.x, o.y + 0.33 * ws + 0.029 * ws, o.z), 0.01 * ws, 0.004 * ws, 0.016 * ws, { group: G_METAL, color: scaleRGB(it.c1, 0.6), skin: sk });
        wrappedGrip(mb, o, -0.06 * ws, 0.06 * ws, 0.0165 * ws, scaleRGB(it.c2, 0.55), sk);
      }
      break;
    }
    case 'staff': {
      const H = bs.H;
      const below = bs.shoulderY - bs.uArm - bs.fArm - bs.handLen * GRIP_Y + 0.02;
      const pts: THREE.Vector3[] = [];
      const N = fine ? 12 : mb.detail === 0 ? 4 : 6;
      for (let q = 0; q <= N; q++) {
        const t = q / N;
        const y = -below + (below + H * 0.3) * t;
        pts.push(v3(o.x + Math.sin(t * 5) * 0.008, o.y + y, o.z + Math.sin(t * 3 + 1) * 0.006));
      }
      W();
      // Fein: Astknoten als Verdickungen
      const knot = (q: number) => (fine && (q === 3 || q === 7 || q === 10) ? 1.18 : 1);
      mb.sweep(pts, pts.map((_, q) => [0.016 * ws * (1 + q * (6 / N) * 0.02) * knot(q), 0.016 * ws * (1 + q * (6 / N) * 0.02) * knot(q)] as [number, number]), segOf(mb, 7), {
        color: fine ? woodGrain(it.c1, 1.4) : it.c1,
        skin: sk,
        jitter: 0.08,
        capStart: true,
      });
      const top = pts[N];
      mb.ellipsoid(top.clone().add(v3(0, 0.02 * ws, 0)), 0.03 * ws, 0.035 * ws, 0.028 * ws, fine ? 7 : 5, fine ? 10 : 7, { color: fine ? woodGrain(it.c2, 1.6) : it.c2, skin: sk, jitter: 0.1 });
      // Wickelband
      if (fine) {
        wrappedGrip(mb, o, -0.06 * ws, 0.08 * ws, 0.019 * ws, scaleRGB(it.c2, 0.9), sk, 6);
        // Zierring unter dem Kopf
        M();
        cyl(mb, top.clone().add(v3(0, -0.03 * ws, 0)), 0, 0.012 * ws, 0.021 * ws, 0.021 * ws, rgb('#b8a070'), sk, G_METAL, 8);
      } else cyl(mb, o, -0.06 * ws, 0.08 * ws, 0.019 * ws, 0.019 * ws, scaleRGB(it.c2, 0.9), sk);
      break;
    }
    case 'sickle': {
      W();
      cyl(mb, o, -0.07 * ws, 0.08 * ws, 0.015 * ws, 0.016 * ws, it.c2, sk);
      M();
      const c0 = v3(o.x, o.y + 0.08 * ws, o.z);
      const pts: THREE.Vector3[] = [];
      const N = fine ? 14 : 8;
      for (let q = 0; q <= N; q++) {
        const a = (q / N) * PI * 1.1;
        pts.push(v3(o.x, c0.y + Math.sin(a) * 0.09 * ws + 0.02 * ws, o.z + (1 - Math.cos(a)) * 0.075 * ws));
      }
      mb.sweep(pts, pts.map((_, q) => [0.003 * ws, 0.014 * ws * (1 - q / (N + 1))] as [number, number]), fine ? 6 : 4, { group: G_METAL, color: it.c1, skin: sk, up: v3(1, 0, 0), capEnd: true });
      if (fine) {
        // Zwinge
        cyl(mb, o, 0.07 * ws, 0.09 * ws, 0.018 * ws, 0.017 * ws, scaleRGB(it.c1, 0.75), sk, G_METAL, 8);
      }
      break;
    }
    case 'hoe': {
      const sz = Math.min(1, Math.pow(bs.s, 0.7));
      W();
      cyl(mb, o, -0.12 * sz, 1.08 * sz, 0.016 * ws, 0.014 * ws, it.c2, sk);
      const top = v3(o.x, o.y + 1.08 * sz, o.z);
      M();
      mb.box(top.clone().add(v3(0, -0.02 * sz, 0.03 * sz)), 0.024 * ws, 0.05 * ws, 0.06 * sz, { group: G_METAL, color: scaleRGB(it.c1, 0.8), skin: sk });
      mb.box(top.clone().add(v3(0, -0.07 * sz, 0.07 * sz)), 0.11 * ws, 0.12 * sz, 0.008 * ws, { group: G_METAL, color: it.c1, skin: sk });
      if (fine) {
        // geschliffene Kante unten, Nieten an der Tülle
        mb.box(top.clone().add(v3(0, -0.128 * sz, 0.07 * sz)), 0.11 * ws, 0.006 * sz, 0.0085 * ws, { group: G_METAL, color: mix(it.c1, [1, 1, 1], 0.35), skin: sk });
        rivetsAt(mb, [top.clone().add(v3(0.0125 * ws, -0.02 * sz, 0.03 * sz))], v3(1, 0, 0), 0.004 * ws, scaleRGB(it.c1, 0.6), sk);
      }
      break;
    }
    case 'fishing_rod': {
      const sz = Math.min(1.1, Math.pow(bs.s, 0.6));
      const len = 1.75 * sz;
      const pts: THREE.Vector3[] = [];
      for (let q = 0; q <= 6; q++) pts.push(v3(o.x, o.y - 0.18 * sz + len * (q / 6), o.z + Math.pow(q / 6, 2) * 0.05));
      W();
      mb.sweep(pts, pts.map((_, q) => [0.013 * ws * (1 - q / 7.5), 0.013 * ws * (1 - q / 7.5)] as [number, number]), segOf(mb, 6), { color: it.c1, skin: sk, capStart: true, capEnd: true });
      wrappedGrip(mb, o, -0.16 * sz, 0.05 * sz, 0.017 * ws, rgb('#6a4a2a'), sk);
      // Rolle (Fein: Spule mit Kurbel) und Schnurführungen
      mb.ellipsoid(v3(o.x + 0.025 * ws, o.y + 0.08 * sz, o.z), 0.012 * ws, 0.02 * ws, 0.02 * ws, 3, fine ? 12 : 8, { color: rgb('#5a4a3a'), skin: sk });
      if (fine) {
        M();
        mb.sweep([v3(o.x + 0.037 * ws, o.y + 0.08 * sz, o.z), v3(o.x + 0.042 * ws, o.y + 0.095 * sz, o.z + 0.01 * ws)], [[0.0025 * ws, 0.0025 * ws]], 4, { group: G_METAL, color: rgb('#8a8a8a'), skin: sk });
        for (const t of [0.35, 0.6, 0.85]) {
          const p = pts[0].clone().lerp(pts[6], t);
          const ring: THREE.Vector3[] = [];
          for (let q = 0; q <= 8; q++) {
            const a = (q / 8) * Math.PI * 2;
            ring.push(v3(p.x + 0.012 * ws + Math.cos(a) * 0.006 * ws, p.y, p.z + Math.sin(a) * 0.006 * ws));
          }
          mb.sweep(ring, [[0.0012 * ws, 0.0012 * ws]], 3, { group: G_METAL, color: rgb('#9a9a9a'), skin: sk });
        }
      }
      info.rodTip = pts[6].clone().sub(o);
      break;
    }
    case 'ladle': {
      W();
      cyl(mb, o, -0.06 * ws, 0.34 * ws, 0.011 * ws, 0.01 * ws, it.c1, sk);
      const bc = v3(o.x, o.y + 0.36 * ws, o.z + 0.03 * ws);
      const rows = fine ? 8 : 5, cols = fine ? 16 : 10;
      mb.grid(
        rows,
        cols,
        true,
        (i, j, out) => {
          const ph = PI / 2 + (i / (rows - 1)) * (PI / 2);
          const th = (j / cols) * PI * 2;
          const r = 0.042 * ws;
          out.set(bc.x + Math.sin(ph) * Math.sin(th) * r, bc.y + Math.sin(ph) * Math.cos(th) * r, bc.z - Math.cos(ph) * r * 0.9);
        },
        { color: fine ? woodGrain(it.c2, 1.2) : it.c2, skin: sk },
      );
      if (fine) {
        // Innenseite der Kelle (dunkler) und Randwulst
        mb.grid(rows, cols, true, (i, j, out) => {
          const ph = PI / 2 + (i / (rows - 1)) * (PI / 2);
          const th = (j / cols) * PI * 2;
          const r = 0.038 * ws;
          return out.set(bc.x + Math.sin(ph) * Math.sin(th) * r, bc.y + Math.sin(ph) * Math.cos(th) * r, bc.z - Math.cos(ph) * r * 0.9 + 0.002 * ws);
        }, { color: scaleRGB(it.c2, 0.6), skin: sk, orient: -1 });
        const rim: THREE.Vector3[] = [];
        for (let j = 0; j <= cols; j++) {
          const th = (j / cols) * PI * 2;
          rim.push(v3(bc.x + Math.sin(th) * 0.04 * ws, bc.y + Math.cos(th) * 0.04 * ws, bc.z + 0.001 * ws));
        }
        mb.sweep(rim, [[0.0028 * ws, 0.0028 * ws]], 4, { color: it.c2, skin: sk });
      }
      break;
    }
    default: {
      // Waffen der D&D-Erweiterung; unbekannte Arten werden als schlichter Stock dargestellt
      const w = buildWeapon(mb, it, bs, o, sk);
      if (w) {
        mb.surface = prevSurf;
        return { ...info, ...w };
      }
      cyl(mb, o, -0.06, 0.3, 0.014, 0.014, it.c1, sk);
    }
  }
  mb.surface = prevSurf;
  return info;
}

export function buildOffItem(mb: MeshBuilder, it: VisualPart, bs: BodySpec, o: THREE.Vector3, sk: SkinW, skLantern: SkinW): ItemBuildInfo {
  const ws = Math.pow(bs.s, 0.6);
  const info: ItemBuildInfo = {};
  const side = 1; // linke Hand → +X außen
  const d = mb.detail;
  const fine = d === 2;
  const prevSurf = mb.surface;
  switch (it.kind) {
    case 'shield_round': {
      const R = 0.29 * ws;
      const c = v3(o.x + side * 0.05 * ws, o.y + 0.02 * ws, o.z);
      const th = 0.022 * ws;
      const rows = d === 0 ? 4 : fine ? 9 : 5;
      const cols = d === 0 ? 14 : fine ? 36 : 20;
      // Vorderseite (nach +X) mit Muster: Fein bemalte Bretter (senkrechte Fugen), Ring und Speichen
      mb.surface = SURF.wood;
      const plank = R / 3.5;
      mb.grid(
        rows,
        cols,
        true,
        (i, j, out) => {
          const r = (i / (rows - 1)) * R;
          const a = (j / cols) * PI * 2;
          const dome = (1 - (r / R) * (r / R)) * 0.025 * ws;
          out.set(c.x + side * (th / 2 + dome), c.y + Math.cos(a) * r, c.z + Math.sin(a) * r);
        },
        {
          skin: sk,
          jitter: 0.05,
          color: (i, j, _x, _y, z, out) => {
            let col = it.c1;
            if (fine) {
              const r = i / (rows - 1);
              const a = (j / cols) * 20;
              if (Math.abs(r - 0.75) < 0.07 || (Math.abs(a - Math.round(a / 5) * 5) < 0.6 && r > 0.3)) col = it.c2;
              // Brettfugen und Abrieb
              const pz = (z - c.z) / plank;
              const f = Math.abs(pz - Math.round(pz)) < 0.06 ? 0.7 : 1 - 0.05 * hash3(Math.floor(pz) * 7.1, 1, 2);
              col = scaleRGB(col, f);
            } else if (i === Math.round((rows - 1) * 0.75) || (j % Math.round(cols / 4) === 0 && i > 1)) col = it.c2;
            out[0] = col[0];
            out[1] = col[1];
            out[2] = col[2];
          },
        },
      );
      // Rückseite (Fein: Griffstange und Armriemen)
      mb.grid(2, cols, true, (i, j, out) => {
        const r = (i / 1) * R;
        const a = (j / cols) * PI * 2;
        return out.set(c.x - side * th / 2, c.y + Math.cos(a) * r, c.z + Math.sin(a) * r);
      }, { color: rgb('#6a4a2e'), skin: sk, orient: -1 });
      if (fine) {
        mb.box(v3(c.x - side * (th / 2 + 0.012 * ws), c.y - 0.02 * ws, c.z), 0.02 * ws, 0.022 * ws, 0.14 * ws, { color: rgb('#4a3020'), skin: sk });
        mb.surface = SURF.leather;
        mb.box(v3(c.x - side * (th / 2 + 0.006 * ws), c.y + 0.12 * ws, c.z), 0.008 * ws, 0.035 * ws, 0.2 * ws, { color: rgb('#3a2414'), skin: sk });
      }
      // Rand
      mb.surface = SURF.metal;
      const rimN = d === 0 ? 14 : fine ? 36 : 20;
      const rim: THREE.Vector3[] = [];
      for (let q = 0; q <= rimN; q++) {
        const a = (q / rimN) * PI * 2;
        rim.push(v3(c.x, c.y + Math.cos(a) * R, c.z + Math.sin(a) * R));
      }
      mb.sweep(rim, [[0.016 * ws, 0.012 * ws]], fine ? 6 : 4, { group: G_METAL, color: it.c3, skin: sk });
      // Buckel (Fein mit Flansch und Nieten)
      mb.ellipsoid(v3(c.x + side * (th / 2 + 0.024 * ws), c.y, c.z), 0.03 * ws, 0.065 * ws, 0.065 * ws, fine ? 7 : 4, fine ? 16 : 10, { group: G_METAL, color: it.c3, skin: sk });
      if (fine) {
        const fl: THREE.Vector3[] = [];
        for (let q = 0; q <= 18; q++) {
          const a = (q / 18) * PI * 2;
          fl.push(v3(c.x + side * (th / 2 + 0.026 * ws), c.y + Math.cos(a) * 0.072 * ws, c.z + Math.sin(a) * 0.072 * ws));
        }
        mb.sweep(fl, [[0.004 * ws, 0.009 * ws]], 4, { group: G_METAL, color: scaleRGB(it.c3, 0.85), skin: sk, up: v3(1, 0, 0) });
        const rv: THREE.Vector3[] = [];
        for (let q = 0; q < 8; q++) {
          const a = (q / 8) * PI * 2 + 0.2;
          rv.push(v3(c.x + side * (th / 2 + 0.03 * ws), c.y + Math.cos(a) * 0.074 * ws, c.z + Math.sin(a) * 0.074 * ws));
        }
        for (let q = 0; q < 16; q++) {
          const a = (q / 16) * PI * 2;
          const r = R - 0.03 * ws;
          const dome = (1 - (r / R) * (r / R)) * 0.025 * ws;
          rv.push(v3(c.x + side * (th / 2 + dome + 0.002 * ws), c.y + Math.cos(a) * r, c.z + Math.sin(a) * r));
        }
        rivetsAt(mb, rv, v3(side, 0, 0), 0.0055 * ws, mix(it.c3, [1, 1, 1], 0.15), sk);
      }
      break;
    }
    case 'shield_heater': {
      const W = 0.25 * ws;
      const Hh = 0.6 * ws;
      const c = v3(o.x + side * 0.05 * ws, o.y + 0.1 * ws, o.z);
      const widthAt = (v: number) => (v < 0.38 ? 1 : Math.sqrt(Math.max(0, 1 - Math.pow((v - 0.38) / 0.62, 2))));
      const P = (u: number, v: number, front: number, out: THREE.Vector3) => {
        const z = u * W * widthAt(v);
        const y = Hh * 0.38 - v * Hh;
        const bulge = (1 - u * u) * 0.03 * ws;
        out.set(c.x + side * (front * 0.012 * ws + bulge * (front > 0 ? 1 : 0.8)), c.y + y, c.z + z);
        return out;
      };
      const hr = d === 0 ? 5 : fine ? 14 : 9;
      const hc = d === 0 ? 5 : fine ? 13 : 9;
      mb.surface = SURF.wood;
      mb.grid(hr, hc, false, (i, j, out) => P((j / (hc - 1)) * 2 - 1, i / (hr - 1), 1, out), {
        skin: sk,
        color: fine
          ? (_i, _j, _x, y, z, out) => {
              // senkrechte Bretter, leichte Abnutzung
              const pz = (z - c.z) / (W / 2.5);
              const f = Math.abs(pz - Math.round(pz)) < 0.05 ? 0.78 : 1 - 0.05 * hash3(Math.floor(pz) * 3.3, Math.floor(y * 9), 1);
              out[0] = it.c1[0] * f;
              out[1] = it.c1[1] * f;
              out[2] = it.c1[2] * f;
            }
          : it.c1,
        jitter: 0.03,
      });
      // Wappen: Eiche (Krone + Stamm)
      const ex = c.x + side * (0.012 * ws + 0.03 * ws + 0.004 * ws);
      const q = new THREE.Quaternion().setFromUnitVectors(v3(0, 0, 1), v3(side, 0, 0));
      mb.ellipsoid(v3(ex, c.y + 0.07 * ws, c.z), 0.13 * ws, 0.1 * ws, 0.006 * ws, 3, 10, { color: it.c2, skin: sk }, q);
      for (const dz of [-0.07, 0, 0.07]) mb.ellipsoid(v3(ex, c.y + 0.11 * ws + Math.abs(dz) * -0.4 * ws, c.z + dz * ws), 0.055 * ws, 0.05 * ws, 0.007 * ws, 2, 8, { color: it.c2, skin: sk }, q);
      mb.box(v3(ex - side * 0.002 * ws, c.y - 0.06 * ws, c.z), 0.008 * ws, 0.16 * ws, 0.035 * ws, { color: it.c2, skin: sk });
      mb.box(v3(ex - side * 0.002 * ws, c.y - 0.13 * ws, c.z), 0.008 * ws, 0.02 * ws, 0.09 * ws, { color: it.c2, skin: sk });
      mb.grid(d === 0 ? 4 : 9, d === 0 ? 4 : 9, false, (i, j, out) => P((j / (d === 0 ? 3 : 8)) * 2 - 1, i / (d === 0 ? 3 : 8), -1, out), { color: rgb('#5a4028'), skin: sk, orient: -1 });
      mb.surface = SURF.metal;
      const rim: THREE.Vector3[] = [];
      for (let q = 0; q <= 20; q++) {
        const t = q / 20;
        let u: number, v: number;
        if (t < 0.25) { u = -1 + t * 8; v = 0; }
        else if (t < 0.625) { u = 1; v = (t - 0.25) / 0.375; }
        else { u = -1; v = 1 - (t - 0.625) / 0.375; }
        if (t >= 0.25 && t < 0.625) u = 1;
        rim.push(P(u, Math.min(v, 0.999), 0.3, new THREE.Vector3()));
      }
      // Rand als zwei Seiten + Oberkante
      const left: THREE.Vector3[] = [];
      const right: THREE.Vector3[] = [];
      for (let q = 0; q <= 10; q++) {
        const v = q / 10;
        right.push(P(1, Math.min(v, 0.995), 0.3, new THREE.Vector3()));
        left.push(P(-1, Math.min(v, 0.995), 0.3, new THREE.Vector3()));
      }
      mb.sweep(right, [[0.012 * ws, 0.012 * ws]], fine ? 6 : 4, { group: G_METAL, color: it.c3, skin: sk });
      mb.sweep(left, [[0.012 * ws, 0.012 * ws]], fine ? 6 : 4, { group: G_METAL, color: it.c3, skin: sk });
      mb.sweep([P(-1, 0, 0.3, new THREE.Vector3()), P(1, 0, 0.3, new THREE.Vector3())], [[0.012 * ws, 0.012 * ws]], fine ? 6 : 4, { group: G_METAL, color: it.c3, skin: sk });
      if (fine) {
        // Nieten entlang des Randes und Umrandung des Wappens
        const rv: THREE.Vector3[] = [];
        for (let q = 1; q < 10; q++) {
          const v = q / 10;
          for (const u of [-0.86, 0.86]) rv.push(P(u, v, 1, new THREE.Vector3()).add(v3(side * 0.003 * ws, 0, 0)));
        }
        for (const u of [-0.5, 0, 0.5]) rv.push(P(u, 0.04, 1, new THREE.Vector3()).add(v3(side * 0.003 * ws, 0, 0)));
        rivetsAt(mb, rv, v3(side, 0, 0), 0.0055 * ws, mix(it.c3, [1, 1, 1], 0.15), sk);
      }
      void rim;
      break;
    }
    case 'lantern': {
      mb.surface = SURF.metal;
      const sz = Math.pow(bs.s, 0.5);
      const lo = o.clone();
      const top = -0.06 * sz;
      // Bügel
      const loop: THREE.Vector3[] = [];
      for (let q = 0; q <= 8; q++) {
        const a = (q / 8) * PI;
        loop.push(v3(lo.x, lo.y + top + Math.sin(a) * 0.06 * sz, lo.z + Math.cos(a) * 0.035 * sz));
      }
      mb.sweep(loop, [[0.004 * sz, 0.004 * sz]], 4, { group: G_METAL, color: it.c1, skin: skLantern });
      const capY = lo.y + top;
      // Dach
      mb.tube(
        [
          { c: v3(lo.x, capY + 0.012 * sz, lo.z), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: 0, rv: 0 },
          { c: v3(lo.x, capY + 0.008 * sz, lo.z), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: 0.012 * sz, rv: 0.012 * sz },
          { c: v3(lo.x, capY - 0.025 * sz, lo.z), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: 0.05 * sz, rv: 0.05 * sz },
          { c: v3(lo.x, capY - 0.03 * sz, lo.z), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: 0.052 * sz, rv: 0.052 * sz },
          { c: v3(lo.x, capY - 0.034 * sz, lo.z), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: 0, rv: 0 },
        ],
        8,
        { group: G_METAL, color: it.c1, skin: skLantern },
      );
      const g0 = capY - 0.034 * sz, g1 = g0 - 0.12 * sz;
      // Glas
      mb.tube(
        [
          { c: v3(lo.x, g0, lo.z), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: 0.036 * sz, rv: 0.036 * sz },
          { c: v3(lo.x, (g0 + g1) / 2, lo.z), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: 0.042 * sz, rv: 0.042 * sz },
          { c: v3(lo.x, g1, lo.z), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: 0.036 * sz, rv: 0.036 * sz },
        ],
        8,
        { group: G_GLOW, color: scaleRGB(it.c2, 0.55), skin: skLantern },
      );
      // Streben
      for (let q = 0; q < 4; q++) {
        const a = (q / 4) * PI * 2 + PI / 4;
        const pts = [v3(lo.x + Math.sin(a) * 0.038 * sz, g0, lo.z + Math.cos(a) * 0.038 * sz), v3(lo.x + Math.sin(a) * 0.045 * sz, (g0 + g1) / 2, lo.z + Math.cos(a) * 0.045 * sz), v3(lo.x + Math.sin(a) * 0.038 * sz, g1, lo.z + Math.cos(a) * 0.038 * sz)];
        mb.sweep(pts, [[0.004 * sz, 0.004 * sz]], 4, { group: G_METAL, color: it.c1, skin: skLantern });
      }
      // Boden
      mb.tube(
        [
          { c: v3(lo.x, g1 + 0.002 * sz, lo.z), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: 0.046 * sz, rv: 0.046 * sz },
          { c: v3(lo.x, g1 - 0.018 * sz, lo.z), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: 0.046 * sz, rv: 0.046 * sz },
          { c: v3(lo.x, g1 - 0.02 * sz, lo.z), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: 0, rv: 0 },
        ],
        8,
        { group: G_METAL, color: it.c1, skin: skLantern },
      );
      // Flamme
      const fy = g1 + 0.045 * sz;
      mb.ellipsoid(v3(lo.x, fy, lo.z), 0.011 * sz, 0.024 * sz, 0.011 * sz, 4, 6, { group: G_GLOW, color: [1.6, 1.05, 0.45], skin: skLantern });
      cyl(mb, v3(lo.x, g1, lo.z), 0.0, 0.02 * sz, 0.012 * sz, 0.012 * sz, rgb('#e8dcc0'), skLantern);
      info.flame = v3(0, fy - lo.y, 0);
      break;
    }
    case 'torch': {
      // Fackel: Kienspan aufrecht in der Faust (am Laternenknochen → bleibt senkrecht), Wollwickel, Flamme
      mb.surface = SURF.wood;
      const sz = Math.pow(bs.s, 0.5);
      const lo = o.clone();
      const wood = it.c1;
      const pitch = it.c2;
      const wrap = it.c3;
      const yb = -0.13 * sz;
      const yw = 0.2 * sz;
      cyl(mb, lo, yb, yw, 0.012 * sz, 0.016 * sz, wood, skLantern, G_MATTE, 7);
      mb.surface = SURF.cloth;
      // Wollwickel mit verkohlten Rändern (gestapelte Ringe)
      for (let q = 0; q < 4; q++) {
        const y = lo.y + yw - 0.012 * sz + q * 0.02 * sz;
        const r = (0.026 - Math.abs(q - 1.5) * 0.003) * sz;
        const col = q === 3 ? scaleRGB(wrap, 0.35) : q % 2 ? scaleRGB(wrap, 0.75) : wrap;
        mb.ellipsoid(v3(lo.x, y, lo.z), r, 0.013 * sz, r, 3, 8, { color: col, skin: skLantern });
      }
      // Kohle-Glut im Kopf
      const ty = lo.y + yw + 0.068 * sz;
      mb.ellipsoid(v3(lo.x, ty, lo.z), 0.021 * sz, 0.012 * sz, 0.021 * sz, 3, 8, { group: G_GLOW, color: [0.62, 0.09, 0.012], skin: skLantern });
      // Flamme: spitz zulaufende Zungen mit Farbverlauf (unten hellgelb → oben tieforange)
      const fb = ty + 0.004 * sz;
      const X = v3(1, 0, 0);
      const Zv = v3(0, 0, 1);
      const grad = (cols: RGB[]) => (i: number, _j: number, _x: number, _y: number, _z: number, out: RGB) => {
        const c = cols[Math.min(cols.length - 1, i)];
        out[0] = c[0];
        out[1] = c[1];
        out[2] = c[2];
      };
      const tongue = (dx: number, dz: number, h: number, r: number, lean: number) => {
        mb.tube(
          [
            { c: v3(lo.x + dx, fb, lo.z + dz), u: X, v: Zv, ru: 0, rv: 0 },
            { c: v3(lo.x + dx, fb + 0.004 * sz, lo.z + dz), u: X, v: Zv, ru: r * 0.85, rv: r * 0.85 },
            { c: v3(lo.x + dx * 1.2, fb + h * 0.32, lo.z + dz * 1.2), u: X, v: Zv, ru: r, rv: r },
            { c: v3(lo.x + dx * 1.1 + lean * 0.5, fb + h * 0.66, lo.z + dz * 1.1), u: X, v: Zv, ru: r * 0.55, rv: r * 0.55 },
            { c: v3(lo.x + dx + lean, fb + h, lo.z + dz), u: X, v: Zv, ru: 0, rv: 0 },
          ],
          7,
          { group: G_GLOW, skin: skLantern, color: grad([[1, 0.78, 0.3], [1, 0.62, 0.14], [1, 0.36, 0.04], [0.95, 0.2, 0.015], [0.8, 0.1, 0.01]]) },
        );
      };
      tongue(0, 0, 0.15 * sz, 0.028 * sz, 0.012 * sz);
      for (let q = 0; q < 3; q++) {
        const a = (q / 3) * PI * 2 + 0.4;
        tongue(Math.sin(a) * 0.016 * sz, Math.cos(a) * 0.016 * sz, (0.08 + q * 0.012) * sz, 0.014 * sz, Math.sin(a) * 0.012 * sz);
      }
      void pitch;
      const fy = fb + 0.05 * sz;
      info.flame = v3(0, fy - lo.y, 0);
      break;
    }
    case 'book': {
      const c = v3(o.x + 0.012 * ws, o.y - 0.02 * ws, o.z + 0.035 * ws);
      buildBookClosed(mb, c, ws, it.c1, it.c2, sk);
      break;
    }
    case '_none':
      break;
    case 'lute':
      buildLute(mb, it, bs);
      break;
  }
  mb.surface = prevSurf;
  return info;
}

function buildBookClosed(mb: MeshBuilder, c: THREE.Vector3, ws: number, cover: RGB, metal: RGB, sk: SkinW): void {
  const prev = mb.surface;
  mb.surface = SURF.leather;
  if (mb.detail < 2) {
    mb.box(c, 0.042 * ws, 0.19 * ws, 0.14 * ws, { color: cover, skin: sk });
    mb.surface = SURF.cloth;
    mb.box(c.clone().add(v3(0, 0, 0.004 * ws)), 0.034 * ws, 0.18 * ws, 0.14 * ws, { color: rgb('#e8dcc0'), skin: sk });
    mb.surface = SURF.metal;
    mb.box(c.clone().add(v3(0.022 * ws, 0, 0)), 0.003 * ws, 0.05 * ws, 0.05 * ws, { group: G_METAL, color: metal, skin: sk });
    mb.box(c.clone().add(v3(-0.022 * ws, 0, 0)), 0.003 * ws, 0.05 * ws, 0.05 * ws, { group: G_METAL, color: metal, skin: sk });
    mb.surface = prev;
    return;
  }
  // Fein: zwei Deckel, gerundeter Rücken (−z), Buchblock mit Seitenlinien, Eckbeschläge, Schließe
  const T = 0.042 * ws, Hh = 0.19 * ws, D = 0.14 * ws, ct = 0.0045 * ws;
  for (const sx of [1, -1]) mb.box(c.clone().add(v3(sx * (T / 2 - ct / 2), 0, 0)), ct, Hh, D, { color: cover, skin: sk });
  mb.sweep([c.clone().add(v3(0, -Hh / 2, -D / 2)), c.clone().add(v3(0, Hh / 2, -D / 2))], [[T / 2, T * 0.3]], 8, { color: scaleRGB(cover, 0.85), skin: sk, up: v3(1, 0, 0), capStart: true, capEnd: true });
  for (const k of [-0.32, 0, 0.32]) {
    mb.sweep([c.clone().add(v3(-T * 0.52, Hh * k, -D / 2)), c.clone().add(v3(T * 0.52, Hh * k, -D / 2))], [[0.004 * ws, 0.004 * ws]], 4, { color: scaleRGB(cover, 0.7), skin: sk });
  }
  mb.surface = SURF.cloth;
  mb.box(c.clone().add(v3(0, 0, 0.004 * ws)), T - ct * 2.2, Hh * 0.95, D * 0.97, {
    color: rgb('#e8dcc0'),
    skin: sk,
  });
  for (let k = -2; k <= 2; k++) mb.box(c.clone().add(v3(k * (T - ct * 2.2) * 0.16, 0, 0.004 * ws + D * 0.486)), 0.0006 * ws, Hh * 0.94, 0.001 * ws, { color: rgb('#bcae90'), skin: sk });
  mb.surface = SURF.metal;
  for (const sx of [1, -1]) {
    for (const sy of [1, -1]) mb.box(c.clone().add(v3(sx * (T / 2 + 0.0005 * ws), sy * (Hh / 2 - 0.012 * ws), D / 2 - 0.012 * ws)), 0.002 * ws, 0.026 * ws, 0.026 * ws, { group: G_METAL, color: metal, skin: sk });
  }
  mb.surface = SURF.leather;
  mb.sweep([c.clone().add(v3(T / 2 + 0.001 * ws, 0, D * 0.2)), c.clone().add(v3(T / 2 + 0.002 * ws, 0, D / 2 + 0.003 * ws)), c.clone().add(v3(-T / 2 - 0.002 * ws, 0, D / 2 + 0.003 * ws)), c.clone().add(v3(-T / 2 - 0.001 * ws, 0, D * 0.2))], [[0.0018 * ws, 0.012 * ws]], 3, { color: scaleRGB(cover, 0.75), skin: sk, up: v3(0, 1, 0) });
  mb.surface = SURF.metal;
  mb.box(c.clone().add(v3(T / 2 + 0.003 * ws, 0, D * 0.3)), 0.003 * ws, 0.018 * ws, 0.014 * ws, { group: G_METAL, color: metal, skin: sk });
  mb.surface = prev;
}

// ───────────────────────────── temporäre Requisiten ─────────────────────────────

export type TempPropKind = 'broom' | 'mug' | 'hammer' | 'ladle' | 'hoe' | 'rod' | 'book_open' | 'arrow' | 'potion' | 'vial';

const DEFAULT_PART = (kind: string, c1: string, c2: string, c3 = '#808080'): VisualPart => ({ id: 'tmp_' + kind, kind, c1: rgb(c1), c2: rgb(c2), c3: rgb(c3), length: 1 });

/**
 * Temporäre Requisiten (Tätigkeiten, Kampf). detail: Detailstufe (Standard Fein – die Requisiten sind einzelne, je Art
 * geteilte Netze und erscheinen meist nahe der Kamera; ferne Figuren können Mittel/Fern anfordern).
 */
export function buildTempProp(kind: TempPropKind, bs: BodySpec, detail: 0 | 1 | 2 = 2): { geo: THREE.BufferGeometry; info: ItemBuildInfo } {
  const mb = new MeshBuilder();
  mb.detail = detail;
  const fine = detail === 2;
  const o = v3(0, 0, 0);
  const sk = skin1(0);
  const ws = Math.pow(bs.s, 0.6);
  let info: ItemBuildInfo = {};
  switch (kind) {
    case 'broom': {
      const sz = Math.min(1, Math.pow(bs.s, 0.75));
      mb.surface = SURF.wood;
      cyl(mb, o, -0.1 * sz, 1.0 * sz, 0.015 * ws, 0.015 * ws, rgb('#8a6a42'), sk);
      const b0 = 1.0 * sz;
      mb.surface = SURF.hair;
      const straw = rgb('#c8a860');
      mb.tube(
        [
          { c: v3(0, b0 - 0.04 * sz, 0), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: 0.02 * ws, rv: 0.02 * ws },
          { c: v3(0, b0, 0), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: 0.035 * ws, rv: 0.03 * ws },
          ...(fine ? [{ c: v3(0, b0 + 0.06 * sz, 0), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: 0.052 * ws, rv: 0.04 * ws }] : []),
          { c: v3(0, b0 + 0.12 * sz, 0), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: 0.07 * ws, rv: 0.045 * ws },
          ...(fine ? [{ c: v3(0, b0 + 0.19 * sz, 0), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: 0.092 * ws, rv: 0.049 * ws }] : []),
          { c: v3(0, b0 + 0.26 * sz, 0), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: 0.11 * ws, rv: 0.05 * ws },
          { c: v3(0, b0 + 0.27 * sz, 0), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: 0, rv: 0 },
        ],
        fine ? 24 : 10,
        {
          // Fein: Halme als feine Streifen
          color: fine
            ? (_i, j, _x, _y, _z, out) => {
                const f = 0.82 + 0.3 * hash3(j * 1.7, 3, 5);
                out[0] = straw[0] * f;
                out[1] = straw[1] * f;
                out[2] = straw[2] * f;
              }
            : straw,
          skin: sk,
          jitter: 0.15,
        },
      );
      mb.surface = SURF.cloth;
      cyl(mb, v3(0, b0 + 0.02 * sz, 0), 0, 0.03 * sz, 0.041 * ws, 0.045 * ws, rgb('#6a4a2a'), sk);
      if (fine) {
        // zweite Bindung und einzelne abstehende Halme
        cyl(mb, v3(0, b0 + 0.09 * sz, 0), 0, 0.012 * sz, 0.061 * ws, 0.063 * ws, rgb('#5a3a22'), sk);
        mb.surface = SURF.hair;
        for (let q = 0; q < 10; q++) {
          const a = (q / 10) * PI * 2 + 0.3;
          const p0 = v3(Math.cos(a) * 0.08 * ws, b0 + 0.16 * sz, Math.sin(a) * 0.04 * ws);
          mb.sweep([p0, p0.clone().add(v3(Math.cos(a) * 0.03 * ws, 0.13 * sz, Math.sin(a) * 0.012 * ws))], [[0.002 * ws, 0.002 * ws], [0.0008 * ws, 0.0008 * ws]], 3, { color: scaleRGB(straw, 0.9), skin: sk });
        }
      }
      break;
    }
    case 'mug': {
      const r = 0.038 * ws, h = 0.11 * ws;
      const c = v3(0, -h * 0.45, 0.055 * ws);
      mb.surface = SURF.wood;
      const wood = rgb('#7a5434');
      // Holzkrug aus Dauben (Fein: Fugen, leicht bauchig), Schaum oben
      mb.tube(
        [
          { c: c.clone(), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: 0, rv: 0, col: wood },
          { c: c.clone(), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: r, rv: r, col: wood },
          ...(fine ? [{ c: c.clone().add(v3(0, h * 0.5, 0)), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: r * 1.03, rv: r * 1.03, col: wood }] : []),
          { c: c.clone().add(v3(0, h, 0)), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: r * 0.95, rv: r * 0.95, col: rgb('#5a3a22') },
          { c: c.clone().add(v3(0, h, 0)), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: r * 0.82, rv: r * 0.82, col: rgb('#f0e8d0') },
          { c: c.clone().add(v3(0, h - 0.01 * ws, 0)), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: 0, rv: 0, col: rgb('#f0e8d0') },
        ],
        fine ? 16 : 10,
        {
          skin: sk,
          color: fine
            ? (i, j, _x, y, _z, out) => {
                const top = y > c.y + h - 0.002 * ws && i >= 3;
                const base = top ? rgb('#f0e8d0') : wood;
                const f = top ? 1 : (j % 2 ? 0.86 : 1) * (0.92 + 0.12 * hash3(j * 3.1, 1, 1));
                out[0] = base[0] * f;
                out[1] = base[1] * f;
                out[2] = base[2] * f;
              }
            : undefined,
          jitter: 0.05,
        },
      );
      // Reifen
      mb.surface = SURF.metal;
      for (const t of [0.2, 0.8]) cyl(mb, c.clone().add(v3(0, h * t, 0)), 0, 0.01 * ws, r * 1.04, r * 1.03, rgb('#7a7a7a'), sk, G_METAL, 10);
      // Henkel
      mb.surface = SURF.wood;
      const pts = bezier(c.clone().add(v3(0, h * 0.8, -r)), v3(0, c.y + h * 0.5, c.z - r - 0.04 * ws), c.clone().add(v3(0, h * 0.2, -r)), fine ? 8 : 5);
      mb.sweep(pts, [[0.008 * ws, 0.006 * ws]], fine ? 8 : 5, { color: rgb('#6a4a2a'), skin: sk });
      if (fine) {
        // Schaumkrone über dem Rand
        mb.surface = SURF.cloth;
        mb.ellipsoid(c.clone().add(v3(0, h + 0.002 * ws, 0)), r * 0.86, 0.012 * ws, r * 0.86, 4, 12, { color: rgb('#f4eedc'), skin: sk, jitter: 0.06 });
      }
      break;
    }
    case 'hammer':
      info = buildMainItem(mb, DEFAULT_PART('hammer', '#5a5a60', '#6a4a2a'), bs, o, sk);
      break;
    case 'ladle':
      info = buildMainItem(mb, DEFAULT_PART('ladle', '#a8844a', '#7a5a3a'), bs, o, sk);
      break;
    case 'hoe':
      info = buildMainItem(mb, DEFAULT_PART('hoe', '#8a8a8a', '#7a5a3a'), bs, o, sk);
      break;
    case 'rod':
      info = buildMainItem(mb, DEFAULT_PART('fishing_rod', '#a8844a', '#d8d8d8'), bs, o, sk);
      break;
    case 'arrow':
      buildArrowProp(mb, ws, sk);
      break;
    case 'potion':
    case 'vial':
      buildFlaskProp(mb, ws, sk, kind);
      break;
    case 'book_open': {
      const w = 0.13 * ws, h = 0.19 * ws;
      for (const side of [1, -1]) {
        mb.grid(
          2,
          5,
          false,
          (i, j, out) => {
            const u = j / 4;
            const a = side * (0.25 + u * 0.0);
            out.set(side * u * w * Math.cos(a), u * w * Math.sin(Math.abs(a)) * 0.5 + Math.sin(u * PI) * 0.012 * ws + 0.008 * ws, (i - 0.5) * h);
          },
          { color: rgb('#efe6d0'), skin: sk },
        );
        mb.box(v3(side * w * 0.5, 0, 0), w * 1.04, 0.006 * ws, h * 1.04, { color: rgb('#5a2a2a'), skin: sk });
      }
      // Textzeilen
      for (const side of [1, -1]) {
        for (let q = 0; q < 6; q++) {
          mb.box(v3(side * w * 0.5, 0.018 * ws, (q - 2.5) * h * 0.13), w * 0.7, 0.001 * ws, 0.006 * ws, { color: rgb('#6a5a4a'), skin: sk });
        }
      }
      break;
    }
  }
  return { geo: mb.build(), info };
}
