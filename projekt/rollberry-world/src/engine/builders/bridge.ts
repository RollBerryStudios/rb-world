import * as THREE from 'three';
import type { RegionDef, TerrainLayout } from '../../data/types';
import { deckHeightAt } from '../../world/heightfield';
import { mulberry32 } from '../../core/math';
import type { BuildContext } from './sink';
import { Acc, P, shade, type PO, type V3 } from './arch/mesh';
import { localMats } from './arch/mats';
import { terrainFn } from './arch/house';

type Deck = TerrainLayout['decks'][number];

/**
 * Teil B1 – Steinbrücke(n) und Holzstege aus `terrain.decks`.
 * Die begehbare Oberfläche folgt exakt `deckHeightAt(hf, id, t)`.
 */
export function buildDecks(region: RegionDef, ctx: BuildContext): void {
  for (const d of region.terrain.decks) {
    try {
      if (d.kind === 'stone_bridge') stoneBridge(d, region, ctx);
      else woodPier(d, ctx);
    } catch (e) {
      console.error(`[bridge] Deck ${d.id} fehlgeschlagen`, e);
    }
  }
}

/** Rahmen: lokale x entlang a→b (0 … len), z quer, y absolut */
function deckFrame(d: Deck) {
  const dx = d.b[0] - d.a[0], dz = d.b[1] - d.a[1];
  const len = Math.hypot(dx, dz);
  const rot = Math.atan2(-dz, dx); // lokale +X → Welt (cos r, −sin r)
  const M = new THREE.Matrix4().compose(new THREE.Vector3(d.a[0], 0, d.a[1]), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot), new THREE.Vector3(1, 1, 1));
  const ux = dx / len, uz = dz / len;
  // lokale +Z → Welt (sin r, cos r) = (−uz, ux)
  const toWorld = (x: number, z: number): [number, number] => [d.a[0] + ux * x - uz * z, d.a[1] + uz * x + ux * z];
  return { len, rot, M, toWorld };
}

function deckY(ctx: BuildContext, d: Deck, t: number): number {
  if (ctx.hf) return deckHeightAt(ctx.hf, d.id, Math.max(0, Math.min(1, t)));
  return d.lift + d.hump * Math.sin(Math.PI * t);
}

function stoneBridge(d: Deck, region: RegionDef, ctx: BuildContext): void {
  const lm = localMats(ctx.mats);
  const { len, rot, M, toWorld } = deckFrame(d);
  const acc = new Acc(ctx, M);
  const terr = terrainFn(ctx);
  const ground = (x: number, z: number) => {
    const [wx, wz] = toWorld(x, z);
    return terr(wx, wz);
  };
  const wl = region.terrain.waterLevel;
  const hw = d.width / 2;
  const pt = 0.45; // Brüstungsstärke
  const ph = 0.95; // Brüstungshöhe
  const ow = hw + pt; // Außenkante
  const N = Math.max(24, Math.round(len / 0.45));
  const top = (x: number) => deckY(ctx, d, x / len);
  const ash = '#cdc5b5';
  const so: PO = { color: ash, s: 2 };

  // Flussquerschnitt suchen: tiefste Stelle, Uferlinien (Gelände unter Wasserspiegel + 0.4)
  const prof: { x: number; g: number }[] = [];
  for (let i = 0; i <= 80; i++) {
    const x = (i / 80) * len;
    prof.push({ x, g: Math.min(ground(x, -ow), ground(x, 0), ground(x, ow)) });
  }
  const low = prof.filter((p) => p.g < wl + 0.5);
  let spans: { x0: number; x1: number; rise: number }[] = [];
  let pier: { x: number; w: number } | null = null;
  if (low.length >= 2) {
    const x0 = Math.max(1.2, low[0].x - 0.6), x1 = Math.min(len - 1.2, low[low.length - 1].x + 0.6);
    const mid = (x0 + x1) / 2;
    if (x1 - x0 > 8) {
      const pw = 1.4;
      pier = { x: mid, w: pw };
      spans = [{ x0, x1: mid - pw / 2, rise: 0 }, { x0: mid + pw / 2, x1, rise: 0 }];
    } else spans = [{ x0, x1, rise: 0 }];
  }
  // Bogenhöhen: Scheitel 0.55 unter dem Deck, Kämpfer knapp über dem Wasser (oder Gelände)
  const arches = spans.map((sp) => {
    const xm = (sp.x0 + sp.x1) / 2;
    const crown = top(xm) - 0.6;
    const springY = Math.max(wl + 0.25, Math.min(crown - 0.6, Math.max(ground(sp.x0, 0), ground(sp.x1, 0)) - 0.1));
    const half = (sp.x1 - sp.x0) / 2;
    const rise = Math.max(0.5, crown - springY);
    // Segmentbogen: Radius aus Spannweite & Stich
    const R = (half * half + rise * rise) / (2 * rise);
    const cy = crown - R;
    return { ...sp, xm, half, rise, R, cy, springY, crown };
  });
  const bottom = (x: number): number => {
    for (const a of arches) {
      if (x > a.x0 && x < a.x1) {
        const dx = x - a.xm;
        return a.cy + Math.sqrt(Math.max(0, a.R * a.R - dx * dx));
      }
    }
    return Math.min(ground(x, -ow), ground(x, ow), ground(x, 0)) - 0.6;
  };

  // Stützstellen (Bogenkanten exakt treffen)
  const xsSet = new Set<number>();
  for (let i = 0; i <= N; i++) xsSet.add((i / N) * len);
  for (const a of arches) { xsSet.add(a.x0); xsSet.add(a.x1); for (let k = 1; k < 12; k++) xsSet.add(a.x0 + ((a.x1 - a.x0) * k) / 12); }
  const xs = [...xsSet].sort((p, q) => p - q).filter((x, i, arr) => i === 0 || x - arr[i - 1] > 0.02);
  const inArch = (x: number) => arches.some((a) => x > a.x0 + 1e-3 && x < a.x1 - 1e-3);

  for (let i = 0; i < xs.length - 1; i++) {
    const xa = xs[i], xb = xs[i + 1];
    const ta = top(xa), tb = top(xb);
    const ba = inArch((xa + xb) / 2) ? bottom(xa) : bottom((xa + xb) / 2), bb = inArch((xa + xb) / 2) ? bottom(xb) : bottom((xa + xb) / 2);
    // Seitenwände (Stirnmauern inkl. Brüstung außen)
    for (const sz of [1, -1]) {
      acc.poly(lm.ashlar, [[xa, ba, sz * ow], [xb, bb, sz * ow], [xb, tb + ph, sz * ow], [xa, ta + ph, sz * ow]], so, undefined, [0, 0, sz]);
      // Brüstung innen
      acc.poly(lm.ashlar, [[xa, ta - 0.02, sz * hw], [xb, tb - 0.02, sz * hw], [xb, tb + ph, sz * hw], [xa, ta + ph, sz * hw]], so, undefined, [0, 0, -sz]);
      // Abdeckplatten
      acc.poly(lm.ashlar, [[xa, ta + ph, sz * (hw - 0.04)], [xb, tb + ph, sz * (hw - 0.04)], [xb, tb + ph, sz * (ow + 0.06)], [xa, ta + ph, sz * (ow + 0.06)]], { color: '#bdb5a6', s: 1.2 }, undefined, [0, 1, 0]);
    }
    // Abdeckplatten-Stirn (leicht vorstehend)
    for (const sz of [1, -1]) {
      acc.poly(lm.ashlar, [[xa, ta + ph - 0.14, sz * (ow + 0.06)], [xb, tb + ph - 0.14, sz * (ow + 0.06)], [xb, tb + ph, sz * (ow + 0.06)], [xa, ta + ph, sz * (ow + 0.06)]], { color: '#bdb5a6', s: 1.2 }, undefined, [0, 0, sz]);
      acc.poly(lm.ashlar, [[xa, ta + ph - 0.14, sz * ow], [xb, tb + ph - 0.14, sz * ow], [xb, tb + ph - 0.14, sz * (ow + 0.06)], [xa, ta + ph - 0.14, sz * (ow + 0.06)]], { color: '#bdb5a6', s: 1.2 }, undefined, [0, -1, 0]);
    }
    // Fahrbahn (exakt Deckhöhe)
    acc.poly(ctx.mats.cobble, [[xa, ta, -hw], [xb, tb, -hw], [xb, tb, hw], [xa, ta, hw]], { s: 1.6 }, undefined, [0, 1, 0]);
    // Bogenleibung
    if (inArch((xa + xb) / 2)) acc.poly(lm.ashlar, [[xa, ba, -ow], [xb, bb, -ow], [xb, bb, ow], [xa, ba, ow]], { color: shade(ash, 0.82), s: 1.4 }, undefined, [0, -1, 0]);
  }
  // Stirnseiten an den Enden (unter dem Gelände, Brüstungsenden sichtbar)
  for (const [x, sx] of [[0, -1], [len, 1]] as [number, number][]) {
    const t = top(x), b = bottom(x);
    for (const sz of [1, -1]) {
      acc.poly(lm.ashlar, [[x, b, sz * hw], [x, b, sz * ow], [x, t + ph, sz * ow], [x, t + ph, sz * hw]], so, undefined, [sx, 0, 0]);
      // Endpfeiler
      acc.boxY(lm.ashlar, x - sx * 0.3, Math.min(t, ground(x, sz * (hw + 0.3))) - 0.4, t + ph + 0.25, sz * (hw + pt / 2 + 0.03), 0.62, pt + 0.18, { color: '#c4bcac', s: 1.4 });
      acc.geo(lm.ashlar, new THREE.ConeGeometry(0.46, 0.4, 4), P(x - sx * 0.3, t + ph + 0.45, sz * (hw + pt / 2 + 0.03), Math.PI / 4), { color: '#b8b0a0', s: 1 });
    }
    acc.poly(lm.ashlar, [[x, b, -hw], [x, b, hw], [x, t - 0.02, hw], [x, t - 0.02, -hw]], so, undefined, [sx, 0, 0]);
  }
  // Keilsteine der Bögen (beide Seiten)
  for (const a of arches) {
    const n = Math.max(9, Math.round((a.x1 - a.x0) / 0.42));
    const phi0 = Math.asin(Math.min(1, a.half / a.R));
    for (let k = 0; k < n; k++) {
      const p = -phi0 + ((k + 0.5) / n) * 2 * phi0;
      const x = a.xm + Math.sin(p) * (a.R + 0.25), y = a.cy + Math.cos(p) * (a.R + 0.25);
      for (const sz of [1, -1]) {
        acc.boxAt(lm.ashlar, x, y, sz * (ow + 0.02), 0.32, ((2 * phi0 * a.R) / n) * 1.0, 0.1, { color: shade('#c8bfae', k % 2 ? 1 : 0.92), s: 1 }, 0, 0, -p + Math.PI / 2);
      }
    }
    // Kämpferprofil
    for (const xx of [a.x0, a.x1]) for (const sz of [1, -1]) acc.boxAt(lm.ashlar, xx, a.springY - 0.08, sz * (ow + 0.03), 0.5, 0.16, 0.1, { color: '#bdb5a6', s: 1 });
  }
  // Mittelpfeiler mit Wellenbrechern
  if (pier) {
    const bed = Math.min(ground(pier.x, -ow - 1.5), ground(pier.x, ow + 1.5), ground(pier.x, 0)) - 0.4;
    const ytop = Math.min(...arches.map((a) => a.springY));
    acc.boxY(lm.ashlar, pier.x, bed, ytop + 0.05, 0, pier.w, ow * 2, so);
    for (const sz of [1, -1]) {
      // spitzer Wellenbrecher (Dreiecksprisma) bis knapp unter die Brüstung
      const yb = ytop + 1.4;
      const cut = ow + pier.w * 0.9;
      const pts: V3[] = [[pier.x - pier.w / 2, 0, sz * ow], [pier.x + pier.w / 2, 0, sz * ow], [pier.x, 0, sz * cut]];
      for (let k = 0; k < 3; k++) {
        const p0 = pts[k], p1 = pts[(k + 1) % 3];
        acc.poly(lm.ashlar, [[p0[0], bed, p0[2]], [p1[0], bed, p1[2]], [p1[0], yb, p1[2]], [p0[0], yb, p0[2]]], so, undefined, [(p0[0] + p1[0]) / 2 - pier.x, 0, (p0[2] + p1[2]) / 2 - sz * (ow + 0.3)]);
      }
      // pyramidenförmige Abdeckung
      for (let k = 0; k < 3; k++) {
        const p0 = pts[k], p1 = pts[(k + 1) % 3];
        acc.poly(lm.ashlar, [[p0[0], yb, p0[2]], [p1[0], yb, p1[2]], [pier.x, yb + 0.9, sz * ow]], { color: '#bdb5a6', s: 1.2 }, undefined, [(p0[0] + p1[0]) / 2 - pier.x, 1, (p0[2] + p1[2]) / 2 - sz * ow]);
      }
    }
    const pc = toWorld(pier.x, 0);
    ctx.colliders.push({ kind: 'box', x: pc[0], z: pc[1], hw: pier.w / 2 + 0.1, hd: ow + pier.w, rot, y0: bed, y1: ytop + 1.6, id: `${d.id}.pier`, tag: 'wall' });
  }
  acc.flush();

  // Brüstungs-Collider an beiden Längsseiten (Enden offen)
  let ymin = Infinity, ymax = -Infinity;
  for (let i = 0; i <= 20; i++) { const y = top((i / 20) * len); ymin = Math.min(ymin, y); ymax = Math.max(ymax, y); }
  for (const sz of [1, -1]) {
    const c = toWorld(len / 2, sz * (hw + pt / 2));
    ctx.colliders.push({ kind: 'box', x: c[0], z: c[1], hw: len / 2, hd: pt / 2, rot, y0: ymin - 1.5, y1: ymax + ph, id: `${d.id}.parapet${sz > 0 ? 'S' : 'N'}`, tag: 'wall' });
  }
}

function woodPier(d: Deck, ctx: BuildContext): void {
  const lm = localMats(ctx.mats);
  const { len, M, toWorld } = deckFrame(d);
  const acc = new Acc(ctx, M);
  const terr = terrainFn(ctx);
  const ground = (x: number, z: number) => {
    const [wx, wz] = toWorld(x, z);
    return terr(wx, wz);
  };
  const hw = d.width / 2;
  const top = (x: number) => deckY(ctx, d, x / len);
  const rnd = mulberry32(919);
  const pc = '#7a6248';
  // Bohlen quer zur Laufrichtung, Oberkante = Deckhöhe
  const pw = 0.24;
  const n = Math.floor(len / pw);
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * (len / n);
    const slope = Math.atan2(top(Math.min(len, x + 0.1)) - top(Math.max(0, x - 0.1)), 0.2);
    const y = top(x) - 0.035;
    const wiggle = (rnd() - 0.5) * 0.04;
    acc.boxAt(lm.planks, x, y, wiggle, len / n - 0.025, 0.07, d.width + (rnd() - 0.5) * 0.12, { color: shade(pc, 0.85 + rnd() * 0.3), uv: 'face', s: 1.1 }, 0, 0, slope);
  }
  // Längsträger
  for (const z of [-hw + 0.25, 0, hw - 0.25]) {
    acc.beam(lm.wood, [0, top(0) - 0.17, z], [len, top(len) - 0.17, z], 0.14, 0.2, { color: '#4e3e2c' });
  }
  // Pfähle (Joche) mit Querriegeln
  const bays = Math.max(2, Math.round(len / 1.8));
  for (let k = 0; k <= bays; k++) {
    const x = Math.min(len - 0.12, Math.max(0.12, (k / bays) * len));
    const y = top(x);
    for (const sz of [1, -1]) {
      const z = sz * (hw + 0.08);
      const g = ground(x, z);
      const tall = k === bays || k % 2 === 0 ? 0.55 : 0.12;
      acc.geo(lm.wood, cylGeo(0.11, 0.12, y + tall - (g - 0.8)), P(x, (y + tall + g - 0.8) / 2, z), { color: '#5a4834' });
      if (tall > 0.3) acc.geo(lm.wood, new THREE.ConeGeometry(0.12, 0.1, 8), P(x, y + tall + 0.05, z), { color: '#4a3a2a' });
    }
    acc.beam(lm.wood, [x, y - 0.32, -hw - 0.15], [x, y - 0.32, hw + 0.15], 0.12, 0.16, { color: '#4e3e2c' });
    if (k < bays && ground(x, 0) < y - 0.9) {
      acc.beam(lm.wood, [x, y - 0.4, -hw - 0.1], [x, Math.max(ground(x, hw) - 0.2, y - 1.6), hw + 0.1], 0.08, 0.1, { color: '#4e3e2c' }, [1, 0, 0]);
    }
  }
  // Poller mit Tau am Ende
  const xe = len - 0.35, ye = top(xe);
  acc.geo(lm.plain, new THREE.TorusGeometry(0.16, 0.035, 5, 12), P(xe, ye + 0.04, hw - 0.35, 0, Math.PI / 2), { color: '#a8946a' });
  acc.geo(lm.plain, new THREE.TorusGeometry(0.11, 0.035, 5, 12), P(xe, ye + 0.09, hw - 0.35, 0, Math.PI / 2), { color: '#a8946a' });
  acc.flush();
}

const cylCacheLocal = new Map<string, THREE.CylinderGeometry>();
function cylGeo(r0: number, r1: number, h: number): THREE.BufferGeometry {
  const hk = Math.round(h * 20) / 20;
  const key = `${r0}|${r1}|${hk}`;
  let g = cylCacheLocal.get(key);
  if (!g) {
    g = new THREE.CylinderGeometry(r0, r1, Math.max(0.05, hk), 8, 1, false);
    cylCacheLocal.set(key, g);
  }
  return g;
}
