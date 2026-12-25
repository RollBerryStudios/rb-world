import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { PropDef, RegionDef, Vec2 } from '../../data/types';
import { sharedNoise } from '../../core/noise';
import { MINE_ENTRANCE_BOXES, segmentBox } from '../../world/footprints';
import { addFire, useEmbers } from './b2_fx';
import { GEO, Kit, boxCol, circleCol, hashUnit, rngFor, rotXZ, shade } from './b2_kit';
import { brokenStakeGeo, campFire, crudeRack, goblinTent, mineCrags, mineFrame, pickaxeGeo, spoilGeo, spoilRocks, wolfDen } from './camp_parts';
import { crudeStakeGeo, ironGate, lashingGeo, minePost, ragGeo, skullAt } from './dungeon_parts';
import { bucketAt } from './furniture_parts';
import { crateAt } from './outdoor_build';
import { logGeo, moundGeo, poleGeo } from './outdoor_parts';
import { cragGeo } from './rock_parts';
import { fernGeo, padlockAt } from './wild_parts';
import { bonePile, bonesScatter, mineCart, partEnv, pawPrint, railTrack, rubbleCluster, skullTotem, sleepingFur, type PartEnv } from './dnd_parts';
import type { BuildContext, SinkDetail } from './sink';
import { GeometrySink } from './sink';
import { indexGeometry } from './staticlod';

/**
 * Außenbereich der D&D-Erweiterung: Wolfsbau (Felsnase mit Höhle), Goblinlager (Zelte, Palisadenreste,
 * brennendes Lagerfeuer mit Licht und Rauch, Waffenständer, Totem), Stollenmundloch (Holzrahmen im Fels,
 * Gittertor als Handle `portal.mine.gate`, Gleise, Lore, Abraumhalde), Bodenflecken, Pfotenspuren,
 * Knochen und umgestürzte Stämme. Wird VOR `buildOutdoorProps` aufgerufen (gemeinsames `flushFx`).
 * Kollider entsprechen den Formen in `src/world/footprints.ts` (Navigation/Tests).
 */

interface Env extends PartEnv {
  ctx: BuildContext;
  h(x: number, z: number): number;
  hmin(x: number, z: number, r: number): number;
  decals: THREE.BufferGeometry[];
}

interface Frame {
  k: Kit;
  x: number;
  y: number;
  z: number;
  rot: number;
  s: number;
  rnd: () => number;
}

type Builder = (p: PropDef, e: Env) => void;

const KC = { keepColors: true } as const;

export const ADVENTURE_PROP_TYPES = [
  'wolf_den', 'trampled_ground', 'bone_pile', 'paw_prints', 'log_fallen', 'log_seat', 'campfire_lit', 'goblin_tent', 'palisade',
  'weapon_rack_crude', 'skull_totem', 'sleeping_furs', 'mine_entrance', 'mine_rails', 'mine_cart_out', 'spoil_heap',
] as const;

export function buildAdventureProps(region: RegionDef, ctx: BuildContext): void {
  const hf = ctx.hf;
  const e: Env = {
    ...partEnv(ctx.mats),
    ctx,
    h: (x, z) => (hf ? hf.heightAt(x, z) : 0),
    hmin(x, z, r) {
      let m = this.h(x, z);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        m = Math.min(m, this.h(x + Math.cos(a) * r, z + Math.sin(a) * r));
      }
      return m;
    },
    decals: [],
  };
  for (const p of region.props) {
    const fn = BUILDERS[p.type];
    if (fn) fn(p, e);
  }
  flushDecals(e);
}

/** Detailstufe je Abenteuer-Requisite (PERF2): Kleinkram 'detail', prägende Bauten (Mine, Palisade, Zelte) Kern */
const ADV_DETAIL: Partial<Record<string, SinkDetail>> = {
  bone_pile: 'detail', weapon_rack_crude: 'detail', skull_totem: 'detail', sleeping_furs: 'detail', mine_cart_out: 'detail',
  campfire_lit: 'detail',
};

function frame(p: PropDef, e: Env, footprint = 0.5, sink = 0): Frame {
  const [x, z] = p.pos;
  const y = e.hmin(x, z, footprint) - sink;
  const rot = p.rot ?? 0;
  const s = p.scale ?? 1;
  // Bezugspunkt = Standort (eine Detailzelle je Requisite); Kleinkram-Typen als 'detail' (PERF2)
  const k = new Kit(e.ctx.sink, undefined, ADV_DETAIL[p.type], { x, z }).at(x, y, z, rot, s);
  return { k, x, y, z, rot, s, rnd: rngFor(`${p.type}|${x.toFixed(2)}|${z.toFixed(2)}`) };
}

function col(e: Env, f: Frame, lx: number, lz: number, hw: number, hd: number, h: number, tag = 'prop', id?: string, view = true): void {
  const [x, z] = rotXZ(f.x, f.z, f.rot, lx * f.s, lz * f.s);
  e.ctx.colliders.push(boxCol(x, z, hw * f.s, hd * f.s, f.rot, f.y - 0.5, f.y + h * f.s, tag, id, view ? undefined : false));
}

function ccol(e: Env, f: Frame, r: number, h: number, tag = 'prop', view = true): void {
  e.ctx.colliders.push(circleCol(f.x, f.z, r * f.s, f.y - 0.5, f.y + h * f.s, tag, undefined, view ? undefined : false));
}

// ───────────────────────────── Bodenflecken (zertretenes Gras, Lagerboden, Kies) ─────────────────────────────

let decalMat: THREE.MeshStandardMaterial | null = null;

const DECAL_COLORS: [string, string][] = [
  ['#6a5a40', '#7a6a48'], // zertretenes Gras / Erde
  ['#4a3e30', '#5e5040'], // Lagerboden mit Asche
  ['#7e786c', '#8e8676'], // Kies am Stollen
];

function groundDecal(e: Env, cx: number, cz: number, radius: number, variant: number, seed: number): void {
  const step = 0.45;
  const n = Math.ceil((radius * 2) / step);
  const pos: number[] = [];
  const colr: number[] = [];
  const idx: number[] = [];
  const [ca, cb] = DECAL_COLORS[variant % DECAL_COLORS.length].map((c) => new THREE.Color(c));
  const c = new THREE.Color();
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const x = cx - radius + i * step;
      const z = cz - radius + j * step;
      const d = Math.hypot(x - cx, z - cz) / radius;
      const edge = 1 - Math.min(1, Math.max(0, (d - 0.55 - sharedNoise.noise2(x * 0.3 + seed, z * 0.3) * 0.18) / 0.4));
      const nn = sharedNoise.noise2(x * 0.8 + seed, z * 0.8 - seed) * 0.5 + 0.5;
      c.copy(ca).lerp(cb, nn);
      pos.push(x, e.h(x, z) + 0.035, z);
      colr.push(c.r, c.g, c.b, Math.max(0, edge) * (0.75 + 0.25 * nn));
    }
  }
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i;
      idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  e.decals.push(g.toNonIndexed());
}

function flushDecals(e: Env): void {
  if (!e.decals.length) return;
  if (!decalMat) {
    decalMat = new THREE.MeshStandardMaterial({
      vertexColors: true, transparent: true, depthWrite: false, roughness: 0.97,
      map: e.b2.earthVC.map ?? null, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
  }
  for (const g of e.decals) {
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      uv[i * 2] = p.getX(i) / 2.5;
      uv[i * 2 + 1] = p.getZ(i) / 2.5;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  const raw = mergeGeometries(e.decals, false);
  e.decals.length = 0;
  if (!raw) return;
  const merged = indexGeometry(raw);
  merged.computeBoundingSphere();
  const m = new THREE.Mesh(merged, decalMat);
  m.name = 'ground-decals';
  m.receiveShadow = true;
  m.renderOrder = 1;
  e.ctx.root.add(m);
}

// ───────────────────────────── Builder ─────────────────────────────

const BUILDERS: Record<string, Builder> = {
  wolf_den(p, e) {
    const f = frame(p, e, 2.5, 0.4);
    const { rnd } = f;
    wolfDen(f.k.at(0, 0, 0, 0, 1.15), e, rnd);
    bonesScatter(f.k.at(0.4, 0.42, 2.8), e, rnd, 8, 0.6, true);
    ccol(e, f, 3.3, 3.8, 'rock');
  },

  trampled_ground(p, e) {
    groundDecal(e, p.pos[0], p.pos[1], p.scale ?? 6, p.variant ?? 0, hashUnit(`${p.pos}`) * 50);
  },

  bone_pile(p, e) {
    const f = frame(p, e, 0.5);
    bonePile(f.k, e, f.rnd, 1);
  },

  paw_prints(p, e) {
    const pts = p.points ?? [];
    const rnd = rngFor(`paws|${pts.length}|${pts[0]}`);
    const k = new Kit(e.ctx.sink);
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const yaw = Math.atan2(bx - ax, bz - az);
      for (let t = 0.2; t < len; t += 0.42) {
        const side = Math.round(t / 0.42) % 2 ? 1 : -1;
        const x = ax + ((bx - ax) * t) / len + Math.cos(yaw) * side * 0.14 + (rnd() - 0.5) * 0.12;
        const z = az + ((bz - az) * t) / len - Math.sin(yaw) * side * 0.14 + (rnd() - 0.5) * 0.12;
        pawPrint(k, e, x, e.h(x, z), z, yaw + (rnd() - 0.5) * 0.3, 1);
      }
    }
  },

  log_fallen(p, e) {
    const f = frame(p, e, 1.5, 0.05);
    const { k, rnd } = f;
    const L = 4.2;
    k.geo(logGeo(5, 14), e.W, 0, 0.3, 0, 0.32, 0.32, L, KC);
    // Aststümpfe und ein liegengebliebener Ast
    for (let i = 0; i < 5; i++) {
      const z = -L / 2 + 0.6 + i * 0.72, a = 0.3 + ((i * 2.4) % 2.5), l = i === 3 ? 1.0 : 0.22 + rnd() * 0.3, c = Math.cos(a), s = Math.sin(a);
      k.geo(poleGeo([[c * 0.24, 0.3 + s * 0.24, z], [c * (0.3 + l * 0.5), 0.3 + s * (0.3 + l * 0.45), z + l * 0.2], [c * (0.3 + l), 0.3 + s * (0.3 + l * 0.7), z + l * 0.45]], 0.055, i === 3 ? 0.016 : 0.036, i, '#6a5440', 7), e.W, 0, 0, 0, 1, 1, 1, KC);
    }
    // Moos, Baumschwämme, Farn, Pilze
    k.geo(moundGeo(0.24, 1.15, 0.07, 1, 41), e.VC, 0.03, 0.575, 0.15, 1, 1, 1, KC);
    k.geo(moundGeo(0.2, 0.5, 0.05, 1, 42), e.VC, -0.05, 0.585, -1.45, 1, 1, 1, KC);
    for (let i = 0; i < 6; i++) k.part(GEO.hemi(10, 4), e.VC, 0.3, 0.2 + (i % 3) * 0.09, 0.6 + i * 0.14, 0.085 - (i % 3) * 0.018, 0.022, 0.07, { color: shade('#c08a52', 0.85 + (i % 3) * 0.16), rz: -0.15 });
    for (const [x, z, a] of [[0.46, -0.9, 0.4], [-0.45, 0.6, 2.4], [-0.42, -1.5, 4.0]]) k.geo(fernGeo(Math.floor(a) % 3), e.b2.leaf, x, 0.0, z, 0.8, 0.8, 0.8, { ...KC, ry: a });
    col(e, f, 0, 0, 0.35, 2.1, 0.7, 'prop', undefined, false);
  },

  /** Sitzklotz am Lagerfeuer: 45 cm hoher Stammabschnitt mit hellen Jahresringen (ohne Kollision – darauf sitzt jemand) */
  log_seat(p, e) {
    const f = frame(p, e, 0.5);
    f.k.geo(logGeo(3, 4), e.W, 0, 0.225, 0, 0.225, 0.225, 0.452, { ...KC, rx: Math.PI / 2, ry: f.rnd() * 3 });
    f.k.geo(moundGeo(0.36, 0.34, 0.05, 0.7, 43), e.VC, 0, -0.01, 0, 1, 1, 1, KC);
  },

  campfire_lit(p, e) {
    const f = frame(p, e, 0.8);
    const { k, rnd } = f;
    campFire(k, e, rnd);
    k.part(GEO.hemi(10, 3), e.b2.ember('#ff7a2a', 2.6), 0, 0.02, 0, 0.3, 0.07, 0.3, {});
    useEmbers(e.ctx);
    addFire(e.ctx, k.point(0, 0.12, 0), 1.05, '#ff8a2a', 1.1, 91);
    const fire = k.point(0, 0.7, 0);
    e.ctx.lights.push({ pos: fire, color: 0xff8a3a, intensity: 3.2, distance: 14, kind: 'fire', flicker: true });
    e.ctx.smoke.push({ pos: k.point(0, 1.2, 0), scale: 1.3 });
    ccol(e, f, 0.75, 0.6, 'prop', false);
  },

  goblin_tent(p, e) {
    const f = frame(p, e, 1.3, 0.05);
    const { k, rnd } = f;
    const v = p.variant ?? 0;
    goblinTent(k, e, v, rnd);
    sleepingFur(k.at(0.2, 0.02, 0.1, 0.4, 0.8), e, rnd, v);
    ccol(e, f, 1.55, 2.3);
  },

  palisade(p, e) {
    const pts = p.points ?? [];
    if (pts.length < 2) return;
    const rnd = rngFor(`palisade|${pts[0]}|${p.variant ?? 0}`);
    const k = new Kit(e.ctx.sink);
    const colors = ['#745a3e', '#675039', '#7d6344'];
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const yaw = Math.atan2(bx - ax, bz - az), nx = Math.cos(yaw), nz = -Math.sin(yaw);
      const n = Math.floor(len / 0.3), railY = [0.55, 1.22];
      for (let q = 0; q <= n; q++) {
        const t = (q / Math.max(1, n)) * len, side = (q % 2 ? 1 : -1) * 0.02;
        const x = ax + ((bx - ax) * t) / len + nx * side, z = az + ((bz - az) * t) / len + nz * side, y = e.h(x, z);
        const broken = rnd() < 0.15, r = [0.105, 0.118, 0.13][Math.floor(rnd() * 3)], seed = Math.floor(rnd() * 6), tone = colors[Math.floor(rnd() * 3)];
        const h = broken ? 0.7 + Math.floor(rnd() * 5) * 0.1 : 1.7 + Math.floor(rnd() * 7) * 0.1;
        const o = { ...KC, ry: yaw + rnd() * 3, rx: (rnd() - 0.5) * (broken ? 0.3 : 0.1), rz: (rnd() - 0.5) * 0.08 };
        k.geo(broken ? brokenStakeGeo(h, r, seed % 3, tone) : crudeStakeGeo(h, r, seed, tone), e.W, x, y, z, 1, 1, 1, o);
        // Bindung an den Querstangen, hier und da ein Schädel oder Lappen
        if (q % 3 === 1) for (const ry of railY) if (h > ry) k.geo(lashingGeo(r + 0.012, 4), e.VC, x + nx * 0.04, y + ry, z + nz * 0.04, 1.15, 1, 1.15, KC);
        if (!broken && rnd() < 0.09) skullAt(k, e, x, y + h - 0.13, z, yaw + Math.PI / 2, 1.15, rnd() < 0.4);
        else if (!broken && rnd() < 0.08) k.geo(ragGeo(seed, '#6d2f22'), e.b2.fabricVC, x + nx * 0.13, y + 1.25, z + nz * 0.13, 0.8, 0.8, 0.8, { ...KC, ry: yaw + Math.PI / 2, rx: Math.PI / 2 });
      }
      // Querstangen folgen dem Gelände, zu beiden Seiten versetzt
      for (const [j, ry] of railY.entries()) {
        const s = j ? 1 : -1, m = Math.max(2, Math.ceil(len / 1.2)), path: [number, number, number][] = [];
        for (let q = 0; q <= m; q++) { const t = q / m, x = ax + (bx - ax) * t + nx * s * 0.13, z = az + (bz - az) * t + nz * s * 0.13; path.push([x, e.h(x, z) + ry + (q % 2 ? 0.025 : -0.015), z]); }
        k.geo(poleGeo(path, 0.05, 0.038, i * 3 + j, '#5f4932', 8), e.W, 0, 0, 0, 1, 1, 1, KC);
      }
      const c = segmentBox(pts[i], pts[i + 1], 0.4, Math.min(e.h(ax, az), e.h(bx, bz)) - 0.5, Math.max(e.h(ax, az), e.h(bx, bz)) + 2.0, { tag: 'fence', blocksView: false }, 0.2, 0.2);
      if (c) e.ctx.colliders.push(c);
    }
  },

  weapon_rack_crude(p, e) {
    const f = frame(p, e, 0.8);
    crudeRack(f.k, e);
    col(e, f, 0, 0, 0.8, 0.25, 1.6);
  },

  skull_totem(p, e) {
    const f = frame(p, e, 0.3);
    skullTotem(f.k, e, f.rnd, 2.2);
    ccol(e, f, 0.25, 2.3);
  },

  sleeping_furs(p, e) {
    const f = frame(p, e, 0.8, -0.02);
    sleepingFur(f.k, e, f.rnd, 0);
    sleepingFur(f.k.at(1.1, 0, 0.4, 0.6), e, f.rnd, 1);
  },

  mine_entrance(p, e) {
    const [gx, gz] = p.pos;
    const rot = p.rot ?? 0;
    const y0 = e.h(gx, gz);
    const k = new Kit(e.ctx.sink).at(gx, y0, gz, rot);
    const rnd = rngFor('mine_entrance');
    mineCrags(k, e);
    // Stollen hinter dem Tor: Fels innen, Türstöcke, Gleise ins Dunkel
    // Kurzer Stollenmund (1,2 m) mit dunkler Fläche direkt dahinter, damit der Hang nicht durchscheint
    const tw = 2.5;
    const th = 2.9;
    const td = 1.25;
    k.boxB(e.b2.rockVC, 0.4, th + 0.3, td, -tw / 2 - 0.2, -0.3, -td / 2, { color: '#6a655c' });
    k.boxB(e.b2.rockVC, 0.4, th + 0.3, td, tw / 2 + 0.2, -0.3, -td / 2, { color: '#6a655c' });
    k.boxB(e.b2.rockVC, tw + 0.8, 0.4, td, 0, th, -td / 2, { color: '#5e5a52' });
    k.boxB(e.VC, tw, 0.04, td, 0, -0.02, -td / 2, { color: '#4a4036' });
    k.box(e.b2.void, tw + 0.4, th + 0.3, 0.05, 0, th / 2, -td + 0.02, {});
    for (const sx of [-1, 1]) {
      k.geo(cragGeo(90 + sx, 0.34, 0.75, 0.6, '#7d766a', 0, 6, 0.6), e.b2.rockVC, sx * (tw / 2 + 0.12), 0.55, -0.6, 1, 1, 1, { ...KC, uvScale: 1.4 });
      k.geo(cragGeo(93 + sx, 0.3, 0.8, 0.6, '#716a5f', 0, 6, 0.6), e.b2.rockVC, sx * (tw / 2 + 0.12), 1.9, -0.65, 1, 1, 1, { ...KC, uvScale: 1.4 });
      minePost(k.at(sx * (tw / 2 - 0.14), 0, -0.75), e, th - 0.2, 0.115, 3 + sx, '#5a452f');
    }
    k.geo(poleGeo([[-tw / 2 - 0.08, th - 0.1, -0.75], [0, th - 0.125, -0.75], [tw / 2 + 0.08, th - 0.1, -0.75]], 0.125, 0.115, 5, '#54402c', 10), e.W, 0, 0, 0, 1, 1, 1, KC);
    for (let i = 0; i < 8; i++) k.boxB(e.W, 0.29, 0.035, td - 0.1, -tw / 2 + 0.16 + i * 0.31, th + 0.02, -td / 2, { color: shade('#4c3a28', 0.8 + ((i * 3) % 4) * 0.1) });
    railTrack(k, e, [new THREE.Vector3(0, 0.02, -td + 0.08), new THREE.Vector3(0, 0.02, 0.3)], rnd);
    mineFrame(k, e, e.mats.lanternGlass);
    e.ctx.lights.push({ pos: k.at(1.8, 2.1, 0.3).point(0, 0.12, 0.1), color: 0xffb860, intensity: 1.8, distance: 9, kind: 'lantern', nightOnly: true, flicker: true });
    // Gittertor (Handle `portal.mine.gate`; Scharnier links, öffnet nach innen)
    const gate = new THREE.Group();
    gate.name = 'portal.mine.gate';
    const [hx, hz] = rotXZ(gx, gz, rot, -1.22, -0.05);
    gate.position.set(hx, y0, hz);
    gate.rotation.y = rot;
    const leaf = new THREE.Group();
    leaf.name = 'leaf';
    const ls = new GeometrySink();
    const lk = new Kit(ls);
    const w = 2.44;
    const gh = 2.75;
    const rust = '#5a4232';
    ironGate(lk, e, w, gh, 16, true, rust, false);
    // Riegel und Vorhängeschloss (Kind 'lock', ausgeblendet nach dem Aufschließen)
    lk.boxB(e.b2.metal, 0.44, 0.055, 0.03, w - 0.15, 1.1, 0.055, { color: '#38322e' });
    for (const x of [w - 0.3, w - 0.02]) lk.boxB(e.b2.metal, 0.03, 0.12, 0.05, x, 1.068, 0.055, { color: '#6a625a' });
    leaf.add(ls.build());
    const lock = new THREE.Group();
    lock.name = 'lock';
    const lks = new GeometrySink();
    const lkk = new Kit(lks);
    padlockAt(lkk, e, w - 0.1, 0.96, 0.1, 1.15);
    lock.add(lks.build());
    leaf.add(lock);
    gate.add(leaf);
    e.ctx.root.add(gate);
    e.ctx.handles['portal.mine.gate'] = gate;
    e.ctx.doors['portal.mine'] = { pivot: leaf, openAngle: 1.45 };
    // Kollider wie in footprints (Felsflanken, Fels hinter dem Tor, Torlinie)
    for (const b of MINE_ENTRANCE_BOXES) {
      const [cx, cz] = rotXZ(gx, gz, rot, b.x, b.z);
      e.ctx.colliders.push(boxCol(cx, cz, b.hw, b.hd, rot, y0 - 1, y0 + b.h, b.tag, b.id ?? p.id));
    }
    // Marker für das Spiel
    if (p.id && !e.ctx.handles[p.id]) {
      const m = new THREE.Object3D();
      m.name = p.id;
      m.position.set(gx, y0, gz);
      e.ctx.root.add(m);
      e.ctx.handles[p.id] = m;
    }
    // Werkzeug am Eingang
    k.geo(pickaxeGeo(), e.b2.metal, -1.78, 0, 0.95, 1.05, 1.05, 1.05, { ...KC, rx: -0.42, ry: 0.35 });
    k.geo(pickaxeGeo(), e.b2.metal, -2.0, 0, 1.0, 1, 1, 1, { ...KC, rx: -0.45, ry: 0.1 });
    bucketAt(e, k, -1.95, 0, 1.45, true, 1);
    crateAt(e, k, 2.25, 0, 0.95, 0.5, 0.35, '#8a6a48');
    for (let i = 0; i < 2; i++) k.geo(logGeo(6 + i, 6), e.W, 2.95, 0.13 + i * 0.02, 1.85 + i * 0.28, 0.125, 0.125, 1.8, { ...KC, ry: 1.35 + i * 0.12 });
    rubbleCluster(k.at(-2.6, 0, 1.3), e, rnd, 12, 0.8, '#7d776e', 0.22);
    rubbleCluster(k.at(2.9, 0, 1.4), e, rnd, 10, 0.7, '#7d776e', 0.2);
  },

  mine_rails(p, e) {
    const pts = p.points ?? [];
    if (pts.length < 2) return;
    const dense: THREE.Vector3[] = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const n = Math.max(1, Math.ceil(len / 0.6));
      for (let j = 0; j < n; j++) {
        const t = j / n;
        const x = ax + (bx - ax) * t;
        const z = az + (bz - az) * t;
        dense.push(new THREE.Vector3(x, e.h(x, z) + 0.03, z));
      }
    }
    const last: Vec2 = pts[pts.length - 1];
    dense.push(new THREE.Vector3(last[0], e.h(last[0], last[1]) + 0.03, last[1]));
    // Ecken weich
    const smooth: THREE.Vector3[] = [dense[0]];
    for (let i = 1; i + 1 < dense.length; i++) smooth.push(dense[i - 1].clone().add(dense[i].clone().multiplyScalar(2)).add(dense[i + 1]).multiplyScalar(0.25));
    smooth.push(dense[dense.length - 1]);
    railTrack(new Kit(e.ctx.sink), e, smooth, rngFor('mine_rails'), {});
  },

  mine_cart_out(p, e) {
    const f = frame(p, e, 0.8);
    mineCart(f.k, e, 2, f.rnd);
    col(e, f, 0, 0, 0.5, 0.8, 1.2);
  },

  spoil_heap(p, e) {
    const f = frame(p, e, 2.0, 0.3);
    const { k, rnd } = f;
    k.geo(spoilGeo(), e.b2.earthVC, 0, 0.05, 0, 1, 1, 1, { ...KC, uvScale: 1.4 });
    spoilRocks(k, e, rnd);
    ccol(e, f, 2.6, 2.3, 'rock', false);
  },
};
