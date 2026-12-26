import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { PropDef, RegionDef, SpecialDef, Vec2 } from '../../data/types';
import { hashString, mulberry32, smoothstep } from '../../core/math';
import { SimplexNoise } from '../../core/noise';
import { GeometrySink, applyBoxUV, type BuildContext } from './sink';
import { GEO, Kit, b2mats, carvedStoneGeo, mossy } from './b2_kit';
import { runeStrokes } from './dungeon_parts';
import { partEnv, type PartEnv } from './dnd_parts';
import { leafCapital } from './furniture_parts';
import { moundGeo } from './outdoor_parts';
import { blockGeo, drumGeo } from './rock_parts';
import { RUIN_TONES, blockWall, courseTop, curbRow, oldBrazier, pavingCell, rubblePile, ruinColumn, sealLid, wedgeGeo, windowDressing, type WallHole } from './ruin_parts';
import { fernGeo } from './wild_parts';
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
  env: PartEnv;
  lm: LocalMats;
  acc: Acc;
  ground: (x: number, z: number) => number;
  noise: SimplexNoise;
  chunks: Chunk[];
  center: Vec2;
  seal: Vec2 | null;
}

const MOSS = ['#4f6634', '#5a6e3a', '#47602f', '#66704a'];

export function buildRuin(region: RegionDef, ctx: BuildContext): void {
  const lm = localMats(ctx.mats);
  const props = region.props.filter((p) => RUIN_TYPES.has(p.type));
  const floor = props.find((p) => p.type === 'ruin_floor') ?? props.find((p) => p.type === 'ruin_wall');
  const sealP = props.find((p) => p.type === 'ruin_seal');
  const R: RC = {
    ctx, env: partEnv(ctx.mats), lm, acc: new Acc(ctx), ground: terrainFn(ctx), noise: new SimplexNoise(907), chunks: [],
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

/** Mauerkern eines Abschnitts (Breite cl, Rahmen +Z = quer): spart Öffnungen aus, bleibt hinter den Quadern verborgen */
function core(R: RC, cx: number, cz: number, yaw: number, cl: number, base: number, top: number, dep: number, s0: number, holes: WallHole[]): void {
  const { acc, lm } = R, c = Math.cos(yaw), s = Math.sin(yaw);
  const part = (x0: number, x1: number, y0: number, y1: number): void => { if (x1 - x0 > 0.02 && y1 - y0 > 0.05) { const m = (x0 + x1) / 2; acc.box(lm.stone, x1 - x0, y1 - y0, dep, P(cx + c * m, (y0 + y1) / 2, cz - s * m, yaw), { color: '#8f897b', s: 2.4, detail: 'core' }); } };
  const h = holes.find((q) => q.s + q.w / 2 > s0 - cl / 2 && q.s - q.w / 2 < s0 + cl / 2), a = -cl / 2 - 0.01, b = cl / 2 + 0.01;
  if (!h) return part(a, b, base, top);
  part(a, b, base, Math.min(top, h.y0));
  part(a, b, h.y1, top);
  part(a, h.s - h.w / 2 - s0 - 0.03, h.y0, Math.min(top, h.y1));
  part(h.s + h.w / 2 - s0 + 0.03, b, h.y0, Math.min(top, h.y1));
}

function ruinWall(R: RC, p: PropDef): void {
  const pts = p.points ?? [];
  const H = p.scale ?? 3;
  const th = 1.1;
  const rnd = mulberry32(hashString(JSON.stringify(pts)));
  const { env } = R;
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
    // hohe Mauern tragen ein Spitzbogenfenster
    const win = H >= 3.6 && n > 10 ? Math.floor(n * 0.68) : -1, holes: WallHole[] = [], prof: { top: number; g: number; base: number }[] = [];
    const pos = (s: number): [number, number] => [ax + ux * (s - e), az + uz * (s - e)];
    for (let k = 0; k < n; k++) {
      const sm = -e + (k + 0.5) * cl;
      const cx = ax + ux * sm, cz = az + uz * sm;
      const g0 = R.ground(cx - ux * cl / 2, cz - uz * cl / 2), g1 = R.ground(cx + ux * cl / 2, cz + uz * cl / 2), gc = R.ground(cx, cz);
      const base = Math.min(g0, g1, gc) - 0.45;
      gmin = Math.min(gmin, base + 0.45);
      const taper = 0.4 + 0.6 * smoothstep(-0.5, 2.4, Math.min(sm, len - sm));
      const nv = R.noise.noise2(cx * 0.32, cz * 0.32);
      let h = Math.max(0.45, H * taper * (0.66 + 0.34 * nv) + (rnd() - 0.5) * 0.55);
      if (win >= 0 && Math.abs(k - win) < 2) h = Math.max(h, 3.45 - 0.5 * Math.abs(k - win));
      prof.push({ top: gc + h, g: gc, base });
    }
    const y0 = gmin - 0.35;
    if (win >= 0) holes.push({ s: (win + 0.5) * cl, w: cl, y0: courseTop(y0, prof[win].g + 1.2), y1: courseTop(y0, prof[win].g + 2.75) });
    const lerp = (s: number, f: 'top' | 'g'): number => { const q = Math.min(n - 1, Math.max(0, s / cl - 0.5)), a = Math.floor(q), b = Math.min(n - 1, a + 1); return f === 'top' ? prof[Math.round(q)].top * 0.6 + (prof[a][f] + (prof[b][f] - prof[a][f]) * (q - a)) * 0.4 : prof[a][f] + (prof[b][f] - prof[a][f]) * (q - a); };
    const anchor = { x: (ax + bx) / 2, z: (az + bz) / 2 }, kit = new Kit(R.ctx.sink, undefined, undefined, anchor);
    blockWall(kit, env, { L: total, th, y0, seed: `mauer|${ax}|${az}`, at: (s) => { const [x, z] = pos(s); return { x, z, ry: yaw }; }, top: (s) => lerp(s, 'top'), ground: (s) => lerp(s, 'g'), holes });
    for (let k = 0; k < n; k++) {
      const [cx, cz] = pos((k + 0.5) * cl), q = prof[k], top = Math.min(...[-0.5, 0, 0.5].map((d) => courseTop(y0, lerp((k + 0.5 + d) * cl, 'top')))) - 0.33;
      core(R, cx, cz, yaw, cl, q.base, top, th - 0.13, (k + 0.5) * cl, holes);
      R.chunks.push({ x: cx, z: cz, yaw, len: cl, top: q.top, base: q.base, th });
      // herabgefallene Steine und Bewuchs am Fuß
      for (const side of [-1, 1]) {
        const nx = uz * -side, nz = ux * side, d = th / 2 + 0.2 + rnd() * 0.6, sx = cx + nx * d, sz = cz + nz * d, w = rnd();
        if (w < 0.24) kit.geo(blockGeo([0.5, 0.42, 0.36][k % 3], 0.28, 0.32, k % 5, RUIN_TONES[k % 5], 1, 0.6, 1), env.b2.rockVC, sx, R.ground(sx, sz) + 0.07, sz, 1, 1, 1, { keepColors: true, ry: rnd() * 6, rx: (rnd() - 0.5) * 0.7, rz: (rnd() - 0.5) * 0.7 });
        else if (w < 0.4) kit.geo(fernGeo(k % 3), env.b2.leaf, sx, R.ground(sx, sz) - 0.02, sz, 0.8, 0.8, 0.8, { keepColors: true, ry: rnd() * 6 });
        else if (w < 0.6) { const mx = cx + nx * (th / 2 + 0.08), mz = cz + nz * (th / 2 + 0.08); kit.geo(moundGeo(0.42, 0.24, 0.14, 1, 81 + (k % 3)), env.VC, mx, R.ground(mx, mz) - 0.03, mz, 1, 1, 1, { keepColors: true, ry: yaw }); }
      }
    }
    for (const h of holes) { const [x, z] = pos(h.s); windowDressing(kit.at(x, 0, z, yaw), env, h, th, true); }
    R.ctx.colliders.push({ kind: 'box', x: (ax + bx) / 2, z: (az + bz) / 2, hw: len / 2, hd: th / 2, rot: yaw, y0: gmin - 0.5, y1: gmin + H, tag: 'wall' });
  }
}

// ───────────────────────── Turm ─────────────────────────

function ruinTower(R: RC, p: PropDef): void {
  const { env } = R;
  const sc = p.scale ?? 1;
  const Rr = 3.0 * sc, th = 0.95, n = 22, rm = Rr - th / 2;
  const rnd = mulberry32(hashString('tower' + p.pos.join(',')));
  const ox = p.pos[0] - R.center[0], oz = p.pos[1] - R.center[1];
  const ol = Math.hypot(ox, oz) || 1;
  const out: Vec2 = [ox / ol, oz / ol];
  let gmin = Infinity;
  const prof: { top: number; g: number; hgt: number }[] = [], L = Math.PI * 2 * rm, cl = L / n;
  for (let k = 0; k < n; k++) {
    const a = ((k + 0.5) / n) * Math.PI * 2, dx = Math.sin(a), dz = Math.cos(a);
    const g = R.ground(p.pos[0] + dx * rm, p.pos[1] + dz * rm);
    gmin = Math.min(gmin, g);
    const hgt = (1.0 + 6.8 * smoothstep(-0.35, 0.95, dx * out[0] + dz * out[1])) * (0.82 + rnd() * 0.3) * sc;
    prof.push({ top: g + hgt, g, hgt });
  }
  const y0 = gmin - 0.35, kit = new Kit(R.ctx.sink, undefined, undefined, { x: p.pos[0], z: p.pos[1] });
  const lerp = (s: number, f: 'top' | 'g'): number => { const q = (s / cl - 0.5 + n) % n, a = Math.floor(q), b = (a + 1) % n; return prof[a][f] + (prof[b][f] - prof[a][f]) * (f === 'top' ? smoothstep(0.25, 0.75, q - a) : q - a); };
  const holes: WallHole[] = [];
  for (let k = 0; k < n; k++) if (prof[k].hgt > 4.5 && k % 4 === 0) holes.push({ s: (k + 0.5) * cl, w: 0.17, y0: courseTop(y0, prof[k].g + 2.9), y1: courseTop(y0, prof[k].g + 3.85) });
  const at = (s: number): { x: number; z: number; ry: number } => { const a = s / rm; return { x: p.pos[0] + Math.sin(a) * rm, z: p.pos[1] + Math.cos(a) * rm, ry: a }; };
  blockWall(kit, env, { L, th, y0, seed: 'turm' + p.pos.join(','), at, kOut: Rr / rm, kIn: (Rr - th) / rm, top: (s) => lerp(s, 'top'), ground: (s) => lerp(s, 'g'), holes });
  for (let k = 0; k < n; k++) {
    const s0 = (k + 0.5) * cl, q = at(s0), top = Math.min(...[-0.5, 0, 0.5].map((d) => courseTop(y0, lerp(s0 + d * cl, 'top')))) - 0.33;
    core(R, q.x, q.z, q.ry, cl, prof[k].g - 0.5, top, th - 0.17, s0, holes);
    R.chunks.push({ x: q.x, z: q.z, yaw: q.ry, len: cl, top: prof[k].top, base: prof[k].g - 0.5, th });
    // Gesimsband auf halber Höhe der hohen Seite
    if (prof[k].hgt > 5.6) for (const t of [-0.25, 0.25]) { const b = at(s0 + t * cl); kit.at(b.x, courseTop(y0, prof[k].g + 4.6) + 0.02, b.z, b.ry).geo(blockGeo(0.44, 0.17, 0.2, (k * 2 + (t > 0 ? 1 : 0)) % 5, '#d8d1c0', 0.8, 0.5, 1), env.b2.rockVC, 0, 0, th / 2 + 0.05, ((cl / 2) * (Rr / rm) * 1.03) / 0.44, 1, 1, { keepColors: true, detail: 'core' }); }
  }
  for (const h of holes) { const q = at(h.s); windowDressing(kit.at(q.x, 0, q.z, q.ry), env, h, th, false); }
  // Reste der Wendeltreppe an der Innenwand
  const a0 = Math.atan2(out[0], out[1]) - 1.35;
  for (let i = 0; i < 11; i++) { const a = a0 + i * 0.235, r = Rr - th - 0.36, x = p.pos[0] + Math.sin(a) * r, z = p.pos[1] + Math.cos(a) * r; if (i !== 7) kit.geo(blockGeo(0.56, 0.2, 0.84, i % 5, RUIN_TONES[i % 5], 0.8, 0.4, 1), env.b2.rockVC, x, gmin + 0.12 + i * 0.235, z, 1, 1, 1, { keepColors: true, ry: a }); }
  // eingestürzte Seite: Schutthaufen nach innen
  const cx = p.pos[0] - out[0] * (Rr * 0.9), cz = p.pos[1] - out[1] * (Rr * 0.9);
  rubble(R, { type: 'rubble', pos: [cx, cz] }, 1.5 * sc, false);
  rubble(R, { type: 'rubble', pos: [p.pos[0], p.pos[1]] }, 1.2 * sc, false);
  R.ctx.colliders.push({ kind: 'circle', x: p.pos[0], z: p.pos[1], r: Rr + 0.1, y0: gmin - 0.5, y1: gmin + 7.6 * sc, id: p.id, tag: 'wall' });
}

// ───────────────────────── Torbogen ─────────────────────────

function ruinArch(R: RC, p: PropDef): void {
  const { env } = R;
  const sc = p.scale ?? 1;
  const rot = p.rot ?? 0;
  const g = R.ground(p.pos[0], p.pos[1]);
  const r = 1.7 * sc, pw = 1.1 * sc, dep = 1.25 * sc, spring = 2.7 * sc;
  const rnd = mulberry32(hashString('arch' + p.pos.join(',')));
  const kit = new Kit(R.ctx.sink, undefined, undefined, { x: p.pos[0], z: p.pos[1] }).at(p.pos[0], g, p.pos[1], rot), S = env.b2.rockVC, KC = { keepColors: true, detail: 'core', plain: false } as const;
  const tone = (f = 1): string => shade(['#dbd4c3', '#cdc6b5', '#e2dbca'][Math.floor(rnd() * 3)], f), ch = 0.386;
  const cy = spring + 0.2, ro = r + 0.62 * sc, hx = r + pw;
  for (const sx of [-1, 1]) {
    const x = sx * (r + pw / 2);
    // Pfeiler: abwechselnd Läufer und Binder, Sockelschräge, Kämpfergesims
    kit.geo(blockGeo(pw + 0.16, 0.42, dep + 0.16, 2, tone(0.92), 0.8, 0.5, 2), S, x, 0.08, 0, 1, 1, 1, KC);
    for (let i = 0; i * ch < spring - 0.05; i++) {
      const y = i * ch + ch / 2;
      if (i % 2) for (const q of [-1, 1]) kit.geo(blockGeo(pw / 2, ch, dep, i % 5, tone(), 0.6, 0, 1), S, x + (q * pw) / 4, y, 0, 0.985, 0.985, 0.985, KC);
      else for (const q of [-1, 1]) kit.geo(blockGeo(pw, ch, dep / 2, (i + q + 5) % 5, tone(), 0.6, 0, 1), S, x, y, (q * dep) / 4, 0.99, 0.985, 0.985, KC);
    }
    kit.geo(blockGeo(pw + 0.12, 0.09, dep + 0.1, 1, tone(0.95), 0.6, 0, 2), S, x, spring + 0.05, 0, 1, 1, 1, KC);
    kit.geo(blockGeo(pw + 0.24, 0.13, dep + 0.2, 3, tone(1.03), 0.8, 0.5, 2), S, x, spring + 0.145, 0, 1, 1, 1, KC);
  }
  // Keilsteine (einer fehlt, liegt am Boden)
  const n = 11, da = Math.PI / n;
  for (let i = 0; i < n; i++) {
    if (i === 8) continue;
    const a = Math.PI / 2 - (i + 0.5) * da, big = i === 5;
    kit.geo(wedgeGeo(r, ro + (big ? 0.12 : 0), da * 0.985, dep + (big ? 0.12 : 0), i % 4, tone(big ? 1.08 : 1)), S, 0, cy, 0, 1, 1, 1, { ...KC, rz: a });
  }
  kit.at(1.65, R.ground(p.pos[0] + 1.65, p.pos[1] + 1.9) - g - 0.05, 1.9, 0.6, 1, 0.06, 0.05).geo(wedgeGeo(r, ro, da * 0.985, dep, 2, tone(0.95)), S, 0, ro, 0, 1, 1, 1, { ...KC, rz: Math.PI });
  // Zwickelmauerwerk: Lagen stoßen an den Bogenrücken, Krone links höher und ausgebrochen
  for (let i = 0; ; i++) {
    const y0 = i * 0.33, y = y0 + 0.165, top = (x: number): number => (x < 0 ? 2.75 * sc + 0.62 * smoothstep(-0.9, -2.2, x) : x > r + 0.2 ? 2.35 * sc : 2.05 * sc) + 0.16 * Math.sin(x * 5);
    if (y0 > 4) break;
    const xe = Math.abs(y) < ro ? Math.sqrt(ro * ro - Math.min(ro, y0 + 0.05) ** 2) - 0.1 : 0;
    for (const sx of [-1, 1]) {
      let a = xe;
      while (a < hx - 0.03) {
        let l = 0.44 + rnd() * 0.36;
        if (hx - (a + l) < 0.3) l = hx - a;
        const mx = sx * (a + l / 2), t = top(mx), crown = y0 + 0.5 > t;
        a += l;
        if (y0 + 0.17 > t) continue;
        const q = l > 0.6 ? 0.68 : 0.48;
        for (const z of [-1, 1]) if (!crown || rnd() > 0.12) kit.geo(blockGeo(q, 0.33, dep * 0.46, Math.floor(rnd() * 5), RUIN_TONES[Math.floor(rnd() * 5)], crown ? 1 : 0.6, crown ? 1 : 0, 1), S, mx, cy + y, z * dep * 0.233, (l - 0.006) / q, crown ? 0.92 + rnd() * 0.14 : 0.985, 1, { ...KC, ry: crown ? (rnd() - 0.5) * 0.06 : 0 });
        if (crown && rnd() < 0.5) kit.geo(moundGeo(0.3, 0.3, 0.07, 1, 51 + (i % 3)), env.VC, mx, cy + y0 + 0.31, (rnd() - 0.5) * 0.4, 1, 1, 1, { keepColors: true });
      }
    }
  }
  const c = Math.cos(rot), s = Math.sin(rot);
  for (const sx of [-1, 1]) {
    const lx = sx * (r + pw / 2);
    R.ctx.colliders.push({ kind: 'box', x: p.pos[0] + lx * c, z: p.pos[1] - lx * s, hw: pw / 2, hd: dep / 2, rot, y0: g - 0.4, y1: g + spring + r + 1, tag: 'wall' });
  }
}

// ───────────────────────── Säulen ─────────────────────────

function ruinPillar(R: RC, p: PropDef): void {
  const { env } = R;
  const sc = p.scale ?? 1;
  const v = (p.variant ?? 0) % 3;
  const x = p.pos[0], z = p.pos[1];
  const g = R.ground(x, z);
  const rnd = mulberry32(hashString('pillar' + p.pos.join(',')));
  const shaftH = v === 0 ? 3.4 * sc : v === 1 ? 1.9 * sc : 0.6 * sc, cr = 0.36 * sc, col = '#ded8c9', KC = { keepColors: true } as const;
  const kit = new Kit(R.ctx.sink, undefined, 'core', { x, z }), S = env.b2.rockVC;
  ruinColumn(kit.at(x, g, z, rnd() * 3), env, v, sc, shaftH, v === 0 ? 0.03 : 0, rnd);
  if (v !== 0) {
    // umgestürzte Trommeln in einer Reihe, halb eingesunken; beim Stumpf liegt das Kapitell daneben
    const ang = rnd() * Math.PI * 2, n = v === 1 ? 2 : 3;
    for (let i = 0; i < n; i++) {
      const d = 1.15 + i * 0.74, off = (rnd() - 0.5) * 0.2, fx = x + Math.sin(ang) * d + Math.cos(ang) * off, fz = z + Math.cos(ang) * d - Math.sin(ang) * off, yaw = ang + (rnd() - 0.5) * 0.35;
      kit.at(fx, R.ground(fx, fz) + cr * 0.78, fz, yaw, 1, Math.PI / 2).geo(drumGeo(cr * 0.98, cr * 0.95, 0.6, i + 1, shade(col, 0.94), i === n - 1, 0.6), S, 0, -0.3, 0, 1, 1, 1, { ...KC, ry: rnd() * 6 });
      kit.geo(moundGeo(0.42, 0.3, 0.12, 1, 81 + i), env.VC, fx, R.ground(fx, fz) - 0.03, fz, 1, 1, 1, { ...KC, ry: yaw });
    }
    if (v === 2) { const a = ang + 1.5, cx = x + Math.sin(a) * 1.35, cz = z + Math.cos(a) * 1.35; const q = kit.at(cx, R.ground(cx, cz) + 0.3, cz, 0.7, 1, 1.15, 0.3); leafCapital(q, S, cr * 0.87, 0.34, 0, -0.17, 0, col); q.geo(blockGeo(0.95, 0.16, 0.95, 2, shade(col, 0.95), 1, 0.2, 2), S, 0, 0.25, 0, 1, 1, 1, KC); }
  }
  R.ctx.colliders.push({ kind: 'circle', x, z, r: 0.5 * sc, y0: g, y1: g + 0.6 + shaftH, tag: 'wall' });
}

// ───────────────────────── Schutt ─────────────────────────

function rubble(R: RC, p: PropDef, sc: number, collide: boolean): void {
  const rnd = mulberry32(hashString('rubble' + p.pos.join(',')));
  const [x, z] = p.pos;
  const g = R.ground(x, z);
  rubblePile(new Kit(R.ctx.sink, undefined, undefined, { x, z }).at(x, g, z), R.env, sc, rnd, (dx, dz) => R.ground(x + dx, z + dz) - g);
  if (collide) R.ctx.colliders.push({ kind: 'circle', x, z, r: 0.85 * sc, y0: g, y1: g + 0.8 * sc, tag: 'rock', blocksView: false });
}

// ───────────────────────── Bodenplatten ─────────────────────────

function ruinFloor(R: RC, p: PropDef): void {
  const size = p.scale ?? 20;
  const cell = 1.2;
  const n = Math.floor(size / cell);
  const rnd = mulberry32(hashString('floor' + p.pos.join(',')));
  const seal = R.seal;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const x = p.pos[0] - size / 2 + (i + 0.5) * cell, z = p.pos[1] - size / 2 + (j + 0.5) * cell;
    if (seal && Math.abs(x - seal[0]) < 2.4 && Math.abs(z - seal[1]) < 2.4) continue;
    // Verfall nimmt nach außen zu
    const dc = Math.max(Math.abs(x - p.pos[0]), Math.abs(z - p.pos[1])) / (size / 2);
    if (rnd() < 0.08 + dc * dc * 0.42) continue;
    // Platten liegen im Hang: Neigung folgt dem Gelände, Oberkante knapp über dem Gras
    const h = cell / 2, gx = R.ground(x + h, z) - R.ground(x - h, z), gz = R.ground(x, z + h) - R.ground(x, z - h);
    const y = (R.ground(x + h, z) + R.ground(x - h, z) + R.ground(x, z + h) + R.ground(x, z - h)) / 4;
    const kit = new Kit(R.ctx.sink, undefined, 'core', { x: Math.round(x / 6) * 6, z: Math.round(z / 6) * 6 });
    pavingCell(kit.at(x, y + 0.035 - rnd() * 0.03, z, 0, 1, -Math.atan2(gz, cell), Math.atan2(gx, cell)), R.env, cell, rnd);
  }
}

// ───────────────────────── Siegel ─────────────────────────

let voidMat: THREE.MeshBasicMaterial | null = null;

function ruinSeal(R: RC, p: PropDef): void {
  const { ctx, env } = R;
  const [x, z] = p.pos, rnd = mulberry32(5511), kit = new Kit(ctx.sink, undefined, 'core', { x, z });
  let gmax = -Infinity, gmin = Infinity;
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
    const g = R.ground(x + i * 0.8, z + j * 0.8);
    gmax = Math.max(gmax, g);
    gmin = Math.min(gmin, g);
  }
  const curbTop = gmax + 0.34;
  const inner = 1.1, outer = 1.75;
  // Stufen-Einfassung (statisch)
  for (let q = 0; q < 4; q++) { const kk = kit.at(x, 0, z, (q * Math.PI) / 2).at(0, 0, (inner + outer) / 2); curbRow(kk, env, -outer, inner, gmin - 0.3, curbTop, outer - inner, '#d3cdbe', rnd); }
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
      curbRow(kit.at(cx, 0, cz, nx !== 0 ? Math.PI / 2 : 0), env, -len / 2, len / 2, gside - 0.3, top, d1 - d0 + 0.02, shade('#cbc5b6', 1 - k * 0.03), rnd);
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
  // eingelassene Bronzestifte auf der Einfassung
  for (let q = 0; q < 4; q++) for (let m = -2; m <= 2; m++) kit.at(x, 0, z, (q * Math.PI) / 2).withDetail('fine').part(GEO.sphere(10, 6), env.b2.metal, m * 0.55, curbTop, (inner + outer) / 2, 0.035, 0.012, 0.035, { color: '#8f7645', cast: false });
  const parent = new THREE.Group();
  parent.name = 'ruin.seal';
  ctx.root.add(parent);
  if (p.id) ctx.handles[p.id] = parent;

  // geschlossen: runenverzierte Platte
  const lid = (k: Kit): void => sealLid(k, env, inner * 2 + 0.3, ['moon', 'river', 'oak'].map(symbolGeos), (q, i) => runeStrokes(q, env.b2.metal, i, 0, 0, 0, 0.17, '#8f7645'));
  const kitGroup = (name: string, build: (k: Kit) => void): THREE.Group => { const sink = new GeometrySink(); build(new Kit(sink)); const g = sink.build(); g.name = name; return g; };
  const gClosed = kitGroup('ruin.seal.closed', (k) => lid(k.at(x, curbTop + 0.2, z)));
  gClosed.visible = true;
  parent.add(gClosed);
  ctx.handles['ruin.seal.closed'] = gClosed;

  // offen: dunkle Öffnung mit Treppe, Platte beiseitegeschoben
  if (!voidMat) voidMat = new THREE.MeshBasicMaterial({ color: 0x030303, name: 'b1.void' });
  const dark = voidMat;
  const gOpen = kitGroup('ruin.seal.open', (k) => {
    k.boxB(dark, inner * 2, 0.01, inner * 2, x, gmax + 0.005, z, { cast: false });
    // Innenwände der Öffnung, Stufen von Süden (+z) nach Norden hinab
    for (let q = 0; q < 4; q++) curbRow(k.at(x, 0, z, (q * Math.PI) / 2).at(0, 0, inner - 0.01), env, -inner, inner, gmax, curbTop - 0.02, 0.06, '#8d877a', rnd);
    for (let i = 0; i < 3; i++) {
      const yt = curbTop - 0.16 - i * 0.15;
      if (yt < gmax + 0.03) break;
      curbRow(k.at(x, 0, z + inner - i * 0.36 - 0.18), env, -inner + 0.05, inner - 0.05, gmax, yt, 0.36, shade('#c4bdae', 1 - i * 0.15), rnd);
    }
    // beiseitegeschobene Platte
    lid(k.at(x + 2.75, gmax + 0.36, z + 0.3, 0.35, 1, 0.05, -0.12));
  });
  gOpen.visible = false;
  parent.add(gOpen);
  ctx.handles['ruin.seal.open'] = gOpen;
}

// ───────────────────────── Feuerschale ─────────────────────────

function brazier(R: RC, p: PropDef): void {
  const [x, z] = p.pos;
  const g = R.ground(x, z);
  const sc = p.scale ?? 1;
  oldBrazier(new Kit(R.ctx.sink, undefined, undefined, { x, z }).at(x, g, z, 0.3), R.env, sc, mulberry32(hashString('brz' + x)));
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
    const bx = (rnd() - 0.5) * W, bz = (rnd() - 0.5) * Dp, by = 0.12 + rnd() * 0.2, r = 0.36 + rnd() * 0.16;
    dyn.geo(lm.plain, icoGeo(0.35, 1), PS(bx, by - 0.12, bz, r * 1.5, r * 1.3, r * 1.4, rnd() * 6), { color: '#1c2912' });
    for (let i = 0; i < 58; i++) {
      const a = rnd() * Math.PI * 2, el = rnd() ** 0.8 * 1.85 - 0.35, n = new THREE.Vector3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)), q = r * (0.92 + rnd() * 0.3);
      const right = new THREE.Vector3(-Math.sin(a), (rnd() - 0.5) * 0.7, Math.cos(a)).normalize(), up = new THREE.Vector3().crossVectors(right, n).addScaledVector(n, 0.35).normalize();
      leafQuad(dyn, lm.leaf, [bx + n.x * q, by + n.y * q, bz + n.z * q], right, up, 0.2 + rnd() * 0.13, mix(el > 0.7 ? '#4f7030' : '#2c4520', el > 0.7 ? '#7c9a48' : '#4a6a2c', rnd()), rnd() * 6);
    }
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
  const sg = mossy(carvedStoneGeo(Math.floor(rnd() * 1000)), '#b4afa3', 1, 1, 1, 1.05);
  applyBoxUV(sg, 1.3);
  const monolith = new THREE.Mesh(sg, b2mats(ctx.mats).rockVC);
  monolith.name = 'monolith';
  monolith.castShadow = monolith.receiveShadow = true;
  group.add(monolith);
  for (let k = 0; k < 5; k++) {
    const a = rnd() * Math.PI * 2;
    dyn.geo(lm.plain, icoGeo(0.14), PS(Math.sin(a) * 0.45, 0.04, Math.cos(a) * 0.25, 1.4, 0.5, 1.1, rnd() * 3), { color: MOSS[k % 3] });
  }
  const zf = 0.242;
  const sym = sp.variant ?? 'moon';
  const geos = symbolGeos(sym);
  for (const gg of geos) {
    dyn.geo(lm.plain, gg, P(0.007, 1.071, zf - 0.002), { color: '#c9c2b2' });
    dyn.geo(lm.plain, gg, P(0, 1.08, zf), { color: '#2a2722' });
  }
  dyn.geo(lm.plain, new THREE.RingGeometry(0.355, 0.375, 40), P(0, 1.08, zf - 0.001), { color: '#3a352c' });
  const body = dyn.toGroup('stone');
  // Runenleisten an den Rändern
  const rs = new GeometrySink(), rk = new Kit(rs);
  for (const sx of [-1, 1]) for (let k = 0; k < 5; k++) { const yy = 0.32 + k * 0.23; runeStrokes(rk, R.env.b2.rockVC, k + (sx > 0 ? 3 : 0), sx * 0.31 * (1 - 0.2 * ((yy + 0.35) / 2.2)), yy, zf - 0.008, 0.13, '#4a443a'); }
  body.add(rs.build());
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
