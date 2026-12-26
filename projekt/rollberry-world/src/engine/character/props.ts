import * as THREE from 'three';
import { G_GLOW, G_MATTE, G_METAL, MeshBuilder, SURF, bezier, hash3, mix, rgb, scaleRGB, skin1, v3, type ColorFn, type RGB, type SkinW } from './meshBuilder';
import type { BodySpec } from './proportions';
import type { VisualPart } from './outfit';
import { boundGrip, ferrule, lathe, relief } from './forge';
import { measureGrip } from './hands_grip';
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
  /** halber Durchmesser an der Griffstelle (hands_grip.ts) */
  grip?: number;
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

/** Nieten/Keile auf einer Metallfläche (Fein) */
function rivetsAt(mb: MeshBuilder, pts: THREE.Vector3[], n: THREE.Vector3, r: number, col: RGB, sk: SkinW): void {
  if (mb.detail < 2) return;
  const prev = mb.surface;
  mb.surface = SURF.metal;
  for (const p of pts) lathe(mb, p, [[r, -r * 0.1], [r * 0.72, r * 0.42], [0, r * 0.6]], 6, col, sk, G_METAL, n);
  mb.surface = prev;
}

export function buildMainItem(mb: MeshBuilder, it: VisualPart, bs: BodySpec, o: THREE.Vector3, sk: SkinW): ItemBuildInfo {
  const from = mb.idx.map((l) => l.length);
  const info = buildMainItemInner(mb, it, bs, o, sk);
  info.grip = measureGrip(mb.pos, mb.idx, o, 1, from);
  return info;
}

function buildMainItemInner(mb: MeshBuilder, it: VisualPart, bs: BodySpec, o: THREE.Vector3, sk: SkinW): ItemBuildInfo {
  const ws = Math.pow(bs.s, 0.6);
  const info: ItemBuildInfo = {};
  const fine = mb.detail === 2;
  const prevSurf = mb.surface;
  const W = () => (mb.surface = SURF.wood);
  const M = () => (mb.surface = SURF.metal);
  switch (it.kind) {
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

/**
 * Gegenstand der linken Hand (Griff bei o). `lean` neigt Schilde mit dem Unterarm nach außen, damit er hinter dem
 * Schild bleibt; Schilde an der Wand und im Ständer stehen gerade (0).
 */
export function buildOffItem(mb: MeshBuilder, it: VisualPart, bs: BodySpec, o: THREE.Vector3, sk: SkinW, skLantern: SkinW, lean = 0.24): ItemBuildInfo {
  const first = mb.pos.length, from = mb.idx.map((l) => l.length);
  const info = buildOffItemInner(mb, it, bs, o, sk, skLantern);
  info.grip = measureGrip(mb.pos, mb.idx, o, 1, from);
  if (lean && it.kind.startsWith('shield')) for (let i = first; i < mb.pos.length; i += 3) {
    mb.pos[i] += (mb.pos[i + 1] - o.y) * lean;
    const nx = mb.nrm[i], ny = mb.nrm[i + 1] - nx * lean, l = Math.hypot(nx, ny, mb.nrm[i + 2]) || 1;
    mb.nrm[i] = nx / l;
    mb.nrm[i + 1] = ny / l;
    mb.nrm[i + 2] /= l;
  }
  return info;
}

/** Schildfessel: Griffholz durch die Faust (Griffpunkt o), an beiden Enden zum Schildbrett (x = back) abgekröpft */
function shieldHandle(mb: MeshBuilder, o: THREE.Vector3, back: number, half: number, ws: number, sk: SkinW): void {
  const prev = mb.surface, fine = mb.detail === 2, g = 0.052 * ws;
  mb.surface = SURF.wood;
  const pt = (x: number, z: number): THREE.Vector3 => v3(o.x + (back - o.x) * x, o.y, o.z + z);
  // eine Hälfte des Bügels: Lage, Dicke; die mittlere Stufe lässt die Zwischenstellen aus
  const arm: [number, number, number, number][] = [[0.96, half, 0.006, 0.012], [0.9, g * 1.75, 0.008, 0.013], [0.12, g * 1.12, 0.0105, 0.0125], [0, g * 0.8, 0.0112, 0.0118]];
  const side = fine ? arm : [arm[1]];
  const all = [...side.map(([x, z, a, b]) => [x, -z, a, b]), [-0.04, 0, 0.0118, 0.0118], ...side.slice().reverse()];
  mb.sweep(all.map(([x, z]) => pt(x, z)), all.map(([, , a, b]) => [a * ws, b * ws] as [number, number]), fine ? 10 : 3, { color: rgb('#4a3020'), skin: sk, up: v3(1, 0, 0), capStart: fine, capEnd: fine });
  mb.surface = prev;
}

function buildOffItemInner(mb: MeshBuilder, it: VisualPart, bs: BodySpec, o: THREE.Vector3, sk: SkinW, skLantern: SkinW): ItemBuildInfo {
  const ws = Math.pow(bs.s, 0.6);
  const info: ItemBuildInfo = {};
  const side = 1; // linke Hand → +X außen
  const d = mb.detail;
  const fine = d === 2;
  const prevSurf = mb.surface;
  switch (it.kind) {
    case 'shield_round': {
      const R = 0.29 * ws, c = v3(o.x + side * 0.05 * ws, o.y + 0.02 * ws, o.z), th = 0.02 * ws, X = v3(side, 0, 0);
      const dome = (r: number): number => (1 - (r / R) ** 2) * 0.03 * ws;
      const n = d === 0 ? 4 : fine ? 11 : 6, plank = R / 3.5;
      // Vier Felder in zwei Farben, dazwischen und als Ring ein Zierband; Fein mit Brettfugen
      const paint = (col: RGB): RGB | ColorFn => (!fine ? col : (_i, _j, _x, y, z, out) => {
        const f = (0.97 + 0.05 * hash3(Math.round(y * 30), Math.round(z * 30), 2)) * (1.02 - 0.14 * (Math.hypot(y - c.y, z - c.z) / R) ** 3);
        for (let k = 0; k < 3; k++) out[k] = col[k] * f;
      });
      const patch = (r0: number, r1: number, a0: number, a1: number, rows: number, cols: number, col: RGB, lift = 0): void => mb.grid(rows + 1, cols + 1, false, (i, j2, out) => {
        const r = r0 + ((r1 - r0) * i) / rows, a = a0 + ((a1 - a0) * j2) / cols;
        out.set(c.x + side * (th / 2 + dome(r) + lift), c.y + Math.cos(a) * r, c.z + Math.sin(a) * r);
      }, { skin: sk, facing: X, color: paint(col) });
      mb.surface = SURF.wood;
      const band = 0.055 / 0.29, bandCol = mix(it.c2, [1, 0.93, 0.78], 0.2);
      for (let q = 0; q < 4; q++) {
        const a0 = (q * PI) / 2;
        patch(0.06 * ws, R, a0, a0 + PI / 2, d === 0 ? 1 : fine ? 6 : 2, n, q % 2 ? it.c2 : it.c1);
        if (d > 0) patch(R * (0.985 - band), R * 0.985, a0, a0 + PI / 2, fine ? 3 : 1, n, q % 2 ? it.c1 : bandCol, 0.0012 * ws);
      }
      if (fine) for (let q = -3; q < 3; q++) {
        // Fugen zwischen den Brettern
        const z = (q + 0.5) * plank, L = Math.sqrt(R * R - z * z) * 0.97, y0 = Math.abs(z) < 0.075 * ws ? Math.sqrt((0.075 * ws) ** 2 - z * z) : 0;
        for (const sy of [1, -1]) mb.grid(9, 2, false, (i, j2, out) => { const y = sy * (y0 + ((L - y0) * i) / 8); out.set(c.x + side * (th / 2 + dome(Math.hypot(y, z)) + 0.0017 * ws), c.y + y, c.z + z + (j2 - 0.5) * 0.0022 * ws); }, { skin: sk, facing: X, color: rgb('#3a2417') });
      }
      // Rückseite mit Griffstange, Querleisten und Armriemen
      mb.grid(2, n * 4, true, (i, j2, out) => { const a = (j2 / (n * 4)) * PI * 2; out.set(c.x - side * th / 2, c.y + Math.cos(a) * R * i, c.z + Math.sin(a) * R * i); }, { color: rgb('#6a4a2e'), skin: sk, facing: v3(-side, 0, 0) });
      if (d > 0) {
        shieldHandle(mb, o, c.x - side * th / 2, R * 0.82, ws, sk);
        mb.surface = SURF.leather;
        mb.sweep([v3(c.x - side * th / 2, c.y + 0.12 * ws, c.z - 0.1 * ws), v3(c.x - side * (th / 2 + 0.03 * ws), c.y + 0.12 * ws, c.z), v3(c.x - side * th / 2, c.y + 0.12 * ws, c.z + 0.1 * ws)], [[0.003 * ws, 0.017 * ws]], 4, { color: rgb('#3a2414'), skin: sk, up: v3(1, 0, 0) });
      }
      // Eisenrand mit Klammern, getriebener Buckel mit Flansch
      mb.surface = SURF.metal;
      const rim: THREE.Vector3[] = [], rimN = d === 0 ? 14 : fine ? 44 : 22;
      for (let q = 0; q <= rimN; q++) { const a = (q / rimN) * PI * 2; rim.push(v3(c.x, c.y + Math.cos(a) * R, c.z + Math.sin(a) * R)); }
      mb.sweep(rim, [[0.0165 * ws, 0.0095 * ws]], fine ? 7 : 4, { group: G_METAL, color: it.c3, skin: sk, up: v3(1, 0, 0), n: 2.8 });
      const boss: [number, number][] = [[0.079, -0.002], [0.079, 0.0035], [0.064, 0.005], [0.06, 0.009], [0.055, 0.024], [0.043, 0.0375], [0.024, 0.0455], [0.011, 0.0475], [0.009, 0.053], [0, 0.057]];
      lathe(mb, v3(c.x + side * (th / 2 + dome(0.07 * ws)), c.y, c.z), (fine ? boss : boss.filter((_, i) => i % 3 === 0)).map(([r, y]) => [r * ws, y * ws] as [number, number]), d === 0 ? 7 : fine ? 20 : 11, it.c3, sk, G_METAL, X);
      if (fine) {
        const rv: THREE.Vector3[] = [], hi = mix(it.c3, [1, 1, 1], 0.2);
        for (let q = 0; q < 8; q++) { const a = (q / 8) * PI * 2 + 0.2; rv.push(v3(c.x + side * (th / 2 + dome(0.07 * ws) + 0.0052 * ws), c.y + Math.cos(a) * 0.0715 * ws, c.z + Math.sin(a) * 0.0715 * ws)); }
        for (let q = 0; q < 16; q++) { const a = ((q + 0.5) / 16) * PI * 2, r = R * (0.985 - band / 2); rv.push(v3(c.x + side * (th / 2 + dome(r) + 0.0022 * ws), c.y + Math.cos(a) * r, c.z + Math.sin(a) * r)); }
        rivetsAt(mb, rv, X, 0.0056 * ws, hi, sk);
        for (let q = 0; q < 8; q++) { const a = (q / 8) * PI * 2, D3 = v3(0, Math.cos(a), Math.sin(a)); mb.sweep([c.clone().addScaledVector(D3, R - 0.034 * ws).add(v3(side * (th / 2 + dome(R - 0.034 * ws) + 0.002 * ws), 0, 0)), c.clone().addScaledVector(D3, R - 0.006 * ws).add(v3(side * 0.0165 * ws, 0, 0)), c.clone().addScaledVector(D3, R + 0.0105 * ws)], [[0.0022 * ws, 0.011 * ws], [0.0022 * ws, 0.011 * ws], [0.002 * ws, 0.01 * ws]], 5, { group: G_METAL, color: scaleRGB(it.c3, 0.82), skin: sk, up: X, capStart: true }); }
      }
      break;
    }
    case 'shield_heater': {
      const Wd = 0.25 * ws, Hh = 0.62 * ws, c = v3(o.x + side * 0.05 * ws, o.y + 0.1 * ws, o.z), X = v3(side, 0, 0);
      const widthAt = (v: number): number => (v < 0.34 ? 1 : Math.max(0, 1 - ((v - 0.34) / 0.66) ** 2.1));
      const yAt = (v: number): number => Hh * 0.38 - v * Hh;
      const front = (z: number, y: number): number => 0.012 * ws + (1 - (z / Wd) ** 2) * 0.034 * ws + (y - 0) * 0;
      const P = (u: number, v: number, f: number, out: THREE.Vector3): THREE.Vector3 => {
        const z = u * Wd * widthAt(v), top = v === 0 ? (1 - Math.abs(u)) * 0.012 * ws : 0;
        return out.set(c.x + side * (f > 0 ? front(z, 0) * f : f * 0.012 * ws + (1 - (z / Wd) ** 2) * 0.026 * ws), c.y + yAt(v) + top, c.z + z);
      };
      const hr = d === 0 ? 5 : fine ? 18 : 8, hc = d === 0 ? 5 : fine ? 13 : 6;
      mb.surface = SURF.leather;
      mb.grid(hr, hc, false, (i, j, out) => void P((j / (hc - 1)) * 2 - 1, i / (hr - 1), 1, out), {
        skin: sk, facing: X,
        color: fine ? (_i, _j, _x, y, z, out) => { const e = Math.max(Math.abs(z - c.z) / Wd, Math.max(0, (c.y - y) / (Hh * 0.62))), f = (0.97 + 0.04 * hash3(Math.round(y * 40), Math.round(z * 40), 1)) * (1.04 - 0.2 * e * e); for (let k = 0; k < 3; k++) out[k] = it.c1[k] * f; } : it.c1,
      });
      mb.surface = SURF.wood;
      const hb = d === 0 ? 4 : fine ? 8 : 3;
      mb.grid(hb, hb, false, (i, j, out) => void P((j / (hb - 1)) * 2 - 1, i / (hb - 1), -1, out), { color: rgb('#5a4028'), skin: sk, facing: v3(-side, 0, 0) });
      if (fine) {
        mb.surface = SURF.leather;
        mb.sweep([v3(c.x, c.y + 0.06 * ws, c.z - 0.11 * ws), v3(c.x - side * 0.03 * ws, c.y + 0.06 * ws, c.z), v3(c.x, c.y + 0.06 * ws, c.z + 0.11 * ws)], [[0.003 * ws, 0.016 * ws]], 5, { color: rgb('#3a2414'), skin: sk, up: X });
      }
      if (d > 0) shieldHandle(mb, o, c.x + side * 0.008 * ws, Wd * 0.72, ws, sk);
      // Wappen: Eiche mit gebuckelter Krone, Stamm und Wurzeln – erhaben
      if (d > 0) {
        mb.surface = SURF.trim;
        const surf = (z: number, _y: number): number => front(z, 0) + 0.0004 * ws, m = fine ? 42 : 11, crown: [number, number][] = [];
        for (let q = 0; q < m; q++) { const a = (q / m) * PI * 2, lobe = 1 + 0.13 * Math.abs(Math.sin(a * 3.5 + 0.3)) ** 0.6 - 0.06; crown.push([Math.sin(a) * 0.128 * ws * lobe, Math.cos(a) * 0.1 * ws * lobe]); }
        relief(mb, v3(c.x, c.y + 0.075 * ws, c.z), side, crown, 0.0075 * ws, surf, it.c2, sk);
        const trunk: [number, number][] = ([[0, 0.075], [0.014, 0.07], [0.016, 0.02], [0.021, -0.028], [0.034, -0.05], [0.062, -0.066], [0.06, -0.075], [0.03, -0.07], [0.012, -0.062], [0, -0.084], [-0.012, -0.062], [-0.03, -0.07], [-0.06, -0.075], [-0.062, -0.066], [-0.034, -0.05], [-0.021, -0.028], [-0.016, 0.02], [-0.014, 0.07]] as [number, number][]).filter((_, q) => fine || ![1, 2, 7, 11, 16, 17].includes(q)).map(([z, y]) => [z * ws, y * ws]);
        relief(mb, v3(c.x, c.y - 0.05 * ws, c.z), side, trunk, 0.007 * ws, surf, it.c2, sk);
        if (fine) for (const [z, y, r] of [[0, 0.115, 0.042], [-0.062, 0.095, 0.037], [0.062, 0.097, 0.037], [-0.034, 0.055, 0.04], [0.036, 0.052, 0.04], [0.088, 0.058, 0.03], [-0.088, 0.058, 0.03], [0.002, 0.08, 0.03]]) {
          // Laubballen in der Krone
          const ball: [number, number][] = [];
          for (let q = 0; q < 18; q++) { const a = (q / 18) * PI * 2, l = 1 + 0.1 * Math.abs(Math.sin(a * 3 + z * 40)); ball.push([Math.sin(a) * r * ws * l, Math.cos(a) * r * 0.86 * ws * l]); }
          relief(mb, v3(c.x + side * 0.0052 * ws, c.y + y * ws, c.z + z * ws), side, ball, 0.0062 * ws, (q) => front(z * ws + q, 0), it.c2, sk);
        }
      }
      // Rand umlaufend, innen eine schmale Zierleiste
      mb.surface = SURF.metal;
      const edge = (k: number, f: number, m: number): THREE.Vector3[] => {
        const pts: THREE.Vector3[] = [], q0 = Math.max(3, m >> 2);
        for (let q = 0; q <= q0; q++) pts.push(P(-1 + (2 * q) / q0, 0, f, new THREE.Vector3()));
        for (let q = 1; q <= m; q++) pts.push(P(1, 1 - (1 - q / m) ** 1.35, f, new THREE.Vector3()));
        for (let q = 1; q <= m; q++) pts.push(P(-1, 1 - (q / m) ** 1.35, f, new THREE.Vector3()));
        const mid = v3(0, c.y + yAt(0.4), c.z);
        for (const p of pts) { if (k < 1) { p.y = mid.y + (p.y - mid.y) * k; p.z = mid.z + (p.z - mid.z) * k; p.x = c.x + side * (front(p.z - c.z, 0) + (fine ? 0.0016 : 0.003) * ws); } }
        return pts;
      };
      mb.sweep(edge(1, 0.45, d === 0 ? 4 : fine ? 16 : 6), [[0.015 * ws, 0.0095 * ws]], fine ? 7 : 4, { group: G_METAL, color: it.c3, skin: sk, up: X, n: 2.6 });
      if (d > 0) mb.sweep(edge(0.875, 1, fine ? 14 : 6), [[0.0022 * ws, 0.0058 * ws]], fine ? 4 : 3, { color: it.c2, skin: sk, up: X });
      if (fine) {
        const rv = edge(0.94, 1, 9).filter((_, i) => i % 2 === 0).map((p) => p.add(v3(side * 0.001 * ws, 0, 0)));
        rivetsAt(mb, rv, X, 0.0052 * ws, mix(it.c3, [1, 1, 1], 0.2), sk);
      }
      break;
    }
    case 'lantern': {
      mb.surface = SURF.metal;
      const sz = Math.pow(bs.s, 0.5);
      const lo = o.clone();
      const top = -0.06 * sz;
      // Bügel
      const loop: THREE.Vector3[] = [];
      const ln = fine ? 16 : 8;
      for (let q = 0; q <= ln; q++) {
        const a = (q / ln) * PI;
        loop.push(v3(lo.x, lo.y + top + Math.sin(a) * 0.06 * sz, lo.z + Math.cos(a) * 0.035 * sz));
      }
      mb.sweep(loop, [[0.0036 * sz, 0.0036 * sz]], fine ? 7 : 4, { group: G_METAL, color: it.c1, skin: skLantern });
      const capY = lo.y + top, g0 = capY - 0.034 * sz, g1 = g0 - 0.12 * sz, seg = d === 0 ? 6 : fine ? 18 : 9, dark = scaleRGB(it.c1, 0.72), hi = mix(it.c1, [1, 1, 1], 0.18);
      const turned = (prof: [number, number][], col: RGB | ColorFn, group = G_METAL): void => lathe(mb, lo, prof.map(([r, y]) => [r * sz, y - lo.y] as [number, number]), seg, col, skLantern, group);
      // Dach: geschweifte Haube mit Luftkranz, Traufe überstehend
      const Y = (k: number): number => capY + k * sz;
      turned(fine ? [[0, Y(0.016)], [0.008, Y(0.015)], [0.0095, Y(0.009)], [0.0065, Y(0.005)], [0.0175, Y(0.002)], [0.019, Y(-0.001)], [0.0165, Y(-0.004)], [0.0165, Y(-0.0105)], [0.022, Y(-0.013)], [0.03, Y(-0.0175)], [0.042, Y(-0.0245)], [0.054, Y(-0.0285)], [0.0555, Y(-0.0315)], [0.052, Y(-0.034)], [0.037, Y(-0.0345)]] : [[0, Y(0.014)], [0.0095, Y(0.009)], [0.019, Y(0.0)], [0.0165, Y(-0.009)], [0.035, Y(-0.021)], [0.055, Y(-0.03)], [0.036, Y(-0.0345)]],
        (i2, j2, _x, _y, _z, out) => { const v = fine && i2 >= 6 && i2 <= 7 && j2 % 3 === 0 ? 0.25 : i2 === (fine ? 12 : 5) ? 1.15 : 0.95; for (let k = 0; k < 3; k++) out[k] = Math.min(1, it.c1[k] * v); });
      // Glas, leicht gebaucht, unten heller
      turned([0, 0.2, 0.5, 0.8, 1].map((t) => [0.035 + 0.0065 * Math.sin(t * PI), g1 + (g0 - g1) * t] as [number, number]), (i2, _j, _x, _y, _z, out) => { const k = [0.62, 0.72, 0.6, 0.45, 0.34][i2]; for (let q = 0; q < 3; q++) out[q] = it.c2[q] * k; }, G_GLOW);
      // Streben, Ringe, Boden mit Füßchen
      const posts = d === 0 ? 4 : 6;
      for (let q = 0; q < posts; q++) {
        const a = (q / posts) * PI * 2 + PI / 6, m = fine ? 6 : 2, pts: THREE.Vector3[] = [];
        for (let k = 0; k <= m; k++) { const t = k / m, r = (0.0375 + 0.0068 * Math.sin(t * PI)) * sz; pts.push(v3(lo.x + Math.sin(a) * r, g1 + (g0 - g1) * t, lo.z + Math.cos(a) * r)); }
        mb.sweep(pts, [[0.0028 * sz, 0.0028 * sz]], fine ? 5 : 3, { group: G_METAL, color: it.c1, skin: skLantern });
      }
      if (fine) for (const t of [0.34, 0.68]) { const r = (0.0375 + 0.0068 * Math.sin(t * PI)) * sz, ring: THREE.Vector3[] = []; for (let q = 0; q <= 24; q++) { const a = (q / 24) * PI * 2; ring.push(v3(lo.x + Math.cos(a) * r, g1 + (g0 - g1) * t, lo.z + Math.sin(a) * r)); } mb.sweep(ring, [[0.002 * sz, 0.002 * sz]], 4, { group: G_METAL, color: it.c1, skin: skLantern }); }
      turned(fine ? [[0.036, g1 + 0.004 * sz], [0.0475, g1 + 0.0035 * sz], [0.049, g1], [0.0455, g1 - 0.004 * sz], [0.0445, g1 - 0.013 * sz], [0.05, g1 - 0.017 * sz], [0.0505, g1 - 0.021 * sz], [0.046, g1 - 0.0225 * sz], [0, g1 - 0.0225 * sz]] : [[0.036, g1 + 0.003 * sz], [0.0485, g1 + 0.001 * sz], [0.0445, g1 - 0.009 * sz], [0.0505, g1 - 0.02 * sz], [0, g1 - 0.0225 * sz]], (i2, _j, _x, _y, _z, out) => { const c3 = i2 === (fine ? 2 : 1) || i2 === (fine ? 6 : 3) ? hi : it.c1; out[0] = c3[0]; out[1] = c3[1]; out[2] = c3[2]; });
      turned([[0.036, g1 + 0.0035 * sz], [0, g1 + 0.0035 * sz]], dark);
      if (fine) for (let q = 0; q < 4; q++) { const a = (q / 4) * PI * 2 + 0.4; mb.ellipsoid(v3(lo.x + Math.sin(a) * 0.041 * sz, g1 - 0.0255 * sz, lo.z + Math.cos(a) * 0.041 * sz), 0.006 * sz, 0.005 * sz, 0.006 * sz, 5, 8, { group: G_METAL, color: it.c1, skin: skLantern }); }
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
      // Wollwickel: überlappende Stoffbahnen, nach oben verkohlt
      mb.ellipsoid(v3(lo.x, lo.y + yw + 0.018 * sz, lo.z), 0.021 * sz, 0.05 * sz, 0.021 * sz, d === 0 ? 4 : 7, fine ? 14 : 8, { color: scaleRGB(wrap, 0.3), skin: skLantern });
      boundGrip(mb, lo, yw - 0.032 * sz, yw + 0.026 * sz, 0.0225 * sz, wrap, skLantern, undefined, 0.3);
      boundGrip(mb, lo, yw + 0.024 * sz, yw + 0.056 * sz, 0.0235 * sz, scaleRGB(wrap, 0.16), skLantern, undefined, 0.22);
      if (d > 0) ferrule(mb, lo, yw - 0.05 * sz, yw - 0.032 * sz, 0.0175 * sz, rgb('#4a4640'), skLantern);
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
  // Schließe: Riemen liegt um den Schnitt, vorn mit Dorn; Mittelstück mit Buckeln auf beiden Deckeln
  const e = T / 2 + 0.0012 * ws, f = D / 2 + 0.0012 * ws;
  mb.sweep([v3(e, 0, D * 0.18), v3(e, 0, f * 0.96), v3(e * 0.9, 0, f), v3(-e * 0.9, 0, f), v3(-e, 0, f * 0.96), v3(-e, 0, D * 0.18)].map((p) => p.add(c)), [[0.0075 * ws, 0.0011 * ws]], 4, { color: scaleRGB(cover, 0.6), skin: sk, up: v3(0, 1, 0), capStart: true, capEnd: true });
  mb.surface = SURF.metal;
  mb.box(c.clone().add(v3(e, 0, D * 0.24)), 0.003 * ws, 0.02 * ws, 0.015 * ws, { group: G_METAL, color: metal, skin: sk });
  for (const sx of [1, -1]) {
    lathe(mb, c.clone().add(v3((sx * T) / 2, 0, -D * 0.06)), ([[0.0235, 0], [0.0235, 0.0012], [0.0195, 0.002], [0.0175, 0.0012], [0.009, 0.0012], [0.0075, 0.003], [0, 0.0042]] as [number, number][]).map(([r, y]) => [r * ws, y * ws]), 14, metal, sk, G_METAL, v3(sx, 0, 0));
    for (const sy of [1, -1]) mb.box(c.clone().add(v3(sx * (T / 2 + 0.0004 * ws), sy * (Hh / 2 - 0.014 * ws), -D * 0.4)), 0.0018 * ws, 0.0035 * ws, D * 0.2, { group: G_METAL, color: metal, skin: sk });
  }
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
  info.grip ??= measureGrip(mb.pos, mb.idx, o, 1);
  return { geo: mb.build(), info };
}
