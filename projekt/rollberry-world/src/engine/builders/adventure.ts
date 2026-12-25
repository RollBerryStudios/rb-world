import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { PropDef, RegionDef, Vec2 } from '../../data/types';
import { sharedNoise } from '../../core/noise';
import { MINE_ENTRANCE_BOXES, segmentBox } from '../../world/footprints';
import { addFire, useEmbers } from './b2_fx';
import { GEO, Kit, boxCol, circleCol, hashUnit, rngFor, rockGeo, rotXZ, shade, WOOD } from './b2_kit';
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
  const step = 0.6;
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
      map: e.b2.rockVC.map ?? null, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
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

// ───────────────────────────── Bauteile ─────────────────────────────

/** Felsmasse (verformter Ikosaeder) mit Moos-Kappe */
function rockMass(k: Kit, e: Env, x: number, y: number, z: number, sx: number, sy: number, sz: number, seed: number, color: string, moss = true, ry = 0): void {
  k.geo(rockGeo(seed, 1, 0.22), e.b2.rockVC, x, y, z, sx, sy, sz, { color, ry, uvScale: 2.2 });
  if (moss) k.geo(rockGeo(seed + 1, 1, 0.25), e.b2.leaf, x + sx * 0.05, y + sy * 0.82, z - sz * 0.05, sx * 0.72, sy * 0.22, sz * 0.66, { color: '#4e6a38', ry });
}

/** Spitzpfahl (Palisade) */
function stake(k: Kit, e: Env, x: number, z: number, h: number, r: number, lean: number, ry: number, color: string): void {
  const kk = k.at(x, 0, z, ry, 1, lean, 0);
  kk.cylB(e.W, r, h, 0, -0.3, 0, { seg: 7, color });
  kk.cone(e.W, r, 0.32, 0, h - 0.3 + 0.16, 0, { seg: 7, color: shade(color, 1.15) });
}

// ───────────────────────────── Builder ─────────────────────────────

const BUILDERS: Record<string, Builder> = {
  wolf_den(p, e) {
    const f = frame(p, e, 2.5, 0.4);
    const { rnd } = f;
    const k = f.k.at(0, 0, 0, 0, 1.15);
    const c1 = '#aca596';
    // Felsnase: Hauptblock hinten, Flanken, überhängender Deckstein über dem Höhlenloch (lokal +Z = Öffnung)
    rockMass(k, e, 0, 1.3, -0.9, 2.9, 2.3, 2.3, 4401, c1);
    rockMass(k, e, -2.0, 0.7, 0.4, 1.5, 1.4, 1.6, 4405, shade(c1, 0.92));
    rockMass(k, e, 2.0, 0.6, 0.3, 1.4, 1.2, 1.5, 4409, shade(c1, 1.05));
    rockMass(k, e, 0.1, 2.3, 0.7, 1.9, 0.7, 1.3, 4413, shade(c1, 0.97));
    // Höhlenloch: dunkle Öffnung mit Erdschwelle
    k.part(GEO.custom('denHole', () => new THREE.CircleGeometry(1, 16, 0, Math.PI)), e.b2.void, 0, 0.35, 1.45, 0.85, 1.05, 1, {});
    k.part(GEO.hemi(10, 3), e.b2.leaf, 0, 0.32, 1.7, 1.2, 0.18, 0.8, { color: '#5a4a34' });
    // Wurzeln und Gestrüpp
    for (let i = 0; i < 5; i++) {
      const a = -1.2 + i * 0.6;
      k.rod(e.W, Math.sin(a) * 1.6, 2.4, 1.0 + Math.cos(a) * 0.2, Math.sin(a) * 1.9, 1.5, 1.6, 0.04, { seg: 4, color: '#5a4430' });
    }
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
    k.cyl(e.W, 0.32, L, 0, 0.3, 0, { rx: Math.PI / 2, seg: 10, color: '#5e4a36', top: 0.85 });
    k.cylB(e.W, 0.3, 0.02, 0, 0.3, L / 2, { rx: Math.PI / 2, seg: 10, color: '#a88a62' });
    for (let i = 0; i < 4; i++) {
      const z = -L / 2 + 0.5 + i * 1.0;
      const a = rnd() * Math.PI;
      k.rod(e.W, 0, 0.45, z, Math.cos(a) * 0.9, 0.5 + Math.sin(a) * 0.5, z + 0.3, 0.05, { seg: 4, color: '#5a4632' });
    }
    k.geo(rockGeo(4471, 1, 0.25), e.b2.leaf, 0.05, 0.55, 0.2, 0.3, 0.1, 1.4, { color: '#4e6a38' });
    col(e, f, 0, 0, 0.35, 2.1, 0.7, 'prop', undefined, false);
  },

  /** Sitzklotz am Lagerfeuer: 45 cm hoher Stammabschnitt mit hellen Jahresringen (ohne Kollision – darauf sitzt jemand) */
  log_seat(p, e) {
    const f = frame(p, e, 0.5);
    const { k, rnd } = f;
    k.cylB(e.W, 0.23, 0.45, 0, 0, 0, { seg: 10, color: '#5e4a36', ry: rnd() * 3 });
    k.cylB(e.W, 0.215, 0.012, 0, 0.445, 0, { seg: 10, color: '#b89a6c' });
    k.cylB(e.W, 0.12, 0.004, 0.02, 0.458, -0.01, { seg: 8, color: '#a2845a' });
    k.cylB(e.W, 0.04, 0.004, 0.02, 0.463, -0.01, { seg: 6, color: '#8a6c46' });
  },

  campfire_lit(p, e) {
    const f = frame(p, e, 0.8);
    const { k, rnd } = f;
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      k.geo(rockGeo(4500 + i, 0, 0.3), e.b2.rockVC, Math.cos(a) * 0.62, 0.07, Math.sin(a) * 0.62, 0.17, 0.14, 0.15, { color: shade('#8a8478', 0.75 + rnd() * 0.3) });
    }
    k.cylB(e.VC, 0.55, 0.03, 0, -0.01, 0, { color: '#2a2622', seg: 14 });
    for (let i = 0; i < 5; i++) k.cyl(e.W, 0.06, 0.7, 0, 0.12, 0, { rz: Math.PI / 2 - 0.35, ry: i * 1.25 + rnd() * 0.3, color: i % 2 ? '#3a2a1e' : '#4a3626', seg: 6 });
    k.part(GEO.hemi(10, 3), e.b2.ember('#ff7a2a', 2.6), 0, 0.02, 0, 0.36, 0.1, 0.36, {});
    useEmbers(e.ctx);
    addFire(e.ctx, k.point(0, 0.12, 0), 1.05, '#ff8a2a', 1.1, 91);
    // Bratspieß mit Fleisch
    for (const sx of [-1, 1]) {
      k.rod(e.W, sx * 0.85, 0, -0.05, sx * 0.8, 1.15, 0, 0.04, { seg: 5, color: '#5a4430' });
      k.rod(e.W, sx * 0.8, 1.0, 0, sx * 0.92, 1.25, 0, 0.03, { seg: 4, color: '#5a4430' });
    }
    k.rod(e.b2.metal, -1.0, 1.12, 0, 1.0, 1.12, 0, 0.02, { seg: 5, color: '#3a3836' });
    k.sphere(e.VC, 0.22, 0.14, 0.14, 0.05, 1.08, 0, { color: '#6a3a22' });
    // Sitzsteine/-stämme
    k.cyl(e.W, 0.18, 1.3, -1.7, 0.18, 0.6, { rz: Math.PI / 2, ry: 0.5, color: '#6a5440', seg: 8 });
    k.geo(rockGeo(4520, 1, 0.25), e.b2.rockVC, 1.6, 0.25, -0.9, 0.4, 0.3, 0.35, { color: '#8a8478' });
    const fire = k.point(0, 0.7, 0);
    e.ctx.lights.push({ pos: fire, color: 0xff8a3a, intensity: 3.2, distance: 14, kind: 'fire', flicker: true });
    e.ctx.smoke.push({ pos: k.point(0, 1.2, 0), scale: 1.3 });
    ccol(e, f, 0.75, 0.6, 'prop', false);
  },

  goblin_tent(p, e) {
    const f = frame(p, e, 1.3, 0.05);
    const { k, rnd } = f;
    const v = p.variant ?? 0;
    const hides = ['#6a5a46', '#5a4a3a', '#7a6852', '#4e4236'];
    const R = 1.45;
    const H = 2.15;
    const poles = v === 1 ? 4 : 6;
    // Stangen
    for (let i = 0; i < poles; i++) {
      const a = (i / poles) * Math.PI * 2 + 0.3;
      k.rod(e.W, Math.cos(a) * R, -0.05, Math.sin(a) * R, Math.cos(a) * -0.18, H + 0.35, Math.sin(a) * -0.18, 0.045, { seg: 5, color: '#5a4630' });
    }
    // Häute (Paneele zwischen den Stangen), vorne offen
    const panels = 8;
    for (let i = 0; i < panels; i++) {
      const a0 = (i / panels) * Math.PI * 2;
      const a1 = ((i + 1) / panels) * Math.PI * 2;
      const mid = (a0 + a1) / 2;
      // Öffnung bei lokal +Z (a = π/2)
      if (Math.abs(Math.atan2(Math.sin(mid - Math.PI / 2), Math.cos(mid - Math.PI / 2))) < 0.45) continue;
      const g = new THREE.BufferGeometry();
      const r0 = R * (0.98 + rnd() * 0.06);
      const pts = [Math.cos(a0) * r0, 0.05, Math.sin(a0) * r0, Math.cos(a1) * r0, 0.05, Math.sin(a1) * r0, 0, H, 0];
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
      g.computeVertexNormals();
      k.geo(g, e.b2.fabricVC, 0, 0, 0, 1, 1, 1, { uv: 'keep', color: shade(hides[(i + v) % hides.length], 0.85 + rnd() * 0.25) });
    }
    // Flicken, Zeltöffnung (dunkel), Knochenschmuck
    k.part(GEO.custom('tentDoor', () => new THREE.CircleGeometry(1, 10, 0, Math.PI)), e.b2.void, 0, 0.02, R * 0.62, 0.5, 1.2, 1, { rx: -0.42 });
    for (let i = 0; i < 4; i++) k.box(e.b2.fabricVC, 0.35, 0.3, 0.02, (rnd() - 0.5) * 1.6, 0.5 + rnd() * 0.8, -R * 0.55, { color: shade('#8a7458', 0.8 + rnd() * 0.3), ry: rnd() - 0.5, rx: 0.5 });
    if (v === 2) {
      k.sphere(e.VC, 0.1, 0.09, 0.11, 0, H + 0.42, 0, { color: '#d8ccb0' });
      for (const sx of [-1, 1]) k.sphere(e.b2.void, 0.022, 0.022, 0.012, sx * 0.04, H + 0.44, 0.1, {});
    }
    for (let i = 0; i < 3; i++) k.cyl(e.VC, 0.012, 0.12, -0.3 + i * 0.3, H - 0.6, R * 0.35, { seg: 4, color: '#d8ccb0', rz: 0.4 });
    // Abspannleinen und Heringe
    for (const a of [0.9, 2.2, 4.0, 5.3]) {
      const x = Math.cos(a) * (R + 0.9);
      const z = Math.sin(a) * (R + 0.9);
      k.rod(e.VC, Math.cos(a) * R * 0.6, H * 0.55, Math.sin(a) * R * 0.6, x, 0.05, z, 0.008, { seg: 3, color: '#a08a60' });
      k.cylB(e.W, 0.025, 0.18, x, -0.05, z, { seg: 4, color: '#5a4630' });
    }
    sleepingFur(k.at(0.2, 0.02, 0.1, 0.4, 0.8), e, rnd, v);
    ccol(e, f, 1.55, 2.3);
  },

  palisade(p, e) {
    const pts = p.points ?? [];
    if (pts.length < 2) return;
    const rnd = rngFor(`palisade|${pts[0]}|${p.variant ?? 0}`);
    const k = new Kit(e.ctx.sink);
    const colors = ['#6a5238', '#5e4834', '#735a3e'];
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const yaw = Math.atan2(bx - ax, bz - az);
      for (let t = 0; t <= len; t += 0.34) {
        const x = ax + ((bx - ax) * t) / len;
        const z = az + ((bz - az) * t) / len;
        const broken = rnd() < 0.18;
        const h = broken ? 0.7 + rnd() * 0.5 : 1.6 + rnd() * 0.6;
        const lean = (rnd() - 0.5) * (broken ? 0.4 : 0.12);
        stake(k.at(0, e.h(x, z), 0), e, x, z, h, 0.11 + rnd() * 0.03, lean, yaw, colors[Math.floor(rnd() * 3)]);
      }
      // Querlatten (Bindung)
      for (const y of [0.55, 1.25]) {
        const ya = e.h(ax, az) + y;
        const yb = e.h(bx, bz) + y;
        k.rod(e.W, ax, ya, az, bx, yb, bz, 0.05, { seg: 5, color: '#4e3c2a' });
      }
      const c = segmentBox(pts[i], pts[i + 1], 0.4, Math.min(e.h(ax, az), e.h(bx, bz)) - 0.5, Math.max(e.h(ax, az), e.h(bx, bz)) + 2.0, { tag: 'fence', blocksView: false }, 0.2, 0.2);
      if (c) e.ctx.colliders.push(c);
    }
  },

  weapon_rack_crude(p, e) {
    const f = frame(p, e, 0.8);
    const { k, rnd } = f;
    for (const sx of [-1, 1]) {
      k.rod(e.W, sx * 0.75, -0.1, 0, sx * 0.72, 1.45, 0, 0.06, { seg: 5, color: '#5a4630' });
      k.rod(e.W, sx * 0.72, 1.3, 0, sx * 0.86, 1.62, 0, 0.035, { seg: 4, color: '#5a4630' });
    }
    k.rod(e.W, -0.9, 1.4, 0, 0.9, 1.42, 0, 0.04, { seg: 5, color: '#4e3c2a' });
    // Speere, Krummsäbel, Axt, Schild
    for (let i = 0; i < 4; i++) {
      const x = -0.6 + i * 0.32;
      k.rod(e.W, x, 0.0, 0.3, x + 0.05, 1.9, -0.05, 0.022, { seg: 5, color: '#7a5a3a' });
      k.cone(e.b2.metal, 0.035, 0.18, x + 0.055, 1.98, -0.07, { seg: 4, color: '#8a8c90', rx: -0.18 });
    }
    for (let i = 0; i < 2; i++) {
      const kk = k.at(0.3 + i * 0.28, 1.35, 0.06, 0, 1, 0, Math.PI);
      kk.boxB(e.b2.metal, 0.05, 0.75, 0.012, 0, 0, 0, { color: '#9aa0a8', rz: 0.15 });
      kk.boxB(e.VC, 0.04, 0.16, 0.03, 0, -0.16, 0, { color: '#3a2414' });
    }
    const sk = k.at(-0.5, 0.45, 0.32, 0.2, 1, -1.25);
    sk.cylB(e.W, 0.32, 0.04, 0, 0, 0, { seg: 12, color: '#5a3a26' });
    sk.part(GEO.torus(0.06, 4, 16), e.b2.metal, 0, 0.03, 0, 0.32, 0.32, 0.32, { rx: Math.PI / 2, color: '#4a4846' });
    void rnd;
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
    const rock = '#b0a898';
    const T = '#5e4630';
    // Felsflanken und Fels über dem Mundloch (sinken tief ins Gelände)
    rockMass(k, e, -4.3, 1.2, -1.7, 3.0, 3.4, 2.7, 4601, rock);
    rockMass(k, e, -6.4, 0.4, -0.9, 1.8, 1.6, 2.0, 4605, shade(rock, 0.93));
    rockMass(k, e, 4.6, 1.0, -1.5, 3.1, 3.0, 2.6, 4609, shade(rock, 1.04));
    rockMass(k, e, 6.6, 0.2, -0.5, 1.6, 1.3, 1.7, 4613, shade(rock, 0.96));
    rockMass(k, e, 0, 4.1, -2.2, 3.6, 1.8, 2.8, 4617, shade(rock, 0.98));
    rockMass(k, e, -1.8, 3.4, -0.9, 1.4, 0.9, 1.1, 4621, rock, false);
    rockMass(k, e, 2.0, 3.3, -0.8, 1.5, 0.9, 1.1, 4625, rock, false);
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
    for (const sx of [-1, 1]) k.boxB(e.W, 0.2, th - 0.2, 0.2, sx * (tw / 2 - 0.1), 0, -0.75, { color: shade(T, 0.8) });
    k.boxB(e.W, tw + 0.1, 0.2, 0.22, 0, th - 0.22, -0.75, { color: shade(T, 0.75) });
    railTrack(k, e, [new THREE.Vector3(0, 0.02, -td + 0.08), new THREE.Vector3(0, 0.02, 0.3)], rnd);
    // Holzrahmen (Türstock) mit Streben, Schild
    for (const sx of [-1, 1]) {
      k.boxB(e.W, 0.34, 3.35, 0.34, sx * 1.42, -0.3, 0.05, { color: T });
      k.rod(e.W, sx * 1.42, 2.3, 0.05, sx * 0.9, 2.95, 0.05, 0.14, { d: 0.14, color: shade(T, 0.9) });
      k.boxB(e.b2.rockVC, 0.7, 0.3, 0.7, sx * 1.42, -0.25, 0.05, { color: '#7a746a' });
    }
    k.boxB(e.W, 3.6, 0.38, 0.42, 0, 2.95, 0.05, { color: shade(T, 0.85) });
    k.boxB(e.W, 3.2, 0.12, 0.5, 0, 3.33, 0.0, { color: WOOD.dark });
    const sign = k.at(0, 2.45, 0.26);
    sign.boxB(e.W, 1.5, 0.42, 0.05, 0, 0, 0, { color: '#8a6a48' });
    sign.box(e.b2.signText, 1.3, 0.3, 0.01, 0, 0.21, 0.03, { uv: 'keep' });
    for (const sx of [-1, 1]) sign.rod(e.b2.metal, sx * 0.6, 0.42, 0.02, sx * 0.6, 0.5, 0.0, 0.012, { seg: 3, color: '#3a3836' });
    // Grubenlampe am Rahmen (nachts) und Schlägel-und-Eisen-Zeichen
    const lamp = k.at(1.8, 2.1, 0.3);
    lamp.cylB(e.b2.metal, 0.08, 0.04, 0, 0, 0, { seg: 6, color: '#3a3836' });
    lamp.cylB(e.mats.lanternGlass, 0.065, 0.16, 0, 0.04, 0, { seg: 6 });
    lamp.cylB(e.b2.metal, 0.09, 0.08, 0, 0.2, 0, { seg: 6, top: 0.3, color: '#3a3836' });
    e.ctx.lights.push({ pos: lamp.point(0, 0.12, 0.1), color: 0xffb860, intensity: 1.8, distance: 9, kind: 'lantern', nightOnly: true, flicker: true });
    for (const s of [-1, 1]) k.rod(e.b2.metal, -0.25 * s, 3.62, 0.3, 0.25 * s, 4.02, 0.3, 0.05, { d: 0.03, color: '#3a3836' });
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
    lk.boxB(e.b2.metal, w, 0.07, 0.06, w / 2, 0.05, 0, { color: rust });
    lk.boxB(e.b2.metal, w, 0.07, 0.06, w / 2, gh - 0.07, 0, { color: rust });
    lk.boxB(e.b2.metal, w, 0.05, 0.05, w / 2, gh * 0.45, 0, { color: rust });
    for (const xx of [0.03, w - 0.03]) lk.boxB(e.b2.metal, 0.07, gh, 0.07, xx, 0, 0, { color: rust });
    const bars = 16;
    for (let i = 1; i < bars; i++) {
      lk.cylB(e.b2.metal, 0.018, gh, (i * w) / bars, 0, 0, { seg: 5, color: shade(rust, 0.9 + (i % 3) * 0.08) });
      lk.cone(e.b2.metal, 0.03, 0.1, (i * w) / bars, gh + 0.05, 0, { seg: 4, color: rust });
    }
    // Riegel und Vorhängeschloss (Kind 'lock', ausgeblendet nach dem Aufschließen)
    lk.boxB(e.b2.metal, 0.4, 0.07, 0.05, w - 0.15, 1.1, 0.06, { color: '#3a3430' });
    leaf.add(ls.build());
    const lock = new THREE.Group();
    lock.name = 'lock';
    const lks = new GeometrySink();
    const lkk = new Kit(lks);
    lkk.boxB(e.b2.metal, 0.11, 0.13, 0.05, w - 0.1, 0.92, 0.1, { color: '#4a4440' });
    lkk.part(GEO.torus(0.18, 4, 10, Math.PI), e.b2.metal, w - 0.1, 1.05, 0.1, 0.045, 0.06, 0.045, { color: '#5a5450' });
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
    const tk = k.at(-2.1, 0, 1.0, 0.4);
    tk.rod(e.W, 0, 0.02, 0, 0.1, 1.0, -0.35, 0.022, { seg: 5, color: '#6a4a30' });
    tk.part(GEO.cone(6), e.b2.metal, 0.12, 1.0, -0.38, 0.03, 0.3, 0.035, { rz: Math.PI / 2, color: '#5a5654' });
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
    k.geo(rockGeo(4701, 2, 0.12), e.b2.rockVC, 0, 0.3, 0, 2.7, 2.1, 2.3, { color: '#a49c8c', uvScale: 1.6 });
    k.geo(rockGeo(4703, 1, 0.18), e.b2.rockVC, 0.3, 1.7, -0.2, 1.4, 0.9, 1.2, { color: '#968e80', uvScale: 1.6 });
    rubbleCluster(k.at(0, 1.9, 0), e, rnd, 14, 1.2, '#b0a898', 0.3);
    rubbleCluster(k.at(1.8, 0.2, 1.4), e, rnd, 10, 1.0, '#9c9486', 0.26);
    rubbleCluster(k.at(-1.9, 0.2, 1.0), e, rnd, 10, 1.0, '#9c9486', 0.26);
    // Bretter oben am Ende des Gleises
    for (let i = 0; i < 3; i++) k.boxB(e.W, 1.2, 0.05, 0.2, -0.5 + i * 0.3, 2.35, -0.8 + i * 0.1, { color: '#5a4632', ry: 0.3 + i * 0.2 });
    ccol(e, f, 2.6, 2.3, 'rock', false);
  },
};
