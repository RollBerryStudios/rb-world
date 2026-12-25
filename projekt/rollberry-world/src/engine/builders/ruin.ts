import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { PropDef, RegionDef, SpecialDef, Vec2 } from '../../data/types';
import { hashString, mulberry32, smoothstep } from '../../core/math';
import { SimplexNoise } from '../../core/noise';
import type { BuildContext } from './sink';
import { Acc, P, PS, cylGeo, icoGeo, mix, shade, sphereGeo, type PO, type V3 } from './arch/mesh';
import { localMats, type LocalMats } from './arch/mats';
import { terrainFn } from './arch/house';

/**
 * Teil B1 – Ruine „Alte Warte“: Mauerzüge, eingestürzter Rundturm, Torbogen, Säulen, Schutt,
 * Bodenplatten, Siegel (zwei Varianten als Handles), Feuerschalen, Efeu, Irrlichter, Dornenranken
 * sowie die Runensteine aus `region.specials` (kind 'rune_stone').
 */
const RUIN_TYPES = new Set(['ruin_wall', 'ruin_tower', 'ruin_arch', 'ruin_pillar', 'rubble', 'ruin_floor', 'ruin_seal', 'brazier_old', 'ivy', 'magic_wisps', 'brambles']);

interface Chunk { x: number; z: number; yaw: number; len: number; top: number; base: number; th: number }

interface RC {
  ctx: BuildContext;
  lm: LocalMats;
  acc: Acc;
  ground: (x: number, z: number) => number;
  noise: SimplexNoise;
  chunks: Chunk[];
  center: Vec2;
  seal: Vec2 | null;
}

const STONE = '#a8a496';
const MOSS = ['#4f6634', '#5a6e3a', '#47602f', '#66704a'];

export function buildRuin(region: RegionDef, ctx: BuildContext): void {
  const lm = localMats(ctx.mats);
  const props = region.props.filter((p) => RUIN_TYPES.has(p.type));
  const floor = props.find((p) => p.type === 'ruin_floor') ?? props.find((p) => p.type === 'ruin_wall');
  const sealP = props.find((p) => p.type === 'ruin_seal');
  const R: RC = {
    ctx, lm, acc: new Acc(ctx), ground: terrainFn(ctx), noise: new SimplexNoise(907), chunks: [],
    center: floor ? floor.pos : [0, 0], seal: sealP ? sealP.pos : null,
  };
  const order = ['ruin_wall', 'ruin_floor', 'ruin_tower', 'ruin_arch', 'ruin_pillar', 'rubble', 'ruin_seal', 'brazier_old', 'ivy', 'magic_wisps', 'brambles'];
  for (const type of order) {
    for (const p of props.filter((q) => q.type === type)) {
      // je Ruinenteil eine Detailzelle (Bezugspunkt = Standort)
      R.acc.anchor = new THREE.Vector3(p.pos[0], 0, p.pos[1]);
      try {
        switch (type) {
          case 'ruin_wall': ruinWall(R, p); break;
          case 'ruin_floor': ruinFloor(R, p); break;
          case 'ruin_tower': ruinTower(R, p); break;
          case 'ruin_arch': ruinArch(R, p); break;
          case 'ruin_pillar': ruinPillar(R, p); break;
          case 'rubble': rubble(R, p, p.scale ?? 1, true); break;
          case 'ruin_seal': ruinSeal(R, p); break;
          case 'brazier_old': brazier(R, p); break;
          case 'ivy': ivy(R, p); break;
          case 'magic_wisps': wisps(R, p); break;
          case 'brambles': brambles(R, p); break;
        }
        if (p.id && !ctx.handles[p.id]) {
          const g = new THREE.Group();
          g.name = p.id;
          g.position.set(p.pos[0], R.ground(p.pos[0], p.pos[1]), p.pos[1]);
          ctx.root.add(g);
          ctx.handles[p.id] = g;
        }
      } catch (e) {
        console.error(`[ruin] ${type} fehlgeschlagen`, e);
      }
      R.acc.flush();
    }
  }
  for (const sp of region.specials) {
    if (sp.kind !== 'rune_stone' || !sp.area.endsWith('exterior')) continue;
    R.acc.anchor = new THREE.Vector3(sp.pos[0], 0, sp.pos[1]);
    try {
      runeStone(R, sp);
    } catch (e) {
      console.error(`[ruin] Runenstein ${sp.id} fehlgeschlagen`, e);
    }
    R.acc.flush();
  }
  R.acc.flush();
  R.acc.anchor = null;
}

// ───────────────────────── Mauern ─────────────────────────

function ruinWall(R: RC, p: PropDef): void {
  const pts = p.points ?? [];
  const H = p.scale ?? 3;
  const th = 1.1;
  const rnd = mulberry32(hashString(JSON.stringify(pts)));
  const { acc, lm } = R;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.1) continue;
    const ux = (bx - ax) / len, uz = (bz - az) / len;
    const yaw = Math.atan2(-uz, ux);
    const e = 0.45;
    const total = len + 2 * e;
    const n = Math.max(2, Math.round(total / 0.7));
    const cl = total / n;
    let gmin = Infinity;
    for (let k = 0; k < n; k++) {
      const sm = -e + (k + 0.5) * cl;
      const cx = ax + ux * sm, cz = az + uz * sm;
      const g0 = R.ground(cx - ux * cl / 2, cz - uz * cl / 2), g1 = R.ground(cx + ux * cl / 2, cz + uz * cl / 2), gc = R.ground(cx, cz);
      const base = Math.min(g0, g1, gc) - 0.45;
      gmin = Math.min(gmin, base + 0.45);
      const dEnd = Math.min(sm, len - sm);
      const taper = 0.4 + 0.6 * smoothstep(-0.5, 2.4, dEnd);
      const nv = R.noise.noise2(cx * 0.32, cz * 0.32);
      let h = H * taper * (0.66 + 0.34 * nv) + (rnd() - 0.5) * 0.4;
      h = Math.max(0.45, h);
      const top = gc + h;
      // kaum Tiefenversatz: sonst blitzen die Seitenflächen als helle Striche zwischen den Abschnitten
      const dep = th * (0.99 + rnd() * 0.01);
      const col = shade(STONE, 0.88 + rnd() * 0.16);
      acc.box(lm.stone, cl + 0.02, top - base, dep, P(cx, (base + top) / 2, cz, yaw), { color: col, s: 2.4 });
      R.chunks.push({ x: cx, z: cz, yaw, len: cl, top, base, th: dep });
      // gezackte Aufsätze
      if (rnd() < 0.45 && h > 1) {
        const bl = 0.25 + rnd() * 0.3, bh = 0.18 + rnd() * 0.35;
        const off = (rnd() - 0.5) * (cl - bl);
        acc.box(lm.stone, bl, bh, dep * 0.75, P(cx + ux * off, top + bh / 2, cz + uz * off, yaw), { color: shade(col, 0.95), s: 2.4 });
        if (rnd() < 0.35) acc.box(lm.plain, bl * 0.8, 0.05, dep * 0.6, P(cx + ux * off, top + bh + 0.015, cz + uz * off, yaw), { color: MOSS[k % 4] });
      }
      // Moospolster (unregelmäßig, nicht auf jedem Stein)
      if (rnd() < 0.42) {
        const ml = cl * (0.5 + rnd() * 0.45), md = dep * (0.55 + rnd() * 0.4);
        const mo = (rnd() - 0.5) * (cl - ml), mz = (rnd() - 0.5) * (dep - md);
        acc.box(lm.plain, ml, 0.05, md, P(cx + ux * mo - uz * mz, top + 0.015, cz + uz * mo + ux * mz, yaw), { color: MOSS[Math.floor(rnd() * 4)] });
      }
      if (rnd() < 0.3) acc.box(lm.plain, cl * 0.8, 0.35 + rnd() * 0.4, 0.06, P(cx, gc + 0.2, cz + (rnd() < 0.5 ? 1 : -1) * 0.0, yaw, 0, 0), { color: '#4e6a34' });
      // herabgefallene Steine
      if (rnd() < 0.4) {
        const side = rnd() < 0.5 ? 1 : -1;
        const nx = -uz * side, nz = ux * side;
        const d = th / 2 + 0.25 + rnd() * 0.5;
        const sx = cx + nx * d, sz = cz + nz * d;
        const s = 0.22 + rnd() * 0.25;
        acc.box(lm.stone, s * 1.4, s, s, P(sx, R.ground(sx, sz) + s * 0.3, sz, rnd() * 3, (rnd() - 0.5) * 0.4, (rnd() - 0.5) * 0.4), { color: shade(STONE, 0.85 + rnd() * 0.15), s: 2 });
      }
    }
    R.ctx.colliders.push({ kind: 'box', x: (ax + bx) / 2, z: (az + bz) / 2, hw: len / 2, hd: th / 2, rot: yaw, y0: gmin - 0.5, y1: gmin + H, tag: 'wall' });
  }
}

// ───────────────────────── Turm ─────────────────────────

function ruinTower(R: RC, p: PropDef): void {
  const { acc, lm } = R;
  const sc = p.scale ?? 1;
  const Rr = 3.0 * sc, th = 0.95, n = 22;
  const rnd = mulberry32(hashString('tower' + p.pos.join(',')));
  const ox = p.pos[0] - R.center[0], oz = p.pos[1] - R.center[1];
  const ol = Math.hypot(ox, oz) || 1;
  const out: Vec2 = [ox / ol, oz / ol];
  let gmin = Infinity;
  for (let k = 0; k < n; k++) {
    const a = ((k + 0.5) / n) * Math.PI * 2;
    const dx = Math.sin(a), dz = Math.cos(a);
    const rm = Rr - th / 2;
    const x = p.pos[0] + dx * rm, z = p.pos[1] + dz * rm;
    const g = R.ground(x, z);
    gmin = Math.min(gmin, g);
    const facing = dx * out[0] + dz * out[1];
    const hgt = (1.0 + 6.8 * smoothstep(-0.35, 0.95, facing)) * (0.82 + rnd() * 0.3) * sc;
    const w = (2 * Math.PI * Rr) / n + 0.08;
    acc.box(lm.stone, w, hgt + 0.5, th, P(x, g - 0.5 + (hgt + 0.5) / 2, z, a), { color: shade(STONE, 0.86 + rnd() * 0.14), s: 2.4 });
    R.chunks.push({ x, z, yaw: a, len: w, top: g + hgt, base: g - 0.5, th });
    if (rnd() < 0.4) acc.box(lm.plain, w * 0.7, 0.05, th * 0.7, P(x, g + hgt + 0.015, z, a), { color: MOSS[k % 4] });
    if (hgt > 4.5 && k % 4 === 0) {
      acc.box(lm.dark, 0.14, 0.8, 0.04, P(p.pos[0] + dx * (Rr + 0.005), g + 3.4, p.pos[1] + dz * (Rr + 0.005), a), {});
    }
    // Gesimsband auf halber Höhe der hohen Seite
    if (hgt > 3.6) acc.box(lm.stone, w, 0.22, th + 0.16, P(x, g + 3.0, z, a), { color: shade(STONE, 0.8), s: 1.6 });
  }
  // eingestürzte Seite: Schutthaufen nach innen
  const cx = p.pos[0] - out[0] * (Rr * 0.9), cz = p.pos[1] - out[1] * (Rr * 0.9);
  rubble(R, { type: 'rubble', pos: [cx, cz] }, 1.5 * sc, false);
  rubble(R, { type: 'rubble', pos: [p.pos[0], p.pos[1]] }, 1.2 * sc, false);
  R.ctx.colliders.push({ kind: 'circle', x: p.pos[0], z: p.pos[1], r: Rr + 0.1, y0: gmin - 0.5, y1: gmin + 7.6 * sc, id: p.id, tag: 'wall' });
}

// ───────────────────────── Torbogen ─────────────────────────

function ruinArch(R: RC, p: PropDef): void {
  const { acc, lm } = R;
  const sc = p.scale ?? 1;
  const rot = p.rot ?? 0;
  const g = R.ground(p.pos[0], p.pos[1]);
  const r = 1.7 * sc, pw = 1.1 * sc, dep = 1.25 * sc, spring = 2.7 * sc;
  const rnd = mulberry32(hashString('arch' + p.pos.join(',')));
  const so = (f = 1): PO => ({ color: shade('#b4ae9e', f * (0.9 + rnd() * 0.12)), s: 2 });
  acc.in(P(p.pos[0], 0, p.pos[1], rot), () => {
    for (const sx of [-1, 1]) {
      const x = sx * (r + pw / 2);
      // Pfeiler aus Quadern mit Kämpfer
      let y = g - 0.4;
      let k = 0;
      while (y < g + spring - 0.05) {
        const bh = Math.min(0.42, g + spring - y);
        acc.box(lm.ashlar, pw - (k % 2) * 0.06, bh - 0.015, dep - (k % 2) * 0.05, P(x, y + bh / 2, 0), so());
        y += bh;
        k++;
      }
      acc.box(lm.ashlar, pw + 0.18, 0.2, dep + 0.14, P(x, g + spring + 0.1, 0), so(0.92));
      // Mauerwerk über dem Kämpfer (außen hoch, gezackt)
      const hTop = g + spring + r + (sx < 0 ? 1.4 : 0.6) * sc;
      acc.box(lm.stone, pw, hTop - (g + spring + 0.2), dep, P(x, (hTop + g + spring + 0.2) / 2, 0), { color: STONE, s: 2.4 });
      acc.box(lm.plain, pw + 0.04, 0.06, dep + 0.04, P(x, hTop + 0.02, 0), { color: MOSS[0] });
    }
    // Keilsteine (einer fehlt, liegt am Boden)
    const n = 11;
    const rr = r + 0.3 * sc;
    for (let i = 0; i < n; i++) {
      if (i === 8) continue;
      const a = Math.PI - ((i + 0.5) / n) * Math.PI;
      const x = Math.cos(a) * rr, y = g + spring + 0.2 + Math.sin(a) * rr;
      const big = i === 5 ? 1.15 : 1;
      acc.box(lm.ashlar, ((Math.PI * rr) / n) * 0.96, 0.62 * sc * big, dep * big, P(x, y, 0, 0, 0, a - Math.PI / 2), so());
    }
    acc.box(lm.ashlar, 0.5, 0.6, dep, P(1.6, g + 0.3, 1.8, 0.6, 0.3, 1.2), so(0.9));
    // Zwickelmauerwerk links über dem Bogen
    acc.box(lm.stone, r * 0.9, 0.9 * sc, dep * 0.95, P(-r * 0.75, g + spring + r + 0.45, 0), { color: STONE, s: 2.4 });
    acc.box(lm.plain, r * 0.9 + 0.04, 0.06, dep, P(-r * 0.75, g + spring + r + 0.92, 0), { color: MOSS[1] });
  });
  const c = Math.cos(rot), s = Math.sin(rot);
  for (const sx of [-1, 1]) {
    const lx = sx * (r + pw / 2);
    R.ctx.colliders.push({ kind: 'box', x: p.pos[0] + lx * c, z: p.pos[1] - lx * s, hw: pw / 2, hd: dep / 2, rot, y0: g - 0.4, y1: g + spring + r + 1, tag: 'wall' });
  }
}

// ───────────────────────── Säulen ─────────────────────────

function ruinPillar(R: RC, p: PropDef): void {
  const { acc, lm } = R;
  const sc = p.scale ?? 1;
  const v = (p.variant ?? 0) % 3;
  const x = p.pos[0], z = p.pos[1];
  const g = R.ground(x, z);
  const rnd = mulberry32(hashString('pillar' + p.pos.join(',')));
  const col = '#c6bfb0';
  const cr = 0.36 * sc;
  acc.box(lm.ashlar, 1.0 * sc, 0.32, 1.0 * sc, P(x, g + 0.06, z, rnd()), { color: shade(col, 0.9), s: 1.4 });
  acc.geo(lm.ashlar, cylGeo(cr + 0.08, cr + 0.12, 0.18, 14), P(x, g + 0.31, z), { color: col, s: 1.2 });
  const shaftH = v === 0 ? 3.4 * sc : v === 1 ? 1.9 * sc : 0.6 * sc;
  const lean = v === 0 ? 0.04 : 0;
  // Trommeln
  let y = g + 0.4;
  let k = 0;
  while (y < g + 0.4 + shaftH - 0.05) {
    const h = Math.min(0.62, g + 0.4 + shaftH - y);
    acc.geo(lm.ashlar, cylGeo(cr * (1 - k * 0.012), cr * (1 - k * 0.012 + 0.012), h - 0.02, 14), P(x + (y - g) * lean, y + h / 2, z, rnd(), 0, -lean), { color: shade(col, 0.92 + rnd() * 0.1), s: 1.2 });
    y += h;
    k++;
  }
  if (v === 0) {
    const ty = g + 0.4 + shaftH;
    acc.geo(lm.ashlar, cylGeo(cr + 0.16, cr, 0.28, 14), P(x + shaftH * lean, ty + 0.14, z), { color: col, s: 1.2 });
    acc.box(lm.ashlar, 0.98 * sc, 0.22, 0.98 * sc, P(x + shaftH * lean, ty + 0.39, z, 0.2), { color: shade(col, 0.95), s: 1.4 });
    acc.box(lm.plain, 0.9 * sc, 0.05, 0.9 * sc, P(x + shaftH * lean, ty + 0.52, z, 0.2), { color: MOSS[0] });
  } else {
    // Bruchkante + Moos
    acc.geo(lm.plain, cylGeo(cr * 0.9, cr * 0.95, 0.05, 10), P(x, g + 0.4 + shaftH + 0.02, z), { color: MOSS[1] });
    // umgestürzte Trommeln
    const n = v === 1 ? 2 : 3;
    const ang = rnd() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const d = 1.0 + i * 0.68;
      const fx = x + Math.sin(ang) * d, fz = z + Math.cos(ang) * d;
      acc.geo(lm.ashlar, cylGeo(cr, cr, 0.6, 14), P(fx, R.ground(fx, fz) + cr * 0.85, fz, ang + (rnd() - 0.5) * 0.3, 0, Math.PI / 2), { color: shade(col, 0.9), s: 1.2 });
    }
    if (v === 2) acc.box(lm.ashlar, 0.95, 0.22, 0.95, P(x + Math.sin(ang + 1.4) * 1.3, R.ground(x, z) + 0.2, z + Math.cos(ang + 1.4) * 1.3, 0.5, 0.2, 0.1), { color: col, s: 1.4 });
  }
  R.ctx.colliders.push({ kind: 'circle', x, z, r: 0.5 * sc, y0: g, y1: g + 0.6 + shaftH, tag: 'wall' });
}

// ───────────────────────── Schutt ─────────────────────────

function rubble(R: RC, p: PropDef, sc: number, collide: boolean): void {
  const { acc, lm } = R;
  const rnd = mulberry32(hashString('rubble' + p.pos.join(',')));
  const [x, z] = p.pos;
  const g = R.ground(x, z);
  acc.geo(lm.plain, sphereGeo(1, 9, 5), PS(x, g - 0.15, z, 1.25 * sc, 0.45 * sc, 1.1 * sc, rnd() * 3), { color: '#6a6a50' });
  const n = Math.round(11 * sc);
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * 1.2 * sc;
    const bx = x + Math.sin(a) * d, bz = z + Math.cos(a) * d;
    const s = (0.22 + rnd() * 0.42) * Math.min(1.3, sc);
    const h = (1 - d / (1.3 * sc)) * 0.45 * sc;
    acc.box(rnd() < 0.5 ? lm.stone : lm.ashlar, s * (1 + rnd()), s * 0.7, s, P(bx, R.ground(bx, bz) + h + s * 0.2, bz, rnd() * 6, (rnd() - 0.5) * 0.7, (rnd() - 0.5) * 0.7), { color: shade(STONE, 0.82 + rnd() * 0.2), s: 1.6 });
  }
  for (let i = 0; i < 3; i++) acc.geo(lm.plain, icoGeo(0.18), P(x + (rnd() - 0.5) * 2 * sc, g + 0.1, z + (rnd() - 0.5) * 2 * sc, rnd() * 3), { color: MOSS[i % 3] });
  if (collide) R.ctx.colliders.push({ kind: 'circle', x, z, r: 0.85 * sc, y0: g, y1: g + 0.8 * sc, tag: 'rock', blocksView: false });
}

// ───────────────────────── Bodenplatten ─────────────────────────

function ruinFloor(R: RC, p: PropDef): void {
  const { acc, lm } = R;
  const size = p.scale ?? 20;
  const cell = 1.2;
  const n = Math.floor(size / cell);
  const rnd = mulberry32(hashString('floor' + p.pos.join(',')));
  const seal = R.seal;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const x = p.pos[0] - size / 2 + (i + 0.5) * cell + (rnd() - 0.5) * 0.06;
    const z = p.pos[1] - size / 2 + (j + 0.5) * cell + (rnd() - 0.5) * 0.06;
    if (seal && Math.abs(x - seal[0]) < 2.4 && Math.abs(z - seal[1]) < 2.4) continue;
    // Verfall nimmt nach außen zu
    const dc = Math.max(Math.abs(x - p.pos[0]), Math.abs(z - p.pos[1])) / (size / 2);
    if (rnd() < 0.12 + dc * 0.35) continue;
    const g = R.ground(x, z);
    const col = shade(mix('#b8b2a2', '#9a968a', rnd()), 1);
    const tilt = () => (rnd() - 0.5) * 0.07;
    const sink = rnd() * 0.06;
    if (rnd() < 0.18) {
      // gesprungene Platte
      const h = cell / 2 - 0.04;
      acc.box(lm.ashlar, cell - 0.06, 0.14, h, P(x, g + 0.02 - sink, z - h / 2 - 0.02, 0, tilt(), tilt()), { color: col, s: 1.2, skip: 8 });
      acc.box(lm.ashlar, cell - 0.06, 0.14, h, P(x, g - 0.02 - sink, z + h / 2 + 0.02, 0, tilt() + 0.06, tilt()), { color: shade(col, 0.95), s: 1.2, skip: 8 });
    } else {
      acc.box(lm.ashlar, cell - 0.05, 0.14, cell - 0.05, P(x, g + 0.03 - sink, z, 0, tilt(), tilt()), { color: col, s: 1.2, skip: 8 });
    }
    if (rnd() < 0.15) acc.geo(lm.plain, icoGeo(0.14), PS(x + (rnd() - 0.5) * cell, g + 0.08, z + (rnd() - 0.5) * cell, 1.4, 0.4, 1.2), { color: MOSS[Math.floor(rnd() * 3)] });
  }
}

// ───────────────────────── Siegel ─────────────────────────

let voidMat: THREE.MeshBasicMaterial | null = null;

function ruinSeal(R: RC, p: PropDef): void {
  const { acc, lm, ctx } = R;
  const [x, z] = p.pos;
  let gmax = -Infinity, gmin = Infinity;
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
    const g = R.ground(x + i * 0.8, z + j * 0.8);
    gmax = Math.max(gmax, g);
    gmin = Math.min(gmin, g);
  }
  const curbTop = gmax + 0.34;
  const inner = 1.1, outer = 1.75;
  // Stufen-Einfassung (statisch)
  const so: PO = { color: '#aaa496', s: 1.4 };
  acc.boxY(lm.ashlar, x, gmin - 0.3, curbTop, z - (inner + outer) / 2, outer * 2, outer - inner, so);
  acc.boxY(lm.ashlar, x, gmin - 0.3, curbTop, z + (inner + outer) / 2, outer * 2, outer - inner, so);
  acc.boxY(lm.ashlar, x - (inner + outer) / 2, gmin - 0.3, curbTop, z, outer - inner, inner * 2, so);
  acc.boxY(lm.ashlar, x + (inner + outer) / 2, gmin - 0.3, curbTop, z, outer - inner, inner * 2, so);
  // begehbar: Einfassung (immer), Platte (geschlossen) bzw. Öffnung mit Stufen (offen)
  const sg = `seal:${x.toFixed(1)},${z.toFixed(1)}`;
  const ring: [number, number, number, number][] = [
    [x, z - (inner + outer) / 2, outer, (outer - inner) / 2],
    [x, z + (inner + outer) / 2, outer, (outer - inner) / 2],
    [x - (inner + outer) / 2, z, (outer - inner) / 2, inner],
    [x + (inner + outer) / 2, z, (outer - inner) / 2, inner],
  ];
  for (const [cx, cz, hw, hd] of ring) ctx.walk.push({ x: cx, z: cz, hw, hd, rot: 0, top: curbTop, tag: 'curb', group: sg });
  // Auftritte rund um die Einfassung, wo das Gelände tiefer liegt (Stufen ≤ 0,3 m – begehbar von jeder Seite)
  for (const [nx, nz] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as [number, number][]) {
    const along = (t: number) => [x + nx * (outer + 0.25) + (nz !== 0 ? t : 0), z + nz * (outer + 0.25) + (nx !== 0 ? t : 0)] as [number, number];
    let gside = Infinity;
    for (let t = -outer; t <= outer + 1e-6; t += outer / 3) {
      const [px, pz] = along(t);
      gside = Math.min(gside, R.ground(px, pz));
    }
    const drop = curbTop - gside;
    const nSteps = Math.ceil(drop / 0.3) - 1;
    for (let k = 1; k <= nSteps; k++) {
      const top = curbTop - (drop * k) / (nSteps + 1);
      const d0 = outer + (k - 1) * 0.42, d1 = d0 + 0.42;
      const len = 2 * (outer + (k - 1) * 0.42) + 0.84;
      const cx = x + nx * (d0 + d1) / 2, cz = z + nz * (d0 + d1) / 2;
      const w = nx !== 0 ? d1 - d0 : len, d = nx !== 0 ? len : d1 - d0;
      acc.boxY(lm.ashlar, cx, gside - 0.3, top, cz, w, d, { color: shade('#a8a294', 0.95 - k * 0.04), s: 1.4 });
      ctx.walk.push({ x: cx, z: cz, hw: w / 2, hd: d / 2, rot: 0, top, tag: 'step', group: sg });
    }
  }
  ctx.walk.push({ x, z, hw: inner + 0.15, hd: inner + 0.15, rot: 0, top: curbTop + 0.2, tag: 'platform', group: sg, handle: 'ruin.seal.closed' });
  ctx.walk.push({ x, z, hw: inner, hd: inner, rot: 0, top: gmax + 0.015, tag: 'shaft', group: sg, handle: 'ruin.seal.open' });
  for (let k = 0; k < 3; k++) {
    const yt = curbTop - 0.16 - k * 0.15;
    if (yt < gmax + 0.03) break;
    const z1 = z + inner - k * 0.36;
    ctx.walk.push({ x, z: z1 - 0.18, hw: inner - 0.05, hd: 0.18, rot: 0, top: yt, tag: 'step', group: sg, handle: 'ruin.seal.open' });
  }
  // eingeritzter Ring auf der Einfassung
  for (let k = 0; k < 4; k++) {
    acc.in(P(x, 0, z, (k * Math.PI) / 2), () => {
      for (let m = -2; m <= 2; m++) acc.boxAt(lm.plain, m * 0.55, curbTop + 0.003, (inner + outer) / 2, 0.22, 0.008, 0.05, { color: '#4a463e' }, m * 0.5);
    });
  }
  const parent = new THREE.Group();
  parent.name = 'ruin.seal';
  ctx.root.add(parent);
  if (p.id) ctx.handles[p.id] = parent;

  // geschlossen: runenverzierte Platte
  const closed = new Acc(null);
  closed.boxY(lm.ashlar, x, curbTop - 0.02, curbTop + 0.2, z, inner * 2 + 0.3, inner * 2 + 0.3, { color: '#b8b2a4', s: 1.2 });
  const yT = curbTop + 0.205;
  const carve: PO = { color: '#3e3a32' };
  // Kreis + drei Runen im Dreieck
  const n = 28;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    closed.boxAt(lm.ashlar, x + Math.sin(a) * 0.95, yT, z + Math.cos(a) * 0.95, (2 * Math.PI * 0.95) / n + 0.012, 0.006, 0.06, carve, a);
    closed.boxAt(lm.ashlar, x + Math.sin(a) * 0.62, yT, z + Math.cos(a) * 0.62, (2 * Math.PI * 0.62) / n + 0.012, 0.006, 0.04, carve, a);
  }
  const syms: [string, number][] = [['moon', 0], ['river', (2 * Math.PI) / 3], ['oak', (4 * Math.PI) / 3]];
  for (const [sym, a] of syms) {
    const gs = symbolGeos(sym);
    for (const g of gs) closed.geo(lm.ashlar, g, new THREE.Matrix4().compose(new THREE.Vector3(x + Math.sin(a + Math.PI) * 0.36, yT + 0.001, z + Math.cos(a + Math.PI) * 0.36), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)).premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a)), new THREE.Vector3(0.62, 0.62, 0.62)), carve);
  }
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + 0.3;
    closed.boxAt(lm.ashlar, x + Math.sin(a) * 0.78, yT, z + Math.cos(a) * 0.78, 0.04, 0.006, 0.2, carve, a + 0.6);
  }
  // Ringgriffe
  for (const sx of [-1, 1]) closed.geo(lm.ashlar, new THREE.TorusGeometry(0.1, 0.02, 5, 12), P(x + sx * 1.05, yT + 0.01, z, Math.PI / 2, Math.PI / 2), { color: '#3a3836' });
  const gClosed = closed.toGroup('ruin.seal.closed');
  gClosed.visible = true;
  parent.add(gClosed);
  ctx.handles['ruin.seal.closed'] = gClosed;

  // offen: dunkle Öffnung mit Treppe, Platte beiseitegeschoben
  const open = new Acc(null);
  if (!voidMat) voidMat = new THREE.MeshBasicMaterial({ color: 0x030303, name: 'b1.void' });
  open.boxY(voidMat, x, gmax + 0.005, gmax + 0.015, z, inner * 2, inner * 2, { cast: false });
  // Innenwände der Öffnung dunkel abgesetzt
  for (const [dx, dz, w, d] of [[0, -inner + 0.01, inner * 2, 0.02], [0, inner - 0.01, inner * 2, 0.02], [-inner + 0.01, 0, 0.02, inner * 2], [inner - 0.01, 0, 0.02, inner * 2]] as [number, number, number, number][]) {
    open.boxY(lm.stone, x + dx, gmax, curbTop - 0.02, z + dz, w, d, { color: '#5a564e', s: 1.2 });
  }
  // Stufen von Süden (+z) nach Norden hinab
  const nSteps = 3;
  for (let k = 0; k < nSteps; k++) {
    const yt = curbTop - 0.16 - k * 0.15;
    if (yt < gmax + 0.03) break;
    const z1 = z + inner - k * 0.36, z0 = z1 - 0.36;
    open.boxY(lm.ashlar, x, gmax, yt, (z0 + z1) / 2, inner * 2 - 0.1, 0.36, { color: shade('#a09a8c', 1 - k * 0.15), s: 1 });
  }
  // beiseitegeschobene Platte
  open.box(lm.ashlar, inner * 2 + 0.3, 0.22, inner * 2 + 0.3, P(x + 2.75, gmax + 0.25, z + 0.3, 0.35, 0.05, -0.12), { color: '#b8b2a4', s: 1.2 });
  const gOpen = open.toGroup('ruin.seal.open');
  gOpen.visible = false;
  parent.add(gOpen);
  ctx.handles['ruin.seal.open'] = gOpen;
}

// ───────────────────────── Feuerschale ─────────────────────────

function brazier(R: RC, p: PropDef): void {
  const { acc, lm } = R;
  const [x, z] = p.pos;
  const g = R.ground(x, z);
  const sc = p.scale ?? 1;
  acc.box(lm.ashlar, 0.6 * sc, 0.2, 0.6 * sc, P(x, g + 0.05, z, 0.3), { color: '#a8a294', s: 1 });
  acc.geo(lm.ashlar, cylGeo(0.17 * sc, 0.22 * sc, 0.75 * sc, 8), P(x, g + 0.15 + 0.375 * sc, z), { color: '#b0aa9c', s: 1 });
  const pts: THREE.Vector2[] = [[0, 0], [0.18, 0.02], [0.36, 0.12], [0.44, 0.3], [0.46, 0.32], [0.4, 0.3], [0.32, 0.16], [0.16, 0.08], [0, 0.07]].map(([a, b]) => new THREE.Vector2(a * sc, b * sc));
  acc.geo(lm.metal, new THREE.LatheGeometry(pts, 12), P(x, g + 0.15 + 0.75 * sc, z), { color: '#4a3a30' });
  acc.geo(lm.plain, cylGeo(0.36 * sc, 0.36 * sc, 0.02, 10), P(x, g + 0.15 + 0.75 * sc + 0.2 * sc, z), { color: '#3a3632' });
  const rnd = mulberry32(hashString('brz' + x));
  for (let i = 0; i < 4; i++) acc.box(lm.plain, 0.32, 0.05, 0.05, P(x + (rnd() - 0.5) * 0.3, g + 0.15 + 0.97 * sc, z + (rnd() - 0.5) * 0.3, rnd() * 3, 0, (rnd() - 0.5) * 0.3), { color: '#1e1a16' });
  R.ctx.colliders.push({ kind: 'circle', x, z, r: 0.4 * sc, y0: g, y1: g + 1.2 * sc, tag: 'prop' });
}

// ───────────────────────── Efeu ─────────────────────────

function leafQuad(acc: Acc, mat: THREE.Material, c: V3, right: THREE.Vector3, up: THREE.Vector3, size: number, color: string, uvRot: number): void {
  const r = right.clone().multiplyScalar(size / 2), u = up.clone().multiplyScalar(size / 2);
  const p = (sx: number, sy: number): V3 => [c[0] + r.x * sx + u.x * sy, c[1] + r.y * sx + u.y * sy, c[2] + r.z * sx + u.z * sy];
  const cs = Math.cos(uvRot), sn = Math.sin(uvRot);
  const uv = (a: number, b: number): [number, number] => [0.5 + (a * cs - b * sn) * 0.5, 0.5 + (a * sn + b * cs) * 0.5];
  acc.poly(mat, [p(-1, -1), p(1, -1), p(1, 1), p(-1, 1)], { color }, [uv(-1, -1), uv(1, -1), uv(1, 1), uv(-1, 1)]);
}

function ivy(R: RC, p: PropDef): void {
  const { acc, lm } = R;
  const rot = p.rot ?? 0;
  const sc = p.scale ?? 1;
  const nx = Math.sin(rot), nz = Math.cos(rot);
  const tx = Math.cos(rot), tz = -Math.sin(rot);
  const rnd = mulberry32(hashString('ivy' + p.pos.join(',')));
  // nächstgelegene Mauerstücke
  const near = R.chunks.filter((c) => Math.hypot(c.x - p.pos[0], c.z - p.pos[1]) < 2.6 * sc);
  const topAt = (u: number): { top: number; th: number } => {
    const px = p.pos[0] + tx * u, pz = p.pos[1] + tz * u;
    let best: Chunk | null = null;
    let bd = Infinity;
    for (const c of near) {
      const d = Math.hypot(c.x - px, c.z - pz);
      if (d < bd) { bd = d; best = c; }
    }
    return best && bd < 1.2 ? { top: best.top, th: best.th } : { top: R.ground(px, pz) + 1.5, th: 1.1 };
  };
  const width = 3.4 * sc;
  const right = new THREE.Vector3(tx, 0, tz);
  const n = Math.round(260 * sc);
  for (let i = 0; i < n; i++) {
    const u = (rnd() - 0.5) * width * (0.6 + 0.4 * rnd());
    const { top, th } = topAt(u);
    const px = p.pos[0] + tx * u, pz = p.pos[1] + tz * u;
    const g = R.ground(px + nx * (th / 2 + 0.1), pz + nz * (th / 2 + 0.1));
    const hmax = top - g;
    const edge = 1 - Math.abs(u) / (width / 2);
    const v = g + hmax * Math.min(1, Math.pow(rnd(), 0.8) * (0.55 + 0.6 * edge));
    const off = th / 2 + 0.03 + rnd() * 0.09;
    const c: V3 = [px + nx * off, v, pz + nz * off];
    const tilt = (rnd() - 0.5) * 0.6;
    const up = new THREE.Vector3(nx * Math.sin(tilt) * 0.5, Math.cos(tilt), nz * Math.sin(tilt) * 0.5).normalize();
    leafQuad(acc, lm.leaf, c, right, up, 0.3 + rnd() * 0.16, mix('#3a5e26', '#6a8c3a', rnd()), rnd() * 6);
  }
  // Ranken über die Mauerkrone
  for (let i = 0; i < 26 * sc; i++) {
    const u = (rnd() - 0.5) * width * 0.8;
    const { top, th } = topAt(u);
    const px = p.pos[0] + tx * u, pz = p.pos[1] + tz * u;
    const off = (rnd() - 0.5) * th;
    leafQuad(acc, lm.leaf, [px + nx * off, top + 0.05, pz + nz * off], right, new THREE.Vector3(nx, 0.25, nz).normalize(), 0.34, mix('#3a5e26', '#5a7e30', rnd()), rnd() * 6);
  }
  // Stämmchen
  for (let i = 0; i < 6; i++) {
    const u = (rnd() - 0.5) * width * 0.7;
    const { top, th } = topAt(u);
    const px = p.pos[0] + tx * u + nx * (th / 2 + 0.03), pz = p.pos[1] + tz * u + nz * (th / 2 + 0.03);
    const g = R.ground(px, pz);
    acc.cylBetween(lm.plain, [px, g, pz], [px + tx * (rnd() - 0.5) * 0.8, top - 0.2, pz + tz * (rnd() - 0.5) * 0.8], 0.025, 4, { color: '#5a4630' });
  }
}

// ───────────────────────── Irrlichter ─────────────────────────

function wisps(R: RC, p: PropDef): void {
  const { ctx, lm } = R;
  const [x, z] = p.pos;
  const g = R.ground(x, z);
  const n = 8;
  const rnd = mulberry32(31337);
  const params = Array.from({ length: n }, () => ({
    r: 1.6 + rnd() * 4.2, ph: rnd() * Math.PI * 2, sp: (0.12 + rnd() * 0.18) * (rnd() < 0.5 ? -1 : 1), h: 0.9 + rnd() * 1.6, bob: 0.2 + rnd() * 0.3, pul: 1.4 + rnd() * 1.6,
  }));
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const col2 = new Float32Array(n * 3);
  const geo = new THREE.BufferGeometry();
  const pa = new THREE.BufferAttribute(pos, 3);
  pa.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', pa);
  const ca = new THREE.BufferAttribute(col, 3);
  ca.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('color', ca);
  const geo2 = new THREE.BufferGeometry();
  geo2.setAttribute('position', pa);
  const ca2 = new THREE.BufferAttribute(col2, 3);
  ca2.setUsage(THREE.DynamicDrawUsage);
  geo2.setAttribute('color', ca2);
  const mk = (size: number) => new THREE.PointsMaterial({
    size, map: lm.wispTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, fog: true,
  });
  const halo = new THREE.Points(geo, mk(1.25));
  const core = new THREE.Points(geo2, mk(0.32));
  halo.frustumCulled = false;
  core.frustumCulled = false;
  halo.renderOrder = 5;
  core.renderOrder = 6;
  const group = new THREE.Group();
  group.name = 'ruin.wisps';
  group.position.set(x, g, z);
  group.add(halo, core);
  ctx.root.add(group);
  ctx.handles[p.id ?? 'ruin.wisps'] = group;
  const base = new THREE.Color('#5aa6ff');
  const hot = new THREE.Color('#d8f0ff');
  let t = 0;
  const step = (dt: number) => {
    t += dt;
    for (let i = 0; i < n; i++) {
      const q = params[i];
      const a = q.ph + t * q.sp;
      pos[i * 3] = Math.cos(a) * q.r + Math.sin(t * 0.37 + q.ph * 2) * 0.7;
      pos[i * 3 + 1] = q.h + Math.sin(t * 1.1 + q.ph) * q.bob;
      pos[i * 3 + 2] = Math.sin(a) * q.r * 0.85 + Math.cos(t * 0.29 + q.ph) * 0.6;
      const k = 0.45 + 0.55 * Math.pow(Math.sin(t * q.pul + q.ph * 3) * 0.5 + 0.5, 2);
      col[i * 3] = base.r * k; col[i * 3 + 1] = base.g * k; col[i * 3 + 2] = base.b * k;
      col2[i * 3] = hot.r * k; col2[i * 3 + 1] = hot.g * k; col2[i * 3 + 2] = hot.b * k;
    }
    pa.needsUpdate = true;
    ca.needsUpdate = true;
    ca2.needsUpdate = true;
  };
  step(0);
  ctx.updaters.push((dt) => {
    if (group.visible) step(dt);
  });
  ctx.lights.push({ pos: new THREE.Vector3(x, g + 1.7, z), color: 0x5a9cff, intensity: 2.6, distance: 14, kind: 'magic', flicker: true, handle: p.id ?? 'ruin.wisps' });
}

// ───────────────────────── Dornenranken ─────────────────────────

function brambles(R: RC, p: PropDef): void {
  const { ctx, lm } = R;
  const [x, z] = p.pos;
  const rot = p.rot ?? 0;
  const sc = p.scale ?? 1;
  const g = R.ground(x, z);
  const rnd = mulberry32(4242);
  const W = 3.2 * sc, Dp = 1.5 * sc, H = 1.85 * sc;
  const dyn = new Acc(null);
  const cone = new THREE.ConeGeometry(0.014, 0.07, 3);
  const vineCols = ['#3a3a1e', '#4a3e22', '#2e3a1c', '#43361e', '#3a2e1c'];
  // Grundbüsche (dichtes Laub unten)
  for (let k = 0; k < 16; k++) {
    const bx = (rnd() - 0.5) * W, bz = (rnd() - 0.5) * Dp;
    dyn.geo(lm.plain, icoGeo(0.35, 1), PS(bx, 0.15 + rnd() * 0.3, bz, 1.2 + rnd() * 0.6, 0.7 + rnd() * 0.5, 1 + rnd() * 0.4, rnd() * 6), { color: mix('#25381a', '#34482a', rnd()) });
  }
  for (let v = 0; v < 64; v++) {
    const sx = (rnd() - 0.5) * W, sz = (rnd() - 0.5) * Dp;
    const pts: THREE.Vector3[] = [new THREE.Vector3(sx, -0.05, sz)];
    let cx = sx, cz = sz, cy = 0;
    const segs = 6 + Math.floor(rnd() * 4);
    const peak = H * (0.35 + rnd() * 0.7);
    for (let k = 1; k <= segs; k++) {
      cx += (rnd() - 0.5) * 0.75;
      cz += (rnd() - 0.5) * 0.6;
      cx = Math.max(-W / 2, Math.min(W / 2, cx));
      cz = Math.max(-Dp / 2, Math.min(Dp / 2, cz));
      const tt = k / segs;
      cy = Math.max(0.05, Math.sin(tt * Math.PI) * peak + (rnd() - 0.5) * 0.35);
      pts.push(new THREE.Vector3(cx, k === segs ? Math.min(cy, 0.4) : cy, cz));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.TubeGeometry(curve, 18, 0.012 + rnd() * 0.014, 4, false);
    const vc = vineCols[v % vineCols.length];
    dyn.geo(lm.plain, tube, null, { color: vc });
    tube.dispose();
    for (let k = 0; k < 9; k++) {
      const t = rnd();
      const pnt = curve.getPointAt(t);
      const dir = new THREE.Vector3(rnd() - 0.5, rnd() - 0.3, rnd() - 0.5).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      dyn.geo(lm.plain, cone, new THREE.Matrix4().compose(pnt.clone().addScaledVector(dir, 0.03), q, new THREE.Vector3(1, 1, 1)), { color: '#7a6a44' });
    }
    for (let k = 0; k < 7; k++) {
      const pnt = curve.getPointAt(rnd());
      const right = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
      const up = new THREE.Vector3(rnd() - 0.5, 1, rnd() - 0.5).normalize();
      leafQuad(dyn, lm.leaf, [pnt.x, pnt.y, pnt.z], right, up, 0.2 + rnd() * 0.12, mix('#2a4420', '#48662a', rnd()), rnd() * 6);
    }
    if (rnd() < 0.45) for (let k = 0; k < 3; k++) {
      const pnt = curve.getPointAt(rnd());
      dyn.geo(lm.plain, icoGeo(0.028), P(pnt.x + (rnd() - 0.5) * 0.08, pnt.y - 0.03, pnt.z + (rnd() - 0.5) * 0.08), { color: k % 2 ? '#24081e' : '#6a1a2c' });
    }
  }
  cone.dispose();
  const group = dyn.toGroup(p.id ?? 'ruin.brambles');
  group.position.set(x, g, z);
  group.rotation.y = rot;
  ctx.root.add(group);
  ctx.handles[p.id ?? 'ruin.brambles'] = group;
  ctx.colliders.push({ kind: 'box', x, z, hw: 1.5 * sc, hd: 0.75 * sc, rot, y0: g, y1: g + 2.1 * sc, id: p.id ?? 'ruin.brambles', tag: 'prop' });
}

// ───────────────────────── Runensteine ─────────────────────────

const symCache = new Map<string, THREE.BufferGeometry[]>();

/** Symbolgeometrien in der XY-Ebene (≈ 0.55 m hoch), nicht indiziert */
function symbolGeos(kind: string): THREE.BufferGeometry[] {
  const cached = symCache.get(kind);
  if (cached) return cached;
  const out: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry) => out.push(g.index ? g.toNonIndexed() : g);
  if (kind === 'moon') {
    const s = new THREE.Shape();
    const a0 = 0.35 * Math.PI, a1 = 1.65 * Math.PI;
    s.moveTo(Math.cos(a0) * 0.26, Math.sin(a0) * 0.26);
    s.absarc(0, 0, 0.26, a0, a1, false);
    const ai = Math.atan2(0.232, 0.006);
    s.absarc(0.112, 0, 0.232, -ai, ai, true);
    add(new THREE.ShapeGeometry(s, 10));
    // drei Sterne
    for (const [sx, sy, r] of [[0.2, 0.2, 0.04], [0.27, -0.05, 0.03], [0.12, -0.24, 0.035]] as [number, number, number][]) {
      const st = new THREE.Shape();
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + Math.PI / 2;
        const rr = k % 2 ? r * 0.4 : r;
        if (k === 0) st.moveTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr);
        else st.lineTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr);
      }
      add(new THREE.ShapeGeometry(st));
    }
  } else if (kind === 'river') {
    for (const yo of [0.15, 0, -0.15]) {
      const s = new THREE.Shape();
      const n = 16, w = 0.27, t = 0.045;
      for (let k = 0; k <= n; k++) {
        const x = -w + (2 * w * k) / n;
        const y = yo + Math.sin((k / n) * Math.PI * 2.2) * 0.05;
        if (k === 0) s.moveTo(x, y + t / 2);
        else s.lineTo(x, y + t / 2);
      }
      for (let k = n; k >= 0; k--) {
        const x = -w + (2 * w * k) / n;
        const y = yo + Math.sin((k / n) * Math.PI * 2.2) * 0.05;
        s.lineTo(x, y - t / 2);
      }
      add(new THREE.ShapeGeometry(s));
    }
  } else {
    // Eiche: Stamm, Krone, Wurzeln
    const trunk = new THREE.PlaneGeometry(0.07, 0.24);
    trunk.translate(0, -0.12, 0);
    add(trunk);
    for (const [cx, cy, r] of [[0, 0.1, 0.13], [-0.12, 0.02, 0.1], [0.12, 0.02, 0.1], [-0.07, 0.17, 0.09], [0.07, 0.17, 0.09]] as [number, number, number][]) {
      const c = new THREE.CircleGeometry(r, 14);
      c.translate(cx, cy, 0);
      add(c);
    }
    for (const a of [-0.7, 0.7, 0]) {
      const rt = new THREE.PlaneGeometry(0.035, 0.12);
      rt.translate(0, -0.06, 0);
      rt.rotateZ(a);
      rt.translate(0, -0.22, 0);
      add(rt);
    }
  }
  symCache.set(kind, out);
  return out;
}

function stoneGeo(rnd: () => number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(0.95, 2.2, 0.46, 3, 6, 2);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const n = new SimplexNoise(Math.floor(rnd() * 1000));
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const yn = (y + 1.1) / 2.2;
    x *= 1 - 0.2 * yn;
    z *= 1 - 0.12 * yn;
    y = y + 1.1 - 0.35;
    if (yn > 0.99) y -= x * 0.35 + 0.05;
    const j = n.noise2(x * 3 + z * 5, y * 3);
    const front = z > 0.2;
    const panel = front && Math.abs(x) < 0.3 && y > 0.5 && y < 1.6;
    x += j * 0.05;
    z += (panel ? 0.004 : front ? 0.03 : 0.05) * n.noise2(y * 4, x * 4);
    y += j * 0.03;
    pos.setXYZ(i, x, y, z);
  }
  const ng = g.toNonIndexed();
  g.dispose();
  ng.computeVertexNormals();
  return ng;
}

function runeStone(R: RC, sp: SpecialDef): void {
  const { ctx, lm } = R;
  const [x, z] = sp.pos;
  const g = R.ground(x, z) + (sp.y ?? 0);
  const target = R.seal ?? R.center;
  const yaw = sp.rot ?? Math.atan2(target[0] - x, target[1] - z);
  const rnd = mulberry32(hashString(sp.id));
  const group = new THREE.Group();
  group.name = sp.id;
  group.position.set(x, g, z);
  group.rotation.y = yaw;
  const dyn = new Acc(null);
  // facettierter Monolith: Flächen leicht unterschiedlich getönt (ein Material → ein Mesh)
  const sg = stoneGeo(rnd);
  const sp3 = sg.getAttribute('position') as THREE.BufferAttribute;
  const tones = ['#8f8c84', '#9a978e', '#85827a', '#a19d93', '#8a8a80'];
  for (let i = 0; i + 2 < sp3.count; i += 3) {
    const tri: V3[] = [0, 1, 2].map((k) => [sp3.getX(i + k), sp3.getY(i + k), sp3.getZ(i + k)] as V3);
    const lowY = Math.min(tri[0][1], tri[1][1], tri[2][1]);
    const tone = lowY < 0.15 ? mix(tones[Math.floor(rnd() * tones.length)], '#5e6a40', 0.45) : tones[Math.floor(rnd() * tones.length)];
    dyn.tris(lm.plain, tri.flat(), null, null, null, { color: tone });
  }
  sg.dispose();
  for (let k = 0; k < 5; k++) {
    const a = rnd() * Math.PI * 2;
    dyn.geo(lm.plain, icoGeo(0.14), PS(Math.sin(a) * 0.45, 0.04, Math.cos(a) * 0.25, 1.4, 0.5, 1.1, rnd() * 3), { color: MOSS[k % 3] });
  }
  const zf = 0.242;
  const sym = sp.variant ?? 'moon';
  const geos = symbolGeos(sym);
  for (const gg of geos) dyn.geo(lm.plain, gg, P(0, 1.08, zf), { color: '#2a2722' });
  // Runenleisten
  for (const sx of [-1, 1]) for (let k = 0; k < 6; k++) {
    const yy = 0.35 + k * 0.2;
    dyn.boxAt(lm.plain, sx * 0.31 * (1 - 0.2 * ((yy + 0.35) / 2.2)), yy, zf - 0.005, 0.025, 0.11, 0.01, { color: '#3a3630' }, 0, 0, (k % 3 - 1) * 0.5);
  }
  const body = dyn.toGroup('stone');
  group.add(body);
  const merged = mergeGeometries(geos.map((q) => q.clone()), false);
  if (merged) {
    const glow = new THREE.Mesh(merged, ctx.mats.glow('#7cc8ff', 3.2));
    glow.name = 'glow';
    glow.position.set(0, 1.08, zf + 0.004);
    glow.scale.setScalar(1.03);
    glow.visible = false;
    group.add(glow);
  }
  ctx.root.add(group);
  ctx.handles[sp.id] = group;
  ctx.colliders.push({ kind: 'circle', x, z, r: 0.6, y0: g, y1: g + 1.9, id: sp.id, tag: 'prop' });
}
