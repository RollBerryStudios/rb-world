import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { PropDef, RegionDef } from '../../data/types';
import type { BuildContext, SinkDetail } from './sink';
import { GeometrySink } from './sink';
import {
  Kit, GEO, b2mats, boxCol, circleCol, rotXZ, rngFor, pick, shade, mix, lp, rockGeo, menhirGeo, mossy, staveLatheGeo, WOOD, registerSurface, hashUnit, type B2Mats,
} from './b2_kit';

const BARREL_PROFILE = lp(0, 0, 0.25, 0, 0.3, 0.45, 0.25, 0.9, 0, 0.9);
import { addFlame, addBees, flushFx, useJets, waterDisc, droplets } from './b2_fx';
import type { MaterialLibrary } from './materials';
import { foliageGeometry, foliageMaterial } from '../nature/trees';

/**
 * Teil B2 – Requisiten des Außenbereichs (alle PropDef-Typen außer den Ruinen-/Kulissen-Typen von Teil B1).
 * Statische Geometrie geht in ctx.sink (pro Material zusammengeführt); animierte Teile (Brunnenwasser,
 * Boot, Flammen, Bienen) als eigene Objekte unter ctx.root.
 */

const SKIP = new Set([
  'ruin_wall', 'ruin_tower', 'ruin_arch', 'ruin_pillar', 'rubble', 'ruin_floor', 'ruin_seal', 'brazier_old', 'ivy', 'magic_wisps',
  'brambles', 'castle_backdrop', 'mountains_backdrop',
]);

interface Env {
  ctx: BuildContext;
  mats: MaterialLibrary;
  b2: B2Mats;
  region: RegionDef;
  W: THREE.Material; // Holz (Vertex-Farben)
  VC: THREE.Material; // einfarbig (Vertex-Farben)
  h(x: number, z: number): number;
  hmin(x: number, z: number, r: number): number;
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

/**
 * Detailstufe je Requisitentyp (PERF2): Kleinkram ist 'detail' – sichtbar bis `detailDistance`, Schatten nur nah.
 * Große/prägende Requisiten (Brunnen, Marktstände, Laternen, Mauern, Bäume …) bleiben Kern; winzige Teile werden
 * unabhängig davon automatisch 'fine'.
 */
const PROP_DETAIL: Partial<Record<string, SinkDetail>> = {
  barrel: 'detail', barrel_stack: 'detail', crate: 'detail', wood_pile: 'detail', scrap_pile: 'detail', mill_sacks: 'detail',
  hay_bale: 'detail', beehive: 'detail', laundry_line: 'detail', fish_rack: 'detail', trough: 'detail', campfire_old: 'detail',
  bench: 'detail', flower_bed: 'detail', chicken_coop: 'detail', gravestone: 'detail', signpost: 'detail', notice_board: 'detail',
  scarecrow: 'detail', anvil_outdoor: 'detail', cart: 'detail', cart_broken: 'detail',
};

export function buildOutdoorProps(region: RegionDef, ctx: BuildContext): void {
  const mats = ctx.mats;
  const hf = ctx.hf;
  const e: Env = {
    ctx,
    mats,
    b2: b2mats(mats),
    region,
    W: mats.vertexColorWood,
    VC: mats.vertexColor,
    h: (x, z) => (hf ? hf.heightAt(x, z) : 0),
    hmin(x, z, r) {
      let m = this.h(x, z);
      if (r <= 0) return m;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        m = Math.min(m, this.h(x + Math.cos(a) * r, z + Math.sin(a) * r));
      }
      return m;
    },
  };
  let lamp = 0;
  for (const p of region.props) {
    if (SKIP.has(p.type)) continue;
    const fn = BUILDERS[p.type];
    if (!fn) continue;
    if (p.type === 'lamp_post') (p as PropDef & { _i?: number })._i = lamp++;
    fn(p, e);
  }
  flushFx(ctx);
}

function frame(p: PropDef, e: Env, footprint = 0.4): Frame {
  const [x, z] = p.pos;
  const y = p.y !== undefined ? e.h(x, z) + p.y : e.hmin(x, z, footprint);
  const rot = p.rot ?? 0;
  const s = p.scale ?? 1;
  // Bezugspunkt = Standort: jede Requisite landet geschlossen in EINER Detailzelle
  const k = new Kit(e.ctx.sink, undefined, PROP_DETAIL[p.type], { x, z }).at(x, y, z, rot, s);
  return { k, x, y, z, rot, s, rnd: rngFor(`${p.type}|${x.toFixed(2)}|${z.toFixed(2)}`) };
}

function marker(e: Env, id: string | undefined, x: number, y: number, z: number): void {
  if (!id || e.ctx.handles[id]) return;
  const o = new THREE.Object3D();
  o.name = id;
  o.position.set(x, y, z);
  e.ctx.root.add(o);
  e.ctx.handles[id] = o;
}

function col(e: Env, f: Frame, lx: number, lz: number, hw: number, hd: number, h: number, tag = 'prop', id?: string): void {
  const [x, z] = rotXZ(f.x, f.z, f.rot, lx * f.s, lz * f.s);
  e.ctx.colliders.push(boxCol(x, z, hw * f.s, hd * f.s, f.rot, f.y, f.y + h * f.s, tag, id));
}

function ccol(e: Env, f: Frame, lx: number, lz: number, r: number, h: number, tag = 'prop', id?: string): void {
  const [x, z] = rotXZ(f.x, f.z, f.rot, lx * f.s, lz * f.s);
  e.ctx.colliders.push(circleCol(x, z, r * f.s, f.y, f.y + h * f.s, tag, id));
}

function surface(e: Env, f: Frame, lx: number, lz: number, hw: number, hd: number, top: number): void {
  const [x, z] = rotXZ(f.x, f.z, f.rot, lx * f.s, lz * f.s);
  registerSurface(e.ctx, { x, z, hw: hw * f.s, hd: hd * f.s, rot: f.rot, y: f.y + top * f.s });
}

// ───────────────────────────── kleine Bauteile ─────────────────────────────

function barrelAt(e: Env, k: Kit, x: number, y: number, z: number, opts: { lying?: boolean; ry?: number; color?: string; lid?: boolean; scale?: number } = {}): void {
  const s = opts.scale ?? 1;
  const kk = opts.lying ? k.at(x, y + 0.3 * s, z, opts.ry ?? 0, s, 0, Math.PI / 2).at(0, -0.45, 0) : k.at(x, y, z, opts.ry ?? 0, s);
  kk.geo(staveLatheGeo('barrel', BARREL_PROFILE, opts.color ?? '#a87448'), e.W, 0, 0, 0, 1, 1, 1, { keepColors: true });
  for (const yy of [0.1, 0.3, 0.6, 0.8]) {
    const rr = 0.25 + 0.05 * Math.sin((yy / 0.9) * Math.PI) + 0.006;
    kk.cyl(e.b2.metal, rr, 0.032, 0, yy, 0, { seg: 14, open: true, color: '#3e3c3a' });
  }
  if (opts.lid) kk.cylB(e.W, 0.255, 0.03, 0, 0.9, 0, { seg: 14, color: '#8a5c36' });
}

function crateAt(e: Env, k: Kit, x: number, y: number, z: number, size = 0.7, ry = 0, color = '#b8925e'): void {
  const kk = k.at(x, y, z, ry);
  const s = size;
  const slat = shade(color, 0.72);
  kk.boxB(e.W, s - 0.04, s - 0.04, s - 0.04, 0, 0.02, 0, { color });
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) kk.boxB(e.W, 0.06, s, 0.06, (a * (s - 0.06)) / 2, 0, (b * (s - 0.06)) / 2, { color: slat });
    kk.boxB(e.W, s, 0.06, 0.03, 0, s - 0.06, (a * s) / 2, { color: slat });
    kk.boxB(e.W, s, 0.06, 0.03, 0, 0, (a * s) / 2, { color: slat });
    kk.rod(e.W, -s / 2 + 0.05, 0.08, (a * s) / 2, s / 2 - 0.05, s - 0.08, (a * s) / 2, 0.05, { d: 0.025, color: slat });
  }
  // LOOK: Brandzeichen des Händlers auf zwei Seiten + Seilgriffe (Feinteile)
  const fk = kk.withDetail('fine');
  const mark = shade(color, 0.42);
  for (const a of [-1, 1]) {
    const z = (a * s) / 2 + a * 0.018;
    fk.part(GEO.torus(0.18, 3, 10), e.VC, 0.12, s * 0.62, z, 0.07, 0.07, 0.02, { color: mark, cast: false });
    fk.box(e.VC, 0.012, 0.1, 0.004, 0.12, s * 0.62, z, { color: mark, cast: false });
    fk.box(e.VC, 0.1, 0.012, 0.004, 0.12, s * 0.62, z, { color: mark, cast: false });
  }
  for (const sx of [-1, 1]) fk.part(GEO.torus(0.18, 3, 8, Math.PI), e.b2.strawVC, sx * (s / 2 + 0.01), s * 0.68, 0, 0.07, 0.07, 0.07, { ry: Math.PI / 2, color: '#b89a64', cast: false });
}

function sackAt(e: Env, k: Kit, x: number, y: number, z: number, color = '#c8b08a', ry = 0, s = 1, lying = false): void {
  const kk = lying ? k.at(x, y + 0.2 * s, z, ry, s, 0, Math.PI / 2).at(0, -0.35, 0) : k.at(x, y, z, ry, s);
  kk.geo(GEO.lathe('sack', lp(0, 0, 0.22, 0.02, 0.27, 0.15, 0.26, 0.38, 0.2, 0.5, 0.1, 0.56, 0.12, 0.64, 0, 0.66), 10), e.b2.fabricVC, 0, 0, 0, 1, 1, 1, { color, uvScale: 0.6 });
  kk.part(GEO.torus(0.3, 4, 10), e.VC, 0, 0.56, 0, 0.1, 0.1, 0.1, { rx: Math.PI / 2, color: '#6a5034' });
}

function wheelAt(e: Env, k: Kit, x: number, y: number, z: number, r: number, rx = 0, ry = Math.PI / 2, broken = false): void {
  const kk = k.at(x, y, z, ry, 1, rx);
  kk.part(GEO.torus(0.09, 5, 20), e.W, 0, 0, 0, r, r, r * 1.6, { color: WOOD.dark });
  kk.part(GEO.torus(0.04, 4, 20), e.b2.metal, 0, 0, 0, r * 1.04, r * 1.04, r * 2.4, { color: '#4a4846' });
  kk.cyl(e.W, 0.08, 0.2, 0, 0, 0, { rx: Math.PI / 2, color: WOOD.mid, seg: 8 });
  const n = 8;
  for (let i = 0; i < n; i++) {
    if (broken && (i === 2 || i === 5)) continue;
    const a = (i / n) * Math.PI * 2;
    const len = broken && i === 3 ? r * 0.5 : r * 0.92;
    kk.rod(e.W, 0, 0, 0, Math.cos(a) * len, Math.sin(a) * len, 0, 0.035, { color: WOOD.mid });
  }
}

function plankBox(e: Env, k: Kit, w: number, h: number, d: number, x: number, y: number, z: number, color: string, ry = 0, n = 4): void {
  // Bretterwand (sichtbare Fugen durch leicht versetzte Bretter)
  const kk = k.at(x, y, z, ry);
  const bw = h / n;
  for (let i = 0; i < n; i++) kk.boxB(e.W, w, bw - 0.008, d, 0, i * bw, (i % 2) * 0.004, { color: shade(color, 0.92 + (i % 3) * 0.05) });
}

/**
 * LOOK: Marktstand lebendiger – Stoffbahn mit Zacken vor der Theke, Kreidetafel, Laterne am Dachbalken,
 * Zwiebel-/Knoblauchzöpfe bzw. Körbe. Nur Detailstufe (nah), ohne neue Materialien.
 */
function stallExtras(e: Env, k: Kit, awn: string, cream: string, v: number, r: () => number): void {
  const F = e.b2.fabricVC;
  // Thekenbehang mit Streifen und Zackenkante
  k.box(F, 3.0, 0.3, 0.012, 0, 0.8, 1.047, { color: shade(awn, 0.92), cast: false });
  for (const yy of [0.9, 0.7]) k.box(F, 3.0, 0.035, 0.006, 0, yy, 1.056, { color: cream, cast: false });
  for (let i = 0; i < 10; i++) k.part(GEO.cyl(3, 0), F, -1.35 + i * 0.3, 0.6, 1.047, 0.13, 0.11, 0.008, { rx: Math.PI, color: i % 2 ? cream : shade(awn, 0.92), cast: false });
  // Kreidetafel an der Theke
  const tb = k.at(-1.05, 0.02, 1.2, 0.15, 1, -0.2);
  tb.boxB(e.VC, 0.36, 0.46, 0.025, 0, 0.0, 0, { color: '#2a2e30' });
  for (const [x, y, w, h] of [[0, 0.0, 0.4, 0.035], [0, 0.46, 0.4, 0.035], [-0.19, 0.0, 0.035, 0.5], [0.19, 0.0, 0.035, 0.5]] as [number, number, number, number][]) tb.boxB(e.W, w, h, 0.035, x, y, 0, { color: WOOD.mid });
  for (let i = 0; i < 4; i++) tb.box(e.VC, 0.12 + r() * 0.12, 0.012, 0.004, -0.04 + (r() - 0.5) * 0.06, 0.36 - i * 0.075, 0.016, { color: '#d8d6cc', rz: (r() - 0.5) * 0.08, cast: false });
  // Laterne am vorderen Dachbalken
  const M = e.b2.metal;
  const lx = 1.25, ly = 1.98, lz = 0.95;
  k.rod(M, lx, 2.3, lz, lx, ly + 0.2, lz, 0.012, { seg: 4, color: '#2a2a2c' });
  k.cylB(M, 0.075, 0.03, lx, ly - 0.13, lz, { seg: 4, ry: Math.PI / 4, color: '#2a2a2c' });
  k.cylB(e.mats.lanternGlass, 0.065, 0.2, lx, ly - 0.1, lz, { seg: 4, ry: Math.PI / 4, detail: 'detail' });
  k.cylB(M, 0.09, 0.09, lx, ly + 0.1, lz, { seg: 4, ry: Math.PI / 4, top: 0.15, color: '#2a2a2c' });
  if (v === 0) {
    // Zwiebel- und Knoblauchzöpfe am Dachbalken
    for (let j = 0; j < 4; j++) {
      const x = -1.2 + j * 0.22;
      const c = j % 2 ? '#e8e0cc' : '#b8743a';
      k.rod(e.b2.strawVC, x, 2.3, 0.92, x, 1.85, 0.92, 0.012, { seg: 4, color: '#c8b080' });
      for (let i = 0; i < 5; i++) k.sphere(e.VC, 0.045, 0.05, 0.045, x + (i % 2 ? 0.025 : -0.025), 2.2 - i * 0.075, 0.92, { color: shade(c, 0.85 + r() * 0.25), w: 6, h: 5 });
    }
  } else {
    // Weidenkorb vor dem Stand
    const bx = 0.9;
    k.geo(GEO.lathe('basketS', lp(0.14, 0, 0.19, 0.04, 0.22, 0.22, 0.21, 0.24, 0.17, 0.05, 0, 0.05), 10), e.b2.woodDS, bx, 0, 1.45, 1, 1, 1, { color: '#b89060' });
    const fill = v === 1 ? ['#8a2a3a', '#e0d8c0', '#2a5a8a'] : ['#c89040', '#b07a3a', '#d8b060'];
    for (let i = 0; i < 5; i++) k.sphere(v === 1 ? F : e.VC, 0.07, 0.05, 0.07, bx + (r() - 0.5) * 0.18, 0.21 + r() * 0.03, 1.45 + (r() - 0.5) * 0.18, { color: fill[i % 3] });
  }
}

// ───────────────────────────── Builder je Typ ─────────────────────────────

const BUILDERS: Record<string, Builder> = {
  fountain(p, e) {
    const f = frame(p, e, 2.6);
    const { k } = f;
    const S = e.b2.ashlarVC;
    const stone = '#d8d0c2';
    const oct = Math.PI / 8;
    // Stufe
    k.cylB(S, 3.0, 0.2, 0, -0.1, 0, { seg: 8, ry: oct, color: shade(stone, 0.86), uvScale: 1.5 });
    // Beckenboden
    k.cylB(S, 2.35, 0.14, 0, 0.06, 0, { seg: 8, ry: oct, color: '#6a7270' });
    // Beckenwand aus 8 Segmenten
    const ri = 2.15;
    const ro = 2.5;
    const am = (ri + ro) / 2;
    const side = 2 * ro * Math.tan(oct) + 0.02;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const kk = k.at(Math.sin(a) * am, 0, Math.cos(a) * am, a);
      kk.boxB(S, side, 0.62, ro - ri, 0, 0.08, 0, { color: stone, uvScale: 1.4 });
      kk.boxB(S, side + 0.14, 0.1, ro - ri + 0.16, 0, 0.68, 0.02, { color: shade(stone, 1.04), uvScale: 1.4 });
      kk.boxB(S, side * 0.62, 0.32, 0.03, 0, 0.22, (ro - ri) / 2 + 0.01, { color: shade(stone, 0.88) });
      const cx = Math.sin(a + oct) * (ro + 0.02);
      const cz = Math.cos(a + oct) * (ro + 0.02);
      k.boxB(S, 0.2, 0.66, 0.2, cx, 0.08, cz, { ry: a + oct, color: shade(stone, 0.95) });
    }
    // Säule
    k.cylB(S, 0.5, 0.25, 0, 0.18, 0, { seg: 8, ry: oct, color: shade(stone, 0.95) });
    k.cylB(S, 0.34, 1.1, 0, 0.4, 0, { seg: 8, ry: oct, color: stone, top: 0.85 });
    k.cylB(S, 0.42, 0.1, 0, 1.18, 0, { seg: 8, ry: oct, color: shade(stone, 1.04) });
    // obere Schale
    k.geo(GEO.lathe('fountainBowl', lp(0.26, 0, 0.5, 0.05, 0.85, 0.2, 0.98, 0.32, 1.0, 0.4, 0.92, 0.41, 0.84, 0.3, 0.45, 0.24, 0, 0.24), 24), S, 0, 1.25, 0, 1, 1, 1, { color: shade(stone, 1.02), uvScale: 1.2 });
    k.cylB(S, 0.16, 0.7, 0, 1.45, 0, { seg: 8, color: stone, top: 0.8 });
    k.sphere(S, 0.2, 0.16, 0.2, 0, 2.18, 0, { color: shade(stone, 1.05) });
    k.cone(S, 0.12, 0.3, 0, 2.45, 0, { seg: 8, color: shade(stone, 1.05) });
    // Wasserspeier (Messing)
    const spouts: THREE.Vector3[] = [];
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const kk = k.at(Math.sin(a) * 0.2, 1.98, Math.cos(a) * 0.2, a);
      kk.cyl(e.b2.metal, 0.035, 0.28, 0, 0, 0.14, { rx: Math.PI / 2 - 0.25, color: '#b8904a', seg: 8 });
      kk.sphere(e.b2.metal, 0.06, 0.06, 0.05, 0, 0, 0.02, { color: '#b8904a' });
      spouts.push(new THREE.Vector3(Math.sin(a) * 0.48, 2.02, Math.cos(a) * 0.48));
    }
    // Münzen im Becken
    const r = f.rnd;
    for (let i = 0; i < 9; i++) {
      const a = r() * Math.PI * 2;
      const d = 0.6 + r() * 1.3;
      k.cylB(e.b2.metal, 0.03, 0.006, Math.cos(a) * d, 0.2, Math.sin(a) * d, { color: r() < 0.5 ? '#d8b040' : '#c0c4c8', seg: 8 });
    }
    // Bewegliche Teile
    const g = new THREE.Group();
    g.name = p.id ?? 'fountain';
    g.position.set(f.x, f.y, f.z);
    g.rotation.y = f.rot;
    g.scale.setScalar(f.s);
    const impacts: THREE.Vector3[] = [];
    const tubes: THREE.BufferGeometry[] = [];
    for (const sp of spouts) {
      const dir = new THREE.Vector3(sp.x, 0, sp.z).normalize();
      const D = 1.0;
      const H = sp.y - 0.53;
      const a = 0.32;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 12; i++) {
        const u = i / 12;
        pts.push(new THREE.Vector3(sp.x + dir.x * D * u, sp.y + a * u - (a + H) * u * u, sp.z + dir.z * D * u));
      }
      tubes.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.024, 6, false));
      impacts.push(pts[12].clone().setY(0.55));
    }
    const jets = new THREE.Mesh(mergeGeometries(tubes, false)!, e.b2.jet);
    jets.name = 'jets';
    jets.renderOrder = 3;
    g.add(jets);
    useJets(e.ctx);
    const lower = waterDisc(e.ctx, 2.3, 0.36, impacts.map((v) => ({ x: v.x, z: v.z, amp: 0.012, k: 16, w: 8 })), e.b2.water, 48, 10);
    lower.position.y = 0.53;
    g.add(lower);
    const upper = waterDisc(e.ctx, 0.88, 0.17, [{ x: 0, z: 0, amp: 0.006, k: 22, w: 7 }], e.b2.water, 24, 4, 0.003);
    upper.position.y = 1.6;
    g.add(upper);
    droplets(e.ctx, g, impacts, 8);
    // Ringwellen (Schaum) an den Aufschlagpunkten
    const foamMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending });
    const ringGeo = new THREE.RingGeometry(0.7, 1, 20);
    ringGeo.rotateX(-Math.PI / 2);
    const rings = new THREE.InstancedMesh(ringGeo, foamMat, impacts.length * 2);
    rings.name = 'foam';
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    const stepRings = (t: number) => {
      for (let i = 0; i < impacts.length; i++) {
        for (let j = 0; j < 2; j++) {
          const ph = ((t * 0.9 + j * 0.5 + i * 0.27) % 1 + 1) % 1;
          const s = 0.05 + ph * 0.28;
          m4.compose(new THREE.Vector3(impacts[i].x, 0.545, impacts[i].z), q, sc.set(s, 1, s));
          rings.setMatrixAt(i * 2 + j, m4);
          rings.setColorAt(i * 2 + j, new THREE.Color(1 - ph, 1 - ph, 1 - ph));
        }
      }
      rings.instanceMatrix.needsUpdate = true;
      if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
    };
    stepRings(0);
    rings.frustumCulled = false;
    g.add(rings);
    e.ctx.updaters.push((_dt, u) => stepRings(u.time));
    e.ctx.root.add(g);
    if (p.id) e.ctx.handles[p.id] = g;
    e.ctx.colliders.push(circleCol(f.x, f.z, 2.62 * f.s, f.y, f.y + 0.78 * f.s, 'prop', p.id));
  },

  market_stall(p, e) {
    const f = frame(p, e, 1.6);
    const { k } = f;
    const W = e.W;
    const F = e.b2.fabricVC;
    const awn = p.color ?? '#b03a2a';
    const cream = '#ece2c8';
    const post = WOOD.dark;
    // Pfosten
    for (const sx of [-1, 1]) {
      k.boxB(W, 0.12, 2.35, 0.12, sx * 1.42, 0, 0.95, { color: post });
      k.boxB(W, 0.12, 2.7, 0.12, sx * 1.42, 0, -0.85, { color: post });
      k.rod(W, sx * 1.42, 2.66, -0.85, sx * 1.42, 2.3, 0.95, 0.09, { color: post });
    }
    k.rod(W, -1.5, 2.3, 0.95, 1.5, 2.3, 0.95, 0.09, { color: post });
    k.rod(W, -1.5, 2.66, -0.85, 1.5, 2.66, -0.85, 0.09, { color: post });
    // Theke
    k.boxB(W, 3.0, 0.07, 0.85, 0, 0.88, 0.62, { color: WOOD.light });
    plankBox(e, k, 2.96, 0.8, 0.04, 0, 0.08, 1.02, WOOD.mid, 0, 4);
    for (const sx of [-1, 1]) k.boxB(W, 0.05, 0.8, 0.8, sx * 1.45, 0.08, 0.62, { color: WOOD.mid });
    k.boxB(W, 2.9, 0.04, 0.75, 0, 0.35, 0.62, { color: WOOD.mid });
    surface(e, f, 0, 0.62, 1.45, 0.4, 0.95);
    // Stoffdach, gestreift
    const stripes = 9;
    const y0 = 2.72;
    const y1 = 2.28;
    const z0 = -1.0;
    const z1 = 1.35;
    const len = Math.hypot(z1 - z0, y1 - y0);
    const tilt = Math.atan2(y0 - y1, z1 - z0);
    for (let i = 0; i < stripes; i++) {
      const x = -1.6 + (i + 0.5) * (3.2 / stripes);
      k.box(F, 3.2 / stripes + 0.005, 0.02, len, x, (y0 + y1) / 2 + 0.06, (z0 + z1) / 2, { rx: tilt, color: i % 2 ? cream : awn, uvScale: 0.8 });
    }
    // Volant (Zacken)
    for (let i = 0; i < 12; i++) {
      const x = -1.6 + (i + 0.5) * (3.2 / 12);
      k.part(GEO.cyl(3, 0), F, x, y1 - 0.06, z1 + 0.01, 0.16, 0.2, 0.012, { rx: Math.PI, color: i % 2 ? awn : cream });
    }
    for (const sx of [-1, 1]) k.box(F, 0.02, 0.24, len, sx * 1.6, (y0 + y1) / 2 - 0.06, (z0 + z1) / 2, { rx: tilt, color: awn });
    // Ware
    const r = f.rnd;
    const v = (p.variant ?? 0) % 3;
    const top = 0.95;
    if (v === 0) {
      // Obst & Gemüse in flachen Kisten
      const goods: [string, string][] = [['#c8302a', 'apple'], ['#6a9a3a', 'cabbage'], ['#e07a20', 'carrot']];
      goods.forEach(([c, kind], gi) => {
        const cx = -0.95 + gi * 0.95;
        const kk = k.at(cx, top, 0.62, 0, 1, -0.12);
        kk.boxB(W, 0.8, 0.12, 0.58, 0, 0, 0, { color: WOOD.light });
        for (let i = 0; i < 14; i++) {
          const x = -0.32 + (i % 5) * 0.16 + r() * 0.03;
          const z = -0.2 + Math.floor(i / 5) * 0.18 + r() * 0.03;
          if (kind === 'apple') kk.sphere(e.b2.gloss, 0.055, 0.05, 0.055, x, 0.15, z, { color: shade(c, 0.85 + r() * 0.3), w: 8, h: 6 });
          else if (kind === 'cabbage') kk.sphere(e.b2.leaf, 0.08, 0.07, 0.08, x, 0.16, z, { color: shade(c, 0.8 + r() * 0.4) });
          else kk.cone(e.VC, 0.025, 0.18, x, 0.15, z, { rz: Math.PI / 2 + (r() - 0.5) * 0.4, color: c, seg: 6 });
        }
      });
      for (let i = 0; i < 3; i++) k.sphere(e.VC, 0.2, 0.15, 0.2, -1.1 + i * 0.45, 0.15, 1.35, { color: '#d87a28' });
      k.geo(GEO.lathe('basket', lp(0.18, 0, 0.24, 0.05, 0.28, 0.28, 0.27, 0.3, 0.22, 0.06, 0, 0.06), 12), e.b2.woodDS, 1.0, 0, 1.4, 1, 1, 1, { color: '#c8a068' });
      for (let i = 0; i < 6; i++) k.sphere(e.b2.gloss, 0.06, 0.055, 0.06, 1.0 + Math.cos(i) * 0.12, 0.3, 1.4 + Math.sin(i) * 0.12, { color: '#d8b030' });
    } else if (v === 1) {
      // Stoffballen und Töpferware
      const cols = ['#8a2a3a', '#2a5a8a', '#4a7a3a', '#c8a040', '#6a3a7a', '#e0d8c0'];
      for (let i = 0; i < 6; i++) k.cyl(F, 0.09, 0.62, -1.15 + (i % 3) * 0.22, top + 0.09 + Math.floor(i / 3) * 0.17, 0.62, { rx: Math.PI / 2, color: cols[i], seg: 10 });
      for (let i = 0; i < 3; i++) k.boxB(F, 0.42, 0.06, 0.32, -0.15, top + i * 0.06, 0.62, { color: cols[(i + 2) % 6], ry: r() * 0.2 });
      const pots: [number, string][] = [[0.45, '#b86a3a'], [0.75, '#7a8a9a'], [1.05, '#c88a4a'], [1.25, '#5a6a4a']];
      for (const [x, c] of pots) {
        k.geo(GEO.lathe('jug', lp(0, 0, 0.08, 0, 0.12, 0.08, 0.11, 0.18, 0.06, 0.26, 0.07, 0.3, 0, 0.3), 10), e.b2.gloss, x, top, 0.55 + r() * 0.2, 1, 1, 1, { color: c });
      }
      for (let i = 0; i < 4; i++) k.box(F, 0.3, 0.7, 0.01, -1.1 + i * 0.7, 1.95, 0.92, { color: cols[(i + 1) % 6], rz: (r() - 0.5) * 0.05 });
      k.rod(W, -1.45, 2.3, 0.92, 1.45, 2.3, 0.92, 0.02, { color: post, seg: 4 });
    } else {
      // Brot, Käse, Honig
      for (let i = 0; i < 6; i++) k.sphere(e.VC, 0.14, 0.07, 0.08, -1.15 + (i % 3) * 0.3, top + 0.06 + Math.floor(i / 3) * 0.08, 0.5 + (i % 2) * 0.22, { color: shade('#b07a3a', 0.9 + r() * 0.25), ry: r() });
      for (let i = 0; i < 3; i++) {
        k.cylB(e.VC, 0.17, 0.11, 0.0 + (i % 2) * 0.1, top + (i === 2 ? 0.11 : 0), 0.62 + (i === 1 ? -0.0 : 0) + (i === 0 ? 0.18 : -0.18) * (i < 2 ? 1 : 0), { color: '#e8c050', seg: 14 });
      }
      for (let i = 0; i < 5; i++) {
        k.geo(GEO.lathe('honeyjar', lp(0, 0, 0.06, 0, 0.07, 0.03, 0.065, 0.11, 0.05, 0.13, 0, 0.13), 10), e.b2.gloss, 0.55 + (i % 3) * 0.17, top, 0.5 + Math.floor(i / 3) * 0.2, 1, 1, 1, { color: '#d89020' });
        k.cylB(F, 0.055, 0.025, 0.55 + (i % 3) * 0.17, top + 0.13, 0.5 + Math.floor(i / 3) * 0.2, { color: '#d8c8a0', seg: 8 });
      }
      for (let i = 0; i < 5; i++) k.cyl(e.VC, 0.035, 0.32, -1.2 + i * 0.12, 1.95, 0.92, { color: '#8a3a2a', seg: 6, rz: (r() - 0.5) * 0.2 });
      k.rod(W, -1.45, 2.15, 0.92, 1.45, 2.15, 0.92, 0.02, { color: post, seg: 4 });
    }
    // Lager hinten
    crateAt(e, k, -1.15, 0, -0.55, 0.6, 0.2);
    crateAt(e, k, -1.15, 0.6, -0.55, 0.5, -0.1);
    barrelAt(e, k, 1.15, 0, -0.5, { lid: true });
    k.cylB(W, 0.17, 0.45, 0.2, 0, -0.45, { color: WOOD.mid, seg: 10 });
    stallExtras(e, k.withDetail('detail'), awn, cream, v, r);
    col(e, f, 0, 0.6, 1.52, 0.45, 1.0);
    col(e, f, 0, -0.55, 1.5, 0.35, 1.0);
  },

  notice_board(p, e) {
    const f = frame(p, e, 0.8);
    const { k } = f;
    const W = e.W;
    for (const sx of [-1, 1]) k.boxB(W, 0.12, 2.5, 0.12, sx * 0.8, -0.3, 0, { color: WOOD.dark });
    k.boxB(W, 1.6, 1.05, 0.05, 0, 0.85, 0.02, { color: WOOD.mid });
    k.boxB(W, 1.72, 0.07, 0.09, 0, 0.82, 0.03, { color: WOOD.dark });
    k.boxB(W, 1.72, 0.07, 0.09, 0, 1.88, 0.03, { color: WOOD.dark });
    // Dächlein
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) k.box(e.W, 0.33, 0.035, 0.44, -0.82 + i * 0.33, 2.13 + (i % 2) * 0.004, s * 0.17, { rx: s * 0.45, color: shade('#7a5a40', 0.9 + (i % 3) * 0.07) });
    k.box(W, 1.95, 0.06, 0.06, 0, 2.22, 0, { color: WOOD.dark });
    // Aushänge
    const r = f.rnd;
    const notes: [number, number, number, number][] = [[-0.45, 1.45, 0.42, 0.5], [0.12, 1.5, 0.36, 0.42], [0.55, 1.3, 0.34, 0.5], [-0.35, 1.0, 0.5, 0.32], [0.3, 0.98, 0.3, 0.3]];
    for (const [x, y, w, h] of notes) {
      const rz = (r() - 0.5) * 0.12;
      k.box(e.b2.paper, w, h, 0.006, x, y, 0.055, { uv: 'keep', rz });
      k.sphere(e.b2.metal, 0.012, 0.012, 0.012, x, y + h / 2 - 0.03, 0.06, { color: '#a83a2a' });
    }
    col(e, f, 0, 0, 0.9, 0.12, 2.2, 'prop', p.id);
    marker(e, p.id, f.x, f.y, f.z);
  },

  lamp_post(p, e) {
    const idx = (p as PropDef & { _i?: number })._i ?? 0;
    const pp = { ...p, rot: p.rot ?? Math.floor(hashUnit(`lamp${p.pos[0]},${p.pos[1]}`) * 4) * (Math.PI / 2) };
    const f = frame(pp, e, 0.25);
    const { k } = f;
    const W = e.W;
    const M = e.b2.metal;
    k.boxB(e.b2.rockVC, 0.42, 0.35, 0.42, 0, -0.15, 0, { color: '#c8c2b6' });
    k.boxB(W, 0.15, 3.0, 0.15, 0, 0.18, 0, { color: WOOD.dark });
    k.boxB(W, 0.2, 0.08, 0.2, 0, 3.15, 0, { color: WOOD.black });
    // Ausleger mit Strebe
    k.boxB(M, 0.05, 0.05, 0.62, 0, 2.95, 0.33, { color: '#2e2e30' });
    k.rod(M, 0, 2.55, 0.07, 0, 2.95, 0.48, 0.035, { color: '#2e2e30' });
    k.part(GEO.torus(0.15, 4, 10), M, 0, 2.86, 0.6, 0.06, 0.06, 0.06, { ry: Math.PI / 2, color: '#2e2e30' });
    // Laterne
    const ly = 2.48;
    const lz = 0.6;
    k.cylB(M, 0.12, 0.05, 0, ly - 0.2, lz, { seg: 4, ry: Math.PI / 4, color: '#2e2e30' });
    k.cylB(e.mats.lanternGlass, 0.105, 0.32, 0, ly - 0.15, lz, { seg: 4, ry: Math.PI / 4 });
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.boxB(M, 0.022, 0.34, 0.022, sx * 0.075, ly - 0.16, lz + sz * 0.075, { color: '#2e2e30' });
    k.cylB(M, 0.15, 0.14, 0, ly + 0.17, lz, { seg: 4, ry: Math.PI / 4, top: 0.15, color: '#2e2e30' });
    k.sphere(M, 0.03, 0.03, 0.03, 0, ly + 0.33, lz, { color: '#2e2e30' });
    const lp3 = k.point(0, ly, lz);
    e.ctx.lights.push({ pos: lp3, color: 0xffb860, intensity: 2.4, distance: 12, kind: 'lantern', nightOnly: true, flicker: true });
    ccol(e, f, 0, 0, 0.22, 3.2, 'prop', p.id);
    marker(e, p.id ?? `lantern.${idx}`, lp3.x, lp3.y, lp3.z);
  },

  bench(p, e) {
    const f = frame(p, e, 0.8);
    const { k } = f;
    const W = e.W;
    for (const sx of [-1, 1]) {
      k.boxB(W, 0.08, 0.42, 0.38, sx * 0.68, 0, 0.0, { color: WOOD.dark });
      k.boxB(W, 0.08, 0.9, 0.07, sx * 0.68, 0, -0.2, { color: WOOD.dark, rx: -0.1 });
    }
    for (let i = 0; i < 3; i++) k.boxB(W, 1.6, 0.045, 0.13, 0, 0.42, -0.14 + i * 0.14, { color: shade(WOOD.mid, 0.95 + i * 0.04) });
    for (let i = 0; i < 2; i++) k.box(W, 1.6, 0.12, 0.035, 0, 0.66 + i * 0.18, -0.25 - i * 0.02, { color: WOOD.mid, rx: -0.12 });
    col(e, f, 0, -0.03, 0.82, 0.24, 0.9);
  },

  barrel(p, e) {
    const f = frame(p, e, 0.3);
    barrelAt(e, f.k, 0, 0, 0, { lid: (p.variant ?? 0) % 2 === 1, color: (p.variant ?? 0) % 2 ? '#9a6a40' : '#a87448' });
    if ((p.variant ?? 0) % 2 === 1) {
      f.k.geo(GEO.lathe('bucket', lp(0, 0, 0.12, 0, 0.15, 0.22, 0.14, 0.22, 0.11, 0.02, 0, 0.02), 10), e.b2.woodDS, 0.05, 0.93, 0.02, 1, 1, 1, { color: WOOD.light });
    } else {
      f.k.cylB(e.b2.waterStill, 0.245, 0.01, 0, 0.84, 0, { seg: 14 });
    }
    ccol(e, f, 0, 0, 0.32, 0.95);
    surface(e, f, 0, 0, 0.2, 0.2, 0.92);
  },

  barrel_stack(p, e) {
    const f = frame(p, e, 1.0);
    const { k } = f;
    for (const sx of [-1, 1]) k.boxB(e.W, 1.3, 0.1, 0.1, 0, 0, sx * 0.5, { color: WOOD.dark });
    for (let i = 0; i < 3; i++) barrelAt(e, k, -0.6 + i * 0.6, 0.06, 0, { lying: true, ry: Math.PI / 2, color: i === 1 ? '#9a6a40' : '#a87448' });
    for (let i = 0; i < 2; i++) barrelAt(e, k, -0.3 + i * 0.6, 0.57, 0, { lying: true, ry: Math.PI / 2, color: '#a07046' });
    barrelAt(e, k, 0, 1.08, 0, { lying: true, ry: Math.PI / 2, color: '#9a6a40' });
    col(e, f, 0, 0, 0.95, 0.5, 1.7);
  },

  crate(p, e) {
    const f = frame(p, e, 0.4);
    crateAt(e, f.k, 0, 0, 0, 0.7);
    if (f.rnd() < 0.6) f.k.sphere(e.b2.strawVC, 0.24, 0.05, 0.22, 0.04, 0.69, -0.02, { color: '#e0c880' });
    col(e, f, 0, 0, 0.37, 0.37, 0.72);
    surface(e, f, 0, 0, 0.3, 0.3, 0.72);
  },

  cart(p, e) {
    const f = frame(p, e, 1.2);
    buildCart(e, f, false);
  },

  cart_broken(p, e) {
    const f = frame(p, e, 1.2);
    buildCart(e, f, true);
  },

  wood_pile(p, e) {
    const f = frame(p, e, 1.0);
    const { k, rnd } = f;
    const W = e.W;
    // Holzstapel zwischen Pfosten, Scheite liegen entlang lokal Z (Stirnseiten zeigen nach ±X)
    for (const sx of [-1, 1]) k.boxB(W, 0.1, 1.35, 0.1, sx * 1.05, 0, 0, { color: WOOD.dark });
    k.boxB(W, 2.2, 0.08, 0.3, 0, 0, 0, { color: WOOD.dark });
    for (let row = 0; row < 6; row++) {
      for (let i = 0; i < 10; i++) {
        const x = -0.9 + i * 0.2 + (row % 2) * 0.1;
        if (x > 0.95) continue;
        const rr = 0.085 + rnd() * 0.02;
        const len = 0.62 + rnd() * 0.08, zz = (rnd() - 0.5) * 0.06;
        k.cyl(W, rr, len, x, 0.16 + row * 0.18, zz, { rx: Math.PI / 2, seg: 6, color: shade('#b08860', 0.8 + rnd() * 0.35) });
        // LOOK: helles Hirnholz mit dunklem Kern an den Stirnseiten
        for (const sz of [-1, 1]) {
          k.part(GEO.circle(6), W, x, 0.16 + row * 0.18, zz + sz * (len / 2 + 0.003), rr * 0.9, rr * 0.9, 1, { ry: sz < 0 ? Math.PI : 0, rz: Math.PI / 6, color: '#d6b686', detail: 'fine', cast: false });
          k.part(GEO.circle(6), W, x, 0.16 + row * 0.18, zz + sz * (len / 2 + 0.006), rr * 0.5, rr * 0.5, 1, { ry: sz < 0 ? Math.PI : 0, rz: Math.PI / 6, color: '#c29a6a', detail: 'fine', cast: false });
        }
      }
    }
    k.part(GEO.cyl(4, 0), e.W, 0, 1.42, 0, 1.6, 0.25, 0.55, { ry: Math.PI / 4, color: '#7a5a40' });
    // Hackklotz mit Beil
    k.cylB(W, 0.25, 0.45, 1.6, 0, 0.5, { color: '#9a7a54', seg: 10 });
    k.rod(W, 1.6, 0.45, 0.5, 1.75, 0.9, 0.62, 0.03, { color: WOOD.mid, seg: 6 });
    k.box(e.b2.metal, 0.03, 0.12, 0.16, 1.6, 0.48, 0.48, { color: '#6a6c70', rx: 0.3 });
    for (let i = 0; i < 4; i++) k.cyl(W, 0.07, 0.4, 1.4 + rnd() * 0.5, 0.07, 0.95 + rnd() * 0.3, { rz: Math.PI / 2, ry: rnd() * 3, seg: 6, color: '#b89068' });
    col(e, f, 0, 0, 1.15, 0.4, 1.4);
    ccol(e, f, 1.6, 0.5, 0.28, 0.5);
  },

  anvil_outdoor(p, e) {
    const f = frame(p, e, 0.4);
    const { k } = f;
    k.cylB(e.W, 0.3, 0.55, 0, 0, 0, { color: '#8a6a48', seg: 10 });
    anvilAt(e, k, 0, 0.55, 0);
    k.rod(e.W, 0.15, 0.55, 0.3, 0.45, 0.0, 0.45, 0.03, { color: WOOD.mid, seg: 6 });
    k.box(e.b2.metal, 0.12, 0.08, 0.06, 0.12, 0.6, 0.32, { color: '#3a3a3c' });
    ccol(e, f, 0, 0, 0.42, 0.9);
  },

  scrap_pile(p, e) {
    const f = frame(p, e, 0.7);
    const { k, rnd } = f;
    const M = e.b2.metal;
    const rust = ['#6a4a34', '#5a5452', '#7a5a3e', '#4a4846', '#8a6a4a'];
    k.part(GEO.hemi(10, 4), e.VC, 0, -0.05, 0, 0.75, 0.25, 0.6, { color: '#5a4e44' });
    for (let i = 0; i < 18; i++) {
      const a = rnd() * Math.PI * 2;
      const d = rnd() * 0.6;
      k.box(M, 0.06 + rnd() * 0.3, 0.02 + rnd() * 0.05, 0.04 + rnd() * 0.12, Math.cos(a) * d, 0.12 + rnd() * 0.18, Math.sin(a) * d * 0.8, { rx: rnd() * 2, ry: rnd() * 3, rz: rnd() * 2, color: pick(rnd, rust) });
    }
    for (let i = 0; i < 4; i++) k.part(GEO.torus(0.18, 4, 10, Math.PI * 1.3), M, (rnd() - 0.5) * 0.9, 0.2, (rnd() - 0.5) * 0.7, 0.07, 0.07, 0.07, { rx: rnd() * 3, ry: rnd() * 3, color: '#4a4a4c' });
    k.part(GEO.torus(0.05, 4, 18), M, 0.45, 0.25, -0.1, 0.42, 0.42, 0.42, { rx: 1.2, ry: 0.4, color: '#4a4440' });
    k.rod(M, -0.6, 0.05, 0.3, -0.1, 0.6, 0.0, 0.03, { color: '#5a5452', seg: 5 });
    ccol(e, f, 0, 0, 0.7, 0.5);
  },

  hay_bale(p, e) {
    const f = frame(p, e, 0.8);
    const { k, rnd } = f;
    const S = e.b2.strawVC;
    if ((p.variant ?? 0) % 2 === 0) {
      const bale = (x: number, y: number, z: number, ry: number) => {
        const kk = k.at(x, y, z, ry);
        kk.boxB(S, 1.1, 0.5, 0.6, 0, 0, 0, { color: shade('#e0c478', 0.92 + rnd() * 0.14), uvScale: 1.1 });
        for (const sx of [-0.3, 0.3]) kk.boxB(e.VC, 0.025, 0.505, 0.605, sx, 0, 0, { color: '#8a6a3a' });
      };
      bale(-0.32, 0, 0, 0.05);
      bale(0.42, 0, 0.2, Math.PI / 2 + 0.1);
      bale(0.0, 0.5, 0.05, 0.12);
      k.sphere(S, 0.5, 0.06, 0.4, 0.0, 0.01, 0.6, { color: '#d8bc70' });
      col(e, f, 0.05, 0.1, 0.95, 0.6, 1.0);
      surface(e, f, 0.0, 0.05, 0.5, 0.25, 1.0);
    } else {
      k.part(GEO.lathe('haystack', lp(0, 0, 1.05, 0, 1.08, 0.35, 0.95, 0.9, 0.62, 1.35, 0.25, 1.6, 0, 1.68), 14), S, 0, -0.05, 0, 1, 1, 1, { color: '#dcc070', uvScale: 1.2 });
      k.rod(e.W, 0, 1.2, 0, 0.05, 2.1, 0.02, 0.04, { color: WOOD.dark, seg: 5 });
      k.sphere(S, 0.6, 0.06, 0.5, 0.8, 0.0, 0.5, { color: '#d0b468' });
      ccol(e, f, 0, 0, 1.05, 1.6);
    }
  },

  trough(p, e) {
    const f = frame(p, e, 0.9);
    const { k } = f;
    const W = e.W;
    for (const sx of [-1, 1]) {
      k.boxB(W, 0.08, 0.3, 0.6, sx * 0.75, 0, 0, { color: WOOD.dark });
      k.boxB(W, 1.9, 0.38, 0.06, 0, 0.2, sx * 0.26, { color: WOOD.mid });
      k.boxB(W, 0.06, 0.38, 0.5, sx * 0.92, 0.2, 0, { color: WOOD.mid });
    }
    k.boxB(W, 1.9, 0.06, 0.52, 0, 0.2, 0, { color: WOOD.mid });
    k.boxB(e.b2.waterStill, 1.8, 0.02, 0.46, 0, 0.48, 0, {});
    col(e, f, 0, 0, 0.97, 0.32, 0.6);
  },

  well(p, e) {
    const f = frame(p, e, 1.0);
    const { k } = f;
    const W = e.W;
    const S = e.b2.stoneVC;
    k.geo(GEO.lathe('wellRing', lp(0.62, 0, 0.82, 0, 0.84, 0.82, 0.86, 0.88, 0.58, 0.88, 0.58, 0.5), 18), S, 0, -0.05, 0, 1, 1, 1, { color: '#b8b0a0', uvScale: 1.2 });
    k.cylB(e.b2.soot, 0.6, 0.02, 0, 0.35, 0, { seg: 16 });
    k.cylB(e.b2.waterStill, 0.58, 0.01, 0, 0.38, 0, { seg: 16 });
    for (const sx of [-1, 1]) {
      k.boxB(W, 0.13, 2.2, 0.13, sx * 0.72, 0.4, 0, { color: WOOD.dark });
      k.rod(W, sx * 0.72, 1.1, 0, sx * 0.72, 1.4, 0.35, 0.06, { color: WOOD.dark });
    }
    // Dach
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) k.box(e.W, 1.9, 0.05, 0.2, 0, 2.95 - (i + 0.5) * 0.17 * Math.cos(0.62) - 0.02, s * (0.06 + (i + 0.5) * 0.17 * Math.sin(0.62) + 0.02), { rx: s * 0.62, color: shade('#6a4a34', 0.88 + (i % 3) * 0.07) });
    k.box(W, 1.95, 0.1, 0.1, 0, 2.95, 0, { color: WOOD.dark });
    for (const sx of [-1, 1]) k.part(GEO.cyl(3, 1), W, sx * 0.9, 2.62, 0, 0.62, 0.05, 0.62, { rz: Math.PI / 2, ry: 0, rx: -Math.PI / 2, color: WOOD.mid });
    // Haspel
    k.cyl(W, 0.1, 1.35, 0, 1.75, 0, { rz: Math.PI / 2, seg: 10, color: WOOD.mid });
    k.rod(e.b2.metal, 0.75, 1.75, 0, 0.85, 1.75, 0, 0.02, { color: '#3a3a3a', seg: 5 });
    k.rod(e.b2.metal, 0.85, 1.75, 0, 0.85, 1.5, 0.05, 0.02, { color: '#3a3a3a', seg: 5 });
    k.cyl(W, 0.025, 0.2, 0.95, 1.5, 0.05, { rz: Math.PI / 2, color: WOOD.dark, seg: 6 });
    k.cyl(e.VC, 0.105, 0.3, 0.05, 1.75, 0, { rz: Math.PI / 2, seg: 10, color: '#b89a6a' });
    k.rod(e.VC, 0.05, 1.65, 0, 0.05, 1.18, 0.0, 0.012, { color: '#b89a6a', seg: 4 });
    k.geo(GEO.lathe('wellBucket', lp(0, 0, 0.12, 0, 0.15, 0.24, 0.14, 0.24, 0.11, 0.02, 0, 0.02), 10), e.b2.woodDS, 0.05, 0.92, 0, 1, 1, 1, { color: WOOD.mid });
    k.part(GEO.torus(0.05, 4, 12, Math.PI), e.b2.metal, 0.05, 1.16, 0, 0.15, 0.15, 0.15, { color: '#3a3a3a' });
    ccol(e, f, 0, 0, 0.9, 1.0, 'prop', p.id);
    marker(e, p.id, f.x, f.y, f.z);
  },

  beehive(p, e) {
    const f = frame(p, e, 0.35);
    const { k, rnd } = f;
    k.boxB(e.W, 0.6, 0.06, 0.6, 0, 0.32, 0, { color: WOOD.mid });
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.boxB(e.W, 0.06, 0.34, 0.06, sx * 0.24, 0, sz * 0.24, { color: WOOD.dark });
    const rot = rnd() * 0.5;
    k.geo(GEO.lathe('skep', lp(0.27, 0, 0.29, 0.1, 0.28, 0.25, 0.24, 0.38, 0.17, 0.47, 0.08, 0.53, 0, 0.55), 14), e.b2.strawVC, 0, 0.38, 0, 1, 1, 1, { ry: rot, color: '#d8b468', uvScale: 0.5 });
    for (let i = 0; i < 5; i++) {
      const y = 0.06 + i * 0.1;
      const rr = [0.29, 0.288, 0.265, 0.22, 0.15][i];
      k.part(GEO.torus(0.06, 4, 14), e.b2.strawVC, 0, 0.38 + y, 0, rr, rr, rr * 1.6, { rx: Math.PI / 2, color: '#b89850', uvScale: 0.5 });
    }
    k.box(e.b2.soot, 0.1, 0.05, 0.05, 0, 0.42, 0.27, {});
    addBees(e.ctx, k.point(0, 0.5, 0), 5);
    ccol(e, f, 0, 0, 0.36, 0.95);
  },

  chicken_coop(p, e) {
    const f = frame(p, e, 0.9);
    const { k, rnd } = f;
    const W = e.W;
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.boxB(W, 0.08, 0.5, 0.08, sx * 0.65, 0, sz * 0.45, { color: WOOD.dark });
    plankBox(e, k, 1.4, 0.95, 1.0, 0, 0.45, 0, '#a8845a', 0, 5);
    // Dach (Pultdach, Bretter)
    k.box(e.W, 1.65, 0.05, 1.35, 0, 1.52, 0, { rx: 0.25, color: '#7a5a40' });
    k.box(e.b2.soot, 0.3, 0.36, 0.02, 0.3, 0.75, 0.505, {});
    k.box(W, 0.36, 0.04, 0.42, 0.3, 0.95, 0.52, { color: WOOD.dark });
    // Rampe
    k.rod(W, 0.3, 0.55, 0.5, 0.3, 0.0, 1.25, 0.28, { d: 0.03, color: WOOD.mid });
    for (let i = 0; i < 4; i++) {
      const t = (i + 0.5) / 4;
      k.box(W, 0.28, 0.025, 0.025, 0.3, 0.55 * (1 - t) + 0.03, 0.5 + 0.75 * t, { color: WOOD.dark });
    }
    // Legekasten seitlich
    k.boxB(W, 0.35, 0.4, 0.5, -0.88, 0.55, 0, { color: '#9a7850' });
    k.box(e.W, 0.42, 0.04, 0.58, -0.9, 0.98, 0, { rz: 0.3, color: '#7a5a40' });
    // Hühner
    const hens: [number, number, string][] = [[0.9, 1.0, '#f0ece0'], [-0.4, 1.3, '#a8643a'], [1.4, 0.2, '#e8dcc8']];
    for (const [x, z, c] of hens) chicken(e, k.at(x, 0, z, rnd() * 6), c);
    col(e, f, 0, 0, 0.75, 0.55, 1.5);
  },

  scarecrow(p, e) {
    const f = frame(p, e, 0.2);
    const { k } = f;
    const W = e.W;
    const F = e.b2.fabricVC;
    k.boxB(W, 0.08, 2.0, 0.08, 0, -0.2, 0, { color: WOOD.dark });
    k.box(W, 1.5, 0.07, 0.07, 0, 1.5, 0, { color: WOOD.dark });
    // Hemd
    k.box(F, 0.5, 0.6, 0.26, 0, 1.3, 0, { color: '#6a7a9a' });
    k.box(F, 0.58, 0.2, 0.2, 0, 1.52, 0, { color: '#6a7a9a' });
    for (const sx of [-1, 1]) {
      k.box(F, 0.42, 0.16, 0.16, sx * 0.48, 1.5, 0, { color: '#7a6a5a' });
      k.cone(e.b2.strawVC, 0.07, 0.18, sx * 0.76, 1.5, 0, { rz: sx * Math.PI / 2, color: '#e0c070', seg: 6 });
    }
    k.box(F, 0.12, 0.12, 0.27, 0.12, 1.2, 0.0, { color: '#a83a2a' });
    for (let i = 0; i < 5; i++) k.box(F, 0.08, 0.18, 0.01, -0.2 + i * 0.1, 0.94, 0.13, { color: '#6a7a9a', rz: (i - 2) * 0.1 });
    k.cone(e.b2.strawVC, 0.12, 0.25, 0, 0.92, 0, { rx: Math.PI, color: '#e0c070', seg: 6 });
    // Kopf
    k.sphere(F, 0.17, 0.19, 0.16, 0, 1.82, 0, { color: '#c8a878' });
    k.box(e.VC, 0.04, 0.04, 0.02, -0.06, 1.85, 0.155, { color: '#2a2018' });
    k.box(e.VC, 0.04, 0.04, 0.02, 0.06, 1.85, 0.155, { color: '#2a2018' });
    k.box(e.VC, 0.12, 0.015, 0.02, 0, 1.76, 0.155, { color: '#2a2018', rz: 0.1 });
    k.cylB(F, 0.3, 0.025, 0, 1.94, 0, { color: '#5a4a32', seg: 12 });
    k.cylB(F, 0.14, 0.2, 0, 1.95, 0, { color: '#5a4a32', seg: 10, top: 0.7, rz: 0.08 });
    // Krähe auf dem Arm
    const c = k.at(0.6, 1.54, 0.0, 0.8);
    c.sphere(e.VC, 0.06, 0.06, 0.1, 0, 0.06, 0, { color: '#1e1e22' });
    c.sphere(e.VC, 0.04, 0.04, 0.045, 0, 0.12, 0.08, { color: '#1e1e22' });
    c.cone(e.VC, 0.012, 0.05, 0, 0.12, 0.14, { rx: Math.PI / 2, color: '#3a3a3a', seg: 4 });
    c.box(e.VC, 0.06, 0.01, 0.1, 0, 0.05, -0.12, { color: '#1e1e22', rx: 0.3 });
    ccol(e, f, 0, 0, 0.2, 1.9);
  },

  laundry_line(p, e) {
    const f = frame(p, e, 2.0);
    const { k, rnd } = f;
    const W = e.W;
    const F = e.b2.fabricVC;
    const ends: [number, number][] = [[-2.1, 0], [2.1, 0]];
    const hy: number[] = [];
    for (const [x] of ends) {
      const [wx, wz] = rotXZ(f.x, f.z, f.rot, x, 0);
      const gy = e.h(wx, wz) - f.y;
      hy.push(gy);
      k.boxB(W, 0.09, 2.0 - gy, 0.09, x, gy - 0.1, 0, { color: WOOD.dark });
      k.box(W, 0.06, 0.06, 0.5, x, 1.82, 0, { color: WOOD.dark });
    }
    // Leine mit Durchhang
    const N = 12;
    const sag = (u: number) => 1.84 - Math.sin(Math.PI * u) * 0.18;
    for (let i = 0; i < N; i++) {
      const u0 = i / N;
      const u1 = (i + 1) / N;
      k.rod(e.VC, -2.1 + 4.2 * u0, sag(u0), 0, -2.1 + 4.2 * u1, sag(u1), 0, 0.01, { color: '#d8cca8', seg: 4 });
    }
    const cloths: [number, number, number, string][] = [[-1.5, 0.55, 0.6, '#ece8dc'], [-0.75, 0.5, 0.45, '#7a9ac0'], [-0.05, 0.8, 0.95, '#ece4d4'], [0.75, 0.4, 0.55, '#c8784a'], [1.4, 0.45, 0.4, '#9ab07a']];
    for (const [x, w, h, c] of cloths) {
      const u = (x + 2.1) / 4.2;
      const y = sag(u);
      k.box(F, w, h, 0.012, x, y - h / 2, 0, { color: c, rx: (rnd() - 0.5) * 0.15, rz: (rnd() - 0.5) * 0.05 });
      for (const dx of [-w / 2 + 0.04, w / 2 - 0.04]) k.box(W, 0.02, 0.07, 0.03, x + dx, y - 0.01, 0, { color: WOOD.light });
    }
    ccol(e, f, -2.1, 0, 0.1, 2.0);
    ccol(e, f, 2.1, 0, 0.1, 2.0);
    void hy;
  },

  boat(p, e) {
    const [x, z] = p.pos;
    const water = e.region.terrain.waterLevel;
    const gy = e.h(x, z);
    const inWater = gy < water - 0.05;
    const y = inWater ? water - 0.12 : gy + 0.05;
    const rot = p.rot ?? 0;
    const sink = new GeometrySink();
    const k = new Kit(sink);
    buildBoatHull(e, k);
    const g = sink.build();
    const grp = new THREE.Group();
    grp.name = p.id ?? 'boat';
    grp.add(g);
    grp.position.set(x, y, z);
    grp.rotation.y = rot;
    if (!inWater) grp.rotation.z = 0.12;
    grp.userData.dynamic = true; // schaukelt (Updater)
    e.ctx.root.add(grp);
    if (inWater) {
      const ph = hashUnit(`boat${x}`) * 6;
      e.ctx.updaters.push((_dt, u) => {
        const t = u.time + ph;
        grp.position.y = y + Math.sin(t * 1.3) * 0.025;
        grp.rotation.z = Math.sin(t * 1.1) * 0.03;
        grp.rotation.x = Math.sin(t * 0.9 + 1) * 0.02;
      });
    }
    const [cx, cz] = rotXZ(x, z, rot, 0, 0);
    e.ctx.colliders.push(boxCol(cx, cz, 0.62, 1.7, rot, y - 0.3, y + 0.6, 'prop', p.id));
    if (p.id) e.ctx.handles[p.id] = grp;
  },

  fish_rack(p, e) {
    const f = frame(p, e, 1.0);
    const { k, rnd } = f;
    const W = e.W;
    for (const sx of [-1, 1]) {
      k.rod(W, sx * 1.0, 0, -0.45, sx * 1.0, 1.8, 0, 0.07, { color: WOOD.dark });
      k.rod(W, sx * 1.0, 0, 0.45, sx * 1.0, 1.8, 0, 0.07, { color: WOOD.dark });
    }
    k.cyl(W, 0.04, 2.3, 0, 1.75, 0, { rz: Math.PI / 2, color: WOOD.mid, seg: 6 });
    k.cyl(W, 0.035, 2.2, 0, 1.25, 0.2, { rz: Math.PI / 2, color: WOOD.mid, seg: 6 });
    for (let i = 0; i < 9; i++) {
      const x = -0.85 + i * 0.21;
      const yb = i % 2 ? 1.25 : 1.75;
      const zb = i % 2 ? 0.2 : 0;
      k.rod(e.VC, x, yb, zb, x, yb - 0.12, zb, 0.008, { color: '#c8b890', seg: 3 });
      const kk = k.at(x, yb - 0.32, zb, rnd() * 0.6 - 0.3);
      kk.sphere(e.b2.gloss, 0.04, 0.17, 0.02, 0, 0, 0, { color: pick(rnd, ['#9aa0a0', '#b08a5a', '#8a9a98', '#a8844a']) });
      kk.part(GEO.cyl(3, 0), e.VC, 0, -0.19, 0, 0.05, 0.07, 0.01, { rx: Math.PI, color: '#7a7a72' });
    }
    // Netz über dem Gestell
    k.box(e.b2.fabricVC, 1.2, 0.02, 0.9, -0.3, 1.45, 0.55, { rx: 1.1, color: '#5a5444' });
    col(e, f, 0, 0, 1.1, 0.5, 1.9);
  },

  gravestone(p, e) {
    const [x, z] = p.pos;
    const special = e.region.readables.some((r) => r.kind === 'tablet' && Math.hypot(r.pos[0] - x, r.pos[1] - z) < 0.3);
    const f = frame(p, e, 0.5);
    const { k, rnd } = f;
    const S = e.b2.rockVC;
    const stone = pick(rnd, ['#d8d4ca', '#ccc8be', '#e0dad0']);
    const v = (p.variant ?? 0) % 3;
    // Grabhügel vor dem Stein
    k.part(GEO.hemi(10, 4), e.VC, 0, -0.08, 0.95, 0.5, 0.22, 0.95, { color: '#5e5040' });
    k.part(GEO.hemi(10, 4), e.b2.leaf, 0, -0.06, 0.95, 0.46, 0.22, 0.9, { color: '#5a7a40' });
    if (special) {
      k.boxB(S, 1.0, 0.18, 0.4, 0, -0.08, 0, { color: shade(stone, 0.85) });
      k.boxB(S, 0.85, 1.05, 0.2, 0, 0.1, 0, { color: stone });
      k.part(halfCylGeo(), S, 0, 1.15, 0, 0.42, 0.2, 0.425, { rz: Math.PI / 2, ry: Math.PI / 2, color: stone });
      k.box(e.b2.engraved, 0.66, 0.7, 0.01, 0, 0.62, 0.105, { uv: 'keep' });
      k.box(goldVC(e), 0.06, 0.32, 0.02, 0, 1.25, 0.1, GOLD_OPTS);
      k.box(goldVC(e), 0.2, 0.06, 0.02, 0, 1.3, 0.1, GOLD_OPTS);
      for (let i = 0; i < 5; i++) k.sphere(e.VC, 0.05, 0.04, 0.05, -0.3 + i * 0.15, 0.12, 0.35, { color: pick(rnd, ['#e8d040', '#d84a5a', '#f0f0f0', '#a87ad8']) });
      col(e, f, 0, 0, 0.5, 0.22, 1.5);
      return;
    }
    if (v === 0) {
      k.boxB(S, 0.6, 0.75, 0.16, 0, -0.1, 0, { color: stone, rx: (rnd() - 0.5) * 0.08 });
      k.part(halfCylGeo(), S, 0, 0.65, 0, 0.3, 0.16, 0.3, { rz: Math.PI / 2, ry: Math.PI / 2, color: stone });
      k.box(e.b2.engraved, 0.42, 0.42, 0.01, 0, 0.4, 0.082, { uv: 'keep' });
    } else if (v === 1) {
      k.boxB(S, 0.5, 0.18, 0.3, 0, -0.08, 0, { color: shade(stone, 0.9) });
      k.boxB(S, 0.16, 1.15, 0.13, 0, 0.1, 0, { color: stone });
      k.boxB(S, 0.62, 0.15, 0.13, 0, 0.75, 0, { color: stone });
      k.part(GEO.torus(0.18, 4, 16), S, 0, 0.83, 0, 0.21, 0.21, 0.25, { color: stone });
    } else {
      const kk = k.at(0, 0, 0, 0, 1, -0.18, 0.12);
      kk.boxB(S, 0.55, 0.62, 0.14, 0, -0.15, 0, { color: shade(stone, 0.92) });
      kk.sphere(e.b2.leaf, 0.25, 0.05, 0.1, 0.05, 0.45, 0.05, { color: '#5a7a3a' });
    }
    col(e, f, 0, 0, 0.32, 0.12, 1.0);
  },

  stone_wall(p, e) {
    lineProp(p, e, 'stone_wall');
  },
  fence(p, e) {
    lineProp(p, e, 'fence');
  },
  hedge(p, e) {
    lineProp(p, e, 'hedge');
  },

  flower_bed(p, e) {
    const f = frame(p, e, 1.2);
    const { k, rnd } = f;
    const S = e.b2.rockVC;
    for (let i = 0; i < 14; i++) {
      const u = i / 13;
      for (const sz of [-1, 1]) k.geo(rockGeo(i + (sz > 0 ? 20 : 0), 0, 0.25), S, -1.25 + u * 2.5, 0.08, sz * 0.45, 0.13, 0.12, 0.11, { color: pick(rnd, ['#d0c8b8', '#c4beb0', '#dcd4c4']) });
    }
    for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) k.geo(rockGeo(40 + i, 0, 0.25), S, sx * 1.3, 0.08, -0.33 + i * 0.22, 0.12, 0.12, 0.12, { color: '#ccc4b4' });
    k.boxB(e.VC, 2.5, 0.16, 0.85, 0, -0.04, 0, { color: '#4e3c2c' });
    const cols = ['#d83a3a', '#e8c030', '#a858c8', '#f0f0f0', '#e87830', '#5a7ad8'];
    for (let i = 0; i < 26; i++) {
      const x = -1.1 + (i % 9) * 0.27 + (rnd() - 0.5) * 0.1;
      const z = -0.28 + Math.floor(i / 9) * 0.28 + (rnd() - 0.5) * 0.08;
      const h = 0.2 + rnd() * 0.25;
      k.sphere(e.b2.leaf, 0.12, 0.1 + rnd() * 0.05, 0.12, x, 0.15, z, { color: shade('#4a7a30', 0.8 + rnd() * 0.4) });
      const c = pick(rnd, cols);
      for (let j = 0; j < 3; j++) {
        const ox = (rnd() - 0.5) * 0.16;
        const oz = (rnd() - 0.5) * 0.16;
        k.rod(e.VC, x + ox, 0.12, z + oz, x + ox * 1.2, 0.12 + h, z + oz * 1.2, 0.008, { color: '#3a6a2a', seg: 3 });
        k.sphere(e.VC, 0.04, 0.03, 0.04, x + ox * 1.2, 0.13 + h, z + oz * 1.2, { color: c, w: 6, h: 4 });
      }
    }
  },

  signpost(p, e) {
    const f = frame(p, e, 0.2);
    const { k } = f;
    const W = e.W;
    k.boxB(W, 0.13, 2.7, 0.13, 0, -0.25, 0, { color: WOOD.dark });
    k.part(GEO.cyl(4, 0), W, 0, 2.55, 0, 0.13, 0.18, 0.13, { ry: Math.PI / 4, color: WOOD.black });
    const arms: [number, number][] = [[2.15, Math.PI / 2], [1.85, -Math.PI / 2 + 0.3], [1.55, Math.PI]];
    for (const [y, a] of arms) {
      const kk = k.at(0, y, 0, a);
      kk.box(e.b2.signText, 0.06, 0.22, 0.85, 0, 0, 0.5, { uv: 'keep' });
      kk.part(GEO.cyl(3, 0), W, 0, 0, 0.98, 0.15, 0.06, 0.15, { rz: Math.PI / 2, ry: Math.PI / 2, rx: 0, color: '#9a7650' });
    }
    ccol(e, f, 0, 0, 0.18, 2.6);
    marker(e, p.id, f.x, f.y, f.z);
  },

  wayside_shrine(p, e) {
    const f = frame(p, e, 0.5);
    const { k } = f;
    const S = e.b2.rockVC;
    const stone = '#e8e0d0';
    k.boxB(S, 0.7, 0.3, 0.7, 0, -0.12, 0, { color: shade(stone, 0.9) });
    k.boxB(S, 0.8, 0.08, 0.8, 0, 0.14, 0, { color: shade(stone, 0.95) });
    k.cylB(S, 0.15, 1.2, 0, 0.18, 0, { color: stone, seg: 8, top: 0.85 });
    k.boxB(S, 0.62, 0.08, 0.55, 0, 1.38, 0, { color: shade(stone, 0.95) });
    // Nische (offen nach +Z)
    k.boxB(S, 0.56, 0.62, 0.06, 0, 1.46, -0.22, { color: stone });
    for (const sx of [-1, 1]) k.boxB(S, 0.06, 0.62, 0.5, sx * 0.25, 1.46, 0, { color: stone });
    k.boxB(e.VC, 0.44, 0.6, 0.02, 0, 1.46, -0.19, { color: '#3a5a9a' });
    for (const s of [-1, 1]) k.box(e.b2.rockVC, 0.78, 0.05, 0.42, s * 0.2, 2.2, 0.02, { rz: s * -0.7, color: '#5a5e66' });
    k.part(GEO.cyl(3, 1), S, 0, 2.08, 0.25, 0.32, 0.04, 0.32, { rx: Math.PI / 2, rz: 0, ry: 0, color: stone });
    k.sphere(goldVC(e), 0.05, 0.05, 0.05, 0, 2.44, 0.02, GOLD_OPTS);
    // Figur
    k.geo(GEO.lathe('figurine', lp(0, 0, 0.09, 0, 0.08, 0.15, 0.05, 0.3, 0.04, 0.32, 0, 0.32), 10), e.b2.ashlarVC, 0, 1.54, -0.07, 1, 1, 1, { color: '#f0ece0' });
    k.sphere(e.b2.ashlarVC, 0.045, 0.05, 0.045, 0, 1.9, -0.07, { color: '#f0e0c8' });
    k.part(GEO.torus(0.1, 4, 14), goldVC(e), 0, 1.93, -0.1, 0.07, 0.07, 0.07, GOLD_OPTS);
    k.cyl(e.VC, 0.06, 0.3, 0, 1.7, -0.07, { color: '#5a8ac8', seg: 8, top: 0.6 });
    // Kerze & Blumen
    k.cylB(brassVC(e), 0.04, 0.02, 0.15, 1.46, 0.12, { seg: 8, color: '#c09040' });
    k.cylB(e.VC, 0.02, 0.09, 0.15, 1.48, 0.12, { color: '#f0e8d0', seg: 8 });
    addFlame(e.ctx, k.point(0.15, 1.575, 0.12), 0.06, '#ffae4a', 0.8);
    e.ctx.lights.push({ pos: k.point(0.15, 1.62, 0.18), color: 0xffb060, intensity: 0.5, distance: 3.5, kind: 'candle', flicker: true, nightOnly: true });
    for (let i = 0; i < 6; i++) {
      const a = i * 0.9;
      k.rod(e.VC, -0.1, 0.18, 0.4, -0.1 + Math.cos(a) * 0.08, 0.42, 0.4 + Math.sin(a) * 0.06, 0.008, { color: '#3a6a2a', seg: 3 });
      k.sphere(e.VC, 0.035, 0.03, 0.035, -0.1 + Math.cos(a) * 0.08, 0.43, 0.4 + Math.sin(a) * 0.06, { color: i % 2 ? '#f0e8f0' : '#e8c040', w: 6, h: 4 });
    }
    k.geo(GEO.lathe('vase', lp(0, 0, 0.06, 0, 0.08, 0.08, 0.05, 0.16, 0.06, 0.2, 0, 0.2), 8), e.b2.gloss, -0.1, 0.18, 0.4, 1, 1, 1, { color: '#7a5a8a' });
    col(e, f, 0, 0, 0.38, 0.38, 2.3, 'prop', p.id);
  },

  apple_tree(p, e) {
    const f = frame(p, e, 0.3);
    const { k, rnd } = f;
    const bark = '#6a5442';
    k.cylB(e.W, 0.2, 1.7, 0, -0.1, 0, { top: 0.7, seg: 8, color: bark, rz: (rnd() - 0.5) * 0.1 });
    const branches: [number, number, number][] = [];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + rnd();
      const bx = Math.cos(a) * 1.0;
      const bz = Math.sin(a) * 1.0;
      const by = 2.3 + rnd() * 0.5;
      k.rod(e.W, 0, 1.5, 0, bx, by, bz, 0.08, { seg: 6, color: bark });
      branches.push([bx, by, bz]);
    }
    const blobs: [number, number, number, number][] = [[0, 2.9, 0, 1.25], [0.2, 3.7, -0.1, 0.8]];
    for (const [bx, by, bz] of branches) blobs.push([bx * 1.05, by + 0.2, bz * 1.05, 0.85 + rnd() * 0.25]);
    k.geo(foliageGeometry({ seed: Math.floor(rnd() * 900) + 1, clumps: blobs, palette: 'birch', leaf: 'small', cards: 15, size: 1.35, squash: 0.82 }), foliageMaterial(), 0, 0, 0, 1, 1, 1, LEAFY);
    for (let i = 0; i < 22; i++) {
      const [x, y, z, r] = pick(rnd, blobs);
      const a = rnd() * Math.PI * 2;
      const el = (rnd() - 0.3) * 1.2;
      k.sphere(e.b2.gloss, 0.06, 0.055, 0.06, x + Math.cos(a) * Math.cos(el) * r * 0.98, y + Math.sin(el) * r * 0.8, z + Math.sin(a) * Math.cos(el) * r * 0.98, { color: rnd() < 0.8 ? '#c8302a' : '#d8a030', w: 6, h: 5 });
    }
    for (let i = 0; i < 4; i++) {
      const a = rnd() * Math.PI * 2;
      const d = 0.6 + rnd() * 1.2;
      const [wx, wz] = rotXZ(f.x, f.z, f.rot, Math.cos(a) * d, Math.sin(a) * d);
      k.sphere(e.b2.gloss, 0.055, 0.05, 0.055, Math.cos(a) * d, e.h(wx, wz) - f.y + 0.04, Math.sin(a) * d, { color: '#b83a2a', w: 6, h: 5 });
    }
    ccol(e, f, 0, 0, 0.3, 4.0, 'tree');
  },

  /** Dorflinde mit achteckiger Rundbank (Weiler Lindenbruch, Version 2.18) */
  linden_tree(p, e) {
    const f = frame(p, e, 0.3);
    const { k, rnd } = f;
    const bark = '#5e4c3a';
    k.cylB(e.W, 0.55, 3.5, 0, -0.15, 0, { top: 0.62, seg: 10, color: bark });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + rnd() * 0.6;
      k.rod(e.W, Math.cos(a) * 0.3, 0.55, Math.sin(a) * 0.3, Math.cos(a) * 0.92, -0.12, Math.sin(a) * 0.92, 0.13, { seg: 5, color: shade(bark, 0.92) });
    }
    const branches: [number, number, number][] = [];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + rnd() * 0.5;
      const r = 2.3 + rnd() * 0.8;
      const by = 4.7 + rnd() * 1.3;
      k.rod(e.W, 0, 3.0, 0, Math.cos(a) * r, by, Math.sin(a) * r, 0.15, { seg: 6, color: bark });
      branches.push([Math.cos(a) * r, by, Math.sin(a) * r]);
    }
    const blobs: [number, number, number, number][] = [[0, 5.6, 0, 2.2]];
    for (const [bx, by, bz] of branches) blobs.push([bx * 1.12, by + 0.2, bz * 1.12, 1.45 + rnd() * 0.45]);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rnd() * 0.6;
      blobs.push([Math.cos(a) * 1.9, 7.1 + rnd() * 0.7, Math.sin(a) * 1.9, 1.3 + rnd() * 0.35]);
    }
    blobs.push([0, 8.7, 0, 1.4]);
    k.geo(foliageGeometry({ seed: 77, clumps: blobs, palette: 'oak', leaf: 'broad', cards: 18, size: 1.25, squash: 0.82 }), foliageMaterial(), 0, 0, 0, 1, 1, 1, LEAFY);
    const wood = '#8a6a44';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const b = a + Math.PI / 8;
      k.boxB(e.W, 0.98, 0.07, 0.42, Math.cos(a) * 1.15, 0.42, Math.sin(a) * 1.15, { ry: -a + Math.PI / 2, color: wood });
      k.boxB(e.W, 0.08, 0.42, 0.34, Math.cos(b) * 1.15, 0, Math.sin(b) * 1.15, { ry: -b + Math.PI / 2, color: shade(wood, 0.8) });
    }
    ccol(e, f, 0, 0, 1.4, 8.5, 'tree');
  },

  /** Firstzelt aus Segeltuch (Lager der Gefährten, Version 2.19); Öffnung bei lokal +Z. variant wählt die Tuchfarbe. */
  camp_tent(p, e) {
    const f = frame(p, e, 1.4);
    const { k } = f;
    const F = e.b2.fabricVC;
    const cloth = ['#cfc3a4', '#8a9478', '#b9a27c'][(p.variant ?? 0) % 3];
    const trim = ['#7a2a22', '#3a4a5a', '#4a5a34'][(p.variant ?? 0) % 3];
    const HW = 1.2, HD = 1.4, H = 1.85;
    const slant = Math.hypot(HW, H);
    const ang = Math.atan2(H, HW);
    for (const sx of [-1, 1]) {
      k.box(F, slant, 0.03, HD * 2, sx * HW * 0.5, H * 0.5, 0, { rz: -sx * ang, color: cloth });
      // Saumstreifen und Abspannleinen
      k.box(F, 0.26, 0.034, HD * 2 + 0.01, sx * (HW - 0.09), 0.14, 0, { rz: -sx * ang, color: trim });
      for (const sz of [-1, 1]) {
        k.rod(e.VC, sx * HW * 0.55, H * 0.55, sz * HD * 0.9, sx * (HW + 0.75), 0.04, sz * (HD + 0.25), 0.008, { seg: 3, color: '#a08a60' });
        k.cylB(e.W, 0.025, 0.2, sx * (HW + 0.75), -0.05, sz * (HD + 0.25), { seg: 4, color: '#5a4630' });
      }
    }
    for (const z of [-HD, HD]) k.rod(e.W, 0, -0.05, z, 0, H + 0.14, z, 0.04, { seg: 6, color: '#6a5238' });
    k.rod(e.W, 0, H + 0.02, -HD - 0.12, 0, H + 0.02, HD + 0.12, 0.035, { seg: 6, color: '#6a5238' });
    // Rückwand (beidseitig sichtbar) und zurückgeschlagene Eingangsbahnen
    const tri = (pts: number[], color: string): void => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
      g.computeVertexNormals();
      k.geo(g, F, 0, 0, 0, 1, 1, 1, { uv: 'keep', color });
    };
    tri([HW, 0, -HD, -HW, 0, -HD, 0, H, -HD], shade(cloth, 0.9));
    tri([-HW, 0, -HD + 0.01, HW, 0, -HD + 0.01, 0, H, -HD + 0.01], shade(cloth, 0.72));
    for (const sx of [-1, 1]) {
      tri([sx * HW, 0, HD, sx * HW * 0.42, 0, HD + 0.02, sx * 0.05, H, HD], shade(cloth, 0.94));
      tri([sx * HW * 0.42, 0, HD - 0.01, sx * HW, 0, HD - 0.01, sx * 0.05, H, HD - 0.01], shade(cloth, 0.7));
    }
    // Bodenplane, Gepäck im Zelt
    k.box(F, HW * 1.7, 0.02, HD * 1.9, 0, 0.012, 0, { color: shade(cloth, 0.6) });
    k.boxB(e.W, 0.5, 0.32, 0.36, -0.5, 0.02, -0.8, { color: '#6a5238', ry: 0.2 });
    k.sphere(F, 0.24, 0.17, 0.2, 0.45, 0.19, -0.75, { color: shade(trim, 1.1) });
    col(e, f, 0, -0.1, HW, HD - 0.1, H, 'prop', p.id);
  },

  /** Schlafrolle mit Decke und Kopfrolle; variant wählt die Deckenfarbe. Kopfende bei lokal −Z. */
  bedroll(p, e) {
    const f = frame(p, e, 0.6);
    const { k } = f;
    const F = e.b2.fabricVC;
    const blanket = ['#7a2a22', '#3a5a3a', '#3a4a6a', '#8a6a2a', '#5a3a5a', '#4a4a48', '#6a4a2a'][(p.variant ?? 0) % 7];
    k.box(F, 0.78, 0.035, 1.9, 0, 0.03, 0, { color: '#b9a888' });
    k.box(F, 0.8, 0.05, 1.2, 0, 0.06, 0.32, { color: blanket });
    k.box(F, 0.81, 0.052, 0.1, 0, 0.062, -0.24, { color: shade(blanket, 1.35) });
    k.cyl(F, 0.09, 0.6, 0, 0.1, -0.78, { rz: Math.PI / 2, seg: 8, color: shade(blanket, 0.75) });
  },

  standing_stone(p, e) {
    const f = frame(p, e, 0.5);
    const { k, rnd } = f;
    const v = (p.variant ?? 0) % 3;
    const dims: [number, number, number][] = [[0.6, 1.5, 0.36], [0.54, 1.8, 0.34], [0.68, 1.3, 0.4]];
    const [sx, sy, sz] = dims[v];
    const tone = shade('#c8c4ba', 0.92 + rnd() * 0.12);
    k.geo(mossy(menhirGeo(500 + v), tone, sx, sy, sz, 1.1), e.b2.rockVC, 0, sy * 0.85, 0, sx, sy, sz, { color: tone, keepColors: true, rx: (rnd() - 0.5) * 0.12, rz: (rnd() - 0.5) * 0.12, uvScale: 1.6 });
    k.part(GEO.hemi(8, 3), e.b2.leaf, 0, 0, 0, sx * 1.4, 0.12, sz * 1.5, { color: '#4e6a38' });
    // eingeritzte Spirale (schwach leuchtend in der Nacht wäre Sache der Runensteine – hier nur Gravur)
    k.part(GEO.torus(0.08, 3, 14, Math.PI * 1.6), e.VC, 0, sy * 1.0, sz * 0.95, 0.14, 0.14, 0.05, { color: '#5a564e' });
    ccol(e, f, 0, 0, Math.max(sx, sz) * 0.95, sy * 1.8, 'rock');
  },

  altar_stone(p, e) {
    const f = frame(p, e, 1.0);
    const { k, rnd } = f;
    const S = e.b2.rockVC;
    k.geo(rockGeo(601, 1, 0.12), S, -0.6, 0.3, 0, 0.32, 0.4, 0.45, { color: '#bcb8ac' });
    k.geo(rockGeo(602, 1, 0.12), S, 0.6, 0.3, 0, 0.32, 0.4, 0.45, { color: '#bcb8ac' });
    k.boxB(S, 2.1, 0.3, 1.15, 0, 0.62, 0, { color: '#cac6ba', rx: 0.02 });
    k.box(e.b2.engraved, 1.3, 0.01, 0.6, 0, 0.885, 0, { uv: 'keep', rx: -Math.PI / 2 });
    k.part(GEO.hemi(8, 3), e.b2.leaf, -0.7, 0.86, -0.3, 0.35, 0.05, 0.25, { color: '#5a7a40' });
    k.part(GEO.hemi(8, 3), e.b2.leaf, 0.0, 0.0, 0.0, 1.3, 0.12, 0.9, { color: '#4e6a38' });
    // Opfergaben
    k.geo(GEO.lathe('offerBowl', lp(0, 0, 0.06, 0, 0.12, 0.05, 0.11, 0.06, 0, 0.03), 10), e.b2.gloss, 0.45, 0.88, 0.15, 1, 1, 1, { color: '#8a6a4a' });
    for (let i = 0; i < 5; i++) k.sphere(e.VC, 0.03, 0.02, 0.03, 0.45 + Math.cos(i) * 0.05, 0.93, 0.15 + Math.sin(i) * 0.05, { color: '#c8302a' });
    for (let i = 0; i < 4; i++) k.sphere(e.VC, 0.05, 0.02, 0.05, -0.3 + rnd() * 0.3, 0.9, 0.2 + rnd() * 0.15, { color: pick(rnd, ['#e8e0f0', '#9ab0e8', '#f0d860']) });
    col(e, f, 0, 0, 0.98, 0.55, 0.95, 'rock');
  },

  mill_sacks(p, e) {
    const f = frame(p, e, 0.8);
    const { k, rnd } = f;
    k.boxB(e.W, 1.4, 0.12, 1.0, 0, 0, 0, { color: WOOD.old });
    const flour = '#ece4d0';
    for (let i = 0; i < 4; i++) sackAt(e, k, -0.42 + (i % 2) * 0.62, 0.12, -0.24 + Math.floor(i / 2) * 0.5, shade(flour, 0.94 + rnd() * 0.08), rnd() * 2, 1, true);
    sackAt(e, k, 0.1, 0.55, 0.0, flour, 0.5, 1, true);
    sackAt(e, k, 0.95, 0, 0.3, flour, 1.2);
    // Sackkarre
    const kk = k.at(-1.1, 0, 0.4, 0.4);
    kk.rod(e.W, -0.2, 0.15, 0, -0.25, 1.2, -0.3, 0.05, { color: WOOD.mid });
    kk.rod(e.W, 0.2, 0.15, 0, 0.25, 1.2, -0.3, 0.05, { color: WOOD.mid });
    kk.boxB(e.b2.metal, 0.45, 0.02, 0.25, 0, 0.0, 0.12, { color: '#4a4a4c' });
    wheelAt(e, kk, -0.28, 0.15, 0.0, 0.15);
    wheelAt(e, kk, 0.28, 0.15, 0.0, 0.15);
    col(e, f, 0.1, 0.05, 0.85, 0.6, 1.0);
    surface(e, f, 0.0, 0.0, 0.6, 0.4, 0.95);
  },

  rock_big(p, e) {
    const f = frame(p, e, 0.8);
    const { k, rnd } = f;
    const seed = Math.floor(hashUnit(`rock${p.pos[0]}|${p.pos[1]}`) * 1000);
    const tone = shade('#c0bcb2', 0.9 + rnd() * 0.15);
    k.geo(mossy(rockGeo(seed, 1, 0.24), tone, 1.6, 1.15, 1.3), e.b2.rockVC, 0, 0.55, 0, 1.6, 1.15, 1.3, { color: tone, keepColors: true, ry: rnd() * 6, uvScale: 1.8 });
    k.geo(rockGeo(seed + 1, 0, 0.3), e.b2.rockVC, 1.3, 0.15, 0.6, 0.5, 0.4, 0.45, { color: '#b4b0a6' });
    ccol(e, f, 0, 0, 1.45, 1.8, 'rock');
  },

  campfire_old(p, e) {
    const f = frame(p, e, 0.8);
    const { k, rnd } = f;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      k.geo(rockGeo(700 + i, 0, 0.3), e.b2.rockVC, Math.cos(a) * 0.6, 0.06, Math.sin(a) * 0.6, 0.16, 0.13, 0.14, { color: shade('#b8b4ac', 0.8 + rnd() * 0.3) });
    }
    k.cylB(e.VC, 0.52, 0.03, 0, -0.01, 0, { color: '#3a3632', seg: 14 });
    k.sphere(e.VC, 0.35, 0.05, 0.3, 0.05, 0.02, 0, { color: '#6a6660' });
    for (let i = 0; i < 4; i++) k.cyl(e.W, 0.06, 0.65, 0, 0.08, 0, { rz: Math.PI / 2 - 0.1, ry: i * 0.8 + rnd(), color: i % 2 ? '#2a2420' : '#3a2e24', seg: 6 });
    // Sitzstamm & umgestürztes Dreibein
    k.cyl(e.W, 0.2, 1.5, 0, 0.18, 1.5, { rz: Math.PI / 2, ry: 0.3, color: '#7a6450', seg: 9 });
    k.rod(e.b2.metal, -0.9, 0.02, -0.4, -0.2, 0.05, -0.9, 0.02, { color: '#3a3836', seg: 5 });
    k.rod(e.b2.metal, -0.9, 0.02, -0.4, -1.4, 0.03, -1.0, 0.02, { color: '#3a3836', seg: 5 });
    k.sphere(e.b2.metal, 0.18, 0.12, 0.18, -1.2, 0.08, 0.1, { color: '#2e2c2a' });
  },
};

// ───────────────────────────── Hilfsmodelle ─────────────────────────────

/** Gold/Messing im Außenbereich über das Vertex-Farb-Metall (spart Drawcalls) */
const GOLD_OPTS = { color: '#e0b040' };
function goldVC(e: Env): THREE.Material {
  return e.b2.metal;
}
function brassVC(e: Env): THREE.Material {
  return e.b2.metal;
}

function halfCylGeo(): THREE.BufferGeometry {
  return GEO.custom('halfcyl', () => new THREE.CylinderGeometry(1, 1, 1, 12, 1, false, 0, Math.PI));
}

export function anvilAt(e: { W: THREE.Material; b2: B2Mats }, k: Kit, x: number, y: number, z: number): void {
  const M = e.b2.metal;
  const c = '#3a3a3e';
  const kk = k.at(x, y, z);
  kk.boxB(M, 0.42, 0.08, 0.26, 0, 0, 0, { color: c });
  kk.boxB(M, 0.2, 0.14, 0.14, 0, 0.08, 0, { color: c });
  kk.boxB(M, 0.46, 0.1, 0.17, 0.0, 0.22, 0, { color: '#4a4a50' });
  kk.part(GEO.cone(8), M, 0.33, 0.27, 0, 0.065, 0.24, 0.065, { rz: -Math.PI / 2, color: '#4a4a50' });
  kk.boxB(M, 0.1, 0.08, 0.15, -0.26, 0.22, 0, { color: '#4a4a50' });
}

function chicken(e: Env, k: Kit, c: string): void {
  k.sphere(e.VC, 0.13, 0.11, 0.17, 0, 0.18, 0, { color: c });
  k.sphere(e.VC, 0.06, 0.07, 0.06, 0, 0.32, 0.12, { color: c });
  k.box(e.VC, 0.015, 0.05, 0.05, 0, 0.39, 0.12, { color: '#c82a2a' });
  k.cone(e.VC, 0.018, 0.04, 0, 0.32, 0.19, { rx: Math.PI / 2, color: '#e0a030', seg: 4 });
  k.sphere(e.VC, 0.06, 0.09, 0.03, 0, 0.27, -0.16, { color: shade(c, 0.85), rx: -0.4 });
  for (const s of [-1, 1]) k.rod(e.VC, s * 0.04, 0.09, 0, s * 0.05, 0, 0.02, 0.012, { color: '#e0a030', seg: 3 });
}

function buildCart(e: Env, f: Frame, broken: boolean): void {
  const W = e.W;
  const { rnd } = f;
  // Wagenkasten entlang lokal Z (Deichsel nach +Z)
  const k = broken ? f.k.at(0, 0, 0, 0, 1, 0.05, -0.2) : f.k;
  const bedY = 0.62;
  k.boxB(W, 1.25, 0.06, 1.9, 0, bedY, 0, { color: WOOD.mid });
  for (const sx of [-1, 1]) {
    plankBox(e, k, 0.05, 0.36, 1.9, sx * 0.64, bedY + 0.06, 0, WOOD.mid, 0, 2);
    k.boxB(W, 0.08, 0.08, 1.95, sx * 0.6, bedY - 0.08, 0, { color: WOOD.dark });
    for (const z of [-0.85, 0, 0.85]) k.boxB(W, 0.06, 0.42, 0.06, sx * 0.66, bedY, z, { color: WOOD.dark });
  }
  plankBox(e, k, 1.3, 0.36, 0.05, 0, bedY + 0.06, -0.95, WOOD.mid, 0, 2);
  k.rod(W, -0.3, bedY - 0.05, 0.9, -0.25, 0.28, 2.4, 0.07, { color: WOOD.dark });
  k.rod(W, 0.3, bedY - 0.05, 0.9, 0.25, 0.28, 2.4, 0.07, { color: WOOD.dark });
  k.rod(W, -0.27, 0.42, 1.8, 0.27, 0.42, 1.8, 0.05, { color: WOOD.dark });
  k.cyl(e.b2.metal, 0.04, 1.5, 0, 0.5, 0, { rz: Math.PI / 2, color: '#3a3a3a', seg: 6 });
  wheelAt(e, k, -0.78, 0.5, 0, 0.5, 0, Math.PI / 2);
  if (broken) {
    // Rad abgefallen und liegt daneben, Kiste/Fass verrutscht
    f.k.at(1.3, 0.05, -0.3, 0.6).part(GEO.torus(0.09, 5, 20), W, 0, 0, 0, 0.5, 0.5, 0.8, { rx: Math.PI / 2, color: WOOD.dark });
    wheelAt(e, f.k, 1.3, 0.06, -0.3, 0.5, Math.PI / 2, 0.6, true);
    f.k.geo(rockGeo(611, 0, 0.25), e.b2.rockVC, 0.62, 0.12, 0.1, 0.22, 0.2, 0.22, { color: '#b8b4aa' });
    barrelAt(e, k, 0.1, bedY + 0.06, -0.3, { lid: true, color: '#9a6a40', scale: 0.85 });
    sackAt(e, k, -0.3, bedY + 0.06, 0.4, '#c8b08a', 0.4, 0.9, true);
    k.part(GEO.torus(0.15, 4, 12, Math.PI * 1.2), e.b2.metal, 0.75, 0.5, 0, 0.25, 0.25, 0.25, { ry: Math.PI / 2, color: '#5a4a3a' });
  } else {
    wheelAt(e, k, 0.78, 0.5, 0, 0.5, 0, Math.PI / 2);
    // Ladung
    const load = rnd();
    if (load < 0.5) {
      for (let i = 0; i < 4; i++) sackAt(e, k, -0.28 + (i % 2) * 0.56, bedY + 0.06, -0.5 + Math.floor(i / 2) * 0.55, '#d8c8a0', rnd(), 0.85, true);
      barrelAt(e, k, 0, bedY + 0.06, 0.5, { lid: true, scale: 0.75 });
    } else {
      crateAt(e, k, -0.25, bedY + 0.06, -0.5, 0.55, 0.1);
      crateAt(e, k, 0.28, bedY + 0.06, -0.45, 0.5, -0.2);
      sackAt(e, k, 0, bedY + 0.06, 0.4, '#c8b08a', 0.3, 0.9, true);
    }
  }
  col(e, f, 0, 0.3, 0.85, 1.25, 1.3);
}

function buildBoatHull(e: Env, k: Kit): void {
  // Rumpf: Querschnitte entlang Z (Bug +Z), Halbellipsen, Breite ∝ sin
  const L = 3.2;
  const N = 14;
  const M = 9;
  const pos: number[] = [];
  const outer = (i: number, j: number): THREE.Vector3 => {
    const u = i / N;
    const z = (u - 0.5) * L;
    const wf = Math.pow(Math.sin(Math.PI * Math.min(0.98, Math.max(0.02, u * 0.92 + 0.04))), 0.7);
    const hw = 0.58 * wf;
    const depth = 0.42 * (0.55 + 0.45 * wf);
    const top = 0.5 + 0.12 * Math.pow(Math.abs(u - 0.5) * 2, 2);
    const a = (j / M) * Math.PI;
    return new THREE.Vector3(Math.cos(a) * hw, top - Math.sin(a) * depth - (1 - Math.sin(a)) * 0.0, z);
  };
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < M; j++) {
      const a = outer(i, j);
      const b = outer(i + 1, j);
      const c = outer(i + 1, j + 1);
      const d = outer(i, j + 1);
      pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  k.geo(g, e.b2.woodDS, 0, 0, 0, 1, 1, 1, { color: '#b08a60', uvScale: 0.8 });
  // Planken-Streifen außen
  for (let s = 0; s < 3; s++) {
    const j = 1 + s * 2.5;
    for (let i = 0; i < N; i++) {
      const a = outer(i, j);
      const b = outer(i + 1, j);
      k.rod(e.W, a.x * 1.01, a.y, a.z, b.x * 1.01, b.y, b.z, 0.03, { color: '#5a4030', d: 0.02 });
      const a2 = outer(i, M - j);
      const b2 = outer(i + 1, M - j);
      k.rod(e.W, a2.x * 1.01, a2.y, a2.z, b2.x * 1.01, b2.y, b2.z, 0.03, { color: '#5a4030', d: 0.02 });
    }
  }
  // Dollbord
  for (let i = 0; i < N; i++) {
    for (const j of [0, M]) {
      const a = outer(i, j);
      const b = outer(i + 1, j);
      k.rod(e.W, a.x, a.y + 0.02, a.z, b.x, b.y + 0.02, b.z, 0.05, { color: '#4a3424' });
    }
  }
  // Ducht, Riemen
  for (const z of [-0.6, 0.35]) k.boxB(e.W, 1.0, 0.04, 0.22, 0, 0.36, z, { color: '#9a7a54' });
  k.rod(e.W, -0.3, 0.42, -0.9, 0.35, 0.47, 1.0, 0.04, { color: '#b08a5a', seg: 6 });
  k.rod(e.W, 0.3, 0.42, -0.95, -0.3, 0.47, 0.95, 0.04, { color: '#b08a5a', seg: 6 });
  k.box(e.W, 0.14, 0.02, 0.45, 0.35, 0.47, 1.05, { color: '#b08a5a', ry: 0.3 });
  k.box(e.W, 0.14, 0.02, 0.45, -0.32, 0.47, 1.0, { color: '#b08a5a', ry: -0.3 });
  k.boxB(e.b2.waterStill, 0.6, 0.01, 1.6, 0, 0.13, 0, {});
  k.part(GEO.torus(0.15, 4, 12), e.VC, 0.1, 0.42, 1.25, 0.12, 0.12, 0.12, { rx: Math.PI / 2, color: '#c8b080' });
}

/** Laubkörper: Atlas-UV und eigene Vertexfarben beibehalten */
const LEAFY = { uv: 'keep', keepColors: true } as const;

// ───────────────────────────── Linienobjekte ─────────────────────────────

/** Heckenstück von 2,6 m Länge in sechs Formen (jedes Stück einzeln zu formen kostete beim Laden eine halbe Sekunde) */
const HEDGES = 6;
const hedges: THREE.BufferGeometry[] = [];
function hedgeGeo(v: number): THREE.BufferGeometry {
  if (hedges[v]) return hedges[v];
  const rnd = rngFor(`hedge|${v}`);
  const clumps: [number, number, number, number][] = [];
  for (let q = 0; q < 4; q++) {
    const u = ((q + 0.5) / 4 - 0.5) * 2.6;
    clumps.push([u + (rnd() - 0.5) * 0.12, 0.42, (rnd() - 0.5) * 0.2, 0.56 + rnd() * 0.08]);
    clumps.push([u + (rnd() - 0.5) * 0.2, 1.02 + rnd() * 0.12, (rnd() - 0.5) * 0.22, 0.46 + rnd() * 0.1]);
  }
  return (hedges[v] = foliageGeometry({ seed: 900 + v * 37, clumps, palette: 'bush', leaf: 'small', cards: 9, size: 1.55, squash: 0.95 }));
}

function lineProp(p: PropDef, e: Env, type: 'stone_wall' | 'fence' | 'hedge'): void {
  const pts = p.points;
  if (!pts || pts.length < 2) return;
  const root = new Kit(e.ctx.sink);
  const rnd = rngFor(`${type}|${pts[0][0]}|${pts[0][1]}`);
  let total = 0;
  for (let i = 0; i + 1 < pts.length; i++) total += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  const railFence = type === 'fence' && total > 45;
  const s = p.scale ?? 1;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) continue;
    const rot = Math.atan2(-dz, dx); // lokale +X entlang des Segments
    const ux = dx / len;
    const uz = dz / len;
    const at = (t: number) => {
      const x = ax + ux * t;
      const z = az + uz * t;
      return { x, z, y: e.h(x, z) };
    };
    if (type === 'stone_wall') {
      const H = 1.05 * s;
      const T = 0.55;
      const n = Math.max(1, Math.ceil(len / 1.2));
      for (let j = 0; j < n; j++) {
        const t0 = (j / n) * len;
        const t1 = ((j + 1) / n) * len;
        const c = at((t0 + t1) / 2);
        const gmin = Math.min(at(t0).y, at(t1).y, c.y);
        const piece = t1 - t0 + 0.04;
        const kk = root.at(c.x, gmin, c.z, rot);
        kk.boxB(e.mats.stoneWall, piece, H + 0.35 - (rnd() * 0.08), T, 0, -0.35, 0, { uvScale: 1.6 });
        // Abdecksteine
        const m = Math.max(2, Math.round(piece / 0.42));
        for (let q = 0; q < m; q++) {
          const xx = -piece / 2 + (q + 0.5) * (piece / m);
          kk.boxB(e.b2.rockVC, piece / m - 0.03, 0.1 + rnd() * 0.05, T + 0.08, xx, H - 0.06, (rnd() - 0.5) * 0.04, { color: shade('#c4beb2', 0.85 + rnd() * 0.25), ry: (rnd() - 0.5) * 0.12, rz: (rnd() - 0.5) * 0.06 });
        }
        if (rnd() < 0.25) kk.geo(rockGeo(830 + (j % 5), 0, 0.3), e.b2.leaf, (rnd() - 0.5) * piece * 0.6, H + 0.05, (rnd() - 0.5) * 0.2, 0.18 + rnd() * 0.12, 0.035, 0.14, { color: '#6a7a44' });
        if (rnd() < 0.45) kk.geo(rockGeo(840 + (j % 5), 0, 0.3), e.b2.leaf, (rnd() - 0.5) * piece, 0.08, (T / 2 + 0.05) * (rnd() < 0.5 ? 1 : -1), 0.3, 0.22, 0.16, { color: '#4e7034' });
      }
      const c = at(len / 2);
      e.ctx.colliders.push(boxCol(c.x, c.z, len / 2 + T / 2, T / 2, rot, c.y - 0.3, c.y + H + 0.1, 'wall'));
    } else if (type === 'fence') {
      const W = e.W;
      const spacing = railFence ? 2.4 : 2.0;
      const n = Math.max(1, Math.round(len / spacing));
      const posts: { x: number; z: number; y: number; t: number }[] = [];
      for (let j = 0; j <= n; j++) posts.push({ ...at((j / n) * len), t: (j / n) * len });
      for (const pp of posts) {
        if (railFence) root.at(pp.x, pp.y, pp.z, rot + rnd()).cylB(W, 0.07, 1.25, 0, -0.15, 0, { seg: 6, color: shade(WOOD.old, 0.85 + rnd() * 0.25) });
        else root.at(pp.x, pp.y, pp.z, rot).boxB(W, 0.1, 1.2, 0.1, 0, -0.15, 0, { color: WOOD.dark });
      }
      for (let j = 0; j < n; j++) {
        const a = posts[j];
        const b = posts[j + 1];
        for (const hh of railFence ? [0.45, 0.85] : [0.3, 0.8]) {
          const sag = railFence ? (rnd() - 0.5) * 0.05 : 0;
          root.rod(W, a.x, a.y + hh, a.z, b.x, b.y + hh + sag, b.z, railFence ? 0.055 : 0.06, { seg: railFence ? 5 : undefined, d: railFence ? undefined : 0.035, color: shade(railFence ? WOOD.old : WOOD.mid, 0.85 + rnd() * 0.2), detail: 'detail' });
        }
        if (!railFence) {
          const segLen = b.t - a.t;
          const m = Math.floor(segLen / 0.17);
          for (let q = 1; q < m; q++) {
            const t = a.t + (q / m) * segLen;
            const pt = at(t);
            const hh = 0.95 + (q % 2) * 0.03;
            const kk = root.at(pt.x, pt.y, pt.z, rot);
            kk.boxB(W, 0.075, hh, 0.022, 0, 0.0, 0.035, { color: shade('#c8a878', 0.8 + rnd() * 0.25), detail: 'detail' });
            kk.part(GEO.cyl(4, 0), W, 0, hh + 0.035, 0.035, 0.053, 0.07, 0.016, { ry: Math.PI / 4, color: shade('#c8a878', 0.85) });
          }
        }
      }
      const c = at(len / 2);
      e.ctx.colliders.push(boxCol(c.x, c.z, len / 2 + 0.05, 0.1, rot, c.y - 0.2, c.y + 1.05, 'fence', undefined, false));
    } else {
      // geschnittene Hecke: Laubballen in zwei Lagen, je 2,6 m ein Stück (eigene Zelle für das Ausblenden)
      const n = Math.max(1, Math.round(len / 2.6));
      const step = len / n;
      for (let j = 0; j < n; j++) {
        const c0 = at((j + 0.5) * step);
        // auf geneigtem Boden kippt das Stück mit; gestreckt auf die wirkliche Teillänge
        const slope = Math.atan2(at((j + 1) * step).y - at(j * step).y, step);
        const kk = root.at(c0.x, c0.y, c0.z, rot);
        kk.geo(hedgeGeo(Math.floor(rnd() * HEDGES)), foliageMaterial(), 0, 0, 0, step / 2.6, 1, 1, { ...LEAFY, rz: slope });
        for (let q = 0; q < 4; q++) if (rnd() < 0.5) root.sphere(e.VC, 0.03, 0.03, 0.03, c0.x + ux * (rnd() - 0.5) * step - uz * 0.6 * (q % 2 ? 1 : -1), c0.y + 0.6 + rnd() * 0.7, c0.z + uz * (rnd() - 0.5) * step + ux * 0.6 * (q % 2 ? 1 : -1), { color: '#f0f0e8', w: 5, h: 3 });
      }
      const c = at(len / 2);
      e.ctx.colliders.push(boxCol(c.x, c.z, len / 2 + 0.5, 0.65, rot, c.y, c.y + 1.6, 'prop'));
    }
  }
  void mix;
}
