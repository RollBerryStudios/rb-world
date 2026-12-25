import * as THREE from 'three';
import type { PropDef, RegionDef } from '../../data/types';
import { mulberry32 } from '../../core/math';
import { SimplexNoise } from '../../core/noise';
import type { BuildContext } from './sink';
import { Acc, P, cylGeo, mix, type PO, type V3 } from './arch/mesh';
import { localMats, type LocalMats } from './arch/mats';
import { buildRoof } from './arch/roofs';

/**
 * Teil B1 – Fernkulisse: „Burg Hohenstein“ auf einem Felsberg (castle_backdrop) und ein Ring
 * ferner Bergketten jenseits des Terrains (mountains_backdrop). Keine Kollision, keine Schatten.
 */
export function buildBackdrop(region: RegionDef, ctx: BuildContext): void {
  const lm = localMats(ctx.mats);
  const castle = region.props.find((p) => p.type === 'castle_backdrop');
  for (const p of region.props) {
    try {
      if (p.type === 'castle_backdrop') buildCastle(ctx, lm, p);
      else if (p.type === 'mountains_backdrop') buildRing(ctx, lm, region, p, castle ?? null);
    } catch (e) {
      console.error(`[backdrop] ${p.type} fehlgeschlagen`, e);
    }
  }
}

// ───────────────────────── Bergring ─────────────────────────

function buildRing(ctx: BuildContext, lm: LocalMats, region: RegionDef, p: PropDef, castle: PropDef | null): void {
  const acc = new Acc(ctx);
  acc.castDefault = false;
  acc.recvDefault = false;
  acc.auto = false; // Kulisse: immer vollständig
  const noise = new SimplexNoise(5150);
  const half = region.terrain.size / 2;
  const sc = p.scale ?? 1;
  const seg = 180;
  const rows = [
    { r: half + 50, h: 0.12 },
    { r: half + 115, h: 0.55 },
    { r: half + 175, h: 1.0 },
    { r: half + 245, h: 0.62 },
  ];
  const thC = castle ? Math.atan2(castle.pos[0] - p.pos[0], castle.pos[1] - p.pos[1]) : 99;
  const ridge = (th: number) => {
    let h = 125 + 70 * noise.fbm(Math.cos(th) * 2.2, Math.sin(th) * 2.2, 4) + 55 * Math.max(0, noise.noise2(Math.cos(th) * 5 + 9, Math.sin(th) * 5));
    let d = Math.abs(th - thC);
    d = Math.min(d, Math.PI * 2 - d);
    h *= 1 - 0.5 * Math.exp(-((d / 0.3) ** 2));
    return h * sc;
  };
  const pt = (th: number, row: number): V3 => {
    const rr = rows[row].r + noise.noise2(th * 12, row * 3.1) * 14;
    const y = row === 0 ? 20 : ridge(th) * rows[row].h + noise.noise2(th * 20, row) * 8 * row;
    return [p.pos[0] + Math.sin(th) * rr, y, p.pos[1] + Math.cos(th) * rr];
  };
  const grid: V3[][] = [];
  for (let i = 0; i <= seg; i++) {
    const th = (i / seg) * Math.PI * 2;
    grid.push(rows.map((_, r) => pt(th, r)));
  }
  // Luftperspektive: Farben zum Dunst hin verschoben (fern = bläulich, heller)
  const haze = '#9aaabb';
  const colorFor = (y: number, slope: number, n: number): string => {
    let c: string;
    if (y > 172 + n * 15) c = '#eef2f6';
    else if (y > 118 + n * 20 || slope > 0.9) c = mix('#6a7282', '#7a7c84', n * 0.5 + 0.5);
    else if (y > 70) c = mix('#4a5a56', '#58646a', n * 0.5 + 0.5);
    else c = mix('#3a4c44', '#46564e', n * 0.5 + 0.5);
    return mix(c, haze, y > 172 ? 0.2 : 0.45);
  };
  for (let i = 0; i < seg; i++) {
    for (let r = 0; r < rows.length - 1; r++) {
      const a = grid[i][r], b = grid[i + 1][r], c = grid[i + 1][r + 1], d = grid[i][r + 1];
      for (const tri of [[a, b, c], [a, c, d]] as V3[][]) {
        const y = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
        const dy = Math.max(...tri.map((q) => q[1])) - Math.min(...tri.map((q) => q[1]));
        const n = noise.noise2(i * 0.3, r * 1.7);
        // nach innen (zum Tal) zeigend
        const cx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3 - p.pos[0], cz = (tri[0][2] + tri[1][2] + tri[2][2]) / 3 - p.pos[1];
        acc.poly(lm.far, tri, { color: colorFor(y, dy / 60, n) }, undefined, [-cx * 0.2, 1, -cz * 0.2]);
      }
    }
  }
  acc.flush();
}

// ───────────────────────── Burg ─────────────────────────

function buildCastle(ctx: BuildContext, lm: LocalMats, p: PropDef): void {
  const sc = p.scale ?? 1;
  const yaw = Math.atan2(-p.pos[0], -p.pos[1]); // Front zum Tal (Ursprung)
  const M = new THREE.Matrix4().compose(new THREE.Vector3(p.pos[0], 0, p.pos[1]), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(sc, sc, sc));
  const acc = new Acc(ctx, M);
  acc.castDefault = false;
  acc.recvDefault = false;
  acc.auto = false; // Kulisse: immer vollständig
  const rnd = mulberry32(1201);
  const noise = new SimplexNoise(77);
  const yP = 116;

  // Felsberg: radiales Gitter, Plateau oben
  const rings = 9, seg = 28;
  const Rmax = 175;
  const radial = (k: number) => (k === 0 ? 0 : 30 + Math.pow(k / rings, 1.25) * (Rmax - 30));
  const hAt = (r: number, th: number) => {
    if (r <= 36) return yP - 0.5 + (r > 30 ? -(r - 30) * 0.4 : 0);
    const t = (r - 36) / (Rmax - 36);
    const base = yP - 4 - Math.pow(t, 0.8) * (yP - 4 - 8);
    const n = noise.fbm(Math.cos(th) * 2 + r * 0.02, Math.sin(th) * 2, 3);
    // Klippen auf der Talseite (+z) steiler
    const cliff = Math.cos(th) > 0.3 ? -8 * Math.cos(th) * (1 - t) : 0;
    return base + n * 14 * Math.sin(Math.PI * Math.min(1, t * 1.2)) + cliff;
  };
  const pts: V3[][] = [];
  for (let k = 0; k <= rings; k++) {
    const row: V3[] = [];
    for (let i = 0; i <= seg; i++) {
      const th = (i / seg) * Math.PI * 2;
      const r = radial(k) * (k > 1 ? 0.92 + 0.16 * noise.noise2(i * 0.7, k) : 1);
      row.push([Math.sin(th) * r, k === 0 ? yP - 0.5 : hAt(r, th), Math.cos(th) * r]);
    }
    pts.push(row);
  }
  for (let k = 0; k < rings; k++) {
    for (let i = 0; i < seg; i++) {
      const a = pts[k][i], b = pts[k][i + 1], c = pts[k + 1][i + 1], d = pts[k + 1][i];
      for (const tri of (k === 0 ? [[a, d, c]] : [[a, d, c], [a, c, b]]) as V3[][]) {
        const y = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
        const dy = Math.max(...tri.map((q) => q[1])) - Math.min(...tri.map((q) => q[1]));
        const n = noise.noise2(i * 0.5, k * 0.9);
        let col: string;
        if (k <= 1) col = mix('#7a7a62', '#868670', n * 0.5 + 0.5);
        else if (dy > 18 || y > 95) col = mix('#8a8680', '#9a958c', n * 0.5 + 0.5);
        else if (y > 55) col = mix('#5a6a4c', '#6e7660', n * 0.5 + 0.5);
        else col = mix('#3c5236', '#4a5e40', n * 0.5 + 0.5);
        acc.poly(lm.far, tri, { color: col }, undefined, [0, 1, 0]);
      }
    }
  }

  // Burganlage (lokal; +z zum Tal)
  const stone = '#cbc2b0';
  const so: PO = { color: stone, s: 4 };
  const roofMat = ctx.mats.roof('slate');
  const glass = ctx.mats.windowGlass(2);
  const wallPoly: [number, number][] = [[-27, 22], [-30, -4], [-14, -27], [12, -29], [30, -10], [28, 16], [8, 28], [-8, 28]];
  const wallH = 11, wallT = 2.6;
  const merlons = (ax: number, az: number, bx: number, bz: number, y: number, outer: number) => {
    const len = Math.hypot(bx - ax, bz - az);
    const ux = (bx - ax) / len, uz = (bz - az) / len;
    const nx = uz * outer, nz = -ux * outer;
    const yawS = Math.atan2(-uz, ux);
    const n = Math.floor(len / 2.4);
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      acc.box(lm.ashlar, 1.3, 1.4, 0.7, P(ax + (bx - ax) * t + nx, y + 0.7, az + (bz - az) * t + nz, yawS), so);
    }
  };
  for (let i = 0; i < wallPoly.length; i++) {
    const [ax, az] = wallPoly[i], [bx, bz] = wallPoly[(i + 1) % wallPoly.length];
    const len = Math.hypot(bx - ax, bz - az);
    const yawS = Math.atan2(-(bz - az), bx - ax);
    acc.box(lm.ashlar, len, wallH + 6, wallT, P((ax + bx) / 2, yP + wallH / 2 - 3, (az + bz) / 2, yawS), so);
    // Außenseite = vom Zentrum weg
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    const nx = (bz - az) / len, nz = -(bx - ax) / len;
    const outer = nx * mx + nz * mz > 0 ? 1 : -1;
    merlons(ax, az, bx, bz, yP + wallH, outer * (wallT / 2 - 0.35));
  }
  // Ecktürme
  const towers: { x: number; z: number; r: number; h: number; round: boolean }[] = wallPoly.map(([x, z], i) => ({
    x, z, r: i === 6 || i === 7 ? 4.2 : 3.6 + rnd() * 0.8, h: (i === 6 || i === 7 ? 24 : 18 + rnd() * 6), round: i !== 2 && i !== 4,
  }));
  for (const t of towers) {
    if (t.round) {
      acc.geo(lm.ashlar, cylGeo(t.r, t.r + 0.6, t.h + 6, 12), P(t.x, yP + t.h / 2 - 3, t.z), so);
      acc.geo(lm.ashlar, cylGeo(t.r + 0.5, t.r + 0.5, 1.2, 12), P(t.x, yP + t.h + 0.6, t.z), so);
      acc.in(P(t.x, 0, t.z), () => {
        const info = buildRoof(acc, roofMat, { kind: 'cone', W: (t.r + 0.5) * 2, D: (t.r + 0.5) * 2, y0: yP + t.h + 1.2, pitch: 1.12, ovE: 0.6, ovG: 0.6, t: 0.3, s: 6, seg: 12 });
        flag(acc, lm, 0, info.yTop, 0, rnd);
      });
    } else {
      acc.box(lm.ashlar, t.r * 2, t.h + 6, t.r * 2, P(t.x, yP + t.h / 2 - 3, t.z, 0.3), so);
      acc.in(P(t.x, 0, t.z, 0.3), () => {
        buildRoof(acc, roofMat, { kind: 'pyramid', W: t.r * 2 + 0.6, D: t.r * 2 + 0.6, y0: yP + t.h, pitch: 1.15, ovE: 0.6, ovG: 0.6, t: 0.3, s: 6 });
      });
    }
    // Fensterschlitze (nachts erleuchtet)
    for (let k = 0; k < 3; k++) {
      const a = rnd() * Math.PI * 2;
      const d = t.r + 0.35;
      acc.box(glass, 0.6, 1.6, 0.2, P(t.x + Math.sin(a) * d, yP + 6 + k * 5, t.z + Math.cos(a) * d, a), { uv: 'keep' });
    }
  }
  // Torhaus zwischen den vorderen Türmen
  acc.box(lm.ashlar, 12, 16 + 6, 8, P(0, yP + 8 - 3, 28), so);
  acc.box(lm.dark, 4, 6, 0.2, P(0, yP + 3, 32.05), {});
  merlons(-6, 32, 6, 32, yP + 16, 0);
  acc.in(P(0, 0, 28), () => buildRoof(acc, roofMat, { kind: 'gable', W: 12, D: 8, y0: yP + 16, pitch: 0.95, ovE: 0.5, ovG: 0.4, t: 0.3, s: 6 }, { ridge: 'none' }));
  // Bergfried
  const kx = -8, kz = -6, kw = 12, kh = 40;
  acc.box(lm.ashlar, kw, kh + 6, kw, P(kx, yP + kh / 2 - 3, kz, 0.1), so);
  acc.box(lm.ashlar, kw + 1.4, 1.6, kw + 1.4, P(kx, yP + kh + 0.3, kz, 0.1), so);
  acc.in(P(kx, 0, kz, 0.1), () => {
    for (let s = 0; s < 4; s++) acc.in(P(0, 0, 0, (s * Math.PI) / 2), () => merlons(-kw / 2 - 0.7, kw / 2 + 0.7, kw / 2 + 0.7, kw / 2 + 0.7, yP + kh + 1.1, 0));
    const info = buildRoof(acc, roofMat, { kind: 'pyramid', W: kw - 1, D: kw - 1, y0: yP + kh + 1.1, pitch: 1.2, ovE: 0.2, ovG: 0.2, t: 0.3, s: 6 });
    flag(acc, lm, 0, info.yTop, 0, rnd, 2.2);
    // Ecktürmchen
    for (const [sx, sz] of [[1, 1], [-1, -1]]) {
      acc.geo(lm.ashlar, cylGeo(1.6, 1.2, 5, 10), P(sx * (kw / 2), yP + kh + 2.5, sz * (kw / 2)), so);
      acc.in(P(sx * (kw / 2), 0, sz * (kw / 2)), () => buildRoof(acc, roofMat, { kind: 'cone', W: 3.6, D: 3.6, y0: yP + kh + 5, pitch: 1.25, ovE: 0.2, ovG: 0.2, t: 0.2, s: 6, seg: 10 }));
    }
    for (let k = 0; k < 8; k++) {
      const s = k % 4;
      acc.in(P(0, 0, 0, (s * Math.PI) / 2), () => acc.box(glass, 0.9, 1.8, 0.2, P(-3 + (k > 3 ? 6 : 0), yP + 18 + (k > 3 ? 8 : 0), kw / 2 + 0.05), { uv: 'keep' }));
    }
  });
  // Palas
  const px = 11, pz = -12, pw = 26, pd = 11, ph = 16;
  acc.box(lm.ashlar, pw, ph + 6, pd, P(px, yP + ph / 2 - 3, pz, -0.25), so);
  acc.in(P(px, 0, pz, -0.25), () => {
    buildRoof(acc, ctx.mats.roof('red'), { kind: 'gable', W: pw, D: pd, y0: yP + ph, pitch: 0.95, ovE: 0.6, ovG: 0.5, t: 0.3, s: 5 }, { ridge: 'none' });
    for (const sx of [1, -1]) acc.box(lm.ashlar, 0.4, (pd / 2) * Math.tan(0.95) + 0.2, pd, P(sx * pw / 2, yP + ph, 0), so);
    for (let k = 0; k < 6; k++) for (let r = 0; r < 2; r++) {
      acc.box(glass, 1.1, 2.4, 0.2, P(-pw / 2 + 2.5 + k * 4.2, yP + 6 + r * 5.5, pd / 2 + 0.05), { uv: 'keep' });
    }
    // Giebeldreiecke
    for (const sx of [1, -1]) {
      acc.in(P(sx * pw / 2, 0, 0, sx * Math.PI / 2), () => {
        acc.poly(lm.ashlar, [[-pd / 2, yP + ph, 0.01], [pd / 2, yP + ph, 0.01], [0, yP + ph + (pd / 2) * Math.tan(0.95), 0.01]], so, undefined, [0, 0, 1]);
      });
    }
    for (const [cx] of [[-6], [5]]) {
      acc.box(lm.ashlar, 1.4, 4, 1.4, P(cx, yP + ph + 3.5, -1), so);
    }
  });
  // Kapelle mit Türmchen
  acc.box(lm.ashlar, 7, 9 + 6, 12, P(16, yP + 4.5 - 3, 6, 0.4), so);
  acc.in(P(16, 0, 6, 0.4), () => {
    buildRoof(acc, roofMat, { kind: 'gable', W: 12, D: 7, y0: yP + 9, pitch: 1.0, ovE: 0.4, ovG: 0.3, t: 0.25, s: 6 }, { ridge: 'none' });
    acc.box(lm.ashlar, 2.4, 6, 2.4, P(0, yP + 13, -4.5), so);
    acc.in(P(0, 0, -4.5), () => buildRoof(acc, roofMat, { kind: 'pyramid', W: 2.6, D: 2.6, y0: yP + 16, pitch: 1.35, ovE: 0.2, ovG: 0.2, t: 0.15, s: 6 }));
  });
  acc.flush();
}

function flag(acc: Acc, lm: LocalMats, x: number, y: number, z: number, rnd: () => number, s = 1.6): void {
  acc.cylBetween(lm.plain, [x, y - 0.5, z], [x, y + 4 * s, z], 0.08 * s, 5, { color: '#2a2a2a' });
  const w = 2.6 * s, h = 1.5 * s;
  const sway = (rnd() - 0.5) * 0.4;
  const top = y + 4 * s - 0.1;
  const red = '#a02a24', gold = '#d8b040';
  acc.poly(lm.plain, [[x, top, z], [x + w, top - 0.2 + sway, z + 0.3], [x + w * 0.85, top - h / 2, z + 0.15], [x + w, top - h - 0.1 + sway, z + 0.3], [x, top - h, z]], { color: red }, undefined, [0, 0, 1]);
  acc.poly(lm.plain, [[x, top, z - 0.02], [x + w, top - 0.2 + sway, z + 0.28], [x + w * 0.85, top - h / 2, z + 0.13], [x + w, top - h - 0.1 + sway, z + 0.28], [x, top - h, z - 0.02]], { color: red }, undefined, [0, 0, -1]);
  acc.poly(lm.plain, [[x + 0.02, top - h * 0.35, z + 0.05], [x + w * 0.5, top - h * 0.35, z + 0.2], [x + w * 0.5, top - h * 0.6, z + 0.2], [x + 0.02, top - h * 0.6, z + 0.05]], { color: gold }, undefined, [0, 0, 1]);
}
